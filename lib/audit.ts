import { gradeWithModel } from "./ai";
import { buildJsonLd } from "./jsonld";
import { parsePage } from "./page-parser";
import { runRules } from "./rules";
import { readLlmsTxt, readRobots } from "./site-files";
import type { AuditResult, LlmsReport, RobotsReport } from "./types";

export type AuditOptions = {
  robots?: RobotsReport;
  llms?: LlmsReport;
  skipModel?: boolean;
};

export async function runAudit(
  rawUrl: string,
  target: string,
  options: AuditOptions = {},
): Promise<AuditResult> {
  const page = await parsePage(rawUrl);

  const robots = options.robots ?? (await readRobots(rawUrl));
  const llms = options.llms ?? (await readLlmsTxt(rawUrl));

  const { findings, score: technicalScore } = runRules({ page, robots, llms, target });

  let grade = null;
  let note = options.skipModel ? "Model pass skipped for this page." : "No target given.";
  if (!options.skipModel && target) {
    const result = await gradeWithModel(page, target);
    grade = result.grade;
    note = result.note;
  } else if (!options.skipModel && !target) {
    grade = null;
    note = "No target given.";
  }

  const modelScore = grade?.score ?? null;
  const score =
    modelScore === null ? technicalScore : Math.round(technicalScore * 0.8 + modelScore * 0.2);

  return {
    url: rawUrl,
    target,
    score,
    technicalScore,
    modelScore,
    band: score >= 75 ? "strong" : score >= 45 ? "partial" : "needs work",
    findings,
    page: {
      title: page.title,
      description: page.description,
      h1Count: page.h1Count,
      wordCount: page.wordCount,
      headings: page.headings,
      jsonLdTypes: page.jsonLdTypes,
      unreadable: page.unreadable,
    },
    robots,
    llms,
    ai: grade,
    aiNote: note,
    jsonLdDraft: buildJsonLd(page, target),
    generatedAt: new Date().toISOString(),
    cached: false,
  };
}