/* Makes the spare voice, on the visitor's device and away from the page so nothing freezes. The page (static/spare.js) sends
   { id, set, text, sid, len, rest } and gets back a finished piece of sound. The model is Supertonic, 85 MB, downloaded only when
   something has to be read that no real person has recorded.

   The files are big, so they come from this project's public GitHub folder (voices/v1), not from the web host, whose free
   traffic would run out. They are checked against the fingerprints below and kept by the browser, so each device downloads
   them once. If a file changes, put it in a new folder (v2) and update VERSION and FILES. */
import * as ort from './ort.min.mjs';

const VERSION = 'v1', FROM = 'https://raw.githubusercontent.com/Jneal005/Bible-App/main/voices/' + VERSION + '/';
const FILES = {"runtime.wasm.gz": ["ff3ceb5edf9744c42bf1467c8fe7d23c42b571ab7ada82a0dcdbad635964c3f9", 3799557], "human-duration_predictor.onnx.gz": ["5869e0728a48f266a596c6434f96ce5459ddaf791c00b1380a37f3b78e689c2f", 1292554], "human-text_encoder.onnx.gz": ["8580e14411bc7e87c62fabb8e658f6824d50e0f2664846c763fe477b1fd86e9b", 25363051], "human-vector_estimator.onnx.gz": ["7ff2319da1877d38e7a60d12c683cc3e84688a2092e2ba02c7639400d8fb609f", 34283751], "human-vocoder.onnx.gz": ["d1f83c5bdd1c42b01cfd021051f4a02f186aad99ae97c45b4e82cf4a24dc049d", 19970735], "human-styles.bin.gz": ["81c54387aa378a9f74fa62fdbb7a025a63d5bd2a497b730f9f0dcb1cb5e2c25d", 485815], "human-letters.bin.gz": ["e3d140d995e3e9a7139b1bbf920f2a78dae08960dd410dc7b266a2d1b74e9d5b", 678]};      // name: [SHA-256, bytes]
const SETS = {      // the files each set needs, besides the runtime they share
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
const RATE = { human: 44100 };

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
