// Turns text into pen strokes. No DOM in here except drawPage(), so it runs in Node for tests.
//
// A hand is { glyphs: { a: [sample, ...] }, cuts: [sample, ...], style? } (style: see sample.js).
// A sample is a list of strokes, a stroke is a list of [x, y, pressure?] points,
// y pointing up: baseline 0, x-height 50, ascender 95, descender -40.
import { SAMPLE } from './sample.js';

export const PAGE = { w: 794, h: 1123 }; // A4 at 96 dpi
export const PAPERS = {
  homework: { ruled: true, pitch: 31, left: 112, right: 748, top: 124, bottom: 1080, tilt: 0.4, bg: '#fdfdfb' },
  notes: { grid: 19, pitch: 38, left: 57, right: 748, top: 95, bottom: 1080, tilt: 0.8, bg: '#fcfdfc' },
  letter: { pitch: 36, left: 88, right: 706, top: 120, bottom: 1030, tilt: 1.6, bg: '#fbf6ea' },
  french: { ruled: true, pitch: 30.24, left: 160, right: 748, top: 125.96, bottom: 1080, tilt: 0.4, bg: '#fdfdfd' },
  legal: { ruled: true, pitch: 34, left: 128, right: 748, top: 130, bottom: 1080, tilt: 0.5, bg: '#fbf0a4' },
  kraft: { pitch: 38, left: 80, right: 714, top: 116, bottom: 1030, tilt: 1.8, bg: '#cfae84' },
};

const TAU = Math.PI * 2;
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

function rng(seed) { // mulberry32
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ---------- pen paths ----------

const length = s => s.reduce((n, p, i) => i ? n + Math.hypot(p[0] - s[i - 1][0], p[1] - s[i - 1][1]) : 0, 0);

export function resample(stroke, n) {
  const total = length(stroke), out = [];
  if (!total) return Array.from({ length: n }, (_, i) => [stroke[0][0] + i * 0.1, stroke[0][1], stroke[0][2] ?? 0.5]);
  let i = 1, walked = 0;
  for (let k = 0; k < n; k++) {
    const goal = total * k / (n - 1);
    let seg;
    while ((seg = Math.hypot(stroke[i][0] - stroke[i - 1][0], stroke[i][1] - stroke[i - 1][1])) + walked < goal && i < stroke.length - 1) {
      walked += seg;
      i++;
    }
    const t = seg ? clamp((goal - walked) / seg, 0, 1) : 0, a = stroke[i - 1], b = stroke[i];
    out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, (a[2] ?? 0.5) + ((b[2] ?? 0.5) - (a[2] ?? 0.5)) * t]);
  }
  return out;
}

export function smooth(s) { // Catmull-Rom through the points, for sparse paths like the sample hand
  const out = [];
  for (let i = 0; i < s.length - 1; i++) {
    const p = [s[i - 1] ?? s[i], s[i], s[i + 1], s[i + 2] ?? s[i + 1]];
    for (let t = 0; t < 1; t += 0.125) {
      out.push([0, 1, 2].map(d => {
        const [a, b, c, e] = p.map(q => q[d] ?? 0.5);
        return 0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - e) * t * t + (3 * b - a - 3 * c + e) * t ** 3);
      }));
    }
  }
  return [...out, s.at(-1)];
}

const prepared = new WeakMap();
function prepare(sample) { // even, dense points
  if (!prepared.has(sample)) {
    prepared.set(sample, sample.map(s => {
      const line = s.length > 2 ? smooth(s) : s;
      return resample(line, clamp(Math.round(length(line) / 5), 3, 90));
    }));
  }
  return prepared.get(sample);
}

function blend(a, b, t) { // null when the two were not drawn the same way
  if (a.length !== b.length) return null;
  const out = [];
  for (let i = 0; i < a.length; i++) {
    const n = Math.max(a[i].length, b[i].length), p = resample(a[i], n), q = resample(b[i], n);
    if (p.reduce((d, v, k) => d + Math.hypot(v[0] - q[k][0], v[1] - q[k][1]), 0) / n > 12) return null;
    out.push(p.map((v, k) => v.map((c, d) => c + (q[k][d] - c) * t)));
  }
  return out;
}

