import { NextResponse } from "next/server";
import { parsePage } from "@/lib/page-parser";
import { clientKey, takeToken } from "@/lib/rate-limit";
import { readRobots } from "@/lib/site-files";
import { toFetchableUrl } from "@/lib/url";

export const runtime = "nodejs";

// No model call here, so the cap only protects the network and the server.
const PARSES_PER_CLIENT = 30;
const CLIENT_WINDOW_MS = 10 * 60_000;

/** Slice 1: URL in, raw title, headings, and robots status out. */
export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const raw = searchParams.get("url") ?? "";

  let url: string;
  try {
    url = (await toFetchableUrl(raw)).toString();
  } catch (error) {
    const message = error instanceof Error ? error.message : "That URL cannot be audited.";
    return NextResponse.json({ error: message }, { status: 400 });
  }

  const perClient = takeToken(clientKey(request, "parse"), PARSES_PER_CLIENT, CLIENT_WINDOW_MS);
  if (!perClient.allowed) {
    return NextResponse.json(
      { error: "That is a lot of requests in a short time. Try again in a few minutes." },
      { status: 429, headers: { "retry-after": String(perClient.retryAfterSeconds) } },
    );
  }

  try {
    const [page, robots] = await Promise.all([parsePage(url), readRobots(url)]);
    return NextResponse.json({
      requestedUrl: raw,
      url: page.url,
      title: page.title,
      description: page.description,
      h1Count: page.h1Count,
      headings: page.headings,
      jsonLdTypes: page.jsonLdTypes,
      wordCount: page.wordCount,
      unreadable: page.unreadable,
      robots,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "The page could not be fetched.";
    return NextResponse.json({ error: message, url }, { status: 502 });
  }
}
