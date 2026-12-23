import type {
  AlertLevel,
  QuotaAlert,
  QuotaBucket,
  QuotaConfig,
  QuotaGroup,
  QuotaSnapshot,
} from '../shared/types.js';

interface RawBucket {
  id?: unknown;
  name?: unknown;
  window?: unknown;
  remaining_fraction?: unknown;
  remainingFraction?: unknown;
  remaining_percent?: unknown;
  remainingPercent?: unknown;
  reset_time?: unknown;
  resetTime?: unknown;
}

interface RawGroup {
  id?: unknown;
  description?: unknown;
  name?: unknown;
  label?: unknown;
  buckets?: unknown;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

export function slugifyGroupId(description: string): string {
  const normalized = description
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9\u4e00-\u9fa5]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return normalized || 'default-group';
}

export function quotaWindow(bucketId: string): 'five' | 'week' | null {
  const id = bucketId.toLowerCase().trim().replace(/[-_ ]+/g, ' ');
  if (/\b(5 ?h(?:ours?)?|five hours?|short)\b/.test(id)) return 'five';
  if (/\b(7 ?d(?:ays?)?|seven days?|week(?:ly)?)\b/.test(id)) return 'week';
  return null;
}

export function formatBucketLabel(bucketId: string): string {
  const lower = bucketId.toLowerCase().trim();
  const window = quotaWindow(bucketId);
  if (window === 'five') return '5 小时窗口';
  if (window === 'week') return '7 天窗口';
  if (lower.includes('24h') || lower.includes('day') || lower.includes('daily')) {
    return '24 小时窗口';
  }
  if (lower.includes('month')) {
    return '月度窗口';
  }
  return bucketId
    .replace(/[_-]+/g, ' ')
    .replace(/\b\w/g, (ch) => ch.toUpperCase())
    .trim() || '默认窗口';
}

export function normalizeResetTime(raw: unknown): {
  resetTime: string | null;
  isUninitialized: boolean;
} {
  if (typeof raw !== 'string' || !raw.trim()) {
    return { resetTime: null, isUninitialized: true };
  }
  const trimmed = raw.trim();
  const parsed = Date.parse(trimmed);
  if (Number.isNaN(parsed) || parsed <= 0 || trimmed.startsWith('1970-01-01')) {
    return { resetTime: null, isUninitialized: true };
  }
  return { resetTime: new Date(parsed).toISOString(), isUninitialized: false };
}

export function computeAlertLevel(
  remainingPercent: number,
  config: QuotaConfig,
): AlertLevel {
  if (remainingPercent <= config.criticalThresholdPercent) {
    return 'critical';
  }
  if (remainingPercent <= config.warningThresholdPercent) {
    return 'warning';
  }
  return 'ok';
}

function worstAlertLevel(levels: AlertLevel[]): AlertLevel {
  if (levels.includes('critical')) return 'critical';
  if (levels.includes('warning')) return 'warning';
  return 'ok';
}

function extractFraction(raw: RawBucket): number | null {
  const fractionCandidate = raw.remaining_fraction ?? raw.remainingFraction;
  if (typeof fractionCandidate === 'number' && Number.isFinite(fractionCandidate)) {
    return clamp(fractionCandidate, 0, 1);
  }
  if (typeof fractionCandidate === 'string' && fractionCandidate.trim() !== '') {
    const num = Number(fractionCandidate);
    if (Number.isFinite(num)) {
      return clamp(num > 1 ? num / 100 : num, 0, 1);
    }
  }

  const percentCandidate = raw.remaining_percent ?? raw.remainingPercent;
  if (typeof percentCandidate === 'number' && Number.isFinite(percentCandidate)) {
    return clamp(percentCandidate / 100, 0, 1);
  }
  return null;
}

function tryParseJson(text: string): unknown {
  const trimmed = text.trim();
  if (!trimmed) {
    throw new Error('agy usage 返回了空输出');
  }
  try {
    return JSON.parse(trimmed);
  } catch {
    // Support stream-json / NDJSON or CLI prefix logs before JSON
    const lines = trimmed
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean);
    for (let i = lines.length - 1; i >= 0; i -= 1) {
      try {
        const parsed = JSON.parse(lines[i]);
        if (findUsageDataRoot(parsed)) {
          return parsed;
        }
      } catch {
        // ignore non-JSON line
      }
    }
    const firstBrace = trimmed.indexOf('{');
    const lastBrace = trimmed.lastIndexOf('}');
    if (firstBrace >= 0 && lastBrace > firstBrace) {
      return JSON.parse(trimmed.slice(firstBrace, lastBrace + 1));
    }
    throw new Error('无法将 agy usage 输出解析为 JSON');
  }
}

