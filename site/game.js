// src/game/boot.js
import { SongBand, SlicePlayer } from "/lib/band.js";
import { loadSong } from "/lib/song.js";

// src/game/world.js
import * as THREE from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import { ShaderPass } from "three/addons/postprocessing/ShaderPass.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";
var V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
var clamp01 = (v) => Math.max(0, Math.min(1, v));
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
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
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
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
var mats = {};
function mat(name, make) {
  return mats[name] || (mats[name] = make());
}
function stand(height, width) {
  const g = new THREE.Group();
  const metal = mat("stand", () => new THREE.MeshStandardMaterial({ color: 1776413, metalness: 0.8, roughness: 0.45 }));
  const legG = new THREE.CylinderGeometry(0.018, 0.018, Math.hypot(height, width * 0.7), 8);
  for (const s of [-1, 1]) {
    const leg = new THREE.Mesh(legG, metal);
    leg.position.set(0, height / 2, 0);
    leg.rotation.z = s * Math.atan2(width * 0.7, height);
    leg.castShadow = true;
    g.add(leg);
  }
  const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, width, 8), metal);
  bar.rotation.z = Math.PI / 2;
  bar.position.y = height - 0.01;
  g.add(bar);
  for (const s of [-1, 1]) {
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.02, 0.36), metal);
    arm.position.set(s * width * 0.38, height, 0);
    g.add(arm);
  }
  return g;
}
function jackOn(group, at) {
  const j = new THREE.Group();
  const chrome = mat("chrome", () => new THREE.MeshStandardMaterial({ color: 14606046, metalness: 1, roughness: 0.18 }));
  const nut = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.014, 6), chrome);
  nut.rotation.x = Math.PI / 2;
  j.add(nut);
  const lampMat = new THREE.MeshStandardMaterial({ color: 3348992, emissive: C.jack, emissiveIntensity: 0.6, roughness: 0.4 });
  const lamp = new THREE.Mesh(new THREE.TorusGeometry(0.042, 9e-3, 10, 32), lampMat);
  j.add(lamp);
  const plug = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.07, 12), chrome);
  plug.rotation.x = Math.PI / 2;
  plug.position.z = 0.035;
  j.add(plug);
  j.position.copy(at);
  group.add(j);
  return { node: j, lamp: lampMat };
}
function makePads() {
  const g = new THREE.Group();
  const body = new THREE.Mesh(
    new RoundedBoxGeometry(0.46, 0.085, 0.4, 3, 0.012),
    new THREE.MeshStandardMaterial({ color: 12434098, roughness: 0.62, metalness: 0.05 })
  );
  body.castShadow = body.receiveShadow = true;
  body.position.y = 0.0425;
  g.add(body);
  const screen = new THREE.Mesh(
    new THREE.PlaneGeometry(0.16, 0.06),
    new THREE.MeshStandardMaterial({ color: 10473866, emissive: 7318095, emissiveIntensity: 0.35, roughness: 0.3 })
  );
  screen.rotation.x = -Math.PI / 2;
  screen.position.set(-0.11, 0.0865, -0.11);
  g.add(screen);
  const logo = new THREE.Mesh(new THREE.PlaneGeometry(0.12, 0.03), new THREE.MeshBasicMaterial({ map: labelTexture("BOUNCE", { bg: "#bdbab2", fg: "#c8211b", font: "bold 76px Arial Black, sans-serif" }) }));
  logo.rotation.x = -Math.PI / 2;
  logo.position.set(0.1, 0.0866, -0.165);
  g.add(logo);
  const knobM = new THREE.MeshStandardMaterial({ color: 2763306, roughness: 0.5 });
  const knobs = [];
  for (let i = 0; i < 3; i++) {
    const k = new THREE.Mesh(new THREE.CylinderGeometry(0.013, 0.015, 0.02, 16), i === 0 ? new THREE.MeshStandardMaterial({ color: 13115675, roughness: 0.4 }) : knobM);
    k.position.set(-0.17 + i * 0.05, 0.095, 0.02);
    g.add(k);
    knobs.push(k);
  }
  const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.012, 32), knobM);
  wheel.position.set(-0.12, 0.092, 0.11);
  g.add(wheel);
  const pads = [];
  const padG = new RoundedBoxGeometry(0.052, 0.018, 0.052, 2, 6e-3);
  for (let r = 0; r < 4; r++) for (let c = 0; c < 4; c++) {
    const m = new THREE.MeshStandardMaterial({ color: 9342086, roughness: 0.85, emissive: C.pad[(r + c) % 4], emissiveIntensity: 0 });
    const p = new THREE.Mesh(padG, m);
    p.position.set(5e-3 + c * 0.06, 0.09, -0.08 + r * 0.06);
    p.castShadow = true;
    g.add(p);
    pads.push({ mesh: p, mat: m, y: 0.09, press: 0 });
  }
  const jack = jackOn(g, V(-0.245, 0.045, 0.12));
  jack.node.rotation.y = -Math.PI / 2;
  const st = stand(0.92, 0.6);
  st.position.y = -0.92;
  g.add(st);
  return {
    name: "pads",
    group: g,
    jack,
    focus: V(0, 0.09, 0.02),
    size: 0.5,
    hit(target, grade, power) {
      const n = target ? target.cls === "kick" ? [12, 13] : target.cls === "snare" ? [9, 10] : [((target.p || 0) * 7 + Math.round((target.t || 0) * 13)) % 16] : [0];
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
function makeKeys() {
  const g = new THREE.Group();
  const kb = keyboard(37, { w: 0.026, depth: 0.14 });
  const shell = new THREE.Mesh(
    new RoundedBoxGeometry(kb.width + 0.12, 0.1, 0.36, 3, 0.03),
    new THREE.MeshStandardMaterial({ color: 2759186, roughness: 0.55, metalness: 0.1 })
  );
  shell.position.set(0, 0.05, -0.03);
  shell.castShadow = shell.receiveShadow = true;
  g.add(shell);
  const lid = new THREE.Mesh(new RoundedBoxGeometry(kb.width + 0.12, 0.05, 0.14, 2, 0.02), new THREE.MeshStandardMaterial({ color: 1710618, roughness: 0.4 }));
  lid.position.set(0, 0.125, -0.16);
  g.add(lid);
  const name = new THREE.Mesh(new THREE.PlaneGeometry(0.2, 0.035), new THREE.MeshBasicMaterial({ map: labelTexture("electric piano", { bg: "#1a1a1a", fg: "#d8cfa8", font: "italic 54px Georgia, serif" }) }));
  name.position.set(0, 0.125, -0.089);
  g.add(name);
  kb.group.position.set(kb.group.position.x, 0.1, 0.06);
  g.add(kb.group);
  const meters = [];
  for (let i = 0; i < 8; i++) {
    const m = new THREE.MeshStandardMaterial({ color: 2228224, emissive: i < 6 ? 8257386 : 16726815, emissiveIntensity: 0 });
    const led = new THREE.Mesh(new THREE.BoxGeometry(0.012, 6e-3, 0.012), m);
    led.position.set(-0.3 + i * 0.018, 0.151, -0.16);
    g.add(led);
    meters.push(m);
  }
  const jack = jackOn(g, V(kb.width / 2 + 0.066, 0.05, 0.08));
  jack.node.rotation.y = Math.PI / 2;
  const st = stand(0.86, 0.9);
  st.position.y = -0.86;
  g.add(st);
  return {
    name: "keys",
    group: g,
    jack,
    focus: V(0.15, 0.1, 0.06),
    size: 0.9,
    hit(target, grade, power) {
      const base = ((target?.p ?? 60) - 48) % 24;
      for (const o of [0, 4, 7]) {
        const k = kb.keys[(base + o + 37) % 37];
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
  const g = new THREE.Group();
  const kb = keyboard(25, { w: 0.022, depth: 0.11 });
  const body = new THREE.Mesh(
    new RoundedBoxGeometry(kb.width + 0.16, 0.07, 0.34, 3, 0.012),
    new THREE.MeshStandardMaterial({ color: 1315860, roughness: 0.5 })
  );
  body.position.y = 0.035;
  body.castShadow = true;
  g.add(body);
  const wood = mat("wood", () => new THREE.MeshStandardMaterial({ color: 7027998, roughness: 0.6 }));
  for (const s of [-1, 1]) {
    const cheek = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.1, 0.36), wood);
    cheek.position.set(s * (kb.width / 2 + 0.095), 0.05, 0);
    g.add(cheek);
  }
  const panel = new THREE.Mesh(new THREE.BoxGeometry(kb.width + 0.15, 0.09, 0.012), new THREE.MeshStandardMaterial({ color: 1907997, roughness: 0.4 }));
  panel.position.set(0, 0.11, -0.16);
  panel.rotation.x = -0.5;
  g.add(panel);
  const knobs = [];
  for (let i = 0; i < 7; i++) {
    const k = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.014, 0.018, 16), new THREE.MeshStandardMaterial({ color: i === 3 ? 15262416 : 789516, roughness: 0.4 }));
    k.position.set(-0.23 + i * 0.075, 0.125, -0.15);
    k.rotation.x = -0.5;
    g.add(k);
    knobs.push(k);
  }
  const led = new THREE.MeshStandardMaterial({ color: 2228224, emissive: 16726815, emissiveIntensity: 0.2 });
  const ledM = new THREE.Mesh(new THREE.SphereGeometry(8e-3, 12, 8), led);
  ledM.position.set(0.28, 0.14, -0.15);
  g.add(ledM);
  kb.group.position.set(kb.group.position.x, 0.07, 0.07);
  g.add(kb.group);
  const jack = jackOn(g, V(-(kb.width / 2 + 0.11), 0.05, 0.1));
  jack.node.rotation.y = -Math.PI / 2;
  const st = stand(0.9, 0.7);
  st.position.y = -0.9;
  g.add(st);
  let filt = 0;
  return {
    name: "bass",
    group: g,
    jack,
    focus: V(-0.05, 0.08, 0.05),
    size: 0.65,
    hit(target, grade, power) {
      const k = kb.keys[((target?.p ?? 40) - 36 + 48) % 25];
      if (k) k.press = power;
      filt = power;
      led.emissiveIntensity = 3 * power;
    },
    idle(dt, music) {
      for (const k of kb.keys) {
        k.press = Math.max(0, k.press - dt * 3);
        k.pivot.rotation.x = 0.07 * Math.min(1, k.press * 1.5);
      }
      filt = Math.max(0, filt - dt * 2);
      knobs[3].rotation.y = -1 + filt * 1.6 + music.bassLevel * 0.6;
      led.emissiveIntensity = Math.max(0.2, led.emissiveIntensity - dt * 6);
    }
  };
}
function makeMic() {
  const g = new THREE.Group();
  const metal = mat("stand", () => new THREE.MeshStandardMaterial({ color: 1776413, metalness: 0.8, roughness: 0.45 }));
  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.18, 0.025, 32), metal);
  base.position.y = -1.48;
  base.castShadow = true;
  g.add(base);
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 1.42, 10), metal);
  pole.position.y = -0.77;
  g.add(pole);
  const head = new THREE.Group();
  g.add(head);
  const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.016, 0.17, 20), new THREE.MeshStandardMaterial({ color: 1381653, metalness: 0.5, roughness: 0.4 }));
  handle.position.y = -0.03;
  head.add(handle);
  const tape = new THREE.Mesh(new THREE.CylinderGeometry(0.0235, 0.022, 0.06, 20), new THREE.MeshStandardMaterial({ color: 14275261, roughness: 0.95 }));
  tape.position.y = -0.04;
  head.add(tape);
  const grilleMat = new THREE.MeshStandardMaterial({ color: 10132122, metalness: 0.9, roughness: 0.35, emissive: 16767392, emissiveIntensity: 0 });
  const grille = new THREE.Mesh(new THREE.SphereGeometry(0.034, 24, 16), grilleMat);
  grille.position.y = 0.075;
  head.add(grille);
  head.rotation.x = -0.35;
  const onAir = new THREE.MeshStandardMaterial({ color: 2228224, emissive: 16722714, emissiveIntensity: 0.1 });
  const lamp = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.02, 0.012), onAir);
  lamp.position.set(0, -0.12, 0.022);
  g.add(lamp);
  const jack = jackOn(g, V(0, -0.15, 0.03));
  let flare = 0, wob = 0;
  return {
    name: "mic",
    group: g,
    jack,
    focus: V(0, -0.02, 0),
    size: 0.45,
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
  const g = new THREE.Group();
  const body = new THREE.Mesh(new RoundedBoxGeometry(0.46, 0.1, 0.36, 3, 0.012), new THREE.MeshStandardMaterial({ color: 1842206, metalness: 0.6, roughness: 0.35 }));
  body.position.y = 0.05;
  body.castShadow = true;
  g.add(body);
  const platter = new THREE.Group();
  platter.position.set(-0.04, 0.105, 0);
  g.add(platter);
  const rim = new THREE.Mesh(new THREE.CylinderGeometry(0.155, 0.155, 0.012, 48), new THREE.MeshStandardMaterial({ color: 12105912, metalness: 1, roughness: 0.25 }));
  platter.add(rim);
  const vinyl = new THREE.Mesh(new THREE.CylinderGeometry(0.148, 0.148, 4e-3, 64), new THREE.MeshStandardMaterial({ color: 526344, roughness: 0.25, metalness: 0.2 }));
  vinyl.position.y = 8e-3;
  platter.add(vinyl);
  const label = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 5e-3, 32), new THREE.MeshStandardMaterial({ color: 15921386, roughness: 0.6 }));
  label.position.y = 9e-3;
  platter.add(label);
  const dot = new THREE.Mesh(new THREE.BoxGeometry(0.03, 6e-3, 0.01), new THREE.MeshStandardMaterial({ color: 13115675 }));
  dot.position.set(0.025, 0.012, 0);
  platter.add(dot);
  const armP = new THREE.Group();
  armP.position.set(0.16, 0.13, -0.12);
  g.add(armP);
  const arm = new THREE.Mesh(new THREE.CylinderGeometry(5e-3, 5e-3, 0.24, 8), new THREE.MeshStandardMaterial({ color: 13421772, metalness: 1, roughness: 0.2 }));
  arm.rotation.x = Math.PI / 2;
  arm.position.z = 0.12;
  armP.add(arm);
  armP.rotation.y = 0.35;
  const strobe = new THREE.MeshStandardMaterial({ color: 2228224, emissive: 16734762, emissiveIntensity: 0.5 });
  const sl = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.02, 12), strobe);
  sl.position.set(-0.2, 0.11, 0.15);
  g.add(sl);
  const jack = jackOn(g, V(0.245, 0.05, 0.1));
  jack.node.rotation.y = Math.PI / 2;
  const st = stand(0.92, 0.6);
  st.position.y = -0.92;
  g.add(st);
  let scratch = 0;
  return {
    name: "decks",
    group: g,
    jack,
    focus: V(0.02, 0.1, 0.02),
    size: 0.5,
    hit(target, grade, power) {
      scratch = power;
      strobe.emissiveIntensity = 2.5;
    },
    idle(dt, music) {
      scratch = Math.max(0, scratch - dt * 3);
      platter.rotation.y -= dt * (music.playing ? 3.49 : 0) * (1 - scratch * 1.8);
      strobe.emissiveIntensity = Math.max(0.5, strobe.emissiveIntensity - dt * 5);
    }
  };
}
function createWorld(canvas2) {
  const renderer = new THREE.WebGLRenderer({ canvas: canvas2, antialias: true, powerPreference: "high-performance" });
  renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(460298);
  scene.fog = new THREE.FogExp2(1182736, 0.055);
  const camera = new THREE.PerspectiveCamera(46, 1, 0.03, 80);
  const concrete = noiseTexture(256, 92, 38, { scratch: 120, seed: 7 });
  concrete.repeat.set(7, 3);
  const wallM = new THREE.MeshStandardMaterial({ color: 9078144, map: concrete, roughness: 0.92 });
  const floorT = noiseTexture(256, 70, 30, { scratch: 200, seed: 3 });
  floorT.repeat.set(8, 8);
  const floorM = new THREE.MeshStandardMaterial({ color: 5591116, map: floorT, roughness: 0.7, metalness: 0.1 });
  const W = 11, D = 11.5, H = 4.2, ZC = 2.95;
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(W, D), floorM);
  floor.rotation.x = -Math.PI / 2;
  floor.position.z = ZC;
  floor.receiveShadow = true;
  scene.add(floor);
  const stageM = new THREE.MeshStandardMaterial({ color: 1841174, roughness: 0.55 });
  const stage = new THREE.Mesh(new THREE.BoxGeometry(7.4, 0.36, 2.9), stageM);
  stage.position.set(0, 0.18, -0.6);
  stage.receiveShadow = true;
  stage.castShadow = true;
  scene.add(stage);
  const rug = new THREE.Mesh(new THREE.PlaneGeometry(5.6, 2.2), new THREE.MeshStandardMaterial({ map: rugTexture(), roughness: 1 }));
  rug.rotation.x = -Math.PI / 2;
  rug.position.set(0, 0.362, -0.45);
  rug.receiveShadow = true;
  scene.add(rug);
  for (const s of [-1, 1]) {
    const side = new THREE.Mesh(new THREE.PlaneGeometry(D, H), wallM);
    side.position.set(s * W / 2, H / 2, ZC);
    side.rotation.y = -s * Math.PI / 2;
    side.receiveShadow = true;
    scene.add(side);
  }
  const ceil = new THREE.Mesh(new THREE.PlaneGeometry(W, D), wallM);
  ceil.position.set(0, H, ZC);
  ceil.rotation.x = Math.PI / 2;
  scene.add(ceil);
  const BACK = -2.15;
  for (const s of [-1, 1]) {
    const pier = new THREE.Mesh(new THREE.BoxGeometry(1.3, H, 0.4), wallM);
    pier.position.set(s * (W / 2 - 0.65), H / 2, BACK - 0.2);
    scene.add(pier);
  }
  const lintel = new THREE.Mesh(new THREE.BoxGeometry(W, 0.7, 0.4), wallM);
  lintel.position.set(0, H - 0.35, BACK - 0.2);
  scene.add(lintel);
  const shutterT = shutterTexture();
  const shutterM = new THREE.MeshStandardMaterial({ map: shutterT, roughness: 0.55, metalness: 0.6, color: 10131084 });
  const shutterH = H - 0.7;
  const shutter = new THREE.Mesh(new THREE.BoxGeometry(W - 2.6, shutterH, 0.05), shutterM);
  shutter.position.set(0, shutterH / 2, BACK - 0.05);
  shutter.receiveShadow = true;
  scene.add(shutter);
  const panel = new THREE.Mesh(new RoundedBoxGeometry(1, 0.5, 0.1, 2, 0.02), new THREE.MeshStandardMaterial({ color: 2105378, metalness: 0.6, roughness: 0.4 }));
  panel.position.set(-W / 2 + 0.65, 1.9, BACK + 0.06);
  scene.add(panel);
  const panelLabel = new THREE.Mesh(new THREE.PlaneGeometry(0.8, 0.12), new THREE.MeshBasicMaterial({ map: labelTexture("PATCH  1 2 3 4 5", { fg: "#111", font: '60px "Permanent Marker", sans-serif', w: 768, h: 112 }) }));
  panelLabel.position.set(panel.position.x, 2.2, BACK + 0.115);
  scene.add(panelLabel);
  const outside = new THREE.Group();
  scene.add(outside);
  const pit = new THREE.Mesh(new THREE.PlaneGeometry(40, 30), new THREE.MeshStandardMaterial({ color: 723468, roughness: 0.4, metalness: 0.4 }));
  pit.rotation.x = -Math.PI / 2;
  pit.position.set(0, -0.9, -17);
  outside.add(pit);
  const crowdN = 340;
  const body = new THREE.CapsuleGeometry(0.2, 0.75, 4, 10);
  const crowdM = new THREE.MeshStandardMaterial({ color: 1381143, roughness: 0.8 });
  const crowd = new THREE.InstancedMesh(body, crowdM, crowdN);
  const heads = new THREE.InstancedMesh(new THREE.SphereGeometry(0.14, 12, 10), crowdM, crowdN);
  const phones = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.08, 0.14), new THREE.MeshBasicMaterial({ color: 14674431 }), crowdN);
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
  const frontM = new THREE.MeshStandardMaterial({ color: 854798, roughness: 0.9 });
  const frontBody = new THREE.InstancedMesh(body, frontM, frontN), frontHead = new THREE.InstancedMesh(new THREE.SphereGeometry(0.14, 12, 10), frontM, frontN);
  const frontPhone = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.08, 0.14), new THREE.MeshBasicMaterial({ color: 14674431 }), frontN);
  for (let tries = 0; front.length < frontN && tries < 4e3; tries++) {
    const x = (rnd() - 0.5) * 10, z = 2 + rnd() * 6.2;
    if (Math.abs(x - aisleX(z)) < 0.5) continue;
    if (front.some((q) => Math.hypot(q.x - x, q.z - z) < 0.42)) continue;
    front.push({ x, z, s: 0.9 + rnd() * 0.22, ph: rnd() * Math.PI * 2, amp: 0.05 + rnd() * 0.1, phone: rnd() < 0.15, lean: 0 });
  }
  frontBody.count = frontHead.count = frontPhone.count = front.length;
  for (const m of [frontBody, frontHead]) m.castShadow = true;
  scene.add(frontBody, frontHead, frontPhone);
  const stageGlow = new THREE.PointLight(16754784, 7, 9, 1.4);
  stageGlow.position.set(0, 1.8, 1);
  scene.add(stageGlow);
  for (const fx of [-2.6, 0.3, 3]) {
    const fl = new THREE.SpotLight(16763024, 9, 5, 0.9, 0.7, 1.5);
    fl.position.set(fx, 0.42, 0.95);
    fl.target.position.set(fx * 1.05, 1.3, -0.7);
    const can = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.08, 0.1, 12), new THREE.MeshStandardMaterial({ color: 1118481, emissive: 16756848, emissiveIntensity: 0.6 }));
    can.position.set(fx, 0.41, 0.97);
    can.rotation.x = 0.6;
    scene.add(fl, fl.target, can);
  }
  const strobes = [];
  for (let i = 0; i < 6; i++) {
    const sp = new THREE.SpotLight(i % 2 ? 16777215 : 16722714, 0, 30, 0.35, 0.6, 1.2);
    sp.position.set(-7 + i * 2.8, 6, -14);
    sp.target.position.set(-3 + i * 1.2, -0.9, -6);
    outside.add(sp, sp.target);
    strobes.push(sp);
  }
  const beams = [];
  const beamG = new THREE.ConeGeometry(1.6, 9, 24, 1, true);
  beamG.translate(0, -4.5, 0);
  for (let i = 0; i < 6; i++) {
    const m = new THREE.MeshBasicMaterial({ color: i % 2 ? 16777215 : 16726815, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
    const b = new THREE.Mesh(beamG, m);
    b.position.set(-7 + i * 2.8, 6, -14);
    b.lookAt(-3 + i * 1.2, -0.9, -6);
    b.rotateX(-Math.PI / 2);
    outside.add(b);
    beams.push(m);
  }
  const ambient = new THREE.HemisphereLight(3812394, 657416, 0.55);
  scene.add(ambient);
  const key = new THREE.SpotLight(C.tungsten, 26, 12, 0.75, 0.5, 1.4);
  key.position.set(1.2, 3.9, 2);
  key.target.position.set(0, 0.8, -0.4);
  key.castShadow = true;
  key.shadow.mapSize.set(1024, 1024);
  key.shadow.bias = -4e-4;
  scene.add(key, key.target);
  const bulbs = [], bulbAt = [];
  for (const [x, z] of [[-2.6, -0.2], [0.2, 0.6], [2.8, -0.4]]) {
    const cord = new THREE.Mesh(new THREE.CylinderGeometry(4e-3, 4e-3, 1.2, 6), new THREE.MeshBasicMaterial({ color: 1118481 }));
    cord.position.set(x, H - 0.6, z);
    scene.add(cord);
    const bm = new THREE.MeshStandardMaterial({ color: 16769200, emissive: 16752704, emissiveIntensity: 2 });
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.05, 16, 12), bm);
    bulb.position.set(x, H - 1.25, z);
    scene.add(bulb);
    bulbAt.push(bulb.position.clone());
    const pl = new THREE.PointLight(C.tungsten, 3.2, 5.5, 1.6);
    pl.position.copy(bulb.position);
    scene.add(pl);
    bulbs.push({ m: bm, l: pl });
  }
  const neonM = new THREE.MeshStandardMaterial({ color: 663560, emissive: C.neon, emissiveIntensity: 1.2 });
  const neon = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 2.6, 12), neonM);
  neon.rotation.z = Math.PI / 2;
  neon.position.set(0, 3.35, BACK + 0.05);
  scene.add(neon);
  const neonL = new THREE.PointLight(C.neon, 2, 6, 1.5);
  neonL.position.set(0, 3.2, BACK + 0.4);
  scene.add(neonL);
  const emergency = new THREE.PointLight(C.emergency, 1.4, 9, 1.4);
  emergency.position.set(W / 2 - 0.4, 3.4, 2.6);
  scene.add(emergency);
  const emM = new THREE.MeshStandardMaterial({ color: 2228224, emissive: C.emergency, emissiveIntensity: 2.2 });
  const emBox = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.12, 0.08), emM);
  emBox.position.set(W / 2 - 0.05, 3.4, 2.6);
  scene.add(emBox);
  const wash = new THREE.PointLight(16724064, 0, 12, 1.2);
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
    bass: { p: V(-2.55, STAGE_Y + 0.9, -0.55), ry: 0.28 },
    pads: { p: V(-1, STAGE_Y + 0.92, -0.3), ry: 0.1 },
    mic: { p: V(0.35, STAGE_Y + 1.5, 0.35), ry: 0 },
    keys: { p: V(1.55, STAGE_Y + 0.86, -0.35), ry: -0.12 },
    decks: { p: V(3.2, STAGE_Y + 0.92, -0.75), ry: -0.35 }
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
  const cableM = new THREE.MeshStandardMaterial({ color: 855311, roughness: 0.45, metalness: 0.2 });
  const order = ["bass", "pads", "mic", "keys", "decks"];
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
      jack.clone().add(dirOut.clone().multiplyScalar(0.06))
    ];
    const curve = new THREE.CatmullRomCurve3(pts, false, "centripetal", 0.5);
    const tube = new THREE.Mesh(new THREE.TubeGeometry(curve, 220, 0.011, 8, false), cableM);
    tube.castShadow = true;
    scene.add(tube);
    const len = curve.getLength();
    I.cable = { curve, len, runFrom: Math.max(0, 1 - 2.7 / len) };
    I.jackWorld = jack;
  });
  const pulseG = new THREE.SphereGeometry(0.03, 16, 12);
  const glowT = glowTexture();
  const pool = [];
  for (let i = 0; i < 24; i++) {
    const m = new THREE.MeshBasicMaterial({ color: C.pulse });
    const s = new THREE.Mesh(pulseG, m);
    const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowT, color: C.jack, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
    halo.scale.setScalar(0.16);
    s.add(halo);
    const trail = [];
    for (let k = 0; k < 5; k++) {
      const tm = new THREE.Mesh(pulseG, new THREE.MeshBasicMaterial({ color: C.jack, transparent: true, opacity: 0.5 - k * 0.09 }));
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
  const sparkG = new THREE.BufferGeometry();
  sparkG.setAttribute("position", new THREE.BufferAttribute(sparkPos, 3));
  sparkG.setAttribute("color", new THREE.BufferAttribute(sparkCol, 3));
  const sparks = new THREE.Points(sparkG, new THREE.PointsMaterial({ size: 0.022, vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, map: glowT }));
  sparks.frustumCulled = false;
  scene.add(sparks);
  const sparkState = Array.from({ length: sparkN }, () => ({ life: 0, v: V(), c: new THREE.Color() }));
  let sparkHead = 0;
  function burst(at, color, n, speed) {
    const c = new THREE.Color(color);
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
  const bloom = new UnrealBloomPass(new THREE.Vector2(512, 512), 0.55, 0.5, 0.82);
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
        return { pos: V(mid.x + 0.15 * side + drift, mid.y + 0.45 * far, mid.z + 1 * far), look: mid.clone().add(V(0, -0.06, 0)) };
      case "side":
        return { pos: V(j.x + side * 1.05 * far, j.y + 0.2 * far, j.z + 0.55 * far + drift), look: mid.clone().add(V(0, -0.1, 0)) };
      case "low":
        return { pos: V(mid.x - 0.4 * side + drift, STAGE_Y + 0.25, mid.z + 1.25 * far), look: mid.clone().add(V(0, 0.08, 0)) };
      case "top":
        return topShot(I, f, j, aspect, drift);
      case "rise": {
        const u = ease(clamp01(k));
        return { pos: V(mid.x * (1 - u), mid.y + 0.5 + u * 3, mid.z + 1.3 - u * 0.3), look: V(mid.x * (1 - u), STAGE_Y + 0.2, mid.z - u * 0.9) };
      }
      case "drop": {
        const u = ease(clamp01(k * 1.6));
        return { pos: V(mid.x + 0.6 - u * 0.3, mid.y + 0.75 + u * 0.25, mid.z + 1.6 + u * 0.7), look: V(mid.x * 0.8, mid.y - 0.05, mid.z - 1.4 - u * 1.2) };
      }
      case "enter": {
        const bp = lastMusic.beatPhase || 0, w = clamp01((k - 0.42) / 0.36), r = clamp01((k - 0.78) / 0.22);
        const z = 7.7 - 5.9 * (0.65 * w + 0.35 * ease(w)), x = aisleX(z), step = Math.abs(Math.sin(Math.PI * bp));
        const still = 1 - clamp01(w * 4);
        const look0 = V(x * 0.55 + 0.35 * Math.sin(k * 7) * still, 1.3 - 0.12 * w, -0.6);
        const walk = { pos: V(x + 0.03 * Math.sin(Math.PI * (bp + (lastMusic.beatIndex || 0))), 1.6 - 0.045 * step * (1 - still) - 0.015 * step * still, z), look: look0 };
        if (r <= 0) return { ...walk, fov: 50 };
        const e = ease(r), px = x + (1.2 - x) * e;
        return { pos: V(px, 1.6 + 0.25 * e, z + (1.3 - z) * Math.min(1, e * 2)), look: V(x * 0.55 + (1.9 - x * 0.55) * e, 1.2 - 0.06 * e, -0.6), fov: 50 + 8 * Math.sin(Math.PI * e) };
      }
      case "wide":
      default:
        return { pos: V(0.4, 2.2, 5.4), look: V(0, 1, -1) };
    }
  }
  function topShot(I, f, j, aspect, drift) {
    const box = new THREE.Box3().setFromObject(I.group);
    box.min.y = Math.max(box.min.y, f.y - 0.15);
    box.expandByPoint(j);
    const c = box.getCenter(V()), r = box.getSize(V()).length() * 0.5 + 0.08;
    const halfV = THREE.MathUtils.degToRad(46 / 2), halfH = Math.atan(Math.tan(halfV) * aspect);
    const narrow = Math.min(halfH, halfV), fill = aspect < 1 ? 0.9 : 0.8;
    const ceiling = H - 0.3, dist = r / (fill * Math.tan(narrow));
    let elev = THREE.MathUtils.degToRad(64);
    if (c.y + dist * Math.sin(elev) > ceiling) elev = Math.max(THREE.MathUtils.degToRad(42), Math.asin(Math.min(1, (ceiling - c.y) / dist)));
    const lean = 0.12 * Math.sign(j.x - c.x || 1) + drift * 0.1;
    const at = (yaw) => V(c.x + dist * Math.cos(elev) * Math.sin(yaw), c.y + dist * Math.sin(elev), c.z + dist * Math.cos(elev) * Math.cos(yaw));
    const clear = (p) => Math.min(...bulbAt.map((b) => new THREE.Line3(p, c).closestPointToPoint(b, true, V()).distanceTo(b)));
    let pos = at(lean), best = clear(pos);
    for (const d of [0.2, -0.2, 0.38, -0.38]) {
      if (best >= 0.55) break;
      const p = at(lean + d), k = clear(p);
      if (k > best + 0.05) {
        pos = p;
        best = k;
      }
    }
    const fwd = c.clone().sub(pos).normalize(), right = V().crossVectors(fwd, V(0, 1, 0)).normalize(), up = V().crossVectors(right, fwd);
    const look = c.clone().add(up.multiplyScalar(pos.distanceTo(c) * Math.tan(halfV) * 0.2));
    return { pos, look };
  }
  function placeCamera(kind, I, k, now) {
    const want = framing(kind, I, k, camera.aspect);
    if (!cam.to || cam.kind !== kind || cam.inst !== I.name) {
      cam.from = cam.to ? { pos: camera.position.clone(), look: cam.look.clone() } : null;
      cam.t0 = now;
      cam.kind = kind;
      cam.inst = I.name;
    }
    cam.to = want;
    const u = cam.from ? ease(clamp01((now - cam.t0) / cam.dur)) : 1;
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
  const dummy = new THREE.Object3D();
  const red = new THREE.Color(C.miss), jackCol = new THREE.Color(C.jack), white = new THREE.Color(C.pulse);
  return {
    THREE,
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
      I.jack.lamp.emissive.copy(jackCol);
      I.jack.lamp.emissiveIntensity = 5 * power;
      burst(I.jackWorld, grade === "perfect" ? 16773312 : grade === "good" ? C.jack : 11569760, Math.round(40 * power), 1.6 * power);
      state.outcomes.set(target?.id, "hit");
      if (grade === "perfect") cam.fovPunch = 0.045;
      else if (grade === "good") cam.fovPunch = 0.028;
    },
    miss(target, name) {
      const I = inst[name];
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
      composer.render();
    }
  };
}
function rugTexture() {
  const c = document.createElement("canvas");
  c.width = c.height = 512;
  const g = c.getContext("2d");
  g.fillStyle = "#e8e1cf";
  g.fillRect(0, 0, 512, 512);
  let s = 5;
  const r = () => (s = s * 16807 % 2147483647) / 2147483647;
  for (let i = 0; i < 90; i++) {
    g.fillStyle = ["#f08a1c", "#1b1b1b", "#f2c21b"][i % 3];
    g.beginPath();
    const x = r() * 512, y = r() * 512, rad = 12 + r() * 30;
    for (let k = 0; k < 9; k++) {
      const a = k / 9 * Math.PI * 2, rr = rad * (0.6 + r() * 0.6);
      g.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
    }
    g.closePath();
    g.fill();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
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
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(12, 3);
  t.colorSpace = THREE.SRGBColorSpace;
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
  return new THREE.CanvasTexture(c);
}

// src/game/hud.js
import * as THREE2 from "three";
import { animate } from "motion";
var FONT = '"Permanent Marker", "Marker Felt", cursive';
var GRADE = { perfect: "#ffe7a3", good: "#ffb347", ok: "#c9a27a" };
function createHud(renderer) {
  const c = document.createElement("canvas");
  const g = c.getContext("2d");
  const tex = new THREE2.CanvasTexture(c);
  tex.colorSpace = THREE2.SRGBColorSpace;
  tex.minFilter = THREE2.LinearFilter;
  const scene = new THREE2.Scene();
  const cam = new THREE2.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const quad = new THREE2.Mesh(new THREE2.PlaneGeometry(2, 2), new THREE2.MeshBasicMaterial({ map: tex, transparent: true, depthTest: false, depthWrite: false, toneMapped: false }));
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
    const v = renderer.getDrawingBufferSize(new THREE2.Vector2());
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
      S.healthLag += (S.health - S.healthLag) * Math.min(1, dt * (S.healthLag > S.health ? 2.5 : 8));
      const hx = st.x + 6 * u, hy = st.y + ph + 8 * u, hw = st.w * 0.62, hh = 11 * u;
      g.fillStyle = "rgba(0,0,0,0.45)";
      g.fillRect(hx, hy, hw, hh);
      const low = S.health < 0.3;
      const pulse = low ? 0.5 + 0.5 * Math.sin(beat * Math.PI * 2) : 0;
      if (S.healthLag > S.health) {
        g.fillStyle = "#ff8a7a";
        g.fillRect(hx, hy, hw * S.healthLag, hh);
      }
      tape(hx, hy, Math.max(2, hw * S.health), hh, low ? `rgba(255,${40 + 60 * pulse},30,1)` : "#ffb347");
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
var KINDS = ["close", "side", "wide", "low", "top"];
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
    if (health < 0.3 && !warned) {
      warned = true;
      sfx.warn();
    }
    if (health >= 0.35) warned = false;
    if (health <= 0 && !over) {
      over = true;
      overAt = performance.now();
      PM.gameOver();
      hud.gameOver(PM.judge()?.score ?? 0);
    }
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
    world.frame({ t, dt, now: nowMs / 1e3, music, shot, shotK, shotIndex: i, inView, health, frozen: over });
    hud.draw(dt, beat?.phase ?? 0);
    hud.render();
  }
  requestAnimationFrame(frame);
}
var ready = boot();
ready.catch((e) => console.error("[bounce] boot failed", e));
