// 打开构建后的正式页面（桌面与手机尺寸），确认能跑起来、控件可用、没有报错。用法: node tests/test_page.cjs [截图目录]
const path = require('path'), { open } = require('./shoot.cjs'), out = process.argv[2];
(async () => {
  let bad = 0;
  await Promise.all([['webgpu', 1280, 720], ['webgl2', 390, 844]].map(async ([b, w, h]) => {
    const s = await open(b, { query: 'x', dir: path.join(__dirname, '../app/dist') }), p = s.page;
    try {
      await p.setViewportSize({ width: w, height: h }); await p.waitForFunction(() => /帧/.test(document.getElementById('fps').textContent), null, { timeout: 40000 });
      const info = await p.textContent('#info'), msg = await p.textContent('#msg'), yaw = () => p.getAttribute('#dial', 'aria-valuenow'), y0 = await yaw();
      await p.focus('#dial'); await p.keyboard.press('ArrowRight'); const k = await yaw();
      const d = await p.locator('#dial').boundingBox(); await p.mouse.click(d.x + d.width * .1, d.y + d.height / 2); const y1 = await yaw();
      const over = await p.evaluate(() => document.documentElement.scrollWidth > innerWidth), err = s.logs.filter(l => !/ReadPixels|GPU stall/.test(l));
      if (out) await p.screenshot({ path: `${out}/page-${b}.png` });
      const ok = !msg && +k === +y0 + 5 && y1 === '-90' && !over && !err.length && info.startsWith(b === 'webgpu' ? 'WebGPU' : 'WebGL 2'); if (!ok) bad++;
      console.log(ok ? '通过' : '失败', b, `${w}×${h}`, info, `转盘 ${y0}→${k}→${y1}`, msg, err.slice(0, 3).join(' | '));
    } finally { await s.close(); }
  }));
  process.exit(bad ? 1 : 0);
})().catch(e => { console.error(String(e.stack ?? e).slice(0, 2000)); process.exit(1); });
