# Kotoriwa · iPhone 预览工程

从 Git 克隆项目后，先在仓库根目录运行 `npm ci --ignore-scripts` 和 `npm run build` 生成资源。独立预览压缩包内已包含离线资源。在装有 iOS SDK 的 Mac 上用 Xcode 打开同目录 Kotoriwa.xcodeproj，选择 Kotoriwa scheme 和 iOS 16 或更新的 iPhone 模拟器，点击 Run。项目自带编译好的本地界面与图标，无需启动服务器或安装第三方包。真机调试时在 Signing & Capabilities 设置开发团队并确认可用的 Bundle ID。

也可在本目录执行模拟器构建。

```sh
xcodebuild -project Kotoriwa.xcodeproj -scheme Kotoriwa -configuration Debug -sdk iphonesimulator -destination 'generic/platform=iOS Simulator' CODE_SIGNING_ALLOWED=NO build
```

首次打开为已开通示例。顶栏「本地模拟」可以切换到「注册与购买」、异常场景或各设计编号。九种界面语言默认跟随设备，可手动选择。

Debug 使用 `app.kotoriwa.preview`，Release 使用 `app.kotoriwa.ios` 和版本 1.0。CI 只验证无签名编译、包名、版本和资源，不分发安装包。默认构建包含模拟登录、付款和学习流程，请勿用于正式上架。连接 Firebase 的方式见仓库根目录说明。正式签名和真机验收另行完成。
