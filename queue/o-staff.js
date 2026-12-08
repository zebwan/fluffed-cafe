/* Fluffed staff app: orders, till and kitchen screens beside the queue board.
   Loaded by staff.html after o-shop.js; q-staff.js calls FO.staff.mount() once signed in.
   Same staff session as the queue (one PIN per branch). Database: public.fo_staff_* functions. */
(function () {
  if (!window.FO) return;
  const S = FQ.store, esc = FQ.esc, $ = FQ.$, $$ = FQ.$$;
  const ROOT = '../';
  const VIEWS = ['queue', 'orders', 'till', 'kitchen'];
  const st = {
    bid: null, toast: () => {}, list: [], menu: null, menuAt: 0, menuDirty: false,
    view: 'queue', otab: 'kitchen', station: localStorage.getItem('fo-station') || 'all', soldMode: false,
    known: null, kseen: null, tillSig: '', ok: false
  };
  const call = (fn, args) => S.rpc(fn, Object.assign({ p_session: S.token() }, args || {}));

  const PAY = { online: 'paid online', test: 'test payment', cash: 'cash', card: 'card', qr: 'QR' };
  const STATION = { kitchen: 'kitchen', bar: 'drinks', cakes: 'cakes' };
  const done = o => o.stage === 'done';
  const sinceWord = t => (FQ.ago(t) === 'just now' ? 'just now' : FQ.ago(t) + ' ago');
  const whoFor = o => o.name || (o.source === 'counter' ? (o.dine === 'takeaway' ? 'takeaway' : o.table ? 'table ' + o.table : 'dine-in') : 'guest');
  const takeaway = o => o.source === 'pickup' || o.dine === 'takeaway';
  function where(o) {
    if (o.source === 'queue') {
      const ts = { waiting: 'still in the queue', called: 'table called', seated: 'seated', skipped: 'no-show', cancelled: 'left the queue' }[o.ticketStatus] || '';
      return 'pre-order · ' + esc(o.ticketCode || '') + (ts ? ' · ' + ts : '');
    }
    if (o.source === 'pickup') return 'pickup ' + esc(FQ.clock(o.pickupAt));
    return 'counter · ' + (o.dine === 'takeaway' ? 'takeaway' : o.table ? 'table ' + esc(o.table) : 'dine-in');
  }

  /* ---------- views ---------- */
  function show(view, quiet) {
    if (!VIEWS.includes(view)) view = 'queue';
    st.view = view;
    localStorage.setItem('fq-staff-view', view);
    document.body.dataset.view = view;
    $$('.s-view').forEach(v => v.classList.toggle('is-on', v.dataset.view === view));
    $$('#views [data-view]').forEach(b => b.classList.toggle('is-on', b.dataset.view === view));
    if (!quiet && location.hash !== '#' + view) history.replaceState(null, '', '#' + view);
    if (view !== 'queue') paint();
  }

  function mount(bid, opts) {
    st.bid = bid; st.toast = opts.toast || st.toast;
    $('#v-orders').innerHTML = ordersShell();
    $('#v-till').innerHTML = tillShell();
    $('#v-kitchen').innerHTML = kitchenShell();
    bindOrders(); bindTill(); bindKitchen();
    $('#views').addEventListener('click', e => { const b = e.target.closest('[data-view]'); if (b) show(b.dataset.view); });
    addEventListener('hashchange', () => show(location.hash.slice(1), true));
    show(location.hash.slice(1) || localStorage.getItem('fq-staff-view') || 'queue', true);
    S.subscribe(m => { if (m && m.type === 'menu') st.menuDirty = true; });
    FQ.live(refresh, 15000);
    setInterval(() => { if (st.view === 'kitchen') paintKitchen(); }, 30000); // timers
  }

  async function refresh() {
    if (!st.bid) return;
    S.want(st.bid);
    const needMenu = !st.menu || st.menuDirty || Date.now() - st.menuAt > 60000;
    let list, menu;
    try {
      [list, menu] = await Promise.all([call('fo_staff_list'), needMenu ? call('fo_staff_menu') : null]);
    } catch (e) {
      // orders not set up in the database yet: the board stays a queue board
      if (!st.ok && e.message === 'server') { $('#views').hidden = true; show('queue', true); }
      console.warn('orders:', e.message);
      return; // the queue's own refresh reports a lost connection
    }
    if (!st.ok) { st.ok = true; $('#views').hidden = false; }
    if (menu) { st.menu = menu; st.menuAt = Date.now(); st.menuDirty = false; }
    st.list = list;
    notice();
    badges();
    paint();
  }

  function paint() {
    if (st.view === 'orders') paintOrders();
    if (st.view === 'till') paintTill();
    if (st.view === 'kitchen') paintKitchen();
  }

  function badges() {
    const n = s => st.list.filter(o => o.stage === s).length;
    const set = (id, v, hot) => { const b = $(id); if (!b) return; b.textContent = v || ''; b.classList.toggle('is-hot', !!hot); };
    const refunds = st.list.filter(o => o.pay === 'refund-due').length;
    set('#vb-orders', n('ready') + refunds, refunds > 0);
    set('#vb-kitchen', n('kitchen'));
  }

  // new orders and changes since the last look: chime and say so
  function notice() {
    const first = st.known === null;
    if (first) st.known = new Set();
    const fresh = [];
    st.list.forEach(o => {
      const k = o.id + o.stage + o.pay;
      if (!st.known.has(k)) { st.known.add(k); if (!first) fresh.push(o); }
    });
    if (first || !fresh.length) return;
    const kitchen = fresh.filter(o => o.stage === 'kitchen');
    const booked = fresh.filter(o => o.stage === 'waiting' && o.pay === 'paid');
    const refunds = fresh.filter(o => o.pay === 'refund-due');
    if (kitchen.length) FQ.sound.chime(st.view === 'kitchen' ? 'call' : 'ding');
    else if (booked.length || refunds.length) FQ.sound.chime('ding');
    const o = refunds[0] || booked[0] || kitchen.find(x => x.source !== 'counter');
    if (!o) return;
    if (o.pay === 'refund-due') st.toast(`#${o.n} cancelled${o.cancelBy === 'ticket' ? ': ' + (o.ticketCode || 'the guest') + ' left the queue' : ''}. Refund ${FO.rm2(o.total)}.`);
    else if (o.stage === 'waiting') st.toast(o.source === 'queue'
      ? `New pre-order #${o.n} for ${o.ticketCode}. It goes to the kitchen when their table is called.`
      : `New pickup order #${o.n} for ${FQ.clock(o.pickupAt)}.`);
    else st.toast(`#${o.n} is in the kitchen (${o.source === 'queue' ? 'pre-order ' + o.ticketCode : 'pickup ' + FQ.clock(o.pickupAt)}).`);
  }

  async function act(a, id) {
    const o = st.list.find(x => x.id === id);
    if (!o) return;
    if (a === 'cancel' && !confirm(`Cancel order #${o.n}?${o.pay === 'paid' ? ' It has been paid, so it moves to refunds.' : ''}`)) return;
    if (a === 'refunded' && !confirm(`Mark #${o.n} as refunded? Do this once the ${FO.rm2(o.total)} is back with the guest.`)) return;
    try { await call('fo_staff_act', { p_id: id, p_action: a }); }
    catch (e) { st.toast(e.message === 'bad-action' ? 'That order has already moved on.' : 'Could not reach the system. Try again.'); return refresh(); }
    const back = () => call('fo_staff_act', { p_id: id, p_action: 'back' }).then(refresh);
    if (a === 'ready') st.toast(`#${o.n} ready.`, back);
    if (a === 'done') st.toast(`#${o.n} ${takeaway(o) ? 'picked up' : 'served'}.`, back);
    if (a === 'fire') st.toast(`#${o.n} sent to the kitchen.`);
    if (a === 'cancel') st.toast(`#${o.n} cancelled.`);
    if (a === 'refunded') st.toast(`#${o.n} marked as refunded.`);
    if (a === 'back') st.toast(`#${o.n} moved back.`);
    refresh();
  }

  /* ---------- orders (front of house) ---------- */
  function ordersShell() {
    return `
      <div class="s-wrap">
        <div class="s-main">
          <section class="q-card s-list">
            <nav class="s-tabs" id="o-tabs">
              <button class="s-tab" data-otab="kitchen" type="button">in the kitchen<b>0</b></button>
              <button class="s-tab" data-otab="ready" type="button">ready<b>0</b></button>
              <button class="s-tab" data-otab="waiting" type="button">coming up<b>0</b></button>
              <button class="s-tab" data-otab="done" type="button">done today<b>0</b></button>
              <button class="s-tab o-tab-refund" data-otab="refunds" type="button">refunds<b>0</b></button>
            </nav>
            <p class="o-paying" id="o-paying" hidden></p>
            <div class="s-rows" id="o-rows"></div>
          </section>
        </div>
        <aside class="s-side">
          <section class="q-card o-online">
            <h2 class="q-h" style="font-size:28px">online orders</h2>
            <button class="s-toggle is-light" id="o-open" type="button"><i></i><span>taking online orders</span></button>
            <p class="q-fine" id="o-online-p"></p>
            <p class="o-testnote" id="o-test" hidden>Test mode: online payments are pretend until HitPay is connected.</p>
            <a class="q-link" id="o-takeaway" target="_blank" rel="noopener">open the takeaway page</a>
          </section>
          <section class="q-card">
            <h2 class="q-h" style="font-size:28px;margin-bottom:12px">today</h2>
            <div class="s-today" id="o-today"></div>
          </section>
        </aside>
      </div>`;
  }

  function bindOrders() {
    const v = $('#v-orders');
    $('#o-takeaway').href = 'order.html?b=' + encodeURIComponent(st.bid) + '&try=1';
    $('#o-tabs').addEventListener('click', e => { const b = e.target.closest('[data-otab]'); if (b) { st.otab = b.dataset.otab; paintOrders(true); } });
    v.addEventListener('click', e => { const b = e.target.closest('[data-oa]'); if (b) act(b.dataset.oa, b.dataset.id); });
    $('#o-open').addEventListener('click', async () => {
      const on = !(st.menu && st.menu.window && !st.menu.window.paused);
      await call('fo_set_orders_open', { p_open: on });
      st.menuDirty = true;
      st.toast(on ? 'Online orders back on (they still follow opening hours).' : 'Online orders paused. Guests are asked to order at the counter.');
      refresh();
    });
  }

  function orderRow(o, animate) {
    const bits = [where(o), FO.rm2(o.total) + ' · ' + (PAY[o.payMethod] || o.payMethod || 'unpaid')];
    let acts = '';
    const btn = (a, label, cls) => `<button class="s-btn${cls ? ' ' + cls : ''}" type="button" data-oa="${a}" data-id="${o.id}">${label}</button>`;
    if (o.pay === 'refund-due') {
      bits.push('<span class="s-flag is-hot">refund ' + FO.rm2(o.total) + (o.payMethod === 'online' ? ' in HitPay' : '') + '</span>');
      acts = btn('refunded', 'mark refunded');
    } else if (o.stage === 'waiting') {
      bits.push(o.source === 'pickup' ? 'goes to the kitchen ' + (st.menu ? (st.menu.window.lead || 20) : 20) + ' min before pickup' : 'goes to the kitchen when their table is called');
      acts = btn('fire', 'send to kitchen now') + btn('cancel', 'cancel', 'is-quiet');
    } else if (o.stage === 'kitchen') {
      bits.push('sent ' + sinceWord(o.firedAt));
      acts = btn('ready', 'ready') + btn('cancel', 'cancel', 'is-quiet');
    } else if (o.stage === 'ready') {
      bits.push('ready ' + sinceWord(o.readyAt));
      acts = btn('done', takeaway(o) ? 'picked up' : 'served') + btn('back', 'back to kitchen', 'is-quiet');
    } else if (done(o)) {
      bits.push((takeaway(o) ? 'picked up ' : 'served ') + sinceWord(o.doneAt));
      acts = btn('back', 'undo', 'is-quiet');
    } else if (o.stage === 'cancelled') {
      bits.push('cancelled' + (o.pay === 'refunded' ? ' · refunded' : ''));
    }
    if (o.test) bits.push('<span class="o-test">test</span>');
    const items = o.items.map(i => `${i.qty}× ${esc(i.name)}`).join(', ');
    return `
      <article class="s-row o-row is-${o.stage}${o.pay === 'refund-due' ? ' is-refund' : ''}${animate ? ' is-new' : ''}">
        <div class="s-code o-code is-${o.source}">#${o.n}</div>
        <div class="s-who">
          <b>${esc(whoFor(o))}</b>
          <p>${bits.map(x => `<span>${x}</span>`).join('')}</p>
          <p class="o-row-items">${items}${o.note ? ` · <i>${esc(o.note)}</i>` : ''}</p>
        </div>
        <div class="s-acts">${acts}</div>
      </article>`;
  }

  const oseen = new Set();
  function paintOrders(force) {
    if (!$('#o-rows')) return;
    const L = st.list.filter(o => o.pay !== 'unpaid');
    const groups = {
      kitchen: L.filter(o => o.stage === 'kitchen').sort((a, b) => a.firedAt - b.firedAt),
      ready: L.filter(o => o.stage === 'ready').sort((a, b) => a.readyAt - b.readyAt),
      waiting: L.filter(o => o.stage === 'waiting').sort((a, b) => (a.pickupAt || a.paidAt) - (b.pickupAt || b.paidAt)),
      done: L.filter(o => done(o) || (o.stage === 'cancelled' && o.pay !== 'refund-due')).sort((a, b) => (b.doneAt || b.cancelledAt) - (a.doneAt || a.cancelledAt)),
      refunds: L.filter(o => o.pay === 'refund-due')
    };
    $$('#o-tabs [data-otab]').forEach(t => {
      t.classList.toggle('is-on', t.dataset.otab === st.otab);
      t.querySelector('b').textContent = groups[t.dataset.otab].length;
      if (t.dataset.otab === 'refunds') t.hidden = !groups.refunds.length && st.otab !== 'refunds';
    });
    const paying = st.list.filter(o => o.pay === 'unpaid' && o.stage === 'new').length;
    $('#o-paying').hidden = !paying;
    $('#o-paying').textContent = paying === 1 ? '1 guest is paying for an online order right now.' : paying + ' guests are paying for online orders right now.';
    // first look: open the first list that has something in it
    if (!oseen.size && !force && !groups[st.otab].length) st.otab = ['kitchen', 'ready', 'waiting', 'refunds'].find(k => groups[k].length) || st.otab;
    $$('#o-tabs [data-otab]').forEach(t => t.classList.toggle('is-on', t.dataset.otab === st.otab));
    const rows = groups[st.otab];
    const first = !oseen.size;
    $('#o-rows').innerHTML = rows.length ? rows.map(o => {
      const k = o.id + o.stage + o.pay, isNew = !first && !force && !oseen.has(k);
      oseen.add(k);
      return orderRow(o, isNew);
    }).join('') : `<div class="s-empty"><img src="${ROOT}img/cloud-sticker.png" alt="">${{
      kitchen: 'Nothing cooking right now.', ready: 'Nothing waiting to go out.', waiting: 'No pre-orders or pickups coming up.',
      done: 'Nothing yet today.', refunds: 'No refunds to do.' }[st.otab]}</div>`;
    st.list.forEach(o => oseen.add(o.id + o.stage + o.pay));

    // online ordering switch
    const w = (st.menu && st.menu.window) || {};
    const tg = $('#o-open');
    tg.classList.toggle('is-on', !w.paused);
    tg.querySelector('span').textContent = w.paused ? 'online orders paused' : w.open ? 'taking online orders' : 'online orders closed now';
    $('#o-online-p').textContent = w.paused
      ? 'Guests can\'t pre-order or order takeaway. The queue is not affected.'
      : w.opens != null ? `Pre-orders from the queue, and takeaway until ${FQ.hours.fmt(w.lastOrder)}. Pause it when the kitchen is too busy.` : 'Closed today.';
    $('#o-test').hidden = !(st.menu && st.menu.payMode === 'test');

    // today
    const today = L.filter(o => o.pay === 'paid' && o.stage !== 'cancelled' && !o.test);
    const sum = today.reduce((a, o) => a + o.total, 0);
    const tests = L.filter(o => o.test && o.stage !== 'cancelled').length;
    $('#o-today').innerHTML = `
      <div><b>${today.length}</b><span>orders</span></div>
      <div><b>${FO.rm(sum)}</b><span>sales</span></div>
      <div><b>${today.filter(o => o.source !== 'counter').length}</b><span>online</span></div>
      <div><b>${today.filter(o => o.source === 'counter').length}</b><span>at the counter</span></div>
      ${tests ? `<p class="q-fine" style="grid-column:1/-1;margin:2px 0 0">${tests} test ${tests === 1 ? 'order' : 'orders'} not counted.</p>` : ''}`;
  }

  /* ---------- till (counter sales) ---------- */
  const TILL = () => 'fo-till-' + st.bid;
  let till = { cart: {}, dine: 'dine-in', cat: null };
  function loadTill() { try { till = Object.assign(till, JSON.parse(sessionStorage.getItem(TILL())) || {}); } catch (e) { /* new till */ } }
  const saveTill = () => sessionStorage.setItem(TILL(), JSON.stringify({ cart: till.cart, dine: till.dine, cat: till.cat }));

  function tillShell() {
    return `
      <div class="o-till">
        <section class="o-till-menu">
          <div class="o-till-bar">
            <div class="s-filters" id="t-cats"></div>
            <span class="s-grow"></span>
            <button class="s-chip o-sold-chip" id="t-sold" type="button">sold out…</button>
          </div>
          <p class="o-sold-hint" id="t-sold-hint">Tap a dish to mark it sold out for today. Tap it again to bring it back. Customers see the change straight away.</p>
          <div class="o-tiles" id="t-tiles"></div>
        </section>
        <aside class="q-card o-ticket">
          <div class="o-ticket-head"><h2 class="q-h">new order</h2><button class="q-link" id="t-clear" type="button">clear</button></div>
          <div class="o-tlines" id="t-lines"></div>
          <div class="o-seg" id="t-dine" role="group" aria-label="Dine-in or takeaway">
            <button type="button" data-dine="dine-in">dine-in</button>
            <button type="button" data-dine="takeaway">takeaway</button>
          </div>
          <div class="o-ticket-fields">
            <label class="o-field" id="t-table-f"><span>table</span><input class="q-input" id="t-table" maxlength="10" autocomplete="off" inputmode="numeric"></label>
            <input class="q-input" id="t-name" placeholder="Name (optional)" maxlength="40" autocomplete="off">
          </div>
          <textarea class="q-input o-note" id="t-note" rows="2" maxlength="200" placeholder="Note for the kitchen"></textarea>
          <div class="o-total"><span>total</span><b id="t-total">RM 0.00</b></div>
          <div class="o-paybtns">
            <button class="s-btn" type="button" data-pay="cash">cash</button>
            <button class="s-btn" type="button" data-pay="card">card</button>
            <button class="s-btn" type="button" data-pay="qr"><span class="q-keep">QR</span></button>
          </div>
          <div id="t-last"></div>
        </aside>
      </div>`;
  }

  const items = () => (st.menu && st.menu.items) || [];
  const tillTotal = () => items().reduce((a, m) => a + (till.cart[m.id] || 0) * m.price, 0);

  function bindTill() {
    loadTill();
    const v = $('#v-till');
    $('#t-cats').addEventListener('click', e => { const b = e.target.closest('[data-cat]'); if (b) { till.cat = b.dataset.cat; saveTill(); st.tillSig = ''; paintTill(); } });
    $('#t-sold').addEventListener('click', () => {
      st.soldMode = !st.soldMode;
      v.classList.toggle('is-sold', st.soldMode);
      $('#t-sold').textContent = st.soldMode ? 'done' : 'sold out…';
    });
    $('#t-tiles').addEventListener('click', async e => {
      const t = e.target.closest('[data-id]'); if (!t) return;
      const m = items().find(x => x.id === t.dataset.id); if (!m) return;
      if (st.soldMode) {
        t.classList.toggle('is-out', !m.soldOut);
        try {
          await call('fo_sold_out', { p_item: m.id, p_out: !m.soldOut });
          st.toast(m.soldOut ? m.name + ' is back on.' : m.name + ' marked sold out for today.');
        } catch (x) { st.toast('Could not change that. Try again.'); }
        st.menuDirty = true; return refresh();
      }
      if (m.soldOut) return;
      till.cart[m.id] = Math.min(20, (till.cart[m.id] || 0) + 1);
      saveTill(); FQ.buzz(10);
      const n = t.querySelector('.o-tile-n');
      n.textContent = till.cart[m.id]; t.classList.add('is-in');
      n.classList.remove('is-pop'); void n.offsetWidth; n.classList.add('is-pop');
      lines();
    });
    $('#t-lines').addEventListener('click', e => {
      const d = e.target.closest('[data-d]'); if (!d) return;
      const id = d.closest('[data-id]').dataset.id;
      const q = (till.cart[id] || 0) + Number(d.dataset.d);
      if (q > 0) till.cart[id] = Math.min(20, q); else delete till.cart[id];
      saveTill(); st.tillSig = ''; paintTill();
    });
    $('#t-dine').addEventListener('click', e => { const b = e.target.closest('[data-dine]'); if (b) { till.dine = b.dataset.dine; saveTill(); dine(); } });
    $('#t-clear').addEventListener('click', () => clearTill());
    v.querySelector('.o-paybtns').addEventListener('click', e => { const b = e.target.closest('[data-pay]'); if (b) pay(b.dataset.pay); });
  }

  function dine() {
    $$('#t-dine [data-dine]').forEach(b => b.classList.toggle('is-on', b.dataset.dine === till.dine));
    $('#t-table-f').hidden = till.dine !== 'dine-in';
  }
  function clearTill() {
    till.cart = {}; saveTill();
    ['#t-table', '#t-name', '#t-note'].forEach(s => { $(s).value = ''; });
    st.tillSig = ''; paintTill();
  }

  function lines() {
    const inCart = items().filter(m => till.cart[m.id]);
    $('#t-lines').innerHTML = inCart.length ? inCart.map(m => `
      <div class="o-tline" data-id="${esc(m.id)}">
        <span class="o-tline-name">${esc(m.name)}</span>
        <div class="o-step is-small">
          <button type="button" data-d="-1" aria-label="One less">−</button>
          <output>${till.cart[m.id]}</output>
          <button type="button" data-d="1" aria-label="One more">+</button>
        </div>
        <b>${FO.rm(m.price * till.cart[m.id])}</b>
      </div>`).join('') : '<p class="o-tempty">Tap dishes on the left to add them.</p>';
    const tot = tillTotal();
    $('#t-total').textContent = FO.rm2(tot);
    $$('[data-pay]').forEach(b => { b.disabled = !tot; });
  }

  function paintTill() {
    if (!$('#t-tiles') || !st.menu) return;
    const list = items();
    Object.keys(till.cart).forEach(id => { const m = list.find(x => x.id === id); if (!m || m.soldOut) delete till.cart[id]; });
    const cats = [...new Set(list.map(m => m.cat))];
    if (!till.cat || !cats.includes(till.cat)) till.cat = cats[0];
    const sig = till.cat + '|' + list.map(m => m.id + m.price + m.soldOut + (till.cart[m.id] || 0)).join();
    if (sig !== st.tillSig) {
      st.tillSig = sig;
      $('#t-cats').innerHTML = cats.map(c => `<button class="s-chip${c === till.cat ? ' is-on' : ''}" type="button" data-cat="${esc(c)}">${esc(c)}</button>`).join('');
      $('#t-tiles').innerHTML = list.filter(m => m.cat === till.cat).map(m => `
        <button class="o-tile${m.soldOut ? ' is-out' : ''}${till.cart[m.id] ? ' is-in' : ''}" type="button" data-id="${esc(m.id)}">
          <span class="o-tile-pic${m.img ? '' : ' is-blank'}"><img src="${ROOT + esc(m.img || 'img/cloud-sticker.png')}" alt="" loading="lazy"></span>
          <b>${esc(m.name)}</b>
          <span class="o-tile-price">${m.soldOut ? 'sold out' : FO.rm(m.price)}</span>
          <i class="o-tile-n">${till.cart[m.id] || ''}</i>
        </button>`).join('');
    }
    dine();
    lines();
  }

  function pay(method) {
    const tot = tillTotal();
    if (!tot) return;
    const word = { cash: 'cash', card: 'card', qr: 'QR' }[method];
    const quick = [tot, Math.ceil(tot / 1000) * 1000, Math.ceil(tot / 5000) * 5000, Math.ceil(tot / 10000) * 10000]
      .filter((v, i, a) => a.indexOf(v) === i).slice(0, 4);
    const sh = FO.sheet(`
      <div class="o-paysheet">
        <h2 class="q-h">${word} · <span class="q-keep">${FO.rm2(tot)}</span></h2>
        ${method === 'cash' ? `
          <label class="q-label" for="c-in">cash received</label>
          <input class="q-input o-cash" id="c-in" inputmode="decimal" autocomplete="off" placeholder="${(tot / 100).toFixed(2)}">
          <div class="o-quick">${quick.map(v => `<button class="s-chip" type="button" data-q="${v}">${v === tot ? 'exact' : FO.rm(v)}</button>`).join('')}</div>
          <p class="o-change">change <b id="c-change">RM 0.00</b></p>`
        : `<p>${method === 'card' ? 'Take the payment on the card terminal.' : 'Show the DuitNow QR and check the payment comes in.'} Tap confirm once it says approved.</p>`}
        <p class="o-err" role="alert"></p>
        <button class="q-btn is-wide" type="button" data-ok>${method === 'cash' ? 'cash received' : 'paid'} · send to kitchen</button>
        <button class="q-link" type="button" data-close>back</button>
      </div>`, { label: 'Take payment' });
    const root = sh.el, ok = $('[data-ok]', root);
    let given = tot;
    const cashIn = $('#c-in', root);
    if (cashIn) {
      const upd = () => {
        const v = Math.round(parseFloat(cashIn.value || '0') * 100);
        given = cashIn.value ? v : tot;
        const ch = given - tot;
        $('#c-change', root).textContent = FO.rm2(Math.max(0, ch));
        ok.disabled = ch < 0;
      };
      cashIn.addEventListener('input', upd);
      $('.o-quick', root).addEventListener('click', e => { const b = e.target.closest('[data-q]'); if (b) { cashIn.value = (b.dataset.q / 100).toFixed(2); upd(); } });
      setTimeout(() => cashIn.focus(), 350);
    }
    ok.addEventListener('click', async () => {
      ok.disabled = true;
      try {
        const r = await call('fo_staff_create', {
          p_items: Object.keys(till.cart).map(id => ({ id, qty: till.cart[id] })),
          p_name: $('#t-name').value, p_dine: till.dine, p_table: till.dine === 'dine-in' ? $('#t-table').value : '',
          p_method: method, p_note: $('#t-note').value
        });
        sh.close();
        const change = method === 'cash' && given > tot ? ' · change ' + FO.rm2(given - tot) : '';
        $('#t-last').innerHTML = `<div class="s-issued"><b>#${r.n}</b><span>Sent to the kitchen. ${FO.rm2(r.total)} ${word}${change}. Tell the guest their number.</span></div>`;
        st.toast(`#${r.n} sent to the kitchen.`);
        clearTill();
        refresh();
      } catch (e) {
        ok.disabled = false;
        $('.o-err', root).textContent = e.message === 'sold-out' ? 'Something in this order is sold out. Take it off and try again.'
          : e.message === 'menu-changed' ? 'The menu changed. Check the order and try again.'
          : 'Could not reach the system. Nothing was saved, try again.';
        if (e.message === 'sold-out' || e.message === 'menu-changed') { st.menuDirty = true; refresh(); }
      }
    });
  }

  /* ---------- kitchen screen ---------- */
  function kitchenShell() {
    return `
      <div class="o-kds">
        <div class="o-kds-bar">
          <div class="s-filters" id="k-st">
            <button class="s-chip" type="button" data-st="all">everything</button>
            <button class="s-chip" type="button" data-st="kitchen">kitchen</button>
            <button class="s-chip" type="button" data-st="bar">drinks</button>
            <button class="s-chip" type="button" data-st="cakes">cakes</button>
          </div>
          <span class="s-grow"></span>
          <span class="o-kds-count" id="k-count"></span>
        </div>
        <div class="o-kgrid" id="k-grid"></div>
        <div class="o-kready" id="k-ready"></div>
      </div>`;
  }

  // lines the cook has ticked off, per order (this tablet only)
  let struck = {};
  try { struck = JSON.parse(localStorage.getItem('fo-struck')) || {}; } catch (e) { struck = {}; }
  const saveStruck = () => localStorage.setItem('fo-struck', JSON.stringify(struck));

  function bindKitchen() {
    $('#k-st').addEventListener('click', e => {
      const b = e.target.closest('[data-st]'); if (!b) return;
      st.station = b.dataset.st; localStorage.setItem('fo-station', st.station);
      paintKitchen(true);
    });
    $('#v-kitchen').addEventListener('click', e => {
      const li = e.target.closest('li[data-line]');
      const card = e.target.closest('[data-kid]');
      if (li && card) {
        const id = card.dataset.kid, i = Number(li.dataset.line);
        const s = new Set(struck[id] || []);
        if (s.has(i)) s.delete(i); else s.add(i);
        struck[id] = [...s]; saveStruck();
        li.classList.toggle('is-done', s.has(i));
        return;
      }
      const k = e.target.closest('[data-k]');
      if (k && card) {
        if (k.dataset.k === 'ready') { card.classList.add('is-leaving'); setTimeout(() => act('ready', card.dataset.kid), 220); }
        if (k.dataset.k === 'print') printTicket(st.list.find(o => o.id === card.dataset.kid));
        return;
      }
      const back = e.target.closest('[data-back]');
      if (back) act('back', back.dataset.back);
    });
  }

  function kTicket(o, isNew) {
    const ls = o.items.map((it, i) => Object.assign({ i }, it)).filter(it => st.station === 'all' || it.station === st.station);
    if (!ls.length) return '';
    const mins = Math.max(0, Math.floor((Date.now() - (o.firedAt || o.paidAt || o.createdAt)) / 60000));
    const heat = mins >= 15 ? ' is-late' : mins >= 10 ? ' is-warn' : '';
    const s = new Set(struck[o.id] || []);
    const kind = o.source === 'pickup' ? 'pickup ' + esc(FQ.clock(o.pickupAt)) : o.source === 'queue' ? 'pre-order ' + esc(o.ticketCode || '') : (o.dine === 'takeaway' ? 'takeaway' : o.table ? 'table ' + esc(o.table) : 'dine-in');
    return `
      <article class="o-kt${heat}${isNew ? ' is-new' : ''}${takeaway(o) ? ' is-away' : ''}" data-kid="${o.id}">
        <header>
          <b>#${o.n}</b>
          <span>${kind}${o.name ? ' · ' + esc(o.name) : ''}</span>
          <time>${mins < 1 ? 'new' : mins + ' min'}</time>
        </header>
        ${takeaway(o) ? '<p class="o-kt-away">takeaway: pack it</p>' : ''}
        <ul>${ls.map(it => `
          <li data-line="${it.i}" class="${s.has(it.i) ? 'is-done' : ''}">
            <b>${it.qty}</b><span>${esc(it.name)}${it.note ? `<em>${esc(it.note)}</em>` : ''}</span>
            ${st.station === 'all' ? `<i class="o-st is-${esc(it.station)}">${STATION[it.station] || esc(it.station)}</i>` : ''}
          </li>`).join('')}</ul>
        ${o.note ? `<p class="o-kt-note">${esc(o.note)}</p>` : ''}
        <footer>
          <button class="s-btn" type="button" data-k="ready">ready</button>
          <button class="s-btn is-quiet" type="button" data-k="print">print</button>
        </footer>
      </article>`;
  }

  function paintKitchen(force) {
    const grid = $('#k-grid');
    if (!grid) return;
    $$('#k-st [data-st]').forEach(b => b.classList.toggle('is-on', b.dataset.st === st.station));
    const cooking = st.list.filter(o => o.stage === 'kitchen').sort((a, b) => a.firedAt - b.firedAt);
    const first = st.kseen === null;
    if (first) st.kseen = new Set();
    const html = cooking.map(o => {
      const isNew = !first && !force && !st.kseen.has(o.id);
      st.kseen.add(o.id);
      return kTicket(o, isNew);
    }).filter(Boolean);
    grid.innerHTML = html.length ? html.join('') : `<div class="s-empty o-kempty"><img src="${ROOT}img/cloud-sticker.png" alt="">All caught up. New orders appear here with a chime.</div>`;
    $('#k-count').textContent = html.length ? FO.items(html.length).replace('item', 'ticket') : '';
    // ids of orders no longer cooking: forget their ticks
    Object.keys(struck).forEach(id => { if (!st.list.some(o => o.id === id && o.stage === 'kitchen')) delete struck[id]; });
    saveStruck();
    const ready = st.list.filter(o => o.stage === 'ready').sort((a, b) => b.readyAt - a.readyAt).slice(0, 6);
    $('#k-ready').innerHTML = ready.length
      ? `<span>ready, waiting to go out</span>${ready.map(o => `<button type="button" data-back="${o.id}" title="Back to the kitchen">#${o.n} <small>↩</small></button>`).join('')}`
      : '';
  }

  // browser print of one ticket (kitchen printer through the tablet's print dialog)
  function printTicket(o) {
    if (!o) return;
    let el = $('#o-print');
    if (!el) { el = document.createElement('div'); el.id = 'o-print'; el.className = 'o-print'; document.body.appendChild(el); }
    const kind = o.source === 'pickup' ? 'PICKUP ' + FQ.clock(o.pickupAt) : o.source === 'queue' ? 'PRE-ORDER ' + (o.ticketCode || '') : (o.dine === 'takeaway' ? 'TAKEAWAY' : o.table ? 'TABLE ' + o.table : 'DINE-IN');
    el.innerHTML = `
      <h1>#${o.n}</h1>
      <p>${esc(kind)}${o.name ? '<br>' + esc(o.name) : ''}</p>
      <p>${esc(FQ.clock(o.firedAt || Date.now()))}</p>
      <ul>${o.items.map(it => `<li><b>${it.qty}×</b> ${esc(it.name)}${it.note ? '<br><i>' + esc(it.note) + '</i>' : ''}</li>`).join('')}</ul>
      ${o.note ? `<p><b>Note:</b> ${esc(o.note)}</p>` : ''}`;
    document.documentElement.classList.add('o-printing');
    const off = () => { document.documentElement.classList.remove('o-printing'); removeEventListener('afterprint', off); };
    addEventListener('afterprint', off);
    window.print();
  }

  FO.staff = { mount, show };
})();