// ---------- size check ----------

const box = strokes => {
  const xs = strokes.flat().map(p => p[0]), ys = strokes.flat().map(p => p[1]);
  return { x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys) };
};
/** Where a character belongs: { x0, x1, y0, y1 } in letter units. */
export const zone = ch => box(SAMPLE.glyphs[ch][0]);

/** Puts a drawn letter at the right size and on the line. { sample, moved } or { bad: reason }. */
export function fit(ch, strokes) {
  const want = zone(ch), got = box(strokes), h = got.y1 - got.y0, w = got.x1 - got.x0, wantH = want.y1 - want.y0, wantW = want.x1 - want.x0;
  if (wantH < 26) { // full stops, commas, dashes: only the height on the line matters
    if (Math.max(h, w) > 75) return { bad: 'big' };
    const off = (want.y0 + want.y1 - got.y0 - got.y1) / 2;
    return Math.abs(off) < 14 ? { sample: strokes } : { sample: strokes.map(s => s.map(([x, y, ...p]) => [x, y + off, ...p])), moved: true };
  }
  if (h < 9) return { bad: 'small' };
  if (h > wantH * 1.8 || (w > wantW * 2.6 && w > 100)) return { bad: 'big' };
  const k = wantH / h;
  if (k > 0.74 && k < 1.38 && Math.abs(got.y0 - want.y0) < 13) return { sample: strokes };
  return { sample: strokes.map(s => s.map(([x, y, ...p]) => [(x - got.x0) * k, (y - got.y0) * k + want.y0, ...p])), moved: true };
}

// ---------- slips of the pen ----------

const LOOKALIKE = { a: 'oe', b: 'dh', c: 'e', d: 'b', e: 'ai', f: 't', g: 'q', h: 'n', i: 'e', j: 'g', k: 'h', l: 't', m: 'n', n: 'm', o: 'a', p: 'b', q: 'g', r: 'n', s: 'z', t: 'l', u: 'v', v: 'u', w: 'v', x: 's', y: 'g', z: 's' };

function slip(word, rnd) { // a believable misspelling, or null
  const at = [...word].map((c, i) => i).filter(i => /[a-z]/.test(word[i]));
  if (at.length < 2) return null;
  const i = at[1 + Math.floor(rnd() * (at.length - 1))], kind = rnd();
  if (kind < 0.4 && /[a-z]/.test(word[i - 1]) && word[i - 1] !== word[i]) return word.slice(0, i - 1) + word[i] + word[i - 1] + word.slice(i + 1);
  if (kind < 0.6) return word.slice(0, i) + word[i] + word.slice(i);
  const wrong = LOOKALIKE[word[i]];
  return word.slice(0, i) + wrong[Math.floor(rnd() * wrong.length)] + word.slice(i + 1);
}

// Cross-outs on a 0..1 box, x along the word and y down through it.
const CUTS = {
  line: r => [[[-0.03, 0.5 + r() * 0.2], [0.5, 0.45 + r() * 0.2], [1.04, 0.35 + r() * 0.25]]],
  double: r => [CUTS.line(r)[0], CUTS.line(r)[0].map(([x, y]) => [x + r() * 0.04, y + 0.18])],
  zigzag: (r, n) => {
    const k = Math.max(4, Math.round(n * 2.2));
    return [Array.from({ length: k }, (_, i) => [i / (k - 1) + (r() - 0.5) * 0.05, i % 2 ? 0.02 + r() * 0.25 : 0.75 + r() * 0.3])];
  },
  scribble: (r, n) => {
    const k = Math.max(10, Math.round(n * 8)), a = r() * TAU;
    return [Array.from({ length: k }, (_, i) => [i / (k - 1) * 0.94 + Math.cos(i * 1.7 + a) * (0.28 / n + 0.02) + 0.03, 0.5 + Math.sin(i * 1.7 + a) * (0.3 + r() * 0.22)])];
  },
};

// ---------- text ----------

const SWAP = { '’': "'", '‘': "'", '“': '"', '”': '"', '«': '"', '»': '"', '–': '-', '—': '-', '…': '...', 'œ': 'oe', 'Œ': 'OE', 'æ': 'ae', 'Æ': 'AE', 'ß': 'ss', '•': '-', '\t': '  ', '\u00a0': ' ', '\u202f': ' ' };

