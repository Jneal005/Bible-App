"""Makes bibles/bsb.txt.gz, the Berean Standard Bible the app reads from. Only needed when the publisher updates the text:

  1. download https://ebible.org/Scriptures/engbsb_usfm.zip
  2. python build_bsb.py engbsb_usfm.zip
  3. python build_db.py

The text has been in the public domain since April 30, 2023 (https://berean.bible/licensing.htm). Words are never changed here:
headings, footnotes and cross-references are left out, and a psalm's own title is kept as verse 0.
"""
import gzip
import re
import sys
import zipfile
from pathlib import Path

OUT = Path(__file__).parent / "bibles" / "bsb.txt.gz"
SKIP = {"id", "h", "toc1", "toc2", "mt1", "ms1", "mr", "s1", "s2", "r", "qa", "b"}      # headings and layout, not Scripture
TEXT = {"m", "q1", "q2", "li1", "li2", "pmo", "qr", "pc"}


def plain(s: str) -> str:
    s = re.sub(r"\\f .*?\\f\*", "", s, flags=re.S)
    s = re.sub(r"\\\+?w ([^|\\]*)(?:\|[^\\]*)?\\\+?w\*", r"\1", s)
    s = re.sub(r"\\it\*?", "", s)
    return re.sub(r"\s+", " ", s).strip()


def verses(usfm: str):
    """(chapter, verse, text) in order. A line with no marker continues the one before it."""
    usfm = re.sub(r"\\f .*?\\f\*", "", usfm, flags=re.S)
    chapter = verse = 0
    found: dict[tuple[int, int], list[str]] = {}
    for marker, body in re.findall(r"^\\([a-z]+\d?)\b ?((?:.|\n(?!\\(?!\+?w |it )))*)", usfm, flags=re.M):
        if marker == "c":
            chapter, verse = int(body.split()[0]), 0
        elif marker == "v":
            number, _, rest = body.partition(" ")
            verse = int(number)
            found.setdefault((chapter, verse), []).append(rest)
        elif marker == "d":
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
        if text:                                   # a few verses are only a footnote: older copies don't have them
            yield c, v, text


def main(source: str) -> None:
    lines = []
    with zipfile.ZipFile(source) as z:
        names = sorted(n for n in z.namelist() if n.endswith(".usfm"))
        if len(names) != 66:
            raise SystemExit(f"Expected 66 books, found {len(names)}")
        for book, name in enumerate(names, start=1):
            lines += [f"{book}\t{c}\t{v}\t{text}" for c, v, text in verses(z.read(name).decode("utf-8-sig"))]
    OUT.parent.mkdir(exist_ok=True)
    OUT.write_bytes(gzip.compress("\n".join(lines).encode(), mtime=0))
    print(f"Wrote {OUT}: {len(lines)} lines")


if __name__ == "__main__":
    main(sys.argv[1])
