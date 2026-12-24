import assert from 'node:assert/strict';
import { write, clean, parseHand, fit, fitInto, PAGE, PAPERS } from './engine.js';
import { SAMPLE, HANDS } from './sample.js';
import { readSheet, ROWS } from './photo.js';
import { makePdf } from './pdf.js';

const text = 'The quick brown fox jumps over the lazy dog, and nobody really remembers why.\n\nPerhaps 123 people know; "maybe" more (or fewer)!\n'.repeat(12);
const opts = { paper: 'homework', mess: 0.6, mistakes: 0.6, size: 1, typos: false, seed: 1 };
const run = (o = {}, t = text, hand = SAMPLE) => write(t, hand, { ...opts, ...o });

// Same seed, same page. New seed, new page.
assert.deepEqual(run(), run());
assert.notDeepEqual(run().pages, run({ seed: 2 }).pages);

// No letter is ever drawn the same way twice, even at the neatest setting.
const shapes = run({ mess: 0, mistakes: 0 }).pages.flat().filter(s => s.ch === 'e')
  .map(({ pts }) => pts.map(p => [(p[0] - pts[0][0]).toFixed(2), (p[1] - pts[0][1]).toFixed(2)]).join());
assert.ok(shapes.length > 50);
assert.equal(new Set(shapes).size, shapes.length);

// Every stroke has its own name. More mistakes, bigger letters or more text leave the other words as they were.
const line = 'some words that stay just the way they are', named = (o, t = line) => { const all = run(o, t).pages.flat(); assert.equal(new Set(all.map(s => s.id)).size, all.length); return new Map(all.map(s => [s.id, s.pts.map(p => [p[0] - s.pts[0][0], p[1] - s.pts[0][1]])])); };
for (let seed = 0; seed < 40; seed++) {
  const calm = named({ seed, mistakes: 0, mess: 0 }), near = (map, k = 1) => [...calm].filter(([id, pts]) => map.get(id)?.length === pts.length && pts.every((p, i) => Math.hypot(map.get(id)[i][0] - p[0] * k, map.get(id)[i][1] - p[1] * k) < 1.5)).length / calm.size;
  assert.ok(near(named({ seed, mistakes: 0, mess: 0, size: 1.1 }), 1.1) > 0.95);
  assert.ok(near(named({ seed, mistakes: 0, mess: 0 }, line + ' and more')) > 0.95);
  assert.ok(near(named({ seed, mistakes: 0.6, mess: 0 })) > 0.6);
}
for (const hand of Object.values(HANDS)) { const all = run({ mistakes: 1 }, text, hand).pages.flat(); assert.equal(new Set(all.map(s => s.id)).size, all.length); }

// Whatever goes wrong, the page still reads as the text that was typed.
const words = clean(text).text.split(/\s+/).filter(Boolean), seen = new Set();
for (let seed = 0; seed < 60; seed++) {
  const { log } = run({ seed, mistakes: 1 });
  assert.deepEqual(log.filter(l => l.how !== 'cut').map(l => l.word), words);
  log.forEach(l => seen.add(l.how));
  assert.ok(!log.some((l, i) => i && l.how.startsWith('squeezed') && log[i - 1].how.startsWith('squeezed'))); // they would land on top of each other
}
assert.deepEqual([...seen].sort(), ['cut', 'over', 'squeezed letter', 'squeezed word', 'word']);
assert.ok(run({ mistakes: 0 }).log.every(l => l.how === 'word'));
assert.ok(run({ mistakes: 1, typos: true }).log.some(l => l.how === 'typo'));

// Ink stays on the paper, on every paper, at both ends of every slider.
for (const paper of Object.keys(PAPERS)) for (const mess of [0, 1]) for (const size of [0.6, 1.8]) for (let seed = 0; seed < 5; seed++) {
  for (const { pts } of run({ paper, mess, size, seed, mistakes: 1 }, text + 'x'.repeat(400)).pages.flat()) {
    for (const [x, y, w] of pts) assert.ok(x > 0 && x < PAGE.w && y > 0 && y < PAGE.h && w > 0, `${paper} ${x},${y},${w}`);
  }
}

// Every key on the keyboard, accents, and things we cannot write.
const ascii = Array.from({ length: 94 }, (_, i) => String.fromCharCode(33 + i)).join('');
assert.deepEqual(clean(ascii).skipped, []);
assert.deepEqual(clean('Ça été naïve, cœur… “oui” 5€').skipped, []);
assert.deepEqual(clean('hi 😀 漢').skipped, ['😀', '漢']);
assert.equal(run({}, '').pages.length, 1);
assert.equal(run({}, '   \n\n').log.length, 0);

