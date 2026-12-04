// src/game/boot.js
import { SongBand, SlicePlayer } from "/lib/band.js";
import { loadSong } from "/lib/song.js";

// src/game/world.js
import * as THREE2 from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import { ShaderPass } from "three/addons/postprocessing/ShaderPass.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";

// src/game/players.js
import * as THREE from "three";
var V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
var UP = V(0, 1, 0);
var FWD = V(0, 0, 1);
var clamp01 = (v) => Math.max(0, Math.min(1, v));
var std = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.78, ...o });
function canvasTex(size, draw, repeat = [1, 1]) {
  const c = document.createElement("canvas");
  c.width = c.height = size;
  draw(c.getContext("2d"), size);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(...repeat);
  return t;
}
var pinstripe = (base, line) => canvasTex(64, (g, s) => {
  g.fillStyle = base;
  g.fillRect(0, 0, s, s);
  g.fillStyle = line;
  for (let x = 4; x < s; x += 16) g.fillRect(x, 0, 2, s);
}, [6, 3]);
var braidTex = () => canvasTex(64, (g, s) => {
  g.fillStyle = "#1c120c";
  g.fillRect(0, 0, s, s);
  g.strokeStyle = "#3a271a";
  g.lineWidth = 3;
  for (let y = -8; y < s + 8; y += 8) {
    g.beginPath();
    g.moveTo(0, y);
    g.lineTo(s, y + 8);
    g.stroke();
  }
}, [1, 8]);
var tattooTex = (skin) => canvasTex(128, (g, s) => {
  g.fillStyle = skin;
  g.fillRect(0, 0, s, s);
  g.strokeStyle = "#2b2622";
  g.lineWidth = 2.5;
  let seed = 7;
  const r = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  for (let i = 0; i < 26; i++) {
    g.beginPath();
    const x = r() * s, y = r() * s, rad = 4 + r() * 12;
    if (i % 3) g.arc(x, y, rad, 0, Math.PI * (1 + r()));
    else {
      g.moveTo(x, y);
      g.bezierCurveTo(x + 10, y - 14, x + 20, y + 14, x + 30, y);
    }
    g.stroke();
  }
}, [2, 2]);
function segment(r0, r1, material) {
  const g = new THREE.Group();
  const mesh2 = new THREE.Mesh(new THREE.CylinderGeometry(r1, r0, 1, 14), material);
  mesh2.castShadow = true;
  g.add(mesh2);
  const rides = [];
  const q = new THREE.Quaternion(), d = V();
  return {
    g,
    rides,
    ride(obj, frac) {
      g.add(obj);
      rides.push({ obj, frac });
      return obj;
    },
    set(a, b) {
      d.subVectors(b, a);
      const len = Math.max(1e-4, d.length());
      g.position.copy(a);
      g.quaternion.copy(q.setFromUnitVectors(UP, d.divideScalar(len)));
      mesh2.scale.y = len;
      mesh2.position.y = len / 2;
      for (const r of rides) r.obj.position.y = len * r.frac;
    }
  };
}
function ik(S, T, a, b, pole, E, W) {
  const dir = V().subVectors(T, S);
  let L = dir.length();
  dir.divideScalar(L || 1);
  L = Math.max(Math.abs(a - b) + 1e-3, Math.min(L, a + b - 1e-3));
  const cosA = (a * a + L * L - b * b) / (2 * a * L), sinA = Math.sqrt(Math.max(0, 1 - cosA * cosA));
  const perp = pole.clone().addScaledVector(dir, -pole.dot(dir)).normalize();
  E.copy(S).addScaledVector(dir, a * cosA).addScaledVector(perp, a * sinA);
  W.copy(S).addScaledVector(dir, L);
}
var mesh = (geo, material, at, parent, { scale, rot, shadow = true } = {}) => {
  const m = new THREE.Mesh(geo, material);
  if (at) m.position.copy(at);
  if (scale) m.scale.set(...scale);
  if (rot) m.rotation.set(...rot);
  m.castShadow = shadow;
  parent.add(m);
  return m;
};
function person(spec) {
  const s = spec.scale;
  const M = spec.mats;
  const root = new THREE.Group();
  const dims = { torso: 0.53 * s, shoulder: 0.17 * s, upper: 0.29 * s, fore: 0.3 * s, thigh: 0.45 * s, shin: 0.43 * s, hip: 0.095 * s, ankle: 0.085 * s };
  const torso = new THREE.Group();
  root.add(torso);
  const chest = mesh(new THREE.CylinderGeometry(0.17 * s, 0.135 * s, dims.torso, 18), M.top, V(0, dims.torso / 2, 0), torso, { scale: [1, 1, 0.62] });
  mesh(new THREE.SphereGeometry(0.14 * s, 18, 10), M.pants, V(0, 0, 0), torso, { scale: [1, 0.62, 0.7] });
  for (const side of [1, -1]) mesh(new THREE.SphereGeometry(0.06 * s, 14, 10), M.sleeve, V(side * dims.shoulder, dims.torso - 0.05 * s, 0), torso);
  const head = new THREE.Group();
  root.add(head);
  mesh(new THREE.CylinderGeometry(0.043 * s, 0.05 * s, 0.11 * s, 12), M.skin, V(0, 0.04 * s, 0), head);
  mesh(new THREE.SphereGeometry(0.105 * s, 24, 18), M.skin, V(0, 0.15 * s, 0), head, { scale: [1, 1.1, 1.02] });
  const face = new THREE.Group();
  face.position.y = 0.15 * s;
  face.scale.setScalar(s);
  head.add(face);
  const white = std(16184042, { roughness: 0.4 }), dark = std(1445900, { roughness: 0.3 });
  for (const side of [1, -1]) {
    mesh(new THREE.SphereGeometry(0.016, 12, 10), white, V(side * 0.036, -5e-3, 0.088), face, { scale: [1, 0.85, 0.6] });
    mesh(new THREE.SphereGeometry(9e-3, 10, 8), dark, V(side * 0.036, -5e-3, 0.097), face);
    mesh(new THREE.BoxGeometry(0.034, 7e-3, 0.01), M.brow || M.hair, V(side * 0.037, 0.022, 0.097), face, { rot: [0, 0, side * -0.12] });
    mesh(new THREE.SphereGeometry(0.022, 10, 8), M.skin, V(side * 0.104, -0.01, -5e-3), face, { scale: [0.5, 1, 0.8] });
  }
  mesh(new THREE.SphereGeometry(0.014, 10, 8), M.skin, V(0, -0.03, 0.104), face, { scale: [1, 1.1, 1] });
  const mouth = mesh(new THREE.BoxGeometry(0.036, 8e-3, 8e-3), M.lips || std(4857112), V(0, -0.064, 0.094), face);
  const limb = (r0, r1, m) => {
    const l = segment(r0, r1, m);
    root.add(l.g);
    return l;
  };
  const arms = {}, legs = {};
  for (const side of [1, -1]) {
    const k = side > 0 ? "L" : "R";
    const upper = limb(0.052 * s, 0.044 * s, M.sleeve), fore = limb(0.043 * s, 0.036 * s, (side > 0 ? M.foreL : M.foreR) || M.fore || M.sleeve);
    const elbow = mesh(new THREE.SphereGeometry(0.045 * s, 12, 8), M.fore || M.sleeve, null, root);
    const hand = new THREE.Group();
    root.add(hand);
    mesh(new THREE.SphereGeometry(1, 14, 10), M.skin, V(0, 0, 0.02 * s), hand, { scale: [0.042 * s, 0.024 * s, 0.058 * s] });
    mesh(new THREE.SphereGeometry(1, 10, 8), M.skin, V(side * 0.03 * s, 4e-3, 0), hand, { scale: [0.012 * s, 0.012 * s, 0.03 * s], rot: [0, side * 0.6, 0] });
    arms[k] = { upper, fore, elbow, hand, side };
    const thigh = limb(0.072 * s * (spec.wide || 1), 0.058 * s * (spec.wide || 1), M.pants), shin = limb(0.056 * s * (spec.wide || 1), 0.048 * s * (spec.wide || 1), M.pants);
    const knee = mesh(new THREE.SphereGeometry(0.06 * s * (spec.wide || 1), 12, 8), M.pants, null, root);
    const foot = new THREE.Group();
    root.add(foot);
    mesh(new THREE.BoxGeometry(0.1 * s, (spec.sole || 0.07) * s, 0.25 * s), M.shoe, V(0, -0.045 * s, 0.05 * s), foot);
    legs[k] = { thigh, shin, knee, foot, side };
  }
  const P = { root, torso, chest, head, face, mouth, arms, legs, dims, s, M };
  spec.dress(P);
  const E = V(), W = V();
  P.pose = (p) => {
    torso.position.copy(p.pelvis);
    torso.rotation.set(p.lean, p.twist || 0, p.sway || 0);
    torso.updateMatrix();
    head.position.copy(V(0, dims.torso, 0).applyMatrix4(torso.matrix));
    head.rotation.set(p.lean * 0.4 + (p.nod || 0), (p.twist || 0) * 0.6 + (p.turn || 0), (p.sway || 0) * 0.5 + (p.tilt || 0));
    head.updateMatrix();
    for (const k of ["L", "R"]) {
      const A = arms[k];
      const S = V(A.side * dims.shoulder, dims.torso - 0.05 * s, 0).applyMatrix4(torso.matrix);
      const T = p["hand" + k + "Head"] ? p["hand" + k + "Head"].clone().applyMatrix4(head.matrix) : p["hand" + k];
      ik(S, T, dims.upper, dims.fore, V(A.side * 0.55, -0.65, -0.5), E, W);
      A.upper.set(S, E);
      A.fore.set(E, W);
      A.elbow.position.copy(E);
      A.hand.position.copy(W);
      A.hand.quaternion.setFromUnitVectors(FWD, V().subVectors(W, E).normalize());
      const L = legs[k];
      const H = V(L.side * dims.hip, 0, 0).add(p.pelvis);
      const F = V(L.side * (spec.stance || 0.11) * s, dims.ankle, 0.02 * s);
      ik(H, F, dims.thigh, dims.shin, V(L.side * 0.15, 0, 1), E, W);
      L.thigh.set(H, E);
      L.shin.set(E, W);
      L.knee.position.copy(E);
      L.foot.position.copy(W);
    }
  };
  P.hipY = 0.925 * s;
  return P;
}
function spheresShell(parent, material, { n, r, rad, yMin, yMax, back = 0, seed = 3, cy = 0, openFront = false }) {
  let k = seed;
  const rnd = () => (k = k * 16807 % 2147483647) / 2147483647;
  const geo = new THREE.SphereGeometry(1, 10, 8);
  for (let i = 0; i < n; i++) {
    const a = rnd() * Math.PI * 2, y = yMin + rnd() * (yMax - yMin);
    const z = Math.cos(a), x = Math.sin(a);
    if (z > 0.55 && y > cy - 0.02 && y < cy + 0.09) continue;
    if (openFront && z > 0.2 && y < cy + 0.09) continue;
    const rr = rad * (y < cy ? 1.08 : Math.sqrt(Math.max(0.05, 1 - ((y - cy) / (rad * 1.25)) ** 2)));
    mesh(geo, material, V(x * rr, y, z * rr - back * (y < cy ? 1 : 0)), parent, { scale: [r * (0.8 + rnd() * 0.5), r * (0.8 + rnd() * 0.5), r * (0.8 + rnd() * 0.5)] });
  }
}
var cap = (r, material, thetaLength, parent, at, scale = [1, 1.1, 1.02]) => mesh(new THREE.SphereGeometry(r, 24, 14, 0, Math.PI * 2, 0, thetaLength), material, at, parent, { scale });
var LOOKS = {
  pads: () => {
    const skin = std(5978148, { roughness: 0.6 }), jacket = std(7018022, { roughness: 0.55 }), cream = std(15128760, { roughness: 0.6 });
    const hair = std(1380364, { roughness: 0.95 }), gold = std(13936192, { metalness: 0.9, roughness: 0.3 });
    return {
      scale: 1,
      wide: 1.2,
      mats: { skin, top: jacket, sleeve: jacket, fore: jacket, pants: std(1513242, { roughness: 0.85 }), shoe: std(15855592, { roughness: 0.6 }), hair, brow: hair },
      dress(P) {
        const s = P.s, t = P.dims.torso;
        mesh(new THREE.CylinderGeometry(0.176 * s, 0.168 * s, 0.13 * s, 18), cream, V(0, t - 0.1 * s, 0), P.torso, { scale: [1, 1, 0.64] });
        mesh(new THREE.TorusGeometry(0.06 * s, 4e-3 * s, 6, 24), gold, V(0, t - 0.03 * s, 0.04 * s), P.torso, { rot: [1.25, 0, 0] });
        for (const side of [1, -1]) {
          const st = mesh(new THREE.BoxGeometry(0.012 * s, 1, 0.012 * s), cream, V(side * 0.046 * s, 0, 0), P.arms[side > 0 ? "L" : "R"].upper.g);
          P.arms[side > 0 ? "L" : "R"].upper.ride(st, 0.5);
          st.scale.y = 0.27 * s;
          P.arms[side > 0 ? "L" : "R"].fore.ride(mesh(new THREE.CylinderGeometry(0.046 * s, 0.046 * s, 0.04 * s, 12), std(4853531), null, P.root), 0.92);
        }
        const h = P.head, hy = 0.15 * s;
        cap(0.109 * s, hair, 1.2, h, V(0, hy, 0));
        mesh(new THREE.CylinderGeometry(0.094 * s, 0.1 * s, 0.05 * s, 20), hair, V(0, hy + 0.095 * s, -5e-3), h);
        mesh(new THREE.SphereGeometry(0.094 * s, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2), hair, V(0, hy + 0.12 * s, -5e-3), h, { scale: [1, 0.45, 1] });
        mesh(new THREE.BoxGeometry(4e-3, 0.03 * s, 0.07 * s), skin, V(0.06 * s, hy + 0.08 * s, 0.03 * s), h, { rot: [0, 0, -0.5] });
        mesh(new THREE.SphereGeometry(0.108 * s, 20, 10, -Math.PI * 0.25, Math.PI * 1.5, 1.85, 0.95), hair, V(0, hy, 3e-3), h, { scale: [1, 1.1, 1.04], rot: [0, Math.PI * 0.5, 0] });
        mesh(new THREE.TorusGeometry(0.012 * s, 3e-3 * s, 6, 16), gold, V(-0.106 * s, hy - 0.04 * s, 0), h, { rot: [0, Math.PI / 2, 0] });
        const phones = std(11569746, { metalness: 0.5, roughness: 0.4 });
        mesh(new THREE.TorusGeometry(0.1 * s, 0.013 * s, 8, 28, Math.PI * 1.3), std(1710618), V(0, t + 0.01, 0.02 * s), P.torso, { rot: [1.4, 0, Math.PI * 1.15] });
        for (const side of [1, -1]) mesh(new THREE.CylinderGeometry(0.042 * s, 0.042 * s, 0.03 * s, 18), phones, V(side * 0.1 * s, t - 0.02 * s, 0.06 * s), P.torso, { rot: [0, 0, Math.PI / 2 + side * 0.4] });
      }
    };
  },
  mic: () => {
    const skin = std(7094055, { roughness: 0.55 }), amber = std(14255644, { roughness: 0.32, metalness: 0.25 }), hair = std(1839628, { roughness: 0.9, map: braidTex() });
    const silver = std(14211288, { metalness: 1, roughness: 0.2 }), tan = std(5133364, { roughness: 0.9 });
    return {
      scale: 0.96,
      wide: 1.25,
      sole: 0.1,
      mats: { skin, top: std(1315860, { roughness: 0.7 }), sleeve: amber, fore: amber, pants: tan, shoe: std(15524812, { roughness: 0.7 }), hair, brow: std(1313800), lips: std(5907488, { roughness: 0.4 }) },
      dress(P) {
        const s = P.s, t = P.dims.torso;
        mesh(new THREE.CylinderGeometry(0.182 * s, 0.17 * s, 0.24 * s, 18, 1, true), amber, V(0, t - 0.13 * s, 0), P.torso, { scale: [1, 1, 0.66] });
        mesh(new THREE.TorusGeometry(0.155 * s, 0.014 * s, 6, 24), std(2759184), V(0, t - 0.25 * s, 0), P.torso, { rot: [Math.PI / 2, 0, 0], scale: [1, 0.66, 1] });
        for (const k of ["L", "R"]) P.arms[k].fore.ride(mesh(new THREE.CylinderGeometry(0.044 * s, 0.044 * s, 0.035 * s, 12), std(1710618), null, P.root), 0.93);
        for (const k of ["L", "R"]) P.legs[k].thigh.ride(mesh(new THREE.BoxGeometry(0.07 * s, 0.09 * s, 0.03 * s), tan, V((k === "L" ? 1 : -1) * 0.07 * s, 0, 0), P.root), 0.55);
        const h = P.head, hy = 0.15 * s;
        cap(0.11 * s, hair, 1.35, h, V(0, hy, -4e-3));
        mesh(new THREE.SphereGeometry(0.068 * s, 18, 14), hair, V(0, hy + 0.15 * s, -0.035 * s), h);
        const braid = new THREE.CylinderGeometry(0.011 * s, 9e-3 * s, 1, 6);
        for (let i = 0; i < 16; i++) {
          const a = Math.PI * (0.62 + 0.76 * (i / 15)), len = (0.34 + 0.08 * Math.sin(i * 2.3)) * s;
          const b = new THREE.Mesh(braid, hair);
          b.scale.y = len;
          b.position.set(Math.sin(a) * 0.1 * s, hy - len / 2 + 0.04 * s, Math.cos(a) * 0.1 * s - 0.01);
          b.rotation.set(Math.cos(a) * 0.18, 0, -Math.sin(a) * 0.12);
          b.castShadow = true;
          h.add(b);
        }
        for (const side of [1, -1]) mesh(new THREE.TorusGeometry(0.03 * s, 35e-4 * s, 8, 24), silver, V(side * 0.108 * s, hy - 0.06 * s, 0), h, { rot: [0, Math.PI / 2, 0] });
      }
    };
  },
  keys: () => {
    const skin = std(15254688, { roughness: 0.55 }), shirt = std(12172484, { roughness: 0.8 }), stripe = std(16777215, { map: pinstripe("#25252a", "#77777e"), roughness: 0.7 });
    const hair = std(15854031, { roughness: 0.55, side: THREE.DoubleSide }), black = std(1052688, { roughness: 0.3 }), silver = std(13684944, { metalness: 1, roughness: 0.25 });
    return {
      scale: 0.93,
      mats: { skin, top: stripe, sleeve: shirt, fore: skin, pants: stripe, shoe: black, hair, brow: std(13616032) },
      dress(P) {
        const s = P.s, t = P.dims.torso;
        mesh(new THREE.ConeGeometry(0.045 * s, 0.1 * s, 3), shirt, V(0, t - 0.06 * s, 0.1 * s), P.torso, { rot: [Math.PI, 0, 0], scale: [1, 1, 0.4] });
        mesh(new THREE.BoxGeometry(0.03 * s, 0.24 * s, 0.01), black, V(0, t - 0.17 * s, 0.108 * s), P.torso);
        for (const k of ["L", "R"]) {
          P.arms[k].fore.ride(mesh(new THREE.CylinderGeometry(0.05 * s, 0.05 * s, 0.05 * s, 12), shirt, null, P.root), 0.05);
          P.arms[k].fore.ride(mesh(new THREE.TorusGeometry(0.038 * s, 5e-3 * s, 6, 16), silver, null, P.root, { rot: [Math.PI / 2, 0, 0] }), 0.9);
        }
        const h = P.head, hy = 0.15 * s;
        cap(0.12 * s, hair, 1.25, h, V(0, hy + 5e-3, -8e-3), [1.04, 1.06, 1.04]);
        mesh(new THREE.SphereGeometry(0.12 * s, 24, 14, Math.PI / 2 + 0.95, Math.PI * 2 - 1.9, 0.9, 1.05), hair, V(0, hy + 5e-3, -8e-3), h, { scale: [1.06, 1.06, 1.04] });
        mesh(new THREE.BoxGeometry(0.16 * s, 0.045 * s, 0.03 * s), hair, V(0, hy + 0.06 * s, 0.092 * s), h, { rot: [-0.25, 0, 0] });
        const lens = std(2761760, { roughness: 0.1, metalness: 0.3 });
        for (const side of [1, -1]) {
          mesh(new THREE.TorusGeometry(0.024 * s, 4e-3 * s, 8, 20), black, V(side * 0.037 * s, hy - 5e-3 * s, 0.103 * s), h);
          mesh(new THREE.CircleGeometry(0.022 * s, 18), lens, V(side * 0.037 * s, hy - 5e-3 * s, 0.104 * s), h);
        }
        mesh(new THREE.BoxGeometry(0.02 * s, 4e-3 * s, 4e-3 * s), black, V(0, hy, 0.106 * s), h);
      }
    };
  },
  bass: () => {
    const skin = std(13144941, { roughness: 0.6 }), denim = std(4942997, { roughness: 0.9 }), hair = std(3809812, { roughness: 0.95 });
    const jeans = std(3953784, { roughness: 0.9 });
    return {
      scale: 1.02,
      stance: 0.15,
      mats: { skin, top: denim, sleeve: denim, fore: denim, pants: jeans, shoe: std(7224092, { roughness: 0.6 }), hair, brow: hair },
      dress(P) {
        const s = P.s, t = P.dims.torso;
        mesh(new THREE.BoxGeometry(0.08 * s, t * 0.8, 0.01), std(15921126), V(0, t * 0.55, 0.104 * s), P.torso);
        const pinC = [14174762, 15254074, 5220458, 15921126, 13115675, 3104680, 15239466];
        pinC.forEach((c, i) => mesh(new THREE.CylinderGeometry(0.011 * s, 0.011 * s, 6e-3, 12), std(c, { metalness: 0.4, roughness: 0.35 }), V((i % 2 ? 1 : -1) * (0.06 + 0.02 * (i % 3)) * s, t - (0.1 + 0.035 * i) * s, 0.104 * s), P.torso, { rot: [Math.PI / 2, 0, 0] }));
        for (const k of ["L", "R"]) P.legs[k].shin.ride(mesh(new THREE.CylinderGeometry(0.062 * s, 0.062 * s, 0.05 * s, 12), std(8230842, { roughness: 0.9 }), null, P.root), 0.88);
        const h = P.head, hy = 0.15 * s;
        cap(0.112 * s, hair, 1.25, h, V(0, hy, -4e-3));
        spheresShell(h, hair, { n: 70, r: 0.034 * s, rad: 0.115 * s, yMin: hy - 0.24 * s, yMax: hy + 0.13 * s, back: 0.02 * s, cy: hy, seed: 11, openFront: true });
      }
    };
  },
  decks: () => {
    const skinC = "#eec4a4", skin = std(15647908, { roughness: 0.55 }), tee = std(4867650, { roughness: 0.95 }), black = std(1315860, { roughness: 0.5 });
    const ink = std(16777215, { map: tattooTex(skinC), roughness: 0.55 });
    return {
      scale: 0.95,
      mats: { skin, top: tee, sleeve: tee, fore: skin, foreR: ink, pants: std(1710620, { roughness: 0.8 }), shoe: black, hair: std(13775898, { roughness: 0.95 }), brow: std(9054744) },
      dress(P) {
        const s = P.s, t = P.dims.torso;
        P.arms.R.upper.g.children[0].material = ink;
        for (const k of ["L", "R"]) {
          P.arms[k].upper.g.children[0].scale.x = P.arms[k].upper.g.children[0].scale.z = 0.86;
          if (k === "L") P.arms[k].upper.g.children[0].material = skin;
        }
        const sun = std(15239466, { roughness: 0.7 });
        mesh(new THREE.CircleGeometry(0.045 * s, 24), sun, V(0, t * 0.62, 0.1 * s), P.torso);
        for (let i = 0; i < 10; i++) {
          const a = i / 10 * Math.PI * 2;
          mesh(new THREE.BoxGeometry(8e-3 * s, 0.022 * s, 2e-3), sun, V(Math.sin(a) * 0.062 * s, t * 0.62 + Math.cos(a) * 0.062 * s, 0.1 * s), P.torso, { rot: [0, 0, -a] });
        }
        for (const k of ["L", "R"]) {
          const cuff = P.arms[k].fore.ride(mesh(new THREE.CylinderGeometry(0.042 * s, 0.042 * s, 0.05 * s, 12), black, null, P.root), 0.86);
          for (let i = 0; i < 6; i++) {
            const a = i / 6 * Math.PI * 2;
            mesh(new THREE.SphereGeometry(6e-3 * s, 6, 6), std(13421772, { metalness: 1, roughness: 0.2 }), V(Math.sin(a) * 0.043 * s, 0, Math.cos(a) * 0.043 * s), cuff);
          }
        }
        const h = P.head, hy = 0.15 * s;
        cap(0.108 * s, P.M.hair, 1.35, h, V(0, hy, 0));
        mesh(new THREE.TorusGeometry(0.118 * s, 0.011 * s, 8, 28, Math.PI), black, V(0, hy + 5e-3, 0), h, { rot: [0, Math.PI / 2, 0] });
        for (const side of [1, -1]) mesh(new THREE.CylinderGeometry(0.045 * s, 0.045 * s, 0.035 * s, 20), black, V(side * 0.118 * s, hy - 0.01 * s, 0), h, { rot: [0, 0, Math.PI / 2] });
        mesh(new THREE.TorusGeometry(8e-3 * s, 2e-3 * s, 6, 12), std(13619151, { metalness: 1, roughness: 0.2 }), V(0, hy - 0.045 * s, 0.112 * s), h);
      }
    };
  }
};
var STANDS = { pads: [0.02, -0.34], keys: [-0.05, -0.29], bass: [0.06, -0.17], mic: [0, -0.3], decks: [-0.04, -0.36] };
function createBand({ scene, inst, spots, stageY }) {
  const players = {};
  for (const name of Object.keys(LOOKS)) {
    const sp = spots[name];
    const frame = new THREE.Group();
    frame.position.copy(sp.p);
    frame.rotation.y = sp.ry;
    scene.add(frame);
    const P = person(LOOKS[name]());
    P.root.position.set(STANDS[name][0], stageY - sp.p.y, STANDS[name][1]);
    frame.add(P.root);
    players[name] = { P, frame, strike: 0, hitL: 0, hitR: 0, flinch: 0, windup: 0, gesture: 0, land: 0, cueL: null, cueR: null, side: "", aimL: V(), aimR: V(), homeL: V(), homeR: V(), ph: Math.random() * 6 };
  }
  scene.updateMatrixWorld(true);
  const local = (name, w) => players[name].P.root.worldToLocal(w.clone());
  const T = V();
  players.pads.homeL.copy(local("pads", inst.pads.padWorld(9, T)));
  players.pads.homeR.copy(local("pads", inst.pads.padWorld(10, T)));
  players.keys.homeL.copy(local("keys", inst.keys.keyWorld(11, T)));
  players.keys.homeR.copy(local("keys", inst.keys.keyWorld(27, T)));
  for (const n of ["pads", "keys"]) {
    players[n].aimL.copy(players[n].homeL);
    players[n].aimR.copy(players[n].homeR);
  }
  {
    const P = players.bass.P, w = (x, y, z) => P.root.localToWorld(V(x, y, z));
    const pts = [inst.bass.pinWorld("tail"), w(-0.17, 0.98, -0.02), w(-0.1, 1.15, -0.13), w(0.04, 1.32, -0.12), w(0.15, 1.45, -0.01), w(0.17, 1.35, 0.1), inst.bass.pinWorld("horn")];
    const strap = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 60, 0.012, 6), std(7027228, { roughness: 0.7 }));
    strap.scale.set(1, 1, 1);
    strap.castShadow = true;
    scene.add(strap);
  }
  function pose(name, pl, dt, now, music, streak) {
    const P = pl.P, s = P.s;
    const bp = music.beatPhase || 0, beatN = music.beatIndex || 0;
    const dipK = 0.5 + 0.5 * Math.cos(2 * Math.PI * bp);
    const groove = (0.012 + 0.016 * (music.energy ?? 0.5)) * (1 + Math.min(1, streak / 30));
    const sway = Math.sin(Math.PI * (beatN + bp) + pl.ph) * 0.035;
    const pelvis = V(0, P.hipY - groove * dipK - 0.02 * pl.strike, 0);
    const fl = pl.flinch, shake = Math.sin(now * 28) * 0.28 * fl;
    const p = { pelvis, lean: 0.12, sway, nod: 0.1 * dipK + 0.12 * pl.strike - 0.15 * fl, turn: shake, tilt: 0 };
    const lift = 0.07 * pl.windup, away = V(0, 0.1 * fl, -0.05 * fl);
    if (name === "pads" || name === "keys") {
      const hover = name === "pads" ? 0.055 : 0.035, touch = name === "pads" ? 0.028 : 0.03;
      if (pl.cueL) pl.aimL.lerp(pl.cueL, Math.min(1, dt * 14));
      else pl.aimL.lerp(pl.homeL, Math.min(1, dt * (pl.hitL < 0.2 ? 2.5 : 0)));
      if (pl.cueR) pl.aimR.lerp(pl.cueR, Math.min(1, dt * 14));
      else pl.aimR.lerp(pl.homeR, Math.min(1, dt * (pl.hitR < 0.2 ? 2.5 : 0)));
      const upL = pl.side === "L" ? lift : 0, upR = pl.side === "R" ? lift : 0;
      const dnL = Math.max(pl.hitL, pl.side === "L" || pl.side === "LR" ? pl.land : 0), dnR = Math.max(pl.hitR, pl.side === "R" || pl.side === "LR" ? pl.land : 0);
      p.handL = pl.aimL.clone().add(V(0, touch + (hover + (pl.side === "LR" ? lift : upL)) * (1 - dnL), 0)).add(away);
      p.handR = pl.aimR.clone().add(V(0, touch + (hover + (pl.side === "LR" ? lift : upR)) * (1 - dnR), 0)).add(away);
      p.lean = 0.2 + 0.05 * Math.max(pl.hitL, pl.hitR);
      p.twist = 0.08 * (pl.hitR - pl.hitL);
      if (name === "keys") p.sway = sway * 1.5;
    } else if (name === "bass") {
      const B = inst.bass;
      p.handL = local("bass", B.fretWorld(T)).add(V(0, 0, 0.02)).add(away);
      const pick = local("bass", B.pluckWorld(T));
      const sw = pl.strike;
      const dn = Math.max(sw, pl.land);
      p.handR = pick.add(V(0.01, 0.015 - 0.03 * dn, 0.05 + 0.04 * pl.windup * (1 - pl.land) - 0.035 * dn)).add(away);
      p.lean = 0.16 + 0.06 * sw;
      p.nod = 0.18 * dipK + 0.16 * sw - 0.15 * fl;
      p.sway = sway * 1.4;
    } else if (name === "mic") {
      p.handR = local("mic", inst.mic.handleWorld(T)).add(V(0, -0.01, -0.025));
      pl.gesture = Math.max(pl.gesture * Math.exp(-dt * 1.4), pl.strike);
      const g = clamp01(pl.gesture + 0.25 * (music.voice || 0));
      p.handL = V(0.27 * s, 0.98 * s, 0.08 * s).lerp(V(0.36 * s, 1.36 * s, 0.26 * s), g).add(away);
      p.lean = 0.07 + 0.12 * pl.strike - 0.06 * pl.windup;
      p.tilt = -0.08 * g;
      p.nod = -0.08 * pl.windup + 0.05 * dipK;
      P.mouth.scale.y = 1 + 5 * clamp01(pl.strike * 0.9 + pl.windup * 0.35 + 0.15 * (music.voice || 0));
      p.sway = sway * 1.6;
    } else if (name === "decks") {
      const plat = local("decks", inst.decks.platterWorld(T));
      const scr = Math.sin(now * 24) * 0.045 * pl.strike;
      p.handL = plat.add(V(0.05 + scr, 0.035 + (0.03 + lift * 0.6) * (1 - Math.max(pl.strike, pl.land)), -0.07)).add(away);
      p.handRHead = V(-0.15 * s, 0.14 * s, 0);
      p.lean = 0.16 + 0.05 * pl.strike;
      p.nod = 0.2 * dipK + 0.1 * pl.strike - 0.15 * fl;
      p.tilt = 0.1;
    }
    p.lean -= 0.12 * fl;
    P.pose(p);
  }
  function handPlan(name, idx) {
    const pl = players[name];
    const pts = idx.map((i) => local(name, name === "pads" ? inst.pads.padWorld(i, T) : inst.keys.keyWorld(i, T)));
    if (name === "pads" && idx.length > 1) {
      const [a, b] = pts[0].x > pts[1].x ? [pts[0], pts[1]] : [pts[1], pts[0]];
      return { side: "LR", L: a, R: b };
    }
    const c = pts.reduce((a, b) => a.add(b), V()).divideScalar(pts.length);
    const left = name === "pads" ? idx.filter((i) => i % 4 < 2).length * 2 >= idx.length : c.x > (pl.homeL.x + pl.homeR.x) / 2;
    return left ? { side: "L", L: c } : { side: "R", R: c };
  }
  return {
    players,
    // the camera's handles on a player: the head, which way they face, and their right hand side, in the world
    anchor(name) {
      const P = players[name]?.P;
      if (!P) return null;
      const head = P.head.getWorldPosition(V());
      const q = P.root.getWorldQuaternion(new THREE.Quaternion());
      const fwd = V(0, 0, 1).applyQuaternion(q).setY(0).normalize(), right = V(-1, 0, 0).applyQuaternion(q).setY(0).normalize();
      return { head, fwd, right };
    },
    hit(name, target, grade, power) {
      const pl = players[name];
      if (!pl) return;
      pl.strike = power;
      pl.windup = 0;
      pl.land = 0;
      if (name === "pads" || name === "keys") {
        const idx = inst[name].pressed();
        if (!idx.length) {
          pl.hitR = power;
          return;
        }
        const h = handPlan(name, idx);
        if (h.L) {
          pl.aimL.copy(h.L);
          pl.hitL = power;
        }
        if (h.R) {
          pl.aimR.copy(h.R);
          pl.hitR = power;
        }
      }
    },
    miss(name) {
      const pl = players[name];
      if (pl) pl.flinch = 1;
    },
    reset() {
      for (const pl of Object.values(players)) {
        pl.strike = pl.hitL = pl.hitR = pl.flinch = pl.windup = pl.gesture = pl.land = 0;
        pl.cueL = pl.cueR = null;
        pl.side = "";
      }
    },
    update(dt, now, music, inView, outcomes, streak) {
      const next = {};
      for (const a of inView) {
        const n = a.target.inst;
        if (!n || outcomes.get(a.target.id) || a.u > 1.06) continue;
        if (!next[n] || a.u > next[n].u) next[n] = a;
      }
      for (const [name, pl] of Object.entries(players)) {
        const a = next[name], u = a ? a.u : 0;
        const wind = a ? Math.sin(Math.PI * clamp01((u - 0.55) / 0.4)) : 0;
        const land = a ? clamp01((u - 0.84) / 0.16) ** 2 : 0;
        const k = Math.exp(-dt * 9);
        pl.strike *= k;
        pl.hitL *= k;
        pl.hitR *= k;
        pl.flinch *= Math.exp(-dt * 3.2);
        pl.windup += (wind - pl.windup) * Math.min(1, dt * 18);
        pl.land = a ? land : pl.land * Math.exp(-dt * 10);
        if ((name === "pads" || name === "keys") && a && u > 0.45) {
          const h = handPlan(name, inst[name].cue(a.target));
          pl.side = h.side;
          pl.cueL = h.L || null;
          pl.cueR = h.R || null;
        } else if (!a) {
          pl.cueL = pl.cueR = null;
          pl.side = "";
        }
        pose(name, pl, dt, now, music, streak);
      }
    }
  };
}

