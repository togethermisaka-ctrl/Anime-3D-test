import { MathUtils, PerspectiveCamera, RenderTarget, Scene, UnsignedByteType } from 'three/webgpu';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GUI } from 'three/addons/libs/lil-gui.module.min.js';
import { CharacterPipeline, DEBUG_VIEWS, EFFECTS, createCharacterUniforms, createRenderer } from '../renderer/index.js';
import { loadCharacter } from './character.js';

const q = new URLSearchParams(location.search), test = q.has('test'), $ = id => document.getElementById(id);
/** 换后端要重开页面；保留网址上别的参数，托管环境可能靠它们。 */
const reopen = (backend, lost = false) => { const n = new URLSearchParams(location.search); n.delete('lost'); n.delete('backend'); if (backend === 'webgl2') n.set('backend', 'webgl2'); if (lost) n.set('lost', '1'); location.search = n.toString(); };
const say = t => { $('msg').textContent = t; };
try {
  const canvas = $('c'), { renderer, backend, adapterTries } = await createRenderer({ canvas, forceWebGL: q.get('backend') === 'webgl2', onLost: info => {
    if (info.reason === 'destroyed' || test) return;
    if (q.get('backend') === 'webgl2') { say('显卡连接断开了，请刷新页面。'); return; }
    reopen('webgl2', true);                       // WebGPU 设备丢了：换 WebGL 2 重开，不留白屏
  } });
  const scene = new Scene(), camera = new PerspectiveCamera(24, 1, .05, 20), u = createCharacterUniforms(), pipe = new CharacterPipeline(renderer, u);
  const char = await loadCharacter(u, pipe); scene.add(char.root);
  const light = { yaw: 35, pitch: 25 }, TARGET = [0, -.055, 0];
  const setLight = (yaw, pitch = light.pitch) => {
    light.yaw = yaw; light.pitch = pitch; const a = MathUtils.degToRad(yaw), b = MathUtils.degToRad(pitch);
    u.lightDir.value.set(Math.sin(a) * Math.cos(b), Math.sin(b), Math.cos(a) * Math.cos(b));
    $('dial').firstElementChild.style.transform = `translate(${Math.sin(a) * 48}px,${Math.cos(a) * 48}px)`; $('dial').setAttribute('aria-valuenow', Math.round(yaw));
  };
  const setView = (yaw, pitch = 0, dist = 1.15) => {
    const a = MathUtils.degToRad(yaw), b = MathUtils.degToRad(pitch);
    camera.position.set(TARGET[0] + Math.sin(a) * Math.cos(b) * dist, TARGET[1] + Math.sin(b) * dist, TARGET[2] + Math.cos(a) * Math.cos(b) * dist); camera.lookAt(...TARGET); camera.updateMatrixWorld();
  };
  setLight(35); setView(0);

  if (test) {
    // 自动检查用：固定镜头、固定光、逐项开关；回读像素，返回左上角为原点的 RGBA
    const targets = new Map();
    window.shoot = async ({ size = 400, view = [0, 0], dist, light: l = [35, 25], off = [], debug = 'final', headYaw = 0, time = 'day' } = {}) => {
      if (!targets.has(size)) targets.set(size, new RenderTarget(size, size, { type: UnsignedByteType, depthBuffer: false }));
      const rt = targets.get(size); pipe.setSize(size, size); camera.aspect = 1; camera.updateProjectionMatrix();
      if (window.shoot.time !== time) { char.setTime(time); window.shoot.time = time; }
      setView(view[0], view[1], dist); setLight(...l); char.root.rotation.y = MathUtils.degToRad(headYaw);
      for (const k of EFFECTS) u.on[k].value = off.includes(k) ? 0 : 1;
      u.debug.value = DEBUG_VIEWS.indexOf(debug); if (u.debug.value < 0) throw Error('没有这个调试视图: ' + debug);
      pipe.render(scene, camera, char.head, rt);
      let p = await renderer.readRenderTargetPixelsAsync(rt, 0, 0, size, size);
      const row = size * 4, o =      // 两个后端都返回紧凑排列，只是 WebGL 2 的行序上下相反
         new Uint8Array(row * size);
      for (let y = 0; y < size; y++) { const k = (backend === 'webgpu' ? y : size - 1 - y) * row; o.set(p.subarray(k, k + row), y * row); }
      let s = ''; for (let i = 0; i < o.length; i += 32768) s += String.fromCharCode(...o.subarray(i, i + 32768)); return btoa(s);
    };
    /** 连续画 n 帧再回读一个像素，得到平均每帧毫秒。 */
    window.bench = async (w, h, n = 60) => {
      const rt = new RenderTarget(w, h, { type: UnsignedByteType, depthBuffer: false }); pipe.setSize(w, h); camera.aspect = w / h; camera.updateProjectionMatrix();
      const sync = () => renderer.readRenderTargetPixelsAsync(rt, 0, 0, 1, 1); pipe.render(scene, camera, char.head, rt); await sync();
      const t = performance.now(); for (let i = 0; i < n; i++) { setView(i); pipe.render(scene, camera, char.head, rt); } await sync(); rt.dispose(); return (performance.now() - t) / n;
    };
    window.READY = { backend, adapterTries, effects: EFFECTS, views: DEBUG_VIEWS };
  } else {
    const ctl = new OrbitControls(camera, canvas); ctl.target.set(...TARGET); ctl.enableDamping = true; ctl.minDistance = .35; ctl.maxDistance = 5; ctl.enablePan = false; ctl.update();
    const state = { debug: 'final', time: 'day', spin: false, turn: false, backend }, names = { ramp: '1 Ramp 明暗', sdf: '2 面部 SDF', outline: '3 描边', eye: '4 眼睛', hairBand: '5 头发高光', rim: '8 边缘光', tonemap: '10 色调映射' };
    const gui = new GUI({ title: '调试面板' }); if (innerWidth < 700) gui.close();
    const f = gui.addFolder('效果开关'); for (const k of EFFECTS) f.add({ get on() { return !!u.on[k].value; }, set on(v) { u.on[k].value = +v; } }, 'on').name(names[k]);
    gui.add(state, 'debug', Object.fromEntries(['成片', '着色法线', '明暗坐标', 'SDF 阈值', '头发高光', '边缘光', '深度', '底色'].map((n, i) => [n, DEBUG_VIEWS[i]]))).name('调试视图').onChange(v => { u.debug.value = DEBUG_VIEWS.indexOf(v); });
    gui.add(state, 'time', { 日: 'day', 夜: 'night' }).name('Ramp').onChange(char.setTime);
    gui.add(state, 'spin').name('光自动绕圈'); gui.add(state, 'turn').name('头自动转'); gui.add(light, 'pitch', -30, 80, 1).name('光的高度').onChange(v => setLight(light.yaw, v));
    gui.add(state, 'backend', { WebGPU: 'webgpu', 'WebGL 2': 'webgl2' }).name('后端').onChange(v => reopen(v));
    const p = gui.addFolder('参数').close(); p.add(u.outlineWidth, 'value', 0, .003, .0001).name('描边宽度'); p.add(u.bandStrength, 'value', 0, 1.5, .01).name('高光强度'); p.add(u.bandCenter, 'value', .2, .95, .01).name('高光高度'); p.add(u.rimStrength, 'value', 0, 1.5, .01).name('边缘光强度'); p.add(u.eyeDepth, 'value', 0, .4, .01).name('虹膜深度'); p.add(u.rampOffset, 'value', -.3, .3, .01).name('明暗偏移');
    const dial = $('dial'), aim = e => { const b = dial.getBoundingClientRect(); setLight(MathUtils.radToDeg(Math.atan2(e.clientX - b.x - b.width / 2, e.clientY - b.y - b.height / 2))); };
    dial.addEventListener('pointerdown', e => { dial.setPointerCapture(e.pointerId); aim(e); }); dial.addEventListener('pointermove', e => { if (dial.hasPointerCapture(e.pointerId)) aim(e); });
    dial.addEventListener('keydown', e => { const d = { ArrowLeft: -5, ArrowRight: 5 }[e.key]; if (d) { setLight(MathUtils.euclideanModulo(light.yaw + d + 180, 360) - 180); e.preventDefault(); } });
    const fit = () => { const near = Math.max(1, .82 / (innerWidth / innerHeight)); if (fit.near !== near) { camera.position.sub(ctl.target).multiplyScalar(near / (fit.near ?? 1)).add(ctl.target); fit.near = near; }   // 竖屏要退远，否则头超出画面
      renderer.setPixelRatio(Math.min(devicePixelRatio, 2)); renderer.setSize(innerWidth, innerHeight, false); const r = renderer.getPixelRatio(); pipe.setSize(Math.round(innerWidth * r), Math.round(innerHeight * r)); camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); $('info').textContent = `${backend === 'webgpu' ? 'WebGPU' : 'WebGL 2'} · ${pipe.mainRT.width}×${pipe.mainRT.height}`; };
    addEventListener('resize', fit); fit();
    if (q.has('lost')) say('WebGPU 运行中断，已改用 WebGL 2。'); else if (backend !== 'webgpu' && q.get('backend') !== 'webgl2') say('这个浏览器用不了 WebGPU，已改用 WebGL 2。');
    let n = 0, t0 = performance.now(), last = t0;
    renderer.setAnimationLoop(t => {
      const dt = Math.min((t - last) / 1000, .1); last = t; if (state.spin) setLight(MathUtils.euclideanModulo(light.yaw + dt * 40 + 180, 360) - 180); if (state.turn) char.root.rotation.y += dt * .6;
      ctl.update(); pipe.render(scene, camera, char.head); n++;
      if (t - t0 > 1000) { $('fps').textContent = `${Math.round(n * 1000 / (t - t0))} 帧/秒`; n = 0; t0 = t; }
    });
  }
} catch (e) { console.error(e); say('载入失败：' + (e?.message ?? e)); window.READY = { error: String(e?.stack ?? e).slice(0, 800) }; }
