"""Offline checks for the static site, published examples and rendered SVG."""
import hashlib
import json
import re
import subprocess
import unittest
import xml.etree.ElementTree as ET
from collections import Counter
from datetime import date
from html import unescape
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import parse_qs, unquote, urljoin, urlsplit

ROOT = Path(__file__).resolve().parents[1]
SITE = "https://colophon.md/"
SVG = "{http://www.w3.org/2000/svg}"
VOID = set("area base br col embed hr img input link meta param source track wbr".split())
SLUG = r"[\w.-]+/[\w.-]+"


def read(name):
    return (ROOT / name).read_text(encoding="utf-8")


class Page(HTMLParser):
    """Check the site's explicit closing tags before a browser can repair them."""

    def __init__(self, name):
        super().__init__()
        self.name = name
        self.tags = Counter()
        self.stack = []
        self.ids = set()
        self.refs = set()
        self.links = []
        self.charts = []
        self.feed(read(name))
        self.close()
        self.check(not self.stack, f"unclosed elements {self.stack}")

    def check(self, ok, reason):
        if not ok:
            raise AssertionError(f"{self.name}:{self.getpos()[0]}: {reason}")

    def handle_starttag(self, tag, attrs):
        a = dict(attrs)
        self.check(len(attrs) == len(a), f"duplicate attribute on {tag}")
        self.tags[tag] += 1
        if tag not in VOID:
            self.stack.append(tag)
        if "id" in a:
            key = a["id"]
            self.check(key and not re.search(r"\s", key) and key not in self.ids, f"bad id {key}")
            self.ids.add(key)
        for attr in ("aria-labelledby", "aria-describedby", "aria-controls", "for"):
            self.refs.update(a.get(attr, "").split())
        for attr in ("href", "src"):
            if attr in a:
                self.links.append(a[attr])
        if "srcset" in a:
            self.links.extend(item.strip().split()[0] for item in a["srcset"].split(","))
        if a.get("property") in ("og:url", "og:image"):
            self.links.append(a["content"])
        if a.get("target", "").lower() == "_blank":
            self.check("noopener" in a.get("rel", "").lower().split(), "missing rel=noopener")
        if tag == "html":
            self.check(a.get("lang") == "en", "missing page language")
        if tag == "script":
            self.check(a.get("src"), "inline script would be blocked by CSP")
        self.check(not any(key.startswith("on") for key in a), "inline event handler")
        if tag == "img":
            self.check("alt" in a, "missing alt")
        if tag == "svg":
            self.check(a.get("aria-hidden") == "true" or a.get("aria-label"), "unnamed SVG")
            if a.get("class") == "timeline":
                self.charts.append([])
        if a.get("class") == "pt":
            self.check(a.get("tabindex") == "0" and a.get("aria-label"), "inaccessible point")
            self.charts[-1].append(a)

    def handle_startendtag(self, tag, attrs):
        self.handle_starttag(tag, attrs)
        if tag not in VOID:
            self.handle_endtag(tag)

    def handle_endtag(self, tag):
        self.check(self.stack and self.stack[-1] == tag, f"unexpected </{tag}> inside {self.stack}")
        self.stack.pop()


class SiteTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.pages = {p.name: Page(p.name) for p in ROOT.glob("*.html")}
        cls.docs = [p.relative_to(ROOT).as_posix() for pattern in ("*.md", "v1.3/*.md")
                    for p in ROOT.glob(pattern)]

    def test_structure_and_references(self):
        for name, page in self.pages.items():
            self.assertTrue(read(name).lower().startswith("<!doctype html>"), name)
            for tag in ("html", "head", "title", "body", "main", "h1"):
                self.assertEqual(page.tags[tag], 1, f"{name}: {tag}")
            self.assertFalse(page.refs - page.ids, (name, page.refs - page.ids))
            for script in re.findall(r'<script[^>]+src="([^"?]+)', read(name)):
                if not script.startswith("https:"):
                    ids = set(re.findall(r'getElementById\("([^"]+)"\)', read(script)))
                    self.assertFalse(ids - page.ids, (script, ids - page.ids))

    def check_link(self, source, href):
        note = f"{source} -> {href}"
        self.assertTrue(href and href.strip() not in ("", "#"), note)
        url = urlsplit(urljoin(SITE + source, href))
        self.assertIn(url.scheme, ("https", "mailto"), note)
        if url.hostname != "colophon.md":
            return
        path = unquote(url.path).lstrip("/") or "index.html"
        if path.startswith("svg/"):
            self.assertRegex(path, rf"^svg/{SLUG}$", note)
            self.assertTrue((ROOT / "functions/svg/[owner]/[repo].js").is_file())
            return
        if path + ".html" in self.pages:
            path += ".html"
        params = parse_qs(url.query, keep_blank_values=True)
        if path == "timeline.html" and "repo" in params:
            self.assertRegex(params["repo"][0], rf"^{SLUG}$", note)
        self.assertNotIn("..", Path(path).parts, note)
        self.assertTrue((ROOT / path).is_file(), note)
        if url.fragment:
            if path in self.pages:
                anchors = self.pages[path].ids
            else:
                headings = re.findall(r"^#+ (.+)$", read(path), re.M)
                anchors = {re.sub(r"[^\w -]", "", h.lower()).replace(" ", "-") for h in headings}
            self.assertIn(unquote(url.fragment), anchors, note)

    def test_internal_links_and_assets(self):
        for name, page in self.pages.items():
            for href in page.links:
                self.check_link(name, href)
        for name in [*self.pages, "site.css"]:
            for href in re.findall(r"""url\(['"]?([^'")]+)""", read(name)):
                self.check_link(name, href)
        for name in ("generator.js", "index.js"):
            for href in re.findall(r'new URL\("([^"]+)", location.href\)', read(name)):
                self.check_link(name, href)
        for name in self.docs:
            doc = read(name)
            links = re.findall(r"\]\(([^\s)]+)\)", doc)
            links += re.findall(r'(?:href|src|srcset)="([^"]+)"', doc)
            links += re.findall(r"""https://colophon\.md/[^\s<>"`)]+""", doc)
            for link in links:
                self.check_link(name, unescape(link).rstrip(".,"))

    def test_text_contrast(self):
        # SVG labels and form errors also use the small-text palette.
        def luminance(color):
            values = [c / 255 for c in bytes.fromhex(color)]
            linear = [c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4 for c in values]
            return sum(c * w for c, w in zip(linear, (0.2126, 0.7152, 0.0722)))

        for name in self.pages:
            palettes = re.findall(r"(?::root|\.stage\[data-preview-theme)[^{]*\{([^}]*--paper:[^}]+)\}", read(name))
            self.assertGreaterEqual(len(palettes), 2, name)
            for palette in palettes:
                colors = dict(re.findall(r"--([\w-]+):\s*#([\da-fA-F]{6})", palette))
                for key in ("ink", "muted", "gilt", "cloth-ink", "cloth-muted", "gilt-on-cloth"):
                    if "cloth" in key and key not in colors:
                        continue
                    background = colors["cloth" if "cloth" in key else "paper"]
                    dark, light = sorted(map(luminance, (colors[key], background)))
                    self.assertGreaterEqual((light + 0.05) / (dark + 0.05), 4.5, (name, key, background))

    def test_headers(self):
        rules = {block.splitlines()[0]: block for block in read("_headers").strip().split("\n\n")}
        for header in ("X-Content-Type-Options: nosniff", "X-Frame-Options: DENY",
                       "Referrer-Policy:", "Permissions-Policy:", "frame-ancestors 'none'",
                       "object-src 'none'", "base-uri 'none'", "https://raw.githubusercontent.com"):
            self.assertIn(header, rules["/*"])
        self.assertRegex(rules["/*"], r"script-src 'self' https://www\.googletagmanager\.com;")
        for doc in self.docs:
            rule = rules["/v1.3/*" if doc.startswith("v1.3/") else "/" + doc]
            self.assertIn("Content-Type: text/plain; charset=utf-8", rule)
        self.assertIn("max-age=31536000, immutable", rules["/v1.3/*"])
        self.assertIn("Access-Control-Allow-Origin: *", rules["/v1.3/*"])

    def test_pinned_snapshot(self):
        hashes = re.findall(r"^([a-f0-9]{64})  (v1\.3/\S+)$", read("CHANGELOG.md"), re.M)
        self.assertEqual(len(hashes), 4)
        self.assertEqual({p for _, p in hashes}, {p for p in self.docs if p.startswith("v1.3/")})
        for digest, path in hashes:
            self.assertEqual(hashlib.sha256((ROOT / path).read_bytes()).hexdigest(), digest, path)

    def test_template_and_snippet(self):
        for prefix in ("", "v1.3/"):
            instructions = read(prefix + "instructions.md")
            template = instructions.split("## Template\n\n```markdown\n")[1].split("```")[0]
            self.assertEqual(template, read(prefix + "template.md"))
        snippet = read("instructions.md").split("```markdown\n## Colophon\n")[1].split("```")[0]
        snippet = "## Colophon\n" + snippet
        self.assertTrue(read("AGENTS.md").rstrip().endswith(snippet.rstrip()))
        self.assertIn(snippet, read("SKILL.md"))
        self.assertIn('<pre id="snippet-text">' + snippet.rstrip() + "</pre>", read("index.html"))
        self.assertIn("Read https://colophon.md/v1.3/instructions.md", read("index.html"))

    def test_history_and_sample(self):
        sample = read("generator.js").split("const SAMPLE_MD = `")[1].split("`;")[0]
        header = "Date|Builder|Role|Surface|Model / mode|Contribution|Evidence".split("|")

        def check_history(doc):
            self.assertIn("| Convention | [COLOPHON.md](https://colophon.md) v1.3 |", doc)
            directed = re.search(r"^\| Directed by \| (.+) \|$", doc, re.M)
            self.assertIsNotNone(directed)
            self.assertNotIn(directed[1].strip().lower(), ("", "none"))
            self.assertRegex(doc.split("## Builder history")[0], r"\| Era \| [^|]*\(UTC\) \|")
            history = doc.split("## Builder history (newest first)")[1].split("\n## ")[0]
            rows = [[c.strip() for c in re.split(r"(?<!\\)\|", line.strip("|"))]
                    for line in history.splitlines() if line.startswith("|")]
            self.assertEqual(rows[0], header)
            dates = []
            for row in rows[2:]:
                self.assertEqual(len(row), len(header), row)
                if not row[0].startswith("Before "):
                    dates.append(date.fromisoformat(row[0]))
            self.assertTrue(dates)
            self.assertEqual(dates, sorted(dates, reverse=True))
            return rows[2:]

        check_history(read("COLOPHON.md"))
        sample_rows = check_history(sample)
        html = read("index.html").split('id="sample-rows"')[1].split("</table>")[0]
        table = [re.findall(r"<td>(.*?)</td>", tr) for tr in re.findall(r"<tr>(.*?)</tr>", html)]
        self.assertEqual(re.findall(r'<th scope="col">(.*?)</th>', html), header)
        self.assertEqual(table[1:], sample_rows)
        points = self.pages["index.html"].charts[1]
        self.assertEqual(len(points), len(sample_rows))
        for point, row in zip(points, reversed(sample_rows)):
            day = date.fromisoformat(row[0])
            self.assertEqual(point["data-when"], f"{day:%b} {day.day}")
            for key, value in zip(("who", "role", "where", "model", "what"), row[1:6]):
                self.assertEqual(point["data-" + key].lower(), value.lower())

    def test_svg_assets_and_generator(self):
        data = subprocess.check_output(["node", "-e", """
          const { parseColophon, renderTimelineSVG } = require('./timeline.js');
          const parsed = parseColophon(require('fs').readFileSync('COLOPHON.md', 'utf8'), {includeOrigins:true});
          const charts = [];
          for (const theme of ['light', 'dark', 'transparent']) {
            for (const standalone of [true, false]) charts.push(renderTimelineSVG(parsed, {theme, standalone}));
          }
          console.log(JSON.stringify([parsed.events.length, charts]));
        """], cwd=ROOT)
        count, charts = json.loads(data)
        self.assertGreater(count, 0)
        for source in [*charts, read("colophon-timeline.svg"), read("favicon.svg")]:
            root = ET.fromstring(source)
            self.assertEqual(root.tag, SVG + "svg")
            x, y, width, height = map(float, root.attrib["viewBox"].split())
            self.assertTrue(width > 0 and height > 0)
            self.assertNotRegex(source, r"NaN|Infinity|undefined")
            ids = [el.get("id") for el in root.iter() if el.get("id")]
            self.assertEqual(len(ids), len(set(ids)))
            for el in root.iter():
                self.assertNotIn(el.tag, (SVG + "script", SVG + "foreignObject"))
                self.assertFalse(any(k.lower().startswith("on") for k in el.attrib))
            if root.get("class") != "timeline":
                self.assertTrue(root.get("aria-label"))
                continue
            for attr in ("aria-labelledby", "aria-describedby"):
                if attr == "aria-labelledby" and root.get("aria-label"):
                    continue
                target = root.find(f".//*[@id='{root.attrib[attr]}']")
                self.assertTrue(target is not None and target.text.strip())
            marks = root.findall(SVG + "g")
            if source in charts:
                self.assertEqual(len(marks), count)
            else:
                launch = self.pages["index.html"].charts[0]
                self.assertEqual(len(marks), len(launch))
                for mark, point in zip(marks, launch):
                    self.assertIn(point["data-when"], mark.findtext(SVG + "title"))
                    self.assertIn(point["data-what"], mark.findtext(SVG + "title"))
            for mark in marks:
                self.assertEqual(mark.get("role"), "img")
                self.assertTrue(mark.get("aria-label") or mark.findtext(SVG + "title"))


if __name__ == "__main__":
    unittest.main()
