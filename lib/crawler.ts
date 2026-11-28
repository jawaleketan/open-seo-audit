import { safeFetch } from "./safe-fetch";
import { originOf } from "./url";

const DEFAULT_CAP = 8;
const MAX_CAP = 20;

/** Pulls every <loc> value out of a sitemap document. */
export function parseSitemap(xml: string): string[] {
  const urls: string[] = [];
  const regex = /<loc>\s*([^<]+?)\s*<\/loc>/gi;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(xml)) !== null) {
    const value = match[1].trim();
    if (value) urls.push(value);
  }
  return urls;
}

/** Collects href values from anchor tags in an HTML document. */
export function extractLinks(html: string, base: string): string[] {
  const urls: string[] = [];
  const regex = /<a[^>]*\shref\s*=\s*["']([^"']+)["']/gi;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(html)) !== null) {
    try {
      urls.push(new URL(match[1], base).toString());
    } catch {
      // ignore malformed hrefs
    }
  }
  return urls;
}

/** Keeps only URLs that share the origin of the audited site. */
export function sameOrigin(urls: string[], origin: string): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const raw of urls) {
    try {
      const parsed = new URL(raw);
      if (parsed.origin !== origin) continue;
      const normalized = parsed.toString();
      if (seen.has(normalized)) continue;
      seen.add(normalized);
      out.push(normalized);
    } catch {
      // ignore
    }
  }
  return out;
}

/** Discovers up to `cap` same origin pages for a site. */
export async function discoverPages(siteUrl: string, cap = DEFAULT_CAP): Promise<string[]> {
  const limit = Math.max(1, Math.min(MAX_CAP, cap));
  const origin = originOf(siteUrl);
  const normalizedStart = new URL(siteUrl).toString();

  // Try the sitemap first.
  let candidates: string[] = [];
  try {
    const response = await safeFetch(`${origin}/sitemap.xml`, {
      headers: { "user-agent": "AIVisibilityAuditor/0.1 (+audit bot)" },
      signal: AbortSignal.timeout(8_000),
    });
    if (response.ok) {
      const xml = await response.text();
      candidates = parseSitemap(xml);
    }
  } catch {
    candidates = [];
  }

  // Fall back to crawling links from the homepage.
  if (candidates.length === 0) {
    try {
      const response = await safeFetch(normalizedStart, {
        headers: { "user-agent": "AIVisibilityAuditor/0.1 (+audit bot)", accept: "text/html" },
        signal: AbortSignal.timeout(8_000),
      });
      if (response.ok) {
        const html = await response.text();
        candidates = extractLinks(html, normalizedStart);
      }
    } catch {
      candidates = [];
    }
  }

  const filtered = sameOrigin(candidates, origin);

  // Make sure the starting page is first.
  const ordered: string[] = [];
  const seen = new Set<string>();
  if (!seen.has(normalizedStart)) {
    ordered.push(normalizedStart);
    seen.add(normalizedStart);
  }
  for (const url of filtered) {
    if (seen.has(url)) continue;
    if (ordered.length >= limit) break;
    ordered.push(url);
    seen.add(url);
    if (ordered.length >= limit) break;
  }

  return ordered.slice(0, limit);
}