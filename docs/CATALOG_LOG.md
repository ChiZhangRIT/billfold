# 福利资料核对记录

每周核对一次（`tools/benefits-update.sh`，规则在 [CATALOG.md](CATALOG.md)「定期核对」）。新的写在最上面：日期、核对了几张、改了什么（哪张卡、哪一项、从多少改成多少、出处）、哪些没能打开网页。

## 2026-12-06（第 6 批：正式渠道联网、装每周任务——**都没做成**，资料没有改动、没有核对成功的）

- **正式渠道没起来**：在 Claude Code 的会话里跑 `zsh tools/benefits-update.sh --dry-run --probe --only amex-hilton-aspire`，执行器开的无界面 Claude 起不来（退出码 71，`sandbox_apply: Operation not permitted`：会话自己的沙盒里套不上第二层沙盒），探测没有结果，记成被拦、没有开始核对。正式渠道要在「终端」里跑
- 会话里的 WebFetch（**不是**执行器开的那个，只拿来看失败原因，不算核对）打开 `https://www.americanexpress.com/us/credit-cards/card/hilton-honors-aspire/`、`https://www.hilton.com/en/hilton-honors/credit-cards/`、`https://learn.applecard.apple/transition` 都是「proxy refused the connection」
- 本机的网络允许列表里，资料库全部范围要用的出处网站 15 个，只有 apple.com、support.apple.com 在里面；不在的 13 个：americanexpress.com、hilton.com、learn.applecard.apple、creditcards.chase.com、citi.com、capitalone.com、bankofamerica.com、creditcards.wellsfargo.com、usbank.com、discover.com、marriott.com、macys.com、amazon.com（`node tools/benefits-install.mjs check` 列的）。积分计划、发卡行、存款产品还没写出处，核对时要另找它们的官网；论坛、博客（doctorofcredit.com、uscreditcardguide.com、frequentmiler.com、uscardforum.com）也不在列表里
- 每周任务**没装**：`node tools/benefits-install.mjs check` 说不能装（最近一次是 2026-12-04 的旧版执行器记录，没有把任务要用的出处网站一个个打开过；而且 13 个网站不在允许列表里）。launchd 里没有这个任务，没有被触发过
- 更正：上面第 1 批那一条说「用和执行器一样的渠道（WebFetch）」不准确——那是会话里的 WebFetch，不是执行器开的无界面 Claude；结论（官网打不开、没核对成功）不变
- Aspire 的 sources 加上希尔顿的联名卡页（用户指定的官方入口之一），还没打开过

## 2026-12-06（Aspire 官方核对：没有打开官网，**没核对成功**；只改了显示方式）

- 用和执行器一样的渠道（WebFetch）打开 `https://www.americanexpress.com/us/credit-cards/card/hilton-honors-aspire/`、`https://www.hilton.com/en/hilton-honors/credit-cards/`，都是「proxy refused the connection」；curl 也连不上。官方产品页、福利条款、保险说明一个都没读到，Aspire 记成 `failed`（`page` / `blocked`），最近成功核对的日子还是空的
- 只改了显示方式、没改任何事实：$100 Property Credit 从 perks 的一句话改成福利 `property`（新加的周期 `perUse`：按每一笔合格的预订记，每笔最多 $100，不是一年的额度、不算「这一年还剩多少」）。条件照原来写的（参与活动的华尔道夫、康莱德，持卡人专属房价，住两晚以上），以条款为准
- 用户指出、要等能打开官网再确认的（没有照着改，资料还是原来的）：
  - **CLEAR Plus**：资料写每个自然年 $209，用户说官方现在是 $219。要看官方写的适用条件、哪天起改的；查不到生效日期就不编，保留 $209 那一条的历史
  - **免费房晚第一年**：资料写 `afterAnniv: true`（续卡以后才发、开卡那一年没有）。用户说开卡第一年也有。确认了就改成第一年也算（预计会发和实际收到的券照旧分开，券的到期日以收到的券为准）
  - **Property Credit 的条件**：哪些房价、几晚、哪些酒店、哪些消费算，以条款原文为准；不照搬「每年一次」
  - 其余福利（度假村、机票额度）、攒点倍数、钻石会籍、National 会籍、手机保险等保险说明，都要从官网完整清单反查一遍（第二批的核对清单）

## 2026-12-04（更正自动核对改错的两处，手动，只开了 apple.com）

