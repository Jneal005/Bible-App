"""Notifications. A stand-in push service opens each message the way a real browser would."""
import base64
import json
from datetime import datetime, timezone
from urllib.parse import urlsplit

import http_ece
import pytest
from cryptography.hazmat.primitives import serialization
from cryptography.hazmat.primitives.asymmetric import ec
from fastapi.testclient import TestClient
from py_vapid import Vapid02

from app import db, main, push
from test_api import ADMIN, board, share  # noqa: F401  (board is a fixture)

client = TestClient(main.app)
OFF = push.OFF


def b64(raw):
    return base64.urlsafe_b64encode(raw).decode().rstrip("=")


class Phone:
    """One browser that has said yes to notifications."""
    def __init__(self, name="a", host="fcm.googleapis.com"):
        self.key, self.auth, self.endpoint = ec.generate_private_key(ec.SECP256R1()), b"0123456789abcdef", f"https://{host}/send/{name}"
        self.p256dh = b64(self.key.public_key().public_bytes(serialization.Encoding.X962, serialization.PublicFormat.UncompressedPoint))

    def save(self, tz="America/New_York", verse=OFF, reading=OFF, community=OFF, feedback=OFF, **over):
        return client.post("/api/push/save", json={"endpoint": self.endpoint, "p256dh": self.p256dh, "auth": b64(self.auth), "tz": tz,
                                                   "verse": verse, "reading": reading, "community": community, "feedback": feedback, **over})


class Service:
    def __init__(self):
        self.phones, self.got, self.status, self.headers = {}, [], 201, []

    def phone(self, name="a", **kw):
        p = Phone(name, **kw)
        self.phones[p.endpoint] = p
        return p

    def post(self, url, data=None, headers=None, timeout=None, **kw):
        assert timeout == 10
        p = self.phones[url]
        self.headers.append(headers)
        if self.status == 201:
            self.got.append((url[-1], json.loads(http_ece.decrypt(data, private_key=p.key, auth_secret=p.auth, version="aes128gcm"))))
        return type("R", (), {"status_code": self.status, "text": "", "headers": {}})()

    def tags(self):
        out, self.got = [(who, n["tag"]) for who, n in self.got], []
        return sorted(out)


@pytest.fixture
def service(board, monkeypatch):  # noqa: F811
    s = Service()
    main._hits.clear()
    push._signed.clear()
    monkeypatch.setattr("pywebpush.requests.post", s.post)
    monkeypatch.setenv("SITE_URL", "https://bible.example")
    return s


@pytest.fixture
def at(monkeypatch):
    """Set the time (UTC), then make the hourly call."""
    def go(day, hour, minute=0, call=True):
        monkeypatch.setattr(push, "_now", lambda: datetime(2026, 7, day, hour, minute, tzinfo=timezone.utc))
        main._hits.clear()
        if call:
            assert client.post("/api/push/send").status_code == 200
    return go


def test_the_verse_arrives_once_at_the_hour_each_person_chose(service, at):
    at(1, 2, call=False)
    service.phone("a").save("America/New_York", verse=8)         # 12:00 UTC
    service.phone("b").save("Asia/Kolkata", verse=8)             # 02:30 UTC
    at(2, 2); assert service.tags() == []
    at(2, 3); assert service.tags() == [("b", "verse")]
    at(2, 11); assert service.tags() == []
    at(2, 12)
    at(2, 12, 5)                                                 # a repeated call sends nothing new
    (who, notice), = service.got
    daily = client.get("/api/daily").json()
    assert who == "a" and notice["title"] == daily["reference"] and notice["body"] == daily["text"]
    assert client.get(notice["url"]).status_code == 200 and notice["url"].startswith("/devotional/")
    service.got.clear()
    at(3, 13); assert service.tags() == [("a", "verse")]         # the clock was an hour late: still worth sending
    at(4, 17); assert service.tags() == []                       # five hours late: not any more


def test_messages_are_signed_for_the_push_service(service, at):
    at(1, 2, call=False)
    p = service.phone("a", host="web.push.apple.com")
    p.save(verse=8)
    service.phone("b", host="web.push.apple.com").save(verse=8)
    at(2, 12)
    auth = [h["Authorization"] for h in service.headers]
    assert len(auth) == 2 and auth[0] == auth[1] and Vapid02.verify(auth[0])
    assert auth[0].endswith("k=" + client.get("/api/push/key").json()["key"])
    body = auth[0].split("t=")[1].split(".")[1]
    claims = json.loads(base64.urlsafe_b64decode(body + "=="))
    assert claims["aud"] == "https://web.push.apple.com" and claims["sub"] == "https://bible.example"


