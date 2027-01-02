import UIKit
import WebKit
import Security

@main
final class AppDelegate: UIResponder, UIApplicationDelegate {
    func application(_ application: UIApplication, configurationForConnecting session: UISceneSession,
                     options: UIScene.ConnectionOptions) -> UISceneConfiguration {
        let config = UISceneConfiguration(name: "Kotoriwa", sessionRole: session.role)
        config.delegateClass = SceneDelegate.self
        return config
    }
}

final class SceneDelegate: UIResponder, UIWindowSceneDelegate {
    var window: UIWindow?

    func scene(_ scene: UIScene, willConnectTo session: UISceneSession,
               options connectionOptions: UIScene.ConnectionOptions) {
        guard let scene = scene as? UIWindowScene else { return }
        let window = UIWindow(windowScene: scene)
        window.rootViewController = LearnerController()
        self.window = window
        window.makeKeyAndVisible()
    }
}


@MainActor
private final class DeviceSession: NSObject, WKScriptMessageHandlerWithReply {
    // This flag contains no credentials. Ignore Keychain data surviving an uninstall.
    fileprivate var providerHost: String?
    private let savedHere = "learner-session-in-this-install"
    var hasLocalSession: Bool { UserDefaults.standard.bool(forKey: savedHere) }
    private let query: [String:Any] = [
        kSecClass as String: kSecClassGenericPassword,
        kSecAttrService as String: (Bundle.main.bundleIdentifier ?? "Kotoriwa") + ".session",
        kSecAttrAccount as String: "learner-v1"
    ]

    func userContentController(_ userContentController: WKUserContentController,
                               didReceive message: WKScriptMessage,
                               replyHandler: @escaping (Any?, String?) -> Void) {
        guard message.frameInfo.isMainFrame,
              let url = message.frameInfo.request.url, url.isFileURL,
              let file = Bundle.main.url(forResource: "client", withExtension: "html"),
              url.standardizedFileURL.path == file.standardizedFileURL.path,
              let command = message.body as? String, command.utf8.count <= 8192 else {
            replyHandler(nil, "Unavailable")
            return
        }
        if command.hasPrefix("study:") {
            let host = String(command.dropFirst(6))
            guard host.utf8.count <= 253,
                  host.range(of: #"^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}\z"#,
                             options: .regularExpression) != nil else {
                replyHandler(false, nil)
                return
            }
            providerHost = host
            replyHandler(true, nil)
            return
        }
        if command == "read" {
            guard hasLocalSession else {
                replyHandler("", nil)
                return
            }
            var request = query
            request[kSecReturnData as String] = true
            request[kSecMatchLimit as String] = kSecMatchLimitOne
            var item: CFTypeRef?
            let status = SecItemCopyMatching(request as CFDictionary, &item)
            let text = (item as? Data).flatMap { String(data: $0, encoding: .utf8) }
            replyHandler(status == errSecSuccess ? (text ?? "") : "", nil)
            return
        }
        UserDefaults.standard.removeObject(forKey: savedHere)
        if command.isEmpty {
            let status = SecItemDelete(query as CFDictionary)
            replyHandler(status == errSecSuccess || status == errSecItemNotFound, nil)
            return
        }
        let changes: [String:Any] = [
            kSecAttrAccessible as String: kSecAttrAccessibleWhenUnlockedThisDeviceOnly,
            kSecValueData as String: Data(command.utf8)
        ]
        var status = SecItemUpdate(query as CFDictionary, changes as CFDictionary)
        if status == errSecItemNotFound {
            status = SecItemAdd(query.merging(changes) { _, new in new } as CFDictionary, nil)
        }
        if status == errSecSuccess { UserDefaults.standard.set(true, forKey: savedHere) }
        replyHandler(status == errSecSuccess, nil)
    }
}

