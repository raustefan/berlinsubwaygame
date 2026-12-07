import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { FilmPass } from 'three/addons/postprocessing/FilmPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { STATIONS } from './stations.js';
import { buildStation, K } from './world.js';
import { Train } from './train.js';
import { Billboard, pickAds } from './billboard.js';
import { loadLookout } from './lookout.js';
import { audio } from './audio.js';
import { tex } from './textures.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

const $ = s => document.querySelector(s);
const params = new URLSearchParams(location.search);
const DEV = params.has('s');
const EYE = 1.68, REACH = 3.0;

const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
renderer.setSize(innerWidth, innerHeight);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.0;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
document.body.prepend(renderer.domElement);
const envTex = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture;

let scene, camera, composer, world, trains, boards, lookout, lights, view, G;
const keys = {};
const ray = new THREE.Raycaster();

// ---------------------------------------------------------------- menu
const menuList = $('#stations');
STATIONS.forEach((st, i) => {
  const b = document.createElement('button');
  b.className = 'station';
  b.innerHTML = `<div class="swatch">${st.bands.map(x => `<i style="background:${x.color};flex:${x.to}"></i>`).join('')}</div>
    <div><span class="line" style="background:${st.lineColor}">${st.line}</span> <b>${st.name}</b><p>${st.blurb}</p></div>`;
  b.onclick = () => start(i);
  menuList.append(b);
});

async function start(i) {
  audio.init();
  $('#menu').hidden = true; $('#overlay').hidden = true; $('#loading').hidden = false;
  $('#flash').className = '';
  await new Promise(r => setTimeout(r, 30));
  await setup(STATIONS[i]);
  G.stationIndex = i;
  $('#loading').hidden = true; $('#hud').hidden = false;
  if (!DEV) renderer.domElement.requestPointerLock();
  say('Na los, Plakate kleben. Ick pass uff. Wenn ick brülle, biste sofort runter vom Gleis!',
    "Go on, get gluing. I'll keep watch. When I yell, you get off the track. Right away!");
}

async function setup(st) {
  scene = new THREE.Scene();
  scene.background = new THREE.Color('#050505');
  scene.fog = new THREE.FogExp2('#080706', 0.011);
  scene.environment = envTex;
  scene.environmentIntensity = 0.22;
  scene.add(new THREE.HemisphereLight('#fff1d8', '#3a332c', 0.7));

  world = buildStation(scene, st);
  const ad = pickAds();
  boards = world.boards.map((spec, i) => new Billboard(world.group, spec, ad(i), ad(i + 4)));
  trains = [new Train(scene, -1, [st.line, st.dest[0]]), new Train(scene, 1, [st.line, st.dest[1]])];
  lookout = await loadLookout(scene);

  lights = Array.from({ length: 10 }, (_, i) => {
    const l = new THREE.PointLight('#fff0d6', 0, 18, 2);
    if (i < 2) { l.castShadow = true; l.shadow.mapSize.set(512, 512); l.shadow.bias = -0.002; l.shadow.camera.near = 0.2; }
    scene.add(l); return l;
  });

  camera = new THREE.PerspectiveCamera(72, innerWidth / innerHeight, 0.03, 700);
  camera.rotation.order = 'YXZ';
  scene.add(camera);
  view = makeViewModel(); camera.add(view.group);

  composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));
  composer.addPass(new UnrealBloomPass(new THREE.Vector2(innerWidth, innerHeight), 0.4, 0.45, 0.9));
  composer.addPass(new FilmPass(0.22, false));
  composer.addPass(new OutputPass());

  G = window.G = {
    st, phase: 'play', tool: 1, load: 1, refill: 0, money: 0, clock: 13 * 3600 + 40 * 60,
    p: new THREE.Vector3(-3.2, K.PLAT_Y, -16), vy: 0, yaw: Math.PI / 2, pitch: 0.05, ground: true,
    climb: null, mouse: false, clicked: false, lastPaste: 0, bob: 0,
    lastInZone: { [-1]: -99, [1]: -99 }, closeCalls: 0, brakes: 0, wrong: 0, nextNag: 45, saidRail: -99, urgentAt: -99, t: 0,
    prev: trains.map(t => t.state), started: performance.now(), trains, boards, lookout,
  };
  updateToolbar();
}

