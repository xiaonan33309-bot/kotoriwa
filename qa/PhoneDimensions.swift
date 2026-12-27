
#if targetEnvironment(simulator)
// Test-host-only driver. The shipping project and HTML are read-only, loaded from the QA checkout.
@MainActor
private final class PhoneDimensions: NSObject {
    private static var trial: PhoneDimensions?
    private weak var view: WKWebView?
    private var attempts = 0
    private var usedKeyInput = false
    private static func inputTarget(_ view: UIView) -> UIKeyInput? {
        if view.isFirstResponder, let text = view as? UIKeyInput { return text }
        for child in view.subviews {
            if let result = inputTarget(child) { return result }
        }
        return nil
    }
    private var last = ""
    private var timer: Timer?
    private var keyboard = CGRect.zero
    private let folder = FileManager.default.urls(for: .documentDirectory, in: .userDomainMask).first!
    // The test runner reads timestamps only. Never persist URLs, inputs or web data.
    static func mark(_ event: String) {
        let file = FileManager.default.urls(for: .documentDirectory, in: .userDomainMask).first!
            .appendingPathComponent("diag-" + event)
        if !FileManager.default.fileExists(atPath:file.path) {
            try? String(Date().timeIntervalSince1970).write(to:file,atomically:true,encoding:.utf8)
        }
    }
    static func begin(_ window: UIWindow) {
        mark("window")
        guard let web = findIn(window) else {
            DispatchQueue.main.asyncAfter(deadline: .now() + 0.5) { begin(window) }
            return
        }
        let runner = PhoneDimensions()
        trial = runner
        runner.view = web
        mark("observer")
        runner.observe()
    }
    static func rebound(to newClient: WKWebView) {
        guard let runner = trial, runner.view !== newClient else { return }
        runner.view = newClient
        runner.last = ""
        runner.attempts = 0
    }
    private static func findIn(_ v: UIView) -> WKWebView? {
        if let web = v as? WKWebView { return web }
        for c in v.subviews { if let hit = findIn(c) { return hit } }
        return nil
    }
    @objc private func show(_ n: Notification) {
        keyboard = n.userInfo?[UIResponder.keyboardFrameEndUserInfoKey] as? CGRect ?? .zero
    }
    @objc private func hide(_ n: Notification) { keyboard = .zero }
    private func observe() {
        NotificationCenter.default.addObserver(self,selector:#selector(show(_:)),name: UIResponder.keyboardDidShowNotification,object:nil)
        NotificationCenter.default.addObserver(self,selector:#selector(hide(_:)),name: UIResponder.keyboardDidHideNotification,object:nil)
        timer = Timer.scheduledTimer(timeInterval: 0.4,target:self,selector:#selector(check),userInfo:nil,repeats:true)
    }
    @objc private func check() {
        guard let web=view, let scene=web.window?.windowScene,
              let cmd=try? String(contentsOf: folder.appendingPathComponent("kw-action"),encoding:.utf8),cmd != last else {return}
        PhoneDimensions.mark("read-" + cmd)
        last=cmd
        switch cmd {
        case "1-Flow":
            web.evaluateJavaScript("void window.dispatchEvent(new Event('qaFlow'))")
        case "2-Return":
            web.evaluateJavaScript("document.querySelector('[data-go=back]')?.click()")
        case "2-Login":
            // Render diagnostics only. Do not delay the first screenshot, and
            // never substitute a DOM measurement for a visible frame.
            web.evaluateJavaScript("""
                (() => {
                    const button = document.querySelector('[data-go=A02]');
                    if (!button) return;
                    const surface = document.querySelector('.view');
                    const begin = performance.now();
                    button.click();
                    const marks = window.__qaTransition = {
                        domMs:Math.round(performance.now()-begin),
                        retained:surface === document.querySelector('.view'),
                        ready:!!document.querySelector('[data-p=A02] input[name=email]')
                    };
                    requestAnimationFrame(() => requestAnimationFrame(() => {
                        if (document.querySelector('input[name=email]'))
                            marks.secondFrameMs = Math.round(performance.now()-begin);
                    }));
                })()
                """)
        case "3-Keyboard","6-LandscapeKey":
            web.evaluateJavaScript("document.querySelector('input[name=email]')?.focus()")
        case "4-Hide":
            web.evaluateJavaScript("document.activeElement?.blur()")
            web.endEditing(true)
        case "4-Scroll","6-Scroll":
            web.evaluateJavaScript("document.querySelector('[data-go=send]')?.scrollIntoView({block:'center'})")
        case "5-Rotate","7-Back":
            web.endEditing(true)
            scene.requestGeometryUpdate(.iOS(interfaceOrientations:cmd == "5-Rotate" ? .landscapeLeft : .portrait))
        default: break
        }
        DispatchQueue.main.asyncAfter(deadline:.now() + 2.1) { [weak self] in
            guard let runner=self,let w=runner.view,w === web else {return}
            PhoneDimensions.mark("observe-" + cmd)
            if cmd == "3-Keyboard" && !runner.usedKeyInput && runner.keyboard.height > 0,
               let target = PhoneDimensions.inputTarget(w) {
                target.insertText("kwtest")
                runner.usedKeyInput = true
                runner.last = ""
                return
            }
            if w.isLoading { PhoneDimensions.mark("loading") }
            if w.estimatedProgress >= 1 { PhoneDimensions.mark("progress-complete") }
            let js = """
            (()=>{const bounds = k=>{const e=document.querySelector(k); if(!e)return null;const b=e.getBoundingClientRect();return [Math.round(b.top),Math.round(b.bottom),e.contains(document.elementFromPoint(b.left+b.width/2,b.top+b.height/2)),Math.round(b.left),Math.round(b.right)]};return {entry:document.querySelector("input[name=email]")?.value==="kwtest",transition:window.__qaTransition||null,flow:document.documentElement.dataset.flow||"not-run",bridge:document.documentElement.dataset.checked||"none",page:document.querySelector(".screen")?.dataset.p||"none",w:innerWidth,h:innerHeight,login:bounds("[data-go=A02]"),active:document.activeElement?.tagName||"",field:bounds("input"),send:bounds("[data-go=send]"),heading:bounds("h1"),staticForm:[...document.querySelectorAll("[data-p=A02] .view > *")].every(el=>getComputedStyle(el).animationName==="none")}})()
            """
            w.evaluateJavaScript(js) { value,error in
                guard runner.view === w else { return }
                PhoneDimensions.mark("response-" + cmd)
                if error != nil { PhoneDimensions.mark("js-error-" + cmd) }
                var rec = value as? [String:Any] ?? [:]
                let page = rec["page"] as? String
                let width = rec["w"] as? Int ?? 0
                let height = rec["h"] as? Int ?? 0
                let needsTime: Bool
                switch cmd {
                case "1-Start":
                    needsTime = !w.isUserInteractionEnabled || page != "A01" || !(rec["login"] is [Any]) ||
                        (rec["bridge"] as? String) == "connected" || (rec["bridge"] as? String) == "waiting"
                    if !needsTime { PhoneDimensions.mark("login-visible") }
                case "1-Flow": needsTime = (rec["bridge"] as? String) == "running"
                case "2-Return": needsTime = page != "A01"
                case "2-Login": needsTime = page != "A02"
                case "3-Keyboard": needsTime = runner.keyboard.height == 0 || (rec["entry"] as? Bool) != true
                case "6-LandscapeKey": needsTime = runner.keyboard.height == 0
                case "4-Hide": needsTime = runner.keyboard.height > 0
                case "5-Rotate": needsTime = width <= height
                case "7-Back": needsTime = width >= height
                default: needsTime = false
                }
                let limit = cmd == "1-Start" ? 58 : 14
                if needsTime && runner.attempts < limit {
                    runner.attempts += 1
                    runner.last = ""
                    return
                }
                runner.attempts = 0
                rec["interactive"]=w.isUserInteractionEnabled
                rec["keyInput"]=runner.usedKeyInput
                rec["step"]=cmd
                rec["ime"]=Int(runner.keyboard.height)
                rec["windowWidth"]=Int(w.window?.bounds.width ?? 0)
                rec["windowHeight"]=Int(w.window?.bounds.height ?? 0)
                rec["webHeight"]=Int(w.frame.height)
                let webFrame=w.convert(w.bounds,to:w.window)
                rec["webY"]=Int(webFrame.minY)
                rec["webX"]=Int(webFrame.minX)
                if let data=try? JSONSerialization.data(withJSONObject:rec) {
                    try? data.write(to:runner.folder.appendingPathComponent("kw-"+cmd+".json"),options:.atomic)
                }
            }
        }
    }
}
#endif

