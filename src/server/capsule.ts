import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process';
import { createInterface } from 'node:readline';
import type { LocalUsageReport, QuotaConfig, TokenMetrics } from '../shared/types.js';
import type { QuotaStorage } from './storage.js';
import type { TranscriptUsageReader } from './transcriptReader.js';

// Keep conversation IDs, model names, paths and transcript contents out of the helper.
export function capsuleSummary(report: LocalUsageReport, config: QuotaConfig) {
  const metrics = (window: '5h' | '24h', totals: TokenMetrics) => ({
    total: totals.totalTokens,
    input: totals.freshInputTokens,
    output: totals.outputTokens,
    cache: totals.cacheReadTokens,
    hitRate: totals.cacheHitRate,
    calls: totals.calls,
    budget: report.budgets.find((b) => b.window === window)?.usedPercent,
  });
  return {
    available: report.available,
    refreshSeconds: config.autoRefreshSeconds,
    status: report.overallStatus,
    five: metrics('5h', report.windows.last5h.totals),
    day: metrics('24h', report.windows.last24h.totals),
  };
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
      if (line !== 'refresh' || reading || this.child !== child) return;
      reading = true;
      const revision = this.revision;
      try {
        const config = await this.storage.loadConfig();
        const report = await this.reader.scan(config);
        if (this.child === child && this.revision === revision) {
          this.update(report, config);
        }
      } catch (err) {
        console.error('[quota-capsule]', err);
        if (this.child === child) child.stdin.write('error\n');
      } finally {
        reading = false;
      }
    });
  }

  update(report: LocalUsageReport, config: QuotaConfig) {
    this.revision++;
    this.child?.stdin.write(JSON.stringify(capsuleSummary(report, config)) + '\n');
  }
}
