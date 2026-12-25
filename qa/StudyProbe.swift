
#if targetEnvironment(simulator)
// Added only to the temporary CI build, in the same file as StudyController.
// Every event is an allowlisted word + time. Never log a URL or script value.
@MainActor
private final class QAOffline: NSObject, WKURLSchemeHandler {
    static let shared = QAOffline()
    static weak var client: WKWebView?
    private static var phase = 0
    private static var observed = false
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
        config.setURLSchemeHandler(shared, forURLScheme: "kwqa")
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
        if Self.phase == 2 { Self.stamp("active") }
    }
    static func mapped(_ login: URL) -> URL {
        var local = URLComponents(url: login, resolvingAgainstBaseURL: false)!
        local.scheme = "kwqa"
        return local.url!
    }
    func webView(_ webView: WKWebView, start task: WKURLSchemeTask) {
        guard let url = task.request.url, url.scheme == "kwqa", url.host == "course.invalid",
              url.path == "/sso/login", url.query == "ticket=qa\(Self.phase)",
              url.port == nil, url.user == nil, url.password == nil else {
            Self.stamp("unexpectedRequest")
            task.didFailWithError(URLError(.unsupportedURL))
            return
        }
        let num = Self.phase
        if FileManager.default.fileExists(atPath: Self.folder.appendingPathComponent("host-request\(num)").path) {
            Self.stamp("duplicate")
        }
        Self.stamp("request\(num)")
        let html = """
        <!doctype html><meta name="viewport" content="width=device-width, initial-scale=1">
        <meta http-equiv="Content-Security-Policy" content="default-src 'none';base-uri 'none';form-action 'none'">
        <h1 id="course">Offline course \(num)</h1>
        <a id="external" href="https://other.invalid/" target="_blank" rel="noopener">Outside</a>
        """
        let response = HTTPURLResponse(url: url, statusCode: num == 3 ? 500 : 200,
             httpVersion: "HTTP/1.1", headerFields: ["Content-Type":"text/html; charset=utf-8","Cache-Control":"no-store"])!
        task.didReceive(response)
        task.didReceive(Data(html.utf8))
        task.didFinish()
    }
    func webView(_ webView: WKWebView, stop task: WKURLSchemeTask) {}
    static func policy(_ action: WKNavigationAction, _ answer: WKNavigationActionPolicy) {
        guard let url = action.request.url else { stamp("missingURL"); return }
        if url.host == "other.invalid" {
            let key = action.targetFrame == nil ? "new" : (action.targetFrame?.isMainFrame == true ? "main" : "sub")
            stamp(key + (answer == .cancel ? "Cancel" : "Allowed"))
        } else if url.scheme != "kwqa" || url.host != "course.invalid" || answer != .allow {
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
        let verify = "document.getElementById('course')?.textContent === 'Offline course \(num)' && location.hostname === 'course.invalid' && !window.webkit?.messageHandlers?.kotoriwaSession"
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
                stamp("course\(num)")
                ack("course\(num)") {
                    view.evaluateJavaScript("void window.qaSignal('\(signal)')") { _, error in
                        stamp(error == nil ? "signal\(num)" : "signalFailed")
                    }
                }
            }
        }
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.3) { inspect(140) }
    }
}

extension StudyController {
    func webView(_ source: WKWebView, didFinish nav: WKNavigation!) {
        QAOffline.ready(self, source)
    }
}
#endif
