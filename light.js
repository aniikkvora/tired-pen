// Everything that makes the page look real: the desk, the light, the paper and the camera.
// Shaders work in page units (the page is 794 x 1123), so the desk, page and shadows always line up.
import { PAGE } from './engine.js';

export const EDGE = 46; // room around the page for its shadow

// x, y: where the light starts. z: its height. reach: how fast it fades. wood: the desk. tint: colour of the shadows.
export const LIGHTS = {
  day: { name: 'Morning', x: 60, y: -160, z: 1000, reach: 2600, color: [0.66, 0.64, 0.59], fill: [0.44, 0.45, 0.48], wood: [[0.9, 0.79, 0.65], [0.7, 0.545, 0.395]], tint: [0.33, 0.27, 0.31], gloss: 0.1, leaves: 1 },
  blinds: { name: 'Blinds', x: 760, y: -60, z: 640, reach: 2000, color: [0.98, 0.75, 0.49], fill: [0.46, 0.39, 0.38], wood: [[0.8, 0.61, 0.43], [0.57, 0.385, 0.245]], tint: [0.24, 0.1, 0.17], gloss: 0.16, blinds: 1 },
  lamp: { name: 'Lamp', x: 690, y: 60, z: 400, reach: 780, color: [1.1, 0.86, 0.58], fill: [0.27, 0.26, 0.28], wood: [[0.47, 0.33, 0.235], [0.255, 0.165, 0.115]], tint: [0.05, 0.04, 0.05], gloss: 0.3 },
  candle: { name: 'Candle', x: 60, y: 230, z: 300, reach: 640, color: [1.24, 0.78, 0.4], fill: [0.23, 0.13, 0.12], wood: [[0.42, 0.275, 0.175], [0.22, 0.135, 0.09]], tint: [0.06, 0.02, 0.02], gloss: 0.34, flicker: 1 },
  flash: { name: 'Flash', x: 397, y: 40, z: 700, reach: 900, color: [0.92, 0.97, 1.04], fill: [0.17, 0.19, 0.22], wood: [[0.56, 0.52, 0.47], [0.36, 0.325, 0.29]], tint: [0.05, 0.07, 0.1], gloss: 0.24 },
};
// The room for the Plain photo: even white light from everywhere, on pale wood.
export const CLEAN = { x: 397, y: -500, z: 2400, reach: 9000, color: [0.5, 0.5, 0.5], fill: [0.5, 0.5, 0.5], wood: [[0.9, 0.885, 0.86], [0.815, 0.795, 0.765]], tint: [0.2, 0.2, 0.24], gloss: 0.04 };
export const CONDITIONS = {
  fresh: { name: 'Fresh' },
  folded: { name: 'Folded', fold: 1, ear: 1 },
  crumpled: { name: 'Crumpled', crumple: 0.85 },
  coffee: { name: 'Coffee', coffee: 1 },
  cat: { name: 'Cat', cat: 1 },
  rain: { name: 'Rained', rain: 1, crumple: 0.16 },
  taped: { name: 'Ripped', rip: 1, crumple: 0.1 },
  torn: { name: 'Torn out', torn: 1 },
  old: { name: 'Very old', age: 1, fold: 0.7, crumple: 0.2 },
  burnt: { name: 'Burnt', burnt: 1, age: 0.4, crumple: 0.16 },
};
// How the picture was taken. frame: how much desk is in the shot, behind: what surrounds the page, quality: JPEG.
export const CAPTURES = {
  plain: { name: 'Plain', frame: 0, plain: 1, behind: '#ffffff' }, // no desk, no light, no shadows
  none: { name: 'Perfectly', frame: 0 },
  phone: { name: 'Phone', frame: 30, skew: 0.4, soft: 0.45, grain: 0.5, shadow: 0.6, lens: 0.5 },
  hurry: { name: 'In a hurry', frame: 58, skew: 1.15, soft: 0.6, shake: 0.45, grain: 0.9, shadow: 0.8, lens: 1, quality: 0.62 },
  scan: { name: 'Scanner', frame: -7, skew: 0.16, soft: 0.25, grain: 0.15, shadow: 0.8, scan: 1, behind: '#f4f4f2' },
  copy: { name: 'Photocopy', frame: 4, skew: 0.3, soft: 0.2, grain: 0.3, copy: 1, behind: '#17171a' },
};
const WEAR = ['crumple', 'fold', 'ear', 'age', 'coffee', 'cat', 'rain', 'rip', 'torn', 'burnt'];
const SHOT = ['skew', 'soft', 'shake', 'grain', 'shadow', 'lens', 'scan', 'copy', 'plain'];
const ROOM = ['leaves', 'blinds', 'flicker', 'gloss', 'words']; // words: how well you can see the writing in the wood

