(() => {
  const statusEl = document.getElementById("status");
  const { confirmOn, writeClipboard, track } = window.ColophonSite;
  const pinnedFile = "https://colophon.md/v1.3/instructions.md";
  const localUrl = new URL("instructions.md", location.href);
  const onWeb = location.protocol === "https:" || location.protocol === "http:";

  const promptText = document.getElementById("prompt-text").textContent;
  const snippetText = document.getElementById("snippet-text").textContent;

  let instructions = null;
  const loading = fetch(localUrl)
    .then((r) => { if (!r.ok) throw new Error(String(r.status)); return r.text(); })
    .then((t) => (instructions = t))
    .catch(() => null);

  function say(message, withLink) {
    statusEl.textContent = message;
    if (withLink) {
      const a = document.createElement("a");
      a.href = onWeb ? "instructions.md" : pinnedFile;
      a.textContent = "Open instructions.md";
      statusEl.append(" ", a, ".");
    }
  }

  document.getElementById("copy-instructions").addEventListener("click", async (event) => {
    const button = event.currentTarget;
    const text = instructions !== null ? instructions : await loading;
    if (!text) {
      say("The instructions didn’t load, so nothing was copied.", true);
      return;
    }
    try {
      await writeClipboard(text);
      confirmOn(button);
      track("copy_instructions");
      say("Instructions copied. Paste them into your coding agent.");
    } catch {
      say("Your browser blocked copying.", true);
    }
  });

  function copyOnClick(id, text, eventName) {
    document.getElementById(id).addEventListener("click", async (event) => {
      const button = event.currentTarget;
      try {
        await writeClipboard(text);
        confirmOn(button);
        say(button.dataset.action + " copied.");
        track(eventName);
      } catch {
        confirmOn(button, "Copy failed");
        say("Your browser blocked copying. Select the text and copy it yourself.");
      }
    });
  }
  const notePromptText = document.getElementById("note-prompt-text").textContent;
  copyOnClick("copy-prompt", promptText, "copy_prompt");
  copyOnClick("copy-snippet", snippetText, "copy_agents_snippet");
  copyOnClick("copy-note-prompt", notePromptText, "copy_note_prompt");

  document.querySelectorAll('a[download]').forEach((link) => {
    link.addEventListener("click", () => track("download_template"));
  });
})();

(() => {
  const { hideTip, listEvents } = window.ColophonSite;
  const gallery = document.getElementById("gallery");
  if (!gallery) return;
  const slides = [...gallery.querySelectorAll(".slide")];
  listEvents(slides[0]);
  const title = document.getElementById("slide-title");
  const count = document.getElementById("slide-count");
  let index = 0;
  function show(i) {
    index = (i + slides.length) % slides.length;
    slides.forEach((s, n) => { s.hidden = n !== index; });
    title.textContent = slides[index].dataset.title;
    count.textContent = `${index + 1} of ${slides.length}`;
    hideTip();
  }
  document.getElementById("slide-prev").addEventListener("click", () => show(index - 1));
  document.getElementById("slide-next").addEventListener("click", () => show(index + 1));
  gallery.querySelector(".gallery-nav").addEventListener("keydown", (e) => {
    if (e.key === "ArrowLeft") { e.preventDefault(); show(index - 1); }
    if (e.key === "ArrowRight") { e.preventDefault(); show(index + 1); }
  });
})();
