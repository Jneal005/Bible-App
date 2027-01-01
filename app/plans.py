"""Reading plans: what to read each day. Ticking a day off is the browser's job (static/study.js), which counts a day as done
once all of its chapters have been read since the plan was started.

To add a plan, add it to PLANS. A chapter may appear only once in a plan, or ticking it would finish two days."""
from .search import list_books

BOOKS = "books"      # instead of listing days: go through these books in order, over this many days


def _days(text: str) -> list[list[str]]:
    """'John 1, John 2; Luke 15' is two days"""
    return [[c.strip() for c in day.split(",")] for day in text.split(";")]


# id, title, what it is for, the welcome-survey goal it suits, and the days
PLANS = [
    ("start", "First steps with Jesus", "New to the Bible? Seven short readings on who Jesus is and why he came.", "heard",
     _days("Luke 2; John 3; Matthew 5; Luke 15; John 11; John 19; John 20")),
    ("john", "John in 21 days", "One chapter a day about the life of Jesus, told by a friend who was there.", "faith",
     _days("; ".join(f"John {n}" for n in range(1, 22)))),
    ("comfort", "Psalms for hard days", "Seven psalms to pray when life is heavy.", "",
     _days("Psalms 23; Psalms 27; Psalms 34; Psalms 46; Psalms 91; Psalms 121; Psalms 139")),
    ("faith", "Grow in faith", "Two weeks on trusting God: what faith is, and people who lived it.", "faith",
     _days("Hebrews 11; Genesis 22; Joshua 1; 1 Samuel 17; 1 Kings 18; Daniel 3; Daniel 6; Matthew 8; Matthew 14; Romans 4; Romans 8; Ephesians 6; James 1; James 2")),
    ("proverbs", "Proverbs in a month", "A chapter of wisdom for each day of the month.", "learn",
     _days("; ".join(f"Proverbs {n}" for n in range(1, 32)))),
    ("story", "The story of the Bible", "The whole story in 30 days, from creation to the new heaven and earth.", "learn",
     _days("Genesis 1; Genesis 3; Genesis 7; Genesis 12; Genesis 22; Genesis 37; Genesis 45; Exodus 3; Exodus 14; Exodus 20; Joshua 6; Ruth 1; 1 Samuel 17; "
           "2 Samuel 7; 1 Kings 18; Isaiah 53; Daniel 6; Jonah 1, Jonah 2; Nehemiah 1, Nehemiah 2; Luke 1; Luke 2; Matthew 3; Matthew 5; Luke 15; John 11; Matthew 26; John 19; "
           "Luke 24; Acts 2; Revelation 21")),
    ("new", "New Testament in 90 days", "About three chapters a day, from Matthew to Revelation.", "", (BOOKS, 40, 66, 90)),
    ("year", "The Bible in a year", "All 66 books in order, three or four chapters a day.", "bible", (BOOKS, 1, 66, 365)),
]


def _spread(chapters: list[str], days: int) -> list[list[str]]:
    """Share the chapters out as evenly as they go"""
    n = len(chapters)
    return [chapters[n * d // days:n * (d + 1) // days] for d in range(days)]


def plans(con) -> list[dict]:
    books = list_books(con)
    out = []
    for key, title, about, goal, days in PLANS:
        if days[0] == BOOKS:
            _, first, last, length = days
            days = _spread([f"{b['name']} {c}" for b in books if first <= b["id"] <= last for c in range(1, b["chapters"] + 1)], length)
        out.append({"id": key, "title": title, "about": about, "goal": goal, "days": days})
    return out
