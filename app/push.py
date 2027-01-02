"""Push notifications: a daily verse, a question to help it stick, a nudge to keep reading, news from the community,
encouragement at a surprise hour, and a weekly ask for a review.

  SIGNING UP    the browser makes an address (endpoint) and two keys for this site; we keep those with the hours the
                person picked. It belongs to the device, not to an account, so it works signed out too.
  THE CLOCK     a free host sleeps when nobody visits, so the app can't watch the clock itself. Something outside
                calls POST /api/push/send every hour (see clock/). send_due() works out who is due by their own
                clock, and marks each notice as sent first, so calling it twice never sends anything twice.
  FRIENDS       news from friends goes out the moment it happens, see tell(). A device remembers the session it was signed in
                with, not the account, so signing out (or the session ending) is enough to stop it.
  GOING QUIET   someone who hasn't opened the app for a week is not asked questions, encouraged, or told community news, and the
                nudge to read comes once a week. Messages people ignore teach them to switch everything off.
  THE OWNER     a device becomes the owner's in Community's Admin box, which needs the admin key. Only those hear of reports.
  OUR KEY       push services want every message signed by the same sender. The key is made once and kept in the
                database beside the sign-ups, because neither is any use without the other.
"""
import base64
import hashlib
import json
import re
import threading
import time
from concurrent.futures import ThreadPoolExecutor
from datetime import date, datetime, timezone
from urllib.parse import quote, urlsplit
from zoneinfo import ZoneInfo

from cryptography.hazmat.primitives import serialization
from cryptography.hazmat.primitives.asymmetric import ec
from py_vapid import Vapid02
from pywebpush import WebPusher

from . import db, home, inspire, learn, usage
from .llm import log

KINDS = ("verse", "reading", "community", "feedback", "learn", "inspire")
OFF = -1                    # stored in place of an hour
FEEDBACK_DAY, FEEDBACK_HOUR = 5, 17     # Saturday (Monday is 0) at 5 PM on each person's own clock; they can only turn it off
DAYTIME = range(9, 21)       # the hours encouragement may arrive in, on each person's own clock. Its column holds 0 for on
AWAY = 7                    # days without opening the app before it goes quiet
LATE = 3                    # hours after the chosen one in which a missed notice is still worth sending
KEEP = 6 * 3600             # seconds a push service may hold a notice for a phone that is switched off

# Browsers hand us the address we post to, so only the real push services are accepted: otherwise anyone could make
# this server call any address they like.
SERVICES = ("fcm.googleapis.com", ".push.apple.com", ".push.services.mozilla.com", ".notify.windows.com")

NUDGES = ["Take a few quiet minutes with God. Your place in the Bible is saved.",
          "Before the day ends, spend a little time in the Word.",
          "One chapter is enough for today. Pick up where you left off.",
          "Come and read for a while. Your Bible is open where you left it."]
WELCOME = ["It's been a little while, and that's all right. Start again with one chapter.",
           "No catching up needed. Open your Bible and read a few verses today.",
           "Your place is still saved. Come back whenever you're ready."]

db.register(
    """CREATE TABLE IF NOT EXISTS push_devices (
        endpoint      TEXT    PRIMARY KEY,         -- the browser's own address; nobody else can guess it
        p256dh        TEXT    NOT NULL,
        auth          TEXT    NOT NULL,
        tz            TEXT    NOT NULL,
        verse         INTEGER NOT NULL,            -- the hour on this person's clock, or -1 for off
        reading       INTEGER NOT NULL,
        community     INTEGER NOT NULL,
        verse_day     TEXT    NOT NULL DEFAULT '', -- the last day (on their clock) each one was sent
        reading_day   TEXT    NOT NULL DEFAULT '',
        community_day TEXT    NOT NULL DEFAULT '',
        seen_day      TEXT    NOT NULL,            -- the last day the app was opened: no nudge is needed that day
        posts_told    INTEGER NOT NULL,            -- how many community posts there were when we last said so
        created_at    BIGINT  NOT NULL
    )""",
    """CREATE TABLE IF NOT EXISTS push_key (
        id      INTEGER PRIMARY KEY,               -- always 1
        private TEXT    NOT NULL
    )""",
)
# added later: devices that already had something on get it too, and those with everything off are left alone
db.add_column("push_devices", "feedback", f"INTEGER NOT NULL DEFAULT {FEEDBACK_HOUR}",
              then=f"UPDATE push_devices SET feedback = {OFF} WHERE verse = {OFF} AND reading = {OFF} AND community = {OFF}")
