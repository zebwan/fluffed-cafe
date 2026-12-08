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
  FQ.clock = () => new Intl.DateTimeFormat('en-MY', { timeZone: C.timezone, hour: 'numeric', minute: '2-digit' }).format(new Date()).toLowerCase();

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
  let markP = null;
  FQ.logo = () => {
    markP = markP || fetch('../img/wordmark.svg').then(r => r.text()).catch(() => 'fluffed');
    markP.then(svg => FQ.$$('[data-logo]').forEach(el => { if (!el.dataset.done) { el.innerHTML = svg; el.dataset.done = 1; } }));
  };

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

  // re-render on every data change, plus a slow tick so "waited 12 min" stays fresh
  FQ.live = (render, ms) => {
    let busy = false, again = false;
    const run = async () => {
      if (busy) { again = true; return; }
      busy = true;
      try { await render(); } catch (e) { console.error(e); }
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
