// The band: five players built from the character sheets, standing behind their instruments. Their arms reach by
// two-bone IK to the real pads, keys, strings, mic and platter, so what you see them touch is what the game plays:
// a hand winds up as a pulse nears its jack, lands on the pad, key or string your hit sounded, and flinches on a miss.
import * as THREE from 'three';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const UP = V(0, 1, 0), FWD = V(0, 0, 1);
const clamp01 = (v) => Math.max(0, Math.min(1, v));
const std = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.78, ...o });

function canvasTex(size, draw, repeat = [1, 1]) {
  const c = document.createElement('canvas'); c.width = c.height = size;
  draw(c.getContext('2d'), size);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(...repeat);
  return t;
}
const pinstripe = (base, line) => canvasTex(64, (g, s) => { g.fillStyle = base; g.fillRect(0, 0, s, s); g.fillStyle = line; for (let x = 4; x < s; x += 16) g.fillRect(x, 0, 2, s); }, [6, 3]);
const braidTex = () => canvasTex(64, (g, s) => { g.fillStyle = '#1c120c'; g.fillRect(0, 0, s, s); g.strokeStyle = '#3a271a'; g.lineWidth = 3; for (let y = -8; y < s + 8; y += 8) { g.beginPath(); g.moveTo(0, y); g.lineTo(s, y + 8); g.stroke(); } }, [1, 8]);
const tattooTex = (skin) => canvasTex(128, (g, s) => {
  g.fillStyle = skin; g.fillRect(0, 0, s, s); g.strokeStyle = '#2b2622'; g.lineWidth = 2.5;
  let seed = 7; const r = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < 26; i++) { g.beginPath(); const x = r() * s, y = r() * s, rad = 4 + r() * 12; if (i % 3) g.arc(x, y, rad, 0, Math.PI * (1 + r())); else { g.moveTo(x, y); g.bezierCurveTo(x + 10, y - 14, x + 20, y + 14, x + 30, y); } g.stroke(); }
}, [2, 2]);

// a limb segment: a cylinder stretched from a to b, with things riding along it (cuffs, rolled sleeves)
function segment(r0, r1, material) {
  const g = new THREE.Group();
  const mesh = new THREE.Mesh(new THREE.CylinderGeometry(r1, r0, 1, 14), material);
  mesh.castShadow = true; g.add(mesh);
  const rides = [];
  const q = new THREE.Quaternion(), d = V();
  return {
    g, rides,
    ride(obj, frac) { g.add(obj); rides.push({ obj, frac }); return obj; },
    set(a, b) {
      d.subVectors(b, a); const len = Math.max(1e-4, d.length());
      g.position.copy(a); g.quaternion.copy(q.setFromUnitVectors(UP, d.divideScalar(len)));
      mesh.scale.y = len; mesh.position.y = len / 2;
      for (const r of rides) r.obj.position.y = len * r.frac;
    },
  };
}

// two-bone IK: the elbow (or knee) bends toward the pole
function ik(S, T, a, b, pole, E, W) {
  const dir = V().subVectors(T, S); let L = dir.length(); dir.divideScalar(L || 1);
  L = Math.max(Math.abs(a - b) + 1e-3, Math.min(L, a + b - 1e-3));
  const cosA = (a * a + L * L - b * b) / (2 * a * L), sinA = Math.sqrt(Math.max(0, 1 - cosA * cosA));
  const perp = pole.clone().addScaledVector(dir, -pole.dot(dir)).normalize();
  E.copy(S).addScaledVector(dir, a * cosA).addScaledVector(perp, a * sinA);
  W.copy(S).addScaledVector(dir, L);
}

const mesh = (geo, material, at, parent, { scale, rot, shadow = true } = {}) => {
  const m = new THREE.Mesh(geo, material);
  if (at) m.position.copy(at);
  if (scale) m.scale.set(...scale);
  if (rot) m.rotation.set(...rot);
  m.castShadow = shadow; parent.add(m); return m;
};