const glyphOf = (hand, ch) => hand.glyphs[ch]?.length ? hand.glyphs[ch] : SAMPLE.glyphs[ch];

export function clean(text) {
  const skipped = new Set();
  const out = [...text.replace(/\r\n?/g, '\n').normalize('NFC')].map(c => SWAP[c] ?? c).join('').normalize('NFD');
  return {
    text: [...out].filter(c => c === ' ' || c === '\n' || SAMPLE.glyphs[c] || (c !== '\ufe0f' && c !== '\u200d' && skipped.add(c), false)).join(''),
    skipped: [...skipped],
  };
}

// How far a letter reaches left and right at each height, so slanted letters can tuck together.
const BAND = 10, BANDS = 18;
function edges(shape) {
  const lo = Array(BANDS).fill(Infinity), hi = Array(BANDS).fill(-Infinity);
  for (const [x, y] of shape.flat()) {
    const mid = clamp(Math.floor((y + 50) / BAND), 0, BANDS - 1);
    for (let b = Math.max(0, mid - 1); b <= Math.min(BANDS - 1, mid + 1); b++) { lo[b] = Math.min(lo[b], x); hi[b] = Math.max(hi[b], x); }
  }
  return { lo, hi };
}
// Space between two boxes that is really empty, up to half of the first letter.
function tuck(a, b) {
  const p = edges(a.shape), q = edges(b.shape);
  const free = Math.min(...p.hi.map((hi, i) => a.w - hi + q.lo[i]));
  return Number.isFinite(free) ? clamp(free, 0, a.w * 0.5) : 0;
}

// Where a pen that keeps going leaves a printed letter and where it meets the next one: letters, then the lowest and highest point to look.
// Nobody joins after b, g, j, p, q, s, x, y and z, so there the pen is lifted.
const LEAVE = [['acdehiklmntu', -8, 14], ['orvwf', 34, 54]], MEET = [['ijmnpruvwxyz', 32, 60], ['acdegoq', 14, 34], ['bfhklt', 22, 40], ['s', 28, 48]];
function touch(shape, ch, table, side) { // the point furthest to that side
  const [, lo, hi] = table.find(([set]) => set.includes(ch)) ?? [];
  return shape.flat().reduce((best, p) => p[1] >= lo && p[1] <= hi && (!best || (p[0] - best[0]) * side > 0) ? p : best, null);
}
function bridge(from, to) { // a light upstroke that leaves flat and arrives climbing
  const dx = to[0] - from[0], dy = to[1] - from[1], dip = dy < 12 ? 7 : 2, a = [from[0] + dx * 0.5, from[1] - dip], b = [to[0] - dx * 0.3, to[1] - dy * 0.45 - dip];
  return Array.from({ length: 11 }, (_, i) => { const t = i / 10, u = 1 - t; return [...[0, 1].map(d => u ** 3 * from[d] + 3 * u * u * t * a[d] + 3 * u * t * t * b[d] + t ** 3 * to[d]), 0.42]; });
}

// Splits into letters, keeping accents on the letter they belong to.
const letters = s => s.match(/.[\u0300-\u036f]*/gsu) ?? [];

// ---------- writing ----------

/**
 * opts: { paper, mess: 0..1, mistakes: 0..1, size: ~1, typos: bool, seed, forget: [word, letter] to squeeze in later }
 * Returns { pages: [[stroke]], skipped, log }. A stroke is { pts: [[x, y, width]], light, ch, id }.
 * Every word has its own luck, so changing a setting or another word leaves it as it was. The id says which stroke of which letter it is.
 * log says what was written, crossed out and squeezed in, in order.
 */
