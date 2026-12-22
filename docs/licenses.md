# 许可证清单

引入任何依赖或素材之前先核对，再记到这里。"依据"写明核对了什么；没核对的写"未核对"，发布前必须清零。

## 随仓库或发布物分发

目前没有分发任何第三方代码或素材。

## 运行时依赖

| 名称 | 版本 | 许可证 | 依据 |
|---|---|---|---|
| three | 0.188.0 | MIT | 包内 `package.json` |
| @pixiv/three-vrm（含同版本子包） | 3.6.1 | MIT | 包内 `package.json` 与 `package-lock.json` |
| @mediapipe/tasks-vision | 1.5.0 | Apache-2.0 | 包内 `package.json` |
| MediaPipe `face_landmarker.task` 模型 | float16/1 | **未核对** | 运行时下载，不进仓库；发布演示前核对 |

## 只在开发与建模时使用

| 名称 | 版本 | 许可证 | 依据 |
|---|---|---|---|
| bpy | 5.3.1 | GPL-3.0 | wheel 元数据。`import bpy` 的脚本因此用 GPL-3.0-or-later |
| bpy-vrm-format | 4.10.6 | MIT OR GPL-3.0-or-later | wheel 元数据 |
| numpy | 不锁 | BSD-3-Clause 等宽松许可 | wheel 元数据（2.5.5） |
| pillow | 不锁 | MIT-CMU | wheel 元数据（13.0.0） |
| playwright | 1.63.0 | Apache-2.0 | 包内 `package.json` |
| google-colab-cli | 0.8.1 | Apache-2.0 | wheel 元数据 |
| keyrings.alt | 不锁 | MIT | wheel 元数据 |

## 测试素材

| 名称 | 许可证 | 处理 |
|---|---|---|
| MediaPipe 示例人像 `portrait.jpg` | **未核对** | `starter/setup.sh` 运行时从 Google 下载，不进仓库，也不用于演示和宣传 |

## 计划使用，尚未引入

| 名称 | 许可证 | 状态 |
|---|---|---|
| Blender Human Base Meshes v1.4.1 | 方案记为 CC0 | 引入时核对随附许可文件 |
| 语核酱 Live2D 拆件与设定图 | 用户为权利人，许可证待定 | 只用美术素材；同仓库的 AGPL-3.0 代码不搬 |
