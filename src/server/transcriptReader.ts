import fs from 'node:fs';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import readline from 'node:readline';
import type {
  AlertLevel,
  BudgetStatus,
  ConversationUsageEntry,
  LocalUsageReport,
  ModelUsageEntry,
  QuotaConfig,
  TimeSeriesBucket,
  TokenMetrics,
  WindowUsageReport,
} from '../shared/types.js';
import { computeAlertLevel } from './parser.js';

interface ParsedTurn {
  stepIndex: number;
  timestampMs: number;
  createdAt: string;
  modelId: string;
  inputTokens: number;
  freshInputTokens: number;
  cacheReadTokens: number;
  outputTokens: number;
  toolCalls: number;
}

interface CachedTranscript {
  mtimeMs: number;
  size: number;
  turns: ParsedTurn[];
}

const HOUR_MS = 3600 * 1000;
const DAY_MS = 24 * HOUR_MS;

function emptyMetrics(): TokenMetrics {
  return {
    calls: 0,
    toolCalls: 0,
    inputTokens: 0,
    freshInputTokens: 0,
    cacheReadTokens: 0,
    outputTokens: 0,
    totalTokens: 0,
    billedTokens: 0,
    cacheHitRate: 0,
  };
}

function addTurnToMetrics(target: TokenMetrics, turn: ParsedTurn): void {
  target.calls += 1;
  target.toolCalls += turn.toolCalls;
  target.freshInputTokens += turn.freshInputTokens;
  target.cacheReadTokens += turn.cacheReadTokens;
  target.inputTokens += turn.freshInputTokens + turn.cacheReadTokens;
  target.outputTokens += turn.outputTokens;
  target.totalTokens +=
    turn.freshInputTokens + turn.cacheReadTokens + turn.outputTokens;
  // Non-cached tokens: fresh input + output
  target.billedTokens += turn.freshInputTokens + turn.outputTokens;
}

function finalizeMetrics(target: TokenMetrics): TokenMetrics {
  target.cacheHitRate =
    target.inputTokens > 0
      ? Math.round((target.cacheReadTokens / target.inputTokens) * 1000) / 10
      : 0;
  return target;
}

export function formatModelDisplayName(modelId: string): string {
  const clean = modelId.trim();
  if (!clean) return 'Unknown Model';

  const normalized = clean.toLowerCase();
  const knownMap: Record<string, string> = {
    'gemini-4-neon-xhigh': 'Gemini 4 Neon (Extra)',
    'gemini-4-neon-high': 'Gemini 4 Neon (High)',
    'gemini-4-neon-medium': 'Gemini 4 Neon (Medium)',
    'gemini-4-neon-low': 'Gemini 4 Neon (Low)',
    'gemini-4-carbon-high': 'Gemini 4 Carbon (High)',
    'gemini-4-carbon-medium': 'Gemini 4 Carbon (Medium)',
    'gemini-4-carbon-low': 'Gemini 4 Carbon (Low)',
    'gemini-4-hydrogen-high': 'Gemini 4 Hydrogen (High)',
    'gemini-4-hydrogen-medium': 'Gemini 4 Hydrogen (Medium)',
    'gemini-4-hydrogen-low': 'Gemini 4 Hydrogen (Low)',
  };
  if (knownMap[normalized]) {
    return knownMap[normalized];
  }

  return clean
    .split(/[-_]+/)
    .map((part) => {
      if (!part) return part;
      if (/^\d+(\.\d+)?$/.test(part)) return part;
      if (part.toLowerCase() === 'gpt') return 'GPT';
      if (part.toLowerCase() === 'xhigh') return '(Extra)';
      return part.charAt(0).toUpperCase() + part.slice(1);
    })
    .join(' ');
}

export function resolveBrainDir(config: QuotaConfig): string {
  const home = os.homedir();
  if (config.brainDir?.trim()) {
    const custom = config.brainDir.trim();
    return custom.startsWith('~/') ? path.join(home, custom.slice(2)) : custom;
  }
  const appData = process.env.ANTIGRAVITY_APP_DATA_DIR?.trim();
  if (appData) {
    return path.join(appData, 'brain');
  }
  return path.join(home, '.gemini', 'antigravity', 'brain');
}

function asNonNegativeInt(value: unknown): number {
  if (typeof value === 'number' && Number.isFinite(value) && value >= 0) {
    return Math.floor(value);
  }
  return 0;
}

