/* Friends: the page under More, and the windows that send a verse or start something together. What may be seen is decided by
   the server (app/friends.py); this only draws it. Listening together is in listen.js.
     /?tab=friends               everything
     /?tab=friends&add=...       an invite link, kept as `frInvite` until they have signed in
     /?tab=friends&thing=12      one challenge, plan or verse, as opened from a notification
     /?tab=friends&group=12      a group
     /?tab=friends&chat=...      a chat with one friend
     /?tab=friends&listen=...    a listening room */
const FRIENDS = (() => {
  const box = $('#frBox'), room = $('#frRoom');
  let data = null, msg = '', shown = '', fresh = new Set(), game = null, busy = false, turnNo = 0, chat = null;
  const post = (path, body = {}) => api('/api/friends/' + path, { method: 'POST', body: JSON.stringify(body) });
  const ic = n => `<svg class="ic" aria-hidden="true"><use href="#i-${n}"/></svg>`;
  const av = name => `<span class="frAv" aria-hidden="true">${esc([...name][0].toUpperCase())}</span>`;
  const count = (n, one, many = one + 's') => `${n} ${n === 1 ? one : many}`;
  const query = () => new URLSearchParams(location.search), here = () => !$('#friends').hidden;
  const today = ms => new Date(ms).toDateString() === new Date().toDateString();
  const note = () => msg ? `<div class="note" role="status" style="background:var(--soft);margin:0 0 16px">${esc(msg)}</div>` : '';
  const listing = names => names.length < 2 ? names.join('') : names.slice(0, -1).join(', ') + ' and ' + names.at(-1);

  /* ---------- opening the page ---------- */
  async function show() {
    const q = query(), mine = ++turnNo;
    if (q.get('add')) { lset('frInvite', q.get('add')); sset('invited', '1'); lset('frInviteBy', q.get('m') || ''); history.replaceState({}, '', '/?tab=friends'); }
    if (TOGETHER.in() && TOGETHER.in() === q.get('listen')) { box.hidden = true; room.hidden = false; return; }
    TOGETHER.leave(); room.hidden = true; room.innerHTML = ''; box.hidden = false; game = null; shown = '';
    if (!AC.known) { box.innerHTML = '<div class="empty">Loading\u2026</div>'; return; }      // ready() comes back here
    if (!AC.on) { box.innerHTML = '<div class="card">Friends need accounts, which are not switched on for this site yet.</div>'; return; }
    if (!AC.user) return signedOut();
    try { await load(); } catch (err) { if (mine === turnNo) box.innerHTML = `<div class="card"><p role="alert">${esc(err.message)}</p><button type="button" data-fr="again">Try again</button></div>`; }
  }
  async function signedOut() {
    const token = ls('frInvite', ''); let who = '';
    if (token) try { who = (await api('/api/friends/invite/' + encodeURIComponent(token))).name; } catch (err) { if (err.status === 404) { localStorage.removeItem('frInvite'); msg = err.message; } }
    if (!here() || AC.user) return;
    box.innerHTML = `<h2 class="pt">Friends</h2>${note()}<div class="card"><h3>${who ? `${esc(who)} invited you to be friends on Scripture` : 'Read the Bible with people you know'}</h3><p>${who ? `Scripture is a free app for reading the Bible. Sign in to become friends with ${esc(who)}. There\u2019s no password.` : 'Sign in to add friends. It\u2019s free, and there\u2019s no password.'}</p><a class="btn primary nav" href="/?tab=account">Sign in</a></div>
      <div class="card"><h3>What you can do together</h3><ul><li>Send each other verses</li><li>Challenge each other at Bible trivia</li><li>Read the same plan, or learn the same verse</li><li>Listen to a chapter at the same time</li><li>Pray for one another</li></ul></div>`;
    msg = '';
  }
  async function load(quiet) {
    const q = query(), mine = turnNo, one = +q.get('group') || +q.get('thing') || 0;
    if (q.get('chat') && data?.me && !ls('frInvite', '')) return loadChat(q.get('chat'), quiet);
    chat = null;
    const [all, thing] = await Promise.all([api('/api/friends'), one ? api('/api/friends/things/' + one).catch(err => ({ error: err.message })) : null, books.length ? null : loadBooks().catch(() => {})]);
    if (mine !== turnNo || !here()) return;
    data = all; dot(unread());
    for (const p of [...(data.feed || []), ...(thing?.feed || [])]) if (p.new) fresh.add(p.id);
    const typing = box.contains(document.activeElement) && /^(INPUT|TEXTAREA)$/.test(document.activeElement.tagName) && document.activeElement.value;
    const now = JSON.stringify([all, thing], (k, v) => k === 'new' ? undefined : v); if (quiet && (now === shown || game || typing)) return; shown = now;
    if (!data.me) return welcome();
    const token = ls('frInvite', ''), to = q.get('listen');
    if (token) return invited(token);
    if (to) return roomCard(to);
    if (q.get('chat')) return loadChat(q.get('chat'));
    if (thing?.error) { msg = thing.error; history.replaceState({}, '', '/?tab=friends'); return draw(); }
    if (thing?.kind === 'group') drawGroup(thing); else if (thing?.kind === 'trivia' && (thing.status !== 'asked' || q.get('play'))) drawTrivia(thing); else if (thing) drawOne(thing); else draw();
  }
  async function welcome() {
    const token = ls('frInvite', ''); let who = ''; if (token) try { who = (await api('/api/friends/invite/' + encodeURIComponent(token))).name; } catch (err) {}
    if (!here()) return;
    box.innerHTML = `<h2 class="pt">Friends</h2><form class="card" id="frMe">${who ? `<p><b>${esc(who)} invited you to be friends.</b> One step before you accept:</p>` : ''}<h3>What should your friends call you?</h3><p>Only people you add can see this name. They never see your email address.</p>${nameFields(AC.user.name || '', false)}<button class="primary">Continue</button><div class="warn" role="alert"></div></form>`;
  }
  const nameFields = (name, sharing) => `<input type="text" id="frName" maxlength="30" aria-label="Your name" placeholder="Your first name is enough" autocomplete="given-name" value="${esc(name.slice(0, 30))}" required>
    <label class="frCheck"><input type="checkbox" id="frShare"${sharing ? ' checked' : ''}><span>Let friends see when I\u2019ve read today<small>So they can cheer you on. They don\u2019t see what you read.</small></span></label>`;
  async function invited(token) {
    let who = ''; try { who = (await api('/api/friends/invite/' + encodeURIComponent(token))).name; } catch (err) { localStorage.removeItem('frInvite'); msg = err.message; return draw(); }
    box.innerHTML = `<h2 class="pt">Friends</h2><div class="card"><h3>${esc(who)} invited you to be friends on Scripture</h3><p>You\u2019ll be able to send each other verses and read, play and pray together.</p><div class="row"><button type="button" class="primary" data-fr="yes">Accept</button><button type="button" data-fr="nothanks">Not now</button></div></div>`;
  }
  function roomCard(id) {
    const r = data.rooms.find(x => x.id === id);
    room.hidden = true; box.innerHTML = back() + (r ? roomHtml(r) : '<div class="card"><h3>Listen together</h3><p>No one is listening there any more.</p><button type="button" class="primary" data-fr="listen">Start a new one</button></div>');
  }
  const back = () => '<p><a class="nav" href="/?tab=friends">\u2190 All friends</a></p>';
  const roomHtml = r => !r.names.length ? `<div class="card"><h3>Your room for ${esc(r.book)} ${r.chapter} is open</h3><p>Nobody else is there yet.</p><button type="button" class="primary" data-fr="join" data-id="${esc(r.id)}">Go in</button></div>` : `<div class="card frNew"><h3>${esc(listing(r.names))} ${r.names.length > 1 ? 'are' : 'is'} listening to ${esc(r.book)} ${r.chapter}</h3><p>Join in and hear it together.</p><button type="button" class="primary" data-fr="join" data-id="${esc(r.id)}">Join</button></div>`;

  /* ---------- the whole page ---------- */
  const DO = [['verse', 'send', 'Send a verse'], ['trivia', 'quiz', 'Trivia challenge'], ['plan', 'list', 'Read a plan'], ['listen', 'play', 'Listen together'], ['prayer', 'heart', 'Ask for prayer'], ['memory', 'star', 'Learn a verse'], ['group', 'people', 'Start a group']];
  const actions = (list, group = 0) => `<div class="frDo">${DO.filter(d => list.includes(d[0])).map(([id, icon, name]) => `<button type="button" data-fr="${id}"${group ? ` data-group="${group}"` : ''}>${ic(icon)}${name}</button>`).join('')}</div>`;
  const alerts = () => `<p data-nt-invite${document.querySelector('#verse [data-nt-invite]')?.hidden ? ' hidden' : ''}><a class="btn nav" href="/?tab=notify">${ic('bell')} Get a notification when a friend writes</a></p>`;
  function draw() {
    const d = data, none = !d.friends.length, asked = d.things.filter(t => t.status === 'asked'), going = d.things.filter(t => t.status === 'in' && !t.group), groups = d.groups.filter(g => g.status === 'in');
    const askedGroups = d.groups.filter(g => g.status === 'asked');
    box.innerHTML = '<h2 class="pt">Friends</h2>' + note() + d.asked.map(p => `<div class="card frNew"><div class="frTop">${av(p.name)}<span><b>${esc(p.name)}</b> wants to be your friend</span></div><div class="row" style="margin-top:14px"><button type="button" class="primary" data-person="accept" data-pid="${p.pid}">Accept</button><button type="button" data-person="decline" data-pid="${p.pid}">No thanks</button><button type="button" class="frQuiet" data-person="block" data-pid="${p.pid}" data-name="${esc(p.name)}">Block</button></div></div>`).join('') +
      d.rooms.map(roomHtml).join('') + (none ? addHtml(true) : `<h3 class="frSr">Chats</h3><div class="dmList">${chatList()}</div>` + readToday() + actions(DO.map(x => x[0])) + alerts()) + [...askedGroups, ...asked].map(t => thingHtml(t)).join('') +
      (d.feed.length ? '<h3 class="h3">From your friends</h3>' + d.feed.map(postHtml).join('') : none ? '' : '<h3 class="h3">From your friends</h3><div class="card">Nothing here yet. Be the first to send a verse.</div>') +
      (going.length ? '<h3 class="h3">Together</h3>' + going.map(t => thingHtml(t)).join('') : '') +
      (groups.length ? '<h3 class="h3">Groups</h3><div class="card">' + groups.map(g => `<div class="frRow">${av(g.title)}<span><b>${esc(g.title)}</b><small>${esc(listing(g.people.filter(p => p.status === 'in').map(p => p.me ? 'you' : p.name).slice(0, 6)))}</small></span><a class="btn nav" href="/?tab=friends&group=${g.id}">Open</a></div>`).join('') + '</div>' : '') +
      (none ? '' : '<h3 class="h3">Add a friend</h3>' + addHtml()) +
      (d.waiting.length ? '<h3 class="h3">Waiting for an answer</h3><div class="card">' + d.waiting.map(p => `<div class="frRow">${av(p.name)}<span><b>${esc(p.name)}</b></span><button type="button" data-person="cancel" data-pid="${p.pid}">Take back</button></div>`).join('') + '</div>' : '') +
      `<details data-set><summary>Your name and privacy</summary><form class="card" id="frMe">${nameFields(d.me.name, d.me.sharing)}<button class="primary">Save</button><div class="warn" role="alert"></div>
        <p class="meta">If your code or link reached someone you didn\u2019t mean it to, change them. The old ones stop working.</p><button type="button" data-fr="newcode">Change my code and link</button></form>
        ${d.blocked.length ? '<div class="card"><h3>Blocked</h3>' + d.blocked.map(p => `<div class="frRow">${av(p.name)}<span><b>${esc(p.name)}</b></span><button type="button" data-person="unblock" data-pid="${p.pid}">Unblock</button></div>`).join('') + '</div>' : ''}</details>`;
    msg = '';
  }
  const addHtml = first => `${first ? '<p class="meta">Friends can send each other verses, chat, play trivia, read plans, listen and pray together.</p>' : ''}<div class="frAdd"><div class="card"><h3>Invite someone</h3><p>Send a link. They tap it, and you\u2019re friends. It works for a week, so share it only with people you know.</p><label class="b" for="frWords">Your message</label><textarea id="frWords" rows="3" maxlength="300" style="margin:8px 0 12px">${esc((letter || pick(suits())).text)}</textarea><div class="row"><button type="button" class="primary" data-fr="invite">Send an invite link</button><button type="button" data-fr="reword">Another message</button></div><p class="meta" id="frSaid" role="status"></p></div>
    <form class="card" id="frAddForm"><h3>Use a code</h3><p>Your code is <span class="frCode" style="display:block">${data.me.code.slice(0, 4)}-${data.me.code.slice(4)}</span></p><label class="b" for="frCode">Or type a friend\u2019s code</label><div class="row" style="flex-wrap:nowrap;margin-top:8px"><input type="text" id="frCode" maxlength="12" autocomplete="off" autocapitalize="characters" placeholder="ABCD-2345"><button class="primary">Add</button></div><div class="warn" role="alert"></div></form></div>`;
  const cheered = pid => { const f = data.friends.find(x => x.pid === pid); return !f ? null : Date.now() / 1000 - f.cheered < 20 * 3600; };
  const cheers = (pid, name) => { const c = cheered(pid); return c === null ? '' : c ? '<small>You cheered them on</small>' : `<div class="row"><button type="button" data-cheer="keep" data-pid="${pid}" aria-label="Tell ${esc(name)}: Keep going">Keep going!</button><button type="button" data-cheer="amen" data-pid="${pid}" aria-label="Tell ${esc(name)}: Amen">Amen!</button></div>`; };
  const readToday = () => { const l = data.friends.filter(f => f.read && f.read >= todayStr()); return l.length ? '<h3 class="h3">Read today</h3><div class="card">' + l.map(f => `<div class="frRow">${av(f.name, f.pid)}<span><b>${esc(f.name)}</b></span>${cheers(f.pid, f.name)}</div>`).join('') + '</div>' : ''; };
  const short = at => { const s = Date.now() / 1000 - at, d = new Date(at * 1000); return s < 60 ? 'now' : s < 3600 ? Math.floor(s / 60) + 'm' : s < 86400 ? Math.floor(s / 3600) + 'h' : s < 86400 * 7 ? Math.floor(s / 86400) + 'd' : d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', ...(d.getFullYear() === new Date().getFullYear() ? {} : { year: 'numeric' }) }); };
  const friendRow = f => `<div class="dmRow${f.unread ? ' new' : ''}${chat?.pid === f.pid ? ' on' : ''}"><a class="nav" href="/?tab=friends&chat=${f.pid}"${chat?.pid === f.pid ? ' aria-current="page"' : ''}>${av(f.name, f.pid)}<span><span class="dmName"><b>${esc(f.name)}</b>${f.last ? `<small>${short(f.last.at)}</small>` : ''}</span><small class="dmLast">${f.last ? (f.last.mine ? 'You: ' : '') + esc(f.last.text) : 'Say hello'}</small></span>${f.unread ? `<span class="frDot" aria-label="${f.unread} new">${f.unread > 9 ? '9+' : f.unread}</span>` : ''}</a><button type="button" class="frQuiet" data-fr="person" data-pid="${f.pid}" aria-label="More about ${esc(f.name)}">${ic('dots')}</button></div>`;
  const chatList = () => [...data.friends].sort((a, b) => (b.last?.at || 0) - (a.last?.at || 0)).map(friendRow).join('');

  /* ---------- one post, one thing ---------- */
  /* Scripture in a message opens in the Bible at that verse. A verse that was sent opens in the version it was sent in
     (?v=BSB, for that visit only: the reader's own choice is kept); a reference someone typed opens in the reader's version. */
  const SHORT = { jn: 'John', jhn: 'John', mt: 'Matthew', mk: 'Mark', mrk: 'Mark', lk: 'Luke', ps: 'Psalms', psa: 'Psalms', gn: 'Genesis', ex: 'Exodus', lv: 'Leviticus', nm: 'Numbers', dt: 'Deuteronomy', jdg: 'Judges', pr: 'Proverbs', prv: 'Proverbs', rm: 'Romans', php: 'Philippians', phm: 'Philemon', philem: 'Philemon', jas: 'James', jude: 'Jude', rv: 'Revelation', 'song of songs': 'Song of Solomon' };
  function bookOf(num, word, whole) {                    // 'john', 'Jn', '1 cor' -> the book's own name; whole: no short forms
    const w = word.toLowerCase(), n = num ? num + ' ' : ''; if (w === 'psalm' && !n) return books.find(b => b.name === 'Psalms');
    return books.find(b => b.name.toLowerCase() === n + w) || (whole ? null : (!n && books.find(b => b.name === SHORT[w])) || (n && { jn: 1, jhn: 1 }[w] ? books.find(b => b.name === n + 'John') : w.length > 2 && books.find(b => b.name.toLowerCase().startsWith(n + w))));
  }
  function wordsHtml(text) {
    const re = /(?<![\w:.])(?:([1-3])\s?)?(song of (?:solomon|songs)|[a-z]+)\.?\s+(\d{1,3})(?::(\d{1,3})(?:\s*[-\u2013]\s*(\d{1,3}))?)?(?![\w:])/gi; let out = '', end = 0, m;
    while ((m = re.exec(text))) {
      const [all, num, word, ch, v, to] = m, b = v ? bookOf(num, word) : /^[A-Z]/.test(word) && bookOf(num, word, true);      // "Psalm 23" is a chapter, "mark 5" may not be
      if (!b || !+ch || +ch > b.chapters || v === '0') { re.lastIndex = m.index + (num ? 1 : word.length); continue; }      // "See 1 Cor 13:4": look again from the 1
      out += esc(text.slice(end, m.index)) + `<a class="nav" href="/read/${encodeURIComponent(b.name)}/${+ch}${to > +v ? '?to=' + +to : ''}${v ? '#verse-' + +v : ''}">${esc(all)}</a>`; end = m.index + all.length;
    }
    return out + esc(text.slice(end));
  }
  function verseLink(v) {
    const to = v.reference.match(/:\d+-(\d+)/), [path, at] = v.link.split('#');
    return `<a class="verse nav" href="${path}?v=${v.reference.match(/\((\w+)\)$/)?.[1] || 'KJV'}${to ? '&to=' + to[1] : ''}#${at}" aria-label="Open ${esc(v.reference)} in the Bible. ${esc(v.text)}"><b class="ref">${esc(v.reference)}</b>${esc(v.text)}</a>`;
  }
  const versesHtml = p => (p.verses || []).map(verseLink).join('');      // one verse, or several sent together
  function postHtml(p) {
    const who = p.mine ? 'You' : esc(p.from.name), where = p.group ? ` in ${esc(p.group.name)}` : p.to ? ` to ${esc(p.to)}` : '', amen = p.kind === 'prayer' ? ['I prayed', 'Prayed', 'prayed for you'] : ['Amen', 'Amen', 'said Amen'];
    const head = { verse: `${who} sent ${p.verses?.length > 1 ? "some verses" : "a verse"}${where}`, prayer: `${who} asked for prayer${where}`, cheer: `${who}: ${esc(p.note)}` }[p.kind];
    return `<div class="card${fresh.has(p.id) ? ' frNew' : ''}"><div class="frTop">${av(p.from.name)}<span><b>${head}</b><small>${ago(p.at)}</small></span></div>
      ${p.kind !== 'cheer' && p.note ? `<p class="frNote">${wordsHtml(p.note)}</p>` : ''}${versesHtml(p)}
      <div class="row">${p.mine ? `<span class="meta" style="margin:0">${p.names.length ? esc(listing(p.names)) + ' ' + amen[2] : ''}</span>` : `<button type="button" data-react="${p.id}"${p.reacted ? ' disabled' : ''}>${p.kind === 'prayer' ? '\ud83d\ude4f ' : ''}${p.reacted ? amen[1] : amen[0]}</button>${p.kind === 'verse' && !p.group ? `<button type="button" data-fr="verse" data-to="${p.from.pid}">Send one back</button>` : ''}`}<span style="flex:1"></span>${p.can_delete ? `<button type="button" class="frQuiet" data-unpost="${p.id}">Delete</button>` : ''}</div></div>`;
  }
  const bar = (n, of) => `<div class="stBar" aria-hidden="true"><i style="width:${Math.round(100 * n / of)}%"></i></div>`;
  function personRow(t, p) {
    const name = p.me ? 'You' : esc(p.name); let small = '', end = '', line = '';
    if (p.status === 'asked') small = 'Hasn\u2019t answered yet';
    else if (t.kind === 'plan') { const now = p.finished && today(p.finished); small = p.done >= t.of ? 'Finished the whole plan' : `${p.done} of ${count(t.of, 'day')} done${now ? ' \u00b7 finished today\u2019s reading' : ''}`; line = bar(p.done, t.of); if (now && !p.me) end = cheers(p.pid, p.name); }
    else if (t.kind === 'memory') { small = p.learned ? 'Has learned it' : p.level ? `Known ${p.level} of ${t.of} times` : 'Just starting'; if (p.me && p.learned) small = 'You\u2019ve learned it'; line = bar(p.learned ? t.of : p.level, t.of); }
    else if (t.kind === 'trivia') { small = p.played ? '' : 'Hasn\u2019t played yet'; if (p.me && !p.played) small = 'Your turn'; end = p.score !== undefined ? `<span class="frScore">${p.score} of ${t.of}</span>` : p.played ? '<small>Played</small>' : ''; }
    return `<div class="frRow">${av(p.name)}<span><b>${name}</b>${small ? `<small>${small}</small>` : ''}</span>${end}${line}</div>`;
  }
  const KIND = { trivia: ['Trivia challenge', 'challenged you'], plan: ['Reading plan', 'wants to read this with you'], memory: ['Learn a verse', 'wants to learn this with you'], group: ['Group', 'invited you to this group'] };
  function thingHtml(t) {
    const yes = { trivia: 'Play', plan: 'Join', memory: 'Join', group: 'Join' }[t.kind], about = { plan: 'People in this plan can see how many days you\u2019ve done.', memory: 'People learning it with you can see how you\u2019re getting on.', group: `${count(t.people.filter(p => p.status === 'in').length, 'person', 'people')} in it. Members see each other\u2019s names.`, trivia: `${t.of} questions. Scores are shown once you\u2019ve played.` }[t.kind];
    const top = `<h3>${esc(t.title)}</h3><p class="meta" style="margin:4px 0 8px">${KIND[t.kind][0]}</p>`;
    if (t.status !== 'in') return `<div class="card${t.status === 'asked' ? ' frNew' : ''}">${top}<p>${t.status === 'asked' ? `<b>${esc(t.by)}</b> ${KIND[t.kind][1]}. ` : ''}${about}</p><div class="row">${t.kind === 'trivia' ? `<a class="btn primary nav" href="/?tab=friends&thing=${t.id}&play=1">Play</a>` : `<button type="button" class="primary" data-thing="join" data-id="${t.id}" data-kind="${t.kind}">${yes}</button>`}${t.status === 'asked' ? `<button type="button" data-thing="leave" data-id="${t.id}">No thanks</button>` : ''}</div></div>`;
    const me = t.people.find(p => p.me) || {}, all = t.people.filter(p => p.status === 'in');
    let main = '', won = '';
    if (t.kind === 'trivia') { main = `<a class="btn primary nav" href="/?tab=friends&thing=${t.id}">${t.played ? 'See the answers' : 'Play now'}</a>`; const s = all.filter(p => p.score !== undefined); if (t.played && s.length > 1) { const top = Math.max(...s.map(p => p.score)), best = s.filter(p => p.score === top); won = best.length > 1 ? 'It\u2019s a tie.' : best[0].me ? 'You\u2019re in the lead.' : `${best[0].name} is in the lead.`; } }
    if (t.kind === 'plan' && me.done < t.of) main = `<button type="button" class="primary" data-fr="read" data-plan="${esc(t.plan)}">Read today\u2019s part</button>`;
    if (t.kind === 'memory') { main = `<button type="button" class="primary" data-fr="practise" data-ref="${esc(t.title)}">Practise</button>`; if (all.length > 1 && all.every(p => p.learned)) won = all.length === 2 ? 'You\u2019ve both learned it. Well done.' : 'You\u2019ve all learned it. Well done.'; }
    return `<div class="card">${top}${t.verse ? `<p class="stVerse">${esc(t.verse.text)}</p>` : ''}${won ? `<p><b>${esc(won)}</b></p>` : ''}${t.people.map(p => personRow(t, p)).join('')}
      <div class="row" style="margin-top:14px">${main}${t.group ? '' : `<button type="button" data-fr="ask" data-id="${t.id}">Ask someone else</button>`}<span style="flex:1"></span><button type="button" class="frQuiet" data-thing="leave" data-id="${t.id}" data-sure="1">Leave</button></div></div>`;
  }
  function drawOne(t) { box.innerHTML = back() + note() + thingHtml(t); msg = ''; }
  function drawGroup(t) {
    if (t.status !== 'in') return drawOne(t);
    box.innerHTML = back() + note() + `<h3 class="h3" style="margin-top:10px">${esc(t.title)}</h3><p class="meta">Only the people in this group can see what is shared here.</p>${t.rooms.map(roomHtml).join('')}${actions(['verse', 'prayer', 'plan', 'listen', 'trivia', 'memory'], t.id)}
      ${t.feed.length ? '<h3 class="h3">Shared here</h3>' + t.feed.map(postHtml).join('') : '<div class="card">Nothing shared yet. Send the first verse or prayer request.</div>'}${t.things.length ? '<h3 class="h3">Together</h3>' + t.things.map(x => thingHtml(x)).join('') : ''}
      <h3 class="h3">Who is here</h3><div class="card">${t.people.map(p => `<div class="frRow">${av(p.name)}<span><b>${p.me ? 'You' : esc(p.name)}</b>${p.status === 'asked' ? '<small>Hasn\u2019t answered yet</small>' : p.owner ? '<small>Looks after the group</small>' : ''}</span>${p.me ? '' : t.mine ? `<button type="button" class="frQuiet" data-out="${p.pid}" data-id="${t.id}" data-name="${esc(p.name)}">Remove</button>` : data.friends.some(f => f.pid === p.pid) ? '' : `<button type="button" class="frQuiet" data-person="block" data-pid="${p.pid}" data-name="${esc(p.name)}">Block</button>`}</div>`).join('')}</div>
      <div class="row"><button type="button" data-fr="ask" data-id="${t.id}">Invite a friend</button><span style="flex:1"></span><button type="button" class="frQuiet" data-thing="leave" data-id="${t.id}" data-sure="1">Leave group</button>${t.mine ? `<button type="button" class="frQuiet" data-thing="delete" data-id="${t.id}">Delete group</button>` : ''}</div>`;
    msg = '';
  }

  /* ---------- a chat with one friend ---------- */
  const unread = () => (data?.friends || []).reduce((n, f) => n + f.unread, 0);
  async function loadChat(pid, quiet) {
    const mine = turnNo, n = chat?.pid === pid ? chat.n : 50; let c;
    try { if (!books.length) await loadBooks().catch(() => {}); c = await api(`/api/friends/chat/${encodeURIComponent(pid)}?n=${n}`); }
    catch (err) { if (quiet && err.status !== 403) return; if (mine !== turnNo || !here()) return; chat = null; msg = err.status === 422 ? 'That chat could not be found.' : err.message; history.replaceState({}, '', '/?tab=friends'); shown = ''; data = null; return load(); }
    if (mine !== turnNo || !here() || query().get('chat') !== pid) return;
    const was = chat; chat = { ...c, n, warn: '' };
    if (!was || was.pid !== pid || !$('#frChat')) return drawChat();
    msg = ''; if (JSON.stringify(was.messages) !== JSON.stringify(c.messages)) { fillChat(was.messages.at(-1)?.id !== c.messages.at(-1)?.id); sideList(); }
  }
  /* Laid out like a messaging app. On a phone the chat fills the screen; on a computer the other chats stay beside it. */
  function drawChat() {
    const f = data.friends.find(x => x.pid === chat.pid), side = $('#frBox .dmSide .dmList')?.scrollTop || 0; if (f) { f.unread = 0; dot(unread()); }
    box.innerHTML = `<div class="dm"><aside class="dmSide" aria-label="Chats"><div class="dmTop"><h2>Chats</h2><a class="nav" href="/?tab=friends">All of Friends</a></div><div class="dmList"></div></aside><div class="dmMain">
      <div class="dmTop"><a class="nav dmBack" href="/?tab=friends" aria-label="Back to Friends">${ic('left')}</a>${av(chat.name, chat.pid)}<h2>${esc(chat.name)}</h2><button type="button" class="frQuiet" data-fr="person" data-pid="${chat.pid}" aria-label="More about ${esc(chat.name)}">${ic('dots')}</button></div>${note()}
      <div id="frChat" tabindex="0" role="log" aria-label="Messages"></div>
      <form id="frSay"><div class="dmPill"><button type="button" data-fr="verse" data-to="${chat.pid}" aria-label="Send a verse" title="Send a verse">${ic('book')}</button><textarea id="frText" rows="1" maxlength="1000" placeholder="Write a message" aria-label="Message to ${esc(chat.name)}"></textarea><button class="primary" aria-label="Send" title="Send">${ic('send')}</button></div><div class="warn" role="alert"></div></form></div></div>`;
    msg = ''; const t = $('#frText'); t.value = drafts[chat.pid] || ''; grow(t); sideList(side); fillChat(true); fit();
  }
  const grow = t => { t.style.height = 'auto'; t.style.height = Math.min(t.scrollHeight, 140) + 'px'; };
  function sideList(at) {                                // the chats beside this one, with what was just said here
    const el = $('#frBox .dmSide .dmList'), f = data.friends.find(x => x.pid === chat.pid), m = chat.messages.at(-1); if (!el) return;
    if (f) f.last = m ? { mine: m.mine, at: m.at, text: (m.verses || []).map(v => v.reference).join('; ') || m.text } : null;
    const html = chatList(), top = at ?? el.scrollTop; if (el.innerHTML && el.dataset.was === html) return; el.innerHTML = el.dataset.was = html; el.scrollTop = top;
  }
  /* A phone's keyboard covers the page without making it shorter, so the chat takes the height that is left. */
  function fit() { const v = window.visualViewport, el = $('#frBox .dm'); if (!v || !el) return; const list = $('#frChat'), low = list.scrollHeight - list.scrollTop - list.clientHeight < 80; el.style.setProperty('--vh', v.height * v.scale + 'px'); el.style.setProperty('--vt', (v.scale > 1 ? 0 : v.offsetTop) + 'px'); if (low) list.scrollTop = list.scrollHeight; }
  for (const ev of ['resize', 'scroll']) window.visualViewport?.addEventListener(ev, fit);
  const drafts = {};                                     // what was being written to each friend, until the page is closed
  const clock = at => new Date(at * 1000).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  const dayName = at => today(at * 1000) ? 'Today' : today(at * 1000 + 864e5) ? 'Yesterday' : new Date(at * 1000).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });
  function fillChat(more) {
    const list = $('#frChat'), low = list.scrollHeight - list.scrollTop - list.clientHeight < 80, all = chat.messages, mine = all.at(-1)?.mine;
    const joins = (a, b) => a && b && a.mine === b.mine && b.at - a.at < 300 && dayName(a.at) === dayName(b.at);      // said one after another: one group, with one time under it
    list.innerHTML = (chat.more && chat.n < 1000 ? '<p class="dmDay"><button type="button" data-chat="older">Show earlier messages</button></p>'
      : `<div class="dmHi">${av(chat.name, chat.pid)}<b>${esc(chat.name)}</b><small>Just the two of you. <a href="/privacy">Privacy</a></small><small>${matchMedia('(hover: hover)').matches ? 'To delete or report a message, use the dots beside it.' : 'To delete or report a message, tap it.'}</small></div>`) + (all.map((m, i) => {
      const first = !joins(all[i - 1], m), last = !joins(m, all[i + 1]), day = i && dayName(all[i - 1].at) === dayName(m.at) ? '' : `<p class="dmDay">${dayName(m.at)}</p>`;
      return `${day}<div class="frMsg${m.mine ? ' mine' : ''}${first ? ' first' : ''}${last ? ' last' : ''}" data-id="${m.id}"><div><span class="frSr">${m.mine ? 'You' : esc(chat.name)}, ${clock(m.at)}: </span>${m.text ? `<p>${wordsHtml(m.text)}</p>` : ''}${versesHtml(m)}</div><button type="button" class="frQuiet" data-chat="more" data-id="${m.id}" aria-label="${m.mine ? 'Delete' : 'Report'} this message">${ic('dots')}</button></div>${last ? `<small class="dmAt${m.mine ? ' mine' : ''}" aria-hidden="true">${clock(m.at)}</small>` : ''}`;
    }).join('') || `<p class="dmDay">No messages yet. Say hello to ${esc(chat.name)}.</p>`);
    if (more && (low || mine || !list.dataset.drawn)) { const end = () => { list.scrollTop = list.scrollHeight; }; end(); document.fonts?.ready.then(end); } list.dataset.drawn = 1;      // a verse gets taller once its own letters have loaded
  }
  box.addEventListener('input', e => { if (e.target.id === 'frText' && chat) { drafts[chat.pid] = e.target.value; grow(e.target); } });
  box.addEventListener('keydown', e => { if (e.target.id === 'frText' && e.key === 'Enter' && !e.shiftKey && !e.isComposing && matchMedia('(hover: hover)').matches) { e.preventDefault(); e.target.form.requestSubmit(); } });      // on a phone, Enter starts a new line
  async function sayIt(warn) {
    const t = $('#frText'), pid = chat.pid, text = t.value.trim(); if (!text) return;
    const r = await post('chat/' + pid, { text }); USAGE.did('chat'); drafts[pid] = '';
    if (chat?.pid !== pid || !t.isConnected) return;
    if (t.value.trim() === text) { t.value = ''; grow(t); } warn.textContent = r.care; await loadChat(pid);
  }
  document.addEventListener('click', e => {
    const tap = !e.target.closest('a, button') && matchMedia('(hover: none)').matches && !String(getSelection()) && e.target.closest('#frChat .frMsg > div');      // on a phone, the message itself is the button
    const b = e.target.closest('[data-chat]') || tap && tap.nextElementSibling; if (!b || !chat) return; const id = +b.dataset.id, m = chat.messages.find(x => x.id === id), name = esc(chat.name), what = b.dataset.chat;
    if (what === 'older') { const list = $('#frChat'), from = list.scrollHeight; chat.n += 50; loadChat(chat.pid).then(() => { list.scrollTop = list.scrollHeight - from; }); }
    else if (what === 'more' && m) STUDY.dialog(m.mine ? 'Your message' : `Message from ${name}`, `${m.text ? `<p class="frNote">${esc(m.text)}</p>` : ''}${m.mine ? `<p class="meta">Deleting takes it away for both of you.</p><button type="button" data-chat="delete" data-id="${id}">Delete</button>`
      : `<p class="meta">Reporting sends a copy of this message, and your name, to the person who runs Scripture. They see nothing else from this chat, and ${name} isn\u2019t told.</p><button type="button" data-chat="report" data-id="${id}">Report this message</button>`}<div class="warn" role="alert"></div>`).onclick = null;
    else if (what === 'delete' || what === 'report') (async () => {
      b.disabled = true; const pid = chat.pid, warn = $('#stBox .warn');
      try {
        if (what === 'delete') { await api('/api/friends/posts/' + id, { method: 'DELETE' }); close(); await loadChat(pid); }
        else { await post(`posts/${id}/report`); STUDY.dialog('Thank you for telling us', `<p>The person who runs Scripture will look at it. If you don\u2019t want to hear from ${name} any more, you can block them.</p><div class="row"><button type="button" data-person="block" data-pid="${pid}" data-name="${name}">Block ${name}</button><button type="button" data-x>Done</button></div>`).onclick = null; }
      } catch (err) { b.disabled = false; if (warn) warn.textContent = err.message; }
    })();
  });
  setInterval(() => { if (chat && !document.hidden && here() && !box.hidden && query().get('chat') === chat.pid && !busy && Date.now() - used < 180e3) loadChat(chat.pid, true).catch(() => {}); }, 4000);
  setInterval(async () => {                              // news in the other chats, where they can be seen
    if (!chat || document.hidden || !here() || busy || Date.now() - used > 180e3 || !$('#frBox .dmSide')?.offsetWidth) return;
    try { const d = await api('/api/friends'); if (!chat || !d.me || !here()) return; data = d; for (const p of d.feed || []) if (p.new) fresh.add(p.id); const f = d.friends.find(x => x.pid === chat.pid); if (f) f.unread = 0; dot(unread()); sideList(); } catch (err) {}
  }, 20000);

  /* ---------- playing a trivia challenge ---------- */
  function drawTrivia(t) {
    if (t.played) {
      box.innerHTML = back() + note() + thingHtml(t).replace(/<a class="btn primary nav"[^>]*>See the answers<\/a>/, '<button type="button" class="primary" data-fr="trivia">New challenge</button>') + `<h3 class="h3">The answers</h3><div class="card"><ol class="frAns">${t.questions.map((q, i) => `<li><b>${esc(q.question)}</b><div>${t.picks[i] === q.answer ? '\u2713 ' : '\u2717 '}${esc(q.choices[q.answer])}</div>${t.picks[i] === q.answer ? '' : `<small>You said: ${esc(q.choices[t.picks[i]] ?? 'nothing')}</small>`}<small><a class="nav" href="${devoUrl(q.reference)}">${esc(q.reference)}</a></small></li>`).join('')}</ol></div>`;
      msg = ''; return;
    }
    const kept = jget('frPicks', 'null');                // left halfway: carry on, rather than see the answers and start over
    game = { t, picks: kept?.id === t.id ? kept.picks : [], picked: null }; question();
  }
  function question() {
    const { t, picks, picked } = game, i = picks.length - (picked === null ? 0 : 1), q = t.questions[i]; if (!q) return finish();
    box.innerHTML = back() + `<div class="meta">${esc(t.title)} \u00b7 Question ${i + 1} of ${t.of}</div><div class="card"><div class="vt" style="font-style:normal">${esc(q.question)}</div><div class="qPick">${q.choices.map((c, n) => `<button type="button" data-pick="${n}"${picked !== null ? ' disabled' : ''}${picked !== null && n === q.answer ? ' class="right"' : n === picked ? ' class="wrong"' : ''}>${esc(c)}</button>`).join('')}</div>
      ${picked !== null ? `<p role="status">${picked === q.answer ? 'Correct!' : 'Not quite.'} See <a class="nav" href="${devoUrl(q.reference)}">${esc(q.reference)}</a></p><button type="button" class="primary" data-fr="nextq">${i + 1 < t.of ? 'Next question' : 'See how you did'}</button>` : ''}</div>`;
  }
  async function finish() {
    box.innerHTML = back() + '<div class="empty">Adding up\u2026</div>';
    try { await post(`things/${game.t.id}/play`, { picks: game.picks }); USAGE.did('challenge'); } catch (err) { if (err.status !== 409) { box.innerHTML = back() + `<div class="card"><p role="alert">${esc(err.message)}</p><button type="button" data-fr="nextq">Try again</button></div>`; return; } }
    localStorage.removeItem('frPicks'); game = null; await load();
  }

  /* ---------- windows: choosing friends and what to send ---------- */
  const TO = { verse: 1, trivia: 1, plan: 1, memory: 1, listen: 1, prayer: 0, group: 0, ask: 1 };
  function picker(group, to, asking, legend = 'Who with?') {
    if (group) return ''; const groups = asking ? [] : data.groups.filter(g => g.status === 'in');
    const one = data.friends.length === 1 && !groups.length;
    return `<fieldset><legend>${asking ? 'Who would you like to ask?' : legend}</legend><div class="frPick">${data.friends.map(f => `<label><input type="checkbox" name="to" value="${f.pid}"${one || to === f.pid ? ' checked' : ''}>${esc(f.name)}</label>`).join('')}${groups.map(g => `<label><input type="checkbox" name="group" value="${g.id}">${ic('people')}${esc(g.title)}</label>`).join('')}</div></fieldset>`;
  }
  const TITLES = { verse: 'Send a verse', trivia: 'Trivia challenge', plan: 'Read a plan together', listen: 'Listen together', prayer: 'Ask for prayer', memory: 'Learn a verse together', group: 'Start a group', ask: 'Ask someone else' };
  const GO = { verse: 'Send', trivia: 'Send the challenge', plan: 'Start', listen: 'Open the room', prayer: 'Share', memory: 'Start', group: 'Start the group', ask: 'Ask' };
  async function open(kind, { group = 0, to = '', ref = '', plan = '', id = 0 } = {}) {
    if (!AC.user) return go('/?tab=friends');
    try { if (!data) data = await api('/api/friends'); } catch (err) { return go('/?tab=friends'); }
    if (!data.me || (!data.friends.length && !group && !(kind === 'group' && data.me))) { msg = data.me ? 'Add a friend first.' : ''; return go('/?tab=friends'); }
    let body = '';
    const verse = label => `<label class="b" for="frRef">${label}</label><input type="text" id="frRef" maxlength="40" placeholder="John 3:16" autocomplete="off" value="${esc(ref)}" required>`;
    const many = /[-;(]/.test(ref);                      // underlined verses, from underline.js: several, or not the KJV's
    if (kind === 'verse') body = (many ? `<p><b>${esc(ref)}</b></p><input type="hidden" id="frRef" value="${esc(ref)}">` : verse('Which verse?')) + picker(group, to, false, 'Who to?') + '<label class="b" for="frNote">Add a note, if you like</label><textarea id="frNote" rows="2" maxlength="200"></textarea>';
    if (kind === 'memory') body = verse('Which verse?') + picker(group, to);
    if (kind === 'prayer') body = `<label class="b" for="frNote">What would you like prayer for?</label><textarea id="frNote" rows="4" maxlength="600" required></textarea>` + (group ? '' : data.groups.some(g => g.status === 'in') ? `<fieldset><legend>Who should see it?</legend><div class="frPick"><label><input type="radio" name="group" value="0" checked>All my friends</label>${data.groups.filter(g => g.status === 'in').map(g => `<label><input type="radio" name="group" value="${g.id}">${esc(g.title)}</label>`).join('')}</div></fieldset>` : `<p class="meta">All your friends will see it${data.friends.length ? `: ${esc(listing(data.friends.slice(0, 5).map(f => f.name)))}${data.friends.length > 5 ? ' and others' : ''}` : ''}.</p>`);
    if (kind === 'group') body = '<label class="b" for="frTitle">What is the group called?</label><input type="text" id="frTitle" maxlength="40" placeholder="Family" autocomplete="off" required>' + (data.friends.length ? picker(0, '', true) : '');
    if (kind === 'ask') body = picker(0, '', true);
    if (kind === 'trivia') { const cats = await (await fetch('/api/trivia/categories')).json(); body = `<label class="b" for="frWhat">Category</label><select id="frWhat">${cats.map(c => `<option value="${esc(c.key)}">${esc(c.label)}</option>`).join('')}</select>` + picker(group, to); }
    if (kind === 'plan') { const all = await STUDY.load(); body = `<label class="b" for="frWhat">Which plan?</label><select id="frWhat">${all.map(p => `<option value="${p.id}"${p.id === plan ? ' selected' : ''}>${esc(p.title)} (${count(p.days.length, 'day')})</option>`).join('')}</select>` + picker(group, to) + '<p class="meta">Everyone in the plan can see how many days the others have done.</p>'; }
    if (kind === 'listen') { if (!books.length) await loadBooks(); const l = lastRead() || { book: 'John', chapter: 1 }; body = `<label class="b" for="frBook">Which chapter?</label><div class="row" style="flex-wrap:nowrap"><select id="frBook">${books.map(b => `<option${b.name === l.book ? ' selected' : ''}>${esc(b.name)}</option>`).join('')}</select><select id="frCh" aria-label="Chapter"></select></div>` + picker(group, to) + '<p class="meta">They get a notification. Each device reads aloud in its own voice, and all start each verse at the same moment.</p>'; }
    const into = STUDY.dialog(kind === 'verse' && /[-;]/.test(ref) ? 'Send verses' : TITLES[kind], `<form id="frForm">${body}<button class="primary">${GO[kind]}</button><div class="warn" role="alert"></div></form>`), form = into.querySelector('form'), err = form.querySelector('.warn'); into.onclick = null;
    if (kind === 'listen') { const fill = n => { const b = books.find(x => x.name === $('#frBook').value); $('#frCh').innerHTML = Array.from({ length: b.chapters }, (_, i) => `<option${i + 1 === n ? ' selected' : ''}>${i + 1}</option>`).join(''); }; fill((lastRead() || { chapter: 1 }).chapter); $('#frBook').onchange = () => fill(1); }
    form.addEventListener('change', e => {               // friends, or one group, not both at once
      if (e.target.type !== 'checkbox' || !e.target.checked) return;
      form.querySelectorAll('.frPick input:checked').forEach(x => { if (x !== e.target && (x.name !== 'to' || e.target.name !== 'to')) x.checked = false; });
    });
    form.addEventListener('submit', async e => {
      e.preventDefault(); if (busy) return; err.textContent = '';
      const people = [...form.querySelectorAll('[name=to]:checked')].map(x => x.value), g = group || +(form.querySelector('[name=group]:checked')?.value || 0), val = s => form.querySelector(s)?.value.trim() || '';
      if (TO[kind] && !people.length && !g) { err.textContent = 'Choose at least one friend.'; return; }
      if (kind === 'listen') NV.wake();                  // inside the tap, so the sound may start later
      busy = true; form.querySelector('button.primary').disabled = true;
      try { await send(kind, { people, g, val, id }); }
      catch (x) { err.textContent = x.message; }
      busy = false; const b = form.querySelector('button.primary'); if (b) b.disabled = false;
    });
  }
  const close = () => $('#stBox')?.close(), reload = (text = '') => { msg = text; if (here()) { shown = ''; return load().then(() => { if (text) window.scrollTo({ top: 0, behavior: 'smooth' }); }); } data = null; };
  async function send(kind, { people, g, val, id }) {
    const to = g ? { group: g } : { to: people }, names = listing(people.map(p => data.friends.find(f => f.pid === p)?.name).filter(Boolean));
    if (kind === 'verse' || kind === 'prayer') {
      const r = await post('send', { kind, ...(kind === 'prayer' ? { group: g } : to), reference: kind !== 'verse' ? '' : $('#frRef').type === 'hidden' ? val('#frRef') : (await STUDY.lookup(val('#frRef'))).reference, note: val('#frNote') });
      USAGE.did(kind === 'verse' ? 'sendverse' : 'askprayer'); close(); const text = r.care || (kind === 'prayer' ? 'Shared. They\u2019ll be praying with you.' : g ? 'Sent to the group.' : `Sent to ${names}.`);
      if (here()) return reload(text); toast(text); data = null; return;
    }
    if (kind === 'listen') { const r = await post('listen', { ...to, book: val('#frBook'), chapter: +val('#frCh') }); close(); enter(r.id); return; }
    if (kind === 'ask') { await post(`things/${id}/ask`, { to: people }); close(); return reload(`You asked ${names}.`); }
    const what = kind === 'memory' ? (await STUDY.lookup(val('#frRef'))) : null;
    const r = await post('things', { kind, ...(kind === 'group' ? { to: people } : to), what: what?.reference || val(kind === 'group' ? '#frTitle' : '#frWhat') });
    if (kind === 'plan') STUDY.begin(val('#frWhat')); if (what) STUDY.learn(what.reference, what.text, what.link);
    USAGE.did({ plan: 'planwith', memory: 'learnwith', group: 'group' }[kind] || 'challenge'); close(); msg = ''; go(`/?tab=friends&${kind === 'group' ? 'group' : 'thing'}=${r.id}`);
  }
  function toast(text) { const t = document.createElement('div'); t.id = 'frToast'; t.setAttribute('role', 'status'); t.className = 'note'; t.style.cssText = 'position:fixed;z-index:60;left:50%;transform:translateX(-50%);bottom:calc(var(--foot) + 20px);border:1px solid var(--line);box-shadow:0 14px 44px rgba(0,0,0,.24);max-width:calc(100vw - 32px)'; t.textContent = text; document.body.append(t); setTimeout(() => t.remove(), 5000); }
  function enter(id) { turnNo++; history.pushState({}, '', '/?tab=friends&listen=' + id); show2(); TOGETHER.join(id); }
  function show2() { stopSpeech(); document.querySelectorAll('main > section').forEach(s => s.hidden = s.id !== 'friends'); box.hidden = true; room.hidden = false; window.scrollTo({ top: 0 }); }

  /* ---------- taps ---------- */
  async function act(work, button) {
    if (busy) return; busy = true; if (button) button.disabled = true;
    try { await work(); } catch (err) { msg = err.message; if (button?.isConnected) button.disabled = false; shown = ''; await load().catch(() => {}); }
    busy = false;
  }
  document.addEventListener('click', e => {
    const b = e.target.closest('[data-fr]'); if (!b || b.disabled) return;
    const what = b.dataset.fr, group = +b.dataset.group || (here() ? +query().get('group') : 0);
    if (what in TITLES) { e.preventDefault(); if ($('#stBox')?.open) $('#stBox').close(); open(what, { group: what === 'ask' ? 0 : group, to: b.dataset.to, ref: b.dataset.ref, plan: b.dataset.plan, id: +b.dataset.id }).catch(err => { msg = err.message; go('/?tab=friends'); }); }
    else if (what === 'again') show();
    else if (what === 'join') enter(b.dataset.id);
    else if (what === 'nextq') { if (game.picked === null) return finish(); game.picked = null; question(); }
    else if (what === 'read') { STUDY.begin(b.dataset.plan); STUDY.next(b.dataset.plan).then(url => go(url || '/?tab=plans')); }
    else if (what === 'practise') STUDY.lookup(b.dataset.ref).then(v => STUDY.memorize(v.reference, v.text, v.link)).catch(() => go('/?tab=memory'));
    else if (what === 'nothanks') { localStorage.removeItem('frInvite'); shown = ''; draw(); }
    else if (what === 'yes') act(async () => { const r = await post('add', { invite: ls('frInvite', '') }).finally(() => localStorage.removeItem('frInvite')); USAGE.did('friend'); if (r.new) USAGE.invite('joined', ls('frInviteBy', '')); await reload(`You and ${r.name} are friends now.`); }, b);
    else if (what === 'newcode') { if (confirm('Change your code and invite link? The old ones stop working.')) act(async () => { await post('code'); await reload('You have a new code.'); }, b); }
    else if (what === 'person') personBox(b.dataset.pid);
    else if (what === 'invite') invite(b);
    else if (what === 'reword') { const ids = Object.keys(INVITES); $('#frWords').value = pick(ids[(ids.indexOf((letter || pick(suits())).id) + 1) % ids.length]).text; $('#frSaid').textContent = ''; }
  });
  /* The message that goes out with an invite link. One is suggested to suit the person, from what this browser knows about
     their reading; they can take another or write their own. `/usage` compares how many friends join from each, so the
     link carries the message's id (m=...). Ids stay the same for good, and a new one needs its name in INVITES in app/usage.py. */
  const INVITES = { grow2: 'I\u2019d love for us to grow in our faith together. Add me as a friend on the Scripture app and come read with me.',
    personal2: 'I\u2019m reading the Bible and thought of you. Want to be friends on the Scripture app and read it with me?',
    step2: 'Want to read one chapter a day with me? It only takes a few minutes. Tap the link to be my friend on the Scripture app.',
    verses2: 'Hey, we can send scripture to each other through the Scripture app. Tap the link to add me as a friend.' };      // new words get a new id, so the old ones keep their own counts
  let letter = null;                                     // { id, text }: the message on screen, kept while the page is redrawn
  function suits() {
    const h = STUDY.habit(), goals = jget('survey', '{}')?.goals || [];
    if (Date.now() - ls('sharedVerse', 0) < 30 * 864e5) return 'verses2';      // shared a verse in the last month
    return h.plan ? 'step2' : h.week >= 3 ? 'personal2' : goals.includes('faith') ? 'grow2' : h.fresh ? 'step2' : 'grow2';
  }
  function pick(id) { letter = { id, text: INVITES[id] }; return letter; }
  box.addEventListener('input', e => { if (e.target.id === 'frWords') (letter || pick(suits())).text = e.target.value; });
  async function invite(b) {
    const say = t => { const s = $('#frSaid'); if (s) s.textContent = t; }, { id, text } = letter || pick(suits()), words = text.trim() || INVITES[id];
    const as = words === INVITES[id] ? id : 'own', sent = () => { USAGE.did('friend'); USAGE.invite('sent', as); }; b.disabled = true;      // their own words are never counted as one of ours
    try {
      const url = b.dataset.url || `${location.origin}/?tab=friends&add=${(await post('invite')).invite}`, link = `${url}&m=${as}`;
      if (navigator.share && /Android|iPhone|iPad|iPod/.test(navigator.userAgent)) {
        try { await navigator.share({ text: words, url: link }); sent(); } catch (err) { if (err.name !== 'AbortError') { b.dataset.url = url; b.textContent = 'Share my link'; say('Your link is ready. Tap again to share it.'); } }      // some phones forget the tap while the link is fetched
      } else { try { await navigator.clipboard.writeText(`${words}\n${link}`); say('Copied. Paste it into a message to your friend.'); } catch (err) { say(link); } sent(); }
    } catch (err) { say(err.message); }
    b.disabled = false;
  }
  function personBox(pid) {
    const f = data.friends.find(x => x.pid === pid); if (!f) return;
    STUDY.dialog(esc(f.name), `<div class="row" style="margin-bottom:14px"><a class="btn nav" href="/?tab=friends&chat=${pid}">Chat</a><button type="button" data-fr="verse" data-to="${pid}">Send a verse</button><button type="button" data-fr="trivia" data-to="${pid}">Trivia challenge</button><button type="button" data-fr="plan" data-to="${pid}">Read a plan</button></div>
      <p class="meta">Removing or blocking ends what you are doing together. Blocking also stops them from adding you again. They aren\u2019t told.</p><div class="row"><button type="button" data-person="remove" data-pid="${pid}" data-name="${esc(f.name)}">Remove friend</button><button type="button" data-person="block" data-pid="${pid}" data-name="${esc(f.name)}">Block</button></div>`).onclick = null;
  }
  document.addEventListener('click', e => {
    const b = e.target.closest('#frBox button, #stBox [data-person]'); if (!b) return; const s = b.dataset;
    if (s.person) {
      if (s.person === 'remove' && !confirm(`Remove ${s.name} from your friends?`)) return;
      if (s.person === 'block' && !confirm(`Block ${s.name}? You won\u2019t see each other here any more.`)) return;
      close(); act(async () => { await post(`people/${s.pid}/${s.person}`); if (/^(block|remove)$/.test(s.person) && query().get('chat') === s.pid) history.replaceState({}, '', '/?tab=friends'); if (s.person === 'accept') USAGE.did('friend'); await reload({ accept: 'You are friends now. Say hello with a verse.', block: `${s.name} is blocked.`, remove: `${s.name} was removed.` }[s.person] || ''); }, b);
    }
    else if (s.cheer) act(async () => { await post('send', { kind: 'cheer', to: [s.pid], note: s.cheer }); USAGE.did('cheer'); await reload(); }, b);
    else if (s.react) act(async () => { await post(`posts/${s.react}/react`); USAGE.did('prayfor'); await reload(); }, b);
    else if (s.unpost) { if (confirm('Delete this for everyone who can see it?')) act(async () => { await api('/api/friends/posts/' + s.unpost, { method: 'DELETE' }); await reload(); }, b); }
    else if (s.out) { if (confirm(`Remove ${s.name} from the group?`)) act(async () => { await api(`/api/friends/things/${s.id}/people/${s.out}`, { method: 'DELETE' }); await reload(); }, b); }
    else if (s.pick && game && game.picked === null) { game.picked = +s.pick; game.picks = [...game.picks, +s.pick]; lset('frPicks', JSON.stringify({ id: game.t.id, picks: game.picks })); question(); box.querySelector('[data-fr=nextq]').focus({ preventScroll: true }); }
    else if (s.thing === 'join') act(async () => {
      const t = [...data.things, ...data.groups].find(x => x.id === +s.id) || await api('/api/friends/things/' + s.id); await post(`things/${s.id}/join`);
      if (s.kind === 'plan') { STUDY.load().then(() => STUDY.begin(t.plan)); USAGE.did('planwith'); } if (s.kind === 'memory') { STUDY.learn(t.verse.reference, t.verse.text, t.verse.link); USAGE.did('learnwith'); }
      if (s.kind === 'group') { USAGE.did('group'); go('/?tab=friends&group=' + s.id); } else await reload('You\u2019re in.');
    }, b);
    else if (s.thing === 'leave') { if (s.sure && !confirm('Leave this?')) return; act(async () => { await post(`things/${s.id}/leave`); if (+query().get('group') === +s.id || +query().get('thing') === +s.id) history.replaceState({}, '', '/?tab=friends'); await reload(); }, b); }
    else if (s.thing === 'delete') { if (confirm('Delete this group and everything shared in it, for everyone?')) act(async () => { await api('/api/friends/things/' + s.id, { method: 'DELETE' }); history.replaceState({}, '', '/?tab=friends'); await reload('The group was deleted.'); }, b); }
  });
  box.addEventListener('submit', async e => {
    e.preventDefault(); const warn = e.target.querySelector('.warn'); warn.textContent = ''; if (busy) return; busy = true;
    try {
      if (e.target.id === 'frSay') await sayIt(warn);
      else if (e.target.id === 'frMe') { await post('me', { name: $('#frName').value.trim(), sharing: $('#frShare').checked }); if (data.me) await reload('Saved.'); else { shown = ''; await load(); } }
      else { const code = $('#frCode').value.trim(); if (!code) throw new Error('Type your friend\u2019s code first.'); const r = await post('add', { code }); USAGE.did('friend'); $('#frCode').value = ''; await reload(r.status === 'friends' ? `You and ${r.name} are friends.` : `We asked ${r.name}. You\u2019ll be friends once they accept.`); }
    } catch (err) { warn.textContent = err.message; }
    busy = false;
  });

  /* ---------- keeping up ---------- */
  function dot(n) {
    document.querySelectorAll('[data-more], #menu a[data-tab=friends] > span').forEach(e => {
      let d = e.querySelector('.frDot'); if (!n) { d?.remove(); return; }
      if (!d) { d = document.createElement('span'); d.className = 'frDot'; const s = e.querySelector('small'); s ? s.before(d) : e.append(d); }
      d.textContent = n > 9 ? '9+' : n; d.setAttribute('aria-label', `${n} new from friends`);
    });
  }
  async function news() { if (AC.user && !here()) try { dot((await api('/api/friends/news')).n); } catch (err) {} }
  let used = Date.now(); for (const ev of ['pointerdown', 'keydown', 'scroll']) window.addEventListener(ev, () => { used = Date.now(); }, { passive: true });
  const look = () => { if (!document.hidden && here() && AC.user && data && !busy && !box.hidden && !chat && !document.querySelector('dialog[open]') && Date.now() - used < 180e3) load(true).catch(() => {}); };
  setInterval(look, 30000); document.addEventListener('visibilitychange', () => { if (document.hidden) return; used = Date.now(); look(); news(); });
  return {
    show, dot,
    leaving() { if (TOGETHER.in() && query().get('listen') !== TOGETHER.in()) TOGETHER.leave(); },      // another page was opened
    ready() {                                            // account.js knows who is signed in, or that someone just did or left
      data = null; if (!AC.user) dot(0);
      if (AC.user && ls('frInvite', '') && !here()) { const t = query().get('tab'); if (t === 'account') return go('/?tab=friends'); }
      if (here()) show(); else news();
    },
  };
})();
