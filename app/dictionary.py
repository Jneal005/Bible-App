"""Dictionary: what any word of the King James Bible means, and who its people and places are. build_dictionary.py prepares
the entries and build_db.py loads them. A word's old meaning comes from app/words.py. No AI is involved."""
import re

from .search import SHORT, find_book, verse_link
from .words import _MEANING

BOOKS = {"easton": "Easton\u2019s Bible Dictionary, 1897", "smith": "Smith\u2019s Bible Dictionary, 1863"}
CITED = re.compile(r"\b((?:[1-3] )?[A-Z][a-z]+)\.? (\d{1,3}):(\d{1,3})")
ABBR = {"cant": "Song of Solomon", "philip": "Philippians", "philem": "Philemon", "eccles": "Ecclesiastes", "jude": "Jude"}
PER_PAGE = 120


def plain(word: str) -> str:
    """Only letters, so Beth-el, Bethel and BETHEL are found alike"""
    return re.sub(r"[^a-z]", "", word.lower().replace("\u00e6", "ae"))


def _rows(con, word: str) -> list:
    """The entry for a word written just so, or for what it is a form of"""
    found = con.execute("SELECT * FROM dictionary WHERE word = ?", (word,)).fetchall()
    forms = con.execute("SELECT d.* FROM dictionary_forms f JOIN dictionary d ON d.word = f.word WHERE f.form = ? ORDER BY f.place", (word,)).fetchall()
    return forms or found


def _find(con, word: str, start: bool) -> list:
    """A capital in the middle of a sentence marks a name (Mark, Job); at the start of one it may be either."""
    lower = word.lower()
    common = _rows(con, lower)
    if word == lower:
        return common or _rows(con, word.capitalize())
    name = _rows(con, word) or (_rows(con, word.capitalize()) if word.isupper() else [])
    if start:
        return [*common, *(n for n in name if n["word"] not in {c["word"] for c in common})]
    return name or common


def _links(con, text: str, books: list[str]) -> dict:
    """The verses a Bible dictionary points to: {"Gen. 1:1": "/read/Genesis/1#verse-1"}"""
    out = {}
    for m in CITED.finditer(text):
        number, name = (m[1].split(" ", 1) if m[1][0].isdigit() else (None, m[1]))
        key = name.lower()
        book = find_book(books, number, ABBR.get(key, SHORT.get(key, key)).lower(), starts=True)
        if book and con.execute("SELECT 1 FROM verses v JOIN books b ON b.id = v.book_id WHERE b.name = ? AND v.chapter = ? AND v.verse = ?",
                                (book, int(m[2]), int(m[3]))).fetchone():
            out[m[0]] = verse_link(book, int(m[2]), int(m[3]))
    return out


def _entry(con, row, asked: str, books: list[str]) -> dict:
    said = [s.split("\t", 1) for s in row["english"].split("\n") if s]
    if re.search(r"(eth|est|ed|ing)$", asked) and asked != row["word"]:
        said.sort(key=lambda s: s[0] != "verb")                # seeketh is something done, never a thing
    old = "" if row["word"][0].isupper() else _MEANING.get(asked.lower(), _MEANING.get(row["word"], ("", "")))[1]
    if old and any(not part for part, _ in said):
        said = []                                              # both are hand-written and say the same
    text = [p for p in row["bible"].split("\n") if p]
    title = asked.lower() if old and not text and not said and asked.lower() in _MEANING else row["word"]      # thy, rather than thee
    return {"word": title, "old": old, "english": [{"part": p, "meaning": m} for p, m in said], "name": row["name"],
            "bible": text, "source": BOOKS.get(row["source"], ""), "links": _links(con, " ".join(text), books)}


def _behind(con, word: str, reference: str) -> list[dict]:
    """The Hebrew or Greek this word stands for in one verse. Small words often have none of their own."""
    m = re.match(r"^(.+) (\d+):(\d+)$", reference)
    if not m:
        return []
    rows = con.execute("""SELECT w.english, m.code, m.word, m.sounds, m.meaning FROM words w JOIN meanings m ON m.code = w.code WHERE w.verse_id =
                          (SELECT v.id FROM verses v JOIN books b ON b.id = v.book_id WHERE b.name = ? AND v.chapter = ? AND v.verse = ?) ORDER BY w.place""",
                       (m[1], int(m[2]), int(m[3]))).fetchall()
    found = {}
    for r in rows:
        if plain(word) in [plain(w) for w in r["english"].split()]:
            found.setdefault(r["code"], {"language": "Hebrew" if r["code"][0] == "H" else "Greek", "word": r["word"], "sounds": r["sounds"], "meaning": r["meaning"]})
    return list(found.values())[:2]


def look_up(con, word: str, at: str = "", start: bool = False) -> dict | None:
    word = re.sub(r"[\u2019']s?$", "", " ".join(word.split()).strip(".,;:!?()\"\u201c\u201d"))
    if not word:
        return None
    rows = _find(con, word, start)
    if not rows:
        rows = con.execute("SELECT * FROM dictionary WHERE plain = ? ORDER BY length(english) + length(bible) DESC LIMIT 1", (plain(word),)).fetchall()
    books = [b["name"] for b in con.execute("SELECT name FROM books ORDER BY id")]
    behind = _behind(con, word, at) if at else []
    if not rows and not behind:
        return None
    return {"asked": word, "entries": [_entry(con, r, word, books) for r in rows], "behind": behind}


def browse(con, q: str = "", kind: str = "all", page: int = 1) -> dict:
    """Words in order, by how they begin. Names have a capital; `old` are those whose meaning has changed."""
    where, args = ["plain >= ? AND plain < ?"], [plain(q), plain(q) + "{"]
    if kind == "names":
        where.append("is_name = 1")
    elif kind == "old":
        where.append("is_old = 1")
    cond = " AND ".join(where)
    total = con.execute(f"SELECT COUNT(*) FROM dictionary WHERE {cond}", args).fetchone()[0]
    rows = con.execute(f"SELECT word, brief FROM dictionary WHERE {cond} ORDER BY plain, word LIMIT ? OFFSET ?", (*args, PER_PAGE, (page - 1) * PER_PAGE)).fetchall()
    form = None
    if q and page == 1 and not any(r["word"].lower() == q.lower() for r in rows):      # typed spake: offer speak
        form = next((r["word"] for r in _find(con, q.strip(), True)), None)
    return {"total": total, "more": page * PER_PAGE < total, "form": form, "words": [{"word": r["word"], "brief": r["brief"]} for r in rows]}
