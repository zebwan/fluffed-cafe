/* Fluffed queue: small helpers shared by the queue screens. */
(function () {
  const C = FQ.config;

  FQ.esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  FQ.param = k => new URLSearchParams(location.search).get(k);
  FQ.$ = (sel, root) => (root || document).querySelector(sel);
  FQ.$$ = (sel, root) => Array.from((root || document).querySelectorAll(sel));

  // "about 15 min", rounded up to 5 so it never promises too much
  FQ.aboutMins = m => (m <= 5 ? 'under 5 min' : 'about ' + Math.ceil(m / 5) * 5 + ' min');
  FQ.ago = t => {
    const m = Math.floor((Date.now() - t) / 60000);
    return m < 1 ? 'just now' : m === 1 ? '1 min' : m < 60 ? m + ' min' : Math.floor(m / 60) + ' h ' + (m % 60) + ' min';
  };
  FQ.clock = ms => new Intl.DateTimeFormat('en-MY', { timeZone: C.timezone, hour: 'numeric', minute: '2-digit' }).format(ms ? new Date(ms) : new Date()).toLowerCase();

  /* Opening hours (café local time). Phases for the online queue:
     before = not open yet, open = taking names, last = still open but past the last online
     join time, after = closed for the day. */
  FQ.hours = (function () {
    const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
    const LONG = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
    const toM = s => { const p = s.split(':').map(Number); return p[0] * 60 + p[1]; };
    const fmt = m => {
      const h = Math.floor(m / 60) % 24, mm = m % 60;
      return (((h + 11) % 12) + 1) + (mm ? ':' + String(mm).padStart(2, '0') : '') + (h < 12 ? ' am' : ' pm');
    };
    const now = () => {
      const o = {};
      new Intl.DateTimeFormat('en-GB', { timeZone: C.timezone, weekday: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
        .formatToParts(new Date()).forEach(p => { o[p.type] = p.value; });
      return { dow: DAYS.indexOf(o.weekday), m: Number(o.hour) * 60 + Number(o.minute) };
    };
    const day = (cfg, dow) => { const d = cfg.hours && cfg.hours[dow]; return d ? { o: toM(d[0]), c: toM(d[1]) } : null; };
    const rule = (cfg, k) => (cfg[k] != null ? cfg[k] : C.queue[k]);

    function state(cfg) {
      const n = now(), t = day(cfg, n.dow);
      const early = rule(cfg, 'earlyJoinMins'), last = rule(cfg, 'lastJoinMins');
      let phase;
      if (!t || n.m >= t.c) phase = 'after';
      else if (n.m < t.o - early) phase = 'before';
      else if (n.m >= t.c - last) phase = 'last';
      else phase = 'open';
      let next = null;
      if (phase === 'after') {
        for (let i = 1; i <= 7; i++) { const d = day(cfg, (n.dow + i) % 7); if (d) { next = { days: i, dow: (n.dow + i) % 7, at: d.o }; break; } }
      }
      return { phase, joinable: phase === 'open', today: t, lastJoin: t ? t.c - last : null, next, m: n.m, dow: n.dow };
    }

    // one short line for a pill: "open until 10:30 pm", "opens at 12:30 pm", ...
    function line(cfg) {
      const s = state(cfg);
      if (s.phase === 'open') return 'open until ' + fmt(s.today.c);
      if (s.phase === 'before') return 'opens at ' + fmt(s.today.o);
      if (s.phase === 'last') return 'open until ' + fmt(s.today.c);
      if (!s.next) return 'closed';
      return 'opens ' + (s.next.days === 1 ? 'tomorrow ' : LONG[s.next.dow] + ' ') + fmt(s.next.at);
    }

    // the week in plain words: "Daily, 12:30 pm to 10:30 pm" or grouped runs of days
    function week(cfg) {
      const txt = d => (cfg.hours[d] ? fmt(toM(cfg.hours[d][0])) + ' to ' + fmt(toM(cfg.hours[d][1])) : 'closed');
      const order = [1, 2, 3, 4, 5, 6, 0];
      const runs = [];
      order.forEach(d => { const t = txt(d); const r = runs[runs.length - 1]; if (r && r.t === t) r.days.push(d); else runs.push({ t, days: [d] }); });
      if (runs.length === 1) return 'Daily, ' + runs[0].t;
      return runs.map(r => {
        const a = DAYS[r.days[0]], b = DAYS[r.days[r.days.length - 1]];
        return (r.days.length === 1 ? a : r.days.length === 2 ? a + ' and ' + b : a + ' to ' + b) + ', ' + r.t;
      }).join(' · ');
    }

    return { state, line, week, fmt, toM, now, day };
  })();

  // Malaysian number -> wa.me format (012-345 6789 -> 60123456789)
  FQ.waNumber = p => {
    let d = String(p || '').replace(/\D/g, '');
    if (d.startsWith('0')) d = '6' + d;
    if (d.startsWith('1') && d.length <= 10) d = '60' + d;
    return d;
  };
  FQ.waLink = (phone, text) => 'https://wa.me/' + FQ.waNumber(phone) + '?text=' + encodeURIComponent(text);
  FQ.maskPhone = p => { const d = String(p || '').replace(/\D/g, ''); return d.length < 7 ? (p || '') : d.slice(0, 3) + ' ••• ' + d.slice(-4); };

  // wordmark (inline so it takes the text colour)
  let markP = null, cloudP = null;
  FQ.logo = () => {
    markP = markP || fetch('../img/wordmark.svg').then(r => r.text()).catch(() => 'fluffed');
    markP.then(svg => FQ.$$('[data-logo]').forEach(el => { if (!el.dataset.done) { el.innerHTML = svg; el.dataset.done = 1; } }));
    // Fluffle: the name of the cafe's in-house system (staff app, dashboard). Customers only see Fluffed.
    if (!FQ.$('[data-fluffle]')) return;
    cloudP = cloudP || fetch('../img/cloud.svg').then(r => r.text()).catch(() => '');
    cloudP.then(svg => FQ.$$('[data-fluffle]').forEach(el => {
      if (el.dataset.done) return;
      // data-fluffle="hq": Fluffle HQ, the owners' back office (admin.html)
      el.innerHTML = `<i aria-hidden="true">${svg}</i><b>fluffle</b>` + (el.dataset.fluffle === 'hq' ? '<em>HQ</em>' : '');
      if (el.dataset.fluffle === 'hq') el.setAttribute('aria-label', 'Fluffle HQ');
      el.dataset.done = 1;
    }));
  };

  // refresh: the round-arrow button in the Fluffle top bars (the installed app has no browser refresh)
  FQ.refreshBtn = () => '<button class="q-refresh" type="button" data-refresh aria-label="Refresh" title="Refresh">'
    + '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M21 12a9 9 0 1 1-9-9c2.52 0 4.93 1 6.74 2.74L21 8"/><path d="M21 3v5h-5"/></svg></button>';
  document.addEventListener('click', e => {
    const b = e.target.closest && e.target.closest('[data-refresh]');
    if (!b || b.classList.contains('is-going')) return;
    b.classList.add('is-going');
    setTimeout(() => location.reload(), 450);
  });

  // sound: a soft two-note chime made in the browser (no audio files to load)
  let ac = null;
  FQ.sound = {
    unlock() {
      try {
        ac = ac || new (window.AudioContext || window.webkitAudioContext)();
        if (ac.state === 'suspended') ac.resume();
      } catch (e) { ac = null; }
      return FQ.sound.on();
    },
    on: () => !!ac && ac.state === 'running',
    chime(kind) {
      if (!FQ.sound.on()) return;
      const notes = kind === 'call' ? [784, 988, 1319] : kind === 'soft' ? [659, 880] : [880];
      const t0 = ac.currentTime + 0.02;
      notes.forEach((f, i) => {
        const o = ac.createOscillator(), g = ac.createGain();
        o.type = 'sine'; o.frequency.value = f;
        const t = t0 + i * 0.18;
        g.gain.setValueAtTime(0.0001, t);
        g.gain.exponentialRampToValueAtTime(kind === 'call' ? 0.5 : 0.25, t + 0.02);
        g.gain.exponentialRampToValueAtTime(0.0001, t + 0.9);
        o.connect(g).connect(ac.destination); o.start(t); o.stop(t + 1);
      });
    }
  };
  FQ.buzz = pattern => {
    const ua = navigator.userActivation;
    if (!navigator.vibrate || (ua && !ua.hasBeenActive)) return;
    try { navigator.vibrate(pattern); } catch (e) { /* not supported */ }
  };

  // keep the screen awake (staff tablet, TV)
  let lock = null;
  FQ.stayAwake = async () => {
    try { if ('wakeLock' in navigator && !lock) { lock = await navigator.wakeLock.request('screen'); lock.addEventListener('release', () => { lock = null; }); } } catch (e) { /* not allowed */ }
  };
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && FQ._wantAwake) FQ.stayAwake(); });

  // a small "reconnecting" note while the queue cannot be reached (live mode only)
  FQ.net = ok => {
    let el = document.querySelector('.q-net');
    if (ok && !el) return;
    if (!el) {
      el = document.createElement('p');
      el.className = 'q-net'; el.setAttribute('role', 'status');
      el.textContent = 'reconnecting to the queue…';
      document.body.appendChild(el);
    }
    el.classList.toggle('is-on', !ok);
  };

  // re-render on every data change, plus a slow tick so "waited 12 min" stays fresh
  FQ.live = (render, ms) => {
    let busy = false, again = false;
    const run = async () => {
      if (busy) { again = true; return; }
      busy = true;
      try { await render(); FQ.net(true); } catch (e) { console.error(e); FQ.net(!/^(offline|server)$/.test(e.message)); }
      busy = false;
      if (again) { again = false; run(); }
    };
    FQ.store.subscribe(run);
    setInterval(run, ms || 20000);
    run();
    return run;
  };

  // Preview tools: only exist while the preview store is in use.
  FQ.previewTools = (bid, links) => {
    if (FQ.store.mode !== 'preview' || document.querySelector('.q-pv')) return;
    const el = document.createElement('div');
    el.className = 'q-pv';
    el.innerHTML = `
      <button class="q-pv-tab" type="button" aria-expanded="false">preview tools</button>
      <div class="q-pv-panel" hidden>
        <p>This is a preview. The queue lives in this browser only, so open the other screens in new tabs on the same device.</p>
        ${(links || []).map(l => `<a href="${l.href}" target="_blank" rel="noopener">${FQ.esc(l.label)}</a>`).join('')}
        <button type="button" data-pv="seed">add 5 sample groups</button>
        <button type="button" data-pv="reset">clear today's queue</button>
      </div>`;
    document.body.appendChild(el);
    const tab = el.querySelector('.q-pv-tab'), panel = el.querySelector('.q-pv-panel');
    tab.addEventListener('click', () => { panel.hidden = !panel.hidden; tab.setAttribute('aria-expanded', String(!panel.hidden)); });
    el.addEventListener('click', e => {
      const b = e.target.closest('[data-pv]'); if (!b) return;
      const id = typeof bid === 'function' ? bid() : bid;
      if (b.dataset.pv === 'seed') FQ.store.seed(id, 5);
      if (b.dataset.pv === 'reset' && confirm('Clear today\'s queue for this branch?')) FQ.store.reset(id);
    });
  };

  document.addEventListener('DOMContentLoaded', FQ.logo);
})();
