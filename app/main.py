import hashlib
import html as html_words
import os
import time
from datetime import date
from collections import defaultdict, deque
from pathlib import Path
from urllib.parse import urlsplit

from fastapi import BackgroundTasks, Depends, FastAPI, HTTPException, Query, Request, WebSocket, WebSocketDisconnect
from fastapi.concurrency import run_in_threadpool
from fastapi.responses import FileResponse, HTMLResponse, JSONResponse, RedirectResponse, Response
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

from typing import Annotated, Literal

from . import accounts, chat, community, dictionary, feedback, friends, home, inspire, learn, listen, llm, messages, moments, personal, pictures, plans, prayer, push, related, search, stories, translations, trivia, usage, words

ROOT = Path(__file__).parent.parent

app = FastAPI(title="Scripture Search & Study (KJV)")


class Static(StaticFiles):
    """Code is checked with the server before each use, so a new page never runs with yesterday's scripts.
    Without this header browsers guess how long a copy stays good. Unchanged files still cost only a tiny "not modified"."""
    def file_response(self, full_path, *args, **kwargs):
        response = super().file_response(full_path, *args, **kwargs)
        if str(full_path).endswith((".js", ".mjs", ".css", ".json")):
            response.headers["Cache-Control"] = "no-cache"
        elif str(full_path).endswith(".mp4"):
            response.headers["Cache-Control"] = "public, max-age=2592000"      # a changed clip needs a new name
        return response


app.mount("/static", Static(directory=ROOT / "static"), name="static")


def site_version() -> str:
    """A fingerprint of the code visitors' browsers run. It changes only when that code does."""
    files = sorted(p for p in (ROOT / "static").rglob("*") if p.suffix in (".html", ".js", ".mjs", ".css"))
    return hashlib.sha256(b"".join(p.relative_to(ROOT).as_posix().encode() + p.read_bytes() for p in files)).hexdigest()[:12]


VERSION = site_version()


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


def rate_limit(request: Request, limit: int = 10, window: int = 60, bucket: str = "",
               message: str = "Too many questions. Please wait a minute."):
    """Tiny per-IP limiter so a public chat can't run up your API bill.
    A bucket name gives one kind of action (for example posting) its own separate count."""
    ip = request.client.host if request.client else "unknown"
    count_hit(f"{bucket}|{ip}" if bucket else ip, limit, window, message)


def count_hit(key: str, limit: int, window: int, message: str):
    q, now = _hits[key], time.time()
    while q and now - q[0] > window:
        q.popleft()
    if len(q) >= limit:
        raise HTTPException(429, message)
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


@app.get("/api/translations")
def api_translations():
    """The extra translations that are switched on, with the notices their publishers require."""
    translations.forget_removed()
    return translations.available()


@app.get("/api/translation/{version}/{book}/{chapter}")
def api_translation(version: str, book: str, chapter: int, request: Request, part: int = Query(1, ge=1, le=9), con=Depends(get_con)):
    slow = "That translation is busy right now."
    if translations.INFO.get(version, {}).get("env"):        # the others are our own copies, so they cost nobody anything
        rate_limit(request, limit=40, window=60, bucket="translation", message=slow)
    if version == "ESV":                                    # Crossway's limits for the whole site, kept just under
        for limit, window in ((55, 60), (950, 3600), (4900, 86400)):
            count_hit(f"esv|{window}", limit, window, slow)
    try:
        data = translations.chapter(con, version, book, chapter, part)
    except translations.Unavailable:
        raise HTTPException(503, "That translation can't be reached right now.")
    if not data:
        raise HTTPException(404, "Chapter not found")
    return JSONResponse(data, headers={"Cache-Control": "no-store"})      # browsers must not build up a copy


class Turn(BaseModel):
    role: str = Field(pattern="^(user|assistant)$")
    content: str = Field(max_length=4000)


class ChatRequest(BaseModel):
    message: str = Field(min_length=1, max_length=500)
    history: list[Turn] = []
    version: Literal["KJV", "BSB", "BBE", "WEB"] = "KJV"      # only Bibles in the public domain may go to the AI


@app.post("/api/chat")
def api_chat(req: ChatRequest, request: Request, con=Depends(get_con), ai=Depends(get_llm)):
    rate_limit(request)
    return chat.answer_question(con, ai, req.message, [t.model_dump() for t in req.history], req.version)


@app.get("/api/stories")
def api_stories(con=Depends(get_con)):
    return {"shelves": stories.SHELVES, "stories": stories.stories(con)}


