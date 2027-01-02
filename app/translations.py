"""Other translations for the reader.

  BSB, BBE, WEB   in the app's own database, like the KJV. Public domain, so they are always on, can be read aloud, and
                  can be what Ask answers from (`ask`).

The others are copyrighted, so their text is never part of this app: it is fetched from the publisher's official
service, shown with the notice they require, and never used for anything but reading.

  ESV   api.esv.org (Crossway).   On when ESV_API_KEY is set.
  NLT   rest.api.bible (API.Bible). On when API_BIBLE_KEY is set.
  NIV   rest.api.bible (API.Bible). On when API_BIBLE_KEY is set and NIV_PERMISSION=yes, which means Biblica has agreed in
        writing: its free licence is only for sites with no AI features, and this one has some.

Remove a key and that translation disappears from the site, along with any copy kept in the database.

House rules for these that come from their licences (see README):
  - never give this text to an AI: chat, explanations, devotionals and highlights all stay on the KJV
  - read-aloud: never the ESV or NIV. The NLT may be (API.Bible's terms, 9.10), a chapter at a time, with no sound kept and
    only by voices that work on the reader's own device (`on_device`), so no outside service is sent the text
  - ESV: nothing is stored, and no page shows more than half of a book (short books come in parts)
  - NLT and NIV: kept copies are refreshed well inside 30 days, and every view is reported with the service's own token
  - all: only while the site is free, with no ads or sales
"""
import json
import os
import re
import sqlite3
import time

import httpx

from . import db
from .llm import log
from .search import resolve_book

ESV_URL = "https://api.esv.org/v3/passage/text/"
API_BIBLE = "https://rest.api.bible/v1/bibles"
NIV_BIBLE = "78a9f6124f344018-01"                  # API.Bible's id for the NIV (2011); NIV_BIBLE_ID overrides it
FRESH, KEEP = 14 * 86400, 29 * 86400               # refetch after 14 days; never show a copy older than 29

INFO = {
    "BSB": {
        "id": "BSB", "name": "Berean Standard Bible", "env": None, "listen": True, "ask": True,
        "notice": "The Berean Standard Bible is in the public domain.",
        "links": [["berean.bible", "https://berean.bible"]],
    },
    "BBE": {
        "id": "BBE", "name": "Bible in Basic English", "env": None, "listen": True, "ask": True,
        "notice": "The Bible in Basic English uses a small set of simple words. It is in the public domain in the United States.",
        "links": [["ebible.org", "https://ebible.org/engBBE/copyright.htm"]],
    },
    "WEB": {
        "id": "WEB", "name": "World English Bible", "env": None, "listen": True, "ask": True,
        "notice": "The World English Bible is in the public domain. Its name is a trademark of eBible.org.",
        "links": [["worldenglish.bible", "https://worldenglish.bible"]],
    },
    "ESV": {
        "id": "ESV", "name": "English Standard Version", "env": "ESV_API_KEY",
        "notice": "Scripture quotations are from the ESV® Bible (The Holy Bible, English Standard Version®), © 2001 by "
                  "Crossway, a publishing ministry of Good News Publishers. Used by permission. All rights reserved. "
                  "The ESV text may not be quoted in any publication made available to the public by a Creative Commons "
                  "license. The ESV may not be translated in whole or in part into any other language. Users may not copy "
                  "or download more than 500 verses of the ESV Bible or more than one half of any book of the ESV Bible.",
        "links": [["www.esv.org", "https://www.esv.org"]],
    },
    "NLT": {
        "id": "NLT", "name": "New Living Translation", "env": "API_BIBLE_KEY", "via": "API.Bible", "listen": True, "on_device": True,
        "notice": "Scripture quotations marked NLT are taken from the Holy Bible, New Living Translation, copyright © 1996, 2004, "
                  "2015 by Tyndale House Foundation. Used by permission of Tyndale House Publishers, Carol Stream, Illinois "
                  "60188. All rights reserved.",
        "links": [["www.tyndale.com", "https://www.tyndale.com"], ["Provided by API.Bible", "https://api.bible"]],
    },
    "NIV": {
        "id": "NIV", "name": "New International Version", "env": "API_BIBLE_KEY", "via": "API.Bible",
        "notice": "Scripture quotations marked NIV are taken from The Holy Bible, New International Version®, NIV®. "
                  "Copyright © 1973, 1978, 1984, 2011 by Biblica, Inc.® Used by permission of Biblica, Inc.® All rights "
                  "reserved worldwide. The NIV text may not be quoted in any publication made available to the public by a "
                  "Creative Commons license, and may not be translated into any other language.",
        "links": [["www.biblica.com", "https://www.biblica.com"], ["Provided by API.Bible", "https://api.bible"]],
    },
}

