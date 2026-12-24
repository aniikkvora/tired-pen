import { resample, write, drawPage, drawStrokes, parseHand, smooth, fit, fitInto, zone, PAGE, PAPERS } from './engine.js';
import { SAMPLE, HANDS } from './sample.js';
import { LIGHTS, CLEAN, CONDITIONS, CAPTURES, EDGE, upload, forget, shine, desk, carve, shadows, onRestore } from './light.js';
import { readSheet } from './photo.js';
import { makePdf } from './pdf.js';

const $ = id => document.getElementById(id);
const form = $('controls');
const newSeed = () => crypto.getRandomValues(new Uint32Array(1))[0];
const still = matchMedia('(prefers-reduced-motion: reduce)');
const css = name => getComputedStyle(document.documentElement).getPropertyValue(name).trim();
const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };

$('text').value = `Things I meant to do this week

I was going to start early, but then the weather was nice and somebody called, and now it is Sunday evening again.

Every letter on this page was typed on a keyboard. The pen gets tired, the lines drift, and sometimes the wrong word comes out and has to be crossed out.

Change this text to anything you like. Then crumple the paper, spill some coffee on it, let the cat walk over it and drag the light around.`;

const INKS = { Blue: '#1f3a93', Black: '#20222b', Red: '#b0252f', Green: '#1d6b4a', Violet: '#5b2d8e', Pencil: '#5d5f66' };
const PAPER_NAMES = { homework: 'Homework', notes: 'Grid', letter: 'Cream', french: 'French', legal: 'Legal pad', kraft: 'Brown' };

// ---------- my handwriting ----------

const LOWER = [...'abcdefghijklmnopqrstuvwxyz'], CUT = 'cut';
const CHARS = [...LOWER, ...LOWER.map(c => c.toUpperCase()), ...'0123456789', ...'.,!?\'"-:;()/&='];
const NAMES = { '.': 'full stop', ',': 'comma', '!': 'exclamation mark', '?': 'question mark', "'": 'apostrophe', '"': 'quote mark', '-': 'dash', ':': 'colon', ';': 'semicolon', '(': 'open bracket', ')': 'close bracket', '/': 'slash', '&': 'and sign', '=': 'equals sign' };

const empty = () => ({ glyphs: {}, cuts: [] });
// Puts every letter at a readable size. Ones that cannot be a single letter are left out and listed.
function tidy(hand) {
  const bad = [];
  for (const [c, list] of Object.entries(hand.glyphs)) {
    hand.glyphs[c] = list.map(s => fit(c, s).sample).filter(Boolean);
    if (list.length && !hand.glyphs[c].length) bad.push(c);
  }
  return bad;
}
let mine = empty(), lost = [];
try { mine = parseHand(localStorage.getItem('hand') ?? '{"glyphs":{}}'); lost = tidy(mine); } catch { /* unreadable copy: start fresh */ }

const drawn = () => CHARS.filter(c => mine.glyphs[c]?.length).length;
const any = () => drawn() || mine.cuts.length;
const handName = () => form.elements.hand.value;
const chosen = () => handName() === 'mine' ? (any() ? mine : SAMPLE) : HANDS[handName()];

function keep() {
  try { localStorage.setItem('hand', JSON.stringify(mine)); } catch { return 'This browser could not store your letters. Press Save so you do not lose them.'; }
  return '';
}
function showStatus(message) {
  const n = drawn();
  $('status').textContent = message || (lost.length ? `These were not clear enough to use, so write them again: ${lost.join(' ')}`
    : !any() ? 'Add your own: write each letter on screen, or take a photo of them on paper.'
    : n === CHARS.length ? 'All your letters are in.' : `Yours has ${n} of ${CHARS.length} characters. The rest are borrowed.`);
  $('save-hand').disabled = !any();
  $('join').checked = !!mine.style?.link;
  $('join-row').hidden = !any() || handName() !== 'mine';
}

// ---------- motion ----------

const out3 = t => 1 - (1 - t) ** 3, inOut = t => t < 0.5 ? 4 * t ** 3 : 1 - (2 - 2 * t) ** 3 / 2, mix = (a, b, t) => a + (b - a) * t;
const tween = (ms, step, ease = out3) => new Promise(done => {
  if (still.matches) { step(1); done(); return; }
  let began;
  const tick = now => { began ??= now; const t = Math.min(1, (now - began) / ms); step(ease(t)); if (t < 1) requestAnimationFrame(tick); else done(); };
  requestAnimationFrame(tick);
});
const wait = ms => new Promise(r => setTimeout(r, still.matches ? 0 : ms));

// ---------- the page ----------

let seed = newSeed(), written, sheets = [], timer, writing = 0;
let lamp = null; // where the light was dragged to, or null for its usual place
let room = LIGHTS.day; // the light right now, which may be halfway between two
let amounts = {}; // how far along each paper effect is, 0 to 1
let turnNo = 0; // goes up whenever the page is replaced, so older animations know to stop
let sun = 'day'; // the light that was picked last; Plain has none, but it comes back after
const light = () => form.elements.light.value || sun;
const isWriting = () => !!sheets[0]?.fig.classList.contains('writing');
const shot = () => isWriting() && form.elements.capture.value !== 'plain' ? 'none' : form.elements.capture.value;
const processed = () => ['plain', 'scan', 'copy'].includes(shot()); // a scan is a finished picture: nothing moves on it
const inShot = { leaves: 1, blinds: 1, flicker: 1, holder: 1, scribbles: 1 }; // how much you see of each, 0 to 1; holder is the phone's shadow, scribbles the writing in the wood
const lit = L => ({ ...L, leaves: (L.leaves ?? 0) * inShot.leaves, blinds: (L.blinds ?? 0) * inShot.blinds, flicker: (L.flicker ?? 0) * inShot.flicker, words: inShot.scribbles });
const scene = (i = 0) => ({ light: lit(room), holder: inShot.holder, lamp, conditions: amounts, wear: +$('wear').value, capture: shot(), seed: seed + i * 7919, bake: processed() ? 1 : 0, time: 4 });
const FULL = { x: -EDGE, y: -EDGE, w: PAGE.w + EDGE * 2, h: PAGE.h + EDGE * 2 };
const flat = el('canvas');

const look = () => ({ paper: form.elements.paper.value, ink: form.elements.ink.value, mess: +$('mess').value, mistakes: +$('mistakes').value, size: +$('size').value, typos: $('typos').checked, seed });
// shortcut: long texts are shown less sharp to save memory; draw only the visible pages if that ever matters
const scaleFor = n => n > 4 ? 1.25 : 2;

const asked = () => JSON.stringify([$('text').value, handName(), look()]);
function rewrite() { // writes the text again and gets the right number of sheets ready
  const opts = look(), began = performance.now();
  written = { ...write($('text').value, chosen(), opts), opts, asked: asked() };
  effort = performance.now() - began;
  const { pages, skipped } = written;
  sheets.splice(pages.length).forEach(s => { forget(s.texture); s.fig.remove(); });
  while (sheets.length < pages.length) {
    const i = sheets.length, canvas = el('canvas'), label = el('span');
    canvas.setAttribute('role', 'img');
    const fig = el('figure', {}, canvas, el('figcaption', {}, label, el('button', { type: 'button', textContent: 'Save as photo', onclick: () => save(i, true) }), el('button', { type: 'button', textContent: 'Save flat page', onclick: () => save(i, false) })));
    $('sheets').append(fig);
    sheets.push({ fig, canvas, label });
  }
  sheets.forEach((s, i) => {
    s.label.textContent = `Page ${i + 1} of ${pages.length}`;
    s.canvas.setAttribute('aria-label', `Handwritten page ${i + 1} of ${pages.length}`);
  });
  $('skipped').hidden = !skipped.length;
  $('skipped').textContent = `Left out, because there is no handwriting for them: ${skipped.join(' ')}`;
}
function putDown() { // the pen stops, wherever it was
  clearTimeout(timer);
  cancelAnimationFrame(writing);
  turnNo++;
  $('pen')?.remove();
  sheets.forEach(s => { s.fig.classList.remove('writing'); s.canvas.onclick = null; });
}
function ink(s, strokes, scale, rough) { // puts strokes on a sheet
  drawPage(flat, strokes, written.opts, scale, rough);
  s.texture = upload(flat, s.texture instanceof HTMLCanvasElement ? null : s.texture);
  if (s.texture === flat) { s.texture = el('canvas', { width: flat.width, height: flat.height }); s.texture.getContext('2d').drawImage(flat, 0, 0); }
}
function render(animate = false) {
  putDown();
  rewrite();
  const scale = scaleFor(sheets.length);
  sheets.forEach((s, i) => { ink(s, i || !animate ? written.pages[i] : [], scale); s.stale = true; });
  if (animate) sheets[0].fig.classList.add('writing');
  relight();
  layout();
  if (animate) penWrites(scale);
}

// Changing a setting does not swap the page. Every stroke glides to its new place, new ones get written and old ones unwritten.
let effort = 0, waiting = 0; // effort: how long writing the text takes, in ms
let glideNo = 0, glideAt = 0, gliding = false, detail = 1.5; // detail: how sharp it is on the way, less on a slow computer
const soon = () => {
  clearTimeout(timer);
  if (still.matches) timer = setTimeout(render, 120);
  else if (effort > 9 || busy) timer = setTimeout(busy ? soon : glide, 120); // a long text waits until you stop
  else waiting ||= requestAnimationFrame(() => { waiting = 0; glide(); });
};
function glide() {
  if (busy) return soon();
  if (asked() === written.asked) return;
  if (!gliding) sheets.forEach((s, i) => { // what is on the paper right now, which may be half a page
    const upTo = isWriting() && !i ? penAt : Infinity;
    s.now = onScreen(s) ? new Map(written.pages[i].filter((_, j) => j < upTo).map(q => [q.id, { ...q, pts: q.pts.map(p => [...p]), shown: 1 }])) : null;
  });
  putDown();
  glideNo = turnNo;
  const before = sheets.length;
  rewrite();
  sheets.slice(before).forEach(s => { s.now = onScreen(s) ? new Map() : null; });
  if (before !== sheets.length) layout();
  if (gliding) return;
  gliding = true;
  glideAt = performance.now();
  requestAnimationFrame(glideOn);
}
function glideOn(time) {
  if (glideNo !== turnNo) { gliding = false; return; } // the page was thrown away or replaced
  const ms = Math.max(0, time - glideAt), k = 1 - Math.exp(-Math.min(ms, 50) / 80), scale = Math.min(detail, scaleFor(sheets.length));
  if (ms > 24 && ms < 200) detail = Math.max(1.1, detail - 0.1);
  glideAt = Math.max(glideAt, time);
  let far = 0;
  sheets.forEach((s, i) => {
    if (!s.now) return;
    const old = new Set(s.now.keys()), seen = [];
    for (const q of written.pages[i]) {
      let c = s.now.get(q.id);
      if (!c) s.now.set(q.id, c = { ...q, pts: q.pts.map(p => [...p]), shown: 0 });
      old.delete(q.id);
      if (c.pts.length !== q.pts.length) c.pts = resample(c.pts, q.pts.length);
      c.pts.forEach((p, j) => { const to = q.pts[j]; far = Math.max(far, Math.abs(to[0] - p[0]), Math.abs(to[1] - p[1])); for (const d of [0, 1, 2]) p[d] += (to[d] - p[d]) * k; });
      c.light += (q.light - c.light) * k;
      c.shown = Math.min(1, c.shown + ms / 280);
    }
    for (const [id, c] of s.now) {
      if (old.has(id) && (c.shown -= ms / 200) <= 0) { s.now.delete(id); continue; }
      if (c.shown < 1) far = 9;
      seen.push(c.shown < 1 ? { ...c, pts: c.pts.slice(0, Math.ceil(c.pts.length * c.shown)) } : c);
    }
    ink(s, seen, scale, 0.15);
    shine(s.canvas, s.texture, scene(i), FULL, scale);
  });
  if (far > 0.3) { requestAnimationFrame(glideOn); return; }
  gliding = false;
  sheets.forEach((s, i) => { s.now = null; ink(s, written.pages[i], scaleFor(sheets.length)); s.stale = true; });
  relight();
}

