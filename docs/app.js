(() => {
  const main = document.getElementById('main');
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const store = { get(k, d) { try { return JSON.parse(localStorage.getItem('ht:' + k)) ?? d; } catch { return d; } }, set(k, v) { try { localStorage.setItem('ht:' + k, JSON.stringify(v)); } catch {} } };
  const seen = new Set(store.get('seen', [])), kept = new Set(store.get('kept', []));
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
  const link = i => plays(i) ? `href="#/play/${esc(i.id)}"` : `href="${esc(i.url)}" target="_blank" rel="noopener"`;
  const who = i => `<a class="who" href="#/person/${encodeURIComponent(i.who)}">${esc(i.who)}</a>`;
  const meta = i => `<span class="meta">${isNew(i) ? '<span class="new">New</span>, ' : ''}${[KIND[i.kind], age(i.date)].filter(Boolean).join(', ')}</span>`;
  const keep = i => { const name = i.title || i.text.slice(0, 60); return `<button class="keep" type="button" data-keep="${esc(i.id)}" aria-pressed="${kept.has(i.id)}" aria-label="Keep ${esc(name)}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M19 21l-7-4-7 4V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z"/></svg></button>`; };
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
      const L = items.filter(i => i.who === li.dataset.p).slice(0, 3);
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

  const long = d => local(d).toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' });
  const views = {
    ''(date) {
      const e = editions.find(x => x.date === date) || editions[0], pick = L => L.map(x => byId.get(x)).filter(Boolean), lead = byId.get(e.lead), older = editions[editions.indexOf(e) + 1];
      return `<h1 class="date">${long(e.date)}</h1>
        <article class="${cls(lead, 'lead')}" data-id="${esc(lead.id)}">${pic(lead, '', true)}<div><h2 class="t"><a class="open" ${link(lead)}>${esc(lead.title)}</a></h2>${who(lead)}<div class="foot">${meta(lead)}${keep(lead)}</div></div></article>
        <section><h2>Shorts</h2>${strip(pick(e.shorts))}</section>
        <div class="two"><section><h2>Read</h2><ul class="list">${pick(e.read).map(i => row(i)).join('')}</ul></section>
        <section><h2>Watch</h2><ul class="list">${pick(e.watch).map(i => row(i)).join('')}</ul></section></div>
        ${everyone('Everyone')}
        <div class="end"><p class="say-end">That is everything for ${e === editions[0] ? 'today' : long(e.date).split(',')[0]}.</p>${older ? `<p><a class="text-link" href="#/edition/${older.date}">Read ${long(older.date)}</a></p>` : ''}</div>`;
    },
    watch(k) { return page('Watch', [['', 'Everything'], ['long', 'Long'], ['short', 'Shorts']], k, items.filter(i => plays(i) && (!k || (k === 'short') === (i.kind === 'short')))); },
    read(k) { return page('Read', [['', 'Everything'], ['x', 'X posts'], ['post', 'Articles'], ['guide', 'Guide']], k, items.filter(i => !plays(i) && (!k || i.kind === k))); },
    people() { return everyone('People').replace(/h2>/g, 'h1>').replace('class="everyone"', 'class="everyone" style="margin-top:0"'); },
    person(p) { return page(p, null, '', items.filter(i => i.who === p)).replaceAll(who({ who: p }), ''); },
    kept() { const L = items.filter(i => kept.has(i.id)); return L.length ? page('Kept', null, '', L) : `<h1 class="t" style="font-size:var(--t-section)">Kept</h1><p class="wait">Nothing kept yet. Press the bookmark on anything and it waits for you here, in this browser.</p>`; },
    play(id) {
      const i = byId.get(id); if (!i) return lost();
      seen.add(id); store.set('seen', [...seen].slice(-3000));
      const s = i.kind === 'short', e = editions.find(x => (s ? x.shorts : [x.lead, ...x.watch]).includes(id)) || editions[0], L = (s ? e.shorts : [e.lead, ...e.watch]).map(x => byId.get(x)).filter(Boolean), at = L.indexOf(i), next = L[at + 1], prev = L[at - 1];
      return `<a class="back" href="#/">Back to the edition</a><article class="stage${s ? ' short' : ''}"><div class="player"><iframe src="https://www.youtube-nocookie.com/embed/${esc(id)}?autoplay=1&rel=0&playsinline=1" title="${esc(i.title)}" allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowfullscreen referrerpolicy="strict-origin-when-cross-origin"></iframe></div>
        <h1>${esc(i.title)}</h1>${who(i)}<div class="foot">${meta(i)}<a class="text-link meta" href="${esc(i.url)}" target="_blank" rel="noopener">Open on YouTube</a>${keep(i)}</div>
        ${s ? `<div class="step">${prev ? `<a class="go" href="#/play/${esc(prev.id)}">Previous</a>` : '<span></span>'}${next ? `<a class="go" href="#/play/${esc(next.id)}">Next</a>` : ''}</div>` : ''}</article>
        ${s ? '' : `<section><h2>Next to watch</h2><ul class="list cols">${L.filter(x => x !== i).slice(0, 4).map(x => row(x)).join('')}</ul></section>`}`;
    }
  };
  views.edition = views[''];
  const lost = () => `<h1 class="t" style="font-size:var(--t-section)">That is not here</h1><p class="wait">It may have been a mistyped link. <a class="text-link" href="#/">Go to today’s edition</a></p>`;
  let rest = [];
  const STEP = 30;
  function page(title, tabs, on = '', L) {
    rest = L.slice(STEP);
    const base = location.hash.split('/')[1];
    return `<h1>${esc(title)}</h1>${tabs ? `<nav class="pick" aria-label="Show">${tabs.map(([k, t]) => `<a href="#/${base}${k ? '/' + k : ''}"${k === (on || '') ? ' aria-current="page"' : ''}>${t}</a>`).join('')}</nav>` : ''}${L.length ? `<ul class="list cols">${L.slice(0, STEP).map(i => row(i, 'h2')).join('')}</ul>` : lost()}${rest.length ? '<button class="go more" type="button">Show more</button>' : ''}`;
  }

  const spots = {}; let current = null;
  function show() {
    if (location.hash === '#main') return main.focus();
    if (current !== null) spots[current] = scrollY;
    const [, name = '', arg = ''] = location.hash.split('/'), view = Object.hasOwn(views, name) ? views[name] : lost;
    let value = ''; try { value = decodeURIComponent(arg); } catch {}
    stopPeople(); main.innerHTML = view(value); current = location.hash;
    document.querySelectorAll('.top nav a').forEach(a => a.getAttribute('href') === '#/' + name ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current'));
    const h = main.querySelector('h1'); document.title = name && h ? `${h.textContent} | HackerTube` : 'HackerTube';
    scrollTo(0, name === 'play' ? 0 : spots[current] || 0); lightNames();
  }
  addEventListener('hashchange', () => { show(); main.focus({ preventScroll: true }); });
  history.scrollRestoration = 'manual';
  main.addEventListener('click', e => {
    const k = e.target.closest('[data-keep]');
    if (k) { const id = k.dataset.keep, on = !kept.has(id); on ? kept.add(id) : kept.delete(id); store.set('kept', [...kept]); k.setAttribute('aria-pressed', on); return; }
    if (e.target.closest('.more')) { const next = rest.splice(0, STEP), ul = main.querySelector('.list'), at = ul.children.length; ul.insertAdjacentHTML('beforeend', next.map(i => row(i, 'h2')).join('')); ul.children[at].querySelector('.open').focus({ preventScroll: true }); if (!rest.length) e.target.closest('.more').remove(); return; }
    const o = e.target.closest('.open[target]'); if (o) { const li = o.closest('[data-id]'); seen.add(li.dataset.id); store.set('seen', [...seen].slice(-3000)); li.classList.add('seen'); }
  });

  fetch('data/feed.json', { cache: 'no-cache' }).then(r => { if (!r.ok) throw Error(r.status); return r.json(); }).then(d => {
    items = d.items; editions = d.editions; byId = new Map(items.map(i => [i.id, i])); people = [...new Set(items.filter(i => i.kind !== 'guide').map(i => i.who))]; if (items.some(i => i.kind === 'guide')) people.push('Best practices guide');
    show();
  }).catch(() => { main.innerHTML = '<h1 class="t" style="font-size:var(--t-section)">The edition did not load</h1><p class="wait">Check your connection, then <a class="text-link" href="" onclick="location.reload();return false">try again</a>.</p>'; });
})();