export function write(raw, hand, opts) {
  const { mess, mistakes, size, typos, seed, forget } = opts;
  const { text, skipped } = clean(raw);
  const { weight = 1, loose: wild = 1, gap = 1, size: own = 1, jumpy = 0, mirror = 0, join = false, link = false } = hand.style ?? {};
  const paper = PAPERS[opts.paper], luckOf = (...where) => rng(where.reduce((h, v) => Math.imul(h ^ (v + 0x9e3779b9), 0x85ebca6b) ^ (h >>> 13), seed));
  let rnd = rng(seed), word = [0, 0], lines = 0; // word: paragraph and place in it
  // Big writing takes every second line, or a taller row of squares. Unlined paper just spaces out.
  const step = paper.ruled ? paper.pitch * (size * own > 1.32 ? 2 : 1) : paper.grid ? paper.grid * Math.max(2, Math.round(size * own * 1.9)) : paper.pitch * Math.max(0.8, size * own);
  const jit = n => (rnd() + rnd() - 1) * n; // most often near 0, never beyond ±n
  const pick = list => list[Math.floor(rnd() * list.length)];
  const wave = period => { const a = rnd() * TAU, b = rnd() * TAU; return t => (Math.sin(t / period + a) + Math.sin(t * 2.3 / period + b)) / 2; };
  const drift = { base: wave(90), slant: wave(260), size: wave(330), gap: wave(140), ink: wave(75) };

  const pages = [[]], log = [], last = {};
  let y = paper.top, x, line, ink = 0; // ink: how far the pen has travelled, drives the slow drifts

  const loose = () => wild * (0.3 + mess) * (0.75 + 0.6 * (y - paper.top) / (paper.bottom - paper.top)); // tired by the end of the page
  const unit = () => paper.pitch * 0.36 / 50 * size * own * (1 + drift.size(ink) * 0.07 * loose());

  function startLine() {
    const before = rnd;
    rnd = luckOf(-1, lines++);
    line = { from: paper.left + jit(7) * loose() + rnd() * 3, slope: jit(0.011) * paper.tilt, lift: jit(2) * paper.tilt * loose() };
    x = line.from;
    rnd = before;
  }
  function newLine() {
    y += step;
    if (y > paper.bottom) { y = paper.top; pages.push([]); }
    startLine();
  }
  const baseline = at => y - 1 + line.lift + (at - paper.left) * line.slope + drift.base(ink + at) * 1.7 * loose();

  // One letter, never drawn the same way twice. Letter units, y still up.
  function letter(cluster) {
    const [ch, ...marks] = cluster, samples = glyphOf(hand, ch);
    let i = Math.floor(rnd() * samples.length);
    if (samples.length > 1 && i === last[ch]) i = (i + 1) % samples.length;
    last[ch] = i;
    let shape = prepare(samples[i]);
    if (samples.length > 1) shape = blend(shape, prepare(samples[(i + 1 + Math.floor(rnd() * (samples.length - 1))) % samples.length]), rnd() * 0.6) ?? shape;
    if (marks.length) {
      if ('ij'.includes(ch) && shape.length > 1 && !marks.includes('\u0327')) shape = shape.slice(0, -1); // the accent replaces the dot
      const xs = shape.flat().map(p => p[0]), mid = (Math.min(...xs) + Math.max(...xs)) / 2, up = /[A-Z]/.test(ch) ? 36 : 0;
      shape = [...shape, ...marks.flatMap(m => prepare(pick(glyphOf(hand, m))).map(s => s.map(([a, b, p]) => [a + mid, b + (m === '\u0327' ? 0 : up), p])))];
    }

    if (rnd() < mirror && /[szSZNJ3]/.test(ch)) { const w = Math.max(...shape.flat().map(p => p[0])); shape = shape.map(s => s.map(([a, b, p]) => [w - a, b, p])); }

    const m = loose() * (samples.length > 1 ? 0.85 : 1.1);
    const sx = 1 + jit(0.12) * m, sy = 1 + jit(0.11) * m, turn = jit(0.07) * m, lean = drift.slant(ink) * 0.1 * m + jit(0.07) * m;
    const f = [rnd() * TAU, rnd() * TAU, 20 + rnd() * 16, 20 + rnd() * 16], bend = 2.6 * m;
    shape = shape.map((s, k) => {
      const ox = k ? jit(4) * m : 0, oy = k ? jit(4) * m : 0; // dots and bars land where they land
      const ex = jit(6) * m, ey = jit(6) * m; // loops do not quite close
      return s.map(([px, py, pr], j) => {
        const t = (j / (s.length - 1)) ** 2;
        let a = px + ox + ex * t + bend * Math.sin(py / f[2] + f[0]), b = py + oy + ey * t + bend * Math.sin(px / f[3] + f[1]);
        a *= sx; b *= sy;
        return [a + b * (lean + turn), b - a * turn, pr];
      });
    });
    if (jumpy) { const up = jit(jumpy), k = 1 + jit(0.2); shape = shape.map(s => s.map(([a, b, p]) => [a * k, b * k + up, p])); }
    const xs = shape.flat().map(p => p[0]), left = Math.min(...xs);
    return { ch, shape: shape.map(s => s.map(([a, b, p]) => [a - left, b, p])), w: Math.max(...xs) - left };
  }

  function ink1(shape, ch, ox, oy, k, id, heavy = 1) { // puts one letter-space shape on the page
    for (const [nth, s] of shape.entries()) {
      const wob = wave(7), n = s.length - 1;
      const pts = s.map(([a, b, p], j) => {
        const taper = Math.min(1, 0.72 + j * 0.14, 0.6 + (n - j) * 0.14);
        return [ox + a * k, oy - b * k, 1.35 * weight * Math.sqrt(size) * heavy * taper * (0.7 + p * 0.6) * (1 + wob(j) * 0.12)];
      });
      pages.at(-1).push({ pts, ch, id: `${word.join('.')} ${id}.${nth}`, light: heavy > 1 ? 0 : clamp(0.1 + drift.ink(ink) * 0.16 + jit(0.05), 0, 0.3) });
      ink += length(pts);
    }
  }

  const room = paper.right - paper.left - 12;
  // take: 0 for the word itself, 1 for a try that gets crossed out. place: which letter of the full word this is.
  const letterAt = (c, take, place) => { rnd = luckOf(...word, take, place); return letter(c); };
  // Writes one word where the pen is, wrapping first if it will not fit. Returns where it landed.
  function put(text, { wrong = {}, take = 0, place = i => i } = {}) {
    const k = unit(), parts = letters(text).map((c, i) => ({ ...letterAt(c, take, place(i)), id: `${take ? 'x' : ''}${place(i)}`, under: wrong[i] && letter(wrong[i]) }));
    rnd = luckOf(...word, take, -1);
    const links = parts.map((p, i) => join && /[a-z]/.test(p.ch) && /[a-z]/.test(parts[i + 1]?.ch ?? ''));
    parts.forEach((p, i) => { // after a high exit (o, v, w) the next letter starts high too
      if (!links[i] || p.shape[0].at(-1)[1] < 25) return;
      const next = parts[i + 1].shape, from = next[0].findIndex(q => q[1] > (parts[i + 1].ch === 'e' ? 9 : 24)); // an e needs its loop
      if (from > 0 && from < 12) next[0] = next[0].slice(from);
    });
    const gaps = parts.map((p, i) => links[i] ? (p.shape[0].at(-1)[0] - p.w - parts[i + 1].shape[0][0][0] + 2) * k : (11 * gap + (link && LEAVE.some(([set]) => set.includes(p.ch)) ? 5 : 0) + drift.gap(ink) * 4 * loose() + jit(7) * loose() - (parts[i + 1] ? tuck(parts[i], parts[i + 1]) : 0)) * k);
    const width = parts.reduce((n, p, i) => n + p.w * k + gaps[i], 0);
    if (width > room && parts.length > 1) {
      const cs = letters(text), half = cs.length >> 1;
      put(cs.slice(0, half).join(''), { take, place });
      return put(cs.slice(half).join(''), { take, place: i => place(i + half) });
    }
    if (x + width > paper.right && x > line.from) newLine();
    const x0 = x, ends = [], dots = [];
    let thread = [], first; // joined letters become one long stroke
    let reach = 0; // a slanted d can lean out past the full stop after it
    parts.forEach((p, i) => {
      if (p.under) ink1(p.under.shape, p.under.ch, x, baseline(x), k, `u${p.id}`);
      if (links[i] || links[i - 1]) {
        if (!thread.length) first = p.id;
        thread.push(...p.shape[0].map(([a, b, q]) => [a + (x - x0) / k, b, q]));
        if (p.under) ink1(p.shape, p.ch, x, baseline(x0), k, `o${p.id}`, 1.35);
        if (!links[i]) { ink1([thread], 'joined', x0, baseline(x0), k, `j${first}`); thread = []; }
        dots.push([p.shape.slice(1), p.ch, x, `d${p.id}`]);
      } else ink1(p.shape, p.ch, x, baseline(x), k, p.id, p.under ? 1.35 : 1);
      const at = x;
      x += p.w * k;
      reach = Math.max(reach, x);
      ends.push(x + gaps[i] / 2);
      x += gaps[i];
      const next = link && parts[i + 1], from = next && touch(p.shape, p.ch, LEAVE, 1), to = from && touch(next.shape, next.ch, MEET, -1);
      if (to) {
        const end = [to[0] + (x - at) / k, to[1] + (baseline(at) - baseline(x)) / k];
        if (end[0] - from[0] > 2) ink1([bridge(from, end)], 'link', at, baseline(at), k, `l${p.id}`);
      }
    });
    for (const [shape, ch, at, id] of dots) ink1(shape, ch, at, baseline(x0), k, id); // dots and bars come last
    x = reach + gaps.at(-1);
    return { x0, x1: reach, ends, k };
  }
  const space = () => { x += Math.max(19, 29 + drift.gap(ink * 1.3) * 7 * loose() + jit(15) * loose()) * unit(); };

  function cut({ x0, x1, k }) {
    const w = x1 - x0, h = 62 * k;
    const own = hand.cuts.length ? prepare(pick(hand.cuts)) : null;
    let shape;
    if (own) {
      const all = own.flat(), xs = all.map(p => p[0]), left = Math.min(...xs), span = Math.max(...xs) - left || 1;
      const sy = 0.8 + rnd() * 0.45, dy = jit(8), lean = jit(0.12);
      shape = own.map(s => s.map(([a, b, p]) => { const t = (a - left) / span; return [(t * 1.06 - 0.03) * w / k, (b - 25) * sy + 25 + dy + (t - 0.5) * lean * 60, p]; }));
    } else {
      const kind = rnd(), n = w / (45 * k);
      shape = CUTS[kind < 0.35 ? 'line' : kind < 0.55 ? 'double' : kind < 0.78 ? 'zigzag' : 'scribble'](rnd, n)
        .map(s => { const l = smooth(s.map(([a, b]) => [a * w / k, (0.92 - b) * h / k, 0.55])); return resample(l, clamp(Math.round(length(l) / 5), 6, 900)); });
    }
    ink1(shape, 'cut', x0, baseline((x0 + x1) / 2), k, 'cut', 1.08);
  }

  function caret(at, k) {
    const dx = jit(3);
    ink1([resample([[-9 + dx, -22], [0, 2 + jit(5)], [9 + dx, -20 + jit(5)]], 9)], 'caret', at, baseline(at), k, 'caret');
  }
  function squeeze(text, at, k, place = i => i, tall = false) { // small, above the line; next to a tall letter, not on top of it
    const small = k * (0.68 + rnd() * 0.12), parts = letters(text).map((c, i) => ({ ...letterAt(c, 0, place(i)), id: `${place(i)}` }));
    const width = parts.reduce((n, p) => n + p.w * small + 7 * small, 0);
    let px = clamp(tall ? at + 5 * k : at - width / 2, 8, PAGE.w - width - 8);
    const py = baseline(at) - (58 + rnd() * 8) * k;
    for (const p of parts) { ink1(p.shape, p.ch, px, py, small, p.id); px += (p.w + 7) * small; }
  }

  // Mistakes come in bursts, when attention wanders.
  let foggy = false;
  function slipsUp(word, luck) {
    foggy = luck() < (foggy ? 0.85 : 0.05);
    return luck() < mistakes ** 1.4 * 0.3 * clamp(word.length / 5, 0.2, 1.8) * (foggy ? 2.6 : 0.5);
  }

  startLine();
  text.split('\n').forEach((para, n) => {
    word = [n, 0];
    if (n) newLine();
    const indent = para.match(/^ */)[0].length, words = para.split(/ +/).filter(Boolean);
    x += Math.min(indent, 20) * 22 * unit();
    for (let i = 0; i < words.length; i++) {
      const text = words[i], cs = letters(text), luck = luckOf(n, i, 2);
      word = [n, i];
      rnd = luckOf(n, i, 3);
      const say = (w, how, extra) => { log.push({ word: text, how }); return put(w, extra); };
      const slips = slipsUp(text, luck), kind = cs.length <= 16 && slips ? luck() : 1;
      const typo = kind < 1 && slip(text, luck), full = log.at(-1)?.how.startsWith('squeezed'); // no room for two corrections side by side

      if (typo && typos && kind < 0.35) {
        say(typo, 'typo');
      } else if (typo && kind < 0.3) { // whole word wrong, cut, again
        cut(say(typo, 'cut', { take: 1 })); space(); say(text, 'word');
      } else if (kind < 0.45 && i && words[i - 1].length < 9) { // wrote the last word twice
        log.push({ word: words[i - 1], how: 'cut' });
        cut(put(words[i - 1], { take: 1 })); space(); say(text, 'word');
      } else if (typo && cs.length > 3 && kind < 0.65) { // caught it halfway
        const part = letters(typo).slice(0, 2 + Math.floor(luck() * 2)).join('');
        cut(say(part, 'cut', { take: 1 })); space(); say(text, 'word');
      } else if (cs.length > 2 && kind < 0.82) { // wrote over the wrong letter
        const at = 1 + Math.floor(luck() * (cs.length - 1)), wrong = LOOKALIKE[cs[at]];
        say(text, wrong ? 'over' : 'word', { wrong: wrong ? { [at]: pick(wrong) } : {} });
      } else if (cs.length > 3 && kind < 0.92 && !full || forget?.[0] === i) { // forgot a letter
        const at = forget?.[1] ?? 1 + Math.floor(luck() * (cs.length - 2));
        const { ends, k } = say(cs.filter((_, j) => j !== at).join(''), 'squeezed letter', { place: j => j < at ? j : j + 1 });
        caret(ends[at - 1], k); squeeze(cs[at], ends[at - 1], k, () => at, /[\p{Lu}\dbdfhklt]/u.test(cs[at - 1]));
      } else if (kind < 1 && !full && i && i < words.length - 1 && cs.length < 9 && /\p{L}/u.test(text) && x > line.from + 60 && x < paper.right - 60) { // forgot the word
        const gap = x - 8 * unit(), k = unit();
        log.push({ word: text, how: 'squeezed word' });
        caret(gap, k); squeeze(text, gap, k);
        continue; // the space is already there
      } else {
        say(text, 'word');
      }
      space();
    }
  });
  return { pages, skipped, log };
}

