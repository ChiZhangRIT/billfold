# Target、Michaels 美国商家资料：官方证据与缺口

查阅日期：2026-12-11（America/Los_Angeles）。Codex 直接读取公开官网正文；未用私人账户、账单、令牌或金融核对 CLI。首轮研究后已追加证据并应用到 `src/data/merchants.js`，两家经手动 apply 记 partial，未记完整成功。最新读取方法及改动见 [福利页与进一步补查](benefits-completion-2026-12-11.md)。

用户已确定由 Codex 研究并纠错，不再等待联网方式选择。当前会话已完成首批资料实现，交给 Claude 一并审阅、复跑测试和本地提交；其余事实缺口继续由 Codex 核对。

## 已读到正文的来源

| 编号 | 官方来源 | 可支撑的范围 |
| --- | --- | --- |
| T1 | [Target 接受的付款方式](https://www.target.com/help/articles/payment-options/accepted-payment-options) | 美国门店、网站和 App 的卡组织及钱包；Circle Card 钱包限制 |
| C1 | [Chase Sapphire Preferred 在线超市说明](https://www.chase.com/personal/credit-cards/education/rewards-benefits/sapphire-preferred-online-grocery-benefit) | 该卡在线超市类别明确排除 Target |
| U1 | [U.S. Bank Cash+ 类别示例](https://cashplus.usbank.com/cash-plus/samplemerchants) | 百货、家具、电子产品类别排除 Target；超市段落存在内部冲突 |
| B1 | [BoA Customized Cash 类别与排除项](https://www.bankofamerica.com/credit-cards/products/cash-back-credit-card/cash-back-category-choices/) | 个人版网购的通用定义及付款排除；没有点名这两家 |
| M1 | [Michaels 美国网站条款](https://www.michaels.com/terms-and-conditions) | 平台第三方卖家与送货边界；没有完整普通银行卡受理清单 |
| M3 | [Michaels 美国公开结账页](https://www.michaels.com/checkout) | 原始 HTML 的 en_US 填卡帮助文案列四大卡组织，仅用于网站；没有付款交易测试 |
| A1 | [Amex 现行类别正文](https://www.americanexpress.com/us/rewards-info/retail.htm) | 原始 HTML 已读取；超市及网上零售定义 |
| M2 | [Michaels Affirm 说明](https://www.michaels.com/affirm) | Affirm 门店和线上付款路径；不能替代普通银行卡或 Apple Pay 的一般受理政策 |

## Target：可以使用的事实

T1 明列门店及网站/App 接受 Visa、Mastercard、American Express、Discover；线上列有 Apple Pay，门店也支持 NFC 钱包。Circle Card 不能添加到 Apple Pay 等钱包；Target App 自带 Wallet 是另一条付款路径。

C1 点名排除 Target 的在线超市奖励，不能因为在 Target 买菜或线上下单就给予 Sapphire Preferred 的在线超市倍数。只适用于该卡的这项规则。

U1 的百货、家具、电子产品三类明确排除 Target，不能根据购物篮里买的是家具或电子产品改成这些高倍类别。

**该冲突现已裁定：**示例页说明排除 Target，但列表曾列入；后续读到 [Cash+ 正式 Program Rules](https://rewards.usbank.com/benefits/card/CashPlusBenefits/program-rules?cardType=V)明确 Target／Walmart 超市交易仅得 1%，已以正式规则修正 pending 和 coverage。不推广到其他 U.S. Bank 产品。

## Michaels：正文已读到，但付款清单还不完整

M1 的交易条款只给出一般支付资料要求，没有逐一列出 Visa、Mastercard、American Express、Discover 或普通银行卡 Apple Pay 的适用渠道；还区分 Marketplace、MakerPlace 第三方卖家。当天送货可能由 Instacart 配送，不代表交易一定由 Instacart 收款或按超市入账。

M2 确认 Affirm 可用于门店和线上：门店使用一次性虚拟卡加入 Wallet，线上选择 Affirm。不能据此推出所有普通银行卡都能在 Michaels 使用 Apple Pay，也不能把分期路径当成自己的信用卡奖励路径。

首轮网页提取服务对以下美国官网帮助页只返回导航和页脚。后续直接读取原始 HTML 的公开页面数据，读到了帮助正文，但其中仍没有完整收卡清单；网站四大卡组织另由 M3 填卡说明确认，不用于门店：

- [Online Order Questions FAQ](https://www.michaels.com/customer-care/online-order-questions/online-order-questions-faq)
- [Customer Care](https://www.michaels.com/customer-care)
- [Curbside Pickup FAQ](https://www.michaels.com/customer-care/online-order-questions/curbside-pickup-faq)

不使用搜索摘要、第三方 Apple Pay 汇总、加拿大站政策或礼品卡销售站，替代美国普通商品结账政策。没有银行点名证据时，不能因 Michaels 卖家居装饰就认作家具店、百货或家装店，也不预填一个凭经验记住的 MCC。

## 按通用定义推导：只限指定产品

B1 定义网站/App 网购，但识别依赖商家报送；门店付款、门店钱包、线上下单到店付款不算网购，并排除部分非零售服务。

由此可为两家官网普通零售商品、在网上完成付款的路径，建立仅限个人版 `boa-customized-cash` 的 `basis: 'derived'` 候选。该结论不是银行点名确认，也不保证每笔入账；不套给商业版或其他银行。到店自取本身不决定类别，要区分线上付款与到店付款；课程、装裱服务、会籍、礼品卡、第三方商家订单不直接沿用普通商品推导。

后续已直接读取 A1 现行类别正文，BCE 的网站普通商品网购可按该定义推导；仍须线上付款且商家报送为互联网交易，不包含服务、超市、加油、汽车经销商、到店付款、第三方先买后付。属于 derived，不是点名两家；历史协议或搜索摘要不作为本次现行条款的替代。

## 已应用的实现边界（后续改动仍遵守）

1. 先读 `docs/CATALOG.md` 的 Merchant 结构与 `core/merchants` 的付款筛选。Target 门店和官网/App 分开；第三方结账、服务及不确定交易单列或排除普通商品比较，不推断第三方 MCC。
2. Target 的四大卡组织可按 T1 填写。Michaels 网站按 M3 填四大卡组织，门店仍未知；门店 `none: true` 暂不排名，避免缺省 `accept`（表示不限制卡组织）被当成全部已验证。
3. 门店不设置未经银行确认的全局超市、百货、家具、电子产品或家装类别。按卡写 `paths`；B1 推导只能关联指定个人版卡；A1 的网购推导本轮仅关联 BCE。
4. 排除与冲突应写入恰当的 `pending`、coverage 和检查记录。已有数据若没有表示某卡负向类别排除的字段，先采用保守比较，不能靠笼统提示掩盖错误高倍排名。
5. 已通过手动 catalog-checks 流程记录 partial 及具体缺口，保留来源和查阅日期。商家全部清单仍未完成，不能标 ok。
6. 有意义的回归验证：Target 不因买菜成为 CSP 在线超市；不成为 Cash+ 百货/家具/电子产品；门店 Apple Pay 不成为 BoA 网购；线上付款和到店付款分开；Michaels 未知受理不显示确定可刷；商家专属商店卡不泄漏到别家；普通商品不覆盖第三方或服务。

## 仍由 Codex 继续核对

- Michaels 美国门店的普通银行卡组织、普通卡 Apple Pay 及独立 App 的完整政策；网站四大卡组织已按 M3 填卡帮助确认。
- 两家在 Amex 等其他发行方、具体产品的现行分类；不能把一家银行的分类扩展到所有卡。
- Cash+ Target 冲突已由正式规则解决；其他发卡行分类仍须分别确认。
- 现有资料交接中 Apple Savings、BoA 系列利率、积分计划伙伴和历史生效日等缺口，仍见 `docs/CATALOG_HANDOFF.md`，没有因新增两家研究而消失。
