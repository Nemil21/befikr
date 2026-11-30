// Offline understanding engine: turns one spoken sentence into structured care
// events with keyword rules. It needs no API key, so `docker compose up` works
// out of the box. When ANTHROPIC_API_KEY is set, ai.js does this job instead and
// this engine stays as the fallback.
import {
  TAKEN, MISSED, FORGOT, PENDING, GENERIC_MED, SLOT_WORDS, BP_WORDS, SUGAR_WORDS, FASTING_WORDS, NOT_A_READING,
  NEGATION, NEGATION_BEFORE, BETTER, NOT_BETTER, SYMPTOMS, MOODS, ACTIVITIES, SWEETS, SWEET_EN,
  SKIPPED_MEAL, POOR_SLEEP, GOOD_SLEEP, NEEDS, SCAM, FILLER, CLAUSE_SPLIT, has, near,
} from "./lexicon.js";
import { normalize, detectLang, slotForTime } from "./util.js";

function slotIn(clause) {
  for (const [slot, words] of Object.entries(SLOT_WORDS)) if (has(clause, words)) return slot;
  return null;
}

const BP_PAIR = /(\d{2,3})\s*(?:\/|upar|uper|over|by|par|bata|on|ઉપર|પર|બટા|ऊपर|पर|बटा)\s*(\d{2,3})(?!\d)/g;
const bpOk = (s, d) => s >= 70 && s <= 260 && d >= 40 && d <= 160 && s > d;
const blank = (m) => " ".repeat(m.length);

