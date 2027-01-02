/* Makes the app's own reading voices, on the visitor's device and away from the page so nothing freezes.
   The page (static/voices.js) sends { id, set, text, sid, lang, len, rest } and gets back a finished piece of sound.

   There are two sets of voices, each with its own model: 'light' (Piper, 20 MB) and 'human' (Supertonic, 85 MB).
   A set is downloaded only when someone listens with one of its voices, and only one is held in memory at a time.

   The voice files are big, so they come from this project's public GitHub folder (voices/v1), not from the web host,
   whose free traffic would run out. They are checked against the fingerprints below and kept by the browser, so each
   device downloads them once. If a file changes, put it in a new folder (v2) and update VERSION and FILES. */
import * as ort from './ort.min.mjs';

const VERSION = 'v1', FROM = 'https://raw.githubusercontent.com/Jneal005/Bible-App/main/voices/' + VERSION + '/';
const FILES = {"runtime.wasm.gz": ["ff3ceb5edf9744c42bf1467c8fe7d23c42b571ab7ada82a0dcdbad635964c3f9", 3799557], "voices.onnx.gz": ["4db612c26c92dd6d2fbc186d305f4f2b8d87a527dbcfa15c4d8a4a40e7a2d993", 15680874], "phonemizer.js.gz": ["160407b7b569e16e88ec95515f1c4ff196277803f40642079f8a5734c95a28eb", 685813], "human-duration_predictor.onnx.gz": ["5869e0728a48f266a596c6434f96ce5459ddaf791c00b1380a37f3b78e689c2f", 1292554], "human-text_encoder.onnx.gz": ["8580e14411bc7e87c62fabb8e658f6824d50e0f2664846c763fe477b1fd86e9b", 25363051], "human-vector_estimator.onnx.gz": ["7ff2319da1877d38e7a60d12c683cc3e84688a2092e2ba02c7639400d8fb609f", 34283751], "human-vocoder.onnx.gz": ["d1f83c5bdd1c42b01cfd021051f4a02f186aad99ae97c45b4e82cf4a24dc049d", 19970735], "human-styles.bin.gz": ["81c54387aa378a9f74fa62fdbb7a025a63d5bd2a497b730f9f0dcb1cb5e2c25d", 485815], "human-letters.bin.gz": ["e3d140d995e3e9a7139b1bbf920f2a78dae08960dd410dc7b266a2d1b74e9d5b", 678]};      // name: [SHA-256, bytes]
const IDS = {"_":0,"^":1,"$":2," ":3,"!":4,"'":5,"(":6,")":7,",":8,"-":9,".":10,":":11,";":12,"?":13,"a":14,"b":15,"c":16,"d":17,"e":18,"f":19,"h":20,"i":21,"j":22,"k":23,"l":24,"m":25,"n":26,"o":27,"p":28,"q":29,"r":30,"s":31,"t":32,"u":33,"v":34,"w":35,"x":36,"y":37,"z":38,"æ":39,"ç":40,"ð":41,"ø":42,"ħ":43,"ŋ":44,"œ":45,"ǀ":46,"ǁ":47,"ǂ":48,"ǃ":49,"ɐ":50,"ɑ":51,"ɒ":52,"ɓ":53,"ɔ":54,"ɕ":55,"ɖ":56,"ɗ":57,"ɘ":58,"ə":59,"ɚ":60,"ɛ":61,"ɜ":62,"ɞ":63,"ɟ":64,"ɠ":65,"ɡ":66,"ɢ":67,"ɣ":68,"ɤ":69,"ɥ":70,"ɦ":71,"ɧ":72,"ɨ":73,"ɪ":74,"ɫ":75,"ɬ":76,"ɭ":77,"ɮ":78,"ɯ":79,"ɰ":80,"ɱ":81,"ɲ":82,"ɳ":83,"ɴ":84,"ɵ":85,"ɶ":86,"ɸ":87,"ɹ":88,"ɺ":89,"ɻ":90,"ɽ":91,"ɾ":92,"ʀ":93,"ʁ":94,"ʂ":95,"ʃ":96,"ʄ":97,"ʈ":98,"ʉ":99,"ʊ":100,"ʋ":101,"ʌ":102,"ʍ":103,"ʎ":104,"ʏ":105,"ʐ":106,"ʑ":107,"ʒ":108,"ʔ":109,"ʕ":110,"ʘ":111,"ʙ":112,"ʛ":113,"ʜ":114,"ʝ":115,"ʟ":116,"ʡ":117,"ʢ":118,"ʲ":119,"ˈ":120,"ˌ":121,"ː":122,"ˑ":123,"˞":124,"β":125,"θ":126,"χ":127,"ᵻ":128,"ⱱ":129,"0":130,"1":131,"2":132,"3":133,"4":134,"5":135,"6":136,"7":137,"8":138,"9":139,"̧":140,"̃":141,"̪":142,"̯":143,"̩":144,"ʰ":145,"ˤ":146,"ε":147,"↓":148,"#":149,"\"":150,"↑":151,"̺":152,"̻":153};      // the number the voice model uses for each speech sound
const SETS = {      // the files each set needs, besides the runtime they share
  light: ['voices.onnx.gz', 'phonemizer.js.gz'],
  human: ['duration_predictor.onnx', 'text_encoder.onnx', 'vector_estimator.onnx', 'vocoder.onnx', 'styles.bin', 'letters.bin'].map(f => `human-${f}.gz`),
};

