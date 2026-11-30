// Keyword lexicon for the offline understanding engine. Each list mixes
// Gujarati script, Devanagari, and the romanised Gujarati/Hindi/English that
// speech-to-text produces for code-mixed speech. Matching runs on normalize()d
// text, so everything here is lowercase.
//
// Words match whole (see has() below): "li" never matches inside "goli", and
// "tired" never matches inside "retired". Gujarati attaches its postpositions
// ("ઘૂંટણમાં" is ઘૂંટણ + માં), so a Gujarati word may carry a suffix; Hindi and
// romanised words are listed with each form that's needed.

export const TAKEN = [
  "lidhi", "lidhu", "lidhel", "lai lidhi", "khadhi", "li che", "li chhe", "li hai", "le li", "kha li", "li thi", "le liya", "li",
  "લીધી", "લીધું", "લીધેલ", "લઈ લીધી", "ખાધી", "ખાઈ લીધી",
  "ली", "ले ली", "खा ली", "लिया", "ले लिया", "खा लिया",
  "took", "taken", "have taken", "had my", "had the",
];

export const MISSED = [
  "nathi lidhi", "nathi lidhu", "lidhi nathi", "bhuli", "bhuli gai", "bhulai", "bhul gai", "bhool", "bhool gayi", "bhul gayi",
  "rahi gai", "nahi lidhi", "nahi li", "nahin li", "chhut gayi", "chhut gai", "chhoot gayi",
  "નથી લીધી", "નથી લીધું", "લીધી નથી", "ભૂલી", "ભુલી", "ભૂલાઈ", "રહી ગઈ", "રહી ગયી",
  "नहीं ली", "नही ली", "नहीं लिया", "भूल", "भूली", "छूट",
  "forgot", "missed", "didn't take", "did not take", "not taken", "skipped",
];

// Forgetting always means missed, even with "to take" in the sentence ("લેવાનું ભૂલી ગઈ").
export const FORGOT = [
  "bhuli", "bhuli gai", "bhulai", "bhul gai", "bhool", "bhool gayi", "bhul gayi", "rahi gai", "chhut gayi", "chhut gai", "chhoot gayi",
  "ભૂલી", "ભુલી", "ભૂલાઈ", "રહી ગઈ", "રહી ગયી", "भूल", "भूली", "छूट", "forgot", "missed", "skipped",
];

// Not a dose either way: "I still have to take it", "ask the doctor about it".
export const PENDING = [
  "haven't taken", "have not taken", "not yet", "yet to take", "will take", "have to take", "need to take", "ask the doctor",
  "abhi nahi", "abhi leni", "leni hai", "lena hai", "levani", "levanu", "haju", "hju", "puchvanu", "puchna", "poochna",
  "હજુ", "લેવાની", "લેવાનું", "પૂછવાનું",
  "अभी नहीं", "लेनी है", "लेना है", "पूछना",
];

export const GENERIC_MED = [
  "goli", "goliyan", "dawa", "dava", "davai", "dawai", "medicine", "medicines", "tablet", "tablets", "pill", "pills",
  "ગોળી", "દવા",
  "गोली", "गोलियां", "गोलियाँ", "दवा", "दवाई", "दवाइयां",
];

export const SLOT_WORDS = {
  morning: ["savare", "savar", "savarni", "subah", "morning", "સવાર", "सुबह"],
  afternoon: ["bapore", "dopahar", "afternoon", "બપોર", "दोपहर"],
  night: ["raate", "raatre", "raat", "ratni", "raatni", "night", "tonight", "રાત", "रात"],
};

export const BP_WORDS = ["bp", "b.p", "b p", "pressure", "બીપી", "બી.પી", "પ્રેશર", "બ્લડ પ્રેશર", "बीपी", "बी.पी", "प्रेशर", "ब्लड प्रेशर"];
export const SUGAR_WORDS = ["sugar", "shugar", "glucose", "સુગર", "શુગર", "ડાયાબિટીસ", "शुगर", "सुगर", "शक्कर"];
export const FASTING_WORDS = ["fasting", "khali pet", "khaali pet", "nasta pehla", "ખાલી પેટ", "નાસ્તા પહેલા", "खाली पेट", "नाश्ते से पहले"];
// Little words that can sit between a number and its unit: "60 j bachi", "60 hi bachi".
export const FILLER = ["j", "ja", "hi", "bas", "only", "just", "જ", "ही", "ज"];
// A number followed by one of these is a time, a dose, a count or a price, not a reading.
export const NOT_A_READING = [
  "mg", "goli", "tablet", "tablets", "vali", "vala", "wali", "wala", "vagye", "vage", "baje", "bachi", "bache", "bachi che", "left",
  "rupiya", "rupees", "rs", "saal", "varsh", "din", "divas", "minute", "minutes", "ghante", "kalak", "o'clock", "am", "pm", "tak",
  "ગોળી", "વાળી", "વાળું", "વાગ્યે", "વાગે", "બચી", "રૂપિયા", "વર્ષ", "દિવસ", "મિનિટ", "કલાક",
  "गोली", "वाली", "वाला", "बजे", "बची", "रुपये", "रुपए", "साल", "दिन", "मिनट", "घंटे",
];