- **Apple Card 换发卡行**：Apple 2026-01-07 在 Newsroom 正式宣布 Chase 将成为 Apple Card 的新发卡行，预计过渡大约 24 个月，卡组织还是 Mastercard，过渡期间照常用卡（https://www.apple.com/newsroom/2026/01/chase-to-become-new-issuer-of-apple-card/）。现在仍由 Goldman Sachs Bank USA 发卡，和过渡安排不矛盾。下面那一轮只看了产品页、支持页和 Newsroom 首页，没找到这篇公告，就把卡、积分、发卡行三处的正式公告改写成了传闻——改错了。三处改回「正式宣布」，写明日期、约 24 个月、过渡完成以前仍是 Goldman Sachs；卡的 `changes` 记一条 2026-01-07，`sources` 加上公告
- **Savings 的费用**：下面那一轮因为支持页没写收不收费，把「免费」删了。apple.com 的 Financial Health 页写着 Savings「No minimum deposits, no fees, no balance requirements」，转出到外部银行一般 1–3 个工作日、有转账限额（https://www.apple.com/apple-card/financial-health/ ）。积分 Apple Daily Cash 的「存进 Savings」补回「没有费用、没有最低存款和余额要求」，`sources` 加上这一页
- 改了核对的规矩（`docs/CATALOG.md`「改资料的规矩」第 8 条、`tools/benefits-update.prompt.md`）：产品页、支持页没提到，不足以推翻已有的正式公告或条款；要去查对应的公告、条款，查不到就保留原来的写法、记成待确认
- Apple Card 的核对结果还是 2026-12-04 成功（两处都对着 apple.com 上的正式出处核对了）

## 2026-12-04（执行器的自动核对，运行标识 20261204-968-8ab6fc）

范围：资料库全部 67 张卡。结果 **partial**：成功 1 张、部分 0 张、没成功 66 张。

- **只有 apple.com 打得开**（别的网站都被本机的网络限制挡住了）。americanexpress.com、creditcards.chase.com、chase.com、asset.chase.com、bankofamerica.com、citi.com、creditcards.wellsfargo.com、usbank.com、discover.com、capitalone.com、macys.com、marriott.com、amazon.com，还有 doctorofcredit.com、uscreditcardguide.com、frequentmiler.com，WebFetch 打开都是「proxy refused the connection」。所以除了 Apple Card，66 张都记成 `failed`（`page` / `blocked`），资料没动。要在本机 Claude Code 沙盒的网络允许列表里加上这些网站以后再核对
- **Apple Card：核对成功**（年费 $0；3% 在 Apple 买、2% 用 Apple Pay、1% 用实体卡，没有上限；没有年费、超额费、海外交易手续费、逾期费；Apple Card Monthly Installments 0% 分期；Mastercard；发卡行 Goldman Sachs Bank USA, Salt Lake City Branch）。出处：https://www.apple.com/apple-card/ 、https://support.apple.com/en-us/120400 （3% 商家，2026-09-25）、https://support.apple.com/en-us/119575 （Daily Cash，2026-09-14）、https://support.apple.com/en-us/120401 （Apple Cash 转账，2026-09-14）、https://support.apple.com/en-us/108334 （Savings 转出，2026-09-14）、https://support.apple.com/en-us/104952 （申请，2026-10-06）。改了：
  - 卡的提示（用 Apple Pay 3% 的商家）：从「Uber 和 Uber Eats、Walgreens、Nike、T-Mobile、Exxon 和 Mobil、Ace Hardware」改成支持页现在的名单：Ace Hardware、Booking.com（专属链接、预付的住宿和租车）、ChargePoint、Duane Reade（纽约和新泽西的门店）、Exxon 和 Mobil、Hertz（Hertz.com 或 App 订、美国直营门店取车）、Nike、Uber、Uber Eats、Walgreens；**T-Mobile 不在名单上了**；实体卡、虚拟卡号不算。`sources` 加上两页支持文章，`asOf` 改成 2026-12
  - 积分 Apple Daily Cash 的兑换：Apple Cash 即时转到借记卡的手续费 **1.5% → 1.7%（最低 $0.25、最高 $25）**；「没开 Apple Cash 时自动抵账单」改成「没选存到哪里时先攒着，还款时可以拿来抵」（支持页原文：accumulates … can be redeemed as credit … when you pay your bill）；Savings 转出到银行原来写「免费」，因为支持页上没写收不收费、存款协议（goldmansachs.com）打不开，删成只写「一般 1–3 个工作日」——**删错了**，apple.com 的 Financial Health 页写着没有费用，已经更正（见上面一条）
  - 发卡行 Apple 的申卡规则：原来写「只能在 iPhone 的钱包 App 里申请」，支持页写 iPad、网页也能申请（设备地区要是美国），改了
  - 换发卡行（Chase）：这一轮只看了产品页、支持页和 Newsroom 首页，没找到 2026-01-07 的公告，就把卡、积分、发卡行三处的正式公告改写成了传闻——**改错了**，已经按公告更正（见上面一条）
