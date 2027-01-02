"""Usage: how long people spend in the app and what they use most, as daily totals and nothing else.

  THE BROWSER   static/usage.js times each page while someone is really using it and sends the seconds when they leave.
  WHAT WE KEEP  one row per day and item: seconds, and how many times. No names, accounts, IP addresses, visitor
                numbers or verses, so a row can't be traced to a person.
  PEOPLE        the browser remembers the last day it was counted and says "first time today" once, so people are
                counted per day without giving anyone an id. The price: nobody can say if two days are the same person.
"""
from datetime import date, datetime, timedelta, timezone

from . import db, stories

# what the browser may report; anything else is refused, so strangers can't fill the table with made-up names
PAGES = {"home": "Home", "read": "Bible", "verse": "Today's verse", "devo": "Daily devotional", "stories": "Stories",
         "picture": "Picture Book", "ask": "Ask", "search": "Search", "related": "Script Relate", "journal": "Journal",
         "plans": "Reading plans", "memory": "Memorize", "dictionary": "Dictionary",
         "friends": "Friends", "community": "Community", "trivia": "Trivia", "notify": "Notifications", "feedback": "Reviews and ideas", "account": "Account",
         "copyright": "Translations and copyright"}
ACTIONS = {"listen": "Listen to the Bible read aloud", "highlight": "Highlight a verse", "underline": "Underline a verse", "save": "Save a verse", "journal": "Write in the journal",
           "ask": "Ask a question", "trivia": "Start a trivia round", "question": "Answer the question of the day", "pray": "Tap \"I prayed\"", "post": "Share in Community", "feedback": "Send a review or idea",
           "personal": "Turn on the personalized devotional", "chapter": "Finish a chapter", "plan": "Start a reading plan", "memorize": "Start memorizing a verse",
           "practise": "Practise a verse", "words": "Look up the words of a verse", "define": "Look up a word in the dictionary", "note": "Write a note on a verse", "share": "Share a verse",
           "friend": "Add a friend", "sendverse": "Send a verse to a friend", "challenge": "Play a trivia challenge with a friend", "planwith": "Read a plan with friends",
           "listenwith": "Listen together", "askprayer": "Ask friends for prayer", "prayfor": "Pray for a friend, or say Amen", "cheer": "Cheer a friend on",
           "learnwith": "Learn a verse with a friend", "group": "Start or join a group", "chat": "Message a friend"}
DEVICES = {"phone": "Phone or tablet browser", "app": "Home Screen app", "computer": "Computer"}
NOTICES = {"verse": "Verse of the day", "community": "Community news", "reading": "Reading reminder", "feedback": "Reviews and ideas", "learn": "Question of the day", "inspire": "Encouragement", "friends": "News from friends"}
# the animated stories: books opened in Picture Book, taps on the things that move inside them, and pictures in Stories
BOOKS = {"creation": "In the Beginning", "noah": "Noah and the Ark", "nativity": "The Birth of Jesus"}
CARDS = {s[7]: s[0] for s in stories.STORIES}
# things counted by people as well as by times; "any" is a person who used at least one of that sort that day
USES = [f"book:{k}" for k in BOOKS] + [f"tap:{k}" for k in BOOKS] + [f"card:{k}" for k in CARDS] + [f"notice:{k}" for k in NOTICES] + ["any:stories", "any:notices"]
# the welcome survey. Books go by their place in the Bible, 1 to 66. A goal someone typed is only counted as "own":
# their words are never sent. Each of these is reported at most once by a browser, so the numbers are people.
GOALS = {"bible": "To read the entire Bible", "faith": "To grow in faith", "learn": "To learn, get knowledge and wisdom",
         "heard": "I heard about it", "own": "Typed their own"}
READ = {"all": "Entire Bible", "new": "Entire New Testament", "old": "Entire Old Testament"}
SURVEY = ["answered", "skipped"] + [f"goal:{k}" for k in GOALS] + [f"read:{k}" for k in READ] + [f"book:{n}" for n in range(1, 67)]
# the messages that go out with a friend invite link: how often each was sent, and how many friends joined from it
INVITES = {"grow2": "I’d love for us to grow in our faith together. Add me as a friend on the Scripture app and come read with me.",
           "personal2": "I’m reading the Bible and thought of you. Want to be friends on the Scripture app and read it with me?",
           "step2": "Want to read one chapter a day with me? It only takes a few minutes. Tap the link to be my friend on the Scripture app.",
           "verses2": "Hey, we can send scripture to each other through the Scripture app. Tap the link to add me as a friend.", "own": "Wrote their own"}
# before 2 January 2027 the messages didn't say it was to be friends. Links sent with them still bring people for a week.
OLD_INVITES = {"grow": "I’d love for us to grow in our faith together. Come read with me.",
               "personal": "I’m reading the Bible and thought of you. Want to read it with me?",
               "step": "Want to read one chapter a day with me? It only takes a few minutes.",
               "verses": "Hey, we can send scripture to each other through the app."}
INVITED = [f"{what}:{k}" for what in ("sent", "joined") for k in (*INVITES, *OLD_INVITES)]
PEOPLE, VISITS, NEW = "people", "visits", "new"

db.register("""CREATE TABLE IF NOT EXISTS usage_daily (
    day     TEXT    NOT NULL,          -- the visitor's own calendar day, 2026-12-29
    item    TEXT    NOT NULL,          -- people, visits, new, page:read, do:listen, visit:phone, hour:20, sent:verse, use:book:noah, survey:goal:faith, invite:sent:step; who:... counts people
    seconds BIGINT  NOT NULL DEFAULT 0,
    times   BIGINT  NOT NULL DEFAULT 0,
    PRIMARY KEY (day, item)
)""")


