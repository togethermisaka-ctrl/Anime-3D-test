# SPDX-License-Identifier: GPL-3.0-or-later
"""M1 演示头：CC0 的 GEO-head_stylized + 程序生成的眼、睫毛、眉、头发，附脸部颜色图与面部 SDF 阈值图。
用法: python modeling/demo_head.py <human_base_meshes_bundle.blend> <输出目录>
坐标: 米，glTF 约定（+Y 上，+Z 前，角色左手边 +X），原点在颅骨中心。输出逐字节可复现。"""
import json, math, struct, sys
from pathlib import Path
import bpy, numpy as np
from mathutils.bvhtree import BVHTree
from PIL import Image
SRC, OUT = sys.argv[-2], Path(sys.argv[-1]); OUT.mkdir(parents=True, exist_ok=True)
TEX = 1024
unit = lambda v: v / np.maximum(np.linalg.norm(v, axis=-1, keepdims=True), 1e-9)
smooth = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b - a), 0, 1))

# ---------- 读取 ----------
with bpy.data.libraries.load(SRC, link=False) as (a, b): b.collections = ['Head - Stylized']
hd = bpy.data.objects['GEO-head_stylized']; hd.data.calc_loop_triangles()
raw = np.array([v.co for v in hd.data.vertices], float); F = np.array([t.vertices for t in hd.data.loop_triangles])
P = np.stack([raw[:, 0], raw[:, 2], -raw[:, 1]], 1)                       # Blender → glTF
top = P[:, 1].max(); skull = P[(P[:, 1] > top - .13)]                      # 只取头顶一段，避开耳朵
C = np.array([0, top - .125, (skull[:, 2].min() + skull[:, 2].max()) / 2]); P -= C
R = np.array([np.abs(skull[:, 0]).max(), .125, np.ptp(skull[:, 2]) / 2])
def eye_center(n):
    o = bpy.data.objects[n]; q = np.array([v.co for v in o.data.vertices], float) + np.array(o.location) - np.array(hd.location)
    m = (q.min(0) + q.max(0)) / 2                                         # 用包围盒中心：眼球前部顶点更密，平均值会偏前
    return np.array([m[0], m[2], -m[1]]) - C, np.ptp(q[:, 0]) / 2
EL, ER = eye_center('GEO-head_stylized.eye.L'), eye_center('GEO-head_stylized.eye.R'); er = EL[1]; ey = EL[0][1]
print('颅半径', R.round(4), '眼心', EL[0].round(4), '眼半径', round(er, 4), '范围', P.min(0).round(3), P.max(0).round(3))

# ---------- 脸：柔化写实的鼻子，再算着色法线 ----------
E = np.unique(np.sort(np.concatenate([F[:, [0, 1]], F[:, [1, 2]], F[:, [2, 0]]]), 1), axis=0); deg = np.bincount(E.ravel(), minlength=len(P))[:, None]
def lap(v): s = np.zeros_like(v); np.add.at(s, E[:, 0], v[E[:, 1]]); np.add.at(s, E[:, 1], v[E[:, 0]]); return s / deg
MY = ey - .083                                                            # 嘴缝高度（由正面渲染图量出）
front = smooth(.02, .06, P[:, 2])
w = (front * smooth(.05, .03, np.abs(P[:, 0])) * smooth(ey - .02, ey - .04, P[:, 1]) * smooth(MY + .014, MY + .026, P[:, 1]))[:, None]    # 不碰嘴：唇缝是开口边界，一平滑就张开
for _ in range(10): P += w * .5 * (lap(P) - P)
def vnormals(P, F):
    n = np.zeros_like(P); f = np.cross(P[F[:, 1]] - P[F[:, 0]], P[F[:, 2]] - P[F[:, 0]])
    for k in range(3): np.add.at(n, F[:, k], f)
    return unit(n)
N = vnormals(P, F); SN = N.copy()
for _ in range(40): SN = unit(SN * .4 + lap(SN) * .6)
facew = smooth(-.01, .03, P[:, 2]) * smooth(MY - .05, MY - .03, P[:, 1])   # 1 = 正脸
SN = unit(SN * (1 - .45 * facew[:, None]) + .45 * facew[:, None] * unit(P / R ** 2 * [1, .55, 1]))
SN[:, 0] = np.where(np.abs(P[:, 0]) < 1e-6, 0, SN[:, 0]); SN = unit(SN)

