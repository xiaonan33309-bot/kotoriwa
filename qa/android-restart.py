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
            for _ in range(70):
                events=adb('logcat','--pid='+pid,'-d','-s','KWProbe:I')
                if 'KW-FAIL-' in events:
                    screenshot(n+'-F'+str(i))
                    raise RuntimeError('Failed stage '+str(i)+' '+str(re.findall(r'KW-[A-Za-z0-9-]+',events)[-5:]))
                m=re.search(r'KW-PASS-'+str(i)+r'-([A-Z]\d\d)',events)
                if m:
                    print('NATIVE real restart',n,i,m[1],flush=True)
                    time.sleep(.5)
                    screenshot(n+'-X'+str(i)+'-'+m[1])
                    reached=True
                    break
                time.sleep(.55)
            if not reached:
                screenshot(n+'-T'+str(i))
                raise RuntimeError('Timeout at '+n+str(i)+' '+str(re.findall(r'KW-[A-Za-z0-9-]+',events)[-7:]))
        time.sleep(2)
    print('NATIVE session persistence and logout '+n+' 6 OK.',flush=True)
