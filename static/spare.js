/* The spare voice: Storyteller, a computer voice made on the visitor's device by static/voices/worker.js. It reads only what no
   real person has recorded, or when a recording can't be reached. Real readers are in voices.js, which comes first.
   Its files are big (85 MB, once), see voices/README.md. */
const SPARE = (() => {
  const v = { id: 'storyteller', name: 'Storyteller', set: 'human', sid: 9, len: 1.05, rest: .3 };
  const able = 'DecompressionStream' in window && 'caches' in window && 'WebAssembly' in window && !!(window.crypto && crypto.subtle);
  // `voiceTry` is set while it starts. Still there on the next visit, it means the page crashed, so that device goes without
  const flag = (k, x) => { try { x ? localStorage.setItem(k, x) : localStorage.removeItem(k); } catch (e) {} };
  const calm = () => { if (ls('voiceTry', '')) flag('voiceTry', ''); };
  if (ls('voiceTry', '')) { flag('voiceNone', '1'); calm(); }
  window.addEventListener('pagehide', calm); document.addEventListener('visibilitychange', () => document.hidden && calm());      // left normally, so not a crash
  const ready = () => able && !ls('voiceNone', ''), { note } = NV;

  let worker = null, waiting = {}, next = 0;
  function quit(why) { if (!worker) return; const w = waiting; waiting = {}; worker.terminate(); worker = null; calm(); note(''); for (const k in w) w[k].no(new Error(why)); }
  function start() {
    if (worker) return;
    worker = new Worker('/static/voices/worker.js', { type: 'module' });
    worker.onerror = () => quit('voice stopped');
    worker.onmessage = ({ data }) => {
      if (data.starting) return flag('voiceTry', '1');
      if ('got' in data) { if (Object.keys(waiting).length) note(data.got < 1 ? `Getting the voice for this, 85 MB once: ${Math.floor(data.got * 100)}%` : 'Almost ready\u2026'); return; }
      calm(); note('');
      const w = waiting[data.id]; delete waiting[data.id]; if (!w) return;
      data.error ? w.no(new Error(data.error)) : w.yes(data);
    };
  }
  const make = text => { const p = new Promise((yes, no) => { start(); waiting[++next] = { yes, no }; worker.postMessage({ id: next, set: v.set, text, sid: v.sid, len: v.len, rest: v.rest }); }); p.catch(() => {}); return p; };

  /* The opening of every KJV chapter (about 25 seconds) and the daily verses, already spoken by USUAL, so the first words come at
     once while the voice itself downloads or starts. voices/v1/start/<name>.clip is a line of JSON, [[phrase, bytes], ...],
     then those phrases as mp3s, one after another. A phrase is used only if its words are exactly the ones about to be read. */
  const START = 'https://raw.githubusercontent.com/Jneal005/Bible-App/main/voices/v1/start/';
  async function opening(queue) {
    const m = queue[0]?.i === 0 && queue[0].text.match(/^((?:\d )?[A-Z][A-Za-z ]+) (?:chapter (\d+)$|(\d+:\d+(?:-\d+)?)\. )/); if (!m) return [];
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

  function stop() { if (worker) worker.postMessage({ drop: true }); waiting = {}; }

  /* reads the items in order, starting at `from`. `live` says whether this reading is still wanted, `mark` lights up an item,
     `end` runs after the last one and `sorry` when this voice can't be used either. */
  async function read(items, { from = 0, live, mark, end, sorry }) {
    if (!ready()) return sorry();
    const queue = items.flatMap((it, i) => phrases(it.text).map((text, k) => ({ text, i, first: k === 0 }))).filter(q => q.i >= from), made = [];
    const ahead = n => { for (let k = n; k < Math.min(n + 3, queue.length); k++) made[k] ||= make(queue[k].text); };
    NV.wake(); const slow = setTimeout(() => live() && note('Getting the voice for this\u2026'), 700);
    const first = await opening(queue); if (!live()) return clearTimeout(slow);
    first.forEach((r, k) => { made[k] = r; }); ahead(first.length);      // the voice gets itself ready while its opening plays
    for (let n = 0; n < queue.length; n++) {
      let url = '';
      try {
        ahead(Math.max(n, first.length)); const { sound, type } = await made[n]; made[n] = null; clearTimeout(slow); if (!live()) return;
        if (!type || !n) note(''); if (queue[n].first) mark(items[queue[n].i]);
        url = URL.createObjectURL(new Blob([sound], { type: type || 'audio/wav' })); await NV.play(url);
      } catch (e) {
        clearTimeout(slow); if (!live()) return;
        if (e.name === 'NotAllowedError') { stopSpeech(); note('The voice is ready. Tap Listen again to hear it.', 6000); return; }
        console.warn('Spare voice:', e); return sorry();
      } finally { if (url) URL.revokeObjectURL(url); }
      if (!live()) return;
    }
    clearTimeout(slow); end();
  }

  /* one verse for listening together, made ready now and played later */
  async function piece(text) {
    if (!ready()) throw new Error('no voice');
    const made = await Promise.all(phrases(text).map(make)), urls = made.map(({ sound }) => URL.createObjectURL(new Blob([sound], { type: 'audio/wav' }))); note('');
    return { free: () => urls.forEach(u => URL.revokeObjectURL(u)), async play(live) { for (const u of urls) { if (!live()) return false; await NV.play(u, 1); } return live(); } };
  }
  return { ready, read, piece, stop };
})();
