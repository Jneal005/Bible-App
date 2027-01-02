/* Accounts: the sign-in page, and keeping this browser's journal, highlights, notes, reading progress, saved verses
   and previous questions in step with the account. Everything still lives in the browser first, so the app works offline and signed out.

   How keeping in step works: after each sync we remember a fingerprint of every item (syncBase). Next time, an item
   whose fingerprint changed is sent, and one that is gone is sent as deleted. The server answers with whatever this
   browser hasn't seen. */
const AC = { on: false, known: false, user: null, email: '', step: 'email', msg: '', busy: false, state: '', timer: 0, last: 0 };
const KINDS = ['journal', 'highlights', 'saved', 'asked', 'notes', 'chapters', 'days', 'plans', 'memory'], BATCH = 200;

function kept() { return `<span data-kept>${AC.user ? 'your account' : 'this browser'}</span>`; }
function drawAccountLabels() {
  document.querySelectorAll('[data-kept]').forEach(e => e.textContent = AC.user ? 'your account' : 'this browser');
  document.querySelectorAll('[data-acct]').forEach(e => e.hidden = !AC.on);
  document.querySelectorAll('[data-acct-label]').forEach(e => e.textContent = AC.user ? 'Account' : 'Sign in');
}

/* ---------- reading and writing what this browser holds ---------- */
const finger = v => {                                    // a short fingerprint of an item (cyrb53)
  const s = JSON.stringify(v); let a = 0xdeadbeef, b = 0x41c6ce57;
  for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); a = Math.imul(a ^ c, 2654435761); b = Math.imul(b ^ c, 1597334677); }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909); b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
  return (4294967296 * (2097151 & b) + (a >>> 0)).toString(36);
};
const asList = k => k === 'saved';                       // saved verses are a list; the others are already key -> item
function held(kind) {                                    // throws on unreadable data: better no sync than a sync that thinks it was all deleted
  const raw = JSON.parse(localStorage.getItem(kind) || (asList(kind) ? '[]' : '{}'));
  return asList(kind) ? Object.fromEntries(raw.map(v => [v.reference, v])) : raw;
}
const hold = (kind, items) => localStorage.setItem(kind, JSON.stringify(asList(kind) ? Object.values(items) : items));
const heldAll = () => Object.fromEntries(KINDS.map(k => [k, held(k)]));
const baseOf = () => { try { return JSON.parse(localStorage.getItem('syncBase')); } catch (e) { return null; } };
const clearHeld = () => ['syncBase', ...KINDS].forEach(k => localStorage.removeItem(k));

/* ---------- keeping in step ---------- */
function touched() { if (!AC.user) return; clearTimeout(AC.timer); AC.timer = setTimeout(() => syncNow().catch(() => {}), 1500); }

function syncNow() { return navigator.locks ? navigator.locks.request('bible-sync', syncOnce) : (AC.chain = (AC.chain || Promise.resolve()).catch(() => {}).then(syncOnce)); }

