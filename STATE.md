# 当前进度

接手前先读 `docs/plan.md`，尤其是 §3（本地 + Colab、防断联）和 §11（执行规则）。

- **当前里程碑**：M0 地基，未完成（本地部分已完成，Colab 批次进行中）
- **最后通过的检查**：`starter/setup.sh` 与 `tests/test_gpu.py` 在新容器一次通过。真机 T4 上 Cycles 的 OptiX、CUDA 都能识别显卡并出图
- **注意**：首版探针的约 22 秒含默认开启的 CPU 降噪，**不能当作显卡速度**。`gpu/blender_probe.py` 已改成渲染与降噪分开计时，尚未在 Colab 上跑
- **正在做**：同一容器内依次跑 Blender 探针（旧版）→ 续跑测试 → WebGPU 诊断
- **下一步**（都在仓库根目录运行；换了容器要先请用户重新授权，见 plan §3.4）
  1. `colab sessions` 查遗留机器；显示为 `[?]` 的先问用户再关
  2. `python3 gpu/gpu.py`，途中故意 `colab stop -s langcore-gpu` 一次，验证能续跑
  3. `python3 gpu/gpu.py gpu/units-webgpu-diag.json`，查 WebGPU 退回和 WebGL 2 回读失败的原因
  4. `python3 gpu/gpu.py gpu/units-blender.json`，用新探针重测 T4 对 CPU 的提速
  5. 试远端 `google.colab.runtime.unassign()` 能否自动释放机器

## 等用户决定
- 语核酱模型与贴图的许可证（代码已定：Apache-2.0，Blender 脚本 GPL-3.0-or-later）
- 更清晰的头部设定图（正、侧、背、四分之三、张嘴）
