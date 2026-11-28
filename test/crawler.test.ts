import assert from "node:assert/strict";
import test from "node:test";

import { extractLinks, parseSitemap, sameOrigin } from "../lib/crawler";

test("parseSitemap collects loc values", () => {
  const xml = `<?xml version="1.0"?><urlset><url><loc>https://example.com/a</loc></url><url><loc>https://example.com/b</loc></url></urlset>`;
  assert.deepEqual(parseSitemap(xml), ["https://example.com/a", "https://example.com/b"]);
});

test("extractLinks collects anchor hrefs resolved against base", () => {
  const html = `<a href="/x">x</a><a href="https://example.com/y">y</a><a href="https://other.com/z">z</a>`;
  const links = extractLinks(html, "https://example.com/");
  assert.ok(links.includes("https://example.com/x"));
  assert.ok(links.includes("https://example.com/y"));
  assert.ok(links.includes("https://other.com/z"));
});

test("sameOrigin keeps only matching origins and dedupes", () => {
  const urls = [
    "https://example.com/a",
    "https://example.com/a",
    "https://other.com/b",
    "https://example.com/c",
  ];
  assert.deepEqual(sameOrigin(urls, "https://example.com"), [
    "https://example.com/a",
    "https://example.com/c",
  ]);
});