// Drawn hands: several samples, taps, own cross-outs.
const own = { glyphs: { e: [SAMPLE.glyphs.e[0], SAMPLE.glyphs.e[0].map(s => s.map(([x, y]) => [x + 3, y * 1.1])), SAMPLE.glyphs.x[0]], '.': [[[[3, 1]]]] }, cuts: [[[[0, 20], [80, 30]]]] };
assert.ok(run({ mistakes: 1 }, text, own).pages.flat().every(s => s.pts.flat().every(Number.isFinite)));

// Joined up, if the person wants it: a light line to the next letter, but the pen is lifted after a g, and between words.
const joinedUp = { ...own, style: { link: true } }, linksIn = (t, hand = joinedUp) => run({ mistakes: 0 }, t, hand).pages.flat().filter(s => s.ch === 'link').length;
assert.deepEqual(['animal', 'no', 'gg', 'a b', 'AI', 'a.', 'to go'].map(t => linksIn(t)), [5, 1, 0, 0, 0, 0, 1]);
assert.equal(linksIn('animal', own), 0);
for (let seed = 0; seed < 6; seed++) for (const mess of [0, 1]) {
  const all = run({ seed, mess, mistakes: 1, size: 1.8 }, `${text} ça ${ascii} ${'w'.repeat(200)}`, joinedUp).pages.flat();
  assert.ok(all.every(s => s.pts.every(([x, y, w]) => x > 0 && x < PAGE.w && y > 0 && y < PAGE.h && w > 0)));
  assert.equal(new Set(all.map(s => s.id)).size, all.length);
}
assert.equal(parseHand(JSON.stringify(joinedUp)).style.link, true);
assert.equal(parseHand(JSON.stringify({ ...own, style: { link: 'yes', weight: 99 } })).style, undefined);

// Files from strangers.
assert.deepEqual(Object.keys(parseHand(JSON.stringify({ ...own, evil: 1 }))), ['glyphs', 'cuts']);
for (const f of ['', 'null', '[]', '{"glyphs":{"a":1}}', '{"glyphs":{"a":[[[[1,"x"]]]]}}', '{"glyphs":{"a":[[[[1,1e999]]]]}}', '{"glyphs":{"a":[[]]}}']) assert.throws(() => parseHand(f), /not a handwriting file/);

// Every built-in hand stays on the page and can write everything.
for (const [name, hand] of Object.entries(HANDS)) for (let seed = 0; seed < 4; seed++) {
  for (const { pts } of run({ seed, mistakes: 1, mess: 1, size: 1.8 }, `${text}${ascii} ovw ça ${'w'.repeat(200)}`, hand).pages.flat()) for (const [x, y, w] of pts) assert.ok(x > 0 && x < PAGE.w && y > 0 && y < PAGE.h && w > 0, `${name} ${x},${y},${w}`);
}

// Letters drawn too small or off the line are put right; several letters in one box are refused.
const a = SAMPLE.glyphs.a[0], height = s => Math.max(...s.flat().map(p => p[1])) - Math.min(...s.flat().map(p => p[1]));
assert.equal(fit('a', a).sample, a);
const tiny = fit('a', a.map(s => s.map(([x, y]) => [x * 0.3, y * 0.3 + 40])));
assert.ok(tiny.moved && Math.abs(height(tiny.sample) - height(a)) < 1 && Math.abs(Math.min(...tiny.sample.flat().map(p => p[1]))) < 1);
assert.equal(fit('s', [0, 60, 120].flatMap(d => SAMPLE.glyphs.s[0].map(s => s.map(([x, y]) => [x, y - d])))).bad, 'big');
assert.equal(fit('a', [[[1, 1], [2, 2]]]).bad, 'small');
assert.ok(fit('.', [[[3, 40]]]).moved);

