// Which model does which job. Each task can use its own provider, with
// fallbacks: "LLM_UNDERSTAND_PROVIDER=groq,anthropic" tries Groq, then Claude,
// then the offline engine. Most providers speak the OpenAI chat-completions API,
// so one adapter covers them; Anthropic keeps its own. Every call returns null
// when nothing is configured or everything failed, and the caller falls back.
import { anthropic } from "./anthropic.js";
import { openaiCompatible } from "./openai.js";

export const TASKS = ["understand", "report", "answer", "translate", "embed"];
// Understanding and translation answer her within a second or two; reports and
// questions can take longer and use the stronger model.
const TIER = { understand: "fast", translate: "fast", report: "strong", answer: "strong", embed: "embed" };

// `json` is the best structured-output mode to try first; openai.js steps down
// (tool call, then JSON mode, then the schema in the prompt) when a provider refuses it.
export const PRESETS = {
  anthropic: { adapter: anthropic, key: ["ANTHROPIC_API_KEY", "ANTHROPIC_AUTH_TOKEN"], models: { fast: "claude-haiku-5-5", strong: "claude-opus-5-5" } },
  openai: { baseURL: "https://api.openai.com/v1", key: ["OPENAI_API_KEY"], json: "json_schema", maxTokensParam: "max_completion_tokens", models: { embed: "text-embedding-3-small" } },
  openrouter: { baseURL: "https://openrouter.ai/api/v1", key: ["OPENROUTER_API_KEY"], json: "json_schema", headers: { "X-Title": "Befikr" } },
  groq: { baseURL: "https://api.groq.com/openai/v1", key: ["GROQ_API_KEY"], json: "json_schema" },
  nvidia: { baseURL: "https://integrate.api.nvidia.com/v1", key: ["NVIDIA_API_KEY"], json: "json_schema" },
  together: { baseURL: "https://api.together.xyz/v1", key: ["TOGETHER_API_KEY"], json: "json_schema" },
  fireworks: { baseURL: "https://api.fireworks.ai/inference/v1", key: ["FIREWORKS_API_KEY"], json: "json_schema" },
  gemini: { baseURL: "https://generativelanguage.googleapis.com/v1beta/openai", key: ["GEMINI_API_KEY"], json: "json_schema" },
  sarvam: { baseURL: "https://api.sarvam.ai/v1", key: ["SARVAM_API_KEY"], json: "json", models: { fast: "sarvam-105b-conversations", strong: "sarvam-105b" } },
  ollama: { baseURL: "http://localhost:11434/v1", noKey: true, json: "json_schema" },
  custom: { noKey: true, json: "json" },
};

const env = (name) => process.env[name]?.trim() || "";
const LEGACY_MODEL = { fast: "BEFIKR_FAST_MODEL", strong: "BEFIKR_MODEL" };

// The providers to try for a task, in order, each with what it needs to run.
// Config is read on every call, so tests and a changed .env need no restart.
function specOf(task) {
  const own = env(`LLM_${task.toUpperCase()}_PROVIDER`);
  if (own) return { spec: own, own: true };
  if (task === "embed") return { spec: "" };
  if (env("LLM_PROVIDER")) return { spec: env("LLM_PROVIDER") };
  return { spec: env("ANTHROPIC_API_KEY") || env("ANTHROPIC_AUTH_TOKEN") ? "anthropic" : "" };
}
const entries = (spec) => spec.split(",").map((s) => s.trim()).filter(Boolean);

export function chain(task) {
  const { spec, own } = specOf(task);
  return entries(spec).map((entry, i) => resolve(task, entry, i === 0, own)).filter((p) => p.ready);
}