// ---------------------------------------------------------------- first-person tools
function makeViewModel() {
  const group = new THREE.Group(); group.position.set(0.32, -0.32, -0.55);
  const wood = new THREE.MeshStandardMaterial({ color: '#8a5a32', roughness: 0.7 });
  const metal = new THREE.MeshStandardMaterial({ color: '#b8b8b8', metalness: 1, roughness: 0.3 });
  const glove = new THREE.MeshStandardMaterial({ color: '#6b5236', roughness: 0.9 });
  const wet = new THREE.MeshStandardMaterial({ color: '#e9e4d2', roughness: 0.15 });
  const bristle = new THREE.MeshStandardMaterial({ color: '#2a2520', roughness: 0.9 });
  const mk = (geo, mat, p, r = [0, 0, 0]) => { const m = new THREE.Mesh(geo, mat); m.position.set(...p); m.rotation.set(...r); return m; };
  const sleeve = new THREE.MeshStandardMaterial({ color: '#e8641c', roughness: 0.85 });
  const hand = () => {
    const h = new THREE.Group();
    h.add(mk(new RoundedBoxGeometry(0.085, 0.06, 0.1, 2, 0.02), glove, [0, -0.01, 0.04]),
      mk(new THREE.CylinderGeometry(0.045, 0.06, 0.7, 12), sleeve, [0.1, -0.16, 0.38]));
    h.children[1].quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(0.3, -0.42, 1).normalize());
    return h;
  };

  const scraper = new THREE.Group();
  scraper.add(mk(new THREE.CylinderGeometry(0.018, 0.022, 0.16), wood, [0, 0, 0.04], [Math.PI / 2, 0, 0]),
    mk(new THREE.BoxGeometry(0.11, 0.004, 0.08), metal, [0, 0, -0.08]), hand());
  scraper.rotation.set(-0.3, 0.2, 0);

  const paste = new THREE.Group();
  paste.add(mk(new THREE.CylinderGeometry(0.016, 0.016, 1.3), wood, [0, 0.35, -0.45], [-1.0, 0, 0]),
    mk(new THREE.BoxGeometry(0.26, 0.06, 0.07), wood, [0, 0.72, -0.98], [-1.0, 0, 0]),
    mk(new THREE.BoxGeometry(0.25, 0.05, 0.07), wet, [0, 0.69, -1.03], [-1.0, 0, 0]), hand());

  const sheetMat = new THREE.MeshStandardMaterial({ color: '#fff', roughness: 0.8, side: THREE.DoubleSide });
  const sheet = new THREE.Group();
  sheet.add(mk(new THREE.PlaneGeometry(0.34, 0.36), sheetMat, [-0.2, 0.06, -0.12], [-0.2, 0.3, 0.05]), hand());

  const smooth = new THREE.Group();
  smooth.add(mk(new THREE.BoxGeometry(0.3, 0.05, 0.09), wood, [0, 0, -0.08]),
    mk(new THREE.BoxGeometry(0.29, 0.05, 0.08), bristle, [0, -0.04, -0.08]), hand());
  smooth.rotation.set(-0.5, 0, 0);

  const tools = [scraper, paste, sheet, smooth];
  group.add(...tools);
  return { group, tools, sheetMat };
}

