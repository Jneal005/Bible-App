from types import SimpleNamespace

import pytest
from fastapi.testclient import TestClient

from app import main
from app.chat import check_citations, crude_stem, keywords_from_question
from app.search import build_fts_query

client = TestClient(main.app)


@pytest.fixture(autouse=True)
def fresh_rate_limit():
    main._hits.clear()      # the per-minute limit is real; tests start with a clean slate


# ---- query sanitising: user input must never crash the search ----
@pytest.mark.parametrize("raw,expected", [
    ("God", '"God"'),
    ("faith works", '"faith" "works"'),
    ("faith OR works", '"faith" OR "works"'),
    ('"in the beginning"', '"in the beginning"'),
    ("lov*", '"lov"*'),
    ("God's", '"God"'),
    ("OR God AND", '"God"'),
    ('"unclosed quote', '"unclosed" "quote"'),  # a stray quote degrades gracefully
    ("!!! ???", ""),
])
def test_build_fts_query(raw, expected):
    assert build_fts_query(raw) == expected


@pytest.mark.parametrize("nasty", ["God's", '"', "(((", "NEAR(", "a AND", "*", "col:umn", "-x"])
def test_search_never_errors(nasty):
    assert client.get("/api/search", params={"q": nasty}).status_code == 200


# ---- search endpoint ----
def test_search_god():
    r = client.get("/api/search", params={"q": "God"}).json()
    assert r["total"] == 3892
    first = r["results"][0]
    assert first["reference"] == "Genesis 1:1"
    assert first["link"] == "/read/Genesis/1#verse-1"
    assert "⟦God⟧" in first["highlighted"]
    assert len(r["results"]) == 25


def test_search_paging_and_phrase():
    p2 = client.get("/api/search", params={"q": "God", "page": 2}).json()
    assert p2["results"][0]["reference"] != "Genesis 1:1"
    ph = client.get("/api/search", params={"q": '"in the beginning"'}).json()
    assert ph["results"][0]["reference"] == "Genesis 1:1"


def test_search_empty():
    assert client.get("/api/search", params={"q": ""}).json()["total"] == 0


# ---- reader ----
def test_chapter_and_navigation():
    r = client.get("/api/chapter/Genesis/1").json()
    assert len(r["verses"]) == 31 and r["prev"] is None and r["next"] == {"book": "Genesis", "chapter": 2}
    mal = client.get("/api/chapter/Malachi/4").json()
    assert mal["next"] == {"book": "Matthew", "chapter": 1}
    assert client.get("/api/chapter/1 John/3").status_code == 200
    assert client.get("/api/chapter/Nope/1").status_code == 404
    assert len(client.get("/api/books").json()) == 66


def test_pages_serve_html():
    assert client.get("/").status_code == 200
    assert client.get("/read/John/3").status_code == 200


# ---- chat ----
def test_helpers():
    assert crude_stem("forgiveness") == "forgiv"
    assert "forgiveness" in keywords_from_question("What does the Bible say about forgiveness?")
    assert "what" not in keywords_from_question("What does the Bible say about forgiveness?")


class FakeLLM:
    """Stands in for the AI provider so tests need no key or network."""
    def __init__(self, answer):
        self.answer, self.calls = answer, []

    def complete(self, system, messages, max_tokens=900):
        self.calls.append(messages)
        return '["forgive", "mercy"]' if "JSON array" in system else self.answer


def test_chat_without_key_falls_back_to_search():
    main.app.dependency_overrides[main.get_llm] = lambda: None
    r = client.post("/api/chat", json={"message": "What does the Bible say about forgiveness?"}).json()
    assert r["mode"] == "retrieval_only" and len(r["verses"]) > 0


def test_chat_with_ai_grounded_and_citation_checked():
    fake = FakeLLM("Forgiveness is taught [Matthew 6:14]. Also [Hezekiah 9:9] is made up.")
    main.app.dependency_overrides[main.get_llm] = lambda: fake
    r = client.post("/api/chat", json={"message": "Tell me about forgiveness"}).json()
    assert r["mode"] == "ai"
    sent = fake.calls[-1][-1]["content"]
    assert "Passages:" in sent and "Question: Tell me about forgiveness" in sent
    assert "Hezekiah 9:9" in r["unverified"]            # fabricated reference is flagged
    assert all(v["text"] for v in r["verses"])


