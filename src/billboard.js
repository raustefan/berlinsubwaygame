import * as THREE from 'three';
import { ADS, drawAd, backing, canvas, tex } from './textures.js';
import { K } from './world.js';

const PPM = 256;
const rnd = (a, b) => a + Math.random() * (b - a);
const bubbleGeo = new THREE.SphereGeometry(1, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2).rotateX(Math.PI / 2);

// One advertising board on the track wall: scrape → paste → hang sheets → smooth bubbles.
export class Billboard {
  constructor(parent, spec, newAd, oldAd) {
    Object.assign(this, spec);
    this.ad = newAd;
    this.W = Math.round(this.w * PPM); this.H = Math.round(this.h * PPM);
    this.back = backing(this.W, this.H);
    this.old = drawAd(oldAd, this.W, this.H, { old: true });
    this.poster = drawAd(newAd, this.W, this.H);
    this.paste = canvas(this.W, this.H);
    this.rough = canvas(this.W, this.H);
    const rc = this.rough.getContext('2d'); rc.fillStyle = 'rgb(215,215,215)'; rc.fillRect(0, 0, this.W, this.H);
    this.comp = canvas(this.W, this.H);
    this.map = tex(this.comp); this.map.wrapS = this.map.wrapT = THREE.ClampToEdgeWrapping;
    this.roughMap = tex(this.rough, { srgb: false });
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(this.w, this.h),
      new THREE.MeshStandardMaterial({ map: this.map, roughnessMap: this.roughMap, roughness: 1, envMapIntensity: 1.2 }));
    this.mesh.position.set(this.side * (K.WALL_X - 0.02), this.y, this.z);
    this.mesh.rotation.y = -this.side * Math.PI / 2;
    this.mesh.receiveShadow = true;
    this.mesh.userData.board = this;
    parent.add(this.mesh);

    this.gx = Math.ceil(this.w / 0.1); this.gy = Math.ceil(this.h / 0.1);
    this.scraped = new Uint8Array(this.gx * this.gy);
    this.pasted = new Uint8Array(this.gx * this.gy);
    this.n = this.cols * this.rows;
    this.placed = new Array(this.n).fill(null); // cell → { sheet, dx, dy }
    this.queue = [...Array(this.n).keys()].sort(() => Math.random() - 0.5);
    this.bubbles = [];
    this.phase = 'scrape';
    this.wrong = 0;
    this.dirty = true;