// src/game/world.js
var V2 = (x = 0, y = 0, z = 0) => new THREE2.Vector3(x, y, z);
var clamp012 = (v) => Math.max(0, Math.min(1, v));
var ease = (u) => u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2;
var C = {
  jack: 16757575,
  // the mark: the same amber jack lamp on every instrument
  pulse: 16773590,
  miss: 16722463,
  neon: 8257386,
  tungsten: 16756848,
  emergency: 16722714,
  pad: [16742938, 12123965, 16742938, 12123965]
};
function noiseTexture(size, base, spread, { scratch = 0, seed = 1 } = {}) {
  const c = document.createElement("canvas");
  c.width = c.height = size;
  const g = c.getContext("2d");
  const img = g.createImageData(size, size);
  let s = seed;
  const rnd = () => (s = s * 16807 % 2147483647) / 2147483647;
  for (let i = 0; i < size * size; i++) {
    const n = base + (rnd() - 0.5) * spread + (rnd() < 2e-3 ? -40 : 0);
    img.data[i * 4] = img.data[i * 4 + 1] = img.data[i * 4 + 2] = Math.max(0, Math.min(255, n));
    img.data[i * 4 + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  g.globalAlpha = 0.18;
  for (let i = 0; i < scratch; i++) {
    g.strokeStyle = rnd() < 0.5 ? "#000" : "#fff";
    g.beginPath();
    const x = rnd() * size, y = rnd() * size;
    g.moveTo(x, y);
    g.lineTo(x + (rnd() - 0.5) * 60, y + (rnd() - 0.5) * 60);
    g.stroke();
  }
  const t = new THREE2.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE2.RepeatWrapping;
  t.colorSpace = THREE2.SRGBColorSpace;
  return t;
}
function labelTexture(text, { w = 512, h = 128, bg = "#e9e4d6", fg = "#1a1a1a", font = '64px "Permanent Marker", sans-serif' } = {}) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const g = c.getContext("2d");
  g.fillStyle = bg;
  g.fillRect(0, 0, w, h);
  g.fillStyle = fg;
  g.font = font;
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.fillText(text, w / 2, h / 2 + 4);
  const t = new THREE2.CanvasTexture(c);
  t.colorSpace = THREE2.SRGBColorSpace;
  return t;
}
var mats = {};
function mat(name, make) {
  return mats[name] || (mats[name] = make());
}
function stand(height, width) {
  const g = new THREE2.Group();
  const metal = mat("stand", () => new THREE2.MeshStandardMaterial({ color: 1776413, metalness: 0.8, roughness: 0.45 }));
  const legG = new THREE2.CylinderGeometry(0.018, 0.018, Math.hypot(height, width * 0.7), 8);
  for (const s of [-1, 1]) {
    const leg = new THREE2.Mesh(legG, metal);
    leg.position.set(0, height / 2, 0);
    leg.rotation.z = s * Math.atan2(width * 0.7, height);
    leg.castShadow = true;
    g.add(leg);
  }
  const bar = new THREE2.Mesh(new THREE2.CylinderGeometry(0.02, 0.02, width, 8), metal);
  bar.rotation.z = Math.PI / 2;
  bar.position.y = height - 0.01;
  g.add(bar);
  for (const s of [-1, 1]) {
    const arm = new THREE2.Mesh(new THREE2.BoxGeometry(0.04, 0.02, 0.36), metal);
    arm.position.set(s * width * 0.38, height, 0);
    g.add(arm);
  }
  return g;
}
function jackOn(group, at) {
  const j = new THREE2.Group();
  const chrome = mat("chrome", () => new THREE2.MeshStandardMaterial({ color: 14606046, metalness: 1, roughness: 0.18 }));
  const nut = new THREE2.Mesh(new THREE2.CylinderGeometry(0.03, 0.03, 0.014, 6), chrome);
  nut.rotation.x = Math.PI / 2;
  j.add(nut);
  const lampMat = new THREE2.MeshStandardMaterial({ color: 3348992, emissive: C.jack, emissiveIntensity: 0.6, roughness: 0.4 });
  const lamp = new THREE2.Mesh(new THREE2.TorusGeometry(0.042, 9e-3, 10, 32), lampMat);
  j.add(lamp);
  const plug = new THREE2.Mesh(new THREE2.CylinderGeometry(0.014, 0.014, 0.07, 12), chrome);
  plug.rotation.x = Math.PI / 2;
  plug.position.z = 0.035;
  j.add(plug);
  j.position.copy(at);
  group.add(j);
  return { node: j, lamp: lampMat };
}
function makePads() {
  const g = new THREE2.Group();
  const body = new THREE2.Mesh(
    new RoundedBoxGeometry(0.46, 0.085, 0.4, 3, 0.012),
    new THREE2.MeshStandardMaterial({ color: 12434098, roughness: 0.62, metalness: 0.05 })
  );
  body.castShadow = body.receiveShadow = true;
  body.position.y = 0.0425;
  g.add(body);
  const screen = new THREE2.Mesh(
    new THREE2.PlaneGeometry(0.16, 0.06),
    new THREE2.MeshStandardMaterial({ color: 10473866, emissive: 7318095, emissiveIntensity: 0.35, roughness: 0.3 })
  );
  screen.rotation.x = -Math.PI / 2;
  screen.position.set(-0.11, 0.0865, -0.11);
  g.add(screen);
  const logo = new THREE2.Mesh(new THREE2.PlaneGeometry(0.12, 0.03), new THREE2.MeshBasicMaterial({ map: labelTexture("BOUNCE", { bg: "#bdbab2", fg: "#c8211b", font: "bold 76px Arial Black, sans-serif" }) }));
  logo.rotation.x = -Math.PI / 2;
  logo.position.set(0.1, 0.0866, -0.165);
  g.add(logo);
  const knobM = new THREE2.MeshStandardMaterial({ color: 2763306, roughness: 0.5 });
  const knobs = [];
  for (let i = 0; i < 3; i++) {
    const k = new THREE2.Mesh(new THREE2.CylinderGeometry(0.013, 0.015, 0.02, 16), i === 0 ? new THREE2.MeshStandardMaterial({ color: 13115675, roughness: 0.4 }) : knobM);
    k.position.set(-0.17 + i * 0.05, 0.095, 0.02);
    g.add(k);
    knobs.push(k);
  }
  const wheel = new THREE2.Mesh(new THREE2.CylinderGeometry(0.035, 0.035, 0.012, 32), knobM);
  wheel.position.set(-0.12, 0.092, 0.11);
  g.add(wheel);
  const pads = [];
  const padG = new RoundedBoxGeometry(0.052, 0.018, 0.052, 2, 6e-3);
  for (let r = 0; r < 4; r++) for (let c = 0; c < 4; c++) {
    const m = new THREE2.MeshStandardMaterial({ color: 9342086, roughness: 0.85, emissive: C.pad[(r + c) % 4], emissiveIntensity: 0 });
    const p = new THREE2.Mesh(padG, m);
    p.position.set(5e-3 + c * 0.06, 0.09, -0.08 + r * 0.06);
    p.castShadow = true;
    g.add(p);
    pads.push({ mesh: p, mat: m, y: 0.09, press: 0 });
  }
  const jack = jackOn(g, V2(-0.245, 0.045, 0.12));
  jack.node.rotation.y = -Math.PI / 2;
  const st = stand(0.92, 0.6);
  st.position.y = -0.92;
  g.add(st);
  const turn = new THREE2.Group();
  turn.rotation.y = Math.PI;
  while (g.children.length) turn.add(g.children[0]);
  g.add(turn);
  let lastPads = [];
  return {
    name: "pads",
    group: g,
    jack,
    focus: V2(0, 0.09, -0.02),
    size: 0.5,
    padWorld: (i, out) => pads[i].mesh.getWorldPosition(out),
    pressed: () => lastPads,
    cue: (target) => padsOf(target),
    cueWorld: (target, out) => mean(padsOf(target).map((i) => pads[i].mesh.getWorldPosition(V2())), out),
    hit(target, grade, power) {
      const n = padsOf(target);
      lastPads = n;
      for (const i of n) {
        pads[i].press = power;
      }
      knobs[0].rotation.y += 0.6 * power;
    },
    idle(dt, music) {
      for (const p of pads) {
        p.press = Math.max(0, p.press - dt * 4);
        p.mesh.position.y = p.y - 8e-3 * Math.min(1, p.press * 1.4);
        p.mat.emissiveIntensity = 3.2 * p.press + 0.05 * music.hat;
      }
      screen.material.emissiveIntensity = 0.3 + 0.25 * music.kick;
    }
  };
}
function keyboard(n, { white = 15986662, black = 1118481, w = 0.024, depth = 0.13 } = {}) {
  const g = new THREE2.Group();
  const keys = [];
  const wm = new THREE2.MeshStandardMaterial({ color: white, roughness: 0.35 });
  const bm = new THREE2.MeshStandardMaterial({ color: black, roughness: 0.35 });
  const wg = new THREE2.BoxGeometry(w * 0.94, 0.016, depth);
  const bg = new THREE2.BoxGeometry(w * 0.55, 0.018, depth * 0.62);
  const pattern = [0, 1, 0, 1, 0, 0, 1, 0, 1, 0, 1, 0];
  let x = 0;
  for (let i = 0; i < n; i++) {
    const isBlack = pattern[i % 12] === 1;
    const pivot = new THREE2.Group();
    const k = new THREE2.Mesh(isBlack ? bg : wg, isBlack ? bm : wm);
    k.castShadow = true;
    if (isBlack) {
      pivot.position.set(x - w / 2, 0.014, -depth / 2);
      k.position.set(0, 0, depth * 0.31);
    } else {
      pivot.position.set(x, 0, -depth / 2);
      k.position.set(0, 0, depth / 2);
      x += w;
    }
    pivot.add(k);
    g.add(pivot);
    keys.push({ pivot, press: 0 });
  }
  g.position.x = -x / 2;
  return { group: g, keys, width: x };
}
var padsOf = (target) => target ? target.cls === "kick" ? [12, 13] : target.cls === "snare" ? [9, 10] : [((target.p || 0) * 7 + Math.round((target.t || 0) * 13)) % 16] : [0];
var chordOf = (target) => {
  const base = ((target?.p ?? 60) - 48) % 24;
  return [0, 4, 7].map((o) => (base + o + 37) % 37);
};
var stringOf = (target) => ((target?.p ?? 40) % 4 + 4) % 4;
var mean = (pts, out) => {
  out.set(0, 0, 0);
  for (const p of pts) out.add(p);
  return out.divideScalar(pts.length || 1);
};
function makeKeys() {
  const g = new THREE2.Group();
  const kb = keyboard(37, { w: 0.026, depth: 0.14 });
  const shell = new THREE2.Mesh(
    new RoundedBoxGeometry(kb.width + 0.12, 0.1, 0.36, 3, 0.03),
    new THREE2.MeshStandardMaterial({ color: 2759186, roughness: 0.55, metalness: 0.1 })
  );
  shell.position.set(0, 0.05, -0.03);
  shell.castShadow = shell.receiveShadow = true;
  g.add(shell);
  const lid = new THREE2.Mesh(new RoundedBoxGeometry(kb.width + 0.12, 0.035, 0.14, 2, 0.015), new THREE2.MeshStandardMaterial({ color: 1710618, roughness: 0.4 }));
  lid.position.set(0, 0.117, -0.16);
  g.add(lid);
  const name = new THREE2.Mesh(new THREE2.PlaneGeometry(0.17, 0.03), new THREE2.MeshBasicMaterial({ map: labelTexture("electric piano", { bg: "#1a1a1a", fg: "#d8cfa8", font: "italic 54px Georgia, serif" }) }));
  name.position.set(0, 0.117, -0.089);
  g.add(name);
  kb.group.position.set(kb.group.position.x, 0.1, 0.06);
  g.add(kb.group);
  const meters = [];
  for (let i = 0; i < 8; i++) {
    const m = new THREE2.MeshStandardMaterial({ color: 2228224, emissive: i < 6 ? 8257386 : 16726815, emissiveIntensity: 0 });
    const led = new THREE2.Mesh(new THREE2.BoxGeometry(0.012, 6e-3, 0.012), m);
    led.position.set(-0.3 + i * 0.018, 0.136, -0.16);
    g.add(led);
    meters.push(m);
  }
  const jack = jackOn(g, V2(kb.width / 2 + 0.066, 0.05, 0.08));
  jack.node.rotation.y = Math.PI / 2;
  const st = stand(0.86, 0.9);
  st.position.y = -0.86;
  g.add(st);
  name.rotation.y = Math.PI;
  name.position.z = -0.231;
  const turn = new THREE2.Group();
  turn.rotation.y = Math.PI;
  while (g.children.length) turn.add(g.children[0]);
  g.add(turn);
  let lastKeys = [];
  return {
    name: "keys",
    group: g,
    jack,
    focus: V2(-0.15, 0.1, -0.06),
    size: 0.9,
    keyWorld: (i, out) => kb.keys[i].pivot.children[0].getWorldPosition(out),
    pressed: () => lastKeys,
    cue: (target) => chordOf(target),
    cueWorld: (target, out) => mean(chordOf(target).map((i) => kb.keys[i].pivot.children[0].getWorldPosition(V2())), out),
    hit(target, grade, power) {
      lastKeys = chordOf(target);
      for (const i of lastKeys) {
        const k = kb.keys[i];
        if (k) k.press = power;
      }
    },
    idle(dt, music) {
      for (const k of kb.keys) {
        k.press = Math.max(0, k.press - dt * 3);
        k.pivot.rotation.x = 0.07 * Math.min(1, k.press * 1.5);
      }
      const lv = music.melody * 8;
      meters.forEach((m, i) => m.emissiveIntensity = lv > i ? 1.6 : 0.02);
    }
  };
}
function makeBass() {
  const g = new THREE2.Group();
  const gtr = new THREE2.Group();
  gtr.rotation.set(0, -0.18, 0.42);
  g.add(gtr);
  const body = new THREE2.Shape();
  body.moveTo(-0.27, 0);
  body.bezierCurveTo(-0.27, 0.17, -0.06, 0.19, -0.02, 0.1);
  body.bezierCurveTo(0.02, 0.08, 0.06, 0.17, 0.13, 0.15);
  body.bezierCurveTo(0.15, 0.14, 0.12, 0.06, 0.09, 0.04);
  body.lineTo(0.1, -0.035);
  body.bezierCurveTo(0.12, -0.06, 0.1, -0.12, 0.06, -0.12);
  body.bezierCurveTo(0.02, -0.12, -0.02, -0.08, -0.05, -0.12);
  body.bezierCurveTo(-0.1, -0.19, -0.27, -0.17, -0.27, 0);
  const bodyG = new THREE2.ExtrudeGeometry(body, { depth: 0.045, bevelEnabled: true, bevelThickness: 8e-3, bevelSize: 8e-3, bevelSegments: 3, curveSegments: 24 });
  bodyG.translate(0, 0, -0.0225);
  const burst = (() => {
    const c = document.createElement("canvas");
    c.width = c.height = 256;
    const x = c.getContext("2d");
    const gr = x.createRadialGradient(96, 128, 8, 96, 128, 150);
    gr.addColorStop(0, "#f0b048");
    gr.addColorStop(0.42, "#d06a1e");
    gr.addColorStop(0.7, "#6e170f");
    gr.addColorStop(1, "#120606");
    x.fillStyle = gr;
    x.fillRect(0, 0, 256, 256);
    const t = new THREE2.CanvasTexture(c);
    t.colorSpace = THREE2.SRGBColorSpace;
    t.repeat.set(1 / 0.42, 1 / 0.38);
    t.offset.set(0.27 / 0.42, 0.5);
    return t;
  })();
  const bodyM = new THREE2.Mesh(bodyG, new THREE2.MeshStandardMaterial({ map: burst, roughness: 0.22, metalness: 0.1 }));
  bodyM.castShadow = true;
  gtr.add(bodyM);
  const guard = new THREE2.Shape();
  guard.moveTo(-0.19, 0.05);
  guard.bezierCurveTo(-0.12, 0.12, -0.02, 0.1, 0, 0.06);
  guard.lineTo(0.08, 0.05);
  guard.lineTo(0.08, -0.04);
  guard.bezierCurveTo(0.02, -0.1, -0.06, -0.09, -0.1, -0.11);
  guard.bezierCurveTo(-0.16, -0.13, -0.2, -0.06, -0.19, 0.05);
  const gm = new THREE2.Mesh(new THREE2.ShapeGeometry(guard, 20), new THREE2.MeshStandardMaterial({ color: 15524550, roughness: 0.4 }));
  gm.position.z = 0.0315;
  gtr.add(gm);
  const blackM = new THREE2.MeshStandardMaterial({ color: 855309, roughness: 0.4 });
  for (const [x, y] of [[-0.075, 0.018], [-0.06, -0.018]]) {
    const pu = new THREE2.Mesh(new THREE2.BoxGeometry(0.022, 0.036, 0.01), blackM);
    pu.position.set(x, y, 0.036);
    gtr.add(pu);
  }
  const chromeM = new THREE2.MeshStandardMaterial({ color: 14606046, metalness: 1, roughness: 0.2 });
  const bridge = new THREE2.Mesh(new THREE2.BoxGeometry(0.035, 0.07, 8e-3), chromeM);
  bridge.position.set(-0.2, 0, 0.034);
  gtr.add(bridge);
  for (let i = 0; i < 3; i++) {
    const k = new THREE2.Mesh(new THREE2.CylinderGeometry(0.01, 0.01, 0.012, 16), blackM);
    k.rotation.x = Math.PI / 2;
    k.position.set(-0.17 + i * 0.03, -0.085, 0.036);
    gtr.add(k);
  }
  const maple = new THREE2.MeshStandardMaterial({ color: 14201462, roughness: 0.4 });
  const NUT = 0.73, BR = -0.2, SCALE = NUT - BR;
  const neck = new THREE2.Mesh(new THREE2.BoxGeometry(NUT - 0.08, 0.045, 0.024), maple);
  neck.position.set((NUT + 0.08) / 2, 0, 0.012);
  neck.castShadow = true;
  gtr.add(neck);
  const board = new THREE2.Mesh(new THREE2.BoxGeometry(NUT - 0.1, 0.043, 6e-3), new THREE2.MeshStandardMaterial({ color: 3809300, roughness: 0.6 }));
  board.position.set((NUT + 0.1) / 2, 0, 0.027);
  gtr.add(board);
  const fretX = (n) => NUT - SCALE * (1 - Math.pow(2, -n / 12));
  for (let n = 1; n <= 20; n++) {
    const f = new THREE2.Mesh(new THREE2.BoxGeometry(2e-3, 0.043, 2e-3), chromeM);
    f.position.set(fretX(n), 0, 0.031);
    gtr.add(f);
  }
  for (const n of [3, 5, 7, 9, 12]) {
    const d = new THREE2.Mesh(new THREE2.CircleGeometry(4e-3, 12), new THREE2.MeshStandardMaterial({ color: 15524550 }));
    d.position.set((fretX(n) + fretX(n - 1)) / 2, 0, 0.0305);
    gtr.add(d);
  }
  const head = new THREE2.Mesh(new THREE2.BoxGeometry(0.19, 0.075, 0.018), maple);
  head.position.set(NUT + 0.095, 0.012, 0.01);
  gtr.add(head);
  for (let i = 0; i < 4; i++) {
    const tn = new THREE2.Mesh(new THREE2.CylinderGeometry(8e-3, 8e-3, 0.03, 10), chromeM);
    tn.position.set(NUT + 0.04 + i * 0.042, 0.048, 0.012);
    gtr.add(tn);
  }
  const strings = [];
  for (let i = 0; i < 4; i++) {
    const st = new THREE2.Mesh(new THREE2.CylinderGeometry(11e-4 + 3e-4 * (3 - i), 11e-4 + 3e-4 * (3 - i), SCALE, 6), chromeM);
    st.rotation.z = Math.PI / 2;
    const y = -0.0135 + i * 9e-3;
    st.position.set((NUT + BR) / 2, y, 0.037);
    gtr.add(st);
    strings.push({ m: st, y, amp: 0 });
  }
  const jack = jackOn(gtr, V2(-0.2, -0.135, 0.012));
  jack.node.rotation.x = 0.9;
  let fret = 5, fretTo = 5, str = 1;
  const at = (x, y, z, out) => out.set(x, y, z).applyMatrix4(gtr.matrixWorld);
  return {
    name: "bass",
    group: g,
    jack,
    focus: V2(0, 0.03, 0.04),
    size: 0.65,
    fretWorld: (out) => at(fretX(fret) + 0.025, strings[str].y, 0.04, out),
    pluckWorld: (out) => at(-0.1, strings[str].y, 0.04, out),
    pinWorld: (which) => which === "tail" ? at(-0.275, 0, 0, V2()) : at(0.135, 0.152, 0, V2()),
    cueWorld: (target, out) => at(-0.1, strings[stringOf(target)].y, 0.04, out),
    hit(target, grade, power) {
      const p = target?.p ?? 40;
      str = stringOf(target);
      fretTo = ((p - 28) % 9 + 9) % 9 + 1;
      strings[str].amp = power;
    },
    idle(dt, music) {
      fret += (fretTo - fret) * Math.min(1, dt * 14);
      const t = performance.now() / 1e3;
      for (const s of strings) {
        s.amp *= Math.exp(-dt * 3);
        s.m.position.y = s.y + 16e-4 * s.amp * Math.sin(t * 160 + s.y * 900);
        s.m.scale.x = 1 + 1.2 * s.amp;
      }
    }
  };
}
function makeMic() {
  const g = new THREE2.Group();
  const metal = mat("stand", () => new THREE2.MeshStandardMaterial({ color: 1776413, metalness: 0.8, roughness: 0.45 }));
  const base = new THREE2.Mesh(new THREE2.CylinderGeometry(0.16, 0.18, 0.025, 32), metal);
  base.position.y = -1.3;
  base.castShadow = true;
  g.add(base);
  const pole = new THREE2.Mesh(new THREE2.CylinderGeometry(0.012, 0.012, 1.24, 10), metal);
  pole.position.y = -0.68;
  g.add(pole);
  const head = new THREE2.Group();
  g.add(head);
  const handle = new THREE2.Mesh(new THREE2.CylinderGeometry(0.022, 0.016, 0.17, 20), new THREE2.MeshStandardMaterial({ color: 1381653, metalness: 0.5, roughness: 0.4 }));
  handle.position.y = -0.03;
  head.add(handle);
  const tape = new THREE2.Mesh(new THREE2.CylinderGeometry(0.0235, 0.022, 0.06, 20), new THREE2.MeshStandardMaterial({ color: 14275261, roughness: 0.95 }));
  tape.position.y = -0.04;
  head.add(tape);
  const grilleMat = new THREE2.MeshStandardMaterial({ color: 10132122, metalness: 0.9, roughness: 0.35, emissive: 16767392, emissiveIntensity: 0 });
  const grille = new THREE2.Mesh(new THREE2.SphereGeometry(0.034, 24, 16), grilleMat);
  grille.position.y = 0.075;
  head.add(grille);
  head.rotation.x = -0.35;
  const onAir = new THREE2.MeshStandardMaterial({ color: 2228224, emissive: 16722714, emissiveIntensity: 0.1 });
  const lamp = new THREE2.Mesh(new THREE2.BoxGeometry(0.05, 0.02, 0.012), onAir);
  lamp.position.set(0, -0.12, 0.022);
  g.add(lamp);
  const jack = jackOn(g, V2(0, -0.15, 0.03));
  let flare = 0, wob = 0;
  return {
    name: "mic",
    group: g,
    jack,
    focus: V2(0, -0.02, 0),
    size: 0.45,
    handleWorld: (out) => handle.getWorldPosition(out),
    cueWorld: (target, out) => handle.getWorldPosition(out),
    // on the mic in her hand, not over her face
    cueSize: 0.6,
    hit(target, grade, power) {
      flare = power;
      wob = 0.08 * power;
      onAir.emissiveIntensity = 2.5;
    },
    idle(dt, music) {
      flare = Math.max(0, flare - dt * 3.5);
      grilleMat.emissiveIntensity = 1.6 * flare;
      wob *= Math.exp(-dt * 6);
      head.rotation.z = Math.sin(performance.now() / 70) * wob;
      onAir.emissiveIntensity = Math.max(0.1 + music.voice * 0.8, onAir.emissiveIntensity - dt * 4);
    }
  };
}
function makeDecks() {
  const g = new THREE2.Group();
  const shell = new THREE2.MeshStandardMaterial({ color: 1710620, metalness: 0.55, roughness: 0.4 });
  const face = new THREE2.MeshStandardMaterial({ color: 1118483, metalness: 0.3, roughness: 0.55 });
  const silver = new THREE2.MeshStandardMaterial({ color: 12105912, metalness: 1, roughness: 0.25 });
  const knobM = new THREE2.MeshStandardMaterial({ color: 2763309, metalness: 0.4, roughness: 0.5 });
  const capM = new THREE2.MeshStandardMaterial({ color: 14276303, roughness: 0.5 });
  const slot = (w, d, x, z, parent) => {
    const m = new THREE2.Mesh(new THREE2.BoxGeometry(w, 4e-3, d), new THREE2.MeshBasicMaterial({ color: 328965 }));
    m.position.set(x, 0.082, z);
    parent.add(m);
    return m;
  };
  const slab = new THREE2.Mesh(new RoundedBoxGeometry(1, 0.03, 0.46, 2, 8e-3), new THREE2.MeshStandardMaterial({ color: 2827296, roughness: 0.8 }));
  slab.position.y = -0.015;
  g.add(slab);
  const wave = waveformTexture();
  const players = [-1, 1].map((side) => {
    const u = new THREE2.Group();
    u.position.x = side * 0.33;
    g.add(u);
    const body = new THREE2.Mesh(new RoundedBoxGeometry(0.3, 0.08, 0.42, 3, 0.012), shell);
    body.position.y = 0.04;
    body.castShadow = true;
    u.add(body);
    const jog = new THREE2.Group();
    jog.position.set(-0.01, 0.084, 0.05);
    u.add(jog);
    jog.add(new THREE2.Mesh(new THREE2.CylinderGeometry(0.105, 0.108, 0.014, 48), silver));
    const top = new THREE2.Mesh(new THREE2.CylinderGeometry(0.094, 0.094, 6e-3, 48), face);
    top.position.y = 8e-3;
    jog.add(top);
    const ringM = new THREE2.MeshStandardMaterial({ color: 661536, emissive: 3848447, emissiveIntensity: 0.6 });
    const disp = new THREE2.Mesh(new THREE2.CylinderGeometry(0.034, 0.034, 4e-3, 32), ringM);
    disp.position.y = 0.012;
    jog.add(disp);
    const mark = new THREE2.Mesh(new THREE2.BoxGeometry(4e-3, 4e-3, 0.03), new THREE2.MeshBasicMaterial({ color: 15921386 }));
    mark.position.set(0, 0.013, 0.065);
    jog.add(mark);
    const screen = new THREE2.Mesh(new THREE2.PlaneGeometry(0.2, 0.09), new THREE2.MeshBasicMaterial({ map: wave, toneMapped: false }));
    screen.position.set(-0.01, 0.1, -0.14);
    screen.rotation.x = -Math.PI / 2 + 0.55;
    u.add(screen);
    const bezel = new THREE2.Mesh(new THREE2.BoxGeometry(0.22, 0.012, 0.11), face);
    bezel.position.set(-0.01, 0.092, -0.14);
    bezel.rotation.x = 0.55;
    u.add(bezel);
    const btn = (color, x, z) => {
      const m = new THREE2.MeshStandardMaterial({ color: 1118481, emissive: color, emissiveIntensity: 0.4 });
      const b = new THREE2.Mesh(new THREE2.CylinderGeometry(0.018, 0.018, 0.01, 20), m);
      b.position.set(x, 0.085, z);
      u.add(b);
      return m;
    };
    const play = btn(3997546, -0.11, 0.17), cue = btn(16752672, -0.11, 0.125);
    slot(0.01, 0.15, 0.125, 0.07, u);
    const pitch = new THREE2.Mesh(new THREE2.BoxGeometry(0.03, 0.014, 0.018), capM);
    pitch.position.set(0.125, 0.09, 0.07);
    u.add(pitch);
    return { jog, play, cue, ringM };
  });
  const mix = new THREE2.Group();
  g.add(mix);
  const mb = new THREE2.Mesh(new RoundedBoxGeometry(0.34, 0.08, 0.42, 3, 0.012), shell);
  mb.position.y = 0.04;
  mb.scale.x = 0.95;
  mix.add(mb);
  for (const cx of [-0.06, 0.06]) {
    for (let k = 0; k < 4; k++) {
      const kn = new THREE2.Mesh(new THREE2.CylinderGeometry(0.013, 0.015, 0.016, 16), knobM);
      kn.position.set(cx, 0.088, -0.15 + k * 0.045);
      mix.add(kn);
    }
    slot(8e-3, 0.1, cx, 0.09, mix);
    const fader = new THREE2.Mesh(new THREE2.BoxGeometry(0.026, 0.016, 0.014), capM);
    fader.position.set(cx, 0.09, 0.07);
    mix.add(fader);
  }
  slot(0.1, 8e-3, 0, 0.175, mix);
  const xf = new THREE2.Mesh(new THREE2.BoxGeometry(0.016, 0.016, 0.026), capM);
  xf.position.set(0, 0.09, 0.175);
  mix.add(xf);
  const leds = [];
  for (const cx of [-0.012, 0.012]) for (let k = 0; k < 9; k++) {
    const m = new THREE2.MeshStandardMaterial({ color: 328965, emissive: k > 7 ? 16722463 : k > 5 ? 16756768 : 3997546, emissiveIntensity: 0.05 });
    const l = new THREE2.Mesh(new THREE2.BoxGeometry(8e-3, 4e-3, 8e-3), m);
    l.position.set(cx, 0.083, 0.03 - k * 0.012);
    mix.add(l);
    leds.push({ m, k });
  }
  const jack = jackOn(g, V2(0.49, 0.04, 0.1));
  jack.node.rotation.y = Math.PI / 2;
  const st = stand(0.92, 0.85);
  st.position.y = -0.92;
  g.add(st);
  const turn = new THREE2.Group();
  turn.rotation.y = Math.PI;
  while (g.children.length) turn.add(g.children[0]);
  g.add(turn);
  const platter = players[0].jog;
  let scratch = 0, flash = 0;
  return {
    name: "decks",
    group: g,
    jack,
    focus: V2(0.05, 0.1, -0.02),
    size: 0.62,
    platterWorld: (out) => platter.getWorldPosition(out),
    cueWorld: (target, out) => platter.localToWorld(out.set(0.05, 0.02, 0.04)),
    hit(target, grade, power) {
      scratch = power;
      flash = 1;
    },
    idle(dt, music) {
      scratch = Math.max(0, scratch - dt * 3);
      flash = Math.max(0, flash - dt * 4);
      const spin = music.playing ? 3.49 : 0;
      platter.rotation.y -= dt * spin * (1 - scratch * 1.8);
      players[1].jog.rotation.y -= dt * spin;
      const pulse = Math.max(0, 1 - (music.beatPhase || 0) * 3);
      for (const P of players) {
        P.play.emissiveIntensity = 0.5 + 1.5 * pulse;
        P.ringM.emissiveIntensity = 0.5 + 1.2 * flash;
      }
      players[0].cue.emissiveIntensity = 0.4 + 2 * flash;
      const lvl = Math.min(1, 0.35 + 0.5 * (music.energy || 0) + 0.4 * (music.kick || 0));
      for (const L of leds) L.m.emissiveIntensity = L.k / 9 < lvl ? 2.2 : 0.05;
    }
  };
}
function waveformTexture() {
  const c = document.createElement("canvas");
  c.width = 256;
  c.height = 112;
  const g = c.getContext("2d");
  g.fillStyle = "#05070c";
  g.fillRect(0, 0, 256, 112);
  let s = 9;
  const r = () => (s = s * 16807 % 2147483647) / 2147483647;
  for (let x = 6; x < 250; x += 2) {
    const h = 6 + r() * 26 * (0.6 + 0.4 * Math.sin(x / 19));
    g.fillStyle = x < 128 ? "#ff9a3c" : "#3ab8ff";
    g.fillRect(x, 44 - h, 1.5, h * 2);
  }
  g.fillStyle = "#f2f0ea";
  g.fillRect(127, 8, 2, 72);
  g.fillStyle = "#9aa4b0";
  g.fillRect(6, 92, 244, 4);
  g.fillStyle = "#ff9a3c";
  g.fillRect(6, 92, 110, 4);
  const t = new THREE2.CanvasTexture(c);
  t.colorSpace = THREE2.SRGBColorSpace;
  return t;
}
function createWorld(canvas2) {
  const renderer = new THREE2.WebGLRenderer({ canvas: canvas2, antialias: true, powerPreference: "high-performance" });
  renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE2.PCFSoftShadowMap;
  renderer.toneMapping = THREE2.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  const scene = new THREE2.Scene();
  scene.background = new THREE2.Color(460298);
  scene.fog = new THREE2.FogExp2(1182736, 0.055);
  const camera = new THREE2.PerspectiveCamera(46, 1, 0.03, 80);
  const concrete = noiseTexture(256, 92, 38, { scratch: 120, seed: 7 });
  concrete.repeat.set(7, 3);
  const wallM = new THREE2.MeshStandardMaterial({ color: 9078144, map: concrete, roughness: 0.92 });
  const floorT = noiseTexture(256, 70, 30, { scratch: 200, seed: 3 });
  floorT.repeat.set(8, 8);
  const floorM = new THREE2.MeshStandardMaterial({ color: 5591116, map: floorT, roughness: 0.7, metalness: 0.1 });
  const W = 11, D = 11.5, H = 4.2, ZC = 2.95;
  const floor = new THREE2.Mesh(new THREE2.PlaneGeometry(W, D), floorM);
  floor.rotation.x = -Math.PI / 2;
  floor.position.z = ZC;
  floor.receiveShadow = true;
  scene.add(floor);
  const stageM = new THREE2.MeshStandardMaterial({ color: 1841174, roughness: 0.55 });
  const stage = new THREE2.Mesh(new THREE2.BoxGeometry(7.4, 0.36, 2.9), stageM);
  stage.position.set(0, 0.18, -0.6);
  stage.receiveShadow = true;
  stage.castShadow = true;
  scene.add(stage);
  const rug = new THREE2.Mesh(new THREE2.PlaneGeometry(5.6, 2.2), new THREE2.MeshStandardMaterial({ map: rugTexture(), roughness: 1 }));
  rug.rotation.x = -Math.PI / 2;
  rug.position.set(0, 0.362, -0.45);
  rug.receiveShadow = true;
  scene.add(rug);
  for (const s of [-1, 1]) {
    const side = new THREE2.Mesh(new THREE2.PlaneGeometry(D, H), wallM);
    side.position.set(s * W / 2, H / 2, ZC);
    side.rotation.y = -s * Math.PI / 2;
    side.receiveShadow = true;
    scene.add(side);
  }
  const ceil = new THREE2.Mesh(new THREE2.PlaneGeometry(W, D), wallM);
  ceil.position.set(0, H, ZC);
  ceil.rotation.x = Math.PI / 2;
  scene.add(ceil);
  const BACK = -2.15;
  for (const s of [-1, 1]) {
    const pier = new THREE2.Mesh(new THREE2.BoxGeometry(1.3, H, 0.4), wallM);
    pier.position.set(s * (W / 2 - 0.65), H / 2, BACK - 0.2);
    scene.add(pier);
  }
  const lintel = new THREE2.Mesh(new THREE2.BoxGeometry(W, 0.7, 0.4), wallM);
  lintel.position.set(0, H - 0.35, BACK - 0.2);
  scene.add(lintel);
  const shutterT = shutterTexture();
  const shutterM = new THREE2.MeshStandardMaterial({ map: shutterT, roughness: 0.55, metalness: 0.6, color: 10131084 });
  const shutterH = H - 0.7;
  const shutter = new THREE2.Mesh(new THREE2.BoxGeometry(W - 2.6, shutterH, 0.05), shutterM);
  shutter.position.set(0, shutterH / 2, BACK - 0.05);
  shutter.receiveShadow = true;
  scene.add(shutter);
  const panel = new THREE2.Mesh(new RoundedBoxGeometry(1, 0.5, 0.1, 2, 0.02), new THREE2.MeshStandardMaterial({ color: 2105378, metalness: 0.6, roughness: 0.4 }));
  panel.position.set(-W / 2 + 0.65, 1.9, BACK + 0.06);
  scene.add(panel);
  const panelLabel = new THREE2.Mesh(new THREE2.PlaneGeometry(0.8, 0.12), new THREE2.MeshBasicMaterial({ map: labelTexture("PATCH  1 2 3 4 5", { fg: "#111", font: '60px "Permanent Marker", sans-serif', w: 768, h: 112 }) }));
  panelLabel.position.set(panel.position.x, 2.2, BACK + 0.115);
  scene.add(panelLabel);
  const outside = new THREE2.Group();
  scene.add(outside);
  const pit = new THREE2.Mesh(new THREE2.PlaneGeometry(40, 30), new THREE2.MeshStandardMaterial({ color: 723468, roughness: 0.4, metalness: 0.4 }));
  pit.rotation.x = -Math.PI / 2;
  pit.position.set(0, -0.9, -17);
  outside.add(pit);
  const crowdN = 340;
  const body = new THREE2.CapsuleGeometry(0.2, 0.75, 4, 10);
  const crowdM = new THREE2.MeshStandardMaterial({ color: 1381143, roughness: 0.8 });
  const crowd = new THREE2.InstancedMesh(body, crowdM, crowdN);
  const heads = new THREE2.InstancedMesh(new THREE2.SphereGeometry(0.14, 12, 10), crowdM, crowdN);
  const phones = new THREE2.InstancedMesh(new THREE2.PlaneGeometry(0.08, 0.14), new THREE2.MeshBasicMaterial({ color: 14674431 }), crowdN);
  const people = [];
  let seed = 11;
  const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  for (let i = 0; i < crowdN; i++) {
    const x = (rnd() - 0.5) * 16, z = -3.2 - rnd() * 16;
    people.push({ x, z, ph: rnd() * Math.PI * 2, amp: 0.08 + rnd() * 0.16, phone: rnd() < 0.18, arms: rnd() < 0.35 });
  }
  outside.add(crowd, heads, phones);
  const aisleX = (z) => -1.6 + (z - 1.8) * 0.38 + 0.25 * Math.sin(z * 1.7);
  const frontN = 150, front = [];
  const frontM = new THREE2.MeshStandardMaterial({ color: 854798, roughness: 0.9 });
  const frontBody = new THREE2.InstancedMesh(body, frontM, frontN), frontHead = new THREE2.InstancedMesh(new THREE2.SphereGeometry(0.14, 12, 10), frontM, frontN);
  const frontPhone = new THREE2.InstancedMesh(new THREE2.PlaneGeometry(0.08, 0.14), new THREE2.MeshBasicMaterial({ color: 14674431 }), frontN);
  for (let tries = 0; front.length < frontN && tries < 4e3; tries++) {
    const x = (rnd() - 0.5) * 10, z = 2 + rnd() * 6.2;
    if (Math.abs(x - aisleX(z)) < 0.5) continue;
    if (front.some((q) => Math.hypot(q.x - x, q.z - z) < 0.42)) continue;
    front.push({ x, z, s: 0.9 + rnd() * 0.22, ph: rnd() * Math.PI * 2, amp: 0.05 + rnd() * 0.1, phone: rnd() < 0.15, lean: 0 });
  }
  frontBody.count = frontHead.count = frontPhone.count = front.length;
  for (const m of [frontBody, frontHead]) m.castShadow = true;
  scene.add(frontBody, frontHead, frontPhone);
  const stageGlow = new THREE2.PointLight(16754784, 7, 9, 1.4);
  stageGlow.position.set(0, 1.8, 1);
  scene.add(stageGlow);
  for (const fx of [-2.6, 0.3, 3]) {
    const fl = new THREE2.SpotLight(16763024, 9, 5, 0.9, 0.7, 1.5);
    fl.position.set(fx, 0.42, 0.95);
    fl.target.position.set(fx * 1.05, 1.3, -0.7);
    const can = new THREE2.Mesh(new THREE2.CylinderGeometry(0.06, 0.08, 0.1, 12), new THREE2.MeshStandardMaterial({ color: 1118481, emissive: 16756848, emissiveIntensity: 0.6 }));
    can.position.set(fx, 0.41, 0.97);
    can.rotation.x = 0.6;
    scene.add(fl, fl.target, can);
  }
  const strobes = [];
  for (let i = 0; i < 6; i++) {
    const sp = new THREE2.SpotLight(i % 2 ? 16777215 : 16722714, 0, 30, 0.35, 0.6, 1.2);
    sp.position.set(-7 + i * 2.8, 6, -14);
    sp.target.position.set(-3 + i * 1.2, -0.9, -6);
    outside.add(sp, sp.target);
    strobes.push(sp);
  }
  const beams = [];
  const beamG = new THREE2.ConeGeometry(1.6, 9, 24, 1, true);
  beamG.translate(0, -4.5, 0);
  for (let i = 0; i < 6; i++) {
    const m = new THREE2.MeshBasicMaterial({ color: i % 2 ? 16777215 : 16726815, transparent: true, opacity: 0, blending: THREE2.AdditiveBlending, depthWrite: false, side: THREE2.DoubleSide });
    const b = new THREE2.Mesh(beamG, m);
    b.position.set(-7 + i * 2.8, 6, -14);
    b.lookAt(-3 + i * 1.2, -0.9, -6);
    b.rotateX(-Math.PI / 2);
    outside.add(b);
    beams.push(m);
  }
  const ambient = new THREE2.HemisphereLight(3812394, 657416, 0.55);
  scene.add(ambient);
  const key = new THREE2.SpotLight(C.tungsten, 26, 12, 0.75, 0.5, 1.4);
  key.position.set(1.2, 3.9, 2);
  key.target.position.set(0, 0.8, -0.4);
  key.castShadow = true;
  key.shadow.mapSize.set(1024, 1024);
  key.shadow.bias = -4e-4;
  scene.add(key, key.target);
  const bulbs = [], bulbAt = [];
  for (const [x, z] of [[-2.6, -0.2], [0.2, 0.6], [2.8, -0.4]]) {
    const cord = new THREE2.Mesh(new THREE2.CylinderGeometry(4e-3, 4e-3, 1.2, 6), new THREE2.MeshBasicMaterial({ color: 1118481 }));
    cord.position.set(x, H - 0.6, z);
    scene.add(cord);
    const bm = new THREE2.MeshStandardMaterial({ color: 16769200, emissive: 16752704, emissiveIntensity: 2 });
    const bulb = new THREE2.Mesh(new THREE2.SphereGeometry(0.05, 16, 12), bm);
    bulb.position.set(x, H - 1.25, z);
    scene.add(bulb);
    bulbAt.push(bulb.position.clone());
    const pl = new THREE2.PointLight(C.tungsten, 3.2, 5.5, 1.6);
    pl.position.copy(bulb.position);
    scene.add(pl);
    bulbs.push({ m: bm, l: pl });
  }
  const neonM = new THREE2.MeshStandardMaterial({ color: 663560, emissive: C.neon, emissiveIntensity: 1.2 });
  const neon = new THREE2.Mesh(new THREE2.CylinderGeometry(0.022, 0.022, 2.6, 12), neonM);
  neon.rotation.z = Math.PI / 2;
  neon.position.set(0, 3.35, BACK + 0.05);
  scene.add(neon);
  const neonL = new THREE2.PointLight(C.neon, 2, 6, 1.5);
  neonL.position.set(0, 3.2, BACK + 0.4);
  scene.add(neonL);
  const emergency = new THREE2.PointLight(C.emergency, 1.4, 9, 1.4);
  emergency.position.set(W / 2 - 0.4, 3.4, 2.6);
  scene.add(emergency);
  const emM = new THREE2.MeshStandardMaterial({ color: 2228224, emissive: C.emergency, emissiveIntensity: 2.2 });
  const emBox = new THREE2.Mesh(new THREE2.BoxGeometry(0.22, 0.12, 0.08), emM);
  emBox.position.set(W / 2 - 0.05, 3.4, 2.6);
  scene.add(emBox);
  const wash = new THREE2.PointLight(16724064, 0, 12, 1.2);
  wash.position.set(0, 2.6, -1.2);
  scene.add(wash);
  const STAGE_Y = 0.36;
  const inst = {
    bass: makeBass(),
    pads: makePads(),
    mic: makeMic(),
    keys: makeKeys(),
    decks: makeDecks()
  };
  const spots = {
    bass: { p: V2(-2.5, STAGE_Y + 1, -0.42), ry: 0.28 },
    pads: { p: V2(-1, STAGE_Y + 0.92, -0.3), ry: 0.1 },
    mic: { p: V2(0.35, STAGE_Y + 1.32, 0.35), ry: 0 },
    keys: { p: V2(1.55, STAGE_Y + 0.86, -0.35), ry: -0.12 },
    decks: { p: V2(3, STAGE_Y + 0.92, -0.75), ry: -0.35 }
  };
  for (const [n, s] of Object.entries(spots)) {
    const I = inst[n];
    I.group.position.copy(s.p);
    I.group.rotation.y = s.ry;
    scene.add(I.group);
    I.group.traverse((o) => {
      if (o.isMesh) {
        o.castShadow = true;
        o.receiveShadow = true;
      }
    });
  }
  scene.updateMatrixWorld(true);
  const cableM = new THREE2.MeshStandardMaterial({ color: 855311, roughness: 0.45, metalness: 0.2 });
  const order = ["bass", "pads", "mic", "keys", "decks"];
  order.forEach((n, i) => {
    const I = inst[n];
    const jack = I.jack.node.getWorldPosition(V2());
    const out = V2(1, 0, 0).applyQuaternion(I.jack.node.getWorldQuaternion(new THREE2.Quaternion())).multiplyScalar(-1);
    const dirOut = V2(0, 0, 1).applyQuaternion(I.jack.node.getWorldQuaternion(new THREE2.Quaternion()));
    const start = V2(panel.position.x - 0.36 + i * 0.18, 1.72, BACK + 0.12);
    const floorY = STAGE_Y + 0.012;
    const foot = V2(jack.x + dirOut.x * 0.5 + (i - 2) * 0.05, floorY, jack.z + 0.55 + dirOut.z * 0.3);
    const pts = [
      start,
      V2(start.x + 0.05, 0.9, BACK + 0.16),
      V2(start.x + 0.25, floorY, BACK + 0.5),
      V2((start.x + foot.x) / 2, floorY, (BACK + 0.6 + foot.z) / 2 + 0.2 * Math.sin(i * 2)),
      V2(foot.x, floorY, foot.z),
      V2(foot.x * 0.6 + jack.x * 0.4 + dirOut.x * 0.25, floorY + 0.06, foot.z * 0.55 + jack.z * 0.45 + dirOut.z * 0.25),
      V2(jack.x + dirOut.x * 0.32, jack.y - 0.35, jack.z + dirOut.z * 0.32 + 0.05),
      V2(jack.x + dirOut.x * 0.11, jack.y - 0.02, jack.z + dirOut.z * 0.11),
      jack.clone().add(dirOut.clone().multiplyScalar(0.06))
    ];
    const curve = new THREE2.CatmullRomCurve3(pts, false, "centripetal", 0.5);
    const tube = new THREE2.Mesh(new THREE2.TubeGeometry(curve, 220, 0.011, 8, false), cableM);
    tube.castShadow = true;
    scene.add(tube);
    const len = curve.getLength();
    I.cable = { curve, len, runFrom: Math.max(0, 1 - 2.7 / len) };
    I.jackWorld = jack;
  });
  const band = createBand({ scene, inst, spots, stageY: STAGE_Y });
  const ringG = new THREE2.RingGeometry(0.86, 1, 56), goalG = new THREE2.RingGeometry(0.93, 1, 56), cues = [];
  for (let i = 0; i < 6; i++) {
    const ring = new THREE2.Mesh(ringG, new THREE2.MeshBasicMaterial({ color: 16777215, transparent: true, depthTest: false, depthWrite: false, blending: THREE2.AdditiveBlending }));
    const dot = new THREE2.Sprite(new THREE2.SpriteMaterial({ color: 16777215, transparent: true, depthTest: false, depthWrite: false, blending: THREE2.AdditiveBlending }));
    const goal = new THREE2.Mesh(goalG, new THREE2.MeshBasicMaterial({ color: 16777215, transparent: true, depthTest: false, depthWrite: false, blending: THREE2.AdditiveBlending }));
    ring.renderOrder = dot.renderOrder = goal.renderOrder = 20;
    ring.visible = dot.visible = goal.visible = false;
    scene.add(ring, dot, goal);
    cues.push({ ring, dot, goal });
  }
  const rim = new THREE2.SpotLight(16724064, 0, 9, 0.9, 0.6, 1.3);
  rim.position.set(0, 3.3, -2.3);
  rim.target.position.set(0.3, 1.2, -0.2);
  scene.add(rim, rim.target);
  const bandStrobe = new THREE2.SpotLight(16777215, 0, 10, 0.85, 0.35, 1.2);
  bandStrobe.position.set(-0.6, 3.6, 0.6);
  bandStrobe.target.position.set(0.3, 1.1, -0.4);
  scene.add(bandStrobe, bandStrobe.target);
  const faces = new THREE2.SpotLight(16757370, 0, 7, 0.75, 0.7, 1.4);
  faces.position.set(0.2, 2.2, 2.6);
  faces.target.position.set(0.3, 1.45, -0.5);
  scene.add(faces, faces.target);
  const pulseG = new THREE2.SphereGeometry(0.03, 16, 12);
  const glowT = glowTexture();
  const pool = [];
  for (let i = 0; i < 24; i++) {
    const m = new THREE2.MeshBasicMaterial({ color: C.pulse });
    const s = new THREE2.Mesh(pulseG, m);
    const halo = new THREE2.Sprite(new THREE2.SpriteMaterial({ map: glowT, color: C.jack, transparent: true, blending: THREE2.AdditiveBlending, depthWrite: false }));
    halo.scale.setScalar(0.16);
    s.add(halo);
    const trail = [];
    for (let k = 0; k < 5; k++) {
      const tm = new THREE2.Mesh(pulseG, new THREE2.MeshBasicMaterial({ color: C.jack, transparent: true, opacity: 0.5 - k * 0.09 }));
      tm.scale.setScalar(0.8 - k * 0.13);
      scene.add(tm);
      trail.push(tm);
    }
    s.visible = false;
    scene.add(s);
    pool.push({ s, m, halo, trail, fall: null });
  }
  const sparkN = 400;
  const sparkPos = new Float32Array(sparkN * 3), sparkCol = new Float32Array(sparkN * 3);
  const sparkG = new THREE2.BufferGeometry();
  sparkG.setAttribute("position", new THREE2.BufferAttribute(sparkPos, 3));
  sparkG.setAttribute("color", new THREE2.BufferAttribute(sparkCol, 3));
  const sparks = new THREE2.Points(sparkG, new THREE2.PointsMaterial({ size: 0.022, vertexColors: true, transparent: true, blending: THREE2.AdditiveBlending, depthWrite: false, map: glowT }));
  sparks.frustumCulled = false;
  scene.add(sparks);
  const sparkState = Array.from({ length: sparkN }, () => ({ life: 0, v: V2(), c: new THREE2.Color() }));
  let sparkHead = 0;
  function burst(at, color, n, speed) {
    const c = new THREE2.Color(color);
    for (let i = 0; i < n; i++) {
      const s = sparkState[sparkHead];
      const j = sparkHead * 3;
      sparkHead = (sparkHead + 1) % sparkN;
      s.life = 0.35 + Math.random() * 0.35;
      s.v.set(Math.random() - 0.5, Math.random() * 0.9 - 0.1, Math.random() - 0.5).normalize().multiplyScalar(speed * (0.4 + Math.random()));
      sparkPos[j] = at.x;
      sparkPos[j + 1] = at.y;
      sparkPos[j + 2] = at.z;
      s.c.copy(c);
    }
  }
  const composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));
  const bloom = new UnrealBloomPass(new THREE2.Vector2(512, 512), 0.55, 0.5, 0.82);
  composer.addPass(bloom);
  const grain = new ShaderPass({
    uniforms: { tDiffuse: { value: null }, uTime: { value: 0 }, uRed: { value: 0 }, uAmount: { value: 0.055 } },
    vertexShader: "varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }",
    fragmentShader: `uniform sampler2D tDiffuse; uniform float uTime; uniform float uRed; uniform float uAmount; varying vec2 vUv;
      float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898,78.233))+uTime*7.0)*43758.5453); }
      void main(){ vec4 c=texture2D(tDiffuse,vUv); float n=h(vUv*vec2(1280.0,720.0))-0.5; c.rgb+=n*uAmount;
        vec2 d=vUv-0.5; float v=smoothstep(0.85,0.25,length(d*vec2(0.9,1.1))); c.rgb*=mix(0.62,1.0,v);
        float e=smoothstep(0.32,0.62,length(d)); c.rgb=mix(c.rgb, vec3(0.9,0.05,0.02), e*uRed*0.55);
        gl_FragColor=c; }`
  });
  composer.addPass(grain);
  composer.addPass(new OutputPass());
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
      case "close":
        return { pos: V2(mid.x + 0.15 * side + drift, mid.y + 0.45 * far, mid.z + 1 * far), look: mid.clone().add(V2(0, -0.06, 0)) };
      case "side":
        return { pos: V2(j.x + side * 1.05 * far, j.y + 0.2 * far, j.z + 0.55 * far + drift), look: mid.clone().add(V2(0, -0.1, 0)) };
      case "low":
        return { pos: V2(mid.x - 0.4 * side + drift, STAGE_Y + 0.25, mid.z + 1.25 * far), look: mid.clone().add(V2(0, 0.08, 0)) };
      case "top":
        return topShot(I, f, j, aspect, drift);
      case "over":
      case "hero":
        return playerShot(kind, I, f, portrait, drift);
      case "rise": {
        const u = ease(clamp012(k));
        return { pos: V2(mid.x * (1 - u), mid.y + 0.5 + u * 3, mid.z + 1.3 - u * 0.3), look: V2(mid.x * (1 - u), STAGE_Y + 0.2, mid.z - u * 0.9) };
      }
      case "drop": {
        const u = ease(clamp012(k * 1.6));
        return { pos: V2(mid.x + 0.6 - u * 0.3, mid.y + 0.75 + u * 0.25, mid.z + 1.6 + u * 0.7), look: V2(mid.x * 0.8, mid.y - 0.05, mid.z - 1.4 - u * 1.2) };
      }
      case "enter": {
        const bp = lastMusic.beatPhase || 0, w = clamp012((k - 0.42) / 0.36), r = clamp012((k - 0.78) / 0.22);
        const z = 7.7 - 5.9 * (0.65 * w + 0.35 * ease(w)), x = aisleX(z), step = Math.abs(Math.sin(Math.PI * bp));
        const still = 1 - clamp012(w * 4);
        const look0 = V2(x * 0.55 + 0.35 * Math.sin(k * 7) * still, 1.3 - 0.12 * w, -0.6);
        const walk = { pos: V2(x + 0.03 * Math.sin(Math.PI * (bp + (lastMusic.beatIndex || 0))), 1.6 - 0.045 * step * (1 - still) - 0.015 * step * still, z), look: look0 };
        if (r <= 0) return { ...walk, fov: 50 };
        const e = ease(r), px = x + (1.2 - x) * e;
        return { pos: V2(px, 1.6 + 0.25 * e, z + (1.3 - z) * Math.min(1, e * 2)), look: V2(x * 0.55 + (1.9 - x * 0.55) * e, 1.2 - 0.06 * e, -0.6), fov: 50 + 8 * Math.sin(Math.PI * e) };
      }
      case "wide":
      default:
        return { pos: V2(0.4, 2.2, 5.4), look: V2(0, 1, -1) };
    }
  }
  function playerShot(kind, I, f, portrait, drift) {
    const A = band.anchor(I.name);
    if (!A) return { pos: V2(0.4, 2.2, 5.4), look: V2(0, 1, -1) };
    const { head: H2, fwd: F, right: R } = A, up = V2(0, 1, 0), k = portrait ? 1.25 : 1;
    const P = (...terms) => terms.reduce((acc, [v, m]) => acc.add(v.clone().multiplyScalar(m)), H2.clone());
    if (kind === "hero" && I.name === "decks")
      return { pos: P([F, 1.2 * k], [R, -0.1 + drift], [up, 0.05]), look: H2.clone().lerp(f, 0.5), fov: 46 };
    if (kind === "hero") {
      const side = I.name === "keys" || I.name === "decks" ? -1 : 1;
      const tall = I.name === "bass" || I.name === "mic";
      const low = tall ? -0.26 : -0.1;
      return { pos: P([F, 1 * k], [R, (0.42 + drift) * side], [up, low]), look: H2.clone().lerp(f, tall ? 0.12 : 0.3).add(V2(0, portrait ? 0.08 : 0, 0)), fov: 44 };
    }
    switch (I.name) {
      case "bass": {
        const pick = inst.bass.pluckWorld(V2());
        return { pos: P([R, -0.85 * k], [F, 0.65 * k], [up, -0.3]), look: H2.clone().lerp(pick, 0.4), fov: 48 };
      }
      case "decks":
        return { pos: P([F, 0.35 * k], [R, -1 * k], [up, 0.2]), look: H2.clone().lerp(f, 0.4), fov: 50 };
      // the side of the booth: his profile over the platter
      case "mic":
        return { pos: P([F, -0.55 * k], [R, 0.45 + drift], [up, 0.12]), look: P([F, 0.9], [up, -0.1]), fov: 52 };
      // past her shoulder to the mic & the crowd
      default: {
        const side = I.name === "keys" ? -1 : 1;
        return { pos: P([F, -0.4 * k], [R, (0.68 + drift * 0.5) * side], [up, 0.8 * k]), look: f.clone(), fov: 50 };
      }
    }
  }
  function topShot(I, f, j, aspect, drift) {
    const box = new THREE2.Box3().setFromObject(I.group);
    box.min.y = Math.max(box.min.y, f.y - 0.15);
    box.expandByPoint(j);
    const c = box.getCenter(V2()), r = box.getSize(V2()).length() * 0.5 + 0.08;
    const halfV = THREE2.MathUtils.degToRad(46 / 2), halfH = Math.atan(Math.tan(halfV) * aspect);
    const narrow = Math.min(halfH, halfV), fill = aspect < 1 ? 0.9 : 0.8;
    const ceiling = H - 0.3, dist = r / (fill * Math.tan(narrow));
    let elev = THREE2.MathUtils.degToRad(64);
    if (c.y + dist * Math.sin(elev) > ceiling) elev = Math.max(THREE2.MathUtils.degToRad(42), Math.asin(Math.min(1, (ceiling - c.y) / dist)));
    const lean = 0.12 * Math.sign(j.x - c.x || 1) + drift * 0.1;
    const at = (yaw) => V2(c.x + dist * Math.cos(elev) * Math.sin(yaw), c.y + dist * Math.sin(elev), c.z + dist * Math.cos(elev) * Math.cos(yaw));
    const clear = (p) => Math.min(...bulbAt.map((b) => new THREE2.Line3(p, c).closestPointToPoint(b, true, V2()).distanceTo(b)));
    let pos = at(lean), best = clear(pos);
    for (const d of [0.2, -0.2, 0.38, -0.38]) {
      if (best >= 0.55) break;
      const p = at(lean + d), k = clear(p);
      if (k > best + 0.05) {
        pos = p;
        best = k;
      }
    }
    const fwd = c.clone().sub(pos).normalize(), right = V2().crossVectors(fwd, V2(0, 1, 0)).normalize(), up = V2().crossVectors(right, fwd);
    const look = c.clone().add(up.multiplyScalar(pos.distanceTo(c) * Math.tan(halfV) * 0.2));
    return { pos, look };
  }
  const probe = new THREE2.PerspectiveCamera();
  function keepCue(want, I, kind) {
    if (!I.cueWorld || kind === "enter" || kind === "rise" || kind === "drop" || kind === "wide") return want;
    const spot = I.cueWorld({}, V2());
    probe.fov = want.fov || 46;
    probe.aspect = camera.aspect;
    probe.updateProjectionMatrix();
    for (let i = 0; i < 12; i++) {
      probe.position.copy(want.pos);
      probe.lookAt(want.look);
      probe.updateMatrixWorld();
      const n = spot.clone().project(probe);
      if (n.z < 1 && Math.abs(n.x) < 0.7 && n.y > -0.62 && n.y < 0.45) break;
      want.look.lerp(spot, 0.2);
      want.pos.add(want.pos.clone().sub(spot).setY(0).normalize().multiplyScalar(0.06));
    }
    return want;
  }
  function placeCamera(kind, I, k, now) {
    const want = keepCue(framing(kind, I, k, camera.aspect), I, kind);
    if (!cam.to || cam.kind !== kind || cam.inst !== I.name) {
      cam.from = cam.to ? { pos: camera.position.clone(), look: cam.look.clone() } : null;
      cam.t0 = now;
      cam.kind = kind;
      cam.inst = I.name;
    }
    cam.to = want;
    const u = cam.from ? ease(clamp012((now - cam.t0) / cam.dur)) : 1;
    const pos = cam.from ? cam.from.pos.clone().lerp(want.pos, u) : want.pos.clone();
    const look = cam.from ? cam.from.look.clone().lerp(want.look, u) : want.look.clone();
    if (cam.shake > 0) {
      pos.x += (Math.random() - 0.5) * cam.shake;
      pos.y += (Math.random() - 0.5) * cam.shake;
    }
    camera.position.copy(pos);
    cam.look = look;
    camera.lookAt(look);
    cam.fov += ((want.fov || 46) - cam.fov) * (cam.from ? u : 1);
    camera.fov = cam.fov * (1 - cam.fovPunch);
    camera.updateProjectionMatrix();
  }
  const state = { open: 0, openTarget: 0, streak: 0, dark: 0, hue: 0, outcomes: /* @__PURE__ */ new Map() };
  function resize() {
    const w = canvas2.clientWidth || window.innerWidth, h = canvas2.clientHeight || window.innerHeight;
    renderer.setSize(w, h, false);
    composer.setSize(w, h);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }
  resize();
  window.addEventListener("resize", resize);
  const dummy = new THREE2.Object3D();
  const red = new THREE2.Color(C.miss), jackCol = new THREE2.Color(C.jack), white = new THREE2.Color(C.pulse);
  return {
    THREE: THREE2,
    renderer,
    scene,
    camera,
    inst,
    resize,
    jackScreen(name) {
      const p = inst[name].jackWorld.clone().project(camera);
      return { x: (p.x + 1) / 2, y: (1 - p.y) / 2 };
    },
    hit(target, grade, name) {
      const I = inst[name];
      const power = grade === "perfect" ? 1 : grade === "good" ? 0.72 : 0.45;
      I.hit(target, grade, power);
      band.hit(name, target, grade, power);
      I.jack.lamp.emissive.copy(jackCol);
      I.jack.lamp.emissiveIntensity = 5 * power;
      burst(I.jackWorld, grade === "perfect" ? 16773312 : grade === "good" ? C.jack : 11569760, Math.round(40 * power), 1.6 * power);
      state.outcomes.set(target?.id, "hit");
      if (grade === "perfect") cam.fovPunch = 0.045;
      else if (grade === "good") cam.fovPunch = 0.028;
    },
    miss(target, name) {
      const I = inst[name];
      band.miss(name);
      I.jack.lamp.emissive.copy(red);
      I.jack.lamp.emissiveIntensity = 4;
      burst(I.jackWorld, C.miss, 14, 0.5);
      state.outcomes.set(target?.id, "miss");
      cam.shake = 0.035;
    },
    empty(name) {
      const I = inst[name];
      I.hit(null, "ok", 0.25);
      burst(I.jackWorld, 8934707, 5, 0.3);
    },
    setStreak(n) {
      state.streak = n;
    },
    reset() {
      state.outcomes.clear();
      state.streak = 0;
      band.reset();
    },
    // frame: t (song seconds), dt (seconds), music (levels), plan (current shot), targets in view
    frame({ t, dt, now, music, shot, shotK, inView, health, frozen }) {
      lastMusic = music;
      if (!frozen) {
        const sec = music.section;
        state.openTarget = sec === "drop" || sec === "chorus" ? 1 : 0;
        state.open += (state.openTarget - state.open) * Math.min(1, dt * (state.openTarget ? 2.2 : 0.8));
        shutter.position.y = shutterH / 2 + state.open * (shutterH - 0.1);
        outside.visible = state.open > 0.02;
        const dark = sec === "breakdown" ? 0.7 : sec === "build" ? 0.35 : sec === "outro" ? 0.6 : 0;
        state.dark += (dark - state.dark) * Math.min(1, dt * 1.5);
        const life = 1 - state.dark;
        key.intensity = 24 * life + 12 * music.kick * life;
        for (const b of bulbs) {
          b.l.intensity = (2.4 + 2.4 * music.kick) * (0.35 + 0.65 * life);
          b.m.emissiveIntensity = 1.2 + 2 * music.kick;
        }
        const streakGlow = Math.min(1, state.streak / 30);
        neonM.emissiveIntensity = 0.6 + 1.8 * streakGlow + 0.8 * music.hat;
        neonL.intensity = 1 + 3 * streakGlow;
        emergency.intensity = 1 + (sec === "build" ? 2.5 * (0.5 + 0.5 * Math.sin(now * 6)) : 0);
        state.hue += ((music.chordHue ?? state.hue) - state.hue) * Math.min(1, dt * 2);
        wash.color.setHSL(state.hue, 0.8, 0.5);
        wash.intensity = (1.2 + 3 * music.kick) * state.open + 0.6 * streakGlow;
        strobes.forEach((s, i) => {
          s.intensity = state.open * (i % 2 ? 60 * music.kick : 30 + 50 * music.snare);
        });
        beams.forEach((m, i) => {
          m.opacity = state.open * (0.05 + (i % 2 ? 0.12 * music.kick : 0.08 * music.hat));
        });
        crowdM.color.setRGB(0.06 + 0.05 * music.kick * state.open, 0.05, 0.07);
        for (let i = 0; i < people.length; i++) {
          const p = people[i];
          const bounce = Math.abs(Math.sin(music.beatPhase * Math.PI + p.ph * 0.15)) * p.amp * (0.4 + music.energy) * (0.3 + 0.7 * state.open);
          dummy.position.set(p.x, -0.9 + 0.58 + bounce, p.z);
          dummy.rotation.set(0, 0, Math.sin(now + p.ph) * 0.05);
          dummy.updateMatrix();
          crowd.setMatrixAt(i, dummy.matrix);
          dummy.position.y += 0.6;
          dummy.updateMatrix();
          heads.setMatrixAt(i, dummy.matrix);
          if (p.phone) {
            dummy.position.set(p.x + 0.12, -0.9 + 1.55 + bounce + (p.arms ? 0.25 : 0), p.z + 0.15);
            dummy.rotation.set(0, 0, 0);
            dummy.updateMatrix();
          } else {
            dummy.position.set(0, -50, 0);
            dummy.updateMatrix();
          }
          phones.setMatrixAt(i, dummy.matrix);
        }
        crowd.instanceMatrix.needsUpdate = heads.instanceMatrix.needsUpdate = phones.instanceMatrix.needsUpdate = true;
        const cx = camera.position.x, cz = camera.position.z, entering = shot.kind === "enter";
        for (let i = 0; i < front.length; i++) {
          const p = front[i];
          const near = entering ? Math.exp(-((p.z - cz) ** 2) / 0.6) : 0;
          p.lean += ((Math.sign(p.x - cx) || 1) * 0.22 * near - p.lean) * Math.min(1, dt * 4);
          const bounce = Math.abs(Math.sin(music.beatPhase * Math.PI + p.ph * 0.15)) * p.amp * (0.5 + music.energy) + 0.04 * music.kick;
          dummy.scale.setScalar(p.s);
          dummy.position.set(p.x + p.lean, 0.58 * p.s + bounce, p.z);
          dummy.rotation.set(0, Math.sin(now * 0.7 + p.ph) * 0.3, p.lean * 0.4);
          dummy.updateMatrix();
          frontBody.setMatrixAt(i, dummy.matrix);
          dummy.position.y += 0.6 * p.s;
          dummy.updateMatrix();
          frontHead.setMatrixAt(i, dummy.matrix);
          if (p.phone) {
            dummy.position.set(p.x + p.lean + 0.1, 1.62 * p.s + bounce + 0.2, p.z - 0.12);
            dummy.rotation.set(0, Math.PI, 0);
            dummy.updateMatrix();
          } else {
            dummy.position.set(0, -50, 0);
            dummy.updateMatrix();
          }
          frontPhone.setMatrixAt(i, dummy.matrix);
        }
        dummy.scale.setScalar(1);
        frontBody.instanceMatrix.needsUpdate = frontHead.instanceMatrix.needsUpdate = frontPhone.instanceMatrix.needsUpdate = true;
        stageGlow.intensity = 5 + 6 * music.kick;
        rim.color.setHSL(state.hue, 0.85, 0.55);
        rim.intensity = (cam.kind === "over" ? 0.25 : 1) * ((6 + 10 * music.kick) * (0.45 + 0.55 * life) + 8 * state.open + 4 * streakGlow);
        bandStrobe.intensity = state.open * (music.snare > 0.6 ? 70 * music.snare : 0) + (sec === "build" ? 25 * music.hat : 0);
        faces.intensity = (3 + 2 * music.kick) * (0.35 + 0.65 * life);
        band.update(dt, now, music, inView, state.outcomes, state.streak);
        for (const I of Object.values(inst)) {
          I.idle(dt, music);
          const L = I.jack.lamp;
          L.emissiveIntensity = Math.max(0.6, L.emissiveIntensity - dt * 9);
          if (L.emissiveIntensity <= 0.61) L.emissive.copy(jackCol);
        }
        for (let i = 0; i < sparkN; i++) {
          const s = sparkState[i], j = i * 3;
          if (s.life > 0) {
            s.life -= dt;
            s.v.y -= dt * 2.5;
            sparkPos[j] += s.v.x * dt;
            sparkPos[j + 1] += s.v.y * dt;
            sparkPos[j + 2] += s.v.z * dt;
            const a = Math.max(0, s.life * 2.2);
            sparkCol[j] = s.c.r * a;
            sparkCol[j + 1] = s.c.g * a;
            sparkCol[j + 2] = s.c.b * a;
          } else {
            sparkCol[j] = sparkCol[j + 1] = sparkCol[j + 2] = 0;
          }
        }
        sparkG.attributes.position.needsUpdate = sparkG.attributes.color.needsUpdate = true;
        cam.shake = Math.max(0, cam.shake - dt * 0.25);
        cam.fovPunch = Math.max(0, cam.fovPunch - dt * 0.25);
        grain.uniforms.uTime.value = now;
        grain.uniforms.uRed.value = health < 0.3 ? 0.5 + 0.5 * Math.sin(music.beatPhase * Math.PI * 2) : 0;
      }
      let used = 0;
      for (const a of inView) {
        const I = inst[a.target.inst || shot.inst];
        if (!I?.cable || used >= pool.length) continue;
        const P = pool[used++];
        const outcome = state.outcomes.get(a.target.id);
        if (outcome === "hit") {
          P.s.visible = false;
          P.trail.forEach((x) => x.visible = false);
          continue;
        }
        const { curve, runFrom } = I.cable;
        const u = Math.max(0, Math.min(1, a.u));
        const at = curve.getPointAt(runFrom + (1 - runFrom) * u);
        const dead = outcome === "miss";
        if (dead) {
          const f = Math.max(0, a.dt - 0.15);
          at.y -= 1.6 * f * f + 0.4 * f;
          at.x += 0.2 * f;
          P.m.color.copy(red);
          P.halo.material.color.copy(red);
        } else {
          P.m.color.copy(white);
          P.halo.material.color.copy(jackCol);
        }
        P.s.position.copy(at);
        P.s.visible = true;
        const big = (a.target.big ? 1.35 : 1) * Math.min(2.2, Math.max(1, camera.position.distanceTo(at) / 1.6));
        P.s.scale.setScalar(big * (0.8 + 0.5 * u));
        P.halo.scale.setScalar((0.1 + 0.1 * u * u) * big);
        P.trail.forEach((x, k) => {
          const uu = Math.max(0, u - (k + 1) * 0.022);
          x.position.copy(curve.getPointAt(runFrom + (1 - runFrom) * uu));
          x.visible = !dead && uu > 0;
          x.material.color.copy(jackCol);
          x.scale.setScalar((0.8 - k * 0.13) * big);
        });
      }
      for (let i = used; i < pool.length; i++) {
        pool[i].s.visible = false;
        pool[i].trail.forEach((x) => x.visible = false);
      }
      placeCamera(shot.kind, inst[shot.inst] || inst.pads, shotK, now);
      let nc = 0;
      const cued = /* @__PURE__ */ new Set();
      for (const a of inView) {
        const I = inst[a.target.inst || shot.inst];
        if (!I?.cueWorld || nc >= cues.length) continue;
        const outcome = state.outcomes.get(a.target.id);
        if (outcome === "hit" || a.u < 0) continue;
        const dead = outcome === "miss", late = Math.max(0, a.dt);
        if (dead && late > 0.35) continue;
        if (!dead && cued.has(I.name)) continue;
        if (!dead) cued.add(I.name);
        const C2 = cues[nc++], at = I.cueWorld(a.target, V2());
        if (!C2.dot.material.map) {
          C2.dot.material.map = glowT;
          C2.dot.material.needsUpdate = true;
        }
        const u = Math.min(1, a.u), v = clamp012((u - 0.5) / 0.5);
        const scale = Math.min(2.2, Math.max(1, camera.position.distanceTo(at) / 1.6)) * (a.target.big ? 1.25 : 1);
        const R = 0.05 * scale * (I.cueSize || 1), grow = 2.2, beat = v * 2, tick = Math.exp(-(beat - Math.floor(beat)) * 9) * (v < 0.999 ? 1 : 0);
        const now2 = v >= 0.97, fade = dead ? 1 - late / 0.35 : 1;
        const col = dead ? red : now2 ? white : jackCol;
        for (const m of [C2.ring, C2.goal]) {
          m.position.copy(at);
          m.quaternion.copy(camera.quaternion);
        }
        C2.goal.scale.setScalar(R * (now2 ? 1.12 : 1));
        C2.goal.material.color.copy(dead ? red : white);
        C2.goal.material.opacity = clamp012(u * 2.5) * (now2 ? 1 : 0.5) * fade;
        C2.ring.scale.setScalar(R * (1 + grow * (1 - v)) * (1 + 0.1 * tick));
        C2.ring.material.color.copy(col);
        C2.ring.material.opacity = (v > 0 ? clamp012(v * 4) : 0) * (0.7 + 0.3 * tick) * fade;
        C2.dot.position.copy(at);
        C2.dot.scale.setScalar(R * (1.2 + 1.2 * v * v + (now2 ? 1.6 : 0)));
        C2.dot.material.color.copy(col);
        C2.dot.material.opacity = clamp012(u * 2) * (0.35 + 0.65 * v) * fade;
        C2.ring.visible = C2.dot.visible = C2.goal.visible = true;
      }
      for (let i = nc; i < cues.length; i++) cues[i].ring.visible = cues[i].dot.visible = cues[i].goal.visible = false;
      composer.render();
    }
  };
}
function rugTexture() {
  const c = document.createElement("canvas");
  c.width = c.height = 512;
  const g = c.getContext("2d");
  g.fillStyle = "#4a2e26";
  g.fillRect(0, 0, 512, 512);
  let s = 5;
  const r = () => (s = s * 16807 % 2147483647) / 2147483647;
  for (let i = 0; i < 90; i++) {
    g.fillStyle = ["#a8561a", "#151515", "#a8841a"][i % 3];
    g.beginPath();
    const x = r() * 512, y = r() * 512, rad = 12 + r() * 30;
    for (let k = 0; k < 9; k++) {
      const a = k / 9 * Math.PI * 2, rr = rad * (0.6 + r() * 0.6);
      g.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
    }
    g.closePath();
    g.fill();
  }
  const t = new THREE2.CanvasTexture(c);
  t.colorSpace = THREE2.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE2.RepeatWrapping;
  t.repeat.set(2, 1);
  return t;
}
function shutterTexture() {
  const c = document.createElement("canvas");
  c.width = 64;
  c.height = 256;
  const g = c.getContext("2d");
  for (let y = 0; y < 256; y += 16) {
    const gr = g.createLinearGradient(0, y, 0, y + 16);
    gr.addColorStop(0, "#d6d2c8");
    gr.addColorStop(0.5, "#8d8a82");
    gr.addColorStop(1, "#3a3834");
    g.fillStyle = gr;
    g.fillRect(0, y, 64, 16);
  }
  g.fillStyle = "rgba(120,60,20,0.25)";
  for (let i = 0; i < 30; i++) g.fillRect(Math.random() * 64, Math.random() * 256, 2 + Math.random() * 6, 1 + Math.random() * 3);
  const t = new THREE2.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE2.RepeatWrapping;
  t.repeat.set(12, 3);
  t.colorSpace = THREE2.SRGBColorSpace;
  return t;
}
function glowTexture() {
  const c = document.createElement("canvas");
  c.width = c.height = 64;
  const g = c.getContext("2d");
  const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, "rgba(255,255,255,1)");
  gr.addColorStop(0.3, "rgba(255,255,255,0.5)");
  gr.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = gr;
  g.fillRect(0, 0, 64, 64);
  return new THREE2.CanvasTexture(c);
}

