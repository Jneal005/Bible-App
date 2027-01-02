"""Step 1: load the KJV into SQLite and build a full-text search index.
Step 2: load cross-references (which verses point to which) for the Script Relate tab.
Step 3: load the Hebrew and Greek word behind each English one, for Words in the reader (files made by build_words.py).
Step 4: load the Dictionary (file made by build_dictionary.py).
Step 5: load the other public-domain Bibles, for reading and Ask (files made by build_bibles.py).

Run:  python build_db.py
Makes: data/bible.db
"""
import gzip
import json
import re
import sqlite3
import urllib.request
from collections import Counter
from pathlib import Path

DATA = Path(__file__).parent / "data"
SOURCE = DATA / "en_kjv.json"
DB_PATH = DATA / "bible.db"
BIBLES = ("bsb", "bbe", "web")
SOURCE_URL = "https://raw.githubusercontent.com/thiagobodruk/bible/master/json/en_kjv.json"

# Cross-references from OpenBible.info (CC-BY). Each line: a verse, a verse or range it relates to, and votes
# from readers on how helpful the link is, e.g.  "Matt.7.7 <tab> Jas.1.5-Jas.1.6 <tab> 64".
XREF_SOURCE = DATA / "cross_references.txt"
XREF_URL = "https://raw.githubusercontent.com/scrollmapper/bible_databases/master/sources/extras/cross_references.txt"
OSIS = """Gen Exod Lev Num Deut Josh Judg Ruth 1Sam 2Sam 1Kgs 2Kgs 1Chr 2Chr Ezra Neh Esth Job Ps Prov Eccl Song Isa Jer
Lam Ezek Dan Hos Joel Amos Obad Jonah Mic Nah Hab Zeph Hag Zech Mal Matt Mark Luke John Acts Rom 1Cor 2Cor Gal Eph
Phil Col 1Thess 2Thess 1Tim 2Tim Titus Phlm Heb Jas 1Pet 2Pet 1John 2John 3John Jude Rev""".split()   # books 1..66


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
    print(f"Built {DB_PATH.name}: {len(books)} books, {verse_count} verses")
    build_xrefs(con)
    build_words(con)
    build_dictionary(con)
    build_bibles(con)
    con.close()


def build_xrefs(con):
    """Store each link as verse ids: from one verse to a verse (or a short range, to_id..to_end).
    If the file can't be downloaded the app still works: the Script Relate tab falls back to word matching."""
    try:
        if not XREF_SOURCE.exists():
            print("Downloading cross-references...")
            urllib.request.urlretrieve(XREF_URL, XREF_SOURCE)
        lines = XREF_SOURCE.read_text(encoding="utf-8").splitlines()[1:]
    except Exception as e:
        print(f"Skipping cross-references ({type(e).__name__}: {e})")
        return
    ids = {(b, c, v): i for i, b, c, v in con.execute("SELECT id, book_id, chapter, verse FROM verses")}
    book_no = {code: n for n, code in enumerate(OSIS, start=1)}

    def verse_id(osis: str):
        book, ch, v = osis.split(".")
        return ids.get((book_no.get(book), int(ch), int(v)))

    rows = {}
    for line in lines:
        parts = line.split("\t")
        if len(parts) < 3 or int(parts[2]) <= 0:          # readers voted this link unhelpful
            continue
        start, _, end = parts[1].partition("-")
        a, b, c = verse_id(parts[0]), verse_id(start), verse_id(end or start)
        if a and b and c and a != b and 0 <= c - b <= 5:  # skip links our KJV numbering lacks, and long ranges
            rows[(a, b)] = (a, b, c, int(parts[2]))
    con.executescript("""
        DROP TABLE IF EXISTS xrefs;
        CREATE TABLE xrefs (
            from_id INTEGER NOT NULL,      -- verses.id of the verse you start from
            to_id   INTEGER NOT NULL,      -- first related verse
            to_end  INTEGER NOT NULL,      -- last related verse (same as to_id for a single verse)
            votes   INTEGER NOT NULL,      -- higher = more readers found the link helpful
            PRIMARY KEY (from_id, to_id)
        ) WITHOUT ROWID;""")
    con.executemany("INSERT INTO xrefs VALUES (?, ?, ?, ?)", rows.values())
    con.commit()
    print(f"Loaded {len(rows)} cross-references")


# Words that only hold a sentence together. Where one of these stands alone there is nothing worth looking up.
SMALL = set("""a also am an and any are art as at be been but by did do even every for from had hast hath have he her hers him his how i if in
into is it its itself let may me might mine more most my neither no nor not now o of off on one or our ours out own shall shalt she should
so such than that the thee their theirs them then there therefore these they thine this those thou though through thus thy to unto
up upon us was we were what when where which while who whom whose why will wilt with would ye yet you your""".split())