def test_many_senders_at_once_share_one_signature(service):
    import time
    from concurrent.futures import ThreadPoolExecutor
    signed = []

    class SlowKey:
        public_key = push._key().public_key

        def sign(self, claims):
            signed.append(claims)
            time.sleep(.05)
            return {"Authorization": str(len(signed))}

    key = SlowKey()
    with ThreadPoolExecutor(8) as pool:
        out = list(pool.map(lambda i: push._signature(key, f"https://web.push.apple.com/{i}", "https://bible.example"), range(8)))
    assert len(signed) == 1 and all(o == out[0] for o in out)


def test_an_hour_that_has_passed_starts_tomorrow(service, at):
    at(1, 13, call=False)                                        # 9:00 in New York
    p = service.phone()
    p.save(verse=8)
    at(1, 14); assert service.tags() == []
    at(2, 12); assert service.tags() == [("a", "verse")]
    at(2, 13, call=False)
    p.save(verse=8)                                              # opening the app must not send it again
    at(2, 14); assert service.tags() == []


def test_reading_reminder_only_when_the_app_was_not_opened(service, at):
    at(1, 12, call=False)
    p = service.phone()
    p.save(reading=19)                                           # 23:00 UTC
    at(1, 23); assert service.tags() == []
    at(2, 23); assert service.got[0][1]["url"] == "/?tab=continue" and service.tags() == [("a", "reading")]
    at(3, 15, call=False); p.save(reading=19)
    at(3, 23); assert service.tags() == []


def test_community_news_only_when_there_is_some(service, at):
    share('{"decision":"approve"}')
    at(1, 2, call=False)
    p = service.phone()
    p.save(community=12)                                         # 16:00 UTC
    at(1, 16); assert service.tags() == []                       # nothing since signing up
    share('{"decision":"approve"}'); waiting = share(None)       # one is live, one waits for the admin
    assert waiting["status"] == "pending"
    at(2, 16); assert service.got[0][1]["body"].startswith("Someone has") and service.tags() == [("a", "community")]
    at(3, 16); assert service.tags() == []
    pending = client.get("/api/community/admin/pending", headers=ADMIN).json()
    post = (pending["posts"] if isinstance(pending, dict) else pending)[0]["id"]
    client.post(f"/api/community/admin/{post}/approve", headers=ADMIN)
    at(4, 16); assert service.tags() == [("a", "community")]     # approved later still counts as new
    for i in (1, 2):
        client.delete(f"/api/community/admin/{i}", headers=ADMIN)
    at(5, 16); assert service.tags() == []
    share('{"decision":"approve"}')
    at(6, 16); assert service.tags() == [("a", "community")]     # removed posts don't hide new ones


@pytest.mark.parametrize("status", [429, 503])
def test_a_busy_service_is_tried_again_next_hour(service, at, status):
    at(1, 2, call=False)
    share('{"decision":"approve"}')
    service.phone().save(verse=8, community=8)
    share('{"decision":"approve"}')
    service.status = status
    at(2, 12); assert service.tags() == []
    service.status = 201
    at(2, 13); assert service.tags() == [("a", "community"), ("a", "verse")]


def test_an_unreachable_service_does_not_stop_the_others(service, at):
    at(1, 2, call=False)
    service.phone("a").save(verse=8)
    service.phone("b").save(verse=8)
    del service.phones["https://fcm.googleapis.com/send/a"]      # posting to it now raises
    at(2, 12); assert service.tags() == [("b", "verse")]


@pytest.mark.parametrize("status", [404, 410])
def test_a_browser_that_unsubscribed_is_forgotten(service, at, status):
    at(1, 2, call=False)
    service.phone().save(verse=8)
    service.status = status
    at(2, 12)
    assert db.run("SELECT COUNT(*) FROM push_devices")[0][0] == 0