// ---------------------------------------------------------------- input
addEventListener('keydown', e => {
  keys[e.code] = true;
  if (!G || G.phase !== 'play') return;
  if (e.code >= 'Digit1' && e.code <= 'Digit4') { G.tool = +e.code.slice(5); updateToolbar(); }
  if (e.code === 'KeyR' && G.load < 1 && !G.refill) { G.refill = 1.2; msg('Dipping the brush in the paste bucket…'); }
});
addEventListener('keyup', e => { keys[e.code] = false; });
addEventListener('mousedown', e => { if (e.button === 0) { G && (G.mouse = true, G.clicked = true); } });
addEventListener('mouseup', e => { if (e.button === 0 && G) G.mouse = false; });
addEventListener('wheel', e => { if (G?.phase === 'play') { G.tool = (G.tool + (e.deltaY > 0 ? 0 : 2)) % 4 + 1; updateToolbar(); } });
addEventListener('mousemove', e => {
  if (!G || document.pointerLockElement !== renderer.domElement) return;
  G.yaw -= e.movementX * 0.0022;
  G.pitch = THREE.MathUtils.clamp(G.pitch - e.movementY * 0.0022, -1.45, 1.45);
});
renderer.domElement.addEventListener('click', () => { if (G?.phase === 'play' && !DEV) renderer.domElement.requestPointerLock(); });
document.addEventListener('pointerlockchange', () => {
  if (!document.pointerLockElement && G?.phase === 'play' && !DEV) { G.phase = 'pause'; showOverlay('Paused', '<p>Trains don’t wait. Neither does the lookout.</p>', [['Resume', resume], ['Choose station', toMenu]]); }
});
function resume() { $('#overlay').hidden = true; G.phase = 'play'; renderer.domElement.requestPointerLock(); }
function toMenu() { $('#overlay').hidden = true; $('#hud').hidden = true; $('#menu').hidden = false; G.phase = 'menu'; audio.silence(); speechSynthesis?.cancel(); }
addEventListener('resize', () => {
  if (!camera) return;
  camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight); composer.setSize(innerWidth, innerHeight);
});

// ---------------------------------------------------------------- HUD helpers
const TOOL_NAMES = ['Scraper', 'Paste brush', 'Poster sheet', 'Smoothing brush'];
function updateToolbar() {
  document.querySelectorAll('#tools .tool').forEach((el, i) => el.classList.toggle('on', i + 1 === G.tool));
  view?.tools.forEach((t, i) => { t.visible = i + 1 === G.tool; });
}
let msgTimer;
function msg(t) { $('#msg').textContent = t; $('#msg').classList.add('show'); clearTimeout(msgTimer); msgTimer = setTimeout(() => $('#msg').classList.remove('show'), 2600); }
let subTimer;
function say(de, en, urgent = false) {
  $('#sub .de').textContent = '„' + de + '“'; $('#sub .en').textContent = en;
  $('#sub').classList.toggle('urgent', urgent); $('#sub').classList.add('show');
  clearTimeout(subTimer); subTimer = setTimeout(() => $('#sub').classList.remove('show'), 4200);
  audio.say(de, urgent);
}
function showOverlay(title, html, buttons) {
  $('#overlay h2').textContent = title; $('#overlay .body').innerHTML = html;
  const bar = $('#overlay .buttons'); bar.innerHTML = '';
  for (const [label, fn] of buttons) { const b = document.createElement('button'); b.textContent = label; b.onclick = fn; bar.append(b); }
  $('#overlay').hidden = false;
}
let lastPlanBoard = null, lastPlanSheet = null;
function drawSheetPanel(board) {
  const panel = $('#sheet');
  const show = board && G.tool === 3 && board.phase !== 'scrape' && board.queue.length;
  panel.classList.toggle('show', !!show);
  if (!show) return;
  const next = board.queue[0];
  if (board === lastPlanBoard && next === lastPlanSheet) return;
  lastPlanBoard = board; lastPlanSheet = next;
  const plan = $('#plan'), pc = plan.getContext('2d');
  plan.width = 160; plan.height = Math.round(160 * board.h / board.w);
  pc.drawImage(board.poster, 0, 0, plan.width, plan.height);
  pc.strokeStyle = 'rgba(255,255,255,0.9)'; pc.lineWidth = 1;
  for (let c = 1; c < board.cols; c++) { pc.beginPath(); pc.moveTo(c * plan.width / board.cols, 0); pc.lineTo(c * plan.width / board.cols, plan.height); pc.stroke(); }
  for (let r = 1; r < board.rows; r++) { pc.beginPath(); pc.moveTo(0, r * plan.height / board.rows); pc.lineTo(plan.width, r * plan.height / board.rows); pc.stroke(); }
  const piece = board.sheetCanvas(next, 120), pv = $('#piece');
  pv.width = piece.width; pv.height = piece.height; pv.getContext('2d').drawImage(piece, 0, 0);
  $('#sheet-label').textContent = `Sheet ${next + 1}/${board.n} — ${board.ad.name}`;
  view.sheetMat.map?.dispose(); view.sheetMat.map = tex(piece); view.sheetMat.needsUpdate = true;
}

