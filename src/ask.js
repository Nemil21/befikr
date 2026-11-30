// Answering the family's questions about her, from her records. One pipeline
// for every place they can ask: the dashboard, /api/ask (and so Claude Code),
// and the Telegram bot. Numbers and dates come from structured lookups over
// her care events; open questions get keyword matches over what she said.
// With a Claude key, Claude writes the answer from what was looked up;
// without one, the lookups are the answer.
import { answerQuestion } from "./ai.js";
import { reportMarkdown } from "./report.js";
import { SYMPTOMS } from "./lexicon.js";
import { id, DAY, fmtDay, fmtTime, localDate, slotForTime, startOfLocalDay } from "./util.js";

const KEEP = 200;
const MEMORY = 4;
const MEMORY_MS = 30 * 60000;

export function openAlerts(db, now = Date.now()) {
  return db.alerts.filter((a) => !a.acknowledged && now - a.ts < 7 * DAY).sort((a, b) =>
    (a.level === "urgent" ? 0 : 1) - (b.level === "urgent" ? 0 : 1) || b.ts - a.ts);
}

// ---------- understanding the question ----------

const MONTHS = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];
const MONTH = new RegExp(`\\b(since|in|during|from)\\s+(${MONTHS.map((m) => `${m}|${m.slice(0, 3)}`).join("|")})\\b`);

function monthStart(year, month) {
  const ts = Date.parse(`${year}-${String(month + 1).padStart(2, "0")}-01T12:00:00Z`);
  return startOfLocalDay(ts);
}

// "this week", "yesterday", "since October", "last 10 days"…
export function parseRange(question, now = Date.now()) {
  const q = question.toLowerCase();
  const today = startOfLocalDay(now);
  const days = (n, label) => ({ from: startOfLocalDay(now - (n - 1) * DAY), to: now, label });
  let m;
  if (/\btoday\b|\baaje\b|\baaj\b/.test(q)) return { from: today, to: now, label: "today" };
  if (/\byesterday\b|\bkal\b|\bgaikale\b/.test(q)) return { from: startOfLocalDay(today - DAY / 2), to: today, label: "yesterday" };
  if ((m = q.match(/\b(?:last|past)\s+(\d{1,3})\s+days?\b/))) return days(Number(m[1]), `the last ${m[1]} days`);
  if (/\blast week\b|\bprevious week\b/.test(q)) {
    const from = startOfLocalDay(now - 13 * DAY), to = startOfLocalDay(now - 6 * DAY);
    return { from, to, label: `in the week of ${fmtDay(from)} to ${fmtDay(to - 1)}` };
  }
  if (/\bthis week\b|\bpast week\b|\blast 7 days\b|\bweek\b/.test(q)) return days(7, "in the last 7 days");
  if (/\bthis month\b/.test(q)) {
    const [y, mo] = localDate(now).split("-").map(Number);
    return { from: monthStart(y, mo - 1), to: now, label: "this month" };
  }
  if (/\blast month\b/.test(q)) {
    const [y, mo] = localDate(now).split("-").map(Number);
    const py = mo === 1 ? y - 1 : y, pm = mo === 1 ? 11 : mo - 2;
    return { from: monthStart(py, pm), to: monthStart(y, mo - 1), label: "last month" };
  }
  if ((m = q.match(MONTH))) {
    const month = MONTHS.findIndex((x) => x.startsWith(m[2]));
    let [y, cur] = localDate(now).split("-").map(Number);
    if (month > cur - 1) y -= 1;
    const from = monthStart(y, month);
    const name = MONTHS[month][0].toUpperCase() + MONTHS[month].slice(1);
    if (m[1] === "since" || m[1] === "from") return { from, to: now, label: `since ${name}` };
    return { from, to: Math.min(now, month === 11 ? monthStart(y + 1, 0) : monthStart(y, month + 1)), label: `in ${name}` };
  }
  return null;
}