USFM = ("GEN EXO LEV NUM DEU JOS JDG RUT 1SA 2SA 1KI 2KI 1CH 2CH EZR NEH EST JOB PSA PRO ECC SNG ISA JER LAM EZK DAN "
        "HOS JOL AMO OBA JON MIC NAM HAB ZEP HAG ZEC MAL MAT MRK LUK JHN ACT ROM 1CO 2CO GAL EPH PHP COL 1TH 2TH 1TI "
        "2TI TIT PHM HEB JAS 1PE 2PE 1JN 2JN 3JN JUD REV").split()

db.register("""CREATE TABLE IF NOT EXISTS translation_chapters (
    version    TEXT   NOT NULL,
    chapter    TEXT   NOT NULL,
    body       TEXT   NOT NULL,
    fetched_at BIGINT NOT NULL,
    PRIMARY KEY (version, chapter)
)""")


class Unavailable(Exception):
    """The service could not give us this chapter. The reader falls back to the KJV."""


def warn(e: Exception) -> None:
    log.warning("Translation problem (%s): %s", type(e).__name__, e)


def key(version: str) -> str:
    """What switches a translation on. One that belongs to everyone needs no key."""
    if not INFO[version]["env"]:
        return "free"
    if version == "NIV" and os.environ.get("NIV_PERMISSION", "").strip().lower() != "yes":
        return ""                                  # the key alone must not bring the NIV along with the NLT
    return os.environ.get(INFO[version]["env"], "").strip()


def available() -> list[dict]:
    return [{k: v for k, v in info.items() if k != "env"} for vid, info in INFO.items() if key(vid)]


_forgotten: set[tuple[str, str]] = set()


def forget_removed() -> None:
    """When the NLT or NIV is switched off, delete the copies kept in the database (once per start is enough)."""
    for version in ("NLT", "NIV"):
        if key(version) or (db.target(), version) in _forgotten:
            continue
        try:
            db.run("DELETE FROM translation_chapters WHERE version = ?", (version,))
            _forgotten.add((db.target(), version))
        except Exception as e:                     # the database being down must not stop anyone reading
            warn(e)


def spans(con, book: dict, chapter: int) -> list[tuple[int, int]] | None:
    """The verse ranges an ESV chapter must be split into so no page shows more than half of the book.
    None means the whole chapter is fine, which is every chapter except in the six shortest cases."""
    rows = dict(con.execute("SELECT chapter, COUNT(*) FROM verses WHERE book_id = ? GROUP BY chapter", (book["id"],)).fetchall())
    if chapter not in rows:
        return None
    if book["name"] == "3 John":
        rows[1] = 15                               # the ESV numbers one more verse here than the KJV
    half = sum(rows.values()) // 2
    if rows[chapter] <= half:
        return None
    return [(a, min(a + half - 1, rows[chapter])) for a in range(1, rows[chapter] + 1, half)]


def tidy(text: str) -> str:
    return re.sub(r"\s+", " ", text).strip()


def parse_esv(passage: str) -> dict:
    """'[1] In the beginning... [2] ...' -> numbered verses. Anything before the first number (a psalm's title) is the intro."""
    bits = re.split(r"\[(\d+)\]", passage)
    return {"intro": tidy(bits[0]),
            "verses": [{"verse": int(n), "text": tidy(t)} for n, t in zip(bits[1::2], bits[2::2]) if tidy(t)]}


def parse_api_bible(content: list) -> dict:
    """API.Bible's JSON is a tree of paragraphs. Text belongs to the verse it is labelled with, or else to the last number seen."""
    found: dict[int, str] = {}
    intro: list[str] = []
    now = 0

    def walk(items):
        nonlocal now
        for it in items:
            attrs = it.get("attrs") or {}
            if it.get("name") == "verse":           # the printed number itself: note it, don't show it twice
                m = re.match(r"\d+", str(attrs.get("number", "")))
                now = int(m.group()) if m else now
            elif it.get("type") == "text":
                m = re.match(r"\w+\.\d+\.(\d+)", str(attrs.get("verseId", "")))
                now = int(m.group(1)) if m else now
                if now:
                    found[now] = found.get(now, "") + it.get("text", "")
                else:
                    intro.append(it.get("text", ""))
            else:
                walk(it.get("items") or [])

    for block in content:
        if now in found:
            found[now] += " "                       # a new paragraph or line of poetry
        walk([block])
    return {"intro": tidy(" ".join(intro)), "verses": [{"verse": n, "text": tidy(t)} for n, t in sorted(found.items()) if tidy(t)]}


def fetch(url: str, headers: dict, params: dict) -> dict:
    try:
        r = httpx.get(url, headers=headers, params=params, timeout=12)
        r.raise_for_status()
        return r.json()
    except (httpx.HTTPError, ValueError) as e:
        warn(e)
        raise Unavailable from e


