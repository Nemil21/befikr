// Optional Claude layer. With ANTHROPIC_API_KEY set, Claude understands what
// the parent said (any mix of Gujarati, Hindi and English), writes her reply,
// and writes the family report. Without a key every function returns null and
// the offline engine takes over. Safety decisions never come from here: they
// come from rules.js.
import Anthropic from "@anthropic-ai/sdk";
import { z } from "zod";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { fmtTime, fmtDay, slotForTime } from "./util.js";

// Each sentence she says needs an answer in a second or two, so understanding
// and translation use the fast model; reports and questions use the stronger one.
const MODEL = process.env.BEFIKR_MODEL || "claude-opus-5-5";
const FAST_MODEL = process.env.BEFIKR_FAST_MODEL || "claude-haiku-5-5";
const enabled = Boolean(process.env.ANTHROPIC_API_KEY || process.env.ANTHROPIC_AUTH_TOKEN);
const client = enabled ? new Anthropic({ timeout: 30_000, maxRetries: 1 }) : null;

export const aiEnabled = () => enabled;

// Flat schema with no nullable fields: empty arrays, "" and "none" mean absent.
const Understanding = z.object({
  language: z.enum(["gu", "hi", "en"]).describe("main language she spoke"),
  english: z.string().describe("one or two plain English sentences for her son: what she said, faithfully, no advice"),
  medicines: z.array(z.object({
    medicineId: z.string().describe("id from the medicine list"),
    status: z.enum(["taken", "missed"]),
    slot: z.enum(["morning", "afternoon", "night"]),
  })),
  bpReadings: z.array(z.object({ systolic: z.number(), diastolic: z.number() })),
  sugarReadings: z.array(z.object({ value: z.number().describe("mg/dL"), fasting: z.boolean() })),
  symptoms: z.array(z.object({
    name: z.string().describe("short English label, e.g. 'knee pain', 'chest pain'"),
    red: z.boolean().describe("true for chest pain, breathlessness, a fall, fainting, numbness, slurred speech, confusion"),
    status: z.enum(["present", "better"]),
  })),
  mood: z.enum(["none", "happy", "ok", "low", "lonely", "anxious"]),
  activities: z.array(z.object({ what: z.string().describe("short English, e.g. 'went to the temple'"), with: z.array(z.string()) })),
  sweets: z.string().describe("what sweet she ate, or empty"),
  skippedMeal: z.boolean(),
  sleep: z.enum(["unknown", "good", "poor"]),
  needs: z.array(z.object({ what: z.string(), medicineId: z.string().describe("id if it is a medicine refill, else empty") })),
  scamKeyword: z.string().describe("if a call asked for OTP/KYC/money or threatened arrest: the giveaway word, else empty"),
  reply: z.string().describe("what Befikr says back to her, in her language and script"),
});

function profileBlock(db) {
  const p = db.parent;
  return [
    `Parent: ${p.name} (${p.callName} to her family), ${p.age}, ${p.city}. Conditions: ${p.conditions.join(", ")}.`,
    `Medicines (id: name, purpose, times): ${p.medicines.map((m) => `${m.id}: ${m.name}, ${m.purpose}, ${m.times.join("+")}`).join("; ")}.`,
    `People she mentions: ${p.people.map((x) => `${x.name} (${x.relation})`).join(", ")}.`,
    `Family: ${p.family.map((f) => `${f.name}, her ${f.relation}, in ${f.city}`).join("; ")}. Doctor: ${p.doctor.name}.`,
  ].join("\n");
}

function toEvents(o, db) {
  const meds = new Map(db.parent.medicines.map((m) => [m.id, m]));
  const events = [];
  for (const m of o.medicines) {
    if (meds.has(m.medicineId)) events.push({ type: "medicine", medicineId: m.medicineId, name: meds.get(m.medicineId).name, status: m.status, slot: m.slot });
  }
  for (const b of o.bpReadings) events.push({ type: "vital", kind: "bp", systolic: b.systolic, diastolic: b.diastolic });
  for (const g of o.sugarReadings) events.push({ type: "vital", kind: "sugar", value: g.value, fasting: g.fasting });
  for (const s of o.symptoms) events.push({ type: "symptom", name: s.name.toLowerCase(), red: s.red, status: s.status });
  if (o.mood !== "none") events.push({ type: "mood", mood: o.mood });
  for (const a of o.activities) events.push({ type: "activity", what: a.what, with: a.with });
  if (o.sweets) events.push({ type: "food", flag: "sweets", what: o.sweets });
  if (o.skippedMeal) events.push({ type: "food", flag: "skipped meal" });
  if (o.sleep !== "unknown") events.push({ type: "sleep", quality: o.sleep });
  for (const n of o.needs) events.push(meds.has(n.medicineId) ? { type: "need", what: `refill of ${meds.get(n.medicineId).name}`, medicineId: n.medicineId } : { type: "need", what: n.what });
  if (o.scamKeyword) events.push({ type: "scam", keyword: o.scamKeyword });
  return events;
}

