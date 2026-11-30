# Befikr for Claude Code

Befikr is a voice-first care companion for parents who live alone. The parent just talks to it, in Gujarati, Hindi or English, and Befikr turns what she says into a care record, alerts and a report every three days.

This plugin brings that into Claude Code, for the son or daughter who lives far away and spends the day in a terminal:

- **A status band above your prompt.** Green when she's fine, amber when something needs a look, red with what to do when it's urgent.
- **A toast and a desktop notification** the moment an urgent alert arrives (chest pain, a very high BP, a scam call).
- **`/befikr`** prints the latest care report; **`/befikr called`** marks urgent alerts as handled.
- **Tools Claude can use:** `parent_status`, `parent_report`, `ask_about_parent` ("how was her BP this week?") and `message_parent` (she hears it read aloud in her language).

## Install

```
/plugin install befikr --marketplace Nemil21/befikr
```

Answer `y` to add the marketplace and press Enter for the user scope. The install then asks for the **Befikr server URL**; keep `http://localhost:3000` if you run Befikr on the same machine. If the server sets `BEFIKR_PASSWORD`, enter it as the **Family password** (kept in secure storage).

Start the Befikr server first (`docker compose up` in the repository root). If it isn't running, the status line says it can't reach the server and the tools answer the same.
