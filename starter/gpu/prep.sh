set -e
export DEBIAN_FRONTEND=noninteractive
# 必须串行：apt 与 playwright --with-deps 同时跑会抢 dpkg 锁
apt-get -qq update || true
apt-get -qq install -y libvulkan1 vulkan-tools
npm init -y >/dev/null
npm i --no-audit --no-fund three@0.188.0 @pixiv/three-vrm@3.6.1 playwright
npx playwright install-deps chromium
npx playwright install chromium | grep -v % || true
if ! find /usr/share/vulkan /etc/vulkan -name 'nvidia_icd*' 2>/dev/null | grep -q .; then
  mkdir -p /etc/vulkan/icd.d
  echo '{"file_format_version":"1.0.0","ICD":{"library_path":"/usr/lib64-nvidia/libEGL_nvidia.so.0","api_version":"1.3.0"}}' > /etc/vulkan/icd.d/nvidia_icd.json
fi
vulkaninfo --summary 2>/dev/null | grep deviceName | grep -qi tesla   # 没有真实显卡就立即失败