# ---------- 左右对称的柱面 UV，正脸密度是平均的 1.6 倍 ----------
g = lambda t: 1.6 * t / (1 + .6 * t)
y0, y1 = P[:, 1].min(), P[:, 1].max()
def uv_of(p):
    a = np.arctan2(p[..., 0], p[..., 2]) / math.pi
    return np.stack([.5 + .5 * np.sign(a) * g(np.abs(a)), 1 - (p[..., 1] - y0) / (y1 - y0)], -1)   # glTF: v 向下
cor = uv_of(P)[F]; wrap = np.ptp(cor[..., 0], axis=1) > .5
cor[wrap, :, 0] = np.where(cor[wrap, :, 0] < .5, cor[wrap, :, 0] + 1, cor[wrap, :, 0])
key, first, inv = np.unique(np.concatenate([F.reshape(-1, 1), np.round(cor.reshape(-1, 2) * 1e6)], 1), axis=0, return_index=True, return_inverse=True)
VI, UV, FI = F.reshape(-1)[first], cor.reshape(-1, 2)[first], inv.reshape(-1, 3)

# ---------- 栅格化到 UV：同一像素多层时取最外层 ----------
def raster(att):
    img = np.zeros((TEX, TEX, att.shape[1])); rad = np.full((TEX, TEX), -1.); r = np.hypot(P[:, 0], P[:, 2])[VI]; q = UV * TEX - .5
    for f in FI:
        a, b, c = q[f]; d = (b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1])
        if abs(d) < 1e-9: continue
        x0, v0 = np.maximum(np.floor(q[f].min(0)).astype(int), 0); x1, v1 = np.floor(q[f].max(0)).astype(int) + 1; v1 = min(v1, TEX - 1)
        if x1 < x0 or v1 < v0: continue
        X, Y = np.meshgrid(np.arange(x0, x1 + 1), np.arange(v0, v1 + 1))
        l1 = ((X - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (Y - a[1])) / d; l2 = ((b[0] - a[0]) * (Y - a[1]) - (X - a[0]) * (b[1] - a[1])) / d; l0 = 1 - l1 - l2
        z = l0 * r[f[0]] + l1 * r[f[1]] + l2 * r[f[2]]; X = X % TEX; ok = (l0 >= -1e-4) & (l1 >= -1e-4) & (l2 >= -1e-4) & (z > rad[Y, X])
        X, Y = X[ok], Y[ok]; rad[Y, X] = z[ok]; img[Y, X] = l0[ok, None] * att[f[0]] + l1[ok, None] * att[f[1]] + l2[ok, None] * att[f[2]]
    miss = rad < 0
    for _ in range(64):                                                    # 向外扩边，防接缝渗色
        if not miss.any(): break
        s = np.zeros_like(img); n = np.zeros((TEX, TEX, 1)); ok = (~miss)[..., None]
        for ax, sh in ((0, 1), (0, -1), (1, 1), (1, -1)): s += np.roll(img * ok, sh, ax); n += np.roll(ok, sh, ax)
        fill = miss & (n[..., 0] > 0); img[fill] = (s / np.maximum(n, 1))[fill]; miss &= ~fill
    return img
A = raster(np.concatenate([P, SN], 1)[VI]); pos, sn = A[..., :3], unit(A[..., 3:]); x, y, z = pos[..., 0], pos[..., 1], pos[..., 2]

# ---------- 面部 SDF 阈值图 ----------
# T 是"光从正前方往 +X 侧转，转到多少时这一点进入阴影"：0=正前 1=正侧 2=正后。每个像素只有一个 T，
# 阴影因此只会单向增长，不需要另查嵌套。光在 -X 侧时着色器把 U 镜像。
T = 1 + np.degrees(np.arctan2(sn[..., 0], sn[..., 2])) / 90 + .12
def tri(p, a, b, c):
    """到三角形边的有符号距离，内部为正。"""
    d = np.full(p.shape[:-1], np.inf)
    for s, e in ((a, b), (b, c), (c, a)): s, e = np.array(s), np.array(e); n = np.array([-(e - s)[1], (e - s)[0]]) / np.hypot(*(e - s)); d = np.minimum(d, (p - s) @ n)
    return d
xy = np.stack([x, y], -1); fr = smooth(.03, .06, z)
nose = smooth(-.006, .010, tri(xy, (-.004, ey - .010), (-.024, ey - .052), (-.001, ey - .056))) * fr        # 背光侧鼻影
T = T * (1 - nose) + np.minimum(T, .30) * nose
cheek = smooth(-.004, .014, tri(xy, (-.026, ey - .030), (-.072, ey - .026), (-.040, ey - .078))) * fr        # 背光侧脸颊的三角光
T = np.maximum(T, T * (1 - cheek) + 1.08 * cheek)
region = np.clip(1 - smooth(-.015, .025, z) * smooth(MY - .056, MY - .042, y), 0, 1)                        # 1 = 改用普通光照（耳、后脑、颈）
spec = np.clip(1.4 - np.hypot(x / .0035, (y - (ey - .036)) / .006), 0, 1) * fr                              # 鼻尖高光
for _ in range(3):                                                         # 揉圆手画的尖角；T 仍是单值，不会破坏单向性
    for ax in (0, 1): T = sum(np.roll(T, k, ax) for k in range(-5, 6)) / 11
T = np.where(z < 0, 1 + np.degrees(np.arctan2(sn[..., 0], sn[..., 2])) / 90, T)
sdf = np.stack([np.clip(T, 0, 1), region, spec, np.clip(T - 1, 0, 1)], -1)
# ---------- 颜色图：A 为固定阴影 ----------
def col(h): return np.array([int(h[i:i + 2], 16) for i in (0, 2, 4)]) / 255
rgb = np.broadcast_to(col('fbe3d6'), (TEX, TEX, 3)).copy()
def paint(c, m): rgb[:] = rgb * (1 - m[..., None]) + col(c) * m[..., None]
paint('f3a79a', .42 * np.exp(-(((np.abs(x) - .060) / .020) ** 2 + ((y - (ey - .040)) / .012) ** 2)) * fr)
paint('e58f86', .55 * smooth(1.15, .75, np.hypot(x / .022, (y - MY) / .009)) * fr)
paint('8c4a4a', smooth(1.0, .6, np.abs(y - MY + .0012 * (x / .02) ** 2) / .0011) * smooth(.021, .016, np.abs(x)) * fr)
fixed = 1 - .75 * smooth(MY - .040, MY - .058, y) * smooth(-.05, .02, z)                                    # 下巴底下常暗
sym = lambda m: (m + m[:, ::-1]) / 2                                                                         # 消掉栅格化的左右误差
rgb, fixed = sym(rgb), sym(fixed)
u8 = lambda i: np.round(np.clip(i, 0, 1) * 255).astype(np.uint8)
Image.fromarray(u8(np.concatenate([rgb, fixed[..., None]], -1))).save(OUT / 'face_color.png'); Image.fromarray(u8(sdf)).save(OUT / 'face_sdf.png')

# ---------- 睫毛与眉：贴着表面的薄片 ----------
bvh = BVHTree.FromPolygons(P.tolist(), F.tolist())
def surf(px, py):
    h = bvh.ray_cast((px, py, 1), (0, 0, -1)); return None if h[0] is None else np.array(h[0])
def eye_edge(sx):
    """正面看，眼球露出来的那一段的上下边界。"""
    c = np.array([abs(EL[0][0]), EL[0][1], EL[0][2]]); r = []
    for px in np.arange(-.034, .0341, .001):
        vis = []
        for py in np.arange(-.026, .0261, .0005):
            d = er ** 2 - px ** 2 - py ** 2; h = surf(c[0] + px, c[1] + py)
            if d > 0 and (h is None or h[2] < c[2] + math.sqrt(d)): vis.append(c[1] + py)
        if vis: r.append((c[0] + px, min(vis), max(vis)))
    return np.array(r)
edge = eye_edge(1); print('眼裂 x', edge[0, 0].round(4), edge[-1, 0].round(4), '高', (edge[:, 2] - edge[:, 1]).max().round(4))
def ribbon(line, lo, hi, lift):
    """沿曲线的薄片；lo/hi 是上下偏移，厚度方向抬高 lift 防与皮肤打架。"""
    v = []
    for (px, py), l, h in zip(line, lo, hi):
        s = surf(px, py + h); z = (s[2] if s is not None else .09) + lift          # 深度只看皮肤一侧：另一侧落在眼裂里，会穿到脑后
        for o in (l, h): v.append([px, py + o, z])
    n = len(line); return np.array(v), np.array([t for i in range(n - 1) for t in ((2 * i, 2 * i + 2, 2 * i + 1), (2 * i + 1, 2 * i + 2, 2 * i + 3))])
s = np.linspace(0, 1, len(edge)); up = np.convolve(np.pad(edge[:, 2], 3, 'edge'), np.ones(7) / 7, 'valid'); dn = np.convolve(np.pad(edge[:, 1], 3, 'edge'), np.ones(7) / 7, 'valid')
lash = ribbon(np.stack([edge[:, 0] + .006 * s ** 6, up + .003 * s ** 5], 1), -.0012 - 0 * s, .0014 + .0034 * smooth(0, .75, s) * smooth(1.02, .9, s), .0016)
low = ribbon(np.stack([edge[:, 0], dn], 1), -.0011 * smooth(.3, .7, s) * smooth(1.01, .9, s), .0004 * s, .0012)
bx = np.linspace(.016, .070, 24); bs = np.linspace(0, 1, 24)
brow = ribbon(np.stack([bx, ey + .030 + .010 * np.sin(bs * 2.2) - .004 * bs], 1), -.0022 * (1 - bs ** 3), .0022 * (1 - bs ** 3), .0016)
def both(parts):
    v, f, o = [], [], 0
    for pv, pf in parts:
        for m in (1, -1): v.append(pv * [m, 1, 1]); f.append((pf if m == 1 else pf[:, ::-1]) + o); o += len(pv)
    return np.concatenate(v), np.concatenate(f)
LV, LF = both([lash, low]); BV, BF = both([brow])

# ---------- 头发：贴头的内壳 + 外层发束 ----------
rng = np.random.default_rng(7); Rh = R * [1.03, 1.04, 1.05] + .010; EQ = -.012
def path(phi, yend, off, n):
    """从发旋沿头皮往下，过了最宽处再垂落；按弧长均匀取 n 点。"""
    d = np.array([math.sin(phi), 0, math.cos(phi)]); root = np.array([0, 0, .030 * math.cos(phi) - .012]); r = Rh + off
    te = math.acos(np.clip((max(yend, EQ) - EQ) / (r[1] - EQ), -1, 1)); th = np.linspace(0, max(te, .3), 60)[:, None]
    q = root * np.cos(th) + d * r * np.sin(th) + np.array([0, 1, 0]) * (EQ + (r[1] - EQ) * np.cos(th))
    if yend < EQ:
        t = np.linspace(0, 1, 40)[1:, None]; side = abs(math.sin(phi)); bulge = .016 * side * np.sin(t * math.pi * .8) - .020 * t ** 2
        q = np.concatenate([q, q[-1] + np.array([0, 1, 0]) * (yend - EQ) * t + d * bulge])
    L = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(q, axis=0), axis=1))]); k = np.linspace(0, L[-1], n)
    return np.stack([np.interp(k, L, q[:, i]) for i in range(3)], 1), L[-1]