// ---------- drawing ----------

const hex = c => [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16));

/** Turns and scales strokes to fit in a box of w x h, somewhere inside it. luck: three numbers from 0 to 1 for the tilt and the place. */
export function fitInto(strokes, w, h, most, [tilt, across, down]) {
  const a = (tilt - 0.5) * 0.16, turned = strokes.map(s => ({ ...s, pts: s.pts.map(([x, y, r]) => [x * Math.cos(a) - y * Math.sin(a), x * Math.sin(a) + y * Math.cos(a), r]) }));
  const edge = (i, f) => turned.reduce((n, s) => s.pts.reduce((m, p) => f(m, p[i]), n), f === Math.min ? Infinity : -Infinity);
  const x = edge(0, Math.min), y = edge(1, Math.min), wide = edge(0, Math.max) - x, high = edge(1, Math.max) - y, k = Math.min(w / wide, h / high, most);
  return turned.map(s => ({ ...s, pts: s.pts.map(p => [(p[0] - x) * k + (w - wide * k) * across, (p[1] - y) * k + (h - high * k) * down, p[2] * k]) }));
}

/** rough: how much the line may differ from its real width. More is faster, for things that move. */
export function drawStrokes(ctx, strokes, ink, paperColor, rough = 0) {
  const a = hex(ink), b = hex(paperColor);
  ctx.lineCap = ctx.lineJoin = 'round';
  for (const { pts, light } of strokes) {
    ctx.strokeStyle = `rgb(${a.map((v, i) => Math.round(v + (b[i] - v) * light))})`;
    for (let i = 1, width = -9; i < pts.length; i++) {
      const w = (pts[i][2] + pts[i - 1][2]) / 2;
      if (Math.abs(w - width) > rough) {
        if (i > 1) ctx.stroke();
        ctx.lineWidth = width = w;
        ctx.beginPath();
        ctx.moveTo(pts[i - 1][0], pts[i - 1][1]);
      }
      ctx.lineTo(pts[i][0], pts[i][1]);
    }
    if (pts.length > 1) ctx.stroke();
  }
}

