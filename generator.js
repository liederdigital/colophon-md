(() => {
  const { CURRENT_VERSION, MIN_COMPAT_VERSION, compareVersions, parseRepoSlug, embedAlt, parseColophon, renderTimelineSVG } = window.ColophonTimeline;

  const repoForm = document.getElementById("repo-form");
  const repoInput = document.getElementById("repo-input");
  const statusEl = document.getElementById("status");
  const mdInput = document.getElementById("md-input");
  const sourceStatus = document.getElementById("source-status");
  const fileInput = document.getElementById("file-input");
  const chartTitle = document.getElementById("chart-title");
  const chartMount = document.getElementById("chart-mount");
  const chartMeta = document.getElementById("chart-meta");
  const warningsEl = document.getElementById("warnings");
  const stage = document.getElementById("stage");
  const { confirmOn, writeClipboard, track, hideTip, listEvents } = window.ColophonSite;

  const optSpacing = document.getElementById("opt-spacing");
  const optTheme = document.getElementById("opt-theme");
  const optMilestones = document.getElementById("opt-milestones");
  const optOrigins = document.getElementById("opt-origins");
  const originsWrap = document.getElementById("origins-wrap");

  const btnDownload = document.getElementById("btn-download");
  const btnCopySvg = document.getElementById("btn-copy-svg");
  const btnCopyMd = document.getElementById("btn-copy-md");
  const liveEmbedEl = document.getElementById("live-embed");
  const liveEmbedCode = document.getElementById("live-embed-code");
  const btnCopyLive = document.getElementById("btn-copy-live");
  const btnFmtMd = document.getElementById("embed-fmt-md");
  const btnFmtPicture = document.getElementById("embed-fmt-picture");

  const SAMPLE_MD = `# Colophon

## Snapshot

| | |
|---|---|
| Project | acme-web: a sample web app |
| Convention | [COLOPHON.md](https://colophon.md) v1.3 |
| Review | Both, you and the coding agents |
| Directed by | You |
| Era | 2026-02-03 to 2026-09-10 (UTC) |

## Builder history (newest first)

| Date | Builder | Role | Surface | Model / mode | Contribution | Evidence |
|---|---|---|---|---|---|---|
| 2026-09-10 | You | Approved | github.com | Not applicable | Released v1.3 | Tag v1.3 |
| 2026-08-28 | Claude Code | Built | Terminal on a MacBook Pro | Sonnet 5.5 (from its commit trailer) | Faster checkout | PR #84 |
| 2026-07-24 | You | Approved | github.com | Not applicable | Released v1.2 | Tag v1.2 |
| 2026-07-18 | Claude Code | Reviewed | Terminal on a MacBook Pro | Opus 5.5 (from its commit trailer) | Reviewed the sign-up pull request | PR #61 |
| 2026-07-14 | A collaborator, using Codex | Built | Codex, on their laptop | GPT-6-Astra, high (shown by the tool) | New sign-up flow | PR #61 |
| 2026-06-05 | You | Approved | github.com | Not applicable | Released v1.1 | Tag v1.1 |
| 2026-06-02 | GitHub Copilot | Built | Chrome, on github.com | Unknown | Fixed the pricing table | PR #49 |
| 2026-05-14 | Claude Code | Built | Terminal on a MacBook Pro | Opus 5.5 (from its commit trailer) | Sharing | PR #42 |
| 2026-04-22 | Grok bot | Built | iPhone, through the GitHub command line | Unknown | Two copy changes, by voice | PR #31 |
| 2026-03-19 | You | Approved | github.com | Not applicable | Released v1.0 | Tag v1.0 |
| 2026-03-14 | Codex | Reviewed | Codex app on your Mac | GPT-6-Sol (shown by the tool) | Reviewed the billing pull request | PR #18 |
| 2026-03-10 | Claude Code | Built | Terminal on a MacBook Pro | Opus 5.5 (from its commit trailer) | Billing | PR #18 |
| 2026-02-24 | Google Antigravity | Built | Mac app | Gemini 4 Argon (shown by the tool) | Accounts | PR #9 |
| 2026-02-03 | Google Antigravity | Built | Mac app | Gemini 4 Argon (shown by the tool) | First version | Initial commits |
`;

  let currentParsed = null;
  let currentStandaloneSvg = "";
  let currentRepoSlug = null;
  let embedFormat = "md";

  function updateLiveEmbed() {
    if (!currentRepoSlug || !currentParsed) {
      liveEmbedEl.hidden = true;
      return;
    }
    const pageUrl = `https://colophon.md/timeline?repo=${currentRepoSlug}`;
    const alt = embedAlt(currentParsed.project, embedFormat);

    if (embedFormat === "picture") {
      const darkQs = new URLSearchParams();
      darkQs.set("theme", "dark");
      const lightQs = new URLSearchParams();
      if (optSpacing.value !== "time") {
        darkQs.set("spacing", optSpacing.value);
        lightQs.set("spacing", optSpacing.value);
      }
      if (!optMilestones.checked) {
        darkQs.set("milestones", "0");
        lightQs.set("milestones", "0");
      }
      if (optOrigins.checked) {
        darkQs.set("origins", "1");
        lightQs.set("origins", "1");
      }
      const base = `https://colophon.md/svg/${currentRepoSlug}`;
      const darkUrl = `${base}?${darkQs.toString()}`.replace(/&/g, "&amp;");
      const lightStr = lightQs.toString();
      const lightUrl = (lightStr ? `${base}?${lightStr}` : base).replace(/&/g, "&amp;");
      liveEmbedCode.textContent =
        `<a href="${pageUrl}"><picture>` +
        `<source media="(prefers-color-scheme: dark)" srcset="${darkUrl}">` +
        `<source media="(prefers-color-scheme: light)" srcset="${lightUrl}">` +
        `<img alt="${alt}" src="${lightUrl}">` +
        `</picture></a>`;
    } else {
      const qs = new URLSearchParams();
      if (optTheme.value !== "light") qs.set("theme", optTheme.value);
      if (optSpacing.value !== "time") qs.set("spacing", optSpacing.value);
      if (!optMilestones.checked) qs.set("milestones", "0");
      if (optOrigins.checked) qs.set("origins", "1");
      const qStr = qs.toString() ? `?${qs.toString()}` : "";
      const svgUrl = `https://colophon.md/svg/${currentRepoSlug}${qStr}`;
      liveEmbedCode.textContent = `[![${alt}](${svgUrl})](${pageUrl})`;
    }
    liveEmbedEl.hidden = false;
  }

  // Match system dark mode as initial SVG theme
  if (window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches) {
    optTheme.value = "dark";
    stage.dataset.previewTheme = "dark";
  }

  function say(msg, isError) {
    statusEl.textContent = msg;
    statusEl.classList.toggle("is-error", Boolean(isError));
  }

  async function copy(button, text, eventName) {
    const label = button.dataset.label || button.textContent;
    try {
      await writeClipboard(text);
      confirmOn(button);
      say(label.replace(/^Copy /, "") + " copied.");
      track(eventName);
    } catch {
      confirmOn(button, "Copy failed");
      say("Your browser blocked copying.", true);
    }
  }

  function render() {
    hideTip();
    document.getElementById("event-list").hidden = true;
    const md = mdInput.value;
    stage.dataset.previewTheme = optTheme.value;
    document.getElementById("theme-hint").hidden = optTheme.value !== "transparent";

    if (!md.trim()) {
      currentParsed = null;
      currentStandaloneSvg = "";
      originsWrap.hidden = true;
      liveEmbedEl.hidden = true;
      sourceStatus.textContent = "";
      chartTitle.textContent = "Timeline preview";
      chartMount.innerHTML = '<div class="empty-state">Paste a <code>COLOPHON.md</code> below or load an example above.</div>';
      chartMeta.textContent = "";
      warningsEl.hidden = true;
      btnDownload.disabled = btnCopySvg.disabled = btnCopyMd.disabled = true;
      return;
    }

    const parsed = parseColophon(md, { includeOrigins: optOrigins.checked });
    originsWrap.hidden = !parsed.hasOrigins;
    if (!parsed.hasOrigins) optOrigins.checked = false;

    if (parsed.events.length === 0) {
      currentParsed = null;
      currentStandaloneSvg = "";
      liveEmbedEl.hidden = true;
      sourceStatus.textContent = "No events found. Add a dated row under ## Builder history.";
      chartTitle.textContent = `How ${parsed.project} was made`;
      chartMount.innerHTML = '<div class="empty-state">No Builder history rows found yet. Add a Markdown table under <code>## Builder history</code>.</div>';
      chartMeta.textContent = "";
      warningsEl.hidden = true;
      btnDownload.disabled = btnCopySvg.disabled = btnCopyMd.disabled = true;
      return;
    }

    currentParsed = parsed;
    const opts = {
      spacing: optSpacing.value,
      theme: optTheme.value,
      showMilestones: optMilestones.checked,
    };

    const interactiveSvg = renderTimelineSVG(parsed, Object.assign({}, opts, { standalone: false }));
    currentStandaloneSvg = renderTimelineSVG(parsed, Object.assign({}, opts, { standalone: true }));

    chartTitle.textContent = `How ${parsed.project} was made`;
    chartMount.innerHTML = interactiveSvg;
    listEvents(chartMount);

    const parts = [
      `${parsed.events.length} ${parsed.events.length === 1 ? "event" : "events"}`,
      `${parsed.lanes.length} ${parsed.lanes.length === 1 ? "builder" : "builders"}`,
    ];
    if (parsed.timezone) parts.push(parsed.timezone);
    chartMeta.replaceChildren(document.createTextNode(parts.join(" · ")));

    const needsUpgrade = !parsed.specVersion || !parsed.hasConventionRow || compareVersions(parsed.specVersion, MIN_COMPAT_VERSION) < 0;
    chartMeta.append(document.createTextNode(" · "));
    const span = document.createElement("span");
    if (needsUpgrade) {
      span.className = "ver-old";
      span.textContent = parsed.specVersion
        ? `COLOPHON.md v${parsed.specVersion} (1.x format: v${CURRENT_VERSION})`
        : `Convention version not noted (1.x format: v${CURRENT_VERSION})`;
      chartMeta.append(span);
      const upBtn = document.createElement("button");
      upBtn.type = "button";
      upBtn.className = "upgrade-btn";
      upBtn.textContent = "Copy upgrade prompt";
      upBtn.addEventListener("click", () => {
        const prompt = `Read https://colophon.md/v${CURRENT_VERSION}/instructions.md and https://colophon.md/v${CURRENT_VERSION}/guide.md and upgrade this repository's COLOPHON.md to v${CURRENT_VERSION} (keep all existing history and Unknowns intact, add any missing Snapshot fields and unrecorded work since the last row, and check AGENTS.md for the self-contained Colophon snippet, suggesting it for owner approval if missing).`;
        copy(upBtn, prompt, "timeline_copy_upgrade_prompt");
      });
      chartMeta.append(upBtn);
    } else {
      span.textContent = `COLOPHON.md v${parsed.specVersion}`;
      chartMeta.append(span);
    }

    const allNotices = (parsed.checks || []).concat(parsed.warnings || []);
    sourceStatus.textContent = parts.join(" · ") + (allNotices.length ? " · Check the warnings above." : "");
    if (allNotices.length > 0) {
      warningsEl.replaceChildren(
        Object.assign(document.createElement("strong"), { textContent: "Sanity checks:" }),
        (() => {
          const ul = document.createElement("ul");
          allNotices.forEach((w) => {
            const li = document.createElement("li");
            li.textContent = w;
            ul.append(li);
          });
          return ul;
        })()
      );
      warningsEl.hidden = false;
    } else {
      warningsEl.hidden = true;
    }

    btnDownload.disabled = btnCopySvg.disabled = btnCopyMd.disabled = false;
    updateLiveEmbed();
  }

  // An earlier fetch must never overwrite a more recent paste, file or selection.
  let loadId = 0;

  function setSource(text, slug = null, localExample = false) {
    mdInput.value = text;
    currentRepoSlug = slug;
    optOrigins.checked = localExample;
    render();
    updateRepoUrl(localExample ? null : slug);
  }

  function updateRepoUrl(slug) {
    if (location.protocol !== "https:" && location.protocol !== "http:") return;
    const url = new URL(location.href);
    if (slug) url.searchParams.set("repo", slug);
    else url.searchParams.delete("repo");
    if (url.href !== location.href) history.replaceState(null, "", url);
  }

  async function loadFromGitHub(rawInput) {
    const id = ++loadId;
    const slug = parseRepoSlug(rawInput);
    repoInput.setAttribute("aria-invalid", String(!slug));
    if (!slug) {
      repoInput.focus();
      say("Enter a repository as owner/repo or paste a GitHub URL.", true);
      return;
    }
    say(`Loading COLOPHON.md from ${slug}…`);
    const candidates = [
      `https://raw.githubusercontent.com/${slug}/HEAD/COLOPHON.md`,
      `https://raw.githubusercontent.com/${slug}/main/COLOPHON.md`,
      `https://raw.githubusercontent.com/${slug}/master/COLOPHON.md`,
    ];
    let text = null;
    for (const url of candidates) {
      if (id !== loadId) return;
      try {
        const res = await fetch(url);
        if (res.ok) {
          text = await res.text();
          break;
        }
      } catch {
        // try next candidate
      }
    }
    if (id !== loadId) return;
    if (!text) {
      say(`Could not find COLOPHON.md in ${slug} (must be a public repository with COLOPHON.md at its root).`, true);
      return;
    }
    setSource(text, slug);
    say(`Loaded COLOPHON.md from ${slug}.`);
    track("timeline_load_github");
  }

  function loadSample() {
    ++loadId;
    setSource(SAMPLE_MD);
    say("Loaded the sample web app.");
  }

  async function loadSelf(initial = false) {
    const id = ++loadId;
    if (!initial) say("Loading this site’s COLOPHON.md…");
    try {
      const res = await fetch(new URL("COLOPHON.md", location.href));
      if (!res.ok) throw new Error(String(res.status));
      const text = await res.text();
      if (id !== loadId) return;
      setSource(text, "liederdigital/colophon-md", true);
      if (!initial) say("Loaded this site’s COLOPHON.md (with Origins included).");
    } catch {
      if (id !== loadId) return;
      if (initial) loadSample();
      else say("Couldn’t fetch local COLOPHON.md. Try loading liederdigital/colophon-md from GitHub.", true);
    }
  }

  async function loadFile(file) {
    if (!file) return;
    const id = ++loadId;
    try {
      const text = await file.text();
      if (id !== loadId) return;
      setSource(text);
      say("Loaded " + file.name + ".");
    } catch {
      if (id === loadId) say("Couldn’t read the file. Try pasting the Markdown instead.", true);
    }
  }

  repoForm.addEventListener("submit", (e) => {
    e.preventDefault();
    loadFromGitHub(repoInput.value);
  });
  repoInput.addEventListener("input", () => repoInput.removeAttribute("aria-invalid"));
  document.getElementById("load-self").addEventListener("click", () => loadSelf());
  document.getElementById("load-sample").addEventListener("click", loadSample);
  document.getElementById("upload-trigger").addEventListener("click", () => fileInput.click());
  fileInput.addEventListener("change", () => {
    loadFile(fileInput.files[0]);
    fileInput.value = "";
  });

  // Drag-and-drop onto textarea
  mdInput.addEventListener("dragover", (e) => { e.preventDefault(); mdInput.classList.add("is-drag"); });
  mdInput.addEventListener("dragleave", () => mdInput.classList.remove("is-drag"));
  mdInput.addEventListener("drop", (e) => {
    mdInput.classList.remove("is-drag");
    if (!e.dataTransfer.files.length) return;
    e.preventDefault();
    loadFile(e.dataTransfer.files[0]);
  });

  mdInput.addEventListener("input", () => {
    ++loadId;
    currentRepoSlug = null;
    updateRepoUrl(null);
    render();
    say("");
  });
  optSpacing.addEventListener("change", render);
  optTheme.addEventListener("change", render);
  optMilestones.addEventListener("change", render);
  optOrigins.addEventListener("change", render);

  btnDownload.addEventListener("click", () => {
    if (!currentStandaloneSvg) return;
    const blob = new Blob([currentStandaloneSvg], { type: "image/svg+xml;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "colophon-timeline.svg";
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    track("timeline_download_svg");
  });

  btnCopySvg.addEventListener("click", () => {
    if (!currentStandaloneSvg) return;
    copy(btnCopySvg, currentStandaloneSvg, "timeline_copy_svg");
  });

  btnCopyMd.addEventListener("click", () => {
    if (!currentParsed) return;
    const alt = embedAlt(currentParsed.project, "md");
    const md = `![${alt}](colophon-timeline.svg)`;
    copy(btnCopyMd, md, "timeline_copy_markdown");
  });

  btnFmtMd.addEventListener("click", () => {
    embedFormat = "md";
    btnFmtMd.setAttribute("aria-pressed", "true");
    btnFmtPicture.setAttribute("aria-pressed", "false");
    updateLiveEmbed();
  });
  btnFmtPicture.addEventListener("click", () => {
    embedFormat = "picture";
    btnFmtMd.setAttribute("aria-pressed", "false");
    btnFmtPicture.setAttribute("aria-pressed", "true");
    updateLiveEmbed();
  });

  btnCopyLive.addEventListener("click", () => {
    const text = liveEmbedCode.textContent;
    if (!text) return;
    copy(btnCopyLive, text, "timeline_copy_live_embed");
  });

  // Initial load: ?repo=owner/repo, or local COLOPHON.md, or sample fallback
  const params = new URLSearchParams(location.search);
  const initialRepo = params.get("repo");
  if (initialRepo) {
    repoInput.value = initialRepo;
    loadFromGitHub(initialRepo);
  } else {
    loadSelf(true);
  }
})();
