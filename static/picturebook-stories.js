/* Picture book stories: which verses each page shows, and the picture beside them.
   Verse text is never written here. The app fetches it from its own King James text.
   pic: static/stories/<pic>.jpg (sources in static/stories/CREDITS.md). alt: what it shows. by: who made it.
   at: the part that must stay in view on any screen; the camera moves towards it. */
const PB_STORIES = (() => {
  const creation = [
    { v: [1, [1, 2]], pic: 'creation-1', at: '48% 36%', by: 'Painting by Ivan Aivazovsky', alt: 'A dark sea under black clouds, with one light breaking through' },
    { v: [1, [3, 4, 5]], pic: 'creation-2', at: '52% 46%', by: 'Photo', alt: 'The sun breaking through dark clouds over the sea' },
    { v: [1, [6, 8]], pic: 'creation-3', at: '60% 35%', by: 'Photo', alt: 'A wide sky of blue and pink clouds above the sea' },
    { v: [1, [9, 12]], pic: 'creation-4', at: '62% 55%', by: 'Photo', alt: 'Trees, grass and flowers growing thickly round a stream' },
    { v: [1, [16, 18]], pic: 'creation-5', at: '65% 40%', by: 'Photo', alt: 'The moon among the clouds, shining on still water at night' },
    { v: [1, [21, 22]], pic: 'creation-6', at: '55% 50%', by: 'Photo', alt: 'Red and silver fish swimming together beside a reef' },
    { v: [1, [25]], pic: 'creation-7', at: '50% 48%', by: 'Photo', alt: 'Two elephants and their calf walking through a green forest' },
    { v: [1, [27, 31]], pic: 'creation-8', at: '52% 45%', by: 'Painting by Thomas Cole', alt: 'The garden of Eden, with palms, a lake and a shining mountain beyond' },
    { v: [2, [2, 3]], pic: 'creation-9', at: '48% 60%', by: 'Photo', alt: 'A glowing evening sky over a quiet field' },
  ];
  const noah = [
    { v: [6, [14, 22]], pic: 'noah-1', at: '40% 65%', by: 'Old master painting, artist not recorded', alt: 'Men and women sawing and carrying wood beside the half-built ark' },
    { v: [7, [8, 9]], pic: 'noah-2', at: '55% 62%', by: 'Painting by Jan Brueghel the Elder', alt: 'Horses, lions, birds and many other animals gathering to go to the ark' },
    { v: [7, [12, 16]], pic: 'noah-3', at: '35% 40%', by: 'Painting by Ivan Aivazovsky', alt: 'Rain and dark water rising round the last high rocks' },
    { v: [7, [17, 18]], pic: 'noah-4', at: '60% 40%', by: 'Nationalmuseum, Sweden', alt: 'The ark afloat on dark blue water, with white birds along its roof' },
    { v: [8, [10, 11]], pic: 'noah-5', at: '50% 32%', by: 'Painting by John Everett Millais', alt: 'Two young women in the ark holding the dove that has come back' },
    { v: [8, [18, 19]], pic: 'noah-6', at: '48% 35%', by: 'Painting by Simon de Myle', alt: 'The great wooden ark at rest on a mountain, with the animals walking down its ramp' },
    { v: [9, [13, 15]], pic: 'noah-7', at: '55% 55%', by: 'Painting by Joseph Anton Koch', alt: 'Noah and his family giving thanks at an altar, with a rainbow over the mountains' },
  ];
  const nativity = [
    { b: 'Luke', v: [1, [30, 31]], pic: 'nativity-1', at: '45% 42%', by: 'Painting by Matthias Stom', alt: 'The angel speaking to Mary by candlelight' },
    { b: 'Luke', v: [2, [4, 5]], pic: 'nativity-2', at: '48% 68%', by: 'Painting by Pieter Bruegel the Elder', alt: 'Crowds arriving to be counted in a snowy village, with Mary on a donkey among them' },
    { b: 'Luke', v: [2, [7]], pic: 'nativity-3', at: '38% 66%', by: 'Painting by Charles Le Brun', alt: 'Mary holding the baby Jesus in the stable, in a warm glow of light, with angels above' },
    { b: 'Luke', v: [2, [8]], pic: 'nativity-4', at: '60% 72%', by: 'Painting by Ivan Aivazovsky', alt: 'Shepherds with their flock under a great tree as the light fades' },
    { b: 'Luke', v: [2, [10, 11]], pic: 'nativity-5', at: '40% 55%', by: 'Painting by Henry Ossawa Tanner', alt: 'A shining angel over dark blue hills, and the shepherds small beside their fire' },
    { b: 'Luke', v: [2, [13, 14]], pic: 'nativity-6', at: '42% 38%', by: 'Painting by Benozzo Gozzoli', alt: 'Angels with golden halos praising God' },
    { b: 'Luke', v: [2, [16, 19]], pic: 'nativity-7', at: '55% 50%', by: 'Painting by Bartolom\u00e9 Esteban Murillo', alt: 'The shepherds kneeling round the baby Jesus, with Mary and Joseph' },
    { b: 'Matthew', v: [2, [9, 10]], pic: 'nativity-8', at: '66% 40%', by: 'Painting by James Tissot', alt: 'Three wise men in golden robes riding camels through the desert hills' },
    { b: 'Matthew', v: [2, [11]], pic: 'nativity-9', at: '45% 45%', by: 'Painting by Andrea Mantegna', alt: 'The wise men offering their gifts to the child in Mary\u2019s arms' },
  ];
  return [
    { id: 'creation', title: 'In the Beginning', book: 'Genesis', where: 'Genesis 1\u20132', cover: 1, spine: '#c9692f', pages: creation },
    { id: 'noah', title: 'Noah and the Ark', book: 'Genesis', where: 'Genesis 6\u20139', cover: 5, spine: '#2f6f8f', pages: noah },
    { id: 'nativity', title: 'The Birth of Jesus', book: 'Luke', where: 'Luke 1\u20132, Matthew 2', cover: 2, spine: '#33407f', pages: nativity },
  ];
})();
