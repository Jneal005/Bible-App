"""Friends: who can reach whom, and what each person sees. Listening together is tested without waiting for real time."""
import json
import time

import pytest

from app import accounts, db, friends, listen, main
from test_api import auth, board, sign_in  # noqa: F401  (fixtures)
from test_push import OFF, service  # noqa: F401


class Person:
    def __init__(self, name, sharing=False):
        self.name, self.d = name, sign_in(f"{name.lower()}@example.com")
        assert self.page() == {"me": None}
        assert self.d.post("/api/friends/me", json={"name": name, "sharing": sharing}).status_code == 200
        self.me = self.page()["me"]
        self.pid, self.code = self.me["pid"], self.me["code"]

    def page(self):
        return self.d.get("/api/friends").json()

    def post(self, path, want=200, **body):
        main._hits.clear()
        r = self.d.post("/api/friends/" + path, json=body)
        assert r.status_code == want, r.text
        return r.json()

    def delete(self, path, want=200):
        assert self.d.delete("/api/friends/" + path).status_code == want

    def thing(self, n, want=200):
        r = self.d.get(f"/api/friends/things/{n}")
        assert r.status_code == want
        return r.json()

    def befriend(self, other):
        assert self.post("add", code=other.code)["status"] == "asked"
        other.post(f"people/{self.pid}/accept")
        return self

    def sync(self, *changes):
        r = self.d.post("/api/account/sync", json={"changes": [dict(zip(("kind", "key", "value"), c)) for c in changes]})
        assert r.status_code == 200, r.text


@pytest.fixture
def three(auth):  # noqa: F811
    """Ruth and Naomi are friends. Boaz is a stranger to both."""
    listen.ROOMS.clear()
    ruth, naomi, boaz = Person("Ruth"), Person("Naomi"), Person("Boaz")
    ruth.befriend(naomi)
    return ruth, naomi, boaz


def names(people):
    return [p["name"] for p in people]


def test_friends_need_an_account(auth):
    assert main and sign_in().get("/api/friends").status_code == 200
    from test_api import client
    for path in ("friends", "friends/news", "friends/things/1"):
        assert client.get("/api/" + path).status_code == 401
    assert client.post("/api/friends/send", json={"kind": "verse"}).status_code == 401


def test_a_typed_code_asks_and_an_invite_link_is_enough(three):
    ruth, naomi, boaz = three
    assert boaz.post("add", code=ruth.code[:4].lower() + "-" + ruth.code[4:])["status"] == "asked"
    assert names(ruth.page()["asked"]) == ["Boaz"] and names(boaz.page()["waiting"]) == ["Ruth"] and boaz.page()["friends"] == []
    boaz.post(f"people/{ruth.pid}/accept", 404)                     # nobody can say yes for someone else
    ruth.post(f"people/{boaz.pid}/decline")
    assert ruth.page()["asked"] == [] and boaz.page()["waiting"] == []
    token = ruth.post("invite")["invite"]
    assert token == ruth.post("invite")["invite"]
    assert boaz.d.get(f"/api/friends/invite/{token}").json() == {"name": "Ruth"}
    assert boaz.post("add", invite=token) == {"status": "friends", "name": "Ruth", "new": True}
    assert "new" not in boaz.post("add", invite=token)          # a second tap isn't another friend who joined
    assert names(ruth.page()["friends"]) == ["Boaz", "Naomi"] and names(boaz.page()["friends"]) == ["Ruth"]
    ruth.post("add", 422, invite=token)
    ruth.post("code")
    boaz.post("add", 404, code=ruth.code)
    assert boaz.d.get(f"/api/friends/invite/{token}").status_code == 404


def test_old_invite_links_stop_working(three, monkeypatch):
    ruth, _, boaz = three
    token = ruth.post("invite")["invite"]
    monkeypatch.setattr(friends, "_now", lambda: int(time.time()) + 8 * friends.DAY)
    boaz.post("add", 404, invite=token)
    boaz.post("add", 404, invite="")
    assert ruth.post("invite")["invite"] != token


