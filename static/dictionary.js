/* Dictionary: a page for looking words up, and the card that opens when a word in the Bible is tapped. Tapping words can be
   turned on and off, with the button beside Aa or inside Aa (tapWords in this browser; off until they turn it on,
   because a tap underlines the verse).
   Definitions come from /api/dictionary (app/dictionary.py). Needs the helpers in index.html. */
const DICT = (() => {
  let card = null, asked = 0, resting = false;           // resting: the tour is showing something else a tap does
  const on = () => ls('tapWords', '0') === '1', url = w => '/?tab=dictionary&word=' + encodeURIComponent(w);
  const get = (word, at = '', start = false) => api(`/api/dictionary/word?word=${encodeURIComponent(word)}&at=${encodeURIComponent(at)}&start=${start}`);

  /* ---------- an entry ---------- */
  function linked(text, links) {                         // the verses a Bible dictionary names become links
    const names = Object.keys(links); if (!names.length) return esc(text);
    const any = new RegExp('(' + names.sort((a, b) => b.length - a.length).map(n => n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|') + ')(?!\\d)');
    return text.split(any).map((t, i) => i % 2 ? `<a class="nav" href="${links[t]}">${esc(t)}</a>` : esc(t)).join('');
  }
  const cut = t => { if (t.length <= 230) return t; const s = t.slice(0, 230); return s.slice(0, s.lastIndexOf(' ')).replace(/[ ,;:(]+$/, '') + '\u2026'; };
  function meanings(e, most) {
    const plain = e.english.filter(m => !m.part), rest = e.english.filter(m => m.part);
    return (e.old ? `<p class="dcBig">${rest.length ? '<small>In the King James Bible</small>' : ''}${esc(e.old)}</p>` : '') +
      plain.map(m => `<p class="dcBig">${esc(m.meaning)}</p>`).join('') +
      (rest.length ? `${e.old ? '<h3>Today</h3>' : ''}<ol class="dcList">${rest.slice(0, most).map(m => `<li><i>${m.part}</i> ${esc(m.meaning)}</li>`).join('')}</ol>` : '');
  }
  const behind = list => list.map(b => `<div class="dcBehind"><small>The ${b.language} word here</small><span lang="${b.language === 'Hebrew' ? 'he' : 'el'}" dir="auto">${esc(b.word)}</span> <i>${esc(b.sounds)}</i><p>${esc(b.meaning)}</p></div>`).join('');

  /* ---------- tapping a word in the reader ---------- */
  function wordAt(x, y) {                                // the word under a tap, without having to wrap every word of the Bible in a button
    let node, at;
    if (document.caretPositionFromPoint) { const c = document.caretPositionFromPoint(x, y); node = c?.offsetNode; at = c?.offset; }
    else { const r = document.caretRangeFromPoint?.(x, y); node = r?.startContainer; at = r?.startOffset; }
    const p = node?.nodeType === 3 && node.parentElement.closest('#reader p[data-v]');
    if (!p || node.parentElement.closest('sup, button')) return null;
    for (const m of node.data.matchAll(/\p{L}+(?:[-\u2019']\p{L}+)*/gu)) {
      if (at < m.index || at > m.index + m[0].length) continue;
      const range = document.createRange(); range.setStart(node, m.index); range.setEnd(node, m.index + m[0].length);
      if (![...range.getClientRects()].some(r => x >= r.left - 3 && x <= r.right + 3 && y >= r.top - 4 && y <= r.bottom + 4)) continue;      // beside the text, not on it
      return { word: m[0], p, range, start: /(^|[.?!:][\u201d\u2019"')]*)\s*[\u201c\u2018"'(]*$/.test(node.data.slice(0, m.index)) };
    }
    return null;
  }
  function paint(range) { if (window.Highlight && CSS.highlights) { if (range) CSS.highlights.set('dcword', new Highlight(range)); else CSS.highlights.delete('dcword'); } }
  function close() { asked++; if (!card || card.hidden) return; const had = card.contains(document.activeElement); card.hidden = true; paint(null); if (had) $('#dwBtn').focus({ preventScroll: true }); }
  async function open(t) {
    const my = ++asked, v = t.p.dataset.v, kjv = !$('#reader h2 small'), ref = `${current.book} ${current.chapter}:${v}`;
    closeHlBar(); seen();
    if (!card) {
      card = document.createElement('div'); card.id = 'dwCard'; card.hidden = true; card.setAttribute('role', 'dialog'); card.setAttribute('aria-labelledby', 'dwT'); document.body.append(card);
      card.addEventListener('click', e => {
        if (e.target.closest('[data-dw=x]')) close();
        else if (e.target.closest('[data-dw=verse]')) { const p = card.verse; close(); UL.pick(p); }
      });
    }
    card.verse = t.p; paint(t.range); USAGE.did('define');
    const draw = (title, body, more = '') => {
      card.innerHTML = `<div class="stTop"><h2 id="dwT" tabindex="-1">${title}</h2><button type="button" data-dw="x" aria-label="Close">\u00d7</button></div><div class="dwIn" aria-live="polite">${body}</div>
        <div class="row">${more}<button type="button" data-dw="verse">${t.p.classList.contains('ul') ? `Verse ${v} tools` : `Underline verse ${v}`}</button></div>`;
      card.hidden = false;
      const low = t.range.getBoundingClientRect().bottom + 16 - card.getBoundingClientRect().top;
      if (low > 0) window.scrollBy({ top: low, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' });      // keep the word in sight above the card
    };
    if (!card.hidden) card.querySelector('.dwIn').classList.add('wait'); else draw(esc(t.word), LOAD.html('Looking it up\u2026', 'line'));
    let r; try { r = await get(t.word, kjv ? ref : '', t.start); } catch (err) { if (my === asked) draw(esc(t.word), `<p>${esc(err.status === 404 ? err.message : 'That word could not be looked up. Please try again.')}</p>`); return; }
    if (my !== asked) return;
    const e = r.entries[0], other = r.entries[1];
    draw(`${esc(r.asked)}${e && e.word.toLowerCase() !== r.asked.toLowerCase() ? ` <small>from ${esc(e.word)}</small>` : ''}`,
      (e ? meanings(e, 2) + (e.bible.length && !(e.old || e.english.length) ? `<p>${esc(cut(e.bible[0]))}</p>` : '') + (e.name && !e.bible.length && !e.english.length ? `<p>A name said to mean \u201c${esc(e.name)}\u201d.</p>` : '') : '') +
      (other ? `<p class="meta">It can also be <a class="nav" href="${url(other.word)}">${esc(other.word)}</a>.</p>` : '') + behind(r.behind),
      e ? `<a class="btn primary nav" href="${url(e.word)}">${e.bible.length ? 'Read more' : 'Open in dictionary'}</a>` : '');
  }
  $('#reader').addEventListener('click', e => {          // before the one in underline.js. While verses are being picked, a tap picks another
    if (!on() || resting || $('#hlbar') || e.button || e.target.closest('a, button, #hlbar') || String(getSelection()).trim()) return;
    const t = e.isTrusted && wordAt(e.clientX, e.clientY);
    if (!t) { close(); return; }
    e.stopImmediatePropagation(); open(t);
  }, true);
  document.addEventListener('click', e => { if (card && !card.hidden && e.target.isConnected && !e.target.closest('#dwCard, #reader')) close(); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && card && !card.hidden) close(); });

  /* ---------- on and off ---------- */
  function seen() { if (!ls('tapWordsSeen', '')) lset('tapWordsSeen', '1'); $('#dwHint').hidden = true; }
  function draw() {
    const yes = on();
    $('#dwBtn').setAttribute('aria-pressed', yes); $('#dwBtn').title = yes ? 'Tap a word to see what it means: on' : 'Tap a word to see what it means: off';
    $('#dwOn').checked = yes; $('#reader').classList.toggle('dwWords', yes); $('#dwHint').hidden = !yes || !!ls('tapWordsSeen', '');
    const tip = $('#dwTip'); if (tip) tip.textContent = yes ? 'Tap a word to see what it means. Tap a verse\u2019s number to underline it.' : 'Tap a verse to underline it, and again to take the line away. Tap several to send them together. Turn on Words, beside Aa, to tap a word and see what it means.';
  }
  let fade;
  function set(yes) {
    lset('tapWords', yes ? '1' : '0'); close(); closeHlBar(); draw();
    const s = $('#dwSaid'); s.textContent = yes ? 'Words are on. Tap any word to see what it means.' : 'Words are off. Tapping a verse underlines it.'; s.hidden = false; clearTimeout(fade); fade = setTimeout(() => { s.hidden = true; }, 3200);
  }
  $('#dwBtn').onclick = () => set(!on());
  $('#dwOn').onchange = e => set(e.target.checked);
  $('#dwHint').addEventListener('click', e => { if (e.target.closest('button')) seen(); });

  /* ---------- the Dictionary page ---------- */
  const KINDS_ = { old: 'Old words', names: 'People and places', all: 'All words' };
  let view = { kind: 'old', q: '' }, turn = 0, timer;
  const here = v => '/?' + new URLSearchParams({ tab: 'dictionary', ...(v.kind !== 'old' ? { kind: v.kind } : {}), ...(v.q ? { q: v.q } : {}) });
  function show() {
    const p = new URLSearchParams(location.search), word = p.get('word');
    $('#dcBrowse').hidden = !!word; $('#dcEntry').hidden = !word;
    if (word) return entry(word);
    view = { kind: KINDS_[p.get('kind')] ? p.get('kind') : 'old', q: (p.get('q') || '').slice(0, 40) };
    if (document.activeElement !== $('#dcQ')) $('#dcQ').value = view.q.length > 1 ? view.q : '';
    list(1);
  }
  async function list(page) {
    const my = ++turn;
    $('#dcKinds').innerHTML = Object.entries(KINDS_).map(([k, n]) => `<button type="button" class="chip" data-kind="${k}" aria-pressed="${k === view.kind}">${n}</button>`).join('');
    $('#dcAZ').innerHTML = [...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'].map(l => `<button type="button" data-letter="${l}" aria-pressed="${view.q.toUpperCase() === l}">${l}</button>`).join('');
    let r; try { r = await LOAD.into($('#dcOut'), 'Opening the dictionary\u2026', api(`/api/dictionary?q=${encodeURIComponent(view.q)}&kind=${view.kind}&page=${page}`)); } catch (err) { if (my === turn) $('#dcOut').innerHTML = `<p>${esc(err.message)}</p>`; return; }
    if (my !== turn) return;
    const rows = r.words.map(w => `<a class="nav" href="${url(w.word)}"><b>${esc(w.word)}</b><span>${esc(w.brief)}</span></a>`).join('');
    $('#dcMore')?.remove();
    if (page > 1) $('#dcOut').insertAdjacentHTML('beforeend', rows);
    else $('#dcOut').innerHTML = (r.form ? `<p class="note dcForm">\u201c${esc(view.q)}\u201d comes from <a class="nav" href="${url(r.form)}"><b>${esc(r.form)}</b></a></p>` : '') +
      `<p class="meta" role="status">${r.total ? `${r.total.toLocaleString()} ${view.kind === 'names' ? (r.total === 1 ? 'name' : 'names') : r.total === 1 ? 'word' : 'words'}${view.q ? ` beginning with \u201c${esc(view.q)}\u201d` : ''}` : r.form ? '' : view.q ? `Nothing in ${KINDS_[view.kind].toLowerCase()} begins with \u201c${esc(view.q)}\u201d.` : ''}</p>` + rows;
    if (r.more) { $('#dcOut').insertAdjacentHTML('afterend', `<button type="button" id="dcMore">Show more</button>`); $('#dcMore').onclick = e => { e.target.disabled = true; list(page + 1); }; }
  }
  async function entry(word) {
    const my = ++turn, out = $('#dcEntry'); out.innerHTML = LOAD.html('Opening the dictionary\u2026');
    const back = '<a class="nav dcBack" href="/?tab=dictionary"><svg class="ic" aria-hidden="true"><use href="#i-left"/></svg>Dictionary</a>';
    let r; try { r = await get(word); } catch (err) { if (my === turn) out.innerHTML = `${back}<h2 class="pt">${esc(word)}</h2><p>${esc(err.message)}</p>`; return; }
    if (my !== turn) return;
    document.title = `${word} \u00b7 Dictionary \u00b7 Scripture`;
    out.innerHTML = back + r.entries.map(e => {
      const paras = e.bible.map(t => `<p>${linked(t, e.links)}</p>`);
      return `<h2 class="pt">${esc(e.word)}</h2>${meanings(e, 9)}${e.name ? `<p class="meta">As a name, it is said to mean \u201c${esc(e.name)}\u201d.</p>` : ''}
        <div class="row"><a class="btn nav" href="/?tab=search&amp;q=${encodeURIComponent(e.word)}">Find it in the Bible</a></div>
        ${paras.length ? `<div class="card dcBible"><h3>From a Bible dictionary</h3>${paras.slice(0, 3).join('')}${paras.length > 3 ? `<details><summary>Read the rest</summary>${paras.slice(3).join('')}</details>` : ''}<p class="hint">${esc(e.source)}. Some of what it says about history and peoples is out of date. A.V. means the King James Bible, and R.V. a revision of it from 1885.</p></div>` : ''}`;
    }).join('');
  }
  $('#dcQ').addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(() => { view = { kind: $('#dcQ').value.trim() ? 'all' : 'old', q: $('#dcQ').value.trim() }; history.replaceState({}, '', here(view)); list(1); }, 220); });
  $('#dcForm').addEventListener('submit', e => { e.preventDefault(); const q = $('#dcQ').value.trim(); if (q) { clearTimeout(timer); USAGE.did('define'); history.replaceState({}, '', here({ kind: 'all', q })); go(url(q)); } });
  $('#dcBrowse').addEventListener('click', e => {
    const k = e.target.closest('[data-kind]')?.dataset.kind, l = e.target.closest('[data-letter]')?.dataset.letter; if (!k && !l) return;
    if (k) view = { kind: k, q: view.q.length === 1 ? view.q : '' }; else view.q = view.q.toUpperCase() === l ? '' : l;
    $('#dcQ').value = ''; history.replaceState({}, '', here(view)); list(1).then(() => $('#dcBrowse').querySelector(k ? `[data-kind=${k}]` : `[data-letter=${l}]`)?.focus({ preventScroll: true }));
  });
  function sample() {                                    // the tour's "Show me": look up the first long word on the page
    const p = document.querySelector('#reader p[data-v]'), node = p && [...p.childNodes].find(n => n.nodeType === 3), m = node?.data.match(/\p{L}{5,}/u); if (!m) return;
    const range = document.createRange(); range.setStart(node, m.index); range.setEnd(node, m.index + m[0].length); open({ word: m[0], p, range, start: false });
  }
  draw();
  return { sample, show, close, draw, on, set, open: () => !!card && !card.hidden, rest(yes) { resting = yes; if (yes) close(); } };
})();
