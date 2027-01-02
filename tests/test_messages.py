"""Chats between friends: only the two of them read one, and what a report does."""
import pytest

from app import messages
from test_api import ADMIN, auth, board, client  # noqa: F401
from test_friends import three  # noqa: F401
from test_push import service  # noqa: F401


@pytest.fixture(autouse=True)
def nobody_looking():
    messages.WATCHING.clear()


@pytest.fixture
def told(monkeypatch):
    sent = []
    monkeypatch.setattr("app.push.tell", lambda site, people, note: sent.append((people, note)))
    return sent


def chat(me, other, want=200, **q):
    r = me.d.get(f"/api/friends/chat/{other.pid}", params=q)
    assert r.status_code == want, r.text
    return r.json()


def say(me, other, text, want=200):
    return me.post(f"chat/{other.pid}", want, text=text)


def texts(me, other, **q):
    return [(m["mine"], m["text"]) for m in chat(me, other, **q)["messages"]]


def friend(me):
    return me.page()["friends"][0]


def test_friends_can_chat_and_see_what_is_new(three, told):
    ruth, naomi, _ = three
    say(ruth, naomi, "Good morning")
    say(ruth, naomi, "Did you read today?")
    assert told[0][1]["title"] == "Ruth" and told[0][1]["url"] == f"/?tab=friends&chat={ruth.pid}"
    assert naomi.d.get("/api/friends/news").json() == {"n": 2}
    assert friend(naomi)["unread"] == 2 and friend(naomi)["last"]["text"] == "Did you read today?"
    assert naomi.page()["feed"] == []                                      # a chat stays out of the list of verses and prayers
    assert friend(naomi)["unread"] == 2                                    # opening the Friends page isn't reading the chat
    assert texts(naomi, ruth) == [(False, "Good morning"), (False, "Did you read today?")]
    assert friend(naomi)["unread"] == 0 and naomi.d.get("/api/friends/news").json() == {"n": 0}
    told.clear()
    say(ruth, naomi, "Psalm 23 was lovely")                                # Naomi has the chat open: no notification on top
    assert told == [] and friend(ruth)["last"]["mine"] is True and friend(ruth)["unread"] == 0


def test_verses_and_cheers_show_in_the_chat_too(three):
    ruth, naomi, _ = three
    ruth.post("send", kind="verse", to=[naomi.pid], reference="John 3:16", note="For you")
    naomi.post("send", kind="cheer", to=[ruth.pid], note="keep")
    ruth.post("send", kind="prayer", note="Pray for my exam")
    first, second = chat(naomi, ruth)["messages"]                          # a prayer request is for all friends, so not here
    assert first["verses"][0]["reference"] == "John 3:16" and first["text"] == "For you" and second["text"] == "Keep going!"
    ruth.post("send", kind="verse", to=[naomi.pid], reference="John 3:16-17; Romans 8:28 (BSB)")
    assert [v["reference"] for v in chat(naomi, ruth)["messages"][-1]["verses"]] == ["John 3:16-17", "Romans 8:28 (BSB)"]


def test_nobody_else_can_read_or_write(three):
    ruth, naomi, boaz = three
    say(ruth, naomi, "Just for you")
    chat(boaz, ruth, 403), say(boaz, ruth, "Hello?", 403)
    boaz.befriend(ruth)
    assert texts(boaz, ruth) == [] and friend(boaz)["last"] is None
    assert client.get(f"/api/friends/chat/{ruth.pid}").status_code == 401
    naomi.post(f"people/{ruth.pid}/block")
    chat(ruth, naomi, 403), chat(naomi, ruth, 403), say(ruth, naomi, "Still there?", 403)


def test_links_are_turned_back_and_long_chats_come_in_parts(three):
    ruth, naomi, _ = three
    say(ruth, naomi, "See www.example.com", 422), say(ruth, naomi, "   ", 422)
    say(ruth, naomi, "John 3:16 and Psalm 119:105 helped me")
    for n in range(5):
        say(ruth, naomi, f"Message {n}")
    some = chat(naomi, ruth, n=2)
    assert some["more"] and [m["text"] for m in some["messages"]] == ["Message 3", "Message 4"]
    assert not chat(naomi, ruth, n=6)["more"]


