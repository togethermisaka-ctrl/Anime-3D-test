# gpu

Colab 批量任务的驱动，见 docs/plan.md §3。先登录（§3.4），再在仓库根目录运行：

```bash
colab sessions                             # 先查有没有遗留机器
python gpu/gpu.py                          # WebGPU 验收，需先跑过 starter/setup.sh 生成 out/p.vrm
python gpu/gpu.py gpu/units-blender.json   # Blender 显卡探针
```

- 清单里的 `files` 和 `cmd` 都相对仓库根目录；机器上只有 `files` 列出的文件。
- 结果写进 `gpu/results/`，随手提交；`*.bin` 原始像素不进仓库。
- 驱动报告"本地没有记录的机器"时先问用户，不要直接关：可能是换容器前遗留的，也可能是用户自己在网页里开的。
