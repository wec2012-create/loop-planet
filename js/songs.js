// The planet's data: what can be planted, the four worlds, starter planets,
// the "surprise me" composer, and the short text code used for saving and sharing.

export const STEPS = 32, ROWS = 8;

export const KINDS = [
  { id: 'volcano',    name: 'Volcano',    role: 'kick drum',    color: '#ff6a3d' },
  { id: 'geyser',     name: 'Geyser',     role: 'snare',        color: '#8fdcec' },
  { id: 'cloud',      name: 'Cloud',      role: 'hi-hat',       color: '#eef4f7' },
  { id: 'frog',       name: 'Frog',       role: 'wood block',   color: '#9ad95f' },
  { id: 'whale',      name: 'Whale',      role: 'bass',         color: '#5b95ea' },
  { id: 'mushroom',   name: 'Mushroom',   role: 'marimba',      color: '#f4585f' },
  { id: 'pine',       name: 'Pine',       role: 'thumb piano',  color: '#3fb584' },
  { id: 'crystal',    name: 'Crystal',    role: 'bell',         color: '#e09af5' },
  { id: 'house',      name: 'House',      role: 'piano chord',  color: '#ffc65c' },
  { id: 'lighthouse', name: 'Lighthouse', role: 'long synth',   color: '#ff9a86' },
];
const K = Object.fromEntries(KINDS.map((k, i) => [k.id, i]));

// sheets: eight paper layers from the sea floor to the mountain tops
export const WORLDS = [
  { id: 'meadow', name: 'Meadow', mood: 'warm and easy', scale: [0, 2, 4, 7, 9],
    sky: ['#4b9c98', '#0c2a31'], dawn: '#ffa25e', dusk: '#e0708a', day: '#fff3d6', night: '#38589a',
    sheets: ['#0f566b', '#1d7d8c', '#5dbcb0', '#f4dba6', '#a9c96f', '#6ea75c', '#467f55', '#fbf6ea'] },
  { id: 'dunes', name: 'Dunes', mood: 'dusty and moody', scale: [0, 3, 5, 7, 10],
    sky: ['#d2744a', '#421325'], dawn: '#ffc255', dusk: '#c04a6c', day: '#fff0cf', night: '#57468f',
    sheets: ['#17505e', '#25757c', '#63b0a2', '#fbdca0', '#f0b066', '#dc8249', '#ad523c', '#fff0d2'] },
  { id: 'frost', name: 'Frost', mood: 'wide and dreamy', scale: [0, 4, 6, 7, 11],
    sky: ['#8ba3d6', '#1c234d'], dawn: '#ff94a6', dusk: '#9d79d8', day: '#fffaf0', night: '#3f5cae',
    sheets: ['#23457f', '#3d73ad', '#8ac5dd', '#f2f8f8', '#d3e6ee', '#adc8e0', '#829dc8', '#ffffff'] },
  { id: 'blossom', name: 'Blossom', mood: 'sweet and strange', scale: [0, 2, 3, 7, 8],
    sky: ['#e58c9c', '#43183a'], dawn: '#ffd97a', dusk: '#a85bb0', day: '#fff4e4', night: '#644a9f',
    sheets: ['#34416f', '#4d6c9c', '#8dbac4', '#ffe9cf', '#fbc3b2', '#ee94a0', '#c26486', '#fff6ee'] },
];

export const NOTE_NAMES = ['C', 'C♯', 'D', 'E♭', 'E', 'F', 'F♯', 'G', 'A♭', 'A', 'B♭', 'B'];

export const cellKey = (step, row) => step * ROWS + row;

const NAME_A = ['Mo', 'Ta', 'Lu', 'Ori', 'Bel', 'Ka', 'Nim', 'Pel', 'Zu', 'Ava', 'Ru', 'Sol', 'Fen', 'Yo', 'Ib'];
const NAME_B = ['ra', 'lo', 'mi', 'bo', 'nu', 'via', 'dor', 'ki', 'sha', 'tan', 'weh', 'lune'];
const pick = a => a[Math.random() * a.length | 0];
const chance = p => Math.random() < p;
export const randomName = () => pick(NAME_A) + pick(NAME_B) + (chance(.3) ? ' ' + (2 + Math.random() * 8 | 0) : '');
export const randomSeed = () => Math.random() * 4096 | 0;

