# Befikr

**Your parents just talk. You stop worrying.**

Befikr (बेफ़िक्र, "free of worry") is a voice-first care consultant for parents who live alone while their children live far away. Mummy talks to it whenever she wants, in Gujarati, Hindi, English or any mix of them. Everything she says becomes a care record. Every three days her son gets a report: how she is, what she has been up to, what needs his attention, what to talk about on his next call, and what to ask her doctor. When something is urgent, he hears about it straight away, wherever he already is: email, WhatsApp, SMS, Telegram, the family dashboard, or Claude Code if he spends his day in a terminal.

Built for **India Runs on Voice** (Scaler × Wispr Flow), Round 2. Theme: **Healthcare access** (also fits Everyday access for all).

**Live:** https://befikr.m9vgrwpajnfmy.ap-south-1.cs.amazonlightsail.com
- Her screen: [`/parent`](https://befikr.m9vgrwpajnfmy.ap-south-1.cs.amazonlightsail.com/parent), no login (add `?demo` for tap-to-say sample sentences).
- The family side, no account needed: [`/demo`](https://befikr.m9vgrwpajnfmy.ap-south-1.cs.amazonlightsail.com/demo) opens the seeded demo family's dashboard. Or make an account on [`/login`](https://befikr.m9vgrwpajnfmy.ap-south-1.cs.amazonlightsail.com/login?new) with any email (Neon Auth).
- Docs: [`/docs`](https://befikr.m9vgrwpajnfmy.ap-south-1.cs.amazonlightsail.com/docs).

### Speaking with Wispr Flow

On her phone, Wispr Flow does the listening. Install Flow (on iPhone it's a keyboard, on Android a floating bubble), open `/parent`, and tap the **Flow** button beside the text box. That opens the box with the keyboard up. Speak with Flow, pause, and Befikr sends it by itself, replies aloud in her language, and marks the entry "Wispr Flow" on the family dashboard. The family side works the same way: Flow types into the Ask and Messages boxes on any device. The big talk button still works with the browser's own speech, or Sarvam when `SARVAM_API_KEY` is set.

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
| Telegram | A bot token from @BotFather | urgent, reports, and answers to questions about her (below) |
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
- `LLM_PROVIDER`: use another provider instead of, or as well as, Claude: OpenRouter, Groq, NVIDIA NIM, Gemini, Sarvam, a local Ollama and more (see [Any AI provider](#any-ai-provider)).
- `SARVAM_API_KEY`: Sarvam AI hears her, speaks back in a Gujarati (or Hindi) voice and translates family messages. See [Her voice, with Sarvam](#her-voice-with-sarvam).
- `SMTP_URL`: deliver email for real instead of to Mailpit.
- `TWILIO_*` turns on WhatsApp and SMS, and `TELEGRAM_*` turns on Telegram.

Without Docker: `npm install && npm start` (Node 22.13+, for its built-in SQLite). Email then needs `SMTP_URL`; until it's set, the dashboard still keeps every email for you to view. Tests: `npm test`.

### Ask on Telegram

With `TELEGRAM_BOT_TOKEN` set, the bot also answers. On the dashboard, under "How Befikr reaches you", press **Link** next to Telegram and send the code to the bot (`/start CODE`). Codes last ten minutes and work once. The bot tells a chat nothing about her until it is linked this way.

Then ask in plain words: "How was her BP this week?", "When did the knee pain start?", "and last week?". Numbers and dates come from lookups over her records (readings, doses taken and missed, when a symptom was first and last mentioned), so the answer quotes dates and readings, and says so when her records don't cover something. With `ANTHROPIC_API_KEY` set, Claude writes the answer from those lookups. The dashboard, `/api/ask` and the Claude Code plugin use the same pipeline, and every question and answer is logged with who asked.

| Command | What it does |
|---|---|
| `/status` | How she is today: alerts, when she last spoke, today's medicines |
| `/report` | The latest report |
| `/ack` | Mark the open urgent alerts as handled |
| `/msg <text>` | Send her a message, read aloud on her screen |

In a family group, the bot answers commands only (`/ask <question>` for questions); anyone in the group can read, but only the person who linked it can `/msg` or `/ack`. A member's linked chat is never replaced silently: to move it, clear Telegram on the dashboard first. The bot long-polls Telegram by default, which works on a laptop with nothing exposed. `TELEGRAM_WEBHOOK_URL` (the server's public https address) switches to a webhook; that puts the server on the internet, so set `BEFIKR_PASSWORD` too.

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

## Any AI provider

The AI layer does five jobs, and each can use a different provider and model (`src/llm/`):

| Job | What it needs | Default with `ANTHROPIC_API_KEY` |
|---|---|---|
| `understand`: her sentence to care events and a reply | structured output, an answer in a second or two | Claude Haiku |
| `report`: the prose of the 3-day report | structured output, good writing | Claude Opus |
| `answer`: the family's questions | text | Claude Opus |
| `translate`: family messages into her language | text | Claude Haiku |
| `embed`: vectors for searching her records | embeddings | none |

Claude goes through the Anthropic SDK. Everything else goes through one adapter for the OpenAI-compatible chat API, with presets for `openai`, `openrouter`, `groq`, `nvidia`, `together`, `fireworks`, `gemini`, `sarvam` and `ollama`, and `custom` for any other server (vLLM, LM Studio). Settings are in `.env.example`:

```
LLM_PROVIDER=groq                 # every job
GROQ_API_KEY=gsk_...
LLM_MODEL=llama-3.3-70b-versatile
LLM_REPORT_PROVIDER=anthropic     # but reports from Claude
LLM_UNDERSTAND_PROVIDER=groq:llama-3.3-70b-versatile,anthropic   # Groq, then Claude, then the offline engine
```

- **Structured output** varies between providers. Befikr asks for a JSON schema first, and steps down to a tool call, JSON mode, then the schema in the prompt when a provider refuses, and remembers what worked. Every answer is checked against the same schema, and a wrong one goes back to the model once with the error. If that fails too, the offline engine answers.
- **Safety is the same with any model.** The rules run on every sentence whatever the provider, so a small model that misses "છાતીમાં દુખે છે" still can't stop the urgent alert (`test/llm.test.js`).
- **Each entry and report records the provider and model** that wrote it.
- **Existing setups keep working**: with only `ANTHROPIC_API_KEY`, `BEFIKR_MODEL` and `BEFIKR_FAST_MODEL`, nothing changes.
- **Check a model before trusting it.** `npm run eval` scores understanding on 50 sentences in Gujarati, Hindi, English and romanised mixes (`eval/utterances.json`): readings, doses, red flags, scam calls, moods. `npm run eval -- --ai` scores the configured model alone and as shipped, with the rules added. The offline engine gets 50/50, with no emergency missed and no false alarm, but about 20 of the sentences come from the tests it was tuned on, so that score is optimistic. Small models often struggle with Gujarati and mixed speech; we haven't yet run the eval against the hosted providers, and real recorded sentences are the next thing to add.
- **Where her words go** depends on the provider: to that company, or with OpenRouter, to whichever upstream provider it routes to. With Ollama, nothing leaves the machine.

## Her voice, with Sarvam

Set `SARVAM_API_KEY` and [Sarvam AI](https://docs.sarvam.ai), built for Indian languages, takes over her voice. Her screen is still the same single button.

- **Listening** (`saaras:v4`): her phone records her and the server transcribes it with the language detected automatically, so switching between Gujarati, Hindi and English mid-sentence is fine. Her medicines, the people she talks about and her doctor are sent as keyterms to help recognition. This works in Chrome, Safari, Firefox and Brave, not just Chrome. Clips stop at 28 seconds (Sarvam's REST limit is 30).
- **Talking back** (`bulbul:v4-flash`): her replies and family messages are spoken by a Gujarati voice (`pooja_gu_conversational`; Hindi and English have their own), a little slower (`pace` 0.85) and louder than usual. Repeated lines are cached in memory.
- **Translating** (`mayura:v1`, `modern-colloquial`): family messages reach her the way family talks, matched to the sender's gender, even without an Anthropic key.

Every call falls back on failure: to the browser's speech recognition and voices, then to Claude or English for translation. Out of credits (402), a refused key (403) or a rate limit (429, retried once) is logged once and never shown to her. Cost, at Sarvam's listed prices: ₹0.49 a minute to listen, ₹2 per 1,000 characters to speak or translate, and ₹100 of free credits on signup. Shipping generated audio commercially needs [Sarvam's commercial licence](https://docs.sarvam.ai/api/getting-started/commercial-licensing) for some voices; check it before launch.

Next, from Sarvam's docs: the realtime WebSocket for live captions while she speaks, `sarvam-105b` as a chat model for understanding without Claude, a pronunciation dictionary for medicine names, transliteration of romanised text before the offline engine, cloned voices (her son's own voice, with his consent) and batch transcription with speakers for recorded doctor visits.

## Where her records live

In SQLite (`data/befikr.db`; `/data` in Docker), through Node's built-in `node:sqlite`, so there's no database server to run and no extra dependency (`src/store.js`).

- **A save writes only what changed.** Each entry, alert, report, message and notification is its own row, so an ordinary sentence or message writes one row, and an emergency two (the entry and its alert).
- **Every care event has its own row** in `events` (type, medicine, BP, sugar, symptom, time), so questions like "her BP since October" are a query: `store.events({ type: "vital", kind: "bp", from })`.
- **Rows carry a family key** (`BEFIKR_FAMILY`), ready for more than one family per server.
- **Older data moves over by itself.** A `data/befikr.json` from an earlier version is imported on first start and kept as `befikr.json.imported`.
- **Backups:** `npm run backup` writes a consistent, dated copy to `data/backups/` while Befikr keeps running. In Docker, `docker compose exec befikr npm run backup` writes it to `/data/backups` in the `befikr-data` volume; `docker compose cp befikr:/data/backups ./backups` copies it out.

## What it depends on

- For listening: Sarvam AI if `SARVAM_API_KEY` is set, which receives her voice and words. Otherwise Chrome's built-in speech recognition, which sends her audio to Google's speech service. The microphone needs HTTPS or localhost either way.
- Optionally, a model for richer understanding and reports: the Anthropic API (Claude Haiku for each sentence, Claude Opus for reports) or any provider above. Without one, understanding runs on the server with no AI at all.
- Optionally, an SMTP server, Twilio (WhatsApp and SMS) or a Telegram bot to reach the family. The demo needs none of them.
- Nothing from any government system, no hardware and no hospital integration.

## Limits, stated plainly

- **Not a medical device.** It records what she says and tells her family; it can miss things, and it always tells her to call 108 herself.
- **One family password, no accounts.** `BEFIKR_PASSWORD` puts the dashboard, reports, settings, messages to her and the Claude Code plugin's calls behind the browser's password prompt (the plugin takes it as a setting). Her screen and what it calls stay open, because she can't type a password, so anyone who can reach the server can talk as her or see messages waiting for her: keep it on a private network, or behind your own login, until her device has its own key. Set `BEFIKR_DEMO=0` to turn off the demo reset.
- **The family profile is set in code** (`src/seed.js`): her name, language, medicines and doctor. A setup screen for the family is next.
- **Her consent** must be hers, under India's DPDP Act 2023: a spoken consent step in her language, and a way to keep something private, come before launch.
- **Numbers said as words** ("એકસો એંશી") aren't read yet; Chrome and Sarvam usually write digits.
- **Her records are stored unencrypted** on the server's disk. Until there's encryption at rest, keep `data/` on an encrypted disk or volume. How long her words are kept is not decided yet.
- **One server process per database.** The care log is held in memory and written through, so two processes must not share one `befikr.db`. Moving to Postgres (with `pgvector` for searching her words by meaning) only changes `src/store.js`.
- **Quick messages** from the dashboard are read to her in Gujarati; other messages are read in English unless Sarvam or Claude is on to translate them.

## Project layout

| Path | What it is |
|---|---|
| `server.js` | HTTP server and JSON API (`node:http`; three dependencies in all: the Claude SDK, zod and nodemailer) |
| `src/nlu.js`, `src/lexicon.js` | Offline understanding engine |
| `src/ai.js` | Optional AI layer: the prompts and schemas for understanding, replies, report prose, Q&A and translation |
| `src/llm/` | Which provider and model does each job: Anthropic, or any OpenAI-compatible API |
| `src/rules.js` | Care rules and thresholds |
| `src/reply.js` | Spoken replies in Gujarati, Hindi and English |
| `src/report.js` | The three-day care report |
| `src/notify.js` | Email, WhatsApp, SMS and Telegram to the family |
| `src/ask.js` | Answers the family's questions from her records (dashboard, `/api/ask`, Claude Code, Telegram) |
| `src/telegram.js` | The Telegram bot: linking a chat, commands and questions |
| `src/sarvam.js` | Optional Sarvam layer (listening, speaking, translating) |
| `src/store.js` | The care log in SQLite: a row per record, a row per care event, import and backup |
| `src/seed.js` | Demo family: Hansaben in Ahmedabad, Rohan in Jersey City |
| `public/` | Mummy's screen, the family dashboard and the report |
| `claude-plugin/` | The Claude Code plugin |

Befikr is not a medical device. In an emergency in India, call 108 or 112.

Team Batting: Tavish Gupta, Nemil Shah.
