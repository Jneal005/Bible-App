/* Who reads to you: recordings of real people, one for each Bible that has one. The sound streams from where it is published, so
   nothing is stored here and nothing is paid for. What nobody has recorded is read by the spare voice (spare.js).

   To add a reader, add them to PEOPLE. The first reader of a translation is the usual one; `tape-<translation>` keeps another
   pick. voices/v1/times/<id>.json says when each verse begins, so the page can follow along and single verses can be played:
     with `src`, one file for each chapter:    {"GEN 1": [seconds of verse 1, of verse 2, ...]}
     with `part`, several chapters in a file:  {"GEN 1": [file, end, title, verse 1, verse 2, ...]}
   "heads" there is the size in bytes of what comes before the sound in each file, at 8,000 bytes a second after that.
   A chapter that is not there is not in the recording (with `part`), or plays without following along (with `src`). */
const NV = (() => {
  const CODES = 'GEN EXO LEV NUM DEU JOS JDG RUT 1SA 2SA 1KI 2KI 1CH 2CH EZR NEH EST JOB PSA PRO ECC SNG ISA JER LAM EZK DAN HOS JOL AMO OBA JON MIC NAM HAB ZEP HAG ZEC MAL MAT MRK LUK JHN ACT ROM 1CO 2CO GAL EPH PHP COL 1TH 2TH 1TI 2TI TIT PHM HEB JAS 1PE 2PE 1JN 2JN 3JN JUD REV'.split(' ');
  const three = n => String(n).padStart(3, '0'), titled = c => c.toLowerCase().replace(/[a-z]/, x => x.toUpperCase());
  const TIMES = 'https://raw.githubusercontent.com/Jneal005/Bible-App/main/voices/v1/times/';
  const PEOPLE = {
    KJV: { bible: 'King James Version', readers: [
      { id: 'armenta', by: 'Michael Armenta', part: n => `https://archive.org/download/bible_kjv_complete_2001_librivox/bible_${three(n)}_kjv_64kb.mp3` },
    ] },
    BSB: { bible: 'Berean Standard Bible', readers: [
      { id: 'souer', by: 'Bob Souer', stream: true, src: (b, c) => `https://openbible.com/audio/souer/BSB_${three(b + 1).slice(1)}_${CODES[b] === 'TIT' ? 'Tts' : titled(CODES[b])}_${three(c)}.mp3` },
      { id: 'hays', by: 'Barry Hays', src: (b, c) => `https://archive.org/download/cover-to-cover-audio-bsb-hays/${CODES[b]}_${three(c)}.mp3` },
    ] },
    WEB: { bible: 'World English Bible', readers: [
      { id: 'williams', by: 'David Williams', src: (b, c) => `https://archive.org/download/whetstone-web-david-williams/${CODES[b]}_${three(c)}.mp3` },
    ] },
  };
  const times = {}, timesOf = id => times[id] ||= fetch(`${TIMES}${id}.json`).then(r => { if (!r.ok) throw new Error(r.status); return r.json(); }).catch(() => { delete times[id]; return {}; });
  const readerOf = id => { const all = PEOPLE[id].readers, pick = ls('tape-' + id, ''); return all.find(r => r.id === pick) || all[0]; };
  const au = new Audio(), HUSH = 'data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAIlYAAESsAAACABAAZGF0YQAAAAA=';

  /* ---------- a line at the bottom while something loads, or when it can't ---------- */
  let timer = 0;
  function note(text, ms) {
    clearTimeout(timer); let n = $('#vcNote');
    if (!text) { if (n) n.hidden = true; return; }
    if (!n) { n = document.createElement('div'); n.id = 'vcNote'; n.setAttribute('role', 'status'); }
    ($('#vcBox[open]') || document.body).append(n);          // an open window would cover it
    if (n.textContent !== text) n.textContent = text;
    n.hidden = false; if (ms) timer = setTimeout(() => note(''), ms);
  }

  // the first sound must start inside the tap itself, or phones refuse the ones that come after a wait
  function wake() { au.src = HUSH; au.play().catch(() => {}); }
  function play(src, rate) {
    return new Promise((yes, no) => { au.onended = yes; au.onerror = () => no(new Error('sound')); au.src = src; au.playbackRate = rate || +ls('rate', 1); au.play().catch(e => { if (e.name !== 'AbortError') no(e); }); });
  }
  let taping = null, cut = 0;                                // the recording being played, and the timer for its last half second
  function still() { clearTimeout(cut); au.onended = au.onerror = au.ontimeupdate = au.onpause = au.onplaying = au.onloadedmetadata = null; au.pause(); au.muted = false; taping = null; }
  function stop() { still(); note(''); drawHear(null); }

  /* The recordings of a chapter, the chosen reader first, or null if nobody has read that translation. `book` counts from 0.
     `verses`, such as [3, 4, 8], is for playing only those. */
  function tape(id, book, chapter, verses) {
    if (!PEOPLE[id] || !CODES[book]) return null;
    const first = readerOf(id);
    return [first, ...PEOPLE[id].readers.filter(r => r !== first)].map(r => ({ ...r, src: r.src?.(book, chapter), key: `${CODES[book]} ${chapter}`, verses }));
  }
  // "John 3:16" or "Psalms 23:1-3", in the King James
  async function verse(reference) {
    const m = reference.match(/^(.+) (\d+):(\d+)(?:[-\u2013](\d+))?$/); if (!m) return null;
    if (!books.length) await loadBooks();
    const a = +m[3], b = +(m[4] || a); return tape('KJV', books.findIndex(x => x.name === m[1]), +m[2], Array.from({ length: b - a + 1 }, (_, i) => a + i));
  }

  // where in which file the words are: { file, starts, end }, or null if they are not in this recording
  async function place(t) {
    const mine = (await timesOf(t.id))[t.key];
    if (t.part) return mine ? { file: t.part(mine[0]), number: mine[0], end: mine[1], title: mine[2], starts: mine.slice(3) } : null;
    return { file: t.src, end: Infinity, title: 0, starts: mine || null };
  }
  /* ---------- getting a recording before it is asked for, and keeping it between pages ---------- */
  const kept = new Map(), KEEP = 8, nameOf = t => [t.id, t.key, t.verses].join(' ');      // name -> { sound: a promise of { url, from }, done, stop }
  function fetchTape(t) {
    const name = nameOf(t), old = kept.get(name); if (old) { kept.delete(name); kept.set(name, old); return old; }      // newest last
    const stop = new AbortController(), it = { done: null, stop, whole: !t.verses };
    it.sound = (async () => {
      const where = await place(t); let from = 0, range = null;
      if (t.part) {                                        // only this chapter, or these verses, out of a file of several chapters
        const way = where && stretches(where, t.verses), head = (await timesOf(t.id)).heads?.[where?.number - 1]; if (!way || !(head > 0)) throw new Error('not here');
        from = way[0][0]; range = `bytes=${Math.round(head + from * 8000)}-${Math.round(head + (Math.max(...way.map(w => w[1])) + .2) * 8000)}`;
      }
      const res = await fetch(where.file, { signal: stop.signal, headers: range ? { Range: range } : {} });
      if (res.status !== (range ? 206 : 200)) { stop.abort(); throw new Error(res.status); }
      const url = URL.createObjectURL(new Blob([await res.arrayBuffer()], { type: 'audio/mpeg' })); return it.done = { url, from };
    })();
    it.sound.catch(() => { if (kept.get(name) === it) kept.delete(name); });      // it streams instead
    kept.set(name, it);
    for (const [n, x] of kept) { if (kept.size <= KEEP) break; if (!x.done || au.src !== x.done.url) { kept.delete(n); x.stop.abort(); if (x.done) URL.revokeObjectURL(x.done.url); } }
    return it;
  }
  /* A page calls this for what it may be asked to read, so that Listen starts at once. Verses are small. A whole chapter is about
     2 MB, so that waits until this visitor has listened to one before. `next`: it is for the page after this one. */
  function prepare(tapes, next) {
    const t = tapes?.[0]; if (!t) return; place(t);
    if (!next) for (const [n, x] of kept) if (x.whole && !x.done && n !== nameOf(t)) { kept.delete(n); x.stop.abort(); }      // they moved on
    if (t.stream || navigator.connection?.saveData || !t.verses && !ls('heard', '')) return;
    fetchTape(t);
  }

  // the stretches of sound to play: [from, to, the first verse in it]. Neighbouring verses are one stretch
  function stretches({ end, title, starts }, verses) {
    if (!verses) return [[title, end, 0]];
    if (!starts) return null; const out = [];
    for (const v of verses) { if (!starts[v - 1]) return null; const from = Math.max(0, starts[v - 1] - .05), to = starts[v] ? starts[v] - .1 : end; if (out.length && verses.includes(v - 1)) out.at(-1)[1] = to; else out.push([from, to, v]); }
    return out;
  }

  /* plays a recording, lighting up each verse. items[0] is the chapter's name and items[1] its first verse; with `verses`, there is
     one item for each, or one for them all. `instead(i)` takes over from item i when no recording can be played. */
  let told = '';                                             // whose name was shown last
  async function playTape([t, ...others], items, { live, mark, end, instead }) {
    let at = -1, heard = false, stuck = 0, way = null, n = 0, got = null;
    const over = () => {
      clearTimeout(stuck); still(); if (!live()) return; note('');
      if (got && !heard) return playTape([{ ...t, plain: true }, ...others], items, { live, mark, end, instead });      // the kept copy won't play: stream it
      !heard && others.length ? playTape(others, items, { live, mark, end, instead }) : instead(Math.max(at, 0)); };
    const wait = ms => { clearTimeout(stuck); stuck = setTimeout(() => live() && over(), ms); };      // the internet is too slow, or the other site is down
    wait(8000); setTimeout(() => live() && !heard && taping === t && note(`Getting ${t.by}\u2019s recording\u2026`), 900);
    const ready = !t.plain && kept.get(nameOf(t)); taping = t; if (t.part || t.verses || ready) wake();
    let where = t.part || t.verses ? await place(t) : { file: t.src, end: Infinity, title: 0, starts: null }; if (!live() || taping !== t) return clearTimeout(stuck);
    way = where && stretches(where, t.verses); if (!way) return over();
    got = ready && (ready.done || await Promise.race([ready.sound.catch(() => null), new Promise(r => setTimeout(r, 1500))])); if (!live() || taping !== t) return clearTimeout(stuck);
    if (got) { const less = x => x - got.from; where = { ...where, file: got.url, starts: where.starts?.map(less) }; way = way.map(([a, b, v]) => [less(a), less(b), v]); }
    if (!where.starts) place(t).then(w => { where.starts = w.starts; });      // the sound needn't wait for these
    const finish = () => { clearTimeout(stuck); clearTimeout(cut); if (!live()) return; if (++n < way.length) { au.currentTime = way[n][0]; au.play().catch(() => {}); wait(8000); } else { still(); end(); } };
    const follow = () => {
      if (!live()) return clearTimeout(stuck);
      const now = au.currentTime, [from, to] = way[n]; if (now < from - 1 || now > to + 2) return;      // still on its way there
      au.muted = false; clearTimeout(cut); if (now >= to) return finish();
      if (to - now < .6) cut = setTimeout(finish, (to - now) * 1000 / au.playbackRate);
      if (now > from) { if (!heard) { heard = true; note(told === t.by ? '' : `Read by ${t.by}`, 4000); told = t.by; if (!t.verses) lset('heard', '1'); } wait(20000); }
      let v = 0; while (where.starts && v < where.starts.length && now >= where.starts[v] - .05) v++;
      const i = !t.verses ? v : items.length === 1 ? 0 : t.verses.indexOf(v);
      if (i !== at && items[i]) mark(items[at = i]);
    };
    au.onended = finish; au.onerror = over; au.ontimeupdate = follow;
    au.onpause = () => clearTimeout(stuck);                  // paused from the phone's lock screen, not stuck
    au.onplaying = () => wait(20000);
    const from = way[0][0]; au.muted = !!from; au.onloadedmetadata = () => { if (Math.abs(au.currentTime - from) > 1) au.currentTime = from; };
    au.src = where.file + (from ? `#t=${from}` : ''); au.playbackRate = +ls('rate', 1);
    au.play().catch(e => { if (e.name !== 'NotAllowedError' || !live()) return; clearTimeout(stuck); stopSpeech(); note('Tap Listen again to hear it.', 6000); });
  }
  $('#rate').addEventListener('change', e => { if (taping) au.playbackRate = +e.target.value; });

  /* For listening together (listen.js): verse `v` of a King James chapter (0 is its name), made ready now and started later at an
     exact moment, always at the usual speed so that nobody runs ahead. play() gives true once it has been read to the end. */
  async function piece(book, chapter, v, text) {
    if (!books.length) await loadBooks();
    const t = tape('KJV', books.findIndex(b => b.name === book), chapter)?.[0], where = t && await place(t);
    if (!where) return SPARE.piece(text);
    const s = where.starts, from = v ? s[v - 1] : where.title, to = (v < s.length ? s[v] : where.end) - .05;
    if (!au.src.startsWith(where.file)) { still(); au.src = `${where.file}#t=${from}`; au.preload = 'auto'; au.load(); }
    await new Promise((yes, no) => {                         // ready once the browser can play it
      if (au.readyState > 2) return yes(); const late = setTimeout(() => done(no), 15000), ok = () => done(yes), bad = () => done(no);
      const done = f => { clearTimeout(late); au.removeEventListener('canplay', ok); au.removeEventListener('error', bad); f(new Error('sound')); };
      au.addEventListener('canplay', ok); au.addEventListener('error', bad);
    }).catch(() => { au.removeAttribute('src'); throw new Error('sound'); });
    return { play: live => new Promise((yes, no) => {
      clearTimeout(cut); if (!au.src.startsWith(where.file)) au.src = `${where.file}#t=${from}`;
      if (Math.abs(au.currentTime - from) > .4) au.currentTime = from; au.playbackRate = 1;
      const quit = ok => { clearTimeout(cut); au.ontimeupdate = au.onended = au.onerror = null; au.pause(); yes(ok); };
      au.onended = () => quit(live()); au.onerror = () => no(new Error('sound'));
      au.ontimeupdate = () => { if (!live()) return quit(false); const left = to - au.currentTime; if (left <= 0 && au.currentTime < to + 2) quit(true); else if (left > 0 && left < .6) { clearTimeout(cut); cut = setTimeout(() => quit(live()), left * 1000); } };
      au.play().catch(e => { if (e.name !== 'AbortError') no(e); });
    }) };
  }
  function hush() { clearTimeout(cut); au.pause(); au.onended = au.onerror = au.ontimeupdate = null; }      // silence, but keep what was made ready

  /* ---------- choosing who reads ---------- */
  const HEAR = '<svg class="ic" aria-hidden="true"><use href="#i-play"/></svg> <span>Hear</span>';
  let hearing = null;
  function drawHear(id) {
    hearing = id;
    document.querySelectorAll('[data-hear]').forEach(b => { const on = b.dataset.hear === id; b.innerHTML = on ? HEAR.replace('play', 'stop').replace('Hear', 'Stop') : HEAR; });
  }
  function hear(id) {                                        // the first two verses of Psalm 23
    const again = hearing === id; stopSpeech(); if (again) return; drawHear(id);
    const [bible, who] = id.split(' '), mine = () => hearing === id;
    playTape(tape(bible, 18, 23, [1, 2]).filter(t => t.id === who), [{}], { live: mine, mark() {}, end: () => mine() && drawHear(null), instead: () => { drawHear(null); note('That recording can\u2019t be reached right now. Try again in a moment.', 5000); } });
  }
  function draw() {
    const id = $('#verSel').value || 'KJV'; $('#vcOpen').textContent = PEOPLE[id] ? readerOf(id).by : 'Choose';
    for (const id in PEOPLE) document.querySelectorAll(`#vcBox [name="tape-${id}"]`).forEach(r => { r.checked = r.value === readerOf(id).id; });
  }
  function open() {
    let box = $('#vcBox');
    if (!box) {
      box = document.createElement('dialog'); box.id = 'vcBox'; box.setAttribute('aria-labelledby', 'vcTitle');
      box.innerHTML = `<div class="vcTop"><h2 id="vcTitle">Who reads to you</h2><button type="button" data-vc="close" aria-label="Close">\u00d7</button></div>
        <p>Real people, each reading a whole Bible.</p>${Object.entries(PEOPLE).map(([id, t]) => `<h3>${t.bible}</h3>${t.readers.map(r =>
        `<div class="vcRow"><label><input type="radio" name="tape-${id}" value="${r.id}"><span><b>${r.by}</b></span></label><button type="button" data-hear="${id} ${r.id}" aria-label="Hear ${r.by}"></button></div>`).join('')}`).join('')}
        <button type="button" class="primary" data-vc="close">Done</button>
        <p class="vcBy">The recordings are in the public domain: <a href="https://librivox.org" target="_blank" rel="noopener">LibriVox</a> (King James), the <a href="https://bereanbible.com/audio/" target="_blank" rel="noopener">Berean Bible</a>, and <a href="https://archive.org/details/whetstone-web-david-williams" target="_blank" rel="noopener">David Williams</a> (World English). What they haven\u2019t recorded is read by a computer voice, <a href="https://huggingface.co/Supertone/supertonic-2/blob/main/LICENSE" target="_blank" rel="noopener">Supertonic by Supertone (OpenRAIL-M licence and its use limits)</a>.</p>`;
      document.body.append(box); drawHear(null);
      box.addEventListener('click', e => {
        const b = e.target.closest('[data-hear]'); if (b) return hear(b.dataset.hear);
        if (e.target === box || e.target.closest('[data-vc=close]')) box.close();
      });
      box.addEventListener('change', e => { lset(e.target.name, e.target.value); draw(); });
      box.addEventListener('close', () => { if (hearing) stopSpeech(); });
    }
    stopSpeech(); draw(); box.showModal();
  }
  document.addEventListener('click', e => { if (e.target.closest('[data-voices]')) { e.preventDefault(); settings(false); menu(false); open(); } });
  draw();
  return { tape, verse, prepare, playTape, play, wake, stop, hush, note, open, draw, piece };
})();
