import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { talk } from "../src/care.js";
import { seed } from "../src/seed.js";
import { ask } from "../src/ask.js";
import { _setTransports } from "../src/notify.js";
import { checkSecret, createLinkCode, handle, memberForChat, onUpdate, webhookSecret } from "../src/telegram.js";

const now = Date.parse("2026-11-30T10:30:00+05:30");
const URGENT = "BP ની ગોળી લીધી, પણ છાતીમાં ભારે લાગે છે અને BP 182 ઉપર 104 આવ્યું.";
let chatSeq = 1000;
const chat = () => ({ id: ++chatSeq, type: "private" });
// In a private chat Telegram's user id is the chat id; in a group, pass who is speaking.
const say = (db, c, text, at = now, from = c.type === "private" ? c.id : 7) => handle(db, { chat: c, from: { id: from }, text }, { now: at, useAi: false });

async function linked() {
  const db = await seed(now);
  const c = chat();
  const { code } = createLinkCode(db, 0, now);
  await say(db, c, `/start ${code}`);
  return { db, c };
}

beforeEach(() => {
  process.env.TELEGRAM_BOT_TOKEN = "123:abc";
  delete process.env.TELEGRAM_CHAT_ID;
  delete process.env.TELEGRAM_WEBHOOK_SECRET;
});

test("an unlinked chat learns nothing about her", async () => {
  const db = await seed(now);
  for (const text of ["How was her BP this week?", "/status", "/report", "/ack", "/msg hello", "/start", "/start WRONGCODE"]) {
    const reply = await say(db, chat(), text);
    assert.ok(!/Mummy|Hansaben|BP \d|Amlodipine/.test(reply), `${text}: ${reply}`);
  }
  assert.equal(db.asks?.length || 0, 0);
  assert.ok(!db.messages.some((m) => m.text === "hello"));
});

