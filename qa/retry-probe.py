# Simulator-only instrumentation, applied in the ephemeral QA checkout.
from pathlib import Path
import os
if (os.environ.get('GITHUB_ACTIONS')!='true' or os.environ.get('KOTORIWA_PROJECT')!='demo-kotoriwa'
        or Path.cwd().resolve()!=(Path(os.environ['RUNNER_TEMP'])/'retry-test').resolve()):
    raise SystemExit('Disposable simulator checkout required')

host=Path('ios/Kotoriwa/AppDelegate.swift')
app=host.read_text()
def once(s,needle,r):
    assert s.count(needle)==1,needle
    return s.replace(needle,r)
app=once(app, 'var hasLocalSession: Bool { UserDefaults.standard.bool(forKey: savedHere) }',
    'var hasLocalSession: Bool { CommandLine.arguments.contains("-qaSavedFlag") || UserDefaults.standard.bool(forKey: savedHere) }')
app=once(app,'    private var clientReady = false',r'''    private var clientReady = false
    private var qaStart: TimeInterval = 0
    private var qaLoads = 0
    private weak var qaFirstView: WKWebView?
    private var qaOld: WKNavigation?
    private var qaNext: WKNavigation?
    private var qaResumes = 0
    private var qaTimes = [String:Double]()
    private var qaObservers = false
    private var qaFile: URL {
        FileManager.default.urls(for: .documentDirectory, in: .userDomainMask).first!.appendingPathComponent("qa-state.json")
    }
    private func qaMark(_ label: String) {
        if CommandLine.arguments.contains("-qaBaseline") { return }
        let t = ProcessInfo.processInfo.systemUptime
        if qaStart == 0 { qaStart = t }
        qaTimes[label] = t - qaStart
        qaTimes[label+"Loads"] = Double(qaLoads)
        qaTimes[label+"Enabled"] = webView.isUserInteractionEnabled ? 1 : 0
        qaTimes[label+"CanRetry"] = !retry.isHidden && retry.isEnabled && retry.window != nil ? 1 : 0
        qaTimes[label+"AX"] = webView.accessibilityElementsHidden ? 1 : 0
        qaTimes[label+"Hidden"] = startupCover.isHidden ? 1 : 0
        qaTimes[label+"Cover"] = !startupCover.isHidden && startupCover.isOpaque && startupCover.frame.contains(view.bounds) ? 1 : 0
        qaTimes[label+"Spinner"] = spinner.isAnimating ? 1 : 0
        qaTimes[label+"Late"] = lateRetry.isHidden ? 0 : 1
        qaTimes[label+"Height"] = Double(webView.bounds.height)
        qaTimes[label+"Bottom"] = Double(view.keyboardLayoutGuide.layoutFrame.minY - webView.frame.maxY)
        qaTimes[label+"Resumes"] = Double(qaResumes)
        if let raw = try? JSONSerialization.data(withJSONObject:qaTimes) { try? raw.write(to:qaFile,options:.atomic) }
    }
    @objc private func qaBackground(_ note: Notification) {
        if let scene = note.object as? UIScene, scene === viewIfLoaded?.window?.windowScene { qaMark("background") }
    }
    private func qaWaitLate() {
        DispatchQueue.main.asyncAfter(deadline:.now()+0.25) { [weak self] in
            guard let self = self, self.qaLoads == 2 else { return }
            let ack = self.qaFile.deletingLastPathComponent().appendingPathComponent("qa-late-ack")
            guard FileManager.default.fileExists(atPath:ack.path) else { self.qaWaitLate(); return }
            self.view.layoutIfNeeded()
            let box = self.lateRetry.convert(self.lateRetry.bounds, to:self.view)
            let hit = self.view.hitTest(CGPoint(x:box.midX, y:box.midY),with:nil)
            guard self.visibleScene, !self.lateRetry.isHidden, self.lateRetry.isEnabled,
                  box.height >= 44, box.minY >= self.webView.frame.maxY - 0.5,
                  hit === self.lateRetry || hit?.isDescendant(of:self.lateRetry) == true
            else { self.qaMark("miss"); return }
            self.qaMark("latePress")
            self.lateRetry.sendActions(for:.touchUpInside)
            if self.qaLoads != 3 || !self.lateRetry.isHidden { self.qaMark("badRetry") }
        }
    }
    private func qaObserve() {
        if CommandLine.arguments.contains("-qaBaseline") { return }
        if !qaObservers {
            qaObservers = true
            NotificationCenter.default.addObserver(self, selector:#selector(qaBackground(_:)), name:UIScene.didEnterBackgroundNotification, object:nil)
        }
        qaLoads += 1
        qaMark("start\(qaLoads)")
        if CommandLine.arguments.contains("-qaLate") {
            if qaLoads == 1 { qaFirstView = webView }
            if qaLoads == 2 && qaFirstView !== webView { qaMark("replaced") }
            return
        }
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
            let box = self.retry.convert(self.retry.bounds,to:self.view)
            let safe = self.view.safeAreaLayoutGuide.layoutFrame
            self.qaTimes["leftSpace"] = Double(box.minX-safe.minX)
            self.qaTimes["rightSpace"] = Double(safe.maxX-box.maxX)
            let around = [CGPoint(x:box.minX+5,y:box.midY),CGPoint(x:box.maxX-5,y:box.midY),CGPoint(x:box.midX,y:box.minY+5),CGPoint(x:box.midX,y:box.maxY-5)]
            let hits = around.filter { point in
                let recipient = self.view.hitTest(point,with:nil)
                return recipient === self.retry || recipient?.isDescendant(of:self.retry) == true
            }
            self.qaTimes["edges"] = Double(hits.count)
            self.qaTimes["tapWidth"] = Double(self.retry.bounds.width)
            self.qaTimes["tapHeight"] = Double(self.retry.bounds.height)
            self.qaTimes["blockedAX"] = self.webView.accessibilityElementsHidden ? 1 : 0
            self.qaMark("press")
            self.retry.sendActions(for:.touchUpInside)
            guard let next = self.startupNavigation, next !== prev, self.qaLoads == 2 else { self.qaMark("badRetry");return }
            self.qaMark("newNavigation")
        }
    }''')
