"""Chat = retrieval first, then answer.

1. RETRIEVE  find verses relevant to the question (our database, not the AI's memory)
2. ANSWER    give the AI ONLY those verses and tell it to answer from them
3. CHECK     verify every verse the AI cites was really one we handed it
"""
import json
import re

from .home import CONCEPTS, CUES, NAMED, PEOPLE, lookup_range
from .llm import log_failure
from .search import _verse_dict

STOPWORDS = set(
    """a an the and or but if of to in on at by for with about from is are was were be been being am
    do does did what who whom which when where why how can could should would will shall may might must
    i me my we our you your he she it they them his her its their this that these those say says said
    bible scripture scriptures verse verses tell explain teach teaches taught mean means there any some
    more than then so as not no yes please give show find want know learn like much many very also just
    into over under up down out has have had get got let make made""".split()
)

SYSTEM_PROMPT = """You are a Bible study assistant. You answer ONLY from the {name} passages \
supplied in the user's message.

Rules:
- Use only the supplied passages. Never add verses, quotes, or claims from outside them.
- Cite every point with its reference in square brackets exactly as given, right after the claim, like this: Jesus says to forgive others [Matthew 6:14]. Never write a reference any other way.
- Never type scripture words yourself. To show what a verse says, put its reference in double square brackets on a line of its own, like [[Matthew 6:14]] (a range such as [[Matthew 5:3-4]] works too), and the app will insert the exact text. In your own sentences, paraphrase in plain words, cite with single brackets like [Matthew 6:14], and do not use quotation marks.
- The passages are listed most relevant first. Build your answer around the first ones, and skip any passage that does not clearly address the question.
- If the passages do not address the question, say so plainly and suggest a different search.
- Be clear and gentle. Describe what the text says; do not push a denominational position."""

# The Bibles Ask can answer from: the name, and the tables in bible.db. Only ones in the public domain belong here.
VERSIONS = {"KJV": ("King James Version", "verses"), "BSB": ("Berean Standard Bible", "bsb"),
            "BBE": ("Bible in Basic English", "bbe"), "WEB": ("World English Bible", "web")}

BOOKS = ['Genesis', 'Exodus', 'Leviticus', 'Numbers', 'Deuteronomy', 'Joshua', 'Judges', 'Ruth', '1 Samuel', '2 Samuel', '1 Kings', '2 Kings', '1 Chronicles', '2 Chronicles', 'Ezra', 'Nehemiah', 'Esther', 'Job', 'Psalms', 'Proverbs', 'Ecclesiastes', 'Song of Solomon', 'Isaiah', 'Jeremiah', 'Lamentations', 'Ezekiel', 'Daniel', 'Hosea', 'Joel', 'Amos', 'Obadiah', 'Jonah', 'Micah', 'Nahum', 'Habakkuk', 'Zephaniah', 'Haggai', 'Zechariah', 'Malachi', 'Matthew', 'Mark', 'Luke', 'John', 'Acts', 'Romans', '1 Corinthians', '2 Corinthians', 'Galatians', 'Ephesians', 'Philippians', 'Colossians', '1 Thessalonians', '2 Thessalonians', '1 Timothy', '2 Timothy', 'Titus', 'Philemon', 'Hebrews', 'James', '1 Peter', '2 Peter', '1 John', '2 John', '3 John', 'Jude', 'Revelation']
ALIASES = {"Psalm": "Psalms", "Song of Songs": "Song of Solomon"}
_NAMES = "|".join(re.escape(n) for n in sorted(BOOKS + list(ALIASES), key=len, reverse=True))
_RANGE = r"(\d+):(\d+)(?:\s*[-\u2010-\u2015\u2212]\s*(\d+))?"
# Models don't always cite the way they're told, so accept [John 3:16], (John 3:16), **John 3:16** and plain text.
# Square brackets accept ANY book name, so an invented reference like [Hezekiah 9:9] is caught and flagged.
BRACKET_RE = re.compile(r"\[((?:[1-3] )?[A-Z][A-Za-z]+(?: [A-Za-z]+)*) " + _RANGE + r"\]")
PLAIN_RE = re.compile(r"(?<![A-Za-z0-9])(" + _NAMES + r")\s+" + _RANGE)


