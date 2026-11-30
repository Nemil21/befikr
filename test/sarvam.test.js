// Sarvam is optional: with a key, her voice is heard and answered by the
// server; without one, or when Sarvam fails, everything falls back quietly.
import { test, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { fileURLToPath } from "node:url";
import { transcribe, speak, translate, keytermsFor, genderOf, queueVoice, LIMITS, _resetVoices } from "../src/sarvam.js";
import { profile } from "../src/seed.js";

const realFetch = globalThis.fetch;
const realWarn = console.warn;
let calls;
let warnings;

// Answers each call with the next status in `statuses` (the last one repeats).
function mockFetch(statuses, body = {}) {
  globalThis.fetch = async (url, init) => {
    calls.push({ url: String(url), init });
    const status = statuses[Math.min(calls.length - 1, statuses.length - 1)];
    return new Response(JSON.stringify(status === 200 ? body : { error: { message: "no", code: "x" } }), { status });
  };
}

beforeEach(() => {
  calls = [];
  warnings = [];
  console.warn = (...a) => warnings.push(a.join(" "));
  process.env.SARVAM_API_KEY = "test-key";
  _resetVoices();
});
afterEach(() => {
  globalThis.fetch = realFetch;
  console.warn = realWarn;
  delete process.env.SARVAM_API_KEY;
});

test("without a key nothing is sent and every call returns null", async () => {
  delete process.env.SARVAM_API_KEY;
  mockFetch([200]);
  assert.equal(await transcribe(Buffer.from("x"), "audio/webm"), null);
  assert.equal(await speak("નમસ્તે", "gu"), null);
  assert.equal(await translate("Hello", "gu"), null);
  assert.equal(queueVoice("નમસ્તે", "gu"), null);
  assert.equal(calls.length, 0);
});

test("her clip goes as multipart with auto language detection and her own words as keyterms", async () => {
  mockFetch([200], { transcript: " સવારે BP ની ગોળી લીધી ", language_code: "gu-IN" });
  const keyterms = keytermsFor(profile());
  const heard = await transcribe(Buffer.from("opus-bytes"), "audio/webm;codecs=opus", { keyterms });
  assert.deepEqual(heard, { text: "સવારે BP ની ગોળી લીધી", lang: "gu", languageCode: "gu-IN" });
  const { url, init } = calls[0];
  assert.match(url, /\/speech-to-text$/);
  assert.equal(init.headers["api-subscription-key"], "test-key");
  assert.equal(init.body.get("model"), "saaras:v4");
  assert.equal(init.body.get("language_code"), "unknown");
  assert.deepEqual(JSON.parse(init.body.get("keyterms")), keyterms);
  assert.equal(init.body.get("file").type, "audio/webm");
});

test("keyterms are her medicines, people and doctor, within Sarvam's limits", () => {
  const k = keytermsFor(profile());
  for (const w of ["BP", "Metformin", "Jayaben", "Dr. Mehul Shah", "રોહન"]) assert.ok(k.some((x) => x.toLowerCase() === w.toLowerCase()), w);
  assert.ok(k.length <= LIMITS.keyterms && k.every((x) => x.length <= LIMITS.keytermChars));
  assert.equal(new Set(k.map((x) => x.toLowerCase())).size, k.length);
});

test("a strange answer from Sarvam's voice is a fallback, not a crash", async () => {
  mockFetch([200], { audios: "AAAA" });
  assert.equal(await speak("સરસ.", "gu"), null);
});

test("her reply is spoken slowly by a Gujarati voice", async () => {
  mockFetch([200], { audios: [Buffer.from("mp3-bytes").toString("base64")] });
  const audio = await speak("સરસ, ગોળી લીધી.", "gu");
  assert.equal(audio.toString(), "mp3-bytes");
  const sent = JSON.parse(calls[0].init.body);
  assert.equal(sent.language_code, "gu-IN");
  assert.equal(sent.model, "bulbul:v4-flash");
  assert.equal(sent.speaker, "pooja_gu_conversational");
  assert.ok(sent.pace < 1 && sent.loudness > 1);
  assert.equal(await speak("x".repeat(LIMITS.speakChars + 1), "gu"), null, "too long for one request");
});

test("out of credits (402) and a refused key (403) fall back at once, and say so once", async () => {
  for (const status of [402, 403]) {
    calls = [];
    mockFetch([status]);
    assert.equal(await speak("નમસ્તે", "gu"), null);
    assert.equal(await speak("નમસ્તે", "gu"), null);
    assert.equal(calls.length, 2, "no retry");
  }
  assert.equal(warnings.filter((w) => /out of credits/.test(w)).length, 1);
  assert.equal(warnings.filter((w) => /key was refused/.test(w)).length, 1);
});

test("a rate limit (429) is retried once, then falls back", async () => {
  mockFetch([429, 200], { translated_text: "મમ્મી, હું સાંજે ફોન કરીશ." });
  assert.equal(await translate("I'll call you this evening", "gu", { gender: "Male" }), "મમ્મી, હું સાંજે ફોન કરીશ.");
  assert.equal(calls.length, 2);
  const sent = JSON.parse(calls[1].init.body);
  assert.deepEqual([sent.model, sent.mode, sent.speaker_gender, sent.source_language_code], ["mayura:v1", "modern-colloquial", "Male", "auto"]);
  calls = [];
  mockFetch([429]);
  assert.equal(await translate("Hello", "hi"), null);
  assert.equal(calls.length, 2);
  assert.ok(warnings.some((w) => /rate limited/.test(w)));
});

test("English needs no translation, and the sender's gender comes from the relation", async () => {
  mockFetch([200], { translated_text: "x" });
  assert.equal(await translate("Hello", "en"), null);
  assert.equal(calls.length, 0);
  assert.deepEqual(["son", "daughter-in-law", "neighbour"].map((r) => genderOf(r)), ["Male", "Female", undefined]);
});

// ---------- the real server, with a stand-in for Sarvam on localhost ----------

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const freePort = () => new Promise((r) => { const s = http.createServer().listen(0, () => { const p = s.address().port; s.close(() => r(p)); }); });

async function fakeSarvam() {
  const seen = [];
  const server = http.createServer(async (req, res) => {
    const chunks = [];
    for await (const c of req) chunks.push(c);
    const body = Buffer.concat(chunks).toString("latin1");
    seen.push({ path: req.url, key: req.headers["api-subscription-key"], body });
    const out = req.url === "/speech-to-text" ? { transcript: "સવારે BP ની ગોળી લીધી. BP 138 ઉપર 84 આવ્યું.", language_code: "gu-IN" }
      : req.url === "/text-to-speech" ? { audios: [Buffer.from("ID3-fake-mp3").toString("base64")] }
      : { translated_text: "મમ્મી, હું સાંજે ફોન કરીશ." };
    res.writeHead(200, { "content-type": "application/json" });
    res.end(JSON.stringify(out));
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  return { server, seen, url: `http://127.0.0.1:${server.address().port}` };
}

async function befikr(env) {
  const port = await freePort();
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "befikr-sarvam-"));
  const child = spawn(process.execPath, ["server.js"], {
    cwd: root,
    env: { ...process.env, ...env, PORT: String(port), BEFIKR_DATA_DIR: dir, ANTHROPIC_API_KEY: "", ANTHROPIC_AUTH_TOKEN: "", SMTP_URL: "" },
    stdio: ["ignore", "pipe", "inherit"],
  });
  await new Promise((resolve, reject) => {
    child.stdout.on("data", (d) => { if (String(d).includes("running")) resolve(); });
    child.on("exit", (code) => reject(new Error(`server exited ${code}`)));
  });
  const base = `http://127.0.0.1:${port}`;
  const stop = async () => {
    child.kill();
    await once(child, "exit");
    fs.rmSync(dir, { recursive: true, force: true });
  };
  return { base, stop };
}

test("with a key: her clip is heard, understood like typed text, and answered in a Sarvam voice", { timeout: 20000 }, async (t) => {
  globalThis.fetch = realFetch;
  const sarvam = await fakeSarvam();
  const app = await befikr({ SARVAM_API_KEY: "test-key", SARVAM_BASE_URL: sarvam.url });
  t.after(async () => { await app.stop(); sarvam.server.close(); });

  assert.equal((await (await fetch(`${app.base}/api/parent/me`)).json()).voice, true);
  const res = await fetch(`${app.base}/api/parent/audio`, { method: "POST", headers: { "content-type": "audio/webm;codecs=opus" }, body: Buffer.from("opus-bytes") });
  assert.equal(res.status, 200);
  const out = await res.json();
  assert.equal(out.heard, "સવારે BP ની ગોળી લીધી. BP 138 ઉપર 84 આવ્યું.");
  assert.equal(out.heardLanguage, "gu-IN");
  assert.deepEqual(out.entry.events.find((e) => e.kind === "bp"), { type: "vital", kind: "bp", systolic: 138, diastolic: 84 });
  assert.ok(out.reply && out.speak.audio.startsWith("/api/parent/voice?k="));
  const stt = sarvam.seen.find((s) => s.path === "/speech-to-text");
  assert.equal(stt.key, "test-key");
  assert.match(stt.body, /opus-bytes/);
  assert.match(stt.body, /name="keyterms"/);

  const voice = await fetch(`${app.base}${out.speak.audio}`);
  assert.equal(voice.headers.get("content-type"), "audio/mpeg");
  assert.equal(Buffer.from(await voice.arrayBuffer()).toString(), "ID3-fake-mp3");
  assert.equal((await fetch(`${app.base}/api/parent/voice?k=made-up`)).status, 404);

  const m = await (await fetch(`${app.base}/api/messages`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ text: "I'll call you this evening" }) })).json();
  assert.equal(m.textForParent, "મમ્મી, હું સાંજે ફોન કરીશ.");
  assert.match(sarvam.seen.find((s) => s.path === "/translate").body, /"speaker_gender":"Male"/);
  assert.equal((await fetch(`${app.base}/api/parent/audio`, { method: "POST", headers: { "content-type": "text/plain" }, body: "x" })).status, 415);
});

test("without a key: the browser listens and speaks, exactly as before", { timeout: 20000 }, async (t) => {
  globalThis.fetch = realFetch;
  const app = await befikr({ SARVAM_API_KEY: "" });
  t.after(async () => { await app.stop(); });
  assert.equal((await (await fetch(`${app.base}/api/parent/me`)).json()).voice, false);
  assert.equal((await fetch(`${app.base}/api/parent/audio`, { method: "POST", headers: { "content-type": "audio/webm" }, body: Buffer.from("x") })).status, 503);
  const out = await (await fetch(`${app.base}/api/talk`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ text: "BP ni dava lidhi" }) })).json();
  assert.equal(out.speak.audio, null);
  assert.ok(out.reply);
});
