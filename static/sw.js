/* The part of the site that runs when it is closed: it shows notifications and opens the right page when one is tapped.
   It deliberately keeps no copies of pages, so visitors always get the newest version of the site. */
self.addEventListener('install', () => self.skipWaiting());

self.addEventListener('push', e => {
  let n = {};
  try { n = e.data.json(); } catch (err) {}
  // something must always be shown: browsers take permission away from sites that receive a message and stay silent
  e.waitUntil(self.registration.showNotification(n.title || 'Scripture', {
    body: n.body || 'Open the app to read today\u2019s verse.', tag: n.tag || 'scripture', data: { url: n.url || '/' },
    icon: '/static/icons/icon-192.png', badge: '/static/icons/badge-96.png',
  }));
});

self.addEventListener('notificationclick', e => {
  e.notification.close();
  const url = new URL(e.notification.data.url, self.location.origin).href;
  e.waitUntil(clients.matchAll({ type: 'window', includeUncontrolled: true }).then(open => {
    const there = open.find(c => c.url === url);
    return there ? there.focus() : clients.openWindow(url);      // a new page, so nothing half-typed in another is lost
  }));
});
