import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline';
import { getSessionsDir } from './writer.js';

interface SessionInfo {
  file: string;
  sessionId: string;
  size: number;
  lines: number;
}

export async function countLines(filePath: string): Promise<number> {
  return new Promise((resolve) => {
    let count = 0;
    const stream = fs.createReadStream(filePath, { encoding: 'utf8' });
    const rl = readline.createInterface({ input: stream, crlfDelay: Infinity });
    rl.on('line', () => count++);
    rl.on('close', () => resolve(count));
    rl.on('error', () => resolve(0));
  });
}

export async function listSessions(): Promise<SessionInfo[]> {
  const dir = getSessionsDir();
  if (!fs.existsSync(dir)) return [];

  const files = fs.readdirSync(dir).filter(f => f.endsWith('.jsonl')).sort().reverse();
  const results: SessionInfo[] = [];

  for (const file of files) {
    const filePath = path.join(dir, file);
    const stat = fs.statSync(filePath);
    const lines = await countLines(filePath);
    results.push({
      file: filePath,
      sessionId: path.basename(file, '.jsonl'),
      size: stat.size,
      lines,
    });
  }

  return results;
}

function formatSize(bytes: number): string {
  if (bytes >= 1_000_000) return `${(bytes / 1_000_000).toFixed(1)} MB`;
  if (bytes >= 1_000) return `${(bytes / 1_000).toFixed(1)} KB`;
  return `${bytes} B`;
}

export async function runList(): Promise<void> {
  const sessions = await listSessions();

  if (sessions.length === 0) {
    process.stdout.write('no sessions found. run: mcp-tracer proxy -- <cmd>\n');
    return;
  }

  process.stdout.write('\nrecorded sessions:\n\n');
  for (const s of sessions) {
    process.stdout.write(`  ${s.sessionId}  ${String(s.lines).padStart(6)} calls  ${formatSize(s.size).padStart(9)}\n`);
  }
  process.stdout.write('\n');
}
