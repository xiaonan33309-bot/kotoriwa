import subprocess as sp,re,time,pathlib,os,xml.etree.ElementTree as ET,json
from struct import unpack
out=pathlib.Path('evidence')
pkg='app.kotoriwa.learner.beta'
def adb(*args,raw=False):
    val=sp.check_output(['adb',*args],timeout=24)
    return val if raw else val.decode('utf8',errors='ignore').strip()
def sh(*args): return adb('shell',*args)
def wait_for_display():
    for attempt in range(4):
        focus=sh('dumpsys','window','windows')
        focus=' '.join(l for l in focus.splitlines() if 'mCurrentFocus' in l or 'mFocusedApp' in l)
        if any('mCurrentFocus=' in line and 'app.kotoriwa.learner.beta/' in line for line in focus.split('mFocusedApp')) and not any(word in focus for word in ['Not Responding','Application Error','nexuslauncher','com.android.launcher3','ErrorDialog']):
            return
        nodes=xml()
        if handle_launcher(nodes):
            time.sleep(3);continue
        if any(x.get('package')==pkg for x in nodes):return
        time.sleep(1)
def handle_launcher(nodes):
    visible=' '.join(item.get('text','') for item in nodes)
    if not ('Pixel Launcher' in visible and 'responding' in visible):return False
    for action in ['Close app','Wait']:
        for n in nodes:
            if n.get('text','')==action:
                bounds=list(map(int,re.findall(r'-?\d+',n.get('bounds',''))))
                if len(bounds)==4:
                    print('NATIVE emulator Pixel Launcher alert dismissed',action,flush=True)
                    tap(bounds)
                    return True
    return False
def screenshot(label):
    wait_for_display()
    time.sleep(1.1)
    raw=adb('exec-out','screencap','-p',raw=True)
    assert raw.startswith(b'\x89PNG')
    (out/(label+'.png')).write_bytes(raw)
    return list(unpack('>II',raw[16:24]))
def xml():
    for i in range(3):
        try:
            sh('uiautomator','dump','/sdcard/kw.xml')
            return list(ET.fromstring(adb('exec-out','cat','/sdcard/kw.xml')).iter('node'))
        except Exception:
            time.sleep(1)
    return []
def find(kind,pattern=''):
    nodes=xml()
    if handle_launcher(nodes):
        time.sleep(3);nodes=xml()
    for n in nodes:
        if n.get('class','').split('.')[-1]!=kind or not re.search(pattern,n.get('text','')+' '+n.get('content-desc',''),re.I):continue
        coords=list(map(int,re.findall(r'-?\d+',n.get('bounds',''))))
        if len(coords)==4 and coords[2]>coords[0] and coords[3]>coords[1]:return coords
def tap(b):
    if b:sh('input','tap',str((b[0]+b[2])//2),str((b[1]+b[3])//2))
def shown():
    if re.search(r'(?:mInputShown|mIsInputViewShown|mImeWindowVisible|isInputViewShown)=true',sh('dumpsys','input_method')):return True
    return any(('type=ime ' in line or 'mType=ime ' in line) and ('visible=true' in line or 'mVisible=true' in line) for line in sh('dumpsys','window','displays').splitlines())
def rotate(i):
    sh('settings','put','system','user_rotation',str(i))
    sh('wm','user-rotation','lock',str(i))
    time.sleep(1.8)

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
    for checks in [[0],[1,2,3,4],[5]]:
        pid=start()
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
