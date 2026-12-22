// 每个效果一个独立函数：只吃节点、只吐节点，不依赖角色、材质或管线。编号对应 docs/plan.md §6.3。
import { Fn, abs, acos, cameraProjectionMatrix, clamp, dot, exp, float, floor, fract, fwidth, length, max, min, mix, modelViewMatrix, normalLocal, normalize, positionLocal, pow, screenUV, sin, smoothstep, sqrt, step, texture, transformNormalToView, vec2, vec3, vec4 } from 'three/tsl';

/** 1. 半兰伯特明暗坐标，0 最暗 1 最亮，0.5 是明暗交界。fixedShadow 是贴图里画死的阴影，取较暗值。 */
export const halfLambert = (normal, lightDir, offset = 0, fixedShadow = 1) => min(dot(normal, lightDir).mul(.5).add(.5).add(offset), fixedShadow).clamp(0, 1);
/** 1. 查 Ramp 的某一行。取行中心，避免与邻行混色。 */
export const sampleRamp = (ramp, coord, row) => texture(ramp, vec2(coord.clamp(.002, .998), float(row).add(.5).div(ramp.image.height))).rgb;

/**
 * 2. 面部 SDF。贴图记录"光从正前往 +右 转，转到多少时这一点入影"，记为 T（0 正前、1 正侧、2 正后）：
 * R = clamp(T,0,1)，A = clamp(T-1,0,1)，所以 T = R + A，正反两半圈天然连续，不必另做混合。
 * 光在左侧时把 U 镜像。只用光在头部水平面内的方向，俯仰不影响脸上的明暗形状。
 * 返回 { coord: 与半兰伯特同义的明暗坐标, threshold: T, region, specular }。
 */
export const faceSdf = ({ map, uv, lightDir, headRight, headForward, softness = .035 }) => {
  const r = dot(lightDir, headRight), f = dot(lightDir, headForward);
  const side = max(abs(r), .05);                                       // 至少偏一点，让鼻侧始终有影
  const angle = acos(clamp(f.div(sqrt(side.mul(side).add(f.mul(f)))), -1, 1)).div(Math.PI / 2);
  const t = texture(map, vec2(mix(uv.x.oneMinus(), uv.x, step(0, r)), uv.y));
  const T = t.r.add(t.a), w = max(fwidth(T), softness);
  return { coord: smoothstep(w.negate(), w, T.sub(angle)), threshold: T, region: t.g, specular: t.b };
};

/**
 * 3. 描边：反向外壳的顶点位置（裁剪空间）。沿视空间法线 XY 外扩；宽度按米计，
 * 再夹在 [minPx, maxPx] 个像素之间，所以拉近不变粗、拉远不消失。
 */
export const outlinePosition = ({ width, weight, minPx = .7, maxPx = 3, viewportHeight, push = .0004 }) => {
  const p = modelViewMatrix.mul(vec4(positionLocal, 1)), n = transformNormalToView(normalLocal);
  const px = p.z.negate().mul(2).div(cameraProjectionMatrix.element(1).element(1)).div(viewportHeight);   // 这个深度上一像素有多少米
  const w = clamp(float(width), px.mul(minPx), px.mul(maxPx)).mul(weight);
  const dir = n.xy.div(max(length(n.xy), 1e-4));
  return cameraProjectionMatrix.mul(vec4(p.xy.add(dir.mul(w)), p.z.sub(push), 1));
};

/**
 * 4. 眼睛。眼球是一段球面，虹膜是球内的一个平面：把视线延长到那个平面再取色，就有了凹陷感。
 * p、viewDir 都在眼球局部空间（+Z 朝前，单位为眼球半径）；viewDir 从相机指向表面。
 */
export const eyeColor = Fn(([p, viewDir, gaze, irisR, depth, top, bottom, ring, pupil, sclera, lid, enabled]) => {
  const plane = sqrt(irisR.mul(irisR).oneMinus()).sub(depth);
  const hit = p.xy.add(viewDir.xy.mul(plane.sub(p.z).div(min(viewDir.z, -.25))));
  const q = mix(p.xy, hit, enabled).sub(gaze).div(irisR), d = length(q.mul(vec2(1.06, .94))), aa = fwidth(d).max(.012);
  const v = q.y.mul(.5).add(.5).clamp(0, 1);
  let c = mix(bottom, top, smoothstep(.15, .85, v));
  c = c.mul(sin(q.x.div(q.y.sub(.1).abs().add(.35)).mul(26)).mul(.05).add(1));                 // 虹膜纹
  c = mix(c, bottom.mul(1.5).min(1), smoothstep(.62, .0, length(q.sub(vec2(0, -.62)).mul(vec2(.8, 1.5)))).mul(.75));   // 底部反光
  c = mix(c, pupil, smoothstep(aa, aa.negate(), length(q.mul(vec2(1.15, .9))).sub(.40)));
  c = mix(c, ring, smoothstep(aa.negate(), aa, d.sub(.86)));
  const white = mix(sclera, sclera.mul(vec3(.80, .83, .94)), smoothstep(.55, .95, length(p.xy)));
  c = mix(c, white, smoothstep(aa.negate(), aa, d.sub(1)));
  return c.mul(mix(1, .58, smoothstep(lid.sub(.10), lid.add(.06), p.y)));                      // 上眼睑投影
});
/** 4. 眼睛高光层：贴在角膜上，不受光照影响；随视线轻微滑动。返回 0–1 的遮罩。 */
export const eyeHighlight = Fn(([p, viewDir, irisR]) => {
  const q = p.xy.add(viewDir.xy.mul(.10)).div(irisR);
  const a = length(q.sub(vec2(-.36, .42)).mul(vec2(1, .82))).sub(.25), b = length(q.sub(vec2(.36, -.40))).sub(.11);
  const w = fwidth(q.x).max(.02);
  return max(smoothstep(w, w.negate(), a), smoothstep(w, w.negate(), b).mul(.8));
});