def test_emails_and_account_ids_never_leave(three):
    ruth, naomi, _ = three
    naomi.post("send", kind="verse", to=[ruth.pid], reference="John 3:16", note="For you")
    naomi.post("things", kind="trivia", to=[ruth.pid], what="love")
    ids = [r[0] for r in db.run("SELECT user_id FROM accounts")]
    text = json.dumps(ruth.page())
    assert "@" not in text and not any(f'"{i}"' in text for i in ids)


def test_a_verse_reaches_only_the_friend_it_was_sent_to(three):
    ruth, naomi, boaz = three
    boaz.befriend(ruth)
    ruth.post("send", kind="verse", to=[naomi.pid], reference="John 3:16", note="Thinking of you")
    assert naomi.d.get("/api/friends/news").json() == {"n": 1}
    got, = naomi.page()["feed"]
    assert got["verse"]["text"].startswith("For God so loved") and got["note"] == "Thinking of you" and got["from"]["name"] == "Ruth" and got["new"]
    assert naomi.d.get("/api/friends/news").json() == {"n": 0}
    assert boaz.page()["feed"] == []
    boaz.post(f"posts/{got['id']}/react", 404)
    naomi.post(f"posts/{got['id']}/react"); naomi.post(f"posts/{got['id']}/react")
    mine, = ruth.page()["feed"]
    assert mine["names"] == ["Naomi"] and mine["count"] == 1 and mine["to"] == "Naomi"
    naomi.delete(f"posts/{got['id']}", 403)
    ruth.delete(f"posts/{got['id']}")
    assert naomi.page()["feed"] == []


def test_several_verses_go_out_as_one_post(three):
    ruth, naomi, _ = three
    ruth.post("send", kind="verse", to=[naomi.pid], reference="John 3:16-17; Romans 8:28", note="Read these")
    got, = naomi.page()["feed"]
    assert got["reference"] == "John 3:16-17; Romans 8:28" and [v["reference"] for v in got["verses"]] == ["John 3:16-17", "Romans 8:28"]
    assert got["verse"] == got["verses"][0] and "condemn the world" in got["verse"]["text"]
    ruth.post("send", 422, kind="verse", to=[naomi.pid], reference="John 3:16; John 99:1")
    ruth.post("send", 422, kind="verse", to=[naomi.pid], reference="John 3:16 (ESV)")
    ruth.post("send", kind="verse", to=[naomi.pid], reference="John 3:16 (BSB); John 3:17")
    bsb, kjv = naomi.page()["feed"][0]["verses"]
    assert bsb["reference"] == "John 3:16 (BSB)" and "one and only" in bsb["text"] and kjv["reference"] == "John 3:17"
    ruth.post("send", 422, kind="verse", to=[naomi.pid], reference="; ".join(f"John 3:{n}" for n in range(1, 23, 2)))
    ruth.post("send", 422, kind="verse", to=[naomi.pid], reference=" ; ")
    assert len(naomi.page()["feed"]) == 2


def test_strangers_and_bad_notes_are_refused(three):
    ruth, naomi, boaz = three
    ruth.post("send", 403, kind="verse", to=[naomi.pid, boaz.pid], reference="John 3:16")
    ruth.post("send", 422, kind="verse", to=[], reference="John 3:16")
    ruth.post("send", 422, kind="verse", to=[naomi.pid], reference="John 99:1")
    for note in ("see www.example.com", "write me at a@b.co", "call 555 123 4567 89"):
        ruth.post("send", 422, kind="verse", to=[naomi.pid], reference="John 3:16", note=note)
    ruth.post("send", kind="verse", to=[naomi.pid], reference="John 3:16", note="Amen")
    assert len(naomi.page()["feed"]) == 1
    ruth.post("me", 422, name="www.example.com")


