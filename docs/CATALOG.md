# 内置的信用卡资料（`src/data/`）和怎么更新

钱夹自带一份信用卡资料：每张卡的年费、福利（额度多少、多久重置）、怎么攒点、点数怎么花。用户的卡连上资料库里的一张（`cards.product`），福利追踪、「用哪张卡」、卡片页的「怎么攒点 / 怎么花点」都从这里来。
信用卡的福利经常改：**这份资料要定期联网核对**（见最后「定期核对」）。

## 文件

| 文件 | 内容 |
| --- | --- |
| `src/data/l.js` | `L(en, zhHans, zhHantTW)`：三种语言的一段字 |
| `src/data/issuers.js` | `ISSUERS`：发卡行（名字、颜色、申卡规则） |
| `src/data/programs.js` | `PROGRAMS`：积分 / 返现（默认每点值多少美分、怎么花、转点伙伴） |
| `src/data/categories.js` | `CATEGORIES`：「用哪张卡」的消费类别和上下级（显示的字在 `src/strings/earn.js` 的 `cat.<key>`） |
| `src/data/cards-amex.js`、`cards-chase.js`、`cards-citi-capone.js`、`cards-other.js` | `CARDS`：一张一条（other 是 Bank of America、Wells Fargo、U.S. Bank、Discover、Apple 和别的发卡行） |
| `src/data/deposits.js` | `DEPOSITS`：公开的存款产品（官方名称、品牌、银行、类型、官方参考 APY），银行账户自己选连哪个 |
| `src/data/catalog.js` | 合起来：`CARDS`（全部）、`ISSUERS`、`PROGRAMS`、`CATEGORIES`、`COVERAGE`、`DEPOSITS`、`CATALOG_VERSION`（资料最后一次改的日期） |
| `src/data/checks.js` | `CHECKS`：每张卡最近一次联网核对的结果（`tools/catalog-checks.mjs apply` 写，不手改） |
| `src/data/coverage.js` | `COVERAGE`：核对清单——官方完整清单的每一项和本地资料的对应关系（见「定期核对」的「核对清单」） |

查资料一律经过 `src/core/catalog.js`（`product(id)`、`text(l, lang)`、`productBenefits`……），页面不直接读 `src/data/`。

## 三种语言

资料里给人看的字都写成 `L('English', '简体', '繁體（台灣用語）')`。繁体照台湾的说法写（點數、現金回饋、飯店、額度、年費、停卡……），不要写成「繁体字 + 大陆用词」；开卡奖励写「首刷禮」，品牌那一级的发卡行写「發卡機構」（法律上的发卡银行才写「發卡銀行」），信用卡关掉写「停卡」（银行账户是「銷戶」），和界面文案一样；资料里所有繁体（连核对记录、存款、商家）不写「開卡獎勵」「發卡行」「關戶」（`tests/catalog.test.mjs` 查）。
卡名、发卡行、积分计划的官方英文名是专有名词，直接写字符串（三种语言一样）。

## 一张卡

```js
{
  id: 'amex-marriott-brilliant',   // 固定，永远不改、不删、不复用（用户的卡记着它）
  issuer: 'amex',                  // ISSUERS 的键
  name: 'Marriott Bonvoy Brilliant American Express Card',   // 官方英文全名
  short: 'Marriott Brilliant',     // 短名：列表、卡面上用
  nick: L('…', '…', '…'),          // 可选：中文社区的叫法（搜索也认）
  aliases: ['…'],                  // 可选：可靠的别的写法（缩写 CSP、BCE，常见的拼法 Macys）：Notion 导入一字不差就自动连上
  formerly: ['…'],                 // 可选：改名前的名字（BankAmericard Cash Rewards → Customized Cash）：同一张卡，但持卡时的权益可能和现在不一样，导入时只当候选、不自动连；搜索照样认
  bank: 'Goldman Sachs Bank USA',   // 可选：现在的发卡银行（法律上的名字，照官网、协议写；没核对过不写）
  transitions: [{ to: '…', announced: '2026-01-07', expected: L(…), effective: '', src: ['https://…'] }],   // 可选：换发卡行（见下面「官方名称和换发卡行」）
  network: 'amex',                 // 'visa' | 'mastercard' | 'amex' | 'discover'；没确认的写 null（不凑成 Visa / Mastercard：商家只收某几种卡时按它判断）
  store: { merchant: 'micro-center', inStore: true, online: false },   // 可选：商店卡（只在这一家用）：「用哪张卡」的类别比较、别的商家都不排它
  kind: 'personal',                // 'personal' | 'business'
  report524: false,                // 可选：商业卡也上个人信用报告（计入 5/24）
  fee: 650,                        // 年费（美元，整数）；现行年费没确认的写 null，并在 pending 里写 { on: 'fee', … } 说缺什么（不凑成 0：列表、年费合计、回报都不当成 0）
  program: 'marriott',             // PROGRAMS 的键；怎么攒点没确认的商店卡写 ''，earn 写 []（不进推荐；宣传的折扣条款没读全不当成返现）
  face: ['#2b3a55', '#141c2b'],    // 卡面渐变的两个颜色（近似色；不用发卡行的图片、标志）
  earn: [ /* 攒点规则，见下 */ ],
  benefits: [ /* 追踪的福利，见下 */ ],
  goals: [ /* 可选：消费达标，见下 */ ],
  perks: [ statusPerk(L(…)), coverPerk(L(…)), L(…), … ],   // 「其他权益」：有用但不按额度追踪的，每项一句话写用途和关键限制；分三组：
                                   //   statusPerk 会籍（酒店、航空、租车的会籍，送的会员，每年给的定级房晚、资格点数）、coverPerk 保险与保障（理赔类的保险、
                                   //   购物保障、延长保修、盗刷免责），只写 L() 的算服务（休息室、礼宾、援助转介、手续费……）；包了组不改序号（perk:<序号> 照旧）。
                                   //   不写账户管理功能、App、法律版权说明，也不写「不是定期额度」「暂不追踪」这类开发解释
  pending: [ { on: 'earn:2', text: L(…) } ],   // 可选：会影响现在怎么用的待确认，一句话说缺什么（卡片页写在那一项旁边）；
                                   //   on 是 benefit:<key> / earn:<key 或序号> / perk:<序号> / perks（整节）。历史调整日期、清单对照这类内部的不写
  tips: [ L(…), … ],               // 可选：用卡、升级 / 降级、申卡的提示（卡片页默认收起）
  timed: [ { text: L(…), until: '2027-09-30' } ],  // 可选：写明了期限的提示（「到 2027 年 9 月 30 日都是 10x」）：卡片页放在不收起的「限时活动」，
                                   //   过了 until 不显示、留着当记录；字里照原文写着日子
  fees: [{ fee: 450, until: '2022-09-21' }],   // 可选：以前的年费（until 那天为止），按 until 从早到晚：关掉的卡、跟着资料库的卡按那时的算
  changes: [{ date: '2022-09-22', what: L(…) }],  // 可选：资料变动（年费、福利、攒点、兑换的重要变化），卡片页「资料变动」列出来
  sources: ['https://…'],          // 核对用的网页（发卡行官网优先）
  asOf: '2026-06',                 // 资料大概是什么时候的（没核对成功过时页面上写「截至 2026 年 6 月」）
}
```

