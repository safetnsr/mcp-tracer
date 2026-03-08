import type { LogEntry } from './types.js';
export declare function getSessionsDir(): string;
export declare function generateSessionId(): string;
export declare class JsonlWriter {
    private fd;
    private filePath;
    constructor(sessionId?: string);
    write(entry: LogEntry): void;
    close(): void;
    getFilePath(): string;
}
