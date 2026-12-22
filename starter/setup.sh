#!/usr/bin/env bash
# 验证：脚本建模 → VRM 导出 → 双后端渲染 → 无头面捕。需要 uv、node、Playwright + Chromium。
set -euo pipefail
cd "$(dirname "$0")"; mkdir -p out
[ -d .venv ] || uv venv -q --python 3.13 .venv
uv pip install -q --python .venv/bin/python bpy==5.3.1 bpy-vrm-format==4.10.6 numpy pillow
[ -f package.json ] || npm init -y >/dev/null
npm i --no-audit --no-fund three@0.188.0 @pixiv/three-vrm@3.6.1 @mediapipe/tasks-vision@1.5.0
[ -f out/portrait.jpg ] || curl -sfL -o out/portrait.jpg https://storage.googleapis.com/mediapipe-assets/portrait.jpg
[ -f face_landmarker.task ] || curl -sfL -o face_landmarker.task https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task
.venv/bin/python probe_vrm.py > out/blender.log 2>&1; tail -1 out/blender.log
.venv/bin/python make_cam.py cam
node one.cjs vrm.html webgpu "$PWD/out/px0.bin" & a=$!
node one.cjs vrm.html webgl2 "$PWD/out/px1.bin" & b=$!
node one.cjs face.html any & c=$!
wait $a; wait $b; wait $c
.venv/bin/python make_cam.py compare