**核对的结果不写在这里**：每张卡最近一次联网核对的结果在 `src/data/checks.js`（`tools/catalog-checks.mjs apply` 写，不要手改），`src/data/catalog.js` 合进来成 `verified`（最近一次**完整**核对成功的日子）和 `check`（最近一次核对：`{ ok, at, result: 'ok' | 'partial' | 'failed', open: [{ what, why }] }`）。

### 攒点规则 `earn`

```js
{ rate: 7, cats: ['dining'], note: L(…), cap: L(…), portal: false }
```

- `rate`：每美元几点（返现卡是百分之几：3 就是 3%）
- `cats`：`CATEGORIES` 的键；一条规则可以有好几个类别。每张卡都要有一条 `other`（其他消费的基础倍数）
- `note`：条件（「美国境内餐厅」「要用 Apple Pay」「通过 Chase Travel 订」）；`cap`：上限（「每年合计 $6,000 以内，超过的 1x」）
- `cond: true`：有条件的倍数（Custom Cash 每期花得最多的一类 5x、Citi Nights 周五周六晚上 6x、Business Gold 每期前两类 4x）：「用哪张卡」不拿它排名，写「满足条件可得」，卡片页照样列
- `portal: true`：只在发卡行自己的旅行网站上订、或者指定的渠道买才有。发卡行旅行网站的写 `cats: ['portal']`（「用哪张卡」只在「发卡行旅行网站」这一类排它）；别的指定渠道（aa.com 订酒店租车、Capital One Entertainment 买票）照常写类别、加 `portal: true`（那几个类别下面只写一句「在指定渠道订可得」，不排名）
- `portalFor`：发卡行旅行网站上只对某几种旅行的倍数（`cats: ['portal']`、`portal: true` 再写 `portalFor: ['hotels']`；Amex Gold 预付酒店 5x、预付租车 2x 各一条）。「发卡行旅行网站」这一类不知道订的是什么，只写「满足条件可得」、不排名；那几类（酒店、希尔顿……）下面写「在指定渠道订可得」，同一张卡写着「其他旅行」的泛的那条在这几类下面不另写。不要为了一种旅行把整个旅行网站写成同一个倍数
- `key`：用户的数据记着它的规则要写（有 `pick`、`limit` 的）：一张卡里不重复，**永远不改**（`tests/fixtures/catalog-keys.json` 的 `earn` 查，跑 `node tools/catalog-keys.mjs` 加进去）
- `limit: { usd, per, key? }`：结构化的上限（`per` 是 `month` / `quarter` / `year` / `cardYear` / `statementYear`：**照条款写**，奖励协议按账单周期算「一年」的是 `statementYear`，起止由用户照账单填，不要拿卡年、自然年代替；规则写 `src` 指向奖励协议）；`cap` 照样写给人看的那句。几条共用一个上限（Customized Cash 的 3% 和 2% 合计每季度 $2,500）写同一个 `limit.key`。用户自己记这一期花了多少，用完了「用哪张卡」按下一条
- `pick: { kind, per, n?, from?, also?, activate?, keep? }`：每期的类别由用户填的（`cats: []`）。`kind` 是 `rotating`（发卡行每期轮换：Freedom Flex、Discover it）或 `choice`（自己选：Customized Cash、Cash+）；`per` 多久一期；`n` 最多几类；`from` 能选哪些——**条款里列的每一类都要能选**，`CATEGORIES` 里没有的就加一个类别（键只能加），不要写「选不了」；`also` 发卡行一个选项含好几类的（`{ gas: ['ev'] }`：「加油和电动车充电」）；`activate: true` 每期要激活；`keep: true` 选了一直算到改（不写 = 每期重新选，上一期的不沿用）
- 航空联名卡只在自家买机票才有的倍数用各家航空的类别（`delta`、`united`、`southwest`、`aa`、`aircanada`），不要用 `flights`（那是「直接向任何一家航空公司买」）

### 福利 `benefits`

```js
{ key: 'flight', name: L(…), value: 50, period: 'quarter', note: L(…), enroll: true }
{ key: 'fnr', name: L(…), count: 1, period: 'cardYear', worth: 400, note: L(…) }
{ key: 'uber', name: L(…), value: 15, values: { '12': 35 }, period: 'month' }
{ key: 'clear', name: L(…), value: 199, period: 'year', until: '2026-12-31' }
{ key: 'clear', name: L(…), value: 209, period: 'year', from: '2027-01-01', src: ['https://…'] }
{ key: 'airline', name: L(…), value: 50, period: 'half', who: 'promo', from: '2026-01-01', until: '2026-12-31', cond: L('要先登记，每半年消费满 $X', …) }
```

- `key`：一张卡里不重复（同一个福利改了额度时写两条、`key` 一样、用 `from` / `until` 接上）。**`key` 永远不改、不删**：用户记的每一笔都记着它。不再有的福利写 `until`（最后一天），不要删掉这一条；`tests/catalog.test.mjs` 对着 `tests/fixtures/catalog-keys.json` 查（只能多不能少：加了新卡、新福利要把新的 id / key 加进这个文件）
- `value`（美元）和 `count`（张数：房券、休息室次数）二选一
- `period`：`month` | `quarter` | `half` | `year` | `cardYear` | `statementYear` | `4y` | `once` | `perUse`（规则见 `docs/DATA_MODEL.md`「期」）。`statementYear` 给官方写明「周年后的第一张账单之后重置、之后每 12 个账单周期」的（Sapphire Preferred 的酒店额度），只按周年日写不出来时用它，不要用 `cardYear` 代替；同样只给资料库用。`perUse` 是按每一笔合格的使用 / 预订算的（Aspire 的 Property Credit：每笔合格的预订最多 $100）：`value` 是每笔最多多少，没有「这一期」「还剩」「重置」，不要写成一年一次的额度；只给资料库用（自己加的福利没有这一种）
- `values`：某几个月的额度不一样（键是一期开始的月份 `'1'`–`'12'`）
- `from` / `until`：生效 / 结束的日期（包含那一天）
- `enroll: true`：要先在发卡行网站上登记（enroll）才有
- `holder: 'primary' \| 'account' \| 'each'`：官方明确的主卡专属／账户共享／每位持卡人资格；不清楚就不写，不推断 AU 另有一份额度。福利页标注主卡或 AU，主卡专属项目在 AU 上只作说明。
- `optGroup`：同一优惠按激活日期等分成互斥资格时，共用一个组名、各保留稳定 key，均须设置 `who`。确认其中一档会关闭其他档，历史用量不动；同步／导入造成冲突时回到待确认。资格开始日不能直接当作福利历史生效日。
- `afterAnniv: true`：续卡以后才发的（周年房券、同伴票、周年里程），只给 `period: 'cardYear'` 的：开卡的那一个卡年里没有
- `prior: true`：只写在同一个 key 最早的那一条上（要有 `from`）：这天以前也有这项福利，只是旧条款没核实、资料库没写（个人 Platinum 2025-09-18 以前的酒店、数字娱乐额度）。那以前记的用量不分期、不套现在的额度，但照样留着、算进当年回报，页面写「早于资料库写的条款」，不说日期填错了。以后查到旧条款、补了更早的一条，就把 `prior` 挪到新的最早那一条（还有更早的没核实）或者删掉。以前真的没有的新福利不写
- `voucher: true`：按张数的福利是一张张的券（免费房晚、同伴票、休息室单次通行证）：每张有自己的签发日、到期日（券上写的，不一定是周年日），App 一张张记、按每张的到期日提醒；`count` 是每期**预计**发几张。周年里程这种直接进账户的不是券
- 改版新加的福利写 `from`（改版那天），不然「以前几期」会按现在的额度列出根本没有的期
- `worth`：按张数的福利大概值多少美元（「今年回报」用；拿不准就不写）
- `note`：怎么用、哪些消费算（一两句）
- 只是「每次住店」「每次消费」才有的（不是按期给额度的），写进 `perks`
- 消费满门槛才给的（会籍、定级房晚、房券、积分）不是额度，不写进 `benefits`：已读到官方条款的写进 `goals`（见下），没核实的留在 `perks` 的说明里
- Global Entry / TSA PreCheck 的 key 一律叫 `ge`（`period: '4y'`）
- `who`：谁有这个福利。不写 = `'all'`（所有符合条件的持卡人都有）；`'cohort'` 某一批开户 / 升级的才有（`opened: { from, until }` 是那一批的开户日期，只拿来提示）；`'promo'` 限时活动（要写 `until`）；`'targeted'` 个人定向 offer；`'qualify'` 满足条件才有（续卡以后才有、订过合格住宿以后才有，`cond` 写清条件）。资格每一期重新算的（每年订一次合格住宿才解锁）另写 `confirm: 'period'`：确认只算那一期，下一期要重新确认，只给按月 / 季 / 半年 / 年重置的。**不是 all 的写清楚 `cond`（资格条件：哪一批、活动期限、消费门槛、要不要登记）**；App 不自动给所有人加这个额度，要用户在卡片页「可能有的福利」里确认「我的卡有」才追踪（Boundless 那种航空返现：先查清楚是哪一批开户的、活动到哪天、要花多少，不能写成所有人都有的、永久的半年额度）
- `src`：这一项福利的出处（官网的条款页优先；第三方网站只用来发现变化，写进去之前要对着官网核对）

