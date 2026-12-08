/* Fluffed queue: data layer.
   This is the PREVIEW store: everything lives in this browser's localStorage and is shared
   between open tabs, so the customer page, the staff board and the TV screen can be tried
   side by side on one computer or one phone.
   The live version swaps this file for one that talks to the real database; every screen
   only calls the functions below, so nothing else changes. */
(function () {
  const C = FQ.config;
  const KEY = 'fq-demo-v1';
  const bc = 'BroadcastChannel' in window ? new BroadcastChannel('fq-demo') : null;
  const listeners = new Set();

  const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: C.timezone }).format(new Date());
  const rid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
  const freshBranch = () => ({ open: true, day: today(), seq: { A: 0, B: 0, C: 0 }, tickets: [] });

  function read() {
    let s = null;
    try { s = JSON.parse(localStorage.getItem(KEY)); } catch (e) { /* corrupt: start again */ }
    if (!s || s.v !== 1) s = { v: 1, branches: {} };
    let changed = false;
    C.branches.forEach(b => {
      if (!s.branches[b.id]) s.branches[b.id] = freshBranch();
      const st = s.branches[b.id];
      if (st.day !== today()) { st.day = today(); st.seq = { A: 0, B: 0, C: 0 }; st.tickets = []; }
      if (tick(st)) changed = true;
    });
    if (changed) write(s, { type: 'tick' });
    return s;
  }

  /* The clock rules (the database runs the same ones every minute):
     a called table nobody came for is released holdMins after the first call, and a waiting
     group whose estimated wait drops to nearMins is marked "almost ready". */
  const Q = () => C.queue;
  function tick(st) {
    let changed = false;
    const now = Date.now();
    st.tickets.forEach(t => {
      if (t.status === 'called' && t.holdFrom && now - t.holdFrom > Q().holdMins * 60000) {
        setStatus(t, 'skipped'); t.autoDone = true; changed = true;
      }
    });
    st.tickets.forEach(t => {
      if (t.status === 'waiting' && !t.nearAt && estimate(st, t).mins <= Q().nearMins) { t.nearAt = now; changed = true; }
    });
    return changed;
  }
  function estimate(st, t) {
    const ahead = st.tickets.filter(x => x.letter === t.letter && x.status === 'waiting' && x.n < t.n).length;
    return { ahead, mins: Math.round(perGroup(st, t.letter) * ahead) };
  }
  const holdUntil = t => (t.holdFrom ? t.holdFrom + Q().holdMins * 60000 : null);
  function write(s, ev) {
    localStorage.setItem(KEY, JSON.stringify(s));
    const msg = Object.assign({ at: Date.now() }, ev);
    if (bc) bc.postMessage(msg);
    emit(msg);
  }
  function emit(msg) { listeners.forEach(fn => { try { fn(msg); } catch (e) { console.error(e); } }); }
  if (bc) bc.onmessage = e => emit(e.data);
  addEventListener('storage', e => { if (e.key === KEY) emit({ type: 'sync', at: Date.now() }); });

  const sizeFor = pax => C.sizes.find(z => pax >= z.min && pax <= z.max) || C.sizes[C.sizes.length - 1];
  const branchCfg = id => C.branches.find(b => b.id === id);

  // Minutes per group for one table size: the median gap between today's calls, else the starting guess.
  function perGroup(st, letter) {
    const calls = st.tickets.filter(t => t.letter === letter && t.firstCalledAt).map(t => t.firstCalledAt).sort((a, b) => a - b);
    const gaps = [];
    for (let i = Math.max(1, calls.length - 6); i < calls.length; i++) gaps.push((calls[i] - calls[i - 1]) / 60000);
    if (gaps.length < 2) return sizeFor(C.sizes.find(z => z.letter === letter).min).mins;
    gaps.sort((a, b) => a - b);
    return Math.min(25, Math.max(3, gaps[Math.floor(gaps.length / 2)]));
  }
  const waitingIn = (st, letter) => st.tickets.filter(t => t.letter === letter && t.status === 'waiting');

  function summary(id, st) {
    const cfg = branchCfg(id);
    const lines = C.sizes.map(z => {
      const n = waitingIn(st, z.letter).length;
      return { letter: z.letter, label: z.label, waiting: n, mins: Math.round(perGroup(st, z.letter) * n) };
    });
    const called = st.tickets.filter(t => t.status === 'called').sort((a, b) => b.calledAt - a.calledAt);
    const lastCalled = st.tickets.filter(t => t.calledAt).sort((a, b) => b.calledAt - a.calledAt)[0];
    const hs = FQ.hours.state(cfg);
    return {
      id, name: cfg.name, area: cfg.area, address: cfg.address,
      open: st.open, paused: !st.open, phase: hs.phase, joinable: st.open && hs.joinable,
      lines,
      waiting: lines.reduce((n, l) => n + l.waiting, 0),
      calling: called.map(t => ({ code: t.code, calls: t.calls, calledAt: t.calledAt })),
      last: lastCalled ? { code: lastCalled.code, calls: lastCalled.calls, calledAt: lastCalled.calledAt } : null
    };
  }

  function findTicket(s, id, token) {
    for (const bid in s.branches) {
      const t = s.branches[bid].tickets.find(x => x.id === id);
      if (t && (token === undefined || t.token === token)) return { st: s.branches[bid], bid, t };
    }
    return null;
  }

  function view(bid, st, t) {
    const ahead = estimate(st, t).ahead;
    const inLine = st.tickets.filter(x => x.letter === t.letter && x.calledAt).sort((a, b) => b.calledAt - a.calledAt)[0];
    return {
      id: t.id, code: t.code, letter: t.letter, name: t.name, pax: t.pax, status: t.status,
      calls: t.calls, calledAt: t.calledAt, ackAt: t.ackAt, joinedAt: t.joinedAt,
      ahead, mins: Math.round(perGroup(st, t.letter) * ahead),
      near: !!t.nearAt && !t.nearQuiet, holdUntil: holdUntil(t), autoDone: !!t.autoDone,
      nowCalling: inLine ? inLine.code : null,
      branch: { id: bid, name: branchCfg(bid).name }
    };
  }

  function addTicket(s, bid, data, source) {
    const st = s.branches[bid];
    const z = sizeFor(data.pax);
    st.seq[z.letter] += 1;
    const t = {
      id: rid(), token: rid(), letter: z.letter, n: st.seq[z.letter],
      code: z.letter + String(st.seq[z.letter]).padStart(3, '0'),
      name: (data.name || '').trim() || 'Walk-in', phone: (data.phone || '').trim(), pax: data.pax,
      status: 'waiting', source, joinedAt: Date.now(), calls: 0
    };
    st.tickets.push(t);
    // already a short wait when they join: no "almost ready" message needed
    if (estimate(st, t).mins <= Q().nearMins) { t.nearAt = Date.now(); t.nearQuiet = true; }
    return t;
  }

  function setStatus(t, status) { t.prev = { status: t.status, calledAt: t.calledAt }; t.status = status; t.doneAt = Date.now(); }

  const ok = v => Promise.resolve(v);
  const fail = msg => Promise.reject(new Error(msg));

  FQ.store = {
    mode: 'preview',
    sizeFor,
    branchCfg,

    branches() { const s = read(); return ok(C.branches.map(b => summary(b.id, s.branches[b.id]))); },
    branch(id) { const s = read(); return branchCfg(id) ? ok(summary(id, s.branches[id])) : fail('no-branch'); },

    join(bid, data) {
      const s = read();
      if (!branchCfg(bid)) return fail('no-branch');
      if (!s.branches[bid].open) return fail('paused');
      if (!FQ.hours.state(branchCfg(bid)).joinable) return fail('closed');
      const digits = String(data.phone || '').replace(/\D/g, '');
      if (s.branches[bid].tickets.some(t => ['waiting', 'called'].includes(t.status) && t.phone.replace(/\D/g, '') === digits)) return fail('already');
      const t = addTicket(s, bid, data, 'qr');
      write(s, { type: 'join', branch: bid, code: t.code });
      return ok({ id: t.id, token: t.token, code: t.code, branch: bid, ahead: view(bid, s.branches[bid], t).ahead });
    },
    ticket(id, token) {
      const s = read(); const f = findTicket(s, id, token);
      return f ? ok(view(f.bid, f.st, f.t)) : fail('gone');
    },
    ack(id, token) {
      const s = read(); const f = findTicket(s, id, token);
      if (!f) return fail('gone');
      f.t.ackAt = Date.now(); write(s, { type: 'ack', branch: f.bid, code: f.t.code }); return ok();
    },
    leave(id, token) {
      const s = read(); const f = findTicket(s, id, token);
      if (!f) return fail('gone');
      setStatus(f.t, 'cancelled'); write(s, { type: 'leave', branch: f.bid, code: f.t.code }); return ok();
    },

    // staff
    signIn(bid, pin) { return pin === C.demo.pin && branchCfg(bid) ? ok({ branch: bid }) : fail('pin'); },
    list(bid) {
      const s = read(); const st = s.branches[bid];
      return ok(st.tickets.map(t => Object.assign({}, t, { holdUntil: holdUntil(t), canUndo: !!t.prev }, t.status === 'waiting' ? estimate(st, t) : {})));
    },
    act(bid, id, action) {
      const s = read(); const st = s.branches[bid]; const t = st.tickets.find(x => x.id === id);
      if (!t) return fail('gone');
      if (action === 'call' || action === 'recall') {
        t.prev = { status: t.status, calledAt: t.calledAt };
        t.status = 'called'; t.calledAt = Date.now(); t.calls += 1;
        if (!t.firstCalledAt) t.firstCalledAt = t.calledAt;
        if (!t.holdFrom) t.holdFrom = t.calledAt;
      } else if (action === 'near-sent') t.waNearAt = Date.now();
      else if (action === 'seat') setStatus(t, 'seated');
      else if (action === 'skip') setStatus(t, 'skipped');
      else if (action === 'undo' && t.prev) {
        t.status = t.prev.status; t.calledAt = t.prev.calledAt; t.prev = null; t.doneAt = null;
        if (t.status === 'waiting') { t.calls = 0; t.firstCalledAt = null; t.ackAt = null; t.holdFrom = null; }
        else if (t.autoDone) t.holdFrom = Date.now(); // they turned up after all: hold again
        t.autoDone = false;
      } else return fail('bad-action');
      write(s, { type: action, branch: bid, code: t.code });
      return ok();
    },
    walkIn(bid, data) {
      const s = read(); const t = addTicket(s, bid, data, 'walk-in');
      write(s, { type: 'join', branch: bid, code: t.code }); return ok({ code: t.code });
    },
    setOpen(bid, open) { const s = read(); s.branches[bid].open = !!open; write(s, { type: 'open', branch: bid }); return ok(); },

    // preview helpers
    seed(bid, n) {
      const s = read();
      const names = ['Aina', 'Wei Jie', 'Priya', 'Daniel', 'Mei Ling', 'Hafiz', 'Sarah', 'Kumar', 'Nurul', 'Jason', 'Farah', 'Kai'];
      const paxes = [2, 2, 4, 1, 3, 2, 6, 2, 4, 2, 5, 2];
      for (let i = 0; i < n; i++) {
        const k = Math.floor(Math.random() * names.length);
        const t = addTicket(s, bid, { name: names[k], phone: '01' + Math.floor(10000000 + Math.random() * 89999999), pax: paxes[(k + i) % paxes.length] }, i % 3 ? 'qr' : 'walk-in');
        t.joinedAt = Date.now() - (n - i) * 90 * 1000;
      }
      write(s, { type: 'join', branch: bid }); return ok();
    },
    reset(bid) { const s = read(); s.branches[bid] = freshBranch(); write(s, { type: 'reset', branch: bid }); return ok(); },

    subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); }
  };
})();
