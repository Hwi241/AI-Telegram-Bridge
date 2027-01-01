"""Memory care for the dedicated AI-TG browser. Run as its desktop user."""
import base64, datetime as dt, fcntl, json, os, runpy, signal, socket, subprocess, sys, time
from pathlib import Path
from urllib.parse import urlsplit

HOME = Path.home()
ROOT = HOME / '.local/state/ai-tg-memory'
KST = dt.timezone(dt.timedelta(hours=9))
STATE = ROOT / 'care.json'
LOG = ROOT / 'care.jsonl'


def samples():
    with (ROOT / 'metrics.tsv').open('rb') as f:
        f.seek(max(0, os.fstat(f.fileno()).st_size - 2048))
        lines = f.read().decode().splitlines()
    rows = []
    for line in lines[-10:]:
        if not line.startswith('20'):
            continue
        stamp, available, swap, chrome, _, vm = line.split('\t')
        rows.append((dt.datetime.fromisoformat(stamp).replace(tzinfo=KST).timestamp(),
                     int(available), int(chrome), int(vm), int(swap)))
    return rows


def sustained(rows, now, limit, seconds):
    newer = now
    for ts, free, *_ in reversed(rows):
        if free >= limit or not 0 <= newer-ts <= 100:
            break
        if rows[-1][0]-ts >= seconds:
            return True
        newer = ts
    return False


def plan(rows, now, state):
    # A new installation starts at the next 05:00, never a surprise midday catch-up.
    if now < state.get('retry_after', 0):
        return 'COOLDOWN'
    if now >= state['daily']:
        return 'DAILY'
    if not rows or not 0 <= now-rows[-1][0] <= 100:
        return 'STALE'
    if sustained(rows, now, 400, 120):
        return 'CRITICAL' if now-state.get('restart', 0) >= 3600 else 'COOLDOWN'
    if sustained(rows, now, 700, 180):
        return 'RELOAD' if now-max(state.get('reload', 0),state.get('restart', 0)) >= 1800 else 'COOLDOWN'
    return 'WATCH' if rows[-1][1] < 1000 else 'NORMAL'


def next_daily(now):
    today = dt.datetime.fromtimestamp(now, KST)
    target = today.replace(hour=5, minute=0, second=0, microsecond=0)
    return (target if target > today else target+dt.timedelta(days=1)).timestamp()


def save(state):
    tmp = STATE.with_suffix('.tmp')
    tmp.write_text(json.dumps(state))
    tmp.replace(STATE)


def memory():
    free = int(next(s for s in Path('/proc/meminfo').read_text().splitlines()
                    if s.startswith('MemAvailable:')).split()[1])//1024
    rss = []
    vm = 0
    for p in Path('/proc').glob('[0-9]*'):
        try:
            name = (p/'comm').read_text().strip()
            if not name.startswith(('chrome','qemu-system')):
                continue
            mb = int((p/'statm').read_text().split()[1])*os.sysconf('SC_PAGE_SIZE')//1048576
            if name.startswith('qemu'):
                vm += mb
            elif ('ai-tg-browser-01151.service' in (p/'cgroup').read_text() or
                  b'--user-data-dir='+os.fsencode(HOME/'.local/share/ai-tg-chrome') in
                  (p/'cmdline').read_bytes().replace(b'\0',b' ').split()):
                rss.append(mb)
        except (OSError, IndexError, ValueError):
            continue
    return dict(available=free, chrome=sum(rss), largest=max(rss, default=0), vm=vm)


class Defer(Exception):
    pass


def require(ok, code):
    if not ok:
        raise Defer(code)


def ask(**request):
    return api['talk']('d44:'+base64.b64encode(api['js'](request).encode()).decode())


