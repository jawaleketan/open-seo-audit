import { NextResponse } from "next/server";
import { runSiteAudit } from "@/lib/site-audit";
import { auditCacheKey, readCachedAudit, writeCachedAudit } from "@/lib/audit-cache";
import { clientKey, takeToken } from "@/lib/rate-limit";
import { toFetchableUrl } from "@/lib/url";
import type { SiteAuditResult } from "@/lib/types";

export const runtime = "nodejs";
export const maxDuration = 300;

const HOURLY_AUDITS = 20;
const CLIENT_AUDITS = 4;
const CLIENT_WINDOW_MS = 10 * 60_000;
const SAME_SITE_WINDOW_MS = 5 * 60_000;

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
      { error: "Add the question or keyword you want the site to win." },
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
    const message = error instanceof Error ? error.message : "That URL cannot be audited.";
    return NextResponse.json({ error: message }, { status: 400 });
  }

  const overall = takeToken("site-audit:all", HOURLY_AUDITS, 60 * 60_000);
  if (!overall.allowed) {
    return tooMany(overall.retryAfterSeconds, "The auditor is at its hourly limit. Try again a little later.");
  }

  const perClient = takeToken(clientKey(request, "site-audit"), CLIENT_AUDITS, CLIENT_WINDOW_MS);
  if (!perClient.allowed) {
    return tooMany(perClient.retryAfterSeconds, "That is a lot of site audits in a short time. Try again in a few minutes.");
  }

  const cacheKey = auditCacheKey(`site:${url}`, target);
  const cached = readCachedAudit(cacheKey) as SiteAuditResult | null;
  if (cached) {
    return NextResponse.json({ ...cached, cached: true });
  }

  const sameSite = takeToken(`site-audit:${url}`, 1, SAME_SITE_WINDOW_MS);
  if (!sameSite.allowed) {
    return tooMany(sameSite.retryAfterSeconds, "That site was just audited. Try again in a few minutes.");
  }

  try {
    const result = await runSiteAudit(url, target);
    writeCachedAudit(cacheKey, result);
    return NextResponse.json(result);
  } catch (error) {
    const message = error instanceof Error ? error.message : "The site audit failed.";
    return NextResponse.json({ error: message, url }, { status: 502 });
  }
}

function tooMany(retryAfterSeconds: number, error: string) {
  return NextResponse.json(
    { error },
    { status: 429, headers: { "retry-after": String(retryAfterSeconds) } },
  );
}