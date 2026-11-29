// Keyword lexicon for the offline understanding engine. Each list mixes
// Gujarati script, Devanagari, and the romanised Gujarati/Hindi/English that
// speech-to-text produces for code-mixed speech. Matching runs on normalize()d
// text, so everything here is lowercase.

export const TAKEN = [
  "lidhi", "lidhu", "lidhel", "lai lidhi", "khadhi", "li che", "li hai", "le li", "kha li", "li thi", "le liya",
  "લીધી", "લીધું", "લીધેલ", "લઈ લીધી", "ખાધી", "ખાઈ લીધી",
  "ली", "ले ली", "खा ली", "लिया", "ले लिया", "खा लिया",
  "took", "taken", "have taken", "had my", "had the",
];

export const MISSED = [
  "nathi lidhi", "nathi lidhu", "lidhi nathi", "bhuli", "bhulai", "rahi gai", "nahi lidhi", "nahi li", "nahin li", "bhool", "chhut",
  "નથી લીધી", "નથી લીધું", "લીધી નથી", "ભૂલી", "ભુલી", "ભૂલાઈ", "રહી ગઈ", "રહી ગયી",
  "नहीं ली", "नही ली", "नहीं लिया", "भूल", "छूट",
  "forgot", "missed", "didn't take", "did not take", "not taken", "skipped",
];

export const GENERIC_MED = [
  "goli", "dawa", "dava", "davai", "dawai", "medicine", "tablet", "tablets", "pills",
  "ગોળી", "ગોળીઓ", "દવા", "દવાઓ",
  "गोली", "गोलियां", "दवा", "दवाई",
];

export const SLOT_WORDS = {
  morning: ["savare", "savar", "subah", "morning", "સવારે", "સવાર", "सुबह"],
  afternoon: ["bapore", "dopahar", "afternoon", "બપોરે", "બપોર", "दोपहर"],
  night: ["raate", "raatre", "raat", "night", "રાત્રે", "રાતે", "રાત", "रात"],
};

export const BP_WORDS = ["bp", "b.p", "pressure", "બીપી", "બી.પી", "પ્રેશર", "બ્લડ પ્રેશર", "बीपी", "बी.पी", "प्रेशर", "ब्लड प्रेशर"];
export const SUGAR_WORDS = ["sugar", "shugar", "glucose", "સુગર", "શુગર", "ડાયાબિટીસ", "शुगर", "सुगर", "शक्कर"];
export const FASTING_WORDS = ["fasting", "khali pet", "khaali pet", "nasta pehla", "ખાલી પેટ", "નાસ્તા પહેલા", "खाली पेट", "नाश्ते से पहले"];
export const NEGATION = ["nathi", "nahi", "nahin", "not", "no more", "નથી", "નહીં", "નહિ", "नहीं", "नही"];
export const BETTER = ["saru che", "saru chhe", "ochhu", "ochu", "better", "kam hai", "theek", "સારું છે", "ઓછું", "ઓછો", "ठीक", "कम है", "आराम"];

// en: label shown to the family. red: needs a call now.
export const SYMPTOMS = [
  { en: "chest pain", red: true, words: ["chhati", "chati", "chest", "seene", "seena", "છાતી", "છાતીમાં", "सीने", "सीना", "छाती"] },
  { en: "breathlessness", red: true, words: ["shwas", "swas", "saans", "sans phool", "breath", "breathless", "શ્વાસ", "હાંફ", "सांस", "साँस"] },
  { en: "a fall", red: true, words: ["padi gai", "padi gayi", "padi gaya", "gir gayi", "gir gai", "fell", "fell down", "પડી ગઈ", "પડી ગયા", "પડી ગયી", "गिर गई", "गिर गयी", "गिर गया"] },
  { en: "fainting", red: true, words: ["behosh", "bebhan", "faint", "fainted", "બેભાન", "बेहोश"] },
  { en: "numbness or slurred speech", red: true, words: ["sunn", "khali lage", "jibh tothvay", "numb", "slurred", "સુન્ન", "ખાલી ચડી", "सुन्न", "जुबान"] },
  { en: "dizziness", red: false, words: ["chakkar", "chakar", "dizzy", "giddy", "ચક્કર", "चक्कर"] },
  { en: "knee pain", red: false, words: ["ghutan", "ghutna", "ghutne", "ghunt", "knee", "ઘૂંટણ", "ઘુંટણ", "ઢીંચણ", "घुटन", "घुटना", "घुटने"] },
  { en: "back pain", red: false, words: ["kamar", "back pain", "કમર", "कमर"] },
  { en: "headache", red: false, words: ["mathu dukhe", "matha", "sir dard", "sar dard", "headache", "માથું", "માથુ", "सिर दर्द", "सर दर्द"] },
  { en: "fever", red: false, words: ["tav", "taav", "bukhar", "fever", "તાવ", "बुखार"] },
  { en: "cough or cold", red: false, words: ["khansi", "udhras", "sardi", "cough", "cold", "ઉધરસ", "શરદી", "खांसी", "सर्दी"] },
  { en: "weakness", red: false, words: ["kamjori", "nabdai", "ashakti", "weak", "weakness", "tired", "thak", "નબળાઈ", "અશક્તિ", "થાક", "कमजोरी", "थकान"] },
  { en: "swelling", red: false, words: ["sojo", "sujan", "swelling", "swollen", "સોજો", "सूजन"] },
  { en: "acidity or gas", red: false, words: ["gas", "acidity", "acid", "ગેસ", "એસિડિટી", "गैस", "एसिडिटी"] },
  { en: "blurred vision", red: false, words: ["jhankhu", "dhundhla", "blur", "blurry", "ઝાંખું", "धुंधला"] },
];

