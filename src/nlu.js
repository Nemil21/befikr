// Offline understanding engine: turns one spoken sentence into structured care
// events with keyword rules. It needs no API key, so `docker compose up` works
// out of the box. When ANTHROPIC_API_KEY is set, ai.js does this job instead and
// this engine stays as the fallback.
import {
  TAKEN, MISSED, GENERIC_MED, SLOT_WORDS, BP_WORDS, SUGAR_WORDS, FASTING_WORDS, NEGATION, BETTER,
  SYMPTOMS, MOODS, ACTIVITIES, SWEETS, SWEET_EN, SKIPPED_MEAL, POOR_SLEEP, GOOD_SLEEP, NEEDS, SCAM, CLAUSE_SPLIT, has,
} from "./lexicon.js";
import { normalize, detectLang, slotForTime } from "./util.js";

const BP_PAIR = /(\d{2,3})\s*(?:\/|upar|uper|over|by|par|bata|on|ઉપર|પર|બટા|ऊपर|पर|बटा)\s*(\d{2,3})/;

function slotIn(clause) {
  for (const [slot, words] of Object.entries(SLOT_WORDS)) if (has(clause, words)) return slot;
  return null;
}

function parseVitals(norm) {
  const events = [];
  const pair = norm.match(BP_PAIR);
  const mentionsBp = has(norm, BP_WORDS);
  if (pair) {
    const sys = Number(pair[1]);
    const dia = Number(pair[2]);
    if (sys >= 70 && sys <= 260 && dia >= 40 && dia <= 160 && sys > dia) {
      events.push({ type: "vital", kind: "bp", systolic: sys, diastolic: dia });
    }
  } else if (mentionsBp) {
    const after = norm.slice(norm.indexOf(mentionsBp));
    const nums = (after.match(/\d{2,3}/g) || []).map(Number);
    if (nums.length >= 2 && nums[0] > nums[1] && nums[0] >= 70 && nums[0] <= 260) {
      events.push({ type: "vital", kind: "bp", systolic: nums[0], diastolic: nums[1] });
    }
  }
  const sugarWord = has(norm, SUGAR_WORDS);
  if (sugarWord) {
    const after = norm.slice(norm.indexOf(sugarWord));
    const n = (after.match(/\d{2,3}/) || [])[0];
    const value = Number(n);
    if (n && value >= 30 && value <= 600) {
      events.push({ type: "vital", kind: "sugar", value, fasting: Boolean(has(norm, FASTING_WORDS)) });
    }
  }
  return events;
}

function parseMedicines(clauses, profile, ts) {
  const events = [];
  const seen = new Set();
  // "sugar ni goli ane cholesterol ni goli lidhi": the first clause names a
  // medicine without a verb, so it waits for the next clause's verb.
  let waiting = [];
  for (const clause of clauses) {
    const specific = profile.medicines.filter((m) => has(clause, m.aliases));
    const generic = has(clause, GENERIC_MED);
    if (has(clause, NEEDS)) { waiting = []; continue; } // "goli khalas thai gai" is a refill need, not a dose
    const status = has(clause, MISSED) ? "missed" : has(clause, TAKEN) ? "taken" : null;
    if (!status) {
      if (specific.length || generic) waiting.push({ clause, specific });
      continue;
    }
    if (!specific.length && !generic && !waiting.length) continue;
    const slot = slotIn(clause) || waiting.map((w) => slotIn(w.clause)).find(Boolean) || slotForTime(ts);
    const named = [...waiting.flatMap((w) => w.specific), ...specific];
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
      if (!has(clause, s.words)) continue;
      let status = "present";
      if (!s.red) {
        if (has(clause, BETTER)) status = "better";
        else if (has(clause, NEGATION)) continue; // "ghutan ma have nathi dukhtu"
      }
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
      if (!has(clause, m.words)) continue;
      let mood = m.mood;
      if (mood === "happy" && has(clause, NEGATION)) mood = "low";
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
  const norm = normalize(text);
  const clauses = norm.split(CLAUSE_SPLIT).map((c) => c.trim()).filter(Boolean);
  const people = parsePeople(norm, profile);

  const events = [
    ...parseVitals(norm),
    ...parseMedicines(clauses, profile, ts),
    ...parseSymptoms(clauses),
    ...parseMood(clauses),
  ];

  const activities = ACTIVITIES.filter((a) => has(norm, a.words));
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
