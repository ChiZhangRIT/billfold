# 全信用卡商家优惠计划入口：本机收尾

基于已提交 295f6d7（v172）。请审阅本轮工作区修改，完成本机交互与完整测试后本地提交，不 push、不发布、不启动金融核查。上一轮的场馆移除和按钮去重已经完成，不要重做或回滚。

先读 `docs/research/merchant-offer-programs-2026-12-24.md`。公开计划集中在 data/offerPrograms.js，core/offerPrograms.js 匹配查看渠道；cardEntitlements 补缺失说明并按计划去重。计划不是已领取福利，不写个人资格或总登记，不计入可用余额、待办、估值或刷卡排名。原 catalog 只给 Macy’s Amex 那条说明加稳定 key 与独立计划标识，原文、序号、用量、券和核对状态不变。

1. 只审本轮 diff，重点检查发卡范围与支付网络分开、已有说明和新计划行去重、旧登记与私人优惠原样保留、来源兼容、未知计划没有伪造链接、两份新增程序文件进离线 CORE。
2. 用编造数据做 390px 简体／繁体台湾／英文与深色真实交互：Boundless 的 Chase Offers、原 Amex 说明不重复、WF 三张普通卡、BoA、U.S. Bank、Capital One 的链接购买提醒、Citi 的账户资格提示和进入登录后才显示的个人页面，以及 Macy’s Amex 使用 Macy’s 官方入口。Chase 与 BoA 的 AU 限制可见，不能让 AU 看起来能独立加入银行优惠；登记确认的说法是活动已按要求登记／启用，不预设是附卡人亲自加入，也不代表 App 操作银行。
3. 每页仍只有底部一个录入按钮。按卡筛选后固定该卡并建议正确来源，多卡要选择且不默认登记。新来源保存后两页同一份记录。旧来源和未知来源同步不丢，停卡历史仍可编辑；说明和官方链接不进入可用／进度，也不能在已停卡上变成新福利。
4. 只测试公开入口打开，不登录个人账户、不读取真实备份或令牌。链接被网络阻挡时照实记，不能假称金融核实。Apple Card、两张 Discover 和 Micro Center 未自动套通用计划，仍可手动记录；不要凭猜测补个人资格。
5. 在最终同一份代码跑 prepare-release、完整测试（node --test tests/*.test.mjs）、prepare-release --check、git diff --check；两项原生 launcher／书签测试必须通过，不删、不跳过、不放宽。全部通过后补本机记录并按明确文件清单本地提交，不 push。保留并发修改；不要运行 codex exec、benefits-update.sh、kickstart，不改预算、日程或进度 JSON。

## Codex 验证

- 最终版本 `billfold-v174`，离线 CORE 为 114 个程序文件。发布清单检查与 `git diff --check` 通过。
- 最后全套 1046 项：1044 通过、2 项原生书签授权失败、0 跳过。两项均为 `tests/launcher.test.mjs` 的真实 `authorize-paths` 在本环境返回 1；没有删、跳过或放宽测试。
- 新增 6 项核心／结构／官方链接／来源兼容回归，以及 1 项三语 UI 回归，覆盖八个计划入口、单卡来源建议和单页唯一按钮。相关定向检查 73/73 通过。
- 全目录 68 个产品已逐项走投影：64 个产品各有一条计划说明，四个产品未自动套用；已有说明无重复。原卡产品的金融字段、三语说明、顺序与核对状态不变，只给 Macy’s 原说明增加 key 和计划标识；目录展示版本日期更新为 12-24。
- 本轮没有原生截图或真实浏览器验收，需要本机完成。当前 `.git` 只读，未提交、未 push、未发布，HEAD 仍为 295f6d7。代码修改已结束；交接后不继续并行写入本工作区。

## 本机验收（Claude，2026-12-24）

- 审阅：只看本轮 diff。发卡范围和支付网络分开（`offerProgramFor` 按发卡行目录键；Macy’s Amex 由 Citi 发行，单独走 Macy’s 入口；WF 只匹配三张普通个人卡，Micro Center、Apple Card、两张 Discover 不套用）。全目录逐张投影，计划行与原有说明按计划去重，扫描原文没有遗漏的重复说明（几处命中都是误报，如 purchase offers）。计划行没有登记、额度、待办、用量或券，已停卡不生成；未知计划不给链接；来源按原字符串保存，编辑时只提交改过的字段，未知来源不丢；两份新程序文件已进 `sw.js` 的 CORE。新测试只查不变量，没有写死真实资料的数字。唯一的修改：删掉已无任何引用的 `OFFER_LINKS` 导出（v175）。
- 真实 WebKit（390px，编造数据）：简体、繁体台湾、英文各 139 项全部通过。15 张卡逐张检查计划行（Boundless 及其附卡、Hilton Honors 原 Amex 说明、WF 三张普通卡、BoA 及其附卡、U.S. Bank、Capital One、Citi、Macy’s Amex、Apple Card、Discover、Micro Center）：每张至多一条计划说明，链接指向对应官网、新标签页、不带卡资料，说明行没有任何按钮，不进可用／进度；Chase 与 BoA 的附卡限制只在附卡上显示，写明附卡不能独立加入或要与账户持有人确认；Capital One 写了经活动链接、24 小时内购物；Citi 写了登录后查看；Macy’s 写了 Citi 发行、走 Macy’s 入口。每页只有底部一个录入按钮，单卡固定该卡、来源建议正确、登记不默认勾；福利页全部卡片时要先选卡；按 BoA 筛选后保存的新来源记录在两页是同一条、各列一次；未知来源 `futureProgram` 改备注后来源不丢；已停卡历史可记到账，不长出计划说明或录入按钮；旧的整项登记标记原样保留，只看不改时数据一字不变。前两轮脚本 9 组 132 项复跑全部通过。
- 公开入口：12 张有计划的卡点链接都发出了打开请求。本机用 curl 只检查是否打得开（不登录）：Amex 返回 200；Chase、Wells Fargo、BoA、U.S. Bank、Capital One、Citi、Macy’s 被本机代理挡住（exit 56），没有打开，不算核实。没有放宽沙盒或域名白名单。
- 截图：三语和深色的 Boundless 附卡、Hilton Honors、WF、BoA 附卡、U.S. Bank、Capital One、Citi、Macy’s、Apple Card 都看过。另见以前就有的显示问题：Capital One Venture 那条很长的休息室标题在 390px 下被截断（本轮没改样式，未处理）。
- 没有登录个人账户，不读私人数据、备份或令牌，没有启动核查；旧的金融证据缺口照旧保留。
- 最终结果（同一份代码）：`billfold-v175`，114 个程序文件；`prepare-release`、`prepare-release --check`、`git diff --check` 通过；全套 1046 项全部通过、0 跳过，其中 `tests/launcher.test.mjs` 10 项（含两项原生 launcher／书签授权）本机通过。本地提交，未 push、未发布。