// Numbers that could be readings, with where they sit. Times ("9:30"), dates
// ("30/11/2026") and numbers that are a dose, a count, a price or a time
// ("500 vali goli", "30 બચી છે", "10 વાગ્યે") are left out.
function readings(text) {
  const out = [];
  for (const m of text.matchAll(/\d{2,3}(?!\d)/g)) {
    const words = text.slice(m.index + m[0].length).trim().split(/\s+/).map((w) => w.replace(/[^\p{L}\p{M}']+$/u, ""));
    const unit = has(words[0] || "", FILLER) ? words[1] : words[0];
    if (has(unit || "", NOT_A_READING) || /^\s*(mg|ml)/.test(text.slice(m.index + m[0].length))) continue;
    if (/₹\s*$/.test(text.slice(0, m.index))) continue;
    out.push({ value: Number(m[0]), start: m.index, end: m.index + m[0].length });
  }
  return out;
}

// The readings within a few words after any of `words`.
function after(text, words, nums, span = 4) {
  for (const w of words) {
    const re = new RegExp(w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/ /g, "\\s+"), "g");
    for (const m of text.matchAll(re)) {
      const from = m.index + m[0].length;
      const window = text.slice(from).split(/\s+/).slice(0, span + 1).join(" ");
      const to = from + window.length + 1;
      const hits = nums.filter((n) => n.start >= from && n.start < to);
      if (hits.length) return hits;
    }
  }
  return [];
}

function parseVitals(norm) {
  const events = [];
  const text = norm.replace(/\d{1,2}\/\d{1,2}\/\d{2,4}/g, blank).replace(/\d{1,2}[:.]\d{2}(?!\d)/g, blank);
  const nums = readings(text);
  const used = new Set();

  // "138/84", "138 ઉપર 84": the first pair in range wins, so a date like 30/11 doesn't hide it.
  for (const m of text.matchAll(BP_PAIR)) {
    const sys = Number(m[1]);
    const dia = Number(m[2]);
    const a = nums.find((n) => n.start === m.index);
    const b = nums.find((n) => n.end === m.index + m[0].length);
    if (a && b && bpOk(sys, dia)) {
      events.push({ type: "vital", kind: "bp", systolic: sys, diastolic: dia });
      used.add(a.start).add(b.start);
      break;
    }
  }
  // "BP 140 90": two numbers right after the word.
  if (!events.length && has(text, BP_WORDS)) {
    const hits = after(text, BP_WORDS, nums, 3);
    const [a, b] = hits;
    if (a && b && /^[\s-]*$/.test(text.slice(a.end, b.start)) && bpOk(a.value, b.value)) {
      events.push({ type: "vital", kind: "bp", systolic: a.value, diastolic: b.value });
      used.add(a.start).add(b.start);
    }
  }
  // "સુગર 212", "khali pet 110": the first number soon after the word.
  if (has(text, SUGAR_WORDS) || has(text, FASTING_WORDS)) {
    const hit = after(text, [...SUGAR_WORDS, ...FASTING_WORDS], nums.filter((n) => !used.has(n.start)), 4)[0];
    if (hit && hit.value >= 30 && hit.value <= 600) {
      events.push({ type: "vital", kind: "sugar", value: hit.value, fasting: Boolean(has(text, FASTING_WORDS)) });
    }
  }
  return events;
}

// "Dava lidhi" at 3 pm means the morning tablets when nothing is due in the
// afternoon: the latest slot so far today that has a tablet in it.
const SLOTS = ["morning", "afternoon", "night"];
function dueSlot(profile, ts, named) {
  const meds = named.length ? named : profile.medicines;
  const now = SLOTS.indexOf(slotForTime(ts));
  for (let i = now; i >= 0; i--) if (meds.some((m) => m.times.includes(SLOTS[i]))) return SLOTS[i];
  return SLOTS.find((s) => meds.some((m) => m.times.includes(s))) || SLOTS[now];
}

function parseMedicines(clauses, profile, ts) {
  const events = [];
  const seen = new Set();
  // "sugar ni goli ane cholesterol ni goli lidhi": the first clause names a
  // medicine without a verb, so it waits for the next clause's verb.
  let waiting = [];
  let aboutMedicine = false; // "સવારની ગોળી લીધી પણ રાતની ભૂલી ગઈ": the second half means the night tablets
  for (const clause of clauses) {
    const specific = profile.medicines.filter((m) => has(clause, m.aliases));
    const generic = has(clause, GENERIC_MED);
    if (specific.length || generic) aboutMedicine = true;
    // "goli khalas thai gai" is a refill need, "abhi leni hai" a dose still to come: neither is a dose.
    const forgot = has(clause, FORGOT);
    if (has(clause, NEEDS) || (has(clause, PENDING) && !forgot)) { waiting = []; continue; }
    const status = forgot || has(clause, MISSED) ? "missed" : has(clause, TAKEN) ? "taken" : null;
    if (!status) {
      if (specific.length || generic) waiting.push({ clause, specific });
      continue;
    }
    if (!specific.length && !generic && !waiting.length && !(aboutMedicine && slotIn(clause))) continue;
    const named = [...waiting.flatMap((w) => w.specific), ...specific];
    const slot = slotIn(clause) || waiting.map((w) => slotIn(w.clause)).find(Boolean) || dueSlot(profile, ts, named);
    waiting = [];
    const meds = named.length ? named : profile.medicines.filter((m) => m.times.includes(slot));
    for (const m of meds) {
      const key = `${m.id}:${slot}`;
      if (seen.has(key)) continue;
      seen.add(key);
      events.push({ type: "medicine", medicineId: m.id, name: m.name, status, slot });
    }
  }
  return events;
}

function parseSymptoms(clauses) {
  const found = new Map();
  for (const clause of clauses) {
    for (const s of SYMPTOMS) {
      const word = has(clause, s.words);
      if (!word) continue;
      let status = "present";
      if (has(clause, NOT_BETTER)) status = "present"; // "दर्द ठीक नहीं हुआ" is still there
      // Only a plain "no X" / "X નથી" right next to the symptom rules it out;
      // a red flag gets the narrowest window, so a false alarm beats a miss.
      else if (near(clause, word, NEGATION, { after: s.red ? 2 : 3 }) || near(clause, word, NEGATION_BEFORE, { after: 0, before: 3 })) continue;
      else if (!s.red && near(clause, word, BETTER, { after: 4 })) status = "better";
      found.set(s.en, { type: "symptom", name: s.en, red: s.red, status });
    }
  }
  return [...found.values()];
}

function parseMood(clauses) {
  const order = ["lonely", "anxious", "low", "happy"];
  let best = null;
  for (const clause of clauses) {
    for (const m of MOODS) {
      const word = has(clause, m.words);
      if (!word) continue;
      let mood = m.mood;
      const negated = near(clause, word, NEGATION, { after: 2 }) || near(clause, word, NEGATION_BEFORE, { after: 0, before: 2 });
      if (mood === "happy" && negated) mood = "low";
      else if (mood !== "low" && negated) continue; // "chinta nathi", "ekli nathi"
      if (!best || order.indexOf(mood) < order.indexOf(best)) best = mood;
    }
  }
  return best ? [{ type: "mood", mood: best }] : [];
}

function parsePeople(norm, profile) {
  return profile.people.filter((p) => has(norm, p.aliases)).map((p) => p.name);
}

export function understand(text, profile, ts = Date.now()) {
  const lang = detectLang(text);
  // "fell asleep" and "fell ill" are not falls.
  const norm = normalize(text).replace(/\bfell\s+(asleep|ill|sick)\b/g, "got $1");
  const clauses = norm.split(CLAUSE_SPLIT).map((c) => c.trim()).filter(Boolean);
  const people = parsePeople(norm, profile);

  const events = [
    ...parseVitals(norm),
    ...parseMedicines(clauses, profile, ts),
    ...parseSymptoms(clauses),
    ...parseMood(clauses),
  ];

  const activities = ACTIVITIES.filter((a) => {
    const word = has(norm, a.words);
    return word && !near(norm, word, NEGATION, { after: 2 }) && !near(norm, word, NEGATION_BEFORE, { after: 0, before: 2 });
  });
  for (const a of activities) events.push({ type: "activity", what: a.en, with: people });

  const sweet = has(norm, SWEETS);
  if (sweet) events.push({ type: "food", flag: "sweets", what: SWEET_EN[sweet] || "sweets" });
  if (has(norm, SKIPPED_MEAL)) events.push({ type: "food", flag: "skipped meal" });
  if (has(norm, POOR_SLEEP)) events.push({ type: "sleep", quality: "poor" });
  else if (has(norm, GOOD_SLEEP)) events.push({ type: "sleep", quality: "good" });

  for (const clause of clauses) {
    if (!has(clause, NEEDS)) continue;
    const med = profile.medicines.find((m) => has(clause, m.aliases));
    events.push(med
      ? { type: "need", what: `refill of ${med.name}`, medicineId: med.id }
      : { type: "need", what: clause });
  }

  const scam = has(norm, SCAM);
  if (scam) events.push({ type: "scam", keyword: scam });

  return { lang, events, english: describe(events) };
}

// A plain-English line for the family timeline, built from events alone.
export function describe(events) {
  const parts = [];
  for (const e of events) {
    if (e.type === "vital" && e.kind === "bp") parts.push(`BP ${e.systolic}/${e.diastolic}`);
    if (e.type === "vital" && e.kind === "sugar") parts.push(`sugar ${e.value}${e.fasting ? " (fasting)" : ""}`);
    if (e.type === "medicine") parts.push(`${e.status === "taken" ? "took" : "missed"} ${e.name} (${e.slot})`);
    if (e.type === "symptom") parts.push(e.status === "better" ? `${e.name} is better` : `mentioned ${e.name}`);
    if (e.type === "mood") parts.push(`feeling ${e.mood}`);
    if (e.type === "activity") parts.push(`${e.what}${e.with?.length ? ` with ${e.with.join(", ")}` : ""}`);
    if (e.type === "food") parts.push(e.flag === "sweets" ? `ate sweets (${e.what})` : "skipped a meal");
    if (e.type === "sleep") parts.push(`slept ${e.quality === "poor" ? "badly" : "well"}`);
    if (e.type === "need") parts.push(`needs ${e.what}`);
    if (e.type === "scam") parts.push(`mentioned a possible scam call ("${e.keyword}")`);
  }
  if (!parts.length) return "";
  const s = parts.join("; ");
  return s.charAt(0).toUpperCase() + s.slice(1) + ".";
}
