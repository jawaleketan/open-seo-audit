import assert from "node:assert/strict";
import test, { type TestContext } from "node:test";

import { safeFetch } from "../lib/safe-fetch";

const PRIVATE = "That address is on a private network, so it cannot be audited.";

/** Replaces fetch with a scripted list of responses and records each target. */
function stubFetch(t: TestContext, responses: Response[]): string[] {
  const original = globalThis.fetch;
  const calls: string[] = [];
  globalThis.fetch = (async (input: string | URL | Request) => {
    calls.push(String(input));
    const response = responses.shift();
    if (!response) throw new Error(`unexpected fetch for ${String(input)}`);
    return response;
  }) as typeof fetch;
  t.after(() => {
    globalThis.fetch = original;
  });
  return calls;
}

function redirect(to: string): Response {
  return new Response(null, { status: 302, headers: { location: to } });
}

test("a redirect hop to a private address is refused", async (t) => {
  const calls = stubFetch(t, [redirect("http://127.0.0.1/admin")]);

  await assert.rejects(() => safeFetch("http://93.184.216.34/", { checkRobots: false }), {
    message: PRIVATE,
  });

  // The private target must never reach the network.
  assert.deepEqual(calls, ["http://93.184.216.34/"]);
});

test("a redirect hop to a public address is followed", async (t) => {
  const calls = stubFetch(t, [
    redirect("http://93.184.216.35/"),
    new Response("ok", { status: 200 }),
  ]);

  const response = await safeFetch("http://93.184.216.34/", { checkRobots: false });

  assert.equal(response.status, 200);
  assert.deepEqual(calls, ["http://93.184.216.34/", "http://93.184.216.35/"]);
});

test("a page the site disallows is never requested", async (t) => {
  const calls = stubFetch(t, [new Response("User-agent: *\nDisallow: /private\n", { status: 200 })]);

  await assert.rejects(() => safeFetch("http://93.184.216.40/private/report"), {
    name: "RobotsDisallowedError",
    message: /robots\.txt at http:\/\/93\.184\.216\.40\/robots\.txt disallows \/private\/report/,
  });

  // Only the rules were read; the page itself must never reach the network.
  assert.deepEqual(calls, ["http://93.184.216.40/robots.txt"]);
});

test("a page the site allows is fetched after the rules are read", async (t) => {
  const calls = stubFetch(t, [
    new Response("User-agent: *\nDisallow: /private\n", { status: 200 }),
    new Response("ok", { status: 200 }),
  ]);

  const response = await safeFetch("http://93.184.216.41/guide");

  assert.equal(response.status, 200);
  assert.deepEqual(calls, ["http://93.184.216.41/robots.txt", "http://93.184.216.41/guide"]);
});
