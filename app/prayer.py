"""Prayer for today: one short prayer a day, written by the AI from the verse of the day.

  ONE A DAY     the first visitor of the day has it written; it is saved, and everyone else gets that same prayer.
                So it costs one AI request a day, however many people visit.
  THE AI SEES   the verse of the day and nothing else. Nothing about the visitor is sent.
  CHECKED       a prayer is not Scripture, so one that quotes, names a verse, or was cut short is not used.
  NO AI         a prayer from READY is shown instead. It isn't saved, so the AI gets another chance after RETRY.
"""
import re
import threading
import time
from datetime import date

from . import db, home
from .llm import log_failure

RETRY = 600       # seconds to leave the AI alone after it fails
PATIENCE = 8      # seconds one visitor waits while another visitor's request has today's prayer written

db.register("""CREATE TABLE IF NOT EXISTS daily_prayer (
    day       TEXT PRIMARY KEY,
    reference TEXT NOT NULL,          -- the verse it was written from
    text      TEXT NOT NULL
)""")

PROMPT = """You write the prayer of the day for a King James Bible app. You get today's verse. Write one prayer that many \
different people could pray as their own.
- 60 to 100 words, in one paragraph, in plain, warm, modern English. No "thee" or "thou".
- Speak to God as "we" and "us". Thank Him for what the verse shows, then ask for help living it today.
- Stay with what this verse says. Do not quote it or any other verse, do not name a book, chapter or verse, and do not \
use quotation marks.
- Promise nothing the verse does not promise, such as healing, money or success. Do not mention politics, news or \
one denomination's teaching.
- End with: In Jesus' name, amen.
Reply with the prayer only: no title, no notes, no formatting."""

READY = [
    "Father, thank You for this new day and for Your word that meets us in it. Quiet our hearts so we can hear You. Where we "
    "are worried, give us peace. Where we are tired, give us strength. Help us to be patient and kind with the people we meet, "
    "and to remember that You are near in every hour. In Jesus' name, amen.",
    "Lord, thank You for Your love, which does not depend on how well we have done. Forgive us where we have fallen short, and "
    "help us forgive those who have hurt us. Teach us to trust You with what we cannot see, and to do the next right thing "
    "with a willing heart. In Jesus' name, amen.",
    "Heavenly Father, thank You for caring about the small things as well as the great ones. We bring You what is on our minds "
    "today. Give us wisdom for each choice, courage for what is hard, and eyes to notice someone who needs encouragement. "
    "Let what we say and do honour You. In Jesus' name, amen.",
    "God, thank You for being patient with us. Slow us down today. Help us to listen before we speak, to be thankful before we "
    "complain, and to pray before we worry. Be with those who are lonely, sick or grieving, and show us how we can care for "
    "them. In Jesus' name, amen.",
    "Father, thank You that we can come to You just as we are. Search our hearts and make them clean. Let Your word take root "
    "in us and shape how we live, not only what we know. Keep us faithful in the quiet things that nobody else sees. In "
    "Jesus' name, amen.",
]


def tidy(raw: str) -> str | None:
    """The prayer ready to show, or None when it can't be used."""
    text = " ".join(raw.replace("\u2019", "'").replace("*", "").split())
    words = len(text.split())
    if not 30 <= words <= 160 or not re.search(r"\bamen[.!]?$", text, re.I):
        return None
    if re.search(r"[\"\u201c\u201d<>\[\]]|\d", text):      # quoted words, markup, or a verse number
        return None
    return text


def _saved(day: str, reference: str) -> str | None:
    rows = db.run("SELECT text FROM daily_prayer WHERE day = ? AND reference = ?", (day, reference))
    return rows[0][0] if rows else None


_writing = threading.Lock()
_wait = {"until": 0.0}


def _write(day: str, verse: dict, get_llm) -> str | None:
    if not _writing.acquire(timeout=PATIENCE):
        return None
    try:
        text = _saved(day, verse["reference"])      # someone else's request may have just finished it
        if text or time.time() < _wait["until"]:
            return text
        _wait["until"] = time.time() + RETRY        # taken back below if this works
        llm = get_llm()
        if llm is None:
            return None
        text = tidy(llm.complete(PROMPT, [{"role": "user", "content": f"[{verse['reference']}] {verse['text']}"}], max_tokens=300))
        if not text:
            return None
        db.run("""INSERT INTO daily_prayer (day, reference, text) VALUES (?, ?, ?)
                  ON CONFLICT (day) DO UPDATE SET reference = excluded.reference, text = excluded.text""",
               (day, verse["reference"], text))
        _wait["until"] = 0.0
        return text
    finally:
        _writing.release()


def today(con, get_llm) -> dict:
    """`get_llm` is only called when a prayer has to be written, because each call counts toward the daily AI limit."""
    now = date.today()
    verse = home.daily(con)
    text = None
    try:
        text = _saved(now.isoformat(), verse["reference"]) or _write(now.isoformat(), verse, get_llm)
    except Exception as e:                          # the AI or the database is unavailable
        log_failure(e)
    return {"mode": "ai" if text else "ready", "text": text or READY[now.toordinal() % len(READY)],
            "reference": verse["reference"]}
