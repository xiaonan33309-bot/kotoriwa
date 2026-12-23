# Kotoriwa iOS

在仓库根目录按[构建说明](../README.md)生成学习端资源。打开 Kotoriwa.xcodeproj，选择 Kotoriwa 和 iOS 16 或更高版本的 iPhone。Debug 使用 app.kotoriwa.preview，Release 使用 app.kotoriwa.ios。

在本目录执行以下命令检查模拟器编译。

```sh
xcodebuild -project Kotoriwa.xcodeproj -scheme Kotoriwa -configuration Debug -sdk iphonesimulator -destination 'generic/platform=iOS Simulator' CODE_SIGNING_ALLOWED=NO build
```

设备包版本 1.0，构建 6。测试网关只用于联调。Cloud 构建不使用分发证书。未签名 .app 不能直接安装、分发到 TestFlight 或送审。签名前核对项目环境、语言资源、图标和学习入口。IPPO 页面使用独立的临时网页容器，不接收本机钥匙串通信通道。
