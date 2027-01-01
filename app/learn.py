"""The question of the day: one quick thing to recall, because pulling a verse back out of memory is what makes it stay.

Everyone gets the same question on the same date, so the notification and the page always agree. The days take turns:
  TRIVIA   the hand-checked bank in trivia.py, in a fixed mixed-up order, so nothing repeats until all have been asked
  VERSE    finish a verse that was the verse of the day 1, 3 or 11 days earlier. One verse in six gets this, and it
           is asked all three times, so each wait is longer than the last
Every word comes from the KJV or the checked bank. No AI is involved.
"""
import random
import re
from datetime import date

from . import home, trivia

GAPS = (1, 3, 11)           # verse questions come every second day, so these three land on the same verse
BANK = [q for questions in trivia.QUESTIONS.values() for q in questions]
random.Random(1611).shuffle(BANK)


def split(text: str) -> tuple[str, str] | None:
    """A verse in two parts, cut at the pause nearest the middle. None if it has no good pause."""
    cuts = [m.end() for m in re.finditer(r"[,;:?](?= )", text) if m.end() >= 12 and len(text) - m.end() >= 12]
    if not cuts:
        return None
    cut = min(cuts, key=lambda c: abs(c - len(text) * .55))
    return text[:cut], text[cut:].strip()


def _ending(text: str) -> str:
    return text.rstrip(" ,;:")


def _verse_question(con, day: date) -> tuple | None:
    ref = home.DAILY[(day.toordinal() - GAPS[day.toordinal() // 2 % len(GAPS)]) % len(home.DAILY)]
    parts = split(home.lookup(con, ref)["text"])
    if not parts:
        return None
    others = [p for r in home.DAILY if r != ref and (p := split(home.lookup(con, r)["text"]))]
    wrong = random.Random(day.toordinal()).sample(others, 3)
    return parts[0], [_ending(parts[1])] + [_ending(w[1]) for w in wrong], 0, ref


def question(con, day: date) -> dict:
    n = day.toordinal()
    found = _verse_question(con, day) if n % 2 else None
    kind = "verse" if found else "trivia"
    text, choices, right, ref = found or BANK[(n // 2 + n % 2 * len(BANK) // 2) % len(BANK)]      # standing in for a verse: not yesterday's again
    order = list(range(len(choices)))
    random.Random(n).shuffle(order)
    verses = home.lookup_range(con, ref)
    return {"day": day.isoformat(), "kind": kind, "question": text, "choices": [choices[i] for i in order],
            "answer": order.index(right), "reference": ref, "link": verses[0]["link"],
            "text": " ".join(v["text"] for v in verses) if len(verses) <= 3 else ""}


def notice(con, day: date) -> dict:
    q = question(con, day)
    title, body = ("Can you finish this verse?", f"\u201c{q['question']} \u2026\u201d") if q["kind"] == "verse" else ("Question of the day", q["question"])
    return {"title": title, "body": body, "tag": "learn", "url": f"/?tab=trivia&day={q['day']}"}