// src/game/hud.js
import * as THREE3 from "three";
import { animate } from "motion";
var FONT = '"Permanent Marker", "Marker Felt", cursive';
var GRADE = { perfect: "#ffe7a3", good: "#ffb347", ok: "#c9a27a" };
function createHud(renderer) {
  const c = document.createElement("canvas");
  const g = c.getContext("2d");
  const tex = new THREE3.CanvasTexture(c);
  tex.colorSpace = THREE3.SRGBColorSpace;
  tex.minFilter = THREE3.LinearFilter;
  const scene = new THREE3.Scene();
  const cam = new THREE3.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const quad = new THREE3.Mesh(new THREE3.PlaneGeometry(2, 2), new THREE3.MeshBasicMaterial({ map: tex, transparent: true, depthTest: false, depthWrite: false, toneMapped: false }));
  scene.add(quad);
  const S = {
    score: 0,
    shown: 0,
    combo: 0,
    comboPop: 0,
    mult: 1,
    multFlare: 0,
    health: 1,
    healthLag: 1,
    scorePop: 0,
    shake: 0,
    comboRed: 0,
    pops: [],
    flyers: [],
    marks: [],
    milestone: null,
    over: null,
    standing: null,
    finish: null
  };
  let W = 0, H = 0, u = 1;
  function size() {
    const v = renderer.getDrawingBufferSize(new THREE3.Vector2());
    if (v.x !== W || v.y !== H) {
      W = c.width = v.x;
      H = c.height = v.y;
      u = Math.min(W, H * 0.62) / 400;
    }
  }
  const strip = () => ({ x: W * 0.05, y: H * 0.125, w: W * 0.84, h: Math.max(46 * u, H * 0.07) });
  function tape(x, y, w, h, color, rot = 0) {
    g.save();
    g.translate(x + w / 2, y + h / 2);
    g.rotate(rot);
    g.fillStyle = color;
    g.shadowColor = "rgba(0,0,0,0.45)";
    g.shadowBlur = 8 * u;
    g.shadowOffsetY = 3 * u;
    g.beginPath();
    const tear = (side) => {
      const n = 7;
      for (let i = 0; i <= n; i++) {
        const yy = -h / 2 + h * i / n;
        g.lineTo(side * (w / 2 + (i % 2 ? 3 : -2) * u), yy);
      }
    };
    g.moveTo(-w / 2, -h / 2);
    g.lineTo(w / 2, -h / 2);
    tear(1);
    g.lineTo(-w / 2, h / 2);
    g.save();
    g.restore();
    for (let i = 7; i >= 0; i--) g.lineTo(-(w / 2 + (i % 2 ? 3 : -2) * u), -h / 2 + h * i / 7);
    g.closePath();
    g.fill();
    g.shadowColor = "transparent";
    g.globalAlpha = 0.07;
    g.fillStyle = "#000";
    for (let i = 0; i < 14; i++) g.fillRect(-w / 2, -h / 2 + h * i / 14, w, 1);
    g.globalAlpha = 1;
    g.restore();
  }
  function text(s, x, y, px, color, align = "left", rot = 0, alpha = 1) {
    g.save();
    g.translate(x, y);
    g.rotate(rot);
    g.globalAlpha = alpha;
    g.font = `${px}px ${FONT}`;
    g.textAlign = align;
    g.textBaseline = "middle";
    g.fillStyle = color;
    g.fillText(s, 0, 0);
    g.restore();
  }
  return {
    get state() {
      return S;
    },
    hit({ grade, points, combo, score }, at) {
      const from = S.score;
      S.score = score;
      animate(from, score, { duration: 0.35, ease: "easeOut", onUpdate: (v) => {
        S.shown = v;
      }, onComplete: () => {
        S.scorePop = 1;
      } });
      const mult = Math.min(2, 1 + combo / 50);
      if (Math.floor(mult * 10) > Math.floor(S.mult * 10)) S.multFlare = 1;
      S.mult = mult;
      S.combo = combo;
      S.comboPop = 1;
      S.comboRed = 0;
      if (at) {
        S.pops.push({ x: at.x, y: at.y, text: grade, color: GRADE[grade] || GRADE.ok, life: 1, big: grade === "perfect" ? 1.35 : grade === "good" ? 1 : 0.75 });
        S.flyers.push({ x0: at.x, y0: at.y, text: `+${points}`, color: GRADE[grade] || GRADE.ok, k: 0 });
      }
      if (combo > 0 && combo % 10 === 0) S.milestone = { text: `${combo} in a row`, life: 1 };
    },
    miss(at) {
      if (S.combo > 0) {
        S.shake = 1;
        S.comboRed = 1;
      }
      S.combo = 0;
      S.mult = 1;
      if (at) S.marks.push({ x: at.x, y: at.y, life: 1 });
    },
    empty(at) {
      if (at) S.marks.push({ x: at.x, y: at.y, life: 0.5, small: true });
    },
    setHealth(h) {
      S.health = h;
    },
    hint(k) {
      S.hint = Math.max(0, Math.min(1, k));
    },
    gameOver(score) {
      S.over = { score, k: 0 };
      S.standing = null;
    },
    finish(score) {
      S.finish = { score, k: 0 };
    },
    standing(s) {
      S.standing = s ? { s, k: 0 } : null;
    },
    reset() {
      Object.assign(S, { score: 0, shown: 0, combo: 0, mult: 1, health: 1, healthLag: 1, pops: [], flyers: [], marks: [], over: null, standing: null, finish: null, milestone: null });
    },
    draw(dt, beat) {
      size();
      g.clearRect(0, 0, W, H);
      const st = strip();
      const sh = S.shake > 0 ? (Math.random() - 0.5) * 10 * u * S.shake : 0;
      tape(st.x, st.y, st.w, st.h, "#d9d2bd", -0.012);
      const ph = st.h;
      S.scorePop = Math.max(0, S.scorePop - dt * 4);
      text(String(Math.round(S.shown)).padStart(6, "0"), st.x + 14 * u, st.y + ph * 0.52, ph * (0.62 + 0.12 * S.scorePop), "#141414", "left", -0.012);
      S.comboPop = Math.max(0, S.comboPop - dt * 5);
      S.multFlare = Math.max(0, S.multFlare - dt * 2);
      S.comboRed = Math.max(0, S.comboRed - dt * 1.2);
      const grow = Math.min(0.25, S.combo / 120);
      const comboCol = S.comboRed > 0 ? "#c8211b" : "#141414";
      text(`\xD7${S.combo}`, st.x + st.w * 0.68 + sh, st.y + ph * 0.52, ph * (0.55 + grow + 0.15 * S.comboPop), comboCol, "center", 0.02);
      text(`\xD7${S.mult.toFixed(1)}`, st.x + st.w - 12 * u, st.y + ph * 0.52, ph * (0.42 + 0.2 * S.multFlare), S.multFlare > 0.1 ? "#c8211b" : "#3a3a3a", "right", -0.03);
      S.pops = S.pops.filter((p) => (p.life -= dt * 1.6) > 0);
      for (const p of S.pops) {
        const k = 1 - p.life, s = p.big * (k < 0.15 ? 0.6 + k * 4 : 1.2 - Math.min(0.2, k - 0.15));
        text(p.text, p.x * W + 26 * u, p.y * H - 30 * u - k * 26 * u, 28 * u * s, p.color, "left", -0.06, Math.min(1, p.life * 2));
      }
      S.flyers = S.flyers.filter((f) => (f.k += dt * 1.9) < 1);
      for (const f of S.flyers) {
        const e = 1 - Math.pow(1 - f.k, 3), tx = st.x + 70 * u, ty = st.y + ph * 0.5;
        text(f.text, f.x0 * W + (tx - f.x0 * W) * e, f.y0 * H + (ty - f.y0 * H) * e - Math.sin(f.k * Math.PI) * 40 * u, 22 * u, f.color, "center", 0, 1 - f.k * 0.5);
      }
      S.marks = S.marks.filter((m) => (m.life -= dt * 1.5) > 0);
      for (const m of S.marks) {
        const r = (m.small ? 7 : 16) * u;
        g.save();
        g.globalAlpha = Math.min(1, m.life * 2);
        g.strokeStyle = m.small ? "#ff6a4a" : "#ff2a1f";
        g.lineWidth = (m.small ? 3 : 6) * u;
        g.lineCap = "round";
        g.beginPath();
        g.moveTo(m.x * W - r, m.y * H - r);
        g.lineTo(m.x * W + r, m.y * H + r);
        g.moveTo(m.x * W + r, m.y * H - r);
        g.lineTo(m.x * W - r, m.y * H + r);
        g.stroke();
        g.restore();
      }
      if (S.milestone) {
        const m = S.milestone;
        m.life -= dt * 0.8;
        if (m.life <= 0) S.milestone = null;
        else text(m.text, st.x + st.w * 0.68, st.y + ph + 34 * u, 24 * u * (1 + (1 - m.life) * 0.2), "#b8ff3d", "center", -0.03, Math.min(1, m.life * 2));
      }
      S.shake = Math.max(0, S.shake - dt / 0.15);
      if (S.hint > 0 && !S.over && !S.finish) {
        const portrait = H > W, line = ["tap or press any key", "when the ring closes"];
        const px = 24 * u, hw = Math.min(W * 0.86, 330 * u), hh = px * 2.9, hy = H * 0.8 - hh / 2;
        g.save();
        g.globalAlpha = S.hint;
        tape(W / 2 - hw / 2, hy, hw, hh, "#d9d2bd", 0.015);
        g.restore();
        text(line[0], W / 2, hy + hh * 0.32, px, "#141414", "center", 0.015, S.hint);
        text(line[1], W / 2, hy + hh * 0.7, px, "#141414", "center", 0.015, S.hint);
      }
      const end = S.over || S.finish;
      if (end) {
        end.k += dt;
        g.fillStyle = `rgba(5,3,4,${Math.min(0.55, end.k)})`;
        g.fillRect(0, 0, W, H);
        const y = H * 0.36, k = Math.min(1, end.k * 3);
        tape(W * 0.06, y - 44 * u, W * 0.88 * k, 88 * u, S.over ? "#c8211b" : "#d9d2bd", -0.03);
        if (k >= 1) {
          text(S.over ? "game over" : "last call", W * 0.5, y - 4 * u, 52 * u, S.over ? "#f3ecd8" : "#141414", "center", -0.03);
          text(String(end.score), W * 0.5, y + 72 * u, 40 * u, "#ffe7a3", "center", -0.02);
        }
        if (S.standing) {
          S.standing.k += dt;
          const s = S.standing.s;
          const news = s.newBest ? "new best" : s.signedOut ? s.wouldBe ? `would be #${s.wouldBe}, sign in to keep it` : "sign in to keep it" : s.own ? "your plays stay off your board" : s.rank ? `#${s.rank} of ${s.players}` : "";
          if (news) text(news, W * 0.5, y + 112 * u, 22 * u, "#b8ff3d", "center", 0);
          const rows = [...s.top || []];
          for (const r of s.around || []) if (!rows.some((x) => x.rank === r.rank)) rows.push(r);
          rows.forEach((r, i) => {
            const a = Math.min(1, (S.standing.k - 0.25 * i) * 3);
            if (a <= 0) return;
            const ry = y + 150 * u + i * 34 * u;
            tape(W * 0.14, ry - 14 * u, W * 0.72, 28 * u, r.me ? "#ffb347" : "#d9d2bd", i % 2 ? 0.01 : -0.01);
            const name = (r.player?.handle || r.player?.displayName || "someone").slice(0, 16);
            text(`${r.rank}  ${name}`, W * 0.17, ry, 18 * u, "#141414", "left", 0, a);
            text(String(r.score), W * 0.83, ry, 18 * u, "#141414", "right", 0, a);
          });
        }
        const tapAt = S.over ? 1.5 : 2;
        if (end.k > tapAt) text(S.over ? "tap to restart" : "tap to continue", W * 0.5, H * 0.7, 26 * u, "#f3ecd8", "center", 0, 0.6 + 0.4 * Math.sin(end.k * 5));
      }
      tex.needsUpdate = true;
    },
    render() {
      const a = renderer.autoClear;
      renderer.autoClear = false;
      renderer.render(scene, cam);
      renderer.autoClear = a;
    }
  };
}

