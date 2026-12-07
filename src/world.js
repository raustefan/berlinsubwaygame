import * as THREE from 'three';
import { tileWall, stationSign, edgeStones, ADS, drawAd, tex, canvas, rr } from './textures.js';

// Cross-section (metres). Island platform in the middle, a track on each side.
export const K = {
  PLAT_HALF: 4.5, PLAT_Y: 1.0, TRACK_X: 6.0, WALL_X: 8.4, THIRD_X: 7.65,
  WALL_TOP: 3.95, COVE_R: 0.9, STATION_HALF: 55, TUNNEL_HALF: 260, TUNNEL_CEIL: 4.3,
};
K.CEIL_Y = K.WALL_TOP + K.COVE_R;

const loader = new THREE.TextureLoader();
function pbr(name, rx, ry, opts = {}) {
  const load = (k, srgb) => {
    const t = loader.load(`/tex/${name}_${k}.jpg`);
    t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rx, ry); t.anisotropy = 8;
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    return t;
  };
  return new THREE.MeshStandardMaterial({ map: load('diff', true), normalMap: load('nor_gl'), roughnessMap: load('rough'), ...opts });
}

function plane(w, h, mat, pos, rot = [0, 0, 0]) {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
  m.position.set(...pos); m.rotation.set(...rot); m.receiveShadow = true;
  return m;
}
function box(w, h, d, mat, pos) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  m.position.set(...pos); m.castShadow = m.receiveShadow = true;
  return m;
}