### 消费达标 `goals`（2026-12-23）

消费满门槛才给的奖励（`core/goals.js`，规则见 DATA_MODEL「消费达标」）。**只迁移已读到官方条款的**（核对清单里那一条是 `mapped`、出处是发卡行或积分计划的官方页面）；门槛、累计从什么时候算、奖励是什么没核实的，留在 `perks` 的说明里，不编成结构化规则。

```js
goals: [
  { key: 'gold', name: L(…), kind: 'status', period: 'year', steps: [35000], rewards: [L('Gold Elite status', …)], holder: 'primary', note: L(…), src: ['https://…'] },
  { key: 'eliteNights', name: L(…), kind: 'eliteNight', period: 'open', every: 5000, reward: L('1 Elite Night Credit', …), src: ['https://…'] },
  { key: 'annualNights', name: L(…), kind: 'eliteNight', period: 'year', deposit: true, reward: L('15 Elite Night Credits', …), src: ['https://…'] },
]
```

- `key`：一张卡里不重复，永远不改、不删（用户每一期的累计记着它，`tests/fixtures/catalog-keys.json` 的 `goals` 只能多不能少）；规则没了写 `until`
- 门槛三选一：`steps` 几个固定门槛（从小到大，`rewards` 和它一一对应）；`every` 每满多少给一次（写 `reward`）；`deposit: true` 不用消费、每期自动给的（写 `reward`；不能是 `open`）
- `period`：`year` 自然年、`cardYear` 持卡年度、`month` 自然月；`open` 是条款没写累计从什么时候重新算的（不要猜成自然年）。`statusYear` 专指 AA 的 3 月 1 日至次年 2 月最后一天，必须配 `basis: 'loyaltyPoints'`；`statementYear` 的精确账单起止未知时按周年设置估算，两页明确写“约”，不能写成已确认精确日期
- `kind`：`eliteNight` 定级房晚（会籍资格，不是房券）、`freeNight` 房券（达标以后实际发下来的券用户自己记）、`status` 会籍、`points` 积分、`credit` 额度、`choice` 自选奖励的选择资格（不自动选房券）、`earn` 攒点加倍资格
- `basis: 'loyaltyPoints'`：门槛和累计单位是实际 LP，不是美元；`spent` 仍是兼容存储字段，界面拒绝金额及小数，不将预计奖励叠加进实际点数。未写 `basis` 的仍按美元消费
- `holder`：`primary` 只算主卡人的消费、`account` 整个账户（含附属卡）；条款没说不写
- `from` / `until`：规则从哪天开始、到哪天（以后才开始的先列出来、写哪天开始）；`note` 条件和限制一两句；`src` 出处
- 从 `perks` 挪过来的那一条：`perks` 里删掉或者改写成不重复的说明，核对清单里原来指着 `perk:<序号>` 的改成 `goal:<key>`，后面的序号跟着重排（`pending` 的 `on` 也是）；说明自己的 `key` 不跟着改（用户的登记状态按它记）

### 发卡行 `ISSUERS`

```js
amex: {
  name: 'American Express', short: 'Amex', aka: ['AmEx'], color: '#2671b9',
  rules: [{ kind: 'terms', text: L('…') }, { kind: 'exp', text: L('…') }, …],
  sources: ['https://…'],          // 可选：发卡行的官方出处（核对时补；没有 = 还没核对过）
}
```

`rules`：申卡规则（5/24、一辈子一次、48 个月……），卡片页显示，每条前面标是哪一种（`kind`）：

| kind | 卡片页的标签 | 什么时候用 |
| --- | --- | --- |
| `terms` | 条款（绿） | 发卡行的条款、官网说明里写着的（以条款为准） |
| `notice` | 公告（紫） | 正式公告：换发卡行、收购（可以写 `src` 指向那篇公告） |
| `exp` | 经验（琥珀） | 论坛、博客的数据点（5/24、1/5、2/90……）：发卡行没写，**不是保证**；字面上写着「经验」的一定是它（测试查） |
| `est` | 估算（灰） | 估出来的数 |

条款和经验混在一条里的拆成两条。`aka`：别的常见写法（BoA、BofA、US Bank……），认卡时和名字、短名一样当成发卡行的名字去掉。

### 积分 `PROGRAMS`

```js
hilton: {
  name: L('Hilton Honors points', '希尔顿积分', '希爾頓點數'),
  unit: 'pt',                      // 'pt' 点数 | 'cash' 返现（rate 是百分比、每点 1¢）
  cpp: 0.5,                        // 默认每点值多少美分（用户在「设置 → 积分估值」里能改）
  redeem: [ { name: L(…), note: L(…), value: L('0.4–0.6¢') }, … ],   // 怎么花点，好的在前
  partners: [ 'Hyatt 1:1', … ],    // 可选：转点伙伴和比例（专有名词，直接写）
  expiry: L(…),                    // 可选：积分什么时候过期（没写 = 还没核对，不是不会过期）
  promos: [ { name: L(…), from: '2026-…', until: '2026-…', src: 'https://…' } ],   // 可选：写明了起止的限时活动（转点加成），只照官网写；过了 until 不显示，留着当记录
  tips: [ L(…) ],                  // 可选
  pending: [ { on: 'redeem:5', text: L(…) } ],   // 可选：会影响怎么用的待确认（on 是 redeem:<序号> / partners / expiry）
  sources: ['https://…'],          // 可选：积分计划的官方出处（核对时补）
}
```