final class LearnerController: UIViewController, WKNavigationDelegate {
    private static let paper = UIColor(red: 250/255, green: 251/255, blue: 247/255, alpha: 1)
    private static let accent = UIColor(red: 11/255, green: 65/255, blue: 53/255, alpha: 1)
    // The native cover already shields partial content. Let WebKit paint
    // progressively, including on a slow first launch of its content process.
    private lazy var webView = WKWebView(frame: .zero, configuration: WKWebViewConfiguration())
    private let deviceSession = DeviceSession()
    private var study: StudyController?
    private let startupCover = UIView()
    private let spinner = UIActivityIndicatorView(style: .medium)
    private let retry = UIButton(type: .system)
    private let lateRetry = UIButton(type: .system)
    private static let recoveryHeight: CGFloat = 48
    private var clientBottom: NSLayoutConstraint?
    private var recoveryAttempt = 0
    private var firstDocument = true
    private var canReplaceLateWelcome = false
    private var startupTimedOut = false
    private var startup: Timer?
    private var clientReady = false
    private var mounted = false
    private var appeared = false
    private var needsReload = false
    private var startupNavigation: WKNavigation?
    private var awaitingDisplay = false
    private var displayLink: CADisplayLink?
    private var firstTick = false

    private var visibleScene: Bool {
        guard appeared, let window = viewIfLoaded?.window, !window.isHidden else { return false }
        return window.windowScene?.activationState == .foregroundActive
    }

    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = Self.paper
        NotificationCenter.default.addObserver(self, selector: #selector(keyboardPresented(_:)),
                                               name: UIResponder.keyboardDidShowNotification, object: nil)
        // Keep WebKit rendering under an opaque, touch-blocking native view.
        startupCover.backgroundColor = Self.paper
        spinner.color = Self.accent
        startupCover.isOpaque = true
        startupCover.accessibilityViewIsModal = true
        startupCover.translatesAutoresizingMaskIntoConstraints = false
        view.addSubview(startupCover)
        NSLayoutConstraint.activate([
            startupCover.leadingAnchor.constraint(equalTo: view.leadingAnchor),
            startupCover.trailingAnchor.constraint(equalTo: view.trailingAnchor),
            startupCover.topAnchor.constraint(equalTo: view.topAnchor),
            startupCover.bottomAnchor.constraint(equalTo: view.bottomAnchor)
        ])
        let guide = startupCover.safeAreaLayoutGuide
        retry.isHidden = true
        spinner.color = .darkGray
        spinner.startAnimating()
        NotificationCenter.default.addObserver(self, selector: #selector(resume(_:)),
            name: UIScene.didActivateNotification, object: nil)
        spinner.hidesWhenStopped = true
        let titles = ["zh":"重新加载","ja":"再読み込み","vi":"Tải lại","ko":"다시 로드","bn":"আবার লোড করুন",
                      "th":"โหลดอีกครั้ง","es":"Volver a cargar","de":"Neu laden","en":"Reload"]
        let locale = Locale.preferredLanguages.compactMap { $0.split(separator: "-").first.map(String.init) }
            .first { titles[$0] != nil } ?? "en"
        var button = UIButton.Configuration.filled()
        button.title = titles[locale]
        button.image = UIImage(systemName: "arrow.clockwise")
        button.imagePadding = 10
        button.contentInsets = NSDirectionalEdgeInsets(top: 14, leading: 24, bottom: 14, trailing: 24)
        button.titleLineBreakMode = .byWordWrapping
        button.baseForegroundColor = .white
        button.baseBackgroundColor = Self.accent
        button.cornerStyle = .large
        retry.configuration = button
        retry.addTarget(self, action: #selector(retryStartup), for: .touchUpInside)
        // Keep a native recovery action outside the document if a timed-out
        // load later completes. It never covers a web control.
        var recovery = UIButton.Configuration.plain()
        recovery.title = button.title
        recovery.image = button.image
        recovery.imagePadding = 8
        recovery.baseForegroundColor = Self.accent
        lateRetry.configuration = recovery
        lateRetry.translatesAutoresizingMaskIntoConstraints = false
        lateRetry.isHidden = true
        lateRetry.addTarget(self, action: #selector(reloadLateClient), for: .touchUpInside)
        view.insertSubview(lateRetry, belowSubview: startupCover)
        NSLayoutConstraint.activate([
            lateRetry.centerXAnchor.constraint(equalTo: view.safeAreaLayoutGuide.centerXAnchor),
            lateRetry.widthAnchor.constraint(lessThanOrEqualTo: view.safeAreaLayoutGuide.widthAnchor),
            lateRetry.heightAnchor.constraint(equalToConstant: Self.recoveryHeight),
            lateRetry.bottomAnchor.constraint(equalTo: view.keyboardLayoutGuide.topAnchor)
        ])
        for item in [spinner as UIView, retry as UIView] {
            item.translatesAutoresizingMaskIntoConstraints = false
            startupCover.addSubview(item)
            NSLayoutConstraint.activate([
                item.centerXAnchor.constraint(equalTo: guide.centerXAnchor),
                item.centerYAnchor.constraint(equalTo: guide.centerYAnchor),
                item.heightAnchor.constraint(greaterThanOrEqualToConstant: 52),
                item.widthAnchor.constraint(greaterThanOrEqualToConstant: 144),
                item.widthAnchor.constraint(lessThanOrEqualTo: guide.widthAnchor, constant: -40)
            ])
        }
        // Show recovery even if activation and appearance arrive out of order.
        startup = Timer.scheduledTimer(withTimeInterval: 15, repeats: false) { [weak self] _ in
            guard let self = self, !self.mounted else { return }
            self.mountWhenVisible()
            if !self.mounted { self.failedStartup() }
        }
    }

    override func viewDidAppear(_ animated: Bool) {
        super.viewDidAppear(animated)
        appeared = true
        mountWhenVisible()
    }

    override func viewWillDisappear(_ animated: Bool) {
        appeared = false
        stopDisplayWait()
        super.viewWillDisappear(animated)
    }

    @objc private func retryStartup() {
        guard !clientReady else { return }
        firstDocument = false
        canReplaceLateWelcome = false
        needsReload = true
        mountWhenVisible()
    }

    @objc private func reloadLateClient() {
        guard clientReady, visibleScene, !lateRetry.isHidden, study == nil else { return }
        replaceClient(keepRecovery: false)
    }

    private func clearRecovery() {
        recoveryAttempt += 1
        lateRetry.isHidden = true
        clientBottom?.constant = 0
    }

    private func reserveRecoverySpace() {
        // Keep the frame we verify identical to the one the learner sees.
        // A resize at reveal invalidates the first WebKit surface on slow starts.
        guard let bottom = clientBottom, bottom.constant != -Self.recoveryHeight else { return }
        bottom.constant = -Self.recoveryHeight
        view.layoutIfNeeded()
        if awaitingDisplay { firstTick = true }
    }

    private func offerRecovery() {
        let attempt = recoveryAttempt
        lateRetry.isHidden = false
        // A document can report ready before the first visible frame. Keep
        // recovery until a user actually interacts with the local client.
        // No pixels, field values, gestures or URLs cross this boundary.
        let interaction = """
            return await new Promise(done => {
                const touched = e => {
                    if (!e.isTrusted || !e.target.closest?.('button, a, input, select, textarea')) return;
                    document.removeEventListener('click', touched, true);
                    document.removeEventListener('input', touched, true);
                    done(true);
                };
                document.addEventListener('click', touched, true);
                document.addEventListener('input', touched, true);
            });
            """
        webView.callAsyncJavaScript(interaction, arguments: [:], in: nil, in: .defaultClient) { [weak self] result in
            guard let self = self, self.recoveryAttempt == attempt,
                  case .success(let value) = result, value as? Bool == true else { return }
            self.clearRecovery()
        }
    }

    // Initializing WebKit before the scene is visible can leave a cold window
    // empty even when JavaScript can already query its document.
    private func mountWhenVisible() {
        guard visibleScene, study == nil else { return }
        if mounted {
            if needsReload { replaceClient(keepRecovery: false) }
            else if awaitingDisplay { requestDisplay() }
            return
        }
        mounted = true
        installClient(keepRecovery: false)
    }

    // Reloading the same document does not replace a stalled rendering surface.
    // Retire its bridge and callbacks before installing a fresh local view.
    private func replaceClient(keepRecovery: Bool) {
        startupNavigation = nil
        webView.navigationDelegate = nil
        webView.configuration.userContentController.removeScriptMessageHandler(
            forName: "kotoriwaSession", contentWorld: .page)
        webView.stopLoading()
        webView.removeFromSuperview()
        webView = WKWebView(frame: view.bounds, configuration: WKWebViewConfiguration())
        installClient(keepRecovery: keepRecovery)
    }

    private func installClient(keepRecovery: Bool) {
        let guide = view.safeAreaLayoutGuide
        webView.configuration.userContentController.addScriptMessageHandler(
            deviceSession, contentWorld: .page, name: "kotoriwaSession")
        webView.navigationDelegate = self
        webView.translatesAutoresizingMaskIntoConstraints = false
        webView.backgroundColor = Self.paper
        webView.scrollView.backgroundColor = Self.paper
        webView.scrollView.contentInsetAdjustmentBehavior = .never
        webView.scrollView.bounces = false
        webView.allowsLinkPreview = false
        view.insertSubview(webView, at: 0)
        let bottom = webView.bottomAnchor.constraint(equalTo: view.keyboardLayoutGuide.topAnchor)
        clientBottom = bottom
        NSLayoutConstraint.activate([
            webView.leadingAnchor.constraint(equalTo: guide.leadingAnchor),
            webView.trailingAnchor.constraint(equalTo: guide.trailingAnchor),
            webView.topAnchor.constraint(equalTo: guide.topAnchor),
            bottom
        ])
        let edge = UIScreenEdgePanGestureRecognizer(target: self, action: #selector(goBack(_:)))
        edge.edges = .left
        webView.addGestureRecognizer(edge)
        view.layoutIfNeeded()
        loadClient(keepRecovery: keepRecovery)
    }

    private func coverClient() {
        clearRecovery()
        startupCover.isHidden = false
        webView.isUserInteractionEnabled = false
        webView.accessibilityElementsHidden = true
    }

    private func failedStartup() {
        guard !clientReady else { return }
        startup?.invalidate()
        spinner.stopAnimating()
        reserveRecoverySpace()
        retry.isHidden = false
        if visibleScene { UIAccessibility.post(notification: .layoutChanged, argument: retry) }
    }

    // Ask WebKit to finish its pending drawing transaction. Only request one
    // point of the empty top margin of the bundled client. Never inspect, retain
    // or transmit the result. This is not used on the separate lesson view.
    private func flushLocalDisplay(_ finished: @escaping () -> Void) {
        let config = WKSnapshotConfiguration()
        config.rect = CGRect(x: 0, y: 0, width: 1, height: 1)
        config.afterScreenUpdates = true
        webView.takeSnapshot(with: config) { [weak self, weak client = webView] _, _ in
            guard let self, let client, client === self.webView else { return }
            client.setNeedsDisplay()
            finished()
        }
    }

    // A keyboard resize can leave the focused control composited over an old
    // tile. Finish the local transaction after UIKit has applied the new bounds.
    @objc private func keyboardPresented(_ note: Notification) {
        guard clientReady, visibleScene, study == nil, webView.window === view.window,
              webView.isUserInteractionEnabled else { return }
        view.layoutIfNeeded()
        guard view.keyboardLayoutGuide.layoutFrame.minY < view.safeAreaLayoutGuide.layoutFrame.maxY else { return }
        flushLocalDisplay {}
    }

    // The DOM can be ready while UIKit still shows the welcome screen. Sync
    // just that first transition, without waiting for a WebKit animation timer.
    private func watchFirstSignIn() {
        let check = """
            const app = document.getElementById('app');
            const current = () => app?.firstElementChild?.dataset.p;
            if (current() !== 'A01') return false;
            return await new Promise(done => {
                const observer = new MutationObserver(() => {
                    if (current() === 'A01') return;
                    observer.disconnect();
                    done(current() === 'A02' && document.visibilityState === 'visible');
                });
                observer.observe(app, {childList:true, subtree:true, attributeFilter:['data-p']});
            });
            """
        webView.callAsyncJavaScript(check, arguments: [:], in: nil, in: .defaultClient) { [weak self, weak client = webView] result in
            guard let self, let client, client === self.webView, self.clientReady,
                  self.visibleScene, self.study == nil,
                  case .success(let changed) = result, changed as? Bool == true else { return }
            self.flushLocalDisplay {}
        }
    }

    // A DOM layout and two WebKit animation frames do not guarantee a UIKit
    // display update. Allow a full interval before removing the native loading UI.
    private func requestDisplay() {
        guard visibleScene, displayLink == nil else { return }
        view.layoutIfNeeded()
        webView.setNeedsDisplay()
        webView.scrollView.setNeedsDisplay()
        let link = CADisplayLink(target: self, selector: #selector(displayTick(_:)))
        firstTick = true
        displayLink = link
        link.add(to: .main, forMode: .common)
    }

    private func stopDisplayWait() {
        displayLink?.invalidate()
        displayLink = nil
    }

    @objc private func displayTick(_ link: CADisplayLink) {
        guard link === displayLink else { return }
        if firstTick { firstTick = false; return }
        stopDisplayWait()
        guard awaitingDisplay, visibleScene, webView.window === view.window,
              !webView.bounds.isEmpty else { return }
        // A very slow WebKit launch may return a laid-out but blank first
        // surface. Replace the bundled welcome document once, while covered.
        // Never replay session restoration, a manual retry, or learner input.
        if startupTimedOut, canReplaceLateWelcome, !deviceSession.hasLocalSession {
            replaceClient(keepRecovery: true)
            return
        }
        awaitingDisplay = false
        startupNavigation = nil
        watchFirstSignIn()
        startupCover.isHidden = true
        webView.accessibilityElementsHidden = false
        webView.isUserInteractionEnabled = true
        if !retry.isHidden { offerRecovery() }
        clientReady = true
        startup?.invalidate()
        spinner.stopAnimating()
        retry.isHidden = true
    }

    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        guard let navigation = navigation, navigation === startupNavigation else { return }
        let rendered = """
            await new Promise(done => requestAnimationFrame(() => requestAnimationFrame(() => done())));
            const screen = document.querySelector('.screen[data-p]');
            return document.visibilityState === 'visible' && !!screen &&
                screen.offsetWidth > 0 && screen.offsetHeight > 0;
            """
        webView.callAsyncJavaScript(rendered, arguments: [:], in: nil, in: .page) { [weak self] result in
            guard let self = self, self.startupNavigation === navigation else { return }
            guard case .success(let value) = result, value as? Bool == true else {
                self.failedStartup()
                return
            }
            let present = { [weak self] in
                guard let self, self.startupNavigation === navigation else { return }
                self.awaitingDisplay = true
                self.requestDisplay()
            }
            // Do not expose a late document until WebKit has processed the
            // pending update. The retry button stays active throughout.
            if !self.retry.isHidden && !self.canReplaceLateWelcome {
                self.flushLocalDisplay(present)
            } else {
                present()
            }
        }
    }

    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
        if navigation === startupNavigation, (error as NSError).code != NSURLErrorCancelled { failedStartup() }
    }

    func webView(_ webView: WKWebView, didFail navigation: WKNavigation!, withError error: Error) {
        if navigation === startupNavigation, (error as NSError).code != NSURLErrorCancelled { failedStartup() }
    }

    private func loadClient(keepRecovery: Bool) {
        canReplaceLateWelcome = firstDocument && !deviceSession.hasLocalSession
        firstDocument = false
        startupTimedOut = false
        stopDisplayWait()
        awaitingDisplay = false
        needsReload = false
        clientReady = false
        coverClient()
        startup?.invalidate()
        retry.isHidden = !keepRecovery
        if keepRecovery { reserveRecoverySpace() }
        else { spinner.startAnimating() }
        startup = Timer.scheduledTimer(withTimeInterval: 15, repeats: false) { [weak self] _ in
            guard let self = self, !self.clientReady else { return }
            self.startupTimedOut = true
            // A slow navigation can still finish. Keep recovery available
            // without cancelling it or replaying a saved session.
            self.failedStartup()
        }
        guard let page = Bundle.main.url(forResource: "client", withExtension: "html") else {
            failedStartup()
            return
        }
        deviceSession.providerHost = nil
        startupNavigation = webView.loadFileURL(page, allowingReadAccessTo: page)
    }

    @objc private func goBack(_ gesture: UIScreenEdgePanGestureRecognizer) {
        if gesture.state == .ended && gesture.translation(in: view).x > 58 {
            webView.evaluateJavaScript("window.kotoriwaBack?.()", completionHandler: nil)
        }
    }

    @objc private func resume(_ note: Notification) {
        guard let scene = note.object as? UIScene, scene === viewIfLoaded?.window?.windowScene else { return }
        if let study = study { study.checkDeadline(); return }
        resumeClient()
    }

    private func resumeClient(studyFailed: Bool = false) {
        if !clientReady || needsReload { mountWhenVisible(); return }
        webView.setNeedsDisplay()
        if studyFailed {
            webView.evaluateJavaScript("window.kotoriwaStudyUnavailable?.()", completionHandler: nil)
            return
        }
        guard visibleScene else { return }
        webView.evaluateJavaScript("window.kotoriwaResume?.()", completionHandler: nil)
    }

    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
        guard webView === self.webView else { return }
        stopDisplayWait()
        awaitingDisplay = false
        startupNavigation = nil
        guard clientReady || !appeared else { failedStartup(); return }
        // A remote lesson can stay on screen while the underlying client is
        // reclaimed. Defer its single restore until the reader is visible.
        clientReady = false
        coverClient()
        needsReload = true
        mountWhenVisible()
    }

