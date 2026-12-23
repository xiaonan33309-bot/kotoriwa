import XCTest
final class ScreenTests: XCTestCase {
    @MainActor
    func testPhone() {
        continueAfterFailure = true
        let app = XCUIApplication()
        app.launchArguments += ["-AppleLanguages","(en)","-AppleLocale","en_US"]
        XCUIDevice.shared.orientation = .portrait
        app.launch()
        let web = app.webViews.firstMatch
        func capture(_ name: String) {
            Thread.sleep(forTimeInterval: 0.85)
            let pic = XCUIScreen.main.screenshot()
            let item = XCTAttachment(screenshot: pic)
            item.name = "KW-" + name
            item.lifetime = .keepAlways
            self.add(item)
            // A second copy keeps the images available on runners with older xcresulttool versions.
            if let root = FileManager.default.urls(for: .documentDirectory, in: .userDomainMask).first {
                try? FileManager.default.createDirectory(at: root, withIntermediateDirectories: true)
                try? pic.pngRepresentation.write(to: root.appendingPathComponent("KWSnap-" + name + ".png"))
            }
        }
        let login = app.buttons.matching(NSPredicate(format: "label CONTAINS[c] 'sign in' OR label CONTAINS[c] 'log in' OR label CONTAINS[c] 'ログイン'")).firstMatch
        let loginVisible = login.waitForExistence(timeout: 15)
        capture("1-Start")
        print("KWSIZE portrait",app.frame,"web",web.exists ? web.frame : CGRect.zero,"login",loginVisible)
        if loginVisible {login.tap()} else {
            let b = app.descendants(matching:.any).matching(NSPredicate(format:"label == 'Sign in' OR label == 'ログイン'")).firstMatch
            if b.exists {b.tap()}
        }
        let f=app.textFields.firstMatch
        let exists=f.waitForExistence(timeout: 8)
        capture("2-Login")
        print("KWSIZE loginField",exists)
        guard exists else {XCTFail("Login field not found");return}
        f.tap()
        let keyboard=app.keyboards.firstMatch
        let up=keyboard.waitForExistence(timeout:5)
        let action=app.buttons.matching(NSPredicate(format:"label CONTAINS[c] 'Send' OR label CONTAINS[c] '送信'")).firstMatch
        capture("3-Keyboard")
        print("KWSIZE keyboard",up,"frame",up ? keyboard.frame : CGRect.zero,"field",f.frame,"hittable",f.isHittable,"send",action.exists && action.isHittable)
        if action.exists && !action.isHittable && web.exists {
            let a=web.coordinate(withNormalizedOffset:CGVector(dx:0.84,dy:0.84))
            let b=web.coordinate(withNormalizedOffset:CGVector(dx:0.84,dy:0.31))
            a.press(forDuration:0.07,thenDragTo:b)
            capture("4-Scroll")
            print("KWSIZE scrolled",action.isHittable)
        }
        XCUIDevice.shared.orientation = .landscapeLeft
        Thread.sleep(forTimeInterval:1.2)
        capture("5-Rotate")
        print("KWSIZE rotated",app.frame,"keyboard",keyboard.exists,"field",f.exists && f.isHittable,"send",action.exists && action.isHittable)
        XCUIDevice.shared.orientation = .portrait
        Thread.sleep(forTimeInterval:0.8)
        capture("6-Return")
        print("KWSIZE returned",app.frame,app.state == .runningForeground)
    }
}
