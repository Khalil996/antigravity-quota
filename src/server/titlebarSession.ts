import { execFile } from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';

export const sessionDir = path.join(os.homedir(), 'Library/Caches/local.antigravity-quota.titlebar');
const appPath = '/Applications/Antigravity.app/Contents';
const exec = promisify(execFile);

// Only the local Antigravity language server's own parent is a candidate.
// Never infer a host from unrelated GUI apps or a PID left over after an update.
export async function desktopHostPid(): Promise<number | undefined> {
  try {
    const { stdout } = await exec('/bin/ps', ['-p', String(process.ppid), '-o', 'ppid=,comm=']);
    const match = stdout.trim().match(/^(\d+)\s+(.+)$/);
    if (!match || match[2] !== appPath + '/Resources/bin/language_server') return;
    const parent = await exec('/bin/ps', ['-p', match[1], '-o', 'comm=']);
    if (parent.stdout.trim() === appPath + '/MacOS/Antigravity') return Number(match[1]);
  } catch {
    // Standalone MCP clients and older hosts can still use the native capsule.
  }
}

export async function sessionState(pid: number, dir = sessionDir, now = Date.now()) {
  try {
    const file = path.join(dir, 'session.json');
    const [stat, data] = await Promise.all([fs.stat(file), fs.readFile(file, 'utf8')]);
    const session = JSON.parse(data);
    if (session.pid === pid && now - stat.mtimeMs >= -1000 && now - stat.mtimeMs < 15000 &&
        typeof session.state === 'string') return session.state as string;
  } catch {
    // No running titlebar session.
  }
  return undefined;
}

export function shouldRequestEmbed(
  config: { showCapsule: boolean; autoEmbedOnLaunch: boolean },
  state: string | undefined,
) {
  return config.showCapsule && config.autoEmbedOnLaunch && !state;
}

// LaunchServices owns the handoff so the preflight can finish after MCP exits.
// This runs only at initialization. Settings changes never restart an active app.
export async function requestEmbed(pid: number, dist: string) {
  try {
    // A cold launch already using a pipe must not relaunch even if the
    // cache is unavailable or the first heartbeat has not been written.
    const { stdout } = await exec('/bin/ps', ['-ww', '-p', String(pid), '-o', 'command=']);
    if (!stdout.trim().startsWith(appPath + '/MacOS/Antigravity') ||
        stdout.split(/\s+/).includes('--remote-debugging-pipe')) return;
    const launcher = path.join(dist, 'Antigravity 胶囊.app');
    await Promise.all([
      fs.access(path.join(dist, 'titlebar-preflight'), fs.constants.X_OK),
      fs.access(path.join(launcher, 'Contents/MacOS/QuotaTitlebar'), fs.constants.X_OK),
      fs.access(path.join(dist, 'titlebar-widget.js'), fs.constants.R_OK),
      fs.access(path.join(dist, 'titlebar.mjs'), fs.constants.R_OK),
    ]);
    await exec('/usr/bin/open', ['-n', '-g', launcher, '--args', '--cold-launch', String(pid)]);
  } catch {
    console.error('[quota-capsule] 无法启动内嵌模式，保留悬浮胶囊');
  }
}