const COMMON = `
precision highp float;
varying vec2 at;
uniform vec4 view;
uniform vec2 size, seed, shift;
uniform vec3 lamp, color, fill, tint, nib;
uniform float reach, time, bake, ball, pitch, last, base, ${[...WEAR, ...SHOT, ...ROOM].join(', ')};

float hash(vec2 p) { vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
vec2 hash2(vec2 p) { return vec2(hash(p), hash(p + 71.7)); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}
float cloud(vec2 p) { return noise(p) * .5 + noise(p * 2.1 + 9.) * .3 + noise(p * 4.3 + 4.) * .2; }
mat2 turn(float a) { return mat2(cos(a), -sin(a), sin(a), cos(a)); }
float slab(vec2 p, vec2 b) { vec2 q = abs(p) - b; return length(max(q, 0.)) + min(max(q.x, q.y), 0.); }

vec2 shoot(vec2 p) { // the camera was never exactly straight above
  if (skew <= 0.) return p;
  vec2 mid = size * .5, v = (p - mid) / size.y, h = hash2(seed + 21.) * 2. - 1.;
  v *= 1. + skew * (dot(v, vec2(h.x * .035, sign(h.y) * .03 + h.y * .025)) + .004);
  return turn(skew * (sign(h.x) * .012 + h.x * .022)) * v * size.y + mid;
}
float beam(vec2 p) { float far = length(p - lamp.xy) / reach; return 1. / (1. + far * far * (1. + far * .6)); }

float leaf(vec2 p, vec2 root, float a, float len, float blur) {
  vec2 d = turn(a) * (p - root); float x = d.x / len;
  float d1 = abs(d.y - len * .05 * sin(x * 3.)) - len * .2 * sin(3.1416 * pow(clamp(x, 0., 1.), .75));
  return smoothstep(blur, -blur, max(d1, max(-x, x - 1.) * len));
}
float plant(vec2 p) { // a plant on the windowsill, moving a little in the air
  float clear = 1.;
  for (int b = 0; b < 3; b++) {
    float s = float(b); vec2 at_ = p; if (b == 1) at_.y = mod(p.y + 480., 1290.) - 480.; // one branch comes back further down
    vec2 root = b == 0 ? vec2(1010., -330.) : b == 1 ? vec2(1090., 120.) : vec2(330., -420.);
    float way = b == 0 ? 2.42 : b == 1 ? 2.75 : 1.2;
    for (int i = 0; i < 9; i++) {
      float k = float(i), sway = sin(time * .8 + k * .45 + s * 2.) * .02 * (1. + k * .3), a = way + .05 * k * (b == 1 ? -1. : 1.) + sway * .5;
      vec2 from = root + vec2(cos(a), sin(a)) * (30. + k * 60.);
      clear *= 1. - .82 * leaf(at_, from, a + (mod(k, 2.) * 2. - 1.) * (.8 - k * .035) + sway * 2.4, 172. - k * 9., 8. + k * 1.6);
    }
  }
  return 1. - clear;
}
float phone(vec2 p) { // the phone and the arm holding it
  vec2 h = hash2(seed + 55.), s = turn((h.x - .5) * .7) * (p - size * vec2(.4 + .3 * h.x, .6 + .16 * h.y));
  float body = min(slab(s, vec2(112., 200.)) - 26., slab(s - vec2(70., 470.), vec2(74. + .1 * s.y, 330.)) - 30.);
  return smoothstep(80., -80., body);
}
float page_(float y) { return pitch > 0. ? pitch * clamp(floor((y + 40.) / pitch), 0., last) : 0.; } // where the page at this height starts
float shadeAt(vec2 p) { // how dark the shadows falling across the desk are
  float a = 0.; p.y += base;
  if (leaves > 0.) a = leaves * .36 * plant(p - shift);
  if (blinds > 0.) {
    vec2 b = mat2(.93, -.36, .36, .93) * (p - shift - vec2(340., -120.));
    float sway = 1.5 * sin(time * .5), gap = smoothstep(.27, .41, abs(fract((b.y + sway) / 74.) - .5));
    float pane = gap * smoothstep(-12., 12., abs(mod(b.x + 150., 680.) - 340.) - 12.) * smoothstep(-470., -430., b.x) * smoothstep(-330., -290., b.y);
    a = blinds * .38 * (1. - pane);
  }
  float top = page_(p.y), more = pitch > 0. && top < pitch * last ? 1. - smoothstep(size.y - 60., pitch - 40., p.y - top) : 1.; // each page has its own photo
  if (shadow > 0.) a = 1. - (1. - a) * (1. - shadow * .4 * more * phone(p - vec2(0., top)));
  if (flicker > 0.) a = 1. - (1. - a) * (1. - flicker * (.03 + .1 * noise(vec2(time * 3.1, 2.)) * noise(vec2(time * .9, 7.)) + .05 * noise(vec2(time * 9., 4.))));
  return a;
}
vec3 film(vec3 c, vec2 frame) { // what the lens and sensor add
  vec2 v = (frame - size * .5) / size.y;
  c *= 1. - lens * .42 * smoothstep(.25, .85, length(v));
  c = mix(c, c * vec3(1.03, 1.005, .97) + .02, lens);
  return c + (hash(floor(frame * 1.6) + seed) - .5) * (.014 * (1. - plain) + grain * .075 * (1.1 - dot(c, vec3(.33))) + grain * .012);
}
`;