    func webView(_ view: WKWebView, decidePolicyFor action: WKNavigationAction,
                 decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        guard view === webView, let url = action.request.url else {
            decisionHandler(.cancel)
            return
        }
        if url.isFileURL, action.targetFrame?.isMainFrame == true,
           let file = Bundle.main.url(forResource: "client", withExtension: "html"),
           file.standardizedFileURL.path == url.standardizedFileURL.path {
            decisionHandler(.allow)
            return
        }
        decisionHandler(.cancel)
        if let host = deviceSession.providerHost, study == nil, action.targetFrame?.isMainFrame == true,
           url.scheme == "https", url.host == host, url.user == nil, url.password == nil, url.port == nil,
           url.path == "/sso/login", var target = URLComponents(url: url, resolvingAgainstBaseURL: false),
           target.queryItems?.count == 1, target.queryItems?.first?.name == "ticket",
           let stamp = target.fragment, let ms = Double(stamp), ms.isFinite {
            let end = Date(timeIntervalSince1970: ms / 1000)
            target.fragment = nil
            guard end > Date(), let login = target.url else { return }
            deviceSession.providerHost = nil
            guard visibleScene, presentedViewController == nil, !isBeingDismissed else {
                resumeClient(studyFailed: true)
                return
            }
            let vc = StudyController(login: login, end: end)
            vc.onFinish = { [weak self] failed in
                guard let self = self else { return }
                self.study = nil
                self.view.isUserInteractionEnabled = true
                self.view.accessibilityElementsHidden = false
                self.resumeClient(studyFailed: failed)
            }
            let nav = UINavigationController(rootViewController: vc)
            // Keep the local course composited while the isolated viewer covers it.
            // The underlying controller must not receive input or accessibility focus.
            nav.modalPresentationStyle = .overFullScreen
            study = vc
            self.view.isUserInteractionEnabled = false
            self.view.accessibilityElementsHidden = true
            present(nav, animated: true) { [weak vc] in vc?.presentationCompleted() }
            // A rejected or cancelled transition may not call its completion.
            if presentedViewController !== nav {
                vc.presentationRejected()
            } else {
                nav.transitionCoordinator?.animate(alongsideTransition: nil) { [weak vc] context in
                    if context.isCancelled { vc?.presentationRejected() }
                }
            }
            return
        }
        if action.navigationType == .linkActivated, action.targetFrame?.isMainFrame == true,
           url.absoluteString.range(
               of: #"^https://xiaonan33309-bot\.github\.io/kotoriwa/privacy/((zh|vi|en|ko|bn|th|es|de)/)?$"#,
               options: .regularExpression
           ) != nil {
            UIApplication.shared.open(url, options: [:])
            return
        }
        if url.scheme == "mailto", action.targetFrame?.isMainFrame == true {
            UIApplication.shared.open(url, options: [:]) { [weak self] opened in
                if !opened {
                    self?.webView.evaluateJavaScript("window.kotoriwaMailUnavailable?.()", completionHandler: nil)
                }
            }
        }
    }
}

