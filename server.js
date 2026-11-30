// Befikr server: the parent's voice screen, the family dashboard, and a small
// JSON API that the Claude Code plugin also uses. Built on node:http to keep
// dependencies to three (Claude SDK, zod, nodemailer).
import http from "node:http";
import { createHash, timingSafeEqual } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import * as store from "./src/store.js";
import { postgresEnabled, pull as pullPostgres, push as pushPostgres, onResync, end as endPostgres, status as postgresStatus } from "./src/postgres.js";
import { authEnabled, signIn, signUp, signOut, userFor, tokenFrom, cookieFor, clearCookie } from "./src/auth.js";
import { seed, VERSION } from "./src/seed.js";
import { talk } from "./src/care.js";
import { sweep, statusOf, stockDaysLeft, THRESHOLDS } from "./src/rules.js";
import { generateReport, reportMarkdown } from "./src/report.js";
import { aiEnabled } from "./src/ai.js";
import { llmSummary, llmProblems } from "./src/llm/index.js";
import { ask, openAlerts as openAlertsOf } from "./src/ask.js";
import { PRESET_MESSAGES, sendToParent } from "./src/messages.js";
import { botName, checkSecret, createLinkCode, onUpdate, startTelegram, telegramReady } from "./src/telegram.js";
import { channelStatus, contactsOf, deliver, notifyAlerts, notifyReport, testMessage, CHANNELS, KINDS, VALID } from "./src/notify.js";
import { sarvamEnabled, transcribe, keytermsFor, queueVoice, voiceFor } from "./src/sarvam.js";
import { DAY, ago, fmtDay, fmtTime, localDate, localParts, gujaratiToDevanagari } from "./src/util.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC = path.join(here, "public");
const PORT = Number(process.env.PORT || 3000);

// With DATABASE_URL (Neon Postgres), a fresh server starts from the copy there
// and every save is copied back; if it can't be reached, Befikr runs on SQLite.
let postgresNote = "off: SQLite only (set DATABASE_URL for a Neon Postgres copy)";
if (postgresEnabled) {
  try {
    const remote = await pullPostgres();
    if (remote) store.replace(remote);
    store.setMirror(pushPostgres);
    onResync(store.allRows);
    if (!remote && store.load()) pushPostgres([{ op: "reset" }, ...store.allRows()]);
    postgresNote = remote ? "on: loaded from Neon Postgres; every save is copied there" : "on: Neon Postgres was empty, copying this care log there";
  } catch (err) {
    postgresNote = `unreachable (${err.message}): running on SQLite alone`;
  }
}

const stored = store.load();
let db = stored?.version === VERSION ? stored : store.replace(await seed());

// Notifications go out in the background: the parent's reply never waits on
// an email server or a messaging API.
function background(work) {
  work.then(() => store.save(), (err) => console.error("notify:", err));
}

// ---------- views ----------

const openAlerts = (now = Date.now()) => openAlertsOf(db, now);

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

// Each medicine's doses over the last 7 days, slot by slot: what she said
// (taken or missed), nothing said, or not due yet. Never assumed taken.
const DUE_HOUR = { morning: 9, afternoon: 14, night: 21 };
function weekDoses(now = Date.now()) {
  const days = [];
  for (let i = 6; i >= 0; i--) days.push({ date: localDate(now - i * DAY), ts: now - i * DAY });
  const said = new Map();
  for (const e of db.entries.filter((e) => now - e.ts < 8 * DAY)) {
    for (const x of e.events) if (x.type === "medicine") said.set(`${x.medicineId}:${localDate(e.ts)}:${x.slot}`, x.status);
  }
  const hour = localParts(now).hour;
  return {
    days: days.map((d) => d.ts),
    medicines: db.parent.medicines.map((m) => ({
      id: m.id,
      days: days.map((d, i) => m.times.map((slot) => said.get(`${m.id}:${d.date}:${slot}`)
        || (i === 6 && hour < DUE_HOUR[slot] ? "due" : "none"))),
    })),
  };
}