def test_removing_and_blocking(three):
    ruth, naomi, _ = three
    ruth.post("send", kind="verse", to=[naomi.pid], reference="John 3:16")
    plan = naomi.post("things", kind="plan", to=[ruth.pid], what="john")["id"]
    ruth.post(f"things/{plan}/join")
    naomi.post(f"people/{ruth.pid}/block")
    assert naomi.page()["feed"] == [] and names(naomi.page()["blocked"]) == ["Ruth"] and ruth.page()["friends"] == []
    assert ruth.page()["things"] == [] and names(naomi.thing(plan)["people"]) == ["Naomi"]
    assert ruth.post("add", code=naomi.code)["status"] == "asked"      # looks sent, but never arrives
    assert naomi.page()["asked"] == [] and ruth.page()["waiting"] == []
    ruth.post("add", 404, invite=naomi.post("invite")["invite"])
    ruth.post(f"people/{naomi.pid}/block"); ruth.post(f"people/{naomi.pid}/unblock")
    assert names(naomi.page()["blocked"]) == ["Ruth"]                  # one person's change never undoes the other's block
    naomi.post(f"people/{ruth.pid}/unblock")
    ruth.befriend(naomi)
    ruth.post(f"people/{naomi.pid}/remove")
    assert ruth.page()["friends"] == naomi.page()["friends"] == []


def test_trivia_scores_stay_hidden_until_you_have_played(three):
    ruth, naomi, boaz = three
    n = ruth.post("things", kind="trivia", to=[naomi.pid], what="miracles")["id"]
    t = ruth.thing(n)
    right = [q["answer"] for q in t["questions"]]
    assert len(right) >= 5 and naomi.thing(n)["status"] == "asked"
    boaz.thing(n, 404); boaz.post(f"things/{n}/play", 404, picks=right)
    ruth.post(f"things/{n}/play", 422, picks=[0])
    ruth.post(f"things/{n}/play", picks=right)
    ruth.post(f"things/{n}/play", 409, picks=right)
    seen = naomi.thing(n)
    assert [("score" in p, p["played"]) for p in seen["people"]] == [(False, False), (False, True)]
    naomi.post(f"things/{n}/play", picks=[(a + 1) % 4 for a in right])
    assert [p["score"] for p in naomi.thing(n)["people"]] == [0, len(right)]


def test_reading_a_plan_together(three):
    ruth, naomi, _ = three
    n = ruth.post("things", kind="plan", to=[naomi.pid], what="john")["id"]
    now = int(time.time() * 1000)
    ruth.sync(("plans", "john", {"start": now, "at": now}), ("chapters", "John 1", {"at": now + 5}), ("chapters", "John 2", {"at": now - 9000}))
    naomi.sync(("chapters", "John 1", {"at": now + 9000}))
    me, her = ruth.thing(n)["people"]
    assert (me["done"], me["finished"]) == (1, now + 5)                # John 2 was read before the plan began
    assert her["status"] == "asked" and "done" not in her              # nothing is shown until she joins
    naomi.post(f"things/{n}/join")
    naomi.sync(("chapters", "John 1", {"at": now + 60_000}))
    assert [p["done"] for p in ruth.page()["things"][0]["people"]] == [1, 1]
    naomi.post(f"things/{n}/leave")
    naomi.thing(n, 404)
    ruth.post(f"things/{n}/leave")
    assert not db.run("SELECT * FROM friend_things") and not db.run("SELECT * FROM friend_members")


def test_reading_today_is_shown_only_by_choice_and_cheers_come_once(three):
    ruth, naomi, _ = three
    naomi.sync(("days", "2027-01-01", {"at": 5}))
    assert ruth.page()["friends"][0]["read"] == ""
    naomi.post("me", name="Naomi", sharing=True)
    assert ruth.page()["friends"][0]["read"] == "2027-01-01"
    assert ruth.post("send", kind="cheer", to=[naomi.pid], note="amen")["sent"] == 1
    assert ruth.post("send", kind="cheer", to=[naomi.pid], note="keep")["sent"] == 0
    assert [p["note"] for p in naomi.page()["feed"]] == ["Amen!"] and ruth.page()["friends"][0]["cheered"]


def test_prayer_requests_reach_all_friends_but_not_later_ones(three):
    ruth, naomi, boaz = three
    assert ruth.post("send", kind="prayer", note="Please pray for my mother")["care"] == ""
    post = naomi.page()["feed"][0]
    naomi.post(f"posts/{post['id']}/react")
    assert ruth.page()["feed"][0]["names"] == ["Naomi"]
    db.run("UPDATE friend_posts SET created_at = created_at - 100")
    boaz.befriend(ruth)
    assert boaz.page()["feed"] == []
    boaz.post(f"people/{ruth.pid}/remove")
    boaz.post("send", 422, kind="prayer", note="Is anyone there?")
    assert "988" in ruth.post("send", kind="prayer", note="Some days I want to die")["care"]


