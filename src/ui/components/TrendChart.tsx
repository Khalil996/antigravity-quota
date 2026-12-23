import React, { useMemo, useState } from 'react';
import type { QuotaConfig, QuotaSnapshot } from '../../shared/types.js';

interface TrendChartProps {
  history: QuotaSnapshot[];
  config: QuotaConfig;
}

type MetricMode = 'used' | 'remaining';
type TimeRange = '6h' | '24h' | '7d' | 'all';

const SERIES_COLORS = [
  '#38bdf8',
  '#34d399',
  '#a78bfa',
  '#f472b6',
  '#fb923c',
  '#facc15',
  '#2dd4bf',
  '#818cf8',
];

interface SeriesMeta {
  key: string;
  label: string;
  color: string;
}

function formatAxisTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleTimeString('zh-CN', {
    hour: '2-digit',
    minute: '2-digit',
  });
}

function formatTooltipTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleString('zh-CN', {
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

export const TrendChart: React.FC<TrendChartProps> = ({ history, config }) => {
  const [metric, setMetric] = useState<MetricMode>('used');
  const [range, setRange] = useState<TimeRange>('24h');
  const [hiddenKeys, setHiddenKeys] = useState<Record<string, boolean>>({});
  const [hoverIndex, setHoverIndex] = useState<number | null>(null);

  const filteredHistory = useMemo(() => {
    if (range === 'all' || history.length === 0) return history;
    const now = Date.now();
    const cutoffMs =
      range === '6h'
        ? 6 * 3600 * 1000
        : range === '24h'
          ? 24 * 3600 * 1000
          : 7 * 24 * 3600 * 1000;
    const filtered = history.filter(
      (snap) => now - Date.parse(snap.capturedAt) <= cutoffMs,
    );
    return filtered.length > 0 ? filtered : history;
  }, [history, range]);

  const seriesList = useMemo<SeriesMeta[]>(() => {
    const map = new Map<string, string>();
    for (const snap of filteredHistory) {
      for (const group of snap.groups) {
        for (const bucket of group.buckets) {
          const key = `${group.id}::${bucket.id}`;
          if (!map.has(key)) {
            map.set(key, `${group.description} · ${bucket.label}`);
          }
        }
      }
    }
    return Array.from(map.entries()).map(([key, label], index) => ({
      key,
      label,
      color: SERIES_COLORS[index % SERIES_COLORS.length],
    }));
  }, [filteredHistory]);

  const toggleSeries = (key: string) => {
    setHiddenKeys((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  if (history.length === 0) {
    return (
      <div className="empty-state">
        暂无本地历史快照。每次成功拉取额度后会自动记录快照并绘制消耗趋势曲线。
      </div>
    );
  }

  const width = 680;
  const height = 220;
  const padLeft = 40;
  const padRight = 16;
  const padTop = 14;
  const padBottom = 28;
  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;

  const times = filteredHistory.map((s) => Date.parse(s.capturedAt));
  const minTime = Math.min(...times);
  const maxTime = Math.max(...times);
  const timeSpan = maxTime - minTime;

  const xForIndex = (idx: number): number => {
    if (filteredHistory.length <= 1) return padLeft + plotW / 2;
    if (timeSpan <= 0) {
      return padLeft + (idx / (filteredHistory.length - 1)) * plotW;
    }
    return padLeft + ((times[idx] - minTime) / timeSpan) * plotW;
  };

  const yForValue = (percent: number): number => {
    const clamped = Math.min(100, Math.max(0, percent));
    return padTop + ((100 - clamped) / 100) * plotH;
  };

  const getValue = (snap: QuotaSnapshot, seriesKey: string): number | null => {
    const [groupId, bucketId] = seriesKey.split('::');
    const group = snap.groups.find((g) => g.id === groupId);
    const bucket = group?.buckets.find((b) => b.id === bucketId);
    if (!bucket) return null;
    return metric === 'used' ? bucket.usedPercent : bucket.remainingPercent;
  };

  const warnLineValue =
    metric === 'used'
      ? 100 - config.warningThresholdPercent
      : config.warningThresholdPercent;
  const critLineValue =
    metric === 'used'
      ? 100 - config.criticalThresholdPercent
      : config.criticalThresholdPercent;

  const hoveredSnap =
    hoverIndex !== null && filteredHistory[hoverIndex]
      ? filteredHistory[hoverIndex]
      : null;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      <div className="controls-row" style={{ justifyContent: 'space-between' }}>
        <div className="segmented" role="tablist" aria-label="指标切换">
          <button
            type="button"
            className={`seg-btn ${metric === 'used' ? 'active' : ''}`}
            onClick={() => setMetric('used')}
          >
            已消耗 %
          </button>
          <button
            type="button"
            className={`seg-btn ${metric === 'remaining' ? 'active' : ''}`}
            onClick={() => setMetric('remaining')}
          >
            剩余 %
          </button>
        </div>

        <div className="segmented" role="tablist" aria-label="时间范围">
          {(['6h', '24h', '7d', 'all'] as TimeRange[]).map((r) => (
            <button
              key={r}
              type="button"
              className={`seg-btn ${range === r ? 'active' : ''}`}
              onClick={() => setRange(r)}
            >
              {r === 'all' ? '全部' : r}
            </button>
          ))}
        </div>
      </div>

      <div className="chart-wrap">
        <svg
          className="chart-svg"
          viewBox={`0 0 ${width} ${height}`}
          role="img"
          aria-label="额度消耗趋势图"
          onMouseLeave={() => setHoverIndex(null)}
        >
          {/* Horizontal grid lines */}
          {[0, 25, 50, 75, 100].map((tick) => {
            const y = yForValue(tick);
            return (
              <g key={tick}>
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
                  {tick}%
                </text>
              </g>
            );
          })}

          {/* Warning threshold line */}
          <line
            x1={padLeft}
            y1={yForValue(warnLineValue)}
            x2={width - padRight}
            y2={yForValue(warnLineValue)}
            stroke="#f59e0b"
            strokeWidth="1.2"
            strokeDasharray="4 4"
            opacity="0.85"
          />

          {/* Critical threshold line */}
          <line
            x1={padLeft}
            y1={yForValue(critLineValue)}
            x2={width - padRight}
            y2={yForValue(critLineValue)}
            stroke="#ef4444"
            strokeWidth="1.2"
            strokeDasharray="3 3"
            opacity="0.9"
          />

          {/* Series paths */}
          {seriesList.map((series) => {
            if (hiddenKeys[series.key]) return null;
            const points: Array<{ x: number; y: number; idx: number }> = [];
            filteredHistory.forEach((snap, idx) => {
              const val = getValue(snap, series.key);
              if (val !== null) {
                points.push({ x: xForIndex(idx), y: yForValue(val), idx });
              }
            });
            if (points.length === 0) return null;

            const pathD = points
              .map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`)
              .join(' ');

            return (
              <g key={series.key}>
                {points.length > 1 && (
                  <path
                    d={pathD}
                    fill="none"
                    stroke={series.color}
                    strokeWidth="2.2"
                    strokeLinejoin="round"
                    strokeLinecap="round"
                  />
                )}
                {points.map((p) => (
                  <circle
                    key={p.idx}
                    cx={p.x}
                    cy={p.y}
                    r={hoverIndex === p.idx ? 4.5 : points.length <= 20 ? 3 : 2}
                    fill={series.color}
                    stroke="var(--bg-2)"
                    strokeWidth="1.2"
                  />
                ))}
              </g>
            );
          })}

          {/* Hover vertical line & invisible hit columns */}
          {hoverIndex !== null && filteredHistory[hoverIndex] && (
            <line
              x1={xForIndex(hoverIndex)}
              y1={padTop}
              x2={xForIndex(hoverIndex)}
              y2={padTop + plotH}
              stroke="var(--text-3)"
              strokeWidth="1"
              strokeDasharray="2 2"
            />
          )}

          {filteredHistory.map((snap, idx) => {
            const cx = xForIndex(idx);
            const prevX = idx > 0 ? xForIndex(idx - 1) : padLeft;
            const nextX =
              idx < filteredHistory.length - 1
                ? xForIndex(idx + 1)
                : width - padRight;
            const rectX = idx === 0 ? padLeft : (prevX + cx) / 2;
            const rectEnd =
              idx === filteredHistory.length - 1
                ? width - padRight
                : (cx + nextX) / 2;
            return (
              <rect
                key={snap.capturedAt + idx}
                x={rectX}
                y={padTop}
                width={Math.max(6, rectEnd - rectX)}
                height={plotH}
                fill="transparent"
                onMouseEnter={() => setHoverIndex(idx)}
              />
            );
          })}

          {/* X-axis labels */}
          {filteredHistory.length >= 1 && (
            <>
              <text
                x={padLeft}
                y={height - 6}
                textAnchor="start"
                fontSize="10"
                fill="var(--text-3)"
              >
                {formatAxisTime(filteredHistory[0].capturedAt)}
              </text>
              {filteredHistory.length > 2 && (
                <text
                  x={padLeft + plotW / 2}
                  y={height - 6}
                  textAnchor="middle"
                  fontSize="10"
                  fill="var(--text-3)"
                >
                  {formatAxisTime(
                    filteredHistory[Math.floor(filteredHistory.length / 2)]
                      .capturedAt,
                  )}
                </text>
              )}
              {filteredHistory.length > 1 && (
                <text
                  x={width - padRight}
                  y={height - 6}
                  textAnchor="end"
                  fontSize="10"
                  fill="var(--text-3)"
                >
                  {formatAxisTime(
                    filteredHistory[filteredHistory.length - 1].capturedAt,
                  )}
                </text>
              )}
            </>
          )}
        </svg>

        {hoveredSnap && (
          <div className="chart-tooltip">
            <div className="tooltip-time">
              {formatTooltipTime(hoveredSnap.capturedAt)}
            </div>
            {seriesList.map((series) => {
              if (hiddenKeys[series.key]) return null;
              const val = getValue(hoveredSnap, series.key);
              if (val === null) return null;
              return (
                <div key={series.key} className="tooltip-row">
                  <span style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
                    <span
                      className="legend-dot"
                      style={{ background: series.color }}
                    />
                    <span>{series.label}</span>
                  </span>
                  <strong>{val.toFixed(1)}%</strong>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Legend */}
      <div className="chart-legend">
        {seriesList.map((series) => {
          const isMuted = Boolean(hiddenKeys[series.key]);
          return (
            <button
              key={series.key}
              type="button"
              className={`legend-chip ${isMuted ? 'muted' : ''}`}
              onClick={() => toggleSeries(series.key)}
            >
              <span
                className="legend-dot"
                style={{ background: series.color }}
              />
              {series.label}
            </button>
          );
        })}
        <span
          className="legend-chip"
          style={{ cursor: 'default', borderStyle: 'dashed' }}
        >
          <span className="legend-dot" style={{ background: '#f59e0b' }} />
          警告线 ({warnLineValue}%)
        </span>
        <span
          className="legend-chip"
          style={{ cursor: 'default', borderStyle: 'dashed' }}
        >
          <span className="legend-dot" style={{ background: '#ef4444' }} />
          紧急线 ({critLineValue}%)
        </span>
      </div>
    </div>
  );
};
