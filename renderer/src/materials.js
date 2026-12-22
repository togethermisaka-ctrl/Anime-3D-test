import { BackSide, Color, DoubleSide, NodeMaterial, Vector2, Vector3 } from 'three/webgpu';
import { Fn, attribute, cameraPosition, cameraViewMatrix, color, dot, float, mix, modelWorldMatrix, modelWorldMatrixInverse, normalView, normalWorld, normalize, positionLocal, positionView, positionWorld, select, smoothstep, step, texture, transformDirection, uniform, uv, varying, vec2, vec3, vec4 } from 'three/tsl';
import * as fx from './effects.js';

/** 效果开关的名字，对应方案 §6.3 的编号。 */
export const EFFECTS = ['ramp', 'sdf', 'outline', 'eye', 'hairBand', 'rim', 'tonemap'];
export const DEBUG_VIEWS = ['final', 'normal', 'shade', 'sdfThreshold', 'hairBand', 'rim', 'depth', 'base'];

/** 一个角色共用的全部 uniform。改 .value 即时生效，不用重编译。 */
export function createCharacterUniforms() {
  return {
    lightDir: uniform(new Vector3(.4, .5, .8).normalize()), lightColor: uniform(new Color(1, 1, 1)),
    headRight: uniform(new Vector3(1, 0, 0)), headUp: uniform(new Vector3(0, 1, 0)), headForward: uniform(new Vector3(0, 0, 1)),
    viewport: uniform(new Vector2(1, 1)), debug: uniform(0),
    on: Object.fromEntries(EFFECTS.map(k => [k, uniform(1)])),
    rampOffset: uniform(.0), rimStrength: uniform(.55), rimWidth: uniform(.0045), rimColor: uniform(new Color('#fff4ea')),
    bandStrength: uniform(.75), bandCenter: uniform(.60), bandColor: uniform(new Color('#9fc4ff')),
    outlineWidth: uniform(.0011), eyeDepth: uniform(.16), gaze: uniform(new Vector2(0, 0)),
    gt: { P: uniform(1), a: uniform(1), m: uniform(.22), l: uniform(.4), c: uniform(1.33) },
  };
}
/** 从头骨节点取三个轴。每帧调用；角色朝 +Z。 */
export function updateHeadAxes(u, head) {
  const e = head.matrixWorld.elements;
  u.headRight.value.set(e[0], e[1], e[2]).normalize(); u.headUp.value.set(e[4], e[5], e[6]).normalize(); u.headForward.value.set(e[8], e[9], e[10]).normalize();
}

const shadeNormal = () => normalize(varying(transformDirection(attribute('_shadenormal', 'vec3'), modelWorldMatrix)));
const base = (u, c) => mix(c, fx.gtInverseShoulder(c, u.gt.P, u.gt.a, u.gt.m, u.gt.l), u.on.tonemap);
const debugPick = (u, final, v) => DEBUG_VIEWS.slice(1).reduceRight((acc, k, i) => select(u.debug.equal(i + 1), v[k] ?? vec3(.0), acc), final);
const viewDir = () => normalize(cameraPosition.sub(positionWorld));
const rimOf = (u, depthMap) => fx.rimLight({ depthMap, normalView, viewZ: positionView.z, lightDirView: cameraViewMatrix.mul(vec4(u.lightDir, 0)).xyz, width: u.rimWidth, focalY: u.focalY, aspect: u.viewport.x.div(u.viewport.y) }).mul(u.on.rim);
/** 关掉 Ramp 时的对照：普通兰伯特。 */
const lit = (u, albedo, coord, ramp, row, lambert) => mix(albedo.mul(lambert.max(0).mul(.75).add(.25)), albedo.mul(fx.sampleRamp(ramp, coord, row)), u.on.ramp).mul(u.lightColor);

