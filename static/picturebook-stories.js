/* Picture book stories: which verses each page shows, and the scene drawn for it.
   Verse text is never written here. The app fetches it from its own King James text. */
(() => {
'use strict';
const { defs, grad, glow, many, seeded, at, tap, k, p, line, el, shadow, sky, stars, halo, rays, sun, moon, cloud, hill, specks, grass, flowers, waves, glints, rain, motes, tree, palm, cypress, house, person, staff, angel, baby, manger,
  donkey, zebra, deer, ox, camel, elephant, giraffe, lion, sheep, rabbit, tortoise, bird, flock, fish, whale, jelly, ark, stable } = window.PB;

/* the same people keep the same clothes on every page */
const NOAH = { robe: '#8a3f35', over: '#d9a441', cloth: '#f0dfba', band: '#8a3f35', beard: 1, old: 1, skin: '#a96f49' };
const WIFE = { robe: '#2f7f86', head: 'veil', cloth: '#f1c9a5', belt: '#f0bd42', skin: '#b67a52' };
const SONS = [{ robe: '#466b9c', cloth: '#e8d6b0', beard: 1, skin: '#a96f49' }, { robe: '#6c8a45', head: 'hair', beard: 1, skin: '#95603d' }, { robe: '#c9743a', head: 'turban', cloth: '#f3e3c2', skin: '#b67a52' }];
const MARY = { robe: '#3a68a8', over: '#5d8fd0', head: 'veil', cloth: '#dfeaf7', belt: '#f0bd42', skin: '#c08a60' };
const JOSEPH = { robe: '#8b5a34', over: '#5f7d4a', cloth: '#e6cf9f', band: '#5f7d4a', beard: 1, skin: '#a96f49' };
const SHEP = [{ robe: '#b5653a', cloth: '#ead9b4', beard: 1, skin: '#a06a44' }, { robe: '#5c7f8c', cloth: '#e3b77a', band: '#46606b', skin: '#b67a52' }, { robe: '#94804a', head: 'hair', skin: '#b67a52' }];
const KINGS = [{ robe: '#7a2f6b', over: '#d9a441', head: 'crown', beard: 1, skin: '#7d4e31', band: '#c23b3b' }, { robe: '#1f7a72', over: '#c8463a', head: 'turban', cloth: '#f4e6c8', band: '#c23b3b', beard: 1, old: 1, skin: '#b67a52' }, { robe: '#c2562c', over: '#34508f', head: 'crown', beard: 1, skin: '#5d3823', band: '#2f7fb0' }];
const UP = [[-62, -200, -70, -262], [62, -200, 74, -262]], REACH = [[-46, -140, -10, -110], [66, -170, 108, -186]], PRAY = [[-46, -136, 14, -160], [52, -136, 20, -160]];

/* the watchful, starry hills used on the nights around Bethlehem */
const night = (seed, a = '#0d1740', b = '#27407f', c = '#5c6fae') => [0, sky(a, b, c) + stars(90, seed, 560)];
const field = (c1 = '#2f5563', c2 = '#1b3646') => hill('M-150 720 Q200 600 560 680 T1550 620', c1, c2);
const town = (x, y, s) => at(x, y, s, house(0, 0, 90, 84, '#8c7fa6') + house(84, 8, 70, 120, '#7a6d97') + house(150, 0, 110, 76, '#978ab0') + house(-80, 10, 84, 62, '#7a6d97') + house(256, 12, 80, 104, '#867aa3'));
const bstar = (x, y, s) => at(x, y, s, halo(0, 0, 190, '#fff3b0', .95) + p('M-14 0 L-60 520 H60 L14 0z', grad('#fff3b0/.55', '#fff3b0/0')) + k('starpulse', p('M0 -120 Q7 -14 92 0 Q7 14 0 170 Q-7 14 -92 0 Q-7 -14 0 -120z', '#fffbe0') + p('M0 -46 Q3 -3 46 0 Q3 3 0 46 Q-3 3 -46 0 Q-3 -3 0 -46z', '#fff', 'transform="rotate(45)"')));

/* ============================== In the beginning ============================== */
const creation = [
  { v: [1, [1, 2]], alt: 'Dark, deep waters under a black sky, with a soft light moving over them', art: () => [
    [0, sky('#05060f', '#0e1233', '#1c2558') + many(4, i => `<g class="k-drift" style="animation-delay:-${i * 14}s;animation-duration:70s">${p(`M-300 ${150 + i * 110} q220 -120 460 -20 t520 -10 t560 20 q-240 90 -520 50 t-560 20 t-460 -40z`, '#2a2f6e', `opacity="${.5 - i * .08}"`)}</g>`)],
    [.5, k('sweep', el(700, 540, 640, 210, glow('#f2f8ff/.95', '#a9c8ff/.5/.3', '#7ea6ff/.16/.65', '#7ea6ff/0')) + p('M250 560 C420 430 560 640 740 520 S1010 430 1160 540 C1010 480 900 560 760 570 S440 520 250 560z', '#f4f9ff', 'opacity=".55"') + p('M330 610 C500 520 640 680 790 590 S1010 520 1110 590 C1000 560 900 620 780 630 S500 590 330 610z', '#cfe0ff', 'opacity=".45"') + p('M400 500 C520 400 640 540 780 460 S960 400 1040 450 C950 430 870 480 780 495 S540 470 400 500z', '#cfe0ff', 'opacity=".35"')) + motes(24, 77, 250, 330, 900, 330, '#dbe8ff')],
    [.8, waves(690, '#152456', '#4d6bc0', 13, 22) + glints(14, 5, 250, 720, 900, 60, '#a9c6ff', .6)],
    [1.2, waves(790, '#0e1a42', '#3551a0', 10, 26, 3)],
    [1.8, waves(900, '#080f2b', '#22397c', 8, 30, 5)]] },
  { v: [1, [3, 4, 5]], alt: 'Golden light bursting out of the darkness, dividing the day from the night', art: () => [
    [0, sky('#120b36', '#3b1f63', '#7a2f63')],
    [.2, rays(620, 480, 1300, 26, '#ffd36b', .8, 'spinslow') + el(620, 480, 900, 700, glow('#fff6c9', '#ffd061/.85/.3', '#ff8a4d/.35/.65', '#ff8a4d/0'))],
    [.6, k('starpulse', el(620, 480, 210, 210, glow('#ffffff', '#fffbe0/1/.5', '#ffe79a/0'))) + motes(34, 4, 250, 150, 900, 700, '#fff3b8')],
    [1, k('float', p('M1550 -100 H1000 C920 60 1080 150 1010 290 C930 440 1090 520 1020 680 C960 820 1080 920 1010 1100 H1550z', '#150c3d', 'opacity=".9"') + p('M1550 -100 H1130 C1060 80 1190 170 1130 310 C1060 450 1200 540 1140 700 C1090 830 1190 930 1130 1100 H1550z', '#0a0726')) + stars(26, 8, 980).replace(/cx="(\d+)"/g, (m, x) => `cx="${1160 + x % 330}"`).replace(/M(\d+) /g, (m, x) => `M${1180 + x % 280} `)],
    [1.5, waves(880, '#b5494d', '#ffd98a', 10, 24) + waves(945, '#7d2b52', '#ff9d6b', 8, 20, 3)]] },
  { v: [1, [6, 8]], alt: 'A bright sky opening between the clouds above and the sea below', art: () => [
    [0, sky('#3f8fd0', '#8fd0ee', '#fdf0cf') + halo(700, 560, 520, '#fffbe0', .9)],
    [.4, flock(560, 430, 1, '#ffffff', 0) + cloud(330, 470, .7, '#fff', '#dcecf5', 80) + cloud(1050, 420, .6, '#fff', '#dcecf5', 90)],
    [.8, cloud(300, 200, 1.7, '#ffffff', '#c3dcee', 70) + cloud(820, 150, 2, '#f7fcff', '#b8d6ec', 85) + cloud(1190, 260, 1.5, '#ffffff', '#c3dcee', 65)],
    [1.4, cloud(80, 60, 2.4, '#e4f2fb', '#a9cbe6', 90) + cloud(640, 20, 2.6, '#edf7fd', '#b2d1e9', 75) + cloud(1250, 50, 2.5, '#e4f2fb', '#a9cbe6', 95)],
    [.9, waves(710, '#3fa3c9', '#e9fbff', 12, 16) + glints(16, 9, 300, 730, 800, 60)],
    [1.3, waves(800, '#23809f', '#a8e4ef', 9, 24, 2)],
    [1.8, waves(900, '#125f82', '#6cc3d8', 7, 30, 4)]] },
  { v: [1, [9, 12]], alt: 'Green hills rising from the sea, with fruit trees and flowers growing', art: () => [
    [0, sky('#7fc9e8', '#cfeee6', '#fff4cf') + halo(1010, 200, 330, '#fff3b0', .9) + cloud(420, 190, 1, '#fff', '#dcecf2') + cloud(1000, 260, .8, '#fff', '#dcecf2', 75)],
    [.3, waves(560, '#58b2c9', '#dff6f5', 14, 10) + p('M-150 640 L120 440 L260 540 L460 370 L660 560 L760 500 L980 660z', '#7fae9b') + p('M460 370 L540 446 L488 440 L456 470 L416 436 L396 424z', '#f5f4e6')],
    [.7, hill('M-150 690 C160 540 460 560 720 650 S1240 560 1550 640', '#8fc46a', '#4e9b57') + specks(60, 3, 0, 640, 1400, 160, '#d3e88c') + tree(300, 690, .9, '#5aa85a', '#3f8a4e') + tree(1090, 660, .8, '#5aa85a', '#3f8a4e') + cypress(190, 700, .9) + cypress(1190, 650, .8)],
    [1.1, hill('M-150 830 C200 700 520 770 760 790 S1240 720 1550 800', '#6fb255', '#2f7d47') + k('growup', tree(700, 850, 1.75, '#4a9d4f', '#2f7a45', '#e5482f')) + grass(26, 12, 100, 800, 1200, 90, '#3c8a48') + tap(tree(1080, 830, 1.15, '#7ab648', '#4f9142', '#f3a93b')) + tap(tree(330, 850, 1.1, '#5aae5a', '#3a8a50', '#f6d24a'))],
    [1.8, hill('M-150 950 C200 890 500 930 800 920 S1300 900 1550 940', '#3f9150', '#1d5f3a') + flowers(24, 6, 200, 930, 1000, 60, ['#ff7f6b', '#fff2dc', '#f7b733', '#c78be0', '#ff9fc0']) + grass(22, 30, 60, 960, 1280, 60, '#2a7343')]] },
  { v: [1, [16, 18]], alt: 'The sun shining on one side of the sky, and the moon and stars on the other', art: () => [
    [0, sky('#0f1a4a', '#25377f', '#5b6db8') + stars(110, 21, 760)],
    [.2, p('M-150 -100 H640 C760 120 560 260 700 460 C800 620 640 760 740 1100 H-150z', grad('#4db2e6', '#a9e0ee', '#ffeec0'))],
    [.6, sun(420, 330, 120) + moon(990, 300, 100)],
    [.9, cloud(330, 600, 1, '#fff', '#d8ebf2', 80) + cloud(1020, 560, .9, '#6f82c4', '#5567ab', 90) + k('shoot', line('M1180 130 l90 -40', '#fff6d8', 5))],
    [1.3, hill('M-150 800 C200 660 500 720 760 770 S1260 700 1550 760', '#4f9d63', '#1f5a52') + tree(330, 800, 1, '#63b060', '#3f8a50') + cypress(1010, 780, 1, '#1d3f55') + cypress(1080, 780, .8, '#1d3f55') + cypress(230, 800, .8)],
    [1.8, hill('M-150 920 C240 840 560 900 800 890 S1260 850 1550 900', '#2f7d4d', '#123f3d') + grass(26, 8, 60, 900, 1280, 70, '#1f5f41') + p('M690 762 C860 800 1240 690 1550 755 V1150 H790 C700 1000 760 900 690 762z', '#101c4a', 'opacity=".55"')]] },
  { v: [1, [21, 22]], alt: 'A great whale and bright fish swimming under the sea, with birds flying above', art: () => [
    [0, sky('#8fd8ee', '#d8f3ee', '#fff') + cloud(420, 110, .8, '#fff', '#d5eaf2', 80)],
    [.3, waves(270, '#3fb0c6', '#f2ffff', 10, 14) + `<rect x="-150" y="330" width="1700" height="800" fill="${grad('#3fb0c6', '#1f7fa8', '#0d4a78', '#082c55')}"/>` + many(6, i => k('beam', p(`M${180 + i * 200} 290 L${40 + i * 215} 1000 H${190 + i * 215} L${250 + i * 200} 290z`, grad('#e9ffff/.3', '#e9ffff/0')), i * 1.3))],
    [.7, tap(k('swimslow', at(700, 560, 1.35, whale())))],
    [1, tap(k('swim', at(420, 800, .95, fish('#ff8b4a', '#e2552d')), 1)) + tap(k('swim', at(980, 800, 1.1, fish('#f7c63f', '#dd8f22', '#4b4f9c')), 3)) + tap(k('swim', at(330, 420, .6, fish('#ef6f8e', '#b93f69')), 2)) + tap(k('swim', at(700, 850, .7, fish('#7de0c0', '#2f9f92'), 1), 5)) + tap(at(1090, 440, .9, jelly('#f3a6d8')))],
    [1, at(660, 130, .95, tap(k('glide', bird('#ffffff', '#c9d9e4')))) + at(930, 90, .7, tap(k('glide', bird('#f0604d', '#b93a3a'), 2))) + at(420, 170, .6, tap(k('glide', bird('#ffd15c', '#dd9a2d'), 4)))],
    [1.6, p('M-150 940 Q200 880 560 940 T1550 920 V1150 H-150z', '#d9b36c') + many(14, i => at(230 + i * 72, 960 - (i * 37) % 26, .9 + (i % 3) * .3, k('sway', i % 2 ? line('M0 0 Q-24 -50 0 -90 T0 -170', '#1f8f6a', 13) + line('M12 0 Q36 -40 16 -80 T22 -130', '#34ab7c', 9) : line('M0 0 V-50 M0 -24 L-26 -62 M0 -30 L26 -70 M-14 -44 L-30 -44 M14 -50 L30 -48', ['#ef6f5c', '#f08fb8', '#f3a24a'][i % 3], 13), i * .6))) + many(16, i => `<circle class="k-bubble" style="animation-delay:-${(i * .7) % 6}s" cx="${260 + (i * 173) % 900}" cy="920" r="${5 + i % 4 * 3}" fill="#fff" fill-opacity=".18" stroke="#eaffff" stroke-width="2.5"/>`)]] },
  { v: [1, [25]], alt: 'Elephants, giraffes, lions, deer and small creatures together on a warm grassy plain', art: () => [
    [0, sky('#ffb866', '#ffd98f', '#fff3cf') + sun(700, 330, 95) + cloud(330, 180, .8, '#fff2dc', '#ffd9a8', 90) + cloud(1080, 230, .7, '#fff2dc', '#ffd9a8', 80)],
    [.3, p('M-150 620 Q120 500 360 570 T900 540 T1550 580 V800 H-150z', '#d99a63') + flock(840, 180, .8, '#8a4a2c')],
    [.6, hill('M-150 680 C200 610 540 640 800 650 S1260 610 1550 650', '#e2bd5a', '#a8a144') + tree(1130, 690, .8, '#8fa044', '#6d8438') + tap(at(330, 730, .95, giraffe())) + tap(at(480, 720, .72, giraffe(), true))],
    [1, hill('M-150 780 C200 720 540 770 800 760 S1260 730 1550 770', '#b9b04a', '#6d8f3d') + specks(50, 8, 0, 780, 1400, 130, '#e8d873') + tap(at(900, 820, 1.15, elephant())) + tap(at(600, 810, .95, zebra()))],
    [1.4, hill('M-150 890 C240 840 560 890 800 880 S1260 850 1550 890', '#85a043', '#43752f') + tap(at(420, 930, 1.15, lion())) + tap(at(760, 950, .85, deer(), true)) + tap(at(1000, 950, 1, sheep(), true))],
    [1.9, grass(34, 14, 40, 970, 1320, 60, '#3a6d2e') + tap(at(620, 985, 1, rabbit())) + tap(at(890, 995, .8, tortoise(), true)) + flowers(12, 17, 240, 985, 920, 30, ['#fff2dc', '#ff7f6b', '#f7b733'])]] },
  { v: [1, [27, 31]], alt: 'A man and a woman standing hand in hand among tall flowers, looking out at a glowing world', art: () => [
    [0, sky('#f58a5a', '#ffbf74', '#ffeeb5') + sun(700, 420, 130)],
    [.2, cloud(320, 230, 1, '#ffe6c4', '#ffc594', 90) + cloud(1090, 190, 1.1, '#ffe6c4', '#ffc594', 80) + flock(440, 340, .8, '#a14d32') + p('M-150 640 L140 470 L330 590 L520 500 L700 610 L900 480 L1090 600 L1290 470 L1550 620 V900 H-150z', '#d9826a')],
    [.5, `<rect x="-150" y="640" width="1700" height="200" fill="${grad('#ffd98a', '#e98f63')}"/>` + glints(22, 3, 450, 655, 500, 110, '#fffbe0', .85) + hill('M-150 740 C60 660 260 700 420 790 L420 1100', '#7f8f45', '#4b6d3a') + p('M1550 720 C1320 650 1120 700 980 800 V1100 H1550z', grad('#7f8f45', '#4b6d3a')) + tree(240, 780, 1.4, '#6d8f43', '#4a7038', '#e5482f') + tree(1180, 770, 1.5, '#6d8f43', '#4a7038', '#f3a93b')],
    [1, hill('M-150 860 C240 790 480 830 700 830 S1240 790 1550 850', '#5f8a42', '#2d5f38') +
      k('breathe', p('M572 900 C566 780 560 720 584 690 C604 676 640 676 658 692 C680 720 676 780 672 900z', '#7a452b') + `<rect x="610" y="650" width="24" height="40" fill="#7a452b"/>` + el(622, 628, 32, 37, '#7a452b') + p('M588 634 C580 578 664 576 656 634 C654 654 648 662 640 666 L604 666 C594 660 590 650 588 634z', '#25150f') + line('M660 706 C692 760 694 800 704 824', '#7a452b', 24) + line('M584 706 C558 760 556 800 560 840', '#7a452b', 24)) +
      k('breathe', p('M746 900 C744 800 732 740 750 716 C770 700 800 700 818 716 C838 740 830 800 834 900z', '#9a5c3a') + el(784, 654, 29, 34, '#9a5c3a') + p('M750 660 C742 600 826 598 820 660 C822 720 838 760 832 830 C800 846 770 846 740 830 C734 760 750 720 750 660z', '#3a1f14') + line('M752 728 C724 770 714 800 704 824', '#9a5c3a', 21) + line('M820 728 C846 780 846 820 842 850', '#9a5c3a', 21), 1.4)],
    [1.3, grass(70, 9, 380, 880, 640, 70, '#3f7a3c') + flowers(44, 2, 400, 880, 600, 70, ['#ff7f6b', '#fff2dc', '#f7b733', '#c78be0', '#ff9fc0']) + tap(at(1010, 960, 1, sheep(), true)) + tap(at(390, 960, .95, lion()))],
    [1.9, hill('M-150 980 C240 930 560 975 800 965 S1260 940 1550 975', '#35703a', '#1d4a2f') + flowers(26, 31, 200, 980, 1000, 40, ['#fff2dc', '#ff9fc0', '#f7b733']) + motes(20, 9, 300, 400, 800, 560)]] },
  { v: [2, [2, 3]], alt: 'A quiet evening by a lake, with a lion and a lamb resting under the stars', art: () => [
    [0, sky('#23285f', '#6a4c8f', '#e58c7c', '#ffd6a0') + stars(60, 13, 380) + moon(980, 210, 70)],
    [.3, p('M-150 560 L100 400 L300 520 L480 420 L720 560 L930 450 L1200 550 L1550 430 V700 H-150z', '#7d5b8e')],
    [.5, `<rect x="-150" y="590" width="1700" height="260" fill="${grad('#ffc79a', '#b0688a', '#4d3f78')}"/>` + p('M-150 590 H1550 L1200 640 L930 720 L720 625 L480 730 L300 650 L100 750 L-150 640z', '#7d5b8e', 'opacity=".35"') + glints(26, 6, 260, 610, 880, 190, '#fff0cf', .6)],
    [1, p('M-150 800 C160 720 360 760 560 830 S1100 860 1550 760 V1150 H-150z', grad('#3d5a5c', '#1f3548')) + tree(290, 850, 1.9, '#3f6d63', '#2c5254') + cypress(1120, 820, 1.2, '#24424f') + cypress(1200, 820, .95, '#24424f')],
    [1.5, p('M-150 900 C240 850 560 900 800 890 S1260 870 1550 900 V1150 H-150z', grad('#33584f', '#142a38')) +
      tap(at(720, 940, 1.35, shadow(0, 0, 150) + k('breathe', p('M-130 0 C-150 -60 -90 -92 -20 -88 C50 -92 100 -70 116 -20 L120 0z', '#d9a04e') + line('M-120 -8 C-170 -10 -190 10 -150 14', '#d9a04e', 10) + el(-156, 14, 18, 11, '#8d441f') + el(70, -6, 52, 13, '#e6b264')) + `<g transform="translate(92 -62)">${many(14, i => { const a = i * Math.PI / 7; return `<circle cx="${(Math.cos(a) * 46).toFixed()}" cy="${(Math.sin(a) * 46).toFixed()}" r="19" fill="${i % 2 ? '#a9582a' : '#8d441f'}"/>`; })}<circle r="50" fill="#a9582a"/>${el(0, 4, 37, 38, '#f0bf6c')}${el(2, 20, 20, 15, '#fbe6bd')}${p('M-10 8 h24 q-4 13 -12 13 q-8 0 -12 -13z', '#5a2c1a')}${line('M-24 -4 q8 7 16 0 M12 -4 q8 7 16 0', '#3a1f14', 3.6)}</g>`)) +
      tap(at(930, 955, 1.05, shadow(0, 0, 76) + k('breathe', `<g fill="#dccfba"><circle cx="-46" cy="-18" r="20"/><circle cx="40" cy="-18" r="20"/></g><g fill="#fffaf0"><circle cx="-44" cy="-34" r="24"/><circle cx="-14" cy="-52" r="27"/><circle cx="22" cy="-46" r="25"/><circle cx="44" cy="-30" r="20"/>${el(0, -26, 56, 26, '#fffaf0')}</g>`, 1) + p('M-46 -58 C-60 -76 -88 -66 -92 -46 C-96 -30 -90 -20 -78 -22 C-62 -24 -46 -36 -46 -58z', '#53433c') + `<circle cx="-54" cy="-68" r="12" fill="#fffaf0"/>` + line('M-80 -46 q6 6 12 0', '#1d1310', 3))) +
      tap(at(520, 965, .9, rabbit()))],
    [1.9, grass(26, 40, 60, 985, 1280, 40, '#1a3a38') + motes(26, 12, 260, 560, 880, 400, '#ffe58a')]] },
];

/* ============================== Noah and the ark ============================== */
const seaStorm = (y, a = '#2b5877', b = '#173c58') => waves(y, a, '#a9cbdc', 6, 34) ;
const noah = [
  { v: [6, [14, 22]], alt: 'Noah and his sons building a great wooden ark on dry land', art: () => [
    [0, sky('#86c5e0', '#d5ebdf', '#ffedc4') + halo(330, 200, 300, '#fff3b0', .9) + cloud(480, 170, .9, '#fff', '#dbe9ee') + cloud(1050, 130, 1.1, '#fff', '#dbe9ee', 80)],
    [.3, p('M-150 620 L150 430 L360 560 L600 420 L860 590 L1100 440 L1550 610 V800 H-150z', '#a7b99a')],
    [.7, hill('M-150 720 C200 660 560 690 800 690 S1260 660 1550 700', '#d9b978', '#b98d54') + cypress(230, 720, 1.1) + cypress(1210, 700, 1) + cypress(1270, 710, .8)],
    [1, at(720, 830, 1.02, ark({ door: 'open' })) + line('M390 830 V360 M560 830 V300 M390 480 H560 M390 640 H560 M390 640 L560 480', '#c99a5d', 11) + line('M1080 830 V430 M1000 830 L1060 440 M1006 740 H1080 M1018 650 H1080 M1030 560 H1080', '#c99a5d', 11) + at(475, 480, .72, person({ x: 0, y: 0, ...SONS[1], arms: [[-46, -140, 10, -160], [60, -200, 74, -240]], hold: `<g class="k-hammer">${line('M74 -240 l30 -34', '#7a4c2c', 9)}${line('M92 -290 l30 26', '#5b6470', 20)}</g>` }))],
    [1.4, hill('M-150 850 C200 815 560 835 800 830 S1260 815 1550 845', '#cda566', '#9b7442') + specks(60, 6, 0, 860, 1400, 120, '#f0d79a') + tap(person({ x: 330, y: 935, s: 1.15, ...NOAH, arms: [[-54, -140, -20, -100], [70, -190, 120, -200]], hold: staff(120, -250, 0) })) +
      person({ x: 960, y: 930, s: 1.02, flip: 1, ...SONS[0], arms: [[-46, -130, 40, -120], [60, -150, 86, -116]], hold: `<g class="k-saw">${p('M50 -126 L170 -104 L172 -88 L60 -100z', '#b9c2cb')}${line('M44 -116 l16 -8', '#7a4c2c', 15)}</g>` }) + `<rect x="690" y="834" width="230" height="26" rx="6" fill="#c48a52"/><rect x="690" y="834" width="26" height="26" rx="6" fill="#e6bd86"/>` + line('M730 936 L770 862 L810 936 M830 936 L870 862 L900 936', '#7a4c2c', 12)],
    [1.9, many(5, i => `<g transform="translate(${500 + i * 14} ${978 - i * 22})"><rect width="210" height="22" rx="5" fill="${i % 2 ? '#b87a46' : '#d19a62'}"/><circle cx="11" cy="11" r="9" fill="#ecc994"/></g>`) + tap(at(1080, 985, .8, sheep(), true)) + grass(16, 4, 60, 985, 1280, 40, '#8d8a45')]] },
  { v: [7, [8, 9]], alt: 'Animals walking two by two up to the door of the ark', art: () => [
    [0, sky('#5f7f9e', '#b9c3bd', '#f7d9a4') + cloud(300, 130, 1.5, '#8d9fb0', '#73879a', 80) + cloud(820, 90, 1.8, '#9babb9', '#7e91a3', 95) + cloud(1230, 180, 1.3, '#8d9fb0', '#73879a', 70)],
    [.4, hill('M-150 650 C200 560 560 600 800 610 S1260 570 1550 620', '#b9ab72', '#93904f') + flock(330, 300, .9, '#3d4a5a')],
    [.8, at(980, 720, .98, ark({ door: 'open' })) + p('M960 720 L1090 720 L900 850 L700 850z', '#8f5c34') + line('M930 740 H1066 M880 770 H1026 M820 800 H980 M760 830 H940', '#6b4126', 6)],
    [1, hill('M-150 790 C200 740 560 800 700 830 S1260 780 1550 800', '#c4ac65', '#8c8443') + specks(50, 6, 0, 810, 1400, 140, '#ead593') + tap(k('march', at(330, 810, .78, giraffe(1)))) + tap(k('march', at(460, 815, .7, giraffe(1)), .4)) + tap(person({ x: 1125, y: 815, s: .95, flip: 1, ...NOAH, arms: [[-54, -140, -60, -90], [70, -180, 112, -200]], hold: staff(112, -250, 0) }))],
    [1.4, hill('M-150 890 C200 850 560 890 800 890 S1260 870 1550 900', '#a89a4d', '#6f7a38') + tap(k('march', at(660, 900, .95, elephant(1)), .2)) + tap(k('march', at(400, 905, .72, elephant(1)), .7)) + tap(k('march', at(890, 912, .72, zebra(1)), .5))],
    [1.9, hill('M-150 975 C240 950 560 975 800 970 S1260 960 1550 985', '#7f8a3c', '#4b6630') + tap(k('march', at(330, 990, .85, lion(1)), .1)) + tap(k('march', at(540, 992, .8, lion(1)), .6)) + tap(k('hop', at(700, 990, .85, rabbit()))) + tap(k('hop', at(790, 994, .75, rabbit()), .5)) + tap(k('march', at(930, 990, .8, sheep(1)), .3)) + tap(k('march', at(1060, 990, .72, sheep(1)), .8)) + tap(at(1170, 995, .7, tortoise()))],
    [1.2, at(560, 330, .7, tap(k('glide', bird('#fff', '#cfd8df')))) + at(700, 400, .62, tap(k('glide', bird('#fff', '#cfd8df'), 1.5)))]] },
  { v: [7, [12, 16]], alt: 'Heavy rain falling on the ark, its door shut fast and its windows glowing', art: () => [
    [0, sky('#1c2738', '#3a4d63', '#6c8092')],
    [.3, `<path class="k-flash" d="M-150 -100 H1550 V1100 H-150z" fill="#dce8ff"/><g class="k-flash">${line('M1090 120 L1040 250 L1100 262 L1036 420', '#fff6c8', 11)}</g>` + cloud(250, 110, 2, '#46566a', '#364558', 70) + cloud(760, 70, 2.5, '#4f6076', '#3b4b5f', 90) + cloud(1230, 130, 2, '#46566a', '#364558', 60)],
    [.5, hill('M-150 660 C200 590 560 630 800 620 S1260 590 1550 640', '#50645f', '#394c4e') + rain(60, 5, '#b8cede', .35)],
    [1, halo(700, 560, 560, '#ffbe5c', .4) + at(700, 830, 1.12, ark({ door: 'shut' })) + cypress(250, 820, 1.1, '#223d3e') + cypress(1190, 820, 1.2, '#223d3e')],
    [1.4, hill('M-150 830 C200 800 560 825 800 820 S1260 800 1550 830', '#4a6156', '#2c4142') + waves(880, '#3d647b', '#9fc3d3', 8, 14) + many(12, i => `<ellipse class="k-ripple" style="animation-delay:-${(i * .37) % 2}s" cx="${250 + (i * 211) % 900}" cy="${905 + (i * 47) % 70}" rx="44" ry="10" fill="none" stroke="#cfe6f0" stroke-width="3"/>`)],
    [1.9, waves(960, '#24465c', '#7fa9bd', 7, 16, 3) + rain(80, 11, '#dbeaf5', .6)]] },
  { v: [7, [17, 18]], alt: 'The ark riding high on huge waves in the storm', art: () => [
    [0, sky('#1a2740', '#38587a', '#86a3ac') + el(1000, 230, 380, 260, glow('#e8f1e0/.55', '#e8f1e0/0'))],
    [.3, cloud(240, 130, 2.2, '#43566f', '#33445b', 60) + cloud(780, 60, 2.6, '#4d617a', '#394c64', 80) + cloud(1240, 170, 1.8, '#5b7088', '#445970', 70) + rain(40, 3, '#c3d8e6', .35)],
    [.6, waves(600, '#3f7291', '#b5d4e0', 11, 40)],
    [.9, tap(k('sail', at(700, 760, .98, ark({ door: 'shut' }))))],
    [1.2, waves(730, '#2c5d7e', '#cbe4ec', 8, 46, 2) + glints(18, 4, 250, 760, 900, 80, '#eaf7fb', .55)],
    [1.6, waves(840, '#1e4968', '#8fbccd', 7, 52, 4)],
    [2, waves(940, '#123550', '#5f93aa', 6, 56, 1) + rain(50, 19, '#dbeaf5', .5) + many(14, i => `<circle class="k-splash" style="animation-delay:-${(i * .31) % 2.4}s" cx="${230 + (i * 197) % 960}" cy="${830 + (i * 31) % 70}" r="${5 + i % 3 * 3}" fill="#e6f5fa"/>`)]] },
  { v: [8, [10, 11]], alt: 'A dove flying to Noah at the ark window with an olive leaf in its beak', art: () => [
    [0, sky('#5a5f9c', '#d98a8c', '#ffc98a', '#ffe9b8') + halo(330, 560, 420, '#fff0b0', .95) + `<circle cx="330" cy="560" r="86" fill="#fff6d2"/>`],
    [.3, cloud(420, 230, 1.1, '#f6c0ae', '#e39d9b', 90) + cloud(800, 130, .9, '#f6c0ae', '#e39d9b', 80) + p('M-150 690 L140 560 L260 640 L420 590 L600 690z', '#8a6b93')],
    [.6, waves(680, '#c98a8e', '#ffe9c4', 12, 14) + glints(26, 5, 180, 690, 460, 130, '#fff6d8', .85)],
    [1, `<g class="k-sailslow">` + p('M760 1120 V250 L1000 60 H1600 V1120z', grad('#b87542', '#6b3a20')) + many(14, i => line(`M760 ${290 + i * 62} H1600`, '#5f351d', 6)) + many(20, i => line(`M${810 + (i * 131) % 640} ${294 + (i * 62) % 800} v54`, '#5f351d', 5)) + p('M690 300 L1000 30 H1600 V110 H1010 L730 350z', '#6b3a20') +
      `<rect x="850" y="380" width="320" height="380" rx="14" fill="#4a2817"/><rect x="876" y="406" width="268" height="340" rx="6" fill="${grad('#ffd98a', '#d98a42')}"/><clipPath id="pbwin"><path d="M600 200 H1144 V746 H600z"/></clipPath><g clip-path="url(#pbwin)">` + person({ x: 1010, y: 905, s: 1.45, flip: 1, ...NOAH, look: 10, arms: [[-50, -120, -40, -80], [70, -160, 120, -206]] }) + `</g><rect x="830" y="744" width="360" height="30" rx="8" fill="#d19a62"/></g>`],
    [1.3, tap(k('hover', at(590, 520, 1.7, bird('#ffffff', '#dfe6ee', '#e8963a', 1))))],
    [1.8, waves(900, '#8a5f86', '#ffc9a8', 9, 22, 2) + waves(970, '#57447a', '#c98aa0', 8, 20, 4)]] },
  { v: [8, [18, 19]], alt: 'Noah, his family and all the animals coming out of the ark into a fresh green world', art: () => [
    [0, sky('#5fb6e4', '#bfe8ee', '#fff5d2') + sun(330, 210, 74) + cloud(700, 150, 1, '#fff', '#d9ebf3') + cloud(1130, 230, .9, '#fff', '#d9ebf3', 75)],
    [.3, p('M-150 640 L60 470 L220 570 L450 360 L640 540 L820 430 L1000 560 L1230 390 L1550 600 V800 H-150z', '#86a9b8') + p('M450 360 L520 426 L476 420 L444 452 L412 398z M1230 390 L1300 436 L1246 432 L1206 460 L1180 428z', '#fff')],
    [.7, hill('M-150 680 C200 560 500 560 760 600 S1260 600 1550 660', '#9ccb6a', '#5fa257') + at(860, 700, .82, ark({ door: 'open' })) + p('M850 700 L950 700 L850 790 L690 790z', '#8f5c34') + tree(290, 680, .8, '#6db55a', '#478f4d')],
    [1, hill('M-150 780 C200 720 560 770 800 780 S1260 730 1550 780', '#7fbb58', '#3f8c49') + specks(50, 9, 0, 790, 1400, 120, '#cbe685') + tap(at(1080, 830, .72, elephant(1))) + tap(at(330, 830, .72, giraffe(), true)) + tap(person({ x: 660, y: 850, s: .95, ...NOAH, arms: UP })) + tap(person({ x: 790, y: 850, s: .9, flip: 1, ...WIFE, arms: PRAY })) + person({ x: 900, y: 836, s: .84, flip: 1, ...SONS[0], arms: REACH, delay: 1 }) + person({ x: 545, y: 836, s: .84, ...SONS[2], arms: REACH, delay: 2 })],
    [1.5, hill('M-150 890 C200 850 560 885 800 885 S1260 860 1550 895', '#5fa84e', '#2f7a42') + tap(k('hop', at(1010, 945, .9, deer(), 0), .3)) + tap(at(440, 945, .95, lion(), true)) + tap(at(700, 955, .85, sheep())) + tap(k('hop', at(840, 965, .8, rabbit()), .8))],
    [1.3, at(500, 300, .9, tap(k('glide', bird('#fff', '#cfdde6')))) + at(1000, 330, .65, tap(k('glide', bird('#f0604d', '#b93a3a'), 2))) + at(690, 390, .55, tap(k('glide', bird('#ffd15c', '#dd9a2d'), 4)))],
    [2, flowers(30, 5, 180, 990, 1040, 30, ['#fff2dc', '#ff7f6b', '#f7b733', '#c78be0']) + grass(26, 22, 60, 990, 1280, 40, '#2a7343')]] },
  { v: [9, [13, 15]], alt: 'A rainbow shining in the clouds over Noah and his family', art: () => [
    [0, sky('#5a86b8', '#a9d2de', '#ffeec4') + halo(700, 620, 620, '#fff6cf', .8)],
    [.2, `<g class="k-bow">${['#e8503f', '#f58f3c', '#f9d34e', '#62b565', '#3f8fd0', '#5a5fc0', '#9a5fb8'].map((c, i) => `<path d="M${130 + i * 27} 800 A${570 - i * 27} ${570 - i * 27} 0 0 1 ${1270 - i * 27} 800" fill="none" stroke="${c}" stroke-width="28" opacity=".82" pathLength="100" class="k-drawbow" style="animation-delay:${i * .12}s"/>`).join('')}</g>`],
    [.5, cloud(230, 250, 1.5, '#fff', '#cfdfe9', 90) + cloud(1200, 220, 1.6, '#f3f8fb', '#c3d5e2', 80) + cloud(720, 90, 1.1, '#fff', '#cfdfe9', 100)],
    [.7, p('M-150 740 L120 600 L320 690 L560 610 L800 700 L1040 600 L1290 690 L1550 620 V900 H-150z', '#7fa9a0') + hill('M-150 790 C200 710 560 750 800 750 S1260 710 1550 770', '#8fc46a', '#4e9b57') + at(1110, 780, .4, ark({ door: 'open' }))],
    [1.1, hill('M-150 880 C200 830 560 850 800 850 S1260 830 1550 880', '#6fb255', '#2f7d47') + specks(40, 9, 0, 880, 1400, 90, '#cbe685') + tap(person({ x: 640, y: 935, s: 1.12, ...NOAH, arms: UP, look: 3 })) + tap(person({ x: 800, y: 935, s: 1.04, ...WIFE, flip: 1, arms: PRAY, delay: 1 })) + person({ x: 490, y: 925, s: .98, ...SONS[0], arms: REACH, delay: 2 }) + person({ x: 935, y: 925, s: .98, flip: 1, ...SONS[1], arms: UP, delay: .6 }) + person({ x: 365, y: 915, s: .94, ...SONS[2], arms: PRAY, delay: 1.5 })],
    [1.4, at(560, 440, .8, tap(k('glide', bird('#fff', '#d5e0e8')))) + at(860, 480, .65, tap(k('glide', bird('#fff', '#d5e0e8'), 2.5)))],
    [1.9, tap(at(1080, 975, .85, sheep(), true)) + tap(at(290, 985, .9, rabbit())) + flowers(30, 25, 180, 990, 1040, 30, ['#fff2dc', '#ff7f6b', '#f7b733', '#ff9fc0'])]] },
];

/* ============================== The birth of Jesus ============================== */
const nativity = [
  { b: 'Luke', v: [1, [30, 31]], alt: 'The angel Gabriel, bright with light, speaking to Mary in her home in Nazareth', art: () => [
    [0, `<rect x="-150" y="-100" width="1700" height="1200" fill="${grad('#c98f63', '#e8bd8a', '#d9a271')}"/>` + specks(90, 4, -50, 0, 1500, 800, '#f7dcb2', .4) + p('M900 620 V330 a130 130 0 0 1 260 0 V620z', '#7a4a34') + p('M918 612 V332 a112 112 0 0 1 224 0 V612z', grad('#1c2b62', '#4b5ca0', '#d98f8a')) + stars(20, 5, 260).replace(/cx="(\d+)"/g, (m, x) => `cx="${935 + x % 190}"`).replace(/cy="(\d+)"/g, (m, y) => `cy="${290 + y % 190}"`).replace(/<g class="k-twinkle".*?<\/g>/g, '') + p('M918 612 V560 l40 -30 30 20 50 -34 40 30 64 -20 V612z', '#4a3a5f') + `<rect x="884" y="610" width="292" height="26" rx="6" fill="#8d5a3e"/>`],
    [.4, line('M200 180 H640', '#7a4a34', 14) + many(3, i => at(260 + i * 130, 186, 1, line('M0 0 v26', '#7a4a34', 5) + p('M-26 26 h52 q10 60 -26 66 q-36 -6 -26 -66z', ['#a8442f', '#3f7f86', '#d9a441'][i])))],
    [.6, p('M-150 780 H1550 V1150 H-150z', grad('#a56a45', '#6e4029')) + many(7, i => line(`M${-100 + i * 260} 1100 L${220 + i * 160} 780`, '#5d3522', 4, 'opacity=".5"')) + el(720, 900, 480, 74, '#a8442f') + el(720, 900, 430, 58, '#d9a441') + el(720, 900, 404, 50, '#7f2f2a')],
    [1, rays(500, 480, 640, 18, '#fff3b8', .5, 'spinslow') + tap(angel({ x: 500, y: 850, s: 1.45, arms: [[-60, -150, -20, -110], [70, -190, 112, -232]], look: 9 }))],
    [1.3, tap(person({ x: 910, y: 930, s: 1.4, flip: 1, kneel: 1, ...MARY, arms: PRAY, look: 9 })) + motes(26, 8, 300, 200, 760, 650, '#fff3b8')],
    [1.9, at(1110, 1010, 1.5, p('M-34 0 C-56 -40 -44 -80 -20 -96 V-116 H20 V-96 C44 -80 56 -40 34 0z', '#3f7f86') + p('M8 -96 H20 C44 -80 56 -40 34 0 H14 C34 -40 24 -76 8 -96z', '#000', 'opacity=".18"') + line('M-40 -58 Q0 -46 40 -58', '#f0d08a', 6) + k('sway', line('M0 -112 C-6 -170 -20 -200 -34 -232 M2 -112 C6 -170 18 -210 30 -262 M0 -112 V-216', '#4d8a4a', 6) + [[-34, -236, -24], [32, -268, 18], [0, -222, 0]].map(([a, b, r]) => `<g transform="translate(${a} ${b}) rotate(${r})">${p('M0 14 C-34 -6 -30 -40 -22 -50 C-10 -40 -6 -30 0 -52 C6 -30 10 -40 22 -50 C30 -40 34 -6 0 14z', '#fffaf0')}${line('M0 8 V-24', '#f0bd42', 4)}</g>`).join('')))]] },
  { b: 'Luke', v: [2, [4, 5]], alt: 'Joseph leading a donkey that carries Mary along the road to Bethlehem', art: () => [
    [0, sky('#33396f', '#a8628a', '#f39b72', '#ffd99a') + stars(40, 9, 300) + halo(1080, 560, 380, '#ffe8a8', .8)],
    [.3, p('M-150 640 L60 540 L280 610 L520 520 L800 620 L1100 540 L1550 620 V800 H-150z', '#9a5f82') + town(960, 640, .8)],
    [.6, hill('M-150 700 C160 620 480 650 720 690 S1260 640 1550 670', '#c97d62', '#94526a') + cypress(300, 690, 1) + cypress(360, 700, .8) + cypress(1210, 670, 1) + palm(840, 690, .75) + p('M1010 650 C960 700 1140 720 1000 790 L700 860 L1180 860 C1240 760 1060 720 1050 650z', '#f3c98f', 'opacity=".75"')],
    [1, hill('M-150 830 C200 790 560 820 800 815 S1260 790 1550 820', '#d99a68', '#9c5a50') + p('M-150 880 C300 840 900 850 1550 860 V940 C900 930 300 950 -150 970z', '#f0c78c') + specks(50, 9, 0, 860, 1400, 100, '#fff0c8') +
      tap(k('trot', at(620, 925, 1.35, donkey(1, p('M-52 -168 C-20 -150 20 -152 50 -166 L56 -104 Q0 -90 -56 -104z', '#a8442f') + line('M-54 -114 Q0 -100 54 -114', '#f0bd42', 6))) + at(610, 742, 1.12, `<g>${p('M-40 -110 C-60 -80 -58 -20 -46 30 Q10 60 74 40 C84 10 60 -30 44 -50 C46 -80 42 -100 34 -112 Q0 -124 -40 -110z', '#3a68a8')}${p('M-42 -108 C-66 -60 -62 0 -50 32 L-6 40 C-20 -20 -4 -80 22 -116z', '#5d8fd0')}</g>` + `<g transform="translate(0 94)">${person({ x: 0, y: 0, ...MARY, robe: '#3a68a8', over: '', arms: [[-46, -136, 24, -112], [50, -140, 30, -108]], move: 'none' }).replace(/<ellipse[^>]*#1a1020[^>]*>/, '').replace(/M-34 -206 C-52 -188 -56 -110 -68 -6 Q0 12 68 -6 C56 -110 52 -188 34 -206 Q0 -220 -34 -206z/, 'M-34 -206 C-46 -190 -50 -150 -52 -110 Q0 -96 52 -110 C50 -150 46 -190 34 -206 Q0 -220 -34 -206z').replace(/M10 -213 C24 -140 18 -60 28 5[^"]*/, 'M10 -213 C22 -170 22 -130 24 -102 L52 -110 C50 -150 46 -190 34 -206z').replace(/M-18 -112 Q-26[^"]*/, 'M0 0').replace(/M-51 -128 Q0 -114 51 -128 l2 12 Q0 -100 -53 -116z/, 'M0 0')}</g>`))) +
      line('M806 660 Q900 740 940 742', '#7a4c2c', 6) + tap(person({ x: 970, y: 935, s: 1.35, ...JOSEPH, move: 'trot', arms: [[-56, -150, -24, -140], [66, -160, 86, -150]], hold: staff(86, -262, 0) }))],
    [1.8, hill('M-150 975 C240 950 560 975 800 970 S1260 960 1550 985', '#8d4f50', '#5a2f45') + grass(24, 14, 60, 985, 1280, 40, '#6d5a45')]] },
  { b: 'Luke', v: [2, [7]], alt: 'Mary and Joseph beside the baby Jesus in the manger, with a donkey and an ox close by', art: () => [
    night(31),
    [.3, field('#33507d', '#1f3560') + town(180, 660, .7)],
    [.7, at(700, 860, 1.12, stable(0, 0, 1)) + bstar(700, 70, .55)],
    [1, p('M-150 840 C300 810 1100 810 1550 840 V1150 H-150z', grad('#9c6b3a', '#5a3824')) + many(50, i => line(`M${240 + (i * 97) % 930} ${860 + (i * 41) % 120} l${(i % 5 - 2) * 9} -${8 + i % 4 * 4}`, i % 2 ? '#e8bf62' : '#c9973f', 5)) + tap(at(455, 880, 1.12, donkey())) + tap(at(960, 880, 1.08, ox(), true))],
    [1.3, halo(700, 800, 300, '#fff0b0', .8) + tap(person({ x: 505, y: 945, s: 1.4, kneel: 1, ...MARY, arms: PRAY, look: 10 })) + tap(person({ x: 905, y: 945, s: 1.42, flip: 1, kneel: 1, ...JOSEPH, look: 10, arms: [[-46, -136, -10, -110], [60, -150, 84, -120]], delay: 1 }))],
    [1.5, tap(manger(700, 965, 1.12)) + motes(18, 5, 480, 420, 440, 420, '#ffe9a0')],
    [1.9, tap(at(330, 1005, .85, sheep())) + tap(at(1090, 1005, .8, sheep(), true))]] },
  { b: 'Luke', v: [2, [8]], alt: 'Shepherds sitting by a fire at night, watching over their sheep', art: () => [
    night(17),
    [.2, moon(1010, 190, 62) + k('shoot', line('M560 120 l110 -44', '#fff6d8', 5), 2)],
    [.4, p('M-150 660 Q150 520 420 610 T980 560 T1550 620 V900 H-150z', '#31508a') + town(300, 620, .5)],
    [.7, field('#335f6e', '#1f4152') + [[330, 740, .5], [430, 720, .45], [1000, 720, .5], [1100, 740, .55], [900, 735, .42]].map(([a, b, c], i) => tap(at(a, b, c, sheep(0, '#dfe6ee', '#9fb0c4'), i % 2))).join('') + cypress(1190, 700, 1.1, '#1d3f4c') + cypress(230, 720, 1, '#1d3f4c')],
    [1.1, hill('M-150 830 C200 780 560 820 800 815 S1260 780 1550 830', '#3a6a5e', '#173339') + halo(700, 880, 420, '#ff9d3f', .6) + tap(person({ x: 430, y: 940, s: 1.3, ...SHEP[0], arms: [[-54, -140, -30, -100], [64, -170, 88, -160]], hold: staff(88, -280, 0) })) + tap(person({ x: 960, y: 945, s: 1.3, kneel: 1, flip: 1, ...SHEP[1], arms: REACH, delay: 1 })) + tap(at(1110, 955, .9, sheep(0, '#fff3dc', '#cdb89a'), true))],
    [1.4, tap(at(700, 955, 1.25, shadow(0, 0, 90) + line('M-60 0 L50 -26 M60 0 L-50 -26 M-10 2 L10 -30', '#5b3723', 17) + k('flicker', p('M-50 -12 C-70 -70 -24 -90 -28 -140 C10 -120 6 -90 16 -80 C24 -96 26 -108 22 -122 C56 -90 62 -40 46 -12 Q0 6 -50 -12z', '#f2662b')) + k('flicker', p('M-30 -12 C-42 -50 -10 -64 -10 -100 C16 -80 14 -62 18 -50 C28 -56 28 -66 28 -74 C44 -50 38 -26 30 -12 Q0 0 -30 -12z', '#ffc23d'), .4) + k('flicker', p('M-14 -12 C-18 -36 0 -42 2 -62 C18 -44 18 -24 14 -12 Q0 -6 -14 -12z', '#fff3b8'), .7))) + many(14, i => `<circle class="k-ember" style="animation-delay:-${(i * .43) % 4}s" cx="${660 + (i * 29) % 90}" cy="850" r="${3 + i % 3}" fill="#ffc46b"/>`)],
    [1.8, tap(at(590, 1000, .85, sheep(0, '#fff0d6', '#c9ae8c'))) + tap(at(300, 1005, .95, sheep(0, '#dfe6ee', '#9fb0c4'))) + grass(26, 8, 60, 1000, 1280, 30, '#1c4038')]] },
  { b: 'Luke', v: [2, [10, 11]], alt: 'The angel of the Lord appearing in glorious light to the shepherds', art: () => [
    [0, sky('#101a4d', '#3f4f9c', '#c99ab0') + stars(80, 23, 700)],
    [.2, rays(700, 330, 1200, 24, '#fff0a8', .75, 'spinslow') + el(700, 330, 620, 520, glow('#fffbe0', '#ffe48a/.75/.35', '#ffe48a/0'))],
    [.6, field('#4a7080', '#24495a') + town(960, 680, .5) + cypress(230, 720, 1.1, '#2a5060') + cypress(1190, 690, 1.2, '#2a5060')],
    [.9, tap(angel({ x: 700, y: 600, s: 1.55, arms: [[-80, -190, -118, -236], [80, -190, 118, -236]], look: 0 }))],
    [1.3, hill('M-150 850 C200 790 560 830 800 825 S1260 790 1550 840', '#5f9378', '#1f4a48') + specks(40, 6, 0, 860, 1400, 100, '#ffeeb0') + tap(person({ x: 380, y: 945, s: 1.2, ...SHEP[0], arms: [[-60, -200, -30, -262], [66, -180, 96, -170]], hold: staff(96, -270, 0), look: 9 })) + tap(person({ x: 1010, y: 950, s: 1.2, flip: 1, ...SHEP[1], arms: UP, look: 9, delay: 1 })) + tap(person({ x: 840, y: 965, s: 1.12, flip: 1, kneel: 1, ...SHEP[2], arms: PRAY, look: 9, delay: 2 }))],
    [1.7, tap(at(560, 985, .9, sheep())) + tap(at(690, 1000, .75, sheep(), true)) + motes(34, 3, 260, 150, 880, 760, '#fff3b8')]] },
  { b: 'Luke', v: [2, [13, 14]], alt: 'A great choir of angels filling the night sky above the fields', art: () => [
    [0, sky('#1a1f5c', '#5a4a9c', '#e08f9c', '#ffd9a0') + stars(90, 41, 700)],
    [.2, el(700, 380, 900, 520, glow('#fff6cf/.95', '#ffd98a/.5/.4', '#ffd98a/0')) + rays(700, 380, 1100, 30, '#fff3b8', .5, 'spinslow')],
    [.4, many(6, i => at(150 + i * 220, 330 - Math.sin(i / 5 * Math.PI) * 60, .5, angel({ x: 0, y: 0, s: 1, arms: UP, look: 0, delay: i * .5, robe: ['#ffe9c9', '#fff6e0', '#fbdcd3'][i % 3], hair: ['#7a4a22', '#2d1b14', '#a8692f'][i % 3], skin: ['#c98d62', '#8d5a3a', '#e0ac80'][i % 3] })))],
    [.8, [[330, 610], [700, 570], [1070, 610]].map(([x, y], i) => tap(at(x, y, .95, angel({ x: i, y: 0, s: 1, look: 0, delay: i * .7, arms: i === 1 ? UP : REACH, flip: i === 2, robe: ['#fbdcd3', '#ffffff', '#e6e9ff'][i], hair: ['#2d1b14', '#a8692f', '#5b3520'][i], skin: ['#8d5a3a', '#e0ac80', '#7a4b2f'][i],
      hold: i === 1 ? '' : line('M10 -196 L150 -214', '#f0bd42', 9) + p('M146 -224 l42 -24 l8 54 l-46 -10z', '#f0bd42') })))).sort((a, b) => a.includes('translate(700') ? -1 : b.includes('translate(700') ? 1 : 0).join('')],
    [1.1, field('#6a6da0', '#3a4a7c') + town(900, 690, .5)],
    [1.5, hill('M-150 880 C200 820 560 860 800 850 S1260 820 1550 870', '#4a7a80', '#1c3f50') + [[320, .8, 0], [470, .8, 1], [610, .74, 2]].map(([x, s, i]) => tap(person({ x, y: 955, s, ...SHEP[i], arms: UP, delay: i }))).join('') + tap(at(820, 960, .72, sheep(0, '#fff3dc', '#cdb0a8'), true)) + tap(at(950, 970, .8, sheep(0, '#fff3dc', '#cdb0a8'))) + tap(at(1090, 960, .7, sheep(0, '#fff3dc', '#cdb0a8'), true))],
    [1.9, motes(40, 13, 220, 60, 960, 900, '#fff6cf') + grass(24, 6, 60, 1000, 1280, 30, '#17394a')]] },
  { b: 'Luke', v: [2, [16, 19]], alt: 'The shepherds kneeling before the baby Jesus in the stable', art: () => [
    night(53),
    [.3, bstar(700, 90, .55) + field('#33507d', '#1f3560')],
    [.6, at(700, 850, 1.22, stable(0, 0, 1))],
    [1, p('M-150 830 C300 800 1100 800 1550 830 V1150 H-150z', grad('#a5723f', '#5a3824')) + many(50, i => line(`M${240 + (i * 97) % 930} ${860 + (i * 41) % 120} l${(i % 5 - 2) * 9} -${8 + i % 4 * 4}`, i % 2 ? '#e8bf62' : '#c9973f', 5)) + halo(780, 780, 380, '#fff0b0', .7) + tap(person({ x: 905, y: 900, s: 1.32, flip: 1, ...JOSEPH, look: 9, arms: [[-54, -140, -30, -100], [60, -150, 40, -110]] })) + person({ x: 345, y: 895, s: 1.25, ...SHEP[0], arms: [[-54, -140, -30, -100], [64, -170, 88, -160]], hold: staff(88, -270, 0), look: 9, delay: 1 })],
    [1.3, tap(person({ x: 1010, y: 960, s: 1.32, kneel: 1, flip: 1, ...MARY, arms: PRAY, look: 10 })) + tap(person({ x: 540, y: 945, s: 1.25, kneel: 1, ...SHEP[1], arms: REACH, look: 9, delay: 2 })) + tap(person({ x: 390, y: 985, s: 1.25, kneel: 1, ...SHEP[2], arms: PRAY, look: 9, delay: 3 }))],
    [1.5, tap(manger(785, 975, 1.05)) + motes(18, 5, 520, 420, 440, 420, '#ffe9a0')],
    [1.9, tap(at(600, 1015, .75, sheep()))]] },
  { b: 'Matthew', v: [2, [9, 10]], alt: 'Wise men riding camels across the desert, following a brilliant star', art: () => [
    [0, sky('#0f1548', '#33408c', '#8f5f9c', '#e89a86') + stars(110, 61, 620)],
    [.2, bstar(970, 210, 1.05)],
    [.4, p('M-150 680 C100 580 300 640 520 690 S980 600 1550 670 V900 H-150z', '#7d5a94') + town(890, 655, .52)],
    [.7, p('M-150 740 C200 660 420 700 640 750 S1200 690 1550 730 V1000 H-150z', grad('#b0708a', '#8a5580')) + palm(300, 750, .95) + palm(370, 760, .7, 1)],
    [1.1, p('M-150 840 C240 780 520 850 820 830 S1300 780 1550 820 V1150 H-150z', grad('#d9966e', '#9c5f6a')) + specks(50, 7, 0, 850, 1400, 100, '#ffd9a0') + many(3, i => { const x = 380 + i * 290, y = 900 - (i % 2) * 18; return tap(k('trot', at(x, y, .98, camel(1, ['#a8322e', '#1f7a72', '#34508f'][i])) + `<g transform="translate(${x} ${y - 100})">${person({ x: 0, y: 0, s: .82, ...KINGS[i], over: KINGS[i].over, arms: [[-50, -140, 0, -108], i === 2 ? [70, -190, 112, -240] : [56, -140, 56, -108]], move: 'none' }).replace(/<ellipse[^>]*#1a1020[^>]*>/, '')}${p('M-58 -26 C-30 -44 30 -44 58 -26 L64 26 Q0 44 -64 26z', ['#a8322e', '#1f7a72', '#34508f'][i])}${line('M-58 14 Q0 32 58 14', '#f0bd42', 7)}</g>`, i * .5)); })],
    [1.8, p('M-150 970 C240 920 560 975 800 960 S1260 930 1550 970 V1150 H-150z', grad('#a8625f', '#5f3553')) + specks(30, 17, 0, 985, 1400, 60, '#f0b48a')]] },
  { b: 'Matthew', v: [2, [11]], alt: 'The wise men kneeling to give gold, frankincense and myrrh to the young child with Mary', art: () => [
    [0, `<rect x="-150" y="-100" width="1700" height="1200" fill="${grad('#7a4a5a', '#c08565', '#d9a271')}"/>` + specks(80, 14, -50, 0, 1500, 780, '#e8b98a', .35) + p('M330 560 V300 a110 110 0 0 1 220 0 V560z', '#5a3436') + p('M346 552 V302 a94 94 0 0 1 188 0 V552z', grad('#121a4d', '#3c4a94')) + `<clipPath id="pbarch"><path d="M346 552 V302 a94 94 0 0 1 188 0 V552z"/></clipPath><g clip-path="url(#pbarch)">${bstar(440, 330, .5)}</g><rect x="316" y="552" width="248" height="24" rx="6" fill="#6d4138"/>`],
    [.4, line('M640 130 H1300', '#5a3436', 14) + p('M690 130 C700 380 720 520 700 700 H790 C770 480 790 300 800 130z', '#a8322e') + p('M740 130 C746 380 760 520 750 700 H790 C770 480 790 300 800 130z', '#000', 'opacity=".15"') + at(1080, 130, 1, line('M0 0 V90', '#5a3436', 5) + halo(0, 130, 220, '#ffd98a', .8) + k('swing', p('M-24 90 H24 L34 150 H-34z', '#f0bd42') + el(0, 122, 13, 17, '#fff6cf')))],
    [.7, p('M-150 780 H1550 V1150 H-150z', grad('#9c5f4a', '#5d3230')) + el(720, 920, 560, 90, '#34508f') + el(720, 920, 510, 72, '#d9a441') + el(720, 920, 484, 63, '#7a2f3a')],
    [1, halo(980, 600, 360, '#fff0b0', .75) + `<rect x="880" y="640" width="230" height="240" rx="12" fill="#6d4128"/>` + tap(person({ x: 990, y: 900, s: 1.5, flip: 1, ...MARY, arms: [[-60, -140, 24, -112], [66, -130, 20, -96]], look: 9,
      hold: `<g transform="translate(-12 -124)">${p('M-34 -30 C-44 10 -40 40 -30 52 Q6 62 40 50 C42 20 40 -10 28 -32z', '#fffaf0')}<circle cx="2" cy="-52" r="25" fill="#c98d62"/>${p('M-24 -52 C-30 -88 32 -90 27 -54 C16 -70 -6 -70 -24 -52z', '#5a3520')}<circle cx="0" cy="-50" r="3" fill="#2a1812"/><circle cx="15" cy="-50" r="3" fill="#2a1812"/>${line('M2 -40 q6 5 11 0', '#8a3f30', 3)}</g>` })) + person({ x: 330, y: 880, s: 1.25, ...KINGS[2], arms: [[-46, -130, 30, -134], [64, -136, 88, -146]], hold: `<g transform="translate(92 -150)">${p('M-24 0 C-30 -24 -14 -36 -12 -44 H12 C14 -36 30 -24 24 0z', '#5d9fb8')}${el(0, -46, 14, 5, '#f0bd42')}</g>`, delay: 2 })],
    [1.4, tap(person({ x: 700, y: 965, s: 1.35, kneel: 1, ...KINGS[1], look: 10, arms: [[-46, -130, 50, -120], [66, -134, 104, -122]], hold: `<g transform="translate(116 -128)">${k('glint', p('M-34 0 V-34 Q0 -56 34 -34 V0z', '#f0bd42') + line('M-34 -22 H34', '#a8691c', 5) + `<rect x="-7" y="-28" width="14" height="14" rx="3" fill="#a8322e"/>`)}</g>` })) + tap(person({ x: 480, y: 975, s: 1.32, kneel: 1, ...KINGS[0], look: 10, arms: [[-46, -130, 40, -124], [66, -132, 98, -128]], hold: `<g transform="translate(106 -132)">${p('M-20 0 L-28 -30 H28 L20 0z', '#d9d4cc')}${k('smoke', line('M0 -36 C-20 -64 20 -84 0 -116 C-14 -136 8 -150 4 -164', '#fff', 8, 'opacity=".55"'))}</g>`, delay: 1 }))],
    [1.9, motes(26, 15, 300, 200, 820, 700, '#ffe9a0')]] },
];

window.PB_STORIES = [
  { id: 'creation', title: 'In the Beginning', book: 'Genesis', where: 'Genesis 1–2', cover: 6, spine: '#c9692f', pages: creation },
  { id: 'noah', title: 'Noah and the Ark', book: 'Genesis', where: 'Genesis 6–9', cover: 6, spine: '#2f6f8f', pages: noah },
  { id: 'nativity', title: 'The Birth of Jesus', book: 'Luke', where: 'Luke 1–2, Matthew 2', cover: 2, spine: '#33407f', pages: nativity },
];
window.PB_DEFS = () => [...defs.values()].map(d => d[1]).join('');
})();
