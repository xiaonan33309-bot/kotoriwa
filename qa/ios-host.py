"""Instrument only an ephemeral iOS simulator checkout after qa/bridge.cjs."""
import os
from pathlib import Path

def require(value, reason):
    if not value:
        raise SystemExit(reason)

require(os.environ.get("GITHUB_ACTIONS") == "true" and
        os.environ.get("KOTORIWA_PROJECT") == "demo-kotoriwa", "CI fixture only")
root = Path(os.environ["RUNNER_TEMP"]).resolve() / "bridge-test"
require(Path.cwd().resolve() == root and not root.is_symlink(), "unexpected checkout")
def read(name):
    path = Path(name)
    require(path.resolve() == root / name and path.is_file(), "unsafe input " + name)
    return path.read_text()
def once(code, old, new):
    require(code.count(old) == 1, "source drift: " + old[:54])
    return code.replace(old, new, 1)

entry = read('scripts/learner.cjs')
require('qaFlow' in entry and 'qaSignal' in entry and 'hostProbe' in entry, 'missing offline client')
# The expiry must be observed while the real simulator scene is in the
# background. Give simctl time to present Settings on a cold shared host.
# Only the synthetic entitlement is adjusted, never the app expiry check.
entry = once(entry, 'vault?20000:8000', 'vault?65000:8000')
entry = once(entry, "Error('No dismissal')),130000", "Error('No dismissal')),240000")
Path('scripts/learner.cjs').write_text(entry)
path = 'ios/Kotoriwa/AppDelegate.swift'
top, sep, study = read(path).partition('final class StudyController:')
require(bool(sep), 'no StudyController')
study = once(study, 'browser = WKWebView(frame:',
    'QAOffline.install(config, login, end)\n        browser = WKWebView(frame:')
study = once(study, 'URLRequest(url: login,', 'URLRequest(url: QAOffline.mapped(login),')
study = once(study, 'host = login.host', 'host = "127.0.0.1"')
study = once(study, 'url.port == 443', 'url.port == 443 || QAOffline.local(url)')
study = once(study, 'url.scheme == "https" else {',
    '(url.scheme == "https" || QAOffline.local(url)) else {')
# Record the product decision before the independent transport guard.
study = once(study, 'decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {', '''
                 decisionHandler transport: @escaping (WKNavigationActionPolicy) -> Void) {
        let decisionHandler: (WKNavigationActionPolicy) -> Void = { answer in
            QAOffline.policy(action, answer)
            transport(QAOffline.local(action.request.url) ? answer : .cancel)
        }''')
study = once(study, 'if response.isForMainFrame,', 'QAOffline.response(response)\n        if response.isForMainFrame,')
study = once(study, 'closing = true', 'QAOffline.ended(failed)\n        closing = true')
study = once(study, 'dismiss(animated: true, completion: callback)',
    'dismiss(animated: true) { callback?(); QAOffline.dismissed() }')

driver = read('qa/PhoneDimensions.swift')
driver = once(driver, 'runner.view = web', 'runner.view = web\n        QAOffline.client = web')
driver = once(driver, 'runner.view = newClient', 'runner.view = newClient\n        QAOffline.client = newClient')
driver = once(driver, 'let limit = cmd == "1-Start" ? 58 : 14',
              'let limit = cmd == "1-Flow" ? 900 : (cmd == "1-Start" ? 58 : 14)')
driver = once(driver, 'flow:document.documentElement.dataset.flow', 'probe:document.documentElement.dataset.hostProbe||"none",flow:document.documentElement.dataset.flow')
driver += '\n' + read('qa/StudyProbe.swift')

