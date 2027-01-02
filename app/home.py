"""Home screen data: verse of the day, topic verses."""
import random
import re
from datetime import date

from .search import _verse_dict, resolve_book

DAILY = ["John 3:16", "Psalms 23:1", "Philippians 4:13", "Proverbs 3:5", "Isaiah 41:10", "Romans 8:28",
         "Jeremiah 29:11", "Psalms 46:1", "Matthew 11:28", "Joshua 1:9", "Romans 12:2", "Psalms 119:105",
         "Galatians 5:22", "2 Timothy 1:7", "Matthew 6:33", "Psalms 27:1", "1 Corinthians 13:4", "Hebrews 11:1",
         "Isaiah 40:31", "Proverbs 16:3", "Philippians 4:6", "Psalms 121:1", "James 1:5", "Lamentations 3:22",
         "Ephesians 2:8", "Micah 6:8", "Colossians 3:23", "1 John 4:19", "Psalms 34:8", "Matthew 5:9", "Romans 15:13"]

TOPICS = {
    "Peace": ["Philippians 4:6", "1 Peter 5:7", "Matthew 6:34", "Philippians 4:7", "John 14:27", "Isaiah 26:3", "Psalms 94:19", "Psalms 4:8"],
    "Strength": ["Isaiah 40:31", "Psalms 28:7", "Nehemiah 8:10", "2 Corinthians 12:9"],
    "Hope": ["Romans 15:13", "Jeremiah 29:11", "Psalms 42:11", "Lamentations 3:22"],
    "Wisdom": ["James 1:5", "Proverbs 2:6", "Proverbs 9:10", "Psalms 111:10"],
    "Forgiveness": ["Ephesians 4:32", "1 John 1:9", "Colossians 3:13", "Psalms 103:12"],
    "Courage": ["Joshua 1:9", "Deuteronomy 31:6", "Psalms 27:1", "Isaiah 41:10"],
}

# Feelings and situations that point to a curated topic (matched by word stem), so the best-loved verses
# for worry, weariness, guilt and so on lead the candidate list instead of whatever words happen to match.
CUES = {
    "Peace": "worry worried worrying anxious anxiety stress stressed overwhelmed calm rest restless peace",
    "Strength": "tired weary weak exhausted drained burnout strength struggling",
    "Hope": "hope future waiting uncertain discouraged grief hopeless",
    "Wisdom": "decision decide confused direction choose choice unsure wisdom",
    "Forgiveness": "forgive forgiveness guilt guilty sorry regret resent bitter hurt",
    "Courage": "afraid scared fear fearful brave courage nervous",
}

# Well-known passages people ask about by name: fetch the right verses instead of hoping word-matching finds them.
NAMED = {
    "sermon on the mount": ["Matthew 5:3-4", "Matthew 5:9", "Matthew 5:14-16", "Matthew 5:44", "Matthew 6:9-13", "Matthew 6:33", "Matthew 7:7", "Matthew 7:12"],
    "beatitudes": ["Matthew 5:3-12"],
    "lord's prayer": ["Matthew 6:9-13"], "lords prayer": ["Matthew 6:9-13"],
    "ten commandments": ["Exodus 20:2-17"],
    "david and goliath": ["1 Samuel 17:4", "1 Samuel 17:32", "1 Samuel 17:45-50"],
    "good samaritan": ["Luke 10:30-37"],
    "prodigal son": ["Luke 15:11-24"],
    "creation": ["Genesis 1:1-5", "Genesis 1:26-27", "Genesis 2:7"],
    "birth of jesus": ["Luke 2:1-14"],
    "resurrection of jesus": ["Matthew 28:1-7", "1 Corinthians 15:3-6"],
}

# "Who was Moses?" and similar: the verses that actually introduce the person.
PEOPLE = {
    "moses": ["Exodus 2:10", "Exodus 3:10", "Exodus 33:11", "Numbers 12:3", "Deuteronomy 34:10", "Hebrews 11:24-26"],
    "abraham": ["Genesis 12:1-3", "Genesis 15:6", "Genesis 22:1-2", "Romans 4:3", "Hebrews 11:8"],
    "noah": ["Genesis 6:8-9", "Genesis 6:14", "Genesis 7:1", "Genesis 9:11", "Hebrews 11:7"],
    "david": ["1 Samuel 16:12-13", "1 Samuel 17:45", "2 Samuel 7:16", "Acts 13:22"],
    "paul": ["Acts 9:1-6", "Acts 22:3", "Philippians 3:5-8", "2 Timothy 4:7"],
    "peter": ["Matthew 16:16-18", "John 21:15-17", "Acts 2:14"],
    "jesus": ["John 1:1-3", "John 1:14", "Matthew 1:21", "Luke 2:11"],
    "daniel": ["Daniel 1:8", "Daniel 6:10", "Daniel 6:22"],
    "esther": ["Esther 2:7", "Esther 4:14", "Esther 4:16"],
    "ruth": ["Ruth 1:16", "Ruth 1:17"],
    "job": ["Job 1:1", "Job 1:21", "Job 19:25"],
    "elijah": ["1 Kings 17:1", "1 Kings 18:21", "1 Kings 18:38"],
}

