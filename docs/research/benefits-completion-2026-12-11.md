# 福利页完整展示及官网缺口补查

日期：2026-12-11，America/Los_Angeles。仅使用公开官网和编造的测试记录；个人的奖励金额、消费、日期没有写入代码、文档或测试。未读取私人同步文件或令牌，未追加核对 CLI 调用，未调整预算。

## 为什么原来福利页看不到这类项目

原资料只有周年房券和指定批次航空返还两项可追踪福利；Instacart 月度额度缺失，DoorDash 优惠只在普通权益文字里。原福利页使用面向概览的 `allStatuses`，排除 AU、缺周年日、首年尚未发券、未确认资格及按次项目；因此即使选择「全部」，这类项目仍不会出现。核对是否完整不是代码中的显示门槛。不读取实际持卡记录，也不推断任何持卡人是否缺日期、是否已经登记或领取。

现在福利页改用 `benefitInventory`：所有在用卡含 AU；保留缺日期、首年、资格待确认、未来及按次项目；每张卡都能找到详情入口。「全部」可展开会籍和保险等其他权益。顶部总额继续排除 AU 的可能共享额度，不推断家庭主卡关联。主卡专属项目在 AU 上只作资格说明。个人开卡奖励来自现有用户记录，不用当前新客 offer 覆盖。

## 联名卡可追踪福利

