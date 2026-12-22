// 打开构建后的正式页面。用法: node tests/test_page.cjs [截图目录]   先跑 node app/build.mjs；有窗口的用例需要 DISPLAY（xvfb-run -a）
// 软件 WebGPU 无头上屏必丢设备（Chromium 的限制），正好用来测"丢设备后自动换 WebGL 2"；真正的 WebGPU 上屏用有窗口的浏览器测。
const path = require('path'), { open } = require('./shoot.cjs'), out = process.argv[2], real = !!process.env.GPU;
const cases = [
  { name: '手机 WebGL2', backend: 'webgl2', w: 390, h: 844, want: 'WebGL 2', msg: '' },
  real ? { name: 'WebGPU 上屏', backend: 'webgpu', w: 1280, h: 720, want: 'WebGPU', msg: '' } : { name: '丢设备后恢复', backend: 'webgpu', w: 1280, h: 720, want: 'WebGL 2', msg: 'WebGPU 运行中断，已改用 WebGL 2。', lost: true },
  ...(!real && process.env.DISPLAY ? [{ name: 'WebGPU 上屏', backend: 'webgpu', headed: true, w: 1280, h: 720, want: 'WebGPU', msg: '' }] : []),
];
async function one(c) {
  const s = await open(c.backend, { query: 'x', dir: path.join(__dirname, '../app/dist'), headed: c.headed }), p = s.page;
  try {
    await p.setViewportSize({ width: c.w, height: c.h });
    await p.waitForFunction(w => document.getElementById('info')?.textContent.startsWith(w) && /帧/.test(document.getElementById('fps').textContent), c.want, { timeout: 45000 }).catch(() => { throw Error('没跑起来: ' + s.logs.slice(0, 5).join(' | ')); });
    const msg = await p.textContent('#msg'), yaw = async () => +(await p.getAttribute('#dial', 'aria-valuenow')), y0 = await yaw();
    await p.focus('#dial'); await p.keyboard.press('ArrowRight'); const y1 = await yaw(), d = await p.locator('#dial').boundingBox();
    await p.mouse.click(d.x + d.width * .1, d.y + d.height / 2); const y2 = await yaw();
    const png = await p.screenshot(out ? { path: `${out}/page-${cases.indexOf(c)}.png` } : {});                                   // 白屏的 PNG 很小
    const err = c.lost ? [] : s.logs.filter(l => !/ReadPixels|GPU stall/.test(l)), ok = msg === c.msg && y1 === y0 + 5 && y2 === -90 && png.length > 60000 && !err.length;
    console.log(ok ? '通过' : '失败', c.name, await p.textContent('#info'), `转盘 ${y0}→${y1}→${y2}`, `截图 ${png.length >> 10}KB`, msg, err.slice(0, 3).join(' | ')); return ok;
  } catch (e) { console.log('失败', c.name, String(e.message).slice(0, 600)); return false; } finally { await s.close(); }
}
Promise.all(cases.map(one)).then(r => process.exit(r.every(Boolean) ? 0 : 1), e => { console.error(e); process.exit(1); });
