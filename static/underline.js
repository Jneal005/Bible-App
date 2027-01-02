/* Underlining: a tap on a verse in the reader underlines it, and the line stays until the verse is tapped again, also after
   leaving the chapter. Kept as `underlines` in this browser, and in the account when signed in: 'John 3:16' -> { text, link, at }.
   The verses tapped since the bar opened are the picked ones (p.picked): the bar's colours and tools are for those. Any
   underlined verses, from any chapter, can be sent together. The words kept and sent are the ones on screen when
   that Bible is in the public domain (`from` says which, if it isn't the KJV), and the King James Version's for the others,
   whose publishers limit copying. */
const UL = (() => {
  const all = () => jget('underlines', '{}'), keep = o => lset('underlines', JSON.stringify(o));
  const refOf = p => hlRef(current.book, current.chapter, +p.dataset.v), verses = () => [...document.querySelectorAll('#reader p[data-v]')];
  const picked = () => verses().filter(p => p.classList.contains('picked'));
  const nameOf = id => (extras || []).find(t => t.id === id)?.name || (id === 'KJV' ? 'King James Version' : id);
  const count = n => `${n} verse${n === 1 ? '' : 's'}`, ic = n => `<svg class="ic" aria-hidden="true"><use href="#i-${n}"/></svg>`;
  function words(v) {                                    // what may be kept and sent for a verse on screen
    const t = (extras || []).find(x => x.id === $('#verSel').value && x.ask), mine = t && aloud.find(x => x.verse === v);      // `ask`: only the public-domain ones have it
    return mine?.text ? { text: mine.text, from: t.id } : { text: wordsOf(v) };
  }
  const split = ref => { const [, book, ch, v] = ref.match(/^(.+) (\d+):(\d+)$/); return { book, ch: +ch, v: +v }; };

  /* ---------- putting verses in order, and side by side into ranges ---------- */
  function sorted(refs) {
    const place = b => books.findIndex(x => x.name === b);
    return refs.map(ref => ({ ref, ...split(ref) })).sort((a, b) => place(a.book) - place(b.book) || a.ch - b.ch || a.v - b.v);
  }
  const MOST = 10;                                       // verses in one range, the most app/friends.py takes
  function passages(refs) {                              // John 3:16, John 3:17 and John 3:19 -> John 3:16-17 and John 3:19
    const held = all(), out = [];
    for (const x of sorted(refs)) {
      const it = held[x.ref], l = out.at(-1), from = it.from || 'KJV';
      if (l && l.book === x.book && l.ch === x.ch && l.to === x.v - 1 && l.from === from && l.to - l.v < MOST - 1) { l.to = x.v; l.text += ' ' + it.text; }
      else out.push({ book: x.book, ch: x.ch, v: x.v, to: x.v, text: it.text, from, link: it.link });
    }
    return out.map(p => ({ ...p, ref: `${p.book} ${p.ch}:${p.v}${p.to > p.v ? '-' + p.to : ''}` }));
  }
  const message = refs => { const list = passages(refs); return list.map(p => `\u201c${p.text}\u201d\n${p.ref} (${p.from})`).join('\n\n') + '\n\n' + new URL(list[0].link, location.origin).href; };
  async function copy(refs, say) {
    try { await navigator.clipboard.writeText(message(refs)); USAGE.did('share'); say('Copied. Paste it into a message.'); } catch (err) { say('This browser wouldn\u2019t copy it.'); }
  }

  /* ---------- in the reader ---------- */
  function paint() {
    if (!current) return;
    const held = all(); let n = 0;
    verses().forEach(p => { const yes = refOf(p) in held; n += yes; p.classList.toggle('ul', yes); if (!yes) p.classList.remove('picked'); });
    const end = $('#ulEnd'); if (end) end.innerHTML = n ? `<button type="button" data-ul="chapter">${ic('share')} Send the ${n === 1 ? 'verse' : count(n)} you underlined here</button>` : '';
  }
  function set(p, yes) {
    const held = all(), ref = refOf(p), v = +p.dataset.v;
    if (yes && !held[ref]) {
      held[ref] = { ...words(v), link: readUrl(current.book, current.chapter, v), at: Date.now() }; USAGE.did('underline');
    }
    if (!yes) delete held[ref];
    keep(held); p.classList.toggle('picked', yes); paint();
  }
  function pick(p) { set(p, true); bar(p); }             // underline it, or keep its line, and open its tools
  function tap(p) { if (p.classList.contains('ul')) { set(p, false); bar(); } else pick(p); }
  function close() { document.getElementById('hlbar')?.remove(); picked().forEach(p => p.classList.remove('picked')); }
  function bar(last) {
    document.getElementById('hlbar')?.remove();
    const on = picked(); if (!on.length) return;
    const one = on.length === 1, hl = H.get(), colors = on.map(p => hl[refOf(p)]?.color || ''), b = document.createElement('div'); b.id = 'hlbar';
    const names = passages(on.map(refOf)).map((p, i) => i ? p.ref.split(':')[1] : p.ref).join(', ');
    b.innerHTML = `<div class="ulTop"><span role="status"><b>${esc(names)}</b>${one ? '<small>Tap more to send them together</small>' : `<small>${count(on.length)} underlined</small>`}</span><button type="button" data-ul="close" aria-label="Close and keep the lines">\u00d7</button></div>` +
      COLORS.map(c => `<button type="button" class="sw hc-${c}${colors.every(x => x === c) ? ' on' : ''}" data-color="${c}" title="${c}" aria-label="Highlight ${c}"></button>`).join('') +
      (colors.some(Boolean) ? '<button type="button" data-color="">Remove colour</button>' : '') +
      (one ? STUDY.tools(refOf(on[0])) : `<div class="stTools ulTools"><button type="button" data-ul="send">${ic('share')}Send</button><button type="button" data-ul="copy">${ic('list')}Copy</button><button type="button" data-ul="clear"><span class="ic" aria-hidden="true">\u00d7</span>Clear lines</button></div>`);
    $('#reader').append(b);
    const low = last ? last.getBoundingClientRect().bottom + 16 - b.getBoundingClientRect().top : 0;
    if (low > 0) window.scrollBy({ top: low, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' });      // keep the verse in sight above the bar
  }
  function color(c) {
    const hl = H.get();
    picked().forEach(p => {
      const v = +p.dataset.v; COLORS.forEach(x => p.classList.remove('hc-' + x));
      if (c) { hl[refOf(p)] = { color: c, text: wordsOf(v), link: readUrl(current.book, current.chapter, v), at: Date.now() }; p.classList.add('hc-' + c); } else delete hl[refOf(p)];
    });
    H.set(hl);
  }
  $('#reader').addEventListener('click', e => {
    const sw = e.target.closest('#hlbar [data-color]'), act = e.target.closest('#hlbar [data-ul]')?.dataset.ul;
    if (sw) { const many = picked().length > 1; color(sw.dataset.color); if (many) bar(); else close(); return; }      // with several picked, they may still want to send them
    if (act === 'close') return close();
    if (act === 'clear') { picked().forEach(p => set(p, false)); return close(); }
    if (act === 'send') return send(picked().map(refOf));
    if (act === 'copy') return copy(picked().map(refOf), t => { const s = $('#hlbar small'); if (s) s.textContent = t; });
    if (e.target.closest('#hlbar')) return;
    const p = e.target.closest('p[data-v]');
    if (p && !String(getSelection()).trim()) tap(p);     // selecting text to copy is not a tap
  });
  $('#rend').addEventListener('click', e => { if (e.target.closest('[data-ul=chapter]')) send(verses().filter(p => p.classList.contains('ul')).map(refOf)); });

  /* ---------- sending: the verses asked for are ticked, and the other underlined ones can be added ---------- */
  async function send(refs) {
    if (!books.length) await loadBooks();
    const held = all(), can = sorted(Object.keys(held).filter(r => held[r].text)).map(x => x.ref), first = can.filter(r => refs.includes(r)), rest = can.filter(r => !refs.includes(r));
    const row = r => `<label class="ulPick"><input type="checkbox" value="${esc(r)}"${refs.includes(r) ? ' checked' : ''}><span><b>${esc(r)}${held[r].from ? ` (${esc(held[r].from)})` : ''}</b>${esc(held[r].text)}</span></label>`;
    const into = STUDY.dialog('Send verses', first.map(row).join('') + (rest.length ? `<details${first.length ? '' : ' open'}><summary>${first.length ? 'Add other' : 'Your'} underlined verses (${rest.length})</summary>${rest.map(row).join('')}</details>` : '') +
      `<div class="ulSend"><div class="row">${navigator.share ? '<button type="button" class="primary" data-ul="share">Share</button>' : ''}<button type="button" data-fr="verse">Send to a friend</button><button type="button" data-ul="copy"${navigator.share ? '' : ' class="primary"'}>Copy</button></div><p class="meta" id="ulSaid" role="status"></p></div>`);
    const ticked = () => [...into.querySelectorAll('input:checked')].map(x => x.value);
    const say = t => { const s = $('#ulSaid'); if (s) s.textContent = t; };
    const draw = () => {
      const on = ticked(), list = passages(on); into.querySelectorAll('.ulSend button').forEach(b => { b.disabled = !on.length; });
      into.querySelector('[data-fr]').dataset.ref = list.map(p => p.ref + (p.from === 'KJV' ? '' : ` (${p.from})`)).join('; ');
      say(on.length ? `${count(on.length)} from the ${[...new Set(list.map(p => nameOf(p.from)))].join(' and ')}` : 'Tick the verses to send.');
    };
    into.onchange = draw; draw();
    into.onclick = async e => {
      const act = e.target.closest('[data-ul]')?.dataset.ul;
      if (act === 'copy') copy(ticked(), say);
      if (act === 'share') try { await navigator.share({ text: message(ticked()) }); USAGE.did('share'); } catch (err) { if (err.name !== 'AbortError') say('This browser couldn\u2019t share them. Try Copy.'); }
    };
  }

  /* ---------- the list in the journal ---------- */
  function list() {
    const held = all(), refs = Object.keys(held).sort((a, b) => held[b].at - held[a].at);
    $('#ulList').innerHTML = refs.length ? `<h2 class="h3">Your underlined verses</h2><p><button type="button" data-ul="all">${ic('share')} Send verses</button></p>` + refs.map(r =>
      `<div class="verse"><a class="ref nav" href="${esc(held[r].link)}">${esc(r)}${held[r].from ? ` (${esc(held[r].from)})` : ''}</a>${esc(held[r].text)} <a href="#" data-unul="${esc(r)}" role="button" aria-label="Remove the line under ${esc(r)}" title="Remove the line" style="color:var(--muted);text-decoration:none;margin-left:8px">\u00d7</a></div>`).join('') : '';
  }
  $('#ulList').addEventListener('click', e => {
    if (e.target.closest('[data-ul=all]')) return send([]);
    const a = e.target.closest('[data-unul]'); if (!a) return;
    e.preventDefault(); const held = all(); delete held[a.dataset.unul]; keep(held); list(); close(); paint();
  });
  return { paint, pick, words, nameOf, close, send, list, others: ref => Object.keys(all()).filter(r => r !== ref).length };
})();
