# 模块和接口

各模块对外的函数。页面只调这些，不自己算；改了接口把这里一起改。参数里的 `day` 一律是本地日期 `'YYYY-MM-DD'`（页面传 `todayDay()`，测试传固定的日子），`lang` 是 `'zh-Hans' | 'zh-Hant-TW' | 'en'`。
core 里改数据的函数（`addUse`、`saveCard`……）直接改传进来的 `state`，页面在 `ctx.mutate(s => …)` 里调；写记录一律用 `store.js` 的 `writeRecord`。

## src/data（内置资料，格式见 docs/CATALOG.md）

- `l.js`：`L(en, zhHans, zhHantTW)` → 冻结的 `{ en, 'zh-Hans', 'zh-Hant-TW' }`
- `categories.js`：`CATEGORIES`（显示顺序）= `[{ key, parent }]`；`QUICK_CATS`（概览上的八个）
- `issuers.js`：`ISSUERS`；`programs.js`：`PROGRAMS`；`cards-*.js`：各自的 `CARDS`
- `catalog.js`：`CARDS`（全部，按发卡行、名字排；每张合上 `checks.js` 的 `verified`、`check`）、`ISSUERS`、`PROGRAMS`、`CATEGORIES`、`QUICK_CATS`、`COVERAGE`、`CATALOG_VERSION`
- `checks.js`：`CHECKS`（卡 id → 最近一次联网核对 `{ ok, at, result, open }`）、`SHARED_CHECKS`（共用的实体 `'program:<键>'`、`'issuer:<键>'`、`'deposit:<id>'` → 同样的记录）；`tools/catalog-checks.mjs apply` 写，不手改
- `deposits.js`：`DEPOSITS`（公开的存款产品：官方名称、品牌、银行、类型、`match` 候选字样、官方参考 APY；格式见 CATALOG「存款产品」）
- `coverage.js`：`COVERAGE`（核对清单：`'card:<id>'` → `{ at, items: [{ name, src, kind, local, status, note? }] }`，官方完整清单的每一项对上本地哪一项；写法见 CATALOG「核对清单」）

## core/days.js（日期）

| 函数 | 说明 |
| --- | --- |
| `isDay(s)` | 是不是合法的 `'YYYY-MM-DD'`（2 月 30 日不算；年份 1900–2999） |
| `todayDay(now = new Date())` | 本机的今天 |
| `dayNum(s)` / `fromNum(n)` | 日期 ↔ 从 1970-01-01 起的日子数（UTC 算，不受夏令时影响）；不合法 → `NaN` / `''` |
| `addDays(s, n)`、`addMonths(s, n)`、`addYears(s, n)` | 加减；月底对齐（1/31 + 1 个月 = 2/28 或 2/29；2/29 + 1 年 = 2/28） |
| `diffDays(a, b)` | `b − a` 的天数 |
| `wholeMonths(a, b)` | a 到 b 的整月数（不满一个月不算；b 早于 a 是负数）。2026-12-03 → 2028-07-28 = 19 |
| `cmpDay(a, b)` | 比较（`''` 排最后） |
| `anniversaryOnOrBefore(mmdd, day)` / `anniversaryAfter(mmdd, day)` | 不晚于 day 的最近一个周年日 / 晚于 day 的下一个（2 月 29 日在平年是 2 月 28 日） |
| `heldFor(from, to)` | `{ years, months }`（整月） |
| `fmtDate(s, lang, { year = true })` | 2026年12月3日 / Dec 3, 2026；`year: false` → 12月3日 / Dec 3 |
| `fmtMonth(s, lang)` | 2026年12月 / Dec 2026 |

## core/money.js（钱和数）

| 函数 | 说明 |
| --- | --- |
| `fmtUsd(n, { cents = 'auto' })` | `$1,234`、`$12.50`（有零头才写两位小数；`cents: true` 总写）；`null` → `''` |
| `fmtRate(n)` | 利率：3.5 → `3.50%`，0.001 → `0.001%`，0.0105 → `0.0105%`（至少两位小数，多的照写，最多 4 位） |
| `fmtTimes(rate, unit)` | 攒点倍数：`14x`、`1.5x`；返现 `3%` |
| `readMoney(text)` | 输入框的字 → 美元数（认 `$1,234.5`、`1234`；负数、不是数 → `null`；最多两位小数） |
| `readNumber(text, { min, max, int })` | 输入框的字 → 数或 `null` |

## core/catalog.js（查内置资料）

| 函数 | 说明 |
| --- | --- |
| `product(id)` | 资料库里的一张卡；没有 / `''` → `null` |
| `allProducts()` | 全部（按发卡行、名字排） |
| `text(l, lang)` | 取一段字：`L` 对象按语言取（缺了退到 en、简体）；字符串原样；`null` → `''` |
| `issuer(key)`、`program(key)` | 发卡行、积分；没有 → `null` |
| `catChain(cat)` | 类别和它的上级：`hilton` → `['hilton', 'hotels', 'travel']`（不含 `other`） |
| `searchProducts(query, lang)` | 搜资料库：英文名、短名、中文叫法、发卡行，大小写、简繁、全角半角都不管；空的 → 全部 |
| `productMatch(name, issuerText)` | Notion 的卡名 → `{ id, how: 'name' \| 'alias' \| '', cands: [{ id, why: 'formerly' \| 'several' \| 'similar' }] }`：只有一字不差（去掉发卡行和 Card / Visa 这些字以后）、只对上一张的才自动连（`id`），别的给候选（规则见 DATA_MODEL「Notion 导入」） |
| `matchProduct(name, issuerText)` | 只要自动连上的 id（`productMatch(…).id`） |
| `namesProduct(name, issuerText, id)` | 这个名字是不是就是这张资料库的卡（复核旧版连上的卡用） |
| `productBenefitDefs(prod)` | 这张卡的福利，按 `key` 合起来：`[{ key, versions: [def…]（按 from 排） }]` |
| `catalogStats()` | `{ cards, verified, unverified, newest, oldest, version, tried, pending, byResult }`（verified 的日期范围；tried 最近一次核对的日子，pending 最近一次没核对成功的张数；`byResult: { ok, partial, failed, never }` 按每张卡最近一次核对的结果数，设置 → 关于用它） |
| `productFee(prod, day)` | 资料库这张卡在 day 那天的年费（`fees` 里以前的年费 → 现在的） |
| `productChanges(prod)` | 资料变动，新的在前 |
| `perkText(p)` / `perkKind(p)` / `perkGroups(prod)` | 取权益说明原文、显式性质和六类分组（已关卡的说明列表用：一条说明写一次，拆开的部分不重复整句，和别的说明重复的不写）；兼容旧 `status`→`travel`、未分类旧扩展→`service`。原序号 `i` 保留，攒点／兑换说明不进权益分组 |
| `useCatalog(list)` | 测试用：换成编的几张卡（不传换回真实资料）。测试不要依赖真实资料里某张卡的具体福利 |
| `allIssuers()` | 全部发卡行（键 → 发卡行） |
| `sharedCheck(key)` | 共用实体（`'program:ur'`、`'issuer:amex'`、`'deposit:<id>'`）最近的联网核对；没核对过 → `null` |
| `checkKind(ok, ch)` / `sharedKind(entity)` | 一份核对记录是哪一种：`ok` / `okThen` / `okThenFailed` / `partial` / `failed` / `never`（卡片页、账户页的「资料来源与核对详情」标题旁用） |
| `usePrograms(map)`、`useSharedChecks(map)` | 测试用：换成编的积分计划、共用实体的核对记录（不传换回真实的） |
| `coverageOf(key)` | 一个实体（`'card:<id>'`）的核对清单；没对照过 → `null` |
| `productCoverage(prod, day)`（后台核对、测试用，卡片页不用） | 这张卡和官方清单对照的结果：没对照过 → `null`；不然 `{ at, handled, missing, orphans, untracked }`（`missing` 官方列了还没处理 / 没能确认的，`orphans` 本地有、清单里没对上的） |
| `useCoverage(map)` | 测试用：换成编的核对清单（不传换回真实的） |
| `productBank(prod, day)` | 资料库的卡 / 存款产品在 day 那天的银行 `{ bank, pending, done }`：只认实际生效（`effective ≤ day`）的换银行，公告了、预计了的放在 `pending` |
| `deposit(id)`、`allDeposits()`、`useDeposits(list)` | 公开的存款产品；没有 → `null`；测试用：换成编的几个 |

