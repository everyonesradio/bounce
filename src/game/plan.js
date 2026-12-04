// Who plays what, and where the camera stands. Pure functions of the song: no song second lives here.

export const INSTRUMENTS = ['pads', 'bass', 'keys', 'mic', 'decks'];

const FAMILY = (name = '', stem = '') => {
  const n = name.toLowerCase();
  if (n.includes('drum')) return 'pads';
  if (n.includes('voice') || n.includes('vocal') || stem === 'vocals') return 'mic';
  if (n.includes('bass')) return 'bass';
  if (stem === 'other') return 'decks';
  return 'keys';
};

// Each target goes to the instrument whose part the record plays at that moment.
export function instrumentOf(target, onsets, tol = 0.045) {
  if (target.stem === 'drums') return 'pads';
  const near = (list) => list && list.some((t) => Math.abs(t - target.t) <= tol);
  if (near(onsets.mic)) return 'mic';
  if (near(onsets.bass)) return 'bass';
  if (target.stem === 'other') return 'decks';
  if (near(onsets.pads)) return 'pads';
  return 'keys';
}

export function onsetsFrom(notes) {
  const out = { pads: [], bass: [], keys: [], mic: [], decks: [] };
  for (const tr of notes?.tracks || []) {
    const fam = FAMILY(tr.name, tr.notes?.[0]?.stem);
    for (const n of tr.notes || []) out[fam].push(n.t);
  }
  for (const k of Object.keys(out)) out[k].sort((a, b) => a - b);
  return out;
}

// Rule 2 of the reel: the easiest chart, no two presses under 0.3 s apart. Keep a big one, then the one on a beat,
// then the earlier one; never move a time.
export function thin(targets, beat, beat0) {
  const onBeat = (t) => { const k = (t - beat0) / beat; return Math.abs(k - Math.round(k)) < 0.08; };
  const kept = [];
  for (const g of targets) {
    const last = kept[kept.length - 1];
    if (last && g.t - last.t < 0.3) {
      const score = (x) => (x.big ? 2 : 0) + (onBeat(x.t) ? 1 : 0);
      if (score(g) > score(last)) kept[kept.length - 1] = g;
      continue;
    }
    kept.push(g);
  }
  return kept;
}

// The level is a journey of two-bar shots. Each shot hands every press inside it to one instrument (the one the record
// leans on there), so a stranger watches one jack at a time; the next shot moves to another instrument and another
// angle, half the time one of that player's own. The bar before the peak lifts the camera straight up; the peak's first shot is the set piece.
const KINDS = ['over', 'close', 'hero', 'side', 'over', 'low', 'hero', 'top', 'wide']; // 'over' & 'hero' are each player's own

export function planShots(song, targets, { barsPerShot = 2, bars = song.bars || [] } = {}) {
  const sections = song.analysis?.sections || [];
  const peak = sections.reduce((a, s) => (!a || (s.energy ?? 0) > (a.energy ?? 0) ? s : a), null);
  const dropAt = peak ? peak.t0 : Infinity;
  const shots = [];
  let prevInst = null, k = 0;
  for (let i = 0; i < bars.length; i += barsPerShot) {
    let t0 = bars[i], t1 = bars[i + barsPerShot] ?? song.duration;
    // the shot that holds the drop starts on it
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
    if (!ranked.length) ranked = [prevInst || 'pads'];
    let inst = ranked[0];
    if (inst === prevInst && ranked[1] && count[ranked[1]] >= inside.length * 0.2) inst = ranked[1];
    if (inst === prevInst && !ranked[1]) inst = rotate(prevInst);
    const sec = sections.find((s) => t0 >= s.t0 - 0.01 && t0 < s.t1);
    const isDrop = Math.abs(t0 - dropAt) < 0.05;
    const isRise = !isDrop && dropAt - t1 < 0.05 && dropAt - t1 > -0.05 && t1 - t0 > 0;
    const kind = isDrop ? 'drop' : isRise ? 'rise' : KINDS[k++ % KINDS.length];
    prevInst = inst;
    for (const g of inside) g.inst = inst;
    return { t0, t1, inst, kind, section: sec?.kind || sec?.name?.toLowerCase() || '' };
  }
  return { shots, dropAt };
}

function rotate(inst) {
  const i = INSTRUMENTS.indexOf(inst);
  return INSTRUMENTS[(i + 1) % INSTRUMENTS.length];
}

export const shotAt = (shots, t) => {
  for (let i = shots.length - 1; i >= 0; i--) if (t >= shots[i].t0) return { shot: shots[i], i };
  return { shot: shots[0], i: 0 };
};