function make(u, colorNode, opts = {}) {
  const m = new NodeMaterial(); m.lights = false; m.fog = false; m.fragmentNode = vec4(colorNode, 1); Object.assign(m, opts); return m;
}
export function faceMaterial(u, { map, sdfMap, ramp, row = 0, depthMap }) {
  return make(u, Fn(() => {
    const tex = texture(map, uv()), n = shadeNormal(), albedo = base(u, tex.rgb), soft = fx.halfLambert(n, u.lightDir, u.rampOffset, tex.a);
    const s = fx.faceSdf({ map: sdfMap, uv: uv(), lightDir: u.lightDir, headRight: u.headRight, headForward: u.headForward });
    const coord = mix(soft, mix(s.coord.min(tex.a), soft, s.region), u.on.sdf);
    const rim = rimOf(u, depthMap), c = lit(u, albedo, coord, ramp, row, dot(n, u.lightDir)).add(s.specular.mul(coord).mul(.5).mul(u.on.sdf));
    return debugPick(u, c.add(albedo.mul(u.rimColor).mul(rim).mul(u.rimStrength)), { normal: n.mul(.5).add(.5), shade: vec3(coord), sdfThreshold: vec3(s.threshold.mul(.5)).mul(s.region.oneMinus()), rim: vec3(rim), depth: vec3(positionView.z.negate().fract()), base: tex.rgb });
  })());
}
export function hairMaterial(u, { rootColor, tipColor, ramp, row = 1, depthMap }) {
  return make(u, Fn(() => {
    const vc = attribute('color', 'vec4'), n = shadeNormal(), t = normalize(varying(transformDirection(attribute('_stranddir', 'vec3'), modelWorldMatrix)));
    const shellDark = mix(.62, 1, step(.001, vc.a));                    // 内壳压暗，发束之间才有层次
    const raw = mix(color(rootColor), color(tipColor), smoothstep(.45, 1, uv().y)).mul(vc.a.mul(6.28).sin().mul(.06).add(1)).mul(shellDark), albedo = base(u, raw);
    const coord = fx.halfLambert(n, u.lightDir, u.rampOffset), rim = rimOf(u, depthMap);
    const band = fx.hairBand(n, viewDir(), u.lightDir, t, u.headUp, uv().x, vc.a, u.bandCenter).mul(step(.001, vc.a)).mul(u.on.hairBand);
    const c0 = lit(u, albedo, coord, ramp, row, dot(n, u.lightDir)), litSide = smoothstep(.42, .58, coord), hl = u.bandColor.mul(band).mul(u.bandStrength);
    const c = mix(c0.mul(hl.mul(1.2).add(1)), fx.screenBlend(c0.min(1), hl), litSide);   // 暗部相乘、亮部滤色
    return debugPick(u, c.add(u.rimColor.mul(albedo.mul(.6).add(.12)).mul(rim).mul(u.rimStrength)), { normal: n.mul(.5).add(.5), shade: vec3(coord), hairBand: vec3(band), rim: vec3(rim), depth: vec3(positionView.z.negate().fract()), base: raw });
  })(), { side: DoubleSide });
}
export function eyeMaterial(u, { radius, irisRadius = .0158, top = '#1b3f8f', bottom = '#5fb4f0', ring = '#122247', pupil = '#0c1430', sclera = '#f6f4f5', lid = .30 }) {
  return make(u, Fn(() => {
    const p = positionLocal.div(radius), cam = modelWorldMatrixInverse.mul(vec4(cameraPosition, 1)).xyz, v = normalize(positionLocal.sub(cam)), ir = float(irisRadius / radius);
    const raw = fx.eyeColor(p, v, u.gaze, ir, u.eyeDepth, color(top), color(bottom), color(ring), color(pupil), color(sclera), float(lid), u.on.eye);
    const shade = mix(.62, 1, smoothstep(-.35, .35, dot(u.lightDir, u.headForward)));
    const c = base(u, raw).mul(shade).mul(u.lightColor), hl = fx.eyeHighlight(p, v, ir).mul(u.on.eye);
    return debugPick(u, mix(c, vec3(1.6), hl), { normal: normalWorld.mul(.5).add(.5), shade: vec3(shade), depth: vec3(positionView.z.negate().fract()), base: raw });
  })());
}
/** 睫毛、眉：平涂。 */
export function flatMaterial(u, { color: c }) {
  return make(u, debugPick(u, color(c).mul(u.lightColor), { base: color(c) }), { side: DoubleSide });
}
/** 描边外壳。weight 取顶点色 G，颜色由底色压暗得到。 */
export function outlineMaterial(u, { map = null, tint, darken = .35 }) {
  const c = (map ? texture(map, uv()).rgb.mul(color(tint)) : color(tint)).mul(darken);
  const m = make(u, debugPick(u, c.mul(u.lightColor), { base: c }), { side: BackSide });
  m.vertexNode = fx.outlinePosition({ width: u.outlineWidth, weight: attribute('color', 'vec4').g.mul(u.on.outline), viewportHeight: u.viewport.y });
  return m;
}
/** 深度预渲染：输出线性视距，两个后端数值一致，不必处理各自的深度约定。 */
export const depthMaterial = () => { const m = new NodeMaterial(); m.lights = false; m.fragmentNode = vec4(positionView.z.negate(), 0, 0, 1); m.side = DoubleSide; return m; };