class RelatedRequest(BaseModel):
    query: str = Field(min_length=2, max_length=200)


@app.post("/api/related")
def api_related(req: RelatedRequest, request: Request, con=Depends(get_con), ai=Depends(get_llm)):
    rate_limit(request)
    return related.related(con, ai, req.query)


@app.get("/api/compare")
def api_compare(reference: str = Query(..., max_length=40), q: str = Query("", max_length=200), con=Depends(get_con)):
    data = related.compare(con, reference, q)
    if not data:
        raise HTTPException(404, "Verse not found")
    return data


@app.get("/api/daily")
def api_daily(offset: int = Query(0, ge=-3650, le=3650), con=Depends(get_con)):
    return home.daily(con, offset)


@app.get("/api/prayer")
def api_prayer(con=Depends(get_con)):
    return prayer.today(con, get_llm)


class MomentRequest(BaseModel):
    text: str = Field(min_length=1, max_length=120)


@app.get("/api/moments")
def api_moments():
    return list(moments.MOMENTS)


@app.post("/api/moments")
def api_moment(req: MomentRequest, request: Request, con=Depends(get_con)):
    rate_limit(request, limit=30, bucket="moment", message="That was a lot at once. Please wait a minute.")
    return moments.read_this(con, req.text, get_llm)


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


@app.get("/api/saying/{key}")
def api_saying(key: str, con=Depends(get_con)):
    found = inspire.saying(con, key)
    if not found:
        raise HTTPException(404, "That saying isn't here any more.")
    return found


@app.get("/api/question")
def api_question(day: date, con=Depends(get_con)):
    return learn.question(con, day)


@app.get("/api/plans")
def api_plans(con=Depends(get_con)):
    return plans.plans(con)


@app.get("/api/words")
def api_words(reference: str = Query(..., max_length=40), con=Depends(get_con)):
    data = words.verse(con, reference)
    if not data:
        raise HTTPException(404, "Verse not found")
    return data


@app.get("/api/word/{code}")
def api_word(code: str, page: int = Query(1, ge=1, le=1000), con=Depends(get_con)):
    data = words.places(con, code, page)
    if not data:
        raise HTTPException(404, "Word not found")
    return data


@app.get("/api/dictionary")
def api_dictionary(q: str = Query("", max_length=40), kind: str = Query("all", pattern="^(all|names|old)$"), page: int = Query(1, ge=1, le=200), con=Depends(get_con)):
    return dictionary.browse(con, q, kind, page)


@app.get("/api/dictionary/word")
def api_dictionary_word(word: str = Query(..., min_length=1, max_length=60), at: str = Query("", max_length=40), start: bool = False, con=Depends(get_con)):
    data = dictionary.look_up(con, word, at, start)
    if not data:
        raise HTTPException(404, "There is no definition for this word yet.")
    return data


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


# ---- community: shared testimonies and prayer requests ----
KIND = "^(testimony|prayer)$"


class PostRequest(BaseModel):
    kind: str = Field(pattern=KIND)
    name: str = Field(default="", max_length=community.NAME_MAX)
    body: str = Field(min_length=1, max_length=community.BODY_MAX)


@app.get("/api/community")
def api_community(kind: str = Query("testimony", pattern=KIND), page: int = Query(1, ge=1, le=500)):
    return community.list_posts(kind, page)


@app.post("/api/community")
def api_community_post(req: PostRequest, request: Request, ai=Depends(get_llm)):
    rate_limit(request, limit=5, window=600, bucket="post", message="You've shared a few posts just now. Please try again in a few minutes.")
    return community.submit(ai, req.kind, req.name, req.body)


@app.post("/api/community/{post_id}/pray")
def api_community_pray(post_id: int, request: Request):
    rate_limit(request, limit=30, window=60, bucket="pray", message="Please slow down a little.")
    prayed = community.add_prayer(post_id)
    if prayed is None:
        raise HTTPException(404, "Prayer request not found")
    return {"prayed": prayed}


def admin(request: Request):
    """The admin key travels in a header (never in the address bar) and wrong guesses are rate-limited."""
    ok = community.admin_ok(request.headers.get("X-Admin-Key"))
    if ok is None:
        raise HTTPException(503, "The admin page is off. Set ADMIN_KEY (12+ characters) on the server to turn it on.")
    if not ok:
        rate_limit(request, limit=5, window=300, bucket="admin", message="Too many wrong keys. Please wait a few minutes.")
        raise HTTPException(401, "Wrong admin key")