## core/cards.js、core/accounts.js 里的名字和发卡行（第五批）

| 函数 | 说明 |
| --- | --- |
| `setNameStyle(style)`、`showsOfficial()` | app 每次画页面前按同步的设置 `names` 定：`'official'` 时连着资料库、没关掉的卡和账户显示官方名称（和 `setLang` 一样是全局的） |
| `cardName`、`cardShort`、`officialName` | 名字（跟着上面的设置）；官方名称（没连资料库 → `''`） |
| `issuerFollows(card)`、`cardIssuer(card)`、`bankInfo(card, day)` | 发卡行跟不跟资料库（`bankMode`，没选过的按写的字认）；发卡行的字；卡片页那一格 `{ brand, bank, recorded, pending, done }` |
| `accountName`、`accountOfficialName`、`bankFollows`、`accountBank`、`accountBankInfo` | 账户的同一套（选了公开产品才跟随） |

## core/deposits.js（银行账户和公开存款产品）

| 函数 | 说明 |
| --- | --- |
| `depositOf(acc)` | 账户选了的公开产品（`acc.product`）；没选、资料库里没有 → `null`（不按银行名猜） |
| `depositCandidates(acc, list?)` | 候选：账户「银行」那一格写着产品 `match` 的字样（整个词）→ 类型一样的在前、再按名字；已经选了的没有候选 |
| `followable(acc, dep?)` | 能不能跟随官方利率 `{ ok, why }`：`why` 是 `unlinked` / `cd` / `none`（没核对）/ `unclear`（核对过、官网的数没确认下来）/ `promo` / `tiers` / `cond` |
| `accountRate(acc, dep?)` | 账户利率那一格：`{ value, at, follow, blocked }`（选了跟随而且能跟随 → 官方的；不然自己记的 `apy`，`blocked` 说为什么跟随不了）。账户列表、账户页都用它，数一样 |
| `rateCompare(acc)` | `{ rate: accountRate, official: { value, seen, from, cond, tiers, promo, src } \| null, same, showValue }`：跟随着、或者自己记的和官网一样时，「官方参考 APY」不再写一遍数（`showValue` false）；条件照写 |

## core/coverage.js（两个方向的核对清单）

只管规则（对照、判定），清单本身在 `src/data/coverage.js`。

| 函数 | 说明 |
| --- | --- |
| `ITEM_KINDS`、`ITEM_STATUS` | `credit` / `perUse` / `spend` / `info` / `unknown`；`mapped` / `info` / `untracked` / `missing` / `unconfirmed` |
| `cardRefs(prod, day)` | 一张卡在本地要对上的项目：`fee`、`name`、`bank`、`benefit:<key>`（day 那天还没结束的，同一个 key 一项）、`earn:<key 或序号>`、`goal:<key>`（还没结束的消费达标）、`perk:<序号>` |
| `programRefs(prog, day)`、`issuerRefs(iss)`、`depositRefs(dep)`、`merchantRefs(m)` | 积分（`name`、写了的 `expiry`、`redeem:<序号>`、`partner:<序号>`、还在的 `promo:<序号>`）、发卡行（`name`、`rule:<序号>`）、存款产品（`name`、`bank`、`apy`）、商家（`channel:<买法>`、`rule:<序号>`）的本地项目 |
| `entityRefs(key, cat, day)` | 实体键（`card:`、`program:`、`issuer:`、`deposit:`、`merchant:`）→ 本地项目；资料库里没有 → `null` |
| `coverageProblems(cov, refs)` | 写法的问题（一条一句）：`at`、名字、https 来源、`kind`、`status`、对上的本地项目要有、暂不追踪要写 `note` |
| `coverageGaps(cov, refs)` | `{ missing, orphans, untracked, handled }`；没有清单 → `missing`、`orphans` 是 `null`（不知道） |
| `coverageComplete(cov, refs, day)` | 两个方向都对照完：`at === day`、写法对、没有 `missing` / `unconfirmed`、本地每一项都对上 |

## core/periods.js（期）

| 函数 | 说明 |
| --- | --- |
| `PERIODS` | `['month', 'quarter', 'half', 'year', 'cardYear', '4y', 'once']` |
| `anchorOf(card)` | 卡年的周年日 `'MM-DD'`：`card.anniv` → `openDate` 的月日 → `''` |
| `windowOf(period, day, { anchor })` | 包含 day 的那一期 `{ start, end }`（都包含）；`cardYear` 没有周年日、`4y` → `null`；`once` → `{ start: '1900-01-01', end: '2999-12-31' }` |
| `prevWindow(period, win, { anchor })` | 前一期 |
| `resetOf(win)` | `end + 1 天`；`once`（end 是 2999-12-31）→ `null` |

## core/benefits.js（福利）

一张卡的福利 = 资料库的（`productBenefitDefs`）+ 自己加的（`card.extra`），每个 `key` 一项（`Def = { key, source: 'catalog' | 'extra', versions: [def…] }`，自己加的只有一个 version）。

| 函数 | 说明 |
| --- | --- |
| `benefitDefs(card, { hidden = false })` | 这张卡的福利（默认不含隐藏的；`hidden: true` 只要隐藏的） |
| `versionOn(def, day)` | 那天生效的那一条（`from` ≤ day ≤ `until`，重叠的取 `from` 最晚的）；没有 → `null` |
| `versionIn(def, win)` | 和一段时间有重叠的里 `from` 最晚的那一条（算这一期用 `versionOn`） |
| `benefitStatus(state, card, def, day)` | 这一期的样子：`{ def, version, win, resets, ends, starts, daysLeft, cap, unit: 'usd' \| 'count', used, left, full, uses, state }`。`win` 已经和那一条的生效区间取过交集（只是资格、说明、渠道换了的前后几条先连成一段，同一期一份额度，见 DATA_MODEL「期」）；最后一期 `resets` 是 `null`、`ends` 是最后一天；`notYet` 的 `starts` 是哪天开始。`state`：`'ok'`；`'needAnchor'`（卡年但没填开卡日期）；`'ended'`（已经不提供）；`'notYet'`（还没生效）；`'optIn'` / `'optOut'`（只有部分持卡人才有、还没确认 / 说了没有）；`'firstYear'`（续卡后才发的、现在是开卡那一年，`resets` 是第一个周年日）；`4y` 的 `'available'`（4 年内没用过）/ `'cooldown'`（用过了，`resets` 是能再用的日子） |
| `cardStatuses(state, card, day, { hidden = false })` | 一张卡所有福利的 `benefitStatus`（`ended`、`notYet`、`optIn`、`optOut` 的不列） |
| `endedStatuses(state, card, day)` | 已经结束的福利（在这张卡的时间里有过的；产品变更以前那张卡的也在这里）：卡片页「已结束的福利」 |
| `optStatuses(state, card, day)` / `setOpt(state, cardId, key, true \| false \| null, now)` | 只有部分持卡人才有的福利（资料库 `who` 不是 all，含 `qualify` 满足条件才有）：要确认的（`optIn`）和说了没有的（`optOut`）；确认有 / 没有 / 改回没确认。`key` 用 `benefitStatus` 给的 `optKey`：一般是福利的 key，每期重新确认的（`confirm: 'period'`）是 `key@这一期本来的第一天`（`optKeyFor(def, version, win)`） |
| `allStatuses(state, day)` | 在用的卡（`active`、`spending`、没删除；AU 副卡不算）所有没隐藏的福利里能用的和在等 4 年的：`[{ card, status }]` |
| `benefitInventory(state, day)` | 福利页完整目录：在用卡含 AU，保留除 ended 外的全部状态和券；不按联网核对结果过滤，不等于可用额度汇总 |
| `expiresOf(status)` | 这一期到哪天为止还能用：`resets`，或者 `ends` 的第二天；都没有 → `null` |
| `byReset(rows)` | 按 `expiresOf` 分组、从早到晚：`[{ resets, ends, rows }]`（`ends`：这一组全是那一期以后就没有了的，组名写「哪天结束」；`resets` 是 `null` 的：没有截止的一次性、4 年内能用的，放最后） |
| `expiring(rows, day, within = 31)` | 还有剩、`within` 天内重置或结束的，按日子、卡名排 |
| `leftTotal(rows)` | `{ usd, items }`：还剩多少美元、几项没用完（按张数的算项数不算钱） |
| `historyPage(state, card, def, day, n = 8)` | 以前的每一期：`{ rows: [{ win, version, cap, used, unit, uses }], more }`（近的在前，每一期按当时生效的那一条；最早到开卡那一期，没填开卡日期的到记过的最早一笔；`more` = 更早的还有） |
| `history(state, card, def, day, n = 8)` | `historyPage` 的 `rows`，只要 `{ win, cap, used, unit }` |
| `strayUses(state, card, def, day)` | 落在哪一期都不算的记录：`[{ use, why }]`，`why` 是 `'date'`（日期认不出）/ `'early'`（早于开卡）/ `'off'`（那天没有这个福利）/ `'prior'`（早于资料库写的最早一条、那一条写着 `prior`：那时也有，旧条款没核实——页面不说日期填错了；`priorOn(def, day)` 判断）/ `'later'`（这一期以后）/ `'first'`（续卡后才发的、记在开卡那一年）/ `'anchor'`（卡年、没填开卡日期） |
| `usableOn(card, def, day)` | 那天能不能记这一项：有生效的规则、不早于开卡日期 |
| `usedInYear(state, card, year)` | 那一年用掉的：美元的加起来，按张数的 × `worth` |
| `yearReturns(state, day)` | 有年费的在用的卡：`[{ card, fee, used }]`（今年用掉的福利，按年费从大到小；概览「今年回报」） |
| `usesOf(state, cardId, key)` | 记过的每一笔（没删除的，新的在前） |
| `validateUse({ amount, date })` | 有问题 → 文案键（`ben.err.amount`、`ben.err.date`），没有 → `null` |
| `addUse(state, { card, benefit, date, amount, note }, now)` | 记一笔，返回记录；金额 / 日期不对、卡不在了 → `null`，什么也不改。金额可以直接传输入框的字 |
| `updateUse(state, id, { date, amount, note }, now)` | 改一笔：`id`、卡、福利、`createdAt` 不变；金额 / 日期不对、删掉了 → `null`；内容没变不盖新时间（那天有没有这个福利由页面先用 `usableOn` 查：原来就记错日子的那一笔只改金额也能存） |
| `removeUse(state, id, now)` | 软删除一笔，返回删除前的记录 |
| `setHidden(state, cardId, key, hidden, now)` | 隐藏 / 取消隐藏资料库的一项 |
| `validateExtra(input)` / `addExtra(state, cardId, input, now)` / `updateExtra(state, cardId, key, patch, now)` / `removeExtra(state, cardId, key, now)` | 自己加的福利（`input = { name, value, count, period, note }`） |

