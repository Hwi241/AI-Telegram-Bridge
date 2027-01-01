import unittest, tempfile
from unittest.mock import patch, Mock
import datetime as dt
import host as h
import controller as c

class Care(unittest.TestCase):
    def test_policy(self):
        now=dt.datetime(2027,1,1,4,59,tzinfo=h.KST).timestamp()
        state={'daily':h.next_daily(now)}
        self.assertEqual(state['daily'],now+60)
        def choose(value,span=180):
            return h.plan([(now-t,value) for t in range(span,-1,-60)],now,state)
        self.assertEqual(choose(1800),'NORMAL')
        self.assertEqual(choose(999),'WATCH')
        self.assertEqual(choose(700),'WATCH')
        self.assertEqual(choose(699,120),'WATCH')
        self.assertEqual(choose(699),'RELOAD')
        self.assertEqual(choose(399,60),'WATCH')
        self.assertEqual(choose(399,120),'CRITICAL')
        self.assertEqual(h.plan([(now-240,200),(now,200)],now,state),'WATCH')
        self.assertEqual(h.plan([],now+60,state),'DAILY')
        state['restart']=now-60
        self.assertEqual(choose(200),'COOLDOWN')
        self.assertEqual(h.next_daily(now+60),now+60+86400)

    def test_protect(self):
        tab=dict(site='chatgpt',id=5,build='ok',direct49='ON')
        live=dict(healthy=True,busy=False,tabs=[tab],tabCount=1,release='one')
        def check(probe='CLEAR',run='ANSWER_NO_RUN'):
            with patch.object(h,'api',{'live':lambda:live},create=True),patch.object(h,'tabs',return_value={5:'https://chatgpt.com/c/test'}),patch.object(h,'ask',side_effect=[dict(total=1,gpt=1),dict(code=run),dict(code=probe)]):
                return h.snapshot()
        self.assertEqual(check()[0],'one')
        for mode in ('DRAFT','GENERATING','ATTACHMENT','NO_INPUT','HOLD'):
            self.assertRaises(h.Defer,check,mode)
        self.assertRaises(h.Defer,check,'CLEAR','NEW_RUN')
        for key,val in [('sending',True),('streaming',True),('direct49','IN_PROGRESS'),('discarded',True)]:
            with patch.dict(tab,{key:val}):self.assertRaises(h.Defer,check)
        self.assertNotEqual(h.identity(check()),h.identity(('one',{5:'https://chatgpt.com/c/other'})))

    def test_restart(self):
        api={'service51':lambda:'absent','running51':lambda:False,'PROFILE':h.Path('/mock'),
             'TRANSIENT51':'systemd-run','BROWSER51':'ai-tg-browser-01151.service','LAUNCHER51':'chrome'}
        with patch.object(h,'api',api,create=True),patch.object(h.signal,'pidfd_send_signal') as stop,patch.object(h.time,'sleep'),patch.object(h.subprocess,'run') as start:
            h.restart(12, 2147483647)
            stop.assert_called_once_with(12,h.signal.SIGTERM)
            self.assertIn('--restore-last-session',start.call_args.args[0])
            self.assertIn('--user-data-dir=/mock',start.call_args.args[0])
            api['running51']=lambda:True
            self.assertRaises(RuntimeError,h.restart,12,2147483647)
            start.assert_called_once()

    def test_singleton(self):
        with tempfile.TemporaryDirectory() as d, patch.object(h,'api',{'PROFILE':h.Path(d)},create=True):
            lock=h.Path(d)/'SingletonLock'
            dead=2147483647  # outside Linux PID range
            self.assertTrue(h.lock_released(dead))
            for owner,pid,allowed in [
                (f'{h.socket.gethostname()}-{dead}',dead,True),
                (f'{h.socket.gethostname()}-{dead}',dead-1,False),
                (f'other-{dead}',dead,False),
                (f'{h.socket.gethostname()}-{h.os.getpid()}',h.os.getpid(),False)]:
                lock.symlink_to(owner)
                self.assertEqual(h.lock_released(pid),allowed)
                self.assertEqual(h.os.readlink(lock),owner)
                lock.unlink()
            lock.touch()
            self.assertFalse(h.lock_released(dead))

    def test_failure_notice_once(self):
        with tempfile.TemporaryDirectory() as d:
            root=h.Path(d)
            (root/'.env').write_text('CODEX_TELEGRAM_BOT_TOKEN=mock\nCODEX_TELEGRAM_ALLOWED_USER_ID=1')
            with patch.object(c,'ROOT',root),patch.object(c,'BRIDGE',root),patch.object(c.urllib.request,'urlopen') as send:
                send.return_value.__enter__.return_value.read.return_value=b'{"ok":true}'
                c.notify(0)
                send.assert_not_called()
                c.notify(99)
                c.notify(99)
                send.assert_called_once()
                self.assertEqual((root/'notified').read_text(),'99')

    def test_restore(self):
        page=('a',{5:'https://chatgpt.com/c/one'})
        with patch.object(h.time,'sleep'),patch.object(h,'snapshot',return_value=('a',{6:'https://chatgpt.com/c/one'})):
            self.assertTrue(h.wait_ready(page))
        with patch.object(h.time,'sleep'),patch.object(h.time,'monotonic',side_effect=[0,1,70]),patch.object(h,'snapshot',return_value=('a',{5:'https://chatgpt.com/c/two'})):
            self.assertFalse(h.wait_ready(page))

    def test_renderer_crash(self):
        page=('a',{5:'https://chatgpt.com/c/one'})
        with patch.object(h.time,'sleep'),patch.object(h.time,'monotonic',side_effect=[0,3,6,9,12,15,70]),patch.object(h,'snapshot',side_effect=[page,page,page,RuntimeError(),page]):
            self.assertFalse(h.wait_ready(page))

    def test_receipt(self):
        events=dict(code='EVENTS',rows=[dict(at=100000,kind='RECEIPT')])
        self.assertRaises(h.Defer,h.protect_receipt,events,279)
        h.protect_receipt(events,280)
        self.assertRaises(h.Defer,h.protect_receipt,{},300)

    def test_guard(self):
        with patch.object(c,'idle',return_value=False),patch.object(c.subprocess,'run') as remote:
            c.main()
            remote.assert_not_called()

if __name__=='__main__':unittest.main()