// LLM_<TASK>_* settings belong to the first provider of that task's own list;
// LLM_API_KEY, LLM_BASE_URL and LLM_MODEL belong to the main provider (the first
// in LLM_PROVIDER) wherever it appears. A key only ever goes with a base URL from
// the same place: a provider's usual key (GROQ_API_KEY…) only to its own preset
// URL, so a leftover LLM_BASE_URL can't send it somewhere else.
function resolve(task, entry, first, own) {
  const [name, ...rest] = entry.split(":"); // "groq:llama-3.3-70b-versatile", "ollama:qwen3:8b"
  const preset = PRESETS[name];
  if (!preset) return { name, ready: false, why: `unknown provider "${name}" (one of ${Object.keys(PRESETS).join(", ")})` };
  const T = task.toUpperCase();
  const tier = TIER[task];
  const main = name === entries(env("LLM_PROVIDER"))[0]?.split(":")[0];
  const mine = (suffix) => (first && own ? env(`LLM_${T}_${suffix}`) : "");
  const shared = (suffix) => (main ? env(`LLM_${suffix}`) : "");
  const model = rest.join(":") || (first ? env(`LLM_${T}_MODEL`) : "")
    || (task !== "embed" ? shared("MODEL") : "")
    || (name === "anthropic" && LEGACY_MODEL[tier] ? env(LEGACY_MODEL[tier]) : "")
    || preset.models?.[tier] || "";
  let baseURL = preset.baseURL || "";
  let explicitKey = mine("API_KEY") || shared("API_KEY");
  let usualKey = preset.key?.map(env).find(Boolean) || "";
  if (mine("BASE_URL")) [baseURL, explicitKey, usualKey] = [mine("BASE_URL"), mine("API_KEY"), ""];
  else if (shared("BASE_URL")) [baseURL, explicitKey, usualKey] = [shared("BASE_URL"), shared("API_KEY"), ""];
  const apiKey = explicitKey || usualKey;
  const ownURL = baseURL !== (preset.baseURL || "");
  const json = env(`LLM_${T}_JSON_MODE`) || env("LLM_JSON_MODE") || preset.json;
  const why = !model ? `no model (set LLM_${T}_MODEL${task === "embed" ? "" : " or LLM_MODEL"})`
    : !apiKey && !preset.noKey ? (ownURL ? "a custom base URL needs its own key (LLM_API_KEY or LLM_<TASK>_API_KEY)" : `no API key (${preset.key?.[0] || "LLM_API_KEY"})`)
    : !baseURL && !preset.adapter ? "no base URL (LLM_BASE_URL)" : "";
  return { name, model, apiKey, explicitKey: Boolean(explicitKey), baseURL, json, preset, why, ready: !why };
}

export const llmEnabled = (task) => chain(task).length > 0;

// One line per task for the startup log and the dashboard.
export function llmSummary() {
  return Object.fromEntries(TASKS.map((t) => [t, chain(t).map((p) => `${p.name} · ${p.model}`)]));
}

// Problems worth printing at startup: a provider named in the config that can't run.
export function llmProblems() {
  const out = new Set();
  for (const t of TASKS) {
    const { spec, own } = specOf(t);
    entries(spec).forEach((entry, i) => {
      const p = resolve(t, entry, i === 0, own);
      if (!p.ready) out.add(`${t}: ${p.name} skipped, ${p.why}`);
    });
  }
  return [...out];
}

const warned = new Set();
function warnOnce(p, task, err) {
  const msg = err?.status ? `HTTP ${err.status}` : err?.name === "TimeoutError" ? "timed out" : err?.message || String(err);
  const key = `${p.name}:${p.model}:${task}:${msg}`;
  if (warned.has(key)) return;
  warned.add(key);
  console.warn(`[befikr] ${task} via ${p.name} (${p.model}) failed: ${msg}${err?.detail ? ` ${err.detail.slice(0, 200)}` : ""}`);
}

const adapterOf = (p) => p.preset.adapter || openaiCompatible;
const by = (p) => ({ provider: p.name, model: p.model });

async function run(task, call) {
  for (const p of chain(task)) {
    try {
      const out = await call(adapterOf(p), p);
      if (out !== null && out !== undefined && out !== "") return { ...by(p), out };
    } catch (err) {
      warnOnce(p, task, err);
    }
  }
  return null;
}

// Plain text back: a translation, an answer to the family.
export async function generateText({ task, system, messages, maxTokens = 1000, effort = "low" }) {
  const r = await run(task, (a, p) => a.text(p, { system, messages, maxTokens, effort }));
  return r && { text: r.out, provider: r.provider, model: r.model };
}

// A zod-validated object back. Each adapter validates against the same schema,
// so a provider can never hand back something the rest of the app doesn't expect.
export async function generateObject({ task, system, messages, schema, maxTokens = 4000, effort = "low" }) {
  const r = await run(task, (a, p) => a.object(p, { system, messages, schema, maxTokens, effort }));
  return r && { data: r.out, provider: r.provider, model: r.model };
}

// Vectors for search (the RAG in issue #3). Only OpenAI-compatible providers
// offer embeddings, so this needs LLM_EMBED_PROVIDER.
export async function embed({ texts }) {
  const r = await run("embed", (a, p) => (a.embed ? a.embed(p, texts) : null));
  return r && { vectors: r.out, provider: r.provider, model: r.model };
}
