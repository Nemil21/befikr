// Reaching the family where they already are: email, WhatsApp, SMS and
// Telegram. Every channel is optional. Docker Compose ships a local mail
// catcher (Mailpit), so email works with no keys; WhatsApp and SMS need a
// Twilio account and Telegram a bot token. Each notification is kept with
// what happened on every channel, so the dashboard can show what went where.
import nodemailer from "nodemailer";
import { id, fmtDay, fmtTime } from "./util.js";

const env = process.env;
const PUBLIC_URL = () => (env.BEFIKR_PUBLIC_URL || `http://localhost:${env.PORT || 3000}`).replace(/\/+$/, "");
const KEEP = 100;

export const KINDS = ["urgent", "attention", "report"];
export const DEFAULT_NOTIFY = {
  email: ["urgent", "attention", "report"],
  whatsapp: ["urgent", "report"],
  sms: ["urgent"],
  telegram: ["urgent", "report"],
};

const twilioReady = () => Boolean(env.TWILIO_ACCOUNT_SID && env.TWILIO_AUTH_TOKEN);
export const CHANNELS = {
  email: { noun: "email address", label: "Email", ready: () => Boolean(env.SMTP_URL), setup: "Set SMTP_URL (Docker Compose points it at the bundled Mailpit inbox)." },
  whatsapp: { noun: "WhatsApp number", label: "WhatsApp", ready: () => twilioReady() && Boolean(env.TWILIO_WHATSAPP_FROM), setup: "Set TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN and TWILIO_WHATSAPP_FROM." },
  sms: { noun: "phone number", label: "SMS", ready: () => twilioReady() && Boolean(env.TWILIO_SMS_FROM), setup: "Set TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN and TWILIO_SMS_FROM." },
  telegram: { noun: "Telegram chat ID", label: "Telegram", ready: () => Boolean(env.TELEGRAM_BOT_TOKEN), setup: "Set TELEGRAM_BOT_TOKEN." },
};

// Contacts can also come from the environment, handy for a demo.
const ENV_TO = { email: "FAMILY_EMAIL", whatsapp: "FAMILY_WHATSAPP", sms: "FAMILY_SMS", telegram: "TELEGRAM_CHAT_ID" };

export const VALID = {
  email: (v) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v),
  whatsapp: (v) => /^\+\d{8,15}$/.test(v),
  sms: (v) => /^\+\d{8,15}$/.test(v),
  telegram: (v) => /^-?\d{4,20}$/.test(v),
};

export function channelStatus() {
  return Object.fromEntries(Object.entries(CHANNELS).map(([k, c]) => [k, { label: c.label, ready: c.ready(), setup: c.setup }]));
}

export function contactsOf(db, i = 0) {
  const m = db.parent.family[i] || {};
  const contacts = {};
  for (const ch of Object.keys(CHANNELS)) contacts[ch] = m.contacts?.[ch] || (i === 0 && env[ENV_TO[ch]]) || "";
  return { contacts, notify: { ...DEFAULT_NOTIFY, ...m.notify } };
}

// ---------- transports ----------

let mailer = null;
const transports = {
  email: async (to, msg) => {
    mailer ||= nodemailer.createTransport(env.SMTP_URL);
    await mailer.sendMail({ from: env.MAIL_FROM || "Befikr <befikr@befikr.local>", to, subject: msg.subject, text: msg.text, html: msg.html });
  },
  whatsapp: (to, msg) => twilio(`whatsapp:${to}`, msg.text.slice(0, 1500), withPrefix(env.TWILIO_WHATSAPP_FROM)),
  sms: (to, msg) => twilio(to, msg.short.slice(0, 300), env.TWILIO_SMS_FROM),
  telegram: async (to, msg) => {
    const res = await fetch(`https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/sendMessage`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ chat_id: to, text: msg.text.slice(0, 4000), disable_web_page_preview: true }),
      signal: AbortSignal.timeout(15000),
    });
    if (!res.ok) throw new Error(`Telegram answered ${res.status}`);
  },
};

const withPrefix = (from = "") => (from.startsWith("whatsapp:") ? from : `whatsapp:${from}`);

