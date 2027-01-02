"""Friends: people who know each other add each other, then send verses, play trivia, read plans and pray together.

  WHO SEES WHAT   nothing here is public. Everything is checked against friend_links (are they friends?) or friend_members
                  (were they asked into this plan, challenge or group?) each time it is read, so removing or blocking
                  someone takes effect at once. Friends see the name someone picked, never their email address or account id:
                  `pid` stands for a person on the page.
  ADDING          a code that someone types sends a request, which its owner answers. An invite link is made by someone who
                  wants to be added, so opening it and saying yes is enough. It stops working after INVITE_DAYS.
  LINKS           friend_links has one row for each direction: 'asked', 'friends' (always both ways) or 'blocked'.
  POSTS           a verse with a short note, a prayer request, a one-tap cheer or a chat message. Sent to one friend (to_id), one group
                  (group_id) or, when both are empty, to all of the sender's friends.
  THINGS          what people do together: a trivia challenge, a reading plan, a verse to memorize, or a small group.
                  A thing with a group_id belongs to that group, and any member may join it.
  PROGRESS        how far someone is in a shared plan or verse is worked out from what their account already keeps
                  (chapters, memory), so nothing extra is reported. Joining is what lets the others see it.

Chats between two friends are in messages.py, profile pictures in pictures.py, and listening together is in listen.py.
"""
import json
import re
import secrets
import time

from . import accounts, community, db, home, listen, plans, trivia
from .chat import VERSIONS
from .personal import CARE_RE

NAME_MAX, NOTE_MAX, PRAYER_MAX, TITLE_MAX = 30, 200, 600, 40
FRIENDS_MAX, MEMBERS_MAX, THINGS_MAX, SEND_MAX = 200, 50, 60, 20
INVITE_DAYS, FEED_DAYS, TRIVIA_DAYS = 7, 60, 30
PASSAGES_MAX = 10               # in one post, each of up to ten verses in a row
LEARNED = 3                     # a verse counts as learned once it has been known three times, over several days
LETTERS = "23456789ABCDEFGHJKMNPQRSTUVWXYZ"      # nothing that looks like something else
CARE_NOTE = ("Your friends will see this. What you wrote sounds heavy, and you don't have to carry it alone. Please also reach out to "
             "someone you trust today. If you're in the United States you can call or text 988 at any time; elsewhere, a local crisis "
             "line or emergency number can help.")
CHEERS = {"keep": "Keep going!", "amen": "Amen!"}
DAY = 86400

db.register(
    """CREATE TABLE IF NOT EXISTS friend_profiles (
        user_id    TEXT    PRIMARY KEY,
        pid        TEXT    NOT NULL UNIQUE,         -- what the page calls this person
        name       TEXT    NOT NULL,
        code       TEXT    NOT NULL UNIQUE,
        invite     TEXT    NOT NULL DEFAULT '',     -- the secret in their invite link
        invite_at  BIGINT  NOT NULL DEFAULT 0,
        sharing    INTEGER NOT NULL DEFAULT 0,      -- 1: friends may see whether they have read today
        seen_post  BIGINT  NOT NULL DEFAULT 0,      -- the newest post when they last opened the Friends page
        created_at BIGINT  NOT NULL
    )""",
    """CREATE TABLE IF NOT EXISTS friend_links (
        user_id  TEXT   NOT NULL,
        other_id TEXT   NOT NULL,
        status   TEXT   NOT NULL,
        at       BIGINT NOT NULL,
        PRIMARY KEY (user_id, other_id)
    )""",
    "CREATE INDEX IF NOT EXISTS friend_links_other ON friend_links (other_id)",
    """CREATE TABLE IF NOT EXISTS friend_posts (
        id         {id},
        kind       TEXT   NOT NULL,
        user_id    TEXT   NOT NULL,
        to_id      TEXT   NOT NULL DEFAULT '',
        group_id   BIGINT NOT NULL DEFAULT 0,
        reference  TEXT   NOT NULL DEFAULT '',      -- 'John 3:16', or several: 'John 3:16-18; Romans 8:28 (BSB)'
        note       TEXT   NOT NULL DEFAULT '',
        created_at BIGINT NOT NULL
    )""",
    "CREATE INDEX IF NOT EXISTS friend_posts_from ON friend_posts (user_id, created_at)",
    "CREATE INDEX IF NOT EXISTS friend_posts_to ON friend_posts (to_id, created_at)",
    "CREATE INDEX IF NOT EXISTS friend_posts_group ON friend_posts (group_id, created_at)",
    """CREATE TABLE IF NOT EXISTS friend_reactions (
        post_id BIGINT NOT NULL,
        user_id TEXT   NOT NULL,
        PRIMARY KEY (post_id, user_id)
    )""",
    """CREATE TABLE IF NOT EXISTS friend_things (
        id         {id},
        kind       TEXT   NOT NULL,                 -- trivia, plan, memory or group
        owner_id   TEXT   NOT NULL,
        group_id   BIGINT NOT NULL DEFAULT 0,
        body       TEXT   NOT NULL,                 -- JSON, different for each kind
        created_at BIGINT NOT NULL
    )""",
    "CREATE INDEX IF NOT EXISTS friend_things_group ON friend_things (group_id)",
    """CREATE TABLE IF NOT EXISTS friend_members (
        thing_id BIGINT NOT NULL,
        user_id  TEXT   NOT NULL,
        status   TEXT   NOT NULL,                   -- 'asked' or 'in'
        by_id    TEXT   NOT NULL,                   -- who asked them
        state    TEXT   NOT NULL DEFAULT '{}',      -- JSON: trivia picks and score, or that a verse is learned
        at       BIGINT NOT NULL,
        PRIMARY KEY (thing_id, user_id)
    )""",
    "CREATE INDEX IF NOT EXISTS friend_members_user ON friend_members (user_id)",
)
db.add_column("friend_links", "seen", "BIGINT NOT NULL DEFAULT 0")           # the newest message user_id has seen in the chat with other_id
db.add_column("friend_profiles", "paused", "INTEGER NOT NULL DEFAULT 0")     # 1: the owner has stopped them writing to friends


