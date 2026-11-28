import { ANSWER_MIN_WORDS } from "./page-parser";
import type { ParsedPage } from "./types";

/**
 * Builds a JSON-LD draft from what the page already says. FAQPage when the page
 * has answered question headings, otherwise an Article with the page metadata.
 */
export function buildJsonLd(page: ParsedPage, target: string): string {
  const faqs = page.headings
    .filter(
      (heading) =>
        heading.isQuestion && heading.answerWords >= ANSWER_MIN_WORDS && heading.answerText,
    )
    .slice(0, 8);

  if (faqs.length >= 2) {
    const block = {
      "@context": "https://schema.org",
      "@type": "FAQPage",
      mainEntity: faqs.map((heading) => ({
        "@type": "Question",
        name: heading.text.replace(/\?+$/, "?"),
        acceptedAnswer: {
          "@type": "Answer",
          text: clampAnswer(heading.answerText ?? ""),
        },
      })),
    };
    return JSON.stringify(block, null, 2);
  }

  const block = {
    "@context": "https://schema.org",
    "@type": "Article",
    headline: page.title || target,
    description: page.description || `An answer to: ${target}`,
    about: { "@type": "Thing", name: target },
    mainEntityOfPage: { "@type": "WebPage", "@id": page.url },
    author: { "@type": "Organization", name: new URL(page.url).hostname },
  };
  return JSON.stringify(block, null, 2);
}

function clampAnswer(text: string): string {
  const clean = text.replace(/\s+/g, " ").trim();
  if (clean.length <= 400) return clean;
  const cut = clean.slice(0, 397);
  const lastSpace = cut.lastIndexOf(" ");
  // Cut at a word boundary so the answer does not end mid word.
  return `${(lastSpace > 200 ? cut.slice(0, lastSpace) : cut).trimEnd()}...`;
}
