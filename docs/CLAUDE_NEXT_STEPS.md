# 转发给 Claude：2026-12-14 手动补证与周期修正收尾

用户 2026-12-15 已明确授权：修改确认无问题后本地提交，不 push。提交前复查未发现新的代码问题，相关专项通过；本机 launcher 测试的沙盒外复跑申请被自动审批策略拒绝，Git 元数据仍只读。请在本机完成剩余复测及提交，不再等待另一次确认。

上一轮 3beb4d4 的审阅与 statementYear 实现已经完成，不重做。今天早上三个自动核查提交 57517d4、7f921cd、ae2372b 已验证并合入，均无 push；本轮是在其后的手动资料修改。Codex 此会话 Git 元数据只读，现交接本机审阅与本地提交。

请先读 CLAUDE.md、CATALOG_LOG 顶部、`docs/research/official-gaps-followup-2026-12-14.md` 及 `public-evidence-2026-12-14.json`，只读查 status；如后台运行中，先只读审阅，不中断它。不启动金融核查、codex exec、benefits-update.sh 或 kickstart，不改预算／周进度 JSON，不读私人数据、账户、备份、令牌或真实浏览器 state。

1. 审阅本轮资料及清单，尤其确认：
   - Amex 是从匿名原始 HTML 的 __INITIAL_STATE__ 读到 21 项报价，已经取得原页内容，不再只是搜索索引；Hilton 1:2、最低／最高／递增、预计时间一致。Iberia 官方文章冲突及其他缺口仍保留，不批量改 ok。
   - Wells Fargo AU 限制来自一般协议 TC001 第 3 节，可以在共用计划；不能恢复已移回 Autograph 的专属转点／不过期条款。
   - Apple Savings 当前两处原页及独立原始 HTML 都为 3.50%；未来日期营销摘要没有用作当前利率或未来自动变更。只更新官方参考，不改个人 APY。
   - Reserve $300 复用 statementYear，继续显示“约…重置”，AU 共用说明和汇总不重复。
   - Citi AA Executive Avis $120 按自然年，2023 原版公告已有依据；不将 World Legend 新版其他权益／费率套到旧账户。
   - Explorer 两张通行证开户后及每 12 个月发，首年应显示预计，不给 AU 新的一批，实际有效期仍按券面。
   - Venture X $300 保留卡年，结账抵扣和退款恢复说明准确。所有 key、金额、用量保留。
2. 只用编造数据验收 390px 三语言的 Reserve 周期／AU、Explorer 首年券、Citi 自然年及来源、Apple Savings 个人 APY 保留。不得因自动计算使用近似锚点就说已经掌握真实账单日。
3. 运行 prepare-release 及完整测试，确认两项 launcher／书签测试在本机通过；保留全部测试及断言。Codex 最终结果见 CATALOG_LOG，不重复旧轮测试结论。
4. 修复审阅发现的问题，通过后明确文件范围暂存、中文本地提交，不 push、不 reset 或覆盖其他修改。报告提交号、测试总数及跳过数、工作区／后台状态。

其余官网证据仍由 Codex 负责；Michaels 付款、旧 Preferred／Altitude Reserve 周期、完整保障与产品迁移未确认的不要猜。没有实际修复就不要另造无意义提交；但本轮有未提交的资料修改，需要审阅后收尾提交。完成后继续负责界面、文案和产品功能。
