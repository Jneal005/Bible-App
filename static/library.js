/* The feature library on Home: one square for everything in the More menu, each with a small moving picture of what it does.
   The squares are copied from the menu, so a new menu item gets one by itself; give it a picture in PICS, or it shows its icon.
   PICS keys are the item's data-tab, or the name of its other data- attribute (data-voices is "voices"). */
(() => {
  const T = (x, y, size, fill, text, more = '') => `<text x="${x}" y="${y}" font-size="${size}" fill="${fill}" ${more}>${text}</text>`;
  const bold = 'font-weight="700"', mid = 'text-anchor="middle"', serif = `font-family="'Source Serif 4',Georgia,serif"`;
  const box = (x, y, w, h, fill = '#fff', r = 8) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" fill="${fill}"/>`;
  const line = (x, y, w, fill = '#d9d4d4') => box(x, y, w, 5, fill, 2.5);
  const bg = c => `<rect x="-60" y="-60" width="320" height="240" fill="${c}"/>`;
  const late = (s, inner, cls = 'a-pop') => `<g class="${cls}" style="animation-delay:${s}s">${inner}</g>`;
  const tick = (x, y, c = '#fff') => `<path d="M${x} ${y}l3.5 3.5 6.5-7.5" fill="none" stroke="${c}" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/>`;
  const star = (x, y, i) => late(i * .35, `<path transform="translate(${x} ${y})" fill="#f6b73c" d="M0-12l3.6 7.4 8.2 1.1-6 5.7 1.5 8.1L0 6.4l-7.3 3.9 1.5-8.1-6-5.7 8.2-1.1z"/>`);
  const PICS = {
    verse: () => `<image href="/static/verse/${VPICS[Math.floor(Date.now() / 864e5) % 7]}.jpg" x="-60" y="-30" width="320" height="180" preserveAspectRatio="xMidYMid slice"/><rect x="-60" y="-60" width="320" height="240" fill="#0c0e16" opacity=".45"/>
      <g class="a-float">${T(100, 52, 15, '#fff', '\u201cThis is the day which', `${bold} ${mid} ${serif}`)}${T(100, 71, 15, '#fff', 'the LORD hath made\u201d', `${bold} ${mid} ${serif}`)}</g>${T(100, 92, 10, '#fff', 'Psalms 118:24', `${mid} font-weight="600"`)}`,
    picture: () => `${bg('#f4c879')}<path fill="#a35a2a" d="M26 26h148v76H26z"/><path fill="#fffaf0" d="M100 28q-34-12-68-4v72q34-8 68 4z"/><path fill="#cfe8f7" d="M100 28q34-12 68-4v72q-34-8-68 4z"/><path fill="none" stroke="#e0cfae" stroke-width="2" d="M100 28v72"/>
      ${line(42, 40, 44)}${line(42, 52, 40)}${line(42, 64, 45)}${line(42, 76, 28)}<path fill="none" stroke="#e86a6a" stroke-width="3" d="M112 56a23 23 0 0 1 46 0"/><path fill="none" stroke="#f6b73c" stroke-width="3" d="M116 56a19 19 0 0 1 38 0"/><path fill="none" stroke="#5aa469" stroke-width="3" d="M120 56a15 15 0 0 1 30 0"/>
      <g class="a-rock"><path fill="#8a5a2b" d="M116 66h38l-6 14h-26z"/><path fill="#b9814a" d="M124 56h22v10h-22z"/><path fill="#6b3f1c" d="M121 57l14-9 14 9z"/></g><path fill="#4a90b8" d="M101 80q8-5 16 0t17 0 17 0 17 0v16q-34-7-67 3z"/>`,
    search: () => `${bg('#dbe7fb')}${box(28, 18, 144, 26, '#fff', 13)}<circle cx="43" cy="30" r="5" fill="none" stroke="#636161" stroke-width="2.2"/><path d="M47 34l4 4" stroke="#636161" stroke-width="2.2" stroke-linecap="round"/>${T(58, 35, 13, '#121212', 'love', bold)}<path class="a-pulse" d="M90 24v14" stroke="#c9252d" stroke-width="2"/>
      ${late(.2, `${box(28, 51, 144, 25)}<rect x="37" y="56" width="29" height="15" rx="3" fill="#ffe58f"/>${T(38, 68, 13, '#121212', 'Love worketh no ill')}`)}${late(.7, `${box(28, 81, 144, 25)}<rect x="37" y="86" width="26" height="15" rx="3" fill="#ffe58f"/>${T(38, 98, 13, '#121212', 'love one another')}`)}`,
    related: () => `${bg('#e3dcf6')}<path class="a-dash" d="M74 60L118 34M74 60L118 88" stroke="#6b4fbb" stroke-width="2.6" stroke-dasharray="6 5" fill="none"/>${box(16, 38, 68, 44, '#6b4fbb', 10)}${T(50, 57, 9.5, '#fff', 'Ask, and it', `${mid} ${bold}`)}${T(50, 71, 9.5, '#fff', 'shall be given', `${mid} ${bold}`)}
      ${late(.3, `${box(112, 17, 72, 36, '#fff', 9)}${T(148, 32, 11, '#121212', 'James 1:6', `${mid} ${bold}`)}${T(148, 45, 10, '#636161', 'ask in faith', mid)}`)}${late(.9, `${box(112, 69, 72, 36, '#fff', 9)}${T(148, 84, 11, '#121212', '1 John 5:14', `${mid} ${bold}`)}${T(148, 97, 10, '#636161', 'he heareth us', mid)}`)}`,
    journal: () => `${bg('#f6d9c4')}${box(46, 12, 104, 100, '#fffdf8', 8)}${box(46, 12, 12, 100, '#c9252d', 5)}${T(67, 33, 10, '#121212', 'Today I learned', bold)}<path d="M68 50h68M68 66h68M68 82h68M68 98h68" stroke="#e8dfd2" stroke-width="1.5"/>
      <rect x="67" y="40" width="50" height="8" rx="3" fill="#cdf2c4"/><path d="M69 47q5-7 9 0t9 0 9 0 9 0 9 0M69 63q5-7 9 0t9 0 9 0 9 0 9 0 9 0M69 79q5-7 9 0t9 0" fill="none" stroke="#3b5b8c" stroke-width="2" stroke-linecap="round"/><g class="a-bob"><path fill="#f6b73c" d="M98 78l34-34 9 9-34 34z"/><path fill="#fbe3bd" d="M98 78l9 9-13 4z"/><path fill="#e86a6a" d="M132 44l5-5 9 9-5 5z"/></g>`,
    community: () => `${bg('#cdeadb')}${late(0, `<path fill="#fff" d="M34 16h92a10 10 0 0 1 10 10v18a10 10 0 0 1-10 10H54l-12 10V54h-8a10 10 0 0 1-10-10V26a10 10 0 0 1 10-10z"/>${T(80, 39, 12, '#121212', 'Please pray for me', `${mid} font-weight="600"`)}`)}
      ${late(.9, `<path fill="#1d7a55" d="M84 68h82a10 10 0 0 1 10 10v16a10 10 0 0 1-10 10H84a10 10 0 0 1-10-10V78a10 10 0 0 1 10-10z"/><path fill="#fff" d="M94 93q-10-8-6-13 4-3 6 2 2-5 6-2 4 5-6 13z"/>${T(132, 90, 12, '#fff', 'I prayed', `${mid} ${bold}`)}`)}`,
    trivia: () => `${bg('#fbe3a1')}${T(100, 29, 15, '#121212', 'Who built the ark?', `${mid} ${bold}`)}${box(36, 40, 128, 20)}${T(48, 54, 12, '#121212', 'Moses')}${box(36, 65, 128, 20)}${T(48, 79, 12, '#121212', 'Noah')}${box(36, 90, 128, 20)}${T(48, 104, 12, '#121212', 'David')}
      ${late(.5, `${box(36, 65, 128, 20, '#1d7a3a')}${T(48, 79, 12, '#fff', 'Noah', bold)}${tick(144, 75)}`)}`,
    notify: () => `${bg('#cfd8f0')}${box(58, 10, 84, 130, '#22252e', 14)}${box(63, 15, 74, 125, '#5a73b5', 10)}${T(100, 40, 19, '#fff', '8:00', `${mid} ${bold}`)}
      ${late(.4, `${box(30, 54, 140, 40, '#fff', 11)}<rect x="38" y="63" width="22" height="22" rx="6" fill="#c9252d"/><path fill="#fff" d="M49 69q-3-2-7-2v11q4 0 7 2 3-2 7-2V67q-4 0-7 2z"/>${T(68, 71, 11, '#121212', 'Verse of the day', bold)}${T(68, 85, 10, '#636161', 'Your verse is ready')}`)}`,
    feedback: () => `${bg('#fde2e4')}${box(24, 18, 152, 84, '#fff', 14)}${[0, 1, 2, 3, 4].map(i => star(48 + i * 26, 45, i)).join('')}${line(42, 70, 116)}${line(42, 82, 76)}`,
    account: () => `${bg('#d6e9ee')}${box(24, 24, 96, 62, '#22252e', 8)}${box(29, 29, 86, 52, '#fff', 4)}${box(14, 86, 116, 7, '#6f7685', 3.5)}${box(140, 34, 40, 66, '#22252e', 8)}${box(144, 39, 32, 56, '#fff', 4)}
      <circle cx="46" cy="47" r="9" fill="#2f7f92"/>${line(62, 41, 42)}${line(62, 51, 30)}<g class="a-pulse">${line(40, 66, 64, '#ffe58f')}</g><circle cx="160" cy="53" r="7" fill="#2f7f92"/>${line(150, 66, 20)}<g class="a-pulse">${line(150, 78, 20, '#ffe58f')}</g>`,
    survey: () => `${bg('#e1ecc8')}${box(40, 12, 120, 100, '#fff', 10)}${[['Genesis', 0], ['Psalms', .5], ['Matthew', 1]].map(([n, s], i) => `${box(52, 24 + i * 28, 18, 18, '#eae7e7', 5)}${late(s, `${box(52, 24 + i * 28, 18, 18, '#5b8c2a', 5)}${tick(56, 33 + i * 28)}`)}${T(80, 38 + i * 28, 14, '#121212', n, 'font-weight="600"')}`).join('')}`,
    voices: () => `${bg('#2b2550')}<circle cx="46" cy="60" r="22" fill="#fff"/><path fill="#2b2550" d="M40 49l18 11-18 11z"/>${[14, 30, 46, 26, 54, 36, 20, 42, 24, 12].map((h, i) => late(-i * .4, `<rect x="${80 + i * 10}" y="${60 - h / 2}" width="5" height="${h}" rx="2.5" fill="${i % 2 ? '#f6b73c' : '#b9a7ff'}"/>`, 'a-pulse')).join('')}`,
    plans: () => `${bg('#cfe9f5')}${box(36, 14, 128, 92, '#fff', 10)}<path fill="#2f7f92" d="M46 14h108a10 10 0 0 1 10 10v10H36V24a10 10 0 0 1 10-10z"/>${T(100, 29, 11, '#fff', 'Day 9', `${mid} ${bold}`)}
      ${[...Array(15)].map((_, i) => { const x = 46 + i % 5 * 23, y = 41 + Math.floor(i / 5) * 21; return box(x, y, 16, 16, '#e6e9ec', 5) + (i < 9 ? late(i * .12, box(x, y, 16, 16, '#2f7f92', 5) + tick(x + 3, y + 8)) : ''); }).join('')}`,
    memory: () => `${bg('#f7d3e0')}<g transform="rotate(-6 100 60)">${box(34, 24, 132, 72, '#f0b3c8', 10)}</g>${box(34, 24, 132, 72, '#fff', 10)}${T(46, 46, 12, '#121212', 'The LORD is my', bold)}<path d="M46 67h62" stroke="#c9252d" stroke-width="2" stroke-dasharray="4 3"/>${late(.6, T(47, 63, 13, '#c9252d', 'shepherd', bold))}${T(46, 84, 10, '#636161', 'Psalms 23:1')}
      <path class="a-pulse" fill="#c9252d" d="M140 86q-15-12-9-20 6-5 9 3 3-8 9-3 6 8-9 20z"/>`,
    dictionary: () => `${bg('#f9dfae')}${box(30, 14, 140, 92, '#fff', 10)}${T(44, 40, 17, '#121212', 'charity', `${bold} ${serif}`)}<path d="M44 46h54" stroke="#c9252d" stroke-width="2.4"/>${late(.5, `<path fill="#c9252d" d="M52 56h98a8 8 0 0 1 8 8v22a8 8 0 0 1-8 8H52a8 8 0 0 1-8-8V64a8 8 0 0 1 8-8h8l6-7 6 7z"/>${T(56, 79, 13, '#fff', 'Love for others', bold)}`)}`,
    friends: () => `${bg('#d3e8c9')}${[[52, '#c9252d'], [148, '#2f7f92']].map(([x, c]) => `<circle cx="${x}" cy="70" r="13" fill="${c}"/><path fill="${c}" d="M${x - 24} 130v-16a24 24 0 0 1 48 0v16z"/>`).join('')}<path class="a-dash" d="M70 88q30 16 60 0" stroke="#5b8c2a" stroke-width="2.6" stroke-dasharray="6 5" fill="none"/>
      ${late(.3, `${box(52, 14, 96, 36, '#fff', 11)}<path fill="#fff" d="M66 49l-6 9 16-9z"/>${T(100, 30, 11, '#121212', 'Psalms 46:1', `${mid} ${bold}`)}${T(100, 43, 10, '#636161', 'This is for you', mid)}`)}`,
    homeHow: () => `${bg('#f3dfd0')}${box(58, 10, 84, 130, '#22252e', 14)}${box(63, 15, 74, 125, '#fff', 10)}${[[70, 24], [92, 24], [114, 24], [70, 47], [114, 47], [70, 70], [92, 70]].map(([x, y], i) => box(x, y, 16, 16, ['#cfe6ff', '#cdf2c4', '#ffe58f', '#ffd6e7'][i % 4], 5)).join('')}
      ${late(.3, '<rect x="85" y="40" width="30" height="30" rx="8" fill="#c9252d"/><path fill="#fff" d="M100 49q-4-3-10-3v15q6 0 10 3 4-3 10-3V46q-6 0-10 3z"/>')}`,
    tour: () => `${bg('#17303a')}<path class="a-dash" d="M26 92Q56 40 92 66T172 30" fill="none" stroke="#f6b73c" stroke-width="3" stroke-dasharray="7 6"/><circle cx="26" cy="92" r="7" fill="#fff"/><circle cx="92" cy="66" r="7" fill="#fff"/><g class="a-bob"><path fill="#c9252d" d="M168 34q-15-15-15-24a15 15 0 0 1 30 0q0 9-15 24z" transform="translate(0 6)"/><circle cx="168" cy="17" r="5.5" fill="#fff"/></g>
      <g transform="translate(140 84)"><circle r="21" fill="#fff"/><g class="a-sway"><path fill="#c9252d" d="M0-15l5 15H-5z"/><path fill="#8a8f98" d="M0 15l5-15H-5z"/></g></g>`,
  };
  const kind = a => a.dataset.tab || Object.keys(a.dataset)[0];
  $('#lib').innerHTML = '';
  for (const item of document.querySelectorAll('#menu a')) {
    const a = item.cloneNode(true), pic = PICS[kind(a)], art = document.createElement('div');
    a.classList.remove('inbar'); art.className = 'art' + (pic ? '' : ' plain'); art.setAttribute('aria-hidden', 'true');
    if (pic) { a.querySelector('.ic').remove(); art.innerHTML = `<svg viewBox="0 0 200 120" preserveAspectRatio="xMidYMid slice">${pic()}</svg>`; } else art.append(a.querySelector('.ic'));
    a.prepend(art); $('#lib').append(a);
  }
  /* the pictures only move while they are on screen */
  new IntersectionObserver(([e]) => $('#lib').classList.toggle('rest', !e.isIntersecting)).observe($('#lib'));
  $('#haskChips').addEventListener('click', e => { const b = e.target.closest('button'); if (b) { $('#haskq').value = b.textContent; $('#hask').requestSubmit(); } });
})();
