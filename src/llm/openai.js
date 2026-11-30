// Any OpenAI-compatible chat-completions API: OpenRouter, Groq, NVIDIA NIM,
// Together, Fireworks, Gemini, Sarvam, Ollama, vLLM, OpenAI. Plain fetch, no SDK.
import { z } from "zod";

// Structured output, best first. A provider (or model) that refuses one mode
// with a 400 is asked again in the next, and remembered.
const MODES = ["json_schema", "tools", "json", "prompt"];
const learned = new Map();

class HttpError extends Error {
  constructor(status, detail) {
    super(`HTTP ${status}`);
    this.status = status;
    this.detail = detail;
  }
}

async function post(p, path, body) {
  const url = `${p.baseURL.replace(/\/+$/, "")}${path}`;
  const headers = { "content-type": "application/json", ...p.preset.headers };
  if (p.apiKey) headers.authorization = `Bearer ${p.apiKey}`;
  for (let attempt = 0; ; attempt++) {
    let res;
    try {
      res = await fetch(url, { method: "POST", headers, body: JSON.stringify(body), signal: AbortSignal.timeout(30_000) });
    } catch (err) {
      if (attempt === 0 && err?.name !== "TimeoutError") continue;
      throw err;
    }
    if (res.ok) return res.json();
    const detail = await res.text().catch(() => "");
    if (attempt === 0 && (res.status === 429 || res.status >= 500)) {
      await new Promise((r) => setTimeout(r, Math.min(Number(res.headers.get("retry-after")) * 1000 || 800, 2000)));
      continue;
    }
    throw new HttpError(res.status, detail);
  }
}

function chatBody(p, system, messages, maxTokens) {
  return {
    model: p.model,
    [p.preset.maxTokensParam || "max_tokens"]: maxTokens,
    messages: [{ role: "system", content: system }, ...messages],
  };
}

// Reasoning models on some hosts put their thinking in the content; fences are common too.
export function cleanText(s) {
  return String(s ?? "").replace(/<think>[\s\S]*?<\/think>/g, "").trim();
}
export function parseJson(s) {
  const text = cleanText(s).replace(/^```(?:json)?\s*|\s*```$/g, "");
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start < 0 || end < start) throw new Error("no JSON object in the reply");
  return JSON.parse(text.slice(start, end + 1));
}

function jsonSchema(schema) {
  const { $schema, ...rest } = z.toJSONSchema(schema);
  return rest;
}

function request(p, mode, base, schema) {
  const body = { ...base, messages: [...base.messages] };
  if (mode === "json_schema") body.response_format = { type: "json_schema", json_schema: { name: "output", strict: true, schema } };
  if (mode === "tools") {
    body.tools = [{ type: "function", function: { name: "record", description: "Record the result.", parameters: schema } }];
    body.tool_choice = { type: "function", function: { name: "record" } };
  }
  if (mode === "json" || mode === "prompt") {
    body.messages[0] = { role: "system", content: `${body.messages[0].content}\n\nReply with only one JSON object that matches this JSON Schema, and nothing else:\n${JSON.stringify(schema)}` };
    if (mode === "json") body.response_format = { type: "json_object" };
  }
  return body;
}

function extract(mode, response) {
  const message = response.choices?.[0]?.message;
  if (mode === "tools") {
    const args = message?.tool_calls?.[0]?.function?.arguments;
    return { raw: args ?? "", value: typeof args === "string" ? parseJson(args) : args };
  }
  return { raw: message?.content ?? "", value: parseJson(message?.content) };
}

export const openaiCompatible = {
  async text(p, { system, messages, maxTokens }) {
    const response = await post(p, "/chat/completions", chatBody(p, system, messages, maxTokens));
    return cleanText(response.choices?.[0]?.message?.content) || null;
  },

  // Validated with the caller's zod schema; one retry that shows the model its mistake.
  async object(p, { system, messages, schema, maxTokens }) {
    const json = jsonSchema(schema);
    const memo = `${p.baseURL}|${p.model}`;
    let mode = learned.get(memo) ?? Math.max(0, MODES.indexOf(p.json));
    let base = chatBody(p, system, messages, maxTokens);
    let retried = false;
    while (mode < MODES.length) {
      let response;
      try {
        response = await post(p, "/chat/completions", request(p, MODES[mode], base, json));
      } catch (err) {
        if ((err.status === 400 || err.status === 422) && mode < MODES.length - 1) {
          mode += 1;
          learned.set(memo, mode);
          continue;
        }
        throw err;
      }
      let problem;
      let raw = "";
      try {
        const out = extract(MODES[mode], response);
        raw = out.raw;
        const parsed = schema.safeParse(out.value);
        if (parsed.success) return parsed.data;
        problem = parsed.error.issues.slice(0, 5).map((i) => `${i.path.join(".") || "(root)"}: ${i.message}`).join("; ");
      } catch (err) {
        problem = err.message;
      }
      if (retried) return null;
      retried = true;
      base = { ...base, messages: [...base.messages,
        { role: "assistant", content: typeof raw === "string" ? raw || "(empty)" : JSON.stringify(raw) },
        { role: "user", content: `That reply didn't match the schema (${problem}). Send the corrected JSON object only.` }] };
    }
    return null;
  },

  async embed(p, texts) {
    const response = await post(p, "/embeddings", { model: p.model, input: texts });
    return [...response.data].sort((a, b) => a.index - b.index).map((d) => d.embedding);
  },
};
