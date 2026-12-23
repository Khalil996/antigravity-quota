import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process';
import { createInterface } from 'node:readline';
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

export class Capsule {
  private child?: ChildProcessWithoutNullStreams;
  private revision = 0;

  constructor(
    private readonly binary: string,
    private readonly storage: QuotaStorage,
    private readonly reader: TranscriptUsageReader,
  ) {}

  setEnabled(enabled: boolean) {
    if (!enabled) {
      this.child?.stdin.end();
      this.child = undefined;
      return;
    }
    if (this.child) return;

    // Dedicated pipes keep helper events separate from MCP stdio.
    const child = spawn(this.binary);
    this.child = child;
    child.stderr.pipe(process.stderr, { end: false });
    child.on('error', (err) => console.error('[quota-capsule]', err.message));
    child.stdin.on('error', () => child.kill());
    child.on('close', () => {
      if (this.child === child) this.child = undefined;
    });

    let reading = false;
    createInterface({ input: child.stdout }).on('line', async (line) => {
      if (this.child === child && line.startsWith('theme:')) {
        await saveTheme(this.storage, line);
        return;
      }
      if (line !== 'refresh' || reading || this.child !== child) return;
      reading = true;
      const revision = this.revision;
      try {
        const config = await this.storage.loadConfig();
        const summary = await loadCapsule(this.reader, config);
        if (this.child === child && this.revision === revision) {
          this.update(summary);
        }
      } catch (err) {
        console.error('[quota-capsule]', err);
        if (this.child === child) child.stdin.write('error\n');
      } finally {
        reading = false;
      }
    });
  }

  update(summary: ReturnType<typeof capsuleSummary>) {
    this.revision++;
    this.child?.stdin.write(JSON.stringify(summary) + '\n');
  }
}