// ----------------------------------------------------------------------------------------------------------- a person
function person(spec) {
  const s = spec.scale;
  const M = spec.mats;
  const root = new THREE.Group();
  const dims = { torso: 0.53 * s, shoulder: 0.17 * s, upper: 0.29 * s, fore: 0.3 * s, thigh: 0.45 * s, shin: 0.43 * s, hip: 0.095 * s, ankle: 0.085 * s };

  const torso = new THREE.Group(); root.add(torso);
  const chest = mesh(new THREE.CylinderGeometry(0.17 * s, 0.135 * s, dims.torso, 18), M.top, V(0, dims.torso / 2, 0), torso, { scale: [1, 1, 0.62] });
  mesh(new THREE.SphereGeometry(0.14 * s, 18, 10), M.pants, V(0, 0, 0), torso, { scale: [1, 0.62, 0.7] });
  for (const side of [1, -1]) mesh(new THREE.SphereGeometry(0.06 * s, 14, 10), M.sleeve, V(side * dims.shoulder, dims.torso - 0.05 * s, 0), torso);

  const head = new THREE.Group(); root.add(head);
  mesh(new THREE.CylinderGeometry(0.043 * s, 0.05 * s, 0.11 * s, 12), M.skin, V(0, 0.04 * s, 0), head);
  mesh(new THREE.SphereGeometry(0.105 * s, 24, 18), M.skin, V(0, 0.15 * s, 0), head, { scale: [1, 1.1, 1.02] });
  const face = new THREE.Group(); face.position.y = 0.15 * s; face.scale.setScalar(s); head.add(face);
  const white = std(0xf6f2ea, { roughness: 0.4 }), dark = std(0x16100c, { roughness: 0.3 });
  for (const side of [1, -1]) {
    mesh(new THREE.SphereGeometry(0.016, 12, 10), white, V(side * 0.036, -0.005, 0.088), face, { scale: [1, 0.85, 0.6] });
    mesh(new THREE.SphereGeometry(0.009, 10, 8), dark, V(side * 0.036, -0.005, 0.097), face);
    mesh(new THREE.BoxGeometry(0.034, 0.007, 0.01), M.brow || M.hair, V(side * 0.037, 0.022, 0.097), face, { rot: [0, 0, side * -0.12] });
    mesh(new THREE.SphereGeometry(0.022, 10, 8), M.skin, V(side * 0.104, -0.01, -0.005), face, { scale: [0.5, 1, 0.8] });
  }
  mesh(new THREE.SphereGeometry(0.014, 10, 8), M.skin, V(0, -0.03, 0.104), face, { scale: [1, 1.1, 1] });
  const mouth = mesh(new THREE.BoxGeometry(0.036, 0.008, 0.008), M.lips || std(0x4a1d18), V(0, -0.064, 0.094), face);

  const limb = (r0, r1, m) => { const l = segment(r0, r1, m); root.add(l.g); return l; };
  const arms = {}, legs = {};
  for (const side of [1, -1]) {
    const k = side > 0 ? 'L' : 'R';
    const upper = limb(0.052 * s, 0.044 * s, M.sleeve), fore = limb(0.043 * s, 0.036 * s, (side > 0 ? M.foreL : M.foreR) || M.fore || M.sleeve);
    const elbow = mesh(new THREE.SphereGeometry(0.045 * s, 12, 8), M.fore || M.sleeve, null, root);
    const hand = new THREE.Group(); root.add(hand);
    mesh(new THREE.SphereGeometry(1, 14, 10), M.skin, V(0, 0, 0.02 * s), hand, { scale: [0.042 * s, 0.024 * s, 0.058 * s] });
    mesh(new THREE.SphereGeometry(1, 10, 8), M.skin, V(side * 0.03 * s, 0.004, 0.0), hand, { scale: [0.012 * s, 0.012 * s, 0.03 * s], rot: [0, side * 0.6, 0] }); // the thumb
    arms[k] = { upper, fore, elbow, hand, side };
    const thigh = limb(0.072 * s * (spec.wide || 1), 0.058 * s * (spec.wide || 1), M.pants), shin = limb(0.056 * s * (spec.wide || 1), 0.048 * s * (spec.wide || 1), M.pants);
    const knee = mesh(new THREE.SphereGeometry(0.06 * s * (spec.wide || 1), 12, 8), M.pants, null, root);
    const foot = new THREE.Group(); root.add(foot);
    mesh(new THREE.BoxGeometry(0.1 * s, (spec.sole || 0.07) * s, 0.25 * s), M.shoe, V(0, -0.045 * s, 0.05 * s), foot);
    legs[k] = { thigh, shin, knee, foot, side };
  }
  const P = { root, torso, chest, head, face, mouth, arms, legs, dims, s, M };
  spec.dress(P);

  const E = V(), W = V();
  P.pose = (p) => {
    torso.position.copy(p.pelvis); torso.rotation.set(p.lean, p.twist || 0, p.sway || 0); torso.updateMatrix();
    head.position.copy(V(0, dims.torso, 0).applyMatrix4(torso.matrix));
    head.rotation.set(p.lean * 0.4 + (p.nod || 0), (p.twist || 0) * 0.6 + (p.turn || 0), (p.sway || 0) * 0.5 + (p.tilt || 0));
    head.updateMatrix();
    for (const k of ['L', 'R']) {
      const A = arms[k];
      const S = V(A.side * dims.shoulder, dims.torso - 0.05 * s, 0).applyMatrix4(torso.matrix);
      const T = p['hand' + k + 'Head'] ? p['hand' + k + 'Head'].clone().applyMatrix4(head.matrix) : p['hand' + k];
      ik(S, T, dims.upper, dims.fore, V(A.side * 0.55, -0.65, -0.5), E, W);
      A.upper.set(S, E); A.fore.set(E, W); A.elbow.position.copy(E);
      A.hand.position.copy(W); A.hand.quaternion.setFromUnitVectors(FWD, V().subVectors(W, E).normalize());
      const L = legs[k];
      const H = V(L.side * dims.hip, 0, 0).add(p.pelvis);
      const F = V(L.side * (spec.stance || 0.11) * s, dims.ankle, 0.02 * s);
      ik(H, F, dims.thigh, dims.shin, V(L.side * 0.15, 0, 1), E, W);
      L.thigh.set(H, E); L.shin.set(E, W); L.knee.position.copy(E); L.foot.position.copy(W);
    }
  };
  P.hipY = 0.925 * s;
  return P;
}

