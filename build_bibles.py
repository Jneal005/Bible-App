"""Makes bibles/*.txt.gz, the public-domain Bibles the app keeps beside the KJV. Only needed when a publisher updates a text:

  1. download https://ebible.org/Scriptures/<name>_usfm.zip, with the name from SOURCES below
  2. python build_bibles.py bsb engbsb_usfm.zip
  3. python build_db.py

  bsb  Berean Standard Bible: public domain since April 30, 2023 (https://berean.bible/licensing.htm)
  bbe  Bible in Basic English: public domain in the United States (https://ebible.org/engBBE/copyright.htm)
  web  World English Bible: public domain, but only an unchanged text may use the name (https://ebible.org/engwebp/copyright.htm)

Words are never changed here: headings, footnotes and cross-references are left out, and a psalm's own title is kept as verse 0.
Where Basic English prints *** for words its translators could not make out, this writes "…".
"""
import gzip
import re
import sys
import zipfile
from pathlib import Path

OUT = Path(__file__).parent / "bibles"
SOURCES = {"bsb": "engbsb", "bbe": "engBBE", "web": "engwebp"}
SKIP = {"id", "ide", "h", "toc1", "toc2", "toc3", "mt1", "mt2", "mt3", "ms1", "mr", "s1", "s2", "r", "qa", "cl", "sp", "b"}   # headings and layout
TEXT = {"p", "m", "mi", "nb", "pi1", "q1", "q2", "li1", "li2", "pmo", "qr", "pc"}
NOTES = re.compile(r"\\(f|x) .*?\\\1\*", re.S)


def plain(s: str) -> str:
    s = re.sub(r"\\\+?w ([^|\\]*)(?:\|[^\\]*)?\\\+?w\*", r"\1", s)
    s = re.sub(r"\\(?:it|wj|qs|bk)(?:\*| )", "", s)     # italics, the words of Jesus, Selah and book titles: the words stay, the styling goes
    return re.sub(r"\s+", " ", s.replace("***", "… ")).strip()


def verses(usfm: str, psalms: bool = False):
    """(chapter, verse, text) in order. A line with no marker of its own continues the one before it."""
    usfm = NOTES.sub("", usfm)
    chapter = verse = 0
    found: dict[tuple[int, int], list[str]] = {}
    for marker, body in re.findall(r"^\\([a-z]+\d?)\b ?((?:.|\n(?!\\(?!\+?w |it |wj |qs |bk )))*)", usfm, flags=re.M):
        if marker == "c":
            chapter, verse = int(body.split()[0]), 0
        elif marker == "v":
            number, _, rest = body.partition(" ")
            verse = int(number)
            found.setdefault((chapter, verse), []).append(rest)
        elif marker == "d":
            if not (psalms and chapter == 119):    # there these are the Hebrew letters over each part, not a title
                found.setdefault((chapter, 0), []).append(body)
        elif marker in TEXT:
            if plain(body):
                found[(chapter, verse)].append(body)
        elif marker not in SKIP:
            raise SystemExit(f"Unknown marker \\{marker} in chapter {chapter}: decide whether it is Scripture first")
    for (c, v), parts in found.items():
        text = plain(" ".join(parts))
        if "\\" in text or "|" in text:
            raise SystemExit(f"Markup left in {c}:{v}: {text}")
        if re.search(r"\w", text):                               # a few verses are only a footnote: older copies don't have them
            yield c, v, text


def main(version: str, source: str) -> None:
    lines = []
    with zipfile.ZipFile(source) as z:
        names = sorted(n for n in z.namelist() if n.endswith(".usfm") and not re.match(r"\d+-(FRT|GLO)", n))
        if len(names) != 66 or SOURCES[version] not in names[0]:
            raise SystemExit(f"Expected the 66 books of {SOURCES[version]}, found {len(names)}, starting with {names[:1]}")
        for book, name in enumerate(names, start=1):
            lines += [f"{book}\t{c}\t{v}\t{text}" for c, v, text in verses(z.read(name).decode("utf-8-sig"), psalms=book == 19)]
    OUT.mkdir(exist_ok=True)
    (OUT / f"{version}.txt.gz").write_bytes(gzip.compress("\n".join(lines).encode(), mtime=0))
    print(f"Wrote bibles/{version}.txt.gz: {len(lines)} lines")


if __name__ == "__main__":
    main(*sys.argv[1:])
