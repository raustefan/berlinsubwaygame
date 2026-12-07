import * as THREE from 'three';

const rnd = (a, b) => a + Math.random() * (b - a);
export const canvas = (w, h) => Object.assign(document.createElement('canvas'), { width: w, height: h });

function jitter(hex, amt) {
  const c = new THREE.Color(hex);
  const hsl = {}; c.getHSL(hsl);
  c.setHSL(hsl.h + rnd(-0.006, 0.006), hsl.s * rnd(0.92, 1.04), THREE.MathUtils.clamp(hsl.l + rnd(-amt, amt), 0, 1));
  return '#' + c.getHexString();
}

export function tex(cv, { srgb = true, rx = 1, ry = 1 } = {}) {
  const t = new THREE.CanvasTexture(cv);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(rx, ry);
  t.anisotropy = 8;
  return t;
}

// Height canvas → tangent-space normal map (OpenGL convention).
function normalFromHeight(hc, strength) {
  const { width: w, height: h } = hc;
  const src = hc.getContext('2d').getImageData(0, 0, w, h).data;
  const out = canvas(w, h), octx = out.getContext('2d');
  const img = octx.createImageData(w, h), d = img.data;
  const H = (x, y) => src[(((y + h) % h) * w + ((x + w) % w)) * 4] / 255;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const dx = (H(x + 1, y) - H(x - 1, y)) * strength;
    const dy = (H(x, y - 1) - H(x, y + 1)) * strength;
    const l = Math.hypot(dx, dy, 1), i = (y * w + x) * 4;
    d[i] = (-dx / l * 0.5 + 0.5) * 255; d[i + 1] = (-dy / l * 0.5 + 0.5) * 255; d[i + 2] = (1 / l * 0.5 + 0.5) * 255; d[i + 3] = 255;
  }
  octx.putImageData(img, 0, 0);
  return out;
}

// Glazed tile wall: colour, normal and roughness maps for a wallW × wallH patch.
export function tileWall({ wallW, wallH, bands, tile, ppm = 200, grime = 1 }) {
  const W = Math.round(wallW * ppm), Hh = Math.round(wallH * ppm);
  const col = canvas(W, Hh), hgt = canvas(W, Hh), rough = canvas(W, Hh);
  const c = col.getContext('2d'), hc = hgt.getContext('2d'), rc = rough.getContext('2d');
  hc.fillStyle = '#000'; hc.fillRect(0, 0, W, Hh);
  rc.fillStyle = 'rgb(235,235,235)'; rc.fillRect(0, 0, W, Hh);
  let from = 0;
  for (const b of bands) {
    const t = b.tile || tile, tw = t.w * ppm, th = t.h * ppm;
    const y0 = Hh - b.to * ppm, y1 = Hh - from * ppm; // canvas y is flipped
    const light = new THREE.Color(b.color).getHSL({}).l;
    c.fillStyle = light > 0.45 ? '#b4b0a6' : '#2a2a2a'; // grout
    c.fillRect(0, y0, W, y1 - y0);
    const g = Math.max(1.5, ppm * 0.006);
    let row = 0;
    for (let y = y1; y > y0 + 0.5; y -= th, row++) {
      const top = Math.max(y0, y - th);
      const off = b.tile && t.h < 0.2 && row % 2 ? tw / 2 : 0; // brick bond for small plinth tiles
      for (let x = -off; x < W; x += tw) {
        c.fillStyle = jitter(b.color, 0.035);
        c.fillRect(x + g, top + g, tw - 2 * g, y - top - 2 * g);
        // glaze sheen gradient
        const gr = c.createLinearGradient(0, top, 0, y);
        gr.addColorStop(0, 'rgba(255,255,255,0.07)'); gr.addColorStop(1, 'rgba(0,0,0,0.06)');
        c.fillStyle = gr; c.fillRect(x + g, top + g, tw - 2 * g, y - top - 2 * g);
        hc.fillStyle = '#fff'; hc.fillRect(x + g, top + g, tw - 2 * g, y - top - 2 * g);
        const gl = Math.round((t.gloss ?? tile.gloss ?? 0.2) * 255 * rnd(0.8, 1.3));
        rc.fillStyle = `rgb(${gl},${gl},${gl})`; rc.fillRect(x + g, top + g, tw - 2 * g, y - top - 2 * g);
      }
    }
    from = b.to;
  }
  // grime: brake dust near the track bed + random stains
  if (grime) {
    const gr = c.createLinearGradient(0, Hh, 0, Hh - 1.6 * ppm);
    gr.addColorStop(0, 'rgba(40,28,18,0.55)'); gr.addColorStop(1, 'rgba(40,28,18,0)');
    c.fillStyle = gr; c.fillRect(0, 0, W, Hh);
    rc.fillStyle = 'rgba(200,200,200,0.35)'; rc.fillRect(0, Hh - 0.8 * ppm, W, 0.8 * ppm);
    for (let i = 0; i < 40 * grime; i++) {
      const x = rnd(0, W), y = rnd(0, Hh), r = rnd(10, 90);
      const rg = c.createRadialGradient(x, y, 0, x, y, r);
      rg.addColorStop(0, `rgba(50,40,30,${rnd(0.03, 0.12)})`); rg.addColorStop(1, 'rgba(50,40,30,0)');
      c.fillStyle = rg; c.fillRect(x - r, y - r, 2 * r, 2 * r);
    }
    // drip streaks
    for (let i = 0; i < 25 * grime; i++) {
      const x = rnd(0, W), y = rnd(0, Hh * 0.5), l = rnd(40, 300);
      c.fillStyle = `rgba(60,45,30,${rnd(0.03, 0.08)})`; c.fillRect(x, y, rnd(1, 3), l);
    }
  }
  hc.filter = 'blur(1.2px)'; hc.drawImage(hgt, 0, 0); hc.filter = 'none';
  return {
    map: tex(col, { rx: 1 }),
    normalMap: tex(normalFromHeight(hgt, 1.0), { srgb: false }),
    roughnessMap: tex(rough, { srgb: false }),
  };
}