// ---------------------------------------------------------------- physics helpers
function groundAt(x, z) {
  const { PLAT_HALF, PLAT_Y, STATION_HALF: SH } = K;
  if (Math.abs(x) <= PLAT_HALF) {
    const az = Math.abs(z);
    if (az <= SH) return PLAT_Y;
    if (az <= SH + 3) return PLAT_Y * (1 - Math.ceil((az - SH) / 0.75) / 4);
  }
  return 0.02;
}
function blocked(x, z) {
  if (Math.abs(x) > K.WALL_X - 0.25 || Math.abs(z) > K.TUNNEL_HALF - 2) return true;
  if (groundAt(x, z) - G.p.y > 0.3) return true;
  for (const [a, b, c, d] of world.solids) if (x > a - 0.25 && x < b + 0.25 && z > c - 0.25 && z < d + 0.25 && G.p.y < 3) return true;
  for (const t of trains) if (t.group.visible && inZone(t.side, x, G.p.y)) {
    const s = t.dir * z; if (s < t.front + 0.3 && s > t.rear - 0.3) return true; // standing train is a wall
  }
  return false;
}
const inZone = (side, x, y) => Math.sign(x) === side && Math.abs(x) > K.PLAT_HALF - 0.05 && y < K.PLAT_Y - 0.1;

function die(title, text) {
  if (G.phase !== 'play') return;
  G.phase = 'dead';
  audio.crash(); audio.zap(false); audio.tool('', false);
  $('#flash').className = 'red';
  document.exitPointerLock?.();
  setTimeout(() => showOverlay(title, `<p>${text}</p>${stats()}`, [['Try again', () => start(G.stationIndex)], ['Choose station', toMenu]]), 1400);
}
function stats() {
  const done = boards.filter(b => b.phase === 'done').length;
  const min = Math.floor((performance.now() - G.started) / 60000);
  return `<table><tr><td>Boards finished</td><td>${done}/${boards.length}</td></tr><tr><td>Wages</td><td>${G.money} DM</td></tr>
    <tr><td>Sheets hung wrong</td><td>${G.wrong}</td></tr><tr><td>Close calls</td><td>${G.closeCalls}</td></tr>
    <tr><td>Emergency brakes caused</td><td>${G.brakes}</td></tr><tr><td>Shift length</td><td>${min} min</td></tr></table>`;
}

// ---------------------------------------------------------------- main loop
const clock = new THREE.Clock();
renderer.setAnimationLoop(() => {
  const dt = Math.min(clock.getDelta(), 0.05);
  if (!G || G.phase === 'menu') return;
  if (G.phase === 'play') step(dt);
  else if (G.phase === 'dead') { camera.position.y += (G.p.y + 0.3 - camera.position.y) * dt * 3; camera.rotation.z += dt * 0.6 * (1 - Math.min(1, camera.rotation.z)); }
  composer.render(dt);
});

