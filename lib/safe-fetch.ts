import { ourBotAllows } from "./robots";
import { toFetchableUrl } from "./url";

const MAX_REDIRECTS = 3;
const ROBOTS_TTL_MS = 10 * 60_000;
const ROBOTS_CACHE_MAX = 50;
const USER_AGENT = "AIVisibilityAuditor/0.1 (+audit bot)";

export type SafeFetchInit = RequestInit & {
  /**
   * Set false only for the robots.txt request itself. Every other request obeys
   * the site's rules for our bot.
   */
  checkRobots?: boolean;
};

/** A page the site's own robots.txt told us not to read. */
export class RobotsDisallowedError extends Error {
  readonly url: string;
  readonly robotsUrl: string;
  readonly path: string;

  constructor(message: string, url: string, robotsUrl: string, path: string) {
    super(message);
    this.name = "RobotsDisallowedError";
    this.url = url;
    this.robotsUrl = robotsUrl;
    this.path = path;
  }
}

type RobotsEntry = { at: number; raw: string | null };
const robotsCache = new Map<string, RobotsEntry>();

/**
 * Fetches a user supplied URL one hop at a time. Every target is resolved and
 * checked by toFetchableUrl before the request goes out, and its path is
 * checked against the site's robots.txt for our bot, so a public page that
 * redirects to a private address or to a disallowed path is refused instead of
 * quietly read.
 *
 * Resolution and connection are separate steps, so a name that changes its
 * answer between them is still a residual DNS rebinding risk; refusing to
 * follow blindly is the part that matters here, and pinning the address would
 * break TLS.
 */
export async function safeFetch(url: string, init: SafeFetchInit = {}): Promise<Response> {
  const { checkRobots = true, ...options } = init;
  let current = url;

  for (let hop = 0; hop <= MAX_REDIRECTS; hop += 1) {
    const target = await toFetchableUrl(current);
    if (checkRobots) await assertRobotsAllowed(target);

    const response = await fetch(target.toString(), { ...options, redirect: "manual" });

    if (response.status < 300 || response.status >= 400) return response;

    const location = response.headers.get("location");
    if (!location) return response;
    current = new URL(location, target).toString();
  }

  throw new Error("That page redirected more than three times, so it cannot be audited.");
}

/**
 * Reads robots.txt for an origin and holds it for ten minutes, so a site audit
 * reads the file once and every page checks against the same rules. A missing
 * or unreachable file allows everything, which is what the crawler convention
 * says. Pass now only in tests.
 */
export async function robotsTextFor(
  origin: string,
  now = Date.now(),
): Promise<string | null> {
  const cached = robotsCache.get(origin);
  if (cached && now - cached.at <= ROBOTS_TTL_MS) return cached.raw;

  let raw: string | null = null;
  try {
    const response = await safeFetch(`${origin}/robots.txt`, {
      headers: { "user-agent": USER_AGENT },
      signal: AbortSignal.timeout(8_000),
      checkRobots: false,
    });
    if (response.ok) raw = (await response.text()).slice(0, 200_000);
  } catch {
    raw = null;
  }

  if (robotsCache.size >= ROBOTS_CACHE_MAX && !robotsCache.has(origin)) {
    const oldest = robotsCache.keys().next().value;
    if (oldest !== undefined) robotsCache.delete(oldest);
  }
  robotsCache.set(origin, { at: now, raw });
  return raw;
}

/**
 * The refusal message for a page our bot may not fetch, or null when it may.
 * One sentence, so it reads the same in an API error and in the site report.
 */
export function robotsRefusal(raw: string | null, url: URL): string | null {
  const path = url.pathname + url.search;
  if (ourBotAllows(raw, path)) return null;
  return `robots.txt at ${url.origin}/robots.txt disallows ${path} for our audit bot, so that page was not fetched.`;
}

async function assertRobotsAllowed(target: URL): Promise<void> {
  const raw = await robotsTextFor(target.origin);
  const refusal = robotsRefusal(raw, target);
  if (!refusal) return;

  throw new RobotsDisallowedError(
    refusal,
    target.toString(),
    `${target.origin}/robots.txt`,
    target.pathname + target.search,
  );
}
