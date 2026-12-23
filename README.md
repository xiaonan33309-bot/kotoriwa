<p align="center">
  <img src="ios/Kotoriwa/Assets.xcassets/AppIcon.appiconset/AppIcon.png" width="72" height="72" alt="Kotoriwa · 应用图标">
</p>
<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="brand/Kotoriwa-dark.svg">
    <img src="brand/Kotoriwa.svg" width="194" alt="Kotoriwa">
  </picture>
</p>

# Kotoriwa · ことりわ · 小鸟日语

iPhone 和 Android 手机端。常规构建连接 Firebase 测试环境，界面验收使用独立的离线预览。应用内置界面资源，运行时不需要开发服务器。iOS 使用 UIKit 与 WKWebView，Android 使用 Java 与系统 WebView。两端共用 TypeScript 界面、状态和数据接口。发行范围为日本。学习周报由 IPPO 提供。

## 学习版与会员网页

标准构建的 iOS 和 Android 只提供登录、学习和账号隐私管理。注册、每人每月 ¥1,000 含税的会员购买、续费及本人订单在独立 H5 完成。旧预览包含演示收款界面，不能作为实际发布版本使用。

普通后台唤醒仅在设备上检查有效期。冷启动从本机受保护的存储恢复登录时，合并刷新身份与查询权限。首次登录最多保留 30 天，到期、退出及注销会清除。发生退款或停用时，受保护的请求仍由网关和 IPPO 校验。已下发的媒体地址不能由 App 保证即时撤销。

本分支的验证只用虚拟身份、Firebase 模拟器和测试用支付响应。安装包、正式支付、IPPO 商用环境、GitHub Pages 和商店均需单独验证和发布。

## 公开说明

