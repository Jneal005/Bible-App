"""Step 1: load the KJV into SQLite and build a full-text search index.

Run:  python build_db.py
Makes: data/bible.db
"""
import json
import re
import sqlite3
import urllib.request
from pathlib import Path

DATA = Path(__file__).parent / "data"
SOURCE = DATA / "en_kjv.json"
DB_PATH = DATA / "bible.db"
SOURCE_URL = "https://raw.githubusercontent.com/thiagobodruk/bible/master/json/en_kjv.json"


def clean(text: str) -> str:
    """Some sources wrap translator-added words in {braces}. Strip the braces, keep the words."""
    return re.sub(r"[{}]", "", text).strip()


def download_if_missing():
    if not SOURCE.exists():
        DATA.mkdir(exist_ok=True)
        print("Downloading KJV text...")
        urllib.request.urlretrieve(SOURCE_URL, SOURCE)


def build():
    download_if_missing()
    # utf-8-sig handles a hidden byte-order mark some JSON files start with
    books = json.loads(SOURCE.read_text(encoding="utf-8-sig"))

    if DB_PATH.exists():
        DB_PATH.unlink()  # rebuild from scratch each run: simple and repeatable
    con = sqlite3.connect(DB_PATH)
    cur = con.cursor()

    cur.executescript(
        """
        CREATE TABLE books (
            id      INTEGER PRIMARY KEY,   -- 1 = Genesis ... 66 = Revelation
            name    TEXT NOT NULL,
            abbrev  TEXT NOT NULL
        );

        CREATE TABLE verses (
            id       INTEGER PRIMARY KEY,
            book_id  INTEGER NOT NULL REFERENCES books(id),
            chapter  INTEGER NOT NULL,
            verse    INTEGER NOT NULL,
            text     TEXT NOT NULL,
            UNIQUE (book_id, chapter, verse)
        );

        -- The search index. content='verses' means it points at the verses
        -- table instead of storing a second copy of every verse.
        CREATE VIRTUAL TABLE verses_fts USING fts5(
            text,
            content='verses',
            content_rowid='id',
            tokenize='unicode61 remove_diacritics 2'
        );
        """
    )

    verse_count = 0
    for book_id, book in enumerate(books, start=1):
        cur.execute(
            "INSERT INTO books (id, name, abbrev) VALUES (?, ?, ?)",
            (book_id, book["name"], book["abbrev"]),
        )
        for ch_num, chapter in enumerate(book["chapters"], start=1):
            for v_num, text in enumerate(chapter, start=1):
                cur.execute(
                    "INSERT INTO verses (book_id, chapter, verse, text) VALUES (?, ?, ?, ?)",
                    (book_id, ch_num, v_num, clean(text)),
                )
                verse_count += 1

    # Fill the search index from the verses table, then tidy it up
    cur.execute("INSERT INTO verses_fts (rowid, text) SELECT id, text FROM verses")
    cur.execute("INSERT INTO verses_fts (verses_fts) VALUES ('optimize')")

    con.commit()
    con.close()
    print(f"Built {DB_PATH.name}: {len(books)} books, {verse_count} verses")


if __name__ == "__main__":
    build()