def yend(phi):
    a = abs(math.degrees(phi)); return float(np.interp(a, [0, 34, 44, 58, 75, 110, 180], [ey + .024, ey + .018, ey - .030, ey - .085, ey - .088, ey - .100, ey - .108]))
HV, HF, HU, HC, HT, HS = [], [], [], [], [], []
def lock(phi, width, off, yadd, sid, seg=22, lens=.0045, bend=0):
    q, L = path(phi, yend(phi) + yadd, off, seg); t = np.linspace(0, 1, seg); fromtip = (1 - t) * L
    q = q + np.array([math.cos(phi), 0, -math.sin(phi)]) * (bend * t ** 2)[:, None] - unit(q / Rh ** 2) * ((off + .003) * (1 - smooth(0, .22, t)))[:, None]   # 发根收到内壳上
    T_ = unit(np.gradient(q, axis=0)); out = unit((q - [0, -.02, 0]) / Rh ** 2 * [1, .8, 1]); side = unit(np.cross(T_, out)); out = unit(np.cross(side, T_))
    half = width * np.sin(np.clip(t * 1.6 + .16, 0, math.pi / 2)) * np.clip(fromtip / .055, 0, 1) ** .62 + .0002   # 收尖按离发尖的距离
    o = sum(len(v) for v in HV); c = np.linspace(-1, 1, 7); v = []
    for j, cj in enumerate(c): v.append(q + side * (half * cj)[:, None] + out * (lens * (1 - cj * cj) * np.minimum(half / width * 1.5, 1) - .25 * half * cj * cj)[:, None])
    v.append(q - out * (.0012 * np.minimum(half / width * 1.5, 1) + .25 * half)[:, None])       # 背面一列，围成闭合透镜；否则描边外壳没有背面可画
    c = np.append(c, 0.); v = np.stack(v, 1); HV.append(v.reshape(-1, 3)); nn = unit(np.stack([out + side * (.55 * cj) for cj in c], 1))
    HS.append(unit(nn * .55 + unit((v - [0, -.02, 0]) / Rh ** 2) * .45).reshape(-1, 3)); HT.append(np.repeat(T_, 8, 0))
    HU.append(np.stack(np.broadcast_arrays(c[None] / 2 + .5, t[:, None]), -1).reshape(-1, 2))
    HC.append(np.stack(np.broadcast_arrays(1., np.clip(fromtip / .03, .15, 1)[:, None], .5, sid * np.ones((seg, 8))), -1).reshape(-1, 4))
    r = np.arange(seg - 1)[:, None] * 8 + o; i, k = r + np.arange(8), r + (np.arange(8) + 1) % 8
    HF.append(np.stack([np.stack([i, i + 8, k], -1), np.stack([k, i + 8, k + 8], -1)], 2).reshape(-1, 3))
