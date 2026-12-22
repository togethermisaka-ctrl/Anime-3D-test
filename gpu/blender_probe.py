# SPDX-License-Identifier: GPL-3.0-or-later
"""量 Cycles 在 CPU / CUDA / OPTIX 上的耗时（渲染与降噪分开），并确认显卡真的被启用。用法: python blender_probe.py <CPU|CUDA|OPTIX|EEVEE> <输出png>"""
import bpy, sys, time, os
want, out = sys.argv[-2], os.path.abspath(sys.argv[-1])
bpy.ops.wm.read_factory_settings(use_empty=True); s = bpy.context.scene
bpy.ops.mesh.primitive_monkey_add(); o = bpy.context.object
m = o.modifiers.new('s', 'SUBSURF'); m.levels = m.render_levels = 4
bpy.ops.object.light_add(type='SUN', rotation=(.6, .4, 0)); bpy.context.object.data.energy = 3
bpy.ops.object.camera_add(location=(0, -5, 0), rotation=(1.5708, 0, 0)); s.camera = bpy.context.object
s.render.resolution_x = s.render.resolution_y = 1024; s.render.filepath = out
if want == 'EEVEE':
    s.render.engine = next(e.identifier for e in s.render.bl_rna.properties['engine'].enum_items_static_ui if 'EEVEE' in e.identifier) if hasattr(s.render.bl_rna.properties['engine'], 'enum_items_static_ui') else 'BLENDER_EEVEE'
    used = ['EEVEE']
else:
    s.render.engine = 'CYCLES'; s.cycles.samples = 64; s.cycles.use_adaptive_sampling = False; used = ['CPU']
    if want != 'CPU':
        p = bpy.context.preferences.addons['cycles'].preferences; p.compute_device_type = want; p.get_devices()
        for d in p.devices: d.use = d.type == want
        used = [d.name for d in p.devices if d.use]
        if not used: sys.exit(f'没有可用的 {want} 设备')   # 不允许静默退回 CPU
        s.cycles.device = 'GPU'
t = {}
def shot(tag):
    a = time.time(); bpy.ops.render.render(write_still=True); t[tag] = round(time.time() - a, 2); print('SHOT', want, tag, t[tag], flush=True)
if want == 'EEVEE': shot('first'); shot('second')
else:
    # 默认开着的降噪跑在 CPU 上，会盖过显卡的提速，所以分开量。第一次含内核编译/加载，不算稳定耗时
    s.cycles.use_denoising = False
    if want != 'CPU': shot('first')
    shot('render'); s.cycles.use_denoising = True; s.cycles.denoiser = 'OPENIMAGEDENOISE'; s.cycles.denoising_use_gpu = False; shot('render+cpu_denoise')
    if want != 'CPU': s.cycles.denoising_use_gpu = True; shot('gpu_denoise_first'); shot('render+gpu_denoise')
i = bpy.data.images.load(out); px = list(i.pixels)[::401]
if max(px) - min(px) < .05: sys.exit('画面空白')
print('PROBE', want, used, 'cores', os.cpu_count(), t)
