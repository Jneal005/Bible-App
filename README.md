# Scripture: KJV Search & Study

Search every verse by word, read any chapter, and ask questions answered **only from the text of the King James Bible**.

## Features
- **Instant word search**: type `God` and see all 3,892 verses, matched words highlighted, each linking straight to its place in the text. Also supports `"exact phrases"`, `faith OR works`, and `lov*` prefixes. Typing a place, such as `John 3:16`, `psalm 23` or `1 cor 13`, opens it.
- **Reader**: browse any chapter, with deep links like `/read/John/3#verse-16`. Continue returns to the verse you left.
- **Ask**: a chat that retrieves relevant verses first, then has Claude answer using only those verses. Every citation is checked against the retrieved text, and anything unverifiable is flagged.
- **Script Relate** (related scripture): start from a verse or a saying ("Ask, and it shall be given you") and see the passages that belong with it, such as asking in faith and asking according to God's will. The passages come from OpenBible.info's cross-references (CC-BY), loaded into SQLite by `build_db.py`; the AI only sorts them under headings, and every verse shown is the app's own KJV text. Without AI you get the same passages as one list. Tap a verse in the reader and choose "Related verses" to start from it.
- **Previous questions**: every question you ask is saved in your browser with its answer. Ask it again and the earlier answers are kept as versions you can step through.
- **Other translations**: read chapters in the Berean Standard Bible (BSB), the Bible in Basic English (BBE, very simple words) or the World English Bible (WEB) with the picker next to the chapter number. They are public domain and in the app's own database, so they need no key, Listen can read them, and Ask can answer from any of them. Search, devotionals and highlights stay on the KJV. The NLT, ESV and NIV can be added with keys. Their text is never given to an AI, and of these Listen reads only the NLT.
- **Home**: verse of the day at the top, over real footage that changes each day (`static/verse/`), then "When ____ read this": people type in the blank or pick a tag, and get a hand-picked verse (`app/moments.py`; the AI only helps match words the list doesn't know, and nothing typed is stored). Click any verse to start the **Daily Devotional**.
- **Today’s Prayer**: a short prayer under the verse of the day, written by the AI from that verse once a day and saved, so everyone sees the same one and it costs one AI request a day. The AI is told not to quote Scripture, and a prayer that quotes or was cut short is not used. With no AI, a ready-written prayer is shown (`app/prayer.py`).
- **Daily Devotional**: Read (with the surrounding passage), Understand (fill in what you see, find similar verses, or compare two verses side by side), Apply (finish a sentence in your own words), then Reflect on what the verse means to you. Every part is optional, and what you write is kept in the journal.
- **Journal**: answers are saved in your browser (and in your account when you sign in), can be edited any time, and every earlier version is kept with a restore button.
- **Personalized devotional** (opt in): reads your recent journal answers, notices themes, and has the AI choose one real KJV verse from a vetted candidate list, with a short reflection and a question. See what it learned in the Journal tab, remove any theme, or turn it off to forget everything. With no journal answers (or answers that are only nonsense), the verse is chosen completely at random from the whole Bible. Journal text is sent to the configured AI for that one request, and that request is never stored. If that AI is an online service, it goes to that service.
- **Highlights**: tap any verse in the reader and pick a colour. Highlights stay in your browser, or your account when signed in, and are listed in the Journal tab.
- **Reading plans and progress**: eight plans, from seven days to the whole Bible in a year (`app/plans.py`). A chapter is ticked when someone reaches its end or taps Mark as read, and a plan day is done once its chapters are. The page also shows the week against a goal (four days unless changed, and nothing resets after a missed day) and every book's progress (`static/study.js`).
- **Memorize**: learn a verse in four short steps, with more words hidden each time. It comes back after 1, 3, 7, 14, 30, 60 and 120 days as long as it is known. When a verse is due, the question-of-the-day notification asks for it instead.
- **Dictionary**: tap any word in the reader for what it means, who a person was or where a place is, and the Hebrew or Greek behind it in that verse. The Words button beside Aa turns this on and off (off at first, because a tap underlines the verse; kept in that browser). While it is on, a verse's number underlines it. The Dictionary page has search, A to Z, old words, and people and places. Short meanings written for this app are in `words/plain.txt`; after changing them run `python build_dictionary.py`, then `python build_db.py`. No AI.
- **Underlining and sending verses**: tap a verse in the reader to underline it, and again to take the line away. Lines clear when they leave the chapter, and nothing about them is saved. Several underlined verses can be coloured, copied, shared to another app or sent to a friend together, in the words on screen for the public-domain Bibles (KJV, BSB, BBE, WEB) and in the KJV's for the others, whose publishers limit copying (`static/underline.js`).
- **Words, notes, sharing**: with one verse underlined, its tools show what its old words mean, the Hebrew or Greek behind it and every other verse with that word (`app/words.py`, no AI), to write a private note, or to share it as a picture drawn on the device.
- **Community**: share a testimony or a prayer request, and tap "I prayed" on someone else's. Every post is reviewed before anyone sees it: simple rules turn back links and contact details, then the AI approves it, denies it, or sends it to the admin. With no AI configured, every post waits for the admin. Denied posts are never saved.
- **Friends** (signed in): add people with an invite link (good for a week, with a message that suits the sender's reading and that they can change; `/usage` shows how many friends join from each) or a friend code, then send verses with a short note, challenge each other at trivia, read a plan or learn a verse side by side, ask for prayer, cheer each other on, and make small private groups. Friends see the name someone picked, never their email address. Anyone can remove or block anyone. Scripture in a message opens the Bible at that verse, in the version it was sent in; references people type become links too. Two friends can also **chat**: only they can read it, one can report a message to the owner, and reports wait in Community's Admin box, which can also send the owner's own devices a notification, where the owner can delete the message or stop someone writing (`app/messages.py`). Links, phone numbers and email addresses are turned back (`app/friends.py`, `static/friends.js`).
- **Profile pictures** (signed in): choose a picture, then drag, zoom and turn it inside a circle. Only the cropped square leaves the browser, and the server draws it again at 320 pixels, so a photo's location is never kept. Only friends see it; one can report it, and the owner can take it down in the Admin box (`app/pictures.py`, `static/picture.js`).
- **Listen together**: friends open a chapter and every device starts each verse at the same moment, read by a real person, with the words on screen (`app/listen.py`, `static/listen.js`). Rooms live in memory, so the site must run as one process (it does), and a restart closes them.
- **Accounts** (optional): sign in with Google or a code sent by email, with no password, and your journal, highlights, notes, reading progress, saved verses and previous questions follow you to every device. Signed out, everything stays in the browser as before. Signing out clears the device; deleting the account erases everything saved in it.
- **Stories**: 25 well-known Bible stories as cards with famous paintings and photos, each opening the reader where the story begins.
- **Feature library**: on Home, a square for everything in the More menu, each with a small moving picture of what it does. The squares are copied from the menu, so a new item appears by itself; draw its picture in `static/library.js`. Ask sits near the top of Home, with questions to try.
- **Open Bible**: Home opens on the Bible itself, at the last chapter and verse read in this browser, or Genesis 1 for someone new (`drawOpen` in `static/index.html`). It always shows the KJV.
- **Picture Book**: three stories (Creation, Noah, the birth of Jesus) told in the app's own KJV text beside paintings and photos that slowly move. Pages are in `static/picturebook-stories.js`; the pictures, and those on the Stories cards, are in `static/stories/` with their sources in `CREDITS.md`.
- **Home Screen**: added to a phone's Home Screen, the site opens full screen like an app. Phone visitors are invited to do that at the top of Home, with steps for their phone; it is also under More. Home shows one invitation at a time, so this one waits for the notifications pop-up and the tour offer.
- **Reviews and ideas**: under More, people can rate the app, write a review and say what they would like added. Only the owner can read them, on `/usage`. A notification asks for one every Saturday at 5 PM, on each person's own clock.
- **Question of the day**: on the Trivia page and as an afternoon notification. Days take turns between the trivia bank and finishing a recent verse of the day, which comes back after 1, 3 and 11 days (`app/learn.py`).
- **Encouragement**: a notification with a motivating scripture one day and a well-known saying the next, once a day at a random daytime hour on each person's clock. A scripture opens in the Bible. A saying opens Ask, with a hand-matched scripture and how it reflects the saying (`app/inspire.py`).
- **Notifications**: a daily verse, the question of the day, community news and a reading reminder, each at an hour the person picks, and news from friends the moment it happens, on devices where they are signed in. The reminder names the chapter they are in and their days in a row, which only their device knows. After a week away, questions, encouragement and community news stop and the reminder comes once a week, and the Saturday ask for a review, which can be turned off. A pop-up offers them once, soon after someone enters; they are also under More.
- **App updates**: the account page has a button that brings in the newest version, so an app opened from the Home Screen never has to be closed or added again (`static/update.js`). Anyone with the app open when a new version goes live also gets a pop-up, "Update now" or "Later", once per version and never while they are listening, typing or in the tour. A changed app name or icon is the exception: phones keep those from when it was added.
- **Light and dark mode**: the site follows the device until someone taps the sun or moon in the top bar. The choice stays in that browser (`static/theme.js`).
- **Welcome survey**: someone's first visit opens two short questions: which books of the Bible they have read, and what their goals are. It can be skipped, and answers can be changed under More. They are kept in that browser (`survey` in local storage), and `/usage` shows how many people chose each one. A goal someone types is counted but its words are never sent. On that visit the notifications pop-up waits (`static/survey.js`).
- **Tour**: a walk through every feature on the real pages, where people try each one as they go: only the lit part can be tapped, "Show me" does it for them, and practice highlights and questions are cleared. The personal devotional is the one thing they can turn on there and keep. If they leave part-way, the tour offers to continue from that stop, start over or jump to a part (the place is kept in the browser). Home offers it on each visit until someone takes it or ticks "Don't ask again"; it is also under More and in the footer, and `/?tour=1` links straight to it. Add a stop in `static/tour.js` when you add a feature.
- **Time and usage** (owner only): `/usage` shows how long people spend in the app and what they use most, including how many people open each animated story and tap notifications. It asks for `ADMIN_KEY`, and is linked from the Admin box in Community. Only daily totals are kept, with nothing about who anyone is. Visitors can opt out on the privacy page.
- **Read aloud by real people**: Listen reads whole chapters (with "keep going to the next chapter"), the verse of the day, devotional verses and the picture book. Michael Armenta reads the KJV, Bob Souer or Barry Hays the Berean, and David Williams the World English Bible. The recordings are in the public domain and stream from openbible.com and the Internet Archive, and the page lights up each verse (`static/voices.js`, `voices/v1/times/`). Choose who reads from Aa in the reader or More.
- **Spare voice**: what nobody has recorded (the daily prayer, the Bible in Basic English, ten KJV chapters), or a recording that can't be reached, is read by one computer voice, Storyteller, made on the visitor's device (`static/spare.js`, `static/voices/worker.js`). Browsers download its files, 85 MB, from `voices/` on GitHub once, the first time it is needed, so the repository has to stay public.
- **Quotes come from the database, never from the AI.** The AI points at a verse and the app inserts its exact KJV text, so wording can\u2019t be changed or invented. Anything the AI cites that was not retrieved is flagged.
- **Daily AI ceiling:** `AI_DAILY_LIMIT` (default 300 requests/day) keeps a busy day from using up a free allowance; past it the app falls back to showing verses.
- Works without an API key (chat falls back to showing the best-matching verses).

## How it works
```
Browser --> FastAPI --> SQLite (verses + FTS5 index)
                  \--> Claude API (only when you ask a question, and only given retrieved verses)
```
| Piece | Where | Idea |
|---|---|---|
| Database build | `build_db.py` | One row per verse; FTS5 full-text index |
| Safe search | `app/search.py` | User text is rebuilt into a valid FTS5 query so it can't crash or inject |
| Retrieval + chat | `app/chat.py` | BM25-ranked retrieval, grounded prompt, citation verification |
| API | `app/main.py` | `/api/search`, `/api/chapter/{book}/{n}`, `/api/books`, `/api/chat` |
| Accounts | `app/accounts.py`, `static/account.js` | Neon Auth proves who you are; the app keeps its own session and merges devices |
| Translations | `app/translations.py`, `bibles/` | Serves the BSB, BBE and WEB, and fetches the ESV, NLT and NIV from their official services, within their terms |
| Words of a verse | `app/words.py`, `build_words.py`, `words/` | Strong's numbers and dictionaries, prepared once and kept in the repository |
| Dictionary | `app/dictionary.py`, `static/dictionary.js`, `build_dictionary.py`, `words/plain.txt` | Easton's, Smith's and Hitchcock's Bible dictionaries and WordNet, prepared once and kept in the repository |
| Plans, memorizing, notes, sharing | `static/study.js`, `app/plans.py` | Kept in the browser first, then in the account |
| Friends, chats, listening together | `app/friends.py`, `app/messages.py`, `app/listen.py`, `static/friends.js`, `static/listen.js` | Every read checks friendship or membership; a live connection (WebSocket) keeps listeners in time |
| Notifications | `app/push.py`, `static/notify.js`, `static/sw.js`, `clock/` | Each device picks its hours; an outside clock wakes the site hourly |
| Reviews and ideas | `app/feedback.py`, `static/feedback.js` | Private messages to the owner, never sent to an AI |
| Reading aloud | `static/voices.js`, `static/spare.js`, `static/voices/`, `voices/` | Streamed recordings; a small speech model in a worker for the rest |
| Time and usage | `app/usage.py`, `static/usage.js`, `static/usage.html` | Browsers send seconds per page; the server keeps one row per day and item. A new page needs its name in `PAGES`, a new picture book in `BOOKS` |
| Tour | `static/tour.js` | A list of stops, each pointing at a real part of a page |
| UI | `static/index.html` | Single page, no build step |

## Run it
```bash
python -m venv .venv && source .venv/bin/activate   # Windows: .venv\Scripts\activate
pip install -r requirements.txt
python build_db.py                                  # downloads the KJV, builds data/bible.db
# optional: turn on AI answers (see "Free AI options" below)
uvicorn app.main:app --reload                       # open http://127.0.0.1:8000
pytest
```

## Free AI options (no subscription)
Chat works with any OpenAI-compatible provider; set three environment variables:

| Provider | `LLM_BASE_URL` | `LLM_MODEL` | Notes |
|---|---|---|---|
| Ollama (runs on your computer) | set `LLM_PROVIDER=ollama` instead | `llama3.1:8b` | Truly free, private, no limits. Run `ollama pull llama3.1:8b` first |
| Groq (hosted) | `https://api.groq.com/openai/v1` | `openai/gpt-oss-120b` (or `openai/gpt-oss-20b`) | Free tier, no card; set `LLM_API_KEY`. Groq retired its Llama 3.x models in Aug 2026 and model names change, so check console.groq.com/docs/models |
| OpenRouter | `https://openrouter.ai/api/v1` | any model ending in `:free` | Free models, daily request caps |
| Google Gemini | `https://generativelanguage.googleapis.com/v1beta/openai/` | a Flash model | Free tier in AI Studio |

Or set `ANTHROPIC_API_KEY` to use Claude. With nothing set, chat still returns the best-matching verses.

## Check your AI model
`python eval_chat.py` asks 10 sample questions and reports invented citations and misquoted verses, so you can compare models (Ollama vs Groq, etc.) before launch. `--dry-run` shows the report format without any AI.

## Share it / deploy
- **Same Wi-Fi:** `uvicorn app.main:app --host 0.0.0.0`, then open `http://<your-computer-ip>:8000` on another device (find the IP with `ipconfig`; allow the Windows Firewall prompt). Works only while your computer is on.
- **Public on the internet:** push the project to GitHub and deploy the included `Dockerfile` on a host such as Render (set the service type to Docker). The image builds the Bible database itself.
  Set these environment variables on the host (never commit keys to GitHub): `LLM_BASE_URL`, `LLM_API_KEY`, `LLM_MODEL`. Ollama cannot run on a small free server, so use a hosted option from the table above (for example Groq). Without them, everything except AI answers still works.
- **Community settings:** set `ADMIN_KEY` (12+ characters, keep it secret) to turn on the Admin link at the bottom of the Community tab, where you approve or delete posts. Shared posts are saved in `data/community.db` by default, which a host without a persistent disk wipes on every redeploy. Set `DATABASE_URL` to a Postgres address (for example a free Supabase project's connection string) and posts are kept there instead.
- **Accounts settings:** accounts are off until `NEON_AUTH_URL` is set.
  1. In your Neon project, turn on Better Auth for the branch that `DATABASE_URL` points to, set the application name, and require email verification.
  2. Add your site's address (for example `https://your-app.onrender.com`) as a trusted domain, then turn off "Allow Localhost".
  3. Set `NEON_AUTH_URL` on the host to the Auth URL Neon shows. On Render the site knows its own address; elsewhere, or with your own domain, also set `SITE_URL`.
  4. Before opening it to the public, replace two of Neon's test-only defaults in its Better Auth settings: add your own Google client ID and secret (redirect address: `<NEON_AUTH_URL>/callback/google`), and your own email sender (SMTP).
- **Translation settings:** each one is off until its key is set, and removing the key takes it off the site again.
  - `ESV_API_KEY`: a free key from https://api.esv.org. The site must be free to use and not mainly sell something.
  - `API_BIBLE_KEY`: turns on the NLT. A free, non-commercial Starter key from https://api.bible, with the New Living Translation picked as one of its copyrighted Bibles. No ads, sales, subscriptions or sponsorships, and the text may not be given to an AI. 5,000 requests a month; the app keeps each chapter for 14 days in its database, so it stays under that. Listen may read it, but only with voices that run on the reader's device (section 9.10 of API.Bible's terms). The app finds the NLT's id by itself; `NLT_BIBLE_ID` overrides it.
  - `NIV_PERMISSION=yes`: also turns on the NIV, with the same key. **Only set it once Biblica has agreed in writing:** its free licence is only for sites with no AI features at all (https://www.biblica.com/permissions/), and this site has some. `NIV_BIBLE_ID` overrides the built-in id if API.Bible changes it.
  - If the site ever earns money, remove both keys first and ask the publishers about a licence.
- **Notifications settings:** nothing to set on the host, but two things matter.
  1. Sign-ups and the site's signing key live in the database, so set `DATABASE_URL`. If the database is wiped, everyone has to turn notifications on again.
  2. A free host sleeps when nobody visits, so something outside must send `POST /api/push/send` to the site every hour, on the hour. `clock/index.mjs` does that as a Neon Function with an hourly schedule trigger (`0 * * * *`) and `SITE_URL` set to the site's address. Neon Functions only run in some regions, so it can sit in its own small project. Any other scheduler that can wait two minutes for the site to wake works too. Calling it more often is harmless.
  On iPhone and iPad (iOS 16.4+) people must first add the site to their Home Screen; the page explains how.
- Chat and personalization are rate-limited to 10 requests/minute per visitor. Without an account, a visitor's journal and saved verses live only in their own browser. With one, they are also in your database.

## Roadmap
More translations (WEB, GOD'S WORD if permission is given), topical index

## Text source
KJV (public domain) via github.com/thiagobodruk/bible. Berean Standard Bible (public domain since April 30, 2023), Bible in Basic English (public domain in the United States) and World English Bible (public domain; the name is a trademark) via ebible.org; `build_bibles.py` makes the files in `bibles/` from them. Words: the KJV with Strong's numbers from eBible.org and CrossWire (public domain), and Strong's dictionaries prepared by Open Scriptures (CC-BY-SA), so `words/meanings.json.gz` is CC-BY-SA too. Dictionary: Easton (1897), Smith (1863) and Hitchcock (1874), public domain, and WordNet 3.1, Copyright 2011 by Princeton University, under the WordNet license (`words/WORDNET-LICENSE`).
