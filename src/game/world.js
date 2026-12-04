// The room: a basement studio-bar at night, a stage of instruments wired to a patch panel, a roller shutter that opens
// on the peak onto a packed floor. Everything here is three.js; the song reaches it only through the numbers boot.js hands in.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { createBand } from './players.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const clamp01 = (v) => Math.max(0, Math.min(1, v));
const ease = (u) => (u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2);

const C = {
  jack: 0xffb347, // the mark: the same amber jack lamp on every instrument
  pulse: 0xfff1d6,
  miss: 0xff2a1f,
  neon: 0x7dff6a,
  tungsten: 0xffb070,
  emergency: 0xff2b1a,
  pad: [0xff7a1a, 0xb8ff3d, 0xff7a1a, 0xb8ff3d],
};

function noiseTexture(size, base, spread, { scratch = 0, seed = 1 } = {}) {
  const c = document.createElement('canvas'); c.width = c.height = size;
  const g = c.getContext('2d');
  const img = g.createImageData(size, size);
  let s = seed;
  const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < size * size; i++) {
    const n = base + (rnd() - 0.5) * spread + (rnd() < 0.002 ? -40 : 0);
    img.data[i * 4] = img.data[i * 4 + 1] = img.data[i * 4 + 2] = Math.max(0, Math.min(255, n));
    img.data[i * 4 + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  g.globalAlpha = 0.18;
  for (let i = 0; i < scratch; i++) {
    g.strokeStyle = rnd() < 0.5 ? '#000' : '#fff';
    g.beginPath(); const x = rnd() * size, y = rnd() * size; g.moveTo(x, y); g.lineTo(x + (rnd() - 0.5) * 60, y + (rnd() - 0.5) * 60); g.stroke();
  }
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function labelTexture(text, { w = 512, h = 128, bg = '#e9e4d6', fg = '#1a1a1a', font = '64px "Permanent Marker", sans-serif' } = {}) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext('2d');
  g.fillStyle = bg; g.fillRect(0, 0, w, h);
  g.fillStyle = fg; g.font = font; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText(text, w / 2, h / 2 + 4);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

const mats = {};
function mat(name, make) { return mats[name] || (mats[name] = make()); }

// ---------------------------------------------------------------------------------------------------------------- stands
function stand(height, width) {
  const g = new THREE.Group();
  const metal = mat('stand', () => new THREE.MeshStandardMaterial({ color: 0x1b1b1d, metalness: 0.8, roughness: 0.45 }));
  const legG = new THREE.CylinderGeometry(0.018, 0.018, Math.hypot(height, width * 0.7), 8);
  for (const s of [-1, 1]) {
    const leg = new THREE.Mesh(legG, metal);
    leg.position.set(0, height / 2, 0);
    leg.rotation.z = s * Math.atan2(width * 0.7, height);
    leg.castShadow = true; g.add(leg);
  }
  const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, width, 8), metal);
  bar.rotation.z = Math.PI / 2; bar.position.y = height - 0.01; g.add(bar);
  for (const s of [-1, 1]) {
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.02, 0.36), metal);
    arm.position.set(s * width * 0.38, height, 0); g.add(arm);
  }
  return g;
}

function jackOn(group, at) {
  const j = new THREE.Group();
  const chrome = mat('chrome', () => new THREE.MeshStandardMaterial({ color: 0xdedede, metalness: 1, roughness: 0.18 }));
  const nut = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.014, 6), chrome);
  nut.rotation.x = Math.PI / 2; j.add(nut);
  const lampMat = new THREE.MeshStandardMaterial({ color: 0x331a00, emissive: C.jack, emissiveIntensity: 0.6, roughness: 0.4 });
  const lamp = new THREE.Mesh(new THREE.TorusGeometry(0.042, 0.009, 10, 32), lampMat);
  j.add(lamp);
  const plug = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.07, 12), chrome);
  plug.rotation.x = Math.PI / 2; plug.position.z = 0.035; j.add(plug);
  j.position.copy(at);
  group.add(j);
  return { node: j, lamp: lampMat };
}

// ------------------------------------------------------------------------------------------------------------ instruments
function makePads() {
  const g = new THREE.Group();
  const body = new THREE.Mesh(new RoundedBoxGeometry(0.46, 0.085, 0.4, 3, 0.012),
    new THREE.MeshStandardMaterial({ color: 0xbdbab2, roughness: 0.62, metalness: 0.05 }));
  body.castShadow = body.receiveShadow = true; body.position.y = 0.0425; g.add(body);
  const screen = new THREE.Mesh(new THREE.PlaneGeometry(0.16, 0.06),
    new THREE.MeshStandardMaterial({ color: 0x9fd18a, emissive: 0x6faa4f, emissiveIntensity: 0.35, roughness: 0.3 }));
  screen.rotation.x = -Math.PI / 2; screen.position.set(-0.11, 0.0865, -0.11); g.add(screen);
  const logo = new THREE.Mesh(new THREE.PlaneGeometry(0.12, 0.03), new THREE.MeshBasicMaterial({ map: labelTexture('BOUNCE', { bg: '#bdbab2', fg: '#c8211b', font: 'bold 76px Arial Black, sans-serif' }) }));
  logo.rotation.x = -Math.PI / 2; logo.position.set(0.1, 0.0866, -0.165); g.add(logo);
  const knobM = new THREE.MeshStandardMaterial({ color: 0x2a2a2a, roughness: 0.5 });
  const knobs = [];
  for (let i = 0; i < 3; i++) {
    const k = new THREE.Mesh(new THREE.CylinderGeometry(0.013, 0.015, 0.02, 16), i === 0 ? new THREE.MeshStandardMaterial({ color: 0xc8211b, roughness: 0.4 }) : knobM);
    k.position.set(-0.17 + i * 0.05, 0.095, 0.02); g.add(k); knobs.push(k);
  }
  const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.012, 32), knobM);
  wheel.position.set(-0.12, 0.092, 0.11); g.add(wheel);
  const pads = [];
  const padG = new RoundedBoxGeometry(0.052, 0.018, 0.052, 2, 0.006);
  for (let r = 0; r < 4; r++) for (let c = 0; c < 4; c++) {
    const m = new THREE.MeshStandardMaterial({ color: 0x8e8c86, roughness: 0.85, emissive: C.pad[(r + c) % 4], emissiveIntensity: 0 });
    const p = new THREE.Mesh(padG, m);
    p.position.set(0.005 + c * 0.06, 0.09, -0.08 + r * 0.06);
    p.castShadow = true; g.add(p); pads.push({ mesh: p, mat: m, y: 0.09, press: 0 });
  }
  const jack = jackOn(g, V(-0.245, 0.045, 0.12));
  jack.node.rotation.y = -Math.PI / 2;
  const st = stand(0.92, 0.6); st.position.y = -0.92; g.add(st);
  const turn = new THREE.Group(); turn.rotation.y = Math.PI; // pads & screen toward the player, the back toward the crowd
  while (g.children.length) turn.add(g.children[0]);
  g.add(turn);
  let lastPads = [];
  return {
    name: 'pads', group: g, jack, focus: V(0.0, 0.09, -0.02), size: 0.5,
    padWorld: (i, out) => pads[i].mesh.getWorldPosition(out),
    pressed: () => lastPads,
    cue: (target) => padsOf(target),
    cueWorld: (target, out) => mean(padsOf(target).map((i) => pads[i].mesh.getWorldPosition(V())), out),
    hit(target, grade, power) {
      const n = padsOf(target);
      lastPads = n;
      for (const i of n) { pads[i].press = power; }
      knobs[0].rotation.y += 0.6 * power;
    },
    idle(dt, music) {
      for (const p of pads) {
        p.press = Math.max(0, p.press - dt * 4);
        p.mesh.position.y = p.y - 0.008 * Math.min(1, p.press * 1.4);
        p.mat.emissiveIntensity = 3.2 * p.press + 0.05 * music.hat;
      }
      screen.material.emissiveIntensity = 0.3 + 0.25 * music.kick;
    },
  };
}

function keyboard(n, { white = 0xf3efe6, black = 0x111111, w = 0.024, depth = 0.13 } = {}) {
  const g = new THREE.Group();
  const keys = [];
  const wm = new THREE.MeshStandardMaterial({ color: white, roughness: 0.35 });
  const bm = new THREE.MeshStandardMaterial({ color: black, roughness: 0.35 });
  const wg = new THREE.BoxGeometry(w * 0.94, 0.016, depth);
  const bg = new THREE.BoxGeometry(w * 0.55, 0.018, depth * 0.62);
  const pattern = [0, 1, 0, 1, 0, 0, 1, 0, 1, 0, 1, 0];
  let x = 0;
  for (let i = 0; i < n; i++) {
    const isBlack = pattern[i % 12] === 1;
    const pivot = new THREE.Group();
    const k = new THREE.Mesh(isBlack ? bg : wg, isBlack ? bm : wm);
    k.castShadow = true;
    if (isBlack) { pivot.position.set(x - w / 2, 0.014, -depth / 2); k.position.set(0, 0, depth * 0.31); }
    else { pivot.position.set(x, 0, -depth / 2); k.position.set(0, 0, depth / 2); x += w; }
    pivot.add(k); g.add(pivot); keys.push({ pivot, press: 0 });
  }
  g.position.x = -x / 2;
  return { group: g, keys, width: x };
}

// which pads, keys and string a target plays: the same answer before the press (the cue) and on it (the hit)
const padsOf = (target) => target ? (target.cls === 'kick' ? [12, 13] : target.cls === 'snare' ? [9, 10] : [((target.p || 0) * 7 + Math.round((target.t || 0) * 13)) % 16]) : [0];
const chordOf = (target) => { const base = ((target?.p ?? 60) - 48) % 24; return [0, 4, 7].map((o) => (base + o + 37) % 37); };
const stringOf = (target) => (((target?.p ?? 40) % 4) + 4) % 4;
const mean = (pts, out) => { out.set(0, 0, 0); for (const p of pts) out.add(p); return out.divideScalar(pts.length || 1); };