`cpp`、`redeem` 的 `value` 是估算（卡片页写明），不是官方数字。

### 存款产品 `DEPOSITS`

```js
{
  id: 'ally-savings',              // 固定，永远不改、不删、不复用（账户记着它；catalog-keys.json 只能多不能少）
  name: 'Online Savings Account',  // 官方名称（专有名词，不翻译）
  brand: 'Ally',                   // 品牌
  bank: 'Ally Bank',               // 现在提供账户的银行（法律上的名字）
  kind: 'savings',                 // 'checking' | 'savings' | 'mm' | 'cd' | 'brokerage'
  match: ['Ally', 'Ally Bank'],    // 账户「银行」那一格写着这些字（整个词）就列成候选——只是候选，不自动连
  aka: ['…'],                      // 可选：别的叫法
  apy: null,                       // 官方参考 APY，没核对过是 null；核对过写：
  // apy: { value: 3.8, seen: '2026-…', from: '2026-…', cond: L(…), tiers: [{ value, min, max }], promo: false, uniform: true, src: 'https://…' },
  note: L(…),                      // 可选：给人看的一句
  sources: ['https://…'],          // 可选
  asOf: '2026-06',
}
```

- `cond`、`note` 只写政策本身（利率怎么算、有什么条件、换银行这类影响使用的事），简练、正式；不写核对过程（哪一页、哪份 PDF 标的日期、几处的数一样、读不到什么）和「这是…，不是…」这种区分产品的话（2026-12-11 用户要求）。分档写在 `tiers`，`cond` 只说「浮动 APY，按余额分档」，页面把两者合成一句
- `apy` 只照官网写：`value` 百分数、`seen` 哪天在官网看到、`from` 官网写的生效日期（官网没写就不写，不拿看到的那天代替）、`cond` 条件（分档、地区、直接存款、会员、新老客户、促销）、`tiers` 分档、`promo` 促销利率、`uniform` 老账户也都是这个利率、没有别的条件、`src` 出处。**不凭记忆写利率**
- 银行账户只按用户选的连（`accounts.product`），不凭银行名猜；能不能「跟随官方利率」由 `core/deposits.js` 的 `followable` 算：定存、促销、分档、`uniform` 不是 true、没核对过的都不能跟随；有数值还不够，`SHARED_CHECKS` 最近一次须为成功、无待确认项，`at` / `ok` 必须与 `apy.seen` 对应，来源和数值也必须有效
- 开户奖励不在这里（用户自己的记录）

## 商家

「用哪张卡」能直接查的商家（`src/data/merchants.js`：Whole Foods、美国 Costco、Apple、The Home Depot）。只写官方正文确认过的，没确认的照实标（`catSure: false`、`pending` 说清楚），不为了搜得全编数据：

```js
{
  key: 'costco',                    // 固定，不改不删（地址 ?m= 记着它）；买法的 key 也一样（?ch=、核对记录的 channel:<买法>），要换说法改 label，分得更细另加一种
  name: 'Costco', region: 'US',     // 官方名字；只适用于哪个国家 / 地区
  aliases: ['Costco.com', '好市多'], // 搜索认的叫法（英文、中文简繁）
  channels: [                       // 几种买法
    { key: 'warehouse', label: L(…), cat: 'costco', catSure: false, accept: ['visa'] },   // cat 和别的卡按哪个类别比（catSure false = 只是建议，入账类别以发卡行为准）；accept 只收哪几种卡组织
    { key: 'online', label: L(…), cat: 'costco', catSure: false, accept: ['visa', 'mastercard'],
      paths: [{ cat: 'online', products: ['boa-customized-cash'], basis: 'derived', src: ['https://…'] }] },          // 另外按哪一类比、只对哪几张卡（见下面）
    { key: 'thirdParty', label: L(…), none: true, note: L(…) },                          // 这种买法这里不比较，note 说为什么
  ],
  rules: [ { product: 'chase-amazon-prime', channels: ['store'], rate: 5, need: { prime: true }, note: L(…), src: ['https://…'] } ],   // 商家专属的规则：资格（need）、起止（from / until）、上限（key + limit + cap）照写
  ownCats: ['costco', 'costcoGas'], // 以这家命名的类别：持有的卡在这几类有攒点规则，这家就和持有的产品有关（定期核对排不排它）；通用类别（超市）不写
  pending: [{ on: 'channel:online', text: L(…) }],   // 待联网确认的：on 写 channel:<买法>、rule:<序号>、accept；核对过程（哪一页没打开）写在这里
  sources: ['https://…'], seen: '2026-12-10',
}
```

- 先看刷不刷得了（`accept`）再算奖励；Apple Pay 不改变卡组织。资格、付款方式不知道的不当成满足
- **按卡的依据比，不全局改商家的类别**（`paths`）：`cat` 是每张卡都比的建议类别；`paths` 写某几张卡（`products`）另外按哪一类比，`basis` 写依据——`named` 官方点名（U.S. Bank Cash+ 的示例商家把 Apple Store 列为电子产品店、BoA 把 The Home Depot 列为家装和家居用品）、`derived` 按发卡行的通用定义推导（BoA 个人版 Customized Cash 的网购：网站、App 下单付款，以商家报送的信息为准）。一家银行的分类只写它自己的卡，不套给商业版、别的银行；没有哪张卡确认的那一类 `products` 留空。页面上：几条里取每美元值得多的一条、不相加（几类合用一个上限的还是那一个上限，用完了照样降档；每期自选、激活照 core 算），写明依据；别的卡在 `paths` 那一类更划算的另写「如果按那一类入账可得」，不排名
- 不确定是哪种买法的（`unsure: true`，Apple 的 `direct`，旧地址也认它）：只按 `cat` 算（保守的，不当成已经确定的网上买硬件），别的买法更划算的另写「选那种买法可得」
- 特殊交易（Home Depot 的租赁、安装、礼品卡；Costco Travel、会费、Shop Card）不按普通商品的奖励比：`none` 的买法，或者写在 `note`、`pending` 里
- 攒点规则的 `pay: 'applePay'`：要用 Apple Pay 才有（Apple Card 的 2%）。按类别比时照旧算上；查商家时按选的付款方式看
- 商店卡（卡的 `store`）只在它自己那一家出现
- `note` 一句短限制，只写会影响怎么用的：限制、资格、类别不确定（Costco.com 只算普通商品订单；App Store、iCloud 不当成流媒体、网购；Home Depot 店里付款用 Apple Pay 也不算网购）。哪张卡按哪一类、依据是什么写在 `paths`（页面的标签、详情里的「比较依据」会写），核对过程（哪一页没打开）写进 `pending`：页面上只在最下面默认收起的「资料来源与核对详情」里，和这一家自己的核对记录、查阅的日子、出处在一起
- **定期核对**：商家是一种共用实体 `merchant:<key>`（`SHARED_CHECKS`，和积分计划一样记最近一次、最近成功、待确认；`open` 的 what 写 `channel:<买法>`、`accept`、`rule:<序号>`）。持有范围只排和持有的卡实际有关的商家（`tools/catalog-checks.mjs` 的 `linkedMerchants`）：专属规则写的就是这张卡、某种买法的 `paths` 写着这张卡、这是那一家的商店卡、这张卡在 `ownCats` 那几类有攒点规则；只在通用类别有倍数、只是能自选那一类的不算（不把所有网购卡和所有商家两两连起来），受理哪几种卡组织也不算（不然每张卡都连着每一家）。核对清单（`src/data/coverage.js`）的键是 `merchant:<key>`，本地项目是每一种买法 `channel:<买法>` 和每一条专属规则 `rule:<序号>`
- **卡的倍数、资格、起止改了，src/data/merchants.js 里写着这张卡的商家专属规则要一起改成一样的**（同一件事两处都写着：Prime Visa 在 Whole Foods 的 5% / 3%）；那一家不在这一批的名单里就不写它的结果，`docs/CATALOG_LOG.md` 写一句，下次核对它时对照。反过来，核对商家时发现专属规则和写的那张卡的资料对不上：卡也在这一批就两处一起改；不在就两处都先不改，写 `rule:<序号>`（`conflict`），CATALOG_LOG 写一句，留给那张卡核对时一起改

