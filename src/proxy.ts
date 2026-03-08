import { spawn } from 'node:child_process';
import { parseJsonRpc } from './jsonrpc.js';
import { LatencyTracker } from './latency.js';
import { JsonlWriter } from './writer.js';
import type { LogEntry } from './types.js';

export function runProxy(serverArgs: string[]): void {
  if (serverArgs.length === 0) {
    process.stderr.write('mcp-tracer: no server command provided\n');
    process.exit(1);
  }

  const writer = new JsonlWriter();
  const tracker = new LatencyTracker();

  // Join args into a shell command string
  const cmd = serverArgs.join(' ');

  const child = spawn(cmd, [], {
    shell: true,
    stdio: ['pipe', 'pipe', 'inherit'],
  });

  process.stderr.write(`mcp-tracer: proxying "${cmd}" → ${writer.getFilePath()}\n`);

  let clientBuffer = '';
  let serverBuffer = '';

  // Intercept stdin (client → server)
  process.stdin.on('data', (chunk: Buffer) => {
    // Forward to child
    child.stdin?.write(chunk);

    clientBuffer += chunk.toString('utf8');
    const lines = clientBuffer.split('\n');
    clientBuffer = lines.pop() ?? '';

    for (const line of lines) {
      if (!line.trim()) continue;
      const msg = parseJsonRpc(line);
      if (!msg) continue;

      if (msg.type === 'request' && msg.method) {
        tracker.track(msg.id, msg.method);
        const entry: LogEntry = {
          ts: new Date().toISOString(),
          direction: 'client',
          id: msg.id,
          method: msg.method,
          params: msg.params,
        };
        writer.write(entry);
      } else if (msg.type === 'notification' && msg.method) {
        const entry: LogEntry = {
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
  child.stdout?.on('data', (chunk: Buffer) => {
    // Forward to parent stdout FIRST — transparency
    process.stdout.write(chunk);

    serverBuffer += chunk.toString('utf8');
    const lines = serverBuffer.split('\n');
    serverBuffer = lines.pop() ?? '';

    for (const line of lines) {
      if (!line.trim()) continue;
      const msg = parseJsonRpc(line);
      if (!msg) continue;

      if (msg.type === 'response') {
        const resolved = tracker.resolve(msg.id);
        const entry: LogEntry = {
          ts: new Date().toISOString(),
          direction: 'server',
          id: msg.id,
          result: msg.result,
          ...(resolved ? { latencyMs: resolved.latencyMs, method: resolved.method } : {}),
        };
        writer.write(entry);
      } else if (msg.type === 'error_response') {
        const resolved = tracker.resolve(msg.id);
        const entry: LogEntry = {
          ts: new Date().toISOString(),
          direction: 'server',
          id: msg.id,
          error: msg.error,
          ...(resolved ? { latencyMs: resolved.latencyMs, method: resolved.method } : {}),
        };
        writer.write(entry);
      } else if (msg.type === 'notification' && msg.method) {
        const entry: LogEntry = {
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
    } else {
      process.exit(code ?? 0);
    }
  });

  child.on('error', (err) => {
    process.stderr.write(`mcp-tracer: child process error: ${err.message}\n`);
    writer.close();
    process.exit(1);
  });

  // Forward signals to child
  const forwardSignal = (sig: NodeJS.Signals) => {
    child.kill(sig);
  };

  process.on('SIGINT', () => forwardSignal('SIGINT'));
  process.on('SIGTERM', () => forwardSignal('SIGTERM'));
}