async function syncOnce() {
  if (!AC.user) return;
  clearTimeout(AC.timer); setState('Saving\u2026');
  try {
    let base = baseOf();
    if (base && base.uid !== AC.user.id) {               // this browser last belonged to another account
      if (base.email !== AC.user.email) clearHeld();     // someone else's things must not end up in this one
      base = null;
    }
    base = base || { uid: AC.user.id, email: AC.user.email, cursor: 0, seen: {} };
    if (base.kinds !== KINDS.length) { base.cursor = 0; base.kinds = KINDS.length; }      // an older page passed over the kinds it didn't know: ask for everything once
    const now = heldAll(), changes = [], sent = {};
    for (const kind of KINDS) for (const key in now[kind]) {
      const id = kind + '|' + key, f = sent[id] = finger(now[kind][key]);
      if (base.seen[id] !== f) changes.push({ kind, key, value: now[kind][key], first: !(id in base.seen) });
    }
    for (const id in base.seen) if (!(id in sent)) { const i = id.indexOf('|'); changes.push({ kind: id.slice(0, i), key: id.slice(i + 1), value: null, first: false }); }
    let news = false;
    do {
      const r = await api('/api/account/sync', { method: 'POST', body: JSON.stringify({ cursor: base.cursor, changes: changes.splice(0, BATCH) }) });
      if (r.user_id !== base.uid) throw new Error('This browser is now signed in to a different account. Please reload the page.');
      news = takeIn(r.items, sent, base, new Set(changes.map(c => c.kind + '|' + c.key))) || news;
      base.cursor = r.cursor; localStorage.setItem('syncBase', JSON.stringify(base));
    } while (changes.length);
    AC.last = Date.now(); setState('Everything is saved to your account.');
    if (news) redraw();
  } catch (err) {
    if (err.status === 401) { AC.user = null; AC.step = 'email'; AC.msg = 'You have been signed out. Sign in again to keep saving to your account.'; drawAccountLabels(); drawAccount(); }
    else setState(err.name === 'QuotaExceededError' ? 'This browser is out of storage space, so it can\u2019t hold everything in your account.' : 'Not saved to your account yet. It will try again by itself.');
    throw err;
  }
}
function takeIn(items, sent, base, waiting) {            // apply the server's answer, leaving alone anything edited meanwhile or still waiting to be sent
  const now = heldAll(), dirty = new Set();
  for (const { kind, key, value } of items) {
    if (!KINDS.includes(kind)) continue;
    const id = kind + '|' + key, mine = now[kind][key], f = mine === undefined ? undefined : finger(mine);
    if (f !== sent[id] || waiting.has(id)) continue;
    if (value === null) { if (mine !== undefined) { delete now[kind][key]; dirty.add(kind); } delete base.seen[id]; delete sent[id]; continue; }
    const g = finger(value);
    if (g !== f) { now[kind][key] = value; dirty.add(kind); }
    base.seen[id] = sent[id] = g;
  }
  dirty.forEach(k => hold(k, now[k]));
  return dirty.size > 0;
}
function redraw() {                                      // show what arrived from another device, but never wipe something half-typed
  const typing = [...document.querySelectorAll('.qb textarea, [data-tagin]')].some(t => t.offsetParent && t.value !== t.defaultValue);
  if (!$('#journal').hidden && !typing) showJournal();
  if (!$('#ask').hidden) drawAsked();
  drawSaved(); STUDY.redraw();
  if (current) document.querySelectorAll('.reader p[data-v]').forEach(p => { const c = hlClass(current.book, current.chapter, +p.dataset.v); COLORS.forEach(x => p.classList.toggle('hc-' + x, c === 'hc-' + x)); });
}
document.addEventListener('visibilitychange', () => { if (AC.user && (document.hidden ? AC.timer : Date.now() - AC.last > 6e4)) syncNow().catch(() => {}); });
window.addEventListener('online', () => { if (AC.user) syncNow().catch(() => {}); });

