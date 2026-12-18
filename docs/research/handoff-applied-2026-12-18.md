# 2026-12-18：受限网站交接的应用、暂停机制修复与 Amex 补证

按 [受限网站交接](network-handoff-2026-12-18.md) 和它的补充 [官网取证补充](evidence-closeout-2026-12-18.md)、[来源索引](source-index-2026-12-18.json) 执行。Chase、Business Wire 的原文由 Codex 在能访问的环境读取；Claude 本机只能连 www.americanexpress.com，没有重试受限网址、没有申请扩大域名权限。只读匿名访问，没有登录，没有读取私人数据、通知或令牌，没有启动或追加自动核查，没有改预算、日程或进度文件。写入的核对结果见 [manual-results-2026-12-18-handoff.json](manual-results-2026-12-18-handoff.json)：9 张卡，0 完整、9 部分、0 失败，保留本轮没有解决的原有待确认。

这份记录不表示这些卡的全部资料已核实。

## 一、暂停机制修复

**Platinum 第一次建清单的死结。** 12-17 的结构测试只要求「实体已有核对清单」的暂停项绑定清单事实。Platinum 的 CLEAR 调额日暂停项当时没有清单、也没有绑定；只要有一轮自动核查第一次给 Platinum 写清单，结构测试就失败、执行器不提交，而自动批次又不能改 `tools/` 里的暂停配置，只能等人工解开。

- 人工先建 `card:amex-platinum` 清单，写入真实的未确认事实「Historical CLEAR+ $209 to $219 effective date」并绑定；同一份清单另记 2021 年公告对上的两项和仍缺的历史条件（见下）。
- 规则收紧，没有放宽：每一个暂停项都必须绑定（`holdProblems` 读配置时就拒绝空的 `coverageNames`，执行器不开始）；结构测试从「有清单才查」改成每一项都查，绑定的名字仍须在清单里、状态是 unconfirmed。原有的检查一条没删。
- 两种执行模式的暂停说明写出须整条原样保留的清单项名（执行器整条比较，备注、出处也不能改），重写整份清单时也一样。
- 端到端回归（临时仓库、假助手、真实执行器）：① 修好以前的状态（暂停项没绑定、实体没有清单）现在读配置就报错，不开助手、不提交；② 人工建好最小清单并绑定后，助手第一次写完整清单、原样保留绑定事实，执行器在提交前真的跑结构与清单测试，通过后提交；③ 同一起点漏掉绑定事实时拒绝、不提交。临时仓库保留真实暂停配置和清单（清单按真实内容加编造项重新生成），测试不钉死真实清单写了什么：审阅时发现第一版测试要求 IHG 历史日期那一项保持未确认、Amex Green 还没有清单，自动批次正常补证或给 Green 建清单时整套测试会失败，等于换个地方又造出同类死结，已改掉；在临时副本里模拟这两种补证，测试照常通过。

**IHG 绑定范围。** 原来绑定的清单项把「旧户年费的个人适用日」和「其他历史福利转换日期」写在一项里，正常补历史福利日期也会被拦。拆成两项：只绑定「Existing-account annual fee change: effective date in the issuer notice」；「Existing-account historical benefit transition dates」不受暂停。单元测试和端到端测试（真实暂停配置，清单另加编造的历史日期项）都验证：确认、改写或删掉没绑定的项目照常提交；改年费通知那一项仍被拒绝。

**仍存在的边界（这次没改，交人工决定）**：结构测试对已解除（`released`）的暂停项照样要求绑定事实保持 unconfirmed，而解除以后执行器不再保护这一项。将来人工解除某个暂停时，须同一次提交里把绑定事实一起改好（或删掉整条配置），否则下一轮自动批次确认这一项会被结构测试挡住。这条检查是 12-17 已有的；用户要求不放宽检查，这次没有动。

## 二、已应用的证据

### Sapphire Reserve（Chase 2025 公告；Chase 现行产品页，均由 Codex 读取）

