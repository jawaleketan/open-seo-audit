import assert from "node:assert/strict";
import test from "node:test";

import { parseHtml } from "../lib/page-parser";

const HTML = `<!doctype html>
<html><head><title>Pricing for the Acme plan</title>
<meta name="description" content="A clear price list for every Acme plan, with limits and what each one includes.">
<script type="application/ld+json">{"@context":"https://schema.org","@type":"Organization","name":"Acme Corporation","description":"We build customer relationship software for small businesses."}</script>
</head><body>
<nav><a href="/">Home</a><a href="/pricing">Pricing</a></nav>
<h1>Pricing</h1>
<h2>What does the plan cost?</h2>
<div class="answer"><p>The plan is forty dollars a month and includes every feature we offer, support in your timezone, and no setup fee at all.</p></div>
<h2>Is there a free trial?</h2>
<p>Yes, every plan starts with a fourteen day trial and no card is needed, so you can test the product before you pay us anything.</p>
<footer>Copyright Acme Corporation.</footer>
</body></html>`;

test("structured data is not counted as page copy", () => {
  const page = parseHtml(HTML, "https://example.com/pricing");

  assert.deepEqual(page.jsonLdTypes, ["Organization"]);
  assert.ok(!page.text.includes("schema.org"), "schema JSON leaked into body text");
  assert.ok(!page.text.includes("Acme Corporation"), "schema name leaked into body text");
  assert.ok(!page.text.includes("We build customer relationship software"), "schema copy leaked");
});

test("page text keeps words apart and drops navigation", () => {
  const page = parseHtml(HTML, "https://example.com/pricing");

  assert.ok(!page.text.includes("Home"), "navigation leaked into body text");
  assert.ok(!page.text.includes("Copyright"), "footer leaked into body text");
  assert.match(page.text, /Pricing What does the plan cost\?/, "blocks ran together");
  assert.ok(page.wordCount >= 50 && page.wordCount <= 75, `unexpected word count ${page.wordCount}`);
});

test("an answer wrapped in an element still counts", () => {
  const page = parseHtml(HTML, "https://example.com/pricing");
  const cost = page.headings.find((heading) => heading.text.startsWith("What does"));

  assert.ok(cost, "question heading missing");
  assert.equal(cost.isQuestion, true);
  assert.ok(cost.answerWords >= 15, `wrapped answer lost, got ${cost.answerWords} words`);
});

test("an answer in a following paragraph still counts", () => {
  const page = parseHtml(HTML, "https://example.com/pricing");
  const trial = page.headings.find((heading) => heading.text.startsWith("Is there"));

  assert.ok(trial, "question heading missing");
  assert.ok(trial.answerWords >= 15, `sibling answer lost, got ${trial.answerWords} words`);
});

test("headings in navigation and footers are not page structure", () => {
  const page = parseHtml(
    "<html><body><nav><h2>What can we help with?</h2></nav><h1>CRM guide</h1><footer><h2>Who are we?</h2></footer></body></html>",
    "https://example.com/guide",
  );

  assert.deepEqual(page.headings.map((heading) => heading.text), ["CRM guide"]);
  assert.equal(page.h1Count, 1);
});

test("a routine heading is not read as a question", () => {
  const page = parseHtml(
    "<html><body><h1>Guide</h1><h2>How it works</h2><h2>How to choose a CRM</h2><h2>What is a CRM?</h2><h2>Why teams switch</h2></body></html>",
    "https://example.com/guide",
  );

  const byText = (text: string) => page.headings.find((heading) => heading.text === text);
  assert.equal(byText("How it works")?.isQuestion, false);
  assert.equal(byText("How to choose a CRM")?.isQuestion, false);
  assert.equal(byText("What is a CRM?")?.isQuestion, true);
});

test("a byline is not taken as the answer", () => {
  const page = parseHtml(
    [
      "<html><body><h1>Guide</h1><h2>What is a CRM?</h2>",
      "<p>By Jane Doe, senior writer at Acme and editor of this long running column about sales tools and customer data.</p>",
      "<p>A CRM keeps every customer record, every call, and every deal in one place, so a small team can see what happened and what comes next.</p>",
      "</body></html>",
    ].join(""),
    "https://example.com/guide",
  );

  const what = page.headings.find((heading) => heading.text.startsWith("What is"));
  assert.ok(what?.answerText.startsWith("A CRM"), `answer was ${what?.answerText}`);
});
