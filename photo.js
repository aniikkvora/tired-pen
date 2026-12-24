// Reads a photo of hand-written letters: finds them, checks the photo is good enough, and turns
// each one into pen strokes. Works on plain pixel arrays, so it runs in Node for tests.
import { fit, zone } from './engine.js';

// One row per line on the sheet. 3 rows is a to z, 7 is everything, 9 is a to z three times.
export const ROWS = ['abcdefghi', 'jklmnopqr', 'stuvwxyz', 'ABCDEFGHI', 'JKLMNOPQR', 'STUVWXYZ', '0123456789'];
const PLANS = { 3: ROWS.slice(0, 3), 6: ROWS.slice(0, 6), 7: ROWS, 9: [0, 1, 2, 0, 1, 2, 0, 1, 2].map(i => ROWS[i]) };

const median = list => [...list].sort((a, b) => a - b)[list.length >> 1];
const no = message => { throw new Error(message); };

function boxMean(src, w, h, r, keep) { // mean of the kept pixels in a (2r+1) square, by integral image
  const sum = new Float64Array((w + 1) * (h + 1)), n = new Float64Array((w + 1) * (h + 1));
  for (let y = 0; y < h; y++) for (let x = 0, s = 0, c = 0; x < w; x++) {
    const i = y * w + x, on = !keep || keep[i];
    if (on) { s += src[i]; c++; }
    sum[(y + 1) * (w + 1) + x + 1] = sum[y * (w + 1) + x + 1] + s;
    n[(y + 1) * (w + 1) + x + 1] = n[y * (w + 1) + x + 1] + c;
  }
  const out = new Float32Array(w * h);
  for (let y = 0; y < h; y++) {
    const y0 = Math.max(0, y - r) * (w + 1), y1 = Math.min(h, y + r + 1) * (w + 1);
    for (let x = 0; x < w; x++) {
      const x0 = Math.max(0, x - r), x1 = Math.min(w, x + r + 1), c = n[y1 + x1] - n[y1 + x0] - n[y0 + x1] + n[y0 + x0];
      out[y * w + x] = c ? (sum[y1 + x1] - sum[y1 + x0] - sum[y0 + x1] + sum[y0 + x0]) / c : src[y * w + x];
    }
  }
  return out;
}

function blobsOf(ink, w, h) {
  const label = new Int32Array(w * h), blobs = [], stack = [];
  for (let start = 0; start < ink.length; start++) {
    if (!ink[start] || label[start]) continue;
    const b = { id: blobs.length + 1, x0: w, x1: 0, y0: h, y1: 0, area: 0 };
    label[start] = b.id;
    stack.push(start);
    while (stack.length) {
      const i = stack.pop(), x = i % w, y = (i - x) / w;
      b.area++;
      b.x0 = Math.min(b.x0, x); b.x1 = Math.max(b.x1, x); b.y0 = Math.min(b.y0, y); b.y1 = Math.max(b.y1, y);
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const X = x + dx, Y = y + dy, j = Y * w + X;
        if (X >= 0 && Y >= 0 && X < w && Y < h && ink[j] && !label[j]) { label[j] = b.id; stack.push(j); }
      }
    }
    b.w = b.x1 - b.x0 + 1; b.h = b.y1 - b.y0 + 1;
    blobs.push(b);
  }
  return { label, blobs };
}

function thin(m, w, h) { // Zhang-Suen: wears a shape down to a one-pixel line
  for (let changed = true; changed;) {
    changed = false;
    for (const pass of [0, 1]) {
      const off = [];
      for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
        const i = y * w + x;
        if (!m[i]) continue;
        const p = [m[i - w], m[i - w + 1], m[i + 1], m[i + w + 1], m[i + w], m[i + w - 1], m[i - 1], m[i - w - 1]];
        const n = p.reduce((a, b) => a + b, 0);
        if (n < 2 || n > 6 || p.reduce((a, v, k) => a + (!v && p[(k + 1) % 8] ? 1 : 0), 0) !== 1) continue;
        if (pass ? !(p[0] && p[2] && p[6]) && !(p[0] && p[4] && p[6]) : !(p[0] && p[2] && p[4]) && !(p[2] && p[4] && p[6])) off.push(i);
      }
      off.forEach(i => { m[i] = 0; });
      changed ||= off.length > 0;
    }
  }
}