db.add_column("push_devices", "feedback_day", "TEXT NOT NULL DEFAULT ''")
db.add_column("push_devices", "learn", "INTEGER NOT NULL DEFAULT 15",
              then=f"UPDATE push_devices SET learn = {OFF} WHERE verse = {OFF} AND reading = {OFF} AND community = {OFF} AND feedback = {OFF}")
db.add_column("push_devices", "learn_day", "TEXT NOT NULL DEFAULT ''")

db.add_column("push_devices", "friends", "INTEGER NOT NULL DEFAULT 0",      # 0 is on, like an hour that isn't used
              then=f"UPDATE push_devices SET friends = {OFF} WHERE verse = {OFF} AND reading = {OFF} AND community = {OFF} AND feedback = {OFF} AND learn = {OFF}")
db.add_column("push_devices", "session", "TEXT NOT NULL DEFAULT ''")
db.add_column("push_devices", "inspire", "INTEGER NOT NULL DEFAULT 0",
              then=f"UPDATE push_devices SET inspire = {OFF} WHERE verse = {OFF} AND reading = {OFF} AND community = {OFF} AND feedback = {OFF} AND learn = {OFF} AND friends = {OFF}")
db.add_column("push_devices", "inspire_day", "TEXT NOT NULL DEFAULT ''")
db.add_column("push_devices", "reports", "INTEGER NOT NULL DEFAULT 0")       # 1: the owner's own device, told when a message is reported


# ---------- our key ----------
_signed: dict[tuple[str, str], tuple[float, dict]] = {}
_signing = threading.Lock()                         # messages go out side by side, and must share one signature


def _b64(raw: bytes) -> str:
    return base64.urlsafe_b64encode(raw).decode().rstrip("=")


def _unb64(text: str) -> bytes:
    return base64.urlsafe_b64decode(text + "=" * (-len(text) % 4))


def _key() -> Vapid02:
    rows = db.run("SELECT private FROM push_key WHERE id = 1")
    if not rows:
        fresh = Vapid02()
        fresh.generate_keys()
        raw = fresh.private_key.private_numbers().private_value.to_bytes(32, "big")
        db.run("INSERT INTO push_key (id, private) VALUES (1, ?) ON CONFLICT (id) DO NOTHING", (_b64(raw),))
        rows = db.run("SELECT private FROM push_key WHERE id = 1")     # if two visitors were first, one key won
    return Vapid02.from_raw(rows[0][0].encode())


def _public(key: Vapid02) -> str:
    return _b64(key.public_key.public_bytes(serialization.Encoding.X962, serialization.PublicFormat.UncompressedPoint))


def public_key() -> str:
    return _public(_key())


def _signature(key: Vapid02, endpoint: str, site: str) -> dict:
    """Apple asks senders not to sign afresh more than once an hour, so each push service's signature is reused."""
    u = urlsplit(endpoint)
    who, now = (f"{u.scheme}://{u.netloc}", _public(key)), time.time()
    with _signing:
        if who not in _signed or _signed[who][0] < now:
            _signed[who] = (now + 6 * 3600, key.sign({"aud": who[0], "exp": int(now) + 12 * 3600, "sub": site}))
        return _signed[who][1]


