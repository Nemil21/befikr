// Deterministic care rules. These decide what is urgent, never the language
// model: thresholds are fixed, explainable, and testable.
import { id, DAY, HOUR, localDate, localWeekday, fmtTime } from "./util.js";

export const THRESHOLDS = {
  bpCrisis: { systolic: 180, diastolic: 120 },
  bpHigh: { systolic: 160, diastolic: 100 },
  bpLow: { systolic: 90 },
  sugarLow: 70,
  sugarHigh: 250,
  sugarCrisis: 300,
  silentHours: 24,
  stockDays: 5,
};

const PAIN_ACTION = (p, doctor) =>
  `Call ${p.callName} now and ask her to sit down and rest. If it doesn't settle in a few minutes, call 108 or ${doctor}.`;

// `family` + `windowDays` stop the same concern being raised again every day
// while the family hasn't acted on the first one.
function raise(db, now, { key, family, windowDays = 0, cooldownMin, level, title, detail, action, entryId }) {
  if (cooldownMin !== undefined) {
    // An emergency can happen twice in a day. Only skip it while the family
    // still has the same alert open from the last few minutes.
    if (db.alerts.some((a) => a.key === key && !a.acknowledged && now - a.ts < cooldownMin * 60000)) return null;
  } else if (db.alerts.some((a) => a.key === key)) return null;
  if (family && db.alerts.some((a) => a.family === family && !a.acknowledged && now - a.ts < windowDays * DAY)) return null;
  const alert = { id: id("al"), ts: now, key, family: family || null, level, title, detail, action, entryId: entryId || null, acknowledged: false };
  db.alerts.push(alert);
  return alert;
}

const URGENT_COOLDOWN_MIN = 30;

// What in this one sentence is an emergency, whatever has been raised before.
// The spoken reply follows this, so a second chest pain gets the same answer.
export function urgentKind(events) {
  const bp = events.find((e) => e.type === "vital" && e.kind === "bp");
  const sugar = events.find((e) => e.type === "vital" && e.kind === "sugar");
  if (events.some((e) => e.type === "scam")) return "scam";
  if (events.some((e) => e.type === "symptom" && e.red && e.status !== "better")) return "red";
  if (sugar && sugar.value < THRESHOLDS.sugarLow) return "sugarLow";
  if (sugar && sugar.value >= THRESHOLDS.sugarCrisis) return "sugarHigh";
  if (bp && (bp.systolic >= THRESHOLDS.bpCrisis.systolic || bp.diastolic >= THRESHOLDS.bpCrisis.diastolic)) return "bp";
  return null;
}