- `edit`、`dining`、`stubhub`、`lyft`、`peloton` 是 2025 年改版新加的：每项写两条同 key 版本，2025-06-23 至 2025-10-25 只给 2025-06-23 起申请的一批（`who: 'cohort'`、`opened`、`cond`），2025-10-26 起所有持卡人都有。公告只写各项的年度总额，现在的半年、每月、每笔分配照现行条款写，推出时是否相同记在核对清单里待确认，没有当成 2025 年已核实的条款。版本交界的那一期按引擎规则拆成两段，各算一份额度（只影响这一批新申请者 2025 年的历史期）。
- `ge`、`selectHotel`、`doordash`、`doordashRetail` 不套批次日期（公告没把 DoorDash 合计 $300 拆成两种优惠）。
- Lyft 倍数：公告写合格行程 5X，资料原来的 10x 没有出处（第一版凭记忆写的），改成 5x；截止日 2027-09-30 沿用资料，记成待确认。
- 年费：新申请 $795；此前申请的账户于 2025-10-26 之后的第一个开户周年日起调整。没有统一的日子，不写 `fees`，写在 `changes`。
- DoorDash 现行额度：每月一笔合格订单 $15 加两笔非餐厅订单各 $10，都到 2029-12-31。官网没写 $15 的起日，照「首次官方核对的日期缺口」不编 `from`；卡片页待确认只写缺 $15 的生效日期；在那以前的月份目前也按 $15 显示。原来的「每月 $5 餐厅订单优惠」是第一版凭记忆写的旧值，未经核实。key、历史用量不变。

### Delta Gold／Platinum／Reserve（Business Wire 公告与附表，Codex 读取；现行产品页，本机读取）

- `stays`（三张）、`resy` 和 `rideshare`（Platinum、Reserve）补 `from: '2024-02-01'`：公告写明当天起持卡人就有。金额与本机读到的现行产品页一致：Gold $100、Platinum $150、Reserve $200；Resy $10、$20 每月；网约车 $10 每月。
- 年费：新申请 $150／$350／$650（原 $99／$250／$550），已有账户自 2024-05-01 起的第一次续卡适用。不写 `fees`（关卡时按 `until` 取年费会错），写在 `changes`。
- 现行产品页只写 Delta Stays「每年」，没写按自然年还是卡年：说明里去掉「自然年」，待确认写明重置方式。
- Delta Gold 现行产品页新列「第一次续卡后每月最多 $10 网约车额度，须登记」：2024 附表没有这一项、起日不明，只写进权益说明和待确认，不生成过去的额度周期。
- 三张卡第一次建核对清单；核对记录由 12-04 的「没成功（网页打不开）」改为部分核对（本机已读到产品页）。

### Platinum（Business Wire 2021 公告，Codex 读取；Amex Travel FAQ 与产品页，本机读取）

- `hotel`：补 2021-07-01 至 2025-09-17 每年 $200 的旧版（Amex Travel 预付 FHR／THC）。公告没有完整预订资格、最少晚数和重置方式，这几项写进待确认；2021-07-01 以前有没有旧版没核实，`prior` 挪到这一条。
- `digital`：补 2021-07-01 至 2025-09-17 每月 $20 的旧版，说明只写推出时列的 Peacock、Audible、SiriusXM、纽约时报，不铺满四年；中途商家增减日期待确认，`prior` 同样挪到这一条。
- 年费：新申请 $695；已有账户自 2022-01-01 起的第一次续卡适用，写在 `changes`，不写 `fees`。原来写在提示里的 2025-09-18 改版（年费 $695 调至 $895、新增四项额度）一并挪进资料变动。
- FAQ：酒店额度每半年 $300 是整个账户所有卡合计（`holder: 'account'`），订单在哪个半年处理（6 月 30 日、12 月 31 日美国中部时间 23:59 前）就算哪个半年，入住可以在之后；CLEAR+ 每个自然年 $219、按账户算（`holder: 'account'`）。FAQ 已把酒店额度改称 Lodging Credit 并加入 Airbnb Luxe（至少两晚），产品页仍只列 FHR、THC：说明里加一句 Airbnb Luxe 也算，开始适用的日期没写，卡片页待确认；2027 年起 FHR 两晚要求按预订、扣款还是入住日算仍没写。卡片页待确认只留这两件影响现在怎么用的事，2021 年旧版的资格、数字娱乐中途商家这些历史缺口记在核对清单里。

