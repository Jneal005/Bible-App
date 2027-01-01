/* The part of the site that runs when it is closed: it shows notifications and opens the right page when one is tapped.
   It deliberately keeps no copies of pages, so visitors always get the newest version of the site. */
/* The reading reminder can name the chapter someone is in and how many days in a row they have read. notify.js leaves
   that note on this device, and it is added here, so the server never learns what anyone reads. */
async function personal(n) {
  if (n.tag !== 'reading') return n;
  try {
    const me = await (await (await caches.open('reading')).match('/reading-note')).json();
    const d = new Date(); d.setDate(d.getDate() - 1);
    const streak = me.last === d.toDateString() ? me.days : 0;
    const body = n.away ? n.body : streak > 1 ? `You\u2019ve read ${streak} days in a row. One chapter today makes it ${streak + 1}.`
      : me.whole ? 'One more chapter toward reading the whole Bible.' : n.body;
    return { ...n, title: `Continue ${me.book} ${me.chapter}`, body };
  } catch (err) { return n; }                            // nothing read yet, or the browser cleared it
}

self.addEventListener('install', () => self.skipWaiting());

self.addEventListener('push', e => {
  let n = {};
  try { n = e.data.json(); } catch (err) {}
  // something must always be shown: browsers take permission away from sites that receive a message and stay silent
  e.waitUntil(personal(n).then(n => self.registration.showNotification(n.title || 'Scripture', {
    body: n.body || 'Open the app to read today\u2019s verse.', tag: n.tag || 'scripture', data: { url: n.url || '/', kind: n.tag },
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
