import { robotsAllows } from "./robots";
import { robotsTextFor, safeFetch } from "./safe-fetch";
import { originOf } from "./url";
import type { LlmsReport, RobotsReport } from "./types";

export { robotsAllows };

const AI_BOTS = ["gptbot", "perplexitybot", "google-extended", "claudebot", "oai-searchbot"];
const MIN_LLMS_CHARS = 20;

async function fetchText(url: string, limit = 200_000): Promise<string | null> {
  try {
    const response = await safeFetch(url, {
      headers: { "user-agent": "AIVisibilityAuditor/0.1 (+audit bot)" },
      signal: AbortSignal.timeout(8_000),
    });
    if (!response.ok) return null;
    return (await response.text()).slice(0, limit);
  } catch {
    return null;
  }
}

/** Reads robots.txt and reports which AI crawlers it blocks for this page. */
export async function readRobots(url: string): Promise<RobotsReport> {
  const robotsUrl = new URL("/robots.txt", originOf(url)).toString();
  const parsed = new URL(url);
  const path = parsed.pathname + parsed.search;
  const raw = await robotsTextFor(originOf(url));

  if (raw === null) {
    return {
      found: false,
      url: robotsUrl,
      path,
      blockedBots: [],
      allowedBots: AI_BOTS,
      summary: "No robots.txt found, so every AI crawler is allowed by default.",
    };
  }

  const blocked = AI_BOTS.filter((bot) => !robotsAllows(raw, bot, path));
  const allowed = AI_BOTS.filter((bot) => !blocked.includes(bot));
  const siteWide = blocked.filter((bot) => !robotsAllows(raw, bot, "/"));

  const summary =
    blocked.length === 0
      ? "robots.txt lets the AI crawlers in."
      : siteWide.length === blocked.length
        ? `robots.txt blocks ${blocked.join(", ")} from the whole site.`
        : `robots.txt blocks ${blocked.join(", ")} from ${path}.`;

  return { found: true, url: robotsUrl, path, blockedBots: blocked, allowedBots: allowed, summary };
}

/** An llms.txt is only useful when it carries a title, summary, or links. */
export function looksLikeLlmsTxt(raw: string): boolean {
  const text = raw.trim();
  if (text.length < MIN_LLMS_CHARS) return false;
  if (/^#\s+\S/m.test(text)) return true;
  if (/\[[^\]]+\]\(https?:\/\/[^)]+\)/.test(text)) return true;
  if (/^-\s+https?:\/\/\S+/m.test(text)) return true;
  return false;
}

/** Checks for an llms.txt file at the site root and reads what it contains. */
export async function readLlmsTxt(url: string): Promise<LlmsReport> {
  const llmsUrl = new URL("/llms.txt", originOf(url)).toString();
  const raw = await fetchText(llmsUrl, 500_000);
  return {
    found: raw !== null,
    url: llmsUrl,
    bytes: raw?.length ?? 0,
    valid: raw !== null && looksLikeLlmsTxt(raw),
  };
}
