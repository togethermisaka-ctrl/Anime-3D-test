# 当前进度

接手前先读 `docs/plan.md`，尤其是 §3（本地 + Colab、防断联）和 §11（执行规则）。

- **当前里程碑**：M0 地基，未完成
- **最后通过的检查**：`starter/setup.sh` 本地全部通过；`starter/gpu/gpu.py` 只在模拟环境通过，**未在真实 Colab 上跑过**
- **正在做**：无
- **下一步**
  1. `cd starter && ./setup.sh`
  2. 请用户授权 Colab（plan §3.4），然后先 `colab sessions` 查遗留机器
  3. `python gpu/gpu.py gpu/units-blender.json`，记录 T4 对 CPU 的提速
  4. `python gpu/gpu.py`，途中故意 `colab stop` 一次，验证能续跑
  5. 按 plan §2 建目录，把 `starter/gpu` 搬到 `/gpu`

## 等用户决定
- 语核酱模型与贴图的许可证（代码已定：Apache-2.0，Blender 脚本 GPL-3.0-or-later）
- 更清晰的头部设定图（正、侧、背、四分之三、张嘴）
