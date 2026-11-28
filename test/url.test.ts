import assert from "node:assert/strict";
import test from "node:test";

import { toFetchableUrl } from "../lib/url";

const PRIVATE = "That address is on a private network, so it cannot be audited.";

const blockedTargets = [
  "http://127.0.0.1/",
  "http://127.9.9.9/page",
  "http://localhost:3000/",
  "http://[::1]/",
  "http://[::ffff:127.0.0.1]/",
  "http://[::ffff:7f00:1]/",
  "http://2130706433/",
  "http://0x7f000001/",
  "http://169.254.169.254/latest/meta-data/",
  "http://[::ffff:169.254.169.254]/",
  "http://10.0.0.5/",
  "http://192.168.1.1/",
  "http://172.16.0.1/",
  "http://100.64.0.1/",
  "http://[fd00::1]/",
  "http://[fe80::1]/",
];

for (const target of blockedTargets) {
  test(`refuses ${target}`, async () => {
    await assert.rejects(() => toFetchableUrl(target), { message: PRIVATE });
  });
}

test("accepts a public name and assumes https", async () => {
  const url = await toFetchableUrl("example.com/path");
  assert.equal(url.protocol, "https:");
  assert.equal(url.hostname, "example.com");
});

test("accepts a public address literal", async () => {
  const url = await toFetchableUrl("http://93.184.216.34/");
  assert.equal(url.toString(), "http://93.184.216.34/");
});

test("refuses a scheme other than http or https", async () => {
  await assert.rejects(() => toFetchableUrl("ftp://example.com/"), {
    message: "Only http and https pages can be audited.",
  });
});
