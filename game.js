'use strict';
const $ = s => document.querySelector(s), KEY = 'nasubatake-merge-v1';
const cv = $('#cv'), cx = cv.getContext('2d'), dlg = $('#dlg');
const calm = matchMedia('(prefers-reduced-motion:reduce)').matches;
const R = Math.random, now = () => Date.now(), pick = a => a[Math.floor(R() * a.length)], fmt = n => Math.floor(n).toLocaleString('ja-JP');

// ---------- 画像 ----------
const IMG = {}, src = (k, l) => `img/${l ? k + '_' + l : k}.png`;
const load = n => { const i = new Image(); i.src = `img/${n}.png`; IMG[n] = i; };
Object.keys(LINES).forEach(k => [1, 2, 3, 4, 5].forEach(l => load(`${k}_${l}`)));
CROPS.forEach((_, i) => load('crop_' + (i + 1)));
['basket', 'field', 'weed', 'stump', 'rock', 'pine'].forEach(load);

// ---------- 状態 ----------
let S, sel = -1, drag = null, fx = [], dirty = true;
const region = i => +MAP[Math.floor(i / N)][i % N];
const open = i => S.open.includes(region(i));
const isRes = o => !!o && !!LINES[o.k], canMerge = o => !!o && (isRes(o) || o.k === 'crop'), movable = o => !!o && !OBST[o.k];
const maxL = o => o.k === 'crop' ? 6 : 5;
const same = (a, b) => canMerge(a) && canMerge(b) && a.k === b.k && a.l === b.l && a.l < maxL(a);
const idx = (x, y) => y * N + x;
const near = i => { const x = i % N, y = Math.floor(i / N), r = []; if (x) r.push(i - 1); if (x < N - 1) r.push(i + 1); if (y) r.push(i - N); if (y < N - 1) r.push(i + N); return r; };
const nameOf = o => isRes(o) ? LINES[o.k].forms[o.l - 1][0] : o.k === 'crop' ? CROPS[o.l - 1][0] : o.k === 'field' ? 'ナス畑' : o.k === 'basket' ? '住人のかご' : OBST[o.k][0];
const enMax = () => 50 + S.lv * 5, EN_MS = 12000, xpNeed = () => Math.round(30 * S.lv ** 1.5);
const lines = () => ['hanabishi', 'ramen', ...S.open.filter(r => r && REGIONS[r].line).map(r => REGIONS[r].line)];
const period = o => (o.k === 'dorapa' ? 50 : 30) * 1000;
const income = o => [3, 9, 27, 75, 200][o.l - 1] * (o.k === 'dorapa' ? 1.6 : 1);
const ready = o => isRes(o) && now() >= o.t;
const mk = (k, l) => LINES[k] ? { k, l, t: now() + period({ k }) } : { k, l };

function fresh() {
  S = { v: 1, coins: 30, xp: 0, lv: 1, en: 55, ent: now(), b: Array(N * N).fill(null), open: [0], orders: [], seen: {}, gifts: 0, mute: false, st: { tap: 0, merge: 0, order: 0, basket: 0 }, won: false };
  for (let i = 0; i < N * N; i++) { const r = region(i); if (r && R() < .42) S.b[i] = { k: pick(r < 3 ? ['weed', 'weed', 'stump'] : ['weed', 'stump', 'rock']) }; }
  const p = (x, y, o) => S.b[idx(x, y)] = o;
  p(5, 4, { k: 'field' }); p(3, 3, mk('hanabishi', 1)); p(7, 4, mk('hanabishi', 1)); p(4, 6, mk('hanabishi', 1));
  p(6, 3, { k: 'weed' }); p(7, 6, { k: 'weed' }); p(3, 5, { k: 'basket' }); p(6, 6, { k: 'basket' });
  S.seen.hanabishi_1 = 1;
  S.orders = [{ who: 'ramen_1', need: [{ l: 3, n: 1 }], coins: 40, xp: 10, gift: 1 }, newOrder(), newOrder()];
}
function save() { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) { } }
function loadSave() {
  try { const d = JSON.parse(localStorage.getItem(KEY)); if (d && d.v === 1 && d.b.length === N * N) { S = d; return; } } catch (e) { }
  fresh();
}

// ---------- 音 ----------
let ac;
function beep(seq, type = 'triangle', vol = .07) {
  if (S.mute) return;
  try { ac = ac || new AudioContext(); if (ac.state === 'suspended') ac.resume(); seq.forEach(([f, t, d]) => { const o = ac.createOscillator(), g = ac.createGain(); o.type = type; o.frequency.value = f; g.gain.setValueAtTime(vol, ac.currentTime + t); g.gain.exponentialRampToValueAtTime(.0001, ac.currentTime + t + d); o.connect(g).connect(ac.destination); o.start(ac.currentTime + t); o.stop(ac.currentTime + t + d); }); } catch (e) { }
}
const snd = { pop: () => beep([[520, 0, .1]]), coin: () => beep([[880, 0, .08], [1320, .06, .14]], 'square', .03), merge: l => beep([0, 4, 7, 12].map((n, i) => [262 * 2 ** ((n + l * 2) / 12), i * .06, .2])), no: () => beep([[170, 0, .14]], 'square', .03), big: () => beep([0, 4, 7, 12, 16, 19].map((n, i) => [330 * 2 ** (n / 12), i * .09, .35])) };