async function twilio(to, body, from) {
  const sid = env.TWILIO_ACCOUNT_SID;
  const res = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${sid}/Messages.json`, {
    method: "POST",
    headers: {
      authorization: `Basic ${Buffer.from(`${sid}:${env.TWILIO_AUTH_TOKEN}`).toString("base64")}`,
      "content-type": "application/x-www-form-urlencoded",
    },
    body: new URLSearchParams({ To: to, From: from, Body: body }),
    signal: AbortSignal.timeout(15000),
  });
  if (!res.ok) throw new Error(`Twilio answered ${res.status}`);
}

// Tests swap the transports out.
export function _setTransports(next) { Object.assign(transports, next); }

// The Telegram bot's replies go out the same way as alerts.
export const sendTelegram = (chatId, text) => transports.telegram(String(chatId), { text });

// ---------- delivery ----------

// Sends one notification to every family member on every channel that wants
// this kind. `only` restricts it to one channel (the dashboard's test button).
export async function deliver(db, msg, { only } = {}) {
  const note = { id: id("nt"), ts: Date.now(), kind: msg.kind, subject: msg.subject, text: msg.text, html: msg.html,
    alertId: msg.alertId || null, reportId: msg.reportId || null, sends: [] };
  db.notifications ||= [];
  db.notifications.push(note);
  if (db.notifications.length > KEEP) db.notifications.splice(0, db.notifications.length - KEEP);

  const jobs = [];
  db.parent.family.forEach((member, i) => {
    const { contacts, notify } = contactsOf(db, i);
    for (const ch of Object.keys(CHANNELS)) {
      if (only ? ch !== only : !notify[ch]?.includes(msg.kind)) continue;
      const to = contacts[ch];
      if (!to) continue;
      const send = { channel: ch, to, who: member.name, status: "sending", ts: Date.now() };
      note.sends.push(send);
      if (!CHANNELS[ch].ready()) { send.status = "not set up"; continue; }
      jobs.push(transports[ch](to, msg).then(
        () => { send.status = "sent"; },
        (err) => { send.status = "failed"; send.error = String(err.message || err).slice(0, 200); }));
    }
  });
  await Promise.all(jobs);
  return note;
}

export function notifyAlerts(db, alerts) {
  return Promise.all(alerts.map((a) => deliver(db, alertMessage(db, a))));
}

export function notifyReport(db, report) {
  return deliver(db, reportMessage(db, report));
}

export function testMessage(db) {
  const p = db.parent;
  const text = `This is a test from Befikr. When something about ${p.callName} needs you, it will arrive here.\n\n${PUBLIC_URL()}/family`;
  return { kind: "test", subject: `Befikr test: alerts about ${p.callName} will arrive here`, text, short: text,
    html: shell(`<p style="font-size:17px">${esc(text.split("\n\n")[0])}</p>${button(`${PUBLIC_URL()}/family`, "Open the dashboard")}`) };
}

// ---------- messages ----------

const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);

export function alertMessage(db, alert) {
  const p = db.parent;
  const e = db.entries.find((x) => x.id === alert.entryId);
  const urgent = alert.level === "urgent";
  const title = alert.title.includes(p.callName) ? alert.title : `${p.callName}: ${alert.title}`;
  const head = `${urgent ? "⚠ Urgent" : "Needs attention"}: ${title}`;
  const when = `${fmtDay(alert.ts)}, ${fmtTime(alert.ts)} IST`;
  const said = e ? `She said: “${e.text}”${e.english && e.english !== e.text ? `\n(${e.english})` : ""}` : "";
  const link = `${PUBLIC_URL()}/family`;
  const text = [head, when, said, alert.detail, `What to do: ${alert.action}`, link].filter(Boolean).join("\n\n");
  const color = urgent ? "#c13519" : "#8a5300";
  const html = shell(`
    <p style="margin:0 0 6px;font-size:13px;font-weight:700;letter-spacing:.04em;text-transform:uppercase;color:${color}">${urgent ? "Urgent" : "Needs attention"} · ${esc(when)}</p>
    <h1 style="margin:0 0 14px;font-size:24px;line-height:1.25">${esc(title)}</h1>
    ${e ? `<p style="margin:0 0 4px;font-size:17px">“${esc(e.text)}”</p>${e.english && e.english !== e.text ? `<p style="margin:0 0 14px;color:#56625d">${esc(e.english)}</p>` : ""}` : ""}
    <p style="margin:0 0 14px">${esc(alert.detail)}</p>
    <p style="margin:0 0 20px;padding:14px 16px;background:#f3f1ea;border-radius:10px"><strong>What to do:</strong> ${esc(alert.action)}</p>
    ${button(link, "Open the dashboard")}`);
  return { kind: alert.level, alertId: alert.id, subject: head, text, short: `${head}. ${alert.action} ${link}`, html };
}

export function reportMessage(db, r) {
  const p = db.parent;
  const n = r.narrative;
  const d = r.data;
  const link = `${PUBLIC_URL()}/report?id=${r.id}`;
  const period = `${d.period.from} to ${d.period.to}`;
  const subject = `${p.callName}'s Befikr report, ${period}: ${n.headline}`;
  const text = [
    `Befikr report for ${p.callName}, ${period}`,
    n.headline,
    n.summary,
    n.attention.length ? `Needs your attention:\n${n.attention.map((a, i) => `${i + 1}. ${a.title}: ${a.action}`).join("\n")}` : "",
    n.talkAbout.length ? `Talk about on your next call:\n${n.talkAbout.map((t) => `• ${t}`).join("\n")}` : "",
    `Full report: ${link}`,
  ].filter(Boolean).join("\n\n");
  const list = (xs) => `<ul style="margin:0 0 18px;padding-left:20px">${xs.map((x) => `<li style="margin:6px 0">${esc(x)}</li>`).join("")}</ul>`;
  const h2 = (t) => `<h2 style="margin:24px 0 8px;font-size:18px">${esc(t)}</h2>`;
  const td = 'style="padding:6px 8px;border-bottom:1px solid #e4e1d8;text-align:left"';
  const html = shell(`
    <p style="margin:0 0 6px;font-size:13px;color:#56625d">Care report for ${esc(p.name)} (${esc(p.callName)}) · ${esc(period)}</p>
    <h1 style="margin:0 0 12px;font-size:26px;line-height:1.2">${esc(n.headline)}</h1>
    <p style="margin:0 0 8px;font-size:17px">${esc(n.summary)}</p>
    ${n.attention.length ? `${h2("Needs your attention")}<ol style="margin:0 0 18px;padding-left:20px">${n.attention.map((a) => `<li style="margin:8px 0"><strong>${esc(a.title)}.</strong> ${esc(a.why)}<br><span style="color:#56625d">What to do:</span> ${esc(a.action)}</li>`).join("")}</ol>` : ""}
    ${h2("What she's been up to")}<p style="margin:0">${esc(n.upTo)}</p>
    ${n.talkAbout.length ? `${h2("Talk about on your next call")}${list(n.talkAbout)}` : ""}
    ${h2("Medicines")}
    <table style="border-collapse:collapse;width:100%;font-size:14px">
      <tr><th ${td}>Medicine</th><th ${td}>Taken</th><th ${td}>Missed</th><th ${td}>Not mentioned</th></tr>
      ${d.medicines.map((m) => `<tr><td ${td}>${esc(m.name)}</td><td ${td}>${m.confirmedTaken} of ${m.expectedDoses}</td><td ${td}>${m.confirmedMissed}</td><td ${td}>${m.notMentioned}</td></tr>`).join("")}
    </table>
    ${n.askDoctor.length ? `${h2(`Questions for ${p.doctor?.name || "her doctor"}`)}${list(n.askDoctor)}` : ""}
    <div style="margin-top:22px">${button(link, "Read the full report")}</div>`);
  return { kind: "report", reportId: r.id, subject, text, short: `${p.callName}'s Befikr report: ${n.headline} ${link}`, html };
}

function button(href, label) {
  return `<a href="${esc(href)}" style="display:inline-block;background:#0d5c4c;color:#ffffff;text-decoration:none;font-weight:600;padding:12px 20px;border-radius:999px">${esc(label)}</a>`;
}

function shell(body) {
  return `<!doctype html><html><body style="margin:0;background:#f6f4ee;font-family:-apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif;color:#1d2622;line-height:1.5">
<div style="max-width:600px;margin:0 auto;padding:24px 16px">
<p style="margin:0 0 16px;font-weight:700;font-size:18px;color:#0d5c4c">Befikr</p>
<div style="background:#ffffff;border-radius:16px;padding:24px">${body}</div>
<p style="margin:16px 0 0;font-size:12px;color:#56625d">Befikr records what she says; it is not a medical device. In an emergency in India, call 108 or 112.</p>
</div></body></html>`;
}
