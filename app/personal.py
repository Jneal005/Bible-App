"""Personalized devotional: notice what is on someone's heart from their journal, pick a fitting verse.

1. NOTICE    pull the most-used meaningful words out of the journal answers (themes)
2. GATHER    find real KJV verses for those themes, plus a few well-loved ones for variety
3. CHOOSE    the AI picks ONE verse from that list and explains why. It can never pick a verse that
             is not in the list, and it never sees anything except the journal answers sent to it.
"""
import json
import random
import re
from collections import Counter

from .chat import STOPWORDS, retrieve, topic_verses
from .home import DAILY, TOPICS, lookup
from .llm import log_failure
from .search import _verse_dict

FILLER = set("""really today tonight thing things feel feeling felt think thought something someone just because
want need going lot little bit still always never maybe would could should also even every back make made take took
way day days time life people sure thank thanks keep keeps keeping come comes coming trying doing looking getting having""".split())

# Deterministic safety net: never rely on the AI alone to notice a person in crisis.
CARE_RE = re.compile(r"\b(suicid\w*|kill myself|end my life|end it all|self[- ]harm\w*|hurt myself|"
                     r"don['\u2019]?t want to (live|be here)|want to die)\b", re.I)
CARE_MESSAGE = ("Some of what you've written sounds heavy, and you don't have to carry it alone. Please consider "
                "reaching out to someone you trust today. If you're in the United States you can call or text 988 "
                "at any time; elsewhere, a local crisis line or emergency number can help. Here is a verse for a hard moment.")

SYSTEM = """You help someone read the King James Bible in light of their own journal reflections.
You get their recent journal answers and a list of candidate verses. Do three things:
1. themes: 2 to 4 short phrases (2 to 4 words each) for what seems to be on their heart. Describe only what they \
actually wrote. Do not diagnose, label, or guess at things they did not say.
2. Choose exactly ONE verse from the candidate list and give its reference exactly as listed.
3. why: one sentence connecting the verse to what they wrote. reflection: about 80 warm words in plain language, using \
only the chosen verse. question: one gentle follow-up question they may answer if they like.
Never choose a verse that is not in the list. If their words suggest they may be in crisis or thinking of harming \
themselves, set "care" to true and leave the rest empty. If the answers are nonsense, random characters, or give \
nothing personal to connect to, set "random" to true and leave the rest empty.
Reply with ONLY JSON: {"themes":[],"ref":"","why":"","reflection":"","question":"","care":false,"random":false}"""


def keywords_from(entries: list[dict], n: int = 6) -> list[str]:
    words = re.findall(r"[a-z]+", " ".join(e["text"] for e in entries).lower().replace("'s", ""))
    counts = Counter(w for w in words if len(w) > 3 and w not in STOPWORDS and w not in FILLER)
    return [w for w, _ in counts.most_common(n)]


KEYMASH = re.compile("qwer|wert|erty|rtyu|tyui|yuio|uiop|asdf|sdfg|dfgh|fghj|ghjk|hjkl|zxcv|xcvb|cvbn|vbnm")


def wordlike(w: str) -> bool:
    """Rough check that a word is a real word and not keyboard mashing like 'asdfgh'."""
    return bool(re.search(r"[aeiouy]", w)) and not re.search(r"[^aeiouy]{6,}", w) \
        and not re.search(r"(.)\1\1", w) and not KEYMASH.search(w)


def is_random(entries: list[dict]) -> bool:
    """True when the answers give nothing to go on: no meaningful words, or mostly gibberish."""
    kws = keywords_from(entries, n=12)
    return not kws or sum(wordlike(w) for w in kws) < len(kws) / 2


def random_response(con, exclude: list[str], no_entries: bool) -> dict:
    """Any verse in the whole Bible, chosen completely at random."""
    where = "WHERE b.name || ' ' || v.chapter || ':' || v.verse NOT IN (%s)" % ",".join("?" * len(exclude)) if exclude else ""
    row = con.execute(f"SELECT b.name, v.chapter, v.verse, v.text FROM verses v JOIN books b ON b.id = v.book_id {where} "
                      "ORDER BY RANDOM() LIMIT 1", exclude).fetchone()
    why = ("Chosen completely at random, since there are no journal answers yet. Answer a few reflection questions "
           "and your verse will be chosen to fit you." if no_entries else
           "Chosen completely at random, because your answers didn't give anything to go on yet.")
    return {"mode": "random", "care": False, "themes": [], "verse": _verse_dict(row), "why": why, "reflection": None, "question": None}


def candidates(con, keywords: list[str], exclude: list[str], limit: int = 8) -> list[dict]:
    pool = topic_verses(con, keywords) + (retrieve(con, keywords, limit) if keywords else [])
    extra = list(dict.fromkeys(DAILY + [r for refs in TOPICS.values() for r in refs]))
    random.shuffle(extra)
    for ref in extra[:6]:
        v = lookup(con, ref)
        if v:
            pool.append(v)
    out, seen = [], set(exclude)
    for v in pool:
        if v["reference"] not in seen:
            seen.add(v["reference"]); out.append(v)
    return out


def care_response(con) -> dict:
    return {"mode": "care", "care": True, "message": CARE_MESSAGE, "themes": [], "verse": lookup(con, "Psalms 34:18"),
            "why": "", "reflection": None, "question": None}


def parse_json(raw: str):
    try:
        return json.loads(raw[raw.index("{"): raw.rindex("}") + 1])
    except ValueError:
        return None


def _text(d: dict, key: str, n: int) -> str:
    return str(d.get(key) or "").strip()[:n]


def personalize(con, llm, entries: list[dict], themes: list[str], exclude: list[str]) -> dict:
    if CARE_RE.search(" ".join(e["text"] for e in entries)):
        return care_response(con)

    if not entries:
        return random_response(con, exclude, True)
    if is_random(entries):
        return random_response(con, exclude, False)

    kws = list(dict.fromkeys(themes + keywords_from(entries)))
    cands = candidates(con, kws, exclude)
    if not cands:
        cands = candidates(con, [], [])
    base = {"mode": "basic", "care": False, "themes": kws[:4], "verse": cands[0], "reflection": None, "question": None,
            "why": ("Chosen because " + ", ".join(kws[:3]) + " came up in your journal.") if kws else "A fresh verse for today."}
    if llm is None:
        return base

    prompt = ("Journal answers (newest first):\n" + "\n\n".join(f"Q: {e['q']}\nA: {e['text']}" for e in entries)
              + ("\n\nThemes the person has confirmed: " + ", ".join(themes) if themes else "")
              + "\n\nCandidate verses:\n" + "\n".join(f"- [{v['reference']}] {v['text']}" for v in cands))
    try:
        data = parse_json(llm.complete(SYSTEM, [{"role": "user", "content": prompt}], max_tokens=500))
    except Exception as e:
        log_failure(e)
        return base
    if not data:
        return base
    if data.get("care") is True:
        return care_response(con)
    if data.get("random") is True:
        return random_response(con, exclude, False)

    found = [str(t).strip()[:40] for t in data.get("themes", []) if isinstance(t, str) and t.strip()][:4] \
        if isinstance(data.get("themes"), list) else []
    chosen = next((v for v in cands if v["reference"] == _text(data, "ref", 40)), None)
    if not chosen:                      # the AI named a verse that is not on the list: ignore its pick
        return {**base, "themes": found or base["themes"]}
    return {"mode": "ai", "care": False, "themes": found or base["themes"], "verse": chosen,
            "why": _text(data, "why", 300), "reflection": _text(data, "reflection", 900) or None,
            "question": _text(data, "question", 300) or None}