class FriendError(Exception):
    """Carries a message that is safe and useful to show."""
    def __init__(self, message: str, status: int = 422):
        super().__init__(message)
        self.message, self.status = message, status


def _now() -> int:
    return int(time.time())


def _marks(items) -> str:
    return ", ".join("?" * len(items))


def _words(text: str, limit: int, what: str = "note") -> str:
    """Tidied, and turned back if it holds a link or a way to get in touch outside the app."""
    text = community.clean(text, limit)
    if community.LINK_RE.search(text) or community.EMAIL_RE.search(text) or community.PHONE_RE.search(community.BIBLE_REF_RE.sub("", text)):
        raise FriendError(f"Please leave links, email addresses and phone numbers out of your {what}.")
    return text


def _name(text: str) -> str:
    name = _words(text, NAME_MAX, "name").replace("\n", " ").strip()
    if not re.search(r"\w", name):
        raise FriendError("Please type a name your friends will know you by.")
    return name


# ---------- who is who ----------
def _newest(con) -> int:
    return con.run("SELECT COALESCE(MAX(id), 0) FROM friend_posts")[0][0]


def _me(con, uid: str) -> dict:
    rows = con.run("SELECT pid, name, code, sharing, seen_post FROM friend_profiles WHERE user_id = ?", (uid,))
    if not rows:
        raise FriendError("Choose the name your friends will see first.", 409)
    return dict(zip(("pid", "name", "code", "sharing", "seen_post"), rows[0]))


def may_write(con, uid: str) -> None:
    if con.run("SELECT 1 FROM friend_profiles WHERE user_id = ? AND paused = 1", (uid,)):
        raise FriendError("Sending to friends is turned off for your account after a report. If you think that's a mistake, write to us under Reviews and ideas.", 403)


def _status(con, a: str, b: str) -> str:
    rows = con.run("SELECT status FROM friend_links WHERE user_id = ? AND other_id = ?", (a, b))
    return rows[0][0] if rows else ""


def _link(con, a: str, b: str, status: str) -> None:
    con.run("INSERT INTO friend_links (user_id, other_id, status, at) VALUES (?, ?, ?, ?) "
            "ON CONFLICT (user_id, other_id) DO UPDATE SET status = excluded.status, at = excluded.at", (a, b, status, _now()))


def _unlink(con, a: str, b: str) -> None:
    """Forget a's side, but never b's wish to keep a blocked."""
    con.run("DELETE FROM friend_links WHERE (user_id = ? AND other_id = ?) OR (user_id = ? AND other_id = ? AND status <> 'blocked')", (a, b, b, a))


def _blocked(con, uid: str) -> set[str]:
    """Everyone kept apart from this person, whoever did the blocking."""
    return {b if a == uid else a for a, b in
            con.run("SELECT user_id, other_id FROM friend_links WHERE status = 'blocked' AND (user_id = ? OR other_id = ?)", (uid, uid))}


def _friend_ids(con, uid: str, pids: list[str]) -> list[str]:
    """The account ids behind these pids. Anyone who isn't a friend refuses the whole request."""
    pids = list(dict.fromkeys(pids))[:SEND_MAX]
    if not pids:
        raise FriendError("Choose at least one friend.")
    rows = con.run(f"SELECT p.user_id FROM friend_profiles p JOIN friend_links l ON l.other_id = p.user_id "
                   f"WHERE l.user_id = ? AND l.status = 'friends' AND p.pid IN ({_marks(pids)})", (uid, *pids))
    if len(rows) != len(pids):
        raise FriendError("You can only do this with your friends.", 403)
    return [r[0] for r in rows]


def _person(con, pid: str) -> tuple[str, str]:
    rows = con.run("SELECT user_id, name FROM friend_profiles WHERE pid = ?", (pid,))
    if not rows:
        raise FriendError("That person could not be found.", 404)
    return rows[0]


def _new_code(con) -> str:
    while True:
        code = "".join(secrets.choice(LETTERS) for _ in range(8))
        if not con.run("SELECT 1 FROM friend_profiles WHERE code = ?", (code,)):
            return code


def save_me(uid: str, name: str, sharing: bool) -> None:
    name = _name(name)
    with db.transaction() as con:
        if con.run("SELECT 1 FROM friend_profiles WHERE user_id = ?", (uid,)):
            con.run("UPDATE friend_profiles SET name = ?, sharing = ? WHERE user_id = ?", (name, int(sharing), uid))
        else:
            con.run("INSERT INTO friend_profiles (user_id, pid, name, code, sharing, seen_post, created_at) VALUES (?, ?, ?, ?, ?, ?, ?) "
                    "ON CONFLICT (user_id) DO NOTHING", (uid, secrets.token_hex(8), name, _new_code(con), int(sharing), _newest(con), _now()))


def new_code(uid: str) -> None:
    """The old code and invite link stop working."""
    with db.transaction() as con:
        _me(con, uid)
        con.run("UPDATE friend_profiles SET code = ?, invite = '', invite_at = 0 WHERE user_id = ?", (_new_code(con), uid))


def invite(uid: str) -> str:
    """The secret for this person's invite link. A link always has most of its days left when it is handed out."""
    with db.transaction() as con:
        _me(con, uid)
        token, at = con.run("SELECT invite, invite_at FROM friend_profiles WHERE user_id = ?", (uid,))[0]
        if not token or at < _now() - 2 * DAY:
            token = secrets.token_urlsafe(16)
            con.run("UPDATE friend_profiles SET invite = ?, invite_at = ? WHERE user_id = ?", (token, _now(), uid))
        return token


def _inviter(con, token: str) -> tuple[str, str]:
    rows = con.run("SELECT user_id, name FROM friend_profiles WHERE invite = ? AND invite_at > ?", (token, _now() - INVITE_DAYS * DAY)) if token else []
    if not rows:
        raise FriendError("This invite link has expired. Ask your friend for a new one.", 404)
    return rows[0]