def test_learning_a_verse_together(three, service):  # noqa: F811
    ruth, naomi, _ = three
    n = ruth.post("things", kind="memory", to=[naomi.pid], what="John 3:16")["id"]
    naomi.post(f"things/{n}/join")
    naomi.sync(("memory", "John 3:16", {"level": 2, "at": 1}))
    assert [(p["level"], p["learned"]) for p in ruth.thing(n)["people"]] == [(0, False), (2, False)]
    naomi.sync(("memory", "John 3:16", {"level": 3, "at": 2}))
    naomi.sync(("memory", "John 3:16", {"level": 1, "at": 3}))         # a later slip doesn't take it away
    assert ruth.thing(n)["people"][1]["learned"]


def test_groups_are_private_and_outlive_their_owner(three):
    ruth, naomi, boaz = three
    boaz.befriend(naomi)
    g = ruth.post("things", kind="group", to=[naomi.pid], what="Family")["id"]
    naomi.post("send", 404, kind="prayer", group=g, note="Before joining")
    naomi.post(f"things/{g}/join")
    naomi.post(f"things/{g}/ask", to=[boaz.pid])                       # a member may bring their own friend
    assert boaz.thing(g)["status"] == "asked" and "feed" not in boaz.thing(g)
    boaz.post(f"things/{g}/join")
    ruth.post("send", kind="verse", group=g, reference="Psalms 23:1")
    assert boaz.thing(g)["feed"][0]["verse"]["reference"] == "Psalms 23:1" and boaz.page()["feed"][0]["group"]["name"] == "Family"
    p = ruth.post("things", kind="plan", group=g, what="comfort")["id"]
    assert boaz.thing(g)["things"][0]["status"] == "open"
    boaz.post(f"things/{p}/join")
    boaz.delete(f"things/{g}", 403); boaz.delete(f"things/{g}/people/{naomi.pid}", 403)
    ruth.delete(f"things/{g}/people/{boaz.pid}")
    boaz.thing(g, 404); boaz.thing(p, 404)
    ruth.d.delete("/api/account")
    left = naomi.thing(g)
    assert left["mine"] and names(left["people"]) == ["Naomi"] and left["feed"] == []
    naomi.delete(f"things/{g}")
    assert not db.run("SELECT * FROM friend_things")


def test_deleting_an_account_leaves_nothing_behind(three):
    ruth, naomi, _ = three
    ruth.post("send", kind="verse", to=[naomi.pid], reference="John 3:16")
    naomi.post("send", kind="verse", to=[ruth.pid], reference="John 3:17")
    ruth.post("things", kind="trivia", to=[naomi.pid], what="love")
    uid = db.run("SELECT user_id FROM friend_profiles WHERE name = 'Ruth'")[0][0]
    ruth.d.delete("/api/account")
    for table in ("friend_profiles", "friend_links", "friend_posts", "friend_members", "friend_things"):
        assert uid not in str(db.run(f"SELECT * FROM {table}"))
    assert naomi.page()["feed"] == [] and naomi.page()["friends"] == []


# ---- notifications ----
def test_news_reaches_a_friends_phone_until_they_sign_out(three, service):  # noqa: F811
    ruth, naomi, _ = three

    def phone(person, name, **kw):
        p = service.phone(name)
        r = person.d.post("/api/push/save", json={"endpoint": p.endpoint, "p256dh": p.p256dh, "auth": "MDEyMzQ1Njc4OWFiY2RlZg", "tz": "UTC",
                                                  "verse": OFF, "reading": OFF, "community": OFF, **kw})
        assert r.status_code == 200, r.text
    phone(naomi, "n", friends=0)
    ruth.post("send", kind="verse", to=[naomi.pid], reference="John 3:16", note="Hi")
    (who, notice), = service.got
    assert who == "n" and notice["title"] == "Ruth sent you a verse" and notice["body"] == "John 3:16. Hi" and notice["kind"] == "friends"
    service.got.clear()
    phone(naomi, "n", friends=OFF)
    ruth.post("send", kind="verse", to=[naomi.pid], reference="John 3:16")
    assert service.got == []
    phone(naomi, "n", friends=0)
    naomi.d.post("/api/account/signout")
    ruth.post("send", kind="verse", to=[naomi.pid], reference="John 3:16")
    assert service.got == []


