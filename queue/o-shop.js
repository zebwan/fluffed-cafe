/* Fluffed orders: the menu, cart, payment and order status shared by the pre-order sheet
   (queue page) and the takeaway page. Hand-written (not produced by build/build.py).
   Talks to the public.fo_* database functions (queue-db/orders.sql) through FQ.store.rpc,
   so it only works with the live database. Money is in sen (RM 15.00 = 1500). */
window.FO = window.FO || {};
(function () {
  const S = FQ.store, esc = FQ.esc, $ = FQ.$, $$ = FQ.$$;
  const ROOT = '../'; // site root, seen from /queue/

  FO.ready = () => !!S.rpc;
  // menu pictures: a site path (img/...) or a photo uploaded from the dashboard (https://...)
  FO.isPhoto = img => /^(https?:|data:|blob:)/.test(img || '');
  FO.pic = img => !img ? ROOT + 'img/cloud-sticker.png' : FO.isPhoto(img) ? img : ROOT + img;
  FO.img = img => `<img src="${esc(FO.pic(img))}" alt="" loading="lazy" decoding="async"${FO.isPhoto(img) ? ' class="is-photo"' : ''}>`;
  const FRAME = {};   // where the cake sits inside each cut-out picture (FO.frame)
  // A cut-out is centred on the cake itself, not on its shadow, and every one is sized alike.
  // Measured once per picture from its see-through pixels. A solid photo (no see-through corners)
  // fills the box instead, like an uploaded photo.
  const BOX = 1.25;   // .o-pic is 5:4 (width / height); keep the two in step
  FO.frame = img => {
    const src = img.getAttribute('src') || '';
    if (img.classList.contains('is-photo') || img.closest('.is-blank')) return;   // uploaded photos already fill the box; the placeholder keeps its own look
    const put = f => {
      if (f === 'photo') { img.classList.add('is-photo', 'is-framed'); return; }
      const iw = f ? Math.min(2.4, 0.74 / f.bw, 0.74 * f.ar / (BOX * f.bh)) : 0.94;
      const fx = f ? f.x : 0.5, fy = f ? f.y : 0.5;
      img.style.setProperty('--iw', iw.toFixed(4));
      img.style.setProperty('--l', (0.5 - iw * fx).toFixed(4));
      img.style.setProperty('--t', (0.5 - iw * BOX * fy / (f ? f.ar : 1.5)).toFixed(4));
      img.style.setProperty('--ox', (fx * 100).toFixed(1) + '%');
      img.style.setProperty('--oy', (fy * 100).toFixed(1) + '%');
      img.classList.add('is-framed');
    };
    if (FRAME[src] !== undefined) { put(FRAME[src]); return; }
    const go = () => {
      const w = img.naturalWidth, h = img.naturalHeight;
      if (!w || !h) { put(null); return; }
      const k = Math.min(1, 160 / Math.max(w, h)), cw = Math.max(1, Math.round(w * k)), ch = Math.max(1, Math.round(h * k));
      let f = null;
      try {
        const c = document.createElement('canvas'); c.width = cw; c.height = ch;
        const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(img, 0, 0, cw, ch);
        const d = x.getImageData(0, 0, cw, ch).data;
        const a = (xx, yy) => d[(yy * cw + xx) * 4 + 3];
        if (a(0, 0) > 250 && a(cw - 1, 0) > 250 && a(0, ch - 1) > 250 && a(cw - 1, ch - 1) > 250) { FRAME[src] = 'photo'; put('photo'); return; }
        let l = cw, r = -1, t = ch, b = -1;
        for (let yy = 0; yy < ch; yy++) for (let xx = 0; xx < cw; xx++) {
          if (d[(yy * cw + xx) * 4 + 3] > 230) { if (xx < l) l = xx; if (xx > r) r = xx; if (yy < t) t = yy; if (yy > b) b = yy; }
        }
        // the soft shadow is left out by the 230 cut
        if (r >= 0) f = { x: (l + r + 1) / 2 / cw, y: (t + b + 1) / 2 / ch, bw: (r - l + 1) / cw, bh: (b - t + 1) / ch, ar: w / h };
      } catch (e) { f = null; }
      FRAME[src] = f; put(f);
    };
    if (img.complete && img.naturalWidth) go(); else { img.addEventListener('load', go, { once: true }); img.addEventListener('error', () => put(null), { once: true }); }
  };

  FO.rm = sen => { const v = (sen || 0) / 100; return 'RM ' + (Number.isInteger(v) ? v : v.toFixed(2)); };
  FO.rm2 = sen => 'RM ' + ((sen || 0) / 100).toFixed(2);
  FO.count = items => (items || []).reduce((a, i) => a + i.qty, 0);
  FO.items = n => n + (n === 1 ? ' item' : ' items');
  // buttons are lowercase; the amount keeps its capital RM
  const payLabel = sen => 'pay <span class="q-keep">' + FO.rm2(sen) + '</span>';

  // Customers only see ordering once the café switches it on (fo.config.public).
  // ?try=1 opens it on this phone for testing, ?try=0 closes it again.
  (function () {
    const t = FQ.param('try');
    if (t === '1') localStorage.setItem('fo-try', '1');
    if (t === '0') localStorage.removeItem('fo-try');
  })();
  FO.trying = () => localStorage.getItem('fo-try') === '1';
  FO.enabled = meta => !!meta && (meta.public || FO.trying());

  // menu + settings for a branch, kept for a minute ("sold out" changes clear it)
  const menus = {};
  FO.menu = async (bid, force) => {
    const c = menus[bid];
    if (!force && c && Date.now() - c.at < 60000) return c.data;
    S.want(bid);
    const data = await S.rpc('fo_menu', { p_branch: bid });
    menus[bid] = { at: Date.now(), data };
    return data;
  };
  S.subscribe(m => { if (m && m.type === 'menu') Object.keys(menus).forEach(k => { menus[k].at = 0; }); });

  FO.say = e => ({
    'sold-out': 'Something in your order just sold out, so we took it off. Please check and try again.',
    'menu-changed': 'The menu just changed, so we updated your order. Please check and try again.',
    empty: 'Your order is empty.',
    paused: 'Online orders are paused at this branch right now. Please order at the counter.',
    closed: 'Online orders are closed for today.',
    already: 'You\'ve already pre-ordered. Ask our team at your table if you\'d like more.',
    gone: 'Your queue number is no longer active, so we can\'t take a pre-order for it.',
    'bad-time': 'That pickup time has just passed. Please pick another.',
    'bad-input': 'Please check your name and phone number.',
    busy: 'Lots of orders right now. Please try again in a minute.',
    offline: 'No connection. Check your internet and try again.',
    'not-ready': 'Online payment isn\'t switched on yet. Please pay at the counter.'
  }[e && e.message] || 'Sorry, that didn\'t go through. Please try again.');

  /* ---------- bottom sheet: rises with a spring, drops away quicker ---------- */
  const stack = [];
  let locks = 0;
  const lock = d => { locks = Math.max(0, locks + d); document.documentElement.classList.toggle('o-lock', locks > 0); };
  addEventListener('keydown', e => { if (e.key === 'Escape' && stack.length) stack[stack.length - 1].close(); });

  FO.sheet = (html, opts) => {
    opts = opts || {};
    const el = document.createElement('div');
    el.className = 'o-sheet' + (opts.full ? ' is-full' : '');
    el.innerHTML = `<section class="o-sheet-card" role="dialog" aria-modal="true" aria-label="${esc(opts.label || '')}">${html}</section>`;
    document.body.appendChild(el);
    lock(1);
    void el.offsetWidth;
    el.classList.add('is-on');
    let closed = false;
    const me = {
      el, card: el.firstElementChild,
      close() {
        if (closed) return;
        closed = true;
        stack.splice(stack.indexOf(me), 1);
        el.classList.remove('is-on');
        lock(-1);
        setTimeout(() => el.remove(), 420);
        if (opts.onClose) opts.onClose();
      }
    };
    stack.push(me);
    el.addEventListener('click', e => { if (e.target === el || e.target.closest('[data-close]')) me.close(); });
    return me;
  };

  /* ---------- the menu and cart ----------
     FO.shop(host, { branch, source: 'queue'|'pickup', meta, ticket: {id, token}, back,
                     onCreated(ref), onPaid(view) }) */
  FO.shop = (host, o) => {
    const KEY = 'fo-cart-' + o.source + '-' + o.branch;
    let cart = {};
    try { cart = JSON.parse(sessionStorage.getItem(KEY)) || {}; } catch (e) { cart = {}; }
    const save = () => sessionStorage.setItem(KEY, JSON.stringify(cart));
    let meta = o.meta, sig = '';

    const list = () => (meta && meta.items) || [];
    const count = () => Object.values(cart).reduce((a, b) => a + b, 0);
    const total = () => list().reduce((a, m) => a + (cart[m.id] || 0) * m.price, 0);

    const pic = m => FO.img(m.img);
    // counted stock: the most this branch can still sell (null = not counted)
    const most = m => Math.min(20, m.left == null ? 20 : m.left);
    const priceOf = m => FO.rm(m.price) + (!m.soldOut && m.left != null ? `<small class="o-left">only ${m.left} left</small>` : '');
    const qty = m => `
        <div class="o-qty">
          <button class="o-add" type="button" data-d="1"${m.soldOut ? ' disabled' : ''} aria-label="Add ${esc(m.name)}">${m.soldOut ? 'sold out' : 'add'}</button>
          <div class="o-step">
            <button type="button" data-d="-1" aria-label="One less ${esc(m.name)}">−</button>
            <output>${cart[m.id] || 0}</output>
            <button type="button" data-d="1" aria-label="One more ${esc(m.name)}">+</button>
          </div>
        </div>`;
    const item = m => `
      <article class="o-item${m.soldOut ? ' is-out' : ''}${cart[m.id] ? ' is-in' : ''}" data-id="${esc(m.id)}">
        <div class="o-pic${m.img ? '' : ' is-blank'}">${pic(m)}</div>
        <div class="o-txt">
          <h4>${esc(m.name)}</h4>
          ${m.about ? `<p>${esc(m.about)}</p>` : ''}
        </div>
        <span class="o-price">${priceOf(m)}</span>
        ${qty(m)}
      </article>`;

    // whole cakes: one card per cake, a button per size (each size is its own menu item)
    const plain = m => m.name.replace(/\s*\([^)]*whole\)\s*$/i, '');
    const serves = m => m.soldOut ? 'This size is sold out today.' : (m.about || '');
    // the cake's own description comes from its slice
    const about = m => (list().find(x => x.id === m.base) || {}).about || '';
    const whole = g => {
      const m = g.find(x => cart[x.id] && !x.soldOut) || g.find(x => !x.soldOut) || g[0];
      return `
      <article class="o-item is-whole${g.every(x => x.soldOut) ? ' is-out' : ''}${cart[m.id] ? ' is-in' : ''}" data-id="${esc(m.id)}">
        <div class="o-pic${m.img ? '' : ' is-blank'}">${pic(m)}</div>
        <div class="o-txt">
          <h4>${esc(plain(m))}</h4>
          ${about(m) ? `<p>${esc(about(m))}</p>` : ''}
          <div class="o-sizes" role="radiogroup" aria-label="Size of ${esc(plain(m))}">
            ${g.map(x => `<button type="button" class="o-size${x === m ? ' is-on' : ''}${x.soldOut ? ' is-gone' : ''}" role="radio" aria-checked="${x === m}" data-size="${esc(x.id)}">${esc(x.size || x.name)}<i>${cart[x.id] || ''}</i></button>`).join('')}
          </div>
          <p class="o-serves">${esc(serves(m))}</p>
        </div>
        <span class="o-price">${priceOf(m)}</span>
        ${qty(m)}
      </article>`;
    };
    function pickSize(card, id) {
      const m = list().find(x => x.id === id);
      if (!m || card.dataset.id === id) return;
      card.dataset.id = id;
      card.classList.toggle('is-in', !!cart[id]);
      $$('.o-size', card).forEach(b => { const on = b.dataset.size === id; b.classList.toggle('is-on', on); b.setAttribute('aria-checked', on); });
      $('.o-serves', card).textContent = serves(m);
      const pr = $('.o-price', card); pr.innerHTML = priceOf(m); pop(pr);
      const add = $('.o-add', card);
      add.disabled = !!m.soldOut; add.textContent = m.soldOut ? 'sold out' : 'add'; add.setAttribute('aria-label', 'Add ' + m.name);
      $('.o-step output', card).textContent = cart[id] || 0;
    }
    const pop = el => { el.classList.remove('is-pop'); void el.offsetWidth; el.classList.add('is-pop'); };

    // left and right arrows beside each row
    const noMotion = matchMedia('(prefers-reduced-motion: reduce)');
    const ARROW = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14.5 5.5 8 12l6.5 6.5" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"/></svg>';
    function arrows(t) {
      const row = t.parentElement, max = t.scrollWidth - t.clientWidth - 2;
      row.firstElementChild.setAttribute('aria-disabled', t.scrollLeft <= 2);
      row.lastElementChild.setAttribute('aria-disabled', t.scrollLeft >= max);
      row.classList.toggle('is-fit', max <= 0);
    }
    const arrowsAll = () => $$('.o-slides', host).forEach(arrows);
    function go(t, dir) {
      const card = t.querySelector('.o-item');
      if (!card) return;
      const gap = parseFloat(getComputedStyle(t).columnGap) || 0, w = card.offsetWidth + gap;
      const per = Math.max(1, Math.floor((t.clientWidth + gap) / w));
      t.scrollBy({ left: dir * per * w, behavior: noMotion.matches ? 'auto' : 'smooth' });
    }
    let tick = 0;
    host.addEventListener('scroll', e => {
      const t = e.target;
      if (!t.classList || !t.classList.contains('o-slides') || tick) return;
      tick = requestAnimationFrame(() => { tick = 0; arrows(t); });
    }, { capture: true, passive: true });
    if ('ResizeObserver' in window) new ResizeObserver(() => arrowsAll()).observe(host);
    const HEAD = { cakes: 'by the slice', 'whole cakes': '7.5" or 10"' };

    function draw() {
      const items = list();
      Object.keys(cart).forEach(id => {
        const m = items.find(x => x.id === id);
        if (!m || m.soldOut) delete cart[id]; else if (cart[id] > most(m)) cart[id] = most(m);
      });
      save();
      sig = items.map(m => m.id + m.price + m.soldOut + m.img + m.left).join();
      const kept = {};
      $$('.o-slides', host).forEach(t => { kept[t.dataset.track] = t.scrollLeft; });
      const cats = [...new Set(items.map(m => m.cat))];
      // every section on one page, each a row you slide sideways; sold-out cards go to the end
      const row = c => {
        const its = items.filter(m => m.cat === c), groups = [], seen = {};
        its.forEach(m => {
          if (!m.base) { groups.push(m); return; }
          if (!seen[m.base]) groups.push(seen[m.base] = []);
          seen[m.base].push(m);
        });
        const cards = groups.map(g => Array.isArray(g) ? { out: g.every(x => x.soldOut), html: whole(g) } : { out: !!g.soldOut, html: item(g) })
          .sort((a, b) => a.out - b.out);
        return `
          <section class="o-sec" data-sec="${esc(c)}">
            <h3 class="o-sec-h">${esc(c)}${HEAD[c] ? ` <small>${esc(HEAD[c])}</small>` : ''}</h3>
            ${its.some(m => m.sample) ? '<p class="o-sample">Sample dishes for now, while the café\'s full menu is on its way.</p>' : ''}
            <div class="o-slide">
              <button class="o-arrow" type="button" data-go="-1" aria-label="Back through ${esc(c)}" aria-disabled="true">${ARROW}</button>
              <div class="o-slides" data-track="${esc(c)}">${cards.map(x => x.html).join('')}</div>
              <button class="o-arrow is-next" type="button" data-go="1" aria-label="More ${esc(c)}">${ARROW}</button>
            </div>
          </section>`;
      };
      host.innerHTML = `
        ${cats.map(row).join('')}
        <div class="o-bar" id="o-bar">
          <button class="q-btn is-wide o-bar-btn" type="button" data-review>
            <span class="o-bar-n" id="o-n">0</span><span>view order</span><span class="o-bar-t" id="o-t"></span>
          </button>
        </div>`;
      $$('.o-slides', host).forEach(t => { if (kept[t.dataset.track]) t.scrollLeft = kept[t.dataset.track]; });
      $$('.o-pic img', host).forEach(FO.frame);
      bar(false);
      arrowsAll();
    }

    function bar(bump) {
      const n = count(), b = $('#o-bar', host);
      if (!b) return;
      b.classList.toggle('is-on', n > 0);
      $('#o-n', host).textContent = n;
      $('#o-t', host).textContent = FO.rm2(total());
      if (bump) { const el = $('#o-n', host); el.classList.remove('is-pop'); void el.offsetWidth; el.classList.add('is-pop'); }
    }

    function setQty(id, q) {
      const m = list().find(x => x.id === id);
      if (!m || (m.soldOut && q > 0)) return;
      q = Math.max(0, Math.min(most(m), q));
      if (q) cart[id] = q; else delete cart[id];
      save();
      const card = host.querySelector(`.o-item[data-id="${CSS.escape(id)}"]`);
      if (card) {
        card.classList.toggle('is-in', q > 0);
        const out = card.querySelector('output');
        out.textContent = q;
        pop(out);
      }
      const badge = host.querySelector(`.o-size[data-size="${CSS.escape(id)}"] i`);
      if (badge) badge.textContent = q || '';
      bar(true);
    }

    host.addEventListener('click', e => {
      const d = e.target.closest('[data-d]');
      if (d && !d.closest('.o-line')) {
        const id = d.closest('.o-item').dataset.id;
        setQty(id, (cart[id] || 0) + Number(d.dataset.d));
        FQ.buzz(10);
        return;
      }
      const a = e.target.closest('[data-go]');
      if (a) { if (a.getAttribute('aria-disabled') !== 'true') go(a.parentElement.querySelector('.o-slides'), Number(a.dataset.go)); return; }
      const z = e.target.closest('[data-size]');
      if (z) { pickSize(z.closest('.o-item'), z.dataset.size); FQ.buzz(8); return; }
      if (e.target.closest('[data-review]')) review();
    });

    /* review, details and pay */
    function slots(w) {
      const lead = (w && w.lead) || 20;
      let html = `<option value="0">in about ${lead} min</option>`;
      if (!w || w.closes == null) return html;
      const first = Math.ceil((w.now + lead + 5) / 15) * 15;
      for (let m = first; m <= w.closes - 10; m += 15) html += `<option value="${m}">${FQ.hours.fmt(m)}</option>`;
      return html;
    }

    function review() {
      if (!count()) return;
      const pick = o.source === 'pickup';
      let me = {};
      try { me = JSON.parse(localStorage.getItem('fo-me')) || {}; } catch (e) { me = {}; }
      const sh = FO.sheet(`
        <header class="o-sh-top">
          <h2 class="q-h">your order</h2>
          <button class="o-x" type="button" data-close aria-label="Close">×</button>
        </header>
        <div class="o-lines" id="o-lines"></div>
        <form class="o-form" id="o-form" novalidate>
          ${pick ? `
          <div>
            <label class="q-label" for="o-name">your name</label>
            <input class="q-input" id="o-name" name="name" autocomplete="given-name" maxlength="40" placeholder="So we know whose order it is" value="${esc(me.name || '')}">
          </div>
          <div>
            <label class="q-label" for="o-phone">phone number</label>
            <input class="q-input" id="o-phone" name="phone" type="tel" inputmode="tel" autocomplete="tel" maxlength="16" placeholder="012 345 6789" value="${esc(me.phone || '')}">
            <small class="q-hint">Only used if we need to reach you about this order.</small>
          </div>
          <div>
            <label class="q-label" for="o-when">pickup time</label>
            <select class="q-input o-select" id="o-when" name="when">${slots(meta.window)}</select>
          </div>` : ''}
          <div>
            <label class="q-label" for="o-note">anything we should know?</label>
            <textarea class="q-input o-note" id="o-note" name="note" maxlength="200" rows="2" placeholder="Less sweet, no chilli, iced latte…"></textarea>
          </div>
          <div class="o-total"><span>total</span><b id="o-sum"></b></div>
          <p class="q-fine">${pick
            ? 'Pay now and collect at the counter. Show your order number when you arrive.'
            : 'We start making it when your table is called. If you leave the queue before then, you get your money back.'}</p>
          ${meta.payMode === 'test' ? '<p class="o-testnote">Test mode: no real payment is taken yet.</p>' : ''}
          <p class="o-err" id="o-err" role="alert"></p>
          <button class="q-btn is-wide" type="submit" id="o-pay">pay</button>
        </form>`, { label: 'Your order' });
      const root = sh.el;

      const lines = () => {
        const inCart = list().filter(m => cart[m.id]);
        $('#o-lines', root).innerHTML = inCart.map(m => `
          <div class="o-line" data-id="${esc(m.id)}">
            <div class="o-line-pic${m.img ? '' : ' is-blank'}">${pic(m)}</div>
            <div class="o-line-txt"><b>${esc(m.name)}</b><span>${FO.rm(m.price)} each</span></div>
            <div class="o-step is-small">
              <button type="button" data-d="-1" aria-label="One less">−</button>
              <output>${cart[m.id]}</output>
              <button type="button" data-d="1" aria-label="One more">+</button>
            </div>
          </div>`).join('');
        $('#o-sum', root).textContent = FO.rm2(total());
        $('#o-pay', root).innerHTML = payLabel(total());
      };
      lines();

      $('#o-lines', root).addEventListener('click', e => {
        const d = e.target.closest('[data-d]'); if (!d) return;
        const row = d.closest('.o-line'), id = row.dataset.id;
        const q = (cart[id] || 0) + Number(d.dataset.d);
        setQty(id, q);
        if (q > 0) { row.querySelector('output').textContent = cart[id]; $('#o-sum', root).textContent = FO.rm2(total()); $('#o-pay', root).innerHTML = payLabel(total()); return; }
        row.classList.add('is-gone');
        setTimeout(() => { if (!count()) sh.close(); else lines(); }, 260);
      });

      const form = $('#o-form', root), err = $('#o-err', root), btn = $('#o-pay', root);
      form.addEventListener('input', e => e.target.classList.remove('is-bad'));
      form.addEventListener('submit', async e => {
        e.preventDefault();
        err.textContent = '';
        let name = '', phone = '', when = 0;
        if (pick) {
          const n = form.name, p = form.phone;
          name = n.value.trim(); phone = p.value.trim(); when = Number(form.when.value) || 0;
          if (!name) n.classList.add('is-bad');
          if (phone.replace(/\D/g, '').length < 9) p.classList.add('is-bad');
          const bad = form.querySelector('.is-bad');
          if (bad) { bad.focus(); return; }
          localStorage.setItem('fo-me', JSON.stringify({ name, phone }));
        }
        FQ.sound.unlock();
        btn.disabled = true;
        try {
          const res = await S.rpc('fo_create', {
            p_branch: o.branch, p_source: o.source,
            p_items: Object.keys(cart).map(id => ({ id, qty: cart[id] })),
            p_name: name, p_phone: phone, p_note: form.note.value,
            p_ticket: o.ticket ? String(o.ticket.id) : '', p_ticket_token: o.ticket ? String(o.ticket.token) : '',
            p_pickup: when
          });
          const ref = { id: res.id, token: res.token, branch: o.branch };
          if (o.onCreated) o.onCreated(ref);
          const view = await FO.pay(Object.assign({ total: res.total, payMode: res.payMode }, ref), { back: o.back });
          if (!view) { btn.disabled = false; return; }
          cart = {}; save(); bar(false);
          $$('.o-item.is-in', host).forEach(c => { c.classList.remove('is-in'); c.querySelector('output').textContent = 0; });
          $$('.o-size i', host).forEach(i => { i.textContent = ''; });
          sh.close();
          if (o.onPaid) o.onPaid(view);
        } catch (x) {
          btn.disabled = false;
          err.textContent = FO.say(x);
          if (x.message === 'sold-out' || x.message === 'menu-changed') {
            meta = await FO.menu(o.branch, true).catch(() => meta);
            draw(); lines();
            if (!count()) sh.close();
          }
          if (x.message === 'bad-time') {
            meta = await FO.menu(o.branch, true).catch(() => meta);
            form.when.innerHTML = slots(meta.window);
          }
        }
      });
    }

    draw();
    return {
      // new menu data (sold out, prices): redraw only when something changed
      update(m) { meta = m; if (m.items.map(x => x.id + x.price + x.soldOut + x.img + x.left).join() !== sig) draw(); },
      count
    };
  };

  /* ---------- paying ---------- */
  // Resolves with the paid order, or null if the customer closed the payment.
  FO.pay = (ord, opts) => (ord.payMode === 'hitpay' ? hitpay(ord, opts || {}) : testPay(ord));

  /* ---------- pretend checkout (test mode) ----------
     Walks through what paying will feel like: pick a way to pay, a short wait, "payment received".
     Never asks for card or bank details and charges nothing: the last step only calls fo_pay_test.
     When HitPay is switched on, its own page takes over (hitpay() below). */
  const CO_ICONS = {
    fpx: '<path d="M4 10h16M5 10v8M9.5 10v8M14.5 10v8M19 10v8M3 20h18M12 3l9 5H3z"/>',
    qr: '<path d="M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h2v2h-2zM18 18h2v2h-2zM14 18h2v2M18 14h2"/>',
    card: '<path d="M3 6h18v12H3zM3 10h18M6 15h4"/>',
    wallet: '<path d="M4 7h14a2 2 0 0 1 2 2v9H4zM4 7l11-3v3M16 12.5h4"/>'
  };
  const CO_WAYS = [
    { id: 'fpx', name: 'online banking', sub: 'FPX, straight from your bank account' },
    { id: 'qr', name: 'DuitNow QR', sub: 'scan with any banking or e-wallet app' },
    { id: 'card', name: 'credit or debit card', sub: 'Visa, Mastercard' },
    { id: 'wallet', name: 'e-wallet', sub: "Touch 'n Go, GrabPay, Boost, ShopeePay" }
  ];
  const CO_BANKS = ['Maybank2u', 'CIMB Clicks', 'Public Bank', 'RHB', 'Hong Leong', 'AmBank', 'Bank Islam', 'BSN'];
  const CO_WALLETS = ["Touch 'n Go eWallet", 'GrabPay', 'Boost', 'ShopeePay'];
  const coIcon = id => `<svg viewBox="0 0 24 24" aria-hidden="true">${CO_ICONS[id]}</svg>`;

  // a QR-looking pattern (finder squares + modules from the order id); it encodes nothing
  function fakeQr(seed) {
    const N = 25; let h = 2166136261;
    for (const c of String(seed)) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
    const rnd = () => ((h = Math.imul(h ^ (h >>> 15), 2246822507) ^ Math.imul(h ^ (h >>> 13), 3266489909)) >>> 0) / 4294967296;
    const finder = (x, y) => x < 7 && y < 7 || x >= N - 7 && y < 7 || x < 7 && y >= N - 7;
    let d = '';
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      if (finder(x, y)) continue;
      if (x > 8 && x < 16 && y > 9 && y < 15) continue; // room for the "test" tag
      if (rnd() < 0.48) d += `M${x} ${y}h1v1h-1z`;
    }
    const eye = (x, y) => `M${x} ${y}h7v7h-7zM${x + 1} ${y + 1}v5h5v-5zM${x + 2} ${y + 2}h3v3h-3z`;
    return `<svg viewBox="-2 -2 ${N + 4} ${N + 4}" aria-hidden="true"><path fill-rule="evenodd" d="${eye(0, 0)}${eye(N - 7, 0)}${eye(0, N - 7)}${d}"/></svg>`;
  }

  function testPay(ord) {
    return new Promise(resolve => {
      let done = false, timer = 0, busy = false;
      const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
      const amount = FO.rm2(ord.total);
      const sh = FO.sheet(`
        <div class="o-co">
          <header class="o-co-top">
            <button class="o-co-back" type="button" aria-label="Back" tabindex="-1">
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg></button>
            <div class="o-co-amt">
              <span class="o-co-to">paying Fluffed <span class="o-test">test</span></span>
              <b class="q-keep">${amount}</b>
            </div>
            <button class="o-x" type="button" data-close aria-label="Close">×</button>
          </header>
          <div class="o-co-stage"></div>
          <p class="o-co-foot"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 11V8a6 6 0 0 1 12 0v3M5 11h14v10H5z"/></svg>
            Test checkout: nothing is charged and no card or bank details are asked for.</p>
        </div>`, { label: 'Checkout', onClose: () => { clearInterval(timer); if (!done) resolve(null); } });
      const stage = $('.o-co-stage', sh.el), back = $('.o-co-back', sh.el);
      let backTo = null;

      // swap the step in the middle: old slides out, new slides in, the sheet grows or shrinks to fit
      function show(html, dir, onBack) {
        clearInterval(timer);
        backTo = onBack || null;
        back.classList.toggle('is-on', !!onBack);
        back.tabIndex = onBack ? 0 : -1;
        const old = stage.firstElementChild;
        const next = document.createElement('div');
        next.className = 'o-co-step';
        next.innerHTML = html;
        if (!old || calm) { stage.replaceChildren(next); return next; }
        const h0 = stage.offsetHeight;
        old.style.cssText = 'position:absolute;left:0;right:0;top:0';
        stage.appendChild(next);
        const h1 = next.offsetHeight;
        stage.classList.add('is-moving');
        old.animate([{ opacity: 1, transform: 'none' }, { opacity: 0, transform: `translateX(${-36 * dir}px)` }],
          { duration: 170, easing: 'cubic-bezier(.5,0,.9,.5)', fill: 'forwards' }).onfinish = () => old.remove();
        next.animate([{ opacity: 0, transform: `translateX(${44 * dir}px)` }, { opacity: 1, transform: 'none' }],
          { duration: 460, delay: 90, easing: 'cubic-bezier(.2,1.3,.4,1)', fill: 'backwards' });
        stage.animate([{ height: h0 + 'px' }, { height: h1 + 'px' }], { duration: 420, easing: 'cubic-bezier(.2,1,.3,1)' })
          .onfinish = () => stage.classList.remove('is-moving');
        return next;
      }
      back.addEventListener('click', () => { if (backTo && !busy) backTo(); });

      const opts = (list, attr) => list.map((x, i) => `<button class="o-co-tile" type="button" ${attr}="${i}" style="--i:${i}">${esc(x)}</button>`).join('');

      function ways(dir) {
        const el = show(`
          <h3 class="o-co-h">how would you like to pay?</h3>
          <div class="o-co-ways">${CO_WAYS.map((w, i) => `
            <button class="o-co-way" type="button" data-way="${w.id}" style="--i:${i}">
              <span class="o-co-ic">${coIcon(w.id)}</span>
              <span class="o-co-wt"><b>${esc(w.name)}</b><small>${esc(w.sub)}</small></span>
              <svg class="o-co-go" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5l7 7-7 7"/></svg>
            </button>`).join('')}
          </div>`, dir || 1, null);
        el.addEventListener('click', e => {
          const b = e.target.closest('[data-way]');
          if (b) ({ fpx: bank, qr, card, wallet })[b.dataset.way]();
        });
      }

      function bank() {
        const el = show(`
          <h3 class="o-co-h">choose your bank</h3>
          <div class="o-co-tiles">${opts(CO_BANKS, 'data-bank')}</div>
          <p class="o-co-note">In the real checkout your bank's own page opens next, and you approve it there.</p>`, 1, () => ways(-1));
        el.addEventListener('click', e => {
          const b = e.target.closest('[data-bank]');
          if (b) wait('Opening ' + CO_BANKS[b.dataset.bank] + '…', 'Your bank would ask you to log in and approve ' + amount + '.', CO_BANKS[b.dataset.bank], bank);
        });
      }

      function wallet() {
        const el = show(`
          <h3 class="o-co-h">choose your e-wallet</h3>
          <div class="o-co-tiles">${opts(CO_WALLETS, 'data-wallet')}</div>
          <p class="o-co-note">In the real checkout the e-wallet app opens, or you scan its code.</p>`, 1, () => ways(-1));
        el.addEventListener('click', e => {
          const b = e.target.closest('[data-wallet]');
          if (b) wait('Opening ' + CO_WALLETS[b.dataset.wallet] + '…', 'You would confirm ' + amount + ' in the app.', CO_WALLETS[b.dataset.wallet], wallet);
        });
      }

      function qr() {
        const el = show(`
          <h3 class="o-co-h">scan to pay</h3>
          <div class="o-co-qr">${fakeQr(ord.id)}<span class="o-test">test</span></div>
          <p class="o-co-note">Open any banking or e-wallet app and scan. This test code does nothing if you scan it.</p>
          <p class="o-co-timer">code expires in <b>10:00</b></p>
          <button class="q-btn is-wide" type="button" data-paid>i've paid</button>`, 1, () => ways(-1));
        const left = Date.now() + 600000, t = $('.o-co-timer b', el);
        timer = setInterval(() => {
          const s = Math.max(0, Math.round((left - Date.now()) / 1000));
          t.textContent = Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
        }, 1000);
        $('[data-paid]', el).addEventListener('click', () => wait('Checking your payment…', 'This takes a few seconds once your app says it went through.', 'DuitNow QR', qr));
      }

      function card() {
        const el = show(`
          <h3 class="o-co-h">pay by card</h3>
          <div class="o-co-card"><span class="o-co-chip"></span><span class="o-co-num">•••• •••• •••• 4242</span>
            <span class="o-co-cardfoot"><span>test card</span><span>12 / 30</span></span></div>
          <p class="o-co-note">In the real checkout you type your card on the payment company's secure page, never on Fluffed's site. Your bank may ask you to approve it in its app.</p>
          <button class="q-btn is-wide" type="button" data-pay>${payLabel(ord.total)}</button>`, 1, () => ways(-1));
        $('[data-pay]', el).addEventListener('click', () => wait('Checking with your bank…', 'Please don\'t close this page.', 'card', card));
      }

      // the short wait a real payment has, then the test payment itself
      async function wait(title, sub, via, again) {
        busy = true;
        show(`
          <div class="o-co-wait">
            <span class="o-co-spin" aria-hidden="true"></span>
            <h3 class="o-co-h">${esc(title)}</h3>
            <p class="o-co-note">${esc(sub)}</p>
          </div>`, 1, null);
        const pause = new Promise(r => setTimeout(r, calm ? 600 : 1900));
        try {
          const [v] = await Promise.all([S.rpc('fo_pay_test', { p_id: ord.id, p_token: ord.token }), pause]);
          busy = false;
          paid(v, via);
        } catch (e) {
          busy = false;
          const el = show(`
            <div class="o-co-wait">
              <h3 class="o-co-h">that didn't go through</h3>
              <p class="o-err" role="alert">${esc(FO.say(e))}</p>
              <button class="q-btn is-wide" type="button" data-again>try again</button>
            </div>`, -1, () => ways(-1));
          $('[data-again]', el).addEventListener('click', again);
        }
      }

      function paid(v, via) {
        done = true;
        show(`
          <div class="o-co-wait is-done">
            <svg class="o-co-tick" viewBox="0 0 52 52" aria-hidden="true"><circle cx="26" cy="26" r="24"/><path d="M15 27l7.5 7.5L38 19"/></svg>
            <h3 class="o-co-h">payment received</h3>
            <p class="o-co-note"><span class="q-keep">${amount}</span> by ${esc(via)} · test, nothing charged</p>
          </div>`, 1, null);
        $('.o-x', sh.el).blur();
        setTimeout(() => { sh.close(); resolve(v); }, calm ? 900 : 1700);
      }

      ways(1);
    });
  }

  async function hitpay(ord, opts) {
    const r = await S.fn('fo-pay', { action: 'start', id: ord.id, token: ord.token, back: opts.back || location.href });
    if (r.pay && r.pay !== 'unpaid') return S.rpc('fo_order', { p_id: ord.id, p_token: ord.token });
    location.href = r.url;
    return new Promise(() => {}); // leaving for HitPay's page
  }
  // back from HitPay: ask it straight away instead of waiting for its webhook
  FO.check = ref => S.fn('fo-pay', { action: 'check', id: ref.id, token: ref.token }).catch(() => null);

  /* ---------- an order's status, for the customer ---------- */
  FO.card = v => {
    const pick = v.source === 'pickup';
    const when = v.pickupAt ? FQ.clock(v.pickupAt) : '';
    let h, p, acts = '', step = -1;
    if (v.pay === 'unpaid') {
      h = 'almost there';
      p = 'Your order is saved but not paid yet, so the kitchen hasn\'t got it.';
      acts = `<button class="q-btn is-wide" type="button" data-o="pay">${payLabel(v.total)}</button>
              <button class="q-link" type="button" data-o="drop">remove this order</button>`;
    } else if (v.pay === 'refunded') {
      h = 'refunded';
      p = `Fluffed has refunded the ${FO.rm2(v.total)} you paid.`;
    } else if (v.stage === 'cancelled') {
      h = 'order cancelled';
      p = v.cancelBy === 'ticket'
        ? `You left the queue before your table was ready, so this wasn't made. Fluffed will refund the ${FO.rm2(v.total)} you paid.`
        : `The café cancelled this order. They'll refund the ${FO.rm2(v.total)} you paid.`;
    } else if (v.stage === 'waiting' || v.stage === 'new') {
      step = 0; h = 'all set';
      p = pick ? `Paid. It'll be ready for pickup at ${when}.` : 'Paid. We start making it the moment your table is called.';
    } else if (v.stage === 'kitchen') {
      step = 1; h = 'being made now';
      p = pick ? `Ready around ${when}. Watch this page.` : 'It comes to your table as soon as it\'s ready.';
    } else if (v.stage === 'ready') {
      step = 2; h = pick ? 'ready for pickup!' : 'ready for your table';
      p = pick ? `Come to the counter and show order #${v.n}.` : 'It comes to your table as soon as you sit down.';
    } else {
      step = 2; h = pick ? 'picked up' : 'served';
      p = 'Enjoy, and see you again soon.';
    }
    const n = FO.count(v.items);
    return `
      <section class="q-card o-status is-${esc(v.stage)}${v.pay === 'unpaid' ? ' is-unpaid' : ''}">
        <div class="o-st-head">
          <span class="o-num">${v.n ? '#' + v.n : '<img src="' + ROOT + 'img/cloud-sticker.png" alt="">'}</span>
          <div>
            <p class="q-quiet">${pick ? 'takeaway at ' + esc(v.branch.name) : 'your pre-order'}${v.test ? ' <span class="o-test">test</span>' : ''}</p>
            <h2 class="q-h">${h}</h2>
          </div>
        </div>
        <p class="o-st-p">${esc(p)}</p>
        ${step >= 0 ? `
        <div class="o-track" style="--at:${step}">
          <i></i>
          <span class="${step >= 0 ? 'is-on' : ''}">paid</span>
          <span class="${step >= 1 ? 'is-on' : ''}">being made</span>
          <span class="${step >= 2 ? 'is-on' : ''}">${pick ? 'ready' : 'served'}</span>
        </div>` : ''}
        <details class="o-sum">
          <summary>${FO.items(n)} · ${FO.rm2(v.total)}</summary>
          <ul>${v.items.map(i => `<li><b>${i.qty}×</b><span>${esc(i.name)}</span><em>${FO.rm(i.qty * i.price)}</em></li>`).join('')}</ul>
          ${v.note ? `<p class="o-sum-note">Note: ${esc(v.note)}</p>` : ''}
        </details>
        ${acts ? `<div class="o-st-acts">${acts}</div>` : ''}
      </section>`;
  };

  // Follow one order on a page: draws its card, re-draws only when it changes,
  // and handles "pay" and "remove". getRef() -> {id, token, branch} or null.
  FO.follow = (host, getRef, opts) => {
    opts = opts || {};
    let key = '', last = null, checked = false;
    host.addEventListener('click', async e => {
      const b = e.target.closest('[data-o]'); if (!b) return;
      const ref = getRef(); if (!ref || !last) return;
      if (b.dataset.o === 'pay') {
        b.disabled = true;
        try {
          const meta = await FO.menu(ref.branch);
          const v = await FO.pay({ id: ref.id, token: ref.token, total: last.total, payMode: meta.payMode }, { back: opts.back });
          if (v) await me.paint();
        } catch (x) { alert(FO.say(x)); }
        b.disabled = false;
      }
      if (b.dataset.o === 'drop') {
        if (!confirm('Remove this order? Nothing has been charged.')) return;
        await S.rpc('fo_cancel', { p_id: ref.id, p_token: ref.token }).catch(() => null);
        if (opts.forget) opts.forget();
        await me.paint();
      }
    });
    const me = {
      host,
      get view() { return last; },
      async paint() {
        const ref = getRef();
        if (!ref) { host.innerHTML = ''; key = ''; last = null; return null; }
        let v;
        try { v = await S.rpc('fo_order', { p_id: ref.id, p_token: ref.token }); }
        catch (e) {
          if (e.message !== 'gone') throw e;
          if (opts.forget) opts.forget();
          return me.paint();
        }
        if (v.pay === 'unpaid' && v.stage === 'cancelled') { if (opts.forget) opts.forget(); return me.paint(); }
        if (v.pay === 'unpaid' && !checked && FQ.param('paid')) { checked = true; await FO.check(ref); return me.paint(); }
        const k = [v.id, v.n, v.stage, v.pay].join('|');
        if (k !== key) {
          const was = last && last.id === v.id ? last : null;
          host.innerHTML = FO.card(v);
          if (was) {
            host.firstElementChild.classList.add('is-change');
            if (opts.onChange) opts.onChange(v, was);
          }
          key = k;
        }
        last = v;
        return v;
      }
    };
    return me;
  };
})();
