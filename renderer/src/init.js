import { WebGPURenderer, LinearSRGBColorSpace, NoToneMapping } from 'three/webgpu';

/**
 * 建渲染器。three 只请求一次显卡适配器，拿到空就悄悄退回 WebGL 2；浏览器刚启动时首次请求可能为空
 * （见 docs/webgpu-colab.md），所以这里先自己多问几次，并把最终后端如实返回。
 */
export async function createRenderer({ canvas, forceWebGL = false, retries = 10 } = {}) {
  let tries = 0, ready = false;
  if (!forceWebGL && globalThis.navigator?.gpu) {
    while (!ready && tries < retries) {
      tries++;
      ready = !!(await navigator.gpu.requestAdapter().catch(() => null));
      if (!ready) await new Promise(r => setTimeout(r, 50));
    }
  }
  const renderer = new WebGPURenderer({ canvas, antialias: false, forceWebGL: forceWebGL || !ready });
  await renderer.init();
  // 色调映射与 sRGB 编码都在自己的输出 pass 里做，屏幕与离屏截图因此完全一致
  renderer.outputColorSpace = LinearSRGBColorSpace;
  renderer.toneMapping = NoToneMapping;
  return { renderer, backend: renderer.backend.isWebGPUBackend ? 'webgpu' : 'webgl2', adapterTries: tries };
}
