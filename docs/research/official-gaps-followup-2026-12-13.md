# 官网缺口续查：2026-12-13

本轮直接研究 6 个公开实体：BCE、Amex MR、Marriott、Wells Fargo Rewards、Apple Savings、Michaels。4 个实体有资料修正，另 2 个复查后仍受阻；**0 完整成功、6 部分、0 失败**。部分实体之间有共用证据，不把一项条款核实当整张卡或整个计划核实。未启动模型 CLI 或金融自动核查，未变更预算、排班进度或私人数据。

## 已修正

### BCE：Home Chef 与 Disney

- [BCE 正式福利条款](https://global.americanexpress.com/card-benefits/terms/blue-cash-everyday)的公开搜索索引返回完整相关段落；直接打开该页面失败，匿名原始 HTML 只含应用外壳，不能声称已从原始 HTML 读到正文。[官方福利总览](https://global.americanexpress.com/card-benefits/view-all/blue-cash-everyday)的索引亦显示两项福利。
- [Home Chef 官方合作页](https://www.homechef.com/blue-cash-everyday)完整正文可读，与 Amex 一致确认每月 $15 为整个账户共享，主卡与附属卡合格交易都可触发。补登记、指定订阅入口、厨具／单买餐盒／礼品卡排除、配送地域、自动续订及商家处理月份。两处源码都保留出处；未推断历史生效日。
- Disney 当前为合格 Disney+、Hulu、ESPN 直接订阅（含套餐），每月最多 $7；原来仅写 Bundle 过窄。补账户共享、年付仅购买当月抵扣一次、第三方代扣等排除。原 `disney`、`homeChef` key、金额和个人使用记录均保留。
- 整卡其他权益和历史条款仍未全部核实，继续 partial。

### Amex MR 与 Marriott 转入

- [美国转点页面](https://global.americanexpress.com/rewards/transfer)公开索引列出 21 项；直接打开仅返回外壳。逐项按该报价对照现有表：补 Qatar、Leaders Club、Fanatics，当前公开表未列 Etihad，因此从当前伙伴表移除；不编造退出日期。
- Cathay 从旧资料的 1:1 改为 5:4；[官方调整公告](https://www.americanexpress.com/content/dam/amex/us/rewards/membership-rewards/mr-updates-final-december-2025-v2.pdf)明确生效日为 2026-03-01。Emirates、JetBlue 仍为 5:4；Leaders Club 为 4:1；Fanatics 按页面单位写 1,000 MR 换 10 FanCash，不当作现金美元。
- [2026 年 11 月美国 MR 完整条款](https://www.americanexpress.com/content/dam/amex/us/rewards/membership-rewards/mr-terms-conditions-november-2026.pdf)全文可读。补合格产品限制、同名／发卡满 90 天的附属卡账户、通常最低及整数要求（有伙伴例外）、48–72 小时并可能延迟、不可逆。关闭最后一张 MR 卡必定丢点的旧说法改为按最后关联产品及例外判断，避免漏掉合格支票产品。
- Marriott 1:1 转入报价与一般转点限制已补，不再笼统写美国 Amex 完整条款未取得；Marriott 其他兑换路线、个别伙伴具体上下限仍未全部核实。
- [Amex 航空介绍文章](https://www.americanexpress.com/en-us/credit-cards/credit-intel/transfer-amex-points-to-airline-partners/)索引将 Iberia 写为 1:0.8，而转点页面为 1:1。资料沿用当前转点报价，同时给伙伴表加待确认提示；不将这处冲突标为成功。MR 其他兑换价格、Schwab 限制及 FanCash 使用限制仍留缺口。

### Wells Fargo：取得公开完整协议

[Rewards 总览](https://www.wellsfargo.com/rewards/)链接到[公开条款页](https://consumercard.wellsfargorewards.com/#/tnc)。普通网页读取器只得到启用 JavaScript 的提示；本轮进一步只读获取其公开静态脚本 `main-S66GQL62.js`，定位匿名条款内容请求，未请求账户 Profile、登录、奖励余额或任何带身份信息的接口。

可复现的匿名内容读取方式：向同域 `/Sonar/GetSonar` 提交公开页面自己使用的 JSON，`GuestType: IM`、`TouchPoint: MNTP`、`ExternalData: <MN_LANG></MN_LANG>`、`GetAllMessages: true`、`LoginCount: 0`，其他身份字段为空。读取 `Location` 为 `TNCGC`、`TNC`、`TNC01`、`TNCG` 的公开内容。此 POST 只取公开内容，没有账户、购物或奖励兑换操作，无 cookie、令牌或用户标识。

- `TNCGCZN01.TC001`：一般协议，生效日期 on or after 2026-11-13。
- `TNCZN01.C0034`：Autograph 附录；`TNC01ZN01.C0034` 明确对应 Autograph，不拿别卡附录代替。
- `TNCGZN01`：公开协议目录，区分 2026-07-08 前后旅行条款。

已补：Autograph 在线转点最低 1 点、同名伙伴账户、立即扣点、最多等 72 小时、不可逆；开放卡账户期间不过期及关卡例外边界；AU 仅能通过获准的 Pay with Rewards 功能兑换。抵扣已购消费须账户至少 100 点、单笔至少 $1、全额抵扣、5–7 工作日入账、不能代替还款。旅行兑换须网银登记邮箱，税费可能另收。

协议没有支持原资料中 ATM 按 $20 提取的肯定句，也没有统一现金／旅行／礼品卡每点 1¢ 的固定报价。移除无依据的肯定句并标明 ATM 是否仍可用、现金报价待确认，未把页面没列 ATM 推断成已停用。完整当前伙伴列表／部分个别比例仍有缺口，继续 partial。

## 仍未能裁定

| 项目 | 本轮复查结果及下次所需证据 |
| --- | --- |
| Apple Savings | [benefits](https://learn.applecard.apple/benefits)仍为 3.50%；[Savings](https://learn.applecard.apple/savings)为 3.75%，脚注标 2026-12-16，晚于本轮研究日。不能把未来日期的数当成当前利率，保留冲突及暂停跟随。需同一时点一致的官方利率披露。 |
| Michaels 美国门店 | [门店 FAQ](https://www.michaels.com/customer-care/misc-faq-questions/in-store-faq)仍只返回外壳。网站条款、MakerPlace、加拿大网站、Affirm 虚拟卡及第三方报道都不能证明美国门店普通信用卡受理。需美国门店官方受理说明，或客服明确书面答复；本轮未发消息。 |
| 其余历史日期、保障及地区 | 延续 [12-12 逐项清单](official-gaps-followup-2026-12-12.md)，本轮未补到新证据的项目不刷新成成功，也不把未重读的项目计为本轮处理。 |

## 验证与交接

数据格式、稳定 key、三语言、核对清单及福利显示沿用现有测试验证，没有为本轮真实商家或伙伴结论写死回归断言。最终测试结果见 CATALOG_LOG 顶部。checks 仅经 `tools/catalog-checks.mjs apply` 写入，6 项均 partial，旧的完整成功日期不推进。Claude 审阅时把核对清单里只见于搜索索引、原页没打开的项目改成待确认（资料不动），Autograph 附录条款只留在 Autograph 这张卡上，见 CATALOG_LOG 顶部。

启动时 HEAD 与本地 `origin/main` 同为 c7db05c。只读 status 显示后台空闲，最近一次仍是 12-12 09:23 旧流程退出码 6，12-13 尚未运行；不能宣称新独立副本流程已经通过真实运行。没有为验证而启动核查。该新流程允许开发目录继续修改，待合并成果另行保留。