def who_invited(token: str) -> str:
    with db.connect() as con:
        return _inviter(con, token)[1]


def _befriend(con, a: str, b: str) -> None:
    for uid in (a, b):
        if con.run("SELECT COUNT(*) FROM friend_links WHERE user_id = ? AND status = 'friends'", (uid,))[0][0] >= FRIENDS_MAX:
            raise FriendError("That friends list is full.", 409)
    _link(con, a, b, "friends")
    _link(con, b, a, "friends")


def add(uid: str, code: str, token: str, tell) -> dict:
    """By typed code (they must say yes) or by invite link (they already have)."""
    with db.transaction() as con:
        me = _me(con, uid)
        if token:
            other, name = _inviter(con, token)
        else:
            rows = con.run("SELECT user_id, name FROM friend_profiles WHERE code = ?", (re.sub(r"[^A-Z0-9]", "", code.upper()),))
            if not rows:
                raise FriendError("No one has that code. Please check it with your friend.", 404)
            other, name = rows[0]
        if other == uid:
            raise FriendError("That one is yours. Send it to a friend.")
        mine, theirs = _status(con, uid, other), _status(con, other, uid)
        if mine == "friends":
            return {"status": "friends", "name": name}
        if theirs == "blocked":                                # never say so: it looks like a request that wasn't answered
            if token:
                raise FriendError("This invite link has expired. Ask your friend for a new one.", 404)
            return {"status": "asked", "name": name}
        if token or theirs == "asked":
            _befriend(con, uid, other)
            tell([other], f"{me['name']} is now your friend", "Say hello with a verse.", "/?tab=friends", f"friend-{me['pid']}")
            return {"status": "friends", "name": name, "new": True}
        if mine != "asked":
            _link(con, uid, other, "asked")
            tell([other], f"{me['name']} wants to be your friend", "Open Friends to answer.", "/?tab=friends", f"friend-{me['pid']}")
        return {"status": "asked", "name": name}


def answer(uid: str, pid: str, act: str, tell) -> None:
    """accept, decline, cancel (my own request), remove, block or unblock"""
    with db.transaction() as con:
        me = _me(con, uid)
        other, _ = _person(con, pid)
        mine, theirs = _status(con, uid, other), _status(con, other, uid)
        if other == uid:
            raise FriendError("That is you.")
        if act == "accept":
            if theirs != "asked":
                raise FriendError("That request is no longer waiting.", 404)
            _befriend(con, uid, other)
            tell([other], f"{me['name']} said yes", "You are friends now. Say hello with a verse.", "/?tab=friends", f"friend-{me['pid']}")
        elif act == "decline" and theirs == "asked":
            con.run("DELETE FROM friend_links WHERE user_id = ? AND other_id = ?", (other, uid))
        elif act == "cancel" and mine == "asked":
            con.run("DELETE FROM friend_links WHERE user_id = ? AND other_id = ?", (uid, other))
        elif act == "unblock" and mine == "blocked":
            con.run("DELETE FROM friend_links WHERE user_id = ? AND other_id = ?", (uid, other))
        elif act in ("remove", "block"):
            known = mine or theirs or con.run(
                "SELECT 1 FROM friend_members a JOIN friend_members b ON a.thing_id = b.thing_id WHERE a.user_id = ? AND b.user_id = ?", (uid, other))
            if not known:
                raise FriendError("That person could not be found.", 404)
            if act == "remove" and mine != "friends":
                return
            _unlink(con, uid, other)
            if act == "block":
                _link(con, uid, other, "blocked")
            # what the two of them were doing together ends; groups have other people in them, so those stay
            for thing, owner in con.run("SELECT t.id, t.owner_id FROM friend_things t JOIN friend_members a ON a.thing_id = t.id AND a.user_id = ? "
                                        "JOIN friend_members b ON b.thing_id = t.id AND b.user_id = ? WHERE t.kind <> 'group' AND t.group_id = 0", (uid, other)):
                _leave(con, thing, other if owner == uid else uid)
            listen.part(uid, other)


# ---------- sending ----------
def _in_group(con, uid: str, group: int) -> dict:
    rows = con.run("SELECT t.body, t.owner_id FROM friend_things t JOIN friend_members m ON m.thing_id = t.id "
                   "WHERE t.id = ? AND t.kind = 'group' AND m.user_id = ? AND m.status = 'in'", (group, uid))
    if not rows:
        raise FriendError("You are not in that group.", 404)
    return {**json.loads(rows[0][0]), "owner": rows[0][1]}


def _others(con, uid: str, thing: int) -> list[str]:
    """Everyone else who is in it, without anyone blocked either way."""
    apart = _blocked(con, uid)
    return [r[0] for r in con.run("SELECT user_id FROM friend_members WHERE thing_id = ? AND status = 'in' AND user_id <> ?", (thing, uid)) if r[0] not in apart]


def _passage(bible, reference: str) -> dict:
    """'John 3:16' is the KJV; 'John 3:16 (BSB)' is another public-domain Bible. No others may be copied this freely."""
    m = re.match(r"^(.+) \((\w+)\)$", reference)
    version = m.group(2) if m else "KJV"
    verses = home.lookup_range(bible, m.group(1) if m else reference, VERSIONS[version][1]) if version in VERSIONS else []
    if not 1 <= len(verses) <= 10:
        raise FriendError("Please choose a verse, such as John 3:16.")
    first = verses[0]["reference"]
    return {"reference": first + (f"-{verses[-1]['verse']}" if len(verses) > 1 else "") + (f" ({version})" if version != "KJV" else ""), "text": " ".join(v["text"] for v in verses), "link": verses[0]["link"]}


def _passages(bible, reference: str) -> list[dict]:
    """Several verses sent together are kept as one reference, 'John 3:16-18; Romans 8:28'."""
    parts = [p.strip() for p in reference.split(";") if p.strip()]
    if len(parts) > PASSAGES_MAX:
        raise FriendError(f"Please send up to {PASSAGES_MAX} passages at a time.")
    return [_passage(bible, p) for p in parts or [""]]


