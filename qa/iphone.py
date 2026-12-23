import subprocess as sp,json,os,re,sys,pathlib,time
P=pathlib.Path
out=P('evidence').resolve()
tmp=P(os.environ['RUNNER_TEMP'])
app=tmp/'Instrumented/Build/Products/Release-iphonesimulator/Kotoriwa.app'
def run(cmd,seconds=100,check=True,work=None):
    q=sp.run(cmd,timeout=seconds,cwd=work,capture_output=True,text=True,errors='replace')
    if check and q.returncode:
        raise RuntimeError(cmd[0]+' exited '+str(q.returncode)+' '+q.stderr[:190])
    return q
def sim(*items,**kw):return run(['xcrun','simctl',*items],**kw)
def listing(kind):return json.loads(sim('list',kind,'-j').stdout)[kind]
runtimes=sorted([r for r in listing('runtimes') if 'SimRuntime.iOS-' in r['identifier'] and r.get('isAvailable') and int(r['version'].split('.')[0])>=16],key=lambda x:tuple(map(int,x['version'].split('.'))),reverse=True)
types=[d for d in listing('devicetypes') if d['name'].startswith('iPhone')]
devices=listing('devices')
print('NATIVE runtimes',[r['version'] for r in runtimes],flush=True)
runtimes.sort(key=lambda r:0 if r['version'].startswith('18.') else 1)
def choose(kind):
    names=['iPhone SE (3rd generation)','iPhone SE (2nd generation)','iPhone 13 mini','iPhone 12 mini','iPhone 16e','iPhone 17e','iPhone 14','iPhone 15','iPhone 16'] if kind=='S' else ['iPhone 16 Pro Max','iPhone 15 Pro Max','iPhone 17 Pro Max','iPhone 14 Pro Max','iPhone 16 Plus','iPhone 15 Plus']
    for n in names:
        dtype=next((d for d in types if d['name']==n),None)
        if not dtype:continue
        for runtime in runtimes:
            ident=runtime['identifier']
            existing=next((d for d in devices.get(ident,[]) if d.get('isAvailable') and d['name']==n),None)
            if existing:return existing['udid'],n,runtime['version']
            created=sim('create','Screen-'+kind,dtype['identifier'],ident,check=False)
            if created.returncode==0:return created.stdout.strip(),n,runtime['version']
    for runinfo in runtimes:
        found=[d for d in devices.get(runinfo['identifier'],[]) if d.get('isAvailable') and d['name'].startswith('iPhone') and (('Max' in d['name'] or 'Plus' in d['name'])==(kind=='L'))]
        if found:return found[0]['udid'],found[0]['name'],runinfo['version']
    raise RuntimeError('Missing simulator type')
k='S' if os.environ['PHONE_SIZE']=='iphone-small' else 'L'
bid='app.kotoriwa.ios'
udid=None
started=time.monotonic()
report={'device':k,'events':[],'readings':[]}
snapshots=set()
def save():
    (out/'ios.json').write_text(json.dumps(report,indent=2))
def event(text):
    row=[round(time.monotonic()-started,2),text]
    report['events'].append(row)
    print('NATIVE stage',k,*row,flush=True)
    save()
import base64,hashlib,struct
def measure(name):
    action=doc/'kw-new'
    action.write_text(name)
    action.replace(doc/'kw-action')
    res=doc/('kw-'+name+'.json')
    start=time.monotonic()
    while not res.is_file() and time.monotonic()-start<182:time.sleep(1)
    assert res.is_file(), name
    values=json.loads(res.read_text())
    print('VIEW',name,values,flush=True)
    return values
def verify():
    sim('status_bar',udid,'override','--time','9:41','--batteryState','charged','--batteryLevel','100',check=False)
    sim('launch',udid,bid,'-AppleLanguages','(ja)','-AppleLocale','ja_JP',seconds=210)
    ok=False
    for n in range(18):
        if measure('ready-'+str(n))[0]=='A01':
            ok=True;break
    assert ok
    seen=set()
    for key,want in [('01-home','H01'),('02-course','C01'),('03-outline','C09')]:
        row=measure(key)
        for n in range(6):
            if row[0]==want and not row[3]:break
            row=measure('ready-'+key+str(n))
        assert row[0]==want and row[1].startswith('ja') and not row[3]
        if want in ('C01','C09','L06'):assert row[2]>0
        if want=='H01':continue
        def dump(name,raw):
            print('JPSCREEN',name,len(raw),hashlib.sha256(raw).hexdigest())
            b64=base64.b64encode(raw).decode()
            for n in range(0,len(b64),4800):print('JPPNG_'+name+'_'+str(n//4800)+'='+b64[n:n+4800])
            print('CAPTURED',name,flush=True)
        pair=('90-turn','91-upright') if want=='C01' else ('92-turn','93-upright')
        time.sleep(13)
        shot=out/(key+'.png')
        for trial in (0,1):
            if trial:
                measure(pair[0]);time.sleep(4);measure(pair[1]);time.sleep(9)
            sim('io',udid,'screenshot','--type=png',str(shot))
            raw=shot.read_bytes()
            print('FRAME',key,trial,len(raw),flush=True)
            if len(raw)>148000 and hashlib.sha256(raw).hexdigest() not in seen:
                seen.add(hashlib.sha256(raw).hexdigest())
                dump(key+('-return' if trial else '-screen'),raw)
            path=doc/('view-'+(pair[1] if trial else key)+'.png')
            for path0,label in [(path,'-app'),(P(str(path)+'.web.png'),'-web')]:
                if not path0.is_file():continue
                data=path0.read_bytes()
                print('WINDOW',key,trial,label,len(data),struct.unpack('>II',data[16:24]),flush=True)
                if len(data)>65000 and hashlib.sha256(data).hexdigest() not in seen:
                    seen.add(hashlib.sha256(data).hexdigest())
                    dump(key+label+('-return' if trial else ''),data)
    return True

passed=False
try:
    udid,model,ver=choose(k)
    assert model==('iPhone SE (3rd generation)' if k=='S' else 'iPhone 16 Pro Max')
    report.update(model=model,ios=ver)
    event(model+' iOS '+ver)
    sim('boot',udid,check=False,seconds=145)
    try:
        status=sim('bootstatus',udid,'-b',seconds=595,check=False)
        event('bootstatus '+str(status.returncode))
    except sp.TimeoutExpired:event('bootstatus timeout')
    sim('install',udid,str(app),seconds=200)
    event('installed')
    doc=P(sim('get_app_container',udid,bid,'data',seconds=120).stdout.strip())/'Documents'
    assert doc.is_absolute() and ('CoreSimulator' in str(doc) or '/Containers/Data/Application/' in str(doc))
    doc.mkdir(exist_ok=True)
    time.sleep(15)
    passed=verify()
except Exception as e:
    event('problem '+type(e).__name__+' '+str(e)[:120])
finally:
    report['protocolCompleted']=passed
    save()
    if udid:
        try:sim('shutdown',udid,check=False,seconds=25)
        except sp.TimeoutExpired:pass
if not passed:sys.exit(1)

