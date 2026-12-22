# renderer

用 TSL 写的二次元角色着色，跑在 three.js 的 WebGPURenderer 上，没有 WebGPU 时回退 WebGL 2。不依赖语核酱。暂未发布到 npm。

| 文件 | 内容 |
|---|---|
| `src/init.js` | 建渲染器：重试适配器、如实返回后端、发现显卡失联 |
| `src/textures.js` | 贴图载入（**禁止预乘 alpha**，否则 SDF 的 R 通道会被清零）、Ramp 生成 |
| `src/effects.js` | 每个效果一个函数：Ramp、面部 SDF、描边、眼睛、头发高光、边缘光、GT 曲线 |
| `src/materials.js` | 把效果拼成脸、发、眼、描边材质；全部开关与参数是 uniform，改了即时生效 |
| `src/pipeline.js` | 深度 → HDR 主画面 → 色调映射 |

```js
const { renderer, backend } = await createRenderer({ canvas, onLost });
const u = createCharacterUniforms(), pipe = new CharacterPipeline(renderer, u);
mesh.material = faceMaterial(u, { map, sdfMap, ramp, depthMap: pipe.depthMap });
pipe.setSize(w, h); pipe.render(scene, camera, headNode);
```

网格需要的顶点数据：`_SHADENORMAL`（平滑后的着色法线）、`COLOR_0`（见 docs/plan.md §5.2），头发另需 `_STRANDDIR`。生成示例见 `modeling/demo_head.py`。

**面部 SDF 的编码**：T 是"光从正前往 +X 侧转，转到多少时这一点入影"（0 正前、1 正侧、2 正后），R = clamp(T,0,1)，A = clamp(T−1,0,1)。着色器还原 T = R + A 后只比较一次，所以不需要方案 §6.3 写的 0.88–1.12 混合，边界也不会跳。

检查：`node tests/test_renderer.cjs`，阈值在 `contract/renderer-thresholds.json`。