def send(bible, uid: str, kind: str, to: list[str], group: int, reference: str, note: str, tell) -> dict:
    """A verse goes to chosen friends or a group, a prayer request to all friends or a group, a cheer to one friend."""
    with db.transaction() as con:
        me = _me(con, uid)
        name = me["name"]
        if kind != "cheer":                                    # a cheer has no words of their own
            may_write(con, uid)
        where = _in_group(con, uid, group) if group else None
        if kind == "verse":
            reference, note = "; ".join(p["reference"] for p in _passages(bible, reference)), _words(note, NOTE_MAX)
        elif kind == "prayer":
            reference, note = "", _words(note, PRAYER_MAX, "prayer request")
            if len(note) < 3:
                raise FriendError("Please write what you would like prayer for.")
        else:
            reference, note, group = "", note if note in CHEERS else "keep", 0
        if group:
            people, rows = _others(con, uid, group), [""]
        elif kind == "prayer":
            people, rows = [r[0] for r in con.run("SELECT other_id FROM friend_links WHERE user_id = ? AND status = 'friends'", (uid,))], [""]
            if not people:
                raise FriendError("Add a friend first, so there is someone to pray with you.")
        else:
            people = rows = _friend_ids(con, uid, to)
        if kind == "cheer":                                    # one a day is a joy, ten are a nuisance
            had = {r[0] for r in con.run("SELECT to_id FROM friend_posts WHERE user_id = ? AND kind = 'cheer' AND created_at > ?", (uid, _now() - 20 * 3600))}
            people = rows = [p for p in people if p not in had]
        for to_id in rows:
            post = con.run("INSERT INTO friend_posts (kind, user_id, to_id, group_id, reference, note, created_at) VALUES (?, ?, ?, ?, ?, ?, ?) RETURNING id",
                           (kind, uid, to_id, group, reference, note, _now()))[0][0]
        if people:
            url, inside = f"/?tab=friends&group={group}" if group else "/?tab=friends", f" in {where['name']}" if group else ""
            some, short = "some verses" if ";" in reference or "-" in reference else "a verse", reference if len(reference) < 90 else reference[:86].rsplit(";", 1)[0] + "; ..."
            title, body = {"verse": (f"{name} shared {some}{inside}" if group else f"{name} sent you {some}", f"{short}. {note}" if note else short),
                           "prayer": (f"{name} asked for prayer{inside}", note if len(note) < 120 else note[:117] + "..."),
                           "cheer": (f"{name} is cheering you on", CHEERS.get(note, ""))}[kind]
            tell(people, title, body, url, f"post-{post}")
    return {"sent": len(people), "care": CARE_NOTE if CARE_RE.search(note) else ""}


def _can_see(con, uid: str, post: int) -> tuple:
    rows = con.run("SELECT kind, user_id, to_id, group_id, reference FROM friend_posts WHERE id = ?", (post,))
    if rows:
        kind, author, to_id, group, _ = rows[0]
        if author == uid or (author not in _blocked(con, uid) and (
                (group and con.run("SELECT 1 FROM friend_members WHERE thing_id = ? AND user_id = ? AND status = 'in'", (group, uid)))
                or (not group and to_id in ("", uid) and _status(con, uid, author) == "friends"))):
            return rows[0]
    raise FriendError("That is no longer here.", 404)


def react(uid: str, post: int, tell) -> None:
    """Amen on a verse or a cheer, or I prayed on a prayer request"""
    with db.transaction() as con:
        me = _me(con, uid)
        kind, author, _, group, reference = _can_see(con, uid, post)
        if author == uid or not con.run("INSERT INTO friend_reactions (post_id, user_id) VALUES (?, ?) ON CONFLICT (post_id, user_id) DO NOTHING RETURNING post_id", (post, uid)):
            return
        title, body = (f"{me['name']} prayed for you", "You are not alone in this.") if kind == "prayer" else (f"{me['name']} said Amen", reference)
        tell([author], title, body, f"/?tab=friends&group={group}" if group else "/?tab=friends", f"react-{post}")


def delete_post(uid: str, post: int) -> None:
    """The writer may take it back for everyone, and a group's owner may clear it from the group."""
    with db.transaction() as con:
        _, author, _, group, _ = _can_see(con, uid, post)
        if author != uid and not (group and _in_group(con, uid, group)["owner"] == uid):
            raise FriendError("Only the person who sent it can delete it.", 403)
        con.run("DELETE FROM friend_reactions WHERE post_id = ?", (post,))
        con.run("DELETE FROM friend_posts WHERE id = ?", (post,))


# ---------- doing things together ----------
_plans: dict[str, dict] = {}


def _plan(bible, key: str) -> dict:
    if not _plans:
        _plans.update({p["id"]: p for p in plans.plans(bible)})
    if key not in _plans:
        raise FriendError("That reading plan isn't here any more.", 404)
    return _plans[key]


def _ask(con, thing: int, uid: str, people: list[str]) -> list[str]:
    new = []
    for other in people:
        if con.run("INSERT INTO friend_members (thing_id, user_id, status, by_id, at) VALUES (?, ?, 'asked', ?, ?) "
                   "ON CONFLICT (thing_id, user_id) DO NOTHING RETURNING user_id", (thing, other, uid, _now())):
            new.append(other)
    if con.run("SELECT COUNT(*) FROM friend_members WHERE thing_id = ?", (thing,))[0][0] > MEMBERS_MAX:
        raise FriendError(f"That is the limit: {MEMBERS_MAX} people.", 409)
    return new


def _asking(kind: str, body: dict, name: str, inside: str) -> tuple[str, str]:
    return {"trivia": (f"{name} challenged you{inside}", f"{body.get('label')} trivia, {len(body.get('questions', []))} questions. Can you beat their score?"),
            "plan": (f"Read with {name}{inside}", f"{body.get('title')}. Join and keep each other going."),
            "memory": (f"Learn a verse with {name}{inside}", str(body.get("reference"))),
            "group": (f"{name} invited you to a group", str(body.get("name")))}[kind]


