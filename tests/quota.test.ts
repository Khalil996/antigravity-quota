import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import {
  applyConfigThresholds,
  parseAgyUsageJson,
} from '../src/server/parser.js';
import { groupsForModel, modelNames } from '../src/titlebar/panel.js';
import { capsuleSummary } from '../src/server/capsule.js';
import { QuotaStorage } from '../src/server/storage.js';
import { TranscriptUsageReader } from '../src/server/transcriptReader.js';
import { DEFAULT_CONFIG, type DashboardPayload } from '../src/shared/types.js';

const ROOT_DIR = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '..',
);

test('parseAgyUsageJson parses official command.data.groups schema and computes alerts', () => {
  const sample = JSON.stringify({
    command: {
      data: {
        plan_name: 'Google AI Pro',
        credits_remaining: 42,
        groups: [
          {
            description: 'Gemini 4 Neon & Carbon',
            buckets: [
              {
                id: 'five_hour',
                remaining_fraction: 0.18,
                reset_time: '2026-12-23T15:00:00Z',
              },
              {
                id: 'weekly',
                remaining_fraction: 0.72,
                reset_time: '2026-12-29T00:00:00Z',
              },
            ],
          },
          {
            description: 'Claude & Partner Models',
            buckets: [
              {
                id: 'five_hour',
                remaining_fraction: 0.08,
                reset_time: '2026-12-23T14:00:00Z',
              },
              {
                id: 'weekly',
                remaining_fraction: 1.0,
                reset_time: '1970-01-01T00:00:00Z',
              },
            ],
          },
        ],
      },
    },
  });

  const { snapshot, alerts } = parseAgyUsageJson(
    sample,
    DEFAULT_CONFIG,
    '2026-12-23T11:00:00.000Z',
  );

  assert.equal(snapshot.planLabel, 'Google AI Pro');
  assert.equal(snapshot.creditsRemaining, 42);
  assert.equal(snapshot.groups.length, 2);
  assert.equal(snapshot.groups[0].buckets[0].label, '5 小时窗口');
  assert.equal(snapshot.groups[0].buckets[0].remainingPercent, 18);
  assert.equal(snapshot.groups[0].buckets[0].usedPercent, 82);
  assert.equal(snapshot.groups[0].buckets[0].alertLevel, 'warning');

  assert.equal(snapshot.groups[1].buckets[0].alertLevel, 'critical');
  assert.equal(snapshot.groups[1].buckets[1].isUninitialized, true);
  assert.equal(snapshot.groups[1].buckets[1].resetTime, null);

  assert.equal(snapshot.summary.lowestRemainingPercent, 8);
  assert.equal(snapshot.summary.overallStatus, 'critical');
  assert.equal(snapshot.summary.nextResetTime, '2026-12-23T14:00:00.000Z');

  assert.equal(alerts.length, 2);
  assert.equal(alerts[0].level, 'critical');
  assert.equal(alerts[1].level, 'warning');

  const reEvaluated = applyConfigThresholds(snapshot, {
    ...DEFAULT_CONFIG,
    warningThresholdPercent: 10,
    criticalThresholdPercent: 5,
  });
  assert.equal(reEvaluated.alerts.length, 1);
  assert.equal(reEvaluated.alerts[0].level, 'warning');
});

test('parseAgyUsageJson supports NDJSON stream-json output and camelCase fields', () => {
  const ndjson = [
    JSON.stringify({ event: 'command_started' }),
    JSON.stringify({
      result: {
        command: {
          data: {
            groups: [
              {
                description: 'Gemini 4 Hydrogen',
                buckets: [
                  {
                    id: '5h',
                    remainingFraction: 0.655,
                    resetTime: '2026-12-23T16:30:00Z',
                  },
                ],
              },
            ],
          },
        },
      },
    }),
  ].join('\n');

  const { snapshot, alerts } = parseAgyUsageJson(ndjson, DEFAULT_CONFIG);
  assert.equal(snapshot.groups[0].description, 'Gemini 4 Hydrogen');
  assert.equal(snapshot.groups[0].buckets[0].remainingPercent, 65.5);
  assert.equal(snapshot.groups[0].buckets[0].usedPercent, 34.5);
  assert.equal(alerts.length, 0);
});