// ---------- 効果 ----------
const pos = i => ({ x: (i % N - Math.floor(i / N)) * 48, y: (i % N + Math.floor(i / N)) * 24 });
function text(i, t, c = '#fff') { const p = pos(i); fx.push({ t0: performance.now(), d: 1100, x: p.x, y: p.y - 55, s: t, c }); }
function sparks(i, n = 14, cols = ['#ffe04a', '#fff', '#ff9de0', '#9df07a']) { if (calm) return; const p = pos(i); for (let k = 0; k < n; k++) { const a = R() * 7, v = 30 + R() * 70; fx.push({ t0: performance.now(), d: 500 + R() * 400, x: p.x, y: p.y - 24, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 30, c: pick(cols) }); } }
const pops = {};
const pop = i => pops[i] = performance.now();
let toastT; function toast(m) { const t = $('#toast'); t.textContent = m; t.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('on'), 1700); }

// ---------- ルール ----------
function spend(n) { tickEnergy(); if (S.en < n) { toast(`元気が足りない(あと${n - S.en})。少し待つか、屋台でおにぎりを買おう`); snd.no(); return false; } if (S.en >= enMax()) S.ent = now(); S.en -= n; return true; }
function tickEnergy() { const m = enMax(); if (S.en >= m) { S.ent = now(); return; } const k = Math.floor((now() - S.ent) / EN_MS); if (k > 0) { S.en = Math.min(m, S.en + k); S.ent += k * EN_MS; } }
function gainXp(n) {
  S.xp += Math.round(n); let up = false;
  while (S.xp >= xpNeed()) { S.xp -= xpNeed(); S.lv++; up = true; S.gifts++; S.en = Math.max(S.en, enMax()); }
  if (up) { snd.big(); toast(`レベル${S.lv}! 元気が全回復、かごを1つもらった`); }
}
function freeNear(i) { let b = -1, bd = 1e9; const x = i % N, y = Math.floor(i / N); for (let j = 0; j < N * N; j++) if (open(j) && !S.b[j] && !(drag && drag.i === j)) { const d = Math.hypot(j % N - x, Math.floor(j / N) - y); if (d < bd) { bd = d; b = j; } } return b; }
const discQ = [];
function discover(o) { const k = o.k + '_' + o.l; if (S.seen[k]) return; S.seen[k] = 1; if (isRes(o) && o.l > 1) { const c = 20 * 3 ** (o.l - 1); S.coins += c; discQ.push([o, c]); } else if (isRes(o)) toast(`${nameOf(o)}がナス畑にやってきた!`); }
function put(i, o) { S.b[i] = o; pop(i); discover(o); }
// i と同じものがつながっている範囲
function group(i, o, skip = -1) { const seen = new Set([i]), q = [i]; while (q.length) for (const j of near(q.pop())) if (!seen.has(j) && j !== skip && open(j) && same(S.b[j], o)) { seen.add(j); q.push(j); } return [...seen]; }
// 同じものの上に乗せたときだけ呼ぶ(隣に置いただけではマージしない)
function merge(i, extra = 0) {
  const o = S.b[i]; if (!canMerge(o) || o.l >= maxL(o)) return false;
  const g = group(i, o), n = g.length + extra; if (n < 3) return false;
  const out = Math.floor(n / 5) * 2 + Math.floor(n % 5 / 3), left = n % 5 % 3;
  g.sort((a, b) => (a === i ? -1 : b === i ? 1 : Math.abs(a - i) - Math.abs(b - i)));
  g.forEach(j => S.b[j] = null);
  let c = 0; for (let k = 0; k < out; k++) { put(g[c], mk(o.k, o.l + 1)); sparks(g[c], 16); c++; }
  for (let k = 0; k < left; k++) { const j = c < g.length ? g[c++] : freeNear(i); if (j >= 0) put(j, mk(o.k, o.l)); }
  S.st.merge++; snd.merge(o.l + 1); gainXp((o.l * 2 + 1) * out);
  text(i, n >= 5 ? '5マージで2体!' : 'マージ!', '#ffe04a');
  return true;
}
function drop(from, to) {
  const o = S.b[from], t = S.b[to];
  if (from === to || !open(to)) return;
  if (t && !movable(t)) { snd.no(); toast(`${nameOf(t)}はタップで片付けよう`); return; }
  if (t && same(o, t)) {
    S.b[from] = null;
    if (merge(to, 1)) return;
    S.b[from] = o; snd.no(); toast('となりに2つ以上並べてから、上に乗せるとマージできる'); return;
  }
  S.b[from] = t || null; S.b[to] = o; pop(to); snd.pop();
}
function collect(i, quiet) {
  const o = S.b[i]; if (!ready(o)) return 0;
  let c = income(o), col = '#ffe04a', note = '';
  if (o.k === 'saruniki') { const w = R() < .5; c *= w ? 2.5 : .3; note = w ? ' 運勝ち!' : ' 運負け…'; if (!w) col = '#b9c4e8'; }
  if (o.k === 'ramen') { tickEnergy(); S.en += o.l; note = ` 元気+${o.l}`; }
  if (o.k === 'ikoan') { gainXp(o.l * 2); note = ` 経験値+${o.l * 2}`; }
  // 花火師どうしは早めない(お互いを回復し続けて無限に集金できてしまうため)。早まるのは1回の仕事につき1度だけ
  if (o.k === 'hanabishi') { const x = i % N, y = Math.floor(i / N); for (let a = -1; a < 2; a++) for (let b = -1; b < 2; b++) { const u = x + a, v = y + b; if ((a || b) && u >= 0 && v >= 0 && u < N && v < N) { const q = S.b[idx(u, v)]; if (isRes(q) && q.k !== 'hanabishi' && !q.fast) { q.t -= 10000; q.fast = 1; } } } sparks(i, 12, ['#ff5c4a', '#ffd93b', '#7be9ff']); }
  if (o.k === 'dorapa' && R() < .05 * o.l) { S.gifts++; note = ' かごを運んできた!'; }
  c = Math.max(1, Math.round(c)); S.coins += c; o.t = now() + period(o); delete o.fast; text(i, `+${fmt(c)}${note}`, col); if (!quiet) snd.coin(); pop(i); return c;
}
function openBasket(i) {
  const o = S.b[i], ls = lines(); S.st.basket++;
  let k = pick(ls); if (S.st.basket === 1) k = 'ramen'; const l = o.lux ? (R() < .15 ? 3 : 2) : R() < Math.min(.3, S.lv * .02) ? 2 : 1;
  put(i, mk(k, l)); sparks(i); snd.merge(2);
}
function tap(i) {
  if (!open(i)) { regionDlg(region(i)); return; }
  const o = S.b[i]; if (!o) { sel = -1; return; }
  if (o.k === 'field') {
    const j = freeNear(i); if (j < 0) { toast('空きマスがない。マージするか、いらないものを売ろう'); snd.no(); return; }
    if (!spend(1)) return; const r = R(); S.st.tap++; put(j, mk('crop', S.st.tap <= 6 ? 1 : r < .4 ? 1 : r < .83 ? 2 : 3)); snd.pop(); pop(i); sel = -1; return;
  }
  if (o.k === 'basket') { openBasket(i); sel = -1; return; }
  if (OBST[o.k]) {
    if (sel !== i) { sel = i; return; }
    clearObst(i); return;
  }
  if (ready(o)) collect(i);
  sel = i;
}
function clearObst(i) {
  const o = S.b[i], c = OBST[o.k][1]; if (!spend(c)) return; S.b[i] = null; sel = -1; sparks(i, 12, ['#8ed84a', '#c08a4a', '#c4c2cf']); snd.pop();
  gainXp(c); S.coins += c * 4; text(i, `+${c * 4}`, '#ffe04a'); if (R() < { weed: .3, stump: .7, rock: 1 }[o.k]) put(i, { k: 'basket' });
}
const price = o => o.k === 'crop' ? 3 ** (o.l - 1) : isRes(o) ? 8 * 3 ** (o.l - 1) : 0;
function newOrder() {
  const lv = S.lv, r = R(), l = lv < 2 ? 3 : lv < 5 ? (r < .5 ? 3 : 4) : lv < 9 ? (r < .3 ? 3 : r < .8 ? 4 : 5) : (r < .5 ? 4 : r < .88 ? 5 : 6);
  const need = [{ l, n: l < 5 ? 1 + Math.floor(R() * 2) : 1 }]; if (lv > 2 && R() < .4 && l > 3) need.push({ l: l - 1, n: 1 });
  const v = need.reduce((a, q) => a + q.n * 3 ** (q.l - 1), 0), who = pick(Object.keys(S.seen).filter(k => !k.startsWith('crop')));
  return { who, need, coins: Math.round(v * 2 + 8), xp: Math.round(v * .5 + 4), gift: l >= 5 ? 2 : R() < .45 ? 1 : 0 };
}
const have = l => S.b.reduce((a, o) => a + (o && o.k === 'crop' && o.l === l ? 1 : 0), 0);
const canDo = q => q.need.every(n => have(n.l) >= n.n);
const bonus = () => 1 + Math.min(.6, S.b.reduce((a, o, i) => a + (o && o.k === 'tamori' && open(i) ? o.l * .02 : 0), 0));
function deliver(k) {
  const q = S.orders[k]; if (!q || q.wait || !canDo(q)) return;
  q.need.forEach(n => { let c = n.n; S.b.forEach((o, i) => { if (c && o && o.k === 'crop' && o.l === n.l) { S.b[i] = null; if (sel === i) sel = -1; sparks(i, 8); c--; } }); });
  const c = Math.round(q.coins * bonus()); S.coins += c; S.gifts += q.gift; S.st.order++; snd.coin(); toast(`お届け完了! ${fmt(c)}コイン${q.gift ? `とかご${q.gift}つ` : ''}`); gainXp(q.xp); S.orders[k] = newOrder();
}
function placeGifts() { let n = 0; while (S.gifts > 0) { const j = freeNear(idx(5, 5)); if (j < 0) break; S.gifts--; put(j, { k: 'basket' }); n++; if (n >= 5) break; } if (!n) { toast('空きマスがない。マージするか、いらないものを売ろう'); snd.no(); } else snd.pop(); }

