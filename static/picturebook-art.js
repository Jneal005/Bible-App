/* Picture book artwork.
   Every scene is drawn in a 1400 x 1000 box as a few layers, back to front: [depth, markup].
   Depth is how far the layer slides when the picture drifts (0 = far away, 2 = close up).
   Keep the important things between x = 250 and x = 1150: phones crop the sides.
   Classes that start with "k-" make parts move (see picturebook.css). "tap" parts hop when touched. */
(() => {
'use strict';

/* ---------- colours, gradients and small helpers ---------- */
const defs = new Map();
const stop = (c, i, n) => { const [col, op = 1, at] = c.split('/'); return `<stop offset="${at ?? i / (n - 1)}" stop-color="${col}" stop-opacity="${op}"/>`; };
function grad(...cs) {                         // top to bottom. A colour can be '#hex/opacity/offset'
  const k = 'v' + cs.join();
  if (!defs.has(k)) { const id = 'pbg' + defs.size; defs.set(k, [id, `<linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1">${cs.map((c, i) => stop(c, i, cs.length)).join('')}</linearGradient>`]); }
  return `url(#${defs.get(k)[0]})`;
}
function glow(...cs) {                         // centre to edge
  const k = 'r' + cs.join();
  if (!defs.has(k)) { const id = 'pbg' + defs.size; defs.set(k, [id, `<radialGradient id="${id}">${cs.map((c, i) => stop(c, i, cs.length)).join('')}</radialGradient>`]); }
  return `url(#${defs.get(k)[0]})`;
}
const many = (n, f) => Array.from({ length: n }, (_, i) => f(i)).join('');
const seeded = s => () => (s = (s * 16807) % 2147483647) / 2147483647;
const at = (x, y, s, body, flip) => `<g transform="translate(${x} ${y}) scale(${flip ? -s : s} ${s})">${body}</g>`;
const tap = body => `<g class="tap">${body}</g>`;
const k = (cls, body, delay = 0, dur) => `<g class="k-${cls}" style="animation-delay:${-delay}s${dur ? `;animation-duration:${dur}s` : ''}">${body}</g>`;
const p = (d, fill, more = '') => `<path d="${d}" fill="${fill}" ${more}/>`;
const line = (d, c, w, more = '') => `<path d="${d}" fill="none" stroke="${c}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round" ${more}/>`;
const el = (x, y, rx, ry, fill, more = '') => `<ellipse cx="${x}" cy="${y}" rx="${rx}" ry="${ry}" fill="${fill}" ${more}/>`;
const shadow = (x, y, rx, o = .22) => el(x, y, rx, rx * .16, '#1a1020', `opacity="${o}"`);

/* ---------- sky, land and water ---------- */
const sky = (...cs) => `<rect x="-150" y="-100" width="1700" height="1200" fill="${grad(...cs)}"/>`;
function stars(n, seed, maxY = 600, c = '#fff6d8') {
  const r = seeded(seed);
  return many(n, i => { const x = r() * 1500 - 50, y = r() * maxY, z = 1.6 + r() * 3;
    return i % 9 ? `<circle ${i % 3 ? '' : `class="k-twinkle" style="animation-delay:-${(r() * 4).toFixed(1)}s"`} cx="${x.toFixed()}" cy="${y.toFixed()}" r="${z.toFixed(1)}" fill="${c}" opacity="${(.45 + r() * .55).toFixed(2)}"/>`
      : k('twinkle', p(`M${x.toFixed()} ${(y - 13).toFixed()} q2 11 13 13 q-11 2 -13 13 q-2 -11 -13 -13 q11 -2 13 -13z`, c), r() * 4); });
}
const halo = (x, y, r, c, o = .8) => `<circle class="k-glow" cx="${x}" cy="${y}" r="${r}" fill="${glow(c + '/' + o, c + '/' + o * .35 + '/.4', c + '/0')}"/>`;
const rays = (x, y, r, n, c, o = .3, cls = 'spin') => `<g transform="translate(${x} ${y})"><g class="k-${cls}"><circle r="${r}" fill="none"/>${many(n, i => { const a = i * 2 * Math.PI / n, w = (i % 2 ? .35 : .6) * Math.PI / n;
  return p(`M0 0 L${(Math.cos(a - w) * r).toFixed()} ${(Math.sin(a - w) * r).toFixed()} L${(Math.cos(a + w) * r).toFixed()} ${(Math.sin(a + w) * r).toFixed()}z`, glow(c + '/' + o, c + '/0')); })}</g></g>`;
const sun = (x, y, r) => halo(x, y, r * 3.4, '#ffe58a') + rays(x, y, r * 3, 14, '#fff0a8', .55) + `<circle cx="${x}" cy="${y}" r="${r}" fill="${glow('#fffbe0', '#ffe27a', '#ffc64a')}"/>`;
const moon = (x, y, r) => halo(x, y, r * 3, '#cfe0ff', .5) + `<circle cx="${x}" cy="${y}" r="${r}" fill="#fbf3d9"/>` + el(x - r * .3, y - r * .2, r * .2, r * .16, '#e6d9b8') + el(x + r * .25, y + r * .32, r * .26, r * .2, '#e6d9b8') + el(x + r * .32, y - r * .4, r * .12, r * .1, '#e6d9b8');
function cloud(x, y, s, c = '#fff', sh = '#d9e4ee', dur = 60) {
  return at(x, y, s, k('drift', p('M-150 30 C-190 30 -190 -22 -146 -24 C-146 -66 -88 -76 -70 -46 C-54 -98 34 -98 44 -44 C74 -74 128 -50 120 -14 C164 -20 172 30 132 30z', c) + p('M-150 30 C-172 30 -180 14 -174 0 C-150 16 -110 6 -96 -4 C-70 18 -20 14 0 -2 C24 18 70 18 92 2 C112 14 140 12 152 4 C156 20 148 30 132 30z', sh), Math.abs(x) % 40, dur));
}
const hill = (d, ...cs) => p(d + ' V1150 H-150z', grad(...cs));
function specks(n, seed, x0, y0, w, h, c, o = .35) {      // dabs of paint
  const r = seeded(seed);
  return `<g fill="${c}" opacity="${o}">` + many(n, () => { const x = x0 + r() * w, y = y0 + r() * h, a = 5 + r() * 15; return `<ellipse cx="${x.toFixed()}" cy="${y.toFixed()}" rx="${a.toFixed()}" ry="${(a * .22).toFixed(1)}"/>`; }) + '</g>';
}
function grass(n, seed, x0, y0, w, h, c) {
  const r = seeded(seed);
  return many(n, i => { const x = x0 + r() * w, y = y0 + r() * h, z = .7 + r() * .9;
    return at(x.toFixed(), y.toFixed(), z.toFixed(2), `<g ${i % 3 ? '' : `class="k-sway" style="animation-delay:-${(r() * 4).toFixed(1)}s"`}>` + p('M-3 0 Q-10 -20 -20 -30 Q-6 -20 0 0 Q0 -28 4 -42 Q8 -24 5 0 Q10 -18 22 -26 Q14 -12 9 0z', c) + '</g>'); });
}
function flowers(n, seed, x0, y0, w, h, cols) {
  const r = seeded(seed);
  return many(n, i => { const x = x0 + r() * w, y = y0 + r() * h, z = .7 + r() * .7, c = cols[i % cols.length];
    return at(x.toFixed(), y.toFixed(), z.toFixed(2), k('sway', line('M0 0 Q-4 -22 0 -44', '#2f6b3c', 4) + p('M-1 -14 Q-20 -26 -22 -10 Q-10 -4 -1 -14z', '#3f8a4a') +
      many(5, j => `<ellipse cx="0" cy="-10" rx="7" ry="11" fill="${c}" transform="translate(0 -46) rotate(${j * 72})"/>`) + `<circle cy="-46" r="6" fill="#ffe08a"/>`, r() * 4)); });
}
function waves(y, c, crest, dur = 9, amp = 14, delay = 0) {        // two swells of different length; the shape repeats every 400
  const top = Array.from({ length: 112 }, (_, i) => { const x = i * 20 - 200, a = x * Math.PI / 200; return `${x} ${(y - amp * (.8 * Math.sin(a) + .45 * Math.sin(2 * a + 1.1))).toFixed(1)}`; }).join(' L');
  return k('wave', p(`M${top} V1150 H-200z`, c) + (crest ? line('M' + top, crest, 5, 'opacity=".7"') : ''), delay, dur * 1.7);
}
const glints = (n, seed, x0, y0, w, h, c = '#fff', o = .5) => { const r = seeded(seed); return many(n, () => { const x = x0 + r() * w, y = y0 + r() * h, a = 14 + r() * 40; return `<g class="k-twinkle" style="animation-delay:-${(r() * 4).toFixed(1)}s">${line(`M${x.toFixed()} ${y.toFixed()} h${a.toFixed()}`, c, 4, `opacity="${o}"`)}</g>`; }); };
function rain(n, seed, c = '#cfe2f3', o = .55) {
  const r = seeded(seed);
  return `<g opacity="${o}">` + many(n, () => { const x = r() * 1700 - 100, l = 34 + r() * 40; return `<line class="k-rain" style="animation-delay:-${r().toFixed(2)}s;animation-duration:${(.7 + r() * .5).toFixed(2)}s" x1="${x.toFixed()}" y1="-120" x2="${(x - l * .22).toFixed()}" y2="${(-120 + l).toFixed()}" stroke="${c}" stroke-width="3.4" stroke-linecap="round"/>`; }) + '</g>';
}
const motes = (n, seed, x0, y0, w, h, c = '#ffe9a0') => { const r = seeded(seed); return many(n, () => `<circle class="k-mote" style="animation-delay:-${(r() * 8).toFixed(1)}s" cx="${(x0 + r() * w).toFixed()}" cy="${(y0 + r() * h).toFixed()}" r="${(2.5 + r() * 4).toFixed(1)}" fill="${c}"/>`); };

/* ---------- trees and buildings ---------- */
const tree = (x, y, s, c1 = '#3f8f4f', c2 = '#2c6e42', fruit) => at(x, y, s, k('sway', p('M-14 0 C-8 -50 -12 -80 -8 -120 L10 -120 C10 -80 12 -40 18 0z', '#6d4630') + line('M0 -90 L-34 -136 M4 -80 L36 -130', '#6d4630', 9) +
  p('M-110 -150 C-130 -200 -90 -240 -60 -232 C-46 -286 40 -290 58 -238 C104 -246 128 -196 108 -156 C110 -112 50 -96 20 -114 C-10 -92 -100 -100 -110 -150z', c1) +
  p('M-110 -150 C-100 -100 -10 -92 20 -114 C50 -96 110 -112 108 -156 C90 -130 60 -134 44 -146 C20 -120 -30 -126 -44 -146 C-66 -126 -96 -132 -110 -150z', c2) +
  p('M-70 -206 q20 -30 50 -26 q-30 8 -50 26z M10 -248 q26 -6 40 18 q-20 -16 -40 -18z', '#fff', 'opacity=".22"') +
  (fruit ? [[-66, -168], [-24, -210], [22, -166], [62, -206], [-6, -140], [80, -164]].map(([a, b]) => `<circle cx="${a}" cy="${b}" r="11" fill="${fruit}"/><circle cx="${a - 3}" cy="${b - 4}" r="3" fill="#fff" opacity=".6"/>`).join('') : ''), x % 5, 7));
const palm = (x, y, s, flip) => at(x, y, s, p('M-12 0 C-4 -80 0 -150 26 -230 L42 -226 C22 -150 18 -70 16 0z', '#8a5a3a') + many(7, i => line(`M${-8 + i * 4} ${-20 - i * 30} q14 6 24 0`, '#6b4228', 4)) +
  k('sway', [[-150, -10], [-120, -70], [-40, -110], [50, -108], [120, -66], [146, -4]].map(([a, b], i) => p(`M34 -230 Q${34 + a * .5} ${-230 + b - 40} ${34 + a} ${-230 + b + 40} Q${34 + a * .4} ${-230 + b + 10} 34 -230z`, i % 2 ? '#3d8a55' : '#2f7049')).join('') + `<circle cx="28" cy="-222" r="10" fill="#7a3f22"/><circle cx="46" cy="-220" r="10" fill="#8f4b28"/>`, x % 4, 6), flip);
const cypress = (x, y, s, c = '#2f5d4a') => at(x, y, s, k('sway', `<rect x="-6" y="-24" width="12" height="24" fill="#5b3b28"/>` + p('M0 -240 C36 -160 46 -60 28 -18 Q0 -8 -28 -18 C-46 -60 -36 -160 0 -240z', c) + p('M0 -240 C36 -160 46 -60 28 -18 Q14 -12 4 -12 C16 -80 14 -170 0 -240z', '#000', 'opacity=".16"'), x % 5, 8));
const house = (x, y, w, h, c = '#e8cfa2', lit = '#ffd675') => `<g transform="translate(${x} ${y})"><rect y="${-h}" width="${w}" height="${h}" fill="${c}"/><rect x="${w * .68}" y="${-h}" width="${w * .32}" height="${h}" fill="#000" opacity=".12"/><rect x="-5" y="${-h - 9}" width="${w + 10}" height="14" fill="${c}"/><rect x="-5" y="${-h}" width="${w + 10}" height="5" fill="#000" opacity=".15"/>${p(`M${w * .16} 0 v${-h * .4} a${w * .11} ${w * .11} 0 0 1 ${w * .22} 0 V0z`, '#5a3a2a')}<rect class="k-lamp" x="${w * .56}" y="${-h * .72}" width="${w * .15}" height="${h * .2}" rx="3" fill="${lit}"/></g>`;

/* ---------- people ---------- */
function person(o) {
  const { x, y, s = 1, flip, robe = '#b5533c', over, belt = '#e3b552', skin = '#b67a52', hair = '#33211a', head = 'cloth', cloth = '#efe0bd', band = '#a8432f', beard, look = 7, kneel, closed, old,
    arms = [[-52, -140, -30, -100], [54, -140, 34, -100]], hold = '', behind = '', move = 'breathe', delay = 0 } = o;
  const dy = kneel ? 80 : 0, H = old ? '#eee7da' : hair;
  const arm = ([ex, ey, hx, hy], side) => { const sx = side * 27, sy = -186 + dy; ey += dy; hy += dy; const wx = ex + (hx - ex) * .62, wy = ey + (hy - ey) * .62;
    return line(`M${sx} ${sy} Q${ex} ${ey} ${hx} ${hy}`, skin, 15) + `<circle cx="${hx}" cy="${hy}" r="11" fill="${skin}"/>` + line(`M${sx} ${sy} Q${(sx + ex) / 2 + side * 4} ${(sy + ey) / 2} ${ex} ${ey} L${wx} ${wy}`, robe, 31) + (side > 0 ? '' : line(`M${sx} ${sy} L${ex} ${ey} L${wx} ${wy}`, '#000', 31, 'opacity=".14"')); };
  const body = kneel ? 'M-34 -128 C-52 -112 -54 -60 -78 -6 Q0 10 98 -4 C104 -36 68 -62 48 -76 C46 -98 44 -118 34 -128 Q0 -142 -34 -128z' : 'M-34 -206 C-52 -188 -56 -110 -68 -6 Q0 12 68 -6 C56 -110 52 -188 34 -206 Q0 -220 -34 -206z';
  const shade = kneel ? 'M8 -135 C22 -90 20 -50 34 2 Q70 2 98 -4 C104 -36 68 -62 48 -76 C46 -98 44 -118 34 -128 Q22 -134 8 -135z' : 'M10 -213 C24 -140 18 -60 28 5 Q50 1 68 -6 C56 -110 52 -188 34 -206 Q24 -212 10 -213z';
  const e = look * .9;
  const eyes = closed ? line(`M${e - 15} -2 q5 5 10 0 M${e + 6} -2 q5 5 10 0`, '#2a1812', 2.8) : `<g class="k-blink" style="animation-delay:-${(delay * 1.7 + 1) % 5}s"><circle cx="${e - 10}" cy="-3" r="3.3" fill="#2a1812"/><circle cx="${e + 11}" cy="-3" r="3.3" fill="#2a1812"/></g>`;
  const face = `<rect x="-10" y="18" width="20" height="26" fill="${skin}"/>` + el(0, 0, 27, 32, skin) + p('M6 -31 C36 -26 36 26 2 32 C18 14 20 -14 6 -31z', '#000', 'opacity=".1"') +
    (beard ? p('M-27 -2 C-29 34 -12 50 4 54 C20 50 30 32 27 -4 C24 10 16 13 4 11 C-10 13 -22 12 -27 -2z', H) : '') +
    eyes + line(`M${e - 16} -11 q6 -4 12 -1 M${e + 5} -12 q6 -3 12 1`, H, 3) + line(`M${e + 1} -2 q5 8 -2 10`, '#000', 2.4, 'opacity=".3"') +
    line(`M${e - 7} 17 q7 6 14 0`, beard ? '#7a3428' : '#7d3a2c', 3) + el(e - 17, 9, 6, 4, '#e0674a', 'opacity=".28"') + el(e + 18, 9, 5, 4, '#e0674a', 'opacity=".28"');
  const wrap = 'M-37 0 C-42 -48 38 -50 39 -2 C40 26 46 48 54 64 C22 80 -26 80 -56 62 C-42 40 -37 22 -37 0z', rim = 'M-33 6 C-38 -48 38 -50 34 6 C32 -20 22 -26 0 -26 C-22 -26 -30 -18 -33 6z';
  const hat = {
    cloth: [p(wrap, cloth) + p('M20 -34 C44 -20 38 30 54 64 C40 72 28 74 16 75 C34 40 34 0 20 -34z', '#000', 'opacity=".12"'), p(rim, cloth) + line('M-33 -15 Q0 -32 34 -15', band, 7)],
    veil: [p('M-38 0 C-44 -50 40 -52 41 -2 C42 40 58 90 62 130 C30 118 -30 118 -64 130 C-54 80 -38 40 -38 0z', cloth), p(rim, cloth)],
    hair: [p('M-34 6 C-42 -46 38 -52 36 4 C36 24 38 34 30 42 L-28 42 C-36 34 -34 20 -34 6z', H), p('M-29 0 C-34 -44 32 -48 30 0 C24 -16 12 -22 -2 -20 C-16 -18 -26 -12 -29 0z', H)],
    turban: ['', p('M-36 -12 C-46 -58 46 -62 38 -12 C20 -28 -18 -28 -36 -12z', cloth) + line('M-34 -18 C-14 -36 20 -44 36 -36 M-30 -34 C-10 -44 14 -52 28 -48', '#000', 3, 'opacity=".2"') + `<circle cx="4" cy="-32" r="7" fill="${band}"/><circle cx="2" cy="-34" r="2" fill="#fff"/>`],
    crown: [p('M-34 6 C-42 -46 38 -52 36 4 C36 24 38 34 30 42 L-28 42 C-36 34 -34 20 -34 6z', H), p('M-32 -16 L-37 -56 L-18 -38 L0 -64 L19 -38 L38 -56 L33 -16 Q0 -28 -32 -16z', '#f0bd42') + line('M-31 -20 Q0 -32 32 -20', '#c98a22', 5) + `<circle cy="-36" r="5" fill="${band}"/>`],
  }[head];
  return at(x, y, s, shadow(kneel ? 10 : 0, 0, kneel ? 100 : 82) + k(move, behind + arm(arms[0], -1) + p(body, robe) +
    line(kneel ? 'M-20 -90 Q-30 -40 -40 -6 M14 -60 Q30 -30 50 -4' : 'M-18 -112 Q-26 -50 -30 0 M10 -112 Q14 -50 12 2', '#000', 3.5, 'opacity=".16"') + p(shade, '#000', 'opacity=".12"') +
    (over ? p(kneel ? 'M-36 -128 C-58 -104 -62 -50 -82 -8 L-34 0 C-32 -60 -8 -100 22 -132z' : 'M-37 -206 C-60 -176 -66 -90 -66 -34 L-28 -24 C-32 -108 -10 -166 22 -210z', over) : '') +
    p(kneel ? 'M-46 -74 Q0 -60 46 -76 l1 11 Q0 -48 -49 -62z' : 'M-51 -128 Q0 -114 51 -128 l2 12 Q0 -100 -53 -116z', belt) +
    `<g transform="translate(0 ${-246 + dy})">${hat[0]}${face}${hat[1]}</g>` + (dy ? `<g transform="translate(0 ${dy})">${hold}</g>` : hold) + arm(arms[1], 1), delay), flip);
}
const staff = (x, y0, y1) => line(`M${x} ${y0} V${y1 + 30} q0 -34 26 -30 q18 6 10 26`, '#7a4c2c', 8);
function wings(c = '#fffaf0', sh = '#f0d9ae') {
  const feather = (x, y, len, w, a, fill) => `<g transform="translate(${x.toFixed()} ${y.toFixed()}) rotate(${a.toFixed()})">${p(`M${-w / 2} 0 C${-w * .62} ${len * .5} ${-w * .5} ${len * .96} 0 ${len} C${w * .5} ${len * .96} ${w * .62} ${len * .5} ${w / 2} 0z`, fill)}${line(`M0 ${len * .3} V${len * .86}`, sh, 2.5)}</g>`;
  const arc = t => [-205 * t, -150 * Math.sin(t * 2.1)];               // the leading edge, from shoulder to tip
  const row = (n, len, w, a0, a1, cols) => many(n, i => { const t = .12 + .88 * i / (n - 1), [x, y] = arc(t); return feather(x, y, len * (.62 + .5 * t), w, a0 + (a1 - a0) * t, cols[i % 2]); });
  const w = row(9, 158, 40, 2, 66, [c, '#fbeccb']) + row(8, 92, 38, 4, 62, ['#fff', c]) + row(7, 48, 34, 6, 56, [c, '#fff']) + line('M' + Array.from({ length: 13 }, (_, i) => arc(i / 12).map(v => v.toFixed()).join(' ')).join(' L'), '#fff', 36);
  return `<g transform="translate(-14 -176)"><g class="k-wingL">${w}</g></g><g transform="translate(14 -176) scale(-1 1)"><g class="k-wingR">${w}</g></g>`;
}
const angel = o => { const { x, y, s = 1, robe = '#fff6e0', ...rest } = o;
  return halo(x, y - 180 * s, 330 * s, '#fff0b8', .85) + k('float', person({ x, y, s, robe, belt: '#f0bd42', head: 'hair', hair: '#7a4a22', skin: '#c98d62', behind: wings(), ...rest }).replace(/<ellipse[^>]*#1a1020[^>]*>/, ''), (x % 7) / 2); };
const baby = (x, y, s = 1) => at(x, y, s, k('breathe', p('M-70 6 C-74 -22 -30 -34 10 -28 C50 -26 72 -12 70 6 C60 26 -56 28 -70 6z', '#fffaf0') + line('M-46 -20 q12 20 4 40 M-14 -28 q14 24 4 50 M18 -28 q12 24 4 48', '#e3d3b4', 4) +
  `<circle cx="54" cy="-14" r="25" fill="#c98d62"/>` + p('M32 -26 C36 -48 72 -48 78 -20 C66 -34 48 -34 32 -26z', '#5a3520') + line('M46 -12 q4 4 8 0 M62 -12 q4 4 8 0', '#2a1812', 2.6) + line('M54 -2 q4 4 8 0', '#8a3f30', 2.6) + el(46, -5, 5, 3, '#e0674a', 'opacity=".4"') + el(70, -5, 4, 3, '#e0674a', 'opacity=".4"')));
const manger = (x, y, s = 1) => at(x, y, s, shadow(0, 4, 130, .3) + line('M-84 0 L-50 -60 M84 0 L50 -60 M-50 0 L-84 -60 M50 0 L84 -60', '#5f3b22', 14) + many(17, i => line(`M${-96 + i * 12} -96 l${(i % 3 - 1) * 14} ${-20 - (i * 7) % 16}`, i % 2 ? '#f0c65c' : '#d9a63e', 6)) +
  baby(0, -112, 1) + p('M-112 -100 H112 L88 -44 H-88z', '#8f5c34') + line('M-104 -80 H104 M-96 -62 H96', '#6d4326', 4) + many(9, i => line(`M${-90 + i * 22} -98 l${(i % 3 - 1) * 10} 16`, '#f0c65c', 5)));

/* ---------- animals: all face right, feet at y = 0 ---------- */
const leg = (x, top, w, c, hoof, d, walk) => `<g class="${walk ? 'k-step' : ''}" style="animation-delay:-${d}s">` + p(`M${x - w * .6} ${top} L${x - w * .4} -8 L${x - w * .45} 0 H${x + w * .45} L${x + w * .4} -8 L${x + w * .6} ${top}z`, c) + `<rect x="${x - w * .47}" y="-9" width="${w * .94}" height="9" rx="2" fill="${hoof}"/></g>`;
const eye = (x, y, r = 4) => `<g class="k-blink"><circle cx="${x}" cy="${y}" r="${r}" fill="#21140f"/><circle cx="${x + r * .3}" cy="${y - r * .35}" r="${r * .32}" fill="#fff"/></g>`;
function quad(o) {                                 // horses, donkeys, cattle and deer share one build
  const { L = 170, h = 80, b = 74, c, dark, belly = '#fff', hoof = '#33241c', hx = L / 2 + 50, hy = -h - b - 50, nw = 24, muzzle = belly, w = 20, walk, extra = '', ears = '', mane = '', tail = '', hl = 1 } = o;
  const f = L / 2, t = -h - b;
  return shadow(0, 2, L * .62) + leg(-f + 40, -h - 10, w, dark, hoof, .3, walk) + leg(f - 42, -h - 10, w, dark, hoof, .9, walk) + `<g class="k-tail">${tail}</g>` +
    p(`M${-f} ${-h - 14} C${-f - 12} ${t + 10} ${-f + 24} ${t - 6} ${-f + 60} ${t} C${-20} ${t + 10} ${f - 60} ${t + 8} ${f - 24} ${t - 2} C${f + 14} ${t + 6} ${f + 12} ${-h - 10} ${f - 14} ${-h + 4} C${f - 50} ${-h + 14} ${-f + 40} ${-h + 12} ${-f + 12} ${-h + 4}z`, c) +
    p(`M${-f} ${-h - 14} C${-f + 40} ${-h - 2} ${f - 40} ${-h - 2} ${f + 4} ${-h - 24} C${f + 6} ${-h - 8} ${f} ${-h - 2} ${f - 14} ${-h + 4} C${f - 50} ${-h + 14} ${-f + 40} ${-h + 12} ${-f + 12} ${-h + 4}z`, belly, 'opacity=".5"') +
    leg(-f + 16, -h - 12, w, c, hoof, .9, walk) + leg(f - 18, -h - 12, w, c, hoof, .3, walk) + extra +
    `<g class="k-nod">` + p(`M${f - 56} ${t + 6} C${f - 20} ${t - 10} ${hx - nw - 8} ${hy + 40} ${hx - nw} ${hy - 4} L${hx + 14} ${hy + 14} C${hx} ${hy + 60} ${f + 18} ${t + 40} ${f} ${-h - 24}z`, c) + mane +
    `<g transform="translate(${hx} ${hy}) scale(${hl})">${ears}` + p('M-24 -18 C-12 -30 16 -26 30 -12 C48 2 62 16 60 28 C54 42 34 38 20 30 C4 26 -22 20 -26 2z', c) + p('M36 -6 C50 4 62 16 60 28 C54 42 38 38 30 34 C28 18 30 4 36 -6z', muzzle) + eye(10, -4, 4.4) + `<circle cx="51" cy="18" r="2.6" fill="#3a241c"/>` + '</g></g>';
}
const donkey = (walk, extra = '') => quad({ L: 180, h: 84, b: 72, c: '#8d8078', dark: '#6f635c', belly: '#ded3c6', walk, extra: line('M-70 -150 Q0 -146 70 -154', '#5b504a', 7) + extra, nw: 26,
  ears: p('M-18 -14 C-40 -50 -34 -74 -26 -78 C-12 -64 -8 -40 -6 -20z', '#6f635c') + `<g class="k-ear">${p('M-8 -18 C-18 -56 -6 -80 2 -82 C14 -62 12 -40 8 -20z', '#8d8078')}${p('M-3 -24 C-8 -54 0 -68 3 -70 C8 -56 7 -40 4 -24z', '#d9b5a4')}</g>`,
  mane: line('M50 -158 Q86 -178 106 -222', '#4d423c', 12), tail: line('M-90 -140 Q-116 -110 -106 -66', '#6f635c', 7) + el(-106, -58, 8, 16, '#4d423c') });
const zebra = walk => quad({ L: 164, h: 82, b: 70, c: '#fbf7ee', dark: '#d8d2c6', belly: '#fff', muzzle: '#3a3434', walk, nw: 28,
  extra: [-62, -36, -10, 16, 42].map((x, i) => p(`M${x} -150 q${i % 2 ? 14 : 8} 30 -4 62 q18 -32 16 -62z`, '#2d2828')).join(''), ears: p('M-14 -18 C-26 -40 -18 -50 -12 -52 C-2 -40 0 -30 0 -20z', '#fbf7ee'),
  mane: line('M46 -152 Q80 -172 100 -220', '#2d2828', 14) + line('M66 -140 l22 14 M80 -160 l20 12 M92 -182 l18 10', '#2d2828', 7), tail: line('M-82 -138 Q-104 -110 -98 -76', '#2d2828', 7) });
const deer = walk => quad({ L: 140, h: 92, b: 56, c: '#c98848', dark: '#a56b36', belly: '#f7e6cd', w: 14, walk, nw: 22, hl: .86,
  extra: [[-40, -132], [-16, -128], [10, -132], [-28, -116], [-2, -114], [28, -122]].map(([a, b]) => `<circle cx="${a}" cy="${b}" r="5" fill="#f7e6cd"/>`).join(''),
  ears: line('M-6 -22 C-20 -60 -40 -70 -36 -96 M-22 -62 L-2 -84 M4 -22 C10 -60 30 -70 26 -96 M14 -60 L-2 -74', '#7d5632', 6) + p('M-16 -14 C-44 -30 -48 -20 -50 -12 C-36 -2 -26 -2 -14 -6z', '#a56b36'), tail: el(-74, -136, 9, 15, '#fff') });
const ox = walk => quad({ L: 210, h: 78, b: 98, c: '#a0603a', dark: '#7f4a2c', belly: '#d9a77c', muzzle: '#eccdb0', walk, nw: 44, w: 26, hx: 142, hy: -176, hl: 1.15,
  ears: line('M-4 -22 C-6 -44 10 -56 26 -52', '#f3e6cb', 9) + line('M-14 -20 C-34 -34 -34 -54 -20 -62', '#f3e6cb', 9) + p('M-18 -12 C-46 -20 -52 -8 -52 -2 C-36 6 -26 4 -16 0z', '#7f4a2c'), tail: line('M-104 -164 Q-128 -120 -118 -70', '#7f4a2c', 7) + el(-118, -60, 9, 17, '#4d2c1a') });
const camel = (walk, c1 = '#a8322e', c2 = '#f0bd42') => shadow(0, 2, 130) + leg(-50, -110, 20, '#a97b48', '#6b4a2c', .3, walk) + leg(48, -110, 20, '#a97b48', '#6b4a2c', .9, walk) + `<g class="k-tail">${line('M-100 -160 Q-124 -130 -114 -90', '#a97b48', 7)}</g>` +
  p('M-104 -120 C-116 -176 -84 -196 -50 -194 C-36 -252 36 -256 48 -194 C84 -190 104 -164 96 -124 C70 -92 -84 -88 -104 -120z', '#cf9f62') + p('M-104 -128 C-60 -104 50 -108 98 -136 C98 -128 98 -126 96 -124 C70 -92 -84 -88 -104 -120z', '#a97b48') + leg(-76, -118, 21, '#cf9f62', '#6b4a2c', .9, walk) + leg(74, -118, 21, '#cf9f62', '#6b4a2c', .3, walk) +
  `<g class="k-nod">` + p('M52 -170 C90 -130 112 -150 118 -210 L122 -270 L152 -262 C152 -190 148 -110 90 -112 C70 -114 54 -130 52 -170z', '#cf9f62') + p('M112 -262 C112 -292 146 -296 160 -280 C184 -272 198 -258 194 -246 C186 -234 160 -238 146 -244 C126 -242 112 -248 112 -262z', '#cf9f62') + p('M118 -282 q-12 -18 -4 -26 q14 8 14 22z', '#a97b48') + eye(146, -268) + line('M182 -248 q-14 4 -22 0', '#7a5630', 3) + line('M124 -246 Q140 -256 156 -278 M124 -246 L60 -200', c1, 5) + '</g>' +
  p('M-56 -196 C-40 -250 40 -252 54 -196 L64 -128 Q0 -112 -66 -128z', c1) + line('M-62 -140 Q0 -124 60 -140', c2, 8) + line('M-58 -164 Q0 -148 57 -164', c2, 4) + many(8, i => line(`M${-60 + i * 17} -124 v14`, c2, 5));
const elephant = walk => shadow(10, 2, 160) + leg(-56, -90, 44, '#76808f', '#5d6675', .3, walk) + leg(56, -90, 44, '#76808f', '#5d6675', .9, walk) + `<g class="k-tail">${line('M-124 -170 Q-146 -140 -138 -96', '#76808f', 7)}</g>` +
  p('M-128 -90 C-142 -210 -60 -236 20 -226 C96 -222 124 -170 120 -104 C110 -66 -110 -60 -128 -90z', '#97a2b2') + p('M-128 -96 C-60 -76 60 -78 120 -118 C120 -112 120 -108 120 -104 C110 -66 -110 -60 -128 -90z', '#76808f') + leg(-90, -100, 46, '#97a2b2', '#5d6675', .9, walk) + leg(88, -100, 46, '#97a2b2', '#5d6675', .3, walk) +
  `<g class="k-nod">` + line('M186 -176 C226 -150 210 -96 216 -62 Q220 -34 244 -44', '#97a2b2', 32) + line('M202 -140 h22 M200 -116 h22 M200 -92 h24', '#76808f', 4) + `<circle cx="146" cy="-190" r="62" fill="#97a2b2"/>` + p('M172 -150 q34 8 42 -18 q-4 34 -40 36z', '#fffbe8') + eye(176, -200, 5.5) +
  `<g class="k-ear">${p('M136 -240 C70 -268 40 -220 56 -168 C70 -128 116 -128 134 -160 C148 -188 148 -220 136 -240z', '#76808f')}${p('M126 -226 C84 -242 62 -212 72 -174 C82 -146 112 -146 124 -170 C134 -190 134 -212 126 -226z', '#d9a7a4', 'opacity=".55"')}</g></g>`;
const giraffe = walk => { const c = '#f1bf5e', d = '#b8692e'; return shadow(0, 2, 110) + leg(-34, -150, 18, '#d59f45', '#5d3a20', .3, walk) + leg(34, -150, 18, '#d59f45', '#5d3a20', .9, walk) + `<g class="k-tail">${line('M-78 -210 Q-98 -170 -90 -130', '#d59f45', 6)}${el(-90, -122, 7, 14, '#5d3a20')}</g>` +
  p('M-80 -150 C-92 -220 -50 -232 -20 -232 C30 -244 70 -262 78 -236 C92 -190 84 -156 70 -148 C40 -134 -60 -134 -80 -150z', c) + leg(-60, -158, 19, c, '#5d3a20', .9, walk) + leg(60, -158, 19, c, '#5d3a20', .3, walk) +
  [[-52, -196, 17], [-18, -204, 15], [-34, -168, 13], [8, -176, 16], [34, -212, 16], [50, -176, 13]].map(([x, y, r]) => p(`M${x - r} ${y} L${x - r * .4} ${y - r} L${x + r * .8} ${y - r * .7} L${x + r} ${y + r * .5} L${x} ${y + r}z`, d)).join('') +
  `<g class="k-nod">` + p('M22 -236 C56 -300 74 -380 80 -452 L114 -446 C112 -360 104 -270 78 -190z', c) + line('M26 -244 C56 -304 72 -380 78 -450', d, 9) + [[86, -404, 10], [98, -368, 9], [80, -340, 11], [90, -300, 11], [66, -272, 12]].map(([x, y, r]) => p(`M${x - r} ${y} L${x} ${y - r} L${x + r} ${y - r * .2} L${x + r * .5} ${y + r}z`, d)).join('') +
  line('M88 -482 l-6 -28 M106 -482 l0 -28', d, 7) + `<circle cx="82" cy="-512" r="7" fill="#5d3a20"/><circle cx="106" cy="-512" r="7" fill="#5d3a20"/>` + p('M76 -478 q-28 -10 -34 4 q14 14 34 10z', '#d59f45') + p('M74 -466 C74 -494 108 -496 124 -480 C146 -468 164 -452 158 -442 C146 -428 122 -436 106 -438 C86 -438 74 -448 74 -466z', c) + p('M134 -472 C150 -464 164 -450 158 -442 C150 -432 136 -434 128 -436 C124 -450 126 -462 134 -472z', '#fae3ae') + eye(112, -468, 5) + '</g>'; };
const lion = walk => shadow(0, 2, 120) + leg(-46, -70, 24, '#c98c3c', '#c98c3c', .3, walk) + leg(40, -70, 24, '#c98c3c', '#c98c3c', .9, walk) + `<g class="k-tail">${line('M-92 -110 C-140 -110 -130 -170 -150 -184', '#e0a64e', 9)}${el(-152, -190, 14, 18, '#9a4f22')}</g>` +
  p('M-98 -64 C-110 -130 -60 -146 -10 -140 C50 -146 92 -130 90 -84 C84 -48 -84 -44 -98 -64z', '#e9b25a') + leg(-72, -74, 26, '#e9b25a', '#e9b25a', .9, walk) + leg(66, -74, 26, '#e9b25a', '#e9b25a', .3, walk) +
  `<g class="k-nod"><g transform="translate(92 -146)"><g>${many(14, i => { const a = i * Math.PI / 7; return `<circle cx="${(Math.cos(a) * 50).toFixed()}" cy="${(Math.sin(a) * 52).toFixed()}" r="21" fill="${i % 2 ? '#a9582a' : '#8d441f'}"/>`; })}<circle r="54" fill="#a9582a"/></g><circle cx="-28" cy="-36" r="13" fill="#e9b25a"/><circle cx="32" cy="-36" r="13" fill="#e9b25a"/>` +
  el(2, 2, 40, 42, '#f0bf6c') + el(4, 20, 21, 16, '#fbe6bd') + p('M-8 6 h24 q-4 14 -12 14 q-8 0 -12 -14z', '#5a2c1a') + line('M4 20 v6 q-8 8 -14 2 M4 26 q8 8 14 2', '#5a2c1a', 3) + eye(-14, -8, 5) + eye(21, -8, 5) + '</g></g>';
const sheep = (walk, wool = '#fffaf0', sh = '#dccfba') => shadow(0, 2, 74) + leg(-24, -40, 12, '#3d302b', '#241a16', .3, walk) + leg(22, -40, 12, '#3d302b', '#241a16', .9, walk) + leg(-38, -42, 12, '#53433c', '#241a16', .9, walk) + leg(38, -42, 12, '#53433c', '#241a16', .3, walk) +
  `<g fill="${sh}"><circle cx="-52" cy="-52" r="22"/><circle cx="-20" cy="-40" r="22"/><circle cx="16" cy="-40" r="22"/><circle cx="46" cy="-52" r="20"/></g><g fill="${wool}"><circle cx="-56" cy="-70" r="24"/><circle cx="-34" cy="-94" r="26"/><circle cx="2" cy="-102" r="27"/><circle cx="36" cy="-92" r="25"/><circle cx="52" cy="-68" r="21"/>${el(-4, -70, 56, 32, wool)}</g>` + line('M-44 -80 q10 10 20 0 M-8 -88 q10 10 20 0 M-22 -62 q10 10 20 0 M20 -66 q10 10 20 0', sh, 4) +
  `<g class="k-nod">${p('M50 -98 q-24 0 -28 14 q18 8 30 0z', '#3d302b')}${p('M44 -104 C54 -120 80 -114 86 -94 C96 -78 98 -64 88 -58 C74 -54 48 -70 44 -104z', '#53433c')}<g fill="${wool}"><circle cx="50" cy="-112" r="12"/><circle cx="66" cy="-116" r="12"/></g>${eye(72, -90, 4)}</g>`;
const rabbit = () => shadow(0, 1, 36) + el(-10, -26, 30, 25, '#c9a27c') + `<circle cx="-38" cy="-20" r="10" fill="#fff"/>` + el(-16, -8, 20, 8, '#b28a64') + el(18, -6, 11, 6, '#c9a27c') + `<g class="k-ear">${p('M14 -58 C0 -96 8 -110 14 -110 C24 -98 24 -76 24 -58z', '#c9a27c')}${p('M26 -58 C26 -92 36 -104 42 -102 C46 -86 40 -68 34 -56z', '#b28a64')}</g><circle cx="24" cy="-46" r="19" fill="#c9a27c"/>${eye(30, -49, 3.6)}<circle cx="42" cy="-43" r="3" fill="#7a3f36"/>`;
const tortoise = () => shadow(0, 1, 60) + el(-28, -8, 11, 9, '#7f9a56') + el(28, -8, 11, 9, '#7f9a56') + `<g class="k-nod">${p('M36 -24 C52 -44 80 -46 84 -30 C84 -18 62 -14 40 -12z', '#93ad66')}${eye(72, -32, 3.4)}</g>` + p('M-54 -12 C-54 -66 50 -68 52 -12z', '#8a6235') + p('M-26 -16 l12 -26 h26 l12 26z M-46 -16 q2 -18 14 -26 l8 4 l-10 22z', '#b58648');
const bird = (c = '#fff', c2 = '#d9e2ea', beak = '#e8963a', leaf) => `<g class="k-flap">${p('M-6 -6 C-26 -40 -58 -66 -84 -62 C-74 -36 -48 -4 6 6z', c2)}</g>` + p('M-52 14 C-40 -8 -10 -14 14 -10 C22 -26 46 -26 50 -8 C50 6 36 12 24 14 C4 28 -30 26 -52 14z', c) + p('M-40 10 L-84 6 L-76 18 L-86 28 L-38 20z', c2) + p('M49 -12 l17 6 l-17 5z', beak) + `<circle cx="38" cy="-12" r="3" fill="#21140f"/>` +
  (leaf ? line('M62 -4 Q80 4 96 -4', '#4d6b34', 4) + p('M70 0 q8 -18 22 -14 q-4 16 -22 14z M80 2 q8 16 22 10 q-6 -14 -22 -10z', '#7da34c') : '') + `<g class="k-flap2">${p('M-4 -2 C-2 -46 -26 -84 -58 -96 C-62 -58 -44 -8 16 8z', c)}${line('M-6 -14 C-16 -46 -32 -68 -50 -82 M-16 -10 C-26 -34 -38 -48 -52 -58', c2, 4)}</g>`;
const flock = (x, y, s, c, n = 5) => many(n, i => at(x + i * 46, y + Math.abs(i - 2) * 22, s, k('float', `<g class="k-flapfar">${line('M-20 -8 Q-10 -16 0 0 Q10 -16 20 -8', c, 5)}</g>`, i * .6)));
const fish = (c1, c2, c3 = '#fff') => `<g class="k-finny">${p('M-44 0 L-84 -30 Q-74 0 -84 30z', c2)}</g>` + p('M-52 0 C-30 -40 30 -44 58 0 C30 40 -30 40 -52 0z', c1) + p('M-18 -31 Q4 -58 28 -30z', c2) + p('M-8 -30 q14 30 0 62 q12 0 18 -2 q12 -30 0 -62z M22 -28 q12 28 0 56 q10 -4 14 -8 q8 -20 0 -40z', c3, 'opacity=".75"') + p('M-10 6 Q-34 22 -20 30 Q-2 24 4 10z', c2) + `<circle cx="42" cy="-7" r="6.5" fill="#fff"/><circle cx="44" cy="-7" r="3.4" fill="#21140f"/>`;
const whale = () => `<g class="k-finny">${p('M-196 -8 C-240 -30 -260 -74 -300 -72 C-296 -40 -276 -20 -262 -4 C-286 6 -304 28 -300 52 C-262 50 -236 22 -192 14z', '#2b5a86')}</g>` + p('M-214 4 C-150 -50 -80 -112 60 -112 C176 -112 230 -56 228 -2 C226 62 130 96 30 88 C-80 80 -160 40 -214 4z', '#3a74a6') + p('M-150 32 C-60 54 100 44 227 -14 C230 62 130 96 30 88 C-50 82 -106 58 -150 32z', '#e8f1f3') + line('M20 82 Q100 78 170 40 M0 70 Q90 64 190 18', '#a9c4d0', 5) +
  `<g class="k-finny">${p('M40 40 C30 100 -14 140 -50 136 C-46 96 -28 56 -4 30z', '#2b5a86')}</g>` + eye(152, -14, 8) + line('M226 -18 Q180 8 140 12', '#23496c', 5) + el(20, -70, 60, 14, '#fff', 'opacity=".12"');
const jelly = c => `<g class="k-float">${many(5, i => line(`M${-24 + i * 12} 0 q${i % 2 ? 12 : -12} 26 0 50 q${i % 2 ? -10 : 10} 20 0 40`, c, 4, 'opacity=".7"'))}${p('M-36 4 C-40 -50 40 -50 36 4 Q24 -6 12 4 Q0 -6 -12 4 Q-24 -6 -36 4z', c)}${el(-10, -22, 12, 7, '#fff', 'opacity=".4"')}</g>`;

/* ---------- the ark ---------- */
function ark(o = {}) {                             // about 760 wide; the keel sits at y = 0
  const { door = 'open', noah = '' } = o, wood = '#a9683a', dk = '#7c4827';
  return p('M-400 -170 C-380 -60 -310 0 -230 0 H230 C310 0 380 -60 410 -190 C300 -160 -290 -150 -400 -170z', grad('#b87542', '#7c4524')) + many(4, i => line(`M${-388 + i * 24} ${-134 + i * 34} Q0 ${-112 + i * 34} ${392 - i * 26} ${-146 + i * 36}`, dk, 5)) + many(13, i => line(`M${-300 + i * 50} ${-150 + (i % 3) * 34} v28`, dk, 4)) +
    p('M-400 -170 C-290 -150 300 -160 410 -190 l4 -22 C300 -178 -290 -172 -408 -194z', '#cf8c50') +
    `<rect x="-270" y="-300" width="540" height="130" fill="${wood}"/><rect x="90" y="-300" width="180" height="130" fill="#000" opacity=".12"/>` + many(5, i => line(`M-268 ${-280 + i * 25} H268`, dk, 3, 'opacity=".6"')) +
    p('M-310 -296 L-230 -376 H230 L310 -296z', grad('#8f5230', '#6b3a20')) + many(12, i => line(`M${-226 + i * 41} -372 L${-300 + i * 54} -300`, '#55301b', 3, 'opacity=".6"')) +
    [-210, -110, 150].map(x => `<rect x="${x}" y="-262" width="56" height="52" rx="6" fill="#3a2118"/><rect class="k-lamp" x="${x + 5}" y="-257" width="46" height="42" rx="4" fill="#ffcf70"/>` + line(`M${x + 28} -257 v42`, '#3a2118', 5)).join('') + noah +
    (door === 'none' ? '' : `<rect x="-20" y="-158" width="130" height="150" rx="6" fill="#2a1711"/>` + (door === 'open' ? `<rect x="-12" y="-150" width="114" height="142" fill="${grad('#ffcf70/.75', '#a8622e/.5')}"/>` : `<rect x="-14" y="-152" width="118" height="142" fill="#94582f"/>` + line('M16 -150 v138 M46 -150 v138 M76 -150 v138', dk, 4) + line('M-12 -120 h114 M-12 -46 h114', '#4f2d1a', 9)));
}
const stable = (x, y, s = 1) => at(x, y, s, `<rect x="-400" y="-440" width="800" height="440" fill="${grad('#4a2c22', '#6e4229')}"/>` + many(13, i => line(`M${-390 + i * 65} -430 V0`, '#3a2119', 5)) + halo(0, -170, 420, '#ffcb66', .75) + `<rect x="-424" y="-450" width="36" height="450" fill="#7f5132"/><rect x="388" y="-450" width="36" height="450" fill="#6b4329"/>` +
  p('M-520 -430 L0 -650 L520 -430 L486 -396 L0 -596 L-486 -396z', '#b98a3e') + many(26, i => { const u = i / 25, X = -490 + u * 980, Y = -434 - 202 * (1 - Math.abs(u * 2 - 1)); return line(`M${X.toFixed()} ${Y.toFixed()} l${u < .5 ? -14 : 14} 40`, i % 2 ? '#e0b35a' : '#96692c', 7); }) + p('M-388 -430 L0 -596 L388 -430z', '#3d241c') +
  line('M0 -590 V-470', '#241410', 5) + k('swing', `<rect x="-20" y="-472" width="40" height="52" rx="8" fill="#ffdf8a" stroke="#4f2d1a" stroke-width="7"/>`));

window.PB = { defs, grad, glow, many, seeded, at, tap, k, p, line, el, shadow, sky, stars, halo, rays, sun, moon, cloud, hill, specks, grass, flowers, waves, glints, rain, motes, tree, palm, cypress, house, person, staff, angel, baby, manger,
  donkey, zebra, deer, ox, camel, elephant, giraffe, lion, sheep, rabbit, tortoise, bird, flock, fish, whale, jelly, ark, stable };
})();
