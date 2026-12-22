# 当前进度

接手前先读 `docs/plan.md`，尤其是 §3（本地 + Colab、防断联）和 §11（执行规则）。

- **当前里程碑**：M1 渲染器演示，本地部分已完成，**Colab 批次和用户设备的帧率还没有**，所以未完成
- **最后通过的检查**（本机软件渲染）：`tests/test_renderer.cjs` 18 项、`tests/test_page.cjs` 3 项、`starter/setup.sh`、`tests/test_gpu.py`
- **已做**：效果 1–5、8、10，各带开关和调试视图；CC0 演示头；演示页；丢设备自动换 WebGL 2
- **正在做**：等用户授权 Colab
- **下一步**（都在仓库根目录运行）
  1. 新容器先跑 `starter/setup.sh`、`npm ci --prefix app && node app/build.mjs`、上面的测试
  2. 请用户授权 Colab（plan §3.4），`colab sessions` 查遗留，再跑 `python3 gpu/gpu.py gpu/units-m1.json`（20 个单元：验收、页面、性能、两后端 × 8 视角 × 12 光向 × 逐项开关、转台视频）
  3. 用户在自己的电脑和手机上打开演示页，回报左上角的后端与帧率
  4. 用户同意后公开：演示页、npm 包（包名未定）、文章《面部 SDF 用 TSL 怎么写》

## 等用户决定
- 语核酱模型与贴图的许可证（代码已定：Apache-2.0，Blender 脚本 GPL-3.0-or-later）
- 更清晰的头部设定图（正、侧、背、四分之三、张嘴）