test('QuotaStorage persists config clamping, deduplicates unchanged snapshots, and clears history', async () => {
  const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'agy-quota-store-'));
  try {
    const storage = new QuotaStorage(tempDir);

    const updated = await storage.updateConfig({
      warningThresholdPercent: 20,
      criticalThresholdPercent: 40,
      autoRefreshSeconds: 30,
      fiveHourTokenBudget: 5_000_000,
    });
    assert.equal(updated.warningThresholdPercent, 20);
    assert.equal(updated.criticalThresholdPercent, 19);
    assert.equal(updated.autoRefreshSeconds, 30);
    assert.equal(updated.fiveHourTokenBudget, 5_000_000);

    const { snapshot: snap1 } = parseAgyUsageJson(
      JSON.stringify({
        groups: [
          {
            description: 'Gemini 4 Neon',
            buckets: [
              {
                id: 'five_hour',
                remaining_fraction: 0.8,
                reset_time: '2026-12-23T16:00:00Z',
              },
            ],
          },
        ],
      }),
      updated,
      '2026-12-23T11:00:00.000Z',
    );

    const r1 = await storage.recordSnapshot(snap1);
    assert.equal(r1.recorded, true);
    assert.equal(r1.totalCount, 1);

    const r2 = await storage.recordSnapshot({
      ...snap1,
      capturedAt: '2026-12-23T11:01:00.000Z',
    });
    assert.equal(r2.recorded, false);
    assert.equal(r2.totalCount, 1);

    const r3 = await storage.recordSnapshot(
      { ...snap1, capturedAt: '2026-12-23T11:02:00.000Z' },
      { force: true },
    );
    assert.equal(r3.recorded, true);
    assert.equal(r3.totalCount, 2);

    await storage.clearHistory();
    const afterClear = await storage.loadHistory();
    assert.equal(afterClear.totalCount, 0);
  } finally {
    await fs.rm(tempDir, { recursive: true, force: true });
  }
});

