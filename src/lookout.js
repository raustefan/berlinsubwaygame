import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { K } from './world.js';

// The Sicherungsposten: walks along the platform edge next to you, watches the tunnels and yells.
export async function loadLookout(scene) {
  const loader = new GLTFLoader();
  const [person, anims] = await Promise.all([loader.loadAsync('/models/Michelle.glb'), loader.loadAsync('/models/Soldier.glb')]);
  const model = person.scene;
  model.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; o.frustumCulled = false; } });
  // Both are Mixamo rigs: reuse the Soldier's Idle/Walk/Run. Only the hips sit in a differently
  // oriented parent, so correct that track and drop root motion.
  const hipsRest = model.getObjectByName('mixamorigHips').quaternion.clone();
  const srcRest = anims.scene.getObjectByName('mixamorigHips').quaternion.clone();
  const fix = hipsRest.multiply(srcRest.invert());
  const clips = anims.animations.map(c => {
    c = c.clone();
    c.tracks = c.tracks.filter(t => !t.name.endsWith('.position'));
    const hips = c.tracks.find(t => t.name === 'mixamorigHips.quaternion');
    const q = new THREE.Quaternion();
    for (let i = 0; i < hips.values.length; i += 4) {
      q.fromArray(hips.values, i).premultiply(fix).toArray(hips.values, i);
    }
    return c;
  });
  const box = new THREE.Box3().setFromObject(model);
  model.scale.setScalar(1.76 / (box.max.y - box.min.y));
  // orange hi-vis vest with reflective stripes, glued to the chest bone
  const spine = model.getObjectByName('mixamorigSpine2');
  model.updateMatrixWorld(true);
  const vest = new THREE.Group();
  const orange = new THREE.MeshStandardMaterial({ color: '#ff5a00', roughness: 0.7, emissive: '#ff3a00', emissiveIntensity: 0.08 });
  const refl = new THREE.MeshStandardMaterial({ color: '#d8d8d8', metalness: 0.9, roughness: 0.2, emissive: '#666', emissiveIntensity: 0.4 });
  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.16, 0.46, 20, 1, true), orange);
  body.scale.z = 0.72; body.material.side = THREE.DoubleSide; vest.add(body);
  for (const y of [-0.1, 0.06]) { const s = new THREE.Mesh(new THREE.CylinderGeometry(0.173, 0.168, 0.045, 20, 1, true), refl); s.position.y = y; s.scale.z = 0.73; vest.add(s); }
  const sp = new THREE.Vector3(); spine.getWorldPosition(sp);
  vest.position.set(sp.x, sp.y - 0.06, sp.z + 0.01);
  scene.add(vest); spine.attach(vest);

  const mixer = new THREE.AnimationMixer(model);
  const acts = Object.fromEntries(clips.map(a => [a.name, mixer.clipAction(a)]));
  let current = acts.Idle; current.play();
  const play = name => {
    if (acts[name] === current) return;
    acts[name].reset().fadeIn(0.25).play(); current.fadeOut(0.25); current = acts[name];
  };

  const root = new THREE.Group(); root.add(model); scene.add(root);
  root.position.set(3.7, K.PLAT_Y, 0);
  let side = 1, yaw = 0;

  return {
    root,
    update(dt, player, urgent) {
      mixer.update(dt);
      if (Math.abs(player.x) > 1) side = Math.sign(player.x);
      const target = new THREE.Vector3(side * 3.7, K.PLAT_Y, THREE.MathUtils.clamp(player.z + 1.5, -K.STATION_HALF + 2, K.STATION_HALF - 2));
      const to = target.clone().sub(root.position); to.y = 0;
      const d = to.length();
      let face;
      if (d > 0.6) {
        const run = d > 10 || urgent, v = run ? 3.6 : 1.5;
        root.position.addScaledVector(to.normalize(), Math.min(d, v * dt));
        play(run ? 'Run' : 'Walk'); face = to;
      } else {
        play('Idle');
        face = new THREE.Vector3(player.x - root.position.x, 0, player.z - root.position.z);
      }
      const want = Math.atan2(face.x, face.z);
      yaw += Math.atan2(Math.sin(want - yaw), Math.cos(want - yaw)) * Math.min(1, dt * 6);
      root.rotation.y = yaw;
    },
  };
}
