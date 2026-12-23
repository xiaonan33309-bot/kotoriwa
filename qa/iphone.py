import subprocess as sp,json,os,re,sys,pathlib,shutil,time
P=pathlib.Path
out=P('evidence').resolve()
tmp=P(os.environ['RUNNER_TEMP'])
wd=tmp/'qa-size-ios'
app=tmp/'Clean/Build/Products/Release-iphonesimulator/Kotoriwa.app'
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
def choose(kind):
    names=['iPhone SE (3rd generation)','iPhone SE (2nd generation)','iPhone 13 mini','iPhone 12 mini','iPhone 16e','iPhone 17e','iPhone 14','iPhone 15','iPhone 16'] if kind=='S' else ['iPhone 17 Pro Max','iPhone 16 Pro Max','iPhone 15 Pro Max','iPhone 14 Pro Max','iPhone 16 Plus','iPhone 15 Plus']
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
def export(code,udid,bundle):
    prefix=code+'-'
    folders=P.home()/'Library/Developer/CoreSimulator/Devices'/udid/'data/Containers/Data/Application'
    for f in folders.glob('*/Documents/KWSnap-*.png'):
        if re.fullmatch('KWSnap-[1-6]-[A-Za-z]+[.]png',f.name):
            shutil.copyfile(f,out/(prefix+f.name[7:]))
    if bundle.exists():
        dest=tmp/('xcshots-'+code)
        r=run(['xcrun','xcresulttool','export','attachments','--path',str(bundle),'--output-path',str(dest)],check=False)
        if r.returncode==0 and (dest/'manifest.json').exists():
            def extract(x):
                if isinstance(x,list):
                    for t in x:extract(t)
                elif isinstance(x,dict):
                    m=re.search(r'KW-([1-6]-[A-Za-z]+)',str(x.get('suggestedHumanReadableName','')))
                    if m and x.get('exportedFileName'):
                        original=dest/P(x['exportedFileName']).name
                        target=out/(prefix+m.group(1)+'.png')
                        if original.is_file() and not target.exists():
                            run(['sips','-s','format','png',str(original),'--out',str(target)],check=False)
                    for v in x.values():extract(v)
            extract(json.loads((dest/'manifest.json').read_text()))
def do_test(code,udid):
    bundle=tmp/('KW-'+code+'.xcresult')
    params=['xcodebuild','test','-project','Kotoriwa.xcodeproj','-scheme','ScreenQA','-configuration','Release',
        '-destination','platform=iOS Simulator,id='+udid,'-parallel-testing-enabled','NO',
        '-derivedDataPath',str(tmp/'DerivedProbe'),'-resultBundlePath',str(bundle),
        'ONLY_ACTIVE_ARCH=YES','CURRENT_PROJECT_VERSION=5','COMPILER_INDEX_STORE_ENABLE=NO']
    rc=1
    try:
        q=run(params,seconds=260,work=wd,check=False)
        text=q.stdout+'\n'+q.stderr
        lines=[l.strip() for l in text.splitlines() if 'KWSIZE' in l or 'error:' in l or 'Executed 1 test' in l or 'TEST SUCCEEDED' in l]
        for line in lines[-14:]:print('NATIVE',code,line[:250],flush=True)
        (out/(code+'-tests.txt')).write_text('\n'.join(l[:290] for l in lines if 'KWSIZE' in l))
        rc=q.returncode
    except sp.TimeoutExpired:print('NATIVE',code,'XCTest timeout',flush=True)
    finally:
        try:export(code,udid,bundle)
        except Exception as e:print('NATIVE export issue',type(e).__name__)
    return rc
data={}
for k in ['S','L']:
    udid=None
    try:
        udid,model,ver=choose(k)
        data[k]={'model':model,'system':ver}
        print('NATIVE device',k,model,ver,flush=True)
        sim('boot',udid,check=False)
        sim('bootstatus',udid,'-b',seconds=210)
        sim('install',udid,str(app))
        sim('launch',udid,'app.kotoriwa.ios','-AppleLanguages','(ja)','-AppleLocale','ja_JP')
        time.sleep(7)
        pic=out/(k+'-0-Clean.png')
        sim('io',udid,'screenshot',str(pic))
        info=run(['sips','-g','pixelWidth','-g','pixelHeight',str(pic)]).stdout
        data[k]['pixels']=[int(v) for v in re.findall(r'pixel(?:Width|Height):\s*([0-9]+)',info)]
        print('NATIVE clean',k,data[k]['pixels'],flush=True)
        sim('terminate',udid,'app.kotoriwa.ios',check=False)
        if (wd/'ready').exists():data[k]['xcResult']=do_test(k,udid)
        data[k]['screens']=len(list(out.glob(k+'-*.png')))
    except Exception as e:
        data.setdefault(k,{})['error']=type(e).__name__
        print('NATIVE simulator issue',k,str(e)[:200],flush=True)
    finally:
        if udid:sim('shutdown',udid,check=False)
        (out/'ios.json').write_text(json.dumps(data,indent=2))
print('NATIVE finished',json.dumps(data))
if not all(v.get('pixels') and v.get('xcResult')==0 and v.get('screens',0)>=4 for v in data.values()):sys.exit(1)
