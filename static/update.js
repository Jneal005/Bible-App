/* App updates: the card on the account page that brings in the newest version of the site. An app opened from the Home
   Screen keeps the page it already has for as long as it stays open, so a new version isn't seen until the page loads again.
   The server writes its version into the page (<meta name="app-version">); a different answer from /api/version means
   there is something newer. */
const UPDATE = (() => {
  const mine = document.querySelector('meta[name=app-version]').content;
  let state = 'idle', asking = null;                       // idle, checking, latest, ready, updating, failed
  let fresh = false;                                       // this page was just loaded by the button
  try { fresh = sessionStorage.getItem('updated') === '1'; sessionStorage.removeItem('updated'); } catch (e) {}

  const SAY = {
    idle: () => '', checking: () => 'Checking for updates\u2026', updating: () => 'Updating\u2026',
    latest: () => fresh ? 'Updated. You have the latest version.' : 'You have the latest version.',
    ready: () => 'A new version is ready.' + (typing() ? ' You have something half-written on another page. Finish it first, because updating clears it.' : ''),
    failed: () => 'Couldn\u2019t check for updates. Check your connection and try again.',
  };
  const typing = () => [...document.querySelectorAll('main textarea')].some(t => t.value.trim() && t.value !== t.defaultValue);

  function draw() {
    const b = $('#upBtn'), busy = state === 'checking' || state === 'updating';
    $('#upState').textContent = SAY[state]();
    b.textContent = state === 'ready' || state === 'updating' ? 'Update now' : 'Check for updates';
    b.classList.toggle('primary', state === 'ready' || state === 'updating'); b.setAttribute('aria-disabled', busy);      // not disabled: that would drop the keyboard's place
  }
  function check() {
    if (state === 'updating') return;
    return asking = asking || (async () => {
      state = 'checking'; draw();
      try {
        const res = await fetch('/api/version', { cache: 'no-store' });
        if (!res.ok) throw new Error(res.status);
        state = (await res.json()).version === mine ? 'latest' : 'ready';
      } catch (err) { state = 'failed'; }
      asking = null; draw();
    })();
  }
  function update() {
    state = 'updating'; draw();
    try { sessionStorage.setItem('updated', '1'); } catch (e) {}
    location.reload();
  }

  $('#upBtn').addEventListener('click', () => { if (state === 'ready') update(); else if (!asking && state !== 'updating') { fresh = false; check(); } });
  document.addEventListener('visibilitychange', () => { if (!document.hidden && !$('#account').hidden) check(); });      // back from another app
  return { show: check };
})();
