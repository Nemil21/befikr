import { test } from "node:test";
import assert from "node:assert/strict";
import { understand } from "../src/nlu.js";
import { talk } from "../src/care.js";
import { seed, profile } from "../src/seed.js";

const now = Date.parse("2026-11-30T10:30:00+05:30");
const p = profile(now);
const kinds = (r) => r.events.map((e) => e.type);

test("Gujarati: BP tablet taken and a reading", () => {
  const r = understand("સવારે BP ની ગોળી લીધી. BP 138 ઉપર 84 આવ્યું.", p, now);
  assert.equal(r.lang, "gu");
  assert.deepEqual(r.events.find((e) => e.kind === "bp"), { type: "vital", kind: "bp", systolic: 138, diastolic: 84 });
  assert.ok(r.events.some((e) => e.type === "medicine" && e.medicineId === "amlodipine" && e.status === "taken"));
});

test("a medicine named without a verb waits for the next clause", () => {
  const r = understand("રાત્રે સુગર ની ગોળી અને કોલેસ્ટ્રોલ ની ગોળી લીધી.", p, now);
  const ids = r.events.filter((e) => e.type === "medicine").map((e) => e.medicineId).sort();
  assert.deepEqual(ids, ["atorvastatin", "metformin"]);
});

test("missed dose is not read as taken", () => {
  const r = understand("આજે BP ની ગોળી લેવાનું ભૂલી ગઈ.", p, now);
  assert.equal(r.events.find((e) => e.type === "medicine").status, "missed");
});

test("Hinglish knee pain and poor sleep", () => {
  const r = understand("Kal raat neend nahi aayi, aur ghutne mein dard hai.", p, now);
  assert.ok(r.events.some((e) => e.type === "symptom" && e.name === "knee pain"));
  assert.ok(r.events.some((e) => e.type === "sleep" && e.quality === "poor"));
});

test("a symptom she says is gone is not recorded", () => {
  const r = understand("ઘૂંટણમાં હવે દુખાવો નથી.", p, now);
  assert.ok(!kinds(r).includes("symptom"));
});

test("chest heaviness with a crisis BP raises one urgent alert and a fixed safety reply", async () => {
  const db = await seed(now);
  const before = db.alerts.length;
  const { entry, raised } = await talk(db, "BP ની ગોળી લીધી, પણ છાતીમાં ભારે લાગે છે અને BP 182 ઉપર 104 આવ્યું.", now + 60000, { useAi: false });
  const urgent = raised.filter((a) => a.level === "urgent");
  assert.equal(urgent.length, 1);
  assert.match(urgent[0].title, /chest pain with BP 182\/104/);
  assert.match(entry.reply, /108/);
  assert.ok(db.alerts.length > before);
});

test("an OTP call is flagged as a possible scam", async () => {
  const db = await seed(now);
  const { raised, entry } = await talk(db, "બેંક થી ફોન આવ્યો હતો, OTP માંગતા હતા.", now + 60000, { useAi: false });
  assert.ok(raised.some((a) => a.level === "urgent" && /scam/.test(a.title)));
  assert.match(entry.reply, /OTP/);
});

test("the demo family starts amber with three things to look at", async () => {
  const db = await seed(now);
  const open = db.alerts.filter((a) => !a.acknowledged);
  assert.equal(open.length, 3);
  assert.ok(open.every((a) => a.level === "attention"));
});