async function parseTranscriptFile(filePath: string): Promise<ParsedTurn[]> {
  const turnsByStep = new Map<number, ParsedTurn>();
  let fallbackIndex = 0;

  const stream = fs.createReadStream(filePath, { encoding: 'utf8' });
  const rl = readline.createInterface({ input: stream, crlfDelay: Infinity });

  for await (const line of rl) {
    if (!line || !line.includes('"PLANNER_RESPONSE"')) {
      continue;
    }

    let obj: Record<string, unknown>;
    try {
      obj = JSON.parse(line) as Record<string, unknown>;
    } catch {
      continue;
    }

    if (obj.type !== 'PLANNER_RESPONSE') continue;

    const inputTokens = asNonNegativeInt(obj.input_tokens);
    const cacheReadTokens = asNonNegativeInt(obj.cache_read_tokens);
    const outputTokens = asNonNegativeInt(obj.output_tokens);

    if (inputTokens === 0 && outputTokens === 0 && cacheReadTokens === 0) {
      continue;
    }

    const createdAt =
      typeof obj.created_at === 'string' && obj.created_at
        ? obj.created_at
        : new Date().toISOString();
    const timestampMs = Date.parse(createdAt);
    if (Number.isNaN(timestampMs)) continue;

    const stepIndex =
      typeof obj.step_index === 'number' && Number.isFinite(obj.step_index)
        ? obj.step_index
        : --fallbackIndex;

    const modelId =
      typeof obj.model === 'string' && obj.model.trim()
        ? obj.model.trim()
        : 'unknown';

    const toolCalls = Array.isArray(obj.tool_calls) ? obj.tool_calls.length : 0;
    // In Antigravity transcript.jsonl, input_tokens is already non-cached fresh input,
    // separate from cache_read_tokens.
    const freshInputTokens = inputTokens;

    turnsByStep.set(stepIndex, {
      stepIndex,
      timestampMs,
      createdAt: new Date(timestampMs).toISOString(),
      modelId,
      inputTokens: freshInputTokens + cacheReadTokens,
      freshInputTokens,
      cacheReadTokens,
      outputTokens,
      toolCalls,
    });
  }

  return Array.from(turnsByStep.values()).sort(
    (a, b) => a.timestampMs - b.timestampMs,
  );
}

function buildWindowReport(
  turnsWithConv: Array<{ conversationId: string; turn: ParsedTurn }>,
  cutoffMs: number | null,
): WindowUsageReport {
  const totals = emptyMetrics();
  const activeConvs = new Set<string>();
  const modelMap = new Map<
    string,
    { metrics: TokenMetrics; lastUsedMs: number; lastUsedAt: string }
  >();

  for (const { conversationId, turn } of turnsWithConv) {
    if (cutoffMs !== null && turn.timestampMs < cutoffMs) continue;
    activeConvs.add(conversationId);
    addTurnToMetrics(totals, turn);

    let entry = modelMap.get(turn.modelId);
    if (!entry) {
      entry = {
        metrics: emptyMetrics(),
        lastUsedMs: turn.timestampMs,
        lastUsedAt: turn.createdAt,
      };
      modelMap.set(turn.modelId, entry);
    }
    addTurnToMetrics(entry.metrics, turn);
    if (turn.timestampMs > entry.lastUsedMs) {
      entry.lastUsedMs = turn.timestampMs;
      entry.lastUsedAt = turn.createdAt;
    }
  }

  finalizeMetrics(totals);

  const byModel: ModelUsageEntry[] = Array.from(modelMap.entries())
    .map(([modelId, entry]) => {
      finalizeMetrics(entry.metrics);
      const sharePercent =
        totals.totalTokens > 0
          ? Math.round((entry.metrics.totalTokens / totals.totalTokens) * 1000) /
            10
          : 0;
      return {
        modelId,
        displayName: formatModelDisplayName(modelId),
        ...entry.metrics,
        sharePercent,
        lastUsedAt: entry.lastUsedAt,
      };
    })
    .sort((a, b) => b.totalTokens - a.totalTokens);

  return {
    totals,
    activeConversations: activeConvs.size,
    byModel,
  };
}

