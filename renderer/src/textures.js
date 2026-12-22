import { Color, DataTexture, ImageBitmapLoader, LinearFilter, LinearMipmapLinearFilter, NoColorSpace, RGBAFormat, SRGBColorSpace, Texture, ClampToEdgeWrapping, RepeatWrapping } from 'three/webgpu';

/**
 * 载入贴图。贴图的 A 通道存的是数据而不是透明度，必须禁止浏览器预乘 alpha，
 * 否则 A=0 的地方 RGB 会被清零。
 */
export async function loadTexture(url, { srgb = false } = {}) {
  const loader = new ImageBitmapLoader();
  loader.setOptions({ premultiplyAlpha: 'none', colorSpaceConversion: 'none', imageOrientation: 'none' });
  const t = new Texture(await loader.loadAsync(url));
  t.colorSpace = srgb ? SRGBColorSpace : NoColorSpace;
  t.flipY = false;                                    // glTF 约定：V 向下
  t.premultiplyAlpha = false;
  t.wrapS = RepeatWrapping; t.wrapT = ClampToEdgeWrapping;
  t.minFilter = LinearMipmapLinearFilter; t.magFilter = LinearFilter; t.generateMipmaps = true; t.anisotropy = 4;
  t.needsUpdate = true;
  return t;
}

/** Ramp 图：横轴为明暗，每行一种材质。rows 是 [[位置, 颜色], …] 的数组，颜色是乘到底色上的系数。 */
export function makeRamp(rows, width = 512) {
  const data = new Uint8Array(width * rows.length * 4), a = new Color(), b = new Color();
  rows.forEach((stops, y) => {
    for (let x = 0; x < width; x++) {
      const p = x / (width - 1); let i = stops.findIndex(s => s[0] >= p); if (i < 0) i = stops.length - 1;
      const hi = stops[i], lo = stops[Math.max(i - 1, 0)], k = hi[0] === lo[0] ? 0 : (p - lo[0]) / (hi[0] - lo[0]);
      a.set(lo[1]).lerp(b.set(hi[1]), k).getRGB(b, SRGBColorSpace);
      data.set([b.r, b.g, b.b, 1].map(v => Math.round(v * 255)), (y * width + x) * 4);
    }
  });
  const t = new DataTexture(data, width, rows.length, RGBAFormat);
  t.colorSpace = SRGBColorSpace; t.minFilter = t.magFilter = LinearFilter; t.needsUpdate = true;
  return t;
}
