// The family's Telegram bot, the listening side. Alerts and reports go out
// through notify.js; here the family asks about her, checks her status, marks
// alerts handled and sends her messages. A chat sees nothing about her until
// a family member links it with a one-time code from the dashboard.
import crypto from "node:crypto";
import { contactsOf, reportMessage, sendTelegram } from "./notify.js";
import { ask, openAlerts } from "./ask.js";
import { sendToParent } from "./messages.js";
import { statusOf } from "./rules.js";
import { ago, fmtDay, fmtTime, localDate } from "./util.js";

const env = process.env;
const CODE_MS = 10 * 60000;
const CODE_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const MAX_TRIES = 5;
const api = (method) => `https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/${method}`;

export const telegramReady = () => Boolean(env.TELEGRAM_BOT_TOKEN);

// The webhook path and Telegram's secret header both carry this.
export function webhookSecret() {
  return env.TELEGRAM_WEBHOOK_SECRET || crypto.createHash("sha256").update(`befikr-webhook:${env.TELEGRAM_BOT_TOKEN || ""}`).digest("hex").slice(0, 32);
}

const same = (a, b) => {
  const x = Buffer.from(String(a || "")), y = Buffer.from(String(b || ""));
  return x.length === y.length && crypto.timingSafeEqual(x, y);
};
export const checkSecret = (pathSecret, header) => telegramReady() && same(pathSecret, webhookSecret()) && same(header, webhookSecret());

// ---------- linking a chat to a family member ----------

export function createLinkCode(db, member = 0, now = Date.now()) {
  db.telegramCodes = (db.telegramCodes || []).filter((c) => c.expires > now);
  const code = Array.from(crypto.randomBytes(8), (b) => CODE_CHARS[b % CODE_CHARS.length]).join("");
  db.telegramCodes.push({ code, member, expires: now + CODE_MS });
  return { code, expiresAt: now + CODE_MS };
}

// `by` is the Telegram user who sent the code: in a group, only they can send
// her messages or mark alerts handled. A member's existing chat is never
// replaced silently, or their urgent alerts would quietly go elsewhere.
function linkChat(db, chatId, code, by, now) {
  const i = (db.telegramCodes || []).findIndex((c) => c.code === code.toUpperCase() && c.expires > now);
  if (i < 0) return null;
  const [c] = db.telegramCodes.splice(i, 1);
  const member = db.parent.family[c.member];
  if (!member) return null;
  const current = contactsOf(db, c.member).contacts.telegram;
  if (current && current !== String(chatId)) return { member, taken: true };
  for (const f of db.parent.family) if (f.contacts?.telegram === String(chatId)) delete f.contacts.telegram;
  member.contacts = { ...member.contacts, telegram: String(chatId) };
  db.telegramLinks = { ...db.telegramLinks, [chatId]: { by: String(by ?? ""), at: now } };
  return { member };
}

export function memberForChat(db, chatId) {
  const i = db.parent.family.findIndex((_, i) => contactsOf(db, i).contacts.telegram === String(chatId));
  return i < 0 ? null : db.parent.family[i];
}

// Wrong codes per chat, so nobody can guess their way in.
const tries = new Map();
function tooMany(chatId, now) {
  const t = (tries.get(chatId) || []).filter((ts) => now - ts < CODE_MS);
  tries.set(chatId, t);
  return t.length >= MAX_TRIES;
}

// ---------- commands ----------

const NOT_LINKED = "This chat isn't linked to Befikr yet. In the family dashboard, under “How Befikr reaches you”, press Link next to Telegram and send the code here.";
const STATUS = { green: "No alerts", amber: "Needs attention", red: "Urgent" };

function help(db, member) {
  const p = db.parent;
  return `Hi ${member.name}. Ask me anything about ${p.callName} in plain words, like “How was her BP this week?” or “When did the knee pain start?”.

/status: how she is today
/report: the latest report
/ack: mark urgent alerts as handled
/msg <text>: send her a message, read aloud on her screen`;
}

function statusText(db, now) {
  const p = db.parent;
  const last = db.entries.at(-1);
  const alerts = openAlerts(db, now);
  const today = localDate(now);
  const ev = db.entries.filter((e) => localDate(e.ts) === today).flatMap((e) => e.events);
  const meds = p.medicines.flatMap((m) => m.times.map((slot) => {
    const hit = ev.filter((x) => x.type === "medicine" && x.medicineId === m.id && x.slot === slot).at(-1);
    return `${m.name} (${slot}): ${hit ? hit.status : "not mentioned"}`;
  }));
  return [
    `${p.callName}: ${STATUS[statusOf(db, now)]}`,
    last ? `Last spoke ${ago(last.ts, now)} (${fmtDay(last.ts)}, ${fmtTime(last.ts)}): “${last.english || last.text}”` : "She hasn't spoken to Befikr yet.",
    alerts.length ? `Open alerts:\n${alerts.map((a) => `• ${a.level === "urgent" ? "Urgent: " : ""}${a.title}. ${a.action}`).join("\n")}` : "No open alerts.",
    `Medicines today:\n${meds.map((m) => `• ${m}`).join("\n")}`,
  ].join("\n\n");
}

function ack(db, member, now) {
  const urgent = openAlerts(db, now).filter((a) => a.level === "urgent");
  if (!urgent.length) return "No urgent alerts are open.";
  for (const a of urgent) { a.acknowledged = now; a.ackBy = `${member.name} (Telegram)`; }
  return `Marked as handled:\n${urgent.map((a) => `• ${a.title}`).join("\n")}`;
}

