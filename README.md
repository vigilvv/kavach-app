# Kavach: voice-first scam checker for India

[![CI](https://github.com/vigilvv/kavach-app/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/vigilvv/kavach-app/actions/workflows/ci.yml)

**Tell Kavach about a suspicious call or message, in your own language, and hear back in seconds whether it's a scam and what to do.**

Kavach (कवच, "shield") is for the people scammers target most: parents and grandparents who are more comfortable speaking than typing.
Tap the button and describe what happened ("someone from the CBI says a parcel in my name had drugs…"). You can also add a screenshot.
Kavach answers out loud in the language you spoke and shows a card with the warning signs and the next steps:
**call 1930** and report at **cybercrime.gov.in**.
The same check also runs on **WhatsApp**: send Kavach a voice note, a screenshot or the message itself, and the answer
comes back in the chat, with a voice note reply when you spoke.

Built for the **Wispr Flow × Scaler "India Runs on Voice"** hackathon. Built hands-free with Wispr Flow.

- **Live demo:** https://merakavach.in. Anyone can browse it; voice checks need a private login that we share with judges, so strangers can't spend the API credits. Without it, the mic asks you to log in. To try everything with no login, run it locally (below).
- **WhatsApp bot:** live on our server at merakavach.in, on Meta's WhatsApp test number. The test number only talks to phones registered in our Meta app, so we demo it from our own phone. See [WhatsApp bot](#whatsapp-bot).
- **Live evaluation (12 Dec 2026):** on 120 labelled stories in six languages plus Hinglish, Kavach caught **all 80 scams**, called **none of them safe**, and raised **no false alarms** on the 40 genuine ones, at **₹0.51 per check**. A single Haiku call raised false alarms on 12.5% of genuine stories. See [Evaluation](#evaluation).
- **Tests:** 385 automated tests run on every push ([latest CI runs](https://github.com/vigilvv/kavach-app/actions/workflows/ci.yml); e.g. [this green run on `main`](https://github.com/vigilvv/kavach-app/actions/runs/46375670795)). See [Tests and CI](#tests-and-ci).

---

## Quick start (no keys needed)

```bash
git clone https://github.com/vigilvv/kavach-app.git
cd kavach-app
docker compose up --build
```

Open **http://localhost:3000**. With no `.env` the app runs in **demo mode**:
- The browser's own speech recognition and voices are used.
- A built-in keyword checker answers, labelled "basic check". It never says "safe".
- News shows 5 real scam stories that ship with the app, already translated into all 13 languages.
- Every key-dependent feature says "key not set".

To use the real AI and voice providers:

```bash
cp .env.example .env   # fill in the keys you have; every key is optional
docker compose up --build
```

For offline demos and tests, `MOCK_PROVIDERS=true` uses deterministic fake providers and spends no credits.

---

## What it does

- **Speak in 13 languages:** Assamese, Bengali, English, Gujarati, Hindi, Kannada, Malayalam, Marathi, Odia, Punjabi, Tamil, Telugu and Urdu, including code-mixed speech like Hinglish.
- **The whole site switches language:** pick one from the selector (Urdu is right-to-left).
  - The **card follows the site language**.
  - The **spoken reply follows the language you spoke**.
- **One tap:** tap, speak, tap again (or just stop talking). Kavach transcribes, checks and answers in a single request, with no confirm step.
- **Screenshots:** add a photo of the SMS or WhatsApp message. Kavach reads it in any script.
  - The image is shrunk and stripped of GPS and other metadata in the browser.
  - It is never stored.
- **WhatsApp bot:** voice notes, screenshots and typed or forwarded messages get the same check in the chat. A voice note gets the card plus a spoken voice note back, in the language you spoke. See [WhatsApp bot](#whatsapp-bot).
- **Follow-up questions:** when a story is too vague, Kavach asks one question ("Did he ask for money or an OTP?"). You answer by voice, and it decides with both turns.
- **"How Kavach decided" panel:** on every answer it shows
  - which stages ran, and each judge's verdict and probability;
  - whether the judges agreed, and why a check was escalated;
  - how many personal details were hidden;
  - the time and **₹ cost of that check**.
- **Scams people are asking about:** the scam types people checked today, this week, month or year, with counts, warning signs and how to stay safe (`/scams`).
- **This week's scam news:** real Indian scam stories picked daily from Google News, with an AI summary in your language.
  - Major trusted outlets come first.
  - The publisher name is taken from the link you open.
- **Accounts:** **3 free checks a day without logging in, 20 a day with an account.** Log in to keep a private history of your checks (`/history`). Deleting a check keeps only its anonymous trend count.
- **Insights page (`/insights`):** checks, average and p90 answer time, ₹ per check, how answers were routed, languages, and provider health. Real checks only. A fresh install starts with the **6 real checks from our live test run on 30 Nov 2026**, labelled as such on the page.
- **Installable app (PWA):** works offline for the last news and trends, and shows an install card on phones.

---

## How Kavach decides

A wrong **"safe"** can cost a family its savings, so Kavach only gives a quick answer when two independent judges agree
it's a scam. Everything else gets an expert check. Kavach never says "safe": the best it says is "no clear signs of a
scam, still verify".

```mermaid
flowchart LR
  A[Voice / text\n+ optional screenshot] --> B[ElevenLabs\nspeech-to-text]
  B --> C[Claude Haiku 5.5\nread screenshot + translate to English]
  C --> R[Redact personal details\nphone, Aadhaar, PAN, UPI, cards, OTP]
  R --> J1[Judge 1\nCloudflare Clef]
  R --> J2[Judge 2\nOpenAI Decisions]
  J1 --> D{Both say SCAM, confident,\nsame type, not high-stakes,\nno money sent?}
  J2 --> D
  D -- yes: fast path --> W[Claude Haiku 5.5\nwrites the reply]
  D -- no: expert check --> S[Claude Sonnet 5.5\n+ web search]
  W --> O[Card in site language\n+ spoken reply via ElevenLabs]
  S --> O
```

1. **Understand.** ElevenLabs turns the voice into text, in its own script and any language mix. **Haiku 5.5** reads any
   screenshot and translates everything to English. Personal details are redacted before any other model sees the text.
2. **Two judges, in parallel, on the English text.** Each answers two questions:
   - *is this a scam?* (scam / likely scam / unclear / likely safe)
   - *which of the 14 scam types is it?*

   The judges are **Cloudflare Workers AI Clef** and the **OpenAI Decisions API**: decision models that return a
   probability for every option.
3. **Escalation rule** (`server/src/analysis/escalation.ts`, a pure, unit-tested function):
   - **Fast path** only when *both* judges say `scam` with P ≥ `ESCALATION_CONFIDENCE` (0.85), agree on the type,
     the type isn't high-stakes (digital arrest, investment), and no money has been sent.
     Then **Haiku 5.5** writes the reply with the verdict locked.
   - **Everything else**, including every disagreement or doubt, goes to the **expert check: Claude Sonnet 5.5** with
     adaptive thinking and web search for current scam reports. It may ask one follow-up question.
4. **Reply.**
   - The card shows the verdict, scam type, story-specific warning signs and numbered steps (always 1930 and cybercrime.gov.in for scams).
   - Buttons: Call 1930 and Report online. The "How Kavach decided" panel is open below.
   - The spoken reply is under 30 seconds, in the language you spoke.
   - A reply check adds missing safety steps and falls back to a pre-written reply if a model's output is unusable.
5. **When a service fails.** Every call has a time limit, so nothing hangs. A failure can only make the answer more
   careful, never "safe". The judges (Cloudflare, OpenAI) and Claude (Anthropic) come from three different providers.
   - **ElevenLabs speech-to-text down** (30 s limit): the app asks you to speak again, and the browser's own speech
     recognition listens instead (Chrome, Edge, Safari). If ElevenLabs can't speak the reply, the browser reads it out.
   - **One or both judges down** (8 s limit each): no fast path. The expert check decides, and it sees the answer of
     any judge that did reply.
   - **Haiku down:** if translation fails, the judges read the original text (any screenshot text is lost). If writing
     the reply fails, the agreed scam verdict stays and the pre-written advice for that scam type is shown.
   - **Sonnet (expert check) down:** if both judges agreed on a verdict other than safe, that verdict is shown with
     pre-written advice and a note that the expert check wasn't available. Otherwise the basic check answers.
   - **No model reachable:** an offline keyword "basic check" answers. It can say "likely scam" or "unclear", never safe.
   - **Your own internet down:** the app says you're offline. Saved news still opens, but a check needs the internet.

---

## Live numbers (30 Nov 2026, real keys, from a laptop in India)

Single checks through the real app, end to end with voice. For accuracy over 120 stories, see [Evaluation](#evaluation).

| Check | Route | Result | Time to answer | Cost |
|---|---|---|---|---|
| English SMS + call asking for an OTP ("SBI KYC") | Fast path | scam · OTP/KYC | 8.9 s | **₹0.08** |
| Hindi question + Hindi screenshot of a fake SBI SMS | Fast path | scam · OTP/KYC, phone number hidden | 10.6 s | **₹0.11** |
| "Amazon" part-time job moved to Telegram, no money asked yet | Expert check (judges disagreed) | likely scam · job/task | 11.1 s | **₹2.06** |
| Spoken Hindi: electricity will be cut tonight, pay ₹10 via an app | Expert check (judge unsure) | scam · utility bill | 14.4 s + first audio in 0.9 s | **₹2.37** |
| Vague Hindi call about "your son" → follow-up question → voice answer (₹50,000 on UPI) | Expert check, two turns | unclear → scam · family emergency | 12.0 s, then 10.8 s | **₹2.25 + ₹0.90** |

| Stage | Typical time |
|---|---|
| ElevenLabs speech-to-text (Scribe v3) | ~1–2 s for 10–15 s of speech |
| Haiku understand (text / with screenshot) | ~2.2 s / ~3.8 s |
| Both judges in parallel | ~0.7–3 s (Clef ~0.3–1 s; OpenAI ~1.6–3 s) |
| Haiku reply (fast path) | ~5 s |
| Sonnet expert check with web search | ~7 s |
| ElevenLabs text-to-speech, first audio byte | ~0.9 s |

The judges together cost under ₹0.05 per check. Most of the cost of an escalated check is the expert step, so the fast
path is about 25× cheaper.

---

## Evaluation

`server/eval/dataset.json` holds **120 labelled stories**:
- **80 scams** covering all 14 types.
- **40 genuine messages**, 22 of them tricky (real bank fraud alerts, delivery OTPs…).
- Languages: Hindi 40, English 20, and 15 each in Tamil, Bengali, Telugu and Marathi, including Hinglish.

```bash
npm run eval -- --mode both               # two judges + Haiku + Sonnet  vs  Haiku alone
npm run eval -- --mode pipeline --subset 20 --lang hi,ta
npm run eval -- --threshold 0.85 --max-false-safe 0.05
```

It reports:
- the **false-safe rate** (the key metric), recall, precision, missed scams, false alarms (and how many were tricky ones);
- scam-type accuracy;
- the fast / expert / basic split;
- average and p90 latency, ₹ per check, and a per-language table.

Results are saved to `server/eval/results/`. With `MOCK_PROVIDERS=true` it runs offline, and CI runs a 30-story mock
check that fails if the false-safe rate goes above 5%.

### Live results (12 Dec 2026, all 120 stories, real providers)

Run with `npm run eval -- --mode both` at threshold 0.85. Kavach (two judges + Haiku + Sonnet) is compared with a
single Haiku 5.5 call that sees the same story. Full output:
[`2026-12-12T15-27-19.md`](server/eval/results/2026-12-12T15-27-19.md), and per story (judges' answers, translation,
reply) in the [JSON](server/eval/results/2026-12-12T15-27-19.json).

| Metric | Kavach: two judges + Haiku + Sonnet | Haiku alone |
|---|---|---|
| **False-safe rate** (scam called safe) | **0%** | **0%** |
| Scams caught (recall) | **100%** (80 of 80) | 100% |
| False alarms on genuine stories | **0%** (0 of 40) | 12.5% (5 of 40) |
| False alarms on tricky genuine stories (real bank alerts, delivery OTPs…) | **0%** (0 of 22) | 22.7% (5 of 22) |
| Precision | **100%** | 94.1% |
| Correct scam type | **100%** | 96.3% (3 parcel scams called digital arrest) |
| Average / p90 time | 6.4 s / 7.6 s | 5.5 s / 7.7 s |
| Average cost per check | ₹0.51 | ₹0.03 |
| Errors | 0 | 0 |

**What the run shows**
- **No scam was ever called safe**, in any language. Recall is 100% and the false-safe rate is 0% in English,
  Hinglish, Hindi, Tamil, Bengali, Telugu and Marathi alike.
- **The two judges plus the expert check remove false alarms.** Haiku alone flagged 5 genuine stories as scams
  (17–20% of genuine stories in English, Tamil, Bengali, Telugu and Marathi). Kavach flagged none. For a genuine
  message, Kavach says "no clear signs of a scam, still verify" (25 stories) or "unclear" (15). It never says "safe".
- **Each judge on its own was cautious, not wrong.** Clef and OpenAI Decisions each marked all 80 scams as scam or
  likely scam, and neither called a scam safe. They agreed on the verdict for 98 of 115 stories. On their own they
  would have raised false alarms on genuine stories (Clef 12 of 35, OpenAI 4 of 35); the expert check cleared every one.
- **Where the checks went:** 24 scams (20% of all stories) took the **fast path**: both judges confident and in agreement,
  at about **₹0.06 and 5.3 s**. The other 91 went to the **expert check** (Sonnet + web search), at about **₹0.66 and 6.9 s**.
  The fast path is narrow mainly because Clef is careful: it was confident (P ≥ 0.85) on 30 of the 80 scams, OpenAI on 54.
  Five everyday messages ("Mom called from her usual number and asked if I had eaten") had no scam story to check, so
  Kavach answered without calling the judges.
- **The cost of being careful** is about ₹0.48 more per check than one Haiku call. That buys the removal of every
  false alarm and the correct scam type, and the steps in a reply depend on the type.

**Limits of this run**
- The stories are written text, so speech-to-text and text-to-speech aren't part of these numbers (see
  [Live numbers](#live-numbers-30-nov-2026-real-keys-from-a-laptop-in-india) for voice timings).
  The cost includes model tokens and web searches, not ElevenLabs.
- We wrote and labelled the 120 stories ourselves, based on common scam patterns in India. A larger, independently
  labelled set would be the next step.
- One run: the models aren't fully deterministic, so another run can differ slightly.
  A 20-story trial run earlier that day had the same 0% false-safe rate ([results](server/eval/results/2026-12-12T14-51-21.md)).

---

## API keys

Every key is optional. Here's what each one unlocks:

| Key | Unlocks | Without it | Notes |
|---|---|---|---|
| `ANTHROPIC_API_KEY` | Haiku (understand, screenshots, replies, news) and Sonnet (expert check) | Basic keyword check only; the 5 shipped news stories, no daily pick | console.anthropic.com |
| `CLOUDFLARE_ACCOUNT_ID` + `CLOUDFLARE_API_TOKEN` | Judge 1 (Clef) | Judge missing → everything goes to the expert check | Workers AI; free tier ≈ 430 checks/day |
| `OPENAI_API_KEY` | Judge 2 (Decisions API) | Same as above | Fractions of a paisa per check |
| `ELEVENLABS_API_KEY` | Speech-to-text and natural spoken replies | Browser speech recognition and voices | Key needs speech-to-text + text-to-speech access |
| `WHATSAPP_PHONE_NUMBER_ID` + `WHATSAPP_ACCESS_TOKEN` + `WHATSAPP_APP_SECRET` + `WHATSAPP_VERIFY_TOKEN` | The WhatsApp bot (see below) | Webhook answers "key not set"; the website is unchanged | Meta WhatsApp Cloud API; the test number is free |

---

## Environment variables

All of these are optional. An unset or empty value uses the default shown here. The API keys are in the table above.
For the full list with comments, see [`.env.example`](.env.example).

**Server and login**

| Variable | Purpose | Default |
|---|---|---|
| `PORT` | Port the app listens on | `3000` |
| `DATABASE_URL` | Postgres connection | `postgres://kavach:kavach@db:5432/kavach` (the compose `db` service) |
| `JWT_SECRET` | Signs login sessions | Random on each boot (everyone is logged out on restart) |
| `FULL_ACCESS_REQUIRES_LOGIN` | Live demo guard: only the full-access account below uses the real AI and voice keys; everyone else gets demo mode | `false` |
| `FULL_ACCESS_USERNAME` / `FULL_ACCESS_PASSWORD` | Private full-access account created on boot (the env password wins on every boot) | none (no such account) |
| `MOCK_PROVIDERS` | Fake providers for tests and offline demos (spends no credits) | `false` |

**How Kavach decides**

| Variable | Purpose | Default |
|---|---|---|
| `DECISION_PRIMARY` | Judge 1, as `provider:model` | `cloudflare:@cf/cloudflare/clef` |
| `DECISION_SECOND` | Judge 2, as `provider:model` | `openai:gpt-6-luna` |
| `ESCALATION_CONFIDENCE` | How sure both judges must be of SCAM to skip the expert check | `0.85` |
| `WRITER_MODEL` | Translates, reads screenshots, writes replies | `claude-haiku-5-5` |
| `ESCALATION_MODEL` | The expert check | `claude-sonnet-5-5` |
| `ESCALATION_WEB_SEARCH` | Let the expert check search the web | `true` |

**Voice**

| Variable | Purpose | Default |
|---|---|---|
| `ELEVENLABS_STT_MODEL` | Speech-to-text model | `scribe_v3` |
| `ELEVENLABS_TTS_MODEL` | Text-to-speech model | `eleven_v3` |
| `ELEVENLABS_VOICE_ID_DEFAULT` | Voice for spoken replies | `JBFqnCBsd6RMkjVDRZzb` |
| `ELEVENLABS_VOICE_IDS` | Per-language voices, e.g. `hi:<id>,ta:<id>` | none |
| `ELEVENLABS_ZERO_RETENTION` | ElevenLabs keeps no audio or text (enterprise/trial plans only) | `false` |

**News**

| Variable | Purpose | Default |
|---|---|---|
| `NEWS_ENABLED` | Daily scam news from Google News RSS | `true` |
| `NEWS_PER_DAY` | Stories picked each day (0–10). `0` turns the daily pick off and shows only the shipped stories | `3` (`.env.example`: `0`) |
| `NEWS_START_DATE` | First India day (`YYYY-MM-DD`) the daily pick runs; earlier days are skipped | none (from the first start) |
| `NEWS_MODEL` | Picks and summarises the stories | `claude-haiku-5-5` |

**Limits and demo data**

| Variable | Purpose | Default |
|---|---|---|
| `RATE_LIMIT_ANON_PER_DAY` | Checks per IP per day without login (`0` = off) | `3` |
| `RATE_LIMIT_USER_PER_DAY` | Checks per account per day | `20` |
| `RATE_LIMIT_SPEAK_PER_DAY` | Spoken replies per IP or account per day | `60` |
| `RATE_LIMIT_AUTH_PER_HOUR` | Login/register attempts per IP per hour | `20` |
| `ALLOWED_ORIGINS` | Extra sites allowed to POST to the API (same-origin always works) | none |
| `SEED_DEMO_TRENDS` | A year of demo checks (marked as demo) so trend counts aren't empty on a fresh install | `true` |
| `SEED_LIVE_SAMPLE` | Load the 6 real checks from the 30 Nov live run into `/insights` | `true` |
| `SEED_NEWS` | Load the 5 real news stories shipped in `server/src/news/seed.json` (all 13 languages) on startup | `true` |

**WhatsApp bot**

| Variable | Purpose | Default |
|---|---|---|
| `WHATSAPP_BUSINESS_ACCOUNT_ID` | Kept with the other WhatsApp values for Meta API calls by hand; the app doesn't use it | none |
| `WHATSAPP_ALLOWED_NUMBERS` | Only these numbers get checks (comma-separated, country code first) | none (anyone, rate limited) |
| `RATE_LIMIT_WHATSAPP_PER_DAY` | Checks per WhatsApp number per India day (0 = off) | `20` |

**Hosting (live server only)**

| Variable | Purpose | Default |
|---|---|---|
| `TRUST_CF_CONNECTING_IP` | Behind a Cloudflare Tunnel, count rate limits by the visitor's real IP. Keep `false` if the app can be reached directly | `false` |
| `POSTGRES_PASSWORD` | Database password, used only by `docker-compose.prod.yml` | none (the local compose uses `kavach`) |

---

## WhatsApp bot

Kavach also works inside WhatsApp, where most of these scams arrive. It runs the same check as the website, with the
same rule: only an agreed scam takes the fast path. It's live on our server at **merakavach.in**, on Meta's WhatsApp test number.
The test number only delivers to phones registered in our Meta app, and the live server also allows only our demo
phone (`WHATSAPP_ALLOWED_NUMBERS`), so strangers can't spend the API credits. We show it from our own phone.

| You send | Kavach sends back |
|---|---|
| **A voice note**, in any of the 13 languages | The card, starting with "🎙️ You said: …" so a mishearing is easy to spot, then the spoken reply as a **WhatsApp voice note** in the language you spoke |
| **A screenshot** of the SMS, chat or payment request, with or without a caption | The card, checked straight away (the caption counts as your words) |
| **The message itself**, typed or forwarded | The card, in the language of the message's script (Latin script, including Hinglish, gets English) |

- **The card:** verdict, scam type, warning signs and numbered steps, ending with "if in doubt, call 1930".
- **Greetings** get a short welcome without any AI call.
- **Follow-up questions:** if Kavach asks one, your next message is checked together with the earlier (redacted) story (kept in memory for 30 minutes).
- **Problems are explained, not hidden:** a voice note that is too quiet gets "couldn't hear clearly"; if the voice service is down, Kavach asks you to try again or type; a picture it can't open gets "send it again as a photo". If only the voice reply fails, the card still arrives.
- **Reply language for a screenshot with no caption:** the language of your previous message, otherwise the screenshot's own script.
- **Voice notes and screenshots are held in memory only**, like on the website: never stored or logged. Spoken replies are converted to OGG/Opus with ffmpeg (already in the Docker image), as WhatsApp voice notes require.
- **Live timings (12 Dec 2026):** typed text about 10 s, screenshot about 9 s, voice note with a voice reply 9–15 s.

On the website, a screenshot always needs a spoken story with it. On WhatsApp, people forward screenshots without
writing anything, so the bot checks a screenshot on its own and asks a follow-up question when it needs more context.

Setup (Meta WhatsApp Cloud API):
1. In a Meta app with WhatsApp added, note the test number's **phone number ID**, add your phone as a recipient,
   create a system-user **access token** with `whatsapp_business_messaging`, and copy the **app secret**.
2. Put them in `.env` with a random `WHATSAPP_VERIFY_TOKEN` (for example `openssl rand -hex 16`).
3. In Meta's WhatsApp **Configuration**, set the callback URL to `https://<your-host>/api/whatsapp/webhook`, enter the
   same verify token, and subscribe to the **messages** field. Meta needs a public HTTPS address; for a laptop, a
   temporary tunnel such as `cloudflared tunnel --url http://localhost:3000` works.

Every webhook call must carry Meta's signature (`X-Hub-Signature-256`, checked with the app secret); others are
rejected. Phone numbers are never logged or stored: rate limits use a keyed hash.

---

## Swapping providers

- **Judges:** `DECISION_PRIMARY` and `DECISION_SECOND` take `provider:model`.
  - Providers: `cloudflare`, `openai` or `mock`.
  - Examples: `cloudflare:@cf/cloudflare/clef` (default) or `cloudflare:@cf/cloudflare/clef-flash` (cheaper, less confident).
  - A new judge implements `DecisionProvider` in `server/src/llm/decision/`.
- **Claude models:**
  - `WRITER_MODEL` (default `claude-haiku-5-5`).
  - `ESCALATION_MODEL` (default `claude-sonnet-5-5`; `claude-opus-5-5` also works).
  - `NEWS_MODEL`.
  - Tune `ESCALATION_CONFIDENCE` with the eval.
- **Voice:** `server/src/voice/router.ts` tries each voice provider in turn.
  - ElevenLabs is the only one today. Sarvam can be added as a fallback by implementing `VoiceProvider`.
  - Models: `ELEVENLABS_STT_MODEL` and `ELEVENLABS_TTS_MODEL` (`eleven_v3`; `eleven_v4_turbo` also works).
  - Voices: `ELEVENLABS_VOICE_ID_DEFAULT`, plus optional per-language voices such as `ELEVENLABS_VOICE_IDS=hi:<id>,ta:<id>`.
- **Database:** any Postgres via `DATABASE_URL` (Neon, Supabase, RDS…). Migrations run on start.

---

## Privacy (and the DPDP Act 2023)

- **Kavach never stores your audio or screenshots.** They are processed in memory and dropped.
- **Personal details are redacted before any AI call and before logging:** phone numbers, Aadhaar, PAN, card and account numbers, UPI IDs, emails, IFSC codes, and OTPs/PINs (in several scripts). Amounts, dates and 1930 are kept.
- **Anonymous use stores no text.** Each check is logged only as scam type, verdict, language, route, time and cost. These feed the trend counts and `/insights`.
- **Logged-in users** also get the redacted story and the result card saved to their own history, and can delete it at any time.
- **What the providers keep:**
  - **ElevenLabs** (voice) keeps audio under its standard retention policy, unless the account is on an enterprise or trial plan with Zero Retention Mode (set `ELEVENLABS_ZERO_RETENTION=true`).
  - **OpenAI Decisions** offers zero data retention only to eligible customers.
  - **Cloudflare Clef** keeps no data.
  - **Anthropic's** API terms apply to the Claude calls.
- **What you can still do:** for screenshots, the app asks you to crop out personal details, because text inside an image can't be redacted before the model reads it.

These choices follow the DPDP Act 2023 principles of purpose limitation and data minimisation. This is not legal advice.

---

## Demo data

- **Live-run sample:** `/insights` ships with the 6 real checks (and 27 provider calls) from our 30 Nov 2026 live test run: anonymous (no text, no user), flagged `is_live_sample`, loaded once (`SEED_LIVE_SAMPLE=true`) and labelled on the page.
- **Trend counts:** on first boot Kavach seeds about **118,000 demo checks** over the past year (`SEED_DEMO_TRENDS=true`), so "Scams people are asking about" isn't empty. These rows are flagged `is_seed`, the UI says the counts include demo data, and `/insights` leaves them out.
- **News:** Kavach ships **24 real scam stories** from Indian news, 15 Nov–11 Dec 2026 (picked by Haiku from Google News), with summaries in all 13 languages, in `server/src/news/seed.json`. They load on every startup (`SEED_NEWS=true`; existing stories are kept, nothing is duplicated), so the news section and the `/news` page work with no keys and switching language is instant. The home page shows 3 and links to `/news` for all of them. In `.env.example` the daily pick is off (`NEWS_PER_DAY=0`); with an Anthropic key and `NEWS_PER_DAY` set to 1–10, new stories are picked once a day (about ₹3 per day, because Haiku uses web search). The live demo picks 3 a day. With no stories at all, labelled **sample** stories are shown.

---

## Development

Requires **Node 24** and PostgreSQL 17 (or `docker compose up db`).

```bash
npm install
npm run dev            # server (tsx watch) + web (Vite, proxies /api to :3000)
npm test               # unit tests: server (vitest) + web
npm run typecheck
npm run e2e            # Playwright against a running app (desktop, Pixel, iPhone layouts)
npm run e2e:nokeys     # the no-.env boot checks
npm run load           # autocannon load smoke
npm run test:live --workspace server -- --only cloudflare   # one real call per provider (spends credits)
npm run test:integration --workspace server                 # real Postgres 17 via Testcontainers
```

### Tests and CI

| Suite | Count | What it covers |
|---|---|---|
| Server unit (Vitest) | **284** | Escalation rule, redaction, judges and Claude adapters (request params, refusals, `pause_turn`), pipeline routes and degraded modes, voice router failover, auth, rate limits, speak tokens, news (feed parsing, publisher names, SSRF guard), insights, pricing, taxonomy content in all 13 languages, WhatsApp bot (signature check, text, voice notes, screenshots, reply language, limits, Meta API bodies) |
| ↳ incl. provider contracts | 6 | Pinned request/response fixtures replayed through the real adapters (Anthropic SDK, Cloudflare, OpenAI Decisions, ElevenLabs, Google News feed) |
| ↳ incl. eval gate | 30 stories | Full pipeline in mock mode; fails if the false-safe rate is above 5% |
| Web unit (Vitest) | **40** | Translations: all 13 locales have exactly the English keys, keep every `{placeholder}`, no empty strings, nothing left in English; placeholder formatting |
| Integration (Testcontainers) | **11** | Real PostgreSQL 17: migrations, auth, `/api/check` end to end with history and delete, 429 per IP, insights and trends SQL, live-run sample, news cache |
| End-to-end (Playwright) | **46 + 4** | Against `docker compose up`: fake-mic voice flow (red → green → verdict + decision panel), tap-to-stop, screenshot and wrong-file errors, judge login + httpOnly cookie + history, trends and `/scams`, news drawer, `/insights`, Hindi/Urdu (RTL), PWA offline, axe accessibility on every page; desktop, Pixel and iPhone layouts. Plus 4 checks with no `.env` at all |
| Load smoke (autocannon) | 1 run | `/api/trends`, `/api/insights`, `/api/check` (mock AI) with 0 errors |
| Live provider smoke | opt-in | `npm run test:live`: one real call per provider (spends credits; not in CI) |

CI ([`.github/workflows/ci.yml`](.github/workflows/ci.yml), [runs](https://github.com/vigilvv/kavach-app/actions/workflows/ci.yml))
runs on every push and pull request:
1. **Typecheck, unit and integration tests, build** (~45 s).
2. **End-to-end:** builds the Docker image, runs the no-keys pass, then the mock-mode pass, then the load smoke test (~4 min).

A full run takes about 5 minutes. Every test uses mock providers or a throwaway Postgres, so CI never calls a paid API.

### Project layout

```
web/      Vite + React + TypeScript + Tailwind v4 + Framer Motion + PWA, i18n in web/src/i18n/locales/<lang>.json
server/   Node 24 + Express + TypeScript + Drizzle + Postgres
  src/analysis/   pipeline, judges, escalation rule, redaction, Claude calls, offline rules, pricing
  src/voice/      ElevenLabs STT/TTS behind a provider router
  src/scams/      14-type taxonomy + content in 13 languages, reply checks
  src/news/       Google News RSS → Haiku + web search → stories, translations, publisher names
  src/auth/, src/routes/, src/insights/, src/db/
  eval/           120-story dataset + runner
e2e/      Playwright tests + load smoke
docker-compose.yml, Dockerfile, .env.example
```

---

Kavach gives guidance, not legal advice. If you've lost money, **call 1930 now**; the first hour matters.
