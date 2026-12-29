/* How long the app is used, and which parts. Only totals leave this browser: seconds per page and how many times, never
   what was read, typed or searched, and nothing that says who it was. app/usage.py adds them to that day's totals.
   Time counts only while the page is on screen and someone is there: touched in the last few minutes, or listening.
   It is sent when they leave the page, so an open tab doesn't keep the database awake. */
const USAGE = (() => {
  const TICK = 5, QUIET = 180, NEW_VISIT = 1800, SEND_EVERY = 600;      // seconds
  const off = () => ls('usageOff', '') === '1';
  let page = null, touched = Date.now(), last = performance.now(), sent = Date.now(), held;
  const empty = () => { held = { first_today: false, new_visit: false, pages: {}, actions: {} }; };
  const today = () => { const d = new Date(); return [d.getFullYear(), d.getMonth() + 1, d.getDate()].map(n => String(n).padStart(2, '0')).join('-'); };
  const row = () => held.pages[page] = held.pages[page] || { seconds: 0, times: 0 };
  empty();

  function measure() {
    const now = performance.now(), gap = Math.min((now - last) / 1000, TICK * 2);      // a phone that slept adds nothing
    last = now;
    if (off() || !page || !(tts.on || Date.now() - touched < QUIET * 1000)) return;
    row().seconds += gap;
  }
  function send() {
    const seconds = Object.values(held.pages).reduce((n, p) => n + p.seconds, 0);
    if (off()) return empty();
    if (seconds < 3) return;                                                 // opened by mistake, or a robot: wait for more
    const day = today();
    if (ls('usageDay', '') !== day) { held.first_today = true; lset('usageDay', day); }
    if (Date.now() - +ls('usageSeen', 0) > NEW_VISIT * 1000) held.new_visit = true;
    lset('usageSeen', Date.now());
    for (const p of Object.values(held.pages)) p.seconds = Math.round(p.seconds);
    fetch('/api/usage', { method: 'POST', keepalive: true, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ day, ...held }) }).catch(() => {});
    empty(); sent = Date.now();
  }
  function open(tab) { measure(); if (tab === page) return; page = tab; if (!off()) row().times++; }
  function did(action) { if (!off()) held.actions[action] = (held.actions[action] || 0) + 1; }

  setInterval(() => { if (document.hidden) return; measure(); if (Date.now() - sent > SEND_EVERY * 1000) send(); }, TICK * 1000);
  document.addEventListener('visibilitychange', () => { if (document.hidden) { measure(); send(); } else { last = performance.now(); touched = Date.now(); } });
  window.addEventListener('pagehide', () => { if (!document.hidden) { measure(); send(); } });
  for (const e of ['pointerdown', 'pointermove', 'keydown', 'scroll', 'touchmove']) window.addEventListener(e, () => { touched = Date.now(); }, { passive: true, capture: true });
  document.addEventListener('click', e => {                                  // before the buttons themselves react
    if (e.target.closest('[data-listen]') && !tts.on) did('listen');
    if (e.target.closest('#hlbar [data-color]')?.dataset.color) did('highlight');
  }, true);
  return { open };
})();