function makeKeys() {
  const g = new THREE.Group();
  const kb = keyboard(37, { w: 0.026, depth: 0.14 });
  const shell = new THREE.Mesh(new RoundedBoxGeometry(kb.width + 0.12, 0.1, 0.36, 3, 0.03),
    new THREE.MeshStandardMaterial({ color: 0x2a1a12, roughness: 0.55, metalness: 0.1 }));
  shell.position.set(0, 0.05, -0.03); shell.castShadow = shell.receiveShadow = true; g.add(shell);
  const lid = new THREE.Mesh(new RoundedBoxGeometry(kb.width + 0.12, 0.035, 0.14, 2, 0.015), new THREE.MeshStandardMaterial({ color: 0x1a1a1a, roughness: 0.4 }));
  lid.position.set(0, 0.117, -0.16); g.add(lid);
  const name = new THREE.Mesh(new THREE.PlaneGeometry(0.17, 0.03), new THREE.MeshBasicMaterial({ map: labelTexture('electric piano', { bg: '#1a1a1a', fg: '#d8cfa8', font: 'italic 54px Georgia, serif' }) }));
  name.position.set(0, 0.117, -0.089); g.add(name);
  kb.group.position.set(kb.group.position.x, 0.1, 0.06); g.add(kb.group);
  const meters = [];
  for (let i = 0; i < 8; i++) {
    const m = new THREE.MeshStandardMaterial({ color: 0x220000, emissive: i < 6 ? 0x7dff6a : 0xff3b1f, emissiveIntensity: 0 });
    const led = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.006, 0.012), m);
    led.position.set(-0.3 + i * 0.018, 0.136, -0.16); g.add(led); meters.push(m);
  }
  const jack = jackOn(g, V(kb.width / 2 + 0.066, 0.05, 0.08));
  jack.node.rotation.y = Math.PI / 2;
  const st = stand(0.86, 0.9); st.position.y = -0.86; g.add(st);
  name.rotation.y = Math.PI; name.position.z = -0.231; // the badge faces the crowd once the keyboard turns round
  const turn = new THREE.Group(); turn.rotation.y = Math.PI; // keys toward the player, back panel toward the crowd
  while (g.children.length) turn.add(g.children[0]);
  g.add(turn);
  let lastKeys = [];
  return {
    name: 'keys', group: g, jack, focus: V(-0.15, 0.1, -0.06), size: 0.9,
    keyWorld: (i, out) => kb.keys[i].pivot.children[0].getWorldPosition(out),
    pressed: () => lastKeys,
    cue: (target) => chordOf(target),
    cueWorld: (target, out) => mean(chordOf(target).map((i) => kb.keys[i].pivot.children[0].getWorldPosition(V())), out),
    hit(target, grade, power) {
      lastKeys = chordOf(target);
      for (const i of lastKeys) { const k = kb.keys[i]; if (k) k.press = power; }
    },
    idle(dt, music) {
      for (const k of kb.keys) { k.press = Math.max(0, k.press - dt * 3); k.pivot.rotation.x = 0.07 * Math.min(1, k.press * 1.5); }
      const lv = music.melody * 8;
      meters.forEach((m, i) => (m.emissiveIntensity = lv > i ? 1.6 : 0.02));
    },
  };
}

// the bass: a sunburst four-string worn on a strap; the wrapper sits at the player's hip, the guitar tilted up toward
// their left hand. The jack is on the body's lower edge, so the pulse lands in the guitar itself.
function makeBass() {
  const g = new THREE.Group();
  const gtr = new THREE.Group(); gtr.rotation.set(0, -0.18, 0.42); g.add(gtr);
  const body = new THREE.Shape();
  body.moveTo(-0.27, 0);
  body.bezierCurveTo(-0.27, 0.17, -0.06, 0.19, -0.02, 0.1);
  body.bezierCurveTo(0.02, 0.08, 0.06, 0.17, 0.13, 0.15);
  body.bezierCurveTo(0.15, 0.14, 0.12, 0.06, 0.09, 0.04);
  body.lineTo(0.1, -0.035);
  body.bezierCurveTo(0.12, -0.06, 0.1, -0.12, 0.06, -0.12);
  body.bezierCurveTo(0.02, -0.12, -0.02, -0.08, -0.05, -0.12);
  body.bezierCurveTo(-0.1, -0.19, -0.27, -0.17, -0.27, 0);
  const bodyG = new THREE.ExtrudeGeometry(body, { depth: 0.045, bevelEnabled: true, bevelThickness: 0.008, bevelSize: 0.008, bevelSegments: 3, curveSegments: 24 });
  bodyG.translate(0, 0, -0.0225);
  const burst = (() => {
    const c = document.createElement('canvas'); c.width = c.height = 256; const x = c.getContext('2d');
    const gr = x.createRadialGradient(96, 128, 8, 96, 128, 150);
    gr.addColorStop(0, '#f0b048'); gr.addColorStop(0.42, '#d06a1e'); gr.addColorStop(0.7, '#6e170f'); gr.addColorStop(1, '#120606');
    x.fillStyle = gr; x.fillRect(0, 0, 256, 256);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.repeat.set(1 / 0.42, 1 / 0.38); t.offset.set(0.27 / 0.42, 0.5); return t;
  })();
  const bodyM = new THREE.Mesh(bodyG, new THREE.MeshStandardMaterial({ map: burst, roughness: 0.22, metalness: 0.1 }));
  bodyM.castShadow = true; gtr.add(bodyM);
  const guard = new THREE.Shape();
  guard.moveTo(-0.19, 0.05); guard.bezierCurveTo(-0.12, 0.12, -0.02, 0.1, 0.0, 0.06); guard.lineTo(0.08, 0.05); guard.lineTo(0.08, -0.04);
  guard.bezierCurveTo(0.02, -0.1, -0.06, -0.09, -0.1, -0.11); guard.bezierCurveTo(-0.16, -0.13, -0.2, -0.06, -0.19, 0.05);
  const gm = new THREE.Mesh(new THREE.ShapeGeometry(guard, 20), new THREE.MeshStandardMaterial({ color: 0xece2c6, roughness: 0.4 }));
  gm.position.z = 0.0315; gtr.add(gm);
  const blackM = new THREE.MeshStandardMaterial({ color: 0x0d0d0d, roughness: 0.4 });
  for (const [x, y] of [[-0.075, 0.018], [-0.06, -0.018]]) { const pu = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.036, 0.01), blackM); pu.position.set(x, y, 0.036); gtr.add(pu); }
  const chromeM = new THREE.MeshStandardMaterial({ color: 0xdedede, metalness: 1, roughness: 0.2 });
  const bridge = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.07, 0.008), chromeM); bridge.position.set(-0.2, 0, 0.034); gtr.add(bridge);
  for (let i = 0; i < 3; i++) { const k = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.01, 0.012, 16), blackM); k.rotation.x = Math.PI / 2; k.position.set(-0.17 + i * 0.03, -0.085, 0.036); gtr.add(k); }
  const maple = new THREE.MeshStandardMaterial({ color: 0xd8b276, roughness: 0.4 });
  const NUT = 0.73, BR = -0.2, SCALE = NUT - BR;
  const neck = new THREE.Mesh(new THREE.BoxGeometry(NUT - 0.08, 0.045, 0.024), maple); neck.position.set((NUT + 0.08) / 2, 0, 0.012); neck.castShadow = true; gtr.add(neck);
  const board = new THREE.Mesh(new THREE.BoxGeometry(NUT - 0.1, 0.043, 0.006), new THREE.MeshStandardMaterial({ color: 0x3a2014, roughness: 0.6 })); board.position.set((NUT + 0.1) / 2, 0, 0.027); gtr.add(board);
  const fretX = (n) => NUT - SCALE * (1 - Math.pow(2, -n / 12));
  for (let n = 1; n <= 20; n++) { const f = new THREE.Mesh(new THREE.BoxGeometry(0.002, 0.043, 0.002), chromeM); f.position.set(fretX(n), 0, 0.031); gtr.add(f); }
  for (const n of [3, 5, 7, 9, 12]) { const d = new THREE.Mesh(new THREE.CircleGeometry(0.004, 12), new THREE.MeshStandardMaterial({ color: 0xece2c6 })); d.position.set((fretX(n) + fretX(n - 1)) / 2, 0, 0.0305); gtr.add(d); }
  const head = new THREE.Mesh(new THREE.BoxGeometry(0.19, 0.075, 0.018), maple); head.position.set(NUT + 0.095, 0.012, 0.01); gtr.add(head);
  for (let i = 0; i < 4; i++) { const tn = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.03, 10), chromeM); tn.position.set(NUT + 0.04 + i * 0.042, 0.048, 0.012); gtr.add(tn); }
  const strings = [];
  for (let i = 0; i < 4; i++) {
    const st = new THREE.Mesh(new THREE.CylinderGeometry(0.0011 + 0.0003 * (3 - i), 0.0011 + 0.0003 * (3 - i), SCALE, 6), chromeM);
    st.rotation.z = Math.PI / 2; const y = -0.0135 + i * 0.009; st.position.set((NUT + BR) / 2, y, 0.037); gtr.add(st); strings.push({ m: st, y, amp: 0 });
  }
  const jack = jackOn(gtr, V(-0.2, -0.135, 0.012));
  jack.node.rotation.x = 0.9;
  let fret = 5, fretTo = 5, str = 1;
  const at = (x, y, z, out) => out.set(x, y, z).applyMatrix4(gtr.matrixWorld);
  return {
    name: 'bass', group: g, jack, focus: V(0.0, 0.03, 0.04), size: 0.65,
    fretWorld: (out) => at(fretX(fret) + 0.025, strings[str].y, 0.04, out),
    pluckWorld: (out) => at(-0.1, strings[str].y, 0.04, out),
    pinWorld: (which) => (which === 'tail' ? at(-0.275, 0, 0, V()) : at(0.135, 0.152, 0, V())),
    cueWorld: (target, out) => at(-0.1, strings[stringOf(target)].y, 0.04, out),
    hit(target, grade, power) {
      const p = target?.p ?? 40;
      str = stringOf(target); fretTo = ((p - 28) % 9 + 9) % 9 + 1;
      strings[str].amp = power;
    },
    idle(dt, music) {
      fret += (fretTo - fret) * Math.min(1, dt * 14);
      const t = performance.now() / 1000;
      for (const s of strings) { s.amp *= Math.exp(-dt * 3); s.m.position.y = s.y + 0.0016 * s.amp * Math.sin(t * 160 + s.y * 900); s.m.scale.x = 1 + 1.2 * s.amp; }
      void music;
    },
  };
}

