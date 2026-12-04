// Bounce: the room plays when you do. A pulse runs down a patch cable to an instrument's jack; tap as it lands.
// Every song-bound thing comes from song.json (the stems, the chart, the sections, the bars); the beat from PlayMCP.beat().
import { SongBand, SlicePlayer } from '/lib/band.js';
import { loadSong } from '/lib/song.js';
import { createWorld } from './world.js';
import { createHud } from './hud.js';
import { createSfx } from './sfx.js';
import { instrumentOf, onsetsFrom, planShots, shotAt } from './plan.js';

const PM = window.PlayMCP;
const params = new URLSearchParams(location.search);
const LEAD_BEATS = 4;
const forceKind = params.get('frame'); // a pulse is on the cable for one bar before it lands

const canvas = document.getElementById('stage');
const world = createWorld(canvas);
const hud = createHud(world.renderer);

const json = (u) => fetch(u).then((r) => (r.ok ? r.json() : null)).catch(() => null);

async function boot() {
  const song = await loadSong();
  const ctx = new AudioContext();
  // the hall: the whole mix passes a lowpass that is shut while you walk in through the crowd and opens at the front
  const hall = ctx.createBiquadFilter(); hall.type = 'lowpass'; hall.frequency.value = 20000; hall.Q.value = 0.5; hall.connect(ctx.destination);
  const player = new SlicePlayer(ctx, { ...song.audio, earn: null, output: hall });
  const band = new SongBand(player, { chart: song.chart, notes: 'notes.json', band: 'band.json', sound: 'pluck' });
  let startAt = Math.max(0, +params.get('seek') || 0), started = false;
  async function start() {
    if (ctx.state !== 'running') await ctx.resume();
    if (player.playing) return;
    const from = started ? player.time() : startAt; started = true;
    await player.start(from);
  }
  const loading = (async () => { await player.load(); await band.load(); })();
  PM.register({
    title: 'Bounce: Just The Way You Are', canvas,
    duration: song.duration, chart: song.chart,
    getTime: () => player.time(), isPlaying: () => player.playing,
    play: () => start(), pause: () => player.pause(),
    seek: (t) => { startAt = t; return player.seek(t); },
    orientations: ['portrait', 'landscape'], platforms: ['desktop', 'mobile'],
    hud: 'game', board: 'game',
    ready: loading,
  });
  const [notes, drums, bandData] = await Promise.all([json('notes.json'), json('drums.json'), json('band.json'), loading]);
  const sfx = createSfx(ctx, band.sfx);

  // who plays what, and the shots
  const onsets = onsetsFrom(notes);
  const targets = song.chart.targets.map((g) => ({ ...g, inst: instrumentOf(g, onsets) }));
  // the entrance chapter (song.json marks it) is the walk in; the shots start on the downbeat where it ends
  const entryIdx = song.chapters.findIndex((c) => c.entrance);
  const enterEnd = entryIdx >= 0 ? (song.chapters[entryIdx + 1]?.t0 ?? 0) : 0;
  const enterShot = { t0: 0, t1: enterEnd, inst: 'mic', kind: 'enter', section: 'door' };
  const downbeats = song.chart.downbeats || song.bars;
  const { shots } = planShots(song, targets, { bars: downbeats.filter((t) => t >= enterEnd - 0.01) });
  const byId = new Map(targets.map((g) => [g.id, g]));
  const instOf = (target) => byId.get(target?.id)?.inst || 'pads';

  // what the room hears: envelopes from the drum hits and the parts' onsets
  const cls = drums?.classes || {};
  const lists = { kick: (cls.kick || []).map((x) => x.t), snare: (cls.snare || []).map((x) => x.t), hat: (cls.hats || []).map((x) => x.t) };
  const env = (list, t, tau) => {
    let lo = 0, hi = list.length - 1, k = -1;
    while (lo <= hi) { const m = (lo + hi) >> 1; if (list[m] <= t) { k = m; lo = m + 1; } else hi = m - 1; }
    return k < 0 ? 0 : Math.exp(-(t - list[k]) / tau);
  };
  const sections = song.analysis?.sections || [];
  const sectionKind = (s) => (s?.name || '').toLowerCase().replace(/\s*\d+$/, '');
  function hearing(t, beat) {
    const sec = song.sectionAt(t);
    let kind = sectionKind(sec);
    if (kind === 'drop' && (sec.energy ?? 1) < 0.8) kind = 'verse';
    let hue;
    if (bandData?.slots) { const s = bandData.slots[Math.floor((t - bandData.first) / bandData.step)]; if (s) hue = s[2] / 12; }
    return {
      section: kind, energy: sec?.energy ?? 0.5, playing: player.playing, beatPhase: beat?.phase ?? 0, chordHue: hue,
      kick: env(lists.kick, t, 0.11), snare: env(lists.snare, t, 0.14), hat: env(lists.hat, t, 0.06),
      melody: env(onsets.keys, t, 0.25), bassLevel: env(onsets.bass, t, 0.3), voice: env(onsets.mic, t, 0.35),
    };
  }

  // health, the run, the end
  let health = 1, warned = false, over = false, finished = false, overAt = 0, standingAt = 0;
  let hitStopUntil = 0;
  const setHealth = (h) => {
    health = Math.max(0, Math.min(1, h)); hud.setHealth(health);
    // no game over: every run plays the whole song, and the score goes on the game's leaderboard
  };
  const restart = () => {
    over = false; finished = false; warned = false; health = 1; shown.length = 0; hud.reset(); world.reset?.();
    PM.restart(); PM.play();
  };

  const screenOf = (name) => world.jackScreen(name);
  PM.on('hit', (e) => {
    const name = instOf(e.target);
    band.hit(e.target, e.grade); sfx.hit(e.grade, !!e.target?.big, e.at);
    // the picture answers when the note is heard: an early press waits for it, a late one shows at once
    shown.push({ e, name, at: e.target?.t ?? 0 });
    if (e.grade !== 'ok') setHealth(health + 0.025);
  });
  PM.on('miss', (e) => {
    const name = instOf(e.target);
    band.miss(); sfx.miss(); world.miss(e.target, name); hud.miss(screenOf(name)); world.setStreak(0);
    setHealth(health - 0.08);
  });
  PM.on('empty', () => {
    if (player.time() < enterEnd) return; // a tap on the way in is free
    const name = shotAt(shots, player.time()).shot?.inst || 'pads';
    sfx.empty(); world.empty(name); hud.empty(screenOf(name));
    setHealth(health - 0.03);
  });
  PM.on('press', () => { if (over && performance.now() - overAt > 1500) restart(); });
  PM.on('finish', (r) => { finished = true; hud.finish(r?.score ?? PM.judge()?.score ?? 0); });
  PM.on('standing', (s) => { standingAt = performance.now(); hud.standing(s); });
  PM.on('continue', () => PM.done());



  const shown = [];
  function show(t) {
    while (shown.length && shown[0].at <= t + 0.004) {
      const { e, name } = shown.shift();
      world.hit(e.target, e.grade, name); hud.hit(e, screenOf(name)); world.setStreak(e.combo);
      if (e.combo > 0 && e.combo % 10 === 0) sfx.streak();
      if (e.grade === 'perfect') hitStopUntil = performance.now() + 50;
    }
  }
  // how shut the hall is: closed for the walk, opening over its last stretch (share of the chapter, never a second)
  function muffle(t) {
    const k = enterEnd > 0 ? Math.max(0, Math.min(1, t / enterEnd)) : 1;
    const open = k < 0.68 ? 0 : Math.min(1, (k - 0.68) / 0.3);
    const hz = 320 * Math.pow(20000 / 320, open * open * (3 - 2 * open));
    hall.frequency.setTargetAtTime(hz, ctx.currentTime, 0.06);
  }

  // the player the camera is on comes forward in the mix: their stem up, the rest of the record back a little
  const STEMS_OF = { pads: ['drums'], bass: ['bass'], mic: ['vocals'], keys: ['piano', 'guitar'], decks: ['other'] };
  let focusAt = 0;
  function focusStem(name) {
    const now = ctx.currentTime; if (now - focusAt < 0.2 || !player.bed) return; focusAt = now;
    const up = STEMS_OF[name] || [];
    for (const n of player.names || []) {
      const g = player.bed[n]?.gain; if (!g) continue;
      const want = !name ? 1 : up.includes(n) ? 1.35 : 0.62;
      if (Math.abs(g.value - want) > 0.02) g.setTargetAtTime(want, now, 0.25);
    }
  }

  // the loop
  let last = performance.now();
  function frame(nowMs) {
    requestAnimationFrame(frame);
    const dt = Math.min(0.05, (nowMs - last) / 1000); last = nowMs;
    if (over && performance.now() - overAt > (standingAt > overAt ? 10000 : 3000)) restart();
    if (nowMs < hitStopUntil) return; // hit-stop: the picture holds on the contact, the song goes on
    const t = PM.audibleTime ? PM.audibleTime() : player.time();
    const beat = PM.beat?.() || null;
    const beatSec = beat?.beatSec || 0.5;
    const lead = LEAD_BEATS * beatSec;
    show(t); muffle(t);
    const entering = t < enterEnd;
    let { shot, i } = entering ? { shot: enterShot, i: -1 } : shotAt(shots, t);
    if (forceKind && !entering) shot = { ...shot, kind: forceKind }; // dev: ?frame=top shows every shot as that kind
    const shotK = (t - shot.t0) / Math.max(0.001, shot.t1 - shot.t0);
    const inView = [];
    for (let k = 0; k < targets.length; k++) {
      const g = targets[k], d = g.t - t;
      if (d > lead) break;
      if (d < -0.9) continue;
      inView.push({ target: g, u: 1 - d / lead, dt: -d });
    }
    const music = hearing(t, beat); music.beatIndex = Math.floor(beat?.beat ?? 0);
    focusStem(entering || ['wide', 'rise', 'drop'].includes(shot.kind) ? null : shot.inst); // the whole room on the wide shots
    hud.hint(entering ? 1 : t < enterEnd + 6 ? 1 - (t - enterEnd) / 6 : 0);
    world.frame({ t, dt, now: nowMs / 1000, music, shot, shotK, shotIndex: i, inView, health: 1, frozen: over });
    hud.draw(dt, beat?.phase ?? 0);
    hud.render();
  }
  requestAnimationFrame(frame);
}

const ready = boot();
ready.catch((e) => console.error('[bounce] boot failed', e));
