// Demo family: Hansaben, 66, a retired teacher in Maninagar, Ahmedabad, and her
// son Rohan in Jersey City. Nine days of what she told Befikr, replayed
// through the real pipeline so every event, alert and report is genuine.
import { DAY, localDate } from "./util.js";
import { talk } from "./care.js";
import { sweep } from "./rules.js";
import { generateReport } from "./report.js";

// Bump when the stored shape changes; an older data file is replaced by a fresh demo.
export const VERSION = 2;

export function profile(now) {
  return {
    id: "hansaben",
    name: "Hansaben",
    nameLocal: { gu: "હંસાબેન", hi: "हंसाबेन" },
    callName: "Mummy",
    age: 66,
    city: "Maninagar, Ahmedabad",
    language: "gu",
    conditions: ["Type 2 diabetes", "High blood pressure"],
    usualBp: "140/88",
    helperName: "Jayaben next door",
    doctor: { name: "Dr. Mehul Shah", clinic: "Maninagar" },
    family: [{
      name: "Rohan", nameLocal: { gu: "રોહન", hi: "रोहन" }, relation: "son", city: "Jersey City, NJ",
      // example.com never delivers anywhere; Docker Compose's Mailpit inbox catches it.
      // A 555 number is fictional: it gives the demo's "call Rohan" button somewhere to go.
      phone: "+12015550123",
      contacts: { email: "rohan@example.com" },
    }],
    people: [
      { name: "Jayaben", relation: "neighbour and friend", aliases: ["jayaben", "jaya ben", "જયાબેન", "જયા બેન", "जयाबेन"] },
      { name: "Kokilaben", relation: "sister in Vadodara", aliases: ["kokilaben", "kokila", "કોકિલાબેન", "કોકિલા", "कोकिलाबेन"] },
      { name: "Priya", relation: "granddaughter", aliases: ["priya", "પ્રિયા", "प्रिया"] },
      { name: "Meenaben", relation: "house help", aliases: ["meenaben", "meena", "મીના", "मीना"] },
      { name: "Rohan", relation: "son", aliases: ["rohan", "રોહન", "रोहन"] },
    ],
    medicines: [
      { id: "amlodipine", name: "Amlodipine 5 mg", purpose: "BP", times: ["morning"],
        stock: { count: 9, asOf: now - 4 * DAY },
        aliases: ["amlodipine", "amlo", "bp ni goli", "bp ki goli", "bp ki dawai", "bp ni dava", "bp ni dawa", "bp ki dawa", "bp ki dava", "bp ની દવા", "bp ની ગોળી", "bpની ગોળી", "બીપી ની ગોળી", "બીપીની ગોળી", "પ્રેશર ની ગોળી", "bp की गोली", "बीपी की गोली", "pressure ni goli", "bp tablet", "bp medicine", "blood pressure tablet", "blood pressure medicine", "pressure tablet"] },
      { id: "metformin", name: "Metformin 500 mg", purpose: "sugar", times: ["morning", "night"],
        stock: { count: 40, asOf: now - 3 * DAY },
        aliases: ["metformin", "glycomet", "sugar ni goli", "sugar ki goli", "sugar ni dava", "sugar ki dawa", "sugar ki dawai", "સુગર ની દવા", "शुगर की दवा", "સુગર ની ગોળી", "સુગરની ગોળી", "શુગર ની ગોળી", "ડાયાબિટીસ ની ગોળી", "शुगर की गोली", "सुगर की गोली", "sugar tablet", "sugar medicine", "diabetes tablet", "diabetes medicine"] },
      { id: "atorvastatin", name: "Atorvastatin 10 mg", purpose: "cholesterol", times: ["night"],
        stock: { count: 20, asOf: now - 2 * DAY },
        aliases: ["atorvastatin", "atorva", "cholesterol", "કોલેસ્ટ્રોલ", "कोलेस्ट्रॉल"] },
    ],
  };
}

