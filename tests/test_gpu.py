"""断点续跑的模拟测试：不联网、不开机、不花钱。用法: python tests/test_gpu.py
只证明 gpu/gpu.py 的逻辑；真机行为以 gpu/results/ 里的记录为准。"""
import json, os, shutil, signal, subprocess, sys, tempfile, time
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
ROOT = Path(__file__).resolve().parent.parent; N = 5
class Sim:
    def __init__(self, units=None):
        self.d = Path(tempfile.mkdtemp(prefix='gpusim-')); self.sim = self.d / 'sim'; self.sim.mkdir(); (self.d / 'bin').mkdir()
        shutil.copytree(ROOT / 'gpu', self.d / 'gpu', ignore=shutil.ignore_patterns('results', '.*', '__pycache__'))
        c = self.d / 'bin/colab'; c.write_text(f'#!/bin/sh\nexec {sys.executable} {ROOT}/tests/fake_colab.py "$@"\n'); c.chmod(0o755)
        (self.d / 'code.txt').write_text('v1')
        units = units or [dict(id=f'u{i}', cmd=f'sleep .6; echo u{i} >> $SIM/ran', seconds=10) for i in range(N)]
        (self.d / 'units.json').write_text(json.dumps(dict(max_minutes=1, prep='true', files=['code.txt'], units=units)))
        g = self.d / 'py/google/colab'; g.mkdir(parents=True)          # 假的 google.colab：unassign 就是关掉自己这台
        (g / '__init__.py').touch(); (g / 'runtime.py').write_text("import os, subprocess\ndef unassign(): subprocess.Popen(['colab', 'stop', '-s', os.path.basename(os.environ['JOBROOT'])], cwd='/', start_new_session=True)\n")
        self.env = dict(os.environ, SIM=str(self.sim), PYTHONPATH=str(self.d / 'py'), POLL='.3', PATH=f"{self.d}/bin:{os.environ['PATH']}")
    def start(self): return subprocess.Popen([sys.executable, 'gpu/gpu.py', 'units.json'], cwd=self.d, env=self.env, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True)
    def run(self): p = self.start(); o = p.communicate(timeout=50)[0]; return p.returncode, o
    def wait(self, n):
        """等到有 n 个单元跑完。"""
        end = time.time() + 30
        while len(self.ran()) < n:
            assert time.time() < end, '等不到进度'; time.sleep(.05)
    def ran(self): f = self.sim / 'ran'; return f.read_text().split() if f.exists() else []
    def boots(self): return len(list(self.sim.glob('boot-*')))
    def running(self): return sorted(p.name for p in (self.sim / 'server').iterdir())
    def colab(self, *a): return subprocess.run(['colab', *a], env=self.env, capture_output=True, text=True).stdout
def clean(s):
    c, o = s.run(); assert c == 0 and s.boots() == 1 and len(s.ran()) == N, o
    c, o = s.run(); assert c == 0 and s.boots() == 1, '全部完成后不该再开机: ' + o
    (s.d / 'code.txt').write_text('v2'); c, o = s.run(); assert c == 0 and len(s.ran()) == 2 * N, '代码变了必须重跑: ' + o
def reclaimed(s):
    p = s.start(); s.wait(2); s.colab('stop', '-s', 'langcore-gpu'); o = p.communicate(timeout=50)[0]
    assert p.returncode == 0 and s.boots() == 2, o; assert N <= len(s.ran()) <= N + 2, ('重跑过多', s.ran(), o)
def driver_killed(s):
    p = s.start(); s.wait(2); p.kill(); p.wait(); assert s.running(), '机器应仍在运行'
    c, o = s.run(); assert c == 0 and '遗留' in o and s.boots() == 2 and len(s.ran()) <= N + 2, (s.ran(), o)
def self_release(s):
    """驱动死了且没人再来：任务跑完、宽限期过后，机器要自己释放。"""
    f = s.d / 'units.json'; f.write_text(json.dumps(dict(json.loads(f.read_text()), release_after=2)))
    p = s.start(); s.wait(2); p.kill(); p.wait(); s.wait(N); assert s.running(), '宽限期内机器应还在'
    end = time.time() + 15
    while s.running(): assert time.time() < end, '机器没有自动释放'; time.sleep(.1)
def link_dropped(s):
    p = s.start(); s.wait(1); os.kill(int((s.sim / 'exec.pid').read_text()), signal.SIGKILL); o = p.communicate(timeout=50)[0]
    assert p.returncode == 0 and s.boots() == 1 and len(s.ran()) == N, ('连接断了但机器还在，不该换机', o)
def truncated(s):
    (s.sim / 'truncate').touch(); c, o = s.run(); assert c == 0 and '不完整' in o and len(s.ran()) == N, o
def new_container(s):
    """换容器：本地记录全丢，机器显示为 '?'。必须提醒，但不能擅自关——也可能是用户自己开的。"""
    s.colab('new', '-s', 'langcore-gpu'); (s.sim / 'local/langcore-gpu').unlink(); c, o = s.run()
    assert c == 0 and 'colab stop -s gpu-t4-s-1' in o and s.running() == ['gpu-t4-s-1'], o; s.colab('stop', '-s', 'gpu-t4-s-1')
def boot_timeout(s):
    """开机请求超时但服务端已分配：只关这台，不碰原有的。"""
    s.colab('new', '-s', 'mine'); (s.sim / 'local/mine').unlink(); (s.sim / 'new-times-out').touch(); c, o = s.run()
    assert c == 0 and '已分配，关掉 gpu-t4-s-2' in o and s.running() == ['gpu-t4-s-1'], o; s.colab('stop', '-s', 'gpu-t4-s-1')
def offline(s):
    s.colab('sessions'); (s.sim / 'offline').touch(); c, o = s.run(); assert c == 2 and s.boots() == 0, '查不到机器列表时不许开机: ' + o
def flaky(s):
    c, o = s.run(); assert c == 1 and '不稳定，第 2 次才过' in o and s.boots() == 1, o
    assert [l.split()[-1] for l in o.splitlines() if l.startswith(('bad', 'slow'))] == ['失败', '失败'], o
FLAKY = [dict(id='flaky', cmd='test -e $SIM/once || { touch $SIM/once; exit 3; }'), dict(id='bad', cmd='exit 5'), dict(id='slow', cmd='sleep 9', seconds=.5, tries=1)]
CASES = [(clean, None), (reclaimed, None), (driver_killed, None), (self_release, None), (link_dropped, None), (truncated, None), (new_container, None), (boot_timeout, None), (offline, None), (flaky, FLAKY)]
def one(case):
    f, units = case; s = Sim(units); t = time.time()
    try: f(s); left = s.running(); assert not left, ('有机器没关', left); r = None
    except Exception as e: r = f'{type(e).__name__}: {e}'
    for m in s.running(): s.colab('stop', '-s', m)
    shutil.rmtree(s.d, ignore_errors=True); return f.__name__, r, round(time.time() - t, 1)
if __name__ == '__main__':
    with ThreadPoolExecutor(4) as ex: rs = list(ex.map(one, CASES))
    for n, r, t in rs: print(f'{n:14} {"通过" if r is None else "失败"} {t}s', r or '')
    sys.exit(any(r for _, r, _ in rs))
