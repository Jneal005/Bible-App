/* The Home Screen invitation: tells people on a phone or tablet how to keep Scripture on their Home Screen, where it
   opens like an app. It shows at the top of Home until they add it or say "Not now"; after that it is still under More.
   Home shows one invitation at a time: this one waits for the tour offer (tour.js) and the notifications pop-up (notify.js).
   Never shown on computers, or to anyone who already opened the site from their Home Screen. */
const HOME = (() => {
  const apple = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const phone = apple || /Android/.test(navigator.userAgent);
  const inside = matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
  let ask = null, open = false, added = false;            // ask: the browser's own "install" question, where it has one

  const key = (icon, name) => `<span class="hsKey"><svg class="ic"${name ? ` role="img" aria-label="${name}"` : ' aria-hidden="true"'}>${icon}</svg></span>`;      // a button as it looks on the phone
  const steps = () => apple
    ? `<ol><li>In your browser, tap ${key('<use href="#i-share"/>', 'Share, a box with an arrow coming out')} or ${key('<use href="#i-dots"/>', 'three dots')}, whichever your phone shows.</li><li>If you tapped the three dots, tap ${key('<use href="#i-share"/>', '')} <b>Share</b> next.</li><li>Scroll down and choose <b>Add to Home Screen</b>.</li><li>Tap <b>Add</b>. If you see <b>Open as Web App</b>, leave it on.</li></ol>
       <p class="meta">Can\u2019t find it? Open this site in Safari and try there.</p>`
    : `<ol><li>Open your browser\u2019s menu. In Chrome it is the <b>\u22ee</b> button at the top.</li><li>Choose <b>Add to Home screen</b> or <b>Install app</b>.</li><li>Tap <b>Install</b> or <b>Add</b>.</li></ol>
       <p class="meta">Can\u2019t find it? Open this site in Chrome and try there.</p>`;

  function draw() {
    const offer = phone && !inside && !added;
    document.querySelectorAll('[data-home-how]').forEach(e => e.hidden = !offer);
    const box = $('#hsTip'); box.hidden = !offer || (!open && (ls('homeTip', '') === 'no' || !$('#trInvite').hidden || NT.due()));
    if (box.hidden) return;
    box.innerHTML = `<div class="card"><b>Add Scripture to your Home Screen</b><p>It opens full screen, like an app, and is one tap away.</p>${open ? steps() : ''}
      <div class="row">${open ? '<button type="button" class="primary" data-hs="no">Got it</button>' : '<button type="button" class="primary" data-hs="add">' + (ask ? 'Add it' : 'Show me how') + '</button><button type="button" data-hs="no">Not now</button>'}</div></div>`;
  }
  async function add() {
    if (!ask) { open = true; draw(); return; }
    const question = ask; ask = null;                    // a browser lets its question be used once
    question.prompt();
    if ((await question.userChoice).outcome === 'accepted') added = true;
    draw();
  }
  function close() { open = false; lset('homeTip', 'no'); draw(); }

  window.addEventListener('beforeinstallprompt', e => { if (!phone) return; e.preventDefault(); ask = e; draw(); });
  window.addEventListener('appinstalled', () => { added = true; draw(); });
  document.addEventListener('click', e => {
    const act = e.target.closest('[data-hs]')?.dataset.hs;
    if (act === 'add') add(); else if (act === 'no') close();
    if (e.target.closest('[data-home-how]')) { e.preventDefault(); open = true; draw(); go('/'); }
  });
  return { start: draw, steps };
})();