def shell(n=96, seg=20):
    o = sum(len(v) for v in HV); ph = np.linspace(-math.pi, math.pi, n + 1); v = np.stack([path(p, yend(p) + .014, -.0045, seg)[0] for p in ph], 1)
    HV.append(v.reshape(-1, 3)); HS.append(unit((v - [0, -.02, 0]) / Rh ** 2).reshape(-1, 3)); HT.append(unit(np.gradient(v, axis=0)).reshape(-1, 3))
    HU.append(np.stack(np.broadcast_arrays((ph / math.pi * 8 % 1)[None], np.linspace(0, 1, seg)[:, None]), -1).reshape(-1, 2)); HC.append(np.tile([1., .0, .5, 0.], (seg * (n + 1), 1)))
    i = np.arange(seg - 1)[:, None] * (n + 1) + np.arange(n) + o; HF.append(np.stack([np.stack([i, i + n + 1, i + 1], -1), np.stack([i + 1, i + n + 1, i + n + 2], -1)], 2).reshape(-1, 3))
shell()
angs = list(np.arange(-180, 180, 13.0)); sid = 0
for layer, (off, wid) in enumerate(((.0, .0225), (.0055, .0165))):
    for a in angs:
        sid += 1; j = rng.uniform(-1, 1, 4); ph = math.radians(a + layer * 6.5 + j[0] * 2.2)
        lock(ph, wid * (1 + .15 * j[1]), off + .0012 * j[2], (.012 if layer else .002) + (.013 if abs(a) < 40 else .007) * j[3], (sid % 64 + 1) / 65, bend=.010 * j[0])
