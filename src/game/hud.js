// The score lives on gaffer tape stuck to the top of the frame, written in marker. Grades pop by the jack that was hit.
// Drawn on a 2D canvas, shown as a texture over the 3D picture, so the page holds one canvas.
import * as THREE from 'three';
import { animate } from 'motion';

const FONT = '"Permanent Marker", "Marker Felt", cursive';
const GRADE = { perfect: '#ffe7a3', good: '#ffb347', ok: '#c9a27a' };

export function createHud(renderer) {
  const c = document.createElement('canvas');
  const g = c.getContext('2d');
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.minFilter = THREE.LinearFilter;
  const scene = new THREE.Scene();
  const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthTest: false, depthWrite: false, toneMapped: false }));
  scene.add(quad);

  const S = { score: 0, shown: 0, combo: 0, comboPop: 0, mult: 1, multFlare: 0, health: 1, healthLag: 1, scorePop: 0, shake: 0, comboRed: 0,
    pops: [], flyers: [], marks: [], milestone: null, over: null, standing: null, finish: null };
  let W = 0, H = 0, u = 1;
  function size() {
    const v = renderer.getDrawingBufferSize(new THREE.Vector2());
    if (v.x !== W || v.y !== H) { W = c.width = v.x; H = c.height = v.y; u = Math.min(W, H * 0.62) / 400; }
  }
  // the strip: 13–20 % from the top, clear of the right 8 %
  const strip = () => ({ x: W * 0.05, y: H * 0.125, w: W * 0.84, h: Math.max(46 * u, H * 0.07) });

  function tape(x, y, w, h, color, rot = 0) {
    g.save(); g.translate(x + w / 2, y + h / 2); g.rotate(rot);
    g.fillStyle = color; g.shadowColor = 'rgba(0,0,0,0.45)'; g.shadowBlur = 8 * u; g.shadowOffsetY = 3 * u;
    g.beginPath();
    const tear = (side) => { const n = 7; for (let i = 0; i <= n; i++) { const yy = -h / 2 + (h * i) / n; g.lineTo(side * (w / 2 + ((i % 2) ? 3 : -2) * u), yy); } };
    g.moveTo(-w / 2, -h / 2); g.lineTo(w / 2, -h / 2); tear(1); g.lineTo(-w / 2, h / 2); g.save(); g.restore();
    for (let i = 7; i >= 0; i--) g.lineTo(-(w / 2 + ((i % 2) ? 3 : -2) * u), -h / 2 + (h * i) / 7);
    g.closePath(); g.fill();
    g.shadowColor = 'transparent'; g.globalAlpha = 0.07; g.fillStyle = '#000';
    for (let i = 0; i < 14; i++) g.fillRect(-w / 2, -h / 2 + (h * i) / 14, w, 1);
    g.globalAlpha = 1; g.restore();
  }
  function text(s, x, y, px, color, align = 'left', rot = 0, alpha = 1) {
    g.save(); g.translate(x, y); g.rotate(rot); g.globalAlpha = alpha;
    g.font = `${px}px ${FONT}`; g.textAlign = align; g.textBaseline = 'middle'; g.fillStyle = color; g.fillText(s, 0, 0); g.restore();
  }

  return {
    get state() { return S; },
    hit({ grade, points, combo, score }, at) {
      const from = S.score; S.score = score;
      animate(from, score, { duration: 0.35, ease: 'easeOut', onUpdate: (v) => { S.shown = v; }, onComplete: () => { S.scorePop = 1; } });
      const mult = Math.min(2, 1 + combo / 50);
      if (Math.floor(mult * 10) > Math.floor(S.mult * 10)) S.multFlare = 1;
      S.mult = mult; S.combo = combo; S.comboPop = 1; S.comboRed = 0;
      if (at) {
        S.pops.push({ x: at.x, y: at.y, text: grade, color: GRADE[grade] || GRADE.ok, life: 1, big: grade === 'perfect' ? 1.35 : grade === 'good' ? 1 : 0.75 });
        S.flyers.push({ x0: at.x, y0: at.y, text: `+${points}`, color: GRADE[grade] || GRADE.ok, k: 0 });
      }
      if (combo > 0 && combo % 10 === 0) S.milestone = { text: `${combo} in a row`, life: 1 };
    },
    miss(at) {
      if (S.combo > 0) { S.shake = 1; S.comboRed = 1; }
      S.combo = 0; S.mult = 1;
      if (at) S.marks.push({ x: at.x, y: at.y, life: 1 });
    },
    empty(at) { if (at) S.marks.push({ x: at.x, y: at.y, life: 0.5, small: true }); },
    setHealth(h) { S.health = h; },
    hint(k) { S.hint = Math.max(0, Math.min(1, k)); },
    gameOver(score) { S.over = { score, k: 0 }; S.standing = null; },
    finish(score) { S.finish = { score, k: 0 }; },
    standing(s) { S.standing = s ? { s, k: 0 } : null; },
    reset() { Object.assign(S, { score: 0, shown: 0, combo: 0, mult: 1, health: 1, healthLag: 1, pops: [], flyers: [], marks: [], over: null, standing: null, finish: null, milestone: null }); },
    draw(dt, beat) {
      size(); g.clearRect(0, 0, W, H);
      const st = strip();
      const sh = S.shake > 0 ? (Math.random() - 0.5) * 10 * u * S.shake : 0;
      // the strip of tape and the score in marker
      tape(st.x, st.y, st.w, st.h, '#d9d2bd', -0.012);
      const ph = st.h;
      S.scorePop = Math.max(0, S.scorePop - dt * 4);
      text(String(Math.round(S.shown)).padStart(6, '0'), st.x + 14 * u, st.y + ph * 0.52, ph * (0.62 + 0.12 * S.scorePop), '#141414', 'left', -0.012);
      // combo and multiplier, right side of the strip
      S.comboPop = Math.max(0, S.comboPop - dt * 5); S.multFlare = Math.max(0, S.multFlare - dt * 2); S.comboRed = Math.max(0, S.comboRed - dt * 1.2);
      const grow = Math.min(0.25, S.combo / 120);
      const comboCol = S.comboRed > 0 ? '#c8211b' : '#141414';
      text(`×${S.combo}`, st.x + st.w * 0.68 + sh, st.y + ph * 0.52, ph * (0.55 + grow + 0.15 * S.comboPop), comboCol, 'center', 0.02);
      text(`×${S.mult.toFixed(1)}`, st.x + st.w - 12 * u, st.y + ph * 0.52, ph * (0.42 + 0.2 * S.multFlare), S.multFlare > 0.1 ? '#c8211b' : '#3a3a3a', 'right', -0.03);
      // grade pops beside the jack that was hit
      S.pops = S.pops.filter((p) => (p.life -= dt * 1.6) > 0);
      for (const p of S.pops) {
        const k = 1 - p.life, s = p.big * (k < 0.15 ? 0.6 + k * 4 : 1.2 - Math.min(0.2, (k - 0.15)));
        text(p.text, p.x * W + 26 * u, p.y * H - 30 * u - k * 26 * u, 28 * u * s, p.color, 'left', -0.06, Math.min(1, p.life * 2));
      }
      // points fly to the score
      S.flyers = S.flyers.filter((f) => (f.k += dt * 1.9) < 1);
      for (const f of S.flyers) {
        const e = 1 - Math.pow(1 - f.k, 3), tx = st.x + 70 * u, ty = st.y + ph * 0.5;
        text(f.text, f.x0 * W + (tx - f.x0 * W) * e, f.y0 * H + (ty - f.y0 * H) * e - Math.sin(f.k * Math.PI) * 40 * u, 22 * u, f.color, 'center', 0, 1 - f.k * 0.5);
      }
      // a miss: a red marker X where the pulse died
      S.marks = S.marks.filter((m) => (m.life -= dt * 1.5) > 0);
      for (const m of S.marks) {
        const r = (m.small ? 7 : 16) * u; g.save(); g.globalAlpha = Math.min(1, m.life * 2); g.strokeStyle = m.small ? '#ff6a4a' : '#ff2a1f'; g.lineWidth = (m.small ? 3 : 6) * u; g.lineCap = 'round';
        g.beginPath(); g.moveTo(m.x * W - r, m.y * H - r); g.lineTo(m.x * W + r, m.y * H + r); g.moveTo(m.x * W + r, m.y * H - r); g.lineTo(m.x * W - r, m.y * H + r); g.stroke(); g.restore();
      }
      // milestone under the strip
      if (S.milestone) { const m = S.milestone; m.life -= dt * 0.8; if (m.life <= 0) S.milestone = null; else text(m.text, st.x + st.w * 0.68, st.y + ph + 34 * u, 24 * u * (1 + (1 - m.life) * 0.2), '#b8ff3d', 'center', -0.03, Math.min(1, m.life * 2)); }
      S.shake = Math.max(0, S.shake - dt / 0.15);
      // how to play, while you walk in: one line on tape near the bottom
      if (S.hint > 0 && !S.over && !S.finish) {
        const portrait = H > W, line = ['tap or press any key', 'when the ring closes'];
        const px = 24 * u, hw = Math.min(W * 0.86, 330 * u), hh = px * 2.9, hy = H * 0.8 - hh / 2;
        g.save(); g.globalAlpha = S.hint; tape(W / 2 - hw / 2, hy, hw, hh, '#d9d2bd', 0.015); g.restore();
        text(line[0], W / 2, hy + hh * 0.32, px, '#141414', 'center', 0.015, S.hint);
        text(line[1], W / 2, hy + hh * 0.7, px, '#141414', 'center', 0.015, S.hint);
      }
      // game over: a long strip of tape across the frame, then the board
      const end = S.over || S.finish;
      if (end) {
        end.k += dt;
        g.fillStyle = `rgba(5,3,4,${Math.min(0.55, end.k)})`; g.fillRect(0, 0, W, H);
        const y = H * 0.36, k = Math.min(1, end.k * 3);
        tape(W * 0.06, y - 44 * u, W * 0.88 * k, 88 * u, S.over ? '#c8211b' : '#d9d2bd', -0.03);
        if (k >= 1) {
          text(S.over ? 'game over' : 'last call', W * 0.5, y - 4 * u, 52 * u, S.over ? '#f3ecd8' : '#141414', 'center', -0.03);
          text(String(end.score), W * 0.5, y + 72 * u, 40 * u, '#ffe7a3', 'center', -0.02);
        }
        if (S.standing) {
          S.standing.k += dt; const s = S.standing.s;
          const news = s.newBest ? 'new best' : s.signedOut ? (s.wouldBe ? `would be #${s.wouldBe}, sign in to keep it` : 'sign in to keep it') : s.own ? 'your plays stay off your board' : s.rank ? `#${s.rank} of ${s.players}` : '';
          if (news) text(news, W * 0.5, y + 112 * u, 22 * u, '#b8ff3d', 'center', 0);
          const rows = [...(s.top || [])]; for (const r of s.around || []) if (!rows.some((x) => x.rank === r.rank)) rows.push(r);
          rows.forEach((r, i) => {
            const a = Math.min(1, (S.standing.k - 0.25 * i) * 3); if (a <= 0) return;
            const ry = y + 150 * u + i * 34 * u;
            tape(W * 0.14, ry - 14 * u, W * 0.72, 28 * u, r.me ? '#ffb347' : '#d9d2bd', (i % 2 ? 0.01 : -0.01));
            const name = (r.player?.handle || r.player?.displayName || 'someone').slice(0, 16);
            text(`${r.rank}  ${name}`, W * 0.17, ry, 18 * u, '#141414', 'left', 0, a);
            text(String(r.score), W * 0.83, ry, 18 * u, '#141414', 'right', 0, a);
          });
        }
        const tapAt = S.over ? 1.5 : 2;
        if (end.k > tapAt) text(S.over ? 'tap to restart' : 'tap to continue', W * 0.5, H * 0.7, 26 * u, '#f3ecd8', 'center', 0, 0.6 + 0.4 * Math.sin(end.k * 5));
      }
      tex.needsUpdate = true;
    },
    render() { const a = renderer.autoClear; renderer.autoClear = false; renderer.render(scene, cam); renderer.autoClear = a; },
  };
}
