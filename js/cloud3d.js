/*
 * Fluffed: 3D clay cloud
 * ----------------------
 * Standalone port of Cafe Moka's Framer "3D object" code component (function `eO` in the
 * home-page module), which spins a clay coffee bean with scroll. Same renderer, camera,
 * light rig, MeshPhysicalMaterial and scroll physics (checked: the port renders the original
 * bean GLB pixel-identical to the live site); the bean is replaced by a procedural puffy
 * cloud (smooth-union of spheres, flattened bottom) and the clay normal map is applied
 * tri-planar because the cloud has no UVs.
 *
 * USAGE
 *   <div data-cloud3d style="height:100vh"></div>         (the page sizes the block;
 *   <script type="module" src="js/cloud3d.js"></script>     the canvas fills it, transparent)
 *
 *   Every [data-cloud3d] element is mounted on load. Options come from, in order of priority:
 *     1. individual data attributes, kebab-case:  data-clay-color="#FBF5E8" data-tilt-x="12"
 *     2. a JSON value on the attribute itself:    data-cloud3d='{"clayColor":"#FBF5E8","tiltX":12}'
 *     3. the defaults below.
 *   Programmatic: import { mountCloud3D } from './js/cloud3d.js'; const c = mountCloud3D(el, {...});
 *   c.destroy() tears it down; c.group is the spinning THREE.Group (call c.render() after
 *   editing it). Mounting the same element twice returns the existing controller.
 *
 * OPTIONS (Framer prop names kept)                 default        Framer live value
 *   clayColor            base colour                 #FBF5E8        rgb(61,43,27)
 *   sheenColor           edge sheen colour           #FFFFFF        rgb(254,250,231)
 *   normalMap            URL, "none" disables        img/clay-normal.png (same file)
 *   normalScale          bump depth                  1              1
 *   textureScale         map repeats per model unit  .357           (bean UV density, measured)
 *   roughness / metalness / reflectivity            .6 / 0 / .35   same
 *   clearcoat / clearcoatRoughness                  .35 / 1        same
 *   sheen                                           .15            same
 *   exposure             linear tone-map exposure    .7             (1 = original, no tone map)
 *   baseRotationSpeed    idle spin                   0              0
 *   scrollSensitivityY   spin added per px scrolled  .3             .3
 *   scrollFriction       ease-out (0.5-0.98)         .79            .79
 *   reverseScrollDirection                          false          false
 *   modelScale           one scale for every width   (unset)
 *   modelScaleDesktop    >= 1440px                   3.7            3.7
 *   modelScaleTablet     810-1439px                  2.4            2.4
 *   modelScalePhone      <= 809px                    1.8            1.8
 *   camY / camZ          camera position             0 / 10         0 / 10
 *   tiltX / tiltZ        fixed tilt, degrees         12 / 0         0 / 50 (bean orientation)
 *   tiltY                starting yaw, degrees       0              135 (ignored by the original)
 *   detail               mesh subdivisions           64             -
 *
 * Rendering pauses while the element is off-screen (IntersectionObserver) or the tab is
 * hidden, and stops entirely when nothing moves. devicePixelRatio is capped at 2.
 */
import {
  WebGLRenderer, Scene, AmbientLight, HemisphereLight, DirectionalLight, PerspectiveCamera,
  Group, Mesh, BufferGeometry, BufferAttribute, MeshPhysicalMaterial, TextureLoader,
  RepeatWrapping, Color, Vector2, Vector3, MathUtils, NoToneMapping, LinearToneMapping,
} from 'https://cdn.jsdelivr.net/npm/three@0.154.0/build/three.module.js';

