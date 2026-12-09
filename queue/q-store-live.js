/* Fluffed queue: LIVE data layer (Supabase).
   Loaded after q-store.js. When FQ.config.backend has a url and key it replaces the preview
   store with one that talks to the database; otherwise it does nothing and the preview runs.
   Every screen only calls FQ.store, so the screens are the same in both modes.

   Calls go to the public.fq_* database functions (see queue-db/schema.sql).
   Live updates arrive over Supabase Realtime on the channel "fq-<branch>"; if that drops,
   the screens fall back to refreshing on a timer. */
(function () {
  const C = FQ.config, B = C.backend || {};
  if (!B.url || !B.key) return;

  const preview = FQ.store;
  const base = B.url.replace(/\/+$/, '');
  const headers = { 'Content-Type': 'application/json', apikey: B.key };
  if (/^eyJ/.test(B.key)) headers.Authorization = 'Bearer ' + B.key; // older JWT-style keys
  const SESSION = 'fq-staff';
  const KNOWN = ['no-branch', 'paused', 'closed', 'already', 'bad-input', 'busy', 'gone', 'auth', 'pin', 'locked', 'bad-action',
    'empty', 'menu-changed', 'sold-out', 'bad-time', 'not-ready', // these four come from the orders functions
    'no-stations', 'too-many', 'not-found',                         // these from the printer ones
    'weak', 'taken', 'invite', 'owner-only', 'last-owner', 'branch', 'staff', 'no-pin'];          // and these from the dashboard
  const listeners = new Set();

  /* ---------- calls ---------- */
  async function rpc(fn, args) {
    let r;
    try {
      r = await fetch(base + '/rest/v1/rpc/' + fn, { method: 'POST', headers, body: JSON.stringify(args || {}), cache: 'no-store' });
    } catch (e) { throw new Error('offline'); }
    const body = await r.json().catch(() => null);
    if (!r.ok) {
      const m = body && body.message;
      const err = new Error(KNOWN.includes(m) ? m : 'server');
      if (err.message === 'server') console.warn('queue:', fn, r.status, body);
      if (err.message === 'auth' && !/^fo_admin_/.test(fn)) signedOut();   // the dashboard has its own sign-in
      throw err;
    }
    if (body && body.error) throw new Error(body.error);
    return body;
  }

  const token = () => { try { return (JSON.parse(localStorage.getItem(SESSION)) || {}).token || ''; } catch (e) { return ''; } };
  function signedOut() {
    if (!localStorage.getItem(SESSION)) return;
    localStorage.removeItem(SESSION);
    if (/staff\.html$/.test(location.pathname)) location.reload();
  }

  /* ---------- live updates ---------- */
  let emitTimer = null;
  function emit(msg) { listeners.forEach(fn => { try { fn(msg); } catch (e) { console.error(e); } }); }
  // spread the refreshes a little so every phone does not hit the database in the same instant
  function emitSoon(msg) {
    if (emitTimer) return;
    emitTimer = setTimeout(() => { emitTimer = null; emit(Object.assign({ at: Date.now() }, msg)); }, 120 + Math.random() * 380);
  }

  const topics = new Map(); // branch id -> last time a screen asked about it
  let ws = null, up = false, ref = 0, beat = null, retry = 1000;

  function send(topic, event, payload) {
    if (ws && ws.readyState === 1) ws.send(JSON.stringify({ topic, event, payload, ref: String(++ref) }));
  }
  const join = bid => send('realtime:fq-' + bid, 'phx_join', { config: { broadcast: { self: false, ack: false }, presence: { key: '' }, private: false } });
  const leave = bid => send('realtime:fq-' + bid, 'phx_leave', {});

  function connect() {
    if (ws || !('WebSocket' in window) || !topics.size) return;
    try {
      ws = new WebSocket(base.replace(/^http/, 'ws') + '/realtime/v1/websocket?apikey=' + encodeURIComponent(B.key) + '&vsn=1.0.0');
    } catch (e) { ws = null; return; }
    ws.onopen = () => {
      up = true; retry = 1000;
      topics.forEach((_, bid) => join(bid));
      clearInterval(beat);
      beat = setInterval(() => { send('phoenix', 'heartbeat', {}); prune(); }, 25000);
      emitSoon({ type: 'sync' });
    };
    ws.onmessage = e => {
      let m; try { m = JSON.parse(e.data); } catch (x) { return; }
      if (m.event === 'broadcast' && m.payload) emitSoon(m.payload.payload || { type: 'change' });
    };
    ws.onclose = () => {
      up = false; ws = null; clearInterval(beat);
      if (topics.size) { setTimeout(connect, retry); retry = Math.min(retry * 2, 30000); }
    };
    ws.onerror = () => { try { ws.close(); } catch (e) { /* already closed */ } };
  }

  // listen to a branch while a screen keeps asking about it; drop it a while after it stops
  function want(bid) {
    if (!bid) return;
    const isNew = !topics.has(bid);
    topics.set(bid, Date.now());
    if (!isNew) return;
    if (up) join(bid); else connect();
  }
  function prune() {
    const cut = Date.now() - 90000;
    topics.forEach((t, bid) => { if (t < cut) { topics.delete(bid); leave(bid); } });
  }

  // no socket: refresh a little faster than the screens' own timers
  setInterval(() => { if (!up && topics.size && document.visibilityState === 'visible') emitSoon({ type: 'sync' }); }, 8000);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible') return;
    connect();
    emitSoon({ type: 'sync' });
  });

  /* ---------- shape the answers like the preview store ---------- */
  const label = l => (C.sizes.find(z => z.letter === l) || {}).label;
  function summary(s) {
    const cfg = preview.branchCfg(s.id);
    return Object.assign({ name: cfg.name, area: cfg.area, address: cfg.address }, s, {
      paused: !s.open,
      phase: FQ.hours.state(cfg).phase,
      lines: (s.lines || []).map(l => Object.assign({ label: label(l.letter) }, l))
    });
  }
  const done = type => r => { emit({ type, at: Date.now() }); return r; };

  FQ.store = {
    mode: 'live',
    sizeFor: preview.sizeFor,
    branchCfg: preview.branchCfg,

    async branches() {
      const list = await rpc('fq_branches');
      const by = {}; list.forEach(s => { by[s.id] = s; });
      return C.branches.filter(b => by[b.id]).map(b => summary(by[b.id]));
    },
    async branch(id) {
      if (!preview.branchCfg(id)) throw new Error('no-branch');
      want(id);
      return summary(await rpc('fq_branch', { p_branch: id }));
    },

    join(bid, d) {
      want(bid);
      return rpc('fq_join', { p_branch: bid, p_name: d.name || '', p_phone: d.phone || '', p_pax: d.pax }).then(done('join'));
    },
    async ticket(id, tok) {
      const t = await rpc('fq_ticket', { p_id: String(id), p_token: String(tok) });
      want(t.branch.id);
      return t;
    },
    ack(id, tok) { return rpc('fq_ack', { p_id: String(id), p_token: String(tok) }).then(done('ack')); },
    leave(id, tok) { return rpc('fq_leave', { p_id: String(id), p_token: String(tok) }).then(done('leave')); },

    // staff (the session token from sign-in is kept in localStorage "fq-staff" by the staff screen)
    async signIn(bid, pin) {
      const r = await rpc('fq_sign_in', { p_branch: bid, p_pin: String(pin) });
      return { branch: r.branch, token: r.token, name: r.name || '' };
    },
    list(bid) { want(bid); return rpc('fq_list', { p_session: token() }); },
    act(bid, id, action) { return rpc('fq_act', { p_session: token(), p_id: String(id), p_action: action }).then(done(action)); },
    walkIn(bid, d) {
      return rpc('fq_walk_in', { p_session: token(), p_name: d.name || '', p_phone: d.phone || '', p_pax: d.pax }).then(done('join'));
    },
    setOpen(bid, open) { return rpc('fq_set_open', { p_session: token(), p_open: !!open }).then(done('open')); },

    subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); },

    // used by the ordering screens (o-*.js): the same calls, channel and staff session
    rpc, want, token,
    // Supabase Edge Functions (payments). Answers {error} instead of throwing on a known problem.
    async fn(name, body) {
      let r;
      try {
        r = await fetch(base + '/functions/v1/' + name, { method: 'POST', headers, body: JSON.stringify(body || {}), cache: 'no-store' });
      } catch (e) { throw new Error('offline'); }
      const out = await r.json().catch(() => null);
      if (r.status === 404) throw new Error('not-ready');
      if (!out) throw new Error('server');
      if (out.error) throw new Error(KNOWN.includes(out.error) ? out.error : 'server');
      return out;
    }
  };
})();
