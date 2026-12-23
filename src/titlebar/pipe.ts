import type { Readable, Writable } from 'node:stream';
import { StringDecoder } from 'node:string_decoder';

// Electron exposes its DevTools pipe solely on the two inherited descriptors.
// Frames are UTF-8 JSON separated by NUL, not newline-delimited MCP messages.
export class TitlebarPipe {
  private nextID = 0;
  private pending = new Map<number, (result: any) => void>();
  private closed = false;
  constructor(private input: Writable, output: Readable) {
    const decoder = new StringDecoder();
    let buffer = '';
    output.on('data', (chunk) => {
      buffer += decoder.write(chunk);
      let end;
      while ((end = buffer.indexOf('\0')) >= 0) {
        const frame = buffer.slice(0, end);
        buffer = buffer.slice(end + 1);
        if (!frame) continue;
        const reply = JSON.parse(frame);
        if (reply.id) this.pending.get(reply.id)?.(reply.result);
      }
    });
    const close = () => {
      this.closed = true;
      for (const finish of this.pending.values()) finish(undefined);
    };
    input.on('error', close);
    output.on('error', close);
    output.on('close', close);
  }

  async send(method: string, params = {}, sessionId?: string): Promise<any> {
    if (this.closed) return;
    const id = ++this.nextID;
    return new Promise((resolve) => {
      const finish = (value: unknown) => {
        clearTimeout(timeout);
        this.pending.delete(id);
        resolve(value);
      };
      const timeout = setTimeout(finish, 4000);
      this.pending.set(id, finish);
      this.input.write(JSON.stringify({ id, method, params, sessionId }) + '\0');
    });
  }
}

export function isHubPage(info: { type: string; url: string }) {
  if (info.type !== 'page') return false;
  try {
    const url = new URL(info.url);
    return url.protocol === 'http:' && url.hostname === '127.0.0.1' &&
      Boolean(url.port) && !url.username && !url.password && url.pathname === '/';
  } catch {
    return false;
  }
}
