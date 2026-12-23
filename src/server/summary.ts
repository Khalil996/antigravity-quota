import type { DashboardPayload } from '../shared/types.js';

function formatTokens(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(2)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}K`;
  return String(n);
}

function formatRemainingCountdown(resetTime: string | null): string {
  if (!resetTime) return '尚未触发窗口';
  const diffMs = Date.parse(resetTime) - Date.now();
  if (Number.isNaN(diffMs)) return '未知';
  if (diffMs <= 0) return '即将重置';
  const totalMinutes = Math.floor(diffMs / 60_000);
  const days = Math.floor(totalMinutes / (60 * 24));
  const hours = Math.floor((totalMinutes % (60 * 24)) / 60);
  const minutes = totalMinutes % 60;
  if (days > 0) return `${days}天 ${hours}小时 ${minutes}分`;
  if (hours > 0) return `${hours}小时 ${minutes}分`;
  return `${minutes}分钟`;
}

export function formatDashboardMarkdown(payload: DashboardPayload): string {
  const lines: string[] = ['## Antigravity 额度与用量监控'];
  const local = payload.localUsage;

  if (local.available) {
    const w5h = local.windows.last5h;
    const w24h = local.windows.last24h;
    const w7d = local.windows.last7d;

    lines.push('');
    lines.push(
      `### Antigravity App 实时消耗（免 CLI · 扫描 ${local.scannedConversations} 个本地会话）`,
    );
    lines.push(
      `- **最近 5 小时**：总计 **${formatTokens(w5h.totals.totalTokens)}** tokens（新增输入 ${formatTokens(w5h.totals.freshInputTokens)} / 缓存命中 ${formatTokens(w5h.totals.cacheReadTokens)} [${w5h.totals.cacheHitRate}%] / 输出 ${formatTokens(w5h.totals.outputTokens)}），共 ${w5h.totals.calls} 次调用`,
    );
    lines.push(
      `- **最近 24 小时**：总计 **${formatTokens(w24h.totals.totalTokens)}** tokens（${w24h.totals.calls} 次调用，${w24h.activeConversations} 个活跃会话，缓存命中率 ${w24h.totals.cacheHitRate}%）`,
    );
    lines.push(
      `- **最近 7 天**：总计 **${formatTokens(w7d.totals.totalTokens)}** tokens（${w7d.totals.calls} 次调用，${w7d.activeConversations} 个活跃会话）`,
    );

    if (local.budgets.length > 0) {
      lines.push('');
      lines.push('**自定义 Token 预算状态**');
      for (const b of local.budgets) {
        const icon =
          b.alertLevel === 'critical'
            ? '🔴'
            : b.alertLevel === 'warning'
              ? '🟠'
              : '🟢';
        lines.push(
          `- ${icon} ${b.label}：已用 ${formatTokens(b.usedTokens)} / ${formatTokens(b.budgetTokens)}（已用 ${b.usedPercent}%，剩余 ${b.remainingPercent}%）`,
        );
      }
    }

    if (w24h.byModel.length > 0) {
      lines.push('');
      lines.push('**最近 24 小时各模型分布**');
      for (const m of w24h.byModel.slice(0, 6)) {
        lines.push(
          `- **${m.displayName}**：${formatTokens(m.totalTokens)} tokens（${m.sharePercent}%，${m.calls} 次调用，缓存命中 ${m.cacheHitRate}%）`,
        );
      }
    }
  }

  if (payload.diagnostics.status === 'ok' && payload.latest) {
    const snap = payload.latest;
    lines.push('');
    lines.push('### 官方账户剩余配额（agy CLI）');
    lines.push(
      `- **整体状态**：最低剩余 ${snap.summary.lowestRemainingPercent}%，平均剩余 ${snap.summary.averageRemainingPercent}%`,
    );
    if (payload.alerts.length > 0) {
      for (const alert of payload.alerts) {
        const badge = alert.level === 'critical' ? '[紧急]' : '[警告]';
        lines.push(
          `- ${badge} **${alert.groupDescription}** (${alert.bucketLabel})：已消耗 ${alert.usedPercent}%，剩余 **${alert.remainingPercent}%**（重置：${formatRemainingCountdown(alert.resetTime)}）`,
        );
      }
    }
    for (const group of snap.groups) {
      for (const bucket of group.buckets) {
        lines.push(
          `- ${group.description} · ${bucket.label}：已消耗 ${bucket.usedPercent}% / 剩余 ${bucket.remainingPercent}%（重置：${formatRemainingCountdown(bucket.resetTime)}）`,
        );
      }
    }
  } else if (!local.available) {
    lines.push('');
    lines.push(`**状态**: ${payload.diagnostics.message}`);
  }

  return lines.join('\n');
}