function buildHourlySeries(
  turns: ParsedTurn[],
  nowMs: number,
): TimeSeriesBucket[] {
  const currentHourStart = Math.floor(nowMs / HOUR_MS) * HOUR_MS;
  const startMs = currentHourStart - 23 * HOUR_MS;
  const buckets: TimeSeriesBucket[] = [];

  for (let i = 0; i < 24; i += 1) {
    const ms = startMs + i * HOUR_MS;
    const date = new Date(ms);
    buckets.push({
      ...emptyMetrics(),
      bucketStart: date.toISOString(),
      label: `${String(date.getHours()).padStart(2, '0')}:00`,
    });
  }

  for (const turn of turns) {
    if (turn.timestampMs < startMs || turn.timestampMs > currentHourStart + HOUR_MS) {
      continue;
    }
    const idx = Math.floor((turn.timestampMs - startMs) / HOUR_MS);
    if (idx >= 0 && idx < buckets.length) {
      addTurnToMetrics(buckets[idx], turn);
    }
  }

  return buckets.map((b) => ({ ...b, ...finalizeMetrics(b) }));
}

function buildDailySeries(turns: ParsedTurn[], nowMs: number): TimeSeriesBucket[] {
  const nowDate = new Date(nowMs);
  const todayMidnight = new Date(
    nowDate.getFullYear(),
    nowDate.getMonth(),
    nowDate.getDate(),
  ).getTime();
  const startMs = todayMidnight - 6 * DAY_MS;
  const buckets: TimeSeriesBucket[] = [];

  for (let i = 0; i < 7; i += 1) {
    const ms = startMs + i * DAY_MS;
    const date = new Date(ms);
    buckets.push({
      ...emptyMetrics(),
      bucketStart: date.toISOString(),
      label: `${date.getMonth() + 1}/${date.getDate()}`,
    });
  }

  for (const turn of turns) {
    if (turn.timestampMs < startMs || turn.timestampMs > todayMidnight + DAY_MS) {
      continue;
    }
    const idx = Math.floor((turn.timestampMs - startMs) / DAY_MS);
    if (idx >= 0 && idx < buckets.length) {
      addTurnToMetrics(buckets[idx], turn);
    }
  }

  return buckets.map((b) => ({ ...b, ...finalizeMetrics(b) }));
}

function evaluateBudgets(
  last5h: WindowUsageReport,
  last24h: WindowUsageReport,
  config: QuotaConfig,
): { budgets: BudgetStatus[]; overallStatus: AlertLevel } {
  const budgets: BudgetStatus[] = [];

  const specs: Array<{
    window: '5h' | '24h';
    label: string;
    budgetTokens: number;
    usedTokens: number;
  }> = [];

  if (config.fiveHourTokenBudget > 0) {
    specs.push({
      window: '5h',
      label: '5 小时 Token 预算',
      budgetTokens: config.fiveHourTokenBudget,
      usedTokens: last5h.totals.totalTokens,
    });
  }
  if (config.dailyTokenBudget > 0) {
    specs.push({
      window: '24h',
      label: '24 小时 Token 预算',
      budgetTokens: config.dailyTokenBudget,
      usedTokens: last24h.totals.totalTokens,
    });
  }

  for (const spec of specs) {
    const rawUsedPct = (spec.usedTokens / spec.budgetTokens) * 100;
    const usedPercent = Math.round(Math.min(999, rawUsedPct) * 10) / 10;
    const remainingPercent =
      Math.round(Math.max(0, 100 - rawUsedPct) * 10) / 10;
    const alertLevel = computeAlertLevel(remainingPercent, config);

    budgets.push({
      ...spec,
      usedPercent,
      remainingPercent,
      alertLevel,
    });
  }

  let overallStatus: AlertLevel = 'ok';
  if (budgets.some((b) => b.alertLevel === 'critical')) {
    overallStatus = 'critical';
  } else if (budgets.some((b) => b.alertLevel === 'warning')) {
    overallStatus = 'warning';
  }

  return { budgets, overallStatus };
}

export class TranscriptUsageReader {
  private readonly cache = new Map<string, CachedTranscript>();

