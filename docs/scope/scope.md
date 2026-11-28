# Scope: AI Visibility & Citation Auditor

A tool for site owners who are losing search traffic to AI answers. You give it a site and a question your customers ask, and it returns an AI Readiness Score plus the exact markup and copy to fix.

**Build approach:** Skateboard (ship the thinnest usable whole, then grow it).
**Workflow:** Beta (after `/develop`: `/check verify`, then `/test`). The project default level of rigor. Features touching accounts or billing carry their own `· GA` tag for the heavier pass.

_These are recommendations to keep your build orderly, not requirements. Skip anything that does not fit: if you already know how to build a feature, use `/develop` and skip `/architect`. You decide when a feature is `done`._

## At a glance

| # | Feature | Phase | Status |
|---|---------|-------|--------|
| 1 | Stack & architecture | Foundation | in-progress |
| 2 | Coding standards & tooling | Foundation | planned |
| 3 | Data model | Foundation | planned |
| 4 | Design system & UI foundation | Foundation | planned |
| 5 | Landing page & app shell | Release 1 | planned |
| 6 | Accounts | Release 1 | planned |
| 7 | Audit intake | Release 1 | in-progress |
| 8 | Site crawler & content parser | Release 1 | in-progress |
| 9 | Technical AEO rules engine | Release 1 | done |
| 10 | AI content & entity evaluator | Release 1 | in-progress |
| 11 | Fix generator | Release 1 | in-progress |
| 12 | Audit report page | Release 1 | in-progress |
| 13 | Audit history | Release 1 | planned |
| 14 | Free quota & upgrade prompts | Release 2 | planned |
| 15 | Checkout & subscription | Release 2 | planned |
| 16 | Billing self service | Release 2 | planned |
| 17 | Product analytics & error monitoring | Cross cutting | planned |
| 18 | Accessibility baseline | Cross cutting | planned |

## Foundations

### 1. Stack & architecture · in-progress
Decide the stack and scaffold a runnable project so every later release builds on real structure.
**Done when:** the stack decision is recorded in a spec, and the empty scaffold boots locally and passes a production build.
- [x] Decide the stack (spec): `/architect stack & architecture`
- [x] Scaffold from the decision: `/develop stack & architecture`
Spec: [tech stack and system design](../architecture.md) · code in `./`

### 2. Coding standards & tooling
Capture conventions from the real scaffold, then install lint, format, type strictness, and a pre commit hook so later code follows one standard.
**Done when:** root `AGENTS.md` reflects the real stack, and lint, format, and the hook run clean on the scaffold.
- [ ] Capture conventions + tooling choices: `/audit`
- [ ] Install the tooling: `/develop tooling`
- [ ] Check it runs clean: `/test`

### 3. Data model · needs a decision
The entities every release leans on: account, site, audit run, crawled page, finding, generated fix. Shaped so a finished audit can be stored and reopened later.
**Done when:** an audit run with its pages and findings stores and reloads intact, and the shape needs no breaking migration when billing and quotas land.
- [ ] Design it (spec): `/architect data model`

### 4. Design system & UI foundation · needs a decision
Visual language and base components, including how a score and a finding are presented, so the tool reads as a credible audit product rather than a form.
**Done when:** `design.md` covers type, color, spacing, the score treatment, and base components handle focus and keyboard.
- [ ] Design it (spec): `/architect design system & UI foundation`

## Release 1: the first usable audit

### 5. Landing page & app shell
Say the promise plainly (AI engines answer instead of sending clicks, here is why your page is skipped), show what a score looks like, and get the visitor into a first audit.
**Done when:** a visitor understands the offer from one screen, reaches sign up or the audit form on phone and desktop, and the page carries its title, description, and social card.
- [ ] Build it: `/develop landing page & app shell`

### 6. Accounts · GA · needs a decision
Sign up, sign in, sign out, and a session, so every audit belongs to a person and nobody sees another account's work.
**Done when:** a visitor creates an account, stays signed in across reloads, signs out, and is refused access to another account's audits.
- [ ] Design it (spec): `/architect accounts`

### 7. Audit intake · in-progress
The form that starts everything: site URL plus the target, one field that takes a question or a keyword phrase, with a run started and its progress visible until the report opens.
**Done when:** a bad URL or empty target is refused with a clear message, a question and a bare keyword phrase are both accepted, and a valid pair starts a run the user can watch to completion.
- [ ] Build it: `/develop audit intake`

### 8. Site crawler & content parser · in-progress · needs a decision
Fetch the site: sitemap and same domain links up to a page limit, plus `robots.txt` and `llms.txt`, then pull raw HTML per page and strip navigation, footer, ads, and boilerplate so only the main content is scored.
**Done when:** a run on a real site collects its pages within the limit, records what crawlers are allowed to see, every page arrives as clean main content with its title, headings, metadata, and structured data intact, and a slow or broken page does not lose the run.
- [ ] Design it (spec): `/architect site crawler`

**Runs today:** `sitemap.xml` first, then links from the starting page, one origin only, capped at 8 pages. `robots.txt` and `llms.txt` are read once per site, and a page the rules disallow is skipped and listed in the report. A page that fails for any other reason still loses the run, and the cap is not the 50 pages above.
Code in `lib/crawler.ts`, `lib/site-audit.ts`, `lib/page-parser.ts`