const MED_WORDS = /\b(medicines?|medications?|meds|tablets?|pills?|doses?|dava|dawa|dawai|goli|missed|forgot|forget)\b/;
const TOPIC_WORDS = {
  bp: /\b(bp|blood pressure|pressure)\b/,
  sugar: /\b(sugar|glucose|diabet\w*)\b/,
  mood: /\b(mood|lonely|loneliness|sad|low|happy|anxious|anxiety|worried|spirits|feeling|feel)\b/,
  sleep: /\b(sleep|slept|sleeping|insomnia|neend|oongh|ungh)\b/,
};
const GENERAL = /\b(how is|how's|how was|how has|doing|update|status|ok|okay|alright|news|anything|kem|kaisi)\b/;
const FOLLOW_UP = /^(and|what about|how about|also|same|ok and|then)\b/;

// How a family member might name each symptom in a question.
const SYMPTOM_ASKED = {
  "chest pain": /\bchest|\bheart/, breathlessness: /\bbreath/, "a fall": /\bfall|\bfell\b/, fainting: /\bfaint/,
  "numbness or slurred speech": /\bnumb|\bslurred|\bstroke/, dizziness: /\bdizz/, "knee pain": /\bknee/, "back pain": /\bback\b/,
  headache: /\bhead/, fever: /\bfever|\btemperature/, "cough or cold": /\bcough|\bcold\b/, weakness: /\bweak/,
  swelling: /\bswell/, "acidity or gas": /\bacidity|\bgas\b/, "blurred vision": /\bvision|\bblurred|\beyes?\b/,
};

function symptomsIn(q) {
  const named = SYMPTOMS.filter((s) => SYMPTOM_ASKED[s.en]?.test(q)).map((s) => s.en);
  if (named.length) return named;
  if (/\b(pain|hurts?|aches?|aching)\b/.test(q)) return SYMPTOMS.filter((s) => /pain|headache/.test(s.en)).map((s) => s.en);
  if (/\b(symptoms?|complain\w*|unwell|sick|ill|health)\b/.test(q)) return SYMPTOMS.map((s) => s.en);
  return [];
}

function topicsOf(q, profile) {
  const topics = [];
  if (MED_WORDS.test(q)) {
    const meds = profile.medicines.filter((m) => q.includes(m.purpose.toLowerCase()) || m.aliases.some((a) => q.includes(a)) || q.includes(m.name.split(" ")[0].toLowerCase()));
    topics.push({ kind: "medicine", meds: meds.length ? meds : profile.medicines });
  } else {
    for (const k of ["bp", "sugar"]) if (TOPIC_WORDS[k].test(q)) topics.push({ kind: k });
  }
  const symptoms = symptomsIn(q);
  if (symptoms.length) topics.push({ kind: "symptom", names: symptoms, any: !SYMPTOMS.some((s) => SYMPTOM_ASKED[s.en]?.test(q)) });
  for (const k of ["mood", "sleep"]) if (TOPIC_WORDS[k].test(q) && !(k === "mood" && symptoms.length)) topics.push({ kind: k });
  return topics;
}

const STOP = new Set(("a an the is was were be been has have had do does did she her hers mummy mom mother maa ma papa dad father " +
  "what when where who why how which any anything about with to of in on for at by from and or not no yes this that these those " +
  "today yesterday week month last past since days day ago tell me us please can could would should will said say says talk talked " +
  "there their they it its i you your my our up so just than then also ever been going go went get got").split(" "));

function keywordsOf(q, profile) {
  const names = new Set([profile.callName, ...profile.family.map((f) => f.name)].map((x) => x.toLowerCase()));
  return [...new Set(q.toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, " ").split(/\s+/))]
    .filter((w) => w.length > 2 && !STOP.has(w) && !names.has(w) && !/^\d+$/.test(w));
}

// ---------- lookups ----------

const inRange = (range) => (e) => !range || (e.ts >= range.from && e.ts < range.to);
const when = (ts) => `${fmtDay(ts)}, ${fmtTime(ts)}`;

function readings(db, kind, range) {
  return db.entries.filter(inRange(range)).flatMap((e) => e.events.filter((x) => x.kind === kind).map((x) => ({ ...x, ts: e.ts, entryId: e.id })));
}