@app.get("/api/community/admin/pending", dependencies=[Depends(admin)])
def api_admin_pending():
    return community.pending_posts()


@app.post("/api/community/admin/{post_id}/approve", dependencies=[Depends(admin)])
def api_admin_approve(post_id: int):
    if not community.approve(post_id):
        raise HTTPException(404, "No waiting post with that id")
    return {"ok": True}


@app.delete("/api/community/admin/{post_id}", dependencies=[Depends(admin)])
def api_admin_delete(post_id: int):
    if not community.delete(post_id):
        raise HTTPException(404, "Post not found")
    return {"ok": True}


# ---- reviews and ideas: anyone can send one, only the owner can read them ----
class FeedbackRequest(BaseModel):
    stars: int = Field(default=0, ge=0, le=5)
    review: str = Field(default="", max_length=feedback.TEXT_MAX)
    idea: str = Field(default="", max_length=feedback.TEXT_MAX)
    name: str = Field(default="", max_length=feedback.NAME_MAX)


@app.post("/api/feedback")
def api_feedback(req: FeedbackRequest, request: Request):
    rate_limit(request, limit=5, window=600, bucket="feedback", message="You've sent a few just now. Please try again in a few minutes.")
    done = feedback.submit(req.stars, req.review, req.idea, req.name)
    if not done:
        raise HTTPException(422, "Choose some stars or write something first.")
    return done


@app.get("/api/feedback", dependencies=[Depends(admin)])
def api_feedback_list(before: int = Query(0, ge=0)):
    return JSONResponse(feedback.report(before), headers={"Cache-Control": "no-store"})


@app.delete("/api/feedback/{item}", dependencies=[Depends(admin)])
def api_feedback_delete(item: int):
    if not feedback.delete(item):
        raise HTTPException(404, "Not found")
    return {"ok": True}


# ---- accounts: sign in, and keep the journal and highlights on every device ----
COOKIE, GOOGLE_COOKIE = "session", "google_ticket"


@app.exception_handler(accounts.SignInError)
def sign_in_error(request: Request, e: accounts.SignInError):
    return JSONResponse({"detail": e.message}, status_code=e.status)


def site(request: Request) -> str:
    """This site's own address. Render supplies RENDER_EXTERNAL_URL; set SITE_URL if you add your own domain."""
    return (os.environ.get("SITE_URL") or os.environ.get("RENDER_EXTERNAL_URL") or str(request.base_url)).rstrip("/")


def accounts_on():
    if not accounts.enabled():
        raise HTTPException(503, "Accounts are not switched on for this site.")


def signed_in(request: Request) -> dict:
    user = accounts.session_user(request.cookies.get(COOKIE))
    if not user:
        raise HTTPException(401, "Please sign in again.")
    return user


def start_session(response, request: Request, user: dict) -> None:
    # httponly: page scripts can't read it. samesite=lax: other websites can't act as you.
    response.set_cookie(COOKIE, accounts.open_session(user), max_age=accounts.SESSION_DAYS * 86400, path="/",
                        httponly=True, samesite="lax", secure=site(request).startswith("https://"))


Email = Annotated[str, Field(max_length=254, pattern=r"^[^@\s]+@[^@\s]+\.[^@\s]+$")]


class CodeRequest(BaseModel):
    email: Email


class VerifyRequest(BaseModel):
    email: Email
    code: str = Field(pattern=r"^\d{4,10}$")


@app.get("/api/account")
def api_account(request: Request):
    user = accounts.session_user(request.cookies.get(COOKIE))
    if user:
        user["picture"] = pictures.of(user["id"])
    return JSONResponse({"enabled": accounts.enabled(), "user": user}, headers={"Cache-Control": "no-store"})


@app.post("/api/account/code", dependencies=[Depends(accounts_on)])
def api_account_code(req: CodeRequest, request: Request):
    slow = "You've asked for a few codes just now. Please wait a few minutes."
    email = req.email.lower()
    rate_limit(request, limit=8, window=600, bucket="code", message=slow)
    count_hit(f"code-to|{email}", 4, 600, slow)            # nobody can flood someone else's inbox
    accounts.send_code(email, site(request))
    return {"ok": True}


