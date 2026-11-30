// Befikr server: the parent's voice screen, the family dashboard, and a small
// JSON API that the Claude Code plugin also uses. Built on node:http to keep
// dependencies to three (Claude SDK, zod, nodemailer).
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import * as store from "./src/store.js";
import { seed, VERSION } from "./src/seed.js";
import { talk } from "./src/care.js";
import { sweep, statusOf, stockDaysLeft, THRESHOLDS } from "./src/rules.js";
import { generateReport, reportMarkdown } from "./src/report.js";
import { aiEnabled, answerQuestion, translateForParent } from "./src/ai.js";
import { channelStatus, contactsOf, deliver, notifyAlerts, notifyReport, testMessage, CHANNELS, KINDS, VALID } from "./src/notify.js";
import { sarvamEnabled, transcribe, translate as sarvamTranslate, keytermsFor, genderOf, queueVoice, voiceFor } from "./src/sarvam.js";
import { id, DAY, ago, fmtDay, fmtTime, localDate, gujaratiToDevanagari } from "./src/util.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC = path.join(here, "public");
const PORT = Number(process.env.PORT || 3000);

const stored = store.load();
let db = stored?.version === VERSION ? stored : store.replace(await seed());

// Notifications go out in the background: the parent's reply never waits on
// an email server or a messaging API.
function background(work) {
  work.then(() => store.save(), (err) => console.error("notify:", err));
}

// ---------- views ----------

function openAlerts(now = Date.now()) {
  return db.alerts.filter((a) => !a.acknowledged && now - a.ts < 7 * DAY).sort((a, b) =>
    (a.level === "urgent" ? 0 : 1) - (b.level === "urgent" ? 0 : 1) || b.ts - a.ts);
}

function nextReportAt() {
  const last = db.reports.at(-1);
  return (last ? last.ts : Date.now()) + (db.meta.reportEveryDays || 3) * DAY;
}

function todaySnapshot(now = Date.now()) {
  const today = localDate(now);
  const ev = db.entries.filter((e) => localDate(e.ts) === today).flatMap((e) => e.events);
  const meds = db.parent.medicines.flatMap((m) => m.times.map((slot) => {
    const hit = ev.filter((x) => x.type === "medicine" && x.medicineId === m.id && x.slot === slot).at(-1);
    return { name: m.name, purpose: m.purpose, slot, status: hit ? hit.status : "unknown" };
  }));
  const lastOf = (kind) => db.entries.flatMap((e) => e.events.filter((x) => x.kind === kind).map((x) => ({ ...x, ts: e.ts }))).at(-1) || null;
  return { meds, lastBp: lastOf("bp"), lastSugar: lastOf("sugar") };
}

function series(kind, days = 10, now = Date.now()) {
  return db.entries.filter((e) => now - e.ts < days * DAY).flatMap((e) =>
    e.events.filter((x) => x.kind === kind).map((x) => ({ ts: e.ts, ...x })));
}

function publicState() {
  const now = Date.now();
  const last = db.entries.at(-1);
  return {
    now,
    aiEnabled: aiEnabled(),
    parent: db.parent,
    status: statusOf(db, now),
    lastSpokeAt: last?.ts || null,
    lastSpokeAgo: last ? ago(last.ts, now) : null,
    alerts: openAlerts(now),
    today: todaySnapshot(now),
    bp: series("bp"),
    sugar: series("sugar"),
    stock: db.parent.medicines.map((m) => ({ name: m.name, daysLeft: stockDaysLeft(m, now) })),
    entries: db.entries.slice(-40).reverse(),
    reports: db.reports.map((r) => ({ id: r.id, ts: r.ts, status: r.status, headline: r.narrative.headline })).reverse(),
    nextReportAt: nextReportAt(),
    messages: db.messages.slice(-10).reverse(),
    thresholds: THRESHOLDS,
    channels: channelStatus(),
    reach: contactsOf(db),
    notifications: (db.notifications || []).slice(-20).reverse().map(({ html, text, ...n }) => n),
    claudeCodeSeenAt: db.meta.claudeCodeSeenAt || null,
  };
}

