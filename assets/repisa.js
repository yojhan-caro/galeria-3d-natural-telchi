import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { buildJar, composeLabel, JAR_HEIGHT } from './jar.js';
import { P, PREC, CATS } from './data.js';

/* ======================= CONFIGURACIÓN ======================= */
const CONFIG = {
  tienda: '',                          // 'https://naturaltelchi.cl' cuando esté el WooCommerce (mismo dominio). Vacío = demo
  rutaCarrito: '/carrito/', rutaCheckout: '/finalizar-compra/',
  whatsapp: '56965140340', despachoGratis: 24990,
};
/* ============================================================= */

const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmt = n => new Intl.NumberFormat('es-CL', { style: 'currency', currency: 'CLP', maximumFractionDigits: 0 }).format(n);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const pad = n => String(n).padStart(2, '0');
const REDUCE = matchMedia('(prefers-reduced-motion: reduce)').matches;
/* cambia el tamaño del lienzo solo si de verdad cambió (reasignarlo borra y vuelve a reservar memoria de video) */
function sizeTo(r, w, h) { const v = r.getSize(new THREE.Vector2()), pr = r.getPixelRatio(); if (v.x !== w || v.y !== h || r._pr !== pr) { r.setSize(w, h, false); r._pr = pr; } }
const LOW = matchMedia('(hover: none), (pointer: coarse)').matches || innerWidth < 820;  // celulares y tablets
const mob = () => innerWidth < 821;
const catLabel = id => (CATS.find(c => c.id === id) || {}).label || id;
const S = { mode: 'shelf', filter: 'todos', sel: 0, hover: -1, qty: 1 };
const vis = () => P.map((_, i) => i).filter(i => S.filter === 'todos' || P[i].cats.includes(S.filter));
function toast(m) { const t = $('#toast'); t.textContent = m; t.classList.add('on'); clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove('on'), 2600); }

/* ======================= 3D ======================= */
const labels = {};
const loadImg = src => new Promise((ok, ko) => { const i = new Image(); i.onload = () => ok(i); i.onerror = ko; i.src = src; });
async function labelFor(p) { if (!labels[p.slug]) labels[p.slug] = composeLabel(await loadImg(p.label), p); return labels[p.slug]; }