## 官方名称和换发卡行

- **全名与列表简称分开**：`name` 采用官方产品页／协议正文支持的产品名称，省略商标符号，不能只照搜索索引或 SEO 标题改名；`short` 用于列表，保留能区分产品的品牌和型号，不必统一加 Credit Card。补全同义写法时把旧名留在 `aliases`，正式更名则保留 `formerly`；不改用户自己填写的名字。设置选「官方名称」后，在用且关联目录的信用卡在列表用 `short`、详情用 `name`，已关卡保留当时记录。
- **id 永远不变，改名不换 id**：官方改了名字，`name` 写新的，旧名字挪进 `formerly`（卡、存款产品）或 `aka`（发卡行）——Notion 导入、搜索还认它。发布过的名字记在 `tests/fixtures/catalog-keys.json` 的 `names` 里，只往里加；`node tools/catalog-keys.mjs` 发现旧名字认不出了就不写、退出码 1（测试也查）
- **品牌、发卡 / 存款银行、申请时记的分开**：`issuer`（ISSUERS 的键）是品牌那一级（Apple、Chase）；`bank` 是现在的发卡银行（法律上的名字）；用户自己写的发卡行是申请时记的，留在用户的数据里（`cards.issuer`、`accounts.bank`），资料库不碰
- **换发卡行 / 换银行**（`transitions`）：`announced` 正式公告的日子、`expected` 公告说的预计时间（一句话，不是日子）、`effective` 实际生效的日子、`src` 出处。**`effective` 只照正式出处写**：预计的时间到了也不写，找不到实际生效的证据就留 `''`、这一项记成待确认（open 写 `bank`）。App 只认 `effective`：之前一直写原来的银行、另写一行「宣布了、还没生效」；关掉的卡、关户的账户按当时的银行
- Apple Card 和 Apple 的储蓄账户（Savings）是两个产品：卡在 `CARDS`（`apple-card`），储蓄账户在 `DEPOSITS`（`apple-savings`），换发卡行的记录各写各的

## 改资料的规矩

0. **资料库只写持续持卡的政策**（年费、福利、攒点、用点、转点），不写开卡奖励、新客 offer：那是用户自己的记录（申请时那一份），资料库更新不能改到它。新申请的人和老持卡人生效的日子不一样时，照老持卡人的写（见「定期核对」）
1. 只写查得到出处的；拿不准的不写进 `benefits`，写进 `tips` 并说明要核对。关键福利写 `src`、`from` / `until`，只有部分持卡人才有的写 `who` 和 `cond`
2. 改了任何资料就把 `CATALOG_VERSION` 改成今天、补上 `sources`；年费、福利、攒点、兑换有重要变化的在 `changes` 里写一句改了什么（年费还要在 `fees` 里留下以前的数）
3. 福利改了额度或者没了：旧的那条写 `until`，新的另起一条（同一个 `key`）写 `from`。用户以前记的每一笔照样算在当时的那一期里。`key`、卡的 `id` 不换（换周期、换额度也是同一个 key 的新的一条）
4. **核对的结果另外记**（`tools/catalog-checks.mjs`，见下面「定期核对」）：一张卡的年费、每一项福利、攒点、花点都对着官网核对完了才算 `ok`；网页打不开、条款不明确、只看到一部分的是 `failed` / `partial`，写清楚哪几项没确认——这时「最近成功核对」的日子不动，App 照样写那一天，另外列出待确认的。「看到了官网」不等于核对完了。还要**两个方向都对照过**（下面「核对清单」）：官方完整清单没逐项对照完的，结果写 `ok` 也只算 `partial`
5. 卡停发了（不再接受申请）：留着（有人还拿着），`tips` 里写一句。用户关掉的卡不受资料库今天的权益影响（App 不追踪关掉的卡的福利，卡片页说那是资料库现在的样子）
6. 加了卡、加了福利以后跑 `node tools/catalog-keys.mjs`（更新 `tests/fixtures/catalog-keys.json`；它不让少 key）
7. 手动改资料：改完跑 `node --test tests/*.test.mjs` 和 `node scripts/prepare-release.mjs`，都过了再提交；提交信息照「福利资料核对：……（改了哪几张、改了什么）」写，**不要 push**。**自动核对（执行器开的助手）不提交、不跑 apply**，可以跑测试看看，发布清单、提交由执行器做
8. **没写不等于没有**：产品页、支持页、新闻首页没提到某件事（换发卡行、一项福利、不收某项费……），不足以推翻已有的正式公告或条款，不能因此把它删掉、改成「有消息说」。要去查对应的正式公告（发卡行、品牌的新闻稿，比如 Apple Newsroom）或条款（持卡人协议、奖励协议、存款协议）：查到了照它写、补进 `sources`；查不到或打不开就保留原来的写法，这一项记成待确认（`partial`，`open` 写是哪一项、`why` 写 `blocked` / `unclear`），这张卡不能写 `ok`。（2026-12-04 的自动核对就是因为产品页没提，把 Apple 2026-01-07 正式宣布的换发卡行写成了传闻，又把 Savings「没有费用」删了）

`tests/catalog.test.mjs` 查的不只是格式：认不出的字段（多半是拼错了）、繁体里有简体字或大陆说法、简体里有繁体字、英文里有汉字、乱码、`verified` 晚于 `CATALOG_VERSION`、`checks.js` 里的卡资料库里没有 / 成功的还有待确认项目、不是 all 的福利没写 `cond`、限时活动没写结束日、`fees` 没按日子排、`values` 的月份不是一期开始的月份、资料库每张卡的全名 / 短名 / 可靠的别名用 `matchProduct` 认不回它自己（改名前的名字要是候选）、Delta SkyMiles Gold Business 这种容易认错的认成了别的卡。手动改资料时误报的话改测试里的那几张表；自动核对不改测试（执行器不提交改了测试的核对），写进 `docs/CATALOG_LOG.md` 留给人看

## 定期核对（每周）

福利改动很频繁（年费涨、额度换、新福利），所以每周联网核对一遍。

**核对的范围：只核对会影响已有的卡继续用下去的政策**

- 年费；持续持卡才有的福利、报销额度（credit）、要不要登记、适用条件、多久重置
- 攒点的类别、倍数、上限、指定的消费渠道、轮换和自选的类别
- 用点的方式、兑换比例、转点伙伴，以及写明了期限的转点活动（加成、限时比例）
- 这些政策从哪天生效、有什么过渡安排、适用于哪些持卡人