// ------------------------------------------------------------------------------------------------------- the five looks
function spheresShell(parent, material, { n, r, rad, yMin, yMax, back = 0, seed = 3, cy = 0, openFront = false }) {
  let k = seed; const rnd = () => ((k = (k * 16807) % 2147483647) / 2147483647);
  const geo = new THREE.SphereGeometry(1, 10, 8);
  for (let i = 0; i < n; i++) {
    const a = rnd() * Math.PI * 2, y = yMin + rnd() * (yMax - yMin);
    const z = Math.cos(a), x = Math.sin(a);
    if (z > 0.55 && y > cy - 0.02 && y < cy + 0.09) continue; // keep the face clear
    if (openFront && z > 0.2 && y < cy + 0.09) continue; // long hair falls behind the shoulders, never across the mouth
    const rr = rad * (y < cy ? 1.08 : Math.sqrt(Math.max(0.05, 1 - ((y - cy) / (rad * 1.25)) ** 2)));
    mesh(geo, material, V(x * rr, y, z * rr - back * (y < cy ? 1 : 0)), parent, { scale: [r * (0.8 + rnd() * 0.5), r * (0.8 + rnd() * 0.5), r * (0.8 + rnd() * 0.5)] });
  }
}
const cap = (r, material, thetaLength, parent, at, scale = [1, 1.1, 1.02]) => mesh(new THREE.SphereGeometry(r, 24, 14, 0, Math.PI * 2, 0, thetaLength), material, at, parent, { scale });