const V = (() => {
  const canvas = $('#jar3d'); let renderer;
  try { renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' }); if (!renderer.getContext()) throw 0; }
  catch (e) { document.documentElement.classList.add('no3d'); return null; }
  renderer.setPixelRatio(Math.min(devicePixelRatio, LOW ? 1.5 : 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace; renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = .98;
  const scene = new THREE.Scene();
  scene.environment = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(renderer), .03).texture;
  const cam = new THREE.PerspectiveCamera(22, 1, .1, 100);
  const key = new THREE.DirectionalLight(0xffffff, 2.2); key.position.set(4, 6, 6); scene.add(key);
  const rim = new THREE.DirectionalLight(0xcfe08a, 1.6); rim.position.set(-6, 3, -4); scene.add(rim);
  scene.add(new THREE.HemisphereLight(0xffffff, 0x222222, .35));
  const sc = document.createElement('canvas'); sc.width = sc.height = 256; const sx = sc.getContext('2d');
  const g = sx.createRadialGradient(128, 128, 0, 128, 128, 128); g.addColorStop(0, 'rgba(0,0,0,.8)'); g.addColorStop(.5, 'rgba(0,0,0,.3)'); g.addColorStop(1, 'rgba(0,0,0,0)'); sx.fillStyle = g; sx.fillRect(0, 0, 256, 256);
  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(3.6, 3.6), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(sc), transparent: true, depthWrite: false }));
  shadow.rotation.x = -Math.PI / 2; shadow.position.y = .003; scene.add(shadow);
  const rim2 = new THREE.PointLight(0xffffff, 0, 12); rim2.position.set(0, 2.6, 3.2); scene.add(rim2);
  const DUR = .95, OFF = 3.6;
  const easeO = t => 1 - Math.pow(1 - t, 3), easeI = t => t * t * t;
  let cur = null; const outs = []; const jarCache = new Map();
  const setOp = (w, o) => { w.userData.mats.forEach(m => { m.transparent = true; m.opacity = o; m.depthWrite = o > .5; }); };
  const v = { rot: 0, target: 0, vel: 0, drag: false, idle: 0, jar: null, slug: '' };
  const t11 = Math.tan(THREE.MathUtils.degToRad(11));
  const camS = { d: 20, ly: 2, x: 0 }, camT = { d: 20, ly: 2, x: 0 };
  /* Calcula dónde cabe el frasco: entre la barra superior y el bloque de texto (o la ficha) */
  v.region = () => {
    const W = innerWidth, H = innerHeight;
    let top = mob() ? 136 : 100, bottom, left = 0, right = W;
    if (S.mode === 'detail') {
      if (mob()) { top = 64; bottom = H - $('#detail').offsetHeight - 14; }
      else { bottom = H - 40; right = W - $('#detail').offsetWidth; top = 84; }
    } else {
      const info = $('.info').getBoundingClientRect(); bottom = info.top - 18;
      const NL = S.nameL; top = NL && NL.lines ? nameTop() + NL.fs * .86 * NL.lines * .8 : (H < 560 ? 56 : nameTop() + 60);
    }
    bottom = Math.max(bottom, top + 120);
    return { top, bottom, left, right, W, H };
  };
  v.fit = (snap) => {
    const g = v.region(), { W, H } = g; sizeTo(renderer, W, H); cam.aspect = W / H;
    const rh = g.bottom - g.top, rw = g.right - g.left;
    let jarPx = Math.min(rh * .94, (rw * (mob() ? (W > 560 ? .42 : .6) : .42)) * JAR_HEIGHT / 2.1, H * (W > 560 && mob() ? .52 : .66));
    const f = jarPx / H, visH = JAR_HEIGHT / f, d = visH / (2 * t11);
    const cy = (g.top + g.bottom) / 2, cx = (g.left + g.right) / 2;
    camT.d = d; camT.ly = JAR_HEIGHT * .5 + (cy - H / 2) / H * visH;
    camT.x = -(cx - W / 2) / W * visH * cam.aspect;
    v.jarPx = jarPx; v.cy = cy; v.cx = cx;
    document.documentElement.style.setProperty('--gy', cy + 'px'); document.documentElement.style.setProperty('--gx', cx + 'px');
    document.documentElement.style.setProperty('--gh', Math.round(jarPx * .78) + 'px');
    if (snap) Object.assign(camS, camT);
    applyCam(); cam.updateProjectionMatrix();
  };
  const applyCam = () => { cam.position.set(camS.x, camS.ly + camS.d * .05, camS.d); cam.lookAt(camS.x, camS.ly, 0); };
  v.set = async (p, dir = 0) => {
    if (v.slug === p.slug) return; v.slug = p.slug;
    const lab = await labelFor(p); if (v.slug !== p.slug) return;
    let jar = jarCache.get(p.slug); if (!jar) { jar = buildJar(lab, { maxW: LOW ? 1536 : 2048 }); jarCache.set(p.slug, jar); } if (jar.parent) { const g = jar.parent; g.remove(jar); const k = outs.indexOf(g); if (k >= 0) outs.splice(k, 1); scene.remove(g); }
    const w = new THREE.Group(); w.add(jar);
    w.userData = { mats: jar.userData.materials, t: dir && !REDUCE ? 0 : 1, dir, t0: performance.now() };
    if (cur) { if (dir && !REDUCE) { cur.userData.t = 0; cur.userData.t0 = performance.now(); cur.userData.dir = dir; cur.userData.base = cur.rotation.y; outs.push(cur); } else scene.remove(cur); }
    cur = w; scene.add(w); setOp(w, w.userData.t < 1 ? 0 : 1);
    if (dir && !REDUCE) { rim2.intensity = 0; v.flash = 0; }
  };
  v.screenRect = () => {             // dónde aparece el frasco en pantalla
    const hgt = v.jarPx, wdt = hgt * 774 / 981 * 1.06;
    return { left: v.cx - wdt / 2, top: v.cy - hgt * .53, width: wdt, height: hgt * 1.06 };
  };
  v.face = a => { v.target = a + 2 * Math.PI * Math.round((v.target - a) / (2 * Math.PI)); v.vel = 0; v.idle = 0; };
  v.frame = dt => {
    v.idle += dt;
    if (!v.drag) { v.target += v.vel * dt; v.vel *= Math.pow(.04, dt); if (v.idle > 3.5 && !REDUCE) v.target += dt * .28; }
    v.rot += (v.target - v.rot) * (1 - Math.exp(-dt * (v.drag ? 22 : 7)));
    const kc = 1 - Math.exp(-dt * 9); camS.d += (camT.d - camS.d) * kc; camS.ly += (camT.ly - camS.ly) * kc; camS.x += (camT.x - camS.x) * kc; applyCam();
    if (cur) {
      const u = cur.userData; if (u.t < 1) u.t = Math.min(1, (performance.now() - u.t0) / 1000 / DUR);
      const e = easeO(u.t), d = u.dir || 0;
      cur.position.set(d * OFF * (1 - e), Math.sin(e * Math.PI) * .25 * Math.abs(d), -1.6 * (1 - e));
      cur.rotation.y = v.rot + d * 2.6 * (1 - e);
      cur.rotation.z = -d * .12 * (1 - e);
      cur.scale.setScalar(.82 + .18 * e);
      setOp(cur, Math.min(1, e * 2.6));
      shadow.material.opacity = e; shadow.position.x = cur.position.x; shadow.scale.setScalar(.82 + .18 * e);
    }
    for (let i = outs.length - 1; i >= 0; i--) {
      const w = outs[i], u = w.userData; u.t = Math.min(1, (performance.now() - u.t0) / 1000 / (DUR * .62));
      const e = u.t * u.t * (3 - 2 * u.t), d = u.dir;
      w.position.set(-d * OFF * 1.25 * e, 0, -2.4 * e);
      w.rotation.y = u.base - d * 2.2 * e; w.rotation.z = d * .1 * e;
      w.scale.setScalar(1 - .2 * e); setOp(w, 1 - Math.min(1, e * 1.5));
      if (u.t >= 1) { scene.remove(w); outs.splice(i, 1); }
    }
    
    renderer.render(scene, cam);
  };
  v.warm = async () => {
    for (const p of P) {
      if (jarCache.has(p.slug)) continue;
      const lab = await labelFor(p).catch(() => null); if (!lab) continue;
      const jar = buildJar(lab, { maxW: LOW ? 1536 : 2048 }); jarCache.set(p.slug, jar);
      jar.userData.materials.forEach(m => { m.transparent = true; ['map', 'normalMap'].forEach(k => m[k] && renderer.initTexture(m[k])); });
      if (!v.compiled) { const g = new THREE.Group(); g.add(jar); g.visible = true; scene.add(g); renderer.compile(scene, cam); renderer.render(scene, cam); scene.remove(g); g.remove(jar); v.compiled = true; }
      await new Promise(r => (window.requestIdleCallback || setTimeout)(r, { timeout: 400 }));
    }
  };
  v.renderer = renderer;
  let lx = 0, ly = 0, axis = '';
  canvas.addEventListener('pointerdown', e => { v.drag = true; lx = e.clientX; ly = e.clientY; axis = ''; v.vel = 0; try { canvas.setPointerCapture(e.pointerId); } catch (_) {} });
  canvas.addEventListener('pointermove', e => {
    if (!v.drag) return; const dx = e.clientX - lx, dy = e.clientY - ly;
    if (!axis && Math.hypot(dx, dy) > 6) axis = Math.abs(dx) > Math.abs(dy) ? 'x' : 'y';
    if (axis !== 'x') return;
    lx = e.clientX; ly = e.clientY; v.target += dx * .011; v.vel = dx * .66; v.idle = 0; syncFace(); if (!v.used) { v.used = true; $('#hint').classList.remove('on'); }
  });
  const up = e => { if (!v.drag) return; v.drag = false; setTimeout(syncFace, 500); };
  canvas.addEventListener('pointerup', up); canvas.addEventListener('pointercancel', () => { v.drag = false; });
  return v;
})();
function syncFace() {
  if (!V) return; const a = ((V.target % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI), back = Math.cos(a) < 0;
  $$('.seg button').forEach(b => b.classList.toggle('on', (b.dataset.face === '1') === back));
}

/* ======================= EXHIBICIONES (4 formatos) ======================= */
$('#chips').innerHTML = '<i class="chip-blob" aria-hidden="true"></i>' + [{ id: 'todos', label: 'Todos' }, ...CATS].map(c => `<button class="chip${c.id === 'todos' ? ' on' : ''}" data-filter="${c.id}">${esc(c.label)}</button>`).join('');
/* indicador líquido (blob) de categorías: el borde que va adelante se estira primero y el de atrás lo alcanza */
let blobPrev = null;
function blob(snap) {
  const box = $('#chips'), b = $('.chip-blob'), on = $('.chip.on'); if (!b || !on) return;
  const L = on.offsetLeft, R = box.clientWidth - (on.offsetLeft + on.offsetWidth), dir = blobPrev == null ? 0 : Math.sign(L - blobPrev);
  if (snap || REDUCE || !dir) b.style.transition = 'none';
  else { const fast = 'cubic-bezier(.3,.7,.2,1)', slow = 'cubic-bezier(.65,0,.25,1)';
    b.style.transition = dir > 0 ? `right .34s ${fast}, left .62s ${slow} .06s, transform .5s var(--spring)` : `left .34s ${fast}, right .62s ${slow} .06s, transform .5s var(--spring)`;
    b.classList.remove('mv'); void b.offsetWidth; b.classList.add('mv'); clearTimeout(b.t); b.t = setTimeout(() => b.classList.remove('mv'), 260); }
  b.style.left = L + 'px'; b.style.right = R + 'px'; blobPrev = L;
  if (snap || !dir) { void b.offsetWidth; b.style.transition = ''; }
  if (box.scrollWidth > box.clientWidth) { const c = L + on.offsetWidth / 2 - box.clientWidth / 2; box.scrollTo({ left: c, behavior: snap || REDUCE ? 'auto' : 'smooth' }); }
}
document.fonts.ready.then(() => blob(true)); addEventListener('resize', () => blob(true));
if (window.ResizeObserver) { const ro = new ResizeObserver(() => blob(true)); ro.observe($('#chips')); $$('.chip').forEach(c => ro.observe(c)); }
document.fonts.addEventListener && document.fonts.addEventListener('loadingdone', () => blob(true));
$('#srList').innerHTML = P.map((p, i) => `<li><button data-open="${i}">Ver ${esc(p.nombre)}</button></li>`).join('');
const items = [];
const N = P.length, STEP = Math.PI * 2 / N, RING = 3.6, JS = .64;
const LAYOUTS = {
  vitrina:   { name: 'Vitrina',    title: 'La vitrina Natural Telchi',   hint: 'Arrastra la vitrina' },
  flotante:  { name: 'Suspendidos',  title: 'Natural Telchi en suspensión', hint: 'Arrastra los frascos' },
};
let LAY = 'vitrina';
const PX = { x: 0, y: 0, tx: 0, ty: 0 };
addEventListener('pointermove', e => { if (e.pointerType !== 'mouse') return; PX.tx = e.clientX / innerWidth - .5; PX.ty = e.clientY / innerHeight - .5; document.documentElement.style.setProperty('--mx', e.clientX + 'px'); document.documentElement.style.setProperty('--my', e.clientY + 'px'); }, { passive: true });
try { const s = localStorage.getItem('nt-layout'); if (LAYOUTS[s]) LAY = s; } catch (e) {}
const wrapK = k => { k = ((k % N) + N) % N; return k >= N / 2 ? k - N : k; };

const T = (() => {
  const canvas = $('#table'); let renderer;
  try { renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' }); if (!renderer.getContext()) throw 0; }
  catch (e) { return null; }
  renderer.setPixelRatio(Math.min(devicePixelRatio, LOW ? 1.25 : 1.8));
  renderer.outputColorSpace = THREE.SRGBColorSpace; renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.12;
  const scene = new THREE.Scene();
  scene.environment = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(renderer), .03).texture;
  const cam = new THREE.PerspectiveCamera(24, 1, .1, 200);
  const key = new THREE.DirectionalLight(0xfff6e6, 2.1); key.position.set(3, 9, 7); scene.add(key);
  const fill = new THREE.DirectionalLight(0xdfe9c0, .9); fill.position.set(-7, 4, 2); scene.add(fill);
  scene.add(new THREE.HemisphereLight(0xffffff, 0xd9cdb8, .5));

  const sc = document.createElement('canvas'); sc.width = sc.height = 256; const sx = sc.getContext('2d');
  const sg = sx.createRadialGradient(128, 128, 0, 128, 128, 128); sg.addColorStop(0, 'rgba(60,40,20,.55)'); sg.addColorStop(.55, 'rgba(60,40,20,.2)'); sg.addColorStop(1, 'rgba(60,40,20,0)'); sx.fillStyle = sg; sx.fillRect(0, 0, 256, 256);
  const shTex = new THREE.CanvasTexture(sc);
  const wood = (() => {
    const c = document.createElement('canvas'); c.width = 1024; c.height = 1024; const x = c.getContext('2d');
    const g = x.createRadialGradient(512, 512, 0, 512, 512, 512); g.addColorStop(0, '#E9D3AE'); g.addColorStop(1, '#D3B184'); x.fillStyle = g; x.fillRect(0, 0, 1024, 1024);
    for (let r = 8; r < 512; r += 5 + Math.random() * 9) { x.strokeStyle = `rgba(120,80,40,${.035 + Math.random() * .05})`; x.lineWidth = 1 + Math.random() * 1.5; x.beginPath(); x.ellipse(512, 512, r, r * (.985 + Math.random() * .02), Math.random(), 0, Math.PI * 2); x.stroke(); }
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = LOW ? 4 : 8; return t;
  })();

  // --- decorados por formato
  const deco = { vitrina: new THREE.Group(), pasillo: new THREE.Group(), gradas: new THREE.Group(), flotante: new THREE.Group() };
  Object.values(deco).forEach(g => { g.userData.op = 0; scene.add(g); });
  { // vitrina: plato de roble y pedestal
    const plate = new THREE.Mesh(new THREE.CylinderGeometry(4.9, 4.82, .32, 128), [new THREE.MeshStandardMaterial({ color: 0xDCDDDD, roughness: .45, metalness: .05 }), new THREE.MeshStandardMaterial({ color: 0xF6F7F7, roughness: .55 }), new THREE.MeshStandardMaterial({ color: 0xCFD0D0, roughness: .6 })]);
    plate.position.y = -.16; deco.vitrina.add(plate);
    const trim = new THREE.Mesh(new THREE.TorusGeometry(4.86, .035, 12, 160), new THREE.MeshStandardMaterial({ color: 0xCAED57, roughness: .4 })); trim.rotation.x = Math.PI / 2; trim.position.y = -.26; deco.vitrina.add(trim);
    const ped = new THREE.Mesh(new THREE.CylinderGeometry(3.4, 3.6, 1.1, 96), new THREE.MeshStandardMaterial({ color: 0xFFFFFF, roughness: .7 })); ped.position.y = -.87; deco.vitrina.add(ped);
    const fs = new THREE.Mesh(new THREE.PlaneGeometry(13, 13), new THREE.MeshBasicMaterial({ map: shTex, transparent: true, depthWrite: false, opacity: .9 })); fs.rotation.x = -Math.PI / 2; fs.position.y = -1.42; deco.vitrina.add(fs);
  }
  { // pasillo: piso claro y línea guía lima
    const ln = new THREE.Mesh(new THREE.PlaneGeometry(.04, 30), new THREE.MeshBasicMaterial({ color: 0xA9C23F, transparent: true, opacity: .8 })); ln.rotation.x = -Math.PI / 2; ln.position.set(0, 0, -16.5); deco.pasillo.add(ln);
  }
  // gradas: un pedestal por frasco (se mueven con el frasco)
  const plinthMat = new THREE.MeshStandardMaterial({ color: 0xF6F2EB, roughness: .65 });
  const plinthTop = new THREE.MeshStandardMaterial({ map: wood, roughness: .5 });

  const slots = P.map((p, i) => {
    const g = new THREE.Group(); g.scale.setScalar(JS); scene.add(g);
    const sh = new THREE.Mesh(new THREE.PlaneGeometry(2.7, 2.7), new THREE.MeshBasicMaterial({ map: shTex, transparent: true, depthWrite: false }));
    sh.rotation.x = -Math.PI / 2; sh.position.y = .004; g.add(sh);
    const hit = new THREE.Mesh(new THREE.CylinderGeometry(1.15, 1.15, 4.1, 12), new THREE.MeshBasicMaterial({ visible: false })); hit.position.y = 2.05; hit.userData.i = i; g.add(hit);
    const pl = new THREE.Group();
    const box = new THREE.Mesh(new THREE.BoxGeometry(2.3, 6, 2.3), plinthMat); box.position.y = -3.06; pl.add(box);
    const top = new THREE.Mesh(new THREE.BoxGeometry(2.36, .12, 2.36), plinthTop); top.position.y = -.06; pl.add(top);
    const lip = new THREE.Mesh(new THREE.BoxGeometry(2.38, .03, 2.38), new THREE.MeshStandardMaterial({ color: 0xA9C23F })); lip.position.y = -.135; pl.add(lip);
    pl.userData.mats = [box.material, top.material, lip.material]; g.add(pl);
    return { g, sh, hit, pl, jar: null, mats: [], op: 1, cur: null };
  });
  P.forEach(async (p, i) => {
    const big = await labelFor(p);
    const c = document.createElement('canvas'); c.width = 1280; c.height = Math.round(big.height * 1280 / big.width); c.getContext('2d').drawImage(big, 0, 0, c.width, c.height);
    const jar = buildJar(c, { lite: LOW }); slots[i].jar = jar; slots[i].mats = jar.userData.materials; slots[i].g.add(jar);
  });

  /* posición de cada frasco según formato. k = distancia al frente (0 = seleccionado) */
  const LAYOUT = {
    vitrina: (k, i, t) => { const a = -k * STEP; return { x: Math.sin(a) * RING, y: 0, z: Math.cos(a) * RING - RING, ry: a, s: 1, op: 1, plinth: 0 }; },
    pasillo: (k, i, t) => {
      if (k < 0) { const sd = Math.round(k) % 2 ? 1 : -1; return { x: sd * (1.55 - k * 2.4), y: 0, z: -k * 1.2, ry: -sd * .5, s: 1, op: Math.max(0, 1 + k * 2.2), plinth: 0 }; }
      const side = k < .5 ? 0 : (Math.round(k) % 2 ? 1 : -1), e = Math.min(1, Math.abs(k));
      return { x: side * 1.55 * e, y: 0, z: -k * 3.1, ry: -side * .5 * e, s: 1, op: Math.max(0, 1 - Math.max(0, k - 4.5) * .7), plinth: 0 };
    },
    gradas: (k, i, t) => { const a = Math.abs(k); return { x: k * 2.05, y: -Math.min(a, 3.2) * .42 + .2, z: -Math.min(a, 4) * .65, ry: -k * .12, s: 1, op: a > 3.6 ? Math.max(0, 1 - (a - 3.6) * 1.5) : 1, plinth: 1 }; },
    flotante: (k, i, t) => { const a = Math.abs(k), bob = REDUCE ? 0 : Math.sin(t * 1.1 + i * 1.7) * .16;
      return { x: k * 2.25, y: .7 + bob - a * .12, z: -a * a * .42, s: 1.18 - Math.min(a, 3) * .08, ry: -k * .18 + (REDUCE ? 0 : Math.sin(t * .6 + i) * .1), rz: REDUCE ? 0 : Math.sin(t * .8 + i * 2.3) * .05, op: a > 3.2 ? Math.max(0, 1 - (a - 3.2) * 1.6) : 1, plinth: 0, float: 1 }; },
  };
  const CAM = {
    vitrina:  { pos: [0, 4.2, 10.2], look: [0, .8, -2.6], fit: 11.4 },
    pasillo:  { pos: [0, 2.3, 6.2],  look: [0, 1.1, -5],  fit: 7.2 },
    gradas:   { pos: [0, 2.9, 9.6],  look: [0, .6, -1],   fit: 10.8 },
    flotante: { pos: [0, 2.2, 9.4],  look: [0, 1.4, -1.5], fit: 10.8 },
  };

  const t = { c: 0, target: 0, vel: 0, drag: false, idle: 0, front: 0, hover: -1, zoom: 0, zoomT: 0, mix: {} };
  Object.keys(LAYOUTS).forEach(k => t.mix[k] = k === LAY ? 1 : 0);
  t.frontOf = c => ((Math.round(c) % N) + N) % N;
  t.goTo = (i, instant) => { let d = wrapK(i - t.target); t.target += d; t.vel = 0; t.idle = 0; if (instant) t.c = t.target; };
  t.spinning = () => Math.abs(t.target - t.c) > .03;
  t.fit = () => {
    const w = innerWidth, h = innerHeight; sizeTo(renderer, w, h); cam.aspect = w / h; cam.updateProjectionMatrix();
    const ch = $('#chips').getBoundingClientRect(), top = Math.max($('.intro').getBoundingClientRect().bottom, getComputedStyle($('#chips')).position === 'fixed' ? ch.bottom : 64, 64) + 8, bot = $('.cap').getBoundingClientRect().top - 4;
    t.rh = Math.max(160, bot - top); t.cy = (top + bot) / 2; document.documentElement.style.setProperty('--hz', (t.cy + t.rh * .22) + 'px');
  };
  const tmpA = new THREE.Vector3(), tmpL = new THREE.Vector3(), up = new THREE.Vector3();
  function camFor(mixW, zoomTo) {
    const pos = new THREE.Vector3(), look = new THREE.Vector3(); let fit = 0;
    Object.entries(mixW).forEach(([k, w]) => { if (!w) return; const c = CAM[k]; pos.add(tmpA.set(...c.pos).multiplyScalar(w)); look.add(tmpL.set(...c.look).multiplyScalar(w)); fit += c.fit * w; });
    // alejar según ancho disponible y alto libre
    const tn = Math.tan(THREE.MathUtils.degToRad(12)), dir = pos.clone().sub(look), len = dir.length();
    const needW = fit / (2 * tn * cam.aspect), needH = fit * .62 / (2 * tn) * (innerHeight / t.rh);
    const k = Math.max(1, Math.max(needW, needH) / len);
    pos.copy(look).add(dir.multiplyScalar(k));
    // desplazar verticalmente al hueco libre
    const visH = 2 * tn * len * k, off = (t.cy - innerHeight / 2) / innerHeight * visH;
    pos.y += off; look.y += off;
    if (zoomTo) { pos.lerp(zoomTo.pos, t.zoom); look.lerp(zoomTo.look, t.zoom); }
    return { pos, look };
  }
  t.screenRectOf = i => {
    const g = slots[i].g, a = new THREE.Vector3(), b = new THREE.Vector3();
    g.getWorldPosition(a); b.copy(a); b.y += 4.04 * g.scale.y; a.project(cam); b.project(cam);
    const yb = (1 - a.y) / 2 * innerHeight, yt = (1 - b.y) / 2 * innerHeight, x = (a.x + 1) / 2 * innerWidth, hg = yb - yt, wd = hg * 774 / 981 * 1.06;
    return { left: x - wd / 2, top: yt - hg * .03, width: wd, height: hg * 1.06 };
  };
  const ray = new THREE.Raycaster(), ptr = new THREE.Vector2();
  t.pick = e => { ptr.set(e.clientX / innerWidth * 2 - 1, -(e.clientY / innerHeight) * 2 + 1); ray.setFromCamera(ptr, cam); const h = ray.intersectObjects(slots.filter(s => s.op > .3).map(s => s.hit), false)[0]; return h ? h.object.userData.i : -1; };
  let lx = 0, dx0 = 0, moved = false;
  canvas.addEventListener('pointerdown', e => { t.drag = true; lx = dx0 = e.clientX; moved = false; t.vel = 0; try { canvas.setPointerCapture(e.pointerId); } catch (_) {} });
  canvas.addEventListener('pointermove', e => {
    if (t.drag) { const dx = e.clientX - lx; lx = e.clientX; if (Math.abs(e.clientX - dx0) > 6) moved = true; if (moved) { const ppi = Math.min(260, innerWidth * .28); t.target -= dx / ppi; t.vel = -dx / ppi * 60; t.idle = 0; } return; }
    if (e.pointerType !== 'mouse') return;
    const i = t.pick(e); if (i !== t.hover) { t.hover = i; canvas.style.cursor = i >= 0 ? 'pointer' : 'grab'; caption(); }
  });
  const end = e => {
    if (!t.drag) return; t.drag = false;
    if (!moved) { const i = t.pick(e); if (i >= 0) { if (!vis().includes(i)) setFilter('todos'); if (i === t.front && !t.spinning()) openFromTable(i); else t.goTo(i); } return; }
    t.target = Math.round(t.target + t.vel * .12); t.vel = 0;
    const f = t.frontOf(t.target); if (!vis().includes(f) && vis().length) t.goTo(nearestVisible(f));
  };
  canvas.addEventListener('pointerup', end); canvas.addEventListener('pointercancel', () => { t.drag = false; });
  canvas.addEventListener('pointerleave', () => { if (t.hover !== -1) { t.hover = -1; caption(); } });
  let wl = 0; canvas.addEventListener('wheel', e => { const d = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY; if (Math.abs(d) < 14) return; const now = performance.now(); if (now - wl < 420) return; wl = now; tStep(d > 0 ? 1 : -1); }, { passive: true });

  const op = (m, o) => { m.transparent = true; m.opacity = o; m.depthWrite = o > .5; };
  let clock = 0;
  t.frame = dt => {
    clock += dt; t.idle += dt;
    if (!t.drag && t.idle > 6 && !REDUCE && S.mode === 'shelf') { tStep(1); t.idle = 2.4; }
    t.c += (t.target - t.c) * (1 - Math.exp(-dt * (t.drag ? 18 : 5.2)));
    const f = t.frontOf(t.c); if (f !== t.front) { t.front = f; caption(); }
    // mezcla entre formatos (transición animada)
    { const pr = Math.min(1, (performance.now() - (t.mixT0 || 0)) / 1100), e = pr < .5 ? 4 * pr ** 3 : 1 - (-2 * pr + 2) ** 3 / 2; Object.keys(t.mix).forEach(k => { const w = k === LAY ? 1 : 0, f = (t.mixFrom || {})[k] ?? w; t.mix[k] = f + (w - f) * e; }); }
    const tot = Object.values(t.mix).reduce((a, b) => a + b, 0) || 1;
    // decorados
    Object.entries(deco).forEach(([k, g]) => {
      const w = (t.mix[k] || 0) / tot; g.visible = w > .01; if (!g.visible) return;
      if (k === 'vitrina') { g.rotation.y = -t.c * STEP; g.position.set(0, (1 - w) * -3, -RING); }
      g.traverse(o => { if (o.material) [].concat(o.material).forEach(m => { if (m.userData.base === undefined) m.userData.base = m.opacity; op(m, m.userData.base * w); }); });
    });
    const v = vis();
    slots.forEach((s, i) => {
      const k = wrapK(i - t.c);
      let x = 0, y = 0, z = 0, ry = 0, rz = 0, o = 0, pl = 0, fl = 0, sc = 0;
      Object.entries(t.mix).forEach(([name, w]) => { if (!w) return; const L = LAYOUT[name](k, i, clock); x += L.x * w; y += L.y * w; sc += (L.s || 1) * w; z += L.z * w; ry += L.ry * w; rz += (L.rz || 0) * w; o += L.op * w; pl += L.plinth * w; fl += (L.float || 0) * w; });
      x /= tot; y /= tot; sc /= tot; s.g.scale.setScalar(JS * sc); z /= tot; ry /= tot; rz /= tot; o /= tot; pl /= tot; fl /= tot;
      const front = i === t.front && !t.spinning(), lift = (front ? .2 : 0) * (1 - fl) + (i === t.hover ? .12 : 0);
      s.lift = (s.lift || 0) + (lift - (s.lift || 0)) * (1 - Math.exp(-dt * 8));
      s.g.position.set(x, y + s.lift, z); s.g.rotation.set(0, ry, rz);
      if (s.jar) s.jar.rotation.y = front && !fl ? Math.sin(clock / 1.4) * .12 : (fl && !REDUCE ? Math.sin(clock * .5 + i) * .45 : 0);
      const tgt = (v.includes(i) ? 1 : 0) * Math.max(0, Math.min(1, o));
      s.op += (tgt - s.op) * (1 - Math.exp(-dt * (tgt < s.op ? 26 : 7)));
      s.mats.forEach(m => op(m, s.op)); s.g.visible = s.op > .02;
      s.pl.visible = pl > .01; s.pl.position.y = -s.lift; s.pl.userData.mats.forEach(m => op(m, pl * Math.min(1, s.op * 1.2)));
      s.sh.material.opacity = (1 - pl) * s.op * (1 - s.lift * 2) * (fl ? .55 : 1); s.sh.position.y = .004 - s.lift - (fl ? y : 0) * 0;
      if (fl > .5) { s.sh.position.y = -y / JS + .004 - s.lift; s.sh.scale.setScalar(.9 - y * .2); } else s.sh.scale.setScalar(1);
    });
    t.zoom += (t.zoomT - t.zoom) * (1 - Math.exp(-dt * (t.zoomT ? 11 : 6)));
    let zt = null;
    if (t.zoom > .001) { const p = new THREE.Vector3(); slots[t.front].g.getWorldPosition(p); zt = { pos: p.clone().add(new THREE.Vector3(0, 1.6, 4.2)), look: p.clone().add(new THREE.Vector3(0, 1.3, 0)) }; }
    const C = camFor(t.mix, zt);
    if (t.t0 === undefined) t.t0 = performance.now();
    const ip = REDUCE ? 1 : Math.min(1, (performance.now() - t.t0) / 2200), ie = 1 - Math.pow(1 - ip, 4);
    const dv = C.pos.clone().sub(C.look); C.pos.copy(C.look).add(dv.multiplyScalar(1 + .45 * (1 - ie))); C.pos.y -= 1.6 * (1 - ie);
    if (!REDUCE) { PX.x += (PX.tx - PX.x) * (1 - Math.exp(-dt * 3)); PX.y += (PX.ty - PX.y) * (1 - Math.exp(-dt * 3)); const pk = 1 - t.zoom; C.pos.x += PX.x * .9 * pk; C.pos.y += -PX.y * .45 * pk; }
    cam.position.copy(C.pos); cam.lookAt(C.look);
    renderer.render(scene, cam);
  };
  t.setLayout = name => { if (name === LAY) return; t.mixFrom = { ...t.mix }; t.mixT0 = performance.now(); LAY = name; try { localStorage.setItem('nt-layout', name); } catch (e) {} t.idle = 0; };
  t.renderer = renderer;
  return t;
})();
if (!T) document.documentElement.classList.add('no3d');
function nearestVisible(f) { const v = vis(); let best = v[0], bd = 99; v.forEach(i => { let d = Math.abs(i - f); d = Math.min(d, N - d); if (d < bd) { bd = d; best = i; } }); return best; }
function tStep(d) { if (!T) return; const v = vis(); if (!v.length) return; let i = T.frontOf(T.target), steps = 0; for (let k = 0; k < N; k++) { i = (i + d + N) % N; steps += d; if (v.includes(i)) break; } T.target = Math.round(T.target) + steps; T.vel = 0; T.idle = 0; }
function openFromTable(i) {
  if (!T) { openFocus(i); return; }
  T.zoomT = 1; T.idle = 0;
  setTimeout(() => { openFocus(i, { rect: T.screenRectOf(i), src: P[i].renderFront }); }, REDUCE ? 0 : 260);
}
function renderLayouts() {
  $('#layouts').innerHTML = '<i class="lay-thumb" aria-hidden="true"></i>' + Object.entries(LAYOUTS).map(([k, L]) => `<button class="lay${k === LAY ? ' on' : ''}" data-lay="${k}" aria-pressed="${k === LAY}">${L.name}</button>`).join('');
  requestAnimationFrame(() => { const on = $('.lay.on'), th = $('.lay-thumb'); if (on && th) { th.style.width = on.offsetWidth + 'px'; th.style.transform = `translateX(${on.offsetLeft - 4}px)`; } });
  $('#introT').textContent = LAYOUTS[LAY].title; $('#capH').textContent = LAYOUTS[LAY].hint;
}
renderLayouts();
document.addEventListener('click', e => { const b = e.target.closest('[data-lay]'); if (!b || !T) return; T.setLayout(b.dataset.lay); renderLayouts(); });

function caption() {
  const i = T ? (T.hover >= 0 ? T.hover : T.front) : -1;
  $('.cap').style.setProperty('--cc', i >= 0 ? P[i].color : ''); if (i >= 0) document.documentElement.style.setProperty('--tint', P[i].color);
  if (i >= 0) { const p = P[i], ct = $('.cap-t');
    if (ct.dataset.i !== String(i)) { ct.dataset.i = i; ct.classList.remove('swap'); void ct.offsetWidth; if (!REDUCE) ct.classList.add('swap'); }
    $('#capN').textContent = p.nombre; $('#capM').textContent = `${p.sub} · ${fmt(p.precio)}`; }
  $('#capI').textContent = `${pad(vis().indexOf(i) + 1 || 1)} / ${pad(vis().length)}`;
}
function dock() {}
function setFilter(id) {
  S.filter = id; $$('.chip').forEach(c => c.classList.toggle('on', c.dataset.filter === id)); blob();
  const v = vis(); if (T && v.length && !v.includes(T.frontOf(T.target))) T.goTo(nearestVisible(T.frontOf(T.target)));
  caption();
}

/* ======================= NOMBRE GRANDE (FOCO) ======================= */
const nameCtx = document.createElement('canvas').getContext('2d');
function nameTop() { return (innerHeight < 560 ? 54 : mob() ? 132 : 142); }
function nameLayout(name) {
  if (innerHeight < 560) return { text: name, fs: 0, lines: 0 };
  const W = innerWidth, H = innerHeight, fam = getComputedStyle(document.documentElement).getPropertyValue('--D') || 'Bebas Neue';
  nameCtx.font = `400 100px ${fam}`;
  const wOf = t => nameCtx.measureText(t.toUpperCase()).width * 1.01 + 8;
  const maxW = W * (mob() ? .9 : .84), maxF = H < 560 ? H * .16 : mob() ? Math.min(W * .2, 96) : Math.min(H * .19, 210), minF = H < 560 ? 40 : mob() ? 56 : 104;
  const f1 = Math.min(maxF, 100 * maxW / wOf(name));
  if (f1 >= minF || !name.includes(' ')) return { text: name, fs: Math.round(f1), lines: 1 };
  const ws = name.split(' '); let best = null;
  for (let k = 1; k < ws.length; k++) { const a = ws.slice(0, k).join(' '), b = ws.slice(k).join(' '), m = Math.max(wOf(a), wOf(b)); if (!best || m < best.m) best = { a, b, m }; }
  return { text: best.a + '\n' + best.b, fs: Math.round(Math.min(maxF, 100 * maxW / best.m)), lines: 2 };
}
/* ======================= FOCO ======================= */
function setMode(m) { S.mode = m; document.body.classList.remove('m-shelf', 'm-focus', 'm-detail'); document.body.classList.add('m-' + m); $('#detail').setAttribute('aria-hidden', String(m !== 'detail')); if (V && m !== 'shelf') requestAnimationFrame(() => { V.fit(); ghosts(); }); }
function renderFocus() {
  const p = P[S.sel], v = vis();
  $('#studio').style.setProperty('--c', p.color); $('#focus').style.setProperty('--c', p.color);
  const wm = $('#wm'), NL = nameLayout(p.nombre); S.nameL = NL; wm.classList.add('out'); clearTimeout(wm.t);
  wm.t = setTimeout(() => { wm.textContent = NL.text; wm.style.setProperty('--wmF', NL.fs + 'px'); wm.classList.remove('out'); }, REDUCE ? 0 : 240);
  if (V && S.mode !== 'shelf') requestAnimationFrame(() => V.fit());
  $('#fBadge').textContent = p.badge;
  const nm = $('#fName'); nm.setAttribute('aria-label', p.nombre);
  let k = 0; nm.innerHTML = p.nombre.split(' ').map(w => `<span class="w" aria-hidden="true">${[...w].map(c => `<span style="--i:${k++}">${esc(c)}</span>`).join('')}</span>`).join(' ');
  nm.dataset.dir = S.dir > 0 ? 'r' : 'l'; nm.classList.remove('anim'); void nm.offsetWidth; nm.classList.add('anim');
  $('#fSub').textContent = `${p.cont} · ${fmt(p.precio)}`;
  const sub = $('#fSub'); sub.classList.remove('fadeup'); void sub.offsetWidth; sub.classList.add('fadeup');
  $('#counter').innerHTML = `<span>${pad(v.indexOf(S.sel) + 1)} / ${pad(v.length)}</span><i><b style="--pr:${(v.indexOf(S.sel) + 1) / v.length * 100}%"></b></i>`;
  $('#fallback').src = p.render; $('#fallback').alt = p.nombre;
  ghosts(); syncFace();
}
$('#ghosts').innerHTML = P.map((p, i) => `<div class="ghost" data-ghost="${i}" style="left:50vw;opacity:0"><img src="${p.renderFront}" alt=""></div>`).join('');
const gEls = $$('.ghost');
function ghosts() {
  const v = vis(), j = v.indexOf(S.sel), n = v.length, m = mob();
  gEls.forEach((el, i) => {
    const idx = v.indexOf(i);
    if (idx < 0) { el.style.opacity = 0; el.style.pointerEvents = 'none'; return; }
    let k = idx - j; if (k > n / 2) k -= n; if (k < -n / 2) k += n;
    const a = Math.abs(k), sg = Math.sign(k);
    const jw = (V ? V.jarPx : innerHeight * .5) * 774 / 981, gap = Math.max(m ? 40 : 20, (jw * .62 + jw * .45) / innerWidth * 100), step = m ? 14 : Math.min(11, gap * .45);
    const left = 50 + sg * (a ? gap + (a - 1) * step : 0);
    const op = a === 0 ? 0 : a === 1 ? (sg > 0 ? .55 : .38) : a === 2 ? .22 : 0;
    const base = V ? V.cx / innerWidth * 100 : 50, X = a > 3 ? 50 + sg * 120 : base + (left - 50); el.style.left = '0';
    el.style.opacity = m ? op * .6 : op;
    el.style.transform = `translate(calc(${X}vw - 50%),-44%) scale(${a === 0 ? 1.25 : 1 - a * .07})`;
    el.style.filter = LOW ? 'none' : `blur(${a === 0 ? 8 : 1.5 + a}px) saturate(.75) contrast(.9)`;
    el.style.zIndex = 5 - a; el.style.pointerEvents = a && a <= 2 ? 'auto' : 'none';
  });
}
async function openFocus(i, from) {
  if (from && from.getBoundingClientRect) from = { rect: from.getBoundingClientRect(), src: from.src };
  S.sel = i; S.qty = 1;
  renderFocus(); setMode('focus'); setHash(false);
  if (V && !V.used) { setTimeout(() => $('#hint').classList.add('on'), 700); setTimeout(() => $('#hint').classList.remove('on'), 5200); }
  if (!V) return;
  V.target = V.rot = -.4; V.vel = 0; V.idle = 0; V.fit(true);
  const canvas = $('#jar3d'); canvas.style.opacity = 0;
  await V.set(P[i]);
  if (from && !REDUCE) {
    const a = from.rect, b = V.screenRect();
    const fly = Object.assign(document.createElement('img'), { src: from.src, className: 'fly' });
    Object.assign(fly.style, { left: b.left + 'px', top: b.top + 'px', width: b.width + 'px', height: b.height + 'px' });
    document.body.appendChild(fly);
    const sx = a.width / b.width, sy = a.height / b.height;
    const an = fly.animate([{ transform: `translate(${a.left - b.left}px,${a.top - b.top}px) scale(${sx},${sy})`, transformOrigin: '0 0' }, { transform: 'none', transformOrigin: '0 0' }], { duration: 430, easing: 'cubic-bezier(.25,.9,.25,1)' });
    an.onfinish = () => { canvas.style.transition = 'opacity .18s'; canvas.style.opacity = 1; fly.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 180 }).onfinish = () => fly.remove(); };
  } else canvas.style.opacity = 1;
}
function closeFocus() {
  if (S.mode === 'detail') setMode('focus');
  setMode('shelf'); setHash(false);
  if (T) { T.goTo(S.sel, true); T.zoomT = 0; T.zoom = .55; T.idle = 0; caption(); }
}
async function select(i, dir) {
  if (i === S.sel || S.busy) return; S.busy = true; setTimeout(() => S.busy = false, 520); S.sel = i; S.qty = 1; S.dir = dir || 1;
  renderFocus();
  if (S.mode === 'detail') { renderDetail(); $('#detail').scrollTop = 0; setHash(true); }
  if (V) { V.target = V.rot = -.4; V.vel = 0; V.idle = 0; await V.set(P[i], dir || 1); syncFace(); }
}
function step(d) { const v = vis(); if (!v.length) return; const j = (v.indexOf(S.sel) + d + v.length) % v.length; select(v[j], d); }