// Crumpled paper: triangles of every size, each a flat face, meeting at sharp ridges.
// Writes the slope (rg), the ridges (b) and the height (a) once per page, so moving the light stays fast.
const SURFACE = `${COMMON}
float x_(vec2 a, vec2 b) { return a.x * b.y - a.y * b.x; }
vec2 slope; float high, edge;
void face(vec2 p, vec3 a, vec3 b, vec3 c) {
  vec2 u = b.xy - a.xy, v = c.xy - a.xy, w = p - a.xy; float den = x_(u, v), s = x_(w, v) / den, t = x_(u, w) / den;
  if (s < 0. || t < 0. || s + t > 1.) return;
  slope = ((b.z - a.z) * vec2(v.y, -v.x) + (c.z - a.z) * vec2(-u.y, u.x)) / den;
  high = a.z + (b.z - a.z) * s + (c.z - a.z) * t;
  edge = abs(den) * min(s / length(v), min(t / length(u), (1. - s - t) / length(b.xy - c.xy)));
}
vec3 point(vec2 c, float k) { return vec3(c + (hash2(c + seed * 1.3 + k) - .5) * .72, hash(c + seed + k + 40.) - .5); }
void main() {
  vec2 p = at * size, lean = vec2(0); float tall = 0., ridge = 0.;
  p += 34. * (vec2(cloud(p / 210. + seed), cloud(p / 210. + seed + 30.)) - .5);
  for (int o = 0; o < 4; o++) {
    float k = float(o), s = o == 0 ? 205. : o == 1 ? 98. : o == 2 ? 46. : 21., amp = o == 0 ? .5 : o == 1 ? .52 : o == 2 ? .36 : .17;
    amp *= o == 0 ? 1. : smoothstep(.3, .66, noise(p / (s * 2.6) + seed + k * 7.)) * .85 + .15; // some parts got squeezed harder
    mat2 r = turn(hash(seed + k) * 6.28); vec2 q = r * p / s, c = floor(q);
    slope = vec2(0); high = 0.; edge = 9.;
    for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
      vec2 g = c + vec2(x, y); vec3 A = point(g, k), B = point(g + vec2(1, 0), k), C = point(g + vec2(0, 1), k), D = point(g + vec2(1), k);
      if (hash(g + seed + k + 9.) > .5) { face(q, A, B, D); face(q, A, D, C); } else { face(q, A, B, C); face(q, B, D, C); }
    }
    slope /= 1. + .75 * length(slope); // thin faces would be cliffs
    lean += amp * slope * r; tall += amp * s * high * .7;
    float e = edge * s; ridge = max(ridge, exp(-e * e / 1.6) * amp * 1.7);
  }
  gl_FragColor = vec4(clamp(lean / 3.2 + .5, 0., 1.), clamp(ridge, 0., 1.), clamp(tall / 130. + .5, 0., 1.));
}`;

const DESK = `${COMMON}
uniform vec3 wood1, wood2;
uniform sampler2D marks;
vec2 mark(vec2 p) { return texture2D(marks, (p - vec2(-944., -270.)) / vec2(1888., 944.)).ra * words; } // four planks of four cells, over and over
float cut(vec2 p) { vec2 m = mark(p); return max(m.y - m.x, 0.); }
void main() {
  vec2 frame = view.xy + at * view.zw, p = shoot(frame);
  float wide = 236., row = floor((p.y + 34.) / wide), y = p.y + 34. - row * wide, x = p.x + hash(vec2(row, 3.)) * 2600., len = 2300., n = floor(x / len);
  float r = hash(vec2(n + 7., row + 2.)); x -= n * len;
  vec2 q = vec2(x + r * 3000., y + r * 900.), h = hash2(vec2(row + 2., n + 11.)), knot = vec2((.15 + .7 * h.x) * len, (.2 + .6 * h.y) * wide), k = (vec2(x, y) - knot) * vec2(.42, 1.);
  // A board is a slice along a log: rings around a heart that lies a little below the cut and not quite level with it
  float kd = length(k), knotty = step(.62, r), wander = noise(q * vec2(.0016, .004)) * 46. + noise(q * vec2(.006, .013)) * 11.;
  float ring = length(vec2(y - wide * (h.y * 1.7 - .35) + wander - 28., 34. + 150. * h.x + x * (.03 + .045 * r) * (h.x > .5 ? 1. : -1.) + 170. * step(h.x, .5))) / 9.5 + knotty * 5. * exp(-kd / 30.);
  float year = floor(ring), part = ring - year, late = smoothstep(.12, .86, part) * smoothstep(1., .93, part); // pale in spring, darker until winter, then it starts again
  float grain_ = late * (.35 + .65 * hash(vec2(year, row + n))), fine = noise(q * vec2(.005, .5)) * .45 + noise(q * vec2(.012, 1.3) + 7.) * .35 + noise(q * vec2(.04, 2.6)) * .2;
  float pores = smoothstep(.7, .88, noise(q * vec2(.035, .95) + 50.)) * (1. - .7 * late);
  vec3 wood = mix(wood1, wood2, clamp(grain_ * .42 + (fine - .5) * .5 + (hash(vec2(row, n + 4.)) - .5) * .5 + (noise(q * vec2(.0018, .012) + 90.) - .5) * .35 + .24, 0., 1.));
  wood *= 1. - .13 * pores - knotty * (.42 * exp(-kd * kd / 90.) + .12 * exp(-kd / 26.));
  float gap = min(min(y, wide - y), min(x, len - x));
  wood *= mix(.42, 1., smoothstep(.3, 2.6, gap)); wood *= 1. + .07 * smoothstep(6., 3., gap) * smoothstep(1.5, 3., gap);

  // What people wrote on it: some in pen, which skips over the grain, some cut in with a knife
  vec2 w = p + vec2(0., (fine - .5) * 1.7), m = mark(w), e = vec2(1.1, 0.);
  float deep = cut(w), pen = min(m.x, m.y) * smoothstep(.2, .46, fine + .12 * noise(p / 9.));
  vec2 wall = vec2(cut(w + e) - cut(w - e), cut(w + e.yx) - cut(w - e.yx));
  wood *= mix(vec3(1), vec3(.4, .42, .62), pen * .78) * (1. - .46 * deep * (.75 + .5 * noise(p / 6.)));

  if (pitch > 0.) p.y += base - pitch * clamp(floor((p.y + base - lamp.y) / pitch + .5), 0., last); // every page has the light where the first one has it
  vec3 to = lamp - vec3(p, 0.), normal = normalize(vec3((fine - .5) * .05 + (noise(q * .02) - .5) * .03, (grain_ - .5) * .05 + (fine - .5) * .06, 1.));
  float b = beam(p), flat_ = to.z / length(to), lit = max(dot(normal, normalize(to)), 0.) / mix(1., flat_, .55);
  float shine = pow(max(dot(normal, normalize(normalize(to) + vec3(0, 0, 1))), 0.), 46.) * gloss;
  vec3 c = wood * (fill + color * lit * b) + color * shine * b * (.6 + .8 * fine);
  c *= 1. + clamp(dot(wall, normalize(to.xy + .01)), -.42, 1.) * vec3(.62, .58, .5); // the light catches the far side of each cut
  if (bake > 0.) c = mix(c, tint * wood, shadeAt(p));
  gl_FragColor = vec4(film(c, frame), 1.);
}`;

