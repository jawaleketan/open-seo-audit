import assert from "node:assert/strict";
import test from "node:test";

import { parseHtml } from "../lib/page-parser";
import { runRules } from "../lib/rules";
import type { LlmsReport, RobotsReport } from "../lib/types";

const TARGET = "best crm for small businesses";

const OPEN_ROBOTS: RobotsReport = {
  found: true,
  url: "https://example.com/robots.txt",
  path: "/crm",
  blockedBots: [],
  allowedBots: ["gptbot", "perplexitybot"],
  summary: "robots.txt lets the AI crawlers in.",
};

const FOUND_LLMS: LlmsReport = {
  found: true,
  url: "https://example.com/llms.txt",
  bytes: 240,
  valid: true,
};

const ARTICLE =
  '<script type="application/ld+json">{"@context":"https://schema.org","@type":"Article","headline":"Best CRM for small businesses"}</script>';

const ANSWER =
  "It is the best choice for small businesses because it keeps setup short, shows numbers from every account, and costs less than the tools it replaces, which is what small teams ask about first.";

const QUESTION = "<h2>What is the best CRM for small businesses?</h2>";

/** Enough body copy to reach the depth thresholds. */
function filler(count: number): string {
  return Array.from(
    { length: count },
    (_, index) =>
      `<p>Section ${index} covers the best small businesses example with concrete numbers, a clear owner, and a step by step result that a reader can check.</p>`,
  ).join("");
}

function page(markup: string) {
  return parseHtml(
    [
      "<html><head>",
      "<title>Best CRM for small businesses</title>",
      '<meta name="description" content="A practical comparison of the best CRM for small businesses, with prices, setup steps, and the numbers that matter.">',
      "</head><body>",
      markup,
      "</body></html>",
    ].join(""),
    "https://example.com/crm",
  );
}

function audit(
  markup: string,
  robots: RobotsReport = OPEN_ROBOTS,
  llms: LlmsReport = FOUND_LLMS,
  target = TARGET,
) {
  return runRules({ page: page(markup), robots, llms, target });
}

test("a page that meets every check scores 100 with every finding passing", () => {
  const { findings, score } = audit(`<h1>Best CRM</h1>${ARTICLE}${QUESTION}<p>${ANSWER}</p>${filler(30)}`);

  assert.equal(score, 100);
  for (const finding of findings) {
    assert.equal(finding.status, "pass", `${finding.id} was ${finding.status}: ${finding.evidence}`);
  }
});

test("a missing schema block costs exactly its 25 points", () => {
  const full = audit(`<h1>Best CRM</h1>${ARTICLE}${QUESTION}<p>${ANSWER}</p>${filler(30)}`);
  const without = audit(`<h1>Best CRM</h1>${QUESTION}<p>${ANSWER}</p>${filler(30)}`);

  const schema = without.findings.find((finding) => finding.id === "schema");
  assert.ok(schema, "schema finding missing");
  assert.equal(schema.points, 0);
  assert.equal(schema.status, "fail");
  assert.equal(full.score - without.score, 25);
});

test("the score is the sum of the finding points on a readable page", () => {
  const { findings, score } = audit(`<h1>Best CRM</h1>${QUESTION}${filler(10)}`, {
    found: false,
    url: "https://example.com/robots.txt",
    path: "/crm",
    blockedBots: [],
    allowedBots: [],
    summary: "No robots.txt found.",
  }, { found: false, url: "https://example.com/llms.txt", bytes: 0, valid: false });

  const summed = findings.reduce((total, finding) => total + finding.points, 0);
  assert.equal(score, summed);
  assert.ok(score < 100, "this fixture was supposed to lose points");
});

test("a blocked crawler is its own failing finding", () => {
  const { findings, score } = audit(`<h1>Best CRM</h1>${ARTICLE}${QUESTION}<p>${ANSWER}</p>${filler(30)}`, {
    found: true,
    url: "https://example.com/robots.txt",
    path: "/crm",
    blockedBots: ["gptbot", "perplexitybot"],
    allowedBots: ["google-extended"],
    summary: "robots.txt blocks gptbot and perplexitybot from the whole site.",
  });

  const crawler = findings.find((finding) => finding.id === "crawler-access");
  assert.ok(crawler, "crawler finding missing");
  assert.equal(crawler.status, "fail");
  assert.equal(crawler.points, 0);
  assert.match(crawler.evidence, /gptbot/);
  assert.match(crawler.evidence, /perplexitybot/);
  assert.equal(score, 85);
});