const onScreen = s => { const b = s.fig.getBoundingClientRect(); return b.bottom > -200 && b.top < innerHeight + 200; };
let sharpen;
function relight(quick = false) { // quick: a little less sharp while something moves, then sharp again
  sheets.forEach((s, i) => {
    s.stale = !onScreen(s); // pages out of sight wait until they are scrolled to
    if (!s.stale) shine(s.canvas, s.texture, scene(i), FULL, quick ? 1.1 : scaleFor(sheets.length));
  });
  clearTimeout(sharpen);
  if (quick) sharpen = setTimeout(() => { if (!isWriting()) relight(); drawDesk(); }, 160);
}
addEventListener('scroll', () => { moving = true; if (!inReach()) drawDesk(); if (sheets.some(s => s.stale && onScreen(s))) relight(); }, { passive: true });

// ---------- the desk ----------

let spot = { u: 1, left: 0, top: 0, pitch: 0 }, moving; // where the first page lies and how far it is to the next, so desk and pages share one light
function layout() {
  const b = $('sheets').getBoundingClientRect();
  if (b.width) spot = { u: b.width / PAGE.w, left: b.left + scrollX, top: b.top + scrollY + (EDGE - 20) * b.width / PAGE.w, pitch: sheets[1] ? (sheets[1].fig.offsetTop - sheets[0].fig.offsetTop) * PAGE.w / b.width : 0 };
  placeLamp();
  drawDesk();
}
function boxFor(canvas) { // the part of the desk around what you can see: drawing all of it would take too much memory
  const w = document.documentElement.clientWidth, all = Math.max(document.body.offsetHeight, innerHeight), h = Math.min(all, Math.round(innerHeight * 2.4)), y = Math.round(Math.max(0, Math.min(scrollY - innerHeight * 0.7, all - h))), { u, left, top } = spot;
  canvas.style.height = `${h}px`;
  canvas.style.top = `${y}px`;
  return { x: -left / u, y: (y - top) / u, w: w / u, h: h / u };
}
let wood = null; // which part of the desk is drawn, and how sharp
function inReach() { // is there still wood drawn a little above and below the window?
  const c = $('desk'), y = c.offsetTop, all = Math.max(document.body.offsetHeight, innerHeight), spare = innerHeight * 0.25;
  return y <= Math.max(0, scrollY - spare) && y + c.offsetHeight >= Math.min(all, scrollY + innerHeight + spare);
}
const manyPages = () => ({ pitch: spot.pitch, last: sheets.length - 1 });
const bareDesk = () => ({ ...scene(), ...manyPages(), capture: 'none', bake: 0 });
function drawDesk(quick = false) {
  const c = $('desk'), view = boxFor(c), scale = spot.u * (quick ? 0.55 : Math.min(devicePixelRatio || 1, 1.5));
  wood = desk(c, bareDesk(), view, scale) ? { view, scale } : null;
}

// Your own words end up on the desk too, in pen or cut in with a knife, like on an old school desk.
// The wood repeats every four planks, and each plank has four cells.
const PLANK = { w: 472, h: 236, px: 1024 / 472 }, strip = el('canvas', { width: 1024, height: 512 }), onStrip = strip.getContext('2d', { willReadFrequently: true });
const any1 = list => list[Math.floor(Math.random() * list.length)];
const DOODLES = [ // a star, a heart, noughts and crosses, counting the days
  [[[5, 38], [95, 36], [22, 92], [49, 4], [80, 93], [4, 37]]],
  [smooth([[50, 32], [36, 10], [12, 14], [8, 40], [28, 66], [51, 92], [74, 64], [93, 38], [86, 13], [64, 11], [49, 34]])],
  [[[34, 4], [32, 96]], [[67, 2], [66, 97]], [[3, 34], [97, 31]], [[2, 66], [96, 67]], [[8, 8], [25, 26]], [[26, 7], [7, 27]], smooth([[50, 39], [40, 49], [49, 60], [60, 50], [51, 39]]), [[74, 74], [92, 92]], [[93, 73], [73, 93]]],
  [[[10, 10], [8, 88]], [[30, 8], [31, 90]], [[52, 11], [50, 87]], [[72, 9], [73, 89]], [[0, 74], [86, 22]], [[112, 10], [111, 90]], [[133, 9], [131, 88]]],
].map(d => d.map(pts => ({ pts: pts.map(([x, y]) => [x, y, 2.6]), light: 0 })));
function scrawl() {
  const unused = list => { const free = list.filter(x => !cells.some(c => c.from === x)); return any1(free.length ? free : list); }; // nothing is on the desk twice if it can be helped
  const phrase = unused($('text').value.split(/[.,;:!?\n]+/).map(c => c.trim().split(/\s+/).slice(0, 5).join(' ')).filter(Boolean)) ?? '', words = phrase.split(' ');
  const half = words.length > 2 ? Math.ceil(words.length / 2) : 9, text = `${words.slice(0, half).join(' ')}\n${words.slice(half).join(' ')}`.trim();
  const written_ = Math.random() < 0.2 ? [] : write(text, any1([chosen(), chosen(), ...Object.values(HANDS)]), { paper: 'notes', mess: 0.6, mistakes: 0.15, size: 0.8, typos: false, seed: newSeed() }).pages[0];
  const color = Math.random() < 0.55 ? '#000000' : '#ffffff', { w, h, px } = PLANK, m = 24, doodle = !written_.length, from = doodle ? unused(DOODLES) : phrase;
  const strokes = fitInto(doodle ? from : written_, (w - m * 2) * px, (h - m * 2) * px, (doodle ? 0.9 + Math.random() * 0.6 : 1.5 + Math.random()) * px, [Math.random(), Math.random(), Math.random()]);
  return { from, color, strokes: strokes.map(s => ({ light: 0, pts: s.pts.map(([x, y, r]) => [x + m * px, y + m * px, r]) })) };
}
const cells = [];
function etch(i, left = 1) { // left: how much of it is not rubbed away yet
  const { strokes, color } = cells[i];
  onStrip.clearRect(0, 0, 1024, 512);
  reveal(onStrip, strokes, color, color)();
  if (left < 1) { onStrip.save(); onStrip.globalCompositeOperation = 'destination-out'; onStrip.globalAlpha = 1 - left; onStrip.fillRect(0, 0, 1024, 512); onStrip.restore(); }
  carve(strip, i % 4, i >> 2);
}
function covers(i) { // everywhere this cell shows on the drawn part of the desk
  const { view } = wood, all = [], first = (at, step, from) => at + Math.ceil((from - at) / step) * step;
  for (let y = first(-270 + (i >> 2) * PLANK.h, PLANK.h * 4, view.y - PLANK.h); y < view.y + view.h; y += PLANK.h * 4) for (let x = first(-944 + (i % 4) * PLANK.w, PLANK.w * 4, view.x - PLANK.w); x < view.x + view.w; x += PLANK.w * 4) all.push({ x, y });
  return all;
}
const patch = el('canvas');
function touchUp(i) { // draws only that bit of the desk again
  if (!wood) return;
  const { view, scale } = wood, ctx = $('desk').getContext('2d');
  for (const { x, y } of covers(i)) {
    const px = Math.floor((x - view.x) * scale), py = Math.floor((y - view.y) * scale);
    desk(patch, bareDesk(), { x: view.x + px / scale, y: view.y + py / scale, w: Math.ceil(PLANK.w * scale) / scale, h: Math.ceil(PLANK.h * scale) / scale }, scale);
    ctx.drawImage(patch, px, py);
  }
}
let lastCell = -1;
function emptySpot() { // a cell where you can see the wood, or -1
  const { u, left, top } = spot, open = cells.map((_, i) => i).filter(i => covers(i).some(({ x, y }) => {
    let bare = 0;
    for (let a = 0; a < 12; a++) { const on = document.elementFromPoint(left + (x + PLANK.w * (0.125 + (a % 4) * 0.25)) * u - scrollX, top + (y + PLANK.h * (0.2 + (a >> 2) * 0.3)) * u - scrollY); if (on && !on.closest('#controls, header, figure, #pad-view, .ball')) bare++; }
    return bare > 4;
  }));
  return any1(open.length > 1 ? open.filter(i => i !== lastCell) : open) ?? -1;
}
async function keepWriting() { // now and then somebody rubs something out and writes something new
  for (;;) {
    await wait(1800 + Math.random() * 2600);
    const i = !wood || isWriting() || busy || document.hidden ? -1 : emptySpot();
    if (i < 0) continue;
    lastCell = i;
    await tween(900, t => { etch(i, 1 - t); touchUp(i); }, t => t);
    const { strokes, color } = cells[i] = scrawl(), draw = reveal(onStrip, strokes, color, color);
    onStrip.clearRect(0, 0, 1024, 512);
    await tween(700 + strokes.length * 95, t => { draw(t); carve(strip, i % 4, i >> 2); touchUp(i); }, t => t);
  }
}
const castShadows = shadows($('shadows'));
let lastCast = 0;
function sway(now) { // leaves, blinds, the candle and the phone's shadow
  requestAnimationFrame(sway);
  if (now - lastCast < 33) return;
  const s = scene(), busy = s.light.leaves > 0.01 || s.light.blinds > 0.01 || s.light.flicker > 0.01 || CAPTURES[s.capture].shadow * s.holder > 0.01;
  const under = processed() || !$('pages').offsetParent;
  $('shadows').classList.toggle('under', under);
  if (!busy) { if (lastCast >= 0) { $('shadows').hidden = true; lastCast = -1; } return; }
  if (still.matches && lastCast > 0 && !moving) return;
  $('shadows').hidden = false;
  lastCast = now;
  moving = false;
  castShadows({ ...s, ...manyPages(), bake: 0, capture: under ? 'none' : s.capture, time: still.matches ? 4 : now / 1000 }, boxFor($('shadows')), Math.min(420, Math.round(document.documentElement.clientWidth / 4)));
}
new ResizeObserver(() => layout()).observe(document.body);

// ---------- the pen ----------