### Business Gold（本机读取，列表页按卡名对应）

补六类保障：手机保险（CPP 指南：每次最高 $800、自付 $50、每 12 个月 2 次）、行程延误（TD300：超过 12 小时、每趟 $300、每连续 12 个月 2 次）、购物保障（316-402：90 天、每笔 $1,000、每卡每自然年 $50,000、天灾每次 $500、不含单纯遗失）、延保（314-400：最多延长一年、原保修与服务合同合计不超过五年、每笔 $10,000、每卡每自然年 $50,000）、行李（311-328：随身 $1,250、托运在交通工具上 $500、高风险 $250、纽约州每趟合计 $10,000）、租车车损（371-396：每份合同 $50,000、最多保连续 30 天、次要保障）。没有套用 Aspire、Hilton 的版本。现行指南从 2020-10-01（租车 2020-02-01）起适用，更早的版本记成普通待确认，没有新增暂停；读到的只是保障指南，不是完整团体保单，清单里留一项待确认。

### Aspire 与租车写法

- 行程延误（TD500：超过 6 小时、每趟 $500、每连续 12 个月 2 次）和手机保险（CPP 指南）读到完整指南（不是完整团体保单，清单里同样留一项待确认），补承保原因、60 天内通知、遗失与外观损伤不保、被盗 48 小时内报案；卡片页「完整保单条件待确认」那一条去掉。产品页要求额外费用用同一张卡付，指南没有重复这一点，照产品页保留。
- 租车车损险指南写的是「每份合同最多保连续 30 天」（续租、换车合并计算），不是「租期超过 30 天整笔不保」：BCE、Hilton Honors、Aspire 和 Business Gold 统一改写。

### 本机复核

Codex 列出的 Amex 指南、列表页、FAQ，以及三张 Delta、Platinum、Aspire、Business Gold 产品页，Claude 本机逐份重新下载，由两个代理分别对照原文核对。七份 PDF 的 SHA-256 与来源索引一致；HTML 是动态页面，指纹每次不同。核对时收窄的几处：延误险的「可与积分组合」只限本卡积分和常旅客计划发的券，产品页还要求全额用本卡付；60 天通知期限没有例外；手机保险指南写「2 claims」，「approved」只在产品页；Business Gold 不受「仅限 Consumer 账户」那条除外是推断，资料不写。

