"""Home's "When ____ read this"."""
import pytest
from fastapi.testclient import TestClient

from app import home, main, moments, search

client = TestClient(main.app)


@pytest.fixture(autouse=True)
def fresh(monkeypatch):
    main._hits.clear()
    monkeypatch.setattr(main, "get_llm", lambda: pytest.fail("the AI was not needed"))


class AI:
    def __init__(self, reply): self.reply = reply
    def complete(self, *a, **k):
        if isinstance(self.reply, Exception): raise self.reply
        return self.reply


def ask(text):
    return client.post("/api/moments", json={"text": text}).json()


def refs(text):
    return [v["reference"] for v in ask(text)["verses"]]


def test_every_verse_exists():
    con = search.connect()
    assert [r for picks in [moments.HARD, *(m[0] for m in moments.MOMENTS.values())] for r in picks if not home.lookup(con, r)] == []


def test_each_tag_gives_its_own_verses():
    for tag in client.get("/api/moments").json():
        assert refs(tag) == moments.MOMENTS[tag][0]


@pytest.mark.parametrize("text,tag", [("I\u2019m worried about tomorrow", "I need peace"), ("my grandma passed away", "I'm grieving"),
                                      ("I lost my job", "money is tight"), ("I feel so LONELY", "I feel alone"), ("i'm mad at my brother", "I'm angry")])
def test_own_words(text, tag):
    assert set(moments.MOMENTS[tag][0]) <= set(refs(text))


def test_two_moments_take_turns():
    assert refs("I'm angry and tired")[:2] == [moments.MOMENTS["I need strength"][0][0], moments.MOMENTS["I'm angry"][0][0]]


def test_words_we_do_not_know_go_to_the_ai(monkeypatch):
    for reply, want in [("I need wisdom", "I need wisdom"), ("\u201cJohn 99:9\u201d", None), ("NONE", None), (RuntimeError("down"), None)]:
        monkeypatch.setattr(main, "get_llm", lambda: AI(reply))
        assert refs("exams next week") == (moments.MOMENTS[want][0] if want else [])
    monkeypatch.setattr(main, "get_llm", lambda: None)
    assert refs("exams next week") == []


def test_someone_in_danger_sees_where_to_get_help(monkeypatch):
    d = ask("I want to die")
    assert "988" in d["care"] and d["verses"]
    assert "988" in ask("my husband hits me")["care"]
    assert ask("I'm tired")["care"] is None
    monkeypatch.setattr(main, "get_llm", lambda: AI("CARE"))
    d = ask("nobody would miss me")
    assert "988" in d["care"] and d["verses"]


def test_empty_and_very_long_are_turned_back():
    assert client.post("/api/moments", json={"text": ""}).status_code == client.post("/api/moments", json={"text": "x" * 121}).status_code == 422
