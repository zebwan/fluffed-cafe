/* Fluffed queue: staff board (tablet at the counter). */
(function () {
  const C = FQ.config, S = FQ.store, esc = FQ.esc, $ = FQ.$, $$ = FQ.$$;
  const app = $('#app');
  const SESSION = 'fq-staff';
  let session = null;
  try { session = JSON.parse(localStorage.getItem(SESSION)); } catch (e) { session = null; }
  if (session && !S.branchCfg(session.branch)) session = null;

  const LEN = C.pinLength || 4;
  let tab = 'waiting', size = 'all';
  let known = null;            // ids already on screen, so only new rows animate and chime
  let walkPax = 2;
  let toastTimer = null;

  const WA_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2Zm0 18.2c-1.5 0-3-.4-4.2-1.2l-.3-.2-3 .8.8-2.9-.2-.3A8.2 8.2 0 1 1 12 20.2Zm4.5-6.1c-.2-.1-1.5-.7-1.7-.8-.2-.1-.4-.1-.6.1l-.8 1c-.1.2-.3.2-.5.1a6.7 6.7 0 0 1-3.3-2.9c-.2-.4.3-.4.7-1.3.1-.2 0-.3 0-.4l-.8-1.8c-.2-.5-.4-.4-.6-.4h-.5a1 1 0 0 0-.7.3 3 3 0 0 0-.9 2.2c0 1.3.9 2.5 1 2.7.1.2 1.8 2.8 4.4 3.9 1.6.7 2.3.8 3.1.6.5-.1 1.5-.6 1.7-1.2.2-.6.2-1.1.2-1.2-.1-.2-.3-.3-.5-.4Z"/></svg>';

  let undoUntil = 0;
  function toast(msg, undo) {
    // never cover a toast that still offers "undo": show this one right after it
    if (!undo && Date.now() < undoUntil) { setTimeout(() => toast(msg), undoUntil - Date.now() + 300); return; }
    if (undo) undoUntil = Date.now() + 6000;
    const el = $('#toast');
    el.innerHTML = esc(msg) + (undo ? ' <button class="q-link" type="button" style="color:var(--sky);padding:0 0 0 10px">undo</button>' : '');
    el.classList.add('is-on');
    const b = el.querySelector('button');
    if (b) b.onclick = () => { undo(); undoUntil = 0; el.classList.remove('is-on'); };
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('is-on'), undo ? 6000 : 3500);
  }

  /* ---------- install as an app ---------- */
  async function install() {
    const how = FQ.app && FQ.app.how();
    if (how === 'prompt') {
      if (await FQ.app.install()) toast('Installed. Open Fluffle from the home screen.');
      return;
    }
    if (how) howToInstall(how);
  }
  if (FQ.app) FQ.app.onChange(() => { if (FQ.app.justInstalled) { FQ.app.justInstalled = false; toast('Installed. Open Fluffle from the home screen.'); } });

  // browsers without an install pop-up: show the steps in a sheet
  function howToInstall(how) {
    const steps = how === 'ios'
      ? ['Tap the <b>Share</b> button in the browser bar. On some iPads it sits under the <b>•••</b> button.',
         'Choose <b>Add to Home Screen</b>, then <b>Add</b>.',
         'Open <b>Fluffle</b> from the home screen and sign in once.']
      : ['Open this browser\'s menu (<b>⋮</b> or <b>•••</b>).',
         'Choose <b>Install app</b> or <b>Add to Home screen</b>.',
         'Open <b>Fluffle</b> from the home screen and sign in once.'];
    const el = document.createElement('div');
    el.className = 's-sheet';
    el.innerHTML = `
      <section class="q-card" role="dialog" aria-modal="true" aria-label="Install the staff app">
        <img src="app/icon-192.png" alt="" width="64" height="64">
        <h2 class="q-h" style="font-size:30px">put the board on the home screen</h2>
        <ol>${steps.map(s => `<li>${s}</li>`).join('')}</ol>
        <p class="q-fine">It opens full screen, keeps the tablet awake, and still opens if the Wi-Fi drops.</p>
        <button class="q-btn is-wide" type="button" data-close>got it</button>
      </section>`;
    document.body.appendChild(el);
    void el.offsetWidth;
    el.classList.add('is-on');
    const close = () => {
      el.classList.remove('is-on');
      setTimeout(() => el.remove(), 400);
    };
    el.addEventListener('click', e => { if (e.target === el || e.target.closest('[data-close]')) close(); });
  }

  /* ---------- sign in ---------- */
  function login() {
    const pre = FQ.param('b');
    app.innerHTML = `
      <div class="s-login">
        <form class="q-card" id="login">
          <span data-fluffle class="is-big"></span>
          <h1 class="q-h" style="font-size:34px">staff sign in</h1>
          <select id="l-branch" aria-label="Branch">
            ${C.branches.map(b => `<option value="${esc(b.id)}"${b.id === pre ? ' selected' : ''}>${esc(b.name.toLowerCase())}</option>`).join('')}
          </select>
          <div class="s-dots" id="dots" aria-label="PIN">${'<i></i>'.repeat(LEN)}</div>
          <div class="s-keys" id="keys">
            ${[1, 2, 3, 4, 5, 6, 7, 8, 9].map(n => `<button type="button" data-k="${n}">${n}</button>`).join('')}
            <button type="button" class="is-text" data-k="c">clear</button>
            <button type="button" data-k="0">0</button>
            <button type="button" class="is-text" data-k="b" aria-label="Delete">←</button>
          </div>
          <p class="q-fine" id="l-msg" aria-live="polite">${S.mode === 'preview' ? 'Preview PIN: ' + esc(C.demo.pin) : 'Type your 6-digit PIN.'}</p>
        </form>
        <button class="q-link s-install" id="install" type="button">install as an app on this tablet</button>
      </div>`;
    FQ.logo();
    const inst = $('#install');
    const showInst = () => inst.classList.toggle('is-on', !!(FQ.app && FQ.app.how()));
    inst.addEventListener('click', install);
    if (FQ.app) FQ.app.onChange(() => { if (document.body.contains(inst)) showInst(); });
    setTimeout(showInst, 400); // after the card has settled
    let pin = '';
    const dots = $('#dots');
    const paint = () => $$('i', dots).forEach((d, i) => d.classList.toggle('is-on', i < pin.length));
    const press = async k => {
      FQ.sound.unlock();
      if (k === 'c') pin = ''; else if (k === 'b') pin = pin.slice(0, -1); else if (pin.length < LEN) pin += k;
      paint();
      if (pin.length === LEN) {
        try {
          const s = await S.signIn($('#l-branch').value, pin);
          session = s; localStorage.setItem(SESSION, JSON.stringify(s));
          board();
        } catch (e) {
          const msg = { pin: 'That PIN isn\'t right. Try again.', branch: 'That PIN isn\'t set up for this branch.', locked: 'Too many wrong tries. Please wait 15 minutes.', offline: 'No internet connection. Check the Wi-Fi and try again.', server: 'Could not reach the queue. Try again in a moment.' }[e.message];
          if (msg) $('#l-msg').textContent = msg;
          dots.classList.remove('is-wrong'); void dots.offsetWidth; dots.classList.add('is-wrong');
          FQ.buzz(120); pin = ''; setTimeout(paint, 250);
        }
      }
    };
    $('#keys').addEventListener('click', e => { const b = e.target.closest('[data-k]'); if (b) press(b.dataset.k); });
    document.onkeydown = e => { if (/^\d$/.test(e.key)) press(e.key); else if (e.key === 'Backspace') press('b'); };
  }

  /* ---------- board ---------- */
  function board() {
    document.onkeydown = null;
    const bid = session.branch, cfg = S.branchCfg(bid);
    known = null;
    const orders = !!(window.FO && FO.staff && FO.ready());
    app.innerHTML = `
      <header class="s-top">
        <span data-fluffle></span>
        <span class="s-branch">${esc(cfg.name.toLowerCase())}</span>
        ${orders ? `
        <nav class="s-views" id="views" aria-label="Screens" hidden>
          <button type="button" data-view="queue">queue</button>
          <button type="button" data-view="orders">orders<b id="vb-orders"></b></button>
          <button type="button" data-view="till">till</button>
          <button type="button" data-view="kitchen">kitchen<b id="vb-kitchen"></b></button>
          <button type="button" data-view="print">print</button>
        </nav>` : ''}
        <span class="s-grow"></span>
        <button class="s-toggle s-qonly" id="open" type="button"><i></i><span>queue open</span></button>
        <span class="s-clock" id="clock"></span>
        ${FQ.refreshBtn()}
        <div class="s-menu">
          <button type="button" id="menu-btn" aria-expanded="false">more</button>
          <div class="s-menu-list" id="menu" hidden>
            ${session.name ? `<p class="s-menu-who">signed in as <b class="q-keep">${esc(session.name.trim().split(/\s+/)[0])}</b></p>` : ''}
            <a href="screen.html?b=${encodeURIComponent(bid)}" target="_blank" rel="noopener">open TV screen</a>
            <a href="poster.html?b=${encodeURIComponent(bid)}" target="_blank" rel="noopener">print QR poster</a>
            <a href="./?b=${encodeURIComponent(bid)}" target="_blank" rel="noopener">customer page</a>
            ${orders ? `<a href="order.html?b=${encodeURIComponent(bid)}&try=1" target="_blank" rel="noopener">takeaway page</a>` : ''}
            ${orders ? '<a href="printer.html" target="_blank" rel="noopener">kitchen slips</a>' : ''}
            <a href="admin.html" target="_blank" rel="noopener">fluffle HQ (owners)</a>
            ${FQ.app && FQ.app.how() ? '<button type="button" id="install2">install as an app</button>' : ''}
            <button type="button" id="signout">sign out</button>
          </div>
        </div>
      </header>
      <div class="s-view is-on" data-view="queue">
      <div class="s-wrap">
        <div class="s-main">
          <section class="s-next" id="next" aria-label="Next group for each table size"></section>
          <section class="q-card s-list">
            <nav class="s-tabs" id="tabs">
              <button class="s-tab" data-tab="waiting" type="button">waiting<b>0</b></button>
              <button class="s-tab" data-tab="called" type="button">called<b>0</b></button>
              <button class="s-tab" data-tab="done" type="button">done today<b>0</b></button>
            </nav>
            <div class="s-filters" id="filters">
              <button class="s-chip" data-size="all" type="button">all tables</button>
              ${C.sizes.map(z => `<button class="s-chip" data-size="${z.letter}" type="button">for ${z.label}</button>`).join('')}
            </div>
            <div class="s-rows" id="rows"></div>
          </section>
        </div>
        <aside class="s-side">
          <form class="q-card s-walkin" id="walkin">
            <h2 class="q-h" style="font-size:28px">add a walk-in</h2>
            <p class="q-fine" style="margin-top:-6px">For guests without a phone handy. They get a number like everyone else.</p>
            <div class="q-pax">
              <button class="q-step" type="button" data-d="-1" aria-label="One less">−</button>
              <output id="w-pax">2</output>
              <button class="q-step" type="button" data-d="1" aria-label="One more">+</button>
              <span class="q-quiet" style="margin-left:4px">people</span>
            </div>
            <input class="q-input" name="name" placeholder="Name (optional)" maxlength="40" autocomplete="off">
            <input class="q-input" name="phone" type="tel" inputmode="tel" placeholder="Phone (optional)" maxlength="16" autocomplete="off">
            <button class="q-btn is-wide" type="submit" style="font-size:21px">add to queue</button>
            <div id="issued"></div>
          </form>
          <section class="q-card">
            <h2 class="q-h" style="font-size:28px;margin-bottom:6px">today</h2>
            <p class="q-fine" id="hours" style="margin-bottom:12px"></p>
            <div class="s-today" id="today"></div>
          </section>
        </aside>
      </div>
      </div>
      ${orders ? `
      <div class="s-view" data-view="orders" id="v-orders"></div>
      <div class="s-view" data-view="till" id="v-till"></div>
      <div class="s-view" data-view="kitchen" id="v-kitchen"></div>
      <div class="s-view" data-view="print" id="v-print"></div>` : ''}`;
    FQ.logo();
    FQ._wantAwake = true; FQ.stayAwake();

    // events
    $('#open').addEventListener('click', async () => {
      const b = await S.branch(bid);
      await S.setOpen(bid, !b.open);
      toast(b.open ? 'Online queue paused. New guests are asked to walk in.' : 'Online queue back on (it still follows opening hours).');
    });
    const menuBtn = $('#menu-btn'), menu = $('#menu');
    menuBtn.addEventListener('click', e => { e.stopPropagation(); menu.hidden = !menu.hidden; menuBtn.setAttribute('aria-expanded', String(!menu.hidden)); });
    document.addEventListener('click', () => { menu.hidden = true; menuBtn.setAttribute('aria-expanded', 'false'); });
    $('#signout').addEventListener('click', () => { localStorage.removeItem(SESSION); session = null; location.href = 'staff.html?b=' + encodeURIComponent(bid); });
    if ($('#install2')) $('#install2').addEventListener('click', install);
    $('#tabs').addEventListener('click', e => { const b = e.target.closest('[data-tab]'); if (b) { tab = b.dataset.tab; paint(true); } });
    $('#filters').addEventListener('click', e => { const b = e.target.closest('[data-size]'); if (b) { size = b.dataset.size; paint(true); } });
    app.addEventListener('click', e => {
      FQ.sound.unlock();
      const b = e.target.closest('[data-act]'); if (b) act(b.dataset.act, b.dataset.id, b.dataset.code);
      // "remind" opens WhatsApp with the message ready; we note it as sent so the row stops asking
      const n = e.target.closest('[data-near]');
      if (n) S.act(bid, n.dataset.near, 'near-sent').then(() => toast('Reminder for ' + n.dataset.code + ' is open in WhatsApp. Press send there.'));
    });

    const wf = $('#walkin');
    wf.addEventListener('click', e => {
      const d = e.target.closest('[data-d]'); if (!d) return;
      walkPax = Math.max(1, Math.min(C.maxPax, walkPax + Number(d.dataset.d)));
      $('#w-pax').textContent = walkPax;
    });
    wf.addEventListener('submit', async e => {
      e.preventDefault();
      const r = await S.walkIn(bid, { pax: walkPax, name: wf.name.value, phone: wf.phone.value });
      $('#issued').innerHTML = `<div class="s-issued"><b>${esc(r.code)}</b><span>Tell the guest their number. It shows on the TV when it's their turn.</span></div>`;
      wf.name.value = ''; wf.phone.value = ''; walkPax = 2; $('#w-pax').textContent = 2;
    });

    const clock = () => { const c = $('#clock'); if (c) c.textContent = FQ.clock(); };
    clock(); setInterval(clock, 10000);

    paint = makePaint(bid, cfg);
    FQ.live(() => paint(false), 20000);
    if (orders) FO.staff.mount(bid, { toast });
    FQ.previewTools(bid, [
      { label: 'open customer page', href: './?b=' + bid },
      { label: 'open TV screen', href: 'screen.html?b=' + bid }
    ]);
  }

  async function act(action, id, code) {
    const bid = session.branch;
    await S.act(bid, id, action);
    const undo = () => S.act(bid, id, 'undo');
    if (action === 'call') toast('Calling ' + code + '. It\'s on the TV and their phone.', undo);
    if (action === 'recall') toast('Called ' + code + ' again.');
    if (action === 'seat') toast(code + ' seated.', undo);
    if (action === 'skip') toast(code + ' marked as no-show.', undo);
    if (action === 'undo') toast(code + ' moved back.');
  }

  let paint = () => {};
  function makePaint(bid, cfg) {
    return async function (force) {
      const [all, b] = await Promise.all([S.list(bid), S.branch(bid)]);
      const first = known === null;
      if (first) known = new Set();

      // header toggle
      const tg = $('#open');
      const hs = FQ.hours.state(cfg);
      tg.classList.toggle('is-on', b.open);
      tg.querySelector('span').textContent = !b.open ? 'online queue paused'
        : hs.phase === 'open' ? 'online queue open'
        : hs.phase === 'before' ? 'online queue opens ' + FQ.hours.fmt(hs.today.o)
        : 'online queue closed';
      $('#hours').textContent = hs.today
        ? `Open today ${FQ.hours.fmt(hs.today.o)} to ${FQ.hours.fmt(hs.today.c)}. Guests can join online until ${FQ.hours.fmt(hs.lastJoin)}; walk-ins can be added any time.`
        : 'Closed today. Walk-ins can still be added.';

      // next up per table size
      const waiting = all.filter(t => t.status === 'waiting').sort((a, c) => a.joinedAt - c.joinedAt);
      $('#next').innerHTML = C.sizes.map(z => {
        const t = waiting.find(x => x.letter === z.letter);
        const n = waiting.filter(x => x.letter === z.letter).length;
        return t ? `
          <div class="s-nextcard">
            <span class="q-quiet">Table for ${z.label}${n > 1 ? ' · ' + n + ' waiting' : ''}</span>
            <span class="s-nextcode">${esc(t.code)}</span>
            <span class="s-nextwho">${esc(t.name)} · ${t.pax} pax · ${waited(t)}</span>
            <button class="q-btn" type="button" data-act="call" data-id="${t.id}" data-code="${esc(t.code)}">call <span class="q-keep">${esc(t.code)}</span></button>
          </div>` : `
          <div class="s-nextcard is-empty">
            <span class="q-quiet">Table for ${z.label}</span>
            <img src="../img/cloud-sticker.png" alt="">
            <span class="s-nextwho">No one waiting</span>
          </div>`;
      }).join('');

      // tabs
      const called = all.filter(t => t.status === 'called').sort((a, c) => c.calledAt - a.calledAt);
      const done = all.filter(t => ['seated', 'skipped', 'cancelled'].includes(t.status)).sort((a, c) => (c.doneAt || 0) - (a.doneAt || 0));
      const counts = { waiting: waiting.length, called: called.length, done: done.length };
      // only the queue's own tabs and chips (the orders screens have theirs)
      $$('#tabs .s-tab').forEach(el => { el.classList.toggle('is-on', el.dataset.tab === tab); el.querySelector('b').textContent = counts[el.dataset.tab]; });
      $$('#filters .s-chip').forEach(el => el.classList.toggle('is-on', el.dataset.size === size));

      let rows = tab === 'waiting' ? waiting : tab === 'called' ? called : done;
      if (size !== 'all') rows = rows.filter(t => t.letter === size);
      const fresh = [];
      $('#rows').innerHTML = rows.length ? rows.map(t => {
        const isNew = !first && !known.has(t.id + t.status);
        if (isNew && t.status === 'waiting' && !known.has(t.id + 'seen')) fresh.push(t);
        known.add(t.id + t.status); known.add(t.id + 'seen');
        return row(t, cfg, isNew && !force);
      }).join('') : `<div class="s-empty"><img src="../img/cloud-sticker.png" alt="">${tab === 'waiting' ? 'No one waiting. Enjoy the calm.' : tab === 'called' ? 'No one called right now.' : 'Nothing yet today.'}</div>`;
      // also remember tickets that arrived while another tab was showing
      all.forEach(t => { if (!known.has(t.id + 'seen')) { if (!first && t.status === 'waiting') fresh.push(t); known.add(t.id + 'seen'); } });

      const joined = fresh.filter(t => t.source !== 'walk-in');
      if (joined.length) {
        FQ.sound.chime('ding');
        const t = joined[joined.length - 1];
        toast('New in the queue: ' + t.code + ' · ' + t.name + ', ' + t.pax + ' pax');
      }

      // groups that just became "almost ready" and still need their WhatsApp reminder
      const due = all.filter(t => needsReminder(t) && !known.has(t.id + 'near'));
      all.forEach(t => { if (t.nearAt) known.add(t.id + 'near'); });
      // tables released by the hold rule
      const gone = all.filter(t => t.status === 'skipped' && t.autoDone && !known.has(t.id + 'auto'));
      all.forEach(t => { if (t.autoDone) known.add(t.id + 'auto'); });
      if (gone.length && !first) {
        const t = gone[gone.length - 1];
        toast(t.code + ' released: not seated within ' + C.queue.holdMins + ' min.', () => S.act(bid, t.id, 'undo'));
      }
      if (due.length && !first) {
        FQ.sound.chime('ding');
        toast(due.map(t => t.code).join(', ') + (due.length > 1 ? ' are' : ' is') + ' about ' + C.queue.nearMins + ' min from their table. Tap "remind" to WhatsApp them.');
      }

      // today
      const servedWaits = all.filter(t => t.firstCalledAt).map(t => (t.firstCalledAt - t.joinedAt) / 60000);
      const avg = servedWaits.length ? Math.round(servedWaits.reduce((a, c) => a + c, 0) / servedWaits.length) : null;
      $('#today').innerHTML = `
        <div><b>${all.length}</b><span>joined</span></div>
        <div><b>${all.filter(t => t.status === 'seated').length}</b><span>seated</span></div>
        <div><b>${avg === null ? '—' : avg + 'm'}</b><span>average wait</span></div>
        <div><b>${all.filter(t => t.status === 'skipped').length}</b><span>no-shows</span></div>`;
    };
  }

  const waited = t => (FQ.ago(t.joinedAt) === 'just now' ? 'just joined' : 'waiting ' + FQ.ago(t.joinedAt));
  // automatic WhatsApp (when the café's WhatsApp API is set up): t.wa = { near|ready|released: 'pending'|'sent'|'failed' }
  const wa = (t, k) => (t.wa && t.wa[k]) || '';
  const needsReminder = t => t.status === 'waiting' && t.nearAt && !t.nearQuiet && t.phone && !t.waNearAt && !['sent', 'pending'].includes(wa(t, 'near'));
  const nearMsg = (t, cfg) => `Hi ${t.name}, your table at Fluffed ${cfg.name} is almost ready (about ${C.queue.nearMins} min). Please make your way back to the café now. Your number is ${t.code}. Once your table is ready we'll hold it for ${C.queue.holdMins} minutes.`;

  function row(t, cfg, animate) {
    const bits = [t.pax + ' pax'];
    let acts = '';
    if (t.status === 'waiting') {
      bits.push(waited(t));
      if (t.ahead === 0) bits.push('<span class="s-flag">next for this table size</span>');
      if (t.nearAt && !t.nearQuiet) {
        bits.push(wa(t, 'near') === 'sent' ? '<span class="s-ok">almost ready · WhatsApp sent ✓</span>'
          : wa(t, 'near') === 'pending' ? '<span>almost ready · sending WhatsApp…</span>'
          : t.waNearAt ? '<span class="s-ok">reminder sent ✓</span>'
          : !t.phone ? '<span class="s-flag">almost ready (no phone)</span>'
          : wa(t, 'near') === 'failed' ? '<span class="s-flag is-hot">WhatsApp didn\'t go through, tap remind</span>'
          : '<span class="s-flag is-hot">almost ready, send a reminder</span>');
      }
      acts = (needsReminder(t) ? `<a class="s-btn is-ghost" href="${FQ.waLink(t.phone, nearMsg(t, cfg))}" target="_blank" rel="noopener" data-near="${t.id}" data-code="${esc(t.code)}">${WA_ICON}remind</a>` : '') +
        `<button class="s-btn" type="button" data-act="call" data-id="${t.id}" data-code="${esc(t.code)}">call</button>`;
    } else if (t.status === 'called') {
      bits.push('called ' + (FQ.ago(t.calledAt) === 'just now' ? 'just now' : FQ.ago(t.calledAt) + ' ago'));
      if (t.calls > 1) bits.push('<span class="s-flag">called ' + t.calls + '×</span>');
      if (t.ackAt) bits.push('<span class="s-ok">on the way ✓</span>');
      if (wa(t, 'ready') === 'sent') bits.push('<span class="s-ok">WhatsApp sent ✓</span>');
      if (wa(t, 'ready') === 'failed') bits.push('<span class="s-flag is-hot">WhatsApp didn\'t go through</span>');
      if (t.holdUntil) {
        const left = Math.ceil((t.holdUntil - Date.now()) / 60000);
        bits.push(left > 0 ? `<span class="${left <= 5 ? 's-flag is-hot' : ''}">held until ${FQ.clock(t.holdUntil)} · ${left} min left</span>` : '<span class="s-flag is-hot">hold time is up</span>');
      }
      const msg = `Hi ${t.name}, your table at Fluffed ${cfg.name} is ready! Please come to the counter and show your number ${t.code}.` +
        (t.holdUntil ? ` We'll hold it until ${FQ.clock(t.holdUntil)}.` : ' See you soon.');
      acts = `
        <button class="s-btn" type="button" data-act="seat" data-id="${t.id}" data-code="${esc(t.code)}">seated</button>
        ${t.phone ? `<a class="s-btn is-ghost" href="${FQ.waLink(t.phone, msg)}" target="_blank" rel="noopener">${WA_ICON}whatsapp</a>` : ''}
        <button class="s-btn is-ghost" type="button" data-act="recall" data-id="${t.id}" data-code="${esc(t.code)}">call again</button>
        <button class="s-btn is-quiet" type="button" data-act="skip" data-id="${t.id}" data-code="${esc(t.code)}">no-show</button>`;
    } else {
      const word = t.status === 'skipped' && t.autoDone ? 'released after ' + C.queue.holdMins + ' min' + (wa(t, 'released') === 'sent' ? ', told on WhatsApp' : '')
        : { seated: 'seated', skipped: 'no-show', cancelled: 'left the queue' }[t.status];
      bits.push(word + (t.doneAt ? ' · ' + FQ.ago(t.doneAt) + (FQ.ago(t.doneAt) === 'just now' ? '' : ' ago') : ''));
      if (t.firstCalledAt) bits.push('waited ' + Math.max(1, Math.round((t.firstCalledAt - t.joinedAt) / 60000)) + ' min');
      if (t.status !== 'cancelled') acts = `<button class="s-btn is-quiet" type="button" data-act="undo" data-id="${t.id}" data-code="${esc(t.code)}">undo</button>`;
    }
    if (t.phone) bits.push(esc(FQ.maskPhone(t.phone)));
    if (t.source === 'walk-in') bits.push('walk-in');
    return `
      <article class="s-row${t.status === 'called' ? ' is-called' : ''}${animate ? ' is-new' : ''}">
        <div class="s-code is-${t.letter}">${esc(t.code)}</div>
        <div class="s-who"><b>${esc(t.name)}</b><p>${bits.map(x => `<span>${x}</span>`).join('')}</p></div>
        <div class="s-acts">${acts}</div>
      </article>`;
  }

  if (session) board(); else login();
})();
