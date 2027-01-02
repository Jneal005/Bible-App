"""Listening together: one chapter, read aloud on everyone's own device at the same moment.

Each device plays the same recording by itself, so no sound passes through here. What has to match is the timing, and that is this file:

  A ROOM        is opened by one person for the friends or group they chose. It lives in memory only. If the site restarts,
                the room is gone and people open a new one. This works because the site runs as a single process.
  EACH VERSE    everyone gets it ready, then the room says "verse 5, at this exact time", a moment ahead, and all devices
                start it together. When they have finished, the next one is said. Voices differ in speed, so the
                quickest waits for the slowest, up to a limit.
  NOBODY HOLDS  someone whose recording is still loading sees the words move and joins in when it is ready. Someone who
  THE REST UP   drops out is no longer waited for.

Verse 0 is the chapter's name. The browser's side is in static/listen.js.
"""
import asyncio
import secrets
import time

WAIT = 6                # seconds to wait for someone who was keeping up and isn't ready for the next verse
SLACK = (5, .35)        # after the first voice finishes, the others get 5 seconds, or this share of the time it took
LONGEST = 120           # no verse takes longer than this
HEAD_START = .45        # how far ahead a verse is announced, so the message reaches everyone in time
EMPTY, PEOPLE_MAX = 600, 25

ROOMS: dict[str, "Room"] = {}


class Listener:
    def __init__(self, ws, user_id: str, pid: str, name: str):
        self.ws, self.user_id, self.pid, self.name = ws, user_id, pid, name
        self.ready = -1             # the furthest verse this device has ready in this chapter
        self.sounding = False       # it is reading the verse being said
        self.done = False           # and has finished it
        self.keeping_up = True      # worth waiting for


class Room:
    def __init__(self, owner: str, by: str, invited: set[str], book: str, chapter: int, count: int, group: int = 0, now: float | None = None):
        self.id, self.owner, self.by, self.invited, self.group = secrets.token_urlsafe(8), owner, by, invited | {owner}, group
        self.people: list[Listener] = []
        self.empty_since, self.task = now or time.time(), None
        self.turn = 0               # goes up with every chapter and every verse said, so late messages can be told apart
        self.open_chapter(book, chapter, count)

    def open_chapter(self, book: str, chapter: int, count: int) -> None:
        self.book, self.chapter, self.count = book, chapter, count
        self.verse, self.playing, self.saying, self.over = 0, False, False, False
        self.part = self.part + 1 if hasattr(self, "part") else 1      # which chapter of this room "ready" is about
        for p in self.people:
            p.ready, p.sounding, p.done, p.keeping_up = -1, False, False, True

    def state(self) -> dict:
        seen = {}
        for p in self.people:                                   # someone on two devices is one person
            seen[p.pid] = {"pid": p.pid, "name": p.name, "ready": seen.get(p.pid, {}).get("ready", False) or p.ready >= self.verse}
        return {"t": "room", "book": self.book, "chapter": self.chapter, "part": self.part, "verse": self.verse, "playing": self.playing,
                "over": self.over, "by": self.by, "people": list(seen.values())}

    def play(self, now: float) -> None:
        if self.over:
            self.verse, self.over = 0, False
        self.playing, self.saying, self.since = True, False, now

    def pause(self) -> None:
        self.playing = self.saying = False

    def step(self, now: float) -> dict | None:
        """Move on if it is time to. Returns a verse to announce, or nothing."""
        if not self.playing or not self.people:
            return None
        if self.saying:
            reading = [p for p in self.people if p.sounding]
            done = [p for p in reading if p.done]
            if done and self.first_done is None:
                self.first_done = now
            took = (self.first_done or now) - self.said_at
            waited = self.first_done is not None and now - self.first_done > max(SLACK[0], took * SLACK[1])
            if reading and len(done) < len(reading) and not waited and now - self.said_at < LONGEST:
                return None
            self.saying, self.since = False, now
            if self.verse >= self.count:
                self.playing, self.over = False, True
                return self.state()
            self.verse += 1
        ready = [p for p in self.people if p.ready >= self.verse]
        if not ready:
            return None
        late = [p for p in self.people if p.keeping_up and p.ready < self.verse]
        if late and now - self.since < WAIT:
            return None
        for p in self.people:
            p.sounding = p.keeping_up = p.ready >= self.verse
            p.done = False
        self.turn += 1
        self.saying, self.said_at, self.first_done = True, now + HEAD_START, None
        return {"t": "say", "part": self.part, "verse": self.verse, "turn": self.turn, "at": int((now + HEAD_START) * 1000)}

    def hear(self, who: Listener, m: dict, now: float) -> bool:
        """A message from one device. True if everyone should be told how the room stands."""
        kind, number = m.get("t"), lambda k: m[k] if isinstance(m.get(k), int) else -1
        if kind == "ready" and number("part") == self.part:
            was = who.ready >= self.verse
            who.ready = max(who.ready, min(number("verse"), self.count))
            return not was and who.ready >= self.verse and not self.playing
        if kind == "done" and number("turn") == self.turn:
            who.done = True
        elif kind == "mute" and number("turn") == self.turn:    # its browser refused to make a sound: don't wait for it
            who.sounding = who.keeping_up = False
        elif kind == "play" and not self.playing:
            self.play(now)
            return True
        elif kind == "pause" and self.playing:
            self.pause()
            return True
        return False