def ours(con, version: str, book, chapter: int) -> dict:
    try:
        rows = con.execute(f"SELECT verse, text FROM {version.lower()} WHERE book_id = ? AND chapter = ? ORDER BY verse", (book["id"], chapter)).fetchall()
    except sqlite3.OperationalError as e:          # a database built before this one was added: run build_db.py again
        warn(e)
        raise Unavailable from e
    return {"intro": "".join(r["text"] for r in rows if not r["verse"]),
            "verses": [{"verse": r["verse"], "text": r["text"]} for r in rows if r["verse"]], "part": 1, "parts": 1}


def esv(con, book, chapter: int, part: int) -> dict:
    split = spans(con, book, chapter)
    ref, parts = f"{book['name']} {chapter}", 1
    if split:
        parts = len(split)
        part = min(part, parts)
        first, last = split[part - 1]
        ref += f":{first}-{last}" if last > first else f":{first}"
    data = fetch(ESV_URL, {"Authorization": f"Token {key('ESV')}"}, {
        "q": ref, "include-passage-references": "false", "include-footnotes": "false", "include-headings": "false",
        "include-short-copyright": "false", "include-verse-numbers": "true", "include-first-verse-numbers": "true",
        "indent-paragraphs": "0", "indent-poetry": "false"})
    out = parse_esv(" ".join(data.get("passages") or []))
    return {**out, "part": part if split else 1, "parts": parts}


_ids: dict[str, str] = {}


def bible_id(version: str) -> str:
    """API.Bible's own id for a translation. The NLT's is looked up by name among the Bibles our key may use."""
    fixed = os.environ.get(f"{version}_BIBLE_ID", "").strip() or (NIV_BIBLE if version == "NIV" else _ids.get(version))
    if fixed:
        return fixed
    for b in fetch(API_BIBLE, {"api-key": key(version)}, {"language": "eng"}).get("data") or []:
        short = {str(b.get(k) or "").upper().removeprefix("ENG") for k in ("abbreviation", "abbreviationLocal")}
        if version in short or b.get("name") == INFO[version]["name"]:
            _ids[version] = b["id"]
            return b["id"]
    log.warning("The %s is not among the Bibles this API.Bible key may use. Add it to the app there.", version)
    raise Unavailable


def api_bible(version: str, book, chapter: int) -> dict:
    where, now = f"{USFM[book['id'] - 1]}.{chapter}", int(time.time())
    kept = None
    try:
        rows = db.run("SELECT body, fetched_at FROM translation_chapters WHERE version = ? AND chapter = ?", (version, where))
        if rows and now - rows[0][1] < KEEP:
            kept = json.loads(rows[0][0])
            if now - rows[0][1] < FRESH:
                return kept
    except Exception as e:
        warn(e)
    try:
        got = fetch(f"{API_BIBLE}/{bible_id(version)}/chapters/{where}", {"api-key": key(version)}, {
            "content-type": "json", "include-titles": "false", "include-notes": "false", "include-chapter-numbers": "false",
            "include-verse-numbers": "true", "fums-version": "3"})
        content = (got.get("data") or {}).get("content")
        out = {**parse_api_bible(content if isinstance(content, list) else []), "part": 1, "parts": 1,
               "token": (got.get("meta") or {}).get("fumsToken")}
        if not out["verses"]:
            raise Unavailable
    except Unavailable:
        if kept:
            return kept
        raise
    try:
        db.run("""INSERT INTO translation_chapters (version, chapter, body, fetched_at) VALUES (?, ?, ?, ?)
                  ON CONFLICT (version, chapter) DO UPDATE SET body = excluded.body, fetched_at = excluded.fetched_at""",
               (version, where, json.dumps(out), now))
        db.run("DELETE FROM translation_chapters WHERE fetched_at < ?", (now - KEEP,))      # nobody has opened these since
    except Exception as e:
        warn(e)
    return out


def chapter(con, version: str, book_name: str, number: int, part: int = 1) -> dict | None:
    """One chapter (or one part of a very short book). None when there is no such chapter or translation."""
    book = resolve_book(con, book_name)
    if version not in INFO or not key(version) or not book:
        return None
    if not con.execute("SELECT 1 FROM verses WHERE book_id = ? AND chapter = ? LIMIT 1", (book["id"], number)).fetchone():
        return None
    if INFO[version].get("via"):
        out = api_bible(version, book, number)
    elif version == "ESV":
        out = esv(con, book, number, part)
    else:
        out = ours(con, version, book, number)
    if not out["verses"]:
        raise Unavailable
    return {"version": version, "book": book["name"], "chapter": number, **out}