// The moving shadows, laid over the desk and the page together. Soft, so a tiny picture is enough.
const SHADOWS = `${COMMON}
void main() { float a = shadeAt(view.xy + at * view.zw); gl_FragColor = vec4(tint * a, a); }`;

const SHEET = `${COMMON}
uniform sampler2D page, surface;
vec4 relief(vec2 p) { return texture2D(surface, clamp(p / size, 0., 1.)); }
float tall(vec2 p) { return (relief(p).a - .5) * 130.; }

float ripAt(float x) { return size.y * (.44 + .12 * hash(seed + 2.)) + (x - size.x * .5) * (hash(seed + 3.) - .5) * .3 + 40. * (cloud(vec2(x / 95., seed.x)) - .5) + 8. * (noise(vec2(x / 12., seed.y)) - .5) + 3.5 * (noise(vec2(x / 3.7, seed.y)) - .5) + 1.6 * (noise(vec2(x / 1.3, seed.x)) - .5); }

float inside(vec2 p) { // distance in from the paper's edge, negative outside
  vec2 e = min(p, size - p);
  float d = min(e.x, e.y) - (crumple * 6. + age * 3.) * noise(p / 46. + seed);
  if (age > 0.) d -= age * 9. * smoothstep(.72, .95, noise(p / 21. + seed + 4.));
  if (burnt > 0.) {
    d -= min(burnt, 1.4) * (7. + 38. * pow(cloud(p / 92. + seed), 1.6)) + 7. * noise(p / 9.);
    vec2 h = hash2(seed + 31.); float r = (16. + 30. * h.x) * burnt;
    d = min(d, length((p - size * (vec2(.2, .6) + h * vec2(.65, .3))) * vec2(1., .8 + .4 * h.y)) - r + 16. * (cloud(p / 24.) - .5) + 5. * noise(p / 6.));
  }
  if (torn > 0.) {
    float hole = length(vec2(p.x - 25., mod(p.y, 32.) - 16.)) - 5.5;
    d = min(d, min(p.x - 5. - torn * 11. * noise(vec2(3., p.y / 13.) + seed) - 3. * noise(vec2(8., p.y / 3.)), hole));
  }
  if (ear > 0.) d = min(d, (size.x - ear * (52. + 46. * hash(seed + 6.)) - p.x + p.y) * .7071);
  return d;
}
float outline(vec2 q) { // the same for a sheet that is partly squeezed into a ball, q on the desk
  if (ball <= 0.) return inside(q);
  vec2 v = q - size * .5, n = normalize(v + .01); float k = 1. + 1.5 * ball;
  return mix(inside(size * .5 + v * k) / k, 172. * (1. - .13 * noise(n * 2.6 + seed) - .06 * noise(n * 9. + seed)) - length(v), smoothstep(.25, .9, ball));
}
vec2 around(vec2 h, float k) { float a = k * 2.4; return vec2(cos(a), sin(a)) * sqrt(k + .5); }

void main() {
  vec2 frame = view.xy + at * view.zw, p = shoot(frame), mid = size * .5, desk = p;
  if (ball > 0.) p = mid + (p - mid) * (1. + 1.5 * ball);

  float ripped = 99., gapLine = 99.;
  if (rip > 0.) { // two pieces that do not quite meet
    float up = ripAt(p.x) - p.y; gapLine = abs(up);
    if (up < 0.) { vec2 h = hash2(seed + 8.) - .5; p = turn((.008 + .02 * abs(h.x)) * sign(h.x) * rip) * (p - mid) + mid - vec2(h.y * 14., 3. + 4. * abs(h.x)) * rip; ripped = p.y - ripAt(p.x); } else ripped = up;
  }
  float d = min(ball > 0. ? outline(desk) : inside(p), ripped);
  float alpha = smoothstep(0., 1.2, d);

  vec2 away = normalize(mid - lamp.xy + vec2(.1, 40.)) * (1. + ball);
  float shade = 0.;
  if (alpha < 1.) {
    vec2 s = desk - away * 15.;
    float under = outline(s - away * 14. * ball);
    shade = 1. - (1. - .5 * smoothstep(-26., 16., under)) * (1. - .34 * smoothstep(-7., 3., outline(desk - away * 3.)));
    if (rip > 0. && inside(desk) > 8.) shade *= .62; // the desk shows through the rip
  }

  // The shape of the sheet
  float folds = max(crumple, ball * 1.4);
  vec4 map = relief(p); vec2 lean = (vec2(cloud(p / 420. + seed), cloud(p / 420. + seed + 40.)) - .5) * .26 + (map.rg - .5) * 3.2 * folds;
  float crease = map.b * min(folds, 1.);
  float fy = mod(p.y + 3. * noise(p / 50.), size.y / 3.), f1 = min(fy, size.y / 3. - fy) * (fy > size.y / 6. ? -1. : 1.), f2 = p.x - mid.x - 2. * noise(p / 40.);
  if (p.y < 60. || p.y > size.y - 60.) f1 = 99.;
  float third = floor(p.y / (size.y / 3.));
  lean += fold * vec2(f2 < 0. ? -.09 : .09, (mod(third, 2.) * 2. - 1.) * .11);
  lean += fold * (vec2(0, 1) * sign(f1) * .7 * exp(-f1 * f1 / 26.) + vec2(1, 0) * sign(f2) * .6 * exp(-f2 * f2 / 22.)); // the paper stands up along a fold
  float worn = fold * (exp(-f1 * f1 / 2.2) + exp(-f2 * f2 / 2.2)) * (.55 + .7 * noise(p / 5.));
  lean += (vec2(noise(p * .9), noise(p * .9 + 30.)) - .5) * .075;
  if (rain > 0.) lean += rain * .34 * (vec2(cloud(p / 34. + seed), cloud(p / 34. + seed + 12.)) - .5);
  if (ball > 0.) lean -= (desk - mid) / 172. * .8 * ball;

  // The page itself
  vec2 uv = clamp(p + (map.rg - .5) * folds * (9. + 150. * ball * ball), vec2(1), size - 1.) / size;
  vec3 paper = texture2D(page, uv).rgb;
  if (soft > 0.) { // one side is a little out of focus, and a rushed hand shakes
    vec2 h = hash2(seed + 33.) - .5, dir = normalize(h.yx + .01);
    float out_ = soft * (.35 + 1.35 * smoothstep(.1, .85, dot((p - mid) / size.y, normalize(h)) + .35));
    vec3 sum = vec3(0);
    for (int k = 0; k < 14; k++) sum += texture2D(page, uv + (around(h, float(k)) * .27 * out_ + dir * (float(k) - 6.5) * .26 * shake) / size).rgb;
    paper = sum / 14.;
  }
  if (plain == 0.) paper *= .955 + .05 * noise(p * vec2(.35, .8)) + .03 * noise(p * vec2(1.7, .5));
  float ring = 0.;
  if (rain > 0.) { // drops lift the ink, and it runs down the page
    float wet = 0., run = 0.;
    for (int k = 0; k < 2; k++) {
      float s = k == 0 ? 128. : 58.; vec2 c = floor(p / s);
      for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
        vec2 g = c + vec2(x, y), h = hash2(g + seed + float(k) * 9.), o = (g + .2 + h * .6) * s;
        if (hash(g + seed + 3.) > (k == 0 ? .34 : .16) + .14 * rain) continue;
        float r = s * (.13 + .24 * h.y), l = length(p - o) + r * .5 * (cloud(p / 19. + g) - .5) - r;
        wet = max(wet, smoothstep(2., -7., l)); ring = max(ring, exp(-l * l / 4.) * (.12 + .5 * noise(p / 17.)));
        lean += rain * .16 * normalize(p - o + .01) * exp(-l * l / 40.) * (h.y + .3); // the paper swells under each drop
        if (k == 0 && h.x > .55) { float t = (p.y - o.y) / (r * 3.4), w = r * .2 * (1. - t * .5) + 2. * noise(p / 13.), e = abs(p.x - o.x - 5. * sin(p.y / 31.)) - w; if (t > 0. && t < 1.) { run = max(run, smoothstep(2., -3., e) * (1. - t * t)); ring = max(ring, exp(-e * e / 3.) * .6 * (1. - t)); } }
      }
    }
    vec3 blur = vec3(0), drip = vec3(0);
    for (int k = 0; k < 16; k++) { blur += texture2D(page, uv + around(uv, float(k)) * 2.3 / size).rgb; drip += texture2D(page, uv - vec2(sin(float(k)) * 2., float(k) * 5.) / size).rgb; }
    vec3 dry = texture2D(page, vec2(.985, .012)).rgb;
    blur = max(dry - (dry - blur / 16.) * 2., 0.); drip = max(dry - (dry - drip / 16.) * 1.9, 0.);
    paper = mix(paper, mix(blur, paper, .3) * vec3(.972, .975, .985), wet);
    paper = mix(paper, min(paper, drip) * vec3(.972, .975, .985), run * .85);
  }
  paper *= 1. - ring * min(rain, 1.2) * vec3(.15, .13, .08);

  if (coffee > 0.) {
    vec3 brown = vec3(.4, .64, .9);
    for (int k = 0; k < 2; k++) {
      vec2 h = hash2(seed + float(k) * 13.), c = size * (k == 0 ? vec2(.5 + .4 * h.x, .16 + .32 * h.y) : vec2(.12 + .7 * h.x, .6 + .33 * h.y));
      vec2 v = p - c; float t = atan(v.y, v.x), l = length(v) + 5. * cloud(p / 26.) + 1.4 * noise(p / 4.), R = k == 0 ? 82. : 79.;
      float rim = exp(-pow((l - R) / 1.7, 2.)) * .9 + .5 * exp(-pow((l - R + 5.) / 5., 2.)) + .3 * smoothstep(R + 9., R, l) * smoothstep(R - 14., R - 3., l);
      rim *= smoothstep(.12, .6, noise(vec2(cos(t), sin(t)) * 1.5 + seed + float(k))) * (k == 0 ? 1. : .55);
      float pool = k == 0 ? .2 * smoothstep(R, R - 9., l) * (.4 + cloud(p / 50.)) : 0., tail = 0.;
      if (k == 0) { float dy = v.y - R + 4., e = abs(v.x - 18. - 4. * sin(p.y / 23.)) - 5. * (1. - dy / 190.); tail = step(0., dy) * step(dy, 170.) * (smoothstep(1.5, -2., e) * .3 + exp(-e * e / 2.) * .4); }
      paper *= 1. - min(coffee, 1.3) * clamp(rim * .62 + pool + tail, 0., .8) * brown;
    }
    for (int k = 0; k < 12; k++) {
      vec2 h = hash2(seed + float(k) * 3.1 + 50.); float r = 1.2 + 9. * h.x * h.y, l = length((p - size * (vec2(.3, .08) + h * vec2(.65, .6))) * vec2(1., .86)) + noise(p / 4.) * 2.;
      paper *= 1. - min(coffee, 1.3) * .5 * (smoothstep(r, r - 2., l) * .55 + exp(-pow(l - r, 2.) / 1.6) * .6) * brown;
    }
  }
  if (cat > 0.) { // it walked straight across, as they do
    vec2 h = hash2(seed + 77.), from = vec2(size.x * (.08 + .3 * h.x), size.y * 1.02), way = normalize(vec2(.38 + .35 * h.y, -1.));
    for (int k = 0; k < 11; k++) {
      float s = float(k), side = mod(s, 2.) * 2. - 1.; if (s > cat * 11. - .5) break; vec2 j = hash2(seed + s * 5. + 9.) - .5;
      vec2 c = from + way * (s * 112. + j.x * 22.) + vec2(-way.y, way.x) * (side * 31. + j.y * 14.) + vec2(40. * sin(s * .5 + h.x * 6.), 0.);
      vec2 v = p - c; float a = atan(way.x, -way.y) + j.x * .5; v = vec2(v.x * cos(a) + v.y * sin(a), -v.x * sin(a) + v.y * cos(a)) / 1.12;
      float m = length((v - vec2(0., 7.)) * vec2(1., 1.2)) - 12.5 + 2.6 * smoothstep(5., 0., abs(v.x)) * smoothstep(4., 16., v.y);
      m = min(m, min(length((v - vec2(-15.5, -7.)) * vec2(1.25, 1.)) - 6.3, length((v - vec2(15.5, -7.)) * vec2(1.25, 1.)) - 6.3));
      m = min(m, min(length((v - vec2(-6., -17.)) * vec2(1.25, 1.)) - 6.8, length((v - vec2(6., -17.)) * vec2(1.25, 1.)) - 6.8));
      float inky = smoothstep(1.2, -1.2, m + 1.6 * (noise(p / 3.) - .5)) * (.35 + .75 * cloud(p / 9.)) * (.95 - s * .05) + .25 * exp(-m * m / 1.5);
      paper *= 1. - clamp(inky, 0., .9) * vec3(.55, .62, .68);
    }
  }
  if (age > 0.) {
    vec2 e = min(p, size - p); float rim = exp(-max(min(e.x, e.y), 0.) / 60.);
    paper *= mix(vec3(1), vec3(.92, .8, .57), min(age, 1.3) * (.5 + .55 * cloud(p / 130. + seed) + rim * .75));
    paper *= 1. - age * .34 * smoothstep(.64, .78, cloud(p / 9. + seed)) * smoothstep(.45, .75, noise(p / 90. + seed)) * vec3(.4, .7, 1.);
    float tide = cloud(p / 170. + seed + 14.); // an old water line
    paper *= 1. - age * .22 * exp(-pow((tide - .62) / .012, 2.)) * vec3(.5, .75, 1.) - age * .05 * step(.62, tide);
  }
  if (torn > 0.) paper = mix(paper, vec3(.99), .8 * smoothstep(7., 1., p.x - 8. - torn * 11. * noise(vec2(3., p.y / 13.) + seed)) * noise(p / 2.));
  paper = mix(paper, paper * .8 + .185, clamp(worn + crease * .55, 0., 1.));
  if (rip > 0.) { // bare fibres, and the thin step where the top layer peeled away
    float peel = ripped - 3. - 13. * pow(cloud(p / 19. + seed), 1.5) - 3. * noise(p / 3.);
    paper = mix(paper, vec3(1., .995, .98) * (.93 + .09 * noise(p / 1.8)), smoothstep(1., -.6, peel)) * (1. - .2 * exp(-pow((peel - 1.) / 1.1, 2.)));
  }
  if (burnt > 0.) {
    paper *= mix(vec3(1), vec3(.42, .22, .08), exp(-max(d - 6., 0.) / 17.));
    paper = mix(paper, vec3(.045, .032, .028), smoothstep(13., 3., d + 7. * noise(p / 7.)));
  }
  float flap = 0.;
  if (ear > 0.) { // the folded-over corner shows the back of the page
    float s = ear * (52. + 46. * hash(seed + 6.)), line = size.x - s; vec2 m = vec2(p.y + line, p.x - line);
    float in_ = min(size.x - m.x, m.y); flap = smoothstep(-.6, .6, min(in_, d));
    float under = smoothstep(-13., 2., in_ - 3.) * (1. - flap) * step(p.x, size.x) * smoothstep(-2., 2., d);
    paper *= 1. - .42 * under;
    paper = mix(paper, texture2D(page, vec2(.985, .012)).rgb * (.86 + .1 * noise(p / 60.) + .06 * smoothstep(0., 30., d)), flap);
    lean = mix(lean, vec2(.16, -.16), flap);
  }

  // The light, and the shadows the creases throw
  vec3 to = lamp - vec3(p, 0.), normal = normalize(vec3(-lean, 1.));
  float flat_ = to.z / length(to), lit = max(dot(normal, normalize(to)), 0.) / mix(1., flat_, .55), b = beam(p);
  if (folds > .05) {
    float h0 = tall(p) * folds, block = 0., climb = to.z / max(length(to.xy), 1.), hollow = 0.; vec2 dir = to.xy / max(length(to.xy), 1.);
    for (int k = 1; k <= 10; k++) { float t = float(k * k) * .95 + hash(frame) * float(k); block = max(block, (tall(p + dir * t) * folds - h0 - climb * t) / (2. + t * .22)); }
    for (int k = 0; k < 6; k++) hollow += tall(p + around(p, float(k) + 2.) * 7.) * folds - h0;
    lit *= 1. - .42 * clamp(block, 0., 1.);
    lit *= 1. - clamp(hollow / 6. * .045, -.12, .34);
  }
  lit *= 1. - .16 * crease;
  float dark = bake > 0. ? shadeAt(p) : 0.;
  vec3 glow = fill * (1. - .22 * min(length(lean), 1.) * min(folds, 1.)) + color * lit * b;
  vec3 c = paper * glow * (1. + .22 * ball);
  c = mix(c, 1. - exp(-c * 1.9), smoothstep(.75, 1.4, max(c.r, max(c.g, c.b))));
  c = mix(c, tint * paper, dark);
  if (nib.z > 0.) { // fresh ink is darker, and shines until it dries
    vec2 n = p - nib.xy; float wet = nib.z * exp(-dot(n * vec2(.6, 1.6), n * vec2(.6, 1.6)) / 5200.) * smoothstep(.72, .3, dot(paper, vec3(.33)));
    c = c * (1. - .4 * wet) + color * b * wet * .3 * smoothstep(.45, .8, noise(p / 2.2));
  }
  if (burnt > 0.) c += vec3(1., .33, .06) * exp(-pow((d - 1.6) / 1.5, 2.)) * smoothstep(.5, .85, noise(p / 13. + seed)) * .8 * (1. - min(fill.g * 1.7, .85));

  float gapA = 0.;
  if (rip > 0. && ball == 0.) for (int k = 0; k < 3; k++) { // sticky tape
    float x = size.x * (k == 0 ? .17 : k == 1 ? .5 : .84); vec2 h = hash2(seed + float(k) + 60.) - .5, v = turn(h.x * .5 + 1.57) * (desk - vec2(x + h.y * 40., ripAt(x) + 3.));
    float saw = abs(fract(v.y / 5.) - .5) * 4., e = min(62. - saw - abs(v.x), 21. - abs(v.y)), on = smoothstep(0., 1.2, e);
    float bubble = smoothstep(.55, .75, cloud(v / 13. + seed + float(k)));
    vec3 tape = mix(c, vec3(.93, .87, .68) * (fill + color * b), .3 + .1 * bubble) + color * b * (.1 * smoothstep(9., 0., abs(v.y + 6.)) + .05 * bubble);
    tape *= 1. - .16 * exp(-e * e / 2.);
    c = mix(c, tape, on); gapA = max(gapA, on * .55);
  }

  if (plain > 0.) c = paper * (1. - .3 * clamp(1. - lit, 0., 1.) * min(folds, 1.) - .1 * worn - .1 * crease);
  if (scan > 0.) { // scanner apps push the paper to white, and leave grey smudges where the shadows were
    float l = dot(glow, vec3(.33)) * (1. - dark), smudge = smoothstep(.9, .25, l) * .27 + crease * .12 + worn * .06;
    vec3 f = pow(paper, vec3(1.25)) * 1.13;
    c = clamp((mix(vec3(dot(f, vec3(.33))), f, 1.25) - .16) * 1.2, 0., 1.) - smudge * (.7 + .6 * cloud(p / 30.));
  }
  if (copy > 0.) { // toner: hard black, grey streaks, dust, and the lid left a dark edge
    float l = dot(paper, vec3(.33)) * (1. - .35 * crease - .5 * (1. - min(lit, 1.)));
    l = smoothstep(.34, .8, l + (hash(floor(frame * 2.2)) - .5) * .12);
    l -= .035 * smoothstep(.6, .8, noise(vec2(frame.x / 5., seed.x))) + .1 * cloud(p / 160.);
    l -= .5 * step(.9992, hash(floor(frame / 1.7) + seed));
    l *= 1. - .8 * exp(-max(d, 0.) / 2.5) * (.4 + noise(p / 24.));
    c = vec3(l * .96 + .02);
  }
  alpha = max(alpha, gapA);
  gl_FragColor = vec4(film(c, frame) * alpha, alpha + (1. - alpha) * shade);
}`;

