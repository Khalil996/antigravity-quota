import type { Readable, Writable } from 'node:stream';
import { spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { setTimeout as delay } from 'node:timers/promises';
import { capsuleSummary } from '../server/capsule.js';
import { QuotaStorage } from '../server/storage.js';
import { TranscriptUsageReader } from '../server/transcriptReader.js';
import { isHubPage, TitlebarPipe } from './pipe.js';

const binary = '/Applications/Antigravity.app/Contents/MacOS/Antigravity';
const widget = fileURLToPath(new URL('./titlebar-widget.js', import.meta.url));
const storage = new QuotaStorage(path.join(os.homedir(), '.gemini/antigravity/plugin_data/antigravity-quota'));
const reader = new TranscriptUsageReader();
const sessions = new Map<string, string>();

async function launch() {
  await fs.access(binary, fs.constants.X_OK);
  const source = await fs.readFile(widget, 'utf8');
  const app = spawn(binary, ['--remote-debugging-pipe'], {
    cwd: os.homedir(),
    stdio: ['ignore', 'ignore', 'ignore', 'pipe', 'pipe'],
    env: { ...process.env, ANTIGRAVITY_QUOTA_TITLEBAR: '1' },
  });
  const pipe = new TitlebarPipe(app.stdio[3] as Writable, app.stdio[4] as Readable);
  let running = true;
  app.on('exit', () => { running = false; });
  app.on('error', () => { running = false; });
  let summary: ReturnType<typeof capsuleSummary> | null = null;
  let lastScan = 0;
  let lastConfig = '';
  let lastState = '';
  const guard = `location.protocol === 'http:' && location.hostname === '127.0.0.1' &&
    location.pathname === '/' && !!window.electronNative && !!window.nativeStorage && !!window.agent`;

  while (running) {
    try {
      const targets = await pipe.send('Target.getTargets');
      if (!targets) throw new Error('调试管道暂不可用');
      const pages = targets.targetInfos.filter(isHubPage);
      for (const id of sessions.keys()) {
        if (!pages.some((p: {targetId: string}) => p.targetId === id)) sessions.delete(id);
      }
      const config = await storage.loadConfig();
      const key = JSON.stringify(config);
      if (!config.showCapsule) summary = null;
      else if (pages.length && (!summary || key !== lastConfig ||
        (config.autoRefreshSeconds && Date.now() - lastScan >= config.autoRefreshSeconds * 1000))) {
        summary = capsuleSummary(await reader.scan(config), config);
        lastScan = Date.now();
      }
      lastConfig = key;
      const states: string[] = [];
      for (const {targetId} of pages) {
        let session = sessions.get(targetId);
        if (!session) {
          const attach = await pipe.send('Target.attachToTarget', {targetId, flatten: true});
          if (!attach?.sessionId) continue;
          session = String(attach.sessionId);
          sessions.set(targetId, session);
        }
        const reply = await pipe.send('Runtime.evaluate', {
          expression: `(() => { if (!(${guard})) return 'skip';\n${source}\nreturn QuotaWidget.render(${JSON.stringify(summary)}, ${lastScan}); })()`,
          returnByValue: true,
          silent: true,
        }, session);
        if (!reply) sessions.delete(targetId);
        const state = reply?.result?.value;
        states.push(typeof state === 'string' ? state : 'waiting');
      }
      if (states.includes('refresh')) {
        summary = null;
        continue;
      }
      const state = JSON.stringify(states);
      if (lastState !== state) {
        console.log('标题栏', state);
        lastState = state;
      }
    } catch {
      if (running) console.warn('等待 Antigravity 标题栏就绪…');
    }
    await delay(1500);
  }
}
launch().catch(() => {
  console.error('请确认已安装 Antigravity 并完成 npm run build。');
  process.exitCode = 1;
});
