#!/usr/bin/env python3
"""假的 colab CLI，按 google-colab-cli 0.8.1 源码的行为模拟，供 test_gpu.py 用。状态放在 $SIM 目录：
server/<endpoint>/ 是一台正在运行的机器（目录内容即 /content）；local/<名字> 记着它的 endpoint，对应真 CLI 的本地状态。"""
import os, shutil, signal, subprocess, sys, time
from pathlib import Path
S = Path(os.environ['SIM']); SRV = S / 'server'; LOC = S / 'local'
for d in (SRV, LOC): d.mkdir(parents=True, exist_ok=True)
def kill(vm):
    f = vm / '.kernel'
    if f.exists():
        try: os.killpg(int(f.read_text()), signal.SIGKILL)
        except ProcessLookupError: pass
    # 单元在自己的进程组里，按工作目录找出来一起结束
    for p in Path('/proc').glob('[0-9]*'):
        try:
            if Path(os.readlink(p / 'cwd')).is_relative_to(vm): os.kill(int(p.name), signal.SIGKILL)
        except OSError: pass
    shutil.rmtree(vm, ignore_errors=True)
def new_vm():
    n = len(list(S.glob('boot-*'))) + 1; (S / f'boot-{n}').touch(); vm = SRV / f'gpu-t4-s-{n}'; vm.mkdir(); return vm
def vm_of(name):
    f = LOC / name; vm = SRV / f.read_text() if f.exists() else None
    if vm is None or not vm.exists(): f.unlink(missing_ok=True); print(f"[colab] Session '{name}' not found."); sys.exit(1)
    return vm
def main():
    cmd, a = sys.argv[1], sys.argv[2:]; name = a[a.index('-s') + 1] if '-s' in a else None
    if cmd == 'sessions':
        if (S / 'offline').exists(): print('ConnectionError'); sys.exit(1)
        names = {f.read_text(): f.name for f in LOC.iterdir()}; vms = sorted(SRV.iterdir())
        for f in list(LOC.iterdir()):
            if not (SRV / f.read_text()).exists(): f.unlink()
        if not vms: print('[colab] No active sessions found on server.')
        for v in vms: print(f"[{names.get(v.name, '?')}] {v.name} | Hardware: T4 | Shape: Standard | Variant: GPU")
    elif cmd == 'new':
        vm = new_vm()
        if (S / 'new-times-out').exists(): (S / 'new-times-out').unlink(); print('Allocation request for T4 timed out.'); sys.exit(1)
        (LOC / name).write_text(vm.name); print('[colab] Session READY.')
    elif cmd in ('upload', 'download'):
        vm = vm_of(name); a = [x for x in a if x not in ('-s', name)]; far = lambda p: vm / Path(p).relative_to('/content')
        src, dst = (a[0], far(a[1])) if cmd == 'upload' else (far(a[0]), a[1])
        if not Path(src).exists(): print('[colab] Download failed'); sys.exit(1)
        d = Path(src).read_bytes()
        if cmd == 'download' and (S / 'truncate').exists(): (S / 'truncate').unlink(); d = d[:len(d) // 2]
        Path(dst).write_bytes(d)
    elif cmd == 'exec':
        vm = vm_of(name); log = open(vm / 'kernel.log', 'w')
        # 内核独立于连接：exec 进程死了它还在跑
        p = subprocess.Popen([sys.executable, a[a.index('-f') + 1]], cwd=vm, stdout=log, stderr=log, start_new_session=True, env=dict(os.environ, JOBROOT=str(vm)))
        (vm / '.kernel').write_text(str(p.pid)); (S / 'exec.pid').write_text(str(os.getpid())); p.wait()
    elif cmd == 'stop':
        f = LOC / name
        if f.exists(): kill(vm_of(name)); f.unlink(missing_ok=True)
        elif (SRV / name).exists(): kill(SRV / name)          # 真 CLI 也接受 endpoint
        else: print(f"[colab] Session '{name}' not found."); sys.exit(1)
        print('[colab] Session terminated.')
    elif cmd == 'usage': print('Current balance: 0.00 compute units')
if __name__ == '__main__': main()