def crude_stem(word: str) -> str:
    """Very rough stemmer so 'forgiveness' can find 'forgive', 'forgiven', 'forgiveth'."""
    for suffix in ("ings", "ing", "eth", "est", "ness", "ers", "er", "ed", "es", "s", "ly"):
        if word.endswith(suffix) and len(word) - len(suffix) >= 4:
            word = word[: -len(suffix)]
            break
    return word[:-1] if word.endswith("e") and len(word) > 4 else word


def keywords_from_question(question: str) -> list[str]:
    words = re.findall(r"[a-z]+", question.lower().replace("'s", ""))
    seen, out = set(), []
    for w in words:
        if w not in STOPWORDS and len(w) > 2 and w not in seen:
            seen.add(w)
            out.append(w)
    return out


def expand_keywords(llm, question: str, version: str = "KJV") -> list[str]:
    """Optional: ask the AI for search words in that Bible's style (forgive -> forgave, mercy, pardon)."""
    style = {"KJV": "King James English", "BBE": "very simple modern English"}.get(version, "plain modern English")
    try:
        text = llm.complete(
            f"Return ONLY a JSON array of up to 8 single lowercase words, in {style}, "
            f"best for searching the {VERSIONS[version][0]} for the user's question. Include synonyms.",
            [{"role": "user", "content": question}], max_tokens=200)
        words = json.loads(text[text.index("["): text.rindex("]") + 1])
        return [w.lower() for w in words if isinstance(w, str) and w.isalpha()]
    except Exception as e:
        log_failure(e)
        return []


def in_version(con, verses: list[dict], version: str) -> list[dict]:
    """The same verses in the words of another Bible. Ones it doesn't have are left out."""
    if version == "KJV":
        return verses
    out = []
    for v in verses:
        row = con.execute(f"""SELECT t.text FROM {VERSIONS[version][1]} t JOIN books b ON b.id = t.book_id
                              WHERE b.name = ? AND t.chapter = ? AND t.verse = ?""", (v["book"], v["chapter"], v["verse"])).fetchone()
        if row:
            out.append({**v, "text": row["text"]})
    return out


def retrieve(con, keywords: list[str], limit: int = 12, version: str = "KJV") -> list[dict]:
    """Rank verses by how well they match ANY keyword (rare words count for more: BM25)."""
    terms = []
    for k in keywords:
        stem = crude_stem(k)
        terms.append(f'"{stem}"*' if len(stem) >= 3 else f'"{stem}"')
    if not terms:
        return []
    table = VERSIONS[version][1]
    rows = con.execute(
        f"""SELECT b.name, v.chapter, v.verse, v.text
           FROM {table}_fts
           JOIN {table} v ON v.id = {table}_fts.rowid
           JOIN books  b ON b.id = v.book_id
           WHERE {table}_fts MATCH ?
           ORDER BY bm25({table}_fts)
           LIMIT ?""",
        (" OR ".join(terms), limit),
    ).fetchall()
    return [_verse_dict(r) for r in rows]


def check_citations(answer: str, verses: list[dict]) -> tuple[list[str], list[str]]:
    """Split the answer's citations into verified (we supplied them) and unverified."""
    allowed = {(v["book"], v["chapter"], v["verse"]) for v in verses}
    seen, cited, unverified = set(), [], []
    for rx in (BRACKET_RE, PLAIN_RE):
        for m in rx.finditer(answer):
            book = ALIASES.get(m.group(1), m.group(1))
            ch, v1 = int(m.group(2)), int(m.group(3))
            v2 = int(m.group(4)) if m.group(4) else v1
            label = f"{book} {ch}:{v1}" + (f"-{v2}" if m.group(4) else "")
            if label in seen:
                continue
            seen.add(label)
            (cited if all((book, ch, v) in allowed for v in range(v1, v2 + 1)) else unverified).append(label)
    return cited, unverified


