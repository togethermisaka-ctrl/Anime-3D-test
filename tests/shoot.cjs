// 按清单截图。用法: node tests/shoot.cjs <webgpu|webgl2> <清单.json> <输出目录>   清单: [{"id":…, 传给 window.shoot 的参数…}]
// GPU=1 表示真实显卡。也可被 require：open(backend) → {page, close, shoot(参数) → {w, data}}。后端不符即抛错，不接受静默退回。
const fs = require('fs'), path = require('path'), zlib = require('zlib'), root = path.join(__dirname, '..');
const { chromium } = require(require.resolve('playwright', { paths: [root + '/starter', process.cwd(), ...(process.env.NODE_PATH || '').split(':').filter(Boolean)] }));
const COMMON = ['--no-sandbox', '--enable-unsafe-webgpu', '--enable-features=Vulkan'];
const args = b => process.env.GPU ? [...COMMON, '--ignore-gpu-blocklist', '--enable-gpu', '--use-angle=vulkan', '--disable-vulkan-surface', '--disable-gpu-compositing']   // 最后一项见 docs/webgpu-colab.md
  : b === 'webgl2' ? ['--no-sandbox', '--use-angle=swiftshader'] : [...COMMON, '--use-vulkan=swiftshader', '--use-webgpu-adapter=swiftshader'];
async function open(backend, { query = 'test', dir = null, headed = false } = {}) {
  const { serve } = await import(path.join(root, 'app/serve.mjs')), srv = await serve(0, dir);
  const b = await chromium.launch({ headless: !headed, ...(process.env.GPU ? { channel: 'chromium' } : {}), args: args(backend) }), logs = [];
  const close = async () => { await b.close().catch(() => {}); srv.close(); };
  try {
    const page = await b.newPage({ viewport: { width: 1280, height: 720 } });
    page.on('console', m => { if (['error', 'warning'].includes(m.type())) logs.push(m.text().slice(0, 600)); }); page.on('pageerror', e => logs.push('PAGEERROR ' + e.message.slice(0, 600)));
    await page.goto(`http://127.0.0.1:${srv.address().port}/?${query}${backend === 'webgl2' ? '&backend=webgl2' : ''}`);
    if (query.includes('test')) {
      const r = await page.waitForFunction('window.READY', null, { timeout: 40000 }).then(h => h.jsonValue());
      if (r.error) throw Error(r.error); if (r.backend !== backend) throw Error(`要 ${backend}，实际是 ${r.backend}`);
    }
    return { page, logs, close, shoot: async o => { const s = await page.evaluate(o => window.shoot(o), o); return { w: o.size ?? 400, data: Buffer.from(s, 'base64') }; } };
  } catch (e) { await close(); e.message += '\n' + logs.join('\n'); throw e; }
}
const crc = b => { let c = ~0; for (const x of b) { c ^= x; for (let k = 0; k < 8; k++) c = c >>> 1 ^ (c & 1 ? 0xedb88320 : 0); } return ~c >>> 0; };
function png({ w, data }) {
  const h = data.length / 4 / w, raw = Buffer.alloc(h * (w * 3 + 1));
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) data.copy(raw, y * (w * 3 + 1) + 1 + x * 3, (y * w + x) * 4, (y * w + x) * 4 + 3);
  const chunk = (t, d) => { const o = Buffer.alloc(d.length + 12); o.writeUInt32BE(d.length); o.write(t, 4); d.copy(o, 8); o.writeUInt32BE(zlib.crc32 ? zlib.crc32(o.subarray(4, 8 + d.length)) : crc(o.subarray(4, 8 + d.length)), 8 + d.length); return o; };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w); ihdr.writeUInt32BE(h, 4); ihdr.set([8, 2, 0, 0, 0], 8);
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}
module.exports = { open, png };
if (require.main === module) (async () => {
  const [, , backend, list, out] = process.argv, shots = JSON.parse(fs.readFileSync(list)); fs.mkdirSync(out, { recursive: true });
  const s = await open(backend); try { for (const { id, ...o } of shots) fs.writeFileSync(path.join(out, id + '.png'), png(await s.shoot(o))); } finally { await s.close(); }
  console.log('SHOTS', backend, shots.length); if (s.logs.length) console.log(s.logs.slice(0, 8).join('\n'));
})().catch(e => { console.error(String(e.message).slice(0, 3000)); process.exit(1); });