// ---------- the graphics card ----------

const VERTEX = 'attribute vec2 a; varying vec2 at; void main() { at = vec2(a.x, 1. - a.y); gl_Position = vec4(a * 2. - 1., 0, 1); }';
const restored = [];
export const onRestore = fn => restored.push(fn);

function painter(sources, canvas = document.createElement('canvas')) { // a canvas and the shaders that draw on it
  const me = { canvas, gl: null };
  const start = () => {
    const gl = me.gl = canvas.getContext('webgl', { premultipliedAlpha: true, preserveDrawingBuffer: true, antialias: false });
    if (!gl) return;
    me.made = new Map(); // creases, by seed
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 2, 0, 0, 2]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    me.programs = sources.map(source => {
      const program = gl.createProgram();
      for (const [type, text] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, source]]) {
        const s = gl.createShader(type);
        gl.shaderSource(s, text);
        gl.compileShader(s);
        gl.attachShader(program, s);
        if (!gl.getShaderParameter(s, gl.COMPILE_STATUS) && !gl.isContextLost()) console.error(gl.getShaderInfoLog(s));
      }
      gl.bindAttribLocation(program, 0, 'a');
      gl.linkProgram(program);
      if (!gl.getProgramParameter(program, gl.LINK_STATUS)) me.gl = null;
      return { program, spots: {} };
    });
  };
  me.ok = () => me.gl && !me.gl.isContextLost();
  me.draw = (which, w, h, values) => {
    const { gl } = me, { program, spots } = me.programs[which];
    gl.useProgram(program);
    gl.viewport(0, 0, w, h);
    for (const [name, v] of Object.entries(values)) {
      const spot = spots[name] ??= gl.getUniformLocation(program, name) ?? 'unused';
      if (spot !== 'unused') Array.isArray(v) ? gl[`uniform${v.length}f`](spot, ...v) : gl.uniform1f(spot, v);
    }
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  };
  me.fit = (w, h) => { if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; } };
  start();
  canvas.addEventListener('webglcontextlost', e => e.preventDefault());
  canvas.addEventListener('webglcontextrestored', () => { start(); restored.forEach(fn => fn()); });
  return me;
}
const sheet = painter([SHEET, SURFACE]), table = painter([DESK]);

