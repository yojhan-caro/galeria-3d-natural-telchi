/* Frasco Natural Telchi en 3D.
   Silueta medida desde la foto oficial del envase (radio del cuerpo = 1).
   La etiqueta frontal es la foto "desenrollada"; el reverso se genera con canvas. */
import * as THREE from 'three';

// [radio, altura] — perfil del cuerpo (vidrio/PET oscuro), de abajo hacia arriba
const BODY = [[0,0],[.15,0],[.57,.04],[.73,.08],[.83,.12],[.876,.16],[.916,.2],[.946,.24],[.966,.28],[.987,.36],[1,.4],
  [1,2.85],[.99,2.95],[.976,2.99],[.946,3.03],[.919,3.07],[.883,3.11],[.839,3.15],[.809,3.19],[.795,3.23],[.789,3.27],[.779,3.31],[.77,3.345],[0,3.345]];
// tapa
const CAP = [[0,3.33],[.85,3.33],[.856,3.36],[.856,3.86],[.85,3.89],[.826,3.915],[.775,3.95],[.66,3.99],[.45,4.025],[0,4.04]];
export const LABEL = { r: 1.008, y0: .33, y1: 2.88 };
export const JAR_HEIGHT = 4.04;

const toPts = a => a.map(([r, y]) => new THREE.Vector2(r, y));

function ridgeNormalMap() {
  const c = document.createElement('canvas'); c.width = 512; c.height = 4;
  const x = c.getContext('2d'), img = x.createImageData(512, 4);
  for (let i = 0; i < 512; i++) {
    const nx = Math.sin(i / 512 * Math.PI * 2 * 90) * .55;               // 90 estrías
    const r = Math.round((nx * .5 + .5) * 255);
    for (let j = 0; j < 4; j++) { const k = (j * 512 + i) * 4; img.data[k] = r; img.data[k + 1] = 128; img.data[k + 2] = 255; img.data[k + 3] = 255; }
  }
  x.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; return t;
}

function wrapText(x, text, maxW) {
  const out = []; let cur = '';
  for (const w of text.split(' ')) { const t = cur ? cur + ' ' + w : w; if (x.measureText(t).width > maxW && cur) { out.push(cur); cur = w; } else cur = t; }
  if (cur) out.push(cur); return out;
}
const lum = (r, g, b) => (.2126 * r + .7152 * g + .0722 * b) / 255;

/* Compone la etiqueta completa (360°) a partir de la foto frontal desenrollada */
export function composeLabel(front, p) {
  const fw = front.naturalWidth || front.width, fh = front.naturalHeight || front.height;
  const W = Math.round(fw * 360 / 152), H = fh;
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const x = c.getContext('2d');
  // 1) color de fondo por fila, tomado del borde izquierdo de la etiqueta real
  const s = document.createElement('canvas'); s.width = fw; s.height = fh; const sx = s.getContext('2d'); sx.drawImage(front, 0, 0);
  // color dominante (moda) por fila, sobre una franja ancha del borde izquierdo
  const x0 = Math.round(fw * .04), sw = Math.round(fw * .22);
  const strip = sx.getImageData(x0, 0, sw, fh).data;
  const rows = [];
  for (let y = 0; y < fh; y++) {
    const bins = new Map();
    for (let i = 0; i < sw; i += 2) {
      const k = (y * sw + i) * 4, r = strip[k], g = strip[k + 1], b = strip[k + 2];
      const key = (r >> 4) << 8 | (g >> 4) << 4 | (b >> 4);
      const e = bins.get(key) || [0, 0, 0, 0]; e[0] += r; e[1] += g; e[2] += b; e[3]++; bins.set(key, e);
    }
    let best = null; for (const e of bins.values()) if (!best || e[3] > best[3]) best = e;
    rows.push([best[0] / best[3], best[1] / best[3], best[2] / best[3]].map(Math.round));
  }
  // suaviza las filas para que las ilustraciones del borde no generen franjas
  const R = 28, sm = rows.map((_, y) => { let a = [0, 0, 0], n = 0; for (let k = Math.max(0, y - R); k <= Math.min(fh - 1, y + R); k++) { a[0] += rows[k][0]; a[1] += rows[k][1]; a[2] += rows[k][2]; n++; } return a.map(v => Math.round(v / n)); });
  sm.forEach(([r, g, b], y) => { x.fillStyle = `rgb(${r},${g},${b})`; x.fillRect(0, y, W, 1); });
  // 2) frente con bordes difuminados
  const f = document.createElement('canvas'); f.width = fw; f.height = fh; const fx = f.getContext('2d');
  fx.drawImage(front, 0, 0); fx.globalCompositeOperation = 'destination-in';
  const g = fx.createLinearGradient(0, 0, fw, 0); g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(.06, '#000'); g.addColorStop(.94, '#000'); g.addColorStop(1, 'rgba(0,0,0,0)');
  fx.fillStyle = g; fx.fillRect(0, 0, fw, fh);
  x.drawImage(f, (W - fw) / 2, 0);
  // 3) panel trasero (dibujado en x=0 y x=W para que cruce la costura)
  const midRow = sm[Math.round(fh * .42)], dark = lum(...midRow) < .45;
  const ink = dark ? '#F4F2EE' : '#151316', sub = dark ? 'rgba(244,242,238,.72)' : 'rgba(21,19,22,.72)';
  const pw = Math.round(W * .3), ph = Math.round(fh * .78), py = Math.round(fh * .11);
  const F = '"Bebas Neue",Impact,sans-serif', B = '"Instrument Sans Variable","Space Grotesk Variable",Arial,sans-serif';
  const draw = cx => {
    const left = cx - pw / 2;
    x.save();
    x.fillStyle = dark ? 'rgba(0,0,0,.32)' : 'rgba(255,255,255,.9)';
    x.beginPath(); x.roundRect(left, py, pw, ph, 18); x.fill();
    x.strokeStyle = ink; x.globalAlpha = .55; x.lineWidth = 2; x.stroke(); x.globalAlpha = 1;
    const pad = 34, iw = pw - pad * 2; let y = py + 62;
    x.fillStyle = ink; x.textAlign = 'left'; x.font = `46px ${F}`; x.fillText('INFORMACIÓN NUTRICIONAL', left + pad, y);
    y += 16; x.fillRect(left + pad, y, iw, 3); y += 44;
    x.font = `500 25px ${B}`;
    (p.comp || []).slice(0, 7).forEach(([n, v]) => {
      x.textAlign = 'left'; x.fillStyle = ink; wrapText(x, n, iw * .62).slice(0, 1).forEach(l => x.fillText(l, left + pad, y));
      x.textAlign = 'right'; x.fillText(v, left + pad + iw, y);
      y += 12; x.globalAlpha = .3; x.fillRect(left + pad, y, iw, 1.5); x.globalAlpha = 1; y += 34;
    });
    if (p.compNota) { x.textAlign = 'left'; x.fillStyle = sub; x.font = `400 21px ${B}`; x.fillText(p.compNota, left + pad, y); y += 46; }
    x.textAlign = 'left'; x.fillStyle = ink; x.font = `38px ${F}`; x.fillText('MODO DE USO', left + pad, y); y += 34;
    x.font = `400 22px ${B}`; x.fillStyle = sub;
    wrapText(x, p.uso || '', iw).slice(0, 3).forEach(l => { x.fillText(l, left + pad, y); y += 29; });
    // pie
    const fy = py + ph - 92;
    x.globalAlpha = .9; x.fillStyle = ink;
    let bx = left + pad; let seed = (p.slug || 'x').length * 131;
    const rnd = () => (seed = (seed * 9301 + 49297) % 233280) / 233280;
    while (bx < left + pad + 170) { const w = 2 + Math.floor(rnd() * 5); x.fillRect(bx, fy, w, 58); bx += w + 2 + Math.floor(rnd() * 4); }
    x.globalAlpha = 1; x.font = `400 18px ${B}`; x.fillStyle = sub; x.textAlign = 'left';
    ['Res. Seremi de Salud RM Nº1913140489/1', 'Natural Telchi · Freire 361, San Bernardo', 'naturaltelchi.com'].forEach((l, i) => x.fillText(l, left + pad + 196, fy + 16 + i * 22));
    x.restore();
  };
  draw(0); draw(W);
  return c;
}

