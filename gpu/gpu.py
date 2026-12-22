"""本地驱动：开机 → 上传 → 运行 → 边跑边取回结果 → 关机。机器被回收就换一台，从未完成的单元继续。
用法: python gpu/gpu.py [units.json]    需先 `colab usage` 完成登录。结果在 gpu/results/，请随手提交到 Git。"""
import hashlib, io, json, os, re, subprocess, sys, tarfile, time
from pathlib import Path
H = Path(__file__).resolve().parent; BASE = H.parent; NAME = 'langcore-gpu'
POLL = float(os.environ.get('POLL', 10)); OUT = Path(os.environ.get('RESULTS_DIR', H / 'results'))
def colab(*a, t=60):
    try: p = subprocess.run(['colab', *a], capture_output=True, text=True, timeout=t); return p.returncode, p.stdout + p.stderr
    except subprocess.TimeoutExpired: return 124, 'timeout'
def machines():
    """服务端正在运行的机器 {endpoint: 名字}；查询失败返回 None——网络抖动不等于机器没了。
    名字只存在本地：换了容器，或开机请求超时而服务端已分配，机器就显示为 '?'。"""
    c, o = colab('sessions'); return None if c else {e: n for n, e in re.findall(r'^\[([^\]]+)\] (\S+) \|', o, re.M)}
def alive():
    m = machines(); return None if m is None else NAME in m.values()
def boot():
    """开机。失败时，只关掉这次请求期间新冒出来的无主机器；原先就有的 '?' 可能是用户自己开的，不碰。"""
    before = machines()
    if before is None: return '查不到现有机器，先不开新的'
    c, o = colab('new', '-s', NAME, '--gpu', 'T4', t=600)
    if not c: return None
    for e, n in (machines() or {}).items():
        if n == '?' and e not in before: print('开机请求失败但机器已分配，关掉', e); colab('stop', '-s', e)
    return o[-300:]
def pull():
    f = H / '.results.tgz'; f.unlink(missing_ok=True); colab('download', '-s', NAME, '/content/results.tgz', str(f))
    if not f.exists(): return
    try:
        with tarfile.open(f) as t:
            for m in t.getmembers():
                if m.isfile():
                    d = OUT / Path(m.name).name; d.parent.mkdir(parents=True, exist_ok=True)
                    tmp = d.with_name(d.name + '.part'); tmp.write_bytes(t.extractfile(m).read()); os.replace(tmp, d)
    except (tarfile.TarError, EOFError, OSError) as e: print('取回的包不完整，下次再取:', e)
    f.unlink(missing_ok=True)
def stop():
    for _ in range(4):
        if alive() is False: print('已确认关机'); return True
        colab('stop', '-s', NAME); time.sleep(min(POLL, 3))
    print('!! 未能确认关机，请立即运行 colab sessions / colab stop --all，或在 Colab 网页里终止会话'); return False
def main():
    cfg = json.loads(Path(sys.argv[1] if len(sys.argv) > 1 else H / 'units.json').read_text())
    data = {f: (BASE / f).read_bytes() for f in cfg['files']}
    cfg['bundle'] = hashlib.sha256(b''.join(k.encode() + hashlib.sha256(v).digest() for k, v in sorted(data.items()))).hexdigest()
    def done():
        n = {}
        for u in cfg['units']:
            f = OUT / f"{u['id']}.json"; key = hashlib.sha256((cfg['bundle'] + json.dumps(u, sort_keys=True)).encode()).hexdigest()
            if f.exists() and (r := json.loads(f.read_text()))['key'] == key: n[u['id']] = r
        return n
    if len(done()) < len(cfg['units']):
        m = machines()
        if m is None: print('查不到 Colab 机器列表，先确认登录与网络：colab sessions'); return 2
        for e in (e for e, n in m.items() if n == '?'):
            print(f'!! 有一台本地没有记录的机器在运行并可能扣费：{e}\n   若是换容器前遗留的，运行 colab stop -s {e}；若是用户自己在网页里开的，不要动')
        if NAME in m.values(): print('发现上次遗留的机器：先取回结果，再关掉'); pull(); stop()
        end = time.time() + 60 * cfg['max_minutes']
        try:
            for turn in range(3):
                if len(done()) == len(cfg['units']) or time.time() > end: break
                print(f'第 {turn + 1} 台机器，已完成 {len(done())}/{len(cfg["units"])}', flush=True)
                if err := boot(): print('开机失败:', err); stop(); continue
                b = io.BytesIO()
                with tarfile.open(fileobj=b, mode='w:gz') as t:
                    def add(n, d): i = tarfile.TarInfo(n); i.size = len(d); t.addfile(i, io.BytesIO(d))
                    for k, v in data.items(): add(k, v)
                    add('units.json', json.dumps(cfg).encode()); add('runner.py', (H / 'runner.py').read_bytes())
                    for f in OUT.glob('*'): f.suffix != '.part' and add('results/' + f.name, f.read_bytes())
                tgz = H / '.job.tgz'; tgz.write_bytes(b.getvalue()); cell = H / '.cell.py'
                cell.write_text("import os,subprocess,runpy\nR=os.environ.get('JOBROOT','/content')\nsubprocess.run(f'mkdir -p {R}/job && tar xzf {R}/job.tgz -C {R}/job',shell=True,check=True)\nrunpy.run_path(R+'/job/runner.py')\n")
                c, o = colab('upload', '-s', NAME, str(tgz), '/content/job.tgz', t=120)
                if c: print('上传失败:', o[-300:]); stop(); continue
                with open(H / 'last-run.log', 'a' if turn else 'w') as log:       # 换机时不覆盖：上一台为什么断要能查
                    p = subprocess.Popen(['colab', 'exec', '-s', NAME, '--timeout', '0', '-f', str(cell)], stdout=log, stderr=subprocess.STDOUT)
                    quiet = time.time(); n = len(done())
                    # exec 断开时内核可能仍在跑，所以只看结果和机器状态，不以 exec 退出为准
                    while time.time() < end + 60:
                        time.sleep(POLL); live = alive(); pull()
                        if len(done()) != n: n = len(done()); quiet = time.time(); print(f'进度 {n}/{len(cfg["units"])}', flush=True)
                        if n == len(cfg['units']): break
                        if live is False: print('机器已被回收，换一台继续'); break
                        if p.poll() is not None and time.time() - quiet > max(12 * POLL, 6): print('连接已断且没有新进展，换一台继续'); break
                    p.kill(); p.wait()
                stop()
        finally:
            pull(); stop(); print(colab('usage')[1].strip())
    d = done()
    for u in cfg['units']:
        r = d.get(u['id']); print(f"{u['id']:16}", '未完成' if not r else ('通过' + (f"（不稳定，第 {len(r['tries'])} 次才过）" if r['flaky'] else '') if r['ok'] else '失败'))
    return 0 if len(d) == len(cfg['units']) and all(r['ok'] for r in d.values()) else 1
if __name__ == '__main__': sys.exit(main())
