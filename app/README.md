# app

演示站点：调试面板、灯光转盘、帧率显示。

```bash
npm ci --prefix app
node app/serve.mjs            # 本地开发 http://127.0.0.1:5173/
node app/build.mjs            # 生成 app/dist，静态托管即可
xvfb-run -a node tests/test_page.cjs
```

地址加 `?backend=webgl2` 强制用 WebGL 2。`public/demo/` 由脚本生成：
`python modeling/demo_head.py <human_base_meshes_bundle.blend> app/public/demo`（来源与校验值见 docs/licenses.md）。
