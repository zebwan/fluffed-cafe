/* Fluffed shop v2: one-page checkout. Your details, who collects, when and where (and the
   address for delivery), a note, how you pay. Paying is pretend until HitPay is set up; the
   order then goes to the v2 Google Sheet (sheet/orders-v2.gs) and the page turns into the
   "order received" card. */
(function () {
  'use strict';
  const V = window.FV, D = V.D, $ = V.$, $$ = V.$$, esc = V.esc;
  const app = $('#app');
  V.header();
  const FKEY = 'fl2-form', LKEY = 'fl2-last';
  const form = Object.assign({ name: '', phone: '', email: '', self: true, cname: '', cphone: '', addr: '', postcode: '', area: '', note: '', pay: 'fpx' },
    JSON.parse(localStorage.getItem(FKEY) || '{}'));
  const saveForm = () => localStorage.setItem(FKEY, JSON.stringify(form));
  let placing = false;   // the cart empties once an order is saved; don't repaint over the thank-you

  const PAYS = [
    { id: 'fpx', name: 'Online banking', sub: 'FPX, all Malaysian banks', icon: '<svg viewBox="0 0 32 32" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linejoin="round"><path d="M4 12L16 5l12 7z"/><path d="M7 13v10M12.5 13v10M19.5 13v10M25 13v10M4 26h24"/></svg>' },
    { id: 'duitnow', name: 'DuitNow QR', sub: 'Scan with any banking app', icon: '<svg viewBox="0 0 32 32" fill="none" stroke="currentColor" stroke-width="2.2"><rect x="5" y="5" width="9" height="9" rx="1.5"/><rect x="18" y="5" width="9" height="9" rx="1.5"/><rect x="5" y="18" width="9" height="9" rx="1.5"/><path d="M18 18h4v4h-4zM24 24h3v3h-3zM24 18h3M18 25h3"/></svg>' },
    { id: 'card', name: 'Card', sub: 'Visa, Mastercard', icon: '<svg viewBox="0 0 32 32" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><rect x="3.5" y="7" width="25" height="18" rx="3"/><path d="M3.5 12.5h25M8 20h6"/></svg>' },
    { id: 'ewallet', name: 'E-wallet', sub: "Touch 'n Go, GrabPay, ShopeePay", icon: '<svg viewBox="0 0 32 32" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linejoin="round"><path d="M6 10.5h19a2 2 0 0 1 2 2V24a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V9a3 3 0 0 1 3-3h14v4.5"/><circle cx="21.5" cy="18.5" r="1.6" fill="currentColor"/></svg>' }
  ];

  // ---------- the "order received" card (also shown again after a refresh) ----------
  const qs = new URLSearchParams(location.search);
  const last = JSON.parse(localStorage.getItem(LKEY) || 'null');
  if (qs.get('order') && last && String(last.no) === qs.get('order')) { done(last); return; }
  if (!V.cart.length) { empty(); return; }
  page();

  function empty() {
    app.innerHTML = `<div class="v-empty" style="padding-top:80px"><img src="${V.ROOT}img/cloud-sticker.png" alt=""><h1 class="v-h">your cart is empty</h1><p class="v-fine">Pick a cake first, then come back here to pay.</p><a class="v-btn" href="./#gridmenu">see the cakes</a></div>`;
  }

  function page() {
    app.innerHTML = `
    <section class="v-hero"><h1 class="v-h">checkout</h1><p>Check your order, tell us who's collecting, and pay. That's it.</p></section>
    <div class="v-co">
      <form class="v-co-main" novalidate>
        <input type="text" name="website" tabindex="-1" autocomplete="off" class="v-sr" aria-hidden="true">
        <section class="v-box" data-part="you">
          <div class="v-part-h"><i>1</i><b>your details</b></div>
          <div class="v-row2">
            <div><label class="v-label" for="f-name">name</label><input class="v-input" id="f-name" autocomplete="name" maxlength="60" placeholder="Your name"></div>
            <div><label class="v-label" for="f-phone">phone</label><div class="v-phone"><span>+60</span><input class="v-input" id="f-phone" type="tel" inputmode="tel" autocomplete="tel-national" maxlength="14" placeholder="12 345 6789"></div></div>
          </div>
          <label class="v-label" for="f-email">email <small class="v-fine">(optional, for your receipt)</small></label>
          <input class="v-input" id="f-email" type="email" autocomplete="email" maxlength="80" placeholder="you@example.com">
          <p class="v-err" data-err="you"></p>
        </section>

        <section class="v-box" data-part="who">
          <div class="v-part-h"><i>2</i><b data-who-h>who's collecting?</b></div>
          <div class="v-chips"><button type="button" class="v-chip" data-self="1">I am</button><button type="button" class="v-chip" data-self="0">Someone else</button></div>
          <div class="v-fold is-shut" data-who-fold><div class="v-row2" style="padding-top:4px">
            <div><label class="v-label" for="f-cname">their name</label><input class="v-input" id="f-cname" maxlength="60" autocomplete="off"></div>
            <div><label class="v-label" for="f-cphone">their phone</label><div class="v-phone"><span>+60</span><input class="v-input" id="f-cphone" type="tel" inputmode="tel" maxlength="14" autocomplete="off"></div></div>
          </div></div>
          <p class="v-err" data-err="who"></p>
        </section>

        <section class="v-box" data-part="plan">
          <div class="v-part-h"><i>3</i><b>when and where</b></div>
          <div data-plan-sum></div>
          <div class="v-fold is-shut" data-plan-fold></div>
          <div class="v-fold is-shut" data-addr-fold><div>
            <label class="v-label" for="f-addr">delivery address</label>
            <input class="v-input" id="f-addr" autocomplete="street-address" maxlength="160" placeholder="House or unit number, street, building">
            <div class="v-row2" style="margin-top:12px">
              <div><input class="v-input" id="f-postcode" inputmode="numeric" autocomplete="postal-code" maxlength="5" placeholder="Postcode"></div>
              <div><input class="v-input" id="f-area" autocomplete="address-level2" maxlength="60" placeholder="Area or city"></div>
            </div>
            <p class="v-note" style="margin-top:12px">We'll WhatsApp you the delivery fee to confirm before we bake.</p>
          </div></div>
          <p class="v-err" data-err="plan"></p>
        </section>

        <section class="v-box" data-part="note">
          <div class="v-part-h"><i>4</i><b>comments</b><span>Optional</span></div>
          <textarea class="v-input" id="f-note" maxlength="400" placeholder="Allergies, a surprise, or anything we should know"></textarea>
        </section>

        <section class="v-box" data-part="pay">
          <div class="v-part-h"><i>5</i><b>how you'll pay</b><span class="v-test">test mode</span></div>
          <div class="v-pays">${PAYS.map(p => `<button type="button" class="v-pay" data-pay="${p.id}" aria-pressed="false">${p.icon}<div><b>${esc(p.name)}</b><span>${esc(p.sub)}</span></div></button>`).join('')}</div>
          <p class="v-fine" style="margin-top:12px">This is a preview. Paying only pretends, so no money moves and no card or bank details are asked for.</p>
        </section>

        <button type="submit" class="v-btn is-wide v-place" data-place></button>
      </form>

      <aside class="v-co-side">
        <div class="v-sum">
          <button type="button" class="v-sum-h" data-sum-toggle aria-expanded="false"><span>${V.icon.down}<span data-sum-word>show your order</span></span><b data-total-top></b></button>
          <div class="v-sum-fold" data-sum-fold><div class="v-sum-body">
            <div class="v-sum-items" data-items></div>
            <div class="v-sum-rows" data-rows></div>
          </div></div>
        </div>
        <button type="button" class="v-btn is-wide v-place" data-place-side></button>
      </aside>
    </div>`;

    const f = $('form', app);
    // fill from what they typed last time
    const bind = (id, key, clean) => { const el = $('#' + id, app); el.value = form[key] || ''; el.addEventListener('input', () => { form[key] = clean ? clean(el.value) : el.value; el.classList.remove('is-bad'); saveForm(); }); };
    bind('f-name', 'name'); bind('f-phone', 'phone'); bind('f-email', 'email'); bind('f-cname', 'cname'); bind('f-cphone', 'cphone');
    bind('f-addr', 'addr'); bind('f-postcode', 'postcode', v => v.replace(/\D/g, '')); bind('f-area', 'area'); bind('f-note', 'note');

    // the order summary folds on phones
    const sumFold = $('[data-sum-fold]', app), sumBtn = $('[data-sum-toggle]', app);
    const narrow = matchMedia('(max-width: 980px)');
    const fitSum = () => { if (narrow.matches) { V.fold(sumFold, sumBtn.getAttribute('aria-expanded') === 'true', true); } else { sumFold._open = undefined; sumFold.classList.remove('is-shut'); sumFold.style.height = ''; } };
    narrow.addEventListener ? narrow.addEventListener('change', fitSum) : narrow.addListener(fitSum);
    sumFold.classList.add('v-fold'); fitSum();
    sumBtn.addEventListener('click', () => {
      const o = sumBtn.getAttribute('aria-expanded') !== 'true';
      sumBtn.setAttribute('aria-expanded', String(o)); sumBtn.classList.toggle('is-open', o);
      $('[data-sum-word]', app).textContent = o ? 'hide your order' : 'show your order';
      V.fold(sumFold, o);
    });

    // step 2: someone else collecting
    f.addEventListener('click', e => {
      const b = e.target.closest('[data-self]');
      if (b) { form.self = b.dataset.self === '1'; saveForm(); paintWho(); if (!form.self) setTimeout(() => $('#f-cname', app).focus({ preventScroll: true }), 300); return; }
      const p = e.target.closest('[data-pay]');
      if (p) { form.pay = p.dataset.pay; saveForm(); paintPay(); return; }
      if (e.target.closest('[data-plan-open]')) openPlan(true);
      const mv = e.target.closest('[data-move]');
      if (mv) { V.setPlan({ date: mv.dataset.move, slot: -1 }); openPlan(true); }
    });
    function paintWho() {
      $$('[data-self]', f).forEach(b => b.setAttribute('aria-pressed', String((b.dataset.self === '1') === form.self)));
      $('[data-who-h]', f).textContent = V.plan.method === 'delivery' ? "who's receiving it?" : "who's collecting?";
      V.fold($('[data-who-fold]', f), !form.self, !paintWho.done);
      paintWho.done = true;
    }
    function paintPay() { $$('[data-pay]', f).forEach(b => b.setAttribute('aria-pressed', String(b.dataset.pay === form.pay))); }

    // step 3: the plan, same as on a cake
    let ed = null;
    function openPlan(o) {
      if (o && !ed) ed = V.planEditor($('[data-plan-fold]', f), { seg: true, done: true, onDone: () => openPlan(false) });
      V.fold($('[data-plan-fold]', f), o);
      setTimeout(paintPlan, 0);
    }
    function paintPlan() {
      const issue = V.planIssue(V.notice()), l = V.planLine(), box = $('[data-plan-sum]', f);
      const open = $('[data-plan-fold]', f)._open;
      if (!issue && !open) box.innerHTML = `<div class="v-cart-when" style="margin:0"><b>${esc(l.where)}</b>${esc(l.when)}<br><button type="button" class="v-link" data-plan-open>change</button></div>`;
      else if (issue) {
        const early = V.earliest(V.notice());
        box.innerHTML = `<p class="v-note" style="margin-bottom:12px">${esc(issue)}${issue.startsWith('Whole cakes') && early ? ` <button type="button" class="v-link" data-move="${early}">Move to ${esc(V.dayShort(early))}</button>` : ''}</p>`;
      } else box.innerHTML = '';
      V.fold($('[data-addr-fold]', f), V.plan.method === 'delivery', !paintPlan.done);
      paintPlan.done = true;
      paintWho();
    }

    // summary
    function paintSum() {
      if (!V.cart.length) { location.reload(); return; }
      $('[data-items]', app).innerHTML = V.cart.map(l => {
        const c = V.cake(l.slug);
        return `<div class="v-sum-item">${V.linePic(l).replace('</div>', `<i>${l.qty}</i></div>`)}<div><b>${esc(c.name)}</b><span>${V.lineBits(l).map(esc).join(' · ')}</span></div><em>${V.rm(V.linePrice(l))}</em></div>`;
      }).join('');
      V.frameAll($('[data-items]', app));
      const sub = V.cartTotal(), del = V.plan.method === 'delivery';
      const fee = del ? D.delivery.fee : 0, total = sub + (fee || 0);
      $('[data-rows]', app).innerHTML = `<div><span>Subtotal</span><span>${V.rm(sub)}</span></div>
        <div><span>${del ? 'Delivery' : 'Pickup'}</span><span>${del ? (fee == null ? 'We WhatsApp you the fee' : V.rm(fee)) : 'Free'}</span></div>
        <div class="is-total"><span>total</span><b>${V.rm(total)}</b></div>`;
      $('[data-total-top]', app).textContent = V.rm(total);
      const label = `pay <span style="text-transform:none">${V.rm(total)}</span>`;
      $('[data-place]', app).innerHTML = label; $('[data-place-side]', app).innerHTML = label;
    }

    paintWho(); paintPay(); paintPlan(); paintSum();
    if (V.planIssue(V.notice())) openPlan(true);
    document.addEventListener('v:plan', () => { if (placing) return; paintPlan(); paintSum(); if ($('[data-plan-fold]', f)._open && !V.planIssue(V.notice())) setTimeout(() => { if (!V.planIssue(V.notice())) openPlan(false); }, 450); });
    document.addEventListener('v:cart', () => { if (placing) return; paintSum(); paintPlan(); });

    f.addEventListener('submit', e => { e.preventDefault(); place(); });
    $('[data-place-side]', app).addEventListener('click', place);

    function phoneOk(v) { const d = String(v || '').replace(/\D/g, '').replace(/^60/, '').replace(/^0/, ''); return d.length >= 9 && d.length <= 10 ? '0' + d : ''; }
    function bad(id, part, msg) {
      const el = id && $('#' + id, app);
      if (el) { el.classList.remove('is-bad'); void el.offsetWidth; el.classList.add('is-bad'); }
      $(`[data-err="${part}"]`, app).textContent = msg;
      const box = $(`[data-part="${part}"]`, app);
      box.scrollIntoView({ behavior: V.reduced() ? 'auto' : 'smooth', block: 'center' });
      if (el) setTimeout(() => el.focus({ preventScroll: true }), 350);
      return false;
    }
    function check() {
      $$('.v-err', app).forEach(x => (x.textContent = ''));
      if (form.name.trim().length < 2) return bad('f-name', 'you', 'Please tell us your name.');
      if (!phoneOk(form.phone)) return bad('f-phone', 'you', 'Please check your phone number. We WhatsApp you on it.');
      if (form.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email)) return bad('f-email', 'you', 'That email doesn\'t look right. You can also leave it empty.');
      if (!form.self && form.cname.trim().length < 2) return bad('f-cname', 'who', 'Who is collecting it?');
      if (!form.self && !phoneOk(form.cphone)) return bad('f-cphone', 'who', 'Please check their phone number.');
      const issue = V.planIssue(V.notice());
      if (issue) { openPlan(true); return bad(null, 'plan', issue); }
      if (V.plan.method === 'delivery') {
        if (form.addr.trim().length < 6) return bad('f-addr', 'plan', 'Where should we send it?');
        if (!/^\d{5}$/.test(form.postcode)) return bad('f-postcode', 'plan', 'A postcode has five numbers.');
        if (form.area.trim().length < 2) return bad('f-area', 'plan', 'Which area or city?');
      }
      return true;
    }
    function place() {
      if ($('input[name="website"]', f).value) return;   // only bots fill the hidden field
      if (!check()) return;
      pay(build());
    }
  }

  // ---------- the order as it goes to the Sheet ----------
  function build() {
    const p = V.plan, b = V.branch(p.branch), slot = V.slots(p.method)[p.slot];
    const items = V.cart.map(l => {
      const c = V.cake(l.slug);
      return { slug: c.slug, cake: c.name, size: l.size, sizeName: V.size(l.size).name, qty: l.qty, unit: c.price[l.size], total: V.linePrice(l),
        extras: l.extras || 'none', extrasName: V.extraName(l.extras), msg: l.msg || '', note: l.note || '' };
    });
    const sub = V.cartTotal(), del = p.method === 'delivery', fee = del ? D.delivery.fee : 0;
    const phone = n => { const d = String(n || '').replace(/\D/g, '').replace(/^60/, '').replace(/^0/, ''); return '0' + d; };
    return {
      v: 2, method: p.method, branch: b.name, branchId: b.id, date: p.date, dateLabel: V.dayLong(p.date), slot: V.slotLabel(slot), slotFrom: slot[0], slotTo: slot[1],
      name: form.name.trim(), phone: phone(form.phone), email: form.email.trim(),
      collector: form.self ? '' : form.cname.trim(), collectorPhone: form.self ? '' : phone(form.cphone),
      address: del ? [form.addr.trim(), form.postcode, form.area.trim()].join(', ') : '',
      note: form.note.trim(), pay: form.pay, payMode: 'test',
      items, subtotal: sub, deliveryFee: del ? (fee == null ? '' : fee) : 0, total: sub + (fee || 0)
    };
  }

  // ---------- pretend payment, then save ----------
  function pay(order) {
    const pm = PAYS.find(x => x.id === order.pay);
    const s = V.sheet('v-pay-sheet', `<div class="v-paying" data-pay-body><div class="v-spin"></div><h2 class="v-h">paying with ${esc(pm.name.toLowerCase())}</h2><p class="v-fine">Test mode: nothing is charged.</p></div>`);
    const body = $('[data-pay-body]', s);
    s.addEventListener('click', e => { if (e.target === s) e.stopImmediatePropagation(); }, true);   // no closing mid-payment
    V.openSheet(s);
    setTimeout(() => {
      body.innerHTML = `<svg class="v-tick" viewBox="0 0 76 76"><circle cx="38" cy="38" r="36"/><path d="M23 39l10 10 20-22"/></svg><h2 class="v-h">payment received</h2><p class="v-fine">Saving your order…</p>`;
      save(order).then(no => {
        order.no = no; order.at = Date.now();
        localStorage.setItem(LKEY, JSON.stringify(order));
        if (!D.endpoint) {   // test mode: keep the last few so tickets.html can show their cake tickets
          const t = JSON.parse(localStorage.getItem('fl2-test-orders') || '[]'); t.push(order);
          localStorage.setItem('fl2-test-orders', JSON.stringify(t.slice(-30)));
        }
        placing = true;
        V.clearCart();
        setTimeout(() => { V.closeSheet(s); history.replaceState(null, '', 'checkout.html?order=' + no); done(order, true); }, 700);
      }).catch(err => {
        body.innerHTML = `<h2 class="v-h">we couldn't save it</h2><p class="v-fine">${esc(err.message || 'Please check your connection.')} Nothing was charged.</p><button type="button" class="v-btn" data-retry>try again</button><button type="button" class="v-link" data-close>back to checkout</button>`;
        $('[data-retry]', body).addEventListener('click', () => { V.closeSheet(s); setTimeout(() => pay(order), 300); });
      });
    }, V.reduced() ? 200 : 1600);
  }
  function save(order) {
    if (!D.endpoint) return new Promise(r => setTimeout(() => r(V.testOrderNo()), 400));   // test mode: stays in this browser
    const body = new URLSearchParams({ order: JSON.stringify(order) });
    return fetch(D.endpoint, { method: 'POST', body }).then(r => r.json()).then(j => {
      if (!j || !j.ok) throw new Error(j && j.error === 'busy' ? 'We are busy, please try again.' : 'Something went wrong on our side.');
      return j.order;
    });
  }

  // ---------- order received ----------
  function done(o, fresh) {
    const n = o.items.reduce((a, i) => a + i.qty, 0), first = o.name.split(' ')[0];
    const who = o.collector ? `${o.collector} can collect it` : 'Bring your order number';
    const show = p => String(p || '').replace(/^(01\d)(\d{3,4})(\d{4})$/, '$1-$2 $3');
    const wa = 'https://wa.me/' + D.brand.whatsapp + '?text=' + encodeURIComponent(`Hi Fluffed! About my cake order #${o.no} (${o.dateLabel}, ${o.slot}).`);
    app.innerHTML = `<div class="v-done">
      <section class="v-hero" style="padding-bottom:0"><h1 class="v-h">thank you, ${esc(first.toLowerCase())}!</h1></section>
      <div class="v-done-card"><small>Your order number</small><b class="v-no">#${o.no}</b>
        <p>${n} ${n === 1 ? 'cake' : 'cakes'} for ${o.method === 'delivery' ? 'delivery from' : 'pickup at'} our ${esc(o.branch)} branch, ${esc(o.dateLabel)}, ${esc(o.slot)}.${o.payMode === 'test' ? ' Paid in test mode.' : ''}</p>
        <img src="${V.ROOT}img/cloud-sticker.png" alt=""></div>
      <div class="v-next">
        <div class="v-box"><b>we bake it</b><p>Your order is with the ${esc(o.branch)} kitchen. Its cake ticket prints there.</p></div>
        <div class="v-box"><b>we whatsapp you</b><p>${o.method === 'delivery' ? 'We send you the delivery fee to confirm, then a message when it is on the way.' : 'A message to ' + esc(show(o.phone)) + ' when your cake is ready.'}</p></div>
        <div class="v-box"><b>${o.method === 'delivery' ? 'it arrives' : 'you collect'}</b><p>${o.method === 'delivery' ? esc(o.address) : esc(who) + '. ' + esc((V.branch(o.branchId) || {}).address || '')}</p></div>
      </div>
      <div class="v-box"><div class="v-sum-items" style="margin:0">${o.items.map(i => `<div class="v-sum-item">${V.linePic({ slug: i.slug, size: i.size }).replace('</div>', `<i>${i.qty}</i></div>`)}<div><b>${esc(i.cake)}</b><span>${esc([i.sizeName, i.extras !== 'none' ? i.extrasName : '', i.msg ? 'On the cake: "' + i.msg + '"' : '', i.note ? 'Comment: ' + i.note : ''].filter(Boolean).join(' · '))}</span></div><em>${V.rm(i.total)}</em></div>`).join('')}</div></div>
      <div class="v-done-acts"><a class="v-btn" href="${wa}" target="_blank" rel="noopener">message us on whatsapp</a><a class="v-btn is-ghost" href="./">back to the shop</a></div>
      ${D.endpoint ? '' : '<p class="v-fine">Preview: this order stays in this browser. It goes to the Google Sheet once the v2 Sheet is connected.</p>'}
    </div>`;
    V.frameAll(app);
    if (fresh) scrollTo({ top: 0, behavior: V.reduced() ? 'auto' : 'smooth' });
  }
})();
