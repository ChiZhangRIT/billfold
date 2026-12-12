# 现有缺口补查与实际修改（2026-12-11，洛杉矶时间）

本轮读取公开官网和其公开页面内容；不登录、不使用账户记录或令牌、不调用金融核对 CLI。网页提取服务返回空白后，直接读取官网 HTML；只解析文本或公开页面数据，没有执行下载的 JavaScript。

## Amex 类别：正文已经读取

来源：[现行零售类别页](https://www.americanexpress.com/us/rewards-info/retail.htm)。本轮原始 HTML 返回完整类别说明，和此前提取服务打不开的结果不同。

- 超市示例点名 Whole Foods，排除 Target 等大卖场；在 Whole Foods 添加八张已有超市奖励 Amex 卡的 `named` 依据，不改倍数、上限。
- 网上零售指向消费者出售实物商品的美国零售商，须线上付款且商家按互联网交易报送；服务、超市、加油、汽车经销商、到店付款、第三方先买后付不适用。
- 只对 BCE 按上述定义，为 apple.com、homedepot.com、Target、Michaels 普通商品添加 `derived` 路径，不套用到别家银行或所有 Amex 卡；BCE 原 3% 和 $6,000 上限未变。Apple 数字服务不按网购计算，Costco.com 的 Amex 仍先因受理限制排除。

## Gold 的两次公告：日期缺口已部分补齐

2024 来源：[官方公告](https://www.americanexpress.com/en-us/newsroom/articles/products-and-services/american-express--updates-u-s--consumer-gold-card-with-new-benef.html)。网页是 JavaScript 空壳，但它同站公开的 [页面内容 JSON](https://www.americanexpress.com/en-us/newsroom/articles/products-and-services/american-express--updates-u-s--consumer-gold-card-with-new-benef.model.json) 返回完整公告正文；不是只看搜索摘要。

- 2024-07-25 推出 Resy 每半年 $50、Dunkin’ 每月 $7；两项补 `from`，不让更早的期按这些新增福利出现。
- Five Guys 从同日加入餐饮额度，补进说明；没有据此推断旧商家的退出日期。

2026 来源：[官方 60 周年公告](https://www.americanexpress.com/en-us/newsroom/products-services/us-consumer-american-express-gold-card-introduces-new-and-enh/)，直接读取 HTML 正文成功。

- 2026-04-30 新增预付酒店 5x、Hertz Five Star，以及餐饮额度中的 Buffalo Wild Wings、Wonder。卡片说明补日期，酒店只指 Amex Travel 预付酒店，不扩大到所有旅行；现有 earn 模型没有日期版本字段，不能声称已新增历史倍数计算。
- 公告的周年限时活动已有截止日；没有把已结束的定向活动当成当前人人可用的持续额度。
- 旧商家退出日、完整付款排除项、其他旅行倍数、整卡完整清单仍未完成，Gold 保持 partial。

## Michaels 网站付款方式：读取到公开结账说明

来源：[Michaels 美国站结账页面](https://www.michaels.com/checkout)。未创建购物车、未加入商品、未登录、未下单。公开返回的 `__NEXT_DATA__` 标识页面 `/checkout`、locale `en_US`；`props.pageProps.custome.languages` 的填卡帮助文字列 Visa、Mastercard、American Express、Discover。这是官网公开页面文案，不是实际付款测试。

只将该证据用于 **Michaels.com 在线付款**，不推广到门店或普通卡 Apple Pay。门店目前可搜索、可看来源，但 `none: true` 暂不排名，避免漏写 `accept` 后被当成所有卡已受理。网上普通商品可按已写明的网购路径比较；第三方、装裱、课程、礼品卡、分期独立排除。完整证据及 Cash+ 的 Target 冲突见 [Target/Michaels 研究](target-michaels-evidence-2026-12-11.md)。

## Citi Costco：不再把整项写成没读到页面

来源：[Citi 官方产品页](https://www.citi.com/credit-cards/citi-costco-anywhere-visa-credit-card)，原始 HTML 正文读到当前奖励类别、共用 $7,000 上限、年费资格、返现券及保障摘要。当前数据的 5% / 4% / 3% / 2% / 1% 不变。

此前「会员失效可转其他卡」未经确认的替代方案从肯定式用卡提示移到待确认说法；没有删除这个问题。上限过渡安排和会员失效转卡选项仍有缺口，记录从 failed 改为 partial，并非整卡核实成功；未改过渡日期或最近完整成功日期。

## 仍未解决，不能猜

- Home Depot 客服页直接读取返回错误页面；收卡、Apple Pay 仍未确认。
- Amex HYSA 直接读取可确认产品、提供银行及浮动利率，但没有具体 APY，不根据「全国平均的若干倍」倒推。
- Wells Fargo Rewards 公开页没有完整兑换比例和伙伴表；BoA Travel Rewards 产品页没有完整兑换协议。没有把重新打开页面算作缺口已消失，也没有推进这些未解决项目的检查日期。
- Apple Savings 的日期／利率冲突、BoA 系列及地区利率、其他积分伙伴和历史日期仍见交接。尚未全库完成。

本轮 8 项均 partial：Gold、BCE、Citi Costco、Whole Foods、Apple、Home Depot、Target、Michaels。检查记录由 `/tmp/billfold-checks-20261211-manual-merchant-gaps.json` 经 catalog-checks apply 写入。加上前批 18 项，本次会话手动处理共 26 项（9 完整成功、17 部分、0 失败）；这些是核对实体数，不是改动字段数或 CLI 调用数。

验证：相关 71 项全部通过，完整测试 879 项中 877 通过、同两项 launcher 书签测试失败；发布清单已生成 billfold-v102。窄屏截图尝试因 WebKit 沙盒扩展拒绝、30 秒超时未完成，未称视觉验收通过。仍未提交、未 push；这批实际实现已加入 Claude 的本机收尾交接。
