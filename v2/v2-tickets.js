/* Cake tickets for a branch's kitchen: reads that day's website orders from the v2 Sheet (needs the
   ticket key: tickets.html#k=<key>) and draws each cake's ticket with the same code the kitchen
   printer's server uses (queue/print/ticket.js). Before the Sheet is connected it shows the test
   orders placed in this browser, or sample tickets. */
import * as T from '../queue/print/ticket.js?v=25';

const V = window.FV, D = V.D, $ = V.$, esc = V.esc;
fetch(V.ROOT + 'img/wordmark.svg').then(r => r.text()).then(svg => { $('.v-logo').innerHTML = svg.replace(/<svg/, '<svg aria-hidden="true" fill="currentColor"'); }).catch(() => {});

const hashKey = (location.hash.match(/k=([\w-]+)/) || [])[1];
if (hashKey) { sessionStorage.setItem('fl2-tkey', hashKey); history.replaceState(null, '', location.pathname + location.search); }
const KEY = sessionStorage.getItem('fl2-tkey') || '';
const live = !!(D.endpoint && KEY);

const st = { branch: localStorage.getItem('fl2-tbranch') || D.branches[0].id, date: V.now().iso, sample: false, list: [] };

// branch + day pickers
$('#branch').innerHTML = D.branches.map(b => `<option value="${b.id}">${esc(b.name)}</option>`).join('');
$('#branch').value = st.branch;
$('#branch').addEventListener('change', e => { st.branch = e.target.value; localStorage.setItem('fl2-tbranch', st.branch); load(); });
const days = $('#days');
days.innerHTML = Array.from({ length: 10 }, (_, k) => {
  const iso = V.addDays(V.now().iso, k - 1), w = V.dayWord(iso);
  return `<button type="button" class="v-day" data-day="${iso}" aria-pressed="false"><small>${k === 0 ? 'Yesterday' : w}</small><b>${+iso.slice(8)}</b><small>${V.dayShort(iso).split(' ')[2]}</small></button>`;
}).join('');
days.addEventListener('click', e => { const b = e.target.closest('[data-day]'); if (b) { st.date = b.dataset.day; load(); } });
const paintDays = () => days.querySelectorAll('[data-day]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.day === st.date)));
$('#sample').addEventListener('click', () => { st.sample = !st.sample; load(); });
$('#print').addEventListener('click', printAll);

// ---------- drawing tools: the same versions the printer's server pins ----------
let libP = null;
function lib() {
  libP = libP || Promise.all([import(`https://esm.sh/satori@${T.SATORI}`), import(`https://esm.sh/@resvg/resvg-wasm@${T.RESVG}`)])
    .then(async ([s, r]) => { await r.initWasm(fetch(`https://unpkg.com/@resvg/resvg-wasm@${T.RESVG}/index_bg.wasm`)); return { satori: s.default, Resvg: r.Resvg, base: new URL('../queue/print/', import.meta.url) }; })
    .catch(e => { libP = null; throw e; });
  return libP;
}

// ---------- where tickets come from ----------
function fromOrder(o) {
  return o.items.map((i, k) => ({ no: String(o.no), part: k + 1, parts: o.items.length, branch: o.branch, method: o.method, date: o.date, dateLabel: o.dateLabel,
    slot: o.slot, cake: i.cake, sizeName: i.sizeName, qty: i.qty, extras: i.extras, extrasName: i.extrasName, msg: i.msg, cakeNote: i.note || '', name: o.name, phone: o.phone,
    collector: o.collector, collectorPhone: o.collectorPhone, address: o.address, note: o.note, at: o.at, test: o.payMode === 'test' }));
}
function samples() {
  const b = V.branch(st.branch), lab = V.dayLong(st.date);
  return [
    { no: '2041', part: 1, parts: 2, method: 'pickup', cake: 'Strawberry Shortcake', sizeName: '7.5" whole cake', qty: 1, extras: 'both', extrasName: 'Candles and knife',
      msg: 'Happy 30th, Mei Ling!', cakeNote: 'One of the guests has a nut allergy.', name: 'Tan Mei Ling', phone: '012-345 6789', slot: '3 to 5 pm', note: '' },
    { no: '2041', part: 2, parts: 2, method: 'pickup', cake: 'Onde-onde Cloudcake', sizeName: 'Slice', qty: 4, extras: 'none', msg: '', name: 'Tan Mei Ling', phone: '012-345 6789', slot: '3 to 5 pm', note: '' },
    { no: '2042', part: 1, parts: 1, method: 'delivery', cake: 'Dubai Chocolate Cake', sizeName: '10" whole cake', qty: 1, extras: 'candles', extrasName: 'Candles',
      msg: 'Selamat hari jadi Ayah', name: 'Nur Aina', phone: '011-2345 6789', collector: 'Encik Razak', collectorPhone: '013-987 6543',
      address: '12, Jalan SS2/24, 47300 Petaling Jaya', slot: '4 to 7 pm', note: 'Please call before arriving, the guard house needs a name.' }
  ].map(t => Object.assign(t, { branch: b.name, date: st.date, dateLabel: lab, at: Date.now() - 3600e3, test: true }));
}
async function fetchTickets() {
  if (st.sample) return samples();
  if (live) {
    const b = V.branch(st.branch);
    const r = await fetch(`${D.endpoint}?k=${encodeURIComponent(KEY)}&branch=${encodeURIComponent(b.name)}&date=${st.date}`).then(x => x.json());
    if (!r.ok) throw new Error(r.error === 'key' ? 'This ticket link is not valid any more. Ask the owner for the new one.' : 'Could not read the orders.');
    return r.tickets;
  }
  const orders = JSON.parse(localStorage.getItem('fl2-test-orders') || '[]');
  return orders.filter(o => o.branchId === st.branch && o.date === st.date).flatMap(fromOrder);
}

// ---------- show ----------
let run = 0;
async function load() {
  const my = ++run;
  paintDays();
  $('#sample').hidden = live;
  $('#sample').textContent = st.sample ? 'show real tickets' : 'show sample tickets';
  const b = V.branch(st.branch);
  $('#status').textContent = 'Getting the tickets ready…';
  $('#list').innerHTML = '';
  try {
    const list = await fetchTickets();
    if (my !== run) return;
    list.sort((a, c) => (a.slot || '').localeCompare(c.slot || '') || a.no.localeCompare(c.no) || a.part - c.part);
    st.list = list;
    if (!list.length) {
      $('#status').textContent = '';
      $('#list').innerHTML = `<div class="t-empty"><img src="${V.ROOT}img/cloud-sticker.png" alt="" style="width:90px;margin:0 auto 10px"><b class="v-h" style="font-size:28px">no cakes for ${esc(V.dayShort(st.date))}</b>
        <p class="v-fine" style="margin-top:6px">${live ? `No website orders for ${esc(b.name)} on this day yet.` : 'Website orders show here once the v2 Sheet is connected. Test orders from this browser show here too.'}</p></div>`;
      return;
    }
    $('#status').textContent = `${list.length} ${list.length === 1 ? 'ticket' : 'tickets'} for ${b.name}, ${V.dayLong(st.date)}${st.sample ? ' (samples)' : ''}`;
    const L = await lib();
    for (const t of list) {
      if (my !== run) return;
      const out = await T.render({ cake: t }, L);
      const url = URL.createObjectURL(new Blob([out.png], { type: 'image/png' }));
      $('#list').insertAdjacentHTML('beforeend', `<div class="t-slip"><div class="t-meta"><b>#${esc(t.no)} · ${t.part} of ${t.parts}</b><span>${t.printed ? 'printed' : esc(t.slot)}</span></div>
        <div class="t-paper"><img src="${url}" alt="Cake ticket ${esc(t.no)}, ${esc(t.cake)}" width="${out.width}" height="${out.height}"></div></div>`);
    }
  } catch (e) {
    if (my !== run) return;
    $('#status').textContent = e.message || 'Something went wrong.';
  }
}
function printAll() {
  if (!$('#list img')) { V.toast('Nothing to print for this day.'); return; }
  window.print();
  if (live && !st.sample) {
    const rows = st.list.map(t => t.row).filter(Boolean).join(',');
    if (rows) fetch(D.endpoint, { method: 'POST', body: new URLSearchParams({ action: 'printed', k: KEY, branch: V.branch(st.branch).name, rows }) }).catch(() => {});
  }
}
load();