function makeMic() {
  const g = new THREE.Group();
  const metal = mat('stand', () => new THREE.MeshStandardMaterial({ color: 0x1b1b1d, metalness: 0.8, roughness: 0.45 }));
  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.18, 0.025, 32), metal); base.position.y = -1.30; base.castShadow = true; g.add(base); // the mic sits at her mouth, not her forehead
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 1.24, 10), metal); pole.position.y = -0.68; g.add(pole);
  const head = new THREE.Group(); g.add(head);
  const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.016, 0.17, 20), new THREE.MeshStandardMaterial({ color: 0x151515, metalness: 0.5, roughness: 0.4 }));
  handle.position.y = -0.03; head.add(handle);
  const tape = new THREE.Mesh(new THREE.CylinderGeometry(0.0235, 0.022, 0.06, 20), new THREE.MeshStandardMaterial({ color: 0xd9d2bd, roughness: 0.95 }));
  tape.position.y = -0.04; head.add(tape);
  const grilleMat = new THREE.MeshStandardMaterial({ color: 0x9a9a9a, metalness: 0.9, roughness: 0.35, emissive: 0xffd9a0, emissiveIntensity: 0 });
  const grille = new THREE.Mesh(new THREE.SphereGeometry(0.034, 24, 16), grilleMat);
  grille.position.y = 0.075; head.add(grille);
  head.rotation.x = -0.35;
  const onAir = new THREE.MeshStandardMaterial({ color: 0x220000, emissive: 0xff2b1a, emissiveIntensity: 0.1 });
  const lamp = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.02, 0.012), onAir); lamp.position.set(0, -0.12, 0.022); g.add(lamp);
  const jack = jackOn(g, V(0.0, -0.15, 0.03));
  let flare = 0, wob = 0;
  return {
    name: 'mic', group: g, jack, focus: V(0, -0.02, 0), size: 0.45,
    handleWorld: (out) => handle.getWorldPosition(out),
    cueWorld: (target, out) => handle.getWorldPosition(out), // on the mic in her hand, not over her face
    cueSize: 0.6,
    hit(target, grade, power) { flare = power; wob = 0.08 * power; onAir.emissiveIntensity = 2.5; },
    idle(dt, music) {
      flare = Math.max(0, flare - dt * 3.5);
      grilleMat.emissiveIntensity = 1.6 * flare;
      wob *= Math.exp(-dt * 6);
      head.rotation.z = Math.sin(performance.now() / 70) * wob;
      onAir.emissiveIntensity = Math.max(0.1 + music.voice * 0.8, onAir.emissiveIntensity - dt * 4);
    },
  };
}

// The DJ's booth as clubs set it up: two players, each a big jog wheel under a waveform screen with play and cue at the
// front corner and a tempo fader down the side, either side of a two-channel mixer (EQ knobs, channel faders, crossfader,
// level meters). The left jog is the one he works, and the one the cue lands on.
function makeDecks() {
  const g = new THREE.Group();
  const shell = new THREE.MeshStandardMaterial({ color: 0x1a1a1c, metalness: 0.55, roughness: 0.4 });
  const face = new THREE.MeshStandardMaterial({ color: 0x111113, metalness: 0.3, roughness: 0.55 });
  const silver = new THREE.MeshStandardMaterial({ color: 0xb8b8b8, metalness: 1, roughness: 0.25 });
  const knobM = new THREE.MeshStandardMaterial({ color: 0x2a2a2d, metalness: 0.4, roughness: 0.5 });
  const capM = new THREE.MeshStandardMaterial({ color: 0xd9d6cf, roughness: 0.5 });
  const slot = (w, d, x, z, parent) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, 0.004, d), new THREE.MeshBasicMaterial({ color: 0x050505 })); m.position.set(x, 0.082, z); parent.add(m); return m; };
  const slab = new THREE.Mesh(new RoundedBoxGeometry(1.0, 0.03, 0.46, 2, 0.008), new THREE.MeshStandardMaterial({ color: 0x2b2420, roughness: 0.8 }));
  slab.position.y = -0.015; g.add(slab);
  const wave = waveformTexture();
  const players = [-1, 1].map((side) => {
    const u = new THREE.Group(); u.position.x = side * 0.33; g.add(u);
    const body = new THREE.Mesh(new RoundedBoxGeometry(0.3, 0.08, 0.42, 3, 0.012), shell); body.position.y = 0.04; body.castShadow = true; u.add(body);
    const jog = new THREE.Group(); jog.position.set(-0.01, 0.084, 0.05); u.add(jog);
    jog.add(new THREE.Mesh(new THREE.CylinderGeometry(0.105, 0.108, 0.014, 48), silver));
    const top = new THREE.Mesh(new THREE.CylinderGeometry(0.094, 0.094, 0.006, 48), face); top.position.y = 0.008; jog.add(top);
    const ringM = new THREE.MeshStandardMaterial({ color: 0x0a1820, emissive: 0x3ab8ff, emissiveIntensity: 0.6 });
    const disp = new THREE.Mesh(new THREE.CylinderGeometry(0.034, 0.034, 0.004, 32), ringM); disp.position.y = 0.012; jog.add(disp);
    const mark = new THREE.Mesh(new THREE.BoxGeometry(0.004, 0.004, 0.03), new THREE.MeshBasicMaterial({ color: 0xf2f0ea })); mark.position.set(0, 0.013, 0.065); jog.add(mark);
    const screen = new THREE.Mesh(new THREE.PlaneGeometry(0.2, 0.09), new THREE.MeshBasicMaterial({ map: wave, toneMapped: false }));
    screen.position.set(-0.01, 0.1, -0.14); screen.rotation.x = -Math.PI / 2 + 0.55; u.add(screen);
    const bezel = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.012, 0.11), face); bezel.position.set(-0.01, 0.092, -0.14); bezel.rotation.x = 0.55; u.add(bezel);
    const btn = (color, x, z) => { const m = new THREE.MeshStandardMaterial({ color: 0x111111, emissive: color, emissiveIntensity: 0.4 }); const b = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.01, 20), m); b.position.set(x, 0.085, z); u.add(b); return m; };
    const play = btn(0x3cff6a, -0.11, 0.17), cue = btn(0xffa020, -0.11, 0.125);
    slot(0.01, 0.15, 0.125, 0.07, u);
    const pitch = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.014, 0.018), capM); pitch.position.set(0.125, 0.09, 0.07); u.add(pitch);
    return { jog, play, cue, ringM };
  });
  // the mixer between them
  const mix = new THREE.Group(); g.add(mix);
  const mb = new THREE.Mesh(new RoundedBoxGeometry(0.34, 0.08, 0.42, 3, 0.012), shell); mb.position.y = 0.04; mb.scale.x = 0.95; mix.add(mb);
  for (const cx of [-0.06, 0.06]) {
    for (let k = 0; k < 4; k++) { const kn = new THREE.Mesh(new THREE.CylinderGeometry(0.013, 0.015, 0.016, 16), knobM); kn.position.set(cx, 0.088, -0.15 + k * 0.045); mix.add(kn); }
    slot(0.008, 0.1, cx, 0.09, mix);
    const fader = new THREE.Mesh(new THREE.BoxGeometry(0.026, 0.016, 0.014), capM); fader.position.set(cx, 0.09, 0.07); mix.add(fader);
  }
  slot(0.1, 0.008, 0, 0.175, mix);
  const xf = new THREE.Mesh(new THREE.BoxGeometry(0.016, 0.016, 0.026), capM); xf.position.set(0.0, 0.09, 0.175); mix.add(xf);
  const leds = [];
  for (const cx of [-0.012, 0.012]) for (let k = 0; k < 9; k++) {
    const m = new THREE.MeshStandardMaterial({ color: 0x050505, emissive: k > 7 ? 0xff2a1f : k > 5 ? 0xffb020 : 0x3cff6a, emissiveIntensity: 0.05 });
    const l = new THREE.Mesh(new THREE.BoxGeometry(0.008, 0.004, 0.008), m); l.position.set(cx, 0.083, 0.03 - k * 0.012); mix.add(l); leds.push({ m, k });
  }
  const jack = jackOn(g, V(0.49, 0.04, 0.1));
  jack.node.rotation.y = Math.PI / 2;
  const st = stand(0.92, 0.85); st.position.y = -0.92; g.add(st);
  const turn = new THREE.Group(); turn.rotation.y = Math.PI; // jogs, faders & screens toward the DJ, the back toward the crowd
  while (g.children.length) turn.add(g.children[0]);
  g.add(turn);
  const platter = players[0].jog;
  let scratch = 0, flash = 0;
  return {
    name: 'decks', group: g, jack, focus: V(0.05, 0.1, -0.02), size: 0.62,
    platterWorld: (out) => platter.getWorldPosition(out),
    cueWorld: (target, out) => platter.localToWorld(out.set(0.05, 0.02, 0.04)),
    hit(target, grade, power) { scratch = power; flash = 1; },
    idle(dt, music) {
      scratch = Math.max(0, scratch - dt * 3); flash = Math.max(0, flash - dt * 4);
      const spin = music.playing ? 3.49 : 0;
      platter.rotation.y -= dt * spin * (1 - scratch * 1.8);
      players[1].jog.rotation.y -= dt * spin;
      const pulse = Math.max(0, 1 - (music.beatPhase || 0) * 3);
      for (const P of players) { P.play.emissiveIntensity = 0.5 + 1.5 * pulse; P.ringM.emissiveIntensity = 0.5 + 1.2 * flash; }
      players[0].cue.emissiveIntensity = 0.4 + 2 * flash;
      const lvl = Math.min(1, 0.35 + 0.5 * (music.energy || 0) + 0.4 * (music.kick || 0));
      for (const L of leds) L.m.emissiveIntensity = L.k / 9 < lvl ? 2.2 : 0.05;
    },
  };
}