async function message(db, member, text) {
  const t = text.trim().slice(0, 500);
  if (!t) return "Write the message after /msg, like: /msg I'll call you tonight, Mummy.";
  const m = await sendToParent(db, t, member);
  return `Sent. ${db.parent.callName} will hear it on her screen: “${m.textForParent || m.text}”`;
}

// One incoming message to the reply text (or null for no reply).
export async function handle(db, msg, { now = Date.now(), useAi = true } = {}) {
  const chatId = msg?.chat?.id;
  const text = String(msg?.text || "").trim();
  if (!chatId || !text) return null;
  const group = msg.chat.type !== "private";
  const [, cmd, to, arg = ""] = text.match(/^\/(\w+)(?:@(\w+))?\s*([\s\S]*)$/) || [];
  if (group && !cmd) return null; // in a family group, only commands are for the bot
  if (to && botName() && to.toLowerCase() !== botName().toLowerCase()) return null; // "/status@SomeOtherBot"

  if (cmd === "start" && arg.trim()) {
    if (tooMany(chatId, now)) return "Too many wrong codes. Wait ten minutes and get a new code from the dashboard.";
    const linked = linkChat(db, chatId, arg.trim(), msg.from?.id, now);
    if (!linked) { tries.get(chatId).push(now); return "That code didn't work. Codes last ten minutes and work once; get a new one from the dashboard."; }
    if (linked.taken) return `${linked.member.name}'s Telegram is already linked to another chat. To move it here, clear Telegram under "How Befikr reaches you" on the dashboard and save, then send a new code.`;
    return `Linked. ${help(db, linked.member)}`;
  }
  const member = memberForChat(db, chatId);
  if (!member) return group ? null : NOT_LINKED;
  // In a group anyone can read; only whoever linked it can act in her family's name.
  if (group && (cmd === "msg" || cmd === "ack") && String(msg.from?.id ?? "") !== db.telegramLinks?.[chatId]?.by) {
    return `Only the person who linked this group can use /${cmd} here. Message me directly to do it.`;
  }

  switch (cmd) {
    case "start": case "help": return help(db, member);
    case "status": return statusText(db, now);
    case "report": {
      const r = db.reports.at(-1);
      return r ? reportMessage(db, r).text : "There's no report yet. The first one comes after three days of her talking to Befikr.";
    }
    case "ack": return ack(db, member, now);
    case "msg": return message(db, member, arg);
    case "ask": case undefined: {
      const question = (cmd ? arg : text).trim().slice(0, 500);
      if (!question) return help(db, member);
      const out = await ask(db, question, { who: member.name, via: "telegram", conversation: `telegram:${chatId}`, now, useAi });
      return out.answer;
    }
    default: return `I don't know /${cmd}.\n\n${help(db, member)}`;
  }
}

// ---------- receiving updates ----------

const seen = new Set();
export async function onUpdate(getDb, update, save) {
  if (!update?.message || seen.has(update.update_id)) return;
  seen.add(update.update_id);
  if (seen.size > 500) seen.delete(seen.values().next().value);
  const db = getDb();
  try {
    const reply = await handle(db, update.message);
    if (reply) await sendTelegram(update.message.chat.id, reply);
  } catch (err) {
    console.error("[befikr] Telegram:", err.message || err);
  }
  save();
}

async function call(method, body, timeout = 15000) {
  const res = await fetch(api(method), {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(timeout),
  });
  const out = await res.json().catch(() => ({}));
  if (!res.ok || !out.ok) throw Object.assign(new Error(out.description || `Telegram answered ${res.status}`), { status: res.status });
  return out.result;
}

let username = env.TELEGRAM_BOT_USERNAME || null;
export const botName = () => username;
export const _setBotName = (name) => { username = name; };

// Long polling for local runs (Telegram can't reach localhost); a webhook when
// TELEGRAM_WEBHOOK_URL gives this server's public https address.
export async function startTelegram(getDb, save) {
  if (!telegramReady()) return null;
  call("getMe", {}).then((me) => { username = me.username; }, () => {});
  const base = (env.TELEGRAM_WEBHOOK_URL || "").replace(/\/+$/, "");
  if (base) {
    await call("setWebhook", { url: `${base}/api/telegram/${webhookSecret()}`, secret_token: webhookSecret(), allowed_updates: ["message"] })
      .catch((err) => console.warn("[befikr] Telegram webhook not set:", err.message));
    return "webhook";
  }
  poll(getDb, save);
  return "polling";
}

async function poll(getDb, save) {
  let offset = 0, wait = 1000, warned = false;
  for (;;) {
    try {
      const updates = await call("getUpdates", { offset, timeout: 30, allowed_updates: ["message"] }, 40000);
      for (const u of updates) { offset = u.update_id + 1; await onUpdate(getDb, u, save); }
      wait = 1000; warned = false;
    } catch (err) {
      if (!warned) console.warn(`[befikr] Telegram polling: ${err.status === 409 ? "this bot has a webhook set; set TELEGRAM_WEBHOOK_URL or delete the webhook" : err.message}`);
      warned = true;
      await new Promise((r) => setTimeout(r, wait).unref());
      wait = Math.min(wait * 2, 60000);
    }
  }
}
