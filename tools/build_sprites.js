// 元キャラのドット絵(nasubatake-asset)を土台に、進化形と農園の小物を img/ へ書き出す。
// 使い方: node tools/build_sprites.js [nasubatake-asset のフォルダ]
const path = require('path'), fs = require('fs');
const ASSET = path.resolve(process.argv[2] || path.join(__dirname, '../../nasubatake-asset'));
const OUT = path.join(__dirname, '../img');
const { readPng, writePng } = require(path.join(ASSET, 'tools/png.js'));

const rgb = h => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
function hsv(r, g, b) {
  r /= 255; g /= 255; b /= 255;
  const M = Math.max(r, g, b), m = Math.min(r, g, b), d = M - m;
  let h = 0;
  if (d) h = M === r ? ((g - b) / d + 6) % 6 : M === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [h * 60, M ? d / M : 0, M];
}
let seed = 1;
const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;

// 座標は「元の64×64の絵の座標」。まわりに余白(左右16・上30・下2)を足した96×96に描く
class Layer {
  constructor(w = 96, h = 96, ox = 16, oy = 30) { Object.assign(this, { w, h, ox, oy, d: new Array(w * h).fill(null) }); }
  get(x, y) { x += this.ox; y += this.oy; return x < 0 || y < 0 || x >= this.w || y >= this.h ? null : this.d[y * this.w + x]; }
  set(x, y, c) { x = Math.round(x) + this.ox; y = Math.round(y) + this.oy; if (x >= 0 && y >= 0 && x < this.w && y < this.h) this.d[y * this.w + x] = c; return this; }
  each(f) { for (let y = 0; y < this.h; y++) for (let x = 0; x < this.w; x++) f(x - this.ox, y - this.oy, this.d[y * this.w + x]); return this; }
  rect(x, y, w, h, c) { for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) this.set(x + i, y + j, c); return this; }
  ell(cx, cy, rx, ry, c) { return this.each((x, y) => { if (((x - cx) / (rx + .3)) ** 2 + ((y - cy) / (ry + .3)) ** 2 <= 1) this.set(x, y, typeof c === 'function' ? c(x, y) : c); }); }
  ring(cx, cy, r, w, c) { return this.each((x, y) => { const q = Math.hypot(x - cx, y - cy); if (q <= r && q > r - w) this.set(x, y, c); }); }
  line(x0, y0, x1, y1, c, t = 1) { const n = Math.ceil(Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0))) || 1; for (let i = 0; i <= n; i++) this.rect(Math.round(x0 + (x1 - x0) * i / n - (t - 1) / 2), Math.round(y0 + (y1 - y0) * i / n - (t - 1) / 2), t, t, c); return this; }
  poly(p, c) {
    return this.each((x, y) => { let k = false; for (let i = 0, j = p.length - 1; i < p.length; j = i++) { const [a, b] = p[i], [e, f] = p[j]; if ((b > y) !== (f > y) && x < (e - a) * (y - b) / (f - b) + a) k = !k; } if (k) this.set(x, y, typeof c === 'function' ? c(x, y) : c); });
  }
  art(x, y, rows, pal) { rows.forEach((r, j) => [...r].forEach((k, i) => { if (pal[k]) this.set(x + i, y + j, pal[k]); })); return this; }
  outline(c = '#0b0716') { const o = []; this.each((x, y, v) => { if (!v && (this.get(x - 1, y) || this.get(x + 1, y) || this.get(x, y - 1) || this.get(x, y + 1))) o.push([x, y]); }); o.forEach(([x, y]) => this.set(x, y, c)); return this; }
  put(l) { l.each((x, y, v) => { if (v) this.set(x, y, v); }); return this; }
  map(f) { return this.each((x, y, v) => { if (v) { const q = f(hsv(...rgb(v)), x, y, v); if (q) this.set(x, y, q); } }); }
  save(name) {
    const px = Buffer.alloc(this.w * this.h * 4);
    this.d.forEach((v, i) => { if (v) { const [r, g, b] = rgb(v); px[i * 4] = r; px[i * 4 + 1] = g; px[i * 4 + 2] = b; px[i * 4 + 3] = 255; } });
    writePng(path.join(OUT, name + '.png'), { w: this.w, h: this.h, px });
  }
}
const L = () => new Layer();
function base(id, pose) {
  const m = readPng(path.join(ASSET, 'characters', id, pose === 'dot64' ? 'dot64.png' : `dot64_poses/${pose}.png`)), l = L();
  for (let y = 0; y < 64; y++) for (let x = 0; x < 64; x++) { const o = (y * 64 + x) * 4; if (m.px[o + 3] > 127) l.set(x, y, '#' + m.px.subarray(o, o + 3).toString('hex')); }
  return l;
}
// 明るさ v0〜v1 を色の段に割り当てる
const ramp = (cols, v0 = .15, v1 = 1) => ([, , v]) => cols[Math.max(0, Math.min(cols.length - 1, Math.floor((v - v0) / (v1 - v0) * cols.length)))];
const inE = (x, y, e) => e && ((x - e[0]) / e[2]) ** 2 + ((y - e[1]) / e[3]) ** 2 <= 1;

