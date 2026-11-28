/**
 * Parsing and matching for robots.txt. Kept free of fetching so the fetch
 * guard and the report share one implementation without importing each other.
 */

/**
 * Our product token. robots.txt groups name products, not full user agent
 * strings, so a group that says AIVisibilityAuditor matches our requests.
 */
export const AUDIT_BOT = "aivisibilityauditor";

type RobotsRule = { allow: boolean; path: string };
type RobotsGroup = { agents: string[]; rules: RobotsRule[] };

/**
 * Says whether a bot may fetch one path. Crawler rules are prefix matches, with
 * `*` as a wildcard and `$` as an end anchor, and the longest matching rule
 * wins, so a single `Disallow: /private` does not hide the whole site.
 */
export function robotsAllows(raw: string, bot: string, path: string): boolean {
  const groups = parseRobotsGroups(raw);
  const name = botToken(bot);
  const named = groups.filter((group) => group.agents.includes(name));
  const applicable = named.length
    ? named
    : groups.filter((group) => group.agents.includes("*"));

  let best: RobotsRule | null = null;
  for (const group of applicable) {
    for (const rule of group.rules) {
      if (!pathMatches(rule.path, path)) continue;
      if (
        !best ||
        rule.path.length > best.path.length ||
        (rule.path.length === best.path.length && rule.allow)
      ) {
        best = rule;
      }
    }
  }

  return !best || best.allow;
}

/** True when our own audit fetch may read this path. No file at all means yes. */
export function ourBotAllows(raw: string | null, path: string): boolean {
  if (raw === null) return true;
  return robotsAllows(raw, AUDIT_BOT, path);
}

/** Group names carry no version, so `Bot/1.2` and `Bot` are the same token. */
function botToken(value: string): string {
  return value.split("/")[0].trim().toLowerCase();
}

export function parseRobotsGroups(raw: string): RobotsGroup[] {
  const groups: RobotsGroup[] = [];
  let current: RobotsGroup | null = null;
  let lastWasAgent = false;

  for (const rawLine of raw.split(/\r?\n/)) {
    const line = rawLine.replace(/#.*$/, "").trim();
    if (!line) continue;

    const index = line.indexOf(":");
    if (index < 0) continue;

    const key = line.slice(0, index).trim().toLowerCase();
    const value = line.slice(index + 1).trim();

    if (key === "user-agent") {
      if (!current || !lastWasAgent) {
        current = { agents: [], rules: [] };
        groups.push(current);
      }
      current.agents.push(botToken(value));
      lastWasAgent = true;
      continue;
    }

    lastWasAgent = false;
    if (!current) continue;
    if (key !== "allow" && key !== "disallow") continue;
    // An empty Disallow line means "allow everything", not "block everything".
    if (value === "") continue;
    current.rules.push({ allow: key === "allow", path: value });
  }

  return groups;
}

function pathMatches(pattern: string, path: string): boolean {
  const anchored = pattern.endsWith("$");
  const body = anchored ? pattern.slice(0, -1) : pattern;
  const source = body
    .split("*")
    .map((part) => part.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))
    .join(".*");
  return new RegExp(`^${source}${anchored ? "$" : ""}`).test(path);
}
