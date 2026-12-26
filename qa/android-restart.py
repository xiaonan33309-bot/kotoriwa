# Executed only after the disposable emulator has been prepared.
from phone import adb, sh, pkg, wait_for_display, screenshot, rotate
import re
import time

def start():
    sh('am','force-stop',pkg)
    time.sleep(.8)
    sh('am','start','-W','-S','-n',pkg+'/app.kotoriwa.preview.MainActivity')
    wait_for_display()
    pid=sh('pidof',pkg)
    assert pid.isdigit()
    return pid
for n,w,h in [('S',320,568),('L',440,956)]:
    sh('am','force-stop',pkg)
    rotate(0)
    sh('wm','size',str(w*2)+'x'+str(h*2));sh('wm','density','320')
    sh('settings','put','system','font_scale','1')
    time.sleep(3)
    launched=set()
    for checks in [[0],[1,2,3,4],[5]]:
        pid=start()
        assert pid not in launched
        launched.add(pid)
        for i in checks:
            reached=False
            tapped=cancelled=False
            for _ in range(70):
                events=adb('logcat','--pid='+pid,'-d','-s','KWProbe:I')
                if 'KW-FAIL-' in events:
                    if i!=0:screenshot(n+'-F'+str(i))
                    raise RuntimeError('Failed stage '+str(i)+' '+str(re.findall(r'KW-[A-Za-z0-9-]+',events)[-5:]))
                if i==0:
                    tap=re.search(r'KW-MAIL-TAP-(\d+)-(\d+)',events)
                    if tap and not tapped:
                        sh('input','tap',tap[1],tap[2])
                        tapped=True
                    if 'KW-MAIL-FOCUSED' in events and not cancelled:
                        assert tapped and 'KW-MAIL-VERIFIED' in events
                        sh('input','keyevent','KEYCODE_BACK')
                        cancelled=True
                m=re.search(r'KW-PASS-'+str(i)+r'-([A-Z]\d\d)',events)
                if m:
                    if i==0:
                        assert cancelled and sh('pidof',pkg)==pid
                        marks=['KW-MAIL-VERIFIED','KW-MAIL-FOCUSED','KW-MAIL-CANCELLED','KW-PASS-74-H01']
                        assert all(events.count(key)==1 for key in marks)
                        assert [events.index(key) for key in marks]==sorted(events.index(key) for key in marks)
                        print('QA-NATIVE U01-02',n,'U11 tapped, ACTION_SENDTO fixed recipient and subject, body and extras absent, offline draft cancelled, U11 to U01 to H01 PASS',flush=True)
                    print('NATIVE real restart',n,i,m[1],flush=True)
                    time.sleep(.5)
                    screenshot(n+'-X'+str(i)+'-'+m[1])
                    reached=True
                    break
                time.sleep(.55)
            if not reached:
                if i!=0:screenshot(n+'-T'+str(i))
                raise RuntimeError('Timeout at '+n+str(i)+' '+str(re.findall(r'KW-[A-Za-z0-9-]+',events)[-7:]))
        time.sleep(2)
    print('NATIVE session persistence and logout '+n+' 6 OK.',flush=True)
