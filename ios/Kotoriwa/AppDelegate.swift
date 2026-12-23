import UIKit
import WebKit
import StoreKit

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
        window.makeKeyAndVisible()
        self.window = window
    }
}

final class LearnerController: UIViewController, WKNavigationDelegate {
    private let store = MembershipStore()
    private let webView = WKWebView(frame: .zero, configuration: WKWebViewConfiguration())
    private var providerHost: String?
    private weak var study: StudyController?

    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = .white
        let guide = view.safeAreaLayoutGuide
        webView.navigationDelegate = self
        webView.translatesAutoresizingMaskIntoConstraints = false
        webView.scrollView.contentInsetAdjustmentBehavior = .never
        webView.scrollView.bounces = false
        webView.allowsLinkPreview = false
        view.addSubview(webView)
        NSLayoutConstraint.activate([
            webView.leadingAnchor.constraint(equalTo: guide.leadingAnchor),
            webView.trailingAnchor.constraint(equalTo: guide.trailingAnchor),
            webView.topAnchor.constraint(equalTo: guide.topAnchor),
            webView.bottomAnchor.constraint(equalTo: view.keyboardLayoutGuide.topAnchor)
        ])
        let edge = UIScreenEdgePanGestureRecognizer(target: self, action: #selector(goBack(_:)))
        edge.edges = .left
        webView.addGestureRecognizer(edge)
        NotificationCenter.default.addObserver(self, selector: #selector(resume),
            name: UIApplication.didBecomeActiveNotification, object: nil)
        NotificationCenter.default.addObserver(self, selector: #selector(suspendPlayback),
            name: UIApplication.willResignActiveNotification, object: nil)
        loadClient()
    }

    private func loadClient() {
        guard let page = Bundle.main.url(forResource: "client", withExtension: "html") else {
            assertionFailure("Missing bundled learner resource")
            return
        }
        if let html = try? String(contentsOf: page, encoding: .utf8),
           let start = html.prefix(400).range(of: "<meta name=\"kotoriwa-cloud\" content=\""),
           let value = html[start.upperBound...].split(separator: "\"", maxSplits: 1).first,
           let url = URL(string: String(value)), url.scheme == "https" {
            if providerHost == nil {
                store.client = webView
                webView.configuration.userContentController.addScriptMessageHandler(
                    store, contentWorld: .page, name: "kotoriwaStore")
                store.observe()
            }
            providerHost = url.host
        }
        webView.loadFileURL(page, allowingReadAccessTo: page)
    }

    @objc private func goBack(_ gesture: UIScreenEdgePanGestureRecognizer) {
        if gesture.state == .ended && gesture.translation(in: view).x > 58 {
            webView.evaluateJavaScript("window.kotoriwaBack?.()", completionHandler: nil)
        }
    }

    @objc private func suspendPlayback() {
        webView.evaluateJavaScript("window.kotoriwaPause?.()", completionHandler: nil)
    }