**不核对、也不能改的：开卡 / 开户奖励是用户自己的历史记录。** 申请时的奖励金额或点数、消费 / 入金要求、期限和起算规则、预计到账、持有要求和奖励追回条件、那一份 offer 附带的个人条件和权益（首年返现翻倍、限期多给）都记在用户的数据里（`cards.sub`、`accounts.bonus`，见 `docs/DATA_MODEL.md`），不在资料库里：每周的核对不查新客 offer、不拿当前公开的 offer 去改它们，也不要把新客 offer 写进资料库（`benefits`、`tips` 都不写「现在申请送多少」）。达标进度、到账、提醒照常由 App 算，用户自己能改；附带的权益按用户自己的开卡 / 开户日期算到期，新客 offer 换了也不会提前结束或被替换。银行账户（利率、开户奖励）不在资料库里，自动核对不碰。

**共用的实体每一轮只核对一次。** 积分计划、发卡行、存款产品、商家是好几张卡（账户）共用的，单独记核对结果（`src/data/checks.js` 的 `SHARED_CHECKS`，键是 `program:<键>`、`issuer:<键>`、`deposit:<id>`、`merchant:<key>`），每个都有自己的出处（`sources`）、最近一次核对、最近成功的日子、待确认的项目；卡片页「怎么花点」「申卡规则」下面照实写：

- 积分计划：兑换方式、官方比例、转点伙伴、过期规则、写明了起止的限时活动
- 发卡行：公开的申卡规则，每条标 `kind`（官方查不到的经验只能是 `exp`，不能写成银行保证）
- 存款产品：官方名称、现在的银行、公开 APY 和条件（分档、地区、直接存款、会员、新老客户、促销），哪天看到的、官方写的生效日期
- 商家（`src/data/merchants.js`）：商家专属规则的倍数、资格、起止、上限，每种买法收哪几种卡组织的信用卡（Apple Pay 不改变卡组织）、按哪个通用类别和别的卡比；确认不了的写进 `pending`（见上面「商家」）
- 卡本身还要核对官方名称、现在的发卡行

手动全部范围时每个共用实体都核对；只核对几张卡（`--only`，未加 `--economy`）时，那几张连着的发卡行、积分计划和有关的商家（专属规则写着它、它的商店卡、它在 `ownCats` 那几类有倍数）也一起核对（每个一次）。**同一个官方出处每一轮只打开一次**：卡和商家写着同一个页面的，读到的正文给它们共用。核对没成功、只核对了一部分的，最近成功的日子不推进。

**搜索只用来找出处。** WebSearch 能用来找官方条款、公告在哪，但搜索摘要、第三方转述不能代替打开正式出处读到的条款；没打开读到的不算核对过。

**新客宣传页上的政策不一定适用于老持卡人。** 申请页、宣传页写的是新申请的人；老持卡人可能晚生效（续卡以后才收新年费、某天以后才有新福利）、只有某一批人有、或者根本不适用。改资料以前要查清楚适用范围：

- 年费改了：老持卡人从哪天开始付（多半是某天以后的续卡）——`fees` 里旧年费的 `until` 按老持卡人的日子写；新申请的人更早生效的写进 `changes`
- 福利、额度改了：`from` / `until` 按老持卡人生效、结束的日子写；只给新申请的人、某一批开户的写 `who: 'cohort'`、`opened` 和 `cond`
- 查不清楚适用于谁：**保留原来的资料**，这一项记成待确认（`partial`，`open` 写 `who:<key>`、`fee` 或 `benefit:<key>`，`why` 写 `unclear`），不要按新客页面改

**美卡论坛、博客只用来发现变化。** 美卡论坛（uscardforum.com，中英文都有，最新的改动、数据点多）、Doctor of Credit、US Credit Card Guide、Frequent Miler 只当线索；正式修改一律对着官方来源（发卡行官网的卡片页、条款、持卡人协议、奖励协议、正式公告），只有论坛、博客这么说的写进 `tips` 或记成待确认。

**核对清单：两个方向都要对照（`src/data/coverage.js`）。** 只核对资料里写着的几项，官网新加的、资料里漏写的就永远发现不了，所以每张卡两个方向都要对照：

- 本地 → 官方：资料里的年费、卡名、每一项还在提供的福利、每一条攒点规则、每一条权益，都要在官方清单里找到对应的一项
- 官方 → 本地：官网完整清单（产品页列的全部福利、福利条款、保险说明……）上的每一项都要有去处：对上了本地哪一项（`mapped`）、只作说明写在其他权益里（`info`，local 写 `perk:<序号>`）、钱夹暂不支持追踪（`untracked`，要写 `note` 说明为什么）；还没处理的写 `missing`、没能确认的写 `unconfirmed`。**这份清单是内部核对用的，不在卡片页上**：对用户有用的项目（保险、援助、酒店待遇……）要写进 `perks`、清单里改成 `info` 对上那一条；会影响怎么用的缺口写进 `pending`；账户功能、App、法律说明这类留在清单里当 `untracked` 就行

```js
'card:amex-hilton-aspire': {        // 键：'card:<资料库的卡 id>'
  at: '2026-12-06',                 // 哪天照官网写的；这一轮写的才算这一轮的对照
  items: [
    { name: '$100 Property Credit', src: 'https://…', kind: 'perUse', local: 'benefit:property', status: 'mapped' },
    { name: 'Hilton Honors Diamond Status', src: 'https://…', kind: 'info', local: 'perk:0', status: 'info' },
    { name: '…', src: 'https://…', kind: 'info', local: '', status: 'untracked', note: L('…', '…', '…') },
  ],
},
```

- `name` 照官网的叫法；`src` 是这一项的出处（https）
- `kind`：`credit` 定期额度、`perUse` 按次 / 按预订、`spend` 消费达标、`info` 会籍 / 保险 / 其他说明、`unknown` 没能确认或暂不支持追踪
- `local`：`fee`、`name`、`benefit:<key>`、`earn:<key，没有 key 写序号>`、`goal:<key>`（消费达标）、`perk:<序号>`。`mapped` / `info` 一定要写，而且本地要有这一项（`src/core/coverage.js` 的 `cardRefs`；写了 `until`、已经结束的福利不要求官网还有）
- 官方分几条写的可以对上同一个本地项目；没打开官网的卡不写清单，不要凭记忆、旧资料、论坛写

**完整成功 = 两个方向都对照完**：这一张的清单 `at` 是这一天、写法对、没有 `missing` / `unconfirmed`、本地每一项都对上了（`untracked` 不挡，它在 App 里列出来了）。结果写 `ok` 但清单没对照完的，`apply`（手动的、执行器的都一样）降成 `partial`、`open` 记一项 `{ what: 'coverage', why: 'partial' }`，最近成功的日子不动。卡片页最下面写这张卡的官方清单哪天对照过、几项有去处、几项待处理，没对照过的写「官方完整清单还没逐项对照」。测试（`tests/coverage.test.mjs`）查的是写法、对应关系和判定规则，**不证明清单是照官网写的**。

步骤：

