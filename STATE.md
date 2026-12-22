# 当前进度

接手前先读 `docs/plan.md`，尤其是 §3（本地 + Colab、防断联）和 §11（执行规则）。

- **当前里程碑**：M0 地基，未完成（本地部分已完成，Colab 部分一项都没跑）
- **最后通过的检查**：`starter/setup.sh` 与 `tests/test_gpu.py` 在本地和 GitHub Actions 全新机器上都一次通过。`gpu/gpu.py` 只在模拟环境通过，**未在真实 Colab 上跑过**
- **正在做**：等用户授权 Colab
- **下一步**（都在仓库根目录运行）
  1. 新容器先跑 `starter/setup.sh` 和 `python3 tests/test_gpu.py`（可同时跑）
  2. 请用户授权 Colab（plan §3.4），然后先 `colab sessions` 查遗留机器；显示为 `[?]` 的先问用户再关
  3. `python3 gpu/gpu.py gpu/units-blender.json`，记录 T4 对 CPU 的提速
  4. `python3 gpu/gpu.py`，途中故意 `colab stop -s langcore-gpu` 一次，验证能续跑
  5. plan §8 M0 的 Colab 任务 3（WebGPU 退回的原因）和 4（远端自动释放机器）

## 等用户决定
- 语核酱模型与贴图的许可证（代码已定：Apache-2.0，Blender 脚本 GPL-3.0-or-later）
- 更清晰的头部设定图（正、侧、背、四分之三、张嘴）
