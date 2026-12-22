# SPDX-License-Identifier: GPL-3.0-or-later
import bpy,math,time,os,sys
from pathlib import Path
O=str(Path(__file__).resolve().parent/'out')+'/'; os.makedirs(O,exist_ok=True)
bpy.ops.wm.read_factory_settings(use_empty=True)
import addon_utils
bpy.ops.preferences.addon_enable(module="io_scene_vrm")
print('blender',bpy.app.version_string,'vrm ok',hasattr(bpy.types.Armature,'vrm_addon_extension'))
arm=bpy.data.armatures.new('A');ao=bpy.data.objects.new('A',arm);S=bpy.context.scene;S.collection.objects.link(ao);bpy.context.view_layer.objects.active=ao
bpy.ops.object.mode_set(mode='EDIT')
B={'hips':((0,0,.9),None),'spine':((0,0,1.0),'hips'),'head':((0,0,1.4),'spine')}
for s,x in(('left',1),('right',-1)):
    B.update({f'{s}UpperLeg':((.1*x,0,.85),'hips'),f'{s}LowerLeg':((.1*x,0,.45),f'{s}UpperLeg'),f'{s}Foot':((.1*x,0,.08),f'{s}LowerLeg'),
     f'{s}UpperArm':((.15*x,0,1.3),'spine'),f'{s}LowerArm':((.4*x,0,1.3),f'{s}UpperArm'),f'{s}Hand':((.62*x,0,1.3),f'{s}LowerArm')})
for n,(h,p) in B.items():
    b=arm.edit_bones.new(n);b.head=h;b.tail=(h[0]+(.08 if 'Arm' in n or 'Hand' in n else 0)*(1 if h[0]>0 else -1),h[1]-(.1 if 'Foot' in n else 0),h[2]+(0 if ('Arm' in n or 'Hand' in n or 'Foot' in n) else .08))
    if p:b.parent=arm.edit_bones[p]
bpy.ops.object.mode_set(mode='OBJECT')
bpy.ops.mesh.primitive_uv_sphere_add(segments=32,ring_count=24,radius=.12,location=(0,0,1.52));m=bpy.context.object;m.name='Face'
bpy.ops.object.transform_apply(location=True)
mat=bpy.data.materials.new('Face');m.data.materials.append(mat)
ex=mat.vrm_addon_extension.mtoon1;ex.enabled=True;ex.pbr_metallic_roughness.base_color_factor=(1,.85,.8,1)
m.shape_key_add(name='Basis')
for k in('jawOpen','eyeBlinkLeft'):
    sk=m.shape_key_add(name=k)
    for i,v in enumerate(m.data.vertices):
        if v.co.z<1.5 and k=='jawOpen': sk.data[i].co.z-=.05
vg=m.vertex_groups.new(name='head');vg.add(range(len(m.data.vertices)),1,'REPLACE');m.parent=ao;md=m.modifiers.new('a','ARMATURE');md.object=ao
e=ao.data.vrm_addon_extension;e.spec_version='1.0'
hb=e.vrm1.humanoid.human_bones
import re
for n in B: getattr(hb,re.sub('([A-Z])',lambda q:'_'+q[1].lower(),n)).node.bone_name=n
e.vrm1.meta.vrm_name='probe';a=e.vrm1.meta.authors.add();a.value='x'
for k in('jawOpen','eyeBlinkLeft'):
    c=e.vrm1.expressions.custom.add();c.custom_name=k;b=c.morph_target_binds.add();b.node.mesh_object_name=m.name;b.index=k;b.weight=1
t=time.time();print(bpy.ops.export_scene.vrm(filepath=O+'p.vrm',armature_object_name='A'),'export s',round(time.time()-t,2),os.path.getsize(O+'p.vrm'))
cam=bpy.data.cameras.new('c');co=bpy.data.objects.new('c',cam);S.collection.objects.link(co);co.location=(0,-1,1.5);co.rotation_euler=(math.pi/2,0,0);S.camera=co
l=bpy.data.objects.new('l',bpy.data.lights.new('l','SUN'));l.rotation_euler=(.6,0,.6);S.collection.objects.link(l);l.data.energy=3
S.render.resolution_x=S.render.resolution_y=512;S.render.engine='CYCLES';S.cycles.device='CPU';S.cycles.samples=16;S.render.filepath=O+'cy.png'
t=time.time();bpy.ops.render.render(write_still=True);print('cycles s',round(time.time()-t,2))
