# Befikr

**Your parents just talk. You stop worrying.**

Befikr (बेफ़िक्र, "free of worry") is a voice-first care consultant for parents who live alone while their children live far away. Mummy talks to it whenever she wants, in Gujarati, Hindi, English or any mix of them. Everything she says becomes a care record. Every three days her son gets a report: how she is, what she has been up to, what needs his attention, what to talk about on his next call, and what to ask her doctor. When something is urgent, he hears about it straight away, even inside Claude Code.

Built for **India Runs on Voice** (Scaler × Wispr Flow), Round 2. Theme: **Healthcare access** (also fits Everyday access for all).

## The problem

Millions of Indian parents in their 60s and 70s live on their own while their children work in another city or another country. The children call when they can and worry the rest of the time: did she take her BP tablet, is the knee pain getting worse, why did she sound low yesterday? The parents won't fill in health apps. Most of those apps are in English, they need typing, and they ask for numbers in forms.

- India has about 15 crore people over 60 (UNFPA India Ageing Report 2023), heading for 35 crore by 2050.
- About 10 crore Indians have diabetes and 31 crore have high blood pressure (ICMR-INDIAB, *Lancet Diabetes & Endocrinology*, 2023). Control happens at home, every day, between doctor visits.
- About 1 in 10 Indians speaks English (Census 2011).

## What Befikr does

**For the parent: one big button.** Hansaben, 66, lives in Maninagar, Ahmedabad. She taps the mic and talks the way she'd talk to a neighbour:

> *"BP ની ગોળી લીધી, પણ ઘૂંટણમાં દુખે છે. જયાબેન સાથે મંદિર ગઈ હતી."*
> (Took my BP tablet, but my knee hurts. Went to the temple with Jayaben.)

Befikr answers in Gujarati, out loud, in one or two warm sentences, and asks at most one gentle question ("આજે BP માપ્યું?"). She never types, never sees a form, never needs to read English.

**For the family: a consultant, not a data dump.** Every sentence becomes structured events: medicines taken or missed, BP and sugar readings, symptoms, mood, sleep, food, places and people. Fixed rules watch them:

| Rule | Example |
|---|---|
| Red-flag symptom | chest pain, breathlessness, a fall, fainting, numbness: **urgent** |
| BP or sugar out of range | BP ≥ 180/120 or sugar < 70 or ≥ 300: **urgent**. BP ≥ 160/100 or sugar ≥ 250: needs attention |
| Scam call | "bank thi phone aavyo, OTP maangta hata": **urgent**, with what to do |
| Missed doses | the same tablet missed on 2 of the last 3 days |
| Recurring symptom | the same complaint on 3 days in a week |
| Low mood | lonely or low on 3 of the last 5 days |
| Going quiet | no conversation in 24 hours |
| Running out | tablets left, counted from the last refill |

Every three days the family gets a **report**: a headline, how she's doing, what she's been up to, ranked "needs your attention" items with what to do, a medicine table (taken, missed, *not mentioned*), readings with trends, **things to talk about on your next call**, and **questions for her doctor**.

**In your terminal.** The Befikr plugin for Claude Code puts Mummy's status in a band above your prompt (green, amber or red), raises a toast and a desktop notification the moment something urgent happens, prints the latest report on `/befikr`, and gives Claude tools to answer "how was her BP this week?" or send her a message she hears read aloud in Gujarati.

## Run it

```bash
docker compose up --build
```

Open **http://localhost:3000**. No keys are needed: Befikr ships with an offline understanding engine for Gujarati, Hindi and English, and starts with nine days of a demo family's history.

- **http://localhost:3000/parent**: Mummy's screen. Use Chrome for the microphone (Chrome's speech recognition supports `gu-IN`, `hi-IN` and `en-IN`). "Things to try" has sample sentences if you'd rather not speak.
- **http://localhost:3000/family**: Rohan's dashboard. It updates live as Mummy speaks.

Optional: set `ANTHROPIC_API_KEY` (see `.env.example`) and Claude takes over understanding free-form speech, writing her replies and writing the reports. Safety decisions stay with the fixed rules either way.

