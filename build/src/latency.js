"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.LatencyTracker = void 0;
class LatencyTracker {
    pending = new Map();
    track(id, method) {
        if (id === null || id === undefined)
            return;
        this.pending.set(String(id), { timestamp: Date.now(), method });
    }
    resolve(id) {
        if (id === null || id === undefined)
            return null;
        const key = String(id);
        const entry = this.pending.get(key);
        if (!entry)
            return null;
        this.pending.delete(key);
        return {
            latencyMs: Date.now() - entry.timestamp,
            method: entry.method,
        };
    }
    getPending() {
        return this.pending;
    }
}
exports.LatencyTracker = LatencyTracker;
