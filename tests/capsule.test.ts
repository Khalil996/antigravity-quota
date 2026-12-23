import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import { sessionState, shouldRequestEmbed } from '../src/server/titlebarSession.js';
import { Capsule, saveTheme } from '../src/server/capsule.js';
import { QuotaStorage } from '../src/server/storage.js';
import { TranscriptUsageReader } from '../src/server/transcriptReader.js';

test('capsule requests local usage over private pipes and exits when disabled', {
  skip: process.platform === 'win32',
}, async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'quota-capsule-'));
  const binary = path.join(dir, 'helper');
  const storage = new QuotaStorage(dir);
  const capsule = new Capsule(binary, storage, new TranscriptUsageReader());
  async function waitForFile(name: string) {
    const file = path.join(dir, name);
    for (let i = 0; i < 100; i++) {
      const text = await fs.readFile(file, 'utf8').catch(() => '');
      if (text) return text;
      await delay(25);
    }
    assert.fail('Timed out waiting for ' + name);
  }
  try {
    const agy = path.join(dir, 'agy');
    await fs.writeFile(agy, '#!/bin/sh\necho "Please sign in" >&2\nexit 1\n', { mode: 0o700 });
    await storage.updateConfig({ agyBinPath: agy, brainDir: path.join(dir, 'missing'), autoRefreshSeconds: 0 });
    await fs.writeFile(binary, `#!/bin/sh
cd "$(dirname "$0")"
echo refresh
while IFS= read -r line; do
  echo "$line" > summary
done
echo closed > closed
`, { mode: 0o700 });
    capsule.setEnabled(true);
    const summary = JSON.parse(await waitForFile('summary'));
    assert.equal(summary.available, false);
    assert.equal(summary.refreshSeconds, 0);
    assert.equal(summary.reason, 'auth_required');
    assert.equal(summary.five, null);
    assert.equal(summary.week, null);
    assert.equal(summary.local, null);
    capsule.setEnabled(false);
    assert.equal((await waitForFile('closed')).trim(), 'closed');
  } finally {
    capsule.setEnabled(false);
    await fs.rm(dir, { recursive: true, force: true });
  }
});

test('only a fresh titlebar heartbeat for the same process can suppress the native capsule', async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'quota-session-'));
  try {
    const file = path.join(dir, 'session.json');
    assert.equal(await sessionState(42, dir), undefined);
    await fs.writeFile(file, '{"pid":42,"state":"mounted"}');
    const now = (await fs.stat(file)).mtimeMs + 100;
    assert.equal(await sessionState(42, dir, now), 'mounted');
    assert.equal(await sessionState(43, dir, now), undefined);
    assert.equal(await sessionState(42, dir, now + 16000), undefined);
    await fs.writeFile(file, 'invalid');
    assert.equal(await sessionState(42, dir), undefined);
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
});

test('automatic embedding requires explicit opt-in, a visible capsule and no active launcher', () => {
  const config = { showCapsule: true, autoEmbedOnLaunch: true };
  assert.equal(shouldRequestEmbed(config, undefined), true);
  assert.equal(shouldRequestEmbed({ ...config, autoEmbedOnLaunch: false }, undefined), false);
  assert.equal(shouldRequestEmbed({ ...config, showCapsule: false }, undefined), false);
  for (const state of ['mounted', 'waiting', 'hidden', 'no-page', 'disconnected']) {
    assert.equal(shouldRequestEmbed(config, state), false);
  }
});

test('capsule theme defaults to system and persists only valid choices', async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'quota-theme-'));
  try {
    const storage = new QuotaStorage(dir);
    assert.equal((await storage.loadConfig()).capsuleTheme, 'system');
    await storage.updateConfig({ autoRefreshSeconds: 20 });
    for (const theme of ['light','dark','system']) {
      await saveTheme(storage, 'theme:' + theme);
      await saveTheme(storage, 'theme:other');
      await saveTheme(storage, 'wrong:light');
      const saved = await new QuotaStorage(dir).loadConfig();
      assert.equal(saved.capsuleTheme, theme);
      assert.equal(saved.autoRefreshSeconds, 20);
    }
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
});
