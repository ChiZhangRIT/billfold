# Apple、Costco.com 与 Home Depot：渠道比较的官方资料交接

查阅日期：2026-12-10。Codex 实际打开下列官方正文；未读到的内容单独标明。本文件只核实限定的分类、渠道和受理条件，不代表整卡核对成功，不调整个人开卡奖励，也不扩大后台预算。

## 1. 已读的主要依据

### A. Bank of America 个人 Customized Cash Rewards 类别说明

[类别与排除项](https://www.bankofamerica.com/credit-cards/products/cash-back-credit-card/cash-back-category-choices/)，重点正文 44–53、83–179、246–266 行。

- 网购按网站/App 下单付款及商家传来的信息识别；店内付款（含网上订、店内付）、店内数字钱包不算网购。
- 家装和家居用品示例明确列 The Home Depot；不能因在那里买电器就改算电子产品店。
- 自选类别与超市/会员店奖励共用每季度 $2,500 上限；适用类别可能重叠，不能把奖励相加或把上限算成多份。
- 官网未逐名保证 apple.com、Costco.com 每笔交易均算网购。普通官网商品订单符合其通用定义是按条款作的应用推导，须保留商家报送信息条件。

仅用于该个人产品，不自动套到商业版或所有银行。官网新客首年额外奖励不扩散到所有已持有账户；已有个人 offer 不变。

补充读到的 [申请披露 PDF](https://secure.bankofamerica.com/apply-now-services/credit-cards/rest/get-disclosures/v1/usa/show-in-browser?cId=4079151&isMobile=true&locale=en_US&poCd=6S) 实际是 secured 申请，不能把其中产品、奖励资格当作个人非担保版或商业版的新证据；本次实现以个人产品的上述类别页为主。

### B. U.S. Bank Cash+ 示例商家

[官方示例页](https://cashplus.usbank.com/cash-plus/samplemerchants)，电子产品店 220–249 行、电视/网络/流媒体 22–60 行。

- Apple Store 明列在电子产品店；该类也包括多数网上电子产品店购买，但不保证每笔或逐名确认 apple.com。
- Apple Music 单独列在电视/网络/流媒体；不能把所有 App Store、iCloud、游戏或数字商品一并算入该类。
- 官方说明列表只是示例，最终取决于商家分类。须沿用用户本期自选、激活和上限，不把未选类别按已选计算。

不据此把所有卡在 Apple 的购买统一改为电子产品类别。

### C. Apple Card

已读 [Apple Support](https://support.apple.com/en-us/120400) 与 [Apple 购买权益](https://learn.applecard.apple/3-percent-at-apple)。

直接向 Apple 购买的 3% 路径与指定合作商家搭配 Apple Pay 的 3% 路径有别；普通 Apple Pay 为 2%，其他普通路径为 1%。不把 Apple Pay 当作网购类别，不把其他零售商卖的 Apple 商品当成 Apple 自营交易。本轮不新增分期融资、充值、礼品卡等边缘场景的奖励保证。

### D. Costco.com 支付方式

[官方在线支付方式](https://www.costco.com/f/-/online-payment-methods)，150–156 行。

普通信用卡列 Visa、Mastercard（含 Citi Costco Visa），没有列 Amex。先过滤网络，再算奖励；不能因另一张 Amex 有网购奖励就让它进入 Costco.com 推荐。该页面不能证明网站支持 Apple Pay；维持未确认，不自动算 Apple Pay 路径。

只处理普通 Costco.com 商品订单，不扩散到 Costco Travel、第三方同日配送、会费、Shop Card 或其他特殊交易。

### E. Amex Blue Cash Everyday：部分确认，完整分类仍有缺口

[现行产品页](https://www.americanexpress.com/us/credit-cards/card/blue-cash-everyday/) 已读：合格美国网购零售 3%，每年 $6,000 内，之后 1%。

[公开协议 PDF](https://www.americanexpress.com/content/dam/amex/en-us/company/legal/cardmember-agreements/public-site-adhoc-2025-10-08/cps-lending/blue-cash-everyday-10-08-2025.pdf) 已读，版本 2025-10-08，第 5 页奖励条款排除服务等非零售交易。这个版本日期必须保留，不能冒充当日完整条款。

以下现行完整页面直接打开仍失败，只有搜索索引有较详细文字，不当作本次读到正文：

- https://www.americanexpress.com/us/rewards-info/retail.html （含 .htm 和查询参数入口）
- https://global.americanexpress.com/card-benefits/terms/blue-cash-everyday （含末尾斜线入口）

因此不能把 App Store、音乐、存储等数字商品/服务一概纳入 BCE 网购零售；也不能声称本轮已确认 Apple/Home Depot 的具体入账分类。保留现有通用网购规则，对新商家渠道适用性说明依据与缺口；不要把上述产品页视为整卡核实成功。

### F. Home Depot 官方页面的边界

[收据说明](https://www.homedepot.com/c/receipt-lookup) 已读，列美国运通、Discover、Mastercard、Visa 购买的收据检索，并提及数字钱包交易。它是收据规则，不能升级为每个地点、所有网站结账都支持某支付方式的完整承诺。

[客服 FAQ](https://www.homedepot.com/c/Customer_Support_Answers) 实际打开只读到框架，搜索索引里的完整支付清单未在正文出现。不凭搜索片段写已验证的受理矩阵，不凭官方页面上的用户评论判断全国 Apple Pay 支持。没有证据证明不可用时也不要造出“只收 Visa”等限制。

## 2. 供 Claude 离线实现的范围

1. **新增 The Home Depot 搜索入口**：别名至少 Home Depot、The Home Depot、homedepot.com、家得宝/家得寶；门店普通商品与官网付款分开。门店建议家装建材，标明实际分类由发卡行认定；网上订但店内付回门店路径。租赁、安装、礼品卡等特殊交易不套普通商品奖励。
2. **Apple 分渠道/购买内容**：实体 Apple Store；官网/Apple Store App 购买硬件并在线付款；Apple Music；其他 App Store/数字内容和服务；其他零售商。原 direct 键有历史地址时保留兼容，不能默默把未知渠道当成已确定的网上硬件交易。
3. **按卡规则匹配，不全局改商家类别**：Cash+ 的 Apple Store 可走 electronics，Apple Music 可走已选的 streaming 对应选项；BoA 个人 CCR 的合格在线付款可比较其 online 自选规则。其他发卡行/产品没有同等依据时不能照搬。规则上的条件、激活、日期、倍率和上限继续用原核心计算，不复制硬编码收益。
4. **Costco.com 补比较路径**：保留 Costco/会员店路径，同时考虑已确认适用或按明确银行条款推导的网购路径。BoA 个人 CCR 同时命中自选网购和会员店时取适用的较高一条，不能相加，且共用原 cap key；没有选择网购、已超上限时按现有规则降档。Amex 网络先被排除。
5. **明确证据层次**：官方点名的示例、按银行通用定义推导、尚未确认分开记；不声称某卡所有交易一定拿到最高奖励。未确认的特殊资格仍按保守路径，满足条件的更高结果另列；不能仅因有免责声明就把未知资格算成满足。
6. **保持页面简短**：只在会改变结果时询问渠道/购买内容/付款；一句短限制即可，研究过程、日期和出处放收起的详情。未收录商家提供直接选类别的入口，不用模型联网猜全世界商家的类别。找不到时的商家名单从资料生成，别再写死只有三家。
7. **纳入已有定期维护**：新增商家/分类映射的来源与缺口放进现有简报和去重机制；相关卡可选类别有 Home Depot 所需家装/网购时，检查 held 范围是否能关联到此商家，不能只有 name 类别才调度。避免把所有网购卡和所有未来商家无条件笛卡尔展开；不改每日预算来赶进度。

## 3. 必要的合成数据回归场景

- 搜 Home Depot / 家得寶可找到；搜未收录店名可直接选类别，不编造商家。
- Home Depot 门店 Apple Pay 不触发网购；在那里买冰箱不自动触发所有卡的 electronics；网上预订到店付款仍不触发网购。
- Apple Store 的 Cash+ electronics 和 Apple Card apple 规则可同时比较；未选/未激活的 Cash+ 不自动按最高档排。
- Apple Music 不能顺带使全部 App Store、iCloud 都算 streaming；BCE 网购不能因 Apple 商家名而覆盖全部服务。
- Apple 官网普通商品的符合条件网购路径与其他路径取最优；未确定渠道不能直接使用网上硬件奖励。
- Costco.com 先排除 Amex，保留 Visa/Mastercard；BoA 网购与会员店奖励不相加，上限共用，已用尽会降档。
- 所有银行的网购规则不因某一家银行允许就默认允许；未知支付受理不冒充确定支持。
- 实际资料测试只验结构与不变量，行为用编的数据固定，避免自动资料更新被旧数值断言卡住。

本轮只交接证据，尚未修改程序或资料核对状态。实现后更新发布清单、运行必要测试、本地提交（含本文件），不 push；不启动额外模型核对来验收。