def start(bible, uid: str, kind: str, to: list[str], group: int, what: str, tell) -> int:
    """what: the trivia category, the plan, the verse or the group's name"""
    with db.transaction() as con:
        me = _me(con, uid)
        if kind == "trivia":
            labels = {c["key"]: c["label"] for c in trivia.all_categories()}
            if what not in labels:
                raise FriendError("Choose a category.")
            body = {"category": what, "label": labels[what], "questions": trivia.get_questions(what, 8)}
        elif kind == "plan":
            body = {"plan": what, "title": _plan(bible, what)["title"]}
        elif kind == "memory":
            body = {"reference": _passage(bible, re.split(r"-| \(", what)[0])["reference"]}
        else:
            body, group = {"name": _words(what, TITLE_MAX, "group name").replace("\n", " ")}, 0
            if not re.search(r"\w", body["name"]):
                raise FriendError("Please give your group a name.")
        where = _in_group(con, uid, group) if group else None
        people = [] if group or (kind == "group" and not to) else _friend_ids(con, uid, to)
        if con.run("SELECT COUNT(*) FROM friend_things WHERE owner_id = ? AND (kind <> 'trivia' OR created_at > ?)", (uid, _now() - TRIVIA_DAYS * DAY))[0][0] >= THINGS_MAX:
            raise FriendError("You have a lot going on already. Leave something first.", 409)
        thing = con.run("INSERT INTO friend_things (kind, owner_id, group_id, body, created_at) VALUES (?, ?, ?, ?, ?) RETURNING id",
                        (kind, uid, group, json.dumps(body, ensure_ascii=False), _now()))[0][0]
        con.run("INSERT INTO friend_members (thing_id, user_id, status, by_id, at) VALUES (?, ?, 'in', ?, ?)", (thing, uid, uid, _now()))
        _ask(con, thing, uid, people)
        people = _others(con, uid, group) if group else people
        if people:
            tell(people, *_asking(kind, body, me["name"], f" in {where['name']}" if group else ""), f"/?tab=friends&thing={thing}", f"thing-{thing}")
        return thing


def _thing(con, uid: str, thing: int) -> dict:
    """With how this person stands to it: 'in', 'asked', or 'open' when it belongs to a group they are in"""
    rows = con.run("SELECT id, kind, owner_id, group_id, body, created_at FROM friend_things WHERE id = ?", (thing,))
    if rows:
        t = dict(zip(("id", "kind", "owner", "group", "body", "at"), rows[0]))
        mine = con.run("SELECT status, state FROM friend_members WHERE thing_id = ? AND user_id = ?", (thing, uid))
        inside = t["group"] and con.run("SELECT 1 FROM friend_members WHERE thing_id = ? AND user_id = ? AND status = 'in'", (t["group"], uid))
        if inside or (mine and not t["group"]):
            return {**t, "body": json.loads(t["body"]), "status": mine[0][0] if mine else "open", "state": json.loads(mine[0][1]) if mine else {}}
    raise FriendError("That is no longer here.", 404)


def join(uid: str, thing: int, tell) -> None:
    with db.transaction() as con:
        me, t = _me(con, uid), _thing(con, uid, thing)
        if t["status"] == "in":
            return
        con.run("INSERT INTO friend_members (thing_id, user_id, status, by_id, at) VALUES (?, ?, 'in', ?, ?) "
                "ON CONFLICT (thing_id, user_id) DO UPDATE SET status = 'in', at = excluded.at", (thing, uid, uid, _now()))
        what = {"plan": t["body"].get("title"), "memory": t["body"].get("reference"), "group": t["body"].get("name")}.get(t["kind"])
        if what and t["owner"] not in _blocked(con, uid):
            tell([t["owner"]], f"{me['name']} joined you", what, f"/?tab=friends&{'group' if t['kind'] == 'group' else 'thing'}={thing}", f"join-{thing}-{me['pid']}")


def _delete_thing(con, thing: int) -> None:
    for (child,) in con.run("SELECT id FROM friend_things WHERE group_id = ?", (thing,)):
        _delete_thing(con, child)
    con.run("DELETE FROM friend_reactions WHERE post_id IN (SELECT id FROM friend_posts WHERE group_id = ?)", (thing,))
    con.run("DELETE FROM friend_posts WHERE group_id = ?", (thing,))
    con.run("DELETE FROM friend_members WHERE thing_id = ?", (thing,))
    con.run("DELETE FROM friend_things WHERE id = ?", (thing,))


def _leave(con, thing: int, uid: str) -> None:
    """Whoever has been there longest looks after it next. With nobody left, it is gone."""
    for (child,) in con.run("SELECT t.id FROM friend_things t JOIN friend_members m ON m.thing_id = t.id WHERE t.group_id = ? AND m.user_id = ?", (thing, uid)):
        _leave(con, child, uid)
    con.run("DELETE FROM friend_members WHERE thing_id = ? AND user_id = ?", (thing, uid))
    left = con.run("SELECT user_id FROM friend_members WHERE thing_id = ? AND status = 'in' ORDER BY at, user_id LIMIT 1", (thing,))
    if not left:
        _delete_thing(con, thing)
    else:
        con.run("UPDATE friend_things SET owner_id = ? WHERE id = ? AND owner_id = ?", (left[0][0], thing, uid))


def leave(uid: str, thing: int) -> None:
    """Also how someone says no to being asked"""
    with db.transaction() as con:
        if _thing(con, uid, thing)["status"] != "open":
            _leave(con, thing, uid)


def delete_thing(uid: str, thing: int) -> None:
    with db.transaction() as con:
        if _thing(con, uid, thing)["owner"] != uid:
            raise FriendError("Only the person who started it can delete it.", 403)
        _delete_thing(con, thing)


