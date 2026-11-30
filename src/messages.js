// Messages from the family to her, read aloud on her screen. The dashboard,
// Claude Code and the Telegram bot all send through here.
import { translateForParent } from "./ai.js";
import { id } from "./util.js";

// Quick messages the family can send without any AI: each has a ready
// translation, so Mummy always hears them in her own language.
export const PRESET_MESSAGES = [
  { en: "I'm calling you in 5 minutes, Mummy. Please sit and rest.", gu: "મમ્મી, હું પાંચ મિનિટમાં ફોન કરું છું. બેસીને આરામ કરો.", hi: "मम्मी, मैं पाँच मिनट में फोन करता हूँ। बैठकर आराम कीजिए।" },
  { en: "Please take your BP tablet now, Mummy.", gu: "મમ્મી, હમણાં BP ની ગોળી લઈ લો.", hi: "मम्मी, अभी BP की गोली ले लीजिए।" },
  { en: "I'll call you tonight, Mummy.", gu: "મમ્મી, હું આજે રાત્રે ફોન કરીશ.", hi: "मम्मी, मैं आज रात फोन करूँगा।" },
  { en: "Love you, Mummy. Take care of yourself.", gu: "મમ્મી, તમારું ધ્યાન રાખજો. ખૂબ પ્રેમ.", hi: "मम्मी, अपना ध्यान रखिए। बहुत प्यार।" },
];

// `member` is the family member sending it, decided by the caller, never by
// what the request claims.
export async function sendToParent(db, text, member) {
  const m = { id: id("ms"), ts: Date.now(), from: member?.name || "Family", text, delivered: null };
  const preset = PRESET_MESSAGES.find((x) => x.en === text);
  m.textForParent = preset?.[db.parent.language] || (await translateForParent(text, db.parent.language));
  db.messages.push(m);
  return m;
}
