#!/usr/bin/env node
import { runProxy } from './proxy.js';
import { runReport } from './report.js';
import { runList } from './list.js';

const VERSION = '0.1.0';

const HELP = `
mcp-tracer — wireshark for MCP

usage:
  mcp-tracer proxy -- <server-command>   intercept and log all MCP tool calls
  mcp-tracer report [session-id]         show report for a session (default: latest)
  mcp-tracer list                        list recorded sessions

options:
  --help       show this help
  --version    show version
  --json       output report as JSON (use with report)

examples:
  mcp-tracer proxy -- npx @modelcontextprotocol/server-filesystem .
  mcp-tracer report
  mcp-tracer report 2026-03-08_17-30-00
  mcp-tracer report --json
  mcp-tracer list
`.trim();

export function parseArgs(argv: string[]): {
  command: string;
  args: string[];
  flags: Record<string, boolean>;
} {
  const args = argv.slice(2);
  const flags: Record<string, boolean> = {};
  const positional: string[] = [];

  let i = 0;
  while (i < args.length) {
    const arg = args[i];
    if (arg === '--') {
      // everything after -- is part of server command
      positional.push(...args.slice(i + 1));
      break;
    } else if (arg.startsWith('--')) {
      const key = arg.slice(2);
      flags[key] = true;
    } else {
      positional.push(arg);
    }
    i++;
  }

  const command = positional[0] ?? '';
  const rest = positional.slice(1);

  return { command, args: rest, flags };
}

async function main() {
  const { command, args, flags } = parseArgs(process.argv);

  if (flags['help'] || command === 'help') {
    process.stdout.write(HELP + '\n');
    process.exit(0);
  }

  if (flags['version'] || command === 'version') {
    process.stdout.write(VERSION + '\n');
    process.exit(0);
  }

  if (command === 'proxy') {
    runProxy(args);
    return;
  }

  if (command === 'report') {
    const sessionId = args[0];
    await runReport(sessionId, flags['json'] === true);
    return;
  }

  if (command === 'list') {
    await runList();
    return;
  }

  if (!command) {
    process.stdout.write(HELP + '\n');
    process.exit(0);
  }

  process.stderr.write(`mcp-tracer: unknown command "${command}"\n`);
  process.stderr.write('run mcp-tracer --help for usage\n');
  process.exit(1);
}

// Only run main when executed directly (not when imported in tests)
const isMain = process.argv[1] && (
  process.argv[1].endsWith('cli.js') ||
  process.argv[1].endsWith('cli.ts')
);

if (isMain) {
  main().catch(err => {
    process.stderr.write(`mcp-tracer: ${(err as Error).message}\n`);
    process.exit(1);
  });
}