// A photo of a sheet, painted here pixel by pixel.
function photo({ rows = ROWS.slice(0, 3), blur = 0, light = 1, ink = 35, turn = 0, lines = false, touch = false } = {}) {
  const w = 1200, h = Math.max(800, 260 + rows.length * 190), g = new Float32Array(w * h);
  for (let i = 0; i < g.length; i++) g[i] = 225 - 60 * (i % w) / w; // light falls off to the right
  const dab = (x, y) => { for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) if (dx * dx + dy * dy < 13) g[Math.round(y + dy) * w + Math.round(x + dx)] = ink; };
  const c = Math.cos(turn * Math.PI / 180), s = Math.sin(turn * Math.PI / 180);
  rows.forEach((row, r) => [...row].forEach((ch, i) => SAMPLE.glyphs[ch][0].forEach(st => st.forEach(([x, y], k) => {
    const [px, py] = st[k - 1] ?? [x, y];
    for (let t = 0; t <= 1; t += 0.02) {
      const X = 110 + i * (touch && r === 1 && i === 1 ? 20 : 108) + (px + (x - px) * t) * 0.95 - w / 2, Y = 230 + r * 190 - (py + (y - py) * t) * 0.95 - h / 2;
      dab(X * c - Y * s + w / 2, X * s + Y * c + h / 2);
    }
  }))));
  if (lines) for (let y = 60; y < h; y += 60) for (let x = 0; x < w; x++) g[y * w + x] = g[(y + 1) * w + x] = g[(y + 2) * w + x] = 110;
  let out = g;
  for (let n = 0; n < blur; n++) out = out.map((v, i) => { const x = i % w, y = (i - x) / w; return x > 1 && x < w - 2 && y > 1 && y < h - 2 ? (g[i], out[i - 2] + out[i - 1] + v + out[i + 1] + out[i + 2] + out[i - w] + out[i + w] + out[i - 2 * w] + out[i + 2 * w]) / 9 : v; });
  const data = new Uint8ClampedArray(w * h * 4);
  let z = 7;
  out.forEach((v, i) => { z = (z * 16807) % 2147483647; data.fill(v * light + (z % 9) - 4, i * 4, i * 4 + 3); data[i * 4 + 3] = 255; });
  return { data, width: w, height: h };
}
for (const [o, n] of [[{}, 26], [{ turn: 3 }, 26], [{ turn: -4, light: 0.75 }, 26], [{ rows: ROWS }, 62]]) {
  const { letters, problems } = readSheet(photo(o));
  assert.deepEqual(problems, []);
  assert.equal(letters.length, n);
  assert.equal(letters.map(l => l.ch).join(''), (o.rows ?? ROWS.slice(0, 3)).join(''));
  for (const l of letters) assert.ok(Math.abs(height(l.sample) - height(SAMPLE.glyphs[l.ch][0])) < 14, `${l.ch} came out ${height(l.sample)} tall`);
}
for (const [o, message] of [[{ blur: 10 }, /blurry/], [{ light: 0.3 }, /dark/], [{ ink: 150 }, /faint/], [{ turn: 12 }, /tilted/], [{ lines: true }, /lines/], [{ rows: [] }, /cannot find/], [{ rows: ROWS.slice(0, 2) }, /2 rows/]]) {
  assert.throws(() => readSheet(photo(o)), message, JSON.stringify(o));
}
const partly = readSheet(photo({ touch: true })); // one bad row does not waste the other two
assert.equal(partly.letters.length, 17);
assert.match(partly.problems[0], /Row 2 .*touching/);

// Writing on the desk stays inside its own bit of plank, however it is tilted, and is never blown up too far.
for (const luck of [[0, 0, 0], [1, 1, 1], [0.2, 0.9, 0.4]]) {
  const ink = run({ paper: 'notes', size: 0.8 }, 'somebody called').pages[0], pts = fitInto(ink, 400, 180, 3, luck).flatMap(s => s.pts);
  assert.ok(pts.every(([x, y]) => x > -0.01 && y > -0.01 && x < 400.01 && y < 180.01));
  assert.ok(Math.max(...pts.map(p => p[2])) <= Math.max(...ink.flatMap(s => s.pts).map(p => p[2])) * 3 + 0.01);
}

// The name at the top: the pen forgets the e of Pen and squeezes it in, small and next to the tall P, not on top of it.
for (const [name, hand] of Object.entries(HANDS)) for (let seed = 1; seed < 40; seed++) {
  const { pages: [ink], log } = write('Tired Pen', hand, { paper: 'notes', mess: 0.35, mistakes: 0, size: 0.8, typos: false, seed, forget: [1, 1] });
  assert.deepEqual(log.map(l => l.how), ['word', 'squeezed letter'], name);
  const at = ink.findIndex(s => s.ch === 'caret'), xs = q => q.flatMap(s => s.pts.map(p => p[0]));
  assert.ok(at > 0 && Math.max(...xs(ink.filter(s => s.ch === 'P'))) - Math.min(...xs(ink.slice(at + 1))) < 6, `${name} ${seed} writes over the P`);
}

// The PDF: every offset in its table points at the object it claims.
const pdf = Buffer.from(await makePdf([{ jpeg: new Uint8Array([255, 216, 200, 255, 217]), w: 1, h: 1 }, { jpeg: new Uint8Array(3000), w: 2, h: 2 }]).arrayBuffer()).toString('latin1');
const table = pdf.slice(+pdf.match(/startxref\n(\d+)/)[1]).match(/\d{10} 00000 n/g).map(l => parseInt(l, 10));
assert.equal(table.length, 8);
table.forEach((o, i) => assert.ok(pdf.startsWith(`${i + 1} 0 obj`, o)));

console.log('all good');