// ---------- 画面(DOM) ----------
function hintText() {
  const s = S.st;
  if (!s.merge) return '花火師を2人となり合わせに並べて、3人目を上に乗せてみよう。';
  if (s.basket < 1) return '「?」のかごをタップすると、住人が出てくる。';
  if (s.tap < 3) return '真ん中のナス畑をタップして種をとろう(元気を1使う)。';
  if (!s.order) return '2つ並べて3つ目を乗せるとマージ。種→芽→花と育てて「届ける」。';
  if (S.open.length < 2) return S.lv < 2 ? 'マージや注文で経験値をためて、レベル2をめざそう。' : `コインを150ためて、手前の森「せせらぎ畑」をタップして開こう。`;
  return '';
}
let orderSig = '', infoSig = '';
function ui() {
  dirty = true; tickEnergy();
  $('#lv').textContent = S.lv; $('#xpbar').style.width = S.xp / xpNeed() * 100 + '%'; $('#xptx').textContent = `${S.xp}/${xpNeed()}`;
  $('#coins').textContent = fmt(S.coins); $('#en').textContent = S.en; $('#ent').textContent = S.en < enMax() ? `/${enMax()} あと${Math.max(1, Math.ceil((EN_MS - (now() - S.ent)) / 1000))}秒` : `/${enMax()}`;
  const h = hintText(); if ($('#hint').textContent !== h) $('#hint').textContent = h;
  const rc = S.b.filter((o, i) => open(i) && ready(o)).length; $('#nCollect').textContent = rc || ''; $('#bCollect').disabled = !rc;
  $('#nGift').textContent = S.gifts || ''; $('#bGift').disabled = !S.gifts;
  const nf = Object.keys(S.seen).filter(k => !k.startsWith('crop')).length; $('#nBook').textContent = nf + '/30';
  S.orders.forEach((q, i) => { if (q.wait && now() >= q.wait) S.orders[i] = newOrder(); });
  const html = S.orders.map((q, i) => q.wait ? `<div class="order wait">次の注文を<br>準備しています</div>` : `<div class="order ${canDo(q) ? 'ok' : ''}"><img class="who" src="img/${q.who}.png" alt=""><div class="need">${q.need.map(n => `<span class="${have(n.l) >= n.n ? 'done' : ''}"><img src="${src('crop', n.l)}" alt="${CROPS[n.l - 1][0]}" title="${CROPS[n.l - 1][0]}">${Math.min(have(n.l), n.n)}/${n.n}</span>`).join('')}</div><div class="rew">${fmt(Math.round(q.coins * bonus()))}コイン 経験値${q.xp}${q.gift ? `<br>かご${q.gift}つ` : ''}</div><div class="btns"><button class="go" data-go="${i}" ${canDo(q) ? '' : 'disabled'}>届ける</button><button class="sub" data-skip="${i}">断る</button></div></div>`).join('');
  if (html !== orderSig) $('#orders').innerHTML = orderSig = html;
  const o = S.b[sel], el = $('#info'); if (!o) sel = -1;
  let inf = ''; if (o) {
    const im = `<img src="${OBST[o.k] || o.k === 'field' ? src(o.k) : src(o.k, o.l)}" alt="">`;
    if (OBST[o.k]) inf = `${im}<div><b>${nameOf(o)}</b><p>片付けるとコインや、かごが手に入る。</p></div><button class="go" data-clear>片付ける(元気${OBST[o.k][1]})</button>`;
    else inf = `${im}<div><b>${nameOf(o)}</b> <small>${o.l}/${maxL(o)}段階</small><p>${isRes(o) ? `${period(o) / 1000}秒ごとに約${fmt(income(o))}コイン。${LINES[o.k].trait}` : CROPS[o.l - 1][1]}</p></div><button class="sub" data-sell>売る(${fmt(price(o))})</button>`;
  }
  if (inf !== infoSig) { el.innerHTML = infoSig = inf; } el.hidden = !inf;
  if (!dlg.open && discQ.length) newForm(...discQ.shift());
  else if (!dlg.open && nf === 30 && !S.won) { S.won = true; show(`<div class="new"><h2>図鑑コンプリート!</h2><p>ナス畑の住人が全員、最終形までそろった。<br>谷はもう大にぎわい。このまま農園は続けられます。</p><div class="row">${Object.keys(LINES).map(k => `<img src="${src(k, 5)}" width="96" alt="">`).join('')}</div><div class="row"><button class="go" data-x>やったー</button></div></div>`); snd.big(); }
  save();
}
function show(h) { dlg.innerHTML = h; if (!dlg.open) dlg.showModal(); dlg.scrollTop = 0; }
const head = t => `<div class="head"><h2>${t}</h2><button class="sub" data-x>閉じる</button></div>`;
function newForm(o, c) { const f = LINES[o.k].forms[o.l - 1]; show(`<div class="new"><h2>${o.l === 5 ? '最終進化' : '新しい姿'}: ${f[0]}</h2><img src="${src(o.k, o.l)}" alt=""><p>${f[1]}</p>${c ? `<p>発見ボーナス ${fmt(c)}コイン</p>` : ''}<div class="row"><button class="go" data-x autofocus>${c ? '農園に戻る' : '閉じる'}</button></div></div>`); if (c) snd.big(); }
function book() {
  show(head('住人図鑑') + Object.entries(LINES).map(([k, L]) => `<section class="line"><h3>${L.name}</h3><p>${L.trait}</p><div class="forms">${L.forms.map((f, i) => { const s = S.seen[k + '_' + (i + 1)]; return `<button class="form" ${s ? `data-f="${k},${i + 1}"` : 'disabled'}><img src="${src(k, i + 1)}" alt="">${s ? f[0] : '???'}</button>`; }).join('')}</div></section>`).join('') + `<section class="line"><h3>畑の作物</h3><div class="forms crops">${CROPS.map((c, i) => `<button class="form" disabled style="${S.seen['crop_' + (i + 1)] ? 'background:#cfe6b4;color:inherit' : ''}"><img style="${S.seen['crop_' + (i + 1)] ? 'filter:none;opacity:1' : ''}" src="${src('crop', i + 1)}" alt="">${S.seen['crop_' + (i + 1)] ? c[0] : '???'}</button>`).join('')}</div></section>`);
}
const wares = () => [['basket', '住人のかご', '住人が1人出てくる', 25 + S.lv * 15, () => S.gifts++], ['basket', '豪華なかご', '2段階目以上の住人が出てくる', (25 + S.lv * 15) * 3, null], ['crop_4', '焼きナスおにぎり', '元気が30回復する', 40 + S.lv * 20, () => { tickEnergy(); S.en += 30; }]];
function shop(say = 'いらっしゃい。いいもの入ってるよ。') {
  show(head('じゅけテールナーの屋台') + `<div class="shop"><img src="img/juke.png" alt="じゅけテールナー"><div style="flex:1"><p>「${say}」</p>${wares().map((w, i) => `<div class="ware"><img src="img/${w[0]}.png" width="48" alt=""><div><b>${w[1]}</b><p>${w[2]}</p></div><button class="go" data-buy="${i}" ${S.coins < w[3] ? 'disabled' : ''}>${fmt(w[3])}コイン</button></div>`).join('')}<p>もっているコイン: ${fmt(S.coins)}</p></div></div>`);
}
function buy(i) {
  const w = wares()[i]; if (S.coins < w[3]) return;
  if (i === 1) { const j = freeNear(idx(5, 5)); if (j < 0) { shop('置く場所がないみたい。'); return; } S.b[j] = { k: 'basket', lux: 1 }; pop(j); }
  S.coins -= w[3]; if (w[4]) w[4](); snd.coin(); ui(); shop(['まいど!', '「かごを置く」で農園に出してね。', 'いい買い物したね。'][i === 0 ? 1 : i === 1 ? 2 : 0]);
}
function regionDlg(r) {
  const g = REGIONS[r], ok = S.lv >= g.lv && S.coins >= g.cost;
  show(`<div class="new"><h2>${g.name}</h2>${g.line ? `<img src="${src(g.line, 1)}" alt=""><p>この土地を開くと、かごから「${LINES[g.line].name}」が出てくるようになる。</p>` : '<p>広くて何もない土地。最終形をめざすための置き場にぴったり。</p>'}<p>必要: レベル${g.lv}(いま${S.lv}) / ${fmt(g.cost)}コイン(いま${fmt(S.coins)})</p><div class="row"><button class="go" data-open="${r}" ${ok ? '' : 'disabled'}>土地を開く</button><button class="sub" data-x>やめる</button></div></div>`);
}
function menu() { show(head('設定') + `<p>データはこのブラウザに自動で保存されます。</p><p>操作: ドラッグで移動、並べた同じものの上に乗せるとマージ(合計3つ以上)、タップで集金など。何もない場所のドラッグで画面移動、ホイールか2本指で拡大縮小。4つ並べて5つ目を乗せると、2体になってお得です。</p><div class="row"><button data-mute>${S.mute ? '音を出す' : '音を消す'}</button><button class="sub" data-cam>画面の位置を戻す</button><button class="sub" data-reset>最初からやり直す</button></div><p><small>非商用のファンゲームです。キャラクター素材は許可を得て使っています。素材の転載・再利用はご遠慮ください。</small></p>`); }

