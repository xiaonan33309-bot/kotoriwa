# Simulator-only instrumentation, applied in the ephemeral QA checkout.
from pathlib import Path
host=Path('ios/Kotoriwa/AppDelegate.swift')
app=host.read_text()
def once(s,needle,r):
    assert s.count(needle)==1,needle
    return s.replace(needle,r)
app=once(app,'    private var clientReady = false',r'''    private var clientReady = false
    private var qaStart: TimeInterval = 0
    private var qaLoads = 0
    private var qaOld: WKNavigation?
    private var qaNext: WKNavigation?
    private var qaResumes = 0
    private var qaTimes = [String:Double]()
    private var qaObservers = false
    private var qaFile: URL {
        FileManager.default.urls(for: .documentDirectory, in: .userDomainMask).first!.appendingPathComponent("qa-state.json")
    }
    private func qaMark(_ label: String) {
        let t = ProcessInfo.processInfo.systemUptime
        if qaStart == 0 { qaStart = t }
        qaTimes[label] = t - qaStart
        qaTimes[label+"Loads"] = Double(qaLoads)
        qaTimes[label+"Enabled"] = webView.isUserInteractionEnabled ? 1 : 0
        qaTimes[label+"CanRetry"] = !retry.isHidden && retry.isEnabled && retry.window != nil ? 1 : 0
        qaTimes[label+"Spinner"] = spinner.isAnimating ? 1 : 0
        qaTimes[label+"Resumes"] = Double(qaResumes)
        if let raw = try? JSONSerialization.data(withJSONObject:qaTimes) { try? raw.write(to:qaFile,options:.atomic) }
    }
    @objc private func qaBackground(_ note: Notification) {
        if let scene = note.object as? UIScene, scene === viewIfLoaded?.window?.windowScene { qaMark("background") }
    }
    private func qaObserve() {
        if !qaObservers {
            qaObservers = true
            NotificationCenter.default.addObserver(self, selector:#selector(qaBackground(_:)), name:UIScene.didEnterBackgroundNotification, object:nil)
        }
        qaLoads += 1
        qaMark("start\(qaLoads)")
        if qaLoads == 1 {
            DispatchQueue.main.asyncAfter(deadline:.now()+1) { self.qaMark("early") }
            qaPoll()
        }
    }
    private func qaPoll() {
        DispatchQueue.main.asyncAfter(deadline:.now()+0.22) { [weak self] in
            guard let self = self, self.qaLoads == 1 else { return }
            let ack = self.qaFile.deletingLastPathComponent().appendingPathComponent("qa-ack")
            guard let prev = self.qaOld, self.visibleScene, !self.retry.isHidden, self.retry.isEnabled,
                  FileManager.default.fileExists(atPath:ack.path) else { self.qaPoll(); return }
            let p = self.retry.convert(CGPoint(x:self.retry.bounds.midX,y:self.retry.bounds.midY),to:self.view)
            let hit = self.view.hitTest(p,with:nil)
            guard hit === self.retry || hit?.isDescendant(of:self.retry) == true else { self.qaMark("miss");return }
            self.qaMark("press")
            self.retry.sendActions(for:.touchUpInside)
            guard let next = self.startupNavigation, next !== prev, self.qaLoads == 2 else { self.qaMark("badRetry");return }
            self.qaMark("newNavigation")
        }
    }''')
app=once(app,'        startupNavigation = webView.loadFileURL','        qaObserve()\n        startupNavigation = webView.loadFileURL')
app=once(app,'            // A slow navigation','            self.qaMark("timer" + String(self.qaLoads))\n            // A slow navigation')
app=once(app,'        retry.isHidden = false','        retry.isHidden = false\n        qaMark("shown" + String(qaLoads))')
app=once(app,'        clientReady = true\n        startup?.invalidate()\n        spinner.stopAnimating()\n        retry.isHidden = true','        clientReady = true\n        startup?.invalidate()\n        spinner.stopAnimating()\n        retry.isHidden = true\n        qaMark("ready")')
key='    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {'
app=once(app,key,key+r'''
        guard let actual = navigation else { qaMark("missingNavigation");return }
        if qaLoads == 1 {
            qaOld = actual
            qaMark("firstFinish")
        } else if qaLoads == 2, let old=qaOld, actual === startupNavigation, old !== actual {
            qaNext = actual
            qaMark("secondFinish")
            qaForward(webView, didFinish:old)
            DispatchQueue.main.asyncAfter(deadline:.now()+1.5) {
                guard self.startupNavigation === actual, !self.clientReady, !self.awaitingDisplay,
                      self.displayLink == nil, !webView.isUserInteractionEnabled else { self.qaMark("staleAccepted");return }
                self.qaMark("oldIgnored")
                self.qaForward(webView, didFinish:actual)
            }
        } else { qaMark("unplanned") }
    }

    private func qaForward(_ webView: WKWebView, didFinish navigation: WKNavigation!) {''')