    @objc private func resume() {
        study?.checkDeadline()
        webView.evaluateJavaScript("window.kotoriwaResume?.()", completionHandler: nil)
    }

    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
        loadClient()
    }

    func webView(_ view: WKWebView, decidePolicyFor action: WKNavigationAction,
                 decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        guard let url = action.request.url else {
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
        if let host = providerHost, study == nil, action.targetFrame?.isMainFrame == true,
           url.scheme == "https", url.host == host, url.user == nil, url.password == nil, url.port == nil,
           url.path == "/sso/login", var target = URLComponents(url: url, resolvingAgainstBaseURL: false),
           target.queryItems?.count == 1, target.queryItems?.first?.name == "ticket",
           let stamp = target.fragment, let ms = Double(stamp), ms.isFinite {
            let end = Date(timeIntervalSince1970: ms / 1000)
            target.fragment = nil
            guard end > Date(), let login = target.url else { return }
            let vc = StudyController(login: login, end: end)
            let nav = UINavigationController(rootViewController: vc)
            nav.modalPresentationStyle = .fullScreen
            study = vc
            present(nav, animated: true)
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
// Only the bundled main frame of the connected client has this handler.
// IPPO runs in a separate WKWebView with no commerce bridge.
@MainActor
private final class MembershipStore: NSObject, WKScriptMessageHandlerWithReply {
    private static let sku = "app.kotoriwa.ios.membership.month"
    private var deliveries: [String: Transaction] = [:]
    private var updates: Task<Void, Never>?
    private var purchasing = false
    weak var client: WKWebView?

    func observe() {
        guard updates == nil else { return }
        updates = Task { [weak self] in
            for await value in Transaction.updates {
                if Task.isCancelled { return }
                guard case .verified(let tx) = value, tx.productID == Self.sku else { continue }
                // Notify the local client only on a StoreKit event. Never poll on app resume.
                self?.client?.evaluateJavaScript("window.kotoriwaStoreUpdated?.()", completionHandler: nil)
            }
        }
    }
    deinit { updates?.cancel() }

    func userContentController(_ userContentController: WKUserContentController,
                               didReceive message: WKScriptMessage,
                               replyHandler: @escaping @MainActor @Sendable (Any?, String?) -> Void) {
        guard message.webView === client, message.frameInfo.isMainFrame,
              let file = Bundle.main.url(forResource: "client", withExtension: "html"),
              let page = message.frameInfo.request.url, page.isFileURL,
              page.standardizedFileURL.path == file.standardizedFileURL.path,
              let body = message.body as? [String:String],
              let command = body["action"] else {
            replyHandler(nil, "DENIED")
            return
        }
        Task { @MainActor in
            do {
                switch command {
                case "buy":
                    guard !purchasing, body["productId"] == Self.sku,
                          let value = body["appAccountToken"], let token = UUID(uuidString: value) else {
                        replyHandler(nil, "DENIED")
                        return
                    }
                    purchasing = true
                    defer { purchasing = false }
                    guard AppStore.canMakePayments,
                          let storefront = await Storefront.current, storefront.countryCode == "JPN",
                          let item = try await Product.products(for: [Self.sku]).first,
                          item.id == Self.sku, item.type == .nonRenewable,
                          item.priceFormatStyle.currencyCode == "JPY", item.price == Decimal(2000) else {
                        replyHandler(nil, "UNAVAILABLE")
                        return
                    }
                    for await unfinished in Transaction.unfinished {
                        if case .verified(let tx) = unfinished, tx.productID == Self.sku,
                           tx.appAccountToken == token {
                            replyHandler(delivery(tx, unfinished), nil)
                            return
                        }
                    }
                    switch try await item.purchase(options: [.appAccountToken(token)]) {
                    case .success(let result):
                        guard case .verified(let tx) = result, tx.productID == Self.sku,
                              tx.appAccountToken == token else {
                            replyHandler(nil, "TRANSACTION")
                            return
                        }
                        replyHandler(delivery(tx, result), nil)
                    case .userCancelled: replyHandler(["status":"cancelled"], nil)
                    case .pending: replyHandler(["status":"pending"], nil)
                    @unknown default: replyHandler(nil, "UNAVAILABLE")
                    }
                case "recover", "restore":
                    if command == "restore" { try await AppStore.sync() }
                    var rows: [[String:String]] = []
                    for await value in Transaction.unfinished {
                        if case .verified(let tx) = value, tx.productID == Self.sku,
                           tx.appAccountToken != nil {
                            rows.append(delivery(tx, value))
                            if rows.count == 8 { break }
                        }
                    }
                    replyHandler(["items": rows], nil)
                case "finish":
                    guard let id = body["transactionId"], let tx = deliveries[id] else {
                        replyHandler(nil,"TRANSACTION")
                        return
                    }
                    await tx.finish()
                    deliveries.removeValue(forKey: id)
                    replyHandler(["status":"finished"], nil)
                default: replyHandler(nil, "ACTION")
                }
            } catch { replyHandler(nil, "UNAVAILABLE") }
        }
    }

    private func delivery(_ tx: Transaction, _ result: VerificationResult<Transaction>) -> [String:String] {
        let id = String(tx.id)
        deliveries[id] = tx
        return ["status":"signed", "transactionId":id, "signedTransaction":result.jwsRepresentation]
    }
}

final class StudyController: UIViewController, WKNavigationDelegate {
    private let browser: WKWebView
    private var entry: URL?
    private let host: String?
    private let end: Date
    private var expiration: Timer?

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

    override func loadView() { view = browser }

    override func viewDidLoad() {
        super.viewDidLoad()
        title = "IPPO"
        browser.allowsBackForwardNavigationGestures = true
        navigationItem.leftBarButtonItem = UIBarButtonItem(barButtonSystemItem: .close, target: self, action: #selector(close))
        browser.navigationDelegate = self
        if let login = entry, end > Date() {
            browser.load(URLRequest(url: login, cachePolicy: .reloadIgnoringLocalCacheData, timeoutInterval: 30))
        }
        entry = nil
        expiration = Timer.scheduledTimer(timeInterval: max(0.01, end.timeIntervalSinceNow),
                                          target: self, selector: #selector(close), userInfo: nil, repeats: false)
    }

    func checkDeadline() { if Date() >= end { close() } }

    @objc private func close() {
        expiration?.invalidate()
        browser.stopLoading()
        dismiss(animated: true)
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