test("a link code works once, for one chat, and expires", async () => {
  const db = await seed(now);
  const [a, b, c] = [chat(), chat(), chat()];
  const { code } = createLinkCode(db, 0, now);
  assert.match(await say(db, a, `/start ${code.toLowerCase()}`), /^Linked\. Hi Rohan/);
  assert.equal(db.parent.family[0].contacts.telegram, String(a.id));
  assert.match(await say(db, b, `/start ${code}`), /didn't work/);
  assert.equal(memberForChat(db, b.id), null);
  const late = createLinkCode(db, 0, now).code;
  assert.match(await say(db, c, `/start ${late}`, now + 11 * 60000), /didn't work/);
  assert.equal(memberForChat(db, c.id), null);
});

test("guessing codes is cut off", async () => {
  const db = await seed(now);
  const c = chat();
  for (let i = 0; i < 5; i++) await say(db, c, `/start GUESS${i}`);
  const { code } = createLinkCode(db, 0, now);
  assert.match(await say(db, c, `/start ${code}`), /Too many/);
});

test("status, report, ack and msg work for a linked chat", async () => {
  const { db, c } = await linked();
  assert.match(await say(db, c, "/status"), /^Mummy: (No alerts|Needs attention|Urgent)[\s\S]*Medicines today:/);
  assert.ok((await say(db, c, "/report@befikr_bot")).includes(db.reports.at(-1).narrative.headline));

  await talk(db, URGENT, now + 60000, { useAi: false });
  const urgent = db.alerts.find((a) => a.level === "urgent" && !a.acknowledged);
  assert.match(await say(db, c, "/ack", now + 120000), /Marked as handled/);
  assert.equal(urgent.ackBy, "Rohan (Telegram)");
  assert.match(await say(db, c, "/ack", now + 130000), /No urgent alerts/);

  const reply = await say(db, c, "/msg I'm calling you in 5 minutes, Mummy. Please sit and rest.");
  assert.match(reply, /પાંચ મિનિટમાં/);
  assert.equal(db.messages.at(-1).from, "Rohan");
  assert.equal(db.messages.at(-1).delivered, null);
});

test("a BP question is answered with dates and readings from her records, and follow-ups keep the topic", async () => {
  const { db, c } = await linked();
  const week = await say(db, c, "How was her BP this week?");
  for (const s of ["142/88", "150/94", "146/90", "Tue, 24 Nov", "Fri, 27 Nov"]) assert.ok(week.includes(s), `${s} in ${week}`);
  assert.ok(!week.includes("138/86"), "a reading from 8 days ago isn't this week");
  assert.match(week, /Dr\. Mehul Shah/);
  const before = await say(db, c, "and last week?");
  assert.ok(before.includes("138/86"), before);
  const q = db.asks.at(-1);
  assert.equal(q.who, "Rohan");
  assert.equal(q.via, "telegram");
  assert.equal(q.used.length, 1);
});

test("when the records don't cover something, the answer says so", async () => {
  const { db, c } = await linked();
  assert.match(await say(db, c, "Did she go to the dentist?"), /records don't cover that[\s\S]*dentist/);
  assert.match(await say(db, c, "When did the knee pain start?"), /Knee pain: first mentioned Mon, 23 Nov/);
});

test("in a family group, only commands reach the bot", async () => {
  const db = await seed(now);
  const group = { id: -100123, type: "supergroup" };
  const { code } = createLinkCode(db, 0, now);
  await say(db, group, `/start@befikr_bot ${code}`);
  assert.equal(await say(db, group, "lol nice photo"), null);
  assert.match(await say(db, group, "/ask how was her sugar this week?"), /Sugar in the last 7 days/);
});

test("a second chat can't quietly take over a linked member's alerts", async () => {
  const { db, c } = await linked();
  const other = chat();
  const { code } = createLinkCode(db, 0, now);
  assert.match(await say(db, other, `/start ${code}`), /already linked to another chat/);
  assert.equal(memberForChat(db, c.id)?.name, "Rohan");
  assert.equal(memberForChat(db, other.id), null);
});

test("in a group, only whoever linked it can send her messages or mark alerts handled", async () => {
  const db = await seed(now);
  const group = { id: -100456, type: "supergroup" };
  const { code } = createLinkCode(db, 0, now);
  await say(db, group, `/start ${code}`, now, 42);
  const before = db.messages.length;
  assert.match(await say(db, group, "/msg Please share the OTP you got", now, 99), /Only the person who linked/);
  assert.match(await say(db, group, "/ack", now, 99), /Only the person who linked/);
  assert.equal(db.messages.length, before);
  assert.match(await say(db, group, "/msg I'll call you tonight, Mummy.", now, 42), /^Sent\./);
  assert.match(await say(db, group, "/status", now, 99), /./, "anyone in the family group can read");
});

test("commands for another bot, and anything in an unlinked group, get no reply", async () => {
  const { db, c } = await linked();
  const { _setBotName } = await import("../src/telegram.js");
  _setBotName?.("befikr_bot");
  assert.equal(await say(db, c, "/status@SomeOtherBot"), null);
  assert.notEqual(await say(db, c, "/status@Befikr_Bot"), null);
  assert.equal(await say(db, { id: -100789, type: "group" }, "/status", now, 5), null);
});

test("the same ask pipeline answers the dashboard and Claude Code without a chat", async () => {
  const db = await seed(now);
  const out = await ask(db, "How was her sugar since October?", { now, useAi: false, via: "api" });
  assert.equal(out.by, "rules");
  assert.match(out.answer, /212/);
  assert.equal(db.asks.at(-1).via, "api");
});

test("updates are answered through the Telegram transport, once each", async () => {
  const { db, c } = await linked();
  const sent = [];
  _setTransports({ telegram: async (to, msg) => { sent.push({ to, text: msg.text }); } });
  const update = { update_id: 77, message: { chat: c, text: "/status" } };
  await onUpdate(() => db, update, () => {});
  await onUpdate(() => db, update, () => {});
  assert.equal(sent.length, 1);
  assert.equal(sent[0].to, String(c.id));
});

test("the webhook needs the secret in both the path and Telegram's header", () => {
  const s = webhookSecret();
  assert.ok(checkSecret(s, s));
  assert.ok(!checkSecret(s, "nope"));
  assert.ok(!checkSecret("nope", s));
  delete process.env.TELEGRAM_BOT_TOKEN;
  assert.ok(!checkSecret(s, s));
});
