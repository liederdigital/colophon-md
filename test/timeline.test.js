const { test } = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { join } = require("node:path");
const {
  compareVersions, embedAlt, normalizeBuilder, parseColophon, parseRepoSlug, renderTimelineSVG,
} = require("../timeline.js");

const read = (file) => readFileSync(join(__dirname, "..", file), "utf8");
const history = `## Builder history (newest first)

| Date | Builder | Role | Surface | Model / mode | Contribution | Evidence |
|---|---|---|---|---|---|---|`;
const snapshot = `## Snapshot

| | |
|---|---|
| Project | **Garden**: planting guide |
| Convention | [COLOPHON.md](https://colophon.md) v1.3 |
| Directed by | Pat |
| Era | 2024-01-01 to 2024-12-31 (UTC) |`;

function parseRows(...rows) {
  return parseColophon([snapshot, "", history, ...rows].join("\n"));
}

function eventOn(date) {
  return parseRows(`| ${date} | Tool |`).events[0];
}

test("accepts repository slugs and GitHub links with queries, fragments or subpages", () => {
  for (const value of [
    " org/repo ", "org/repo.git/", "https://github.com/org/repo/",
    "github.com/org/repo?tab=readme-ov-file", "https://github.com/org/repo#readme",
    "https://github.com/org/repo.git/", "https://github.com/org/repo/tree/main",
  ]) {
    assert.equal(parseRepoSlug(value), "org/repo", value);
  }
  for (const value of [
    "", "org/", "/repo", "org/../repo", "org/repo name", "org/" + "x".repeat(101),
    "https://othergithub.com/org/repo", "https://github.com/org/name\\part",
    'https://github.com/org/na"me', "https://github.com/org/<name>",
  ]) {
    assert.equal(parseRepoSlug(value), null, value);
  }
});

test("escapes project names for HTML and Markdown embeds", () => {
  const name = 'A & B [new] <"demo">';
  assert.equal(embedAlt(name, "picture"), "Timeline of how A &amp; B [new] &lt;&quot;demo&quot;&gt; was made");
  assert.equal(embedAlt(name, "md"), "Timeline of how A &amp; B \\[new\\] &lt;&quot;demo&quot;&gt; was made");
});

test("reads the current format, escaped pipes, markup and Windows line endings", () => {
  const parsed = parseColophon([
    snapshot, "", history,
    "| 2024-02-29 | Pat | Approved | Web | Not applicable | Released v1.0 | Tag v1.0 |",
    "| 2024-02-28 | A collaborator, using Tool | Reviewed | CLI | M | Checked *one* \\| `two` | [PR](https://example.org) |",
  ].join("\r\n"));
  assert.equal(parsed.project, "Garden");
  assert.equal(parsed.specVersion, "1.3");
  assert.equal(parsed.hasConventionRow, true);
  assert.equal(parsed.timezone, "UTC");
  assert.deepEqual(parsed.warnings, []);
  assert.deepEqual(parsed.checks, []);
  assert.deepEqual(parsed.lanes, ["Tool", "Pat"]);
  assert.deepEqual(parsed.events.map((e) => e.kind), ["reviewed", "approved"]);
  const [review, release] = parsed.events;
  assert.equal(review.contribution, "Checked one | two");
  assert.equal(review.surface, "CLI");
  assert.equal(review.model, "M");
  assert.equal(review.evidence, "PR");
  assert.equal(release.milestone, "v1.0");
});

test("supports older columns and version information in Evidence limits", () => {
  const parsed = parseColophon(`# Work log
When | Who | Action | Where | What happened | Proof
:---|---|---|---|---|---:
2025-05-02 | Bot | Reviewed and built | Desktop | Updated examples | PR 5

## Evidence limits
Dates use America/Denver. COLOPHON.md instructions version 1.2.4.`);
  assert.equal(parsed.specVersion, "1.2.4");
  assert.equal(parsed.hasConventionRow, false);
  assert.equal(parsed.timezone, "America/Denver");
  const [event] = parsed.events;
  assert.equal(event.source, "fallback");
  assert.equal(event.kind, "built");
  assert.equal(event.surface, "Desktop");
  assert.equal(event.contribution, "Updated examples");
  assert.equal(event.evidence, "PR 5");
  assert.equal(event.model, "Unknown");
  assert.ok(compareVersions("1.2.10", "1.2.4") > 0);
  assert.equal(compareVersions("1.3", "1.3.0"), 0);
});

