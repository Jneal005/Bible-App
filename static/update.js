/* App updates: the card on the account page, and the pop-up, that bring in the newest version of the site. An app opened from the Home
   Screen keeps the page it already has for as long as it stays open, so a new version isn't seen until the page loads again.
   The server writes its version into the page (<meta name="app-version">); a different answer from /api/version means
   there is something newer.

   The pop-up comes once for each version, to whoever has the app open, and only at a quiet moment (see `quiet`).
   "Later" keeps it away for LATER, even if more versions come out; the account page can still update at any time. */
const UPDATE = (() => {
  const mine = document.querySelector('meta[name=app-version]').content;
  let state = 'idle', asking = null;                       // idle, checking, latest, ready, updating, failed
  let fresh = false;                                       // this page was just loaded by the button
  const LATER = 4 * 36e5, EVERY = 5 * 6e4, IDLE = 10 * 6e4;      // ms: hush after "Later", between looks, and since the last touch before it stops looking
  let newest = mine, looked = Date.now(), touched = Date.now(), waiting = 0;

  const SAY = {
    idle: () => '', checking: () => 'Checking for updates\u2026', updating: () => 'Updating\u2026',
    latest: () => fresh ? 'Updated. You have the latest version.' : 'You have the latest version.',
    ready: () => 'A new version is ready.' + (typing() ? ' You have something half-written on another page. Finish it first, because updating clears it.' : ''),
    failed: () => 'Couldn\u2019t check for updates. Check your connection and try again.',
  };
  const typing = () => [...document.querySelectorAll('main textarea')].some(t => t.value.trim() && t.value !== t.defaultValue && !t.closest('#dbody'));      // a devotional is kept by keepAll

  function draw() {
    const b = $('#upBtn'), busy = state === 'checking' || state === 'updating';
    $('#upState').innerHTML = busy ? LOAD.html(SAY[state](), 'line') : SAY[state]();
    b.textContent = state === 'ready' || state === 'updating' ? 'Update now' : 'Check for updates';
    b.classList.toggle('primary', state === 'ready' || state === 'updating'); b.setAttribute('aria-disabled', busy);      // not disabled: that would drop the keyboard's place
  }
  function check() {
    if (state === 'updating') return;
    return asking = asking || (async () => {
      state = 'checking'; draw();
      try {
        const res = await fetch('/api/version', { cache: 'no-store' });
        if (!res.ok) throw new Error(res.status);
        found((await res.json()).version); state = newest === mine ? 'latest' : 'ready';
      } catch (err) { state = 'failed'; }
      asking = null; draw();
    })();
  }
  function update() {                                      // load the page again, and come back to the same place
    state = 'updating'; draw(); keepAll(); keepSpot();
    if (!$('#read').hidden) history.replaceState({}, '', location.pathname);      // to the verse on screen, not the one a link once pointed to
    sset('updated', String(Math.round(scrollY) || 1)); lset('updSaid', newest);
    location.reload();
  }
  function comeBack() {
    const y = +sget('updated'); if (!y) return;
    sset('updated', ''); fresh = true;
    if (location.pathname.startsWith('/read/')) { resume = true; return; }      // the reader knows the verse
    const until = Date.now() + 4000, mover = setInterval(() => {                 // other pages fill in bit by bit
      if (Date.now() > until || Math.abs(scrollY - y) < 2) return clearInterval(mover);
      if (document.documentElement.scrollHeight - innerHeight >= y) window.scrollTo({ top: y, behavior: 'instant' });
    }, 100);
    for (const t of ['wheel', 'touchstart', 'keydown', 'click']) window.addEventListener(t, () => clearInterval(mover), { once: true, passive: true });
  }

  /* ---------- the pop-up ---------- */
  const pop = $('#upPop'), seen = s => !!document.querySelector(s)?.getClientRects().length;
  function found(version) { newest = version; if (newest !== mine && !waiting) { waiting = setInterval(place, 1000); place(); } }
  const due = () => newest !== mine && state !== 'updating' && ls('updSaid', '') !== newest && Date.now() - +ls('updLater', '0') > LATER;
  function quiet() {                                       // nothing it would interrupt, cover or lose
    return !document.hidden && !tts.on && !TOGETHER.in() && !typing() && !$('#send').disabled
      && !document.activeElement?.matches('input:not([type=checkbox], [type=radio]), textarea, select')
      && !document.querySelector('dialog[open], #pbReader, #hlbar') && !['#menu', '#dwCard', '#trInvite', '#hsTip', '#frSay', '#devo', '#account'].some(seen)
      && !(seen('#trivia') && TR.cat);
  }
  function place() {                                       // it steps aside while they are busy, and comes back after
    if (!due()) { clearInterval(waiting); waiting = 0; pop.hidden = true; return; }
    const show = quiet(); if (show === !pop.hidden) return;
    pop.hidden = !show;
    pop.innerHTML = show ? '<b>A new version is available</b><p>Update to get the latest. You\u2019ll come back to this page.</p><div class="row"><button type="button" class="primary" data-up="now">Update now</button><button type="button" data-up="later">Later</button></div>' : '';
  }
  async function look() {                                  // only while someone is here, so an app left open doesn't keep asking
    if (document.hidden || asking || state === 'updating' || Date.now() - touched > IDLE || Date.now() - looked < 6e4) return;
    looked = Date.now();
    try { const res = await fetch('/api/version', { cache: 'no-store' }); if (res.ok) found((await res.json()).version); } catch (err) {}      // offline: the next look will do
  }
  pop.addEventListener('click', e => {
    const act = e.target.closest('[data-up]')?.dataset.up; if (!act) return;
    if (act === 'now') { e.target.innerHTML = LOAD.html('Updating\u2026', 'line'); update(); return; }
    lset('updSaid', newest); lset('updLater', String(Date.now())); place();
  });
  for (const t of ['pointerdown', 'keydown', 'scroll']) window.addEventListener(t, () => { touched = Date.now(); }, { passive: true });
  document.addEventListener('focusin', () => { if (waiting) place(); });
  setInterval(look, EVERY);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) { touched = Date.now(); look(); } });

  $('#upBtn').addEventListener('click', () => { if (state === 'ready') update(); else if (!asking && state !== 'updating') { fresh = false; check(); } });
  document.addEventListener('visibilitychange', () => { if (!document.hidden && !$('#account').hidden) check(); });      // back from another app
  comeBack();
  return { show: check };
})();
