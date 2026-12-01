/* Hero liquid text — plain-WebGL port of the template's "Ah" component (three.js r154 ShaderMaterial).
   Same fragment shader, same uniforms, same mouse-trail / ripple / pulse / fill maths.
   Config comes from the container's data-hero-gl JSON (see build/home_page.py). */
(function () {
  'use strict';
  var VERT = 'attribute vec2 position;varying vec2 vUv;void main(){vUv=position*0.5+0.5;gl_Position=vec4(position,0.0,1.0);}';
  var FRAG = [
    'precision highp float;',
    'varying vec2 vUv;',
    'uniform sampler2D u_texSolid;uniform sampler2D u_texStroke;uniform sampler2D u_bgImage;uniform sampler2D u_bgImage2;',
    'uniform float u_hasImage1;uniform float u_hasImage2;uniform float u_imgAspect;uniform float u_imgAspect2;uniform float u_swapState;',
    'uniform vec3 u_bgBase;uniform vec3 u_textBase;uniform vec3 u_textFilled;uniform vec3 u_strokeColor;',
    'uniform float u_aspect;uniform float u_time;uniform float u_progress;uniform vec3 u_trail[40];',
    'uniform float u_pulseSpeed;uniform float u_pulseStrength;uniform float u_entryRipple;uniform float u_rippleImage;',
    'vec2 getCoverUv(vec2 uv,float containerAspect,float imageAspect){',
    '  vec2 ratio=vec2(min(containerAspect/imageAspect,1.0),min(imageAspect/containerAspect,1.0));',
    '  return vec2((uv.x-0.5)*ratio.x+0.5,(uv.y-0.5)*ratio.y+0.5);}',
    'void main(){',
    '  vec2 baseUv=vUv;',
    '  float settle=1.0-clamp(u_progress,0.0,1.0);',
    '  baseUv.x+=sin(baseUv.y*15.0+u_time*5.0)*(u_entryRipple*0.05)*settle;',
    '  baseUv.y+=cos(baseUv.x*15.0+u_time*5.0)*(u_entryRipple*0.05)*settle;',
    '  vec2 bgUv=(u_rippleImage>0.5)?baseUv:vUv;',
    '  vec2 aspectUv=vec2(baseUv.x*u_aspect,baseUv.y);',
    '  vec2 avgDirection=vec2(0.0);float intensity=0.0;',
    '  for(int i=0;i<40;i++){float radius=u_trail[i].z;',
    '    if(radius>0.0001){vec2 trailPos=u_trail[i].xy;float d=distance(aspectUv,trailPos);',
    '      float influence=max(0.0,1.0-(d/radius));intensity+=influence*influence;avgDirection+=(aspectUv-trailPos)*influence;}}',
    '  float trailMask=smoothstep(0.4,0.6,intensity);',
    '  vec2 pulse=vec2(sin(baseUv.y*15.0+u_time*u_pulseSpeed),cos(baseUv.x*15.0+u_time*u_pulseSpeed))*u_pulseStrength;',
    '  vec2 distortedUv=baseUv+(pulse*trailMask);',
    '  float imgScale=1.04-0.04*smoothstep(0.0,1.0,u_progress);',
    '  vec2 scaledBgUv=(bgUv-0.5)*imgScale+0.5;',
    '  vec2 coverUv1=getCoverUv(scaledBgUv,u_aspect,u_imgAspect);',
    '  vec2 coverUv2=getCoverUv(scaledBgUv,u_aspect,u_imgAspect2);',
    '  vec3 img1=(u_hasImage1>0.5)?texture2D(u_bgImage,coverUv1).rgb:u_bgBase;',
    '  vec3 img2=(u_hasImage2>0.5)?texture2D(u_bgImage2,coverUv2).rgb:img1;',
    '  vec3 topLayer=mix(img1,img2,u_swapState);vec3 bottomLayer=mix(img2,img1,u_swapState);',
    '  vec3 currentBg=mix(topLayer,bottomLayer,trailMask);',
    '  float imgAlpha=smoothstep(0.0,0.25,u_progress);',
    '  currentBg=mix(u_bgBase,currentBg,imgAlpha);',
    '  float waveEdge=baseUv.y+sin(baseUv.x*10.0+u_time*4.0)*0.03;',
    '  float wipeLevel=u_progress*1.2-0.1;',
    '  float isFilled=1.0-smoothstep(wipeLevel-0.01,wipeLevel+0.01,waveEdge);',
    '  float solidA=texture2D(u_texSolid,baseUv).a*(1.0-trailMask);',
    '  float strokeA=texture2D(u_texStroke,distortedUv).a*trailMask;',
    '  vec3 currentSolidText=mix(u_textBase,u_textFilled,isFilled);',
    '  vec3 finalColor=currentBg;',
    '  finalColor=mix(finalColor,currentSolidText,solidA);',
    '  finalColor=mix(finalColor,u_strokeColor,strokeA);',
    '  gl_FragColor=vec4(finalColor,1.0);}'
  ].join('\n');

  function rgb(hex) {
    var h = hex.replace('#', '');
    return [parseInt(h.substr(0, 2), 16) / 255, parseInt(h.substr(2, 2), 16) / 255, parseInt(h.substr(4, 2), 16) / 255];
  }
  // cubic-bezier easing (used for the 0->1 fill tween, ease [.25,1,.5,1])
  function bezier(p1x, p1y, p2x, p2y) {
    function a(a1, a2) { return 1 - 3 * a2 + 3 * a1; }
    function b(a1, a2) { return 3 * a2 - 6 * a1; }
    function c(a1) { return 3 * a1; }
    function calc(t, a1, a2) { return ((a(a1, a2) * t + b(a1, a2)) * t + c(a1)) * t; }
    function slope(t, a1, a2) { return 3 * a(a1, a2) * t * t + 2 * b(a1, a2) * t + c(a1); }
    return function (x) {
      if (x <= 0) return 0; if (x >= 1) return 1;
      var t = x;
      for (var i = 0; i < 8; i++) { var s = slope(t, p1x, p2x); if (Math.abs(s) < 1e-6) break; t -= (calc(t, p1x, p2x) - x) / s; }
      return calc(t, p1y, p2y);
    };
  }
  var ease = bezier(0.25, 1, 0.5, 1);

  function bp() { var w = innerWidth; return w >= 1440 ? 0 : w >= 810 ? 1 : 2; }

  // No WebGL (hardware acceleration off, blocked GPU, old device): show the hero's resting frame with plain
  // DOM instead of an empty panel. Same photo (cover, landscape or portrait crop), same cream wordmark box.
  function fallback(host, cfg, base, stage) {
    host.setAttribute('data-hero-fallback', '1');
    stage.innerHTML = '';
    var bg = document.createElement('div');
    bg.style.cssText = 'position:absolute;inset:0;background:' + cfg.bgBase + ' center / cover no-repeat';
    var mark = document.createElement('div');
    var url = 'url("' + base + cfg.logo + '")';
    mark.setAttribute('role', 'img'); mark.setAttribute('aria-label', cfg.text || '');
    mark.style.cssText = 'position:absolute;left:50%;transform:translateX(-50%);background:' + cfg.textBase +
      ';-webkit-mask:' + url + ' center / contain no-repeat;mask:' + url + ' center / contain no-repeat';
    stage.appendChild(bg); stage.appendChild(mark);
    var ar = 6.6, set = -1;
    function lay() {
      var r = stage.getBoundingClientRect(); if (!r.width || !r.height) return;
      var target = cfg.size[bp()], w = Math.min(target * 3.325, r.width * (cfg.fit || 0.93)), h = w / ar;
      mark.style.width = w + 'px'; mark.style.height = h + 'px'; mark.style.top = (cfg.padY + target / 2 - h / 2) + 'px';
      var s = r.width / r.height >= 1 ? 0 : 1;
      if (s !== set) { set = s; bg.style.backgroundImage = 'url("' + base + cfg.img1[s] + '")'; }
    }
    var lim = new Image();
    lim.onload = function () { ar = (lim.naturalWidth / lim.naturalHeight) || ar; lay(); };
    lim.src = base + cfg.logo;
    lay();
    window.addEventListener('resize', lay);
  }

  function init(host) {
    var cfg = JSON.parse(host.getAttribute('data-hero-gl'));
    var base = (window.FLUFFED && FLUFFED.base) || '';
    host.innerHTML = '';
    var wrap = document.createElement('div');
    wrap.style.cssText = 'width:100%;height:100%;overflow:hidden;position:relative';
    var stage = document.createElement('div');
    stage.style.cssText = 'position:relative;width:100%;height:100%;cursor:default';
    wrap.appendChild(stage); host.appendChild(wrap);
    var canvas = document.createElement('canvas');
    canvas.style.cssText = 'display:block;width:100%;height:100%';
    stage.appendChild(canvas);
    var gl = canvas.getContext('webgl', { alpha: true, antialias: true, powerPreference: 'high-performance', premultipliedAlpha: true });
    if (!gl) { fallback(host, cfg, base, stage); return; }

    function sh(type, src) { var s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) console.error(gl.getShaderInfoLog(s)); return s; }
    var prog = gl.createProgram();
    gl.attachShader(prog, sh(gl.VERTEX_SHADER, VERT)); gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FRAG));
    gl.linkProgram(prog); gl.useProgram(prog);
    var buf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]), gl.STATIC_DRAW);
    var loc = gl.getAttribLocation(prog, 'position'); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    var U = {};
    ['u_texSolid', 'u_texStroke', 'u_bgImage', 'u_bgImage2', 'u_hasImage1', 'u_hasImage2', 'u_imgAspect', 'u_imgAspect2', 'u_swapState', 'u_bgBase',
      'u_textBase', 'u_textFilled', 'u_strokeColor', 'u_aspect', 'u_time', 'u_progress', 'u_trail', 'u_pulseSpeed', 'u_pulseStrength', 'u_entryRipple', 'u_rippleImage']
      .forEach(function (n) { U[n] = gl.getUniformLocation(prog, n); });
    gl.uniform3fv(U.u_bgBase, rgb(cfg.bgBase)); gl.uniform3fv(U.u_textBase, rgb(cfg.textBase));
    gl.uniform3fv(U.u_textFilled, rgb(cfg.textFilled)); gl.uniform3fv(U.u_strokeColor, rgb(cfg.stroke));
    gl.uniform1f(U.u_pulseSpeed, cfg.pulseSpeed); gl.uniform1f(U.u_pulseStrength, cfg.pulseStrength);
    gl.uniform1f(U.u_entryRipple, cfg.entryRipple); gl.uniform1f(U.u_rippleImage, cfg.rippleImage ? 1 : 0);
    gl.uniform1i(U.u_texSolid, 0); gl.uniform1i(U.u_texStroke, 1); gl.uniform1i(U.u_bgImage, 2); gl.uniform1i(U.u_bgImage2, 3);
    gl.uniform1f(U.u_hasImage1, 0); gl.uniform1f(U.u_hasImage2, 0); gl.uniform1f(U.u_swapState, 0);

    function tex(unit) {
      var t = gl.createTexture(); gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, t);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([0, 0, 0, 0]));
      return t;
    }
    var T = [tex(0), tex(1), tex(2), tex(3)];
    function upload(unit, src) {
      gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, T[unit]);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, src);
    }

    var W = 1, H = 1, dpr = 1;
    // the brand wordmark (vector, from the catalogue) replaces the live font: same rendered width as the
    // template's "moka" (3.325 em of the breakpoint size), centred on the template's line box
    var logo = null, logoAR = 6.6;
    function logoBox() {
      var target = cfg.size[bp()];
      var w = Math.min(target * 3.325, W * (cfg.fit || 0.93)), h = w / logoAR;
      return { x: (W - w) / 2, y: cfg.padY + target / 2 - h / 2, w: w, h: h };
    }
    function textTex(stroke) {
      var c = document.createElement('canvas');
      c.width = Math.max(1, Math.round(W * dpr)); c.height = Math.max(1, Math.round(H * dpr));
      var x = c.getContext('2d'); x.scale(dpr, dpr); x.clearRect(0, 0, W, H);
      if (!logo) return c;
      x.imageSmoothingEnabled = true;
      var b = logoBox(), r = stroke ? cfg.strokeWidth / 2 : 0;
      if (stroke) {
        // outline ring: the wordmark dilated by half the stroke width, minus the wordmark itself
        for (var a = 0; a < 24; a++) { var t = a / 24 * Math.PI * 2; x.drawImage(logo, b.x + Math.cos(t) * r, b.y + Math.sin(t) * r, b.w, b.h); }
        x.globalCompositeOperation = 'destination-out'; x.drawImage(logo, b.x, b.y, b.w, b.h);
      } else x.drawImage(logo, b.x, b.y, b.w, b.h);
      x.globalCompositeOperation = 'source-in'; x.fillStyle = '#fff'; x.fillRect(0, 0, W, H);
      return c;
    }
    var aspect = 1, imgSet = -1;
    function images() {
      var set = W / H >= 1 ? 0 : 1;
      if (set === imgSet) return; imgSet = set;
      [[cfg.img1, 2, 'u_hasImage1', 'u_imgAspect'], [cfg.img2, 3, 'u_hasImage2', 'u_imgAspect2']].forEach(function (d) {
        var im = new Image(); im.decoding = 'async';
        im.onload = function () { upload(d[1], im); gl.useProgram(prog); gl.uniform1f(U[d[2]], 1); gl.uniform1f(U[d[3]], im.naturalWidth / im.naturalHeight); };
        im.src = base + d[0][set];
      });
    }
    function resize() {
      var r = stage.getBoundingClientRect(); if (!r.width || !r.height) return;
      W = r.width; H = r.height; dpr = Math.min(window.devicePixelRatio || 1, cfg.maxPixelRatio || 2);
      canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
      gl.viewport(0, 0, canvas.width, canvas.height);
      aspect = W / H; gl.useProgram(prog); gl.uniform1f(U.u_aspect, aspect);
      upload(0, textTex(false)); upload(1, textTex(true));
      images();
    }

    // mouse trail (identical maths to the template)
    var trail = new Float32Array(120); for (var i = 0; i < 40; i++) { trail[i * 3] = -10; trail[i * 3 + 1] = -10; }
    var cur = { x: 999, y: 999 }, last = { x: 999, y: 999 }, D = 0, out = true, swap = 0;
    stage.addEventListener('mousemove', function (e) {
      var r = canvas.getBoundingClientRect(); if (!r.width || !r.height) return;
      var nx = (e.clientX - r.left) / r.width, ny = 1 - (e.clientY - r.top) / r.height;
      if (out) { cur.x = nx; cur.y = ny; last.x = nx; last.y = ny; for (var k = 0; k < 40; k++) { trail[k * 3] = nx * aspect; trail[k * 3 + 1] = ny; trail[k * 3 + 2] = 0; } D = 0; out = false; }
      else { cur.x = nx; cur.y = ny; }
    });
    stage.addEventListener('mouseleave', function () { out = true; });
    stage.addEventListener('click', function () { swap = swap === 0 ? 1 : 0; gl.useProgram(prog); gl.uniform1f(U.u_swapState, swap); });

    // fill progress: tween 0->1 on first view (fillDuration, ease [.25,1,.5,1]) followed by useSpring(stiffness 50, damping 15)
    var tweenStart = -1, sp = 0, sv = 0;
    var t0 = performance.now(), lastT = t0, raf = 0, visible = true, shown = false;
    var io = new IntersectionObserver(function (es) {
      visible = es[0].isIntersecting;
      if (visible && !shown && es[0].intersectionRatio > 0) { shown = true; tweenStart = performance.now(); }
      tick();
    }, { threshold: 0, rootMargin: '-10% 0px' });
    io.observe(host);
    var io2 = new IntersectionObserver(function (es) { visible = es[0].isIntersecting; tick(); }, { threshold: 0 });
    io2.observe(host);
    document.addEventListener('visibilitychange', tick);

    function frame(now) {
      raf = 0;
      var dt = Math.min(0.05, (now - lastT) / 1000); lastT = now;
      var target = tweenStart < 0 ? 0 : ease(Math.min(1, (now - tweenStart) / 1000 / Math.max(0.001, cfg.fillDuration)));
      // spring follow (semi-implicit Euler, mass 1)
      var steps = Math.ceil(dt / 0.004);
      for (var s = 0; s < steps; s++) { var h = dt / steps; var a = -50 * (sp - target) - 15 * sv; sv += a * h; sp += sv * h; }
      if (out) D += (0 - D) * 0.15;
      else { var dx = cur.x - last.x, dy = cur.y - last.y, dist = Math.sqrt(dx * dx + dy * dy); last.x = cur.x; last.y = cur.y; D += (Math.min(dist * cfg.trailSensitivity, 1) * cfg.trailThickness - D) * 0.15; }
      trail[0] = cur.x * aspect; trail[1] = cur.y; trail[2] = D;
      for (var k = 1; k < 40; k++) {
        trail[k * 3] += (trail[(k - 1) * 3] - trail[k * 3]) * cfg.trailLength;
        trail[k * 3 + 1] += (trail[(k - 1) * 3 + 1] - trail[k * 3 + 1]) * cfg.trailLength;
        trail[k * 3 + 2] += (trail[(k - 1) * 3 + 2] - trail[k * 3 + 2]) * cfg.trailLength;
      }
      gl.useProgram(prog);
      gl.uniform1f(U.u_time, (now - t0) / 1000);
      gl.uniform1f(U.u_progress, sp);
      gl.uniform3fv(U.u_trail, trail);
      gl.drawArrays(gl.TRIANGLES, 0, 6);
      tick();
    }
    function tick() {
      if (visible && !document.hidden) { if (!raf) raf = requestAnimationFrame(frame); }
      else if (raf) { cancelAnimationFrame(raf); raf = 0; }
    }
    new ResizeObserver(resize).observe(stage);
    var lim = new Image();
    lim.onload = function () { logo = lim; logoAR = (lim.naturalWidth / lim.naturalHeight) || logoAR; resize(); tick(); };
    lim.src = base + cfg.logo;
    resize(); tick();
  }

  function boot() { document.querySelectorAll('[data-hero-gl]').forEach(init); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
})();
