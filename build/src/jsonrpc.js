"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.parseJsonRpc = parseJsonRpc;
function parseJsonRpc(line) {
    let raw;
    try {
        raw = JSON.parse(line.trim());
    }
    catch {
        return null;
    }
    if (typeof raw !== 'object' || raw === null) {
        return null;
    }
    const obj = raw;
    // Must be a JSON-RPC message
    if (obj['jsonrpc'] === undefined && obj['method'] === undefined && obj['result'] === undefined && obj['error'] === undefined) {
        return null;
    }
    const id = obj['id'];
    // Request: has method + id
    if (typeof obj['method'] === 'string' && id !== undefined && id !== null) {
        return {
            type: 'request',
            id,
            method: obj['method'],
            params: obj['params'],
            raw,
        };
    }
    // Notification: has method but no id (or id is null/undefined)
    if (typeof obj['method'] === 'string') {
        return {
            type: 'notification',
            id: id ?? null,
            method: obj['method'],
            params: obj['params'],
            raw,
        };
    }
    // Error response
    if ('error' in obj) {
        return {
            type: 'error_response',
            id,
            error: obj['error'],
            raw,
        };
    }
    // Success response: has result (even if null)
    if ('result' in obj) {
        return {
            type: 'response',
            id,
            result: obj['result'],
            raw,
        };
    }
    return {
        type: 'unknown',
        raw,
    };
}
