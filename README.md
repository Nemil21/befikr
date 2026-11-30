# Befikr

**Your parents just talk. You stop worrying.**

Befikr (बेफ़िक्र, "free of worry") is a voice-first care consultant for parents who live alone while their children live far away. Mummy talks to it whenever she wants, in Gujarati, Hindi, English or any mix of them. Everything she says becomes a care record. Every three days her son gets a report: how she is, what she has been up to, what needs his attention, what to talk about on his next call, and what to ask her doctor. When something is urgent, he hears about it straight away, wherever he already is: email, WhatsApp, SMS, Telegram, the family dashboard, or Claude Code if he spends his day in a terminal.

Built for **India Runs on Voice** (Scaler × Wispr Flow), Round 2. Theme: **Healthcare access** (also fits Everyday access for all).

## The problem

Millions of Indian parents in their 60s and 70s live on their own while their children work in another city or another country. The children call when they can and worry the rest of the time: did she take her BP tablet, is the knee pain getting worse, why did she sound low yesterday? The parents won't fill in health apps. Most of those apps are in English, they need typing, and they ask for numbers in forms.

- India has about 15 crore people over 60 (UNFPA India Ageing Report 2023), heading for 35 crore by 2050.
- About 10 crore Indians have diabetes and 31 crore have high blood pressure (ICMR-INDIAB, *Lancet Diabetes & Endocrinology*, 2023). Control happens at home, every day, between doctor visits.
- About 1 in 10 Indians speaks English (Census 2011).

## What Befikr does

**For the parent: one button, nothing else.** Hansaben, 66, lives in Maninagar, Ahmedabad. Her screen has her name, today's date and one big button. There's no language menu, settings, typing or login. The family sets all of that up once, then adds the page to her home screen as an app. She presses the button and talks the way she'd talk to a neighbour:

> *"BP ની ગોળી લીધી, પણ ઘૂંટણમાં દુખે છે. જયાબેન સાથે મંદિર ગઈ હતી."*
> (Took my BP tablet, but my knee hurts. Went to the temple with Jayaben.)

Befikr answers in Gujarati, out loud, in one or two warm sentences, and asks at most one gentle question ("આજે BP માપ્યું?"). Under the button, a question for the time of day ("સવારની ગોળી લીધી?") means she never faces a blank page. When something is urgent, the reply tells her what to do and shows one big button to call 108. A soft chime tells her when it's listening, it stops by itself when she pauses, and everything on her screen is in her language, in large type. Messages from her son are read aloud to her too.

**For the family: a consultant, not a data dump.** Every sentence becomes structured events: medicines taken or missed, BP and sugar readings, symptoms, mood, sleep, food, places and people. Fixed rules watch them:

| Rule | Example |
|---|---|
| Red-flag symptom | chest pain, breathlessness, a fall, fainting, numbness: **urgent** |
| BP or sugar out of range | BP ≥ 180/120 or sugar < 70 or ≥ 300: **urgent**. BP ≥ 160/100 or sugar ≥ 250: needs attention |
| Scam call | "bank thi phone aavyo, OTP maangta hata": **urgent**, with what to do |
| Missed doses | the same tablet missed on 2 of the last 3 days |
| Recurring symptom | the same complaint on 3 days in a week |
| Low mood | lonely, low or anxious on 3 of the last 5 days |
| Going quiet | no conversation in 24 hours |
| Running out | tablets left, counted from the stock the family entered |

Every three days the family gets a **report**: a headline, how she's doing, what she's been up to, ranked "needs your attention" items with what to do, a medicine table (taken, missed, *not mentioned*), readings with trends, **things to talk about on your next call**, and **questions for her doctor**.

**Where it reaches you.** Each family member chooses, per channel, which of urgent alerts, needs-attention alerts and reports they get. They set this on the dashboard under "How Befikr reaches you", which also has a test button for each channel and shows what was sent where.

| Channel | Needs | Gets by default |
|---|---|---|
| Email | Nothing with Docker Compose (the bundled Mailpit inbox), or any SMTP server | urgent, attention, reports |
| WhatsApp | A Twilio account (the sandbox is free) | urgent, reports |
| SMS | A Twilio number | urgent |
| Telegram | A bot token from @BotFather | urgent, reports |
| Family dashboard | Nothing | everything, live |
| Claude Code | The plugin below | her status above your prompt, urgent alerts as toasts and desktop notifications, `/befikr` for the latest report, and tools so Claude can answer "how was her BP this week?" or send her a message she hears read aloud |

Messages and emails go out in the background, so her reply never waits on a mail server.

## Run it

```bash
docker compose up --build
```