function lastBefore(db, kind, range) {
  return range ? readings(db, kind, { from: 0, to: range.from }).at(-1) : null;
}

const bpText = (r) => `${r.systolic}/${r.diastolic}`;
const sugarText = (r) => `${r.value}${r.fasting ? " fasting" : ""}`;

function vitalFacts(db, kind, range, used) {
  const rs = readings(db, kind, range);
  const name = kind === "bp" ? "BP" : "Sugar";
  const fmt = kind === "bp" ? bpText : sugarText;
  if (!rs.length) {
    const prev = lastBefore(db, kind, range);
    return [`${name}: no readings ${range ? range.label : "in her records"}.${prev ? ` The last one before that was ${fmt(prev)} on ${when(prev.ts)}.` : ""}`];
  }
  rs.forEach((r) => used.add(r.entryId));
  const lines = [`${name} ${range ? range.label : "readings"} (${rs.length} reading${rs.length === 1 ? "" : "s"}):`, ...rs.map((r) => `• ${when(r.ts)}: ${fmt(r)}`)];
  if (rs.length > 1) {
    const key = kind === "bp" ? (r) => r.systolic : (r) => r.value;
    const hi = rs.reduce((a, b) => (key(b) > key(a) ? b : a));
    const lo = rs.reduce((a, b) => (key(b) < key(a) ? b : a));
    lines.push(`Highest ${fmt(hi)} (${fmtDay(hi.ts)}), lowest ${fmt(lo)} (${fmtDay(lo.ts)}).`);
  }
  if (kind === "bp" && db.parent.usualBp) lines.push(`Her usual BP is ${db.parent.usualBp}.`);
  return lines;
}

const SLOTS = ["morning", "afternoon", "night"];

function medicineFacts(db, meds, range, used, now) {
  const days = [];
  for (let t = startOfLocalDay(range.from + DAY / 2); t < range.to; t += DAY) days.push(localDate(t + DAY / 2));
  const lines = [`Medicines ${range.label}:`];
  for (const m of meds) {
    const last = new Map();
    for (const e of db.entries.filter(inRange(range))) {
      for (const x of e.events) if (x.type === "medicine" && x.medicineId === m.id) last.set(`${localDate(e.ts)}:${x.slot}`, { status: x.status, ts: e.ts, entryId: e.id });
    }
    const all = [...last.values()];
    all.forEach((x) => used.add(x.entryId));
    const taken = all.filter((x) => x.status === "taken").length;
    const missed = all.filter((x) => x.status === "missed");
    // Today only counts the doses already due.
    const expected = days.reduce((n, d) => n + m.times.filter((slot) => d !== localDate(now) || SLOTS.indexOf(slot) <= SLOTS.indexOf(slotForTime(now))).length, 0);
    const unknown = Math.max(0, expected - all.length);
    lines.push(`• ${m.name} (${m.purpose}): taken ${taken}, missed ${missed.length}${missed.length ? ` (${missed.map((x) => fmtDay(x.ts)).join("; ")})` : ""}${unknown ? `, not mentioned ${unknown}` : ""}`);
  }
  return lines;
}

function symptomFacts(db, names, range, used, any) {
  // "Any pain?" lists only what she has mentioned.
  if (any) {
    names = names.filter((name) => db.entries.filter(inRange(range)).some((e) => e.events.some((x) => x.type === "symptom" && x.name === name)));
    if (!names.length) return [`Symptoms: she hasn't mentioned any${range ? ` ${range.label}` : ""}.`];
  }
  return names.flatMap((name) => {
    const all = db.entries.filter((e) => e.events.some((x) => x.type === "symptom" && x.name === name));
    const hits = all.filter(inRange(range));
    if (!hits.length) return [`${cap(name)}: ${all.length ? `not mentioned ${range.label}; last mentioned ${when(all.at(-1).ts)}.` : "she hasn't mentioned it in her records."}`];
    hits.forEach((e) => used.add(e.id));
    const better = hits.filter((e) => e.events.some((x) => x.name === name && x.status === "better"));
    const daysMentioned = new Set(hits.map((e) => localDate(e.ts))).size;
    return [`${cap(name)}: first mentioned ${when(all[0].ts)}, last mentioned ${when(all.at(-1).ts)}; on ${daysMentioned} day${daysMentioned === 1 ? "" : "s"}${range ? ` ${range.label}` : ""}.${better.length ? ` She said it was better on ${better.map((e) => fmtDay(e.ts)).join("; ")}.` : ""}`,
      ...hits.slice(-4).map((e) => `• ${when(e.ts)}: ${e.english || e.text}`)];
  });
}