# "What is faith?" / "What does the Bible say about money?": the verses that actually answer. Keys are regex fragments.
CONCEPTS = {
    "faith": ["Hebrews 11:1", "Hebrews 11:6", "Romans 10:17", "Ephesians 2:8-9", "James 2:17", "2 Corinthians 5:7"],
    "love": ["1 Corinthians 13:4-7", "1 John 4:8", "1 John 4:19", "John 13:34", "Romans 5:8"],
    "grace": ["Ephesians 2:8-9", "Titus 2:11", "2 Corinthians 12:9", "Romans 3:24"],
    "salvation|saved": ["Romans 10:9", "Ephesians 2:8-9", "John 3:16-17", "Acts 4:12"],
    "prayer|pray": ["Matthew 6:9-13", "Philippians 4:6", "1 Thessalonians 5:17", "James 5:16"],
    "sin|sins": ["Romans 3:23", "1 John 3:4", "Romans 6:23", "1 John 1:9"],
    "money|riches|wealth": ["Matthew 6:19-21", "Matthew 6:24", "Luke 12:15", "1 Timothy 6:10", "Hebrews 13:5", "Proverbs 22:1"],
    "enem(?:y|ies)": ["Matthew 5:44", "Luke 6:27-28", "Romans 12:20-21", "Proverbs 25:21"],
    "resurrection|dead (?:being )?raised|raised from the dead": ["1 Corinthians 15:3-6", "1 Corinthians 15:20-22", "John 11:25-26", "Romans 6:5"],
    "holy spirit": ["John 14:26", "Galatians 5:22-23", "Acts 1:8"],
}

EXPLAIN_PROMPT = ("In three short sentences, explain what this King James verse says in plain modern language, "
                  "using only the verse itself, then give one gentle reflection question. "
                  "Do not bring in other verses.")


def lookup(con, ref: str):
    """'John 3:16' -> verse dict, or None if it doesn't exist."""
    try:
        name, cv = ref.rsplit(" ", 1)
        ch, v = (int(x) for x in cv.split(":"))
    except ValueError:
        return None
    book = resolve_book(con, name)
    if not book:
        return None
    row = con.execute(
        """SELECT b.name, v.chapter, v.verse, v.text FROM verses v JOIN books b ON b.id = v.book_id
           WHERE v.book_id = ? AND v.chapter = ? AND v.verse = ?""", (book["id"], ch, v)).fetchone()
    return _verse_dict(row) if row else None


def daily(con, offset: int = 0):
    return lookup(con, DAILY[(date.today().toordinal() + offset) % len(DAILY)])


def topic_verse(con, name: str):
    refs = TOPICS.get(name.capitalize())
    return lookup(con, random.choice(refs)) if refs else None


QUESTIONS = [
    # answers are kept under these ids, so a reworded question needs a new id (q1 to q4 were an earlier set)
    {"id": "r1", "text": "What does this verse mean to you, in your own words?"},
    {"id": "r2", "text": "Which word or phrase speaks to you most right now, and why?"},
    {"id": "r3", "text": "What in your own life does this verse bring to mind?"},
    {"id": "r4", "text": "How does it leave you feeling, and what would you like to say to God about that?"},
]


def devotional(con, ref: str):
    """Everything the devotional needs: the verse, the passage around it, the follow-up questions.
    `reflection` is empty for now; the AI can fill it in later without changing the page."""
    verse = lookup(con, ref)
    if not verse:
        return None
    book = resolve_book(con, verse["book"])
    rows = con.execute(
        """SELECT verse, text FROM verses WHERE book_id = ? AND chapter = ? AND verse BETWEEN ? AND ?
           ORDER BY verse""", (book["id"], verse["chapter"], verse["verse"] - 3, verse["verse"] + 3)).fetchall()
    return {"verse": verse, "context": [{"verse": r["verse"], "text": r["text"]} for r in rows],
            "questions": QUESTIONS, "reflection": None}


def lookup_range(con, ref: str, table: str = "verses") -> list[dict]:
    """`table` is one of chat.VERSIONS's, never anything typed. 'Matthew 5:3-12' or 'John 3:16' -> every verse in that span, in order."""
    m = re.match(r"^(.+) (\d+):(\d+)(?:-(\d+))?$", ref)
    book = resolve_book(con, m.group(1)) if m else None
    if not book:
        return []
    v1 = int(m.group(3)); v2 = int(m.group(4) or v1)
    rows = con.execute(
        f"""SELECT b.name, v.chapter, v.verse, v.text FROM {table} v JOIN books b ON b.id = v.book_id
           WHERE v.book_id = ? AND v.chapter = ? AND v.verse BETWEEN ? AND ? ORDER BY v.verse""",
        (book["id"], int(m.group(2)), v1, v2)).fetchall()
    return [_verse_dict(r) for r in rows]
