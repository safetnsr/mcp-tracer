"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.countLines = countLines;
exports.listSessions = listSessions;
exports.runList = runList;
const node_fs_1 = __importDefault(require("node:fs"));
const node_path_1 = __importDefault(require("node:path"));
const node_readline_1 = __importDefault(require("node:readline"));
const writer_js_1 = require("./writer.js");
async function countLines(filePath) {
    return new Promise((resolve) => {
        let count = 0;
        const stream = node_fs_1.default.createReadStream(filePath, { encoding: 'utf8' });
        const rl = node_readline_1.default.createInterface({ input: stream, crlfDelay: Infinity });
        rl.on('line', () => count++);
        rl.on('close', () => resolve(count));
        rl.on('error', () => resolve(0));
    });
}
async function listSessions() {
    const dir = (0, writer_js_1.getSessionsDir)();
    if (!node_fs_1.default.existsSync(dir))
        return [];
    const files = node_fs_1.default.readdirSync(dir).filter(f => f.endsWith('.jsonl')).sort().reverse();
    const results = [];
    for (const file of files) {
        const filePath = node_path_1.default.join(dir, file);
        const stat = node_fs_1.default.statSync(filePath);
        const lines = await countLines(filePath);
        results.push({
            file: filePath,
            sessionId: node_path_1.default.basename(file, '.jsonl'),
            size: stat.size,
            lines,
        });
    }
    return results;
}
function formatSize(bytes) {
    if (bytes >= 1_000_000)
        return `${(bytes / 1_000_000).toFixed(1)} MB`;
    if (bytes >= 1_000)
        return `${(bytes / 1_000).toFixed(1)} KB`;
    return `${bytes} B`;
}
async function runList() {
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