| 来源 | 字节 | SHA-256 |
| --- | --- | --- |
| [CPP_GTB_3f1bed_a11y.pdf](https://www.americanexpress.com/content/dam/amex/us/credit-cards/features-benefits/CPP_GTB_3f1bed_a11y.pdf) | 268830 | c7b8f9ecae6ce69e41507949ce85fb4cf5ac7f9bf4d2e6d5d0c25499f02c32ec |
| [TD500_846bff_a11y.pdf](https://www.americanexpress.com/content/dam/amex/us/credit-cards/features-benefits/TD500_846bff_a11y.pdf) | 250473 | d03e108978f39df590a8ccb10f4f95d2010fd117a55ea330f1a0ee6220d71b23 |
| [TD300_648455_a11y.pdf](https://www.americanexpress.com/content/dam/amex/us/credit-cards/features-benefits/TD300_648455_a11y.pdf) | 253963 | bc16d2ca894fab9487c35974df2dad8d79e0a17f9f9b54f191893e45d119c9c6 |
| [PP 316-402](https://www.americanexpress.com/content/dam/amex/us/credit-cards/features-benefits/PP-Benefit-Guide_316-402_EDT_10.20_REV_4.24_a11y.pdf) | 337322 | 9555cf8d3dcf1bacf06384fc8142b732015ef956e16981887bd5a89e98449908 |
| [EW 314-400](https://www.americanexpress.com/content/dam/amex/us/credit-cards/features-benefits/EW-Benefit-Guide_314-400_EDT_10.20_REV_4.24_a11y.pdf) | 253246 | 5890684f48da483834fd9d5080010dc1732fab7ded1cbdc666b65abcb325d4fc |
| [BIP 311-328](https://www.americanexpress.com/content/dam/amex/us/credit-cards/features-benefits/BIP-Benefit-Guide_311-328_EDT_10.20_REV_4.24_a11y.pdf) | 1039144 | ca4a70039c736ef5bdd35c921ad0d2043c4406a3f995259949ccaee61f9b4d75 |
| [CRLDI 371-396](https://www.americanexpress.com/content/dam/amex/us/credit-cards/features-benefits/CRLDI-Benefit-Guide_371-396_EDT_2.20_REV_4.24_a11y3_040226.pdf) | 556350 | d70faddf4e7a1aa09ac5c186681fa510cfb786222c4550ec89af0f86290a5d04 |

列表页：[cell-phone-protection](https://www.americanexpress.com/us/credit-cards/features-benefits/policies/cell-phone-protection.html)、[trip-delay](https://www.americanexpress.com/us/credit-cards/features-benefits/policies/trip-delay.html)、[purchase-protection-terms](https://www.americanexpress.com/us/credit-cards/features-benefits/policies/purchase-protection-terms.html)、[extended-warranty-terms](https://www.americanexpress.com/us/credit-cards/features-benefits/policies/extended-warranty-terms.html)、[baggage-insurance-plan-terms](https://www.americanexpress.com/us/credit-cards/features-benefits/policies/baggage-insurance-plan-terms.html)、[car-rental-loss-and-damage-insurance-terms](https://www.americanexpress.com/us/credit-cards/features-benefits/policies/car-rental-loss-and-damage-insurance-terms.html)。FAQ：[travel-benefits](https://www.americanexpress.com/en-us/travel/faq/travel-benefits/)。

## 三、仍缺的具体证据（交回 Codex 或等官方资料）

| 项目 | 缺什么 | 出处（本机连不上的标「受限」） |
| --- | --- | --- |
| Reserve 2025 分配 | 推出时 The Edit 每笔的拆分，dining、StubHub、Peloton 的半年／每月分配；DoorDash 合计 $300 怎么拆 | Chase 适用条款（受限：media.chase.com、creditcards.chase.com） |
| Reserve DoorDash、Lyft | $15 每月优惠的起日；Lyft 5x 的截止日（资料写 2027-09-30） | Chase 现行产品页或优惠条款（受限） |
| Platinum 2021 | 2021–2025 酒店额度的完整预订资格、最少晚数、重置方式；数字娱乐中途增减商家的日期；2021-07-01 以前有没有旧版 | Business Wire 原始公告（受限，原始 HTML 下载被拒）或 Amex 旧版条款 |
| Platinum 酒店 | Airbnb Luxe 开始适用的日期；2027 两晚要求按哪一天算 | Amex 条款（FAQ 与产品页都没写） |
| Platinum CLEAR | $209 调到 $219 的生效日（暂停中） | 适用于这张卡的 Amex 历史调额公告 |
| Delta 三张 | Delta Stays 按自然年还是卡年；Gold 网约车额度的起日；完整条款 | Delta 产品页的 ‡ 条款（本轮没取到） |
| Delta、Reserve、Platinum 年费 | 各账户的具体续费日 | 只能由持卡人自己看通知，不读取 |
| Business Gold | UPS.com、ChatGPT、Squarespace 起日；旧版航空返还终止日；2020 年以前的保障版本 | 发行方或合作方日期原文 |
| IHG | 旧户 2027 年费的个人适用日（暂停中）；历史福利转换日期（普通待查） | 银行通知；Chase 公告（受限） |

受限网址（本机不重试，交回 Codex）：<https://media.chase.com/news/the-most-rewarding-cards-are-here>、<https://creditcards.chase.com/rewards-credit-cards/sapphire/reserve>、<https://www.businesswire.com/news/home/20210701005486/en/>、<https://www.businesswire.com/news/home/20240201716869/en/>。

## 四、验证

见 CATALOG_LOG 顶部。
