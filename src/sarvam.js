// Optional Sarvam AI layer for her voice: listening (Saaras), talking back
// (Bulbul) and translating family messages (Mayura), all in Indian languages.
// Turned on by SARVAM_API_KEY. Every call returns null on failure, so the
// browser's own speech and the existing fallbacks take over. Safety decisions
// never happen here: they stay in rules.js.
import { createHash } from "node:crypto";

const BASE = () => (process.env.SARVAM_BASE_URL || "https://api.sarvam.ai").replace(/\/+$/, "");
const env = (k, d) => process.env[k] || d;

export const sarvamEnabled = () => Boolean(process.env.SARVAM_API_KEY);

const CODE = { gu: "gu-IN", hi: "hi-IN", en: "en-IN" };
const LANG = Object.fromEntries(Object.entries(CODE).map(([k, v]) => [v, k]));

// Documented limits: REST speech-to-text takes clips under 30 s, text-to-speech
// 2,500 characters, and mayura:v1 translation 1,000 characters.
export const LIMITS = { clipSeconds: 30, speakChars: 2500, translateChars: 1000, keyterms: 50, keytermChars: 64 };

// A warm, female, conversational voice per language (her replies say "मैं बता रही हूँ").
const SPEAKERS = {
  "bulbul:v4-flash": { gu: "pooja_gu_conversational", hi: "roopa_hi_companion", en: "roopa_en_conversational" },
  "bulbul:v3": { gu: "pooja", hi: "roopa", en: "roopa" },
};

const ERRORS = { 402: "out of credits", 403: "the key was refused", 429: "rate limited" };
const warned = new Set();
function warnOnce(kind) {
  if (warned.has(kind)) return;
  warned.add(kind);
  console.warn(`[befikr] Sarvam ${kind}; using the fallback.`);
}

const pause = (ms) => new Promise((r) => setTimeout(r, ms));

// One retry on a rate limit or a server error; null on anything else.
async function call(path, init) {
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const res = await fetch(`${BASE()}${path}`, {
        ...init,
        method: "POST",
        headers: { "api-subscription-key": process.env.SARVAM_API_KEY, ...init.headers },
        signal: AbortSignal.timeout(Number(env("SARVAM_TIMEOUT_MS", 20000))),
      });
      if (res.ok) return await res.json();
      const retry = res.status === 429 || res.status >= 500;
      if (retry && attempt === 0) { await pause(300); continue; }
      warnOnce(ERRORS[res.status] || `answered ${res.status}`);
      return null;
    } catch (err) {
      if (attempt === 0) continue;
      warnOnce(`unreachable (${err?.name === "TimeoutError" ? "timed out" : err?.message || err})`);
      return null;
    }
  }
  return null;
}

// Words to listen out for: her medicines, the people she talks about, her doctor.
export function keytermsFor(profile) {
  // Names first: the 50-term limit should cut ways of saying a medicine, not the people she talks about.
  const terms = ["BP", "sugar", profile.doctor?.name, ...profile.medicines.map((m) => m.name),
    ...profile.people.map((p) => p.name), ...profile.family.flatMap((f) => [f.name, ...Object.values(f.nameLocal || {})]),
    ...profile.medicines.flatMap((m) => m.aliases || [])];
  const seen = new Set();
  return terms.filter((t) => t && t.length <= LIMITS.keytermChars && !seen.has(t.toLowerCase()) && seen.add(t.toLowerCase()))
    .slice(0, LIMITS.keyterms);
}

// Her voice clip to text, with the language detected (she switches freely).
export async function transcribe(audio, mime = "audio/webm", { keyterms = [] } = {}) {
  if (!sarvamEnabled() || !audio?.length) return null;
  const form = new FormData();
  const type = String(mime).split(";")[0] || "audio/webm";
  form.append("file", new Blob([audio], { type }), `speech.${type.split("/")[1] || "webm"}`);
  const model = env("SARVAM_STT_MODEL", "saaras:v4");
  form.append("model", model);
  form.append("mode", env("SARVAM_STT_MODE", "transcribe"));
  form.append("language_code", "unknown");
  if (keyterms.length && model === "saaras:v4") form.append("keyterms", JSON.stringify(keyterms));
  const out = await call("/speech-to-text", { body: form });
  if (!out) return null;
  return { text: String(out.transcript || "").trim(), lang: LANG[out.language_code] || null, languageCode: out.language_code || null };
}

// Her reply as speech, slow and a little louder for an older listener.
export async function speak(text, lang, voice = {}) {
  if (!sarvamEnabled() || !text || text.length > LIMITS.speakChars || !CODE[lang]) return null;
  const model = env("SARVAM_TTS_MODEL", "bulbul:v4-flash");
  const out = await call("/text-to-speech", {
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      text,
      language_code: CODE[lang],
      model,
      speaker: voice.speaker || process.env.SARVAM_TTS_SPEAKER || SPEAKERS[model]?.[lang],
      pace: Number(voice.pace ?? env("SARVAM_TTS_PACE", 0.85)),
      loudness: Number(voice.loudness ?? env("SARVAM_TTS_LOUDNESS", 1.4)),
      output_audio_codec: "mp3",
    }),
  });
  const audio = Array.isArray(out?.audios) ? out.audios.join("") : "";
  return audio ? Buffer.from(audio, "base64") : null;
}

// A family message in her language, the way family talks, not a government notice.
export async function translate(text, lang, { gender } = {}) {
  if (!sarvamEnabled() || !text || lang === "en" || !CODE[lang] || text.length > LIMITS.translateChars) return null;
  const out = await call("/translate", {
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      input: text,
      source_language_code: "auto",
      target_language_code: CODE[lang],
      model: "mayura:v1",
      mode: env("SARVAM_TRANSLATE_MODE", "modern-colloquial"),
      output_script: env("SARVAM_TRANSLATE_SCRIPT", "fully-native"),
      ...(gender ? { speaker_gender: gender } : {}),
    }),
  });
  return String(out?.translated_text || "").trim() || null;
}

const MALE = /\b(son|brother|father|husband|grandson|nephew|son-in-law)\b/i;
const FEMALE = /\b(daughter|sister|mother|wife|granddaughter|niece|daughter-in-law)\b/i;
export const genderOf = (relation = "") => FEMALE.test(relation) ? "Female" : MALE.test(relation) ? "Male" : undefined;

// Spoken audio is kept in memory, so repeated lines (quick messages, the 108
// instruction, prompts) are made once. Only server-issued keys can be played.
const voices = new Map();
const MAX_VOICES = 200;

export function queueVoice(text, lang, voice) {
  if (!sarvamEnabled() || !text) return null;
  const key = createHash("sha256").update(`${lang}|${voice?.speaker || ""}|${voice?.pace ?? ""}|${text}`).digest("base64url").slice(0, 24);
  if (!voices.has(key)) {
    const audio = speak(text, lang, voice);
    voices.set(key, audio);
    audio.then((buf) => { if (!buf) voices.delete(key); }, () => voices.delete(key));
    if (voices.size > MAX_VOICES) voices.delete(voices.keys().next().value);
  }
  return `/api/parent/voice?k=${key}`;
}

export const voiceFor = (key) => voices.get(key) || null;
export const _resetVoices = () => { voices.clear(); warned.clear(); };
