import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {
  DEFAULT_CONFIG,
  type QuotaConfig,
  type QuotaSnapshot,
} from '../shared/types.js';

const SNAPSHOT_DEDUP_INTERVAL_MS = 5 * 60 * 1000;

async function atomicWriteJson(filePath: string, data: unknown): Promise<void> {
  const dir = path.dirname(filePath);
  await fs.mkdir(dir, { recursive: true });
  const tempPath = `${filePath}.${process.pid}.${Date.now()}.tmp`;
  await fs.writeFile(tempPath, JSON.stringify(data, null, 2), 'utf8');
  await fs.rename(tempPath, filePath);
}

function sanitizeConfig(raw: Partial<QuotaConfig> | null | undefined): QuotaConfig {
  const warning =
    typeof raw?.warningThresholdPercent === 'number' &&
    Number.isFinite(raw.warningThresholdPercent)
      ? Math.min(95, Math.max(5, Math.round(raw.warningThresholdPercent)))
      : DEFAULT_CONFIG.warningThresholdPercent;

  const criticalRaw =
    typeof raw?.criticalThresholdPercent === 'number' &&
    Number.isFinite(raw.criticalThresholdPercent)
      ? Math.min(90, Math.max(1, Math.round(raw.criticalThresholdPercent)))
      : DEFAULT_CONFIG.criticalThresholdPercent;

  const critical = Math.min(criticalRaw, Math.max(1, warning - 1));

  const autoRefreshSeconds =
    typeof raw?.autoRefreshSeconds === 'number' &&
    Number.isFinite(raw.autoRefreshSeconds) &&
    raw.autoRefreshSeconds >= 0
      ? Math.min(3600, Math.round(raw.autoRefreshSeconds))
      : DEFAULT_CONFIG.autoRefreshSeconds;

  const agyBinPath =
    typeof raw?.agyBinPath === 'string' ? raw.agyBinPath.trim() : '';

  const brainDir =
    typeof raw?.brainDir === 'string' ? raw.brainDir.trim() : '';

  const fiveHourTokenBudget =
    typeof raw?.fiveHourTokenBudget === 'number' &&
    Number.isFinite(raw.fiveHourTokenBudget) &&
    raw.fiveHourTokenBudget >= 0
      ? Math.min(1_000_000_000, Math.round(raw.fiveHourTokenBudget))
      : DEFAULT_CONFIG.fiveHourTokenBudget;

  const dailyTokenBudget =
    typeof raw?.dailyTokenBudget === 'number' &&
    Number.isFinite(raw.dailyTokenBudget) &&
    raw.dailyTokenBudget >= 0
      ? Math.min(5_000_000_000, Math.round(raw.dailyTokenBudget))
      : DEFAULT_CONFIG.dailyTokenBudget;

  const maxHistoryEntries =
    typeof raw?.maxHistoryEntries === 'number' &&
    Number.isFinite(raw.maxHistoryEntries)
      ? Math.min(2000, Math.max(50, Math.round(raw.maxHistoryEntries)))
      : DEFAULT_CONFIG.maxHistoryEntries;

  return {
    warningThresholdPercent: warning,
    criticalThresholdPercent: critical,
    capsuleTheme: raw?.capsuleTheme === 'light' || raw?.capsuleTheme === 'dark' ? raw.capsuleTheme : 'system',
    autoEmbedOnLaunch: raw?.autoEmbedOnLaunch === true,
    showCapsule: typeof raw?.showCapsule === 'boolean'
      ? raw.showCapsule
      : DEFAULT_CONFIG.showCapsule,
    autoRefreshSeconds,
    agyBinPath,
    brainDir,
    fiveHourTokenBudget,
    dailyTokenBudget,
    maxHistoryEntries,
  };
}

function snapshotFingerprint(snapshot: QuotaSnapshot): string {
  return snapshot.groups
    .map(
      (g) =>
        `${g.id}:${g.buckets
          .map((b) => `${b.id}=${b.remainingPercent.toFixed(1)}@${b.resetTime ?? 'none'}`)
          .join(',')}`,
    )
    .join('|');
}

export class QuotaStorage {
  private readonly dataDir: string;
  private readonly configPath: string;
  private readonly historyPath: string;

  constructor(dataDir?: string) {
    this.dataDir =
      dataDir?.trim() ||
      path.join(os.homedir(), '.gemini', 'antigravity-quota-data');
    this.configPath = path.join(this.dataDir, 'config.json');
    this.historyPath = path.join(this.dataDir, 'history.json');
  }

  getDataDir(): string {
    return this.dataDir;
  }

  async loadConfig(): Promise<QuotaConfig> {
    try {
      const content = await fs.readFile(this.configPath, 'utf8');
      const parsed = JSON.parse(content) as Partial<QuotaConfig>;
      return sanitizeConfig(parsed);
    } catch {
      return { ...DEFAULT_CONFIG };
    }
  }

  async updateConfig(patch: Partial<QuotaConfig>): Promise<QuotaConfig> {
    const current = await this.loadConfig();
    const merged = sanitizeConfig({ ...current, ...patch });
    await atomicWriteJson(this.configPath, merged);
    return merged;
  }

  async loadHistory(limit?: number): Promise<{
    entries: QuotaSnapshot[];
    totalCount: number;
  }> {
    try {
      const content = await fs.readFile(this.historyPath, 'utf8');
      const parsed = JSON.parse(content);
      const entries: QuotaSnapshot[] = Array.isArray(parsed)
        ? (parsed as QuotaSnapshot[])
        : [];
      const totalCount = entries.length;
      if (limit && limit > 0 && entries.length > limit) {
        return {
          entries: entries.slice(entries.length - limit),
          totalCount,
        };
      }
      return { entries, totalCount };
    } catch {
      return { entries: [], totalCount: 0 };
    }
  }

  async recordSnapshot(
    snapshot: QuotaSnapshot,
    options?: { force?: boolean; maxEntries?: number },
  ): Promise<{ recorded: boolean; totalCount: number }> {
    const { entries } = await this.loadHistory();
    const last = entries.length > 0 ? entries[entries.length - 1] : null;
    const maxEntries = options?.maxEntries ?? DEFAULT_CONFIG.maxHistoryEntries;

    let shouldAppend = Boolean(options?.force) || !last;
    if (!shouldAppend && last) {
      const changed = snapshotFingerprint(last) !== snapshotFingerprint(snapshot);
      const elapsed =
        Date.parse(snapshot.capturedAt) - Date.parse(last.capturedAt);
      shouldAppend = changed || elapsed >= SNAPSHOT_DEDUP_INTERVAL_MS;
    }

    if (!shouldAppend) {
      return { recorded: false, totalCount: entries.length };
    }

    const updated = [...entries, snapshot];
    const trimmed =
      updated.length > maxEntries
        ? updated.slice(updated.length - maxEntries)
        : updated;

    await atomicWriteJson(this.historyPath, trimmed);
    return { recorded: true, totalCount: trimmed.length };
  }

  async clearHistory(): Promise<void> {
    await atomicWriteJson(this.historyPath, []);
  }
}
