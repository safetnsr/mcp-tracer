"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const node_test_1 = require("node:test");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = __importDefault(require("node:fs"));
const node_path_1 = __importDefault(require("node:path"));
const jsonrpc_js_1 = require("../src/jsonrpc.js");
const latency_js_1 = require("../src/latency.js");
const writer_js_1 = require("../src/writer.js");
const report_js_1 = require("../src/report.js");
const list_js_1 = require("../src/list.js");
const cli_js_1 = require("../src/cli.js");
// ─── JSON-RPC parsing ────────────────────────────────────────────────────────
(0, node_test_1.describe)('parseJsonRpc', () => {
    (0, node_test_1.test)('1. identifies request messages (has method + id)', () => {
        const msg = (0, jsonrpc_js_1.parseJsonRpc)('{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"read_file"}}');
        strict_1.default.ok(msg);
        strict_1.default.equal(msg.type, 'request');
        strict_1.default.equal(msg.method, 'tools/call');
        strict_1.default.equal(msg.id, 1);
    });
    (0, node_test_1.test)('2. identifies response messages (has result)', () => {
        const msg = (0, jsonrpc_js_1.parseJsonRpc)('{"jsonrpc":"2.0","id":1,"result":{"content":"hello"}}');
        strict_1.default.ok(msg);
        strict_1.default.equal(msg.type, 'response');
        strict_1.default.deepEqual(msg.result, { content: 'hello' });
    });
    (0, node_test_1.test)('3. identifies error responses (has error)', () => {
        const msg = (0, jsonrpc_js_1.parseJsonRpc)('{"jsonrpc":"2.0","id":1,"error":{"code":-32601,"message":"not found"}}');
        strict_1.default.ok(msg);
        strict_1.default.equal(msg.type, 'error_response');
        strict_1.default.ok(msg.error);
    });
    (0, node_test_1.test)('4. handles notifications (method but no id)', () => {
        const msg = (0, jsonrpc_js_1.parseJsonRpc)('{"jsonrpc":"2.0","method":"notifications/progress","params":{}}');
        strict_1.default.ok(msg);
        strict_1.default.equal(msg.type, 'notification');
        strict_1.default.equal(msg.method, 'notifications/progress');
        strict_1.default.ok(msg.id === null || msg.id === undefined);
    });
    (0, node_test_1.test)('returns null for malformed JSON', () => {
        const msg = (0, jsonrpc_js_1.parseJsonRpc)('not json at all');
        strict_1.default.equal(msg, null);
    });
});
// ─── Latency tracker ─────────────────────────────────────────────────────────
(0, node_test_1.describe)('LatencyTracker', () => {
    (0, node_test_1.test)('5. stores pending requests', () => {
        const tracker = new latency_js_1.LatencyTracker();
        tracker.track(42, 'tools/call');
        strict_1.default.equal(tracker.getPending().size, 1);
        strict_1.default.ok(tracker.getPending().has('42'));
    });
    (0, node_test_1.test)('6. computes latency on response', async () => {
        const tracker = new latency_js_1.LatencyTracker();
        tracker.track(1, 'read_file');
        await new Promise(r => setTimeout(r, 10));
        const result = tracker.resolve(1);
        strict_1.default.ok(result);
        strict_1.default.ok(result.latencyMs >= 5);
        strict_1.default.equal(result.method, 'read_file');
        strict_1.default.equal(tracker.getPending().size, 0);
    });
    (0, node_test_1.test)('7. handles missing request (response without prior request)', () => {
        const tracker = new latency_js_1.LatencyTracker();
        const result = tracker.resolve(999);
        strict_1.default.equal(result, null);
    });
    (0, node_test_1.test)('handles null id gracefully', () => {
        const tracker = new latency_js_1.LatencyTracker();
        tracker.track(null, 'test');
        strict_1.default.equal(tracker.getPending().size, 0);
        const result = tracker.resolve(null);
        strict_1.default.equal(result, null);
    });
});
// ─── JSONL Writer ─────────────────────────────────────────────────────────────
(0, node_test_1.describe)('JsonlWriter', () => {
    (0, node_test_1.test)('8. creates correct JSONL format', () => {
        const writer = new writer_js_1.JsonlWriter('test-session-format');
        const entry = {
            ts: '2026-03-08T17:30:00.000Z',
            direction: 'client',
            id: 1,
            method: 'tools/call',
            params: { name: 'read_file' },
        };
        writer.write(entry);
        writer.close();
        const filePath = writer.getFilePath();
        const content = node_fs_1.default.readFileSync(filePath, 'utf8');
        const parsed = JSON.parse(content.trim());
        strict_1.default.equal(parsed.ts, entry.ts);
        strict_1.default.equal(parsed.direction, 'client');
        strict_1.default.equal(parsed.method, 'tools/call');
        node_fs_1.default.rmSync(filePath, { force: true });
    });
    (0, node_test_1.test)('9. creates session directory if it does not exist', () => {
        const writer = new writer_js_1.JsonlWriter('test-session-dir');
        const filePath = writer.getFilePath();
        const dir = node_path_1.default.dirname(filePath);
        strict_1.default.ok(node_fs_1.default.existsSync(dir));
        writer.close();
        node_fs_1.default.rmSync(filePath, { force: true });
    });
});
// ─── Report aggregation ───────────────────────────────────────────────────────
const makeEntries = () => [
    { ts: '2026-03-08T17:00:00.000Z', direction: 'client', id: 1, method: 'read_file', params: { path: '/a' } },
    { ts: '2026-03-08T17:00:00.010Z', direction: 'server', id: 1, method: 'read_file', result: { content: 'abc' }, latencyMs: 10 },
    { ts: '2026-03-08T17:00:01.000Z', direction: 'client', id: 2, method: 'read_file', params: { path: '/b' } },
    { ts: '2026-03-08T17:00:01.020Z', direction: 'server', id: 2, method: 'read_file', result: { content: 'def' }, latencyMs: 20 },
    { ts: '2026-03-08T17:00:02.000Z', direction: 'client', id: 3, method: 'write_file', params: { path: '/c', content: 'x' } },
    { ts: '2026-03-08T17:00:02.005Z', direction: 'server', id: 3, method: 'write_file', result: {}, latencyMs: 5 },
];
(0, node_test_1.describe)('report aggregation', () => {
    (0, node_test_1.test)('10. aggregates calls by method correctly', async () => {
        const stats = await (0, report_js_1.aggregateEntries)(makeEntries());
        const readFile = stats.find(s => s.method === 'read_file');
        strict_1.default.ok(readFile);
        strict_1.default.equal(readFile.calls, 2);
    });
    (0, node_test_1.test)('11. sorts by call count descending', async () => {
        const stats = await (0, report_js_1.aggregateEntries)(makeEntries());
        strict_1.default.equal(stats[0].method, 'read_file');
        strict_1.default.equal(stats[1].method, 'write_file');
    });
    (0, node_test_1.test)('12. computes average latency correctly', async () => {
        const stats = await (0, report_js_1.aggregateEntries)(makeEntries());
        const readFile = stats.find(s => s.method === 'read_file');
        strict_1.default.ok(readFile);
        strict_1.default.equal(readFile.totalLatencyMs, 30);
        const avg = readFile.totalLatencyMs / readFile.calls;
        strict_1.default.equal(avg, 15);
    });
    (0, node_test_1.test)('13. handles empty input', async () => {
        const stats = await (0, report_js_1.aggregateEntries)([]);
        strict_1.default.equal(stats.length, 0);
    });
    (0, node_test_1.test)('14. handles single entry', async () => {
        const entries = [
            { ts: '2026-03-08T17:00:00.000Z', direction: 'client', id: 1, method: 'list_directory', params: {} },
        ];
        const stats = await (0, report_js_1.aggregateEntries)(entries);
        strict_1.default.equal(stats.length, 1);
        strict_1.default.equal(stats[0].calls, 1);
    });
});
// ─── Table rendering ──────────────────────────────────────────────────────────
(0, node_test_1.describe)('renderTable', () => {
    (0, node_test_1.test)('15. renders table with correct columns', () => {
        const stats = [
            { method: 'read_file', calls: 5, totalLatencyMs: 50, totalBytesIn: 100, totalBytesOut: 200 },
        ];
        const table = (0, report_js_1.renderTable)(stats);
        strict_1.default.ok(table.includes('Tool'));
        strict_1.default.ok(table.includes('Calls'));
        strict_1.default.ok(table.includes('Total Latency'));
        strict_1.default.ok(table.includes('Avg Latency'));
        strict_1.default.ok(table.includes('Bytes'));
        strict_1.default.ok(table.includes('read_file'));
    });
    (0, node_test_1.test)('returns empty message for no data', () => {
        const table = (0, report_js_1.renderTable)([]);
        strict_1.default.ok(table.includes('no tool calls'));
    });
});
// ─── List sessions ────────────────────────────────────────────────────────────
(0, node_test_1.describe)('listSessions', () => {
    (0, node_test_1.test)('16. shows session files', async () => {
        const sessionsDir = (0, writer_js_1.getSessionsDir)();
        node_fs_1.default.mkdirSync(sessionsDir, { recursive: true });
        const testFile = node_path_1.default.join(sessionsDir, '2026-03-08_00-00-00.jsonl');
        node_fs_1.default.writeFileSync(testFile, JSON.stringify({ ts: '2026-03-08T00:00:00.000Z', direction: 'client', method: 'test' }) + '\n');
        const sessions = await (0, list_js_1.listSessions)();
        const found = sessions.find(s => s.sessionId === '2026-03-08_00-00-00');
        strict_1.default.ok(found, 'session file should be listed');
        strict_1.default.ok(found.lines >= 1);
        node_fs_1.default.rmSync(testFile, { force: true });
    });
});
// ─── CLI arg parsing ─────────────────────────────────────────────────────────
(0, node_test_1.describe)('CLI routing', () => {
    (0, node_test_1.test)('17. routes proxy subcommand correctly', () => {
        const { command, args } = (0, cli_js_1.parseArgs)(['node', 'cli.js', 'proxy', '--', 'npx', 'server', '.']);
        strict_1.default.equal(command, 'proxy');
        strict_1.default.deepEqual(args, ['npx', 'server', '.']);
    });
    (0, node_test_1.test)('18. routes report subcommand correctly', () => {
        const { command, args, flags } = (0, cli_js_1.parseArgs)(['node', 'cli.js', 'report', '2026-03-08_17-30-00', '--json']);
        strict_1.default.equal(command, 'report');
        strict_1.default.equal(args[0], '2026-03-08_17-30-00');
        strict_1.default.equal(flags['json'], true);
    });
    (0, node_test_1.test)('routes list subcommand correctly', () => {
        const { command } = (0, cli_js_1.parseArgs)(['node', 'cli.js', 'list']);
        strict_1.default.equal(command, 'list');
    });
    (0, node_test_1.test)('routes --help correctly', () => {
        const { flags } = (0, cli_js_1.parseArgs)(['node', 'cli.js', '--help']);
        strict_1.default.equal(flags['help'], true);
    });
    (0, node_test_1.test)('routes --version correctly', () => {
        const { flags } = (0, cli_js_1.parseArgs)(['node', 'cli.js', '--version']);
        strict_1.default.equal(flags['version'], true);
    });
});
