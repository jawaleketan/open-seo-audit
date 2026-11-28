import assert from "node:assert/strict";
import test from "node:test";

import { looksLikeLlmsTxt, robotsAllows } from "../lib/site-files";

test("a site wide disallow blocks every bot", () => {
  const raw = "User-agent: *\nDisallow: /\n";

  for (const bot of ["gptbot", "perplexitybot", "claudebot"]) {
    assert.equal(robotsAllows(raw, bot, "/pricing"), false, `${bot} was let through`);
  }
});

test("a path rule blocks only that path", () => {
  const raw = "User-agent: *\nDisallow: /private\n";

  assert.equal(robotsAllows(raw, "gptbot", "/private/page"), false);
  assert.equal(robotsAllows(raw, "gptbot", "/pricing"), true);
});

test("a longer allow rule overrides the disallow", () => {
  const raw = "User-agent: *\nDisallow: /private\nAllow: /private/public\n";

  assert.equal(robotsAllows(raw, "gptbot", "/private/public/page"), true);
  assert.equal(robotsAllows(raw, "gptbot", "/private/secret"), false);
});

test("a named group overrides the wildcard group", () => {
  const raw = "User-agent: *\nDisallow: /\n\nUser-agent: GPTBot\nAllow: /\n";

  assert.equal(robotsAllows(raw, "gptbot", "/pricing"), true);
  assert.equal(robotsAllows(raw, "claudebot", "/pricing"), false);
});

test("a wildcard and end anchor match like crawlers expect", () => {
  const raw = "User-agent: *\nDisallow: /*.pdf$\n";

  assert.equal(robotsAllows(raw, "gptbot", "/guide.pdf"), false);
  assert.equal(robotsAllows(raw, "gptbot", "/guide.pdf.html"), true);
});

test("an empty disallow line allows everything", () => {
  assert.equal(robotsAllows("User-agent: *\nDisallow:\n", "gptbot", "/pricing"), true);
});

test("comments do not change the rules", () => {
  const raw = "# no bots\nUser-agent: * # everyone\nDisallow: / # the whole site\n";
  assert.equal(robotsAllows(raw, "gptbot", "/"), false);
});

test("an llms.txt needs a heading, a link, or a URL line", () => {
  assert.equal(
    looksLikeLlmsTxt("# Acme\n\n> CRM for small teams.\n\n- [Pricing](https://acme.com/pricing)"),
    true,
  );
  assert.equal(looksLikeLlmsTxt("# Acme\n\n> CRM for small teams."), true);
  assert.equal(looksLikeLlmsTxt("- https://acme.com/pricing"), true);
  assert.equal(looksLikeLlmsTxt("<html><body>Not found</body></html>"), false);
  assert.equal(looksLikeLlmsTxt("stub"), false);
  assert.equal(looksLikeLlmsTxt(""), false);
});