/* Construye el frasco. labelCanvas: resultado de composeLabel */
let ridgeShared = null;
/* Reduce la etiqueta a un ancho máximo (memoria de video: 2338 px de ancho pesan ~11 MB por frasco) */
function fitLabel(c, maxW) {
  const w = c.width || c.naturalWidth; if (!maxW || w <= maxW) return c;
  const h = Math.round((c.height || c.naturalHeight) * maxW / w), o = document.createElement('canvas'); o.width = maxW; o.height = h;
  const x = o.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(c, 0, 0, maxW, h); return o;
}
export function buildJar(labelCanvas, opts = {}) {
  const g = new THREE.Group(), lite = !!opts.lite, M = lite ? THREE.MeshStandardMaterial : THREE.MeshPhysicalMaterial;
  labelCanvas = fitLabel(labelCanvas, opts.maxW || (lite ? 1024 : 2048));
  const body = new THREE.Mesh(new THREE.LatheGeometry(toPts(BODY), lite ? 48 : 96),
    new M(lite ? { color: opts.glass || 0x0b0706, roughness: .16, metalness: 0, envMapIntensity: .9 } : { color: opts.glass || 0x0b0706, roughness: .2, metalness: 0, clearcoat: 1, clearcoatRoughness: .05, envMapIntensity: .75 }));
  const nm = ridgeShared || (ridgeShared = ridgeNormalMap());
  const cap = new THREE.Mesh(new THREE.LatheGeometry(toPts(CAP), lite ? 64 : 160),
    new M(Object.assign({ color: 0x0c0c0d, roughness: .5, metalness: 0, normalMap: nm, normalScale: new THREE.Vector2(.9, .9), envMapIntensity: .7 }, lite ? {} : { clearcoat: .2 })));
  const tex = new THREE.CanvasTexture(labelCanvas);
  tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = lite ? 2 : 8; tex.userData.mimeType = 'image/jpeg';
  const label = new THREE.Mesh(new THREE.CylinderGeometry(LABEL.r, LABEL.r, LABEL.y1 - LABEL.y0, lite ? 64 : 160, 1, true, -Math.PI, Math.PI * 2),
    new M(Object.assign({ map: tex, roughness: .42, metalness: 0, envMapIntensity: .45 }, lite ? {} : { clearcoat: .35, clearcoatRoughness: .3 })));
  label.position.y = (LABEL.y0 + LABEL.y1) / 2;
  body.name = 'Frasco'; cap.name = 'Tapa'; label.name = 'Etiqueta';
  g.add(body, label, cap);
  g.userData = { label, labelTexture: tex, materials: [body.material, label.material, cap.material] };
  return g;
}