// src/game/sfx.js
function createSfx(ctx, out) {
  const bus = ctx.createGain();
  bus.gain.value = 0.6;
  bus.connect(out);
  let noise = null;
  const noiseBuf = () => {
    if (noise) return noise;
    noise = ctx.createBuffer(1, Math.round(ctx.sampleRate * 0.5), ctx.sampleRate);
    const d = noise.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    return noise;
  };
  function burst(at, len, type, hz, level, q = 0.7) {
    const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    s.buffer = noiseBuf();
    f.type = type;
    f.frequency.value = hz;
    f.Q.value = q;
    g.gain.setValueAtTime(level, at);
    g.gain.exponentialRampToValueAtTime(1e-3, at + len);
    s.connect(f).connect(g).connect(bus);
    s.start(at, Math.random() * 0.2);
    s.stop(at + len + 0.02);
  }
  function thump(at, from, to, len, level, wave = "sine") {
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = wave;
    o.frequency.setValueAtTime(from, at);
    o.frequency.exponentialRampToValueAtTime(to, at + len);
    g.gain.setValueAtTime(level, at);
    g.gain.exponentialRampToValueAtTime(1e-3, at + len);
    o.connect(g).connect(bus);
    o.start(at);
    o.stop(at + len + 0.02);
  }
  const TAP = { perfect: [1, 4200], good: [0.75, 3200], ok: [0.5, 2e3] };
  return {
    hit(grade, big = false, when = 0) {
      const at = Math.max(ctx.currentTime, when || 0), [level, hz] = TAP[grade] || TAP.ok, k = level * (big ? 1.25 : 1);
      thump(at, 210, 55, 0.12, 0.9 * k);
      burst(at, 0.045, "highpass", hz, 0.8 * k);
      if (grade === "perfect") burst(at + 0.015, 0.16, "bandpass", 6800, 0.45 * k, 2);
    },
    empty() {
      burst(ctx.currentTime, 0.04, "highpass", 1800, 0.3);
    },
    miss() {
      const at = ctx.currentTime;
      thump(at, 110, 38, 0.2, 0.8, "triangle");
      burst(at, 0.14, "lowpass", 600, 0.5);
      burst(at + 0.03, 0.08, "bandpass", 2400, 0.18, 3);
    },
    streak() {
      const at = ctx.currentTime;
      burst(at, 0.35, "bandpass", 5200, 0.35, 1.5);
      thump(at, 320, 80, 0.25, 0.7);
    },
    warn() {
      const at = ctx.currentTime;
      thump(at, 880, 860, 0.09, 0.35, "square");
      thump(at + 0.14, 660, 650, 0.12, 0.35, "square");
    }
  };
}