1. `node tools/catalog-checks.mjs report` 列出没核对成功过的、最近一次没成功的、有待确认项目的卡；`node tools/catalog-report.mjs` 列出每张卡最近成功核对的日期、来源。**先核对用户实际持有的产品**（只用产品名称查，不发送开户日期、尾号、笔记）
2. 一张张打开 `sources`（没有就找发卡行官网的卡片页、条款页；上面那几个论坛、博客只当线索），按上面的范围对照：年费、每一项福利的金额、使用条件、周期、要不要登记、适用人群（所有人 / 某一批 / 限时 / 定向）、老持卡人从哪天生效，攒点的类别、倍数、上限、指定渠道、轮换 / 自选类别，兑换方式、比例、转点伙伴和有期限的转点活动。资料里写着、网页上没看到的，去查对应的公告、条款，查不到就记成待确认，不要删（「改资料的规矩」第 8 条）。同时照官网的完整清单写这张卡的核对清单（上面「核对清单」，两个方向）
3. 照上面「改资料的规矩」改
4. 把这一次的结果写成一个 JSON（不进仓库，比如 `/tmp/billfold-checks-YYYYMMDD.json`）：`{ date, run?, cards: [{ id, result: 'ok' | 'partial' | 'failed', open: [{ what: 'page' | 'fee' | 'name' | 'bank' | 'earn' | 'redeem' | 'coverage' | 'benefit:<key>' | 'who:<key>', why: 'blocked' | 'unclear' | 'partial' | 'conflict' }] }], shared?: [{ id: 'program:<键>' | 'issuer:<键>' | 'deposit:<id>' | 'merchant:<key>', result, open: [{ what: 'page' | 'name' | 'bank' | 'apy' | 'terms' | 'redeem' | 'partners' | 'expiry' | 'promo' | 'coverage' | 'rule:<序号>' | 'accept' | 'channel:<买法>', why }] }] }`；`node tools/catalog-checks.mjs status 那个文件` 查格式、说这一次整体是 success / partial / failed
5. 在 `docs/CATALOG_LOG.md` 最上面记一条：日期、成功 / 部分 / 失败各几张和原因、改了什么（哪张卡、哪一项、从多少改成多少、出处）。然后：
   - **手动核对**（人自己做）：跑 `node tools/catalog-checks.mjs apply 那个文件`（写错了一条也不写），跑测试、发布清单，提交（不要 push）
   - **自动核对**（`tools/benefits-run.mjs` 开的助手）：助手到这里就停，**不跑 apply、不提交**（提示词里写着，以提示词为准）；执行器校验结果以后自己 apply、跑发布清单和测试、提交
6. 提交了不等于用户已经用上：要 Chi 在 GitHub Desktop 上推送、GitHub Pages 发布以后，设备上的 App 才会发现新版（设置 → 关于里写着「新版本已下载」，关掉再打开就用上）

若选择 Claude 渠道，本机的 Claude Code 网络是受限的：要能打开发卡行和这些网站，得先在本机 Claude Code 沙盒的网络允许列表里加上它们（见 README「福利资料」）；执行器从仓库外私人目录里的 `benefits-network.json` 读这份列表在哪（见 `tools/benefits-run.mjs` 的 `readNetworkConfig`）。
后台排班的一批（`--economy --only`）用精简的提示词 `tools/benefits-batch.prompt.md` 和执行器写的这一批简报（只有这几项的资料位置、出处、最近的核对、没确认的项目、核对清单的日子、这一轮打不开的网址；卡写着商家专属规则的、商家规则写的是哪几张卡；这一批几项共用的出处，每个只打开一次；这一轮别的批次已经读过的出处——网址缓存记着读到时按它核对了哪几项（只算结果里有、没失败的，提交了才记），7 天内那几项资料里写着的同一件事直接对照、不为它再打开，这一项自己的事实和要写 ok 的官方完整清单照常打开）；规矩和全量核对一样（事实只照正式出处、隐私、适用条件、两个方向的完整性），结果文件可以多写 `fetched`（打开过的官方网址、读到正文没有、原因；不写网页内容），执行器记下打不开的，7 天内不再让助手打开。网页没变化不算核对过。

`tools/benefits-update.sh`（→ `tools/benefits-run.mjs`）是给每周跑用的：一次只跑一个、仓库有没提交的修改就不动；联网先看获准访问（本机沙盒的网络允许列表）、再用正式任务的渠道实际打开几个出处网页，读不了就记成 blocked、不开始；然后用所选助手（默认 Codex CLI）按这一节做一遍（提示词在 `tools/benefits-update.prompt.md`，这一轮的范围、预期名单、运行标识、结果文件路径都写进去，占位符没换完就不开始）。助手只改资料、写结果（每张卡正好一条，带 `date`、`run`），不跑 apply、不提交；执行器校验结果（日期、运行标识、重复、范围以外、漏掉）以后自己写进 `checks.js`（有卡核对成功时资料版本日期推到这一天）、跑发布清单和测试、提交。漏了卡的记成 incomplete。自动跑（macOS launchd）由 `node tools/benefits-install.mjs` 安装，默认只核对仓库外最新备份中关联的在用卡、账户及共用实体（商家只排和持有的卡有关的）。`benefits-weekly.mjs` 按七天排班：每个实体按自己上次尝试的日子 7 天到期，每天的份额是总数 ÷ 7（进一），到期和逾期的先做，逾期照实记原因；共用实体只算一项；今天排到的做完就不调用模型。商家也算进每天的份额：没设调用次数时默认的次数按总数算，商家让它变多时 `status` 照实写从几次变成几次（不想多调用就在预算文件写 `callsPerDay`）。预算（调用次数、累计用量）每批开始之前看，是软上限，和七天覆盖冲突时照实报告；旧的每周进度会自动迁过来。进度保存在仓库外的日志目录，不向公开核对记录泄露持有名单。安装只需相同助手近期一批真实核对的完整名单和通过测试的提交证明，不要求全库先核实或所有域名全可读；这只证明助手能运行，绝不等于资料准确或后台已实跑。未关联产品不纳入范围。装好后用 launchctl print 验证加载，失败删掉 plist；正式沙盒外后台运行仍需本机验证。

### 具体缺口的暂停与恢复

明确须个人通知、未公开历史版本，或重复取得同一对官方冲突页面也无法裁定的事实，可写入 `tools/benefits-review-holds.json`：`id`、公开实体 `entity`、`since`、`topic`、`reason`、`resume`、`open`、`sources` 和具体清单绑定 `coverageNames`：每一项都必须绑定至少一项核对清单里的未确认事实（配置读入时就查，空数组直接报错，执行器不开始；`tests/benefitsReviewHolds.test.mjs` 也查名字在清单里、状态是 unconfirmed）。实体还没有清单的，先人工建清单、写好这一项再登记：不绑定时自动批次删掉或确认相关事实拦不下来，而且实体第一次建清单时结构测试会失败、自动批次又不能改 `tools/`，只能人工解开。绑定的那一项只写暂停的事实本身：个人通知和别的历史日期拆成两项（IHG 旧户年费通知与历史福利转换日期），其余项目照常补证。配置不写持有情况；不把临时 403、超时或所有 partial 一律暂停。实体的其余政策仍按原七天排班。

执行器将暂停清单放入两种模式的任务（写明须整条原样保留的清单项，重写整份清单时也一样），正式任务前检查绑定，任务后拒绝受保护清单项被删除、改名、确认或改动任何字段。`catalog-checks apply` 保留暂停项的 `open`，`ok` 降成 `partial`、最近成功日期不推进，原 `failed` 不升级；暂停不是核实成功。自动资料批次不能改 `tools/` 配置；顺带取得新证据只记日志，人工审阅适用范围后用 `released: { at, url, note }` 记录解除，配置留着备查。解除当天起执行器和结构测试都不再要求绑定事实保持未确认，以后的批次照常补证、提交；解除前、以后才解除的、解除记录缺日期／公开网址／说明的照样拦。解除不追溯改变此前运行，也没有固定天数自动失效。它不更改实体日程、预算或私人进度文件。