def test_turning_off_removes_everything_and_test_button(service, at):
    p = service.phone()
    assert client.post("/api/push/test", json={"endpoint": p.endpoint}).status_code == 502      # not signed up yet
    p.save(verse=8)
    assert client.post("/api/push/test", json={"endpoint": p.endpoint}).status_code == 200
    assert service.tags() == [("a", "test")]                                          # its own tag: a tap on a test isn't counted
    assert client.post("/api/push/off", json={"endpoint": p.endpoint}).status_code == 200
    assert db.run("SELECT COUNT(*) FROM push_devices")[0][0] == 0


@pytest.mark.parametrize("url", ["https://evil.example/x", "http://fcm.googleapis.com/x", "https://fcm.googleapis.com:8443/x",
                                 "https://fcm.googleapis.com@evil.example/", "https://evil.example/?.push.apple.com", "https://push.apple.com.evil.example/",
                                 "https://127.0.0.1/", "https://evil.example\\.push.apple.com/", "https://x\\@web.push.apple.com/", "https://[bad", "file:///etc/passwd", ""])
def test_only_real_push_services_are_called(service, url):
    assert service.phone().save(verse=8, endpoint=url).status_code == 422


@pytest.mark.parametrize("over", [{"p256dh": "AAAA"}, {"p256dh": "é"}, {"auth": "AAAA"}, {"tz": "Mars/Base"}, {"tz": "../../etc/passwd"}, {"tz": ""},
                                  {"verse": 24}, {"verse": -2}, {"feedback": 9}])
def test_bad_sign_ups_are_turned_away(service, over):
    assert service.phone().save(**{"verse": 8, **over}).status_code == 422


def test_real_service_addresses_are_accepted():
    for host in ("fcm.googleapis.com", "web.push.apple.com", "updates.push.services.mozilla.com", "wns2-by3p.notify.windows.com"):
        assert urlsplit(f"https://{host}/x").hostname == host and push.valid_endpoint(f"https://{host}/x")


def test_the_worker_and_manifest_are_served():
    r = client.get("/sw.js")
    assert r.status_code == 200 and "javascript" in r.headers["content-type"] and r.headers["cache-control"] == "no-cache"
    m = client.get("/static/manifest.json").json()
    assert m["display"] == "standalone" and all(client.get(i["src"]).status_code == 200 for i in m["icons"])


def test_sent_notifications_are_counted_on_the_persons_own_day(service, at):
    at(1, 2, call=False)
    service.phone().save(verse=8, reading=21)
    at(2, 12)                                                                          # 8 AM on 2 July
    at(3, 1); at(3, 2)                                                                 # still 2 July where they are, sent only once
    assert db.run("SELECT day, item, times FROM usage_daily ORDER BY item") == [("2026-07-02", "sent:reading", 1), ("2026-07-02", "sent:verse", 1)]
    service.status = 500
    at(3, 12)
    assert db.run("SELECT SUM(times) FROM usage_daily")[0][0] == 2                     # one that failed was not sent


def test_the_ask_for_a_review_comes_on_saturday_at_five(service, at):
    at(1, 2, call=False)
    service.phone("a").save("America/New_York", feedback=17)                           # 21:00 UTC
    service.phone("b").save("Asia/Tokyo", feedback=17)                                 # 08:00 UTC
    service.phone("c").save("America/New_York", verse=8)
    at(3, 21); assert service.tags() == []                                             # a Friday
    at(4, 8); assert service.tags() == [("b", "feedback")]                             # Saturday 4 July 2026
    at(4, 12); service.tags()                                                          # c's verse
    at(4, 20); assert service.tags() == []
    at(4, 21); at(4, 22)
    (who, notice), = service.got
    assert who == "a" and notice["url"] == "/?tab=feedback" and client.get(notice["url"]).status_code == 200
    service.got.clear()
    at(5, 21); assert service.tags() == []
    at(11, 21); assert service.tags() == [("a", "feedback")]                           # and again a week later (b's hour is long past)


def test_a_page_from_before_the_review_notice_leaves_it_alone(service, at):
    at(1, 2, call=False)
    p = service.phone()
    p.save(verse=8, feedback=17)
    p.save(verse=8, feedback=None)
    assert db.run("SELECT feedback FROM push_devices") == [(17,)]
    service.phone("b").save(verse=8, feedback=None)
    assert db.run("SELECT feedback FROM push_devices ORDER BY feedback") == [(OFF,), (17,)]