export function drawPage(canvas, strokes, { paper: name, ink }, scale, rough) {
  const paper = PAPERS[name], ctx = canvas.getContext('2d');
  canvas.width = PAGE.w * scale;
  canvas.height = PAGE.h * scale;
  ctx.scale(scale, scale);
  ctx.fillStyle = paper.bg;
  ctx.fillRect(0, 0, PAGE.w, PAGE.h);
  const rule = (x0, y0, x1, y1, color, w = 1) => {
    ctx.strokeStyle = color; ctx.lineWidth = w;
    ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke();
  };
  if (name === 'homework') {
    for (let y = paper.top; y < PAGE.h - 20; y += paper.pitch) rule(0, y, PAGE.w, y, '#b9cfe6');
    rule(96, 0, 96, PAGE.h, '#e79a9a', 1.2);
  }
  if (name === 'legal') {
    for (let y = paper.top; y < PAGE.h - 20; y += paper.pitch) rule(0, y, PAGE.w, y, '#a9c3c9');
    rule(108, 0, 108, PAGE.h, '#dd8f86'); rule(112, 0, 112, PAGE.h, '#dd8f86');
  }
  if (name === 'french') { // Seyès, the ruling in every French school notebook
    for (let i = -12; paper.top + i * 7.56 < PAGE.h - 24; i++) rule(0, paper.top + i * 7.56, PAGE.w, paper.top + i * 7.56, i % 4 ? '#d5dcf2' : '#a294cf', i % 4 ? 0.6 : 1);
    for (let x = 144; x < PAGE.w; x += 30.24) rule(x, 0, x, PAGE.h, '#cdc5e6', 0.7);
    rule(144, 0, 144, PAGE.h, '#e2788f', 1.4);
  }
  if (name === 'notes') {
    for (let y = 0; y < PAGE.h; y += 19) rule(0, y, PAGE.w, y, '#d3e0e4', 0.7);
    for (let x = 0; x < PAGE.w; x += 19) rule(x, 0, x, PAGE.h, '#d3e0e4', 0.7);
  }
  drawStrokes(ctx, strokes, ink, paper.bg, rough);
  return ctx;
}

