/* Fluffed shop v2 on the landing page: the order panel in the "order ahead" card (your cakes, when and
   where, checkout). Every cake button on the page opens the cake sheet (v2-cake.js) through fluffed.js,
   and the "cart" chip in the top bar opens the cart. */
(function () {
  'use strict';
  const V = window.FV, $ = V.$, $$ = V.$$, esc = V.esc;

  $$('[data-shop-panel]').forEach(build);
  document.dispatchEvent(new Event('v:cart'));   // the top bar's cart chip picks up the count

  function build(host) {
    host.innerHTML = `<div class="v-panel">
      <section class="v-panel-col" data-col="cakes">
        <div class="v-part-h"><i data-n="1">1</i><b>your cakes</b></div>
        <div data-lines></div>
      </section>
      <section class="v-panel-col" data-col="plan">
        <div class="v-part-h"><i data-n="2">2</i><b>when and where</b></div>
        <div data-ed></div>
      </section>
      <div class="v-panel-bar"><div class="v-bar-sum"><b data-total></b><span data-sub></span></div><a class="v-btn" href="checkout.html" data-go aria-disabled="true">checkout</a></div>
    </div>`;
    const lines = $('[data-lines]', host), go = $('[data-go]', host);
    V.planEditor($('[data-ed]', host), { seg: true });
    V.bindLines(lines, { onQty: paintBar });

    function paintLines() {
      if (!V.cart.length) {
        lines.innerHTML = `<div class="v-panel-empty"><img src="${V.ROOT}img/cloud-sticker.png" alt=""><div>
          <b class="v-h">no cakes yet</b><p class="v-fine">Tap any cake on this page, choose a size, and it waits here.</p>
          <a class="v-btn is-cream" href="#gridmenu">see the cakes</a></div></div>`;
      } else {
        lines.innerHTML = V.linesHtml() + '<a class="v-link v-panel-more" href="#gridmenu">add another cake</a>';
        V.frameAll(lines);
      }
      paintBar();
    }
    const problem = () => (!V.cart.length ? 'Pick a cake first.' : V.planIssue(V.notice()));
    function paintBar() {
      const n = V.cartCount(), issue = problem(), when = V.planLine(true).when;
      $('[data-total]', host).textContent = V.rm(V.cartTotal());
      $('[data-sub]', host).textContent = !n ? 'No cakes yet' : issue || `${n} ${n === 1 ? 'cake' : 'cakes'} · ${when}`;
      go.setAttribute('aria-disabled', String(!!issue));
      tick('1', n > 0);
      tick('2', !V.planIssue(V.notice()));
    }
    function tick(k, ok) {
      const i = $(`[data-n="${k}"]`, host);
      if (i.classList.contains('is-ok') !== ok) { i.classList.toggle('is-ok', ok); i.textContent = ok ? '✓' : k; V.pop(i); }
    }
    go.addEventListener('click', e => {
      const issue = problem();
      if (!issue) return;
      e.preventDefault();
      V.toast(issue);
      const col = $(V.cart.length ? '[data-col="plan"]' : '[data-col="cakes"]', host);
      col.classList.remove('is-ask'); void col.offsetWidth; col.classList.add('is-ask');
    });
    document.addEventListener('v:cart', () => { if (!lines._quiet) paintLines(); });
    document.addEventListener('v:plan', paintBar);
    paintLines();
  }
})();
