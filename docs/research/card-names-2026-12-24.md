# 信用卡名称审计（2026-12-24）

范围为公开目录的 68 个产品，不读取私人卡记录。本轮核对名称，不重新认证整张卡的金融条款；整卡核对状态、金额、权益和历史适用期均未修改。

## 名称的分工

- `name`：官方产品全名或官网正文明确使用的产品名称变体；省略商标符号，统一空白。不把网页 SEO 标题、广告词或所有 Credit Card 后缀强行套成一种格式。
- `short`：列表使用的简洁名称，不要求与官网全名逐字相同。设置选择「官方名称」时，在用且已关联产品的卡使用列表简称／详情全名。
- `Card.name`：用户自己填写或导入的名称，默认优先显示；不因本次目录修订而覆写。已关卡保留当时记录。
- 已发布的全名保留到 `aliases` 或 `formerly`，原有卡 ID 及所有权益 key 不变。旧简称 IHG Traveler 也保留为别名；历史全名继续保留。

## 调整项目

| 产品 ID | 调整前 | 调整后 |
| --- | --- | --- |
| boa-business-customized-cash | Bank of America Business Advantage Customized Cash Rewards Mastercard | Bank of America Business Advantage Customized Cash Rewards Mastercard Credit Card |
| boa-business-unlimited-cash | Bank of America Business Advantage Unlimited Cash Rewards Mastercard | Bank of America Business Advantage Unlimited Cash Rewards Mastercard Credit Card |
| chase-aeroplan | Aeroplan Credit Card | Air Canada Aeroplan Card |
| chase-freedom-flex | Chase Freedom Flex | Chase Freedom Flex Credit Card |
| chase-freedom-unlimited | Chase Freedom Unlimited | Chase Freedom Unlimited Credit Card |
| chase-ihg-traveler | 简称：IHG Traveler | 列表名称：IHG One Rewards Credit Card |
| chase-sapphire-preferred | Chase Sapphire Preferred Card | Chase Sapphire Preferred Credit Card |
| chase-sapphire-reserve | Chase Sapphire Reserve | Chase Sapphire Reserve Credit Card |
| citi-aa-executive | Citi / AAdvantage Executive World Elite Mastercard | Citi / AAdvantage Executive Card |
| discover-it-cash | Discover it Cash Back | Discover it Cash Back Credit Card |
| discover-it-miles | Discover it Miles | Discover it Miles Credit Card |
| wf-active-cash | Wells Fargo Active Cash Card | Wells Fargo Active Cash Credit Card |

9 项全名只是补齐官网 Credit Card 写法，另两项是 Aeroplan 品牌全名和 Citi Executive 不含等级的官方产品标题；IHG 仅调整列表名称。名称批次提交后，按用户后续指定，IHG 列表也使用完整的 IHG One Rewards Credit Card，前一版 IHG One Rewards 简称保留为别名。个人名称、昵称和已关卡历史名称不迁移。

## 重要边界与采用依据

