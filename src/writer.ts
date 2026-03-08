import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import type { LogEntry } from './types.js';

export function getSessionsDir(): string {
  return path.join(os.homedir(), '.mcp-tracer', 'sessions');
}

export function generateSessionId(): string {
  const now = new Date();
  const pad = (n: number, d = 2) => String(n).padStart(d, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}_${pad(now.getHours())}-${pad(now.getMinutes())}-${pad(now.getSeconds())}`;
}

export class JsonlWriter {
  private fd: number;
  private filePath: string;

  constructor(sessionId?: string) {
    const dir = getSessionsDir();
    fs.mkdirSync(dir, { recursive: true });
    const id = sessionId ?? generateSessionId();
    this.filePath = path.join(dir, `${id}.jsonl`);
    this.fd = fs.openSync(this.filePath, 'a');
  }

  write(entry: LogEntry): void {
    const line = JSON.stringify(entry) + '\n';
    fs.writeSync(this.fd, line);
  }

  close(): void {
    try {
      fs.closeSync(this.fd);
    } catch {
      // already closed
    }
  }

  getFilePath(): string {
    return this.filePath;
  }
}
