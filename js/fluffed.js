/* Fluffed runtime — re-creates every Cafe Moka (Framer) behaviour on top of the template's own SSR markup.
   Timings, springs and offsets are the template's (see _teardown/TEARDOWN.md). */
(function () {
  'use strict';
  var F = window.FLUFFED || {};
  var BASE = F.base || '';
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  var clamp = function (v, a, b) { return Math.max(a, Math.min(b, v)); };
  var mix = function (a, b, t) { return a + (b - a) * t; };
  function bp() { var w = innerWidth; return w >= 1440 ? 'D' : w >= 810 ? 'T' : 'P'; }
  var VH = function () { return window.innerHeight; };
  function visible(el) { return el && el.getClientRects().length > 0 && getComputedStyle(el).display !== 'none'; }
  function pageTop(el) { var y = 0; var r = el.getBoundingClientRect(); return r.top + window.scrollY; }
  var reduce = false; // the template does not honour prefers-reduced-motion; neither do we

  /* ------------------------------------------------------------ springs (Framer maths) */
  function solveDurationSpring(duration, bounce) {
    var o = clamp(1 - bounce, 0.05, 1), e = clamp(duration, 0.01, 10), n = 0, EL = 0.001, f, df;
    if (o < 1) {
      var ct = function (t, z) { return t * Math.sqrt(1 - z * z); };
      f = function (t) { var r = t * o, i = r * e, a = r - n, s = ct(t, o); return EL - a / s * Math.exp(-i); };
      df = function (t) { var r = t * o * e, a = r * n + n, s = o * o * t * t * e, c = Math.exp(-r), l = ct(t * t, o), sign = (-f(t) + EL > 0) ? -1 : 1; return sign * ((a - s) * c) / l; };
    } else {
      f = function (t) { var r = Math.exp(-t * e), i = (t - n) * e + 1; return -EL + r * i; };
      df = function (t) { return Math.exp(-t * e) * ((n - t) * (e * e)); };
    }
    var w = 5 / e; for (var k = 1; k < 12; k++) w -= f(w) / df(w);
    var stiffness = w * w; return { k: stiffness, c: o * 2 * Math.sqrt(stiffness) };
  }
  function springFn(k, c, m) {
    m = m || 1; var zeta = c / (2 * Math.sqrt(k * m)), w0 = Math.sqrt(k / m), g = 1;
    if (zeta < 1) { var x = w0 * Math.sqrt(1 - zeta * zeta), S = (zeta * w0 * g) / x; return function (t) { return 1 - Math.exp(-zeta * w0 * t) * (S * Math.sin(x * t) + g * Math.cos(x * t)); }; }
    if (zeta === 1) return function (t) { return 1 - Math.exp(-w0 * t) * (g + w0 * g * t); };
    var ee = w0 * Math.sqrt(zeta * zeta - 1);
    return function (t) { var r = Math.min(ee * t, 300); return 1 - Math.exp(-zeta * w0 * t) * ((zeta * w0 * g) * Math.sinh(r) + ee * g * Math.cosh(r)) / ee; };
  }
  var easeCache = {};
  function springEasing(duration, bounce) {
    var key = duration + '/' + bounce; if (easeCache[key]) return easeCache[key];
    var s = solveDurationSpring(duration, bounce), fn = springFn(s.k, s.c), n = Math.max(24, Math.round(duration * 60)), pts = [];
    for (var i = 0; i <= n; i++) pts.push(i === n ? 1 : +fn(duration * i / n).toFixed(4));
    return (easeCache[key] = 'linear(' + pts.join(', ') + ')');
  }
  // physics follower used to smooth scroll-linked values (Framer __framer__spring / useSpring)
  function Follower(k, c, m) { this.k = k; this.c = c; this.m = m || 1; this.v = null; this.vel = 0; }
  Follower.prototype.step = function (target, dt) {
    if (this.v === null) { this.v = target; return this.v; }
    var steps = Math.max(1, Math.ceil(dt / 0.004)), h = dt / steps;
    for (var i = 0; i < steps; i++) { var a = (-this.k * (this.v - target) - this.c * this.vel) / this.m; this.vel += a * h; this.v += this.vel * h; }
    if (Math.abs(this.v - target) < 0.001 && Math.abs(this.vel) < 0.01) { this.v = target; this.vel = 0; }
    return this.v;
  };

  /* ------------------------------------------------------------ frame loop (one rAF for everything) */
  var tasks = [];
  function onFrame(fn) { tasks.push(fn); }
  var lastT = performance.now();
  function loop(now) {
    var dt = Math.min(0.05, (now - lastT) / 1000); lastT = now;
    for (var i = 0; i < tasks.length; i++) { try { tasks[i](dt, now); } catch (e) { console.error(e); } }
    requestAnimationFrame(loop);
  }

  /* ------------------------------------------------------------ smooth scroll (Lenis 1.1.9, duration 1) */
  var lenis = null;
  function initLenis() {
    if (!window.Lenis) return;
    lenis = new window.Lenis({ duration: 1 });
    window.FL_LENIS = lenis;   // the v2 shop pauses it while a cake sheet or the cart is open
    document.documentElement.classList.add('lenis');
    onFrame(function (dt, now) { lenis.raf(now); });
    lenis.on('scroll', function () { window.dispatchEvent(new CustomEvent('fl-scroll')); });
  }
  function scrollToHash(hash) {
    if (!hash || hash === '#') return false;
    var id = decodeURIComponent(hash.replace('#', ''));
    // each breakpoint variant repeats its section ids, so aim at the copy that is actually on screen
    var all = $$('[id]').filter(function (e) { return e.id === id; });
    var t = all.filter(function (e) { return e.getBoundingClientRect().height > 0; })[0] || all[0];
    if (!t) return false;
    var off = parseInt(getComputedStyle(t).scrollMarginTop) || 0;
    if (lenis) lenis.scrollTo(t, { offset: -off }); else t.scrollIntoView({ behavior: 'smooth' });
    return true;
  }
  document.addEventListener('click', function (e) {
    var a = e.target.closest && e.target.closest('a[href]');
    if (!a || e.defaultPrevented) return;
    if (a.hasAttribute('data-order')) return;
    var href = a.getAttribute('href');
    var u = new URL(href, location.href);
    if (u.hash && u.pathname.replace(/index\.html$/, '') === location.pathname.replace(/index\.html$/, '') && u.origin === location.origin) {
      if (scrollToHash(u.hash)) { e.preventDefault(); closeMenus(); history.replaceState(null, '', u.hash); }
    }
  });

  /* ------------------------------------------------------------ appear effects */
  function animate(el, from, to, opts) {
    var a = el.animate([from, to], Object.assign({ fill: 'forwards' }, opts));
    a.onfinish = function () { Object.keys(to).forEach(function (k) { el.style[k] = to[k]; }); try { a.cancel(); } catch (e) {} };
    return a;
  }
  function initAppear() {
    // top bar + hero meta: opacity .001 -> 1, tween .8s delay .3 ease [.44,0,.56,1]
    $$('[data-framer-appear-id]').forEach(function (el) {
      var nm = el.getAttribute('data-framer-name');
      if (nm === 'Header Image' || nm === 'Main Content') return;
      animate(el, { opacity: 0.001 }, { opacity: 1 }, { duration: 800, delay: 300, easing: 'cubic-bezier(.44,0,.56,1)' });
    });
    $$('[data-framer-name="Spacedout Copntainer"]').forEach(function (el) {
      if (el.hasAttribute('data-framer-appear-id')) return;
      animate(el, { opacity: 0.001 }, { opacity: 1 }, { duration: 800, delay: 300, easing: 'cubic-bezier(.44,0,.56,1)' });
    });
    // post page: header image y 150 / content y 40, spring duration 1 bounce 0, delay .5
    $$('[data-framer-name="Header Image"], [data-framer-name="Main Content"]').forEach(function (el) {
      var st = el.getAttribute('style') || '';
      var m = st.match(/translateY\(([-\d.]+)px\)/); if (!m || !/opacity:\s*0?\.001/.test(st)) return;
      animate(el, { opacity: 0.001, transform: 'translateY(' + m[1] + 'px)' }, { opacity: 1, transform: 'none' }, { duration: 1000, delay: 500, easing: springEasing(1, 0) });
    });
    // location address: opacity 0, y 50 -> in view (amount .5), tween .8 delay .25 ease [.22,.85,.56,1], once
    var io = new IntersectionObserver(function (es) {
      es.forEach(function (e) {
        if (!e.isIntersecting) return; io.unobserve(e.target);
        animate(e.target, { opacity: 0, transform: 'translateY(50px)' }, { opacity: 1, transform: 'none' }, { duration: 800, delay: 250, easing: 'cubic-bezier(.22,.85,.56,1)' });
      });
    }, { threshold: 0.5 });
    $$('[data-framer-name="Address Text Holder"]').forEach(function (el) { io.observe(el); });
  }

  /* ------------------------------------------------------------ line pop (Framer text effect, tokenization "line") */
  function initLinePop() {
    var boxes = new Set();
    $$('span[style*="scale(0)"]').forEach(function (s) {
      var rt = s.closest('[data-framer-component-type="RichTextContainer"]') || s.parentElement;
      boxes.add(rt);
    });
    var EASE = springEasing(1.5, 0.6);
    var io = new IntersectionObserver(function (es) {
      es.forEach(function (e) {
        if (!e.isIntersecting) return; io.unobserve(e.target);
        var chars = $$('span[style*="scale(0)"]', e.target);
        // group by rendered line
        var lines = [], lastTop = null;
        chars.forEach(function (c) { var t = Math.round(c.offsetTop); if (lastTop === null || Math.abs(t - lastTop) > 2) { lines.push([]); lastTop = t; } lines[lines.length - 1].push(c); });
        lines.forEach(function (line, i) {
          line.forEach(function (c) {
            var from = 'translateX(0px) translateY(0px) scale(0) rotate(0deg) rotateX(0deg) rotateY(10deg)';
            var to = 'translateX(0px) translateY(0px) scale(1) rotate(0deg) rotateX(0deg) rotateY(0deg)';
            var a = c.animate([{ transform: from }, { transform: to }], { duration: 1500, delay: i * 130, easing: EASE, fill: 'forwards' });
            a.onfinish = function () { c.style.transform = 'none'; try { a.cancel(); } catch (x) {} };
          });
        });
      });
    }, { threshold: 0 });
    boxes.forEach(function (b) { if (visible(b) || true) io.observe(b); });
  }

  /* ------------------------------------------------------------ fill text (scroll-tied bottom-up colour wipe) */
  var fills = [];
  function initFill() {
    $$('[data-fill]').forEach(function (host) {
      var cfg = JSON.parse(host.getAttribute('data-fill'));
      host.innerHTML = '';
      var span = document.createElement('span');
      span.className = 'fl-fill';
      host.appendChild(span);
      fills.push({ host: host, span: span, cfg: cfg, fs: 0 });
    });
    layoutFills();
    window.addEventListener('resize', layoutFills);
    if (document.fonts) document.fonts.ready.then(layoutFills);
    onFrame(updateFills);
  }
  var measureCtx = document.createElement('canvas').getContext('2d');
  function layoutFills() {
    var b = bp();
    fills.forEach(function (f) {
      var o = Object.assign({}, f.cfg, b === 'P' ? f.cfg.phone : b === 'T' ? f.cfg.tablet : {});
      f.o = o;
      var text = (o.text || '').toLowerCase();
      f.span.textContent = text;
      f.span.style.textAlign = (o.align || 'Center').toLowerCase();
      var w = f.host.clientWidth || f.host.parentElement.clientWidth;
      var fs;
      if (o.mode === 'Fixed') fs = o.size;
      else {
        measureCtx.font = '700 100px "Big Shoulders Display"';
        var mw = 1; text.split('\n').forEach(function (l) { mw = Math.max(mw, measureCtx.measureText(l).width); });
        fs = w * 0.98 / mw * 100;
      }
      f.span.style.fontSize = fs + 'px';
    });
    updateFills();
  }
  function updateFills() {
    var vh = VH();
    for (var i = 0; i < fills.length; i++) {
      var f = fills[i], o = f.o; if (!o) continue;
      var r = f.host.getBoundingClientRect();
      if (r.bottom < -50 || r.top > vh + 50) { if (f.p !== undefined) continue; }
      var startPx = o.start / 100 * vh, endPx = (o.start - o.dist) / 100 * vh;
      var p = clamp((startPx - r.top) / (startPx - endPx), 0, 1);
      if (p === f.p) continue; f.p = p;
      var w = (p * 1.5 - 0.25) * 100;
      var base = o.base || f.cfg.base, filled = f.cfg.filled;
      f.span.style.backgroundImage = 'linear-gradient(to top,' + filled + ' 0%,' + filled + ' ' + (w - 0.5) + '%,' + base + ' ' + (w + 0.5) + '%,' + base + ' 100%)';
    }
  }

  /* ------------------------------------------------------------ framer parallax speed (y = -scrollY * (speed/100 - 1)) */
  function initParallaxSpeed() {
    if ($('.fl-hc-stage')) return;  // the shop hero places and fades its own text
    var els = $$('[data-framer-name="Description Hero Text"]').map(function (e) { return { el: e, speed: 115 }; });
    onFrame(function () {
      var y = window.scrollY;
      els.forEach(function (o) { if (y < VH() * 1.5) o.el.style.transform = 'translateY(' + (-y * (o.speed / 100 - 1)).toFixed(2) + 'px)'; });
    });
  }

  /* ------------------------------------------------------------ parallax media (lavi ParallaxMedia, 25%) */
  function initParallaxMedia() {
    var items = $$('[data-parallax-media]').map(function (host) {
      var img = host.querySelector('img'); var mover = img ? img.parentElement : null;
      if (mover && mover.parentElement) mover.parentElement.style.overflow = 'hidden';
      return { host: host, mover: mover, pct: +host.getAttribute('data-parallax-media') || 25 };
    }).filter(function (o) { return o.mover; });
    onFrame(function () {
      var vh = VH();
      items.forEach(function (o) {
        var r = o.host.getBoundingClientRect(); if (!r.height || r.bottom < -200 || r.top > vh + 200) return;
        var H = r.height, k = clamp(H * clamp(o.pct, 5, 60) / 100, 40, 480), A = 1 + k / Math.max(H, 1), j = H * (A - 1);
        var p = clamp((vh - r.top) / (vh + r.height), 0, 1);
        o.mover.style.transform = 'translateY(' + mix(-j / 2, j / 2, p).toFixed(2) + 'px) scale(' + A.toFixed(4) + ')';
        o.mover.style.transformOrigin = '50% 50%';
      });
    });
  }

  /* ------------------------------------------------------------ scroll-target scrubs (Framer onScrollTarget, threshold 1) */
  function ranges(refs, threshold) {
    // port of Framer jl(): per ref [max(c,0), min(c+h, nextC-1)] with c = pageTop - 1 - threshold*vh
    var out = [], cs = refs.map(function (r) { return pageTop(r) - 1 - threshold; });
    for (var i = 0; i < refs.length; i++) {
      var c = cs[i], h = refs[i].clientHeight || refs[i].getBoundingClientRect().height, d = Math.max(c + h, 0);
      var next = cs[i + 1];
      out.push([Math.max(c, 0), next === undefined ? d : Math.min(d, Math.max(next - 1, 0))]);
    }
    return out;
  }
  function interp(x, rs, vals) { // vals.length = rs.length + 1
    if (x <= rs[0][0]) return vals[0];
    for (var i = 0; i < rs.length; i++) {
      var a = rs[i][0], b = rs[i][1];
      if (x <= b) return x < a ? vals[i] : (b > a ? mix(vals[i], vals[i + 1], (x - a) / (b - a)) : vals[i + 1]);
      if (i + 1 < rs.length && x < rs[i + 1][0]) return vals[i + 1];
    }
    return vals[vals.length - 1];
  }
  var scrubs = [];
  function initScrubs() {
    // merch: card flips on X through 6 markers, product swaps at 3 switch markers
    $$('[data-flip]').forEach(function (stage) {
      var cfg = JSON.parse(stage.getAttribute('data-flip'));
      var sec = stage.closest('[data-framer-name="Merch Section"]') || document;
      var refs = cfg.markers.map(function (n) { return $('[data-framer-name="' + n + '"]', sec); });
      var sw = cfg.switch.map(function (n) { return $('[data-framer-name="' + n + '"]', sec); });
      var faces = $$('.fl-face', stage);
      var content = stage.closest('[data-framer-name="Content"]') || stage.parentElement;
      var f = new Follower(500, 60, 1);
      scrubs.push({
        active: function () { return refs[0] && visible(refs[0]); },
        measure: function () { this.rs = ranges(refs, VH()); this.ss = sw.map(function (s) { return pageTop(s) - 1 - VH(); }); },
        update: function (y, dt) {
          var a = f.step(interp(y, this.rs, [0].concat(cfg.angles)), dt);
          stage.style.transform = 'perspective(1000px) rotateX(' + a.toFixed(3) + 'deg)';
          var k = 0; this.ss.forEach(function (s) { if (y >= s) k++; });
          if (k !== this.k) { this.k = k; faces.forEach(function (fc, i) { fc.classList.toggle('is-on', i === k); }); }
        }
      });
    });
    // feed: images spread from the stack as "Images Trigger" passes; centre card fades/scales in on "Text"
    var feed = $('[data-framer-name="Scroll Anim Section"]');
    if (feed) {
      var trig = $('[data-framer-name="Images Trigger"]', feed), textTrig = $('[data-framer-name="Text"]', trig);
      var T = {
        D: { 'Image 2': [.6, 405, 206], 'Image 3': [.5, 257, 258], 'Image 4': [.5, 416, -211], 'Image 5': [.55, 239, -227], 'Image 6': [.6, -288, 153], 'Image 7': [.6, -439, 202], 'Image 8': [.6, -478, -279], 'Image 1': [.6, -346, -219] },
        P: { 'Image 2': [.6, 116, 85], 'Image 3': [.5, 149, 147], 'Image 4': [.5, 158, -101], 'Image 5': [.55, 136, -195], 'Image 6': [.6, -129, 20], 'Image 7': [.6, -131, 182], 'Image 8': [.6, -124, -180], 'Image 1': [.6, -150, -100] }
      };
      var imgs = $$('[data-framer-name="Images"] > .ssr-variant > [data-framer-name^="Image "]', feed).filter(function (e) { return !e.querySelector('[data-framer-name^="Image "]'); });
      // the last "Image 1" is the static base under the stack (plain image, no transform)
      var movers = imgs.slice(0, 8).map(function (el) { return { el: el, n: el.getAttribute('data-framer-name'), f: [new Follower(400, 40), new Follower(400, 40), new Follower(400, 40)] }; });
      var text = $('[data-framer-name="Sticky"] > [data-framer-name="Text"]', feed);
      var tf = [new Follower(400, 40), new Follower(400, 40)];
      scrubs.push({
        active: function () { return !!trig; },
        measure: function () { this.r1 = ranges([trig], VH()); this.r2 = textTrig ? ranges([textTrig], VH()) : this.r1; },
        update: function (y, dt) {
          var tb = bp() === 'P' ? T.P : T.D, rs = this.r1;
          movers.forEach(function (m) {
            var t = tb[m.n]; if (!t) return;
            var s = m.f[0].step(interp(y, rs, [1, t[0]]), dt), x = m.f[1].step(interp(y, rs, [0, t[1]]), dt), yy = m.f[2].step(interp(y, rs, [0, t[2]]), dt);
            m.el.style.transform = 'translate(' + x.toFixed(2) + 'px,' + yy.toFixed(2) + 'px) scale(' + s.toFixed(4) + ')';
          });
          if (text) {
            var o = tf[0].step(interp(y, this.r2, [0, 1]), dt), sc = tf[1].step(interp(y, this.r2, [0.9, 1]), dt);
            text.style.opacity = o.toFixed(3); text.style.transform = 'scale(' + sc.toFixed(4) + ')';
          }
        }
      });
    }
    // reviews: each card scales .5 -> 1 from "top enters viewport bottom" to "bottom reaches viewport bottom"
    $$('[data-framer-name="Review holder"] [data-framer-name="Image 1"] > *, [data-framer-name="Review holder"] [data-framer-name="Image 2"] > *').forEach(function (wrap) {
      var card = wrap.querySelector('[class*="-container"]') || wrap;
      if (!card.closest('[data-framer-name="Reviews Section"]')) return;
      var f = new Follower(500, 60, 1);
      scrubs.push({
        active: function () { return visible(card); },
        measure: function () {},
        update: function (y, dt) {
          var r = card.getBoundingClientRect(), vh = VH();
          var p = r.height ? clamp((vh - r.top) / r.height, 0, 1) : 1;
          var s = f.step(mix(0.5, 1, p), dt);
          card.style.transform = 'scale(' + s.toFixed(4) + ')';
        }
      });
    });
    function measureAll() { scrubs.forEach(function (s) { if (s.active()) s.measure(); }); }
    measureAll();
    window.addEventListener('resize', measureAll);
    window.addEventListener('load', measureAll);
    setTimeout(measureAll, 1500);
    onFrame(function (dt) { var y = window.scrollY; scrubs.forEach(function (s) { if (s.rs !== undefined || s.r1 !== undefined || s.update.length) { if (s.active()) s.update(y, dt); } }); });
  }

  /* ------------------------------------------------------------ scroll cue loop (y 0 <-> 20, 1s linear, mirror) */
  function initLoop() {
    $$('.framer-ddg3de').forEach(function (el) { el.animate([{ transform: 'translateY(0px)' }, { transform: 'translateY(20px)' }], { duration: 1000, iterations: Infinity, direction: 'alternate', easing: 'linear' }); });
  }

  /* ------------------------------------------------------------ curved marquee (SVG textPath) */
  function initMarquees() {
    $$('[data-marquee]').forEach(function (host) {
      var cfg = JSON.parse(host.getAttribute('data-marquee'));
      var svg = host.querySelector('svg'); if (!svg) return;
      var tp = svg.querySelector('textPath'), measure = svg.querySelector('text');
      if (!tp || !measure) return;
      var unit = cfg.text.replace(/\s+$/, '') + ' ';
      measure.textContent = unit;
      var st = { offset: 0, vel: 0, scrollSpeed: 0, last: window.scrollY, drag: false, lastX: 0, dir: cfg.dir || 'right', len: 0 };
      function fillText() {
        st.len = measure.getComputedTextLength();
        if (!st.len) return;
        var n = Math.ceil(4000 / st.len) + 6, s = ''; for (var i = 0; i < n; i++) s += unit;
        tp.textContent = s;
        if (!st.offset) st.offset = -st.len;
      }
      fillText(); if (document.fonts) document.fonts.ready.then(fillText);
      new ResizeObserver(fillText).observe(host);
      window.addEventListener('scroll', function () { var y = window.scrollY, d = clamp(y - st.last, -150, 150); st.last = y; st.scrollSpeed += d * 0.1; }, { passive: true });
      if (cfg.interactive) {
        host.style.cursor = 'grab';
        host.addEventListener('pointerdown', function (e) { st.drag = true; st.lastX = e.clientX; st.vel = 0; host.setPointerCapture(e.pointerId); host.style.cursor = 'grabbing'; });
        host.addEventListener('pointermove', function (e) { if (!st.drag) return; var d = e.clientX - st.lastX; st.lastX = e.clientX; st.vel = d * 1.5; if (Math.abs(d) > 0.2) st.dir = d > 0 ? 'right' : 'left'; });
        var up = function () { st.drag = false; host.style.cursor = 'grab'; };
        host.addEventListener('pointerup', up); host.addEventListener('pointercancel', up); host.addEventListener('pointerleave', up);
      }
      var speed = cfg.speed || 1;
      onFrame(function () {
        var e = st.len; if (!e) return;
        var i = st.offset;
        if (!st.drag) { var s = st.dir === 'right' ? speed : -speed, n = st.scrollSpeed; st.scrollSpeed *= 0.9; if (Math.abs(st.scrollSpeed) < 0.001) st.scrollSpeed = 0; i += s + n; }
        else { i += st.vel; st.vel *= 0.85; if (Math.abs(st.vel) < 0.01) st.vel = 0; }
        i = (i % e - e) % e; st.offset = i;
        tp.setAttribute('startOffset', i + 'px');
      });
    });
  }

  /* ------------------------------------------------------------ team ticker (velocity 1, scroll-sync 5, drag .02) */
  function initTicker() {
    $$('[data-ticker]').forEach(function (host) {
      var cfg = JSON.parse(host.getAttribute('data-ticker'));
      var track = host.querySelector('[style*="touch-action"]') || host.firstElementChild && host.firstElementChild.firstElementChild;
      if (!track) return;
      var o = 0, lastY = window.scrollY, vel = new Follower(400, 50, 1), drag = null;
      track.style.cursor = 'grab';
      track.addEventListener('pointerdown', function (e) { drag = e.clientX; track.setPointerCapture(e.pointerId); });
      track.addEventListener('pointermove', function (e) { if (drag === null) return; o += (e.clientX - drag) * cfg.drag; drag = e.clientX; });
      ['pointerup', 'pointercancel'].forEach(function (t) { track.addEventListener(t, function () { drag = null; }); });
      onFrame(function (dt) {
        var y = window.scrollY, sv = dt > 0 ? (y - lastY) / dt : 0; lastY = y;
        var c = vel.step(sv, dt) / 1000 * 5;
        var r = dt * cfg.velocity; r += r * c; o += r;
        var w = ((o - -50) % 50 + 50) % 50 + -50;
        track.style.transform = 'translateX(' + w.toFixed(3) + '%)';
      });
    });
  }

  /* ------------------------------------------------------------ gallery (5s autoplay, fade, thumbnail outline spring 400/32) */
  function initGallery() {
    $$('[data-gallery]').forEach(function (host) {
      $$(':scope > .ssr-variant', host).concat(host.querySelector('.ssr-variant') ? [] : [host]).forEach(function (root) {
        var stage = root.querySelector('[style*="position:sticky"]') || root;
        var layers = $$(':scope > div', stage).filter(function (d) { return d.querySelector(':scope > img'); });
        var dock = $$(':scope > div', stage).filter(function (d) { return /cursor:\s*grab/.test(d.getAttribute('style') || ''); })[0];
        if (!layers.length || !dock) return;
        var thumbs = $$('[style*="cursor:pointer"]', dock);
        var outline = dock.querySelector('[style*="border:"][style*="solid"]');
        var idx = 0, timer = 0;
        layers.forEach(function (l, i) { l.style.transition = 'opacity .3s ease-out'; });
        function go(i) {
          if (i === idx) return;
          layers[idx].style.opacity = 0; layers[idx].style.pointerEvents = 'none'; layers[idx].style.zIndex = 0;
          layers[i].style.opacity = 1; layers[i].style.pointerEvents = 'auto'; layers[i].style.zIndex = 1;
          if (outline && thumbs[i]) {
            var a = outline.getBoundingClientRect();
            thumbs[i].insertBefore(outline, thumbs[i].firstChild);
            var b = outline.getBoundingClientRect();
            outline.animate([{ transform: 'translate(' + (a.left - b.left) + 'px,' + (a.top - b.top) + 'px)' }, { transform: 'none' }], { duration: 550, easing: springEasing(0.55, 0.15) });
          }
          idx = i;
        }
        function start() { clearInterval(timer); timer = setInterval(function () { go((idx + 1) % layers.length); }, (JSON.parse(host.getAttribute('data-gallery')).interval || 5) * 1000); }
        thumbs.forEach(function (t, i) { t.addEventListener('click', function () { go(i); start(); }); });
        start();
      });
    });
  }

  /* ------------------------------------------------------------ menu tabs + grids */
  var tabSound = null;
  function playTab() {
    try { if (!tabSound) { tabSound = new Audio(BASE + 'media/tab-click.wav'); tabSound.volume = 0.5; } tabSound.currentTime = 0; var p = tabSound.play(); if (p && p.catch) p.catch(function () {}); } catch (e) {}
  }
  var SEL = 'framer-v-136k2ae', UNSEL = 'framer-v-dqrllt';
  function setTabLook(t, on) {
    t.classList.toggle(SEL, on); t.classList.toggle(UNSEL, !on);
    t.setAttribute('data-framer-name', on ? 'Desktop / Selected' : 'Desktop / Unselected');
    t.setAttribute('aria-selected', on ? 'true' : 'false');
  }
  function initTabs() {
    $$('[data-menu-grid], [data-journal-grid]').forEach(function (comp) {
      var tabs = $$('[data-tab]', comp);
      var items = $$('[data-cats]', comp);
      var journal = comp.hasAttribute('data-journal-grid');
      var pageSize = +(comp.getAttribute('data-page-size') || 0), shown = pageSize;
      var more = journal ? comp.querySelector('button') : null;
      var cur = comp.getAttribute('data-default-tab') || (tabs[0] && tabs[0].getAttribute('data-tab'));
      function apply() {
        tabs.forEach(function (t) { setTabLook(t, t.getAttribute('data-tab') === cur); });
        var n = 0;
        items.forEach(function (it) {
          var cats = it.getAttribute('data-cats').split('|');
          var ok = cur === 'all' || cats.indexOf(cur) >= 0;
          if (ok) n++;
          it.style.display = ok && (!pageSize || n <= shown) ? '' : 'none';
        });
        if (more) more.parentElement.style.display = pageSize && n > shown ? '' : 'none';
        window.dispatchEvent(new Event('resize'));
      }
      tabs.forEach(function (t) {
        t.addEventListener('mouseenter', function () { playTab(); if (t.getAttribute('data-tab') !== cur) setTabLook(t, true); });
        t.addEventListener('mouseleave', function () { if (t.getAttribute('data-tab') !== cur) setTabLook(t, false); });
        t.addEventListener('click', function () { cur = t.getAttribute('data-tab'); shown = pageSize; apply(); });
        t.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); t.click(); } });
      });
      if (more) more.addEventListener('click', function (e) { e.preventDefault(); shown += pageSize; apply(); });
      apply();
    });
  }

  /* ------------------------------------------------------------ menu (toggle grows into the link panel) */
  var menus = [];
  function closeMenus() { menus.forEach(function (m) { m.set(false); }); }
  function initMenu() {
    var links = [];
    try { links = JSON.parse(document.body.getAttribute('data-menu') || '[]'); } catch (e) {}
    $$('[data-framer-name="desktop_closed"], [data-framer-name="mobile_closed"]').forEach(function (root) {
      var mobile = root.getAttribute('data-framer-name') === 'mobile_closed';
      var CLOSED = mobile ? 'framer-v-6dr2m9' : 'framer-v-p3rn01', OPEN = mobile ? 'framer-v-14kffds' : 'framer-v-zyjedm';
      var box = root.querySelector('.framer-15cudks'), dot = root.querySelector('.framer-1sjx54v');
      var list = document.createElement('div');
      list.className = 'framer-af4jet fl-menu-list';
      links.forEach(function (l, i) {
        var row = document.createElement('div');
        row.className = 'fl-menu-item';
        row.innerHTML = '<p class="framer-text framer-styles-preset-c4685t" dir="auto"><a class="framer-text framer-styles-preset-14egevq" href="' + l[1] + '">' + l[0] + '</a></p>';
        list.appendChild(row);
      });
      var open = false;
      function set(v, instant) {
        if (v === open) return;
        var a = root.getBoundingClientRect();
        open = v;
        root.classList.toggle(OPEN, v); root.classList.toggle(CLOSED, !v);
        root.setAttribute('data-framer-name', v ? (mobile ? 'mobile' : 'desktop') : (mobile ? 'mobile_closed' : 'desktop_closed'));
        root.classList.toggle('fl-open', v);
        if (v) root.appendChild(list); else if (list.parentNode) list.parentNode.removeChild(list);
        var b = root.getBoundingClientRect();
        if (!instant) {
          root.animate([{ width: a.width + 'px', height: a.height + 'px' }, { width: b.width + 'px', height: b.height + 'px' }], { duration: 300, easing: 'cubic-bezier(.44,0,.56,1)' });
          if (dot) dot.animate([{ width: v ? '8px' : '24px' }, { width: v ? '24px' : '8px' }], { duration: 300, easing: 'cubic-bezier(.44,0,.56,1)' });
        }
      }
      menus.push({ set: set });
      if (!mobile) {
        root.addEventListener('mouseenter', function () { if (matchMedia('(hover: hover)').matches) set(true); });
        root.addEventListener('mouseleave', function () { set(false); });
      }
      (box || root).addEventListener('click', function (e) { e.stopPropagation(); set(!open); });
      root.setAttribute('role', 'button'); root.setAttribute('aria-label', 'Menu');
      list.addEventListener('click', function (e) { if (e.target.closest('a')) setTimeout(function () { set(false); }, 50); });
    });
    document.addEventListener('click', function (e) { if (!e.target.closest('[class*="framer-t10Hw"]')) closeMenus(); });
  }

  /* ------------------------------------------------------------ custom cursor (spring 500/60, placed below-centre) */
  function initCursor() {
    if (!matchMedia('(hover: hover) and (pointer: fine)').matches) return;
    var el = document.createElement('div');
    el.className = 'fl-cursor';
    el.innerHTML = '<div class="fl-cursor-dot"><img alt="" src="' + BASE + 'img/cloud-sticker.png"></div><div class="fl-cursor-label"></div>';
    document.body.appendChild(el);
    document.documentElement.classList.add('fl-cursor-on');
    var label = el.querySelector('.fl-cursor-label');
    var fx = new Follower(500, 60), fy = new Follower(500, 60), mx = -100, my = -100, seen = false;
    window.addEventListener('mousemove', function (e) {
      mx = e.clientX; my = e.clientY; if (!seen) { seen = true; el.style.opacity = 1; }
      var t = e.target.closest && e.target.closest('[data-framer-cursor], [data-cursor]');
      var kind = t ? (t.getAttribute('data-cursor') || ({ uboxnz: 'order', it3q6q: 'read', e7m6hv: 'brown', '13zxm0d': 'dot' })[t.getAttribute('data-framer-cursor')] || 'dot') : 'dot';
      if (e.target.closest && e.target.closest('[data-order]')) kind = 'order';
      if (kind !== el.getAttribute('data-kind')) {
        el.setAttribute('data-kind', kind);
        label.textContent = kind === 'order' ? 'order now' : kind === 'read' ? 'read now' : '';
      }
    }, { passive: true });
    document.addEventListener('mouseleave', function () { el.style.opacity = 0; seen = false; });
    onFrame(function (dt) {
      var x = fx.step(mx, dt), y = fy.step(my, dt);
      el.style.transform = 'translate(' + x.toFixed(1) + 'px,' + y.toFixed(1) + 'px)';
    });
  }

  /* ------------------------------------------------------------ clock */
  function initClock() {
    $$('[data-clock]').forEach(function (host) {
      var p = host.querySelector('p') || host;
      var fmt = new Intl.DateTimeFormat('en-US', { hour: 'numeric', minute: 'numeric', hour12: true, timeZone: host.getAttribute('data-clock') });
      function tick() { p.textContent = fmt.format(new Date()); var n = new Date(); setTimeout(tick, 1000 - n.getMilliseconds() + 5); }
      p.style.visibility = 'visible';
      tick();
    });
  }

  /* ------------------------------------------------------------ physics + 3D mounts */
  function initPhysics() {
    if (!window.FluffedPhysics) return;
    $$('[data-pills]').forEach(function (host) {
      var o = JSON.parse(host.getAttribute('data-pills'));
      host.innerHTML = '';
      var b = bp();
      if (b === 'P') { o.borderWidth = o.borderWidthPhone || o.borderWidth; o.fontSize = o.fontSizePhone || o.fontSize; }
      if (b !== 'D') o.mouseInteraction = false;
      try { window.FluffedPhysics.pills(host, o); } catch (e) { console.error(e); }
    });
    $$('[data-emitter]').forEach(function (host) {
      var o = JSON.parse(host.getAttribute('data-emitter'));
      host.innerHTML = '';
      if (bp() === 'P') o.size = o.sizePhone || o.size;
      o.images = [o.image]; o.backgroundColor = 'rgba(0,0,0,0)'; o.defaultColor = '#fbf5e8';
      try { window.FluffedPhysics.emitter(host, o); } catch (e) { console.error(e); }
    });
  }

  /* ------------------------------------------------------------ hover states */
  function initHovers() {
    // neubrutal buttons: face drops 4px into its hard shadow (component spring .4 / bounce .2)
    var E = springEasing(0.4, 0.2);
    $$('a[data-framer-name="Hover Default"], button[data-framer-name="Hover Default"]').forEach(function (btn) {
      var face = btn.firstElementChild; if (!face) return;
      var sh = getComputedStyle(face).boxShadow;
      var m = sh && sh.match(/^(rgba?\([^)]*\))/);
      var col = m ? m[1] : 'transparent';
      var on = { transform: 'translate(4px,4px)', boxShadow: col + ' 0px 0px 0px 0px' }, off = { transform: 'translate(0px,0px)', boxShadow: col + ' 4px 4px 0px 0px' };
      btn.addEventListener('mouseenter', function () { face.animate([off, on], { duration: 400, easing: E, fill: 'forwards' }); });
      btn.addEventListener('mouseleave', function () { face.animate([on, off], { duration: 400, easing: E, fill: 'forwards' }); });
    });
  }

  /* ------------------------------------------------------------ order: CTAs to the form, menu popup, Google Sheet, WhatsApp */
  var CAKES = {}; (F.cakes || []).forEach(function (c) { CAKES[c.slug] = c; });
  var SIZES = [['slice', 'a slice', 'slice', 'Slice'], ['w75', '7.5" whole', 'serves 6 to 8', '7.5" whole'], ['w10', '10" whole', 'serves 10 to 15', '10" whole']];
  var KEY = 'fl-pick-v2'; // a cake picked on another page, carried over to the form on the home page
  function money(n) { return 'RM' + n.toFixed(0); }
  function esc(t) { return String(t).replace(/[&<>"']/g, function (ch) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]; }); }
  function size(k) { return SIZES.filter(function (s) { return s[0] === k; })[0] || null; }
  function sizeLabel(k) { var s = size(k); return s ? s[1] : ''; }
  function homeUrl() { return F.page === 'home' ? '' : BASE + 'index.html'; }
  function forms() { return $$('[data-order-form]'); }

  // branches: the one picked is remembered for next time; the hint shows its hours and address
  var BRANCHES = {}; (F.branches || []).forEach(function (b) { BRANCHES[b.name] = b; });
  var BKEY = 'fl-branch';
  function hm(s) { var p = s.split(':').map(Number), h = p[0] % 24; return (((h + 11) % 12) + 1) + (p[1] ? ':' + String(p[1]).padStart(2, '0') : '') + (h < 12 ? ' am' : ' pm'); }
  function weekText(hours) {
    var DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'], runs = [];
    [1, 2, 3, 4, 5, 6, 0].forEach(function (d) {
      var t = hours[d] ? hm(hours[d][0]) + ' to ' + hm(hours[d][1]) : 'closed', r = runs[runs.length - 1];
      if (r && r.t === t) r.days.push(d); else runs.push({ t: t, days: [d] });
    });
    if (runs.length === 1) return 'Daily, ' + runs[0].t;
    return runs.map(function (r) {
      var a = DAYS[r.days[0]], b = DAYS[r.days[r.days.length - 1]];
      return (r.days.length === 1 ? a : r.days.length === 2 ? a + ' and ' + b : a + ' to ' + b) + ', ' + r.t;
    }).join(' · ');
  }
  function paintBranch(form) {
    var sel = form.querySelector('[name="branch"]'), hint = form.querySelector('[data-branch-hint]');
    var b = sel && BRANCHES[sel.value];
    // address without the postcode and city, to keep the hint short
    if (hint) hint.textContent = b ? weekText(b.hours) + '. ' + b.address.replace(/,\s*\d{5}\s.*$/, '') : 'The branch that makes your cake.';
  }
  function savedBranch(form) {
    var sel = form.querySelector('[name="branch"]'), v = null;
    try { v = localStorage.getItem(BKEY); } catch (e) {}
    if (sel && !sel.value && v && BRANCHES[v]) sel.value = v;
  }
  function liveForm() { return forms().filter(function (f) { return f.getClientRects().length > 0; })[0] || forms()[0]; }

  // every order CTA (cake cards, "order now", menu rows) goes straight to the form with that cake picked
  function goOrder(slug, sz) {
    // v2 (online shop): the cake opens in the shop's cake sheet instead
    // the shop lives on the homepage; from any other page, go there with this cake open
    if (F.shop) { if (window.FV && window.FV.openCake) window.FV.openCake(slug, sz); else location.href = homeUrl() + '#cake=' + slug; return; }
    if (forms().length) {
      pick(slug, sz);
      scrollToHash('#location');
      history.replaceState(null, '', '#location');
    } else {
      try { localStorage.setItem(KEY, JSON.stringify({ slug: slug, size: sz || '' })); } catch (e) {}
      location.href = homeUrl() + '#location';
    }
  }

  // "see menu": the cake catalogue in a popup, closes back to the form
  var menuEl = null, menuFrom = null;
  function buildMenu() {
    menuEl = document.createElement('div');
    menuEl.className = 'fl-sheet fl-sheet--menu';
    menuEl.setAttribute('role', 'dialog'); menuEl.setAttribute('aria-modal', 'true'); menuEl.setAttribute('aria-hidden', 'true');
    menuEl.setAttribute('aria-label', 'Cake menu');
    menuEl.innerHTML = '<div class="fl-sheet-scrim" data-close></div>' +
      '<div class="fl-sheet-card">' +
      '<div class="fl-sheet-head"><span>cake menu</span><button class="fl-sheet-x" type="button" data-close aria-label="Close menu">×</button></div>' +
      '<div class="fl-menu-pages" data-lenis-prevent tabindex="0">' +
      (F.menu || []).map(function (src, i) { return '<img src="' + BASE + src + '" width="1191" height="1684" loading="' + (i < 2 ? 'eager' : 'lazy') + '" decoding="async" alt="Cake menu, page ' + (i + 1) + '">'; }).join('') +
      '</div></div>';
    document.body.appendChild(menuEl);
    menuEl.addEventListener('click', function (e) { if (e.target.closest('[data-close]')) closeMenu(); });
  }
  function openMenu(from) {
    if (!menuEl) buildMenu();
    menuFrom = from || null;
    menuEl.classList.add('is-open'); menuEl.setAttribute('aria-hidden', 'false');
    if (lenis) lenis.stop();
    setTimeout(function () { var x = menuEl.querySelector('.fl-sheet-x'); x && x.focus({ preventScroll: true }); }, 50);
  }
  function closeMenu() {
    if (!menuEl || !menuEl.classList.contains('is-open')) return;
    menuEl.classList.remove('is-open'); menuEl.setAttribute('aria-hidden', 'true');
    if (lenis) lenis.start();
    if (menuFrom) menuFrom.focus({ preventScroll: true });
  }
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape') closeMenu(); });

  // order chip next to the menu toggle (same 40px tile as the toggle); shows once a cake is picked
  var chips = [];
  function initChip() {
    $$('[data-framer-name="desktop_closed"], [data-framer-name="mobile_closed"]').forEach(function (m) {
      var chip = document.createElement('a');
      chip.className = 'fl-chip'; chip.href = homeUrl() + (F.shop ? '#gridmenu' : '#location');
      chip.innerHTML = '<span>' + (F.shop ? 'cart' : 'order') + '</span><b>0</b>';
      chip.setAttribute('aria-label', F.shop ? 'Your cart' : 'Your order');
      // v2: the chip is the shop's cart button
      if (F.shop) chip.addEventListener('click', function (e) { if (window.FV) { e.preventDefault(); window.FV.openCart(); } });
      // absolutely placed beside the toggle so it never moves the template's layout
      var host = m.parentElement; if (getComputedStyle(host).position === 'static') host.style.position = 'relative';
      host.appendChild(chip);
      chips.push(chip);
    });
  }
  // pages without the shop code (journal, legal) still show how many cakes wait in the cart
  function storedCartCount() {
    try { return (JSON.parse(localStorage.getItem('fl2-cart')) || []).reduce(function (a, l) { return a + (l.qty || 0); }, 0); } catch (e) { return 0; }
  }
  function renderChips() {
    var f = liveForm(), n = f && CAKES[vals(f).cake] && !f.classList.contains('fl-sent') ? 1 : 0;
    if (F.shop) n = window.FV ? window.FV.cartCount() : storedCartCount();
    chips.forEach(function (c) { c.querySelector('b').textContent = n; c.classList.toggle('is-on', n > 0); });
  }
  if (F.shop) document.addEventListener('v:cart', function () { renderChips(); });
  document.addEventListener('click', function (e) {
    var o = e.target.closest && e.target.closest('[data-order]');
    if (o) { e.preventDefault(); goOrder(o.getAttribute('data-order'), o.getAttribute('data-size') || ''); return; }
    var m = e.target.closest && e.target.closest('[data-menu-open]');
    if (m) { e.preventDefault(); openMenu(m); }
  });
  document.addEventListener('keydown', function (e) {
    if ((e.key === 'Enter' || e.key === ' ') && e.target.matches && e.target.matches('[data-order][role="button"]:not(a)')) { e.preventDefault(); e.target.click(); }
  });

  // ---- the form
  var BTN = { D: 'framer-v-r9l9dc', I: 'framer-v-inkc0h' };
  function vals(form) {
    var v = function (n) { var i = form.querySelector('[name="' + n + '"]'); return i ? i.value.trim() : ''; };
    return { name: v('name'), phone: v('phone'), branch: v('branch'), cake: v('cake'), size: v('size'), handover: v('handover'), extras: v('extras') || 'None',
      note: v('note'), comment: v('comment'), website: v('website') };
  }
  function complete(f) { return !!(f.name && f.phone.replace(/\D/g, '').length >= 9 && (!F.branches || BRANCHES[f.branch]) && CAKES[f.cake] && size(f.size) && f.handover); }
  function pick(slug, sz) {
    forms().forEach(function (form) {
      if (form.classList.contains('fl-sent')) resetForm(form);
      var c = form.querySelector('[name="cake"]'), s = form.querySelector('[name="size"]');
      if (c) c.value = slug;
      if (s && sz) s.value = sz;
      paintForm(form);
    });
    renderChips();
  }
  function btnLabel(form, text) {
    var btn = form.querySelector('button[type="submit"]');
    var lbl = btn && (btn.querySelector('[data-btn-label] p, [data-btn-label] h6, [data-btn-label] h5') || btn.querySelector('p, h6'));
    if (lbl) lbl.textContent = text;
  }
  function validate(form) {
    var f = vals(form), ok = complete(f);
    var btn = form.querySelector('button[type="submit"]'); if (!btn) return ok;
    var busy = form.classList.contains('is-busy');
    btn.classList.toggle(BTN.I, !ok || busy);
    btn.setAttribute('data-framer-name', ok && !busy ? 'Default' : 'Incomplete');
    btn.classList.toggle('fl-ready', ok && !busy);
    btnLabel(form, busy ? 'Sending your order…' : !CAKES[f.cake] ? 'Pick a cake' : ok ? (F.orderUrl ? 'Place order' : 'Send order on WhatsApp') : 'Fill out the form');
    btn.setAttribute('aria-disabled', ok && !busy ? 'false' : 'true');
    return ok;
  }
  function qrBlock(price, text) {
    return '<div class="fl-qr"><div class="fl-qr-box" aria-label="Payment QR placeholder"><span>DuitNow QR</span><small>placeholder</small></div><p>' + text + '</p></div>';
  }
  function paintForm(form) {
    var f = vals(form), c = CAKES[f.cake];
    var s = form.querySelector('[name="size"]');
    if (s) $$('option', s).forEach(function (o) { if (o.value) o.textContent = sizeLabel(o.value) + (c ? ' · ' + money(c[o.value]) : ''); });
    $$('select', form).forEach(function (el) { el.classList.toggle('is-empty', !el.value); });
    paintBranch(form);
    var box = form.querySelector('[data-order-summary]');
    if (box && !form.classList.contains('fl-sent')) {
      if (!c) box.innerHTML = '<div class="fl-order-empty"><p>No cake picked yet.</p><button type="button" data-menu-open>see menu</button></div>';
      else box.innerHTML = '<div class="fl-order-list"><div class="fl-order-row is-single"><span class="fl-order-name">' + esc(c.name) +
        '<small>' + (f.size ? sizeLabel(f.size) : 'pick a size') + '</small></span><span class="fl-order-price">' + (f.size ? money(c[f.size]) : '') + '</span></div></div>';
    }
    validate(form);
  }
  function waOrder(f) {
    var c = CAKES[f.cake];
    return ['Hi! I’d like to order a cake:', '', 'Branch: ' + (f.branch || '-'), 'Cake: ' + c.name, 'Size: ' + sizeLabel(f.size) + ' (' + money(c[f.size]) + ')',
      'Delivery or self pickup: ' + f.handover, 'Candle / knife: ' + f.extras, 'Note on cake: ' + (f.note || '-'), 'Comment: ' + (f.comment || '-'),
      '', 'Name: ' + f.name, 'Phone: ' + f.phone].join('\n');
  }
  function sent(form, no, f) {
    var c = CAKES[f.cake], price = c[f.size];
    var msg = 'Hi! Here’s my payment receipt for order #' + no + ' (' + c.name + ', ' + sizeLabel(f.size) + ', ' + money(price) + (f.branch ? ', ' + f.branch + ' branch' : '') + '). Name: ' + f.name + '.';
    form.classList.add('fl-sent');
    form.querySelector('[data-order-summary]').innerHTML =
      '<div class="fl-order-done"><b>Order #' + no + ' received</b><p>Thanks, ' + esc(f.name) + '! ' + esc(c.name) + ', ' + sizeLabel(f.size) + (f.branch ? ', from our ' + esc(f.branch) + ' branch' : '') + '. We’ll WhatsApp you to confirm.</p></div>' +
      qrBlock(price, 'Scan to pay <b>' + money(price) + '</b>, then send your payment receipt on WhatsApp.') +
      '<div class="fl-order-actions"><a class="fl-btn fl-wa" href="https://wa.me/' + F.wa + '?text=' + encodeURIComponent(msg) + '" target="_blank" rel="noopener"><span class="fl-btn-face">send receipt on WhatsApp</span></a>' +
      '<button type="button" class="fl-order-again" data-again>order another cake</button></div>';
    renderChips();
  }
  function failed(form, f) {
    var box = form.querySelector('[data-order-summary]');
    var note = document.createElement('div');
    note.className = 'fl-order-error'; note.setAttribute('role', 'alert');
    note.innerHTML = '<p>Your order didn’t go through. Check your connection and try again, or send it to us on WhatsApp.</p>' +
      '<a href="https://wa.me/' + F.wa + '?text=' + encodeURIComponent(waOrder(f)) + '" target="_blank" rel="noopener">send on WhatsApp</a>';
    var old = box.querySelector('.fl-order-error'); if (old) old.remove();
    box.appendChild(note);
  }
  function resetForm(form) {
    form.reset();
    savedBranch(form);
    form.classList.remove('fl-sent');
    paintForm(form);
    renderChips();
  }
  function submitOrder(form) {
    var f = vals(form), c = CAKES[f.cake];
    if (!F.orderUrl) { window.open('https://wa.me/' + F.wa + '?text=' + encodeURIComponent(waOrder(f)), '_blank', 'noopener'); return; }
    if (form.classList.contains('is-busy')) return;
    form.classList.add('is-busy'); validate(form);
    try { if (f.branch) localStorage.setItem(BKEY, f.branch); } catch (e) {}
    var body = new URLSearchParams({ name: f.name, phone: f.phone, branch: f.branch, cake: c.name, size: size(f.size)[3], price: String(c[f.size]),
      handover: f.handover, extras: f.extras, note: f.note, comment: f.comment, website: f.website });
    fetch(F.orderUrl, { method: 'POST', body: body })
      .then(function (r) { return r.json(); })
      .then(function (j) { if (!j || !j.ok) throw new Error((j && j.error) || 'failed'); form.classList.remove('is-busy'); sent(form, j.order, f); })
      .catch(function () { form.classList.remove('is-busy'); validate(form); failed(form, f); });
  }
  function initOrderForm() {
    forms().forEach(function (form) {
      var redo = function (e) {
        if (e.target.name === 'cake' || e.target.name === 'size') paintForm(form); else validate(form);
        if (e.target.name === 'branch') { paintBranch(form); e.target.classList.toggle('is-empty', !e.target.value); }
        renderChips();
      };
      form.addEventListener('input', redo);
      form.addEventListener('change', redo);
      form.addEventListener('click', function (e) { if (e.target.closest('[data-again]')) { e.preventDefault(); resetForm(form); } });
      form.addEventListener('submit', function (e) {
        e.preventDefault();
        if (form.classList.contains('fl-sent')) return;
        if (!validate(form)) {
          var first = $$('input[required], select[required]', form).filter(function (i) {
            return i.name === 'phone' ? i.value.replace(/\D/g, '').length < 9 : !i.value.trim();
          })[0];
          if (first) first.focus();
          return;
        }
        submitOrder(form);
      });
      savedBranch(form);
      paintForm(form);
    });
    var saved = null;
    try { saved = JSON.parse(localStorage.getItem(KEY) || 'null'); localStorage.removeItem(KEY); } catch (e) {}
    if (saved && CAKES[saved.slug] && forms().length) pick(saved.slug, saved.size);
    renderChips();
  }

  /* ------------------------------------------------------------ swipe-row dots (phone about cards: one dot per card) */
  function initSwipeDots() {
    $$('.fl-about-grid').forEach(function (row) {
      var cards = $$(':scope > .fl-about-card', row); if (cards.length < 2) return;
      var dots = document.createElement('div'); dots.className = 'fl-dots';
      var btns = cards.map(function (c, i) {
        var b = document.createElement('button'); b.type = 'button'; b.setAttribute('aria-label', 'card ' + (i + 1) + ' of ' + cards.length);
        b.addEventListener('click', function () { row.scrollTo({ left: c.offsetLeft - cards[0].offsetLeft, behavior: 'smooth' }); });
        dots.appendChild(b); return b;
      });
      row.parentNode.insertBefore(dots, row.nextSibling);
      var on = -1, ticking = false;
      function sync() {
        ticking = false;
        var x = row.scrollLeft, best = 0, d = Infinity;
        cards.forEach(function (c, i) { var dd = Math.abs(c.offsetLeft - cards[0].offsetLeft - x); if (dd < d) { d = dd; best = i; } });
        if (x + row.clientWidth >= row.scrollWidth - 2) best = cards.length - 1;  // the last card can never snap to the left edge
        if (best === on) return; on = best;
        btns.forEach(function (b, i) { b.classList.toggle('is-on', i === best); });
      }
      row.addEventListener('scroll', function () { if (!ticking) { ticking = true; requestAnimationFrame(sync); } }, { passive: true });
      window.addEventListener('resize', sync);
      sync();
    });
  }

  /* ------------------------------------------------------------ shop hero: whole cakes, folded by scroll (client, 14 Dec, "like Remeco")
     The panel sticks for one screen of scroll. p 0 -> .3: the side cakes fold behind the middle one; .3 -> .55: it moves
     to the centre; .6 -> .95: the rest of the cakes come out from behind it and line up; then the menu scrolls in.
     Every size is in a design space (landscape 1428x900, portrait 363x780) scaled to fit the panel. Cakes never crop. */
  function initHeroCakes() {
    var stage = $('.fl-hc-stage'); if (!stage) return;
    var hero = stage.closest('.fl-hero-pin') || stage.parentElement;
    var textBox = $('[data-framer-name="Bottom Section Container"]', hero);
    var mark = $('.fl-hc-mark', stage), line = $('.fl-hc-line', stage);
    var cakes = {};
    $$('.fl-hc-cake', stage).forEach(function (im) {
      cakes[im.getAttribute('data-k')] = { el: im, ar: (+im.getAttribute('width') || 4) / (+im.getAttribute('height') || 3) };
    });
    // keyframes per cake: [p, centre x, baseline y, width, opacity]
    var K = {
      land: {
        c: [[0, 1040, 730, 320, 1], [.3, 1040, 730, 340, 1], [.52, 714, 740, 340, 1], [.9, 714, 740, 290, 1]],
        l: [[0, 830, 730, 250, 1], [.28, 1040, 730, 190, 0], [.58, 714, 740, 170, 0], [.82, 492, 740, 215, 1]],
        r: [[0, 1250, 730, 260, 1], [.28, 1040, 730, 190, 0], [.58, 714, 740, 170, 0], [.84, 936, 740, 225, 1]],
        f2: [[0, 714, 740, 120, 0], [.6, 714, 740, 120, 0], [.86, 308, 740, 195, 1]],
        f3: [[0, 714, 740, 120, 0], [.62, 714, 740, 120, 0], [.88, 1118, 740, 205, 1]],
        f1: [[0, 714, 740, 130, 0], [.64, 714, 740, 130, 0], [.92, 140, 740, 235, 1]],
        f4: [[0, 714, 740, 130, 0], [.66, 714, 740, 130, 0], [.94, 1290, 740, 235, 1]],
        mark: [60, 170, 600], desc: [60, 300, 600, 44, 'left'], line: 255, W: 1428, H: 900
      },
      port: {
        c: [[0, 181, 610, 205, 1], [.3, 181, 610, 215, 1], [.52, 181, 420, 215, 1], [.9, 181, 400, 190, 1]],
        l: [[0, 76, 610, 145, 1], [.28, 181, 610, 110, 0], [.58, 181, 400, 100, 0], [.82, 72, 560, 128, 1]],
        r: [[0, 286, 610, 150, 1], [.28, 181, 610, 110, 0], [.58, 181, 400, 100, 0], [.84, 291, 560, 128, 1]],
        f2: [[0, 181, 400, 80, 0], [.6, 181, 400, 80, 0], [.85, 198, 560, 125, 1]],
        f3: [[0, 181, 400, 80, 0], [.62, 181, 400, 80, 0], [.87, 198, 700, 125, 1]],
        f1: [[0, 181, 400, 80, 0], [.64, 181, 400, 80, 0], [.9, 64, 700, 125, 1]],
        f4: [[0, 181, 400, 80, 0], [.66, 181, 400, 80, 0], [.92, 298, 700, 125, 1]],
        mark: [31, 70, 300], desc: [21, 140, 320, 25, 'center'], line: 110, W: 363, H: 780
      }
    };
    var ease = function (t) { return t * t * (3 - 2 * t); };
    function track(fr, p) {
      if (p <= fr[0][0]) return fr[0];
      for (var i = 1; i < fr.length; i++) {
        if (p <= fr[i][0]) {
          var a = fr[i - 1], b = fr[i], t = ease((p - a[0]) / (b[0] - a[0]));
          return [p, mix(a[1], b[1], t), mix(a[2], b[2], t), mix(a[3], b[3], t), mix(a[4], b[4], t)];
        }
      }
      return fr[fr.length - 1];
    }
    var L = null, k = 1, ox = 0, oy = 0, pinLen = 1, desc = null, t0 = performance.now(), last = '';
    function layout() {
      var r = stage.getBoundingClientRect(); if (!r.width || !r.height) return;
      L = r.width / r.height >= 1 ? K.land : K.port;
      k = Math.min(r.width / L.W, r.height / L.H); ox = (r.width - L.W * k) / 2; oy = (r.height - L.H * k) / 2;
      pinLen = Math.max(1, hero.offsetHeight - VH());
      Object.keys(cakes).forEach(function (key) {
        var c = cakes[key]; c.w0 = Math.round(Math.max.apply(null, L[key].map(function (f) { return f[3]; })) * k);
        c.el.style.width = c.w0 + 'px'; c.el.style.transformOrigin = '0 0';
      });
      var m = L.mark, mw = m[2] * k;
      mark.style.width = mw + 'px'; mark.style.height = (mw / 6.585) + 'px';
      mark.style.left = (ox + m[0] * k) + 'px'; mark.style.top = (oy + m[1] * k) + 'px';
      line.style.top = (oy + L.line * k) + 'px'; line.style.fontSize = Math.round((L === K.port ? 30 : 64) * k) + 'px';
      // the description moves into the text column (landscape) or under the wordmark (portrait)
      desc = $$('[data-framer-name="Description Hero Text"]', hero).filter(visible)[0];
      if (desc && textBox) {
        textBox.style.transform = '';
        var d = L.desc, op = (desc.offsetParent || textBox).getBoundingClientRect(), pEl = desc.querySelector('p');
        desc.style.cssText = 'position:absolute;margin:0;transform:none;left:' + (r.left - op.left + ox + d[0] * k) + 'px;top:' +
          (r.top - op.top + oy + d[1] * k) + 'px;width:' + (d[2] * k) + 'px;height:auto';
        if (pEl) {
          var fs = Math.round(d[3] * k) + 'px';
          pEl.style.setProperty('--framer-font-size', fs, 'important'); pEl.style.setProperty('font-size', fs, 'important');
          pEl.style.setProperty('--framer-line-height', '1.15em', 'important'); pEl.style.setProperty('line-height', '1.15', 'important');
          pEl.style.setProperty('--framer-text-alignment', d[4], 'important'); pEl.style.setProperty('text-align', d[4], 'important');
        }
      }
      last = '';
    }
    function render(dt, now) {
      if (!L) return;
      var p = clamp(window.scrollY / pinLen, 0, 1);
      var e = (now - t0) / 1000;  // entry: cakes rise in one after another, the wordmark settles
      var key = p.toFixed(4) + (e < 2.2 ? '|' + e.toFixed(3) : '');
      if (key === last) return; last = key;
      var order = ['l', 'r', 'c'];
      Object.keys(cakes).forEach(function (name) {
        var c = cakes[name], f = track(L[name], p), w = f[3] * k, h = w / c.ar;
        var x = ox + f[1] * k - w / 2, y = oy + f[2] * k - h, o = f[4];
        var i = order.indexOf(name);
        if (i >= 0) { var q = clamp((e - .25 - i * .14) / .9, 0, 1), s = 1 - Math.pow(1 - q, 3); y += (1 - s) * 60 * k; o *= s; }
        c.el.style.transform = 'translate3d(' + x.toFixed(1) + 'px,' + y.toFixed(1) + 'px,0) scale(' + (w / c.w0).toFixed(4) + ')';
        c.el.style.opacity = o.toFixed(3);
      });
      var tq = clamp((p - .04) / .24, 0, 1), fade = 1 - ease(tq), lift = -50 * ease(tq) * k;
      var me = clamp(e / .9, 0, 1), ms = 1 - Math.pow(1 - me, 3);
      mark.style.opacity = (fade * ms).toFixed(3);
      mark.style.transform = 'translate3d(0,' + (lift + (1 - ms) * 24 * k).toFixed(1) + 'px,0)';
      if (textBox) { textBox.style.opacity = fade.toFixed(3); textBox.style.transform = 'translate3d(0,' + lift.toFixed(1) + 'px,0)'; textBox.style.pointerEvents = fade < .1 ? 'none' : ''; }
      var lq = ease(clamp((p - .7) / .2, 0, 1));
      line.style.opacity = lq.toFixed(3); line.style.transform = 'translate3d(0,' + ((1 - lq) * 30 * k).toFixed(1) + 'px,0)';
    }
    layout();
    window.addEventListener('resize', layout);
    window.addEventListener('load', layout);
    if (document.fonts) document.fonts.ready.then(layout);
    onFrame(render);
  }

  /* ------------------------------------------------------------ boot */
  function boot() {
    document.documentElement.classList.add('fl-js');
    initLenis();
    initAppear();
    initLinePop();
    initFill();
    initParallaxSpeed();
    initParallaxMedia();
    initScrubs();
    initLoop();
    initMarquees();
    initTicker();
    initGallery();
    initTabs();
    initMenu();
    initChip();
    initCursor();
    initClock();
    initHovers();
    initOrderForm();
    initSwipeDots();
    initHeroCakes();
    if (document.readyState === 'complete') initPhysics(); else window.addEventListener('load', initPhysics);
    requestAnimationFrame(loop);
    // arriving with a #hash (e.g. an order link from another page): wait until the page has its full height,
    // or Lenis clamps the jump to its stale scroll limit and stays at the top
    if (location.hash) {
      var goHash = function () { setTimeout(function () { if (lenis && lenis.resize) lenis.resize(); scrollToHash(location.hash); }, 300); };
      if (document.readyState === 'complete') goHash(); else window.addEventListener('load', goHash);
    }
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
})();
