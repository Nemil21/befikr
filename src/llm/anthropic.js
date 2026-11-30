// Claude through the Anthropic SDK: native structured outputs and effort.
import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";

const clients = new Map();
function client(p) {
  const key = `${p.explicitKey ? p.apiKey : ""}|${p.baseURL}`;
  if (!clients.has(key)) {
    // Without an explicit key the SDK reads ANTHROPIC_API_KEY or ANTHROPIC_AUTH_TOKEN itself.
    clients.set(key, new Anthropic({
      timeout: 30_000,
      maxRetries: 1,
      ...(p.explicitKey ? { apiKey: p.apiKey } : {}),
      ...(p.baseURL ? { baseURL: p.baseURL } : {}),
    }));
  }
  return clients.get(key);
}

export const anthropic = {
  async text(p, { system, messages, maxTokens, effort }) {
    const response = await client(p).messages.create({
      model: p.model,
      max_tokens: maxTokens,
      output_config: { effort },
      system,
      messages,
    });
    if (response.stop_reason === "refusal") return null;
    return response.content.filter((b) => b.type === "text").map((b) => b.text).join("\n").trim() || null;
  },

  async object(p, { system, messages, schema, maxTokens, effort }) {
    const response = await client(p).messages.parse({
      model: p.model,
      max_tokens: maxTokens,
      output_config: { effort, format: zodOutputFormat(schema) },
      system,
      messages,
    });
    if (response.stop_reason === "refusal" || !response.parsed_output) return null;
    return response.parsed_output;
  },
};