interface UsageDataRoot {
  groups: RawGroup[];
  planLabel?: string;
  creditsRemaining?: number;
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function extractOptionalMeta(obj: Record<string, unknown>): {
  planLabel?: string;
  creditsRemaining?: number;
} {
  const planCandidate =
    obj.plan_name ?? obj.planName ?? obj.plan ?? obj.tier ?? obj.subscription;
  const creditsCandidate =
    obj.credits_remaining ??
    obj.creditsRemaining ??
    obj.ai_credits ??
    obj.aiCredits ??
    obj.credits;

  const planLabel =
    typeof planCandidate === 'string' && planCandidate.trim()
      ? planCandidate.trim()
      : undefined;
  const creditsRemaining =
    typeof creditsCandidate === 'number' && Number.isFinite(creditsCandidate)
      ? creditsCandidate
      : undefined;

  return { planLabel, creditsRemaining };
}

function findUsageDataRoot(parsed: unknown): UsageDataRoot | null {
  const root = asRecord(parsed);
  if (!root) return null;

  const candidates: Array<Record<string, unknown> | null> = [
    asRecord(asRecord(root.command)?.data),
    asRecord(asRecord(asRecord(root.result)?.command)?.data),
    asRecord(root.data),
    asRecord(root.result),
    root,
  ];

  for (const candidate of candidates) {
    if (candidate && Array.isArray(candidate.groups)) {
      const meta = {
        ...extractOptionalMeta(root),
        ...extractOptionalMeta(candidate),
      };
      return {
        groups: candidate.groups as RawGroup[],
        ...meta,
      };
    }
  }
  return null;
}

export function applyConfigThresholds(
  snapshot: QuotaSnapshot,
  config: QuotaConfig,
): { snapshot: QuotaSnapshot; alerts: QuotaAlert[] } {
  const alerts: QuotaAlert[] = [];
  const allBucketRemainings: number[] = [];
  let nextResetMs: number | null = null;

  const updatedGroups: QuotaGroup[] = snapshot.groups.map((group) => {
    const updatedBuckets: QuotaBucket[] = group.buckets.map((bucket) => {
      const alertLevel = computeAlertLevel(bucket.remainingPercent, config);
      allBucketRemainings.push(bucket.remainingPercent);

      if (bucket.resetTime) {
        const ms = Date.parse(bucket.resetTime);
        if (!Number.isNaN(ms) && ms > 0) {
          if (nextResetMs === null || ms < nextResetMs) {
            nextResetMs = ms;
          }
        }
      }

      if (alertLevel === 'warning' || alertLevel === 'critical') {
        alerts.push({
          groupId: group.id,
          groupDescription: group.description,
          bucketId: bucket.id,
          bucketLabel: bucket.label,
          remainingPercent: bucket.remainingPercent,
          usedPercent: bucket.usedPercent,
          thresholdPercent:
            alertLevel === 'critical'
              ? config.criticalThresholdPercent
              : config.warningThresholdPercent,
          level: alertLevel,
          resetTime: bucket.resetTime,
        });
      }

      return { ...bucket, alertLevel };
    });

    const lowestRemainingPercent =
      updatedBuckets.length > 0
        ? Math.min(...updatedBuckets.map((b) => b.remainingPercent))
        : 100;

    return {
      ...group,
      buckets: updatedBuckets,
      lowestRemainingPercent: round1(lowestRemainingPercent),
      alertLevel: worstAlertLevel(updatedBuckets.map((b) => b.alertLevel)),
    };
  });

  // Sort alerts by severity (critical first), then lowest remaining
  alerts.sort((a, b) => {
    if (a.level !== b.level) return a.level === 'critical' ? -1 : 1;
    return a.remainingPercent - b.remainingPercent;
  });

  const lowestRemainingPercent =
    allBucketRemainings.length > 0
      ? round1(Math.min(...allBucketRemainings))
      : 100;
  const averageRemainingPercent =
    allBucketRemainings.length > 0
      ? round1(
          allBucketRemainings.reduce((acc, v) => acc + v, 0) /
            allBucketRemainings.length,
        )
      : 100;

  return {
    snapshot: {
      ...snapshot,
      groups: updatedGroups,
      summary: {
        lowestRemainingPercent,
        averageRemainingPercent,
        totalBuckets: allBucketRemainings.length,
        nextResetTime:
          nextResetMs !== null ? new Date(nextResetMs).toISOString() : null,
        overallStatus: worstAlertLevel(updatedGroups.map((g) => g.alertLevel)),
      },
    },
    alerts,
  };
}

export function parseAgyUsageJson(
  stdout: string,
  config: QuotaConfig,
  capturedAt = new Date().toISOString(),
): { snapshot: QuotaSnapshot; alerts: QuotaAlert[] } {
  const parsed = tryParseJson(stdout);
  const dataRoot = findUsageDataRoot(parsed);
  if (!dataRoot) {
    throw new Error('JSON 输出中未找到 groups 额度字段');
  }

  const groups: QuotaGroup[] = dataRoot.groups.map((rawGroup, index) => {
    // agy v1.6 returns a short group name and a long membership list in description.
    const description = [rawGroup.name, rawGroup.description, rawGroup.label]
      .find((value): value is string => typeof value === 'string' && !!value.trim())
      ?.trim() || `模型分组 ${index + 1}`;

    const members = typeof rawGroup.description === 'string'
      ? rawGroup.description.match(/^Models within this group:\s*(.+)$/i)?.[1]
        .split(',').map(name => name.trim()).filter(Boolean)
      : undefined;

    const groupId =
      typeof rawGroup.id === 'string' && rawGroup.id.trim()
        ? rawGroup.id.trim()
        : slugifyGroupId(description);

    const rawBuckets = Array.isArray(rawGroup.buckets)
      ? (rawGroup.buckets as RawBucket[])
      : [];

    const buckets: QuotaBucket[] = rawBuckets
      .map((rawBucket, bIndex): QuotaBucket | null => {
        const fraction = extractFraction(rawBucket);
        if (fraction === null) return null;

        const bucketId =
          typeof rawBucket.id === 'string' && rawBucket.id.trim()
            ? rawBucket.id.trim()
            : typeof rawBucket.window === 'string' && rawBucket.window.trim()
              ? rawBucket.window.trim()
              : typeof rawBucket.name === 'string' && rawBucket.name.trim()
                ? rawBucket.name.trim()
                : `bucket_${bIndex + 1}`;

        const remainingPercent = round1(fraction * 100);
        const usedPercent = round1(clamp(100 - remainingPercent, 0, 100));
        const { resetTime, isUninitialized } = normalizeResetTime(
          rawBucket.reset_time ?? rawBucket.resetTime,
        );

        return {
          id: bucketId,
          label: formatBucketLabel(bucketId),
          remainingFraction: fraction,
          remainingPercent,
          usedPercent,
          resetTime,
          isUninitialized,
          alertLevel: computeAlertLevel(remainingPercent, config),
        };
      })
      .filter((b): b is QuotaBucket => b !== null);

    const lowestRemainingPercent =
      buckets.length > 0
        ? round1(Math.min(...buckets.map((b) => b.remainingPercent)))
        : 100;

    return {
      id: groupId,
      description,
      ...(members?.length && { members }),
      buckets,
      lowestRemainingPercent,
      alertLevel: worstAlertLevel(buckets.map((b) => b.alertLevel)),
    };
  });

  const baseSnapshot: QuotaSnapshot = {
    capturedAt,
    source: 'agy-cli',
    ...(dataRoot.planLabel ? { planLabel: dataRoot.planLabel } : {}),
    ...(dataRoot.creditsRemaining !== undefined
      ? { creditsRemaining: dataRoot.creditsRemaining }
      : {}),
    groups,
    summary: {
      lowestRemainingPercent: 100,
      averageRemainingPercent: 100,
      totalBuckets: 0,
      nextResetTime: null,
      overallStatus: 'ok',
    },
  };

  return applyConfigThresholds(baseSnapshot, config);
}