## core/cards.js（信用卡）

| 函数 | 说明 |
| --- | --- |
| `CARD_STATUS` | `['active', 'spending', 'closed']` |
| `liveCards(state)` / `openCards(state)` | 没删除的 / 在用的（`active`、`spending`） |
| `cardName(card)` / `cardShort(card)` | 名字：`name` → 资料库的 `name`（`cardShort` 用 `short`）→ `''`（页面写「未命名信用卡」） |
| `cardIssuer(card)` / `issuerKeyOf(card)` | 发卡行的字 / 分组用的键 |
| `cardFee(card)` / `isBusiness(card)` | 年费（`null` = 不知道）/ 是不是商业卡 |
| `cardFace(card)` | 卡面的两个颜色（资料库的 → 发卡行的颜色 → 灰） |
| `faceInk(colors)` | 卡面上用浅字还是深字：`'light' \| 'dark'` |
| `endingText(ending)` | `…1357`；不是数字开头的原样 |
| `status524(card, day)` | `{ kind: 'business' \| 'au' \| 'in' \| 'out' \| 'unknown', drop, months }`（规则见 DATA_MODEL「Chase 5/24」） |
| `summary524(state, day)` | `{ count, countAU, rows: [{ card, drop, au }], under5, unknown }`：`under5` 是哪天起不算 AU 的少于 5 张（已经少于 5 → `null`）；`unknown` 是该计入、但缺开卡日期的有几张（不当成 0，也不认定计入） |
| `nextFee(card, day)` | 下一次大概扣年费的日子；不扣 → `null` |
| `feeDateGap(card)` | 扣费日算不出时缺什么：在用、有年费、既没有开卡日期也没写卡年起点 → `'anchor'`；别的 → `''` |
| `deadlineOf(b, openDate)` | 达标截止 `{ by, kind: 'set' \| 'est' \| 'ask' \| '', late, need: 'openDate' \| 'date' \| '' }`（开卡奖励、开户奖励都用；天数 `addDays`、月数 `addMonths`，不互相换算；`need` 说算不出时缺的是开卡 / 开户日期还是要自己填截止日） |
| `BONUS_STAGES`、`stageOf(b, check)`、`bonusProgress(stage)`、`stageRequired({ had, has, stage })`、`subStage(card)`、`hasSub(card)` | 奖励进度（开卡、开户共用）：unknown / unmet / qualified / received ↔ `met` / `paid`；新写的奖励要明确选（`stageRequired`） |
| `perkInfo(b, openDate, day)` | offer 附带的权益到哪天：`[{ key, name, months, days, end, kind: 'set' \| 'est' \| '', left }]`（按自己的开卡 / 开户日期算，`until` 写了按它；开卡、开户奖励都用） |
| `holdInfo(b, openDate, day)` | 条款写的持有要求：`{ date, months, days, note, left }`；什么都没写 → `null` |
| `checkOfferExtra(err, b, pre)`、`cleanOfferExtra(b, prevPerks)`、`reqHintsOff(prev, before, after)` | 编辑页交来的依据、持有要求、附带的权益：检查（错误键 `pre + 'holdMonths'`、`pre + 'perks'`……）、整理成存的样子；改了「要求」就在 `hintsOff` 记 `'req'` |
| `subInfo(card, day)` | `{ state: 'none' \| 'active' \| 'done' \| 'missed' \| 'unknown', offer, req, spend, months, days, by, byKind, need, spent, left, pct, daysLeft, paid, got, check, qualified }`（进度以明确选的 `met` 为准，以前的记录照旧；`qualified` 已达标只等到账）（unknown = 到账没有不知道；check = 到账是旧版推断的） |
| `feeSource(card)` | 年费从哪来：`'mine' \| 'catalog' \| 'au' \| 'unknown'` |
| `cardSections(state, { group: 'issuer' \| 'opened' })` | 列表：`{ open: [{ key, title, cards }], closed: [card…] }`（按发卡行：发卡行按名字排，组里按开卡日期；按开卡时间：一组，新开的在前） |
| `cardTotals(state, day)` | `{ open, fees, s524: summary524(...) }`（`fees` 是在用的卡年费合计） |
| `blankCard(productId)` | 新卡的默认值 |
| `validateCard(input)` | `{ 字段: 文案键 }`，没问题是 `{}` |
| `saveCard(state, input, now)` | 新建或改（保留 `createdAt`），返回存好的 |
| `setSpent(state, id, spent, now)` / `setSubPaid(state, id, paid, day, now)` / `markSubDone(state, id, day, now)` | 开卡奖励的「更新已花」、到账没有（`'yes' \| 'no' \| ''`，去掉复核项 `'paid'`）、「标记为已到账」（= `setSubPaid` 的 `'yes'`） |
| `saveCard` 的 `change: { date, note }` | 改了连着的资料库的卡、而且是产品变更：记进 `changes`（开卡日期不动）；`check` 给了就照页面的，不然按改了什么去掉复核项 |

## core/accounts.js（银行账户）