// src/game/plan.js
var INSTRUMENTS = ["pads", "bass", "keys", "mic", "decks"];
var FAMILY = (name = "", stem = "") => {
  const n = name.toLowerCase();
  if (n.includes("drum")) return "pads";
  if (n.includes("voice") || n.includes("vocal") || stem === "vocals") return "mic";
  if (n.includes("bass")) return "bass";
  if (stem === "other") return "decks";
  return "keys";
};
function instrumentOf(target, onsets, tol = 0.045) {
  if (target.stem === "drums") return "pads";
  const near = (list) => list && list.some((t) => Math.abs(t - target.t) <= tol);
  if (near(onsets.mic)) return "mic";
  if (near(onsets.bass)) return "bass";
  if (target.stem === "other") return "decks";
  if (near(onsets.pads)) return "pads";
  return "keys";
}
function onsetsFrom(notes) {
  const out = { pads: [], bass: [], keys: [], mic: [], decks: [] };
  for (const tr of notes?.tracks || []) {
    const fam = FAMILY(tr.name, tr.notes?.[0]?.stem);
    for (const n of tr.notes || []) out[fam].push(n.t);
  }
  for (const k of Object.keys(out)) out[k].sort((a, b) => a - b);
  return out;
}
var KINDS = ["over", "close", "hero", "side", "over", "low", "hero", "top", "wide"];
function planShots(song, targets, { barsPerShot = 2, bars = song.bars || [] } = {}) {
  const sections = song.analysis?.sections || [];
  const peak = sections.reduce((a, s) => !a || (s.energy ?? 0) > (a.energy ?? 0) ? s : a, null);
  const dropAt = peak ? peak.t0 : Infinity;
  const shots = [];
  let prevInst = null, k = 0;
  for (let i = 0; i < bars.length; i += barsPerShot) {
    let t0 = bars[i], t1 = bars[i + barsPerShot] ?? song.duration;
    if (dropAt > t0 && dropAt < t1 && Math.abs(dropAt - t0) > 0.2) {
      shots.push(makeShot(t0, dropAt));
      t0 = dropAt;
    }
    shots.push(makeShot(t0, t1));
  }
  function makeShot(t0, t1) {
    const inside = targets.filter((g) => g.t >= t0 && g.t < t1);
    const count = {};
    for (const g of inside) count[g.inst] = (count[g.inst] || 0) + 1;
    let ranked = Object.entries(count).sort((a, b) => b[1] - a[1]).map(([n]) => n);
    if (!ranked.length) ranked = [prevInst || "pads"];
    let inst = ranked[0];
    if (inst === prevInst && ranked[1] && count[ranked[1]] >= inside.length * 0.2) inst = ranked[1];
    if (inst === prevInst && !ranked[1]) inst = rotate(prevInst);
    const sec = sections.find((s) => t0 >= s.t0 - 0.01 && t0 < s.t1);
    const isDrop = Math.abs(t0 - dropAt) < 0.05;
    const isRise = !isDrop && dropAt - t1 < 0.05 && dropAt - t1 > -0.05 && t1 - t0 > 0;
    const kind = isDrop ? "drop" : isRise ? "rise" : KINDS[k++ % KINDS.length];
    prevInst = inst;
    for (const g of inside) g.inst = inst;
    return { t0, t1, inst, kind, section: sec?.kind || sec?.name?.toLowerCase() || "" };
  }
  return { shots, dropAt };
}
function rotate(inst) {
  const i = INSTRUMENTS.indexOf(inst);
  return INSTRUMENTS[(i + 1) % INSTRUMENTS.length];
}
var shotAt = (shots, t) => {
  for (let i = shots.length - 1; i >= 0; i--) if (t >= shots[i].t0) return { shot: shots[i], i };
  return { shot: shots[0], i: 0 };
};