### 9. Technical AEO rules engine · done
The deterministic checks: JSON-LD present and typed (FAQPage, Article, Product, Organization), `llms.txt` reachable at the root domain, headings phrased as questions followed by a short answer of 20 to 60 words, and `robots.txt` rules that block GPTBot, PerplexityBot, or Google-Extended by accident. Each check carries points toward the 0 to 100 score.
**Done when:** every finding names its check, page, evidence, and points lost, the score is the sum of those points with nothing hidden, and a blocked AI crawler is reported as its own finding rather than folded into another.
- [x] Design it (spec): `/architect technical checks & score`

Seven checks scoring 100 points in total, with the unreadable page rescale documented rather than hidden. `robots.txt` is both scored and enforced: our own fetch is refused for a path it disallows.
Spec: [score weights](../specs/score-weights.md) · code in `lib/rules.ts`, `lib/site-files.ts`

### 10. AI content & entity evaluator · in-progress · needs a decision
One model pass that sends the cleaned text and the target to grade how clearly the page defines its entities, carries statistics, and states authoritative facts an AI engine could quote.
**Done when:** the pass returns a rubric score with short evidence, a failed model call drops the audit back to rules only instead of failing, and the report shows which part of the score came from where.
- [ ] Design it (spec): `/architect answer readability pass`

**Runs today:** one call per audit, on the first page only, blended at 20 percent against the fixed checks and capped per day. There is no per page pass, so a site audit grades its opening page and scores the rest on rules.
Code in `lib/ai.ts`, `lib/audit.ts`

### 11. Fix generator · in-progress · needs a decision
Turn findings into work: valid, copy and paste JSON-LD tailored to each page and the types it lacks, a rewritten answer or FAQ block aimed at the target, and an ordered checklist for the rest.
**Done when:** each fix is tied to the finding that produced it, generated schema parses as valid for its type, drafted copy stays grounded in facts already on the page, and every fix copies in one action.
- [ ] Design it (spec): `/architect fix list drafting`

### 12. Audit report page · in-progress
The payoff screen: the score, what is missing and why it matters, the fixes in priority order, and the drafted markup and copy.
**Done when:** a user reads the score, opens any finding to see its evidence, copies any fix, and can act without leaving the page.
- [x] Build it: `/develop audit report page`

**Runs today:** one page report with findings ordered by points lost, the model bars, the JSON-LD block with a copy button, and a site report listing each audited page. Missing: a per page findings view in the site report and the checklist of remaining fixes.
Code in `app/page.tsx`, `components/findings.tsx`, `components/score-gauge.tsx`, `components/code-block.tsx`

### 13. Audit history
Every finished run saved per account, so a user can reopen an old report and see whether the fixes moved the score.
**Done when:** the dashboard lists past runs with site, question, score, and date, and reopening one shows the same report.
- [ ] Build it: `/develop audit history`

## Release 2: the paid tier

### 14. Free quota & upgrade prompts · needs a decision
Draw the freemium line: how many free audits an account gets, what a run costs, and the honest prompt shown when the limit is reached.
**Done when:** a new account gets its free audits, the limit is enforced on the server rather than in the browser, and the prompt states the limit and the next step.
- [ ] Design it (spec): `/architect free quota & upgrade prompts`

### 15. Checkout & subscription · GA · needs a decision
One paid plan that lifts the quota, from the pricing page through checkout to an active subscription on the account.
**Done when:** a test payment activates the plan, the account's limits change at once, and a failed or cancelled payment leaves the account on the free tier.
- [ ] Design it (spec): `/architect checkout & subscription`

### 16. Billing self service
The customer can see and manage the plan without asking for help.
**Done when:** the account page shows plan, renewal date, and invoices, and cancelling keeps access until the paid period ends.
- [ ] Build it: `/develop billing self service`

## Cross cutting

### 17. Product analytics & error monitoring · needs a decision
See how many audits start and finish, where people drop off between the form and the report, and when a run breaks.
**Done when:** audit starts, completions, drop off step, and errors are visible per day, and a failed run reports enough context to reproduce it.
- [ ] Design it (spec): `/architect product analytics & error monitoring`

### 18. Accessibility baseline
Keyboard usable, labelled inputs, readable contrast, and a score that does not rely on color alone.
**Done when:** every flow from landing to report completes by keyboard alone, inputs carry labels, and contrast meets the target chosen in the design system.
- [ ] Build it: `/develop accessibility baseline`

## Deferred

Out of scope for this build pass, kept so the plan stays honest.

- **Public report links**: share a finished audit by link, useful for consultants · needs a decision
- **Privacy policy, terms & cookie consent**: needed before a public launch with accounts and money · needs a decision · GA
- **Competitor gap**: compare the page against what AI engines currently cite · needs a decision
- **Rendered crawl**: audit what a browser sees on JavaScript heavy sites · needs a decision
- **PDF export**: a branded report file for clients · needs a decision
- **Agency workspaces**: many client sites under one account, team seats · needs a decision
- **Email reports**: scheduled audits delivered by email · needs a decision

## Legend

**The decision box.** Every feature carries exactly one box whose label ends with `(spec)`. Every other box is an execution box.
**Next step** = the first unticked box: always a command or a tracked milestone.
**needs a decision** = run `/architect` first; otherwise straight to `/develop` (or `/audit` for standards and tooling). The tag drops once the spec is captured.
**Status** `planned` → `in-progress` → `done`, plus `existing` (pre workflow) and `dropped` (cut from scope, kept for history).
**Workflow** (header) is the project default, what runs after `/develop`: **Beta** = `/check verify`, then `/test`; **GA** = adds a fresh model `/check review` then `/document`.
**Pointer line** (`spec <n> · code in <path>`): added by `/architect` and `/develop` once they exist.
