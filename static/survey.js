/* The welcome survey: two questions on someone's first visit. Which books of the Bible have they read, and what are their
   goals? It can be skipped, and it opens again from More to change the answers. Everything is saved as they tap, in this
   browser: { books: ['Genesis', ...], goals: ['bible', ...], other: 'their own words' } under 'survey'.
   When it closes, usage.js adds the choices to the day's totals, without a name. What they typed is never sent. */
const SURVEY = (() => {
  const GOALS = [['bible', 'To read the entire Bible'], ['faith', 'To grow in faith'], ['learn', 'To learn, get knowledge and wisdom'], ['heard', 'I heard about it']];
  const OLD = 39;                                         // the first 39 books are the Old Testament
  /* New here: this browser remembers nothing about the site yet. 'surveyDue' keeps the survey coming back until it is
     closed, in case they reload first. If the browser can't remember things, never ask, or it would ask every time. */
  try { if (!localStorage.length) localStorage.setItem('surveyDue', '1'); } catch (e) {}
  let box = null, step = 0, names = [], mine;

  const read = () => { const a = jget('survey', '{}') || {}; return { books: a.books || [], goals: a.goals || [], other: a.other || '' }; };
  const keep = () => lset('survey', JSON.stringify(mine));
  const groups = () => ({ old: names.slice(0, OLD), new: names.slice(OLD), all: names });
  const has = list => list.length > 0 && list.every(b => mine.books.includes(b));
  const chip = (attr, label) => `<button type="button" class="chip" ${attr} aria-pressed="false">${label}</button>`;
  const shelf = list => `<div class="chips">${list.map(b => chip(`data-book="${esc(b)}"`, esc(b))).join('')}</div>`;

  function press() {                                      // light up what is chosen, without redrawing, so the list keeps its place
    const g = groups();
    box.querySelectorAll('[data-book]').forEach(b => b.setAttribute('aria-pressed', mine.books.includes(b.dataset.book)));
    box.querySelectorAll('[data-all]').forEach(b => b.setAttribute('aria-pressed', has(g[b.dataset.all])));
  }
  function draw() {
    const g = groups(), first = step === 0;
    box.innerHTML = `<div class="svTop"><div><span>Question ${step + 1} of 2</span><button type="button" data-sv="close" aria-label="Close">\u00d7</button></div>
        <h2 id="svTitle" tabindex="-1">${first ? 'What books of the Bible have you read so far?' : 'What are your goals?'}</h2>
        <p>${first ? 'Tap all that apply. Just starting? Leave it blank.' : 'Choose as many as you like.'}</p></div>
      <div id="svBody">${first
        ? names.length ? `<div class="chips svAll" style="margin-top:0">${chip('data-all="new"', 'Entire New Testament')}${chip('data-all="old"', 'Entire Old Testament')}${chip('data-all="all"', 'Entire Bible')}</div>
          <h3>Old Testament</h3>${shelf(g.old)}<h3>New Testament</h3>${shelf(g.new)}` : '<p>The list of books couldn\u2019t load. You can go on, and add them later from More.</p>'
        : `<div class="svGoals">${GOALS.map(([id, label]) => `<label><input type="checkbox" data-goal="${id}"${mine.goals.includes(id) ? ' checked' : ''}>${label}</label>`).join('')}
          <label class="own">Something else<input type="text" id="svOther" maxlength="200" placeholder="Type your own goal" autocomplete="off" value="${esc(mine.other)}"></label></div>`}</div>
      <p class="svNote">Your choices are counted without your name. Anything you type stays on this device.</p>
      <div class="svEnd">${first ? '<button type="button" data-sv="close">Skip</button><button type="button" class="primary" data-sv="next">Next</button>'
        : '<button type="button" data-sv="back">Back</button><button type="button" class="primary" data-sv="close">Done</button>'}</div>`;
    if (first) press();
    box.querySelector('#svTitle').focus();
  }
  function toggle(list) { mine.books = has(list) ? mine.books.filter(b => !list.includes(b)) : names.filter(b => list.includes(b) || mine.books.includes(b)); keep(); press(); }

  /* What to add to the totals: each choice once per browser, so opening the survey again counts only what is new.
     The names match SURVEY in app/usage.py. */
  function report(firstVisit) {
    const g = groups(), told = jget('surveyTold', '[]'), now = [...mine.books.map(b => 'book:' + (names.indexOf(b) + 1)), ...mine.goals.map(id => 'goal:' + id)];
    for (const k in g) if (has(g[k])) now.push('read:' + k);
    if (mine.other) now.push('goal:own');
    if (now.length) now.push('answered'); else if (firstVisit) now.push('skipped');
    const fresh = now.filter(k => !told.includes(k) && k !== 'book:0');
    if (!fresh.length || ls('usageOff', '') === '1') return;
    USAGE.answered(fresh); lset('surveyTold', JSON.stringify([...told, ...fresh]));
  }

  function build() {
    box = document.createElement('dialog'); box.id = 'survey'; box.setAttribute('aria-labelledby', 'svTitle');
    document.body.append(box);
    box.addEventListener('click', e => {
      const b = e.target.closest('button'); if (!b) return;
      if (b.dataset.book) toggle([b.dataset.book]);
      else if (b.dataset.all) toggle(groups()[b.dataset.all]);
      else if (b.dataset.sv === 'close') box.close();
      else { step = b.dataset.sv === 'next' ? 1 : 0; draw(); }
    });
    box.addEventListener('input', e => {
      if (e.target.id === 'svOther') mine.other = e.target.value.trim();
      else mine.goals = GOALS.map(g => g[0]).filter(id => box.querySelector(`[data-goal=${id}]`).checked);
      keep();
    });
    box.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.id === 'svOther') box.close(); });
    box.addEventListener('close', () => { report(!!ls('surveyDue', '')); try { localStorage.removeItem('surveyDue'); } catch (e) {} lset('surveyDone', '1'); });
  }
  async function open() {
    if (!names.length) { try { names = (books.length ? books : await api('/api/books')).map(b => b.name); } catch (e) {} }
    if (!box) build();
    if (box.open || document.querySelector('dialog[open]')) return;
    mine = read(); step = 0; stopSpeech(); box.showModal(); draw();
  }

  window.addEventListener('popstate', () => { if (box?.open) box.close(); });
  document.addEventListener('click', e => { if (e.target.closest('[data-survey]')) { e.preventDefault(); menu(false); open(); } });
  return {
    start() {
      if (!ls('surveyDue', '') || sget('invited') || document.querySelector('dialog[open]')) return;      // someone who came to answer a friend is asked another day; the tour, opened by its link, goes first
      sset('surveyShown', '1');                           // one pop-up a visit: notify.js waits for the next one
      open();
    },
  };
})();
