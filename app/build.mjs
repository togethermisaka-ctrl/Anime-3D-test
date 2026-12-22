// 生成可直接托管的静态目录 app/dist：不打包、不压缩，只复制用到的文件（three 按 import 递归收集）。用法: node app/build.mjs
import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
const APP = path.dirname(fileURLToPath(import.meta.url)), D = path.join(APP, 'dist'), T = path.join(APP, 'node_modules/three');
fs.rmSync(D, { recursive: true, force: true }); fs.mkdirSync(D);
for (const [a, b] of [['index.html', 'index.html'], ['src', 'src'], ['../renderer/src', 'renderer'], ['public/demo', 'demo']]) fs.cpSync(path.join(APP, a), path.join(D, b), { recursive: true });
const bare = { three: 'build/three.webgpu.js', 'three/webgpu': 'build/three.webgpu.js', 'three/tsl': 'build/three.tsl.js' }, seen = new Set();
const add = f => {
  if (seen.has(f)) return; seen.add(f); const src = fs.readFileSync(path.join(T, f), 'utf8'), to = path.join(D, 'vendor/three', f);
  fs.mkdirSync(path.dirname(to), { recursive: true }); fs.writeFileSync(to, src);
  for (const [, s] of src.matchAll(/^(?:import|export)[^'"]*?from\s*['"]([^'"]+)['"]/gm)) add(s.startsWith('.') ? path.posix.join(path.posix.dirname(f), s) : bare[s] ?? 'examples/jsm/' + s.replace('three/addons/', ''));
};
for (const k of ['src', 'renderer']) for (const f of fs.readdirSync(path.join(D, k))) for (const [, s] of fs.readFileSync(path.join(D, k, f), 'utf8').matchAll(/from\s*['"](three[^'"]*)['"]/g)) add(bare[s] ?? 'examples/jsm/' + s.replace('three/addons/', ''));
fs.copyFileSync(path.join(T, 'LICENSE'), path.join(D, 'vendor/three/LICENSE')); fs.copyFileSync(path.join(APP, '../LICENSE'), path.join(D, 'LICENSE'));
const size = d => fs.readdirSync(d, { withFileTypes: true }).reduce((n, e) => n + (e.isDirectory() ? size(path.join(d, e.name)) : fs.statSync(path.join(d, e.name)).size), 0);
console.log('dist', (size(D) / 1e6).toFixed(1) + ' MB，three 文件', [...seen].join(' '));