def ask_more(uid: str, thing: int, to: list[str], tell) -> None:
    with db.transaction() as con:
        me, t = _me(con, uid), _thing(con, uid, thing)
        if t["status"] != "in" or t["group"]:
            raise FriendError("Join it first.", 403)
        apart = _blocked(con, t["owner"])
        new = _ask(con, thing, uid, [p for p in _friend_ids(con, uid, to) if p not in apart])
        if new:
            tell(new, *_asking(t["kind"], t["body"], me["name"], ""), f"/?tab=friends&thing={thing}", f"thing-{thing}")


def take_out(uid: str, thing: int, pid: str) -> None:
    with db.transaction() as con:
        if _thing(con, uid, thing)["owner"] != uid:
            raise FriendError("Only the person who started it can do that.", 403)
        other, _ = _person(con, pid)
        if other != uid:
            _leave(con, thing, other)


def play(uid: str, thing: int, picks: list[int], tell) -> None:
    """The server keeps the score. Everyone plays once."""
    with db.transaction() as con:
        me, t = _me(con, uid), _thing(con, uid, thing)
        if t["kind"] != "trivia" or len(picks) != len(t["body"]["questions"]):
            raise FriendError("Please answer every question.")
        if "score" in t["state"]:
            raise FriendError("You have already played this one.", 409)
        score = sum(p == q["answer"] for p, q in zip(picks, t["body"]["questions"]))
        con.run("INSERT INTO friend_members (thing_id, user_id, status, by_id, state, at) VALUES (?, ?, 'in', ?, ?, ?) "
                "ON CONFLICT (thing_id, user_id) DO UPDATE SET status = 'in', state = excluded.state", (thing, uid, uid, json.dumps({"picks": picks, "score": score}), _now()))
        played = [u for u, s in con.run("SELECT user_id, state FROM friend_members WHERE thing_id = ?", (thing,)) if "score" in json.loads(s) and u in _others(con, uid, thing)]
        if played:
            tell(played, f"{me['name']} finished the trivia challenge", "See how your scores compare.", f"/?tab=friends&thing={thing}", f"thing-{thing}")


def learned(uid: str, changes: list[dict], tell) -> None:
    """Called after an account is saved: if a verse they are learning with someone has just been learned, tell the others once."""
    done = [c["key"] for c in changes if c["kind"] == "memory" and c["value"] and c["value"].get("level") == LEARNED]
    if not done:
        return
    with db.transaction() as con:
        for thing, body, state in con.run("SELECT t.id, t.body, m.state FROM friend_things t JOIN friend_members m ON m.thing_id = t.id "
                                          "WHERE t.kind = 'memory' AND m.user_id = ? AND m.status = 'in'", (uid,)):
            reference = json.loads(body)["reference"]
            if reference in done and not json.loads(state).get("learned"):
                con.run("UPDATE friend_members SET state = ? WHERE thing_id = ? AND user_id = ?", (json.dumps({"learned": True}), thing, uid))
                tell(_others(con, uid, thing), f"{_me(con, uid)['name']} has learned {reference}", "Send them an Amen, and keep practising yours.", f"/?tab=friends&thing={thing}", f"learned-{thing}")


# ---------- the page ----------
def _unread(con, uid: str) -> dict[str, int]:
    """Chat messages not seen yet: account id of the friend -> how many"""
    return dict(con.run("SELECT p.user_id, COUNT(*) FROM friend_posts p JOIN friend_links l ON l.user_id = p.to_id AND l.other_id = p.user_id "
                        "WHERE p.to_id = ? AND p.kind = 'chat' AND l.status = 'friends' AND p.id > l.seen GROUP BY p.user_id", (uid,)))


def _latest(con, uid: str) -> dict[str, dict]:
    """The last thing in each chat, to show beside the friend's name"""
    rows = con.run("SELECT user_id, to_id, kind, reference, note, created_at FROM friend_posts WHERE id IN (SELECT MAX(id) FROM friend_posts "
                   "WHERE group_id = 0 AND to_id <> '' AND (user_id = ? OR to_id = ?) GROUP BY CASE WHEN user_id < to_id THEN user_id ELSE to_id END, "
                   "CASE WHEN user_id < to_id THEN to_id ELSE user_id END)", (uid, uid))
    return {to if a == uid else a: {"mine": a == uid, "text": reference or CHEERS.get(note, note)[:80] if kind != "chat" else note[:80], "at": at}
            for a, to, kind, reference, note, at in rows}


def news(uid: str) -> int:
    """How many things are waiting, for the dot on the menu"""
    with db.connect() as con:
        rows = con.run("SELECT seen_post FROM friend_profiles WHERE user_id = ?", (uid,))
        if not rows:
            return 0
        return (con.run("SELECT COUNT(*) FROM friend_links WHERE other_id = ? AND status = 'asked'", (uid,))[0][0]
                + con.run("SELECT COUNT(*) FROM friend_members WHERE user_id = ? AND status = 'asked'", (uid,))[0][0]
                + sum(_unread(con, uid).values()) + sum(p["new"] for p in _feed(con, uid, rows[0][0], _names(con, uid))))


def _names(con, uid: str) -> dict[str, dict]:
    """This person's friends: account id -> what the page may know"""
    return {u: {"pid": pid, "name": name, "sharing": bool(sharing), "since": at, "pic": pic or ""} for u, pid, name, sharing, at, pic in
            con.run("SELECT p.user_id, p.pid, p.name, p.sharing, l.at, c.pic FROM friend_links l JOIN friend_profiles p ON p.user_id = l.other_id "
                    "LEFT JOIN profile_pictures c ON c.user_id = p.user_id "
                    "WHERE l.user_id = ? AND l.status = 'friends'", (uid,))}