// [days ago, "HH:MM" local, what she said, English for the family timeline]
const DIARY = [
  [8, "08:15", "સવારે BP ની ગોળી લીધી. BP 138 ઉપર 86 આવ્યું. જયાબેન સાથે મંદિર ગઈ હતી.", "Took my BP tablet this morning. BP was 138/86. Went to the temple with Jayaben."],
  [8, "21:30", "રાત્રે સુગર ની ગોળી અને કોલેસ્ટ્રોલ ની ગોળી લીધી. આજે થેપલા બનાવ્યા હતા.", "Took my sugar and cholesterol tablets tonight. Made thepla today."],
  [7, "08:40", "સવારની ગોળી લીધી. આજે ઘૂંટણમાં દુખે છે.", "Took my morning tablets. My knee hurts today."],
  [6, "07:55", "BP 142 ઉપર 88. ખાલી પેટ સુગર 156. ઘૂંટણમાં હજુ દુખાવો છે. સવારની બધી ગોળી લીધી.", "BP 142/88. Fasting sugar 156. The knee still hurts. Took all my morning tablets."],
  [6, "19:20", "આજે બહુ એકલું લાગે છે. રોહન નો ફોન નથી આવ્યો.", "I feel very lonely today. Rohan hasn't called."],
  [5, "08:30", "આજે BP ની ગોળી લેવાનું ભૂલી ગઈ.", "Forgot to take my BP tablet today."],
  [5, "16:00", "Kokilaben Vadodara thi malva aavya hata, aakho divas majama gayo.", "Kokilaben came from Vadodara to see me. Had a lovely day."],
  [4, "08:20", "સવારની ગોળી લીધી. ઘૂંટણમાં દુખાવો છે, આજે ઘરે જ રહી.", "Took my morning tablets. Knee is hurting, stayed home today."],
  [4, "22:00", "રાત્રે ઊંઘ નથી આવી. રાતની ગોળી લીધી.", "Couldn't sleep last night. Took my night tablets."],
  [3, "08:05", "BP 150 ઉપર 94. ગોળી લીધી.", "BP 150/94. Took my tablets."],
  [3, "18:30", "પ્રિયા સાથે વિડિયો કોલ કર્યો, બહુ મજા આવી.", "Video call with Priya, really enjoyed it."],
  [2, "08:45", "સવારે BP ની ગોળી ભૂલી ગઈ.", "Forgot my BP tablet this morning."],
  [2, "17:00", "જયાબેન સાથે સત્સંગમાં ગઈ હતી. ત્યાં જલેબી ખાધી.", "Went to satsang with Jayaben. Had jalebi there."],
  [1, "08:10", "આજે પણ BP ની ગોળી રહી ગઈ. સુગર 212 આવી. ગેસ જેવું લાગે છે.", "Missed my BP tablet again today. Sugar was 212. Feels like gas."],
  [1, "21:45", "ઘૂંટણમાં બહુ દુખે છે, દાદર નથી ચડાતા. રાતની ગોળી લીધી.", "Knee hurts a lot, can't climb the stairs. Took my night tablets."],
  [0, "08:00", "સવારની ગોળી લીધી. BP 146 ઉપર 90. મીના બેન સાથે શાક લેવા બજાર ગઈ.", "Took my morning tablets. BP 146/90. Went to the market for vegetables with Meenaben."],
];

function at(now, daysAgo, hhmm) {
  const date = localDate(now - daysAgo * DAY);
  return Date.parse(`${date}T${hhmm}:00+05:30`);
}

export async function seed(now = Date.now()) {
  const db = {
    version: VERSION,
    meta: { createdAt: now, reportEveryDays: 3, followUps: {} },
    parent: profile(now),
    entries: [],
    alerts: [],
    reports: [],
    messages: [],
    notifications: [],
  };
  let lateToday = 0;
  for (const [daysAgo, hhmm, text, english] of DIARY) {
    let ts = at(now, daysAgo, hhmm);
    if (ts > now - 15 * 60000) ts = now - (40 - 10 * lateToday++) * 60000; // keep "today" in the past
    await talk(db, text, ts, { useAi: false, english });
  }
  sweep(db, now);
  for (const a of db.alerts) if (now - a.ts > 5 * DAY) a.acknowledged = true;
  db.meta.followUps = {};

  await generateReport(db, now - 3 * DAY, { useAi: false });
  await generateReport(db, now, { useAi: false });
  db.messages.push({ id: "ms_seed", ts: now - 6 * DAY + 3 * 3600000, from: "Rohan", text: "Sorry Mummy, work was crazy. I'll call you on Sunday!", delivered: now - 6 * DAY + 4 * 3600000 });
  return db;
}
