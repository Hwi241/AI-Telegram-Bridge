"""One supervised restart after a reported job. Usage: PID WATCHDOG JOB SHA256."""
import hashlib, json, os, signal, sys, time, fcntl
from pathlib import Path

base = Path.home() / 'codex-telegram-bridge'
state = base / 'bridge-state.json'
source = base / 'bridge.mjs'
proc = Path('/proc')
terminal = {'DONE','FAILED','CANCELLED'}

def require(ok, reason):
    if not ok:
        raise SystemExit(reason)

def digest(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()

def children(pid):
    return (proc / str(pid) / 'task' / str(pid) / 'children').read_text().split()

def controller(pid, parent):
    p = proc / str(pid)
    return (pid in children(parent) and (p/'cwd').resolve() == base and
            (p/'cmdline').read_bytes().split(b'\0')[-2:] == [b'bridge.mjs',b''] and
            (p/'exe').resolve().name == 'node')

def delivery_finished(job):
    route = (job.get('payload') or {}).get('aiTg26') or {}
    if route.get('source') != 'Direct44':
        return True
    if route.get('phase') in ('OBSERVED', 'STOPPED'):
        return True
    return bool(route.get('notified')) and (job['status'] in ('CANCELLED','FAILED')
        or str(route.get('phase')).endswith('_HOLD'))

def idle(s, job):
    jobs = s['jobQueue']['jobs']
    auto = s['fullAuto']
    return (jobs and jobs[-1]['id'] == job and jobs[-1]['status'] == 'DONE'
        and jobs[-1].get('ctbReportSignalState') == 'sent'
        and all(delivery_finished(j) for j in jobs)
        and all(j['status'] in terminal for j in jobs + auto['tasks'])
        and all(not s.get(k) or s[k]['status']=='done' for k in ('autoTask','secondaryAutoTask'))
        and not (s['jobQueue']['usageWait'] or s['runUsageWait'] or s['secondaryRunUsageWait']
                 or auto['pendingCycleSelections']))

def snapshot(s):
    data = {k:s[k] for k in ('projects','currentProject','jobQueue','autoTask','secondaryAutoTask','fullAuto')}
    return hashlib.sha256(json.dumps(data,sort_keys=True).encode()).digest()

def main(pid,parent,job,sha):
    lock = open(base/'.controller-restart.lock','a')
    fcntl.flock(lock,fcntl.LOCK_EX|fcntl.LOCK_NB)
    require(controller(pid,parent),'unexpected controller')
    handle = os.pidfd_open(int(pid))
    policy = Path.home()/'.codex/AGENTS.md'
    original = digest(policy)
    markers = [base/('.bridge-'+n+'.json') for n in ('active-run','secondary-active-run','recovery-pending')]
    # Only changes to the workload reset the quiet period. Never signal with a child.
    since = None
    last = None
    deadline = time.monotonic()+120
    while time.monotonic()<deadline:
        require(controller(pid,parent) and digest(source)==sha and digest(policy)==original,'identity or files changed')
        stamp = state.stat().st_mtime_ns
        if stamp != last:
            data = json.loads(state.read_bytes())
            require(data['jobQueue']['jobs'][-1]['id']==job,'new job')
            last, since = stamp, None
            safe = idle(data,job)
        if not safe or any(p.exists() for p in markers):
            since = None
        elif since is None:
            since = time.monotonic()
            before = snapshot(data)
        elif time.monotonic()-since >= 10:
            if state.stat().st_mtime_ns == stamp and not children(pid):
                signal.pidfd_send_signal(handle,signal.SIGTERM)
                print('SIGTERM',pid,flush=True)
                break
            print('busy, retrying',flush=True)
        time.sleep(.4)
    else:
        raise SystemExit('idle timeout, no restart')
    for _ in range(90):
        time.sleep(1)
        ids = children(parent)
        if len(ids)==1 and ids[0]!=pid and controller(ids[0],parent):
            new = ids[0]
            time.sleep(5)
            require(controller(new,parent) and children(parent)==[new],'unstable replacement')
            require(digest(source)==sha and digest(policy)==original,'files changed')
            require(snapshot(json.loads(state.read_bytes()))==before,'state changed, check logs')
            print('verified controller',new,'watchdog',parent,'state unchanged')
            return
    raise SystemExit('replacement timeout')

if __name__ == '__main__':
    main(*sys.argv[1:])
