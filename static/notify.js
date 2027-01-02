/* Notifications: the page where someone turns them on and picks what they get. What was picked is remembered in this
   browser (pushPrefs, there only while notifications are on) and on the server, which does the sending. */
const NT = (() => {
  const ROWS = [['verse', 'Verse of the day', 'Start your day with Scripture', 8],
                ['learn', 'Question of the day', 'Recall a verse or a Bible fact, so it stays with you', 15],
                ['inspire', 'Encouragement', 'A motivating scripture or saying, once a day', 0],      // app/push.py picks a different hour each day; 0 is on
                ['community', 'Community', 'When there are new prayer requests or testimonies', 12],
                ['reading', 'Reading reminder', 'Only on days you haven\u2019t opened the app', 19],
                ['friends', 'Friends', 'Verses, challenges and prayers from people you\u2019ve added', 0],      // sent the moment it happens; 0 is on
                ['feedback', 'Reviews and ideas', 'Tell us how the app is doing and what to add', 17]];      // Saturdays only: the day and hour are set in app/push.py
  const DEFAULTS = Object.fromEntries(ROWS.map(r => [r[0], r[3]])), OFF = -1;
  const able = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
  const apple = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  let key = null, msg = '', busy = false, seenDay = '';

  function prefs() {
    const p = jget('pushPrefs', 'null');
    if (p) for (const id of ['feedback', 'learn', 'friends', 'inspire']) if (p[id] === undefined) p[id] = Object.values(p).some(h => h !== OFF) ? DEFAULTS[id] : OFF;      // saved before these existed: the server chose the same way
    return p;
  }
  const today = () => new Date().toDateString();
  const clock = h => new Date(2000, 0, 1, h).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  const fixed = id => ['feedback', 'friends', 'inspire'].includes(id);
  const when = (id, h) => id === 'inspire' ? 'at a random time' : id === 'friends' ? 'right away' : id === 'feedback' ? `${new Date(2000, 0, 1).toLocaleDateString([], { weekday: 'long' })}s, ${clock(h)}` : clock(h);      // 1 January 2000 was a Saturday
  const invite = () => document.querySelectorAll('[data-nt-invite]').forEach(e => e.hidden = !!prefs() || !(able || apple));

  /* ---------- talking to the browser and the server ---------- */
  const worker = async () => { await navigator.serviceWorker.register('/sw.js'); return navigator.serviceWorker.ready; };
  const bytes = k => Uint8Array.from(atob(k.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
  const same = (buf, k) => { const a = new Uint8Array(buf || []), b = bytes(k); return a.length === b.length && a.every((x, i) => x === b[i]); };
  async function subscription() {                        // this browser's address, made with the site's current key
    const reg = await worker();
    key = key || (await api('/api/push/key')).key;
    let sub = await reg.pushManager.getSubscription();
    if (sub && !same(sub.options.applicationServerKey, key)) { await sub.unsubscribe(); sub = null; }
    return sub || reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: bytes(key) });
  }
  async function save(hours) {
    const sub = await subscription(), k = sub.toJSON().keys;
    await api('/api/push/save', { method: 'POST', body: JSON.stringify({ endpoint: sub.endpoint, p256dh: k.p256dh, auth: k.auth,
      tz: Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC', ...hours }) });
    lset('pushPrefs', JSON.stringify(hours)); seenDay = today();
    return sub;
  }
  async function turnOn(hours) {
    const answer = await Notification.requestPermission();
    if (answer === 'denied') return;                     // draw() explains how to undo that
    if (answer !== 'granted') throw new Error('Your browser needs your permission first. Tap the button again and choose Allow.');
    try { await save(hours); } catch (err) { throw err.status ? err : new Error('This browser couldn\u2019t turn notifications on. Please check your connection and try again.'); }
    msg = 'Notifications are on.';
  }
  async function turnOff() {
    const sub = await (await worker()).pushManager.getSubscription();
    if (sub) { await api('/api/push/off', { method: 'POST', body: JSON.stringify({ endpoint: sub.endpoint }) }); await sub.unsubscribe(); }
    localStorage.removeItem('pushPrefs'); msg = 'Notifications are off for this device.';
  }
  async function test() { const sub = await subscription(); await api('/api/push/test', { method: 'POST', body: JSON.stringify({ endpoint: sub.endpoint }) }); msg = 'Sent. It should appear in a moment.'; }

  function prepare() { worker().catch(() => {}); if (!key) api('/api/push/key').then(r => key = r.key).catch(() => {}); }      // ready before the tap: Safari only asks during one

  /* ---------- the page ---------- */
  function draw() {
    const box = $('#ntBox'), on = prefs(), hours = on || DEFAULTS, off = busy ? ' disabled' : '';
    const note = msg ? `<div class="note" role="status">${esc(msg)}</div>` : '';
    invite();
    if (!able) {
      box.innerHTML = apple ? `<div class="card"><div class="qt">First, add Scripture to your Home Screen</div>
        <p>iPhones and iPads only allow notifications from sites you have added there.</p>
        ${HOME.steps()}<p>Then open Scripture from your Home Screen and come back to this page.</p>
        <p class="meta">You need iOS 16.4 or newer. The Home Screen app keeps its own journal and highlights, so sign in on both to see the same ones.</p></div>`
        : '<div class="card">This browser can\u2019t show notifications from websites. Try Chrome, Edge, Firefox or Safari.</div>';
      return;
    }
    if (Notification.permission === 'denied') {
      box.innerHTML = '<div class="card"><div class="qt">Notifications are blocked</div><p>Your browser is set to block notifications from this site. Allow them in the site settings (usually the icon beside the address) or in your phone\u2019s notification settings, then reload this page.</p></div>';
      return;
    }
    box.innerHTML = `<form class="card">${ROWS.map(([id, title, about, usual]) => { const h = hours[id], ticked = h !== OFF, at = ticked ? h : usual;
      return `<div class="ntRow"><label><input type="checkbox" data-nt="${id}"${ticked ? ' checked' : ''}${off}><span><b>${title}</b><small>${about}</small></span></label>
        ${fixed(id) ? `<span class="ntAt">${when(id, usual).replace(/^(at a )?r/, 'R')}</span>` : `<select data-at="${id}" aria-label="Time for ${title}"${off}>${Array.from({ length: 24 }, (_, i) => `<option value="${i}"${i === at ? ' selected' : ''}>${clock(i)}</option>`).join('')}</select>`}</div>`; }).join('')}
      <div class="row" style="margin-top:18px">${on ? `<button type="button" data-do="test"${off}>Send me one now</button><button type="button" data-do="off"${off}>Turn off</button>` : `<button type="button" class="primary" data-do="on"${off}>Turn on notifications</button>`}</div>${note}
      <p class="meta" style="margin:14px 0 0">Times follow this device\u2019s clock and can be a few minutes late. Each device has its own settings.</p></form>`;
  }
  const picked = () => Object.fromEntries(ROWS.map(([id]) => [id, $(`[data-nt=${id}]`).checked ? +($(`[data-at=${id}]`)?.value ?? DEFAULTS[id]) : OFF]));
  async function run(work) {
    if (busy) return; busy = true; msg = '';
    document.querySelectorAll('#ntBox button, #ntBox input, #ntBox select').forEach(e => e.disabled = true);
    try { await work(); } catch (err) { msg = err.message; }
    busy = false; draw();
  }
  $('#ntBox').addEventListener('submit', e => e.preventDefault());
  $('#ntBox').addEventListener('click', e => {
    const act = e.target.closest('[data-do]')?.dataset.do, hours = act && picked();
    if (act === 'on') run(() => { if (Object.values(hours).every(h => h === OFF)) throw new Error('Tick at least one first.'); return turnOn(hours); });
    if (act === 'off') run(turnOff);
    if (act === 'test') run(test);
  });
  $('#ntBox').addEventListener('change', () => {
    if (!prefs()) return;
    const hours = picked();
    run(async () => { await save(hours); msg = Object.values(hours).every(h => h === OFF) ? 'Saved. Nothing is ticked, so nothing will be sent.' : 'Saved.'; });
  });

  /* ---------- the pop-up ----------
     Asks once, soon after someone enters, but not on the visit that began with the welcome survey. Browsers only show their own permission question after a tap, so "Allow" is
     that tap. On iPhone it appears in the Home Screen app only, because notifications don't exist anywhere else there. */
  const due = () => !!able && !prefs() && Notification.permission === 'default' && !ls('ntAsked', '') && !ls('surveyDue', '') && !sget('invited') && !sget('surveyShown');      // this visit is the pop-up's: other invitations wait
  function offer() {
    const elsewhere = ['notify', 'picture'].includes(new URLSearchParams(location.search).get('tab')) || document.querySelector('dialog[open]')
      || document.hidden || /^(INPUT|TEXTAREA)$/.test(document.activeElement?.tagName);
    if (elsewhere || !due()) return;      // not now: try on their next visit
    const box = document.createElement('dialog'); box.id = 'ntAsk'; box.setAttribute('aria-labelledby', 'ntAskT');
    const fill = (title, body, buttons) => { box.innerHTML = `<svg class="ic" aria-hidden="true"><use href="#i-bell"/></svg><h2 id="ntAskT">${title}</h2>${body}<div class="row">${buttons}</div>`; };
    const choose = label => `<button type="button" data-ask="choose">${label}</button>`, done = '<button type="button" class="primary" data-ask="close">Done</button>';
    fill('Stay in the Word every day', `<p>Allow notifications and Scripture will send you:</p><ul>${ROWS.map(([id, title, about, h]) => `<li><b>${title}</b>, ${when(id, h)}<small>${about}</small></li>`).join('')}</ul><p class="meta">You can change these or turn them off any time.</p>`,
      `<button type="button" class="primary" data-ask="allow">Allow notifications</button><button type="button" data-ask="close">Not now</button>`);
    box.addEventListener('click', async e => {
      const b = e.target.closest('[data-ask]'), act = b?.dataset.ask;
      if (act === 'close') box.close();
      if (act === 'choose') { box.close(); go('/?tab=notify'); }
      if (act !== 'allow') return;
      b.disabled = true;                                 // "Not now" still works, in case the browser never answers
      try {
        await turnOn(DEFAULTS); msg = '';
        if (prefs()) fill('Notifications are on', `<p>Your verse of the day arrives at ${clock(DEFAULTS.verse)}.</p>`, done + choose('Change what I get'));
        else fill('Notifications are blocked', '<p>No problem. If you change your mind, open Notifications under More to see how to allow them.</p>', done);
      } catch (err) { fill('That didn\u2019t work', `<p>${esc(err.message)}</p>`, '<button type="button" class="primary" data-ask="allow">Try again</button><button type="button" data-ask="close">Not now</button>'); }
      invite(); box.querySelector('.primary').focus();
    });
    box.addEventListener('close', () => { lset('ntAsked', '1'); box.remove(); });
    document.body.append(box); prepare(); box.showModal();
  }

  /* A note for the notifications, kept on this device only (sw.js reads it): the chapter they are in, how many days in a
     row they have read, whether reading the whole Bible is one of their goals, and from study.js the next reading in
     their plan and the verses they are learning. */
  let writing = Promise.resolve();
  function note(more) {
    if (!able || !window.caches) return;
    writing = writing.then(async () => {                 // one at a time, or two at once would lose a change
      const c = await caches.open('reading'), was = await c.match('/reading-note').then(r => r ? r.json() : {}).catch(() => ({}));
      await c.put('/reading-note', new Response(JSON.stringify({ ...was, ...more })));
    }).catch(() => {});
  }
  function read(book, chapter) {
    if (document.getElementById('tour')?.open) return;      // the tour's chapters aren't theirs
    const was = jget('readDays', 'null') || {}, y = new Date(); y.setDate(y.getDate() - 1);
    const days = was.last === today() ? was.days : was.last === y.toDateString() ? was.days + 1 : 1;
    lset('readDays', JSON.stringify({ last: today(), days }));
    note({ book, chapter, last: today(), days, whole: (jget('survey', '{}')?.goals || []).includes('bible') });
  }

  /* Opening the app tells the server so (no reading reminder today), and keeps the address and time zone up to date. */
  function checkIn() {
    if (able && prefs() && Notification.permission === 'granted' && seenDay !== today()) { seenDay = today(); save(prefs()).catch(() => { seenDay = ''; }); }
  }
  /* The server sends news from friends to the devices a person is signed in on, so it must hear when that changes. */
  function owner() {
    const who = AC.user ? AC.user.id : ''; if (!able || !prefs() || Notification.permission !== 'granted' || ls('pushOwner', '') === who) return;
    save(prefs()).then(() => lset('pushOwner', who)).catch(() => {});
  }
  /* For the Admin box: whether this device hears about reported messages. `change` is true, false, or left out to ask.
     A device with no notifications yet is signed up with everything else off. */
  async function reports(change) {
    if (!able) return null;
    if (change && Notification.permission !== 'granted') { const answer = await Notification.requestPermission(); if (answer !== 'granted') throw new Error('Your browser is not allowing notifications from this site. Allow them in its settings, then try again.'); }
    if (change && !prefs()) await save(Object.fromEntries(ROWS.map(r => [r[0], OFF]))); else if (change) await save(prefs());
    const sub = await (await worker()).pushManager.getSubscription(); if (!sub) return false;
    return (await api('/api/push/reports', { method: 'POST', headers: { 'X-Admin-Key': sget('adminKey') }, body: JSON.stringify({ endpoint: sub.endpoint, ...(change === undefined ? {} : { on: change }) }) })).on;
  }
  return {
    due, read, note, owner, reports,
    show() { msg = ''; draw(); if (able) prepare(); },
    start() { invite(); checkIn(); if (able) setTimeout(offer, 1500); document.addEventListener('visibilitychange', () => { if (!document.hidden) checkIn(); }); },
  };
})();
