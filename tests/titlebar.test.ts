import test from 'node:test';
import assert from 'node:assert/strict';
import { PassThrough } from 'node:stream';
import { isHubPage, TitlebarPipe } from '../src/titlebar/pipe.js';
import { capsuleSize } from '../src/titlebar/widget.js';

test('only the local Antigravity root page is eligible for a titlebar', () => {
  const hub = { type: 'page', url: 'http://127.0.0.1:61000/#thread' };
  assert.equal(isHubPage(hub), true);
  assert.equal(isHubPage({ ...hub, type: 'iframe' }), false);
  for (const url of ['about:blank', 'https://example.org/', 'http://127.0.0.1:8888/other',
    'http://127.0.0.1.example.org:61000/', 'http://127.0.0.1/', 'file:///index.html']) {
    assert.equal(isHubPage({ ...hub, url }), false);
  }
});

test('compact layouts leave room for existing titlebar actions', () => {
  assert.equal(capsuleSize(1102), 'full');
  assert.equal(capsuleSize(600), 'small');
  assert.equal(capsuleSize(400), 'mini');
});

test('titlebar pipe reassembles split UTF-8, ignores events and matches replies by ID', async () => {
  const input = new PassThrough();
  const output = new PassThrough();
  const pipe = new TitlebarPipe(input, output);
  const first = pipe.send('Target.getTargets');
  const second = pipe.send('Runtime.evaluate', {}, 'hub');
  const frames = input.read().toString().split('\0');
  assert.equal(frames.length, 3);
  assert.equal(JSON.parse(frames[1]).sessionId, 'hub');
  const data = Buffer.from('{"method":"event"}\0{"id":2,"result":"胶囊"}\0{"id":1,"result":42}\0');
  const split = data.indexOf('胶') + 1;
  output.write(data.subarray(0, split));
  output.write(data.subarray(split));
  assert.deepEqual(await Promise.all([first,second]), [42,'胶囊']);
  const pending = pipe.send('Target.getTargets');
  output.destroy();
  assert.equal(await pending, undefined);
});
