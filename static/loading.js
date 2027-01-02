/* The loading animation: a small Bible whose pages turn, used wherever the app waits for something.
   LOAD.html(text)            the book with words under it, to put where the answer will appear
   LOAD.html(text, 'line')    a small book beside the words, for one line, a button or a note
   LOAD.into(el, text, wait)  shows the book in `el` if it has nothing in it yet, until the promise `wait` ends; returns `wait`
   Nothing else has to be done for a new feature: any other request someone is waiting for shows the floating book by itself.
   Loaded in <head>, before anything asks the server for something. The look is in loading.css, which also holds the book
   back for a moment, so a quick answer never makes it flash. */
const LOAD = (() => {
  const safe = s => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const html = (text = 'Loading\u2026', kind = '') => `<span class="ld ${kind}" role="status"><span class="ldBook" aria-hidden="true"><i></i><i></i><i></i><b></b></span><span class="ldSay">${safe(text)}</span></span>`;
  function into(el, text, wait) {
    if (![...el.children].every(c => c.matches('.ld, .empty')) || !el.children.length && el.textContent.trim()) return wait;      // what is there stays until the new answer comes, and the floating book shows
    el.innerHTML = html(text); const mine = el.firstElementChild, done = () => mine.remove();
    wait.then(done, done); return wait;
  }

  /* ---------- the floating book: for every request that follows a tap, unless the page already shows a book ---------- */
  const QUIET = /^\/api\/(version|push\/key|friends\/news|account$|account\/sync)/;      // the app's own errands, which nobody waits for
  const AFTER = 400, TAP = 1500, CHAIN = 300;      // ms: how long a wait is before it shows, and how soon after a tap, or after another wait, a request belongs to it
  let n = 0, until = performance.now() + TAP, timer = 0, box = null;
  const now = () => { until = performance.now() + TAP; };
  for (const t of ['click', 'submit', 'change', 'popstate']) addEventListener(t, now, true);
  addEventListener('input', e => { if (e.target.tagName === 'INPUT') now(); }, true);      // searches as you type
  addEventListener('keydown', e => { if (e.key === 'Enter') now(); }, true);

  const inView = e => { const r = e.getBoundingClientRect(); return r.width && r.bottom > 0 && r.top < innerHeight; };
  function float() {
    timer = 0; if (!n || !document.body) return;
    if ([...document.querySelectorAll('.ld')].some(e => e.parentElement !== box && inView(e))) { timer = setTimeout(float, 200); return; }
    if (!box) { box = document.createElement('div'); box.id = 'ldFloat'; if (box.showPopover) box.popover = 'manual'; document.body.append(box); }
    box.innerHTML = html(); box.classList.add('on'); try { box.showPopover?.(); } catch (e) {}      // a popover, so it is also seen above an open window
  }
  function end() {
    n--; until = Math.max(until, performance.now() + CHAIN);
    setTimeout(() => {                                   // one wait is often several requests: don't blink between them
      if (n) return; clearTimeout(timer); timer = 0;
      if (box?.classList.contains('on')) { box.classList.remove('on'); try { box.hidePopover?.(); } catch (e) {} box.innerHTML = ''; }
    }, 120);
  }
  const ask = window.fetch;
  window.fetch = function (what, opt) {
    const wait = ask.apply(this, arguments), url = String(what?.url || what);
    if (url.startsWith('/api/') && !QUIET.test(url) && !(url === '/api/usage' && opt?.method === 'POST') && (n || performance.now() < until)) {
      n++; timer = timer || setTimeout(float, AFTER); wait.then(end, end);
    }
    return wait;
  };

  /* ---------- pictures: loading.css gives one that hasn't arrived a soft glow ---------- */
  for (const t of ['load', 'error']) document.addEventListener(t, e => { if (e.target.tagName === 'IMG') e.target.dataset.in = ''; }, true);

  return { html, into };
})();
