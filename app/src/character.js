import { Color, Group } from 'three/webgpu';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { addOutline, eyeMaterial, faceMaterial, flatMaterial, hairMaterial, loadTexture, makeRamp, outlineMaterial } from '../renderer/index.js';

// 每行：[明暗坐标, 乘到底色上的系数]。0.5 附近是明暗交界，皮肤在那里多一条暖色过渡
const RAMP = { day: [
  [[0, '#e2bec6'], [.40, '#eac9cc'], [.47, '#f3bba9'], [.53, '#ffe0d2'], [.56, '#ffffff'], [1, '#ffffff']],
  [[0, '#7d86b6'], [.44, '#8f99c8'], [.50, '#b9c0e2'], [.54, '#ffffff'], [1, '#ffffff']],
], night: [
  [[0, '#6f6aa6'], [.40, '#7f79b4'], [.47, '#a184b4'], [.53, '#c3b4dc'], [.56, '#d3cdf0'], [1, '#d9d4f4']],
  [[0, '#3f4788'], [.44, '#4d579b'], [.50, '#7d86c4'], [.54, '#c3caf2'], [1, '#c9d0f6']],
] };

export async function loadCharacter(u, pipeline, base = './demo/') {
  const [gltf, map, sdfMap] = await Promise.all([new GLTFLoader().loadAsync(base + 'head.glb'), loadTexture(base + 'face_color.png', { srgb: true }), loadTexture(base + 'face_sdf.png')]);
  const root = new Group(), head = gltf.scene.getObjectByName('Head'); root.add(head);
  const ramps = Object.fromEntries(Object.entries(RAMP).map(([k, r]) => [k, makeRamp(r)])), ramp = makeRamp(RAMP.day);
  const get = n => head.getObjectByName(n), depthMap = pipeline.depthMap;
  const face = get('Face'), hair = get('Hair');
  face.material = faceMaterial(u, { map, sdfMap, ramp, depthMap });
  hair.material = hairMaterial(u, { rootColor: '#27355f', tipColor: '#3f74c8', ramp, depthMap });
  for (const n of ['Eye_L', 'Eye_R']) { const e = get(n); e.geometry.computeBoundingBox(); e.material = eyeMaterial(u, { radius: e.geometry.boundingBox.max.z }); }
  get('Lash').material = flatMaterial(u, { color: '#1c1a2b' }); get('Brow').material = flatMaterial(u, { color: '#27304f' });
  addOutline(face, outlineMaterial(u, { map, tint: '#c98476', darken: .45 })); addOutline(hair, outlineMaterial(u, { tint: '#1a2344', darken: .55 }));
  head.traverse(o => { o.frustumCulled = false; });
  const setTime = k => { ramp.image.data.set(ramps[k].image.data); ramp.needsUpdate = true; u.lightColor.value = new Color(1, 1, 1); };
  return { root, head, setTime };
}
