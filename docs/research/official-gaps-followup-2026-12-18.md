# 2026-12-18：Claude 本机收尾（逐缺口暂停审阅、Amex 指南补证、历史包结论）

按 [收尾任务](../CLAUDE_FINISH_2026-12-17.md) 执行。只读匿名访问公开官方网页，没有登录、没有读取私人数据、没有启动后台金融核查，没有改日程、预算或进度文件。证据文件与校验值见 [证据索引](public-evidence-2026-12-18.json)，写入的核对结果见 [manual-results-2026-12-18.json](manual-results-2026-12-18.json)：4 张卡，0 完整、4 部分、0 失败，保留本轮没有解决的原有待确认。

**本机网络边界**：沙盒只放行 www.americanexpress.com。Chase、Business Wire、Delta、U.S. Bank、q4cdn、go.amex 都连不上（curl 000，WebFetch 代理拒绝）。这是本机读取失败，不是官方未公开，下面受它影响的项目都按普通待查处理，不登记长期暂停。

## 一、逐缺口暂停机制：审阅通过，补了清单绑定

两种执行模式都带暂停规则；写入时暂停项一定留在 open，`ok` 降成 `partial`、`failed` 不升级、最近成功日不推进；配置有错直接报错（不当成没有暂停）；助手的改动白名单不含 `tools/`；解除要有日期、公开网址和说明，解除前的运行照旧受保护；status 只列持有范围里用到的暂停项并说明「后台使用已提交版本」。日程、预算、计数、独立工作区规则没有变。端到端测试只在临时仓库用假助手。

修正：11 条暂停项中有 7 条没绑定核对清单的具体事实，自动批次删掉或确认相关项目时拦不住。现在 6 条已绑定：Aspire CLEAR 调额日、IHG 旧户年费通知（清单原有对应项）；U.S. Bank 个人报价（原清单项把个人报价与其他卡计划、转点伙伴混在一起，先拆成两项，只绑定个人报价，不拦正常核查）；BCE、Hilton Honors、Aspire 的 2020-10-01 前保障版本（新加未确认项）。Platinum 的 CLEAR 调额日因为这个实体还没有核对清单，暂不能绑定，只靠写入时保留 open。新增结构测试：实体有核对清单的暂停项必须绑定至少一项。

## 二、各历史包的结论

### 1. Altitude Reserve：审阅通过，未改

$325 按开户日持卡年度、账户共用、当前限 Travel Center，key、金额和历史用量不变；GE 当前 $120，没有编造 `from`，也没有把旧 $100 写成已核实的历史版本；门户 10X（酒店、租车）与 5X（机票）分开；钱包加倍是每个账单周期，只写在提示里，没有做成按自然月的结构化上限。旧用途切换日仍是暂停项。U.S. Bank 网站本机连不上，本轮没有重读原页。

### 2. Business Gold：已应用