// src/game/boot.js
var PM = window.PlayMCP;
var params = new URLSearchParams(location.search);
var LEAD_BEATS = 4;
var forceKind = params.get("frame");
var canvas = document.getElementById("stage");
var world = createWorld(canvas);
var hud = createHud(world.renderer);
var json = (u) => fetch(u).then((r) => r.ok ? r.json() : null).catch(() => null);
async function boot() {
  const song = await loadSong();
  const ctx = new AudioContext();
  const hall = ctx.createBiquadFilter();
  hall.type = "lowpass";
  hall.frequency.value = 2e4;
  hall.Q.value = 0.5;
  hall.connect(ctx.destination);
  const player = new SlicePlayer(ctx, { ...song.audio, earn: null, output: hall });
  const band = new SongBand(player, { chart: song.chart, notes: "notes.json", band: "band.json", sound: "pluck" });
  let startAt = Math.max(0, +params.get("seek") || 0), started = false;
  async function start() {
    if (ctx.state !== "running") await ctx.resume();
    if (player.playing) return;
    const from = started ? player.time() : startAt;
    started = true;
    await player.start(from);
  }
  const loading = (async () => {
    await player.load();
    await band.load();
  })();
  PM.register({
    title: "Bounce: Just The Way You Are",
    canvas,
    duration: song.duration,
    chart: song.chart,
    getTime: () => player.time(),
    isPlaying: () => player.playing,
    play: () => start(),
    pause: () => player.pause(),
    seek: (t) => {
      startAt = t;
      return player.seek(t);
    },
    orientations: ["portrait", "landscape"],
    platforms: ["desktop", "mobile"],
    hud: "game",
    board: "game",
    ready: loading
  });
  const [notes, drums, bandData] = await Promise.all([json("notes.json"), json("drums.json"), json("band.json"), loading]);
  const sfx = createSfx(ctx, band.sfx);
  const onsets = onsetsFrom(notes);
  const targets = song.chart.targets.map((g) => ({ ...g, inst: instrumentOf(g, onsets) }));
  const entryIdx = song.chapters.findIndex((c) => c.entrance);
  const enterEnd = entryIdx >= 0 ? song.chapters[entryIdx + 1]?.t0 ?? 0 : 0;
  const enterShot = { t0: 0, t1: enterEnd, inst: "mic", kind: "enter", section: "door" };
  const downbeats = song.chart.downbeats || song.bars;
  const { shots } = planShots(song, targets, { bars: downbeats.filter((t) => t >= enterEnd - 0.01) });
  const byId = new Map(targets.map((g) => [g.id, g]));
  const instOf = (target) => byId.get(target?.id)?.inst || "pads";
  const cls = drums?.classes || {};
  const lists = { kick: (cls.kick || []).map((x) => x.t), snare: (cls.snare || []).map((x) => x.t), hat: (cls.hats || []).map((x) => x.t) };
  const env = (list, t, tau) => {
    let lo = 0, hi = list.length - 1, k = -1;
    while (lo <= hi) {
      const m = lo + hi >> 1;
      if (list[m] <= t) {
        k = m;
        lo = m + 1;
      } else hi = m - 1;
    }
    return k < 0 ? 0 : Math.exp(-(t - list[k]) / tau);
  };
  const sections = song.analysis?.sections || [];
  const sectionKind = (s) => (s?.name || "").toLowerCase().replace(/\s*\d+$/, "");
  function hearing(t, beat) {
    const sec = song.sectionAt(t);
    let kind = sectionKind(sec);
    if (kind === "drop" && (sec.energy ?? 1) < 0.8) kind = "verse";
    let hue;
    if (bandData?.slots) {
      const s = bandData.slots[Math.floor((t - bandData.first) / bandData.step)];
      if (s) hue = s[2] / 12;
    }
    return {
      section: kind,
      energy: sec?.energy ?? 0.5,
      playing: player.playing,
      beatPhase: beat?.phase ?? 0,
      chordHue: hue,
      kick: env(lists.kick, t, 0.11),
      snare: env(lists.snare, t, 0.14),
      hat: env(lists.hat, t, 0.06),
      melody: env(onsets.keys, t, 0.25),
      bassLevel: env(onsets.bass, t, 0.3),
      voice: env(onsets.mic, t, 0.35)
    };
  }
  let health = 1, warned = false, over = false, finished = false, overAt = 0, standingAt = 0;
  let hitStopUntil = 0;
  const setHealth = (h) => {
    health = Math.max(0, Math.min(1, h));
    hud.setHealth(health);
  };
  const restart = () => {
    over = false;
    finished = false;
    warned = false;
    health = 1;
    shown.length = 0;
    hud.reset();
    world.reset?.();
    PM.restart();
    PM.play();
  };
  const screenOf = (name) => world.jackScreen(name);
  PM.on("hit", (e) => {
    const name = instOf(e.target);
    band.hit(e.target, e.grade);
    sfx.hit(e.grade, !!e.target?.big, e.at);
    shown.push({ e, name, at: e.target?.t ?? 0 });
    if (e.grade !== "ok") setHealth(health + 0.025);
  });
  PM.on("miss", (e) => {
    const name = instOf(e.target);
    band.miss();
    sfx.miss();
    world.miss(e.target, name);
    hud.miss(screenOf(name));
    world.setStreak(0);
    setHealth(health - 0.08);
  });
  PM.on("empty", () => {
    if (player.time() < enterEnd) return;
    const name = shotAt(shots, player.time()).shot?.inst || "pads";
    sfx.empty();
    world.empty(name);
    hud.empty(screenOf(name));
    setHealth(health - 0.03);
  });
  PM.on("press", () => {
    if (over && performance.now() - overAt > 1500) restart();
  });
  PM.on("finish", (r) => {
    finished = true;
    hud.finish(r?.score ?? PM.judge()?.score ?? 0);
  });
  PM.on("standing", (s) => {
    standingAt = performance.now();
    hud.standing(s);
  });
  PM.on("continue", () => PM.done());
  const shown = [];
  function show(t) {
    while (shown.length && shown[0].at <= t + 4e-3) {
      const { e, name } = shown.shift();
      world.hit(e.target, e.grade, name);
      hud.hit(e, screenOf(name));
      world.setStreak(e.combo);
      if (e.combo > 0 && e.combo % 10 === 0) sfx.streak();
      if (e.grade === "perfect") hitStopUntil = performance.now() + 50;
    }
  }
  function muffle(t) {
    const k = enterEnd > 0 ? Math.max(0, Math.min(1, t / enterEnd)) : 1;
    const open = k < 0.68 ? 0 : Math.min(1, (k - 0.68) / 0.3);
    const hz = 320 * Math.pow(2e4 / 320, open * open * (3 - 2 * open));
    hall.frequency.setTargetAtTime(hz, ctx.currentTime, 0.06);
  }
  const STEMS_OF = { pads: ["drums"], bass: ["bass"], mic: ["vocals"], keys: ["piano", "guitar"], decks: ["other"] };
  let focusAt = 0;
  function focusStem(name) {
    const now = ctx.currentTime;
    if (now - focusAt < 0.2 || !player.bed) return;
    focusAt = now;
    const up = STEMS_OF[name] || [];
    for (const n of player.names || []) {
      const g = player.bed[n]?.gain;
      if (!g) continue;
      const want = !name ? 1 : up.includes(n) ? 1.35 : 0.62;
      if (Math.abs(g.value - want) > 0.02) g.setTargetAtTime(want, now, 0.25);
    }
  }
  let last = performance.now();
  function frame(nowMs) {
    requestAnimationFrame(frame);
    const dt = Math.min(0.05, (nowMs - last) / 1e3);
    last = nowMs;
    if (over && performance.now() - overAt > (standingAt > overAt ? 1e4 : 3e3)) restart();
    if (nowMs < hitStopUntil) return;
    const t = PM.audibleTime ? PM.audibleTime() : player.time();
    const beat = PM.beat?.() || null;
    const beatSec = beat?.beatSec || 0.5;
    const lead = LEAD_BEATS * beatSec;
    show(t);
    muffle(t);
    const entering = t < enterEnd;
    let { shot, i } = entering ? { shot: enterShot, i: -1 } : shotAt(shots, t);
    if (forceKind && !entering) shot = { ...shot, kind: forceKind };
    const shotK = (t - shot.t0) / Math.max(1e-3, shot.t1 - shot.t0);
    const inView = [];
    for (let k = 0; k < targets.length; k++) {
      const g = targets[k], d = g.t - t;
      if (d > lead) break;
      if (d < -0.9) continue;
      inView.push({ target: g, u: 1 - d / lead, dt: -d });
    }
    const music = hearing(t, beat);
    music.beatIndex = Math.floor(beat?.beat ?? 0);
    focusStem(entering || ["wide", "rise", "drop"].includes(shot.kind) ? null : shot.inst);
    hud.hint(entering ? 1 : t < enterEnd + 6 ? 1 - (t - enterEnd) / 6 : 0);
    world.frame({ t, dt, now: nowMs / 1e3, music, shot, shotK, shotIndex: i, inView, health: 1, frozen: over });
    hud.draw(dt, beat?.phase ?? 0);
    hud.render();
  }
  requestAnimationFrame(frame);
}
var ready = boot();
ready.catch((e) => console.error("[bounce] boot failed", e));