// ---- 部品 ----
const burst = (l, cx, cy, r, cols, n = 12, r0 = 3) => { for (let i = 0; i < n; i++) { const a = i / n * Math.PI * 2; for (let q = r0; q <= r; q += 1) if (q > r - 2 || Math.floor(q) % 3) l.set(cx + Math.cos(a) * q, cy + Math.sin(a) * q, cols[Math.min(cols.length - 1, Math.floor(q / r * cols.length))]); if (r > 9) l.ell(cx + Math.cos(a) * r, cy + Math.sin(a) * r, .8, .8, cols[cols.length - 1]); } return l; };
const rays = (l, cx, cy, r0, r1, n, c, w = .5) => l.each((x, y) => { const q = Math.hypot(x - cx, y - cy), a = (Math.atan2(y - cy, x - cx) / Math.PI / 2 + 1) * n % 1; if (q > r0 && q < r1 && a < w) l.set(x, y, c); });
const star = (l, x, y, c, r = 2) => { l.line(x - r, y, x + r, y, c); l.line(x, y - r, x, y + r, c); return l.set(x, y, '#ffffff'); };
function aura(s, cols, r = 5, up = 9) { // 体の形に沿った炎
  const l = L(), pts = []; s.each((x, y, v) => { if (v) pts.push([x, y]); });
  l.each((x, y) => {
    let best = 99; for (const [a, b] of pts) { const dy = b - y, q = Math.hypot(x - a, dy > 0 ? dy * r / up : dy * 1.6); if (q < best) best = q; }
    const lim = r * (.55 + .45 * Math.abs(Math.sin(x * .55 + 1)));
    if (best <= lim) l.set(x, y, cols[Math.min(cols.length - 1, Math.floor(best / lim * cols.length))]);
  }); return l;
}
const crown = (cx, y, w, c = '#ffd93b', g = '#ff4d6d') => { const l = L(), h = w / 2; l.rect(cx - h, y, w + 1, 4, c); for (const k of [-h, 0, h]) l.poly([[cx + k - 3.5, y + 1], [cx + k + .5, y - 7 + Math.abs(k) / h * 2], [cx + k + 4, y + 1]], c); l.rect(cx - h, y + 3, w + 1, 1, '#c98a12'); [-h + 2, 0, h - 2].forEach(k => l.rect(cx + k, y + 1, 1, 2, g)); return l.outline(); };
const cape = (cx, y0, y1, w0, w1, c, c2) => L().poly([[cx - w0, y0], [cx + w0, y0], [cx + w1, y1 - 3], [cx + w1 * .55, y1], [cx + w1 * .2, y1 - 3], [cx - w1 * .2, y1], [cx - w1 * .6, y1 - 3], [cx - w1, y1]], x => Math.abs(x - cx) % 7 < 2 ? c2 : c).outline();
const wing = (l, x, y, d, c, c2) => { for (let i = 0; i < 5; i++) l.poly([[x, y + i * 3], [x + d * (26 - i * 3), y - 17 + i * 9], [x + d * (22 - i * 3), y - 7 + i * 8], [x, y + 6 + i * 3]], i % 2 ? c2 : c); return l; };
const horns = (cx, y, gap, h, c, c2) => { const l = L(); for (const d of [-1, 1]) { l.poly([[cx + d * gap, y + 5], [cx + d * (gap + 6), y + 4], [cx + d * (gap + 6), y - h], [cx + d * (gap + 3), y - h / 2]], c); l.line(cx + d * (gap + 5), y - h + 3, cx + d * (gap + 5), y - h / 2, c2); } return l.outline(); };
const cloud = (l, x, y, s, c, c2) => { l.ell(x, y, 6 * s, 1.6 * s, c).ell(x - 2.4 * s, y - 1.8 * s, 2 * s, 2 * s, c).ell(x + 1.2 * s, y - 2.8 * s, 2.6 * s, 2.6 * s, c).ell(x + 7 * s, y + 1, 2 * s, .6 * s, c); l.line(x - 4 * s, y + 1, x + 3 * s, y + 1, c2); return l.line(x + .4 * s, y - 2.6 * s, x + 2 * s, y - 2.6 * s, c2); };
const pad = (l, x, y) => l.art(x, y, ['.kkkkkk.', 'kwkkkrkk', 'kkkkkkkk', 'kk.kk.kk', 'k......k'], { k: '#4a4668', w: '#ffffff', r: '#ff4d6d' });
const heart = (l, x, y, c = '#ff5c8a') => l.art(x, y, ['.aa.aa.', 'awaaaaa', 'aaaaaaa', '.aaaaa.', '..aaa..', '...a...'], { a: c, w: '#ffffff' });
const ball = (x, y, r, c, band) => { const l = L().ell(x, y, r, r, c).ell(x, y, r, r * .28, band); l.ell(x - r * .4, y - r * .5, r * .16, r * .16, '#ffffff'); l.rect(x - 1, y - r - 3, 3, 3, '#c9a26a'); return l.outline(); };
function stack(...ls) { const o = L(); ls.forEach(l => o.put(l)); return o; }

