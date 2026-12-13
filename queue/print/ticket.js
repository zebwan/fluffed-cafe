/* Fluffed kitchen ticket: one picture per station, drawn for an 80 mm cloud printer
   (Star mC-Print3: 72 mm printable = 576 dots at 203 dpi). Pure black and white, so what
   the preview shows is exactly what the paper gets.

   The same file runs in two places:
   - the browser (printer.html, the preview / pretend printer)
   - the fo-print Edge Function (the server the real printer talks to). It imports this file
     from the live site when it is deployed, so redeploy fo-print after changing the design.
   No imports here: the caller hands in satori (layout) and Resvg (drawing). */

export const WIDTH = 576;
export const STATIONS = ['kitchen', 'cakes', 'bar'];                      // print order
export const STATION_NAME = { kitchen: 'kitchen', cakes: 'cakes', bar: 'drinks' };
export const SATORI = '0.26.0';
export const RESVG = '2.6.2';

const TZ = 'Asia/Kuala_Lumpur';
const BASE = new URL('./', import.meta.url);
const FONT_FILES = [
  ['Inter', 500, 'Inter-500.woff'], ['Inter', 700, 'Inter-700.woff'], ['Inter', 800, 'Inter-800.woff'],
  ['Bagel', 400, 'BagelFatOne-400.woff']   // brand display face, cut down to letters, digits and # : · -
];

// ---------- text helpers ----------
const clock = ms => new Intl.DateTimeFormat('en-MY', { timeZone: TZ, hour: 'numeric', minute: '2-digit' })
  .format(ms ? new Date(ms) : new Date()).toLowerCase();
const dayName = ms => new Intl.DateTimeFormat('en-MY', { timeZone: TZ, day: 'numeric', month: 'short' }).format(ms ? new Date(ms) : new Date());
// kitchens don't need emoji; the printer can't do colour anyway
const clean = (s, max = 240) => String(s || '')
  .replace(/[\p{Extended_Pictographic}\u{1F1E6}-\u{1F1FF}\u{1F3FB}-\u{1F3FF}️‍⃣]/gu, '')
  .replace(/\s+/g, ' ').trim().slice(0, max);
const rank = s => { const i = STATIONS.indexOf(s); return i < 0 ? 9 : i; };

// ---------- what goes on one ticket ----------
// o: an order row as the staff app gets it (fo.staff_row). station: kitchen | cakes | bar | all.
export function model(o, station, opts = {}) {
  const items = (o.items || []).filter(it => station === 'all' || it.station === station);
  const stations = [...new Set((o.items || []).map(it => it.station))].sort((a, b) => rank(a) - rank(b));
  const away = o.source === 'pickup' || o.dine === 'takeaway';
  let where = { label: 'dine-in', value: '' };
  if (o.source === 'queue') where = { label: 'queue', value: o.ticketCode || '', after: 'pre-order' };
  else if (o.source === 'pickup') where = { label: 'pickup', value: o.pickupAt ? clock(o.pickupAt) : '' };
  else if (o.dine === 'takeaway') where = { label: 'takeaway', value: '' };
  else if (o.table) where = { label: 'table', value: clean(o.table, 12) };
  return {
    station,
    stationName: station === 'all' ? 'whole order' : (STATION_NAME[station] || station),
    part: station === 'all' ? 0 : stations.indexOf(station) + 1,
    parts: stations.length,
    others: stations.filter(s => s !== station && station !== 'all').map(s => STATION_NAME[s] || s),
    n: o.n,
    where,
    name: clean(o.name, 40),
    away,
    test: !!o.test,
    reprint: !!opts.reprint,
    branch: clean((o.branch && o.branch.name) || opts.branchName || '', 40),
    sent: o.firedAt || o.paidAt || o.createdAt || Date.now(),
    items: items.map(it => ({ qty: it.qty, name: clean(it.name, 60), note: clean(it.note, 160),
      station: station === 'all' ? (STATION_NAME[it.station] || it.station) : '' })),
    note: clean(o.note, 300),
    ref: String(o.id || '').slice(0, 6),
    printed: opts.now || Date.now()
  };
}

