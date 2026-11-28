import type { AuditResult, SiteAuditResult } from "./types";

type CachedResult = AuditResult | SiteAuditResult;

/**
 * Results are held in process memory for a few minutes. An audit costs a model
 * call and 25 to 40 seconds, so a repeat of the same page and target should not
 * pay for either again. One Node process runs the app, so a Map is enough.
 */
const TTL_MS = 10 * 60_000;
const MAX_ENTRIES = 200;

type Entry = { at: number; result: CachedResult };

const cache = new Map<string, Entry>();

export function auditCacheKey(url: string, target: string): string {
  return `${url}|${target.trim().toLowerCase()}`;
}

export function readCachedAudit(key: string, now = Date.now()): CachedResult | null {
  const entry = cache.get(key);
  if (!entry) return null;
  if (now - entry.at > TTL_MS) {
    cache.delete(key);
    return null;
  }
  return entry.result;
}

export function writeCachedAudit(key: string, result: CachedResult, now = Date.now()): void {
  if (cache.size >= MAX_ENTRIES) {
    const oldest = cache.keys().next().value;
    if (oldest !== undefined) cache.delete(oldest);
  }
  cache.set(key, { at: now, result });
}