/** 不用 sin：大数的 sin 在各家显卡上精度不同，会让两个后端画面不一致。 */
const hash = x => { const a = fract(x.mul(.1031)), b = a.mul(a.add(33.33)); return fract(b.mul(b.add(b))); };
/** 一维平滑噪声。 */
const noise1 = Fn(([x]) => { const i = floor(x), f = fract(x), u = f.mul(f).mul(f.mul(-2).add(3)); return mix(hash(i), hash(i.add(1)), u); });
/**
 * 5. 头发高光环。用着色法线在头部上方向的分量当高度，三层由宽到窄叠成一条带；
 * 高度随相机俯仰移动，发束编号与两层噪声把边缘打散成锯齿状。返回 0–1 强度。
 */
export const hairBand = Fn(([normal, viewDir, lightDir, tangent, headUp, uvAcross, strandId, center]) => {
  const strand = floor(strandId.mul(255).add(.5));                     // 插值后的编号有微小抖动，不取整会被哈希放大成颗粒
  const pitch = dot(viewDir, headUp), nv = dot(normal, viewDir).clamp(0, 1);
  const jag = noise1(uvAcross.mul(5).add(strand.mul(7))).sub(.5).mul(.11).add(noise1(uvAcross.mul(13).add(strand.mul(11))).sub(.5).mul(.035)).add(hash(strand).sub(.5).mul(.05));
  const h = dot(normal, headUp).add(jag).sub(center.add(pitch.mul(.42)).add(nv.oneMinus().mul(.10)));
  const band = (w, s) => smoothstep(w, w * s, abs(h));
  const sum = band(.14, .55).mul(.28).add(band(.085, .6).mul(.32)).add(band(.040, .6).mul(.40));
  const half = normalize(viewDir.add(lightDir)), th = dot(tangent, half), aniso = sqrt(th.mul(th).oneMinus().max(0));
  return sum.mul(smoothstep(.15, .55, nv)).mul(aniso.mul(.5).add(.5));
});
/** 5. 滤色混合：亮部加高光但不过曝。 */
export const screenBlend = (a, b) => a.oneMinus().mul(b.oneMinus()).oneMinus();

/**
 * 8. 屏幕空间边缘光。沿视空间法线 XY 偏移去采样角色深度，若那里明显更远，就是轮廓。
 * depthMap 存线性视距（米），背景为很大的数。返回 0–1 强度。
 */
export const rimLight = ({ depthMap, normalView, viewZ, lightDirView, width = .004, threshold = .018, focalY, aspect }) => {
  const dist = viewZ.negate();
  const off = normalView.xy.div(max(length(normalView.xy), 1e-3)).mul(focalY.mul(.5).mul(width).div(max(dist, .35)));
  const other = texture(depthMap, screenUV.add(vec2(off.x.div(aspect), off.y.negate()))).r;
  const edge = smoothstep(threshold, threshold * 2, other.sub(dist));
  const back = lightDirView.z.negate().mul(.5).add(.5), side = dot(normalize(vec3(normalView.xy, .001)), normalize(vec3(lightDirView.xy, .001))).mul(.5).add(.5);
  return edge.mul(mix(.35, 1, back)).mul(smoothstep(.35, .8, side));
};

/** 10. GT 曲线（Uchimura 2017 的公开公式）：趾部幂函数、中段直线、肩部指数。逐通道。 */
export const gtTonemap = Fn(([x, P, a, m, l, c]) => {
  const l0 = P.sub(m).mul(l).div(a), S0 = m.add(l0), S1 = m.add(a.mul(l0)), C2 = a.mul(P).div(P.sub(S1));
  const w0 = smoothstep(0, m, x).oneMinus(), w2 = step(S0, x), w1 = float(1).sub(w0).sub(w2);
  const toe = m.mul(pow(x.max(0).div(m), vec3(c))), line = m.add(a.mul(x.sub(m))), shoulder = P.sub(P.sub(S1).mul(exp(C2.negate().mul(x.sub(S0)).div(P))));
  return toe.mul(w0).add(line.mul(w1)).add(shoulder.mul(w2));
});
/** 10. 肩部的反函数。底色先过它，受光面经 GT 曲线后就落回原色板，不会发灰。 */
export const gtInverseShoulder = Fn(([y, P, a, m, l]) => {
  const l0 = P.sub(m).mul(l).div(a), S0 = m.add(l0), S1 = m.add(a.mul(l0)), C2 = a.mul(P).div(P.sub(S1));
  const inv = S0.sub(P.div(C2).mul(P.sub(y.min(.985)).div(P.sub(S1)).log()));
  return mix(y, inv, step(S1, y));
});
export const linearToSrgb = c => mix(c.mul(12.92), pow(c.max(1e-5), vec3(1 / 2.4)).mul(1.055).sub(.055), step(.0031308, c));