test("empty, incomplete and template files produce no chart", () => {
  for (const input of [null, undefined, "", "## Builder history\nDate | Builder", "Date | Builder\ninvalid | divider", read("template.md")]) {
    const parsed = parseColophon(input);
    assert.deepEqual(parsed.events, []);
    assert.equal(renderTimelineSVG(parsed), "");
    assert.ok(parsed.checks.some((c) => c.includes("Directed by")));
  }
  assert.ok(parseColophon(read("template.md")).checks.some((c) => c.includes("placeholder")));
});

test("reads multiple tables and year subsections up to the next peer heading", () => {
  const parsed = parseColophon(`${history}
| 2026-03-02 | First |

When | Who
--- | ---
2026-02-02 | Second

### 2025
Date | Builder
--- | ---
Feb 3 | Third

#### Earlier
Date | Builder
--- | ---
2025-01-01 | Fourth

## Appendix
Date | Builder
--- | ---
2020-10-10 | Other`);
  assert.deepEqual(parsed.events.map((e) => e.lane), ["Fourth", "Third", "Second", "First"]);
  assert.equal(parsed.events[1].ms, Date.UTC(2025, 1, 3, 12));
  assert.ok(parsed.events.every((e) => e.source === "history"));
  assert.deepEqual(parsed.warnings, []);
});

test("warns on an incomplete history table and skips fenced examples", () => {
  const parsed = parseColophon(`## Builder history
Builder | Role
--- | ---
Draft | Built

\`\`\`md
Date | Builder
--- | ---
2024-02-02 | Example
\`\`\`

Date | Builder
--- | ---
2024-02-03 | Actual`);
  assert.deepEqual(parsed.lanes, ["Actual"]);
  assert.match(parsed.warnings.join(" "), /table/i);
});

test("Origins are opt-in and only replace an unknown prehistory when present", () => {
  const before = history + "\n| Before 2024-01-01 | Unknown |";
  const origins = "## Origins\nDate | Who\n---|---\n2023-12-03 | Designer";
  assert.deepEqual(parseColophon(origins).events, []);
  const opts = { includeOrigins: true };
  assert.equal(parseColophon(before, opts).events.length, 1);
  assert.equal(parseColophon(before + "\n\n## Origins\nDate | Who\n---|---", opts).events.length, 1);
  const doc = before + "\n\n" + origins;
  assert.deepEqual(parseColophon(doc).lanes, ["Unknown"]);
  const parsed = parseColophon(doc, opts);
  assert.equal(parsed.hasOrigins, true);
  assert.deepEqual(parsed.lanes, ["Designer"]);
  assert.equal(parsed.events[0].source, "origins");
});

test("keeps tied and undated rows in order and flags reversed calendar days", () => {
  const parsed = parseRows(
    "| 2024-05-01 | A1 |", "| 2024-05-03 | B |", "| Unknown | |",
    "| 2024-05-01 | A2 |", "| 2024-05-01 | A3 |"
  );
  assert.deepEqual(parsed.events.map((e) => e.lane), ["A3", "A2", "A1", "Unknown", "B"]);
  assert.ok(parsed.checks.some((c) => /out-of-order/.test(c)));
  assert.deepEqual(parseRows("| 2024-05-01 08:00 | B |", "| 2024-05-01 09:00 | C |").checks, []);
});

test("interpolates undated runs and renders dense histories without losing marks", () => {
  const rows = Array.from({ length: 400 }, (_, i) => `| | Tool ${i % 3} | Built | CLI | M | Step ${i} |`);
  const parsed = parseRows(
    "| | Last |", "| 2024-02-02 | Beta |", ...rows, "| 2024-01-01 | Alpha |", "| | First |"
  );
  assert.deepEqual(parsed.events.slice(0, 2).map((e) => e.lane), ["First", "Alpha"]);
  assert.deepEqual(parsed.events.slice(-2).map((e) => e.lane), ["Beta", "Last"]);
  assert.equal(parsed.events[2].contribution, "Step 399");
  for (const standalone of [true, false]) {
    const svg = renderTimelineSVG(parsed, { standalone });
    assert.equal((svg.match(/<g[ >]/g) || []).length, rows.length + 4);
    assert.doesNotMatch(svg, /NaN|Infinity|undefined/);
  }
});