export const emptyPlanet = () => ({
  name: randomName(), world: 0, key: 0, bpm: 92, swing: 12, seed: randomSeed(), cells: new Map(),
});

/* ---------- text code: 2 characters per planted thing ---------- */
const A64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

export function encode(p) {
  let s = '1' + A64[p.world] + A64[p.key] + A64[p.bpm >> 6] + A64[p.bpm & 63] + A64[p.swing]
    + A64[p.seed >> 6] + A64[p.seed & 63];
  for (const [c, kind] of [...p.cells].sort((a, b) => a[0] - b[0])) {
    const n = kind << 8 | c;
    s += A64[n >> 6] + A64[n & 63];
  }
  return s + '.' + encodeURIComponent(p.name);
}

export function decode(code) {
  try {
    const dot = code.indexOf('.');
    const body = dot < 0 ? code : code.slice(0, dot);
    if (body[0] !== '1' || body.length < 8 || body.length > 8 + 512) return null;
    const v = [...body.slice(1)].map(c => A64.indexOf(c));
    if (v.includes(-1)) return null;
    const p = {
      world: v[0] % WORLDS.length, key: v[1] % 12, bpm: clamp(v[2] << 6 | v[3], 50, 180),
      swing: clamp(v[4], 0, 40), seed: v[5] << 6 | v[6], cells: new Map(), name: '',
    };
    for (let i = 7; i + 1 < v.length; i += 2) {
      const n = v[i] << 6 | v[i + 1];
      if (n >> 8 < KINDS.length) p.cells.set(n & 255, n >> 8);
    }
    p.name = (dot < 0 ? '' : decodeURIComponent(code.slice(dot + 1))).slice(0, 24).trim() || randomName();
    return p;
  } catch { return null; }
}

/* ---------- writing music ---------- */
// Puts a thing at a step, sliding to the nearest free row when the cell is taken.
function put(cells, kind, step, row) {
  step = (step % STEPS + STEPS) % STEPS;
  for (const d of [0, 1, -1, 2, -2, 3, -3]) {
    const r = row + d;
    if (r >= 0 && r < ROWS && !cells.has(cellKey(step, r))) return void cells.set(cellKey(step, r), K[kind]);
  }
}
// "0:3 4:5" = step:row pairs. "0 4 8" with a row = the same row throughout.
function song(meta, parts) {
  const p = { ...emptyPlanet(), ...meta, cells: new Map() };
  for (const [kind, notes, row] of parts)
    for (const n of notes.split(' ')) { const [s, r] = n.split(':'); put(p.cells, kind, +s, r === undefined ? row : +r); }
  return p;
}

export const STARTERS = [
  { title: 'First light', make: () => song({ name: 'First light', world: 0, key: 0, bpm: 88, swing: 16, seed: 77 }, [
    ['whale', '0:0 6:0 16:4 22:4 28:3'],
    ['house', '0:5 16:4'],
    ['volcano', '0 7 10 16 23 26', 1],
    ['geyser', '4 12 20 28', 2],
    ['cloud', '0 2 4 6 8 10 12 14 16 18 20 22 24 26 28 30', 7],
    ['mushroom', '3:4 6:6 8:5 14:3 19:4 22:6 24:5 27:6'],
    ['crystal', '12:6 31:5'],
  ]) },
  { title: 'Night market', make: () => song({ name: 'Night market', world: 1, key: 9, bpm: 104, swing: 6, seed: 1210 }, [
    ['whale', '0:0 3:0 8:1 11:0 16:0 19:0 24:3 27:2'],
    ['volcano', '0 6 8 14 16 22 24 30', 1],
    ['geyser', '4 12 20 28', 2],
    ['frog', '2:5 5:6 10:5 13:4 18:5 21:6 26:5 29:3 31:4'],
    ['pine', '0:5 3:6 6:4 9:3 16:5 19:7 22:6 25:4'],
    ['cloud', '2 6 10 14 18 22 26 30', 7],
    ['lighthouse', '8:2 24:3'],
  ]) },
  { title: 'Snowed in', make: () => song({ name: 'Snowed in', world: 2, key: 2, bpm: 70, swing: 0, seed: 2041 }, [
    ['lighthouse', '0:3 16:2'],
    ['whale', '0:0 16:1 26:0'],
    ['crystal', '0:7 6:5 10:6 16:6 22:4 27:5'],
    ['pine', '2:4 4:5 8:7 12:4 18:3 20:4 24:6 28:7'],
    ['volcano', '0 11 16', 1],
    ['geyser', '8 24', 2],
    ['cloud', '4 12 14 20 28 31', 6],
  ]) },
  { title: 'Petal rush', make: () => song({ name: 'Petal rush', world: 3, key: 4, bpm: 122, swing: 0, seed: 3300 }, [
    ['volcano', '0 4 8 12 16 20 24 28', 1],
    ['geyser', '4 12 20 28', 3],
    ['cloud', '2 6 10 14 18 22 26 30', 7],
    ['whale', '2:0 6:0 10:0 14:2 18:4 22:4 26:3 30:3'],
    ['house', '0:5 6:5 16:4 22:4'],
    ['pine', '1:4 3:5 5:7 9:6 11:5 17:4 19:5 21:7 25:6 27:5 29:4'],
    ['crystal', '12:6 28:6'],
  ]) },
];

