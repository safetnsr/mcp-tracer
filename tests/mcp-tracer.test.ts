import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { parseJsonRpc } from '../src/jsonrpc.js';
import { LatencyTracker } from '../src/latency.js';
import { JsonlWriter, getSessionsDir } from '../src/writer.js';
import { aggregateEntries, renderTable } from '../src/report.js';
import { listSessions } from '../src/list.js';
import { parseArgs } from '../src/cli.js';
import type { LogEntry } from '../src/types.js';

// ─── JSON-RPC parsing ────────────────────────────────────────────────────────

describe('parseJsonRpc', () => {
  test('1. identifies request messages (has method + id)', () => {
    const msg = parseJsonRpc('{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"read_file"}}');
    assert.ok(msg);
    assert.equal(msg.type, 'request');
    assert.equal(msg.method, 'tools/call');
    assert.equal(msg.id, 1);
  });

  test('2. identifies response messages (has result)', () => {
    const msg = parseJsonRpc('{"jsonrpc":"2.0","id":1,"result":{"content":"hello"}}');
    assert.ok(msg);
    assert.equal(msg.type, 'response');
    assert.deepEqual(msg.result, { content: 'hello' });
  });

  test('3. identifies error responses (has error)', () => {
    const msg = parseJsonRpc('{"jsonrpc":"2.0","id":1,"error":{"code":-32601,"message":"not found"}}');
    assert.ok(msg);
    assert.equal(msg.type, 'error_response');
    assert.ok(msg.error);
  });

  test('4. handles notifications (method but no id)', () => {
    const msg = parseJsonRpc('{"jsonrpc":"2.0","method":"notifications/progress","params":{}}');
    assert.ok(msg);
    assert.equal(msg.type, 'notification');
    assert.equal(msg.method, 'notifications/progress');
    assert.ok(msg.id === null || msg.id === undefined);
  });

  test('returns null for malformed JSON', () => {
    const msg = parseJsonRpc('not json at all');
    assert.equal(msg, null);
  });
});

// ─── Latency tracker ─────────────────────────────────────────────────────────

describe('LatencyTracker', () => {
  test('5. stores pending requests', () => {
    const tracker = new LatencyTracker();
    tracker.track(42, 'tools/call');
    assert.equal(tracker.getPending().size, 1);
    assert.ok(tracker.getPending().has('42'));
  });

  test('6. computes latency on response', async () => {
    const tracker = new LatencyTracker();
    tracker.track(1, 'read_file');
    await new Promise(r => setTimeout(r, 10));
    const result = tracker.resolve(1);
    assert.ok(result);
    assert.ok(result.latencyMs >= 5);
    assert.equal(result.method, 'read_file');
    assert.equal(tracker.getPending().size, 0);
  });

  test('7. handles missing request (response without prior request)', () => {
    const tracker = new LatencyTracker();
    const result = tracker.resolve(999);
    assert.equal(result, null);
  });

  test('handles null id gracefully', () => {
    const tracker = new LatencyTracker();
    tracker.track(null, 'test');
    assert.equal(tracker.getPending().size, 0);
    const result = tracker.resolve(null);
    assert.equal(result, null);
  });
});

// ─── JSONL Writer ─────────────────────────────────────────────────────────────

describe('JsonlWriter', () => {
  test('8. creates correct JSONL format', () => {
    const writer = new JsonlWriter('test-session-format');
    const entry: LogEntry = {
      ts: '2026-03-08T17:30:00.000Z',
      direction: 'client',
      id: 1,
      method: 'tools/call',
      params: { name: 'read_file' },
    };
    writer.write(entry);
    writer.close();

    const filePath = writer.getFilePath();
    const content = fs.readFileSync(filePath, 'utf8');
    const parsed = JSON.parse(content.trim());
    assert.equal(parsed.ts, entry.ts);
    assert.equal(parsed.direction, 'client');
    assert.equal(parsed.method, 'tools/call');

    fs.rmSync(filePath, { force: true });
  });

  test('9. creates session directory if it does not exist', () => {
    const writer = new JsonlWriter('test-session-dir');
    const filePath = writer.getFilePath();
    const dir = path.dirname(filePath);
    assert.ok(fs.existsSync(dir));
    writer.close();
    fs.rmSync(filePath, { force: true });
  });
});

// ─── Report aggregation ───────────────────────────────────────────────────────

