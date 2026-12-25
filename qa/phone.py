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
def run(n,w,h,scale):
    rotate(0)
    sh('wm','size',str(w*2)+'x'+str(h*2));sh('wm','density','320')
    sh('settings','put','system','font_scale',str(scale));time.sleep(5)
    sh('am','start','-W','-S','-n',pkg+'/app.kotoriwa.preview.MainActivity')
    time.sleep(5)
    wait_for_display()
    r={'dp':[w,h],'scale':scale,'physical':screenshot(n+'-1-Start')}
    b=find('Button','sign in|log in|login|ログイン')
    if not b:
        time.sleep(3)
        wait_for_display()
        b=find('Button','sign in|log in|login|ログイン')
        if b:screenshot(n+'-1-Start')
    if os.environ.get('CHECK_BRIDGE')=='1':
        pid=sh('pidof',pkg)
        assert pid.isdigit()
        for _ in range(10):
            events=adb('logcat','--pid='+pid,'-d','-s','KWProbe:I')
            states=re.findall(r'KW-BRIDGE-(waiting|unavailable|connected|yes|rejected)',events)
            if states and states[-1] in ('yes','rejected','unavailable'):break
            time.sleep(1)
        print('BRIDGE Android',n,states,flush=True)
        r['bridge']=bool(states and states[-1]=='yes')
        if r['bridge']:print('QA-NATIVE Android',n,'20 screen states and dialogs',flush=True)
        else:print('QA-NATIVE failed step',re.findall(r'KW-FLOW-[A-Z][0-9][0-9]',events),flush=True)
    r['loginBounds']=b
    tap(b);screenshot(n+'-2-Login')
    field=find('EditText');r['fieldBounds']=field
    if field:
        if not r.get('loginBounds'):print('NATIVE prior login open',n)
        tap(field);time.sleep(2)
        if not shown():
            tap(field);time.sleep(1.4)
        sh('input','text','kwtest')
        r['typed']=bool(find('EditText','kwtest'))
        screenshot(n+'-3-Keyboard')
        r['ime']=shown()
        r['submitWithKeyboard']=find('Button','send|送信')
        if not r['submitWithKeyboard'] or (r['submitWithKeyboard'][3]-r['submitWithKeyboard'][1]<80):
            sh('input','swipe',str(w),str(field[3]-4),str(w),str(max(100,field[1]-240)),'410')
            time.sleep(1)
            r['afterScroll']=find('Button','send|送信')
            screenshot(n+'-4-Scroll')
        if shown():sh('input','keyevent','KEYCODE_BACK')
        time.sleep(1)
        r['submitRestored']=find('Button','send|送信')
    rotate(1)
    r['landscape']=screenshot(n+'-5-Rotate')
    r['fieldRotated']=find('EditText')
    if not r['fieldRotated'] and field and scale==1:
        sh('input','swipe',str(h),str(int(w*1.6)),str(h),str(118),'330')
        time.sleep(1)
        r['fieldRotated']=find('EditText')
    if r['fieldRotated'] and scale==1:
        tap(r['fieldRotated']);time.sleep(1.6);screenshot(n+'-6-RotatedKey');r['imeRotated']=shown()
        r['sendRotated']=find('Button','send|送信')
        if shown():sh('input','keyevent','KEYCODE_BACK')
    rotate(0)
    r['afterReturn']=screenshot(n+'-7-Back')
    r['retained']=bool(find('EditText','kwtest'))
    r['stillRunning']=bool(sh('pidof',pkg))
    return r

if __name__ == "__main__":
    rows=[]
    for n,w,h,s in [('S',320,568,1),('L',440,956,1),('T',320,568,1.3)]:
        try:r=run(n,w,h,s)
        except Exception as e:r={'error':type(e).__name__}
        print('NATIVE',n,json.dumps(r),flush=True);rows.append(r)
        (out/'android.json').write_text(json.dumps(rows,indent=2))
    if any('error' in r or r.get('bridge') is False or not r.get('fieldBounds') or not r.get('ime') or r['physical']!=[i*2 for i in r['dp']] for r in rows):raise SystemExit(1)
    for r in rows:
        if not r.get('typed') or not r.get('retained'):raise SystemExit(1)
        b=r.get('submitWithKeyboard')
        if not b or b[3]-b[1]<80 or not r.get('stillRunning'):raise SystemExit(1)
        if r['scale']==1 and not (r.get('imeRotated') and r.get('sendRotated')):raise SystemExit(1)