def _feed(con, uid: str, seen_post: int, friends: dict, bible=None, group: int = 0) -> list[dict]:
    apart, since = _blocked(con, uid), _now() - FEED_DAYS * DAY
    columns = ("SELECT p.id, p.kind, p.user_id, f.pid, f.name, p.to_id, p.group_id, p.reference, p.note, p.created_at, g.body, g.owner_id FROM friend_posts p "
               "JOIN friend_profiles f ON f.user_id = p.user_id LEFT JOIN friend_things g ON g.id = p.group_id WHERE p.created_at > ? AND p.kind <> 'chat' AND ")
    if group:
        rows = con.run(columns + "p.group_id = ? ORDER BY p.id DESC LIMIT 100", (since, group))
    else:
        rows = con.run(columns + "(p.user_id = ? OR p.to_id = ? OR (p.to_id = '' AND p.group_id = 0 AND p.user_id IN "
                       "(SELECT other_id FROM friend_links WHERE user_id = ? AND status = 'friends')) OR p.group_id IN "
                       "(SELECT thing_id FROM friend_members WHERE user_id = ? AND status = 'in')) ORDER BY p.id DESC LIMIT 100", (since, uid, uid, uid, uid))
    out = []
    for id_, kind, author, pid, name, to_id, group_id, reference, note, at, body, owner in rows:
        mine = author == uid
        if author in apart or (mine and kind == "cheer"):
            continue
        if not mine and not group_id and (author not in friends or (not to_id and at < friends[author]["since"])):
            continue                                            # no longer friends, or asked for prayer before they were
        if mine and group_id and body is None:
            continue
        out.append({"id": id_, "kind": kind, "mine": mine, "from": {"pid": pid, "name": name}, "to": friends.get(to_id, {}).get("name", "") if to_id else "",
                    "group": {"id": group_id, "name": json.loads(body)["name"]} if group_id else None, "reference": reference,
                    "note": CHEERS.get(note, note) if kind == "cheer" else note, "at": at, "new": not mine and id_ > seen_post, "can_delete": mine or (bool(group_id) and owner == uid)})
    if bible is not None and out:
        reacted: dict[int, list] = {}
        ids = [p["id"] for p in out]
        for post, user, name in con.run(f"SELECT r.post_id, r.user_id, f.name FROM friend_reactions r JOIN friend_profiles f ON f.user_id = r.user_id WHERE r.post_id IN ({_marks(ids)}) ORDER BY f.name", tuple(ids)):
            reacted.setdefault(post, []).append((user, name))
        for p in out:
            who = [r for r in reacted.get(p["id"], []) if r[0] not in apart]
            p.update(reacted=any(u == uid for u, _ in who), count=len(who), names=[n for _, n in who] if p["mine"] else [],
                     verses=_passages(bible, p["reference"]) if p["reference"] else [])
            p["verse"] = p["verses"][0] if p["verses"] else None      # for a page opened before several could be sent
    return out


def _progress(days: list[list[str]], start_ms: float, read: dict[str, float]) -> dict:
    """Days done since they started, and when the latest of those was finished (in the browser's milliseconds)"""
    done = [max(read[c] for c in day) for day in days if all(read.get(c, 0) >= start_ms for c in day)]
    return {"done": len(done), "finished": max(done, default=0)}


def _things(con, bible, uid: str, apart: set[str], group: int = 0, only: int = 0) -> list[dict]:
    if only:
        found = [_thing(con, uid, only)]
    else:
        rows = con.run("SELECT t.id FROM friend_things t WHERE t.group_id = ? ORDER BY t.id DESC LIMIT 60", (group,)) if group else \
            con.run("SELECT t.id FROM friend_things t JOIN friend_members m ON m.thing_id = t.id WHERE m.user_id = ? ORDER BY t.id DESC LIMIT 200", (uid,))
        found = []
        if rows:
            ids = [r[0] for r in rows]
            mine = {i: (s, st) for i, s, st in con.run(f"SELECT thing_id, status, state FROM friend_members WHERE user_id = ? AND thing_id IN ({_marks(ids)})", (uid, *ids))}
            for r in con.run(f"SELECT id, kind, owner_id, group_id, body, created_at FROM friend_things WHERE id IN ({_marks(ids)}) ORDER BY id DESC", tuple(ids)):
                t = dict(zip(("id", "kind", "owner", "group", "body", "at"), r))
                status, state = mine.get(t["id"], ("open", "{}"))
                found.append({**t, "body": json.loads(t["body"]), "status": status, "state": json.loads(state)})
    found = [t for t in found if only or t["kind"] != "trivia" or t["at"] > _now() - TRIVIA_DAYS * DAY]
    if not found:
        return []
    ids, members = [t["id"] for t in found], {}
    for thing, user, pid, name, status, state, by_id, at in con.run(
            f"SELECT m.thing_id, m.user_id, p.pid, p.name, m.status, m.state, m.by_id, m.at FROM friend_members m JOIN friend_profiles p ON p.user_id = m.user_id "
            f"WHERE m.thing_id IN ({_marks(ids)}) ORDER BY m.at, p.name", tuple(ids)):
        if user not in apart:
            members.setdefault(thing, []).append({"user": user, "pid": pid, "name": name, "status": status, "state": json.loads(state), "by": by_id, "at": at})
    # what the accounts of the people in these plans and verses already hold
    kept: dict[tuple[str, str], dict[str, dict]] = {}
    for kind, needs in (("plan", ("chapters", "plans")), ("memory", ("memory",))):
        people = sorted({m["user"] for t in found if t["kind"] == kind for m in members.get(t["id"], []) if m["status"] == "in"})
        if people:
            for user, item, key, value in con.run(f"SELECT user_id, kind, item_key, value FROM account_items WHERE value IS NOT NULL AND kind IN ({_marks(needs)}) "
                                                  f"AND user_id IN ({_marks(people)})", (*needs, *people)):
                kept.setdefault((user, item), {})[key] = json.loads(value)
    at_of = lambda v: accounts._at(v)
    out = []
    for t in found:
        group_members, body, people = members.get(t["id"], []), t["body"], []
        played = "score" in t["state"]
        names = {m["user"]: m["name"] for m in group_members}
        for m in group_members:
            one = {"pid": m["pid"], "name": m["name"], "me": m["user"] == uid, "status": m["status"], "owner": m["user"] == t["owner"]}
            if m["status"] == "in" and t["kind"] == "plan":
                plan = _plan(bible, body["plan"])
                own = kept.get((m["user"], "plans"), {}).get(plan["id"])
                one.update(_progress(plan["days"], (own or {}).get("start") or m["at"] * 1000, {k: at_of(v) for k, v in kept.get((m["user"], "chapters"), {}).items()}))
            elif m["status"] == "in" and t["kind"] == "memory":
                level = kept.get((m["user"], "memory"), {}).get(body["reference"], {}).get("level", 0)
                one.update(level=min(LEARNED, level if isinstance(level, int) else 0), learned=level >= LEARNED if isinstance(level, int) else False)
                one["learned"] = one["learned"] or bool(m["state"].get("learned"))
            elif t["kind"] == "trivia":
                one["played"] = "score" in m["state"]
                if played and one["played"]:                     # scores stay hidden until you have played
                    one["score"] = m["state"]["score"]
            people.append(one)
        people.sort(key=lambda p: (not p["me"], p["status"] != "in", p["name"].lower()))
        asked_by = next((names.get(m["by"]) for m in group_members if m["user"] == uid), None)
        view = {"id": t["id"], "kind": t["kind"], "status": t["status"], "mine": t["owner"] == uid, "group": t["group"], "at": t["at"],
                "by": asked_by or names.get(t["owner"], "A friend"), "people": people}
        if t["kind"] == "trivia":
            view.update(title=body["label"] + " trivia", of=len(body["questions"]), played=played)
            if only:
                view.update(questions=body["questions"], picks=t["state"].get("picks"))
        elif t["kind"] == "plan":
            view.update(title=body["title"], plan=body["plan"], of=len(_plan(bible, body["plan"])["days"]))
        elif t["kind"] == "memory":
            view.update(title=body["reference"], of=LEARNED, verse=_passage(bible, body["reference"]))
        else:
            view.update(title=body["name"])
        out.append(view)
    return out


