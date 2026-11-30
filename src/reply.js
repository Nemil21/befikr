// What Befikr says back to the parent when no language model is configured.
// Short, warm sentences in her own language. Hindi lines use the feminine
// voice because the default Hindi system voice is female.
import { localDate, slotForTime } from "./util.js";
import { urgentKind } from "./rules.js";

const SYMPTOM_LABEL = {
  gu: { "knee pain": "ઘૂંટણના દુખાવા", "back pain": "કમરના દુખાવા", headache: "માથાના દુખાવા", dizziness: "ચક્કર",
    fever: "તાવ", "cough or cold": "શરદી-ઉધરસ", weakness: "નબળાઈ", swelling: "સોજા", "acidity or gas": "ગેસ", "blurred vision": "ઝાંખું દેખાવા" },
  hi: { "knee pain": "घुटने के दर्द", "back pain": "कमर दर्द", headache: "सिर दर्द", dizziness: "चक्कर", fever: "बुखार",
    "cough or cold": "सर्दी-खांसी", weakness: "कमजोरी", swelling: "सूजन", "acidity or gas": "गैस", "blurred vision": "धुंधला दिखने" },
};

const T = {
  gu: {
    urgentRed: (n, s) => `${n}, આ ધ્યાન આપવા જેવું છે. અત્યારે બેસી જાઓ અને આરામ કરો. હું ${s}ને જાણ કરું છું. દુખાવો વધે તો તરત 108 પર ફોન કરજો.`,
    urgentBp: (n, s) => `${n}, તમારું BP બહુ વધારે છે. શાંતિથી બેસી જાઓ અને આરામ કરો. હું ${s}ને જાણ કરું છું. માથું કે છાતી દુખે કે ચક્કર આવે તો તરત 108 પર ફોન કરજો.`,
    urgentSugarLow: (n, s) => `${n}, સુગર ઓછી છે. તરત કંઈક મીઠું ખાઈ લો, જેમ કે ખાંડ કે બિસ્કિટ. હું ${s}ને જાણ કરું છું. સારું ન લાગે તો 108 પર ફોન કરજો.`,
    urgentSugarHigh: (n, s) => `${n}, સુગર બહુ વધારે છે. પાણી પીઓ અને આરામ કરો. હું ${s}ને જાણ કરું છું. આજે ડોક્ટરને ફોન કરજો.`,
    urgentScam: (n, s) => `${n}, ધ્યાન રાખજો. બેંક કે પોલીસ ક્યારેય ફોન પર OTP નથી માંગતા. કોઈને OTP કે PIN ન આપતા. હું ${s}ને જાણ કરું છું. પૈસા ગયા હોય તો 1930 પર ફોન કરજો.`,
    medTaken: () => "સરસ, દવા લઈ લીધી એ સારું કર્યું.",
    medMissed: () => "કંઈ વાંધો નહીં. ડોક્ટરને પૂછ્યા વગર ડબલ ડોઝ ન લેતા. હવે પછીની ગોળી સમયસર લેજો.",
    bpOk: (b) => `BP ${b.systolic}/${b.diastolic} નોંધી લીધું.`,
    bpHigh: (b) => `BP ${b.systolic}/${b.diastolic} થોડું વધારે છે. સાંજે ફરી માપજો.`,
    sugar: (v) => `સુગર ${v} નોંધી લીધી.`,
    symptom: (sym, s) => `${sym} વિશે નોંધ લીધી. ${s} ને જણાવીશ.`,
    symptomBetter: () => "સારું થયું એ સાંભળીને આનંદ થયો.",
    lonely: (s) => `એકલું ન લાગવા દેતા. હું ${s} ને કહું છું કે આજે તમને ફોન કરે.`,
    anxious: () => "ચિંતા ન કરો, હું અહીં જ છું. થોડું પાણી પીઓ અને શાંતિથી બેસો.",
    happy: () => "વાહ, સાંભળીને આનંદ થયો!",
    sweets: () => "મીઠાઈ થોડી ઓછી ખાજો, સુગરનું ધ્યાન રાખવાનું છે.",
    skipped: () => "જમવાનું ન છોડતા. થોડું પણ જમી લેજો.",
    poorSleep: () => "ઊંઘ ન આવી એ નોંધ્યું. બપોરે થોડો આરામ કરી લેજો.",
    need: (s) => `જરૂરિયાતની નોંધ લીધી, ${s} ને જણાવીશ.`,
    nothing: () => "હું સાંભળું છું. બીજું કંઈ કહેવું છે?",
    askBpMed: () => "આજે BP ની ગોળી લીધી?",
    askNightMed: () => "રાતની ગોળી લીધી?",
    askBpReading: () => "આજે BP માપ્યું?",
    message: (from, text) => `${from} નો સંદેશ છે: ${text}`,
  },
  hi: {
    urgentRed: (n, s) => `${n}, यह ध्यान देने वाली बात है। अभी बैठ जाइए और आराम कीजिए। मैं ${s} को बता रही हूँ। दर्द बढ़े तो तुरंत 108 पर फोन कीजिए।`,
    urgentBp: (n, s) => `${n}, आपका BP बहुत ज़्यादा है। आराम से बैठ जाइए। मैं ${s} को बता रही हूँ। सिर या सीने में दर्द हो या चक्कर आए तो तुरंत 108 पर फोन कीजिए।`,
    urgentSugarLow: (n, s) => `${n}, शुगर कम है। तुरंत कुछ मीठा खा लीजिए, जैसे चीनी या बिस्किट। मैं ${s} को बता रही हूँ। ठीक न लगे तो 108 पर फोन कीजिए।`,
    urgentSugarHigh: (n, s) => `${n}, शुगर बहुत ज़्यादा है। पानी पीजिए और आराम कीजिए। मैं ${s} को बता रही हूँ। आज डॉक्टर को फोन कीजिए।`,
    urgentScam: (n, s) => `${n}, सावधान रहिए। बैंक या पुलिस कभी फोन पर OTP नहीं मांगते। किसी को OTP या PIN मत दीजिए। मैं ${s} को बता रही हूँ। पैसे गए हों तो 1930 पर फोन कीजिए।`,
    medTaken: () => "बहुत अच्छा, दवा ले ली।",
    medMissed: () => "कोई बात नहीं। डॉक्टर से पूछे बिना डबल डोज़ मत लीजिए। अगली गोली समय पर लीजिए।",
    bpOk: (b) => `BP ${b.systolic}/${b.diastolic} नोट कर लिया।`,
    bpHigh: (b) => `BP ${b.systolic}/${b.diastolic} थोड़ा ज़्यादा है। शाम को फिर से नापिए।`,
    sugar: (v) => `शुगर ${v} नोट कर ली।`,
    symptom: (sym, s) => `${sym} के बारे में नोट कर लिया। ${s} को बता दूँगी।`,
    symptomBetter: () => "आराम है, यह सुनकर अच्छा लगा।",
    lonely: (s) => `अकेला महसूस मत कीजिए। मैं ${s} से कहती हूँ कि आज आपको फोन करे।`,
    anxious: () => "चिंता मत कीजिए, मैं यहीं हूँ। थोड़ा पानी पीजिए और आराम से बैठिए।",
    happy: () => "वाह, सुनकर अच्छा लगा!",
    sweets: () => "मिठाई थोड़ी कम खाइए, शुगर का ध्यान रखना है।",
    skipped: () => "खाना मत छोड़िए। थोड़ा सा ही सही, खा लीजिए।",
    poorSleep: () => "नींद नहीं आई, नोट कर लिया। दोपहर में थोड़ा आराम कर लीजिए।",
    need: (s) => `ज़रूरत नोट कर ली, ${s} को बता दूँगी।`,
    nothing: () => "मैं सुन रही हूँ। और कुछ बताना है?",
    askBpMed: () => "आज BP की गोली ली?",
    askNightMed: () => "रात की गोली ली?",
    askBpReading: () => "आज BP नापा?",
    message: (from, text) => `${from} का संदेश है: ${text}`,
  },
  en: {
    urgentRed: (n, s) => `${n}, this needs attention. Please sit down and rest right now. I'm letting ${s} know. If the pain gets worse, call 108 immediately.`,
    urgentBp: (n, s) => `${n}, your BP is very high. Please sit down and rest. I'm letting ${s} know. If you get a headache, chest pain or dizziness, call 108 immediately.`,
    urgentSugarLow: (n, s) => `${n}, your sugar is low. Eat something sweet right away, like sugar or a biscuit. I'm letting ${s} know. If you don't feel better, call 108.`,
    urgentSugarHigh: (n, s) => `${n}, your sugar is very high. Drink some water and rest. I'm letting ${s} know. Please call your doctor today.`,
    urgentScam: (n, s) => `${n}, please be careful. Banks and police never ask for an OTP on the phone. Don't share any OTP or PIN. I'm letting ${s} know. If any money was taken, call 1930.`,
    medTaken: () => "Well done for taking your medicine.",
    medMissed: () => "That's alright. Don't take a double dose without asking the doctor. Take the next one on time.",
    bpOk: (b) => `Noted your BP, ${b.systolic}/${b.diastolic}.`,
    bpHigh: (b) => `BP ${b.systolic}/${b.diastolic} is a bit high. Please check it again this evening.`,
    sugar: (v) => `Noted your sugar, ${v}.`,
    symptom: (sym, s) => `I've noted the ${sym}. I'll let ${s} know.`,
    symptomBetter: () => "So glad it's better.",
    lonely: (s) => `Please don't feel alone. I'll ask ${s} to call you today.`,
    anxious: () => "Don't worry, I'm right here. Have some water and sit comfortably.",
    happy: () => "Lovely, that's so nice to hear!",
    sweets: () => "Go easy on the sweets; we have to watch the sugar.",
    skipped: () => "Please don't skip meals. Eat a little, at least.",
    poorSleep: () => "Noted that you didn't sleep well. Try to rest a little in the afternoon.",
    need: (s) => `Noted. I'll tell ${s}.`,
    nothing: () => "I'm listening. Anything else you'd like to tell me?",
    askBpMed: () => "Did you take your BP tablet today?",
    askNightMed: () => "Did you take your night tablets?",
    askBpReading: () => "Did you check your BP today?",
    message: (from, text) => `A message from ${from}: ${text}`,
  },
};