// ---------- station name signs ----------
export function stationSign(station, w, h) {
  const W = 1024, H = Math.round(W * h / w), cv = canvas(W, H), c = cv.getContext('2d');
  const s = station.sign, name = station.name;
  const font = (px, wgt = 700) => `${wgt} ${px}px "Helvetica Neue", Helvetica, Arial, sans-serif`;
  if (s.style === 'plate') {
    c.fillStyle = '#111'; c.fillRect(0, 0, W, H);
    c.strokeStyle = '#ddd'; c.lineWidth = H * 0.04; c.strokeRect(H * 0.08, H * 0.08, W - H * 0.16, H - H * 0.16);
    c.fillStyle = '#f2f2f2'; c.font = font(H * 0.5, 500); c.textAlign = 'center'; c.textBaseline = 'middle';
    c.fillText(name, W / 2, H * 0.54, W * 0.9);
  } else if (s.style === 'framed') {
    c.fillStyle = s.frame; c.fillRect(0, 0, W, H);
    c.fillStyle = '#f4f2ea'; c.fillRect(H * 0.14, H * 0.14, W - H * 0.28, H - H * 0.28);
    c.strokeStyle = '#222'; c.lineWidth = H * 0.025; c.strokeRect(H * 0.2, H * 0.2, W - H * 0.4, H - H * 0.4);
    c.fillStyle = '#151515'; c.font = font(H * 0.4, 600); c.textAlign = 'center'; c.textBaseline = 'middle';
    c.fillText(name, W / 2, H * 0.53, W * 0.8);
  } else {
    const r = H * 0.22;
    c.fillStyle = '#00000000'; c.clearRect(0, 0, W, H);
    rr(c, 0, 0, W, H, r); c.fillStyle = s.frame; c.fill();
    rr(c, H * 0.1, H * 0.1, W - H * 0.2, H - H * 0.2, r * 0.6); c.fillStyle = '#f5f1e6'; c.fill();
    c.fillStyle = '#1a1a1a'; c.font = font(H * 0.27, 600); c.textAlign = 'center'; c.textBaseline = 'middle';
    const [a, b = ''] = name.split(' ');
    c.fillText(a, W / 2, H * 0.36, W * 0.8);
    c.fillText(b + '  ●● ', W / 2 + H * 0.12, H * 0.68, W * 0.8);
  }
  return tex(cv);
}

export function rr(c, x, y, w, h, r) {
  c.beginPath(); c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r);
  c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath();
}

export function edgeStones() {
  const cv = canvas(256, 64), c = cv.getContext('2d');
  c.fillStyle = '#e8e6df'; c.fillRect(0, 0, 128, 64); c.fillStyle = '#2d2d2d'; c.fillRect(128, 0, 128, 64);
  c.fillStyle = 'rgba(0,0,0,0.25)'; c.fillRect(0, 0, 256, 3); c.fillRect(126, 0, 4, 64);
  return tex(cv);
}