- `CATALOG_VERSION` 本来就是今天（2026-12-04），没再改。没有加卡、福利、规则，没跑 `catalog-keys.mjs`。`node --test tests/catalog.test.mjs tests/i18n.test.mjs` 通过
- 上一次留下要先看的 Boundless 3x 账单年度上限（Chase 奖励协议 asset.chase.com）这次还是打不开，没能对着原文确认
- （跑完以后补的）`node tools/benefits-install.mjs check` 说可以装；在 Claude Code 里装被沙盒挡住（`launchctl bootstrap` 退出码 5），**定时任务没装**，要在「终端」里装。发卡行网站加进本机沙盒的网络允许列表之前，装了每月也只核对得了 Apple Card

## 2026-12-04（复查以后：资料、执行器，没有联网）

没有联网核对：网络还是被拦（curl、WebFetch 打开 asset.chase.com、americanexpress.com、creditcards.chase.com 都连不上，本机沙盒的网络允许列表里没有这些网站；本机的会话里也启动不了无界面的 Claude，沙盒不让）。`checks.js` 没动。

- **Boundless 的 3x（超市、加油、餐厅）$6,000 上限改成账单年度**（`statementYear`）：Chi 复查时指出，照 Chase 的奖励协议（https://asset.chase.com/content/dam/card/rulesregulations/en/RPA0513_Web.pdf）「一年」不是开卡周年（上一次凭记忆改成的 `cardYear` 不对），也不是自然年。这份协议**本机打不开，我没有逐字核对**；App 不按开卡周年、自然年推算账单年度，让用户照账单填起止，没填的写「起止日期待确认」（那一期过去以后，面板按上一期一年一年接着推一个建议，要用户照账单核对再存）。资料版本日期改成 2026-12-04。规则的 `src` 写着这份协议，下次核对时对着原文确认
- 类别（复查以后又改的）：Autograph（手机和座机的电话套餐，座机没有类别、写在条件里）、Marriott Business（手机话费）用「手机话费」，不再算到网费和有线电视；家具店单独一类（Customized Cash 的「家装和家居用品」选了以后带上它，别的卡的家居建材倍数不算家具店）；Hyatt 的健身房 2x、Custom Cash 的家居建材 / 健身房 / 现场娱乐（新加的 liveEntertainment，不含电影院）、Business Gold 的电子产品零售写进规则（数都照原来写在条件里的，没有联网核对）
- 执行器：联网检查分成「获准访问」和「实际可读」（真的用正式任务的渠道打开），结果要和这一轮的预期名单、日期、运行标识对上，漏卡记成 incomplete、不算成功，结果由执行器写进 `checks.js` 再提交；提示词的占位符全部替换。用假的 Claude 在临时仓库里试跑过；试跑时发现「核对成功、资料没改」的一轮会因为核对日期晚于资料版本日期、测试不过而提交不了，已改成有卡核对成功时把资料版本日期推到那一天
- 执行器（复查以后又改的）：允许列表只当参考（加上沙盒不用列也放行的域名），一个都没有也照样用 Claude 实际打开试试，读不了才算被拦；核对时 HEAD 动了（Claude 自己提交了，包括它出错退出、超时以前）就不算、不写结果；对着 Claude 改过以后的资料库查结果；漏卡、部分范围写进提交信息；什么都没变不当成提交失败；给 Claude 的权限去掉了随便跑 node 和 git commit（不过 Write 加 node --test 照样能跑任意代码，真正的保证是执行器事后查 HEAD 和改了哪些文件）；锁改成每个仓库一把（核实时发现：真核对拿着锁跑全套测试时，测试里开的执行器被它挡住、测试全失败、真核对永远提交不了）
- `tests/benefitsRunE2E.test.mjs`：在临时仓库里用假的 Claude 把执行器整个跑一遍（dry-run 的说法、实际探测、漏卡、运行标识不对、Claude 自己提交、对着新资料库查结果、什么都没变、占位符、全部范围、锁）。另外在临时仓库里用假的 Claude、**跑全套测试**（不跳过）试了一次正式核对（`--only` 两张）：partial、退出码 3，测试全过，提交了一次「资料核对 …（部分范围：只核对指定的 2 张）」。这些都是假的 Claude，不是真的联网核对