// ---------- layout (satori's flexbox, sizes in printer dots) ----------
function h(type, style, ...kids) {
  const children = kids.flat(Infinity).filter(k => k !== null && k !== undefined && k !== false && k !== '');
  if (type === 'div' && !style.display) style = Object.assign({ display: 'flex' }, style);
  return { type, props: { style, children: children.length === 1 ? children[0] : children } };
}
const div = (style, ...kids) => h('div', style, ...kids);
const rule = () => div({ borderTop: '4px dashed #000', margin: '18px 0 16px' });

function head(t, logo) {
  return div({ justifyContent: 'space-between', alignItems: 'flex-end', marginBottom: 14 },
    { type: 'img', props: { src: logo, width: 218, height: 33, style: { marginBottom: 4 } } },
    div({ flexDirection: 'column', alignItems: 'flex-end', fontSize: 24, lineHeight: 1.2 },
      div({ fontWeight: 700 }, t.branch),
      div({ fontWeight: 500 }, 'sent ' + clock(t.sent))));
}

function bar(left, right) {
  return div({ background: '#000', color: '#fff', borderRadius: 12, padding: '10px 20px 14px',
    justifyContent: 'space-between', alignItems: 'center' },
    div({ fontFamily: 'Bagel', fontSize: 50, lineHeight: 1 }, left),
    right ? div({ fontWeight: 800, fontSize: 30 }, right) : null);
}

export function tree(t, logo) {
  const number = div({ alignItems: 'center', justifyContent: 'space-between', margin: '10px 0 0' },
    div({ fontFamily: 'Bagel', fontSize: String(t.n).length > 2 ? 150 : 180, lineHeight: 1, letterSpacing: -2 }, '#' + t.n),
    t.reprint ? div({ border: '4px solid #000', borderRadius: 10, padding: '4px 14px 8px', fontWeight: 800, fontSize: 30 }, 'reprint') : null);

  const w = t.where;
  const where = div({ alignItems: 'flex-end', flexWrap: 'wrap', marginTop: 6 },
    div({ fontWeight: 800, fontSize: 34, marginRight: 14, marginBottom: 6 }, w.label),
    w.value ? div({ fontFamily: 'Bagel', fontSize: w.value.length > 5 ? 48 : 60, lineHeight: 1, marginRight: 14 }, w.value) : null,
    w.after ? div({ fontWeight: 500, fontSize: 28, marginBottom: 6 }, '· ' + w.after) : null);

  const items = t.items.map(it => div({ marginBottom: 14, alignItems: 'flex-start' },
    div({ width: 92, flexShrink: 0, fontWeight: 800, fontSize: 44, lineHeight: 1.05 }, it.qty + '×'),
    div({ flexDirection: 'column', flex: 1 },
      div({ fontWeight: 700, fontSize: 40, lineHeight: 1.12 }, it.name + (it.station ? '  · ' + it.station : '')),
      it.note ? div({ alignSelf: 'flex-start', marginTop: 8, border: '3px solid #000', borderRadius: 10,
        padding: '5px 12px 8px', fontWeight: 700, fontSize: 28, lineHeight: 1.2 }, 'note: ' + it.note) : null)));

  const note = t.note ? div({ flexDirection: 'column', border: '6px solid #000', borderRadius: 14, padding: '12px 18px 16px', marginTop: 4 },
    div({ fontWeight: 800, fontSize: 24, marginBottom: 4 }, 'order note'),
    div({ fontWeight: 700, fontSize: 32, lineHeight: 1.2 }, t.note)) : null;

  const foot = div({ flexDirection: 'column', marginTop: 18, fontSize: 24, lineHeight: 1.3 },
    t.others.length ? div({ fontWeight: 700 }, 'also on this order: ' + t.others.join(', ')) : null,
    div({ fontWeight: 500 }, `order ${t.ref} · printed ${clock(t.printed)}, ${dayName(t.printed)}`));

  return div({ flexDirection: 'column', width: WIDTH, background: '#fff', color: '#000', fontFamily: 'Inter', padding: '4px 8px 40px' },
    head(t, logo),
    bar(t.stationName, t.parts > 1 && t.part ? `${t.part} of ${t.parts}` : ''),
    t.test ? div({ marginTop: 12, border: '4px dashed #000', borderRadius: 12, padding: '8px 16px 12px', justifyContent: 'center',
      fontWeight: 800, fontSize: 30 }, "test order · don't make it") : null,
    number,
    where,
    t.name ? div({ fontWeight: 700, fontSize: 36, marginTop: 4 }, t.name) : null,
    t.away ? div({ marginTop: 14, background: '#000', color: '#fff', borderRadius: 12, padding: '8px 18px 12px',
      fontWeight: 800, fontSize: 32, justifyContent: 'center' }, 'takeaway · pack it to go') : null,
    rule(),
    items,
    note ? rule() : null,
    note,
    foot);
}