| 函数 | 说明 |
| --- | --- |
| `ACCOUNT_STATUS`、`ACCOUNT_KINDS` | 见 DATA_MODEL |
| `liveAccounts(state)` | 没删除的 |
| `accountName(acc)` | `name` → `''`（页面写「未命名账户」）；设置选了官方名称时连着公开产品、没关户的写产品的官方名称 |
| `safeInfo(acc, day)` | `{ kind: 'closed' \| 'safe' \| 'wait' \| 'unknown', date, days }` |
| `bonusInfo(acc, day)` | `{ state: 'none' \| 'pending' \| 'qualified' \| 'done' \| 'unknown', amount, req, months, days, by, byKind, daysLeft, payBy, payKind, payDays, payLeft, paid, got, check }`（pay* 为旧版兼容保留，不再决定界面、状态或提醒） |
| `clearSub(state, id, now)`（core/cards.js）、`clearBonus(state, id, now)` | 「无开卡 / 开户奖励」：奖励整个清空、记 `none: true`，刚开卡消费中 / 等待奖励入账的改成正常，复核项 `paid` 去掉；不在了 → null |
| `bonusStage(acc)`、`bonusProgress(stage)`、`setBonusStage(state, id, stage, day, now)` | 奖励阶段 unknown / unmet / qualified / received；对应达标、到账值；详情页一步推进或直接更正，清掉后一步的日期，支持撤销 |
| `rateText(acc)` | `3.50% APY`；没有 APY 用 `rateNote`；都没有 → `''`（账户利率；官网公开的 `pubApy` 另写） |
| `closeInfo(acc, day)` | 关户提醒：`{ kind: 'closed' \| 'unknown' \| 'wait' \| 'met', own: { days, date, left }, terms: holdInfo 的结果 \| null, until, last, bonus: 'pending' \| 'unknown' \| '' }`（自设、条款分开；`until` 是还没到的已知日子里晚的那个，只用来提醒先别关）；`hasBonus(acc)` 有没有开户奖励的记录（金额、要求、Promo Code、`met` 这个键、已到账、等待奖励入账有一样就算；只有 `paid: 'no'` 不算），账户页、关户提醒、概览、编辑页一个口径 |
| `accountSections(state)` | `{ pending: [acc…], open: [{ key, title, accounts }]（按银行）, closed: [acc…] }` |
| `accountTotals(state)` | `{ open, pending, closed }` |
| `blankAccount()`、`validateAccount(input)`、`saveAccount(state, input, now)`、`setBonusPaid(state, id, paid, day, now)`、`markBonusDone(state, id, day, now)` | 同信用卡 |

## core/overview.js（概览）

| 函数 | 说明 |
| --- | --- |
| `actionItems(state, day, lang)` | 待办（规则见 DATA_MODEL「概览的待办」）：`[{ kind, col, id, key?, date, days, vars }]`，`kind` 是 `'sub' \| 'subMissed' \| 'subAsk' \| 'fee' \| 'accLate' \| 'accBonus' \| 'perk' \| 'safe' \| 'reminder' \| 'review'`（review 的 `col` 是 `'review'`、`id` 是 `''`）；`vars`：`name`、`date`（按 lang 写好的，今年的不带年份）、`days`（有正负）、`n`（绝对值），sub 还有 `offer` `spend` `spent` `left` `met` `est`，fee 有 `fee`，accBonus / accLate 有 `amount` `req` `payBy`（accBonus 还有 `stage`），safe 有 `safeDays` `paid`，reminder 有 `text`，review 有 `n`。页面用 `t('ov.item.' + kind, vars)` 写字 |

## core/earn.js（用哪张卡）

| 函数 | 说明 |
| --- | --- |
| `cppDefault(program)` / `cppOf(state, program)` | 默认 / 现在的每点美分（设置 `cpp.<program>` 优先） |
| `visaOnly(cat)` | 这个类别是不是只排 Visa 卡（Costco、Costco 加油） |
| `setCpp(state, program, value, now)` | 改估值（`null` = 恢复默认） |
| `ruleFor(product, cat)` | 这张卡在这个类别（含上级，最后 `other`）倍数最大的那条规则 |
| `rulesOf(card)` / `programOf(card)` | 这张卡的攒点规则（资料库的；没连的是自己写的）、攒的积分 |
| `cardRow(state, card, cat, day, { keep })` / `centsForCard` / `unitForCard` / `byValue` | 一张卡在一个类别的那一行（bestCards 和查商家共用；`keep` 只用这些规则：按付款方式去掉要 Apple Pay 的那条）；`storeCardCount` 在用的商店卡几张 |
| `bestCards(state, cat, day)` | `[{ card, rule, rate, unit: 'x' \| 'pct', program, cpp, cents, cap, after, maybe, channels, skipped }]`（`after`：上限用完以后这一类按几倍 `{ rate, cents }`，从结构化规则算，算不出是 `null`），按 `cents`（每美元值几美分，含 `boost`）从大到小；Costco、Costco 加油只排 Visa 卡；`portal: true` 的只在「发卡行旅行网站」这一类排（别的类别进 `channels`；只对某几种旅行的 `portalFor` 在这一类进 `maybe`、只在那几类进 `channels`）；`cond` 的、待激活的进 `maybe`；上限用完了、没激活的进 `skipped`；`cap` 是排名那条的上限（`{ key, usd, per, win, spent, full, left }`） |
| `unrankedCount(state)` | 在用的卡里没有攒点资料（不参与比较）的有几张 |
| `earnRows(state, card, day)` | 卡片页「怎么攒点」：`[{ rule, rate, unit, cents, pick, cap }]`（每期自己填的在最前，按倍数从大到小，`other` 最后；`pick` 是 `{ win, pick }` 这一期填了什么） |
| `pickCovers(rule, cats)` | 填的这几类实际算哪些类别（加上 `pick.also`） |
| `pickWindow(rule, day)` / `pickOn(card, rule, day)` / `setPick(state, cardId, ruleKey, { cats, active }, day, now)` | 每期自己填的类别：这一期是哪一段、这一天用哪一次填的、填（`cats` 空 = 清掉；只留能选的、最多 `n` 个；同一期再填是换掉） |
| `suggestPeriod(last, day)` | 账单年度过去了：按上一期一年一年推到包括今天的那一期（面板的建议） |
| `capShared(rule)` | 上限是不是几类合用的（`limit.key`、好几类、`other`、每期自己选不止一类）：「用哪张卡」写「和别的类别合计」 |
| `capOf(card, rule, day)` / `validateCapUse(rule, input, day)` / `setCapUse(state, cardId, key, { spent, full, start?, end? }, day, now)` | 上限这一期的样子（账单年度：`userPeriod`、`pending` 起止待确认、`last` 上一次填的那一期）、检查（`earn.capErr`、`earn.err.cap*`）、记这一期花了多少（空 = 不知道；账单年度要照账单填起止；写错了 → `null`） |
| `validateEarnRule(input)` / `saveEarnRule(state, cardId, key, input \| null, now)` / `setProgram(state, cardId, program, now)` | 没连资料库的卡自己写的攒点规则（`key` 是 `null` = 加，`input` 是 `null` = 删；错误键 `earn.err.rate` / `earn.err.cats`）、攒的积分 |

## core/merchants.js（查商家；资料在 src/data/merchants.js）

| 函数 | 说明 |
| --- | --- |
| `merchantCards(state, key, { channel, cond, day })` | 一家商家、一种买法：`{ merchant, channel, rows, refused, unknownNetwork, stores, asks }`。这种买法的类别每张卡都比，`paths` 写明了的卡另外按那一类比（取高的一条、不相加；行里 `cat` 是实际按的类别、`basis` 是 `named` / `derived` / `null`），没写这张卡的那一类更划算的进 `maybe`（`why: 'cat'`）；`unsure` 的买法只按它的类别算，别的买法更划算的进 `maybe`（`why: 'channel'`）。每一行 `source` 是 `merchant`（商家专属）或 `category`（按 `cat` 这一类；`catRow` 是这张卡在这一类的那一行，页面照它的规则写实际对上的类别或「按基础倍数」）；刷不了的（`accept` 不收）、不知道卡组织的、别家的商店卡不排；`cond.prime` / `cond.pay` 不知道的按保守的算，更划算的写进 `maybe`（`why: 'prime' \| 'applePay'`）；商家规则看 `from` / `until`、`need`、结构化上限；`asks` 是会影响结果的条件 |
| `search(query, names, mine)` | 搜商家（名字、别名，中英文、简繁、全角半角、大小写不管）、自己记的商家（`mine`：`myMerchants(state)`，按名字认）和类别（`names`：三种语言的类别名）：`{ merchants, cats, mine, items }`，`items` 合在一起排（整个对上 > 开头对上 > 包含；一样时资料库的商家在前，再是自己记的，再是类别） |
| `myMerchants(state)`、`myMerchantOf(state, id)` | 自己记的商家（没删的，按名字排）；找一条，没有 → null |
| `validateMyMerchant(state, input)`、`saveMyMerchant(state, input, now)`、`removeMyMerchant(state, id, now)` | 检查（名字要写、类别要认得；新建或改名不与资料库重名，旧记录名字不变仍可编辑 → `{ name?, cat?, catalog? }`）；存（有错 → null；有 id 改那条，没有新建 `m_`）；软删除 |
| `merchantOf(key)` / `allMerchants()` / `useMerchants(list?)` / `searchKey(s)` | 取一家、全部；测试换成编的商家（不传 = 换回内置的）；搜索用的归一化 |