const makeEntries = (): LogEntry[] => [
  { ts: '2026-03-08T17:00:00.000Z', direction: 'client', id: 1, method: 'read_file', params: { path: '/a' } },
  { ts: '2026-03-08T17:00:00.010Z', direction: 'server', id: 1, method: 'read_file', result: { content: 'abc' }, latencyMs: 10 },
  { ts: '2026-03-08T17:00:01.000Z', direction: 'client', id: 2, method: 'read_file', params: { path: '/b' } },
  { ts: '2026-03-08T17:00:01.020Z', direction: 'server', id: 2, method: 'read_file', result: { content: 'def' }, latencyMs: 20 },
  { ts: '2026-03-08T17:00:02.000Z', direction: 'client', id: 3, method: 'write_file', params: { path: '/c', content: 'x' } },
  { ts: '2026-03-08T17:00:02.005Z', direction: 'server', id: 3, method: 'write_file', result: {}, latencyMs: 5 },
];

describe('report aggregation', () => {
  test('10. aggregates calls by method correctly', async () => {
    const stats = await aggregateEntries(makeEntries());
    const readFile = stats.find(s => s.method === 'read_file');
    assert.ok(readFile);
    assert.equal(readFile.calls, 2);
  });

  test('11. sorts by call count descending', async () => {
    const stats = await aggregateEntries(makeEntries());
    assert.equal(stats[0].method, 'read_file');
    assert.equal(stats[1].method, 'write_file');
  });

  test('12. computes average latency correctly', async () => {
    const stats = await aggregateEntries(makeEntries());
    const readFile = stats.find(s => s.method === 'read_file');
    assert.ok(readFile);
    assert.equal(readFile.totalLatencyMs, 30);
    const avg = readFile.totalLatencyMs / readFile.calls;
    assert.equal(avg, 15);
  });

  test('13. handles empty input', async () => {
    const stats = await aggregateEntries([]);
    assert.equal(stats.length, 0);
  });

  test('14. handles single entry', async () => {
    const entries: LogEntry[] = [
      { ts: '2026-03-08T17:00:00.000Z', direction: 'client', id: 1, method: 'list_directory', params: {} },
    ];
    const stats = await aggregateEntries(entries);
    assert.equal(stats.length, 1);
    assert.equal(stats[0].calls, 1);
  });
});

// ─── Table rendering ──────────────────────────────────────────────────────────

describe('renderTable', () => {
  test('15. renders table with correct columns', () => {
    const stats = [
      { method: 'read_file', calls: 5, totalLatencyMs: 50, totalBytesIn: 100, totalBytesOut: 200 },
    ];
    const table = renderTable(stats);
    assert.ok(table.includes('Tool'));
    assert.ok(table.includes('Calls'));
    assert.ok(table.includes('Total Latency'));
    assert.ok(table.includes('Avg Latency'));
    assert.ok(table.includes('Bytes'));
    assert.ok(table.includes('read_file'));
  });

  test('returns empty message for no data', () => {
    const table = renderTable([]);
    assert.ok(table.includes('no tool calls'));
  });
});

// ─── List sessions ────────────────────────────────────────────────────────────

describe('listSessions', () => {
  test('16. shows session files', async () => {
    const sessionsDir = getSessionsDir();
    fs.mkdirSync(sessionsDir, { recursive: true });
    const testFile = path.join(sessionsDir, '2026-03-08_00-00-00.jsonl');
    fs.writeFileSync(testFile, JSON.stringify({ ts: '2026-03-08T00:00:00.000Z', direction: 'client', method: 'test' }) + '\n');

    const sessions = await listSessions();
    const found = sessions.find(s => s.sessionId === '2026-03-08_00-00-00');
    assert.ok(found, 'session file should be listed');
    assert.ok(found.lines >= 1);

    fs.rmSync(testFile, { force: true });
  });
});

// ─── CLI arg parsing ─────────────────────────────────────────────────────────

describe('CLI routing', () => {
  test('17. routes proxy subcommand correctly', () => {
    const { command, args } = parseArgs(['node', 'cli.js', 'proxy', '--', 'npx', 'server', '.']);
    assert.equal(command, 'proxy');
    assert.deepEqual(args, ['npx', 'server', '.']);
  });

  test('18. routes report subcommand correctly', () => {
    const { command, args, flags } = parseArgs(['node', 'cli.js', 'report', '2026-03-08_17-30-00', '--json']);
    assert.equal(command, 'report');
    assert.equal(args[0], '2026-03-08_17-30-00');
    assert.equal(flags['json'], true);
  });

  test('routes list subcommand correctly', () => {
    const { command } = parseArgs(['node', 'cli.js', 'list']);
    assert.equal(command, 'list');
  });

  test('routes --help correctly', () => {
    const { flags } = parseArgs(['node', 'cli.js', '--help']);
    assert.equal(flags['help'], true);
  });

  test('routes --version correctly', () => {
    const { flags } = parseArgs(['node', 'cli.js', '--version']);
    assert.equal(flags['version'], true);
  });
});