@app.post("/api/account/verify", dependencies=[Depends(accounts_on)])
def api_account_verify(req: VerifyRequest, request: Request):
    slow = "Too many tries. Please wait a few minutes."
    email = req.email.lower()
    rate_limit(request, limit=20, window=600, bucket="verify", message=slow)
    count_hit(f"verify-of|{email}", 10, 600, slow)
    user = accounts.check_code(email, req.code, site(request))
    response = JSONResponse({"user": {**user, "picture": pictures.of(user["id"])}})
    start_session(response, request, user)
    return response


@app.get("/api/account/google", dependencies=[Depends(accounts_on)])
def api_account_google(request: Request):
    try:
        rate_limit(request, limit=10, window=600, bucket="google")
        url, ticket = accounts.google_start(site(request), site(request) + "/api/account/google/done")
    except (accounts.SignInError, HTTPException):
        return RedirectResponse("/?tab=account&signin=unavailable", 303)
    response = RedirectResponse(url, 303)
    response.set_cookie(GOOGLE_COOKIE, ticket, max_age=600, path="/api/account/google", httponly=True, samesite="lax",
                        secure=site(request).startswith("https://"))
    return response


@app.get("/api/account/google/done", dependencies=[Depends(accounts_on)])
def api_account_google_done(request: Request):
    try:
        user = accounts.google_finish(request.query_params.get(accounts.VERIFIER, ""),
                                      request.cookies.get(GOOGLE_COOKIE, ""), site(request))
        response = RedirectResponse("/?tab=account", 303)
        start_session(response, request, user)
    except accounts.SignInError:
        response = RedirectResponse("/?tab=account&signin=failed", 303)
    response.delete_cookie(GOOGLE_COOKIE, path="/api/account/google")
    return response


class Change(BaseModel):
    kind: str = Field(pattern=f"^({'|'.join(accounts.KINDS)})$")
    key: str = Field(min_length=1, max_length=accounts.KEY_MAX, pattern=r"^[^\x00]+$")
    value: dict | None = None                               # nothing: it was deleted
    first: bool = False


class SyncRequest(BaseModel):
    cursor: int = Field(default=0, ge=0)
    changes: list[Change] = Field(default=[], max_length=accounts.CHANGES_MAX)


@app.post("/api/account/sync")
def api_account_sync(req: SyncRequest, request: Request, bg: BackgroundTasks, user=Depends(signed_in)):
    count_hit(f"sync|{user['id']}", 120, 60, "Saving a little too often. It will catch up in a minute.")
    changes = [c.model_dump() for c in req.changes]
    if not all(accounts.valid(c["kind"], c["value"]) for c in changes):
        raise HTTPException(422, "Something in this list isn't in the right shape.")
    done = accounts.sync(user["id"], req.cursor, changes)
    friends.learned(user["id"], changes, teller(bg, request))
    return {"user_id": user["id"], **done}


@app.post("/api/account/signout")
def api_account_signout(request: Request):
    accounts.close_session(request.cookies.get(COOKIE))
    response = JSONResponse({"ok": True})
    response.delete_cookie(COOKIE, path="/")
    return response


@app.delete("/api/account")
def api_account_delete(user=Depends(signed_in)):
    accounts.delete_account(user["id"])
    response = JSONResponse({"ok": True})
    response.delete_cookie(COOKIE, path="/")
    return response


# ---- profile pictures: see pictures.py for who may see one ----
class PictureRequest(BaseModel):
    picture: str = Field(min_length=1, max_length=pictures.SEND_MAX)


def picture_file(data: bytes):
    # the address changes with each new picture, so this browser may keep its copy; nothing in between may
    return Response(data, media_type="image/jpeg", headers={"Cache-Control": "private, max-age=604800", "Vary": "Cookie", "X-Content-Type-Options": "nosniff"})


@app.get("/api/account/picture")
def api_picture(user=Depends(signed_in)):
    return picture_file(pictures.mine(user["id"]))


@app.post("/api/account/picture")
def api_picture_save(req: PictureRequest, user=Depends(signed_in)):
    count_hit(f"picture|{user['id']}", 10, 600, "You've changed your picture a lot just now. Please wait a few minutes.")
    return {"picture": pictures.save(user["id"], req.picture)}


@app.delete("/api/account/picture")
def api_picture_remove(user=Depends(signed_in)):
    pictures.remove(user["id"])
    return {"ok": True}


# ---- friends: see friends.py for who may see what, and listen.py for listening together ----
@app.exception_handler(friends.FriendError)
def friend_error(request: Request, e: friends.FriendError):
    return JSONResponse({"detail": e.message}, status_code=e.status)


