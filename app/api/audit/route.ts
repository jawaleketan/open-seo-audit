import { NextResponse } from "next/server";
import { runAudit } from "@/lib/audit";
import { auditCacheKey, readCachedAudit, writeCachedAudit } from "@/lib/audit-cache";
import { clientKey, takeToken } from "@/lib/rate-limit";
import { toFetchableUrl } from "@/lib/url";

export const runtime = "nodejs";
export const maxDuration = 60;

// One audit is 25 to 40 seconds of model time on the owner's key, so the
// process wide cap applies whatever address a client claims.
const HOURLY_AUDITS = 100;
const CLIENT_AUDITS = 10;
const CLIENT_WINDOW_MS = 10 * 60_000;
const SAME_PAGE_WINDOW_MS = 60_000;

/** Slice 2: URL plus target in, full audit with score and fixes out. */
export async function POST(request: Request) {
  let body: { url?: unknown; target?: unknown };
  try {
    body = (await request.json()) as { url?: unknown; target?: unknown };
  } catch {
    return NextResponse.json({ error: "Send a JSON body with url and target." }, { status: 400 });
  }

  const rawUrl = typeof body.url === "string" ? body.url : "";
  const target = typeof body.target === "string" ? body.target.trim() : "";

  if (!target) {
    return NextResponse.json(
      { error: "Add the question or keyword you want the page to win." },
      { status: 400 },
    );
  }

  if (target.length > 300) {
    return NextResponse.json({ error: "Keep the target under 300 characters." }, { status: 400 });
  }

  let url: string;
  try {
    url = (await toFetchableUrl(rawUrl)).toString();
  } catch (error) {
    return badUrl(error);
  }

  const overall = takeToken("audit:all", HOURLY_AUDITS, 60 * 60_000);
  if (!overall.allowed) {
    return tooMany(
      overall.retryAfterSeconds,
      "The auditor is at its hourly limit. Try again a little later.",
    );
  }

  const perClient = takeToken(clientKey(request, "audit"), CLIENT_AUDITS, CLIENT_WINDOW_MS);
  if (!perClient.allowed) {
    return tooMany(
      perClient.retryAfterSeconds,
      "That is a lot of audits in a short time. Try again in a few minutes.",
    );
  }

  // A repeat of the same page and target is free: no fetch, no model call.
  const cacheKey = auditCacheKey(url, target);
  const cached = readCachedAudit(cacheKey);
  if (cached) {
    return NextResponse.json({ ...cached, cached: true });
  }

  const samePage = takeToken(`audit:${url}`, 1, SAME_PAGE_WINDOW_MS);
  if (!samePage.allowed) {
    return tooMany(
      samePage.retryAfterSeconds,
      "That page was just audited. Try again in a minute, or audit another page.",
    );
  }

  try {
    const result = await runAudit(url, target);
    writeCachedAudit(cacheKey, result);
    return NextResponse.json(result);
  } catch (error) {
    const message = error instanceof Error ? error.message : "The audit failed.";
    return NextResponse.json({ error: message, url }, { status: 502 });
  }
}

function badUrl(error: unknown) {
  const message = error instanceof Error ? error.message : "That URL cannot be audited.";
  return NextResponse.json({ error: message }, { status: 400 });
}

function tooMany(retryAfterSeconds: number, error: string) {
  return NextResponse.json(
    { error },
    { status: 429, headers: { "retry-after": String(retryAfterSeconds) } },
  );
}