def build_words(con):
    con.executescript("""
        CREATE TABLE meanings (
            code    TEXT PRIMARY KEY,      -- Strong's number: H430, G26
            word    TEXT NOT NULL,         -- in Hebrew or Greek letters
            sounds  TEXT NOT NULL,         -- in ours
            meaning TEXT NOT NULL
        ) WITHOUT ROWID;
        CREATE TABLE words (
            verse_id INTEGER NOT NULL,     -- verses.id
            place    INTEGER NOT NULL,     -- order in the verse
            english  TEXT NOT NULL,        -- without the small words around it
            code     TEXT NOT NULL,
            PRIMARY KEY (verse_id, place)
        ) WITHOUT ROWID;""")
    folder = Path(__file__).parent / "words"
    verses, meanings = (json.loads(gzip.decompress((folder / f"{n}.json.gz").read_bytes())) for n in ("verses", "meanings"))
    ids = {f"{b}.{c}.{v}": i for i, b, c, v in con.execute("SELECT id, book_id, chapter, verse FROM verses")}
    common = Counter(w for words in verses.values() for w, _ in words[1:])      # a verse's first word has a capital whatever it is
    rows = []
    for at, words in verses.items():
        for place, (english, code) in enumerate(words):
            said = english.split()
            while said and said[0].lower() in SMALL:
                said.pop(0)
            while said and said[-1].lower() in SMALL:
                said.pop()
            if said:
                said = " ".join(said)
                if not place and common[said.lower()] > common[said]:
                    said = said.lower()
                rows.append((ids[at], place, said, code))
    con.executemany("INSERT INTO words VALUES (?, ?, ?, ?)", rows)
    con.executemany("INSERT INTO meanings VALUES (?, ?, ?, ?)", [(code, word, sounds, meaning) for code, (word, sounds, _, meaning) in meanings.items()])
    con.execute("CREATE INDEX words_code ON words (code, verse_id)")
    con.commit()
    print(f"Loaded {len(rows)} words and {len(meanings)} meanings")



def build_dictionary(con):
    from app.dictionary import plain
    from app.words import LAST, OLD
    con.executescript("""
        CREATE TABLE dictionary (
            word    TEXT PRIMARY KEY,      -- names have a capital: Mark and mark are two entries
            plain   TEXT NOT NULL,         -- only its letters, for finding and ordering
            brief   TEXT NOT NULL,         -- one line for the list
            english TEXT NOT NULL,         -- a line for each meaning: part of speech, tab, meaning
            bible   TEXT NOT NULL,         -- what a Bible dictionary says, a line for each paragraph
            source  TEXT NOT NULL,         -- which one
            name    TEXT NOT NULL,         -- what a person's or place's name is said to mean
            is_name INTEGER NOT NULL,
            is_old  INTEGER NOT NULL
        ) WITHOUT ROWID;
        CREATE TABLE dictionary_forms (    -- loveth: love
            form  TEXT NOT NULL,
            place INTEGER NOT NULL,
            word  TEXT NOT NULL,
            PRIMARY KEY (form, place)
        ) WITHOUT ROWID;""")
    data = json.loads(gzip.decompress((Path(__file__).parent / "words" / "dictionary.json.gz").read_bytes()))
    entries, forms = {e["word"]: e for e in data["entries"]}, data["forms"]
    notes = {}
    for group, note in (OLD | LAST).items():
        first = group.split()[0]
        for form in group.split():
            if form not in entries and form not in forms:      # a word known only from the hand-written list
                entries.setdefault(first, {"word": first})
                if form != first:
                    forms[form] = [first]
            notes[form] = note
    rows = []
    for w, e in entries.items():
        english, bible = e.get("english", []), e.get("bible", [])
        old = "" if w[0].isupper() else notes.get(w, "")
        brief = old or (english[0][1] if english else "") or (bible[0] if bible else "") or e.get("name", "")
        brief = brief if len(brief) <= 110 else brief[:110].rsplit(" ", 1)[0].rstrip(" ,;:(") + "\u2026"
        rows.append((w, plain(w), brief, "\n".join(f"{p}\t{m}" for p, m in english), "\n".join(bible), e.get("from", ""), e.get("name", ""), int(w[0].isupper()), int(bool(old))))
    con.executemany("INSERT INTO dictionary VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)", rows)
    con.executemany("INSERT INTO dictionary_forms VALUES (?, ?, ?)", [(f, i, w) for f, words in forms.items() for i, w in enumerate(words)])
    con.execute("CREATE INDEX dictionary_plain ON dictionary (plain)")
    con.commit()
    print(f"Loaded {len(rows)} dictionary entries and {len(forms)} other forms")


def build_bibles(con):
    """Each in a table of its own, so search and everything else that reads `verses` stays on the KJV. Ask looks words up in
    the one that was picked, through an index like the KJV's. Verse 0 is a psalm's own title, which is not in the index."""
    for name in BIBLES:
        con.executescript(f"""
            CREATE TABLE {name} (
                id      INTEGER PRIMARY KEY,
                book_id INTEGER NOT NULL,
                chapter INTEGER NOT NULL,
                verse   INTEGER NOT NULL,
                text    TEXT NOT NULL,
                UNIQUE (book_id, chapter, verse)
            );
            CREATE VIRTUAL TABLE {name}_fts USING fts5(text, content='{name}', content_rowid='id', tokenize='unicode61 remove_diacritics 2');""")
        lines = gzip.decompress((Path(__file__).parent / "bibles" / f"{name}.txt.gz").read_bytes()).decode().split("\n")
        con.executemany(f"INSERT INTO {name} (book_id, chapter, verse, text) VALUES (?, ?, ?, ?)", [line.split("\t") for line in lines])
        con.execute(f"INSERT INTO {name}_fts (rowid, text) SELECT id, text FROM {name} WHERE verse > 0")
        con.commit()
        print(f"Loaded {len(lines)} lines of {name.upper()}")


if __name__ == "__main__":
    build()