function penFor(ink) {
  const pencil = ink === INKS.Pencil, body = pencil ? '#e9b233' : ink;
  return `<svg viewBox="0 0 330 40" aria-hidden="true"><defs>
    <linearGradient id="barrel" x2="0" y2="1"><stop stop-color="#fff" stop-opacity=".1"/><stop offset=".2" stop-color="#fff" stop-opacity=".62"/><stop offset=".34" stop-color="#fff" stop-opacity=".08"/><stop offset=".62" stop-opacity=".12"/><stop offset="1" stop-opacity=".62"/></linearGradient>
    <linearGradient id="gold" x2="0" y2="1"><stop stop-color="#a87a2c"/><stop offset=".24" stop-color="#fff0b8"/><stop offset=".5" stop-color="#d3a548"/><stop offset="1" stop-color="#6d4712"/></linearGradient></defs>${pencil
    ? `<path d="M0 20 46 7v26z" fill="#e8c79a"/><path d="M0 20 15 15.8v8.4z" fill="#3a3b40"/><path d="M46 7h226v26H46q6-4 0-8.600 6-4.400 0-8.800 6-4.400 0-8.600z" fill="${body}"/><path d="M46 15.600h226M46 24.400h226" stroke="#a3741a" stroke-opacity=".5"/><path d="M272 6h22v28h-22z" fill="url(#gold)"/><path d="M294 7h20q9 13 0 26h-20z" fill="#e58d8d"/><path d="M0 20 46 7h268q9 13 0 26H46z" fill="url(#barrel)"/>`
    : `<path d="M0 20Q22 9 46 9v22Q22 31 0 20z" fill="url(#gold)"/><path d="M2 20h29" stroke="#4a300c" stroke-width="1.200"/><circle cx="32" cy="20" r="2.300" fill="#4a300c"/><path d="M44 10q22-3 34-4v28q-12-1-34-4z" fill="#1c1d26"/><path d="M78 5h6v30h-6z" fill="url(#gold)"/><path d="M84 4h196q34 3 44 16-10 13-44 16H84z" fill="${body}"/><path d="M176 3h9v34h-9z" fill="url(#gold)"/><path d="M190 1.500h92q5 2 0 5h-92z" fill="url(#gold)"/><path d="M44 10q22-3 40-6h196q34 3 44 16-10 13-44 16H84q-18-3-40-6z" fill="url(#barrel)"/>`}</svg>`;
}

// When each stroke happens if a real hand writes it: travel, hesitation before a cross-out, slower on long strokes.
function timing(strokes) {
  let t = 0.1;
  return strokes.map((s, i) => {
    const from = strokes[i - 1]?.pts.at(-1), jump = from ? Math.hypot(s.pts[0][0] - from[0], s.pts[0][1] - from[1]) : 0;
    const long = s.pts.reduce((n, p, k) => k ? n + Math.hypot(p[0] - s.pts[k - 1][0], p[1] - s.pts[k - 1][1]) : 0, 0);
    t += jump * 0.0009 + (jump > 9 ? 0.03 : 0.008) + (jump > 260 ? 0.12 : 0) + (s.ch === 'cut' ? 0.34 : 0) + (strokes[i - 1]?.ch === 'cut' ? 0.2 : 0);
    const start = t;
    t += 0.018 + long * (s.ch === 'cut' ? 0.0008 : 0.0019);
    return [start, t];
  });
}

let penAt = 0; // how many strokes it has written
// The pen writes the first page while you watch. Clicking the page finishes it.
function penWrites(scale) {
  const page = sheets[0], strokes = written.pages[0], opts = written.opts, mine_ = turnNo;
  if (!strokes.length) { page.fig.classList.remove('writing'); relight(); return; }
  const when = timing(strokes), total = when.at(-1)[1] + 0.05, length = Math.min(9500, 1400 + total * 420), ctx = drawPage(flat, [], opts, scale);
  const pen = el('div', { id: 'pen', innerHTML: `<i>${penFor(opts.ink)}</i>${penFor(opts.ink)}` }), [shade, body] = pen.children;
  page.fig.append(pen);
  let j = 0, k = 0, began, lean = 0, last = null;
  const at = [PAGE.w + 260, 40, 1]; // x, y and height above the paper; it comes in from the side
  penAt = 0;
  const step = now => {
    began ??= now;
    const t = Math.min(1, (now - began) / length), hand = total * (0.42 * t + 0.58 * t ** 2.1); // it warms up and gets faster
    let aim = null, fresh = false;
    while (j < strokes.length && when[j][0] <= hand) {
      const { pts, light } = strokes[j], [a, b] = when[j], to = Math.min(pts.length, Math.max(k + 1, Math.ceil(pts.length * (hand - a) / (b - a))));
      if (to > k) drawStrokes(ctx, [{ pts: pts.slice(Math.max(0, k - 1), to), light }], opts.ink, PAPERS[opts.paper].bg);
      k = to; fresh = true;
      aim = [pts[to - 1][0], pts[to - 1][1], 0];
      if (k < pts.length) break;
      last = pts.at(-1); penAt = ++j; k = 0;
    }
    if (!k && j < strokes.length) { // in the air, on the way to the next stroke
      const from = last ?? [PAGE.w * 0.7, 60], next = strokes[j].pts[0], a = j ? when[j - 1][1] : 0, f = Math.min(1, Math.max(0, (hand - a) / (when[j][0] - a || 1)));
      const far = Math.hypot(next[0] - from[0], next[1] - from[1]);
      aim = [mix(from[0], next[0], inOut(f)), mix(from[1], next[1], inOut(f)), Math.sin(Math.PI * f) * Math.min(1, 0.12 + far / 260)];
    }
    if (aim) {
      const slow = aim[2] ? 0.45 : 0.8, before = at[0];
      for (const d of [0, 1, 2]) at[d] = mix(at[d], aim[d], slow);
      lean = mix(lean, Math.max(-9, Math.min(9, (at[0] - before) * 0.5)), 0.18);
    }
    const u = page.fig.clientWidth / PAGE.w, up = at[2], x = at[0] * u, y = (at[1] + EDGE - 20) * u, l = lampAt(), angle = 43 + lean + Math.sin(now / 170) * 0.8 + (at[0] / PAGE.w - 0.5) * -12;
    const away = Math.atan2(at[1] - l.y, at[0] - l.x), rad = angle * Math.PI / 180, dark = Math.atan2(Math.sin(rad) + Math.sin(away) * 0.55, Math.cos(rad) + Math.cos(away) * 0.55) * 180 / Math.PI;
    body.style.transform = `translate(${x}px, ${y - up * 34 * u}px) rotate(${angle}deg) translateY(-50%) scale(${1 + up * 0.05})`;
    shade.style.transform = `translate(${x + Math.cos(away) * up * 40 * u}px, ${y + Math.sin(away) * up * 40 * u + up * 12 * u}px) rotate(${dark}deg) translateY(-50%) scaleX(.93)`;
    shade.style.opacity = 0.5 - up * 0.2;
    if (fresh) page.texture = upload(flat, page.texture instanceof HTMLCanvasElement ? null : page.texture);
    shine(page.canvas, page.texture, { ...scene(), nib: [at[0], at[1], 1 - up] }, FULL, Math.min(scale, 1.5));
    if (t < 1 && mine_ === turnNo) writing = requestAnimationFrame(step);
    else if (mine_ === turnNo) finish();
  };
  const finish = () => {
    page.canvas.onclick = null;
    if (!isWriting()) return;
    const stays = body.style.transform;
    render();
    page.fig.append(pen); // it flicks away while the picture is taken
    shade.remove();
    body.animate([{ transform: stays }, { transform: `translate(${PAGE.w * spot.u + 500}px, -260px) rotate(190deg)` }], { duration: 520, easing: 'cubic-bezier(.5, 0, .9, .5)' }).onfinish = () => pen.remove();
    if (['none', 'plain'].includes(form.elements.capture.value)) return;
    page.fig.classList.add('snap');
    setTimeout(() => page.fig.classList.remove('snap'), 600);
  };
  page.canvas.onclick = finish;
  writing = requestAnimationFrame(step);
}

function scribe(canvas, text, hand, { color, back, width = 700, mess = 0.35, seed: s = seed, fill = false, forget }) { // one line of writing, cropped to its ink; returns draw(how much of it)
  const [strokes] = write(text, hand, { paper: 'notes', mess, mistakes: 0, size: 0.8, typos: false, seed: s, forget }).pages;
  const pts = strokes.flatMap(q => q.pts), xs = pts.map(p => p[0]), ys = pts.map(p => p[1]);
  const x = Math.min(...xs) - 3, y = Math.min(...ys) - 3, w = Math.max(...xs) + 3 - x, h = Math.max(...ys) + 3 - y;
  canvas.width = width * 2;
  canvas.height = fill ? canvas.clientHeight / canvas.clientWidth * canvas.width || width * 0.4 : h * canvas.width / w;
  const k = Math.min(canvas.width / w, canvas.height / h), ctx = canvas.getContext('2d');
  ctx.setTransform(k, 0, 0, k, -x * k, fill ? (canvas.height - h * k) / 2 - y * k : -y * k);
  return reveal(ctx, strokes, color, back);
}
function reveal(ctx, strokes, color, back) { // returns draw(how much of it), which only adds what is new
  const all = strokes.reduce((n, q) => n + q.pts.length, 0);
  let n = 0;
  return (t = 1) => {
    const goal = Math.round(all * t);
    let seen = 0;
    for (const q of strokes) {
      const a = Math.max(0, n - seen - 1), b = Math.min(q.pts.length, goal - seen);
      if (b > a && seen + q.pts.length > n) drawStrokes(ctx, [{ pts: q.pts.slice(a, b), light: q.light }], color, back);
      seen += q.pts.length;
    }
    n = Math.max(n, goal);
  };
}
let titleNo = 0;
function drawTitle(ms = 0) {
  const draw = scribe($('title'), 'Tired Pen', chosen(), { forget: [1, 1], color: css('--text'), back: css('--panel') }), no = ++titleNo;
  return ms ? tween(ms, t => { if (no === titleNo) draw(t); }, inOut) : draw();
}

// Who made this, at the bottom of the desk. The pen writes the name the first time you get there.
let metMe = still.matches, meNo = 0;
function drawMe(ms = 0) {
  const name = scribe($('me-title'), "Hi, I'm Anik", HANDS.everyday, { color: css('--text'), back: css('--panel') }), sign = scribe($('me-sign'), "that's me", HANDS.everyday, { color: '#2c2f3a', back: '#fdfcf8', width: 300 }), no = ++meNo;
  const draw = t => { name(Math.min(1, t * 1.6)); sign(Math.max(0, t * 1.6 - 0.6)); };
  if (!metMe) return;
  if (ms) tween(ms, t => { if (no === meNo) draw(t); }, inOut); else draw(1);
}
new IntersectionObserver(([e], watch) => { if (!e.isIntersecting) return; watch.disconnect(); if (!metMe) { metMe = true; drawMe(1700); } }, { threshold: 0.4 }).observe($('me'));
$('to-me').onclick = e => { e.preventDefault(); $('me').scrollIntoView({ behavior: still.matches ? 'auto' : 'smooth', block: 'center' }); };

// ---------- throwing pages away ----------

// How far to move the page so that its middle is in the middle of what you can see.
const toSight = () => { const b = sheets[0].canvas.getBoundingClientRect(); return Math.round(innerHeight * 0.52 - b.top - b.height / 2); };
const asBall = (canvas, ball, view = FULL, scale = 1) => shine(canvas, sheets[0].texture, { ...scene(), capture: 'none', bake: 0, ball }, view, scale);
const HALF = 235, BALL = { x: PAGE.w / 2 - HALF, y: PAGE.h / 2 - HALF, w: HALF * 2, h: HALF * 2 };