def teller(bg: BackgroundTasks, request: Request):
    """Notifications go out after the answer does, so nobody waits for them."""
    def tell(people: list[str], title: str, body: str, url: str, tag: str) -> None:
        bg.add_task(push.tell, site(request), people, {"title": title, "body": body, "url": url, "tag": tag, "kind": "friends"})
    return tell


def friend_limit(user=Depends(signed_in)) -> dict:
    count_hit(f"friends|{user['id']}", 40, 300, "That was a lot at once. Please wait a few minutes.")
    return user


Pid = Annotated[str, Field(pattern=r"^[0-9a-f]{16}$")]
Pids = Annotated[list[Pid], Field(max_length=friends.SEND_MAX)]
Id = Annotated[int, Field(ge=1, lt=2 ** 53)]
Token = Annotated[str, Field(max_length=40)]


class FriendMe(BaseModel):
    name: str = Field(min_length=1, max_length=friends.NAME_MAX)
    sharing: bool = False


class FriendAdd(BaseModel):
    code: str = Field(default="", max_length=20)
    invite: Token = ""


class FriendSend(BaseModel):
    kind: Literal["verse", "prayer", "cheer"]
    to: Pids = []
    group: int = Field(default=0, ge=0, lt=2 ** 53)
    reference: str = Field(default="", max_length=2000)
    note: str = Field(default="", max_length=friends.PRAYER_MAX)


class FriendStart(BaseModel):
    kind: Literal["trivia", "plan", "memory", "group"]
    to: Pids = []
    group: int = Field(default=0, ge=0, lt=2 ** 53)
    what: str = Field(min_length=1, max_length=60)


class FriendsTo(BaseModel):
    to: Pids


class FriendPlay(BaseModel):
    picks: list[Annotated[int, Field(ge=-1, le=9)]] = Field(max_length=20)


class ListenStart(BaseModel):
    to: Pids = []
    group: int = Field(default=0, ge=0, lt=2 ** 53)
    book: str = Field(max_length=40)
    chapter: int = Field(ge=1, le=150)


def private(data) -> JSONResponse:
    return JSONResponse(data, headers={"Cache-Control": "no-store"})


@app.get("/api/friends")
def api_friends(user=Depends(signed_in), con=Depends(get_con)):
    return private(friends.page(con, user["id"]))


@app.get("/api/friends/news")
def api_friends_news(user=Depends(signed_in)):
    return private({"n": friends.news(user["id"])})


@app.post("/api/friends/me")
def api_friends_me(req: FriendMe, user=Depends(friend_limit)):
    friends.save_me(user["id"], req.name, req.sharing)
    return {"ok": True}


@app.post("/api/friends/code")
def api_friends_code(user=Depends(friend_limit)):
    friends.new_code(user["id"])
    return {"ok": True}


@app.post("/api/friends/invite")
def api_friends_invite(user=Depends(friend_limit)):
    return private({"invite": friends.invite(user["id"])})


@app.get("/api/friends/invite/{token}")
def api_friends_invited(token: str, request: Request):
    """Whose invite link this is, so someone who isn't signed in yet can see who asked them"""
    rate_limit(request, limit=20, bucket="invite", message="Please wait a minute and try again.")
    return private({"name": friends.who_invited(token)})


@app.post("/api/friends/add")
def api_friends_add(req: FriendAdd, request: Request, bg: BackgroundTasks, user=Depends(signed_in)):
    count_hit(f"friend-add|{user['id']}", 15, 3600, "That was a lot of tries. Please wait an hour.")      # codes can't be guessed
    return friends.add(user["id"], req.code, req.invite, teller(bg, request))


@app.post("/api/friends/people/{pid}/{act}")
def api_friends_answer(pid: Pid, act: Literal["accept", "decline", "cancel", "remove", "block", "unblock"], request: Request, bg: BackgroundTasks, user=Depends(friend_limit)):
    friends.answer(user["id"], pid, act, teller(bg, request))
    return {"ok": True}


@app.post("/api/friends/send")
def api_friends_send(req: FriendSend, request: Request, bg: BackgroundTasks, user=Depends(friend_limit), con=Depends(get_con)):
    return friends.send(con, user["id"], req.kind, req.to, req.group, req.reference, req.note, teller(bg, request))


@app.post("/api/friends/posts/{post}/react")
def api_friends_react(post: Id, request: Request, bg: BackgroundTasks, user=Depends(friend_limit)):
    friends.react(user["id"], post, teller(bg, request))
    return {"ok": True}