const navy = (h, x, y, v, e) => h[0] > 205 && h[0] < 232 && h[1] > .7 && h[2] > .19 && !inE(x, y, e);
const isRed = h => (h[0] < 13 || h[0] > 350) && h[1] > .8 && h[2] > .3;
const GOLD = ['#6b3d08', '#a8690f', '#d99a1c', '#f7c62f', '#ffe873', '#fff8cf'];

const F = {};
// ===== 花火師 =====
F.hanabishi = [
  () => base('hanabishi', 'dot64'),
  () => { const s = base('hanabishi', 'up').map((h, x, y, v) => navy(h, x, y, v) && ramp(['#6e1024', '#a81c30', '#d23440'], .18, .5)(h)); return stack(burst(L(), 18, -8, 13, ['#fff6b0', '#ffc02e', '#ff7a1f']), s, ball(18, 5, 6, '#f0a818', '#d8262c')); },
  () => { const s = base('hanabishi', 'arts').map((h, x, y, v) => navy(h, x, y, v) && ramp(['#3b1666', '#5c279c', '#8242cc'], .18, .5)(h)); const b = L(); burst(b, 8, 2, 14, ['#ffffff', '#7be9ff', '#2f9dff']); burst(b, 58, 4, 14, ['#ffffff', '#ff9de0', '#ff3f9a']); return stack(b, s, ball(8, 32, 8, '#2b2f55', '#38c6ff')); },
  () => { const s = base('hanabishi', 'front').map((h, x, y, v) => navy(h, x, y, v) && ramp(['#17141f', '#2a2438', '#443a55'], .18, .5)(h)); const g = ball(34, 8, 27, '#23284d', '#e02a35'); burst(g, 34, 8, 25, ['#ffd23b', '#ffd23b', '#ff8a1f'], 16, 17); const f = L().rect(24, 42, 20, 3, '#ffcf30').rect(31, 41, 6, 6, '#fff0a0').outline(); return stack(g, s, f, ball(-4, 53, 7, '#7a2bbd', '#ffd23b'), ball(70, 53, 7, '#187a86', '#ffd23b')); },
  () => { const s = base('hanabishi', 'up').map((h, x, y, v) => navy(h, x, y, v) && ramp(['#d9a11e', '#ffd84a', '#fff6d0'], .18, .5)(h)); const b = L(); burst(b, 34, 14, 43, ['#ffffff', '#ffe04a', '#ff8a1f', '#ff3d5a'], 24, 8); burst(b, 34, 14, 31, ['#ffffff', '#6ff0ff', '#4f8bff'], 16, 8); burst(b, 34, 14, 21, ['#ffffff', '#ff9de8', '#d24bff'], 14, 8); return stack(b, cape(35, 26, 62, 11, 27, '#e23a3a', '#a81f35'), s, crown(37, 1, 16), ball(18, 5, 8, '#e02a35', '#ffe04a')); },
];
// ===== タモリくらぶ =====
F.tamori = [
  () => base('tamori-club', 'dot64'),
  () => { const e = [36, 18, 15, 13], s = base('tamori-club', 'up').map((h, x, y) => isRed(h) && !inE(x, y, e) && ramp(['#a35a08', '#e08a14', '#ffb52e'], .35, .95)(h)); const o = L(); heart(o, 3, -2); heart(o, 53, -6); heart(o, 58, 14, '#ff8fb0'); heart(o, 0, 30, '#ff8fb0'); return stack(o.outline(), s); },
  () => { const s = base('tamori-club', 'dot64'); return stack(aura(s, ['#fff2a0', '#ffb01f', '#f4501e', '#a81626'], 7, 15), s, horns(33, 10, 5, 7, '#ffe9c0', '#ffffff')); },
  () => { const e = [36, 21, 15, 13], s = base('tamori-club', 'arts').map((h, x, y) => (isRed(h) && !inE(x, y, e) && ramp(['#2a1145', '#47207a', '#6b38b0'], .35, .95)(h)) || (h[0] > 15 && h[0] < 32 && h[1] > .3 && h[2] > .7 && (h[2] > .9 ? '#ff7a5c' : '#d9443c'))); const o = L(); pad(o, -10, 6); pad(o, 4, -12); pad(o, 60, -10); pad(o, 68, 16); return stack(aura(s, ['#ffd0ff', '#d264ff', '#7a2be0', '#35127a'], 8, 16), s, horns(36, 9, 6, 14, '#ffcf30', '#fff2a0'), o.outline()); },
  () => { const s = base('tamori-club', 'front').map((h, x, y, v) => h[2] < .1 ? '#4a2a08' : h[2] < .22 && y < 22 ? '#2f55b8' : h[1] < .1 && h[2] > .9 ? null : GOLD[Math.min(5, Math.floor((h[2] * .55 + (1 - h[1]) * .55) * 6))]);
    const b = L(); rays(b, 31, 18, 25, 38, 24, '#ffb52e'); b.ring(31, 18, 27, 3, '#ffe873'); b.ring(31, 18, 23, 1, '#ff8a1f');
    const lotus = L(); for (const [x, c] of [[4, '#ff8fc0'], [58, '#ff8fc0'], [13, '#ff6aa8'], [49, '#ff6aa8'], [22, '#ff9fca'], [40, '#ff9fca'], [31, '#ffc2dd']]) lotus.poly([[x - 7, 57], [x, 49], [x + 7, 57], [x + 4, 64], [x - 4, 64]], c).line(x, 53, x, 60, '#ffe3f0'); lotus.outline('#6b1440');
    const curls = L(); for (let y = 7; y < 15; y += 3) for (let x = 20 + (y % 2) * 2; x < 45; x += 4) if (s.get(x, y) === '#2f55b8') curls.rect(x, y, 2, 2, '#6f97ff'); curls.ell(31, 4, 5, 3, '#2f55b8').outline('#4a2a08').rect(31, 17, 2, 2, '#ff4d4d');
    return stack(b.outline('#8a4a08'), s, curls, lotus); },
];
// ===== いこあん =====
const bubble = (x, y, w, c = '#ffffff') => { const l = L().rect(x + 1, y, w - 2, 9, c).rect(x, y + 1, w, 7, c).outline(); for (let j = 2; j < 8; j += 2) l.rect(x + 2, y + j, w - 4 - (j === 6 ? 4 : 0), 1, '#6a6f8c'); return l; };
const isLens = h => h[0] > 180 && h[0] < 205 && h[1] > .1 && h[2] > .9;
F.ikoan = [
  () => base('ikoan', 'dot64'),
  () => { const s = base('ikoan', 'dot64').map((h, x, y, v) => navy(h, x, y, v) && y > 24 && '#0f8a78'); return stack(s, bubble(48, -4, 22), bubble(52, 9, 24), bubble(-13, 2, 24), bubble(-10, 15, 20), bubble(6, -14, 28)); },
  () => { const s = base('ikoan', 'front').map((h, x, y, v) => (navy(h, x, y, v) && y > 24 && '#c22747') || (isLens(h) && '#ff7ad0')); const p = L().ring(34, 13, 18, 3, '#ff3f7a'); p.each((x, y) => { if (y > 13) p.set(x, y, null); }); p.rect(15, 12, 6, 10, '#ff3f7a').rect(47, 12, 6, 10, '#ff3f7a').rect(16, 13, 1, 7, '#ffc0d8').rect(48, 13, 1, 7, '#ffc0d8').outline(); const m = L().ell(34, 37, 4, 4, '#ffd23b').outline(); star(m, 34, 37, '#fff6b0', 2); const o = L(); star(o, 6, 10, '#ffd93b', 3); star(o, 62, 4, '#ffd93b', 3); star(o, 60, 34, '#ffd93b', 2); star(o, 8, 40, '#ffd93b', 2); return stack(o, s, p, m); },
  () => { const s = base('ikoan', 'cast').map((h, x, y, v) => { if (isLens(h)) return '#ff4fd8'; if (y > 24 && navy(h, x, y, v)) return '#1a1440'; if (y > 24 && h[1] < .12 && h[2] > .85 && y < 47) return '#35f2e4'; if (h[0] > 28 && h[0] < 42 && h[1] > .35 && h[2] > .55) return h[2] > .8 ? '#4a4a80' : '#32325c'; if (y < 24 && h[2] > .12 && h[2] < .27) return '#3a2f8f'; }); const p = (x, y, w, h, k) => { const l = L().rect(x, y, w, h, '#0d3350'); for (let j = 2; j < h - 1; j += 2) l.rect(x + 2, y + j, 3 + (j * 5 + k) % (w - 6), 1, j % 4 ? '#35f2e4' : '#ff4fd8'); return l.outline('#35f2e4'); }; const o = stack(p(-12, 0, 20, 13, 1), p(-13, 20, 17, 11, 4), p(58, 2, 19, 14, 2), p(62, 22, 15, 14, 7), p(20, -20, 26, 14, 3)); const r = L(); r.ell(32, 61, 34, 5, '#35f2e4').ell(32, 61, 31, 3.6, '#1a1440'); return stack(r, o, aura(s, ['#35f2e4', '#1c7bd8'], 2, 3), s); },
  () => { const s = base('ikoan', 'up').map((h, x, y, v) => (y > 24 || x > 42) && navy(h, x, y, v) ? '#f2a91c' : isLens(h) ? '#ffe04a' : null); const b = L(); rays(b, 38, 4, 21, 34, 16, '#ff9a2e', .45); b.ell(38, 4, 21, 21, '#ffb52e').ell(38, 4, 17, 17, '#ffe04a'); const w = L(); wing(w, 26, 34, -1, '#ffffff', '#cfe3ff'); wing(w, 38, 34, 1, '#ffffff', '#cfe3ff'); return stack(b.outline('#c04a12'), w.outline('#33407a'), s, crown(31, 3, 14)); },
];
// ===== さるにき =====
const furOf = h => h[0] > 12 && h[0] < 32 && h[1] > .6 && h[2] > .3;
const banana = (l, x, y, d = 1) => { for (let i = 0; i < 9; i++) l.rect(x + d * i, y + Math.round(Math.sin(i / 8 * Math.PI) * 4), 2, 3, i < 1 || i > 7 ? '#7a5210' : '#ffe03b'); return l; };
F.saruniki = [
  () => base('saruniki', 'dot64'),
  () => { const e = [32, 20, 14, 13], s = base('saruniki', 'front').map((h, x, y) => isRed(h) && y > 27 && !inE(x, y, e) && ramp(['#125c33', '#1f8a48', '#37b862'], .4, .9)(h)); const b = L(); banana(b, 22, 1); banana(b, 28, -3); banana(b, 34, 1); b.outline(); const o = L(); banana(o, -8, 44); banana(o, 60, 42); return stack(o.outline(), s, b); },
  () => { const e = [28, 21, 12, 12], s = base('saruniki', 'up').map((h, x, y) => isRed(h) && !inE(x, y, e) && ramp(['#0f2f7a', '#1c50c0', '#3b7cf0'], .4, .9)(h)); const t = L().rect(41, -12, 12, 9, '#ffd93b').ell(47, -3, 5, 4, '#ffd93b').rect(46, 0, 3, 5, '#d99a1c').rect(42, 5, 11, 4, '#7a4a18').ring(39, -8, 4, 2, '#f7b51f').ring(55, -8, 4, 2, '#f7b51f').rect(43, -10, 2, 6, '#fff8cf').outline(); const belt = L().rect(18, 45, 20, 4, '#2a2438').ell(28, 46, 5, 4, '#ffd93b').rect(27, 45, 3, 3, '#ff4d4d').outline(); const o = L(); seed = 7; for (let i = 0; i < 34; i++) o.rect(Math.floor(rnd() * 90) - 14, Math.floor(rnd() * 60) - 26, 2, 2, ['#ff5c8a', '#ffd93b', '#5ce0ff', '#8cf07a'][i % 4]); return stack(o, s, belt, t); },
  () => { const e = [30, 23, 13, 15], s = base('saruniki', 'dot64').map((h, x, y) => furOf(h) ? ramp(['#c98a12', '#f7c62f', '#ffe873'], .3, .8)(h) : isRed(h) && !inE(x, y, e) ? ramp(['#7a2608', '#c24a10', '#f07a1c'], .35, .9)(h) : null); const k = L(); for (const [x, y, a] of [[15, 14, -7], [19, 10, -5], [24, 8, -2], [29, 7, 1], [34, 8, 3], [39, 11, 6]]) k.poly([[x - 4, y + 5], [x + a, y - 13], [x + 5, y + 5]], '#ffe04a'); return stack(aura(s, ['#ffffff', '#fff2a0', '#ffd02e', '#ff9a1f'], 8, 18), k.outline('#7a4a08'), s); },
  () => { const e = [32, 20, 14, 13], s = base('saruniki', 'front').map((h, x, y) => isRed(h) && y > 27 && !inE(x, y, e) && ramp(['#b87812', '#f2b824', '#ffe873'], .4, .9)(h)); const f = L(); for (const d of [-1, 1]) for (let i = 0; i < 40; i++) { const t = i / 39, x = 32 + d * (5 + 26 * Math.sin(t * 2.2)), y = 3 - 31 * t + 16 * t * t * t; f.rect(x, y, 3, 2, i % 8 < 4 ? '#ff4d4d' : '#ffb03b'); } const st = L().line(62, -14, 62, 60, '#d8262c', 3).rect(60, -18, 5, 8, '#ffd93b').rect(60, 54, 5, 8, '#ffd93b').outline(); const c = L(); cloud(c, 14, 61, 2.3, '#fff3d6', '#f0b860'); cloud(c, 50, 61, 2.3, '#fff3d6', '#f0b860'); cloud(c, 32, 63, 2, '#ffffff', '#f0b860'); return stack(f.outline(), cape(32, 30, 62, 15, 32, '#d02438', '#931530'), st, s, crown(32, 6, 20), c.outline('#8a5a1c')); },
];
// ===== 蒙古タンメン中本野菜抜き =====
const egg = (l, x, y) => l.ell(x, y, 5, 4, '#fff6e6').ell(x, y, 3, 2.4, '#ff9a1f').set(x - 1, y - 1, '#ffe08a');
const nori = (l, x, y) => l.poly([[x, y], [x + 9, y - 3], [x + 11, y + 14], [x + 2, y + 15]], '#1c4a34').line(x + 3, y + 1, x + 5, y + 12, '#2f7350');
const veg = (l, cx, y, w, h) => { seed = 11; for (let i = 0; i < 90; i++) { const a = rnd() * 2 - 1, t = rnd() * (1 - a * a); const c = ['#8ed84a', '#5cb338', '#d8f5a0', '#ff8a2a', '#f6f3dc'][i % 5]; l.line(cx + a * w, y - t * h, cx + a * w + rnd() * 6 - 3, y - t * h + rnd() * 3, c, 2); } return l; };
const bowlMap = (cols) => (h, x, y) => h[1] < .13 && h[2] > .85 && y > 18 && y < 50 ? cols[h[2] > .95 ? 1 : 0] : null;
F.ramen = [
  () => base('moko-tanmen-yasainuki', 'dot64'),
  () => { const s = base('moko-tanmen-yasainuki', 'front'), b = L(); nori(b, 36, 11); b.outline(); const t = L(); egg(t, 23, 24); egg(t, 34, 26); return stack(b, s, t.outline()); },
  () => { const s = base('moko-tanmen-yasainuki', 'up'), v = L(); veg(v, 31, 26, 15, 20); return stack(s, v.outline('#1e3d14')); },
  () => { const s = base('moko-tanmen-yasainuki', 'arts').map(bowlMap(['#8f1220', '#c41c2a'])), b = L(); nori(b, 8, 9); nori(b, 34, 9); b.outline(); const v = L(); veg(v, 26, 26, 14, 14); v.outline('#1e3d14'); const t = L(); egg(t, 18, 25); egg(t, 34, 25); for (const [x, d] of [[22, -1], [30, 1]]) t.poly([[x - 2, 14], [x + 3, 14], [x + d * 7, -2]], '#ff2a1a').rect(x - 1, 14, 3, 2, '#3f9a3a'); return stack(aura(stack(b, s), ['#fff2a0', '#ffb01f', '#f4501e', '#a81626'], 7, 20), b, s, v, t.outline()); },
  () => { const s = base('moko-tanmen-yasainuki', 'up').map(bowlMap(['#f0b01c', '#ffd93b'])); const b = L(); rays(b, 31, 14, 27, 42, 20, '#ff8a1f'); b.ring(31, 14, 29, 3, '#ffe873'); const d = L(); for (let i = 0; i <= 90; i++) { const t = i / 90; d.ell(31 + Math.sin(t * 8.5) * (15 - 4 * t), 27 - t * 40, 3 - t * .4, 2.6, Math.floor(i / 5) % 2 ? '#ffe04a' : '#ffc02e'); } const hx = 31 + Math.sin(8.5) * 11, hy = -14; d.ell(hx + 1, hy, 8, 6, '#ffe04a').rect(hx + 5, hy, 7, 5, '#ffe04a').rect(hx + 3, hy - 3, 3, 3, '#ffffff').rect(hx + 5, hy - 3, 1, 3, '#b01020').line(hx + 6, hy + 3, hx + 11, hy + 3, '#b01020').line(hx - 3, hy - 5, hx - 8, hy - 12, '#ff5c2a', 2).line(hx + 1, hy - 6, hx, hy - 13, '#ff5c2a', 2).line(hx + 11, hy + 1, hx + 17, hy - 4, '#ff5c2a'); const t = L(); egg(t, 21, 27); egg(t, 41, 26); return stack(b.outline('#8a3a08'), s, d.outline('#6b2a08'), t.outline(), crown(hx - 1, hy - 7, 8)); },
];
// ===== ドラパイシヘンジン =====
const isDrag = h => h[0] > 210 && h[0] < 245 && h[1] > .55 && h[2] > .25;
const isStone = h => h[1] < .22 && h[2] > .3;
const isScarf = h => h[0] > 295 && h[0] < 340 && h[1] > .5;
const menhir = (l, x, y, h, c = '#a49c9b', c2 = '#c9c2c0') => l.rect(x - 2, y - h, 6, h, c).rect(x - 1, y - h - 1, 4, 1, c).rect(x - 1, y - h + 1, 1, h - 3, c2);
F.dorapa = [
  () => base('dorapa-ishihenjin', 'dot64'),
  () => { const s = base('dorapa-ishihenjin', 'front').map(h => isDrag(h) ? ramp(['#0d5a5c', '#14898a', '#2cc4b4', '#7af0d8'], .3, 1)(h) : isScarf(h) ? '#ffb52e' : null); const b = L(); menhir(b, 6, 46, 14); menhir(b, 16, 41, 18); menhir(b, 49, 41, 18); menhir(b, 59, 46, 14); return stack(b.outline(), s); },
  () => { const s = base('dorapa-ishihenjin', 'idle').map(h => isDrag(h) ? ramp(['#6e0f1c', '#a81826', '#dc3030', '#ff7a4a'], .3, 1)(h) : isStone(h) ? ramp(['#38303f', '#584d62', '#7c6f88'], .3, .75)(h) : isScarf(h) ? '#ffe04a' : null); const c = L(); cloud(c, 4, 12, 1.4, '#ff3b3b', '#a81626'); cloud(c, 58, 8, 1.6, '#ff3b3b', '#a81626'); cloud(c, 30, 4, 1.2, '#ff3b3b', '#a81626'); cloud(c, -6, 34, 1.2, '#ff3b3b', '#a81626'); cloud(c, 72, 32, 1.1, '#ff3b3b', '#a81626'); const l = L().line(27, 40, 31, 46, '#ff9a2e').line(38, 40, 35, 45, '#ff9a2e'); return stack(c.outline('#4a0a12'), s, l); },
  () => { const s = base('dorapa-ishihenjin', 'arts').map(h => isDrag(h) ? ramp(['#38146e', '#5a24a8', '#8a48e0', '#c08aff'], .3, 1)(h) : isStone(h) ? ramp(['#2a9ac8', '#5cd6f2', '#c8f8ff'], .3, .75)(h) : null); const c = L(); for (const [x, y, w, h, a] of [[30, 26, 7, 38, 0], [18, 34, 6, 30, -8], [44, 32, 6, 32, 8], [8, 42, 5, 22, -10], [55, 42, 5, 24, 10]]) c.poly([[x - w, y], [x - w + a, y - h * .7], [x + a, y - h], [x + w + a, y - h * .7], [x + w, y]], '#6fe3ff').poly([[x - w + 2, y], [x - w + 2 + a, y - h * .7], [x + a, y - h + 2], [x - 1, y]], '#d4faff'); const o = L(); star(o, 0, 6, '#ffffff', 3); star(o, 64, 2, '#ffffff', 3); star(o, 70, 40, '#d4faff', 2); return stack(c.outline('#144a7a'), s, o); },
  () => { const s = base('dorapa-ishihenjin', 'up').map(h => isDrag(h) ? ramp(['#1a1040', '#2c1a6e', '#4a2ea8', '#a07aff'], .3, 1)(h) : isStone(h) ? ramp(['#c98a12', '#f7c62f', '#fff2b0'], .3, .75)(h) : isScarf(h) ? '#ff4d6d' : null); seed = 5; s.each((x, y, v) => { if (v && ['#2c1a6e', '#4a2ea8'].includes(v) && rnd() < .09) s.set(x, y, '#ffffff'); }); const b = L(); b.ell(32, 14, 32, 32, '#241454').ring(32, 14, 32, 2, '#ff5cc8').ring(32, 14, 28, 1, '#7ad8ff'); for (let i = 0; i < 40; i++) b.set(32 + (rnd() - .5) * 52, 14 + (rnd() - .5) * 52, ['#ffffff', '#ffe04a', '#7ad8ff'][i % 3]); b.outline(); const m = L(); for (let i = 0; i < 9; i++) { const a = Math.PI * (1 + i / 8); menhir(m, 31 + Math.cos(a) * 34, 17 + Math.sin(a) * 34, 9, '#f7c62f', '#fff8cf'); } const c = L(); cloud(c, -4, 48, 1.6, '#ff3b3b', '#a81626'); cloud(c, 68, 48, 1.6, '#ff3b3b', '#a81626'); cloud(c, 12, 62, 1.2, '#ff3b3b', '#a81626'); cloud(c, 54, 62, 1.2, '#ff3b3b', '#a81626'); return stack(b, m.outline('#6b3d08'), c.outline('#4a0a12'), s, crown(32, 18, 8)); },
];