def test_citation_check_ranges():
    verses = [{"book": "John", "chapter": 3, "verse": v} for v in (16, 17)]
    ok, bad = check_citations("see [John 3:16-17] and [John 3:18]", verses)
    assert ok == ["John 3:16-17"] and bad == ["John 3:18"]


def test_chat_validation():
    assert client.post("/api/chat", json={"message": ""}).status_code == 422
    assert client.post("/api/chat", json={"message": "x" * 501}).status_code == 422
    main.app.dependency_overrides.clear()


def test_ollama_provider(monkeypatch):
    import sys
    from types import ModuleType, SimpleNamespace
    seen = {}
    fake = ModuleType("ollama")
    def fake_chat(model, messages, options):
        seen.update(model=model, first=messages[0], opts=options)
        return SimpleNamespace(message=SimpleNamespace(content="hi"))
    fake.chat = fake_chat
    monkeypatch.setitem(sys.modules, "ollama", fake)
    monkeypatch.setenv("LLM_PROVIDER", "ollama")
    from app.llm import get_llm
    llm = get_llm()
    assert llm.complete("rules", [{"role": "user", "content": "q"}], 50) == "hi"
    assert seen["model"] == "llama3.1:8b" and seen["first"]["role"] == "system" and seen["opts"] == {"num_predict": 50}


def test_home_endpoints():
    d = client.get("/api/daily").json()
    assert d["text"] and d["link"].startswith("/read/")
    assert client.get("/api/daily", params={"offset": 1}).json()["reference"] != d["reference"]
    assert client.get("/api/topic/peace").json()["text"]
    assert client.get("/api/topic/nope").status_code == 404


def test_explain():
    main.app.dependency_overrides[main.get_llm] = lambda: None
    assert client.post("/api/explain", json={"reference": "John 3:16"}).json()["mode"] == "off"
    main.app.dependency_overrides[main.get_llm] = lambda: FakeLLM("It says God loved.")
    r = client.post("/api/explain", json={"reference": "John 3:16"}).json()
    assert r == {"mode": "ai", "text": "It says God loved."}
    assert client.post("/api/explain", json={"reference": "Nope 1:1"}).status_code == 404
    main.app.dependency_overrides.clear()


def test_devotional():
    d = client.get("/api/devotional", params={"reference": "John 3:16"}).json()
    assert [c["verse"] for c in d["context"]] == list(range(13, 20))
    assert len(d["questions"]) == 4 and d["reflection"] is None
    assert client.get("/api/devotional", params={"reference": "Nope 1:1"}).status_code == 404
    assert client.get("/devotional/John/3/16").status_code == 200


# ---- personalized devotional ----
ENTRIES = [{"ref": "John 3:16", "q": "What stands out?", "text": "I keep worrying about my family and my job. I need peace."}]


def test_personal_keywords_and_basic_mode():
    from app.personal import keywords_from
    assert "worrying" in keywords_from(ENTRIES) and "family" in keywords_from(ENTRIES)
    main.app.dependency_overrides[main.get_llm] = lambda: None
    r = client.post("/api/personal", json={"entries": ENTRIES}).json()
    from app.home import TOPICS
    assert r["mode"] == "basic" and r["verse"]["text"] and r["themes"] and r["reflection"] is None
    assert r["verse"]["reference"] in TOPICS["Peace"]          # worry/peace lead to the curated Peace verses
    again = client.post("/api/personal", json={"entries": ENTRIES, "exclude": [r["verse"]["reference"]]}).json()
    assert again["verse"]["reference"] != r["verse"]["reference"]
    main.app.dependency_overrides.clear()


class PickLLM:
    """Pretend AI that answers the personalization prompt with a chosen candidate (or a bad one)."""
    def __init__(self, mode="good"):
        self.mode = mode

    def complete(self, system, messages, max_tokens=900):
        import re
        ref = re.search(r"- \[([^\]]+? \d+:\d+)\]", messages[-1]["content"]).group(1)
        if self.mode == "garbage":
            return "I think you should read Psalms."
        if self.mode == "care":
            return '{"care": true}'
        ref = "Hezekiah 9:9" if self.mode == "invented" else ref
        return '{"themes":["family worries","needing peace"],"ref":"%s","why":"You wrote about peace.","reflection":"Rest here.","question":"What would peace look like today?","care":false}' % ref