Open **http://localhost:3000**. No keys are needed: Befikr ships with an offline understanding engine for Gujarati, Hindi and English, and starts with nine days of a demo family's history.

- **http://localhost:3000/parent**: Mummy's screen. Without a Sarvam key, use Chrome or Edge for the microphone (their speech recognition supports `gu-IN`, `hi-IN` and `en-IN`); with `SARVAM_API_KEY` set, any browser works. Add `?demo` (**http://localhost:3000/parent?demo**) for sample sentences to tap instead of speaking.
- **http://localhost:3000/family**: Rohan's dashboard. It updates live as Mummy speaks.
- **http://localhost:8025**: the Mailpit inbox, holding every email Befikr has sent Rohan.

Everything else is optional and goes in a `.env` file (see `.env.example`):
- `ANTHROPIC_API_KEY`: Claude takes over understanding free-form speech, writing her replies and writing the reports. Safety decisions stay with the fixed rules either way.
- `SARVAM_API_KEY`: Sarvam AI hears her, speaks back in a Gujarati (or Hindi) voice and translates family messages. See [Her voice, with Sarvam](#her-voice-with-sarvam).
- `SMTP_URL`: deliver email for real instead of to Mailpit.
- `TWILIO_*` turns on WhatsApp and SMS, and `TELEGRAM_*` turns on Telegram.

Without Docker: `npm install && npm start` (Node 20+). Email then needs `SMTP_URL`; until it's set, the dashboard still keeps every email for you to view. Tests: `npm test`.

### Claude Code plugin

```
/plugin install befikr --marketplace Nemil21/befikr
```

Answer `y` to add the marketplace and press Enter for the user scope. The install then asks for the **Befikr server URL**; keep `http://localhost:3000` if you run Befikr on the same machine.

## Try this in two minutes

1. Open `/family` in one window and `/parent?demo` in another. The dashboard is amber: Mummy has missed her BP tablet on two of the last three days, mentioned knee pain on three days this week, and has about five days of Amlodipine left.
2. Read the report (**Read the full report**). Note "Talk about on your next call" and "Questions for Dr. Mehul Shah".
3. On Mummy's screen, press the button and say (or tap the sample sentence): *"BP ની ગોળી લીધી, પણ છાતીમાં ભારે લાગે છે અને BP 182 ઉપર 104 આવ્યું."* She hears a calm instruction in Gujarati to sit down and rest, that Befikr is letting Rohan know, and to call 108 if it gets worse, and her screen shows one big button to call 108. The dashboard turns red, Rohan's urgent email lands in Mailpit (http://localhost:8025) with her words and what to do, and Claude Code shows the alert above the prompt. With Twilio or Telegram set up, his phone buzzes too.
4. From the dashboard, tap the quick message *"I'm calling you in 5 minutes, Mummy. Please sit and rest."* Her phone reads it aloud in Gujarati.

## How it works

```
Mummy speaks ──► Sarvam Saaras (any browser, if SARVAM_API_KEY)
                 └ or Chrome speech recognition (gu-IN / hi-IN / en-IN)
                     │
                     ▼
            understanding ── Claude, structured outputs (if ANTHROPIC_API_KEY)
                     │       └ offline engine: keywords in Gujarati script,
                     │         Devanagari and romanised Gujarati/Hindi/English
                     ▼
              care events ──► fixed rules ──► alerts ──► her spoken reply
                     │                            └──► email · WhatsApp · SMS · Telegram
                     ▼                                 dashboard · Claude Code
            report every 3 days: numbers computed by code, prose by Claude or templates,
            emailed and messaged to the family
```

- **Safety never depends on the model.** Thresholds are fixed and tested (`src/rules.js`, `test/safety.test.js`). The offline engine runs on every sentence even when Claude is on, and its red flags, scam calls and readings are added to Claude's: the model can add to what the rules see, never hide something from them. Urgent replies are fixed text, chosen from what she just said, so saying the same emergency twice gets the same answer.
- **Mixed languages are normal.** Code-mixed speech ("BP ની ગોળી", "ghutne mein dard") is understood in Gujarati script, Devanagari or romanised text, and Befikr replies in the language she used. Words match whole, so "goli" never reads as "li" (took) and "retired" never as "tired".
- **Gujarati voice without a Gujarati voice.** With Sarvam on, a Gujarati voice reads her replies. Without it, most browsers ship no Gujarati text-to-speech, so Befikr shifts Gujarati text into Devanagari (the two scripts share a layout) and a Hindi voice reads it with near-Gujarati pronunciation.
- **Misheard input.** Readings are only accepted in plausible ranges (BP 70–260 over 40–160, sugar 30–600) and are repeated back in the reply ("BP 146/90 નોંધી લીધું") so she can correct them. Times, dates, tablet counts and strengths ("9:30", "30 બચી છે", "500 વાળી ગોળી") are never read as readings. A symptom she says has gone ("હવે દુખાવો નથી") is not recorded. A red flag is dropped only when she says plainly, right next to it, that it isn't there ("છાતીમાં દુખાવો નથી"); anything less clear still raises the alert, because a false alarm is better than a missed one.
- **Honest numbers.** A dose she didn't mention is "not mentioned", never assumed taken or missed.

## Her voice, with Sarvam

Set `SARVAM_API_KEY` and [Sarvam AI](https://docs.sarvam.ai), built for Indian languages, takes over her voice. Her screen is still the same single button.

- **Listening** (`saaras:v4`): her phone records her and the server transcribes it with the language detected automatically, so switching between Gujarati, Hindi and English mid-sentence is fine. Her medicines, the people she talks about and her doctor are sent as keyterms to help recognition. This works in Chrome, Safari, Firefox and Brave, not just Chrome. Clips stop at 28 seconds (Sarvam's REST limit is 30).
- **Talking back** (`bulbul:v4-flash`): her replies and family messages are spoken by a Gujarati voice (`pooja_gu_conversational`; Hindi and English have their own), a little slower (`pace` 0.85) and louder than usual. Repeated lines are cached in memory.
- **Translating** (`mayura:v1`, `modern-colloquial`): family messages reach her the way family talks, matched to the sender's gender, even without an Anthropic key.

Every call falls back on failure: to the browser's speech recognition and voices, then to Claude or English for translation. Out of credits (402), a refused key (403) or a rate limit (429, retried once) is logged once and never shown to her. Cost, at Sarvam's listed prices: ₹0.49 a minute to listen, ₹2 per 1,000 characters to speak or translate, and ₹100 of free credits on signup. Shipping generated audio commercially needs [Sarvam's commercial licence](https://docs.sarvam.ai/api/getting-started/commercial-licensing) for some voices; check it before launch.

Next, from Sarvam's docs: the realtime WebSocket for live captions while she speaks, `sarvam-105b` as a chat model for understanding without Claude, a pronunciation dictionary for medicine names, transliteration of romanised text before the offline engine, cloned voices (her son's own voice, with his consent) and batch transcription with speakers for recorded doctor visits.

## What it depends on

- For listening: Sarvam AI if `SARVAM_API_KEY` is set, which receives her voice and words. Otherwise Chrome's built-in speech recognition, which sends her audio to Google's speech service. The microphone needs HTTPS or localhost either way.
- Optionally, the Anthropic API for richer understanding and reports (Claude Haiku for each sentence, Claude Opus for reports). Without it, understanding runs on the server with no AI at all.
- Optionally, an SMTP server, Twilio (WhatsApp and SMS) or a Telegram bot to reach the family. The demo needs none of them.
- Nothing from any government system, no hardware and no hospital integration.

## Limits, stated plainly

- **Not a medical device.** It records what she says and tells her family; it can miss things, and it always tells her to call 108 herself.
- **No login yet.** Run it on a private network or behind a password. Set `BEFIKR_DEMO=0` to turn off the demo reset.
- **The family profile is set in code** (`src/seed.js`): her name, language, medicines and doctor. A setup screen for the family is next.
- **Her consent** must be hers, under India's DPDP Act 2023: a spoken consent step in her language, and a way to keep something private, come before launch.
- **Numbers said as words** ("એકસો એંશી") aren't read yet; Chrome and Sarvam usually write digits.
- **Quick messages** from the dashboard are read to her in Gujarati; other messages are read in English unless Sarvam or Claude is on to translate them.

## Project layout

| Path | What it is |
|---|---|
| `server.js` | HTTP server and JSON API (`node:http`; three dependencies in all: the Claude SDK, zod and nodemailer) |
| `src/nlu.js`, `src/lexicon.js` | Offline understanding engine |
| `src/ai.js` | Optional Claude layer (understanding, reply, report prose, Q&A) |
| `src/rules.js` | Care rules and thresholds |
| `src/reply.js` | Spoken replies in Gujarati, Hindi and English |
| `src/report.js` | The three-day care report |
| `src/notify.js` | Email, WhatsApp, SMS and Telegram to the family |
| `src/sarvam.js` | Optional Sarvam layer (listening, speaking, translating) |
| `src/seed.js` | Demo family: Hansaben in Ahmedabad, Rohan in Jersey City |
| `public/` | Mummy's screen, the family dashboard and the report |
| `claude-plugin/` | The Claude Code plugin |

Befikr is not a medical device. In an emergency in India, call 108 or 112.

Team Batting: Tavish Gupta, Nemil Shah.
