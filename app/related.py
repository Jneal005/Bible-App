"""Related scripture: start from one verse and gather the passages that belong with it.

"Ask, and it shall be given you" reads differently next to "ask in faith, nothing wavering" and
"if we ask any thing according to his will". This module puts those side by side.

1. START    work out which verse the person means (a typed reference, an exact phrase, a well-known
            topic, the AI's suggestion checked against our text, or plain word matching)
2. GATHER   look up that verse's cross-references in our database (never the AI's memory)
3. GROUP    hand the AI ONLY those passages and ask it to sort them under short headings
4. CHECK    keep only passages we supplied; every verse shown is our own KJV text, not AI-typed
"""
import math
import re
import sqlite3
from collections import OrderedDict

from . import chat, home
from .llm import log_failure
from .personal import parse_json
from .search import _verse_dict

MAX_PASSAGES = 14          # how many related passages to gather for one starting verse
VERSE_SQL = "SELECT v.id, b.name, v.chapter, v.verse, v.text FROM verses v JOIN books b ON b.id = v.book_id"

GROUP_SYSTEM = """You help people study the King James Bible by showing how passages relate to one starting verse.
You are given the starting verse and a numbered list of related passages. Sort the related passages into 2 to 5 groups.

Rules:
- Use only the passages supplied. Refer to each one by its number. Leave out any that do not clearly relate.
- A group gathers passages that make the same point about the starting verse: a condition attached to it, the \
same promise elsewhere, a warning, an example of it, or how to live it.
- "title": 2 to 6 plain words. "note": one sentence, in your own plain words, saying what these passages add to \
the starting verse. Do not quote scripture, do not name verse references, and do not add teaching that is not in the passages.
- "summary": one or two sentences on what the passages say together. Describe what the text says; do not push a \
denominational position.
Reply with ONLY JSON:
{"summary":"...","groups":[{"title":"...","note":"...","passages":[1,4]}]}"""

ANCHOR_SYSTEM = ("The user gives a Bible phrase, teaching or topic. Reply with ONLY the single King James Version "
                 "verse it is best known from, written like: Matthew 7:7")


def _passage(rows: list) -> dict:
    """Several consecutive verses shown as one passage: 'James 1:5-6'."""
    verses = [_verse_dict(r) for r in rows]
    first, last = verses[0], verses[-1]
    label = first["reference"]
    if len(verses) > 1:
        label += f"-{last['verse']}" if last["chapter"] == first["chapter"] and last["book"] == first["book"] \
            else f" to {last['chapter']}:{last['verse']}"
    return {"reference": label, "link": first["link"], "verses": [{"verse": v["verse"], "text": v["text"]} for v in verses]}


def _rows(con, first_id: int, last_id: int) -> list:
    return con.execute(VERSE_SQL + " WHERE v.id BETWEEN ? AND ? ORDER BY v.id", (first_id, last_id)).fetchall()


def _ids(con, verses: list[dict]) -> list[int]:
    out = []
    for v in verses:
        r = con.execute("SELECT v.id FROM verses v JOIN books b ON b.id = v.book_id WHERE b.name = ? AND v.chapter = ? AND v.verse = ?",
                        (v["book"], v["chapter"], v["verse"])).fetchone()
        if r:
            out.append(r[0])
    return out


def _popularity(con, verse_id: int) -> int:
    """Well-known verses have many well-voted cross-references. Used to pick between word matches."""
    try:
        return con.execute("SELECT COALESCE(SUM(votes), 0) FROM xrefs WHERE from_id = ?", (verse_id,)).fetchone()[0]
    except sqlite3.OperationalError:          # database built without cross-references
        return 0


def _fts(con, match: str, limit: int = 25) -> list:
    try:
        return con.execute(
            """SELECT v.id, b.name, v.chapter, v.verse, v.text, bm25(verses_fts) AS score
               FROM verses_fts JOIN verses v ON v.id = verses_fts.rowid JOIN books b ON b.id = v.book_id
               WHERE verses_fts MATCH ? ORDER BY bm25(verses_fts) LIMIT ?""", (match, limit)).fetchall()
    except sqlite3.OperationalError:
        return []


