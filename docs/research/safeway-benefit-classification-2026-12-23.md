# 2026-12-23：Safeway、Boundless DoorDash 与福利分类

范围：匿名读取公开官网、检查目录及追踪实现。只新增 Safeway、清理 Boundless 已重复的优惠说明及对应清单引用；不改用户数据、不猜个人资格、不读取银行／酒店／DoorDash 账户或令牌，没有启动自动金融核查、修改预算或日程。下述分类和开卡奖励券的关联是产品建议，本轮未重做界面，也未把建议全部实现。

## 已应用：Safeway

来源：

- [Safeway 购物 FAQ](https://www.safeway.com/faq/online-shopping.html)：门店与网上收 Visa、Mastercard、American Express、Discover 和 Apple Pay；官网／App 自取、配送与第三方下单分别说明。
- [Chase 类别规则](https://www.chase.com/personal/credit-cards/rewards-category-faq)：超市和在线超市的定义，超市加油站不归超市；在线超市排除药房、礼品卡等。
- [Preferred 在线超市说明](https://www.chase.com/personal/credit-cards/education/rewards-benefits/sapphire-preferred-online-grocery-benefit)：网上付款的食品配送／自取按商户分类判断，不保证某个商户代码。
- [Amex 零售类别](https://www.americanexpress.com/us/rewards-info/retail.htm)：正文匿名下载成功，确认超市一般定义、示例名单不完整及网上买菜与网上零售的区分；本轮正文没有点名 Safeway，未伪称点名。

实现：稳定 key `safeway`，中文／英文别名可搜索。`store` 与 `online` 收录普通买菜，建议类别为 groceries、`catSure: false`，以实际商户分类为准。网上付款的自取／配送给 Preferred 一个 derived 的 onlineGrocery 路径，不全局假定所有卡都有网上零售加成；BCE 没有被额外套用 online-retail。第三方、加油、药房／礼品卡单列，尚未核实的交易暂不比较。

本轮未取得 BoA 类别原页（返回 404），未据旧链接给 Safeway 增加 BoA 的确定网购路径。加油站完整受理和各发卡行分类也未完成。新实体清单及正式结果为 partial，不能称 Safeway 全部核实成功。原始 Amex／Safeway HTML 只留 `/tmp/billfold-20261223/`，未将网页全文复制进公开仓库；下载指纹见 [来源索引](safeway-sources-2026-12-23.json)。

## 已核实及去重：Boundless DoorDash

[Boundless 官方产品页](https://creditcards.chase.com/travel-credit-cards/marriott-bonvoy/boundless) Offer Details 及 [Chase 联名卡专项条款](https://www.chase.com/digital/resources/terms-of-use/cobrand-doordash) 明确：合格首次激活 DashPass 日期在 2025-02-01–2026-08-31，每季一笔 $10 非餐厅优惠；2026-09-01–2027-12-31，每月一笔 $10；需保持会员、结账使用登记卡并选优惠。优惠与持卡本身不是同一状态；不登录或推断某个账户已激活。免费会员期后可付费续订，不能把会员免费期当成折扣的无条件永久有效期。

[DoorDash 官方帮助](https://help.doordash.com/en-us/consumers/article/chase-partnership) 还说明一份 DoorDash 账户同时只能关联一份 DashPass／一组优惠；绑定别的 Chase 卡时不会因另持 Boundless 自动叠加。实际激活与哪档优惠须在 Manage DashPass／结账优惠钱包核对；本轮不操作账户、不取消或切换已有会员。

目录早已含可追踪 `doordash`（季）和 `doordashMonthly`（月），需要确认资格且互斥。Boundless 的 perks 里又有一段相同优惠，造成“只是说明还是可以追踪”的混淆。本轮移除这段重复说明，保留免费 DashPass 会员说明和原有两个福利 key、用量、资格设置；清单 `perk:6` 起的引用相应前移，原重复事实改指向追踪项目。季度优惠更早历史起日、其余房券历史日期、完整保险缺口没有删，也没有把整卡标成成功。

## 分类建议（尚未实施）

建议保留“福利”总入口，在其中按使用任务展示：

1. **可用额度／优惠**：有金额、次数和有效期，记录用了多少、剩多少、何时重置。DoorDash 月／季优惠属于这里，资格未确认时单独说明，不默认可用。
2. **消费进度／待到账**：如每 $5,000 合格净消费获得 1 个 Elite Night Credit，应能记录消费累计、预计获得和实际到账。它是会籍定级房晚，不是免费住宿券。当前官方条款没有在该段明确年度清零方式，不能因为同一句还有“每年 15 晚”就套自然年重置；也不能编造实际剩余消费。每年赠送的 15 个资格晚数可选记录是否到账，不显示成 15 晚可兑住宿。
3. **已获得的券**：不论来自开卡奖励、周年或消费达标，一张一条，有来源、实际签发日／到期日及可用、预订、已用等状态。开卡奖励免费房晚在到账后仍有待使用价值，应该进入这里；它是一次发放，不按年自动再生，也不因“奖励已到账”就标成房券已使用。积分与房券分开，保留奖励来源，避免重复计入回报。未明确的日期留空，以实际券面为准。

“其他权益”建议仅保留会籍、保障、礼宾及无外币手续费等无需记用量的说明，并可改名“会籍与保障”。银卡会籍也有实际待遇，只是通常不需要扣减余额；是否追踪应看能否记领取、使用、消费或到期，而不是按“有价值／没价值”划分。

现有自定义福利支持按张数、一次性、一张张记券和单独到期日，可先手动记录来自个人奖励的券；无需把这类个人开卡 offer 写进 Hilton Honors 公共产品目录。自动从开卡奖励关联建券、消费达标进度及预订状态展示仍需单独设计和实现，不能说本轮已做完。

## 验证与本机收尾

发布准备为 billfold-v153。目录、覆盖清单、商家搜索／分类／研究边界、卡片页、三语及发布准备等 128 项相关测试全部通过，0 失败、0 跳过；另用内存中的编造持卡记录验证：Safeway.com 搜索直达网上买法，Preferred 用 onlineGrocery 推导，BCE 仍用 groceries 而非网上零售，第三方买法不参与排名，Boundless 两个 DoorDash 稳定 key 和清单引用保留。没有跑完整应用套件或真实 launcher／书签测试。

当前环境 Git 目录只读，未提交、未 push。Claude 本机收尾只应用本轮 Safeway 和 DoorDash 去重；保留其他进行中的修改，核对 diff 后运行 `node scripts/prepare-release.mjs`、`node --test tests/*.test.mjs` 及 `node --test tests/launcher.test.mjs`，通过后本地提交、不 push／发布。不读取私人数据、不启动金融核查、不改预算日程；不要把本文件的分类建议或个人奖励例子误当成已经批准实施的新功能，也不将个人券资料写进公开目录。
