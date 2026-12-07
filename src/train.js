import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { canvas, tex } from './textures.js';
import { K } from './world.js';

// Yellow BVG large-profile train (F-type look): 6 cars × 16 m.
const CAR = 15.5, PITCH = 16, CARS = 6, W = 2.65;
export const TRAIN_LEN = PITCH * CARS - 0.5;
export const TRAIN_HALF_W = W / 2;

const mats = () => ({
  yellow: new THREE.MeshStandardMaterial({ color: '#f2c200', roughness: 0.35, metalness: 0.1 }),
  glass: new THREE.MeshStandardMaterial({ color: '#15181a', roughness: 0.05, metalness: 0.6, emissive: '#ffe9b8', emissiveIntensity: 0.06 }),
  black: new THREE.MeshStandardMaterial({ color: '#141414', roughness: 0.6 }),
  under: new THREE.MeshStandardMaterial({ color: '#232323', roughness: 0.8, metalness: 0.4 }),
  roof: new THREE.MeshStandardMaterial({ color: '#8d8a80', roughness: 0.6 }),
  door: new THREE.MeshStandardMaterial({ color: '#e7b900', roughness: 0.4 }),
  head: new THREE.MeshStandardMaterial({ color: '#fff', emissive: '#fffbe8', emissiveIntensity: 6 }),
  tail: new THREE.MeshStandardMaterial({ color: '#600', emissive: '#ff1a00', emissiveIntensity: 4 }),
});

function destTex(line, dest) {
  const cv = canvas(512, 96), c = cv.getContext('2d');
  c.fillStyle = '#0b0b0b'; c.fillRect(0, 0, 512, 96);
  c.font = '700 64px Helvetica, Arial, sans-serif'; c.textBaseline = 'middle';
  c.fillStyle = '#ffffff'; c.fillText(line, 16, 50);
  c.fillText(dest, 130, 50, 370);
  return tex(cv);
}

function car(m, front, rear, dest) {
  const g = new THREE.Group();
  const add = (geo, mat, x, y, z) => { const o = new THREE.Mesh(geo, mat); o.position.set(x, y, z); o.castShadow = true; g.add(o); return o; };
  add(new RoundedBoxGeometry(W, 2.7, CAR, 3, 0.14), m.yellow, 0, 1.95, 0);
  add(new THREE.BoxGeometry(W - 0.4, 0.12, CAR - 0.4), m.roof, 0, 3.32, 0);
  add(new THREE.BoxGeometry(W + 0.02, 0.85, CAR - 1.6), m.glass, 0, 2.35, 0); // window band
  for (const z of [-CAR * 0.33, 0, CAR * 0.33]) for (const s of [-1, 1]) {
    add(new THREE.BoxGeometry(0.03, 1.95, 1.3), m.door, s * (W / 2 + 0.012), 1.65, z);
    add(new THREE.BoxGeometry(0.035, 0.8, 0.45), m.glass, s * (W / 2 + 0.014), 2.2, z - 0.32);
    add(new THREE.BoxGeometry(0.035, 0.8, 0.45), m.glass, s * (W / 2 + 0.014), 2.2, z + 0.32);
  }
  add(new THREE.BoxGeometry(W - 0.5, 0.45, CAR - 3), m.under, 0, 0.55, 0);
  for (const z of [-CAR / 2 + 2.3, CAR / 2 - 2.3]) {
    add(new THREE.BoxGeometry(2.0, 0.35, 2.4), m.under, 0, 0.45, z);
    for (const dz of [-0.9, 0.9]) for (const x of [-0.72, 0.72]) {
      const w = add(new THREE.CylinderGeometry(0.4, 0.4, 0.12, 18), m.under, x, 0.4, z + dz); w.rotation.z = Math.PI / 2;
    }
  }
  const end = (dir, isFront) => {
    const z = dir * (CAR / 2 + 0.01);
    add(new THREE.BoxGeometry(W - 0.3, 1.1, 0.03), m.black, 0, 2.35, z);
    add(new THREE.BoxGeometry(1.6, 0.9, 0.04), m.glass, 0, 2.38, z + dir * 0.005);
    const ds = add(new THREE.PlaneGeometry(1.2, 0.22), new THREE.MeshBasicMaterial({ map: destTex(...dest) }), 0, 3.05, z + dir * 0.03);
    if (dir < 0) ds.rotation.y = Math.PI;
    for (const x of [-0.85, 0.85]) {
      const l = add(new THREE.CircleGeometry(0.09, 16), isFront ? m.head : m.tail, x, 1.05, z + dir * 0.03);
      if (dir < 0) l.rotation.y = Math.PI;
    }
  };
  if (front) end(1, true);
  if (rear) end(-1, false);
  return g;
}

