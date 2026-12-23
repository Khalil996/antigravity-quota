import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import {
  registerAppResource,
  registerAppTool,
  RESOURCE_MIME_TYPE,
} from '@modelcontextprotocol/ext-apps/server';
import { z } from 'zod';
import type {
  DashboardPayload,
  FetchDiagnostics,
  QuotaConfig,
  QuotaSnapshot,
} from '../shared/types.js';
import { applyConfigThresholds } from './parser.js';
import { fetchLiveQuota } from './quotaClient.js';
import { QuotaStorage } from './storage.js';
import { formatDashboardMarkdown } from './summary.js';
import { desktopHostPid, requestEmbed, sessionState, shouldRequestEmbed } from './titlebarSession.js';
import { Capsule, capsuleSummary } from './capsule.js';
import { TranscriptUsageReader } from './transcriptReader.js';

const APP_URI = 'ui://antigravity-quota/dashboard.html';

function parseDataDirArg(argv: string[]): string | undefined {
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg.startsWith('--data-dir=')) {
      return arg.slice('--data-dir='.length);
    }
    if (arg === '--data-dir' && argv[i + 1]) {
      return argv[i + 1];
    }
  }
  return process.env.ANTIGRAVITY_QUOTA_DATA_DIR;
}

const currentDir = path.dirname(fileURLToPath(import.meta.url));

function resolveAppHtmlPath(): string {
  const envOverride = process.env.ANTIGRAVITY_QUOTA_APP_HTML?.trim();
  if (envOverride) {
    return envOverride;
  }
  return path.join(currentDir, 'dashboard.html');
}