{ let sx = null, sy = 0; const zone = $('.info');
  zone.addEventListener('pointerdown', e => { sx = e.clientX; sy = e.clientY; });
  zone.addEventListener('pointerup', e => { if (sx === null) return; const dx = e.clientX - sx, dy = e.clientY - sy; sx = null; if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.3) step(dx < 0 ? 1 : -1); });
  let wl = 0; $('#focus').addEventListener('wheel', e => { if (S.mode !== 'focus') return; const d = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY; if (Math.abs(d) < 18) return; const now = performance.now(); if (now - wl < 900) return; wl = now; step(d > 0 ? 1 : -1); }, { passive: true });
}

/* ======================= FICHA ======================= */
function countTo(el, to) {
  const from = +(el.dataset.v || to); el.dataset.v = to; if (REDUCE || from === to) { el.textContent = fmt(to); return; }
  const t0 = performance.now(), d = 520; cancelAnimationFrame(el._r);
  const st = n => { const k = Math.min(1, (n - t0) / d), e = 1 - Math.pow(1 - k, 3); el.textContent = fmt(Math.round(from + (to - from) * e)); if (k < 1) el._r = requestAnimationFrame(st); };
  el._r = requestAnimationFrame(st);
}
function shipHTML(t) { const f = CONFIG.despachoGratis - t, pct = clamp(t / CONFIG.despachoGratis * 100, 0, 100); return `<p class="d-ship">${f > 0 ? `Te faltan ${fmt(f)} para despacho gratis` : 'Este pedido tiene despacho gratis'}</p><div class="bar"><i style="width:${pct}%"></i></div>`; }
function renderDetail() {
  const p = P[S.sel], v = vis();
  $('#dBody').innerHTML = `
    <div class="d-top"><button class="d-back" data-act="back">← Volver al frasco</button><div class="d-nav"><button data-act="prev" aria-label="Anterior">←</button><button data-act="next" aria-label="Siguiente">→</button></div></div>
    <p class="d-cat">${p.badge ? esc(p.badge) + ' · ' : ''}${p.cats.map(catLabel).join(' · ')} · ${pad(v.indexOf(S.sel) + 1)}/${pad(v.length)}</p>
    <h1 class="d-name">${esc(p.nombre)}</h1><p class="d-sub">${esc(p.sub)} · ${esc(p.cont)}</p>
    <p class="d-price" id="dPrice">${fmt(p.precio * S.qty)}</p><div id="dShip">${shipHTML(p.precio * S.qty + cartTotal())}</div>
    <p class="d-desc">${esc(p.desc)}</p>
    <div class="buy"><div class="qty"><button data-q="-1" aria-label="Menos">−</button><span id="dQ">${S.qty}</span><button data-q="1" aria-label="Más">+</button></div><button class="btn btn-ink" data-act="add">Agregar al carro</button></div>
    <div class="more"><button class="btn btn-lime" data-act="now">Comprar ahora</button><a class="btn btn-line" href="https://wa.me/${CONFIG.whatsapp}?text=${encodeURIComponent('Hola! Quiero consultar por ' + p.nombre + ' (' + p.cont + ')')}" target="_blank" rel="noopener">WhatsApp</a></div>
    <div class="tabs"><div class="tab-b" role="tablist"><button class="on" data-tab="0" role="tab">Composición</button><button data-tab="1" role="tab">Modo de uso</button><button data-tab="2" role="tab">Precauciones</button></div>
      <div class="tab" data-pane="0"><table>${p.comp.map(([a, b]) => `<tr><td>${esc(a)}</td><td>${esc(b)}</td></tr>`).join('')}</table><p class="note">${esc(p.compNota)}</p></div>
      <div class="tab" data-pane="1" hidden><p>${esc(p.uso)}</p></div>
      <div class="tab" data-pane="2" hidden><ul>${PREC.concat(p.extra || []).map(x => `<li>${esc(x)}</li>`).join('')}</ul></div></div>
    <div class="trust"><span><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M12 21c-5-2-8-6-8-11 4 0 6 1 8 3 2-2 4-3 8-3 0 5-3 9-8 11Z"/></svg>Cápsulas vegetales</span><span><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M3 7h11v9H3zM14 10h4l3 3v3h-7"/><circle cx="7" cy="17.5" r="1.6"/><circle cx="17" cy="17.5" r="1.6"/></svg>Despacho 24–72 h</span><span><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M12 3 4 6v6c0 4.5 3.4 8.2 8 9 4.6-.8 8-4.5 8-9V6l-8-3Z"/><path d="m8.5 12 2.5 2.5 4.5-5"/></svg>Res. Seremi de Salud</span></div>
    <a class="d-link" href="${esc(p.url)}" target="_blank" rel="noopener">Ver en la tienda actual ↗</a>`;
}
function openDetail() { S.qty = 1; renderDetail(); setMode('detail'); $('#detail').scrollTop = 0; setHash(true); V && V.face(-.35); }
function closeDetail() { setMode('focus'); renderFocus(); setHash(false); }
function setHash(on) { try { history.replaceState(null, '', on ? '#' + P[S.sel].slug : location.pathname + location.search); } catch (e) {} }

