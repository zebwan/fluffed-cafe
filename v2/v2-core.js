/* Fluffed shop v2, shared by the shop and the checkout: dates in KL time, the plan (pickup or
   delivery, branch, day, time), the cart, sheets that rise and fall, folds that open and close
   with motion, and the header. Data comes from v2-data.js (window.V2). */
(function () {
  'use strict';
  const D = window.V2;
  const V = window.FV = {};
  const $ = (s, r) => (r || document).querySelector(s);
  const $$ = (s, r) => [...(r || document).querySelectorAll(s)];
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
  Object.assign(V, { D, $, $$, esc, reduced, ROOT: '' });   // every shop page sits at the site root (moved from /v2/ on 14 Dec)

  // ---------- icons ----------
  V.icon = {
    cart: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 8h14l-1.2 10.2a2 2 0 0 1-2 1.8H8.2a2 2 0 0 1-2-1.8z"/><path d="M9 8V6.5a3 3 0 0 1 6 0V8"/></svg>',
    cal: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><rect x="3.5" y="5" width="17" height="15" rx="3"/><path d="M3.5 10h17M8 3v4M16 3v4"/></svg>',
    x: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>',
    plus: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>',
    down: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M6 9l6 6 6-6"/></svg>',
    wa: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M12 2.2a9.7 9.7 0 0 0-8.4 14.6L2.3 21.7l5-1.3A9.7 9.7 0 1 0 12 2.2zm0 17.7a8 8 0 0 1-4.1-1.1l-.3-.2-3 .8.8-2.9-.2-.3A8 8 0 1 1 12 19.9zm4.4-6c-.2-.1-1.4-.7-1.7-.8-.2-.1-.4-.1-.5.1l-.8 1c-.1.2-.3.2-.5.1a6.6 6.6 0 0 1-3.3-2.9c-.2-.4.2-.4.7-1.3.1-.1 0-.3 0-.4l-.8-1.8c-.2-.5-.4-.4-.5-.4h-.5a.9.9 0 0 0-.6.3 2.7 2.7 0 0 0-.9 2c0 1.2.9 2.4 1 2.5.1.2 1.7 2.7 4.2 3.8 1.6.7 2.2.7 3 .6.5-.1 1.4-.6 1.6-1.1.2-.6.2-1 .1-1.1l-.5-.3z"/></svg>'
  };

  // ---------- money ----------
  V.rm = n => 'RM' + (Number.isInteger(n) ? n : n.toFixed(2));

  // ---------- dates (always the café's clock, Asia/Kuala_Lumpur) ----------
  const fmt = new Intl.DateTimeFormat('en-CA', { timeZone: D.brand.tz, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
  V.now = () => {
    const p = Object.fromEntries(fmt.formatToParts(new Date()).map(x => [x.type, x.value]));
    return { iso: `${p.year}-${p.month}-${p.day}`, mins: (+p.hour % 24) * 60 + (+p.minute) };
  };
  const parse = iso => { const [y, m, d] = iso.split('-').map(Number); return new Date(Date.UTC(y, m - 1, d)); };
  V.addDays = (iso, n) => { const t = parse(iso); t.setUTCDate(t.getUTCDate() + n); return t.toISOString().slice(0, 10); };
  V.weekday = iso => parse(iso).getUTCDay();
  const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const DAYS_LONG = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  V.dayShort = iso => { const t = parse(iso); return `${DAYS[t.getUTCDay()]} ${t.getUTCDate()} ${MONTHS[t.getUTCMonth()]}`; };
  V.dayLong = iso => { const t = parse(iso); return `${DAYS_LONG[t.getUTCDay()]}, ${t.getUTCDate()} ${MONTHS[t.getUTCMonth()]}`; };
  V.dayWord = iso => {
    const today = V.now().iso;
    return iso === today ? 'Today' : iso === V.addDays(today, 1) ? 'Tomorrow' : DAYS[V.weekday(iso)];
  };
  const toMin = hm => { const [h, m] = hm.split(':').map(Number); return h * 60 + m; };
  const clock = (m, withAp) => { const h = Math.floor(m / 60) % 24, mm = m % 60, h12 = h % 12 || 12; return h12 + (mm ? ':' + String(mm).padStart(2, '0') : '') + (withAp ? (h < 12 ? ' am' : ' pm') : ''); };
  V.slotLabel = s => {
    const a = toMin(s[0]), b = toMin(s[1]), same = (a < 720) === (b < 720);
    return same ? `${clock(a)} to ${clock(b, true)}` : `${clock(a, true)} to ${clock(b, true)}`;
  };

  // ---------- the plan ----------
  const PKEY = 'fl2-plan', CKEY = 'fl2-cart';
  const read = (k, d) => { try { const v = JSON.parse(localStorage.getItem(k)); return v == null ? d : v; } catch (e) { return d; } };
  V.plan = Object.assign({ method: 'pickup', branch: '', date: '', slot: -1 }, read(PKEY, {}));
  if (V.plan.method === 'delivery' && !D.delivery.on) V.plan.method = 'pickup';
  V.branch = id => D.branches.find(b => b.id === id) || null;
  V.slots = method => D.slots[method] || D.slots.pickup;
  V.size = id => D.sizes.find(s => s.id === id);
  V.cake = slug => D.cakes.find(c => c.slug === slug);

  // notice in days the cart needs (plus an item being added)
  V.notice = extra => {
    let n = 0;
    V.cart.concat(extra ? [extra] : []).forEach(l => { const s = V.size(l.size); if (s) n = Math.max(n, s.notice); });
    return n;
  };
  function branchOpen(b, iso) { return b ? b.hours[V.weekday(iso)] : ['00:00', '23:59']; }
  // why a slot can't be had, or '' when it can
  V.slotWhy = (iso, i, need, plan) => {
    plan = plan || V.plan;
    const s = V.slots(plan.method)[i]; if (!s) return 'gone';
    const now = V.now();
    const first = V.addDays(now.iso, need);
    if (iso < first) return need ? `needs ${need} days' notice` : 'past';
    const h = branchOpen(V.branch(plan.branch), iso);
    if (!h) return 'closed that day';
    if (toMin(s[0]) < toMin(h[0]) || toMin(s[1]) > toMin(h[1])) return 'outside opening hours';
    if (iso === now.iso) {
      if (now.mins >= toMin(D.sameDayCutoff)) return 'too late for today';
      if (toMin(s[0]) - now.mins < 90) return 'too soon';
    }
    return '';
  };
  V.dayWhy = (iso, need, plan) => {
    const n = V.slots((plan || V.plan).method).length;
    let why = '';
    for (let i = 0; i < n; i++) { const w = V.slotWhy(iso, i, need, plan); if (!w) return ''; why = why || w; }
    return why;
  };
  V.earliest = need => {
    const today = V.now().iso;
    for (let k = 0; k <= D.days; k++) { const iso = V.addDays(today, k); if (!V.dayWhy(iso, need)) return iso; }
    return '';
  };
  // what's still missing for this plan, or '' when it's ready
  V.planIssue = need => {
    const p = V.plan;
    if (!p.branch) return p.method === 'delivery' ? 'Choose the branch nearest you.' : 'Choose a branch to collect from.';
    if (!p.date) return 'Choose a day.';
    const dw = V.dayWhy(p.date, need);
    if (dw) return need && dw.startsWith('needs') ? `Whole cakes need ${need} days' notice. The earliest is ${V.dayShort(V.earliest(need))}.` : 'That day is no longer available. Choose another.';
    if (p.slot < 0) return 'Choose a time.';
    if (V.slotWhy(p.date, p.slot, need)) return 'That time is no longer available. Choose another.';
    return '';
  };
  V.planLine = (short) => {
    const p = V.plan, b = V.branch(p.branch);
    const where = b ? (p.method === 'delivery' ? 'Delivery from ' : 'Pickup at ') + b.name : (p.method === 'delivery' ? 'Delivery' : 'Pickup');
    const when = p.date ? (short ? V.dayWord(p.date) === 'Today' || V.dayWord(p.date) === 'Tomorrow' ? V.dayWord(p.date) : V.dayShort(p.date) : V.dayShort(p.date)) +
      (p.slot >= 0 && V.slots(p.method)[p.slot] ? ', ' + V.slotLabel(V.slots(p.method)[p.slot]) : '') : '';
    return { where, when };
  };
  V.setPlan = (patch, quiet) => {
    const before = V.plan.method;
    Object.assign(V.plan, patch);
    if (patch.method && patch.method !== before) V.plan.slot = -1;   // the two methods have different times
    localStorage.setItem(PKEY, JSON.stringify(V.plan));
    if (!quiet) document.dispatchEvent(new CustomEvent('v:plan'));
  };

  // ---------- the cart ----------
  V.cart = read(CKEY, []).filter(l => V.cake(l.slug) && V.size(l.size));
  const saveCart = () => { localStorage.setItem(CKEY, JSON.stringify(V.cart)); document.dispatchEvent(new CustomEvent('v:cart')); };
  V.linePrice = l => V.cake(l.slug).price[l.size] * l.qty;
  V.cartCount = () => V.cart.reduce((a, l) => a + l.qty, 0);
  V.cartTotal = () => V.cart.reduce((a, l) => a + V.linePrice(l), 0);
  V.addLine = l => {
    const same = V.cart.find(x => x.slug === l.slug && x.size === l.size && x.extras === l.extras && (x.msg || '') === (l.msg || '') && (x.note || '') === (l.note || ''));
    if (same) same.qty = Math.min(20, same.qty + l.qty); else V.cart.push(Object.assign({ id: Math.random().toString(36).slice(2, 9) }, l));
    saveCart();
  };
  V.putLine = (id, l) => { const i = V.cart.findIndex(x => x.id === id); if (i >= 0) V.cart[i] = Object.assign({ id }, l); saveCart(); };
  V.qtyLine = (id, q) => { const l = V.cart.find(x => x.id === id); if (!l) return; if (q <= 0) V.cart = V.cart.filter(x => x.id !== id); else l.qty = Math.min(20, q); saveCart(); };
  V.clearCart = () => { V.cart = []; saveCart(); };
  V.extraName = id => (D.extras.find(e => e.id === id) || D.extras[0]).name;
  V.lineBits = l => {
    const bits = [V.size(l.size).name];
    if (l.extras && l.extras !== 'none') bits.push(V.extraName(l.extras));
    if (l.msg) bits.push(`On the cake: "${l.msg}"`);
    if (l.note) bits.push(`Comment: ${l.note}`);
    return bits;
  };

  // ---------- pictures ----------
  const FRAME = {};
  // A cut-out is centred on the cake (not its shadow) and every cake is drawn the same size.
  V.frame = (img, fill) => {
    fill = fill || 0.74;
    const src = img.getAttribute('src');
    const put = f => {
      if (!f) { img.classList.remove('is-loading'); return; }
      const k = Math.min(2.2, fill / f.bw, fill * f.ar / f.bh);
      img.style.position = 'absolute';
      img.style.width = (k * 100).toFixed(2) + '%';
      img.style.maxWidth = 'none';
      img.style.left = ((0.5 - k * f.x) * 100).toFixed(2) + '%';
      img.style.top = ((0.5 - k * f.y / f.ar) * 100).toFixed(2) + '%';
      img.style.transformOrigin = (f.x * 100).toFixed(1) + '% ' + (f.y * 100).toFixed(1) + '%';
      img.classList.remove('is-loading');
    };
    if (FRAME[src] !== undefined) return put(FRAME[src]);
    const go = () => {
      const w = img.naturalWidth, h = img.naturalHeight; let f = null;
      try {
        const s = Math.min(1, 160 / Math.max(w, h)), cw = Math.max(1, Math.round(w * s)), ch = Math.max(1, Math.round(h * s));
        const c = document.createElement('canvas'); c.width = cw; c.height = ch;
        const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(img, 0, 0, cw, ch);
        const d = x.getImageData(0, 0, cw, ch).data;
        let l = cw, r = -1, t = ch, b = -1;
        for (let yy = 0; yy < ch; yy++) for (let xx = 0; xx < cw; xx++) if (d[(yy * cw + xx) * 4 + 3] > 230) { if (xx < l) l = xx; if (xx > r) r = xx; if (yy < t) t = yy; if (yy > b) b = yy; }
        if (r >= 0) f = { x: (l + r + 1) / 2 / cw, y: (t + b + 1) / 2 / ch, bw: (r - l + 1) / cw, bh: (b - t + 1) / ch, ar: w / h };
      } catch (e) { f = null; }
      FRAME[src] = f; put(f);
    };
    if (img.complete && img.naturalWidth) go(); else { img.addEventListener('load', go, { once: true }); img.addEventListener('error', () => put(null), { once: true }); }
  };
  V.pic = (cake, cls) => `<div class="v-pic ${cls || ''}"><img class="is-loading" src="${V.ROOT + cake.cut}" alt="" decoding="async" data-frame></div>`;
  // whole cakes show the whole-cake photo when the site has one, slices the cut-out
  V.linePic = l => {
    const c = V.cake(l.slug), ph = l.size !== 'slice' && c.photos.find(p => p.includes('/sq-'));
    return ph ? `<div class="v-pic is-photo"><img src="${V.ROOT + ph}" alt="" decoding="async"></div>` : V.pic(c);
  };
  V.frameAll = host => $$('img[data-frame]', host).forEach(i => { i.removeAttribute('data-frame'); V.frame(i); });

  // ---------- motion helpers ----------
  // Open or close a fold by animating its real height. Opening eases out quickly, closing eases
  // in and out a touch slower so the content doesn't drop out in the first frames.
  V.fold = (el, open, instant) => {
    if (!el) return;
    if (el._open === open && !instant) return;
    el._open = open;
    clearTimeout(el._t);
    if (instant || reduced()) { el.classList.toggle('is-shut', !open); el.style.height = ''; el.style.transition = ''; el.style.opacity = ''; return; }
    const from = el.getBoundingClientRect().height;
    el.classList.remove('is-shut');
    el.style.transition = 'none';
    el.style.height = 'auto';
    const to = open ? el.getBoundingClientRect().height : 0;
    el.style.height = from + 'px';
    el.style.opacity = open ? (from ? '1' : '0') : '1';
    void el.offsetHeight;                                     // commit the start before the end
    el.style.transition = open ? 'height .5s cubic-bezier(.16,1,.3,1), opacity .35s ease-out' : 'height .55s cubic-bezier(.45,0,.25,1), opacity .4s ease-in';
    el.style.height = to + 'px';
    el.style.opacity = open ? '1' : '0';
    el._t = setTimeout(() => {
      el.style.transition = ''; el.style.height = ''; el.style.opacity = '';
      if (!open) el.classList.add('is-shut');
    }, open ? 520 : 570);
  };
  V.pop = el => { if (!el) return; el.classList.remove('is-pop'); void el.offsetWidth; el.classList.add('is-pop'); };
  let toastT;
  V.toast = msg => {
    let t = $('.v-toast');
    if (!t) { t = document.createElement('div'); t.className = 'v-toast'; t.setAttribute('role', 'status'); document.body.appendChild(t); }
    t.textContent = msg; void t.offsetWidth; t.classList.add('is-on');
    clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('is-on'), 2600);
  };

  // ---------- sheets ----------
  const open = [];
  V.sheet = (cls, html) => {
    const s = document.createElement('div');
    s.className = 'v-sheet ' + (cls || '');
    s.setAttribute('data-lenis-prevent', '');
    s.innerHTML = `<div class="v-sheet-card" role="dialog" aria-modal="true"><span class="v-grab" aria-hidden="true"></span>${html}</div>`;
    document.body.appendChild(s);
    s.addEventListener('click', e => { if (e.target === s) V.closeSheet(s); });
    s.addEventListener('click', e => { if (e.target.closest('[data-close]')) V.closeSheet(s); });
    return s;
  };
  V.openSheet = s => {
    open.push(s); document.documentElement.classList.add('v-lock');
    if (window.FL_LENIS) window.FL_LENIS.stop();
    void s.offsetWidth; s.classList.add('is-on');
    s._back = document.activeElement;
    setTimeout(() => { const f = $('[data-focus]', s) || $('.v-x', s); if (f) f.focus({ preventScroll: true }); }, 60);
  };
  V.closeSheet = (s, keep) => {
    s = s || open[open.length - 1]; if (!s || !s.classList.contains('is-on')) return;
    open.splice(open.indexOf(s), 1);
    s.classList.remove('is-on');
    if (!open.length) { document.documentElement.classList.remove('v-lock'); if (window.FL_LENIS) window.FL_LENIS.start(); }
    if (s._onclose) s._onclose();
    if (s._back && s._back.focus) s._back.focus({ preventScroll: true });
    if (!keep) setTimeout(() => s.remove(), 420);
  };
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && open.length) V.closeSheet(); });

  // ---------- the plan editor (inline card, cake sheet, checkout and the header's plan sheet) ----------
  // opts: { seg: show pickup/delivery switch, need: () => notice days, done: show a done button, onDone }
  V.planEditor = (host, opts) => {
    opts = opts || {};
    const need = () => (opts.need ? opts.need() : V.notice());
    host.innerHTML = `<div class="v-ed">
      ${opts.seg ? `<div class="v-seg" data-seg>${segBtns()}</div>` : ''}
      <div><div class="v-ed-h"><b data-where-h></b><span data-where-s></span></div>
        <div class="v-branches">${D.branches.map(b => `<button type="button" class="v-branch" data-branch="${b.id}" aria-pressed="false"><b>${esc(b.name)}</b><span>${esc(b.address.split(',').slice(-2).join(',').trim())}</span></button>`).join('')}</div></div>
      <div><div class="v-ed-h"><b>day</b><span data-day-s></span></div><div class="v-days" data-days></div></div>
      <div><div class="v-ed-h"><b>time</b><span data-time-s></span></div><div class="v-slots" data-slots></div><p class="v-why" data-why></p></div>
      ${opts.done ? '<button type="button" class="v-btn v-ed-done" data-done>done</button>' : ''}
    </div>`;
    const days = $('[data-days]', host);
    const today = V.now().iso;
    days.innerHTML = Array.from({ length: D.days }, (_, k) => {
      const iso = V.addDays(today, k), w = V.dayWord(iso);
      return `<button type="button" class="v-day" data-day="${iso}" aria-pressed="false"><small>${w}</small><b>${parse(iso).getUTCDate()}</b><small>${MONTHS[parse(iso).getUTCMonth()]}</small></button>`;
    }).join('');

    host.addEventListener('click', e => {
      const b = e.target.closest('button'); if (!b || !host.contains(b)) return;
      if (b.dataset.method) V.setPlan({ method: b.dataset.method });
      else if (b.dataset.branch) V.setPlan({ branch: b.dataset.branch });
      else if (b.dataset.day) {
        if (b.getAttribute('aria-disabled') === 'true') { $('[data-why]', host).textContent = whyText(V.dayWhy(b.dataset.day, need()), b.dataset.day); V.pop($('[data-why]', host)); return; }
        const keep = V.plan.slot >= 0 && !V.slotWhy(b.dataset.day, V.plan.slot, need()) ? V.plan.slot : -1;
        V.setPlan({ date: b.dataset.day, slot: keep });
      } else if (b.dataset.slot) {
        if (b.getAttribute('aria-disabled') === 'true') { $('[data-why]', host).textContent = whyText(V.slotWhy(V.plan.date, +b.dataset.slot, need())); V.pop($('[data-why]', host)); return; }
        V.setPlan({ slot: +b.dataset.slot });
      } else if (b.hasAttribute('data-done') && opts.onDone) opts.onDone();
    });

    function segBtns() {
      return `<button type="button" data-method="pickup" aria-pressed="false"><b>pickup</b><small>Collect at a branch</small></button>` +
        (D.delivery.on ? `<button type="button" data-method="delivery" aria-pressed="false"><b>delivery</b><small>We send it to you</small></button>` : '');
    }
    function whyText(w, iso) {
      if (!w) return '';
      if (w.startsWith('needs')) return `Whole cakes need ${need()} days' notice, so the earliest day is ${V.dayShort(V.earliest(need()))}.`;
      if (w === 'too late for today') return `Same-day orders close at ${clock(toMin(D.sameDayCutoff), true)}.`;
      if (w === 'too soon') return 'We need about an hour and a half to get it ready.';
      if (w === 'outside opening hours') return 'That branch is closed at this time.';
      if (w === 'closed that day') return 'That branch is closed that day.';
      return iso ? 'That day has passed.' : 'That time has passed.';
    }
    function sync() {
      const p = V.plan, n = need();
      const seg = $('[data-seg]', host);
      if (seg) {
        seg.classList.toggle('is-2', p.method === 'delivery');
        $$('[data-method]', seg).forEach(b => b.setAttribute('aria-pressed', String(b.dataset.method === p.method)));
      }
      $('[data-where-h]', host).textContent = p.method === 'delivery' ? 'send from' : 'pickup at';
      $('[data-where-s]', host).textContent = p.method === 'delivery' ? 'The branch nearest you. Your address comes at checkout.' : '';
      $$('[data-branch]', host).forEach(b => b.setAttribute('aria-pressed', String(b.dataset.branch === p.branch)));
      $$('[data-day]', host).forEach(b => {
        const w = V.dayWhy(b.dataset.day, n);
        b.setAttribute('aria-disabled', String(!!w));
        b.setAttribute('aria-pressed', String(b.dataset.day === p.date));
        b.title = w ? whyText(w, b.dataset.day) : '';
      });
      $('[data-day-s]', host).textContent = n ? `Whole cakes need ${n} days' notice` : '';
      const slots = V.slots(p.method), box = $('[data-slots]', host);
      if (box.dataset.m !== p.method) {
        box.dataset.m = p.method;
        box.innerHTML = slots.map((s, i) => `<button type="button" class="v-slot" data-slot="${i}" aria-pressed="false">${V.slotLabel(s)}</button>`).join('');
      }
      $$('[data-slot]', box).forEach(b => {
        const w = p.date ? V.slotWhy(p.date, +b.dataset.slot, n) : 'no day';
        b.setAttribute('aria-disabled', String(!!w));
        b.setAttribute('aria-pressed', String(+b.dataset.slot === p.slot && !w));
      });
      $('[data-time-s]', host).textContent = p.date ? V.dayLong(p.date) : 'Choose a day first';
      $('[data-why]', host).textContent = '';
    }
    sync();
    // keep the chosen day in view
    requestAnimationFrame(() => { const on = $('.v-day[aria-pressed="true"]', host); if (on) days.scrollLeft = Math.max(0, on.offsetLeft - days.offsetLeft - 18); });
    const h = () => sync();
    document.addEventListener('v:plan', h);
    document.addEventListener('v:cart', h);
    host._unplan = () => { document.removeEventListener('v:plan', h); document.removeEventListener('v:cart', h); };
    return { sync };
  };

  // the header pill opens this anywhere
  V.openPlan = () => {
    const s = V.sheet('v-plan-sheet', `<div class="v-sheet-scroll"><div class="v-sheet-top"><h2 class="v-h">when and where</h2><button class="v-x" type="button" data-close aria-label="Close">${V.icon.x}</button></div><div data-ed></div></div>`);
    V.planEditor($('[data-ed]', s), { seg: true, done: true, onDone: () => V.closeSheet(s) });
    s._onclose = () => { const e = $('[data-ed]', s); if (e && e._unplan) e._unplan(); };
    V.openSheet(s);
  };

  // ---------- header ----------
  V.header = () => {
    const top = $('.v-top');
    fetch(V.ROOT + 'img/wordmark.svg').then(r => r.text()).then(svg => { const a = $('.v-logo', top); if (a) a.innerHTML = svg.replace(/<svg/, '<svg aria-hidden="true" fill="currentColor"'); }).catch(() => {});
    const pill = $('.v-plan-pill', top), btn = $('.v-cart-btn', top);
    pill.innerHTML = V.icon.cal + '<span></span>';
    btn.innerHTML = V.icon.cart + '<b></b><span class="v-sr">Cart</span>';
    const paint = () => {
      const l = V.planLine(true);
      $('span', pill).textContent = V.plan.date ? l.when : 'When and where';
      const b = $('b', btn), n = V.cartCount();
      if (b.textContent !== String(n || '')) { b.textContent = n || ''; if (n) { btn.classList.remove('is-bump'); void btn.offsetWidth; btn.classList.add('is-bump'); } }
    };
    paint();
    document.addEventListener('v:plan', paint);
    document.addEventListener('v:cart', paint);
    pill.addEventListener('click', () => V.openPlan());
    btn.addEventListener('click', () => V.openCart());
    const stuck = () => top.classList.toggle('is-stuck', scrollY > 140);
    addEventListener('scroll', stuck, { passive: true }); stuck();
  };

  // ---------- cart lines (the cart drawer and the order panel on the landing page) ----------
  V.HOME = './';   // the homepage, from every shop page
  V.linesHtml = () => `<div class="v-lines">${V.cart.map(l => {
    const c = V.cake(l.slug);
    return `<div class="v-line" data-id="${l.id}"><div class="v-line-in">${V.linePic(l)}<div>
      <h4>${esc(c.name)}</h4><p>${V.lineBits(l).map(esc).join(' · ')}</p>
      <div class="v-line-f"><div class="v-qty is-small"><button type="button" data-q="-1" aria-label="One less">−</button><output>${l.qty}</output><button type="button" data-q="1" aria-label="One more">+</button></div><b>${V.rm(V.linePrice(l))}</b></div>
      <div class="v-line-acts">${V.editLine ? '<button type="button" class="v-link" data-edit>edit</button>' : ''}<button type="button" class="v-link" data-rm>remove</button></div>
    </div></div></div>`;
  }).join('')}</div>`;
  // qty steps change the line in place (host._quiet tells the host's own v:cart repaint to skip it);
  // a removed line folds away before the list repaints
  V.bindLines = (host, opts) => {
    opts = opts || {};
    host.addEventListener('click', e => {
      const line = e.target.closest('.v-line'); const id = line && line.dataset.id;
      if (!line || !host.contains(line)) return;
      const q = e.target.closest('[data-q]');
      if (q) {
        const l = V.cart.find(x => x.id === id), nq = l.qty + (+q.dataset.q);
        if (nq <= 0) return removeLine(line, id);
        host._quiet = true; V.qtyLine(id, nq); host._quiet = false;
        $('output', line).textContent = nq; V.pop($('output', line));
        $('.v-line-f b', line).textContent = V.rm(V.linePrice(V.cart.find(x => x.id === id)));
        if (opts.onQty) opts.onQty();
        return;
      }
      if (e.target.closest('[data-rm]')) return removeLine(line, id);
      if (e.target.closest('[data-edit]')) { if (opts.onEdit) opts.onEdit(); V.editLine(id); }
    });
    function removeLine(el, id) {
      el.style.height = el.getBoundingClientRect().height + 'px'; void el.offsetHeight;
      el.classList.add('is-going'); el.style.height = '0px'; el.style.opacity = '0';
      setTimeout(() => { V.qtyLine(id, 0); }, reduced() ? 0 : 380);
    }
  };

  // ---------- the cart ----------
  V.openCart = () => {
    const s = V.sheet('v-cart is-side', `<div class="v-sheet-scroll"><div class="v-sheet-top"><h2 class="v-h">your cart</h2><button class="v-x" type="button" data-close aria-label="Close">${V.icon.x}</button></div><div data-body></div></div><div class="v-sheet-bar" data-bar></div>`);
    const body = $('[data-body]', s), bar = $('[data-bar]', s);
    const paintBar = () => {
      bar.innerHTML = `<div class="v-bar-sum"><b>${V.rm(V.cartTotal())}</b><span>${V.cartCount()} ${V.cartCount() === 1 ? 'cake' : 'cakes'}${V.plan.method === 'delivery' ? ' · plus delivery' : ''}</span></div>
        <a class="v-btn" href="checkout.html" data-go>checkout</a>`;
    };
    const paint = () => {
      if (!V.cart.length) {
        body.innerHTML = `<div class="v-empty"><img src="${V.ROOT}img/cloud-sticker.png" alt=""><h3 class="v-h">nothing here yet</h3><p class="v-fine">Pick a cake and it will wait for you here.</p></div>`;
        bar.innerHTML = `<a class="v-btn is-wide" href="${V.HOME}#gridmenu" data-close>see the cakes</a>`;
        return;
      }
      body.innerHTML = V.linesHtml() + `<div class="v-cart-when" data-when></div>`;
      V.frameAll(body);
      paintWhen();
      paintBar();
    };
    const paintWhen = () => {
      const w = $('[data-when]', body); if (!w) return;
      const l = V.planLine(), issue = V.planIssue(V.notice());
      w.innerHTML = `<b>${esc(l.where)}</b>${l.when ? esc(l.when) : ''}${issue ? `<p class="v-note" style="margin-top:10px">${esc(issue)}</p>` : ''}<button type="button" class="v-link" data-plan>change</button>`;
    };
    body.addEventListener('click', e => { if (e.target.closest('[data-plan]')) V.openPlan(); });
    V.bindLines(body, { onQty: paintBar, onEdit: () => V.closeSheet(s) });
    const h = () => { if (!body._quiet) paint(); }, hw = () => { paintWhen(); if (V.cart.length) paintBar(); };
    document.addEventListener('v:cart', h); document.addEventListener('v:plan', hw);
    s._onclose = () => { document.removeEventListener('v:cart', h); document.removeEventListener('v:plan', hw); };
    paint();
    V.openSheet(s);
    return s;
  };

  // ---------- order number for test mode ----------
  V.testOrderNo = () => { const n = (+localStorage.getItem('fl2-test-no') || 2000) + 1; localStorage.setItem('fl2-test-no', String(n)); return n; };
})();