// Follows the thinned line the way a pen would: straight on through crossings.
function trace(mask, w, h) {
  const depth = new Float32Array(w * h).fill(0), around = [[1, 0], [0, 1], [-1, 0], [0, -1], [1, 1], [-1, 1], [-1, -1], [1, -1]];
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) { const i = y * w + x; if (mask[i]) depth[i] = 1 + Math.min(depth[i - 1], depth[i - w], depth[i - w - 1] + 0.4, depth[i - w + 1] + 0.4); }
  for (let y = h - 2; y > 0; y--) for (let x = w - 2; x > 0; x--) { const i = y * w + x; if (mask[i]) depth[i] = Math.min(depth[i], 1 + Math.min(depth[i + 1], depth[i + w], depth[i + w + 1] + 0.4, depth[i + w - 1] + 0.4)); }
  const line = Uint8Array.from(mask);
  thin(line, w, h);
  const left = new Set(), used = [];
  line.forEach((v, i) => v && left.add(i));
  const near = i => around.map(([dx, dy]) => i + dy * w + dx).filter(j => left.has(j));
  const pen = median([...left].map(i => depth[i])) * 2, strokes = [];
  while (left.size) {
    const all = [...left], ends = all.filter(i => near(i).length === 1), score = i => (i % w) * 0.7 + Math.floor(i / w);
    let i = (ends.length ? ends : all).reduce((a, b) => score(b) < score(a) ? b : a);
    const path = [];
    for (;;) {
      left.delete(i);
      path.push([i % w, Math.floor(i / w), depth[i]]);
      const next = near(i);
      if (!next.length) break;
      const back = path[Math.max(0, path.length - 7)], dx = i % w - back[0], dy = Math.floor(i / w) - back[1];
      const turn = j => { const a = j % w - i % w, b = Math.floor(j / w) - Math.floor(i / w); return (a * dx + b * dy) / Math.hypot(a, b); };
      i = path.length < 3 ? next[0] : next.reduce((a, b) => turn(b) > turn(a) ? b : a);
    }
    if (strokes.length && path.length < pen * 1.2) continue; // whiskers
    for (const end of [0, -1]) { // reconnect to the stroke it branches from, and close loops
      const p = path.at(end), hit = [...used, ...(path.length > pen * 4 ? path.slice(...(end ? [0, 4] : [-4])) : [])].map(q => [Math.hypot(q[0] - p[0], q[1] - p[1]), q]).filter(([d]) => d < 3.2).sort((a, b) => a[0] - b[0])[0];
      if (hit) end ? path.push(hit[1]) : path.unshift(hit[1]);
    }
    used.push(...path);
    strokes.push(path);
  }
  return strokes.map(s => {
    if (s.length < 3) return [s[0], [s[0][0] + 0.5, s[0][1], s[0][2]]];
    const soft = s.map((p, i) => { const part = s.slice(Math.max(0, i - 2), i + 3); return i && i < s.length - 1 ? [0, 1, 2].map(d => part.reduce((a, q) => a + q[d], 0) / part.length) : p; });
    return soft.filter((_, i) => i % 3 === 0 || i === s.length - 1);
  });
}

/**
 * image: { data (RGBA), width, height }, ideally around 1600 px on the long side.
 * Returns { letters: [{ ch, sample, box }], problems: [text] }, or throws an Error that says how to retake it.
 */