export function buildStation(scene, st) {
  const g = new THREE.Group(); scene.add(g);
  const { PLAT_HALF, PLAT_Y, TRACK_X, WALL_X, THIRD_X, WALL_TOP, COVE_R, CEIL_Y, STATION_HALF: SH, TUNNEL_HALF: TH, TUNNEL_CEIL } = K;
  const lamps = []; // {pos, power}
  const solids = []; // axis-aligned boxes the player collides with: [minX, maxX, minZ, maxZ]

  // --- materials
  const wallT = tileWall({ wallW: 8, wallH: WALL_TOP, bands: st.bands, tile: st.tile });
  for (const t of Object.values(wallT)) t.repeat.set(2 * SH / 8, 1);
  const wallMat = new THREE.MeshStandardMaterial({ ...wallT, roughness: 1, envMapIntensity: 0.6 });
  const floorMat = pbr('concrete_floor_worn_001', 2 * PLAT_HALF / 3, 2 * SH / 3, { color: st.floor });
  const ballast = pbr('gravel_floor_02', 1.2, TH / 1.6, { color: '#6a625a' });
  const tunnelWall = pbr('concrete_wall_008', (TH - SH) / 4, 1.2, { color: '#6c6862' });
  const tunnelFloor = pbr('concrete_floor_worn_001', 3, (TH - SH) / 3, { color: '#3c3a37' });
  const ceilMat = pbr('concrete_wall_008', 4, 2 * SH / 6, { color: st.ceiling, roughness: 0.9 });
  const darkConcrete = pbr('concrete_wall_008', 30, 0.4, { color: '#3a3836' });
  const sleeperMat = pbr('brown_planks_03', 0.4, 0.2, { color: '#4a3a2c' });
  const railWeb = pbr('rusty_metal_02', 40, 1, { metalness: 0.6 });
  const railHead = new THREE.MeshStandardMaterial({ color: '#b5b5b5', metalness: 1, roughness: 0.28 });
  const steel = new THREE.MeshStandardMaterial({ color: '#2c2f33', metalness: 0.7, roughness: 0.5 });

  // --- platform
  g.add(box(2 * PLAT_HALF, PLAT_Y, 2 * SH, darkConcrete, [0, PLAT_Y / 2, 0]));
  g.add(plane(2 * PLAT_HALF - 0.8, 2 * SH, floorMat, [0, PLAT_Y + 0.002, 0], [-Math.PI / 2, 0, 0]));
  const edge = new THREE.MeshStandardMaterial({ map: edgeStones(), roughness: 0.7 });
  edge.map.repeat.set(1, 2 * SH / 1.0);
  for (const s of [-1, 1]) g.add(plane(0.4, 2 * SH, edge, [s * (PLAT_HALF - 0.2), PLAT_Y + 0.003, 0], [-Math.PI / 2, 0, s > 0 ? 0 : Math.PI]));
  // staff steps down to the track bed at both platform ends
  for (const s of [-1, 1]) for (let i = 1; i <= 4; i++) {
    const h = PLAT_Y * (1 - i / 4) + 0.001;
    if (h > 0.01) g.add(box(2 * PLAT_HALF, h, 0.75, darkConcrete, [0, h / 2, s * (SH + 0.75 * i - 0.375)]));
  }

  // --- track bed, sleepers, rails, third rail (on the wall side, as in Berlin)
  for (const s of [-1, 1]) {
    g.add(plane(WALL_X - PLAT_HALF + 0.2, 2 * TH, ballast, [s * (PLAT_HALF + WALL_X) / 2, 0.02, 0], [-Math.PI / 2, 0, 0]));
    const n = Math.floor(2 * TH / 0.7);
    const sl = new THREE.InstancedMesh(new THREE.BoxGeometry(2.5, 0.16, 0.26), sleeperMat, n);
    const m = new THREE.Matrix4();
    for (let i = 0; i < n; i++) sl.setMatrixAt(i, m.makeTranslation(s * TRACK_X, 0.08, -TH + i * 0.7));
    sl.receiveShadow = true; g.add(sl);
    for (const r of [-0.7175, 0.7175]) {
      g.add(box(0.05, 0.12, 2 * TH, railWeb, [s * TRACK_X + r, 0.22, 0]));
      g.add(box(0.075, 0.04, 2 * TH, railHead, [s * TRACK_X + r, 0.3, 0]));
    }
    g.add(box(0.12, 0.12, 2 * TH, steel, [s * THIRD_X, 0.3, 0]));
    const cover = new THREE.MeshStandardMaterial({ color: '#8a7f62', roughness: 0.8 });
    g.add(box(0.26, 0.03, 2 * TH, cover, [s * (THIRD_X + 0.04), 0.42, 0]));
    const br = new THREE.InstancedMesh(new THREE.BoxGeometry(0.75, 0.06, 0.08), steel, Math.floor(2 * TH / 5));
    for (let i = 0; i < br.count; i++) br.setMatrixAt(i, m.makeTranslation(s * (THIRD_X + 0.35), 0.38, -TH + i * 5));
    g.add(br);
  }

  // --- station walls, cove, ceiling
  for (const s of [-1, 1]) {
    g.add(plane(2 * SH, WALL_TOP, wallMat, [s * WALL_X, WALL_TOP / 2, 0], [0, -s * Math.PI / 2, 0]));
    const cove = new THREE.Mesh(new THREE.CylinderGeometry(COVE_R, COVE_R, 2 * SH, 16, 1, true, s > 0 ? Math.PI / 2 : Math.PI, Math.PI / 2), ceilMat);
    cove.material = ceilMat.clone(); cove.material.side = THREE.DoubleSide;
    cove.rotation.x = Math.PI / 2; cove.position.set(s * (WALL_X - COVE_R), WALL_TOP, 0); g.add(cove);
  }
  g.add(plane(2 * (WALL_X - COVE_R), 2 * SH, ceilMat, [0, CEIL_Y, 0], [Math.PI / 2, 0, 0]));

  // --- columns + beams
  const colT = tileWall({ wallW: 0.6, wallH: CEIL_Y - 0.4 - PLAT_Y, ppm: 256, grime: 0.3,
    bands: [...(st.columnBase ? [{ to: 0.3, color: st.columnBase }] : []), { to: CEIL_Y, color: st.column }], tile: { w: 0.2, h: 0.25, gloss: st.tile.gloss } });
  const colMat = new THREE.MeshStandardMaterial({ ...colT, roughness: 1 });
  const colH = CEIL_Y - 0.4 - PLAT_Y;
  const colZ = [];
  for (let z = -SH + 6; z <= SH - 6; z += 9) colZ.push(z);
  for (const s of [-1, 1]) {
    for (const z of colZ) {
      g.add(box(0.6, colH, 0.6, colMat, [s * 2.2, PLAT_Y + colH / 2, z]));
      solids.push([s * 2.2 - 0.3, s * 2.2 + 0.3, z - 0.3, z + 0.3]);
    }
    g.add(box(0.7, 0.4, 2 * SH, ceilMat, [s * 2.2, CEIL_Y - 0.2, 0]));
  }

  // --- lamps
  const lampMat = new THREE.MeshStandardMaterial({ color: '#fff', emissive: '#fff3dc', emissiveIntensity: 2.2 });
  const domeGeo = new THREE.SphereGeometry(0.28, 20, 10, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2);
  const panelGeo = new THREE.BoxGeometry(0.5, 0.06, 1.6);
  for (let z = -SH + 1.5; z <= SH - 1.5; z += 9) {
    for (const x of [-4.2, 0, 4.2, -TRACK_X, TRACK_X]) {
      const y = Math.abs(x) > 5 ? CEIL_Y - 0.02 : (x === 0 ? CEIL_Y : CEIL_Y - 0.4);
      const lm = new THREE.Mesh(st.lamp === 'dome' ? domeGeo : panelGeo, lampMat);
      lm.position.set(x, y - (st.lamp === 'dome' ? 0 : 0.03), z); g.add(lm);
      if (x !== 0) lamps.push({ pos: new THREE.Vector3(x, y - 0.4, z), power: 14 });
    }
  }

  // --- tunnels beyond the platform ends
  for (const s of [-1, 1]) {
    const len = TH - SH, zc = s * (SH + len / 2);
    for (const w of [-1, 1]) g.add(plane(len, TUNNEL_CEIL, tunnelWall, [w * WALL_X, TUNNEL_CEIL / 2, zc], [0, -w * Math.PI / 2, 0]));
    g.add(plane(2 * WALL_X, len, tunnelWall, [0, TUNNEL_CEIL, zc], [Math.PI / 2, 0, 0]));
    g.add(plane(2 * PLAT_HALF, len, tunnelFloor, [0, 0.01, zc], [-Math.PI / 2, 0, 0]));
    g.add(plane(2 * WALL_X, CEIL_Y - TUNNEL_CEIL + 0.01, ceilMat, [0, (CEIL_Y + TUNNEL_CEIL) / 2, s * SH], [0, s > 0 ? Math.PI : 0, 0]));
    g.add(plane(2 * WALL_X, TUNNEL_CEIL, new THREE.MeshBasicMaterial({ color: 0 }), [0, TUNNEL_CEIL / 2, s * TH], [0, s > 0 ? Math.PI : 0, 0]));
    // classic Berlin tunnel: steel I-beams between the tracks
    const n = Math.floor((len - 6) / 4.5);
    const beams = new THREE.InstancedMesh(new THREE.BoxGeometry(0.25, TUNNEL_CEIL, 0.3), steel, n);
    const m = new THREE.Matrix4();
    for (let i = 0; i < n; i++) {
      const z = s * (SH + 6 + i * 4.5);
      beams.setMatrixAt(i, m.makeTranslation(0, TUNNEL_CEIL / 2, z));
      solids.push([-0.2, 0.2, z - 0.2, z + 0.2]);
    }
    g.add(beams);
    const bulbMat = new THREE.MeshStandardMaterial({ color: '#fff', emissive: '#ffd9a0', emissiveIntensity: 3 });
    for (let z = SH + 20; z < TH; z += 30) for (const w of [-1, 1]) {
      const b = new THREE.Mesh(new THREE.SphereGeometry(0.07, 8, 6), bulbMat);
      b.position.set(w * (WALL_X - 0.1), 3.2, s * z); g.add(b);
      lamps.push({ pos: b.position.clone().setX(w * (WALL_X - 0.4)), power: 3 });
    }
  }

  // --- station name signs, decorative posters, poster frames
  const signSize = { plate: [1.9, 0.32], framed: [2.3, 0.62], ruemmler: [2.0, 1.15] }[st.sign.style];
  const signTex = stationSign(st, ...signSize);
  const signMat = new THREE.MeshStandardMaterial({ map: signTex, transparent: st.sign.style === 'ruemmler', roughness: 0.35 });
  const onWall = (s, z, y, w, h, mat, d = 0.015) => {
    const p = plane(w, h, mat, [s * (WALL_X - d), y, z], [0, -s * Math.PI / 2, 0]); g.add(p); return p;
  };
  const layout = {
    [-1]: { signs: [-40, -4, 30], decor: [-30, 24, 40, -50], boards: [{ z: -18, cols: 3, rows: 2 }, { z: 12, cols: 2, rows: 2 }] },
    [1]: { signs: [-36, 4, 36], decor: [-24, -48, 28, 46], boards: [{ z: 18, cols: 3, rows: 2 }, { z: -12, cols: 2, rows: 2 }] },
  };
  const boards = [];
  const frameMat = new THREE.MeshStandardMaterial({ color: st.frame.color, roughness: 0.5, metalness: 0.2 });
  const frameFor = (s, z, y, w, h) => {
    const r = st.frame.radius, b = 0.07;
    if (r) { // Rümmler-style rounded frame
      const cv = canvas(512, Math.round(512 * (h + 2 * b) / (w + 2 * b))), c = cv.getContext('2d');
      rr(c, 0, 0, cv.width, cv.height, r * cv.width / w); c.fillStyle = st.frame.color; c.fill();
      onWall(s, z, y, w + 2 * b + 0.12, h + 2 * b + 0.12, new THREE.MeshStandardMaterial({ map: tex(cv), transparent: true, roughness: 0.4 }), 0.008);
    } else onWall(s, z, y, w + 2 * b, h + 2 * b, frameMat, 0.008);
  };
  for (const s of [-1, 1]) {
    const L = layout[s];
    for (const z of L.signs) onWall(s, z, 2.75, signSize[0], signSize[1], signMat, 0.02);
    for (const z of L.decor) {
      const ad = ADS[Math.floor(Math.random() * ADS.length)];
      const t = tex(drawAd(ad, 340, 480));
      frameFor(s, z, 2.45, 1.19, 1.68);
      onWall(s, z, 2.45, 1.19, 1.68, new THREE.MeshStandardMaterial({ map: t, roughness: 0.6 }));
    }
    for (const b of L.boards) {
      const w = b.cols === 3 ? 3.56 : 1.19, h = b.cols === 3 ? 2.52 : 1.68, y = b.cols === 3 ? 2.6 : 2.45;
      frameFor(s, b.z, y, w, h);
      boards.push({ side: s, z: b.z, y, w, h, cols: b.cols, rows: b.rows });
    }
  }

  // --- benches + bins + clock
  const benchMat = new THREE.MeshStandardMaterial({ color: '#2d3236', metalness: 0.6, roughness: 0.45 });
  for (const z of [-24, 6, 33]) {
    g.add(box(0.5, 0.06, 2.4, benchMat, [0, PLAT_Y + 0.45, z]));
    g.add(box(0.06, 0.5, 2.4, benchMat, [0.25, PLAT_Y + 0.7, z]));
    g.add(box(0.4, 0.42, 0.08, benchMat, [0, PLAT_Y + 0.21, z - 1]));
    g.add(box(0.4, 0.42, 0.08, benchMat, [0, PLAT_Y + 0.21, z + 1]));
    solids.push([-0.3, 0.3, z - 1.2, z + 1.2]);
  }
  const bin = new THREE.MeshStandardMaterial({ color: '#9aa0a3', metalness: 0.8, roughness: 0.35 });
  for (const z of colZ.filter((_, i) => i % 3 === 1)) g.add(box(0.4, 0.6, 0.25, bin, [2.2, PLAT_Y + 0.6, z + 0.43]));

  const clock = makeClock(); clock.group.position.set(0, CEIL_Y - 1.0, -2); g.add(clock.group);

  return { group: g, lamps, solids, boards, clock };
}

