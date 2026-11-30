// Everyday sentences that used to raise false alarms or miss real ones.
import { test } from "node:test";
import assert from "node:assert/strict";
import { understand } from "../src/nlu.js";
import { talk } from "../src/care.js";
import { urgentKind } from "../src/rules.js";
import { seed, profile } from "../src/seed.js";

const now = Date.parse("2026-11-30T10:30:00+05:30");
const p = profile(now);
const kinds = (text) => understand(text, p, now).events;
const urgent = (text) => urgentKind(kinds(text));

test("small talk is not an emergency", () => {
  for (const s of [
    "આજે ઠંડી પડી ગઈ છે", "ખબર પડી ગઈ", "મંદિર જવામાં મોડી પડી ગઈ", "I fell asleep watching TV", "दूध गिर गया",
    "ghar khali lage che", "bhajan sunne gayi", "I did my breathing exercises", "courier vala no phone aavyo",
    "बैंक से फोन आया था पेंशन के बारे में", "છાતીમાં દુખાવો નથી", "I don't have any chest pain",
  ]) assert.equal(urgent(s), null, s);
});

test("tablet counts, strengths and times are not sugar or BP readings", () => {
  for (const s of [
    "સુગર ની ગોળી 30 બચી છે", "સુગર ની 500 વાળી ગોળી લીધી", "સુગરની ગોળી 9:30 વાગ્યે લીધી", "sugar ki goli 7:45 baje li",
    "sugar ni goli 60 j bachi che", "BP 150 30",
  ]) assert.ok(!kinds(s).some((e) => e.type === "vital"), s);
  assert.deepEqual(kinds("aaje 30/11 che, BP 140/90").find((e) => e.kind === "bp"), { type: "vital", kind: "bp", systolic: 140, diastolic: 90 });
  const mixed = kinds("BP ની ગોળી લીધી. ખાલી પેટ સુગર 190, જમ્યા પછી 150.");
  assert.ok(!mixed.some((e) => e.kind === "bp"));
  assert.equal(mixed.find((e) => e.kind === "sugar").value, 190);
});

test("falls, heart pain and breathlessness are caught however she says them", () => {
  for (const s of [
    "मैं बाथरूम में गिर पड़ी", "બાથરૂમમાં લપસી ગઈ", "I slipped in the bathroom", "मैं बाथरूम में फिसल गई", "mane heart ma dukhe che",
    "दिल में दर्द हो रहा है", "hath ma khali chadi gai", "dam ghut raha hai", "मुझे घुटन हो रही है", "seene mein dard nahi ja raha",
    "છાતીમાં દુખે છે ઊંઘ નથી આવતી",
  ]) assert.equal(urgent(s), "red", s);
});

test("a symptom that isn't getting better is still there", () => {
  for (const s of ["घुटने का दर्द ठीक नहीं हो रहा", "ઘૂંટણનો દુખાવો ઓછો નથી થતો", "घुटने में दर्द है आराम कर रही हूँ",
    "ઘૂંટણ એટલું દુખે છે કે દાદર નથી ચડાતા", "My knee pain is not going away"]) {
    assert.equal(kinds(s).find((e) => e.name === "knee pain")?.status, "present", s);
  }
  assert.ok(!kinds("I cannot walk because of knee pain").some((e) => e.type === "activity"));
});

test("medicine status follows what she actually said", () => {
  const meds = (s) => kinds(s).filter((e) => e.type === "medicine").map((e) => `${e.medicineId}:${e.status}`);
  assert.deepEqual(meds("I haven't taken my BP tablet yet"), []);
  assert.deepEqual(meds("BP की गोली लेनी है"), []);
  assert.deepEqual(meds("mere paas BP ki goli hai"), []);
  assert.deepEqual(meds("BP की गोली के बारे में डॉक्टर से पूछना है"), []);
  assert.deepEqual(meds("BP ni dava lidhi"), ["amlodipine:taken"]);
  assert.ok(meds("aaj Rohan ki chhutti thi dawai le li").every((m) => m.endsWith(":taken")));
  assert.deepEqual(meds("સવારની ગોળી લીધી પણ રાતની ભૂલી ગઈ").sort(),
    ["amlodipine:taken", "atorvastatin:missed", "metformin:missed", "metformin:taken"]);
});

test("the same emergency twice gets the same urgent reply", async () => {
  const db = await seed(now);
  const say = "BP ની ગોળી લીધી, પણ છાતીમાં ભારે લાગે છે અને BP 182 ઉપર 104 આવ્યું.";
  const first = await talk(db, say, now + 60000, { useAi: false });
  const again = await talk(db, say, now + 4 * 60000, { useAi: false });
  assert.ok(first.urgent && again.urgent);
  assert.match(again.entry.reply, /108/);
  assert.equal(again.raised.filter((a) => a.level === "urgent").length, 0, "no duplicate alert while the first is open");
  db.alerts.forEach((a) => { a.acknowledged = now + 5 * 60000; });
  const later = await talk(db, say, now + 6 * 3600000, { useAi: false });
  assert.equal(later.raised.filter((a) => a.level === "urgent").length, 1, "a new alert once the first was handled");
});

test("a dose forgotten and then taken the same day isn't counted as missed", async () => {
  const db = await seed(now);
  db.entries = db.entries.filter((e) => !e.events.some((x) => x.medicineId === "amlodipine"));
  db.alerts = [];
  for (const d of [1, 2]) {
    await talk(db, "આજે BP ની ગોળી લેવાનું ભૂલી ગઈ.", now - d * 86400000 - 3600000, { useAi: false });
    await talk(db, "સવારે BP ની ગોળી લીધી.", now - d * 86400000, { useAi: false });
  }
  assert.ok(!db.alerts.some((a) => a.family === "missed-amlodipine"));
});