/* ======================= CARRO ======================= */
let cart = []; try { cart = JSON.parse(localStorage.getItem('nt-expo') || '[]'); } catch (e) {}
const save = () => { try { localStorage.setItem('nt-expo', JSON.stringify(cart)); } catch (e) {} };
const bySlug = s => P.find(p => p.slug === s);
const cartTotal = () => cart.reduce((a, c) => a + (bySlug(c.slug)?.precio || 0) * c.qty, 0);
const base = () => CONFIG.tienda.replace(/\/$/, '');
function renderCart() {
  const n = cart.reduce((a, c) => a + c.qty, 0), el = $('#cartN'); el.textContent = n; el.classList.add('bump'); setTimeout(() => el.classList.remove('bump'), 250);
  const t = cartTotal(); $('#drT').textContent = fmt(t);
  $('#drShip').innerHTML = t ? shipHTML(t) : `Despacho gratis sobre ${fmt(CONFIG.despachoGratis)}`;
  $('#drL').innerHTML = cart.length ? cart.map((c, k) => { const p = bySlug(c.slug); if (!p) return ''; return `<div class="ln" style="--c:${p.color}"><div class="ln-m"><img src="${p.renderFront}" alt=""></div>
    <div><h4>${esc(p.nombre)}</h4><p>${esc(p.cont)}</p><div class="qty"><button data-cq="${k}" data-d="-1" aria-label="Quitar uno">−</button><span>${c.qty}</span><button data-cq="${k}" data-d="1" aria-label="Agregar uno">+</button></div></div>
    <div><p class="ln-p">${fmt(p.precio * c.qty)}</p><button class="ln-rm" data-rm="${k}">Quitar</button></div></div>`; }).join('') : '<p class="dr-e">Tu carro está vacío.</p>';
  $('#drN').textContent = CONFIG.tienda ? 'Serás redirigido al pago seguro de la tienda.' : 'Propuesta demo: aún no conectada a la tienda, no se realizan cobros.';
}
function openCart(o) { $('#cart').classList.toggle('on', o); $('#scrim').classList.toggle('on', o); $('#cart').setAttribute('aria-hidden', String(!o)); }
async function add(p, qty, btn) {
  if (CONFIG.tienda) {
    if (!p.wooId) { toast('Falta el ID de WooCommerce de este producto'); return false; }
    if (btn) btn.disabled = true;
    try { const r = await fetch(base() + '/?wc-ajax=add_to_cart', { method: 'POST', credentials: 'include', body: new URLSearchParams({ product_id: p.wooId, quantity: qty }) }); const j = await r.json(); if (!j || j.error) throw 0; }
    catch (e) { toast('No se pudo agregar. Intenta de nuevo.'); if (btn) btn.disabled = false; return false; }
    if (btn) btn.disabled = false;
  }
  const ex = cart.find(c => c.slug === p.slug); ex ? ex.qty += qty : cart.push({ slug: p.slug, qty }); save(); renderCart(); if (!document.querySelector(".drawer.on")) setTimeout(() => { if (!document.querySelector(".drawer.on")) toast(`${p.nombre} agregado al carro`); }, 60); return true;
}
renderCart();