// Not "na"/"ના": in Gujarati that is also "of" ("ઘરના"), and "ના" starts "નાસ્તો".
export const NEGATION = ["nathi", "nahi", "nahin", "not", "no", "no more", "never", "નથી", "નહીં", "નહિ", "नहीं", "नही", "मत"];
// English puts the negation first: "I don't have chest pain", "no fever".
export const NEGATION_BEFORE = ["no", "not", "don't", "dont", "do not", "didn't", "never", "without", "cannot", "can't", "couldn't", "no more"];
export const BETTER = [
  "saru che", "saru chhe", "ochhu", "ochu", "ocho", "better", "kam hai", "kam ho gaya", "theek hai", "thik hai", "aram che", "aaram hai", "gone", "matyo", "mati gayu",
  "સારું છે", "ઓછું", "ઓછો", "આરામ છે", "મટી", "મટ્યો",
  "ठीक है", "ठीक हो", "कम है", "कम हो", "आराम है", "आराम मिला", "आराम हुआ",
];
// Checked before BETTER and NEGATION: the symptom is still there.
export const NOT_BETTER = [
  "not going away", "isn't going away", "is not going away", "not better", "no better", "not getting better", "still",
  "theek nahi", "thik nahi", "kam nahi", "nahi ja raha", "nahi ja rahi", "band nahi", "won't stop", "not stopping", "band nathi", "ochhu nathi", "ocho nathi", "matto nathi", "matyo nathi", "nathi matto", "jaata nahi", "ja nahi raha",
  "ઓછો નથી", "ઓછું નથી", "મટતો નથી", "મટ્યો નથી", "હજુ પણ",
  "ठीक नहीं", "कम नहीं", "जा नहीं रहा", "नहीं जा रहा", "बंद नहीं", "अब भी", "अभी भी", "બંધ નથી",
];