function texture(gl, w, h, pixels) {
  const t = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, t);
  for (const k of ['WRAP_S', 'WRAP_T']) gl.texParameteri(gl.TEXTURE_2D, gl[`TEXTURE_${k}`], gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  if (w) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
  return t;
}
function creases(values, seed) { // every page is crumpled its own way; the last few are remembered
  const { gl, made } = sheet;
  if (!made.has(seed)) {
    const w = 1112, h = Math.round(w * PAGE.h / PAGE.w), t = texture(gl, w, h), frame = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, frame);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, null); gl.activeTexture(gl.TEXTURE0); // never read what is being drawn
    sheet.draw(1, w, h, values);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.deleteFramebuffer(frame);
    made.set(seed, t);
    if (made.size > 12) { const [old, tex] = made.entries().next().value; gl.deleteTexture(tex); made.delete(old); }
  }
  return made.get(seed);
}

/** Hands a flat page (a canvas) to the graphics card. Pass the old texture to reuse it. */
export function upload(flat, old) {
  const { gl } = sheet;
  if (!sheet.ok()) return flat;
  const t = old ?? texture(gl);
  gl.activeTexture(gl.TEXTURE0);
  gl.bindTexture(gl.TEXTURE_2D, t);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, flat);
  return t;
}
export const forget = t => { if (sheet.gl && t instanceof WebGLTexture) sheet.gl.deleteTexture(t); };