document.addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) { if (e.target === dlg) { dlg.close(); ui(); } return; }
  const d = b.dataset;
  if (d.go) deliver(+d.go); else if (d.skip) S.orders[+d.skip] = { wait: now() + 20000 };
  else if ('sell' in d) { const o = S.b[sel]; if (o) { S.coins += price(o); text(sel, `+${fmt(price(o))}`, '#ffe04a'); S.b[sel] = null; sel = -1; snd.coin(); } }
  else if ('clear' in d) clearObst(sel);
  else if ('x' in d) dlg.close();
  else if (d.f) { const [k, l] = d.f.split(','); newForm({ k, l: +l }); return; }
  else if (d.buy) { buy(+d.buy); return; }
  else if (d.open) { const r = +d.open, g = REGIONS[r]; if (S.lv >= g.lv && S.coins >= g.cost && !S.open.includes(r)) { S.coins -= g.cost; S.open.push(r); S.gifts += 2; dlg.close(); for (let i = 0; i < N * N; i++) if (region(i) === r) sparks(i, 4); snd.big(); toast(`${g.name}を開いた! かごを2つもらった`); } }
  else if ('mute' in d) { S.mute = !S.mute; menu(); }
  else if ('cam' in d) { fit(); dlg.close(); }
  else if ('reset' in d) { if (b.dataset.sure) { fresh(); sel = -1; discQ.length = 0; fit(); dlg.close(); } else { b.dataset.sure = 1; b.textContent = '本当に消す(もう一度押す)'; return; } }
  else if (b.id === 'bCollect') { let c = 0; for (let i = 0; i < N * N; i++) if (open(i)) c += collect(i, true); if (c) snd.coin(); }
  else if (b.id === 'bGift') placeGifts(); else if (b.id === 'bShop') shop(); else if (b.id === 'bBook') book(); else if (b.id === 'bMenu') menu();
  ui();
});
dlg.addEventListener('close', () => setTimeout(ui, 0));

