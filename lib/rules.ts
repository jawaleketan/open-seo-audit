import { ANSWER_MIN_WORDS } from "./page-parser";
import type { Finding, LlmsReport, ParsedPage, RobotsReport } from "./types";

const SCHEMA_TYPES = ["FAQPage", "Article", "Product", "Organization"];

/**
 * Answers measured on live pages ran 21 to 56 words, while blocks that were
 * whole sections ran 70 to 152. 60 sits between the two. The low end needs no
 * check of its own: the parser only records an answer of ANSWER_MIN_WORDS or
 * more, so any answer it finds is already above the floor.
 */
const ANSWER_MAX_WORDS = 60;

/** Checks that read page text, and cannot score a page the server sent as script. */
const CONTENT_CHECKS = new Set(["answer-format", "target-answer", "depth"]);
const CONTENT_POINTS = 20 + 10 + 10;

export type RuleInput = {
  page: ParsedPage;
  robots: RobotsReport;
  llms: LlmsReport;
  target: string;
};

/** Runs every deterministic check. The score is the sum of earned points. */
export function runRules({ page, robots, llms, target }: RuleInput): {
  findings: Finding[];
  score: number;
} {
  const raw: Finding[] = [
    schemaFinding(page),
    crawlerFinding(robots),
    llmsFinding(llms),
    answerFormatFinding(page),
    metadataFinding(page),
    targetFinding(page, target),
    depthFinding(page),
  ];

  const findings = page.unreadable
    ? raw.map((finding) => (CONTENT_CHECKS.has(finding.id) ? unreadableFinding(finding) : finding))
    : raw;

  const available = page.unreadable ? 100 - CONTENT_POINTS : 100;
  const earned = findings.reduce((sum, finding) => sum + finding.points, 0);
  const score = Math.round((earned / available) * 100);

  return { findings, score: Math.max(0, Math.min(100, score)) };
}

function schemaFinding(page: ParsedPage): Finding {
  const present = page.jsonLdTypes.filter((type) => SCHEMA_TYPES.includes(type));
  const other = page.jsonLdTypes.filter((type) => type !== "invalid JSON-LD");

  if (present.length) {
    return {
      id: "schema",
      title: "Structured data with a usable type",
      status: "pass",
      points: 25,
      maxPoints: 25,
      evidence: `Found ${present.join(", ")} on the page.`,
      fix: "Keep the schema accurate when the page changes. Add FAQPage if the page answers questions.",
    };
  }

  if (page.jsonLdTypes.includes("invalid JSON-LD")) {
    return {
      id: "schema",
      title: "Structured data with a usable type",
      status: "fail",
      points: 0,
      maxPoints: 25,
      evidence: "A JSON-LD block exists but does not parse, so no engine can read it.",
      fix: "Fix the broken JSON-LD first. Paste the generated block below to replace it.",
    };
  }

  return {
    id: "schema",
    title: "Structured data with a usable type",
    status: "fail",
    points: 0,
    maxPoints: 25,
    evidence: other.length
      ? `Found ${other.join(", ")}, but no FAQPage, Article, Product, or Organization.`
      : "No JSON-LD found on the page.",
    fix: "Add the generated JSON-LD below so engines can classify the page.",
  };
}

function crawlerFinding(robots: RobotsReport): Finding {
  const blocked = robots.blockedBots;

  if (!robots.found) {
    return {
      id: "crawler-access",
      title: "AI crawlers are allowed in",
      status: "pass",
      points: 15,
      maxPoints: 15,
      evidence: robots.summary,
      fix: "No action. Adding a robots.txt later is fine as long as these bots stay allowed.",
    };
  }

  if (blocked.length === 0) {
    return {
      id: "crawler-access",
      title: "AI crawlers are allowed in",
      status: "pass",
      points: 15,
      maxPoints: 15,
      evidence: robots.summary,
      fix: "No action needed.",
    };
  }

  const severe = blocked.length >= 2;
  return {
    id: "crawler-access",
    title: "AI crawlers are allowed in",
    status: severe ? "fail" : "warn",
    points: severe ? 0 : 8,
    maxPoints: 15,
    evidence: `Blocked by robots.txt: ${blocked.join(", ")} on ${robots.path}.`,
    fix: `Remove the rule that keeps ${blocked.join(", ")} out, or add an Allow rule for this path.`,
  };
}