// Exposure: the original rig (ambient 2.2 + hemisphere 1.8 + key 2.5 + fill 1.2) was balanced
// for a dark-brown bean. Under the same rig a cream albedo lands at ~1.4x white on front faces
// and ~1.9x on top, so it clips to a flat white shape. The rig stays identical and the result
// is scaled by `exposure` instead: front faces land on the cream, only the top highlight whites out.
const DEFAULTS = {
  clayColor: '#FBF5E8',
  sheenColor: '#FFFFFF',
  normalMap: new URL('../img/clay-normal.png', import.meta.url).href,
  normalScale: 1,
  textureScale: 0, // 0 = TEX_SCALE
  roughness: 0.6,
  metalness: 0,
  reflectivity: 0.35,
  clearcoat: 0.35,
  clearcoatRoughness: 1,
  sheen: 0.15,
  exposure: 0.7,
  baseRotationSpeed: 0,
  scrollSensitivityY: 0.3,
  scrollFriction: 0.79,
  reverseScrollDirection: false,
  modelScale: NaN,
  modelScaleDesktop: 3.7,
  modelScaleTablet: 2.4,
  modelScalePhone: 1.8,
  camY: 0,
  camZ: 10,
  tiltX: 12,
  tiltY: 0,
  tiltZ: 0,
  detail: 64,
};

// ---------------------------------------------------------------------------------------
// Cloud shape: signed-distance field of overlapping spheres, blended with a C2 smooth-min,
// cut flat underneath with a smooth-max. Units are arbitrary; the mesh is normalised so its
// largest side is 2 (exactly what the original does to the GLB), then scaled by FIT.
// ---------------------------------------------------------------------------------------
const BLOBS = [ // modelled on the Fluffed mascot: big dome, two shoulders, flat base
  //   x      y      z      r
  [ 0.00,  0.05,  0.00, 0.90], // dome
  [-0.92, -0.17,  0.00, 0.52], // left shoulder
  [ 0.92, -0.17,  0.00, 0.52], // right shoulder
  [-0.62, -0.32,  0.00, 0.45], // lower left
  [ 0.62, -0.32,  0.00, 0.45], // lower right
];
const BLEND = 0.25;      // smooth-union radius between puffs
const FLOOR_Y = -0.58;   // flat underside
const FLOOR_BLEND = 0.2; // rounding where the underside meets the puffs
const DEPTH = 0.85;      // front-to-back squash
const FIT = 1;           // normalised size relative to the bean (largest side = 2 * FIT)
const TEX_SCALE = 0.357; // tri-planar repeats per normalised unit (= the bean's UV density)

function sminC(a, b, k) { // cubic polynomial smooth-min (C2)
  const h = Math.max(k - Math.abs(a - b), 0) / k;
  return Math.min(a, b) - h * h * h * k * (1 / 6);
}
function cloudSDF(x, y, z) {
  z /= DEPTH;
  let d = Infinity;
  for (let i = 0; i < BLOBS.length; i++) {
    const b = BLOBS[i];
    const dx = x - b[0], dy = y - b[1], dz = z - b[2];
    const s = Math.sqrt(dx * dx + dy * dy + dz * dz) - b[3];
    d = i === 0 ? s : sminC(d, s, BLEND);
  }
  return smax(d, FLOOR_Y - y, FLOOR_BLEND);
}
function smax(a, b, k) { return -sminC(-a, -b, k); }

