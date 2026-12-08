/* Fluffed takeaway page: pick a branch, order, pay online, collect at the counter.
   The menu, cart, payment and status card are in o-shop.js. */
(function () {
  const C = FQ.config, S = FQ.store, esc = FQ.esc, $ = FQ.$;
  const app = $('#app');
  const H = FQ.hours;
  const MINE = 'fo-pickup'; // this phone's orders: [{id, token, branch, at, closed}]
  let mine = [];
  try { mine = JSON.parse(localStorage.getItem(MINE)) || []; } catch (e) { mine = []; }
  mine = mine.filter(r => r && r.id && Date.now() - r.at < 12 * 3600e3);
  const saveMine = () => localStorage.setItem(MINE, JSON.stringify(mine));
  saveMine();

  let current = '', shop = null, follows = [], browsing = false;
  const branchId = () => { const b = FQ.param('b'); return b && S.branchCfg(b) ? b : null; };
  const active = () => mine.filter(r => !r.closed);
  const backUrl = bid => C.publicBase + 'order.html?b=' + encodeURIComponent(bid) + '&paid=1';

  function mount(name, html) {
    if (current === name) return false;
    current = name; shop = null; follows = [];
    app.innerHTML = html; window.scrollTo(0, 0); FQ.logo();
    return true;
  }

  const info = cfg => `
    <section class="q-info">
      <p><b>Opening hours</b>${esc(H.week(cfg))}</p>
      <p><b>Pick up at</b>${esc(cfg.address)}</p>
      ${cfg.phone ? `<p><b>Phone</b><a href="tel:+6${esc(cfg.phone.replace(/\D/g, ''))}">${esc(cfg.phone)}</a></p>` : ''}
    </section>`;

  function soon(bid) {
    mount('soon', `
      <section class="q-card q-end">
        <img src="../img/cloud-sticker.png" alt="">
        <h1 class="q-h">takeaway is coming soon</h1>
        <p>You'll soon be able to order cakes and food here and pick them up at the counter. For now, join the queue or just walk in.</p>
        <a class="q-btn" href="./${bid ? '?b=' + encodeURIComponent(bid) : ''}">join the queue</a>
      </section>`);
  }

  function closedCopy(w) {
    if (w.paused) return ['orders are paused', 'We\'re not taking online orders right now. Please order at the counter, or check back in a little while.'];
    if (w.opens == null) return ['we\'re closed today', 'See you soon.'];
    if (w.now < w.opens) return ['we open at ' + H.fmt(w.opens), 'Online orders open when we do.'];
    return ['online orders are closed for today', `We take the last online order at ${H.fmt(w.lastOrder)}. You can still order at the counter until ${H.fmt(w.closes)}.`];
  }

  /* ---------- branches ---------- */
  async function picker() {
    const metas = await Promise.all(C.branches.map(b => FO.menu(b.id).catch(() => null)));
    if (!metas.some(FO.enabled)) return soon(null);
    mount('picker', `
      <section class="q-dark q-intro">
        <h1 class="q-h">cake to go.</h1>
        <p>Order ahead, pay online, and pick it up at the counter.</p>
      </section>
      <div id="branches" style="display:flex;flex-direction:column;gap:12px"></div>`);
    $('#branches').innerHTML = C.branches.map((b, i) => {
      const w = (metas[i] && metas[i].window) || {};
      const pill = w.open ? `<span class="q-pill">ordering until ${esc(H.fmt(w.lastOrder))}</span>`
        : w.paused ? '<span class="q-pill is-paused">orders paused</span>'
        : `<span class="q-pill is-closed">${w.opens != null && w.now < w.opens ? 'orders open at ' + esc(H.fmt(w.opens)) : 'closed for today'}</span>`;
      return `
        <a class="q-card q-branch" href="?b=${encodeURIComponent(b.id)}">
          <div><h2 class="q-h">${esc(b.name.toLowerCase())}</h2></div>
          <span class="q-arrow" aria-hidden="true">→</span>
          <p class="q-fine">${esc(b.address)}</p>
          <div class="q-branch-meta">${pill}${w.open ? `<span>ready in about ${w.lead || 20} min</span>` : ''}</div>
        </a>`;
    }).join('');
  }

  /* ---------- menu ---------- */
  async function menuView(bid) {
    const meta = await FO.menu(bid).catch(e => { if (e.message === 'server') return null; throw e; });
    if (!meta) return soon(bid);
    if (!FO.enabled(meta)) return soon(bid);
    const cfg = S.branchCfg(bid), w = meta.window || {};
    const mineNow = active().length;
    mount('menu:' + bid, `
      ${C.branches.length > 1 ? '<a class="q-link" href="order.html" style="align-self:flex-start">← all branches</a>' : ''}
      ${mineNow ? '<button class="o-mine" type="button" id="mine">you have an order on the way<span>see it →</span></button>' : ''}
      <section class="q-dark">
        <p class="q-quiet">Fluffed ${esc(cfg.name)}</p>
        <h1 class="q-h" style="margin-top:6px">takeaway</h1>
        <p class="q-today" id="today"></p>
      </section>
      <section class="q-card" id="closed" hidden>
        <h2 class="q-h" style="font-size:30px" id="closed-h"></h2>
        <p style="margin:8px 0 0" id="closed-p"></p>
      </section>
      <div class="o-page-shop" id="shop"></div>
      ${info(cfg)}`);
    if ($('#mine')) $('#mine').onclick = () => { browsing = false; render(); };
    $('#today').textContent = w.opens != null
      ? `Open today ${H.fmt(w.opens)} to ${H.fmt(w.closes)} · online orders until ${H.fmt(w.lastOrder)}`
      : 'Closed today';
    $('#closed').hidden = !!w.open;
    $('#shop').hidden = !w.open;
    if (!w.open) {
      const c = closedCopy(w);
      $('#closed-h').textContent = c[0]; $('#closed-p').textContent = c[1];
      return;
    }
    if (shop) { shop.update(meta); return; }
    shop = FO.shop($('#shop'), {
      branch: bid, source: 'pickup', meta, back: backUrl(bid),
      onCreated: r => {
        mine.unshift({ id: r.id, token: r.token, branch: bid, at: Date.now() });
        saveMine();
      },
      onPaid: () => { browsing = false; FQ.sound.chime('soft'); render(); }
    });
  }

  /* ---------- my orders ---------- */
  async function statusView(refs) {
    const cfg = S.branchCfg(refs[0].branch);
    refs.forEach(r => S.want(r.branch));
    const fresh = mount('status:' + refs.map(r => r.id).join(), `
      <div class="o-mine-list">${refs.map(r => `<div data-ref="${esc(r.id)}"></div>`).join('')}</div>
      <div class="q-after">
        <button class="q-sound" id="sound" type="button" hidden>turn on sound so you hear when it's ready</button>
        <button class="q-btn is-ghost" type="button" id="more">order something else</button>
      </div>
      ${info(cfg)}`);
    if (fresh) {
      follows = refs.map(ref => FO.follow(app.querySelector(`[data-ref="${CSS.escape(ref.id)}"]`), () => (ref.closed ? null : ref), {
        back: backUrl(ref.branch),
        forget: () => { ref.closed = true; saveMine(); },
        onChange: v => {
          if (v.stage === 'ready') { FQ.sound.chime('call'); FQ.buzz([300, 120, 300]); }
          else FQ.sound.chime('soft');
        }
      }));
      $('#sound').onclick = () => { FQ.sound.unlock(); FQ.sound.chime('soft'); $('#sound').hidden = FQ.sound.on(); };
      $('#more').onclick = () => {
        // finished orders stop showing once the customer moves on
        refs.forEach((ref, i) => { const v = follows[i] && follows[i].view; if (v && isOver(v)) ref.closed = true; });
        saveMine();
        browsing = true;
        history.replaceState(null, '', '?b=' + encodeURIComponent(refs[0].branch));
        render();
      };
    }
    const views = (await Promise.all(follows.map(f => f.paint()))).filter(Boolean);
    if (views.length !== refs.length) { current = ''; return render(); }
    $('#sound').hidden = FQ.sound.on() || !views.some(v => v.pay === 'paid' && v.stage !== 'done');
    $('#more').textContent = views.every(isOver) ? 'order again' : 'order something else';
    const ready = views.find(v => v.stage === 'ready');
    document.title = (ready ? 'Ready! #' + ready.n : views[0].n ? 'Order #' + views[0].n : 'Your order') + ' · Fluffed';
  }
  const isOver = v => v.stage === 'done' || v.stage === 'cancelled' || v.pay === 'refunded';

  /* ---------- router ---------- */
  async function render() {
    if (!window.FO || !FO.ready()) return soon(branchId());
    const refs = active();
    if (refs.length && !browsing) return statusView(refs);
    const bid = branchId();
    return bid ? menuView(bid) : picker();
  }

  FQ.live(render, 20000);
})();
