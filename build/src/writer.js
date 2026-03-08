"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.JsonlWriter = void 0;
exports.getSessionsDir = getSessionsDir;
exports.generateSessionId = generateSessionId;
const node_fs_1 = __importDefault(require("node:fs"));
const node_path_1 = __importDefault(require("node:path"));
const node_os_1 = __importDefault(require("node:os"));
function getSessionsDir() {
    return node_path_1.default.join(node_os_1.default.homedir(), '.mcp-tracer', 'sessions');
}
function generateSessionId() {
    const now = new Date();
    const pad = (n, d = 2) => String(n).padStart(d, '0');
    return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}_${pad(now.getHours())}-${pad(now.getMinutes())}-${pad(now.getSeconds())}`;
}
class JsonlWriter {
    fd;
    filePath;
    constructor(sessionId) {
        const dir = getSessionsDir();
        node_fs_1.default.mkdirSync(dir, { recursive: true });
        const id = sessionId ?? generateSessionId();
        this.filePath = node_path_1.default.join(dir, `${id}.jsonl`);
        this.fd = node_fs_1.default.openSync(this.filePath, 'a');
    }
    write(entry) {
        const line = JSON.stringify(entry) + '\n';
        node_fs_1.default.writeSync(this.fd, line);
    }
    close() {
        try {
            node_fs_1.default.closeSync(this.fd);
        }
        catch {
            // already closed
        }
    }
    getFilePath() {
        return this.filePath;
    }
}
exports.JsonlWriter = JsonlWriter;
