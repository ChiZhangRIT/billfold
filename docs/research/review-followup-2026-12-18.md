# 165867b 后续复核与补证（2026-12-18）

本轮基于 165867b 及随后三个自动成果已合入的 aa99224，工作区开始时干净。Codex 只修改研究／交接文件，没有改应用、暂停配置、核对结果、日程、预算或进度，没有启动金融核查、访问个人账户或令牌。Claude 负责下面的实现、资料应用、本机完整测试和本地提交，不需要重试受限域名，也不需要等待下一次定时任务。

## 一、提交复核：两个问题仍须修复

此前 Platinum 首次建清单与 IHG 绑定范围的修改在源码中存在；本轮相关单元测试 21/21 通过。935/935 是 Claude 报告的本机全套结果，本轮没有重新声称跑过全套或书签测试。另实际复现了两个当前测试没有兜住的场景。

### A. 解除暂停后的清单死结

`tests/benefitsReviewHolds.test.mjs` 的真实配置结构检查遍历全部暂停项，不判断 `released`，仍要求绑定项为 `unconfirmed`；`holdsFor`／`heldCoverageProblems` 在解除日及之后已不再保护该项。

隔离方式：从 HEAD 的 git archive 建临时副本，为一条暂停写入合法的编造解除记录，把它绑定的事实标为 mapped，单独运行结构测试。结果退出 1，报“暂停配置须绑定实际存在的未确认事实”。真实仓库的配置和事实没动。

这是合法解除状态被错误拒绝，不是需要用户另选政策的事项。修复须保留解除日期、来源和审阅说明的校验，以及解除前／未来解除仍生效的保护；已解除项允许事实补证完成，保留配置审计记录，不靠删除配置绕过。至少测试解除前、解除当日、未来解除、解除记录不完整、已解除后正常提交，日期注入且不把会变化的真实清单写死。

### B. 相同额度仅扩展资格，却被算成一次重置

用编造账户调用当前真实引擎：Reserve 开户 2025-06-23，`dining` 于 2025-10-01 记 $150，2025-10-27 查询。结果 used=0、left=150；历史把同一半年切成 7 月 1 日至 10 月 25 日与 10 月 26 日至 12 月 31 日，两段各给 $150。10 月 26 日是资格批次切换，现有证据没有说已符合资格的人当天另领一份。

修复必须区分“同一额度／同一实际周期内的资格、说明、商家范围变化”与“真实调额、改周期、产品变更”。不能把所有历史版本一律合并，也不能仅靠隐藏一行保留重复余额。新批次已合格账户跨切换日沿用本期用量；老批次首次符合资格不能倒计此前不适用的用量；真正调额、改周期和产品变更维持各自规则。用编造目录回归，不把真实金融数值钉死在测试里。

这个修复同样影响本轮将 Airbnb 加入同一酒店额度的历史表示：新增适用商家不应再发一份本期额度。

## 二、可关闭的具体证据缺口

来源读取方式、URL 与原始下载指纹见 [补证索引](review-followup-sources-2026-12-18.json)。只保存必要事实，不复制完整网页到公开仓库。临时原页在 `/tmp/billfold-followup-20261218/`，不保证永久保留。

