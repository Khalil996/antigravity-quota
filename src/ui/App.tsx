import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useApp, useHostStyles } from '@modelcontextprotocol/ext-apps/react';
import type {
  AlertLevel,
  DashboardPayload,
  QuotaBucket,
  QuotaConfig,
  QuotaSnapshot,
} from '../shared/types.js';
import { CompactHud } from './components/CompactHud.js';
import { LocalTrendChart } from './components/LocalTrendChart.js';
import { SettingsDrawer } from './components/SettingsDrawer.js';
import { SetupBanner } from './components/SetupBanner.js';
import { TrendChart } from './components/TrendChart.js';

type ActiveTab = 'local' | 'cli';
type LocalWindowKey = 'last5h' | 'last24h' | 'last7d' | 'allTime';

function isDashboardPayload(value: unknown): value is DashboardPayload {
  return (
    Boolean(value) &&
    typeof value === 'object' &&
    'config' in (value as Record<string, unknown>) &&
    'localUsage' in (value as Record<string, unknown>)
  );
}

function formatTokens(n: number): string {
  if (n >= 1_000_000_000) return `${(n / 1_000_000_000).toFixed(2)}B`;
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(2)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}K`;
  return String(n);
}

function formatCountdown(resetTime: string | null, nowMs: number): string {
  if (!resetTime) return '尚未触发窗口';
  const diff = Date.parse(resetTime) - nowMs;
  if (Number.isNaN(diff)) return '未知';
  if (diff <= 0) return '即将重置';
  const totalSec = Math.floor(diff / 1000);
  const days = Math.floor(totalSec / 86400);
  const hours = Math.floor((totalSec % 86400) / 3600);
  const minutes = Math.floor((totalSec % 3600) / 60);
  const seconds = totalSec % 60;
  if (days > 0) return `${days}天 ${hours}小时 ${minutes}分`;
  if (hours > 0) return `${hours}小时 ${minutes}分 ${seconds}秒`;
  return `${minutes}分 ${seconds}秒`;
}

function formatLocalTime(iso: string | null): string {
  if (!iso) return '—';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleString('zh-CN', {
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function statusLabel(status: AlertLevel | 'neutral'): string {
  if (status === 'critical') return '紧急预警';
  if (status === 'warning') return '低额度预警';
  if (status === 'ok') return '运行正常';
  return '待配置';
}

const WINDOW_LABELS: Record<LocalWindowKey, string> = {
  last5h: '最近 5 小时',
  last24h: '最近 24 小时',
  last7d: '最近 7 天',
  allTime: '全部累计',
};

export const App: React.FC = () => {
  const [payload, setPayload] = useState<DashboardPayload | null>(null);
  const [activeTab, setActiveTab] = useState<ActiveTab>('local');
  const [localWindow, setLocalWindow] = useState<LocalWindowKey>('last5h');
  const [compactOverride, setCompactOverride] = useState<boolean | null>(null);
  const [isNarrowViewport, setIsNarrowViewport] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth <= 540 : false,
  );
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [savingSettings, setSavingSettings] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [actionMessage, setActionMessage] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const refreshingRef = useRef(false);
  const userSwitchedTabRef = useRef(false);

  const applyPayload = useCallback((next: DashboardPayload) => {
    setPayload(next);
    if (!userSwitchedTabRef.current) {
      if (next.localUsage.available) {
        setActiveTab('local');
      } else {
        setActiveTab('cli');
      }
    }
  }, []);

  const { app, isConnected, error: connectError } = useApp({
    appInfo: { name: 'antigravity-quota', version: '1.1.0' },
    capabilities: {},
    onAppCreated: (createdApp) => {
      createdApp.ontoolinput = () => {
        setLoading(true);
      };
      createdApp.ontoolresult = (result) => {
        if (isDashboardPayload(result.structuredContent)) {
          applyPayload(result.structuredContent);
        }
        setLoading(false);
      };
      createdApp.ontoolcancelled = () => {
        setLoading(false);
      };
    },
  });

  useHostStyles(app, app?.getHostContext());

  // 1-second live countdown ticker
  useEffect(() => {
    const timer = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  // Track narrow viewport width (auto-enable compact HUD in narrow aux pane)
  useEffect(() => {
    const handleResize = () => {
      setIsNarrowViewport(window.innerWidth <= 540);
    };
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  const isCompact = compactOverride ?? isNarrowViewport;

  const refreshData = useCallback(
    async (forceRecord = false) => {
      if (!app || refreshingRef.current) return;
      refreshingRef.current = true;
      setRefreshing(true);
      setActionMessage(null);
      try {
        const result = await app.callServerTool({
          name: 'app_refresh_quota',
          arguments: { forceRecord },
        });
        if (isDashboardPayload(result.structuredContent)) {
          applyPayload(result.structuredContent);
        }
      } catch (err) {
        setActionMessage(
          `刷新失败: ${err instanceof Error ? err.message : String(err)}`,
        );
      } finally {
        refreshingRef.current = false;
        setRefreshing(false);
        setLoading(false);
      }
    },
    [app, applyPayload],
  );

  // Standalone/global view fallback fetch
  useEffect(() => {
    if (!isConnected || !app || payload) return;
    const timer = window.setTimeout(() => {
      void refreshData(false);
    }, 450);
    return () => window.clearTimeout(timer);
  }, [isConnected, app, payload, refreshData]);

  // Auto-refresh interval
  const autoRefreshSeconds = payload?.config.autoRefreshSeconds ?? 0;
  useEffect(() => {
    if (!isConnected || !app || autoRefreshSeconds <= 0) return;
    const timer = window.setInterval(() => {
      void refreshData(false);
    }, autoRefreshSeconds * 1000);
    return () => window.clearInterval(timer);
  }, [isConnected, app, autoRefreshSeconds, refreshData]);

  const handleSaveSettings = async (patch: Partial<QuotaConfig>) => {
    if (!app) return;
    setSavingSettings(true);
    setActionMessage(null);
    try {
      const result = await app.callServerTool({
        name: 'app_update_settings',
        arguments: patch,
      });
      if (isDashboardPayload(result.structuredContent)) {
        applyPayload(result.structuredContent);
      }
      setActionMessage('配置已保存');
      window.setTimeout(() => setActionMessage(null), 2200);
    } catch (err) {
      setActionMessage(
        `保存失败: ${err instanceof Error ? err.message : String(err)}`,
      );
    } finally {
      setSavingSettings(false);
    }
  };

  const handleClearHistory = async () => {
    if (!app) return;
    setSavingSettings(true);
    try {
      const result = await app.callServerTool({
        name: 'app_clear_history',
        arguments: {},
      });
      if (isDashboardPayload(result.structuredContent)) {
        applyPayload(result.structuredContent);
      }
      setActionMessage('本地配额快照已清空');
      window.setTimeout(() => setActionMessage(null), 2200);
    } finally {
      setSavingSettings(false);
    }
  };

  const canSendMessage = Boolean(app?.getHostCapabilities()?.message);

  const handleSendSummaryToChat = async () => {
    if (!app || !payload || !canSendMessage) return;
    const w = payload.localUsage.windows[localWindow];
    const lines: string[] = [
      `Antigravity App 用量摘要（${WINDOW_LABELS[localWindow]}）：`,
      `- 总计 ${formatTokens(w.totals.totalTokens)} tokens（新增输入 ${formatTokens(w.totals.freshInputTokens)} / 缓存命中 ${formatTokens(w.totals.cacheReadTokens)} [${w.totals.cacheHitRate}%] / 输出 ${formatTokens(w.totals.outputTokens)}）`,
      `- 调用次数：${w.totals.calls} 次模型调用，${w.totals.toolCalls} 次工具调用，覆盖 ${w.activeConversations} 个会话`,
    ];
    if (payload.diagnostics.status === 'ok' && payload.latest) {
      lines.push(
        `- 官方剩余配额：最低 ${payload.latest.summary.lowestRemainingPercent}%，平均 ${payload.latest.summary.averageRemainingPercent}%`,
      );
    }
    await app.sendMessage({
      role: 'user',
      content: [{ type: 'text', text: lines.join('\n') }],
    });
  };

  const recentSnapshots = useMemo(() => {
    if (!payload) return [];
    return [...payload.history].reverse().slice(0, 12);
  }, [payload]);

  const computeDelta = (
    current: QuotaSnapshot,
    previous: QuotaSnapshot | undefined,
  ): number | null => {
    if (!previous) return null;
    const diff =
      current.summary.averageRemainingPercent -
      previous.summary.averageRemainingPercent;
    return Math.round(diff * 10) / 10;
  };

  if (connectError) {
    return (
      <div className="app-shell">
        <div className="setup-card">
          <h3 className="setup-title">连接 MCP 宿主失败</h3>
          <p className="setup-desc">{connectError.message}</p>
        </div>
      </div>
    );
  }

  const latest = payload?.latest ?? null;
  const config = payload?.config;
  const alerts = payload?.alerts ?? [];
  const local = payload?.localUsage;
  const activeWindowData = local?.windows[localWindow];
  const hasCliQuota = payload?.diagnostics.status === 'ok' && Boolean(latest);

  const combinedStatus: AlertLevel | 'neutral' = (() => {
    if (!payload) return 'neutral';
    const statuses: AlertLevel[] = [];
    if (local?.available) statuses.push(local.overallStatus);
    if (hasCliQuota && latest) statuses.push(latest.summary.overallStatus);
    if (statuses.includes('critical')) return 'critical';
    if (statuses.includes('warning')) return 'warning';
    if (statuses.length > 0) return 'ok';
    return 'neutral';
  })();

  const modeBadge =
    payload?.mode === 'dual'
      ? '双源模式 · App + agy'
      : payload?.mode === 'local-only'
        ? '免 CLI 模式 · App 本地监控'
        : 'CLI 模式';

  return (
    <div className={`app-shell ${isCompact ? 'is-compact' : ''}`}>
      {/* Header */}
      <header className="header">
        <div className="header-left">
          <div className="logo-badge" aria-hidden="true">
            <svg width={isCompact ? '15' : '20'} height={isCompact ? '15' : '20'} viewBox="0 0 128 128" fill="none">
              <path
                d="M 28 92 A 44 44 0 1 1 100 92"
                stroke="#334155"
                strokeWidth="12"
                strokeLinecap="round"
              />
              <path
                d="M 28 92 A 44 44 0 1 1 92 42"
                stroke="#38BDF8"
                strokeWidth="12"
                strokeLinecap="round"
              />
              <circle cx="64" cy="70" r="8" fill="#F8FAFC" />
            </svg>
          </div>
          <div className="title-wrap">
            <div className="title-row">
              <h1 className="title">Antigravity 额度监控</h1>
              <span className={`status-pill ${combinedStatus}`}>
                <span className="status-dot" />
                {statusLabel(combinedStatus)}
              </span>
              {payload && !isCompact && (
                <span className="status-pill neutral">{modeBadge}</span>
              )}
            </div>
            <p className="subtitle">
              {payload
                ? `${formatLocalTime(local?.scannedAt ?? payload.diagnostics.fetchedAt)}${
                    autoRefreshSeconds > 0
                      ? ` · ${autoRefreshSeconds}s 自动刷新`
                      : ' · 手动刷新'
                  }`
                : '正在扫描 Antigravity App 用量数据...'}
            </p>
          </div>
        </div>

        <div className="header-actions">
          {actionMessage && (
            <span className="section-meta" style={{ color: 'var(--ok)' }}>
              {actionMessage}
            </span>
          )}
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => setCompactOverride(!isCompact)}
            title="切换紧凑 HUD 模式或完整仪表盘"
          >
            {isCompact ? '完整' : '紧凑'}
          </button>
          {canSendMessage && payload && !isCompact && (
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => void handleSendSummaryToChat()}
            >
              发送摘要到对话
            </button>
          )}
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => setShowSettings((prev) => !prev)}
          >
            {showSettings ? '收起' : isCompact ? '设置' : '预算与预警'}
          </button>
          <button
            type="button"
            className="btn btn-sm btn-primary"
            disabled={refreshing || !isConnected}
            onClick={() => void refreshData(true)}
          >
            {refreshing && <span className="spinner" />}
            {refreshing ? '...' : '刷新'}
          </button>
        </div>
      </header>

      {/* Settings Drawer */}
      {showSettings && config && (
        <SettingsDrawer
          config={config}
          capsuleSupported={Boolean(payload?.capsuleSupported)}
          saving={savingSettings}
          totalHistoryCount={payload?.totalHistoryCount ?? 0}
          onSave={handleSaveSettings}
          onClearHistory={handleClearHistory}
          onClose={() => setShowSettings(false)}
        />
      )}

      {/* Initial Loading State */}
      {loading && !payload && (
        <div className="section-card">
          <div className="empty-state">
            <span className="spinner" /> 正在读取 Antigravity App 本地用量数据...
          </div>
        </div>
      )}

      {/* ==================== COMPACT HUD MODE (AUX PANE) ==================== */}
      {payload && isCompact && (
        <CompactHud
          payload={payload}
          localWindow={localWindow}
          onSelectWindow={setLocalWindow}
          onExpandFull={() => setCompactOverride(false)}
          onOpenSettings={() => setShowSettings((prev) => !prev)}
          nowMs={nowMs}
        />
      )}

      {/* Primary View Mode Tabs (Full Mode) */}
      {payload && !isCompact && (
        <div
          className="controls-row"
          style={{ justifyContent: 'space-between' }}
        >
          <div className="segmented" role="tablist" aria-label="监控视图">
            <button
              type="button"
              className={`seg-btn ${activeTab === 'local' ? 'active' : ''}`}
              onClick={() => {
                userSwitchedTabRef.current = true;
                setActiveTab('local');
              }}
            >
              App 实时消耗（免 CLI）
            </button>
            <button
              type="button"
              className={`seg-btn ${activeTab === 'cli' ? 'active' : ''}`}
              onClick={() => {
                userSwitchedTabRef.current = true;
                setActiveTab('cli');
              }}
            >
              官方剩余配额（{hasCliQuota ? '已连接 agy' : '可选 agy'}）
            </button>
          </div>

          {activeTab === 'local' && (
            <div className="segmented" role="tablist" aria-label="统计窗口">
              {(
                ['last5h', 'last24h', 'last7d', 'allTime'] as LocalWindowKey[]
              ).map((key) => (
                <button
                  key={key}
                  type="button"
                  className={`seg-btn ${localWindow === key ? 'active' : ''}`}
                  onClick={() => setLocalWindow(key)}
                >
                  {key === 'last5h'
                    ? '5 小时'
                    : key === 'last24h'
                      ? '24 小时'
                      : key === 'last7d'
                        ? '7 天'
                        : '全部'}
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {/* ==================== TAB 1: ZERO-CLI APP USAGE ==================== */}
      {payload && !isCompact && activeTab === 'local' && local && config && (
        <>
          {!local.available && (
            <div className="setup-card">
              <h3 className="setup-title">未能读取本地对话日志目录</h3>
              <p className="setup-desc">
                {local.errorMessage ?? `目录不存在：${local.brainDir}`}
              </p>
              <button
                type="button"
                className="btn btn-sm"
                style={{ alignSelf: 'flex-start' }}
                onClick={() => setShowSettings(true)}
              >
                配置 brain 日志目录
              </button>
            </div>
          )}

          {/* Budget Alerts Banner */}
          {local.budgets.some((b) => b.alertLevel !== 'ok') && (
            <div
              className={`alert-banner ${
                local.budgets.some((b) => b.alertLevel === 'critical')
                  ? 'critical'
                  : 'warning'
              }`}
              role="alert"
            >
              <div className="alert-banner-title">
                {local.budgets.some((b) => b.alertLevel === 'critical')
                  ? '紧急：Token 预算即将耗尽'
                  : '提醒：Token 消耗接近预算上限'}
              </div>
              <ul className="alert-list">
                {local.budgets
                  .filter((b) => b.alertLevel !== 'ok')
                  .map((b) => (
                    <li key={b.window}>
                      <strong>{b.label}</strong>：已消耗{' '}
                      <strong>{formatTokens(b.usedTokens)}</strong> /{' '}
                      {formatTokens(b.budgetTokens)}（已用 {b.usedPercent}%，剩余{' '}
                      {b.remainingPercent}%）
                    </li>
                  ))}
              </ul>
            </div>
          )}

          {/* KPI Strip */}
          {local.available && activeWindowData && (
            <section className="kpi-grid" aria-label="App 实时消耗指标">
              <div className="kpi-card">
                <span className="kpi-label">
                  {WINDOW_LABELS[localWindow]}总消耗
                </span>
                <span className="kpi-value">
                  {formatTokens(activeWindowData.totals.totalTokens)}
                </span>
                <span className="kpi-sub">
                  新增输入{' '}
                  {formatTokens(activeWindowData.totals.freshInputTokens)} · 输出{' '}
                  {formatTokens(activeWindowData.totals.outputTokens)}
                </span>
              </div>

              <div className="kpi-card">
                <span className="kpi-label">Prompt 缓存命中率</span>
                <span className="kpi-value ok">
                  {activeWindowData.totals.cacheHitRate.toFixed(1)}%
                </span>
                <span className="kpi-sub">
                  缓存读取{' '}
                  {formatTokens(activeWindowData.totals.cacheReadTokens)} tokens
                </span>
              </div>

              <div className="kpi-card">
                <span className="kpi-label">模型调用 / 工具调用</span>
                <span className="kpi-value">
                  {activeWindowData.totals.calls}
                </span>
                <span className="kpi-sub">
                  工具调用 {activeWindowData.totals.toolCalls} 次 · 非缓存{' '}
                  {formatTokens(activeWindowData.totals.billedTokens)}
                </span>
              </div>

              <div className="kpi-card">
                <span className="kpi-label">活跃会话</span>
                <span className="kpi-value">
                  {activeWindowData.activeConversations}
                </span>
                <span className="kpi-sub">
                  共扫描 {local.scannedConversations} 个本地会话
                </span>
              </div>
            </section>
          )}

          {/* Custom Token Budget Progress (if configured) */}
          {local.available && local.budgets.length > 0 && (
            <section className="section-card">
              <div className="section-header">
                <h2 className="section-title">自定义 Token 预算水位</h2>
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => setShowSettings(true)}
                >
                  调整预算
                </button>
              </div>
              <div className="groups-grid">
                {local.budgets.map((b) => {
                  const warnMarkerLeft = 100 - config.warningThresholdPercent;
                  const critMarkerLeft = 100 - config.criticalThresholdPercent;
                  return (
                    <article
                      key={b.window}
                      className={`group-card ${b.alertLevel}`}
                    >
                      <div className="group-header">
                        <h3 className="group-name">{b.label}</h3>
                        <span className={`status-pill ${b.alertLevel}`}>
                          剩余 {b.remainingPercent.toFixed(1)}%
                        </span>
                      </div>
                      <div className="bucket-meta">
                        <span className="bucket-used">
                          已用 {formatTokens(b.usedTokens)} /{' '}
                          {formatTokens(b.budgetTokens)}
                        </span>
                        <span className={`bucket-rem ${b.alertLevel}`}>
                          {b.usedPercent.toFixed(1)}%
                        </span>
                      </div>
                      <div className="progress-track">
                        <div
                          className={`progress-fill ${b.alertLevel}`}
                          style={{ width: `${Math.min(100, b.usedPercent)}%` }}
                        />
                        <div
                          className="threshold-marker"
                          style={{
                            left: `${warnMarkerLeft}%`,
                            background: '#f59e0b',
                          }}
                        />
                        <div
                          className="threshold-marker"
                          style={{
                            left: `${critMarkerLeft}%`,
                            background: '#ef4444',
                          }}
                        />
                      </div>
                    </article>
                  );
                })}
              </div>
            </section>
          )}

          {/* Per-Model Breakdown */}
          {local.available && activeWindowData && (
            <section className="section-card">
              <div className="section-header">
                <h2 className="section-title">
                  各模型 Token 消耗分布（{WINDOW_LABELS[localWindow]}）
                </h2>
                <span className="section-meta">
                  实时直读 Antigravity App 本地对话日志，无需 CLI
                </span>
              </div>

              {activeWindowData.byModel.length === 0 ? (
                <div className="empty-state">
                  {WINDOW_LABELS[localWindow]}内暂无模型调用记录，可切换更长时间窗口查看。
                </div>
              ) : (
                <div className="groups-grid">
                  {activeWindowData.byModel.map((m) => (
                    <article key={m.modelId} className="group-card">
                      <div className="group-header">
                        <h3 className="group-name">{m.displayName}</h3>
                        <span className="status-pill neutral">
                          占比 {m.sharePercent.toFixed(1)}%
                        </span>
                      </div>

                      <div className="bucket-meta">
                        <span className="bucket-label">
                          总计 {formatTokens(m.totalTokens)} tokens
                        </span>
                        <span className="bucket-used">
                          {m.calls} 次调用 · 缓存 {m.cacheHitRate.toFixed(1)}%
                        </span>
                      </div>

                      <div className="progress-track">
                        <div
                          className="progress-fill ok"
                          style={{ width: `${Math.max(2, m.sharePercent)}%` }}
                        />
                      </div>

                      <div className="bucket-footer">
                        <span>
                          新增 {formatTokens(m.freshInputTokens)} · 缓存{' '}
                          {formatTokens(m.cacheReadTokens)} · 输出{' '}
                          {formatTokens(m.outputTokens)}
                        </span>
                        <span>{formatLocalTime(m.lastUsedAt)}</span>
                      </div>
                    </article>
                  ))}
                </div>
              )}
            </section>
          )}

          {/* 24h / 7d Stacked Bar Trend Chart */}
          {local.available && (
            <section className="section-card">
              <div className="section-header">
                <h2 className="section-title">Antigravity App 消耗趋势</h2>
                <span className="section-meta">
                  自动聚合最近 24 小时与 7 天的真实请求日志
                </span>
              </div>
              <LocalTrendChart
                hourly24h={local.series.hourly24h}
                daily7d={local.series.daily7d}
              />
            </section>
          )}

          {/* Recent Conversations Table */}
          {local.available && local.recentConversations.length > 0 && (
            <section className="section-card">
              <div className="section-header">
                <h2 className="section-title">最近活跃会话消耗明细</h2>
                <span className="section-meta">
                  展示最近 {local.recentConversations.length} 个会话
                </span>
              </div>
              <div className="table-wrap">
                <table className="history-table">
                  <thead>
                    <tr>
                      <th>会话 ID</th>
                      <th>使用模型</th>
                      <th>调用</th>
                      <th>新增输入</th>
                      <th>缓存命中</th>
                      <th>输出</th>
                      <th>总计</th>
                      <th>最近活跃</th>
                    </tr>
                  </thead>
                  <tbody>
                    {local.recentConversations.map((conv) => (
                      <tr key={conv.conversationId}>
                        <td
                          style={{
                            fontFamily: 'ui-monospace, SFMono-Regular, monospace',
                            fontSize: 11,
                          }}
                          title={conv.conversationId}
                        >
                          {conv.conversationId.slice(0, 8)}…
                        </td>
                        <td>{conv.models.slice(0, 2).join(', ')}</td>
                        <td>{conv.calls}</td>
                        <td>{formatTokens(conv.freshInputTokens)}</td>
                        <td>
                          {formatTokens(conv.cacheReadTokens)} (
                          {conv.cacheHitRate}%)
                        </td>
                        <td>{formatTokens(conv.outputTokens)}</td>
                        <td>
                          <strong>{formatTokens(conv.totalTokens)}</strong>
                        </td>
                        <td>{formatLocalTime(conv.lastActiveAt)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          )}
        </>
      )}

      {/* ==================== TAB 2: OFFICIAL AGY CLI QUOTA ==================== */}
      {payload && !isCompact && activeTab === 'cli' && config && (
        <>
          {payload.diagnostics.status !== 'ok' && (
            <SetupBanner
              diagnostics={payload.diagnostics}
              refreshing={refreshing}
              onRetry={() => void refreshData(true)}
              onOpenSettings={() => setShowSettings(true)}
            />
          )}

          {alerts.length > 0 && (
            <div
              className={`alert-banner ${
                alerts.some((a) => a.level === 'critical')
                  ? 'critical'
                  : 'warning'
              }`}
              role="alert"
            >
              <div className="alert-banner-title">
                {alerts.some((a) => a.level === 'critical')
                  ? '紧急低额度预警'
                  : '低额度预警提醒'}
                （共 {alerts.length} 项）
              </div>
              <ul className="alert-list">
                {alerts.map((alert) => (
                  <li key={`${alert.groupId}-${alert.bucketId}`}>
                    <strong>{alert.groupDescription}</strong> ·{' '}
                    {alert.bucketLabel}：已消耗 {alert.usedPercent}%，剩余{' '}
                    <strong>{alert.remainingPercent}%</strong>（低于阈值{' '}
                    {alert.thresholdPercent}%，重置：
                    {formatCountdown(alert.resetTime, nowMs)}）
                  </li>
                ))}
              </ul>
            </div>
          )}

          {latest && (
            <>
              <section className="kpi-grid" aria-label="官方配额核心指标">
                <div className="kpi-card">
                  <span className="kpi-label">最低剩余额度</span>
                  <span className={`kpi-value ${latest.summary.overallStatus}`}>
                    {latest.summary.lowestRemainingPercent.toFixed(1)}%
                  </span>
                  <span className="kpi-sub">
                    已消耗{' '}
                    {(100 - latest.summary.lowestRemainingPercent).toFixed(1)}%
                  </span>
                </div>

                <div className="kpi-card">
                  <span className="kpi-label">全模型平均剩余</span>
                  <span className="kpi-value">
                    {latest.summary.averageRemainingPercent.toFixed(1)}%
                  </span>
                  <span className="kpi-sub">
                    覆盖 {latest.groups.length} 个分组 /{' '}
                    {latest.summary.totalBuckets} 个窗口
                  </span>
                </div>

                <div className="kpi-card">
                  <span className="kpi-label">最近一次额度重置</span>
                  <span className="kpi-value" style={{ fontSize: 16 }}>
                    {formatCountdown(latest.summary.nextResetTime, nowMs)}
                  </span>
                  <span className="kpi-sub">
                    预计时间：{formatLocalTime(latest.summary.nextResetTime)}
                  </span>
                </div>

                <div className="kpi-card">
                  <span className="kpi-label">
                    {latest.creditsRemaining !== undefined
                      ? '剩余 AI Credits'
                      : '本地配额快照'}
                  </span>
                  <span className="kpi-value">
                    {latest.creditsRemaining !== undefined
                      ? latest.creditsRemaining
                      : payload.totalHistoryCount}
                  </span>
                  <span className="kpi-sub">
                    预警阈值：&lt;={config.warningThresholdPercent}% / &lt;=
                    {config.criticalThresholdPercent}%
                  </span>
                </div>
              </section>

              <section className="section-card">
                <div className="section-header">
                  <h2 className="section-title">各模型分组官方剩余配额</h2>
                  <span className="section-meta">
                    进度条显示已消耗比例，虚线标注预警水位
                  </span>
                </div>

                <div className="groups-grid">
                  {latest.groups.map((group) => (
                    <article
                      key={group.id}
                      className={`group-card ${group.alertLevel}`}
                    >
                      <div className="group-header">
                        <h3 className="group-name">{group.description}</h3>
                        <span className={`status-pill ${group.alertLevel}`}>
                          剩余 {group.lowestRemainingPercent.toFixed(1)}%
                        </span>
                      </div>

                      {group.buckets.map((bucket: QuotaBucket) => {
                        const warnMarkerLeft =
                          100 - config.warningThresholdPercent;
                        const critMarkerLeft =
                          100 - config.criticalThresholdPercent;
                        return (
                          <div key={bucket.id} className="bucket-row">
                            <div className="bucket-meta">
                              <span className="bucket-label">
                                {bucket.label}
                              </span>
                              <span className="bucket-stats">
                                <span className="bucket-used">
                                  已用 {bucket.usedPercent.toFixed(1)}%
                                </span>
                                <span
                                  className={`bucket-rem ${bucket.alertLevel}`}
                                >
                                  剩余 {bucket.remainingPercent.toFixed(1)}%
                                </span>
                              </span>
                            </div>

                            <div className="progress-track">
                              <div
                                className={`progress-fill ${bucket.alertLevel}`}
                                style={{ width: `${bucket.usedPercent}%` }}
                              />
                              <div
                                className="threshold-marker"
                                style={{
                                  left: `${warnMarkerLeft}%`,
                                  background: '#f59e0b',
                                }}
                              />
                              <div
                                className="threshold-marker"
                                style={{
                                  left: `${critMarkerLeft}%`,
                                  background: '#ef4444',
                                }}
                              />
                            </div>

                            <div className="bucket-footer">
                              <span>
                                {bucket.isUninitialized
                                  ? '尚未触发窗口（100% 可用）'
                                  : `重置倒计时：${formatCountdown(bucket.resetTime, nowMs)}`}
                              </span>
                              <span>
                                {bucket.isUninitialized
                                  ? '待首次请求'
                                  : formatLocalTime(bucket.resetTime)}
                              </span>
                            </div>
                          </div>
                        );
                      })}
                    </article>
                  ))}
                </div>
              </section>
            </>
          )}

          {payload.history.length > 0 && (
            <section className="section-card">
              <div className="section-header">
                <h2 className="section-title">官方配额快照趋势</h2>
                <span className="section-meta">
                  已记录 {payload.totalHistoryCount} 条快照
                </span>
              </div>
              <TrendChart history={payload.history} config={payload.config} />
            </section>
          )}

          {recentSnapshots.length > 0 && (
            <section className="section-card">
              <div className="section-header">
                <h2 className="section-title">最近配额快照记录</h2>
              </div>
              <div className="table-wrap">
                <table className="history-table">
                  <thead>
                    <tr>
                      <th>采集时间</th>
                      <th>最低剩余</th>
                      <th>平均剩余</th>
                      <th>较上次变化</th>
                      <th>状态</th>
                    </tr>
                  </thead>
                  <tbody>
                    {recentSnapshots.map((snap, idx) => {
                      const prev = recentSnapshots[idx + 1];
                      const delta = computeDelta(snap, prev);
                      return (
                        <tr key={snap.capturedAt + idx}>
                          <td>{formatLocalTime(snap.capturedAt)}</td>
                          <td>
                            {snap.summary.lowestRemainingPercent.toFixed(1)}%
                          </td>
                          <td>
                            {snap.summary.averageRemainingPercent.toFixed(1)}%
                          </td>
                          <td>
                            {delta === null ? (
                              '—'
                            ) : delta === 0 ? (
                              '0.0%'
                            ) : (
                              <span
                                className={
                                  delta > 0 ? 'delta-pos' : 'delta-neg'
                                }
                              >
                                {delta > 0
                                  ? `+${delta.toFixed(1)}%`
                                  : `${delta.toFixed(1)}%`}
                              </span>
                            )}
                          </td>
                          <td>
                            <span
                              className={`status-pill ${snap.summary.overallStatus}`}
                            >
                              {statusLabel(snap.summary.overallStatus)}
                            </span>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </section>
          )}
        </>
      )}
    </div>
  );
};