    // outline that highlights the cell you are aiming at while hanging
    const cw = this.w / this.cols, ch = this.h / this.rows;
    this.cellHi = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.PlaneGeometry(cw, ch)), new THREE.LineBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.8 }));
    this.cellHi.visible = false; this.cellHi.position.z = 0.01; this.mesh.add(this.cellHi);
  }

  sheetCanvas(i, size = 160) {
    const sc = i % this.cols, sr = Math.floor(i / this.cols), cw = this.W / this.cols, ch = this.H / this.rows;
    const cv = canvas(size, Math.round(size * ch / cw)), c = cv.getContext('2d');
    c.drawImage(this.poster, sc * cw, sr * ch, cw, ch, 0, 0, cv.width, cv.height);
    return cv;
  }

  mark(grid, u, v, r) {
    let changed = 0;
    for (let y = 0; y < this.gy; y++) for (let x = 0; x < this.gx; x++) {
      const cx = (x + 0.5) / this.gx * this.w, cy = (y + 0.5) / this.gy * this.h;
      if (Math.hypot(cx - u * this.w, cy - (1 - v) * this.h) < r && !grid[y * this.gx + x]) { grid[y * this.gx + x] = 1; changed++; }
    }
    return changed;
  }
  coverage(grid, x0 = 0, y0 = 0, x1 = this.gx, y1 = this.gy) {
    let s = 0, n = 0;
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) { s += grid[y * this.gx + x]; n++; }
    return s / n;
  }

  scrape(uv) {
    const c = this.old.getContext('2d'), px = uv.x * this.W, py = (1 - uv.y) * this.H, r = 0.14 * PPM;
    c.globalCompositeOperation = 'destination-out';
    for (let i = 0; i < 6; i++) {
      c.beginPath(); const x = px + rnd(-r, r) * 0.6, y = py + rnd(-r, r) * 0.6; c.moveTo(x, y);
      for (let k = 0; k < 6; k++) c.lineTo(x + rnd(-r, r), y + rnd(-r, r));
      c.fill();
    }
    c.globalCompositeOperation = 'source-over';
    this.mark(this.scraped, uv.x, uv.y, 0.12);
    this.dirty = true;
    if (this.coverage(this.scraped) > 0.93) {
      c.clearRect(0, 0, this.W, this.H); this.phase = 'work'; return 'done';
    }
  }

  brushPaste(uv) {
    const px = uv.x * this.W, py = (1 - uv.y) * this.H, r = 0.24 * PPM;
    const c = this.paste.getContext('2d');
    const g = c.createRadialGradient(px, py, 0, px, py, r);
    g.addColorStop(0, 'rgba(70,62,45,0.25)'); g.addColorStop(1, 'rgba(70,62,45,0)');
    c.fillStyle = g; c.fillRect(px - r, py - r, 2 * r, 2 * r);
    const rc = this.rough.getContext('2d');
    const g2 = rc.createRadialGradient(px, py, 0, px, py, r);
    g2.addColorStop(0, 'rgba(40,40,40,0.35)'); g2.addColorStop(1, 'rgba(40,40,40,0)');
    rc.fillStyle = g2; rc.fillRect(px - r, py - r, 2 * r, 2 * r);
    this.mark(this.pasted, uv.x, uv.y, 0.2);
    this.dirty = this.roughDirty = true;
  }

  cellAt(uv) {
    const col = Math.min(this.cols - 1, Math.floor(uv.x * this.cols)), row = Math.min(this.rows - 1, Math.floor((1 - uv.y) * this.rows));
    return row * this.cols + col;
  }
  highlight(uv) {
    if (!uv) { this.cellHi.visible = false; return; }
    const cell = this.cellAt(uv), col = cell % this.cols, row = Math.floor(cell / this.cols);
    this.cellHi.visible = true;
    this.cellHi.position.set((col + 0.5) / this.cols * this.w - this.w / 2, this.h / 2 - (row + 0.5) / this.rows * this.h, 0.01);
    this.cellHi.material.color.set(this.placed[cell] ? '#ff4040' : this.cellPaste(cell) > 0.75 ? '#7dff7d' : '#ffd040');
  }
  cellPaste(cell) {
    const col = cell % this.cols, row = Math.floor(cell / this.cols);
    const x0 = Math.floor(col / this.cols * this.gx), x1 = Math.ceil((col + 1) / this.cols * this.gx);
    const y0 = Math.floor(row / this.rows * this.gy), y1 = Math.ceil((row + 1) / this.rows * this.gy);
    return this.coverage(this.pasted, x0, y0, x1, y1);
  }

  hang(uv) {
    const cell = this.cellAt(uv);
    if (this.placed[cell]) return { msg: 'A sheet is already stuck there.' };
    if (this.cellPaste(cell) < 0.75) return { msg: 'Paste first! Nothing sticks without paste.' };
    const sheet = this.queue.shift();
    this.placed[cell] = { sheet, dx: rnd(-0.012, 0.012) * PPM, dy: rnd(-0.012, 0.012) * PPM };
    const correct = sheet === cell;
    if (!correct) this.wrong++;
    // wet paper is a bit glossy
    const col = cell % this.cols, row = Math.floor(cell / this.cols), cw = this.W / this.cols, ch = this.H / this.rows;
    const rc = this.rough.getContext('2d'); rc.fillStyle = 'rgba(130,130,130,0.8)'; rc.fillRect(col * cw, row * ch, cw, ch);
    // air bubbles
    const pc = this.poster.getContext('2d');
    for (let i = 0, n = Math.floor(rnd(2, 5)); i < n; i++) {
      const u = (col + rnd(0.15, 0.85)) / this.cols, v = 1 - (row + rnd(0.15, 0.85)) / this.rows;
      const sc = sheet % this.cols, sr = Math.floor(sheet / this.cols);
      const p = pc.getImageData(Math.floor((sc + (u * this.cols - col)) * cw), Math.floor((sr + ((1 - v) * this.rows - row)) * ch), 1, 1).data;
      const b = new THREE.Mesh(bubbleGeo, new THREE.MeshStandardMaterial({ color: new THREE.Color(`rgb(${p[0]},${p[1]},${p[2]})`).convertSRGBToLinear().multiplyScalar(1.15), roughness: 0.45 }));
      b.userData.r = rnd(0.04, 0.09);
      b.position.set((u - 0.5) * this.w, (v - 0.5) * this.h, 0);
      b.castShadow = true;
      this.mesh.add(b); this.bubbles.push(b);
    }
    this.dirty = this.roughDirty = true;
    return { ok: true, correct, sheet, cell };
  }

  smooth(local, dt) {
    let hit = false;
    for (const b of [...this.bubbles]) {
      const d = Math.hypot(b.position.x - local.x, b.position.y - local.y);
      if (d < b.userData.r + 0.18) {
        hit = true;
        b.userData.r -= 0.12 * dt;
        const a = Math.atan2(b.position.y - local.y, b.position.x - local.x);
        b.position.x += Math.cos(a) * 0.15 * dt; b.position.y += Math.sin(a) * 0.15 * dt;
        if (b.userData.r < 0.015) { this.mesh.remove(b); this.bubbles.splice(this.bubbles.indexOf(b), 1); }
      }
    }
    return hit;
  }

  update() {
    for (const b of this.bubbles) b.scale.set(b.userData.r, b.userData.r, b.userData.r * 0.22);
    if (this.phase === 'work' && this.placed.every(Boolean) && !this.bubbles.length) this.phase = 'done';
    if (!this.dirty) return;
    const c = this.comp.getContext('2d'), cw = this.W / this.cols, ch = this.H / this.rows, ov = 0.01 * PPM;
    c.drawImage(this.back, 0, 0);
    c.globalAlpha = 0.4; c.drawImage(this.paste, 0, 0); c.globalAlpha = 1;
    this.placed.forEach((p, cell) => {
      if (!p) return;
      const col = cell % this.cols, row = Math.floor(cell / this.cols), sc = p.sheet % this.cols, sr = Math.floor(p.sheet / this.cols);
      c.drawImage(this.poster, sc * cw, sr * ch, cw, ch, col * cw + p.dx - ov, row * ch + p.dy - ov, cw + 2 * ov, ch + 2 * ov);
      c.strokeStyle = 'rgba(0,0,0,0.12)'; c.lineWidth = 1.5; c.strokeRect(col * cw + p.dx - ov, row * ch + p.dy - ov, cw + 2 * ov, ch + 2 * ov);
    });
    c.drawImage(this.old, 0, 0);
    this.map.needsUpdate = true;
    if (this.roughDirty) this.roughMap.needsUpdate = true;
    this.dirty = this.roughDirty = false;
  }

  status() {
    if (this.phase === 'scrape') return `Scrape off the old poster: ${Math.round(this.coverage(this.scraped) * 100)}%`;
    if (this.phase === 'done') return 'Done. Clean job.';
    const placed = this.placed.filter(Boolean).length;
    return `Paste ${Math.round(this.coverage(this.pasted) * 100)}% · Sheets ${placed}/${this.n} · Bubbles ${this.bubbles.length}`;
  }
}

export const pickAds = () => {
  const order = [...ADS.keys()].sort(() => Math.random() - 0.5);
  return i => ADS[order[i % order.length]];
};