// en: label shown to the family. red: needs a call now.
export const SYMPTOMS = [
  { en: "chest pain", red: true, words: [
    "chhati", "chhatima", "chati", "chatima", "chest", "seene", "seena", "heart pain", "heart ma dukhe", "heart ma dukhavo", "heart ma dard", "heart dukhe", "heart mein dard", "heart me dard", "dil mein dard", "dil me dard", "dil ka dard",
    "છાતી", "હાર્ટમાં દુખ", "હૃદયમાં દુખ", "सीने", "सीना", "छाती", "दिल में दर्द", "दिल का दर्द", "हार्ट में दर्द"] },
  { en: "breathlessness", red: true, words: [
    "shwas", "swas", "saans", "sans phool", "saans phool", "short of breath", "breathless", "can't breathe", "cannot breathe", "trouble breathing", "breathing problem", "hard to breathe",
    "dam ghut", "ghutan ho", "ghutan si", "suffocating",
    "શ્વાસ", "હાંફ", "ગૂંગળામણ", "सांस", "साँस", "घुटन", "दम घुट"] },
  { en: "a fall", red: true, words: [
    "hu padi", "hu padi gai", "niche padi", "bathroom ma padi", "lapsi", "lapsi gai", "lapsyo", "gabdi", "padi javayu",
    "gir padi", "gir pada", "gir gayi", "gir gai", "main gir", "mai gir", "neeche gir", "fisal", "fisal gayi", "phisal", "phisal gayi",
    "i fell", "fell down", "had a fall", "have fallen", "slipped", "tripped",
    "હું પડી", "નીચે પડી", "બાથરૂમમાં પડી", "લપસી", "લપસ્યો", "લપસ્યા", "ગબડી", "પડી જવાયું",
    "गिर पड़ी", "गिर पड़ा", "गिर गई", "गिर गयी", "मैं गिर", "नीचे गिर", "फिसल", "फिसली"] },
  { en: "fainting", red: true, words: ["behosh", "bebhan", "faint", "fainted", "fainting", "blacked out", "બેભાન", "चक्कर खाकर गिर", "बेहोश"] },
  { en: "numbness or slurred speech", red: true, words: [
    "sunn", "khali chadi", "khali chadhi", "jhunjhuni", "numb", "numbness", "slurred", "can't speak", "face droop", "bolatu nathi", "bol nahi pa",
    "સુન્ન", "ખાલી ચડી", "બોલાતું નથી", "जुबान लड़खड़ा", "सुन्न", "बोल नहीं पा", "झुनझुनी"] },
  { en: "dizziness", red: false, words: ["chakkar", "chakar", "dizzy", "dizziness", "giddy", "ચક્કર", "चक्कर"] },
  { en: "knee pain", red: false, words: ["ghutan ma", "ghuntan", "ghutna", "ghutne", "ghutno", "dhinchan", "knee", "knees", "ઘૂંટણ", "ઘુંટણ", "ઢીંચણ", "घुटना", "घुटने", "घुटनों"] },
  { en: "back pain", red: false, words: ["kamar", "back pain", "backache", "કમર", "कमर"] },
  { en: "headache", red: false, words: ["mathu dukhe", "matha", "sir dard", "sar dard", "headache", "માથું", "માથુ", "सिर दर्द", "सर दर्द", "सिरदर्द"] },
  { en: "fever", red: false, words: ["tav", "taav", "bukhar", "fever", "તાવ", "बुखार"] },
  { en: "cough or cold", red: false, words: ["khansi", "udhras", "sardi", "cough", "cold", "ઉધરસ", "શરદી", "खांसी", "खाँसी", "सर्दी", "ज़ुकाम", "जुकाम"] },
  { en: "weakness", red: false, words: ["kamjori", "nabdai", "ashakti", "weak", "weakness", "tired", "thak", "thaki", "thakan", "નબળાઈ", "અશક્તિ", "થાક", "कमजोरी", "कमज़ोरी", "थकान"] },
  { en: "swelling", red: false, words: ["sojo", "sujan", "swelling", "swollen", "સોજો", "सूजन"] },
  { en: "acidity or gas", red: false, words: ["gas", "acidity", "acid", "ગેસ", "એસિડિટી", "गैस", "एसिडिटी"] },
  { en: "blurred vision", red: false, words: ["jhankhu", "dhundhla", "blur", "blurry", "blurred", "ઝાંખું", "धुंधला", "धुंधली"] },
];

export const MOODS = [
  { mood: "lonely", words: ["ekli", "eklu", "ekla", "akeli", "akela", "akelapan", "lonely", "alone", "એકલી", "એકલું", "એકલા", "अकेली", "अकेला", "अकेलापन"] },
  { mood: "anxious", words: ["chinta", "tension", "ghabraman", "ghabrahat", "worried", "worry", "anxious", "ચિંતા", "ગભરામણ", "चिंता", "घबराहट", "टेंशन"] },
  { mood: "low", words: ["udas", "kantalo", "man nathi lagtu", "mann nahi", "sad", "bored", "upset", "ઉદાસ", "કંટાળો", "મન નથી", "उदास", "मन नहीं"] },
  { mood: "happy", words: ["maja", "majama", "majaa", "khush", "anand", "happy", "great", "lovely", "મજા", "ખુશ", "આનંદ", "खुश", "खुशी", "मज़ा", "मजा", "आनंद"] },
];

export const ACTIVITIES = [
  { en: "went to the temple", words: ["mandir", "temple", "darshan", "મંદિર", "દર્શન", "मंदिर", "दर्शन"] },
  { en: "went for a walk", words: ["chalva", "walk", "walked", "walking", "garden", "bagicha", "tahal", "tahalne", "sair", "ચાલવા", "બગીચા", "बगीचे", "टहल", "टहलने", "सैर"] },
  { en: "attended a satsang or bhajan", words: ["satsang", "bhajan", "kirtan", "સત્સંગ", "ભજન", "भजन", "सत्संग"] },
  { en: "went to the market", words: ["bazaar", "bajar", "market", "shak levu", "sabzi", "બજાર", "શાક", "बाज़ार", "बाजार", "सब्ज़ी", "सब्जी"] },
  { en: "cooked", words: ["banavyu", "banavya", "banaya", "cooked", "thepla", "khichdi", "dal dhokli", "બનાવ્યું", "બનાવ્યા", "થેપલા", "ખીચડી", "बनाया", "खिचड़ी"] },
  { en: "watched TV", words: ["tv", "serial", "ટીવી", "સિરિયલ", "टीवी", "सीरियल"] },
  { en: "had visitors", words: ["malva aavya", "aavya hata", "visited", "came over", "મળવા આવ્યા", "મળવા આવી", "मिलने आए", "मिलने आई"] },
  { en: "talked to family on the phone", words: ["video call", "phone karyo", "phone par", "વિડિયો કોલ", "ફોન કર્યો", "वीडियो कॉल", "फोन किया"] },
];