function llmsFinding(llms: LlmsReport): Finding {
  if (llms.found && llms.valid) {
    return {
      id: "llms-txt",
      title: "llms.txt at the site root",
      status: "pass",
      points: 10,
      maxPoints: 10,
      evidence: `Found ${llms.url} (${llms.bytes} bytes).`,
      fix: "Keep the summary current and link the pages you want quoted.",
    };
  }

  if (llms.found) {
    return {
      id: "llms-txt",
      title: "llms.txt at the site root",
      status: "warn",
      points: 0,
      maxPoints: 10,
      evidence: `Found ${llms.url} (${llms.bytes} bytes), but it has no heading, summary, or links, so engines cannot use it.`,
      fix: "Rewrite llms.txt with an H1 title, a one line summary, and markdown links to the pages you want quoted.",
    };
  }

  return {
    id: "llms-txt",
    title: "llms.txt at the site root",
    status: "warn",
    points: 0,
    maxPoints: 10,
    evidence: `No file at ${llms.url}.`,
    fix: "Publish a plain text llms.txt at the root: a short site summary, then markdown links to your key pages.",
  };
}

function answerFormatFinding(page: ParsedPage): Finding {
  const questions = page.headings.filter((heading) => heading.isQuestion);
  const wellFormed = questions.filter(
    (heading) => heading.answerWords > 0 && heading.answerWords <= ANSWER_MAX_WORDS,
  );

  if (questions.length === 0) {
    return {
      id: "answer-format",
      title: "Question headings with a short answer",
      status: "fail",
      points: 0,
      maxPoints: 20,
      evidence: "No heading is phrased as a question.",
      fix: "Turn your main sections into the questions buyers ask, and answer each in 20 to 60 words right below the heading.",
    };
  }

  const ratio = wellFormed.length / questions.length;
  const points = Math.round(20 * ratio);

  return {
    id: "answer-format",
    title: "Question headings with a short answer",
    status: ratio >= 0.6 ? "pass" : "warn",
    points,
    maxPoints: 20,
    evidence: `${wellFormed.length} of ${questions.length} question headings answered in ${ANSWER_MIN_WORDS} to ${ANSWER_MAX_WORDS} words.`,
    fix: "Aim for a 20 to 60 word answer directly under each question heading, no preamble.",
  };
}

function metadataFinding(page: ParsedPage): Finding {
  const hasTitle = page.title.length >= 15;
  const hasDescription = page.description.length >= 50;
  const singleH1 = page.h1Count === 1;

  const earned = [hasTitle, hasDescription, singleH1].filter(Boolean).length;
  const missing = [
    !hasTitle && "a descriptive title",
    !hasDescription && "a meta description of 50 characters or more",
    !singleH1 && (page.h1Count === 0 ? "an H1" : "exactly one H1"),
  ].filter(Boolean) as string[];

  return {
    id: "metadata",
    title: "Title, description, and one H1",
    status: missing.length === 0 ? "pass" : missing.length === 1 ? "warn" : "fail",
    points: Math.round((10 / 3) * earned),
    maxPoints: 10,
    evidence: missing.length ? `Missing ${missing.join(", ")}.` : "All three are present.",
    fix: missing.length ? `Add ${missing.join(", ")}.` : "No action needed.",
  };
}

/** Does the top of the page name the thing the reader came for? */
function targetFinding(page: ParsedPage, target: string): Finding {
  const words = tokenize(target);
  const opening = page.text.slice(0, 1500).toLowerCase();
  const covered = words.filter((word) => opening.includes(word));
  const missing = words.filter((word) => !opening.includes(word));
  const coverage = words.length ? covered.length / words.length : 0;

  const points = coverage >= 0.8 ? 10 : coverage >= 0.5 ? 6 : coverage >= 0.3 ? 3 : 0;

  return {
    id: "target-answer",
    title: "The page names the target near the top",
    status: coverage >= 0.5 ? "pass" : coverage >= 0.3 ? "warn" : "fail",
    points,
    maxPoints: 10,
    evidence: words.length
      ? `${covered.length} of ${words.length} target words appear in the first 250 words.${
          missing.length ? ` Missing: ${missing.join(", ")}.` : ""
        }`
      : "The target has no words to look for.",
    fix: "Name the target question in the opening paragraph and answer it there, before the background.",
  };
}

function depthFinding(page: ParsedPage): Finding {
  let points = 0;
  if (page.wordCount >= 300) points += 6;
  if (page.wordCount >= 700) points += 4;

  return {
    id: "depth",
    title: "Enough readable content to quote",
    status: points >= 10 ? "pass" : points >= 6 ? "warn" : "fail",
    points,
    maxPoints: 10,
    evidence: `${page.wordCount} words of readable copy.`,
    fix: "Add the detail an AI answer would need to quote this page: definitions, numbers, and steps.",
  };
}

function unreadableFinding(finding: Finding): Finding {
  return {
    ...finding,
    status: "warn",
    points: 0,
    evidence: "The server sent a page that is mostly script, so there was no text to check.",
    fix: "Audit a server rendered URL, or check the page in a browser and fix what the crawler cannot see.",
  };
}

function tokenize(text: string): string[] {
  return [...new Set(
    text
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, " ")
      .split(/\s+/)
      .filter((word) => word.length > 3),
  )];
}
