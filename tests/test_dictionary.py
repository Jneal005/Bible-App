"""The dictionary: looking up any word of the King James Bible."""
import re

from fastapi.testclient import TestClient

from app import dictionary, main, search, usage

client = TestClient(main.app)


def look(word, **more):
    return client.get("/api/dictionary/word", params={"word": word, **more})


def test_forms_lead_to_their_word():
    for asked, word in {"spake": "speak", "loveth": "love", "gavest": "give", "men": "man", "cities": "city", "man\u2019s": "man", "Egyptians": "Egypt", "besought": "beseech"}.items():
        assert look(asked).json()["entries"][0]["word"] == word, asked


def test_a_capital_tells_a_name_from_a_word():
    assert [e["word"] for e in look("Mark").json()["entries"]] == ["Mark"] and [e["word"] for e in look("mark").json()["entries"]] == ["mark"]
    assert [e["word"] for e in look("Mark", start=True).json()["entries"]] == ["mark", "Mark"]       # the first word of a sentence may be either
    assert look("JESUS").json()["entries"][0]["word"] == "Jesus"


def test_old_meaning_and_the_word_behind_it():
    r = look("charity", at="1 Corinthians 13:4").json()
    assert r["entries"][0]["old"] == "in the King James Bible this means love" and r["behind"][0]["sounds"] == "ag\u00e1p\u0113"
    assert look("charity", at="nowhere").json()["behind"] == []


def test_bible_dictionary_links_lead_to_real_verses():
    e = look("Nicodemus").json()["entries"][0]
    assert e["source"].startswith("Easton") and e["links"]
    for said, link in e["links"].items():
        assert said in " ".join(e["bible"]) and client.get("/api/chapter/" + link.split("/read/")[1].split("#")[0]).status_code == 200


def test_unknown_word():
    assert look("zzzz").status_code == 404 and look("").status_code == 422 and look("...").status_code == 404


def test_browsing():
    r = client.get("/api/dictionary", params={"q": "lov"}).json()
    assert "love" in [w["word"] for w in r["words"]] and all(w["brief"] for w in r["words"])
    names = client.get("/api/dictionary", params={"kind": "names", "q": "M"}).json()
    assert names["more"] and all(w["word"][0] == "M" for w in names["words"])
    assert client.get("/api/dictionary", params={"q": "spake"}).json()["form"] == "speak"
    assert client.get("/api/dictionary", params={"kind": "rude"}).status_code == 422


def test_nearly_every_word_of_the_bible_has_an_entry():
    con, known, missing, total = search.connect(), {}, 0, 0
    for row in con.execute("SELECT text FROM verses"):
        for w in re.findall(r"[^\W\d_]+(?:-[^\W\d_]+)*", re.sub(r"[\u2019']s?\b", "", row["text"])):
            if w not in known:
                known[w] = bool(dictionary._find(con, w, False))
            total, missing = total + 1, missing + (not known[w])
    assert missing / total < .002


def test_counted_without_the_word():
    assert "dictionary" in usage.PAGES and "define" in usage.ACTIONS