function valuesFor({ light, lamp, conditions = {}, wear = 1, capture = 'none', seed, bake = 0, ball = 0, time = 0, pitch = 0, last = 0, base = 0, nib = [0, 0, 0], holder = 1 }, view) { // holder: how dark the shadow of the phone is
  const L = typeof light === 'string' ? LIGHTS[light] : light, x = lamp?.x ?? L.x, y = lamp?.y ?? L.y, worn = Object.entries(conditions).map(([c, amount]) => [CONDITIONS[c], amount]);
  return {
    view: [view.x, view.y, view.w, view.h], size: [PAGE.w, PAGE.h], seed: [seed % 97, seed % 89], time, bake, ball, pitch, last, base, nib,
    lamp: [x, y, L.z], shift: [(L.x - x) * 0.35, (L.y - y) * 0.35], color: L.color, fill: L.fill, tint: L.tint, reach: L.reach, wood1: L.wood[0], wood2: L.wood[1],
    ...Object.fromEntries(WEAR.map(k => [k, Math.max(0, ...worn.map(([c, amount]) => (c[k] ?? 0) * amount)) * wear])),
    ...Object.fromEntries(SHOT.map(k => [k, (CAPTURES[capture][k] ?? 0) * (k === 'shadow' ? holder : 1)])),
    ...Object.fromEntries(ROOM.map(k => [k, L[k] ?? 0])),
  };
}
function show(target, from, w, h) {
  if (target.width !== w || target.height !== h) { target.width = w; target.height = h; }
  const out = target.getContext('2d');
  out.clearRect(0, 0, w, h);
  if (from) out.drawImage(from, 0, 0);
  return out;
}

