"""Search + lookup logic. No web code in here, so it is easy to test."""
import os
import re
import sqlite3
from pathlib import Path
from urllib.parse import quote

DB_PATH = Path(os.environ.get("BIBLE_DB", Path(__file__).parent.parent / "data" / "bible.db"))

# FTS5 has its own query language. Raw user input like  God's  or  "faith  would
# crash it, so we never pass user text straight in. We rebuild a safe query instead.
WORD = r"[A-Za-z0-9\u00C0-\uFFFF]+"
TOKEN_RE = re.compile(rf'"([^"]*)"|({WORD}\*?)')
OPERATORS = {"AND", "OR", "NOT"}


def connect() -> sqlite3.Connection:
    """Read-only connection: the web app can never modify the Bible."""
    con = sqlite3.connect(f"file:{DB_PATH}?mode=ro", uri=True, check_same_thread=False)
    con.row_factory = sqlite3.Row
    return con


def build_fts_query(user_text: str) -> str:
    """Turn what a person typed into a safe FTS5 query.

    god              -> "god"
    faith works      -> "faith" "works"        (both words must appear)
    faith OR works   -> "faith" OR "works"
    "in the beginning" -> "in the beginning"   (exact phrase)
    lov*             -> "lov"*                 (prefix: love, loved, loveth...)
    """
    user_text = re.sub(r"['\u2019]s\b", "", user_text)  # God's -> God
    parts: list[str] = []
    for m in TOKEN_RE.finditer(user_text):
        phrase, word = m.groups()
        if phrase is not None:
            words = re.findall(WORD, phrase)
            if words:
                parts.append('"' + " ".join(words) + '"')
        elif word in OPERATORS:
            parts.append(word)
        elif word.endswith("*"):
            parts.append(f'"{word[:-1]}"*')
        else:
            parts.append(f'"{word}"')

    # Operators are only valid between two search terms; drop stray ones.
    cleaned: list[str] = []
    for p in parts:
        if p in OPERATORS and (not cleaned or cleaned[-1] in OPERATORS):
            continue
        cleaned.append(p)
    while cleaned and cleaned[-1] in OPERATORS:
        cleaned.pop()
    return " ".join(cleaned)


def verse_link(book: str, chapter: int, verse: int) -> str:
    return f"/read/{quote(book)}/{chapter}#verse-{verse}"


def _verse_dict(row, highlighted: str | None = None) -> dict:
    d = {
        "reference": f"{row['name']} {row['chapter']}:{row['verse']}",
        "book": row["name"],
        "chapter": row["chapter"],
        "verse": row["verse"],
        "text": row["text"],
        "link": verse_link(row["name"], row["chapter"], row["verse"]),
    }
    if highlighted is not None:
        d["highlighted"] = highlighted  # matched words wrapped in ⟦ ⟧
    return d


# What people write for a book, besides its name or the start of it ("gen", "philip").
SHORT = {"gn": "Genesis", "ex": "Exodus", "lv": "Leviticus", "nm": "Numbers", "dt": "Deuteronomy", "jdg": "Judges", "jgs": "Judges",
         "jb": "Job", "ps": "Psalms", "pss": "Psalms", "psm": "Psalms", "pr": "Proverbs", "prv": "Proverbs", "qoheleth": "Ecclesiastes",
         "song of songs": "Song of Solomon", "songs": "Song of Solomon", "sos": "Song of Solomon", "canticles": "Song of Solomon",
         "is": "Isaiah", "jr": "Jeremiah", "ezk": "Ezekiel", "dn": "Daniel", "hb": "Habakkuk", "zec": "Zechariah",
         "mt": "Matthew", "mk": "Mark", "mrk": "Mark", "lk": "Luke", "jn": "John", "jhn": "John", "rm": "Romans", "phil": "Philippians", "php": "Philippians",
         "phlm": "Philemon", "phm": "Philemon", "jas": "James", "jms": "James", "rv": "Revelation", "revelations": "Revelation", "apocalypse": "Revelation",
         "sm": "Samuel", "kgs": "Kings", "thes": "Thessalonians", "tm": "Timothy", "pt": "Peter"}
NUMBERED = {"i": "1", "ii": "2", "iii": "3", "first": "1", "second": "2", "third": "3", "1st": "1", "2nd": "2", "3rd": "3"}
PLACE_RE = re.compile(r"^(?:(1st|2nd|3rd|[1-3]|i{1,3}(?= )|first|second|third)\s*)?([a-z]+(?: [a-z]+)*)"
                      r"(?: ?(\d{1,3})(?:(?: ?: ?| )(\d{1,3}))?(?: ?- ?\d{1,3}(?: ?: ?\d{1,3})?)?)?$")


