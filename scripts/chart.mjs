// The reel's chart: the easiest model chart, thinned so no two presses are under 0.3 s apart. Times never move.
import { readFileSync, writeFileSync } from 'node:fs';
import { thin } from '../src/game/plan.js';
const [src, out] = process.argv.slice(2);
const c = JSON.parse(readFileSync(src, 'utf8'));
const before = c.targets.length;
c.targets = thin(c.targets, c.grid.beat, c.grid.beat0);
const keep = new Set(c.targets.map((t) => t.id));
if (c.partNotes) for (const k of Object.keys(c.partNotes)) if (Array.isArray(c.partNotes[k])) c.partNotes[k] = c.partNotes[k].filter((t) => c.targets.some((g) => Math.abs(g.t - t) < 0.002));
delete c.stats;
writeFileSync(out, JSON.stringify(c));
console.log(`${before} → ${c.targets.length} targets`, keep.size);