// ---------- fictional 1990s ads ----------
const F = (px, w = 900, fam = 'Impact, "Arial Black", sans-serif') => `${w} ${px}px ${fam}`;
function txt(c, s, x, y, px, color, { font, align = 'center', stroke, maxW, rot = 0 } = {}) {
  c.save(); c.translate(x, y); c.rotate(rot);
  c.font = font || F(px); c.textAlign = align; c.textBaseline = 'middle';
  if (stroke) { c.lineWidth = px * 0.12; c.strokeStyle = stroke; c.lineJoin = 'round'; c.strokeText(s, 0, 0, maxW); }
  c.fillStyle = color; c.fillText(s, 0, 0, maxW); c.restore();
}
function squiggles(c, W, H, colors, n = 14) {
  c.lineWidth = Math.min(W, H) * 0.012; c.lineCap = 'round';
  for (let i = 0; i < n; i++) {
    c.strokeStyle = colors[i % colors.length]; c.beginPath();
    let x = rnd(0, W), y = rnd(0, H); c.moveTo(x, y);
    for (let k = 0; k < 4; k++) { x += rnd(-60, 60) * W / 800; y += rnd(-40, 40) * W / 800; c.quadraticCurveTo(x + rnd(-30, 30), y - 30, x, y); }
    c.stroke();
  }
}

