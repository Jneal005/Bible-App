/* Picture book mode: a shelf of stories told in paintings and photos, and a book that opens over the whole screen.
   Uses the app's own go(), esc(), speak() and stopSpeech(); verses come from /api/chapter. */
const PBK = (() => {
  const chapters = {};
  const still = matchMedia('(prefers-reduced-motion:reduce)');
  const url = (id, n) => '/?tab=picture' + (id ? `&book=${id}` + (n > 1 ? `&page=${n}` : '') : '');
  let st = null, n = 0, box = null, auto = false, turning = false, raf = 0, aim = [0, 0], pos = [0, 0];

  /* ---------- the picture: a painting or a photo, with a slow camera move towards the part that matters ---------- */
  function sceneHtml(pg, small) {
    return `<div class="pb-scene"><div class="pb-cam"><div class="pb-zoom" style="transform-origin:${pg.at}"><img src="/static/stories/${pg.pic}.jpg" alt="${esc(pg.alt)}" style="object-position:${pg.at}"${small ? ' loading="lazy"' : ''} draggable="false"></div></div>${small ? '' : `<span class="pb-by">${esc(pg.by)}</span>`}</div>`;
  }
  const tidy = t => t.replace(/\s+([,.;:?!)])/g, '$1').replace(/\(\s+/g, '(');
  const bookOf = (s, pg) => pg.b || s.book;
  async function chapter(book, ch) {
    const key = book + ch;
    if (!chapters[key]) { const r = await fetch(`/api/chapter/${encodeURIComponent(book)}/${ch}`); if (!r.ok) throw new Error('chapter'); chapters[key] = await r.json(); }
    return chapters[key];
  }
  function refOf(s, pg) {                                              // "Genesis 1:3-5" or "Genesis 1:6, 8"
    const [ch, vs] = pg.v, run = vs.every((v, i) => !i || v === vs[i - 1] + 1);
    return `${bookOf(s, pg)} ${ch}:${run && vs.length > 1 ? vs[0] + '\u2013' + vs.at(-1) : vs.join(', ')}`;
  }
  async function pageEl(i) {
    const el = document.createElement('div'); el.className = 'pb-page';
    if (i >= st.pages.length) {
      const next = PB_STORIES[(PB_STORIES.indexOf(st) + 1) % PB_STORIES.length], pg = st.pages[0];
      el.innerHTML = `<div class="pb-end"><h3>The end</h3><p>You can read the full story in ${esc(st.where).replace(/(\d[\d\u2013]*)/g, '<span style="white-space:nowrap">$1</span>')}.</p><div class="row"><button type="button" class="pb-main" data-pb="open" data-id="${next.id}">Next: ${esc(next.title)}</button><button type="button" data-pb="bible" data-url="${esc(readUrl(bookOf(st, pg), pg.v[0], pg.v[1][0]))}">Open the Bible here</button><button type="button" data-pb="first">Read it again</button></div></div>`;
      return el;
    }
    const pg = st.pages[i]; let text;
    if (!books.length) await loadBooks().catch(() => {});
    if (st) NV.prepare(tapeOf(pg), true);                                // its recording, before they ask for it
    try { const c = await chapter(bookOf(st, pg), pg.v[0]);
      text = pg.v[1].map(v => c.verses.find(x => x.verse === v)).filter(Boolean).map((v, i) => { const t = tidy(v.text); return i ? `<p><sup>${v.verse}</sup>${esc(t)}</p>` : `<p><span class="pb-cap">${esc(t[0])}</span>${esc(t.slice(1))}</p>`; }).join('');
    } catch (e) { text = '<div>The words for this page could not be loaded. Check your connection, then turn the page back and forth to try again.</div>'; }
    el.innerHTML = `<div class="pb-pic">${sceneHtml(pg)}</div><div class="pb-text" tabindex="0">${text}<span class="pb-ref">${esc(refOf(st, pg))}</span></div>`;
    return el;
  }

  function fit(page) {                                                   // long passages: ease the type down until the page holds them
    const t = (page instanceof Element ? page : box)?.querySelector('.pb-text'); if (!t) return;
    t.style.fontSize = ''; let px = parseFloat(getComputedStyle(t).fontSize);
    while (t.scrollHeight > t.clientHeight + 1 && px > 15) t.style.fontSize = (px -= .5) + 'px';
  }
  addEventListener('resize', fit); document.fonts?.addEventListener?.('loadingdone', fit);

  /* ---------- turning pages ---------- */
  async function turn(to) {
    if (turning || !st || to < 0 || to > st.pages.length || to === n) return;
    const reading = auto; hush(); auto = reading;
    turning = true; const story = st, fwd = to > n, old = box.querySelector('.pb-page'), next = await pageEl(to);
    if (st !== story) { turning = false; return; }                       // the book was closed while the page loaded
    n = to; history.replaceState({}, '', url(st.id, n + 1)); controls();
    const book = box.querySelector('.pb-book');
    if (still.matches || !old) { old?.remove(); book.append(next); fit(); finish(); return; }
    old.classList.add('pb-turning');                                     // the page on its way out holds still, which keeps the turn smooth
    if (fwd) { book.prepend(next); old.classList.add('turnOut'); } else { book.append(next); next.classList.add('turnIn'); }
    fit(next);
    const mover = fwd ? old : next; let done = false;
    const end = () => { if (done) return; done = true; old.remove(); next.classList.remove('turnIn'); finish(); };
    mover.addEventListener('animationend', e => { if (e.target === mover && e.animationName === 'pb-out') end(); }); setTimeout(end, 1300);
  }
  function ahead() { const p = st?.pages[n + 1]; if (p) { new Image().src = `/static/stories/${p.pic}.jpg`; NV.prepare(tapeOf(p), true); } }   // the next picture and recording are ready before the page turns
  function finish() { turning = false; ahead(); if (auto && st) say(); }
  function controls() {
    const last = st.pages.length;
    box.querySelector('[data-pb=prev]').disabled = n === 0; box.querySelector('[data-pb=next]').disabled = n === last;
    box.querySelector('.pb-dots').innerHTML = st.pages.map((_, i) => `<button type="button" data-pb="to" data-n="${i}" aria-label="Page ${i + 1}"${i === n ? ' aria-current="page"' : ''}><i></i></button>`).join('');
    const b = box.querySelector('[data-pb=read]'); b.classList.toggle('pb-on', auto); b.innerHTML = auto ? '\u25a0 <span>Stop</span>' : '\u25b6 <span>Read to me</span>'; b.style.visibility = n === last && !auto ? 'hidden' : '';
  }

  /* ---------- read to me: reads the page, then turns it ---------- */
  function hush() { auto = false; stopSpeech(); if (box) controls(); }
  const tapeOf = pg => NV.tape('KJV', books.findIndex(b => b.name === bookOf(st, pg)), ...pg.v);
  function say() {
    if (n >= st.pages.length) { hush(); return; }
    const page = box.querySelector('.pb-page'), t0 = Date.now(), ps = [...page.querySelectorAll('.pb-text p')];
    if (!ps.length) { hush(); return; }
    speak(ps.map(el => ({ el, text: [...el.childNodes].filter(x => x.nodeName !== 'SUP').map(x => x.textContent).join('') })), () => {
      if (Date.now() - t0 < 700) { hush(); alert('This browser has no voice for reading aloud.'); return; }   // nothing was actually spoken
      if (auto && st) setTimeout(() => auto && st && turn(n + 1), 900);
    }, tapeOf(st.pages[n]));
  }

  /* ---------- drift: the picture leans gently with the mouse, and sways a little by itself ---------- */
  function drift(t) {
    raf = requestAnimationFrame(drift);
    const tx = aim[0] + Math.sin(t / 4300) * .35, ty = aim[1] + Math.cos(t / 5600) * .2;
    pos[0] += (tx - pos[0]) * .05; pos[1] += (ty - pos[1]) * .05;
    if (turning || !box) return;
    const cam = box.querySelector('.pb-cam'); if (cam) cam.style.transform = `translate3d(${(-pos[0] * 1.3).toFixed(3)}%,${(-pos[1] * 1).toFixed(3)}%,0)`;
  }

  /* ---------- opening and closing ---------- */
  async function open(story, page) {
    if (st === story && box) { if (page !== n) turn(page); return; }
    USAGE.story('book:' + story.id); close(); st = story; n = Math.max(0, Math.min(page, story.pages.length)); turning = false;
    box = document.createElement('div'); box.id = 'pbReader'; box.setAttribute('role', 'dialog'); box.setAttribute('aria-label', story.title);
    box.innerHTML = `<div class="pb-top"><button type="button" data-pb="close" aria-label="Close the book">\u2715 <span class="pb-word">Close</span></button><b>${esc(story.title)}</b><button type="button" data-pb="read"></button></div>
      <div class="pb-book"></div><div class="pb-bot"><button type="button" data-pb="prev" aria-label="Previous page">\u2190 <span class="pb-word">Back</span></button><div class="pb-dots"></div><button type="button" class="pb-main" data-pb="next" aria-label="Next page"><span class="pb-word">Turn the page</span> \u2192</button></div>`;
    document.body.append(box); document.body.style.overflow = 'hidden'; document.body.classList.add('pb-open'); controls();
    const mine = box, el = await pageEl(n); if (box !== mine) return;
    box.querySelector('.pb-book').append(el); fit(); ahead(); box.querySelector('[data-pb=next]').focus({ preventScroll: true });
    if (!still.matches) raf = requestAnimationFrame(drift);
    let sx = null, sy = 0;                                              // swipe to turn
    box.addEventListener('pointermove', e => { if (e.pointerType === 'mouse') aim = [(e.clientX / innerWidth - .5) * 2, (e.clientY / innerHeight - .5) * 2]; });
    box.addEventListener('touchstart', e => { sx = e.touches.length === 1 ? e.touches[0].clientX : null; sy = e.touches[0].clientY; }, { passive: true });
    box.addEventListener('touchend', e => { if (sx === null) return; const dx = e.changedTouches[0].clientX - sx, dy = e.changedTouches[0].clientY - sy; sx = null; if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.5) turn(n + (dx < 0 ? 1 : -1)); }, { passive: true });
    box.addEventListener('click', e => {
      const b = e.target.closest('[data-pb]');
      if (!b) return;
      const act = b.dataset.pb;
      if (act === 'close') { hush(); go(url()); }
      else if (act === 'prev') turn(n - 1); else if (act === 'next') turn(n + 1); else if (act === 'first') turn(0);
      else if (act === 'to') turn(+b.dataset.n);
      else if (act === 'open') go(url(b.dataset.id)); else if (act === 'bible') go(b.dataset.url);
      else if (act === 'read') { if (auto) hush(); else if (!turning) { auto = true; controls(); say(); } }
    });
  }
  function close() { cancelAnimationFrame(raf); if (!box) return; auto = false; box.remove(); box = null; st = null; document.body.style.overflow = ''; document.body.classList.remove('pb-open'); }
  document.addEventListener('keydown', e => {
    if (!box) return;
    if (e.key === 'ArrowRight' || e.key === 'PageDown') { e.preventDefault(); turn(n + 1); }
    else if (e.key === 'ArrowLeft' || e.key === 'PageUp') { e.preventDefault(); turn(n - 1); }
    else if (e.key === 'Escape') { hush(); go(url()); }
  });

  return {
    close,
    scene: (id, i) => sceneHtml(PB_STORIES.find(s => s.id === id).pages[i], true),   // one picture on its own, for the front page
    show() {                                                            // the Picture Book tab: the shelf, or an open book
      const q = new URLSearchParams(location.search), story = PB_STORIES.find(s => s.id === q.get('book'));
      const shelf = document.getElementById('pbShelf');
      if (!shelf.children.length) {
        shelf.innerHTML = PB_STORIES.map(s => `<button type="button" class="pb-cover" data-id="${s.id}"><span class="pb-spine" style="background:${s.spine}"></span>${sceneHtml(s.pages[s.cover], true)}<span class="pb-ttl"><b>${esc(s.title)}</b><span>${esc(s.where)} \u00b7 ${s.pages.length} pages</span></span></button>`).join('');
        shelf.onclick = e => { const b = e.target.closest('.pb-cover'); if (b) go(url(b.dataset.id)); };
      }
      if (story) open(story, (+q.get('page') || 1) - 1); else close();
    },
    link(book, ch) {                                                    // in the reader: offer the picture book when this chapter has one
      for (const s of PB_STORIES) { const i = s.pages.findIndex(pg => bookOf(s, pg) === book && pg.v[0] === ch);
        if (i >= 0) return `<div id="pbLink"><a class="nav" href="${url(s.id, i + 1)}" style="color:var(--accent);font-weight:600">See this chapter as a picture book \u2192</a></div>`; }
      return '';
    },
  };
})();