// the "is it connected?" slip, printed from the staff app's printer settings
export function testTree(p, logo) {
  const now = p.now || Date.now();
  return div({ flexDirection: 'column', width: WIDTH, background: '#fff', color: '#000', fontFamily: 'Inter', padding: '4px 8px 40px' },
    head({ branch: clean(p.branchName, 40), sent: now }, logo),
    bar('printer test', ''),
    div({ fontFamily: 'Bagel', fontSize: 120, lineHeight: 1, margin: '22px 0 6px' }, 'it works'),
    div({ fontWeight: 700, fontSize: 36 }, clean(p.name, 40) || 'kitchen printer'),
    div({ fontWeight: 500, fontSize: 30, marginTop: 6 }, 'prints: ' + (p.stations || []).map(s => STATION_NAME[s] || s).join(', ')),
    rule(),
    div({ fontWeight: 500, fontSize: 24 }, `printed ${clock(now)}, ${dayName(now)}`));
}

// ---------- cake ticket (shop v2): one ticket per cake line of a website order ----------
// c: { no, part, parts, branch, method, dateLabel, slot, cake, sizeName, qty, extras, msg,
//      name, phone, collector, collectorPhone, address, note, at, test, reprint }
export function cakeModel(c) {
  return {
    no: clean(c.no, 12), part: +c.part || 1, parts: +c.parts || 1,
    branch: clean(c.branch, 40), delivery: c.method === 'delivery',
    day: clean(c.dateLabel, 40), slot: clean(c.slot, 30),
    cake: clean(c.cake, 60), size: clean(c.sizeName, 30), qty: Math.max(1, +c.qty || 1),
    extras: c.extras && c.extras !== 'none' ? clean(c.extrasName || c.extras, 30) : '',
    msg: clean(c.msg, 40), name: clean(c.name, 40), phone: clean(c.phone, 20),
    collector: clean(c.collector, 40), collectorPhone: clean(c.collectorPhone, 20),
    address: clean(c.address, 200), note: clean(c.note, 300), cakeNote: clean(c.cakeNote, 200),
    sent: c.at || Date.now(), printed: c.now || Date.now(), test: !!c.test, reprint: !!c.reprint
  };
}
export function cakeTree(t, logo) {
  const box = (label, text, heavy) => div({ flexDirection: 'column', border: (heavy ? 6 : 4) + 'px solid #000', borderRadius: 14,
    padding: '10px 18px 14px', marginTop: 12 },
    div({ fontWeight: 800, fontSize: 24, marginBottom: 2 }, label),
    div({ fontWeight: 700, fontSize: heavy ? 40 : 32, lineHeight: 1.2 }, text));
  return div({ flexDirection: 'column', width: WIDTH, background: '#fff', color: '#000', fontFamily: 'Inter', padding: '4px 8px 40px' },
    head({ branch: t.branch, sent: t.sent }, logo),
    bar('cake ticket', t.parts > 1 ? `${t.part} of ${t.parts}` : ''),
    t.test ? div({ marginTop: 12, border: '4px dashed #000', borderRadius: 12, padding: '8px 16px 12px', justifyContent: 'center',
      fontWeight: 800, fontSize: 30 }, "test order · don't bake it") : null,
    div({ alignItems: 'center', justifyContent: 'space-between', margin: '10px 0 0' },
      div({ fontFamily: 'Bagel', fontSize: t.no.length > 4 ? 140 : 170, lineHeight: 1, letterSpacing: -2 }, '#' + t.no),
      t.reprint ? div({ border: '4px solid #000', borderRadius: 10, padding: '4px 14px 8px', fontWeight: 800, fontSize: 30 }, 'reprint') : null),
    div({ flexDirection: 'column', marginTop: 8 },
      div({ fontWeight: 800, fontSize: 34 }, (t.delivery ? 'delivery · ' : 'pickup · ') + t.day),
      div({ fontFamily: 'Bagel', fontSize: 64, lineHeight: 1.05, marginTop: 4 }, t.slot)),
    rule(),
    div({ alignItems: 'flex-start' },
      div({ width: 100, flexShrink: 0, fontWeight: 800, fontSize: 52, lineHeight: 1.05 }, t.qty + '×'),
      div({ flexDirection: 'column', flex: 1 },
        div({ fontWeight: 800, fontSize: 46, lineHeight: 1.1 }, t.cake),
        div({ fontWeight: 700, fontSize: 36, marginTop: 6 }, t.size))),
    t.msg ? box('write on the cake', '“' + t.msg + '”', true) : null,
    t.extras ? box('add', t.extras) : null,
    t.cakeNote ? box('comment', t.cakeNote) : null,
    rule(),
    div({ flexDirection: 'column', fontSize: 30, lineHeight: 1.3 },
      div({ fontWeight: 800 }, t.name + (t.phone ? '  ' + t.phone : '')),
      t.collector ? div({ fontWeight: 700, marginTop: 4 }, 'collected by ' + t.collector + (t.collectorPhone ? '  ' + t.collectorPhone : '')) : null,
      t.delivery && t.address ? div({ fontWeight: 700, marginTop: 6 }, 'send to: ' + t.address) : null),
    t.note ? box('order comment', t.note) : null,
    div({ fontWeight: 500, fontSize: 24, marginTop: 18 }, `order ${t.no} · ordered ${dayName(t.sent)}, ${clock(t.sent)} · printed ${dayName(t.printed)}, ${clock(t.printed)}`));
}

