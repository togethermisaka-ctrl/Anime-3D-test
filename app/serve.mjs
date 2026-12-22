// 本地静态服务器，零依赖。node app/serve.mjs [端口]；也被测试脚本复用
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
const APP = path.dirname(fileURLToPath(import.meta.url)), types = { '.js': 'text/javascript', '.mjs': 'text/javascript', '.html': 'text/html; charset=utf-8', '.png': 'image/png', '.glb': 'model/gltf-binary', '.css': 'text/css' };
/** 与发布后的目录一致：/vendor/three → node_modules/three，/renderer → ../renderer/src */
const maps = [['/vendor/three/', path.join(APP, 'node_modules/three/')], ['/renderer/', path.join(APP, '../renderer/src/')], ['/demo/', path.join(APP, 'public/demo/')], ['/', APP + '/']];
export const serve = (port = 0, root = null) => new Promise(ok => {
  const s = http.createServer((q, r) => {
    let u = decodeURIComponent(q.url.split('?')[0]); if (u.endsWith('/')) u += 'index.html';
    const [pre, dir] = root ? ['/', root + '/'] : maps.find(m => u.startsWith(m[0])), f = path.normalize(path.join(dir, u.slice(pre.length)));
    if (!f.startsWith(path.normalize(dir))) { r.writeHead(403).end(); return; }
    fs.readFile(f, (e, d) => { r.writeHead(e ? 404 : 200, { 'content-type': types[path.extname(f)] ?? 'application/octet-stream' }); r.end(d); });
  }).listen(port, '127.0.0.1', () => ok(s));
});
if (process.argv[1] === fileURLToPath(import.meta.url)) { const s = await serve(+(process.argv[2] ?? 5173)); console.log(`http://127.0.0.1:${s.address().port}/`); }
