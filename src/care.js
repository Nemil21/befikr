// One spoken sentence in, everything that follows out: understand it, store
// it, run the safety rules, and decide what Befikr says back.
import { id } from "./util.js";
import { understand } from "./nlu.js";
import { onEntry, sweep } from "./rules.js";
import { localReply } from "./reply.js";
import { understandWithClaude, aiEnabled } from "./ai.js";

export async function talk(db, text, ts = Date.now(), { useAi = true, english } = {}) {
  const pending = db.messages.filter((m) => !m.delivered);
  const ai = useAi && aiEnabled() ? await understandWithClaude(db, text, ts, pending) : null;
  const local = ai ? null : understand(text, db.parent, ts);
  const entry = {
    id: id("en"),
    ts,
    text,
    lang: ai?.lang || local.lang,
    events: ai?.events || local.events,
    english: english || ai?.english || local.english || "",
    by: ai ? "claude" : "rules",
  };
  db.entries.push(entry);
  const raised = [...onEntry(db, entry, ts), ...sweep(db, ts)];

  // Safety replies are fixed text, never left to the model.
  const urgent = raised.some((a) => a.level === "urgent");
  entry.reply = urgent || !ai?.reply ? localReply(db, entry, raised, pending) : ai.reply;
  for (const m of pending) m.delivered = ts;
  return { entry, raised };
}