function eventFacts(db, type, range, used, label, fmt) {
  const hits = db.entries.filter(inRange(range)).flatMap((e) => e.events.filter((x) => x.type === type).map((x) => ({ ...x, e })));
  if (!hits.length) return [`${label}: nothing in her records${range ? ` ${range.label}` : ""}.`];
  hits.forEach((x) => used.add(x.e.id));
  return [`${label}${range ? ` ${range.label}` : ""}:`, ...hits.slice(-8).map((x) => `• ${when(x.e.ts)}: ${fmt(x)} (“${x.e.english || x.e.text}”)`)];
}

// Keyword matches over what she said. Vector search over embeddings slots in
// here once her records move to a database (#2).
function searchEntries(db, words, range) {
  if (!words.length) return [];
  const res = words.map((w) => new RegExp(`(?<![\\p{L}\\p{N}])${w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`, "iu"));
  return db.entries.filter(inRange(range))
    .map((e) => ({ e, score: res.filter((re) => re.test(`${e.english || ""} ${e.text}`)).length }))
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score || b.e.ts - a.e.ts)
    .slice(0, 8).map((x) => x.e).sort((a, b) => a.ts - b.ts);
}

const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);

// What the records say about a question: topics, time range, facts, matches.
export function retrieve(db, question, { now = Date.now(), history = [] } = {}) {
  const q = question.toLowerCase().trim();
  const prev = history.at(-1);
  let range = parseRange(q, now);
  let topics = topicsOf(q, db.parent);
  // "And last week?" keeps the topic; "what about sugar?" keeps the time range.
  const followUp = prev && (FOLLOW_UP.test(q) || (!topics.length && range && !GENERAL.test(q)));
  if (!topics.length && followUp) topics = prev.topics;
  if (!range && followUp && prev.range) range = prev.range;
  const general = !topics.length && GENERAL.test(q);

  const used = new Set();
  const facts = [];
  const week = { from: startOfLocalDay(now - 6 * DAY), to: now, label: "in the last 7 days" };
  for (const t of topics) {
    if (t.kind === "bp" || t.kind === "sugar") facts.push(...vitalFacts(db, t.kind, range || week, used));
    if (t.kind === "medicine") facts.push(...medicineFacts(db, t.meds, range || week, used, now));
    if (t.kind === "symptom") facts.push(...symptomFacts(db, t.names, range, used, t.any));
    if (t.kind === "mood") facts.push(...eventFacts(db, "mood", range || week, used, "Mood", (x) => `felt ${x.mood}`));
    if (t.kind === "sleep") facts.push(...eventFacts(db, "sleep", range || week, used, "Sleep", (x) => `slept ${x.quality === "poor" ? "badly" : "well"}`));
  }
  const words = topics.length || general ? [] : keywordsOf(q, db.parent);
  const matches = searchEntries(db, words, range);
  matches.forEach((e) => used.add(e.id));
  return { range, topics, general, words, facts, matches, used: [...used] };
}

// ---------- answering ----------

