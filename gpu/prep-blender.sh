set -e
command -v uv >/dev/null || pip install -q uv
uv venv -q --python 3.13 .venv
uv pip install -q --python .venv/bin/python bpy==5.3.1 bpy-vrm-format==4.10.6 numpy pillow
try() { .venv/bin/python -c "import bpy; print(bpy.app.version_string)"; }
# bpy 依赖一批 X11 库；镜像里缺了才装
try || { apt-get -qq update || true; DEBIAN_FRONTEND=noninteractive apt-get -qq install -y libxxf86vm1 libxfixes3 libxi6 libxkbcommon0 libsm6 libgl1 libegl1; try; }
# EEVEE 首测报 EGL_BAD_MATCH 后卡死。猜测是镜像没注册 NVIDIA 的 EGL / Vulkan 驱动，缺了就补；装不上不影响 Cycles
D=/usr/lib64-nvidia
[ -e $D/libEGL_nvidia.so.0 ] && {
  mkdir -p /usr/share/glvnd/egl_vendor.d /etc/vulkan/icd.d
  ls /usr/share/glvnd/egl_vendor.d /etc/vulkan/icd.d /usr/share/vulkan/icd.d 2>/dev/null || true
  echo "{\"file_format_version\":\"1.0.0\",\"ICD\":{\"library_path\":\"$D/libEGL_nvidia.so.0\"}}" > /usr/share/glvnd/egl_vendor.d/10_nvidia.json
  echo "{\"file_format_version\":\"1.0.0\",\"ICD\":{\"library_path\":\"$D/libEGL_nvidia.so.0\",\"api_version\":\"1.3.0\"}}" > /etc/vulkan/icd.d/nvidia_icd.json
} || true
