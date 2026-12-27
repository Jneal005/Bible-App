# Scripture: KJV Search & Study

Search every verse by word, read any chapter, and ask questions answered **only from the text of the King James Bible**.

## Features
- **Instant word search**: type `God` and see all 3,892 verses, matched words highlighted, each linking straight to its place in the text. Also supports `"exact phrases"`, `faith OR works`, and `lov*` prefixes.
- **Reader**: browse any chapter, with deep links like `/read/John/3#verse-16`.
- **Ask**: a chat that retrieves relevant verses first, then has Claude answer using only those verses. Every citation is checked against the retrieved text, and anything unverifiable is flagged.
- **Script Relate** (related scripture): start from a verse or a saying ("Ask, and it shall be given you") and see the passages that belong with it, such as asking in faith and asking according to God's will. The passages come from OpenBible.info's cross-references (CC-BY), loaded into SQLite by `build_db.py`; the AI only sorts them under headings, and every verse shown is the app's own KJV text. Without AI you get the same passages as one list. Tap a verse in the reader and choose "Related verses" to start from it.
- **Previous questions**: every question you ask is saved in your browser with its answer. Ask it again and the earlier answers are kept as versions you can step through.
- **Home**: verse of the day at the top, topic buttons (Peace, Strength, Hope...) below it with their own random verse. Click any verse to start the **Daily Devotional**.
- **Daily Devotional**: Read (with the surrounding passage), Understand, Apply, then optional follow-up questions.
- **Journal**: answers are saved in your browser, can be edited any time, and every earlier version is kept with a restore button.
- **Personalized devotional** (opt in): reads your recent journal answers, notices themes, and has the AI choose one real KJV verse from a vetted candidate list, with a short reflection and a question. See what it learned in the Journal tab, remove any theme, or turn it off to forget everything. With no journal answers (or answers that are only nonsense), the verse is chosen completely at random from the whole Bible. Journal text is sent to the configured AI for that one request and is never stored by the server. If that AI is an online service, it goes to that service.
- **Highlights**: tap any verse in the reader and pick a colour. Highlights stay in your browser and are listed in the Journal tab.
- **Community**: share a testimony or a prayer request, and tap "I prayed" on someone else's. Every post is reviewed before anyone sees it: simple rules turn back links and contact details, then the AI approves it, denies it, or sends it to the admin. With no AI configured, every post waits for the admin. Denied posts are never saved.
- **Stories**: 25 well-known Bible stories as animated postcards, each opening the reader where the story begins.
- **Picture Book**: three illustrated, animated stories (Creation, Noah, the birth of Jesus) told in the app's own KJV text. The art is drawn in code (`static/picturebook-art.js`); add a story in `static/picturebook-stories.js`.
- **Read aloud**: the verse of the day, any devotional verse, or whole chapters (with "keep going to the next chapter"), using the browser's built-in voices.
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
- Chat and personalization are rate-limited to 10 requests/minute per visitor. Each visitor's journal and saved verses live in their own browser, not on your server.

## Roadmap
Cross-references, more translations (WEB), bookmarks and notes, reading plans, topical index, accounts

## Text source
KJV (public domain) via github.com/thiagobodruk/bible.