const LOOKS = {
  pads: () => {
    const skin = std(0x5b3824, { roughness: 0.6 }), jacket = std(0x6b1626, { roughness: 0.55 }), cream = std(0xe6d8b8, { roughness: 0.6 });
    const hair = std(0x15100c, { roughness: 0.95 }), gold = std(0xd4a640, { metalness: 0.9, roughness: 0.3 });
    return {
      scale: 1.0, wide: 1.2,
      mats: { skin, top: jacket, sleeve: jacket, fore: jacket, pants: std(0x17171a, { roughness: 0.85 }), shoe: std(0xf1efe8, { roughness: 0.6 }), hair, brow: hair },
      dress(P) {
        const s = P.s, t = P.dims.torso;
        mesh(new THREE.CylinderGeometry(0.176 * s, 0.168 * s, 0.13 * s, 18), cream, V(0, t - 0.1 * s, 0), P.torso, { scale: [1, 1, 0.64] }); // the cream yoke
        mesh(new THREE.TorusGeometry(0.06 * s, 0.004 * s, 6, 24), gold, V(0, t - 0.03 * s, 0.04 * s), P.torso, { rot: [1.25, 0, 0] });
        for (const side of [1, -1]) { // cream stripes down the sleeves
          const st = mesh(new THREE.BoxGeometry(0.012 * s, 1, 0.012 * s), cream, V(side * 0.046 * s, 0, 0), P.arms[side > 0 ? 'L' : 'R'].upper.g); P.arms[side > 0 ? 'L' : 'R'].upper.ride(st, 0.5); st.scale.y = 0.27 * s;
          P.arms[side > 0 ? 'L' : 'R'].fore.ride(mesh(new THREE.CylinderGeometry(0.046 * s, 0.046 * s, 0.04 * s, 12), std(0x4a0f1b), null, P.root), 0.92);
        }
        const h = P.head, hy = 0.15 * s;
        cap(0.109 * s, hair, 1.2, h, V(0, hy, 0));
        mesh(new THREE.CylinderGeometry(0.094 * s, 0.1 * s, 0.05 * s, 20), hair, V(0, hy + 0.095 * s, -0.005), h); // the high-top, short & rounded
        mesh(new THREE.SphereGeometry(0.094 * s, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2), hair, V(0, hy + 0.12 * s, -0.005), h, { scale: [1, 0.45, 1] });
        mesh(new THREE.BoxGeometry(0.004, 0.03 * s, 0.07 * s), skin, V(0.06 * s, hy + 0.08 * s, 0.03 * s), h, { rot: [0, 0, -0.5] }); // the shaved part
        mesh(new THREE.SphereGeometry(0.108 * s, 20, 10, -Math.PI * 0.25, Math.PI * 1.5, 1.85, 0.95), hair, V(0, hy, 0.003), h, { scale: [1, 1.1, 1.04], rot: [0, Math.PI * 0.5, 0] }); // the beard
        mesh(new THREE.TorusGeometry(0.012 * s, 0.003 * s, 6, 16), gold, V(-0.106 * s, hy - 0.04 * s, 0), h, { rot: [0, Math.PI / 2, 0] });
        const phones = std(0xb08a52, { metalness: 0.5, roughness: 0.4 });
        mesh(new THREE.TorusGeometry(0.1 * s, 0.013 * s, 8, 28, Math.PI * 1.3), std(0x1a1a1a), V(0, t + 0.01, 0.02 * s), P.torso, { rot: [1.4, 0, Math.PI * 1.15] });
        for (const side of [1, -1]) mesh(new THREE.CylinderGeometry(0.042 * s, 0.042 * s, 0.03 * s, 18), phones, V(side * 0.1 * s, t - 0.02 * s, 0.06 * s), P.torso, { rot: [0, 0, Math.PI / 2 + side * 0.4] });
      },
    };
  },
  mic: () => {
    const skin = std(0x6c3f27, { roughness: 0.55 }), amber = std(0xd9861c, { roughness: 0.32, metalness: 0.25 }), hair = std(0x1c120c, { roughness: 0.9, map: braidTex() });
    const silver = std(0xd8d8d8, { metalness: 1, roughness: 0.2 }), tan = std(0x4e5434, { roughness: 0.9 });
    return {
      scale: 0.96, wide: 1.25, sole: 0.1,
      mats: { skin, top: std(0x141414, { roughness: 0.7 }), sleeve: amber, fore: amber, pants: tan, shoe: std(0xece3cc, { roughness: 0.7 }), hair, brow: std(0x140c08), lips: std(0x5a2420, { roughness: 0.4 }) },
      dress(P) {
        const s = P.s, t = P.dims.torso;
        mesh(new THREE.CylinderGeometry(0.182 * s, 0.17 * s, 0.24 * s, 18, 1, true), amber, V(0, t - 0.13 * s, 0), P.torso, { scale: [1, 1, 0.66] }); // the cropped bomber
        mesh(new THREE.TorusGeometry(0.155 * s, 0.014 * s, 6, 24), std(0x2a1a10), V(0, t - 0.25 * s, 0), P.torso, { rot: [Math.PI / 2, 0, 0], scale: [1, 0.66, 1] });
        for (const k of ['L', 'R']) P.arms[k].fore.ride(mesh(new THREE.CylinderGeometry(0.044 * s, 0.044 * s, 0.035 * s, 12), std(0x1a1a1a), null, P.root), 0.93);
        for (const k of ['L', 'R']) P.legs[k].thigh.ride(mesh(new THREE.BoxGeometry(0.07 * s, 0.09 * s, 0.03 * s), tan, V((k === 'L' ? 1 : -1) * 0.07 * s, 0, 0), P.root), 0.55); // cargo pockets
        const h = P.head, hy = 0.15 * s;
        cap(0.11 * s, hair, 1.35, h, V(0, hy, -0.004));
        mesh(new THREE.SphereGeometry(0.068 * s, 18, 14), hair, V(0, hy + 0.15 * s, -0.035 * s), h); // the bun
        const braid = new THREE.CylinderGeometry(0.011 * s, 0.009 * s, 1, 6);
        for (let i = 0; i < 16; i++) { // braids falling down the back and over the shoulders
          const a = Math.PI * (0.62 + 0.76 * (i / 15)), len = (0.34 + 0.08 * Math.sin(i * 2.3)) * s;
          const b = new THREE.Mesh(braid, hair); b.scale.y = len;
          b.position.set(Math.sin(a) * 0.1 * s, hy - len / 2 + 0.04 * s, Math.cos(a) * 0.1 * s - 0.01);
          b.rotation.set(Math.cos(a) * 0.18, 0, -Math.sin(a) * 0.12); b.castShadow = true; h.add(b);
        }
        for (const side of [1, -1]) mesh(new THREE.TorusGeometry(0.03 * s, 0.0035 * s, 8, 24), silver, V(side * 0.108 * s, hy - 0.06 * s, 0), h, { rot: [0, Math.PI / 2, 0] });
      },
    };
  },
  keys: () => {
    const skin = std(0xe8c4a0, { roughness: 0.55 }), shirt = std(0xb9bcc4, { roughness: 0.8 }), stripe = std(0xffffff, { map: pinstripe('#25252a', '#77777e'), roughness: 0.7 });
    const hair = std(0xf1e9cf, { roughness: 0.55, side: THREE.DoubleSide }), black = std(0x101010, { roughness: 0.3 }), silver = std(0xd0d0d0, { metalness: 1, roughness: 0.25 });
    return {
      scale: 0.93,
      mats: { skin, top: stripe, sleeve: shirt, fore: skin, pants: stripe, shoe: black, hair, brow: std(0xcfc3a0) },
      dress(P) {
        const s = P.s, t = P.dims.torso;
        mesh(new THREE.ConeGeometry(0.045 * s, 0.1 * s, 3), shirt, V(0, t - 0.06 * s, 0.1 * s), P.torso, { rot: [Math.PI, 0, 0], scale: [1, 1, 0.4] }); // the collar
        mesh(new THREE.BoxGeometry(0.03 * s, 0.24 * s, 0.01), black, V(0, t - 0.17 * s, 0.108 * s), P.torso); // the tie
        for (const k of ['L', 'R']) {
          P.arms[k].fore.ride(mesh(new THREE.CylinderGeometry(0.05 * s, 0.05 * s, 0.05 * s, 12), shirt, null, P.root), 0.05); // rolled sleeves
          P.arms[k].fore.ride(mesh(new THREE.TorusGeometry(0.038 * s, 0.005 * s, 6, 16), silver, null, P.root, { rot: [Math.PI / 2, 0, 0] }), 0.9);
        }
        const h = P.head, hy = 0.15 * s;
        cap(0.12 * s, hair, 1.25, h, V(0, hy + 0.005, -0.008), [1.04, 1.06, 1.04]); // the platinum bob: crown
        mesh(new THREE.SphereGeometry(0.12 * s, 24, 14, Math.PI / 2 + 0.95, Math.PI * 2 - 1.9, 0.9, 1.05), hair, V(0, hy + 0.005, -0.008), h, { scale: [1.06, 1.06, 1.04] }); // sides & back, open at the face
        mesh(new THREE.BoxGeometry(0.16 * s, 0.045 * s, 0.03 * s), hair, V(0, hy + 0.06 * s, 0.092 * s), h, { rot: [-0.25, 0, 0] }); // the bangs
        const lens = std(0x2a2420, { roughness: 0.1, metalness: 0.3 });
        for (const side of [1, -1]) {
          mesh(new THREE.TorusGeometry(0.024 * s, 0.004 * s, 8, 20), black, V(side * 0.037 * s, hy - 0.005 * s, 0.103 * s), h);
          mesh(new THREE.CircleGeometry(0.022 * s, 18), lens, V(side * 0.037 * s, hy - 0.005 * s, 0.104 * s), h);
        }
        mesh(new THREE.BoxGeometry(0.02 * s, 0.004 * s, 0.004 * s), black, V(0, hy, 0.106 * s), h);
      },
    };
  },
  bass: () => {
    const skin = std(0xc8936d, { roughness: 0.6 }), denim = std(0x4b6c95, { roughness: 0.9 }), hair = std(0x3a2214, { roughness: 0.95 });
    const jeans = std(0x3c5478, { roughness: 0.9 });
    return {
      scale: 1.02, stance: 0.15,
      mats: { skin, top: denim, sleeve: denim, fore: denim, pants: jeans, shoe: std(0x6e3b1c, { roughness: 0.6 }), hair, brow: hair },
      dress(P) {
        const s = P.s, t = P.dims.torso;
        mesh(new THREE.BoxGeometry(0.08 * s, t * 0.8, 0.01), std(0xf2efe6), V(0, t * 0.55, 0.104 * s), P.torso);
        const pinC = [0xd84a2a, 0xe8c23a, 0x4fa86a, 0xf2efe6, 0xc8211b, 0x2f5fa8, 0xe8892a];
        pinC.forEach((c, i) => mesh(new THREE.CylinderGeometry(0.011 * s, 0.011 * s, 0.006, 12), std(c, { metalness: 0.4, roughness: 0.35 }), V((i % 2 ? 1 : -1) * (0.06 + 0.02 * (i % 3)) * s, t - (0.1 + 0.035 * i) * s, 0.104 * s), P.torso, { rot: [Math.PI / 2, 0, 0] }));
        for (const k of ['L', 'R']) P.legs[k].shin.ride(mesh(new THREE.CylinderGeometry(0.062 * s, 0.062 * s, 0.05 * s, 12), std(0x7d97ba, { roughness: 0.9 }), null, P.root), 0.88); // rolled cuffs
        const h = P.head, hy = 0.15 * s;
        cap(0.112 * s, hair, 1.25, h, V(0, hy, -0.004));
        spheresShell(h, hair, { n: 70, r: 0.034 * s, rad: 0.115 * s, yMin: hy - 0.24 * s, yMax: hy + 0.13 * s, back: 0.02 * s, cy: hy, seed: 11, openFront: true }); // long curls to the shoulders
        // clean-shaven: he's the youngest in the band
      },
    };
  },
  decks: () => {
    const skinC = '#eec4a4', skin = std(0xeec4a4, { roughness: 0.55 }), tee = std(0x4a4642, { roughness: 0.95 }), black = std(0x141414, { roughness: 0.5 });
    const ink = std(0xffffff, { map: tattooTex(skinC), roughness: 0.55 });
    return {
      scale: 0.95,
      mats: { skin, top: tee, sleeve: tee, fore: skin, foreR: ink, pants: std(0x1a1a1c, { roughness: 0.8 }), shoe: black, hair: std(0xd2341a, { roughness: 0.95 }), brow: std(0x8a2a18) },
      dress(P) {
        const s = P.s, t = P.dims.torso;
        P.arms.R.upper.g.children[0].material = ink; // the tattoo sleeve, shoulder to wrist
        for (const k of ['L', 'R']) { P.arms[k].upper.g.children[0].scale.x = P.arms[k].upper.g.children[0].scale.z = 0.86; if (k === 'L') P.arms[k].upper.g.children[0].material = skin; }
        const sun = std(0xe8892a, { roughness: 0.7 });
        mesh(new THREE.CircleGeometry(0.045 * s, 24), sun, V(0, t * 0.62, 0.1 * s), P.torso);
        for (let i = 0; i < 10; i++) { const a = (i / 10) * Math.PI * 2; mesh(new THREE.BoxGeometry(0.008 * s, 0.022 * s, 0.002), sun, V(Math.sin(a) * 0.062 * s, t * 0.62 + Math.cos(a) * 0.062 * s, 0.1 * s), P.torso, { rot: [0, 0, -a] }); }
        for (const k of ['L', 'R']) {
          const cuff = P.arms[k].fore.ride(mesh(new THREE.CylinderGeometry(0.042 * s, 0.042 * s, 0.05 * s, 12), black, null, P.root), 0.86);
          for (let i = 0; i < 6; i++) { const a = (i / 6) * Math.PI * 2; mesh(new THREE.SphereGeometry(0.006 * s, 6, 6), std(0xcccccc, { metalness: 1, roughness: 0.2 }), V(Math.sin(a) * 0.043 * s, 0, Math.cos(a) * 0.043 * s), cuff); }
        }
        const h = P.head, hy = 0.15 * s;
        cap(0.108 * s, P.M.hair, 1.35, h, V(0, hy, 0)); // the red buzzcut
        mesh(new THREE.TorusGeometry(0.118 * s, 0.011 * s, 8, 28, Math.PI), black, V(0, hy + 0.005, 0), h, { rot: [0, Math.PI / 2, 0] }); // headphones
        for (const side of [1, -1]) mesh(new THREE.CylinderGeometry(0.045 * s, 0.045 * s, 0.035 * s, 20), black, V(side * 0.118 * s, hy - 0.01 * s, 0), h, { rot: [0, 0, Math.PI / 2] });
        mesh(new THREE.TorusGeometry(0.008 * s, 0.002 * s, 6, 12), std(0xcfcfcf, { metalness: 1, roughness: 0.2 }), V(0, hy - 0.045 * s, 0.112 * s), h); // septum ring
      },
    };
  },
};

