/* Fluffed staff app: orders, till and kitchen screens beside the queue board.
   Loaded by staff.html after o-shop.js; q-staff.js calls FO.staff.mount() once signed in.
   Same staff session as the queue (one PIN per branch). Database: public.fo_staff_* functions. */
(function () {
  if (!window.FO) return;
  const S = FQ.store, esc = FQ.esc, $ = FQ.$, $$ = FQ.$$;
  const ROOT = '../';
  const VIEWS = ['queue', 'orders', 'till', 'kitchen', 'print'];
  const st = {
    bid: null, toast: () => {}, list: [], menu: null, menuAt: 0, menuDirty: false,
    view: 'queue', otab: 'kitchen', station: localStorage.getItem('fo-station') || 'all', soldMode: false,
    known: null, kseen: null, tillSig: '', ok: false,
    printers: null, psheet: null, psig: ''   // printers: null = printing not set up in the database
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
    if ((view === 'kitchen' || view === 'print') && st.ok) loadPrinters();
  }

  function mount(bid, opts) {
    st.bid = bid; st.toast = opts.toast || st.toast;
    $('#v-orders').innerHTML = ordersShell();
    $('#v-till').innerHTML = tillShell();
    $('#v-kitchen').innerHTML = kitchenShell();
    $('#v-print').innerHTML = printShell();
    bindOrders(); bindTill(); bindKitchen(); bindPrint();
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
    if (st.view === 'kitchen' || st.view === 'print' || st.psheet) loadPrinters();
  }

  function paint() {
    if (st.view === 'orders') paintOrders();
    if (st.view === 'till') paintTill();
    if (st.view === 'kitchen') paintKitchen();
    if (st.view === 'print') paintPrint();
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
          <span class="o-tile-pic${m.img ? '' : ' is-blank'}">${FO.img(m.img)}</span>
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
          <button class="o-pbtn" type="button" id="k-printer" hidden><i></i><span>printers</span></button>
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
    $('#k-printer').addEventListener('click', openPrinters);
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
        if (k.dataset.k === 'print') reprint(st.list.find(o => o.id === card.dataset.kid));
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
          <button class="s-btn is-quiet" type="button" data-k="print">${st.printers && st.printers.length ? 'print again' : 'print'}</button>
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

  /* ---------- cloud printers (queue-db/printing.sql + Edge Function fo-print) ----------
     Orders print by themselves; this is where staff add a printer, give it its link, choose its
     stations and see that it's alive. */
  const ALL_ST = ['kitchen', 'cakes', 'bar'];
  const printUrl = key => FQ.config.backend.url + '/functions/v1/fo-print/' + key;
  let ploading = false;
  async function loadPrinters() {
    if (ploading) return;
    ploading = true;
    try { st.printers = await call('fo_printers'); }
    catch (e) { if (e.message === 'server') st.printers = null; }   // not installed yet: no button
    finally { ploading = false; }
    paintPrinterBtn();
    if (st.psheet) paintPrinterSheet();
  }

  function pState(p) {
    if (!p.online) return { cls: 'is-bad', text: p.seenAt ? 'offline since ' + FQ.clock(p.seenAt) : 'not connected yet' };
    if (p.status && !/^2/.test(p.status)) return { cls: 'is-warn', text: 'needs a look: ' + p.status.replace(/^\d+\s*/, '').toLowerCase() };
    if (p.failed.length) return { cls: 'is-warn', text: p.failed.length + " didn't print" };
    if (p.waiting) return { cls: 'is-busy', text: 'printing, ' + p.waiting + ' to go' };
    return { cls: 'is-ok', text: 'on, waiting for orders' };
  }

  function paintPrinterBtn() {
    const b = $('#k-printer');
    if (!b) return;
    const ps = st.printers;
    b.hidden = !ps;
    if (!ps) return;
    let cls = 'is-none', text = 'add a printer';
    if (ps.length) {
      const sts = ps.map(pState), worst = ['is-bad', 'is-warn', 'is-busy', 'is-ok'].find(c => sts.some(x => x.cls === c));
      cls = worst;
      const n = sts.filter(x => x.cls === worst).length;
      text = worst === 'is-bad' ? (n > 1 ? n + ' printers offline' : 'printer offline')
        : worst === 'is-warn' ? (ps.length > 1 ? 'printer needs a look' : sts[0].text)
        : worst === 'is-busy' ? 'printing'
        : ps.length > 1 ? ps.length + ' printers on' : 'printer on';
    }
    b.className = 'o-pbtn ' + cls;
    b.querySelector('span').textContent = text;
    // the kitchen cards say "print again" once a printer is set up
    if (st.view === 'kitchen') $$('#k-grid [data-k="print"]').forEach(x => { x.textContent = ps.length ? 'print again' : 'print'; });
    if (st.view === 'print') paintPrint();
  }

  function openPrinters() {
    if (st.psheet) return;
    st.psig = '';
    st.psheet = FO.sheet(`
      <div class="o-sh-top"><h2 class="q-h">printers</h2><button class="o-x" type="button" data-close aria-label="Close">×</button></div>
      <p class="o-lead">Orders print by themselves on a Star cloud printer (mC-Print3): one slip per station, cut apart. <a href="printer.html?b=${esc(st.bid)}" target="_blank" rel="noopener">See what a slip looks like</a>.</p>
      <div class="o-plist" id="p-list"></div>
      <form class="o-padd" id="p-add">
        <h3>add a printer</h3>
        <input class="q-input" id="p-name" maxlength="40" autocomplete="off" placeholder="name, e.g. cake counter" aria-label="Printer name">
        <div class="o-pst" id="p-new-st">${ALL_ST.map(x => `<button class="s-chip is-on" type="button" data-nst="${x}">${STATION[x]}</button>`).join('')}</div>
        <p class="o-lead">It prints the slips for the stations you pick. One printer can do all three.</p>
        <p class="o-err" role="alert"></p>
        <button class="q-btn is-wide" type="submit">add printer</button>
      </form>
      <details class="o-phow">
        <summary>how to connect the printer</summary>
        <ol>
          <li>Plug the printer into the café's router (or put it on the Wi-Fi) and switch it on.</li>
          <li>Find its address: switch it on while holding the feed button. The test slip shows an IP address, like 192.168.1.50.</li>
          <li>On a laptop or phone on the same network, type that address into the browser to open the printer's settings.</li>
          <li>Under CloudPRNT: turn it on, paste the printer link from here as the server URL and set it to check every 10 seconds. Save.</li>
          <li>The dot here turns green within a few seconds. Tap "print a test slip".</li>
        </ol>
      </details>`, { label: 'Printers', onClose: () => { st.psheet = null; } });
    const root = st.psheet.el;
    root.addEventListener('click', onPrinterClick);
    $('#p-add', root).addEventListener('submit', addPrinter);
    paintPrinterSheet();
    loadPrinters();
  }

  function paintPrinterSheet() {
    const box = st.psheet && $('#p-list', st.psheet.el);
    if (!box) return;
    const ps = st.printers || [];
    const sig = JSON.stringify(ps);
    if (sig === st.psig) return;
    const first = !st.psig;
    st.psig = sig;
    box.innerHTML = ps.length ? ps.map(p => {
      const s = pState(p);
      return `
        <article class="o-pcard${first ? '' : ' is-quiet'}" data-pid="${esc(p.id)}">
          <header><i class="o-pdot ${s.cls}"></i><b>${esc(p.name)}</b><span>${esc(s.text)}</span></header>
          <div class="o-pst">${ALL_ST.map(x => `<button class="s-chip${p.stations.includes(x) ? ' is-on' : ''}" type="button" data-pst="${x}">${STATION[x]}</button>`).join('')}</div>
          ${p.failed.length ? `<div class="o-pfail"><span>Didn't print:</span>${p.failed.map(f => `<button class="s-chip" type="button" data-again="${esc(f.id)}" data-ast="${esc(f.station)}">#${f.n} ${STATION[f.station] || esc(f.station)} · print again</button>`).join('')}</div>` : ''}
          <label class="q-label" for="pl-${esc(p.id)}">printer link</label>
          <div class="o-plink"><input class="q-input" id="pl-${esc(p.id)}" readonly value="${esc(printUrl(p.key))}"><button class="s-btn" type="button" data-copy>copy</button></div>
          <div class="o-pacts">
            <button class="s-btn" type="button" data-ptest>print a test slip</button>
            <a class="s-btn is-quiet" href="printer.html?k=${esc(p.key)}&b=${esc(st.bid)}" target="_blank" rel="noopener">pretend printer</a>
            <span class="s-grow"></span>
            <button class="q-link" type="button" data-sure="key">new link</button>
            <button class="q-link" type="button" data-sure="remove">remove</button>
          </div>
        </article>`;
    }).join('') : `<p class="o-pnone">No printer yet. Add one below, then type its link into the printer's settings.</p>`;
  }

  const pfail = msg => st.toast(msg || 'Could not reach the printer system. Try again.');
  async function pcall(fn, args, ok) {
    try {
      st.printers = await call(fn, args);
      paintPrinterSheet(); paintPrinterBtn();
      if (ok) st.toast(ok);
      return true;
    } catch (e) {
      pfail(e.message === 'no-stations' ? 'A printer needs at least one station.' : e.message === 'too-many' ? 'That is the most printers one branch can have.' : null);
      return false;
    }
  }

  const sure = new WeakMap();
  async function onPrinterClick(e) {
    const t = e.target;
    const nst = t.closest('[data-nst]');
    if (nst) { nst.classList.toggle('is-on'); return; }
    const card = t.closest('[data-pid]');
    if (!card) return;
    const p = (st.printers || []).find(x => x.id === card.dataset.pid);
    if (!p) return;
    const pst = t.closest('[data-pst]');
    if (pst) {
      const next = ALL_ST.filter(x => (x === pst.dataset.pst) !== p.stations.includes(x));
      if (!next.length) { pfail('A printer needs at least one station.'); return; }
      pst.classList.toggle('is-on');
      pcall('fo_printer_save', { p_id: p.id, p_name: p.name, p_stations: next });
      return;
    }
    if (t.closest('[data-copy]')) {
      const b = t.closest('[data-copy]'), inp = $('input', card);
      inp.select();
      try { await navigator.clipboard.writeText(inp.value); } catch (err) { document.execCommand('copy'); }
      b.textContent = 'copied';
      setTimeout(() => { b.textContent = 'copy'; }, 1600);
      return;
    }
    if (t.closest('[data-ptest]')) {
      pcall('fo_printer_test', { p_id: p.id }, p.online ? 'Test slip sent. It prints in a few seconds.' : 'Test slip waiting. It prints as soon as the printer connects.');
      return;
    }
    const again = t.closest('[data-again]');
    if (again) {
      try {
        await call('fo_reprint', { p_id: again.dataset.again, p_station: again.dataset.ast });
        st.toast('Sent to the printer again.');
        loadPrinters();
      } catch (err) { pfail(); }
      return;
    }
    const b = t.closest('[data-sure]');
    if (b) {
      // two taps: the first one asks
      if (!sure.get(b)) {
        sure.set(b, true);
        const was = b.textContent;
        b.textContent = b.dataset.sure === 'key' ? 'the printer must get the new link · sure?' : 'remove this printer · sure?';
        setTimeout(() => { sure.delete(b); if (b.isConnected) b.textContent = was; }, 3500);
        return;
      }
      if (b.dataset.sure === 'key') pcall('fo_printer_new_key', { p_id: p.id }, 'New link made. Type it into the printer.');
      else pcall('fo_printer_remove', { p_id: p.id }, 'Printer removed.');
    }
  }

  async function addPrinter(e) {
    e.preventDefault();
    const root = st.psheet.el, err = $('#p-add .o-err', root);
    const stations = $$('#p-new-st .is-on', root).map(x => x.dataset.nst);
    if (!stations.length) { err.textContent = 'Pick at least one station.'; return; }
    err.textContent = '';
    const btn = $('#p-add [type=submit]', root);
    btn.disabled = true;
    const ok = await pcall('fo_printer_save', { p_id: '', p_name: $('#p-name', root).value, p_stations: stations }, 'Printer added. Now type its link into the printer.');
    btn.disabled = false;
    if (ok) { $('#p-name', root).value = ''; $$('#p-new-st .s-chip', root).forEach(x => x.classList.add('is-on')); }
  }

  // "print again" from a kitchen card: the cloud printer when there is one, else the tablet's print dialog
  async function reprint(o) {
    if (!o) return;
    if (!st.printers || !st.printers.length) { printTicket(o); return; }
    try {
      const r = await call('fo_reprint', { p_id: o.id, p_station: st.station });
      st.toast(r.slips ? `#${o.n}: ${r.slips === 1 ? 'slip' : r.slips + ' slips'} sent to the printer.` : 'Nothing for this station on that order.');
      loadPrinters();
    } catch (e) { pfail(); }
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

  /* ---------- print: every kitchen slip, drawn exactly as the printer gets it ----------
     Same drawing code as the printer's server (print/ticket.js), so what shows here is the paper. */
  const SLIP_STAGE = { waiting: ['is-later', 'prints later'], kitchen: ['is-kitchen', 'in the kitchen'], ready: ['is-ready', 'ready'], cancelled: ['is-off', 'cancelled'] };
  const slipCache = new Map();
  let slipLib = null, slipShown = '', slipRun = 0;
  function slipTools() {
    slipLib = slipLib || import('./print/ticket.js?v=17').then(T => Promise.all([
      import(`https://esm.sh/satori@${T.SATORI}`),
      import(`https://esm.sh/@resvg/resvg-wasm@${T.RESVG}`)
    ]).then(async ([sa, rv]) => {
      await rv.initWasm(fetch(`https://unpkg.com/@resvg/resvg-wasm@${T.RESVG}/index_bg.wasm`));
      return { T, lib: { satori: sa.default, Resvg: rv.Resvg } };
    })).catch(e => { slipLib = null; throw e; });
    return slipLib;
  }
  const slipStations = o => ['kitchen', 'cakes', 'bar'].filter(x => o.items.some(it => it.station === x));
  // orders that printed (or will print when their table is called / their pickup time comes)
  const slipOrders = () => st.list.filter(o => o.firedAt || (o.stage === 'waiting' && o.pay === 'paid'))
    .sort((a, b) => (b.firedAt || 9e15) - (a.firedAt || 9e15) || b.n - a.n);
  const slipFailed = o => (st.printers || []).flatMap(p => p.failed).filter(f => f.id === o.id);

  function printShell() {
    return `
      <div class="o-kds o-slips">
        <div class="o-kds-bar">
          <h2 class="o-sl-h">kitchen slips</h2>
          <span class="s-grow"></span>
          <span class="o-kds-count" id="sl-count"></span>
        </div>
        <div class="o-sl-main">
          <div class="o-sl-list" id="sl-list" role="list"></div>
          <section class="o-sl-view" id="sl-view" aria-live="polite"></section>
        </div>
      </div>`;
  }

  function bindPrint() {
    $('#sl-list').addEventListener('click', e => {
      const b = e.target.closest('[data-sl]'); if (!b) return;
      st.slip = b.dataset.sl; st.slipPick = b !== $('#sl-list [data-sl]'); paintPrint();
      if (matchMedia('(max-width: 860px)').matches) $('#sl-view').scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
    $('#sl-view').addEventListener('click', e => {
      const o = st.list.find(x => x.id === st.slip);
      if (e.target.closest('[data-k="print"]') && o) reprintAll(o);
    });
  }

  async function reprintAll(o) {
    if (!st.printers || !st.printers.length) { printTicket(o); return; }
    try {
      const r = await call('fo_reprint', { p_id: o.id, p_station: 'all' });
      st.toast(`#${o.n}: ${r.slips === 1 ? 'slip' : r.slips + ' slips'} sent to the printer.`);
      loadPrinters();
    } catch (e) { pfail(e.message === 'bad-action' ? 'That order is not in the kitchen any more.' : null); }
  }

  function paintPrint() {
    const host = $('#sl-list');
    if (!host) return;
    const L = slipOrders();
    // follows the newest slip, unless someone picked an older one to look at
    if (!st.slipPick || !L.some(o => o.id === st.slip)) st.slip = L.length ? L[0].id : null;
    const printed = L.filter(o => o.firedAt).length;
    $('#sl-count').textContent = printed ? printed + (printed === 1 ? ' order' : ' orders') + ' printed today' : '';
    host.innerHTML = L.length ? L.map(o => {
      const tag = o.stage === 'done' ? ['', takeaway(o) ? 'picked up' : 'served'] : SLIP_STAGE[o.stage] || ['', o.stage];
      const n = slipStations(o).length, bad = slipFailed(o).length;
      return `
        <button class="o-sl-row${o.id === st.slip ? ' is-on' : ''}" type="button" data-sl="${esc(o.id)}" role="listitem">
          <b>#${o.n}</b>
          <span><strong class="q-keep">${esc(whoFor(o))}</strong><small>${o.firedAt ? 'sent ' + esc(FQ.clock(o.firedAt)) : o.source === 'pickup' ? 'prints near ' + esc(FQ.clock(o.pickupAt)) : 'prints when the table is called'} · ${n === 1 ? '1 slip' : n + ' slips'}</small></span>
          <i class="o-sl-tag ${bad ? 'is-bad' : tag[0]}">${bad ? "didn't print" : tag[1]}</i>
        </button>`;
    }).join('') : `<div class="s-empty o-kempty"><img src="${ROOT}img/cloud-sticker.png" alt="">No slips yet today. Each order prints here the moment it goes to the kitchen.</div>`;
    paintSlip(L.find(o => o.id === st.slip));
  }

  async function paintSlip(o) {
    const view = $('#sl-view');
    if (!o) { view.innerHTML = ''; slipShown = ''; return; }
    const sts = slipStations(o), bad = slipFailed(o);
    const sig = JSON.stringify([o.id, o.n, o.items, o.note, o.name, o.table, o.dine, o.source, o.ticketCode, o.pickupAt, o.firedAt, o.test]);
    const head = `
      <div class="o-sl-top">
        <div><h3>#${o.n} <small>${where(o)}</small></h3>
          <p>${o.firedAt ? 'Printed at ' + esc(FQ.clock(o.firedAt)) : o.source === 'pickup' ? 'Prints by itself near ' + esc(FQ.clock(o.pickupAt)) + ', before pickup' : "Prints by itself when this guest's table is called"}. ${sts.length > 1 ? sts.length + ' slips, one for each station, cut apart.' : 'One slip.'}${bad.length ? ` <b class="o-sl-bad">${bad.map(f => STATION[f.station] || f.station).join(', ')} didn't print.</b>` : ''}</p></div>
        ${['kitchen', 'ready', 'done'].includes(o.stage) ? `<button class="s-btn" type="button" data-k="print">${st.printers && st.printers.length ? 'print again' : 'print'}</button>` : ''}
      </div>`;
    if (sig === slipShown) { const t = $('.o-sl-top', view); if (t) t.outerHTML = head; return; }
    slipShown = sig;
    const me = ++slipRun;
    const old = $('#sl-out', view);
    if (old && old.children.length) {
      await old.animate([{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'translateY(18px)' }],
        { duration: 180, easing: 'ease-in', fill: 'forwards' }).finished.catch(() => {});
      if (me !== slipRun) return;
    }
    view.innerHTML = head + '<div class="o-sl-out" id="sl-out"></div><p class="o-sl-wait" id="sl-wait"></p>';
    let slips = slipCache.get(sig);
    if (!slips) {
      const wait = setTimeout(() => { const w = $('#sl-wait'); if (w && me === slipRun) w.textContent = 'drawing the slips…'; }, 250);
      try {
        const { T, lib } = await slipTools();
        slips = [];
        for (const x of sts) {
          const r = await T.render({ order: o, station: x, branchName: (FQ.config.branches.find(b => b.id === st.bid) || {}).name }, lib);
          slips.push({ url: URL.createObjectURL(new Blob([r.png], { type: 'image/png' })), caption: STATION[x] + (sts.length > 1 ? ` · ${sts.indexOf(x) + 1} of ${sts.length}` : '') });
        }
        slipCache.set(sig, slips);
      } catch (e) {
        console.error(e);
        if (me === slipRun) { slipShown = ''; const w = $('#sl-wait'); if (w) w.textContent = "Couldn't draw the slips. Check the internet, then tap the order again."; }
        return;
      } finally { clearTimeout(wait); }
    }
    if (me !== slipRun) return;
    $('#sl-wait').textContent = '';
    const out = $('#sl-out');
    const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
    for (let i = 0; i < slips.length; i++) {
      if (me !== slipRun) return;
      const fig = document.createElement('figure');
      fig.className = 'o-sl-slip';
      fig.innerHTML = `<div class="o-sl-clip"><div class="o-sl-paper"><img alt=""></div></div><figcaption></figcaption>`;
      fig.querySelector('figcaption').textContent = slips[i].caption;
      const img = fig.querySelector('img');
      img.alt = 'Slip for ' + slips[i].caption;
      out.appendChild(fig);
      await new Promise(res => { img.onload = res; img.onerror = res; img.src = slips[i].url; });
      // feeds out of the printer, a little quicker than the real thing so nobody waits
      await fig.querySelector('.o-sl-paper').animate([{ transform: 'translateY(-100%)' }, { transform: 'none' }],
        { duration: reduce ? 1 : 520, easing: 'cubic-bezier(.3, .7, .3, 1)' }).finished.catch(() => {});
      fig.classList.add('is-cut');
    }
  }

  FO.staff = { mount, show };
})();
