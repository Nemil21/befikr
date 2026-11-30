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

export function withSafetyEvents(events, local) {
  const out = [...events];
  const has = (pred) => out.some(pred);
  for (const e of local) {
    if (e.type === "symptom" && e.red && !has((x) => x.type === "symptom" && x.red && x.name === e.name)) out.push(e);
    else if (e.type === "scam" && !has((x) => x.type === "scam")) out.push(e);
    else if (e.type === "vital" && e.kind === "bp" && !has((x) => x.kind === "bp")) out.push(e);
    else if (e.type === "vital" && e.kind === "sugar" && !has((x) => x.kind === "sugar")) out.push(e);
  }
  return out;
}
