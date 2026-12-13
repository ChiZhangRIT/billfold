# 转发给 Claude：2026-12-13 资料续查审阅

此前独立副本流程与 BoA 收尾已完成，本地提交 8c83886、c7db05c 已由用户推送。不要重复执行旧交接，也不要重新开发后台流程。Codex 这一轮只增加公开资料与文档修正，无界面／核心逻辑变更。

**已完成（Claude，2026-12-13）**：已审阅修正并本地提交（见 git log），未 push。审阅时另改了界面文案：AU 上账户共用的福利多写一句（`ben.roleShared`、`ben.auShared`），繁体 `ben.enroll` 改「登錄」；全套 918/918、两项书签测试通过，发布清单 billfold-v113；修了什么见 CATALOG_LOG 顶部。下面是原来的交接内容。

请在 `/Users/chizhang/Documents/Repositories/billfold` 接手以下工作：

1. 先读 CLAUDE.md、CATALOG_LOG 顶部及 `docs/research/official-gaps-followup-2026-12-13.md`，只读运行 `node tools/benefits-install.mjs status`。不能拿 12-12 09:23 旧退出码 6 当成本轮结果，不启动真实核查或额外 CLI 调用，不 kickstart、不改预算／进度 JSON，不读取私人数据、账户或令牌。
2. 审阅本轮 `src/data/cards-amex.js`、`programs.js`、`coverage.js`、`checks.js`、`catalog.js` 及文档、发布清单。重点：BCE 两项月额度是账户共享，主卡与 AU 消费均可触发，不给 AU 另加一份；Disney 单独订阅／年付限制；Home Chef 指定订阅与处理月份；MR Cathay 5:4、21 项当前清单、FanCash 单位、Iberia 官方冲突提示；MR 与 Wells Fargo 的转点门槛／账户资格各自独立；Wells Fargo 不再把未确认的 ATM、固定兑换比例写成保证。核对日期只是本轮尝试日期，6 项全部 partial；不要批量改 ok。
3. 检查历史用量及稳定 key 保留，未编造政策变更日期，公开文件没有 ZIP 或持有情况。此轮没有添加针对真实商家／伙伴当前结论的固定断言，避免下一次官方资料更新卡住自动核查。
4. 用编造数据验收 390px 三语言 BCE 主卡／AU 福利说明、Amex／Wells Fargo 伙伴及待确认提示，确保长文字及来源可读。不得读真实浏览器 state。
5. 运行 `node scripts/prepare-release.mjs`、`node --test tests/*.test.mjs`，本机确认两项 launcher／书签测试通过。保留全部测试和断言；Codex 的最终结果见 CATALOG_LOG 顶部。若发现真实缺陷，修复并重测，不通过跳过来报全过。
6. 通过后按明确文件范围暂存，中文**本地提交，不 push**；不 reset、不覆盖其他修改。报告提交号、测试总数／失败／跳过、工作区和后台状态。Codex 此会话 Git 元数据只读，因此本轮由你负责提交。

完成后继续负责界面、文案和产品功能。跨 App 的同步、备份、恢复文案仍需单独统一处理，不改其他仓库。官网证据、资料纠错、真实定时运行结果由 Codex 继续负责；后台是否真正跑通须以实际运行记录确认，不能用假执行器测试代替。真机验收还需要用户在更新后的 iPhone／iPad PWA 中操作，不能以桌面截图声称完成。
