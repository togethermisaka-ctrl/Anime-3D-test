# Colab 无头 Chromium 里 WebGPU 不稳定：原因与修法

环境：T4、Chrome for Testing 153.0.8010.12、three 0.188.0。每次运行都新开浏览器。原始记录在 `gpu/results/diag-*`，脚本是 `gpu/webgpu_diag.cjs`。

## 现象
- WebGPU：控制台出现 `A valid external Instance reference no longer exists.`，首次 `requestAdapter()` 返回空。three 只问一次，拿到空就不报错地退回 WebGL 2。
- WebGL 2：`CONTEXT_LOST_WEBGL`，之后回读报 `Unsupported WebGL type: undefined`，或一直等到超时。

## 实测
`vrm.html`，每组每个后端 30 次：

| 做法 | WebGPU 失败 | WebGL 2 失败 | 合计 |
|---|---|---|---|
| 原参数 | 3 | 6 | 9 / 60 |
| 先反复请求适配器，拿到后再开页面 | 0 | 0 | 0 / 60 |
| 加 `--disable-gpu-compositing` | 0 | 0 | 0 / 60 |

预热组 60 次里有 55 次第一次请求为空、第二次成功，最慢等 0.9 秒。

`bench.html`，每组共 20 次，统计首次适配器为空：原参数 9，`--disable-gpu-sandbox` 6，`--disable-gpu-watchdog` 3，`--disable-gpu-compositing` 0。
排除：`--use-angle=gl-egl` 时 WebGL 2 全部失败；`--in-process-gpu` 不支持 Vulkan，WebGPU 全部失败。

## 结论
- 浏览器启动后不久，显卡上下文会丢一次；页面恰好撞上就失败。两种现象同源。
- 关掉 GPU 合成后没有再发生，已写进 `starter/one.cjs` 的真实显卡参数。加这项后适配器仍是 NVIDIA Turing，两个后端的耗时没有明显变化。
- **没有查到 Chromium 内部为什么会丢**；"与 GPU 合成有关"是从对照结果推出的。升级 Chromium 或 three 后要重跑 `gpu/units-webgpu-warm.json`。
- 0/60 不等于永不发生。重试和后端断言都保留。

## 对正式渲染器的启示
用户的浏览器里首次请求也可能为空。渲染器初始化时应自己重试几次 `requestAdapter()` 再决定退回，并把最终后端告诉界面。用户设备上的发生率没有测过。
