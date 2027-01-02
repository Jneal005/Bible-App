"""Reading plans and the words behind a verse."""
import json
import re
import shutil
import subprocess
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from app import accounts, main, search, usage, words

client = TestClient(main.app)
STATIC = Path(__file__).parent.parent / "static"


def test_every_plan_names_real_chapters_once():
    real = {f"{b['name']} {c}" for b in client.get("/api/books").json() for c in range(1, b["chapters"] + 1)}
    plans = {p["id"]: [c for day in p["days"] for c in day] for p in client.get("/api/plans").json()}
    for chapters in plans.values():
        assert set(chapters) <= real and len(chapters) == len(set(chapters))
    assert set(plans["year"]) == real and len(plans["new"]) == 260


def test_plans_have_as_many_days_as_they_say():
    days = {p["id"]: p["days"] for p in client.get("/api/plans").json()}
    assert {k: len(d) for k, d in days.items()} == {"start": 7, "john": 21, "comfort": 7, "faith": 14, "proverbs": 31, "story": 30, "new": 90, "year": 365}
    assert all(day for d in days.values() for day in d) and {len(d) for d in days["year"]} == {3, 4}


def test_plan_goals_are_survey_goals():
    assert {p["goal"] for p in client.get("/api/plans").json()} - {""} <= set(usage.GOALS)


def test_words_of_a_verse():
    w = client.get("/api/words", params={"reference": "1 Corinthians 13:4"}).json()
    assert {"word": "charity", "meaning": "in the King James Bible this means love"} in w["old"]
    love = next(x for x in w["words"] if x["english"] == ["charity"])
    assert love["code"] == "G26" and love["language"] == "Greek" and love["sounds"] == "agápē" and love["usual"][0]["english"] == "love"
    assert next(x for x in client.get("/api/words", params={"reference": "Psalms 23:1"}).json()["words"])["language"] == "Hebrew"
    assert client.get("/api/words", params={"reference": "John 99:1"}).status_code == 404


def test_every_verse_with_a_word():
    first, last = (client.get("/api/word/G26", params={"page": n}).json() for n in (1, 6))
    assert first["total"] == 106 and first["more"] and len(first["verses"]) == words.ENOUGH
    assert not last["more"] and len(last["verses"]) == 6
    assert client.get("/api/word/G99999").status_code == 404 and client.get("/api/word/x'--").status_code == 404


def test_old_words_are_listed_once_and_thee_comes_last():
    found = [o["word"] for o in words.old_words("Thou shalt not covet, nor covet thy neighbour's raiment.")]
    assert found == ["covet", "raiment", "thou"]


def test_word_list_has_no_word_twice():
    forms = [f for k in (words.OLD | words.LAST) for f in k.split()]
    assert len(forms) == len(set(forms))


def test_every_old_word_is_in_the_bible():
    seen = {w for (t,) in search.connect().execute("SELECT text FROM verses") for w in re.findall(r"[a-z]+", t.lower())}
    assert [k for k in words.OLD if not set(k.split()) & seen] == []


def test_the_page_and_the_server_keep_the_same_things():
    page = re.search(r"const KINDS = \[(.*?)\]", (STATIC / "account.js").read_text()).group(1)
    assert tuple(re.findall(r"'(\w+)'", page)) == accounts.KINDS


def test_everything_the_page_counts_is_known():
    code = "".join((STATIC / f).read_text() for f in ("study.js", "index.html"))
    assert set(re.findall(r"USAGE\.did\('(\w+)'\)", code)) <= set(usage.ACTIONS)


def test_underlines_show_on_older_iphones():
    """Before iOS 26.2, Safari ignores `text-decoration` when it has more than the line in it, and nothing is underlined."""
    for f in [*STATIC.glob("*.css"), *STATIC.glob("*.html"), *STATIC.glob("*.js")]:
        assert not re.search(r"text-decoration:\s*(underline|line-through)\s+[^;}!\s]", f.read_text()), f.name


JOHN = "For God so loved the world, that he gave his only begotten Son, that whosoever believeth in him should not perish, but have everlasting life."


@pytest.mark.skipif(not shutil.which("node"), reason="needs Node to run the page's own code")
def test_typed_verse_is_checked_kindly_but_honestly():
    js = (STATIC / "study.js").read_text("utf-8")
    code = js[js.index("  const ALSO = {"):js.index("  function typing(m)")]
    tries = [                                                    # the verse, what was typed, known?, words marked
        (JOHN, JOHN, True, []),
        (JOHN, "for god so loved the world that he gave his only begoten son that whosoever beleiveth in him should not perish but have everlasting life", True, []),
        (JOHN, JOHN.replace("believeth", "believes"), True, []),
        (JOHN, JOHN.replace(" not", ""), False, ["not"]),
        (JOHN, JOHN.replace("everlasting", "eternal"), False, ["everlasting"]),
        (JOHN, "For God so loved the world", False, None),
        (JOHN, JOHN.replace("only", "not only"), False, []),
        ("The LORD is my shepherd; I shall not want.", "the Lord is my shepherd I will not want", True, []),
        ("The LORD is my shepherd; I shall not want.", "the lord is my shepherd I shall want", False, ["not"]),
        ("And he said unto thee, Thou shalt not steal for ever.", "and he said to the, though shall not steal forever", True, []),
        ("He giveth, and he cannot sleep \u2014 Beth-el.", "he gives and he can not sleep bethel", True, []),
        ("Jesus wept.", "", False, ["Jesus", "wept."]),
    ]
    run = subprocess.run(["node", "-e", code + "\nconsole.log(JSON.stringify(JSON.parse(require('fs').readFileSync(0, 'utf8')).map(t => check(t[0], t[1]))))"],
                         input=json.dumps(tries), capture_output=True, text=True, timeout=30, check=True)
    for (_, typed, knew, marked), got in zip(tries, json.loads(run.stdout)):
        assert got["knew"] is knew, typed
        if marked is not None:
            assert [w["w"] for w in got["words"] if not w["ok"]] == marked, typed
