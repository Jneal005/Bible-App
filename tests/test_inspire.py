"""Encouragement: motivating scriptures, and sayings with a scripture that reflects them."""
from datetime import date, timedelta
from urllib.parse import unquote

from fastapi.testclient import TestClient

from app import home, inspire, main, search

client = TestClient(main.app)


def test_every_notice_for_a_cycle_leads_somewhere_real():
    con, seen = search.connect(), []
    for n in range(2 * max(len(inspire.SCRIPTURES), len(inspire.SAYINGS))):
        d = inspire.notice(con, date(2027, 1, 1) + timedelta(n))
        seen.append(d["body"])
        assert client.get(d["url"]).status_code == 200 and len(d["body"]) < 330 and " ," not in d["body"] and " ." not in d["body"]
        if "saying=" in d["url"]:
            assert client.get("/api/saying/" + d["url"].split("saying=")[1]).status_code == 200
        else:
            place, verse = unquote(d["url"]).removeprefix("/read/").split("#verse-")
            assert home.lookup(con, f"{place.replace('/', ' ')}:{verse}")["reference"] == d["title"]
    assert len(set(seen)) == len(inspire.SCRIPTURES) + len(inspire.SAYINGS)


def test_a_saying_shows_its_scripture_word_for_word():
    con = search.connect()
    for key, (text, by, ref, about, how) in inspire.SAYINGS.items():
        r = inspire.saying(con, key)
        assert text in r["question"] and by in r["question"] and how in r["answer"] and f"[[{ref}]]" in r["answer"]
        assert r["quotes"][ref] and r["quotes"][ref] == home.lookup_range(con, ref)
        for turn in (r["question"], r["answer"]):
            main.Turn(role="user", content=turn)                                   # follow-up questions send it back
    assert client.get("/api/saying/nope").status_code == 404
