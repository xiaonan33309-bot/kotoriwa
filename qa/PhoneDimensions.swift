
#if targetEnvironment(simulator)
// Test-host-only driver. The shipping project and HTML are read-only, loaded from the QA checkout.
@MainActor
private final class PhoneDimensions: NSObject {
    private static var trial: PhoneDimensions?
    private weak var view: WKWebView?
    private var attempts = 0
    private var last = ""
    private var timer: Timer?
    private var keyboard = CGRect.zero
    private let folder = FileManager.default.urls(for: .documentDirectory, in: .userDomainMask).first!
    static func begin(_ window: UIWindow) {
        guard let web = findIn(window) else {
            DispatchQueue.main.asyncAfter(deadline: .now() + 0.5) { begin(window) }
            return
        }
        let runner = PhoneDimensions()
        trial = runner
        runner.view = web
        runner.observe()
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
        last=cmd
        switch cmd {
        case "2-Login":
            web.evaluateJavaScript("document.querySelector('[data-go=A02]')?.click()")
        case "3-Keyboard","6-LandscapeKey":
            web.evaluateJavaScript("document.querySelector('input[name=email]')?.focus()")
        case "4-Scroll":
            web.evaluateJavaScript("document.querySelector('[data-go=send]')?.scrollIntoView({block:'center'})")
        case "5-Rotate","7-Back":
            web.endEditing(true)
            scene.requestGeometryUpdate(.iOS(interfaceOrientations:cmd == "5-Rotate" ? .landscapeLeft : .portrait))
        default: break
        }
        DispatchQueue.main.asyncAfter(deadline:.now() + 2.1) { [weak self] in
            guard let runner=self,let w=runner.view else {return}
            let js = """
            (()=>{const bounds = k=>{const e=document.querySelector(k); if(!e)return null;const b=e.getBoundingClientRect();return [Math.round(b.top),Math.round(b.bottom),e.contains(document.elementFromPoint(b.left+b.width/2,b.top+b.height/2))]};return {page:document.querySelector(".screen")?.dataset.p||"none",w:innerWidth,h:innerHeight,field:bounds("input"),send:bounds("[data-go=send]")}})()
            """
            w.evaluateJavaScript(js) { value,error in
                var rec = value as? [String:Any] ?? [:]
                let page = rec["page"] as? String
                if (cmd == "1-Start" && page != "A01" && runner.attempts < 20) ||
                   (cmd == "2-Login" && page != "A02" && runner.attempts < 6) ||
                   (cmd == "3-Keyboard" && runner.keyboard.height == 0 && runner.attempts < 6) {
                    runner.attempts += 1
                    runner.last = ""
                    return
                }
                runner.attempts = 0
                rec["step"]=cmd
                rec["ime"]=Int(runner.keyboard.height)
                rec["webHeight"]=Int(w.frame.height)
                if let data=try? JSONSerialization.data(withJSONObject:rec) {
                    try? data.write(to:runner.folder.appendingPathComponent("kw-"+cmd+".json"),options:.atomic)
                }
            }
        }
    }
}
#endif