Without Docker: `npm install && npm start` (Node 20+). Tests: `npm test`.

### Claude Code plugin

```
/plugin install befikr --marketplace Nemil21/befikr
```

Answer `y` to add the marketplace and press Enter for the user scope. The install then asks for the **Befikr server URL**; keep `http://localhost:3000` if you run Befikr on the same machine.

## Try this in two minutes

1. Open `/family` in one window and `/parent` in another. The dashboard is amber: Mummy has missed her BP tablet on two of the last three days, mentioned knee pain on three days this week, and has about five days of Amlodipine left.
2. Read the report (**Read the full report**). Note "Talk about on your next call" and "Questions for Dr. Mehul Shah".
3. On Mummy's screen, tap the mic and say (or pick from "Things to try"): *"BP ની ગોળી લીધી, પણ છાતીમાં ભારે લાગે છે અને BP 182 ઉપર 104 આવ્યું."* She hears a calm instruction in Gujarati to sit down and rest, that Rohan has been told, and to call 108 if it gets worse. The dashboard turns red, and Claude Code shows the alert above the prompt.
4. From the dashboard, send *"I'm calling you in 5 minutes, Mummy."* Her phone reads it aloud in Gujarati.

## How it works

```
Mummy speaks ──► Chrome speech recognition (gu-IN / hi-IN / en-IN)
                     │
                     ▼
            understanding ── Claude, structured outputs (if ANTHROPIC_API_KEY)
                     │       └ offline engine: keywords in Gujarati script,
                     │         Devanagari and romanised Gujarati/Hindi/English
                     ▼
              care events ──► fixed rules ──► alerts ──► dashboard · Claude Code · reply
                     │
                     ▼
            report every 3 days: numbers computed by code, prose by Claude or templates
```

- **Safety never depends on the model.** Thresholds are fixed and tested (`src/rules.js`). When a rule raises an urgent alert, the spoken reply is fixed text too, not generated.
- **Mixed languages are normal.** Code-mixed speech ("BP ની ગોળી", "ghutne mein dard") is understood in any script, and Befikr replies in the language she used.
- **Gujarati voice without a Gujarati voice.** Most browsers ship no Gujarati text-to-speech. Gujarati and Devanagari share a layout, so Befikr shifts Gujarati text into Devanagari and a Hindi voice reads it with near-Gujarati pronunciation.
- **Misheard input.** Readings are only accepted in plausible ranges (BP 70–260 over 40–160, sugar 30–600) and are repeated back in the reply ("BP 146/90 નોંધી લીધું") so she can correct them. A symptom she says has gone ("હવે દુખાવો નથી") is not recorded. Red-flag symptoms are never dropped on a negation: a false alarm is better than a missed one.
- **Honest numbers.** A dose she didn't mention is "not mentioned", never assumed taken or missed.

## What it depends on

- Chrome's built-in speech recognition (Google's speech service) for the microphone; typing works everywhere.
- Optionally, the Anthropic API for richer understanding and reports. Without it, everything runs offline.
- Nothing from any government system, no hardware and no hospital integration. One family can start on day one.

## Project layout

| Path | What it is |
|---|---|
| `server.js` | HTTP server and JSON API (`node:http`, two dependencies in all) |
| `src/nlu.js`, `src/lexicon.js` | Offline understanding engine |
| `src/ai.js` | Optional Claude layer (understanding, reply, report prose, Q&A) |
| `src/rules.js` | Care rules and thresholds |
| `src/reply.js` | Spoken replies in Gujarati, Hindi and English |
| `src/report.js` | The three-day care report |
| `src/seed.js` | Demo family: Hansaben in Ahmedabad, Rohan in Jersey City |
| `public/` | Mummy's screen, the family dashboard and the report |
| `claude-plugin/` | The Claude Code plugin |

Befikr is not a medical device. In an emergency in India, call 108 or 112.

Team Batting: Tavish Gupta, Nemil Shah.
