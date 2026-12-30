/* Reading voices. Two kinds: the app's own voices, made on the visitor's device by static/voices/worker.js, and the ones
   the device already has. The "Choose a voice" window lists both, each with a Hear button; the choice stays in this browser
   as `voice`: 'app:<id>', the name of a device voice, or empty for the device's usual voice.

   Someone who has never chosen gets USUAL. It is a big download, so the first time they listen the device's own voice starts
   at once and USUAL takes over at the next verse after it is ready. A device that is too slow for it, is saving data, or
   crashed while starting it, stays with its own voice (`voiceWeak`); choosing an app voice by hand still works there.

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
  const USUAL = 'app:storyteller', TOO_SLOW = .8;           // seconds of work for each second of speech
  const flag = (k, v) => { try { localStorage.setItem(k, v); } catch (e) {} };      // lset needs account.js, which loads later
  const own = () => ls('voice', null) !== null;             // picked by hand, which always wins
  if (ls('voiceTry', '')) { flag('voiceTry', ''); if (!own()) flag('voiceWeak', '1'); }      // the last visit ended while it was starting
  window.addEventListener('pagehide', () => { if (ls('voiceTry', '')) flag('voiceTry', ''); });      // left normally, so it wasn't a crash
  const net = navigator.connection || {}, weak = () => !!ls('voiceWeak', '') || navigator.deviceMemory <= 2 || (!ls('voiceGot', '') && (net.saveData || net.type === 'cellular' || /2g|3g/.test(net.effectiveType)));
  const chosen = () => { const c = own() ? ls('voice', '') : weak() ? '' : USUAL; return able && LIST.find(v => 'app:' + v.id === c) || null; };
  const au = new Audio(), HUSH = 'data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAIlYAAESsAAACABAAZGF0YQAAAAA=';

  /* ---------- a line at the bottom while a voice downloads, or when it can't ---------- */
  let timer = 0;
  function note(text, ms, skip) {
    clearTimeout(timer); let n = $('#vcNote');
    if (!text) { if (n) n.hidden = true; return; }
    if (!n) { n = document.createElement('div'); n.id = 'vcNote'; n.setAttribute('role', 'status'); }
    ($('#vcBox[open]') || document.body).append(n);          // an open window would cover it
    if (!n.firstChild) n.innerHTML = '<span></span><button type="button">Not now</button>';
    if (n.firstChild.textContent !== text) n.firstChild.textContent = text;
    n.lastChild.hidden = !skip; n.lastChild.onclick = skip || null; n.hidden = false; if (ms) timer = setTimeout(() => note(''), ms);
  }

  /* ---------- the worker ---------- */
  let worker = null, waiting = {}, next = 0;
  function start() {
    if (worker) return;
    worker = new Worker('/static/voices/worker.js', { type: 'module' });
    const lost = () => { const w = waiting; waiting = {}; worker.terminate(); worker = null; for (const k in w) w[k].no(new Error('voice stopped')); };
    worker.onerror = lost;
    worker.onmessage = ({ data }) => {
      if (data.starting) { if (warming) flag('voiceTry', '1'); return; }
      if ('got' in data) { if (warming) { if (tts.on) note(data.got < 1 ? `Getting Storyteller, 85 MB once: ${Math.floor(data.got * 100)}%` : 'Storyteller is almost ready\u2026', 0, notNow); } else if (Object.keys(waiting).length) note(data.got < 1 ? `Getting this voice, once\u2026 ${Math.floor(data.got * 100)}%` : 'Almost ready\u2026'); return; }
      const w = waiting[data.id]; delete waiting[data.id]; if (!w) return;
      data.error ? w.no(new Error(data.error)) : w.yes(data);
    };
  }
  const make = (v, text, keep) => { const p = new Promise((yes, no) => { start(); waiting[++next] = { yes, no, keep }; worker.postMessage({ id: next, keep, set: v.set, text, sid: v.sid, lang: v.lang, len: v.len, rest: v.rest }); }); p.catch(() => {}); return p; };

  /* ---------- getting the usual voice while the device's own voice reads ---------- */
  let warming = false, ready = false;
  function warm() {                                          // true: start with the device's voice for now
    if (own() || ready || ls('voiceGot', '') || !chosen() || !syn || !syn.getVoices().length) return false;
    wake(); if (warming) return true;
    warming = true;
    make(chosen(), 'The LORD is my shepherd; I shall not want.', true).then(({ pace }) => {
      if (pace > TOO_SLOW) { flag('voiceWeak', '1'); worker.terminate(); worker = null; } else { ready = true; flag('voiceGot', '1'); }
    }, e => console.warn('Reading voice:', e)).then(() => { warming = false; flag('voiceTry', ''); note(''); draw(); });
    return true;
  }
  function quit() { if (!warming) return; warming = false; worker.terminate(); worker = null; waiting = {}; flag('voiceTry', ''); note(''); }
  function notNow() { quit(); lset('voice', ''); draw(); }

  // phrases of a comfortable length, so the first words come quickly and a stop never waits for a long verse
  function phrases(text) {
    const out = [];
    for (const s of text.match(/.+?(?:[.:;?!]+['"\u2019\u201d)]*(?=\s|$)|$)/gs) || []) {
      if (out.length && out[out.length - 1].length < 40) out[out.length - 1] += s; else out.push(s);
    }
    return out.flatMap(s => s.length > 200 ? s.match(/.{60,}?(?:,(?=\s)|$)|.+$/gs) : [s]).map(s => s.trim()).filter(s => /\w/.test(s));
  }

  function stop() { au.pause(); au.onended = au.onerror = null; if (worker) worker.postMessage({ drop: true }); for (const k in waiting) if (!waiting[k].keep) delete waiting[k]; note(''); drawHear(null); }

  // the first sound must start inside the tap itself, or phones refuse the ones that come after a download
  function wake() { au.src = HUSH; au.play().catch(() => {}); }
  function play(src) {
    return new Promise((yes, no) => { au.onended = yes; au.onerror = () => no(new Error('sound')); au.src = src; au.playbackRate = +ls('rate', 1); au.play().catch(e => { if (e.name !== 'AbortError') no(e); }); });
  }

  /* reads the items in order, starting at `from`. `live` says whether this reading is still wanted, `mark` lights up an item,
     `end` runs after the last one and `instead` takes over from item i when the voice can't be used. */
  async function read(items, { from = 0, live, mark, end, instead }) {
    const v = chosen(), queue = items.flatMap((it, i) => phrases(it.text).map((text, k) => ({ text, i, first: k === 0 }))).filter(q => q.i >= from), made = [];
    const ahead = n => { for (let k = n; k < Math.min(n + 3, queue.length); k++) made[k] ||= make(v, queue[k].text); };
    wake(); const slow = setTimeout(() => live() && $('#vcNote')?.hidden !== false && note(`Getting ${v.name} ready\u2026`), 700);
    for (let n = 0; n < queue.length; n++) {
      let url = '';
      try {
        ahead(n); const { sound } = await made[n]; made[n] = null; clearTimeout(slow); if (!live()) return;
        note(''); if (queue[n].first) mark(items[queue[n].i]);
        url = URL.createObjectURL(new Blob([sound], { type: 'audio/wav' })); await play(url);
      } catch (e) {
        clearTimeout(slow); if (!live()) return;
        stop();
        if (e.name === 'NotAllowedError') { note('The voice is ready. Tap Listen again to hear it.', 6000); stopSpeech(true); return; }
        console.warn('Reading voice:', e); instead(queue[n].i); note(`${v.name} isn\u2019t available right now, so this is your device\u2019s own voice.`, 6000); return;
      } finally { if (url) URL.revokeObjectURL(url); }
      if (!live()) return;
    }
    clearTimeout(slow); end();
  }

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
        ${able ? SETS.map(([set, title, about]) => `<h3>${title}</h3><p>${about}</p>` + LIST.filter(v => v.set === set).map(v => row(v.id, v.name, v.about)).join('')).join('') : ''}
        ${syn ? '<h3>On this device</h3>' + row('device', 'Your device\u2019s voice', 'Choose from the ones already on it', '<select id="voice" aria-label="Voice on this device"></select>') : ''}
        ${able ? '' : '<p>More voices are available in newer browsers.</p>'}
        <button type="button" class="primary" data-vc="close">Done</button>
        ${able ? '<p class="vcBy">All of these are computer voices, not people. More human: <a href="https://huggingface.co/Supertone/supertonic-2/blob/main/LICENSE" target="_blank" rel="noopener">Supertonic by Supertone (OpenRAIL-M licence and its use limits)</a>. Smaller: made from recordings in the <a href="https://datashare.ed.ac.uk/handle/10283/3443" target="_blank" rel="noopener">VCTK Corpus</a> (University of Edinburgh, <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noopener">CC BY 4.0</a>), with <a href="https://github.com/Jneal005/Bible-App/tree/main/voices" target="_blank" rel="noopener">Piper and other free software</a>.</p>' : ''}`;
      document.body.append(box); fillVoices(); drawHear(null);
      box.addEventListener('click', e => {
        const b = e.target.closest('[data-hear]'); if (b) return hear(b.dataset.hear);
        if (e.target === box || e.target.closest('[data-vc=close]')) box.close();
      });
      box.addEventListener('change', e => {
        quit();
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
  if (syn) syn.onvoiceschanged = fillVoices;
  document.addEventListener('click', e => { if (e.target.closest('[data-voices]')) { e.preventDefault(); settings(false); menu(false); open(); } });
  draw();
  return { chosen, read, stop, open, warm, ready: () => ready };
})();