export function createQuotaMcpServer(storage: QuotaStorage, capsulePath?: string): McpServer {
  const server = new McpServer({
    name: 'antigravity-quota',
    version: '1.1.0',
  });

  const transcriptReader = new TranscriptUsageReader();
  const capsule = capsulePath
    ? new Capsule(capsulePath, storage, transcriptReader)
    : null;
  let enabled = false;
  let hostPid: number | undefined;
  let stopped = false;
  let monitor: NodeJS.Timeout | undefined;
  async function syncCapsule() {
    const state = hostPid ? await sessionState(hostPid) : undefined;
    if (stopped) return;
    capsule?.setEnabled(enabled && state !== 'mounted');
    return state;
  }
  if (capsule) {
    server.server.oninitialized = async () => {
      const config = await storage.loadConfig();
      enabled = config.showCapsule;
      hostPid = await desktopHostPid();
      if (stopped || process.stdin.readableEnded) return;
      if (hostPid) monitor = setInterval(() => void syncCapsule(), 3000).unref();
      const state = await syncCapsule();
      if (!stopped && hostPid && shouldRequestEmbed(config, state)) {
        await requestEmbed(hostPid, currentDir);
      }
    };
    process.stdin.once('end', () => {
      stopped = true;
      clearInterval(monitor);
      capsule.setEnabled(false);
    });
  }
  let lastKnownSnapshot: QuotaSnapshot | null = null;
  let lastDiagnostics: FetchDiagnostics | null = null;

  async function buildPayload(options: {
    refresh: boolean;
    forceRecord?: boolean;
    historyLimit?: number;
  }): Promise<DashboardPayload> {
    const config = await storage.loadConfig();
    const limit = options.historyLimit ?? 150;

    // Always scan Antigravity App local transcripts (zero-CLI mode)
    const localUsagePromise = transcriptReader.scan(config);

    const live = options.refresh ? await fetchLiveQuota(config) : null;
    if (live) {
      lastDiagnostics = live.diagnostics;

      if (live.snapshot) {
        lastKnownSnapshot = live.snapshot;
        await storage.recordSnapshot(live.snapshot, {
          force: options.forceRecord,
          maxEntries: config.maxHistoryEntries,
        });
      }
    }

    const [localUsage, historyResult] = await Promise.all([
      localUsagePromise,
      storage.loadHistory(limit),
    ]);

    if (live) capsule?.update(capsuleSummary(localUsage, config, live));
    const { entries: rawHistory, totalCount } = historyResult;
    const history = rawHistory.map(
      (snap) => applyConfigThresholds(snap, config).snapshot,
    );

    const activeSnapshot =
      lastKnownSnapshot ??
      (history.length > 0 ? history[history.length - 1] : null);

    let evaluatedLatest: QuotaSnapshot | null = null;
    let alerts: DashboardPayload['alerts'] = [];

    if (activeSnapshot) {
      const evaluated = applyConfigThresholds(activeSnapshot, config);
      evaluatedLatest = evaluated.snapshot;
      alerts = evaluated.alerts;
    }

    const diagnostics: FetchDiagnostics = lastDiagnostics ?? {
      status: evaluatedLatest ? 'ok' : 'cli_missing',
      message: evaluatedLatest
        ? '已加载本地最新配额快照'
        : '免 CLI 模式已启用（未检测到 agy CLI）',
      resolvedBinary: null,
      fetchedAt: new Date().toISOString(),
    };

    const hasCliQuota = diagnostics.status === 'ok' && evaluatedLatest !== null;
    const mode: DashboardPayload['mode'] =
      localUsage.available && hasCliQuota
        ? 'dual'
        : localUsage.available
          ? 'local-only'
          : 'cli-only';

    return {
      capsuleSupported: Boolean(capsule) || process.env.ANTIGRAVITY_QUOTA_TITLEBAR === '1',
      mode,
      latest: evaluatedLatest,
      history,
      totalHistoryCount: totalCount,
      config,
      alerts,
      diagnostics,
      localUsage,
    };
  }

  registerAppResource(
    server,
    'Antigravity 额度监控仪表盘',
    APP_URI,
    {
      description:
        '免 CLI 直读 Antigravity App 本地用量与官方配额趋势可视化仪表盘',
      mimeType: RESOURCE_MIME_TYPE,
      _meta: {
        ui: {
          prefersBorder: false,
        },
        'com.google.antigravity/ui': {
          scrollable: true,
        },
      },
    },
    async () => {
      const htmlPath = resolveAppHtmlPath();
      const html = await fs.readFile(htmlPath, 'utf8');
      return {
        contents: [
          {
            uri: APP_URI,
            mimeType: RESOURCE_MIME_TYPE,
            text: html,
            _meta: {
              ui: {
                prefersBorder: false,
              },
              'com.google.antigravity/ui': {
                scrollable: true,
              },
            },
          },
        ],
      };
    },
  );

  registerAppTool(
    server,
    'open_quota_dashboard',
    {
      title: '额度监控',
      description:
        '打开 Antigravity 额度与用量监控仪表盘（免 CLI 直接监控 Antigravity App 各模型 5h/24h/7d Token 消耗、缓存命中率、消耗趋势与自定义预算预警；若已安装 agy CLI 同步展示官方剩余配额与重置倒计时）。',
      inputSchema: {
        refresh: z
          .boolean()
          .optional()
          .describe('是否同时探测并拉取 agy CLI 官方剩余配额，默认 true'),
        historyLimit: z
          .number()
          .int()
          .min(10)
          .max(500)
          .optional()
          .describe('返回的历史快照最大条数，默认 150'),
      },
      _meta: {
        ui: {
          resourceUri: APP_URI,
        },
        'com.google.antigravity/ui': {
          entrypoints: [
            { type: 'aux_pane', title: '额度监控' },
            { type: 'global', title: '额度监控' },
          ],
        },
      },
    },
    async (args) => {
      const payload = await buildPayload({
        refresh: args?.refresh !== false,
        historyLimit: args?.historyLimit,
      });
      return {
        content: [{ type: 'text', text: formatDashboardMarkdown(payload) }],
        structuredContent: payload as unknown as Record<string, unknown>,
      };
    },
  );

  registerAppTool(
    server,
    'get_quota_status',
    {
      title: '查询当前额度与消耗',
      description:
        '在对话内查询 Antigravity App 实时 Token 消耗（免 CLI）以及可选的官方配额状态，并内联渲染交互式仪表盘。',
      inputSchema: {
        historyLimit: z
          .number()
          .int()
          .min(10)
          .max(500)
          .optional()
          .describe('返回的历史快照最大条数，默认 100'),
      },
      _meta: {
        ui: {
          resourceUri: APP_URI,
        },
      },
    },
    async (args) => {
      const payload = await buildPayload({
        refresh: true,
        historyLimit: args?.historyLimit ?? 100,
      });
      return {
        content: [{ type: 'text', text: formatDashboardMarkdown(payload) }],
        structuredContent: payload as unknown as Record<string, unknown>,
      };
    },
  );

  registerAppTool(
    server,
    'app_refresh_quota',
    {
      title: '刷新额度与用量数据',
      description: '仅供仪表盘 UI 调用：重新扫描本地对话用量并拉取最新配额。',
      inputSchema: {
        forceRecord: z.boolean().optional(),
        historyLimit: z.number().int().min(10).max(500).optional(),
      },
      _meta: {
        ui: {
          visibility: ['app'],
        },
      },
    },
    async (args) => {
      const payload = await buildPayload({
        refresh: true,
        forceRecord: args?.forceRecord,
        historyLimit: args?.historyLimit,
      });
      return {
        content: [{ type: 'text', text: formatDashboardMarkdown(payload) }],
        structuredContent: payload as unknown as Record<string, unknown>,
      };
    },
  );

  registerAppTool(
    server,
    'app_update_settings',
    {
      title: '更新预警与监控设置',
      description:
        '仅供仪表盘 UI 调用：保存预警阈值、Token 预算上限、自动刷新间隔、brain 目录和 agy 路径配置。',
      inputSchema: {
        warningThresholdPercent: z.number().min(5).max(95).optional(),
        criticalThresholdPercent: z.number().min(1).max(90).optional(),
        showCapsule: z.boolean().optional(),
        autoEmbedOnLaunch: z.boolean().optional(),
        autoRefreshSeconds: z.number().min(0).max(3600).optional(),
        agyBinPath: z.string().optional(),
        brainDir: z.string().optional(),
        fiveHourTokenBudget: z.number().min(0).max(1_000_000_000).optional(),
        dailyTokenBudget: z.number().min(0).max(5_000_000_000).optional(),
        maxHistoryEntries: z.number().int().min(50).max(2000).optional(),
      },
      _meta: {
        ui: {
          visibility: ['app'],
        },
      },
    },
    async (args) => {
      const previous = await storage.loadConfig();
      const patch: Partial<QuotaConfig> = {};
      if (args?.warningThresholdPercent !== undefined) {
        patch.warningThresholdPercent = args.warningThresholdPercent;
      }
      if (args?.criticalThresholdPercent !== undefined) {
        patch.criticalThresholdPercent = args.criticalThresholdPercent;
      }
      if (args?.autoEmbedOnLaunch !== undefined) {
        patch.autoEmbedOnLaunch = args.autoEmbedOnLaunch;
      }
      if (args?.showCapsule !== undefined) {
        patch.showCapsule = args.showCapsule;
      }
      if (args?.autoRefreshSeconds !== undefined) {
        patch.autoRefreshSeconds = args.autoRefreshSeconds;
      }
      if (args?.agyBinPath !== undefined) {
        patch.agyBinPath = args.agyBinPath;
      }
      if (args?.brainDir !== undefined) {
        patch.brainDir = args.brainDir;
      }
      if (args?.fiveHourTokenBudget !== undefined) {
        patch.fiveHourTokenBudget = args.fiveHourTokenBudget;
      }
      if (args?.dailyTokenBudget !== undefined) {
        patch.dailyTokenBudget = args.dailyTokenBudget;
      }
      if (args?.maxHistoryEntries !== undefined) {
        patch.maxHistoryEntries = args.maxHistoryEntries;
      }

      const updated = await storage.updateConfig(patch);
      enabled = updated.showCapsule;
      await syncCapsule();
      const binChanged = updated.agyBinPath !== previous.agyBinPath;

      const payload = await buildPayload({
        refresh: binChanged,
      });

      return {
        content: [{ type: 'text', text: '设置已更新' }],
        structuredContent: payload as unknown as Record<string, unknown>,
      };
    },
  );

  registerAppTool(
    server,
    'app_clear_history',
    {
      title: '清空本地历史快照',
      description: '仅供仪表盘 UI 调用：清空本地保存的配额历史快照。',
      inputSchema: {},
      _meta: {
        ui: {
          visibility: ['app'],
        },
      },
    },
    async () => {
      await storage.clearHistory();
      const payload = await buildPayload({ refresh: false });
      return {
        content: [{ type: 'text', text: '已清空本地历史快照' }],
        structuredContent: payload as unknown as Record<string, unknown>,
      };
    },
  );

  return server;
}

async function main(): Promise<void> {
  const dataDir = parseDataDirArg(process.argv.slice(2));
  const storage = new QuotaStorage(dataDir);
  let capsulePath: string | undefined;
  if (process.platform === 'darwin' && process.argv.includes('--capsule')) {
    const binary = path.join(currentDir, 'quota-capsule');
    try {
      await fs.access(binary, fs.constants.X_OK);
      capsulePath = binary;
    } catch {
      console.error('[quota-capsule] 需要运行 npm run build:capsule');
    }
  }
  const server = createQuotaMcpServer(storage, capsulePath);
  const transport = new StdioServerTransport();
  await server.connect(transport);
}

const isEntrypoint =
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isEntrypoint) {
  main().catch((err) => {
    console.error('[antigravity-quota] Fatal server error:', err);
    process.exit(1);
  });
}
