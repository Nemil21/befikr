// One spoken sentence in, everything that follows out: understand it, store
// it, run the safety rules, and decide what Befikr says back.
import { id } from "./util.js";
import { understand } from "./nlu.js";
import { onEntry, sweep, urgentKind } from "./rules.js";
import { localReply } from "./reply.js";
import { understandWithAi, aiEnabled } from "./ai.js";

export async function talk(db, text, ts = Date.now(), { useAi = true, english } = {}) {
  const pending = db.messages.filter((m) => !m.delivered);
  const ai = useAi && aiEnabled() ? await understandWithAi(db, text, ts, pending) : null;
  // The offline engine always runs. With a model on, its safety findings (red
  // flags, scam calls, readings) are added to the model's, so the model can add
  // to what the rules see but never hide something from them.
  const local = understand(text, db.parent, ts);
  const entry = {
    id: id("en"),
    ts,
    text,
    lang: ai?.lang || local.lang,
    events: ai ? withSafetyEvents(ai.events, local.events) : local.events,
    english: english || ai?.english || local.english || "",
    by: ai?.by || "rules",
    ...(ai?.model ? { model: ai.model } : {}),
  };
  db.entries.push(entry);
  const raised = [...onEntry(db, entry, ts), ...sweep(db, ts)];

  // Safety replies are fixed text, never left to the model.
  const urgent = Boolean(urgentKind(entry.events));
  entry.reply = urgent || !ai?.reply ? localReply(db, entry, raised, pending) : ai.reply;
  for (const m of pending) m.delivered = ts;
  return { entry, raised, urgent };
}

// The readings she said in digits, the red flags and scam calls the rules
// found: these always come from the offline engine. A model's own version of
// them (a different BP, the same red flag marked "better") is dropped, so no
// model and no instruction slipped into its prompt can talk the rules out of
// an alert. What the rules didn't see, the model may still add.
export function withSafetyEvents(events, local) {
  const bp = local.some((e) => e.kind === "bp");
  const sugar = local.some((e) => e.kind === "sugar");
  const red = new Set(local.filter((e) => e.type === "symptom" && e.red).map((e) => e.name));
  const scam = local.some((e) => e.type === "scam");
  const out = events.filter((e) => !(bp && e.kind === "bp") && !(sugar && e.kind === "sugar")
    && !(e.type === "symptom" && red.has(e.name)) && !(scam && e.type === "scam"));
  for (const e of local) {
    if (e.kind === "bp" || e.kind === "sugar" || (e.type === "symptom" && e.red) || e.type === "scam") out.push(e);
  }
  return out;
}