export function surprise() {
  const p = emptyPlanet(), c = p.cells;
  p.world = Math.random() * 4 | 0;
  p.key = Math.random() * 12 | 0;
  const feel = pick(['lofi', 'lofi', 'dance', 'half', 'broken']);
  p.bpm = { lofi: 78, dance: 114, half: 68, broken: 98 }[feel] + (Math.random() * 14 | 0);
  p.swing = feel === 'lofi' ? 10 + (Math.random() * 12 | 0) : 0;

  const kick = { lofi: [[0, 7, 10], [0, 10, 11]], dance: [[0, 4, 8, 12]], half: [[0, 11], [0, 3, 10]], broken: [[0, 6, 10], [0, 3, 6, 10]] }[feel];
  const k1 = pick(kick), k2 = pick(kick), snare = feel === 'half' ? [8] : [4, 12];

  // two roots per loop keep the bass and chords in agreement
  const roots = pick([[0, 4], [0, 3], [0, 2], [4, 3], [0, 0]]);
  for (const bar of [0, 1]) {
    const at = bar * 16, root = roots[bar];
    for (const s of pick([[0, 6], [0, 3, 10], [0, 10], [0, 6, 12], [0, 8, 14]])) put(c, 'whale', at + s, root);
    const chordKind = pick(['house', 'house', 'lighthouse']);
    put(c, chordKind, at, chordKind === 'house' ? Math.min(7, root + 5) : root + 2);
    if (chordKind === 'house' && chance(.5)) put(c, 'house', at + 6, Math.min(7, root + 5));
    for (const s of bar ? k2 : k1) put(c, 'volcano', at + s, 1);
    for (const s of snare) put(c, 'geyser', at + s, 2);
  }
  const every = feel === 'half' ? 4 : 2, off = feel === 'dance' ? 2 : 0;
  for (let s = off; s < STEPS; s += feel === 'dance' ? 4 : every) if (chance(.93)) put(c, 'cloud', s, 7);

  // a short tune, answered in the second bar with a new ending
  const lead = pick(['mushroom', 'pine', 'crystal']);
  let row = 3 + (Math.random() * 3 | 0);
  const rhythm = pick([[2, 5, 8, 11], [3, 6, 8, 14], [0, 3, 6, 9, 12], [2, 4, 8, 10, 13]]);
  const tune = rhythm.map(s => [s, row = clamp(row + pick([-2, -1, -1, 1, 1, 2]), 2, 6)]);
  tune.forEach(([s, r]) => put(c, lead, s, r));
  tune.forEach(([s, r], i) => put(c, lead, s + 16, i > tune.length - 3 ? clamp(r + pick([-2, -1, 1, 2]), 2, 6) : r));

  const extra = pick(['frog', 'crystal', 'pine'].filter(x => x !== lead));
  for (const s of pick([[7, 15, 23, 31], [14, 30], [5, 13, 21, 29], [15, 27, 31]])) put(c, extra, s, 4 + (Math.random() * 3 | 0));
  return p;
}
