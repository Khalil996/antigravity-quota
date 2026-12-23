export type AlertLevel = 'ok' | 'warning' | 'critical';

export interface QuotaBucket {
  id: string;
  label: string;
  remainingFraction: number;
  remainingPercent: number;
  usedPercent: number;
  resetTime: string | null;
  isUninitialized: boolean;
  alertLevel: AlertLevel;
}

export interface QuotaGroup {
  id: string;
  description: string;
  members?: string[];
  buckets: QuotaBucket[];
  lowestRemainingPercent: number;
  alertLevel: AlertLevel;
}

export interface QuotaAlert {
  groupId: string;
  groupDescription: string;
  bucketId: string;
  bucketLabel: string;
  remainingPercent: number;
  usedPercent: number;
  thresholdPercent: number;
  level: 'warning' | 'critical';
  resetTime: string | null;
}

export interface QuotaSummary {
  lowestRemainingPercent: number;
  averageRemainingPercent: number;
  totalBuckets: number;
  nextResetTime: string | null;
  overallStatus: AlertLevel;
}

export interface QuotaSnapshot {
  capturedAt: string;
  source: 'agy-cli';
  planLabel?: string;
  creditsRemaining?: number;
  groups: QuotaGroup[];
  summary: QuotaSummary;
}

export interface TokenMetrics {
  calls: number;
  toolCalls: number;
  inputTokens: number;
  freshInputTokens: number;
  cacheReadTokens: number;
  outputTokens: number;
  totalTokens: number;
  billedTokens: number;
  cacheHitRate: number;
}

export interface ModelUsageEntry extends TokenMetrics {
  modelId: string;
  displayName: string;
  sharePercent: number;
  lastUsedAt: string;
}

export interface ConversationUsageEntry extends TokenMetrics {
  conversationId: string;
  models: string[];
  lastActiveAt: string;
  firstActiveAt: string;
}

export interface TimeSeriesBucket extends TokenMetrics {
  bucketStart: string;
  label: string;
}

export interface WindowUsageReport {
  totals: TokenMetrics;
  activeConversations: number;
  byModel: ModelUsageEntry[];
}

export interface BudgetStatus {
  window: '5h' | '24h';
  label: string;
  budgetTokens: number;
  usedTokens: number;
  usedPercent: number;
  remainingPercent: number;
  alertLevel: AlertLevel;
}

export interface LocalUsageReport {
  available: boolean;
  brainDir: string;
  scannedAt: string;
  scannedConversations: number;
  windows: {
    last5h: WindowUsageReport;
    last24h: WindowUsageReport;
    last7d: WindowUsageReport;
    allTime: WindowUsageReport;
  };
  series: {
    hourly24h: TimeSeriesBucket[];
    daily7d: TimeSeriesBucket[];
  };
  recentCalls: {
    time: string;
    model: string;
    input: number;
    cache: number;
    output: number;
    tools: number;
  }[];
  recentConversations: ConversationUsageEntry[];
  budgets: BudgetStatus[];
  overallStatus: AlertLevel;
  errorMessage?: string;
}

export interface QuotaConfig {
  warningThresholdPercent: number;
  criticalThresholdPercent: number;
  capsuleTheme: 'system' | 'light' | 'dark';
  showCapsule: boolean;
  autoEmbedOnLaunch: boolean;
  autoRefreshSeconds: number;
  agyBinPath: string;
  brainDir: string;
  fiveHourTokenBudget: number;
  dailyTokenBudget: number;
  maxHistoryEntries: number;
}

export type FetchStatus =
  | 'ok'
  | 'cli_missing'
  | 'auth_required'
  | 'unsupported_plan'
  | 'error';

export interface FetchDiagnostics {
  status: FetchStatus;
  message: string;
  resolvedBinary: string | null;
  rawError?: string;
  fetchedAt: string;
}

export interface DashboardPayload {
  capsuleSupported: boolean;
  mode: 'dual' | 'local-only' | 'cli-only';
  latest: QuotaSnapshot | null;
  history: QuotaSnapshot[];
  totalHistoryCount: number;
  config: QuotaConfig;
  alerts: QuotaAlert[];
  diagnostics: FetchDiagnostics;
  localUsage: LocalUsageReport;
}

export const DEFAULT_CONFIG: QuotaConfig = {
  warningThresholdPercent: 25,
  criticalThresholdPercent: 10,
  capsuleTheme: 'system',
  showCapsule: true,
  autoEmbedOnLaunch: false,
  autoRefreshSeconds: 30,
  agyBinPath: '',
  brainDir: '',
  fiveHourTokenBudget: 0,
  dailyTokenBudget: 0,
  maxHistoryEntries: 500,
};
