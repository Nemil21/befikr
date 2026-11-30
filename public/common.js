// Shared browser helpers: API calls and speaking aloud.
export async function api(path, body) {
  const res = await fetch(path, body === undefined ? {} : {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || res.statusText);
  return res.headers.get("content-type")?.includes("json") ? res.json() : res.text();
}

export const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

// Browsers rarely ship a Gujarati voice. Gujarati and Devanagari share a
// layout, so Gujarati text shifted into Devanagari can be read by a Hindi voice.
export function gujaratiToDevanagari(text) {
  let out = "";
  for (const ch of text) {
    const cp = ch.codePointAt(0);
    out += cp >= 0x0a80 && cp <= 0x0aff ? String.fromCodePoint(cp - 0x180) : ch;
  }
  return out;
}

const LOCALE = { gu: "gu-IN", hi: "hi-IN", en: "en-IN" };

function voices() {
  return new Promise((resolve) => {
    const v = speechSynthesis.getVoices();
    if (v.length) return resolve(v);
    speechSynthesis.onvoiceschanged = () => resolve(speechSynthesis.getVoices());
    setTimeout(() => resolve(speechSynthesis.getVoices()), 800);
  });
}

// Server voices (Sarvam) play through one audio element, unlocked on her
// first press: some phones only play sound a tap has started.
const player = typeof Audio === "undefined" ? null : new Audio();
const SILENCE = "data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAESsAACJWAAACABAAZGF0YQAAAAA=";
let unlocked = false;
let finish = null;

export function unlockAudio() {
  if (!player || unlocked) return;
  unlocked = true;
  player.src = SILENCE;
  player.play().catch(() => {});
}

function playVoice(url) {
  return new Promise((resolve, reject) => {
    finish = resolve;
    player.onended = () => resolve();
    player.onerror = () => reject(new Error("voice"));
    player.src = url;
    player.play().catch(reject);
  });
}

// Stop talking at once: she has pressed the button to speak.
export function hush() {
  if ("speechSynthesis" in window) speechSynthesis.cancel();
  player?.pause();
  finish?.();
}

export async function speak(text, lang, audio) {
  if (audio && player) {
    try { return await playVoice(audio); } catch {}
  }
  if (!("speechSynthesis" in window) || !text) return;
  const all = await voices();
  const find = (loc) => all.find((v) => v.lang === loc) || all.find((v) => v.lang?.startsWith(loc.slice(0, 2)));
  let voice = find(LOCALE[lang] || "en-IN");
  let say = text;
  if (!voice && lang === "gu") {
    voice = find("hi-IN");
    say = gujaratiToDevanagari(text);
  }
  speechSynthesis.cancel();
  // Long replies are split per sentence: some browsers cut long utterances off.
  const parts = say.split(/(?<=[.!?।])\s+/).filter(Boolean);
  return new Promise((resolve) => {
    parts.forEach((part, i) => {
      const u = new SpeechSynthesisUtterance(part);
      if (voice) { u.voice = voice; u.lang = voice.lang; } else u.lang = LOCALE[lang] || "en-IN";
      u.rate = 0.9;
      if (i === parts.length - 1) { u.onend = resolve; u.onerror = resolve; }
      speechSynthesis.speak(u);
    });
  });
}

export const LOGO = `<svg viewBox="0 0 32 32" aria-hidden="true"><circle cx="16" cy="16" r="15" fill="var(--brand)"/><path d="M9 17.5c2.2 3 4.6 4.5 7 4.5s4.8-1.5 7-4.5" stroke="#fff" stroke-width="2.6" fill="none" stroke-linecap="round"/><circle cx="11.5" cy="12.5" r="1.8" fill="#fff"/><circle cx="20.5" cy="12.5" r="1.8" fill="#fff"/></svg>`;