function step(dt) {
  G.t += dt; G.clock += dt;
  const p = G.p;

  // --- movement / climbing
  if (G.climb) {
    G.climb.t += dt / 0.9;
    const k = Math.min(1, G.climb.t);
    p.x = THREE.MathUtils.lerp(G.climb.from.x, G.climb.to.x, k * k);
    p.y = THREE.MathUtils.lerp(G.climb.from.y, G.climb.to.y, Math.sin(k * Math.PI / 2));
    if (k >= 1) G.climb = null;
  } else {
    const f = (keys.KeyW ? 1 : 0) - (keys.KeyS ? 1 : 0), r = (keys.KeyD ? 1 : 0) - (keys.KeyA ? 1 : 0);
    const speed = keys.ShiftLeft || keys.ShiftRight ? 5.4 : 3.0;
    const sy = Math.sin(G.yaw), cy = Math.cos(G.yaw);
    let vx = (-sy * f + cy * r), vz = (-cy * f - sy * r);
    const len = Math.hypot(vx, vz) || 1; vx *= speed / len; vz *= speed / len;
    if (f || r) G.bob += dt * speed * 2.2;
    const nx = p.x + vx * dt, nz = p.z + vz * dt;
    if (!blocked(nx, p.z)) p.x = nx;
    if (!blocked(p.x, nz)) p.z = nz;
    const gy = groundAt(p.x, p.z);
    if (keys.Space && G.ground) { G.vy = 3.7; G.ground = false; }
    G.vy -= 9.81 * dt; p.y += G.vy * dt;
    if (p.y <= gy) { if (gy - p.y < 0.31) { p.y = gy; G.vy = 0; G.ground = true; } }
    else if (p.y - gy > 0.05 && G.vy <= 0 && G.ground && p.y - gy < 0.3) p.y = gy; // walk down steps
    else G.ground = p.y - gy < 0.02;
  }

  // climb back up onto the platform
  const ax = Math.abs(p.x);
  const canClimb = !G.climb && p.y < 0.5 && ax > K.PLAT_HALF && ax < K.PLAT_HALF + 0.9 && Math.abs(p.z) < K.STATION_HALF - 0.5;
  $('#prompt').textContent = canClimb ? '[E] Climb onto the platform' : '';
  if (canClimb && keys.KeyE) G.climb = { t: 0, from: p.clone(), to: new THREE.Vector3(Math.sign(p.x) * (K.PLAT_HALF - 0.45), K.PLAT_Y, p.z) };

  // third rail: 750 V
  if (p.y < 0.36 && Math.abs(ax - K.THIRD_X) < 0.27) {
    audio.zap(true);
    return die('750 volts.', 'You stepped on the third rail. On the wall side of every track sits the conductor rail. Step over it, never on it.');
  }
  if (p.y < 0.6 && Math.abs(ax - K.THIRD_X) < 0.9 && G.t - G.saidRail > 25) {
    G.saidRail = G.t; say('Vorsicht, Stromschiene! Drüber steigen, nich drauf!', 'Careful, third rail! Step over it, not on it!');
  }

  // --- camera
  const bob = G.ground && !G.climb ? Math.sin(G.bob) * 0.035 : 0;
  camera.position.set(p.x, p.y + EYE + bob, p.z);
  camera.rotation.set(G.pitch, G.yaw, 0);

  // --- trains, driver, lookout
  let urgent = false;
  trains.forEach((t, i) => {
    const zone = inZone(t.side, p.x, p.y), ps = t.dir * p.z, n = t.side < 0 ? 1 : 2;
    if (zone) G.lastInZone[t.side] = G.t;
    const wasEmergency = t.emergency;
    t.update(dt, zone && ps > t.front ? ps : null);
    if (t.emergency && !wasEmergency) {
      G.brakes++; G.money -= 40;
      msg('EMERGENCY BRAKE! The driver saw you on the track. −40 DM');
      say('Na toll. Det gibt ’ne Meldung beim Chef.', "Great. That's going in a report to the boss.");
    }
    if (zone && t.group.visible && ps < t.front + 0.3 && ps > t.rear - 0.3 && t.v > 0.4)
      die('Caught by the train.', `The ${G.st.line} to ${G.st.dest[t.side < 0 ? 0 : 1]} came in on track ${n}. The lookout yelled, but you were still on the track.`);
    // close call: the front passes where you just were
    if (!zone && t.v > 1 && Math.abs(t.front - ps) < t.v * dt * 1.5 && G.t - G.lastInZone[t.side] < 2.0 && Math.abs(p.z) < K.STATION_HALF + 5) {
      G.closeCalls++; G.lastInZone[t.side] = -99;
      say('Mensch! Biste lebensmüde?!', 'Jesus! Do you have a death wish?!', true);
    }
    // lookout warnings
    const eta = t.eta(ps);
    if (!t.warned && (t.state === 'arriving' || t.state === 'away') && eta < 16) {
      t.warned = true; audio.signal(3);
      if (zone) say(`Achtung! Zug auf Gleis ${n}! Runter vom Gleis!`, `Heads up! Train on track ${n}! Get off the track!`, true);
      else if (p.y < 0.5) say(`Gleis ${n} kommt! Bleib wo de bist!`, `Track ${n} train coming! Stay where you are!`);
      else say(`Zug auf Gleis ${n}.`, `Train on track ${n}.`);
    }
    if (zone && t.state === 'arriving' && eta < 9) {
      urgent = true;
      if (G.t - G.urgentAt > 2.6) {
        G.urgentAt = G.t; audio.signal(2);
        const lines = [['RAUS DA! SOFORT!', 'GET OUT OF THERE! NOW!'], ['Bist du taub?! ZUG!', 'Are you deaf?! TRAIN!'], ['Runter vom Gleis, Mensch!', 'Off the track, man!']];
        say(...lines[Math.floor(Math.random() * lines.length)], true);
      }
    }
    if (G.prev[i] === 'dwell' && t.state === 'departing') say('Gleis ' + n + ' fährt ab. Gleich frei.', `Track ${n} is leaving. Clear in a moment.`);
    if (G.prev[i] === 'departing' && t.state === 'away') say(`Gleis ${n} frei. Weiter geht’s.`, `Track ${n} clear. Back to work.`);
    G.prev[i] = t.state;
    // sound
    const zf = THREE.MathUtils.clamp(p.z, Math.min(t.dir * t.front, t.dir * t.rear), Math.max(t.dir * t.front, t.dir * t.rear));
    const rel = new THREE.Vector3(t.side * K.TRACK_X, 1.5, zf).applyMatrix4(camera.matrixWorldInverse);
    const d = t.group.visible ? Math.hypot(p.x - t.side * K.TRACK_X, p.z - zf) : 1e4;
    audio.train(i, d, t.v, THREE.MathUtils.clamp(rel.x / (Math.abs(rel.z) + 1), -1, 1) * 0.8, t.horn, t.emergency || (t.state === 'arriving' && t.v < 6 && t.v > 0.5), dt);
  });
  lookout.update(dt, p, urgent);

  if (G.t > G.nextNag) {
    G.nextNag = G.t + 40 + Math.random() * 40;
    const nags = [['Nu mach hinne, wir ham noch drei Bahnhöfe!', "Get a move on, we've got three more stations!"],
      ['Nich so viel Kleister, det is teuer!', "Easy on the paste, that stuff's expensive!"],
      ['Feierabend is um sechse. Mach ma.', 'Shift ends at six. Keep going.'],
      ['Kiek ma, schon wieder Graffiti.', 'Look at that, graffiti again.']];
    say(...nags[Math.floor(Math.random() * nags.length)]);
  }

  // --- tools
  if (G.refill > 0) { G.refill -= dt; if (G.refill <= 0) { G.refill = 0; G.load = 1; msg('Brush loaded with paste.'); } }
  camera.updateMatrixWorld();
  ray.setFromCamera(new THREE.Vector2(0, 0), camera); ray.far = REACH;
  const hit = ray.intersectObjects(boards.map(b => b.mesh), false)[0];
  const board = hit?.object.userData.board;
  boards.forEach(b => b.highlight(b === board && G.tool === 3 && b.phase === 'work' ? hit.uv : null));
  $('#cross').classList.toggle('on', !!board);
  let using = false;
  const toolKind = ['scrape', 'paste', 'hang', 'smooth'][G.tool - 1];
  if (board && G.mouse && !G.refill) {
    if (G.tool === 1) {
      if (board.phase === 'scrape') { using = true; if (board.scrape(hit.uv) === 'done') msg('Old poster is off. Now paste (2).'); }
      else if (G.clicked) msg('Already scraped. Paste brush: [2]');
    } else if (G.tool === 2) {
      if (board.phase === 'scrape') { if (G.clicked) msg('Scrape off the old poster first: [1]'); }
      else if (G.load <= 0) { if (G.clicked) msg('Brush is dry. [R] dips it in the bucket.'); }
      else { using = true; G.load = Math.max(0, G.load - dt * 0.11); if (G.t - G.lastPaste > 0.03) { board.brushPaste(hit.uv); G.lastPaste = G.t; } }
    } else if (G.tool === 3 && G.clicked) {
      if (board.phase === 'scrape') msg('Scrape off the old poster first: [1]');
      else if (!board.queue.length) msg('All sheets for this board are hung.');
      else {
        const r = board.hang(hit.uv);
        if (r.msg) msg(r.msg);
        else if (!r.correct) { G.wrong++; msg(`Sheet ${r.sheet + 1} belongs somewhere else! −10 DM`); say('Det is doch der falsche Bogen!', "That's the wrong sheet!"); }
        else msg(`Sheet ${r.sheet + 1} is up. Smooth out the bubbles: [4]`);
      }
    } else if (G.tool === 4 && board.bubbles.length) {
      using = board.smooth(board.mesh.worldToLocal(hit.point.clone()), dt);
    }
  }
  G.clicked = false;
  audio.tool(toolKind, using);
  for (const b of boards) {
    const was = b.phase; b.update();
    if (was !== 'done' && b.phase === 'done') {
      const pay = (b.cols === 3 ? 60 : 25) - 10 * b.wrong;
      G.money += pay; msg(`Board finished: +${pay} DM`);
      say('Sauber. Nächste Tafel.', 'Clean job. Next board.');
    }
  }
  if (boards.every(b => b.phase === 'done')) {
    G.phase = 'won'; document.exitPointerLock?.(); audio.silence();
    say('Feierabend! Ab in die Kneipe.', 'Quitting time! Off to the pub.');
    showOverlay('Shift done!', `<p>${G.st.name} is covered in fresh posters.</p>${stats()}`, [['Next station', () => start((G.stationIndex + 1) % STATIONS.length)], ['Choose station', toMenu]]);
  }

  // --- view model animation
  const tool = view.tools[G.tool - 1], tt = G.t;
  tool.position.set(0, Math.sin(G.bob * 0.5) * 0.01, 0);
  if (using) {
    if (G.tool === 1) tool.position.z = -0.08 + Math.sin(tt * 22) * 0.07;
    else { tool.position.x = Math.sin(tt * 9) * 0.06; tool.position.y = Math.cos(tt * 9) * 0.05; }
  }
  if (G.refill) tool.position.y = -0.3 + Math.abs(Math.sin(G.refill * 3)) * 0.1;

  // --- lights follow the camera: the nearest lamps get real light sources
  const cp = camera.position;
  const near = world.lamps.map(l => [l, l.pos.distanceToSquared(cp)]).sort((a, b) => a[1] - b[1]);
  lights.forEach((l, i) => { const lamp = near[i]?.[0]; if (lamp) { l.position.copy(lamp.pos); l.intensity = lamp.power * 0.55; } });

  // --- HUD
  const h = Math.floor(G.clock / 3600) % 24, m = Math.floor(G.clock / 60) % 60;
  world.clock.set(h, m);
  $('#clock').textContent = `Tue 14.06.1994 · ${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
  $('#money').textContent = `${G.money} DM`;
  $('#load i').style.width = (G.load * 100).toFixed(0) + '%';
  const target = board || boards.filter(b => b.phase !== 'done').sort((a, b) => Math.hypot(a.side * K.WALL_X - p.x, a.z - p.z) - Math.hypot(b.side * K.WALL_X - p.x, b.z - p.z))[0];
  if (target) {
    const n = target.side < 0 ? 1 : 2;
    $('#objective').innerHTML = `<b>${board ? 'This board' : 'Nearest open board'}</b> · track ${n} · ${target.cols === 3 ? '18/1 large' : '4/1'}<br>${target.status()}`;
  }
  drawSheetPanel(board);
}

if (DEV) start(Math.max(0, STATIONS.findIndex(s => s.id === params.get('s'))));
