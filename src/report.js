// The care report the family gets every few days. Numbers are computed here,
// deterministically; a model (when configured) only writes the prose around them.
import { id, DAY, localDate, localParts, fmtDay, fmtTime, startOfLocalDay } from "./util.js";
import { statusOf, stockDaysLeft } from "./rules.js";
import { writeReport } from "./ai.js";

const avg = (xs) => (xs.length ? Math.round(xs.reduce((a, b) => a + b, 0) / xs.length) : null);

export function buildData(db, from, to) {
  const p = db.parent;
  const entries = db.entries.filter((e) => e.ts >= from && e.ts <= to);
  const prev = db.entries.filter((e) => e.ts >= from - (to - from) && e.ts < from);
  const dates = [];
  for (let t = startOfLocalDay(from); t <= to; t += DAY) dates.push(localDate(t + 2 * 3600000));
  const days = dates.length;
  // Doses that were due by `to`: whole days, plus today's slots that have passed.
  const due = { morning: 9, afternoon: 14, night: 21 };
  const nowHour = localParts(to).hour;
  const dosesDue = (m) => m.times.reduce((n, slot) => n + (days - 1) + (nowHour >= due[slot] ? 1 : 0), 0);
  const weekEv = db.entries.filter((e) => e.ts > to - 7 * DAY && e.ts <= to)
    .flatMap((e) => e.events.map((x) => ({ ...x, day: localDate(e.ts) })));
  const ev = entries.flatMap((e) => e.events.map((x) => ({ ...x, ts: e.ts, day: localDate(e.ts) })));
  const bpOf = (list) => list.flatMap((e) => e.events.filter((x) => x.kind === "bp").map((x) => ({ ...x, ts: e.ts })));
  const sugarOf = (list) => list.flatMap((e) => e.events.filter((x) => x.kind === "sugar").map((x) => ({ ...x, ts: e.ts })));
  const bp = bpOf(entries);
  const prevBp = bpOf(prev);
  const sugar = sugarOf(entries);

  const medicines = p.medicines.map((m) => {
    const mine = ev.filter((x) => x.type === "medicine" && x.medicineId === m.id);
    const expected0 = dosesDue(m);
    const taken = new Set(mine.filter((x) => x.status === "taken").map((x) => `${x.day}:${x.slot}`)).size;
    const missed = new Set(mine.filter((x) => x.status === "missed").map((x) => `${x.day}:${x.slot}`)).size;
    const expected = Math.max(expected0, taken + missed);
    return { name: m.name, purpose: m.purpose, expectedDoses: expected, confirmedTaken: taken, confirmedMissed: missed,
      notMentioned: Math.max(0, expected - taken - missed), stockDaysLeft: stockDaysLeft(m, to) };
  });

  const symptomDays = new Map();
  for (const x of ev.filter((x) => x.type === "symptom" && x.status === "present")) {
    const s = symptomDays.get(x.name) || { name: x.name, red: x.red, days: new Set() };
    s.days.add(x.day);
    symptomDays.set(x.name, s);
  }
  const moods = {};
  for (const x of ev.filter((x) => x.type === "mood")) moods[x.mood] = (moods[x.mood] || 0) + 1;

  return {
    parent: { name: p.name, callName: p.callName, age: p.age, city: p.city, conditions: p.conditions },
    period: { from: fmtDay(from), to: fmtDay(to), days },
    spokeOnDays: new Set(entries.map((e) => localDate(e.ts))).size,
    conversations: entries.length,
    medicines,
    bp: { readings: bp.map((b) => ({ when: `${fmtDay(b.ts)} ${fmtTime(b.ts)}`, value: `${b.systolic}/${b.diastolic}` })),
      average: bp.length ? `${avg(bp.map((b) => b.systolic))}/${avg(bp.map((b) => b.diastolic))}` : null,
      previousAverage: prevBp.length ? `${avg(prevBp.map((b) => b.systolic))}/${avg(prevBp.map((b) => b.diastolic))}` : null },
    sugar: { readings: sugar.map((s) => ({ when: `${fmtDay(s.ts)} ${fmtTime(s.ts)}`, value: s.value, fasting: s.fasting })),
      average: avg(sugar.map((s) => s.value)) },
    symptoms: [...symptomDays.values()].map((s) => ({ name: s.name, red: s.red, days: s.days.size,
      daysThisWeek: new Set(weekEv.filter((x) => x.type === "symptom" && x.name === s.name && x.status === "present").map((x) => x.day)).size }))
      .sort((a, b) => b.daysThisWeek - a.daysThisWeek || b.days - a.days),
    moods,
    activities: ev.filter((x) => x.type === "activity").map((x) => ({ what: x.what, with: x.with || [], when: fmtDay(x.ts) })),
    sweets: ev.filter((x) => x.flag === "sweets").map((x) => ({ what: x.what, when: fmtDay(x.ts) })),
    poorSleepNights: ev.filter((x) => x.type === "sleep" && x.quality === "poor").length,
    needs: ev.filter((x) => x.type === "need").map((x) => x.what),
    alerts: db.alerts.filter((a) => (a.ts >= from && a.ts <= to + DAY) || (!a.acknowledged && a.ts > from - 7 * DAY && a.ts <= to))
      .map((a) => ({ level: a.level, title: a.title, detail: a.detail, action: a.action, resolved: a.acknowledged })),
    inHerWords: entries.slice(-8).map((e) => ({ when: `${fmtDay(e.ts)} ${fmtTime(e.ts)}`, said: e.text, english: e.english })),
  };
}

