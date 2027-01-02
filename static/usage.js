/* How long the app is used, and which parts. Only totals leave this browser: seconds per page and how many times, never
   what was read, typed or searched, and nothing that says who it was. app/usage.py adds them to that day's totals.
   Time counts only while the page is on screen and someone is there: touched in the last few minutes, or listening.
   It is sent when they leave the page, so an open tab doesn't keep the database awake. */
const USAGE = (() => {
  const TICK = 5, QUIET = 180, NEW_VISIT = 1800, SEND_EVERY = 600;      // seconds
  const DEVICE = matchMedia('(display-mode: standalone)').matches || navigator.standalone === true ? 'app'
    : /iPhone|iPad|iPod|Android/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1) ? 'phone' : 'computer';
  const off = () => ls('usageOff', '') === '1';
  let page = null, touched = Date.now(), last = performance.now(), sent = Date.now(), held;
  const touring = () => !!document.getElementById('tour')?.open;                       // the tour turns pages, and what is tried there is practice, except turning the personal devotional on
  const empty = () => { held = { first_today: false, new_visit: false, new_person: false, device: DEVICE, hour: 0, pages: {}, actions: {}, uses: {}, survey: [], invites: {} }; };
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
    const day = today(), keys = Object.keys(held.uses);
    if (seconds < 3 && !keys.length && !held.survey.length && !Object.keys(held.invites).length) return;                                 // opened by mistake, or a robot: wait for more
    if (ls('usageDay', '') !== day) { held.first_today = true; held.new_person = !ls('usageDay', ''); lset('usageDay', day); }
    if (Date.now() - +ls('usageSeen', 0) > NEW_VISIT * 1000) { held.new_visit = true; held.hour = new Date().getHours(); }
    lset('usageSeen', Date.now());
    if (keys.length) {                                                       // each of these counts a person once a day
      let seen = {}; try { seen = JSON.parse(ls('usageUsed', '{}')) || {}; } catch (e) {}
      if (seen.day !== day) seen = { day, keys: [] };
      for (const k of keys) held.uses[k].first_today = !seen.keys.includes(k);
      lset('usageUsed', JSON.stringify({ day, keys: [...new Set([...seen.keys, ...keys])] }));
    }
    for (const p of Object.values(held.pages)) p.seconds = Math.round(p.seconds);
    fetch('/api/usage', { method: 'POST', keepalive: true, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ day, ...held }) }).catch(() => {});
    empty(); sent = Date.now();
  }
  function open(tab) { measure(); if (tab === page) return; page = tab; if (!off() && !touring()) row().times++; }
  function did(action) { if (/^(share|sendverse)$/.test(action) && !touring()) lset('sharedVerse', Date.now());      // stays in this browser: friends.js suggests an invite message by it
    if (!off() && (!touring() || action === 'personal')) held.actions[action] = Math.min((held.actions[action] || 0) + 1, 500); }

  function use(key) { if (off() || touring()) return; const u = held.uses[key] = held.uses[key] || { times: 0 }; u.times = Math.min(u.times + 1, 500); }
  function story(key) { use(key); use('any:stories'); }                      // an animated story: 'book:noah', 'tap:noah' or 'card:ark'
  function invite(what, id) { if (off() || touring() || !/^(grow|personal|step|verses|grow2|personal2|step2|verses2|own)$/.test(id)) return; const k = `${what}:${id}`; held.invites[k] = Math.min((held.invites[k] || 0) + 1, 500); }      // 'sent' or 'joined', and which message
  function answered(keys) { if (!off()) held.survey.push(...keys); }          // survey.js decides which, and tells each one once
  function tapped(kind) { if (['verse', 'community', 'reading', 'feedback', 'learn', 'friends', 'inspire'].includes(kind)) { use('notice:' + kind); use('any:notices'); } }      // a notification
  {
    const here = new URL(location.href), from = here.searchParams.get('from');      // set by sw.js when a tapped notification opens the site
    if (from) { tapped(from); here.searchParams.delete('from'); history.replaceState({}, '', here); }
    navigator.serviceWorker?.addEventListener('message', e => { if (e.data?.from) tapped(e.data.from); });
  }

  setInterval(() => { if (document.hidden) return; measure(); if (Date.now() - sent > SEND_EVERY * 1000) send(); }, TICK * 1000);
  document.addEventListener('visibilitychange', () => { if (document.hidden) { measure(); send(); } else { last = performance.now(); touched = Date.now(); } });
  window.addEventListener('pagehide', () => { if (!document.hidden) { measure(); send(); } });
  for (const e of ['pointerdown', 'pointermove', 'keydown', 'scroll', 'touchmove']) window.addEventListener(e, () => { touched = Date.now(); }, { passive: true, capture: true });
  document.addEventListener('click', e => {                                  // before the buttons themselves react
    if (e.target.closest('[data-listen]') && !tts.on) did('listen');
    const card = e.target.closest('a.story[data-art]'); if (card) story('card:' + card.dataset.art);
    if (e.target.closest('#hlbar [data-color]')?.dataset.color) did('highlight');
  }, true);
  return { open, did, invite, story, answered };
})();