# Only the disposable simulator app needs the loopback fixture.
import plistlib
plist=Path('ios/Kotoriwa/Info.plist')
settings=plistlib.loads(plist.read_bytes())
settings.setdefault('NSAppTransportSecurity',{})['NSAllowsLocalNetworking']=True
plist.write_bytes(plistlib.dumps(settings))
shell = read('qa/iphone.sh')
shell = once(shell, 'defaults write com.apple.iphonesimulator ConnectHardwareKeyboard -bool false',
             '''export CHECK_BRIDGE=1
case "${PHONE_SIZE:?}" in iphone-small|iphone-large) ;; *) exit 2 ;; esac
test "$PWD" = "$RUNNER_TEMP/bridge-test"
study_tmp="$(mktemp -d "$RUNNER_TEMP/ios-study.XXXXXXXX")"
export RUNNER_TEMP="$study_tmp"
mkdir -p evidence''')
run = read('qa/iphone.py')
run = once(run, "devices=listing('devices')", "devices={}  # only a new disposable simulator")
run = once(run, "if not dtype:continue",
    "if not dtype or n!=('iPhone SE (3rd generation)' if kind=='S' else 'iPhone 16 Pro Max'):continue")
run = once(run, "    event('installed')", """    event('installed')
    sim('launch',udid,'com.apple.Preferences',seconds=150)
    event('system app preloaded on disposable simulator')""")
