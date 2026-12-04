// The game's chart, from the model chart and the song's measured drums:
// - the beat grid is fitted to the drum stem's own kicks and snares (the analysis grid drifts up to ~160 ms on this
//   record), with downbeats every four beats from the first kick, so PlayMCP.beat() and the camera's bars sit on the drums;
// - the entrance chapter (song.json's first chapter) has no presses: the walk in through the crowd;
// - no two presses under 0.3 s apart (keep a big one, then the one on a beat, then the earlier one). Times never move.
// usage: node scripts/chart.mjs <model chart.json> <drums.json> <song.json> <out chart.json>
import { readFileSync, writeFileSync } from 'node:fs';
import { thin } from '../src/game/plan.js';

const [src, drumsPath, songPath, out] = process.argv.slice(2);
const read = (p) => JSON.parse(readFileSync(p, 'utf8'));
const c = read(src), drums = read(drumsPath), song = read(songPath);

// fit beat = t0 + k * period to the drum hits, in two passes (the second drops the hits off the beat)
const hits = [...(drums.classes.kick || []), ...(drums.classes.snare || [])].map((x) => x.t).sort((a, b) => a - b);
function fit(points, period, t0) {
  const rows = points.map((t) => [Math.round((t - t0) / period), t]).filter(([k, t]) => Math.abs(t - (t0 + k * period)) < period * 0.2);
  const n = rows.length, sk = rows.reduce((s, r) => s + r[0], 0), st = rows.reduce((s, r) => s + r[1], 0);
  const skk = rows.reduce((s, r) => s + r[0] * r[0], 0), skt = rows.reduce((s, r) => s + r[0] * r[1], 0);
  const p = (n * skt - sk * st) / (n * skk - sk * sk);
  return { period: p, t0: (st - p * sk) / n, n };
}
let g = fit(hits, c.grid.beat, hits[0]);
g = fit(hits, g.period, g.t0);
const firstKick = (drums.classes.kick || [])[0]?.t ?? g.t0;
const kFirst = Math.round((firstKick - g.t0) / g.period);
let beat0 = g.t0 + kFirst * g.period;
while (beat0 - g.period > -1e-6) beat0 -= g.period; // the first beat at or after 0
const beats = [], downbeats = [];
for (let t = beat0, k = 0; t <= c.duration; t += g.period, k++) {
  beats.push(+t.toFixed(4));
  if ((Math.round((t - firstKick) / g.period) % 4 + 4) % 4 === 0) downbeats.push(+t.toFixed(4));
}
c.beats = beats; c.downbeats = downbeats;
c.grid = { bpm: +(60 / g.period).toFixed(3), beat: +g.period.toFixed(5), bar: +(4 * g.period).toFixed(5), beat0: beats[0], downbeat0: downbeats[0], beatsPerBar: 4, fittedOn: `${g.n} drum hits` };

// the entrance: no presses before the second chapter starts
const entranceEnd = song.chapters?.[1]?.t0 ?? 0;
const before = c.targets.length;
c.targets = thin(c.targets.filter((t) => t.t >= entranceEnd), c.grid.beat, c.grid.beat0);
if (c.partNotes) for (const k of Object.keys(c.partNotes)) if (Array.isArray(c.partNotes[k])) c.partNotes[k] = c.partNotes[k].filter((t) => c.targets.some((x) => Math.abs(x.t - t) < 0.002));
delete c.stats;
writeFileSync(out, JSON.stringify(c));
console.log(`${before} → ${c.targets.length} targets · ${c.grid.bpm} bpm fitted on ${g.n} hits · first downbeat ${c.grid.downbeat0} · first press ${c.targets[0].t}`);