const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);

export function templateNarrative(db, data) {
  const p = db.parent;
  const open = data.alerts.filter((a) => !a.resolved);
  const urgent = open.filter((a) => a.level === "urgent");
  const headline = urgent.length
    ? `Needs you today: ${urgent[0].title}`
    : open.length
      ? `Mostly steady, but ${open.length} thing${open.length > 1 ? "s" : ""} need${open.length > 1 ? "" : "s"} your attention`
      : `${p.callName} had a steady few days`;

  const bpMed = data.medicines.find((m) => m.purpose === "BP");
  const summaryBits = [`${p.callName} talked to Befikr on ${data.spokeOnDays} of the last ${data.period.days} days (${data.conversations} conversations).`];
  if (data.bp.average) summaryBits.push(`Her BP averaged ${data.bp.average} across ${data.bp.readings.length} reading${data.bp.readings.length === 1 ? "" : "s"}${data.bp.previousAverage ? `, against ${data.bp.previousAverage} the period before` : ""}.`);
  if (data.sugar.average) summaryBits.push(`Sugar averaged ${data.sugar.average} mg/dL.`);
  if (bpMed) summaryBits.push(`She confirmed ${bpMed.name} on ${bpMed.confirmedTaken} of ${bpMed.expectedDoses} days and said she missed it on ${bpMed.confirmedMissed}.`);

  const acts = data.activities.filter((a) => a.what !== "spent time with people");
  const upTo = acts.length
    ? `She ${acts.slice(0, 4).map((a) => `${a.what}${a.with.length ? ` with ${a.with.join(" and ")}` : ""} (${a.when})`).join(", ")}.`
    : "She didn't mention going out much this period.";

  const talkAbout = [];
  const TOPIC = { "went to the temple": "her temple visit", "went for a walk": "her walks", "attended a satsang or bhajan": "the satsang",
    "went to the market": "her trip to the market", cooked: "what she cooked", "watched TV": "the serial she's watching",
    "had visitors": "the visit", "talked to family on the phone": "her call" };
  for (const a of acts.slice(-2).reverse()) talkAbout.push(`Ask about ${TOPIC[a.what] || a.what}${a.with.length ? ` with ${a.with.join(" and ")}` : ""} (${a.when.split(",")[0]}).`);
  const topSym = data.symptoms.find((s) => !s.red);
  if (topSym) talkAbout.push(`Ask about her ${topSym.name}: she mentioned it on ${topSym.daysThisWeek} day${topSym.daysThisWeek > 1 ? "s" : ""} this week.`);
  if (data.moods.lonely || data.moods.low) talkAbout.push("She said she felt lonely or low at least once. A longer call this weekend would mean a lot.");
  if (data.sweets.length) talkAbout.push(`She had ${data.sweets.map((s) => s.what).join(", ")}. A gentle reminder about sugar, not a scolding.`);

  const askDoctor = [];
  if (topSym && topSym.daysThisWeek >= 3) askDoctor.push(`She has had ${topSym.name} on ${topSym.daysThisWeek} days this week. What should she do about it?`);
  if (data.bp.average && Number(data.bp.average.split("/")[0]) >= 140) askDoctor.push(`Her BP averaged ${data.bp.average}${bpMed?.confirmedMissed ? ` with ${bpMed.confirmedMissed} missed doses` : ""}. Is ${bpMed?.name || "her BP medicine"} still the right dose?`);
  if (data.sugar.average && data.sugar.average >= 180) askDoctor.push(`Her sugar averaged ${data.sugar.average}. Should her diabetes medicine be reviewed?`);

  return {
    headline,
    summary: summaryBits.join(" "),
    upTo,
    attention: open.map((a) => ({ title: a.title, why: a.detail, action: a.action })),
    talkAbout: talkAbout.slice(0, 4),
    askDoctor: askDoctor.slice(0, 3),
  };
}