def topic_verses(con, keywords: list[str]) -> list[dict]:
    """Feelings (worry, weariness, guilt...) lead to the best-loved verses for that feeling."""
    from .home import TOPICS
    stems = {crude_stem(w) for w in keywords}
    out = []
    for topic, cues in CUES.items():
        if stems & {crude_stem(w) for w in cues.split()}:
            for ref in TOPICS[topic]:
                out += lookup_range(con, ref)
    return out


_CANON = {n.lower(): n for n in BOOKS} | {k.lower(): v for k, v in ALIASES.items()}
_REF_RE = re.compile(r"(?<![A-Za-z0-9])(" + _NAMES + r")\s+(\d+)(?::(\d+)(?:\s*[-\u2010-\u2015\u2212]\s*(\d+))?)?", re.I)


def explicit_references(con, question: str) -> list[dict]:
    """The person typed a reference ('John 3:16', 'psalm 23'): fetch exactly that."""
    out = []
    for m in _REF_RE.finditer(question):
        book, ch = _CANON[m.group(1).lower()], int(m.group(2))
        v1 = int(m.group(3)) if m.group(3) else 1
        v2 = int(m.group(4)) if m.group(4) else (v1 if m.group(3) else 12)
        out += lookup_range(con, f"{book} {ch}:{v1}-{min(v2, v1 + 11)}")
    return out


def curated(con, question: str, keywords: list[str]) -> list[dict]:
    """Verses we KNOW fit the question: named passages, typed references, feeling-matched verses."""
    q = re.sub(r"[^a-z' ]", " ", question.lower().replace("\u2019", "'"))
    picks: list[dict] = []
    for key, refs in NAMED.items():
        if key in q:
            for r in refs:
                picks += lookup_range(con, r)
    for name, refs in PEOPLE.items():
        if re.search(rf"\b(?:who (?:was|is|were)|tell me about|story of|life of)\s+(?:king |the prophet |the apostle )?{name}\b", q):
            for r in refs:
                picks += lookup_range(con, r)
    if re.search(r"\b(what is|what are|what does|how should|how do|how can|define|meaning of|say about|says about|teach about|teaches about|tell me about)\b", q):
        for key, refs in CONCEPTS.items():
            if re.search(rf"\b(?:{key})\b", q):
                for r in refs:
                    picks += lookup_range(con, r)
    picks += explicit_references(con, question)
    picks += topic_verses(con, keywords)
    out, seen = [], set()
    for v in picks:
        if v["reference"] not in seen:
            seen.add(v["reference"]); out.append(v)
    return out


def gather(con, question: str, keywords: list[str], limit: int = 14, extra=(), version: str = "KJV") -> list[dict]:
    """Curated verses first. When we have them, send only those, because extra loosely related
    verses make the AI pad its answer with noise. With nothing curated, fall back to plain word matching."""
    picks = curated(con, question, keywords)[:limit]
    out = in_version(con, picks, version)
    if not picks:                                  # the person's own words come first; AI-suggested words only fill in
        out = retrieve(con, keywords, 8, version)
        seen = {v["reference"] for v in out}
        for v in (retrieve(con, list(extra), 10, version) if extra else []):
            if len(out) >= 10:
                break
            if v["reference"] not in seen:
                seen.add(v["reference"]); out.append(v)
        return out
    return out


TOKEN_RE = re.compile(r"\[\[([^\[\]]+)\]\]")
INNER_RE = re.compile(r"^\s*([1-3]? ?[A-Za-z ]+?)\s+(\d+):(\d+)(?:\s*[-\u2010-\u2015\u2212]\s*(\d+))?\s*$")


