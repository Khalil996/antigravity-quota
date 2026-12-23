import { execFile } from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import type {
  FetchDiagnostics,
  QuotaAlert,
  QuotaConfig,
  QuotaSnapshot,
} from '../shared/types.js';
import { parseAgyUsageJson } from './parser.js';

const execFileAsync = promisify(execFile);

export interface QuotaFetchResult {
  snapshot: QuotaSnapshot | null;
  alerts: QuotaAlert[];
  diagnostics: FetchDiagnostics;
}

async function isExecutableFile(candidate: string): Promise<boolean> {
  try {
    const stat = await fs.stat(candidate);
    if (!stat.isFile()) return false;
    await fs.access(candidate, fs.constants.X_OK);
    return true;
  } catch {
    return false;
  }
}

export async function resolveAgyBinary(config: QuotaConfig): Promise<string | null> {
  const candidates: string[] = [];

  if (config.agyBinPath) {
    candidates.push(config.agyBinPath);
  }
  if (process.env.AGY_BIN?.trim()) {
    candidates.push(process.env.AGY_BIN.trim());
  }

  const home = os.homedir();
  const binNames = process.platform === 'win32' ? ['agy.exe', 'agy.cmd', 'agy'] : ['agy'];
  const pathDirs = (process.env.PATH ?? '')
    .split(path.delimiter)
    .filter(Boolean);

  for (const dir of pathDirs) {
    for (const bin of binNames) {
      candidates.push(path.join(dir, bin));
    }
  }

  // Standard install locations (including when GUI app has a minimal PATH)
  for (const bin of binNames) {
    candidates.push(
      path.join(home, '.gemini', 'antigravity', 'plugin_data', 'antigravity-quota', 'bin', bin),
      path.join(home, '.local', 'bin', bin),
      path.join(home, '.gemini', 'antigravity', 'bin', bin),
      path.join(home, '.antigravity', 'bin', bin),
      path.join(home, '.antigravity', 'antigravity', 'bin', bin),
    );
  }
  if (process.platform !== 'win32') {
    candidates.push('/opt/homebrew/bin/agy', '/usr/local/bin/agy');
  }

  const seen = new Set<string>();
  for (const candidate of candidates) {
    const resolved = candidate.startsWith('~/')
      ? path.join(home, candidate.slice(2))
      : candidate;
    if (seen.has(resolved)) continue;
    seen.add(resolved);
    if (await isExecutableFile(resolved)) {
      return resolved;
    }
  }

  return null;
}

function classifyCliError(combinedOutput: string): {
  status: FetchDiagnostics['status'];
  message: string;
} {
  const lower = combinedOutput.toLowerCase();

  if (
    lower.includes('not logged in') ||
    lower.includes('not signed in') ||
    lower.includes('sign in') ||
    lower.includes('authenticate') ||
    lower.includes('unauthorized') ||
    lower.includes('login required') ||
    lower.includes('no credentials')
  ) {
    return {
      status: 'auth_required',
      message: '检测到 agy CLI 尚未登录。请在终端运行 `agy` 完成账号登录后再刷新。',
    };
  }

  if (
    lower.includes('api key') ||
    lower.includes('byok') ||
    lower.includes('ai studio') ||
    lower.includes('not available')
  ) {
    return {
      status: 'unsupported_plan',
      message:
        '当前账号可能使用个人 Gemini API Key（BYOK），`agy usage` 仅支持 Antigravity 订阅/Workspace 计划；API Key 用量请前往 Google AI Studio 查看。',
    };
  }

  return {
    status: 'error',
    message: '执行 `agy usage --json` 失败，请检查 agy CLI 版本（需 v1.5.22+）与网络连接。',
  };
}

export async function fetchLiveQuota(
  config: QuotaConfig,
): Promise<QuotaFetchResult> {
  const fetchedAt = new Date().toISOString();
  const binary = await resolveAgyBinary(config);

  if (!binary) {
    return {
      snapshot: null,
      alerts: [],
      diagnostics: {
        status: 'cli_missing',
        message:
          '未检测到 Antigravity CLI (`agy`)。请安装 `agy`（v1.5.22+）并登录，或在设置中指定 `agy` 可执行文件路径。',
        resolvedBinary: null,
        fetchedAt,
      },
    };
  }

  try {
    const { stdout } = await execFileAsync(binary, ['usage', '--json'], {
      timeout: 15_000,
      maxBuffer: 2 * 1024 * 1024,
      env: {
        ...process.env,
        NO_COLOR: '1',
      },
    });

    const { snapshot, alerts } = parseAgyUsageJson(stdout, config, fetchedAt);

    return {
      snapshot,
      alerts,
      diagnostics: {
        status: 'ok',
        message: `已通过 ${binary} 获取最新额度数据`,
        resolvedBinary: binary,
        fetchedAt,
      },
    };
  } catch (err: unknown) {
    const errorObj = err as {
      message?: string;
      stdout?: string;
      stderr?: string;
    };
    const combined = [errorObj.stderr, errorObj.stdout, errorObj.message]
      .filter(Boolean)
      .join('\n')
      .trim();

    const classified = classifyCliError(combined);

    return {
      snapshot: null,
      alerts: [],
      diagnostics: {
        status: classified.status,
        message: classified.message,
        resolvedBinary: binary,
        rawError: combined.slice(0, 600),
        fetchedAt,
      },
    };
  }
}
