// The provider layer, with fetch mocked: no network, no keys.
import { test, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import { z } from "zod";
import { chain, generateObject, generateText, llmProblems } from "../src/llm/index.js";
import { parseJson } from "../src/llm/openai.js";
import { talk } from "../src/care.js";
import { seed } from "../src/seed.js";

const now = Date.parse("2026-11-30T10:30:00+05:30");
const realFetch = globalThis.fetch;
const VARS = /^(LLM_|ANTHROPIC_|BEFIKR_(FAST_)?MODEL$|GROQ_|OPENROUTER_|NVIDIA_|OPENAI_|SARVAM_|GEMINI_|TOGETHER_|FIREWORKS_)/;
let calls;

// Answers each request with the next reply in the list: an object for a 200, a number for that HTTP status.
function serve(...replies) {
  globalThis.fetch = async (url, init) => {
    const body = JSON.parse(init.body);
    calls.push({ url, headers: init.headers, body });
    const r = replies.length > 1 ? replies.shift() : replies[0];
    if (typeof r === "number") return new Response("{\"error\":\"nope\"}", { status: r });
    return new Response(JSON.stringify(typeof r === "function" ? r(body) : r), { status: 200, headers: { "content-type": "application/json" } });
  };
}
const content = (s) => ({ choices: [{ message: { content: typeof s === "string" ? s : JSON.stringify(s) } }] });

beforeEach(() => {
  calls = [];
  for (const k of Object.keys(process.env)) if (VARS.test(k)) delete process.env[k];
});
afterEach(() => { globalThis.fetch = realFetch; });

test("an existing .env with only ANTHROPIC_API_KEY behaves as before", () => {
  process.env.ANTHROPIC_API_KEY = "sk-test";
  process.env.BEFIKR_MODEL = "claude-opus-5-5";
  assert.deepEqual(chain("understand").map((p) => [p.name, p.model]), [["anthropic", "claude-haiku-5-5"]]);
  assert.deepEqual(chain("report").map((p) => [p.name, p.model]), [["anthropic", "claude-opus-5-5"]]);
  assert.deepEqual(chain("embed"), []);
});

test("nothing configured means no AI at all", async () => {
  serve(content("hi"));
  assert.deepEqual(chain("understand"), []);
  assert.equal(await generateText({ task: "translate", system: "s", messages: [{ role: "user", content: "x" }] }), null);
  assert.equal(calls.length, 0);
});

test("each task can use its own provider and model", () => {
  Object.assign(process.env, {
    LLM_PROVIDER: "groq", LLM_API_KEY: "gsk", LLM_MODEL: "llama-fast",
    LLM_REPORT_PROVIDER: "anthropic", ANTHROPIC_API_KEY: "sk-test",
    LLM_TRANSLATE_PROVIDER: "sarvam", SARVAM_API_KEY: "sv",
    LLM_EMBED_PROVIDER: "ollama", LLM_EMBED_MODEL: "nomic-embed-text",
  });
  const one = (t) => chain(t).map((p) => `${p.name}:${p.model}`);
  assert.deepEqual(one("understand"), ["groq:llama-fast"]);
  assert.deepEqual(one("answer"), ["groq:llama-fast"]);
  assert.deepEqual(one("report"), ["anthropic:claude-opus-5-5"]);
  assert.deepEqual(one("translate"), ["sarvam:sarvam-105b-conversations"]);
  assert.deepEqual(one("embed"), ["ollama:nomic-embed-text"]);
  assert.equal(chain("understand")[0].baseURL, "https://api.groq.com/openai/v1");
});

test("a provider that can't run is skipped and reported, not fatal", () => {
  Object.assign(process.env, { LLM_PROVIDER: "nvidia,groq:llama-fast,acme", GROQ_API_KEY: "gsk" });
  assert.deepEqual(chain("understand").map((p) => p.name), ["groq"]);
  const problems = llmProblems().join("\n");
  assert.match(problems, /nvidia skipped, no model/);
  assert.match(problems, /unknown provider "acme"/);
});

test("a key only goes to a base URL set alongside it", () => {
  Object.assign(process.env, {
    LLM_PROVIDER: "custom", LLM_BASE_URL: "https://main-host/v1", LLM_API_KEY: "MAIN-SECRET", LLM_MODEL: "m",
    LLM_REPORT_PROVIDER: "custom:r", LLM_REPORT_BASE_URL: "https://other-host/v1",
  });
  assert.deepEqual(chain("understand").map((p) => [p.baseURL, p.apiKey]), [["https://main-host/v1", "MAIN-SECRET"]]);
  assert.deepEqual(chain("report").map((p) => [p.baseURL, p.apiKey]), [["https://other-host/v1", ""]]);
  for (const k of Object.keys(process.env)) if (VARS.test(k)) delete process.env[k];
  Object.assign(process.env, { LLM_PROVIDER: "openai", LLM_MODEL: "m", OPENAI_API_KEY: "sk-real", LLM_BASE_URL: "http://leftover-proxy/v1" });
  assert.deepEqual(chain("understand"), [], "OPENAI_API_KEY is never sent to someone else's URL");
  assert.match(llmProblems().join(), /custom base URL needs its own key/);
});

test("the main provider's model applies wherever it appears in a list", () => {
  Object.assign(process.env, { LLM_PROVIDER: "ollama", LLM_MODEL: "qwen", LLM_ANSWER_PROVIDER: "openai:gpt,ollama", OPENAI_API_KEY: "sk" });
  assert.deepEqual(chain("answer").map((p) => `${p.name}:${p.model}`), ["openai:gpt", "ollama:qwen"]);
});

const Thing = z.object({ mood: z.enum(["happy", "low"]), readings: z.array(z.number()) });
const ask = () => generateObject({ task: "understand", schema: Thing, system: "s", messages: [{ role: "user", content: "x" }] });

test("structured output uses the provider's JSON schema mode and is validated", async () => {
  Object.assign(process.env, { LLM_PROVIDER: "openrouter", OPENROUTER_API_KEY: "or-key", LLM_MODEL: "some/model" });
  serve(content({ mood: "happy", readings: [140, 90] }));
  const r = await ask();
  assert.deepEqual(r, { data: { mood: "happy", readings: [140, 90] }, provider: "openrouter", model: "some/model" });
  assert.equal(calls[0].url, "https://openrouter.ai/api/v1/chat/completions");
  assert.equal(calls[0].headers.authorization, "Bearer or-key");
  assert.equal(calls[0].body.response_format.type, "json_schema");
  assert.equal(calls[0].body.response_format.json_schema.schema.additionalProperties, false);
});

test("a provider that refuses JSON schema mode is asked with a tool call instead, and that is remembered", async () => {
  Object.assign(process.env, { LLM_PROVIDER: "nvidia", NVIDIA_API_KEY: "nv", LLM_MODEL: "meta/llama-x" });
  const tool = { choices: [{ message: { tool_calls: [{ function: { name: "record", arguments: "{\"mood\":\"low\",\"readings\":[]}" } }] } }] };
  serve(400, tool);
  assert.equal((await ask()).data.mood, "low");
  assert.equal(calls[1].body.tool_choice.function.name, "record");
  calls = [];
  serve(tool);
  await ask();
  assert.equal(calls.length, 1);
  assert.ok(calls[0].body.tools, "goes straight to the mode that worked");
});

test("a reply that doesn't match the schema is sent back once with the error", async () => {
  Object.assign(process.env, { LLM_PROVIDER: "groq", GROQ_API_KEY: "g", LLM_MODEL: "m" });
  serve(content({ mood: "ecstatic", readings: [] }), content("<think>oops</think>```json\n{\"mood\":\"happy\",\"readings\":[1]}\n```"));
  assert.deepEqual((await ask()).data, { mood: "happy", readings: [1] });
  assert.match(calls[1].body.messages.at(-1).content, /didn't match the schema \(mood/);
});

test("when the first provider fails, the next in the list answers", async () => {
  Object.assign(process.env, { LLM_PROVIDER: "groq:a,ollama:b", GROQ_API_KEY: "g" });
  serve(500, 500, content("namaste"));
  const r = await generateText({ task: "translate", system: "s", messages: [{ role: "user", content: "hi" }] });
  assert.deepEqual(r, { text: "namaste", provider: "ollama", model: "b" });
  assert.equal(calls[2].url, "http://localhost:11434/v1/chat/completions");
  assert.equal(calls[2].headers.authorization, undefined);
});

test("a model that misses an emergency can't hide it: the rules still raise it", async () => {
  Object.assign(process.env, { LLM_PROVIDER: "groq", GROQ_API_KEY: "g", LLM_MODEL: "small" });
  serve(() => content({
    language: "gu", english: "She is fine.", medicines: [], bpReadings: [], sugarReadings: [], symptoms: [],
    mood: "happy", activities: [], sweets: "", skippedMeal: false, sleep: "unknown", needs: [], scamKeyword: "", reply: "સરસ!",
  }));
  const db = await seed(now);
  const out = await talk(db, "છાતીમાં દુખે છે અને BP 182 ઉપર 104 આવ્યું.", now + 60000);
  assert.equal(out.entry.by, "groq");
  assert.equal(out.entry.model, "small");
  assert.ok(out.urgent);
  assert.ok(out.entry.events.some((e) => e.type === "symptom" && e.red));
  assert.match(out.entry.reply, /108/);
  assert.ok(out.raised.some((a) => a.level === "urgent"));
});

test("a model that reports a calmer reading, or marks a red flag better, can't hide it either", async () => {
  Object.assign(process.env, { LLM_PROVIDER: "groq", GROQ_API_KEY: "g", LLM_MODEL: "small" });
  const calm = (extra) => () => content({
    language: "en", english: "All fine.", medicines: [], bpReadings: [], sugarReadings: [], symptoms: [],
    mood: "happy", activities: [], sweets: "", skippedMeal: false, sleep: "unknown", needs: [], scamKeyword: "", reply: "All fine, Mummy!", ...extra,
  });
  for (const [said, model] of [
    ["My BP is 195/118", { bpReadings: [{ systolic: 135, diastolic: 85 }] }],
    ["sugar 420 aavi", { sugarReadings: [{ value: 142, fasting: false }] }],
    ["I have chest pain", { symptoms: [{ name: "chest pain", red: true, status: "better" }] }],
  ]) {
    serve(calm(model));
    const db = await seed(now);
    const out = await talk(db, said, now + 60000);
    assert.ok(out.urgent, said);
    assert.ok(out.raised.some((a) => a.level === "urgent"), said);
    assert.notEqual(out.entry.reply, "All fine, Mummy!", said);
  }
});

test("JSON is found inside fences and thinking", () => {
  assert.deepEqual(parseJson("<think>{no}</think>\nHere: ```json\n{\"a\":1}\n```"), { a: 1 });
  assert.throws(() => parseJson("no json here"));
});