/** Draws the lit page into target. view: { x, y, w, h } in page units. Without WebGL the page is simply flat. */
export function shine(target, page, scene, view, scale) {
  const w = Math.round(view.w * scale), h = Math.round(view.h * scale), { gl } = sheet;
  if (!sheet.ok()) {
    if (page instanceof HTMLCanvasElement) show(target, null, w, h).drawImage(page, -view.x * scale, -view.y * scale, PAGE.w * scale, PAGE.h * scale);
    return;
  }
  const values = valuesFor(scene, view), relief = creases(values, scene.seed);
  sheet.fit(w, h);
  gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, relief);
  gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, page);
  gl.useProgram(sheet.programs[0].program);
  gl.uniform1i(gl.getUniformLocation(sheet.programs[0].program, 'surface'), 1);
  sheet.draw(0, w, h, values);
  show(target, sheet.canvas, w, h);
}

/** Cuts a picture into the wood: 1024 x 512 for one cell. Black is carved, white is pen. */
export function carve(strip, column, row) {
  if (!table.ok()) return;
  blank();
  const { gl } = table;
  gl.texSubImage2D(gl.TEXTURE_2D, 0, column * 1024, row * 512, gl.LUMINANCE_ALPHA, gl.UNSIGNED_BYTE, strip);
}
function blank() { // wood nobody has written on yet. The desk has only this one texture, so it stays bound
  const { gl, made } = table, kind = gl.LUMINANCE_ALPHA;
  if (made.has('marks')) return;
  made.set('marks', texture(gl));
  for (const k of ['WRAP_S', 'WRAP_T']) gl.texParameteri(gl.TEXTURE_2D, gl[`TEXTURE_${k}`], gl.REPEAT);
  gl.texImage2D(gl.TEXTURE_2D, 0, kind, 4096, 2048, 0, kind, gl.UNSIGNED_BYTE, null);
}

/** Draws the desk. Returns false without WebGL, where the plain page colour shows instead. */
export function desk(target, scene, view, scale) {
  if (!table.ok()) return false;
  blank();
  const w = Math.round(view.w * scale), h = Math.round(view.h * scale);
  table.fit(w, h);
  table.draw(0, w, h, valuesFor(scene, view));
  show(target, table.canvas, w, h);
  return true;
}

/** Turns a canvas on the page into the layer of moving shadows. Returns draw(scene, view, width). */
export function shadows(canvas) {
  const p = painter([SHADOWS], canvas);
  return (scene, view, width) => {
    if (!p.ok()) return;
    p.fit(width, Math.round(width * view.h / view.w));
    p.draw(0, canvas.width, canvas.height, valuesFor(scene, view));
  };
}
