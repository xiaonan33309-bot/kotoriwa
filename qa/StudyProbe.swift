
#if targetEnvironment(simulator)
// Added only to the temporary CI build, in the same file as StudyController.
// Every event is an allowlisted word + time. Never log a URL or script value.
@MainActor
private final class QAOffline: NSObject {
    static let shared = QAOffline()
    static weak var client: WKWebView?
    private static var phase = 0
    private static var observed = false
    private static var onActivation: (() -> Void)?
    private static var folder: URL {
        FileManager.default.urls(for: .documentDirectory, in: .userDomainMask).first!
    }
    static func stamp(_ key: String, _ date: Date = Date()) {
        let target = folder.appendingPathComponent("host-" + key)
        if FileManager.default.fileExists(atPath: target.path) { return }
        try? String(date.timeIntervalSince1970).write(to: target, atomically: true, encoding: .utf8)
    }
    static func ack(_ key: String, _ action: @escaping () -> Void) {
        if FileManager.default.fileExists(atPath: folder.appendingPathComponent("ack-" + key).path) {
            action()
        } else {
            DispatchQueue.main.asyncAfter(deadline: .now() + 0.15) { ack(key, action) }
        }
    }
    static func install(_ config: WKWebViewConfiguration, _ login: URL, _ deadline: Date) {
        phase += 1
        precondition(phase <= 3 && login.host == "course.invalid" && login.scheme == "https"
            && login.path == "/sso/login" && login.query == "ticket=qa\(phase)" && login.fragment == nil)
        stamp("open\(phase)")
        stamp("deadline\(phase)", deadline)

        guard !observed else { return }
        observed = true
        NotificationCenter.default.addObserver(shared, selector: #selector(QAOffline.suspended(_:)),
            name: UIScene.didEnterBackgroundNotification, object: nil)
        NotificationCenter.default.addObserver(shared, selector: #selector(QAOffline.activated(_:)),
            name: UIScene.didActivateNotification, object: nil)
    }
    @objc private func suspended(_ note: Notification) {
        if Self.phase == 2 { Self.stamp("background") }
    }
    @objc private func activated(_ note: Notification) {
        guard Self.phase == 2 else { return }
        Self.stamp("active")
        let resume = Self.onActivation
        Self.onActivation = nil
        resume?()
    }
    static func mapped(_ login: URL) -> URL {
        var local = URLComponents(url: login, resolvingAgainstBaseURL: false)!
        local.scheme = "http"
        local.host = "127.0.0.1"
        local.port = 18796
        return local.url!
    }
    static func local(_ target: URL?) -> Bool {
        guard let url = target else { return false }
        return url.scheme == "http" && url.host == "127.0.0.1" && url.port == 18796
            && url.path == "/sso/login" && url.query == "ticket=qa\(phase)" && url.user == nil && url.password == nil
    }
    static func policy(_ action: WKNavigationAction, _ answer: WKNavigationActionPolicy) {
        guard let url = action.request.url else { stamp("missingURL"); return }
        if url.host == "other.invalid" {
            let key = action.targetFrame == nil ? "new" : (action.targetFrame?.isMainFrame == true ? "main" : "sub")
            stamp(key + (answer == .cancel ? "Cancel" : "Allowed"))
        } else if !local(url) || answer != .allow {
            stamp("badPolicy")
        } else { stamp("allow\(phase)") }
    }
    static func response(_ response: WKNavigationResponse) {
        guard response.isForMainFrame else { return }
        guard let http = response.response as? HTTPURLResponse else { stamp("notHTTP"); return }
        stamp("http\(phase)-\(http.statusCode)")
    }
    static func ready(_ owner: StudyController, _ browser: WKWebView) {
        let num = phase
        guard num < 3 else { stamp("unexpectedRendered500"); return }
        let verify = "document.getElementById('course')?.textContent === 'Offline course \(num)' && location.hostname === '127.0.0.1' && !window.webkit?.messageHandlers?.kotoriwaSession"
        browser.evaluateJavaScript(verify) { result, _ in
            guard result as? Bool == true else { stamp("missingCourse"); return }
            stamp("render\(num)")
            guard num == 1 else { return }
            DispatchQueue.main.asyncAfter(deadline: .now() + 0.7) {
                browser.evaluateJavaScript("void document.getElementById('external').click()")
                DispatchQueue.main.asyncAfter(deadline: .now() + 0.7) {
                    browser.evaluateJavaScript("void location.assign('https://other.invalid/')")
                    DispatchQueue.main.asyncAfter(deadline: .now() + 1.0) {
                        browser.evaluateJavaScript(verify) { result, _ in
                            guard result as? Bool == true, browser.window != nil else {
                                stamp("changed"); return
                            }
                            stamp("retained")
                            ack("retained") {
                                // Both views should remain attached. A tap or
                                // accessibility navigation must reach only the lesson.
                                if let window = browser.window, let root = window.rootViewController?.view,
                                   let nav = owner.navigationController, let underlying = client,
                                   underlying.window === window, !root.isUserInteractionEnabled,
                                   root.accessibilityElementsHidden, nav.view.accessibilityViewIsModal,
                                   nav.view.isOpaque, browser.isOpaque,
                                   let hit = window.hitTest(CGPoint(x:window.bounds.midX,y:window.bounds.midY),with:nil),
                                   hit === browser || hit.isDescendant(of:browser) {
                                    stamp("isolatedOverlay")
                                } else { stamp("overlayMismatch") }
                                guard let item = owner.navigationItem.leftBarButtonItem,
                                      item.isEnabled, let selector = item.action,
                                      UIApplication.shared.sendAction(selector, to: item.target, from: item, for: nil)
                                else { stamp("noButton"); return }
                                stamp("button")
                            }
                        }
                    }
                }
            }
        }
    }
    static func ended(_ failed: Bool) {
        stamp((failed ? "failed" : "closed") + String(phase))
    }
    static func dismissed() {
        let num = phase
        let signal = ["", "close", "expire", "error"][num]
        stamp("dismiss\(num)")
        func inspect(_ left: Int) {
            guard left > 0 else { stamp("returnTimeout"); return }
            let again = { DispatchQueue.main.asyncAfter(deadline: .now() + 0.25) { inspect(left-1) } }
            guard let view = client, let window = view.window,
                  window.windowScene?.activationState == .foregroundActive,
                  window.rootViewController?.presentedViewController == nil else { again(); return }
            let js = """
            (()=>{const screen=document.querySelector('.screen[data-p="C09"]');
            const a=screen?.querySelector('[role=alert]'),r=a?.getBoundingClientRect();
            return !!screen && screen.offsetWidth>0 && screen.offsetHeight>0 &&
                document.documentElement.dataset.hostProbe==='ready\(num)' &&
                (\(num)===3 ? !!a?.textContent.trim() && r.height>0 && r.bottom>0 && r.top<innerHeight : !a)})()
            """
            view.evaluateJavaScript(js) { value, _ in
                guard value as? Bool == true else { again(); return }
                if let root = window.rootViewController?.view,
                   root.isUserInteractionEnabled, !root.accessibilityElementsHidden,
                   view.isUserInteractionEnabled, !view.accessibilityElementsHidden,
                   let hit = window.hitTest(CGPoint(x:window.bounds.midX,y:window.bounds.midY),with:nil),
                   hit === view || hit.isDescendant(of:view) {
                    stamp("restored\(num)")
                } else { stamp("restoreMismatch\(num)") }
                stamp("course\(num)")
                ack("course\(num)") {
                    view.evaluateJavaScript("void window.qaSignal('\(signal)')") { _, error in
                        stamp(error == nil ? "signal\(num)" : "signalFailed")
                    }
                }
            }
        }
        func beginInspection() {
            DispatchQueue.main.asyncAfter(deadline: .now() + 0.3) { inspect(140) }
        }
        // Expiry can close a lesson while Settings is still in front. Keep the
        // same 35-second UI check, starting only when a client can be inspected.
        if num == 2 && client?.window?.windowScene?.activationState != .foregroundActive {
            stamp("awaitingActivation")
            onActivation = beginInspection
            DispatchQueue.main.asyncAfter(deadline: .now() + 120) {
                guard onActivation != nil else { return }
                onActivation = nil
                stamp("activationTimeout")
            }
        } else {
            beginInspection()
        }
    }
}

extension StudyController {
    func webView(_ source: WKWebView, didFinish nav: WKNavigation!) {
        QAOffline.ready(self, source)
    }
}
#endif
