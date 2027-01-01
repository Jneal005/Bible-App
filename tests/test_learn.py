"""The question of the day."""
from datetime import date, timedelta

from app import home, learn, search

START = date(2027, 1, 1)


def year():
    con = search.connect()
    return [learn.question(con, START + timedelta(n)) for n in range(366)]


def test_every_question_for_a_year_is_sound():
    con, asked = search.connect(), year()
    for q in asked:
        assert len(q["choices"]) == len(set(q["choices"])) == 4 and q["link"].startswith("/read/")
        if q["kind"] == "verse":
            whole = home.lookup(con, q["reference"])["text"]
            assert whole.startswith(q["question"]) and q["choices"][q["answer"]] in whole
            assert not any(c in whole for i, c in enumerate(q["choices"]) if i != q["answer"])
    assert all(a["question"] != b["question"] for a, b in zip(asked, asked[1:]))
    assert sum(q["kind"] == "verse" for q in asked) > 150


def test_a_verse_returns_after_longer_and_longer_waits():
    asked = year()
    days = {}
    for n, q in enumerate(asked[:60]):
        if q["kind"] == "verse":
            shown = [g for g in range(1, 32) if home.DAILY[((START + timedelta(n)).toordinal() - g) % len(home.DAILY)] == q["reference"]]
            days.setdefault(q["reference"], []).append(shown[0])
    assert all(gaps in ([1, 3, 11], [3, 11], [11], [1, 3], [1]) for gaps in days.values()) and [1, 3, 11] in days.values()


def test_trivia_does_not_repeat_until_all_has_been_asked():
    first = [q["question"] for q in year()[:2 * len(learn.BANK)] if q["kind"] == "trivia" and date.fromisoformat(q["day"]).toordinal() % 2 == 0]
    assert len(first) == len(set(first)) == len(learn.BANK)


def test_the_page_can_ask_for_a_day():
    from fastapi.testclient import TestClient
    from app import main
    client = TestClient(main.app)
    assert client.get("/api/question", params={"day": "2027-01-02"}).json()["day"] == "2027-01-02"
    assert client.get("/api/question", params={"day": "0001-01-01"}).status_code == 200
    assert client.get("/api/question", params={"day": "soon"}).status_code == 422
