/* Kitchen printer preview: draws each order's slips with the same code the printer's server uses
   (ticket.js) and feeds them out of a drawn mC-Print3. */
import * as T from './ticket.js?v=15';

const $ = s => document.querySelector(s);
const params = new URLSearchParams(location.search);
const C = window.FQ.config;
const branch = C.branches.find(b => b.id === params.get('b')) || C.branches[0];
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
const spring = 'cubic-bezier(.2, 1.3, .4, 1)';

// ---------- the drawing tools (loaded once, from the same versions the server pins) ----------
let libP = null;
function lib() {
  libP = libP || Promise.all([
    import(`https://esm.sh/satori@${T.SATORI}`),
    import(`https://esm.sh/@resvg/resvg-wasm@${T.RESVG}`)
  ]).then(async ([s, r]) => {
    await r.initWasm(fetch(`https://unpkg.com/@resvg/resvg-wasm@${T.RESVG}/index_bg.wasm`));
    return { satori: s.default, Resvg: r.Resvg };
  }).catch(e => { libP = null; throw e; });
  return libP;
}

// ---------- sample orders (same shape as the staff app's order rows) ----------
const MIN = 60000;
const it = (name, qty, station, note) => ({ name, qty, station, note: note || '' });
function pickupTime() {
  const d = new Date(Date.now() + 45 * MIN);
  d.setMinutes(Math.ceil(d.getMinutes() / 15) * 15, 0, 0);
  return d.getTime();
}
const SAMPLES = [
  { key: 'queue', label: 'pre-order from the queue', order: () => ({
    id: '7c1e9a40', n: 24, source: 'queue', ticketCode: 'A007', name: 'Aisyah', dine: 'dine-in',
    firedAt: Date.now() - MIN, note: 'Birthday table. Bring the cakes out after the mains.',
    items: [
      it('Dubai Chocolate Cake', 2, 'cakes', 'candle on one'),
      it('Rose Lychee Cloudcake', 1, 'cakes'),
      it('Chicken Aglio Olio', 1, 'kitchen', 'less spicy'),
      it('Truffle Fries', 1, 'kitchen'),
      it('Latte', 2, 'bar', 'iced, oat milk')
    ] }) },
  { key: 'pickup', label: 'pickup', order: () => ({
    id: '3fa2b1d0', n: 31, source: 'pickup', pickupAt: pickupTime(), name: 'Mei Ling', dine: 'takeaway',
    firedAt: Date.now() - 2 * MIN, note: '',
    items: [
      it('Earl Grey Burnt Cheesecake', 2, 'cakes'),
      it('Onde-onde Cloudcake', 1, 'cakes'),
      it('Matcha Latte', 1, 'bar', 'iced, less sweet')
    ] }) },
  { key: 'table', label: 'till · table 5', order: () => ({
    id: 'b0d4e871', n: 32, source: 'counter', dine: 'dine-in', table: '5', name: '',
    firedAt: Date.now(), note: '',
    items: [
      it('Nasi Lemak Ayam Berempah', 2, 'kitchen'),
      it('Mushroom Soup', 1, 'kitchen', 'no garlic toast'),
      it('Iced Lemon Tea', 3, 'bar')
    ] }) },
  { key: 'takeaway', label: 'till · takeaway', order: () => ({
    id: '91aa0c3e', n: 33, source: 'counter', dine: 'takeaway', name: 'Ravi',
    firedAt: Date.now(), note: '',
    items: [it('18 Layers Chocolate Cake', 1, 'cakes'), it('Tiramisu Cake', 1, 'cakes')] }) },
  { key: 'test', label: 'printer test slip', test: true }
];

// ---------- printing ----------
let run = 0;          // each new print cancels the one still feeding
let current = SAMPLES[0];
const out = $('#out'), led = $('#led'), status = $('#status');
const say = t => { status.textContent = t; };

function clear() {
  const old = [...out.children];
  return Promise.all(old.map((el, i) => el.animate(
    [{ opacity: 1, transform: 'none' }, { opacity: 0, transform: `translateY(28px) rotate(${i % 2 ? 2 : -2}deg)` }],
    { duration: reduce ? 1 : 260, delay: reduce ? 0 : i * 50, easing: 'ease-in', fill: 'forwards' }).finished.then(() => el.remove())));
}

function jobs(sample) {
  if (sample.test) return [{ what: { test: { name: 'kitchen printer', stations: T.STATIONS, branchName: branch.name } }, caption: 'printer test' }];
  const o = sample.order();
  o.branch = { id: branch.id, name: branch.name };
  o.test = $('#o-test').checked;
  const st = T.STATIONS.filter(s => o.items.some(x => x.station === s));
  return st.map((s, i) => ({
    what: { order: o, station: s, reprint: $('#o-reprint').checked },
    caption: T.STATION_NAME[s] + (st.length > 1 ? ` · slip ${i + 1} of ${st.length}` : '')
  }));
}

async function print(sample) {
  const me = ++run;
  current = sample;
  document.querySelectorAll('.p-chip').forEach(b => b.classList.toggle('is-on', b.dataset.k === sample.key));
  led.classList.add('is-busy');
  try {
    const L = await lib();
    const list = jobs(sample);
    const done = [];
    for (const j of list) done.push(Object.assign(await T.render(j.what, L), { caption: j.caption, station: j.what.station }));
    if (me !== run) return;
    await clear();
    for (let i = 0; i < done.length; i++) {
      if (me !== run) return;
      say(done.length > 1 ? `printing slip ${i + 1} of ${done.length}…` : 'printing…');
      await feed(done[i]);
    }
    if (me !== run) return;
    say(done.length > 1 ? `${done.length} slips, cut apart: one for each station.` : 'Printed.');
  } catch (e) {
    console.error(e);
    if (me === run) say("Couldn't draw the slips. Check the connection and pick the order again.");
  } finally {
    if (me === run) led.classList.remove('is-busy');
  }
}

