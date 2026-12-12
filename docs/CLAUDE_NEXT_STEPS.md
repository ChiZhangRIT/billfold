# 转发给 Claude 的执行说明

请在 `/Users/chizhang/Documents/Repositories/billfold` 接着做。用户已经授权：先审阅 Codex 本轮修改、完成本机验证，全部通过后本地提交并恢复干净工作区；之后继续界面、文案和产品功能，不 push。官网研究和资料纠错继续由 Codex 负责。

1. 先读 CLAUDE.md、README、DATA_MODEL、CATALOG、MODULES、ROADMAP，以及 docs/CATALOG_HANDOFF.md、CATALOG_LOG 顶部最新记录、docs/research/benefits-completion-2026-12-11.md。审阅 `git status --short` 和完整 `git diff`，包括未跟踪文件。保留现有工作，不 reset，不覆盖其他会话修改。不要用此前 875/875 的报告替代本批验收。
2. 只读执行 `node tools/benefits-install.mjs status`。Codex 最后确认后台未运行；最近那批 2026-12-11T20:24:27Z 启动，20:39:15Z 结束，不要拿早上退出码 6 当结果。如果已有新任务在运行，先只读审阅，等结束再编辑／提交；不要 kickstart、手动补跑、改预算或写 weekly JSON。
3. 用户已明确福利页要列所有在用卡，包含 AU。Codex 已实现 `benefitInventory`，保留缺日期、首年房券、待确认资格、按次项目、个人开卡奖励及其他权益入口。请审阅 core/benefits、views/benefits、strings/benefits、CSS、catalog 的 holder／optGroup，以及新增 inventory／catalog 测试。AU 不自动拥有第二份共享额度；主卡专属条款须可见。同期月／季 DoorDash 资格互斥，历史记录不得改写。
4. 审阅 Boundless、8 款产品的 Instacart 和 11 款产品的 DoorDash 新数据；新航空 offer 首窗口横跨 7 月，只一份额度。截图中的个人金额／日期不能入公开仓库，官网新客 offer 不能覆盖个人历史奖励。所有在用卡应有入口，但仍尊重用户明确隐藏的福利。
5. 审阅前批与本批全部资料、Target／Michaels、core/merchants 的旧自记同名编辑兼容，以及 BofA Rewards 四档和编辑页新增 +10%。累计手动处理 37 个不同实体（9 完整成功、28 部分），不是全部核实。Michaels 门店受理、Apple Savings 冲突、BoA 地区产品及其他未确认项不要猜或批量改为 ok。
6. `tests/benefitsRunE2E.test.mjs` 现在按实际域名集合核实探测，不写死 2 个网站；依然要求 Discover 的 alwaysAllowed 获准数为 1。`tests/voucherSheet.test.mjs` 保留券不进入周期额度组的断言，同时验证新卡首年说明单独出现。不要为了全过继续弱化这些检查。
7. 运行 `node scripts/prepare-release.mjs` 和 `node --test tests/*.test.mjs`。885 项的最终结果见 CATALOG_LOG 最新记录，日志 `/tmp/billfold-20261211-benefits-full-tests.log`。Codex 已独立复现 launcher 两项的权限原因：编译成功，空的临时测试目录在签发安全作用域书签时报 `sandbox_extension_issue_file ... Operation not permitted`。在允许签发书签的本机环境复跑 launcher 及全套；遇到代码问题修复重测，不删测试、不跳过后称全过。不要启动真实模型 CLI 或读私人账户。
8. 使用编造的 demo state 做 390px 的福利页窄屏验收：Boundless 主卡／AU、缺周年日、首年房券、两档 DoorDash 确认、按次福利、自己的开卡奖励、同名卡辨识和焦点回落；另看 Target 网站及 Michaels 门店待确认。此前 snapshot 被系统沙盒拒绝并超时，尚无可验收截图。
9. 全部通过且后台空闲后，以明确文件列表暂存并中文本地提交，不 push。Codex 当前会话的 Git 索引写入曾被自动审批拒绝，工作区尚无本批提交；不要用旧的 331e4d3 或你的早先提交号代替。提交后给用户真实提交号、最终测试结果、是否干净、是否后台空闲，并明确未发布。

完成上述收尾后继续界面、三语文案和产品功能。同步／备份／恢复那组与其他 App 共用文案仍按原约定处理，不擅自修改其他仓库。资料缺口不阻止审阅与测试；需要补证据的保留可见待确认，不另启一轮自动金融核对。