export async function understandWithClaude(db, text, ts, messages) {
  if (!client) return null;
  const recent = db.entries.slice(-6).map((e) => `- ${fmtDay(e.ts)} ${fmtTime(e.ts)}: ${e.english || e.text}`).join("\n");
  const son = db.parent.family[0]?.name || "her family";
  const system = `You are Befikr, a warm companion that elderly Indian parents talk to by voice. Her family lives far away and reads reports you help produce.

${profileBlock(db)}

Current local time: ${fmtDay(ts)} ${fmtTime(ts)} (${slotForTime(ts)}).

Understand what she just said and return structured events. Speech-to-text may mangle words, mix Gujarati, Hindi and English, or write English words in Gujarati script (e.g. "બીપી" is BP). Only record what she actually said; do not invent readings or doses. If she mentions a medicine without naming it ("savar ni goli lidhi"), record each medicine scheduled for that slot.

Then write her reply, which will be spoken aloud:
- in the language and script she used (Gujarati script for Gujarati, Devanagari for Hindi), simple and warm, as a caring younger relative would speak;
- at most three short sentences, plus at most one gentle question if something important is missing today (e.g. her BP tablet);
- never give dosing advice beyond "don't take a double dose without asking the doctor"; never ask for an OTP, PIN or bank detail;
- if she mentions chest pain, breathlessness, a fall, fainting, numbness, a very high or low reading, or a suspicious call asking for OTP/KYC, tell her to sit and rest (or not to share any OTP), say you're letting ${son} know, and to call 108 if it gets worse;
- you may refer back to something from the recent history naturally.
${messages.length ? `\nAlso pass on these messages from her family at the end of the reply, in her language:\n${messages.map((m) => `- from ${m.from}: "${m.text}"`).join("\n")}` : ""}

Recent history (oldest first):
${recent || "(none)"}`;

  try {
    const response = await client.messages.parse({
      model: FAST_MODEL,
      max_tokens: 4000,
      output_config: { effort: "low", format: zodOutputFormat(Understanding) },
      system,
      messages: [{ role: "user", content: `She said: "${text}"` }],
    });
    if (response.stop_reason === "refusal" || !response.parsed_output) return null;
    const out = response.parsed_output;
    return { lang: out.language, english: out.english, events: toEvents(out, db), reply: out.reply };
  } catch (err) {
    console.warn("[befikr] Claude understanding failed, using offline engine:", err?.message || err);
    return null;
  }
}

const Report = z.object({
  headline: z.string().describe("one line, like a care manager's subject line"),
  summary: z.string().describe("2-3 sentences: how she is doing overall this period"),
  upTo: z.string().describe("2-3 sentences: what she has been doing, who she met, in a warm tone"),
  attention: z.array(z.object({ title: z.string(), why: z.string(), action: z.string() })).describe("ranked, most important first; empty if nothing needs attention"),
  talkAbout: z.array(z.string()).describe("3-4 specific, warm things to bring up on the next call, drawn from what she said"),
  askDoctor: z.array(z.string()).describe("0-3 concrete questions for her doctor at the next visit"),
});

export async function writeReport(db, data) {
  if (!client) return null;
  const p = db.parent;
  const son = p.family[0]?.name || "the family";
  try {
    const response = await client.messages.parse({
      model: MODEL,
      max_tokens: 8000,
      output_config: { effort: "medium", format: zodOutputFormat(Report) },
      system: `You are Befikr's care consultant. Every few days you write ${son} a short, honest report about his mother, ${p.name} ("${p.callName}"), who lives alone in ${p.city} while he lives in ${p.family[0]?.city}. He is busy and anxious: lead with what matters, be specific, never alarmist, never vague. Use only the data given; when something is unknown (e.g. she didn't mention a dose), say so rather than guessing. You are not a doctor: point to her doctor, ${p.doctor.name}, for medical decisions.`,
      messages: [{ role: "user", content: `Report data (computed by Befikr's rules):\n${JSON.stringify(data, null, 1)}` }],
    });
    if (response.stop_reason === "refusal" || !response.parsed_output) return null;
    return response.parsed_output;
  } catch (err) {
    console.warn("[befikr] Claude report failed, using template:", err?.message || err);
    return null;
  }
}

export async function answerQuestion(db, question, context) {
  if (!client) return null;
  try {
    const response = await client.messages.create({
      model: MODEL,
      max_tokens: 2000,
      output_config: { effort: "low" },
      system: `You answer a family member's questions about their parent, ${db.parent.name} ("${db.parent.callName}"), using only Befikr's records below. Be brief and specific, quote dates and readings, and say plainly when the records don't cover something. You are not a doctor.\n\n${context}`,
      messages: [{ role: "user", content: question }],
    });
    if (response.stop_reason === "refusal") return null;
    return response.content.filter((b) => b.type === "text").map((b) => b.text).join("\n");
  } catch (err) {
    console.warn("[befikr] Claude answer failed:", err?.message || err);
    return null;
  }
}

export async function translateForParent(text, lang) {
  if (!client || lang === "en") return null;
  try {
    const response = await client.messages.create({
      model: FAST_MODEL,
      max_tokens: 1000,
      output_config: { effort: "low" },
      system: `Translate the family member's message into simple, warm spoken ${lang === "gu" ? "Gujarati (Gujarati script)" : "Hindi (Devanagari)"} for an elderly mother. Output only the translation.`,
      messages: [{ role: "user", content: text }],
    });
    return response.content.filter((b) => b.type === "text").map((b) => b.text).join("").trim() || null;
  } catch {
    return null;
  }
}
