export class LatencyTracker {
  private pending: Map<string, { timestamp: number; method: string }> = new Map();

  track(id: number | string | null | undefined, method: string): void {
    if (id === null || id === undefined) return;
    this.pending.set(String(id), { timestamp: Date.now(), method });
  }

  resolve(id: number | string | null | undefined): { latencyMs: number; method: string } | null {
    if (id === null || id === undefined) return null;
    const key = String(id);
    const entry = this.pending.get(key);
    if (!entry) return null;
    this.pending.delete(key);
    return {
      latencyMs: Date.now() - entry.timestamp,
      method: entry.method,
    };
  }

  getPending(): Map<string, { timestamp: number; method: string }> {
    return this.pending;
  }
}