test("an unanswered question heading earns nothing", () => {
  const answered = audit(`<h1>Best CRM</h1>${filler(30)}${QUESTION}<p>${ANSWER}</p>`);
  const bare = audit(`<h1>Best CRM</h1>${filler(30)}${QUESTION}`);

  const answeredFormat = answered.findings.find((finding) => finding.id === "answer-format");
  const bareFormat = bare.findings.find((finding) => finding.id === "answer-format");

  assert.ok(answeredFormat && bareFormat);
  assert.equal(answeredFormat.points, 20, "a well answered question should earn the full 20");
  assert.equal(bareFormat.points, 0, "an unanswered question must earn nothing");
  assert.equal(bareFormat.status, "warn");
  assert.match(bareFormat.evidence, /0 of 1 question headings/);
});

test("answers as short as real pages write them still count", () => {
  // 21 words, the shortest answer measured on live pages.
  const short = "It is the one small teams pick because setup takes an afternoon, the numbers are clear, and the price stays low.";
  const { findings } = audit(`<h1>Best CRM</h1>${filler(30)}${QUESTION}<p>${short}</p>`);

  const format = findings.find((finding) => finding.id === "answer-format");
  assert.ok(format, "answer-format finding missing");
  assert.equal(format.points, 20, `a short answer was scored as ${format.evidence}`);
  assert.equal(format.status, "pass");
});

test("a heading followed by a whole section is not a short answer", () => {
  const long = Array.from({ length: 20 }, () => "The team writes another long sentence about the process.").join(" ");
  const { findings } = audit(`<h1>Best CRM</h1>${filler(30)}${QUESTION}<p>${long}</p>`);

  const format = findings.find((finding) => finding.id === "answer-format");
  assert.ok(format, "answer-format finding missing");
  assert.equal(format.points, 0, `a long paragraph was scored as ${format.evidence}`);
  assert.equal(format.status, "warn");
});

test("a page that never mentions the target loses those points", () => {
  const { findings } = audit(
    `<h1>Quarterly revenue planning</h1><p>${ANSWER}</p>`,
    OPEN_ROBOTS,
    FOUND_LLMS,
    "email deliverability audit",
  );

  const target = findings.find((finding) => finding.id === "target-answer");
  assert.ok(target, "target finding missing");
  assert.equal(target.points, 0);
  assert.equal(target.status, "fail");
  assert.match(target.evidence, /Missing:/);
});

test("an llms.txt that is only a stub earns nothing", () => {
  const { findings } = audit(
    `<h1>Best CRM</h1>${ARTICLE}${QUESTION}<p>${ANSWER}</p>${filler(30)}`,
    OPEN_ROBOTS,
    { found: true, url: "https://example.com/llms.txt", bytes: 12, valid: false },
  );

  const llms = findings.find((finding) => finding.id === "llms-txt");
  assert.ok(llms, "llms finding missing");
  assert.equal(llms.points, 0);
  assert.equal(llms.status, "warn");
  assert.match(llms.evidence, /no heading, summary, or links/);
});

test("a page made mostly of script is reported as unreadable", () => {
  const shell = `<div id="root"></div><script>${"var x = 1;".repeat(300)}</script>`;
  const parsed = page(shell);
  const { findings, score } = audit(shell);

  assert.equal(parsed.unreadable, true, "a script shell was read as a normal page");

  for (const id of ["answer-format", "target-answer", "depth"]) {
    const finding = findings.find((entry) => entry.id === id);
    assert.ok(finding, `${id} finding missing`);
    assert.equal(finding.status, "warn", `${id} blamed the page for a fetch it could not make`);
    assert.equal(finding.points, 0);
    assert.match(finding.evidence, /mostly script/);
  }

  // Only the 60 points that do not need page text are in play.
  assert.equal(score, Math.round((100 * 32) / 60));
});
