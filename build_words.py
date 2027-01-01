"""Makes the two files behind "Words": which Hebrew or Greek word stands behind each English one, and what it means.

They are kept in the repository (words/), so the site never depends on these downloads. Run this only to refresh them:
    python build_words.py
SOURCES   the King James text with Strong's numbers, from eBible.org (public domain)
          Strong's Hebrew and Greek dictionaries, James Strong 1890 and 1894, prepared by Open Scriptures (CC-BY-SA)
"""
import difflib
import gzip
import io
import json
import re
import sqlite3
import zipfile
from pathlib import Path

import httpx

ROOT = Path(__file__).parent
TAGGED = "https://ebible.org/Scriptures/eng-kjv2006_usfm.zip"
STRONGS = "https://raw.githubusercontent.com/openscriptures/strongs/master/{0}/strongs-{0}-dictionary.js"
TAG = re.compile(r'\\\+?w ([^|\\]+)\|strong="([^"]+)"[^\\]*\\\+?w\*')


def get(url: str) -> bytes:
    return httpx.get(url, timeout=120, follow_redirects=True).raise_for_status().content


def number(code: str) -> str:
    """H0430 -> H430, the way the dictionaries write it"""
    return re.sub(r"^([HG])0+", r"\1", code)


def plain(text: str) -> str:
    return re.sub(r"[^a-z]+", " ", re.sub(r"\\\+?[a-z0-9]+\*?|\|strong=\"[^\"]*\"", " ", text).lower()).strip()


def tagged_verses(raw: bytes):
    """(book 1..66, chapter, verse, its USFM)"""
    with zipfile.ZipFile(io.BytesIO(raw)) as z:
        names = sorted(n for n in z.namelist() if re.match(r"\d\d-[A-Z0-9]{3}eng", n))
        assert len(names) == 66
        for book, name in enumerate(names, 1):
            text = re.sub(r"\\(f|x) .*?\\\1\*", "", z.read(name).decode("utf-8-sig"), flags=re.S)      # footnotes
            text = re.sub(r"^\\(d|s\d?|ms\d?|qa|mt\d?|h|toc\d|id|rem|sp) .*$", "", text, flags=re.M)     # titles are not verses
            for chapter in re.split(r"^\\c ", text, flags=re.M)[1:]:
                ch = int(chapter.split(None, 1)[0])
                for v in re.split(r"\\v ", chapter)[1:]:
                    n, _, body = v.partition(" ")
                    yield book, ch, int(n), body


def meaning(e: dict) -> str:
    """The dictionary's sense in one line. Its files sometimes leave the first sense behind in the history of the word, and
    point to other entries by number; readers want neither the history nor the numbers."""
    history, sense = e.get("derivation") or "", (e.get("strongs_def") or "").strip()
    depth = cut = 0
    for i, c in enumerate(history):
        depth += (c == "(") - (c == ")")
        if c == ";" and depth <= 0:
            cut = i + 1
            break
    extra = history[cut:].strip(" ;") if cut else ""
    if extra and depth <= 0 and not re.match(r"(compare|from|akin|a |an |the same|also|by |used|neuter|corresponding|perhaps|probably)", extra) or extra.startswith(("a deity", "a god")):
        sense = f"{extra}; {sense}" if sense else extra
    sense = re.sub(r"[{}]", "", sense)
    if sense.count(")") > sense.count("(") and "); " in sense:
        sense = sense.split("); ", 1)[1]                       # the tail of a note that began in the history
    sense = re.sub(r"\(?compare [GH]\d+ \([^)]*\)\)?", "", sense)
    sense = re.sub(r"[GH]\d+ \(([^)]*)\)", r"\1", sense)
    sense = re.sub(r"^(?:[^;]*(?:primitive root|primary (?:word|verb)); |(?:or|and|from) [^;]*; )+", "", sense)
    sense = re.sub(r"\s+([,;.)])", r"\1", re.sub(r"\(\s*\)", "", " ".join(sense.split())))
    return sense.strip(" ;,-")


def main():
    ours = {(b, c, v): t for b, c, v, t in sqlite3.connect(ROOT / "data" / "bible.db").execute("SELECT book_id, chapter, verse, text FROM verses")}
    verses, used, odd = {}, set(), []
    for book, ch, n, body in tagged_verses(get(TAGGED)):
        mine = ours.get((book, ch, n))
        if mine is None or difflib.SequenceMatcher(None, plain(body), plain(mine), autojunk=False).ratio() < .8:
            odd.append((book, ch, n))      # numbered differently: better no words than another verse's
            continue
        words = []
        for english, codes in TAG.findall(body):
            for code in codes.split():
                words.append([" ".join(english.split()), number(code)])
        verses[f"{book}.{ch}.{n}"] = words
        used |= {w[1] for w in words}
    print(f"{len(verses)} verses tagged, {len(ours) - len(verses)} left without: {odd[:20]}")
    meanings = {}
    for language in ("hebrew", "greek"):
        js = get(STRONGS.format(language)).decode("utf-8")
        entries = json.loads(js[js.index("= {") + 2:js.rindex("}") + 1])
        for code, e in entries.items():
            if code in used:
                meanings[code] = [e["lemma"], e.get("xlit") or e.get("translit") or "", e.get("pron", ""),
                                  meaning(e) or " ".join((e.get("kjv_def") or "").split()).strip(" -")]
    print(f"{len(meanings)} dictionary entries, {len(used - set(meanings))} numbers without one: {sorted(used - set(meanings))[:20]}")
    for name, data in (("verses", verses), ("meanings", meanings)):
        with gzip.GzipFile(ROOT / "words" / f"{name}.json.gz", "wb", mtime=0) as f:
            f.write(json.dumps(data, ensure_ascii=False, separators=(",", ":")).encode())


if __name__ == "__main__":
    main()