/* ---------- the account page ---------- */
const G = '<svg width="20" height="20" viewBox="0 0 48 48" aria-hidden="true" style="flex:none"><path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"/><path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"/><path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"/><path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"/></svg>';
function setState(t) { AC.state = t; const e = $('#acState'); if (e) e.innerHTML = stateHtml(t); }
const stateHtml = t => t.endsWith('\u2026') ? LOAD.html(t, 'line') : esc(t);
function drawAccount() {
  const box = $('#acBox'); if (!box) return;
  const note = AC.msg ? `<div class="note" role="status">${esc(AC.msg)}</div>` : '', off = AC.busy ? ' disabled' : '';
  if (!AC.on) { box.innerHTML = '<div class="card">Accounts are not switched on for this site yet. Your journal and highlights are kept in this browser.</div>'; return; }
  if (AC.user) {
    box.innerHTML = `<div class="card"><div class="qt">${esc(AC.user.name || AC.user.email)}</div>${AC.user.name ? `<div class="meta" style="margin:2px 0 0">${esc(AC.user.email)}</div>` : ''}
      <p id="acState" role="status">${stateHtml(AC.state)}</p><p class="meta">Your journal, highlights, notes, reading progress, saved verses and previous questions follow you to any device where you sign in.</p>
      <div class="row"><button type="button" class="primary" data-ac="out"${off}>Sign out</button><button type="button" data-ac="delete"${off}>Delete account</button></div>${note}</div>`;
  } else if (AC.step === 'code') {
    box.innerHTML = `<form class="card" id="acCode"><label class="qt" for="acC">Enter your code</label><div class="meta" style="margin:2px 0 14px">We sent it to ${esc(AC.email)}. It works for 5 minutes. If you can\u2019t find it, look in your spam folder.</div>
      <input type="text" id="acC" inputmode="numeric" autocomplete="one-time-code" maxlength="12" placeholder="123456" required>
      <div class="row" style="margin-top:14px"><button class="primary"${off}>Sign in</button><button type="button" data-ac="again"${off}>Send a new code</button><button type="button" data-ac="back"${off}>Use another email</button></div>${note}</form>`;
  } else {
    box.innerHTML = `<div class="card"><a class="btn acG" href="/api/account/google">${G}Continue with Google</a><div class="acOr">or</div>
      <form id="acEmail"><label class="qt" for="acE">Get a code by email</label><div class="meta" style="margin:2px 0 14px">No password needed. New here? This makes your account too.</div>
      <input type="email" id="acE" autocomplete="email" maxlength="254" placeholder="you@example.com" value="${esc(AC.email)}" required><button class="primary" style="margin-top:14px"${off}>Email me a code</button></form>${note}</div>
      <div class="hint">What you have already saved in this browser is added to your account when you sign in. Other visitors can\u2019t see it. It is stored in this site\u2019s database, which the person who runs the site looks after.</div>`;
  }
}
function showAccount() {
  const why = new URLSearchParams(location.search).get('signin');
  if (why) { AC.msg = why === 'unavailable' ? 'Google sign-in isn\u2019t available right now. You can use an email code instead.' : 'Google sign-in wasn\u2019t finished. Please try again, or use an email code.'; history.replaceState({}, '', '/?tab=account'); }
  drawAccount();
}
async function acTry(work) {                             // one thing at a time, and always say how it went
  if (AC.busy) return; AC.busy = true; AC.msg = ''; drawAccount();
  try { await work(); } catch (err) { AC.msg = err.message; }
  AC.busy = false; drawAccount(); $('#acC')?.focus();
}
const sendCode = () => api('/api/account/code', { method: 'POST', body: JSON.stringify({ email: AC.email }) });
function signedIn(user) { AC.user = user; AC.step = 'email'; AC.state = 'Saving\u2026'; drawAccountLabels(); syncNow().catch(() => {}); NT.owner(); FRIENDS.ready(); }
$('#acBox').addEventListener('submit', e => {
  e.preventDefault();
  if (e.target.id === 'acEmail') { AC.email = $('#acE').value.trim(); acTry(async () => { await sendCode(); AC.step = 'code'; }); }
  else { const code = $('#acC').value.replace(/\D/g, ''); acTry(async () => {
    if (code.length < 4) throw new Error('Please type the code from the email.');
    signedIn((await api('/api/account/verify', { method: 'POST', body: JSON.stringify({ email: AC.email, code }) })).user); }); }
});
$('#acBox').addEventListener('click', e => {
  const act = e.target.closest('[data-ac]')?.dataset.ac; if (!act) return;
  if (act === 'back') { AC.step = 'email'; AC.msg = ''; drawAccount(); }
  else if (act === 'again') acTry(async () => { await sendCode(); AC.msg = 'A new code is on its way.'; });
  else if (act === 'out') acTry(async () => {
    try { await syncNow(); } catch (err) { if (!AC.user) return; throw new Error('Your latest changes aren\u2019t saved to your account yet, so you are still signed in. Please try again in a minute.'); }
    await api('/api/account/signout', { method: 'POST' });
    clearHeld(); forgetAll(); leave('You are signed out. Your things are safe in your account and no longer on this device.');
  });
  else if (act === 'delete' && confirm('Delete your account and everything saved in it, including your friends? This can\u2019t be undone. What is on this device stays here.')) acTry(async () => {
    await api('/api/account', { method: 'DELETE' });
    localStorage.removeItem('syncBase'); leave('Your account and everything saved in it has been deleted.');
  });
});
function leave(msg) { clearTimeout(AC.timer); AC.user = null; AC.email = ''; AC.step = 'email'; AC.msg = msg; current = null; $('#log').innerHTML = ''; chat = []; drawAccountLabels(); redraw(); NT.owner(); FRIENDS.ready(); }

async function startAccount() {
  try { const r = await api('/api/account'); AC.on = r.enabled; AC.user = r.user; AC.known = true; } catch (err) { AC.known = true; FRIENDS.ready(); return; }   // unreachable: carry on as before
  drawAccountLabels(); if (!$('#account').hidden) drawAccount();
  if (AC.user) syncNow().catch(() => {});
  NT.owner(); FRIENDS.ready();
}