function waveformTexture() {
  const c = document.createElement('canvas'); c.width = 256; c.height = 112; const g = c.getContext('2d');
  g.fillStyle = '#05070c'; g.fillRect(0, 0, 256, 112);
  let s = 9; const r = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  for (let x = 6; x < 250; x += 2) { const h = 6 + r() * 26 * (0.6 + 0.4 * Math.sin(x / 19)); g.fillStyle = x < 128 ? '#ff9a3c' : '#3ab8ff'; g.fillRect(x, 44 - h, 1.5, h * 2); }
  g.fillStyle = '#f2f0ea'; g.fillRect(127, 8, 2, 72);
  g.fillStyle = '#9aa4b0'; g.fillRect(6, 92, 244, 4); g.fillStyle = '#ff9a3c'; g.fillRect(6, 92, 110, 4);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

// ---------------------------------------------------------------------------------------------------------------- world
export function createWorld(canvas) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.05;
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x07060a);
  scene.fog = new THREE.FogExp2(0x120c10, 0.055);
  const camera = new THREE.PerspectiveCamera(46, 1, 0.03, 80);

  // room ---------------------------------------------------------------------------------------------------------------
  const concrete = noiseTexture(256, 92, 38, { scratch: 120, seed: 7 });
  concrete.repeat.set(7, 3);
  const wallM = new THREE.MeshStandardMaterial({ color: 0x8a8580, map: concrete, roughness: 0.92 });
  const floorT = noiseTexture(256, 70, 30, { scratch: 200, seed: 3 }); floorT.repeat.set(8, 8);
  const floorM = new THREE.MeshStandardMaterial({ color: 0x55504c, map: floorT, roughness: 0.7, metalness: 0.1 });
  const W = 11, D = 11.5, H = 4.2, ZC = 2.95;
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(W, D), floorM); floor.rotation.x = -Math.PI / 2; floor.position.z = ZC; floor.receiveShadow = true; scene.add(floor);
  const stageM = new THREE.MeshStandardMaterial({ color: 0x1c1816, roughness: 0.55 });
  const stage = new THREE.Mesh(new THREE.BoxGeometry(7.4, 0.36, 2.9), stageM); stage.position.set(0, 0.18, -0.6); stage.receiveShadow = true; stage.castShadow = true; scene.add(stage);
  const rug = new THREE.Mesh(new THREE.PlaneGeometry(5.6, 2.2), new THREE.MeshStandardMaterial({ map: rugTexture(), roughness: 1 }));
  rug.rotation.x = -Math.PI / 2; rug.position.set(0, 0.362, -0.45); rug.receiveShadow = true; scene.add(rug);
  for (const s of [-1, 1]) {
    const side = new THREE.Mesh(new THREE.PlaneGeometry(D, H), wallM); side.position.set(s * W / 2, H / 2, ZC); side.rotation.y = -s * Math.PI / 2; side.receiveShadow = true; scene.add(side);
  }
  const ceil = new THREE.Mesh(new THREE.PlaneGeometry(W, D), wallM); ceil.position.set(0, H, ZC); ceil.rotation.x = Math.PI / 2; scene.add(ceil);
  // the back wall is a roller shutter between two concrete piers; above it, a lintel
  const BACK = -2.15;
  for (const s of [-1, 1]) { const pier = new THREE.Mesh(new THREE.BoxGeometry(1.3, H, 0.4), wallM); pier.position.set(s * (W / 2 - 0.65), H / 2, BACK - 0.2); scene.add(pier); }
  const lintel = new THREE.Mesh(new THREE.BoxGeometry(W, 0.7, 0.4), wallM); lintel.position.set(0, H - 0.35, BACK - 0.2); scene.add(lintel);
  const shutterT = shutterTexture();
  const shutterM = new THREE.MeshStandardMaterial({ map: shutterT, roughness: 0.55, metalness: 0.6, color: 0x9a968c });
  const shutterH = H - 0.7;
  const shutter = new THREE.Mesh(new THREE.BoxGeometry(W - 2.6, shutterH, 0.05), shutterM);
  shutter.position.set(0, shutterH / 2, BACK - 0.05); shutter.receiveShadow = true; scene.add(shutter);
  // the patch panel on the shutter's left pier
  const panel = new THREE.Mesh(new RoundedBoxGeometry(1.0, 0.5, 0.1, 2, 0.02), new THREE.MeshStandardMaterial({ color: 0x202022, metalness: 0.6, roughness: 0.4 }));
  panel.position.set(-W / 2 + 0.65, 1.9, BACK + 0.06); scene.add(panel);
  const panelLabel = new THREE.Mesh(new THREE.PlaneGeometry(0.8, 0.12), new THREE.MeshBasicMaterial({ map: labelTexture('PATCH  1 2 3 4 5', { fg: '#111', font: '60px "Permanent Marker", sans-serif', w: 768, h: 112 }) }));
  panelLabel.position.set(panel.position.x, 2.2, BACK + 0.115); scene.add(panelLabel);

  // the outside: a packed floor under strobes, lower than the stage --------------------------------------------------
  const outside = new THREE.Group(); scene.add(outside);
  const pit = new THREE.Mesh(new THREE.PlaneGeometry(40, 30), new THREE.MeshStandardMaterial({ color: 0x0b0a0c, roughness: 0.4, metalness: 0.4 }));
  pit.rotation.x = -Math.PI / 2; pit.position.set(0, -0.9, -17); outside.add(pit);
  const crowdN = 340;
  const body = new THREE.CapsuleGeometry(0.2, 0.75, 4, 10);
  const crowdM = new THREE.MeshStandardMaterial({ color: 0x151317, roughness: 0.8 });
  const crowd = new THREE.InstancedMesh(body, crowdM, crowdN);
  const heads = new THREE.InstancedMesh(new THREE.SphereGeometry(0.14, 12, 10), crowdM, crowdN);
  const phones = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.08, 0.14), new THREE.MeshBasicMaterial({ color: 0xdfe9ff }), crowdN);
  const people = [];
  let seed = 11; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < crowdN; i++) {
    const x = (rnd() - 0.5) * 16, z = -3.2 - rnd() * 16;
    people.push({ x, z, ph: rnd() * Math.PI * 2, amp: 0.08 + rnd() * 0.16, phone: rnd() < 0.18, arms: rnd() < 0.35 });
  }
  outside.add(crowd, heads, phones);
  // the crowd in front of the stage: the walk in goes through it, along an aisle that drifts left toward the front
  const aisleX = (z) => -1.6 + (z - 1.8) * 0.38 + 0.25 * Math.sin(z * 1.7);
  const frontN = 150, front = [];
  const frontM = new THREE.MeshStandardMaterial({ color: 0x0d0b0e, roughness: 0.9 });
  const frontBody = new THREE.InstancedMesh(body, frontM, frontN), frontHead = new THREE.InstancedMesh(new THREE.SphereGeometry(0.14, 12, 10), frontM, frontN);
  const frontPhone = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.08, 0.14), new THREE.MeshBasicMaterial({ color: 0xdfe9ff }), frontN);
  for (let tries = 0; front.length < frontN && tries < 4000; tries++) {
    const x = (rnd() - 0.5) * 10, z = 2.0 + rnd() * 6.2;
    if (Math.abs(x - aisleX(z)) < 0.5) continue;
    if (front.some((q) => Math.hypot(q.x - x, q.z - z) < 0.42)) continue;
    front.push({ x, z, s: 0.9 + rnd() * 0.22, ph: rnd() * Math.PI * 2, amp: 0.05 + rnd() * 0.1, phone: rnd() < 0.15, lean: 0 });
  }
  frontBody.count = frontHead.count = frontPhone.count = front.length;
  for (const m of [frontBody, frontHead]) m.castShadow = true;
  scene.add(frontBody, frontHead, frontPhone);
  const stageGlow = new THREE.PointLight(0xffa860, 7, 9, 1.4); stageGlow.position.set(0, 1.8, 1.0); scene.add(stageGlow);
  // footlights along the stage's front edge: the instruments read from the floor
  for (const fx of [-2.6, 0.3, 3.0]) {
    const fl = new THREE.SpotLight(0xffc890, 9, 5, 0.9, 0.7, 1.5); fl.position.set(fx, 0.42, 0.95); fl.target.position.set(fx * 1.05, 1.3, -0.7);
    const can = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.08, 0.1, 12), new THREE.MeshStandardMaterial({ color: 0x111111, emissive: 0xffb070, emissiveIntensity: 0.6 }));
    can.position.set(fx, 0.41, 0.97); can.rotation.x = 0.6; scene.add(fl, fl.target, can);
  }
  const strobes = [];
  for (let i = 0; i < 6; i++) {
    const sp = new THREE.SpotLight(i % 2 ? 0xffffff : 0xff2b1a, 0, 30, 0.35, 0.6, 1.2);
    sp.position.set(-7 + i * 2.8, 6, -14); sp.target.position.set(-3 + i * 1.2, -0.9, -6);
    outside.add(sp, sp.target); strobes.push(sp);
  }
  const beams = [];
  const beamG = new THREE.ConeGeometry(1.6, 9, 24, 1, true); beamG.translate(0, -4.5, 0);
  for (let i = 0; i < 6; i++) {
    const m = new THREE.MeshBasicMaterial({ color: i % 2 ? 0xffffff : 0xff3b1f, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
    const b = new THREE.Mesh(beamG, m); b.position.set(-7 + i * 2.8, 6, -14); b.lookAt(-3 + i * 1.2, -0.9, -6); b.rotateX(-Math.PI / 2);
    outside.add(b); beams.push(m);
  }

  // lights inside -------------------------------------------------------------------------------------------------------
  const ambient = new THREE.HemisphereLight(0x3a2c2a, 0x0a0808, 0.55); scene.add(ambient);
  const key = new THREE.SpotLight(C.tungsten, 26, 12, 0.75, 0.5, 1.4);
  key.position.set(1.2, 3.9, 2.0); key.target.position.set(0, 0.8, -0.4); key.castShadow = true; key.shadow.mapSize.set(1024, 1024); key.shadow.bias = -0.0004;
  scene.add(key, key.target);
  const bulbs = [], bulbAt = [];
  for (const [x, z] of [[-2.6, -0.2], [0.2, 0.6], [2.8, -0.4]]) {
    const cord = new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.004, 1.2, 6), new THREE.MeshBasicMaterial({ color: 0x111111 })); cord.position.set(x, H - 0.6, z); scene.add(cord);
    const bm = new THREE.MeshStandardMaterial({ color: 0xffe0b0, emissive: 0xffa040, emissiveIntensity: 2 });
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.05, 16, 12), bm); bulb.position.set(x, H - 1.25, z); scene.add(bulb); bulbAt.push(bulb.position.clone());
    const pl = new THREE.PointLight(C.tungsten, 3.2, 5.5, 1.6); pl.position.copy(bulb.position); scene.add(pl);
    bulbs.push({ m: bm, l: pl });
  }
  const neonM = new THREE.MeshStandardMaterial({ color: 0x0a2008, emissive: C.neon, emissiveIntensity: 1.2 });
  const neon = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 2.6, 12), neonM); neon.rotation.z = Math.PI / 2; neon.position.set(0, 3.35, BACK + 0.05); scene.add(neon);
  const neonL = new THREE.PointLight(C.neon, 2.0, 6, 1.5); neonL.position.set(0, 3.2, BACK + 0.4); scene.add(neonL);
  const emergency = new THREE.PointLight(C.emergency, 1.4, 9, 1.4); emergency.position.set(W / 2 - 0.4, 3.4, 2.6); scene.add(emergency);
  const emM = new THREE.MeshStandardMaterial({ color: 0x220000, emissive: C.emergency, emissiveIntensity: 2.2 });
  const emBox = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.12, 0.08), emM); emBox.position.set(W / 2 - 0.05, 3.4, 2.6); scene.add(emBox);
  const wash = new THREE.PointLight(0xff3060, 0, 12, 1.2); wash.position.set(0, 2.6, -1.2); scene.add(wash);

  // instruments -----------------------------------------------------------------------------------------------------------
  const STAGE_Y = 0.36;
  const inst = {
    bass: makeBass(), pads: makePads(), mic: makeMic(), keys: makeKeys(), decks: makeDecks(),
  };
  const spots = {
    bass: { p: V(-2.5, STAGE_Y + 1.0, -0.42), ry: 0.28 },
    pads: { p: V(-1.0, STAGE_Y + 0.92, -0.3), ry: 0.1 },
    mic: { p: V(0.35, STAGE_Y + 1.32, 0.35), ry: 0 },
    keys: { p: V(1.55, STAGE_Y + 0.86, -0.35), ry: -0.12 },
    decks: { p: V(3.0, STAGE_Y + 0.92, -0.75), ry: -0.35 },
  };
  for (const [n, s] of Object.entries(spots)) {
    const I = inst[n]; I.group.position.copy(s.p); I.group.rotation.y = s.ry; scene.add(I.group);
    I.group.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  }

  // cables: from the patch panel, down the wall, across the stage, up to each jack ----------------------------------
  scene.updateMatrixWorld(true);
  const cableM = new THREE.MeshStandardMaterial({ color: 0x0d0d0f, roughness: 0.45, metalness: 0.2 });
  const order = ['bass', 'pads', 'mic', 'keys', 'decks'];
  order.forEach((n, i) => {
    const I = inst[n];
    const jack = I.jack.node.getWorldPosition(V());
    const out = V(1, 0, 0).applyQuaternion(I.jack.node.getWorldQuaternion(new THREE.Quaternion())).multiplyScalar(-1);
    const dirOut = V(0, 0, 1).applyQuaternion(I.jack.node.getWorldQuaternion(new THREE.Quaternion()));
    const start = V(panel.position.x - 0.36 + i * 0.18, 1.72, BACK + 0.12);
    const floorY = STAGE_Y + 0.012;
    const foot = V(jack.x + dirOut.x * 0.5 + (i - 2) * 0.05, floorY, jack.z + 0.55 + dirOut.z * 0.3);
    const pts = [
      start,
      V(start.x + 0.05, 0.9, BACK + 0.16),
      V(start.x + 0.25, floorY, BACK + 0.5),
      V((start.x + foot.x) / 2, floorY, (BACK + 0.6 + foot.z) / 2 + 0.2 * Math.sin(i * 2)),
      V(foot.x, floorY, foot.z),
      V(foot.x * 0.6 + jack.x * 0.4 + dirOut.x * 0.25, floorY + 0.06, foot.z * 0.55 + jack.z * 0.45 + dirOut.z * 0.25),
      V(jack.x + dirOut.x * 0.32, jack.y - 0.35, jack.z + dirOut.z * 0.32 + 0.05),
      V(jack.x + dirOut.x * 0.11, jack.y - 0.02, jack.z + dirOut.z * 0.11),
      jack.clone().add(dirOut.clone().multiplyScalar(0.06)),
    ];
    void out;
    const curve = new THREE.CatmullRomCurve3(pts, false, 'centripetal', 0.5);
    const tube = new THREE.Mesh(new THREE.TubeGeometry(curve, 220, 0.011, 8, false), cableM);
    tube.castShadow = true; scene.add(tube);
    const len = curve.getLength();
    I.cable = { curve, len, runFrom: Math.max(0, 1 - 2.7 / len) };
    I.jackWorld = jack;
  });

  // the band, and the light that falls on them: a rim from behind the stage in the colour of the chord (always on, so
  // their outlines read against the back wall), a white strobe that cracks on the snare when the shutter is up, and a
  // warm face light from the front that breathes with the kick ------------------------------------------------------
  const band = createBand({ scene, inst, spots, stageY: STAGE_Y });
  // the cue, the way a rhythm game shows it: on the very pad, chord, string, mic or platter the player will hit, a fixed
  // outline marks the spot and a ring closes onto it over the last two beats; ring meets outline = press now
  const ringG = new THREE.RingGeometry(0.86, 1, 56), goalG = new THREE.RingGeometry(0.93, 1, 56), cues = [];
  for (let i = 0; i < 6; i++) {
    const ring = new THREE.Mesh(ringG, new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, depthTest: false, depthWrite: false, blending: THREE.AdditiveBlending }));
    const dot = new THREE.Sprite(new THREE.SpriteMaterial({ color: 0xffffff, transparent: true, depthTest: false, depthWrite: false, blending: THREE.AdditiveBlending }));
    const goal = new THREE.Mesh(goalG, new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, depthTest: false, depthWrite: false, blending: THREE.AdditiveBlending }));
    ring.renderOrder = dot.renderOrder = goal.renderOrder = 20; ring.visible = dot.visible = goal.visible = false; scene.add(ring, dot, goal); cues.push({ ring, dot, goal });
  }
  const rim = new THREE.SpotLight(0xff3060, 0, 9, 0.9, 0.6, 1.3); rim.position.set(0, 3.3, -2.3); rim.target.position.set(0.3, 1.2, -0.2); scene.add(rim, rim.target);
  const bandStrobe = new THREE.SpotLight(0xffffff, 0, 10, 0.85, 0.35, 1.2); bandStrobe.position.set(-0.6, 3.6, 0.6); bandStrobe.target.position.set(0.3, 1.1, -0.4); scene.add(bandStrobe, bandStrobe.target);
  const faces = new THREE.SpotLight(0xffb27a, 0, 7, 0.75, 0.7, 1.4); faces.position.set(0.2, 2.2, 2.6); faces.target.position.set(0.3, 1.45, -0.5); scene.add(faces, faces.target);

  // pulses: a light travelling the last metres of a cable, landing in the jack on its press -------------------------
  const pulseG = new THREE.SphereGeometry(0.03, 16, 12);
  const glowT = glowTexture();
  const pool = [];
  for (let i = 0; i < 24; i++) {
    const m = new THREE.MeshBasicMaterial({ color: C.pulse });
    const s = new THREE.Mesh(pulseG, m);
    const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowT, color: C.jack, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
    halo.scale.setScalar(0.16); s.add(halo);
    const trail = [];
    for (let k = 0; k < 5; k++) { const tm = new THREE.Mesh(pulseG, new THREE.MeshBasicMaterial({ color: C.jack, transparent: true, opacity: 0.5 - k * 0.09 })); tm.scale.setScalar(0.8 - k * 0.13); scene.add(tm); trail.push(tm); }
    s.visible = false; scene.add(s);
    pool.push({ s, m, halo, trail, fall: null });
  }

  // sparks for hits and misses -------------------------------------------------------------------------------------------
  const sparkN = 400;
  const sparkPos = new Float32Array(sparkN * 3), sparkCol = new Float32Array(sparkN * 3);
  const sparkG = new THREE.BufferGeometry(); sparkG.setAttribute('position', new THREE.BufferAttribute(sparkPos, 3)); sparkG.setAttribute('color', new THREE.BufferAttribute(sparkCol, 3));
  const sparks = new THREE.Points(sparkG, new THREE.PointsMaterial({ size: 0.022, vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, map: glowT }));
  sparks.frustumCulled = false; scene.add(sparks);
  const sparkState = Array.from({ length: sparkN }, () => ({ life: 0, v: V(), c: new THREE.Color() }));
  let sparkHead = 0;
  function burst(at, color, n, speed) {
    const c = new THREE.Color(color);
    for (let i = 0; i < n; i++) {
      const s = sparkState[sparkHead]; const j = sparkHead * 3; sparkHead = (sparkHead + 1) % sparkN;
      s.life = 0.35 + Math.random() * 0.35;
      s.v.set(Math.random() - 0.5, Math.random() * 0.9 - 0.1, Math.random() - 0.5).normalize().multiplyScalar(speed * (0.4 + Math.random()));
      sparkPos[j] = at.x; sparkPos[j + 1] = at.y; sparkPos[j + 2] = at.z; s.c.copy(c);
    }
  }

  // post ----------------------------------------------------------------------------------------------------------------
  const composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));
  const bloom = new UnrealBloomPass(new THREE.Vector2(512, 512), 0.55, 0.5, 0.82); composer.addPass(bloom);
  const grain = new ShaderPass({
    uniforms: { tDiffuse: { value: null }, uTime: { value: 0 }, uRed: { value: 0 }, uAmount: { value: 0.055 } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
    fragmentShader: `uniform sampler2D tDiffuse; uniform float uTime; uniform float uRed; uniform float uAmount; varying vec2 vUv;
      float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898,78.233))+uTime*7.0)*43758.5453); }
      void main(){ vec4 c=texture2D(tDiffuse,vUv); float n=h(vUv*vec2(1280.0,720.0))-0.5; c.rgb+=n*uAmount;
        vec2 d=vUv-0.5; float v=smoothstep(0.85,0.25,length(d*vec2(0.9,1.1))); c.rgb*=mix(0.62,1.0,v);
        float e=smoothstep(0.32,0.62,length(d)); c.rgb=mix(c.rgb, vec3(0.9,0.05,0.02), e*uRed*0.55);
        gl_FragColor=c; }`,
  });
  composer.addPass(grain);
  composer.addPass(new OutputPass());

  // camera director -----------------------------------------------------------------------------------------------------
  const cam = { from: null, to: null, t0: 0, dur: 0.45, kick: 0, shake: 0, fovPunch: 0, fov: 46 };
  let lastMusic = {};
  function framing(kind, I, k, aspect) {
    const f = I.group.localToWorld(I.focus.clone());
    const j = I.jackWorld;
    const mid = f.clone().lerp(j, 0.45);
    const portrait = aspect < 1;
    const far = (portrait ? 1.25 : 0.95) * (0.9 + I.size);
    const side = Math.sign(j.x - f.x) || 1;
    const drift = (k - 0.5) * 0.12;
    switch (kind) {
      case 'close': return { pos: V(mid.x + 0.15 * side + drift, mid.y + 0.45 * far, mid.z + 1.0 * far), look: mid.clone().add(V(0, -0.06, 0)) };
      case 'side': return { pos: V(j.x + side * 1.05 * far, j.y + 0.2 * far, j.z + 0.55 * far + drift), look: mid.clone().add(V(0, -0.1, 0)) };
      case 'low': return { pos: V(mid.x - 0.4 * side + drift, STAGE_Y + 0.25, mid.z + 1.25 * far), look: mid.clone().add(V(0, 0.08, 0)) };
      case 'top': return topShot(I, f, j, aspect, drift);
      case 'over': case 'hero': return playerShot(kind, I, f, portrait, drift);
      case 'rise': { const u = ease(clamp01(k)); return { pos: V(mid.x * (1 - u), mid.y + 0.5 + u * 3.0, mid.z + 1.3 - u * 0.3), look: V(mid.x * (1 - u), STAGE_Y + 0.2, mid.z - u * 0.9) }; }
      case 'drop': { const u = ease(clamp01(k * 1.6)); return { pos: V(mid.x + 0.6 - u * 0.3, mid.y + 0.75 + u * 0.25, mid.z + 1.6 + u * 0.7), look: V(mid.x * 0.8, mid.y - 0.05, mid.z - 1.4 - u * 1.2) }; }
      case 'enter': {
        // walk in through the crowd at head height, a step on every beat, then stand at the front and look along the stage
        const bp = lastMusic.beatPhase || 0, w = clamp01((k - 0.42) / 0.36), r = clamp01((k - 0.78) / 0.22); // stand at the back, walk the aisle, then the front
        const z = 7.7 - 5.9 * (0.65 * w + 0.35 * ease(w)), x = aisleX(z), step = Math.abs(Math.sin(Math.PI * bp));
        const still = 1 - clamp01(w * 4); // at the back you only sway; once walking, a step on every beat
        const look0 = V(x * 0.55 + 0.35 * Math.sin(k * 7) * still, 1.3 - 0.12 * w, -0.6);
        const walk = { pos: V(x + 0.03 * Math.sin(Math.PI * (bp + (lastMusic.beatIndex || 0))), 1.6 - 0.045 * step * (1 - still) - 0.015 * step * still, z), look: look0 };
        if (r <= 0) return { ...walk, fov: 50 };
        // the front: step into the gap between the crowd and the stage, then look along it, bass to decks
        const e = ease(r), px = x + (1.2 - x) * e;
        return { pos: V(px, 1.6 + 0.25 * e, z + (1.3 - z) * Math.min(1, e * 2)), look: V(x * 0.55 + (1.9 - x * 0.55) * e, 1.2 - 0.06 * e, -0.6), fov: 50 + 8 * Math.sin(Math.PI * e) };
      }
      case 'wide': default: return { pos: V(0.4, 2.2, 5.4), look: V(0, 1.0, -1.0) };
    }
  }
  // Each band member's own angles. 'over': over their shoulder, down onto what they play (the bassist instead gets the
  // shot down the neck, the singer the view past her to the crowd). 'hero': in front of them, low, face & hands together.
  function playerShot(kind, I, f, portrait, drift) {
    const A = band.anchor(I.name); if (!A) return { pos: V(0.4, 2.2, 5.4), look: V(0, 1.0, -1.0) };
    const { head: H, fwd: F, right: R } = A, up = V(0, 1, 0), k = portrait ? 1.25 : 1;
    const P = (...terms) => terms.reduce((acc, [v, m]) => acc.add(v.clone().multiplyScalar(m)), H.clone());
    if (kind === 'hero' && I.name === 'decks') // square on, a little above the booth: both players, the mixer & his face
      return { pos: P([F, 1.2 * k], [R, -0.1 + drift], [up, 0.05]), look: H.clone().lerp(f, 0.5), fov: 46 };
    if (kind === 'hero') {
      const side = I.name === 'keys' || I.name === 'decks' ? -1 : 1; // swing toward the middle of the stage
      const tall = I.name === 'bass' || I.name === 'mic';
      const low = tall ? -0.26 : -0.1; // above a flat instrument enough to see its face
      // the look point sits low enough that the face lands under the score tape
      return { pos: P([F, 1.0 * k], [R, (0.42 + drift) * side], [up, low]), look: H.clone().lerp(f, tall ? 0.12 : 0.3).add(V(0, portrait ? 0.08 : 0, 0)), fov: 44 };
    }
    switch (I.name) {
      case 'bass': { const pick = inst.bass.pluckWorld(V()); return { pos: P([R, -0.85 * k], [F, 0.65 * k], [up, -0.3]), look: H.clone().lerp(pick, 0.4), fov: 48 }; }
      case 'decks': return { pos: P([F, 0.35 * k], [R, -1.0 * k], [up, 0.2]), look: H.clone().lerp(f, 0.4), fov: 50 }; // the side of the booth: his profile over the platter
      case 'mic': return { pos: P([F, -0.55 * k], [R, 0.45 + drift], [up, 0.12]), look: P([F, 0.9], [up, -0.1]), fov: 52 }; // past her shoulder to the mic & the crowd
      default: { // beside the shoulder rather than behind the head, so the line of sight clears the body
        const side = I.name === 'keys' ? -1 : 1;
        return { pos: P([F, -0.4 * k], [R, (0.68 + drift * 0.5) * side], [up, 0.8 * k]), look: f.clone(), fov: 50 };
      }
    }
  }
  // The overhead shot: high and steep, far enough that the instrument and its jack sit inside the frame's narrow side
  // with room around them, below the score tape, always under the ceiling, never with a hanging bulb in the way.
  function topShot(I, f, j, aspect, drift) {
    const box = new THREE.Box3().setFromObject(I.group);
    box.min.y = Math.max(box.min.y, f.y - 0.15); // the stand's legs don't count, only the instrument on it
    box.expandByPoint(j);
    const c = box.getCenter(V()), r = box.getSize(V()).length() * 0.5 + 0.08;
    const halfV = THREE.MathUtils.degToRad(46 / 2), halfH = Math.atan(Math.tan(halfV) * aspect);
    const narrow = Math.min(halfH, halfV), fill = aspect < 1 ? 0.9 : 0.8; // share of the narrow half the instrument may take
    const ceiling = H - 0.3, dist = r / (fill * Math.tan(narrow));
    let elev = THREE.MathUtils.degToRad(64); // steep, not straight down: the keys and pads read, the cable runs in from the back
    if (c.y + dist * Math.sin(elev) > ceiling) elev = Math.max(THREE.MathUtils.degToRad(42), Math.asin(Math.min(1, (ceiling - c.y) / dist)));
    // swing around the instrument (never slide off it) to the nearest angle with no hanging bulb near the line of sight
    const lean = 0.12 * Math.sign(j.x - c.x || 1) + drift * 0.1;
    const at = (yaw) => V(c.x + dist * Math.cos(elev) * Math.sin(yaw), c.y + dist * Math.sin(elev), c.z + dist * Math.cos(elev) * Math.cos(yaw));
    const clear = (p) => Math.min(...bulbAt.map((b) => new THREE.Line3(p, c).closestPointToPoint(b, true, V()).distanceTo(b)));
    let pos = at(lean), best = clear(pos);
    for (const d of [0.2, -0.2, 0.38, -0.38]) { if (best >= 0.55) break; const p = at(lean + d), k = clear(p); if (k > best + 0.05) { pos = p; best = k; } }
    // aim a little above the instrument so it sits in the frame's lower part, clear of the score tape
    const fwd = c.clone().sub(pos).normalize(), right = V().crossVectors(fwd, V(0, 1, 0)).normalize(), up = V().crossVectors(right, fwd);
    const look = c.clone().add(up.multiplyScalar(pos.distanceTo(c) * Math.tan(halfV) * 0.2));
    return { pos, look };
  }
  // whatever the angle, the spot the player strikes stays in the frame, below the score tape: if it falls outside,
  // the aim swings toward it until it is inside
  const probe = new THREE.PerspectiveCamera();
  function keepCue(want, I, kind) {
    if (!I.cueWorld || kind === 'enter' || kind === 'rise' || kind === 'drop' || kind === 'wide') return want;
    const spot = I.cueWorld({}, V());
    probe.fov = want.fov || 46; probe.aspect = camera.aspect; probe.updateProjectionMatrix();
    for (let i = 0; i < 12; i++) {
      probe.position.copy(want.pos); probe.lookAt(want.look); probe.updateMatrixWorld();
      const n = spot.clone().project(probe);
      if (n.z < 1 && Math.abs(n.x) < 0.7 && n.y > -0.62 && n.y < 0.45) break;
      want.look.lerp(spot, 0.2); // turn toward it, and step back a little so it fits
      want.pos.add(want.pos.clone().sub(spot).setY(0).normalize().multiplyScalar(0.06));
    }
    return want;
  }
  function placeCamera(kind, I, k, now) {
    const want = keepCue(framing(kind, I, k, camera.aspect), I, kind);
    if (!cam.to || cam.kind !== kind || cam.inst !== I.name) {
      cam.from = cam.to ? { pos: camera.position.clone(), look: cam.look.clone() } : null;
      cam.t0 = now; cam.kind = kind; cam.inst = I.name;
    }
    cam.to = want;
    const u = cam.from ? ease(clamp01((now - cam.t0) / cam.dur)) : 1;
    const pos = cam.from ? cam.from.pos.clone().lerp(want.pos, u) : want.pos.clone();
    const look = cam.from ? cam.from.look.clone().lerp(want.look, u) : want.look.clone();
    if (cam.shake > 0) { pos.x += (Math.random() - 0.5) * cam.shake; pos.y += (Math.random() - 0.5) * cam.shake; }
    camera.position.copy(pos); cam.look = look; camera.lookAt(look);
    cam.fov += ((want.fov || 46) - cam.fov) * (cam.from ? u : 1);
    camera.fov = cam.fov * (1 - cam.fovPunch); camera.updateProjectionMatrix();
  }

  // ---------------------------------------------------------------------------------------------------------------------
  const state = { open: 0, openTarget: 0, streak: 0, dark: 0, hue: 0, outcomes: new Map() };
  function resize() {
    const w = canvas.clientWidth || window.innerWidth, h = canvas.clientHeight || window.innerHeight;
    renderer.setSize(w, h, false); composer.setSize(w, h);
    camera.aspect = w / h; camera.updateProjectionMatrix();
  }
  resize(); window.addEventListener('resize', resize);

  const dummy = new THREE.Object3D();
  const red = new THREE.Color(C.miss), jackCol = new THREE.Color(C.jack), white = new THREE.Color(C.pulse);

  return {
    THREE, renderer, scene, camera, inst,
    resize,
    jackScreen(name) { const p = inst[name].jackWorld.clone().project(camera); return { x: (p.x + 1) / 2, y: (1 - p.y) / 2 }; },
    hit(target, grade, name) {
      const I = inst[name]; const power = grade === 'perfect' ? 1 : grade === 'good' ? 0.72 : 0.45;
      I.hit(target, grade, power); band.hit(name, target, grade, power);
      I.jack.lamp.emissive.copy(jackCol); I.jack.lamp.emissiveIntensity = 5 * power;
      burst(I.jackWorld, grade === 'perfect' ? 0xfff0c0 : grade === 'good' ? C.jack : 0xb08a60, Math.round(40 * power), 1.6 * power);
      state.outcomes.set(target?.id, 'hit');
      if (grade === 'perfect') cam.fovPunch = 0.045; else if (grade === 'good') cam.fovPunch = 0.028;
    },
    miss(target, name) {
      const I = inst[name]; band.miss(name);
      I.jack.lamp.emissive.copy(red); I.jack.lamp.emissiveIntensity = 4;
      burst(I.jackWorld, C.miss, 14, 0.5);
      state.outcomes.set(target?.id, 'miss');
      cam.shake = 0.035;
    },
    empty(name) { const I = inst[name]; I.hit(null, 'ok', 0.25); burst(I.jackWorld, 0x885533, 5, 0.3); },
    setStreak(n) { state.streak = n; },
    reset() { state.outcomes.clear(); state.streak = 0; band.reset(); },
    // frame: t (song seconds), dt (seconds), music (levels), plan (current shot), targets in view
    frame({ t, dt, now, music, shot, shotK, inView, health, frozen }) {
      lastMusic = music;
      if (!frozen) {
        // the music moves the room
        const sec = music.section;
        state.openTarget = sec === 'drop' || sec === 'chorus' ? 1 : 0;
        state.open += (state.openTarget - state.open) * Math.min(1, dt * (state.openTarget ? 2.2 : 0.8));
        shutter.position.y = shutterH / 2 + state.open * (shutterH - 0.1);
        outside.visible = state.open > 0.02;
        const dark = sec === 'breakdown' ? 0.7 : sec === 'build' ? 0.35 : sec === 'outro' ? 0.6 : 0;
        state.dark += (dark - state.dark) * Math.min(1, dt * 1.5);
        const life = 1 - state.dark;
        key.intensity = 24 * life + 12 * music.kick * life;
        for (const b of bulbs) { b.l.intensity = (2.4 + 2.4 * music.kick) * (0.35 + 0.65 * life); b.m.emissiveIntensity = 1.2 + 2 * music.kick; }
        const streakGlow = Math.min(1, state.streak / 30);
        neonM.emissiveIntensity = 0.6 + 1.8 * streakGlow + 0.8 * music.hat; neonL.intensity = 1 + 3 * streakGlow;
        emergency.intensity = 1 + (sec === 'build' ? 2.5 * (0.5 + 0.5 * Math.sin(now * 6)) : 0);
        state.hue += ((music.chordHue ?? state.hue) - state.hue) * Math.min(1, dt * 2);
        wash.color.setHSL(state.hue, 0.8, 0.5); wash.intensity = (1.2 + 3 * music.kick) * state.open + 0.6 * streakGlow;
        strobes.forEach((s, i) => { s.intensity = state.open * (i % 2 ? 60 * music.kick : 30 + 50 * music.snare); });
        beams.forEach((m, i) => { m.opacity = state.open * (0.05 + (i % 2 ? 0.12 * music.kick : 0.08 * music.hat)); });
        crowdM.color.setRGB(0.06 + 0.05 * music.kick * state.open, 0.05, 0.07);
        for (let i = 0; i < people.length; i++) {
          const p = people[i];
          const bounce = Math.abs(Math.sin(music.beatPhase * Math.PI + p.ph * 0.15)) * p.amp * (0.4 + music.energy) * (0.3 + 0.7 * state.open);
          dummy.position.set(p.x, -0.9 + 0.58 + bounce, p.z); dummy.rotation.set(0, 0, Math.sin(now + p.ph) * 0.05); dummy.updateMatrix();
          crowd.setMatrixAt(i, dummy.matrix);
          dummy.position.y += 0.6; dummy.updateMatrix(); heads.setMatrixAt(i, dummy.matrix);
          if (p.phone) { dummy.position.set(p.x + 0.12, -0.9 + 1.55 + bounce + (p.arms ? 0.25 : 0), p.z + 0.15); dummy.rotation.set(0, 0, 0); dummy.updateMatrix(); }
          else { dummy.position.set(0, -50, 0); dummy.updateMatrix(); }
          phones.setMatrixAt(i, dummy.matrix);
        }
        crowd.instanceMatrix.needsUpdate = heads.instanceMatrix.needsUpdate = phones.instanceMatrix.needsUpdate = true;
        const cx = camera.position.x, cz = camera.position.z, entering = shot.kind === 'enter';
        for (let i = 0; i < front.length; i++) {
          const p = front[i];
          const near = entering ? Math.exp(-((p.z - cz) ** 2) / 0.6) : 0; // people step aside as you pass
          p.lean += ((Math.sign(p.x - cx) || 1) * 0.22 * near - p.lean) * Math.min(1, dt * 4);
          const bounce = Math.abs(Math.sin(music.beatPhase * Math.PI + p.ph * 0.15)) * p.amp * (0.5 + music.energy) + 0.04 * music.kick;
          dummy.scale.setScalar(p.s);
          dummy.position.set(p.x + p.lean, 0.58 * p.s + bounce, p.z); dummy.rotation.set(0, Math.sin(now * 0.7 + p.ph) * 0.3, p.lean * 0.4); dummy.updateMatrix();
          frontBody.setMatrixAt(i, dummy.matrix);
          dummy.position.y += 0.6 * p.s; dummy.updateMatrix(); frontHead.setMatrixAt(i, dummy.matrix);
          if (p.phone) { dummy.position.set(p.x + p.lean + 0.1, 1.62 * p.s + bounce + 0.2, p.z - 0.12); dummy.rotation.set(0, Math.PI, 0); dummy.updateMatrix(); }
          else { dummy.position.set(0, -50, 0); dummy.updateMatrix(); }
          frontPhone.setMatrixAt(i, dummy.matrix);
        }
        dummy.scale.setScalar(1);
        frontBody.instanceMatrix.needsUpdate = frontHead.instanceMatrix.needsUpdate = frontPhone.instanceMatrix.needsUpdate = true;
        stageGlow.intensity = 5 + 6 * music.kick;
        rim.color.setHSL(state.hue, 0.85, 0.55); rim.intensity = (cam.kind === 'over' ? 0.25 : 1) * ((6 + 10 * music.kick) * (0.45 + 0.55 * life) + 8 * state.open + 4 * streakGlow); // softer when the camera stands behind the band, looking into it
        bandStrobe.intensity = state.open * (music.snare > 0.6 ? 70 * music.snare : 0) + (sec === 'build' ? 25 * music.hat : 0);
        faces.intensity = (3 + 2 * music.kick) * (0.35 + 0.65 * life);
        band.update(dt, now, music, inView, state.outcomes, state.streak);
        for (const I of Object.values(inst)) {
          I.idle(dt, music);
          const L = I.jack.lamp; L.emissiveIntensity = Math.max(0.6, L.emissiveIntensity - dt * 9);
          if (L.emissiveIntensity <= 0.61) L.emissive.copy(jackCol);
        }
        // sparks
        for (let i = 0; i < sparkN; i++) {
          const s = sparkState[i], j = i * 3;
          if (s.life > 0) { s.life -= dt; s.v.y -= dt * 2.5; sparkPos[j] += s.v.x * dt; sparkPos[j + 1] += s.v.y * dt; sparkPos[j + 2] += s.v.z * dt; const a = Math.max(0, s.life * 2.2); sparkCol[j] = s.c.r * a; sparkCol[j + 1] = s.c.g * a; sparkCol[j + 2] = s.c.b * a; }
          else { sparkCol[j] = sparkCol[j + 1] = sparkCol[j + 2] = 0; }
        }
        sparkG.attributes.position.needsUpdate = sparkG.attributes.color.needsUpdate = true;
        cam.shake = Math.max(0, cam.shake - dt * 0.25);
        cam.fovPunch = Math.max(0, cam.fovPunch - dt * 0.25);
        grain.uniforms.uTime.value = now;
        grain.uniforms.uRed.value = health < 0.3 ? 0.5 + 0.5 * Math.sin(music.beatPhase * Math.PI * 2) : 0;
      }

      // pulses
      let used = 0;
      for (const a of inView) {
        const I = inst[a.target.inst || shot.inst];
        if (!I?.cable || used >= pool.length) continue;
        const P = pool[used++];
        const outcome = state.outcomes.get(a.target.id);
        if (outcome === 'hit') { P.s.visible = false; P.trail.forEach((x) => (x.visible = false)); continue; }
        const { curve, runFrom } = I.cable;
        const u = Math.max(0, Math.min(1, a.u));
        const at = curve.getPointAt(runFrom + (1 - runFrom) * u);
        const dead = outcome === 'miss';
        if (dead) { const f = Math.max(0, a.dt - 0.15); at.y -= 1.6 * f * f + 0.4 * f; at.x += 0.2 * f; P.m.color.copy(red); P.halo.material.color.copy(red); }
        else { P.m.color.copy(white); P.halo.material.color.copy(jackCol); }
        P.s.position.copy(at); P.s.visible = true;
        const big = (a.target.big ? 1.35 : 1) * Math.min(2.2, Math.max(1, camera.position.distanceTo(at) / 1.6));
        P.s.scale.setScalar(big * (0.8 + 0.5 * u));
        P.halo.scale.setScalar((0.1 + 0.1 * u * u) * big);
        P.trail.forEach((x, k) => {
          const uu = Math.max(0, u - (k + 1) * 0.022);
          x.position.copy(curve.getPointAt(runFrom + (1 - runFrom) * uu)); x.visible = !dead && uu > 0; x.material.color.copy(jackCol); x.scale.setScalar((0.8 - k * 0.13) * big);
        });
      }
      for (let i = used; i < pool.length; i++) { pool[i].s.visible = false; pool[i].trail.forEach((x) => (x.visible = false)); }

      placeCamera(shot.kind, inst[shot.inst] || inst.pads, shotK, now);

      // the cues, once the camera has moved, so the rings face it. Only each player's NEXT note shows, so one ring is ever
      // closing on a spot: it appears two beats out, ticks on the beat between, and meets the outline on the press
      let nc = 0; const cued = new Set();
      for (const a of inView) {
        const I = inst[a.target.inst || shot.inst];
        if (!I?.cueWorld || nc >= cues.length) continue;
        const outcome = state.outcomes.get(a.target.id);
        if (outcome === 'hit' || a.u < 0) continue;
        const dead = outcome === 'miss', late = Math.max(0, a.dt);
        if (dead && late > 0.35) continue;
        if (!dead && cued.has(I.name)) continue;
        if (!dead) cued.add(I.name);
        const C2 = cues[nc++], at = I.cueWorld(a.target, V());
        if (!C2.dot.material.map) { C2.dot.material.map = glowT; C2.dot.material.needsUpdate = true; }
        const u = Math.min(1, a.u), v = clamp01((u - 0.5) / 0.5); // v: the last two beats, 0 → 1
        const scale = Math.min(2.2, Math.max(1, camera.position.distanceTo(at) / 1.6)) * (a.target.big ? 1.25 : 1);
        const R = 0.05 * scale * (I.cueSize || 1), grow = 2.2, beat = v * 2, tick = Math.exp(-(beat - Math.floor(beat)) * 9) * (v < 0.999 ? 1 : 0);
        const now2 = v >= 0.97, fade = dead ? 1 - late / 0.35 : 1;
        const col = dead ? red : now2 ? white : jackCol;
        for (const m of [C2.ring, C2.goal]) { m.position.copy(at); m.quaternion.copy(camera.quaternion); }
        C2.goal.scale.setScalar(R * (now2 ? 1.12 : 1)); C2.goal.material.color.copy(dead ? red : white);
        C2.goal.material.opacity = clamp01(u * 2.5) * (now2 ? 1 : 0.5) * fade;
        C2.ring.scale.setScalar(R * (1 + grow * (1 - v)) * (1 + 0.1 * tick));
        C2.ring.material.color.copy(col); C2.ring.material.opacity = (v > 0 ? clamp01(v * 4) : 0) * (0.7 + 0.3 * tick) * fade;
        C2.dot.position.copy(at); C2.dot.scale.setScalar(R * (1.2 + 1.2 * v * v + (now2 ? 1.6 : 0)));
        C2.dot.material.color.copy(col); C2.dot.material.opacity = clamp01(u * 2) * (0.35 + 0.65 * v) * fade;
        C2.ring.visible = C2.dot.visible = C2.goal.visible = true;
      }
      for (let i = nc; i < cues.length; i++) cues[i].ring.visible = cues[i].dot.visible = cues[i].goal.visible = false;
      composer.render();
    },
  };
}

function rugTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 512; const g = c.getContext('2d');
  g.fillStyle = '#4a2e26'; g.fillRect(0, 0, 512, 512); // a worn dark rug: a pale one turns white under the stage lights
  let s = 5; const r = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < 90; i++) {
    g.fillStyle = ['#a8561a', '#151515', '#a8841a'][i % 3];
    g.beginPath(); const x = r() * 512, y = r() * 512, rad = 12 + r() * 30;
    for (let k = 0; k < 9; k++) { const a = (k / 9) * Math.PI * 2, rr = rad * (0.6 + r() * 0.6); g.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr); }
    g.closePath(); g.fill();
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(2, 1); return t;
}

function shutterTexture() {
  const c = document.createElement('canvas'); c.width = 64; c.height = 256; const g = c.getContext('2d');
  for (let y = 0; y < 256; y += 16) {
    const gr = g.createLinearGradient(0, y, 0, y + 16); gr.addColorStop(0, '#d6d2c8'); gr.addColorStop(0.5, '#8d8a82'); gr.addColorStop(1, '#3a3834');
    g.fillStyle = gr; g.fillRect(0, y, 64, 16);
  }
  g.fillStyle = 'rgba(120,60,20,0.25)'; for (let i = 0; i < 30; i++) g.fillRect(Math.random() * 64, Math.random() * 256, 2 + Math.random() * 6, 1 + Math.random() * 3);
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(12, 3); t.colorSpace = THREE.SRGBColorSpace; return t;
}

function glowTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d');
  const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.3, 'rgba(255,255,255,0.5)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}