def test_heavy_words_bring_a_caring_note(three):
    ruth, naomi, _ = three
    assert "988" in say(ruth, naomi, "I want to kill myself")["care"] and say(ruth, naomi, "See you soon")["care"] == ""


def test_the_writer_can_delete_and_the_reader_can_report(three):
    ruth, naomi, boaz = three
    bad, other = say(ruth, naomi, "Something unkind")["id"], say(ruth, naomi, "Something else")["id"]
    ruth.post(f"posts/{bad}/report", 422)                                  # not one's own
    boaz.post(f"posts/{bad}/report", 404)
    naomi.post(f"posts/{bad}/report"), naomi.post(f"posts/{bad}/report")
    assert client.get("/api/friends/admin/reports").status_code == 401
    ruth.delete(f"posts/{bad}"), naomi.delete(f"posts/{other}", 403)
    (r,) = client.get("/api/friends/admin/reports", headers=ADMIN).json()["reports"]
    assert (r["body"], r["author"], r["reporter"], r["there"]) == ("Something unkind", "Ruth", "Naomi", False)      # and nothing else they said
    assert texts(naomi, ruth) == [(False, "Something else")]


def test_the_owner_can_delete_a_message_and_stop_someone_writing(three):
    ruth, naomi, _ = three
    naomi.post(f"posts/{say(ruth, naomi, 'Something unkind')['id']}/report")
    look = lambda: client.get("/api/friends/admin/reports", headers=ADMIN).json()
    (r,) = look()["reports"]
    act = lambda what: client.post(f"/api/friends/admin/people/{r['pid']}/{what}", headers=ADMIN).status_code
    assert act("pause") == 200 and look()["paused"] == [{"pid": ruth.pid, "name": "Ruth"}]
    say(ruth, naomi, "More", 403), ruth.post("send", 403, kind="verse", to=[naomi.pid], reference="John 3:16", note="More")
    assert client.delete(f"/api/friends/admin/reports/{r['id']}?message=true", headers=ADMIN).status_code == 200
    assert look()["reports"] == [] and texts(naomi, ruth) == []
    assert act("resume") == 200
    say(ruth, naomi, "Sorry")


def test_deleting_an_account_takes_its_messages_and_reports(three):
    from app import db
    ruth, naomi, _ = three
    naomi.post(f"posts/{say(ruth, naomi, 'Something unkind')['id']}/report")
    assert ruth.d.request("DELETE", "/api/account").status_code == 200
    with db.connect() as con:
        assert [con.run(f"SELECT COUNT(*) FROM {t}")[0][0] for t in ("friend_posts", "friend_reports")] == [0, 0]


def test_only_the_owners_devices_hear_of_a_report_and_not_what_it_says(three, service):  # noqa: F811
    ruth, naomi, _ = three
    mine, other = service.phone("m"), service.phone("o")
    ask = lambda p, **kw: client.post("/api/push/reports", json={"endpoint": p.endpoint, **kw}, headers=ADMIN)
    assert ask(mine).json() == {"on": False} and ask(mine, on=True).status_code == 404      # not signed up for notifications yet
    mine.save(), other.save()
    assert client.post("/api/push/reports", json={"endpoint": other.endpoint, "on": True}).status_code == 401
    assert ask(mine, on=True).json() == {"on": True} and ask(other).json() == {"on": False}
    mine.save(verse=8)                                                     # changing other notifications leaves it on
    bad = say(ruth, naomi, "Something unkind")["id"]
    naomi.post(f"posts/{bad}/report"), naomi.post(f"posts/{bad}/report")   # told once, however often they tap
    (who, notice), = service.got
    assert who == "m" and notice["tag"] == "report" and not any(w in str(notice) for w in ("unkind", "Ruth", "Naomi"))
    service.got.clear()
    assert ask(mine, on=False).json() == {"on": False}
    naomi.post(f"posts/{say(ruth, naomi, 'Again')['id']}/report")
    assert service.got == []
