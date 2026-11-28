# Score weights

**Date**: 2026-11-27
**Status**: Accepted

The AI Readiness Score is a number out of 100. It is built from fixed checks that anyone can reproduce, plus one model grade that is blended in at a fixed weight. This page records every weight and threshold, so a score can be traced to the checks that produced it.

## Fixed checks

Each check earns its own points, and the technical score is the sum, capped at 100.

| Check | Max points | Pass in full | Partial | Fails |
|---|---|---|---|---|
| Structured data with a usable type | 25 | Any of FAQPage, Article, Product, Organization | none | No JSON-LD, or a block that does not parse |
| AI crawlers are allowed in | 15 | No AI bot blocked on this path | 8 points when exactly one bot is blocked | 0 when two or more are blocked |
| llms.txt at the site root | 10 | Found, with a heading, summary, or links | none | Missing, or found with no usable content |
| Question headings with a short answer | 20 | 60 percent or more of question headings answered in 15 to 60 words | 0 to 19 points by ratio | No question headings at all |
| Title, description, and one H1 | 10 | All three present | 3 or 7 points per two or one missing | none |
| The page names the target near the top | 10 | 80 percent of target words in the first 250 words | 6 at 50 percent, 3 at 30 percent | Under 30 percent |
| Enough readable content to quote | 10 | 700 words or more | 6 at 300 words | Under 300 words |

The answer check is ratio scored: `round(20 * answered / questions)`, with no floor. A page with question headings and no answers earns nothing for them.

## Unreadable pages

A page counts as unreadable when the server sent under 600 characters of text and over 2,000 characters of script. That is a client rendered shell, not an empty page.

On an unreadable page the three checks that need text (answer format, target coverage, depth) are reported as needing a render, and their 40 points leave the denominator. The score becomes `round(100 * earned / 60)`, so the page is not blamed for a fetch the server made impossible. The report says so above the findings.

## Model grade

One Gemini call grades the page from 0 to 100 on entity clarity, statistics, and authority. The blend is 80 percent technical and 20 percent model. When the model pass does not run, the technical score stands alone at full weight.

Model calls are capped per day in process memory, 400 by default, set with `MODEL_DAILY_CAP`. When the cap is reached the audit completes on the fixed checks and says so.

## Bands

| Score | Band |
|---|---|
| 75 to 100 | strong |
| 45 to 74 | partial |
| 0 to 44 | needs work |

## Cache

A completed audit is held in process memory for 10 minutes, keyed by the resolved URL and the normalized target. A repeat returns the stored result with `cached: true` and spends no model call.