const NAMES = {
  gu: (p) => p.nameLocal?.gu || p.name,
  hi: (p) => p.nameLocal?.hi || p.name,
  en: (p) => p.name,
};

function followUp(db, entry, lang) {
  const t = T[lang];
  const today = localDate(entry.ts);
  const slot = slotForTime(entry.ts);
  const todays = db.entries.filter((e) => localDate(e.ts) === today).flatMap((e) => e.events);
  const loggedMed = (pred) => todays.some((e) => e.type === "medicine" && pred(e));
  const bpMed = db.parent.medicines.find((m) => m.purpose === "BP");
  const asked = db.meta.followUps || (db.meta.followUps = {});
  const ask = (key, line) => {
    const k = `${today}:${key}`;
    if (asked[k]) return null;
    asked[k] = true;
    return line;
  };
  if (slot !== "night" && bpMed && !loggedMed((e) => e.medicineId === bpMed.id)) return ask("bpMed", t.askBpMed());
  if (slot === "night" && !loggedMed((e) => e.slot === "night")) return ask("nightMed", t.askNightMed());
  const recentBp = db.entries.some((e) => entry.ts - e.ts < 2 * 86400000 && e.events.some((v) => v.kind === "bp"));
  if (slot === "morning" && !recentBp) return ask("bpReading", t.askBpReading());
  return null;
}

