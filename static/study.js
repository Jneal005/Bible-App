/* Studying the Bible: reading plans, progress, memorizing, and what you can do with one verse (words, notes, sharing).
   Everything is kept in this browser, and in the account when signed in (account.js). What each kind holds:
     chapters  'John 3'      -> { at }                        when it was last finished
     days      '2027-01-01'  -> { at }                        a day on which a chapter was finished
     plans     'john'        -> { start, at }                 a plan day is done once all its chapters were finished after start
     memory    'John 3:16'   -> { text, link, level, due, at }   level 0 is new; due is the next day to practise it
     notes     'John 3:16'   -> { text, verse, link, at } */
const STUDY = (() => {
  const all = kind => jget(kind, '{}') || {}, put = (kind, o) => lset(kind, JSON.stringify(o));
  const dayKey = (d = new Date()) => [d.getFullYear(), d.getMonth() + 1, d.getDate()].map(n => String(n).padStart(2, '0')).join('-');
  const daysOn = n => { const d = new Date(); d.setDate(d.getDate() + n); return dayKey(d); };
  const pretty = key => key <= daysOn(0) ? 'today' : key === daysOn(1) ? 'tomorrow' : new Date(key + 'T12:00').toLocaleDateString(undefined, { month: 'long', day: 'numeric' });
  const touring = () => !!document.getElementById('tour')?.open;
  const split = ch => { const m = ch.match(/^(.+) (\d+)$/); return [m[1], +m[2]]; };
  const chUrl = ch => readUrl(...split(ch));
  const CHECK = '<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>';
  const plural = (n, one, many = one + 's') => `${n.toLocaleString()} ${n === 1 ? one : many}`;

  /* ---------- plans ---------- */
  let PLANS = null;
  async function load() { if (!PLANS) PLANS = await api('/api/plans'); if (!books.length) await loadBooks(); return PLANS; }
  function state(p) {                                    // where someone is in a plan; null if they haven't started it
    const mine = all('plans')[p.id]; if (!mine) return null;
    const read = all('chapters'), has = ch => (read[ch]?.at || 0) >= mine.start, done = p.days.map(d => d.every(has));
    const at = done.indexOf(false);
    return { start: mine.start, done, has, at, count: done.filter(Boolean).length, next: at < 0 ? null : p.days[at].find(ch => !has(ch)) };
  }
  const active = () => (PLANS || []).map(p => ({ p, s: state(p) })).filter(x => x.s && x.s.at >= 0).sort((a, b) => b.s.start - a.s.start);

  /* ---------- finishing a chapter ---------- */
  let open = null, before = null;                       // open: the chapter in the reader and when it was opened. before: for Undo
  function finish(ch, { quiet = false } = {}) {
    const read = all('chapters'), days = all('days'), today = dayKey();
    before = { ch, was: read[ch], day: days[today] };
    read[ch] = { at: Date.now() }; put('chapters', read);
    if (!days[today]) { days[today] = { at: Date.now() }; const old = daysOn(-100); for (const k in days) if (k < old) delete days[k]; put('days', days); }
    if (!quiet) USAGE.did('chapter');
    changed();
  }
  function undo() {
    const read = all('chapters'), days = all('days');
    if (before.was) read[before.ch] = before.was; else delete read[before.ch];
    if (!before.day) delete days[dayKey()];
    put('chapters', read); put('days', days); before = null;
    if (open) open.skip = true;                          // they said no: don't tick it again by itself
    changed();
  }
  function changed() { drawEnd(); drawHomeCard(); if (!$('#plans').hidden) drawPlans(); note(); }

  /* Called by the reader whenever a chapter is shown. Reaching the end ticks it, unless it went by too fast to have been read. */
  function chapter(book, n, verses) {
    const ch = `${book} ${n}`, words = verses.reduce((t, v) => t + v.text.split(' ').length, 0);
    open = { ch, at: Date.now(), need: Math.max(15, words / 12) * 1000, skip: false };      // 12 words a second: three times a quick reader
    before = null; drawEnd(); marks();
    if (!PLANS && Object.keys(all('plans')).length) load().then(() => { drawEnd(); note(); }).catch(() => {});
  }
  setInterval(() => {
    if (!open || open.skip || document.hidden || $('#read').hidden || touring() || Date.now() - open.at < open.need) return;
    const r = $('#rdone')?.getBoundingClientRect();
    if (r && r.top < innerHeight && (all('chapters')[open.ch]?.at || 0) < open.at) finish(open.ch);
  }, 1000);
  function drawEnd() {
    const box = $('#rdone'); if (!box || !open) return;
    const at = all('chapters')[open.ch]?.at || 0, now = at >= open.at, mine = [];
    for (const p of PLANS || []) {
      const s = state(p), d = s ? p.days.findIndex(day => day.includes(open.ch)) : -1;
      if (d < 0 || !(d === s.at || now)) continue;
      const more = p.days[d].find(ch => !s.has(ch)), day = `Day ${d + 1} of ${p.days.length}`, title = `<a class="nav" href="/?tab=plans">${esc(p.title)}</a>`;
      if (more && more !== open.ch) mine.push(`<p>${title}, ${day}. Next today: <a class="nav" href="${chUrl(more)}">${esc(more)}</a></p>`);
      else if (more) mine.push(`<p>${title}, ${day}</p>`);
      else if (s.at < 0) mine.push(`<p><b>You finished ${esc(p.title)}.</b> Well done. <a class="nav" href="/?tab=plans">Choose what to read next</a></p>`);
      else mine.push(`<p>${title}: day ${d + 1} is done. Next is <a class="nav" href="${chUrl(s.next)}">${esc(s.next)}</a>, tomorrow or whenever you\u2019re ready.</p>`);
    }
    const need = !at || (!now && mine.length);
    box.innerHTML = (need ? '<button type="button" data-st="read">Mark as read</button>'
      : `<div class="stRead">${CHECK}<span>${now ? 'You\u2019ve read this chapter' : 'You\u2019ve read this chapter before'}</span>${now && before?.ch === open.ch ? '<button type="button" data-st="undo">Undo</button>' : ''}</div>`) + mine.join('');
  }
  $('#rend').addEventListener('click', e => {
    const act = e.target.closest('[data-st]')?.dataset.st;
    if (act === 'read') finish(open.ch); else if (act === 'undo') undo();
  });

  /* ---------- the plans page ---------- */
  const goal = () => Math.min(7, Math.max(1, +ls('weekGoal', '4') || 4));
  function week() {                                      // Sunday to Saturday, with the days on which a chapter was finished
    const days = all('days'), d = new Date(), today = d.getDay();
    const list = Array.from({ length: 7 }, (_, i) => { const x = new Date(d); x.setDate(d.getDate() - today + i); return { key: dayKey(x), name: x.toLocaleDateString(undefined, { weekday: 'narrow' }), full: x.toLocaleDateString(undefined, { weekday: 'long' }), on: !!days[dayKey(x)], today: i === today }; });
    return { list, n: list.filter(x => x.on).length };
  }
  function weekRow() {
    const w = week(), g = goal();
    return `<div class="stWeek" role="img" aria-label="You have read on ${plural(w.n, 'day')} this week">${w.list.map(x => `<span class="${x.on ? 'on' : ''}${x.today ? ' now' : ''}"><i>${x.on ? CHECK : ''}</i>${x.name}</span>`).join('')}</div>
      <p class="stSay">${w.n >= g ? `<b>You reached your goal this week.</b> ${w.n > g ? `That\u2019s ${w.n} days.` : ''}` : `<b>${w.n} of ${g} days this week.</b> A missed day doesn\u2019t undo the others.`}</p>`;
  }
  const bar = (n, of) => `<div class="stBar" aria-hidden="true"><i style="width:${of ? Math.round(100 * n / of) : 0}%"></i></div>`;
  const length = p => p.days.length === 365 ? 'One year' : plural(p.days.length, 'day');
  const opened = new Set();                              // lists left open stay open when the page is drawn again
  const dayRow = (p, s, d) => `<li><label><input type="checkbox" data-day="${p.id}|${d}"${s.done[d] ? ' checked' : ''}><span>Day ${d + 1}</span></label><span class="stLinks">${p.days[d].map(ch => `<a class="nav" href="${chUrl(ch)}">${esc(ch)}</a>`).join(', ')}</span></li>`;
  const planCard = (p, s) => `<div class="card stPlan" data-plan="${p.id}"><h3>${esc(p.title)}</h3><p class="meta">${s.at < 0 ? `Finished. All ${length(p).toLowerCase()} done.` : `Day ${s.at + 1} of ${p.days.length}`}</p>${bar(s.count, p.days.length)}
      <div class="row">${s.at < 0 ? '<button type="button" data-pl="start">Read it again</button>' : `<a class="btn primary nav" href="${chUrl(s.next)}">Read ${esc(s.next)}</a>`}<button type="button" data-fr="plan" data-plan="${p.id}">Read with a friend</button><button type="button" data-pl="stop">${s.at < 0 ? 'Remove' : 'Stop this plan'}</button></div>
      <details data-open="plan:${p.id}"${opened.has('plan:' + p.id) ? ' open' : ''}><summary>All ${length(p) === 'One year' ? '365 days' : length(p)}</summary><ol class="stDays"></ol></details></div>`;
  function suggested() {                                 // plans that suit the goals from the welcome survey come first
    const goals = jget('survey', '{}')?.goals || [];
    return PLANS.filter(p => !all('plans')[p.id]).sort((a, b) => goals.includes(b.goal) - goals.includes(a.goal));
  }
  const offer = p => `<div class="card stPlan" data-plan="${p.id}"><h3>${esc(p.title)}</h3><p class="meta">${length(p)}</p><p>${esc(p.about)}</p><button type="button" class="primary" data-pl="start">Start</button></div>`;
  async function showPlans() {
    try { await load(); } catch (err) { $('#plMine').innerHTML = '<div class="empty">Reading plans could not be loaded right now.</div>'; return; }
    drawPlans();
  }
  function drawPlans() {
    if (!PLANS) return;
    const mine = PLANS.map(p => ({ p, s: state(p) })).filter(x => x.s).sort((a, b) => (a.s.at < 0) - (b.s.at < 0) || b.s.start - a.s.start), rest = suggested();
    $('#plWeek').innerHTML = `<h3>This week</h3>${weekRow()}<label class="stGoal">My goal <select id="plGoal">${[1, 2, 3, 4, 5, 6, 7].map(n => `<option value="${n}"${n === goal() ? ' selected' : ''}>${plural(n, 'day')} a week</option>`).join('')}</select></label>`;
    $('#plMine').innerHTML = mine.length ? '<h3 class="h3">Your plans</h3>' + mine.map(x => planCard(x.p, x.s)).join('') : '';
    $('#plAll').innerHTML = rest.length ? `<h3 class="h3">${mine.length ? 'More plans' : 'Pick a plan'}</h3><div class="stGrid">${rest.map(offer).join('')}</div>` : '';
    drawBooks(); document.querySelectorAll('#plans details[open]').forEach(fill);
  }
  function drawBooks() {
    const read = all('chapters'), count = b => { let n = 0; for (let c = 1; c <= b.chapters; c++) if (read[`${b.name} ${c}`]) n++; return n; };
    const total = books.reduce((t, b) => t + b.chapters, 0), done = books.reduce((t, b) => t + count(b), 0);
    const said = (jget('survey', '{}')?.books || []).filter(n => { const b = books.find(x => x.name === n); return b && !count(b); });
    const shelf = list => list.map(b => { const n = count(b); return `<details class="stBook" data-open="book:${esc(b.name)}"${opened.has('book:' + b.name) ? ' open' : ''}><summary><span>${esc(b.name)}</span><small>${n === b.chapters ? CHECK + 'All read' : `${n} of ${b.chapters}`}</small>${bar(n, b.chapters)}</summary><div class="stChs"></div></details>`; }).join('');
    $('#plBooks').innerHTML = `<h3 class="h3">Your progress</h3><p class="stSay"><b>${plural(done, 'chapter')} of ${total.toLocaleString()}.</b> A chapter is ticked when you reach the end of it, or when you tap Mark as read.</p>${bar(done, total)}
      ${said.length ? `<div class="note stNote">You told us you\u2019ve read ${said.length === 1 ? esc(said[0]) : plural(said.length, 'book')}. <button type="button" data-pl="said">Add ${said.length === 1 ? 'it' : 'them'} to my progress</button></div>` : ''}
      <h4>Old Testament</h4><div class="stShelf">${shelf(books.slice(0, 39))}</div><h4>New Testament</h4><div class="stShelf">${shelf(books.slice(39))}</div>`;
  }
  function fill(el) {                                    // long lists are written only when they are opened
    const [kind, id] = el.dataset.open.split(/:(.*)/s);
    if (kind === 'plan') { const p = PLANS.find(x => x.id === id), s = state(p); el.querySelector('ol').innerHTML = p.days.map((_, d) => dayRow(p, s, d)).join(''); return; }
    const b = books.find(x => x.name === id), read = all('chapters'), list = Array.from({ length: b.chapters }, (_, i) => i + 1), full = list.every(c => read[`${id} ${c}`]);
    el.querySelector('.stChs').innerHTML = list.map(c => `<a class="nav${read[`${id} ${c}`] ? ' on' : ''}" href="${readUrl(id, c)}" aria-label="Chapter ${c}${read[`${id} ${c}`] ? ', read' : ''}">${c}</a>`).join('') +
      `<button type="button" data-pl="${full ? 'none' : 'book'}" data-book="${esc(id)}">${full ? 'Clear this book' : 'Mark all as read'}</button>`;
  }
  const readBooks = names => { const read = all('chapters'); for (const n of names) { const b = books.find(x => x.name === n); for (let c = 1; c <= b.chapters; c++) read[`${n} ${c}`] ||= { at: 1 }; } put('chapters', read); };      // at 1: read some time before the app, so it never ticks a plan
  $('#plans').addEventListener('toggle', e => { const el = e.target, k = el.dataset?.open; if (!k) return; if (el.open) { opened.add(k); fill(el); } else opened.delete(k); }, true);
  $('#plans').addEventListener('change', e => {
    if (e.target.id === 'plGoal') { lset('weekGoal', e.target.value); drawPlans(); drawHomeCard(); return; }
    const d = e.target.dataset.day; if (!d) return;
    const [id, n] = d.split('|'), days = PLANS.find(p => p.id === id).days[+n], read = all('chapters'), start = all('plans')[id].start, on = e.target.checked;
    for (const ch of days) if (on) { if ((read[ch]?.at || 0) < start) read[ch] = { at: Date.now() }; } else delete read[ch];
    put('chapters', read);
    if (on && !all('days')[dayKey()]) put('days', { ...all('days'), [dayKey()]: { at: Date.now() } });
    changed(); $(`[data-day="${d}"]`)?.focus();
  });
  function start(id) { const mine = all('plans'); mine[id] = { start: Date.now(), at: Date.now() }; put('plans', mine); USAGE.did('plan'); changed(); }
  document.addEventListener('click', e => {
    const b = e.target.closest('[data-pl]'), act = b?.dataset.pl; if (!act) return;
    const id = b.closest('[data-plan]')?.dataset.plan;
    if (act === 'start') { start(id); if (!$('#plans').hidden) { $('#plMine').scrollIntoView({ block: 'start', behavior: 'smooth' }); $('#plMine .btn')?.focus({ preventScroll: true }); } }
    else if (act === 'stop') { const mine = all('plans'); if (!confirm('Take this plan off your list? The chapters you\u2019ve read stay in your progress.')) return; delete mine[id]; put('plans', mine); changed(); }
    else if (act === 'book') { readBooks([b.dataset.book]); changed(); }
    else if (act === 'none') { const read = all('chapters'); for (const k in read) if (split(k)[0] === b.dataset.book) delete read[k]; put('chapters', read); changed(); }
    else if (act === 'said') { readBooks(jget('survey', '{}').books); changed(); }
  });

  /* ---------- Home: what to read today ---------- */
  async function drawHomeCard() {
    if ($('#home').hidden) return;
    try { await load(); } catch (err) { $('#hPlan').hidden = true; return; }
    const now = active()[0], due = dueList().length;
    $('#hPlan').hidden = false;
    $('#hPlan').innerHTML = `<div class="bh"><div><h2>${now ? 'Your reading' : 'Start a reading plan'}</h2><p class="sub">${now ? `${esc(now.p.title)}, day ${now.s.at + 1} of ${now.p.days.length}` : 'A little each day, and always know what comes next.'}</p></div><a class="btn nav" href="/?tab=plans">${now ? 'See plans' : 'See all'}</a></div>` +
      (now || week().n ? `<div class="stHome"><div class="card">${weekRow()}${now ? `<a class="btn primary nav" href="${chUrl(now.s.next)}">Read ${esc(now.s.next)}</a>` : ''}</div>
        ${now ? `<div class="card"><h3>Memorize</h3><p>${due ? `${plural(due, 'verse')} ready to practise.` : Object.keys(all('memory')).length ? 'Nothing to practise today. Your verses will come back when it\u2019s time.' : 'Keep a verse with you. Learn it a few words at a time.'}</p><a class="btn nav" href="/?tab=memory">${due ? 'Practise now' : Object.keys(all('memory')).length ? 'See my verses' : 'Learn a verse'}</a></div>` : offer(suggested()[0] || PLANS[0])}</div>`
        : `<div class="stGrid">${suggested().slice(0, 3).map(offer).join('')}</div>`);
  }

  /* ---------- memorizing ---------- */
  const GAPS = [1, 3, 7, 14, 30, 60, 120];               // days until a verse returns, longer each time it is known
  const IDEAS = ['John 3:16', 'Psalms 23:1', 'Philippians 4:13', 'Proverbs 3:5', 'Joshua 1:9', 'Romans 8:28'];
  const dueList = () => Object.entries(all('memory')).filter(([, m]) => m.due <= dayKey()).sort((a, b) => a[1].due < b[1].due ? -1 : a[1].due > b[1].due ? 1 : a[1].at - b[1].at).map(([ref]) => ref);
  let ME = null;                                         // the practice on screen: { ref, queue, step, typed, result, level (when it began), missed }
  function learn(ref, text, link) {
    const mine = all('memory');
    if (!mine[ref]) { mine[ref] = { text, link, level: 0, due: dayKey(), at: Date.now() }; put('memory', mine); USAGE.did('memorize'); note(); }
  }
  function memorize(ref, text, link) {
    learn(ref, text, link); go('/?tab=memory'); practise([ref]);
  }
  function practise(queue) {
    const ref = queue[0], m = all('memory')[ref]; if (!m) { ME = null; return drawMemory(); }
    ME = { ref, queue: queue.slice(1), step: m.level ? 3 : 0, typed: '', result: null, level: m.level, missed: false }; drawMemory(); $('#mmCard')?.focus();
  }
  const STEPS = ['Read it aloud, slowly, two times.', 'Say it again. Some words are hidden now. Tap a gap to peek.', 'Now only the first letters are left.', 'Type the whole verse from memory. Capitals, commas and small typing slips don\u2019t count.'];
  function gaps(text, step) {                            // the verse with some, most or all of it hidden
    return text.split(' ').map((w, i) => {
      const word = w.match(/[\p{L}\p{N}\u2019'-]+/u)?.[0];
      if (!word || step === 0 || (step === 1 && i % 3 !== 1)) return esc(w);
      const [front, back] = [w.slice(0, w.indexOf(word)), w.slice(w.indexOf(word) + word.length)];
      return `${esc(front)}<button type="button" class="stGap" data-w="${esc(word)}" aria-label="Hidden word, show it" style="min-width:${Math.max(1.6, word.length * .56)}em">${step === 2 ? esc(word[0]) : ''}</button>${esc(back)}`;
    }).join(' ');
  }
  /* Checking what was typed. Meant to be kind: it forgives capitals, punctuation, small slips, today's spelling of an old word,
     and the words a phone's keyboard likes to put in place of old ones. Words left out or swapped for others do count. */
  const ALSO = { thee: 'the you', thou: 'though you', thy: 'they the your', thine: 'thin think your yours', ye: 'he you yes', hath: 'has have hat', hast: 'has have haste', doth: 'does do', dost: 'do does dose', art: 'are', unto: 'to into onto until', saith: 'said says faith', shew: 'show', shall: 'will', shalt: 'shall will salt', wilt: 'will', spake: 'spoke speak', wast: 'was waste', wert: 'were', o: 'oh', oh: 'o', nought: 'naught', upon: 'on', its: 'his', an: 'a', a: 'an' };
  const SMALL = new Set('a an the and but for of to in on that which so then unto upon also o oh yea'.split(' '));
  const bare = t => t.normalize('NFKD').toLowerCase().replace(/\u00e6/g, 'ae').replace(/[\u0300-\u036f\u2018\u2019'\u02bc-]/g, '').replace(/[^\p{L}]+/gu, ' ').trim().split(' ').filter(Boolean);
  function slips(a, b) {                                 // letters to add, drop, change or swap to turn one into the other
    const d = [Array.from({ length: b.length + 1 }, (_, j) => j)];
    for (let i = 1; i <= a.length; i++) {
      d[i] = [i];
      for (let j = 1; j <= b.length; j++) {
        d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] !== b[j - 1]));
        if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
      }
    }
    return d[a.length][b.length];
  }
  const stem = w => w.replace(/e(?:th|st)$|e?s$|e$/, '');        // giveth, gives, give
  const same = (want, got) => want === got || (/e(th|st)$/.test(want) && want.length > 4 && stem(want) === stem(got)) || !!ALSO[want]?.split(' ').includes(got) || (want.length > 3 && got.length > 2 && Math.abs(want.length - got.length) < 3 && slips(want, got) <= (want.length > 6 ? 2 : 1));
  function check(text, typed) {
    const shown = text.split(/\s+/).filter(Boolean), want = shown.map(w => bare(w).join('')), got = bare(typed), n = want.length, k = got.length;
    const best = Array.from({ length: n + 2 }, () => new Array(k + 2).fill(0)), how = Array.from({ length: n + 2 }, () => new Array(k + 2).fill(''));
    for (let i = n; i >= 0; i--) for (let j = k; j >= 0; j--) {      // line the two up so that as many words as possible meet
      if (i === n && j === k) continue;
      const ways = [];
      if (i < n && !want[i]) ways.push([best[i + 1][j], 'none']);                                                       // a dash on its own
      if (i < n && j < k && same(want[i], got[j])) ways.push([best[i + 1][j + 1] + (want[i] === got[j] ? 1.01 : 1), 'one']);
      if (i < n && j + 1 < k && want[i] === got[j] + got[j + 1]) ways.push([best[i + 1][j + 2] + 1, 'split']);          // can not: cannot
      if (i + 1 < n && j < k && want[i] + want[i + 1] === got[j]) ways.push([best[i + 2][j + 1] + 2, 'joined']);        // forever: for ever
      if (i < n) ways.push([best[i + 1][j], 'missed']);
      if (j < k) ways.push([best[i][j + 1], 'extra']);
      [best[i][j], how[i][j]] = ways.reduce((a, b) => b[0] > a[0] ? b : a);
    }
    const ok = new Array(n).fill(true), extra = [];
    for (let i = 0, j = 0; i < n || j < k;) {
      const h = how[i][j];
      if (h === 'extra') extra.push(got[j]); else if (h === 'missed') ok[i] = false;
      i += h === 'extra' ? 0 : h === 'joined' ? 2 : 1; j += h === 'missed' || h === 'none' ? 0 : h === 'split' ? 2 : 1;
    }
    const missed = want.filter((w, i) => !ok[i]), few = Math.floor(n / 10);
    return { words: shown.map((w, i) => ({ w, ok: ok[i] })), missed: missed.length, total: want.filter(Boolean).length,
      knew: missed.length <= few && missed.every(w => SMALL.has(w)) && !extra.some(w => /^(not?|never)$/.test(w)) && extra.length <= Math.max(3, few) };      // a lost \u201cand\u201d in a long verse is all right
  }
  function typing(m) {                                   // the last step: type it, see how it went, and try again if need be
    const r = ME.result;
    if (!r) return `<p class="meta" id="mmHow">${STEPS[3]}</p><textarea id="mmType" rows="5" maxlength="1500" aria-label="${esc(ME.ref)} from memory" aria-describedby="mmHow" placeholder="Start typing\u2026" autocomplete="off" autocorrect="off" autocapitalize="sentences" spellcheck="false" enterkeyhint="done">${esc(ME.typed)}</textarea><p class="meta" id="mmTell" role="alert"></p>
        <div class="row"><button type="button" class="primary" data-mm="check">Check</button><button type="button" data-mm="hint">Show first letters</button><button type="button" data-mm="lost">I don\u2019t remember</button></div>`;
    const title = r.knew ? (r.missed ? 'Well done, you know it. Just a small word got away.' : 'Well done, you typed every word.') : r.lost ? 'That\u2019s all right. Read it slowly, then try typing it.' : r.missed ? `You had ${r.total - r.missed} of ${plural(r.total, 'word')}. The marked ones were missing or different.` : 'Every word is there, with some extra ones added. Here is the verse.';
    return `<p class="mmTitle${r.knew ? ' good' : ''}" role="status">${title}</p><div class="vt stVerse">${r.words.map(x => x.ok || r.lost ? esc(x.w) : `<mark class="mmMiss">${esc(x.w)}</mark>`).join(' ')}</div>
        ${r.knew ? '' : ME.typed.trim() && !r.lost ? `<p class="meta">You typed: ${esc(ME.typed.trim())}</p>` : ''}
        <div class="row">${r.knew ? `<button type="button" class="primary" data-mm="on">${ME.queue.length ? 'Next verse' : 'Done'}</button>` : '<button type="button" class="primary" data-mm="again">Try again</button><button type="button" data-mm="later">Leave it for tomorrow</button>'}</div>`;
  }
  function drawMemory() {
    const mine = all('memory'), refs = Object.keys(mine), due = dueList();
    if (ME && !mine[ME.ref]) ME = null;
    $('#memory .pt + .meta').hidden = !!ME; $('#mmList').hidden = !!ME;
    if (ME) {
      const m = mine[ME.ref];
      $('#mmPractice').innerHTML = `<div class="card" id="mmCard" tabindex="-1"><div class="stTop"><b>${esc(ME.ref)}</b><button type="button" data-mm="close">Close</button></div>
        ${ME.step === 3 ? typing(m) : `<p class="meta">${STEPS[ME.step]}</p><div class="vt stVerse">${gaps(m.text, ME.step)}</div>
        <div class="row"><button type="button" class="primary" data-mm="next">Next</button>${ME.step ? '<button type="button" data-mm="back">Back</button>' : ''}</div>`}</div>`;
      return;
    }
    $('#mmPractice').innerHTML = '';
    const state = m => m.level === 0 ? 'New' : m.level >= GAPS.length ? 'Known by heart' : `Step ${m.level} of ${GAPS.length}`;
    $('#mmList').innerHTML = `<div id="mmSaid" role="status">${said ? `<div class="note stNote">${esc(said)}</div>` : ''}</div>` +
      (due.length ? `<div class="card stDue"><h3>${plural(due.length, 'verse')} to practise</h3><p>Type each one from memory. It takes a minute or two.</p><button type="button" class="primary" data-mm="all">Start</button></div>` : refs.length ? '<div class="card stDue"><h3>Nothing to practise today</h3><p>Each verse comes back after a longer wait every time you know it. That is what makes it stay.</p></div>' : '') +
      `<form id="mmForm" class="row"><input type="text" id="mmQ" maxlength="60" aria-label="Verse to learn" placeholder="Add a verse, like John 3:16" autocomplete="off"><button class="primary">Add</button></form><div id="mmErr" class="meta" role="alert"></div>
      ${IDEAS.some(r => !mine[r]) ? `<div class="chips">${IDEAS.filter(r => !mine[r]).map(r => `<button type="button" class="chip" data-add="${r}">${r}</button>`).join('')}</div>` : ''}
      ${refs.length ? '<h3 class="h3">Your verses</h3>' + refs.sort((a, b) => mine[a].due < mine[b].due ? -1 : 1).map(r => `<div class="verse"><a class="ref nav" href="${mine[r].link}">${esc(r)}</a>${esc(mine[r].text)}<div class="row stRow"><span class="meta">${state(mine[r])} \u00b7 next ${pretty(mine[r].due)}</span><button type="button" data-prac="${esc(r)}">Practise</button><button type="button" data-fr="memory" data-ref="${esc(r)}">With a friend</button><button type="button" data-drop="${esc(r)}">Remove</button></div></div>`).join('') : ''}`;
    said = '';
  }
  let said = '';
  /* What a check changes, kept at once so that closing the page loses nothing. Known the first time: a longer wait. Known only
     after seeing the verse again: back tomorrow, no step lost. Left unknown: back tomorrow, one step down. */
  function keep(how) {
    const mine = all('memory'), m = mine[ME.ref]; if (!m) return;
    const early = m.level > 0 && m.due > dayKey();
    if (how === 'knew' && !early) { m.level = Math.min(GAPS.length, m.level + 1); m.due = daysOn(GAPS[m.level - 1]); }      // practising early is welcome, but doesn't count as having waited
    else if (how === 'after') m.level = Math.max(1, m.level);
    else if (how === 'missed') m.due = daysOn(1);
    else if (how === 'later') m.level = Math.max(1, m.level - 1);
    m.at = Date.now(); put('memory', mine); note();
    said = how === 'knew' || how === 'after' ? `Well done. ${ME.ref} comes back ${pretty(m.due) === 'tomorrow' ? 'tomorrow' : 'on ' + pretty(m.due)}.` : `That\u2019s all right. ${ME.ref} comes back tomorrow.`;
  }
  function judge(result) {
    if (!ME.missed) USAGE.did('practise');
    ME.result = result;
    if (result.knew) keep(ME.missed ? 'after' : 'knew'); else if (!ME.missed) { ME.missed = true; keep('missed'); }
    drawMemory(); $('#mmCard').focus({ preventScroll: true }); $('#mmCard').scrollIntoView({ block: 'nearest' });
  }
  function checkTyped() {
    const m = all('memory')[ME.ref]; if (!m) return drawMemory();
    if (!bare(ME.typed).length) { $('#mmTell').textContent = 'Type what you remember first. Even a few words will do.'; $('#mmType').focus(); return; }
    judge(check(m.text, ME.typed));
  }
  function leave() { if (ME.missed && !ME.result?.knew) keep('later'); const queue = ME.queue; ME = null; return queue; }      // gone without getting it right
  function onward() { const queue = leave(); if (queue.length) practise(queue); else { drawMemory(); window.scrollTo({ top: 0 }); } }
  async function lookup(q) {                             // one verse, however it was typed: 'psalm 23:1' -> Psalms 23:1
    let at; try { at = (await api('/api/search?per_page=1&q=' + encodeURIComponent(q))).passage; } catch (err) { throw new Error('That verse could not be loaded. Please try again.'); }
    if (!at?.exact || !/:\d+$/.test(at.reference)) throw new Error('Please type one verse, such as Romans 8:28.');
    return at;
  }
  async function add(q) {
    $('#mmErr').textContent = '';
    try { const at = await lookup(q); memorize(at.reference, at.text, at.link); } catch (err) { $('#mmErr').textContent = err.message; }
  }
  $('#memory').addEventListener('submit', e => { e.preventDefault(); const q = $('#mmQ').value.trim(); if (q) add(q); });
  $('#memory').addEventListener('input', e => { if (ME && e.target.id === 'mmType') ME.typed = e.target.value; });
  $('#memory').addEventListener('keydown', e => { if (e.target.id === 'mmType' && e.key === 'Enter' && !e.isComposing) { e.preventDefault(); checkTyped(); } });
  $('#memory').addEventListener('click', e => {
    const gap = e.target.closest('.stGap'); if (gap) { const t = document.createElement('mark'); t.textContent = gap.dataset.w; gap.replaceWith(t); return; }
    const b = e.target.closest('button'), act = b?.dataset.mm; if (!b) return;
    if (b.dataset.add) add(b.dataset.add);
    else if (b.dataset.prac) practise([b.dataset.prac]);
    else if (b.dataset.drop) { const mine = all('memory'); delete mine[b.dataset.drop]; put('memory', mine); note(); drawMemory(); }
    else if (act === 'all') practise(dueList());
    else if (act === 'close') { leave(); drawMemory(); }
    else if (act === 'check') checkTyped();
    else if (act === 'lost') judge({ ...check(all('memory')[ME.ref]?.text || '', ''), lost: true });
    else if (act === 'on' || act === 'later') onward();
    else if (act) { if (act === 'next') ME.step++; if (act === 'back' || act === 'hint') ME.step--; if (act === 'again') { ME.result = null; ME.typed = ''; } drawMemory(); $(act === 'again' || ME.step === 3 ? '#mmType' : '#mmCard').focus({ preventScroll: true }); }
  });

  /* ---------- one verse: the tools under the colours in the reader ---------- */
  const TOOLS = [['words', 'i-ask', 'Words'], ['note', 'i-pen', 'Note'], ['memorize', 'i-star', 'Memorize'], ['share', 'i-share', 'Share']];
  const tools = ref => `<div class="stTools">${TOOLS.map(([id, icon, name]) => `<button type="button" data-tool="${id}"><svg class="ic" aria-hidden="true"><use href="#${icon}"/></svg>${name}</button>`).join('')}<a class="nav" href="${relUrl(ref)}"><svg class="ic" aria-hidden="true"><use href="#i-link"/></svg>Related</a></div>`;
  $('#reader').addEventListener('click', e => {
    const mark = e.target.closest('.stMark'), t = e.target.closest('[data-tool]'); if (!mark && !t) return;
    e.stopImmediatePropagation();                        // not a tap on the verse
    const n = mark ? +mark.closest('p').dataset.v : +$('.reader p.picked').dataset.v, v = { ref: hlRef(current.book, current.chapter, n), text: wordsOf(n), link: readUrl(current.book, current.chapter, n) };
    closeHlBar();
    if (mark || t.dataset.tool === 'note') noteBox(v);
    else ({ words: wordBox, memorize: x => memorize(x.ref, x.text, x.link), share: x => share({ ...x, ...UL.words(n) }) })[t.dataset.tool](v);
  }, true);

  let box = null;                                        // one window, used by words, notes and sharing
  function dialog(title, body, onclose) {
    if (!box) {
      box = document.createElement('dialog'); box.id = 'stBox'; box.setAttribute('aria-labelledby', 'stT'); document.body.append(box);
      box.addEventListener('click', e => { if (e.target === box || e.target.closest('[data-x], a.nav')) box.close(); });
      box.addEventListener('close', () => { const f = box.after; box.after = null; f?.(); });
      window.addEventListener('popstate', () => { if (box.open) box.close(); });
    }
    if (box.open) { const f = box.after; box.after = null; f?.(); }
    box.innerHTML = `<div class="stTop"><h2 id="stT" tabindex="-1">${title}</h2><button type="button" data-x aria-label="Close">\u00d7</button></div><div class="stIn">${body}</div>`;
    box.after = onclose; stopSpeech(); if (!box.open) box.showModal(); $('#stT').focus(); return box.querySelector('.stIn');
  }

  /* words */
  async function wordBox(v) {
    USAGE.did('words');
    const into = dialog(`Words in ${esc(v.ref)}`, '<p class="meta">Loading\u2026</p>'), here = into.parentElement.querySelector('#stT'); let w;
    try { w = await api('/api/words?reference=' + encodeURIComponent(v.ref)); } catch (err) { into.innerHTML = `<p>${esc(err.message)}</p>`; return; }
    if (!here.isConnected) return;
    into.innerHTML = `<p class="stVerse">${esc(w.text)}</p>` + (w.old.length ? `<h3>Old words, in today\u2019s English</h3><dl class="stOld">${w.old.map(o => `<dt>${esc(o.word)}</dt><dd>${esc(o.meaning)}</dd>`).join('')}</dl>` : '') +
      (w.words.length ? `<h3>The ${w.words[0].language} behind it</h3><p class="meta">${w.words[0].language === 'Hebrew' ? 'Most of the Old Testament was first written in Hebrew, and a few parts in Aramaic.' : 'The New Testament was first written in Greek.'} Tap a word to see it.</p>` +
        w.words.map(x => `<details class="stWord" data-code="${x.code}"><summary><b>${esc(x.english.join(', '))}</b><span lang="${x.language === 'Hebrew' ? 'he' : 'el'}" dir="auto">${esc(x.word)}</span><i>${esc(x.sounds)}</i></summary>
          <p>${esc(x.meaning)}</p><p class="meta">In the King James Bible: ${x.usual.map(u => `${esc(u.english)} (${u.times.toLocaleString()})`).join(', ')}</p><button type="button" data-places="1">See every verse with this word</button><div class="stPlaces"></div></details>`).join('') : '') +
      (w.old.length || w.words.length ? '<p class="hint">Hebrew and Greek meanings are from Strong\u2019s dictionaries (1890 and 1894). They list what a word can mean, and the verse around it shows which one fits.</p>' : '<p>There is nothing to explain in this verse.</p>');
    into.onclick = async e => {
      const b = e.target.closest('[data-places]'); if (!b) return;
      const d = b.closest('.stWord'), page = +b.dataset.places; b.disabled = true; let r;
      try { r = await api(`/api/word/${d.dataset.code}?page=${page}`); } catch (err) { b.disabled = false; return; }
      d.querySelector('.stPlaces').insertAdjacentHTML('beforeend', (page === 1 ? `<p class="meta">${plural(r.total, 'verse')}</p>` : '') + r.verses.map(x => `<div class="verse"><a class="ref nav" href="${x.link}">${esc(x.reference)}</a>${esc(x.text)}</div>`).join(''));
      if (r.more) { b.dataset.places = page + 1; b.textContent = 'Show more'; b.disabled = false; d.append(b); } else b.remove();
    };
  }

  /* notes */
  function noteBox(v) {
    const had = all('notes')[v.ref];
    const into = dialog(`Note on ${esc(v.ref)}`, `<p class="stVerse">${esc(v.text)}</p><textarea id="stNote" rows="6" maxlength="5000" aria-label="Your note" placeholder="What stands out to you?">${esc(had?.text || '')}</textarea>
      <div class="row"><button type="button" class="primary" data-x>Save</button>${had ? '<button type="button" id="stDel">Delete note</button>' : ''}</div><p class="hint">Other visitors can\u2019t see this. It is kept in ${kept()} and listed in your journal.</p>`, () => {
      const text = $('#stNote').value.trim(), notes = all('notes');      // however the window closes, what they wrote is kept
      if (text === (had?.text || '')) return;
      if (text) notes[v.ref] = { text, verse: v.text, link: v.link, at: Date.now() }; else delete notes[v.ref];
      put('notes', notes); if (text && !had) USAGE.did('note'); marks(); if (!$('#journal').hidden) drawNotes();
    });
    into.querySelector('#stDel')?.addEventListener('click', () => { $('#stNote').value = ''; box.close(); });
    $('#stNote').focus();
  }
  function marks() {                                     // a small pen after every verse that has a note
    if (!current) return;
    const notes = all('notes');
    document.querySelectorAll('.reader p[data-v]').forEach(p => {
      const has = !!notes[hlRef(current.book, current.chapter, +p.dataset.v)], m = p.querySelector('.stMark');
      if (has && !m) p.insertAdjacentHTML('beforeend', ' <button type="button" class="stMark" aria-label="Read your note"><svg class="ic" aria-hidden="true"><use href="#i-pen"/></svg></button>');
      else if (!has && m) m.remove();
    });
  }
  function drawNotes() {
    const notes = all('notes'), refs = Object.keys(notes).sort((a, b) => notes[b].at - notes[a].at);
    $('#ntList').innerHTML = refs.length ? '<h2 class="h3">Your notes</h2>' + refs.map(r => `<div class="verse"><a class="ref nav" href="${notes[r].link}">${esc(r)}</a>${esc(notes[r].verse)}<p class="stMine">${esc(notes[r].text)}</p><button type="button" data-note="${esc(r)}">Edit note</button></div>`).join('') : '';
  }
  $('#ntList').addEventListener('click', e => { const r = e.target.closest('[data-note]')?.dataset.note, n = r && all('notes')[r]; if (n) noteBox({ ref: r, text: n.verse, link: n.link }); });

  /* sharing: the verse drawn on a picture, on this device */
  const SIZE = 1080, PLAIN = { night: ['#121212', '#fff'], paper: ['#f4ecdc', '#2b2118'], red: ['#a81c24', '#fff'] };
  const picture = src => new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = src; });
  function wrap(c, text, width) { const lines = ['']; for (const w of text.split(' ')) { const t = lines.at(-1) ? lines.at(-1) + ' ' + w : w; if (lines.at(-1) && c.measureText(t).width > width) lines.push(w); else lines[lines.length - 1] = t; } return lines; }
  async function paint(canvas, v, look) {
    const plain = PLAIN[look], img = plain ? null : await picture(`/static/verse/${look}.jpg`);
    await Promise.all([document.fonts.load('700 60px Fraunces', v.text), document.fonts.load('600 30px Inter')]).catch(() => {});
    if (canvas.dataset.look !== look) return;            // another one was picked while this loaded
    const c = canvas.getContext('2d'), ink = plain ? plain[1] : '#fff';
    c.fillStyle = plain ? plain[0] : '#20232b'; c.fillRect(0, 0, SIZE, SIZE);
    if (img) {
      const k = Math.max(SIZE / img.width, SIZE / img.height); c.drawImage(img, (SIZE - img.width * k) / 2, (SIZE - img.height * k) / 2, img.width * k, img.height * k);
      const g = c.createLinearGradient(0, 0, 0, SIZE); g.addColorStop(0, 'rgba(12,14,22,.45)'); g.addColorStop(1, 'rgba(12,14,22,.66)'); c.fillStyle = g; c.fillRect(0, 0, SIZE, SIZE);
    }
    let size = 84, lines; const text = `\u201c${v.text}\u201d`;
    do { size -= 2; c.font = `700 ${size}px Fraunces, Georgia, serif`; lines = wrap(c, text, SIZE - 180); } while (lines.length * size * 1.3 > 700 && size > 26);
    c.fillStyle = ink; c.textAlign = 'center'; c.textBaseline = 'middle';
    const tall = lines.length * size * 1.3, top = (SIZE - tall - 90) / 2;
    lines.forEach((l, i) => c.fillText(l, SIZE / 2, top + (i + .5) * size * 1.3));
    c.font = '600 36px Inter, system-ui, sans-serif'; c.fillText(v.ref, SIZE / 2, top + tall + 60);
    c.globalAlpha = .8; c.font = '500 24px Inter, system-ui, sans-serif'; c.fillText(UL.nameOf(v.from || 'KJV'), SIZE / 2, top + tall + 106); c.globalAlpha = 1;
  }
  async function share(v) {
    const looks = [...VPICS, ...Object.keys(PLAIN)], url = new URL(v.link, location.origin).href, words = `\u201c${v.text}\u201d ${v.ref} (${v.from || 'KJV'})`;
    const into = dialog(`Share ${esc(v.ref)}`, `<canvas id="stPic" width="${SIZE}" height="${SIZE}" role="img" aria-label="${esc(v.ref)} on a picture"></canvas>
      <div class="stLooks" role="group" aria-label="Background">${looks.map(l => `<button type="button" data-look="${l}" aria-label="${l[0].toUpperCase() + l.slice(1)}" style="background:${PLAIN[l] ? PLAIN[l][0] : `url(/static/verse/${l}.jpg) center/cover`}"></button>`).join('')}</div>
      <div class="row"><button type="button" class="primary" data-sh="share">Share picture</button><button type="button" data-fr="verse" data-ref="${esc(v.ref + (v.from ? ` (${v.from})` : ''))}">Send to a friend</button><button type="button" data-sh="save">Save picture</button><button type="button" data-sh="copy">Copy words</button>${UL.others(v.ref) ? '<button type="button" data-sh="more">Add more verses</button>' : ''}</div><p class="meta" id="stSaid" role="status"></p>`);
    const canvas = $('#stPic'), say = t => { const e = $('#stSaid'); if (e) e.textContent = t; }; let file = null;
    const pick = async look => {                         // the file is ready before the tap, because phones only share during one
      canvas.dataset.look = look; file = null; into.querySelectorAll('[data-look]').forEach(b => b.setAttribute('aria-pressed', b.dataset.look === look));
      try { await paint(canvas, v, look); } catch (err) { if (!PLAIN[look]) return pick('night'); throw err; }
      const blob = await new Promise(ok => canvas.toBlob(ok, 'image/jpeg', .92));
      if (canvas.dataset.look === look && blob) file = new File([blob], v.ref.replace(/[ :]/g, '-') + '.jpg', { type: 'image/jpeg' });
    };
    const able = () => { try { return !!file && !!navigator.canShare?.({ files: [file] }); } catch (err) { return false; } };
    const save = () => { const a = document.createElement('a'); a.href = URL.createObjectURL(file); a.download = file.name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 10000); };
    into.onclick = async e => {
      const look = e.target.closest('[data-look]')?.dataset.look, act = e.target.closest('[data-sh]')?.dataset.sh;
      if (look) { say(''); pick(look); return; }
      if (!act) return;
      if (act === 'more') { UL.send([v.ref]); return; }
      if (act !== 'copy' && !file) { say('The picture is still being made. Try again in a moment.'); return; }
      try {
        if (act === 'copy') { await navigator.clipboard.writeText(`${words}\n${url}`); say('Copied. Paste it into a message.'); }
        else if (act === 'save') { save(); say('Saved to your downloads.'); }
        else await navigator.share({ files: [file], text: `${words}\n${url}` });
        USAGE.did('share');
      } catch (err) { if (err.name !== 'AbortError') say(act === 'copy' ? 'This browser wouldn\u2019t copy it.' : 'This browser couldn\u2019t share it. Try Save picture.'); }
    };
    await pick(VPICS[[...v.ref].reduce((n, c) => n + c.charCodeAt(0), 0) % VPICS.length]);
    if (!able() && canvas.isConnected) { into.querySelector('[data-sh=share]').remove(); into.querySelector('[data-sh=save]').classList.add('primary'); }      // most computers can't hand a picture to other apps
  }

  /* What the notifications may say, worked out here and kept on this device (notify.js, sw.js): the next reading in a plan,
     and the verses being learned with the day each is due. */
  function note() {
    const now = active()[0];
    NT.note({ plan: now ? { title: now.p.title, day: now.s.at + 1, of: now.p.days.length, next: now.s.next } : null,
      verses: Object.entries(all('memory')).sort((a, b) => a[1].due < b[1].due ? -1 : 1).slice(0, 20).map(([ref, m]) => ({ ref, due: m.due, start: m.text.split(' ').slice(0, 6).join(' ') })) });
  }
  return {
    dialog, lookup, learn, memorize,
    begin(id) { const mine = all('plans')[id]; if (!mine || state(PLANS.find(p => p.id === id))?.at < 0) start(id); },      // unless they are already in the middle of it
    habit: () => ({ plan: PLANS ? active().length > 0 : Object.keys(all('plans')).length > 0, week: Object.keys(all('days')).filter(k => k > daysOn(-7)).length, fresh: !Object.keys(all('chapters')).length }),      // for the invite message in friends.js
    chapter, finish, share, showPlans, drawHomeCard, drawNotes, tools, load,
    showMemory() { if (ME) leave(); drawMemory(); },
    async next(id) { if (!Object.keys(all('plans')).length) return null; try { await load(); } catch (err) { return null; } const now = active().find(x => !id || x.p.id === id); return now ? chUrl(now.s.next) : null; },
    redraw() { marks(); changed(); if (!$('#memory').hidden && !ME) drawMemory(); if (!$('#journal').hidden) drawNotes(); },
    start() { if (Object.keys(all('plans')).length) load().then(note).catch(() => {}); },
  };
})();
