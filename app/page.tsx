"use client";

import { useState } from "react";
import { CodeBlock } from "@/components/code-block";
import { Findings } from "@/components/findings";
import { ScoreGauge } from "@/components/score-gauge";
import type { AuditResult, SiteAuditResult } from "@/lib/types";

export default function Home() {
  const [url, setUrl] = useState("");
  const [target, setTarget] = useState("");
  const [result, setResult] = useState<AuditResult | null>(null);
  const [siteResult, setSiteResult] = useState<SiteAuditResult | null>(null);
  const [wholeSite, setWholeSite] = useState(false);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setLoading(true);
    setError("");
    setResult(null);
    setSiteResult(null);

    try {
      const endpoint = wholeSite ? "/api/audit-site" : "/api/audit";
      const response = await fetch(endpoint, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ url, target }),
      });
      const payload = (await response.json()) as (AuditResult | SiteAuditResult) & { error?: string };

      if (!response.ok || payload.error) {
        setError(payload.error ?? "The audit failed.");
      } else if (wholeSite) {
        setSiteResult(payload as SiteAuditResult);
      } else {
        setResult(payload as AuditResult);
      }
    } catch {
      setError("The request did not reach the server. Try again.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="mx-auto w-full max-w-5xl px-5 py-12">
      <header className="mb-10">
        <p className="text-xs font-medium uppercase tracking-[0.2em] text-accent">
          AI visibility &amp; citation auditor
        </p>
        <h1 className="mt-3 text-3xl font-semibold tracking-tight sm:text-4xl">
          Why AI engines skip your page, and what to paste in to fix it.
        </h1>
        <p className="mt-3 max-w-2xl text-sm leading-relaxed text-muted">
          Give it a page and the question your buyers ask. It checks the markup, the crawler rules,
          and how quotable your answers are, then drafts the JSON-LD you are missing.
        </p>
      </header>

      <form onSubmit={submit} className="rounded-2xl border border-line bg-panel p-5">
        <div className="grid gap-4 sm:grid-cols-[1.1fr_1fr]">
          <label className="block">
            <span className="mb-1.5 block text-xs font-medium uppercase tracking-wider text-muted">
              Page URL
            </span>
            <input
              value={url}
              onChange={(event) => setUrl(event.target.value)}
              placeholder="https://example.com/pricing"
              inputMode="url"
              className="w-full rounded-lg border border-line bg-panel2 px-3 py-2.5 text-sm outline-none transition focus:border-accent/70"
            />
          </label>

          <label className="block">
            <span className="mb-1.5 block text-xs font-medium uppercase tracking-wider text-muted">
              Target question or keyword
            </span>
            <input
              value={target}
              onChange={(event) => setTarget(event.target.value)}
              placeholder="best CRM for small businesses"
              className="w-full rounded-lg border border-line bg-panel2 px-3 py-2.5 text-sm outline-none transition focus:border-accent/70"
            />
          </label>
        </div>

        <div className="mt-4 flex flex-wrap items-center gap-3">
          <button
            type="submit"
            disabled={loading}
            className="rounded-lg bg-accent px-4 py-2.5 text-sm font-semibold text-[#04120c] transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-60 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
          >
                        {loading ? "Auditing..." : "Run audit"}
            </button>
          <label className="flex items-center gap-2 text-xs text-muted">
            <input
              type="checkbox"
              checked={wholeSite}
              onChange={(event) => setWholeSite(event.target.checked)}
              className="h-3.5 w-3.5"
            />
            Audit the whole site
          </label>
          <span className="text-xs text-muted">
            One page, fetched live. About 30 seconds once the model grades it.
          </span>
        </div>
      </form>

      {error && (
        <div
          role="alert"
          className="mt-5 rounded-xl border border-red-400/30 bg-red-500/5 px-4 py-3 text-sm text-red-200"
        >
          {error}
        </div>
      )}

      {loading && (
        <div className="mt-8 animate-pulse space-y-3" aria-live="polite">
          <div className="h-24 rounded-xl bg-panel" />
          <div className="h-16 rounded-xl bg-panel" />
          <div className="h-16 rounded-xl bg-panel" />
        </div>
      )}

      {siteResult && (
        <section className="mt-8 space-y-6">
          <div className="rounded-2xl border border-line bg-panel p-5">
            <div className="flex flex-wrap items-center justify-between gap-6">
              <ScoreGauge score={siteResult.score} band={siteResult.band} />
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm text-muted">{siteResult.url}</p>
                <p className="mt-1 text-sm">
                  <span className="text-muted">Target: </span>
                  {siteResult.target}
                </p>
                <p className="mt-2 text-xs text-muted">
                  {siteResult.pages.length} pages audited. Rules {siteResult.technicalScore} of 100.
                </p>
                <p className="mt-1 text-xs text-muted">{siteResult.llms.found ? (siteResult.llms.valid ? "llms.txt found" : "llms.txt found, empty") : "llms.txt missing"}</p>
              </div>
            </div>
          </div>

          <div className="rounded-xl border border-line bg-panel p-4">
            <h2 className="text-sm font-semibold uppercase tracking-wider text-muted">Pages</h2>
            <ul className="mt-3 space-y-2 text-sm">
              {siteResult.pages.map((page) => (
                <li key={page.url} className="flex items-center justify-between gap-3">
                  <span className="truncate text-ink/85">{page.url}</span>
                  <span className="shrink-0 tabular-nums text-muted">
                    {page.score} ({page.wordCount} words{page.unreadable ? ", unreadable" : ""})
                  </span>
                </li>
              ))}
            </ul>
          </div>

          {siteResult.skipped.length > 0 && (
            <div className="rounded-xl border border-amber-400/30 bg-amber-500/5 p-4">
              <h2 className="text-sm font-semibold uppercase tracking-wider text-amber-100/80">
                Not fetched
              </h2>
              <p className="mt-1 text-xs text-muted">
                The site's robots.txt told our bot to stay out of these pages.
              </p>
              <ul className="mt-3 space-y-2 text-sm">
                {siteResult.skipped.map((page) => (
                  <li key={page.url}>
                    <span className="block truncate text-ink/85">{page.url}</span>
                    <span className="block text-xs text-muted">{page.reason}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </section>
      )}

      {result && (
        <section className="mt-8 space-y-6">
          <div className="rounded-2xl border border-line bg-panel p-5">
            <div className="flex flex-wrap items-center justify-between gap-6">
              <ScoreGauge score={result.score} band={result.band} />
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm text-muted">{result.url}</p>
                <p className="mt-1 text-sm">
                  <span className="text-muted">Target: </span>
                  {result.target}
                </p>
                <p className="mt-2 text-xs text-muted">
                  {result.modelScore === null
                    ? `Rules ${result.technicalScore} of 100, model pass skipped.`
                    : `Rules ${result.technicalScore} of 100, model ${result.modelScore} of 100, blended 80 to 20.`}
                </p>
                <p className="mt-1 text-xs text-muted">{result.aiNote}</p>
                {result.cached && (
                  <p className="mt-1 text-xs text-muted">
                    Repeated from the same run in the last ten minutes.
                  </p>
                )}
              </div>
            </div>
          </div>

          {result.page.unreadable && (
            <div
              role="status"
              className="rounded-xl border border-amber-400/30 bg-amber-500/5 px-4 py-3 text-sm text-amber-100"
            >
              The server sent a page made mostly of script, so the text checks could not read it.
              This score covers the markup and the crawler rules only. Check the page in a browser,
              or audit a server rendered URL.
            </div>
          )}

          <div className="grid gap-6 lg:grid-cols-[1.15fr_1fr]">
            <div>
              <h2 className="mb-3 text-sm font-semibold uppercase tracking-wider text-muted">
                What is holding the score down
              </h2>
              <Findings findings={result.findings} />
            </div>

            <div className="space-y-4">
              <div className="rounded-xl border border-line bg-panel p-4">
                <h2 className="text-sm font-semibold uppercase tracking-wider text-muted">
                  Crawler access
                </h2>
                <p className="mt-2 text-sm text-ink/80">{result.robots.summary}</p>
                <p className="mt-2 font-mono text-xs text-muted">{result.robots.url}</p>
                {result.robots.blockedBots.length > 0 && (
                  <p className="mt-2 text-xs text-red-300">
                    Blocked: {result.robots.blockedBots.join(", ")}
                  </p>
                )}
              </div>

              <div className="rounded-xl border border-line bg-panel p-4">
                <h2 className="text-sm font-semibold uppercase tracking-wider text-muted">
                  Page facts
                </h2>
                <dl className="mt-3 grid grid-cols-2 gap-3 text-sm">
                  <Fact label="Words" value={result.page.wordCount.toLocaleString()} />
                  <Fact label="H1 tags" value={String(result.page.h1Count)} />
                  <Fact
                    label="Schema types"
                    value={result.page.jsonLdTypes.length ? result.page.jsonLdTypes.join(", ") : "none"}
                  />
                  <Fact label="llms.txt" value={result.llms.found ? (result.llms.valid ? "found" : "found, empty") : "missing"} />
                </dl>
              </div>

              {result.ai && (
                <div className="rounded-xl border border-line bg-panel p-4">
                  <h2 className="text-sm font-semibold uppercase tracking-wider text-muted">
                    Model read
                  </h2>
                  <div className="mt-3 space-y-2">
                    <Bar label="Entity clarity" value={result.ai.entityClarity} />
                    <Bar label="Statistics" value={result.ai.statistics} />
                    <Bar label="Authority" value={result.ai.authority} />
                  </div>
                  <ul className="mt-3 space-y-1.5 text-sm text-ink/80">
                    {result.ai.notes.map((note) => (
                      <li key={note}>- {note}</li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          </div>

          <div>
            <h2 className="mb-3 text-sm font-semibold uppercase tracking-wider text-muted">
              Paste this structured data
            </h2>
            <CodeBlock code={result.jsonLdDraft} filename="json-ld.json" />
          </div>

          <div className="rounded-xl border border-line bg-panel p-4">
            <h2 className="text-sm font-semibold uppercase tracking-wider text-muted">
              Headings found
            </h2>
            <ul className="mt-3 space-y-1.5 text-sm">
              {result.page.headings.map((heading, index) => (
                <li key={`${heading.text}-${index}`} className="flex gap-3">
                  <span className="w-6 shrink-0 font-mono text-xs text-muted">
                    h{heading.level}
                  </span>
                  <span className="text-ink/85">{heading.text}</span>
                  {heading.isQuestion && (
                    <span className="shrink-0 text-xs text-accent">
                      {heading.answerWords} word answer
                    </span>
                  )}
                </li>
              ))}
            </ul>
          </div>
        </section>
      )}
    </main>
  );
}

function Fact({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-xs uppercase tracking-wider text-muted">{label}</dt>
      <dd className="mt-0.5 truncate text-ink/85">{value}</dd>
    </div>
  );
}

function Bar({ label, value }: { label: string; value: number }) {
  const width = Math.max(0, Math.min(100, value));
  return (
    <div>
      <div className="flex justify-between text-xs text-muted">
        <span>{label}</span>
        <span className="tabular-nums">{width}</span>
      </div>
      <div className="mt-1 h-1.5 rounded-full bg-panel2">
        <div className="h-1.5 rounded-full bg-accent" style={{ width: `${width}%` }} />
      </div>
    </div>
  );
}
