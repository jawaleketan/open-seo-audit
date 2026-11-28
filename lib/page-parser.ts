import * as cheerio from "cheerio";
import { safeFetch } from "./safe-fetch";
import type { HeadingInfo, ParsedPage } from "./types";

// Every script is stripped, including JSON-LD, which is read before this runs.
const BLOCK_SELECTOR = "script, style, noscript, nav, footer, header, aside, svg, form, iframe";
const TEXT_BREAKS = "p, div, li, br, h1, h2, h3, h4, h5, h6, td, th, section, article, blockquote, pre";
const HEADING_SELECTOR = "h1, h2, h3";
const ANSWER_BLOCKS = "p, li, blockquote";
// Blocks inside these zones never carry the answer to a heading.
const SKIP_INSIDE = "nav, footer, header, aside, form";
// Headings in these zones are site chrome, not page structure. Header is left
// out on purpose: many templates put the real H1 inside an article header.
const SKIP_HEADINGS_INSIDE = "nav, footer, aside, form";
// The answer is the first block long enough to be a sentence or two. Meta
// lines, share prompts and table of contents fragments come first on real
// pages, and all of them are shorter than this.
export const ANSWER_MIN_WORDS = 15;

// A leading question word alone is not enough: "How it works" is a heading,
// not a question. These openings read as titles, so they are left out.
const QUESTION_START = /^(how|what|why|when|where|which|who|can|does|is|are|should|will)\b/i;
const NOT_A_QUESTION =
  /^(how to|how it|how we|how this|how our|what we|what you|what our|what this|why we|why you|why our|where we|where you|when we|when you|who we|who you)\b/i;

// Bylines, share prompts, and update stamps sit between a heading and its
// answer on real pages, and none of them is the answer.
const META_LINE =
  /^(by\s+[A-Z]\w*|written by|posted by|published|updated|last updated|reviewed by|share|tweet|email|print|photo|image|credit|tags|filed under|categories|reading time|min read|table of contents)\b/i;
const META_DATE = /\b\d{1,2}\s+(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\b/i;

/** Fetches a page and returns its parsed structure. */
export async function parsePage(url: string): Promise<ParsedPage> {
  const response = await safeFetch(url, {
    headers: {
      "user-agent": "AIVisibilityAuditor/0.1 (+audit bot)",
      accept: "text/html,application/xhtml+xml",
    },
    signal: AbortSignal.timeout(10_000),
  });

  if (!response.ok) {
    throw new Error(`The page answered with status ${response.status}.`);
  }

  const contentType = response.headers.get("content-type") ?? "";
  if (!contentType.includes("html")) {
    throw new Error(`That URL returned ${contentType || "an unknown type"}, not HTML.`);
  }

  const html = (await response.text()).slice(0, 2_000_000);
  return parseHtml(html, response.url || url);
}

export function parseHtml(html: string, url: string): ParsedPage {
  const $ = cheerio.load(html);

  const title = $("title").first().text().trim();
  const description =
    $('meta[name="description"]').attr("content")?.trim() ??
    $('meta[property="og:description"]').attr("content")?.trim() ??
    "";

  const jsonLdTypes: string[] = [];
  const jsonLdBlocks: unknown[] = [];
  $('script[type="application/ld+json"]').each((_, el) => {
    const raw = $(el).text().trim();
    if (!raw) return;
    try {
      const parsed = JSON.parse(raw);
      jsonLdBlocks.push(parsed);
      collectTypes(parsed, jsonLdTypes);
    } catch {
      jsonLdTypes.push("invalid JSON-LD");
    }
  });

  const headings = collectHeadings($);

  const scriptChars = countScriptChars($);

  const body = $("body").clone();
  body.find(BLOCK_SELECTOR).remove();
  // Cheerio joins element text with no separator, which glues the last word of
  // one block onto the first word of the next.
  body.find(TEXT_BREAKS).each((_, el) => {
    $(el).after(" ");
  });
  const text = collapse(body.text());

  // A client rendered page arrives as a shell: a small root element and a lot
  // of script. Scoring it as thin content blames the user for the fetch.
  const unreadable = text.length < 600 && scriptChars > 2_000 && scriptChars > text.length * 2;

  return {
    url,
    title,
    description,
    h1Count: headings.filter((h) => h.level === 1).length,
    headings: headings.slice(0, 60),
    jsonLdTypes: [...new Set(jsonLdTypes)],
    jsonLdBlocks,
    wordCount: countWords(text),
    text,
    unreadable,
  };
}

/**
 * Walks headings and text blocks once, in document order, and gives each
 * heading the blocks that follow it. Document order rather than sibling order
 * is what keeps a heading nested in its own section, or an answer wrapped in a
 * div, lined up with the text it belongs to.
 */
function collectHeadings($: cheerio.CheerioAPI): HeadingInfo[] {
  const headings: HeadingInfo[] = [];
  let open: HeadingInfo | null = null;

  $(`${HEADING_SELECTOR}, ${ANSWER_BLOCKS}`).each((_, el) => {
    const node = $(el);
    const isHeading = node.is(HEADING_SELECTOR);
    const text = collapse(node.text());

    if (isHeading && node.closest(SKIP_HEADINGS_INSIDE).length) {
      open = null;
      return;
    }
    if (node.closest(SKIP_INSIDE).length) return;

    if (isHeading) {
      const tag = el.tagName.toLowerCase();
      open =
        text === ""
          ? null
          : {
              level: tag === "h1" ? 1 : tag === "h3" ? 3 : 2,
              text,
              isQuestion: looksLikeQuestion(text),
              answerWords: 0,
              answerText: "",
            };
      if (open) headings.push(open);
      return;
    }

    const heading = open;
    if (!heading || heading.answerWords > 0) return;
    if (looksLikeMeta(text)) return;

    const words = countWords(text);
    if (words < ANSWER_MIN_WORDS) return;

    heading.answerText = text;
    heading.answerWords = words;
  });

  return headings;
}

function looksLikeQuestion(text: string): boolean {
  if (text.includes("?")) return true;
  if (!QUESTION_START.test(text)) return false;
  return !NOT_A_QUESTION.test(text);
}

function looksLikeMeta(text: string): boolean {
  if (META_LINE.test(text)) return true;
  if (META_DATE.test(text) && countWords(text) < 25) return true;
  return /\b\d+\s*min(ute)?s?\s+read\b/i.test(text);
}

function countScriptChars($: cheerio.CheerioAPI): number {
  let total = 0;
  $("script").each((_, el) => {
    if ($(el).attr("type") === "application/ld+json") return;
    total += $(el).text().length;
  });
  return total;
}

function collapse(text: string): string {
  return text.replace(/\s+/g, " ").trim();
}

function collectTypes(value: unknown, out: string[]): void {
  if (Array.isArray(value)) {
    value.forEach((entry) => collectTypes(entry, out));
    return;
  }
  if (value && typeof value === "object") {
    const record = value as Record<string, unknown>;
    const type = record["@type"];
    if (typeof type === "string") out.push(type);
    if (Array.isArray(type)) type.forEach((t) => typeof t === "string" && out.push(t));
    if (record["@graph"]) collectTypes(record["@graph"], out);
  }
}

export function countWords(text: string): number {
  const trimmed = text.replace(/\s+/g, " ").trim();
  if (!trimmed) return 0;
  return trimmed.split(" ").length;
}