export const ADS = [
  { name: 'MOLLE Pils', draw(c, W, H) {
    const g = c.createLinearGradient(0, 0, 0, H); g.addColorStop(0, '#0f4d2c'); g.addColorStop(1, '#04190e');
    c.fillStyle = g; c.fillRect(0, 0, W, H);
    const m = Math.min(W, H);
    c.fillStyle = '#d9a520'; c.beginPath(); c.arc(W * 0.3, H * 0.45, m * 0.3, 0, 7); c.fill();
    c.fillStyle = '#f6e7b4'; c.beginPath(); c.arc(W * 0.3, H * 0.45, m * 0.25, 0, 7); c.fill();
    txt(c, 'MOLLE', W * 0.3, H * 0.45, m * 0.13, '#0f4d2c');
    // glass
    const gx = W * 0.68, gw = W * 0.14, gy = H * 0.2, gh = H * 0.55;
    const bg = c.createLinearGradient(gx, 0, gx + gw, 0); bg.addColorStop(0, '#c97a0a'); bg.addColorStop(0.5, '#f7b733'); bg.addColorStop(1, '#b56a05');
    c.fillStyle = bg; c.fillRect(gx, gy, gw, gh);
    c.fillStyle = '#fffbe9'; c.beginPath(); c.ellipse(gx + gw / 2, gy, gw * 0.62, gh * 0.1, 0, 0, 7); c.fill();
    txt(c, 'Berlin trinkt Molle.', W / 2, H * 0.88, m * 0.08, '#f6e7b4', { font: F(m * 0.08, 700, 'Georgia, serif'), maxW: W * 0.9 });
  } },
  { name: 'TRAFO Techno', draw(c, W, H) {
    c.fillStyle = '#07070c'; c.fillRect(0, 0, W, H);
    const m = Math.min(W, H);
    for (let i = 0; i < 9; i++) {
      c.strokeStyle = i % 2 ? '#ff2bd6' : '#21f6ff'; c.lineWidth = m * 0.018;
      c.strokeRect(W * 0.04 * i + W * 0.05, H * 0.04 * i + H * 0.05, W - W * 0.08 * i - W * 0.1, H - H * 0.08 * i - H * 0.1);
    }
    txt(c, 'TRAFO', W / 2, H * 0.44, m * 0.3, '#fff', { stroke: '#ff2bd6', maxW: W * 0.8 });
    txt(c, 'TECHNO BIS ZUM MORGEN', W / 2, H * 0.66, m * 0.07, '#21f6ff', { maxW: W * 0.8 });
    txt(c, 'SAMSTAG · 23 UHR · EINTRITT 15 DM', W / 2, H * 0.78, m * 0.05, '#fff', { font: F(m * 0.05, 700, 'Arial, sans-serif'), maxW: W * 0.8 });
  } },
  { name: 'Kaufhaus Berolina', draw(c, W, H) {
    c.fillStyle = '#d0141e'; c.fillRect(0, 0, W, H);
    const m = Math.min(W, H), cx = W * 0.7, cy = H * 0.42, R = m * 0.36;
    c.fillStyle = '#ffe600'; c.beginPath();
    for (let i = 0; i < 32; i++) { const a = i / 32 * Math.PI * 2, r = i % 2 ? R : R * 0.75; c.lineTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r); }
    c.fill();
    txt(c, '-50%', cx, cy, m * 0.18, '#d0141e', { rot: -0.2 });
    txt(c, 'SSV', W * 0.27, H * 0.33, m * 0.25, '#fff');
    txt(c, 'Sommer-Schluss-Verkauf', W * 0.27, H * 0.55, m * 0.06, '#fff', { font: F(m * 0.06, 700, 'Arial, sans-serif'), maxW: W * 0.45 });
    c.fillStyle = '#fff'; c.fillRect(0, H * 0.78, W, H * 0.22);
    txt(c, 'KAUFHAUS BEROLINA', W / 2, H * 0.89, m * 0.1, '#d0141e', { maxW: W * 0.9 });
  } },
  { name: 'Tele-Spree', draw(c, W, H) {
    const g = c.createLinearGradient(0, 0, W, H); g.addColorStop(0, '#1b2f8f'); g.addColorStop(1, '#5b1a8c');
    c.fillStyle = g; c.fillRect(0, 0, W, H);
    const m = Math.min(W, H), tx = W * 0.08, ty = H * 0.15, tw = W * 0.42, th = H * 0.5;
    rr(c, tx, ty, tw, th, m * 0.05); c.fillStyle = '#2a2a2a'; c.fill();
    const bars = ['#fff', '#ff0', '#0ff', '#0f0', '#f0f', '#f00', '#00f'];
    bars.forEach((b, i) => { c.fillStyle = b; c.fillRect(tx + tw * 0.08 + i * tw * 0.84 / 7, ty + th * 0.1, tw * 0.84 / 7 + 1, th * 0.75); });
    txt(c, '32', W * 0.75, H * 0.32, m * 0.3, '#ffe600', { stroke: '#000' });
    txt(c, 'PROGRAMME!', W * 0.75, H * 0.55, m * 0.08, '#fff', { maxW: W * 0.4 });
    txt(c, 'TELE-SPREE Kabelfernsehen · Jetzt anschließen', W / 2, H * 0.86, m * 0.055, '#fff', { font: F(m * 0.055, 700, 'Arial, sans-serif'), maxW: W * 0.9 });
  } },
  { name: 'Funkfon D9', draw(c, W, H) {
    c.fillStyle = '#f2ede0'; c.fillRect(0, 0, W, H);
    squiggles(c, W, H, ['#00a19a', '#ff5f7e', '#3c2fd1', '#ffbf00'], 20);
    const m = Math.min(W, H);
    c.fillStyle = '#1d1d1d'; rr(c, W * 0.12, H * 0.12, W * 0.16, H * 0.7, m * 0.03); c.fill();
    c.fillRect(W * 0.24, H * 0.03, W * 0.02, H * 0.12);
    c.fillStyle = '#7fd36b'; c.fillRect(W * 0.14, H * 0.2, W * 0.12, H * 0.12);
    for (let i = 0; i < 12; i++) { c.fillStyle = '#888'; c.fillRect(W * 0.145 + (i % 3) * W * 0.04, H * 0.42 + Math.floor(i / 3) * H * 0.08, W * 0.03, H * 0.05); }
    txt(c, 'FUNKFON D9', W * 0.64, H * 0.36, m * 0.17, '#3c2fd1', { maxW: W * 0.6 });
    txt(c, 'Telefonieren ohne Kabel.', W * 0.64, H * 0.6, m * 0.07, '#1d1d1d', { font: F(m * 0.07, 700, 'Arial, sans-serif'), maxW: W * 0.6 });
    txt(c, 'Jetzt ab 1.499 DM', W * 0.64, H * 0.78, m * 0.07, '#ff5f7e', { maxW: W * 0.6, rot: -0.05 });
  } },
  { name: 'Zirkus Baldoni', draw(c, W, H) {
    for (let i = 0; i < 16; i++) { c.fillStyle = i % 2 ? '#ffd21f' : '#c8102e'; c.fillRect(i * W / 16, 0, W / 16 + 1, H); }
    const m = Math.min(W, H);
    c.fillStyle = 'rgba(10,10,40,0.85)'; c.fillRect(0, H * 0.25, W, H * 0.5);
    txt(c, 'ZIRKUS BALDONI', W / 2, H * 0.42, m * 0.16, '#ffd21f', { maxW: W * 0.9, font: F(m * 0.16, 700, 'Georgia, serif') });
    txt(c, 'Premiere am Ostbahnhof · Elefanten · Clowns · Trapez', W / 2, H * 0.62, m * 0.05, '#fff', { font: F(m * 0.05, 700, 'Arial, sans-serif'), maxW: W * 0.9 });
  } },
  { name: 'Spree Cola', draw(c, W, H) {
    c.fillStyle = '#b3001b'; c.fillRect(0, 0, W, H);
    const m = Math.min(W, H);
    c.strokeStyle = '#fff'; c.lineWidth = m * 0.06; c.beginPath(); c.moveTo(0, H * 0.7);
    c.bezierCurveTo(W * 0.3, H * 0.4, W * 0.6, H * 0.95, W, H * 0.6); c.stroke();
    txt(c, 'Spree Cola', W / 2, H * 0.35, m * 0.2, '#fff', { font: F(m * 0.2, 700, 'Georgia, serif'), rot: -0.06, maxW: W * 0.85 });
    txt(c, 'Der Geschmack der Neunziger.', W / 2, H * 0.88, m * 0.06, '#fff', { font: F(m * 0.06, 700, 'Arial, sans-serif'), maxW: W * 0.9 });
  } },
  { name: 'Berliner Abendblatt', draw(c, W, H) {
    c.fillStyle = '#f4f0e6'; c.fillRect(0, 0, W, H);
    const m = Math.min(W, H);
    c.fillStyle = '#111'; c.fillRect(0, 0, W, H * 0.25);
    txt(c, 'BERLINER ABENDBLATT', W / 2, H * 0.125, m * 0.1, '#f4f0e6', { font: F(m * 0.1, 700, 'Georgia, serif'), maxW: W * 0.9 });
    txt(c, 'Die Stadt wächst zusammen.', W / 2, H * 0.48, m * 0.12, '#111', { maxW: W * 0.9 });
    txt(c, 'Jeden Tag. Für 80 Pfennig.', W / 2, H * 0.7, m * 0.07, '#c00', { font: F(m * 0.07, 700, 'Arial, sans-serif'), maxW: W * 0.9 });
  } },
];

