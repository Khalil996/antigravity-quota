import React, { useMemo, useState } from 'react';
import type { TimeSeriesBucket } from '../../shared/types.js';

interface LocalTrendChartProps {
  hourly24h: TimeSeriesBucket[];
  daily7d: TimeSeriesBucket[];
}

type SeriesRange = '24h' | '7d';
type ScaleMode = 'total' | 'billed';

function formatCompactTokens(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(2)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}K`;
  return String(n);
}

export const LocalTrendChart: React.FC<LocalTrendChartProps> = ({
  hourly24h,
  daily7d,
}) => {
  const [range, setRange] = useState<SeriesRange>('24h');
  const [scaleMode, setScaleMode] = useState<ScaleMode>('total');
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  const buckets = range === '24h' ? hourly24h : daily7d;

  const maxValue = useMemo(() => {
    const peak = buckets.reduce((max, b) => {
      const val = scaleMode === 'total' ? b.totalTokens : b.billedTokens;
      return Math.max(max, val);
    }, 0);
    return peak > 0 ? peak : 1;
  }, [buckets, scaleMode]);

  const hasData = buckets.some((b) => b.totalTokens > 0);

  const width = 680;
  const height = 210;
  const padLeft = 48;
  const padRight = 14;
  const padTop = 14;
  const padBottom = 26;
  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;

  const slotW = buckets.length > 0 ? plotW / buckets.length : plotW;
  const barW = Math.max(6, Math.min(34, slotW * 0.62));

  const yFor = (val: number): number =>
    padTop + plotH - (Math.min(val, maxValue) / maxValue) * plotH;

  const hovered = hoverIdx !== null ? buckets[hoverIdx] : null;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      <div className="controls-row" style={{ justifyContent: 'space-between' }}>
        <div className="segmented" role="tablist" aria-label="时间粒度">
          <button
            type="button"
            className={`seg-btn ${range === '24h' ? 'active' : ''}`}
            onClick={() => {
              setRange('24h');
              setHoverIdx(null);
            }}
          >
            近 24 小时（按小时）
          </button>
          <button
            type="button"
            className={`seg-btn ${range === '7d' ? 'active' : ''}`}
            onClick={() => {
              setRange('7d');
              setHoverIdx(null);
            }}
          >
            近 7 天（按天）
          </button>
        </div>

        <div className="segmented" role="tablist" aria-label="统计口径">
          <button
            type="button"
            className={`seg-btn ${scaleMode === 'total' ? 'active' : ''}`}
            onClick={() => setScaleMode('total')}
          >
            总 Token（含缓存）
          </button>
          <button
            type="button"
            className={`seg-btn ${scaleMode === 'billed' ? 'active' : ''}`}
            onClick={() => setScaleMode('billed')}
          >
            新增输入 + 输出
          </button>
        </div>
      </div>

      {!hasData ? (
        <div className="empty-state">
          当前时间范围内暂无 Antigravity App 模型调用记录。
        </div>
      ) : (
        <div className="chart-wrap">
          <svg
            className="chart-svg"
            viewBox={`0 0 ${width} ${height}`}
            role="img"
            aria-label="Antigravity App Token 消耗趋势图"
            onMouseLeave={() => setHoverIdx(null)}
          >
            {[0, 0.25, 0.5, 0.75, 1].map((ratio) => {
              const tickVal = Math.round(maxValue * ratio);
              const y = yFor(tickVal);
              return (
                <g key={ratio}>
                  <line
                    x1={padLeft}
                    y1={y}
                    x2={width - padRight}
                    y2={y}
                    stroke="var(--border-1)"
                    strokeWidth="1"
                  />
                  <text
                    x={padLeft - 6}
                    y={y + 3.5}
                    textAnchor="end"
                    fontSize="10"
                    fill="var(--text-3)"
                  >
                    {formatCompactTokens(tickVal)}
                  </text>
                </g>
              );
            })}

            {buckets.map((b, idx) => {
              const cx = padLeft + idx * slotW + slotW / 2;
              const x = cx - barW / 2;
              const freshH = (b.freshInputTokens / maxValue) * plotH;
              const outputH = (b.outputTokens / maxValue) * plotH;
              const cacheH =
                scaleMode === 'total'
                  ? (b.cacheReadTokens / maxValue) * plotH
                  : 0;

              const base = padTop + plotH;
              const yFresh = base - freshH;
              const yOutput = yFresh - outputH;
              const yCache = yOutput - cacheH;

              const showLabel =
                range === '7d' ||
                idx % 4 === 0 ||
                idx === buckets.length - 1;

              return (
                <g
                  key={b.bucketStart}
                  onMouseEnter={() => setHoverIdx(idx)}
                  style={{ cursor: 'pointer' }}
                >
                  {hoverIdx === idx && (
                    <rect
                      x={padLeft + idx * slotW}
                      y={padTop}
                      width={slotW}
                      height={plotH}
                      fill="var(--bg-3)"
                      opacity="0.65"
                      rx="4"
                    />
                  )}

                  {freshH > 0 && (
                    <rect
                      x={x}
                      y={yFresh}
                      width={barW}
                      height={Math.max(1.5, freshH)}
                      fill="#38bdf8"
                      rx="2"
                    />
                  )}
                  {outputH > 0 && (
                    <rect
                      x={x}
                      y={yOutput}
                      width={barW}
                      height={Math.max(1.5, outputH)}
                      fill="#a78bfa"
                      rx="2"
                    />
                  )}
                  {cacheH > 0 && (
                    <rect
                      x={x}
                      y={yCache}
                      width={barW}
                      height={Math.max(1.5, cacheH)}
                      fill="#34d399"
                      rx="2"
                    />
                  )}

                  <rect
                    x={padLeft + idx * slotW}
                    y={padTop}
                    width={slotW}
                    height={plotH}
                    fill="transparent"
                  />

                  {showLabel && (
                    <text
                      x={cx}
                      y={height - 6}
                      textAnchor="middle"
                      fontSize="10"
                      fill="var(--text-3)"
                    >
                      {b.label}
                    </text>
                  )}
                </g>
              );
            })}
          </svg>

          {hovered && (
            <div className="chart-tooltip">
              <div className="tooltip-time">
                {hovered.label}（{hovered.calls} 次调用）
              </div>
              <div className="tooltip-row">
                <span style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
                  <span
                    className="legend-dot"
                    style={{ background: '#38bdf8' }}
                  />
                  新增输入
                </span>
                <strong>{formatCompactTokens(hovered.freshInputTokens)}</strong>
              </div>
              <div className="tooltip-row">
                <span style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
                  <span
                    className="legend-dot"
                    style={{ background: '#a78bfa' }}
                  />
                  输出
                </span>
                <strong>{formatCompactTokens(hovered.outputTokens)}</strong>
              </div>
              <div className="tooltip-row">
                <span style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
                  <span
                    className="legend-dot"
                    style={{ background: '#34d399' }}
                  />
                  缓存命中 ({hovered.cacheHitRate}%)
                </span>
                <strong>{formatCompactTokens(hovered.cacheReadTokens)}</strong>
              </div>
              <div
                className="tooltip-row"
                style={{
                  marginTop: 4,
                  paddingTop: 4,
                  borderTop: '1px solid var(--border-1)',
                }}
              >
                <span>总计</span>
                <strong>{formatCompactTokens(hovered.totalTokens)}</strong>
              </div>
            </div>
          )}
        </div>
      )}

      <div className="chart-legend">
        <span className="legend-chip" style={{ cursor: 'default' }}>
          <span className="legend-dot" style={{ background: '#38bdf8' }} />
          新增输入 (Fresh Input)
        </span>
        <span className="legend-chip" style={{ cursor: 'default' }}>
          <span className="legend-dot" style={{ background: '#a78bfa' }} />
          输出 (Output)
        </span>
        {scaleMode === 'total' && (
          <span className="legend-chip" style={{ cursor: 'default' }}>
            <span className="legend-dot" style={{ background: '#34d399' }} />
            缓存读取 (Cache Read)
          </span>
        )}
      </div>
    </div>
  );
};