// ---------- fonts and the logo, fetched once ----------
// base: where this folder is served from (the server passes the live site's address)
let assetsP = null;
export function loadAssets(base) {
  base = base ? new URL(base) : BASE;
  assetsP = assetsP || Promise.all([
    ...FONT_FILES.map(([name, weight, file]) => fetch(new URL('fonts/' + file, base)).then(r => {
      if (!r.ok) throw new Error('font ' + file + ' ' + r.status);
      return r.arrayBuffer();
    }).then(data => ({ name, weight, style: 'normal', data }))),
    fetch(new URL('../../img/wordmark.svg', base)).then(r => {
      if (!r.ok) throw new Error('wordmark ' + r.status);
      return r.text();
    })
  ]).then(all => {
    const svg = all.pop().replace(/currentColor/g, '#000');
    return { fonts: all, logo: 'data:image/svg+xml;base64,' + btoa(svg) };
  }).catch(e => { assetsP = null; throw e; });
  return assetsP;
}

// Chinese, Tamil, Thai… names: borrow just those letters from Google Fonts (works on the server;
// a browser gets a format satori can't read, so the preview may show gaps for them).
const NOTO = { 'zh-CN': 'Noto Sans SC', 'zh-TW': 'Noto Sans TC', 'zh-HK': 'Noto Sans HK', 'ja-JP': 'Noto Sans JP',
  'ko-KR': 'Noto Sans KR', 'th-TH': 'Noto Sans Thai', 'ta-IN': 'Noto Sans Tamil', 'ar-AR': 'Noto Sans Arabic',
  'devanagari': 'Noto Sans Devanagari', 'bn-IN': 'Noto Sans Bengali', 'ml-IN': 'Noto Sans Malayalam',
  'te-IN': 'Noto Sans Telugu', 'kannada': 'Noto Sans Kannada', 'he-IL': 'Noto Sans Hebrew', 'unknown': 'Noto Sans SC' };