| 事实 | 本轮直接读到的依据 | 应用方式 |
| --- | --- | --- |
| Reserve DoorDash $15 起日 | [DoorDash 官方帮助](https://help.doordash.com/en-us/consumers/article/chase-partnership)：2026-10-01 起，$15 每月优惠替换原 $5 餐厅优惠 | 现行同 key $15 写明确起日，旧 $5 版本有据地保留至 2026-09-30，不删除历史用量 |
| Reserve DoorDash 2025 的 $300 拆分 | [2024-08-01 合作公告](https://about.doordash.com/en-us/news/doordash-and-chase-announce-expansion-of-partnership)：当日起每月两张 $10 非餐厅；2025-02-01 起每月 $5 餐厅优惠 | 因而 2025 年对应 $5+$10+$10，不必只靠年度总额猜；两笔 $10 共用原 key 并保留每单一笔的限制。更早 $5 in-app credit 与新餐厅优惠不是同一规则，未核实的更早细节不倒填 |
| Reserve Lyft 5x 截止 | [Chase 产品页](https://creditcards.chase.com/rewards-credit-cards/sapphire/reserve) 的 5X Points Offer 专节明确至 2027-09-30 | 可关闭这条截止日缺口，不能只读 $10 乘车额度的截止日来替代积分活动；同页对 App 合格骑行／会员及排除另有说明 |
| 三张 Consumer Delta Stays 重置 | [Delta Stays 官方平台条款](https://carsandstays.delta.com/lp/b/amex-benefits) 第 3／5／7 节，分别 Reserve $200、Platinum $150、Gold $100，每账户每自然年，Basic 与 Additional 消费合计 | 现有 `year` 正确；补账户共享／对应条款出处，关闭三条“calendar year or card year”缺口。仅预付酒店／度假屋，非 Delta Vacations；退款等可追回，按商家交易处理归期，不是按入住日 |
| Platinum Lodging 改名、Airbnb Luxe 加入日 | [Amex 公告](https://www.americanexpress.com/en-us/newsroom/travel-dining-experiences/amex-travel-airbnb-partnership/) 和 [Airbnb 公告](https://news.airbnb.com/introducing-a-new-way-to-book-stays-through-american-express-travel) 均为 2026-10-22，正文明确当天启用；[正式条款](https://www.americanexpress.com/en-us/travel/programs-and-benefits/terms-and-conditions/) 也明确生效日 10/22/2026 | 同一 `hotel` 额度扩展渠道、Luxe 至少两晚，不另发 $600；不把该渠道写回 2025-09-18 起整段历史。可关闭该加入日缺口，保留 2027 跨年判断日问题 |

Delta Stays 原始网页下载出现重定向循环，但网页工具直接打开了上述官方平台的第 3／5／7 节完整正文。未把循环错误页当成证据、未伪造原始 HTML 文件或指纹；原正文所读付款、共享、自然年定义足以解决周期问题，不代表所有历年条款从此完整。

## 三、额外发现的现行遗漏

### Platinum：Airbnb Experiences 年度 $250

2026-10-22 两方公告及上述 Amex 正式条款都列此项，当前目录没有对应独立额度。这不是无条件每年自动发放。

条款明确：先用合格卡经 Amex Travel 预付 Luxe 住宿，预订确认后解锁；仅 Airbnb 直接销售的合格 Experiences，第三方跳转购买不算。Basic／Additional 消费共用每账户每自然年 $250，不是每张卡一份。每年须有合格住宿预订；取消全部合格预订可撤回额度，不能一次确认资格后永久跨年。确认、申请跨年的细节在原条款中另列，不能仅按一个通用年额度掩盖。

可增加独立稳定 key，默认列为需满足条件／确认资格，UI 清楚说明每年解锁；年度额度与 AU 共用处理须沿用已有保护。若未具备对应年度确认状态，应先实现正确资格表示，不能默认所有 Platinum 主卡／AU 都有可用 $250。此项和 `hotel` 的 $600 是两项，不相互扣用。

同一正式条款区分 Additional Platinum 与 Companion Platinum：后者可用的住宿渠道不含 FHR，不能把笼统的 AU 标签解释成每种附属卡都有完全一样的渠道。当前模型不能辨别附属卡种时保留明确限制，不读取个人卡种资料。

### Delta：2026 年新增项目

[Amex 2026-06-04 公告](https://www.americanexpress.com/en-us/newsroom/products-services/delta-and-american-express-add-more-travel-value-to-delta-skymil/) 已匿名下载原文，另由 [Delta 当日公告](https://news.delta.com/more-travel-value-added-delta-skymiles-cards-no-increase-annual-fees) 对上：

- Gold／Gold Business 登记后，续卡后可享每月最高 $10 美国网约车额度。Gold 产品页和官方 get-started 指南还写首度续卡后。**推出日 2026-06-04 已取得，不等于每个账户在这一天已续卡或获资格。** 结构化追踪应有续卡资格确认；不能简单给所有账户从该日自动累积，更不能倒填 2024 表中本来没有的 Gold 项目。
- Gold／Platinum／Reserve 的 Basic 持卡人从当天起，搭乘 Delta 执飞美国国内航班第二件托运行李免费。新利益不是给全部同行人或 AU 的第二件，首件行李的同行规则不能直接套到第二件。当前目录共用的首件行李说明应补足这条主卡适用的新增说明。

当前 Gold 官网可读；但其完整 Rideshare ‡ 条款本轮仍未取得（公开 Global 页仅空壳，`delta.com/goldbenefitterms` 返回 403）。公告日、金额、登记和续卡条件已知，具体续卡适用边界／完整排除不可称为全部读完。缺口应收窄到这些条件，不继续笼统写“推出日期未知”。

## 四、剩余证据按具体边界处理

| 仍缺的事实 | 本轮结论 | 后续条件 |
| --- | --- | --- |
| Reserve 2025：The Edit 原半年分配、dining／StubHub／Peloton 推出时的分配 | 2025 公告只列年度总额；旧 25Q2 页面现在跳到 26Q2，现行 Edit 条款明确 2026-01-01 起，不充当 2025 原文 | 取得带适用日期的发行方／合作方旧条款再补；不能用当前规则倒填；本轮已解决 DoorDash 拆分和 Lyft 截止，不保留在这条里 |
| Platinum 2021–2025 酒店资格／数字娱乐名单变动 | 有最初发行公告，没有取得完整旧适用条款和每次商家退出／加入原文；第三方保存 PDF 和讨论不作为已核实依据 | 依日期的官方旧条款。此前商务金卡 MR 的 2024-01-31 攒点截止仍不证明 25% 返还终止 |
| Platinum 2027 FHR 两晚的跨年判断 | 正式 2026-10-22 条款也只写 2027-01-01 起两晚；未明确 2026 年预订、2027 年入住的一晚订单怎样过渡 | 明确适用预订／付款／入住的条款；不从半年处理日规则类推 |
| Business Gold UPS／ChatGPT／Squarespace 起日、旧 25% 返还终止日 | 当前原页和合作方页面存在；Squarespace 合作页无日期；ChatGPT 公告只说春季。对发行方域名的两种检索均未取得确切日期原文；第三方日期不录为已核实 | 发行方／合作方明确日期的原文。未找到不等于官方未公开，不据此擅自增加永久暂停或捏造 `from` |
| 更早保障／完整团体保单、个人费率通知、CLEAR、Iberia 冲突 | 已取得指南不等于主合同；原有暂停和人工解除条件保留 | 既有明确恢复条件；不发消息索取、不登录、不读私人通知，不把这些当作可保证自动查成成功的任务 |

两篇 Business Wire 原始 HTML 仍未下载；原有读取器有改写标记，旧包保留原证据分级。本轮另试的两个 Q4 PDF 推测路径实际是 404，索引保留失败，不称为“原始新闻 PDF”。旧式 Delta `content/www/...` 页面有明显陈旧的 SunTrust／年费资料，不能当成现行事实来源；本轮用 `/us/en/...` 现行页、发行方原页及有日期公告。

## 五、交付与验证

- 新来源：官网原页匿名读取和上述正文复核；无第三方结论写入正式资料，无私人持有信息写进公开文件。
- 21 项针对性测试全部通过；解除暂停失败场景在隔离副本复现；周期重复用编造账户在内存复现，均未改真实数据。
- Codex 修正自己上一份研究中积分组合和通知期限过宽的说法，避免后续继续引用错误摘要。
- 本轮只提供证据和实现要求，没有把 9 张部分核对改成成功、没有写 `checks.js`。执行清单见 [Claude 收尾 prompt](../CLAUDE_FINISH_2026-12-18_FOLLOWUP.md)。
