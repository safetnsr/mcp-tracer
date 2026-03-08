"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.runProxy = runProxy;
const node_child_process_1 = require("node:child_process");
const jsonrpc_js_1 = require("./jsonrpc.js");
const latency_js_1 = require("./latency.js");
const writer_js_1 = require("./writer.js");
function runProxy(serverArgs) {
    if (serverArgs.length === 0) {
        process.stderr.write('mcp-tracer: no server command provided\n');
        process.exit(1);
    }
    const writer = new writer_js_1.JsonlWriter();
    const tracker = new latency_js_1.LatencyTracker();
    // Join args into a shell command string
    const cmd = serverArgs.join(' ');
    const child = (0, node_child_process_1.spawn)(cmd, [], {
        shell: true,
        stdio: ['pipe', 'pipe', 'inherit'],
    });
    process.stderr.write(`mcp-tracer: proxying "${cmd}" → ${writer.getFilePath()}\n`);
    let clientBuffer = '';
    let serverBuffer = '';
    // Intercept stdin (client → server)
    process.stdin.on('data', (chunk) => {
        // Forward to child
        child.stdin?.write(chunk);
        clientBuffer += chunk.toString('utf8');
        const lines = clientBuffer.split('\n');
        clientBuffer = lines.pop() ?? '';
        for (const line of lines) {
            if (!line.trim())
                continue;
            const msg = (0, jsonrpc_js_1.parseJsonRpc)(line);
            if (!msg)
                continue;
            if (msg.type === 'request' && msg.method) {
                tracker.track(msg.id, msg.method);
                const entry = {
                    ts: new Date().toISOString(),
                    direction: 'client',
                    id: msg.id,
                    method: msg.method,
                    params: msg.params,
                };
                writer.write(entry);
            }
            else if (msg.type === 'notification' && msg.method) {
                const entry = {
                    ts: new Date().toISOString(),
                    direction: 'client',
                    id: msg.id,
                    method: msg.method,
                    params: msg.params,
                };
                writer.write(entry);
            }
        }
    });
    process.stdin.on('end', () => {
        child.stdin?.end();
    });
    // Intercept stdout (server → client)
    child.stdout?.on('data', (chunk) => {
        // Forward to parent stdout FIRST — transparency
        process.stdout.write(chunk);
        serverBuffer += chunk.toString('utf8');
        const lines = serverBuffer.split('\n');
        serverBuffer = lines.pop() ?? '';
        for (const line of lines) {
            if (!line.trim())
                continue;
            const msg = (0, jsonrpc_js_1.parseJsonRpc)(line);
            if (!msg)
                continue;
            if (msg.type === 'response') {
                const resolved = tracker.resolve(msg.id);
                const entry = {
                    ts: new Date().toISOString(),
                    direction: 'server',
                    id: msg.id,
                    result: msg.result,
                    ...(resolved ? { latencyMs: resolved.latencyMs, method: resolved.method } : {}),
                };
                writer.write(entry);
            }
            else if (msg.type === 'error_response') {
                const resolved = tracker.resolve(msg.id);
                const entry = {
                    ts: new Date().toISOString(),
                    direction: 'server',
                    id: msg.id,
                    error: msg.error,
                    ...(resolved ? { latencyMs: resolved.latencyMs, method: resolved.method } : {}),
                };
                writer.write(entry);
            }
            else if (msg.type === 'notification' && msg.method) {
                const entry = {
                    ts: new Date().toISOString(),
                    direction: 'server',
                    id: msg.id,
                    method: msg.method,
                    params: msg.params,
                };
                writer.write(entry);
            }
        }
    });
    child.on('exit', (code, signal) => {
        writer.close();
        if (signal) {
            process.exit(1);
        }
        else {
            process.exit(code ?? 0);
        }
    });
    child.on('error', (err) => {
        process.stderr.write(`mcp-tracer: child process error: ${err.message}\n`);
        writer.close();
        process.exit(1);
    });
    // Forward signals to child
    const forwardSignal = (sig) => {
        child.kill(sig);
    };
    process.on('SIGINT', () => forwardSignal('SIGINT'));
    process.on('SIGTERM', () => forwardSignal('SIGTERM'));
}
