"""VM-side timer. No bot credentials or conversation content go to the notebook."""
import json, os, subprocess, time, urllib.parse, urllib.request
from pathlib import Path

BRIDGE = Path.home()/'codex-telegram-bridge'
ROOT = Path.home()/'.local/state/ai-tg-care'
REMOTE = ('systemd-run --user --quiet --pipe --wait --collect --unit=ai-tg-care '
          '/usr/bin/python3 -B "$HOME/.local/share/ai-tg-memory/host.py"')


def idle():
    s=json.loads((BRIDGE/'bridge-state.json').read_bytes())
    jobs=s['jobQueue']['jobs']+s['fullAuto']['tasks']
    return (all(j['status'] in ('DONE','FAILED','CANCELLED','RECOVERY_REQUIRED') for j in jobs)
            and not (s['jobQueue']['usageWait'] or s['runUsageWait'] or s['secondaryRunUsageWait'])
            and all(not s.get(k) or s[k]['status']=='done' for k in ('autoTask','secondaryAutoTask'))
            and not list(BRIDGE.glob('.bridge*active-run.json')))


def notify(failure):
    marker=ROOT/'notified'
    if not failure or (marker.exists() and marker.read_text()==str(failure)):
        return
    config={}
    for line in (BRIDGE/'.env').read_text().splitlines():
        key,_,value=line.partition('=')
        if key in ('CODEX_TELEGRAM_BOT_TOKEN','CODEX_TELEGRAM_ALLOWED_USER_ID','CODEX_TELEGRAM_API_ORIGIN'):
            config[key]=value.strip().strip('"\'')
    origin=config.get('CODEX_TELEGRAM_API_ORIGIN') or 'https://api.telegram.org'
    if origin not in ('https://api.telegram.org','http://127.0.0.1:18081'):
        raise ValueError()
    body=urllib.parse.urlencode(dict(chat_id=config['CODEX_TELEGRAM_ALLOWED_USER_ID'],
        text='AI-TG · 메모리 정리 후 전용 Chrome 복구 확인에 실패했습니다. 자동화 상태를 확인해 주세요.')).encode()
    url=origin+'/bot'+config['CODEX_TELEGRAM_BOT_TOKEN']+'/sendMessage'
    # Throttle ambiguous network failures without exposing request details.
    attempted=ROOT/'attempted'
    if attempted.exists() and time.time()-attempted.stat().st_mtime<900:
        return
    attempted.touch()
    with urllib.request.urlopen(url,body,timeout=12) as reply:
        if json.load(reply).get('ok'):
            marker.write_text(str(failure))


def main():
    os.umask(0o077)
    ROOT.mkdir(exist_ok=True,parents=True)
    if not idle():
        print('DEFER RUN_BUSY')
        return
    reply=subprocess.run(['ssh','-T','-o','BatchMode=yes','-o','ConnectTimeout=7',
                          'codex-host',REMOTE],capture_output=True,timeout=600,check=True)
    result=json.loads(reply.stdout)
    print(result['action'],result['result'],flush=True)
    notify(int(result['failure']))


if __name__=='__main__':
    try:
        main()
    except Exception as e:
        print('CARE_ERROR',type(e).__name__)
        raise SystemExit(1)
