"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.getMostRecentSession = getMostRecentSession;
exports.resolveSessionPath = resolveSessionPath;
exports.aggregateEntries = aggregateEntries;
exports.readEntries = readEntries;
exports.formatBytes = formatBytes;
exports.formatMs = formatMs;
exports.renderTable = renderTable;
exports.buildReport = buildReport;
exports.runReport = runReport;
const node_fs_1 = __importDefault(require("node:fs"));
const node_path_1 = __importDefault(require("node:path"));
const node_readline_1 = __importDefault(require("node:readline"));
const writer_js_1 = require("./writer.js");
function getMostRecentSession() {
    const dir = (0, writer_js_1.getSessionsDir)();
    if (!node_fs_1.default.existsSync(dir))
        return null;
    const files = node_fs_1.default.readdirSync(dir).filter(f => f.endsWith('.jsonl')).sort();
    if (files.length === 0)
        return null;
    return node_path_1.default.join(dir, files[files.length - 1]);
}
function resolveSessionPath(sessionId) {
    if (!sessionId)
        return getMostRecentSession();
    const dir = (0, writer_js_1.getSessionsDir)();
    // Accept full path or just session id
    if (node_path_1.default.isAbsolute(sessionId))
        return sessionId;
    const withExt = sessionId.endsWith('.jsonl') ? sessionId : `${sessionId}.jsonl`;
    return node_path_1.default.join(dir, withExt);
}
async function aggregateEntries(entries) {
    const map = new Map();
    for (const entry of entries) {
        if (!entry.method)
            continue;
        const method = entry.method;
        if (!map.has(method)) {
            map.set(method, { method, calls: 0, totalLatencyMs: 0, totalBytesIn: 0, totalBytesOut: 0 });
        }
        const stats = map.get(method);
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
async function readEntries(filePath) {
    const entries = [];
    const stream = node_fs_1.default.createReadStream(filePath, { encoding: 'utf8' });
    const rl = node_readline_1.default.createInterface({ input: stream, crlfDelay: Infinity });
    for await (const line of rl) {
        if (!line.trim())
            continue;
        try {
            const entry = JSON.parse(line);
            entries.push(entry);
        }
        catch {
            // skip malformed lines
        }
    }
    return entries;
}
function formatBytes(bytes) {
    if (bytes >= 1_000_000)
        return `${(bytes / 1_000_000).toFixed(1)} MB`;
    if (bytes >= 1_000)
        return `${(bytes / 1_000).toFixed(1)} KB`;
    return `${bytes} B`;
}
function formatMs(ms) {
    return `${ms.toFixed(0)}ms`;
}
function renderTable(stats) {
    if (stats.length === 0)
        return '(no tool calls recorded)\n';
    const cols = {
        tool: Math.max(4, ...stats.map(s => s.method.length)),
        calls: Math.max(5, ...stats.map(s => String(s.calls).length)),
        totalLatency: 13,
        avgLatency: 11,
        bytes: 9,
    };
    const pad = (s, n) => s.padEnd(n);
    const padL = (s, n) => s.padStart(n);
    const hr = (l, m, s, r) => l +
        '─'.repeat(cols.tool + 2) + m +
        '─'.repeat(cols.calls + 2) + m +
        '─'.repeat(cols.totalLatency + 2) + m +
        '─'.repeat(cols.avgLatency + 2) + m +
        '─'.repeat(cols.bytes + 2) +
        r + '\n';
    const row = (tool, calls, tl, al, bytes) => `│ ${pad(tool, cols.tool)} │ ${padL(calls, cols.calls)} │ ${padL(tl, cols.totalLatency)} │ ${padL(al, cols.avgLatency)} │ ${padL(bytes, cols.bytes)} │\n`;
    let out = '';
    out += hr('┌', '┬', '┬', '┐');
    out += row('Tool', 'Calls', 'Total Latency', 'Avg Latency', 'Bytes');
    out += hr('├', '┼', '┼', '┤');
    for (const s of stats) {
        const avg = s.calls > 0 ? s.totalLatencyMs / s.calls : 0;
        const totalBytes = s.totalBytesIn + s.totalBytesOut;
        out += row(s.method, String(s.calls), formatMs(s.totalLatencyMs), formatMs(avg), formatBytes(totalBytes));
    }
    out += hr('└', '┴', '┴', '┘');
    return out;
}
async function buildReport(filePath, sessionId) {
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
async function runReport(sessionArg, jsonOutput = false) {
    const filePath = resolveSessionPath(sessionArg);
    if (!filePath || !node_fs_1.default.existsSync(filePath)) {
        process.stderr.write('mcp-tracer: no session found. Run `mcp-tracer proxy -- <cmd>` first.\n');
        process.exit(1);
    }
    const sessionId = node_path_1.default.basename(filePath, '.jsonl');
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
    process.stdout.write(`\nSession: ${report.totalCalls} calls | ${(report.totalDurationMs / 1000).toFixed(1)}s total | ${formatBytes(report.totalBytes)} transferred\n\n`);
}
