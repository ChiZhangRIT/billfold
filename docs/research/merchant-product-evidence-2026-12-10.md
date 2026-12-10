# 商家推荐与基础产品：官方资料交接

查阅日期：2026-12-10。以下事实来自本次 Codex 实际打开的官方正文；这是限定字段的核实，不代表整张卡的福利、保险、历史版本已经核实完毕。未读到的部分明确留空，不得凭搜索摘要、旧协议或现有资料推成已确认。

## 一、U.S. Bank Smartly Checking

来源：

- [官方产品页](https://www.usbank.com/bank-accounts/checking-accounts/bank-smartly-checking.html)：正文及第 17 条脚注已读。
- [官方披露 PDF](https://www.usbank.com/content/dam/usbank/en/documents/pdfs/offers/ntb-checking-offer-terms.pdf)：仅使用利率披露，不导入或更新任何个人开户奖励。

确认：官方产品名 U.S. Bank Smartly Checking；存款由 U.S. Bank National Association 提供，类型为 checking。公开 APY 按余额分档：低于 $25,000 为 0.001%，达到 $25,000 为 0.005%；利率可变。

产品页写的利率有效日期是 2025-11-24，PDF 写 2026-10-31，两个来源的数值一致。它们不证明数值首次改变的日期，不能编造历史调息事件。

实现建议：

- 新增独立、稳定的存款产品 id，例如 `usbank-smartly-checking`；品牌和银行匹配只提供候选，不自动绑定账户。
- `apy.seen` 用查阅日，`uniform: false`；两个档位分别记录 `min: 0, max: 25000` 和 `min: 25000`。若 `value` 必须为一个数，低档值须与分档提示同时呈现，不当作全部账户的统一利率。
- 不自动开启“跟随官方利率”，不覆盖账户自己的 APY、奖励、持有期、月费或笔记。
- 不把该产品误认成 Smartly Savings 或信用卡。

## 二、Micro Center Insider Credit Card

已读来源：

- [Micro Center 官方客服：支付方式](https://microcenter.zendesk.com/hc/en-us/articles/24427437651351-What-forms-of-payment-can-I-use)，页面更新于 2026-11-11。
- [Micro Center 官方支付说明](https://www.microcenter.com/site/customer-support/payment-financing-options.aspx)。
- [Micro Center 官网首页](https://www.microcenter.com/site/default.aspx?storeid=115)的 Insider 卡宣传区。

确认：产品名 Micro Center Insider Credit Card，发卡银行 Wells Fargo Bank, N.A.；支持合格的店内消费，不接受线上购买。宣传区有即刻 5% 折扣，但完整适用条款没有读全，不能直接当成所有消费都可得的 5% 返现。预订后到店付款和线上付款要区分。

缺口：

- [专属产品页](https://www.microcenter.com/site/content/mcinsidercard.aspx)本次无法打开，带店铺参数的入口也未读到。
- [银行公开协议](https://retailservices.sec.wellsfargo.com/pdf/ccra/micro_center.pdf)已读，但注明截至 2022 年 10 月；其中免年费属于历史证据，不能冒充现行年费已确认。
- 当前完整折扣排除项、融资选择与折扣的互斥条件未核实；不要写固定融资期限、APR 或截止日。

实现要求：先补可选择的基础产品和明确的未确认状态。不能为通过现有校验，把网络随意写成 Visa/Mastercard，或把未知年费凑成 0。必要时以最小改动支持商店卡和未知字段；无法安全表达的字段明确报告，不扩展成通用金融模型重构。

商店卡不应在其他商家的推荐中出现。即刻折扣和返现/积分应区分；未确认折扣不进入确定的首推收益。

## 三、Whole Foods：商家规则不能替代通用分类规则

已读：[Chase Prime Visa 产品及详细条款](https://creditcards.chase.com/cash-back-credit-cards/amazon-prime-rewards)，重点为页面奖励说明。

确认：合格 Prime 会员在符合条件的美国 Whole Foods 消费适用 5%，不满足该会员资格时对应 3% 档；条款覆盖美国实体店及官网的合格购买。第三方下单、部分礼品卡/活动及第三方店内商户等有排除，不能因商品来自 Whole Foods 就一概套用该奖励。Amazon Pay 也不是同一资格。

实施边界：

- 先支持美国实体店的普通购买，会员状态按已确认/无会员/未知处理；未知不自动当作满足。
- 同时比较超市分类下可用的原有规则和商家专属规则，不把商家整体重分类为“亚马逊”。
- 店内 Apple Pay 仍是店内交易，不因此套用网上零售规则。
- 下单渠道不明且会影响结果时才询问；第三方平台不继承直接向商家购买的奖励。

分类来源边界：[Amex 超市类别页](https://www.americanexpress.com/us/rewards-info/retail.htm)和 `.html` 版本在搜索中能看到 Whole Foods 示例，但本次直接打开均失败。因此没有把其类别完整条款记作“已读正文”。不能把搜索索引内容升级为本次完整核实。现有超市分类可保留为建议或由用户确认，不能声称已保证全部卡的入账类别。

## 四、Costco：受理渠道与奖励分别计算

已读来源：

- [Costco 官方支付方式](https://customerservice.costco.com/app/answers/answer_view/a_id/719/~/what-payment-methods-are-accepted-at-costco%3F)。
- [Citi Costco Anywhere Visa 产品页及 FAQ](https://www.citi.com/credit-cards/costco-anywhere-visa-card)。

美国普通信用卡场景：仓库门店和加油站列 Visa；Costco.com 列 Visa 和 Mastercard。官方另有借记卡及特殊支付工具，本 App 的普通信用卡过滤不能扩大解释到它们。Apple Pay 不改变底层信用卡网络资格；这些规则不推广为其他国家 Costco 的通用规则。

Citi 页面确认该卡在其他 Costco 和 Costco.com 合格购买为 2%。加油是独立规则：Costco 加油 5%、其他合格加油/充电 4%，合用每年 $7,000 上限，之后 1%。本次没有核实该“年”的完整定义，不据此新编自然年或账单年度规则。

实施：`warehouse`、`online`、`gas` 分开；先判断能否支付，再算奖励。不把 Costco 的专属 2% 扩大到所有会员店，不在未知是哪家会员店时宣称所有候选卡都能用。

## 五、Apple：商家与付款方式是两个维度

已读：[Apple 官方 3% 商家说明](https://support.apple.com/en-us/120400)、[Apple 官方购买权益页](https://learn.applecard.apple/3-percent-at-apple)。

确认：Apple 直接购买与指定合作商家的 3% 是不同适用路径；指定合作商家通常要求 Apple Card 配合 Apple Pay。没有商家专属奖励的普通消费，通过 Apple Pay 的 2% 与非 Apple Pay 路径的 1% 需保留，不能把 Apple Pay 当成商家或网上购买。

实施：Apple 自营店和其他零售商销售 Apple 商品不能混同。第一版只处理普通直接购买，不添加分期融资、合作商家特殊活动或未核实的例外规则。已有分期规则不删除、不改成新的保证。

## 六、通用类别与不确定性

[Chase 官方类别 FAQ](https://www.chase.com/personal/credit-cards/rewards-category-faq)已读：奖励取决于商家提交的类别；网上买菜有指定排除项及渠道条件。它不是所有发卡行共用的类别承诺，不能把一家银行的排除项复制成全局规则。

推荐器需要独立表达：商家、国家/地区、门店或网站、下单/付款渠道、卡网络、会员/登记资格、起止日期、上限及当前使用量。缺失条件不能默认满足，也不能用商家字符串相似度冒充金融资格。

## 七、交给实现者的范围

1. 先补 Smartly Checking 和 Insider 基础产品，保留来源、查阅日、缺口；更新稳定 id 清单。个人奖励是历史记录，不改。
2. 用编的数据实现商家匹配与条件评估，首批范围限 Whole Foods、美国 Costco、Apple；未确认的真实规则保持待确认。新来源进入既有按实体去重的核对机制，不重复查同一个页面。
3. 搜索支持中英文别名，默认常用类别和“全部类别”；只在影响推荐时询问渠道/资格。保留原有分类入口，页面不展示内部核对清单。
4. 加入回归用例：Whole Foods 同时比较分类和专属规则、未知 Prime 资格；Costco 门店排除不支持的普通信用卡但线上保留 Mastercard；Apple Pay 不绕过 Costco 网络条件；其他商家不出现 Insider；Apple 商品不等于 Apple 自营购买；结构化上限、日期、激活仍生效。
5. 不把这一份有限证据包写成完整产品核对成功，不伪造历史生效日期。完整正文未读到的继续列缺口。
6. 未知年费不得在列表、累计年费或回报计算里静默当成 0。用户自己明确填写的 0 与“未知”不同，已有记录不改。研究文档与实现一并提交，工作区干净后原定后台任务才会继续。

本文件只含公开产品资料和实现边界，不包含任何人的账户、持有名单或个人奖励。