// ---------- handwriting files ----------

// Files come from strangers, so nothing is trusted: returns a clean hand or throws.
export function parseHand(json) {
  const bad = () => { throw new Error('This is not a handwriting file.'); };
  let data;
  try { data = JSON.parse(json); } catch { bad(); }
  if (!data?.glyphs || typeof data.glyphs !== 'object') bad();
  const sample = strokes => {
    if (!Array.isArray(strokes) || !strokes.length || strokes.length > 60) bad();
    return strokes.map(s => {
      if (!Array.isArray(s) || !s.length || s.length > 5000) bad();
      return s.map(p => {
        if (!Array.isArray(p) || p.length < 2 || !p.slice(0, 3).every(v => Number.isFinite(v) && Math.abs(v) < 2000)) bad();
        return [p[0], p[1], clamp(p[2] ?? 0.5, 0, 1)];
      });
    });
  };
  const list = v => Array.isArray(v) && v.length <= 20 ? v.map(sample) : bad();
  return {
    glyphs: Object.fromEntries(Object.entries(data.glyphs).filter(([ch]) => Object.hasOwn(SAMPLE.glyphs, ch)).map(([ch, v]) => [ch, list(v)])),
    cuts: list(data.cuts ?? []),
    ...(data.style?.link === true && { style: { link: true } }),
  };
}
