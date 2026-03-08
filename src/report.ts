import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline';
import { getSessionsDir } from './writer.js';
import type { LogEntry, ToolStats, ReportResult } from './types.js';

export function getMostRecentSession(): string | null {
  const dir = getSessionsDir();
  if (!fs.existsSync(dir)) return null;
  const files = fs.readdirSync(dir).filter(f => f.endsWith('.jsonl')).sort();
  if (files.length === 0) return null;
  return path.join(dir, files[files.length - 1]);
}

export function resolveSessionPath(sessionId?: string): string | null {
  if (!sessionId) return getMostRecentSession();
  const dir = getSessionsDir();
  // Accept full path or just session id
  if (path.isAbsolute(sessionId)) return sessionId;
  const withExt = sessionId.endsWith('.jsonl') ? sessionId : `${sessionId}.jsonl`;
  return path.join(dir, withExt);
}

export async function aggregateEntries(entries: LogEntry[]): Promise<ToolStats[]> {
  const map = new Map<string, ToolStats>();

  for (const entry of entries) {
    if (!entry.method) continue;

    const method = entry.method;
    if (!map.has(method)) {
      map.set(method, { method, calls: 0, totalLatencyMs: 0, totalBytesIn: 0, totalBytesOut: 0 });
    }

    const stats = map.get(method)!;

    if (entry.direction === 'client') {
      stats.calls++;
      if (entry.params !== undefined) {
        stats.totalBytesIn += JSON.stringify(entry.params).length;
      }
    }

    if (entry.direction === 'server') {
      if (entry.latencyMs !== undefined) {
        stats.totalLatencyMs += entry.latencyMs;
      }
      if (entry.result !== undefined) {
        stats.totalBytesOut += JSON.stringify(entry.result).length;
      }
    }
  }

  return Array.from(map.values()).sort((a, b) => b.calls - a.calls);
}

export async function readEntries(filePath: string): Promise<LogEntry[]> {
  const entries: LogEntry[] = [];
  const stream = fs.createReadStream(filePath, { encoding: 'utf8' });
  const rl = readline.createInterface({ input: stream, crlfDelay: Infinity });

  for await (const line of rl) {
    if (!line.trim()) continue;
    try {
      const entry = JSON.parse(line) as LogEntry;
      entries.push(entry);
    } catch {
      // skip malformed lines
    }
  }

  return entries;
}

export function formatBytes(bytes: number): string {
  if (bytes >= 1_000_000) return `${(bytes / 1_000_000).toFixed(1)} MB`;
  if (bytes >= 1_000) return `${(bytes / 1_000).toFixed(1)} KB`;
  return `${bytes} B`;
}

export function formatMs(ms: number): string {
  return `${ms.toFixed(0)}ms`;
}

export function renderTable(stats: ToolStats[]): string {
  if (stats.length === 0) return '(no tool calls recorded)\n';

  const cols = {
    tool: Math.max(4, ...stats.map(s => s.method.length)),
    calls: Math.max(5, ...stats.map(s => String(s.calls).length)),
    totalLatency: 13,
    avgLatency: 11,
    bytes: 9,
  };

  const pad = (s: string, n: number) => s.padEnd(n);
  const padL = (s: string, n: number) => s.padStart(n);

  const hr = (l: string, m: string, s: string, r: string) =>
    l +
    '─'.repeat(cols.tool + 2) + m +
    '─'.repeat(cols.calls + 2) + m +
    '─'.repeat(cols.totalLatency + 2) + m +
    '─'.repeat(cols.avgLatency + 2) + m +
    '─'.repeat(cols.bytes + 2) +
    r + '\n';

  const row = (tool: string, calls: string, tl: string, al: string, bytes: string) =>
    `│ ${pad(tool, cols.tool)} │ ${padL(calls, cols.calls)} │ ${padL(tl, cols.totalLatency)} │ ${padL(al, cols.avgLatency)} │ ${padL(bytes, cols.bytes)} │\n`;

  let out = '';
  out += hr('┌', '┬', '┬', '┐');
  out += row('Tool', 'Calls', 'Total Latency', 'Avg Latency', 'Bytes');
  out += hr('├', '┼', '┼', '┤');

  for (const s of stats) {
    const avg = s.calls > 0 ? s.totalLatencyMs / s.calls : 0;
    const totalBytes = s.totalBytesIn + s.totalBytesOut;
    out += row(
      s.method,
      String(s.calls),
      formatMs(s.totalLatencyMs),
      formatMs(avg),
      formatBytes(totalBytes),
    );
  }

  out += hr('└', '┴', '┴', '┘');
  return out;
}

export async function buildReport(filePath: string, sessionId: string): Promise<ReportResult> {
  const entries = await readEntries(filePath);
  const stats = await aggregateEntries(entries);

  const timestamps = entries.map(e => new Date(e.ts).getTime()).filter(t => !isNaN(t));
  const firstTs = timestamps.length > 0 ? Math.min(...timestamps) : 0;
  const lastTs = timestamps.length > 0 ? Math.max(...timestamps) : 0;
  const totalDurationMs = lastTs - firstTs;

  const totalCalls = stats.reduce((sum, s) => sum + s.calls, 0);
  const totalBytes = stats.reduce((sum, s) => sum + s.totalBytesIn + s.totalBytesOut, 0);

  return {
    session: sessionId,
    totalCalls,
    totalDurationMs,
    totalBytes,
    tools: stats.map(s => ({
      method: s.method,
      calls: s.calls,
      totalLatencyMs: s.totalLatencyMs,
      avgLatencyMs: s.calls > 0 ? s.totalLatencyMs / s.calls : 0,
      totalBytes: s.totalBytesIn + s.totalBytesOut,
    })),
  };
}

export async function runReport(sessionArg?: string, jsonOutput = false): Promise<void> {
  const filePath = resolveSessionPath(sessionArg);
  if (!filePath || !fs.existsSync(filePath)) {
    process.stderr.write('mcp-tracer: no session found. Run `mcp-tracer proxy -- <cmd>` first.\n');
    process.exit(1);
  }

  const sessionId = path.basename(filePath, '.jsonl');
  const report = await buildReport(filePath, sessionId);

  if (jsonOutput) {
    process.stdout.write(JSON.stringify(report, null, 2) + '\n');
    return;
  }

  const stats = report.tools.map(t => ({
    method: t.method,
    calls: t.calls,
    totalLatencyMs: t.totalLatencyMs,
    totalBytesIn: 0,
    totalBytesOut: t.totalBytes,
  }));

  process.stdout.write('\n' + renderTable(stats));
  process.stdout.write(
    `\nSession: ${report.totalCalls} calls | ${(report.totalDurationMs / 1000).toFixed(1)}s total | ${formatBytes(report.totalBytes)} transferred\n\n`
  );
}
