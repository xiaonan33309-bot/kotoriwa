# Kotoriwa 会员中心

日本自然月，1 人每月总价 1,000 日元（含税）。当月从确认到账开始至月底，下月从日本时间 1 日零点起生效。无折扣、无日割、无自动续费。续费仅可提前买下月。已付款月份不能重复购买。

## 边界

- Firebase Hosting 仅托管 member，使用项目默认 https://PROJECT.web.app 域名。/api 同源重写至东京 kotoriwa。浏览器不连接 Firestore。App 和 H5 共用 Firebase 邮箱链接登录，复制邮件中的验证链接并粘贴到原页面，链接和密码不要发给客服。网页仅在跳转 Square 前暂存短期 ID token，返回时读取并清除，不持久化 refresh token。
- npm run build 默认生成学习版联网资源。在测试环境配置 KOTORIWA_PROJECT 和 IPPO_ORIGIN。旧离线预览仍可模拟购买。学习版入口为 scripts/learner.cjs，原生 StoreKit 和客户端支付模块不参与打包。旧实现保存在版本历史，服务器只处理既有苹果交易和通知。
- App 端无注册、购买、续费或外链导购。仅显示学习入口或访问提示。H5 提供注册、登录、支付、按月查询本人订单及打开 App 的入口。授权 IPPO 共享后进入学习。Web 会员变动沿用已有月份文档触发器及零点对账，不新增常驻服务。

## 沙盒配置与验收

1. 在独立测试项目的 Secret Manager 配置 SQUARE_ACCESS_TOKEN、SQUARE_SIGNATURE_KEY。参数 SQUARE_MODE=sandbox、SQUARE_LOCATION_ID、SQUARE_MERCHANT_ID 取自同一日本沙盒商户。SQUARE_NOTIFICATION_URL 使用精确完整的 https://asia-northeast1-PROJECT.cloudfunctions.net/kotoriwa/square/webhook，与 Square 登记值逐字一致。保留既有 Firebase 和 IPPO 参数，禁止把凭据提交 Git 或放进前端。生产模式默认禁止在测试项目运行。
2. Square 配置 payment.created、payment.updated、refund.created、refund.updated。所需能力包括创建 Checkout 链接、读取付款与退款。确认商户无额外服务费、折扣或自动加税。签名通过后查询 Square 最新 Payment，按商户、门店、订单、币种、实付总额和状态核验。回跳页面只读会员资料。缺少签名或上游查询失败不会开通。
3. 经授权后才部署 Hosting、Functions 并在沙盒走注册、登录、当月购买、下月续费、同月重复点击、取消返回、退款及跨月。检查手机登录和 IPPO 访问。不得将模拟回调测试视为真实支付验收。
4. 对账检查 squareOrders、squarePayments、memberships/{uid}/months/{period}。待付款链接复用同一幂等键。跨月过期付款、金额异常或部分退款标记 review，人工核实后处理退款。旧链接失效时先核对 Square 订单并作废链接，再解除相应待付款锁。不得直接将 pending 改成 paid。争议、漏通知和手工退款需核对 Square 对账单。
5. 正式发布前确认商家披露、退款条件、隐私文本与日本区商店适用政策。实际生产项目 ID 未定，启用前需审核 functions/index.mjs 的明确项目限制。