function contextFor(db, question, r, history, now) {
  const p = db.parent;
  const report = db.reports.at(-1);
  const alerts = openAlerts(db, now).map((a) => `- [${a.level}] ${when(a.ts)}: ${a.title}. ${a.action}`);
  const recent = db.entries.slice(-30).map((e) => `- ${when(e.ts)}: ${e.english || e.text}`);
  const profile = { ...p, people: p.people.map((x) => `${x.name} (${x.relation})`), family: p.family.map((f) => `${f.name} (${f.relation})`) };
  return [
    `Today is ${when(now)}.${r.range ? ` The question covers ${fmtDay(r.range.from)} to ${fmtDay(r.range.to - 1)}.` : ""}`,
    `Profile: ${JSON.stringify(profile)}`,
    `Open alerts:\n${alerts.join("\n") || "none"}`,
    r.facts.length ? `Looked up for this question:\n${r.facts.join("\n")}` : "",
    r.matches.length ? `Things she said that match the question:\n${r.matches.map((e) => `- ${when(e.ts)}: ${e.english || ""} (“${e.text}”)`).join("\n")}` : "",
    `Latest report:\n${report ? reportMarkdown(db, report) : "none"}`,
    `What she said recently (last 30):\n${recent.join("\n")}`,
    history.length ? `Earlier in this conversation:\n${history.map((h) => `Q: ${h.q}\nA: ${h.a}`).join("\n")}` : "",
    `If you point to a medical concern, suggest asking ${p.doctor?.name || "her doctor"}; never diagnose.`,
  ].filter(Boolean).join("\n\n");
}

export function localAnswer(db, question, r, now = Date.now()) {
  const p = db.parent;
  const doctor = p.doctor?.name || "her doctor";
  const report = db.reports.at(-1);
  if (r.facts.length) {
    const medical = r.topics.some((t) => ["bp", "sugar", "symptom", "medicine"].includes(t.kind));
    return [...r.facts, medical ? `\nBefikr isn't a doctor: ask ${doctor} what this means for her.` : ""].filter(Boolean).join("\n");
  }
  if (r.general || (!r.words.length && !r.topics.length)) {
    const alerts = openAlerts(db, now);
    const last = db.entries.at(-1);
    return [
      report ? `Latest report (${fmtDay(report.ts)}): ${report.narrative.headline}. ${report.narrative.summary}` : "",
      alerts.length ? `Open alerts:\n${alerts.map((a) => `• ${a.level === "urgent" ? "Urgent: " : ""}${a.title}. ${a.action}`).join("\n")}` : "No open alerts.",
      last ? `She last spoke ${when(last.ts)}: “${last.english || last.text}”` : "",
    ].filter(Boolean).join("\n\n");
  }
  if (r.matches.length) {
    return [`What she said${r.range ? ` ${r.range.label}` : ""} about ${r.words.join(", ")}:`,
      ...r.matches.map((e) => `• ${when(e.ts)}: ${e.english || e.text}`)].join("\n");
  }
  return `Her records don't cover that: nothing she said${r.range ? ` ${r.range.label}` : ""} mentions ${r.words.map((w) => `“${w}”`).join(" or ")}. You could ask her on your next call.`;
}

// Per-conversation memory so "and last week?" follows on from the question before.
const conversations = new Map();

function historyOf(key, now) {
  if (!key) return [];
  const h = (conversations.get(key) || []).filter((x) => now - x.ts < MEMORY_MS);
  conversations.set(key, h);
  return h;
}

export function forget(key) { conversations.delete(key); }

// The one entry point. `who` and `via` are for the audit log; `conversation`
// keys the follow-up memory (a Telegram chat, a plugin session).
export async function ask(db, question, { who = "family", via = "dashboard", conversation = null, now = Date.now(), useAi = true } = {}) {
  const history = historyOf(conversation, now);
  const r = retrieve(db, question, { now, history });
  const ai = useAi ? await answerQuestion(db, question, contextFor(db, question, r, history, now)) : null;
  const answer = ai?.text || localAnswer(db, question, r, now);
  const by = ai?.by || "rules";
  if (conversation) {
    history.push({ ts: now, q: question, a: answer, topics: r.topics, range: r.range });
    conversations.set(conversation, history.slice(-MEMORY));
  }
  db.asks ||= [];
  db.asks.push({ id: id("qa"), ts: now, who, via, question, answer, by, ...(ai ? { model: ai.model } : {}), used: r.used });
  if (db.asks.length > KEEP) db.asks.splice(0, db.asks.length - KEEP);
  return { answer, by, used: r.used };
}