fs.mkdirSync(OUT, { recursive: true });
for (const [id, forms] of Object.entries(F)) forms.forEach((f, i) => f().save(`${id}_${i + 1}`));

// ===== 農園の小物(48×48) =====
const S = () => new Layer(48, 48, 0, 0);
const nasu = (l, x, y, s, c, hi) => { l.ell(x, y, 6 * s, 7.5 * s, c).ell(x + 1 * s, y - 5 * s, 4 * s, 5 * s, c).ell(x - 2.6 * s, y + 1 * s, 1 * s, 3 * s, hi); l.poly([[x - 4 * s, y - 7 * s], [x + 1 * s, y - 12 * s], [x + 6 * s, y - 7 * s], [x + 4 * s, y - 4 * s], [x + 1 * s, y - 7 * s], [x - 2 * s, y - 4 * s]], '#4aa83c'); return l.line(x + 1 * s, y - 11 * s, x + 3 * s, y - 15 * s, '#2f7a2c', Math.max(2, Math.round(1.5 * s))); };
const leaf = (l, x, y, d, s = 1) => l.ell(x + d * 5 * s, y, 5 * s, 2.6 * s, '#66c447').line(x, y, x + d * 8 * s, y, '#3d8f34');
const items = {
  crop_1: () => { const l = S(); for (const [x, y] of [[16, 36], [25, 33], [32, 38], [23, 40]]) l.ell(x, y, 3, 2.2, '#e8c98a').set(x - 1, y - 1, '#fff2cf'); return l.outline(); },
  crop_2: () => { const l = S().line(24, 42, 24, 27, '#4aa83c', 2); leaf(l, 24, 27, -1, 1.1); leaf(l, 25, 25, 1, 1.1); return l.outline(); },
  crop_3: () => { const l = S().line(24, 44, 24, 14, '#4aa83c', 2); leaf(l, 24, 34, -1, 1.4); leaf(l, 25, 31, 1, 1.4); leaf(l, 24, 23, -1, 1.1); leaf(l, 25, 21, 1, 1.1); l.ell(24, 11, 5, 5, '#b06aee').ell(24, 11, 2, 2, '#ffe04a'); return l.outline(); },
  crop_4: () => nasu(S(), 23, 32, 1.25, '#5b2a9c', '#b08af0').outline(),
  crop_5: () => { const l = nasu(S(), 15, 32, 1.1, '#4a2088', '#a47aec').outline(); return l.put(nasu(S(), 32, 31, 1.3, '#6431ae', '#c09cff').outline()); },
  crop_6: () => { const l = S(); star(l, 7, 12, '#ffe04a', 3); star(l, 41, 9, '#ffe04a', 3); star(l, 42, 38, '#ffe04a', 2); return l.put(nasu(S(), 23, 31, 1.75, '#f2b01c', '#fff6b8').outline('#6b3d08')); },
  basket: () => { const l = S().poly([[7, 24], [41, 24], [37, 44], [11, 44]], (x, y) => (Math.floor(x / 4) + Math.floor(y / 4)) % 2 ? '#d99a4a' : '#b87430').rect(5, 21, 38, 5, '#e8b468').ring(24, 21, 15, 3, '#a8652a'); l.each((x, y, v) => { if (y > 26 && v === '#a8652a') l.set(x, y, '#b87430'); }); l.outline(); return l.put(S().ell(24, 33, 7, 7, '#ff5c8a').art(21, 29, ['.ww.', 'w..w', '..w.', '.w..', '....', '.w..'], { w: '#ffffff' }).outline()); },
  field: () => { const l = S().poly([[2, 30], [24, 18], [46, 30], [24, 43]], '#7a4a24'); for (let i = 0; i < 4; i++) l.line(8 + i * 5, 32 - i * 3 + 1, 27 + i * 5, 41 - i * 3, '#5c3418', 2); l.outline(); for (const [x, y] of [[13, 27], [25, 22], [35, 28], [23, 34]]) { const p = S().line(x, y, x, y - 10, '#4aa83c', 2); leaf(p, x, y - 6, -1, .8); leaf(p, x, y - 8, 1, .8); p.ell(x + 2, y - 2, 2, 3, '#6431ae'); l.put(p.outline()); } return l; },
  weed: () => { const l = S(); for (const [x, a, c] of [[14, -7, '#4a9a3a'], [19, -3, '#66b84a'], [24, 1, '#4a9a3a'], [29, 4, '#66b84a'], [34, 8, '#4a9a3a']]) l.poly([[x - 3, 43], [x + a, 23 + Math.abs(a)], [x + 3, 43]], c); return l.outline(); },
  rock: () => S().poly([[8, 42], [11, 28], [21, 20], [33, 23], [41, 34], [40, 42]], '#8c8a99').poly([[13, 30], [21, 22], [29, 24], [22, 31]], '#c4c2cf').line(28, 30, 33, 38, '#5f5d6e').outline(),
  pine: () => S().rect(21, 36, 6, 9, '#6b4020').poly([[5, 38], [24, 17], [43, 38]], '#1f5c4a').poly([[9, 27], [24, 8], [39, 27]], '#28705a').poly([[14, 16], [24, 0], [34, 16]], '#33876a').outline('#0c2a26'),
  stump: () => S().rect(12, 27, 24, 14, '#8a5428').poly([[8, 43], [13, 34], [35, 34], [41, 43]], '#8a5428').ell(24, 26, 12, 6, '#e0b070').ell(24, 26, 7, 3.4, '#c08a4a').ell(24, 26, 3, 1.4, '#e0b070').line(17, 32, 17, 39, '#623818').line(29, 33, 29, 40, '#623818').outline(),
};
for (const [n, f] of Object.entries(items)) f().save(n);
// じゅけテールナーは作者の条件どおり無加工でコピーするだけ
fs.copyFileSync(path.join(ASSET, 'characters/juke-tailner/illust.png'), path.join(OUT, 'juke.png'));
console.log('ok', Object.keys(F).length * 5, Object.keys(items).length);