## 2026-12-03（第四次：第一次用执行器手动跑）

`zsh tools/benefits-update.sh`（`tools/benefits-run.mjs`）手动跑了一次完整核对：**blocked**（退出码 4）——本机沙盒的网络允许列表里 67 张卡的出处网页一个都没有（0 / 67），没有开 Claude，资料、`checks.js` 都没动。curl 打开 americanexpress.com、creditcards.chase.com、doctorofcredit.com 也都连不上。所以**每月的定时任务没装**（`node tools/benefits-install.mjs` 拒绝安装：最近一次不是 success / partial；`status` 确认 launchd 里没有加载）。

执行器本身用假的 Claude 验过（记录写在 /tmp，不在正式记录里）：超时（3 秒）退出码 7、连 Claude 开的子进程一起停；Claude 出错退出码 4；已经有一个在跑退出码 5；锁里是死掉的进程会收回；仓库有没提交的修改退出码 6、什么都不动。真正联网的核对（Claude 打开网页、写结果、提交）**还没跑过**：要先在本机 Claude Code 沙盒的网络允许列表里加上那些网站。

## 2026-12-03（第三次：资料格式，没有联网）

没有联网核对（网络还是被拦：curl 打开 americanexpress.com、creditcards.chase.com、doctorofcredit.com 都连不上，本机沙盒的网络允许列表里没有这些网站）。`src/data/checks.js` 没动，最近成功核对的日子还是空的。

改的是资料的格式（第二版第 4 批），数都照原来写在 `cap`、`tips` 里的：
- 房券、同伴票、休息室通行证标了 `voucher: true`（一张张记）：Aspire、Brilliant、Delta Platinum / Reserve、Hyatt、IHG Premier、Boundless、Ritz-Carlton、Marriott Business 的房券 / 同伴票，United Explorer 的 Club 通行证，Strata Elite 的 Admirals Club 通行证
- 有上限的倍数加了结构化的 `limit`（14 条，金额和周期照 `cap` 那一句）
- Freedom Flex、Discover it 的每季度轮换 5%，Customized Cash（个人、商业）的 3% 自选，Cash+ 的 5% / 2% 自选，从 `tips` 写进了 `earn`（`pick`，类别由用户按期填）
- **Boundless 的 3x（超市、加油、餐厅）上限从「每年」改成「每个卡年」**（`cardYear`）：审查时凭记忆认为 Chase 的条款写的是 account anniversary year，**没联网确认**，下次核对时先看这一条

## 2026-12-03（第二次）

联网核对**没成功**：WebFetch 和 curl 打开 doctorofcredit.com、creditcards.chase.com、americanexpress.com 都被本机 Claude Code 的网络沙盒拦了（403）。67 张卡都记成 `failed`（`page` / `blocked`，`tools/catalog-checks.mjs apply`），最近成功核对的日子还是空的，App 里写「截至 2026 年 6 月的资料，还没联网核对；2026年12月3日联网核对没成功」。资料一条都没改。要在本机 Claude Code 沙盒的网络允许列表里加上那些网站以后再核对。

同一天改了资料的格式（不是资料本身）：福利能写出处（`src`）、适用人群（`who`：所有人 / 某一批 / 限时 / 定向）和资格条件（`cond`）；卡能写以前的年费（`fees`）和资料变动（`changes`）；核对结果单独存在 `src/data/checks.js`。改名前的名字从 `aliases` 挪到了 `formerly`（认卡时只当候选）。

## 2026-12-03

第一版：67 张卡、22 种积分，资料按 2026 年 6 月以前的知识写，**还没有联网核对**（本机的 Claude Code 网络受限，打不开发卡行和资料网站）。每张卡的 `verified` 都是空的，App 里写着「截至 2026 年 6 月的资料，还没联网核对」。在本机 Claude Code 沙盒的网络允许列表里加上那些网站以后跑一次 `tools/benefits-update.sh`。

审查（不联网，凭知识）改的：续卡后才发的房券、同伴票、周年里程标了 `afterAnniv`（开卡第一年不算）；Custom Cash、Citi Nights、Business Gold 的有条件倍数标了 `cond`（不拿去排名）；Venture X 提示里「Capital One 商业卡不上个人报告」说反了，改正；Boundless 35k 房券估值改成和 Marriott Business 一样的 $250；WF Autograph 前后矛盾的一条提示删掉。Business Gold 4x 的六类（快递还是交通）待联网核对。