def valid_day(day: date) -> bool:
    """Clocks differ around the world by up to a day either way, and no more."""
    return abs((day - datetime.now(timezone.utc).date()).days) <= 1


def _add(day: str, rows: list[tuple[str, int, int]]) -> None:
    if not rows:
        return
    rows.sort()                         # always the same order, so two visitors saving at once can't block each other
    db.run(f"INSERT INTO usage_daily (day, item, seconds, times) VALUES {', '.join(['(?, ?, ?, ?)'] * len(rows))} "
           "ON CONFLICT (day, item) DO UPDATE SET seconds = usage_daily.seconds + excluded.seconds, "
           "times = usage_daily.times + excluded.times", tuple(x for r in rows for x in (day, *r)))


def record_sent(sent: dict[tuple[str, str], int]) -> None:
    """Notifications that went out, by (the person's own day, which notification)."""
    for (day, kind), n in sorted(sent.items()):
        _add(day, [(f"sent:{kind}", 0, n)])


def record(day: date, first_today: bool, new_person: bool, visit: tuple[str, int] | None, pages: dict[str, tuple[int, int]],
           actions: dict[str, int], uses: dict[str, tuple[int, bool]], survey: set[str] = frozenset(),
           invites: dict[str, int] | None = None) -> None:
    """visit: the kind of device and the hour on its clock, when this report starts a new visit."""
    rows = [(f"page:{k}", s, n) for k, (s, n) in pages.items() if s or n]
    rows += [(f"do:{k}", 0, n) for k, n in actions.items() if n]
    rows += [(f"use:{k}", 0, n) for k, (n, _) in uses.items() if n] + [(f"who:{k}", 0, 1) for k, (n, first) in uses.items() if n and first]
    rows += [(f"survey:{k}", 0, 1) for k in survey] + [(f"invite:{k}", 0, n) for k, n in (invites or {}).items() if n]
    rows += [(PEOPLE, 0, 1)] * first_today + [(NEW, 0, 1)] * (first_today and new_person)
    if visit:
        rows += [(VISITS, 0, 1), (f"visit:{visit[0]}", 0, 1), (f"hour:{visit[1]}", 0, 1)]
    _add(day.isoformat(), rows)


def report(today: date, days: int, bible: list[str]) -> dict:
    """bible: the names of the books, in order."""
    span = [(today - timedelta(days=n)).isoformat() for n in reversed(range(days))]
    daily = {d: {"day": d, "seconds": 0, PEOPLE: 0, VISITS: 0} for d in span}
    total: dict[str, int] = {}
    pages = {k: {"name": name, "seconds": 0, "times": 0} for k, name in PAGES.items()}
    for day, item, seconds, times in db.run("SELECT day, item, seconds, times FROM usage_daily WHERE day BETWEEN ? AND ?",
                                            (span[0], span[-1])):
        total[item] = total.get(item, 0) + times
        kind, _, key = item.partition(":")
        if item in (PEOPLE, VISITS):
            daily[day][item] += times
        elif kind == "page" and key in pages:
            daily[day]["seconds"] += seconds
            pages[key]["seconds"] += seconds
            pages[key]["times"] += times
    n = lambda item: total.get(item, 0)
    used = lambda names, sort: [{"name": t, "people": n(f"who:{sort}:{k}"), "times": n(f"use:{sort}:{k}"), "key": k} for k, t in names.items()]
    most = lambda a: (-a["people"], -a["times"])
    since = db.run("SELECT MIN(day) FROM usage_daily")[0][0]
    return {"since": since, "days": list(daily.values()), "new": n(NEW),
            "pages": sorted(pages.values(), key=lambda p: (-p["seconds"], -p["times"])),
            "actions": sorted(({"name": t, "times": n(f"do:{k}")} for k, t in ACTIONS.items()), key=lambda a: -a["times"]),
            "devices": [{"name": t, "times": n(f"visit:{k}")} for k, t in DEVICES.items()],
            "hours": [n(f"hour:{h}") for h in range(24)],
            "stories": {"people": n("who:any:stories"), "cards": sorted(used(CARDS, "card"), key=most),
                        "books": sorted(({**b, "taps": n(f"use:tap:{b['key']}")} for b in used(BOOKS, "book")), key=most)},
            "notices": {"people": n("who:any:notices"), "kinds": [{**k, "sent": n(f"sent:{k['key']}")} for k in used(NOTICES, "notice")]},
            "survey": {"answered": n("survey:answered"), "skipped": n("survey:skipped"),
                       "goals": [{"name": t, "people": n(f"survey:goal:{k}")} for k, t in GOALS.items()],
                       "read": [{"name": t, "people": n(f"survey:read:{k}")} for k, t in READ.items()],
                       "books": [{"name": t, "people": n(f"survey:book:{i}")} for i, t in enumerate(bible, 1)]},
            "invites": [{"name": t, "sent": n(f"invite:sent:{k}"), "joined": n(f"invite:joined:{k}")} for k, t in INVITES.items()]
                       + [{"name": f"{t} (earlier wording)", "sent": n(f"invite:sent:{k}"), "joined": n(f"invite:joined:{k}")} for k, t in OLD_INVITES.items()
                          if n(f"invite:sent:{k}") or n(f"invite:joined:{k}")],
            "now": {"accounts": db.run("SELECT COUNT(*) FROM accounts")[0][0],
                    "devices": db.run("SELECT COUNT(*) FROM push_devices WHERE verse >= 0 OR reading >= 0 OR community >= 0 OR feedback >= 0 OR learn >= 0 OR inspire >= 0 OR friends >= 0")[0][0]}}