// Indexed icosphere: 20 faces, each split into n^2 triangles, shared edges welded.
function icosphere(n) {
  const t = (1 + Math.sqrt(5)) / 2;
  const V = [[-1, t, 0], [1, t, 0], [-1, -t, 0], [1, -t, 0], [0, -1, t], [0, 1, t], [0, -1, -t], [0, 1, -t],
    [t, 0, -1], [t, 0, 1], [-t, 0, -1], [-t, 0, 1]];
  const F = [[0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11], [1, 5, 9], [5, 11, 4], [11, 10, 2],
    [10, 7, 6], [7, 1, 8], [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9], [4, 9, 5], [2, 4, 11],
    [6, 2, 10], [8, 6, 7], [9, 8, 1]];
  const pos = [], idx = [], weld = new Map();
  const vert = (x, y, z, edge) => {
    const l = Math.hypot(x, y, z); x /= l; y /= l; z /= l;
    if (edge) {
      const key = Math.round(x * 1e5) + ',' + Math.round(y * 1e5) + ',' + Math.round(z * 1e5);
      const hit = weld.get(key);
      if (hit !== undefined) return hit;
      weld.set(key, pos.length / 3);
    }
    pos.push(x, y, z);
    return pos.length / 3 - 1;
  };
  for (const [ia, ib, ic] of F) {
    const a = V[ia], b = V[ib], c = V[ic];
    const g = [];
    for (let i = 0; i <= n; i++) {
      g[i] = [];
      for (let j = 0; j <= n - i; j++) {
        const u = i / n, v = j / n;
        g[i][j] = vert(
          a[0] + (b[0] - a[0]) * u + (c[0] - a[0]) * v,
          a[1] + (b[1] - a[1]) * u + (c[1] - a[1]) * v,
          a[2] + (b[2] - a[2]) * u + (c[2] - a[2]) * v,
          i === 0 || j === 0 || i + j === n);
      }
    }
    for (let i = 0; i < n; i++) {
      for (let j = 0; j < n - i; j++) {
        idx.push(g[i][j], g[i + 1][j], g[i][j + 1]);
        if (j < n - i - 1) idx.push(g[i + 1][j], g[i + 1][j + 1], g[i][j + 1]);
      }
    }
  }
  return { pos: new Float32Array(pos), idx };
}

// Shrink-wrap the icosphere onto the SDF along rays from the cloud's core, then take
// normals from the field gradient (exact and seamless, so no faceting). The work runs in
// idle-time slices so a slow phone never sees one long task.
const idle = typeof requestIdleCallback === 'function'
  ? (fn) => requestIdleCallback(fn, { timeout: 200 })
  : (fn) => setTimeout(fn, 16);

function buildCloudGeometry(detail, cancelled, done) {
  const { pos, idx } = icosphere(Math.max(8, Math.round(detail)));
  const cx = 0, cy = -0.15, cz = 0;          // ray origin (inside every puff's reach)
  const ax = 1.5, ay = 0.85, az = 0.65;      // spread rays toward the long axis
  const nrm = new Float32Array(pos.length);
  const e = 1e-4;
  const project = (i) => {
    let dx = pos[i] * ax, dy = pos[i + 1] * ay, dz = pos[i + 2] * az;
    const l = Math.hypot(dx, dy, dz); dx /= l; dy /= l; dz /= l;
    // sphere-trace out to the surface (|SDF| inside never overshoots it), then bisect
    let t0 = 0, t1 = 0;
    for (let k = 0; k < 64; k++) {
      const d = cloudSDF(cx + dx * t1, cy + dy * t1, cz + dz * t1);
      if (d >= 0) break;
      t0 = t1; t1 += Math.max(-d, 0.004);
    }
    for (let k = 0; k < 10; k++) {
      const tm = (t0 + t1) / 2;
      if (cloudSDF(cx + dx * tm, cy + dy * tm, cz + dz * tm) < 0) t0 = tm; else t1 = tm;
    }
    const t = (t0 + t1) / 2;
    const x = cx + dx * t, y = cy + dy * t, z = cz + dz * t;
    pos[i] = x; pos[i + 1] = y; pos[i + 2] = z;
    const gx = cloudSDF(x + e, y, z) - cloudSDF(x - e, y, z);
    const gy = cloudSDF(x, y + e, z) - cloudSDF(x, y - e, z);
    const gz = cloudSDF(x, y, z + e) - cloudSDF(x, y, z - e);
    const gl = Math.hypot(gx, gy, gz) || 1;
    nrm[i] = gx / gl; nrm[i + 1] = gy / gl; nrm[i + 2] = gz / gl;
  };
  let i = 0;
  const slice = (deadline) => {
    if (cancelled()) return;
    const budget = deadline && deadline.timeRemaining && !deadline.didTimeout
      ? Math.min(Math.max(deadline.timeRemaining(), 3), 12) : 6;
    const end = performance.now() + budget;
    do {
      for (let n = 0; n < 128 && i < pos.length; n++, i += 3) project(i);
    } while (i < pos.length && performance.now() < end);
    if (i < pos.length) { idle(slice); return; }
    const geo = new BufferGeometry();
    geo.setAttribute('position', new BufferAttribute(pos, 3));
    geo.setAttribute('normal', new BufferAttribute(nrm, 3));
    geo.setIndex(idx);
    // same normalisation as the original: centre on the bounding box, largest side = 2
    geo.center();
    geo.computeBoundingBox();
    const s = geo.boundingBox.getSize(new Vector3());
    const k = 2 * FIT / Math.max(s.x, s.y, s.z);
    geo.scale(k, k, k);
    geo.computeBoundingSphere();
    done(geo);
  };
  idle(slice);
}