# ---------- signing up ----------
def valid_endpoint(url: str) -> bool:
    try:
        u = urlsplit(url)
        port = u.port
    except ValueError:
        return False
    host = u.hostname or ""
    return (u.scheme == "https" and port in (None, 443) and "@" not in u.netloc and re.fullmatch(r"[a-z0-9.-]+", host) is not None
            and any(host.endswith(s) if s[0] == "." else host == s for s in SERVICES))


def valid_keys(p256dh: str, auth: str) -> bool:
    try:
        ec.EllipticCurvePublicKey.from_encoded_point(ec.SECP256R1(), _unb64(p256dh))
        return len(_unb64(auth)) == 16
    except ValueError:
        return False


def zone(name: str) -> ZoneInfo | None:
    try:
        return ZoneInfo(name)
    except (KeyError, ValueError, OSError):        # unknown, or not a zone name at all
        return None


def _now() -> datetime:
    return datetime.now(timezone.utc)


def _posts(con) -> int:
    return con.run("SELECT COUNT(*) FROM posts WHERE status = 'approved'")[0][0]


def surprise(endpoint: str, day: str, hours: dict[str, int]) -> int:
    """The hour encouragement arrives on this device today: a different one each day, and never with another notice.
    It is worked out from the day, not stored, so every hourly call agrees on it."""
    free = [h for h in DAYTIME if h not in [hours[k] for k in KINDS if k != "inspire"]]
    return free[int(hashlib.sha256(f"{endpoint} {day}".encode()).hexdigest(), 16) % len(free)]


def save(endpoint: str, p256dh: str, auth: str, tz: str, hours: dict[str, int | None], friends: int | None = None, session: str = "") -> None:
    """Called when someone turns notices on or changes them, and whenever a device that has them opens the app.
    An hour of None (from a page opened before that notice existed) leaves that notice as it was."""
    local = _now().astimezone(zone(tz))
    today = local.date().isoformat()
    with db.transaction() as con:
        rows = con.run(f"SELECT {', '.join(KINDS)}, {', '.join(k + '_day' for k in KINDS)}, posts_told, friends "
                       "FROM push_devices WHERE endpoint = ?", (endpoint,))
        n = len(KINDS)
        row = rows[0] if rows else (OFF,) * n + ("",) * n + (0, OFF)
        old, sent, told = dict(zip(KINDS, row)), dict(zip(KINDS, row[n:])), row[-2]
        friends = row[-1] if friends is None else friends
        hours = {k: old[k] if hours[k] is None else hours[k] for k in KINDS}
        # an hour picked after it has already passed starts tomorrow, not a moment from now
        at = {**hours, "inspire": surprise(endpoint, today, hours)}
        days = [today if hours[k] != old[k] and local.hour >= at[k] else sent[k] for k in KINDS]
        told = _posts(con) if old["community"] == OFF else told
        fields = ["p256dh", "auth", "tz", *KINDS, *(k + "_day" for k in KINDS), "seen_day", "posts_told", "friends", "session"]
        con.run(f"INSERT INTO push_devices (endpoint, {', '.join(fields)}, created_at) VALUES ({', '.join('?' * (len(fields) + 2))}) "
                f"ON CONFLICT (endpoint) DO UPDATE SET {', '.join(f'{f} = excluded.{f}' for f in fields)}",
                (endpoint, p256dh, auth, tz, *(hours[k] for k in KINDS), *days, today, told, friends, session, int(time.time())))


def forget(endpoint: str) -> None:
    db.run("DELETE FROM push_devices WHERE endpoint = ?", (endpoint,))


# ---------- sending ----------
def verse_notice(bible) -> dict:
    v = home.daily(bible)
    return {"title": v["reference"], "body": v["text"], "tag": "verse",
            "url": f"/devotional/{quote(v['book'])}/{v['chapter']}/{v['verse']}"}


