"""Chats between two friends, and what happens when someone reports a message.

  MESSAGES   are friend_posts of kind 'chat', so deleting one, removing a friend or deleting an account works as it does for
             everything else in friends.py. A chat also shows the verses and cheers the two have sent each other.
  WHO READS  only the two of them, and only while they are friends. Nobody is shown a chat on the site's behalf, and nothing is
             sent to an AI service.
  REPORTS    the one exception. Reporting a message copies that message, and no other, to the owner's Admin box, where it stays
             even if the writer takes it back. The owner can delete it, and can stop someone writing to friends (`paused`).
"""
import time

from . import accounts, db, friends
from .friends import FriendError
from .personal import CARE_RE

TEXT_MAX, PAGE, PAGE_MAX = 1000, 50, 1000
LOOKING = 10                    # seconds: a chat that was fetched this recently is on someone's screen, so no notification
WATCHING: dict[tuple[str, str], float] = {}      # (reader, friend) -> when; in memory, like the listening rooms

db.register(
    """CREATE TABLE IF NOT EXISTS friend_reports (
        id          {id},
        post_id     BIGINT NOT NULL,
        reporter_id TEXT   NOT NULL,
        author_id   TEXT   NOT NULL,
        body        TEXT   NOT NULL,                -- the message as it was when it was reported
        created_at  BIGINT NOT NULL,
        UNIQUE (post_id, reporter_id)
    )""",
)


def _friend(con, uid: str, pid: str) -> tuple[str, str]:
    other, name = friends._person(con, pid)
    if friends._status(con, uid, other) != "friends":
        raise FriendError("You can only chat with your friends.", 403)
    return other, name


def page(bible, uid: str, pid: str, n: int = PAGE) -> dict:
    """The newest n messages, oldest first. Opening a chat marks it as read."""
    with db.connect() as con:
        friends._me(con, uid)
        other, name = _friend(con, uid, pid)
        rows = con.run("SELECT id, kind, user_id, reference, note, created_at FROM friend_posts WHERE group_id = 0 AND "
                       "((user_id = ? AND to_id = ?) OR (user_id = ? AND to_id = ?)) ORDER BY id DESC LIMIT ?", (uid, other, other, uid, n + 1))
        newest = rows[0][0] if rows else 0
        con.run("UPDATE friend_links SET seen = ? WHERE user_id = ? AND other_id = ? AND seen < ?", (newest, uid, other, newest))
    now = time.time()
    for key in [k for k, at in WATCHING.items() if now - at > LOOKING]:
        WATCHING.pop(key, None)
    WATCHING[uid, other] = now
    return {"pid": pid, "name": name, "more": len(rows) > n,
            "messages": [{"id": i, "kind": kind, "mine": author == uid, "text": friends.CHEERS.get(note, note) if kind == "cheer" else note,
                          "verses": friends._passages(bible, reference) if reference else [], "at": at}
                         for i, kind, author, reference, note, at in reversed(rows[:n])]}


def say(uid: str, pid: str, text: str, tell) -> dict:
    text = friends._words(text, TEXT_MAX, "message")
    if not text:
        raise FriendError("Write a message first.")
    with db.transaction() as con:
        me = friends._me(con, uid)
        other, _ = _friend(con, uid, pid)
        friends.may_write(con, uid)
        post = con.run("INSERT INTO friend_posts (kind, user_id, to_id, note, created_at) VALUES ('chat', ?, ?, ?, ?) RETURNING id",
                       (uid, other, text, friends._now()))[0][0]
    if time.time() - WATCHING.get((other, uid), 0) > LOOKING:
        tell([other], me["name"], text if len(text) < 120 else text[:117] + "...", f"/?tab=friends&chat={me['pid']}", f"chat-{me['pid']}")
    return {"id": post, "care": friends.CARE_NOTE if CARE_RE.search(text) else ""}


def report(uid: str, post: int) -> bool:
    """Only something a friend sent to this person. The writer isn't told. True if it hadn't been reported before."""
    with db.transaction() as con:
        _, author, to_id, _, reference = friends._can_see(con, uid, post)
        if author == uid or to_id != uid:
            raise FriendError("You can only report a message that was sent to you.")
        note = con.run("SELECT note FROM friend_posts WHERE id = ?", (post,))[0][0]
        return bool(con.run("INSERT INTO friend_reports (post_id, reporter_id, author_id, body, created_at) VALUES (?, ?, ?, ?, ?) "
                            "ON CONFLICT (post_id, reporter_id) DO NOTHING RETURNING id", (post, uid, author, f"{reference}\n{note}".strip(), friends._now())))


# ---------- for the owner, in the Admin box ----------
def reports() -> dict:
    with db.connect() as con:
        rows = con.run("SELECT r.id, r.body, r.created_at, a.name, a.pid, a.paused, b.name, p.id FROM friend_reports r "
                       "JOIN friend_profiles a ON a.user_id = r.author_id JOIN friend_profiles b ON b.user_id = r.reporter_id "
                       "LEFT JOIN friend_posts p ON p.id = r.post_id ORDER BY r.id DESC LIMIT 100")
        return {"reports": [{"id": i, "body": body, "at": at, "author": author, "pid": pid, "paused": bool(paused), "reporter": reporter, "there": there is not None}
                            for i, body, at, author, pid, paused, reporter, there in rows],
                "paused": [{"pid": p, "name": n} for p, n in con.run("SELECT pid, name FROM friend_profiles WHERE paused = 1 ORDER BY name")]}


def settle(item: int, delete: bool) -> None:
    """Close a report, and take the message away from both of them if it should go."""
    with db.transaction() as con:
        rows = con.run("SELECT post_id FROM friend_reports WHERE id = ?", (item,))
        if not rows:
            raise FriendError("That report is no longer here.", 404)
        if delete:
            con.run("DELETE FROM friend_reactions WHERE post_id = ?", rows[0])
            con.run("DELETE FROM friend_posts WHERE id = ?", rows[0])
        con.run("DELETE FROM friend_reports WHERE id = ?", (item,))


def pause(pid: str, on: bool) -> None:
    """Someone who is paused can read, but not write to friends."""
    with db.transaction() as con:
        other, _ = friends._person(con, pid)
        con.run("UPDATE friend_profiles SET paused = ? WHERE user_id = ?", (int(on), other))


accounts.on_delete.append(lambda con, uid: con.run("DELETE FROM friend_reports WHERE reporter_id = ? OR author_id = ?", (uid, uid)))
