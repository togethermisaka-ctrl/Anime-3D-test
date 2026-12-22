set -e
export DEBIAN_FRONTEND=noninteractive
# 必须串行：apt 与 playwright --with-deps 同时跑会抢 dpkg 锁
apt-get -qq update || true
apt-get -qq install -y libvulkan1 vulkan-tools
cd starter                                             # one.cjs 从 starter/node_modules 取依赖并对外提供
npm ci --no-audit --no-fund
npm i --no-save --no-audit --no-fund playwright@1.63.0
npx playwright install-deps chromium
npx playwright install chromium | grep -v % || true
if ! find /usr/share/vulkan /etc/vulkan -name 'nvidia_icd*' 2>/dev/null | grep -q .; then
  mkdir -p /etc/vulkan/icd.d
  echo '{"file_format_version":"1.0.0","ICD":{"library_path":"/usr/lib64-nvidia/libEGL_nvidia.so.0","api_version":"1.3.0"}}' > /etc/vulkan/icd.d/nvidia_icd.json
fi
vulkaninfo --summary 2>/dev/null | grep deviceName | grep -qi tesla   # 没有真实显卡就立即失败
