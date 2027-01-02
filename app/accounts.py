"""Accounts: sign in with Google or an emailed code, and keep your things on every device.

  WHO YOU ARE   Neon Auth (a hosted sign-in service that lives beside the database) emails the codes and talks
                to Google. This server asks it "is this really them?" and never sees or stores a password.
  STAYING IN    after a yes, this app makes its own session: a random token in a cookie that page scripts cannot
                read. Only the token's hash is stored, so a copy of the database can't be used to sign in.
  YOUR THINGS   journal answers, underlines, highlights, notes, saved verses, previous questions, chapters read, reading days, plans
                and verses being memorized (static/study.js says what each holds), one row each, so two devices
                can change different things without overwriting each other. See sync().

Off until NEON_AUTH_URL is set; the rest of the app works the same without it.
"""
import base64
import hashlib
import json
import os
import re
import secrets
import time

import httpx

from . import db
from .llm import log

SESSION_DAYS = 180
KINDS = ("journal", "highlights", "saved", "asked", "notes", "chapters", "days", "plans", "memory", "underlines")
KEY_MAX, VALUE_MAX, ITEMS_MAX, CHANGES_MAX = 600, 200_000, 8000, 200      # the whole Bible read is 1,189 items
ANSWERS_MAX = 5                                    # same as the page keeps for each previous question
VERIFIER = "neon_auth_session_verifier"

db.register(
    """CREATE TABLE IF NOT EXISTS accounts (
        user_id    TEXT   PRIMARY KEY,             -- the id Neon Auth gave this person
        email      TEXT   NOT NULL,
        name       TEXT   NOT NULL DEFAULT '',
        rev        BIGINT NOT NULL DEFAULT 0,      -- goes up by one with every change that is saved
        created_at BIGINT NOT NULL
    )""",
    """CREATE TABLE IF NOT EXISTS account_sessions (
        token_hash TEXT   PRIMARY KEY,
        user_id    TEXT   NOT NULL,
        expires_at BIGINT NOT NULL
    )""",
    "CREATE INDEX IF NOT EXISTS account_sessions_user ON account_sessions (user_id)",
    """CREATE TABLE IF NOT EXISTS account_items (
        user_id    TEXT   NOT NULL,
        kind       TEXT   NOT NULL,
        item_key   TEXT   NOT NULL,
        value      TEXT,                           -- JSON; NULL once deleted, so other devices hear about it
        rev        BIGINT NOT NULL,
        PRIMARY KEY (user_id, kind, item_key)
    )""",
)


on_delete: list = []                               # other modules add what must go when an account is deleted: f(con, user_id)


class SignInError(Exception):
    """Carries a message that is safe and useful to show to the person signing in."""
    def __init__(self, message: str, status: int = 400):
        super().__init__(message)
        self.message, self.status = message, status


# ---------- Neon Auth ----------
def auth_url() -> str:
    return os.environ.get("NEON_AUTH_URL", "").strip().rstrip("/")


def enabled() -> bool:
    return bool(auth_url())


def _call(method: str, path: str, origin: str, cookie: str = "", **kw) -> httpx.Response:
    headers = {"Origin": origin, **({"Cookie": cookie} if cookie else {})}
    try:
        r = httpx.request(method, f"{auth_url()}/{path}", headers=headers, timeout=15, **kw)
    except httpx.HTTPError as e:
        log.warning("Neon Auth unreachable (%s): %s", type(e).__name__, e)
        raise SignInError("Sign-in isn't reachable right now. Please try again in a minute.", 502)
    if r.status_code == 429:
        raise SignInError("Too many sign-in attempts. Please wait a minute and try again.", 429)
    if r.status_code >= 500:
        log.warning("Neon Auth error on %s: %s", path, r.status_code)
        raise SignInError("Sign-in isn't working right now. Please try again in a minute.", 502)
    return r


def _json(r: httpx.Response) -> dict:
    try:
        data = r.json()
    except ValueError:
        data = None
    return data if isinstance(data, dict) else {}


def _verified_user(data: dict) -> dict | None:
    """Only an email address the person has proved is theirs may open an account."""
    u = data.get("user")
    if isinstance(u, dict) and u.get("id") and u.get("email") and u.get("emailVerified") is True:
        return {"id": str(u["id"]), "email": str(u["email"]).lower(), "name": str(u.get("name") or "").strip()[:80]}
    return None