const SMALL = 96;
function landing() { // a pile of four next to the title, where there is room for one
  const h = $('header'), left = h.offsetLeft + h.offsetWidth + 14, space = $('pages').offsetLeft + $('pages').offsetWidth - left - SMALL;
  const taken = [...$('balls').children].map(b => +b.dataset.slot), slot = [0, 1, 2, 3].find(n => !taken.includes(n)) ?? taken[0]; // the oldest ball makes way
  if (space < 0) return null;
  return { slot, x: left + (slot % 2) * Math.min(space, 130) + Math.random() * 6, y: h.offsetTop + h.offsetHeight - SMALL + 10 - (slot > 1 ? SMALL * 0.62 : 0) - Math.random() * 6 };
}

// Crumples the page and throws it on the desk. Click the ball to get that page back.
async function toss() {
  const page = sheets[0], memory = { ...settings(), light: light(), seed }, shift = toSight();
  cancelAnimationFrame(writing);
  turnNo++;
  page.canvas.onclick = null;
  $('pen')?.remove();
  page.fig.classList.remove('writing', 'snap');
  await tween(460, t => { asBall(page.canvas, t); page.canvas.style.transform = `translateY(${shift * t}px) rotate(${-14 * t}deg)`; }, t => t ** 1.4);
  const size = SMALL, b = page.canvas.getBoundingClientRect(), full = HALF * 2 * spot.u, face = el('canvas');
  asBall(face, 1, BALL, 1);
  page.canvas.style.transform = '';
  shine(page.canvas, page.texture, { ...scene(), ball: 1 }, { ...FULL, x: 9999 }, 0.2); // gone from the page
  const start = { x: b.left + scrollX + b.width / 2 - size / 2, y: b.top + scrollY + b.height / 2 - size / 2 }, land = landing(), end = land ?? { x: -400, y: start.y + 300 };
  const ball = el('button', { type: 'button', className: 'ball', title: 'Bring this page back' }, face);
  ball.setAttribute('aria-label', 'Bring back a page you threw away');
  ball.dataset.slot = land?.slot;
  Object.assign(ball.style, { left: `${end.x}px`, top: `${end.y}px` });
  ball.onclick = () => bringBack(ball, memory);
  const dx = start.x - end.x, dy = start.y - end.y;
  ball.animate([ // it lands the way it left, so its shadow still falls away from the light
    { transform: `translate(${dx}px, ${dy}px) rotate(-14deg) scale(${full / size})`, easing: 'cubic-bezier(.3, .1, .6, .9)' },
    { transform: 'rotate(-360deg)', offset: 0.7, easing: 'ease-out' }, { transform: `translate(${-dx * 0.03}px, -20px) rotate(-372deg)`, offset: 0.84, easing: 'ease-in' }, { transform: 'rotate(-360deg)' },
  ], { duration: 820 }).onfinish = () => { if (!land) ball.remove(); };
  $('balls').append(ball);
  if ($('balls').childElementCount > 4) $('balls').firstChild.remove();
}
async function unfold(ms = 720) { // the ball opens up into the page
  const { canvas } = sheets[0], no = turnNo;
  canvas.style.transform = ''; // measure where the page really lies
  const shift = toSight(), step = t => { if (no !== turnNo) return; asBall(canvas, 1 - t, FULL, 1.1); canvas.style.transform = `translateY(${shift * (1 - t)}px) rotate(${-14 * (1 - t)}deg)`; };
  step(0);
  await tween(ms, step, inOut);
  canvas.style.transform = '';
  if (no === turnNo) relight();
}
let busy = false;
async function bringBack(ball, memory) {
  if (busy) return;
  busy = true;
  try {
    if (!still.matches) await toss();
    const b = ball.getBoundingClientRect();
    await ball.animate([{}, { transform: `translate(${sheets[0].canvas.getBoundingClientRect().left + sheets[0].canvas.clientWidth / 2 - b.left - b.width / 2}px, ${innerHeight * 0.52 - b.top - b.height / 2}px) scale(${HALF * 2 * spot.u / SMALL})` }], { duration: still.matches ? 0 : 420, easing: 'cubic-bezier(.4, 0, .3, 1)' }).finished;
    ball.remove();
    apply(memory);
    seed = memory.seed;
    remember();
    setRoom();
    render();
    drawTitle(500);
    if (!still.matches) await unfold();
  } finally { busy = false; }
}
async function again(change) {
  if (busy) return;
  busy = true;
  try {
    const top = $('pages').getBoundingClientRect().top, narrow = innerWidth <= 1000;
    if (top < 0 || narrow) { scrollTo({ top: narrow ? scrollY + top - 8 : 0, behavior: still.matches ? 'auto' : 'smooth' }); await wait(450); } // so you see it happen
    if (!still.matches) await toss();
    change?.();
    seed = newSeed();
    remember();
    render(!still.matches);
    drawTitle(700);
    if (!still.matches) sheets[0].canvas.animate([{ transform: 'translate(60px, -90px) rotate(5deg)', opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 380, easing: 'cubic-bezier(.2, .9, .3, 1)' }); // a clean sheet
  } finally { busy = false; }
}

// ---------- the light ----------

const lampAt = () => lamp ?? room;
const nearPage = ({ x, y }) => ({ x: Math.min(PAGE.w - 20, Math.max(20, x)), y: Math.min(PAGE.h - 20, Math.max(30, y)) });
const glow = (id, ...stops) => `<radialGradient id="${id}"${id === 'orb' ? ' cx=".4" cy=".36"' : ''}>${stops.map(([at, color, o = 1]) => `<stop offset="${at}" stop-color="${color}" stop-opacity="${o}"/>`).join('')}</radialGradient>`;
const LAMPS = {
  day: `${glow('halo', [0, '#fff0a8', 0.95], [0.5, '#ffd152', 0.38], [1, '#ffd152', 0])}${glow('orb', [0, '#fffce6'], [0.5, '#ffdc6b'], [1, '#f0a024'])}<circle cx="40" cy="40" r="50" fill="url(#halo)"/><g class="rays" fill="#f2ac33">${Array.from({ length: 12 }, (_, i) => `<path d="M37.400 17 40 ${i % 2 ? 9 : 3} 42.600 17z" transform="rotate(${i * 30} 40 40)"/>`).join('')}</g><circle cx="40" cy="40" r="18" fill="url(#orb)" stroke="#d58a1a"/>`,
  blinds: `${glow('halo', [0, '#ffc27a', 0.95], [0.5, '#ff8a3c', 0.42], [1, '#ff8a3c', 0])}${glow('orb', [0, '#fff0c9'], [0.45, '#ffb04f'], [1, '#e8621f'])}<circle cx="40" cy="40" r="54" fill="url(#halo)"/><circle cx="40" cy="40" r="24" fill="url(#orb)"/><g stroke="#6b2a14" stroke-width="3.500" stroke-linecap="round" opacity=".72"><path d="M10 34h60M8 44h64M12 54h56"/></g>`,
  lamp: `${glow('halo', [0.5, '#ffd99a', 0.85], [1, '#ffd99a', 0])}${glow('orb', [0, '#7fd0b4'], [0.35, '#2c7a63'], [1, '#0c3329'])}${glow('brass', [0, '#fff0bd'], [0.5, '#d9a948'], [1, '#7a5516'])}<circle cx="40" cy="40" r="50" fill="url(#halo)"/><path d="M58 22 82-2" stroke="#7a5516" stroke-width="8" stroke-linecap="round"/><path d="M58 21 81-3" stroke="#e8c26a" stroke-width="3" stroke-linecap="round"/><circle cx="40" cy="40" r="31" fill="url(#orb)" stroke="#08241d"/><circle cx="40" cy="40" r="27" fill="none" stroke="#a8e6d2" stroke-opacity=".35"/><path d="M19 32a23 23 0 0 1 17-15" fill="none" stroke="#e3fff6" stroke-opacity=".8" stroke-width="4" stroke-linecap="round"/><circle cx="40" cy="40" r="8" fill="url(#brass)" stroke="#5c3f0f"/>`,
  candle: `${glow('halo', [0, '#ffcf7a', 0.9], [0.5, '#ff9a3c', 0.35], [1, '#ff9a3c', 0])}${glow('orb', [0, '#fff6d8'], [0.6, '#f6dfae'], [1, '#c79a5c'])}<linearGradient id="fire" x2="0" y2="1"><stop stop-color="#ff7a1c"/><stop offset=".5" stop-color="#ffb52e"/><stop offset=".85" stop-color="#fff1b0"/><stop offset="1" stop-color="#6fa0ff"/></linearGradient><circle class="flame" cx="40" cy="28" r="52" fill="url(#halo)"/><circle cx="40" cy="48" r="25" fill="url(#orb)" stroke="#9c7440"/><ellipse cx="40" cy="47" rx="16" ry="15" fill="#fff0c4" stroke="#e2c088"/><path d="M40 47v-9" stroke="#3b2a1c" stroke-width="2.500" stroke-linecap="round"/><g class="flame"><path d="M40 4c11 14 13 23 9 32a10 10 0 0 1-18 0c-4-9-2-18 9-32z" fill="url(#fire)"/><path d="M40 20c5 7 6 11 4 16a4.500 4.500 0 0 1-8 0c-2-5-1-9 4-16z" fill="#fffbe0"/></g>`,
  flash: `${glow('halo', [0, '#ffffff', 0.95], [0.16, '#f3f8ff', 0.6], [0.45, '#cfe3ff', 0.2], [1, '#cfe3ff', 0])}${glow('orb', [0, '#a58bea'], [0.3, '#4a63c4'], [0.7, '#17244f'], [1, '#060810'])}<linearGradient id="chrome" x2="0" y2="1"><stop offset="0" stop-color="#fbfcfe"/><stop offset="0.35" stop-color="#c3cbd6"/><stop offset="0.6" stop-color="#e9edf2"/><stop offset="1" stop-color="#8b95a4"/></linearGradient><linearGradient id="rim" x2="1" y2="1"><stop offset="0" stop-color="#fdfdff"/><stop offset="0.5" stop-color="#8c96a5"/><stop offset="1" stop-color="#d9dfe7"/></linearGradient><linearGradient id="hide" x2="0" y2="1"><stop offset="0" stop-color="#a8603a"/><stop offset="0.5" stop-color="#8a4a2b"/><stop offset="1" stop-color="#64321d"/></linearGradient><pattern id="grain" width="2.600" height="2.600" patternUnits="userSpaceOnUse"><circle cx=".7" cy=".7" r=".5" fill="#2b1108" opacity=".38"/><circle cx="2" cy="2" r=".5" fill="#ffd9b8" opacity=".16"/></pattern><g transform="rotate(-5 40 40)"><rect x="11" y="17" width="11" height="7" rx="2" fill="url(#chrome)" stroke="#69737f" stroke-width=".6"/><rect x="58" y="15.500" width="12" height="8" rx="1.800" fill="url(#chrome)" stroke="#69737f" stroke-width=".6"/><path d="M60.400 16.500v5M62.800 16.500v5M65.200 16.500v5M67.600 16.500v5" stroke="#69737f" stroke-width=".8"/><path d="M27 24l3-11.500a3 3 0 0 1 2.900-2.300h14.200a3 3 0 0 1 2.900 2.300l3 11.500z" fill="url(#chrome)" stroke="#69737f" stroke-width=".6"/><rect x="4" y="21" width="72" height="47" rx="7.500" fill="url(#chrome)" stroke="#69737f" stroke-width=".7"/><path d="M4.400 34h71.200v26.500H4.400z" fill="url(#hide)"/><path d="M4.400 34h71.200v26.500H4.400z" fill="url(#grain)"/><path d="M4.400 34.300h71.200" stroke="#3a1a0c" stroke-width=".9"/><path d="M4.400 60.300h71.200" stroke="#f3c39c" stroke-opacity=".35" stroke-width=".7"/><rect x="9.500" y="25" width="11" height="6" rx="1.600" fill="#141a26" stroke="#7a8492" stroke-width=".7"/><path d="M11 29.800l3-3.600h2.600l-3 3.600z" fill="#9fc0ff" opacity=".6"/><circle cx="66.500" cy="28" r="1.700" fill="#e0402f"/><circle cx="40.600" cy="49" r="17.600" fill="#000" opacity=".35"/><circle cx="40" cy="47.500" r="17" fill="url(#rim)"/><circle cx="40" cy="47.500" r="15.300" fill="#171a21"/><path d="M53.2 47.5L54.6 47.5M52.8 50.9L54.1 51.3M51.4 54.1L52.6 54.8M49.3 56.8L50.3 57.8M46.6 58.9L47.3 60.1M43.4 60.3L43.8 61.6M40.0 60.7L40.0 62.1M36.6 60.3L36.2 61.6M33.4 58.9L32.7 60.1M30.7 56.8L29.7 57.8M28.6 54.1L27.4 54.8M27.2 50.9L25.9 51.3M26.8 47.5L25.4 47.5M27.2 44.1L25.9 43.7M28.6 40.9L27.4 40.2M30.7 38.2L29.7 37.2M33.4 36.1L32.7 34.9M36.6 34.7L36.2 33.4M40.0 34.3L40.0 32.9M43.4 34.7L43.8 33.4M46.6 36.1L47.3 34.9M49.3 38.2L50.3 37.2M51.4 40.9L52.6 40.2M52.8 44.1L54.1 43.7" stroke="#cfd6e0" stroke-width=".6" opacity=".75"/><circle cx="40" cy="47.500" r="11.800" fill="url(#rim)"/><circle cx="40" cy="47.500" r="10.700" fill="#05070c"/><circle cx="40" cy="47.500" r="9.200" fill="url(#orb)"/><circle cx="40" cy="47.500" r="3.400" fill="#04060c" opacity=".85"/><path d="M33.300 46a7 7 0 0 1 5.600-5.400" fill="none" stroke="#fff" stroke-opacity=".9" stroke-width="1.700" stroke-linecap="round"/><ellipse cx="44" cy="51.600" rx="1.900" ry="1.200" fill="#bcd3ff" opacity=".65" transform="rotate(-40 44 51.600)"/><rect x="31" y="12.600" width="18" height="8.200" rx="1.800" fill="#fff" stroke="#8b95a4" stroke-width=".7"/><g class="burst"><circle cx="40" cy="16.500" r="36" fill="url(#halo)"/><g fill="#fff"><path d="M40-9L40.900 15.600 66 16.500 40.900 17.400 40 39 39.100 17.400 14 16.500 39.100 15.600z" opacity=".95"/><path d="M40 5.500L40.700 15.800 51 16.500 40.700 17.200 40 27.500 39.300 17.200 29 16.500 39.300 15.800z" opacity=".75" transform="rotate(45 40 16.500)"/></g></g></g>`,
};
function placeLamp() {
  const { x, y } = nearPage(lampAt());
  $('lamp').style.left = `${x * spot.u}px`;
  $('lamp').style.top = `${(y + EDGE - 20) * spot.u}px`;
}
let queued = false;
function shineAgain() {
  moving = true;
  if (queued) return;
  queued = true;
  requestAnimationFrame(() => { queued = false; placeLamp(); if (isWriting()) sheets.length > 1 && relight(true); else relight(true); drawDesk(true); });
}
function moveLamp(x, y) { lamp = nearPage({ x, y }); shineAgain(); }
$('lamp').addEventListener('pointerdown', e => { $('lamp').setPointerCapture(e.pointerId); e.preventDefault(); $('lamp').focus({ preventScroll: true }); });
$('lamp').addEventListener('pointermove', e => {
  if (!$('lamp').hasPointerCapture(e.pointerId)) return;
  const b = $('sheets').getBoundingClientRect();
  moveLamp((e.clientX - b.left) / spot.u, (e.clientY - b.top) / spot.u - EDGE + 20);
});
$('lamp').addEventListener('keydown', e => {
  const by = { ArrowLeft: [-25, 0], ArrowRight: [25, 0], ArrowUp: [0, -25], ArrowDown: [0, 25] }[e.key];
  if (!by) return;
  e.preventDefault();
  const { x, y } = nearPage(lampAt());
  moveLamp(x + by[0], y + by[1]);
});
let roomNo = 0;
function setRoom(ms = 0) { // the sun moves across the desk, or the lamp warms up
  const before = sun;
  sun = light();
  if (ms && sun === 'blinds' && before !== sun && !$('blinds').checked) { $('blinds').checked = true; setShown(ms); remember(); } // picking Blinds means you want to see them
  const plain = form.elements.capture.value === 'plain', to = plain ? CLEAN : LIGHTS[sun], from = { ...room, ...lampAt() }, no = ++roomNo;
  form.elements.light.forEach(i => { i.checked = !plain && i.value === sun; });
  $('light-note').textContent = plain ? 'Plain has no light. Pick one to light the page again.' : 'Drag the light on the page to move it.';
  const between = (a, b, t) => Array.isArray(b) ? b.map((v, i) => between(a[i], v, t)) : typeof b === 'number' ? mix(a ?? 0, b, t) : b;
  document.body.dataset.light = plain ? 'plain' : sun;
  document.querySelector('meta[name=theme-color]').content = css('--desk');
  $('lamp').innerHTML = `<svg viewBox="0 0 80 80" aria-hidden="true">${LAMPS[sun]}</svg>`;
  lamp = null;
  nameShown();
  drawTitle();
  drawMe();
  drawHands();
  if (!$('pad-view').hidden) drawPreview();
  if (!ms) { room = to; return; }
  tween(ms, t => {
    if (no !== roomNo) return;
    room = t === 1 ? to : { ...Object.fromEntries(['leaves', 'blinds', 'flicker', 'gloss'].map(k => [k, between(from[k] ?? 0, to[k] ?? 0, t)])), ...Object.fromEntries(['x', 'y', 'z', 'reach', 'color', 'fill', 'wood', 'tint'].map(k => [k, between(from[k], to[k], t)])) };
    shineAgain();
  }, inOut);
}

// The buttons that take things out of the photo. They only work when there is something to take out.
let shownNo = 0;
function setShown(ms = 0) {
  const from = { ...inShot }, no = ++shownNo, at = t => { for (const k in inShot) inShot[k] = mix(from[k], +$(k).checked, t); };
  if (!ms) { at(1); return; }
  tween(ms, t => { if (no !== shownNo) return; at(t); shineAgain(); }, inOut);
}
function nameShown() {
  const photo = form.elements.capture.value, name = photo === 'plain' ? '' : { day: 'leaves', blinds: 'blinds', candle: 'flicker' }[sun];
  for (const k of ['leaves', 'blinds', 'flicker']) { $(k).disabled = k !== name; $(k).parentElement.hidden = k !== (name || 'leaves'); }
  $('holder').disabled = !CAPTURES[photo].shadow;
}

// Effects happen while you watch: paper crumples, burns in from the edges, a cat walks past.
const picked = () => [...form.elements.condition].filter(i => i.checked && i.value !== 'fresh').map(i => i.value);
let wearNo = 0;
function setWear(ms = 0) {
  const want = picked(), from = { ...amounts }, no = ++wearNo, ids = new Set([...want, ...Object.keys(from)]);
  const at = t => { amounts = Object.fromEntries([...ids].map(id => [id, mix(from[id] ?? 0, want.includes(id) ? 1 : 0, t)]).filter(([, v]) => v > 0)); };
  if (!ms) { at(1); return; }
  tween(ms, t => { if (no !== wearNo) return; at(t); shineAgain(); }, inOut);
}

// ---------- settings ----------

const KEPT = ['leaves', 'blinds', 'flicker', 'holder', 'scribbles', 'text', 'mess', 'mistakes', 'size', 'wear', 'typos', 'hand', 'paper', 'condition', 'capture', 'ink'];
const isList = field => field instanceof RadioNodeList && field[0].type === 'checkbox';
const settings = () => Object.fromEntries(KEPT.map(k => { const f = form.elements[k]; return [k, isList(f) ? [...f].filter(i => i.checked).map(i => i.value) : f.type === 'checkbox' ? f.checked : f.value]; }));
function apply(saved) {
  for (const k of [...KEPT, 'light']) {
    const f = form.elements[k], v = saved[k];
    if (v === undefined) continue;
    if (isList(f)) { if (Array.isArray(v)) f.forEach(i => { i.checked = v.includes(i.value); }); }
    else if (f.type === 'checkbox') f.checked = v;
    else if (!(f instanceof RadioNodeList) || [...f].some(i => i.value === v)) f.value = v;
  }
  if (!picked().length) form.elements.condition[0].checked = true;
  if (handName() === 'mine' && !any()) form.elements.hand.value = 'everyday';
  setWear();
  setShown();
  fillSliders();
}
function remember() {
  try { localStorage.setItem('desk', JSON.stringify(settings())); } catch { /* private window: nothing to do */ }
}
const fillSliders = () => form.querySelectorAll('[type=range]').forEach(r => slide(r, 130));

const option = (name, value, label, ...kids) => { const i = el('input', { type: name === 'condition' ? 'checkbox' : 'radio', name, value }); i.setAttribute('aria-label', label); return el('label', { title: label }, i, el('span', {}, ...kids)); };

function drawHand(c, ms = 0) {
  const { id } = c.dataset, turn = c.turn = (c.turn ?? 0) + 1;
  const draw = scribe(c, id === 'mine' && !any() ? 'yours?' : 'hello you', id === 'mine' ? (any() ? mine : SAMPLE) : HANDS[id], { color: css('--text'), back: css('--panel'), width: 150, seed: 5, fill: true });
  if (ms) tween(ms, t => { if (turn === c.turn) draw(t); }, inOut); else draw();
}
const drawHands = (ms = 0) => document.querySelectorAll('#hands canvas').forEach((c, i) => drawHand(c, ms && ms + i * 90));

// Each slider is a line of ink that shows what it does: letters grow, mistakes pile up, the hand gets shakier, the paper tears.
// x: along the line, at: where the knob is, both 0 to 1. The ink only depends on the knob, so it flows with it and never jumps.
const TRACKS = {
  size: [700, (x, at) => { const r = 1.3 + 9.7 * x, a = 59 * Math.log(1 + 7.46 * x) + at * 14; return [x * 354 + r * Math.sin(a), 16 + r * Math.cos(a)]; }], // eeee
  mistakes: [640, (x, at) => { const g = Math.min(1, Math.max(0, (Math.sin(x * 44) + 1.75 * x - 0.8) * 2.5)), a = x * 330 + at * 30; return [x * 360 + g * 2.4 * Math.sin(a + 1.2), 16 + (1 - g) * Math.sin(x * 40) + g * (5 + 4 * x) * Math.sin(a)]; }],
  mess: [420, (x, at) => [x * 360 + 5 * x * Math.sin(x * 160 + at * 11), 16 + 2.4 * Math.sin(x * 20) * (1 - x) + 10 * x ** 1.5 * (0.5 * Math.sin(x * 73 + at * 9) + 0.4 * Math.sin(x * 134 - at * 13 + 2) + 0.35 * Math.sin(x * 221 + at * 17 + 4))]],
  wear: [130, (x, at, i) => [x * 360, 16 + (i % 2 ? 1 : -1) * (0.6 + 11 * x ** 1.4 * (0.5 + 0.5 * Math.sin(i * 2.7 + at * 12)))]],
};
function drawTrack(r) {
  const [many, ink] = TRACKS[r.id], points = Array.from({ length: many + 1 }, (_, i) => ink(i / many, r.at, i).map(v => v.toFixed(1)).join(' '));
  const [all, done] = r.previousElementSibling.children;
  all.setAttribute('d', `M${points.join('L')}`);
  done.setAttribute('d', `M${points.slice(0, Math.round(many * (12 + 336 * r.at) / 360) + 1).join('L')}`); // up to the middle of the knob
  r.parentElement.style.setProperty('--at', r.at.toFixed(4));
}
function slide(r, ease) { // the knob glides to its value and the ink flows along. ease: how lazily, in ms
  const goal = () => (r.value - r.min) / (r.max - r.min);
  r.ease = ease;
  if (r.at === undefined || still.matches) { r.at = goal(); drawTrack(r); return; }
  if (r.gliding || r.at === goal()) return;
  r.gliding = true;
  let last = performance.now();
  requestAnimationFrame(function step(now) {
    const left = goal() - r.at;
    r.at = Math.abs(left) < 0.001 ? goal() : r.at + left * (1 - Math.exp(-Math.max(0, now - last) / r.ease));
    last = Math.max(last, now);
    drawTrack(r);
    r.gliding = r.at !== goal();
    if (r.gliding) requestAnimationFrame(step);
  });
}
function buildSettings() {
  form.querySelectorAll('[type=range]').forEach(r => {
    r.insertAdjacentHTML('beforebegin', '<svg viewBox="0 0 360 32" preserveAspectRatio="none" aria-hidden="true"><path/><path/></svg>');
    r.insertAdjacentHTML('afterend', '<i class="knob"></i>');
  });
  $('hands').append(...[['mine', 'Mine'], ...Object.entries(HANDS).map(([id, h]) => [id, h.name])].map(([id, name]) => {
    const c = el('canvas');
    c.dataset.id = id;
    const label = option('hand', id, name, c, name);
    label.onpointerenter = e => { if (e.pointerType === 'mouse') drawHand(c, 650); };
    return label;
  }));
  $('inks').append(...Object.entries(INKS).map(([name, color]) => { const o = option('ink', color, name); o.lastChild.style.background = color; return o; }));
  // Each tile is a real page under the real light, not an icon.
  const words = 'Dear you, I wrote this in a hurry and I am not sorry. '.repeat(9);
  const tile = (name, id, label, look, view) => {
    drawPage(flat, write(words, SAMPLE, { paper: 'homework', mess: 0.5, mistakes: 0, size: 1.3, typos: false, seed: 3, ...look }).pages[0], { paper: 'homework', ink: '#1f3a93', ...look }, 0.6);
    const t = upload(flat), c = compose(t, { light: 'day', conditions: {}, lamp: null, seed: 21, time: 4, bake: 1, ...look }, view, 180 / view.w);
    forget(t);
    return option(name, id, label, c, label);
  };
  $('papers').append(...Object.entries(PAPER_NAMES).map(([id, n]) => tile('paper', id, n, { paper: id, light: { ...LIGHTS.day, leaves: 0 } }, { x: 60, y: 60, w: 330, h: 330 })));
  $('conditions').append(...Object.entries(CONDITIONS).map(([id, { name }]) => tile('condition', id, name, { conditions: { [id]: 1.1 }, light: { ...LIGHTS.day, leaves: 0, z: 560 } }, id === 'taped' || id === 'burnt' ? { x: -20, y: 130, w: 834, h: 834 } : { x: -20, y: -20, w: 834, h: 834 })));
  $('lights').append(...Object.entries(LIGHTS).map(([id, { name }]) => tile('light', id, name, { light: id }, { x: -120, y: -120, w: 1034, h: 1034 })));
  $('captures').append(...Object.entries(CAPTURES).map(([id, { name }]) => tile('capture', id, name, { capture: id, conditions: id === 'plain' ? {} : { folded: 1 }, seed: 24 }, { x: -60, y: -50, w: 914, h: 914 })));

  // The room starts at the time it really is.
  const hour = new Date().getHours();
  form.elements.light.value = hour >= 21 || hour < 6 ? 'lamp' : hour >= 16 ? 'blinds' : 'day';
  form.elements.paper.value = 'homework';
  form.elements.condition[1].checked = true;
  form.elements.capture.value = 'phone';
  form.elements.ink.value = INKS.Blue;
  form.elements.hand.value = drawn() > 12 ? 'mine' : 'everyday';
  try { apply(JSON.parse(localStorage.getItem('desk')) ?? {}); } catch { apply({}); } // pick up where you left off, except the light, which follows the clock
}

form.addEventListener('submit', e => { e.preventDefault(); closePad(); again(); });
form.addEventListener('input', e => {
  const { name, value, type, id } = e.target;
  if (type === 'file') return;
  if (type === 'range') slide(e.target, 38);
  if (name === 'condition') { // fresh means none of the others
    if (value === 'fresh' || !picked().length) form.elements.condition.forEach(i => { i.checked = i.value === 'fresh'; });
    else form.elements.condition[0].checked = false;
    setWear(value === 'burnt' || value === 'cat' ? 1500 : 800);
  }
  if (name === 'light' && form.elements.capture.value === 'plain') form.elements.capture.value = 'none';
  if (value === 'plain') { form.elements.condition.forEach(i => { i.checked = i.value === 'fresh'; }); setWear(800); } // plain starts clean; effects can still be added after
  remember();
  if (name === 'light' || (name === 'capture' && (value === 'plain' || document.body.dataset.light === 'plain'))) setRoom(900);
  if (name === 'capture') nameShown();
  if (id in inShot) { setShown(600); return; }
  if (id === 'join') { mine.style = { link: e.target.checked }; changed(); drawTitle(600); }
  if (name === 'hand') { showStatus(); if (value === 'mine' && !any()) openPad(); else closePad(); drawTitle(600); }
  if (id === 'wear' || name === 'capture') { shineAgain(); if (!isWriting()) relight(true); } else if (name !== 'light' && name !== 'condition') soon();
});

$('surprise').onclick = () => {
  closePad();
  again(() => {
    const roll = name => any1([...form.elements[name]].filter(i => i.value !== 'mine' || any())).value;
    for (const name of ['hand', 'paper', 'light', 'capture', 'ink']) form.elements[name].value = roll(name);
    if (form.elements.paper.value === 'kraft') form.elements.ink.value = INKS.Black;
    const some = [any1(Object.keys(CONDITIONS)), any1(Object.keys(CONDITIONS))].filter(c => c !== 'fresh');
    form.elements.condition.forEach(i => { i.checked = some.includes(i.value) || (!some.length && i.value === 'fresh'); });
    $('mess').value = Math.random();
    $('mistakes').value = Math.random() * 0.8;
    $('wear').value = 0.6 + Math.random() * 0.7;
    fillSliders();
    setWear(1400);
    setRoom(900);
  });
};

const tabs = [...$('tabs').children];
const openTab = tab => tabs.forEach(t => { const on = t === tab; t.setAttribute('aria-selected', on); t.tabIndex = on ? 0 : -1; $(t.getAttribute('aria-controls')).hidden = !on; if (on && t.id === 't-hand') drawHands(500); });
tabs.forEach((t, i) => {
  t.onclick = () => openTab(t);
  t.onkeydown = e => { const to = tabs[(i + ({ ArrowRight: 1, ArrowLeft: -1 }[e.key] ?? 0) + tabs.length) % tabs.length]; if (to !== t) { openTab(to); to.focus(); } };
});

// ---------- saving ----------

function download(blob, name) {
  const a = el('a', { href: URL.createObjectURL(blob), download: name });
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
}
function compose(page, shot, view, k) { // the desk with a lit page on it, as one picture
  const out = el('canvas'), lit = el('canvas'), { behind } = CAPTURES[shot.capture ?? 'none'];
  if (behind || !desk(out, shot, view, k)) {
    out.width = Math.round(view.w * k); out.height = Math.round(view.h * k);
    const ctx = out.getContext('2d');
    ctx.fillStyle = behind ?? css('--desk');
    ctx.fillRect(0, 0, out.width, out.height);
  }
  shine(lit, page, shot, view, k);
  out.getContext('2d').drawImage(lit, 0, 0);
  return out;
}
function picture(i, m, k) { // page i as photographed, with m units of desk around it, never caught halfway through a change
  const page = el('canvas'), tall = PAGE.h / PAGE.w;
  drawPage(page, written.pages[i], written.opts, k);
  const t = upload(page), look = { ...scene(i), light: lit(LIGHTS[sun]), conditions: Object.fromEntries(picked().map(c => [c, 1])), bake: 1, ...manyPages(), base: i * spot.pitch }, out = compose(t, look, { x: -m, y: -m * tall, w: PAGE.w + m * 2, h: PAGE.h + m * 2 * tall }, k);
  if (t !== page) forget(t);
  return out;
}
function save(i, photo) {
  let out = el('canvas');
  if (photo) out = picture(i, shot() === 'plain' ? 0 : 80, 2.5); else drawPage(out, written.pages[i], written.opts, 3);
  out.toBlob(blob => download(blob, `page-${i + 1}${photo ? '-photo' : ''}.png`));
}
$('save-pdf').onclick = async () => {
  if (isWriting()) sheets[0].canvas.click(); // finish the page first
  const button = $('save-pdf'), pages = [];
  button.disabled = true;
  try {
    for (let i = 0; i < written.pages.length; i++) {
      button.textContent = `Page ${i + 1}...`;
      const c = picture(i, CAPTURES[scene().capture].frame, 2), blob = await new Promise(r => c.toBlob(r, 'image/jpeg', CAPTURES[shot()].quality ?? 0.86));
      pages.push({ jpeg: new Uint8Array(await blob.arrayBuffer()), w: c.width, h: c.height });
    }
    download(makePdf(pages), 'handwritten.pdf');
    plane();
  } finally { button.disabled = false; button.textContent = 'Save PDF'; }
};
function plane() { // off it goes
  if (still.matches) return;
  const p = el('div', { className: 'plane', innerHTML: '<svg viewBox="0 0 100 70" aria-hidden="true"><path d="M98 4 2 34l28 10z" fill="#fff"/><path d="M98 4 30 44l6 22z" fill="#c9d3e6"/><path d="M98 4 36 66l14-16z" fill="#9fb0cf"/><path d="M98 4 42 47l32 13z" fill="#f2f5fb"/></svg>' });
  const b = $('save-pdf').getBoundingClientRect(), x = b.left + b.width / 2, y = b.top, w = innerWidth, h = innerHeight;
  p.style.offsetPath = `path("M${x} ${y} C ${x + w * 0.3} ${y + 60}, ${w * 0.75} ${h * 0.75}, ${w * 0.7} ${h * 0.35} S ${w * 0.4} ${h * 0.1}, ${w * 0.5} ${h * 0.4} S ${w * 0.9} ${h * 0.3}, ${w + 200} ${-120}")`;
  document.body.append(p);
  p.animate([{ offsetDistance: '0%', scale: 0.2 }, { scale: 1, offset: 0.2 }, { offsetDistance: '100%', scale: 1.1 }], { duration: 2300, easing: 'cubic-bezier(.4, .1, .6, .9)' }).onfinish = () => p.remove();
}
$('print').onclick = () => print();
addEventListener('beforeprint', () => $('paper-out').replaceChildren(...written.pages.map(p => { const c = el('canvas'); drawPage(c, p, written.opts, 3); return c; })));
addEventListener('afterprint', () => $('paper-out').replaceChildren());

$('save-hand').onclick = () => download(new Blob([JSON.stringify(mine)], { type: 'application/json' }), 'my-handwriting.json');
$('load-hand').onclick = () => $('file').click();
$('file').onchange = async e => {
  const file = e.target.files[0];
  e.target.value = '';
  if (!file) return;
  try {
    const hand = parseHand(await file.text());
    if (any() && !confirm('Replace your letters with the ones in this file?')) return;
    mine = hand;
    lost = tidy(mine);
    changed();
    form.elements.hand.value = 'mine';
    again();
  } catch (err) { showStatus(`${err.message} Pick one made with the Save button.`); }
};

// ---------- my letters: writing them ----------

// Three boxes at a time: small letters three times each, then everything else once.
const threes = list => Array.from({ length: Math.ceil(list.length / 3) }, (_, i) => list.slice(i * 3, i * 3 + 3));
const STEPS = [...LOWER.map(c => [c, c, c]), ...threes(CHARS.slice(26, 52)), ...threes(CHARS.slice(52, 62)), ...threes(CHARS.slice(62)), [CUT, CUT, CUT]];
const samplesOf = c => c === CUT ? mine.cuts : mine.glyphs[c] ?? [];

const pad = $('pad'), pctx = pad.getContext('2d'), TOP = 116, CELL = 110, TALL = 175; // letter units
let at = 0, boxes = [[], [], []], issues = [], stroke = null, idle, penSeen = false, shown = 1; // shown: how much of the letter has been traced for you
const unit = () => pad.clientHeight / TALL;

function guide(c) { // what to fill, in words
  if (c === CUT) return 'Cross out the grey word in each box, the way you really do it: a line, a zigzag, a scribble.';
  const { y0, y1 } = zone(c);
  if (y1 - y0 < 26) return 'Look where the grey mark sits, and put yours in the same place.';
  if (y0 < -15) return 'Fill the yellow part. The tail hangs below the thick line.';
  if (y1 > 60) return 'Fill the yellow part, from the thick line right up to the top.';
  return 'Fill the yellow part. It sits on the thick line.';
}

function drawPad() {
  const dpr = devicePixelRatio || 1, u = unit(), step = STEPS[at], w = pad.clientWidth, h = pad.clientHeight;
  if (pad.width !== Math.round(w * dpr) || pad.height !== Math.round(h * dpr)) { pad.width = Math.round(w * dpr); pad.height = Math.round(h * dpr); }
  pctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  pctx.clearRect(0, 0, w, h);
  const line = (pts, color, width) => {
    pctx.strokeStyle = pctx.fillStyle = color; pctx.lineWidth = width; pctx.lineCap = pctx.lineJoin = 'round';
    pctx.beginPath();
    if (Math.hypot(pts.at(-1)[0] - pts[0][0], pts.at(-1)[1] - pts[0][1]) < 1 && pts.length < 3) { pctx.arc(pts[0][0] * u, (TOP - pts[0][1]) * u, width * 0.7, 0, 7); pctx.fill(); return; } // a tap is a dot
    pts.forEach(([x, y], i) => pctx[i ? 'lineTo' : 'moveTo'](x * u, (TOP - y) * u)); pctx.stroke();
  };
  for (let i = 0; i < 3; i++) {
    const c = step[i], x0 = i * CELL;
    if (!c) { pctx.fillStyle = '#e9e6e3'; pctx.fillRect(x0 * u, 0, CELL * u, h); continue; }
    if (issues[i]) { pctx.fillStyle = '#ffe1dc'; pctx.fillRect(x0 * u, 0, CELL * u, h); }
    const z = c === CUT ? { y0: 0, y1: 50 } : zone(c), low = z.y1 - z.y0 < 26 ? z.y0 - 6 : z.y0 < -15 ? -40 : 0, high = z.y1 - z.y0 < 26 ? z.y1 + 6 : z.y1 > 60 ? 92 : 50;
    if (!issues[i]) { pctx.fillStyle = '#fff0b8'; pctx.fillRect((x0 + 5) * u, (TOP - high) * u, (CELL - 10) * u, (high - low) * u); }
    for (const [y, color, width] of [[92, '#c3d3e6', 1], [50, '#c3d3e6', 1], [0, '#5b86b8', 2.5], [-40, '#c3d3e6', 1]]) line([[x0 + 5, y], [x0 + CELL - 5, y]], color, width);
    if (c === CUT || !boxes[i].length) { // the grey letter shows the size to aim for
      const ghost = c === CUT ? ['n', 'o'] : [c];
      let x = x0 + CELL / 2 - ghost.reduce((n, g) => n + zone(g).x1 - zone(g).x0 + 8, -8) / 2;
      const path = [];
      for (const g of ghost) { SAMPLE.glyphs[g][0].forEach(s => path.push(smooth(s).map(([a, b]) => [a + x - zone(g).x0, b]))); x += zone(g).x1 - zone(g).x0 + 8; }
      path.forEach(s => line(s, '#c2c0bd', 4));
      if (shown < 1 && !i && c !== CUT) { // the first box shows how it is written
        let left = Math.max(1, Math.round(path.flat().length * shown)), tip;
        for (const s of path) { if (left <= 0) break; const part = s.slice(0, left); line(part, '#1b2b63', 4.5); tip = part.at(-1); left -= s.length; }
        pctx.fillStyle = '#ffb400'; pctx.beginPath(); pctx.arc(tip[0] * u, (TOP - tip[1]) * u, 8, 0, 7); pctx.fill();
      }
    }
    boxes[i].forEach(s => line(s, issues[i] ? '#b0252f' : '#1f3a93', Math.max(3, 3.2 * u)));
    if (i) { pctx.fillStyle = '#1b2b63'; pctx.fillRect(x0 * u - 0.75, 0, 1.5, h); }
  }
}

// The letter to write, with a pen circle around it.
const circled = c => el('b', { title: NAMES[c] ?? c, innerHTML: '<svg viewBox="0 0 100 100" aria-hidden="true"><path pathLength="1" d="M74 12C46-3 11 10 6 44S26 96 56 95s42-28 38-54S62 1 28 15"/></svg>' }, c);
function show(message = '', bad = false) {
  const step = STEPS[at].filter(Boolean), same = step.length > 1 && step[0] === step[1], c = step[0];
  $('prompt').replaceChildren(...(c === CUT ? ['Cross out the word, three times']
    : same ? ['Write ', circled(c), ' once in each box']
    : ['Write ', ...step.map(circled), step.length > 1 ? ' one in each box' : ' in the first box']));
  $('count').textContent = at < 26 ? `${at + 1} of 26` : `Extra ${at - 25} of ${STEPS.length - 26}`;
  $('progress').value = at < 26 ? at / 26 : (at - 26) / (STEPS.length - 26);
  $('how').textContent = guide(c);
  const left = step.filter((_, i) => !boxes[i].length).length;
  $('hint').textContent = message || (at === 26 && left === step.length ? 'Your small letters are done, so you can stop here. Capitals, numbers and cross-outs make it even more you.'
    : left && left < step.length ? `${left} more, then it moves on by itself.` : left ? 'Draw with a finger, a pen or the mouse. A tap makes a dot.' : '');
  $('hint').classList.toggle('bad', bad);
  $('back').disabled = !at;
  $('next').textContent = left === step.length ? 'Skip' : 'Next';
  $('next').classList.toggle('primary', left !== step.length);
  [...$('redo').children].forEach((b, i) => { b.disabled = !boxes[i].length; });
  drawPad();
}
let goNo = 0;
function go(to) {
  const from = at, no = ++goNo;
  clearTimeout(idle); boxes = [[], [], []]; issues = []; stroke = null; at = Math.min(Math.max(to, 0), STEPS.length - 1); shown = still.matches ? 1 : 0; show();
  if (still.matches) return;
  if (at !== from) pad.animate([{ transform: `translateX(${at > from ? 28 : -28}px)`, opacity: 0.2 }, { transform: 'none', opacity: 1 }], { duration: 260, easing: 'cubic-bezier(.2, .8, .2, 1)' });
  $('prompt').querySelectorAll('path').forEach((p, i) => p.animate([{ strokeDashoffset: 1 }, { strokeDashoffset: 0 }], { duration: 480, delay: 120 + i * 220, fill: 'backwards', easing: 'cubic-bezier(.5, 0, .3, 1)' }));
  wait(250).then(() => tween(900, t => { if (no !== goNo || shown === 1) return; shown = t; drawPad(); }, inOut));
}

function changed() { // letters were added, replaced or removed
  const problem = keep();
  showStatus(problem);
  paintTiles();
  drawPreview();
  drawHands();
  return problem;
}

function accept() {
  clearTimeout(idle);
  const step = STEPS[at], results = boxes.map((strokes, i) => {
    if (!strokes.length || !step[i]) return null;
    const r = v => Math.round(v * 10) / 10, left = Math.min(...strokes.flat().map(p => p[0]));
    const sample = strokes.map(s => s.map(([x, y, p]) => [r(x - left), r(y), Math.round(p * 100) / 100]));
    return step[i] === CUT ? { sample } : fit(step[i], sample);
  });
  issues = results.map(r => r?.bad);
  const wrong = issues.findIndex(Boolean);
  if (wrong >= 0) {
    show(issues[wrong] === 'small' ? `Box ${wrong + 1} is tiny. Make it as big as the yellow part.` : `Box ${wrong + 1} is too big, or has more than one letter in it. Write just one ${step[wrong]}.`, true);
    boxes = boxes.map((b, i) => issues[i] ? [] : b); // the next touch starts that box again
    return;
  }
  const fresh = {};
  results.forEach((r, i) => { if (r) (fresh[step[i]] ??= []).push(r.sample); });
  for (const [c, list] of Object.entries(fresh)) {
    if (c === CUT) mine.cuts = list; else mine.glyphs[c] = list;
    lost = lost.filter(l => l !== c);
  }
  if (Object.keys(fresh).length) form.elements.hand.value = 'mine';
  const problem = changed();
  if (at === STEPS.length - 1) { go(at); show('That is everything. Press "Write my page".'); } else go(at + 1);
  if (problem) show(problem, true);
}

const place = e => { const b = pad.getBoundingClientRect(), u = unit(); return [(e.clientX - b.left) / u, TOP - (e.clientY - b.top) / u, e.pointerType === 'pen' ? Math.max(e.pressure, 0.1) : 0.5]; };
const sticky = e => $('sticky').checked && e.pointerType === 'mouse';
pad.addEventListener('pointerdown', e => {
  if (e.pointerType === 'pen') penSeen = true;
  if (e.button || (penSeen && e.pointerType === 'touch')) return; // a resting palm is not a stroke
  if (stroke) { if (sticky(e)) lift(); return; }
  const p = place(e), i = Math.min(2, Math.max(0, Math.floor(p[0] / CELL)));
  if (!STEPS[at][i]) return;
  clearTimeout(idle);
  if (!sticky(e)) pad.setPointerCapture(e.pointerId);
  issues[i] = null;
  shown = 1;
  stroke = { id: e.pointerId, pts: [p] };
  boxes[i].push(stroke.pts);
  drawPad();
});
pad.addEventListener('pointermove', e => {
  if (e.pointerId !== stroke?.id) return;
  const moves = e.getCoalescedEvents?.() ?? [];
  for (const m of moves.length ? moves : [e]) {
    const p = place(m), q = stroke.pts.at(-1);
    if (Math.hypot(p[0] - q[0], p[1] - q[1]) > 1.2) stroke.pts.push(p);
  }
  drawPad();
});
function lift() {
  stroke = null;
  show();
  clearTimeout(idle);
  if (STEPS[at].every((c, i) => !c || boxes[i].length)) idle = setTimeout(accept, STEPS[at][0] === CUT ? 1300 : 900);
}
for (const type of ['pointerup', 'pointercancel']) pad.addEventListener(type, e => { if (e.pointerId === stroke?.id && !sticky(e)) lift(); });
pad.addEventListener('pointerleave', e => { if (stroke && sticky(e)) lift(); });

$('back').onclick = () => go(at - 1);
$('next').onclick = () => boxes.some(b => b.length) ? accept() : go(at + 1);
[...$('redo').children].forEach((b, i) => { b.onclick = () => { clearTimeout(idle); boxes[i] = []; issues[i] = null; show(); }; });
$('erase').onclick = () => {
  if (!confirm('Delete every letter you have written? This cannot be undone.')) return;
  mine = empty();
  lost = [];
  form.elements.hand.value = 'everyday';
  changed();
  go(0);
};

function drawPreview() {
  $('so-far').hidden = $('preview').hidden = !any();
  $('done').textContent = any() ? 'Write my page' : 'Close';
  $('done').classList.toggle('primary', any());
  if (any() && !$('pad-view').hidden) scribe($('preview'), 'the quick brown fox jumps over a lazy dog', mine, { color: css('--text'), back: css('--panel'), seed: 8, fill: true })();
}

function paintTiles() {
  $('tiles').replaceChildren(...[...CHARS, CUT].map(c => {
    const list = samplesOf(c), canvas = el('canvas', { width: 128, height: 128 }), ctx = canvas.getContext('2d');
    const b = el('button', { type: 'button', className: list.length ? 'have' : '', onclick: () => { go(STEPS.findIndex(s => s.includes(c))); $('prompt').scrollIntoView({ block: 'center' }); } }, canvas, el('span', { textContent: c === CUT ? 'cuts' : c }));
    b.dataset.c = c;
    b.setAttribute('aria-label', `${c === CUT ? 'Cross-outs' : NAMES[c] ?? c}, ${list.length ? 'written' : 'not written yet'}`);
    if (list.length) {
      const xs = list[0].flat().map(p => p[0]), w = Math.max(...xs) - Math.min(...xs), k = Math.min(0.82, 116 / (w || 1));
      ctx.lineWidth = 6; ctx.lineCap = ctx.lineJoin = 'round'; ctx.strokeStyle = '#1b2b63';
      for (const s of list[0]) { ctx.beginPath(); [...s, [s.at(-1)[0] + 0.5, s.at(-1)[1]]].forEach(([x, y], i) => ctx[i ? 'lineTo' : 'moveTo'](64 + (x - Math.min(...xs) - w / 2) * k, 88 - y * k)); ctx.stroke(); }
    }
    return b;
  }));
}

function openPad() {
  $('pages').hidden = true;
  $('pad-view').hidden = false;
  document.body.classList.add('drawing');
  const next = STEPS.findIndex(s => s.some(c => !samplesOf(c).length));
  go(next < 0 ? 0 : next);
  paintTiles();
  drawPreview();
  drawExample();
  $('pad-view').scrollIntoView({ block: 'nearest' });
}
function closePad() {
  if ($('pad-view').hidden) return;
  clearTimeout(idle);
  if (boxes.some(b => b.length) && !stroke) accept();
  if (!any() && handName() === 'mine') form.elements.hand.value = 'everyday';
  $('pad-view').hidden = true;
  $('pages').hidden = false;
  document.body.classList.remove('drawing');
  layout();
}
$('open-pad').onclick = openPad;
$('done').onclick = () => { closePad(); if (any()) form.elements.hand.value = 'mine'; scrollTo(0, 0); again(); };

// ---------- my letters: from a photo ----------

for (const [button, photo] of [['by-hand', false], ['by-photo', true]]) $(button).onclick = () => {
  $('photo-part').hidden = !photo;
  $('draw-part').hidden = photo;
  $('by-photo').setAttribute('aria-pressed', photo);
  $('by-hand').setAttribute('aria-pressed', !photo);
  if (photo) drawExample(); else show();
};
function drawExample() {
  const c = $('example'), ctx = c.getContext('2d');
  c.width = 1400; c.height = 640;
  ctx.lineWidth = 6; ctx.lineCap = ctx.lineJoin = 'round'; ctx.strokeStyle = '#20222b';
  ['abcdefghi', 'jklmnopqr', 'stuvwxyz'].forEach((row, r) => [...row].forEach((ch, i) => SAMPLE.glyphs[ch][0].forEach(s => {
    ctx.beginPath(); smooth(s).forEach(([x, y], k) => ctx[k ? 'lineTo' : 'moveTo'](90 + i * 142 + x * 1.15, 150 + r * 190 - y * 1.15)); ctx.stroke();
  })));
}

let found = null;
const say = (text, bad) => { $('photo-status').textContent = text; $('photo-status').classList.toggle('bad', !!bad); };
$('pick-photo').onclick = () => $('photo').click();
$('photo').onchange = async e => {
  const file = e.target.files[0];
  e.target.value = '';
  if (!file) return;
  $('found').hidden = true;
  found = null;
  say('Reading your letters...');
  const url = URL.createObjectURL(file), img = new Image();
  try {
    img.src = url;
    await img.decode().catch(() => { throw new Error('This file will not open as a picture. Use a JPG or PNG photo.'); });
    const k = Math.min(1, 1700 / Math.max(img.naturalWidth, img.naturalHeight)), c = el('canvas', { width: Math.round(img.naturalWidth * k), height: Math.round(img.naturalHeight * k) });
    const ctx = c.getContext('2d', { willReadFrequently: true });
    ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height);
    ctx.drawImage(img, 0, 0, c.width, c.height);
    await new Promise(r => setTimeout(r, 30)); // let "Reading" show
    found = { ...readSheet(ctx.getImageData(0, 0, c.width, c.height)), photo: c };
    say([`Found ${found.letters.length} letters.`, ...found.problems].join(' '), found.problems.length);
    $('found').hidden = false;
    markPhoto();
  } catch (err) { say(err.message, true); } finally { URL.revokeObjectURL(url); }
};
function markPhoto() {
  const c = $('photo-view'), ctx = c.getContext('2d'), s = found.photo.width / 700;
  c.width = found.photo.width; c.height = found.photo.height;
  ctx.drawImage(found.photo, 0, 0);
  ctx.font = `700 ${18 * s}px Andika, sans-serif`;
  for (const l of found.letters) {
    const { x, y, w, h } = l.box;
    ctx.strokeStyle = ctx.fillStyle = l.off ? '#b0252f' : '#1f3a93'; ctx.lineWidth = 2 * s;
    ctx.strokeRect(x - 5 * s, y - 5 * s, w + 10 * s, h + 10 * s);
    if (l.off) { ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + w, y + h); ctx.stroke(); }
    ctx.fillText(l.ch, x - 5 * s, y - 9 * s);
  }
}
$('photo-view').onclick = e => {
  const b = $('photo-view').getBoundingClientRect(), k = found.photo.width / b.width, x = (e.clientX - b.left) * k, y = (e.clientY - b.top) * k, m = 10 * k;
  const l = found.letters.find(({ box }) => x > box.x - m && x < box.x + box.w + m && y > box.y - m && y < box.y + box.h + m);
  if (l) { l.off = !l.off; markPhoto(); }
};
$('use-photo').onclick = () => {
  const good = found.letters.filter(l => !l.off);
  // Newest first, and never more than six of a letter.
  for (const { ch, sample } of good) { mine.glyphs[ch] = [sample.map(s => s.map(p => p.map(v => Math.round(v * 100) / 100))), ...(mine.glyphs[ch] ?? [])].slice(0, 6); lost = lost.filter(l => l !== ch); }
  if (good.length) form.elements.hand.value = 'mine';
  const problem = changed();
  $('found').hidden = true;
  say(problem || `Added ${good.length} letters. Look below, then write your page or add another photo.`, problem);
};