- IHG：Chase 2026-10-01 公告明确将原 Traveler 改名为 IHG One Rewards Credit Card；原目录全名已经更新，本轮只修仍停留在旧名的列表简称。[官方公告](https://media.chase.com/news/ihg-premier-select-card-portfolio-updates)。
- Citi Executive：旧产品 URL 转到 World Legend 页面，页面主标题也使用不含等级的 Citi / AAdvantage Executive Card。本轮采用后者，加入当前完整称谓并保留旧 World Elite 名称，不把现有个人账户默认为已升级等级；卡组织及权益未更改。
- Amex Green：已读 2026-03-31 官方协议，支持现有 American Express Green Card 名称。当前产品入口重定向，Classic Green 称谓只读到官方索引，global.americanexpress.com 原页及旅行页未成功读取，因此维持现名；不能称为当前营销名称已完全确认。
- U.S. Bank Altitude Go：页面标题有简写 Visa Card，正文及 FAQ 仍使用 Visa Signature Card，因此不删原名中的 Signature。
- Capital One、Hilton Business、Marriott Business、United 等页面标题与正文存在 Card／Credit Card、The、发行商前缀等变体；保留正文支持、能准确区分产品的现有写法，不按 SEO 标题批量重命名。
- 下表「正文支持」仅指产品名称，不能外推到奖励、利率、个人资格、历史版本或其他证据缺口。Green 单独列为协议支持、当前营销称谓待查。没有将索引或失败页面当成功正文。

## 全部产品与原始来源

| 产品 ID | 目录全名 | 列表简称 | 名称依据 | 官方原页 |
| --- | --- | --- | --- | --- |
| amex-blue-business-plus | The Blue Business Plus Credit Card from American Express | Blue Business Plus | 官方页面正文支持 | [原页](https://www.americanexpress.com/us/credit-cards/business/business-credit-cards/american-express-blue-business-plus-credit-card-amex/) |
| amex-blue-cash-everyday | Blue Cash Everyday Card from American Express | Blue Cash Everyday | 官方页面正文支持 | [原页](https://www.americanexpress.com/us/credit-cards/card/blue-cash-everyday/) |
| amex-blue-cash-preferred | Blue Cash Preferred Card from American Express | Blue Cash Preferred | 官方页面正文支持 | [原页](https://www.americanexpress.com/us/credit-cards/card/blue-cash-preferred/) |
| amex-business-gold | American Express Business Gold Card | Business Gold | 官方页面正文支持 | [原页](https://www.americanexpress.com/us/credit-cards/business/business-credit-cards/american-express-business-gold-card-amex/) |
| amex-business-platinum | The Business Platinum Card from American Express | Business Platinum | 官方页面正文支持 | [原页](https://www.americanexpress.com/us/credit-cards/business/business-credit-cards/american-express-business-platinum-credit-card-amex/) |
| amex-delta-gold | Delta SkyMiles Gold American Express Card | Delta Gold | 官方页面正文支持 | [原页](https://www.americanexpress.com/us/credit-cards/card/delta-skymiles-gold-american-express-card/) |
| amex-delta-platinum | Delta SkyMiles Platinum American Express Card | Delta Platinum | 官方页面正文支持 | [原页](https://www.americanexpress.com/us/credit-cards/card/delta-skymiles-platinum-american-express-card/) |
| amex-delta-reserve | Delta SkyMiles Reserve American Express Card | Delta Reserve | 官方页面正文支持 | [原页](https://www.americanexpress.com/us/credit-cards/card/delta-skymiles-reserve-american-express-card/) |
| amex-gold | American Express Gold Card | Amex Gold | 官方页面正文支持 | [原页](https://www.americanexpress.com/us/credit-cards/card/gold-card/) |
| amex-green | American Express Green Card | Amex Green | 协议支持；当前营销称谓待查 | [原页](https://www.americanexpress.com/content/dam/amex/en-us/company/legal/cardmember-agreements/public-site-2026-q1-pdf-cmas/grace-period/american-express-green-card-03-31-2026.pdf) |
| amex-hilton-aspire | Hilton Honors American Express Aspire Card | Hilton Aspire | 官方页面正文支持 | [原页](https://www.americanexpress.com/us/credit-cards/card/hilton-honors-aspire/) |
| amex-hilton-business | The Hilton Honors American Express Business Card | Hilton Business | 官方页面正文支持 | [原页](https://www.americanexpress.com/us/credit-cards/business/business-credit-cards/hilton-honors/) |
| amex-hilton-honors | Hilton Honors American Express Card | Hilton Honors | 官方页面正文支持 | [原页](https://www.americanexpress.com/us/credit-cards/card/hilton-honors/) |
| amex-hilton-surpass | Hilton Honors American Express Surpass Card | Hilton Surpass | 官方页面正文支持 | [原页](https://www.americanexpress.com/us/credit-cards/card/hilton-honors-surpass/) |
| amex-marriott-bevy | Marriott Bonvoy Bevy American Express Card | Marriott Bevy | 官方页面正文支持 | [原页](https://www.americanexpress.com/us/credit-cards/card/marriott-bonvoy-bevy/) |
| amex-marriott-brilliant | Marriott Bonvoy Brilliant American Express Card | Marriott Brilliant | 官方页面正文支持 | [原页](https://www.americanexpress.com/us/credit-cards/card/marriott-bonvoy-brilliant/) |
| amex-marriott-business | Marriott Bonvoy Business American Express Card | Marriott Business | 官方页面正文支持 | [原页](https://www.americanexpress.com/us/credit-cards/business/business-credit-cards/amex-marriott-bonvoy-business-credit-card/) |
| amex-platinum | The Platinum Card from American Express | Amex Platinum | 官方页面正文支持 | [原页](https://www.americanexpress.com/us/credit-cards/card/platinum/) |
| apple-card | Apple Card | Apple Card | 官方页面正文支持 | [原页](https://www.apple.com/apple-card/) |
| boa-business-customized-cash | Bank of America Business Advantage Customized Cash Rewards Mastercard Credit Card | Business Customized Cash | 官方页面正文支持 | [原页](https://business.bankofamerica.com/en/credit-cards/business-advantage-customized-cash-rewards) |
| boa-business-unlimited-cash | Bank of America Business Advantage Unlimited Cash Rewards Mastercard Credit Card | Business Unlimited Cash | 官方页面正文支持 | [原页](https://business.bankofamerica.com/en/credit-cards/business-advantage-unlimited-cash-rewards) |
| boa-customized-cash | Bank of America Customized Cash Rewards Credit Card | Customized Cash | 官方页面正文支持 | [原页](https://www.bankofamerica.com/credit-cards/products/cash-back-credit-card/) |
| boa-premium-rewards | Bank of America Premium Rewards Credit Card | Premium Rewards | 官方页面正文支持 | [原页](https://www.bankofamerica.com/credit-cards/products/premium-rewards-credit-card/) |
| boa-premium-rewards-elite | Bank of America Premium Rewards Elite Credit Card | Premium Rewards Elite | 官方页面正文支持 | [原页](https://www.bankofamerica.com/credit-cards/products/premium-rewards-elite-credit-card/) |
| boa-travel-rewards | Bank of America Travel Rewards Credit Card | Travel Rewards | 官方页面正文支持 | [原页](https://www.bankofamerica.com/credit-cards/products/travel-rewards-credit-card/) |
| boa-unlimited-cash | Bank of America Unlimited Cash Rewards Credit Card | Unlimited Cash | 官方页面正文支持 | [原页](https://www.bankofamerica.com/credit-cards/products/unlimited-cash-back-credit-card/) |
| capone-quicksilver | Capital One Quicksilver Cash Rewards Credit Card | Quicksilver | 官方页面正文支持 | [原页](https://www.capitalone.com/credit-cards/quicksilver/) |
| capone-savor | Capital One Savor Cash Rewards Credit Card | Savor | 官方页面正文支持 | [原页](https://www.capitalone.com/credit-cards/savor/) |
| capone-venture | Capital One Venture Rewards Credit Card | Venture | 官方页面正文支持 | [原页](https://www.capitalone.com/credit-cards/venture/) |
| capone-venture-x | Capital One Venture X Rewards Credit Card | Venture X | 官方页面正文支持 | [原页](https://www.capitalone.com/credit-cards/venture-x/) |
| chase-aeroplan | Air Canada Aeroplan Card | Aeroplan | 官方页面正文支持 | [原页](https://creditcards.chase.com/travel-credit-cards/aircanada/aeroplan) |
| chase-amazon-prime | Prime Visa | Prime Visa | 官方页面正文支持 | [原页](https://creditcards.chase.com/cash-back-credit-cards/amazon-prime-rewards) |
| chase-freedom-flex | Chase Freedom Flex Credit Card | Freedom Flex | 官方页面正文支持 | [原页](https://creditcards.chase.com/cash-back-credit-cards/freedom/flex) |
| chase-freedom-unlimited | Chase Freedom Unlimited Credit Card | Freedom Unlimited | 官方页面正文支持 | [原页](https://creditcards.chase.com/cash-back-credit-cards/freedom/unlimited) |
| chase-hyatt | World of Hyatt Credit Card | World of Hyatt | 官方页面正文支持 | [原页](https://creditcards.chase.com/travel-credit-cards/world-of-hyatt-credit-card) |
| chase-ihg-premier | IHG One Rewards Premier Credit Card | IHG Premier | 官方页面正文支持 | [原页](https://creditcards.chase.com/travel-credit-cards/ihg-rewards-club/premier) |
| chase-ihg-traveler | IHG One Rewards Credit Card | IHG One Rewards Credit Card | 官方页面正文支持 | [原页](https://creditcards.chase.com/travel-credit-cards/ihg-rewards-club/one-rewards) |
| chase-ink-cash | Ink Business Cash Credit Card | Ink Cash | 官方页面正文支持 | [原页](https://creditcards.chase.com/business-credit-cards/ink/cash) |
| chase-ink-preferred | Ink Business Preferred Credit Card | Ink Preferred | 官方页面正文支持 | [原页](https://creditcards.chase.com/business-credit-cards/ink/business-preferred) |
| chase-ink-unlimited | Ink Business Unlimited Credit Card | Ink Unlimited | 官方页面正文支持 | [原页](https://creditcards.chase.com/business-credit-cards/ink/unlimited) |
| chase-marriott-bold | Marriott Bonvoy Bold Credit Card | Marriott Bold | 官方页面正文支持 | [原页](https://creditcards.chase.com/travel-credit-cards/marriott-bonvoy/bold) |
| chase-marriott-boundless | Marriott Bonvoy Boundless Credit Card | Marriott Boundless | 官方页面正文支持 | [原页](https://creditcards.chase.com/travel-credit-cards/marriott-bonvoy/boundless) |
| chase-ritz-carlton | The Ritz-Carlton Credit Card | Ritz-Carlton | 官方页面正文支持 | [原页](https://www.chase.com/personal/credit-cards/ritz-carlton-routable) |
| chase-sapphire-preferred | Chase Sapphire Preferred Credit Card | Sapphire Preferred | 官方页面正文支持 | [原页](https://creditcards.chase.com/rewards-credit-cards/sapphire/preferred) |
| chase-sapphire-reserve | Chase Sapphire Reserve Credit Card | Sapphire Reserve | 官方页面正文支持 | [原页](https://creditcards.chase.com/rewards-credit-cards/sapphire/reserve) |
| chase-southwest-plus | Southwest Rapid Rewards Plus Credit Card | Southwest Plus | 官方页面正文支持 | [原页](https://creditcards.chase.com/travel-credit-cards/southwest/plus) |
| chase-southwest-priority | Southwest Rapid Rewards Priority Credit Card | Southwest Priority | 官方页面正文支持 | [原页](https://creditcards.chase.com/travel-credit-cards/southwest/priority) |
| chase-united-explorer | United Explorer Card | United Explorer | 官方页面正文支持 | [原页](https://creditcards.chase.com/travel-credit-cards/united/united-explorer) |
| chase-united-quest | United Quest Card | United Quest | 官方页面正文支持 | [原页](https://creditcards.chase.com/travel-credit-cards/united/united-quest) |
| citi-aa-executive | Citi / AAdvantage Executive Card | AAdvantage Executive | 官方页面正文支持 | [原页](https://www.citi.com/credit-cards/citi-aadvantage-executive-credit-card)；[实际读到的页面](https://www.citi.com/credit-cards/citi-aadvantage-executive-world-legend-mastercard) |
| citi-aa-platinum | Citi / AAdvantage Platinum Select World Elite Mastercard | AAdvantage Platinum Select | 官方页面正文支持 | [原页](https://www.citi.com/credit-cards/citi-aadvantage-platinum-select-world-elite-mastercard) |
| citi-costco | Costco Anywhere Visa Card by Citi | Costco Anywhere Visa | 官方页面正文支持 | [原页](https://www.citi.com/credit-cards/citi-costco-anywhere-visa-credit-card)；[实际读到的页面](https://www.citi.com/credit-cards/costco-anywhere-visa-card) |
| citi-custom-cash | Citi Custom Cash Card | Custom Cash | 官方页面正文支持 | [原页](https://www.citi.com/credit-cards/citi-custom-cash-credit-card) |
| citi-double-cash | Citi Double Cash Card | Double Cash | 官方页面正文支持 | [原页](https://www.citi.com/credit-cards/citi-double-cash-credit-card) |
| citi-macys-amex | Macy's American Express Card | Macy's Amex | 官方页面正文支持 | [原页](https://www.macys.com/p/credit-service/benefits/) |
| citi-strata-elite | Citi Strata Elite Card | Strata Elite | 官方页面正文支持 | [原页](https://www.citi.com/credit-cards/citi-strata-elite-credit-card) |
| citi-strata-premier | Citi Strata Premier Card | Strata Premier | 官方页面正文支持 | [原页](https://www.citi.com/credit-cards/citi-strata-premier-credit-card) |
| discover-it-cash | Discover it Cash Back Credit Card | Discover it | 官方页面正文支持 | [原页](https://www.discover.com/credit-cards/cash-back/it-card.html)；[实际读到的页面](https://www.discover.com/credit-cards/cash-back/it-card/) |
| discover-it-miles | Discover it Miles Credit Card | Discover it Miles | 官方页面正文支持 | [原页](https://www.discover.com/credit-cards/travel/) |
| micro-center-insider | Micro Center Insider Credit Card | Micro Center Insider | 官方支持页正文支持 | [原页](https://microcenter.zendesk.com/hc/en-us/articles/24427437651351-What-forms-of-payment-can-I-use) |
| usbank-altitude-connect | U.S. Bank Altitude Connect Visa Signature Card | Altitude Connect | 官方页面正文支持 | [原页](https://www.usbank.com/credit-cards/altitude-connect-visa-signature-credit-card.html) |
| usbank-altitude-go | U.S. Bank Altitude Go Visa Signature Card | Altitude Go | 官方页面正文支持 | [原页](https://www.usbank.com/credit-cards/altitude-go-visa-signature-credit-card.html) |
| usbank-altitude-reserve | U.S. Bank Altitude Reserve Visa Infinite Card | Altitude Reserve | 官方计划规则正文支持 | [原页](https://rewards.usbank.com/benefits/card/AltitudeReserveBenefits/program-rules) |
| usbank-cash-plus | U.S. Bank Cash+ Visa Signature Card | Cash+ | 官方页面正文支持 | [原页](https://www.usbank.com/credit-cards/cash-plus-visa-signature-credit-card.html) |
| usbank-smartly | U.S. Bank Smartly Visa Signature Card | Smartly | 官方页面正文支持 | [原页](https://www.usbank.com/credit-cards/bank-smartly-visa-signature-credit-card.html) |
| wf-active-cash | Wells Fargo Active Cash Credit Card | Active Cash | 官方页面正文支持 | [原页](https://creditcards.wellsfargo.com/active-cash-credit-card/)；[实际读到的页面](https://creditcards.wellsfargo.com/active-cash-credit-card/?sub_channel=WEB&vendor_code=WF) |
| wf-autograph | Wells Fargo Autograph Card | Autograph | 官方页面正文支持 | [原页](https://creditcards.wellsfargo.com/autograph-visa-credit-card/)；[实际读到的页面](https://creditcards.wellsfargo.com/autograph-visa-credit-card/?sub_channel=WEB&vendor_code=WF) |
| wf-autograph-journey | Wells Fargo Autograph Journey Visa Card | Autograph Journey | 官方页面正文支持 | [原页](https://creditcards.wellsfargo.com/autograph-journey-visa-credit-card/)；[实际读到的页面](https://creditcards.wellsfargo.com/autograph-journey-visa-credit-card/?sub_channel=WEB&vendor_code=WF) |

## 验证

与 HEAD 的公开目录逐产品结构对比：除 name、short、aliases、formerly、sources 外所有字段完全相同；68 个产品均有来源记录。既有名称识别、目录兼容及三语测试验证旧名仍可识别。最终全套结果及本机收尾要求见 [收尾说明](../CLAUDE_FINISH_CARD_NAMES_2026-12-24.md)。
