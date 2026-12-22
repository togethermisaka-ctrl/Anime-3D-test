"""把人像转成 Chromium 假摄像头用的 y4m；并把像素回读结果拼成 out/compare.png（WebGL2 图已上下翻正）。"""
import sys, os
from PIL import Image
O = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'out')
if sys.argv[1] == 'cam':
    i = Image.open(f'{O}/portrait.jpg').convert('RGB'); i.thumbnail((640, 640))
    i = i.crop((0, 0, i.width // 2 * 2, i.height // 2 * 2))
    y, cb, cr = i.convert('YCbCr').split(); s = (i.width // 2, i.height // 2)
    f = b'FRAME\n' + y.tobytes() + cb.resize(s).tobytes() + cr.resize(s).tobytes()
    open(f'{O}/cam.y4m', 'wb').write(f'YUV4MPEG2 W{i.width} H{i.height} F30:1 Ip A1:1 C420mpeg2\n'.encode() + f * 5)
else:
    a, b = (Image.frombytes('RGBA', (400, 400), open(f'{O}/px{k}.bin', 'rb').read()).convert('RGB') for k in (0, 1))
    b = b.transpose(Image.Transpose.FLIP_TOP_BOTTOM)
    w = Image.new('RGB', (800, 400)); w.paste(a, (0, 0)); w.paste(b, (400, 0)); w.save(f'{O}/compare.png')
    n = sum(max(abs(p - q) for p, q in zip(x, y)) > 8 for x, y in zip(a.get_flattened_data(), b.get_flattened_data()))
    print('后端差异像素', n, '/ 160000')