// Rules that fire on what was just said.
export function onEntry(db, entry, now = Date.now()) {
  const p = db.parent;
  const doctor = p.doctor ? (p.doctor.phone ? `${p.doctor.name} (${p.doctor.phone})` : p.doctor.name) : "her doctor";
  const day = localDate(entry.ts);
  const raised = [];
  const push = (a) => { const r = raise(db, now, { ...a, entryId: entry.id }); if (r) raised.push(r); };
  const urgent = { cooldownMin: URGENT_COOLDOWN_MIN };

  // She's talking again, so a "hasn't spoken" alert has answered itself.
  for (const a of db.alerts) {
    if (!a.acknowledged && a.key?.startsWith("silent-")) { a.acknowledged = now; a.ackBy = "she spoke again"; }
  }

  const reds = entry.events.filter((e) => e.type === "symptom" && e.red && e.status !== "better");
  const bp = entry.events.find((e) => e.type === "vital" && e.kind === "bp");
  const sugar = entry.events.find((e) => e.type === "vital" && e.kind === "sugar");

  if (reds.length) {
    const names = reds.map((r) => r.name).join(" and ");
    push({
      key: `red-${reds.map((r) => r.name).join("+")}`,
      ...urgent,
      level: "urgent",
      title: `${p.callName} mentioned ${names}${bp && bp.systolic >= THRESHOLDS.bpHigh.systolic ? ` with BP ${bp.systolic}/${bp.diastolic}` : ""}`,
      detail: `At ${fmtTime(entry.ts)} she said: "${entry.text}"`,
      action: PAIN_ACTION(p, doctor),
    });
  }
  if (bp) {
    const { systolic: s, diastolic: d } = bp;
    if (s >= THRESHOLDS.bpCrisis.systolic || d >= THRESHOLDS.bpCrisis.diastolic) {
      // Already part of the red-flag alert's title; one urgent alert is clearer than two.
      if (!reds.length) push({ key: "bp-crisis", ...urgent, level: "urgent", title: `BP very high: ${s}/${d}`,
        detail: `Reading at ${fmtTime(entry.ts)}. Above ${THRESHOLDS.bpCrisis.systolic}/${THRESHOLDS.bpCrisis.diastolic} needs a doctor's advice today.`,
        action: `Call ${p.callName}, check she took her BP medicine, and call ${doctor}.` });
    } else if (s >= THRESHOLDS.bpHigh.systolic || d >= THRESHOLDS.bpHigh.diastolic) {
      push({ key: `bp-high-${day}`, level: "attention", title: `BP high: ${s}/${d}`,
        detail: `Reading at ${fmtTime(entry.ts)}. Her usual is around ${p.usualBp || "140/90"}.`,
        action: `Ask whether she took ${p.medicines.find((m) => m.purpose === "BP")?.name || "her BP medicine"} today, and ask her to recheck in the evening.` });
    } else if (s < THRESHOLDS.bpLow.systolic) {
      push({ key: `bp-low-${day}`, level: "attention", title: `BP low: ${s}/${d}`,
        detail: "Low BP can cause dizziness and falls.", action: `Call ${p.callName} and ask if she feels dizzy.` });
    }
  }
  if (sugar) {
    const v = sugar.value;
    if (v < THRESHOLDS.sugarLow) {
      push({ key: "sugar-low", ...urgent, level: "urgent", title: `Sugar low: ${v}`,
        detail: "Low sugar can cause fainting.", action: `Call ${p.callName} now: she should eat or drink something sweet immediately.` });
    } else if (v >= THRESHOLDS.sugarCrisis) {
      push({ key: "sugar-crisis", ...urgent, level: "urgent", title: `Sugar very high: ${v}`,
        detail: `Reading at ${fmtTime(entry.ts)}.`, action: `Call ${p.callName} and ${doctor} today.` });
    } else if (v >= THRESHOLDS.sugarHigh) {
      push({ key: `sugar-high-${day}`, level: "attention", title: `Sugar high: ${v}`,
        detail: `Reading at ${fmtTime(entry.ts)}${sugar.fasting ? " (fasting)" : ""}.`,
        action: "Ask about sweets and whether she took Metformin." });
    }
  }
  const scam = entry.events.find((e) => e.type === "scam");
  if (scam) {
    push({ key: "scam", ...urgent, level: "urgent", title: `${p.callName} may have had a scam call`,
      detail: `She mentioned "${scam.keyword}": "${entry.text}"`,
      action: `Call her now. Make sure she hasn't shared an OTP or PIN. If money was lost, call 1930 within the hour.` });
  }
  return raised;
}

const daysBack = (n, now) => {
  const out = [];
  for (let i = 0; i < n; i++) out.push(localDate(now - i * DAY));
  return out;
};

function eventsByDay(db) {
  const map = new Map();
  for (const entry of db.entries) {
    const day = localDate(entry.ts);
    if (!map.has(day)) map.set(day, []);
    map.get(day).push(...entry.events.map((e) => ({ ...e, ts: entry.ts })));
  }
  return map;
}

export function stockDaysLeft(med, now = Date.now()) {
  if (!med.stock) return null;
  const perDay = med.times.length;
  const elapsed = Math.max(0, Math.floor((now - med.stock.asOf) / DAY));
  const remaining = Math.max(0, med.stock.count - elapsed * perDay);
  return Math.floor(remaining / perDay);
}