依据：[2026 年 11 月 MR 条款](https://www.americanexpress.com/content/dam/amex/us/rewards/membership-rewards/mr-terms-conditions-november-2026.pdf)（Business Gold Card 一行，p.16）和[产品页](https://www.americanexpress.com/us/credit-cards/business/business-credit-cards/american-express-business-gold-card-amex/65156/)原始 HTML。

- 4X 六类的 `phone` 改为 `cellPhone`：官方只算「direct from a wireless telephone service provider」的手机月费，`phone` 会连带网费和有线电视。补回餐厅「含外带、外送」。
- 2027-02-17 起广告只算直接向 Meta、Google、Amazon、Microsoft、GoDaddy、Yelp 购买的线上和串流广告，手机月费只限 Verizon 等 11 家：现行规则写 `until: 2027-02-16`，新规则写 `from: 2027-02-17`，不提前改现行。
- 补每个自然年 $150 的 Squarespace 额度（只列权益，起日待确认，不生成过去的年度）。
- 旧版 25% Pay with Points 航空返还：产品页正文、兑换组件和 MR 条款都没有，只出现在页内一份过时的 A/B 测试数据里，从「权益」挪到提示，写明现行资料不再列出。
- FedEx「through 10/01/2026」只出现在同页内嵌的旧组件数据里，渲染出的正文只列 UPS.com；资料写法不变，补准出处。
- 仍待确认（普通待查，不是暂停）：UPS.com、ChatGPT Business、Squarespace 的起日（产品页与 MR 条款没有；动态条款接口匿名请求 403）；旧版航空返还的终止日。2023-10-03 与 2024-02-01 两个日期来自 q4cdn 上的公告 PDF，本机连不上、没有重读，沿用 12-17 的下载记录。官网另列的手机、延误、购物、延保、行李、租车保障尚未写进资料，清单仍记未确认。

### 3. Sapphire Reserve 两批历史版本：本机取不到原文，未改

批次日期已由 12-17 读到原文（新申请 2025-06-23，此前申请者新福利 2025-10-26，旧积分安排至 2027-10-26），但仓库里没有逐项记录哪些福利属于这次改版，本机又连不上 [Chase 公告](https://media.chase.com/news/the-most-rewarding-cards-are-here)。不凭记忆或转载补版本。恢复条件：从能访问 media.chase.com 的环境读原文，逐项确认 `edit`、`selectHotel`、`dining`、`stubhub`、`lyft`、`peloton`、`doordash`、`doordashRetail`、`ge` 哪些是新增、哪些是调额，以及旧户年费 $795 的生效方式；然后按「新申请 2025-06-23 起（cohort）／此前申请者 2025-10-26 起」写两批版本，或把原文另存进 `docs/research` 再编码。

### 4. Delta Gold／Platinum／Reserve 2024：本机取不到原文，未改

[发布页](https://www.businesswire.com/news/home/20240201716869/en/)与[附表](https://mms.businesswire.com/media/20240201716869/en/2017151/1/Delta_SkyMiles_American_Express_Card_Updates.pdf?download=1)本机连不上，Amex 新闻站的同一篇文章地址查不出（旧地址都跳回新闻站首页）。恢复条件：读到原文后核实「福利当日起、旧户年费下一次续费且不早于 2024-05-01」，再给 `stays`（三张卡）、`resy`、`rideshare`（Platinum、Reserve）补起日，并为三张卡的年费写旧户 `fees` 历史；不同卡、年费日期不互套。

### 5. Platinum 2021：本机取不到原文，未改

[发布页](https://www.businesswire.com/news/home/20210701005486/en/)本机连不上。`hotel`、`digital` 保持 `prior`（以前有旧版、条款未核实）。恢复条件：读到原文，确认 2021-07-01 的 $200 年度酒店与 $20 月度数字娱乐规则和适用范围后，才补同 key 的旧版本；不把最初的商家名单套到整个 2021–2025。

### 6. 保障：三张卡按各自指南已应用

产品与指南的对应取自各保障列表页链接的卡名（aria-label），没有拿同系列别的卡或购物指南代替。

| 卡 | 已写入 | 官方列表未列（资料本来也没写） | 仍缺 |
| --- | --- | --- | --- |
| BCE | 租车 371-396（$50,000／份租约、30 天、次要）；Global Assist（GA 指南，资料原先漏写）；购物保障单独一条 | 行程取消、行李、退货；产品页也没有延误、手机保险 | 2020-10-01 前版本（暂停） |
| Hilton Honors | 租车 371-396；Global Assist 补「90 天内出发」 | 行程取消、行李、退货；产品页也没有延误、手机保险 | Venue 餐饮回赠日期与条件、Destination Family；2020-10-01 前版本（暂停） |
| Aspire | 租车 371-397（$75,000，另含意外伤残、意外受伤、车内物品）；Premium Global Assist（医疗转运限 PGA 判断需要并安排时免费）；行李 311-329；行程取消 TCI（各 $10,000／次、$20,000／12 个月）；退货 RP（90 天、$300／件、$1,000／账户／自然年）；延误与手机保险按产品页摘要写数字 | — | 延误、手机保险的完整指南（列表页 404，短链接跳 go.amex 连不上：普通待查）；2020-10-01 前版本（暂停） |

列表页写明「卡没列在页上请致电确认」，所以「未列」只表示公开资料没列，不等于发卡行确认没有；资料不写这几项，和公开资料一致。指南正文多数没印日期，只记文件名表单号，不把 PDF 修改日当政策生效日。

### Iberia

没有新的正式证据，保留转点页 1:1 参考值、冲突提示和暂停配置，没有重复打开同两页。

## 三、验证

结果见 CATALOG_LOG 顶部：发布准备、本机完整测试、两项 launcher／书签测试，以及 390px 三种语言的编造数据验收。