// Compact view for the Claude Code plugin and other notifiers.
function statusView() {
  const now = Date.now();
  const last = db.entries.at(-1);
  const r = db.reports.at(-1);
  return {
    parent: db.parent.callName,
    name: db.parent.name,
    city: db.parent.city,
    status: statusOf(db, now),
    lastSpokeAt: last?.ts || null,
    lastSpokeAgo: last ? ago(last.ts, now) : null,
    lastSaid: last ? { english: last.english, original: last.text, when: `${fmtDay(last.ts)} ${fmtTime(last.ts)}` } : null,
    alerts: openAlerts(now).map((a) => ({ id: a.id, level: a.level, title: a.title, detail: a.detail, action: a.action, when: ago(a.ts, now) })),
    latestReport: r ? { id: r.id, headline: r.narrative.headline, when: ago(r.ts, now) } : null,
    nextReportIn: Math.max(0, Math.round((nextReportAt() - now) / 3600000)) + "h",
  };
}

function askContext() {
  const r = db.reports.at(-1);
  const lines = db.entries.slice(-30).map((e) => `- ${fmtDay(e.ts)} ${fmtTime(e.ts)}: ${e.english || e.text}`);
  const alerts = openAlerts().map((a) => `- [${a.level}] ${a.title}: ${a.action}`);
  return `Profile: ${JSON.stringify({ ...db.parent, people: db.parent.people.map((p) => `${p.name} (${p.relation})`) })}\n\nOpen alerts:\n${alerts.join("\n") || "none"}\n\nLatest report:\n${r ? reportMarkdown(db, r) : "none"}\n\nWhat she said (last 30):\n${lines.join("\n")}`;
}

function localAnswer(question) {
  const q = question.toLowerCase();
  const pick = (pred) => db.entries.filter(pred).slice(-6).map((e) => `- ${fmtDay(e.ts)} ${fmtTime(e.ts)}: ${e.english}`).join("\n");
  const topic = [["bp", (e) => e.events.some((x) => x.kind === "bp" || x.medicineId === "amlodipine")],
    ["pressure", (e) => e.events.some((x) => x.kind === "bp")],
    ["sugar", (e) => e.events.some((x) => x.kind === "sugar" || x.medicineId === "metformin")],
    ["medicine", (e) => e.events.some((x) => x.type === "medicine")], ["tablet", (e) => e.events.some((x) => x.type === "medicine")],
    ["knee", (e) => e.events.some((x) => x.name === "knee pain")], ["pain", (e) => e.events.some((x) => x.type === "symptom")],
    ["mood", (e) => e.events.some((x) => x.type === "mood")], ["lonely", (e) => e.events.some((x) => x.type === "mood")],
    ["sleep", (e) => e.events.some((x) => x.type === "sleep")]].find(([k]) => q.includes(k));
  const r = db.reports.at(-1);
  const head = r ? `Latest report: ${r.narrative.headline}. ${r.narrative.summary}` : "";
  return topic ? `${head}\n\nWhat she said about ${topic[0]}:\n${pick(topic[1]) || "nothing recently"}` : `${head}\n\n${reportMarkdown(db, r)}`;
}

// What she said, understood and answered: the same path for typed text and her voice.
async function hear(text, extra = {}) {
  const { entry, raised, urgent } = await talk(db, text, Date.now());
  Object.assign(entry, extra);
  store.save();
  if (raised.length) background(notifyAlerts(db, raised));
  return {
    entry,
    reply: entry.reply,
    speak: { text: entry.lang === "gu" ? gujaratiToDevanagari(entry.reply) : entry.reply, lang: entry.lang, audio: queueVoice(entry.reply, entry.lang, db.parent.voice) },
    alerts: raised,
    urgent,
    status: statusOf(db),
  };
}