def resolve_quote_tokens(answer: str, verses: list[dict]):
    """The AI writes [[John 3:16]]; the app supplies the exact words. A token for a verse we did not
    retrieve is removed and reported, so a made-up quote can never reach the screen."""
    by = {(v["book"], v["chapter"], v["verse"]): v for v in verses}
    quotes, bad = {}, []

    def repl(m):
        label = m.group(1).strip()
        p = INNER_RE.match(label)
        book = _CANON.get(p.group(1).lower().strip()) if p else None
        found = []
        if book:
            ch, v1 = int(p.group(2)), int(p.group(3))
            found = [by.get((book, ch, v)) for v in range(v1, int(p.group(4) or v1) + 1)]
        if not found or len(found) > 8 or any(x is None for x in found):
            bad.append(label)
            return ""
        quotes[label] = found
        return m.group(0)

    return TOKEN_RE.sub(repl, answer), quotes, bad


_DASHES = re.compile(r"[\u2010-\u2015\u2212]")
_DOUBLE = re.compile(r"\((" + r"(?:[1-3] )?[A-Za-z]+(?: [A-Za-z]+)* \d+:\d+(?:-\d+)?" + r")\)\s*\[\1\]")


def tidy_answer(text: str) -> str:
    """Fix dash look-alikes inside verse references and collapse '(Ref) [Ref]' into one citation."""
    text = re.sub(r"(\d+:\d+)\s*[\u2010-\u2015\u2212]\s*(\d+)", r"\1-\2", text)
    text = _DOUBLE.sub(r"[\1]", text)
    return re.sub(r"[ \t]+([.,;:])", r"\1", text)


def answer_question(con, llm, question: str, history: list[dict], version: str = "KJV") -> dict:
    keywords = keywords_from_question(question)
    extra: list[str] = []
    if llm is not None and not curated(con, question, keywords):    # nothing curated: ask the AI for extra search words
        extra = [w for w in expand_keywords(llm, question, version) if w not in keywords]
    verses = gather(con, question, keywords, extra=extra, version=version)
    keywords = list(dict.fromkeys(keywords + extra))

    base = {"keywords": keywords, "verses": verses, "cited": [], "unverified": [], "quotes": {}, "version": version}
    if not verses and curated(con, question, keywords):            # a few verses are only in some Bibles (Acts 8:37)
        return {**base, "mode": "no_results",
                "answer": f"The {VERSIONS[version][0]} doesn't have that verse in its text. Try the King James Version."}
    if not verses:
        return {**base, "mode": "no_results",
                "answer": "I couldn't find passages matching that. Try different words, or use the Search tab."}

    if llm is None:
        return {**base, "mode": "retrieval_only",
                "answer": "AI answers aren\u2019t available right now (not set up on this server, or today\u2019s free allowance is used up), "
                          "so here are the passages that best match your question:"}

    context = "\n".join(f"[{v['reference']}] {v['text']}" for v in verses)
    messages = [{"role": t["role"], "content": t["content"]} for t in history[-6:]]
    messages.append({"role": "user", "content": f"Passages:\n{context}\n\nQuestion: {question}"})
    try:
        answer = llm.complete(SYSTEM_PROMPT.replace("{name}", VERSIONS[version][0]), messages, max_tokens=700).strip()
    except Exception as e:
        log_failure(e)
        return {**base, "mode": "retrieval_only",
                "answer": "The AI service is unavailable right now. Here are the best-matching passages:"}

    if not answer:
        return {**base, "mode": "retrieval_only", "answer": "The AI didn't return an answer. Here are the best-matching passages:"}
    answer, quotes, bad = resolve_quote_tokens(tidy_answer(answer), verses)
    cited, unverified = check_citations(answer, verses)
    unverified += [b for b in bad if b not in unverified]
    return {**base, "mode": "ai", "answer": answer, "cited": cited, "unverified": unverified, "quotes": quotes}
