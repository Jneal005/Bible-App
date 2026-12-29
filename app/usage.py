"""Usage: how long people spend in the app and what they use most, as daily totals and nothing else.

  THE BROWSER   static/usage.js times each page while someone is really using it and sends the seconds when they leave.
  WHAT WE KEEP  one row per day and item: seconds, and how many times. No names, accounts, IP addresses, visitor
                numbers or verses, so a row can't be traced to a person.
  PEOPLE        the browser remembers the last day it was counted and says "first time today" once, so people are
                counted per day without giving anyone an id. The price: nobody can say if two days are the same person.
"""
from datetime import date, datetime, timedelta, timezone

from . import db

# what the browser may report; anything else is refused, so strangers can't fill the table with made-up names
PAGES = {"home": "Home", "read": "Bible", "verse": "Today's verse", "devo": "Daily devotional", "stories": "Stories",
         "picture": "Picture Book", "ask": "Ask", "search": "Search", "related": "Script Relate", "journal": "Journal",
         "community": "Community", "trivia": "Trivia", "notify": "Notifications", "account": "Account",
         "copyright": "Translations and copyright"}
ACTIONS = {"listen": "Listen (read aloud)", "highlight": "Highlight a verse"}
PEOPLE, VISITS = "people", "visits"

db.register("""CREATE TABLE IF NOT EXISTS usage_daily (
    day     TEXT    NOT NULL,          -- the visitor's own calendar day, 2026-12-29
    item    TEXT    NOT NULL,          -- 'people', 'visits', 'page:read', 'do:listen'
    seconds BIGINT  NOT NULL DEFAULT 0,
    times   BIGINT  NOT NULL DEFAULT 0,
    PRIMARY KEY (day, item)
)""")


def valid_day(day: date) -> bool:
    """Clocks differ around the world by up to a day either way, and no more."""
    return abs((day - datetime.now(timezone.utc).date()).days) <= 1


def record(day: date, first_today: bool, new_visit: bool, pages: dict[str, tuple[int, int]], actions: dict[str, int]) -> None:
    rows = [(f"page:{k}", s, n) for k, (s, n) in pages.items() if s or n]
    rows += [(f"do:{k}", 0, n) for k, n in actions.items() if n]
    rows += [(PEOPLE, 0, 1)] * first_today + [(VISITS, 0, 1)] * new_visit
    if not rows:
        return
    rows.sort()                         # always the same order, so two visitors saving at once can't block each other
    db.run(f"INSERT INTO usage_daily (day, item, seconds, times) VALUES {', '.join(['(?, ?, ?, ?)'] * len(rows))} "
           "ON CONFLICT (day, item) DO UPDATE SET seconds = usage_daily.seconds + excluded.seconds, "
           "times = usage_daily.times + excluded.times", tuple(x for r in rows for x in (day.isoformat(), *r)))


def report(today: date, days: int) -> dict:
    span = [(today - timedelta(days=n)).isoformat() for n in reversed(range(days))]
    daily = {d: {"day": d, "seconds": 0, "people": 0, "visits": 0} for d in span}
    pages = {k: {"name": name, "seconds": 0, "times": 0} for k, name in PAGES.items()}
    actions = {k: {"name": name, "times": 0} for k, name in ACTIONS.items()}
    for day, item, seconds, times in db.run("SELECT day, item, seconds, times FROM usage_daily WHERE day BETWEEN ? AND ?",
                                            (span[0], span[-1])):
        kind, _, key = item.partition(":")
        if item in (PEOPLE, VISITS):
            daily[day][item] += times
        elif kind == "page" and key in pages:
            daily[day]["seconds"] += seconds
            pages[key]["seconds"] += seconds
            pages[key]["times"] += times
        elif kind == "do" and key in actions:
            actions[key]["times"] += times
    since = db.run("SELECT MIN(day) FROM usage_daily")[0][0]
    return {"since": since, "days": list(daily.values()),
            "pages": sorted(pages.values(), key=lambda p: (-p["seconds"], -p["times"])),
            "actions": sorted(actions.values(), key=lambda a: -a["times"])}
