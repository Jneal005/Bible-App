/* The part of the site that runs when it is closed: it shows notifications and opens the right page when one is tapped.
   It deliberately keeps no copies of pages, so visitors always get the newest version of the site. */
/* The reading reminder can name the chapter someone is in, how many days in a row they have read, or the next day of
   their plan, and the question of the day gives way to a verse they are learning that is due. notify.js and study.js leave
   that note on this device, and it is added here, so the server never learns what anyone reads or learns. */
async function personal(n) {
  if (n.tag !== 'reading' && n.tag !== 'learn') return n;
  try {
    const me = await (await (await caches.open('reading')).match('/reading-note')).json();
    if (n.tag === 'learn') {
      const t = new Date(), today = [t.getFullYear(), t.getMonth() + 1, t.getDate()].map(x => String(x).padStart(2, '0')).join('-');
      const due = (me.verses || []).filter(v => v.due <= today); if (!due.length) return n;
      return { ...n, title: due.length > 1 ? `${due.length} verses to practise` : `Do you still know ${due[0].ref}?`, body: `\u201c${due[0].start} \u2026\u201d Type the rest from memory, and see how much you know.`, url: '/?tab=memory' };
    }
    if (me.plan) return { ...n, title: `Day ${me.plan.day}: ${me.plan.next}`, body: n.away ? n.body : `${me.plan.title}, day ${me.plan.day} of ${me.plan.of}. It\u2019s ready when you are.` };
    const d = new Date(); d.setDate(d.getDate() - 1);
    const streak = me.last === d.toDateString() ? me.days : 0;
    const body = n.away ? n.body : streak > 1 ? `You\u2019ve read ${streak} days in a row. One chapter today makes it ${streak + 1}.`
      : me.whole ? 'One more chapter toward reading the whole Bible.' : n.body;
    if (!me.book) return n;
    return { ...n, title: `Continue ${me.book} ${me.chapter}`, body };
  } catch (err) { return n; }                            // nothing read yet, or the browser cleared it
}

self.addEventListener('install', () => self.skipWaiting());

self.addEventListener('push', e => {
  let n = {};
  try { n = e.data.json(); } catch (err) {}
  // something must always be shown: browsers take permission away from sites that receive a message and stay silent
  e.waitUntil(personal(n).then(n => self.registration.showNotification(n.title || 'Scripture', {
    body: n.body || 'Open the app to read today\u2019s verse.', tag: n.tag || 'scripture', data: { url: n.url || '/', kind: n.kind || n.tag },
    icon: '/static/icons/icon-192.png', badge: '/static/icons/badge-96.png',
  })));
});

self.addEventListener('notificationclick', e => {
  e.notification.close();
  const url = new URL(e.notification.data.url, self.location.origin).href;
  e.waitUntil(clients.matchAll({ type: 'window', includeUncontrolled: true }).then(open => {
    const plain = u => { u = new URL(u); u.searchParams.delete('from'); return u.href; };      // a page opened by an earlier tap
    const there = open.find(c => plain(c.url) === plain(url));
    const kind = e.notification.data.kind, to = new URL(url);      // the page counts the tap (usage.js), because only it knows if this person opted out
    if (there) { there.postMessage({ from: kind }); return there.focus(); }
    if (kind) to.searchParams.set('from', kind);
    return clients.openWindow(to.href);      // a new page, so nothing half-typed in another is lost
  }));
});
