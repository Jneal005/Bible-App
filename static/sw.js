/* The part of the site that runs when it is closed: it shows notifications and opens the right page when one is tapped.
   It deliberately keeps no copies of pages, so visitors always get the newest version of the site. */
self.addEventListener('install', () => self.skipWaiting());

self.addEventListener('push', e => {
  let n = {};
  try { n = e.data.json(); } catch (err) {}
  // something must always be shown: browsers take permission away from sites that receive a message and stay silent
  e.waitUntil(self.registration.showNotification(n.title || 'Scripture', {
    body: n.body || 'Open the app to read today\u2019s verse.', tag: n.tag || 'scripture', data: { url: n.url || '/', kind: n.tag },
    icon: '/static/icons/icon-192.png', badge: '/static/icons/badge-96.png',
  }));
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