// Tri-planar version of three r154's tangent-space normal-map chunk (whiteout blend).
// The cloud has no UVs, so the map is projected along the object's three axes instead.
function useTriplanar(material, scale) {
  material.onBeforeCompile = (shader) => {
    shader.uniforms.triScale = { value: scale };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vTriPos;\nvarying vec3 vTriNrm;')
      .replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\nvTriNrm = objectNormal;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvTriPos = transformed;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vTriPos;\nvarying vec3 vTriNrm;\nuniform float triScale;\n#ifndef USE_NORMALMAP_OBJECTSPACE\nuniform mat3 normalMatrix;\n#endif')
      .replace('#include <normal_fragment_maps>', `
#ifdef USE_NORMALMAP_TANGENTSPACE
  {
    vec3 nO = normalize( vTriNrm );
    vec3 bw = pow( abs( nO ), vec3( 4.0 ) );
    bw /= ( bw.x + bw.y + bw.z );
    vec3 tp = vTriPos * triScale;
    vec3 tx = texture2D( normalMap, tp.zy ).xyz * 2.0 - 1.0;
    vec3 ty = texture2D( normalMap, tp.xz ).xyz * 2.0 - 1.0;
    vec3 tz = texture2D( normalMap, tp.xy ).xyz * 2.0 - 1.0;
    tx.xy *= normalScale; ty.xy *= normalScale; tz.xy *= normalScale;
    tx = vec3( tx.xy + nO.zy, abs( tx.z ) * nO.x );
    ty = vec3( ty.xy + nO.xz, abs( ty.z ) * nO.y );
    tz = vec3( tz.xy + nO.xy, abs( tz.z ) * nO.z );
    normal = normalize( normalMatrix * normalize( tx.zyx * bw.x + ty.xzy * bw.y + tz.xyz * bw.z ) );
  }
#else
#include <normal_fragment_maps>
#endif`);
  };
  material.customProgramCacheKey = () => 'cloud3d-triplanar';
}

// ---------------------------------------------------------------------------------------
const mqDesktop = typeof matchMedia === 'function' ? matchMedia('(min-width: 1440px)') : null;
const mqTablet = typeof matchMedia === 'function' ? matchMedia('(min-width: 810px)') : null;

function readOptions(el, overrides) {
  const o = { ...DEFAULTS };
  const raw = (el.getAttribute('data-cloud3d') || '').trim();
  if (raw.startsWith('{')) {
    try { Object.assign(o, JSON.parse(raw)); } catch (err) { console.warn('[cloud3d] invalid JSON in data-cloud3d', err); }
  }
  for (const k of Object.keys(DEFAULTS)) {
    const v = el.dataset[k];
    if (v === undefined) continue;
    const d = DEFAULTS[k];
    o[k] = typeof d === 'number' ? parseFloat(v) : typeof d === 'boolean' ? (v === '' || v === 'true' || v === '1') : v;
  }
  if (overrides) Object.assign(o, overrides);
  return o;
}

function scaleFor(o) {
  if (Number.isFinite(+o.modelScale)) return +o.modelScale;
  if (mqDesktop && mqDesktop.matches) return o.modelScaleDesktop;
  if (mqTablet && mqTablet.matches) return o.modelScaleTablet;
  return o.modelScalePhone;
}

