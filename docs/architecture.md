# Tech stack and system design for the audit tool

**Date**: 2026-11-26
**Status**: Accepted

## Summary

This is one Next.js app on a single always on Node server, with Postgres from Supabase as the database, Clerk for sign in, and a Postgres backed job queue for crawls. Cheerio parses the fetched HTML, fixed rules score the technical checks, and Gemini Flash grades content per page using a JSON schema so replies always parse. The shape is a monolith on purpose: a crawl takes minutes and calls a model per page, which is exactly the workload that breaks on serverless request limits.

## Context

The product takes a site URL and a target question or keyword, crawls the site, parses each page, runs fixed technical checks, asks a model to judge how quotable each page is for AI answers, and returns a score with copy and paste fixes. A single audit therefore does three slow things: fetch many pages from a third party site, parse them, and call a model once per page. Minutes, not milliseconds.

Four forces shape the choice.

The work is long running and stateful. Any request that does the whole crawl will hit a timeout, and a lost run is a lost user. The queue and the progress the user watches are part of the product, not plumbing.

The app fetches URLs that strangers type in. That is a server side request forgery surface (a way to trick the server into calling addresses only it can reach), plus a politeness problem against sites that did not ask to be crawled.

Every page is a model call, so cost per audit rises with site size. The score also has to be explainable, which rules out a single model call that returns an opinion with no trail.

Accounts, saved audit history, and a free quota are all in release one, and a paid tier follows. Ownership of every row has to be enforceable, not sorted out later.

> ⚠️ Premise note: the stack as described calls the database optional for the MVP. The scope puts accounts, saved audit history, and a free quota in release one, so a relational database with row level security is required from the first run. Deferred storage would mean rewriting every table, query, and policy once accounts land.

Two limits worth naming now. Cheerio only sees HTML the server sends, so a client rendered site will look thin to the crawler. Rendered crawling is deferred, and the report says so rather than pretending the page is empty.

## Proposed stack

| Layer | Choice | Reason |
|---|---|---|
| Language | TypeScript | One language across the app, the worker, and the model schemas, so the JSON schema can be shared as code. |
| Framework | Next.js App Router, Tailwind CSS, shadcn/ui | Server components for the report page, route handlers for the API, and shadcn gives the score gauge, code block, and copy button without building them. |
| Primary DB | Postgres on Supabase, with row level security | Relational data (accounts, sites, audits, pages, findings, fixes) with constraints, and policies that make cross account reads impossible even if a query forgets a filter. |
| Auth | Clerk | Sign in is a solved, hostile surface. Clerk gives sessions, recovery, and account management on a free tier, so no password or reset flow is built. |
| Background jobs | pg-boss, a Postgres backed queue in the same app | One dependency instead of a broker, jobs survive a restart, and the queue lives next to the data it works on. |
| Fetch and parse | Native fetch plus Cheerio | Cheerio turns HTML into a queryable DOM, which is all the checks need (headings, meta, text, script blocks). No browser to run. |
| AI | Gemini Flash with JSON schema structured outputs | Cheapest per page at long context, and schema constrained replies mean no prompt parsing and no malformed JSON in the database. |
| Hosting | One Node server (Railway, Render, or Fly) | The crawl, the worker, and the web app run in one process with no request timeout to fight. |
| Observability | Structured JSON logs from day one, error tracking provider chosen in the analytics spec | A failed crawl has to be reconstructable after the fact; the provider choice belongs with the analytics decision. |

## How an audit runs

1. The form posts the site URL and the target. The API validates them, checks the account's quota, writes an `audits` row as `queued`, and returns at once.
2. A worker loop in the same process claims the next queued audit, marks it `crawling`, and starts with `robots.txt`, `llms.txt`, and the sitemap.
3. Pages are fetched with a per page timeout and a total page cap, then parsed to main content (navigation, footer, and boilerplate stripped) with title, headings, meta, and JSON-LD kept.
4. Fixed checks run over the parsed pages and write findings. Each finding carries the page, the evidence, and the points lost.
5. The model pass runs per page over cleaned text with a schema bound reply, then the fix generator drafts schema and copy for the pages that need it.
6. The audit closes as `done` or `failed` with a reason. The report page polls progress until it closes.

**State**: `queued` → `crawling` → `analyzing` → `done`, with `failed` reachable from any active state and `cancelled` from any state before `done`.

## Invariants and limits

- Only `http` and `https` are fetchable. Localhost, private ranges, link local, and cloud metadata addresses are refused before the request, and redirects are capped and rechecked at each hop.
- One audit should crawl at most 50 pages, fetch at most 2 MB per page, and give up on a page after 10 seconds, and a single failed page should not fail the audit. The site audit caps at 8 pages and keeps the 2 MB slice and the 10 second timeout, but a page that fails to fetch ends the run; see Build status.
- The model should see at most 20 pages per audit, each truncated, so cost per audit has a ceiling. It grades one page per audit today, the first page of a site audit, with the text cut at 12,000 characters; see Build status.
- `robots.txt` governs our own fetching as well as the score: a disallowed path is refused before the request goes out, and the report says when it stopped us.
- Quota should be checked and decremented on the server, in the same transaction that creates the audit. There is no account and no database yet, so the only limits are the request counters held in process memory; see Build status.

