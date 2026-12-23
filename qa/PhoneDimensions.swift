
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
        case "01-home":
            web.evaluateJavaScript(#"""
            (()=>{
              if(document.querySelector('[name=kotoriwa-cloud]').dataset.project!=='demo-kotoriwa')return;
              const stamp=Date.now(),night=stamp+3600000;
              const classes=['日常の日本語','仕事で使う日本語','日本語能力試験 N5','日本語能力試験 N4','日本語能力試験 N3','日本語能力試験 N2'];
              const lessons=['はじめまして','一日のあいさつ','家族を紹介する','今、何時ですか','買い物をする','駅で道を聞く','食事に誘う','予定を話す'];
              const courses=classes.map((name,i)=>({id:i+1,name,nameJa:name,parent:null,count:[8,12,15,15,20,20][i]}));
              const profile={name:'青木 さくら',nick:'さくら',email:'sample@example.invalid'};
              const reply=data=>new Response(JSON.stringify(data),{headers:{'Content-Type':'application/json'}});
              window.fetch=async (url,opts)=>{
                const {action}=JSON.parse(opts.body);
                if(action==='send')return reply({ok:true});
                if(action==='verify')return reply({profile,idToken:'fixture',refreshToken:'fixture',authTime:stamp,windows:[{start:stamp-10000,end:night}],consented:true,dataConsent:true});
                if(action==='courses')return reply({courses});
                if(action==='course')return reply({course:{id:1,children:[],description:'あいさつや買い物など、身近な場面で使う表現を学びます。',lessons:lessons.map((title,i)=>({id:i+1,position:i+1,title,titleJa:title}))}});
                if(action==='results')return reply({results:{minutes:1115,calculatedAt:stamp,prediction:{level:'N3',overall:72,vocabulary:80,reading:68,listening:71}}});
                throw Error('Offline only');
              };
              const pause=()=>new Promise(r=>setTimeout(r,140));
              const pick=async selector=>{for(let i=0;i<50;i++){let e=document.querySelector(selector);if(e&&!document.querySelector('[aria-busy=true]'))return e;await pause()}throw Error('wait')};
              window.actStore=async key=>{(await pick('[data-go="'+key+'"]')).click();await pause()};
              window.beginStore=async()=>{
                const go=window.actStore;
                await go('A06');await go('set-ja');await go('A02');
                (await pick('[name=email]')).value=profile.email;await go('send');
                (await pick('[name=authLink]')).value='https://demo-kotoriwa.firebaseapp.com/__/auth/action?mode=signIn&oobCode=fixture';await go('verified');
              };
              void window.beginStore()
            })()
            """#)
        case "02-course":
            web.evaluateJavaScript(#"""
            void window.actStore('liveCatalog')
            """#)
        case "03-outline":
            web.evaluateJavaScript(#"""
            void window.actStore('node-1')
            """#)
        case "04-results":
            web.evaluateJavaScript(#"""
            void (async()=>{await window.actStore('back');await window.actStore('back');await window.actStore('liveStats')})()
            """#)
        case "05-languages":
            web.evaluateJavaScript(#"""
            void (async()=>{await window.actStore('back');await window.actStore('U01');await window.actStore('A06')})()
            """#)
        case "90-turn","91-upright","92-turn","93-upright":
            scene.requestGeometryUpdate(.iOS(interfaceOrientations:cmd.contains("upright") ? .portrait : .landscapeLeft))
        default:break
        }
        DispatchQueue.main.asyncAfter(deadline:.now() + 5.0) { [weak self] in
            guard let self, let live=self.view else {return}
            live.evaluateJavaScript(#"""
            (()=>{const page=document.querySelector('.screen');return [page?.dataset.p||'-',page?.lang||'-',document.querySelectorAll('.course-row,li,progress').length,!!document.querySelector('[aria-busy=true]')]})()
            """#) { data, error in
                if cmd=="02-course" || cmd=="03-outline" || cmd.contains("upright") {
                    let marker = self.folder.appendingPathComponent("view-"+cmd+".png")
                    DispatchQueue.main.asyncAfter(deadline:.now()+2) {
                        guard let window=live.window else {return}
                        let r=UIGraphicsImageRenderer(bounds:window.bounds)
                        let shot=r.pngData { _ in
                            window.drawHierarchy(in:window.bounds,afterScreenUpdates:true)
                        }
                        try? shot.write(to:marker,options:.atomic)
                        live.takeSnapshot(with:nil) { image, _ in
                            if let b=image?.pngData() {
                                try? b.write(to:marker.appendingPathExtension("web.png"),options:.atomic)
                            }
                        }
                    }
                }
                if let arr=data as? [Any],let result=try? JSONSerialization.data(withJSONObject:arr){
                    try? result.write(to:self.folder.appendingPathComponent("kw-"+cmd+".json"),options:.atomic)
                }
            }
        }
    }
}
#endif