def tabs(action='list', value=''):
    ipc = api['IPC']
    with (ipc/'client.lock').open('a') as lock, socket.socket(socket.AF_UNIX) as s:
        fcntl.flock(lock, fcntl.LOCK_EX|fcntl.LOCK_NB)
        s.settimeout(12)
        s.connect(str(ipc/'control.sock'))
        s.sendall(json.dumps(dict(action=action,value=value)).encode())
        s.shutdown(socket.SHUT_WR)
        with s.makefile('rb') as f:
            result = json.loads(f.read(1048576))
        require(result.get('ok'), 'TAB_CHANGED')
        return {int(t['id']):t['url'] for t in result.get('tabs',[])}


def snapshot(verify=False):
    live = api['live']()
    require(live['healthy'] and (verify or not live['busy']), 'BROWSER_BUSY')
    pages = live['tabs']
    require(0 < len(pages) == live['tabCount'] <= 16, 'TAB_COUNT')
    counts = ask(op='rooms50',act='stats52')
    require(counts.get('total') == counts.get('gpt') == len(pages), 'OTHER_TABS')
    urls = tabs()
    require(set(urls)=={p['id'] for p in pages}, 'TAB_CHANGED')
    for p in pages:
        tid = p['id']
        require(p['site']=='chatgpt' and '/c/' in urlsplit(urls[tid]).path and
                p.get('build') and not p.get('discarded'), 'PAGE_NOT_READY')
        require(p.get('direct49') in (('ON','IN_PROGRESS') if verify else ('ON',)), 'NOT_ON')
        if verify:
            require(ask(op='input60',tab=tid).get('code') in
                    ('CLEAR','DRAFT','ATTACHMENT','GENERATING','IN_PROGRESS'), 'NOT_RESTORED')
        else:
            require(not p.get('streaming') and not p.get('sending'), 'SENDING')
            require(ask(op='inspect60',tab=tid).get('code') in
                    ('ANSWER_NO_RUN','ALREADY_HANDLED','NO_NEW_CODE','NO_RUN_PREFIX'), 'RUN_OR_UNKNOWN')
            require(ask(op='input60',tab=tid).get('code')=='CLEAR', 'INPUT_BUSY')
    return live['release'], urls


def identity(snap):
    return snap[0], sorted(urlsplit(u).path.split('/c/')[-1].rstrip('/') for u in snap[1].values())


def wait_ready(expected, timeout=65):
    end = time.monotonic()+timeout
    stable = 0
    while time.monotonic()<end:
        time.sleep(3)
        try:
            stable = stable + 1 if identity(snapshot(True))==identity(expected) else 0
            # A renderer can crash several seconds after reporting ready.
            if stable >= 5:
                return True
        except (SystemExit,Exception):
            stable = 0
    return False


def browser_pid():
    value=api['desktop51'](['/usr/bin/systemctl','--user','show',api['BROWSER51'],'-p','MainPID','--value'])
    require(value.isdecimal() and int(value)>1, 'NO_BROWSER')
    pid=int(value)
    proc=Path('/proc')/value
    argv=(proc/'cmdline').read_bytes().replace(b'\0',b' ').split()
    require(proc.stat().st_uid==os.getuid() and (proc/'comm').read_text().strip()=='chrome'
            and b'--user-data-dir='+os.fsencode(api['PROFILE']) in argv
            and (proc/'exe').resolve()==Path('/opt/google/chrome/chrome')
            and os.readlink(api['PROFILE']/'SingletonLock')==socket.gethostname()+'-'+value, 'WRONG_BROWSER')
    require(api['session51']() and api['tools51'](), 'NO_DESKTOP')
    return pid


def lock_released(pid):
    # Chrome can leave its own symlink on exit. Let Chrome reclaim it.
    if Path('/proc', str(pid)).exists():
        return False
    try:
        return os.readlink(api['PROFILE']/'SingletonLock') == f'{socket.gethostname()}-{pid}'
    except FileNotFoundError:
        return True
    except OSError:
        return False


