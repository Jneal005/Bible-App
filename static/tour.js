/* The feature tour: walks through the real pages and lets people try one feature at a time. Only the lit part of the page
   can be tapped. It opens from the first-visit invitation on Home, from More, from the footer, or with the link /?tour=1.

   To add a feature, add a stop:
     part, title, text    the group it belongs to, its name, and what it is for
     url                  the page it is on
     at                   what to light up: a selector, or a function that finds it (not there: the card sits in the middle)
     tries                things to do, in order. `ask` says what to do, `at` is what to tap, `done` says whether it worked,
                          and `show` does it for them (the "Show me" button). `links: true` lets a page link work.
                          Leave `show` out where only they should decide. `skip` renames the Skip button, and `end: true`
                          brings the end of something tall into view instead of its start
     then                 what the card says and lights up once the tries are done. `live: true` leaves the lit part usable
     when, before, after  leave the stop out; run before the first try; put things back when they move on
   `note` in before, done and after is a scratch object for that stop. Whatever a try changes in someone's own things, such
   as highlights or saved questions, must be put back in `after`. */
const TOUR = (() => {
  const reading = () => $('[data-start]').getAttribute('href'), place = () => current ? current.book + ' ' + current.chapter : '';
  const tap = s => { const e = seen(s); if (e) e.click(); };
  const STOPS = [
    { title: 'Welcome to Scripture', url: () => '/', text: 'Try the app for yourself, one feature at a time. Tap whatever is lit up, let us show you, or skip ahead. Practice highlights and questions are cleared as you go.' },
    { part: 'Read', title: 'Read any chapter', url: reading, text: 'All 66 books of the King James Bible are here.',
      before: n => { n.was = place(); },
      tries: [{ ask: 'Open this list and pick another book.', at: '#bookSel', done: n => place() !== n.was, show: n => go(n.was === 'John 3' ? '/read/Psalms/23' : '/read/John/3') }],
      then: { at: '#rbar', text: 'The next list picks the chapter, and Listen reads it aloud. The app remembers where you left off.' } },
    { part: 'Read', title: 'Choose a reading voice', url: reading, text: 'Thirteen voices can read to you, from a warm storyteller to a deep Bible narrator.',
      tries: [{ ask: 'Tap Aa to open the reading settings.', at: '#rsetBtn', done: () => !$('#rset').hidden, show: () => settings(true) },
              { ask: 'Tap the button beside Voice. Press Hear on any you like, then Done.', at: '#vcOpen', done: n => { const open = !!$('#vcBox')?.open; n.opened ||= open; return n.opened && !open; }, show: () => NV.open() }],
      then: { at: () => seen('#rl') || seen('#rbar'), text: 'Whenever you tap Listen, the voice you chose will read. Change it here any time.' },
      after: () => settings(false) },
    { part: 'Read', title: 'Choose a translation', when: () => !!(extras && extras.length), url: reading, text: 'Read the same chapter in different words.',
      before: n => { n.was = ls('translation', 'KJV'); n.shown = shown; },
      tries: [{ ask: 'Open this list and pick another translation.', at: '#verSel', done: n => shown !== n.shown, show: () => { const v = $('#verSel'); v.value = v.value === 'KJV' ? extras[0].id : 'KJV'; v.onchange(); } }],
      then: { at: '#reader h2', text: 'Highlights and the study tools always use the King James Version. We\u2019ll put your own choice back when you move on.' },
      after: n => { if (ls('translation', 'KJV') !== n.was) { lset('translation', n.was); if (current) loadChapter(current.book, current.chapter); } } },
    { part: 'Read', title: 'Tap a word', url: reading, text: 'See what any word means, and who any person or place is.',
      before: n => { n.was = DICT.on(); if (!n.was) DICT.set(true); },
      tries: [{ ask: 'Tap any word in this verse.', at: '#reader p[data-v]', done: () => DICT.open(), show: () => DICT.sample() }],
      then: { at: '#dwBtn', text: 'This button turns tapping words on and off. The Dictionary under More has every word, name and place from A to Z.' },
      after: n => { DICT.close(); if (!n.was) DICT.set(false); } },
    { part: 'Read', title: 'Mark a verse', url: reading, text: 'Underline the verses that speak to you, and colour them if you like.',
      before: n => { DICT.rest(true); const p = [...document.querySelectorAll('#reader p[data-v]')].find(p => !/\bhc-|\bul\b/.test(p.className)); n.p = () => $('#' + p?.id); n.ref = p && hlRef(current.book, current.chapter, p.dataset.v); },
      tries: [{ ask: 'Tap this verse.', at: n => n.p(), done: () => !!$('#hlbar'), show: n => n.p().click() },
              { ask: 'Now pick a colour.', at: '#hlbar', done: n => !!H.get()[n.ref], show: () => tap('#hlbar [data-color=yellow]') }],
      then: { at: n => n.p(), text: 'The line stays until you tap the verse again or leave the chapter. Tap several and you can send them together. Your journal lists the coloured ones. This practice one is cleared when you move on.' },
      after: n => { DICT.rest(false); UL.clear(); const all = H.get(); if (n.ref && all[n.ref]) { delete all[n.ref]; H.set(all); COLORS.forEach(c => n.p()?.classList.remove('hc-' + c)); } } },
    { part: 'Read', title: 'Study a whole verse', url: reading, text: 'Its old words in today\u2019s English, and the Hebrew or Greek behind them.',
      before: n => { DICT.rest(true); const p = document.querySelector('#reader p[data-v]:not(.ul)'); n.p = () => $('#' + p?.id); },
      tries: [{ ask: 'Tap this verse.', at: n => n.p(), done: () => !!$('#hlbar'), show: n => n.p().click() },
              { ask: 'Tap Words. Look around, then close the window.', at: '#hlbar .stTools', done: n => { const open = !!$('#stBox')?.open; n.opened ||= open; return n.opened && !open; }, show: () => tap('#hlbar [data-tool=words]') }],
      then: { at: n => n.p(), text: 'The same buttons let you write a note on a verse, memorize it, share it as a picture, or find related passages.' },
      after: n => { DICT.rest(false); UL.clear(); } },
    { part: 'Read', title: 'Search the whole Bible', url: () => '/?tab=search', text: 'Find every verse that has a word or phrase.',
      tries: [{ ask: 'Type a word here, such as love.', at: '#q',
                done: n => { const q = $('#q').value.trim(); if (q !== n.q) { n.q = q; n.t = Date.now(); } return q.length > 1 && Date.now() - n.t > 1200 && !!$('#count').textContent; },
                show: () => { $('#q').value = 'love'; $('#q').dispatchEvent(new Event('input')); } }],
      then: { at: '#results > *', text: 'There they are. Tapping a verse\u2019s name opens it in its chapter.' } },
    { part: 'Every day', title: 'Reading plans', url: () => '/?tab=plans', text: 'Pick a plan and always know what to read next. Your progress through every book is kept here too.',
      before: n => { n.was = ls('plans', ''); },
      tries: [{ ask: 'Tap Start on this plan.', at: '#plAll .stPlan', done: n => ls('plans', '') !== n.was, show: () => tap('#plAll [data-pl=start]') }],
      then: { at: () => seen('#plMine .stPlan') || seen('#plWeek'), text: 'Days tick themselves off as you finish chapters. This practice plan is taken off when you move on.' },
      after: n => { if (ls('plans', '') === n.was) return; lset('plans', n.was || '{}'); STUDY.redraw(); } },
    { part: 'Every day', title: 'Memorize a verse', url: () => '/?tab=memory', at: '#mmForm', text: 'Add a verse and learn it a few words at a time. It comes back after 1 day, then 3, then 7 and longer, so it stays with you.' },
    { part: 'Every day', title: 'Verse of the day', url: () => '/?tab=verse', text: 'A new verse is waiting every day.',
      before: () => { off = 0; },
      tries: [{ ask: 'Tap the arrow to see yesterday\u2019s verse.', at: '#dp', done: n => { n.was ??= $('#dv').textContent; return off < 0 && $('#dv').textContent !== n.was; }, show: () => tap('#dp') }],
      then: { at: '#dcard > .row', text: 'You can also listen to a verse, save it, or start its devotional from here.' },
      after: () => { off = 0; } },
    { part: 'Every day', title: 'Today\u2019s Prayer', when: () => !!prayer, url: () => '/', at: '#prcard', live: true, text: 'A new prayer every day, written by AI from the verse of the day. Read it, or tap Listen and pray along.',
      before: () => { off = 0; drawPrayer(); } },
    { part: 'Every day', title: 'Daily devotional', url: () => devoUrl(cur.d ? cur.d.reference : 'John 3:16'), text: 'Four short steps take you deeper into a verse: read, understand, apply and reflect.',
      tries: [{ ask: 'Tap Next to go to the second step.', at: '#dnext', wait: '#dsteps span', done: () => step > 0 && !!$('#dsteps .on')?.textContent.startsWith('2'), show: () => tap('#dnext') }],
      then: { at: '#dsteps', text: 'Below are blanks to fill in, a similar verse finder and a verse comparison. Write as much or as little as you like. It is kept in your journal.' } },
    { part: 'Every day', title: 'Your journal', url: () => '/?tab=journal', at: '#journal .pt', text: 'What you write in a devotional is kept here with your highlights. You can edit it any time, add tags, and go back to earlier versions.' },
    { part: 'Every day', title: 'Verses for what you\u2019re facing', url: () => '/', text: 'Get a verse for the moment you\u2019re in.',
      before: () => { $('#tcard').hidden = true; $('#tv').textContent = $('#tnote').textContent = $('#tblank').value = ''; $('#tpick').hidden = false; },
      tries: [{ ask: 'Type in the blank, or tap the words that fit today.', at: '#tform', done: () => !$('#tcard').hidden && !!$('#tv').textContent, show: () => tap('#tc .chip') }],
      then: { at: '#tcard', text: 'Here is one for you. Another gives you a different verse for the same moment.' } },
    { part: 'Every day', title: 'A devotional for you', url: () => '/', at: '#pcard', text: () => pOn() ? 'This is already on. AI reads your recent journal answers and picks a verse to fit, and a new one is here on Home each day.' : 'AI can read your recent journal answers and pick a verse to fit. It is off unless you turn it on.',
      tries: [{ ask: 'Tap this to see how it works.', at: '#pcard summary', when: () => !pOn(), done: () => !!$('#pcard .pcover')?.open, show: () => tap('#pcard summary') },
              { ask: 'Turn it on if you\u2019d like it. Your journal answers go to the app\u2019s AI, which may be an outside service, only to do this. It stays on after the tour.', at: '#pcard', end: true, skip: 'Not now', when: () => !pOn(), done: () => pOn() }],
      then: { at: '#pcard', text: 'It\u2019s on. Look here on Home each day for a new one. You can turn it off here any time.' },
      after: () => { const c = $('#pcard .pcover'); if (c) c.open = false; } },
    { part: 'Find answers', title: 'Ask the Bible', url: () => '/?tab=ask', text: 'Ask in your own words and get an answer beside the verses it came from.',
      before: n => { n.log = $('#log').innerHTML; n.chat = [...chat]; n.asked = A.get(); n.chips = $('#chips').hidden; $('#chips').hidden = false; $('#log').innerHTML = ''; },
      tries: [{ ask: 'Tap a question to ask it.', at: '#chips', done: () => !!$('#log .msg.bot :is(details, .warn)'), show: () => tap('#chips .chip:last-child') }],
      then: { at: '#log', text: 'The answer sits with the verses it came from. Type your own questions in the box below, and pick which Bible answers at the top. Your earlier ones are kept on this page.' },
      after: n => {
        const wipe = () => { chat = n.chat; $('#log').innerHTML = n.log; $('#chips').hidden = n.chips;
          const all = A.get(); for (const k in all) if (!n.asked[k]) delete all[k]; else all[k] = n.asked[k]; A.set(all); };
        wipe(); if ($('#send').disabled) { const t = setInterval(() => { if (!$('#send').disabled) { clearInterval(t); wipe(); } }, 300); }      // left before the answer came
      } },
    { part: 'Find answers', title: 'Script Relate', url: () => '/?tab=related', text: 'See the passages that belong together, side by side.',
      tries: [{ ask: 'Tap a saying to start from.', at: '#rlChips', done: () => !!$('#rlOut .verse'), show: () => tap('#rlChips .chip') }],
      then: { at: '#rlOut', text: 'These are the passages that go with it. You can start from any verse or saying of your own.' } },
    { part: 'Explore', title: 'Bible stories', url: () => '/?tab=stories', text: 'Well-known stories, each with a famous painting or a photo.',
      tries: [{ ask: 'Tap this story to open it.', at: '#stGrid .story', links: true, done: () => location.pathname.startsWith('/read/') && !!seen('#reader p.hl'), show: () => tap('#stGrid .story') }],
      then: { at: '#reader p.hl', text: 'The Bible opened right where the story begins.' } },
    { part: 'Explore', title: 'Picture Book', url: () => '/?tab=picture', text: 'Great paintings and real photos, told in the words of the King James Bible.',
      tries: [{ ask: 'Tap the cover to open the book.', at: '#pbShelf .pb-cover', done: () => !!seen('#pbReader .pb-page'), show: () => tap('#pbShelf .pb-cover') },
              { ask: 'Now turn the page.', at: '#pbReader [data-pb=next]', done: () => !!$('#pbReader .pb-dots [data-n="1"][aria-current]'), show: () => tap('#pbReader [data-pb=next]') }],
      then: { at: '#pbReader .pb-pic', live: true, text: 'Read to me, at the top, reads the story aloud.' } },
    { part: 'Explore', title: 'Bible trivia', url: () => '/?tab=trivia', text: 'Test what you know.',
      before: n => { n.game = { ...TR }; Object.assign(TR, { cat: null, qs: [], picked: null }); drawTrivia(); },
      tries: [{ ask: 'Pick a category.', at: '#trCats', wait: '#trCats .chip', done: () => !!$('#trGame [data-act=pick]'), show: () => tap('#trCats .chip') },
              { ask: 'Pick your answer.', at: '#trGame .card', done: () => TR.picked !== null, show: () => tap(`#trGame [data-i="${TR.qs[TR.i].answer}"]`) }],
      then: { at: '#trGame .card', text: () => (TR.picked === TR.qs[TR.i]?.answer ? 'That\u2019s right! ' : 'Not quite, but now you know. ') + 'Each answer links to the verse behind it.' },
      after: n => { Object.assign(TR, n.game); drawTrivia(); } },
    { part: 'Explore', title: 'Light or dark', url: () => '/', text: 'A dark page is easier on the eyes at night.',
      before: n => { n.mode = document.documentElement.dataset.mode; },
      tries: [{ ask: 'Tap this button to switch.', at: '#modeBtn', done: n => document.documentElement.dataset.mode !== n.mode, show: () => tap('#modeBtn') }],
      then: { at: '#modeBtn', live: true, text: 'Tap it again to switch back. This device keeps whichever one you leave it on.' } },
    { part: 'Together', title: 'Friends', when: () => AC.on, url: () => '/?tab=friends', at: '#frBox > .card, #frBox .frDo', text: 'Add people you know, then chat, send each other verses, play trivia, read a plan, listen at the same time and pray together. Only people you add can see you here.' },
    { part: 'Together', title: 'Community', url: () => '/?tab=community', text: 'Share what God has done, or ask others to pray for you.',
      tries: [{ ask: 'Tap Prayer requests.', at: '#cmKinds [data-kind=prayer]', done: () => CM.kind === 'prayer', show: () => tap('#cmKinds [data-kind=prayer]') }],
      then: { at: '#cmForm', text: 'Ask for prayer here whenever you\u2019re ready. Posts are reviewed first. On someone else\u2019s request, tap \u201cI prayed\u201d to encourage them.' } },
    { part: 'Together', title: 'Notifications', url: () => '/?tab=notify', at: '#ntBox', live: true, text: 'Get the daily verse, a question to help it stick, a motivating scripture or saying, a reminder to read, or community news on this device. You can set them up right now, or come back later.' },
    { part: 'Together', title: 'Reviews and ideas', url: () => '/?tab=feedback', at: '#fbForm', text: 'Rate the app and say what you\u2019d like added. Only the person who runs Scripture reads it. You\u2019ll find it under More.' },
    { part: 'Together', title: 'Your account', when: () => AC.on, url: () => '/?tab=account', at: '#acBox', text: 'Signing in is optional. It keeps your journal, highlights, notes, reading progress and saved verses on every device you use. You can add a picture for your friends to see, too.' },
    { title: 'One last thing', url: () => '/', text: 'Every page in the app is only a tap or two away.',
      tries: [{ ask: 'Tap More to see the rest.', at: '[data-more]', done: () => !$('#menu').hidden, show: () => menu(true) }],
      then: { at: '#menu', text: () => `${tried.size > 1 ? `You tried ${tried.size} features yourself. ` : ''}Everything else is in this menu and in the squares on Home, and so is this tour if you want it again.` },
      after: () => menu(false) },
  ];
  const GAP = 14, EDGE = 12, PATIENCE = 5000, SETTLE = 1500;      // px, px, ms to wait for a page, ms to follow a page still filling in
  let box = null, stop = null, todo = [], turn = 0, note = {}, ready = false, since = 0, held = false, frame = 0, lit, readWas = '';
  const tried = new Set(), shut = new Set();

  const list = () => STOPS.filter(s => !s.when || s.when());
  const kept = () => STOPS.find(s => s.part && s.title === ls('tourAt', ''));      // where they left off; gone once they reach the end
  const resume = () => { const all = list(); return all.find(s => STOPS.indexOf(s) >= STOPS.indexOf(kept())); };
  const now = () => todo[turn];                                        // what they are being asked to do, if anything is left
  const over = () => todo.length > 0 && !now();
  const spot = () => now() || (over() ? stop.then : stop);
  const usable = () => !!now() || !!spot().live;
  const visible = e => e && e.isConnected && e.getClientRects().length ? e : null;
  const find = at => typeof at === 'function' ? visible(at(note)) : seen(at);
  function seen(s) { return s && [...document.querySelectorAll(s)].find(e => e.getClientRects().length); }

  /* ---------- the card ---------- */
  const TICK = '<svg class="ic" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>', HAND = '<svg class="ic" aria-hidden="true"><path d="M5 3l14 7.5-6 1.8L10 18z"/></svg>';
  function draw() {
    const all = list(), i = all.indexOf(stop), first = i === 0, last = i === all.length - 1, t = now(), done = over(), was = first && kept();
    const parts = [...new Set(all.map(s => s.part).filter(Boolean))], words = was ? `You left off at \u201c${was.title}\u201d. Pick it up from there, or start from the beginning.` : done ? stop.then.text : stop.text;
    $('#trCard').innerHTML = `<div class="trTop"><span>${stop.part ? `${esc(stop.part)} \u00b7 ${i} of ${all.length - 2}` : ''}</span><button type="button" data-tr="close" aria-label="Close the tour">\u00d7</button></div>
      <div aria-live="polite"><h2 id="trTitle">${done && stop.part ? TICK : ''}${was ? 'Welcome back' : esc(stop.title)}</h2>${turn && t ? '' : `<p>${esc(typeof words === 'function' ? words() : words)}</p>`}${t ? `<p class="trDo">${HAND}<span>${esc(t.ask)}</span></p>` : ''}</div>
      ${first ? `<div class="trJump"><span>Or go straight to a part</span>${parts.map(p => `<button type="button" data-part="${esc(p)}">${esc(p)}</button>`).join('')}</div>` : ''}
      ${turn && t ? '<div class="trBar thin"></div>' : `<div class="trBar" aria-hidden="true"><i style="width:${Math.round(100 * (was ? all.indexOf(resume()) : i) / (all.length - 1))}%"></i></div>`}
      <div class="row">${was ? '<button type="button" data-tr="next">Start over</button>' : first ? '<button type="button" data-tr="close">Not now</button>' : '<button type="button" data-tr="back">Back</button>'}${t?.show ? '<button type="button" data-tr="show">Show me</button>' : ''}<button type="button"${t ? '' : ' class="primary"'} data-tr="${was ? 'resume' : last ? 'done' : 'next'}">${was ? 'Continue the tour' : first ? 'Start the tour' : last ? 'Done' : t ? t.skip || 'Skip' : 'Next'}</button></div>`;
    $('#trCard').querySelector(t ? t.show ? '[data-tr=show]' : '[data-tr=next]' : '.primary').focus({ preventScroll: true });
  }

  function leave() { if (stop && ready) stop.after?.(note); stopSpeech(); closeHlBar(); }
  function visit(s) {
    if (s !== STOPS[0]) { ended(true); lset('tourAt', s.part ? s.title : ''); }      // the last stop has no part: they have seen it all
    leave(); stop = s; todo = (s.tries || []).filter(t => !t.when || t.when()); turn = 0; note = {}; ready = false; held = false; since = performance.now();
    draw(); dark(); middle();
    history.replaceState({}, '', s.url()); route(); window.scrollTo({ top: 0 });
  }
  function advance() {                                              // they did it: on to the next try, or to what it showed them
    turn++; held = false; since = performance.now();
    if (over()) { tried.add(stop); document.activeElement?.blur(); }  // blur puts a phone's keyboard away
    draw();
  }

  /* ---------- the light, the card, and which part of the page can be used ---------- */
  const put = (e, css) => { for (const k in css) { const v = Math.round(css[k]) + 'px'; if (e.style[k] !== v) e.style[k] = v; } };
  function middle() { const c = $('#trCard'); put(c, { left: (innerWidth - c.offsetWidth) / 2, top: Math.max(EDGE, (innerHeight - c.offsetHeight) / 2) }); }
  function dark() { $('#trRing').className = 'none'; cover(null); only(null); }
  const pinned = e => { for (; e && e !== document.body; e = e.parentElement) if (/fixed|sticky/.test(getComputedStyle(e).position)) return true; return false; };
  function cover(r) {                                               // four sheets around the usable part catch every other tap
    const [a, b, c, d] = box.querySelectorAll('.trShade');
    put(a, { top: 0, left: 0, width: innerWidth, height: r ? r.top : innerHeight });
    put(b, r ? { top: r.bottom, left: 0, width: innerWidth, height: innerHeight - r.bottom } : { height: 0 });
    put(c, r ? { top: r.top, left: 0, width: r.left, height: r.bottom - r.top } : { height: 0 });
    put(d, r ? { top: r.top, left: r.right, width: innerWidth - r.right, height: r.bottom - r.top } : { height: 0 });
  }
  function only(e) {                                                // the same for keyboards and screen readers
    if (lit === e) return; lit = e;
    free(); lit = e;
    const close = x => { if (x !== box && !x.inert) { x.inert = true; shut.add(x); } };
    if (!e) { [...document.body.children].forEach(close); return; }
    for (; e !== document.body && e.parentElement; e = e.parentElement) for (const x of e.parentElement.children) if (x !== e) close(x);
  }
  function free() { shut.forEach(x => { x.inert = false; }); shut.clear(); lit = undefined; }

  function follow(time) {
    if (!box?.open) return;
    frame = requestAnimationFrame(follow);
    if (!ready) {
      const t = now(), at = t?.wait || (typeof t?.at === 'function' ? '#reader p' : t?.at) || stop.at;
      if (at && !seen(at) || /^\/read\//.test(location.pathname) && !seen('#reader p')) { if (time - since < PATIENCE) return; }
      stop.before?.(note); ready = true; since = time;
    }
    if (now()?.done(note)) advance();
    if (document.querySelector('dialog:modal')) { free(); return; }  // a window of the page's own is open: wait behind it
    const target = find(spot().at), card = $('#trCard'), ring = $('#trRing');
    if (!target) { dark(); if (time - since > PATIENCE || !spot().at) middle(); return; }
    const h = card.offsetHeight, w = card.offsetWidth, top = $('#pbReader') ? 0 : $('#top').offsetHeight;
    let r = target.getBoundingClientRect();
    if (!held && time - since < SETTLE && !pinned(target)) {          // bring it into view, leaving room for the card under it
      const spare = innerHeight - top - r.height - h - 3 * GAP;
      const shift = spot().end && spare < 0 ? r.bottom - (innerHeight - h - EDGE - 2 * GAP) : r.top - (top + GAP + Math.max(0, spare / 2));
      if (Math.abs(shift) > 1) { window.scrollBy({ top: shift, behavior: 'instant' }); r = target.getBoundingClientRect(); }
    }
    const pad = 6, roof = r.top < top && !pinned(target) ? top : 4;      // never lights up the bar at the top by accident
    const a = { top: Math.max(roof, r.top - pad), left: Math.max(4, r.left - pad), bottom: Math.min(innerHeight - 4, r.bottom + pad), right: Math.min(innerWidth - 4, r.right + pad) };
    if (a.bottom - a.top < 8) dark();                                // scrolled out of sight
    else { ring.className = now() ? 'go' : ''; put(ring, { top: a.top, left: a.left, width: a.right - a.left, height: a.bottom - a.top }); cover(usable() ? a : null); only(usable() ? target : null); }
    const clampX = x => Math.min(innerWidth - w - EDGE, Math.max(EDGE, x)), midX = clampX((a.left + a.right - w) / 2), low = innerHeight - h - EDGE;
    let at;
    if (a.bottom + GAP <= low) at = [midX, a.bottom + GAP];
    else if (a.top - GAP - h >= EDGE) at = [midX, a.top - GAP - h];
    else if (a.top - h >= 4) at = [midX, (a.top - h) / 2];           // a tight fit
    else if (a.right + GAP + w + EDGE <= innerWidth) at = [a.right + GAP, Math.min(low, Math.max(EDGE, a.top))];
    else if (a.left - GAP - w >= EDGE) at = [a.left - GAP - w, Math.min(low, Math.max(EDGE, a.top))];
    else at = [clampX(innerWidth), low];                             // too big to sit beside: cover its lower corner
    put(card, { left: at[0], top: Math.max(4, at[1]) });
  }

  /* ---------- opening and closing ---------- */
  function build() {
    box = document.createElement('dialog'); box.id = 'tour'; box.setAttribute('aria-labelledby', 'trTitle');
    box.innerHTML = '<div class="trShade"></div>'.repeat(4) + '<div id="trRing" class="none"></div><div id="trCard"></div>';
    document.body.append(box);
    box.addEventListener('click', e => {
      e.stopPropagation();                                          // a tap on the card must not close the page's own menus
      const b = e.target.closest('button'), act = b?.dataset.tr; if (!b) return;
      if (b.dataset.part) visit(list().find(s => s.part === b.dataset.part));
      else if (act === 'next') move(1);
      else if (act === 'resume') visit(resume());
      else if (act === 'back') move(-1);
      else if (act === 'show') { if (!ready || !now()) return; b.disabled = true; b.textContent = 'Watch\u2026'; now().show(note); }
      else { box.close(); if (act === 'done') window.scrollTo({ top: 0 }); }
    });
    box.addEventListener('close', () => {
      cancelAnimationFrame(frame); leave(); stop = null; free(); delete history.pushState;
      if (readWas) lset('lastRead', readWas); else try { localStorage.removeItem('lastRead'); } catch (e) {}      // the tour's chapters are not where they left off
      drawStart(); label();
    });
  }
  function move(by) { const all = list(), s = all[all.indexOf(stop) + by]; if (s) visit(s); }
  /* The offer: "Not now" puts it away until their next visit; ticking the box, or going past the first card, ends it for good. */
  const ended = yes => { if (yes) lset('tourSeen', '1'); else try { localStorage.removeItem('tourSeen'); } catch (e) {} };
  function label() {                                                // under More, the tour says when there is a place to pick up
    const was = kept(), a = document.querySelector('#menu [data-tour] span'); if (!a) return;
    a.firstChild.data = was ? 'Continue the tour' : 'Take the tour'; a.querySelector('small').textContent = was ? `You left off at ${was.title}` : 'Try everything the app can do';
  }
  function later() { sset('tourLater', '1'); $('#trInvite').hidden = true; }
  function open() {
    if (!box) build();
    if (box.open) return;
    later(); menu(false); settings(false);
    readWas = ls('lastRead', ''); tried.clear();
    history.pushState({}, '', location.href);                       // one entry for the whole tour, so Back leaves it
    history.pushState = (...a) => history.replaceState(...a);       // until it closes, the pages they open share that entry
    box.show(); visit(STOPS[0]); frame = requestAnimationFrame(follow);
  }

  const on = () => !!box?.open;
  window.addEventListener('popstate', () => { if (on()) box.close(); });
  window.addEventListener('keydown', e => { if (e.key === 'Escape' && on() && !document.querySelector('dialog:modal')) { e.stopPropagation(); box.close(); } }, true);
  window.addEventListener('click', e => { if (on() && !now()?.links && e.target.closest?.('a[href]') && !e.target.closest('dialog')) { e.preventDefault(); e.stopPropagation(); } }, true);      // links would wander off
  for (const t of ['wheel', 'touchmove']) window.addEventListener(t, () => { held = true; }, { passive: true });      // their scroll wins over ours
  document.addEventListener('click', e => {
    if (e.target.closest('[data-tour]')) { e.preventDefault(); open(); }
    else if (e.target.closest('[data-tour-no]')) later();
  });
  $('#trNever').addEventListener('change', e => ended(e.target.checked));
  return {
    start() {
      label();
      const p = new URLSearchParams(location.search);
      if (p.has('tour')) { history.replaceState({}, '', '/'); open(); }
      else $('#trInvite').hidden = !!(ls('tourSeen', '') || sget('tourLater') || NT.due());      // one invitation at a time
    },
  };
})();
