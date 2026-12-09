/* Fluffle dashboard (admin.html): for owners and managers, on a phone or a laptop.
   today  every branch right now: sales so far, queue, kitchen, low stock, open orders
   sales  any date range: totals, by day, busy hours, branches, how people ordered and paid,
          best sellers, and a spreadsheet download
   menu   add and edit items with photos; per branch: hide an item or mark it sold out
   stock  counts per branch: each sale takes one off, at 0 the item is sold out everywhere
   team   owners invite owners and managers with a one-time link (no passwords sent around)
   Talks to the public.fo_admin_* database functions (queue-db/dashboard.sql) with its own
   sign-in session, kept in localStorage "fo-admin". Photos go up through the fo-photo function. */
(function () {
  const C = FQ.config, S = FQ.store, esc = FQ.esc, $ = FQ.$, $$ = FQ.$$;
  const ROOT = '../';
  const KEY = 'fo-admin';
  const TZ = C.timezone || 'Asia/Kuala_Lumpur';
  const app = $('#app');
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const SPRING = 'cubic-bezier(.2, 1.3, .4, 1)';

  const st = { me: null, view: '', leave: null, live: null };

  /* ---------- small helpers ---------- */
  const token = () => { try { return (JSON.parse(localStorage.getItem(KEY)) || {}).token || ''; } catch (e) { return ''; } };
  const isOwner = () => st.me && st.me.role === 'owner';
  const branchName = id => (C.branches.find(b => b.id === id) || {}).name || id;
  const myBranches = () => C.branches.map(b => b.id).filter(id => st.me && st.me.branches.includes(id))
    .concat(((st.me && st.me.branches) || []).filter(id => !C.branches.some(b => b.id === id)));
  const first = s => String(s || '').trim().split(/\s+/)[0] || '';

  const money = sen => {
    const v = (sen || 0) / 100;
    return 'RM ' + v.toLocaleString('en-MY', { minimumFractionDigits: Number.isInteger(v) ? 0 : 2, maximumFractionDigits: 2 });
  };
  const moneyShort = sen => {
    const v = (sen || 0) / 100;
    if (v >= 1e6) return 'RM ' + +(v / 1e6).toFixed(1) + 'M';
    if (v >= 1e4) return 'RM ' + +(v / 1e3).toFixed(v >= 1e5 ? 0 : 1) + 'K';
    return 'RM ' + Math.round(v).toLocaleString('en-MY');
  };
  const count = n => Number(n || 0).toLocaleString('en-MY');
  const plural = (n, one, many) => count(n) + ' ' + (n === 1 ? one : (many || one + 's'));

  // dates are KL calendar days, as 'YYYY-MM-DD'
  const ymd = d => new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
  const today = () => ymd(new Date());
  const addDays = (s, n) => { const d = new Date(s + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
  const dayDiff = (a, b) => Math.round((new Date(b + 'T00:00:00Z') - new Date(a + 'T00:00:00Z')) / 864e5);
  const dfmt = (s, o) => new Date(s + 'T00:00:00Z').toLocaleDateString('en-MY', Object.assign({ timeZone: 'UTC' }, o));
  const dShort = s => dfmt(s, { day: 'numeric', month: 'short' });
  const dLong = s => dfmt(s, { weekday: 'long', day: 'numeric', month: 'long' });
  const clock = ms => FQ.clock(ms);
  const ago = ms => {
    const m = Math.max(0, Math.round((Date.now() - ms) / 60000));
    if (m < 1) return 'just now';
    if (m < 60) return m + ' min ago';
    const h = Math.round(m / 60);
    if (h < 24) return h + (h === 1 ? ' hour ago' : ' hours ago');
    const d = Math.round(h / 24);
    return d === 1 ? 'yesterday' : d + ' days ago';
  };
  const mins = ms => Math.max(0, Math.round((Date.now() - ms) / 60000));

  const isPhoto = img => /^(https?:|data:|blob:)/.test(img || '');
  const picSrc = img => !img ? ROOT + 'img/cloud-sticker.png' : isPhoto(img) ? img : ROOT + img;
  const thumb = (img, cls) => `<span class="${cls || 'a-thumb'}${img ? (isPhoto(img) ? ' is-photo' : '') : ' is-blank'}"><img src="${esc(picSrc(img))}" alt="" loading="lazy" decoding="async"${isPhoto(img) ? ' class="is-photo"' : ''}></span>`;

  const SAY = {
    login: 'That sign-in name and passcode don\'t match.',
    locked: 'Too many tries. Please wait 15 minutes, then try again.',
    invite: 'This link has already been used or has expired. Ask an owner for a new one.',
    weak: 'The passcode needs at least 8 characters.',
    taken: 'Someone already signs in with that name. Try another.',
    'bad-input': 'Please check what you typed.',
    'owner-only': 'Only an owner can do that.',
    'last-owner': 'There has to be at least one owner.',
    'not-found': 'That isn\'t there any more, so the page has been refreshed.',
    'too-many': 'The dashboard is full. Remove someone first.',
    'bad-photo': 'That file isn\'t a photo we can use. Try a JPG or PNG.',
    busy: 'That\'s a lot of photos at once. Please wait a few minutes.',
    offline: 'No connection. Check the internet and try again.',
    'not-ready': 'Photo upload isn\'t switched on yet.'
  };
  const say = e => SAY[e && e.message] || 'Sorry, that didn\'t go through. Please try again.';

  let toastT = null;
  function toast(msg) {
    const el = $('#toast');
    el.textContent = msg;
    el.classList.add('is-on');
    clearTimeout(toastT);
    toastT = setTimeout(() => el.classList.remove('is-on'), 3400);
  }

  // a number that counts to its new value
  function tween(el, to, fmt) {
    if (!el) return;
    const from = el._v == null ? 0 : el._v;
    el._v = to;
    cancelAnimationFrame(el._raf);
    if (calm || from === to) { el.textContent = fmt(to); return; }
    const t0 = performance.now(), dur = 750;
    const step = t => {
      const k = Math.min(1, (t - t0) / dur), e = 1 - Math.pow(1 - k, 3);
      el.textContent = fmt(k < 1 ? Math.round((from + (to - from) * e) / 100) * 100 : to);
      if (k < 1) el._raf = requestAnimationFrame(step);
    };
    el._raf = requestAnimationFrame(step);
  }
  // a number that gives a small hop when it changes
  function bump(el, text) {
    if (!el || el.textContent === String(text)) return;
    const had = el.textContent !== '';
    el.textContent = text;
    if (had && !calm) el.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.18)' }, { transform: 'scale(1)' }], { duration: 480, easing: SPRING });
  }

  // a list that keeps its elements: new ones rise in, gone ones fold away, moved ones slide
  function keyed(host, list, key, cls, html) {
    const have = new Map();
    Array.from(host.children).forEach(el => { if (!el.dataset.gone) have.set(el.dataset.k, el); });
    const before = new Map();
    have.forEach(el => before.set(el, el.getBoundingClientRect().top));
    let prev = null;
    list.forEach(it => {
      const k = String(key(it)), h = html(it), c = typeof cls === 'function' ? cls(it) : cls;
      let el = have.get(k);
      if (el) {
        have.delete(k);
        if (el._h !== h) { el.innerHTML = h; el._h = h; }
        if (el.className !== c) el.className = c;
      } else {
        el = document.createElement('div');
        el.className = c; el.dataset.k = k; el.innerHTML = h; el._h = h;
      }
      const want = prev ? prev.nextSibling : host.firstChild;
      if (el !== want) host.insertBefore(el, want);
      prev = el;
    });
    have.forEach(el => fold(el));
    if (!calm) before.forEach((top, el) => {
      if (!el.isConnected || el.dataset.gone) return;
      const d = top - el.getBoundingClientRect().top;
      if (Math.abs(d) > 1) el.animate([{ transform: `translateY(${d}px)` }, { transform: 'none' }], { duration: 480, easing: SPRING });
    });
  }
  function fold(el) {
    el.dataset.gone = '1';
    if (calm) { el.remove(); return; }
    el.style.overflow = 'hidden';
    const a = el.animate([{ opacity: 1, height: el.offsetHeight + 'px' },
      { opacity: 0, height: '0px', paddingTop: '0px', paddingBottom: '0px', marginTop: '0px', marginBottom: '0px', borderTopWidth: '0px' }],
    { duration: 320, easing: 'cubic-bezier(.4, 0, .2, 1)' });
    a.onfinish = () => el.remove();
  }
  // open and close a block by its height
  function slide(el, open) {
    if (calm) { el.hidden = !open; return; }
    el.style.overflow = 'hidden';
    const done = () => { el.style.overflow = ''; };
    if (open) {
      el.hidden = false;
      const h = el.scrollHeight;
      el.animate([{ height: '0px', opacity: 0 }, { height: h + 'px', opacity: 1 }], { duration: 420, easing: 'cubic-bezier(.2, .9, .3, 1)' }).onfinish = done;
    } else {
      const h = el.offsetHeight;
      const a = el.animate([{ height: h + 'px', opacity: 1 }, { height: '0px', opacity: 0 }], { duration: 260, easing: 'cubic-bezier(.4, 0, .2, 1)' });
      a.onfinish = () => { el.hidden = true; done(); };
    }
  }
  // <details class="a-more"> that opens with a slide
  function bindMore(root) {
    $$('.a-more', root).forEach(d => {
      if (d._b) return;
      d._b = 1;
      const body = $('.a-more-body', d);
      $('summary', d).addEventListener('click', e => {
        e.preventDefault();
        if (d.open) { slide(body, false); setTimeout(() => { d.open = false; body.hidden = false; }, calm ? 0 : 260); }
        else { d.open = true; body.hidden = true; slide(body, true); }
      });
    });
  }
  // a button that needs a second tap: the first one asks "sure?"
  function sure(btn, text) {
    if (btn.dataset.armed) return true;
    btn.dataset.armed = '1';
    const was = btn.textContent;
    btn.textContent = text || 'sure?';
    if (!calm) btn.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.08)' }, { transform: 'scale(1)' }], { duration: 380, easing: SPRING });
    setTimeout(() => { if (btn.isConnected) { delete btn.dataset.armed; btn.textContent = was; } }, 3500);
    return false;
  }
  const msg = (el, text, ok) => {
    if (!el) return;
    el.textContent = text || '';
    el.classList.toggle('is-ok', !!ok);
    if (text && !calm) el.animate([{ opacity: 0, transform: 'translateY(-6px)' }, { opacity: 1, transform: 'none' }], { duration: 380, easing: SPRING });
  };

  /* ---------- talking to the database ---------- */
  async function call(fn, args) {
    try {
      return await S.rpc(fn, Object.assign({ p_session: token() }, args || {}));
    } catch (e) {
      if (e.message === 'auth' && st.me) signedOut('You were signed out. Please sign in again.');
      throw e;
    }
  }
  const open = (fn, args) => S.rpc(fn, args || {});   // no session needed (sign-in, links)

  // the dashboard hears the same live channel as the staff screens
  let liveT = null;
  if (S.subscribe) S.subscribe(m => {
    if (!st.live || !m) return;
    clearTimeout(liveT);
    liveT = setTimeout(() => { if (st.live) st.live(m); }, 700);
  });
  const listen = () => myBranches().forEach(b => S.want && S.want(b));

  /* ---------- photos: shrink in the browser, then upload ---------- */
  async function shrink(file) {
    let src = null;
    try { src = await createImageBitmap(file, { imageOrientation: 'from-image' }); } catch (e) { src = null; }
    if (!src) {
      src = await new Promise((res, rej) => {
        const i = new Image();
        i.onload = () => res(i); i.onerror = () => rej(new Error('bad-photo'));
        i.src = URL.createObjectURL(file);
      });
    }
    const w0 = src.width || src.naturalWidth, h0 = src.height || src.naturalHeight;
    if (!w0 || !h0) throw new Error('bad-photo');
    const alpha = /png|webp/.test(file.type);
    const max = 1200, k = Math.min(1, max / Math.max(w0, h0));
    const c = document.createElement('canvas');
    c.width = Math.round(w0 * k); c.height = Math.round(h0 * k);
    const x = c.getContext('2d');
    x.drawImage(src, 0, 0, c.width, c.height);
    const as = (type, q) => new Promise(r => c.toBlob(r, type, q));
    let b = await as('image/webp', 0.82);
    if (!b || b.type !== 'image/webp') {
      // this browser can't make WebP (Safari): keep the see-through edges of a cut-out as PNG
      b = alpha ? await as('image/png') : null;
      if (!b || b.size > 1400000) {
        if (alpha) { x.globalCompositeOperation = 'destination-over'; x.fillStyle = '#fbf5e8'; x.fillRect(0, 0, c.width, c.height); }
        b = await as('image/jpeg', 0.85);
      }
    }
    if (!b) throw new Error('bad-photo');
    return b;
  }
  async function upload(blob) {
    const B = C.backend || {};
    let r;
    try {
      r = await fetch((B.url || '').replace(/\/+$/, '') + '/functions/v1/fo-photo', {
        method: 'POST', body: blob, cache: 'no-store',
        headers: { 'Content-Type': blob.type, apikey: B.key || '', 'x-fo-admin': token() }
      });
    } catch (e) { throw new Error('offline'); }
    if (r.status === 404) throw new Error('not-ready');
    const out = await r.json().catch(() => null);
    if (!out) throw new Error('server');
    if (out.error) { if (out.error === 'auth') signedOut('You were signed out. Please sign in again.'); throw new Error(out.error); }
    return out.url;
  }

  /* ---------- sign-in, links ---------- */
  function gate(inner) {
    st.live = null;
    if (st.leave) { st.leave(); st.leave = null; }
    app.innerHTML = `<div class="a-gate"><div class="a-gate-card">
      <div class="a-gate-top"><span data-fluffle></span><span class="q-quiet" style="color:rgba(251,245,232,.85)">dashboard</span></div>
      <div class="q-card" style="display:flex;flex-direction:column;gap:16px">${inner}</div></div></div>`;
    FQ.logo();
  }
  const passField = (id, auto, ph) => `<div class="a-pass"><input class="q-input" id="${id}" type="password" autocomplete="${auto}" maxlength="72" placeholder="${ph || ''}" required><button type="button" data-show="${id}">show</button></div>`;
  function bindShow(root) {
    $$('[data-show]', root).forEach(b => b.addEventListener('click', () => {
      const i = $('#' + b.dataset.show);
      i.type = i.type === 'password' ? 'text' : 'password';
      b.textContent = i.type === 'password' ? 'show' : 'hide';
      i.focus();
    }));
  }

  function signIn(note) {
    gate(`
      <h1 class="q-h">sign in</h1>
      <p class="q-fine">For owners and managers. Staff tablets keep using the branch PIN in the staff app.</p>
      <form id="a-in" novalidate>
        <div><label class="q-label" for="a-login">sign-in name</label>
          <input class="q-input" id="a-login" autocomplete="username" autocapitalize="none" spellcheck="false" maxlength="40" required></div>
        <div><label class="q-label" for="a-pass">passcode</label>${passField('a-pass', 'current-password')}</div>
        <p class="a-msg" id="a-msg" role="alert"></p>
        <button class="q-btn is-wide" type="submit">sign in</button>
      </form>
      <p class="q-fine">Forgot your passcode? An owner can send you a new link from the team page.</p>`);
    const f = $('#a-in');
    bindShow(f);
    if (note) msg($('#a-msg'), note, true);
    $('#a-login').focus();
    f.addEventListener('submit', async e => {
      e.preventDefault();
      const l = $('#a-login').value.trim(), p = $('#a-pass').value;
      if (!l || !p) { msg($('#a-msg'), 'Type your sign-in name and passcode.'); return; }
      const btn = $('[type=submit]', f);
      btn.disabled = true;
      try {
        const r = await open('fo_admin_sign_in', { p_login: l, p_pass: p });
        signedIn(r);
      } catch (x) {
        btn.disabled = false;
        msg($('#a-msg'), say(x));
        $('#a-pass').select();
      }
    });
  }

  async function join(code) {
    gate('<p class="a-empty">Opening your link…</p>');
    let info;
    try { info = await open('fo_admin_invite_info', { p_code: code }); } catch (x) {
      gate(`<h1 class="q-h">link</h1><p class="a-msg">${esc(say(x))}</p>
        <button class="q-btn is-wide is-ghost" type="button" id="a-go">go to sign in</button>`);
      sessionStorage.removeItem('fo-admin-invite');
      $('#a-go').addEventListener('click', () => signIn());
      return;
    }
    const reset = !!info.login;
    const guess = info.login || first(info.name).toLowerCase().replace(/[^a-z0-9]/g, '');
    gate(`
      <h1 class="q-h">hi, <span class="q-keep">${esc(first(info.name))}</span></h1>
      <p class="q-fine">${reset ? 'Pick a new passcode for Fluffle, the café dashboard.'
        : `You're joining Fluffle, the café's dashboard, as ${info.role === 'owner' ? 'an owner' : 'a manager'}. Pick how you'll sign in.`}</p>
      <form id="a-join" novalidate>
        <div><label class="q-label" for="a-login">sign-in name</label>
          <input class="q-input" id="a-login" autocomplete="username" autocapitalize="none" spellcheck="false" maxlength="30" value="${esc(guess)}" required>
          <p class="a-hint" style="margin-top:6px">Small letters and numbers, at least 3. You'll type this to sign in.</p></div>
        <div><label class="q-label" for="a-pass">${reset ? 'new passcode' : 'passcode'}</label>${passField('a-pass', 'new-password', 'at least 8 characters')}
          <p class="a-hint" style="margin-top:6px">A short phrase is easy to remember, like "pandan cake 2026".</p></div>
        <p class="a-msg" id="a-msg" role="alert"></p>
        <button class="q-btn is-wide" type="submit">save and open the dashboard</button>
      </form>`);
    const f = $('#a-join');
    bindShow(f);
    $(reset ? '#a-pass' : '#a-login').focus();
    f.addEventListener('submit', async e => {
      e.preventDefault();
      const l = $('#a-login').value.trim().toLowerCase(), p = $('#a-pass').value;
      if (!/^[a-z0-9][a-z0-9._-]{2,29}$/.test(l)) { msg($('#a-msg'), 'The sign-in name needs 3 or more small letters or numbers (dots and dashes are fine).'); $('#a-login').focus(); return; }
      if (p.length < 8) { msg($('#a-msg'), SAY.weak); $('#a-pass').focus(); return; }
      const btn = $('[type=submit]', f);
      btn.disabled = true;
      try {
        signedIn(await open('fo_admin_join', { p_code: code, p_login: l, p_pass: p }), 'Welcome, ' + first(info.name) + '.');
      } catch (x) {
        btn.disabled = false;
        msg($('#a-msg'), say(x));
      }
    });
  }

  function signedIn(r, hello) {
    sessionStorage.removeItem('fo-admin-invite');
    localStorage.setItem(KEY, JSON.stringify({ token: r.token }));
    st.me = r.me;
    shell();
    if (hello) toast(hello);
  }
  function signedOut(note) {
    localStorage.removeItem(KEY);
    st.me = null;
    signIn(note);
  }

  /* ---------- the shell: top bar and tabs ---------- */
  const TABS = [
    { id: 'today', label: 'today' }, { id: 'queue', label: 'queue' }, { id: 'sales', label: 'sales' }, { id: 'menu', label: 'menu' },
    { id: 'stock', label: 'stock' }, { id: 'team', label: 'team', owner: true }
  ];
  const tabs = () => TABS.filter(t => !t.owner || isOwner());

  function shell() {
    const me = st.me;
    app.innerHTML = `
      <header class="a-top">
        <div class="a-top-in"><span data-fluffle></span><span class="a-top-title">dashboard</span>
          ${FQ.refreshBtn()}
          <button class="a-me" type="button" id="a-me" aria-label="Your account"><i>${esc(first(me.name).slice(0, 1))}</i><span class="q-keep">${esc(first(me.name))}</span></button></div>
        <nav class="a-tabs" id="a-tabs" aria-label="Dashboard">
          ${tabs().map(t => `<button class="a-tab" type="button" data-tab="${t.id}">${t.label}</button>`).join('')}
          <span class="a-tab-ink is-still" id="a-ink"></span>
        </nav>
      </header>
      <main class="a-main" id="a-main"></main>`;
    FQ.logo();
    $('#a-tabs').addEventListener('click', e => { const b = e.target.closest('[data-tab]'); if (b) location.hash = b.dataset.tab; });
    $('#a-me').addEventListener('click', account);
    st.view = '';
    route();
  }
  function ink() {
    const t = $('.a-tab.is-on'), k = $('#a-ink');
    if (!t || !k) return;
    k.style.width = t.offsetWidth + 'px';
    k.style.transform = `translateX(${t.offsetLeft}px)`;
    if (k.classList.contains('is-still')) requestAnimationFrame(() => requestAnimationFrame(() => k.classList.remove('is-still')));
    t.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: calm ? 'auto' : 'smooth' });
  }
  addEventListener('resize', () => { const k = $('#a-ink'); if (k) { k.classList.add('is-still'); ink(); } });

  const VIEWS = {};
  function route() {
    if (!st.me || !$('#a-main')) return;
    let v = location.hash.replace('#', '');
    if (!tabs().some(t => t.id === v)) v = 'today';
    if (v === st.view) return;
    if (st.leave) { st.leave(); st.leave = null; }
    st.live = null;
    st.view = v;
    $$('.a-tab').forEach(b => b.classList.toggle('is-on', b.dataset.tab === v));
    ink();
    const main = $('#a-main');
    main.innerHTML = '';
    scrollTo({ top: 0 });
    VIEWS[v](main);
  }
  addEventListener('hashchange', route);

  const testNote = () => st.me && st.me.payMode === 'test'
    ? '<div class="a-note is-test"><span>Payments are in <b>test mode</b>: nobody is charged, and these numbers include pretend orders.</span></div>' : '';
  const view = (main, html) => { main.innerHTML = `<section class="a-view is-in">${html}</section>`; return main.firstElementChild; };

  /* ---------- account ---------- */
  function account() {
    const me = st.me;
    const sh = FO.sheet(`
      <div class="o-sh-top"><div><h2 class="q-h q-keep">${esc(me.name)}</h2>
        <p class="q-quiet">${me.role === 'owner' ? 'owner · every branch' : 'manager · ' + esc(myBranches().map(branchName).join(', '))}</p></div>
        <button class="o-x" type="button" data-close aria-label="Close">×</button></div>
      <p class="q-fine">You sign in as <b>${esc(me.login || '')}</b>.</p>
      <form id="a-pc" class="a-edit" novalidate>
        <h3 class="a-h3">change passcode</h3>
        <div><label class="q-label" for="a-old">current passcode</label>${passField('a-old', 'current-password')}</div>
        <div><label class="q-label" for="a-new">new passcode</label>${passField('a-new', 'new-password', 'at least 8 characters')}</div>
        <p class="a-msg" id="a-pc-msg" role="alert"></p>
        <button class="q-btn is-wide" type="submit">save new passcode</button>
      </form>
      <div><h3 class="a-h3">the rest of the system</h3>
        <div class="a-links is-big">
          <a href="staff.html" target="_blank" rel="noopener">staff app</a>
          <a href="printer.html" target="_blank" rel="noopener">kitchen slips</a>
          <a href="./" target="_blank" rel="noopener">customer queue page</a>
          <a href="order.html?try=1" target="_blank" rel="noopener">takeaway page</a>
          <a href="../" target="_blank" rel="noopener">café website</a>
        </div>
        <p class="a-hint" style="margin-top:8px">Each branch's own screens are on its card in "today".</p></div>
      <button class="q-btn is-wide is-ghost" type="button" id="a-out" style="margin:8px 0 18px">sign out</button>`, { label: 'Your account' });
    bindShow(sh.card);
    $('#a-pc', sh.card).addEventListener('submit', async e => {
      e.preventDefault();
      const o = $('#a-old', sh.card).value, n = $('#a-new', sh.card).value;
      if (n.length < 8) { msg($('#a-pc-msg', sh.card), SAY.weak); return; }
      try {
        await call('fo_admin_passcode', { p_old: o, p_new: n });
        msg($('#a-pc-msg', sh.card), 'Saved. Other phones and laptops signed in as you have been signed out.', true);
        $('#a-old', sh.card).value = ''; $('#a-new', sh.card).value = '';
      } catch (x) { msg($('#a-pc-msg', sh.card), x.message === 'login' ? 'The current passcode isn\'t right.' : say(x)); }
    });
    $('#a-out', sh.card).addEventListener('click', async () => {
      try { await call('fo_admin_sign_out'); } catch (x) { /* signed out here anyway */ }
      sh.close();
      signedOut('Signed out.');
    });
  }

  /* ================= today ================= */
  VIEWS.today = main => {
    const mine = myBranches(), one = mine.length === 1;
    const root = view(main, `
      <div class="a-head"><div><h1 class="q-h">today</h1><p>${esc(dLong(today()))}</p></div><span class="a-live" id="t-live">live</span></div>
      ${testNote()}
      <div class="a-card"><div class="a-hero">
        <div><p class="a-fine">${one ? 'sales so far at ' + esc(branchName(mine[0])) : 'sales so far, all branches'}</p><p class="a-hero-n a-num" id="t-sales">RM 0</p></div>
        <p class="a-hero-sub" id="t-sub"></p></div></div>
      <div class="a-note" id="t-refund" hidden></div>
      <div class="a-grid" id="t-branches"></div>
      <div class="a-card"><h3>being made now <small id="t-open-n"></small></h3><div class="a-orders" id="t-open"></div></div>`);
    let busy = false, timer = null;

    async function load() {
      if (busy) return;
      busy = true;
      listen();
      try { paint(await call('fo_admin_live')); $('#t-live', root).classList.remove('is-off'); }
      catch (x) { if (x.message !== 'auth') $('#t-live', root) && $('#t-live', root).classList.add('is-off'); }
      busy = false;
    }
    function paint(d) {
      if (!root.isConnected) return;
      const bs = d.branches || [];
      const sales = bs.reduce((a, b) => a + b.sales + (b.testSales || 0), 0);
      const orders = bs.reduce((a, b) => a + b.orders + (b.tests || 0), 0);
      const tests = bs.reduce((a, b) => a + (b.tests || 0), 0);
      const queue = bs.reduce((a, b) => a + b.waiting, 0);
      tween($('#t-sales', root), sales, money);
      $('#t-sub', root).textContent = plural(orders, 'order') + (tests ? ' (' + count(tests) + ' test)' : '') + ' · ' + plural(queue, 'group') + ' in the queue now';
      const rf = $('#t-refund', root);
      if (d.refundsDue) {
        rf.innerHTML = `<span><b>${plural(d.refundsDue, 'order needs', 'orders need')} a refund</b>: they paid, then left the queue or were cancelled. Staff see ${d.refundsDue === 1 ? 'it' : 'them'} on the orders screen.</span>`;
        if (rf.hidden) slide(rf, true);
      } else if (!rf.hidden) slide(rf, false);

      keyed($('#t-branches', root), bs, b => b.id, 'a-card a-branch', b => {
        const lastOrder = b.lastAt ? 'last order ' + ago(b.lastAt) : 'no orders yet today';
        const st_ = !b.queueOpen ? ['is-paused', 'queue paused'] : b.joinable ? ['', 'queue open'] : ['is-closed', 'queue closed'];
        return `
          <div class="a-branch-top"><h4>${esc(b.name)}</h4><span class="q-pill ${st_[0]}">${st_[1]}</span></div>
          <div class="a-branch-money"><b>${money(b.sales + (b.testSales || 0))}</b><span>${plural(b.orders + (b.tests || 0), 'order')}${b.tests ? ', ' + count(b.tests) + ' test' : ''}</span></div>
          <div class="a-counts">
            <div class="a-count${b.waiting ? ' is-hot' : ''}"><b>${count(b.waiting)}</b><span>in queue</span></div>
            <div class="a-count${b.cooking ? ' is-hot' : ''}"><b>${count(b.cooking)}</b><span>cooking</span></div>
            <div class="a-count"><b>${count(b.ready)}</b><span>ready</span></div>
            <div class="a-count"><b>${count(b.seated)}</b><span>seated</span></div>
          </div>
          ${b.low && b.low.length ? `<div class="a-lows">${b.low.map(l => `<span class="a-low${l.qty <= 0 ? ' is-out' : ''}">${esc(l.name)} · ${l.qty <= 0 ? 'sold out' : l.qty + ' left'}</span>`).join('')}</div>` : ''}
          <p class="a-fine">${lastOrder}${b.ordersOpen ? '' : ' · online orders paused'}${b.later ? ' · ' + plural(b.later, 'order') + ' for later' : ''}</p>
          ${branchLinks(b.id)}`;
      });

      const ORDER = { ready: 0, kitchen: 1, waiting: 2 };
      const kit = (d.open || []).slice().sort((x, y) => ORDER[x.stage] - ORDER[y.stage] || (x.firedAt || x.paidAt) - (y.firedAt || y.paidAt));
      $('#t-open-n', root).textContent = kit.length ? plural(kit.length, 'order') : '';
      const host = $('#t-open', root);
      if (!kit.length) { host.innerHTML = '<p class="a-empty">Nothing in the kitchen right now.</p>'; return; }
      if (host.firstElementChild && host.firstElementChild.classList.contains('a-empty')) host.innerHTML = '';
      keyed(host, kit, o => o.id, 'a-order', o => {
        const where = o.source === 'queue' ? 'queue ' + (o.ticketCode || '') : o.source === 'pickup' ? 'pickup ' + clock(o.pickupAt) : o.dine === 'takeaway' ? 'takeaway' : o.table ? 'table ' + o.table : 'counter';
        const m = o.firedAt ? mins(o.firedAt) : 0;
        const stage = o.stage === 'ready' ? ['is-ready', 'ready'] : o.stage === 'kitchen' ? [m >= 20 ? 'is-late' : 'is-kitchen', 'cooking ' + m + ' min'] : ['', 'for later'];
        return `<span class="a-order-n">#${o.n}</span>
          <div class="a-order-what"><b>${esc(where)}</b><span>${esc(branchName(o.branch))} · ${plural(o.count, 'item')} · ${money(o.total)}${o.test ? ' · test' : ''}</span></div>
          <span class="a-stage ${stage[0]}">${stage[1]}</span>`;
      });
    }
    st.live = load;
    load();
    timer = setInterval(() => { if (document.visibilityState === 'visible') load(); }, 30000);
    st.leave = () => clearInterval(timer);
  };

  /* ---------- every screen of a branch, one tap away ---------- */
  const BRANCH_LINKS = [
    { href: 'staff.html?b=', label: 'staff app' }, { href: 'screen.html?b=', label: 'call screen' },
    { href: './?b=', label: 'queue page' }, { href: 'order.html?b=', label: 'takeaway page', end: '&try=1' },
    { href: 'poster.html?b=', label: 'QR poster' }
  ];
  const branchLinks = id => `<div class="a-links">${BRANCH_LINKS.map(l => `<a href="${l.href}${encodeURIComponent(id)}${l.end || ''}" target="_blank" rel="noopener">${l.label}</a>`).join('')}</div>`;

  /* ================= queue ================= */
  const SIZES = (C.queue && C.queue.sizes) || C.sizes || [];
  const sizeName = l => { const z = SIZES.find(x => x.letter === l); return z ? 'tables for ' + z.label : 'size ' + l; };
  const WAITS = ['under 10 min', '10 to 20 min', '20 to 30 min', '30 to 45 min', '45 min to an hour', 'over an hour'];
  const minsText = m => m == null ? '–' : m < 60 ? m + ' min' : Math.floor(m / 60) + ' h' + (m % 60 ? ' ' + (m % 60) + ' min' : '');
  const JOIN = { qr: 'scanned the QR', 'walk-in': 'added by staff' };

  VIEWS.queue = main => {
    const mine = myBranches();
    const saved = (() => { try { return JSON.parse(sessionStorage.getItem('fo-admin-queue')) || {}; } catch (e) { return {}; } })();
    const f = Object.assign({ range: 'today', from: '', to: '', branch: mine.length === 1 ? mine[0] : '' }, saved);
    if (f.branch && !mine.includes(f.branch)) f.branch = '';
    const root = view(main, `
      <div class="a-head"><div><h1 class="q-h">queue</h1><p>Who's waiting now, and how long people wait.</p></div><span class="a-live" id="u-live">live</span></div>
      ${mine.length > 1 ? `<div class="a-filters" id="u-branch"><button class="s-chip" type="button" data-b="">all branches</button>${mine.map(b => `<button class="s-chip" type="button" data-b="${esc(b)}">${esc(branchName(b))}</button>`).join('')}</div>` : ''}
      <div class="a-card"><h3>right now <small id="u-now-n"></small></h3>
        <div class="a-qnow" id="u-now"></div>
        <div class="a-orders" id="u-list"></div></div>
      <div class="a-head" style="margin-top:26px"><div><h2 class="q-h" style="font-size:34px">how it went</h2><p id="u-when"></p></div></div>
      <div class="a-filters" id="u-range">${presets().map(p => `<button class="s-chip" type="button" data-r="${p.id}">${p.label}</button>`).join('')}</div>
      <div class="a-range" id="u-custom" hidden><input type="date" id="u-from" aria-label="From"><span>to</span><input type="date" id="u-to" aria-label="To"></div>
      <div id="u-body" class="a-fade">
        <div class="a-tiles" id="u-tiles"></div>
        <div class="a-card" id="u-days-card" style="margin-top:16px"><h3 id="u-days-h">groups by day</h3><div id="u-days"></div></div>
        <div class="a-two" style="margin-top:16px">
          <div class="a-card"><h3>when they join <small>groups per hour</small></h3><div id="u-hours"></div></div>
          <div class="a-card"><h3>how long they wait <small>until their table is called</small></h3><div id="u-waits"></div></div>
        </div>
        <div class="a-two" style="margin-top:16px">
          <div class="a-card"><h3>what happened</h3><div class="a-bars" id="u-out"></div></div>
          <div class="a-card"><h3>table sizes</h3><div class="a-bars" id="u-size"></div></div>
          <div class="a-card"><h3>how they joined</h3><div class="a-bars" id="u-src"></div></div>
          <div class="a-card" id="u-br-card"><h3>by branch <small>groups and average wait</small></h3><div class="a-bars" id="u-br"></div></div>
        </div>
      </div>`);
    let seq = 0, busy = false;

    function range() {
      const t = today(), oldest = addDays(t, -90);
      let r;
      if (f.range === 'custom') {
        let a = f.from || addDays(t, -6), b = f.to || t;
        if (b < a) [a, b] = [b, a];
        r = { from: a, to: b };
      } else { const p = presets().find(x => x.id === f.range) || presets()[0]; r = { from: p.from, to: p.to }; }
      if (r.from < oldest) r.from = oldest;
      if (r.to < r.from) r.to = r.from;
      return r;
    }
    function chips() {
      $$('#u-range .s-chip', root).forEach(c => c.classList.toggle('is-on', c.dataset.r === f.range));
      $$('#u-branch .s-chip', root).forEach(c => c.classList.toggle('is-on', c.dataset.b === f.branch));
      const cu = $('#u-custom', root);
      if ((f.range === 'custom') === cu.hidden) slide(cu, f.range === 'custom');
      const r = range();
      $('#u-from', root).value = r.from; $('#u-to', root).value = r.to;
      $('#u-to', root).max = $('#u-from', root).max = today();
      $('#u-from', root).min = $('#u-to', root).min = addDays(today(), -90);
      $('#u-when', root).textContent = (r.from === r.to ? dLong(r.from) : dShort(r.from) + ' to ' + dfmt(r.to, { day: 'numeric', month: 'short', year: 'numeric' })) + '. The queue keeps 90 days of history.';
      sessionStorage.setItem('fo-admin-queue', JSON.stringify(f));
    }
    async function load(quiet) {
      if (busy && quiet) return;
      busy = true;
      chips();
      listen();
      const r = range(), me = ++seq, body = $('#u-body', root);
      if (!quiet) body.classList.add('a-loading');
      try {
        const d = await call('fo_admin_queue', { p_from: r.from, p_to: r.to, p_branch: f.branch || null });
        if (me === seq && root.isConnected) { paintNow(d); paint(d, r); $('#u-live', root).classList.remove('is-off'); }
      } catch (x) { if (x.message !== 'auth') { if (!quiet) toast(say(x)); $('#u-live', root).classList.add('is-off'); } }
      if (me === seq) body.classList.remove('a-loading');
      busy = false;
    }

    function paintNow(d) {
      const bs = d.branches || [];
      const waiting = bs.reduce((a, b) => a + b.waiting, 0), people = bs.reduce((a, b) => a + b.people, 0);
      $('#u-now-n', root).textContent = waiting ? plural(waiting, 'group') + ', ' + plural(people, 'person', 'people') + ' waiting' : '';
      keyed($('#u-now', root), bs, b => b.id, 'a-qb', b => {
        const pill = !b.open ? ['is-paused', 'paused'] : b.joinable ? ['', 'open'] : ['is-closed', 'closed'];
        return `<div class="a-qb-t"><b>${esc(b.name)}</b><span class="q-pill ${pill[0]}">${pill[1]}</span></div>
          <div class="a-qb-n"><span><b>${count(b.waiting)}</b> waiting</span><span><b>${count(b.called)}</b> called</span><span><b>${count(b.seated)}</b> seated today</span></div>
          <p class="a-fine">${b.oldest ? 'longest wait now ' + minsText(mins(b.oldest)) : 'nobody waiting'}</p>`;
      });
      const list = (d.live || []).slice().sort((x, y) => (x.status === 'called' ? 0 : 1) - (y.status === 'called' ? 0 : 1) || x.joinedAt - y.joinedAt);
      const host = $('#u-list', root);
      if (!list.length) { host.innerHTML = '<p class="a-empty">Nobody in the queue right now.</p>'; return; }
      if (host.firstElementChild && host.firstElementChild.classList.contains('a-empty')) host.innerHTML = '';
      keyed(host, list, t => t.id, 'a-order', t => {
        const w = mins(t.joinedAt);
        const stage = t.status === 'called'
          ? [t.ackAt ? 'is-ready' : 'is-kitchen', t.ackAt ? 'on their way' : (t.calls > 1 ? 'called ' + t.calls + ' times' : 'called')]
          : [w >= 45 ? 'is-late' : '', 'waiting ' + minsText(w)];
        return `<span class="a-order-n">${esc(t.code)}</span>
          <div class="a-order-what"><b class="q-keep">${esc(t.name || 'guest')} · ${plural(t.pax, 'person', 'people')}</b>
            <span>${mine.length > 1 ? esc(branchName(t.branch)) + ' · ' : ''}joined ${clock(t.joinedAt)}${t.source === 'walk-in' ? ' at the counter' : ''}${t.preorder ? ' · pre-ordered food' : ''}</span></div>
          <span class="a-stage ${stage[0]}">${stage[1]}</span>`;
      });
    }

    function paint(d, r) {
      const days = dayDiff(r.from, r.to) + 1, T = d.total;
      const prevLabel = days === 1 ? 'the day before' : 'the ' + days + ' days before';
      const tiles = $('#u-tiles', root);
      if (!tiles.children.length) tiles.innerHTML = `
        <div class="a-tile is-hero"><span>groups joined</span><b id="u-t-g">0</b><span id="u-t-g-d"></span></div>
        <div class="a-tile"><span>average wait</span><b id="u-t-w">–</b><span id="u-t-w-d"></span></div>
        <div class="a-tile"><span>seated</span><b id="u-t-s">0</b><span id="u-t-s-d"></span></div>
        <div class="a-tile"><span>pre-ordered food</span><b id="u-t-p">0</b><span id="u-t-p-d"></span></div>`;
      tween($('#u-t-g', root), T.groups * 100, v => count(Math.round(v / 100)));
      const gp = d.prev.groups;
      $('#u-t-g-d', root).innerHTML = (!gp ? `<span class="a-delta">nothing in ${prevLabel} to compare</span>`
        : (p => p === 0 ? `<span class="a-delta">same as ${prevLabel}</span>` : `<span class="a-delta ${p > 0 ? 'is-up' : 'is-down'}">${p > 0 ? '▲' : '▼'} ${Math.abs(p)}% vs ${prevLabel}</span>`)(Math.round((T.groups - gp) / gp * 100)))
        + `<span class="a-delta" style="display:block">${plural(T.people, 'person', 'people')} in all</span>`;
      $('#u-t-w', root).textContent = minsText(T.avgWait);
      const pw = d.prev.avgWait;
      $('#u-t-w-d', root).innerHTML = T.avgWait == null ? '<span class="a-delta">nobody called yet</span>'
        : (pw == null || T.avgWait === pw ? `<span class="a-delta">half wait under ${minsText(T.medWait)}, longest ${minsText(T.maxWait)}</span>`
          : `<span class="a-delta ${T.avgWait < pw ? 'is-up' : 'is-down'}">${T.avgWait < pw ? '▼' : '▲'} ${Math.abs(T.avgWait - pw)} min ${T.avgWait < pw ? 'shorter' : 'longer'} than ${prevLabel}</span>`);
      const done = T.seated + T.noShow + T.left;
      $('#u-t-s', root).textContent = done ? Math.round(T.seated / done * 100) + '%' : '–';
      $('#u-t-s-d', root).innerHTML = `<span class="a-delta">${plural(T.seated, 'group')} · ${count(T.noShow)} no-show · ${count(T.left)} left the queue</span>`;
      $('#u-t-p', root).textContent = T.groups ? Math.round(T.preorders / T.groups * 100) + '%' : '–';
      $('#u-t-p-d', root).innerHTML = `<span class="a-delta">${plural(T.preorders, 'group')} ordered while waiting</span>`;

      const dc = $('#u-days-card', root);
      if ((days > 1) === dc.hidden) slide(dc, days > 1);
      if (days > 1) {
        let pts = d.days.map(x => ({ label: dShort(x.d), long: dLong(x.d), v: x.groups, w: x.avgWait, n: x.people }));
        if (days > 62) {
          const wk = [];
          d.days.forEach((x, i) => {
            if (i % 7 === 0) wk.push({ label: dShort(x.d), long: 'week of ' + dShort(x.d), v: 0, n: 0, ws: 0, wn: 0 });
            const k = wk[wk.length - 1];
            k.v += x.groups; k.n += x.people;
            if (x.avgWait != null) { k.ws += x.avgWait * x.groups; k.wn += x.groups; }
          });
          wk.forEach(k => { k.w = k.wn ? Math.round(k.ws / k.wn) : null; });
          pts = wk;
        }
        $('#u-days-h', root).textContent = days > 62 ? 'groups by week' : 'groups by day';
        columns($('#u-days', root), pts, { name: 'Groups by ' + (days > 62 ? 'week' : 'day'),
          tip: p => [plural(p.v, 'group'), p.long + ' · ' + plural(p.n, 'person', 'people') + (p.w != null ? ' · waited ' + minsText(p.w) : '')],
          table: { head: ['groups', 'people', 'average wait'], row: p => [count(p.v), count(p.n), minsText(p.w)] } });
      }
      const hs = d.hours.map(h => h.h), hp = [];
      if (hs.length) for (let h = Math.min(...hs); h <= Math.max(...hs); h++) {
        const x = d.hours.find(y => y.h === h) || { groups: 0, avgWait: null };
        hp.push({ label: hourName(h), long: hourName(h) + ' to ' + hourName((h + 1) % 24), v: x.groups, w: x.avgWait });
      }
      columns($('#u-hours', root), hp, { name: 'Groups joining per hour',
        tip: p => [plural(p.v, 'group'), p.long + (p.w != null ? ' · waited ' + minsText(p.w) : '')],
        table: { head: ['groups', 'average wait'], row: p => [count(p.v), minsText(p.w)] } });
      const SHORT = ['< 10', '10–20', '20–30', '30–45', '45–60', '60+'];
      const wp = d.waits.length ? WAITS.map((label, i) => { const x = d.waits.find(y => y.b === i); return { label: SHORT[i] + ' min', long: label, v: x ? x.groups : 0 }; }) : [];
      columns($('#u-waits', root), wp, { name: 'How long groups waited',
        tip: p => [plural(p.v, 'group'), 'waited ' + p.long],
        table: { head: ['groups'], row: p => [count(p.v)] } });

      bars($('#u-out', root), [
        { k: 'seated', label: 'seated', v: T.seated }, { k: 'noShow', label: 'no-show', v: T.noShow },
        { k: 'left', label: 'left the queue', v: T.left }, { k: 'waiting', label: 'still waiting', v: T.waiting }
      ].filter(x => x.v > 0), count);
      bars($('#u-size', root), d.sizes.map(x => ({ k: x.k, label: sizeName(x.k), v: x.groups, sub: plural(x.people, 'person', 'people') })), count);
      bars($('#u-src', root), d.sources.map(x => ({ k: x.k, label: JOIN[x.k] || x.k, v: x.groups })), count);
      const brc = $('#u-br-card', root);
      if ((!f.branch && mine.length > 1) === brc.hidden) slide(brc, !f.branch && mine.length > 1);
      bars($('#u-br', root), d.byBranch.slice().sort((a, b) => b.groups - a.groups).map(x => ({ k: x.id, label: x.name, v: x.groups, sub: 'waits ' + minsText(x.avgWait) })), count);
      bindMore(root);
    }

    $('#u-range', root).addEventListener('click', e => {
      const c = e.target.closest('[data-r]'); if (!c || c.dataset.r === f.range) return;
      if (c.dataset.r === 'custom') { const r = range(); f.from = r.from; f.to = r.to; }
      f.range = c.dataset.r; load();
    });
    $('#u-from', root).addEventListener('change', e => { f.from = e.target.value; load(); });
    $('#u-to', root).addEventListener('change', e => { f.to = e.target.value; load(); });
    if ($('#u-branch', root)) $('#u-branch', root).addEventListener('click', e => { const c = e.target.closest('[data-b]'); if (!c || c.dataset.b === f.branch) return; f.branch = c.dataset.b; load(); });
    st.live = () => load(true);
    load();
    const timer = setInterval(() => { if (document.visibilityState === 'visible') load(true); }, 20000);
    st.leave = () => clearInterval(timer);
  };

  /* ================= sales ================= */
  const SRC = { queue: 'pre-order from the queue', pickup: 'takeaway pickup', counter: 'at the counter' };
  const PAY = { online: 'online', cash: 'cash', card: 'card', qr: 'QR', test: 'test payment', other: 'other' };
  const DINE = { 'dine-in': 'dine-in', takeaway: 'takeaway' };
  const WD = ['', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
  const hourName = h => (h % 12 || 12) + (h < 12 ? ' am' : ' pm');

  function presets() {
    const t = today(), m0 = t.slice(0, 8) + '01';
    const lm1 = addDays(m0, -1), lm0 = lm1.slice(0, 8) + '01';
    return [
      { id: 'today', label: 'today', from: t, to: t },
      { id: 'yesterday', label: 'yesterday', from: addDays(t, -1), to: addDays(t, -1) },
      { id: '7', label: '7 days', from: addDays(t, -6), to: t },
      { id: '30', label: '30 days', from: addDays(t, -29), to: t },
      { id: 'month', label: 'this month', from: m0, to: t },
      { id: 'last', label: 'last month', from: lm0, to: lm1 },
      { id: 'custom', label: 'pick dates' }
    ];
  }

  VIEWS.sales = main => {
    const mine = myBranches();
    const saved = (() => { try { return JSON.parse(sessionStorage.getItem('fo-admin-sales')) || {}; } catch (e) { return {}; } })();
    const f = Object.assign({ range: '7', from: '', to: '', branch: mine.length === 1 ? mine[0] : '', test: st.me.payMode === 'test' }, saved);
    if (f.branch && !mine.includes(f.branch)) f.branch = '';
    const root = view(main, `
      <div class="a-head"><div><h1 class="q-h">sales</h1><p id="s-when"></p></div>
        <button class="q-btn is-cream" type="button" id="s-csv" style="min-height:44px;font-size:20px;padding:8px 18px">download for excel</button></div>
      ${testNote()}
      <div class="a-filters" id="s-range">${presets().map(p => `<button class="s-chip" type="button" data-r="${p.id}">${p.label}</button>`).join('')}</div>
      <div class="a-range" id="s-custom" hidden><input type="date" id="s-from" aria-label="From"><span>to</span><input type="date" id="s-to" aria-label="To"></div>
      ${mine.length > 1 ? `<div class="a-filters" id="s-branch"><button class="s-chip" type="button" data-b="">all branches</button>${mine.map(b => `<button class="s-chip" type="button" data-b="${esc(b)}">${esc(branchName(b))}</button>`).join('')}</div>` : ''}
      <label class="a-check" id="s-test-l" hidden><button class="a-switch" type="button" role="switch" id="s-test" aria-checked="false"></button><span>count test orders</span></label>
      <div id="s-body" class="a-fade">
        <div class="a-tiles" id="s-tiles"></div>
        <div class="a-card" id="s-days-card" style="margin-top:16px"><h3 id="s-days-h">sales by day</h3><div id="s-days"></div></div>
        <div class="a-two" style="margin-top:16px">
          <div class="a-card"><h3>busy hours <small>orders per hour</small></h3><div id="s-hours"></div></div>
          <div class="a-card" id="s-wd-card"><h3>by weekday</h3><div id="s-wd"></div></div>
        </div>
        <div class="a-two" style="margin-top:16px">
          <div class="a-card" id="s-br-card"><h3>by branch</h3><div class="a-bars" id="s-br"></div></div>
          <div class="a-card"><h3>how they ordered</h3><div class="a-bars" id="s-src"></div></div>
          <div class="a-card"><h3>how they paid</h3><div class="a-bars" id="s-pay"></div></div>
          <div class="a-card"><h3>by category</h3><div class="a-bars" id="s-cat"></div></div>
        </div>
        <div class="a-card" style="margin-top:16px"><h3>best sellers <small id="s-top-n"></small></h3><div class="a-top-items" id="s-top"></div></div>
      </div>`);
    let seq = 0, last = null;

    function range() {
      if (f.range === 'custom') {
        let a = f.from || addDays(today(), -6), b = f.to || today();
        if (b < a) [a, b] = [b, a];
        if (dayDiff(a, b) > 400) a = addDays(b, -400);
        return { from: a, to: b };
      }
      const p = presets().find(x => x.id === f.range) || presets()[2];
      return { from: p.from, to: p.to };
    }
    function chips() {
      $$('#s-range .s-chip', root).forEach(c => c.classList.toggle('is-on', c.dataset.r === f.range));
      $$('#s-branch .s-chip', root).forEach(c => c.classList.toggle('is-on', c.dataset.b === f.branch));
      $('#s-test', root).setAttribute('aria-checked', String(!!f.test));
      const cu = $('#s-custom', root);
      if ((f.range === 'custom') === cu.hidden) slide(cu, f.range === 'custom');
      const r = range();
      $('#s-from', root).value = r.from; $('#s-to', root).value = r.to;
      $('#s-from', root).max = $('#s-to', root).max = today();
      $('#s-when', root).textContent = r.from === r.to ? dLong(r.from) : dfmt(r.from, { day: 'numeric', month: 'short', year: r.from.slice(0, 4) !== r.to.slice(0, 4) ? 'numeric' : undefined }) + ' to ' + dfmt(r.to, { day: 'numeric', month: 'short', year: 'numeric' });
      sessionStorage.setItem('fo-admin-sales', JSON.stringify(f));
    }
    async function load() {
      chips();
      const r = range(), me = ++seq;
      const body = $('#s-body', root);
      body.classList.add('a-loading');
      try {
        const d = await call('fo_admin_sales', { p_from: r.from, p_to: r.to, p_branch: f.branch || null, p_test: !!f.test });
        if (me !== seq || !root.isConnected) return;
        last = { d, r };
        paint(d, r);
      } catch (x) { if (x.message !== 'auth') toast(say(x)); }
      if (me === seq) body.classList.remove('a-loading');
    }

    function paint(d, r) {
      const days = dayDiff(r.from, r.to) + 1;
      const tl = $('#s-test-l', root);
      if ((d.tests > 0 || f.test) === tl.hidden) slide(tl, d.tests > 0 || f.test);
      const avg = d.total.orders ? Math.round(d.total.sales / d.total.orders) : 0;
      const prevLabel = days === 1 ? 'the day before' : 'the ' + days + ' days before';
      const delta = (now, was) => {
        if (!was) return `<span class="a-delta">nothing in ${prevLabel} to compare</span>`;
        const p = Math.round((now - was) / was * 100);
        if (p === 0) return `<span class="a-delta">same as ${prevLabel}</span>`;
        return `<span class="a-delta ${p > 0 ? 'is-up' : 'is-down'}">${p > 0 ? '▲' : '▼'} ${Math.abs(p)}% vs ${prevLabel}</span>`;
      };
      const tiles = $('#s-tiles', root);
      if (!tiles.children.length) {
        tiles.innerHTML = `
          <div class="a-tile is-hero"><span>sales</span><b id="s-t-sales">RM 0</b><span id="s-t-sales-d"></span></div>
          <div class="a-tile"><span>orders</span><b id="s-t-orders">0</b><span id="s-t-orders-d"></span></div>
          <div class="a-tile"><span>average order</span><b id="s-t-avg">RM 0</b></div>
          <div class="a-tile"><span>items sold</span><b id="s-t-items">0</b><span id="s-t-ref"></span></div>`;
      }
      tween($('#s-t-sales', root), d.total.sales, money);
      $('#s-t-sales-d', root).innerHTML = delta(d.total.sales, d.prev.sales);
      tween($('#s-t-orders', root), d.total.orders * 100, v => count(Math.round(v / 100)));
      $('#s-t-orders-d', root).innerHTML = delta(d.total.orders, d.prev.orders);
      tween($('#s-t-avg', root), avg, money);
      tween($('#s-t-items', root), d.items * 100, v => count(Math.round(v / 100)));
      $('#s-t-ref', root).textContent = d.refunds.orders ? plural(d.refunds.orders, 'refund') + ', ' + money(d.refunds.sales) + ' (not counted)' : '';

      // by day (by week past two months); a single day shows only its hours
      const dc = $('#s-days-card', root);
      if ((days > 1) === dc.hidden) slide(dc, days > 1);
      if (days > 1) {
        let pts = d.days.map(x => ({ label: dShort(x.d), long: dLong(x.d), v: x.sales, n: x.orders }));
        if (days > 62) {
          const w = [];
          d.days.forEach((x, i) => {
            if (i % 7 === 0) w.push({ label: dShort(x.d), long: 'week of ' + dShort(x.d), v: 0, n: 0 });
            w[w.length - 1].v += x.sales; w[w.length - 1].n += x.orders;
          });
          pts = w;
        }
        $('#s-days-h', root).textContent = days > 62 ? 'sales by week' : 'sales by day';
        columns($('#s-days', root), pts, { money: true, tip: p => [money(p.v), p.long + ' · ' + plural(p.n, 'order')], name: 'Sales by ' + (days > 62 ? 'week' : 'day') });
      }

      // hours: from the first to the last hour with orders, gaps filled
      const hs = d.hours.map(h => h.h);
      const hp = [];
      if (hs.length) for (let h = Math.min(...hs); h <= Math.max(...hs); h++) {
        const x = d.hours.find(y => y.h === h) || { orders: 0, sales: 0 };
        hp.push({ label: hourName(h), long: hourName(h) + ' to ' + hourName((h + 1) % 24), v: x.orders, s: x.sales });
      }
      columns($('#s-hours', root), hp, { tip: p => [plural(p.v, 'order'), p.long + ' · ' + money(p.s)], name: 'Orders per hour' });

      const wc = $('#s-wd-card', root);
      if ((days >= 14) === wc.hidden) slide(wc, days >= 14);
      if (days >= 14) {
        const wp = [1, 2, 3, 4, 5, 6, 7].map(w => { const x = d.weekdays.find(y => y.w === w) || { sales: 0, orders: 0 }; return { label: WD[w].slice(0, 3), long: WD[w] + 's', v: x.sales, n: x.orders }; });
        columns($('#s-wd', root), wp, { money: true, tip: p => [money(p.v), p.long + ' · ' + plural(p.n, 'order')], name: 'Sales by weekday' });
      }

      const brc = $('#s-br-card', root);
      if ((!f.branch && mine.length > 1) === brc.hidden) slide(brc, !f.branch && mine.length > 1);
      bars($('#s-br', root), d.branches.map(b => ({ k: b.id, label: b.name, v: b.sales, sub: plural(b.orders, 'order') })), money);
      bars($('#s-src', root), d.sources.map(x => ({ k: x.k, label: SRC[x.k] || x.k, v: x.sales, sub: plural(x.orders, 'order') })), money);
      bars($('#s-pay', root), d.methods.map(x => ({ k: x.k, label: PAY[x.k] || x.k, v: x.sales, sub: plural(x.orders, 'order') })), money);
      bars($('#s-cat', root), d.cats.map(x => ({ k: x.k, label: x.k, v: x.sales, sub: plural(x.qty, 'item') })), money);

      const top = $('#s-top', root), mx = Math.max(1, ...d.top.map(t => t.sales));
      $('#s-top-n', root).textContent = d.top.length ? 'top ' + d.top.length + ' by sales' : '';
      if (!d.top.length) { top.innerHTML = '<p class="a-empty">No sales in these dates yet.</p>'; }
      else {
        if (top.firstElementChild && top.firstElementChild.classList.contains('a-empty')) top.innerHTML = '';
        const imgs = {};
        (menuCache || []).forEach(m => { imgs[m.id] = m.img; });
        keyed(top, d.top.map((t, i) => Object.assign({ i }, t)), t => t.id, 'a-ti', t => `
          <span class="a-ti-rank">${t.i + 1}</span>${thumb(imgs[t.id] || '')}
          <div class="a-ti-name"><b>${esc(t.name)}</b><i style="width:${Math.max(2, t.sales / mx * 100).toFixed(1)}%"></i></div>
          <div class="a-ti-v"><b>${money(t.sales)}</b><span>${plural(t.qty, 'sold', 'sold')}</span></div>`);
      }
      bindMore(root);
    }

    $('#s-range', root).addEventListener('click', e => {
      const c = e.target.closest('[data-r]'); if (!c || c.dataset.r === f.range) return;
      if (c.dataset.r === 'custom') { const r = range(); f.from = r.from; f.to = r.to; }
      f.range = c.dataset.r; load();
    });
    $('#s-from', root).addEventListener('change', e => { f.from = e.target.value; load(); });
    $('#s-to', root).addEventListener('change', e => { f.to = e.target.value; load(); });
    if ($('#s-branch', root)) $('#s-branch', root).addEventListener('click', e => { const c = e.target.closest('[data-b]'); if (!c || c.dataset.b === f.branch) return; f.branch = c.dataset.b; load(); });
    $('#s-test', root).addEventListener('click', () => { f.test = !f.test; load(); });
    $('#s-csv', root).addEventListener('click', () => exportCsv(range(), f));
    if (!menuCache) call('fo_admin_menu').then(m => { menuCache = m.items; if (last) paint(last.d, last.r); }).catch(() => {});

    // the column charts follow the card's width
    load();
    st.live = () => { const r = range(); if (r.to === today()) load(); };
    listen();
  };
  let menuCache = null;

  // columns: [{label, long, v}] -> bars with ticks, hover/keyboard readout and a table
  function columns(host, pts, o) {
    if (!pts.length) { host.innerHTML = '<p class="a-empty">No orders in these dates yet.</p>'; return; }
    const maxV = Math.max(...pts.map(p => p.v));
    const ticks = niceTicks(maxV, o.money ? 100 : 1);
    const top = ticks[ticks.length - 1] || 1;
    const fmt = o.money ? (top / 100 >= 10000 ? moneyShort : money) : count;
    let ch = $('.a-chart', host);
    const same = ch && ch._n === pts.length;
    if (!same) {
      host.innerHTML = `
        <div class="a-chart" tabindex="0" role="group" aria-label="${esc(o.name)}. Use the arrow keys to read each bar.">
          <div class="a-gls"></div><div class="a-cols">${pts.map((p, i) => `<div class="a-col" data-i="${i}"><i style="animation-delay:${calm ? 0 : Math.min(i * 18, 400)}ms"></i></div>`).join('')}</div>
          <div class="a-tip" aria-live="polite"></div></div>
        <div class="a-xs"></div>
        <details class="a-more"><summary>see the numbers</summary><div class="a-more-body"></div></details>`;
      ch = $('.a-chart', host);
      ch._n = pts.length;
      bindChart(ch);
    }
    ch._pts = pts; ch._o = o;
    $('.a-gls', ch).innerHTML = ticks.map((t, i) => `<div class="a-gl${i === 0 ? ' is-base' : ''}" style="bottom:${t / top * 100}%"><span>${fmt(t)}</span></div>`).join('');
    $$('.a-col', ch).forEach((c, i) => {
      const v = pts[i].v;
      c.querySelector('i').style.height = (v ? Math.max(1.5, v / top * 100) : 0) + '%';
      c.classList.toggle('is-zero', !v);
    });
    // a handful of x labels, spread out
    const fit = Math.max(2, Math.floor(((host.clientWidth || 600) - 54) / 58));
    const every = Math.max(1, Math.ceil(pts.length / fit));
    $('.a-xs', host).innerHTML = pts.map((p, i) => i % every === 0 ? `<span style="left:${(i + .5) / pts.length * 100}%">${esc(p.label)}</span>` : '').join('');
    const tb = o.table || { head: [o.money ? 'sales' : 'orders', o.money ? 'orders' : 'sales'], row: p => [o.money ? money(p.v) : count(p.v), o.money ? count(p.n) : money(p.s)] };
    $('.a-more-body', host).innerHTML = `<table class="a-table"><thead><tr><th></th>${tb.head.map(h => `<th class="is-n">${esc(h)}</th>`).join('')}</tr></thead><tbody>
      ${pts.map(p => `<tr><td>${esc(p.long)}</td>${tb.row(p).map(v => `<td class="is-n">${esc(v)}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
  }
  function niceTicks(max, least) {
    if (!max) return [0, least];
    const raw = max / 4, p = Math.pow(10, Math.floor(Math.log10(raw)));
    const step = Math.max(least, [1, 2, 2.5, 5, 10].map(m => m * p).find(s => s >= raw) || 10 * p);
    const n = Math.ceil(max / step);
    return Array.from({ length: n + 1 }, (_, i) => i * step);
  }
  function bindChart(ch) {
    const tip = $('.a-tip', ch);
    let idx = -1;
    const show = i => {
      const pts = ch._pts, o = ch._o;
      if (i < 0 || i >= pts.length) return;
      idx = i;
      const col = $$('.a-col', ch)[i], bar = col.firstElementChild;
      $$('.a-col', ch).forEach((c, j) => { c.classList.toggle('is-hl', j === i); });
      const [big, small] = o.tip(pts[i]);
      tip.innerHTML = '';
      const b = document.createElement('b'); b.textContent = big;
      const s = document.createElement('span'); s.textContent = small;
      tip.append(b, s);
      const x = col.offsetLeft + col.offsetWidth / 2;
      const y = ch.offsetHeight - bar.offsetHeight;
      const w = tip.offsetWidth || 140;
      tip.style.left = Math.min(Math.max(x, w / 2 - 54), ch.offsetWidth - w / 2) + 'px';
      tip.style.top = Math.max(y - 6, 52) + 'px';
      tip.classList.add('is-on');
    };
    const hide = () => { idx = -1; tip.classList.remove('is-on'); $$('.a-col', ch).forEach(c => c.classList.remove('is-hl')); };
    ch.addEventListener('pointermove', e => {
      const cols = $$('.a-col', ch), r = ch.getBoundingClientRect();
      const i = Math.floor((e.clientX - r.left) / r.width * cols.length);
      if (i !== idx) show(Math.max(0, Math.min(cols.length - 1, i)));
    });
    ch.addEventListener('pointerleave', hide);
    ch.addEventListener('focus', () => show(idx < 0 ? ch._pts.length - 1 : idx));
    ch.addEventListener('blur', hide);
    ch.addEventListener('keydown', e => {
      if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') { e.preventDefault(); show(Math.max(0, Math.min(ch._pts.length - 1, idx + (e.key === 'ArrowRight' ? 1 : -1)))); }
      if (e.key === 'Escape') hide();
    });
  }
  // horizontal bars: label, bar, value at the tip
  function bars(host, list, fmt) {
    if (!list.length) { host.innerHTML = '<p class="a-empty">Nothing yet.</p>'; return; }
    const mx = Math.max(1, ...list.map(x => x.v)), total = list.reduce((a, x) => a + x.v, 0) || 1;
    const sig = list.map(x => x.k).join('|');
    if (host._sig !== sig) {
      host._sig = sig;
      host.innerHTML = list.map(x => `<div class="a-bar"><div class="a-bar-l"></div><div class="a-bar-t"><i style="width:0"></i><span></span></div></div>`).join('');
      void host.offsetWidth;
    }
    $$('.a-bar', host).forEach((row, i) => {
      const x = list[i];
      const l = row.firstElementChild;
      l.textContent = x.label;
      if (x.sub) { const s = document.createElement('small'); s.textContent = x.sub; l.appendChild(s); }
      l.title = x.label;
      // the bar's share of the longest one; its value sits at the tip
      requestAnimationFrame(() => { row.querySelector('i').style.width = 'calc((100% - 132px) * ' + (x.v / mx).toFixed(4) + ')'; });
      row.querySelector('span').textContent = fmt(x.v) + ' · ' + Math.round(x.v / total * 100) + '%';
    });
  }

  async function exportCsv(r, f) {
    const btn = $('#s-csv');
    btn.disabled = true;
    try {
      const rows = await call('fo_admin_export', { p_from: r.from, p_to: r.to, p_branch: f.branch || null, p_test: !!f.test });
      if (!rows.length) { toast('No orders in these dates to download.'); return; }
      const q = v => { const s = String(v == null ? '' : v); return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
      const head = ['Date', 'Time', 'Branch', 'Order no.', 'How they ordered', 'Dine-in or takeaway', 'Items', 'Total (RM)', 'Paid by', 'Test order'];
      const lines = [head].concat(rows.map(x => [x[0], x[1], x[2], x[3], SRC[x[4]] || x[4], x[5], x[6], (x[7] / 100).toFixed(2), PAY[x[8]] || x[8], x[9] ? 'yes' : '']));
      const csv = '﻿' + lines.map(l => l.map(q).join(',')).join('\r\n');
      const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
      a.download = `fluffed-sales-${r.from}-to-${r.to}${f.branch ? '-' + f.branch : ''}.csv`;
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 4000);
      toast(plural(rows.length, 'order') + ' downloaded. It opens in Excel or Google Sheets.');
    } catch (x) { if (x.message !== 'auth') toast(say(x)); }
    finally { btn.disabled = false; }
  }

  /* ================= menu ================= */
  const STATIONS = [{ id: 'cakes', label: 'cakes' }, { id: 'kitchen', label: 'kitchen' }, { id: 'bar', label: 'drinks' }];
  const stationName = id => (STATIONS.find(s => s.id === id) || {}).label || id;

  VIEWS.menu = main => {
    const mine = myBranches();
    const root = view(main, `
      <div class="a-head"><div><h1 class="q-h">menu</h1><p id="m-sum"></p></div>
        ${isOwner() ? '<button class="q-btn" type="button" id="m-add">add an item</button>' : ''}</div>
      ${isOwner() ? '' : '<div class="a-note"><span>Only an owner can change items and prices. You can mark things sold out or hide them at your branch: tap an item.</span></div>'}
      <div class="a-note" id="m-samples" hidden></div>
      <div id="m-list" class="a-cat"></div>`);
    let data = null;

    async function load() {
      try { data = await call('fo_admin_menu'); menuCache = data.items; paint(); }
      catch (x) { if (x.message !== 'auth') toast(say(x)); }
    }
    function cats() {
      const out = [];
      data.items.forEach(m => { if (!out.includes(m.cat)) out.push(m.cat); });
      return out;
    }
    function paint() {
      if (!root.isConnected) return;
      const items = data.items;
      $('#m-sum', root).textContent = plural(items.filter(m => m.active).length, 'item') + ' on the menu' + (items.some(m => !m.active) ? ', ' + count(items.filter(m => !m.active).length) + ' taken off' : '');
      const samples = items.filter(m => m.sample && m.active).length;
      const sn = $('#m-samples', root);
      if (samples) sn.innerHTML = `<span><b>${plural(samples, 'item is a sample', 'items are samples')}</b> we made up to fill the menu (marked "sample"). Edit them into the café's real dishes, or take them off.</span>`;
      if (!!samples === sn.hidden) slide(sn, !!samples);
      const rows = [];
      cats().forEach(c => {
        const list = items.filter(m => m.cat === c);
        rows.push({ k: 'cat:' + c, cat: c, n: list.length });
        list.forEach((m, i) => rows.push({ k: m.id, m, i, n: list.length }));
      });
      keyed($('#m-list', root), rows, r => r.k, r => r.cat ? 'a-cat-h' : 'a-item' + (r.m.active ? '' : ' is-off'), r => r.cat
        ? `<h3>${esc(r.cat)}</h3><span>${plural(r.n, 'item')}</span>`
        : itemRow(r.m, r.i, r.n));
    }
    function itemRow(m, i, n) {
      const tags = [];
      if (m.sample) tags.push('<span class="a-tag is-warn">sample</span>');
      if (!m.active) tags.push('<span class="a-tag is-dim">taken off the menu</span>');
      tags.push(`<span class="a-tag">${esc(stationName(m.station))}</span>`);
      const hid = m.hidden.filter(b => mine.includes(b));
      if (m.active && hid.length) tags.push(`<span class="a-tag is-dim">not at ${esc(hid.length === mine.length ? 'any branch' : hid.map(branchName).join(', '))}</span>`);
      const out = mine.filter(b => m.out.includes(b) || (m.left[b] != null && m.left[b] <= 0));
      if (m.active && out.length) tags.push(`<span class="a-tag is-warn">sold out at ${esc(out.length === mine.length && mine.length > 1 ? 'every branch' : out.map(branchName).join(', '))}</span>`);
      return `${thumb(m.img)}
        <div class="a-item-t"><b>${esc(m.name)}</b>${m.about ? `<p>${esc(m.about)}</p>` : ''}<div class="a-tags">${tags.join('')}</div></div>
        <div class="a-item-r"><span class="a-price">${money(m.price)}</span>
          ${isOwner() ? `<div class="a-move"><button type="button" data-up aria-label="Move ${esc(m.name)} up"${i === 0 ? ' disabled' : ''}>↑</button><button type="button" data-down aria-label="Move ${esc(m.name)} down"${i === n - 1 ? ' disabled' : ''}>↓</button></div>` : ''}</div>`;
    }

    $('#m-list', root).addEventListener('click', async e => {
      const row = e.target.closest('.a-item');
      if (!row || !data) return;
      const m = data.items.find(x => x.id === row.dataset.k);
      if (!m) return;
      const mv = e.target.closest('[data-up],[data-down]');
      if (mv) {
        e.stopPropagation();
        const dir = mv.hasAttribute('data-up') ? -1 : 1;
        const list = data.items.filter(x => x.cat === m.cat), i = list.indexOf(m), j = i + dir;
        if (j < 0 || j >= list.length) return;
        // move it here first, then tell the database
        const a = data.items.indexOf(m), b = data.items.indexOf(list[j]);
        data.items[a] = list[j]; data.items[b] = m;
        paint();
        try { await call('fo_admin_item_move', { p_id: m.id, p_dir: dir }); } catch (x) { if (x.message !== 'auth') { toast(say(x)); load(); } }
        return;
      }
      editItem(m, data, mine, load);
    });
    if ($('#m-add', root)) $('#m-add', root).addEventListener('click', () => editItem(null, data, mine, load));
    st.live = m => { if (m && m.type === 'menu') load(); };
    listen();
    load();
  };

  function editItem(m, data, mine, reload) {
    const owner = isOwner(), isNew = !m;
    const it = Object.assign({ id: '', name: '', about: '', price: 0, img: '', station: 'cakes', cat: '', active: true, hidden: [], out: [], left: {} }, m || {});
    const allCats = [];
    (data ? data.items : []).forEach(x => { if (!allCats.includes(x.cat)) allCats.push(x.cat); });
    if (!it.cat) it.cat = allCats[0] || 'cakes';
    const priceText = it.price ? String(it.price / 100 % 1 ? (it.price / 100).toFixed(2) : it.price / 100) : '';
    const ro = owner ? '' : ' disabled';
    const sh = FO.sheet(`
      <div class="o-sh-top is-sticky"><div><h2 class="q-h">${isNew ? 'new item' : 'edit item'}</h2>
        ${isNew ? '' : `<p class="q-quiet q-keep">${esc(it.name)}</p>`}</div>
        <button class="o-x" type="button" data-close aria-label="Close">×</button></div>
      <form class="a-edit" id="e-form" novalidate>
        <div class="a-photo">
          <div class="a-photo-box${it.img ? '' : ' is-blank'}" id="e-pic"><img src="${esc(picSrc(it.img))}" alt=""${isPhoto(it.img) ? ' class="is-photo"' : ''}></div>
          <div class="a-photo-acts">
            ${owner ? `<label class="q-btn is-ghost" for="e-file" id="e-file-l">${it.img ? 'change photo' : 'add a photo'}</label>
            <input class="a-file" id="e-file" type="file" accept="image/*">
            <button class="q-link" type="button" id="e-nopic"${it.img ? '' : ' hidden'}>remove photo</button>
            <p class="a-hint" style="margin:0">A square-ish photo works best. It's made smaller before it uploads.</p>` : '<p class="a-hint" style="margin:0">Only an owner can change the photo.</p>'}
          </div>
        </div>
        <div><label class="q-label" for="e-name">name</label><input class="q-input" id="e-name" maxlength="60" value="${esc(it.name)}" placeholder="e.g. Pandan Gula Melaka Cake"${ro}></div>
        <div><label class="q-label" for="e-about">description</label><textarea class="q-input o-note" id="e-about" maxlength="240" rows="2" placeholder="What's in it, in a sentence"${ro}>${esc(it.about)}</textarea></div>
        <div class="a-row2">
          <div><label class="q-label">category</label>
            <div class="a-chips" id="e-cats">${allCats.map(c => `<button class="s-chip${c === it.cat ? ' is-on' : ''}" type="button" data-cat="${esc(c)}"${ro}>${esc(c)}</button>`).join('')}${owner ? '<button class="s-chip" type="button" data-cat="+">+ new</button>' : ''}</div>
            <input class="q-input a-newcat" id="e-newcat" maxlength="30" placeholder="new category, e.g. pastries" hidden></div>
          <div><label class="q-label" for="e-price">price</label><div class="a-money"><span>RM</span><input class="q-input" id="e-price" inputmode="decimal" maxlength="8" value="${esc(priceText)}" placeholder="15"${ro}></div></div>
        </div>
        <div><label class="q-label">made at</label>
          <div class="a-chips" id="e-stations">${STATIONS.map(s => `<button class="s-chip${s.id === it.station ? ' is-on' : ''}" type="button" data-st="${s.id}"${ro}>${s.label}</button>`).join('')}</div>
          <p class="a-hint" style="margin-top:6px">Decides which kitchen screen and printer gets it.</p></div>
        <div class="a-line"><div><b>on the menu</b><span>Off takes it off everywhere for now, without deleting it.</span></div>
          <button class="a-switch" type="button" role="switch" id="e-active" aria-checked="${it.active}" aria-label="On the menu"${ro}></button></div>
        ${isNew ? '' : `<div><h3 class="a-h3">at each branch <small>changes straight away</small></h3>
          <div id="e-branches">${mine.map(b => {
            const shown = !it.hidden.includes(b), out = it.out.includes(b) || (it.left[b] != null && it.left[b] <= 0);
            return `<div class="a-line"><div><b>${esc(branchName(b))}</b><span>${it.left[b] != null ? it.left[b] + ' counted in stock' : 'stock not counted'}</span></div>
              <div class="a-line-sw"><label>on menu<button class="a-switch" type="button" role="switch" data-b="${esc(b)}" data-what="hidden" aria-checked="${shown}" aria-label="On the menu at ${esc(branchName(b))}"></button></label>
              <label>sold out<button class="a-switch is-warn" type="button" role="switch" data-b="${esc(b)}" data-what="out" aria-checked="${out}" aria-label="Sold out today at ${esc(branchName(b))}"></button></label></div></div>`;
          }).join('')}</div></div>`}
        ${owner ? `<div><h3 class="a-h3">how customers see it</h3><div class="a-preview" id="e-preview"></div></div>` : ''}
        <p class="a-msg" id="e-msg" role="alert"></p>
        ${owner ? `<div class="a-bar-actions">
          <button class="q-btn" type="submit" id="e-save">${isNew ? 'add to the menu' : 'save'}</button>
          ${isNew ? '' : '<button class="q-btn is-ghost a-danger" type="button" id="e-del" style="flex:none">delete</button>'}</div>` : ''}
      </form>`, { full: true, label: isNew ? 'New item' : 'Edit ' + it.name });
    const c = sh.card;
    let busyPic = false;

    const val = () => {
      const on = $('#e-cats .is-on', c);
      return {
        id: it.id, name: $('#e-name', c).value.trim(), about: $('#e-about', c).value.trim(),
        cat: (on && on.dataset.cat !== '+' ? on.dataset.cat : $('#e-newcat', c).value).trim().toLowerCase(),
        priceText: $('#e-price', c).value.trim().replace(/^rm\s*/i, ''), img: it.img,
        station: ($('#e-stations .is-on', c) || { dataset: {} }).dataset.st || 'cakes',
        active: $('#e-active', c).getAttribute('aria-checked') === 'true'
      };
    };
    function preview() {
      const p = $('#e-preview', c);
      if (!p) return;
      const v = val(), sen = /^\d+(\.\d{1,2})?$/.test(v.priceText) ? Math.round(parseFloat(v.priceText) * 100) : 0;
      p.innerHTML = `<article class="o-item">
        <div class="o-pic${v.img ? '' : ' is-blank'}">${v.img ? `<img src="${esc(picSrc(v.img))}" alt=""${isPhoto(v.img) ? ' class="is-photo"' : ''}>` : `<img src="${ROOT}img/cloud-sticker.png" alt="">`}</div>
        <div class="o-txt"><h4>${esc(v.name || 'Item name')}</h4>${v.about ? `<p>${esc(v.about)}</p>` : ''}</div>
        <span class="o-price">${FO.rm(sen)}</span>
        <div class="o-qty"><button class="o-add" type="button" tabindex="-1">add</button></div></article>`;
    }
    preview();
    c.addEventListener('input', preview);

    $$('#e-cats [data-cat]', c).forEach(b => b.addEventListener('click', () => {
      const nc = $('#e-newcat', c);
      $$('#e-cats .s-chip', c).forEach(x => x.classList.toggle('is-on', x === b));
      const want = b.dataset.cat === '+';
      if (want === nc.hidden) { slide(nc, want); if (want) setTimeout(() => nc.focus(), 50); }
    }));
    $$('#e-stations [data-st]', c).forEach(b => b.addEventListener('click', () => $$('#e-stations .s-chip', c).forEach(x => x.classList.toggle('is-on', x === b))));
    $('#e-active', c).addEventListener('click', e => { const s = e.currentTarget; s.setAttribute('aria-checked', String(s.getAttribute('aria-checked') !== 'true')); });

    // per branch: these save at once
    $$('#e-branches [data-what]', c).forEach(sw => sw.addEventListener('click', async () => {
      const on = sw.getAttribute('aria-checked') !== 'true';
      sw.setAttribute('aria-checked', String(on));
      sw.disabled = true;
      const what = sw.dataset.what, b = sw.dataset.b;
      try {
        await call('fo_admin_item_branch', { p_item: it.id, p_branch: b, p_what: what, p_on: what === 'hidden' ? !on : on });
        toast(what === 'hidden' ? (on ? 'Back on the menu at ' : 'Taken off the menu at ') + branchName(b) + '.'
          : (on ? 'Sold out today at ' : 'Back on at ') + branchName(b) + '.');
        reload && reload();
      } catch (x) { sw.setAttribute('aria-checked', String(!on)); if (x.message !== 'auth') toast(say(x)); }
      sw.disabled = false;
    }));

    // photo
    const file = $('#e-file', c);
    if (file) file.addEventListener('change', async () => {
      const f = file.files && file.files[0];
      file.value = '';
      if (!f) return;
      if (!/^image\//.test(f.type) && f.type) { toast(SAY['bad-photo']); return; }
      const box = $('#e-pic', c), img = $('img', box);
      const was = it.img;
      busyPic = true;
      box.classList.add('is-busy');
      try {
        const blob = await shrink(f);
        const local = URL.createObjectURL(blob);
        box.classList.remove('is-blank');
        img.src = local; img.className = 'is-photo';
        if (!calm) img.animate([{ opacity: 0, transform: 'scale(.92)' }, { opacity: 1, transform: 'none' }], { duration: 450, easing: SPRING });
        it.img = await upload(blob);
        preview();
        $('#e-nopic', c).hidden = false;
        $('#e-file-l', c).textContent = 'change photo';
        msg($('#e-msg', c), 'Photo uploaded. Press ' + (isNew ? '"add to the menu"' : 'save') + ' to keep it.', true);
      } catch (x) {
        it.img = was;
        img.src = picSrc(was); img.className = isPhoto(was) ? 'is-photo' : '';
        box.classList.toggle('is-blank', !was);
        msg($('#e-msg', c), say(x));
      }
      box.classList.remove('is-busy');
      busyPic = false;
    });
    const nopic = $('#e-nopic', c);
    if (nopic) nopic.addEventListener('click', () => {
      it.img = '';
      const box = $('#e-pic', c), img = $('img', box);
      box.classList.add('is-blank'); img.src = picSrc(''); img.className = '';
      nopic.hidden = true;
      $('#e-file-l', c).textContent = 'add a photo';
      preview();
    });

    const form = $('#e-form', c);
    form.addEventListener('submit', async e => {
      e.preventDefault();
      if (!owner) return;
      if (busyPic) { msg($('#e-msg', c), 'Wait a moment, the photo is still uploading.'); return; }
      const v = val();
      if (!v.name) { msg($('#e-msg', c), 'Give the item a name.'); $('#e-name', c).focus(); return; }
      if (!/^\d+(\.\d{1,2})?$/.test(v.priceText)) { msg($('#e-msg', c), 'Type the price in ringgit, like 15 or 15.50.'); $('#e-price', c).focus(); return; }
      if (!v.cat) { msg($('#e-msg', c), 'Pick or type a category.'); return; }
      const sen = Math.round(parseFloat(v.priceText) * 100);
      const btn = $('#e-save', c);
      btn.disabled = true;
      try {
        await call('fo_admin_item_save', { p_item: { id: v.id, name: v.name, about: v.about, cat: v.cat, price: String(sen), img: v.img, station: v.station, active: v.active } });
        sh.close();
        toast(isNew ? v.name + ' is on the menu.' : 'Saved. Every screen has the change.');
        reload && reload();
      } catch (x) { btn.disabled = false; msg($('#e-msg', c), say(x)); }
    });
    const del = $('#e-del', c);
    if (del) del.addEventListener('click', async () => {
      if (!sure(del, 'delete for good?')) return;
      del.disabled = true;
      try {
        await call('fo_admin_item_remove', { p_id: it.id });
        sh.close();
        toast(it.name + ' deleted. Past sales keep its name.');
        reload && reload();
      } catch (x) { del.disabled = false; msg($('#e-msg', c), say(x)); }
    });
  }

  /* ================= stock ================= */
  VIEWS.stock = main => {
    const mine = myBranches();
    let bid = localStorage.getItem('fo-admin-stock') || mine[0];
    if (!mine.includes(bid)) bid = mine[0];
    const root = view(main, `
      <div class="a-head"><div><h1 class="q-h">stock</h1><p>Type what's on the shelf. Each sale takes one off; at 0 it shows sold out on every screen.</p></div>
        <span class="a-live" id="k-live">live</span></div>
      ${mine.length > 1 ? `<div class="a-filters" id="k-branch">${mine.map(b => `<button class="s-chip" type="button" data-b="${esc(b)}">${esc(branchName(b))}</button>`).join('')}</div>` : ''}
      <div class="a-card"><div id="k-list" class="a-stock"></div></div>
      <div class="a-card"><h3>recent changes</h3><div class="a-log" id="k-log"></div></div>`);
    let data = null;
    const pending = new Map();   // item id -> timer, while a change waits to be saved
    const opened = new Set();    // rows showing "warn when / wasted / stop counting"

    function chips() { $$('#k-branch .s-chip', root).forEach(c => c.classList.toggle('is-on', c.dataset.b === bid)); }
    async function load(fresh) {
      chips();
      const list = $('#k-list', root);
      if (fresh) list.classList.add('a-loading');
      try {
        const d = await call('fo_admin_stock', { p_branch: bid });
        if (!root.isConnected || d == null) return;
        data = d;
        paint(fresh);
        $('#k-live', root).classList.remove('is-off');
      } catch (x) { if (x.message !== 'auth') { toast(say(x)); $('#k-live', root).classList.add('is-off'); } }
      list.classList.remove('a-loading');
    }
    function stateCls(x) { return !x.counted ? '' : x.qty <= 0 ? ' is-out' : x.qty <= x.low ? ' is-low' : ''; }
    function paint(fresh) {
      const list = $('#k-list', root);
      if (fresh) list.innerHTML = '';
      const rows = [];
      let cat = null;
      data.items.forEach(x => {
        if (x.cat !== cat) { cat = x.cat; rows.push({ k: 'cat:' + cat, cat }); }
        rows.push({ k: x.id, x });
      });
      // rows being typed in keep what's typed
      const focused = document.activeElement && document.activeElement.closest('.a-st');
      rows.forEach(r => {
        if (r.cat) return;
        const el = list.querySelector(`.a-st[data-k="${CSS.escape(r.k)}"]`);
        if (el && (el === focused || pending.has(r.k))) r.keep = true;
      });
      keyed(list, rows, r => r.k, r => r.cat ? 'a-cat-h' : 'a-st', r => {
        if (r.cat) return `<h3 style="font-size:24px">${esc(r.cat)}</h3>`;
        const el = list.querySelector(`.a-st[data-k="${CSS.escape(r.k)}"]`);
        if (r.keep && el) return el._h;
        const x = r.x;
        return `<div class="a-st-main">${thumb(x.img)}
            <div class="a-st-name" data-more><b>${esc(x.name)}</b><span>${x.counted ? '' : 'not counted · '}${x.soldToday ? count(x.soldToday) + ' sold today' : 'none sold today'}${x.active ? '' : ' · not on the menu here'}${x.marked ? ' · marked sold out' : ''}</span></div>
            <div class="a-step"><button type="button" data-d="-1" aria-label="One less ${esc(x.name)}">−</button>
              <input type="text" inputmode="numeric" maxlength="4" class="${stateCls(x).trim()}" value="${x.counted ? x.qty : ''}" placeholder="–" aria-label="${esc(x.name)} in stock">
              <button type="button" data-d="1" aria-label="One more ${esc(x.name)}">+</button></div></div>
          <div class="a-st-more"${opened.has(x.id) ? '' : ' hidden'}><div class="a-st-more-in">
            <label>warn when down to <input type="text" inputmode="numeric" maxlength="3" data-low value="${x.low}"></label>
            <label>wasted <input type="text" inputmode="numeric" maxlength="3" data-waste placeholder="0"></label><button class="a-small-btn" type="button" data-waste-go>take off</button>
            ${x.counted ? '<button class="q-link" type="button" data-stop>stop counting</button>' : ''}
          </div></div>`;
      });
      const log = $('#k-log', root);
      const why = { count: 'counted', add: 'added', waste: 'threw away', stop: 'stopped counting' };
      log.innerHTML = data.log.length ? data.log.map(l => `<p><b>${esc(l.by)}</b> ${why[l.reason] || l.reason} ${esc(l.name)}: ${l.before == null ? 'not counted' : l.before} → ${l.after == null ? 'not counted' : l.after} <span>· ${clock(l.at)}, ${ago(l.at)}</span></p>`).join('')
        : '<p class="a-empty" style="padding:8px">Nothing changed yet. Type a number above to start counting an item.</p>';
    }
    const itemOf = row => data && data.items.find(x => x.id === row.dataset.k);
    function save(row, reason, qty, low, wait) {
      const id = row.dataset.k;
      clearTimeout(pending.get(id));
      pending.set(id, setTimeout(async () => {
        pending.delete(id);
        const inp = $('.a-step input', row);
        try {
          const r = await call('fo_admin_stock_set', { p_branch: bid, p_item: id, p_reason: reason, p_qty: qty, p_low: low });
          const x = itemOf(row);
          if (x) { x.counted = r.qty != null; x.qty = r.qty; x.low = r.low; }
          if (document.activeElement !== inp) inp.value = r.qty == null ? '' : r.qty;
          inp.className = stateCls(x || { counted: r.qty != null, qty: r.qty, low: r.low }).trim();
          inp.classList.add('is-saved');
          setTimeout(() => inp.classList.remove('is-saved'), 900);
          row._h = null;
          load();
        } catch (x) { if (x.message !== 'auth') toast(say(x)); load(); }
      }, wait == null ? 600 : wait));
    }
    const list = $('#k-list', root);
    list.addEventListener('click', e => {
      const row = e.target.closest('.a-st');
      if (!row) return;
      const x = itemOf(row);
      const step = e.target.closest('[data-d]');
      if (step) {
        const inp = $('.a-step input', row);
        const n = Math.max(0, (parseInt(inp.value, 10) || 0) + Number(step.dataset.d));
        inp.value = n;
        inp.className = stateCls({ counted: true, qty: n, low: x ? x.low : 3 }).trim();
        save(row, 'count', n, null, 700);
        return;
      }
      if (e.target.closest('[data-more]')) {
        const m = $('.a-st-more', row), show = m.hidden;
        if (show) opened.add(row.dataset.k); else opened.delete(row.dataset.k);
        slide(m, show);
        return;
      }
      if (e.target.closest('[data-waste-go]')) {
        const w = parseInt($('[data-waste]', row).value, 10);
        if (!(w > 0)) { $('[data-waste]', row).focus(); return; }
        $('[data-waste]', row).value = '';
        save(row, 'waste', w, null, 0);
        toast(w + ' ' + (x ? x.name : '') + ' taken off as wasted.');
        return;
      }
      const stop = e.target.closest('[data-stop]');
      if (stop) { if (!sure(stop, 'stop counting · sure?')) return; save(row, 'stop', null, null, 0); }
    });
    list.addEventListener('input', e => {
      const row = e.target.closest('.a-st');
      if (!row) return;
      const v = e.target.value.replace(/\D/g, '');
      if (v !== e.target.value) e.target.value = v;
      const x = itemOf(row);
      if (e.target.matches('.a-step input')) {
        if (v === '') { if (x && x.counted) save(row, 'stop', null, null, 1500); return; }
        e.target.className = stateCls({ counted: true, qty: +v, low: x ? x.low : 3 }).trim();
        save(row, 'count', +v, null, 900);
      } else if (e.target.matches('[data-low]') && v !== '' && x && x.counted) {
        save(row, 'count', x.qty, +v, 900);
      }
    });
    list.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.matches('input')) e.target.blur(); });
    if ($('#k-branch', root)) $('#k-branch', root).addEventListener('click', e => {
      const c = e.target.closest('[data-b]'); if (!c || c.dataset.b === bid) return;
      bid = c.dataset.b; localStorage.setItem('fo-admin-stock', bid); load(true);
    });
    st.live = m => { if (!m || !m.branch || m.branch === bid) load(); };
    listen();
    load(true);
    const timer = setInterval(() => { if (document.visibilityState === 'visible') load(); }, 45000);
    st.leave = () => { clearInterval(timer); pending.forEach(t => clearTimeout(t)); };
  };

  /* ================= team ================= */
  VIEWS.team = main => {
    const all = C.branches.map(b => b.id);
    const root = view(main, `
      <div class="a-head"><div><h1 class="q-h">team</h1><p>Owners see everything. Managers see their branches and can count stock and mark things sold out.</p></div></div>
      <div class="a-people" id="p-list"></div>
      <div class="a-card"><h3>add someone</h3>
        <form class="a-edit" id="p-add" novalidate>
          <div><label class="q-label" for="p-name">their name</label><input class="q-input" id="p-name" maxlength="40" placeholder="e.g. Mei Ling"></div>
          <div><label class="q-label">they are</label><div class="a-chips" id="p-role">
            <button class="s-chip is-on" type="button" data-role="manager">a manager</button><button class="s-chip" type="button" data-role="owner">an owner</button></div></div>
          <div id="p-bwrap"><label class="q-label">their branches</label><div class="a-chips" id="p-br">${all.map(b => `<button class="s-chip" type="button" data-b="${esc(b)}">${esc(branchName(b))}</button>`).join('')}</div></div>
          <p class="a-msg" id="p-msg" role="alert"></p>
          <button class="q-btn" type="submit" style="align-self:flex-start">make their link</button>
          <p class="a-hint" style="margin:0">They get a link that works once, for 7 days. They pick their own sign-in name and passcode there.</p>
        </form></div>`);
    let people = [];

    async function load() {
      try { people = await call('fo_admin_team'); paint(); } catch (x) { if (x.message !== 'auth') toast(say(x)); }
    }
    function paint() {
      keyed($('#p-list', root), people, p => p.id, 'a-person', p => {
        const where = p.role === 'owner' ? 'owner · every branch' : 'manager · ' + (p.branches.length ? p.branches.map(branchName).join(', ') : 'no branches');
        const state = p.joined ? 'signs in as ' + esc(p.login) + (p.seenAt ? ' · last seen ' + ago(p.seenAt) : '')
          : p.linkOpen ? 'hasn\'t opened their link yet' : 'their link has expired';
        return `<span class="a-av">${esc(first(p.name).slice(0, 1))}</span>
          <div class="a-person-t"><b class="q-keep">${esc(p.name)}${p.me ? ' (you)' : ''}</b><span>${esc(where)}</span><span>${state}</span></div>
          <div class="a-person-acts">
            <button class="a-small-btn is-ghost" type="button" data-edit>change</button>
            <button class="a-small-btn is-ghost" type="button" data-link>${p.joined ? 'new passcode link' : 'new link'}</button>
            ${p.me ? '' : '<button class="a-small-btn is-ghost a-danger" type="button" data-rm>remove</button>'}</div>`;
      });
    }
    $('#p-list', root).addEventListener('click', async e => {
      const row = e.target.closest('.a-person');
      if (!row) return;
      const p = people.find(x => x.id === row.dataset.k);
      if (!p) return;
      if (e.target.closest('[data-link]')) {
        try { const r = await call('fo_admin_relink', { p_id: p.id }); linkSheet(p.name, r.code, p.joined); load(); } catch (x) { if (x.message !== 'auth') toast(say(x)); }
      } else if (e.target.closest('[data-rm]')) {
        const b = e.target.closest('[data-rm]');
        if (!sure(b, 'remove · sure?')) return;
        try { await call('fo_admin_member_remove', { p_id: p.id }); toast(p.name + ' can no longer sign in.'); load(); } catch (x) { if (x.message !== 'auth') toast(say(x)); }
      } else if (e.target.closest('[data-edit]')) memberSheet(p, all, load);
    });
    const form = $('#p-add', root);
    let role = 'manager';
    $('#p-role', root).addEventListener('click', e => {
      const c = e.target.closest('[data-role]'); if (!c) return;
      role = c.dataset.role;
      $$('#p-role .s-chip', root).forEach(x => x.classList.toggle('is-on', x === c));
      const w = $('#p-bwrap', root);
      if ((role === 'manager') === w.hidden) slide(w, role === 'manager');
    });
    $('#p-br', root).addEventListener('click', e => { const c = e.target.closest('[data-b]'); if (c) c.classList.toggle('is-on'); });
    form.addEventListener('submit', async e => {
      e.preventDefault();
      const name = $('#p-name', root).value.trim();
      const bs = $$('#p-br .is-on', root).map(c => c.dataset.b);
      if (!name) { msg($('#p-msg', root), 'Type their name.'); return; }
      if (role === 'manager' && !bs.length) { msg($('#p-msg', root), 'Pick at least one branch for a manager.'); return; }
      const btn = $('[type=submit]', form);
      btn.disabled = true;
      try {
        const r = await call('fo_admin_invite', { p_name: name, p_role: role, p_branches: bs });
        msg($('#p-msg', root), '');
        $('#p-name', root).value = '';
        $$('#p-br .is-on', root).forEach(c => c.classList.remove('is-on'));
        linkSheet(name, r.code, false);
        load();
      } catch (x) { msg($('#p-msg', root), say(x)); }
      btn.disabled = false;
    });
    load();
  };

  function linkSheet(name, code, reset) {
    const link = location.origin + location.pathname + '#invite=' + code;
    const text = reset ? `Hi ${first(name)}, here's a link to set a new passcode for Fluffle, the Fluffed dashboard. It works once, for 7 days: ${link}`
      : `Hi ${first(name)}, here's your link to Fluffle, the Fluffed dashboard. Open it to pick your sign-in name and passcode. It works once, for 7 days: ${link}`;
    const sh = FO.sheet(`
      <div class="o-sh-top"><div><h2 class="q-h">send this to <span class="q-keep">${esc(first(name))}</span></h2></div>
        <button class="o-x" type="button" data-close aria-label="Close">×</button></div>
      <p class="q-fine">${reset ? 'They pick a new passcode there; their old one stops working then.' : 'They pick their own sign-in name and passcode there.'} The link works once and ends in 7 days. Send it privately: whoever opens it first gets in.</p>
      <div class="a-link-box"><input readonly value="${esc(link)}" aria-label="Link"><button class="q-btn" type="button" id="l-copy" style="min-height:46px;font-size:20px;padding:8px 16px">copy</button></div>
      <a class="q-btn is-ghost is-wide" id="l-wa" href="https://wa.me/?text=${encodeURIComponent(text)}" target="_blank" rel="noopener">send on whatsapp</a>
      <div style="height:18px"></div>`, { label: 'Link' });
    $('#l-copy', sh.card).addEventListener('click', async e => {
      const inp = $('input', sh.card);
      try { await navigator.clipboard.writeText(link); } catch (x) { inp.select(); document.execCommand('copy'); }
      e.currentTarget.textContent = 'copied';
    });
  }

  function memberSheet(p, all, reload) {
    let role = p.role;
    const sh = FO.sheet(`
      <div class="o-sh-top"><div><h2 class="q-h q-keep">${esc(p.name)}</h2></div><button class="o-x" type="button" data-close aria-label="Close">×</button></div>
      <form class="a-edit" id="ms" novalidate>
        <div><label class="q-label">they are</label><div class="a-chips" id="ms-role">
          <button class="s-chip${role === 'manager' ? ' is-on' : ''}" type="button" data-role="manager">a manager</button>
          <button class="s-chip${role === 'owner' ? ' is-on' : ''}" type="button" data-role="owner">an owner</button></div></div>
        <div id="ms-bwrap"${role === 'owner' ? ' hidden' : ''}><label class="q-label">their branches</label><div class="a-chips" id="ms-br">
          ${all.map(b => `<button class="s-chip${p.branches.includes(b) ? ' is-on' : ''}" type="button" data-b="${esc(b)}">${esc(branchName(b))}</button>`).join('')}</div></div>
        <p class="a-msg" id="ms-msg" role="alert"></p>
        <button class="q-btn is-wide" type="submit">save</button><div style="height:12px"></div>
      </form>`, { label: 'Change ' + p.name });
    const c = sh.card;
    $('#ms-role', c).addEventListener('click', e => {
      const b = e.target.closest('[data-role]'); if (!b) return;
      role = b.dataset.role;
      $$('#ms-role .s-chip', c).forEach(x => x.classList.toggle('is-on', x === b));
      const w = $('#ms-bwrap', c);
      if ((role === 'manager') === w.hidden) slide(w, role === 'manager');
    });
    $('#ms-br', c).addEventListener('click', e => { const b = e.target.closest('[data-b]'); if (b) b.classList.toggle('is-on'); });
    $('#ms', c).addEventListener('submit', async e => {
      e.preventDefault();
      const bs = $$('#ms-br .is-on', c).map(x => x.dataset.b);
      if (role === 'manager' && !bs.length) { msg($('#ms-msg', c), 'Pick at least one branch for a manager.'); return; }
      try {
        await call('fo_admin_member_save', { p_id: p.id, p_role: role, p_branches: bs });
        sh.close(); toast('Saved.'); reload();
        if (p.me) { st.me = await call('fo_admin_me'); shell(); }
      } catch (x) { msg($('#ms-msg', c), say(x)); }
    });
  }

  /* ---------- start ---------- */
  function boot() {
    // the link's code leaves the address bar at once, but a refresh still finds it
    const m = /invite=([0-9a-f]{32})/.exec(location.hash) || /^([0-9a-f]{32})$/.exec(sessionStorage.getItem('fo-admin-invite') || '');
    if (!S.rpc) { gate('<h1 class="q-h">dashboard</h1><p class="q-fine">The dashboard needs the live database, which isn\'t set up on this copy of the site.</p>'); return; }
    if (m) { sessionStorage.setItem('fo-admin-invite', m[1]); history.replaceState(null, '', location.pathname + location.search); join(m[1]); return; }
    if (!token()) { signIn(); return; }
    gate('<p class="a-empty">Opening the dashboard…</p>');
    call('fo_admin_me').then(me => { st.me = me; shell(); }).catch(x => {
      if (x.message === 'auth') { localStorage.removeItem(KEY); signIn('Please sign in again.'); return; }
      gate(`<h1 class="q-h">dashboard</h1><p class="a-msg">${esc(say(x))}</p><button class="q-btn is-wide" type="button" id="a-retry">try again</button>`);
      $('#a-retry').addEventListener('click', boot);
    });
  }
  boot();
})();
