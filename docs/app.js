(() => {
  const main = document.getElementById('main');
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const store = { get(k, d) { try { return JSON.parse(localStorage.getItem('ht:' + k)) ?? d; } catch { return d; } }, set(k, v) { try { localStorage.setItem('ht:' + k, JSON.stringify(v)); } catch {} } };
  const seen = new Set(store.get('seen', [])), kept = new Set(store.get('kept', []));
  const done = new Set(store.get('done', [])), left = i => !done.has(i.id); // played to the end, so never suggested again; seen only means opened
  let lists = store.get('lists', []), ctx = '', from = { hash: '#/', title: 'the edition' }, undo = null, deleted = null; // a playlist is { id, name, ids }; ctx is the playlist being looked at
  const today = new Date(new Date().toDateString());
  // "New" means added since the last day you were here.
  const visits = store.get('visits', []), dayKey = new Date().toLocaleDateString('en-CA');
  if (visits[0] !== dayKey) { visits.unshift(dayKey); store.set('visits', visits.slice(0, 2)); }
  const since = visits[1] || '';
  let items = [], byId = new Map(), editions = [], people = [], stopPeople = () => {};

  const KIND = { video: 'YouTube', short: 'Short', x: 'X', post: 'Article', guide: 'Guide' };
  const local = d => new Date(d + 'T00:00');
  const days = d => Math.round((today - local(d)) / 864e5);
  const n = (x, w) => `${x} ${w}${x === 1 ? '' : 's'}`;
  function age(d) {
    if (!d) return '';
    const a = days(d);
    return a < 1 ? 'today' : a < 2 ? 'yesterday' : a < 14 ? n(a, 'day') + ' ago' : a < 60 ? n(Math.floor(a / 7), 'week') + ' ago' : a < 365 ? n(Math.floor(a / 30.4), 'month') + ' ago' : n(Math.floor(a / 365), 'year') + ' ago';
  }
  const clock = s => { const h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60), x = String(s % 60).padStart(2, '0'); return h ? `${h}:${String(m).padStart(2, '0')}:${x}` : `${m}:${x}`; };
  const isNew = i => since && i.added > since && !seen.has(i.id);
  const plays = i => i.kind === 'video' || i.kind === 'short';
  const link = i => plays(i) ? `href="#/play/${esc(i.id)}${ctx ? '/' + esc(ctx) : ''}"` : `href="${esc(i.url)}" target="_blank" rel="noopener"`;
  const who = i => `<a class="who" href="#/person/${encodeURIComponent(i.who)}">${esc(i.who)}</a>`;
  const meta = i => `<span class="meta">${isNew(i) ? '<span class="new">New</span>, ' : ''}${[done.has(i.id) && 'Watched', KIND[i.kind], age(i.date)].filter(Boolean).join(', ')}</span>`;
  const keep = i => { const name = i.title || i.text.slice(0, 60); return `<button class="keep" type="button" data-keep="${esc(i.id)}" aria-pressed="${kept.has(i.id)}"${plays(i) ? ' aria-expanded="false"' : ''} aria-label="Save ${esc(name)}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M19 21l-7-4-7 4V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z"/></svg></button>`; };
  const pic = (i, c = '', eager) => `<span class="pic ${c}"><img src="${esc(eager ? i.img : i.img.replace('maxres2', 'hq2'))}" alt="" ${eager ? 'fetchpriority="high"' : 'loading="lazy"'} decoding="async">${i.sec ? `<span class="len">${clock(i.sec)}</span>` : ''}</span>`;
  const cls = (i, c) => `item ${c}${seen.has(i.id) ? ' seen' : ''}`;

  function row(i, tag = 'h3') {
    if (plays(i)) return `<li class="${cls(i, 'video')}" data-id="${esc(i.id)}">${pic(i)}<div><${tag} class="t"><a class="open" ${link(i)}>${esc(i.title)}</a></${tag}>${who(i)}<div class="foot">${meta(i)}${keep(i)}</div></div></li>`;
    if (i.kind === 'x') return `<li class="${cls(i, 'words' + (i.text.length > 260 ? ' long' : ''))}" data-id="${esc(i.id)}">${who(i)}<p class="say"><a class="open" ${link(i)}>${esc(i.text.replace(/\n{2,}/g, '\n'))}</a></p><div class="foot">${meta(i)}${keep(i)}</div></li>`;
    return `<li class="${cls(i, 'words')}" data-id="${esc(i.id)}">${who(i)}<${tag} class="t"><a class="open" ${link(i)}>${esc(i.title)}</a></${tag}>${i.text ? `<p class="ex">${esc(i.text)}</p>` : ''}<div class="foot">${meta(i)}${keep(i)}</div></li>`;
  }
  const strip = L => `<ul class="strip">${L.map(i => `<li class="${cls(i, '')}" data-id="${esc(i.id)}">${pic(i, 'tall')}<h3 class="t"><a class="open" ${link(i)}>${esc(i.title)}</a></h3>${who(i)}</li>`).join('')}</ul>`;
  const everyone = title => `<section class="everyone"><h2>${title}</h2><div class="crowd"><ol class="names">${people.map(p => `<li data-p="${esc(p)}"><a href="#/person/${encodeURIComponent(p)}">${esc(p)}</a></li>`).join('')}</ol><div class="tray" aria-hidden="true"></div></div></section>`;

  function lightNames() {
    stopPeople();
    const box = main.querySelector('.names'); if (!box) return;
    const tray = main.querySelector('.tray'), lis = [...box.children]; let lit, queued = false;
    const light = li => {
      if (li === lit) return;
      lit && lit.classList.remove('lit'); (lit = li).classList.add('lit');
      const all = items.filter(i => i.who === li.dataset.p), L = [...all.filter(left), ...all.filter(i => !left(i))].slice(0, 3);
      tray.innerHTML = `<ul>${L.map(i => `<li>${i.img ? pic(i, i.kind === 'video' ? 'wide' : '') : `<span class="quote"><span>${i.title ? `<b>${esc(i.title)}</b>` : ''}${esc(i.text)}</span></span>`}${i.img ? `<p class="cap">${esc(i.title)}</p>` : ''}<p class="meta">${KIND[i.kind]}${i.date ? ', ' + age(i.date) : ''}</p></li>`).join('')}</ul>`;
    };
    const scroll = () => {
      queued = false;
      const r = box.getBoundingClientRect(), h = innerHeight, start = Math.min(h * .7, r.top + scrollY), left = document.documentElement.scrollHeight - h - scrollY, end = Math.max(h * .55, r.bottom - left);
      if (r.top > h * 1.5 || r.bottom < -h) return;
      const p = Math.min(.999, Math.max(0, (start - r.top) / (r.height + start - end)));
      light(lis[Math.floor(p * lis.length)]);
    };
    const on = () => { if (!queued) { queued = true; requestAnimationFrame(scroll); } };
    const point = e => { const li = e.target.closest('li'); if (li && (e.type === 'focusin' || matchMedia('(hover:hover)').matches)) light(li); };
    addEventListener('scroll', on, { passive: true }); addEventListener('resize', on);
    box.addEventListener('pointermove', point); box.addEventListener('focusin', point);
    light(lis[0]); scroll();
    stopPeople = () => { removeEventListener('scroll', on); removeEventListener('resize', on); stopPeople = () => {}; };
  }

  const saveKept = () => store.set('kept', [...kept]), saveLists = () => store.set('lists', lists);
  const videosOf = l => l.ids.map(x => byId.get(x)).filter(Boolean);
  const total = L => { const m = Math.round(L.reduce((a, i) => a + (i.sec || 0), 0) / 60), h = Math.floor(m / 60); return n(L.length, 'video') + (m ? ', ' + [h && `${h} hr`, m % 60 && `${m % 60} min`].filter(Boolean).join(' ') : ''); };
  const newList = label => `<form class="new-list"><input name="name" aria-label="Name of the new playlist" placeholder="New playlist" maxlength="60" autocomplete="off" required><button class="go">${label}</button></form>`;
  function makeList(name, ids) {
    name = name.trim().slice(0, 60); if (!name) return null;
    let l = lists.find(x => x.name.toLowerCase() === name.toLowerCase());
    if (!l) { l = { id: Date.now().toString(36), name, ids: [] }; lists.push(l); navigator.storage?.persist?.().catch(() => {}); }
    l.ids = [...new Set([...l.ids, ...ids])]; ids.forEach(x => kept.add(x)); saveLists(); saveKept();
    return l;
  }
  // Opens under the video itself, so nothing covers the feed.
  const chooser = id => { const inAny = lists.some(l => l.ids.includes(id)); return `<p class="meta" role="status">Saved. ${lists.length ? 'Add it to a playlist:' : 'Name a playlist to put it in one.'}</p>${lists.length ? `<div class="chips">${lists.map(l => `<button class="chip" type="button" data-in="${esc(l.id)}" aria-pressed="${l.ids.includes(id)}">${esc(l.name)}</button>`).join('')}</div>` : ''}${newList('Create')}<button class="text-link" type="button" data-unsave>Remove from Saved${inAny ? ' and playlists' : ''}</button>`; };
  function closeChooser() { const c = main.querySelector('.choose'); if (!c) return; c.closest('[data-id]').querySelector('.keep').setAttribute('aria-expanded', 'false'); c.remove(); }
  function openChooser(button) {
    const box = button.closest('[data-id]'), c = document.createElement('div');
    c.className = 'choose'; c.innerHTML = chooser(box.dataset.id);
    box.matches('li.video') ? box.append(c) : button.closest('.foot').after(c);
    button.setAttribute('aria-expanded', 'true');
  }

  const doneLabel = id => done.has(id) ? 'Mark as not watched' : 'Mark as watched';
  function setDone(id, on) {
    store.get('done', []).forEach(x => done.add(x)); on ? done.add(id) : done.delete(id); store.set('done', [...done]);
    const box = main.querySelector('.stage'); if (box?.dataset.id !== id) return;
    box.querySelector('[data-done]').textContent = doneLabel(id); box.querySelector('.foot .meta').outerHTML = meta(byId.get(id));
  }
  // The YouTube player reports where it is. Reaching the last 5% (at most the last 30 seconds) counts as watched.
  let stopFollowing = () => {};
  function follow() {
    stopFollowing(); const frame = main.querySelector('.player iframe'); if (!frame) return;
    let id = main.querySelector('.stage').dataset.id, length = 0, ended = false, heard = false;
    const hello = () => { if (!heard) frame.contentWindow?.postMessage(JSON.stringify({ event: 'listening', id: 1, channel: 'widget' }), '*'); }; // repeated until answered; the frame's load event can come long after playback starts
    const on = e => {
      if (e.source !== frame.contentWindow || e.origin !== 'https://www.youtube-nocookie.com') return;
      let d; try { d = JSON.parse(e.data); } catch { return; }
      const t = d?.info; if (!t || typeof t !== 'object') return; heard = true;
      const now = t.videoData?.video_id; if (now && now !== id) { id = now; length = 0; ended = false; } // another video picked inside the player
      if (t.duration > 0) length = t.duration;
      if (typeof t.currentTime !== 'number' && t.playerState !== 0) return;
      const end = t.playerState === 0 || (length > 0 && t.currentTime >= length - Math.min(30, length * .05));
      if (end && !ended && byId.has(id) && !done.has(id)) setDone(id, true);
      ended = end; // only arriving at the end counts, so "Mark as not watched" sticks
    };
    addEventListener('message', on); frame.addEventListener('load', () => { heard = false; }); const timer = setInterval(hello, 500);
    stopFollowing = () => { removeEventListener('message', on); clearInterval(timer); stopFollowing = () => {}; };
  }

  // Every refresh deals the same catalog in a new order. New things come first, things already watched or just shown come last,
  // and people take turns, so someone with hundreds of videos does not crowd out the rest.
  const shuffle = L => { const a = [...L]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  let justShown = new Set(store.get('shown', [])), mix = null, decks = {};
  function deal(L) {
    const rank = i => isNew(i) ? 0 : seen.has(i.id) || justShown.has(i.id) ? 2 : 1;
    return [0, 1, 2].flatMap(r => {
      const by = new Map(), out = []; shuffle(L.filter(i => rank(i) === r)).forEach(i => by.has(i.who) ? by.get(i.who).push(i) : by.set(i.who, [i]));
      while (by.size) for (const p of shuffle([...by.keys()])) { out.push(by.get(p).pop()); if (!by.get(p).length) by.delete(p); }
      return out;
    });
  }
  function remix() {
    const used = new Set(), take = (L, k, skip) => {
      const d = deal(L.filter(i => !used.has(i.id) && i.who !== skip)), fresh = d.filter(isNew).slice(0, Math.ceil(k / 2)), out = [...fresh, ...d.filter(i => !isNew(i))].slice(0, k);
      out.forEach(i => used.add(i.id)); return out;
    };
    const full = items.filter(i => i.kind === 'video' && left(i) && i.img && (i.sec ? i.sec >= 240 : days(i.date) < 60)), [lead] = take(full.filter(i => i.img.includes('maxres2')), 1);
    const x = take(items.filter(i => i.kind === 'x'), 3), posts = take(items.filter(i => i.kind === 'post' && i.text), 2), tip = take(items.filter(i => i.kind === 'guide'), 1), ids = L => L.map(i => i.id);
    const short = items.filter(i => i.kind === 'short' && left(i) && i.img), shorts = take(short, 8), watch = take(full, 6, lead?.who), shown = [...used];
    // The second helping fills the gaps when something is watched to the end before the next refresh.
    decks = {}; mix = { date: editions[0].date, lead: lead?.id, shorts: ids([...shorts, ...take(short, 8)]), read: ids([x[0], posts[0], x[1], posts[1], x[2], ...tip].filter(Boolean)), watch: ids([...watch, ...take(full, 6, lead?.who)]) };
    justShown = new Set([...shown, ...justShown].slice(0, 66)); store.set('shown', [...justShown]); // about three refreshes
  }
  const deck = (k, L) => decks[k] ??= deal(L);

  const long = d => local(d).toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' });
  const views = {
    ''(date) {
      const e = editions.find(x => x.date === date) || mix || editions[0], pick = L => L.map(x => byId.get(x)).filter(i => i && left(i)), shorts = pick(e.shorts).slice(0, 8), [lead, ...watch] = pick([e.lead, ...e.watch]).slice(0, 7), older = editions[(e === mix ? 0 : editions.indexOf(e)) + 1];
      return `<h1 class="date">${long(e.date)}</h1>
        ${lead ? `<article class="${cls(lead, 'lead')}" data-id="${esc(lead.id)}">${pic(lead, '', true)}<div><h2 class="t"><a class="open" ${link(lead)}>${esc(lead.title)}</a></h2>${who(lead)}<div class="foot">${meta(lead)}${keep(lead)}</div></div></article>` : ''}
        ${shorts.length ? `<section><h2>Shorts</h2>${strip(shorts)}</section>` : ''}
        <div class="two"><section><h2>Read</h2><ul class="list">${pick(e.read).map(i => row(i)).join('')}</ul></section>
        ${watch.length ? `<section><h2>Watch</h2><ul class="list">${watch.map(i => row(i)).join('')}</ul></section>` : ''}</div>
        ${everyone('Everyone')}
        <div class="end"><p class="say-end">${e === mix ? 'That is this mix.' : `That is everything for ${e === editions[0] ? 'today' : long(e.date).split(',')[0]}.`}</p>${date ? '' : '<p><button class="go" type="button" data-remix>Show me another mix</button></p>'}${e === mix ? `<p><a class="text-link" href="#/edition/${e.date}">See the edition for ${long(e.date)}</a></p>` : ''}${older ? `<p><a class="text-link" href="#/edition/${older.date}">Read ${long(older.date)}</a></p>` : ''}</div>`;
    },
    watch(k = '') { return page('Watch', [['', 'Everything'], ['long', 'Long'], ['short', 'Shorts']], k, deck('watch' + k, items.filter(i => plays(i) && (!k || (k === 'short') === (i.kind === 'short')))).filter(left)); },
    read(k = '') { return page('Read', [['', 'Everything'], ['x', 'X posts'], ['post', 'Articles'], ['guide', 'Guide']], k, deck('read' + k, items.filter(i => !plays(i) && (!k || i.kind === k)))); },
    people() { return everyone('People').replace(/h2>/g, 'h1>').replace('class="everyone"', 'class="everyone" style="margin-top:0"'); },
    person(p, k) {
      const all = items.filter(i => i.who === p), tabs = [['video', 'Long'], ['short', 'Shorts'], ['x', 'X posts'], ['post', 'Articles']].filter(([x]) => all.some(i => i.kind === x));
      return page(p, tabs.length > 1 ? [['', 'Everything'], ...tabs] : null, k, all.filter(i => !k || i.kind === k), 'person/' + encodeURIComponent(p)).replaceAll(who({ who: p }), '');
    },
    kept() {
      const L = [...kept].reverse().map(x => byId.get(x)).filter(Boolean), gone = undo;
      return `<h1>Saved</h1>${gone ? `<p class="note" role="status">Deleted ${esc(gone.list.name)}. Its videos are still saved. <button class="text-link" type="button" data-undo>Undo</button></p>` : ''}
        <section class="first"><h2>Playlists</h2>${lists.length ? `<ul class="list cols">${lists.map(l => { const V = videosOf(l), c = V.find(i => i.kind === 'video') || V[0]; return `<li class="item video">${c ? pic({ ...c, sec: 0 }) : '<span class="pic"></span>'}<div><h3 class="t"><a class="open" href="#/list/${esc(l.id)}">${esc(l.name)}</a></h3><span class="meta">${total(V)}</span></div></li>`; }).join('')}</ul>` : '<p class="hint">Group videos you want to watch together. Name one here, or press the bookmark on any video.</p>'}${newList('Create')}</section>
        <section><h2>Everything saved</h2>${L.length ? block(L, 'h3') : '<p class="hint">Nothing saved yet. Press the bookmark on anything and it waits for you here, in this browser.</p>'}</section>`;
    },
    list(id) {
      const l = lists.find(x => x.id === id); if (!l) return lost();
      ctx = id; const V = videosOf(l), next = V.find(i => !seen.has(i.id)), some = V.some(i => seen.has(i.id));
      return `<a class="back" href="#/kept">Back to Saved</a><div class="head"><h1>${esc(l.name)}</h1><p class="meta" data-total>${total(V)}</p>
        <div class="acts">${V.length ? `<a class="go" href="#/play/${esc((next || V[0]).id)}/${esc(id)}">${!next ? 'Play again' : some ? 'Continue' : 'Play'}</a><button class="text-link" type="button" data-share>Copy link</button>` : ''}<button class="text-link" type="button" data-rename>Rename</button><button class="text-link" type="button" data-delete>Delete</button></div></div>
        ${V.length ? block(V, 'h2') : '<p class="wait">No videos in it yet. Press the bookmark on any video, then choose this playlist.</p>'}`;
    },
    shared(name, ids = '') {
      const V = ids.split(',').map(x => byId.get(x)).filter(i => i && plays(i)); if (!name || !V.length) return lost();
      const mine = lists.find(l => l.name.toLowerCase() === name.toLowerCase());
      return `<div class="head"><h1>${esc(name)}</h1><p class="meta">${total(V)}</p><div class="acts"><button class="go" type="button" data-take>${mine ? 'Add to my playlist' : 'Save this playlist'}</button></div></div>${block(V, 'h2')}`;
    },
    play(id, listId) {
      const i = byId.get(id); if (!i) return lost();
      const mine = lists.find(l => l.id === listId && l.ids.includes(id)), person = !mine && from.hash.startsWith('#/person/') && i.who;
      if (mine) ctx = listId;
      seen.add(id); store.set('seen', [...seen].slice(-3000));
      const s = i.kind === 'short', e = [mix, ...editions].filter(Boolean).find(x => (s ? x.shorts : [x.lead, ...x.watch]).includes(id)) || mix || editions[0], L = mine ? videosOf(mine) : person ? items.filter(x => x.who === person && x.kind === i.kind) : (s ? e.shorts : [e.lead, ...e.watch]).map(x => byId.get(x)).filter(Boolean), at = L.indexOf(i), next = mine ? L[at + 1] : L.slice(at + 1).find(left), prev = L[at - 1];
      const after = mine ? L.slice(at + 1, at + 5) : (person ? L.slice(at + 1) : L).filter(x => x !== i && left(x)).slice(0, 4), back = mine ? { hash: '#/list/' + mine.id, title: mine.name } : from, step = x => `href="#/play/${esc(x.id)}${mine ? '/' + esc(mine.id) : ''}"`;
      return `<a class="back" href="${esc(back.hash)}">Back to ${esc(back.title)}</a><article class="stage${s ? ' short' : ''}" data-id="${esc(id)}"><div class="player"><iframe src="https://www.youtube-nocookie.com/embed/${esc(id)}?autoplay=1&rel=0&playsinline=1&enablejsapi=1&origin=${encodeURIComponent(location.origin)}" title="${esc(i.title)}" allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowfullscreen referrerpolicy="strict-origin-when-cross-origin"></iframe></div>
        <h1>${esc(i.title)}</h1>${who(i)}<div class="foot">${meta(i)}<a class="text-link meta" href="${esc(i.url)}" target="_blank" rel="noopener">Open on YouTube</a><button class="text-link meta" type="button" data-done>${doneLabel(id)}</button>${keep(i)}</div>
        ${s || mine ? `<div class="step">${prev ? `<a class="go" ${step(prev)}>Previous</a>` : '<span></span>'}${next ? `<a class="go" ${step(next)}>Next</a>` : ''}</div>` : ''}</article>
        ${(s && !mine) || !after.length ? '' : `<section><h2>${mine ? `Next in ${esc(mine.name)}` : person ? `More from ${esc(person)}` : 'Next to watch'}</h2><ul class="list cols">${after.map(x => row(x)).join('')}</ul></section>`}`;
    }
  };
  views.edition = views[''];
  const lost = () => `<h1 class="t" style="font-size:var(--t-section)">That is not here</h1><p class="wait">It may have been a mistyped link. <a class="text-link" href="#/">Go to today’s edition</a></p>`;
  let rest = [];
  const STEP = 30;
  const depth = {}; // how far each page was opened with Show more, so going back lands in the same place
  function block(L, tag) {
    const at = depth[location.hash] || STEP; rest = L.slice(at);
    return `<ul class="list cols" data-tag="${tag}" data-more>${L.slice(0, at).map(i => row(i, tag)).join('')}</ul>${rest.length ? '<button class="go more" type="button">Show more</button>' : ''}`;
  }
  function page(title, tabs, on = '', L, base = location.hash.split('/')[1]) {
    return `<h1>${esc(title)}</h1>${tabs ? `<nav class="pick" aria-label="Show">${tabs.map(([k, t]) => `<a href="#/${base}${k ? '/' + k : ''}"${k === (on || '') ? ' aria-current="page"' : ''}>${t}</a>`).join('')}</nav>` : ''}${L.length ? block(L, 'h2') : base === 'watch' ? '<p class="wait">You have watched everything here. It all stays on each person’s page under <a class="text-link" href="#/people">People</a>, and new videos are added every morning.</p>' : lost()}`;
  }

  const spots = {}; let current = null;
  function show() {
    if (location.hash === '#main') return main.focus();
    if (current !== null) spots[current] = scrollY;
    const [, name = '', ...args] = location.hash.split('/'), view = Object.hasOwn(views, name) ? views[name] : lost;
    const values = args.map(x => { try { return decodeURIComponent(x); } catch { return ''; } });
    stopPeople(); ctx = ''; rest = []; main.innerHTML = view(...values); undo = null; current = location.hash; follow();
    document.querySelectorAll('.top nav a').forEach(a => a.getAttribute('href') === '#/' + (name === 'list' || name === 'shared' ? 'kept' : name) ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current'));
    const h = main.querySelector('h1'); document.title = name && h ? `${h.textContent} | HackerTube` : 'HackerTube';
    if (name !== 'play') from = { hash: current || '#/', title: !name || !h ? 'the edition' : name === 'edition' ? 'that edition' : h.textContent };
    scrollTo(0, name === 'play' ? 0 : spots[current] || 0); lightNames();
  }
  addEventListener('hashchange', () => { show(); main.focus({ preventScroll: true }); });
  history.scrollRestoration = 'manual';
  main.addEventListener('click', async e => {
    const hit = q => e.target.closest(q), id = hit('[data-id]')?.dataset.id, listId = location.hash.split('/')[2], l = lists.find(x => x.id === listId);
    const k = hit('[data-keep]');
    if (k) {
      const x = k.dataset.keep, video = plays(byId.get(x)), open = k.getAttribute('aria-expanded') === 'true';
      if (!video) { kept.has(x) ? kept.delete(x) : kept.add(x); saveKept(); k.setAttribute('aria-pressed', kept.has(x)); return; }
      closeChooser(); if (open) return;
      if (!kept.has(x)) { kept.add(x); saveKept(); k.setAttribute('aria-pressed', 'true'); }
      return openChooser(k);
    }
    const chip = hit('[data-in]');
    if (chip) { const x = lists.find(y => y.id === chip.dataset.in), on = !x.ids.includes(id); x.ids = on ? [...x.ids, id] : x.ids.filter(y => y !== id); saveLists(); chip.setAttribute('aria-pressed', on); hit('.choose').querySelector('[data-unsave]').textContent = 'Remove from Saved' + (lists.some(y => y.ids.includes(id)) ? ' and playlists' : ''); return retotal(); }
    if (hit('[data-unsave]')) { const b = hit('[data-id]').querySelector('.keep'); kept.delete(id); lists.forEach(x => { x.ids = x.ids.filter(y => y !== id); }); saveKept(); saveLists(); closeChooser(); b.setAttribute('aria-pressed', 'false'); b.focus({ preventScroll: true }); return retotal(); }
    if (hit('[data-done]')) return setDone(id, !done.has(id));
    if (hit('[data-share]')) {
      const b = hit('[data-share]'), url = `${location.origin}${location.pathname}#/shared/${encodeURIComponent(l.name)}/${l.ids.join(',')}`;
      try { await navigator.clipboard.writeText(url); b.textContent = 'Link copied'; setTimeout(() => { b.textContent = 'Copy link'; }, 2000); }
      catch { b.outerHTML = `<input class="link" readonly aria-label="Link to this playlist" value="${esc(url)}">`; main.querySelector('.link').select(); }
      return;
    }
    if (hit('[data-rename]')) { const h = main.querySelector('.head h1'); if (!h) return; h.outerHTML = `<form class="new-list" data-renaming><input name="name" aria-label="Playlist name" maxlength="60" autocomplete="off" required value="${esc(l.name)}"><button class="go">Save</button></form>`; main.querySelector('[data-renaming] input').select(); return; }
    if (hit('[data-delete]')) { undo = deleted = { list: l, at: lists.indexOf(l) }; lists = lists.filter(x => x !== l); saveLists(); location.hash = '#/kept'; return; }
    if (hit('[data-undo]')) { lists.splice(deleted.at, 0, deleted.list); saveLists(); return show(); }
    if (hit('[data-take]')) { const [, , name, ids] = location.hash.split('/'); location.hash = '#/list/' + makeList(decodeURIComponent(name), decodeURIComponent(ids).split(',').filter(x => byId.has(x))).id; return; }
    if (hit('[data-remix]')) { remix(); delete spots['']; delete spots['#/']; current = null; show(); return main.focus({ preventScroll: true }); }
    if (hit('.more')) { const next = rest.splice(0, STEP), ul = main.querySelector('[data-more]'), at = ul.children.length; ul.insertAdjacentHTML('beforeend', next.map(i => row(i, ul.dataset.tag)).join('')); depth[location.hash] = ul.children.length; ul.children[at].querySelector('.open').focus({ preventScroll: true }); if (!rest.length) hit('.more').remove(); return; }
    const o = hit('.open[target]'); if (o) { seen.add(id); store.set('seen', [...seen].slice(-3000)); o.closest('[data-id]').classList.add('seen'); }
  });
  function retotal() { const t = main.querySelector('[data-total]'), l = lists.find(x => x.id === location.hash.split('/')[2]); if (t && l) t.textContent = total(videosOf(l)); }
  main.addEventListener('submit', e => {
    e.preventDefault();
    const f = e.target, name = f.elements.name.value.trim(), box = f.closest('.choose'); if (!name) return;
    if (f.matches('[data-renaming]')) { const l = lists.find(x => x.id === location.hash.split('/')[2]); l.name = name; saveLists(); return show(); }
    const l = makeList(name, box ? [f.closest('[data-id]').dataset.id] : []);
    if (box) { box.innerHTML = chooser(box.closest('[data-id]').dataset.id); box.querySelector(`[data-in="${l.id}"]`).focus({ preventScroll: true }); } else location.hash = '#/list/' + l.id;
  });
  // Another tab changed something: use its version, so neither tab overwrites the other.
  addEventListener('storage', e => { if (e.key === 'ht:lists') lists = store.get('lists', []); if (e.key === 'ht:kept') { kept.clear(); store.get('kept', []).forEach(x => kept.add(x)); } if (e.key === 'ht:done') { done.clear(); store.get('done', []).forEach(x => done.add(x)); } });

  fetch('data/feed.json', { cache: 'no-cache' }).then(r => { if (!r.ok) throw Error(r.status); return r.json(); }).then(d => {
    items = d.items; editions = d.editions; byId = new Map(items.map(i => [i.id, i])); people = [...new Set(items.filter(i => i.kind !== 'guide').map(i => i.who))]; if (items.some(i => i.kind === 'guide')) people.push('Best practices guide');
    remix(); // every load, so a refresh always looks different; the edition as made is linked at the end of the page
    show();
  }).catch(() => { main.innerHTML = '<h1 class="t" style="font-size:var(--t-section)">The edition did not load</h1><p class="wait">Check your connection, then <a class="text-link" href="" onclick="location.reload();return false">try again</a>.</p>'; });
})();