def test_personal_ai_modes():
    for mode, expect in [("good", "ai"), ("invented", "basic"), ("garbage", "basic"), ("care", "care")]:
        main.app.dependency_overrides[main.get_llm] = lambda mode=mode: PickLLM(mode)
        r = client.post("/api/personal", json={"entries": ENTRIES}).json()
        assert r["mode"] == expect, mode
        if mode == "good":
            assert r["reflection"] == "Rest here." and r["themes"][0] == "family worries"
        if mode == "invented":
            assert r["reflection"] is None and r["verse"]["text"]     # fabricated pick is ignored
    main.app.dependency_overrides.clear()


def test_personal_care_keywords_never_reach_ai_and_validation():
    crisis = [{"ref": "John 3:16", "q": "q", "text": "Some days I just want to die."}]
    main.app.dependency_overrides[main.get_llm] = lambda: PickLLM("good")
    r = client.post("/api/personal", json={"entries": crisis}).json()
    assert r["mode"] == "care" and "988" in r["message"] and r["verse"]["reference"] == "Psalms 34:18"
    main.app.dependency_overrides.clear()
    assert client.post("/api/personal", json={"entries": [{**ENTRIES[0], "text": "x" * 801}]}).status_code == 422


def test_personal_random_when_nothing_to_go_on():
    from app.personal import is_random
    mash = [{"ref": "John 3:16", "q": "q", "text": "asdfgh jklqwr zxcvbn"}, {"ref": "Psalms 23:1", "q": "q", "text": "ok lol"}]
    assert is_random(mash) and not is_random(ENTRIES) and is_random([])
    assert not is_random([{"ref": "x", "q": "q", "text": "Strengths and weaknesses at work"}])
    main.app.dependency_overrides[main.get_llm] = lambda: PickLLM("good")
    none = client.post("/api/personal", json={"entries": []}).json()
    assert none["mode"] == "random" and none["verse"]["text"] and none["themes"] == [] and "no journal answers" in none["why"]
    gib = client.post("/api/personal", json={"entries": mash}).json()
    assert gib["mode"] == "random" and "didn't give anything" in gib["why"]        # decided before the AI is asked
    main._hits.clear()                                                          # this test makes more than 10 calls
    seen = {client.post("/api/personal", json={"entries": []}).json()["verse"]["reference"] for _ in range(8)}
    assert len(seen) > 1                                                        # genuinely random across the whole Bible
    ex = none["verse"]["reference"]
    main._hits.clear()
    assert client.post("/api/personal", json={"entries": [], "exclude": [ex]}).json()["verse"]["reference"] != ex
    main.app.dependency_overrides.clear()


def test_personal_ai_can_flag_random():
    class RandomLLM:
        def complete(self, system, messages, max_tokens=900):
            return '{"random": true}'
    main.app.dependency_overrides[main.get_llm] = lambda: RandomLLM()
    assert client.post("/api/personal", json={"entries": ENTRIES}).json()["mode"] == "random"
    main.app.dependency_overrides.clear()


# ---- provider details ----
class _FakeClient:
    """Records what would be sent to an OpenAI-compatible provider."""
    def __init__(self, fail_on_extra=False):
        self.calls, self.fail_on_extra = [], fail_on_extra
        self.chat = SimpleNamespace(completions=SimpleNamespace(create=self._create))

    def _create(self, **kw):
        self.calls.append(kw)
        if self.fail_on_extra and "extra_body" in kw:
            raise ValueError("unknown parameter")
        return SimpleNamespace(choices=[SimpleNamespace(message=SimpleNamespace(content="hi"))])


def _compat(model, client):
    from app.llm import OpenAICompatLLM
    llm = OpenAICompatLLM.__new__(OpenAICompatLLM)
    llm.client, llm.model = client, model
    return llm


def test_reasoning_models_get_headroom_and_low_effort():
    c = _FakeClient()
    assert _compat("openai/gpt-oss-120b", c).complete("s", [{"role": "user", "content": "q"}], 100) == "hi"
    assert c.calls[0]["extra_body"] == {"reasoning_effort": "low"} and c.calls[0]["max_tokens"] == 700
    c2 = _FakeClient(); _compat("some-other-model", c2).complete("s", [], 100)
    assert "extra_body" not in c2.calls[0] and c2.calls[0]["max_tokens"] == 100


def test_provider_rejecting_extra_setting_is_retried_plain():
    c = _FakeClient(fail_on_extra=True)
    assert _compat("openai/gpt-oss-20b", c).complete("s", [], 100) == "hi"
    assert len(c.calls) == 2 and "extra_body" not in c.calls[1]