// Keep remote content out of the bundled app's storage, navigation and JS environment.
final class StudyController: UIViewController, WKNavigationDelegate {
    private let browser: WKWebView
    private var entry: URL?
    private let host: String?
    private let end: Date
    private var expiration: Timer?
    var onFinish: ((Bool) -> Void)?
    private var presented = false
    private var closeRequested = false
    private var closing = false

    init(login: URL, end: Date) {
        let config = WKWebViewConfiguration()
        config.websiteDataStore = .nonPersistent()
        config.allowsInlineMediaPlayback = true
        browser = WKWebView(frame: .zero, configuration: config)
        entry = login
        host = login.host
        self.end = end
        super.init(nibName: nil, bundle: nil)
    }

    required init?(coder: NSCoder) { fatalError("Unsupported initializer") }

    // Compile the deny list before sending a learning ticket. Keep video CDN
    // and course resources available without loading advertising tags.
    private static let privacyRules = { () -> String in
        let domains = [
            "googletagmanager.com", "google-analytics.com", "googleadservices.com", "googlesyndication.com",
            "doubleclick.net", "analytics.google.com", "googleads.com", "googletagservices.com",
            "facebook.net", "facebook.com", "clarity.ms", "hotjar.com", "hotjar.io", "adroll.com",
            "ads-twitter.com", "analytics.twitter.com", "bat.bing.com", "analytics.tiktok.com",
            "tr.line.me", "yads.yahoo.co.jp"
        ]
        // Match the requested resource host. WebKit's if-domain describes the
        // top-level document, and its URL grammar does not support alternation.
        var filters = domains.flatMap { domain -> [String] in
            let suffix = domain.replacingOccurrences(of: ".", with: "[.]") + "[:/]"
            return ["^https?://" + suffix, "^https?://[^/]*[.]" + suffix]
        }
        for path in ["ccm/", "pagead/", "ads/", "g/collect", "collect", "adsid/"] {
            filters.append("^https?://[^/]*google[.][^/]+/" + path)
        }
        let entries = filters.map { ["trigger": ["url-filter": $0], "action": ["type": "block"]] }
        guard let data = try? JSONSerialization.data(withJSONObject: entries) else { return "" }
        return String(decoding: data, as: UTF8.self)
    }()

