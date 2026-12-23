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
def inspect_times():
    markers={}
    for f in doc.glob('diag-*'):
        if not re.fullmatch(r'diag-[a-zA-Z0-9-]+',f.name):continue
        try:markers[f.name[5:]]=round(float(f.read_text())-wall_start,2)
        except (FileNotFoundError,ValueError):pass
    report['timings']=markers
    save()
def photo(step):
    if step in snapshots:return
    try:
        sim('io',udid,'screenshot',str(out/(k+'-'+step+'.png')),seconds=105)
        snapshots.add(step)
    except Exception as e:event('screenshot delayed '+step+' '+type(e).__name__)
def visible(name,row):
    # Some simulator hosts respond to DOM probes before the compositor draws.
    # Retain any initial blank in the job's temporary directory for diagnosis.
    frame=out/(k+'-'+name+'.png')
    for attempt,delay in enumerate((0,5,12,20)):
        if delay:
            if frame.is_file():frame.replace(tmp/('prior-'+name+'-'+str(attempt)+'.png'))
            snapshots.discard(name)
            time.sleep(delay)
        photo(name)
        if frame.is_file():
            code=sp.run(['node','qa/visible.cjs',str(frame),json.dumps(row)],timeout=45).returncode
            if code==2:raise RuntimeError('invalid screenshot probe')
            if code==0:
                row['paintAttempt']=attempt+1
                save()
                return True
        event('no visible button '+name+' capture '+str(attempt+1))
    row['paintAttempt']=0
    snapshots.discard(name)
    save()
    return False
def step(name,timeout,keep=True):
    # The app writes atomic measurement responses to this disposable simulator's private container.
    action=doc/'kw-next'
    action.write_text(name)
    action.replace(doc/'kw-action')
    result=doc/('kw-'+name+'.json')
    since=time.monotonic()
    while not result.exists() and time.monotonic()-since < timeout and time.monotonic()-started<1390:
        time.sleep(.6)
        if name=='1-Start' and k=='L' and time.monotonic()-since>78 and '0-Loading' not in snapshots:
            inspect_times()
            if not result.exists():photo('0-Loading')
    inspect_times()
    if not result.exists():
        if name.startswith('6-') and ('read-'+name) in report['timings']:
            event('landscape input response still pending')
        event('no response at '+name)
        photo(name+'-Missing')
        return {}
    row=json.loads(result.read_text())
    report['readings'].append(row)
    print('NATIVE measurement',k,json.dumps(row),flush=True)
    save()
    if keep and not name.startswith('x-') and (os.environ.get('CHECK_IOS_PAINT')=='1'):
        if not visible(name,row):return {}
    elif keep:photo(name)
    return row
def hidden(row,key='send'):
    box=row.get(key)
    return not box or box[0]<0 or box[1]>row.get('h',0) or not box[2]
def begin():
    global wall_start
    wall_start=time.time()
    event('launch requested')
    sim('launch',udid,bid,'-AppleLanguages','(en)','-AppleLocale','en_US',seconds=220)
    event('launch returned')
    first=step('1-Start',245,True)
    inspect_times()
    print('NATIVE load seconds',k,json.dumps(report['timings']),flush=True)
    if not first.get('interactive'):
        event('first page did not become interactive')
        return {}
    return first