test('TranscriptUsageReader aggregates 5h/24h/7d windows, cache hit rate, and budget alerts without CLI', async () => {
  const tempBrain = await fs.mkdtemp(path.join(os.tmpdir(), 'agy-brain-'));
  const nowMs = Date.parse('2026-12-23T10:00:00.000Z');
  try {
    const conv1Logs = path.join(tempBrain, 'conv-1', '.system_generated', 'logs');
    const conv2Logs = path.join(tempBrain, 'conv-2', '.system_generated', 'logs');
    await fs.mkdir(conv1Logs, { recursive: true });
    await fs.mkdir(conv2Logs, { recursive: true });

    const lines1 = [
      JSON.stringify({
        step_index: 0,
        type: 'USER_INPUT',
        created_at: '2026-12-23T08:00:00.000Z',
      }),
      JSON.stringify({
        step_index: 1,
        type: 'PLANNER_RESPONSE',
        created_at: '2026-12-23T08:30:00.000Z', // within 5h
        model: 'gemini-4-neon-high',
        input_tokens: 4000,
        cache_read_tokens: 6000,
        output_tokens: 1000,
        tool_calls: [{ name: 'read_file' }, { name: 'edit_file' }],
      }),
      JSON.stringify({
        step_index: 2,
        type: 'PLANNER_RESPONSE',
        created_at: '2026-12-22T20:00:00.000Z', // within 24h, outside 5h
        model: 'gemini-4-hydrogen-medium',
        input_tokens: 5000,
        cache_read_tokens: 0,
        output_tokens: 500,
        tool_calls: [],
      }),
    ].join('\n');

    const lines2 = [
      JSON.stringify({
        step_index: 1,
        type: 'PLANNER_RESPONSE',
        created_at: '2026-12-20T09:00:00.000Z', // within 7d, outside 24h
        model: 'gemini-4-carbon-high',
        input_tokens: 10000,
        cache_read_tokens: 10000,
        output_tokens: 2000,
        tool_calls: [{ name: 'run_command' }],
      }),
    ].join('\n');

    await fs.writeFile(path.join(conv1Logs, 'transcript.jsonl'), lines1, 'utf8');
    await fs.writeFile(path.join(conv2Logs, 'transcript.jsonl'), lines2, 'utf8');

    const reader = new TranscriptUsageReader();
    const report = await reader.scan(
      {
        ...DEFAULT_CONFIG,
        brainDir: tempBrain,
        fiveHourTokenBudget: 12000, // 11000 / 12000 -> 91.7% used, 8.3% remaining -> critical!
      },
      nowMs,
    );

    assert.equal(report.available, true);
    assert.equal(report.scannedConversations, 2);

    // 5h window: only turn 1 (10000 input + 1000 output = 11000)
    assert.equal(report.windows.last5h.totals.calls, 1);
    assert.equal(report.windows.last5h.totals.toolCalls, 2);
    assert.equal(report.windows.last5h.totals.totalTokens, 11000);
    assert.equal(report.windows.last5h.totals.freshInputTokens, 4000);
    assert.equal(report.windows.last5h.totals.cacheReadTokens, 6000);
    assert.equal(report.windows.last5h.totals.cacheHitRate, 60);
    assert.equal(
      report.windows.last5h.byModel[0].displayName,
      'Gemini 4 Neon (High)',
    );

    // 24h window: turn 1 + turn 2 = 16500
    assert.equal(report.windows.last24h.totals.calls, 2);
    assert.equal(report.windows.last24h.totals.totalTokens, 16500);

    // 7d window: all 3 turns = 38500
    assert.equal(report.windows.last7d.totals.calls, 3);
    assert.equal(report.windows.last7d.totals.totalTokens, 38500);

    // Budget alert should be critical (8.3% remaining <= 10%)
    assert.equal(report.budgets.length, 1);
    assert.equal(report.budgets[0].alertLevel, 'critical');
    assert.equal(report.overallStatus, 'critical');

    const diagnostics = {
      status: 'ok' as const, resolvedBinary: '/private/agy', message: 'test',
      fetchedAt: new Date(nowMs).toISOString(),
    };
    const parsed = parseAgyUsageJson(JSON.stringify({groups:[
      { name:'Gemini Models', description:'Models within this group: Gemini Neon, Gemini Carbon, Gemini Helium, Gemini Hydrogen, Orchestrator (Neon)', buckets:[
        {id:'5_hour',remaining_fraction:0.855}, {id:'weekly',remaining_fraction:0.572},
      ]},
      { name:'Claude and GPT models', description:'Models within this group: Claude Opus 5.5, Claude Sonnet 5.5', buckets:[
        {id:'five_hour',remaining_fraction:0.915}, {id:'7day',remaining_fraction:0.3},
        {id:'daily', remaining_fraction:0.01},
      ]},
    ]}),DEFAULT_CONFIG);
    const compact = capsuleSummary(report, DEFAULT_CONFIG, { ...parsed, diagnostics });
    assert.equal(compact.five, 85.5);
    assert.equal(compact.week, 30);
    assert.equal(compact.status, 'ok');
    assert.equal(compact.groups[1].five?.left, 91.5);
    assert.equal(compact.local?.week.total, 38500);
    const names = modelNames(compact);
    assert.equal(names.length, 7);
    assert.ok(names.includes('Gemini 4 Neon (High)'));
    assert.ok(!names.includes('Gemini Neon'));
    assert.ok(names.includes('Gemini Helium'));
    assert.ok(names.includes('Claude Sonnet 5.5'));
    assert.deepEqual(groupsForModel(compact.groups, ''), compact.groups);
    for (const name of ['Gemini 4 Neon (High)', 'Orchestrator (Neon)']) {
      assert.deepEqual(groupsForModel(compact.groups, name), [compact.groups[0]]);
    }
    assert.deepEqual(groupsForModel(compact.groups, 'Claude Opus 5.5'), [compact.groups[1]]);
    assert.deepEqual(groupsForModel(compact.groups, 'Unknown'), []);
    const neon = compact.local?.models.find(m => m.name === 'Gemini 4 Neon (High)');
    assert.equal(neon?.five?.total, 11000);
    assert.equal(neon?.week.hitRate, 60);
    assert.equal(compact.local?.models.find(m => m.name.includes('Carbon'))?.five, null);
    // Neither pagination nor repeated calls should change model selection or totals.
    const paginated = capsuleSummary({ ...report, recentCalls: [] }, DEFAULT_CONFIG, { ...parsed, diagnostics });
    assert.deepEqual(modelNames(paginated), names);
    assert.deepEqual(paginated.local?.models, compact.local?.models);
    assert.equal(compact.local?.calls.length, 3);
    assert.equal(compact.local?.calls[0].tools, 2);
    assert.ok(!JSON.stringify(compact).includes('private/agy'));
    assert.ok(!JSON.stringify(compact).includes('read_file'));
    const missing = capsuleSummary(report, DEFAULT_CONFIG, {
      ...parsed, diagnostics: { ...diagnostics, status: 'auth_required' },
    });
    assert.equal(missing.five, null);
    assert.equal(missing.week, null);
    assert.equal(missing.available, false);
    const zero = capsuleSummary(report, DEFAULT_CONFIG, {
      ...parseAgyUsageJson('{"groups":[{"buckets":[{"id":"weekly","remaining_fraction":0}]}]}',DEFAULT_CONFIG),
      diagnostics,
    });
    assert.equal(zero.five, null);
    assert.equal(zero.week, 0);
    assert.equal(zero.status, 'critical');
    assert.ok(!JSON.stringify(compact).includes('conv-1'));
    assert.ok(!JSON.stringify(compact).includes(tempBrain));

    // Time series lengths
    assert.equal(report.series.hourly24h.length, 24);
    assert.equal(report.series.daily7d.length, 7);
    assert.equal(report.recentConversations.length, 2);
    assert.equal(report.recentConversations[0].conversationId, 'conv-1');
  } finally {
    await fs.rm(tempBrain, { recursive: true, force: true });
  }
});