// Quick messages the family can send without any AI: each has a ready
// translation, so Mummy always hears them in her own language.
export const PRESET_MESSAGES = [
  { en: "I'm calling you in 5 minutes, Mummy. Please sit and rest.", gu: "મમ્મી, હું પાંચ મિનિટમાં ફોન કરું છું. બેસીને આરામ કરો.", hi: "मम्मी, मैं पाँच मिनट में फोन करता हूँ। बैठकर आराम कीजिए।" },
  { en: "Please take your BP tablet now, Mummy.", gu: "મમ્મી, હમણાં BP ની ગોળી લઈ લો.", hi: "मम्मी, अभी BP की गोली ले लीजिए।" },
  { en: "I'll call you tonight, Mummy.", gu: "મમ્મી, હું આજે રાત્રે ફોન કરીશ.", hi: "मम्मी, मैं आज रात फोन करूँगा।" },
  { en: "Love you, Mummy. Take care of yourself.", gu: "મમ્મી, તમારું ધ્યાન રાખજો. ખૂબ પ્રેમ.", hi: "मम्मी, अपना ध्यान रखिए। बहुत प्यार।" },
];

// ---------- http plumbing ----------

const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8",
  ".svg": "image/svg+xml", ".png": "image/png", ".json": "application/json", ".ico": "image/x-icon", ".webmanifest": "application/manifest+json" };

// No CORS headers: only Befikr's own pages (and the plugin, which isn't a
// browser) may read her records.
function send(res, code, body, type = "application/json; charset=utf-8") {
  res.writeHead(code, { "content-type": type, "cache-control": "no-store" });
  res.end(typeof body === "string" || Buffer.isBuffer(body) ? body : JSON.stringify(body));
}

class BadRequest extends Error {
  constructor(code, message) { super(message); this.code = code; }
}

// Her voice clip as the browser recorded it. Like JSON, an audio body can't
// come from a cross-site form without the browser asking first.
async function readAudio(req) {
  const mime = String(req.headers["content-type"] || "");
  if (!mime.startsWith("audio/")) throw new BadRequest(415, "Send audio.");
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > 5_000_000) throw new BadRequest(413, "That's too long.");
    chunks.push(chunk);
  }
  return { audio: Buffer.concat(chunks), mime };
}

// JSON only: a cross-site form can't send it without the browser asking first.
async function readJson(req) {
  if (!String(req.headers["content-type"] || "").startsWith("application/json")) throw new BadRequest(415, "Send JSON.");
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > 100_000) throw new BadRequest(413, "That's too long.");
    chunks.push(chunk);
  }
  if (!size) return {};
  let body;
  try { body = JSON.parse(Buffer.concat(chunks).toString("utf8")); } catch { throw new BadRequest(400, "That isn't valid JSON."); }
  if (!body || typeof body !== "object" || Array.isArray(body)) throw new BadRequest(400, "Send a JSON object.");
  return body;
}

function serveStatic(res, urlPath) {
  const pages = { "/": "index.html", "/parent": "parent.html", "/family": "family.html", "/report": "report.html" };
  const rel = pages[urlPath] || urlPath.replace(/^\/+/, "");
  const file = path.join(PUBLIC, path.normalize(rel));
  if (!file.startsWith(PUBLIC) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) return send(res, 404, { error: "not found" });
  send(res, 200, fs.readFileSync(file), TYPES[path.extname(file)] || "application/octet-stream");
}