def find_book(names: list[str], number: str | None, word: str, starts: bool) -> str | None:
    """The book someone means. `starts`: also accept the start of a name, if only one book begins that way."""
    lead = f"{NUMBERED.get(number, number)} " if number else ""
    full = (lead + SHORT.get(word, word)).lower()
    for n in names:
        if n.lower() == full:
            return n
    fits = [n for n in names if n.lower().startswith(full)] if starts and len(word) >= 2 else []
    return fits[0] if len(fits) == 1 else None


def find_passage(con, q: str) -> dict | None:
    """The place in the Bible that was typed instead of words to look for: 'John 3:16', 'psalm 23', '1 cor 13', 'Ruth'.
    None if it isn't one, or there is no such chapter or verse."""
    text = re.sub(r"[\u2010-\u2015\u2212]", "-", q.lower().replace(".", " "))
    text = re.sub(r"\b(?:chapter|verses?)\b", " ", text).replace(",", " ")
    m = PLACE_RE.match(" ".join(text.split()))
    if not m:
        return None
    number, word, chapter, verse = m.groups()
    book = find_book([b["name"] for b in list_books(con)], number, word, starts=chapter is not None)
    if not book:
        return None
    ch, v = int(chapter or 1), int(verse or 1)
    row = con.execute(
        """SELECT b.name, v.chapter, v.verse, v.text FROM verses v JOIN books b ON b.id = v.book_id
           WHERE b.name = ? AND v.chapter = ? AND v.verse = ?""", (book, ch, v)).fetchone()
    if not row:
        return None
    return {"reference": f"{book} {ch}:{v}" if verse else f"{book} {ch}" if chapter else book, "text": row["text"],
            "link": verse_link(book, ch, v) if verse else f"/read/{quote(book)}/{ch}",
            "exact": chapter is not None}     # a book's name alone may just be a word to look for: Job, Mark, Acts


def search_verses(con, q: str, page: int = 1, per_page: int = 25, sort: str = "bible") -> dict:
    per_page = max(1, min(per_page, 100))
    page = max(1, page)
    fts = build_fts_query(q)
    empty = {"query": q, "total": 0, "page": page, "per_page": per_page, "pages": 0, "results": [], "passage": find_passage(con, q)}
    if not fts:
        return empty

    total = con.execute(
        "SELECT COUNT(*) FROM verses_fts WHERE verses_fts MATCH ?", (fts,)
    ).fetchone()[0]
    order = "v.id" if sort == "bible" else "bm25(verses_fts)"
    rows = con.execute(
        f"""SELECT b.name, v.chapter, v.verse, v.text,
                   highlight(verses_fts, 0, '⟦', '⟧') AS hl
            FROM verses_fts
            JOIN verses v ON v.id = verses_fts.rowid
            JOIN books  b ON b.id = v.book_id
            WHERE verses_fts MATCH ?
            ORDER BY {order}
            LIMIT ? OFFSET ?""",
        (fts, per_page, (page - 1) * per_page),
    ).fetchall()
    return {
        **empty,
        "total": total,
        "pages": -(-total // per_page),
        "results": [_verse_dict(r, r["hl"]) for r in rows],
    }


def list_books(con) -> list[dict]:
    rows = con.execute(
        """SELECT b.id, b.name, MAX(v.chapter) AS chapters
           FROM books b JOIN verses v ON v.book_id = b.id
           GROUP BY b.id ORDER BY b.id"""
    ).fetchall()
    return [{"id": r["id"], "name": r["name"], "chapters": r["chapters"]} for r in rows]


def resolve_book(con, name: str):
    return con.execute(
        "SELECT id, name FROM books WHERE lower(name) = lower(?) OR lower(abbrev) = lower(?)",
        (name, name),
    ).fetchone()


def get_chapter(con, book_name: str, chapter: int) -> dict | None:
    book = resolve_book(con, book_name)
    if not book:
        return None
    rows = con.execute(
        "SELECT verse, text FROM verses WHERE book_id = ? AND chapter = ? ORDER BY verse",
        (book["id"], chapter),
    ).fetchall()
    if not rows:
        return None

    last = {b["id"]: b for b in list_books(con)}

    def prev_next(bid: int, ch: int):
        prev = next_ = None
        if ch > 1:
            prev = {"book": last[bid]["name"], "chapter": ch - 1}
        elif bid > 1:
            prev = {"book": last[bid - 1]["name"], "chapter": last[bid - 1]["chapters"]}
        if ch < last[bid]["chapters"]:
            next_ = {"book": last[bid]["name"], "chapter": ch + 1}
        elif bid < len(last):
            next_ = {"book": last[bid + 1]["name"], "chapter": 1}
        return prev, next_

    prev, next_ = prev_next(book["id"], chapter)
    return {
        "book": book["name"],
        "chapter": chapter,
        "chapters_in_book": last[book["id"]]["chapters"],
        "verses": [{"verse": r["verse"], "text": r["text"]} for r in rows],
        "prev": prev,
        "next": next_,
    }
