# 官网缺口与重置周期续查：2026-12-14

## 本轮交付范围

正式更新 10 个公开实体：4 张卡（Reserve、Explorer、Citi AA Executive、Venture X）及 Hilton、MR、Marriott、Wells Fargo、Apple Savings、Michaels。**1 项完整成功（Apple Savings 的当前产品资料）、9 项部分、0 项失败**。另逐项检查当前 16 条 `cardYear` 福利；完整检查表见下文，未取得依据的项目保留原周期，不将单项检查算成整卡完整核实。

只使用官方公开网页、匿名原始 HTML／公开内容接口及编造的测试数据。未读取私人账户、尾号、个人用量、备份或令牌；未启动额外模型 CLI、金融自动核查或 kickstart，未修改预算／排班进度。本轮 checks 由 `catalog-checks apply` 写入，不手改。

## 已关闭的具体缺口

### Hilton / MR：取得原始页面内容

[Amex 美国转点页](https://global.americanexpress.com/rewards/transfer?partner=5629f189e4b0b3d3bd79cc4f)在网页读取器中仍报错，但匿名 GET 的原始 HTML 成功返回，其中 `window.__INITIAL_STATE__` 已带完整公开品牌报价。两次 JSON 解码后解析 Transit map／list，读取 `brandRow` 和 `brandItemDetails`，没有执行下载脚本、登录或读取账户状态。

- Hilton 的公开值：`loyaltyMinValue: 1000`、`brandMinValue: 2000`，单位为 Hilton Honors Points；最低 1,000、最高 3,000,000 MR 点，递增 1,000，预计 24 小时。已删 Hilton 提示中的“比例待确认”，与 MR 的 1:2 一致。到账时间只是该伙伴的预计值；一般条款的 48–72 小时及可能延迟提示保留。
- 同一原始页面带 21 项报价，全部逐项与当前表对照；不再依赖搜索摘要。核对清单中仅因原页未读而待确认的伙伴改为已对照，Marriott 1:1 转入报价亦补为已对照。
- Iberia 当前原页为 1:1，但此前官方介绍文章为 1:0.8，保留冲突提示和待确认。MR 的其他兑换、Schwab 限制、FanCash 使用限制、Hilton 完整出向转换表和有期限的活动仍未齐，两个计划不标完整成功。
- 原页的基础报价没有登录后活动资格，不把第三方提到的 30% 活动写成适用于所有人的正式优惠。

可复核的公共字段、请求方式和响应 SHA-256 记录在 [public-evidence-2026-12-14.json](public-evidence-2026-12-14.json)。文件只含公开报价事实，不含用户、账户或认证信息；测试不固定这些实时金融结论。

### Wells Fargo：AU 限制来自一般协议

重新匿名读取[公开条款页](https://consumercard.wellsfargorewards.com/#/tnc)使用的 `/Sonar/GetSonar` 内容请求，`Location: TNCGC`，取得 `ZonesWithMessages.TNCGCZN01.TC001`（2026-11-13 起适用一般协议）。

第 3 节 Redeeming Rewards、第 1 小节中的 **Authorized Users of Your Credit Card** 明确将 AU 兑换权限限于参与的 PWR 商家；其他兑换方式不授予 AU。因此该项可保留在共用积分计划，无须挪到 Autograph 附录。文案和核对清单补清一般协议第 3 节出处；不恢复 Claude 已挪回 Autograph 的专属转点／不过期条款。仍无统一现金、ATM 和礼品卡的现行固定报价，不标整个计划完成。

### Apple Savings：本轮当前利率一致

本轮打开 [Savings](https://learn.applecard.apple/savings)、[benefits](https://learn.applecard.apple/benefits)，并独立读取 Savings 原始 HTML，三者均为 **3.50%**。Savings 页脚写 as of 2026-09-23，银行为 Goldman Sachs Bank USA, Salt Lake City Branch。将 `seen` 更新为本轮日期，不把 as-of 日期编成政策生效日。

此前 Savings 原页 3.75%／未来 12-16 日期的冲突，本次在当前主页面已不再出现。另有营销页搜索结果仍显示未来日期，不能作为本轮当前利率，也不能据此预设 12-16 自动涨息；未来时点仍需重读正式原页。当前名称、银行、利率与条件双向对照完成，因此这一个公开存款实体本轮记 ok。用户选择跟随时由现有规则计算，不写入或覆盖任何个人 APY。

## 卡年／账单年度逐项检查

Claude 修改 Preferred 后，当前目录实际剩 **16 条 cardYear 福利，涉及 15 张卡**，并非仍有 17 条；其中包含已结束的旧版 Preferred $50。以下逐项查过，不把发券延迟误当额度周期重置。

| 项目 | 本轮依据及处理 |
| --- | --- |
| Reserve $300 旅行 | [正式奖励协议](https://www.chase.com/sapphirereserve/rewardsagreement)首页明确周年后首个账单、此后每 12 个账单周期。改 `statementYear`，注明账户共用及抵扣部分不攒点，沿用现有“约…重置”和账单锚点说明。历史特殊账户安排未作新结论。 |
| Citi AA Executive Avis/Budget $120 | [2023 年旧 World Elite 正式公告](https://www.citigroup.com/global/news/press-release/2023/american-airlines-and-citi-enhance-the-citi_aadvantage-executive-world-elite-mastercard-with-more-benefits)及[当前 Executive 页](https://www.citi.com/credit-cards/citi-aadvantage-executive-credit-card)均为自然年。改 `year`；不将 World Legend 新版的完整预付渠道条款或新增权益直接套给旧账户。新旧版其余权益／迁移日期仍未完全核实，整卡 partial。 |
| Explorer 两张 Club 通行证 | [完整产品条款](https://creditcards.chase.com/travel-credit-cards/united/united-explorer)写开户后及每 12 个月发，最多等 4 周。保留 `cardYear`，移除错误的 `afterAnniv`，首年也显示预计发券；主卡／AU 共用发出的券，券面日期决定过期。 |
| Venture X $300 | [正式帮助页](https://www.capitalone.com/help-center/credit-cards/manage-your-rewards/)及[权益说明脚注](https://www.capitalone.com/learn-grow/money-management/credit-cards-rewards-benefits/)确认下一开户周年到期，保留 `cardYear`。同时改正旧“返还”说明：在旅行网站结账抵扣，抵扣部分不攒点，取消只恢复未过期额度。 |
| Venture X 周年 10,000 里程 | [产品页](https://www.capitalone.com/credit-cards/venture-x/)本轮可读版本未完整显示周年脚注，旧数值及 `afterAnniv` 保留，细节仍待取得完整正文。 |
| Delta Platinum 同伴票 | [产品正文](https://www.americanexpress.com/us/credit-cards/card/delta-skymiles-platinum-american-express-card/)写每年续卡后；保留 `cardYear`／`afterAnniv`。发券、到期仍按实际券面，不当成已证实周年当天可用。 |
| Delta Reserve 同伴票 | [产品正文](https://www.americanexpress.com/us/credit-cards/card/delta-skymiles-reserve-american-express-card/)同样为每年续卡后；周期保留，完整发券细节未齐。 |
| Aspire 房券 | [Hilton 官方联名页](https://www.hilton.com/en/hilton-honors/credit-cards/)确认首年和每次续卡；原 key、周期及券面日期不变。 |
| Brilliant 房券 | [产品正文](https://www.americanexpress.com/us/credit-cards/card/marriott-bonvoy-brilliant/)明确续卡月份之后发券，保留卡年续卡资格；不改成账单年度。完整签发细节和旧补点说明另待核实。 |
| Amex Marriott Business 房券 | 旧路径重定向错误，换[实际产品页](https://www.americanexpress.com/us/credit-cards/business/business-credit-cards/amex-marriott-bonvoy-business-credit-card/17220/)读到续卡月份之后发，周期保留；不拿索引里的不同房券面额改现有额度。 |
| IHG Premier 房券 | [产品条款](https://creditcards.chase.com/travel-credit-cards/ihg-rewards-club/premier)明确定义开户后 12 个月及每 12 个月周年，保留卡年，旧新批次资格仍按原规则。 |
| Boundless 房券 | [持卡人条款](https://marriott.chase.com/boundless/benefits)明确周年日期及最多 8 周签发，保留卡年，实际券面单独记录。 |
| Ritz-Carlton 房券 | 本轮已读到[专门持卡人页](https://marriott.chase.com/ritz-carlton/benefits)，明确周年日期、最多 8 周及券有效期 12 个月，保留卡年。没有用周年发券替代整卡保障核实。 |
| Hyatt 房券 | [完整产品条款](https://creditcards.chase.com/travel-credit-cards/world-of-hyatt-credit-card)明确周年、最多 10 周、签发后 12 个月及主卡专属，保留卡年。 |
| 旧版 Preferred $50 | 当前[奖励协议](https://www.chase.com/sapphirepreferred/rewardsagreement)和[旧编号文件路径](https://static.chasecdn.com/content/dam/card/rulesregulations/en/RPA0444_0477.pdf)都已是新版 $100，不能证明旧 $50 的重置规则。旧条目和截至日保持，不套新版定义；历史缺口仍在。 |
| Altitude Reserve $325 | 产品旧路径已跳转通用卡目录；[专属 FAQ](https://rewards.usbank.com/benefits/card/AltitudeReserveBenefits/faqs)与[积分规则](https://rewards.usbank.com/benefits/card/AltitudeReserveBenefits/program-rules)可读但未给 $325 周期定义。本轮无法确认是否以账单为界，保留原周期并记未确认，不拿别的 Altitude 卡或 2017 公告代替当前完整协议。 |

以上三处计算／资格修正保留原 key 和用量；没有写任何个人记录。Reserve 复用已测的 `statementYear`，只是将确定日期显示改为估计；Citi 的原日期记录按正确自然年归期，Explorer 首年预计资格恢复。

## Michaels 与其余仍有的缺口

[美国门店 FAQ](https://www.michaels.com/customer-care/misc-faq-questions/in-store-faq)普通网页读取器仍只显示外壳，但本轮原始 HTML 的 `__NEXT_DATA__` 含已发布的 `articleData.global_rte.body`。现已读到真实 FAQ 正文：门店位置、课程、体验反馈、到店自取取消，**没有付款卡组织或 Apple Pay 清单**。因此原因从“尚未读到 FAQ”推进为“FAQ 正文未列受理政策”，门店及普通卡 Apple Pay 继续未确认。MakerPlace、加拿大及第三方卖家收款文字不能替代；未联系或发送客服消息。

本轮已逐项处理以上清单，剩余历史日期／保障等无新证据的项目继续见前轮清单，不称全部核实。尤其是旧 Preferred、Altitude Reserve 的周期、完整保险除外条件和新旧产品迁移，均没有用测试通过来关闭。

## 今天自动核查与本轮手动研究分开计数

只读 status／周记录确认 2026-12-14 洛杉矶 09:23 启动，末批 09:34:55 写结果。3 批合计 **0 完整、5 部分、1 失败**，调用 3 次，CLI 合计 **414,742 tokens**（未拆输入／缓存／输出）；今日计划 6 项已处理，调用额度也已用完。失败的是 Amex 发卡行规则依据不足，未宣称官网确认了申请频率经验。

三个提交为 57517d4（Chase／Amex 发卡行）、7f921cd（Hilton／UR）、ae2372b（Hilton 卡／Apple Card），已验证并合入开发目录，没有 push。七天 41 项都尝试过，完整成功过 14 项，与本轮手动研究的计数口径不同；本轮没有重写周记录。

正式修改、最终测试及发布清单见 CATALOG_LOG 顶部，Claude 交接见 CLAUDE_NEXT_STEPS。Git 元数据只读，本轮仍需本机审阅与本地提交，不 push。