export class Train {
  constructor(scene, side, dest) {
    this.side = side; // -1 = Gleis 1 (left, runs +z), +1 = Gleis 2 (right, runs -z)
    this.dir = side < 0 ? 1 : -1;
    this.group = new THREE.Group();
    const m = mats();
    for (let i = 0; i < CARS; i++) {
      const c = car(m, i === 0, i === CARS - 1, dest);
      c.position.z = -CAR / 2 - i * PITCH;
      this.group.add(c);
    }
    this.light = new THREE.SpotLight('#fff6dd', 400, 140, 0.35, 0.5, 1.6);
    this.light.position.set(0, 1.1, 0.2); this.light.target.position.set(0, 0.5, 30);
    this.group.add(this.light, this.light.target);
    this.group.position.x = side * K.TRACK_X;
    if (this.dir < 0) this.group.rotation.y = Math.PI;
    scene.add(this.group);
    this.reset(25 + Math.random() * 10 + (side > 0 ? 28 : 0));
  }
  reset(wait) {
    this.state = 'away'; this.wait = wait; this.v = 0; this.front = -K.TUNNEL_HALF - 200; this.emergency = false; this.warned = false;
    this.group.visible = false;
  }
  get rear() { return this.front - TRAIN_LEN; }
  // Seconds until the front reaches station coordinate s (rough, for the lookout).
  eta(s) {
    if (this.state === 'away') return this.wait + (s - (-K.TUNNEL_HALF - 160)) / 14;
    if (this.front >= s) return 0;
    return (s - this.front) / Math.max(this.v, 3);
  }
  // obstacle: station coordinate of a worker on this track ahead of the train (or null)
  update(dt, obstacle) {
    const STOP = TRAIN_LEN / 2, CRUISE = 14;
    if (this.state === 'away') {
      this.wait -= dt;
      if (this.wait <= 0) { this.state = 'arriving'; this.front = -K.TUNNEL_HALF - 160; this.v = CRUISE; this.group.visible = true; }
    } else if (this.state === 'arriving') {
      const gap = obstacle == null ? Infinity : obstacle - this.front;
      // driver: ~60 m sight in the dark tunnel, 1 s reaction, emergency brake at 2 m/s²
      this.horn = gap > 0 && gap < 90;
      this.react = gap > 0 && gap < 60 ? (this.react || 0) + dt : 0;
      if (this.react > 1.0) this.emergency = true;
      if (this.emergency) {
        this.v = Math.max(0, this.v - 2.0 * dt);
        if (this.v === 0 && !(gap > 0 && gap < 25)) this.emergency = false;
      } else {
        const vMax = Math.min(CRUISE, Math.sqrt(2 * 1.0 * Math.max(0, STOP - this.front)) + 0.3);
        this.v = Math.min(this.v + 0.8 * dt, vMax);
      }
      if (this.front >= STOP - 0.05 && !this.emergency) { this.front = STOP; this.v = 0; this.state = 'dwell'; this.wait = 15; }
    } else if (this.state === 'dwell') {
      this.horn = false;
      this.wait -= dt;
      if (this.wait <= 0) this.state = 'departing';
    } else if (this.state === 'departing') {
      this.v = Math.min(this.v + 1.0 * dt, CRUISE);
      if (this.rear > K.TUNNEL_HALF + 20) this.reset(35 + Math.random() * 35);
    }
    this.front += this.v * dt;
    this.group.position.z = this.dir * this.front;
  }
}