const routes = {
  "GET /api/state": () => publicState(),
  "GET /api/status": (_, q) => {
    if (q.get("from") === "claude-code") db.meta.claudeCodeSeenAt = Date.now();
    return statusView();
  },
  // What the parent's screen needs: her name, her language, her son's name,
  // and whether the server listens (Sarvam) or the browser does.
  "GET /api/parent/me": () => {
    const p = db.parent;
    const lang = p.language;
    const son = p.family[0];
    return { lang, name: p.nameLocal?.[lang] || p.name, family: son ? son.nameLocal?.[lang] || son.name : null, voice: sarvamEnabled() };
  },
  "GET /api/presets": () => ({ messages: PRESET_MESSAGES.map((x) => x.en) }),

  "POST /api/talk": async (body) => {
    const text = String(body.text || "").trim().slice(0, 2000);
    if (!text) return [400, { error: "Say something first." }];
    return hear(text);
  },
  // Her voice, heard by Sarvam in whichever language she speaks, then the same path as typed text.
  "POST /api/parent/audio": async ({ audio, mime }) => {
    if (!sarvamEnabled()) return [503, { error: "Listening on the server is off." }];
    const heard = await transcribe(audio, mime, { keyterms: keytermsFor(db.parent) });
    if (!heard) return [502, { error: "Couldn't hear that right now." }];
    if (!heard.text) return { heard: "" };
    const out = await hear(heard.text.slice(0, 2000), { heardBy: "sarvam", heardLanguage: heard.languageCode });
    return { ...out, heard: heard.text, heardLanguage: heard.languageCode };
  },
  "GET /api/parent/voice": async (_, q) => {
    const audio = await voiceFor(q.get("k"));
    return audio ? { raw: audio, type: "audio/mpeg" } : [404, { error: "not found" }];
  },

  "POST /api/alerts/ack": (body) => {
    const a = db.alerts.find((x) => x.id === body.id);
    if (!a) return [404, { error: "no such alert" }];
    a.acknowledged = Date.now();
    a.ackBy = body.by || "family";
    store.save();
    return { ok: true, status: statusOf(db) };
  },

  "GET /api/reports/latest": (_, q) => {
    const r = db.reports.at(-1);
    if (!r) return [404, { error: "no report yet" }];
    return q.get("format") === "md" ? reportMarkdown(db, r) : r;
  },
  "GET /api/reports/get": (_, q) => {
    const r = db.reports.find((x) => x.id === q.get("id")) || db.reports.at(-1);
    if (!r) return [404, { error: "no report yet" }];
    return q.get("format") === "md" ? reportMarkdown(db, r) : { ...r, parent: db.parent };
  },
  "POST /api/reports/generate": async () => {
    const raised = sweep(db);
    if (raised.length) background(notifyAlerts(db, raised));
    const r = await generateReport(db, Date.now());
    store.save();
    background(notifyReport(db, r));
    return r;
  },

  "POST /api/messages": async (body) => {
    const text = String(body.text || "").trim().slice(0, 500);
    if (!text) return [400, { error: "empty message" }];
    // The sender is always one of her family, never whatever name a request claims.
    const member = db.parent.family.find((f) => f.name === body.from) || db.parent.family[0];
    const m = { id: id("ms"), ts: Date.now(), from: member?.name || "Family", text, delivered: null };
    const preset = PRESET_MESSAGES.find((x) => x.en === text);
    const lang = db.parent.language;
    m.textForParent = preset?.[lang] || (await sarvamTranslate(text, lang, { gender: genderOf(member?.relation) }))
      || (await translateForParent(text, lang));
    db.messages.push(m);
    store.save();
    return m;
  },
  // The parent's screen polls this and reads new family messages aloud.
  "POST /api/parent/inbox": () => {
    const pending = db.messages.filter((x) => !x.delivered);
    const now = Date.now();
    for (const m of pending) m.delivered = now;
    if (pending.length) store.save();
    const lang = db.parent.language;
    const messages = pending.map((m) => {
      const said = m.textForParent || m.text;
      const speakLang = m.textForParent ? lang : "en";
      const from = db.parent.family.find((f) => f.name === m.from)?.nameLocal?.[speakLang] || m.from;
      const line = speakLang === "gu" ? `${from} નો સંદેશ છે: ${said}` : speakLang === "hi" ? `${from} का संदेश है: ${said}` : `A message from ${m.from}: ${said}`;
      return { ...m, line, speak: { text: speakLang === "gu" ? gujaratiToDevanagari(line) : line, lang: speakLang, audio: queueVoice(line, speakLang, db.parent.voice) } };
    });
    return { messages };
  },

  "POST /api/ask": async (body) => {
    const question = String(body.question || "").trim().slice(0, 500);
    if (!question) return [400, { error: "ask a question" }];
    return { answer: (await answerQuestion(db, question, askContext())) || localAnswer(question), by: aiEnabled() ? "claude" : "rules" };
  },

  // Where Befikr reaches the family: addresses, and which kinds go to each channel.
  "POST /api/reach": (body) => {
    const member = db.parent.family[0];
    if (!member) return [400, { error: "no family member to update" }];
    const contacts = { ...member.contacts };
    for (const ch of Object.keys(CHANNELS)) {
      if (body.contacts?.[ch] === undefined) continue;
      const raw = String(body.contacts[ch]).trim();
      const v = ch === "email" ? raw : raw.replace(/[\s()-]/g, "");
      if (v && !VALID[ch](v)) return [400, { error: `That ${CHANNELS[ch].noun} doesn't look right.`, channel: ch }];
      contacts[ch] = v;
    }
    const notify = { ...contactsOf(db).notify };
    for (const ch of Object.keys(CHANNELS)) {
      if (Array.isArray(body.notify?.[ch])) notify[ch] = body.notify[ch].filter((k) => KINDS.includes(k));
    }
    member.contacts = contacts;
    member.notify = notify;
    store.save();
    return { reach: contactsOf(db), channels: channelStatus() };
  },
  "POST /api/reach/test": async (body) => {
    const ch = String(body.channel || "");
    if (!CHANNELS[ch]) return [400, { error: "unknown channel" }];
    if (!contactsOf(db).contacts[ch]) return [400, { error: `Add a ${CHANNELS[ch].noun} first.` }];
    const note = await deliver(db, testMessage(db), { only: ch });
    store.save();
    return { sends: note.sends };
  },
  // The email exactly as it was sent, for checking without a mail client.
  "GET /api/notifications/preview": (_, q) => {
    const n = (db.notifications || []).find((x) => x.id === q.get("id"));
    return n ? { raw: n.html, type: "text/html; charset=utf-8" } : [404, { error: "not found" }];
  },

  "POST /api/demo/reset": async () => {
    if (process.env.BEFIKR_DEMO === "0") return [403, { error: "Reset is turned off." }];
    db = store.replace(await seed());
    return { ok: true };
  },
};

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, "http://localhost");
  const key = `${req.method} ${url.pathname}`;
  const handler = routes[key];
  if (!handler) return req.method === "GET" ? serveStatic(res, url.pathname) : send(res, 404, { error: "not found" });
  try {
    const body = req.method !== "POST" ? {} : key === "POST /api/parent/audio" ? await readAudio(req) : await readJson(req);
    const out = await handler(body, url.searchParams);
    if (Array.isArray(out)) return send(res, out[0], out[1]);
    if (typeof out === "string") return send(res, 200, out, "text/markdown; charset=utf-8");
    if (out?.raw !== undefined) return send(res, 200, out.raw, out.type);
    send(res, 200, out);
  } catch (err) {
    if (err instanceof BadRequest) return send(res, err.code, { error: err.message });
    console.error(err);
    send(res, 500, { error: "Something went wrong." });
  }
});

