import subprocess as sp,re,time,pathlib,xml.etree.ElementTree as ET,json
from struct import unpack
out=pathlib.Path('evidence')
pkg='app.kotoriwa.learner.beta'
def adb(*args,raw=False):
    val=sp.check_output(['adb',*args],timeout=24)
    return val if raw else val.decode('utf8',errors='ignore').strip()
def sh(*args): return adb('shell',*args)
def screenshot(label):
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
    for n in xml():
        if n.get('class','').split('.')[-1]!=kind or not re.search(pattern,n.get('text','')+' '+n.get('content-desc',''),re.I):continue
        coords=list(map(int,re.findall(r'-?\d+',n.get('bounds',''))))
        if len(coords)==4 and coords[2]>coords[0] and coords[3]>coords[1]:return coords
def tap(b):
    if b:sh('input','tap',str((b[0]+b[2])//2),str((b[1]+b[3])//2))
def shown():return bool(re.search(r'(?:mInputShown|mIsInputViewShown|mImeWindowVisible|isInputViewShown)=true',sh('dumpsys','input_method')))
def rotate(i):
    sh('settings','put','system','user_rotation',str(i))
    sh('wm','user-rotation','lock',str(i))
    time.sleep(1.8)
def run(n,w,h,scale):
    sh('am','force-stop',pkg)
    rotate(0)
    sh('wm','size',str(w*2)+'x'+str(h*2));sh('wm','density','320')
    sh('settings','put','system','font_scale',str(scale));time.sleep(2)
    sh('am','start','-W','-n',pkg+'/app.kotoriwa.preview.MainActivity')
    time.sleep(4)
    r={'dp':[w,h],'scale':scale,'physical':screenshot(n+'-1-Start')}
    b=find('Button','sign in|log in|login|ログイン')
    r['loginBounds']=b
    tap(b);screenshot(n+'-2-Login')
    field=find('EditText');r['fieldBounds']=field
    if field:
        tap(field);time.sleep(2)
        screenshot(n+'-3-Keyboard')
        r['ime']=shown()
        r['submitWithKeyboard']=find('Button','send|送信')
        if not r['submitWithKeyboard']:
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
    if r['fieldRotated'] and scale==1:
        tap(r['fieldRotated']);time.sleep(1.6);screenshot(n+'-6-RotatedKey');r['imeRotated']=shown()
        if shown():sh('input','keyevent','KEYCODE_BACK')
    rotate(0)
    r['afterReturn']=screenshot(n+'-7-Back')
    r['stillRunning']=bool(sh('pidof',pkg))
    return r
rows=[]
for n,w,h,s in [('S',320,568,1),('L',440,956,1),('T',320,568,1.3)]:
    try:r=run(n,w,h,s)
    except Exception as e:r={'error':type(e).__name__}
    print('NATIVE',n,json.dumps(r),flush=True);rows.append(r)
    (out/'android.json').write_text(json.dumps(rows,indent=2))
if any('error' in r or not r.get('fieldBounds') or r['physical']!=[i*2 for i in r['dp']] for r in rows[:2]):raise SystemExit(1)