def find_start(con, llm, query: str) -> tuple[list[int], list[int]]:
    """Returns (verse ids of the starting passage, verse ids of other possible starting verses)."""
    # 1. a typed reference: "John 3:16", "Matthew 7:7-8", "psalm 23" (a bare chapter starts at its first verse)
    m = chat._REF_RE.search(query)
    if m:
        book, ch, v1 = chat._CANON[m.group(1).lower()], int(m.group(2)), int(m.group(3) or 1)
        v2 = min(int(m.group(4) or v1), v1 + 5)
        ids = _ids(con, [{"book": book, "chapter": ch, "verse": v} for v in range(v1, v2 + 1)])
        if ids:
            return ids, []
    words = re.findall(r"[a-z]+", query.lower().replace("\u2019", "'").replace("'s", ""))
    # 2. the exact words as the KJV has them: "be still and know"
    if len(words) >= 3:
        hits = sorted(_fts(con, '"' + " ".join(words) + '"', 10), key=lambda r: -_popularity(con, r["id"]))
        if hits:
            return [hits[0]["id"]], [r["id"] for r in hits[1:5]]
    # 3. well-known passages and topics the app already knows ("do not be anxious" -> Philippians 4:6)
    keywords = chat.keywords_from_question(query)
    known = _ids(con, chat.curated(con, query, keywords))
    if known:
        return [known[0]], known[1:5]
    # 4. word matching, favouring the better-known verse when several match
    terms = [f'"{chat.crude_stem(k)}"*' for k in keywords]
    hits = (_fts(con, " AND ".join(terms)) or _fts(con, " OR ".join(terms))) if terms else []
    ranked = [r["id"] for r in sorted(hits, key=lambda r: r["score"] * (1 + math.log10(1 + _popularity(con, r["id"])) / 2))]
    # 5. the AI may know the phrase ("ask and you shall receive"); its answer counts only if that verse exists
    if llm is not None and len(words) >= 2:
        try:
            said = chat._REF_RE.search(llm.complete(ANCHOR_SYSTEM, [{"role": "user", "content": query}], max_tokens=30))
            if said and said.group(3):
                ids = _ids(con, [{"book": chat._CANON[said.group(1).lower()], "chapter": int(said.group(2)), "verse": int(said.group(3))}])
                if ids:
                    return ids, [i for i in ranked if i != ids[0]][:4]
        except Exception as e:
            log_failure(e)
    return ranked[:1], ranked[1:5]


def gather(con, start_ids: list[int], keywords: list[str]) -> list[dict]:
    """Cross-references of the starting verses, strongest first. Each: {'ids': (first, last), 'votes': n}."""
    marks = ",".join("?" * len(start_ids))
    try:
        rows = con.execute(f"SELECT to_id, to_end, SUM(votes) AS votes FROM xrefs WHERE from_id IN ({marks}) "
                           "GROUP BY to_id, to_end ORDER BY votes DESC LIMIT 60", start_ids).fetchall()
    except sqlite3.OperationalError:
        rows = []
    spans: list[list[int]] = []
    lo, hi = min(start_ids), max(start_ids)
    for to_id, to_end, _ in rows:
        if to_id <= hi and to_end >= lo:                               # it is the starting passage itself
            continue
        if any(to_id <= s[1] and to_end >= s[0] for s in spans):       # overlaps one we already have
            continue
        spans.append([to_id, to_end])
        if len(spans) == MAX_PASSAGES:
            break
    if not spans:      # no cross-references for this verse (or none loaded): fall back to verses sharing its words
        for v in chat.retrieve(con, keywords, MAX_PASSAGES + len(start_ids)):
            i = _ids(con, [v])
            if i and not lo <= i[0] <= hi:
                spans.append([i[0], i[0]])
    return [_passage(_rows(con, a, b)) for a, b in spans[:MAX_PASSAGES]]