function publicState() {
  const now = Date.now();
  const last = db.entries.at(-1);
  return {
    now,
    aiEnabled: aiEnabled(),
    ai: llmSummary(),
    parent: db.parent,
    status: statusOf(db, now),
    lastSpokeAt: last?.ts || null,
    lastSpokeAgo: last ? ago(last.ts, now) : null,
    alerts: openAlerts(now),
    today: todaySnapshot(now),
    bp: series("bp", 14),
    sugar: series("sugar"),
    stock: db.parent.medicines.map((m) => ({ name: m.name, purpose: m.purpose, daysLeft: stockDaysLeft(m, now),
      left: m.stock ? Math.max(0, m.stock.count - Math.floor(Math.max(0, now - m.stock.asOf) / DAY) * m.times.length) : null })),
    doses: weekDoses(now),
    entries: db.entries.slice(-40).reverse(),
    reports: db.reports.map((r) => ({ id: r.id, ts: r.ts, from: r.from, to: r.to, status: r.status, headline: r.narrative.headline,
      attention: r.narrative.attention.map((a) => a.title) })).reverse(),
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

// A family message as her screen shows and reads it: in her language when it
// was translated, with who sent it. Only the newest few get a server voice.
function forParent(m, voice = true) {
  const lang = db.parent.language;
  const said = m.textForParent || m.text;
  const speakLang = m.textForParent ? lang : "en";
  const i = db.parent.family.findIndex((f) => f.name === m.from);
  const fromLocal = db.parent.family[i]?.nameLocal?.[lang] || m.from;
  const from = db.parent.family[i]?.nameLocal?.[speakLang] || m.from;
  const line = speakLang === "gu" ? `${from} નો સંદેશ છે: ${said}` : speakLang === "hi" ? `${from} का संदेश है: ${said}` : `A message from ${m.from}: ${said}`;
  return {
    ...m, said, fromLocal, member: i, line,
    speak: { text: speakLang === "gu" ? gujaratiToDevanagari(line) : line, lang: speakLang, audio: voice ? queueVoice(line, speakLang, db.parent.voice) : null },
  };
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
  const pages = { "/": "index.html", "/parent": "parent.html", "/family": "family.html", "/report": "report.html", "/ask": "ask.html", "/messages": "messages.html", "/medicines": "medicines.html", "/login": "login.html", "/docs": "docs.html" };
  const rel = pages[urlPath] || urlPath.replace(/^\/+/, "");
  const file = path.join(PUBLIC, path.normalize(rel));
  if (!file.startsWith(PUBLIC) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) return send(res, 404, { error: "not found" });
  send(res, 200, fs.readFileSync(file), TYPES[path.extname(file)] || "application/octet-stream");
}

const routes = {
  "GET /api/state": () => publicState(),
  "GET /api/storage": () => ({ sqlite: true, postgres: postgresEnabled ? { ...postgresStatus } : false, auth: authEnabled }),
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
    const call = son?.phone || son?.contacts?.sms || son?.contacts?.whatsapp || null;
    const meds = Object.fromEntries(p.medicines.map((m) => [m.id, m.purpose]));
    return { lang, name: p.nameLocal?.[lang] || p.name, family: son ? son.nameLocal?.[lang] || son.name : null, call, meds, voice: sarvamEnabled() };
  },
  "GET /api/presets": () => ({ messages: PRESET_MESSAGES.map((x) => x.en) }),

  "POST /api/talk": async (body) => {
    const text = String(body.text || "").trim().slice(0, 2000);
    if (!text) return [400, { error: "Say something first." }];
    // Dictated on her phone with Wispr Flow, which typed it into her box.
    return hear(text, body.heardBy === "wispr-flow" ? { heardBy: "wispr-flow" } : {});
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

  // The report page's "Send to family": the same email and messages a new report gets.
  "POST /api/reports/send": async (body) => {
    const r = db.reports.find((x) => x.id === body.id) || db.reports.at(-1);
    if (!r) return [404, { error: "no report yet" }];
    const note = await notifyReport(db, r);
    store.save();
    return { sends: note?.sends || [] };
  },

  "POST /api/messages": async (body) => {
    const text = String(body.text || "").trim().slice(0, 500);
    if (!text) return [400, { error: "empty message" }];
    // The sender is always one of her family, never whatever name a request claims.
    const member = db.parent.family.find((f) => f.name === body.from) || db.parent.family[0];
    const m = await sendToParent(db, text, member);
    store.save();
    return m;
  },
  // The parent's screen polls this and reads new family messages aloud.
  "POST /api/parent/inbox": () => {
    const pending = db.messages.filter((x) => !x.delivered);
    const now = Date.now();
    for (const m of pending) m.delivered = now;
    if (pending.length) store.save();
    return { messages: pending.map((m) => forParent(m)) };
  },
  // Her Messages tab: the latest family messages, newest first.
  "GET /api/parent/messages": () => ({
    messages: db.messages.slice(-20).reverse().map((m, i) => forParent(m, i < 5)),
  }),

  "POST /api/ask": async (body) => {
    const question = String(body.question || "").trim().slice(0, 500);
    if (!question) return [400, { error: "ask a question" }];
    // `conversation` lets a caller ask follow-ups ("and last week?").
    const conversation = body.conversation ? `api:${String(body.conversation).slice(0, 64)}` : null;
    const { answer, by, used } = await ask(db, question, { via: String(body.via || "api").slice(0, 20), conversation });
    store.save();
    return { answer, by, used };
  },

  // A one-time code that links a Telegram chat to the family member.
  "POST /api/telegram/link": () => {
    if (!telegramReady()) return [400, { error: "Set TELEGRAM_BOT_TOKEN first." }];
    const { code, expiresAt } = createLinkCode(db, 0);
    store.save();
    const bot = botName();
    return { code, expiresAt, bot, link: bot ? `https://t.me/${bot}?start=${code}` : null };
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

// Telegram's webhook: the secret is in the path and in Telegram's header.
async function telegramWebhook(req, res, secret) {
  if (!checkSecret(secret, req.headers["x-telegram-bot-api-secret-token"])) return send(res, 404, { error: "not found" });
  const update = await readJson(req);
  send(res, 200, {});
  onUpdate(() => db, update, store.save);
}

// With BEFIKR_PASSWORD set, everything for the family (the dashboard, reports,
// settings, messages to her, the Claude Code plugin's calls) needs it, through
// the browser's own password prompt. Her screen and what it calls stay open,
// since she can't type a password; the Telegram webhook has its own secret.
const PASSWORD = process.env.BEFIKR_PASSWORD || "";
const OPEN = /^(GET \/parent$|GET \/(styles\.css|theme\.css|motion\.css|motion\.js|common\.js|favicon\.svg|manifest\.webmanifest|assets\/[\w.-]+)$|(GET|POST) \/api\/parent\/|POST \/api\/talk$|POST \/api\/telegram\/(?!link$))/;
const digest = (s) => createHash("sha256").update(s).digest();
function passwordGiven(req) {
  if (!PASSWORD) return false;
  const [scheme, value = ""] = String(req.headers.authorization || "").split(" ");
  const given = scheme === "Bearer" ? value : scheme === "Basic" ? Buffer.from(value, "base64").toString().split(":").slice(1).join(":") : "";
  return timingSafeEqual(digest(given), digest(PASSWORD));
}

// With Neon Auth on (NEON_AUTH_BASE_URL), the family logs in on /login. The
// home page, the login page and plain styles, scripts and images stay open;
// BEFIKR_PASSWORD still works alongside it for the Claude Code plugin.
const AUTH_OPEN = /^(GET \/(login|docs)?$|GET \/[\w.-]+\.(css|js|svg|webmanifest)$|GET \/assets\/[\w.-]+$|(GET|POST) \/api\/auth\/)/;
// "Try the demo" on /login: the seeded demo family, without an account.
const DEMO_COOKIE = "befikr_demo=1";
const inDemo = (req) => String(req.headers.cookie || "").split(/;\s*/).includes(DEMO_COOKIE);
async function familyAllowed(req, key) {
  if (OPEN.test(key)) return true;
  if (authEnabled && inDemo(req)) return true;
  if (!PASSWORD && !authEnabled) return true;
  if (passwordGiven(req)) return true;
  if (!authEnabled) return false;
  if (AUTH_OPEN.test(key)) return true;
  return Boolean(await userFor(tokenFrom(req)));
}

const secureCookies = (req) => /^https:/.test(process.env.BEFIKR_PUBLIC_URL || "") || req.headers["x-forwarded-proto"] === "https";

// Sign-in, sign-up and sign-out set or clear the session cookie, so they
// answer here rather than through the JSON routes.
async function authRoute(req, res, key) {
  if (key === "GET /api/auth/me") {
    const user = authEnabled ? await userFor(tokenFrom(req)) : null;
    return send(res, 200, { enabled: authEnabled, user: user || (authEnabled && inDemo(req) ? { name: "Demo", demo: true } : null) });
  }
  if (key === "GET /demo") {
    res.writeHead(302, { "set-cookie": `${DEMO_COOKIE}; Path=/; SameSite=Lax; Max-Age=${7 * 86400}`, location: "/family", "cache-control": "no-store" });
    return res.end();
  }
  if (key === "GET /logout" || key === "POST /api/auth/sign-out") {
    await signOut(tokenFrom(req));
    res.writeHead(key === "GET /logout" ? 302 : 200, { "set-cookie": [clearCookie(), "befikr_demo=; Path=/; SameSite=Lax; Max-Age=0"], location: "/", "content-type": "application/json", "cache-control": "no-store" });
    return res.end("{}");
  }
  if (!authEnabled) return send(res, 404, { error: "Sign-in isn't set up on this server (NEON_AUTH_BASE_URL)." });
  const body = await readJson(req);
  const email = String(body.email || "").trim().toLowerCase();
  const password = String(body.password || "");
  if (!email || !password) return send(res, 400, { error: "Enter your email and password." });
  const out = key === "POST /api/auth/sign-up" ? await signUp({ name: String(body.name || "").trim(), email, password }) : await signIn({ email, password });
  if (out.error) return send(res, out.status, { error: out.error });
  res.writeHead(200, { "set-cookie": cookieFor(out.session, { keep: body.keep !== false, secure: secureCookies(req) }), "content-type": "application/json; charset=utf-8", "cache-control": "no-store" });
  res.end(JSON.stringify({ user: out.user }));
}
const AUTH_ROUTES = new Set(["GET /demo", "GET /api/auth/me", "GET /logout", "POST /api/auth/sign-out", "POST /api/auth/sign-in", "POST /api/auth/sign-up"]);
const FAMILY_PAGES = new Set(["/family", "/report", "/ask", "/messages", "/medicines"]);

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, "http://localhost");
  const key = `${req.method} ${url.pathname}`;
  if (AUTH_ROUTES.has(key)) return authRoute(req, res, key).catch((err) => send(res, err instanceof BadRequest ? err.code : 502, { error: err instanceof BadRequest ? err.message : "Sign-in is unavailable right now." }));
  if (!(await familyAllowed(req, key))) {
    if (authEnabled && req.method === "GET" && FAMILY_PAGES.has(url.pathname)) {
      res.writeHead(302, { location: `/login?next=${encodeURIComponent(url.pathname)}`, "cache-control": "no-store" });
      return res.end();
    }
    if (authEnabled) return send(res, 401, { error: "Log in to see this.", login: "/login" });
    res.writeHead(401, { "www-authenticate": 'Basic realm="Befikr family", charset="UTF-8"', "content-type": "text/plain; charset=utf-8" });
    return res.end("The family password is needed (BEFIKR_PASSWORD).");
  }
  const handler = routes[key];
  const hook = !handler && req.method === "POST" && url.pathname.match(/^\/api\/telegram\/([\w-]{1,256})$/);
  if (hook) return telegramWebhook(req, res, hook[1]).catch((err) => send(res, err instanceof BadRequest ? err.code : 500, { error: err.message }));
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
  process.on(signal, async () => {
    store.close();
    server.close();
    await Promise.race([endPostgres(), new Promise((r) => setTimeout(r, 3000))]).catch(() => {});
    process.exit(0);
  });
}

server.listen(PORT, () => {
  console.log(`Befikr is running on http://localhost:${PORT}`);
  console.log(`  Parent's voice screen:  http://localhost:${PORT}/parent`);
  console.log(`  Family dashboard:       http://localhost:${PORT}/family`);
  const ai = llmSummary();
  const via = (list) => (list.length ? `${list.join(", then ")}, then offline rules` : "offline rules");
  console.log(`  Understanding her:      ${ai.understand.length ? via(ai.understand) : "offline rules (set ANTHROPIC_API_KEY or LLM_PROVIDER, see .env.example)"}`);
  console.log(`  Reports and answers:    ${via(ai.report)} / ${via(ai.answer)}`);
  for (const problem of llmProblems()) console.log(`  ! AI setting ignored:   ${problem}`);
  console.log(`  Care log:               SQLite; Neon Postgres copy ${postgresNote}`);
  console.log(`  Family sign-in:         ${authEnabled ? "Neon Auth (email and password on /login)" : "off (set NEON_AUTH_BASE_URL for Neon Auth)"}`);
  console.log(`  Family password:        ${PASSWORD ? "on (BEFIKR_PASSWORD)" : "off: keep this server on a private network, or set BEFIKR_PASSWORD"}`);
  if (process.env.TELEGRAM_WEBHOOK_URL && !PASSWORD) console.warn("  ! TELEGRAM_WEBHOOK_URL makes this server public: set BEFIKR_PASSWORD so only the family can open the dashboard.");
  console.log(`  Her voice:              ${sarvamEnabled() ? "Sarvam (SARVAM_API_KEY set): listening, speaking and translating" : "the browser's own speech (set SARVAM_API_KEY for Sarvam)"}`);
  const ready = Object.entries(channelStatus()).filter(([, c]) => c.ready).map(([, c]) => c.label);
  console.log(`  Family alerts by:       ${ready.length ? ready.join(", ") : "dashboard only (see .env.example to add email and messages)"}`);
  startTelegram(() => db, store.save).then((mode) => {
    if (mode) console.log(`  Telegram bot:           ${mode === "webhook" ? "answering through its webhook" : "listening for questions (polling)"}`);
  });
});
