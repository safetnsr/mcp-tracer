#!/usr/bin/env node
export declare function parseArgs(argv: string[]): {
    command: string;
    args: string[];
    flags: Record<string, boolean>;
};