## core/vouchers.js（券）

| 函数 | 说明 |
| --- | --- |
| `isVoucherDef(def)` | 这一项福利是不是券（资料库 `voucher: true`，自己加的勾了「一张张记」）；`benefits.js` 里也有，`allStatuses` 不列券 |
| `voucherState(v, day)` / `voucherDaysLeft(v, day)` | `'open' \| 'used' \| 'expired'`；还有几天到期（到期那天是 1；不能用的、没填到期日的 → `null`） |
| `vouchersOf(state, cardId, key \| null, day)` | 这张卡这一项的券：能用的在前（到期早的在前），用过的、过期的在后 |
| `validateVoucher(input)` / `addVoucher` / `updateVoucher` / `useVoucher(state, id, day, now)` / `removeVoucher` | 检查（`vch.err.*`）、收到一张、改、用掉了、删（软删除） |
| `convertUse(state, usageId, input, now)` | 以前按张数记的一笔补成券（几张补几张，那一笔软删除；没填的日子空着） |
| `voucherPeriod(state, card, def, day)` | `{ status, expected, received, missing }`：这一期预计发几张、记了收到几张 |
| `voucherRows(state, day)` / `expiringVouchers(state, day, within = 60)` | 福利页、概览的券：每一张能用的一行 + 在用的卡这一期还没记收到的一行；快到期的（按每一张的到期日） |
| `SUB_KEY` / `subVoucherExtra(card)` / `linkableExtras(card)` | 开卡奖励的券：固定的 key `x_sub`；这张卡记开卡奖励券的那一项（`source: 'sub'`，没有 → `null`）；能关联过来的（一张张记、还没关联的自己加的券） |
| `addSubVouchers(state, cardId, { name, count }, now, { another })` / `linkSubVouchers(state, cardId, key, now)` / `unlinkSubVouchers(state, cardId, now)` | 记开卡奖励收到的券（建 `x_sub` 或改已关联的那一项的名字、张数；`another` 或 `x_sub` 已被消费达标占用时另起 `x_sub2`……）；关联一项已有的（同一张卡原来关联的取消）；取消关联（券留着）。规则见 DATA_MODEL「开卡奖励的券」 |

## core/goals.js（消费达标）

| 函数 | 说明 |
| --- | --- |
| `goalDefs(card, day)` | 这张卡适用的规则 `[{ goal, since }]`：现在连着的资料库的卡的、没结束的（以后才开始的也列）；`since` 最近一次产品变更的日子 |
| `goalStatus(card, goal, day, since?)` | 这一期：`{ goal, state: 'ok' \| 'notYet' \| 'au' \| 'needAnchor', win, rec, spent, earned, got, pending, next, nextReward, done, unknownBasis, starts }`（卡片页、福利页同一个算法） |
| `cardGoals(card, day)` / `goalRows(state, day)` | 卡片页的「消费达标」；福利页的：在用的卡（含 AU，只列出来），每年自动到账的要记过一次才列 |
| `validateGoal(p)` / `setGoal(state, cardId, key, { spent, got, start }, day, now)` | 检查（`goal.err.*`）；记这一期的累计、到账次数（`open` 还能改起点）：AU、关掉的卡、还没开始、算不出这一期的不改，返回 `null` |

## core/notion.js（从 Notion 导入）

| 函数 | 说明 |
| --- | --- |
| `parseCsv(text)` | CSV → 行的数组（引号、引号里的换行和逗号、BOM 都认） |
| `readNotion(files, day)` | `files = [{ name, text }]` → `{ accounts: Item[], cards: Item[], unknown: [文件名…], skipped: [{ file, line, notes }] }`（按表头认是哪张表）。`Item = { kind, rec（要写进去的样子，整行原文在 rec.src）, label（Notion 里的名字）, file, line, match（卡：productMatch 的结果）, biz, notes: [{ field, kind: 'bad' \| 'raw' \| 'rest' \| 'basis' \| 'dates' \| 'note' \| 'differs', value }] }`；`day` 给了就拿 Notion 公式算的两列和钱夹算的对一下 |
| `planImport(state, parsed)` | `{ rows: [{ key, kind, item, status: 'new' \| 'same' \| 'deleted' \| 'maybe' \| 'dup', other, why, fills, actions, action }] }`（规则见 DATA_MODEL「导入的计划和写入」） |
| `actionOf(row, choices)` / `productOf(row, choices)` | 这一行最后怎么做 / 连哪张资料库的卡（预览里选的 → 默认的） |
| `applyImport(state, parsed, choices, now)` | 照选择写进去（写之前再算一遍计划），返回 `{ added, restored, filled, skipped }` |
| `foundCounts(plan)` | `{ accounts, cards }`：认出了几条（不算重复的行） |
| `parseDate(text)`、`splitName(text)` | 「May 17, 2023」→ `2023-05-17`；「Chase Freedom Flex (... 1234) [AU: Mom]」→ `{ name, ending: '1234', au: true, auNote: 'Mom' }` |
| `guessKind(name)` | 按账户名猜类型（Checking / Debit / Banking → checking，Saving(s) → savings，CD → cd，Money Market → mm） |

## core/ident.js（是不是同一条）

`identOf(kind, rec, name?)` → `{ name, ending, date, product }`；`sameIdent(a, b)`（名字或同一张资料库的卡 + 尾号 + 日期）；`maybeIdent(a, b)` → `'ending' | 'twin' | 'date' | null`；`endingKey(e)`。Notion 导入和「最近删除」恢复都用。

## core/review.js（需要复核）

| 函数 | 说明 |
| --- | --- |
| `reviewItems(state, day)` | `[{ kind: 'paidGuess' \| 'paid' \| 'fee' \| 'link' \| 'req' \| 'hint', col, id, name, open, hint?, fee?, req? }]`（规则见 DATA_MODEL「需要复核」） |
| `legacyReqOf(col, rec)` | 以前的条件原文里有、「要求」里没有的那几句（要问一次复核）；不用问 → `''` |
| `reviewFor(state, day, id)` | 一张卡 / 一个账户的 |
| `noteHints(col, rec)` | 笔记里的建议 `[{ id, field: 'paid' \| 'spent' \| 'by' \| 'payDays' \| 'change', value, got?, text }]`（点过忽略的不列） |
| `resolvePaid(state, col, id, paid, day, now)`、`resolveFee(state, id, fee \| null, now)`、`resolveLink(state, id, 'keep' \| '', now)`、`acceptHint(state, col, id, hint, day, now)`、`dismissHint(state, col, id, hintId, now)`、`acceptLegacyReq(state, col, id, now)` | 复核的几种做法（在 `ctx.mutate` 里调；「不用了」是 `dismissHint(…, 'req')`） |
| `paidGuessed(rec)` | 到账是不是旧版推断的、还没复核 |

## core/store.js、state.js、persistence.js、sync.js、backup.js、deleted.js

照 PickNest（见各文件开头）。集合是 `cards`、`accounts`、`usage`、`vouchers`，整理函数 `normalizeCard`、`normalizeAccount`、`normalizeUsage`、`normalizeVoucher`；`deleted.js` 列卡和账户（`DELETED_KINDS = ['cards', 'accounts']`，`usageWithCard(state, cardId)` 是卡恢复时一起回来的福利记录有几笔（记的每一笔和券），`restoreBlock` 只会是 `'gone'` 或 `null`；`restoreDup(state, collection, id)` 是现在没删除的里面和它一样的那一条（恢复前先问），没有 → `null`）；数据的版本是 `store.js` 的 `DATA_V`（2；v1 的照样能读，见 DATA_MODEL「版本」）；`backup.js` 的 `backupCounts` 是 `{ cards, accounts, usage }`（`usage` 算上券）；`sync.js` 没有图片（`createSync` 返回 `{ syncNow, checkRepo, readRemote, idle, status }`）。`core/dates.js` 只管「某一刻」的显示（`fmtWhen` 这些：同步时间、删除时间、上次备份），日历上的日子一律用 `days.js`。

## ui（共用部件）

