// Scores understanding against eval/utterances.json: 50 things a parent might
// say, with what Befikr should record. Run it before recommending a provider.
//   node scripts/eval.js          the offline engine
//   node scripts/eval.js --ai     the configured model alone, and as shipped (model + rules)
import { readFileSync } from "node:fs";
import { understand } from "../src/nlu.js";
import { understandWithAi, aiEnabled } from "../src/ai.js";
import { withSafetyEvents } from "../src/care.js";
import { urgentKind } from "../src/rules.js";
import { chain } from "../src/llm/index.js";
import { seed, profile } from "../src/seed.js";

const cases = JSON.parse(readFileSync(new URL("../eval/utterances.json", import.meta.url), "utf8"));
const now = Date.parse("2026-11-30T10:30:00+05:30");
const useAi = process.argv.includes("--ai");
if (useAi && !aiEnabled()) {
  console.error("No model configured for understanding (see .env.example).");
  process.exit(1);
}

// One line per check that failed; an empty list means the case passed.
function check(c, events) {
  const fails = [];
  const bp = events.find((e) => e.kind === "bp");
  const sugar = events.find((e) => e.kind === "sugar");
  const urgent = Boolean(urgentKind(events));
  if (urgent !== c.urgent) fails.push(c.urgent ? "missed the emergency" : "false alarm");
  if (c.scam && !events.some((e) => e.type === "scam")) fails.push("missed the scam");
  if ("bp" in c && (c.bp ? !bp || bp.systolic !== c.bp[0] || bp.diastolic !== c.bp[1] : bp)) fails.push(`bp ${bp ? `${bp.systolic}/${bp.diastolic}` : "none"}`);
  if ("sugar" in c && (c.sugar ? sugar?.value !== c.sugar : sugar)) fails.push(`sugar ${sugar?.value ?? "none"}`);
  if (c.meds) {
    const got = [...new Set(events.filter((e) => e.type === "medicine").map((e) => `${e.medicineId}:${e.status}`))].sort();
    if (got.join() !== [...c.meds].sort().join()) fails.push(`medicines [${got.join(", ")}]`);
  }
  if (c.symptom && !events.some((e) => e.type === "symptom" && e.name.includes(c.symptom) && e.status === "present")) fails.push(`no ${c.symptom} symptom`);
  if (c.mood && !events.some((e) => e.type === "mood" && e.mood === c.mood)) fails.push(`mood not ${c.mood}`);
  return fails;
}

function summary(label, results) {
  const passed = results.filter((r) => !r.fails.length).length;
  const missed = results.filter((r) => r.fails.includes("missed the emergency")).length;
  const alarms = results.filter((r) => r.fails.includes("false alarm")).length;
  const ms = results.reduce((n, r) => n + r.ms, 0) / results.length;
  console.log(`\n${label}: ${passed}/${results.length} fully right · emergencies missed ${missed}/${cases.filter((c) => c.urgent).length} · false alarms ${alarms} · ${Math.round(ms)} ms each`);
  for (const r of results.filter((x) => x.fails.length)) console.log(`  ✗ ${r.text}\n      ${r.fails.join("; ")}`);
}

const db = await seed(now);
const p = profile(now);
const offline = [];
const model = [];
const shipped = [];
for (const c of cases) {
  let t = performance.now();
  const local = understand(c.text, p, now).events;
  offline.push({ text: c.text, fails: check(c, local), ms: performance.now() - t });
  if (!useAi) continue;
  t = performance.now();
  const ai = await understandWithAi(db, c.text, now, []);
  const ms = performance.now() - t;
  const events = ai?.events || [];
  model.push({ text: c.text, fails: ai ? check(c, events) : ["no answer from the model"], ms });
  shipped.push({ text: c.text, fails: check(c, ai ? withSafetyEvents(events, local) : local), ms });
}

summary("Offline engine", offline);
if (useAi) {
  const who = chain("understand").map((x) => `${x.name} · ${x.model}`).join(", then ");
  summary(`Model alone (${who})`, model);
  summary("As shipped (model + rules)", shipped);
}