@app.delete("/api/friends/posts/{post}")
def api_friends_post_delete(post: Id, user=Depends(friend_limit)):
    friends.delete_post(user["id"], post)
    return {"ok": True}


class ChatSay(BaseModel):
    text: str = Field(min_length=1, max_length=messages.TEXT_MAX)


@app.get("/api/friends/chat/{pid}")
def api_friends_chat(pid: Pid, n: int = Query(messages.PAGE, ge=1, le=messages.PAGE_MAX), user=Depends(signed_in), con=Depends(get_con)):
    return private(messages.page(con, user["id"], pid, n))


@app.post("/api/friends/chat/{pid}")
def api_friends_chat_say(pid: Pid, req: ChatSay, request: Request, bg: BackgroundTasks, user=Depends(signed_in)):
    count_hit(f"chat|{user['id']}", 60, 300, "That was a lot at once. Please wait a few minutes.")
    return messages.say(user["id"], pid, req.text, teller(bg, request))


@app.post("/api/friends/posts/{post}/report")
def api_friends_report(post: Id, request: Request, bg: BackgroundTasks, user=Depends(friend_limit)):
    if messages.report(user["id"], post):
        bg.add_task(push.tell_owner, site(request))
    return {"ok": True}


@app.get("/api/friends/people/{pid}/picture")
def api_friends_picture(pid: Pid, user=Depends(signed_in)):
    return picture_file(pictures.friends_picture(user["id"], pid))


@app.post("/api/friends/people/{pid}/picture/report")
def api_friends_picture_report(pid: Pid, request: Request, bg: BackgroundTasks, user=Depends(friend_limit)):
    if pictures.report(user["id"], pid):
        bg.add_task(push.tell_owner, site(request))
    return {"ok": True}


@app.get("/api/friends/admin/reports", dependencies=[Depends(admin)])
def api_friends_reports():
    return private({**messages.reports(), "pictures": pictures.reports()})


@app.delete("/api/friends/admin/pictures/{item}", dependencies=[Depends(admin)])
def api_friends_picture_settle(item: Id, picture: bool = False):
    pictures.settle(item, picture)
    return {"ok": True}


@app.delete("/api/friends/admin/reports/{item}", dependencies=[Depends(admin)])
def api_friends_report_settle(item: Id, message: bool = False):
    messages.settle(item, message)
    return {"ok": True}


@app.post("/api/friends/admin/people/{pid}/{act}", dependencies=[Depends(admin)])
def api_friends_pause(pid: Pid, act: Literal["pause", "resume"]):
    messages.pause(pid, act == "pause")
    return {"ok": True}


@app.post("/api/friends/things")
def api_friends_start(req: FriendStart, request: Request, bg: BackgroundTasks, user=Depends(friend_limit), con=Depends(get_con)):
    return {"id": friends.start(con, user["id"], req.kind, req.to, req.group, req.what, teller(bg, request))}


@app.get("/api/friends/things/{thing}")
def api_friends_thing(thing: Id, user=Depends(signed_in), con=Depends(get_con)):
    return private(friends.thing_page(con, user["id"], thing))


@app.post("/api/friends/things/{thing}/join")
def api_friends_join(thing: Id, request: Request, bg: BackgroundTasks, user=Depends(friend_limit)):
    friends.join(user["id"], thing, teller(bg, request))
    return {"ok": True}


@app.post("/api/friends/things/{thing}/leave")
def api_friends_leave(thing: Id, user=Depends(friend_limit)):
    friends.leave(user["id"], thing)
    return {"ok": True}


@app.post("/api/friends/things/{thing}/ask")
def api_friends_ask(thing: Id, req: FriendsTo, request: Request, bg: BackgroundTasks, user=Depends(friend_limit)):
    friends.ask_more(user["id"], thing, req.to, teller(bg, request))
    return {"ok": True}


@app.post("/api/friends/things/{thing}/play")
def api_friends_play(thing: Id, req: FriendPlay, request: Request, bg: BackgroundTasks, user=Depends(friend_limit)):
    friends.play(user["id"], thing, req.picks, teller(bg, request))
    return {"ok": True}


@app.delete("/api/friends/things/{thing}")
def api_friends_thing_delete(thing: Id, user=Depends(friend_limit)):
    friends.delete_thing(user["id"], thing)
    return {"ok": True}