| 官方正文 | 应用范围与处理 |
| --- | --- |
| [Instacart 联名卡完整条款和逐卡名单](https://www.instacart.com/p/chase-cobrands) | 本地列名的 Boundless、Bold、IHG Premier、IHG One Rewards（旧名 Traveler）、Hyatt、Southwest Plus／Priority、Aeroplan 共 8 款；每月 $10，2025-05-01 至 2027-12-31。保留原有 IHG key，新增其余缺项。须激活并维持 Instacart+，主卡月度权益、单零售商一笔至少 $10、单户限制、不结转、税费及餐厅订单排除、转卡失效。会员激活与月度额度的 AU 条款不混为一谈。 |
| [DoorDash Chase 合作条款](https://help.doordash.com/en-us/consumers/article/chase-partnership) | 11 款本地合格联名卡，包括上述 8 款及 United Explorer／Quest、Ritz-Carlton；不套给 Amazon。2025-02-01 至 2026-08-31 首次激活为每季 $10；2026-09-01 至 2027-12-31 首次激活为每月 $10。两档须手动确认且互斥，保持会员、登记卡付款、非餐厅订单小计、不结转。资格窗口不能证明历史生效日，所以从官网标注的 2026-10-01 版本起收录，较早条款保留待确认。 |
| [Boundless 产品及完整公开 offer 条款](https://creditcards.chase.com/travel-credit-cards/marriott-bonvoy/boundless) | 老持卡人截至 2026-01-07 的指定活动：一次登记，每个自然半年向航空公司直接消费 $250 得 $50，2026 年共至多 $100。指定 2026-06-04 至 12-31 申请 offer：首个窗口 06-04 至 12-31，第二个窗口 2027-01-01 至 06-30，各消费 $250 得 $50；首个窗口不在 7 月重置。以独立稳定 key `airlineNew` 保留，不覆盖旧 `airline` 或个人历史 offer。 |

共新增 30 个稳定福利 key：7 个 Instacart、22 个 DoorDash 月／季资格、1 个 Boundless 航空新批次 key。当前键清单共 130 项；每个新批次的不同期限版本仍共用同一 key。8 款／11 款是产品范围，不是持有数量。个人 offer 里的金额不当作所有 Boundless 的通用返还额度。

## 进一步纠错

- **Target Cash+ 冲突已裁定**：[正式 Program Rules](https://rewards.usbank.com/benefits/card/CashPlusBenefits/program-rules?cardType=V)明确 Target／Walmart 超市消费仅得 1%；不再把示例名单中的 Target 当作超市加成。其他发卡行仍按各自条款区分，不推广这条到所有卡。
- **Marriott 航空伙伴总表已补齐**：[完整总表](https://www.marriott.com/loyalty/redeem/travel/points-to-miles.mi)的 37 个项目逐一入库，原来只有 15 个。United 改为 3:1，按[当前合作首页](https://travel-partner.marriott.com/united/en-us)每单笔 60,000 点加赠 10,000 里程；不沿用旧 FAQ 的 3:1.1。American／Avianca／Delta 无一般 5,000 加赠；Air New Zealand Koru 为 200:1，例外加赠 75。按[会员条款](https://www.marriott.com/loyalty/terms/default.mi)补同名、不可撤销、一般一周内到账、Cash + Points 限制及 24 个月合格活动／Lifetime Elite 例外；Moments、礼品卡、商品改为按实际报价，不写统一低于 0.5¢。剩余兑换路线及转入方条款仍需核实，整个计划保持 partial。
- **IHG**：[当前卡片条款](https://creditcards.chase.com/travel-credit-cards/ihg-rewards-club/one-rewards)确认第四晚免费依具体产品，不再说任意 IHG 卡都有；该页 IHG One Rewards 卡自 2027 年起须年消费 $5,000。[AA](https://www.ihg.com/onerewards/content/us/en/earn-rewards/miles/americanairlines)／[Delta](https://www.ihg.com/onerewards/content/us/en/earn-rewards/miles/deltaairlines)正文确认各 10,000 IHG 点兑 2,000 里程，客服办理、最多六周；其他伙伴不套统一比例。完整伙伴及其余兑换仍 partial。
- **Wells Fargo**：[Choice 官网](https://www.choicehotels.com/choice-privileges/partners)确认 1:2；[Virgin 官方帮助](https://membersupport.red.virgin.com/hc/en-gb/articles/28636399421073-What-is-the-transfer-ratio-of-Wells-Fargo-Rewards-points-to-Virgin-Points)确认 1:1，[关联说明](https://membersupport.red.virgin.com/hc/en-gb/articles/28638837856401-If-I-transfer-my-Wells-Fargo-Rewards-Points-to-Virgin-Atlantic-Flying-Club-can-they-also-be-used-on-the-Virgin-Red-platform-and-vice-versa)确认可使用 Flying Club 号码或 Virgin Red ID。保留为同一组共享 Virgin Points，不把双平台算成两份余额。其余伙伴比例及完整兑换条款尚未全部取得。
- **BoA points**：[当前公开 Travel Rewards 披露](https://secure.bankofamerica.com/apply-now-services/credit-cards/rest/get-disclosures/v1/usa/show-in-browser?cId=4079331&isMobile=true&locale=en_US&poCd=U4)确认合格旅行／餐饮抵扣 1¢，现金 0.6¢；2,500 点起兑，合格消费限过去 12 个月最近 2,500 笔，礼品卡 3,125 点起、价值可变。不把旅行抵扣资格当作 Travel Center 直接用点资格；[Merrill 公开对照资料](https://mlaem.fs.ml.com/content/dam/ML/pdfs/sheet-08-24-0130_f_ada_100924.pdf)列出的 Premium Rewards 1¢ 与当前产品仍分开，保持 partial。
- **BoA 奖励等级**：[现行 BofA Rewards](https://info.bankofamerica.com/en/rewards/bofa-rewards)写 Member／Preferred Plus／Preferred Honors／Premier 为 10%／25%／50%／75%，程序资料提示及编辑页 +10% 选项已更新；不改用户自己填写的加成。

## 无法据现有公开证据确认的项目

| 缺口 | 已尝试及仍缺的依据 |
| --- | --- |
| Apple Savings 当前 APY | 权益页 3.50%、Savings 页 3.75% 但带未来 12-16 日期；另外读了 [Goldman Sachs 存款协议](https://www.goldmansachs.com/terms-and-conditions/Deposits-Account-Agreement.pdf)，仅说明利率可变、Wallet 通知，没有公布能裁定当前 APY 的数。继续标冲突、暂停跟随，不能宣称利率已统一。 |
| BoA Advantage Banking APY | 系列中 SafeBalance／Plus／Relationship 不同，Relationship 又按地区；要知道具体子产品和州或 ZIP 才能确定，资料不按任一档推定。 |
| Michaels 美国门店与普通卡 Apple Pay | 复查美国客服／在线订单 FAQ、普通商品条款、结账公开文案及门店页面，仍没有足以核实门店所有卡组织／普通卡钱包的官方清单。MakerPlace、加拿大、礼品卡售卖、Affirm 虚拟卡不能替代普通美国门店／网站的政策。不按第三方“支持 Apple Pay”文章填肯定值。 |
| 其他类别、经验规则、历史条款 | 未公开的逐发卡行 MCC、Citi／BoA 经验申卡频率、通用返现跨产品兑换、早期改版日、保险完整保单等仍以逐项 coverage 为准。已有资料不因本次新增来源而批量改成成功。 |

本轮在此前 26 项之外增加 11 张联名卡，累计手动处理 37 个不同实体（9 完整成功、28 部分、0 失败）；重复补查原有 4 个积分计划及 Target 不重复计数。新结果通过 `/tmp/billfold-checks-20261211-benefits-followup.json` 的 catalog-checks apply 合入，不改排班 JSON、不伪造自动批次、未额外启动模型 CLI。

## 验证与发布边界

专项 64 项全过；随后修正两处旧断言：新卡首年房券现在保留说明，不能要求整个页面没有该行；出处增加后按实际所需域名集合验证探测，仍要求每个域名被假助手读到，不能只放宽数字。全套 885 项中 883 通过，2 项仍在 launcher 临时目录书签授权阶段失败。没有删测或跳过失败项。发布清单 billfold-v104、102 个程序文件。

当前工作尚未提交、没有 push，线上／手机不会因此自动拿到新版本。Git 索引写入权限先前已被自动审批拒绝；不能用远程提交绕开。需要 Claude 在本机允许书签签发的环境复跑、视觉验收，全过后本地提交。完整转发说明见 `docs/CLAUDE_NEXT_STEPS.md`。
