"""Reviews and ideas: what people think of the app, and what they would like added.

Private, unlike Community: only the person with the admin key reads them (on /usage), so nothing is reviewed first and
the AI never sees them. Nothing says who sent one, beyond a name if they typed it.
"""
import time

from . import db
from .community import clean
from .personal import CARE_RE

NAME_MAX, TEXT_MAX, PER_PAGE = 40, 1200, 20
THANKS = "Thank you. Every review and idea is read."
CARE_NOTE = ("Thank you for writing. Some of what you've said sounds heavy, and you don't have to carry it alone. This page isn't "
             "watched all the time, so please reach out to someone you trust today. If you're in the United States you can call or "
             "text 988 at any time; elsewhere, a local crisis line or emergency number can help.")

db.register("""CREATE TABLE IF NOT EXISTS feedback (
    id         {id},
    stars      INTEGER NOT NULL,          -- 1 to 5, or 0 when they didn't choose
    review     TEXT    NOT NULL,
    idea       TEXT    NOT NULL,
    name       TEXT    NOT NULL,
    created_at BIGINT  NOT NULL
)""")
COLUMNS = "id, stars, review, idea, name, created_at"


def submit(stars: int, review: str, idea: str, name: str) -> dict | None:
    """None: there was nothing in it."""
    review, idea, name = clean(review, TEXT_MAX), clean(idea, TEXT_MAX), clean(name, NAME_MAX).replace("\n", " ")
    if not (stars or review or idea):
        return None
    db.run("INSERT INTO feedback (stars, review, idea, name, created_at) VALUES (?, ?, ?, ?, ?)", (stars, review, idea, name, int(time.time())))
    care = CARE_RE.search(f"{review}\n{idea}") is not None
    return {"message": CARE_NOTE if care else THANKS, "care": care}


def report(before: int = 0) -> dict:
    """The newest ones first; `before` is the id of the last one already shown."""
    stars = dict(db.run("SELECT stars, COUNT(*) FROM feedback GROUP BY stars"))
    rated = sum(n for s, n in stars.items() if s)
    rows = db.run(f"SELECT {COLUMNS} FROM feedback WHERE id < ? ORDER BY id DESC LIMIT ?", (before or 2 ** 62, PER_PAGE + 1))
    return {"total": sum(stars.values()), "rated": rated, "average": round(sum(s * n for s, n in stars.items()) / rated, 1) if rated else None,
            "more": len(rows) > PER_PAGE, "items": [dict(zip(COLUMNS.split(", "), r)) for r in rows[:PER_PAGE]]}


def delete(item: int) -> bool:
    return bool(db.run("DELETE FROM feedback WHERE id = ? RETURNING id", (item,)))