// ---------- 描画 ----------
let W, H, dpr, cam = { x: 0, y: 216, z: 1 };
function size() { dpr = Math.min(3, devicePixelRatio || 1); W = innerWidth; H = innerHeight; cv.width = W * dpr; cv.height = H * dpr; dirty = true; }
function fit() { const m = W <= 820; cam.z = m ? Math.max(.62, Math.min(1, W / 520)) : Math.min(1.5, Math.max(.75, Math.min((W - 270) / 980, (H - 90) / 590))); cam.x = m ? 24 : 120 / cam.z; cam.y = m ? 285 : 215; dirty = true; }
const scr = (x, y) => ({ x: (x - cam.x) * cam.z + W / 2, y: (y - cam.y) * cam.z + H / 2 });
const wor = (x, y) => ({ x: (x - W / 2) / cam.z + cam.x, y: (y - H / 2) / cam.z + cam.y });
function cellAt(sx, sy) { const p = wor(sx, sy), a = p.x / 48, b = p.y / 24, x = Math.round((a + b) / 2), y = Math.round((b - a) / 2); return x < 0 || y < 0 || x >= N || y >= N ? -1 : idx(x, y); }
function hit(sx, sy) { // 手前の絵を優先し、なければマス
  const p = wor(sx, sy); let best = -1;
  for (let i = 0; i < N * N; i++) { if (!open(i) || !S.b[i]) continue; const q = pos(i), o = S.b[i], w = isRes(o) ? 25 : 22, h = isRes(o) ? 52 : 34; if (Math.abs(p.x - q.x) < w && p.y < q.y + 12 && p.y > q.y - h && (best < 0 || q.y >= pos(best).y)) best = i; }
  return best >= 0 ? best : cellAt(sx, sy);
}
// 落とす先。空きマスはそのまま、別のものや土地の外の上なら、体が重なっている同じものを優先する
function dropCell(sx, sy, from) { const c = cellAt(sx, sy); if (c >= 0 && open(c) && (!S.b[c] || c === from || same(S.b[c], S.b[from]))) return c; const h = hit(sx, sy); return h >= 0 && h !== from && open(h) && same(S.b[h], S.b[from]) ? h : c; }
function dia(x, y, s = 1) { cx.beginPath(); cx.moveTo(x, y - 24 * s); cx.lineTo(x + 48 * s, y); cx.lineTo(x, y + 24 * s); cx.lineTo(x - 48 * s, y); cx.closePath(); }
function sprite(o, x, y, i, t) {
  const r = isRes(o), im = IMG[r || o.k === 'crop' ? o.k + '_' + o.l : o.k]; if (!im.complete || !im.naturalWidth) return;
  const s = r ? .92 + o.l * .02 : o.k === 'field' ? 1.75 : 1.1, w = im.width * s, h = im.height * s, foot = r ? 92 / 96 : o.k === 'field' ? .7 : .9;
  let sx = 1, sy = 1; const pt = pops[i] ? (t - pops[i]) / 320 : 1; if (pt < 1) { const k = Math.sin(pt * Math.PI) * .22; sx = 1 - k * .5; sy = 1 + k; }
  else if (r && !calm) sy = 1 + Math.sin(t / 420 + i * 1.7) * .014;
  if (o.k !== 'field') { cx.fillStyle = '#1b3a1a44'; cx.beginPath(); cx.ellipse(x, y + 4, r ? 26 : 18, r ? 10 : 7, 0, 0, 7); cx.fill(); }
  cx.save(); cx.translate(x, y + 6); cx.scale(sx, sy); if (o.lux) { cx.shadowColor = '#ffe04a'; cx.shadowBlur = 14 * dpr; } cx.drawImage(im, -w / 2, -h * foot, w, h); cx.restore();
}
function draw(t) {
  cx.setTransform(dpr, 0, 0, dpr, 0, 0); cx.fillStyle = '#3d93a8'; cx.fillRect(0, 0, W, H);
  cx.setTransform(dpr * cam.z, 0, 0, dpr * cam.z, dpr * (W / 2 - cam.x * cam.z), dpr * (H / 2 - cam.y * cam.z)); cx.imageSmoothingEnabled = false;
  // 水面と島
  cx.fillStyle = '#5bb0c0'; const wv = calm ? 0 : Math.sin(t / 1600) * 6;
  for (let k = 0; k < 70; k++) { const a = (k * 397) % 1900 - 950, b = (k * 211) % 1100 - 300; cx.fillRect(a + (k % 2 ? wv : -wv), b, 26 + k % 3 * 10, 3); }
  const top = -24, rt = N * 48, md = (N - 1) * 24, bt = (N - 1) * 48 + 24;
  cx.fillStyle = '#d9c48a'; cx.beginPath(); cx.moveTo(0, top - 14); cx.lineTo(rt + 28, md); cx.lineTo(rt + 28, md + 30); cx.lineTo(0, bt + 46); cx.lineTo(-rt - 28, md + 30); cx.lineTo(-rt - 28, md); cx.fill();
  cx.fillStyle = '#7d5230'; cx.beginPath(); cx.moveTo(-rt, md); cx.lineTo(0, bt); cx.lineTo(0, bt + 28); cx.lineTo(-rt, md + 28); cx.fill();
  cx.fillStyle = '#613d22'; cx.beginPath(); cx.moveTo(rt, md); cx.lineTo(0, bt); cx.lineTo(0, bt + 28); cx.lineTo(rt, md + 28); cx.fill();
  for (let i = 0; i < N * N; i++) { const p = pos(i), odd = (i % N + Math.floor(i / N)) % 2; dia(p.x, p.y, 1.01); cx.fillStyle = open(i) ? odd ? '#8fce5c' : '#9cd968' : odd ? '#3f7f5e' : '#468a66'; cx.fill(); }
  let target = -1;
  if (drag && drag.on) {
    target = dropCell(drag.x, drag.y, drag.i); const o = S.b[drag.i];
    if (target >= 0 && open(target)) {
      let g = []; if (target !== drag.i && same(S.b[target], o)) g = group(target, o, drag.i);
      const ok = g.length + 1 >= 3; (ok ? g : [target]).forEach(j => { const p = pos(j); dia(p.x, p.y, .94); cx.fillStyle = ok ? '#ffe04acc' : '#ffffff77'; cx.fill(); });
    }
    // 同じ仲間の場所を薄く示す
    if (canMerge(o)) for (let j = 0; j < N * N; j++) if (j !== drag.i && open(j) && same(S.b[j], o)) { const p = pos(j); dia(p.x, p.y, .9); cx.lineWidth = 3; cx.strokeStyle = '#fff'; cx.stroke(); }
  }
  if (sel >= 0 && S.b[sel]) { const p = pos(sel); dia(p.x, p.y, .92); cx.lineWidth = 3; cx.strokeStyle = '#ffe04a'; cx.stroke(); }
  for (let s = 0; s < N * 2 - 1; s++) for (let x = Math.max(0, s - N + 1); x <= Math.min(s, N - 1); x++) {
    const i = idx(x, s - x), p = pos(i), o = S.b[i];
    if (!open(i)) { if ((x * 7 + s * 3) % 5 < 3) { const im = IMG.pine, k = 1.05 + (i * 13 % 5) * .07; if (im.naturalWidth) cx.drawImage(im, p.x - 24 * k, p.y - 41 * k, 48 * k, 48 * k); } continue; }
    if (!o || (drag && drag.on && drag.i === i)) continue;
    sprite(o, p.x, p.y, i, t);
  }
  // 集金マーク(絵より手前)
  for (let i = 0; i < N * N; i++) if (open(i) && ready(S.b[i]) && !(drag && drag.on && drag.i === i)) { const p = pos(i), y = p.y - 60 - S.b[i].l * 2 + (calm ? 0 : Math.sin(t / 260 + i) * 3); cx.fillStyle = '#6b3d08'; cx.beginPath(); cx.arc(p.x + 17, y, 10, 0, 7); cx.fill(); cx.fillStyle = '#ffd93b'; cx.beginPath(); cx.arc(p.x + 17, y, 8, 0, 7); cx.fill(); cx.fillStyle = '#c98a12'; cx.fillRect(p.x + 15, y - 4, 4, 8); }
  // 土地の看板
  cx.textAlign = 'center'; cx.textBaseline = 'middle';
  for (let r = 1; r < REGIONS.length; r++) if (!S.open.includes(r)) {
    let a = 0, b = 0, n = 0; for (let i = 0; i < N * N; i++) if (region(i) === r) { const p = pos(i); a += p.x; b += p.y; n++; } a /= n; b = b / n - 14;
    const g = REGIONS[r], can = S.lv >= g.lv && S.coins >= g.cost; cx.font = '700 15px "BIZ UDPGothic","Yu Gothic UI",sans-serif';
    cx.fillStyle = '#2b1745'; cx.beginPath(); cx.roundRect(a - 78, b - 25, 156, 50, 9); cx.fill(); cx.fillStyle = can ? '#ffe04a' : '#fff7e3'; cx.beginPath(); cx.roundRect(a - 75, b - 22, 150, 44, 7); cx.fill();
    cx.fillStyle = '#2b1745'; cx.fillText(g.name, a, b - 9); cx.font = '600 12px "BIZ UDPGothic","Yu Gothic UI",sans-serif'; cx.fillText(can ? 'タップで開く' : `レベル${g.lv} ・ ${fmt(g.cost)}コイン`, a, b + 10);
  }
  if (drag && drag.on) { const p = wor(drag.x, drag.y); cx.globalAlpha = .93; sprite(S.b[drag.i], p.x, p.y, -1, t); cx.globalAlpha = 1; }
  fx = fx.filter(f => t - f.t0 < f.d);
  for (const f of fx) { const k = Math.max(0, (t - f.t0) / f.d); cx.globalAlpha = 1 - k * k; if (f.s) { cx.font = '800 19px "BIZ UDPGothic","Yu Gothic UI",sans-serif'; cx.lineWidth = 5; cx.lineJoin = 'round'; cx.strokeStyle = '#2b1745'; cx.strokeText(f.s, f.x, f.y - k * 34); cx.fillStyle = f.c; cx.fillText(f.s, f.x, f.y - k * 34); } else { cx.fillStyle = f.c; cx.fillRect(f.x + f.vx * k - 2, f.y + f.vy * k + 60 * k * k - 2, 5, 5); } }
  cx.globalAlpha = 1;
}
let last = 0;
function loop(t) { if (t - last > 30) { last = t; draw(t); } requestAnimationFrame(loop); }