// ---------- go ----------

addEventListener('resize', () => { if (!$('pad-view').hidden) drawPad(); });
onRestore(() => { sheets.forEach(s => { s.texture = null; }); cells.forEach((_, i) => etch(i)); render(); });

// The lights are off. A ball of paper lands on the desk, somebody finds the switch, and it unfolds into your page.
async function opening() {
  let skip = false;
  const stop = () => { skip = true; };
  for (const type of ['pointerdown', 'keydown']) addEventListener(type, stop, { once: true });
  const nap = async ms => { for (let t = 0; t < ms && !skip; t += 40) await wait(40); };
  render();
  const { canvas } = sheets[0], no = turnNo, shift = toSight();
  asBall(canvas, 1);
  $('title').getContext('2d').reset?.(); // the pen writes the title once the light is on
  document.body.classList.replace('waiting', 'dark');
  const drop = canvas.animate([
    { transform: `translate(120px, ${-innerHeight - 300}px) rotate(-260deg)`, easing: 'cubic-bezier(.5, 0, .9, .6)' },
    { transform: `translateY(${shift}px) rotate(-14deg)`, offset: 0.52, easing: 'cubic-bezier(.2, .6, .4, 1)' },
    { transform: `translate(-16px, ${shift - 90}px) rotate(-34deg)`, offset: 0.72, easing: 'cubic-bezier(.6, 0, .8, .5)' },
    { transform: `translateY(${shift}px) rotate(-14deg)` }], { duration: 1000, fill: 'forwards' });
  await nap(520);
  if (!skip) $('desk').animate([{}, { transform: 'translateY(3px)' }, { transform: 'translateY(-1px)' }, {}], { duration: 170 }); // thump
  await nap(100);
  document.body.classList.replace('dark', 'lit'); // the switch: it flickers, then stays on
  await nap(480);
  drawTitle(skip ? 0 : 1300);
  if (no === turnNo) canvas.style.transform = `translateY(${shift}px) rotate(-14deg)`; // unless something was changed meanwhile
  drop.cancel();
  if (no === turnNo) await unfold(skip ? 1 : 820);
  document.body.classList.remove('lit');
  if (no === turnNo) render(!skip);
}

{ // the panel and the label are card, with a grain you can only just see
  const c = el('canvas', { width: 160, height: 160 }), ctx = c.getContext('2d'), d = ctx.createImageData(160, 160);
  for (let i = 0; i < d.data.length; i += 4) { d.data.fill(Math.random() < 0.5 ? 0 : 255, i, i + 3); d.data[i + 3] = Math.random() * 9; }
  ctx.putImageData(d, 0, 0);
  document.documentElement.style.setProperty('--grain', `url(${c.toDataURL()})`);
}
buildSettings();
for (let i = 0; i < 16; i++) { cells.push(scrawl()); etch(i); }
setRoom();
showStatus();
layout();
requestAnimationFrame(sway);
await document.fonts.ready;
if (still.matches) { document.body.classList.remove('waiting'); drawTitle(); render(); } else { opening(); keepWriting(); }