// --------------------------------------------------------------------------------------------------------- the band
// where each player stands, in its instrument's frame (x across, z toward the crowd)
const STANDS = { pads: [0.02, -0.34], keys: [-0.05, -0.29], bass: [0.06, -0.17], mic: [0.0, -0.3], decks: [-0.04, -0.36] }; // behind the mixer, a reach from the left jog

export function createBand({ scene, inst, spots, stageY }) {
  const players = {};
  for (const name of Object.keys(LOOKS)) {
    const sp = spots[name];
    const frame = new THREE.Group(); frame.position.copy(sp.p); frame.rotation.y = sp.ry; scene.add(frame);
    const P = person(LOOKS[name]());
    P.root.position.set(STANDS[name][0], stageY - sp.p.y, STANDS[name][1]); frame.add(P.root);
    players[name] = { P, frame, strike: 0, hitL: 0, hitR: 0, flinch: 0, windup: 0, gesture: 0, land: 0, cueL: null, cueR: null, side: '', aimL: V(), aimR: V(), homeL: V(), homeR: V(), ph: Math.random() * 6 };
  }
  scene.updateMatrixWorld(true);
  const local = (name, w) => players[name].P.root.worldToLocal(w.clone());

  // the resting places of the hands, from the instruments themselves
  const T = V();
  players.pads.homeL.copy(local('pads', inst.pads.padWorld(9, T))); players.pads.homeR.copy(local('pads', inst.pads.padWorld(10, T))); // the controller faces him: low columns on his left
  players.keys.homeL.copy(local('keys', inst.keys.keyWorld(11, T))); players.keys.homeR.copy(local('keys', inst.keys.keyWorld(27, T))); // low notes under her left hand
  for (const n of ['pads', 'keys']) { players[n].aimL.copy(players[n].homeL); players[n].aimR.copy(players[n].homeR); }

  // the bass strap: from the tail pin, round the back, over the left shoulder, to the horn
  {
    const P = players.bass.P, w = (x, y, z) => P.root.localToWorld(V(x, y, z));
    const pts = [inst.bass.pinWorld('tail'), w(-0.17, 0.98, -0.02), w(-0.1, 1.15, -0.13), w(0.04, 1.32, -0.12), w(0.15, 1.45, -0.01), w(0.17, 1.35, 0.1), inst.bass.pinWorld('horn')];
    const strap = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 60, 0.012, 6), std(0x6b3a1c, { roughness: 0.7 }));
    strap.scale.set(1, 1, 1); strap.castShadow = true; scene.add(strap);
  }

  function pose(name, pl, dt, now, music, streak) {
    const P = pl.P, s = P.s;
    const bp = music.beatPhase || 0, beatN = music.beatIndex || 0;
    const dipK = 0.5 + 0.5 * Math.cos(2 * Math.PI * bp); // 1 on the beat
    const groove = (0.012 + 0.016 * (music.energy ?? 0.5)) * (1 + Math.min(1, streak / 30));
    const sway = Math.sin(Math.PI * (beatN + bp) + pl.ph) * 0.035;
    const pelvis = V(0, P.hipY - groove * dipK - 0.02 * pl.strike, 0);
    const fl = pl.flinch, shake = Math.sin(now * 28) * 0.28 * fl;
    const p = { pelvis, lean: 0.12, sway, nod: 0.1 * dipK + 0.12 * pl.strike - 0.15 * fl, turn: shake, tilt: 0 };
    const lift = 0.07 * pl.windup, away = V(0, 0.1 * fl, -0.05 * fl);

    if (name === 'pads' || name === 'keys') {
      const hover = name === 'pads' ? 0.055 : 0.035, touch = name === 'pads' ? 0.028 : 0.03;
      if (pl.cueL) pl.aimL.lerp(pl.cueL, Math.min(1, dt * 14)); else pl.aimL.lerp(pl.homeL, Math.min(1, dt * (pl.hitL < 0.2 ? 2.5 : 0)));
      if (pl.cueR) pl.aimR.lerp(pl.cueR, Math.min(1, dt * 14)); else pl.aimR.lerp(pl.homeR, Math.min(1, dt * (pl.hitR < 0.2 ? 2.5 : 0)));
      // the cued hand lifts over its spot and comes down on it exactly on the beat the press is due
      const upL = pl.side === 'L' ? lift : 0, upR = pl.side === 'R' ? lift : 0;
      const dnL = Math.max(pl.hitL, pl.side === 'L' || pl.side === 'LR' ? pl.land : 0), dnR = Math.max(pl.hitR, pl.side === 'R' || pl.side === 'LR' ? pl.land : 0);
      p.handL = pl.aimL.clone().add(V(0, touch + (hover + (pl.side === 'LR' ? lift : upL)) * (1 - dnL), 0)).add(away);
      p.handR = pl.aimR.clone().add(V(0, touch + (hover + (pl.side === 'LR' ? lift : upR)) * (1 - dnR), 0)).add(away);
      p.lean = 0.2 + 0.05 * Math.max(pl.hitL, pl.hitR); p.twist = 0.08 * (pl.hitR - pl.hitL);
      if (name === 'keys') p.sway = sway * 1.5;
    } else if (name === 'bass') {
      const B = inst.bass;
      p.handL = local('bass', B.fretWorld(T)).add(V(0, 0, 0.02)).add(away);
      const pick = local('bass', B.pluckWorld(T));
      const sw = pl.strike;
      const dn = Math.max(sw, pl.land);
      p.handR = pick.add(V(0.01, 0.015 - 0.03 * dn, 0.05 + 0.04 * pl.windup * (1 - pl.land) - 0.035 * dn)).add(away);
      p.lean = 0.16 + 0.06 * sw; p.nod = 0.18 * dipK + 0.16 * sw - 0.15 * fl; p.sway = sway * 1.4;
    } else if (name === 'mic') {
      p.handR = local('mic', inst.mic.handleWorld(T)).add(V(0, -0.01, -0.025));
      pl.gesture = Math.max(pl.gesture * Math.exp(-dt * 1.4), pl.strike);
      const g = clamp01(pl.gesture + 0.25 * (music.voice || 0));
      p.handL = V(0.27 * s, 0.98 * s, 0.08 * s).lerp(V(0.36 * s, 1.36 * s, 0.26 * s), g).add(away);
      p.lean = 0.07 + 0.12 * pl.strike - 0.06 * pl.windup; p.tilt = -0.08 * g; p.nod = -0.08 * pl.windup + 0.05 * dipK;
      P.mouth.scale.y = 1 + 5 * clamp01(pl.strike * 0.9 + pl.windup * 0.35 + 0.15 * (music.voice || 0));
      p.sway = sway * 1.6;
    } else if (name === 'decks') {
      const plat = local('decks', inst.decks.platterWorld(T));
      const scr = Math.sin(now * 24) * 0.045 * pl.strike;
      p.handL = plat.add(V(0.05 + scr, 0.035 + (0.03 + lift * 0.6) * (1 - Math.max(pl.strike, pl.land)), -0.07)).add(away);
      p.handRHead = V(-0.15 * s, 0.14 * s, 0.0);
      p.lean = 0.16 + 0.05 * pl.strike; p.nod = 0.2 * dipK + 0.1 * pl.strike - 0.15 * fl; p.tilt = 0.1;
    }
    p.lean -= 0.12 * fl;
    P.pose(p);
  }

  // which hand plays a set of pads or keys, and where: the same plan for the cue before the press and for the press
  function handPlan(name, idx) {
    const pl = players[name];
    const pts = idx.map((i) => local(name, (name === 'pads' ? inst.pads.padWorld(i, T) : inst.keys.keyWorld(i, T))));
    if (name === 'pads' && idx.length > 1) { // a two-pad hit: both hands, one each
      const [a, b] = pts[0].x > pts[1].x ? [pts[0], pts[1]] : [pts[1], pts[0]];
      return { side: 'LR', L: a, R: b };
    }
    const c = pts.reduce((a, b) => a.add(b), V()).divideScalar(pts.length);
    const left = name === 'pads' ? idx.filter((i) => i % 4 < 2).length * 2 >= idx.length : c.x > (pl.homeL.x + pl.homeR.x) / 2;
    return left ? { side: 'L', L: c } : { side: 'R', R: c };
  }
  return {
    players,
    // the camera's handles on a player: the head, which way they face, and their right hand side, in the world
    anchor(name) {
      const P = players[name]?.P; if (!P) return null;
      const head = P.head.getWorldPosition(V());
      const q = P.root.getWorldQuaternion(new THREE.Quaternion());
      const fwd = V(0, 0, 1).applyQuaternion(q).setY(0).normalize(), right = V(-1, 0, 0).applyQuaternion(q).setY(0).normalize();
      return { head, fwd, right };
    },
    hit(name, target, grade, power) {
      const pl = players[name]; if (!pl) return;
      pl.strike = power; pl.windup = 0; pl.land = 0;
      if (name === 'pads' || name === 'keys') {
        const idx = inst[name].pressed();
        if (!idx.length) { pl.hitR = power; return; }
        const h = handPlan(name, idx);
        if (h.L) { pl.aimL.copy(h.L); pl.hitL = power; }
        if (h.R) { pl.aimR.copy(h.R); pl.hitR = power; }
      }
    },
    miss(name) { const pl = players[name]; if (pl) pl.flinch = 1; },
    reset() { for (const pl of Object.values(players)) { pl.strike = pl.hitL = pl.hitR = pl.flinch = pl.windup = pl.gesture = pl.land = 0; pl.cueL = pl.cueR = null; pl.side = ''; } },
    update(dt, now, music, inView, outcomes, streak) {
      // the next press due on each instrument: u runs 0 → 1 over the four beats before it
      const next = {};
      for (const a of inView) {
        const n = a.target.inst; if (!n || outcomes.get(a.target.id) || a.u > 1.06) continue;
        if (!next[n] || a.u > next[n].u) next[n] = a;
      }
      for (const [name, pl] of Object.entries(players)) {
        const a = next[name], u = a ? a.u : 0;
        // lift through the last beat and a half, then come down to land on the spot as the beat arrives
        const wind = a ? Math.sin(Math.PI * clamp01((u - 0.55) / 0.4)) : 0;
        const land = a ? clamp01((u - 0.84) / 0.16) ** 2 : 0;
        const k = Math.exp(-dt * 9);
        pl.strike *= k; pl.hitL *= k; pl.hitR *= k; pl.flinch *= Math.exp(-dt * 3.2);
        pl.windup += (wind - pl.windup) * Math.min(1, dt * 18);
        pl.land = a ? land : pl.land * Math.exp(-dt * 10);
        if ((name === 'pads' || name === 'keys') && a && u > 0.45) {
          const h = handPlan(name, inst[name].cue(a.target));
          pl.side = h.side; pl.cueL = h.L || null; pl.cueR = h.R || null;
        } else if (!a) { pl.cueL = pl.cueR = null; pl.side = ''; }
        pose(name, pl, dt, now, music, streak);
      }
    },
  };
}