// Rules that look across days. Run after every entry and on a timer.
export function sweep(db, now = Date.now()) {
  const p = db.parent;
  const raised = [];
  const push = (a) => { const r = raise(db, now, a); if (r) raised.push(r); };
  const byDay = eventsByDay(db);
  const week = localDate(now - localWeekday(now) * DAY);

  const last = db.entries.at(-1);
  if (last && now - last.ts > THRESHOLDS.silentHours * HOUR) {
    push({ key: `silent-${localDate(now)}`, level: "attention",
      title: `${p.callName} hasn't spoken to Befikr in ${Math.round((now - last.ts) / HOUR)} hours`,
      detail: "Usually she talks to Befikr every day.", action: `Give ${p.callName} a call.` });
  }

  for (const med of p.medicines) {
    // A dose counts as missed only if the last thing she said about it that day
    // was missed: "forgot this morning" then "took it at lunch" is a dose taken.
    const missedDays = daysBack(3, now).filter((d) => {
      const last = new Map();
      for (const e of byDay.get(d) || []) if (e.type === "medicine" && e.medicineId === med.id) last.set(e.slot, e.status);
      return [...last.values()].includes("missed");
    });
    if (missedDays.length >= 2) {
      push({ key: `missed-${med.id}-${missedDays.at(-1)}`, family: `missed-${med.id}`, windowDays: 3, level: "attention",
        title: `Missed ${med.name} on ${missedDays.length} of the last 3 days`,
        detail: `${med.name} is for ${med.purpose}.`,
        action: `Ask ${p.callName} what makes it easy to forget. A pill box or a fixed time after a meal helps.` });
    }
    const left = stockDaysLeft(med, now);
    if (left !== null && left <= THRESHOLDS.stockDays) {
      push({ key: `stock-${med.id}-${med.stock.asOf}`, family: `stock-${med.id}`, windowDays: 3, level: "attention",
        title: `${med.name} runs out in about ${left} day${left === 1 ? "" : "s"}`,
        detail: `Estimated from the last count of ${med.stock.count} tablets.`,
        action: `Order a refill (the local chemist delivers), or ask ${p.helperName || "a neighbour"} to pick it up.` });
    }
  }

  const moodDays = daysBack(5, now).filter((d) => (byDay.get(d) || [])
    .some((e) => e.type === "mood" && ["lonely", "low", "anxious"].includes(e.mood)));
  if (moodDays.length >= 3) {
    push({ key: `mood-${week}`, family: "mood", windowDays: 5, level: "attention",
      title: `${p.callName} sounded lonely or low on ${moodDays.length} of the last 5 days`,
      detail: "Low mood often shows up before health problems do.",
      action: "Plan a longer video call this week, and ask a relative nearby to visit." });
  }

  const counts = new Map();
  for (const d of daysBack(7, now)) {
    const names = new Set((byDay.get(d) || []).filter((e) => e.type === "symptom" && !e.red && e.status === "present").map((e) => e.name));
    for (const n of names) counts.set(n, (counts.get(n) || 0) + 1);
  }
  for (const [name, n] of counts) {
    if (n >= 3) {
      push({ key: `recurring-${name}-${week}`, family: `recurring-${name}`, windowDays: 7, level: "attention",
        title: `${name.charAt(0).toUpperCase() + name.slice(1)} mentioned on ${n} days this week`,
        detail: "A symptom that keeps coming back is worth raising with her doctor.",
        action: `Ask about it on your next call, and add it to the questions for ${p.doctor?.name || "her doctor"}.` });
    }
  }
  return raised;
}

// Matches the server's open alerts: anything unacknowledged from the last week.
export function statusOf(db, now = Date.now()) {
  const open = db.alerts.filter((a) => !a.acknowledged && now - a.ts < 7 * DAY);
  if (open.some((a) => a.level === "urgent" && now - a.ts < 3 * DAY)) return "red";
  if (open.some((a) => a.level === "attention")) return "amber";
  return "green";
}
