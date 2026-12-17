import os
import time
from datetime import date
from collections import defaultdict, deque
from pathlib import Path

from fastapi import Depends, FastAPI, HTTPException, Query, Request
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

from typing import Annotated

from . import chat, home, llm, personal, search, trivia

ROOT = Path(__file__).parent.parent

app = FastAPI(title="Scripture Search & Study (KJV)")
app.mount("/static", StaticFiles(directory=ROOT / "static"), name="static")


def get_con():
    con = search.connect()
    try:
        yield con
    finally:
        con.close()


_ai_used = {"day": None, "n": 0}


def ai_allowed() -> bool:
    """A daily ceiling on AI requests (AI_DAILY_LIMIT, default 300) so a busy day can't use up a free allowance.
    Past the ceiling the app keeps working and simply falls back to showing verses."""
    today = date.today().isoformat()
    if _ai_used["day"] != today:
        _ai_used.update(day=today, n=0)
    if _ai_used["n"] >= int(os.environ.get("AI_DAILY_LIMIT", "300")):
        return False
    _ai_used["n"] += 1
    return True


def get_llm():
    """The configured AI provider, or None (the app then falls back to plain verse search)."""
    provider = llm.get_llm()
    return provider if provider is not None and ai_allowed() else None


_hits: dict[str, deque] = defaultdict(deque)


def rate_limit(request: Request, limit: int = 10, window: int = 60):
    """Tiny per-IP limiter so a public chat can't run up your API bill."""
    ip = request.client.host if request.client else "unknown"
    q, now = _hits[ip], time.time()
    while q and now - q[0] > window:
        q.popleft()
    if len(q) >= limit:
        raise HTTPException(429, "Too many questions. Please wait a minute.")
    q.append(now)


@app.get("/api/search")
def api_search(
    q: str = Query("", max_length=200),
    page: int = Query(1, ge=1),
    per_page: int = Query(25, ge=1, le=100),
    sort: str = Query("bible", pattern="^(bible|relevance)$"),
    con=Depends(get_con),
):
    return search.search_verses(con, q, page, per_page, sort)


@app.get("/api/books")
def api_books(con=Depends(get_con)):
    return search.list_books(con)


@app.get("/api/chapter/{book}/{chapter}")
def api_chapter(book: str, chapter: int, con=Depends(get_con)):
    data = search.get_chapter(con, book, chapter)
    if not data:
        raise HTTPException(404, "Chapter not found")
    return data


class Turn(BaseModel):
    role: str = Field(pattern="^(user|assistant)$")
    content: str = Field(max_length=4000)


class ChatRequest(BaseModel):
    message: str = Field(min_length=1, max_length=500)
    history: list[Turn] = []


@app.post("/api/chat")
def api_chat(req: ChatRequest, request: Request, con=Depends(get_con), ai=Depends(get_llm)):
    rate_limit(request)
    return chat.answer_question(con, ai, req.message, [t.model_dump() for t in req.history])


@app.get("/api/daily")
def api_daily(offset: int = Query(0, ge=-3650, le=3650), con=Depends(get_con)):
    return home.daily(con, offset)


@app.get("/api/topic/{name}")
def api_topic(name: str, con=Depends(get_con)):
    verse = home.topic_verse(con, name)
    if not verse:
        raise HTTPException(404, "Unknown topic")
    return verse


@app.get("/api/trivia/categories")
def api_trivia_categories():
    return trivia.all_categories()


@app.get("/api/trivia")
def api_trivia(category: str = "random", n: int = Query(8, ge=1, le=20)):
    return trivia.get_questions(category, n)


class ExplainRequest(BaseModel):
    reference: str = Field(max_length=40)


@app.post("/api/explain")
def api_explain(req: ExplainRequest, request: Request, con=Depends(get_con), ai=Depends(get_llm)):
    rate_limit(request)
    verse = home.lookup(con, req.reference)
    if not verse:
        raise HTTPException(404, "Verse not found")
    if ai is None:
        return {"mode": "off", "text": "AI explanations are switched off on this server."}
    try:
        text = ai.complete(home.EXPLAIN_PROMPT, [{"role": "user", "content": f"[{verse['reference']}] {verse['text']}"}], max_tokens=300)
    except Exception as e:
        llm.log_failure(e)
        return {"mode": "off", "text": "The AI service is unavailable right now."}
    return {"mode": "ai", "text": text.strip()}


@app.get("/api/devotional")
def api_devotional(reference: str = Query(..., max_length=40), con=Depends(get_con)):
    data = home.devotional(con, reference)
    if not data:
        raise HTTPException(404, "Verse not found")
    return data


class JournalEntry(BaseModel):
    ref: str = Field(max_length=40)
    q: str = Field(max_length=200)
    text: str = Field(max_length=800)


class PersonalRequest(BaseModel):
    entries: list[JournalEntry] = Field(default=[], max_length=12)
    themes: list[Annotated[str, Field(max_length=40)]] = Field(default=[], max_length=6)
    exclude: list[Annotated[str, Field(max_length=40)]] = Field(default=[], max_length=14)


@app.post("/api/personal")
def api_personal(req: PersonalRequest, request: Request, con=Depends(get_con), ai=Depends(get_llm)):
    """Journal text is used for this one request only: it is never written to disk or logged."""
    rate_limit(request)
    return personal.personalize(con, ai, [e.model_dump() for e in req.entries], req.themes, req.exclude)


@app.get("/")
@app.get("/devotional/{path:path}")
@app.get("/read/{path:path}")
def index(path: str = ""):
    return FileResponse(ROOT / "static" / "index.html")
