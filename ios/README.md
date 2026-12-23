# Kotoriwa · iPhone 预览工程

从 Git 克隆项目后，先在仓库根目录运行 `npm ci --ignore-scripts` ，按根目录说明设置项目和 IPPO 地址，再执行 `npm run build`。独立联调包中已包含联机资源。在装有 iOS SDK 的 Mac 上用 Xcode 打开同目录 Kotoriwa.xcodeproj，选择 Kotoriwa scheme 和 iOS 16 或更新的 iPhone 模拟器，点击 Run。项目自带编译好的本地界面与图标，无需启动服务器或安装第三方包。真机调试时在 Signing & Capabilities 设置开发团队并确认可用的 Bundle ID。

也可在本目录执行模拟器构建。

```sh
xcodebuild -project Kotoriwa.xcodeproj -scheme Kotoriwa -configuration Debug -sdk iphonesimulator -destination 'generic/platform=iOS Simulator' CODE_SIGNING_ALLOWED=NO build
```

联机版从登录入口启动。仅 `npm run build:preview` 为离线模拟。九种界面语言默认跟随设备，可手动选择。

Debug 使用 `app.kotoriwa.preview`，Release 使用 `app.kotoriwa.ios` 和版本 1.0。手动 CI 使用演示域名，校验包名、版本、图标和多语言资源。无签名产物保留一天。签名前用同一提交生成经核验的联机资源。Release 构建号为 3。会员使用 StoreKit 2 与服务端收据校验，测试项目只处理沙盒交易。标准联网版按需读取 IPPO 的真实课程树和学习统计，打开独立学习窗口时才取票。混合联调与离线预览的模拟课程不进入标准构建。连接 Firebase 的方式见仓库根目录说明。正式签名和真机验收另行完成。