export function mountCloud3D(el, overrides) {
  if (el.__cloud3d) return el.__cloud3d;
  const o = readOptions(el, overrides);
  let renderer;
  try {
    renderer = new WebGLRenderer({ antialias: true, alpha: true });
  } catch (err) {
    console.warn('[cloud3d] WebGL unavailable', err);
    el.classList.add('cloud3d-failed');
    return { group: null, render() {}, destroy() {} };
  }
  // The Framer bundle carries two three.js copies; eO runs on the r160 one, whose default is
  // physically-correct light units. r154 defaults to legacy units (x PI), so switch it off.
  renderer.useLegacyLights = false;
  const exposure = Number.isFinite(+o.exposure) ? +o.exposure : 1;
  renderer.toneMapping = exposure === 1 ? NoToneMapping : LinearToneMapping;
  renderer.toneMappingExposure = exposure;
  const canvas = renderer.domElement;
  canvas.style.cssText = 'position:absolute;inset:0;display:block;width:100%;height:100%';
  el.appendChild(canvas);

  // --- scene, lights, camera: verbatim from eO --------------------------------------
  const scene = new Scene();
  scene.add(new AmbientLight(0xffffff, 2.2));
  scene.add(new HemisphereLight(0xffffff, 0x110800, 1.8));
  const key = new DirectionalLight(0xffffff, 2.5);
  key.position.set(5, 10, 7.5);
  scene.add(key);
  const fill = new DirectionalLight(0xffe3cc, 1.2);
  fill.position.set(-5, -5, -5);
  scene.add(fill);
  const camera = new PerspectiveCamera(45, 1, 0.1, 1000);
  camera.position.set(0, +o.camY || 0, +o.camZ || 10);
  const group = new Group();
  group.rotation.y = MathUtils.degToRad(+o.tiltY || 0);
  scene.add(group);

  // --- state (the original starts lastScrollY at 0, which spins wildly if the page loads
  // already scrolled; seeding it with the current position avoids that) --------------------
  const st = { lastScrollY: window.scrollY, scrollDelta: 0, targetDelta: 0 };
  let raf = 0, inView = false, needsRender = true, mesh = null, dead = false;
  const canRender = () => inView && !document.hidden && !!mesh;
  const kick = () => { if (!raf && !dead) raf = requestAnimationFrame(tick); };
  const renderNow = () => { if (canRender()) { renderer.render(scene, camera); needsRender = false; } };

  function applyScale() {
    group.scale.setScalar(scaleFor(o));
    needsRender = true;
    kick();
  }
  function resize() {
    const w = el.clientWidth, h = el.clientHeight;
    if (w <= 0 || h <= 0) return;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    group.scale.setScalar(scaleFor(o));
    needsRender = true;
    renderNow(); // resizing clears the drawing buffer; repaint in the same frame
  }

  // --- scroll physics: verbatim from eO (per animation frame) ---------------------------
  function onScroll() {
    const y = window.scrollY;
    st.targetDelta = (y - st.lastScrollY) * o.scrollSensitivityY;
    st.lastScrollY = y;
    kick();
  }
  function tick() {
    raf = 0;
    const f = o.scrollFriction;
    st.scrollDelta += (st.targetDelta - st.scrollDelta) * (1 - f);
    st.targetDelta *= f;
    const dir = o.reverseScrollDirection ? -1 : 1;
    const step = o.baseRotationSpeed * 0.005 + st.scrollDelta * 0.005 * dir;
    group.rotation.y += step;
    group.rotation.x = MathUtils.degToRad(+o.tiltX || 0);
    group.rotation.z = MathUtils.degToRad(+o.tiltZ || 0);
    if (step !== 0) needsRender = true;
    if (needsRender) renderNow();
    // stop once the remaining spin is far below a pixel (|step| < 5e-5 rad)
    const scrolling = Math.abs(st.scrollDelta) > 0.01 || Math.abs(st.targetDelta) > 0.01;
    if (!scrolling) { st.scrollDelta = 0; st.targetDelta = 0; }
    // keep integrating while the scroll impulse decays (even off-screen, like the original,
    // so the angle on arrival matches); idle spin only runs while visible
    if (scrolling || (o.baseRotationSpeed !== 0 && canRender())) kick();
  }

  // --- model -----------------------------------------------------------------------------
  const material = new MeshPhysicalMaterial({
    map: null,
    normalMap: null,
    normalScale: new Vector2(+o.normalScale, +o.normalScale),
    color: new Color(o.clayColor),
    roughness: +o.roughness,
    metalness: +o.metalness,
    ior: 1.5,
    reflectivity: +o.reflectivity,
    clearcoat: +o.clearcoat,
    clearcoatRoughness: +o.clearcoatRoughness,
    sheen: +o.sheen,
    sheenColor: new Color(o.sheenColor),
    sheenRoughness: 0.3,
    flatShading: false,
  });
  let geometry = o.geometry || null; // test hook: any BufferGeometry (already centred/normalised)
  let tex = null, texDone = false;
  function maybeAddMesh() {
    if (dead || mesh || !geometry || !texDone) return;
    if (tex) {
      material.normalMap = tex;
      if (!geometry.getAttribute('uv')) useTriplanar(material, +o.textureScale || TEX_SCALE);
    }
    mesh = new Mesh(geometry, material);
    group.add(mesh);
    needsRender = true;
    kick();
  }
  const nm = String(o.normalMap || '');
  if (nm && nm !== 'none') {
    new TextureLoader().load(nm, (t) => {
      t.flipY = false;
      t.wrapS = t.wrapT = RepeatWrapping;
      tex = t; texDone = true; maybeAddMesh();
    }, undefined, () => { texDone = true; maybeAddMesh(); });
  } else texDone = true;
  if (!geometry) {
    idle(() => {
      if (dead) return;
      buildCloudGeometry(+o.detail || DEFAULTS.detail, () => dead, (g) => { geometry = g; maybeAddMesh(); });
    });
  } else maybeAddMesh();

  // --- observers ---------------------------------------------------------------------------
  const ro = new ResizeObserver(resize);
  ro.observe(el);
  const io = new IntersectionObserver((entries) => {
    for (const e of entries) inView = e.isIntersecting;
    if (inView) { needsRender = true; kick(); }
  }, { rootMargin: '100px 0px' });
  io.observe(el);
  const onVis = () => { if (!document.hidden) { needsRender = true; kick(); } };
  // devicePixelRatio can change without the element resizing (window moved to another screen)
  let dprMQ = null;
  const onDpr = () => { resize(); watchDpr(); };
  const watchDpr = () => {
    if (dprMQ) dprMQ.removeEventListener('change', onDpr);
    dprMQ = matchMedia(`(resolution: ${window.devicePixelRatio || 1}dppx)`);
    dprMQ.addEventListener('change', onDpr);
  };
  watchDpr();
  document.addEventListener('visibilitychange', onVis);
  window.addEventListener('scroll', onScroll, { passive: true });
  mqDesktop && mqDesktop.addEventListener('change', applyScale);
  mqTablet && mqTablet.addEventListener('change', applyScale);
  resize();
  applyScale();

  const controller = el.__cloud3d = {
    get group() { return group; },
    /** repaint after changing group.rotation / scale by hand */
    render() { needsRender = true; kick(); },
    destroy() {
      dead = true;
      cancelAnimationFrame(raf);
      window.removeEventListener('scroll', onScroll);
      document.removeEventListener('visibilitychange', onVis);
      mqDesktop && mqDesktop.removeEventListener('change', applyScale);
      mqTablet && mqTablet.removeEventListener('change', applyScale);
      ro.disconnect(); io.disconnect();
      dprMQ && dprMQ.removeEventListener('change', onDpr);
      if (!o.geometry && geometry) geometry.dispose();
      material.dispose(); tex && tex.dispose();
      renderer.dispose(); canvas.remove();
      delete el.__cloud3d;
    },
  };
  return controller;
}

function initAll() {
  document.querySelectorAll('[data-cloud3d]').forEach((el) => mountCloud3D(el));
}
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', initAll, { once: true });
else initAll();
