import crypto from "node:crypto";

export const id = (prefix) => `${prefix}_${crypto.randomBytes(5).toString("hex")}`;

export const DAY = 24 * 60 * 60 * 1000;
export const HOUR = 60 * 60 * 1000;

// All times are reasoned about in the parent's timezone (IST by default).
export const TZ = process.env.BEFIKR_TZ || "Asia/Kolkata";

export function localParts(ts) {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: TZ,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(new Date(ts));
  const get = (t) => parts.find((p) => p.type === t)?.value;
  return {
    date: `${get("year")}-${get("month")}-${get("day")}`,
    hour: Number(get("hour")) % 24,
    minute: Number(get("minute")),
  };
}

export const localDate = (ts) => localParts(ts).date;

export function slotForTime(ts) {
  const { hour } = localParts(ts);
  if (hour < 12) return "morning";
  if (hour < 17) return "afternoon";
  return "night";
}

export function fmtTime(ts) {
  return new Intl.DateTimeFormat("en-IN", { timeZone: TZ, hour: "numeric", minute: "2-digit" }).format(new Date(ts));
}

export function fmtDay(ts) {
  return new Intl.DateTimeFormat("en-IN", { timeZone: TZ, weekday: "short", day: "numeric", month: "short" }).format(new Date(ts));
}

export function ago(ts, now = Date.now()) {
  const m = Math.round((now - ts) / 60000);
  if (m < 1) return "just now";
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h}h ago`;
  const d = Math.round(h / 24);
  return d === 1 ? "yesterday" : `${d} days ago`;
}

// Gujarati and Devanagari share the ISCII layout, so most Gujarati letters sit
// exactly 0x180 code points above their Devanagari twins. Browsers rarely ship a
// Gujarati voice; rewriting Gujarati text in Devanagari lets a Hindi voice read
// it with near-Gujarati pronunciation.
export function gujaratiToDevanagari(text) {
  let out = "";
  for (const ch of text) {
    const cp = ch.codePointAt(0);
    out += cp >= 0x0a80 && cp <= 0x0aff ? String.fromCodePoint(cp - 0x180) : ch;
  }
  return out;
}

const DIGITS = { "૦": "0", "૧": "1", "૨": "2", "૩": "3", "૪": "4", "૫": "5", "૬": "6", "૭": "7", "૮": "8", "૯": "9",
  "०": "0", "१": "1", "२": "2", "३": "3", "४": "4", "५": "5", "६": "6", "७": "7", "८": "8", "९": "9" };

export function normalize(text) {
  return text
    .replace(/[૦-૯०-९]/g, (d) => DIGITS[d])
    .replace(/[​-‍]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

export function detectLang(text) {
  if (/[઀-૿]/.test(text)) return "gu";
  if (/[ऀ-ॿ]/.test(text)) return "hi";
  const t = ` ${normalize(text)} `;
  const gu = [" chhe", " che ", " ni ", " nu ", " lidhi", " aaje", " nathi", " hatu", " hata", " gai ", " gayo", " karyu", " mane ", " thi ", " aavya", " aavi", " majama", " divas", " ma ", " goli "];
  const hi = [" hai", " ki ", " ka ", " nahi", " mein ", " me ", " liya", " li ", " hui", " gayi", " mujhe ", " aayi", " raha", " rahi "];
  const score = (list) => list.reduce((n, w) => n + (t.includes(w) ? 1 : 0), 0);
  const g = score(gu);
  const h = score(hi);
  if (g === 0 && h === 0) return "en";
  return g >= h ? "gu" : "hi";
}

// The parent's timezone offset from UTC at a moment, in milliseconds.
function offsetMs(ts) {
  const name = new Intl.DateTimeFormat("en-US", { timeZone: TZ, timeZoneName: "longOffset" })
    .formatToParts(new Date(ts)).find((p) => p.type === "timeZoneName")?.value || "GMT";
  const m = name.match(/GMT([+-])(\d{2}):?(\d{2})?/);
  return m ? (m[1] === "-" ? -1 : 1) * (Number(m[2]) * 60 + Number(m[3] || 0)) * 60000 : 0;
}

// Midnight in the parent's timezone.
export const startOfLocalDay = (ts) => Date.parse(`${localDate(ts)}T00:00:00Z`) - offsetMs(ts);

// Day of the week in the parent's timezone, 0 for Sunday.
export const localWeekday = (ts) => new Date(Date.parse(`${localDate(ts)}T12:00:00Z`)).getUTCDay();

export const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, n));