export function localReply(db, entry, raised, messages = []) {
  const lang = T[entry.lang] ? entry.lang : "en";
  const t = T[lang];
  const p = db.parent;
  const name = NAMES[lang](p);
  const son = p.family?.[0]?.nameLocal?.[lang] || p.family?.[0]?.name || "your family";
  const ev = entry.events;
  const out = [];
  const bp = ev.find((e) => e.kind === "bp");
  const sugar = ev.find((e) => e.kind === "sugar");
  const urgent = { scam: t.urgentScam, red: t.urgentRed, sugarLow: t.urgentSugarLow, sugarHigh: t.urgentSugarHigh, bp: t.urgentBp }[urgentKind(ev)];

  if (urgent) {
    out.push(urgent(name, son));
  } else {
    const meds = ev.filter((e) => e.type === "medicine");
    if (meds.some((m) => m.status === "missed")) out.push(t.medMissed());
    else if (meds.length) out.push(t.medTaken());
    if (bp) out.push(bp.systolic >= 150 || bp.diastolic >= 95 ? t.bpHigh(bp) : t.bpOk(bp));
    if (sugar) out.push(t.sugar(sugar.value));
    const sym = ev.find((e) => e.type === "symptom" && !e.red);
    if (sym) out.push(sym.status === "better" ? t.symptomBetter() : t.symptom(SYMPTOM_LABEL[lang]?.[sym.name] || sym.name, son));
    const mood = ev.find((e) => e.type === "mood");
    if (mood?.mood === "lonely" || mood?.mood === "low") out.push(t.lonely(son));
    else if (mood?.mood === "anxious") out.push(t.anxious());
    else if (mood?.mood === "happy" || ev.some((e) => e.type === "activity")) out.push(t.happy());
    if (ev.some((e) => e.flag === "sweets")) out.push(t.sweets());
    if (ev.some((e) => e.flag === "skipped meal")) out.push(t.skipped());
    if (ev.some((e) => e.type === "sleep" && e.quality === "poor")) out.push(t.poorSleep());
    if (ev.some((e) => e.type === "need")) out.push(t.need(son));
    if (!out.length) out.push(t.nothing());
    const q = followUp(db, entry, lang);
    if (q) out.push(q);
  }
  for (const m of messages) out.push(t.message(m.from, m.textForParent || m.text));
  return out.slice(0, 5).join(" ");
}