run = once(run, "time.monotonic()-started<1390", "time.monotonic()-started<1880")
run = once(run, "def step(name,timeout,keep=True,capture=None):", '''
import http.server,threading
class Course(http.server.BaseHTTPRequestHandler):
    def log_message(self,*args): pass
    def do_GET(self):
        m=re.fullmatch(r'/sso/login[?]ticket=qa([123])',self.path)
        if not m or self.client_address[0]!='127.0.0.1':
            self.send_response(404)
            self.end_headers()
            return
        n=m.group(1)
        mark=doc/('host-request'+n)
        if mark.exists():mark=doc/'host-duplicate'
        tmp=mark.with_suffix('.tmp')
        tmp.write_text(str(time.time()))
        tmp.replace(mark)
        body=('<!doctype html><meta name="viewport" content="width=device-width, initial-scale=1"><h1 id="course">Offline course '+n+'</h1><a id="external" href="https://other.invalid/" target="_blank" rel="noopener">Outside</a>').encode()
        self.send_response(500 if n=='3' else 200)
        self.send_header('Content-Type','text/html; charset=utf-8')
        self.send_header('Content-Length',str(len(body)))
        self.send_header('Cache-Control','no-store')
        self.send_header('Content-Security-Policy',"default-src 'none';base-uri 'none';form-action 'none'")
        self.end_headers()
        self.wfile.write(body)
srv=http.server.ThreadingHTTPServer(('127.0.0.1',18796),Course)
threading.Thread(target=srv.serve_forever,daemon=True).start()
stamps={}
def collect():
    for f in doc.glob('host-*'):
        if not re.fullmatch(r'host-[a-zA-Z0-9-]+',f.name):continue
        key=f.name[5:]
        if key in stamps:continue
        stamps[key]=round(float(f.read_text()),4)
        print('QA-NATIVE iOS', key, stamps[key], flush=True)
    report['studyTimingsUTCSeconds']=stamps.copy()
def verify_course_paint(key):
    # The DOM can be ready before the foreground WebView composites. On
    # this fixture the detail screen has a wide action below its heading.
    # Sample the simulator screenshot only, never the distributed client.
    name='Host-'+key
    frame=out/(k+'-'+name+'.png')
    check="""
    const sharp=require('sharp');
    (async()=>{
      const {data,info:{width:w,height:h}}=await sharp(process.argv[1])
        .removeAlpha().greyscale().raw().toBuffer({resolveWithObject:true});
      let longest=0,band=0;
      for(let y=Math.floor(h*.12);y<h*.80;y++){
        let dark=0;
        for(let x=0;x<w;x++)if(data[y*w+x]<90)dark++;
        band=dark>w*.60 ? band+1 : 0;
        longest=Math.max(band,longest);
      }
      console.log('PAINT course action dark band',longest,'of',h);
      if(longest<h*.02)process.exitCode=2;
    })().catch(()=>{process.exitCode=1});
    """
    for attempt,delay in enumerate((0,1,3,8,15),1):
        if delay:time.sleep(delay)
        photo(name)
        if not frame.is_file():continue
        rc=sp.run(['node','-e',check,str(frame)],timeout=45).returncode
        if rc==0:
            print('QA-NATIVE visible course action',key,'capture',attempt,flush=True)
            return
        if rc!=2:raise RuntimeError('course image probe failed')
        frame.replace(frame.with_name(frame.stem+'-Missed-'+str(attempt)+'.png'))
        snapshots.discard(name)
        print('PAINT course action not visible',key,attempt,flush=True)
    raise RuntimeError('course action not visible after dismissal '+key)
def pump():
    collect()
    if 'render2' in stamps and 'leaveRequested' not in stamps:
        stamps['leaveRequested']=time.time()
        # Open an installed system app on the disposable simulator. No settings changed.
        sim('launch',udid,'com.apple.Preferences',seconds=120)
        collect()
    if 'leaveRequested' in stamps and 'resumeRequested' not in stamps and time.time()>stamps['deadline2']+1.2:
        stamps['resumeRequested']=time.time()
        sim('launch',udid,bid,seconds=120)
        collect()
    for key in ['retained','course1','course2','course3']:
        ack=doc/('ack-'+key)
        if key in stamps and not ack.exists():
            time.sleep(.3)
            if key in ('course1','course2'):verify_course_paint(key)
            else:photo('Host-'+key)
            ack.touch()
    save()
def judge(flows):
    collect()
    print('QA-NATIVE iOS isolated loopback HTTP server responses; times in Unix seconds; synthetic tickets only',flush=True)
    def seq(*keys):
        return all(k in stamps for k in keys) and all(stamps[a]<=stamps[b] for a,b in zip(keys,keys[1:]))
    def shot(key):return 'Host-'+key in snapshots
    safe=not set(stamps).intersection(['duplicate','unexpectedRequest','newAllowed','mainAllowed',
        'subAllowed','missingURL','badPolicy','changed','missingCourse','signalFailed','notHTTP'])
    first=seq('open1','allow1','request1','http1-200','render1')
    results={
        'OS-04':first and seq('render1','newCancel','mainCancel','retained') and shot('retained'),
        'OS-06':first and seq('retained','closed1','dismiss1','course1','signal1','deadline1')
            and 'button' in stamps and shot('retained') and shot('course1'),
        'OS-07':seq('open2','allow2','request2','http2-200','render2','background','deadline2','active','course2','signal2')
            and seq('deadline2','closed2','dismiss2','course2') and shot('course2'),
        'OS-08':seq('open3','allow3','request3','http3-500','failed3','dismiss3','course3','signal3','deadline3')
            and 'unexpectedRendered500' not in stamps and shot('course3')
    }
    for key in results:
        results[key]=safe and results[key]
        print('QA-NATIVE',key,'PASS' if results[key] else 'UNCONFIRMED',flush=True)
    overlay=seq('retained','isolatedOverlay','closed1') and all(
        seq('dismiss'+str(i),'restored'+str(i),'course'+str(i)) for i in (1,2,3))
    print('QA-NATIVE lesson touch and accessibility isolation, three restores', 'PASS' if overlay else 'UNCONFIRMED',flush=True)
    report['overlayIsolation']=overlay
    report['studyChecks']=results
    report['studyTransport']='loopback HTTP server (offline responses, no live service)'
    save()
    return overlay and all(results.values()) and flows.get('probe')=='done'
def step(name,timeout,keep=True,capture=None):''')
run = once(run, '        time.sleep(.6)', "        if name=='1-Flow':pump()\n        time.sleep(.28 if name=='1-Flow' else .6)")
start = run.index('def verify():')
stop = run.index('passed=False',start)
run = run[:start] + '''def verify():
    first=begin()
    if first.get('page')!='A01' or first.get('bridge')!='yes':
        event('isolated bridge unavailable')
        return False
    flows=step('1-Flow',440,False)
    observed=judge(flows)
    return observed and flows.get('bridge')=='yes' and flows.get('flow')=='passed' and flows.get('page')=='A01'
''' + run[stop:]
run = once(run, '        except sp.TimeoutExpired:pass',
    "        except sp.TimeoutExpired:pass\n        sim('delete',udid,check=False,seconds=60)")
compile(run, 'qa/iphone.py', 'exec')
for dst, content in [(path, top+sep+study), ('qa/PhoneDimensions.swift', driver),
                     ('qa/iphone.py', run), ('qa/iphone.sh', shell)]:
    Path(dst).write_text(content)
print('QA-NATIVE configured simulator-only offline iOS study host')