def test_empty_ai_answer_falls_back_to_verses():
    class Silent:
        def complete(self, system, messages, max_tokens=900):
            return "" if "Passages" in messages[-1]["content"] else '["forgive"]'
    main.app.dependency_overrides[main.get_llm] = lambda: Silent()
    r = client.post("/api/chat", json={"message": "Tell me about forgiveness"}).json()
    assert r["mode"] == "retrieval_only" and r["verses"]
    main.app.dependency_overrides.clear()


def test_citations_in_any_format_and_eval_quote_check():
    verses = [{"book": "Matthew", "chapter": 6, "verse": 14}, {"book": "Mark", "chapter": 11, "verse": 25},
              {"book": "Psalms", "chapter": 23, "verse": 1}]
    ok, bad = check_citations("Forgive (Matthew 6:14) and **Mark 11:25**, see Psalm 23:1 and 1 John 4:19.", verses)
    assert ok == ["Matthew 6:14", "Mark 11:25", "Psalms 23:1"] and bad == ["1 John 4:19"]
    import eval_chat
    pool = eval_chat.norm("Bless them that curse you, and pray for them which despitefully use you.")
    assert eval_chat.unsupported_quotes("He said \u201cBless them that curse you \u2026 pray for them which despitefully use you\u201d", pool) == []
    assert eval_chat.unsupported_quotes("He said \u201cLove your neighbor as a coffee machine\u201d", pool)


def test_gather_finds_the_right_passages():
    from app import chat, search
    con = search.connect()
    sermon = [v["reference"] for v in chat.gather(con, "What is the Sermon on the Mount about?", chat.keywords_from_question("What is the Sermon on the Mount about?"))]
    assert "Matthew 5:3" in sermon and "Matthew 6:9" in sermon and all(r.startswith("Matthew") for r in sermon[:10])
    q = "What does it teach about anxiety?"
    assert "Philippians 4:6" in [v["reference"] for v in chat.gather(con, q, chat.keywords_from_question(q))]
    q = "Tell me about David and Goliath"
    assert any(v["reference"] == "1 Samuel 17:45" for v in chat.gather(con, q, chat.keywords_from_question(q)))
    assert [v["reference"] for v in chat.gather(con, "what does john 3:16 mean?", [])][:1] == ["John 3:16"]
    psalm = [v["reference"] for v in chat.gather(con, "Explain Psalm 23", [])]
    assert psalm[:2] == ["Psalms 23:1", "Psalms 23:2"]
    allv = chat.gather(con, "sermon on the mount and anxiety and psalm 23", ["anxiety"])
    assert len(allv) <= 14 and len({v["reference"] for v in allv}) == len(allv)


def test_eval_ignores_a_vs_an():
    import eval_chat
    assert eval_chat.unsupported_quotes("\u201cand he spied an Egyptian smiting a Hebrew, one of his brethren\u201d",
                                        eval_chat.norm("and he spied an Egyptian smiting an Hebrew, one of his brethren")) == []


def test_curated_verses_are_not_diluted_and_skip_the_extra_ai_call():
    from app import chat, search
    con = search.connect()
    q = "What is the Sermon on the Mount about?"
    refs = [v["reference"] for v in chat.gather(con, q, chat.keywords_from_question(q))]
    assert len(refs) <= 14 and sum(not r.startswith("Matthew") for r in refs) <= 2 and "Matthew 6:9" in refs
    q = "What does it teach about anxiety?"
    assert [v["reference"] for v in chat.gather(con, q, chat.keywords_from_question(q))][:2] == ["Philippians 4:6", "1 Peter 5:7"]

    class Spy:
        calls = 0
        def complete(self, system, messages, max_tokens=900):
            Spy.calls += 1
            return '["moses"]' if "JSON array" in system else "Answer [Exodus 2:11]."
    chat.answer_question(con, Spy(), "What is the Sermon on the Mount about?", [])
    assert Spy.calls == 1                       # curated verses found: no keyword-expansion call
    Spy.calls = 0
    chat.answer_question(con, Spy(), "Tell me about sheep", [])
    assert Spy.calls == 2                       # nothing curated: expansion call + answer call


