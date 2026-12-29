/* Light or dark. The site follows the device until someone taps the sun or moon in the top bar; that choice is kept in
   this browser. Choosing what the device already uses drops the choice, so the site follows the device again.
   Loaded in <head>, before anything is drawn, so a page never flashes in the wrong colours. */
(() => {
  const root = document.documentElement, device = matchMedia('(prefers-color-scheme: dark)');
  const own = () => device.matches ? 'dark' : 'light';
  let choice = null;
  const read = () => { try { choice = localStorage.getItem('mode'); } catch (e) {} if (choice !== 'light' && choice !== 'dark') choice = null; };

  function draw() {
    const mode = choice || own();
    root.dataset.mode = mode; root.style.colorScheme = mode;      // every light-dark() colour follows color-scheme
    document.querySelectorAll('meta[name=theme-color]').forEach(m => { m.content = mode === 'dark' ? '#121212' : '#ffffff'; });
    const b = document.getElementById('modeBtn');
    if (b) b.title = b.ariaLabel = mode === 'dark' ? 'Switch to light mode' : 'Switch to dark mode';
  }
  function flip() {
    const next = root.dataset.mode === 'dark' ? 'light' : 'dark';
    choice = next === own() ? null : next;
    try { choice ? localStorage.setItem('mode', choice) : localStorage.removeItem('mode'); } catch (e) {}      // still works for this visit
    draw();
  }

  read(); draw();
  document.addEventListener('DOMContentLoaded', draw);            // the button exists now
  document.addEventListener('click', e => { if (e.target.closest('#modeBtn')) flip(); });
  device.addEventListener('change', draw);
  window.addEventListener('storage', e => { if (e.key === 'mode' || e.key === null) { read(); draw(); } });      // changed in another tab
})();
