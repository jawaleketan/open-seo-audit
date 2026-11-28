import { runAudit } from "./audit";
import { discoverPages } from "./crawler";
import { RobotsDisallowedError } from "./safe-fetch";
import { readLlmsTxt, readRobots } from "./site-files";
import type { SiteAuditResult } from "./types";

export async function runSiteAudit(rawUrl: string, target: string): Promise<SiteAuditResult> {
  const pages = await discoverPages(rawUrl);

  const robots = await readRobots(rawUrl);
  const llms = await readLlmsTxt(rawUrl);

  const results = [];
  const skipped: { url: string; reason: string }[] = [];
  let refusal: RobotsDisallowedError | null = null;

  for (let index = 0; index < pages.length; index += 1) {
    const pageUrl = pages[index];
    try {
      results.push(
        await runAudit(pageUrl, target, {
          robots,
          llms,
          skipModel: index !== 0,
        }),
      );
    } catch (error) {
      // A rule against one page is not a reason to lose the whole run, but a
      // site that refuses every page has nothing to score.
      if (!(error instanceof RobotsDisallowedError)) throw error;
      skipped.push({ url: error.url, reason: error.message });
      refusal ??= error;
    }
  }

  if (results.length === 0) {
    throw refusal ?? new Error("No page on that site could be audited.");
  }

  const technicalScores = results.map((result) => result.technicalScore);
  const scores = results.map((result) => result.score);
  const average = (values: number[]) =>
    values.length ? Math.round(values.reduce((sum, value) => sum + value, 0) / values.length) : 0;

  const technicalScore = average(technicalScores);
  const score = average(scores);
  const modelScore = results[0]?.modelScore ?? null;

  return {
    url: rawUrl,
    target,
    score,
    technicalScore,
    modelScore,
    band: score >= 75 ? "strong" : score >= 45 ? "partial" : "needs work",
    pages: results.map((result) => ({
      url: result.url,
      score: result.score,
      technicalScore: result.technicalScore,
      modelScore: result.modelScore,
      wordCount: result.page.wordCount,
      unreadable: result.page.unreadable,
    })),
    skipped,
    robots,
    llms,
    generatedAt: new Date().toISOString(),
    cached: false,
  };
}
