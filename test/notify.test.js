import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { talk } from "../src/care.js";
import { seed } from "../src/seed.js";
import { alertMessage, reportMessage, deliver, notifyAlerts, _setTransports } from "../src/notify.js";

const now = Date.parse("2026-11-30T10:30:00+05:30");
const URGENT = "BP ની ગોળી લીધી, પણ છાતીમાં ભારે લાગે છે અને BP 182 ઉપર 104 આવ્યું.";
let sent;

beforeEach(() => {
  sent = [];
  for (const k of ["SMTP_URL", "TWILIO_ACCOUNT_SID", "TWILIO_AUTH_TOKEN", "TWILIO_WHATSAPP_FROM", "TWILIO_SMS_FROM", "TELEGRAM_BOT_TOKEN", "FAMILY_WHATSAPP"]) delete process.env[k];
  const record = (channel) => async (to, msg) => { sent.push({ channel, to, msg }); };
  _setTransports({ email: record("email"), whatsapp: record("whatsapp"), sms: record("sms"), telegram: record("telegram") });
});

test("an urgent alert email quotes her words and says what to do", async () => {
  const db = await seed(now);
  const { raised } = await talk(db, URGENT, now + 60000, { useAi: false });
  const m = alertMessage(db, raised.find((a) => a.level === "urgent"));
  assert.match(m.subject, /^⚠ Urgent: Mummy mentioned chest pain/);
  assert.ok(!/Mummy, Mummy/.test(m.subject));
  assert.ok(m.text.includes("છાતીમાં ભારે"));
  assert.match(m.text, /What to do: /);
  assert.match(m.html, /Open the dashboard/);
});

test("urgent goes to every ready channel; a channel without credentials is marked, not sent", async () => {
  process.env.SMTP_URL = "smtp://localhost:1025";
  process.env.FAMILY_WHATSAPP = "+12015550123";
  const db = await seed(now);
  const { raised } = await talk(db, URGENT, now + 60000, { useAi: false });
  const [note] = await notifyAlerts(db, raised);
  assert.deepEqual(note.sends.map((s) => [s.channel, s.status]), [["email", "sent"], ["whatsapp", "not set up"]]);
  assert.deepEqual(sent.map((s) => s.channel), ["email"]);
});

test("needs-attention alerts stay off WhatsApp by default", async () => {
  Object.assign(process.env, { SMTP_URL: "smtp://x", TWILIO_ACCOUNT_SID: "AC1", TWILIO_AUTH_TOKEN: "t", TWILIO_WHATSAPP_FROM: "+14155238886", FAMILY_WHATSAPP: "+12015550123" });
  const db = await seed(now);
  const attention = db.alerts.find((a) => a.level === "attention");
  await deliver(db, alertMessage(db, attention));
  assert.deepEqual(sent.map((s) => s.channel), ["email"]);
});

test("a failing channel is recorded with its error and doesn't stop the others", async () => {
  Object.assign(process.env, { SMTP_URL: "smtp://x", TELEGRAM_BOT_TOKEN: "123:abc" });
  _setTransports({ telegram: async () => { throw new Error("Telegram answered 401"); } });
  const db = await seed(now);
  db.parent.family[0].contacts.telegram = "123456789";
  const { raised } = await talk(db, URGENT, now + 60000, { useAi: false });
  const [note] = await notifyAlerts(db, raised);
  const byChannel = Object.fromEntries(note.sends.map((s) => [s.channel, s]));
  assert.equal(byChannel.email.status, "sent");
  assert.equal(byChannel.telegram.status, "failed");
  assert.match(byChannel.telegram.error, /401/);
});

test("the report message carries the headline, what needs attention and a link", async () => {
  const db = await seed(now);
  const m = reportMessage(db, db.reports.at(-1));
  assert.equal(m.kind, "report");
  assert.ok(m.subject.includes(db.reports.at(-1).narrative.headline));
  assert.match(m.text, /Needs your attention:/);
  assert.match(m.text, /\/report\?id=rp_/);
});
