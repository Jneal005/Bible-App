"""Profile pictures: one small square picture for each account.

  WHO SEES ONE   the person themselves and their friends, checked every time one is asked for. Someone who only shares a group,
                 or has only asked to be friends, sees the first letter of the name instead. Never shown in Community.
  WHAT IS KEPT   the cropping happens in the browser, which sends only the cropped square. It is drawn again here, so what is
                 stored is always a real picture of SIDE pixels, without the place, date or camera a phone photo carries.
  ADDRESS        `pic` changes with every new picture, so a browser can keep a copy and still never show an old one.
  REPORTS        reporting copies the picture to the owner's Admin box, like a message (messages.py). The owner can take it
                 down, and someone who is `paused` can't add another.
"""
import base64
import binascii
import io
import secrets

from PIL import Image

from . import accounts, db, friends
from .friends import FriendError

SIDE = 320
SEND_MAX = 400_000              # letters of base64, about 300 KB; the browser sends about 30 KB
SIDE_MAX = 2000                 # never unpack something enormous

db.register(
    """CREATE TABLE IF NOT EXISTS profile_pictures (
        user_id TEXT   PRIMARY KEY,
        pic     TEXT   NOT NULL,
        data    TEXT   NOT NULL,                    -- a JPEG, in base64
        at      BIGINT NOT NULL
    )""",
    """CREATE TABLE IF NOT EXISTS picture_reports (
        id          {id},
        user_id     TEXT   NOT NULL,                -- whose picture it is
        reporter_id TEXT   NOT NULL,
        pic         TEXT   NOT NULL,
        data        TEXT   NOT NULL,                -- the picture as it was when it was reported
        created_at  BIGINT NOT NULL,
        UNIQUE (pic, reporter_id)
    )""",
)


def _drawn_again(text: str) -> str:
    try:
        picture = Image.open(io.BytesIO(base64.b64decode(text, validate=True)), formats=("JPEG", "PNG", "WEBP"))
        if max(picture.size) > SIDE_MAX:
            raise FriendError("That picture is too big.")
        picture = picture.convert("RGB")
    except (binascii.Error, ValueError, OSError, SyntaxError, Image.DecompressionBombError):
        raise FriendError("That picture could not be read. Please try another one.")
    edge = min(picture.size)
    left, top = (picture.width - edge) // 2, (picture.height - edge) // 2
    small, out = picture.resize((SIDE, SIDE), Image.Resampling.LANCZOS, box=(left, top, left + edge, top + edge)), io.BytesIO()
    clean = Image.new("RGB", small.size)            # a new picture has none of the old one's hidden notes
    clean.paste(small)
    clean.save(out, "JPEG", quality=85, optimize=True)
    return base64.b64encode(out.getvalue()).decode()


def of(uid: str) -> str:
    """The `pic` of someone's picture, or nothing if they have none"""
    rows = db.run("SELECT pic FROM profile_pictures WHERE user_id = ?", (uid,))
    return rows[0][0] if rows else ""


def save(uid: str, text: str) -> str:
    data, pic = _drawn_again(text), secrets.token_hex(8)
    with db.transaction() as con:
        if con.run("SELECT 1 FROM friend_profiles WHERE user_id = ? AND paused = 1", (uid,)):
            raise FriendError("Changing your picture is turned off for your account after a report. If you think that's a mistake, write to us under Reviews and ideas.", 403)
        con.run("INSERT INTO profile_pictures (user_id, pic, data, at) VALUES (?, ?, ?, ?) "
                "ON CONFLICT (user_id) DO UPDATE SET pic = excluded.pic, data = excluded.data, at = excluded.at", (uid, pic, data, friends._now()))
    return pic


def remove(uid: str) -> None:
    db.run("DELETE FROM profile_pictures WHERE user_id = ?", (uid,))


def mine(uid: str) -> bytes:
    rows = db.run("SELECT data FROM profile_pictures WHERE user_id = ?", (uid,))
    if not rows:
        raise FriendError("There is no picture.", 404)
    return base64.b64decode(rows[0][0])


def _friends_picture(con, uid: str, pid: str) -> tuple[str, str, str]:
    rows = con.run("SELECT p.user_id, c.pic, c.data FROM friend_profiles p JOIN friend_links l ON l.other_id = p.user_id "
                   "JOIN profile_pictures c ON c.user_id = p.user_id WHERE l.user_id = ? AND l.status = 'friends' AND p.pid = ?", (uid, pid))
    if not rows:
        raise FriendError("There is no picture.", 404)
    return rows[0]


def friends_picture(uid: str, pid: str) -> bytes:
    with db.connect() as con:
        return base64.b64decode(_friends_picture(con, uid, pid)[2])


def report(uid: str, pid: str) -> bool:
    """Only a friend's picture. They aren't told. True if this picture hadn't been reported by this person before."""
    with db.transaction() as con:
        other, pic, data = _friends_picture(con, uid, pid)
        return bool(con.run("INSERT INTO picture_reports (user_id, reporter_id, pic, data, created_at) VALUES (?, ?, ?, ?, ?) "
                            "ON CONFLICT (pic, reporter_id) DO NOTHING RETURNING id", (other, uid, pic, data, friends._now())))


# ---------- for the owner, in the Admin box ----------
def reports() -> list[dict]:
    rows = db.run("SELECT r.id, r.data, r.created_at, a.name, a.pid, a.paused, b.name, c.pic FROM picture_reports r "
                  "JOIN friend_profiles a ON a.user_id = r.user_id JOIN friend_profiles b ON b.user_id = r.reporter_id "
                  "LEFT JOIN profile_pictures c ON c.pic = r.pic ORDER BY r.id DESC LIMIT 50")
    return [{"id": i, "data": data, "at": at, "author": author, "pid": pid, "paused": bool(paused), "reporter": reporter, "there": there is not None}
            for i, data, at, author, pid, paused, reporter, there in rows]


def settle(item: int, delete: bool) -> None:
    """Close a report, and take that picture down if it should go. A newer picture stays."""
    with db.transaction() as con:
        rows = con.run("DELETE FROM picture_reports WHERE id = ? RETURNING pic", (item,))
        if not rows:
            raise FriendError("That report is no longer here.", 404)
        if delete:
            con.run("DELETE FROM profile_pictures WHERE pic = ?", rows[0])


def _forget(con, uid: str) -> None:
    con.run("DELETE FROM profile_pictures WHERE user_id = ?", (uid,))
    con.run("DELETE FROM picture_reports WHERE user_id = ? OR reporter_id = ?", (uid, uid))


accounts.on_delete.append(_forget)
