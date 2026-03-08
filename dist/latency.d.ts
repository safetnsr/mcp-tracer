export declare class LatencyTracker {
    private pending;
    track(id: number | string | null | undefined, method: string): void;
    resolve(id: number | string | null | undefined): {
        latencyMs: number;
        method: string;
    } | null;
    getPending(): Map<string, {
        timestamp: number;
        method: string;
    }>;
}