@app.delete("/api/friends/things/{thing}/people/{pid}")
def api_friends_take_out(thing: Id, pid: Pid, user=Depends(friend_limit)):
    friends.take_out(user["id"], thing, pid)
    return {"ok": True}


def chapter_size(book: str, chapter) -> tuple[str, int, int] | None:
    con = search.connect()
    try:
        data = search.get_chapter(con, book, chapter) if isinstance(chapter, int) else None
    finally:
        con.close()
    return (data["book"], data["chapter"], len(data["verses"])) if data else None


@app.post("/api/friends/listen")
def api_friends_listen(req: ListenStart, request: Request, bg: BackgroundTasks, user=Depends(friend_limit)):
    place = chapter_size(req.book, req.chapter)
    if not place:
        raise HTTPException(404, "Chapter not found")
    me, others, group = friends.listeners(user["id"], req.to, req.group)
    room = listen.open_room(user["id"], me["name"], others, *place, req.group)
    if others:
        teller(bg, request)(others, f"{me['name']} is listening to {place[0]} {place[1]}", f"Join in and hear it together{', in ' + group if group else ''}.",
                            f"/?tab=friends&listen={room.id}", f"listen-{room.id}")
    return {"id": room.id}


@app.websocket("/api/friends/listen/{room_id}")
async def api_friends_room(ws: WebSocket, room_id: str):
    # a browser says which site's page is calling, and only this site's own pages may
    if urlsplit(ws.headers.get("origin", "")).netloc != ws.headers.get("host"):
        await ws.close(4403)
        return
    user = await run_in_threadpool(accounts.session_user, ws.cookies.get(COOKIE))
    await ws.accept()
    room = listen.ROOMS.get(room_id)
    if not user or not room or user["id"] not in room.invited or len(room.people) >= listen.PEOPLE_MAX:
        await ws.close(4401 if not user else 4404)
        return
    try:
        me = await run_in_threadpool(friends.person, user["id"])
        await listen.attend(room, listen.Listener(ws, user["id"], me["pid"], me["name"]), lambda book, n: run_in_threadpool(chapter_size, book, n))
    except friends.FriendError:
        await ws.close(4404)
    except (WebSocketDisconnect, RuntimeError, ValueError, KeyError):      # left, or sent something that isn't ours
        pass


# ---- notifications: a daily verse, a nudge to read, and community news ----
Endpoint = Annotated[str, Field(max_length=1000)]
Hour = Annotated[int, Field(ge=push.OFF, le=23)]


class PushDevice(BaseModel):
    endpoint: Endpoint


class PushSettings(PushDevice):
    p256dh: str = Field(max_length=200)
    auth: str = Field(max_length=100)
    tz: str = Field(max_length=64)
    verse: Hour
    reading: Hour
    community: Hour
    feedback: Literal[push.OFF, push.FEEDBACK_HOUR] | None = None      # these are missing from pages opened before they existed
    learn: Hour | None = None
    inspire: Literal[push.OFF, 0] | None = None
    friends: Literal[push.OFF, 0] | None = None


class OwnerDevice(PushDevice):
    on: bool | None = None      # left out: only ask


def push_limit(request: Request):
    rate_limit(request, limit=30, window=600, bucket="push", message="That's a lot of changes. Please wait a few minutes.")


@app.get("/api/push/key")
def api_push_key():
    return {"key": push.public_key()}


@app.post("/api/push/save", dependencies=[Depends(push_limit)])
def api_push_save(req: PushSettings, request: Request):
    if not push.valid_endpoint(req.endpoint) or not push.valid_keys(req.p256dh, req.auth):
        raise HTTPException(422, "This browser's notification service isn't one this site can use.")
    if not push.zone(req.tz):
        raise HTTPException(422, "This device's time zone wasn't recognised.")
    push.save(req.endpoint, req.p256dh, req.auth, req.tz, {k: getattr(req, k) for k in push.KINDS},
              req.friends, accounts.session_key(request.cookies.get(COOKIE)))
    return {"ok": True}


@app.post("/api/push/off", dependencies=[Depends(push_limit)])
def api_push_off(req: PushDevice):
    push.forget(req.endpoint)
    return {"ok": True}


@app.post("/api/push/reports", dependencies=[Depends(admin)])
def api_push_reports(req: OwnerDevice):
    """Whether this device is told about reported messages. Only the owner, who has the admin key, can choose that."""
    on = push.owner_device(req.endpoint, req.on)
    if on is None and req.on:
        raise HTTPException(404, "This device isn't signed up for notifications yet. Please try again.")
    return {"on": bool(on)}


