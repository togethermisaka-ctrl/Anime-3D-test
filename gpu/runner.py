"""在 Colab 虚拟机里前台运行（让内核保持真实忙碌）。逐单元执行、逐单元落盘，已完成的跳过。"""
import hashlib, json, os, subprocess, sys, tarfile, time
def main():
    root = os.environ.get('JOBROOT', '/content'); job = f'{root}/job'; res = f'{job}/results'
    os.makedirs(res, exist_ok=True)
    cfg = json.load(open(f'{job}/units.json')); end = time.time() + 60 * cfg['max_minutes']
    env = dict(os.environ, GPU='1', RESULTS=res, LD_LIBRARY_PATH='/usr/lib64-nvidia:' + os.environ.get('LD_LIBRARY_PATH', ''))
    def sh(cmd, limit):
        """每 5 秒打印一次心跳；超时连同子进程一起结束。"""
        with open(f'{root}/unit.log', 'w+') as f:
            p = subprocess.Popen(cmd, shell=True, cwd=job, env=env, stdout=f, stderr=subprocess.STDOUT, start_new_session=True)
            t = time.time(); beat = t
            while p.poll() is None:
                if time.time() - t > limit: os.killpg(p.pid, 9); p.wait(); break
                if time.time() - beat > 5: print('.', end='', flush=True); beat = time.time()
                time.sleep(.2)
            f.seek(0); return p.returncode, f.read()[-3000:]
    def pack():
        tmp = f'{root}/results.tmp'
        with tarfile.open(tmp, 'w:gz') as t: t.add(res, 'results')
        os.replace(tmp, f'{root}/results.tgz')          # 原子替换：下载端不会读到半个包
    pack()
    if not os.path.exists(f'{root}/prep.ok'):           # 环境准备只对这台机器有效，换机必须重做
        code, log = sh(cfg['prep'], 300); print('prep', code, log[-1500:], flush=True)
        if code: sys.exit('PREP_FAILED')
        open(f'{root}/prep.ok', 'w').close()
    for u in cfg['units']:
        key = hashlib.sha256((cfg['bundle'] + json.dumps(u, sort_keys=True)).encode()).hexdigest(); f = f"{res}/{u['id']}.json"
        if os.path.exists(f) and json.load(open(f))['key'] == key: print('skip', u['id'], flush=True); continue
        tries = []
        for _ in range(u.get('tries', 3)):
            if time.time() > end: print('DEADLINE', flush=True); return
            t = time.time(); code, log = sh(u['cmd'], u.get('seconds', 60))
            tries.append(dict(code=code, s=round(time.time() - t, 1), log=log))
            if code == 0: break
        with open(f + '.tmp', 'w') as o: json.dump(dict(key=key, id=u['id'], ok=code == 0, flaky=code == 0 and len(tries) > 1, tries=tries), o, ensure_ascii=False)
        os.replace(f + '.tmp', f); pack(); print(u['id'], 'ok' if code == 0 else 'FAIL', 'tries', len(tries), flush=True)
    print('ALLDONE', flush=True)
def release():
    """正常时驱动取完结果就会关机。宽限期过了机器还在，说明本地没人管了：自己释放，免得空转扣费。"""
    root = os.environ.get('JOBROOT', '/content')
    try: wait = json.load(open(f'{root}/job/units.json')).get('release_after', 600)
    except (OSError, ValueError): wait = 600
    end = time.time() + wait
    while time.time() < end: print('.', end='', flush=True); time.sleep(min(5, max(0, end - time.time())))
    try:
        from google.colab import runtime
        print('RELEASE', flush=True); runtime.unassign()
    except Exception as e: print('自动释放失败:', e, flush=True)
try: main()
except SystemExit: raise                               # 环境准备失败：立即退出，让驱动马上换机
except BaseException as e: print('RUNNER_ERROR', repr(e), flush=True)
release()
