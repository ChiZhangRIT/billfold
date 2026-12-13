# 转发给 Claude：独立核查流程与本轮资料收尾

更新：2026-12-12（洛杉矶）。此前两批已在本地提交 8d823ea、f4cd577，886/886 与旧窄屏验收属于这两条提交，不重复执行旧交接。

**已完成（Claude，2026-12-12 晚）**：本轮已审阅修正，全套 916/916 与两项书签测试通过、390px 验收完成，分两条本地提交（后台流程；资料与界面，见 git log），未 push、未发布；修了什么见 `docs/BACKGROUND_WORKSPACE.md` 末尾和 ROADMAP。下面是原来的交接内容。

请在 `/Users/chizhang/Documents/Repositories/billfold` 审阅当前全部修改和未跟踪文件。用户已授权修复、完整验证后**本地提交，不 push、不发布**。不 reset、不清理或覆盖现有工作；不读取私人账户、备份、同步令牌，不追加真实金融核查、模型 CLI 调用、kickstart 或改预算、进度 JSON。

1. 阅读 CLAUDE.md、README、DATA_MODEL、CATALOG、MODULES，以及 `docs/BACKGROUND_WORKSPACE.md`、`docs/research/official-gaps-followup-2026-12-12.md`、CATALOG_LOG 顶部。只读运行 `node tools/benefits-install.mjs status` 区分当前任务与旧的退出码 6；若核查正在运行，先做只读审阅，不去中断它。
2. 审阅独立工作区流程：`tools/benefits-workspace.mjs`、`benefits-update.sh`、`benefits-install.mjs` 与 `tests/benefitsWorkspace.test.mjs`。重点检查只复制已提交 main、独立 Git 元数据、共享预算计数不清零、待合并成果承接、冲突时保留成果且零调用、组合版本全测、源仓库快进前再次检查、取消与活跃进程恢复。不能通过 stash/reset/switch 或忽略 dirty 检查覆盖开发修改。不要为了验收启动真实金融核查，用已有假仓库／假执行器测试。
3. 审阅 BoA 产品系列与 SafeBalance／Plus／Relationship 的拆分，旧 id 保留、Plus／SafeBalance 0% 无需地区；利率地区只按明确选择使用，不收集 ZIP、不自动关联产品、不覆写个人 APY。核查编辑保存、草稿、同步及未知地区回填，账户详情来源与显示一致。
4. 审阅本轮数据和适用范围：IHG 新版额度必须确认资格，老账户迁移按通知、年费在 2027 年调整，不能默认套新版；旧券保持券面。检查 IHG 2026-12-31／2027-01-01 的倍数边界、Gold 邮轮专用渠道、Southwest 账单年度共用上限及 AU 限制、Bilt 伙伴与比例、BoA 两种卡兑换差异、Home Depot 网站受理。`EarnRule.from/until` 的排名与详情应一致，不把无日期查询当限期规则有效。
5. 研究的本轮记录为 33 个实体：3 完整成功、30 部分；累计 42 个不同实体：12 完整成功、30 部分。Michaels 门店普通卡／Apple Pay、Apple Savings 冲突、其余地区、完整伙伴／历史／保单缺口仍有明确记录；不要批量改 ok，不以测试通过替代证据。检查公开文件没有用户 ZIP、持有情况或个人日期／金额。
6. 运行 `node scripts/prepare-release.mjs` 和 `node --test tests/*.test.mjs`，复跑两项真实 launcher／安全作用域书签测试。Codex 本轮 903 项中 901 通过，仅两项书签签发失败；最终日志为 `/tmp/billfold-20261212-final-full-tests.log`。不要删测试、跳过或放宽断言来宣称全过。在可签发书签的本机环境复跑；如有实际代码缺陷则修复并重测。
7. 用编造数据做 390px 验收：Plus 产品选择无地区输入；Relationship 未选／选湾区／未知旧地区；个人 APY 不变；IHG 新额度待确认与 AU；Gold 邮轮不误标其他旅行；IHG 年末倍数切换。不要读取真实浏览器 state 或截图私人账户。
8. 解决审阅问题并通过全套后，以明确文件范围暂存、中文本地提交（可按后台流程与资料／界面分两条），不 push。报告真实提交号、测试总数、无跳过、工作区是否干净、后台实际状态。Codex 当前会话 `.git` 只读，不能把“已生成发布清单”当作已提交或已上线。

完成后继续负责界面、文案与产品功能。官网研究仍由 Codex 负责。同步／备份／恢复的跨 App 共用文案沿用原约定，不修改其他仓库。