| 文件 | 说明 |
| --- | --- |
| `dom.js` | `h`、`icon`、`toast`、`sheet`、`confirmDialog`、`topBar`、`pushFrame`、`backText`、`linkTo`、`download`、`copyText`（照 PickNest；图标见 `ICONS`） |
| `form.js` | `field`、`showErr`、`onEnter`、`discardGuard`、`closeThen`、`askDiscard`（问「放弃没保存的修改？」）、`isNewKey`、`isTextField` |
| `parts.js` | `pill(text, tone)`（`tone`: `ok` 绿、`warn` 琥珀、`hot` 红、`done` 紫、`muted` 灰）、`meter(used, cap, { label })`（进度条，`role=progressbar`）、`facts(rows)`（左边标签、右边值的一组）、`sec(title, kids, { foot, id, level })`（一节：组名 + 内容；`level: 3` 是大组里的小组，组名用 h3）、`fold(title, kids, { id, open, onToggle, mark, cls })`（收起来的一节：点组名展开，`mark` 是收着时组名旁的一句，比如「有待确认」；`onToggle(open)` 让页面记住开着没有） |
| `cardTile.js` | `cardFaceEl(card, { size: 'mini' \| 'hero' })`、`productFaceEl(prod, { size })`（小卡面左上角写发卡行的字样）、`bankTileEl(bank, { size: 'sm' \| 'lg' })`（认得出的银行：品牌色 + 名字字样，别的首字母）、`bankBrand(bank)`、`bankInitials(bank)`、`markPx(mark, width, max, min)` |
| `usageSheet.js` | `openUsage(ctx, cardId, key)`：记一笔的面板（这一期记的、以前每一期展开到每一笔、不在任何一期里的记录；每一笔就地改、删）；券的福利转到 `voucherSheet.js` |
| `voucherSheet.js` | `openVouchers(ctx, cardId, key)`：券的面板（可用几张、这一期预计 / 收到几张（一次性的写共几张、记了几张）、收到一张、用掉了、就地改、用过的 / 过期的、以前按张数记的「补成券」） |
| `goalSheet.js` | 消费达标：`goalText(status, lang, today)`（一行要写的字：右边、按什么期、下一个门槛、达标和到账、只算谁的、进度条；卡片页、福利页共用）、`openGoal(ctx, cardId, key, { onClose })`（记这一期的合格消费累计、到账次数、`open` 的起点；每年自动到账的只勾到没到账） |
| `perks.js` | `perkList(prod, lang, { extra, open, onToggle, fid })`：其他权益分会籍、保险与保障（默认收起）、服务（卡片页、福利页同一个画法；`extra(i)` 每一条后面加的，卡片页的待确认） |
| `earnEdit.js` | 卡片页「怎么攒点」的面板：`openPickSheet`（这一期的类别、激活了没有）、`openCapSheet`（上限这一期花了多少）、`openRuleSheet`（没连资料库的卡自己写的攒点规则） |
| `productPicker.js` | `pickProduct(ctx, { current })` → `Promise<string \| null>`（选了 → id，「自己填」→ `''`，关掉 → `null`） |
| `editPage.js` | 一整页编辑的外壳：`editPage(main, ctx, { title, draftKey, isNew, id, backTo, current, fix, build, validate, beforeSave, save, saved, gone, goneQ, remove, start })`（`beforeSave(input)` → `Promise<input | null>`：检查通过以后、存之前再问一句，编辑信用卡换了资料库的卡时问是改正还是产品变更；一行可以接好几个错误键，取有错的那个） → `{ onChange, flush, cleanup }`（顶栏「取消 · 标题 · 保存」、草稿、离开前问、保存时只把这一页改过的字段放到最新的记录上；见文件开头）；`build(form)` 里 `form.more(label, kids, open, keys)` 是收起来的「更多设置」（`details`：收起只是不显示，值照样在、照样存；保存时有错的格子在里面就展开、焦点按页面上的先后给第一个错的；回车跳格跳过收着的；`keys` 是里面几格的字段键或者返回它的函数，接着草稿改、草稿里改过其中哪一格时一打开就展开）；`focusAsked(form, focus, fids)`：地址带 `?focus=` 时焦点给那一格 |
| `reminders.js` | 提醒的编辑（`remindersField`，两个编辑页）和只读显示（`remindersView`，卡片页、账户页共用同一个样子） |
| `review.js` | `hintRow(ctx, item, opts)`（笔记里的一条建议：采用 / 编辑笔记 / 忽略）、`legacyReqRow(ctx, item, opts)`（以前的条件原文里的要求：补进要求 / 去编辑 / 不用了）、`paidActs(ctx, opts)`（到账的三个选择）、`editPath(item, focus)`（编辑页的地址，`?focus=notes` / `req`） |
| `sources.js` | 「资料来源与核对详情」里共用的几样（卡片页、查商家）：`srcLinks(list)`（出处链接，同一个网站好几页的编号）、`sharedCheckLine(entity, lang, channel?)`（积分计划、发卡行、商家自己的核对记录那一句）、`sharedOpenText(o, channel?)`、`sourceOf(url)` |
| `offer.js` | 开卡 / 开户 offer 里自己记的几项：`offerWorking` / `offerInput` / `offerSpecial`（记录 ↔ 编辑页工作副本）、`offerRows(form, pre, { kind, lang })`（编辑页里的依据、持有要求、原话、附带的权益）、`offerView(b, { openDate, today, lang, hold })`（详情页）、`holdText`、`legacyNote(form, key, input, req)`、`fixPerks` |
| `syncBadge.js`、`recovery.js` | 照 PickNest |

## tools（开发、每周核对用的命令行工具，不进 App）

- `benefits-review-holds.{json,mjs}`：公开实体的逐事实暂停配置与纯函数。`holdProblems` 查配置（每一项都要绑定至少一条清单事实，空的直接报错）；`releasedOn(h, day)` 合法解除（日期、公开网址、说明齐全）且那天已生效；`bindingProblems(coverage, day)` 没解除的绑定事实须在清单里且未确认，合法解除以后不再拦（结构测试按仓库记的这个实体最近一次核对的日子判断）；`holdsFor(entity, day)` 按日期及人工解除记录选取暂停；`reviewHoldBrief` 给两种执行模式具体的取证边界和须原样保留的清单项，`reviewHoldLines` 给只读状态；`heldCoverageProblems` 拒绝绑定事实不存在、被删、改名或确认。`catalog-checks.applyResults` 的 `holds` 选项（默认正式配置，测试可注入编造配置）强制保留限制并禁止完整成功，不跳过整实体、不改预算和排班。

`catalog-report.mjs`（每张卡最近成功核对的日子）、`catalog-keys.mjs`（更新 `tests/fixtures/catalog-keys.json`：卡 id、福利 key、攒点规则 key、消费达标的 key、存款产品 id、发布过的官方名称；`lostNames` 查改名时删掉的旧名字）、`catalog-checks.mjs`（`apply` / `status` / `report`：一次联网核对的结果写进 `src/data/checks.js`，规矩见 CATALOG「定期核对」；结果写 ok、官方清单没对照完的降成 partial（`applyResults` 的 `complete`、`completeOn`）；共用的实体写在结果的 `shared` 里、记进 `SHARED_CHECKS`（`entitiesOf`、`linkedShared`；商家 `merchant:<key>` 只连和这张卡实际有关的：`linkedMerchants`）；`resultProblems`、`applyResults`、`completeOn`、`entitiesOf`、`linkedShared`、`linkedMerchants`、`checksSource`、`pendingRows` 导出给测试用）、`benefits-update.sh` → `benefits-run.mjs`（每周核对的执行器：卡和共用实体（积分计划、发卡行、存款产品、商家，每个只核对一次）的预期名单、锁、仓库干不干净、获准访问 + 实际可读的探测、范围和预期名单、运行标识、提示词的占位符、开所选助手（默认 Codex）、超时、校验结果、写核对结果、提交、判定、记录；`heldProducts`、`heldDeposits`（备份里只读卡、存款产品的资料库 id）、`readNetworkConfig`、`allowTextOf`（读仓库外的本机网络设置：允许列表文件、不用列也放行的域名）、`parseArgs`、`planScope`、`promptVars`、`buildPrompt`、`dryReason`、`probeSample`、`probePrompt`、`parseProbe`、`probeFailed`、`checkResults`、`catalogShape`、`sharedShape`、`coverageDone`、`neededUrls`、`entityOf`（一项是哪一种、资料）、`sourcesOf`（出处：商家含专属规则、每种买法比较依据的）、`urlOwners`（每个网址是这一批哪几项写着的）、`updateUrlCache` / `recentFailures` / `recentReads`（打不开的 7 天内不再打开；读到正文的记下靠它核对了哪几项，7 天内别的批次不再打开）、`batchBrief`、`dataFileOf`、`hostOf`、`changedOutside`、`commitMessage`、`bumpCatalogVersion`、`decide`、`CHECK_TOOLS` 这些导出给测试用；`tests/benefitsRunE2E.test.mjs` 在临时仓库里用假的 Claude 整个跑一遍）、`benefits-install.mjs`（装 / 看装不装得了 / 看 / 卸 launchd 的任务：`canInstall`、`plistFor`、`parsePrint`、`install`（launchctl 传进去，没装成删掉 plist））、`snapshot.swift`、`render-icons.swift`。（`canInstall` 默认 API 保留全库严格校验；安装命令使用 `scope: held`，真实单批名单完整、通过测试且有提交或无改动凭证即可，网站不可读仍保留缺口）

