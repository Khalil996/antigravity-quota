import type { LocalUsageReport, QuotaConfig, TokenMetrics } from '../shared/types.js';
import { computeAlertLevel, quotaWindow } from './parser.js';
import { fetchLiveQuota, type QuotaFetchResult } from './quotaClient.js';
import type { QuotaStorage } from './storage.js';
import type { TranscriptUsageReader } from './transcriptReader.js';

// Official percentages and local token counts are independent. Only deliver
// display fields, never CLI output, file paths, IDs, prompts or tool arguments.
export function capsuleSummary(report: LocalUsageReport, config: QuotaConfig, live: QuotaFetchResult) {
  const snapshot = live.diagnostics.status === 'ok' ? live.snapshot : null;
  const groups = (snapshot?.groups ?? []).map(group => {
    const limit = (kind: 'five' | 'week') => {
      const bucket = group.buckets.filter(b => quotaWindow(b.id) === kind)
        .sort((a, b) => a.remainingPercent - b.remainingPercent)[0];
      return bucket ? { left: bucket.remainingPercent, reset: bucket.resetTime } : null;
    };
    return { name: group.description, members: group.members ?? [], five: limit('five'), week: limit('week') };
  }).filter(g => g.five || g.week);
  function remaining(kind: 'five' | 'week') {
    const values = groups.flatMap(g => g[kind] ? [g[kind].left] : []);
    return values.length ? Math.min(...values) : null;
  }
  const five = remaining('five');
  const week = remaining('week');
  const metrics = (t: TokenMetrics) => ({
    total: t.totalTokens, input: t.freshInputTokens, output: t.outputTokens,
    cache: t.cacheReadTokens, hitRate: t.cacheHitRate, calls: t.calls, tools: t.toolCalls,
  });
  // Aggregate the full windows, including calls outside the 60-row detail list.
  function byName(rows: typeof report.windows.last5h.byModel) {
    const result = new Map<string, ReturnType<typeof metrics>>();
    for (const row of rows) {
      const next = metrics(row);
      const prev = result.get(row.displayName);
      if (prev) {
        for (const key of ['total','input','output','cache','calls','tools'] as const) next[key] += prev[key];
        next.hitRate = Math.round(1000 * next.cache / Math.max(1, next.input + next.cache)) / 10;
      }
      result.set(row.displayName, next);
    }
    return result;
  }
  const recent = byName(report.windows.last5h.byModel);
  const weekly = byName(report.windows.last7d.byModel);
  return {
    theme: config.capsuleTheme,
    available: groups.length > 0,
    reason: live.diagnostics.status,
    plan: snapshot?.planLabel ?? '',
    refreshSeconds: config.autoRefreshSeconds,
    warning: config.warningThresholdPercent,
    critical: config.criticalThresholdPercent,
    status: computeAlertLevel(Math.min(five ?? 100, week ?? 100), config),
    five, week, groups,
    local: report.available ? {
      five: metrics(report.windows.last5h.totals),
      week: metrics(report.windows.last7d.totals),
      models: Array.from(weekly, ([name, week]) => ({
        name, week, five: recent.get(name) ?? null,
      })),
      calls: report.recentCalls,
    } : null,
  };
}

export async function loadCapsule(reader: TranscriptUsageReader, config: QuotaConfig) {
  const [report, live] = await Promise.all([reader.scan(config), fetchLiveQuota(config)]);
  return capsuleSummary(report, config, live);
}

export async function saveTheme(storage: QuotaStorage, message: string) {
  const value = message.slice(6);
  if (message.startsWith('theme:') && (value === 'dark' || value === 'light' || value === 'system')) {
    await storage.updateConfig({ capsuleTheme: value }).catch(() => console.warn('无法保存面板外观'));
  }
}