def test_devices_signed_up_before_the_review_notice_get_it_unless_all_is_off(board, tmp_path, monkeypatch):  # noqa: F811
    import sqlite3
    path = str(tmp_path / "old.db")
    old = sqlite3.connect(path)
    old.execute(next(s for s in db._schema if "push_devices" in s))                    # the table as it was
    for name, verse in (("on", 8), ("off", OFF)):
        old.execute("INSERT INTO push_devices (endpoint, p256dh, auth, tz, verse, reading, community, seen_day, posts_told, created_at) "
                    "VALUES (?, '', '', 'UTC', ?, -1, -1, '', 0, 0)", (name, verse))
    old.commit(); old.close()
    monkeypatch.setenv("COMMUNITY_DB", path)
    assert db.run("SELECT endpoint, feedback, feedback_day FROM push_devices ORDER BY endpoint") == [("off", OFF, ""), ("on", 17, "")]


def test_the_question_of_the_day_matches_the_page(service, at):
    at(1, 2, call=False)
    p = service.phone()
    p.save(learn=15)                                                                   # 19:00 UTC
    for day in (1, 2):
        at(day, 19); at(day, 20)
        (_, notice), = service.got
        service.got.clear()
        q = client.get("/api/question", params={"day": f"2026-07-0{day}"}).json()
        assert notice["tag"] == "learn" and q["question"] in notice["body"] and notice["url"] == f"/?tab=trivia&day=2026-07-0{day}"
        assert client.get(notice["url"]).status_code == 200


def test_it_goes_quiet_when_someone_is_away(service, at):
    at(1, 2, call=False)                                                               # 30 June in New York
    p = service.phone()
    p.save(verse=8, reading=19, community=19, learn=19)                                # 23:00 UTC
    got = {}
    for day in range(1, 31):
        share('{"decision":"approve"}')
        at(day, 12); at(day, 23)
        for _, n in service.got:
            got.setdefault(n["tag"], []).append((day, n.get("away")))
        service.got.clear()
    days = lambda k: [d for d, _ in got[k]]
    assert days("verse") == list(range(1, 31))                                         # the verse keeps coming
    assert days("learn") == days("community") == list(range(1, 7))
    assert got["reading"] == [(d, False) for d in range(1, 7)] + [(13, True), (20, True), (27, True)]
    at(30, 15, call=False); p.save(verse=8, reading=19, community=19, learn=19)        # back again
    at(31, 23); assert service.tags() == [("a", "community"), ("a", "learn"), ("a", "reading")]


def test_pages_opened_before_the_question_existed_leave_it_as_it_was(service, at):
    at(1, 2, call=False)
    p = service.phone()
    p.save(verse=8, learn=10)
    p.save(verse=8)
    assert db.run("SELECT learn FROM push_devices") == [(10,)]


def test_encouragement_comes_once_a_day_at_a_changing_daytime_hour(service, at):
    from zoneinfo import ZoneInfo
    at(1, 5, call=False)                                                               # 1 AM in New York
    for name in "ab":
        service.phone(name).save(verse=9, learn=15, inspire=0)
    hours = {"a": [], "b": []}
    for day in range(1, 7):
        for hour in range(5, 29):
            at(day + hour // 24, hour % 24)
            local = datetime(2026, 7, day + hour // 24, hour % 24, tzinfo=timezone.utc).astimezone(ZoneInfo("America/New_York"))
            hours_now = [(who, n["tag"]) for who, n in service.got]
            for who in "ab":
                mine = [t for w, t in hours_now if w == who]
                assert len(mine) <= 1                                                  # never two at once
                if mine == ["inspire"]:
                    hours[who].append((local.day, local.hour))
            service.got.clear()
    for who in "ab":
        assert [d for d, _ in hours[who]] == list(range(1, 7))
        assert all(h in push.DAYTIME and h not in (9, 15) for _, h in hours[who]) and len({h for _, h in hours[who]}) > 2
    assert hours["a"] != hours["b"]


def test_encouragement_is_paused_when_away_and_old_pages_leave_it_alone(service, at):
    at(1, 5, call=False)
    p = service.phone()
    p.save(verse=8, inspire=0)
    p.save(verse=8)
    assert db.run("SELECT inspire FROM push_devices") == [(0,)]
    for hour in range(5, 29):
        at(9 + hour // 24, hour % 24)
    assert service.tags() == [("a", "verse")]
    assert p.save(verse=8, inspire=12).status_code == 422