test("preserves unfinished text alongside valid links and images", () => {
  const note = "See [draft](https://example.org/notes_(draft)) and ![plot](chart.svg), then [finish this";
  const parsed = parseRows(`| 2024-04-02 | Bot | Built | CLI | M | ${note} |`);
  assert.equal(parsed.events[0].contribution, "See draft and plot, then [finish this");
});

test("normalizes builder names without treating parts of words as people", () => {
  assert.equal(normalizeBuilder('Committed under a "Cursor Agent" Git identity'), "Cursor");
  assert.equal(normalizeBuilder("A Grok Bot, directed by Pat"), "Grok bot");
  assert.equal(normalizeBuilder(""), "Unknown");
  const parsed = parseRows("| 2024-07-03 | Pat |", "| 2024-07-02 | Bot |", "| 2024-07-01 | Patchwork AI |");
  assert.deepEqual(parsed.lanes, ["Patchwork AI", "Bot", "Pat"]);
});

test("checks local paths without warning about links or code examples", () => {
  const link = "https://example.org/home/docs";
  assert.deepEqual(parseRows(`| 2024-01-01 | Tool | Built | Web | M | See ${link} |`).checks, []);
  const parsed = parseColophon(snapshot + "\n\n`/home/example-dev/project`");
  assert.ok(parsed.checks.some((c) => c.includes("local path")));
  assert.deepEqual(parseColophon(snapshot + "\n\n```\n/home/example-dev/project\n```").checks, []);
});

test("reads ISO, day-first, month-first and approximate month dates in UTC", () => {
  for (const [input, ms, approximate = false] of [
    ["2024-02-29", Date.UTC(2024, 1, 29, 12)],
    ["2024-08-01T00:05", Date.UTC(2024, 7, 1, 0, 5)],
    ["30 October 2026", Date.UTC(2026, 9, 30, 12)],
    ["30 October", Date.UTC(2024, 9, 30, 12)],
    ["October 30th, 2026", Date.UTC(2026, 9, 30, 12)],
    ["Oct. 30, 2026 12:15 AM", Date.UTC(2026, 9, 30, 0, 15)],
    ["Sep 28, 9:22 PM", Date.UTC(2024, 8, 28, 21, 22)],
    ["October 2026", Date.UTC(2026, 9, 1, 12), true],
    ["2024-05-03, evening", Date.UTC(2024, 4, 3, 20), true],
    ["Before 2024-01-01", Date.UTC(2023, 11, 31, 12), true],
    ["2024-05-01 to 2024-05-03", Date.UTC(2024, 4, 2, 12), true],
  ]) {
    const event = eventOn(input);
    assert.equal(event.ms, ms, input);
    assert.equal(event.approximate, approximate, input);
    assert.equal(event.isBefore, input.startsWith("Before"), input);
  }
});

test("uses the history year or Snapshot era instead of unrelated prose", () => {
  const intro = "Copyright 2001\n";
  const row = "\n| Oct 3 | Bot |";
  const mixed = parseColophon(intro + history + row + "\n| 2025-03-01 | Tool |");
  assert.equal(mixed.events.at(-1).ms, Date.UTC(2025, 9, 3, 12));
  const fromEra = parseColophon(intro + snapshot + "\n" + history + row);
  assert.equal(fromEra.events[0].ms, Date.UTC(2024, 9, 3, 12));
});