    override func loadView() { view = browser }

    override func viewDidLoad() {
        super.viewDidLoad()
        title = "IPPO"
        navigationController?.view.backgroundColor = .white
        navigationController?.view.isOpaque = true
        navigationController?.view.accessibilityViewIsModal = true
        browser.isOpaque = true
        browser.backgroundColor = .white
        browser.allowsBackForwardNavigationGestures = true
        navigationItem.leftBarButtonItem = UIBarButtonItem(barButtonSystemItem: .close, target: self, action: #selector(close))
    }

    // A fast failure must never try to dismiss a presentation still in flight.
    func presentationCompleted() {
        guard !closing, !presented else { return }
        guard let nav = navigationController, nav.presentingViewController?.presentedViewController === nav else {
            presentationRejected()
            return
        }
        presented = true
        guard !closeRequested, Date() < end else { close(); return }
        browser.navigationDelegate = self
        WKContentRuleListStore.default().compileContentRuleList(
            forIdentifier: "kotoriwa.study.privacy.1", encodedContentRuleList: Self.privacyRules
        ) { [weak self] rules, _ in
            guard let self = self else { return }
            guard let rules = rules, let login = self.entry, self.end > Date() else {
                self.failed()
                return
            }
            self.entry = nil
            self.browser.configuration.userContentController.add(rules)
            self.browser.load(URLRequest(url: login, cachePolicy: .reloadIgnoringLocalCacheData, timeoutInterval: 30))
        }
        // Continue checking expiry while a learner is dragging or scrolling.
        let timer = Timer(timeInterval: max(0.01, end.timeIntervalSinceNow),
                          target: self, selector: #selector(close), userInfo: nil, repeats: false)
        expiration = timer
        RunLoop.main.add(timer, forMode: .common)
    }

    func checkDeadline() { if Date() >= end { close() } }

    @objc private func close() {
        guard presented else { closeRequested = true; return }
        finish(failed: false)
    }

    private func failed() { finish(failed: true) }

    func presentationRejected() {
        if !presented { finish(failed: true) }
    }

    private func finish(failed: Bool) {
        guard !closing else { return }
        closing = true
        expiration?.invalidate()
        entry = nil
        browser.navigationDelegate = nil
        browser.stopLoading()
        let notifyFailure = failed && Date() < end
        let finish = onFinish
        onFinish = nil
        let callback: (() -> Void)? = { finish?(notifyFailure) }
        // Dismiss from the presenter, including any full-screen media above the lesson.
        guard presented, let nav = navigationController, let presenter = nav.presentingViewController,
              presenter.presentedViewController === nav else { callback?(); return }
        presenter.dismiss(animated: true, completion: callback)
    }

    // A login ticket is single use. Return to the course instead of reloading it.
    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!,
                 withError error: Error) {
        if (error as NSError).code != NSURLErrorCancelled { failed() }
    }

    func webView(_ webView: WKWebView, didFail navigation: WKNavigation!, withError error: Error) {
        if (error as NSError).code != NSURLErrorCancelled { failed() }
    }

    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) { failed() }

    func webView(_ webView: WKWebView, decidePolicyFor response: WKNavigationResponse,
                 decisionHandler: @escaping (WKNavigationResponsePolicy) -> Void) {
        if response.isForMainFrame, let http = response.response as? HTTPURLResponse, http.statusCode >= 400 {
            decisionHandler(.cancel)
            failed()
        } else { decisionHandler(.allow) }
    }

    func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction,
                 decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        guard Date() < end, let url = action.request.url, url.scheme == "https" else {
            decisionHandler(.cancel)
            return
        }
        let sameSite = url.host == host && (url.port == nil || url.port == 443)
            && url.user == nil && url.password == nil
        guard let target = action.targetFrame else {
            decisionHandler(.cancel)
            if sameSite && action.navigationType == .linkActivated { webView.load(action.request) }
            return
        }
        decisionHandler(!target.isMainFrame || sameSite ? .allow : .cancel)
    }
}