@app.post("/api/push/test")
def api_push_test(req: PushDevice, request: Request, con=Depends(get_con)):
    rate_limit(request, limit=5, window=600, bucket="push-test", message="You've sent a few just now. Please wait a few minutes.")
    result = push.send_test(con, req.endpoint, site(request))
    if result != "sent":
        raise HTTPException(502, "This device is no longer signed up. Turn notifications off and on again." if result == "gone"
                            else "The notification service didn't accept that. Please try again in a few minutes.")
    return {"ok": True}


@app.post("/api/push/send")
def api_push_send(request: Request, con=Depends(get_con)):
    """The hourly call from clock/. Anyone may call it: it only ever sends what is due, and never twice."""
    rate_limit(request, limit=10, window=60, bucket="push-send")
    push.send_due(con, site(request))
    return {"ok": True}


# ---- usage: time spent and what is used most, as daily totals without anyone's name ----
Count = Annotated[int, Field(ge=0, le=500)]


class PageUse(BaseModel):
    seconds: int = Field(ge=0, le=3600)
    times: Count


class Use(BaseModel):
    times: Count
    first_today: bool = False


class UsageReport(BaseModel):
    day: date
    first_today: bool = False
    new_person: bool = False
    new_visit: bool = False
    device: Literal[tuple(usage.DEVICES)] = "computer"
    hour: int = Field(default=12, ge=0, le=23)
    pages: dict[Literal[tuple(usage.PAGES)], PageUse] = {}
    actions: dict[Literal[tuple(usage.ACTIONS)], Count] = {}
    uses: dict[Literal[tuple(usage.USES)], Use] = {}
    survey: set[Literal[tuple(usage.SURVEY)]] = set()
    invites: dict[Literal[tuple(usage.INVITED)], Count] = {}


@app.post("/api/usage", status_code=204)
def api_usage(req: UsageReport, request: Request):
    rate_limit(request, limit=60, window=600, bucket="usage")
    if not usage.valid_day(req.day):
        raise HTTPException(422, "This device's date looks wrong.")
    usage.record(req.day, req.first_today, req.new_person, (req.device, req.hour) if req.new_visit else None,
                 {k: (p.seconds, p.times) for k, p in req.pages.items()}, req.actions,
                 {k: (u.times, u.first_today) for k, u in req.uses.items()}, req.survey, req.invites)


@app.get("/api/usage", dependencies=[Depends(admin)])
def api_usage_report(today: date, days: int = Query(30, ge=1, le=366), con=Depends(get_con)):
    if not usage.valid_day(today):
        raise HTTPException(422, "This device's date looks wrong.")
    return JSONResponse(usage.report(today, days, [b["name"] for b in search.list_books(con)]), headers={"Cache-Control": "no-store"})


@app.get("/usage")
def usage_page():
    # the page itself holds no numbers: it asks for the admin key, then fetches them
    return FileResponse(ROOT / "static" / "usage.html", headers={"X-Robots-Tag": "noindex"})


@app.get("/sw.js")
def service_worker():
    # served from the top of the site because a service worker only looks after pages at or below its own address
    return FileResponse(ROOT / "static" / "sw.js", headers={"Cache-Control": "no-cache"})


@app.get("/api/version")
def api_version():
    return JSONResponse({"version": VERSION}, headers={"Cache-Control": "no-store"})


@app.get("/privacy")
def privacy():
    return FileResponse(ROOT / "static" / "privacy.html")


@app.get("/")
@app.get("/devotional/{path:path}")
@app.get("/read/{path:path}")
def index(request: Request, path: str = ""):
    # the page carries its own version, so an app left open can tell when the site has moved on (update.js)
    html = (ROOT / "static" / "index.html").read_text(encoding="utf-8")
    if request.query_params.get("add"):                  # an invite link: what the friend's messages app shows under it
        icon = f"{site(request)}/static/icons/icon-512.png"
        html = html.replace("<title>", '<meta property="og:title" content="You\'re invited to be friends on Scripture">'
                            '<meta property="og:description" content="A free app for reading the Bible together. Tap to accept your friend\'s invite.">'
                            f'<meta property="og:image" content="{html_words.escape(icon)}"><title>', 1)
    return HTMLResponse(html.replace('name="app-version" content=""', f'name="app-version" content="{VERSION}"', 1),
                        headers={"Cache-Control": "no-cache"})