test('MCP Server end-to-end: works in zero-CLI local-only mode and dual mode with agy stub', async () => {
  const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'agy-quota-e2e-'));
  const fakeAgyPath = path.join(tempDir, 'agy');
  const dataDir = path.join(tempDir, 'data');
  const fakeBrainDir = path.join(tempDir, 'brain');
  const convLogDir = path.join(fakeBrainDir, 'conv-live', '.system_generated', 'logs');
  await fs.mkdir(convLogDir, { recursive: true });

  await fs.writeFile(
    path.join(convLogDir, 'transcript.jsonl'),
    JSON.stringify({
      step_index: 1,
      type: 'PLANNER_RESPONSE',
      created_at: new Date().toISOString(),
      model: 'gemini-4-neon-high',
      input_tokens: 6000,
      cache_read_tokens: 9000,
      output_tokens: 1200,
      tool_calls: [{ name: 'read_file' }],
    }) + '\n',
    'utf8',
  );

  await fs.writeFile(
    fakeAgyPath,
    `#!/usr/bin/env bash
cat <<'EOF'
{
  "command": {
    "data": {
      "plan_name": "Google AI Pro",
      "groups": [
        {
          "description": "Gemini 4 Neon & Carbon",
          "buckets": [
            { "id": "five_hour", "remaining_fraction": 0.22, "reset_time": "2026-12-23T16:00:00Z" },
            { "id": "weekly", "remaining_fraction": 0.84, "reset_time": "2026-12-29T00:00:00Z" }
          ]
        }
      ]
    }
  }
}
EOF
`,
    { mode: 0o755 },
  );

  const serverPath = path.join(ROOT_DIR, 'dist', 'server.mjs');
  const transport = new StdioClientTransport({
    command: process.execPath,
    args: [serverPath, `--data-dir=${dataDir}`],
    env: {
      ...process.env,
      ANTIGRAVITY_APP_DATA_DIR: tempDir,
      AGY_BIN: fakeAgyPath,
    },
  });

  const client = new Client({
    name: 'quota-test-client',
    version: '1.1.0',
  });

  try {
    await client.connect(transport);

    const resources = await client.listResources();
    const uiRes = resources.resources.find(
      (r) => r.uri === 'ui://antigravity-quota/dashboard.html',
    );
    assert.ok(uiRes, 'UI resource must be registered');
    assert.equal(uiRes.mimeType, 'text/html;profile=mcp-app');

    const readRes = await client.readResource({
      uri: 'ui://antigravity-quota/dashboard.html',
    });
    assert.equal(readRes.contents.length, 1);
    const html = 'text' in readRes.contents[0] ? readRes.contents[0].text : '';
    assert.ok(html.includes('<div id="root"></div>'));
    assert.ok(html.includes('<script'));

    const tools = await client.listTools();
    const openTool = tools.tools.find((t) => t.name === 'open_quota_dashboard');
    assert.ok(openTool);

    // Call open_quota_dashboard with empty args {}
    const callRes = await client.callTool({
      name: 'open_quota_dashboard',
      arguments: {},
    });
    const payload = callRes.structuredContent as unknown as DashboardPayload;
    assert.equal(payload.mode, 'dual');
    assert.equal(payload.capsuleSupported, false);
    assert.equal(payload.config.showCapsule, true);
    assert.equal(payload.config.autoEmbedOnLaunch, false);
    assert.equal(payload.localUsage.available, true);
    assert.equal(payload.localUsage.windows.last5h.totals.totalTokens, 16200);
    assert.equal(payload.diagnostics.status, 'ok');
    assert.equal(payload.alerts.length, 1);
    assert.equal(payload.alerts[0].level, 'warning');

    // Update settings including 5h token budget
    const settingsRes = await client.callTool({
      name: 'app_update_settings',
      arguments: {
        warningThresholdPercent: 30,
        criticalThresholdPercent: 25,
        fiveHourTokenBudget: 20000,
        showCapsule: false,
        autoEmbedOnLaunch: true,
      },
    });
    const updatedPayload =
      settingsRes.structuredContent as unknown as DashboardPayload;
    assert.equal(updatedPayload.config.criticalThresholdPercent, 25);
    assert.equal(updatedPayload.config.showCapsule, false);
    assert.equal((await new QuotaStorage(dataDir).loadConfig()).autoEmbedOnLaunch, true);
    assert.equal((await new QuotaStorage(dataDir).loadConfig()).showCapsule, false);
    assert.equal(updatedPayload.alerts[0].level, 'critical');
    assert.equal(updatedPayload.localUsage.budgets.length, 1);
    assert.equal(updatedPayload.localUsage.budgets[0].alertLevel, 'critical');

    const clearRes = await client.callTool({
      name: 'app_clear_history',
      arguments: {},
    });
    const clearedPayload =
      clearRes.structuredContent as unknown as DashboardPayload;
    assert.equal(clearedPayload.totalHistoryCount, 0);
  } finally {
    await client.close();
    await fs.rm(tempDir, { recursive: true, force: true });
  }
});