const BLANK = 'data:image/svg+xml;base64,' + btoa('<svg xmlns="http://www.w3.org/2000/svg" width="1" height="1"/>');
async function extraFont(code, text) {
  if (code === 'emoji') return BLANK;
  const fam = NOTO[code];
  if (!fam) return [];
  try {
    const css = await (await fetch('https://fonts.googleapis.com/css2?family=' + fam.replace(/ /g, '+') +
      ':wght@700&text=' + encodeURIComponent(text))).text();
    const m = css.match(/src:\s*url\(([^)]+)\)\s*format\('(?:truetype|opentype|woff)'\)/);
    if (!m) return [];
    const data = await (await fetch(m[1])).arrayBuffer();
    return [{ name: fam, data, weight: 700, style: 'normal' }];
  } catch (e) { return []; }
}

// ---------- draw: layout -> SVG -> pixels -> black/white PNG ----------
// lib: { satori, Resvg, base? }. what: { order, station, reprint } or { test: {name, stations, branchName} } or { cake: one cake line (cakeModel) }
export async function render(what, lib) {
  const a = await loadAssets(lib.base);
  const el = what.test ? testTree(what.test, a.logo)
    : what.cake ? cakeTree(cakeModel(what.cake), a.logo)
    : tree(model(what.order, what.station, { reprint: what.reprint, branchName: what.branchName }), a.logo);
  const svg = await lib.satori(el, { width: WIDTH, fonts: a.fonts, loadAdditionalAsset: extraFont });
  const rv = new lib.Resvg(svg, { background: '#ffffff', fitTo: { mode: 'original' } });
  const img = rv.render();
  const w = img.width, ht = img.height, px = img.pixels;
  const gray = new Uint8Array(w * ht);
  for (let i = 0, j = 0; i < gray.length; i++, j += 4) {
    // a little darker than half-way, so thin strokes survive the thermal head
    gray[i] = (px[j] * 299 + px[j + 1] * 587 + px[j + 2] * 114) / 1000 < 168 ? 0 : 255;
  }
  if (img.free) img.free();
  if (rv.free) rv.free();
  return { png: await png(gray, w, ht), width: w, height: ht };
}

// 8-bit greyscale PNG (only 0 and 255 used): every printer decoder reads this one
const CRC = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; }
  return t;
})();
function chunk(type, data) {
  const out = new Uint8Array(12 + data.length), dv = new DataView(out.buffer);
  dv.setUint32(0, data.length);
  for (let i = 0; i < 4; i++) out[4 + i] = type.charCodeAt(i);
  out.set(data, 8);
  let c = 0xffffffff;
  for (let i = 4; i < 8 + data.length; i++) c = CRC[(c ^ out[i]) & 0xff] ^ (c >>> 8);
  dv.setUint32(8 + data.length, (c ^ 0xffffffff) >>> 0);
  return out;
}
export async function png(gray, w, h) {
  const raw = new Uint8Array((w + 1) * h);
  for (let y = 0; y < h; y++) raw.set(gray.subarray(y * w, y * w + w), y * (w + 1) + 1);   // filter byte 0
  const z = new Uint8Array(await new Response(new Blob([raw]).stream().pipeThrough(new CompressionStream('deflate'))).arrayBuffer());
  const ihdr = new Uint8Array(13), dv = new DataView(ihdr.buffer);
  dv.setUint32(0, w); dv.setUint32(4, h); ihdr[8] = 8; ihdr[9] = 0;   // 8-bit, greyscale
  const parts = [new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', z), chunk('IEND', new Uint8Array(0))];
  const out = new Uint8Array(parts.reduce((s, p) => s + p.length, 0));
  let o = 0; for (const p of parts) { out.set(p, o); o += p.length; }
  return out;
}