export function drawAd(ad, W, H, { old = false } = {}) {
  const cv = canvas(W, H), c = cv.getContext('2d');
  ad.draw(c, W, H);
  if (old) {
    c.fillStyle = 'rgba(230,220,190,0.28)'; c.fillRect(0, 0, W, H); // sun- and dust-faded
    // tag
    c.strokeStyle = ['#111', '#2a3fbf', '#c01'][Math.floor(rnd(0, 3))]; c.lineWidth = Math.min(W, H) * 0.025; c.lineCap = 'round';
    c.beginPath(); let x = rnd(W * 0.1, W * 0.5), y = rnd(H * 0.3, H * 0.7); c.moveTo(x, y);
    for (let i = 0; i < 7; i++) { x += rnd(10, 60) * W / 600; c.bezierCurveTo(x, y - rnd(40, 90) * H / 400, x + 30, y + rnd(20, 80) * H / 400, x + 20, y); }
    c.stroke();
    // tears
    for (let i = 0; i < 6; i++) {
      c.fillStyle = '#cfc6b1'; c.beginPath(); const tx = rnd(0, W), ty = rnd(0, H);
      c.moveTo(tx, ty); for (let k = 0; k < 6; k++) c.lineTo(tx + rnd(-50, 50) * W / 800, ty + rnd(-50, 50) * H / 600); c.fill();
    }
  }
  return cv;
}

// Layers of old paper under the poster.
export function backing(W, H) {
  const cv = canvas(W, H), c = cv.getContext('2d');
  c.fillStyle = '#b9b29f'; c.fillRect(0, 0, W, H);
  const cols = ['#d9d2bd', '#a59c86', '#cbbfa2', '#8f8a7c', '#e0d8c4', '#7d6e5a'];
  for (let i = 0; i < 70; i++) {
    c.fillStyle = cols[i % cols.length]; c.globalAlpha = rnd(0.3, 0.8); c.beginPath();
    const x = rnd(0, W), y = rnd(0, H); c.moveTo(x, y);
    for (let k = 0; k < 7; k++) c.lineTo(x + rnd(-1, 1) * W * 0.15, y + rnd(-1, 1) * H * 0.15);
    c.fill();
  }
  c.globalAlpha = 1;
  return cv;
}
