# Kotoriwa 会员中心

待 IPPO 书面确认的测试规则。日本自然月，每月 1,000 日元含税，1、3、6、12 个月一次付清，默认 3 个月。初次购买于确认付款后立即生效，当月计第一个月。会员没有起始月份选择。有效期内可随时叠加购买，付款后立即顺延已连续付费的会员期限。无日割、折扣或自动续费。IPPO 计费口径与正式参数确认前，保持 Square 关闭。

## 边界

- Firebase Hosting 仅托管 member，使用项目默认 https://PROJECT.web.app 域名。/api 同源重写至东京 kotoriwa。浏览器不连接 Firestore。App 和 H5 共用 Firebase 邮箱链接登录，复制邮件中的验证链接并粘贴到原页面，链接和密码不要发给客服。网页只在当前标签页暂存短期 ID token，刷新页面可继续使用，退出或身份失效时清理。网页不保存 refresh token。
- npm run build 默认生成学习版联网资源。在测试环境配置 KOTORIWA_PROJECT 和 IPPO_ORIGIN。学习版入口为 scripts/learner.cjs，手机端不含支付模块。旧实现保存在版本历史，服务器只处理既有苹果交易和通知。
- App 端无注册、购买、续费或外链导购。仅显示学习入口或访问提示。H5 提供注册、登录、支付、按月查询本人订单及打开 App 的入口。授权 IPPO 共享后进入学习。Web 会员变动沿用已有月份文档触发器及零点对账，不新增常驻服务。

## App 下载入口

- 注册并完成邮箱验证或登录成功后，会员中心和订单页显示下载区，无需先付款。登录前、邮箱验证、确认支付和退出后不显示。学习权限仍由服务端校验。
- iPhone 使用 [日本 App Store 正式地址](https://apps.apple.com/jp/app/id6850769887)。确认日本区已公开可下载后，将 member/member.js 中的 iosListed 改为 true，去掉上架提示。
- Android 测试包仅在两个明确列出的测试站来源提供。共用 Firebase 项目切换正式环境时，先将 androidRelease 设置为经过验证的正式 APK 地址，并关闭测试包入口。其他来源在缺少正式包时仅显示未发布提示。下载跳转不携带会话或用户信息。

## 沙盒配置与验收

1. 学习版单独运行时不启用 KOTORIWA_ENABLE_SQUARE，不要求 Square 密钥，支付入口和回调关闭。需要接入会员网页时，部署参数和运行环境都要配置 KOTORIWA_ENABLE_SQUARE=true 并重新部署网关。在独立测试项目的 Secret Manager 配置 SQUARE_ACCESS_TOKEN、SQUARE_SIGNATURE_KEY。参数 SQUARE_MODE=sandbox、SQUARE_LOCATION_ID、SQUARE_MERCHANT_ID 取自同一日本沙盒商户。SQUARE_NOTIFICATION_URL 使用精确完整的 https://asia-northeast1-PROJECT.cloudfunctions.net/kotoriwa/square/webhook，与 Square 登记值逐字一致。保留既有 Firebase 和 IPPO 参数，禁止把凭据提交 Git 或放进前端。同一项目默认使用沙盒。
2. Square 配置 payment.created、payment.updated、refund.created、refund.updated。所需能力包括创建与关闭 Checkout 链接、查询订单、付款与退款。确认商户无额外服务费、折扣或自动加税。签名通过后查询 Square 最新 Payment，按商户、门店、订单、币种、实付总额和状态核验。回跳或显式刷新时按当前用户和待支付月份补查订单，再向 Square 核对实际付款。缺少签名或上游查询失败不会开通。
3. 经授权后才部署 Hosting、Functions 并在沙盒走注册、登录、四种时长购买、连续叠加、跨年续费、同月重复点击、取消返回、退款及跨月。检查手机登录和 IPPO 访问。不得将模拟回调测试视为真实支付验收。
4. 对账检查 squareOrders、squarePayments、memberships/{uid}/months/{period}。待付款链接复用同一幂等键。跨月过期付款、金额异常或部分退款标记 review，人工核实后处理退款。失败或取消后核对订单状态和其他尝试，仅在确认旧链接已作废后解除该月待付款锁。创建超时须使用原幂等键。终态交易在同月重新下单时归档至 memberships/{uid}/history，订单页面按月合并小批量读取。不得直接将 pending 改成 paid。争议、漏通知和手工退款需核对 Square 对账单。
5. 正式发布前确认商家披露、退款条件、隐私文本与日本区商店适用政策。复用同一 Firebase 项目时，需把后端 KOTORIWA_BILLING_MODE 和 SQUARE_MODE 同时设为 production，并重新部署涉及会员、支付和同步的函数。沙盒数据保持原样。正式收款写入 liveMemberships、liveSquareOrders 和 liveSquarePayments。核对 syncIppo 实际监听 liveMemberships/{uid}/months/{period}，再用获准账号核对激活、撤销及回调。未完成收款配置时保持 Square 关闭。
6. IPPO_ORIGIN 指向获准站点。不同租户使用不同且稳定的 IPPO_TENANT_ID，勿用令牌作标识。共享项目切到正式收款时自动使用单独的学员命名空间。新建专用席位的声明需与 configuredTenant() 生成的租户标识匹配。旧绑定缺站点信息时，仅在核实归属后将 IPPO_LEGACY_ORIGIN 指向旧站。未确认的记录停在复核状态，不自动迁移或删除。

## 运维核对

- 仅私有定时任务使用专用服务账号重试身份删除。部署前验证该身份可删除 Firebase Auth 用户，公开网关只允许本人近期登录后操作。删除队列遇到缺失学员号或不匹配的锁，标记人工核查，禁止按邮箱推断学员归属。
- 服务保持最少实例 0、最多实例 1。每天日本时间零点按 50 条分页处理，失败项按记录延后。关注超时、未处理项及人工复核队列。账单和重复回调只按已验证的支付状态处理。
- 手机密钥存储、实际邮件、跨应用返回、后台退款和真实商户账单需在专用测试环境验证。安卓长期签名、苹果审核身份、运营者及退款披露需在发布前落实。

## 多月订单

- 计价和授权由 Functions 控制。浏览器提交预览月份、时长和确认标志，不传总价。网关在同一事务内沿已核验的整笔订单逐笔核对连续期限，只允许从首个未覆盖的月份顺延。退款、断档或未核实的订单不能跨过。预付到 2027 年 2 月后再购 3 个月，订单覆盖 3 至 5 月，再购 1 个月覆盖 6 月。客户端确认返回的月份、时长和总价一致后再跳转。需要先更新网关再更新 H5。
- 一个 Square 订单对应一个支付链接和一笔实收。事务锁定全部月份，只复用同一开始月与时长的待付款单。每月权益保留 1,000 日元分摊额和自身的验证标志，另记整单起止月份、时长和总价。历史记录隐藏续接月份，避免把一次付款显示成多笔。
- 只有完整金额、商户、门店、币种、订单归属与付款时间验证通过才开通。退款整笔撤回，部分退款或跨月迟付交人工核对。App 只收到已核验的可用时间段，登录策略不变。

- 账户上的 TrackedThrough 按计费环境区分，只指示可能需要读取的月份。访问学习仍按当前月已核验的凭据判断。H5 每次读取预付期限按订单跨度向后检查，每次切换时长都在浏览器本地完成。App 登录不遍历续费历史。
- 已付款后只显示本次实付和当前到期日，用户可以再次点击延长会员期限。重复通知不延长，支付中的同一笔订单复用支付链接。未来的订单单独占用对应月份，某笔退款只影响原订单，后续独立已付月份保留。