function makeClock() {
  const group = new THREE.Group();
  const rim = new THREE.MeshStandardMaterial({ color: '#d8d8d8', metalness: 0.8, roughness: 0.3 });
  const cv = canvas(256, 256), c = cv.getContext('2d');
  c.fillStyle = '#fbfbf6'; c.beginPath(); c.arc(128, 128, 126, 0, 7); c.fill();
  c.fillStyle = '#111';
  for (let i = 0; i < 60; i++) { c.save(); c.translate(128, 128); c.rotate(i * Math.PI / 30); c.fillRect(-(i % 5 ? 2 : 5), -118, i % 5 ? 4 : 10, i % 5 ? 10 : 28); c.restore(); }
  const face = new THREE.MeshStandardMaterial({ map: tex(cv), emissive: '#fff', emissiveIntensity: 0.25, emissiveMap: tex(cv) });
  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.14, 40), [rim, face, face]);
  body.rotation.x = Math.PI / 2; group.add(body);
  const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.6), rim); rod.position.y = 0.7; group.add(rod);
  const hands = [];
  for (const [len, w] of [[0.24, 0.035], [0.34, 0.025]]) for (const side of [-1, 1]) {
    const piv = new THREE.Group(); piv.position.z = side * 0.075;
    const h = new THREE.Mesh(new THREE.BoxGeometry(w, len, 0.008), new THREE.MeshStandardMaterial({ color: '#111' }));
    h.position.y = len / 2 - 0.03; piv.add(h); group.add(piv); hands.push({ piv, len, side });
  }
  return { group, set(hours, minutes) {
    hands.forEach((h, i) => { const a = i < 2 ? (hours % 12 + minutes / 60) / 12 : minutes / 60; h.piv.rotation.z = -h.side * a * Math.PI * 2; });
  } };
}
