# 信用卡名称核对：本机收尾（2026-12-24）

请只收尾这一批名称改动，不重做此前商家优惠、长标题或权益分类任务。当前基线为 `adef656`，发布清单 `billfold-v177`。Codex 交接后停止写入；开始前重读实际 diff，若发现其他并行改动，保留并分开处理。

## 已完成

- 对照公开目录全部 68 个产品的官方原页；逐产品来源、11 项全名调整与 1 项简称调整见 [名称审计](research/card-names-2026-12-24.md)。
- Freedom 两张、Sapphire 两张、美银商业返现两张、Active Cash、Discover 两张补齐官方 Credit Card 写法；Aeroplan 使用 Air Canada Aeroplan Card；Citi Executive 使用不含等级的官方产品标题，不推断旧账户升级等级。
- IHG 无年费产品全名本来已是 IHG One Rewards Credit Card，本轮简称改为 IHG One Rewards。老名称、旧简称继续可搜索、可识别。
- 保留用户填写／导入的名字和已关卡历史名，没有读取私人数据；只在设置帮助和 README 说明现有规则：官方名称模式下，已关联的在用卡列表用简称、详情用全名。
- 公开目录与 HEAD 逐产品结构对比，除了 `name / short / aliases / formerly / sources` 所有字段完全相同；无 core 算法或数据结构修改。未改真实权益、金融条款、金额、日期、发行商、核实状态、预算、日程或进度。
- Amex Green 的现名有 2026-03-31 官方协议正文支持；Classic Green 当前营销名称只见官方索引，原页未读到，保持现名和明确待查。无需在本轮尝试绕过网络限制。

## Codex 验证

- 名称、目录结构／识别／兼容、三语测试：43/43 通过。
- 全套：1046 项，1044 通过、2 失败、0 跳过。仅 `tests/launcher.test.mjs` 的两个原生用例在 `authorize-paths` 步骤返回 1（期望 0），与此前沙盒书签授权限制一致；不能写成全套通过。
- `node scripts/prepare-release.mjs --check`、`git diff --check` 通过。
- 没有改测试代码或放宽断言，未运行金融核查、`codex exec`、kickstart 或调整任务配置。

## 请完成

1. 只读审阅此次实际 diff 和逐产品证据记录，重点确认来源正文与名称对应、旧名兼容、Citi 等级边界。全名不必全部带 Credit Card，也不必复制 SEO 标题；列表简称有意简短。不要把整个实体改为完整核实。
2. 只用编造的数据，在真实 WebKit 390px 下看三种语言：自填长名称默认保留；选官方名称后，同一张已关联在用卡在列表用简称、详情用全名且另列自填名称；IHG 当前简称及旧名称搜索；两张产品名称相近的卡仍分得开；已关卡保留记录名；未关联卡不被擅自改名。设置帮助可换行，无横向溢出。不读真实卡、账户或同步令牌，不把用户截图数据复制进演示。
3. 在同一份最终代码上运行 `node scripts/prepare-release.mjs`、`node --test tests/*.test.mjs`、`node --test tests/launcher.test.mjs`、`node scripts/prepare-release.mjs --check`、`git diff --check`。两项原生书签测试须实际通过，不删、跳过或放宽。若发现真实问题，修复后重跑受影响检查。
4. 更新本文件和 ROADMAP 的本机收尾状态，记录真实验证结果、版本和提交号。测试全过后用明确文件清单本地提交，不 push、不发布。Codex 的 `.git` 在当前会话只读，所以没有代为提交。

预期文件范围：README；docs/CATALOG、CATALOG_LOG、ROADMAP；本收尾文件及 docs/research/card-names-2026-12-24.md；src/data/cards-chase、cards-citi-capone、cards-other；src/strings/settings；tests/fixtures/catalog-keys；发布准备生成的 src/version、sw、release。未包含私人数据或新的程序模块。

真实后台运行状态本轮未查询，不必为了本任务重跑金融核查。若提交前需要确认并发状态，只读 status；不要启动、补跑或调整预算。全部检查通过后即可提交，不等待明日自动核查。

## 本机收尾结果（Claude，2026-12-24）

- 审阅：只改了资料的 `name／short／aliases／formerly／sources`、设置说明三语文案、名称清单测试数据和发布文件，没有程序逻辑改动；工作区里没有别的并行改动。旧全名都留在 `aliases`（或 Citi 旧等级名留在 `formerly`），名称清单只增不减。逐一用识别函数试过：IHG 现名、旧简称 IHG Traveler、新简称都认到无年费卡，IHG Premier 不会被认成它，Rewards Club 旧名照旧只给候选；Discover it 与 Discover it Miles 分得开；Citi 旧 World Elite 名仍自动认到 Executive（去掉等级字样后与新名相同），World Legend 作为别名认得出，不会显示成「改名前的名字」，也不推断账户等级；Sapphire、Freedom、Aeroplan、Active Cash、美银商业卡旧名都还认得。名称审计表里 6 行链接把两个网址写进同一个括号、夹着工具留下的英文字样，已改成主链接加「实际读到的页面」两个链接；其余内容未改。
- 真实 WebKit（390px，编造数据）：简体、繁体台湾、英文和深色各 28 项全部通过——默认显示自己起的长名字；切到官方名称后，同一张在用卡列表写简称（Freedom Unlimited、IHG One Rewards、AAdvantage Executive）、详情大字写官方全名并另写自己起的名字；Citi Executive 详情全名不带等级；IHG Premier、两张 Discover 分得开；已关卡在列表和详情都保留当时记的名字；没连资料库的卡不改名；只切换显示，卡的记录一字不变。资料库搜索：搜 IHG Traveler、Aeroplan Credit Card、World Elite Executive 都找得到，搜 IHG One Rewards 两张 IHG 都列出且名字分得开。设置说明完整换行，各页没有横向溢出。截图三语和深色都看过。
- 没有读私人卡、账户、备份或令牌，没有联网做名称或金融研究，没有启动核查；Amex Green 的待查照旧保留。
- 最终结果（同一份代码）：`billfold-v177`，114 个程序文件；`prepare-release`、`prepare-release --check`、`git diff --check` 通过；全套 1046 项全部通过、0 跳过，`tests/launcher.test.mjs` 10 项（含两项原生 launcher／书签授权）本机通过。基于 `adef656` 本地提交（提交号见 `git log`，本记录随该提交一起提交），未 push、未发布。