def group(llm, start: dict, passages: list[dict]) -> tuple[str, list[dict]] | None:
    """Ask the AI to sort the passages. Returns (summary, groups) or None if its reply can't be trusted."""
    listing = "\n".join(f"{n}. [{p['reference']}] " + " ".join(v["text"] for v in p["verses"]) for n, p in enumerate(passages, 1))
    start_text = " ".join(v["text"] for v in start["verses"])
    try:
        raw = llm.complete(GROUP_SYSTEM, [{"role": "user", "content":
                           f"Starting verse: [{start['reference']}] {start_text}\n\nRelated passages:\n{listing}"}], max_tokens=700)
    except Exception as e:
        log_failure(e)
        return None
    data = parse_json(raw)
    if not isinstance(data, dict) or not isinstance(data.get("groups"), list):
        return None

    def plain(text, limit) -> str:
        """The AI's own words only: a note that names a verse or quotes at length is dropped, since
        nothing checks a reference or quotation typed inside a sentence."""
        text = re.sub(r"\s+", " ", str(text or "")).strip()[:limit]
        return "" if chat.PLAIN_RE.search(text) or chat.BRACKET_RE.search(text) or '"' in text or "\u201c" in text else text

    used, groups = set(), []
    for g in data["groups"][:6]:
        if not isinstance(g, dict):
            continue
        picks = [n for n in g.get("passages") or [] if isinstance(n, int) and not isinstance(n, bool)
                 and 1 <= n <= len(passages) and n not in used]
        title = plain(g.get("title"), 60)
        if not picks or not title:
            continue
        used.update(picks)
        groups.append({"title": title, "note": plain(g.get("note"), 300), "passages": [passages[n - 1] for n in picks]})
    if not groups:
        return None
    rest = [p for n, p in enumerate(passages, 1) if n not in used]
    if rest:
        groups.append({"title": "More related passages", "note": "", "passages": rest})
    return plain(data.get("summary"), 400), groups


_cache: OrderedDict[str, dict] = OrderedDict()      # AI groupings by starting passage, so repeats cost no AI request


def related(con, llm, query: str) -> dict:
    query = query.strip()
    start_ids, other_ids = find_start(con, llm, query)
    base = {"query": query, "start": None, "others": [], "summary": "", "groups": []}
    if not start_ids:
        return {**base, "mode": "no_results"}
    start = _passage(_rows(con, min(start_ids), max(start_ids)))
    base.update(start=start, others=[_passage(_rows(con, i, i)) for i in other_ids])
    if start["reference"] in _cache:
        return {**base, **_cache[start["reference"]]}
    words = chat.keywords_from_question(" ".join(v["text"] for v in start["verses"]))
    passages = gather(con, start_ids, words)
    if not passages:
        return {**base, "mode": "no_results"}
    result = group(llm, start, passages) if llm is not None else None
    if result is None:
        return {**base, "mode": "list", "groups": [{"title": "Related passages", "note": "", "passages": passages}]}
    out = {"mode": "ai", "summary": result[0], "groups": result[1]}
    _cache[start["reference"]] = out
    if len(_cache) > 300:
        _cache.popitem(last=False)
    return {**base, **out}


def compare(con, reference: str, query: str = "") -> dict | None:
    """Two passages to read side by side, and a few to choose from. No AI: only our text and the cross-references."""
    verse = home.lookup(con, reference)
    if not verse:
        return None
    ids = _ids(con, [verse])
    out = {"start": _passage(_rows(con, ids[0], ids[0])), "other": None,
           "suggestions": gather(con, ids, chat.keywords_from_question(verse["text"]))[:6]}
    if query.strip():
        found, _ = find_start(con, None, query)
        typed = chat._REF_RE.search(query)
        if found and typed:                    # a reference that doesn't exist must not turn into some other verse
            first = _rows(con, found[0], found[0])[0]
            if (first["name"], first["chapter"]) != (chat._CANON[typed.group(1).lower()], int(typed.group(2))):
                found = []
        if found:
            out["other"] = _passage(_rows(con, min(found), max(found)))
    return out
