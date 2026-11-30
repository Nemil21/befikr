// A soft click on every press, and content that settles in as it appears.
// Sounds are synthesised (no files to load) and kept quiet; her talk button
// keeps its own chime, so anything inside [data-quiet] or .ring is skipped.
(() => {
  const PRESSABLE = "a, button, [role='button'], [role='tab'], summary, label, .chip, input[type='checkbox'], input[type='radio']";
  const REVEAL = [
    "main section", ".card", ".panel", ".t-card", ".stat", ".metric", ".fact", ".med-row",
    ".page-head", ".feature-icon", ".logo-cell", ".said", ".note", ".row", ".item", ".bubble", ".msg",
  ].join(", ");
  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;

  // ---------- loading ----------
  // Until the page's first data arrives, its empty slots shimmer (motion.css).
  // This file loads before the page's own scripts, so it sees that request.
  const root = document.documentElement;
  root.classList.add("m-loading");
  const loaded = () => requestAnimationFrame(() => requestAnimationFrame(() => root.classList.remove("m-loading")));
  const realFetch = window.fetch.bind(window);
  window.fetch = (...args) => {
    const call = realFetch(...args);
    if (root.classList.contains("m-loading") && /\/api\//.test(String(args[0]?.url ?? args[0]))) call.finally(loaded);
    return call;
  };
  addEventListener("load", () => setTimeout(loaded, 2500)); // pages with no data to wait for

  // ---------- sound ----------
  let audio = null;
  function click(kind) {
    try {
      audio ||= new (window.AudioContext || window.webkitAudioContext)();
      if (audio.state === "suspended") audio.resume();
      const t = audio.currentTime;
      const tone = audio.createOscillator();
      const body = audio.createGain();
      const soften = audio.createBiquadFilter();
      // A short pitched "tock": a falling note with a fast attack and decay.
      const [from, to, level, length] = {
        primary: [720, 360, 0.09, 0.09], // main actions: a little deeper, a little longer
        tap: [1500, 950, 0.05, 0.05],
        toggle: [1100, 1650, 0.05, 0.06], // rises when something turns on
      }[kind];
      tone.type = "triangle";
      tone.frequency.setValueAtTime(from, t);
      tone.frequency.exponentialRampToValueAtTime(to, t + length);
      soften.type = "lowpass";
      soften.frequency.value = 3200;
      body.gain.setValueAtTime(0.0001, t);
      body.gain.exponentialRampToValueAtTime(level, t + 0.004);
      body.gain.exponentialRampToValueAtTime(0.0001, t + length);
      tone.connect(soften).connect(body).connect(audio.destination);
      tone.start(t);
      tone.stop(t + length + 0.02);
    } catch {
      // No audio on this device: presses still work, silently.
    }
  }

  function kindOf(el) {
    if (el.matches("input[type='checkbox'], input[type='radio'], [role='switch']")) return "toggle";
    const solid = getComputedStyle(el).backgroundColor;
    // Solid white or lime buttons are the main actions in this design.
    if (/rgb\(255, 255, 255\)|rgb\(185, 242, 74\)/.test(solid)) return "primary";
    return "tap";
  }

  // The press shows and the click sounds in the same frame: the class goes on
  // now, and the sound starts when that frame is painted.
  let pressed = null;
  function release() {
    pressed?.classList.remove("m-pressed");
    pressed = null;
  }
  document.addEventListener("pointerdown", (e) => {
    if (e.button !== 0) return;
    const el = e.target.closest(PRESSABLE);
    if (!el || el.disabled || el.closest("[data-quiet], .ring")) return;
    const kind = kindOf(el);
    release();
    pressed = el;
    el.classList.add("m-pressed");
    requestAnimationFrame(() => click(kind));
  }, { passive: true });
  for (const type of ["pointerup", "pointercancel", "dragstart"]) document.addEventListener(type, release, { passive: true });
  window.addEventListener("blur", release);
  document.addEventListener("keydown", (e) => {
    if (e.repeat || (e.key !== "Enter" && e.key !== " ")) return;
    const el = document.activeElement?.closest?.(PRESSABLE);
    if (!el || el.disabled || el.closest("[data-quiet], .ring")) return;
    const kind = kindOf(el);
    el.classList.add("m-pressed");
    requestAnimationFrame(() => {
      click(kind);
      setTimeout(() => el.classList.remove("m-pressed"), 90);
    });
  });

  // ---------- settling in ----------
  if (reduce || !("IntersectionObserver" in window)) return;
  const seen = new WeakSet();
  const shown = new IntersectionObserver((entries) => {
    for (const entry of entries) {
      if (!entry.isIntersecting) continue;
      entry.target.classList.add("m-shown");
      shown.unobserve(entry.target);
    }
  }, { rootMargin: "0px 0px -6% 0px", threshold: 0.05 });

  // After the first load, a redraw of what was already there (innerHTML
  // replaced on a refresh) appears at once; only new content settles in.
  let loading = true;
  setTimeout(() => { loading = false; }, 1500);

  function prepare(root) {
    const found = root.matches?.(REVEAL) ? [root] : [];
    found.push(...(root.querySelectorAll?.(REVEAL) || []));
    let i = 0;
    for (const el of found) {
      if (seen.has(el) || el.closest(".m-in:not(.m-shown)") || el.closest(".ring")) continue;
      seen.add(el);
      // Siblings that arrive together come in one after another.
      el.style.setProperty("--m-delay", `${Math.min(i++, 8) * 30}ms`);
      el.classList.add("m-in");
      shown.observe(el);
    }
  }

  function mark(root) {
    seen.add(root);
    for (const el of root.querySelectorAll?.(REVEAL) || []) seen.add(el);
  }

  // Pages render most of their content after fetching data, so watch for it.
  const start = () => {
    prepare(document.body);
    new MutationObserver((changes) => {
      for (const change of changes) {
        const redraw = !loading && change.removedNodes.length > 0;
        for (const node of change.addedNodes) {
          if (node.nodeType !== 1) continue;
          if (redraw) mark(node);
          else prepare(node);
        }
      }
    }).observe(document.body, { childList: true, subtree: true });
  };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start);
  else start();
})();