export const SWEETS = ["mithai", "jalebi", "ladoo", "laddu", "shrikhand", "gulab jamun", "ice cream", "sweet", "sweets", "penda", "મીઠાઈ", "જલેબી", "લાડુ", "શ્રીખંડ", "પેંડા", "मिठाई", "जलेबी", "लड्डू"];
// English names for the sweets above, for the family's report.
export const SWEET_EN = {
  jalebi: "jalebi", "જલેબી": "jalebi", "जलेबी": "jalebi", ladoo: "ladoo", laddu: "ladoo", "લાડુ": "ladoo", "लड्डू": "ladoo",
  shrikhand: "shrikhand", "શ્રીખંડ": "shrikhand", penda: "penda", "પેંડા": "penda", "gulab jamun": "gulab jamun", "ice cream": "ice cream",
};

export const SKIPPED_MEAL = ["jamyu nathi", "jami nathi", "jamva nu nathi", "bhukh nathi", "nahi khaya", "khana nahi", "didn't eat", "not hungry", "જમી નથી", "જમ્યા નથી", "ભૂખ નથી", "खाना नहीं", "भूख नहीं"];
export const POOR_SLEEP = ["ungh nathi", "ungh na aavi", "neend nahi", "jagti rahi", "couldn't sleep", "no sleep", "slept badly", "ઊંઘ નથી", "ઊંઘ ન આવી", "ઊંઘ નહોતી", "જાગતી રહી", "नींद नहीं", "जागती रही"];
export const GOOD_SLEEP = ["saras ungh", "sari ungh", "achhi neend", "slept well", "સારી ઊંઘ", "સરસ ઊંઘ", "अच्छी नींद"];
export const NEEDS = ["khatam", "khalas", "puri thai", "joie chhe", "joiye che", "chahiye", "need more", "need a refill", "refill", "ran out", "running out", "ખલાસ", "પૂરી થઈ", "જોઈએ છે", "ખતમ", "खत्म", "चाहिए"];
// Only the parts of a scam call that a genuine bank or courier call never has.
export const SCAM = [
  "otp", "o t p", "kyc", "cvv", "pin", "upi pin", "digital arrest", "arrest warrant", "lottery", "inaam", "anydesk", "teamviewer", "screen share",
  "account band", "account block", "khatu band",
  "ઓટીપી", "કેવાયસી", "ડિજિટલ અરેસ્ટ", "ધરપકડ", "ઇનામ", "ખાતું બંધ",
  "ओटीपी", "केवाईसी", "डिजिटल अरेस्ट", "गिरफ्तार", "लॉटरी", "इनाम", "खाता बंद", "पिन",
];

export const CLAUSE_SPLIT = /[,.!?।;\n]| pan | પણ | lekin | but | ane | અને | aur | और | and /;

// ---------- matching ----------

const cache = new Map();
const escape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

function pattern(word) {
  let re = cache.get(word);
  if (!re) {
    const suffixOk = /[઀-૿]$/.test(word); // Gujarati: postpositions attach
    const body = escape(word).replace(/ /g, "\\s+");
    re = new RegExp(`(?<![\\p{L}\\p{M}\\p{N}])${body}${suffixOk ? "" : "(?![\\p{L}\\p{M}\\p{N}])"}`, "u");
    cache.set(word, re);
  }
  return re;
}

export const has = (text, words) => words.find((w) => pattern(w).test(text));

// Is one of `words` within a few words after (or before) where `word` matched?
export function near(text, word, words, { after = 3, before = 0 } = {}) {
  const m = pattern(word).exec(text);
  if (!m) return false;
  let end = m.index + m[0].length;
  while (end < text.length && !/\s/.test(text[end])) end++; // the rest of the word: "છાતી|માં"
  const next = text.slice(end).trim().split(/\s+/).slice(0, after).join(" ");
  const prev = text.slice(0, m.index).trim().split(/\s+/).slice(-before).join(" ");
  return Boolean((after && has(next, words)) || (before && prev && has(prev, words)));
}
