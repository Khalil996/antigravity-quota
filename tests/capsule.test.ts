import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { sessionState, shouldRequestEmbed } from '../src/server/titlebarSession.js';
import { loadCapsule, saveTheme } from '../src/server/capsule.js';
import { QuotaStorage } from '../src/server/storage.js';
import { TranscriptUsageReader } from '../src/server/transcriptReader.js';

test('loadCapsule returns auth_required and null percentages when CLI is not signed in', {
  skip: process.platform === 'win32',
}, async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'quota-capsule-'));
  const storage = new QuotaStorage(dir);
  try {
    const agy = path.join(dir, 'agy');
    await fs.writeFile(agy, '#!/bin/sh\necho "Please sign in" >&2\nexit 1\n', { mode: 0o700 });
    const config = await storage.updateConfig({
      agyBinPath: agy,
      brainDir: path.join(dir, 'missing'),
      autoRefreshSeconds: 0,
    });
    const summary = await loadCapsule(new TranscriptUsageReader(), config);
    assert.equal(summary.available, false);
    assert.equal(summary.refreshSeconds, 0);
    assert.equal(summary.reason, 'auth_required');
    assert.equal(summary.five, null);
    assert.equal(summary.week, null);
    assert.equal(summary.local, null);
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
});

test('only a fresh titlebar heartbeat for the same process reports an active session', async () => {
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