if (process.argv[3]) { // 確認用の一覧
  const K = 3, C = 96 * K + 6, W = C * 5, H = C * 6, px = Buffer.alloc(W * H * 4);
  for (let i = 0; i < W * H; i++) px.set([130, 170, 130, 255], i * 4);
  Object.keys(F).forEach((id, r) => { for (let k = 0; k < 5; k++) { const m = readPng(path.join(OUT, `${id}_${k + 1}.png`)); for (let y = 0; y < 96 * K; y++) for (let x = 0; x < 96 * K; x++) { const o = ((y / K | 0) * 96 + (x / K | 0)) * 4; if (m.px[o + 3]) m.px.copy(px, ((r * C + y) * W + k * C + x) * 4, o, o + 4); } } });
  writePng(path.join(process.argv[3], 'forms.png'), { w: W, h: H, px });
  const ns = Object.keys(items), W2 = 200 * 6, H2 = 400, p2 = Buffer.alloc(W2 * H2 * 4); for (let i = 0; i < W2 * H2; i++) p2.set([130, 190, 100, 255], i * 4);
  ns.forEach((n, i) => { const m = readPng(path.join(OUT, n + '.png')); for (let y = 0; y < 192; y++) for (let x = 0; x < 192; x++) { const o = ((y >> 2) * 48 + (x >> 2)) * 4; if (m.px[o + 3]) m.px.copy(p2, (((i / 6 | 0) * 200 + y) * W2 + (i % 6) * 200 + x) * 4, o, o + 4); } });
  writePng(path.join(process.argv[3], 'items.png'), { w: W2, h: H2, px: p2 });
}