export async function generateReport(db, now = Date.now(), { days = db.meta.reportEveryDays || 3, useAi = true } = {}) {
  const from = startOfLocalDay(now - (days - 1) * DAY);
  const data = buildData(db, from, now);
  const written = useAi ? await writeReport(db, data) : null;
  const narrative = written?.narrative || templateNarrative(db, data);
  const report = { id: id("rp"), ts: now, from, to: now, status: statusOf(db, now), data, narrative, by: written?.by || "rules", ...(written ? { model: written.model } : {}) };
  db.reports.push(report);
  return report;
}

export function reportMarkdown(db, r) {
  const n = r.narrative;
  const d = r.data;
  const lines = [
    `# ${db.parent.callName}: ${n.headline}`,
    `_${d.period.from} to ${d.period.to} · status: ${r.status.toUpperCase()}_`,
    "",
    n.summary,
    "",
    "## What she's been up to",
    n.upTo,
  ];
  if (n.attention.length) {
    lines.push("", "## Needs your attention");
    n.attention.forEach((a, i) => lines.push(`${i + 1}. **${a.title}**. ${a.why} → ${a.action}`));
  }
  lines.push("", "## Medicines");
  for (const m of d.medicines) lines.push(`- ${m.name} (${m.purpose}): taken ${m.confirmedTaken}/${m.expectedDoses}, missed ${m.confirmedMissed}, not mentioned ${m.notMentioned}${m.stockDaysLeft !== null ? `, about ${m.stockDaysLeft} days of tablets left` : ""}`);
  if (d.bp.readings.length) lines.push(`- BP readings: ${d.bp.readings.map((b) => b.value).join(", ")} (average ${d.bp.average})`);
  if (d.sugar.readings.length) lines.push(`- Sugar readings: ${d.sugar.readings.map((s) => s.value).join(", ")}`);
  if (n.talkAbout.length) { lines.push("", "## Talk about on your next call"); n.talkAbout.forEach((t) => lines.push(`- ${t}`)); }
  if (n.askDoctor.length) { lines.push("", `## Ask ${db.parent.doctor.name}`); n.askDoctor.forEach((t) => lines.push(`- ${t}`)); }
  return lines.join("\n");
}