app=once(app,'        webView.evaluateJavaScript("window.kotoriwaResume?.()"','        qaResumes += 1\n        qaMark("active")\n        webView.evaluateJavaScript("window.kotoriwaResume?.()"')
host.write_text(app)
driver=Path('qa/PhoneDimensions.swift')
s=driver.read_text()
s=once(s,'return {entry:','return {calls:window.qaCalls??-1,actualResume:window.qaResume??-1,fetchEntries:performance.getEntriesByType("resource").filter(e=>["fetch","xmlhttprequest"].includes(e.initiatorType)).length,entry:')
s=once(s,'\n        case "1-Flow":',r'''
        case "R3-Before":
            web.evaluateJavaScript("""
            (()=>{if(!('qaCalls' in window)){
              window.qaCalls=0;
              const resume=window.kotoriwaResume;
              if(typeof resume==='function'){
                window.qaResume=0;
                window.kotoriwaResume=function(...args){window.qaResume++;return resume.apply(this,args)};
              }
              const f=window.fetch,s=XMLHttpRequest.prototype.send;
              window.fetch=function(...a){window.qaCalls++;return f.apply(this,a)};
              XMLHttpRequest.prototype.send=function(...a){window.qaCalls++;return s.apply(this,a)};
              const box=document.querySelector('input[name=email]');box.value='kwtest';
              box.dispatchEvent(new Event('input',{bubbles:true}));
            }})()
            """)
        case "1-Flow":''')
driver.write_text(s)
runner=Path('qa/iphone.py')
s=runner.read_text()
s=s[:s.index('def verify():')]+r'''
def state():
    f=doc/'qa-state.json'
    return json.loads(f.read_text()) if f.exists() else {}
def wait_for(mark,t=140):
    end=time.monotonic()+t
    while time.monotonic()<end:
        data=state()
        if any(err in data for err in ('miss','badRetry','staleAccepted','unplanned','missingNavigation','start3')):
            raise ValueError('unexpected transition before '+mark)
        if mark in data:return data
        time.sleep(.25)
    raise ValueError('missing '+mark)
def emit(data,key):
    print('QA-NATIVE',key,'elapsed=%.3f'%data[key],*[f'{v}={int(data[key+v])}'for v in ('Loads','Enabled','CanRetry','Spinner','Resumes')],flush=True)
def verify():
    global wall_start
    wall_start=time.time()
    event('launch requested')
    sim('launch',udid,bid,'-AppleLanguages','(en)','-AppleLocale','en_US',seconds=220)
    data=wait_for('firstFinish',200)
    data=wait_for('shown1')
    for label in ['start1','early','firstFinish','timer1','shown1']:emit(data,label)
    assert data['early']<15 and data['earlyCanRetry']==data['earlyEnabled']==0
    assert data['timer1']>=14.95 and data['shown1Loads']==1 and data['shown1CanRetry']==1 and data['shown1Enabled']==0
    time.sleep(.75);photo('0-Retry')
    (doc/'qa-ack').touch()
    data=wait_for('ready',185)
    for label in ['press','start2','newNavigation','secondFinish','oldIgnored','ready']:emit(data,label)
    assert data['pressLoads']==1 and data['pressCanRetry']==1 and data['newNavigationCanRetry']==0
    assert data['oldIgnoredLoads']==2 and data['oldIgnoredEnabled']==data['newNavigationEnabled']==0
    assert data['readyEnabled']==1 and data['readyCanRetry']==data['readySpinner']==0
    assert data['shown1']<=data['press']<=data['start2']<=data['newNavigation']<=data['secondFinish']<data['oldIgnored']<data['ready']
    first=step('1-Start',110)
    second=step('2-Login',120)
    assert first.get('interactive') and first.get('page')=='A01' and second.get('interactive') and second.get('page')=='A02'
    print('CASE OS-01 PASS manual recovery, no auto reload, two distinct navigations, old callback ignored, fresh A01 and A02 visible',flush=True)
    before=step('R3-Before',90)
    assert before.get('entry') and before.get('page')=='A02' and before.get('calls')==0
    sim('launch',udid,'com.apple.Preferences',seconds=60)
    data=wait_for('background',50)
    time.sleep(1.5)
    sim('launch',udid,bid,seconds=60)
    data=wait_for('active',60)
    after=step('R3-After',90)
    data=state()
    for label in ('background','active'):emit(data,label)
    assert data['ready']<data['background']<data['active'] and data['activeLoads']==data['backgroundLoads']==2
    assert data['activeResumes']==data['backgroundResumes']+1 and 'start3' not in data
    assert after.get('interactive') and after.get('page')=='A02' and after.get('entry') and after.get('calls')==0
    assert before['fetchEntries']==after['fetchEntries']
    assert before['actualResume']==0 and after['actualResume']==1
    print('CASE A04-01 PASS iOS A02 same process, input retained, extra file loads=0, resume calls=1, extra JS fetch/XHR=0',flush=True)
    return True
'''+s[s.index('passed=False\n'):]
runner.write_text(s)
print('QA-NATIVE prepared isolated slow navigation study')
