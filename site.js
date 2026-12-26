// Shared by the homepage and the generator. The chart SVG can be replaced on every edit.
window.dataLayer = window.dataLayer || [];
function gtag() { window.dataLayer.push(arguments); }
gtag("js", new Date());
gtag("config", "G-XW1KC5YTVS");

window.ColophonSite = (() => {
  function track(name) {
    gtag("event", name);
  }

  async function writeClipboard(text) {
    if (navigator.clipboard && window.isSecureContext) {
      return navigator.clipboard.writeText(text);
    }
    const previous = document.activeElement;
    const box = document.createElement("textarea");
    box.value = text;
    box.readOnly = true;
    box.style.position = "fixed";
    box.style.opacity = "0";
    document.body.append(box);
    try {
      box.select();
      if (!document.execCommand("copy")) throw new Error("copy failed");
    } finally {
      box.remove();
      previous?.focus({ preventScroll: true });
    }
  }

  function confirmOn(button, label = "Copied") {
    const original = button.dataset.label || button.textContent;
    button.dataset.label = original;
    if (button.hasAttribute("aria-label")) {
      button.dataset.name ||= button.getAttribute("aria-label");
      button.setAttribute("aria-label", label);
    }
    button.textContent = label;
    clearTimeout(button._reset);
    button._reset = setTimeout(() => {
      button.textContent = original;
      if (button.dataset.name) button.setAttribute("aria-label", button.dataset.name);
    }, 2200);
  }

  // A reflowable alternative to pointing at tightly spaced marks.
  function listEvents(chart) {
    const details = document.getElementById("event-list");
    const rows = Array.from(chart.querySelectorAll(".pt"), point => {
      const row = document.createElement("li");
      row.textContent = point.getAttribute("aria-label");
      return row;
    });
    details.querySelector("ol").replaceChildren(...rows);
    details.hidden = !rows.length;
  }

  const tip = document.getElementById("tl-tip");
  tip.setAttribute("aria-hidden", "true"); // The same text is already on the focused mark.
  let active = null;
  let hideTimer;

  function hideTip() {
    clearTimeout(hideTimer);
    tip.hidden = true;
    active?.classList.remove("is-active");
    active = null;
  }

  function line(cls, text) {
    const span = document.createElement("span");
    span.className = cls;
    span.textContent = text;
    return span;
  }

  function showTip(point) {
    hideTip();
    active = point;
    point.classList.add("is-active");
    const d = point.dataset;
    tip.replaceChildren(
      line("tip-when", d.when),
      line("tip-who", d.who + " (" + d.role + ")"),
      line("tip-what", d.what),
      line("tip-model", "Model: " + d.model)
    );
    if (d.where) tip.append(line("tip-where", d.where));
    tip.hidden = false;
    tip.scrollTop = 0;
    const bounds = tip.offsetParent.getBoundingClientRect();
    const mark = point.firstElementChild.getBoundingClientRect();
    const left = mark.left + mark.width / 2 - bounds.left - tip.offsetWidth / 2;
    tip.style.left = Math.max(4, Math.min(left, bounds.width - tip.offsetWidth - 6)) + "px";
    const above = mark.top - tip.offsetHeight;
    tip.style.top = (above < 4 ? mark.bottom : above) - bounds.top + "px";
  }

  // Keep the card open as the pointer crosses from a mark to the card itself.
  document.addEventListener("pointerover", event => {
    if (event.pointerType !== "mouse") return;
    const point = event.target.closest(".pt");
    if (point || tip.contains(event.target)) clearTimeout(hideTimer);
    if (point && point !== active) showTip(point);
  });
  document.addEventListener("pointerout", event => {
    if (event.pointerType !== "mouse" || !active) return;
    if (!active.contains(event.target) && !tip.contains(event.target)) return;
    if (active.contains(event.relatedTarget) || tip.contains(event.relatedTarget)) return;
    clearTimeout(hideTimer);
    hideTimer = setTimeout(hideTip, 250);
  });
  document.addEventListener("focusin", event => {
    if (event.target.matches(".pt:focus-visible")) showTip(event.target);
  });
  document.addEventListener("focusout", event => {
    if (event.target === active) hideTip();
  });
  document.addEventListener("click", event => {
    const point = event.target.closest(".pt");
    if (point) {
      if (point === active && event.pointerType === "touch") hideTip();
      else showTip(point);
    } else if (!tip.contains(event.target)) hideTip();
  });
  document.addEventListener("keydown", event => {
    if (event.key === "Escape") hideTip();
    if (event.target.matches(".pt") && (event.key === "Enter" || event.key === " ")) {
      event.preventDefault();
      if (event.target === active) hideTip();
      else showTip(event.target);
    }
  });
  document.querySelectorAll(".chart-scroll").forEach(chart => {
    chart.addEventListener("scroll", () => {
      if (active && active.matches(":focus-visible")) showTip(active);
      else hideTip();
    }, { passive: true });
  });
  window.addEventListener("resize", hideTip);

  return { track, writeClipboard, confirmOn, hideTip, listEvents };
})();
