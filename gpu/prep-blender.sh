set -e
command -v uv >/dev/null || pip install -q uv
uv venv -q --python 3.13 .venv
uv pip install -q --python .venv/bin/python bpy==5.3.1 bpy-vrm-format==4.10.6 numpy pillow
try() { .venv/bin/python -c "import bpy; print(bpy.app.version_string)"; }
# bpy 依赖一批 X11 库；镜像里缺了才装
try || { apt-get -qq update || true; DEBIAN_FRONTEND=noninteractive apt-get -qq install -y libxxf86vm1 libxfixes3 libxi6 libxkbcommon0 libsm6 libgl1 libegl1; try; }