`benefits-workspace.mjs`：定时持有范围的入口，`benefits-update.sh` 无参数且 `BILLFOLD_SCOPE=held` 时使用。入口自己只 import `node:` 模块；范围检查（`changedOutside`，另外允许执行器写的 `src/data/checks.js`）、`acceptedBatch` 从副本里的执行器、排班器加载，先看源码写着这几个导出才 import（不在本进程里执行占位的入口脚本）。`runWorkspace` 从已提交 main 建独立副本，只带入 `validated` 的待合并成果（只在发布清单上冲突的重新生成），组合版本没测过的在启动助手之前先全测，没通过返回 4、不调用模型；以原日志／预算运行 weekly；这一次的新提交要每一个都是 last.json 或排班器 `today.batches` 记着、通过全套测试的批次才算已验证；起点已不在 main 上的（main 改写过）记 `stale`、不带入；停在排班器之前（冲突、范围不对、组合没通过）调用 weekly 的 `recordBlocked` 记下这次唤醒和原因（`stopped: 'workspace'`）；结束了的副本删掉（出错的那次也删以前的），索引留最近 60 条和全部待处理；`integrateWorkspace` 仅允许起始 main 未移动、工作区干净、改动范围合法时快进；`workspaceLines` 给只读 status 显示核查与合并的区别。不会 stash／reset／切换开发分支，不 push；测试使用临时仓库、假核查结果。原单批执行器的干净目录保护保留。

## 页面（views）

| 地址 | 页面 | 说明 |
| --- | --- | --- |
| `#/` | `overview.js` | 概览 |
| `#/cards` | `cards.js` | 信用卡列表（双栏左栏） |
| `#/c/<id>` | `card.js` | 一张卡 |
| `#/c/new`、`#/c/<id>/edit` | `cardEdit.js` | 添加 / 编辑信用卡 |
| `#/accounts` | `accounts.js` | 账户列表（双栏左栏） |
| `#/a/<id>` | `account.js` | 一个账户 |
| `#/a/new`、`#/a/<id>/edit` | `accountEdit.js` | 添加 / 编辑账户 |
| `#/benefits` | `benefits.js` | 福利 |
| `#/earn`（`?c=<类别>`） | `earn.js` | 用哪张卡 |
| `#/settings`（`/sync`、`/data`、`/values`） | `settings.js`（`sync.js`、`data.js`、`values.js`） | 设置 |
| `#/deleted` | `deleted.js` | 最近删除 |
| `#/review` | `review.js` | 需要复核（推入的页面，算在「设置」下面） |

## 文案文件（src/strings）和前缀

`core.js`（`common.*`、`nav.*`）、`settings.js`（`set.*`）、`sync.js`（`sync.*`、`syncErr.*`）、`data.js`（`backup.*`、`data.*`、`deleted.*`、`notion.*`）、`recovery.js`（`recovery.*`）、`cards.js`（`card.*`、`s524.*`、`sub.*`、`offer.*`：卡片页、账户页共用的 offer 里自己记的几项）、`accounts.js`（`acct.*`）、`edit.js`（`edit.*`：编辑页、选卡面板、提醒）、`benefits.js`（`ben.*`、`per.*`）、`overview.js`（`ov.*`）、`earn.js`（`earn.*`、`cat.*`、`val.*`）、`review.js`（`rev.*` 需要复核、`imp.*` Notion 导入的预览、`src.*` 导入的原文、`paid.*` 到账的三种、`chg.*` 产品变更）、`goals.js`（`goal.*` 消费达标）、`entitlements.js`（`ent.*` 统一目录、任务视图与标题）、`personalOffers.js`（`mo.*` 具体商家优惠、来源入口与版本提示）。同一个键只能在一个文件里（`tests/i18n.test.mjs` 查重复）。

## 样式文件

`styles.css`（变量、外壳、通用部件、设置 / 同步 / 数据 / 最近删除、恢复页、`ui/parts.js` 和 `ui/cardTile.js` 的样子：`.pill`、`.meter`、`.facts`、`.sec`、`.cface`、`.btile`、`.rec-row`）、`css/cards.css`（信用卡列表、一张卡）、`css/edit.css`（编辑页、选卡面板、提醒）、`css/accounts.css`、`css/benefits.css`（福利页、记一笔的面板）、`css/overview.css`、`css/earn.css`（还有设置 → 积分估值）、`css/review.css`（需要复核、卡片页 / 账户页里要确认的几行、导入的预览、产品变更的面板）。

`benefits-agent.mjs`：`selectedEngine`、`agentBinary`、`agentArgs`、`promptFor` 统一 Codex / Claude 的命令适配，默认 Codex，CLI 搜索支持 App 内置位置。`benefits-run` 的结果记录 engine；`benefits-install` 校验 engine 与当前必需网站、固定 launchd 所用助手和 CLI 路径。两种助手共用锁和核对结果校验，保持不 push。

`benefits-agent.usageFailure(engine, result)` 识别助手用量上限、提取重试时间；执行器保留 stderr 尾部以免长工具日志淹没最终错误，正式核对失败时在本机结果记录 usageLimited / retryHint / agentExit，不改资料核对状态。

`benefits-run --economy --only …`：`parseArgs` 拒绝省略范围的节省模式；`planScope` 的 `includeLinked: false` 不自动带上关联实体，但保留明确点名的实体。正式运行只启动一次助手，`--probe` 可恢复独立探测；无探测时 `probed: 0`、`readHosts: []`、`unreadHosts` 为所需域名，不借用旧探测结果。范围、结果完整性、清单降级、测试、提交和安装条件照旧；提示词限制只核对名单内项目、失败网址最多两次、由执行器统一跑整套测试。临时仓库端到端测试记录助手调用次数，不运行真实模型或网络请求。

