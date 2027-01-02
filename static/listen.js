/* Listening together: everyone in the room hears the same verse at the same moment, read by a real person (NV.piece in voices.js).
   The server says "verse 5, at this exact time" (app/listen.py); here each verse is made ready before it is needed and
   started on that moment. Clocks on phones differ, so the room's clock is measured first (`ahead`). */
const TOGETHER = (() => {
  const AHEAD = 3;                                       // verses kept ready beyond the one being read
  let ws = null, id = '', room = null, chapter = null, pieces = {}, making = null, turn = 0, at = -1, ahead = 0, best = Infinity;
  let tries = 0, timers = [], heard = 0, lock = null, said = '', part = 0;
  const box = () => $('#frRoom');
  const send = m => { if (ws?.readyState === 1) ws.send(JSON.stringify(m)); };
  const text = v => v ? chapter.verses[v - 1].text : `${chapter.book} chapter ${chapter.chapter}`;

  /* ---------- making verses ready ---------- */
  function wipe() { for (const v in pieces) pieces[v].free?.(); pieces = {}; making = null; }
  async function fill() {
    if (making || !chapter) return; const mine = making = {};
    while (mine === making) {
      let v = Math.max(room.verse, 0); while (pieces[v]) v++;
      if (v > chapter.verses.length || v > room.verse + AHEAD) break;
      const p = await NV.piece(chapter.book, chapter.chapter, v, text(v)).catch(() => null); if (mine !== making) { p?.free?.(); return; }
      if (!p) { making = null; said = 'The recording can\u2019t be reached. Trying again\u2026'; bar(); timers.push(setTimeout(() => { if (room) { said = ''; fill(); } }, 5000)); return; }
      pieces[v] = p; for (const old in pieces) if (+old < room.verse - 1) { pieces[old].free?.(); pieces[old] = { play: pieces[old].play, free: null, old: true }; }
      send({ t: 'ready', part, verse: v });
    }
    if (mine === making) making = null;
  }

  /* ---------- what the room says ---------- */
  async function onRoom(m) {
    const fresh = m.part !== part || !chapter, was = room; room = m;
    if (fresh) {
      part = m.part; hush(); wipe(); chapter = null; heard = 0; at = -1; draw();
      const mine = part, got = await api(`/api/chapter/${encodeURIComponent(m.book)}/${m.chapter}`).catch(() => null);
      if (mine !== part || !room) return;
      if (!got) { said = 'That chapter could not be loaded. Please leave and come back in.'; return draw(); }
      chapter = got; draw();
    }
    if (!room.playing) { hush(); if (room.verse < at || room.over) for (const v in pieces) if (pieces[v].old) delete pieces[v]; }      // from the beginning again: those need making again
    if (room.over && !was?.over && chapter) {
      if (heard > chapter.verses.length / 2) STUDY.finish(`${chapter.book} ${chapter.chapter}`);      // they were there for most of it
      at = -1;
    }
    bar(); mark(room.over ? -1 : room.playing || room.verse ? room.verse : -1); fill();
  }
  async function onSay(m) {
    if (!chapter || m.part !== part) return;
    turn = m.turn; room.verse = m.verse; room.playing = true;
    const p = pieces[m.verse], mine = m.turn, wait = m.at - (Date.now() + ahead);
    fill(); hushVoice();
    timers.push(setTimeout(async () => {
      if (mine !== turn || !room?.playing) return;
      mark(m.verse); tts.on = true;
      if (!p || p.old) return;                           // still being made: they can read along meanwhile
      try { if (await p.play(() => mine === turn && !!room?.playing)) { heard++; send({ t: 'done', turn: mine }); } }
      catch (e) { send({ t: 'mute', turn: mine }); if (e.name === 'NotAllowedError') { said = 'Your browser is holding back the sound. Tap Turn on sound.'; bar(); } }
    }, Math.max(0, wait)));
  }
  function hushVoice() { timers.forEach(clearTimeout); timers = []; NV.hush(); }
  function hush() { turn = -1; hushVoice(); tts.on = false; }

  /* ---------- the connection ---------- */
  function connect() {
    const mine = ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/api/friends/listen/${id}`);
    best = Infinity;
    const ping = () => { if (mine === ws) send({ t: 'ping', sent: Date.now() }); };
    mine.onopen = () => { tries = 0; said = ''; for (let i = 0; i < 5; i++) setTimeout(ping, i * 250); mine.beat = setInterval(ping, 20000); };
    mine.onmessage = e => {
      if (mine !== ws) return; const m = JSON.parse(e.data);
      if (m.t === 'pong') { const trip = Date.now() - m.sent; if (trip <= best) { best = trip; ahead = m.now - (m.sent + Date.now()) / 2; } }
      else if (m.t === 'room') onRoom(m); else if (m.t === 'say') onSay(m);
    };
    mine.onclose = e => {
      clearInterval(mine.beat); if (mine !== ws) return;
      hush(); wipe(); chapter = null; room = null; part = 0;
      if (e.code >= 4400 || ++tries > 5) { const why = e.code === 4401 ? 'Please sign in again to listen with friends.' : e.code >= 4400 ? 'This listening room has closed.' : 'The connection was lost.'; leave(); box().innerHTML = `<div class="card frRoom"><h2 class="pt">Listen together</h2><p>${why}</p><div class="row"><button type="button" class="primary" data-fr="listen">Start a new one</button><a class="btn nav" href="/?tab=friends">Back to Friends</a></div></div>`; return; }
      said = 'Reconnecting\u2026'; draw(); timers.push(setTimeout(() => id && connect(), 800 * 2 ** tries));
    };
  }
  function join(room) {                                  // must be called inside a tap, or phones refuse the sound
    leave(); id = room; tries = 0; said = 'Joining\u2026'; NV.wake(); USAGE.did('listenwith');
    draw(); connect(); navigator.wakeLock?.request('screen').then(l => { if (id) lock = l; else l.release(); }).catch(() => {});
  }
  function leave() {
    if (!id) return; id = ''; const old = ws; ws = null; old?.close(); hush(); wipe(); room = chapter = null; part = 0; said = '';
    lock?.release().catch(() => {}); lock = null;
  }

  /* ---------- on screen ---------- */
  function draw() {
    if (!id) return;
    box().innerHTML = `<h2 class="pt">Listen together</h2><div class="card frRoom"><div id="tgBar"></div></div><div class="reader" id="tgText">${chapter ? `<h2 data-k="0">${esc(chapter.book)} ${chapter.chapter}</h2>` + chapter.verses.map(v => `<p data-k="${v.verse}"><sup>${v.verse}</sup>${esc(v.text)}</p>`).join('') : ''}</div>`;
    bar();
  }
  function bar() {
    const to = $('#tgBar'); if (!to) return;
    if (!room || !chapter) { to.innerHTML = `<p role="status">${esc(said || 'Opening the chapter\u2026')}</p><div class="row"><button type="button" data-tg="leave">Leave</button></div>`; return; }
    const ready = room.people.filter(p => p.ready).length, all = room.people.length;
    to.innerHTML = `<div class="frWho">${room.people.map(p => `<span class="${p.ready || room.playing ? 'on' : ''}">${esc(p.name)}${p.ready || room.playing ? '' : '<small>getting ready</small>'}</span>`).join('')}</div>
      <p class="meta" role="status">${esc(said || (room.over ? 'You finished this chapter together.' : room.playing ? 'Everyone hears the same verse at the same time.' : all === 1 ? 'Only you are here so far. Friends can join at any time.' : ready < all ? 'Someone\u2019s recording is still loading. You can start now, and they will join in.' : 'Everyone is ready.'))}</p>
      <div class="row">${room.playing ? '<button type="button" class="primary" data-tg="pause">Pause for everyone</button>' : room.over && chapter.next ? `<button type="button" class="primary" data-tg="next">Next: ${esc(chapter.next.book)} ${chapter.next.chapter}</button><button type="button" data-tg="play">Hear it again</button>`
        : `<button type="button" class="primary" data-tg="play"${ready ? '' : ' disabled'}>${room.verse ? 'Carry on' : 'Start for everyone'}</button>`}${said ? '<button type="button" data-tg="sound">Turn on sound</button>' : ''}<button type="button" data-tg="leave">Leave</button></div>`;
  }
  function mark(v) {
    if (v === at && v >= 0) return; at = v;
    document.querySelectorAll('#tgText .speaking').forEach(e => e.classList.remove('speaking'));
    const e = v >= 0 && $(`#tgText [data-k="${v}"]`); if (e) { e.classList.add('speaking'); e.scrollIntoView({ block: 'center', behavior: 'smooth' }); }
  }
  document.addEventListener('click', e => {
    const act = e.target.closest('[data-tg]')?.dataset.tg; if (!act) return;
    if (act === 'play' || act === 'pause') send({ t: act });
    else if (act === 'next') send({ t: 'chapter', book: chapter.next.book, chapter: chapter.next.chapter });
    else if (act === 'sound') { NV.wake(); said = ''; bar(); }
    else if (act === 'leave') { leave(); go('/?tab=friends'); }
  });
  window.addEventListener('pagehide', leave);
  return { join, leave, in: () => id };
})();