def _reading_notice(day: int, away: bool) -> dict:
    """sw.js adds where they left off, which only their own device knows. `away` tells it to keep these words."""
    words = WELCOME[day // 7 % len(WELCOME)] if away else NUDGES[day % len(NUDGES)]
    return {"title": "Time to read", "body": words, "tag": "reading", "url": "/?tab=continue", "away": away}


def _days_since(day: str, today: date) -> int:
    return (today - date.fromisoformat(day)).days if day else 9999


def _community_notice(new: int) -> dict:
    return {"title": "New in the community", "tag": "community", "url": "/?tab=community&kind=prayer",
            "body": f"{'Someone has' if new == 1 else f'{new} people have'} shared since we last told you. Come and read, and pray with them."}


FEEDBACK_NOTICE = {"title": "How is Scripture working for you?", "tag": "feedback", "url": "/?tab=feedback",
                   "body": "Leave a quick review, and tell us what you'd like to see added."}


def deliver(key: Vapid02, site: str, device: tuple[str, str, str], notice: dict) -> str:
    """Returns 'sent', 'gone' (that browser has unsubscribed), 'later' (worth another try) or 'refused'."""
    endpoint, p256dh, auth = device
    host = urlsplit(endpoint).hostname
    try:
        r = WebPusher({"endpoint": endpoint, "keys": {"p256dh": p256dh, "auth": auth}}).send(
            json.dumps(notice), headers=dict(_signature(key, endpoint, site)), ttl=KEEP, timeout=10)
    except Exception as e:                          # one unreachable service must not stop everyone else's
        log.warning("Push to %s failed: %s", host, type(e).__name__)
        return "later"
    if r.status_code < 300:
        return "sent"
    if r.status_code in (404, 410):
        return "gone"
    log.warning("Push to %s refused: %s %s", host, r.status_code, r.text[:200])
    return "later" if r.status_code == 429 or r.status_code >= 500 else "refused"


def send_test(bible, endpoint: str, site: str) -> str:
    rows = db.run("SELECT endpoint, p256dh, auth FROM push_devices WHERE endpoint = ?", (endpoint,))
    if not rows:
        return "gone"
    result = deliver(_key(), site, rows[0], {**verse_notice(bible), "tag": "test"})      # its own tag, so a tap on it isn't counted
    if result == "gone":
        forget(endpoint)
    return result


def _due(con, bible) -> list[tuple]:
    """Everything that should go out now, already marked as sent: (device, kind, notice, posts_told before, their day)."""
    out, now, posts, verse, questions, cheers = [], _now(), _posts(con), verse_notice(bible), {}, {}
    rows = con.run("SELECT endpoint, p256dh, auth, tz, seen_day, posts_told, "
                   f"{', '.join(KINDS)}, {', '.join(k + '_day' for k in KINDS)} FROM push_devices")
    for row in rows:
        device, tz, seen, told, hours, days = row[:3], zone(row[3]), row[4], row[5], row[6:6 + len(KINDS)], row[6 + len(KINDS):]
        if not tz:
            continue
        local = now.astimezone(tz)
        today = local.date().isoformat()
        away = _days_since(seen, local.date()) >= AWAY
        if posts < told:                            # posts were removed: count new ones from here
            con.run("UPDATE push_devices SET posts_told = ? WHERE endpoint = ?", (posts, device[0]))
            told = posts
        for kind, hour, day in zip(KINDS, hours, days):
            if hour == OFF or day == today:
                continue
            last = hour + LATE
            if kind == "inspire":
                hour = surprise(device[0], today, dict(zip(KINDS, hours)))
                last = min(hour + LATE, DAYTIME[-1] + 1)
            if not hour <= local.hour <= last:
                continue
            if (kind == "reading" and seen == today) or (kind == "community" and posts == told) \
                    or (kind == "feedback" and local.weekday() != FEEDBACK_DAY):
                continue
            if away and (kind in ("learn", "inspire", "community") or (kind == "reading" and _days_since(day, local.date()) < 7)):
                continue
            new_told = posts if kind == "community" else told
            if con.run(f"UPDATE push_devices SET {kind}_day = ?, posts_told = ? WHERE endpoint = ? AND {kind}_day = ? "
                       "RETURNING endpoint", (today, new_told, device[0], day)):
                if kind == "learn" and today not in questions:
                    questions[today] = learn.notice(bible, local.date())
                if kind == "inspire" and today not in cheers:
                    cheers[today] = inspire.notice(bible, local.date())
                notice = verse if kind == "verse" else _reading_notice(local.toordinal(), away) if kind == "reading" \
                    else FEEDBACK_NOTICE if kind == "feedback" else questions[today] if kind == "learn" \
                    else cheers[today] if kind == "inspire" else _community_notice(posts - told)
                out.append((device, kind, notice, told, today))
    return out


def send_due(bible, site: str) -> dict[str, int]:
    with db.connect() as con:
        due = _due(con, bible)
    if not due:
        return {}
    key, counts, sent = _key(), {}, {}
    with ThreadPoolExecutor(16) as pool:
        results = list(pool.map(lambda d: deliver(key, site, d[0], d[2]), due))
    with db.connect() as con:
        for (device, kind, _, told, day), result in zip(due, results):
            counts[result] = counts.get(result, 0) + 1
            if result == "sent":
                sent[day, kind] = sent.get((day, kind), 0) + 1
            elif result == "gone":
                con.run("DELETE FROM push_devices WHERE endpoint = ?", (device[0],))
            elif result == "later":                 # let the next hourly call try again
                con.run(f"UPDATE push_devices SET {kind}_day = ''{', posts_told = ?' if kind == 'community' else ''} WHERE endpoint = ?",
                        ((told, device[0]) if kind == "community" else (device[0],)))
    usage.record_sent(sent)
    log.info("Notifications: %s", counts)
    return counts


REPORT_NOTICE = {"title": "Someone reported a message", "tag": "report", "url": "/?tab=community&admin=1",      # never who or what: it can show on a locked phone
                 "body": "Open the Admin box to see it and decide what to do."}


def owner_device(endpoint: str, on: bool | None) -> bool | None:
    """Turn reports on or off for a device (None only asks). Returns whether they are on, or None if the device isn't signed up."""
    if on is None:
        rows = db.run("SELECT reports FROM push_devices WHERE endpoint = ?", (endpoint,))
    else:
        rows = db.run("UPDATE push_devices SET reports = ? WHERE endpoint = ? RETURNING reports", (int(on), endpoint))
    return bool(rows[0][0]) if rows else None


def tell_owner(site: str) -> None:
    rows = db.run("SELECT endpoint, p256dh, auth FROM push_devices WHERE reports = 1")
    key = _key() if rows else None
    for device in rows:
        if deliver(key, site, device, REPORT_NOTICE) == "gone":
            forget(device[0])


def tell(site: str, people: list[str], notice: dict) -> None:
    """News from a friend, straight away, on every device where one of these people is signed in and wants it"""
    if not people:
        return
    with db.connect() as con:
        rows = con.run(f"SELECT DISTINCT d.endpoint, d.p256dh, d.auth, d.tz FROM push_devices d JOIN account_sessions s ON s.token_hash = d.session "
                       f"WHERE d.friends >= 0 AND s.expires_at > ? AND s.user_id IN ({', '.join('?' * len(people))})", (int(time.time()), *people))
    if not rows:
        return
    key = _key()
    with ThreadPoolExecutor(8) as pool:
        results = list(pool.map(lambda r: deliver(key, site, r[:3], notice), rows))
    sent = {}
    for (endpoint, _, _, tz), result in zip(rows, results):
        if result == "gone":
            forget(endpoint)
        elif result == "sent" and zone(tz):
            day = _now().astimezone(zone(tz)).date().isoformat()
            sent[day, "friends"] = sent.get((day, "friends"), 0) + 1
    usage.record_sent(sent)