def test_quote_tokens_are_filled_by_the_app_not_the_ai():
    from app.chat import resolve_quote_tokens
    verses = [{"book": "Matthew", "chapter": 5, "verse": v, "text": f"text {v}", "link": "/x"} for v in (3, 4)]
    ans, quotes, bad = resolve_quote_tokens("Blessed. [[Matthew 5:3-4]]\nMade up: [[Hezekiah 9:9]] and [[John 3:16]]", verses)
    assert list(quotes) == ["Matthew 5:3-4"] and [v["text"] for v in quotes["Matthew 5:3-4"]] == ["text 3", "text 4"]
    assert bad == ["Hezekiah 9:9", "John 3:16"] and "[[Hezekiah" not in ans and "[[Matthew 5:3-4]]" in ans


def test_chat_returns_exact_text_for_tokens():
    main.app.dependency_overrides[main.get_llm] = lambda: FakeLLM("Be kind.\n[[Ephesians 4:32]]\n[[Hezekiah 9:9]]")
    r = client.post("/api/chat", json={"message": "Tell me about forgiveness"}).json()
    assert "tenderhearted" in r["quotes"]["Ephesians 4:32"][0]["text"]
    assert "Hezekiah 9:9" in r["unverified"] and "Hezekiah" not in r["answer"] and "Ephesians 4:32" in r["cited"]
    main.app.dependency_overrides.clear()


def test_daily_ai_cap(monkeypatch):
    monkeypatch.setenv("AI_DAILY_LIMIT", "2")
    monkeypatch.setattr(main.llm, "get_llm", lambda: object())
    main._ai_used.update(day=None, n=0)
    assert [main.get_llm() is not None for _ in range(4)] == [True, True, False, False]
    main._ai_used.update(day=None, n=0)


def test_every_curated_reference_exists():
    from app import home, search
    con = search.connect()
    refs = list(home.DAILY) + [r for d in (home.TOPICS, home.NAMED, home.PEOPLE, home.CONCEPTS) for v in d.values() for r in v]
    missing = [r for r in refs if not home.lookup_range(con, r)]
    assert missing == []


def test_people_and_concepts_lead_to_the_right_verses():
    from app import chat, search
    con = search.connect()
    def refs(q):
        return [v["reference"] for v in chat.gather(con, q, chat.keywords_from_question(q))]
    assert refs("Who was Moses?")[:2] == ["Exodus 2:10", "Exodus 3:10"]
    assert "Hebrews 11:1" in refs("What is faith?")
    assert "1 Corinthians 13:4" in refs("What does the Bible say about love?")
    assert "Matthew 6:24" in refs("What does the Bible say about money and riches?")
    assert "John 11:25" in refs("What does scripture say about the dead being raised?")
    assert "Matthew 5:44" in refs("How should I treat my enemies?")
    assert "John 1:1" not in refs("What did Jesus say about money?")      # naming Jesus alone must not flood the answer
    # the person's own words outrank AI-suggested extras when nothing is curated
    base = [v["reference"] for v in chat.gather(con, "tell me about sheep", ["sheep"], extra=["mercy"])]
    assert len(base) <= 10 and any("sheep" in v["text"].lower() for v in chat.gather(con, "tell me about sheep", ["sheep"], extra=["mercy"])[:8])


def test_tidy_answer_dashes_and_doubles():
    from app import chat
    assert chat.tidy_answer("See [[Hebrews 11:24‑25]] .") == "See [[Hebrews 11:24-25]]."
    assert chat.tidy_answer("faith (John 3:16) [John 3:16] saves") == "faith [John 3:16] saves"


def test_unicode_dash_token_resolves():
    from app import chat
    v = [{"book": "Hebrews", "chapter": 11, "verse": n, "reference": f"Hebrews 11:{n}", "text": "x"} for n in (24, 25)]
    out, quotes, bad = chat.resolve_quote_tokens(chat.tidy_answer("[[Hebrews 11:24‑25]]"), v)
    assert not bad and quotes


def test_trivia_categories_endpoint():
    r = client.get("/api/trivia/categories")
    assert r.status_code == 200
    keys = {c["key"] for c in r.json()}
    assert "random" in keys and "love" in keys


def test_trivia_questions_endpoint():
    r = client.get("/api/trivia", params={"category": "creation", "n": 3})
    assert r.status_code == 200
    qs = r.json()
    assert len(qs) == 3
    for q in qs:
        assert 0 <= q["answer"] < len(q["choices"])
        assert q["reference"]


def test_trivia_random_mixes_categories():
    from app import trivia
    qs = trivia.get_questions("random", 20)
    assert len(qs) == 20