def restart(handle, pid):
    # SIGTERM only to the verified main process. Never kill renderers or VMs.
    signal.pidfd_send_signal(handle, signal.SIGTERM)
    for _ in range(45):
        time.sleep(1)
        if (api['service51']()=='absent' and not api['running51']()
                and lock_released(pid)):
            subprocess.run([api['TRANSIENT51'],'--user','--collect','--no-block','--quiet',
                '--unit='+api['BROWSER51'],'--property=Restart=no',api['LAUNCHER51'],
                '--user-data-dir='+str(api['PROFILE']),'--profile-directory=Default',
                '--no-first-run','--no-default-browser-check','--restore-last-session'],
                check=True,timeout=10,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
            return
    raise RuntimeError('STOP_TIMEOUT')


def unlocked_snapshot():
    with (api['STATE']/'lock').open('a') as lock:
        fcntl.flock(lock,fcntl.LOCK_EX|fcntl.LOCK_NB)
        return snapshot()


def protect_receipt(events, now):
    require(events.get('code')=='EVENTS','EVENTS_UNAVAILABLE')
    for event in events['rows']:
        if event.get('kind')=='RECEIPT' and now-event['at']/1000 < 180:
            raise Defer('RECENT_RECEIPT')


def care(action,state,record):
    before = unlocked_snapshot()
    time.sleep(3)
    hard=action!='RELOAD'
    deadline=time.monotonic()+420
    for tid in before[1]:
        require(time.monotonic()<deadline,'TIME_BUDGET')
        pid=browser_pid()
        handle=os.pidfd_open(pid)
        try:
            with (api['STATE']/'lock').open('a') as lock:
                fcntl.flock(lock,fcntl.LOCK_EX|fcntl.LOCK_NB)
                require(snapshot()==before and pid==browser_pid(),'TAB_CHANGED')
                protect_receipt(ask(op='events17'),time.time())
                metrics=memory()
                require(action=='DAILY' or metrics['available'] < (400 if hard else 700),'PRESSURE_ENDED')
                # Reloading reuses the same renderer and can increase peak RSS.
                require(hard or metrics['largest'] < 2560,'RENDERER_PRESSURE')
                now=time.time()
                state['restart' if hard else 'reload']=now
                state['pending']=int(now)
                save(state)
                record['attempted']=True
                if hard:
                    restart(handle, pid)
                else:
                    tabs('reload',str(tid))
        finally:
            os.close(handle)
        if not wait_ready(before):
            raise RuntimeError('RESTORE_FAILED')
        record['verified']=record.get('verified',0)+1
        state.pop('pending',None)
        if hard:
            if action=='DAILY':
                state['daily']=next_daily(time.time())
            break
    return 'VERIFIED'


def main():
    global api
    os.umask(0o077)
    api=runpy.run_path(str(HOME/'.local/bin/ai-tg-tabs-host'))
    now=time.time()
    state=json.loads(STATE.read_text()) if STATE.exists() else {'daily':next_daily(now)}
    action=plan(samples(),now,state)
    record=dict(at=int(now),action=action,before=memory())
    try:
        if state.pop('pending',None):
            raise RuntimeError('PREVIOUS_INTERRUPTION')
        if action in ('DAILY','CRITICAL','RELOAD'):
            record['result']=care(action,state,record)
        else:
            record['result']='MEASURED'
    except (SystemExit,Exception) as e:
        if state.pop('pending',None) or isinstance(e,RuntimeError):
            state['failure']=int(now)
            state['retry_after']=now+1800
            record['result']='FAILED'
            record['reason']=str(e) if str(e) in ('STOP_TIMEOUT','RESTORE_FAILED','PREVIOUS_INTERRUPTION') else type(e).__name__
        else:
            record['result']=str(e) if isinstance(e,Defer) else 'CHECK_DEFERRED'
    if record.get('attempted'):
        record['after']=memory()
    save(state)
    if LOG.exists() and LOG.stat().st_size>1048576:
        LOG.replace(LOG.with_suffix('.previous'))
    with LOG.open('a') as f:
        print(json.dumps(record),file=f)
    print(json.dumps(dict(result=record['result'],failure=state.get('failure',0),action=action)))


if __name__=='__main__':
    main()