## Data model sketch (seed for the data model spec)

`accounts` (id matches the Clerk user id), `sites`, `audits` (site, target, status, score, timestamps), `audit_pages` (url, title, extracted text, parsed metadata), `findings` (check id, page, evidence, points, weight), `fixes` (finding, kind, generated payload), `usage` (account, period, audits used), `subscriptions`. The data model spec decides columns, indexes, and policies.

Migrations live as SQL files under `supabase/migrations` and are applied with the Supabase CLI, so the schema is reviewable and replayable rather than clicked together in a dashboard. Types are generated from the live schema after each migration. Queries use the Supabase client with the Clerk session token attached, so policies apply on every call, and reporting style aggregates use plain SQL. No ORM in release one: the schema is small and the client already returns typed rows.

## Security model

Clerk issues the session token and Supabase verifies it as a third party provider, so Postgres sees a real user id on every request. Row level security on every user facing table keys on that id, which makes one account reading another's audits impossible at the database rather than in each query. The worker connects with the service role, which is server only and never shipped to the browser. Service keys and the model key live in environment variables, never in the client bundle.

Concretely, the Clerk session token submitted to Supabase must carry a `role` claim of `authenticated` (Supabase's third party auth setup adds it), and every policy tests `auth.jwt() ->> 'sub'` against the row's `account_id`. The worker uses the service role key, which bypasses policies, so it is the one place where ownership checks are written by hand and must be covered by tests.

## Configuration

- `DATABASE_URL`: worker and migration connection to Postgres
- `NEXT_PUBLIC_SUPABASE_URL`: Supabase project URL, browser safe
- `NEXT_PUBLIC_SUPABASE_ANON_KEY`: anonymous key, browser safe, policies do the work
- `SUPABASE_SERVICE_ROLE_KEY`: server only, worker writes
- `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` and `CLERK_SECRET_KEY`: sign in
- `GEMINI_API_KEY`: server only, model pass and fix drafting

Every key above is read on the server except the two `NEXT_PUBLIC_` values, and none is committed. A missing model key fails the audit with a clear message instead of dropping to a silent partial score.

## Options considered

### Option 1: Next.js monolith on one Node host (chosen)

One app, one process, Postgres from Supabase, a queue table inside it.

**Pros**: no request timeout ceiling; the worker shares types and models with the API; one deploy; cheapest to operate at this size.

**Cons**: one box to scale, so a busy crawl queue competes with page renders until the process is split; you own uptime and restarts on that host.

### Option 2: Next.js on Vercel with a background job service

The app on Vercel, crawls handed to a queue or background function.

**Pros**: excellent deploy story, previews, edge caching for the marketing page.

**Cons**: crawls and per page model calls need a queue plus timeouts tuned per plan, so a second system appears on day one; the time limit shapes the product rather than the product shaping the limit.

### Option 3: Next.js on Cloudflare Workers through OpenNext

**Pros**: very cheap at rest, global.

**Cons**: CPU limits per request fight a full site crawl, Node compatibility is partial, and the database choice narrows toward D1, which lacks row level security and auth.

### Option 4: Separate crawler service beside a thin API

**Pros**: crawl capacity scales on its own; the API stays fast.

**Cons**: a second deployable, a second failure surface, and a network boundary to design, for a product with no measured load yet.

## Decision

**Chosen option**: Option 1, the Next.js monolith on one Node host, with Supabase Postgres, Clerk for sign in, pg-boss for crawls, Cheerio for parsing, and Gemini Flash for the model pass.

**Implementation skills**: `supabase` (`supabase/agent-skills`, `.agents/skills/supabase/`) · `supabase-postgres-best-practices` (`supabase/agent-skills`, `.agents/skills/supabase-postgres-best-practices/`)

## Rationale

The workload decides this. A crawl plus a model call per page is minutes of work, and the failure modes of serverless (request timeouts, no persistent connections, work lost mid run) land exactly on the product's core loop. One Node process removes that fight entirely and keeps the queue next to the data it updates, which is also why pg-boss beats adding a broker: at this size the throughput of Postgres backed jobs is not close to being a limit.

Postgres with row level security is chosen over document storage because the domain is relational and because accounts and history make ownership a first class concern; Supabase packages Postgres, policies, and the client in one place. Clerk over Supabase Auth because sign in, recovery, and account management are pure cost to build and a live security surface to own, and the free tier covers early volume. Gemini Flash over OpenAI because the cost driver here is one call per crawled page with a large text payload, and its schema constrained output is mature enough that the reply always parses. The Next.js plus shadcn pairing is the fastest credible route to a report page with a gauge, a code block, and a copy button without hand building those pieces.

## Consequences

**Positive**:
- One deployable and one database to operate, with the crawl queue inside it.
- Ownership is enforced in the database, so a forgotten filter is not a data leak.
- Model output is schema constrained, so scores and findings store as typed rows rather than parsed strings.

**Negative / tradeoffs**:
- A single Node process has a ceiling: concurrent crawls compete with page renders, and the first scaling step is splitting the worker out.
- Rolling deploys interrupt in flight crawls unless the worker drains on shutdown, which the build has to handle.
- Cheerio sees only server rendered HTML, so client rendered sites will score poorly for reasons the user cannot fix on their side.
- Two vendors (Supabase and Clerk) means two bills and two places user records diverge, so account data lives in Clerk and app data keys off its id.

**Neutral**:
- Supabase is used as Postgres with policies, not as the auth provider, so its auth features stay off.
- The queue adds one table and a worker loop, both inside the existing app.

## Follow-up

- [ ] Confirm Clerk's free tier limits against expected monthly active users before launch, and note the upgrade point.
- [ ] Decide the error tracking provider in the analytics spec, so failed crawls are alertable rather than only searchable in logs.
- [ ] Decide the billing provider in the checkout spec; this stack assumes a hosted checkout with webhooks into Postgres.
- [ ] Get the two Supabase skills into root `AGENTS.md` `## Agent skills` (one bullet each with its path), so the schema and policy conventions load on every build.
- [ ] Decide graceful shutdown for the worker (finish or requeue the claimed job) so a deploy does not leave an audit stuck in `crawling`.
- [ ] Decide account deletion and audit retention, since deleting a Clerk user leaves orphaned rows unless a webhook cleans them up.
- [ ] Revisit rendered crawling once a real user reports a client rendered site scoring badly.

## Build status

Written 2026-11-27 after the first working slice, updated 2026-11-28 when the site audit landed. This section is the honest gap between the design above and the code that runs.

**Built:** two audits behind three routes. `/api/audit` scores one page, `/api/parse` returns the parsed structure with no model call, and `/api/audit-site` scores a site. The shared pieces are the fetch guard in `lib/url.ts` and `lib/safe-fetch.ts` (manual redirects, at most 3 hops, every hop checked again), Cheerio parsing in `lib/page-parser.ts`, the seven fixed checks in `lib/rules.ts` with the weights recorded in `docs/specs/score-weights.md`, one Gemini call in `lib/ai.ts`, the JSON-LD draft in `lib/jsonld.ts`, in process rate limits in `lib/rate-limit.ts`, a ten minute result cache in `lib/audit-cache.ts`, and a daily model call budget in `lib/model-budget.ts`. The site audit in `lib/crawler.ts` and `lib/site-audit.ts` reads `sitemap.xml` first, falls back to links on the starting page, keeps every request on one origin, and audits at most 8 pages. `robots.txt` and `llms.txt` are read once for the site, every fetch is checked against the `robots.txt` rules for our own bot, a disallowed page is skipped and listed in the site report, the model grades the first page only, and the site score is the average of the page scores. The report is one page at `app/page.tsx` with a checkbox that switches between the two routes.

**Not built, although described above:** Postgres on Supabase, Clerk accounts, the pg-boss queue, the 50 page cap, the queued and crawling states that go with a long run, per account quota, saved audit history, and every server side ownership check. Nothing reads from or writes to a database. Both routes work in memory and keep no state between requests beyond the cache, so the data model and security sections describe the intended system, not the current one, and row level security is not load bearing today.

**Order of work from here:** the data model and accounts turn this into the product the scope describes, and neither should start without the specs the scope still lists as needed. On the crawl side the missing pieces are the 50 page cap and surviving a page that fails without losing the run.

## References

**Project sources** (verifiable, in this repo):
- `docs/scope/scope.md`, rows 7 to 11 (the pipeline this stack serves), row 13 (saved history, why the database is required), rows 14 to 16 (quota and billing)
- The installed workflow skills in `.agents/skills/` (`scope`, `architect`, `develop`, `check`, `test`)

**Practices & standards**:
- Monolith first, extract a service only when a measured bottleneck forces it
- A database backed queue before a dedicated broker
- Never build authentication by hand
- Refuse private address ranges and metadata endpoints when fetching a user supplied URL
- Constrain model output with a schema rather than parsing prose

**Links** (web verified only):
- Clerk, Integrate Supabase with Clerk: https://clerk.com/docs/guides/development/integrations/databases/supabase
- Supabase, Clerk third party auth: https://supabase.com/docs/guides/auth/third-party/clerk
- Gemini API, Structured outputs: https://ai.google.dev/gemini-api/docs/structured-output?api=generate-content
- pg-boss, Queues: https://pgboss.io/api/queues
