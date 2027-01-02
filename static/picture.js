/* Profile pictures: choosing one, cropping it, and showing it. The crop happens here, and only the cropped square is sent,
   never the photo it came from. Who may see a picture is decided by the server (app/pictures.py). */
const PIC = (() => {
  const OUT = 480, MAX_ZOOM = 5;                         // px sent (the server keeps 320); how far past "fills the circle" one can zoom
  const mine = () => AC.user?.picture ? `/api/account/picture?v=${AC.user.picture}` : '';
  const round = (src, name) => src ? `<img class="frAv" src="${src}" alt="" draggable="false">` : `<span class="frAv" aria-hidden="true">${esc([...(name || '?')][0].toUpperCase())}</span>`;

  /* the picture with its buttons, on the account page and under Friends */
  function block(name) {
    const has = !!mine();
    return `<div class="picMe">${round(mine(), name)}<div><div class="row"><button type="button" data-pic="choose">${has ? 'Change picture' : 'Add a picture'}</button>${has ? '<button type="button" class="frQuiet" data-pic="remove">Remove</button>' : ''}</div><small>Only your friends can see it.</small></div></div>`;
  }
  function label() {                                     // the top bar and the menu
    document.querySelectorAll('#acLink, #menu a[data-tab=account]').forEach(a => {
      a.querySelector('img.picBar')?.remove(); const icon = a.querySelector('.ic'); icon.toggleAttribute('hidden', !!mine());
      if (mine()) { const i = new Image(); i.className = 'picBar'; i.alt = ''; i.src = mine(); icon.after(i); }
    });
  }
  function changed(pic) { if (AC.user) AC.user.picture = pic; label(); drawAccount(); FRIENDS.pictured(); }

  const file = Object.assign(document.createElement('input'), { type: 'file', accept: 'image/*', hidden: true, id: 'picFile' });
  file.setAttribute('aria-label', 'Choose a picture'); document.body.append(file);
  file.onchange = () => { const f = file.files[0]; file.value = ''; if (f) crop(f); };
  document.addEventListener('click', async e => {
    const b = e.target.closest('[data-pic]'); if (!b) return;
    if (b.dataset.pic === 'choose') file.click();
    else if (b.dataset.pic === 'remove' && confirm('Remove your picture?')) {
      b.disabled = true;
      try { await api('/api/account/picture', { method: 'DELETE' }); changed(''); } catch (err) { b.disabled = false; alert(err.message); }
    }
  });

  async function crop(f) {
    const url = URL.createObjectURL(f), img = new Image(); img.alt = ''; img.draggable = false; img.src = url;
    try { await img.decode(); if (!img.naturalWidth) throw 0; }
    catch (err) { URL.revokeObjectURL(url); STUDY.dialog('That picture didn\u2019t open', '<p>This browser can\u2019t read that file. Please try a JPG or PNG picture.</p><div class="row"><button type="button" class="primary" data-pic="choose">Choose another</button></div>').onclick = null; return; }
    const into = STUDY.dialog('Crop your picture', `<div id="picStage" tabindex="0" role="group" aria-label="Your picture. Drag to move it, or use the arrow keys. Plus and minus zoom."></div>
      <p class="meta" style="text-align:center">Drag to move. Pinch or use the slider to zoom.</p>
      <div class="picZoom"><span aria-hidden="true">\u2212</span><input type="range" id="picZoom" min="0" max="100" value="0" aria-label="Zoom"><span aria-hidden="true">+</span></div>
      <div class="row"><button type="button" class="primary" id="picSave">Save picture</button><button type="button" id="picTurn">Turn</button><button type="button" data-pic="choose">Choose another</button></div><div class="warn" role="alert"></div>`, () => URL.revokeObjectURL(url));
    into.onclick = null;
    const stage = into.querySelector('#picStage'), slider = into.querySelector('#picZoom'), warn = into.querySelector('.warn'), save = into.querySelector('#picSave');
    stage.append(img);
    /* Everything is measured in circle widths, so it means the same on screen and in the saved picture:
       x, y is how far the picture's middle is from the circle's middle, zoom 1 just fills the circle. */
    const W = img.naturalWidth, H = img.naturalHeight, short = Math.min(W, H); let zoom = 1, x = 0, y = 0, turn = 0;
    const size = () => { const w = W / short * zoom, h = H / short * zoom; return turn % 2 ? [h, w] : [w, h]; };
    const hole = () => stage.clientWidth * .84;          // the same share as the ring in friends.css
    function draw() {
      const [w, h] = size(), lim = (v, m) => Math.max(-m, Math.min(m, v)); x = lim(x, (w - 1) / 2); y = lim(y, (h - 1) / 2);      // the circle is always filled
      const d = hole(); img.style.width = W / short * d + 'px'; img.style.height = H / short * d + 'px';
      img.style.transform = `translate(-50%,-50%) translate(${x * d}px,${y * d}px) rotate(${turn * 90}deg) scale(${zoom})`;
      slider.value = Math.log(zoom) / Math.log(MAX_ZOOM) * 100;
    }
    function zoomTo(z, px = 0, py = 0) { z = Math.max(1, Math.min(MAX_ZOOM, z)); const k = z / zoom; x = px + (x - px) * k; y = py + (y - py) * k; zoom = z; draw(); }      // px, py stays where it is
    const at = e => { const r = stage.getBoundingClientRect(), d = hole(); return [(e.clientX - r.left - r.width / 2) / d, (e.clientY - r.top - r.height / 2) / d]; };
    const down = new Map();
    stage.onpointerdown = e => { stage.setPointerCapture(e.pointerId); down.set(e.pointerId, at(e)); };
    stage.onpointermove = e => {
      if (!down.has(e.pointerId)) return; const was = [...down.values()]; down.set(e.pointerId, at(e)); const now = [...down.values()];
      if (now.length === 1) { x += now[0][0] - was[0][0]; y += now[0][1] - was[0][1]; return draw(); }
      const mid = p => [(p[0][0] + p[1][0]) / 2, (p[0][1] + p[1][1]) / 2], far = p => Math.hypot(p[0][0] - p[1][0], p[0][1] - p[1][1]) || .01, a = mid(was), b = mid(now);
      x += b[0] - a[0]; y += b[1] - a[1]; zoomTo(zoom * far(now) / far(was), ...b);
    };
    stage.onpointerup = stage.onpointercancel = e => down.delete(e.pointerId);
    stage.addEventListener('wheel', e => { e.preventDefault(); zoomTo(zoom * Math.exp(-e.deltaY / (e.ctrlKey ? 100 : 500)), ...at(e)); }, { passive: false });
    stage.onkeydown = e => {
      const move = { ArrowLeft: [-.03, 0], ArrowRight: [.03, 0], ArrowUp: [0, -.03], ArrowDown: [0, .03] }[e.key];
      if (move) { x += move[0]; y += move[1]; draw(); } else if (e.key === '+' || e.key === '=') zoomTo(zoom * 1.1); else if (e.key === '-') zoomTo(zoom / 1.1); else return;
      e.preventDefault();
    };
    slider.oninput = () => zoomTo(MAX_ZOOM ** (slider.value / 100));
    into.querySelector('#picTurn').onclick = () => { turn = (turn + 1) % 4; [x, y] = [-y, x]; draw(); };
    const fit = new ResizeObserver(() => stage.isConnected ? draw() : fit.disconnect()); fit.observe(stage); draw();
    save.onclick = async () => {
      save.disabled = true; save.textContent = 'Saving\u2026'; warn.textContent = '';
      try {
        const c = document.createElement('canvas'), g = c.getContext('2d'); c.width = c.height = OUT;
        g.fillStyle = '#fff'; g.fillRect(0, 0, OUT, OUT);      // behind a see-through picture
        g.imageSmoothingQuality = 'high'; g.translate(OUT / 2 + x * OUT, OUT / 2 + y * OUT); g.rotate(turn * Math.PI / 2);
        const w = W / short * zoom * OUT, h = H / short * zoom * OUT; g.drawImage(img, -w / 2, -h / 2, w, h);
        const r = await api('/api/account/picture', { method: 'POST', body: JSON.stringify({ picture: c.toDataURL('image/jpeg', .9).split(',')[1] }) });
        if (stage.isConnected) $('#stBox').close(); changed(r.picture);
      } catch (err) { save.disabled = false; save.textContent = 'Save picture'; warn.textContent = err.message; }
    };
  }
  return { block, label, round };
})();
