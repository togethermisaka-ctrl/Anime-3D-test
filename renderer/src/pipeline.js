import { Color, HalfFloatType, Mesh, NearestFilter, NodeMaterial, QuadMesh, RenderTarget } from 'three/webgpu';
import { mix, select, texture, uniform, vec4 } from 'three/tsl';
import { gtTonemap, linearToSrgb } from './effects.js';
import { depthMaterial, updateHeadAxes } from './materials.js';

const OUTLINE_LAYER = 1;
/** 给网格加一层描边外壳，与原网格共用几何。 */
export function addOutline(mesh, material) {
  const o = new Mesh(mesh.geometry, material); o.layers.set(OUTLINE_LAYER); o.name = mesh.name + '_outline'; mesh.add(o); return o;
}
/** 三步：角色深度（给边缘光）→ HDR 主画面 + 描边 → 色调映射与 sRGB。 */
export class CharacterPipeline {
  constructor(renderer, uniforms, { samples = 4, background = '#cfd6e4' } = {}) {
    this.renderer = renderer; this.u = uniforms; this.background = new Color(background); this.samples = samples;
    this.depthRT = new RenderTarget(1, 1, { type: HalfFloatType, minFilter: NearestFilter, magFilter: NearestFilter });
    this.mainRT = new RenderTarget(1, 1, { type: HalfFloatType, samples });
    uniforms.focalY = uniform(1); this.depthMat = depthMaterial();
    const hdr = texture(this.mainRT.texture), g = uniforms.gt;
    const m = new NodeMaterial(), out = mix(hdr.rgb, gtTonemap(hdr.rgb, g.P, g.a, g.m, g.l, g.c), uniforms.on.tonemap).clamp(0, 1);
    // 底色视图显示的是颜色，要做 sRGB 编码；其余调试视图是数据，原样输出
    m.fragmentNode = vec4(select(uniforms.debug.equal(0), linearToSrgb(out), select(uniforms.debug.equal(7), linearToSrgb(hdr.rgb), hdr.rgb)), 1); m.depthTest = m.depthWrite = false;
    this.quad = new QuadMesh(m);
  }
  get depthMap() { return this.depthRT.texture; }
  setSize(w, h) { this.depthRT.setSize(w, h); this.mainRT.setSize(w, h); this.u.viewport.value.set(w, h); }
  render(scene, camera, head, target = null) {
    const r = this.renderer, old = scene.background, oldOverride = scene.overrideMaterial, clear = r.getClearColor(new Color()), alpha = r.getClearAlpha();
    scene.updateMatrixWorld(); updateHeadAxes(this.u, head); this.u.focalY.value = camera.projectionMatrix.elements[5];
    scene.background = null; scene.overrideMaterial = this.depthMat; camera.layers.set(0);
    r.setClearColor(new Color(1e4, 0, 0), 1); r.setRenderTarget(this.depthRT); r.render(scene, camera);
    scene.overrideMaterial = oldOverride; camera.layers.enable(OUTLINE_LAYER);
    r.setClearColor(this.background, 1); r.setRenderTarget(this.mainRT); r.render(scene, camera);
    r.setRenderTarget(target); this.quad.render(r);
    camera.layers.set(0); scene.background = old; r.setClearColor(clear, alpha);
  }
  dispose() { this.depthRT.dispose(); this.mainRT.dispose(); this.quad.material.dispose(); this.depthMat.dispose(); }
}