def outward(v, f, o):
    """按有符号体积统一绕向朝外。绕向反了法线就朝里，描边外壳会缩进去看不见。"""
    t = v[f - o] - v.mean(0); vol = np.einsum('ij,ij->', t[:, 0], np.cross(t[:, 1], t[:, 2])); return (f, 0) if vol > 0 else (f[:, ::-1], 1)
off_, flipped = 0, 0
for i, v in enumerate(HV): HF[i], k = outward(v, HF[i], off_); flipped += k; off_ += len(v)
print('翻正绕向的发片', flipped, '/', len(HV))
hair = [np.concatenate(k) for k in (HV, HS, HU, HC, HT)]; HF = np.concatenate(HF)
mid = len(HV[0]) + np.arange(sum(len(v) for v in HV[1:]) // 8) * 8 + 3; assert (np.einsum('ij,ij->i', vnormals(hair[0], HF), hair[1])[mid] > 0).mean() > .98, '发束正面法线朝里'
# ---------- 眼：前半球 ----------
def ball(r, n=48, m=24):
    th = np.linspace(0, math.radians(82), m)[:, None]; ph = np.linspace(0, 2 * math.pi, n + 1)[None]
    v = np.stack(np.broadcast_arrays(np.sin(th) * np.cos(ph), np.sin(th) * np.sin(ph), np.cos(th)), -1).reshape(-1, 3)
    i = np.arange(m - 1)[:, None] * (n + 1) + np.arange(n); f = np.stack([np.stack([i, i + n + 1, i + n + 2], -1), np.stack([i, i + n + 2, i + 1], -1)], 2).reshape(-1, 3)
    return v * r, f, v
BV_, BF_, BN_ = ball(er)

# ---------- GLB ----------
buf, views, accs, meshes, nodes, mats = bytearray(), [], [], [], [], []
def acc(a, typ, idx=False):
    a = np.ascontiguousarray(a, np.uint32 if idx else np.float32); buf.extend(b'\0' * (-len(buf) % 4)); views.append(dict(buffer=0, byteOffset=len(buf), byteLength=a.nbytes, target=34963 if idx else 34962)); buf.extend(a.tobytes())
    d = dict(bufferView=len(views) - 1, componentType=5125 if idx else 5126, count=len(a), type=typ)
    if typ == 'VEC3' and not idx: d.update(min=[float(v) for v in a.min(0)], max=[float(v) for v in a.max(0)])
    accs.append(d); return len(accs) - 1
def mesh(name, v, f, n, at=(0, 0, 0), **ex):
    T_ = dict(TEXCOORD_0='VEC2', COLOR_0='VEC4', _SHADENORMAL='VEC3', _STRANDDIR='VEC3')
    mats.append(dict(name=name.split('_')[0], extensions=dict(KHR_materials_unlit={}), pbrMetallicRoughness=dict(metallicFactor=0)))
    meshes.append(dict(name=name, primitives=[dict(attributes=dict(POSITION=acc(v, 'VEC3'), NORMAL=acc(n, 'VEC3'), **{k: acc(a, T_[k]) for k, a in ex.items()}), indices=acc(f.reshape(-1), 'SCALAR', True), material=len(mats) - 1)]))
    nodes.append(dict(name=name, mesh=len(meshes) - 1, translation=[float(c) for c in at])); return len(f)
w_out = 1 - .85 * smooth(.030, .018, np.minimum(np.linalg.norm(P - EL[0] - [0, 0, er], axis=1), np.linalg.norm(P - ER[0] - [0, 0, er], axis=1)))   # 眼周不描边
tris = dict(Face=mesh('Face', P[VI], FI, N[VI], TEXCOORD_0=UV, COLOR_0=np.stack([np.ones(len(VI)), w_out[VI], np.full(len(VI), .5), np.zeros(len(VI))], 1), _SHADENORMAL=SN[VI]),
 Eye_L=mesh('Eye_L', BV_, BF_, BN_, EL[0]), Eye_R=mesh('Eye_R', BV_, BF_, BN_, ER[0]), Lash=mesh('Lash', LV, LF, vnormals(LV, LF)), Brow=mesh('Brow', BV, BF, vnormals(BV, BF)),
 Hair=mesh('Hair', hair[0], HF, vnormals(hair[0], HF), TEXCOORD_0=hair[2], COLOR_0=hair[3], _SHADENORMAL=hair[1], _STRANDDIR=hair[4]))
nodes.append(dict(name='Head', children=list(range(len(nodes)))))
js = json.dumps(dict(asset=dict(version='2.0', generator='modeling/demo_head.py', copyright='Head topology: Human Base Meshes (Julien Kaspar), CC0'), extensionsUsed=['KHR_materials_unlit'], scene=0, scenes=[dict(nodes=[len(nodes) - 1])],
 nodes=nodes, meshes=meshes, materials=mats, accessors=accs, bufferViews=views, buffers=[dict(byteLength=len(buf))]), separators=(',', ':')).encode()
js += b' ' * (-len(js) % 4); buf.extend(b'\0' * (-len(buf) % 4))
(OUT / 'head.glb').write_bytes(struct.pack('<4sII', b'glTF', 2, 28 + len(js) + len(buf)) + struct.pack('<I4s', len(js), b'JSON') + js + struct.pack('<I4s', len(buf), b'BIN\0') + buf)
assert np.isfinite(hair[0]).all() and np.isfinite(SN).all()
print('三角', tris, '合计', sum(tris.values()), 'GLB', (OUT / 'head.glb').stat().st_size)
