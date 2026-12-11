# 福利基线第一批：Platinum、Gold、Aspire 的现行差异与历史日期

查阅日期：2026-12-10（美国太平洋时间）。本轮只查下面列出的字段；不是全库、整卡、保险或积分计划完整核对，不据此把任何卡写成完整成功。没有读取个人记录、启动 CLI 核对助手或调整后台预算。

## 1. 个人 Platinum：可以确认的时间边界

来源：[Amex 2025-09-18 官方公告](https://ir.americanexpress.com/news/investor-relations-news/investor-relations-news-details/2025/Theres-Nothing-Like-Platinum-American-Express-Unveils-Updated-U-S--Consumer-and-Business-Platinum-Cards-Each-with-Over-3500-in-Annual-Value/default.aspx)，正文 104–129 行；[官方改版资料页](https://www.americanexpress.com/en-us/company/press-kits/platinum-refresh/) 本轮只取得搜索内容，不作为实际打开正文的额外证明。

已读公告写明改版福利立即提供（2025-09-18），包括个人版新增 Resy、lululemon、Uber One、Oura，以及酒店和数字娱乐额度升级。年费适用日期另算：此前开户的个人版从 2026-01-02 起的下一次续卡收新费，商业版为 2025-12-02，不能用年费日期延后福利，也不能全卡套同一续卡日。

个人版实施对应：

| 本地 benefit key | 已确认的新规则起日 | 处理 |
| --- | --- | --- |
| `resy` | 2025-09-18 | 当前每季度 $100 的版本加起日 |
| `lululemon` | 2025-09-18 | 当前每季度 $75 的版本加起日 |
| `uberOne` | 2025-09-18 | 当前每年 $120 的版本加起日 |
| `oura` | 2025-09-18 | 当前每年 $200 的版本加起日 |
| `hotel` | 2025-09-18 | 当前每半年 $300 的版本不能往前套用 |
| `digital` | 2025-09-18 | 当前每月 $25 的版本不能往前套用 |

不删除、改名或复用这些 key，不重算成按比例发额度，不改个人消费记录；新版本的起日不等于此前没有酒店/数字娱乐福利。

历史依据：[Amex 2022 Investor Day 演示 PDF](https://s26.q4cdn.com/747928648/files/doc_presentations/2022/2022-Investor-Day-Presentation.pdf)，PDF 第 56 页（零基页 55）已读。图中把 $200 Hotel、$240 Digital Entertainment 放在 July 2021 Refresh 下；只证明旧额度及月份，不证明具体是 7 月几日，不能擅填 `2021-07-01`。本轮没有核实完整旧条款及其全部适用期，不能仅凭年额推导旧周期细节后写成完整历史版本。

已有旧记录如不落在新版本范围，继续保留并沿用“未对应时期”复核能力；不能删除它们，也不能把当前 $300/$25 倒填到过去。

## 2. 个人 Platinum：现行额度与即将生效的限制

来源：[当前官方产品页](https://www.americanexpress.com/us/credit-cards/card/platinum/)，61–63、196–208 行已读。

- CLEAR+ 当前每个自然年最多 $219，不含税费；本地个人 Platinum 的 `clear` 仍为 $209，需要更正。只核实了当前额度，没有找到从 $209 改为 $219 的精确生效日，不能把查阅日冒充调额日，也不连带改 Green/Business Platinum 等未核实的产品或共享 TXT.clear。
- 官网已公布：2027-01-01 起，FHR 预订也须至少两晚才符合 $600 Hotel Credit。THC 原本即要求至少两晚。本地当前个人版酒店说明尚无这项未来变化。
- 必须区分“酒店额度资格”和 FHR 其他住宿待遇；不能推导所有一晚 FHR 住宿都失去全部礼遇。
- 2026 年展示为即将生效，不能提前说已生效；2027 年按新条件说明。跨年预订/付款/入住到底按哪一个时间认定，产品页没有完整说明，维持待确认，不自行设交易过滤规则。

实施尽量复用同 benefit key 的版本机制；必要时只给未来限制加明确日期说明。不要为显示一句变化扩展通用预订系统，也不要以未知的跨年认定方式改用户已记的使用金额。

## 3. 个人 Gold：现行资料确有差异

来源：[当前 Gold 官方产品页](https://www.americanexpress.com/us/credit-cards/card/gold-card/)，38–44、126–128、200–213 行已读。

当前正文确认：AmexTravel.com / Amex Travel App 的预付酒店 5x；航空直接订或经该渠道 3x；预付租车 2x。可登记 Hertz Five Star。餐饮额度现列 Grubhub（含 Seamless）、Buffalo Wild Wings、Five Guys、The Cheesecake Factory、Wonder，每月合计最多 $10，须登记。

本地 `amex-gold` 的差异与边界：

- `earn` 仍把 Amex Travel 预付酒店和其他旅行统一写成 2x；须将合格预付酒店 5x 分清，不能把整个 `portal` 一律提升为 5x（租车仍为 2x，航空为另一条）。其他旅行没有本轮证据的保持原状并标缺口。
- Hertz Five Star 可补在其他权益，写须登记；不因存在登记入口就替用户认定已登记。
- 现行餐饮商家名单须更新；原说明仍列 Goldbelly、Wine.com。更新为当前正文，但不声称已核实各商家加入/退出的精确日期或全部支付排除项。

未读到的历史公告：

- [2024-07-25 Gold 改版公告](https://www.americanexpress.com/en-us/newsroom/articles/products-and-services/american-express--updates-u-s--consumer-gold-card-with-new-benef.html) 直接打开失败（含查询参数入口）。
- [2026-04-30 Gold 60 周年公告](https://www.americanexpress.com/en-us/newsroom/products-services/us-consumer-american-express-gold-card-introduces-new-and-enh/) 直接打开失败。

两篇都能搜索到，但本轮不把搜索正文当实际打开。当前政策可以据产品页更正；精确历史生效日继续待确认。尤其不要把搜索中的首年/定向活动、转点活动直接变成所有 Gold 持卡人的固定权益，不改个人历史开卡 offer。

## 4. Aspire：现行再确认与 2023 公告的适用边界

来源：[当前 Aspire 官方产品页](https://www.americanexpress.com/us/credit-cards/card/hilton-honors-aspire/)，131–172、219–220 行已读。

当前页确认首年及续卡年度房晚、消费 $30,000/$60,000 的额外房晚；CLEAR+ $219；National Executive 须经 Amex 账户登记；手机保障须前月无线账单由合格卡支付，单次最高 $800、每 12 月最多两次获批、每次 $50 自付。多数已在本地资料，不重复新增福利，也不把预计房晚写成实际收到的券。

历史来源：[Hilton 2023-10-19 官方联名卡改版公告](https://stories.hilton.com/releases/hilton-and-american-express-upgrade-hilton-honors-surpass-aspire-cards)，正文 35–59 行已读。它概述新机票、度假村、CLEAR 和手机保障等，但没有逐项说明新老持卡人的过渡边界；不能一律填 `from: 2023-10-19`。其中 CLEAR 当时为 $189，不能拿旧公告改掉当前 $219。公告把 $100 酒店额度称作 statement credit，而更具体的现行条款规定酒店结账抵扣，本轮不据概述反向覆盖已有的具体条款。

因此本轮不冒充解决 Aspire 的 CLEAR 历史调额日、完整保险保单或租车公司完整名单；保留这些缺口和 partial 状态。官网仍有其他权益，本文件不是完整清单核对。

## 5. 实施、测试与交接

本文件只做证据交接，未改程序、金融资料或 `checks.js`。Claude 完成界面收尾后，可另开独立一批落实上述“已确认”部分：

1. 保留所有 product id、benefit key、个人 offer、实际用量和实际收到的券。按原有工具规则更新限定字段的部分核对记录，完整成功日期不前移；不得造出一次自动运行记录。
2. Gold 的预付酒店、航空、租车渠道若目前无法精确表达，先做最小的渠道支持并用假资料测规则；不要以一条泛化 5x 蒙混过关，也不要大范围重构分类系统。
3. 用合成数据验证：2025-09-17 不出现新 Platinum 福利、09-18 起出现；未来的 2027 FHR 限制不提前生效；历史用量不丢、不套当前额度；Gold 租车/其他旅行不误拿酒店 5x；改动不影响其他卡共用的文案。
4. 真实资料只测结构和不变量，不钉住会被后台更新的固定额度。仅文档变更不触发无意义的整套测试；程序/资料实施后按仓库要求跑发布清单和测试，提交包含本文件，不 push。
5. 不联网、不调用核对模型，不改预算、排班、Launcher、plist，不读写私人资料，不移动目录。与后台任务互斥，提交前检查；分批显式暂存文件，避免夹带另一方的未完成文件。