function feed(slip) {
  const url = URL.createObjectURL(new Blob([slip.png], { type: 'image/png' }));
  const fig = document.createElement('figure');
  fig.className = 'p-slip';
  fig.innerHTML = `<div class="p-clip"><div class="p-paper"><img alt=""></div></div><figcaption></figcaption>`;
  fig.querySelector('figcaption').textContent = slip.caption;
  const img = fig.querySelector('img');
  img.alt = 'Printed slip: ' + slip.caption;
  out.appendChild(fig);
  return new Promise(res => { img.onload = res; img.onerror = res; img.src = url; }).then(() => {
    const paper = fig.querySelector('.p-paper');
    fig.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: reduce ? 'auto' : 'smooth' });
    const hgt = paper.getBoundingClientRect().height;
    // the mC-Print3 is quick (about 250 mm a second); slowed down here so you can watch it
    return paper.animate([{ transform: 'translateY(-100%)' }, { transform: 'translateY(0)' }],
      { duration: reduce ? 1 : Math.min(2400, 500 + hgt * 1.5), easing: 'linear' }).finished
      .then(() => paper.animate([{ transform: 'translateY(0)' }, { transform: 'translateY(12px) rotate(-.6deg)' }, { transform: 'none' }],
        { duration: reduce ? 1 : 480, easing: spring }).finished)
      .then(() => fig.classList.add('is-cut'));
  });
}

// ---------- pretend printer: asks the printer's server for slips exactly like an mC-Print3 ----------
// printer.html?k=<key>: the key from the staff app (kitchen > printers). Slips printed here count as
// printed, so a real printer with the same link won't print them again.
const sleep = ms => new Promise(r => setTimeout(r, ms));
async function pretend(key) {
  document.body.classList.add('is-live');
  $('#p-h').textContent = 'pretend printer';
  $('#p-lead').textContent = "This page is standing in for the real printer: it asks for this printer's slips every few seconds, the same way the mC-Print3 will. Leave it open; new orders print here. Slips printed here count as printed.";
  if (!C.backend.url) { say('No database connected on this copy of the site.'); led.classList.add('is-off'); return; }
  const ep = `${C.backend.url}/functions/v1/fo-print/${encodeURIComponent(key)}`;
  const tell = (code, token) => fetch(`${ep}?mac=pretend&code=${encodeURIComponent(code)}&token=${encodeURIComponent(token)}`, { method: 'DELETE' }).catch(() => {});
  let token = '', idle = 0;
  say('connecting…');
  led.classList.add('is-off');
  for (;;) {
    try {
      const r = await fetch(ep, { method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ statusCode: '200%20OK', printerMAC: 'pretend printer', printingInProgress: false, jobToken: token || undefined }) });
      if (r.status === 404) { led.classList.add('is-off'); say("This printer link isn't known. Copy it again from the staff app (kitchen > printers)."); return; }
      if (!r.ok) throw new Error('poll ' + r.status);
      const b = await r.json();
      led.classList.remove('is-off');
      if (b.jobReady) {
        token = b.jobToken || '';
        led.classList.add('is-busy');
        say('printing…');
        const g = await fetch(`${ep}?type=image%2Fpng&mac=pretend&token=${encodeURIComponent(token)}`);
        if (g.ok) {
          const png = new Uint8Array(await g.arrayBuffer());
          await feed({ png, caption: 'printed ' + window.FQ.clock() });
          await tell('200 OK', token);
          trim();
        } else if (g.status !== 404) {
          await tell('520 Media Error', token);
        }
        token = '';
        led.classList.remove('is-busy');
        idle = 0;
        continue;   // a real printer asks again straight away after a slip
      }
      if (!idle++) say(out.children.length ? 'Connected. Waiting for the next order.' : 'Connected. Waiting for orders: send one to the kitchen and it prints here.');
    } catch (e) {
      led.classList.add('is-off'); led.classList.remove('is-busy');
      say('Lost the connection. Trying again…');
      idle = 0;
    }
    await sleep(5000);   // each ask is one server call: keep it gentle
  }
}
// keep the last few slips on the "counter"
function trim() {
  const extra = [...out.children].slice(0, Math.max(0, out.children.length - 8));
  extra.forEach(el => el.animate([{ opacity: 1 }, { opacity: 0, transform: 'translateY(24px)' }], { duration: 260, fill: 'forwards' }).finished.then(() => el.remove()));
}

// ---------- page ----------
$('#where').textContent = branch.name;
$('#samples').innerHTML = SAMPLES.map(s => `<button class="p-chip" type="button" data-k="${s.key}">${s.label}</button>`).join('');
$('#samples').addEventListener('click', e => {
  const b = e.target.closest('[data-k]');
  if (b) print(SAMPLES.find(s => s.key === b.dataset.k));
});
$('#o-test').addEventListener('change', () => print(current.test ? SAMPLES[0] : current));
$('#o-reprint').addEventListener('change', () => print(current.test ? SAMPLES[0] : current));
$('#o-real').addEventListener('change', e => out.classList.toggle('is-real', e.target.checked));
window.FQ.logo();
if (params.get('k')) pretend(params.get('k'));
else print(current);