[隐私政策](https://xiaonan33309-bot.github.io/kotoriwa/privacy/) · [支持与账号删除](https://xiaonan33309-bot.github.io/kotoriwa/support/#delete)

应用和静态网页共用 `src/notices` 中的九种语言文案。更新时同时核对数据处理流程和生效日期。用 Node.js 22.16 或更新版本执行 `npm run build:pages`，检查产物和站内链接。GitHub Pages 的发布源是独立的 `public-pages` 分支根目录，仅包含 `build/pages` 下的静态文件。请勿上传工作目录或密钥。更新主分支不会触发网页部署。

[应用图标](ios/Kotoriwa/Assets.xcassets/AppIcon.appiconset/AppIcon.png) · [浅色背景标志](brand/Kotoriwa.svg) · [深色背景标志](brand/Kotoriwa-dark.svg)

## 离线界面验收

会员按日本时间的自然月计费。本月开通、下月预约和续费统一为每月 1,000 日元（含税）。月中或月末开通仍支付全额月费，无折扣、无按日折算，月底到期后不自动续费。日历中剩余天数只表示可使用时间。

1. 仅在明确执行 `npm run build:preview` 后，首次打开显示已开通的模拟学员首页 H01。点右上角语言按钮，选择跟随系统或简体中文、日语、越南语、英语、韩语、孟加拉语、泰语、西班牙语、德语。优先取系统语言列表中支持的第一项，没有匹配时用英语。手选语言保存在设备本地。
2. 点顶栏的「本地模拟」进入中文测试目录。可直达 90 个编号，也可选择「注册与购买」从 A01 开始。切换测试场景会重新生成模拟账户。系统关闭应用进程后，模拟登录和订单可能重置。
3. 在注册页填测试邮箱，例如 learner@example.com。确认协议后，在等待页点验证继续。走本月购买时，在模拟收银台完成付款，刷新付款结果，再刷新开通状态。进入学习时可分别查看信息共享和供方条款，选目标后进入每日练习。也可预约下月，或从已开通场景查看续费和防重复提示。
4. 在学习首页依次打开课程库、日本生活与工作、生活指南、孟加拉语和首课，体验播放进度、标记完成与提问。测试目录还可切换到支付失败、同步延迟、账号冲突、取票过期和学习服务异常。

## 旧离线预览的覆盖范围

| 编号 | 交互范围 |
| --- | --- |
| A01–06、H01–06 | 注册、登录、邮箱验证、语言和会员首页各状态 |
| M01–12、U01–12 | 购买、预约、支付确认、会员证、续费、订单、退款状态、资料和帮助 |
| L01–06、C01–12 | 学习入口、取票异常、目标、每日练习、学习面板、分类、课时和播放器 |
| F01–12 | 测试、训练、词卡、听力、证书、使用指南和提问 |
| D01–15 | 12 个对话框、1 个表单错误、1 个短提示和 1 个加载态 |
| P01–06、S01–03 | 协议、交易与退款说明、取消、同步例外、咨询草稿和会话权限 |

## 开发

完整源码包含已生成的两端资源。修改界面时使用 Node.js 24 和 npm，在本目录执行以下命令。

```sh
npm ci --ignore-scripts
npm run check
npm test
```

执行 `npm run build` 前设置下文的两个非机密环境变量。该命令会编译 TypeScript，并将相同的界面写入 `android/app/src/main/assets/client.html` 与 `ios/Kotoriwa/Resources/client.html`。请修改 src 下的源码。测试执行构建并检查两端资源一致性。

- **Android** 用 Android Studio 打开 android 工程，或在 Windows 设置 JAVA_HOME 和 ANDROID_HOME，安装 JDK 17 或 20、Android SDK Platform 35、Build Tools 35.0.0。在 PowerShell 中运行 `.\scripts\debug-android.ps1`。输出为 `build/Kotoriwa-debug.apk`。脚本使用一次性测试签名，后续构建不保证可以覆盖安装。Gradle 工程未附带 Wrapper。本次用 SDK 命令行脚本生成 APK。最低 API 26，目标 API 35，系统 WebView 需要支持 ES2022。
- **iOS** 在 Mac 的 Xcode 中打开 `ios/Kotoriwa.xcodeproj`，选择 Kotoriwa 和 iOS 16 或更高版本的 iPhone 模拟器。真机需要自行配置开发团队与签名。详见 [iOS 说明](ios/README.md)。
- **可选交互测试** 本次使用 Playwright 1.62.1 和本地 Edge 检查内置资源。已装 Edge 时可运行 `npm install --no-save --package-lock=false playwright@1.62.1`，再运行 `node test/ui/layout.cjs` 和 `node test/ui/flows.cjs`。测试结果位于 build/qa，测试工具不会打包进客户端。原生系统返回、键盘布局、状态栏与真机生命周期需要在设备上另验。

## Firebase 与 IPPO 联调

常规构建禁止使用模拟付款、示例学员和本地学习目录。未登录时只可选择语言、登录和阅读隐私说明。登录后需要服务端核实有效会员及本人授权才能进入 IPPO。通过 Git 获取源码后请先运行上面的构建命令生成界面资源，仓库不收录生成文件。

- 服务端使用 Firebase Authentication、Cloud Functions 和 Firestore。[服务端说明](functions/README.md) 列出数据结构、密钥配置与模拟器命令。数据库规则对所有 App 客户端拒绝读写。只有 Functions 的可信服务身份操作业务数据。不要向其他客户端授予管理权限。
- `src/firebase.ts` 通过 HTTPS 请求 Functions，登录后按需刷新身份。应用唤醒只检查本地期限。开发版采用复制邮件登录链接验证，身份只保存在运行内存。退出或进程结束后重新登录。
- 连接模式需要将 `KOTORIWA_PROJECT` 设为测试项目 ID，`IPPO_ORIGIN` 设为供方 HTTPS 根地址，执行 `npm run build:firebase` 后打包。服务端还需完成独立配置与部署。不要把服务端密钥传入移动端。执行 `npm run build:preview` 或 `npm test` 会生成离线资源。联机打包前务必重新执行 `npm run build`。
- IPPO v2 支持开户、一次性取票、课程分配、停用与恢复、删除、目录和课时结构、账号状态对账、统计授权与撤回，以及学习时长和 JLPT 预测。付费会员可在手机端浏览目录，选中课程后进入隔离的 IPPO 学习窗口。教材、视频、答题、提问、证书和课时进度使用 IPPO 的页面。IPPO 没有开放按课时跳转，App 不显示模拟成绩。
- 学员授权账号关联后才开户。学习统计需要单独同意，可在统计页或账号隐私页撤回。App 只在打开统计页或主动刷新时获取学习数据。企业 API 的访问凭证仅由服务端使用。普通唤醒不会重新取票。
- 仅在专用测试项目执行 `npm run build:study-preview` 可开启混合联调。真实账号和已核验的会员才能进入。会员首页的 IPPO 按钮使用实际单点登录，标注模拟的学习目录、练习、提问与进度仅保存在本机内存，退出后清空。模拟媒体不含 IPPO 教材。标准构建不打包模拟课程或模拟收款。
- 联网 App 默认只登录、学习及管理账户隐私。两端均不打包收款模块，服务器关闭新建苹果订单。原有苹果交易仍按原价处理退款。H5 配置和测试见 [会员中心](WEB-MEMBERSHIP.md)。
- 支付变化触发同步，每天日本时间零点检查失效与续费、核对 IPPO 最新变更。停用后新取票失败，已登录用户下一次翻页或提交答案会被拦截。已发出的音视频链接可能继续有效。
- 账号删除需在五分钟内重新核验身份并确认。服务端锁定登录、删除关联资料、调用 IPPO 删除并移除认证身份。独立订阅 IPPO 的个人账号可能保留。失败项在私有队列跟进。上线前验证真实商店支付、退款、删除及两端真机。
- `src/screens.ts` 对应界面编号，`src/ui` 和 `src/style` 定义页面，`src/mobile.ts` 处理交互与前后台事件，`src/locales` 和 `src/i18n.ts` 管理九语文案。iOS 编译检查只在授权后手动运行，不需要发布证书。

## 应用名称与分发

[商店标题](store/app-store-names.json)按 App Store 的 50 个语言区域维护。设备桌面短名取自 iOS 的 InfoPlist.strings 或 Android 的 app_name.xml。应用内支持九种语言，允许单独切换。语言选择不改变系统桌面语言。图标统一使用橙底白色小鸟。商店可供地区、已上传构建、审核状态和真实上架结果分别确认。

## 许可

项目源代码按 [MIT](LICENSE) 开源。商标和品牌标识的使用权单独保留。IPPO、Square 等第三方名称只用于说明接口和预览。代码许可不授予第三方服务、接口凭证、内容或商标的使用权。