def clear(now: float) -> None:
    for room in list(ROOMS.values()):
        if not room.people and now - room.empty_since > EMPTY:
            ROOMS.pop(room.id, None)


def open_room(owner: str, by: str, invited: list[str], book: str, chapter: int, count: int, group: int = 0) -> Room:
    clear(time.time())
    for room in list(ROOMS.values()):                           # one at a time each
        if room.owner == owner and not room.people:
            ROOMS.pop(room.id, None)
    room = Room(owner, by, set(invited), book, chapter, count, group)
    ROOMS[room.id] = room
    return room


def open_to(uid: str) -> list[dict]:
    """Rooms with someone in them that this person may join, and their own, so the one who opened it can come back"""
    return [{"id": r.id, "by": r.by, "book": r.book, "chapter": r.chapter, "group": r.group, "names": sorted({p.name for p in list(r.people) if p.user_id != uid})}
            for r in list(ROOMS.values()) if uid in r.invited and (r.owner == uid or any(p.user_id != uid for p in list(r.people)))]


def part(a: str, b: str) -> None:
    """Two people are no longer friends: neither stays in a room the other opened."""
    for room in list(ROOMS.values()):
        if room.owner in (a, b) and not room.group:
            room.invited.discard(b if room.owner == a else a)


# ---------- the live part ----------
async def _tell(room: Room, message: dict) -> None:
    async def one(p: Listener):
        try:
            await asyncio.wait_for(p.ws.send_json(message), 5)
        except Exception:                                       # gone, or stuck: it will be cleared when its connection ends
            p.keeping_up = p.sounding = False
    await asyncio.gather(*(one(p) for p in list(room.people)))


async def _move(room: Room) -> None:
    message = room.step(time.time())
    if message:
        await _tell(room, message)


async def _watch(room: Room) -> None:
    """Notices when a wait has been long enough, which no message would tell us"""
    while room.people:
        await asyncio.sleep(.5)
        for p in [p for p in room.people if p.user_id not in room.invited]:
            try:
                await p.ws.close(4404)
            except Exception:
                pass
            if p in room.people:
                room.people.remove(p)
        await _move(room)


async def attend(room: Room, who: Listener, chapter) -> None:
    """Runs for as long as one device is in the room. chapter(book, number) -> (name, number, how many verses) or None"""
    room.people.append(who)
    if room.task is None or room.task.done():
        room.task = asyncio.create_task(_watch(room))
    await _tell(room, room.state())
    try:
        while True:
            m = await who.ws.receive_json()
            if not isinstance(m, dict):
                continue
            if m.get("t") == "ping":
                await who.ws.send_json({"t": "pong", "sent": m.get("sent"), "now": time.time() * 1000})
                continue
            if m.get("t") == "chapter":
                found = await chapter(str(m.get("book"))[:40], m.get("chapter"))
                if found:
                    room.open_chapter(*found)
                    await _tell(room, room.state())
                continue
            if room.hear(who, m, time.time()):
                await _tell(room, room.state())
            await _move(room)
    finally:
        if who in room.people:
            room.people.remove(who)
        room.empty_since = time.time()
        await _tell(room, room.state())