`status` 只读显示暂停配置和恢复条件；未提交代码不能宣称已经进入后台。来源暂时读不到仍按正常冷却，不假称未公开；`kind: exp` 的经验不以取得银行承诺作为完成标准。具体例子与程序边界见 [本轮记录](research/official-gaps-followup-2026-12-17.md)。

### 首次官方核对的日期缺口

核对日期不是政策生效日；官网只写当前额度、找不到历史生效日时，不编 `from` / `until`。首次核对更正未经核实的旧目录错误时，日志保留旧值并注明未经核实；卡仍记 partial、清单保留历史日期缺口，不能宣称旧周期额度已核实。新发现的限时福利起始日期不明时先列权益说明和待确认，不生成过去的额度周期。官方页面返回 NaN 或没返回 APY 数字时留空，不从宣传倍数、搜索摘要或记忆补数字。

## 执行助手（Codex / Claude）

`tools/benefits-agent.mjs` 适配命令和网页工具：默认 Codex CLI（实时网页搜索并打开官网），`BILLFOLD_ENGINE=claude` 才使用旧渠道。`CODEX_BIN` / `CLAUDE_BIN` 可指定 CLI，未指定则寻找 PATH 和已安装 App 的 CLI。提示词的业务范围、隐私和来源规则相同，助手不提交、不跑 apply，执行器继续校验、测试并提交，不 push。

Codex 探测用 read-only，正式核对用 workspace-write，保留权限边界，不改全局配置、不关闭沙盒；无人值守权限不足时失败退出。Claude 的代理允许列表不用于判断 Codex 的权限；Codex 要用自己的网页工具实测。初始化失败不是官网失败，搜索摘要或旧缓存不能冒充读到了本轮正文。

每次记录 engine。安装必须使用同一个助手跑通全部范围、结果完整、整套测试通过、所有当前需要的网站都实际可读；旧 Claude 记录不能为 Codex 通过安装条件。launchd 的 plist 固定该助手和实际找到的可执行文件路径。新增网站、换助手都需要重新验证。还没真正用 Codex CLI 跑通、尚未安装时照实报告，不能用假模型测试或本聊天的手工核对来充当自动成功记录。

### 后台核查与开发工作区（2026-12-12）

launchd 的持有范围入口通过 `benefits-workspace.mjs` 在已提交 main 的独立副本运行原排班器。开发目录的未提交修改不会被读入该副本，也不再造成当天退出码 6 停查。预算、用量、URL 复用和日程继续使用原日志目录，不另开额度。

核查成果须经原有名单校验、全套测试及提交验证；仅当开发目录仍在同一 main 提交且干净时快进，不 push。否则保留为待合并成果，status 单列；下次先带入已验证的待合并提交（只在发布清单上冲突的重新生成后组合全测）。资料冲突或未通过验证的现场留待审阅，不自动解决资料冲突，也不伪报已发布。手动单批命令仍保留干净目录检查。

2026-12-12 补充：存款产品系列 `family` 不给单一 APY；地区产品 `regions` 只列已核实的公开地区，其他地区保留缺口；地区 `key` 写进了账户的 `rateRegion`，和产品 id 一样永远不改、不删（地区不再公布了把 `apy` 写成 null，不删那一条；加了地区跑 `node tools/catalog-keys.mjs`）。不能存真实 ZIP、自动换产品或以查阅日冒充生效日。攒点规则支持 `from/until`，按入账日期选有效条目。新证据及 28 项逐项结果见 [本轮补查](research/official-gaps-followup-2026-12-12.md)。


## 权益性质与稳定引用（2026-12-23）

新说明使用 `classifiedPerk(kind, L(...), metadata?)`，`kind` 为 `offers / vouchers / travel / rewards / protection / service`；普通攒点和兑换说明分别用 `earning / redemption`。`coverPerk` 仍表示保障；不再用普通 `L()` 把所有剩余项目兜到服务。

要登记、激活才有的说明（DashPass、Priority Pass、会籍、Amex Offers……）写稳定 `key`：`classifiedPerk('travel', L(...), { key: 'dashpass' })`。用户记的登记状态按它记（`perk:<key>[:<部分>]`），一张卡里不重复，永远不改、不删（`tests/fixtures/catalog-keys.json` 的 `perks`，加了跑 `node tools/catalog-keys.mjs`）；挪动、删掉别的说明、序号重排都不影响它。没写 key 的说明不给登记按钮。

一段混写多种性质时，在 `parts` 写稳定 key、性质、三语短标题及独立 `enroll` 条件。完整原文保留；不能把同段另一个会员需要登记的条件套给所有子项。重复说明用 `sameAs` 引用既有事实，保留原序号，不重排已有 `perk:<i>` 核对引用。后台补证必须保留这些分类／别名／子项元数据，不因条款未核实而退回服务。分类与拆项不等于金融核实，既有 pending、清单状态、来源不能据此改成功。

`receipt: true` 只用于明确是奖励到账而非可花掉额度的既有条目；原 key、历史用量不得删除，原用量不得猜成到账记录。房券及定级房晚、积分不能互换。来源仍按既有规则逐项核对。


## 定向优惠入口与适用版本（2026-12-24）

Amex Offers、Chase Offers、My Wells Fargo Deals 的目录说明使用 `offerProgram` 标识优惠计划，保留现有稳定 key。整组定向优惠不提供“已登记”总开关；个人商家、金额、条件和有效期只在私人 `Card.merchantOffers`，不能搬到公开目录或核查提示词。金融核查不更新个人优惠。 每页只有底部一个录入按钮，说明行不重复提供；明确选定一张卡时可按其计划建议表单来源，多卡时不猜来源或登记状态。

通用优惠计划的公开说明及链接集中在 `src/data/offerPrograms.js`，范围匹配在 `src/core/offerPrograms.js`。新产品沿已公开的发卡行范围匹配，Wells Fargo 仅使用已确认的普通个人卡范围，Macy’s Amex 使用独立渠道；未知发行范围、Apple Card、门店融资卡和迁移资格不明的 Discover 不凭网络或 bank 字样猜测。集中生成的 `offerProgram:<id>` 行不算已领取福利或金融核实成功；没有同计划说明才补，既有说明的序号、稳定 key、核对引用不动。更新规则必须有公开依据，不能为了填齐界面而保证每个账户有活动。

账户领取的具体活动（如 Venue Collection 餐饮优惠）不当成每张卡固定自带权益。已存在的说明加 `manualOffer: true`，保留原 key、说明序号和核对引用供历史资料使用，但不生成权益行、登记按钮、待办或别名补充说明；实际条款仅在私人 `Card.merchantOffers` 手动记录。不得由旧登记布尔值自动生成或迁移优惠，也不得让后台补证去掉此分类标识。

同一 `optGroup` 是不同适用版本。界面显示当前选用、另一版本及切换提示，继续由原 `setOpt` 互斥；不能因界面整理而合并额度、搬移用量或替用户确认资格。Boundless 仅调整两套航空活动的标题可辨识度，金额、期间、登记方式、资格和原 key 不变。