# ---- listening together ----
def room_of(*n):
    r = listen.Room("a", "Ruth", {"b"}, "John", 3, 2, now=0)
    r.people = [listen.Listener(None, str(i), str(i), str(i)) for i in range(*n)]
    return r


def test_everyone_starts_each_verse_together():
    r = room_of(2)
    a, b = r.people
    r.hear(a, {"t": "play"}, 0)
    assert r.step(0) is None                                        # nobody is ready
    r.hear(a, {"t": "ready", "part": 1, "verse": 2}, 1)
    assert r.step(1) is None                                        # waits for b
    r.hear(b, {"t": "ready", "part": 1, "verse": 2}, 2)
    say = r.step(2)
    assert (say["verse"], say["at"]) == (0, 2450)
    r.hear(a, {"t": "done", "turn": say["turn"]}, 5)
    assert r.step(5) is None
    r.hear(b, {"t": "done", "turn": say["turn"]}, 6)
    assert r.step(6)["verse"] == 1


def test_one_slow_device_never_holds_the_rest_up():
    r = room_of(2)
    a, b = r.people
    r.play(0)
    r.hear(a, {"t": "ready", "part": 1, "verse": 2}, 0)
    assert r.step(3) is None
    say = r.step(7)                                                 # b is still downloading its voice
    assert say and not b.sounding
    r.hear(a, {"t": "done", "turn": say["turn"]}, 9)
    say = r.step(9)
    assert say["verse"] == 1                                        # and is not waited for again
    r.hear(b, {"t": "ready", "part": 1, "verse": 2}, 10)
    r.hear(a, {"t": "done", "turn": say["turn"]}, 12)
    say = r.step(12)
    assert say["verse"] == 2 and b.sounding                         # until it is ready
    r.people.remove(a)
    assert r.step(13) is None
    r.hear(b, {"t": "done", "turn": say["turn"] - 1}, 14)           # late news about an earlier verse
    assert r.step(14) is None
    r.hear(b, {"t": "done", "turn": say["turn"]}, 15)
    end = r.step(15)
    assert end["over"] and not end["playing"]


def test_a_room_lets_in_only_the_people_asked(three):
    ruth, naomi, boaz = three
    room = ruth.post("listen", to=[naomi.pid], book="John", chapter=3)["id"]
    ruth.post("listen", 403, to=[boaz.pid], book="John", chapter=3)
    at, own = f"/api/friends/listen/{room}", {"origin": "http://testserver"}
    from starlette.websockets import WebSocketDisconnect
    with pytest.raises(WebSocketDisconnect) as no:
        with ruth.d.websocket_connect(at, headers={"origin": "https://evil.example"}) as ws:
            ws.receive_json()
    assert no.value.code == 4403
    with pytest.raises(WebSocketDisconnect) as no:
        with boaz.d.websocket_connect(at, headers=own) as ws:
            ws.receive_json()
    assert no.value.code == 4404
    with ruth.d.websocket_connect(at, headers=own) as ws:
        state = ws.receive_json()
        assert state["book"] == "John" and names(state["people"]) == ["Ruth"]
        assert naomi.page()["rooms"][0]["names"] == ["Ruth"] and boaz.page()["rooms"] == [] and ruth.page()["rooms"][0]["names"] == []
        ws.send_json({"t": "chapter", "book": "Psalms", "chapter": 117})
        assert ws.receive_json()["part"] == 2
        ws.send_json({"t": "ready", "part": 2, "verse": 2})
        assert ws.receive_json()["people"][0]["ready"]
        ws.send_json({"t": "play"})
        assert ws.receive_json()["playing"]
        for verse in range(3):
            say = ws.receive_json()
            assert say["verse"] == verse
            ws.send_json({"t": "done", "turn": say["turn"]})
        assert ws.receive_json()["over"]
    assert naomi.page()["rooms"] == []


def test_an_invite_link_says_what_it_is_in_a_message():
    from test_api import client
    assert "invited to be friends on Scripture" in client.get("/?tab=friends&add=abc").text.split("<title>")[0]
    assert "og:title" not in client.get("/?tab=friends").text