  async scan(config: QuotaConfig, nowMs = Date.now()): Promise<LocalUsageReport> {
    const brainDir = resolveBrainDir(config);
    const scannedAt = new Date(nowMs).toISOString();

    let dirEntries: fs.Dirent[];
    try {
      dirEntries = await fsp.readdir(brainDir, { withFileTypes: true });
    } catch (err) {
      return {
        available: false,
        brainDir,
        scannedAt,
        scannedConversations: 0,
        windows: {
          last5h: buildWindowReport([], null),
          last24h: buildWindowReport([], null),
          last7d: buildWindowReport([], null),
          allTime: buildWindowReport([], null),
        },
        series: {
          hourly24h: buildHourlySeries([], nowMs),
          daily7d: buildDailySeries([], nowMs),
        },
        recentCalls: [],
        recentConversations: [],
        budgets: [],
        overallStatus: 'ok',
        errorMessage: `无法读取本地对话目录 ${brainDir}: ${
          err instanceof Error ? err.message : String(err)
        }`,
      };
    }

    const allTurnsWithConv: Array<{ conversationId: string; turn: ParsedTurn }> =
      [];
    const conversationSummaries: ConversationUsageEntry[] = [];
    const activeFiles = new Set<string>();
    let scannedConversations = 0;

    for (const entry of dirEntries) {
      if (!entry.isDirectory()) continue;
      const conversationId = entry.name;
      const transcriptPath = path.join(
        brainDir,
        conversationId,
        '.system_generated',
        'logs',
        'transcript.jsonl',
      );

      let stat: fs.Stats;
      try {
        stat = await fsp.stat(transcriptPath);
      } catch {
        continue;
      }
      if (!stat.isFile()) continue;

      activeFiles.add(transcriptPath);
      scannedConversations += 1;

      const cached = this.cache.get(transcriptPath);
      let turns: ParsedTurn[];
      if (
        cached &&
        cached.mtimeMs === stat.mtimeMs &&
        cached.size === stat.size
      ) {
        turns = cached.turns;
      } else {
        try {
          turns = await parseTranscriptFile(transcriptPath);
          this.cache.set(transcriptPath, {
            mtimeMs: stat.mtimeMs,
            size: stat.size,
            turns,
          });
        } catch {
          continue;
        }
      }

      if (turns.length === 0) continue;

      const convMetrics = emptyMetrics();
      const convModels = new Set<string>();
      for (const turn of turns) {
        allTurnsWithConv.push({ conversationId, turn });
        addTurnToMetrics(convMetrics, turn);
        convModels.add(formatModelDisplayName(turn.modelId));
      }
      finalizeMetrics(convMetrics);

      conversationSummaries.push({
        conversationId,
        models: Array.from(convModels),
        firstActiveAt: turns[0].createdAt,
        lastActiveAt: turns[turns.length - 1].createdAt,
        ...convMetrics,
      });
    }

    // Evict deleted transcript files from cache
    for (const key of this.cache.keys()) {
      if (!activeFiles.has(key)) {
        this.cache.delete(key);
      }
    }

    const allTurns = allTurnsWithConv.map((item) => item.turn);
    const last5h = buildWindowReport(allTurnsWithConv, nowMs - 5 * HOUR_MS);
    const last24h = buildWindowReport(allTurnsWithConv, nowMs - 24 * HOUR_MS);
    const last7d = buildWindowReport(allTurnsWithConv, nowMs - 7 * DAY_MS);
    const allTime = buildWindowReport(allTurnsWithConv, null);

    conversationSummaries.sort(
      (a, b) => Date.parse(b.lastActiveAt) - Date.parse(a.lastActiveAt),
    );

    const { budgets, overallStatus } = evaluateBudgets(last5h, last24h, config);

    return {
      available: true,
      brainDir,
      scannedAt,
      scannedConversations,
      windows: {
        last5h,
        last24h,
        last7d,
        allTime,
      },
      series: {
        hourly24h: buildHourlySeries(allTurns, nowMs),
        daily7d: buildDailySeries(allTurns, nowMs),
      },
      recentCalls: allTurns
        .filter(t => t.timestampMs >= nowMs - 7 * DAY_MS && t.timestampMs <= nowMs)
        .sort((a, b) => b.timestampMs - a.timestampMs)
        .slice(0, 60)
        .map(t => ({
          time: t.createdAt, model: formatModelDisplayName(t.modelId),
          input: t.freshInputTokens, cache: t.cacheReadTokens, output: t.outputTokens,
          tools: t.toolCalls,
        })),
      recentConversations: conversationSummaries.slice(0, 15),
      budgets,
      overallStatus,
    };
  }
}