`benefits-install.mjs` 的 `status`：`parsePrint` 读 `launchctl print` 顶层的 `state`、`runs`、`last exit code`、`stderr path`；`launchStatus` 分成 not-installed / running（launchd 在跑或每周任务的锁被活着的进程拿着）/ never / failed（退出码不是 `benefits-run` 的业务退出码、也不是排班器收到停止信号后的 130 / 143，或者正常退出却没有进度）/ done / pending；`launchErrors` 从 launchd 输出里摘权限、找不到文件的几行（家目录写成 `~`），`privacyBlocked` 认出 macOS 隐私保护挡住的情况。
专用启动程序（项目在「文稿」里时 launchd 启动它）：`launcher/BillfoldLauncher.swift`（`run` 用书签取得 billfold、billfold-data 的访问，只启动 `tools/benefits-update.sh`，退出码照它的，SIGTERM 转给它；`diagnose` 只读，分别试启动器自己、它直接启动的 zsh / Node / Git / Codex、经核对脚本的 zsh → Node，结果写 `~/Library/Logs/billfold-launcher-diagnose.json`；`authorize` 弹系统的文件夹选择框存书签；自己的退出码 77 没授权 / 读不到、78 找不到脚本、64 用法不对）。`background-check.mjs`：Node 这一层的诊断（`backgroundChecks`：读程序、import 两个入口、打开 billfold-data 和 `.git/HEAD` 不读内容；Git 只读本机仓库信息、同步文件只查上游里有没有；Codex 只跑 `--version` 和 `sandbox -- wc`，`sandboxResult` 分读到 / 读不到 / 没能试）。`benefits-install.mjs` 里：`buildLauncher`（swiftc 编译、Info.plist 记源码哈希、ad-hoc 签名只带 `com.apple.security.files.bookmarks.app-scope`，源码没变不重编）、`launcherState` / `launcherReady`（编好、授权的就是这两个文件夹和这一份启动器、授权以后 launchd 启动的诊断通过）、`needsLauncher`、`diagnosePlist` / `runDiagnose`（临时 launchd 任务跑一次 diagnose，跑完卸掉）、`diagnoseVerdict` / `diagnoseLines`、`statusText`；`plistFor` 的 `launcher` 选项让 launchd 启动启动器（`run`）、不设工作目录。
`held-sync.mjs`：`latestSync` 从私人同步仓库取远端最新的 `billfold.json`——按仓库配置的上游分支 fetch（不写 FETCH_HEAD、不取标签、不 gc），按提交只读取出文件，不碰工作区；`gitEnv` 让后台 Git 不等交互式登录（终端提示、askpass 关掉，ssh 批处理模式），整个过程有总时限；`fetch: false` 只读本机已取下的上游（不联网）。
`benefits-schedule.mjs`（纯函数）：`migrate`（v1 → v2）、`syncItems`（持有范围增删项目；资料库的核对记录算尝试过）、`dueOf`（上次尝试 + 7 天；没尝试过的加进来起 7 天内）、`planToday`（到期和逾期的、以后几天超出每天份额的、份额有空时没尝试过的）、`overdueOf`（逾期几天、原因：not-run / usage-limit / budget / no-held / timeout / paused / queue）、`parseBudget`（预算文件的字段检查：认不出的字段、不是整数、负数都不行；`callsPerDay: 0` 是暂停）、`resolveBudget`（没设调用次数时 = 正常每天份额要的批数，`needFor`）/ `kindsOf`（卡、共用实体、商家各几项：status 写商家让默认调用次数变多了没有）/ `budgetStop` / `budgetConflict`（预算是软上限，冲突照实说）、`todayPlan`（今天排了几项、补账几项、已用 / 还剩几次调用、不够时的一句）、`addUsage`、`coverageOf`。
`benefits-agent.mjs` 另有 `agentUsage`（CLI 报告的用量：Codex 平常的「tokens used」合计、`--json` 的分项；没有就是 null）、`agentText`（`--json` 事件里的回答）。`benefits-run.mjs` 节省模式另有 `batchBrief`（这一批的简报）、`dataFileOf`、`fetchedOf` / `updateUrlCache` / `recentFailures`（打不开的网址，7 天内不再打开）；最近一次的记录多了 `agentCalls`、`usage`、`items`（每一项的结果）。
`benefits-weekly.mjs` 的 `readBudget(dataDir)` → `{ state: 'default' | 'file' | 'invalid', file, cfg, errors }`：默认位置没有文件是 default；在却读不出来、不是 JSON、字段不对（或者 `BILLFOLD_BUDGET` 指定的不在）是 invalid，`runWeekly` 那天不调用模型。
`benefits-weekly.mjs`：`weeklyOnce` 每次唤醒先用 `latestSync` 取最新持有范围，取不到记下「未取得最新持有范围」、不调用模型、进度不变；取到了写只有产品 id 的快照（`HELD_FILE`，单批执行器经 `BILLFOLD_HELD_FILE` 读，`benefits-run.mjs` 的 `heldFromSnapshot`；读不出来就停，不换成备份目录里的旧文件）。`heldPlan` 只提取未关闭的产品 id，拒绝未知关联，不回退到全库；`readHeldPlan`（安装检查用，不联网）读本机已取下的上游，没有再读目录里的备份文件；`runWeekly` 按七天排班（`benefits-schedule.mjs`）挑今天的项目、分批（`batchSize`，默认 2）交给节省模式的单批执行器，每批开始前看预算（`readBudget`：仓库外的 `benefits-budget.json`），跑完一批记一批（尝试的日子、每一项的结果和完整成功的日子、用量）；`acceptedBatch` 要求相同引擎、新运行标识、精确名单、格式完整、测试通过并有提交或无改动。失败退出但有完整核对结果只表示已尝试，保留 failed；无结果、测试失败、用量上限、脏工作区不推进。进度存仓库外日志目录（0600、原子替换，version 2；旧的每周进度 `migrate` 迁过来），今天排到的做完后零模型调用。单独锁避免重复的周轮协调器；原执行器仓库锁仍保护每批。`runWeekly` 的 `shouldStop()`（`main` 里由 SIGINT／SIGTERM 设）在每批开始前、失败的一批之后查：收到停止信号就存 `status: 'paused'`（当天停下的原因 `signal`）、返回 130／143，被停下那一批的失败记成全局的（`n` 不加，不排到后面）。`recordBlocked({ logDir, engine, reason })` 给独立工作区停在排班器之前时用：和没取到持有范围一样记下这次唤醒（`status`、`stopped` 都是 `workspace`），排班不动、不调用模型，逾期原因照实写。安装的 plist 固定 `BILLFOLD_SCOPE=held`、备份位置和引擎；去掉 Weekday，每日 9:23 唤醒，只在今天有排到的项目时调用助手。`status` 显示今天的排班、七天覆盖、逾期（照今天现算）和用量，不推断已发布。

2026-12-12：`core/deposits.referenceApy(acc, dep?)` 按明确的 `rateRegion` 选择公开参考 APY；`core/earn` 的排名和详情按 `from/until` 过滤限期倍数。


## core/entitlements.js 与 ui/entitlements.js

| 接口 | 说明 |
| --- | --- |
| `cardEntitlements(state, card, day)` | 同卡的额度、券、目标、说明归成一个目录，去重并保留原始核对引用、限制、激活状态；不建个人记录。关掉的卡只给还能用的券；每一行带 `setupKey`（登记状态按它记：`benefit:<key>`、`perk:<说明的 key>[:<部分>]`，没有 key 的说明是 `null`）、`missing`（券这一期还差几张） |
| `cardPending(prod)` | 整节的待确认（`on: 'perks'`）：卡片页完整目录里写一次，不挂到每一项上 |
| `visibleEntitlements(rows, mode)` | `available / progress / all`，可用按实际到期／重置排；完整目录不漏未记录的年度赠送 |
| `routedPerks(prod, route)` | `earning / redemption` 说明回到对应章节，原待确认保留 |
| `setEntitlementSetup(state, id, key, active, day, now)` | 本人登记激活状态（`key` 是那一行的 key，写进 `benefitSetup` 的是它的 `setupKey`），验证 live 项目、AU／关闭限制，经 `writeRecord` 写整卡 |
| `ensureGoalVouchers(state, id, rule, input, day, now)` | 明确收到券后新建或关联券入口；不生成实际券或改到账状态 |
| `entitlementPanel(ctx, cards, options, hooks)` | 两页共用目录；六种性质、三种任务视图、卡／类型／搜索筛选，复用原用量、目标和券面板。返回的元素有 `refresh()`：数据变了、卡还是那几张时只重画结果（搜索框、筛选不换，打字不被打断）；`hooks.filtersBlur` 离开筛选时调 |


## core/personalOffers.js 与 ui/personalOffers.js

| 接口 | 说明 |
| --- | --- |
| `merchantOffersOf(card)` | 整理后未删除的私人优惠，保留未知字段，不推断金额 |
| `readMerchantOffer(input)` | 条件、奖励、期限、整数次数、链接校验；返回 error／field／clean |
| `addMerchantOffer`／`updateMerchantOffer`／`removeMerchantOffer` | 经整卡 `writeRecord` 增改／软删；更新只覆盖明确传入的字段 |
| `merchantOfferStatus(card, offer, day)` | 分别给出可用、待办、过期、未来、次数用完、停卡状态；使用不等于到账 |
| `openMerchantOffer(ctx, cards, opts)` | 新建／编辑条件或更新使用与到账；多卡必须选择，选卡变更清除登记确认；同步不覆盖尚在编辑的输入 |
| `merchantOfferRow(ctx, row, hooks)` | 两页共用的个人优惠条目；商家、条件、奖励、次数、期限和来源明确，不显示假现金余额 |
| `publicOfferLinks(program)` | 官方公开入口的普通新标签链接；App 不自动请求或登记 |


### 公开商家优惠计划

`data/offerPrograms.js` 定义公开计划名称、三语说明、官方查看链接、来源和已读到的附卡限制。`core/offerPrograms.js` 提供 `offerProgramFor(product)`、`offerProgramInfo(id)`、`OFFER_PROGRAM_IDS`；只匹配公开查看渠道，不读账户或判个人资格。`cardEntitlements` 补缺失的说明、按计划去重，不创建任何私人记录。未知计划没有伪造链接；个人来源仍兼容未知字符串。
