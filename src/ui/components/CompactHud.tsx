import React, { useMemo, useState } from 'react';
import type {
  DashboardPayload,
  TimeSeriesBucket,
} from '../../shared/types.js';

type LocalWindowKey = 'last5h' | 'last24h' | 'last7d' | 'allTime';
type MiniRange = '24h' | '7d';
type MiniScale = 'total' | 'billed';

interface CompactHudProps {
  payload: DashboardPayload;
  localWindow: LocalWindowKey;
  onSelectWindow: (w: LocalWindowKey) => void;
  onExpandFull: () => void;
  onOpenSettings: () => void;
  nowMs: number;
}

function formatTokens(n: number): string {
  if (n >= 1_000_000_000) return `${(n / 1_000_000_000).toFixed(2)}B`;
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(2)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}K`;
  return String(n);
}

function formatShortCountdown(resetTime: string | null, nowMs: number): string {
  if (!resetTime) return '未触发';
  const diff = Date.parse(resetTime) - nowMs;
  if (Number.isNaN(diff)) return '未知';
  if (diff <= 0) return '即将重置';
  const totalMin = Math.floor(diff / 60_000);
  const days = Math.floor(totalMin / 1440);
  const hours = Math.floor((totalMin % 1440) / 60);
  const mins = totalMin % 60;
  if (days > 0) return `${days}d ${hours}h`;
  if (hours > 0) return `${hours}h ${mins}m`;
  return `${mins}m`;
}

const WINDOW_SHORT: Record<LocalWindowKey, string> = {
  last5h: '5h',
  last24h: '24h',
  last7d: '7d',
  allTime: '全部',
};

const WINDOW_FULL: Record<LocalWindowKey, string> = {
  last5h: '最近 5 小时',
  last24h: '最近 24 小时',
  last7d: '最近 7 天',
  allTime: '全部累计',
};

export const CompactHud: React.FC<CompactHudProps> = ({
  payload,
  localWindow,
  onSelectWindow,
  onExpandFull,
  onOpenSettings,
  nowMs,
}) => {
  const [miniRange, setMiniRange] = useState<MiniRange>('24h');
  const [miniScale, setMiniScale] = useState<MiniScale>('total');
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  const local = payload.localUsage;
  const win = local.windows[localWindow];
  const buckets: TimeSeriesBucket[] =
    miniRange === '24h' ? local.series.hourly24h : local.series.daily7d;

  const maxBucketVal = useMemo(() => {
    const peak = buckets.reduce((m, b) => {
      const v = miniScale === 'total' ? b.totalTokens : b.billedTokens;
      return Math.max(m, v);
    }, 0);
    return peak > 0 ? peak : 1;
  }, [buckets, miniScale]);

  const hovered = hoverIdx !== null ? buckets[hoverIdx] : null;
  const totalForBar = Math.max(1, win.totals.totalTokens);
  const freshPct = (win.totals.freshInputTokens / totalForBar) * 100;
  const outputPct = (win.totals.outputTokens / totalForBar) * 100;
  const cachePct = (win.totals.cacheReadTokens / totalForBar) * 100;

  const hasCliQuota =
    payload.diagnostics.status === 'ok' && Boolean(payload.latest);

  const svgW = 320;
  const svgH = 104;
  const padTop = 8;
  const padBottom = 18;
  const plotH = svgH - padTop - padBottom;
  const slotW = buckets.length > 0 ? svgW / buckets.length : svgW;
  const barW = Math.max(4, Math.min(22, slotW * 0.66));

  return (
    <div className="hud-stack">
      {/* Window Selector */}
      <div className="hud-window-bar">
        <div className="segmented" style={{ width: '100%' }}>
          {(['last5h', 'last24h', 'last7d', 'allTime'] as LocalWindowKey[]).map(
            (key) => (
              <button
                key={key}
                type="button"
                className={`seg-btn ${localWindow === key ? 'active' : ''}`}
                style={{ flex: 1 }}
                onClick={() => onSelectWindow(key)}
              >
                {WINDOW_SHORT[key]}
              </button>
            ),
          )}
        </div>
      </div>

      {/* Hero Summary Card */}
      <section className="hud-card">
        <div className="hud-hero-top">
          <div>
            <div className="hud-eyebrow">{WINDOW_FULL[localWindow]}总消耗</div>
            <div className="hud-big-num">
              {formatTokens(win.totals.totalTokens)}
              <span className="hud-unit">tokens</span>
            </div>
          </div>
          <div className="hud-hero-badges">
            <span className="status-pill ok">
              缓存 {win.totals.cacheHitRate.toFixed(0)}%
            </span>
            <span className="status-pill neutral">
              {win.totals.calls} 次调用
            </span>
          </div>
        </div>

        {/* 3-segment composition bar */}
        <div className="hud-comp-bar" aria-label="Token 构成比例">
          {freshPct > 0 && (
            <div
              className="hud-comp-seg"
              style={{ width: `${freshPct}%`, background: '#38bdf8' }}
              title={`新增输入 ${formatTokens(win.totals.freshInputTokens)}`}
            />
          )}
          {outputPct > 0 && (
            <div
              className="hud-comp-seg"
              style={{ width: `${outputPct}%`, background: '#a78bfa' }}
              title={`输出 ${formatTokens(win.totals.outputTokens)}`}
            />
          )}
          {cachePct > 0 && (
            <div
              className="hud-comp-seg"
              style={{ width: `${cachePct}%`, background: '#34d399' }}
              title={`缓存读取 ${formatTokens(win.totals.cacheReadTokens)}`}
            />
          )}
        </div>

        <div className="hud-metric-grid">
          <div className="hud-mini-stat">
            <span className="hud-stat-label">
              <span className="legend-dot" style={{ background: '#38bdf8' }} />
              新增输入
            </span>
            <strong>{formatTokens(win.totals.freshInputTokens)}</strong>
          </div>
          <div className="hud-mini-stat">
            <span className="hud-stat-label">
              <span className="legend-dot" style={{ background: '#a78bfa' }} />
              输出
            </span>
            <strong>{formatTokens(win.totals.outputTokens)}</strong>
          </div>
          <div className="hud-mini-stat">
            <span className="hud-stat-label">
              <span className="legend-dot" style={{ background: '#34d399' }} />
              缓存读取
            </span>
            <strong>{formatTokens(win.totals.cacheReadTokens)}</strong>
          </div>
        </div>

        {/* Inline custom budgets if configured */}
        {local.budgets.length > 0 && (
          <div className="hud-budgets">
            {local.budgets.map((b) => (
              <div key={b.window} className="hud-budget-row">
                <div className="hud-row-head">
                  <span className="hud-budget-label">{b.label}</span>
                  <span className={`bucket-rem ${b.alertLevel}`}>
                    {b.usedPercent.toFixed(1)}% ({formatTokens(b.usedTokens)}/
                    {formatTokens(b.budgetTokens)})
                  </span>
                </div>
                <div className="progress-track" style={{ height: 6 }}>
                  <div
                    className={`progress-fill ${b.alertLevel}`}
                    style={{ width: `${Math.min(100, b.usedPercent)}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Mini Interactive Trend Spark-Bars */}
      <section className="hud-card">
        <div className="hud-row-head">
          <div className="hud-card-title">
            {hovered
              ? `${hovered.label} · ${formatTokens(
                  miniScale === 'total'
                    ? hovered.totalTokens
                    : hovered.billedTokens,
                )} (${hovered.calls}次)`
              : '消耗趋势'}
          </div>
          <div className="hud-mini-controls">
            <button
              type="button"
              className={`hud-chip-btn ${miniRange === '24h' ? 'active' : ''}`}
              onClick={() => {
                setMiniRange('24h');
                setHoverIdx(null);
              }}
            >
              24h
            </button>
            <button
              type="button"
              className={`hud-chip-btn ${miniRange === '7d' ? 'active' : ''}`}
              onClick={() => {
                setMiniRange('7d');
                setHoverIdx(null);
              }}
            >
              7d
            </button>
            <button
              type="button"
              className={`hud-chip-btn ${miniScale === 'billed' ? 'active' : ''}`}
              onClick={() =>
                setMiniScale((prev) => (prev === 'total' ? 'billed' : 'total'))
              }
              title="切换总 Token（含缓存）或仅新增+输出"
            >
              {miniScale === 'total' ? '含缓存' : '非缓存'}
            </button>
          </div>
        </div>

        <svg
          className="chart-svg"
          viewBox={`0 0 ${svgW} ${svgH}`}
          role="img"
          aria-label="迷你消耗趋势图"
          onMouseLeave={() => setHoverIdx(null)}
        >
          <line
            x1={0}
            y1={padTop + plotH}
            x2={svgW}
            y2={padTop + plotH}
            stroke="var(--border-1)"
            strokeWidth="1"
          />
          {buckets.map((b, idx) => {
            const cx = idx * slotW + slotW / 2;
            const x = cx - barW / 2;
            const freshH = (b.freshInputTokens / maxBucketVal) * plotH;
            const outH = (b.outputTokens / maxBucketVal) * plotH;
            const cacheH =
              miniScale === 'total'
                ? (b.cacheReadTokens / maxBucketVal) * plotH
                : 0;

            const base = padTop + plotH;
            const yFresh = base - freshH;
            const yOut = yFresh - outH;
            const yCache = yOut - cacheH;
            const showTick =
              miniRange === '7d' ||
              idx === 0 ||
              idx === 6 ||
              idx === 12 ||
              idx === 18 ||
              idx === buckets.length - 1;

            return (
              <g
                key={b.bucketStart}
                onMouseEnter={() => setHoverIdx(idx)}
                style={{ cursor: 'pointer' }}
              >
                {hoverIdx === idx && (
                  <rect
                    x={idx * slotW}
                    y={padTop}
                    width={slotW}
                    height={plotH}
                    fill="var(--bg-3)"
                    rx="3"
                  />
                )}
                {freshH > 0 && (
                  <rect
                    x={x}
                    y={yFresh}
                    width={barW}
                    height={Math.max(1.5, freshH)}
                    fill="#38bdf8"
                    rx="1.5"
                  />
                )}
                {outH > 0 && (
                  <rect
                    x={x}
                    y={yOut}
                    width={barW}
                    height={Math.max(1.5, outH)}
                    fill="#a78bfa"
                    rx="1.5"
                  />
                )}
                {cacheH > 0 && (
                  <rect
                    x={x}
                    y={yCache}
                    width={barW}
                    height={Math.max(1.5, cacheH)}
                    fill="#34d399"
                    rx="1.5"
                  />
                )}
                <rect
                  x={idx * slotW}
                  y={padTop}
                  width={slotW}
                  height={plotH}
                  fill="transparent"
                />
                {showTick && (
                  <text
                    x={cx}
                    y={svgH - 4}
                    textAnchor="middle"
                    fontSize="9"
                    fill="var(--text-3)"
                  >
                    {miniRange === '24h' ? b.label.slice(0, 2) : b.label}
                  </text>
                )}
              </g>
            );
          })}
        </svg>
      </section>

      {/* Compact Official Quota Bars (if agy CLI is connected) */}
      {hasCliQuota && payload.latest && (
        <section className="hud-card">
          <div className="hud-row-head">
            <span className="hud-card-title">官方剩余配额 (agy)</span>
            <span className={`status-pill ${payload.latest.summary.overallStatus}`}>
              最低 {payload.latest.summary.lowestRemainingPercent.toFixed(0)}%
            </span>
          </div>
          <div className="hud-model-list">
            {payload.latest.groups.flatMap((g) =>
              g.buckets.map((b) => (
                <div key={`${g.id}-${b.id}`} className="hud-model-row">
                  <div className="hud-row-head">
                    <span className="hud-model-name">
                      {g.description} · {b.label}
                    </span>
                    <span className={`bucket-rem ${b.alertLevel}`}>
                      剩 {b.remainingPercent.toFixed(0)}% ·{' '}
                      {formatShortCountdown(b.resetTime, nowMs)}
                    </span>
                  </div>
                  <div className="progress-track" style={{ height: 5 }}>
                    <div
                      className={`progress-fill ${b.alertLevel}`}
                      style={{ width: `${b.usedPercent}%` }}
                    />
                  </div>
                </div>
              )),
            )}
          </div>
        </section>
      )}

      {/* Compact Per-Model List */}
      <section className="hud-card">
        <div className="hud-row-head">
          <span className="hud-card-title">模型分布</span>
          <span className="section-meta">
            {win.activeConversations} 个活跃会话 / 共 {local.scannedConversations} 个
          </span>
        </div>

        {win.byModel.length === 0 ? (
          <div className="empty-state" style={{ padding: '12px 6px' }}>
            {WINDOW_FULL[localWindow]}内暂无调用
          </div>
        ) : (
          <div className="hud-model-list">
            {win.byModel.slice(0, 5).map((m) => (
              <div key={m.modelId} className="hud-model-row">
                <div className="hud-row-head">
                  <span className="hud-model-name">{m.displayName}</span>
                  <span className="hud-model-val">
                    {formatTokens(m.totalTokens)} ({m.sharePercent.toFixed(0)}%)
                  </span>
                </div>
                <div className="progress-track" style={{ height: 5 }}>
                  <div
                    className="progress-fill ok"
                    style={{ width: `${Math.max(3, m.sharePercent)}%` }}
                  />
                </div>
                <div className="hud-model-sub">
                  <span>
                    新增 {formatTokens(m.freshInputTokens)} · 输出{' '}
                    {formatTokens(m.outputTokens)}
                  </span>
                  <span>
                    {m.calls} 次 · 缓存 {m.cacheHitRate.toFixed(0)}%
                  </span>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Quick Footer Actions */}
      <div className="hud-footer">
        <button
          type="button"
          className="btn btn-sm"
          style={{ flex: 1 }}
          onClick={onOpenSettings}
        >
          设置预算预警
        </button>
        <button
          type="button"
          className="btn btn-sm"
          style={{ flex: 1 }}
          onClick={onExpandFull}
        >
          展开完整仪表盘
        </button>
      </div>
    </div>
  );
};
