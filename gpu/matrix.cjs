// M1 的真机矩阵。用法: node gpu/matrix.cjs sheet <后端> <视角序号 0-7> <输出.png> | turntable <输出目录> | bench
const fs = require('fs'), path = require('path'), { open, png } = require('../tests/shoot.cjs'), [, , kind, ...a] = process.argv;
const VIEWS = [[0, 0], [30, 5], [60, 5], [90, 0], [135, 5], [180, 10], [0, 35], [-40, -15]], LIGHTS = [...Array(12).keys()].map(i => i * 30 - 180), SZ = 200;
(async () => {
  if (kind === 'sheet') {                                      // 一张图：横向 12 个光向，纵向 全开 + 逐项关闭
    const s = await open(a[0]); try {
      const rows = [[], ...(await s.page.evaluate('window.READY.effects')).map(k => [k])], w = SZ * LIGHTS.length, data = Buffer.alloc(w * SZ * rows.length * 4), blank = [];
      for (const [r, off] of rows.entries()) for (const [c, l] of LIGHTS.entries()) {
        const i = (await s.shoot({ size: SZ, view: VIEWS[+a[1]], light: [l, 25], off })).data; if (new Set(Array.from({ length: 400 }, (_, k) => i.readUInt32LE(((k * 97) % (SZ * SZ)) * 4))).size < 8) blank.push([off, l]);
        for (let y = 0; y < SZ; y++) i.copy(data, ((r * SZ + y) * w + c * SZ) * 4, y * SZ * 4, (y + 1) * SZ * 4);
      }
      fs.writeFileSync(a[2], png({ w, data })); console.log('SHEET', a[0], VIEWS[+a[1]], rows.length * LIGHTS.length, '张，空白', blank.length); if (blank.length) process.exitCode = 5;
    } finally { await s.close(); }
  } else if (kind === 'turntable') {                           // 前半段光绕圈，后半段头转圈
    const s = await open('webgpu'); try { fs.mkdirSync(a[0], { recursive: true });
      for (let i = 0; i < 240; i++) { const t = i % 120 * 3; fs.writeFileSync(path.join(a[0], String(i).padStart(4, '0') + '.png'), png(await s.shoot({ size: 720, view: i < 120 ? [15, 3] : [t, 3], light: i < 120 ? [t, 20] : [t + 40, 25] }))); }
    } finally { await s.close(); } console.log('FRAMES 240');
  } else if (kind === 'bench') {
    for (const b of ['webgpu', 'webgl2']) { const s = await open(b); try { const r = []; for (let i = 0; i < 5; i++) r.push(+(await s.page.evaluate(() => window.bench(1920, 1080, 120))).toFixed(3)); console.log('BENCH', b, '1080p 每帧毫秒', JSON.stringify(r)); } finally { await s.close(); } }
  } else throw Error('未知任务 ' + kind);
})().catch(e => { console.error(String(e.message).slice(0, 2500)); process.exit(1); });
