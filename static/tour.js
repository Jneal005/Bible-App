/* The feature tour: walks through the real pages, lighting up one feature at a time. It opens from the first-visit
   invitation on Home, from More, from the footer, or with the link /?tour=1. It only looks: nothing is posted, saved or sent.

   To add a feature, add a stop. `part` groups stops, `url` is the page, `at` is what to light up (missing or not there:
   the card sits in the middle). Optional: `when` leaves a stop out, `before` runs once `at` or `wait` is on the page. */
const TOUR = (() => {
  const verseUrl = () => devoUrl(cur.d ? cur.d.reference : 'John 3:16');
  const pickVerse = () => { closeHlBar(); const p = $('#reader p[data-v]'); if (p) p.click(); };
  const STOPS = [
    { title: 'Welcome to Scripture', url: () => '/', text: 'See everything the app can do, one page at a time. Nothing you have saved will change, and you can close the tour whenever you like.' },
    { part: 'Read', title: 'Read any chapter', url: () => $('[data-start]').getAttribute('href'), at: '#rbar', wait: '#reader p', text: 'Choose a book and chapter here. Listen reads it aloud, and Aa changes the text size and reading speed. The app remembers where you left off.' },
    { part: 'Read', title: 'Choose a reading voice', url: () => $('[data-start]').getAttribute('href'), at: '#rsetBtn', wait: '#reader p', text: 'Thirteen voices can read to you, from a warm storyteller to a deep Bible narrator. Tap Aa, then the button beside Voice, and press Hear to try each one.' },
    { part: 'Read', title: 'Choose a translation', when: () => !!(extras && extras.length), url: () => $('[data-start]').getAttribute('href'), at: '#verSel', wait: '#reader p', text: 'Read in another translation. Highlights, Listen and the study tools always use the King James Version.' },
    { part: 'Read', title: 'Highlight a verse', url: () => $('[data-start]').getAttribute('href'), at: '#hlbar', wait: '#reader p', before: pickVerse, text: 'Tap a verse and pick a colour to highlight it. Related verses shows other passages that belong with it.' },
    { part: 'Read', title: 'Search the whole Bible', url: () => '/?tab=search&q=faith', at: '#q', text: 'Type a word or phrase to find every verse that has it. Tap a result to open it in its chapter.' },
    { part: 'Every day', title: 'Verse of the day', url: () => '/?tab=verse', at: '#dcard > .row', text: 'A new verse every day. Listen to it, save it, or use the arrows to see other days.' },
    { part: 'Every day', title: 'Daily devotional', url: verseUrl, at: '#dsteps', wait: '#dsteps span', text: 'Four short steps take you deeper into a verse: read it, understand it, apply it, then reflect on what it means to you. Fill in as much or as little as you like, and it is kept in your journal.' },
    { part: 'Every day', title: 'Your journal', url: () => '/?tab=journal', at: '#journal .pt', text: 'What you write in a devotional is kept here with your highlights. You can edit it any time, add tags, and go back to earlier versions.' },
    { part: 'Every day', title: 'Verses for what you\u2019re facing', url: () => '/', at: '#tc', text: 'Tap Peace, Strength, Hope or another topic on the Home page to get a verse about it.' },
    { part: 'Every day', title: 'A devotional for you', url: () => '/', at: '#pcard', text: 'This one is up to you. Tap it to see how it works. If you turn it on, AI reads your recent journal answers and picks a verse to fit. You can turn it off again here.' },
    { part: 'Find answers', title: 'Ask the Bible', url: () => '/?tab=ask', at: '#chatform', text: 'Ask a question in your own words and get an answer beside the verses it came from. Your earlier questions are kept on this page.' },
    { part: 'Find answers', title: 'Script Relate', url: () => '/?tab=related', at: '#rlForm', text: 'Enter a verse or a saying, such as \u201cAsk, and it shall be given you\u201d, and see the passages that belong with it side by side.' },
    { part: 'Explore', title: 'Bible stories', url: () => '/?tab=stories', at: '#stGrid .story', text: 'Well-known stories as moving postcards. Tap one to open the Bible where that story begins.' },
    { part: 'Explore', title: 'Picture Book', url: () => '/?tab=picture', at: '#pbShelf .pb-cover', text: 'Illustrated stories that move. Turn the pages, tap the people and animals, or have the story read to you.' },
    { part: 'Explore', title: 'Bible trivia', url: () => '/?tab=trivia', at: '#trCats', wait: '#trCats .chip', text: 'Pick a category and test what you know. Each answer links to the verse behind it.' },
    { part: 'Explore', title: 'Light or dark', url: () => '/', at: '#modeBtn', text: 'Tap the moon for a dark page that is easier on the eyes at night, and the sun to go back. This device remembers your choice.' },
    { part: 'Together', title: 'Community', url: () => '/?tab=community', at: '#cmKinds', text: 'Share what God has done, or ask others to pray for you. On a prayer request, tap \u201cI prayed\u201d to encourage someone. Posts are reviewed before they appear.' },
    { part: 'Together', title: 'Notifications', url: () => '/?tab=notify', at: '#ntBox', wait: '#ntBox > *', text: 'Get the daily verse, a reminder to read, or community news on this device. You choose which ones and when.' },
    { part: 'Together', title: 'Your account', when: () => AC.on, url: () => '/?tab=account', at: '#acBox', wait: '#acBox > *', text: 'Signing in is optional. It keeps your journal, highlights, saved verses and questions on every device you use.' },
    { title: 'That\u2019s the tour', url: () => '/', at: '[data-more]', text: 'The other pages are under More. So are your reading and goals, and this tour if you want to see it again.' },
  ];
  const GAP = 14, EDGE = 12, PATIENCE = 5000, SETTLE = 1500;      // px, px, ms to wait for a page, ms to follow a page still filling in
  let box = null, stop = null, hadRead = true, moved = false, ready = false, since = 0, held = false, frame = 0;

  const list = () => STOPS.filter(s => !s.when || s.when());
  const seen = s => s && [...document.querySelectorAll(s)].find(e => e.getClientRects().length);
  const here = () => location.pathname + location.search;

  function draw() {
    const all = list(), i = all.indexOf(stop), first = i === 0, last = i === all.length - 1;
    const parts = [...new Set(all.map(s => s.part).filter(Boolean))];
    box.querySelector('#trCard').innerHTML = `<div class="trTop"><span>${stop.part ? `${esc(stop.part)} \u00b7 ${i} of ${all.length - 2}` : ''}</span><button type="button" data-tr="close" aria-label="Close the tour">\u00d7</button></div>
      <div aria-live="polite"><h2 id="trTitle">${esc(stop.title)}</h2><p>${esc(stop.text)}</p></div>
      ${first ? `<div class="trJump"><span>Or go straight to a part</span>${parts.map(p => `<button type="button" data-part="${esc(p)}">${esc(p)}</button>`).join('')}</div>` : ''}
      <div class="trBar" aria-hidden="true"><i style="width:${Math.round(100 * i / (all.length - 1))}%"></i></div>
      <div class="row">${first ? '<button type="button" data-tr="close">Not now</button>' : '<button type="button" data-tr="back">Back</button>'}<button type="button" class="primary" data-tr="${last ? 'done' : 'next'}">${first ? 'Start the tour' : last ? 'Done' : 'Next'}</button></div>`;
    box.querySelector('.primary').focus({ preventScroll: true });
  }

  function visit(s) {
    if (s !== STOPS[0]) ended(true);
    closeHlBar(); stop = s; ready = false; held = false; since = performance.now();
    draw(); $('#trRing').className = 'none'; middle();
    const url = s.url();
    if (here() === url) { window.scrollTo({ top: 0 }); return; }
    history[moved ? 'replaceState' : 'pushState']({}, '', url); moved = true;      // one entry for the whole tour, so Back leaves it
    route();
  }

  /* ---------- keeping the light and the card in place ---------- */
  const put = (e, css) => { for (const k in css) { const v = Math.round(css[k]) + 'px'; if (e.style[k] !== v) e.style[k] = v; } };
  function middle() { const c = $('#trCard'); put(c, { left: (innerWidth - c.offsetWidth) / 2, top: Math.max(EDGE, (innerHeight - c.offsetHeight) / 2) }); }
  const pinned = e => { for (; e && e !== document.body; e = e.parentElement) if (/fixed|sticky/.test(getComputedStyle(e).position)) return true; return false; };

  function follow(now) {
    if (!box?.open) return;
    frame = requestAnimationFrame(follow);
    if (!ready) {
      if (!seen(stop.wait || stop.at)) { if (now - since > PATIENCE) ready = true; return; }
      if (stop.before) stop.before();
      ready = true; since = now;
    }
    const target = seen(stop.at), card = $('#trCard'), ring = $('#trRing');
    if (!target) { ring.className = 'none'; middle(); return; }
    const h = card.offsetHeight, w = card.offsetWidth, top = $('#top').offsetHeight;
    let r = target.getBoundingClientRect();
    if (!held && now - since < SETTLE && !pinned(target)) {          // bring it into view, leaving room for the card under it
      const spare = innerHeight - top - r.height - h - 3 * GAP;
      const off = r.top - (top + GAP + Math.max(0, spare / 2));
      if (Math.abs(off) > 1) { window.scrollBy({ top: off, behavior: 'instant' }); r = target.getBoundingClientRect(); }
    }
    const pad = 6, a = { top: Math.max(4, r.top - pad), left: Math.max(4, r.left - pad), bottom: Math.min(innerHeight - 4, r.bottom + pad), right: Math.min(innerWidth - 4, r.right + pad) };
    if (a.bottom - a.top < 8) ring.className = 'none';               // scrolled out of sight
    else { ring.className = ''; put(ring, { top: a.top, left: a.left, width: a.right - a.left, height: a.bottom - a.top }); }
    const clampX = x => Math.min(innerWidth - w - EDGE, Math.max(EDGE, x)), midX = clampX((a.left + a.right - w) / 2), low = innerHeight - h - EDGE;
    let at;
    if (a.bottom + GAP <= low) at = [midX, a.bottom + GAP];
    else if (a.top - GAP - h >= EDGE) at = [midX, a.top - GAP - h];
    else if (a.right + GAP + w + EDGE <= innerWidth) at = [a.right + GAP, Math.min(low, Math.max(EDGE, a.top))];
    else if (a.left - GAP - w >= EDGE) at = [a.left - GAP - w, Math.min(low, Math.max(EDGE, a.top))];
    else at = [clampX(innerWidth), low];                             // too big to sit beside: cover its lower corner
    put(card, { left: at[0], top: Math.max(EDGE, at[1]) });
  }

  /* ---------- opening and closing ---------- */
  function build() {
    box = document.createElement('dialog'); box.id = 'tour'; box.setAttribute('aria-labelledby', 'trTitle');
    box.innerHTML = '<div id="trRing" class="none"></div><div id="trCard"></div>';
    document.body.append(box);
    box.addEventListener('click', e => {
      const b = e.target.closest('button'); if (!b) return;
      if (b.dataset.part) visit(list().find(s => s.part === b.dataset.part));
      else if (b.dataset.tr === 'next') step(1);
      else if (b.dataset.tr === 'back') step(-1);
      else { const done = b.dataset.tr === 'done'; box.close(); if (done) window.scrollTo({ top: 0 }); }
    });
    box.addEventListener('keydown', e => { if (e.key === 'ArrowRight') step(1); if (e.key === 'ArrowLeft') step(-1); });
    for (const t of ['wheel', 'touchmove']) box.addEventListener(t, () => { held = true; }, { passive: true });      // their scroll wins over ours
    box.addEventListener('close', () => {
      cancelAnimationFrame(frame); closeHlBar();
      if (!hadRead) { try { localStorage.removeItem('lastRead'); } catch (e) {} drawStart(); }      // the tour's chapter is not where they left off
    });
  }
  function step(by) { const all = list(), s = all[all.indexOf(stop) + by]; if (s) visit(s); }
  /* The offer: "Not now" puts it away until their next visit; ticking the box, or going past the first card, ends it for good. */
  const ended = yes => { if (yes) lset('tourSeen', '1'); else try { localStorage.removeItem('tourSeen'); } catch (e) {} };
  function later() { sset('tourLater', '1'); $('#trInvite').hidden = true; }
  function open() {
    if (!box) build();
    if (box.open) return;
    later(); menu(false); settings(false); stopSpeech();
    hadRead = !!lastRead(); moved = false;
    box.showModal(); visit(STOPS[0]); frame = requestAnimationFrame(follow);
  }

  window.addEventListener('popstate', () => { if (box?.open) box.close(); });
  document.addEventListener('click', e => {
    if (e.target.closest('[data-tour]')) { e.preventDefault(); open(); }
    else if (e.target.closest('[data-tour-no]')) later();
  });
  $('#trNever').addEventListener('change', e => ended(e.target.checked));
  return {
    start() {
      const p = new URLSearchParams(location.search);
      if (p.has('tour')) { history.replaceState({}, '', '/'); open(); }
      else $('#trInvite').hidden = !!(ls('tourSeen', '') || sget('tourLater') || NT.due());      // one invitation at a time
    },
  };
})();
