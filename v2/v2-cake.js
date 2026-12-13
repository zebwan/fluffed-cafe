/* Fluffed shop v2: the cake sheet (size, when and where, candles/knife and message, how many).
   Opens from any order button on the page: FV.openCake(slug, size). #cake=<slug> opens it too, and the
   phone's back button closes it. */
(function () {
  'use strict';
  const V = window.FV, D = V.D, $ = V.$, $$ = V.$$, esc = V.esc;

  // ---------- the cake sheet ----------
  function openCake(slug, line, pre) {
    const c = V.cake(slug); if (!c) return;
    const editing = !!line;
    const st = { size: line ? line.size : (pre && c.price[pre] != null ? pre : ''), extras: line ? line.extras : 'none', msg: line ? line.msg || '' : '', note: line ? line.note || '' : '', qty: line ? line.qty : 1 };
    const pics = c.photos.map(p => ({ src: V.ROOT + p, cut: false })).concat(c.cut ? [{ src: V.ROOT + c.cut, cut: true }] : []);
    const s = V.sheet('v-cake', `<div class="v-sheet-scroll">
      <div class="v-sheet-top"><span class="v-fine">${esc(D.cats.find(x => x.id === c.cat).name)}</span><button class="v-x" type="button" data-close aria-label="Close">${V.icon.x}</button></div>
      <div class="v-cake-in">
        <div class="v-gal">
          <div class="v-gal-main" data-main><img src="${pics[0].src}" alt="${esc(c.name)}"${pics[0].cut ? ' class="is-cut"' : ''}></div>
          ${pics.length > 1 ? `<div class="v-thumbs">${pics.map((p, i) => `<button type="button" class="v-thumb" data-pic="${i}" aria-pressed="${i === 0}" aria-label="Picture ${i + 1}"><img src="${p.src}" alt=""${p.cut ? ' class="is-cut"' : ''} loading="lazy"></button>`).join('')}</div>` : ''}
        </div>
        <div>
          <div class="v-cake-txt">
            <h2 class="v-h">${esc(c.name)}</h2>
            <div class="v-pills">${c.tags.map(t => `<span class="v-pill">${esc(t === "Fluffed's Thumbs!" ? 'Fluffed favourite' : t)}</span>`).join('')}</div>
            <p>${esc(c.about)}</p>
            <p class="v-words">${esc(c.words)}</p>
          </div>
          <div class="v-steps-col">
            <section class="v-part" data-part="size">
              <div class="v-part-h"><i>1</i><b>choose a size</b></div>
              <div class="v-sizes">${D.sizes.map(z => `<button type="button" class="v-size" data-size="${z.id}" aria-pressed="false">
                <b>${esc(z.id === 'slice' ? z.name : z.short + ' whole')}</b><span>${esc(z.serves)}</span><em>${V.rm(c.price[z.id])}</em>${z.notice ? `<small>Order ${z.notice} days ahead</small>` : '<small>Same day is fine</small>'}</button>`).join('')}</div>
            </section>
            <section class="v-part" data-part="plan">
              <div class="v-part-h"><i>2</i><b>when and where</b></div>
              <div data-plan-sum></div>
              <div class="v-fold is-shut" data-plan-fold></div>
            </section>
            <section class="v-part" data-part="yours">
              <div class="v-part-h"><i>3</i><b>make it yours</b><span>Optional</span></div>
              <span class="v-label" style="margin-top:0">candles and knife</span>
              <div class="v-chips">${D.extras.map(x => `<button type="button" class="v-chip" data-extra="${x.id}" aria-pressed="false">${esc(x.name)}</button>`).join('')}</div>
              <div data-msg-box>
                <label class="v-label" for="v-msg">message on the cake <small class="v-fine">(optional)</small></label>
                <input class="v-input" id="v-msg" maxlength="${D.messageMax}" placeholder="Happy birthday, Aina!" autocomplete="off">
                <div class="v-count"><span data-msg-hint>Up to ${D.messageMax} letters, written in chocolate.</span><span data-count>0/${D.messageMax}</span></div>
              </div>
              <label class="v-label" for="v-note">comment <small class="v-fine">(optional)</small></label>
              <textarea class="v-input v-note-in" id="v-note" maxlength="200" rows="2" placeholder="Anything about this cake we should know, like allergies"></textarea>
              <span class="v-label">how many</span>
              <div class="v-qty"><button type="button" data-q="-1" aria-label="One less">−</button><output data-qty>1</output><button type="button" data-q="1" aria-label="One more">+</button></div>
            </section>
          </div>
        </div>
      </div>
    </div>
    <div class="v-sheet-bar"><div class="v-bar-sum"><b data-price></b><span data-line></span></div><button type="button" class="v-btn" data-add aria-disabled="true"></button></div>`);

    const q = sel => $(sel, s);
    // gallery: the new picture fades in over the old one
    s.addEventListener('click', e => {
      const t = e.target.closest('[data-pic]'); if (!t) return;
      const p = pics[+t.dataset.pic], main = q('[data-main]');
      $$('[data-pic]', s).forEach(x => x.setAttribute('aria-pressed', String(x === t)));
      const old = $('img', main), img = new Image();
      img.alt = c.name; if (p.cut) img.className = 'is-cut';
      img.style.opacity = '0'; img.src = p.src;
      main.appendChild(img);
      const show = () => { requestAnimationFrame(() => { img.style.opacity = ''; old.classList.add('is-old'); setTimeout(() => old.remove(), 500); }); };
      img.decode ? img.decode().then(show, show) : img.onload = show;
    });

    // step 2: open by itself when the plan isn't ready; otherwise a summary with "change"
    let ed = null;
    const need = () => V.notice(st.size ? { size: st.size } : null);
    function paintPlanSum() {
      const issue = V.planIssue(need()), l = V.planLine(), box = q('[data-plan-sum]');
      const open = q('[data-plan-fold]')._open;
      if (!issue && !open) {
        box.innerHTML = `<div class="v-cart-when" style="margin:0"><b>${esc(l.where)}</b>${esc(l.when)}<br><button type="button" class="v-link" data-plan-open>change</button></div>`;
      } else if (issue) {
        const earliest = V.earliest(need());
        const move = issue.startsWith('Whole cakes') && earliest ? ` <button type="button" class="v-link" data-move="${earliest}">Move to ${esc(V.dayShort(earliest))}</button>` : '';
        box.innerHTML = `<p class="v-note" style="margin-bottom:12px">${esc(issue)}${move}</p>`;
      } else box.innerHTML = '';
      q('[data-part="plan"] .v-part-h i').classList.toggle('is-ok', !issue);
      q('[data-part="plan"] .v-part-h i').textContent = issue ? '2' : '✓';
    }
    function openPlanFold(o) {
      if (o && !ed) ed = V.planEditor(q('[data-plan-fold]'), { seg: true, need, done: true, onDone: () => { openPlanFold(false); } });
      V.fold(q('[data-plan-fold]'), o);
      setTimeout(paintPlanSum, 0);
    }
    s.addEventListener('click', e => {
      if (e.target.closest('[data-plan-open]')) { openPlanFold(true); return; }
      const mv = e.target.closest('[data-move]');
      if (mv) { V.setPlan({ date: mv.dataset.move, slot: V.plan.slot >= 0 && !V.slotWhy(mv.dataset.move, V.plan.slot, need()) ? V.plan.slot : -1 }); openPlanFold(true); return; }
      const z = e.target.closest('[data-size]');
      if (z) { st.size = z.dataset.size; paint(); return; }
      const x = e.target.closest('[data-extra]');
      if (x) { st.extras = x.dataset.extra; paint(); return; }
      const b = e.target.closest('[data-q]');
      if (b) { st.qty = Math.max(1, Math.min(20, st.qty + (+b.dataset.q))); paint(); V.pop(q('[data-qty]')); return; }
      if (e.target.closest('[data-add]')) add();
    });
    const msg = q('#v-msg');
    msg.value = st.msg;
    msg.addEventListener('input', () => { st.msg = msg.value.slice(0, D.messageMax); q('[data-count]').textContent = st.msg.length + '/' + D.messageMax; });
    const note = q('#v-note');
    note.value = st.note;
    note.addEventListener('input', () => { st.note = note.value.slice(0, 200); });

    function problem() {
      if (c.away) return c.away + '.';
      if (!st.size) return 'Choose a size first.';
      return V.planIssue(need());
    }
    function paint() {
      $$('[data-size]', s).forEach(b => b.setAttribute('aria-pressed', String(b.dataset.size === st.size)));
      $$('[data-extra]', s).forEach(b => b.setAttribute('aria-pressed', String(b.dataset.extra === st.extras)));
      const i1 = q('[data-part="size"] .v-part-h i'); i1.classList.toggle('is-ok', !!st.size); i1.textContent = st.size ? '✓' : '1';
      // the message box is always there; a slice has no room to write on, so it rests until a whole size is picked
      const slice = st.size === 'slice', box = q('[data-msg-box]'), hint = q('[data-msg-hint]');
      if (box.classList.contains('is-off') !== slice) {
        box.classList.toggle('is-off', slice); q('#v-msg').disabled = slice;
        hint.textContent = slice ? 'Messages go on whole cakes. Pick 7.5" or 10" to add one.' : `Up to ${D.messageMax} letters, written in chocolate.`;
        if (s.classList.contains('is-on')) V.pop(hint);
      }
      q('[data-qty]').textContent = st.qty;
      q('[data-count]').textContent = st.msg.length + '/' + D.messageMax;
      const price = st.size ? c.price[st.size] * st.qty : Math.min(c.price.slice, c.price.w75, c.price.w10);
      const pr = q('[data-price]'), was = pr.textContent;
      pr.textContent = (st.size ? '' : 'from ') + V.rm(price);
      if (was && was !== pr.textContent) V.pop(pr);
      const l = V.planLine(true);
      q('[data-line]').textContent = [st.size ? V.size(st.size).name : 'Choose a size', l.when || 'Choose a day'].join(' · ');
      const bad = problem(), btn = q('[data-add]');
      btn.setAttribute('aria-disabled', String(!!bad));
      if (!btn.classList.contains('is-done')) btn.textContent = editing ? 'update cart' : 'add to cart';
      paintPlanSum();
      // a whole cake that needs more notice than the chosen day: open step 2 so they can fix it
      if (s.classList.contains('is-on') && V.plan.date && V.planIssue(need()).startsWith('Whole cakes') && !q('[data-plan-fold]')._open) openPlanFold(true);
    }
    function add() {
      const bad = problem();
      if (bad) {
        V.toast(bad);
        const part = !st.size ? 'size' : 'plan';
        const el = q(`[data-part="${part}"]`);
        el.scrollIntoView({ behavior: V.reduced() ? 'auto' : 'smooth', block: 'center' });
        el.animate([{ background: 'rgba(235,154,194,.35)' }, { background: 'rgba(235,154,194,0)' }], { duration: 1200, easing: 'ease-out' });
        if (part === 'plan' && !q('[data-plan-fold]')._open) openPlanFold(true);
        return;
      }
      const l = { slug: c.slug, size: st.size, extras: st.extras, msg: st.size === 'slice' ? '' : st.msg.trim(), note: st.note.trim(), qty: st.qty };
      if (editing) V.putLine(line.id, l); else V.addLine(l);
      const btn = q('[data-add]');
      btn.classList.add('is-done'); btn.textContent = editing ? 'updated' : 'added';
      setTimeout(() => { closeCake(); setTimeout(() => V.openCart(), 260); }, 650);
    }
    // once day and time are chosen, step 2 folds back into its summary
    const hp = () => {
      paint();
      const f = q('[data-plan-fold]');
      if (f._open && !V.planIssue(need())) { clearTimeout(f._auto); f._auto = setTimeout(() => { if (f._open && !V.planIssue(need())) openPlanFold(false); }, 450); }
    };
    document.addEventListener('v:plan', hp);
    s._onclose = () => {
      document.removeEventListener('v:plan', hp);
      const f = q('[data-plan-fold]'); if (f._unplan) f._unplan();
      if (current_sheet === s) current_sheet = null;
      if (!fromPop && location.hash.startsWith('#cake=')) {
        if (pushed) history.back(); else history.replaceState(null, '', location.pathname + location.search);
      }
      pushed = false;
    };
    paint();
    if (V.planIssue(need())) openPlanFold(true);
    V.openSheet(s);
    pushed = false;
    if (!location.hash.startsWith('#cake=')) { history.pushState({ cake: slug }, '', '#cake=' + slug); pushed = true; }
    current_sheet = s;
  }
  let current_sheet = null, pushed = false, fromPop = false;
  function closeCake() { if (current_sheet) { const s = current_sheet; current_sheet = null; V.closeSheet(s); } }
  // the phone's back button closes the cake instead of leaving the shop
  addEventListener('popstate', () => {
    if (!location.hash.startsWith('#cake=')) { fromPop = true; closeCake(); fromPop = false; } else openFromHash();
  });
  function openFromHash() { const m = location.hash.match(/^#cake=([\w-]+)/); if (m && !current_sheet) openCake(m[1]); }
  openFromHash();
  V.editLine = id => { const l = V.cart.find(x => x.id === id); if (l) openCake(l.slug, l); };
  V.openCake = (slug, size) => { if (current_sheet) return; openCake(slug, null, size || ''); };
})();
