# 2026-12-17：具体缺口的处理、暂停规则与交接

本轮只做公开证据补查、仓库代码与离线测试，没有启动金融自动核查，没有调整日程、预算或仓库外进度 JSON。没有读取私人账户、同步令牌或通知。工作尚未提交；后台独立副本只使用已提交的 main，因此本轮代码须经 Claude 本机验收、提交后才会进入后续自动运行。

## 已解决并写入的具体问题

### Altitude Reserve 的 $325 周期

从 [U.S. Bank 官方福利目录](https://www.usbank.com/credit-cards/benefits.html)进入 [Altitude Reserve 福利页](https://rewards.usbank.com/benefits/card/AltitudeReserveBenefits)。普通文本读取只得到空列表，但匿名原始 HTML 明确列出公开福利组件的路径；该页自身的公开脚本用 `authType=unauth` 与产品名加载内容。本轮按网页原有方式匿名 GET，不使用账户、Cookie、登录接口或用户标识。

公开组件地址及原始文件 SHA-256 见 [证据索引](public-evidence-2026-12-17.json)。组件中的 `BC325CRD` 明确规定：每个账户按开户日计算持卡年度，上限 $325；当前用于 Travel Center 购买的旅行；消费入账后通常 2–3 个工作日返还，账单显示可需 1–2 个周期。

因此 **`travel` 的 `cardYear` 周期有了当前正式依据**，不改 key、$325 或历史用量；补账户共享与当前用途说明。**未确认的仍是旧旅行／餐饮额度切换至当前用途的历史适用日**，两者分别记录，不能继续把已解决的周期笼统列成未知。

同轮读到的[专属积分规则](https://rewards.usbank.com/benefits/card/AltitudeReserveBenefits/program-rules)明确预付酒店／租车 10X、预付机票 5X、直接旅行 3X，以及钱包每账单周期前 $5,000 为 3X、之后 1X。已修正渠道规则，酒店租车与机票使用 `portalFor` 分开；钱包保留有上限的说明，不伪造按自然月计算的结构化上限。

公开规则没有给这里需要的固定兑换报价；删除卡片与共用积分计划中无当前依据的“Reserve 一律 1.5¢”保证，改为按对应卡和当次报价。参考估值仍为估算，不改个人设置。规则提及可能提供旅行伙伴转点，不再写“一律不能转”。其他卡种及具体伙伴仍未完成。

同一公开福利组件还确认 Global Entry／TSA PreCheck 当前最高 $120／四年。原目录 $100 没有核实依据，按 CATALOG「首次官方核对」的更正规则改为当前 $120，日志保留原来的未核实值；未编造 `from`，不将旧 $100 宣称为已核实的历史版本，实际用量不改。历史调额日仍在核对清单与 open 中，不重复塞进卡片的当前使用提示。Claude 本机审阅须确认当前显示、计算与历史限制一致。

### Business Gold 的时间与当前类别

已下载发行方 [2023-10-03 正式公告 PDF](https://s24.q4cdn.com/622300748/files/doc_news/American-Express-Introduces-Refreshed-U.S.-Business-Gold-Card-With-Enhanced-Benefits-and-Rewards-Built-for-Business-2023.pdf)。商务消费与 Walmart+ 额度是当时推出，$375 年费公告自 2024-02-01 起，不能将两项福利也说成 2024 年才推出。已为原有 key 补 `from: 2023-10-03` 与出处，金额和用量不变。

[当前官方产品页](https://www.americanexpress.com/us/credit-cards/business/business-credit-cards/american-express-business-gold-card-amex/65156/)的匿名原始 HTML 与 [2026 年 11 月 MR 协议](https://www.americanexpress.com/content/dam/amex/us/rewards/membership-rewards/mr-terms-conditions-november-2026.pdf)均已取得。原来的 4X 六类混入旧版机票、快递；已改为当前电子产品、媒体广告、餐饮、加油、交通、手机月费的前两类规则。2027-02-17 起广告／话费的指定商家限制仍列为待处理，不能把当前规则外推至未来。

官方产品页原始 HTML 内嵌的商务额度文案写 FedEx (through 10/01/2026)（2026-12-18 复核：服务端渲染的正文只列 UPS.com，FedEx 日期只在内嵌的旧组件数据里），目前商务额度列 UPS.com 寄件、Grubhub、办公用品店；已修正说明。UPS.com 的准确起日尚未取得，不用 FedEx 截止日反推。当前 $300 ChatGPT Business 额度先列权益说明及资格起日缺口，未自动生成过去的年度额度。旧版 25% 航空积分返还未取得适用历史原条款，已去掉无条件肯定，保留对应待确认；博客保存的 PDF 或搜索摘要不算官方原页证据。

### Iberia：两个正式页面确实冲突

重新匿名读取 Amex 转点页原始状态，Iberia 的实际产品 id 是 `5629f224e4b0b3d3bd79cd1e`，公开基础报价是 1,000 MR 对 1,000 Avios，`hasOfferPricing: false`；最少及递增均为 1,000、最多 999,000，预计 48 小时。原覆盖清单的链接误指向 Hilton，已修正为 [Iberia 正确入口](https://global.americanexpress.com/rewards/transfer?partner=5629f224e4b0b3d3bd79cd1e)。

[Amex 航空介绍文章](https://www.americanexpress.com/en-us/credit-cards/credit-intel/transfer-amex-points-to-airline-partners/)原始 HTML 同时仍列 1:0.8。这里不能证明官方已消除冲突。保留转点页 1:1 参考与冲突警示，把“重复打开同两页裁定冲突”列入暂停；正常核查其他伙伴时若顺带发现公开更正，交人工审阅后恢复。转点前用户自行看实际报价，本轮不登录。

## 已落实为程序的逐缺口暂停

`tools/benefits-review-holds.json` 目前有 **11 条具体暂停项**，涵盖 Michaels 门店／普通卡钱包、非公开早期 Amex 保障、IHG 个人年费通知、Iberia 来源冲突、两张卡的 CLEAR 历史调额日、Altitude 旧版用途切换日、US Bank 私人报价。配置只写公开产品和事实，不写持有情况。

- 暂停的事实有原因、出处和恢复条件，不按七天自动到期；实体的其他政策继续按原日程核查。403、超时等临时读取失败仍用已有七天冷却，不一律转为长期暂停。
- 精简与完整执行模式均收到执行器生成的暂停规则；不为指定缺口继续搜索、重试旧页、登录或索取私人通知。同一网页仍可用于其他正常核对的事实。
- `catalog-checks.applyResults` 强制保留暂停项的 `open`；即使清单完整且助手返回 `ok`，仍降为 `partial`，不推进最近成功日期。原本 `failed` 不升级成部分成功，不覆盖结果中其他失败原因。
- 有明确覆盖清单绑定的暂停项，正式任务前检查旧事实存在，任务后检查未被删、改名或改为已确认；不符合则拒绝提交。配置在 `tools/`，自动资料批次的白名单不允许修改，不能由助手自行解除。
- 解除须经人工审阅并记录 `released: { at, url, note }`；按运行日期判断，解除前的历史批次仍受保护。只在日志里说“找到了”或结果写成功都不能解除。
- 只读 `status` 会列暂停配置、事实与恢复条件，不把暂停算作完整成功。后台是否已使用新机制，仍以实际运行的已提交版本和日志为准；不能把工作区内的新代码说成已在 launchd 实跑。

这是一套任务规则与结果保护，**不是按 URL 拦截一切网络请求的防火墙**；不能因同一个来源涉及暂停事实就阻止其他正常政策复核。日程、实体选择、调用预算和进度计数均未修改。

CLEAR 自己的 [Q2 2026 说明](https://d1io3yog0oux5.cloudfront.net/_052ea6ff62ac87aec18a9a3aaa6c0c37/clearme/db/2013/18983/webcast_transcript/CLEAR_Transcript_26Q2_vSEND.pdf)确认会员价格 2026-07-01 从 $209 升至 $219；这不是 Amex 对每张卡的返还条款生效证明，因此没有拿它关闭调额日缺口。

## 已分配给 Claude 的收尾

可直接转发 [本机收尾 prompt](../CLAUDE_FINISH_2026-12-17.md)。它包含本轮代码审阅、上述 GE 当前额度更正、剩余三个历史日期包、原始保障版本边界和本机测试／提交；不是要求用户再等明天自动核查。

Chase [2025 年正式公告](https://media.chase.com/news/the-most-rewarding-cards-are-here)原始正文已读：新申请 2025-06-23；此前申请者的新福利 2025-10-26；其此前赚取积分的旧兑换安排至 2027-10-26。事实已经有公开依据，但仍须按批次编码和验收，不将同一日期套给全部持卡人。

Delta 2024、Platinum 2021 的发行方新闻稿在网页读取器可见，但独立原页下载未成功；对应原始正文／适用范围与历史商家变化必须在本机确认后再补版本。本轮未凭搜索摘要写日期。已给 Claude 具体发布页与附表，不留成“其他历史日期”四个字。

当前保障指南与更早版本必须分开：此前已核实的购物保障／延保保留；2020-10-01 前版本明确须索取，已登记暂停。租车／旅行／退货等未取得完整指南的项目仍按具体原页和适用卡种核查，不拿购物指南替代整卡保险合同。

## 验证与状态

本轮手动结果为 **4 个实体，0 完整、4 部分、0 失败**，通过 `catalog-checks apply` 写入；保留前轮未关闭的 `open`，只移除本次已实际读到对应产品正文所解决的泛化页面阻断记录，不抹掉其他缺口。未重新计算累计实体成功数。

发布清单 **billfold-v128**。最终全套 **931 项，929 通过、2 失败、0 跳过**；新增暂停配置、结果保护和假助手端到端回归均通过。两项失败均发生在 `tests/launcher.test.mjs` 第 235、265 行的临时目录 `authorize-paths` 书签步骤，须在 Claude 本机确认，不能说这轮已全部通过。日志为 `/tmp/billfold-20261217-full-test-final.log`，`git diff --check` 通过。

测试通过只能证明实现，不代替金融资料完整核实。没有提交、push 或发布，没有启动或追加自动金融核查任务。
