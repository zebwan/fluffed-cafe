/* Fluffed queue: customer page (scan the QR -> join -> live ticket). */
(function () {
  const C = FQ.config, S = FQ.store, esc = FQ.esc, $ = FQ.$;
  const app = $('#app');
  const MY = 'fq-my';
  const STICKER = '../img/cloud-sticker.png';
  let my = null;
  try { my = JSON.parse(localStorage.getItem(MY)); } catch (e) { my = null; }
  const saveMy = () => (my ? localStorage.setItem(MY, JSON.stringify(my)) : localStorage.removeItem(MY));

  let current = '';          // which view is mounted
  let seen = {};             // last ticket state, to notice changes
  let repeat = null;         // repeat chime while called

  const branchId = () => {
    const b = FQ.param('b');
    if (b && S.branchCfg(b)) return b;
    return C.branches.length === 1 ? C.branches[0].id : null;
  };

  function mount(name, html) {
    if (current === name) return false;
    current = name; app.innerHTML = html; window.scrollTo(0, 0); FQ.logo();
    return true;
  }

  /* ---------- branch picker ---------- */
  function pill(b) {
    const cfg = S.branchCfg(b.id);
    if (b.paused && b.phase === 'open') return '<span class="q-pill is-paused">queue paused</span>';
    if (b.phase === 'open') return `<span class="q-pill">${esc(FQ.hours.line(cfg))}</span>`;
    if (b.phase === 'last') return '<span class="q-pill is-paused">walk-ins only now</span>';
    return `<span class="q-pill is-closed">${esc(b.phase === 'before' ? FQ.hours.line(cfg) : 'closed · ' + FQ.hours.line(cfg))}</span>`;
  }

  async function picker() {
    const list = await S.branches();
    mount('picker', `
      <section class="q-dark q-intro">
        <h1 class="q-h">skip the line, not the cake.</h1>
        <p>Pick a branch to join its queue. We'll call you when your table is ready.</p>
      </section>
      <div id="branches" style="display:flex;flex-direction:column;gap:12px"></div>`);
    $('#where').textContent = '';
    $('#branches').innerHTML = list.map(b => `
      <a class="q-card q-branch" href="?b=${encodeURIComponent(b.id)}">
        <div><h2 class="q-h">${esc(b.name.toLowerCase())}</h2></div>
        <span class="q-arrow" aria-hidden="true">→</span>
        <p class="q-fine">${esc(b.address || b.area)}</p>
        <div class="q-branch-meta">
          ${pill(b)}
          ${b.joinable ? `<span>${b.waiting ? b.waiting + (b.waiting === 1 ? ' group' : ' groups') + ' waiting' : 'no wait right now'}</span>` : ''}
        </div>
      </a>`).join('');
  }

  /* ---------- join form ---------- */
  let pax = 2;
  function closedCopy(b, cfg) {
    const H = FQ.hours, s = H.state(cfg);
    if (b.paused && s.phase === 'open') return ['the queue is paused', 'We\'re not taking new names online right now. Please walk in and ask our team, or check back in a little while.'];
    if (s.phase === 'before') return ['we open at ' + H.fmt(s.today.o), 'The online queue opens when we do. Come back then, or just walk in.'];
    if (s.phase === 'last') return ['the online queue is closed for today', `We stop taking names online at ${H.fmt(s.lastJoin)} so everyone in line is served before we close at ${H.fmt(s.today.c)}. You can still walk in and ask our team.`];
    return ['we\'re closed for now', s.next ? `We open again ${s.next.days === 1 ? 'tomorrow' : 'on ' + ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'][s.next.dow]} at ${H.fmt(s.next.at)}. See you then.` : 'See you soon.'];
  }

  async function join(bid) {
    const b = await S.branch(bid);
    const cfg = S.branchCfg(bid);
    const fresh = mount('join:' + bid, `
      ${C.branches.length > 1 ? '<a class="q-link" href="./" style="align-self:flex-start">← all branches</a>' : ''}
      <section class="q-dark">
        <p class="q-quiet">Fluffed ${esc(b.name)}</p>
        <h1 class="q-h" style="margin-top:6px">join the queue</h1>
        <p class="q-today" id="today"></p>
        <div class="q-stats" id="stats">
          <div class="q-stat"><b id="st-now">—</b><span>now calling</span></div>
          <div class="q-stat"><b id="st-ahead">0</b><span>ahead of you</span></div>
          <div class="q-stat"><b id="st-wait">—</b><span id="st-wait-l">min wait</span></div>
        </div>
      </section>
      <section class="q-card" id="closed" hidden>
        <h2 class="q-h" style="font-size:30px" id="closed-h"></h2>
        <p style="margin:8px 0 0" id="closed-p"></p>
      </section>
      <form class="q-card q-form" id="form" novalidate>
        <div>
          <label class="q-label" for="f-name">your name</label>
          <input class="q-input" id="f-name" name="name" autocomplete="given-name" placeholder="So we know who to call" maxlength="40" required>
        </div>
        <div>
          <label class="q-label" for="f-phone">phone number</label>
          <input class="q-input" id="f-phone" name="phone" type="tel" inputmode="tel" autocomplete="tel" placeholder="012 345 6789" maxlength="16" required>
          <small class="q-hint" id="phone-hint">Fluffed will WhatsApp you on this number when your table is almost ready.</small>
        </div>
        <div>
          <span class="q-label">how many of you?</span>
          <div class="q-pax">
            <button class="q-step" type="button" data-d="-1" aria-label="One less">−</button>
            <output id="f-pax" aria-live="polite">2</output>
            <button class="q-step" type="button" data-d="1" aria-label="One more">+</button>
          </div>
          <div class="q-heads" id="heads"></div>
        </div>
        <p class="q-note" id="late" hidden></p>
        <button class="q-btn is-wide" type="submit">join the queue</button>
        <p class="q-fine">Keep this page open after you join. It updates by itself, and it chimes when it's your turn.</p>
      </form>
      <section class="q-info">
        <p><b>Opening hours</b>${esc(FQ.hours.week(cfg))}</p>
        <p><b>Address</b>${esc(cfg.address)}</p>
        ${cfg.phone ? `<p><b>Phone</b><a href="tel:+6${esc(cfg.phone.replace(/\D/g, ''))}">${esc(cfg.phone)}</a></p>` : ''}
      </section>`);
    $('#where').textContent = '';

    const paint = () => {
      const z = S.sizeFor(pax);
      const line = b.lines.find(l => l.letter === z.letter);
      const s = FQ.hours.state(cfg);
      $('#f-pax').textContent = pax;
      $('#heads').innerHTML = Array.from({ length: Math.min(pax, C.maxPax) }, () => `<img src="${STICKER}" alt="">`).join('') + `<em>table for ${z.label}</em>`;
      $('#st-now').textContent = b.last ? b.last.code : '—';
      $('#st-ahead').textContent = line.waiting;
      $('#st-wait').textContent = line.mins <= 5 ? '<5' : '~' + Math.ceil(line.mins / 5) * 5;
      $('#today').textContent = s.today
        ? `Open today ${FQ.hours.fmt(s.today.o)} to ${FQ.hours.fmt(s.today.c)} · online queue until ${FQ.hours.fmt(s.lastJoin)}`
        : 'Closed today';
      // heads-up when the wait runs close to closing time
      const late = $('#late');
      const ends = s.m + line.mins;
      late.hidden = !(s.today && b.joinable && ends > s.today.c - 30);
      if (!late.hidden) late.textContent = `Heads up: the wait for a table for ${z.label} may run close to our closing time at ${FQ.hours.fmt(s.today.c)}.`;
    };
    paint();
    const can = b.joinable;
    $('#closed').hidden = can;
    $('#form').hidden = !can;
    $('#stats').hidden = !can && !b.waiting;
    if (!can) { const c = closedCopy(b, cfg); $('#closed-h').textContent = c[0]; $('#closed-p').textContent = c[1]; }

    if (!fresh) return;
    const form = $('#form');
    form.addEventListener('click', e => {
      const d = e.target.closest('[data-d]'); if (!d) return;
      pax = Math.max(1, Math.min(C.maxPax, pax + Number(d.dataset.d)));
      S.branch(bid).then(nb => { Object.assign(b, nb); paint(); });
    });
    form.addEventListener('input', e => {
      e.target.classList.remove('is-bad');
      if (e.target.name === 'phone') $('#phone-hint').textContent = 'Fluffed will WhatsApp you on this number when your table is almost ready.';
    });
    form.addEventListener('submit', async e => {
      e.preventDefault();
      const name = $('#f-name'), phone = $('#f-phone');
      let bad = false;
      if (!name.value.trim()) { name.classList.add('is-bad'); bad = true; }
      if (phone.value.replace(/\D/g, '').length < 9) { phone.classList.add('is-bad'); bad = true; }
      if (bad) { (name.classList.contains('is-bad') ? name : phone).focus(); return; }
      FQ.sound.unlock();
      const btn = form.querySelector('[type=submit]'); btn.disabled = true;
      try {
        const res = await S.join(bid, { name: name.value, phone: phone.value, pax });
        my = { id: res.id, token: res.token, branch: bid, startAhead: res.ahead };
        saveMy();
        render();
      } catch (err) {
        btn.disabled = false;
        const m = err.message;
        if (m === 'paused' || m === 'closed') { current = ''; render(); }
        else if (m === 'already') { phone.classList.add('is-bad'); $('#phone-hint').textContent = 'This number is already in the queue here. Check the page you joined on, or ask our team.'; phone.focus(); }
        else alert('Sorry, that did not go through. Please try again.');
      }
    });
  }

  /* ---------- live ticket ---------- */
  function ticketShell(t) {
    return `
      <article class="q-ticket" id="ticket">
        <p class="q-next-band" id="band">you're next! please head back to the café</p>
        <div class="q-ticket-top">
          <p class="q-quiet">Your number at ${esc(t.branch.name)}</p>
          <div class="q-code">${esc(t.code)}</div>
          <p class="q-who">${esc(t.name)} · ${t.pax} ${t.pax === 1 ? 'person' : 'people'}</p>
        </div>
        <div class="q-perf"></div>
        <div class="q-ticket-bottom">
          <h2 class="q-ahead" id="ahead"></h2>
          <div class="q-track" id="track" aria-hidden="true">
            <img class="q-cake" src="../img/cut-rose-lychee.webp" alt="">
            <img class="q-me" src="${STICKER}" alt="">
          </div>
          <div class="q-row">
            <div><span>now calling</span><b id="now">—</b></div>
            <div><span>your wait</span><b id="wait">—</b></div>
          </div>
        </div>
      </article>
      ${PRE}
      <div class="q-after">
        <button class="q-sound" id="sound" type="button" hidden>turn on sound so you hear us call</button>
        <p class="q-fine">Keep this page open. Feel free to wander nearby, we'll ping you here and on WhatsApp.</p>
        <button class="q-link" id="leave" type="button">leave the queue</button>
      </div>`;
  }

  function drawTrack(t) {
    const track = $('#track'); if (!track) return;
    if (t.ahead > (my.startAhead || 0)) { my.startAhead = t.ahead; saveMy(); }
    const start = my.startAhead || 0;
    const p = start ? 1 - t.ahead / start : 1;
    // pixels: [me 76px] ... [others 40px each] ... [cake 54px]
    const W = track.clientWidth, ME = 76, OTHER = 40, CAKE = 54;
    const meX = p * Math.max(0, W - ME - CAKE - 12);
    track.querySelector('.q-me').style.left = meX + 'px';
    const n = Math.min(t.ahead, Math.max(1, Math.floor((W - ME - CAKE) / 34)), 6);
    const others = Array.from(track.querySelectorAll('.q-other'));
    while (others.length > n) others.pop().remove();
    while (others.length < n) {
      const im = document.createElement('img');
      im.className = 'q-other'; im.src = STICKER; im.alt = ''; im.style.left = (W - CAKE - OTHER) + 'px';
      track.appendChild(im); others.push(im);
    }
    const a = meX + ME + 2, z = W - CAKE - OTHER - 4;
    requestAnimationFrame(() => others.forEach((im, i) => { im.style.left = (n === 1 ? (a + z) / 2 : a + (z - a) * i / (n - 1)) + 'px'; }));
  }
  addEventListener('resize', () => { if (current.startsWith('ticket:')) render(); });

  function confetti() {
    const host = $('.q-call'); if (!host) return;
    const colours = ['#79b6e1', '#eb9ac2', '#fbf5e8', '#f1e7cf'];
    for (let i = 0; i < 36; i++) {
      const c = document.createElement('i');
      c.className = 'q-confetti';
      c.style.left = Math.random() * 100 + '%';
      c.style.background = colours[i % colours.length];
      c.style.animationDuration = (1.8 + Math.random() * 1.6) + 's';
      c.style.animationDelay = (Math.random() * 0.5) + 's';
      host.appendChild(c);
      setTimeout(() => c.remove(), 4200);
    }
  }

  function callOverlay(t) {
    let el = $('.q-call');
    if (!el) {
      el = document.createElement('section');
      el.className = 'q-call'; el.setAttribute('role', 'alertdialog'); el.setAttribute('aria-label', 'Your table is ready');
      document.body.appendChild(el);
    }
    el.innerHTML = `
      <div class="q-sun"><img class="q-jump" src="${STICKER}" alt=""></div>
      <h1 class="q-h">${t.calls > 1 ? 'we\'re calling you again!' : 'it\'s your turn!'}</h1>
      <div class="q-code">${esc(t.code)}</div>
      <p>Please come to the counter at ${esc(t.branch.name)} and show this number.</p>
      ${preView && preView.pay === 'paid' && ['waiting', 'kitchen', 'ready'].includes(preView.stage)
        ? `<p class="q-pre-line">Your pre-order #${preView.n} ${preView.stage === 'ready' ? 'is ready for your table' : 'is being made now'}.</p>` : ''}
      ${t.holdUntil ? `<p class="q-hold">We'll hold your table until <b>${esc(FQ.clock(t.holdUntil))}</b>.</p>` : ''}
      ${t.ackAt ? '<p class="q-done">see you in a minute</p>' : '<button class="q-btn is-cream" id="ack" type="button">i\'m on my way</button>'}
      <button class="q-link" id="leave2" type="button" style="color:var(--cream)">can't make it? leave the queue</button>`;
    const ack = $('#ack');
    if (ack) ack.addEventListener('click', () => { FQ.sound.unlock(); S.ack(my.id, my.token).then(render); });
    $('#leave2').addEventListener('click', leave);
  }
  const closeOverlay = () => { const el = $('.q-call'); if (el) el.remove(); };

  async function leave() {
    if (!confirm('Leave the queue? You will lose your place.')) return;
    await S.leave(my.id, my.token);
    render();
  }

  function endView(t) {
    closeOverlay();
    document.title = { seated: 'Enjoy', skipped: 'We missed you', cancelled: 'You left the queue' }[t.status] + ' · Fluffed';
    const copy = {
      seated: ['enjoy, ' + t.name.toLowerCase() + '.', 'Your table is ready. Have a lovely time at Fluffed.'],
      skipped: ['we missed you', t.autoDone
        ? `Your table was ready and we held it for ${C.queue.holdMins} minutes, so ${t.code} has been released. If you're still nearby, join again or talk to our team at the counter.`
        : `We called ${t.code} but couldn't find you. If you're still nearby, join again or talk to our team at the counter.`],
      cancelled: ['you\'ve left the queue', 'No worries. Join again whenever you\'re ready.']
    }[t.status];
    mount('end:' + t.status + t.id, `
      <section class="q-card q-end">
        <img src="${STICKER}" alt="">
        <h1 class="q-h">${esc(copy[0])}</h1>
        <p>${esc(copy[1])}</p>
        ${t.status === 'seated' ? '<a class="q-btn" href="../">see our cakes</a>' : '<button class="q-btn" id="again" type="button">join again</button>'}
      </section>
      ${PRE}`);
    paintPre(t).catch(e => console.warn('pre-order', e));
    const again = $('#again');
    if (again) again.addEventListener('click', () => { const bid = my.branch; my = null; saveMy(); history.replaceState(null, '', '?b=' + bid); render(); });
  }

  async function ticket(t) {
    if (['seated', 'skipped', 'cancelled'].includes(t.status)) { stopRepeat(); return endView(t); }
    const fresh = mount('ticket:' + t.id, ticketShell(t));
    $('#where').textContent = '';
    if (fresh) {
      $('#leave').addEventListener('click', leave);
      $('#pre-open').addEventListener('click', () => openShop(t));
      $('#sound').addEventListener('click', () => { FQ.sound.unlock(); FQ.sound.chime('soft'); $('#sound').hidden = FQ.sound.on(); });
      seen = { status: t.status, ahead: t.ahead, calls: t.calls, hot: false };
    }
    $('#sound').hidden = FQ.sound.on();
    // "hot" = almost ready (estimated wait down to nearMins) or next in line: time to head back
    const hot = t.status === 'waiting' && (t.ahead === 0 || !!t.near);

    const aheadEl = $('#ahead');
    const txt = t.ahead === 0 ? 'you\'re next' : `<b>${t.ahead}</b> ${t.ahead === 1 ? 'group' : 'groups'} ahead of you`;
    if (aheadEl.innerHTML !== txt) {
      aheadEl.innerHTML = txt;
      const b = aheadEl.querySelector('b'); if (b && !fresh) b.classList.add('is-pop');
    }
    $('#now').textContent = t.nowCalling || 'not yet';
    $('#wait').textContent = t.ahead === 0 ? 'any minute' : FQ.aboutMins(t.mins);
    $('#band').textContent = t.ahead === 0 ? 'you\'re next! please head back to the café' : 'almost ready! please head back to the café';
    $('#ticket').classList.toggle('is-next', hot);
    drawTrack(t);
    await paintPre(t).catch(e => console.warn('pre-order', e));

    // what changed since last time
    if ((hot && !seen.hot && !fresh) || (t.status === 'waiting' && t.ahead === 0 && seen.ahead !== 0 && !fresh)) { FQ.sound.chime('soft'); FQ.buzz(200); }
    if (t.status === 'called') {
      const newCall = seen.status !== 'called' || t.calls !== seen.calls;
      callOverlay(t);
      document.title = 'Your turn · ' + t.code;
      if (newCall) { FQ.sound.chime('call'); FQ.buzz([300, 120, 300, 120, 600]); confetti(); }
      if (!t.ackAt) startRepeat(); else stopRepeat();
    } else {
      closeOverlay(); stopRepeat();
      document.title = t.ahead === 0 ? 'You\'re next · ' + t.code : hot ? 'Almost ready · ' + t.code : t.code + ' · ' + t.ahead + ' ahead · Fluffed';
    }
    seen = { status: t.status, ahead: t.ahead, calls: t.calls, hot };
  }

  function startRepeat() {
    if (repeat) return;
    let n = 0;
    repeat = setInterval(() => { if (++n > 6) return stopRepeat(); FQ.sound.chime('call'); FQ.buzz([300, 120, 300]); }, 25000);
  }
  function stopRepeat() { if (repeat) { clearInterval(repeat); repeat = null; } }

  /* ---------- pre-order (menu, cart and payment live in o-shop.js) ---------- */
  const PRE = `
      <div class="o-pre" id="pre" hidden>
        <div id="pre-order"></div>
        <section class="q-card o-invite" id="pre-invite" hidden>
          <div class="o-invite-pics" aria-hidden="true">
            <img src="../img/cut-onde-onde.webp" alt=""><img src="../img/cut-dubai-chocolate.webp" alt=""><img src="../img/cut-rose-lychee.webp" alt="">
          </div>
          <h2 class="q-h">hungry already?</h2>
          <p>Order your cakes and food now. We start making them when your table is called, so they're fresh when you sit down.</p>
          <button class="q-btn is-wide" id="pre-open" type="button">see the menu</button>
        </section>
      </div>`;
  let preView = null, follow = null;

  function preFollow() {
    const host = $('#pre-order');
    if (!host) return null;
    if (follow && follow.host === host) return follow;
    follow = FO.follow(host, () => (my && my.order ? { id: my.order.id, token: my.order.token, branch: my.branch } : null), {
      back: payBack(),
      forget: () => { if (my && my.order) { delete my.order; saveMy(); } },
      onChange: v => { if (v.stage === 'kitchen' || v.stage === 'ready') { FQ.sound.chime('soft'); FQ.buzz(120); } }
    });
    return follow;
  }
  // where HitPay sends the customer back to: this page, which then checks the payment
  const payBack = () => C.publicBase + '?b=' + encodeURIComponent(my.branch) + '&paid=1';

  async function paintPre(t) {
    const box = $('#pre');
    if (!box || !window.FO || !FO.ready() || !my) return;
    const meta = await FO.menu(my.branch).catch(() => null);
    const inv = $('#pre-invite');
    preView = my.order ? await preFollow().paint() : null;
    if (!preView) { const f = $('#pre-order'); if (f) f.innerHTML = ''; }
    // invite to pre-order: while waiting or just called, if ordering is on for this branch
    const invite = !preView && inv && FO.enabled(meta) && ['waiting', 'called'].includes(t.status) && !(meta.window && meta.window.paused);
    if (inv) inv.hidden = !invite;
    box.hidden = !preView && !invite;
  }

  function openShop(t) {
    FQ.sound.unlock();
    const sh = FO.sheet(`
      <header class="o-sh-top is-sticky">
        <div><p class="q-quiet">${esc(t.branch.name)}</p><h2 class="q-h">order ahead</h2></div>
        <button class="o-x" type="button" data-close aria-label="Close">×</button>
      </header>
      <p class="o-lead">Pay now and it's made when your table is called. Leave the queue before then and you get your money back.</p>
      <div id="shop"><p class="q-fine">Loading the menu…</p></div>`, { full: true, label: 'Menu' });
    FO.menu(my.branch).then(meta => {
      FO.shop($('#shop', sh.el), {
        branch: my.branch, source: 'queue', meta, ticket: { id: my.id, token: my.token }, back: payBack(),
        onCreated: ref => { my.order = { id: ref.id, token: ref.token }; saveMy(); },
        onPaid: () => { sh.close(); FQ.sound.chime('soft'); render(); }
      });
    }).catch(e => { $('#shop', sh.el).innerHTML = `<p class="o-err">${esc(FO.say(e))}</p>`; });
  }

  /* ---------- router ---------- */
  async function render() {
    if (my) {
      try { return ticket(await S.ticket(my.id, my.token)); }
      catch (e) {
        // only forget the ticket when the queue says it is gone; a bad connection just retries
        if (e.message !== 'gone') throw e;
        my = null; saveMy();
      }
    }
    const bid = branchId();
    return bid ? join(bid) : picker();
  }

  FQ.live(render, 15000);
  FQ.previewTools(() => (my && my.branch) || branchId() || C.branches[0].id, [
    { label: 'open staff screen', href: 'staff.html?b=' + (branchId() || C.branches[0].id) },
    { label: 'open TV screen', href: 'screen.html?b=' + (branchId() || C.branches[0].id) },
    { label: 'open QR poster', href: 'poster.html?b=' + (branchId() || C.branches[0].id) }
  ]);
})();