/* ======================= EVENTOS ======================= */
document.addEventListener('click', e => {
  const t = e.target.closest('[data-act],[data-filter],[data-face],[data-ghost],[data-q],[data-tab],[data-cq],[data-rm],[data-open]'); if (!t) return;
  if (t.dataset.filter) { setFilter(t.dataset.filter); return; }
  if (t.dataset.open) { openFocus(+t.dataset.open); return; }
  if (t.dataset.face) { V && V.face(t.dataset.face === '1' ? Math.PI : 0); $$('.seg button').forEach(b => b.classList.toggle('on', b === t)); return; }
  if (t.dataset.ghost) { const i = +t.dataset.ghost, v = vis(); select(i, v.indexOf(i) > v.indexOf(S.sel) ? 1 : -1); return; }
  if (t.dataset.q) { S.qty = clamp(S.qty + +t.dataset.q, 1, 20); const p = P[S.sel]; $('#dQ').textContent = S.qty; countTo($('#dPrice'), p.precio * S.qty); $('#dShip').innerHTML = shipHTML(p.precio * S.qty + cartTotal()); return; }
  if (t.dataset.tab) { $$('.tab-b button').forEach(b => b.classList.toggle('on', b === t)); $$('[data-pane]').forEach(pn => pn.hidden = pn.dataset.pane !== t.dataset.tab); return; }
  if (t.dataset.cq) { const c = cart[+t.dataset.cq]; c.qty += +t.dataset.d; if (c.qty < 1) cart.splice(+t.dataset.cq, 1); save(); renderCart(); return; }
  if (t.dataset.rm) { cart.splice(+t.dataset.rm, 1); save(); renderCart(); return; }
  const a = t.dataset.act, p = P[S.sel];
  if (a === 'home') { e.preventDefault(); if (S.mode !== 'shelf') closeFocus(); }
  else if (a === 'browse') { const v = vis(); if (v.length) { const f = T ? T.frontOf(T.target) : v[0]; openFromTable(v.includes(f) ? f : v[0]); } }
  else if (a === 'tprev') tStep(-1);
  else if (a === 'tnext') tStep(1);
  else if (a === 'close') closeFocus();
  else if (a === 'detail') openDetail();
  else if (a === 'back') closeDetail();
  else if (a === 'prev') step(-1);
  else if (a === 'next') step(1);
  else if (a === 'add') add(p, S.qty, t).then(ok => ok && openCart(true));
  else if (a === 'now') { if (CONFIG.tienda && p.wooId) location.href = `${base()}${CONFIG.rutaCheckout}?add-to-cart=${p.wooId}&quantity=${S.qty}`; else add(p, S.qty).then(ok => ok && openCart(true)); }
  else if (a === 'cart') openCart(true);
  else if (a === 'closeCart') openCart(false);
  else if (a === 'checkout') { if (!cart.length) toast('Tu carro está vacío'); else if (CONFIG.tienda) location.href = base() + CONFIG.rutaCarrito; else toast('Propuesta demo: aquí se conecta el pago de la tienda'); }
});
$('#scrim').addEventListener('click', () => openCart(false));
$('#detail').addEventListener('click', e => { if (mob() && e.target.classList.contains('handle')) closeDetail(); });
addEventListener('keydown', e => {
  if (e.key === 'Escape') { if ($('#cart').classList.contains('on')) openCart(false); else if (S.mode === 'detail') closeDetail(); else if (S.mode === 'focus') closeFocus(); }
  if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') { const d = e.key === 'ArrowRight' ? 1 : -1; if (S.mode === 'shelf') tStep(d); else step(d); }
  if (e.key === 'Enter' && S.mode === 'shelf' && T && document.activeElement === document.body) openFromTable(T.frontOf(T.target));
});
let rz; addEventListener('resize', () => { clearTimeout(rz); rz = setTimeout(() => { caption(); if (T) T.fit(); if (V) V.fit(true); if (S.mode !== 'shelf') ghosts(); }, 100); });