def send_code(email: str, origin: str) -> None:
    r = _call("POST", "email-otp/send-verification-otp", origin, json={"email": email, "type": "sign-in"})
    if r.status_code != 200:
        log.warning("Neon Auth refused to send a code: %s %s", r.status_code, _json(r).get("code"))
        raise SignInError("The code could not be sent. Please check the address and try again.")


def check_code(email: str, code: str, origin: str) -> dict:
    r = _call("POST", "sign-in/email-otp", origin, json={"email": email, "otp": code})
    user = _verified_user(_json(r)) if r.status_code == 200 else None
    if user:
        return user
    reason = str(_json(r).get("code") or "")
    log.info("Sign-in code refused: %s %s", r.status_code, reason)
    if reason == "TOO_MANY_ATTEMPTS":
        raise SignInError("Too many wrong codes. Please ask for a new one.")
    if reason == "OTP_EXPIRED":
        raise SignInError("That code has expired. Please ask for a new one.")
    raise SignInError("That code didn't match. Please check it, or ask for a new one.")


def google_start(origin: str, back: str) -> tuple[str, str]:
    """Returns Google's address and a ticket. The ticket goes in this browser's cookie, and only the browser that
    holds it can finish the sign-in, so nobody can be tricked into finishing someone else's."""
    r = _call("POST", "sign-in/social", origin, json={"provider": "google", "callbackURL": back, "errorCallbackURL": back})
    url = str(_json(r).get("url") or "")
    cookies = [c.split(";", 1)[0] for c in r.headers.get_list("set-cookie") if c.startswith("__Secure-neon-auth")]
    if r.status_code != 200 or not url.startswith("https://") or not cookies:
        log.warning("Neon Auth could not start Google sign-in: %s %s", r.status_code, _json(r).get("code"))
        raise SignInError("Google sign-in isn't available right now. You can use an email code instead.", 502)
    return url, base64.urlsafe_b64encode("; ".join(cookies).encode()).decode()


def google_finish(verifier: str, ticket: str, origin: str) -> dict:
    try:
        cookie = base64.urlsafe_b64decode(ticket.encode()).decode("ascii")
    except ValueError:
        cookie = ""
    if not verifier or not cookie or re.search(r"[\r\n]", cookie):
        raise SignInError("Google sign-in wasn't finished. Please try again.")
    r = _call("GET", "get-session", origin, cookie=cookie, params={VERIFIER: verifier})
    user = _verified_user(_json(r)) if r.status_code == 200 else None
    if not user:
        raise SignInError("Google sign-in wasn't finished. Please try again.")
    return user