test("invalid dates and times warn and keep the row without rolling over", () => {
  for (const date of [
    "not dated", "2025-02-29", "2026-13-45", "2026-00-01", "2026-02-00",
    "2026-01-123", "Apr 31, 2026", "31 April 2026", "Jan 123",
    "2024-01-01T24:00", "2024-05-01 15:60", "Feb 29, 2024 13:10 PM", "Oct 30, 2026 9:xx",
  ]) {
    const parsed = parseRows(`| ${date} | Bot |`);
    assert.equal(parsed.events[0].ms, null, date);
    assert.equal(parsed.events[0].approximate, true, date);
    assert.match(parsed.warnings[0], /Could not parse date/, date);
  }
});

test("distinguishes releases and tags from upgrades, mentions and reviews", () => {
  for (const [what, evidence, role, expected] of [
    ["Shipped format v1.3", "", "Built", "v1.3"],
    ["Tagged version 2.4.1", "", "Released", "v2.4.1"],
    ["First stable build", "Tag v2.0", "Built", "v2.0"],
    ["Approved the launch", "", "Approved", "Launch"],
    ["Upgraded this colophon to COLOPHON.md v1.2.4", "", "Built", null],
    ["Updated this file to COLOPHON.md instructions version 1.2.4", "", "Built", null],
    ["Upgraded Node to v20.1", "", "Built", null],
    ["Tested version 3.2", "", "Built", null],
    ["Released v1.0", "Tag v1.0", "Reviewed", null],
  ]) {
    const parsed = parseRows(`| 2024-02-29 | Tool | ${role} | CLI | M | ${what} | ${evidence} |`);
    assert.equal(parsed.events[0].milestone, expected, what);
  }
});

test("keeps the newest of adjacent milestones and respects the display option", () => {
  const parsed = parseRows(
    "| 2024-06-02 | Tool | Built | CLI | M | Released v1.1 |",
    "| 2024-06-01 | Tool | Built | CLI | M | Released v1.0 |",
    "| 2024-01-01 | Tool |"
  );
  const svg = renderTimelineSVG(parsed);
  assert.match(svg, /class="tl-release-label"[^>]*>v1\.1</);
  assert.doesNotMatch(svg, /class="tl-release-label"[^>]*>v1\.0</);
  assert.doesNotMatch(renderTimelineSVG(parsed, { showMilestones: false }), /<text class="tl-release-label"/);
});

test("both SVG modes escape text, strip invalid XML characters and retain Unicode", () => {
  const parsed = parseRows('| 2024-01-02 | R&D | Built | Web | M | "A" < B & C\u0001 🌱 |');
  for (const standalone of [true, false]) {
    const svg = renderTimelineSVG(parsed, { standalone, spacing: "even" });
    assert.match(svg, /^<svg /);
    assert.match(svg, /R&amp;D/);
    assert.match(svg, /&quot;A&quot; &lt; B &amp; C 🌱/);
    assert.doesNotMatch(svg, /[\u0000-\u0008]|NaN|Infinity/);
  }
});

test("long names fit the label column while the full name remains available", () => {
  const name = "The somewhat unusually long name of a garden planning assistant";
  const parsed = parseRows(`| 2024-03-01 | ${name} |`);
  const svg = renderTimelineSVG(parsed);
  assert.match(svg, /<text class="tl-label"[^>]*>[^<]*…<\/text>/);
  assert.ok(svg.includes(name));
});

test("the repository colophon renders its launch and the v1.3 release together", () => {
  const parsed = parseColophon(read("COLOPHON.md"), { includeOrigins: true });
  assert.equal(parsed.project, "colophon-md");
  // Keep this chart's scale stable as new entries extend the timeline.
  const events = parsed.events.filter((e) => e.ms != null && e.ms < Date.UTC(2026, 11, 4));
  const svg = renderTimelineSVG({ ...parsed, events });
  assert.match(svg, /class="tl-release-label"[^>]*>Launch</);
  assert.match(svg, /class="tl-release-label"[^>]*>v1\.3</);
});

test("long chart titles keep their full accessible name without running off the SVG", () => {
  const parsed = parseRows("| 2024-03-01 | Builder |");
  const title = "How " + "a very long project name ".repeat(8) + "was made";
  const svg = renderTimelineSVG(parsed, { title });
  assert.ok(svg.includes('<title id="ct-title">' + title + '</title>'));
  assert.match(svg, /<text class="title"[^>]*>[^<]{1,66}…<\/text>/);
});