// ---------- 操作 ----------
const pts = new Map(); let pan = null, pinch = null;
cv.addEventListener('pointerdown', e => {
  try { cv.setPointerCapture(e.pointerId); } catch (_) { } pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (pts.size === 2) { drag = pan = null; const [a, b] = [...pts.values()]; pinch = { d: Math.hypot(a.x - b.x, a.y - b.y), z: cam.z }; return; }
  if (pts.size > 1) return;
  const i = hit(e.clientX, e.clientY), o = i >= 0 && open(i) ? S.b[i] : null;
  if (o && movable(o)) drag = { i, sx: e.clientX, sy: e.clientY, x: e.clientX, y: e.clientY, on: false }; else pan = { i, sx: e.clientX, sy: e.clientY, cx: cam.x, cy: cam.y, on: false };
});
cv.addEventListener('pointermove', e => {
  if (!pts.has(e.pointerId)) return; pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (pinch && pts.size === 2) { const [a, b] = [...pts.values()]; cam.z = Math.max(.45, Math.min(2.5, pinch.z * Math.hypot(a.x - b.x, a.y - b.y) / pinch.d)); return; }
  const m = drag || pan; if (!m) return;
  if (!m.on && Math.hypot(e.clientX - m.sx, e.clientY - m.sy) > 7) { m.on = true; cv.classList.add('drag'); if (drag) { sel = -1; ui(); } }
  if (!m.on) return;
  if (drag) { drag.x = e.clientX; drag.y = e.clientY; } else { cam.x = Math.max(-480, Math.min(480, pan.cx - (e.clientX - pan.sx) / cam.z)); cam.y = Math.max(-40, Math.min(500, pan.cy - (e.clientY - pan.sy) / cam.z)); }
});
function up(e, cancel) {
  if (!pts.delete(e.pointerId)) return; cv.classList.remove('drag');
  if (pinch) { if (!pts.size) pinch = null; return; }
  const d = drag, p = pan; drag = pan = null; if (cancel) return;
  if (d && d.on) { const c = S.b[d.i] ? dropCell(e.clientX, e.clientY, d.i) : -1; if (c >= 0) drop(d.i, c); } else if (d) tap(d.i); else if (p && !p.on) { if (p.i >= 0) tap(p.i); else sel = -1; }
  ui();
}
cv.addEventListener('pointerup', e => up(e)); cv.addEventListener('pointercancel', e => up(e, true));
cv.addEventListener('wheel', e => { e.preventDefault(); const a = wor(e.clientX, e.clientY); cam.z = Math.max(.45, Math.min(2.5, cam.z * Math.exp(-e.deltaY * .0012))); const b = wor(e.clientX, e.clientY); cam.x += a.x - b.x; cam.y += a.y - b.y; }, { passive: false });
addEventListener('resize', () => { size(); fit(); });

loadSave(); size(); fit(); ui(); setInterval(ui, 1000); requestAnimationFrame(loop);