def verify():
    first=begin()
    print('NATIVE cold-start', k, 'PASS' if first.get('page')=='A01' else 'UNRESOLVED',flush=True)
    if first.get('page')!='A01' and time.monotonic()-started<1050:
        report['firstAttempt']=report.get('timings',{}).copy()
        event('checking warm launch after an unresolved cold start')
        sim('terminate',udid,bid,check=False,seconds=50)
        for f in doc.iterdir():
            if re.fullmatch(r'diag-[A-Za-z0-9-]+|kw-action|kw-1-Start.json',f.name):f.unlink(missing_ok=True)
        snapshots.discard('1-Start')
        first=begin()
        print('NATIVE warm-start',k,'PASS' if first.get('page')=='A01' else 'UNRESOLVED',flush=True)
        if k=='L':photo('1-Warm')
    if first.get('page')!='A01':return False
    if os.environ.get('CHECK_BRIDGE')=='1':
        if first.get('bridge')!='yes':
            event('provider bridge unavailable')
            return False
        event('provider bridge acknowledged offline course host')
    login=step('2-Login',135,True)
    if login.get('page')!='A02':return False
    ok=True
    if k in ('S','L'):
        vertical=step('3-Keyboard',145)
        ok=bool(vertical.get('ime',0)>0 and vertical.get('field') and vertical.get('page')=='A02')
        if hidden(vertical) and vertical:step('4-Scroll',90)
        ok=ok and not hidden(vertical) and not hidden(vertical,'field')
        step('4-Hide',100,False)
    rotate=step('5-Rotate',130,True)
    if not rotate or rotate.get('w',0)<=rotate.get('h',0):
        photo('5-Orientation')
        ok=False
    horiz=step('6-LandscapeKey',180)
    if horiz and hidden(horiz):step('6-Scroll',90)
    back=step('7-Back',140)
    for stepName,expected in [('pw','A07'),('bad','A07'),('ok','H01'),('tap-liveCatalog','C01'),('tap-node-1','C09'),('tap-node-2','C09'),('tap-launchCourse','D05'),('tap-accept','D05'),('cancel','C09'),('root','H01'),('tap-liveStats','L06'),('tap-allowStats','L06'),('tap-withdrawStats','L06'),('tap-back','H01'),('tap-U01','U01'),('tap-D01','D01')]:
        record=step('x-'+stepName,60)
        if record.get('page')!=expected or record.get('busy') or record.get('modal')!=(expected in ('D01','D05')) or (stepName in ('bad','tap-accept') and not record.get('alert')):
            event('failed synthetic step '+stepName)
            return False
    for stepName,expected in [('cancel2','U01'),('tap-U12','U12'),('tap-S01','S01'),('cancel3','U12'),('tap-D02','D02'),('tap-closeAccount','D03'),('tap-home','A01')]:
        record=step('x-'+stepName,60)
        if record.get('page')!=expected or record.get('busy') or record.get('modal')!=(expected=='D02'):
            event('failed synthetic step '+stepName)
            return False
    event('23 isolated reader transitions OK')
    return bool(ok and not hidden(horiz) and not hidden(horiz,'field') and horiz.get('ime',0)>0 and horiz.get('windowWidth',0)>horiz.get('windowHeight',0)
        and horiz.get('page')=='A02' and back.get('page')=='A02'
        and back.get('windowHeight',0)>back.get('windowWidth',0))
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
    stock=tmp/'Stock/Build/Products/Release-iphonesimulator/Kotoriwa.app'
    sim('install',udid,str(stock),seconds=200)
    sim('launch',udid,bid,'-AppleLanguages','(en)','-AppleLocale','en_US',seconds=175)
    stockOK=False
    stockStarted=time.monotonic()
    for delay in (8,12,23,30,40,50):
        time.sleep(delay)
        snapshots.discard('0-Clean')
        photo('0-Clean')
        fp=out/(k+'-0-Clean.png')
        if fp.is_file() and sp.run(['node','qa/welcome-check.cjs',str(fp)],timeout=20).returncode==0:
            stockOK=True
            break
    event('elapsed after launch returned '+str(round(time.monotonic()-stockStarted,1)))
    event('clean launch '+('PASS' if stockOK else 'UNRESOLVED'))
    sim('terminate',udid,bid,check=False,seconds=40)
    sim('uninstall',udid,bid,seconds=100)
    sim('install',udid,str(app),seconds=200)
    event('installed')
    doc=P(sim('get_app_container',udid,bid,'data',seconds=120).stdout.strip())/'Documents'
    assert doc.is_absolute() and ('CoreSimulator' in str(doc) or '/Containers/Data/Application/' in str(doc))
    doc.mkdir(exist_ok=True)
    time.sleep(15)
    passed=verify() and stockOK
except Exception as e:
    event('problem '+type(e).__name__+' '+str(e)[:120])
finally:
    report['protocolCompleted']=passed
    save()
    if udid:
        try:sim('shutdown',udid,check=False,seconds=25)
        except sp.TimeoutExpired:pass
if not passed:sys.exit(1)