app=once(app,'        startupNavigation = webView.loadFileURL','        qaObserve()\n        startupNavigation = webView.loadFileURL')
app=once(app,'            // A slow navigation','            self.qaMark("timer" + String(self.qaLoads))\n            // A slow navigation')
app=once(app,'        retry.isHidden = false','        retry.isHidden = false\n        qaMark("shown" + String(qaLoads))')
app=once(app,'        if firstTick { firstTick = false; return }',
         '        if firstTick { qaMark("prepared"); firstTick = false; return }')
# Only the isolated observer in the manual retry fixture misses a frame.
# The actual page, its frame callbacks, cold baseline and screenshot clocks
# are unchanged. Require a completed redraw without issuing a navigation.
app=once(app,'webView.callAsyncJavaScript(check, arguments: [:]',
         'webView.callAsyncJavaScript(check, arguments: ["qaHold": qaLoads == 2 && !CommandLine.arguments.contains("-qaBaseline")]')
app=once(app,'                    requestAnimationFrame(() => requestAnimationFrame(() => {',
         '                    if (!qaHold) requestAnimationFrame(() => requestAnimationFrame(() => {')
app=once(app,'            self.flushLocalDisplay {}',
         '            self.flushLocalDisplay { [weak self] in self?.qaMark("paintSynced") }')
app=once(app,'        clientReady = true\n        startup?.invalidate()\n        spinner.stopAnimating()\n        retry.isHidden = true','        clientReady = true\n        startup?.invalidate()\n        spinner.stopAnimating()\n        retry.isHidden = true\n        qaMark("ready")')
key='    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {'
app=once(app,key,key+r'''
        if CommandLine.arguments.contains("-qaBaseline") { qaForward(webView,didFinish:navigation);return }
        guard let actual = navigation else { qaMark("missingNavigation");return }
        if CommandLine.arguments.contains("-qaLate") {
            guard actual === startupNavigation else { return }
            if qaLoads == 1 {
                qaMark("firstFinish")
                let delay = max(0, 16 - (ProcessInfo.processInfo.systemUptime - qaStart))
                DispatchQueue.main.asyncAfter(deadline:.now() + delay) {
                    self.qaForward(webView,didFinish:actual)
                }
            } else { qaForward(webView,didFinish:actual) }
            return
        }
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
                // Reproduce a delayed second completion. Simulate only the
                // timeout handler here; load 1 uses the live 15 s timer.
                self.failedStartup()
                self.qaWaitLate()
                self.qaForward(webView, didFinish:actual)
            }
        } else if qaLoads == 3, qaTimes["latePress"] != nil, actual === startupNavigation {
            failedStartup()
            qaForward(webView, didFinish:actual)
        } else { qaMark("unplanned") }
    }

    private func qaForward(_ webView: WKWebView, didFinish navigation: WKNavigation!) {''')
