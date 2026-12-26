import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { onRequestGet } from "../functions/svg/[owner]/[repo].js";
import timeline from "../timeline.js";

const markdown = readFileSync(new URL("../COLOPHON.md", import.meta.url), "utf8");

async function request(status, query = "", owner = "example", repo = "demo") {
  const response = await onRequestGet({
    request: new Request("https://colophon.md/svg/example/demo" + query),
    params: { owner, repo },
  });
  assert.equal(response.status, status);
  const headers = response.headers;
  assert.equal(headers.get("Content-Type"), "image/svg+xml; charset=utf-8");
  assert.equal(headers.get("X-Content-Type-Options"), "nosniff");
  assert.match(headers.get("Content-Security-Policy"), /default-src 'none'.*frame-ancestors 'none'/);
  assert.equal(headers.get("Access-Control-Allow-Origin"), "*");
  const svg = await response.text();
  if (status !== 200) assert.match(svg, /role="img" aria-label="[^"]+"/);
  return svg;
}

test("live SVG honors branch, path, origins, spacing, milestones and theme", async t => {
  const fetch = t.mock.method(globalThis, "fetch", async () => new Response(markdown));
  const svg = await request(200,
    "?branch=docs/next&path=docs/Credits.md&origins=1&spacing=even&milestones=0&theme=dark",
    "example", "demo.svg");
  assert.deepEqual(fetch.mock.calls.map(call => call.arguments[0]), [
    "https://raw.githubusercontent.com/example/demo/docs/next/docs/Credits.md",
  ]);
  const parsed = timeline.parseColophon(markdown, { includeOrigins: true });
  assert.equal(svg, timeline.renderTimelineSVG(parsed, {
    theme: "dark", spacing: "even", showMilestones: false,
  }));
});

test("missing HEAD falls back to main, unknown parameters use defaults", async t => {
  const fetch = t.mock.method(globalThis, "fetch", async url =>
    url.endsWith("/main/COLOPHON.md") ? new Response(markdown) : new Response("", { status: 404 }));
  const svg = await request(200, "?theme=other&spacing=other");
  assert.equal(fetch.mock.callCount(), 2);
  assert.equal(svg, timeline.renderTimelineSVG(timeline.parseColophon(markdown)));
});

test("invalid names, refs and non-Markdown paths never reach GitHub", async t => {
  const fetch = t.mock.method(globalThis, "fetch", async () => new Response(""));
  for (const query of ["?branch=.", "?branch=/bad", "?path=../file.md", "?path=/file.md", "?path=file.html"]) {
    await request(400, query);
  }
  await request(400, "", ".");
  await request(400, "", "example", "bad/name");
  assert.equal(fetch.mock.callCount(), 0);
});

test("missing, empty and oversized sources return labeled error SVGs", async t => {
  const fetch = t.mock.method(globalThis, "fetch", async () => new Response("", { status: 404 }));
  await request(404);
  assert.equal(fetch.mock.callCount(), 3);
  fetch.mock.mockImplementation(async () => new Response(""));
  await request(422);
  fetch.mock.mockImplementation(async () => new Response("é".repeat(131073)));
  await request(413);
});
