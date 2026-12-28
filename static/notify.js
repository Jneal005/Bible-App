/* Notifications: the page where someone turns them on and picks what they get. What was picked is remembered in this
   browser (pushPrefs, there only while notifications are on) and on the server, which does the sending. */
const NT = (() => {
  const ROWS = [['verse', 'Verse of the day', 'Start your day with Scripture', 8],
                ['community', 'Community', 'When there are new prayer requests or testimonies', 12],
                ['reading', 'Reading reminder', 'Only on days you haven\u2019t opened the app', 19]];
  const DEFAULTS = Object.fromEntries(ROWS.map(r => [r[0], r[3]])), OFF = -1;
  const able = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
  const apple = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  let key = null, msg = '', busy = false, seenDay = '';

  const prefs = () => jget('pushPrefs', 'null');
  const today = () => new Date().toDateString();
  const clock = h => new Date(2000, 0, 1, h).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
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

  /* ---------- the page ---------- */
  function draw() {
    const box = $('#ntBox'), on = prefs(), hours = on || DEFAULTS, off = busy ? ' disabled' : '';
    const note = msg ? `<div class="note" role="status">${esc(msg)}</div>` : '';
    invite();
    if (!able) {
      box.innerHTML = apple ? `<div class="card"><div class="qt">First, add Scripture to your Home Screen</div>
        <p>iPhones and iPads only allow notifications from sites you have added there.</p>
        <ol><li>Open this page in Safari and tap <b>Share</b>.</li><li>Choose <b>Add to Home Screen</b>, then <b>Add</b>.</li><li>Open Scripture from your Home Screen and come back to this page.</li></ol>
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
        <select data-at="${id}" aria-label="Time for ${title}"${off}>${Array.from({ length: 24 }, (_, i) => `<option value="${i}"${i === at ? ' selected' : ''}>${clock(i)}</option>`).join('')}</select></div>`; }).join('')}
      <div class="row" style="margin-top:18px">${on ? `<button type="button" data-do="test"${off}>Send me one now</button><button type="button" data-do="off"${off}>Turn off</button>` : `<button type="button" class="primary" data-do="on"${off}>Turn on notifications</button>`}</div>${note}
      <p class="meta" style="margin:14px 0 0">Times follow this device\u2019s clock and can be a few minutes late. Each device has its own settings.</p></form>`;
  }
  const picked = () => Object.fromEntries(ROWS.map(([id]) => [id, $(`[data-nt=${id}]`).checked ? +$(`[data-at=${id}]`).value : OFF]));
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

  /* Opening the app tells the server so (no reading reminder today), and keeps the address and time zone up to date. */
  function checkIn() {
    if (able && prefs() && Notification.permission === 'granted' && seenDay !== today()) { seenDay = today(); save(prefs()).catch(() => { seenDay = ''; }); }
  }
  return {
    show() { msg = ''; draw(); if (able) { worker().catch(() => {}); if (!key) api('/api/push/key').then(r => key = r.key).catch(() => {}); } },   // ready before the tap: Safari only asks during one
    start() { invite(); checkIn(); document.addEventListener('visibilitychange', () => { if (!document.hidden) checkIn(); }); },
  };
})();