/* ---------- getting the voice files, once ---------- */
let got = {}, need = 1;      // bytes so far, and bytes in all, for the set being fetched
const PART = 3e6, QUIET = 20000, TRIES = 5;      // bytes kept at a time, milliseconds without any before asking again, and how often
/* A download that is cut off, or left behind when the app is closed, goes on from the pieces already kept. */
async function file(name) {
  const [print, size] = FILES[name], url = FROM + name, store = await caches.open('voices-' + VERSION).catch(() => null), piece = k => `${url}?part=${k}`;
  const open = blob => new Response(blob.stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
  const old = store && await store.match(url), whole = old && await old.blob();
  if (whole?.size === size) { got[name] = size; return open(whole); }      // its fingerprint was checked before it was kept
  let parts = [], kept = 0, have = 0;
  const count = () => { got[name] = have; postMessage({ got: Object.values(got).reduce((a, b) => a + b) / need }); };
  const forget = async () => { for (let k = 0; k < kept; k++) await store.delete(piece(k)); parts = []; kept = have = 0; };
  for (let res; store && (res = await store.match(piece(kept))); kept++) { const b = await res.blob(); parts.push(b); have += b.size; }
  if (have) count();
  for (let tries = 0; have < size;) {
    let fresh = [], n = 0, timer = 0;
    const stop = new AbortController(), wait = () => { clearTimeout(timer); timer = setTimeout(() => stop.abort(new Error('download stalled')), QUIET); };
    const keep = async () => { if (!n) return; const b = new Blob(fresh); fresh = []; n = 0; parts.push(b); if (store) await store.put(piece(kept), new Response(b)).then(() => kept++, () => {}); };
    try {
      wait();
      const res = await fetch(url, { signal: stop.signal, headers: have && tries < TRIES - 1 ? { Range: `bytes=${have}-` } : {} });      // the last try asks for it all, as some older browsers can't ask for a part
      if (!res.ok) throw new Error('download ' + res.status);
      if (have && res.status !== 206) await forget();       // sent from the start again
      for (let r, reader = res.body.getReader(); !(r = await reader.read()).done;) { wait(); tries = 0; fresh.push(r.value); n += r.value.length; have += r.value.length; count(); if (n >= PART) await keep(); }
      if (have < size) throw new Error('download cut off');
    } catch (e) { if (++tries >= (have ? TRIES : 2)) throw e; await new Promise(y => setTimeout(y, 1000 * tries)); }
    finally { clearTimeout(timer); await keep(); }
  }
  const blob = new Blob(parts), hash = [...new Uint8Array(await crypto.subtle.digest('SHA-256', await blob.arrayBuffer()))].map(b => b.toString(16).padStart(2, '0')).join('');
  const good = blob.size === size && hash === print;
  if (good && store) await store.put(url, new Response(blob)).catch(() => {});      // no room: it still works this time
  await forget(); if (!good) throw new Error('damaged ' + name);
  return open(blob);
}
let set = '', engine = null, runtime = null;
const start = model => ort.InferenceSession.create(new Uint8Array(model));
async function load(want) {
  if (set === want && engine) return engine;
  if (engine) for (const s of (await engine).sessions) await s.release();      // two models at once is too much for a phone
  set = want; got = {}; need = ['runtime.wasm.gz', ...SETS[want]].reduce((n, f) => n + FILES[f][1], 0);
  engine = (async () => {
    const [wasm, ...files] = await Promise.all([runtime || file('runtime.wasm.gz'), ...SETS[want].map(file)]);
    postMessage({ starting: true });                         // downloaded; from here a small device could run out of memory
    if (!runtime) { runtime = wasm; ort.env.wasm.numThreads = 1; ort.env.wasm.wasmBinary = wasm; ort.env.logLevel = 'error'; }
    if (want === 'light') {
      const url = URL.createObjectURL(new Blob([files[1]], { type: 'text/javascript' }));
      const [{ phonemize }, session] = [await import(url), await start(files[0])];
      return { say: j => light(j, session, phonemize), sessions: [session] };
    }
    const sessions = []; for (const f of files.slice(0, 4)) sessions.push(await start(f));
    return { say: j => human(j, sessions, new Float32Array(files[4], 48), new Int32Array(files[5])), sessions };
  })();
  try { return await engine; } catch (e) { engine = null; throw e; }
}

/* ---------- words to sounds ---------- */
// old spellings that would be said wrongly, written the way they sound
const SAY = [[/\bshew/g, 'show'], [/\bShew/g, 'Show'], [/\bsaith\b/gi, 'seth'], [/\bdoeth\b/gi, 'dooeth'], [/\bseeth\b/gi, 'see eth'], [/\bJob\b/g, 'Jobe'], [/\bPhilemon\b/g, 'Phileemon'],
  [/\b1 (?=[A-Z])/g, 'First '], [/\b2 (?=[A-Z])/g, 'Second '], [/\b3 (?=[A-Z])/g, 'Third '], [/(\d):(\d)/g, '$1 $2'], [/(\d)[-\u2013](\d)/g, '$1 to $2'], [/[\u2018\u2019]/g, "'"], [/[\u201c\u201d"()\[\]]/g, ' '], [/\s*[\u2014\u2013]\s*/g, ', ']];
const respell = text => SAY.reduce((t, [from, to]) => t.replace(from, to), text);
async function sounds(text, lang, phonemize) {
  text = respell(text);
  let out = '';
  for (const [, words, mark] of text.matchAll(/([^,;:.?!]+)([,;:.?!]*)/g)) {
    const said = words.trim() && (await phonemize(words.trim(), lang)).join(' ');
    if (said) out += (out && ' ') + said + (mark[0] || '');
  }
  const ids = [IDS['^'], IDS._];
  out = out.replace(/\u027e/g, 't');                     // the American soft t in "waters" came out as "warrows"
  for (const ch of out.normalize('NFD')) if (ch in IDS) ids.push(IDS[ch], IDS._);
  return out ? [...ids, IDS.$] : null;
}

/* ---------- sounds to a voice ---------- */
function wav(a, rest, RATE) {                                  // a sound file, with a short rest after it
  const n = a.length + Math.round(rest * RATE), d = new DataView(new ArrayBuffer(44 + n * 2));
  const word = (at, s) => [...s].forEach((c, i) => d.setUint8(at + i, c.charCodeAt(0)));
  word(0, 'RIFF'); d.setUint32(4, 36 + n * 2, true); word(8, 'WAVEfmt '); d.setUint32(16, 16, true); d.setUint16(20, 1, true); d.setUint16(22, 1, true);
  d.setUint32(24, RATE, true); d.setUint32(28, RATE * 2, true); d.setUint16(32, 2, true); d.setUint16(34, 16, true); word(36, 'data'); d.setUint32(40, n * 2, true);
  let top = .05; for (const x of a) top = Math.max(top, Math.abs(x));
  for (let i = 0; i < a.length; i++) d.setInt16(44 + i * 2, a[i] / top * 29000, true);      // every voice equally loud
  return d.buffer;
}
const RATE = { light: 22050, human: 44100 };
async function light({ text, sid, lang, len, rest }, session, phonemize) {
  const ids = await sounds(text, lang, phonemize);
  if (!ids) return wav([], rest, RATE.light);
  const big = v => new ort.Tensor('int64', BigInt64Array.from(v, BigInt), v === ids ? [1, v.length] : [1]);
  const out = await session.run({ input: big(ids), input_lengths: big([ids.length]), sid: big([sid]), scales: new ort.Tensor('float32', [.5, len, .6], [3]) });
  return wav(out[session.outputNames[0]].data, rest, RATE.light);
}

// Supertonic works from the letters themselves: it guesses how long the words take, then clears noise into speech in STEPS passes
const STEPS = 5, VOICES = 10, LOOK = [50, 256], PACE = [8, 16], CHUNK = 3072, DEPTH = 144;      // sizes fixed by the model
async function human({ text, sid, len, rest }, [duration, encoder, estimator, vocoder], styles, letters) {
  text = respell(text).replace(/\b[A-Z]{2,}\b/g, w => w[0] + w.slice(1).toLowerCase()).normalize('NFKD').replace(/\s+(?=[,.;:!?])/g, '').replace(/\s+/g, ' ').trim();
  if (!/\w/.test(text)) return wav([], rest, RATE.human);
  if (!/[.!?;:,']$/.test(text)) text += '.';
  const ids = Array.from(`<en>${text}</en>`, c => letters[c.codePointAt(0)] ?? -1).filter(i => i >= 0), n = ids.length;
  const T = (data, ...dims) => new ort.Tensor('float32', data, dims), size = LOOK[0] * LOOK[1], small = PACE[0] * PACE[1];
  const text_ids = new ort.Tensor('int64', BigInt64Array.from(ids, BigInt), [1, n]), text_mask = T(new Float32Array(n).fill(1), 1, 1, n);
  const style_ttl = T(styles.slice(sid * size, (sid + 1) * size), 1, ...LOOK), style_dp = T(styles.slice(VOICES * size + sid * small, VOICES * size + (sid + 1) * small), 1, ...PACE);
  const seconds = (await duration.run({ text_ids, style_dp, text_mask })).duration.data[0] * len, { text_emb } = await encoder.run({ text_ids, style_ttl, text_mask });
  const parts = Math.ceil(seconds * RATE.human / CHUNK), latent_mask = T(new Float32Array(parts).fill(1), 1, 1, parts);
  let x = T(Float32Array.from({ length: DEPTH * parts }, () => Math.sqrt(-2 * Math.log(1 - Math.random())) * Math.cos(2 * Math.PI * Math.random())), 1, DEPTH, parts);
  for (let k = 0; k < STEPS; k++) x = (await estimator.run({ noisy_latent: x, text_emb, style_ttl, latent_mask, text_mask, current_step: T([k], 1), total_step: T([STEPS], 1) })).denoised_latent;
  return wav((await vocoder.run({ latent: x })).wav_tts.data.slice(0, Math.round(seconds * RATE.human)), rest, RATE.human);
}

let jobs = [], busy = false;
onmessage = async ({ data }) => {
  if (data.drop) jobs = []; else jobs.push(data);       // drop: the reader stopped, so forget what was waiting
  if (busy) return;
  busy = true;
  for (let j; (j = jobs.shift());) {
    try {
      const voice = await load(j.set), t = performance.now(), sound = await voice.say(j), rate = new DataView(sound).getUint32(28, true);
      postMessage({ id: j.id, sound, pace: (performance.now() - t) / 1000 / ((sound.byteLength - 44) / rate - j.rest) }, [sound]);      // seconds of work for each second of speech
    }
    catch (e) { postMessage({ id: j.id, error: String(e && e.message || e) }); }
  }
  busy = false;
};
