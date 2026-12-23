import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import { Capsule } from '../src/server/capsule.js';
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
    await storage.updateConfig({ brainDir: path.join(dir, 'missing'), autoRefreshSeconds: 0 });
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
    assert.equal(summary.five.total, 0);
    capsule.setEnabled(false);
    assert.equal((await waitForFile('closed')).trim(), 'closed');
  } finally {
    capsule.setEnabled(false);
    await fs.rm(dir, { recursive: true, force: true });
  }
});