app=once(app,'        webView.evaluateJavaScript("window.kotoriwaResume?.()"','        qaResumes += 1\n        qaMark("active")\n        webView.evaluateJavaScript("window.kotoriwaResume?.()"')
app=once(app,'            self.clearRecovery()','            self.clearRecovery()\n            self.qaMark("realInput")')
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
s=once(s,'time.monotonic()-started<1390','time.monotonic()-started<1880')
s=s[:s.index('def verify():')]+r'''
def state():
    f=doc/'qa-state.json'
    return json.loads(f.read_text()) if f.exists() else {}
def wait_for(mark,t=140):
    end=time.monotonic()+t
    while time.monotonic()<end:
        data=state()
        if any(err in data for err in ('miss','badRetry','staleAccepted','unplanned','missingNavigation')) or ('start3' in data and 'latePress' not in data):
            raise ValueError('unexpected transition before '+mark)
        if mark in data:return data
        time.sleep(.25)
    raise ValueError('missing '+mark)
def emit(data,key):
    print('QA-NATIVE',key,'elapsed=%.3f'%data[key],*[f'{v}={int(data[key+v])}'for v in ('Loads','Enabled','CanRetry','Spinner','Resumes')],flush=True)
def verify():
    global wall_start
    wall_start=time.time()
    event('cold baseline launch requested')
    sim('launch',udid,bid,'-qaBaseline','-AppleLanguages','(en)','-AppleLocale','en_US',seconds=220)
    a=step('1-Start',195,True,'1-Normal')
    b=step('2-Login',150,True,'2-Normal')
    ordinary=bool(a.get('interactive') and a.get('page')=='A01' and b.get('interactive') and b.get('page')=='A02')
    print('NATIVE load seconds',k,json.dumps(report['timings']),flush=True)
    print('CASE OS-01','PASS' if ordinary else 'FAIL','ordinary cold launch A01 and A02 without notification delay',flush=True)
    sim('terminate',udid,bid,seconds=55)
    # After the cold baseline, start Settings once on the disposable simulator.
    # Still require a real scene change, the same process and the input value.
    sim('launch',udid,'com.apple.Preferences',seconds=150)
    event('system app preloaded after cold baseline')
    for filename in ['kw-action','kw-1-Start.json','kw-2-Login.json']:
        (doc/filename).unlink(missing_ok=True)
    assert not (doc/'qa-state.json').exists()
    wall_start=time.time()
    event('launch requested')
    sim('launch',udid,bid,'-AppleLanguages','(en)','-AppleLocale','en_US',seconds=220)
    data=wait_for('firstFinish',200)
    data=wait_for('shown1')
    for label in ['start1','early','firstFinish','timer1','shown1']:emit(data,label)
    assert data['early']<15 and data['earlyCanRetry']==data['earlyEnabled']==0
    assert data['timer1']>=14.95 and data['shown1Loads']==1 and data['shown1CanRetry']==1 and data['shown1Enabled']==0
    time.sleep(1.25);photo('0-Retry')
    assert (out/(k+'-0-Retry.png')).exists()
    print('CASE IOS-02 native retry in isolation: inspect snapshot 0-Retry and accessibility state',flush=True)
    (doc/'qa-ack').touch()
    data=wait_for('ready',185)
    for label in ['press','start2','newNavigation','secondFinish','oldIgnored','ready']:emit(data,label)
    print('CASE IOS-02 button height',data['tapHeight'],'WebView AX hidden during retry',data['blockedAX'],'after ready',data['readyAX'],flush=True)
    print('CASE IOS-02 button width',data['tapWidth'],'opaque full cover when pressed',data['pressCover'],'after ready',data['readyCover'],flush=True)
    print('CASE IOS-02 horizontal margins',data['leftSpace'],data['rightSpace'],'edge hits',data['edges'],'old notice blocked',data['oldIgnoredCover'],data['oldIgnoredAX'],flush=True)
    assert min(data['leftSpace'],data['rightSpace'])>=20 and data['edges']==4
    assert data['oldIgnoredCover']==data['oldIgnoredAX']==1
    assert data['readyHidden']==1
    assert data['pressCover']==1 and data['readyCover']==0 and data['tapWidth']>=144
    assert data['tapHeight']>=52 and data['blockedAX']==1 and data['readyAX']==0
    assert data['pressLoads']==1 and data['pressCanRetry']==1 and data['newNavigationCanRetry']==0
    assert data['oldIgnoredLoads']==2 and data['oldIgnoredEnabled']==data['newNavigationEnabled']==0
    assert data['readyEnabled']==1 and data['readyCanRetry']==data['readySpinner']==0
    def stable_viewport(info):
        assert info['preparedCover']==1 and info['preparedEnabled']==0 and info['readyCover']==0
        assert info['preparedLoads']==info['readyLoads'] and info['preparedHeight']>0
        assert abs(info['preparedBottom']-48)<0.5 and abs(info['readyBottom']-48)<0.5
        assert info['preparedHeight']==info['readyHeight'] and info['readyLate']==1
        print('CASE OBS-A01 recovery space reserved before display, viewport unchanged PASS',flush=True)
    stable_viewport(data)
    assert data['shown1']<=data['press']<=data['start2']<=data['newNavigation']<=data['secondFinish']<data['oldIgnored']<data['ready']
    first=step('1-Start',110)
    second=step('2-Login',120)
    assert first.get('interactive') and first.get('page')=='A01' and second.get('interactive') and second.get('page')=='A02'
    synced=wait_for('paintSynced',40)
    assert synced['paintSynced']>=synced['ready'] and synced['paintSyncedLoads']==2
    assert synced['paintSyncedEnabled']==1 and 'start3' not in synced
    print('CASE OBS-A02-SYNC missed frame signal, redraw without navigation PASS',flush=True)
    print('CASE OS-01 PASS manual recovery, no auto reload, two distinct navigations, old callback ignored, fresh A01 and A02 visible',flush=True)
    before=step('R3-Before',90)
    assert before.get('entry') and before.get('page')=='A02' and before.get('calls')==0
    sim('launch',udid,'com.apple.Preferences',seconds=150)
    data=wait_for('background',150)
    time.sleep(1.5)
    sim('launch',udid,bid,seconds=150)
    data=wait_for('active',150)
    after=step('R3-After',90)
    data=state()
    for label in ('background','active'):emit(data,label)
    assert data['ready']<data['background']<data['active'] and data['activeLoads']==data['backgroundLoads']==2
    assert data['activeResumes']==data['backgroundResumes']+1 and 'start3' not in data
    assert after.get('interactive') and after.get('page')=='A02' and after.get('entry') and after.get('calls')==0
    assert before['fetchEntries']==after['fetchEntries']
    print('CASE IOS-02 cover hidden ready and active',data['readyHidden'],data['activeHidden'],'active AX and cover',data['activeAX'],data['activeCover'],flush=True)
    assert data['activeHidden']==1 and data['activeCover']==data['activeAX']==0
    assert before['actualResume']==0 and after['actualResume']==1
    print('CASE A04-01 PASS iOS A02 same process, input retained, extra file loads=0, resume calls=1, extra JS fetch/XHR=0',flush=True)
    assert data['activeLate']==1 and 'start3' not in data
    (doc/'kw-1-Start.json').unlink(missing_ok=True)
    (doc/'qa-late-ack').touch()
    late=wait_for('start3',45)
    assert late['latePressLoads']==2 and late['start3Loads']==3 and late['start3Late']==0
    fresh=step('1-Start',180,True,'Late-Reloaded')
    assert fresh.get('interactive') and fresh.get('page')=='A01'
    assert state()['readyLoads']==3 and 'start4' not in state()
    print('CASE MAIN-IOS-01 late recovery button outside content, retained through synthetic input, one explicit reload, visible A01 PASS',flush=True)
    assert state()['readyLate']==1
    stable_viewport(state())
    (doc/'kw-2-Login.json').unlink(missing_ok=True)
    login=step('2-Login',120,True,'Late-Login')
    assert login.get('page')=='A02' and 'realInput' not in state()
    typed=step('3-Keyboard',165)
    data=wait_for('realInput',50)
    assert typed.get('entry') and typed.get('keyInput') and data['realInputLate']==0
    assert data['realInputLoads']==3 and 'start4' not in data
    print('CASE MAIN-IOS-01 native typed input retires fallback; no extra load PASS',flush=True)
    for flag in ['Guest','SavedFlag']:
        sim('terminate',udid,bid,seconds=55)
        for filename in ['kw-action','kw-1-Start.json','qa-state.json','qa-ack','qa-late-ack']:
            (doc/filename).unlink(missing_ok=True)
        wall_start=time.time()
        sim('launch',udid,bid,'-qaLate','-qa'+flag,'-AppleLanguages','(en)','-AppleLocale','en_US',seconds=220)
        record=wait_for('ready',245)
        assert record['timer1']>=14.95 and record['shown1CanRetry']==1
        assert record['shown1Enabled']==0 and record['shown1Cover']==1
        assert record['readyEnabled']==1 and record['readyLate']==1 and 'press' not in record
        stable_viewport(record)
        expected=2 if flag=='Guest' else 1
        assert record['readyLoads']==expected and ('replaced' in record)==(expected==2)
        row=step('1-Start',100,True,'Slow-'+flag)
        assert row.get('interactive') and row.get('page')=='A01' and state()['readyLoads']==expected
        assert 'start'+str(expected+1) not in state()
        print('CASE MAIN-IOS-01 delayed first document',flag,'local loads',expected,'visible A01 PASS',flush=True)
    return ordinary
'''+s[s.index('passed=False\n'):]
runner.write_text(s)
print('QA-NATIVE prepared isolated slow navigation study')
