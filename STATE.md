# 当前进度

接手前先读 `docs/plan.md`，尤其是 §3（本地 + Colab、防断联）和 §11（执行规则）。

- **当前里程碑**：M0 地基已完成；下一个是 M1 渲染器演示（plan §8）
- **最后通过的检查**
  - 本地与 CI：`starter/setup.sh`、`tests/test_gpu.py`（10 个场景）
  - 真机 T4：`gpu/units.json` 4/4 一次通过，两后端 0 像素差异；`gpu/units-blender.json` 4/4；途中关机能续跑；本地驱动被杀后机器自己释放
- **M0 结论**：T4 OptiX 单张 1.2 秒（Colab CPU 43 秒），必须关掉降噪或用 GPU 降噪；WebGPU 不稳定已用 `--disable-gpu-compositing` 解决，见 `docs/webgpu-colab.md`
- **正在做**：无。Colab 已退出登录，没有机器在运行
- **下一步**（都在仓库根目录运行）
  1. 新容器先跑 `starter/setup.sh` 和 `python3 tests/test_gpu.py`（可同时跑）
  2. 取 Blender Human Base Meshes v1.4.1，核对随附许可证并记入 `docs/licenses.md`，用脚本导出 `GEO-head_stylized`
  3. 在 `/renderer` 按 plan §6.3 的顺序实现效果 1–5、8、10；初始化时要自己重试 `requestAdapter()`
  4. 攒够一批再请用户授权 Colab（plan §3.4），开机前先 `colab sessions`

## 等用户决定
- 语核酱模型与贴图的许可证（代码已定：Apache-2.0，Blender 脚本 GPL-3.0-or-later）
- 更清晰的头部设定图（正、侧、背、四分之三、张嘴）
