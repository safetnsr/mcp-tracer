export interface JsonRpcRequest {
    jsonrpc: string;
    id?: number | string | null;
    method: string;
    params?: unknown;
}
export interface JsonRpcResponse {
    jsonrpc: string;
    id?: number | string | null;
    result?: unknown;
    error?: unknown;
}
export type JsonRpcMessage = JsonRpcRequest | JsonRpcResponse;
export interface ParsedMessage {
    type: 'request' | 'notification' | 'response' | 'error_response' | 'unknown';
    id?: number | string | null;
    method?: string;
    params?: unknown;
    result?: unknown;
    error?: unknown;
    raw: unknown;
}
export interface LogEntry {
    ts: string;
    direction: 'client' | 'server';
    id?: number | string | null;
    method?: string;
    params?: unknown;
    result?: unknown;
    error?: unknown;
    latencyMs?: number;
}
export interface ToolStats {
    method: string;
    calls: number;
    totalLatencyMs: number;
    totalBytesIn: number;
    totalBytesOut: number;
}
export interface ReportResult {
    session: string;
    totalCalls: number;
    totalDurationMs: number;
    totalBytes: number;
    tools: Array<{
        method: string;
        calls: number;
        totalLatencyMs: number;
        avgLatencyMs: number;
        totalBytes: number;
    }>;
}
