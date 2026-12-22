set -e
command -v uv >/dev/null || pip install -q uv
uv venv -q --python 3.13 .venv
uv pip install -q --python .venv/bin/python bpy==5.3.1 bpy-vrm-format==4.10.6 numpy pillow
.venv/bin/python -c "import bpy; print(bpy.app.version_string)"
