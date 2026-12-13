# 官网缺口复查与 BoA 产品修正（2026-12-12，洛杉矶）

仅查公开官网。不读取私人账户、同步文件、令牌、余额或历史 offer；没有运行模型 CLI、补跑定时任务、改预算。这里的产品名单是公开研究范围，不表示任何人的持有情况。

## 本轮结果

原来 28 个部分实体均复查了对应缺口，能确认的纠错，无法取得正文或完整条款的保留 partial。另处理 SafeBalance、Plus、Relationship、Advantage Savings、Bilt 共 5 个公开实体。本轮 33 个实体：3 完整成功（BoA 产品系列及两款不计息子产品）、30 部分、0 失败。部分实体中存在可读事实，不因某一缺口打不开而把整项记作 failed。

累计手动研究范围从 37 增至 42 个不同实体：12 完整成功、30 部分。不是全库完成。原 28 个部分实体中只有产品系列这一个实体达到完整对照；其他实体的字段有进展，但整项仍有缺口，不能称“28 项全部核实”。检查结果由 catalog-checks apply 写入，与后台 CLI 日志和预算分开。

## 已落实的修正

- BoA：旧 `boa-advantage-banking` 是产品系列，不是一个统一 APY 的产品。保留旧 id，增加 SafeBalance、Plus、Relationship；原 Savings id 保留。按[官方费用表](https://www.bankofamerica.com/salesservices/deposits/resources/personal-schedule-fees/)确认 SafeBalance 和 Plus 不计息（0%）。不自动替任何账户更换关联。
- 地区利率：[湾区公开利率表](https://media.bac-assets.com/DigitalDeposit_CA_CA_Bay_Area.pdf)生效日为 2026-12-10；Savings 标准 APY 0.04%，九档当前相同；Relationship 按余额为 0.01%–0.02%。只记录该公开地区，不推广到全州或全国。编辑页按需显示利率地区，用户明确选择后才显示匹配参考利率；不收集或保存 ZIP、地址，不用余额推档。未知地区无回退，个人 APY 不被覆盖，分档或地区条件不自动跟随。
- IHG Premier：[当前完整条款](https://creditcards.chase.com/travel-credit-cards/ihg-rewards-club/premier)、[2026-10-01 公告](https://media.chase.com/news/ihg-premier-select-card-portfolio-updates)确认新版年费 $150、50,000 点周年券、Gold 会籍及新消费奖励。老账户的生效日按通知，年费在 2027 年调整，不能按新客页认定已迁移；旧房券保留签发时上限。新增季度 $25 餐饮券及年度单笔直购机票至少 $250 返 $100（至 2027-12-31），按新版资格确认后追踪，主卡限制及排除项写明。`from: 2026-10-01` 来自正式发布日，不是本次查阅日。
- IHG 倍数期限：Premier 的其他旅行 5X 只计至 2026-12-31 入账，之后仅直购机票、租车公司 5X；其他旅行退回 3X。免年费 IHG One Rewards 的账单类别 3X 同日结束，之后 2X。增加公开倍数 `from/until`，排名和卡片详情按传入日期使用有效规则；没有日期不假定限期倍数有效。旧 key 不删除。
- United：[Explorer 条款](https://creditcards.chase.com/travel-credit-cards/united/united-explorer)的 United 消费为 3X，[Quest 条款](https://creditcards.chase.com/travel-credit-cards/united/united-quest)为 4X；不把航空会员基础里程相加后拿去刷卡排名。其他新合作额度、历史适用日和整卡保障仍未完整对照。
- Southwest：[Plus](https://creditcards.chase.com/travel-credit-cards/southwest/plus)补油站／超市合计每账户周年年度前 $5,000 的 2X；[Priority](https://creditcards.chase.com/travel-credit-cards/southwest/priority)改 Southwest 4X，补油站／餐厅 2X。纠正 Plus 仍写海外手续费的旧提示，补两款座位／第 5 组登机及 AU 不独立享有的限制。不倒填旧版 EarlyBird 的未知退出日期。
- Amex Gold：[正式旅行条款](https://www.americanexpress.com/en-us/travel/programs-and-benefits/terms-and-conditions/)确认 2X 的其他旅行实为 AmexTravel.com 预订并付款的邮轮；不再把全部其他旅行写成 2X。保留原 `travelOther2` key，新增邮轮类别以限制渠道，不误套酒店、机票或所有旅行网站消费。
- Bilt：[12-10 更新的官方伙伴清单](https://support.biltrewards.com/hc/en-us/articles/19086448638989-Bilt-s-Transfer-Partners)补齐 28 项；[转点条款](https://www.bilt.com/terms/transfer-partners)补本人同名、Blue 2,000 点起／其他等级 1,000 点起、千点整数、不可逆及到账时限。其他兑换价值没有随之标完整成功。
- IHG 兑换：[Premier 条款](https://creditcards.chase.com/travel-credit-cards/ihg-rewards-club/premier)核实新版 50,000 点房券可补积分，住宿须在签发后 12 个月内完成；旧券仍按券面。[United](https://www.ihg.com/onerewards/content/us/en/earn-rewards/miles/unitedairlines)、[Atmos](https://www.ihg.com/onerewards/content/us/en/earn-rewards/miles/alaskaairlines)各为 10,000 IHG 点换 2,000 里程／积分，客服办理、最多六周；不把此比例推广到全部伙伴。
- BoA 积分：[当前 Premium Rewards 披露](https://secure.bankofamerica.com/apply-now-services/credit-cards/rest/get-disclosures/v1/usa/show-in-browser?cId=4079485&isMobile=true&locale=en_US&poCd=UN)核实 2,500 点起、现金每点 1¢，列有合格 BoA／Merrill 存款、账单抵扣、Travel Center 和礼品卡；与 Travel Rewards 现金 0.6¢ 分开。Travel Rewards 直接用点订 Travel Center 仍待确认。
- 通用返现：[Capital One Business 官方说明](https://www.capitalone.com/learn-grow/business-resources/redeeming-cash-back-for-travel-miles/)仅确认部分商业返现账户可以转入合格里程账户；移除一律 1¢=1 里程及套用全部个人卡的肯定句，保留具体资格和比例待确认。
- 商家：[Home Depot 付款页](https://www.homedepot.com/c/Paying_for_Your_Order)读到网站收 Visa／Mastercard／Amex／Discover，补在线渠道受理；[门店收据说明](https://www.homedepot.com/c/receipt-lookup)明确提到 Apple Pay 消费，不等于完整门店卡组织清单或网站钱包政策。[Apple 美国购物付款页](https://www.apple.com/shop/help/payments)核实网站卡组织与付款方式；[Prime Visa 完整条款](https://creditcards.chase.com/cash-back-credit-cards/amazon-prime-rewards)核实 Whole Foods 的 5%／3% 及第三方排除，不再把这些项目留作未读。

## 原 28 个部分实体逐项结果

| 实体 | 本次处理及仍有的缺口 |
| --- | --- |
| Apple Savings | 重读 benefits、Savings；3.50% 与带未来 12-16 日期的 3.75% 仍冲突。存款协议没有裁定当前 APY，继续暂停跟随。 |
| BoA Advantage Banking | 系列与子产品拆开，系列性质完整对照；具体计息产品另记地区缺口。 |
| program:ihg | 新版房券补点、United／Atmos 比例已补；完整伙伴表及其余条款仍未齐。 |
| program:marriott | 原 37 项航空伙伴核实保留；Chase／Bilt 可核实部分不替代 Amex 美国完整转入条款，其他兑换路线仍未齐。 |
| program:wf | 重读 Rewards 和 2024 正式发布；没有取得全部伙伴当前比例、现金／ATM／旅行／礼品卡完整兑换协议。登录渠道未进入。 |
| program:boa | 当前 Premium Rewards 披露已取得并纠错；Travel Rewards 直接用点订 Travel Center 尚缺依据。 |
| program:cash | 商业转里程的范围已收窄，未确认的统一比例不再肯定；跨发卡行门槛及具体资格仍不齐。 |
| issuer:boa | 频率规则仍为经验，官网不能证明跨产品 2/3/4 等经验说法；不冒充银行条款。 |
| issuer:citi | 8/65、95 天及硬查经验没有本次官方证据；美国说明页打不开，不升级为条款。 |
| Amex Gold | 邮轮 2X 和付款排除取得正式条款；旧商家退出日及完整整卡清单仍有缺口。 |
| Amex BCE | 当前 3%／$6,000 及 Disney 文案可读；完整 Home Chef 当前及历史条款未取得，不因页面没有列出就擅自删 key。 |
| Citi Costco | 当前 5/4/3/2/1 及 FAQ 可读，旧奖励年度向新账单年度过渡、会员失效的转卡替代仍无完整依据。 |
| Target | 完整付款页可读，Cash+ 正式规则 1% 结论保留；逐发卡行分类不能按商家名字通推。 |
| Michaels | 美国门店 FAQ 返回外壳，未列普通卡组织／普通卡 Apple Pay；退货政策、Affirm 虚拟卡及加拿大政策不能替代。 |
| Whole Foods | Prime Visa 5%／3% 与第三方排除已确认；门店完整受理及其他发卡行分类未齐。 |
| Apple 商家 | 网站付款方式已核实；其他发卡行分类、门店与数字服务分开，不跨渠道推断。 |
| Home Depot | 网站四大卡组织及门店钱包收据说明有进展；完整门店受理、网站钱包及其他分类仍未齐。 |
| Hyatt 卡 | 当前年费、攒点、周年券正文可读；完整保障及整个官方清单仍未齐。 |
| United Quest | 4X 更正；合作额度、保障与历史日期仍未完全核实。 |
| United Explorer | 3X 更正；合作额度、保障与历史日期仍未完全核实。 |
| Southwest Plus | 类别上限、无海外手续费、当前座位说明已更正；历史退出日及完整保障未齐。 |
| Southwest Priority | 4X／2X、座位与 AU 限制已补；完整保障和历史转换日未齐。 |
| Ritz-Carlton | Marriott 当前公开卡目录未给出该停发卡完整协议，专门站点无法读取；不拿 Brilliant 条款替代。 |
| Marriott Bold | 当前持卡人攒点／福利页可读；部分专属渠道分类、完整保障及清单仍未齐。 |
| Marriott Boundless | 当前产品及航空批次条款复查，前批修正保留；完整保障及整卡清单仍未齐。 |
| IHG Premier | 新版完整条款和公告取得；新额度按资格确认；老账户迁移、年费续期及完整保单保留未确认。 |
| IHG One Rewards（旧 Traveler） | 当前条款重读，年底账单倍数退出已按日期处理；老账户年度消费奖励等生效安排仍按通知待确认。 |
| Aeroplan 卡 | 当前产品页仍无法读取；前批 Instacart／DoorDash 依据保留，整卡未确认。 |

Michaels 复查入口：[门店 FAQ](https://www.michaels.com/customer-care/misc-faq-questions/in-store-faq)、[客服](https://www.michaels.com/customer-care)、[退货政策](https://www.michaels.com/return-policy)、[Affirm](https://www.michaels.com/affirm)。Apple Savings：[benefits](https://learn.applecard.apple/benefits)、[Savings](https://learn.applecard.apple/savings)。现有首要证据缺口无法用测试通过、增加调用或改预算消除。

## 验证与交付

新增地区选择／回填、未知地区不回退、个人 APY 保留、日期倍数切换的编造数据测试；维持全部现有 launcher 测试。最终整套结果见 CATALOG_LOG 顶部。未提交、未 push、未发布；Claude 的本机审阅、书签测试和提交说明见 CLAUDE_NEXT_STEPS 顶部最新块，不重复早前已完成的验收。