def page(bible, uid: str) -> dict:
    """Everything on the Friends page"""
    with db.connect() as con:
        try:
            me = _me(con, uid)
        except FriendError:
            return {"me": None}
        newest, friends, apart = _newest(con), _names(con, uid), _blocked(con, uid)      # newest first: a post that arrives meanwhile is still new next time
        sharing = [u for u, f in friends.items() if f["sharing"]]
        read = dict(con.run(f"SELECT user_id, MAX(item_key) FROM account_items WHERE kind = 'days' AND value IS NOT NULL AND user_id IN ({_marks(sharing)}) GROUP BY user_id", tuple(sharing))) if sharing else {}
        cheered = dict(con.run("SELECT to_id, MAX(created_at) FROM friend_posts WHERE user_id = ? AND kind = 'cheer' GROUP BY to_id", (uid,)))
        people = lambda status, mine: [{"pid": p, "name": n} for p, n in con.run(
            f"SELECT p.pid, p.name FROM friend_links l JOIN friend_profiles p ON p.user_id = l.{'other_id' if mine else 'user_id'} "
            f"WHERE l.{'user_id' if mine else 'other_id'} = ? AND l.status = ? ORDER BY l.at", (uid, status))]
        things, unread, latest = _things(con, bible, uid, apart), _unread(con, uid), _latest(con, uid)
        data = {"me": {"name": me["name"], "pid": me["pid"], "code": me["code"], "sharing": bool(me["sharing"])},
                "friends": sorted(({"pid": f["pid"], "name": f["name"], "pic": f["pic"], "read": read.get(u, ""), "cheered": cheered.get(u, 0), "unread": unread.get(u, 0), "last": latest.get(u)} for u, f in friends.items()), key=lambda f: f["name"].lower()),
                "asked": people("asked", False), "waiting": people("asked", True), "blocked": people("blocked", True),
                "feed": _feed(con, uid, me["seen_post"], friends, bible), "things": [t for t in things if t["kind"] != "group"],
                "groups": [t for t in things if t["kind"] == "group"], "rooms": listen.open_to(uid)}
        con.run("UPDATE friend_profiles SET seen_post = ? WHERE user_id = ?", (newest, uid))
        return data


def thing_page(bible, uid: str, thing: int) -> dict:
    """One thing on its own. A group comes with its posts and what it is doing."""
    with db.connect() as con:
        _me(con, uid)
        apart = _blocked(con, uid)
        t = _things(con, bible, uid, apart, only=thing)[0]
        if t["kind"] == "group" and t["status"] == "in":
            t.update(feed=_feed(con, uid, _newest(con), _names(con, uid), bible, thing), things=_things(con, bible, uid, apart, group=thing),
                     rooms=[r for r in listen.open_to(uid) if r["group"] == thing])
        return t


def listeners(uid: str, to: list[str], group: int) -> tuple[dict, list[str], str]:
    """Who may come into a new listening room: (the person opening it, the others, the group's name)"""
    with db.connect() as con:
        me = _me(con, uid)
        where = _in_group(con, uid, group) if group else {"name": ""}
        return me, _others(con, uid, group) if group else _friend_ids(con, uid, to), where["name"]


def person(uid: str) -> dict:
    with db.connect() as con:
        return _me(con, uid)


def forget(con, uid: str) -> None:
    """Part of deleting an account"""
    for (thing,) in con.run("SELECT thing_id FROM friend_members WHERE user_id = ?", (uid,)):
        _leave(con, thing, uid)
    con.run("DELETE FROM friend_reactions WHERE user_id = ? OR post_id IN (SELECT id FROM friend_posts WHERE user_id = ? OR to_id = ?)", (uid, uid, uid))
    con.run("DELETE FROM friend_posts WHERE user_id = ? OR to_id = ?", (uid, uid))
    con.run("DELETE FROM friend_links WHERE user_id = ? OR other_id = ?", (uid, uid))
    con.run("DELETE FROM friend_profiles WHERE user_id = ?", (uid,))


accounts.on_delete.append(forget)
