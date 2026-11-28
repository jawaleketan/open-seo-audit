import assert from "node:assert/strict";
import test from "node:test";

import { robotsAllows, ourBotAllows } from "../lib/robots";
import { robotsRefusal } from "../lib/safe-fetch";

const ROBOTS = [
  "User-agent: *",
  "Disallow: /private",
  "Allow: /private/public-note",
  "Disallow: /*.pdf$",
].join("\n");

test("the fetch guard refuses a path the site disallows", () => {
  const message = robotsRefusal(ROBOTS, new URL("https://example.com/private/report"));

  assert.ok(message, "a disallowed path was not refused, so the guard is not wired in");
  assert.match(message, /robots\.txt/);
  assert.match(message, /\/private\/report/);
  assert.match(message, /not fetched/);
});

test("the fetch guard refuses a disallowed file pattern", () => {
  assert.ok(robotsRefusal(ROBOTS, new URL("https://example.com/guide.pdf")));
  assert.equal(robotsRefusal(ROBOTS, new URL("https://example.com/guide.pdf.html")), null);
});

test("the fetch guard passes a path the site allows", () => {
  assert.equal(robotsRefusal(ROBOTS, new URL("https://example.com/guide")), null);
  assert.equal(robotsRefusal(ROBOTS, new URL("https://example.com/")), null);
});

test("a longer allow rule reopens a path inside a disallowed one", () => {
  assert.equal(robotsRefusal(ROBOTS, new URL("https://example.com/private/public-note")), null);
});

test("the guard follows rules written for our own bot", () => {
  const raw = "User-agent: AIVisibilityAuditor\nDisallow: /blog\n\nUser-agent: *\nAllow: /\n";

  assert.ok(
    robotsRefusal(raw, new URL("https://example.com/blog/post")),
    "a rule naming our bot was ignored",
  );
  assert.equal(robotsRefusal(raw, new URL("https://example.com/pricing")), null);
});

test("a missing robots file allows the fetch", () => {
  assert.equal(robotsRefusal(null, new URL("https://example.com/anything")), null);
  assert.equal(ourBotAllows(null, "/anything"), true);
});

test("the audit bot token is matched without its version", () => {
  assert.equal(robotsAllows("User-agent: *\nDisallow: /\n", "AIVisibilityAuditor/0.1", "/"), false);
});
