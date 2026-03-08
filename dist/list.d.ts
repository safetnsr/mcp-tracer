interface SessionInfo {
    file: string;
    sessionId: string;
    size: number;
    lines: number;
}
export declare function countLines(filePath: string): Promise<number>;
export declare function listSessions(): Promise<SessionInfo[]>;
export declare function runList(): Promise<void>;
export {};