# ---------- sessions ----------
def _hash(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


def open_session(user: dict) -> str:
    token, now = secrets.token_urlsafe(32), int(time.time())
    with db.transaction() as con:
        con.run("INSERT INTO accounts (user_id, email, name, created_at) VALUES (?, ?, ?, ?) "
                "ON CONFLICT (user_id) DO UPDATE SET email = excluded.email, name = excluded.name",
                (user["id"], user["email"], user["name"], now))
        con.run("DELETE FROM account_sessions WHERE expires_at < ?", (now,))
        con.run("INSERT INTO account_sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)",
                (_hash(token), user["id"], now + SESSION_DAYS * 86400))
    return token


def session_key(token: str | None) -> str:
    """What a session is stored under. Push notifications keep this beside a device, so signing out cuts the tie."""
    return _hash(token) if token else ""


def session_user(token: str | None) -> dict | None:
    if not token or not enabled():
        return None
    rows = db.run("SELECT a.user_id, a.email, a.name FROM account_sessions s JOIN accounts a ON a.user_id = s.user_id "
                  "WHERE s.token_hash = ? AND s.expires_at > ?", (_hash(token), int(time.time())))
    return dict(zip(("id", "email", "name"), rows[0])) if rows else None


def close_session(token: str | None) -> None:
    if token:
        db.run("DELETE FROM account_sessions WHERE token_hash = ?", (_hash(token),))


def delete_account(user_id: str) -> None:
    """Removes everything: saved things, every device's session, and the sign-in record itself."""
    with db.transaction() as con:
        for clean_up in on_delete:
            clean_up(con, user_id)
        for table in ("account_items", "account_sessions", "accounts"):
            con.run(f"DELETE FROM {table} WHERE user_id = ?", (user_id,))
        if con.kind == "pg" and con.run("SELECT to_regclass('neon_auth.\"user\"')")[0][0]:
            con.run('DELETE FROM neon_auth."user" WHERE id::text = ?', (user_id,))


# ---------- keeping devices in step ----------
def _at(v) -> float:
    at = v.get("at") if isinstance(v, dict) else None
    return at if isinstance(at, (int, float)) else 0


def merge(kind: str, old: dict | None, new: dict | None, first: bool) -> dict | None:
    """What to keep when a device sends an item. first: the device has never seen the account's copy, so neither
    side is simply "newer" and nothing may be lost."""
    if old is None or new is None:
        return new
    if kind in ("journal", "asked"):                       # keep every version either side has
        field, seen = ("text" if kind == "journal" else "answer"), {}
        for v in sorted([*old.get("versions", []), *new["versions"]], key=_at):
            seen[(v.get(field), _at(v) if kind == "journal" else None)] = v
        out = {**old, **new, "versions": sorted(seen.values(), key=_at)}
        if kind == "asked":
            out["versions"] = out["versions"][-ANSWERS_MAX:]
        if first and (old.get("tags") or new.get("tags")):
            out["tags"] = list(dict.fromkeys([*(old.get("tags") or []), *(new.get("tags") or [])]))
        return out
    return old if _at(old) > _at(new) else new


def valid(kind: str, value: dict | None) -> bool:
    if value is None:
        return True
    if kind in ("journal", "asked"):
        vs = value.get("versions")
        return isinstance(vs, list) and bool(vs) and all(isinstance(v, dict) and _at(v) for v in vs)
    return True


def sync(user_id: str, cursor: int, changes: list[dict]) -> dict:
    """Save what changed on this device and return what it hasn't seen yet.

    Every save gives its rows the account's next number (rev). A device remembers the last number it saw (cursor),
    so "what's new for me?" is simply the rows above it. Rows it just sent always come back too, because merging
    may have changed them."""
    with db.transaction() as con:
        # taking the number first also makes two devices of one person wait for each other
        row = con.run("UPDATE accounts SET rev = rev + ? WHERE user_id = ? RETURNING rev", (1 if changes else 0, user_id))
        if not row:
            raise SignInError("Please sign in again.", 401)
        rev = row[0][0]
        for c in changes:
            kind, key = c["kind"], c["key"]
            found = con.run("SELECT value FROM account_items WHERE user_id = ? AND kind = ? AND item_key = ?", (user_id, kind, key))
            old = json.loads(found[0][0]) if found and found[0][0] else None
            value = merge(kind, old, c["value"], c["first"])
            text = None if value is None else json.dumps(value, ensure_ascii=False, separators=(",", ":"))
            while text and len(text) > VALUE_MAX and len(value.get("versions", [])) > 1:
                value["versions"].pop(0)                   # an enormous history lets go of its oldest version
                text = json.dumps(value, ensure_ascii=False, separators=(",", ":"))
            if text and len(text) > VALUE_MAX:
                raise SignInError("One of your entries is too long to save to your account.", 413)
            con.run("INSERT INTO account_items (user_id, kind, item_key, value, rev) VALUES (?, ?, ?, ?, ?) "
                    "ON CONFLICT (user_id, kind, item_key) DO UPDATE SET value = excluded.value, rev = excluded.rev",
                    (user_id, kind, key, text, rev))
        if con.run("SELECT COUNT(*) FROM account_items WHERE user_id = ? AND value IS NOT NULL", (user_id,))[0][0] > ITEMS_MAX:
            raise SignInError("Your account is full. Please delete some entries first.", 413)
        rows = con.run("SELECT kind, item_key, value FROM account_items WHERE user_id = ? AND rev > ? ORDER BY rev, kind, item_key",
                       (user_id, cursor))
    return {"cursor": rev, "items": [{"kind": k, "key": i, "value": json.loads(v) if v else None} for k, i, v in rows]}
