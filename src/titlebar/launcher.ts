import type { Readable, Writable } from 'node:stream';
import { spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { setTimeout as delay } from 'node:timers/promises';
import { loadCapsule, saveTheme, type capsuleSummary } from '../server/capsule.js';
import { sessionDir as statusDir } from '../server/titlebarSession.js';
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
  let loading = false;
  let refreshRequested = false;
  let lastHeartbeat = 0;
  // Only record liveness and mount status, never URLs, user data or token counts.
  async function report(state: string) {
    if (state === lastState && Date.now() - lastHeartbeat < 5000) return;
    if (state !== lastState) console.log('标题栏', state);
    lastState = state;
    lastHeartbeat = Date.now();
    try {
      await fs.mkdir(statusDir, { recursive: true, mode: 0o700 });
      const tmp = path.join(statusDir, process.pid + '.tmp');
      await fs.writeFile(tmp, JSON.stringify({
        pid: app.pid, state, quotaReady: !!summary?.available,
      }), {mode: 0o600});
      await fs.rename(tmp, path.join(statusDir, 'session.json'));
    } catch {
      // Failure to write diagnostics must not prevent mounting.
    }
  }
  const guard = `location.protocol === 'http:' && location.hostname === '127.0.0.1' &&
    !!window.electronNative && !!window.nativeStorage && !!window.agent`;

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
      // A network-bound CLI call must not block window tracking or expire the
      // heartbeat. Keep the previous view mounted while the request is in flight.
      if (!config.showCapsule) {
        summary = null;
        lastConfig = '';
      } else if (!loading && pages.length && (!summary || refreshRequested || key !== lastConfig ||
        (config.autoRefreshSeconds && Date.now() - lastScan >= config.autoRefreshSeconds * 1000))) {
        loading = true;
        refreshRequested = false;
        lastConfig = key;
        void loadCapsule(reader, config).then(next => {
          if (lastConfig !== key) return;
          summary = next;
          lastScan = Date.now();
        }).catch(() => {
          lastScan = Date.now();
          console.warn('无法读取本次额度数据');
        }).finally(() => { loading = false; });
      }
      if (config.showCapsule && !summary && pages.length) {
        await report('waiting');
        await delay(500);
        continue;
      }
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
        if (typeof state === 'string' && state.startsWith('theme:')) {
          await saveTheme(storage, state);
          states.push('mounted');
        } else states.push(typeof state === 'string' ? state : 'waiting');
      }
      if (states.includes('refresh') && !loading) {
        refreshRequested = true;
        continue;
      }
      const hasHub = states.some(state => state !== 'skip');
      await report(states.includes('mounted') || states.includes('refresh') ? 'mounted' :
        states.includes('hidden') ? 'hidden' : hasHub ? 'waiting' : 'no-page');
    } catch {
      if (running) await report('disconnected');
    }
    await delay(1500);
  }
}
launch().catch(() => {
  console.error('请确认已安装 Antigravity 并完成 npm run build。');
  process.exitCode = 1;
});
