import { WebGPURenderer, LinearSRGBColorSpace, NoToneMapping } from 'three/webgpu';

/**
 * 显卡进程整个没了时，device.lost 不一定会通知（实测 Chromium 153 软件 WebGPU），画面空白而帧循环照跑。
 * 所以定期等一次"已提交的工作做完"：报错或 8 秒没回音，就当作设备已丢。页面在后台时不查。
 */
function watch(device, report) {
  const check = async () => {
    if (document.visibilityState === 'visible') {
      const r = await Promise.race([device.queue.onSubmittedWorkDone().then(() => 'ok', e => String(e?.message ?? e)), new Promise(f => setTimeout(f, 8000, '没有响应'))]);
      if (r !== 'ok' && document.visibilityState === 'visible') { report({ api: 'WebGPU', message: r, reason: 'unresponsive' }); return; }
    }
    setTimeout(check, 1500);
  };
  setTimeout(check, 500);
}

/**
 * 建渲染器。three 只请求一次显卡适配器，拿到空就悄悄退回 WebGL 2；浏览器刚启动时首次请求可能为空
 * （见 docs/webgpu-colab.md），所以这里先自己多问几次，并把最终后端如实返回。
 */
export async function createRenderer({ canvas, forceWebGL = false, retries = 10, onLost = null } = {}) {
  let tries = 0, ready = false;
  if (!forceWebGL && globalThis.navigator?.gpu) {
    while (!ready && tries < retries) {
      tries++;
      ready = !!(await navigator.gpu.requestAdapter().catch(() => null));
      if (!ready) await new Promise(r => setTimeout(r, 50));
    }
  }
  const renderer = new WebGPURenderer({ canvas, antialias: false, forceWebGL: forceWebGL || !ready });
  let lost = false; const report = info => { if (!lost) { lost = true; onLost?.(info); } }, old = renderer.onDeviceLost;
  renderer.onDeviceLost = info => { old.call(renderer, info); report(info); };
  await renderer.init();
  if (onLost && renderer.backend.isWebGPUBackend) watch(renderer.backend.device, report);
  // 色调映射与 sRGB 编码都在自己的输出 pass 里做，屏幕与离屏截图因此完全一致
  renderer.outputColorSpace = LinearSRGBColorSpace;
  renderer.toneMapping = NoToneMapping;
  return { renderer, backend: renderer.backend.isWebGPUBackend ? 'webgpu' : 'webgl2', adapterTries: tries };
}
