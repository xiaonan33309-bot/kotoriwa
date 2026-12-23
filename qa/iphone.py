import subprocess as sp,json,os,re,sys,pathlib,shutil,time
P=pathlib.Path
out=P('evidence').resolve()
tmp=P(os.environ['RUNNER_TEMP'])
wd=tmp/'qa-size-ios'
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
def sample(udid,key):
    p=sim('get_app_container',udid,'app.kotoriwa.ios','data').stdout.strip()
    doc=P(p)/'Documents'
    doc.mkdir(exist_ok=True)
    readings=[]
    for step in ['1-Start','2-Login','3-Keyboard','4-Scroll','5-Rotate','6-LandscapeKey','7-Back']:
        (doc/'kw-action').write_text(step)
        path=doc/('kw-'+step+'.json')
        for i in range(160 if step=='1-Start' else 90):
            time.sleep(0.45)
            if path.exists():break
        if not path.exists():
            print('NATIVE missing probe output',key,step)
            sim('io',udid,'screenshot',str(out/(key+'-'+step+'.png')))
            break
        entry=json.loads(path.read_text())
        readings.append(entry)
        print('NATIVE measurement',key,json.dumps(entry),flush=True)
        sim('io',udid,'screenshot',str(out/(key+'-'+step+'.png')),seconds=80)
    return readings
data={}
for k in [('S' if os.environ['PHONE_SIZE']=='iphone-small' else 'L')]:
    udid=None
    try:
        udid,model,ver=choose(k)
        data[k]={'model':model,'system':ver}
        print('NATIVE simulator',k,model,ver,flush=True)
        sim('boot',udid,check=False)
        try:
            sim('bootstatus',udid,'-b',seconds=480,check=False)
        except sp.TimeoutExpired:
            print('NATIVE checking installation readiness after slow boot',flush=True)
        sim('install',udid,str(app),seconds=170)
        sim('launch',udid,'app.kotoriwa.ios','-AppleLanguages','(en)','-AppleLocale','en_US',seconds=160)
        time.sleep(6)
        data[k]['observations']=sample(udid,k)
    except Exception as e:
        data.setdefault(k,{})['error']=type(e).__name__
        print('NATIVE simulator issue',k,str(e)[:160],flush=True)
    finally:
        (out/'ios.json').write_text(json.dumps(data,indent=2))
        if udid:
            try:sim('shutdown',udid,check=False,seconds=25)
            except sp.TimeoutExpired:pass
if not all(len(v.get('observations',[]))==7 and v['observations'][1].get('page')=='A02' for v in data.values()):sys.exit(1)