/* ======================= ARRANQUE ======================= */
(async () => {
  try { await Promise.race([Promise.all([document.fonts.load('40px "Bebas Neue"'), document.fonts.load('500 20px "Instrument Sans Variable"')]), new Promise(r => setTimeout(r, 2500))]); } catch (e) {}
  if (T) T.fit();
  caption(); $('#loader').classList.add('done');
  if (V) {
    V.fit();
    let last = performance.now(), wasShelf = true, leftAt = 0; const perf = { acc: 0, n: 0, pr: Math.min(devicePixelRatio, LOW ? 1.5 : 2) };
    const loop = now => {
      const dt = Math.min(.05, (now - last) / 1000); last = now;
      const shelf = S.mode === 'shelf'; if (wasShelf && !shelf) leftAt = now; wasShelf = shelf;
      if (T && (shelf || now - leftAt < (LOW ? 0 : 700))) T.frame(dt);
      perf.acc += dt; perf.n++; if (perf.acc > 1.5) { const avg = perf.acc / perf.n; perf.acc = perf.n = 0;
        if (avg > 1 / 42 && perf.pr > 1) { perf.pr = Math.max(1, perf.pr - .25); [T && T.renderer, V && V.renderer].forEach(r => r && r.setPixelRatio(Math.min(r.getPixelRatio(), perf.pr))); if (T) T.fit(); if (V) V.fit(); } }
      if (!shelf) V.frame(dt);
      requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
    // precarga de etiquetas en segundo plano
    setTimeout(() => V.warm(), 900);
  }
  const m = location.hash.match(/^#([\w-]+)$/); const i = m ? P.findIndex(p => p.slug === m[1]) : -1;
  if (i >= 0) { await openFocus(i); setTimeout(openDetail, 300); }
})();

setTimeout(() => document.body.classList.remove('intro-on'), 2600);
