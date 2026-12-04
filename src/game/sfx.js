// Tap sounds of the room: a pad thump and a stick click for a hit, a dead patch-cable crackle for a miss.
// They go through band.sfx so they follow the record's loudness. Never a pitch that follows the song (the band does that).
export function createSfx(ctx, out) {
  const bus = ctx.createGain(); bus.gain.value = 0.6; bus.connect(out);
  let noise = null;
  const noiseBuf = () => {
    if (noise) return noise;
    noise = ctx.createBuffer(1, Math.round(ctx.sampleRate * 0.5), ctx.sampleRate);
    const d = noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    return noise;
  };
  function burst(at, len, type, hz, level, q = 0.7) {
    const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    s.buffer = noiseBuf(); f.type = type; f.frequency.value = hz; f.Q.value = q;
    g.gain.setValueAtTime(level, at); g.gain.exponentialRampToValueAtTime(0.001, at + len);
    s.connect(f).connect(g).connect(bus); s.start(at, Math.random() * 0.2); s.stop(at + len + 0.02);
  }
  function thump(at, from, to, len, level, wave = 'sine') {
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = wave; o.frequency.setValueAtTime(from, at); o.frequency.exponentialRampToValueAtTime(to, at + len);
    g.gain.setValueAtTime(level, at); g.gain.exponentialRampToValueAtTime(0.001, at + len);
    o.connect(g).connect(bus); o.start(at); o.stop(at + len + 0.02);
  }
  const TAP = { perfect: [1, 4200], good: [0.75, 3200], ok: [0.5, 2000] };
  return {
    hit(grade, big = false, when = 0) { // when: the AudioContext second the record plays the note, so an early press lands on it
      const at = Math.max(ctx.currentTime, when || 0), [level, hz] = TAP[grade] || TAP.ok, k = level * (big ? 1.25 : 1);
      thump(at, 210, 55, 0.12, 0.9 * k);
      burst(at, 0.045, 'highpass', hz, 0.8 * k);
      if (grade === 'perfect') burst(at + 0.015, 0.16, 'bandpass', 6800, 0.45 * k, 2); // the jack lamp's sizzle
    },
    empty() { burst(ctx.currentTime, 0.04, 'highpass', 1800, 0.3); },
    miss() { // a cable pulled live: a low pop and a dirty crackle
      const at = ctx.currentTime;
      thump(at, 110, 38, 0.2, 0.8, 'triangle');
      burst(at, 0.14, 'lowpass', 600, 0.5);
      burst(at + 0.03, 0.08, 'bandpass', 2400, 0.18, 3);
    },
    streak() { const at = ctx.currentTime; burst(at, 0.35, 'bandpass', 5200, 0.35, 1.5); thump(at, 320, 80, 0.25, 0.7); },
    warn() { const at = ctx.currentTime; thump(at, 880, 860, 0.09, 0.35, 'square'); thump(at + 0.14, 660, 650, 0.12, 0.35, 'square'); },
  };
}