// Background care: cross-day rules every 5 minutes, and a report when one is due.
setInterval(async () => {
  const due = Date.now() >= nextReportAt();
  const raised = sweep(db);
  if (raised.length) background(notifyAlerts(db, raised));
  if (due) background(notifyReport(db, await generateReport(db, Date.now())));
  if (raised.length || due) store.save();
}, 5 * 60 * 1000).unref();

// Save before stopping, so `docker compose down` never loses the last few seconds.
for (const signal of ["SIGTERM", "SIGINT"]) {
  process.on(signal, () => {
    store.flush();
    server.close();
    process.exit(0);
  });
}

server.listen(PORT, () => {
  console.log(`Befikr is running on http://localhost:${PORT}`);
  console.log(`  Parent's voice screen:  http://localhost:${PORT}/parent`);
  console.log(`  Family dashboard:       http://localhost:${PORT}/family`);
  console.log(`  Understanding engine:   ${aiEnabled() ? "Claude (ANTHROPIC_API_KEY set)" : "offline rules (set ANTHROPIC_API_KEY to use Claude)"}`);
  console.log(`  Her voice:              ${sarvamEnabled() ? "Sarvam (SARVAM_API_KEY set): listening, speaking and translating" : "the browser's own speech (set SARVAM_API_KEY for Sarvam)"}`);
  const ready = Object.entries(channelStatus()).filter(([, c]) => c.ready).map(([, c]) => c.label);
  console.log(`  Family alerts by:       ${ready.length ? ready.join(", ") : "dashboard only (see .env.example to add email and messages)"}`);
});
