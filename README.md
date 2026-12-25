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

日本区日语学习 App，支持 iPhone 和 Android。当前版本 1.0，iOS 构建 8，Android 构建 8。设备语言决定首次显示，用户可以手动切换中文、日文、越南文、英文、韩文、孟加拉语、泰语、西班牙语和德语。

## 登录与学习

- 用已注册邮箱登录。复制最新验证邮件中的链接，粘贴到原设备。已经单独获配密码的账号也可选择密码登录。服务端验证身份和学习资格，未经同意不会开通 IPPO 关联。
- 学习首页提供 IPPO 入口、课程目录和可选的学习统计。课时标题仅供浏览。点击课程页唯一的主按钮进入 IPPO，再由学员选择课时。视频、音频、练习、证书及周报由 IPPO 提供。
- 统计授权与账号绑定分开，用户可以撤回授权。账号删除需要本人五分钟内重新验证并确认。
- 注册、会员购买、续费及订单查询均在[独立会员网页](WEB-MEMBERSHIP.md)完成。日本自然月每人 ¥1,000 含税，不日割、不打折、不自动续费。手机端没有收款或购买入口。

## 身份与运行成本

有效会员免登录至已确认的连续会员期限或登录满 30 天，以较早者为准。设备保护登录凭据，普通唤醒只检查本地期限。冷启动恢复身份时合并刷新和资格查询。受保护请求由服务端再次校验。已提前购买下月时，到生效时间再核实资格。

App 与会员网页均通过 Firebase Functions 访问业务数据，Firestore 规则拒绝客户端直读写。需企业凭据的目录、授权、取票和统计也经过 Functions，设备直接访问 IPPO 教学网页和媒体。各函数最少 0 个、最多 1 个实例。日本时间零点按批处理到期、续期和待补偿任务，详见[后端说明](functions/README.md)。

## 构建与验证

使用 Node.js 24。仓库不保存生成的 client.html，打包前需要运行构建。以下命令使用隔离的演示地址。

```sh
npm ci --ignore-scripts
npm run check
KOTORIWA_PROJECT=demo-kotoriwa IPPO_ORIGIN=https://provider.invalid npm run build
npm test
npm ci --ignore-scripts --prefix functions
npm --prefix functions test
npm run build:pages
```

- 共用入口为 `scripts/learner.cjs`。九语文案位于 `src/locales`，课程页面位于 `src/ui/directory.ts`。测试不再把演示资源写入原生工程。
- Android 最低 API 26，目标 API 35。Android Studio 打开 `android`，或在 Windows 使用 `scripts/debug-android.ps1`。测试 APK 使用临时签名，不能承诺覆盖安装。发布前应准备长期签名。
- [iOS 工程](ios/README.md)使用 UIKit 和 WKWebView，支持 iOS 16 及以上。未签名的设备包需要另行签名才能安装。
- 回归使用虚拟账号、Firebase 模拟器和支付响应样本。原生通信检查只在临时副本中使用保留测试域名。测试脚本不访问实际学员和商户。
- [商店名称](store/app-store-names.json)随代码维护。审核资料与运维记录单独保管。凭据和签名材料不进入版本库。

## 切换服务环境

`KOTORIWA_PROJECT` 在打包时决定 Firebase 认证域名、Functions 地址和网络访问限制。测试包固定使用测试项目。使用另一个 Firebase 项目须重新构建。不要把测试用户、测试绑定或沙盒订单迁到正式租户。

在同一个可信网关下，IPPO 企业密钥只由服务端保管。新版网关在取票响应中通过 `studyOrigin` 返回配置的 HTTPS 地址。客户端比对票据地址，再由本地受信页面通知原生容器。学习窗口限制在该站点。旧网关缺少此字段时使用构建时的 `IPPO_ORIGIN`。只有服务端和客户端均已支持该协议时，切换同协议的 IPPO 域名才无需重打包。IPPO 租户切换仍需重新确认账号关联、课程范围与有效期。

## 公开说明

[隐私政策](https://xiaonan33309-bot.github.io/kotoriwa/privacy/) · [支持与账号删除](https://xiaonan33309-bot.github.io/kotoriwa/support/#delete)

应用和静态网页共用 `src/notices` 中的九种语言文案。更新时同时核对数据处理流程和生效日期。用 Node.js 22.16 或更新版本执行 `npm run build:pages`，检查产物和站内链接。GitHub Pages 的发布源是独立的 `public-pages` 分支根目录，仅包含 `build/pages` 下的静态文件。请勿上传工作目录或密钥。更新主分支不会触发网页部署。

[应用图标](ios/Kotoriwa/Assets.xcassets/AppIcon.appiconset/AppIcon.png) · [浅色背景标志](brand/Kotoriwa.svg) · [深色背景标志](brand/Kotoriwa-dark.svg)

## 合并后的回归验证

可在 GitHub Actions 中手动运行 `Kotoriwa offline acceptance`。`all` 检查服务端、九语界面及两端模拟器。也可按范围复测失败项目。工作流仅有仓库读取权限，使用虚拟身份、支付样本与本地模拟器，不调用正式学员或支付服务。

- `devices` 检查屏幕尺寸、键盘和应用流程。`study` 检查学习窗口返回、超时与错误处理。
- `recovery` 在 iPhone 上分别检查普通启动和延迟重试。`restart` 在 Android 上检查登录、重启恢复和退出后的再次启动。
- 原生试验脚本仅用于云端临时副本。请勿直接在发版工程中运行。`qa` 及 `functions/test` 均不进入交付包。
- `public-pages/` 是合并时的网站快照。线上仍由同名独立分支提供，生成页面与此快照分别校验。

## 许可

项目源代码按 [MIT](LICENSE) 开源。商标和品牌标识的使用权单独保留。IPPO、Square 等第三方名称只用于说明接口和预览。代码许可不授予第三方服务、接口凭证、内容或商标的使用权。
