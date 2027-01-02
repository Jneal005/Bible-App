/* Reading voices. Two kinds: the app's own voices, made on the visitor's device by static/voices/worker.js, and the ones
   the device already has. The "Choose a voice" window lists both, each with a Hear button; the choice stays in this browser
   as `voice`: 'app:<id>', the name of a device voice, or empty for the device's usual voice.

   Someone who has never chosen gets USUAL, from the first word. It is a big download, so a chapter starts with its opening, recorded
   earlier (see opening() below), while the voice arrives behind a progress line, with a button for anyone who would rather
   hear the device's voice that time. A device that is too slow or too small for USUAL gets SMALL instead (`voiceSlow`). The
   device's own voice reads only when it is asked for, or when the app's voices can't run at all.

   To add an app voice, add it to LIST. `set` is the model it belongs to and `sid` its number there ('light' has 109 speakers,
   'human' has these ten), `lang` the accent used for pronunciation in 'light', `len` how slowly it speaks and `rest` the
   pause after each phrase. Then add its sample,
   static/voices/<id>.mp3: the voice itself saying TEXT below. */
const NV = (() => {
  const LIST = [
    { id: 'storyteller', name: 'Storyteller', about: 'Warm, male. The app\u2019s usual voice', set: 'human', sid: 9, len: 1.05, rest: .3 },
    { id: 'steady', name: 'Steady', about: 'Calm, female', set: 'human', sid: 0, len: 1.05, rest: .3 },
    { id: 'sunny', name: 'Sunny', about: 'Cheerful, female', set: 'human', sid: 1, len: 1.05, rest: .3 },
    { id: 'herald', name: 'Herald', about: 'Clear, female', set: 'human', sid: 2, len: 1.05, rest: .3 },
    { id: 'crisp', name: 'Crisp', about: 'Confident, female', set: 'human', sid: 3, len: 1.05, rest: .3 },
    { id: 'gentle', name: 'Gentle', about: 'Soothing, female', set: 'human', sid: 4, len: 1.05, rest: .3 },
    { id: 'lively', name: 'Lively', about: 'Upbeat, male', set: 'human', sid: 5, len: 1.05, rest: .3 },
    { id: 'deep', name: 'Deep', about: 'Serious, male', set: 'human', sid: 6, len: 1.05, rest: .3 },
    { id: 'polished', name: 'Polished', about: 'Assured, male', set: 'human', sid: 7, len: 1.05, rest: .3 },
    { id: 'friendly', name: 'Friendly', about: 'Youthful, male', set: 'human', sid: 8, len: 1.05, rest: .3 },
    { id: 'narrator', name: 'Narrator', about: 'Deep, slow and reverent', set: 'light', sid: 76, lang: 'en', len: 1.35, rest: .45 },
    { id: 'glassy', name: 'Glassy', about: 'Clear, British', set: 'light', sid: 86, lang: 'en', len: 1.1, rest: .25 },
    { id: 'rounded', name: 'Rounded', about: 'Soft and gentle', set: 'light', sid: 90, lang: 'en', len: 1.15, rest: .3 },
  ];
  const SETS = [['human', 'More human', 'Your device downloads 85 MB the first time you listen with one of these. Wi-Fi is best.'], ['light', 'Smaller download', 'These need 20 MB, once. A good choice for an older phone.']];
  const able = 'DecompressionStream' in window && 'caches' in window && 'WebAssembly' in window && !!(window.crypto && crypto.subtle);
  const USUAL = 'app:storyteller', SMALL = 'app:narrator', TOO_SLOW = 1;      // seconds of work for each second of speech
  const flag = (k, v) => { try { localStorage.setItem(k, v); } catch (e) {} };      // lset needs account.js, which loads later
  const own = () => ls('voice', null) !== null;             // picked by hand, which always wins
  if (!ls('voiceReset', '')) {                              // once, when Storyteller became everyone's voice: forget a device voice kept from before
    flag('voiceReset', '1'); try { localStorage.removeItem('voiceWeak'); if (!ls('voice', '').startsWith('app:')) localStorage.removeItem('voice'); } catch (e) {}
  }
  // `voiceTry` is set while a voice starts. Still there on the next visit, it means the page crashed: use a smaller voice, then none
  const calm = () => { if (ls('voiceTry', '')) flag('voiceTry', ''); };
  if (ls('voiceTry', '')) { if (!own()) flag('voiceSlow', ls('voiceTry', '') === 'light' ? 'none' : '1'); calm(); }
  window.addEventListener('pagehide', calm); document.addEventListener('visibilitychange', () => document.hidden && calm());      // left normally, so not a crash
  let skipped = false, backup = false;                      // for this visit only: asked for the device's voice, or USUAL failed
  const usual = () => skipped || ls('voiceSlow', '') === 'none' ? '' : backup || ls('voiceSlow', '') || navigator.deviceMemory <= 2 ? SMALL : USUAL;
  const chosen = () => { const c = own() ? ls('voice', '') : usual(); return able && LIST.find(v => 'app:' + v.id === c) || null; };
  const au = new Audio(), HUSH = 'data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAIlYAAESsAAACABAAZGF0YQAAAAA=';

  /* ---------- a line at the bottom while a voice downloads, or when it can't ---------- */
  let timer = 0;
  function note(text, ms, skip) {
    clearTimeout(timer); let n = $('#vcNote');
    if (!text) { if (n) n.hidden = true; return; }
    if (!n) { n = document.createElement('div'); n.id = 'vcNote'; n.setAttribute('role', 'status'); }
    ($('#vcBox[open]') || document.body).append(n);          // an open window would cover it
    if (!n.firstChild) n.innerHTML = '<span></span><button type="button">Use this device\u2019s voice</button>';
    if (n.firstChild.textContent !== text) n.firstChild.textContent = text;
    n.lastChild.hidden = !skip; n.lastChild.onclick = skip || null; n.hidden = false; if (ms) timer = setTimeout(() => note(''), ms);
  }

  /* ---------- the worker ---------- */
  let worker = null, waiting = {}, next = 0, halt = () => {};      // halt ends the sound being played
  function quit(why) { if (!worker) return; const w = waiting; waiting = {}; worker.terminate(); worker = null; calm(); note(''); for (const k in w) w[k].no(new Error(why)); }
  const asks = () => !own() && syn && syn.getVoices().length ? skip : null;      // the button, if there is another voice to use
  const skip = () => { skipped = true; quit('skipped'); halt(new Error('skipped')); draw(); };
  function start() {
    if (worker) return;
    worker = new Worker('/static/voices/worker.js', { type: 'module' });
    worker.onerror = () => quit('voice stopped');
    worker.onmessage = ({ data }) => {
      if (data.starting) { if (!own()) flag('voiceTry', chosen()?.set || ''); return; }
      if ('got' in data) {
        const v = chosen(); if (!v || !Object.keys(waiting).length) return;
        note(data.got < 1 ? `Getting ${v.name}, ${v.set === 'human' ? 85 : 20} MB once: ${Math.floor(data.got * 100)}%` : `${v.name} is almost ready\u2026`, 0, asks()); return;
      }
      calm(); note('');
      const w = waiting[data.id]; delete waiting[data.id]; if (!w) return;
      data.error ? w.no(new Error(data.error)) : w.yes(data);
    };
  }
  const make = (v, text) => { const p = new Promise((yes, no) => { start(); waiting[++next] = { yes, no }; worker.postMessage({ id: next, set: v.set, text, sid: v.sid, lang: v.lang, len: v.len, rest: v.rest }); }); p.catch(() => {}); return p; };

  /* The opening of every KJV chapter (about 25 seconds) and the daily verses, already spoken by USUAL, so the first words come at
     once while the voice itself downloads or starts. voices/v1/start/<name>.clip is a line of JSON, [[phrase, bytes], ...],
     then those phrases as mp3s, one after another. A phrase is used only if its words are exactly the ones about to be read. */
  const START = 'https://raw.githubusercontent.com/Jneal005/Bible-App/main/voices/v1/start/';
  async function opening(v, queue) {
    const m = v.id === 'storyteller' && queue[0]?.i === 0 && queue[0].text.match(/^((?:\d )?[A-Z][A-Za-z ]+) (?:chapter (\d+)$|(\d+:\d+(?:-\d+)?)\. )/); if (!m) return [];
    const stop = new AbortController(), late = setTimeout(() => stop.abort(), 4000);
    try {
      const res = await fetch(START + `${m[1]} ${m[2] || m[3]}`.toLowerCase().replace(/[^a-z0-9]+/g, '-') + '.clip', { signal: stop.signal }); if (!res.ok) return [];
      const all = new Uint8Array(await res.arrayBuffer()), line = all.indexOf(10), out = []; let at = line + 1;
      for (const [text, size] of JSON.parse(new TextDecoder().decode(all.subarray(0, line)))) { if (queue[out.length]?.text !== text) break; out.push({ sound: all.slice(at, at += size), type: 'audio/mpeg' }); }
      return out;
    } catch (e) { return []; } finally { clearTimeout(late); }
  }

  // phrases of a comfortable length, so the first words come quickly and a stop never waits for a long verse
  function phrases(text) {
    const out = [];
    for (const s of text.match(/.+?(?:[.:;?!]+['"\u2019\u201d)]*(?=\s|$)|$)/gs) || []) {
      if (out.length && out[out.length - 1].length < 40) out[out.length - 1] += s; else out.push(s);
    }
    return out.flatMap(s => s.length > 200 ? s.match(/.{60,}?(?:,(?=\s)|$)|.+$/gs) : [s]).map(s => s.trim()).filter(s => /\w/.test(s));
  }

  function stop() { au.pause(); au.onended = au.onerror = au.ontimeupdate = au.onpause = au.onplaying = au.onloadedmetadata = null; au.muted = false; taping = null; if (worker) worker.postMessage({ drop: true }); waiting = {}; note(''); drawHear(null); }

  // the first sound must start inside the tap itself, or phones refuse the ones that come after a download
  function wake() { au.src = HUSH; au.play().catch(() => {}); }
  function play(src, rate) {
    return new Promise((yes, no) => { halt = no; au.onended = yes; au.onerror = () => no(new Error('sound')); au.src = src; au.playbackRate = rate || +ls('rate', 1); au.play().catch(e => { if (e.name !== 'AbortError') no(e); }); });
  }

  /* reads the items in order, starting at `from`. `live` says whether this reading is still wanted, `mark` lights up an item,
     `end` runs after the last one and `instead` takes over from item i when the voice can't be used. */
  async function read(items, { from = 0, live, mark, end, instead }) {
    const v = chosen(), queue = items.flatMap((it, i) => phrases(it.text).map((text, k) => ({ text, i, first: k === 0 }))).filter(q => q.i >= from), made = []; let best = Infinity, paces = 0;
    const ahead = n => { for (let k = n; k < Math.min(n + 3, queue.length); k++) made[k] ||= make(v, queue[k].text); };
    wake(); const slow = setTimeout(() => live() && $('#vcNote')?.hidden !== false && note(`Getting ${v.name} ready\u2026`, 0, asks()), 700);
    const ready = await opening(v, queue); if (!live()) return clearTimeout(slow);
    if (skipped && !own()) { clearTimeout(slow); return instead(from); }
    ready.forEach((r, k) => { made[k] = r; }); ahead(ready.length);      // the voice gets itself ready while its opening plays
    const smaller = i => { stop(); draw(); return read(items, { from: i, live, mark, end, instead }); };
    for (let n = 0; n < queue.length; n++) {
      let url = '';
      try {
        ahead(Math.max(n, ready.length)); const { sound, pace, type } = await made[n]; made[n] = null; clearTimeout(slow); if (!live()) return;
        if (pace) { best = Math.min(best, pace); paces++; } if (paces === 3 && best > TOO_SLOW && !own() && v.set === 'human') { flag('voiceSlow', '1'); return smaller(queue[n].i); }
        if (!type) note(''); else if (!n && $('#vcNote')?.textContent.startsWith('Getting ' + v.name + ' ready')) note(''); if (queue[n].first) mark(items[queue[n].i]);
        url = URL.createObjectURL(new Blob([sound], { type: type || 'audio/wav' })); await play(url);
      } catch (e) {
        clearTimeout(slow); if (!live()) return;
        stop();
        if (e.name === 'NotAllowedError') { note('The voice is ready. Tap Listen again to hear it.', 6000); stopSpeech(true); return; }
        if (e.message === 'skipped') return instead(queue[n].i);
        console.warn('Reading voice:', e);
        if (!own() && v.set === 'human' && e.message !== 'sound') { backup = true; return smaller(queue[n].i); }
        if (instead(queue[n].i) !== false) note(`${v.name} isn\u2019t available right now, so this is your device\u2019s own voice.`, 6000); return;
      } finally { if (url) URL.revokeObjectURL(url); }
      if (!live()) return;
    }
    clearTimeout(slow); end();
  }

  /* ---------- recordings of real people ----------
     One sound file for each chapter, streamed from where it is published, so nothing is stored here and nothing is paid for.
     The first reader of a translation is the usual one; `tape-<translation>` keeps another pick, or 'app' for the app's voice.
     voices/v1/times/<id>.json says when each verse begins, {"GEN 1": [seconds of verse 1, of verse 2, ...]}, so the page can
     follow along. Without it the recording still plays. */
  const CODES = 'GEN EXO LEV NUM DEU JOS JDG RUT 1SA 2SA 1KI 2KI 1CH 2CH EZR NEH EST JOB PSA PRO ECC SNG ISA JER LAM EZK DAN HOS JOL AMO OBA JON MIC NAM HAB ZEP HAG ZEC MAL MAT MRK LUK JHN ACT ROM 1CO 2CO GAL EPH PHP COL 1TH 2TH 1TI 2TI TIT PHM HEB JAS 1PE 2PE 1JN 2JN 3JN JUD REV'.split(' ');
  const three = n => String(n).padStart(3, '0');
  const TAPES = { KJV: { bible: 'King James Version', usual: 'app', readers: [      // LibriVox put several chapters in each file, so its times say where a chapter is: [file, end, title, verse 1, ...]
    { id: 'armenta', by: 'Michael Armenta', part: n => `https://archive.org/download/bible_kjv_complete_2001_librivox/bible_${three(n)}_kjv_64kb.mp3` },
  ] }, BSB: { bible: 'Berean Standard Bible', readers: [
    { id: 'souer', by: 'Bob Souer', src: (b, c) => `https://openbible.com/audio/souer/BSB_${three(b + 1).slice(1)}_${CODES[b] === 'TIT' ? 'Tts' : CODES[b].toLowerCase().replace(/[a-z]/, x => x.toUpperCase())}_${three(c)}.mp3` },
    { id: 'hays', by: 'Barry Hays', src: (b, c) => `https://archive.org/download/cover-to-cover-audio-bsb-hays/${CODES[b]}_${three(c)}.mp3` },
  ] } };
  const times = {}, timesOf = id => times[id] ||= fetch(START.replace('start/', `times/${id}.json`)).then(r => r.ok ? r.json() : {}).catch(() => { delete times[id]; return {}; });
  const readerOf = id => ls('tape-' + id, TAPES[id].usual || TAPES[id].readers[0].id);
  // the recordings of a chapter, the chosen reader first (`book` counts from 0), or null if there are none or they would rather have the app's voice
  function tape(id, book, chapter) {
    const pick = TAPES[id] && readerOf(id); if (!pick || pick === 'app' || !CODES[book]) return null;
    return [...TAPES[id].readers].sort((a, b) => (b.id === pick) - (a.id === pick)).map(r => ({ ...r, src: r.src?.(book, chapter), key: `${CODES[book]} ${chapter}` }));
  }
  let taping = null;                                        // the recording being played, so a new speed reaches it at once
  function playTape([t, ...others], items, { live, mark, end, instead }) {
    let at = 0, heard = false, starts = null, stuck = 0, from = 0, to = Infinity, begun = false;      // not begun: only the silence that keeps the tap alive is playing
    const over = i => { clearTimeout(stuck); au.ontimeupdate = au.onloadedmetadata = null; au.muted = false; taping = null; if (live()) { au.pause(); au.onended = au.onerror = null; note(''); i < 0 ? end() : !heard && others.length ? playTape(others, items, { live, mark, end, instead }) : instead(i); } };
    const wait = ms => { clearTimeout(stuck); stuck = setTimeout(() => over(at), ms); };      // the internet is too slow or the Archive is down: the app's voice goes on from here
    taping = t; au.onended = () => begun && over(-1); au.onerror = () => begun && over(at);
    au.ontimeupdate = () => {
      if (!live()) return over(-1); if (!begun) return;
      if (au.currentTime < from - 1) return;                   // still on its way to the chapter
      au.muted = false; if (au.currentTime >= to) return over(-1);
      if (au.currentTime > from) { heard = true; wait(20000); }
      if (!starts) return; let i = 0; while (i < starts.length && au.currentTime >= starts[i]) i++;
      if (i !== at && items[i]) mark(items[at = i]);
    };
    au.onpause = () => clearTimeout(stuck);                  // paused from the phone's lock screen, not stuck
    au.onplaying = () => { if (taping === t && begun) { wait(20000); note(`Read by ${t.by}`, 4000); } };
    const begin = () => { begun = true; au.src = t.src; au.playbackRate = +ls('rate', 1); if (from) { au.muted = true; au.onloadedmetadata = () => { if (Math.abs(au.currentTime - from) > 1) au.currentTime = from; }; }
      au.play().catch(e => { if (e.name !== 'NotAllowedError' || !live()) return; clearTimeout(stuck); stopSpeech(); note('Tap Listen again to hear it.', 6000); }); };
    wait(8000); if (t.part) wake();
    timesOf(t.id).then(all => {
      const mine = all[t.key]; if (!live() || taping !== t) return;
      if (!t.part) { starts = mine || null; return; }
      if (!mine) return over(0);
      let file; [file, to, from, ...starts] = mine; t = taping = { ...t, src: t.part(file) + `#t=${from}` }; begin();
    });
    if (!t.part) begin();
    setTimeout(() => live() && taping === t && !heard && note(`Getting ${t.by}\u2019s recording\u2026`), 900);
  }
  $('#rate').addEventListener('change', e => { if (taping) au.playbackRate = +e.target.value; });

  /* For listening together (listen.js): a piece of text made ready now, to be started later at an exact moment, always at the
     usual speed so that nobody runs ahead. play() gives true once it has been read to the end. */
  async function piece(text) {
    const v = chosen();
    if (v) try {
      const made = await Promise.all(phrases(text).map(t => make(v, t))), urls = made.map(({ sound }) => URL.createObjectURL(new Blob([sound], { type: 'audio/wav' }))); note('');
      return { free: () => urls.forEach(u => URL.revokeObjectURL(u)), async play(live) { for (const u of urls) { if (!live()) return false; await play(u, 1); } return live(); } };
    } catch (e) {
      if (e.message === 'skipped' || e.message === 'changed') return piece(text);
      if (!own() && v.set === 'human' && !backup) { backup = true; quit('smaller'); return piece(text); }
      console.warn('Reading voice:', e);
    }
    return { play: live => new Promise((yes, no) => {
      if (!syn) return no(new Error('no voice'));
      const u = new SpeechSynthesisUtterance(text), d = deviceVoice(); if (d) u.voice = d;
      u.onend = () => yes(live()); u.onerror = e => e.error === 'not-allowed' ? no(Object.assign(new Error(e.error), { name: 'NotAllowedError' })) : yes(live()); syn.speak(u);
    }) };
  }
  function hush() { au.pause(); au.onended = au.onerror = null; if (syn) syn.cancel(); }      // silence, but keep making what was asked for

  /* ---------- choosing a voice ---------- */
  const TEXT = 'The LORD is my shepherd; I shall not want. He maketh me to lie down in green pastures: he leadeth me beside the still waters.';
  const HEAR = '<svg class="ic" aria-hidden="true"><use href="#i-play"/></svg> <span>Hear</span>';
  let hearing = null;
  const label = () => { const v = chosen(), s = ls('voice', ''); return v ? v.name : s && !s.startsWith('app:') ? s : 'Your device\u2019s voice'; };
  function drawHear(id) {
    hearing = id;
    document.querySelectorAll('[data-hear]').forEach(b => { const on = b.dataset.hear === id; b.innerHTML = on ? HEAR.replace('play', 'stop').replace('Hear', 'Stop') : HEAR; });
  }
  function hear(id) {
    const again = hearing === id; stopSpeech(); if (again) return;
    drawHear(id);
    const over = () => { if (hearing === id) drawHear(null); };
    if (id === 'device') {
      const u = new SpeechSynthesisUtterance(TEXT), d = syn.getVoices().find(x => x.name === $('#voice').value); if (d) { u.voice = d; u.lang = d.lang; }
      u.rate = +ls('rate', 1); u.onend = u.onerror = over; syn.speak(u);
    } else play(`/static/voices/${id}.mp3`).then(over, () => { over(); note('That sample couldn\u2019t play. Try again in a moment.', 5000); });
  }
  function draw() {
    $('#vcOpen').textContent = label(); const box = $('#vcBox'); if (!box) return;
    const now = chosen(); box.querySelectorAll('input[name=vc]').forEach(r => { r.checked = now ? r.value === now.id : r.value === 'device'; });
  }
  function open() {
    let box = $('#vcBox');
    if (!box) {
      box = document.createElement('dialog'); box.id = 'vcBox'; box.setAttribute('aria-labelledby', 'vcTitle');
      const row = (id, name, about, extra = '') => `<div class="vcRow"><label><input type="radio" name="vc" value="${id}"><span><b>${name}</b><small>${about}</small></span></label><button type="button" data-hear="${id}" aria-label="Hear ${name}"></button>${extra}</div>`;
      box.innerHTML = `<div class="vcTop"><h2 id="vcTitle">Choose a voice</h2><button type="button" data-vc="close" aria-label="Close">\u00d7</button></div>
        <h3>Real people</h3><p>Recordings of whole Bibles. Everything else uses the voice you choose below.</p>${Object.entries(TAPES).map(([id, t]) => `<div class="vcRow vcTape"><label for="tape-${id}"><b>${t.bible}</b></label><select id="tape-${id}" data-tape="${id}">${t.readers.map(r => `<option value="${r.id}">${r.by}</option>`).join('')}<option value="app">The voice below</option></select></div>`).join('')}
        ${able ? SETS.map(([set, title, about]) => `<h3>${title}</h3><p>${about}</p>` + LIST.filter(v => v.set === set).map(v => row(v.id, v.name, v.about)).join('')).join('') : ''}
        ${syn ? '<h3>On this device</h3>' + row('device', 'Your device\u2019s voice', 'Choose from the ones already on it', '<select id="voice" aria-label="Voice on this device"></select>') : ''}
        ${able ? '' : '<p>More voices are available in newer browsers.</p>'}
        <button type="button" class="primary" data-vc="close">Done</button>
        ${able ? '<p class="vcBy">Recordings: in the public domain, published by the <a href="https://bereanbible.com/audio/" target="_blank" rel="noopener">Berean Bible</a> and <a href="https://librivox.org" target="_blank" rel="noopener">LibriVox</a>. Every voice below them is a computer voice, not a person. More human: <a href="https://huggingface.co/Supertone/supertonic-2/blob/main/LICENSE" target="_blank" rel="noopener">Supertonic by Supertone (OpenRAIL-M licence and its use limits)</a>. Smaller: made from recordings in the <a href="https://datashare.ed.ac.uk/handle/10283/3443" target="_blank" rel="noopener">VCTK Corpus</a> (University of Edinburgh, <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noopener">CC BY 4.0</a>), with <a href="https://github.com/Jneal005/Bible-App/tree/main/voices" target="_blank" rel="noopener">Piper and other free software</a>.</p>' : ''}`;
      document.body.append(box); fillVoices(); drawHear(null);
      box.addEventListener('click', e => {
        const b = e.target.closest('[data-hear]'); if (b) return hear(b.dataset.hear);
        if (e.target === box || e.target.closest('[data-vc=close]')) box.close();
      });
      box.querySelectorAll('[data-tape]').forEach(s => { s.value = readerOf(s.dataset.tape); });
      box.addEventListener('change', e => {
        if (e.target.dataset.tape) return lset('tape-' + e.target.dataset.tape, e.target.value);
        skipped = false; quit('changed');
        if (e.target.name === 'vc') lset('voice', e.target.value === 'device' ? $('#voice').value : 'app:' + e.target.value);
        else if (e.target.id === 'voice') { stopSpeech(); lset('voice', e.target.value); }
        draw();
      });
      box.addEventListener('close', () => { if (hearing) stopSpeech(); });
    }
    stopSpeech(); draw(); box.showModal();
  }
  function fillVoices() {
    const s = $('#voice'); if (!s || !syn) return;
    s.innerHTML = '<option value="">Usual voice</option>' + syn.getVoices().filter(v => /^en/i.test(v.lang)).map(v => `<option>${esc(v.name)}</option>`).join('');
    const c = ls('voice', ''); s.value = c.startsWith('app:') ? '' : c; if (s.selectedIndex < 0) s.value = '';
  }
  // the device's voice: the one picked, or, when nobody picked it, a man's voice if there is one to tell by name
  function deviceVoice() {
    const all = syn.getVoices(), c = ls('voice', ''); if (own() && !c.startsWith('app:')) return all.find(x => x.name === c);
    return all.find(x => /^en/i.test(x.lang) && /\b(Daniel|David|Alex|Aaron|Arthur|Fred|Guy|Mark|James|George|Ryan|Male)\b/i.test(x.name));
  }
  if (syn) syn.onvoiceschanged = fillVoices;
  document.addEventListener('click', e => { if (e.target.closest('[data-voices]')) { e.preventDefault(); settings(false); menu(false); open(); } });
  draw();
  return { tape, playTape, chosen, read, stop, note, open, deviceVoice, piece, hush, wake() { wake(); if (syn && !chosen()) syn.speak(new SpeechSynthesisUtterance('')); } };
})();
