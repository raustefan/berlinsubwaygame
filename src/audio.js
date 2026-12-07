// All sound is synthesised with Web Audio, the lookout talks via speechSynthesis.
let ctx, master, noiseBuf;
const trains = [];
let brush, screech, zap;

function noise(seconds = 2) {
  const b = ctx.createBuffer(1, ctx.sampleRate * seconds, ctx.sampleRate), d = b.getChannelData(0);
  let last = 0;
  for (let i = 0; i < d.length; i++) { const w = Math.random() * 2 - 1; last = (last + 0.02 * w) / 1.02; d[i] = last * 3.5 * 0.5 + w * 0.5; }
  return b;
}
function loop(filterType, freq, q = 1) {
  const src = ctx.createBufferSource(); src.buffer = noiseBuf; src.loop = true;
  const f = ctx.createBiquadFilter(); f.type = filterType; f.frequency.value = freq; f.Q.value = q;
  const gain = ctx.createGain(); gain.gain.value = 0;
  const pan = ctx.createStereoPanner();
  src.connect(f).connect(gain).connect(pan).connect(master); src.start();
  return { f, gain, pan };
}

export const audio = {
  init() {
    if (ctx) return ctx.resume();
    ctx = new AudioContext(); master = ctx.createGain(); master.gain.value = 0.8; master.connect(ctx.destination);
    noiseBuf = noise();
    const amb = loop('lowpass', 120); amb.gain.gain.value = 0.25; // tunnel rumble
    for (let i = 0; i < 2; i++) {
      const rumble = loop('lowpass', 300), hiss = loop('bandpass', 1800, 0.8);
      const motor = ctx.createOscillator(); motor.type = 'sawtooth';
      const mf = ctx.createBiquadFilter(); mf.type = 'bandpass'; mf.Q.value = 6;
      const mg = ctx.createGain(); mg.gain.value = 0; motor.connect(mf).connect(mg).connect(rumble.pan); motor.start();
      const horn = [349, 415].map(fr => { const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = fr; o.start(); return o; });
      const hf = ctx.createBiquadFilter(); hf.type = 'lowpass'; hf.frequency.value = 1400;
      const hg = ctx.createGain(); hg.gain.value = 0; horn.forEach(o => o.connect(hf)); hf.connect(hg).connect(rumble.pan);
      trains.push({ rumble, hiss, motor, mf, mg, hg, dist: 0 });
    }
    brush = loop('bandpass', 2500, 1.2);
    screech = (() => { const o = ctx.createOscillator(); o.type = 'square'; o.frequency.value = 2900; const g = ctx.createGain(); g.gain.value = 0; const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 3000; f.Q.value = 12; o.connect(f).connect(g).connect(master); o.start(); return { o, g }; })();
    zap = loop('highpass', 3000);
  },
  // d = distance (m) to train, v = speed, pan −1..1
  train(i, d, v, pan, horn, braking, dt) {
    if (!ctx) return;
    const t = trains[i], now = ctx.currentTime;
    const near = 1 / (1 + (d / 18) ** 2), mov = Math.min(1, v / 14);
    t.rumble.gain.gain.setTargetAtTime(near * (0.15 + 1.6 * mov), now, 0.1);
    t.rumble.f.frequency.setTargetAtTime(150 + 400 * mov, now, 0.1);
    t.hiss.gain.gain.setTargetAtTime(near * 0.25 * mov, now, 0.1);
    t.motor.frequency.setTargetAtTime(60 + v * 32, now, 0.1);
    t.mf.frequency.setTargetAtTime(120 + v * 64, now, 0.1);
    t.mg.gain.setTargetAtTime(near * (v > 0.2 ? 0.08 : 0), now, 0.1);
    t.hg.gain.setTargetAtTime(horn ? 0.35 * (0.3 + near) : 0, now, 0.03);
    t.rumble.pan.pan.setTargetAtTime(pan, now, 0.1);
    // rail joints every 15 m: double thump per bogie pair
    t.dist += v * dt;
    if (t.dist > 15 && v > 1) { t.dist = 0; for (const dt of [0, 0.12, 2.4 / v, 2.4 / v + 0.12]) this.thump(now + dt, near * 0.9 * mov); }
    if (braking) screech.g.gain.setTargetAtTime(near * 0.12, now, 0.05); else if (!this._screechHold) screech.g.gain.setTargetAtTime(0, now, 0.2);
  },
  thump(at, vol) {
    if (vol < 0.01) return;
    const s = ctx.createBufferSource(); s.buffer = noiseBuf;
    const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 260;
    const g = ctx.createGain(); g.gain.setValueAtTime(vol, at); g.gain.exponentialRampToValueAtTime(0.001, at + 0.15);
    s.connect(f).connect(g).connect(master); s.start(at, Math.random()); s.stop(at + 0.2);
  },
  tool(kind, on) {
    if (!ctx) return;
    const now = ctx.currentTime, freq = { scrape: 3800, paste: 700, smooth: 1600 }[kind] || 2000;
    brush.f.frequency.setTargetAtTime(freq, now, 0.02);
    brush.gain.gain.setTargetAtTime(on ? (kind === 'scrape' ? 0.18 : 0.12) * (0.7 + 0.3 * Math.sin(now * 23)) : 0, now, 0.03);
  },
  // the lookout's signal horn: n short blasts
  signal(n = 3) {
    if (!ctx) return;
    const now = ctx.currentTime;
    for (let i = 0; i < n; i++) {
      for (const fr of [660, 880]) {
        const o = ctx.createOscillator(); o.type = 'square'; o.frequency.value = fr;
        const g = ctx.createGain(); g.gain.setValueAtTime(0, now + i * 0.55); g.gain.linearRampToValueAtTime(0.07, now + i * 0.55 + 0.02);
        g.gain.setValueAtTime(0.07, now + i * 0.55 + 0.35); g.gain.linearRampToValueAtTime(0, now + i * 0.55 + 0.4);
        o.connect(g).connect(master); o.start(now + i * 0.55); o.stop(now + i * 0.55 + 0.45);
      }
    }
  },
  zap(on) { if (ctx) zap.gain.gain.setTargetAtTime(on ? 0.6 : 0, ctx.currentTime, 0.01); },
  crash() { if (!ctx) return; this._screechHold = true; screech.g.gain.setTargetAtTime(0.25, ctx.currentTime, 0.01); this.thump(ctx.currentTime, 2); setTimeout(() => { this._screechHold = false; }, 1500); },
  silence() { if (ctx) { trains.forEach(t => { t.rumble.gain.gain.value = 0; t.hiss.gain.gain.value = 0; t.mg.gain.value = 0; t.hg.gain.value = 0; }); screech.g.gain.value = 0; brush.gain.gain.value = 0; zap.gain.gain.value = 0; } },
  say(text, urgent = false) {
    if (!('speechSynthesis' in window)) return;
    const u = new SpeechSynthesisUtterance(text);
    const de = speechSynthesis.getVoices().find(v => v.lang?.startsWith('de'));
    if (de) u.voice = de;
    u.lang = 'de-DE'; u.rate = urgent ? 1.25 : 1.05; u.pitch = urgent ? 1.2 : 0.8; u.volume = 1;
    if (urgent) speechSynthesis.cancel();
    speechSynthesis.speak(u);
  },
};
