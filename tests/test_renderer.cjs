// 渲染器验收：把 docs/plan.md §6.3 的验收列变成数字。用法: node tests/test_renderer.cjs   阈值在 contract/renderer-thresholds.json
const { open } = require('./shoot.cjs'), T = require('../contract/renderer-thresholds.json'), SMALL = 256, BIG = 400; let W = SMALL;            // 后端对比用大图：图越小边缘占比越高
const px = (i, k) => i.data[k * 4];
const gap = (a, b, k) => Math.max(...[0, 1, 2].map(c => Math.abs(a.data[k * 4 + c] - b.data[k * 4 + c])));
const count = f => { let n = 0; for (let k = 0; k < W * W; k++) if (f(k)) n++; return n; };
/** 2 像素以内有颜色跳变的算边缘。 */
const edges = i => {
  const e = new Uint8Array(W * W), R = 2;
  for (let y = R; y < W - R; y++) for (let x = R; x < W - R; x++) for (let c = 0; c < 3 && !e[y * W + x]; c++) {   // 逐通道看：深蓝细线的亮度差很小
    let lo = 255, hi = 0; for (let v = -R; v <= R; v++) for (let u = -R; u <= R; u++) { const l = i.data[((y + v) * W + x + u) * 4 + c]; if (l < lo) lo = l; if (l > hi) hi = l; }
    if (hi - lo > 10) e[y * W + x] = 1;
  }
  return e;
};
const results = [], check = (name, ok, info) => { results.push(ok); console.log(ok ? '通过' : '失败', name, info); };
const pct = v => (v * 100).toFixed(2) + '%';
async function suite(backend) {
  const s = await open(backend), at = o => s.shoot({ size: W, ...o }), shots = {};
  try {
    for (const [k, o] of Object.entries({ front: {}, side: { view: [40, 5], light: [-60, 20] }, back: { view: [180, 10] }, top: { view: [0, 60] } })) shots[k] = await at({ ...o, size: BIG });
    if (backend === 'webgl2') return { shots, logs: s.logs };       // 逻辑只有一套，WebGL 2 只需证明画面一致
    // 每个开关都真的起作用
    for (const k of await s.page.evaluate('window.READY.effects')) { const a = await at({ view: [20, 5], light: [-60, 20], off: [k] }), b = await at({ view: [20, 5], light: [-60, 20] }), n = count(i => gap(a, b, i) > 4) / W / W; check('开关 ' + k, n > T.effectMinChanged, pct(n) + ' 像素变化'); }
    // 2. SDF：光绕一圈，边界连续移动，每个像素一圈内只亮灭一次。用很近的正面，只看脸的 SDF 区域
    const cam = { view: [0, 0], dist: .8 }, thr = await at({ ...cam, debug: 'sdfThreshold' }), zone = [...Array(W * W).keys()].filter(k => px(thr, k) > 12 && thr.data[k * 4] === thr.data[k * 4 + 2])   /* 背景偏蓝，数据视图是灰的 */, N = 360 / T.sdfSweep.stepDeg, sweep = [];
    for (let i = 0; i < N; i++) { const a = await at({ ...cam, debug: 'shade', light: [i * T.sdfSweep.stepDeg - 180, 20] }); sweep.push(zone.map(k => px(a, k))); }
    let worst = 0, flips = 0; for (let i = 0; i < N; i++) worst = Math.max(worst, sweep[i].reduce((t, v, k) => t + Math.abs(v - sweep[(i + 1) % N][k]), 0) / 255 / zone.length);
    zone.forEach((_, k) => { let n = 0, prev = sweep[N - 1][k] > 127; for (let i = 0; i < N; i++) { const c = sweep[i][k] > 127; n += c !== prev; prev = c; } if (n > 2) flips++; });
    check('SDF 每步变化', worst <= T.sdfSweep.stepChangeMax, '最大 ' + pct(worst)); check('SDF 无反复闪烁', flips / zone.length <= T.sdfSweep.extraFlipsMax, pct(flips / zone.length) + ` 像素一圈亮灭多于一次（共 ${zone.length}）`);
    check('SDF 贴图未被预乘', zone.filter(k => k % W < W * .45).length > zone.length * .3, `左半脸有效像素 ${zone.filter(k => k % W < W * .45).length}`);
    // 3. 描边：不同距离下粗细稳定。粗细 ≈ 开关前后变化的面积 / 轮廓长度
    const wid = []; for (const dist of T.outlinePx.distances) { const o = { view: [0, 0], dist, light: [0, 20] }, a = await at(o), b = await at({ ...o, off: ['outline'] }), bg = b.data.subarray(0, 3), solid = k => [0, 1, 2].some(c => Math.abs(b.data[k * 4 + c] - bg[c]) > 6); wid.push(count(k => !solid(k) && gap(a, b, k) > 12) / Math.max(1, count(k => k % W && solid(k) !== solid(k - 1)) + count(k => k >= W && solid(k) !== solid(k - W))) * 1.4); }
    check('描边粗细', wid.every(w => w >= T.outlinePx.min && w <= T.outlinePx.max), wid.map((w, i) => `${T.outlinePx.distances[i]}m: ${w.toFixed(2)}px`).join(' '));
    // 5. 高光带：转动时连续滑动、始终存在
    let prev = null, jump = 0, least = 1; for (let y = -30; y <= 30; y += 2) { const a = await at({ view: [y, 5], debug: 'hairBand' }), v = Array.from({ length: W * W }, (_, k) => k < 3 * W || px(a, k) > 250 && a.data[k * 4 + 2] < 250 ? 0 : a.data[k * 4] === a.data[k * 4 + 2] ? px(a, k) / 255 : 0), sum = v.reduce((p, c) => p + c, 0); least = Math.min(least, sum / W / W); if (prev) jump = Math.max(jump, v.reduce((p, c, k) => p + Math.abs(c - prev[k]), 0) / 2 / sum); prev = v; }
    check('高光带连续', jump <= T.bandStepChangeMax && least > .002, `每 2° 最多变化 ${pct(jump)}，最少占画面 ${pct(least)}`);
    // 10. 皮肤受光面落回色板
    const base = await at({ debug: 'base', light: [0, 20], off: ['rim', 'outline'] }), fin = await at({ light: [0, 20], off: ['rim', 'outline'] }), q = (y => y * W + (W >> 1))(Math.round(W * .60)), d = gap(base, fin, q);
    check('皮肤对色板', d <= T.skinPaletteMaxDiff, `底色 ${[...base.data.subarray(q * 4, q * 4 + 3)]} 成片 ${[...fin.data.subarray(q * 4, q * 4 + 3)]}`);
    return { shots, logs: s.logs };
  } finally { await s.close(); }
}
(async () => {
  const [g, l] = await Promise.all([suite('webgpu'), suite('webgl2')]);
  W = BIG; for (const k in g.shots) { const a = g.shots[k], b = l.shots[k], e = edges(a), f = edges(b), all = count(i => gap(a, b, i) > 8) / W / W, inner = count(i => !e[i] && !f[i] && gap(a, b, i) > 8) / W / W; check('两后端一致 ' + k, all <= T.backendDiff.allMax && inner <= T.backendDiff.awayFromEdgesMax, `全部 ${pct(all)}，非边缘 ${pct(inner)}`); }
  const bad = [...g.logs, ...l.logs].filter(t => !/ReadPixels/.test(t)); check('控制台无警告', !bad.length, bad.slice(0, 3).join(' | '));
  process.exit(results.every(Boolean) ? 0 : 1);
})().catch(e => { console.error(String(e.stack ?? e).slice(0, 2500)); process.exit(1); });