export const MOODS = [
  { mood: "lonely", words: ["ekli", "eklu", "ekla", "akeli", "akela", "lonely", "alone", "એકલી", "એકલું", "એકલા", "अकेली", "अकेला", "अकेलापन"] },
  { mood: "anxious", words: ["chinta", "tension", "ghabraman", "ghabrahat", "worried", "worry", "ચિંતા", "ગભરામણ", "चिंता", "घबराहट", "टेंशन"] },
  { mood: "low", words: ["udas", "kantalo", "man nathi lagtu", "mann nahi", "sad", "bored", "upset", "ઉદાસ", "કંટાળો", "મન નથી", "उदास", "मन नहीं"] },
  { mood: "happy", words: ["maja", "majama", "majaa", "khush", "anand", "happy", "great", "lovely", "મજા", "મજામાં", "ખુશ", "આનંદ", "खुश", "मज़ा", "मजा", "आनंद"] },
];

export const ACTIVITIES = [
  { en: "went to the temple", words: ["mandir", "temple", "darshan", "મંદિર", "દર્શન", "मंदिर", "दर्शन"] },
  { en: "went for a walk", words: ["chalva", "walk", "walking", "garden", "bagicha", "tahal", "sair", "ચાલવા", "બગીચા", "बगीचे", "टहल", "सैर"] },
  { en: "attended a satsang or bhajan", words: ["satsang", "bhajan", "kirtan", "સત્સંગ", "ભજન", "भजन", "सत्संग"] },
  { en: "went to the market", words: ["bazaar", "bajar", "market", "shak levu", "sabzi", "બજાર", "શાક", "बाज़ार", "बाजार", "सब्ज़ी"] },
  { en: "cooked", words: ["banavyu", "banavya", "banaya", "cooked", "thepla", "khichdi", "dal dhokli", "બનાવ્યું", "બનાવ્યા", "થેપલા", "ખીચડી", "बनाया", "खिचड़ी"] },
  { en: "watched TV", words: ["tv", "serial", "ટીવી", "સિરિયલ", "टीवी", "सीरियल"] },
  { en: "had visitors", words: ["malva aavya", "aavya hata", "visited", "came over", "મળવા આવ્યા", "આવ્યા હતા", "मिलने आए", "आए थे"] },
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
export const NEEDS = ["khatam", "khalas", "puri thai", "joie chhe", "joiye che", "chahiye", "need", "refill", "ખલાસ", "પૂરી થઈ", "જોઈએ છે", "ખતમ", "खत्म", "चाहिए"];
export const SCAM = ["otp", "kyc", "bank thi phone", "bank se phone", "digital arrest", "police thi phone", "lottery", "inaam", "courier", "ઓટીપી", "કેવાયસી", "बैंक से फोन", "डिजिटल अरेस्ट", "लॉटरी"];

export const CLAUSE_SPLIT = /[,.!?।;\n]| pan | પણ | lekin | but | ane | અને | aur | और | and /;

export const has = (text, words) => words.find((w) => text.includes(w));