export function readSheet({ data, width: w, height: h }) {
  if (Math.min(w, h) < 500) no('This picture is too small to read. Use the original photo, not a screenshot or thumbnail.');
  const raw = new Float32Array(w * h);
  for (let i = 0; i < raw.length; i++) raw[i] = data[i * 4] * 0.3 + data[i * 4 + 1] * 0.59 + data[i * 4 + 2] * 0.11;
  const bright = Float32Array.from(raw).sort()[Math.floor(raw.length * 0.8)];
  if (bright < 85) no('Too dark to read. Move near a window or turn a light on, then take it again.');

  // Ink is whatever is clearly darker than the paper around it, so soft shadows do not matter.
  const gray = boxMean(raw, w, h, 1), r = Math.round(Math.max(w, h) / 26);
  const rough = boxMean(gray, w, h, r), paperish = gray.map((v, i) => v > rough[i] * 0.93 ? 1 : 0), paper = boxMean(gray, w, h, r, paperish);
  const ink = Uint8Array.from(gray, (v, i) => v < paper[i] * 0.84 ? 1 : 0);
  let { label, blobs } = blobsOf(ink, w, h);
  const speck = w * h * 5e-6;
  blobs = blobs.filter(b => b.area > speck);
  if (blobs.filter(b => b.w > w * 0.45 && b.h < h * 0.2).length > 2) no('I can see lines on the paper. Use a blank sheet, with no lines or squares.');
  blobs = blobs.filter(b => b.x0 > 2 && b.y0 > 2 && b.x1 < w - 3 && b.y1 < h - 3 && b.w < w * 0.4 && b.h < h * 0.4);
  if (blobs.length < 12) no('I cannot find the letters. Use a dark pen on blank white paper, and fill the photo with the page.');

  // Blur and faint ink, measured on the letters themselves.
  const sharp = [], dark = [];
  for (const b of blobs) for (let y = b.y0; y <= b.y1; y += 2) for (let x = b.x0; x <= b.x1; x++) {
    const i = y * w + x;
    if (!ink[i] || ink[i - 1] === ink[i + 1]) continue;
    let low = 255;
    for (let d = -6; d <= 6; d++) low = Math.min(low, raw[i + d]);
    dark.push(1 - low / paper[i]);
    sharp.push(Math.abs(raw[i + 1] - raw[i - 1]) / Math.max(paper[i] - low, 1));
  }
  if (median(dark) < 0.3 && median(sharp) < 0.28) no('The writing is blurry or too faint. Hold the phone still, tap the page to focus, and use a dark pen.');
  if (median(dark) < 0.3) no('The writing is too faint. Use a darker pen, not a pencil.');
  if (median(sharp) < 0.28) no('This photo is blurry. Hold the phone still, tap the page to focus, and take it again.');

  const tall = blobs.map(b => b.h).sort((a, b) => a - b)[Math.floor(blobs.length * 0.85)];
  const typical = median(blobs.map(b => b.h).filter(v => v > tall * 0.3));
  if (typical < 22) no('The letters are too small in the photo. Move closer so the page fills the picture.');
  const big = blobs.filter(b => Math.max(b.w, b.h) > typical * 0.5), bits = blobs.filter(b => !big.includes(b));

  // Straighten: the angle at which the letters fall into the tidiest rows.
  let angle = 0, best = -1;
  for (let a = -15; a <= 15; a += 0.5) {
    const t = Math.tan(a * Math.PI / 180), rows = {};
    for (const b of big) { const k = Math.round(((b.y0 + b.y1) / 2 - (b.x0 + b.x1) / 2 * t) / (typical * 0.5)); for (const d of [-1, 0, 1]) rows[k + d] = (rows[k + d] ?? 0) + (d ? 0.5 : 1); }
    const tidy = Object.values(rows).reduce((s, v) => s + v * v, 0) - Math.abs(a) * 0.2;
    if (tidy > best) { best = tidy; angle = a; }
  }
  if (Math.abs(angle) > 9) no('The page is tilted. Hold the phone straight above it, lined up with the edges.');
  const cos = Math.cos(angle * Math.PI / 180), sin = Math.sin(angle * Math.PI / 180);
  const level = (x, y) => [x * cos + y * sin, y * cos - x * sin];

  big.forEach(b => { b.cy = level((b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2)[1]; });
  big.sort((a, b) => a.cy - b.cy);
  let rows = [];
  big.forEach((b, i) => { if (!i || b.cy - big[i - 1].cy > typical * 0.6) rows.push([]); rows.at(-1).push(b); });
  rows = rows.filter(row => row.length > 3);
  const plan = PLANS[rows.length] ?? no(`I found ${rows.length} ${rows.length === 1 ? 'row' : 'rows'} of letters. Write exactly 3 rows (a to i, j to r, s to z), with a big gap between rows.`);

  const join = (a, b) => ({ ids: [...a.ids, ...b.ids], x0: Math.min(a.x0, b.x0), x1: Math.max(a.x1, b.x1), y0: Math.min(a.y0, b.y0), y1: Math.max(a.y1, b.y1) });
  const problems = [], letters = [];
  rows = rows.map(row => {
    const out = [];
    for (const b of row.map(b => ({ ...b, ids: [b.id] })).sort((a, b) => a.x0 - b.x0)) {
      const last = out.at(-1);
      if (last && Math.min(last.x1, b.x1) - b.x0 > 0.5 * Math.min(last.x1 - last.x0, b.x1 - b.x0)) out[out.length - 1] = join(last, b);
      else out.push(b);
    }
    return out;
  });
  for (const bit of bits) { // dots and loose bars go to the nearest letter
    const cx = (bit.x0 + bit.x1) / 2, cy = (bit.y0 + bit.y1) / 2;
    let host = null, cost = typical * 0.9;
    rows.forEach((row, r) => row.forEach((b, i) => {
      const dx = Math.max(b.x0 - cx, cx - b.x1, 0), dy = Math.max(b.y0 - cy, cy - b.y1, 0), c = dx * 1.6 + dy;
      if (c < cost) { cost = c; host = [r, i]; }
    }));
    if (host) rows[host[0]][host[1]] = join(rows[host[0]][host[1]], { ...bit, ids: [bit.id] });
  }
  rows.forEach((row, r) => {
    const want = plan[r];
    while (row.length > want.length) { // a k written as two strokes that do not touch
      const gaps = row.slice(1).map((b, i) => b.x0 - row[i].x1), i = gaps.indexOf(Math.min(...gaps));
      if (gaps[i] > typical * 0.2) break;
      row.splice(i, 2, join(row[i], row[i + 1]));
    }
    if (row.length !== want.length) {
      problems.push(`Row ${r + 1} should have ${want.length} letters (${want[0]} to ${want.at(-1)}), but I found ${row.length}. ${row.length < want.length ? 'Two may be touching.' : 'One may be broken in two.'}`);
      return;
    }
    row.forEach((b, i) => letters.push({ ch: want[i], row: r, b }));
  });
  if (!letters.length) no(problems[0] + ' Leave a clear gap between letters and take it again.');

  for (const l of letters) {
    const { b } = l, W = b.x1 - b.x0 + 5, H = b.y1 - b.y0 + 5;
    l.px = b.ids.flatMap(id => { // one mark at a time, so dots survive
      const mask = new Uint8Array(W * H);
      for (let y = b.y0; y <= b.y1; y++) for (let x = b.x0; x <= b.x1; x++) if (label[y * w + x] === id) mask[(y - b.y0 + 2) * W + x - b.x0 + 2] = 1;
      return trace(mask, W, H).map(s => s.map(([x, y, d]) => [...level(x + b.x0 - 2, y + b.y0 - 2), d]));
    });
    const ys = l.px.flat().map(p => p[1]), z = zone(l.ch);
    l.bottom = Math.max(...ys); l.h = l.bottom - Math.min(...ys); l.z = z;
  }
  // One scale for the whole sheet keeps your own big and small letters as they are.
  const scale = median(letters.map(l => l.h / (l.z.y1 - l.z.y0))), pen = median(letters.flatMap(l => l.px.flat().map(p => p[2])));
  const lines = rows.map((_, r) => { const mine = letters.filter(l => l.row === r); return mine.length ? median(mine.map(l => l.bottom + l.z.y0 * scale)) : 0; });
  const good = [];
  for (const l of letters) {
    const left = Math.min(...l.px.flat().map(p => p[0]));
    const done = fit(l.ch, l.px.map(s => s.map(([x, y, d]) => [(x - left) / scale, (lines[l.row] - y) / scale, Math.min(1, Math.max(0.15, d / pen * 0.5))])));
    if (done.bad) problems.push(`The ${l.ch} in row ${l.row + 1} is not clear.`);
    else good.push({ ch: l.ch, sample: done.sample, box: { x: l.b.x0, y: l.b.y0, w: l.b.x1 - l.b.x0, h: l.b.y1 - l.b.y0 } });
  }
  return { letters: good, problems };
}
