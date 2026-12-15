# 可直接转发给 Claude

## Prompt 1：立即验证并提交现有修改

请在 `/Users/chizhang/Documents/Repositories/billfold` 完成本机验证与本地提交，不再等待自动审核或用户再次确认。先读 CLAUDE.md、CLAUDE_NEXT_STEPS 和 CATALOG_LOG 顶部，只读查后台状态；不启动真实金融核查、codex exec、benefits-update.sh 或 kickstart，不改预算、周进度 JSON，不读私人账户／备份／令牌。

先审阅当前 12-14／12-15 收尾修改，运行 `node scripts/prepare-release.mjs` 和 `node --test tests/*.test.mjs`；确认两项 launcher／书签测试在本机通过。若有真实问题，修复并复测；不删测、不跳过、不放宽断言。全部通过后按明确文件范围本地提交，不 push。

本步文件范围是原有 14 个待提交文件：docs/CATALOG_LOG.md、CLAUDE_NEXT_STEPS.md、ROADMAP.md，release.json，src/data/cards-chase.js、cards-citi-capone.js、checks.js、coverage.js、deposits.js、programs.js，src/version.js、sw.js，以及 docs/research/official-gaps-followup-2026-12-14.md、public-evidence-2026-12-14.json。新写的 12-15 补证文件、补丁和本 prompt 留到下一步，避免与当前批次混在一起。

提交后审阅今天独立工作区保留的已验证成果 4e2b010、b25d970、a067028，按 BACKGROUND_WORKSPACE 规则合入。合并须保留当前较新的手动证据，不以旧 checks 覆盖新结果；真实冲突逐项处理。组合版本重新准备发布清单并完整测试，通过后完成本地提交，不 push。不要手改排班 JSON、删除待合并副本或 reset 覆盖现有工作。

报告实际提交号、完整测试数量／失败／跳过、今天后台成果是否全合入、工作区是否干净；有阻碍指出具体原因，不等待下一天自动核查来解决。

## Prompt 2：应用 Codex 新取得的公开证据

在前一步收尾后，读 `docs/research/official-gaps-followup-2026-12-15.md`、`public-evidence-2026-12-15.json` 和 `2026-12-15-followup.patch`。本轮新找到的是旧 Preferred $50 原版 PDF（明确账单年度），以及由产品列表逐卡对应的 Amex 购物保障／延保指南。不是搜索摘要。

补丁目前仅在公开源文件临时副本中应用、相关 97/97 测试通过；主目录尚未应用。请先检查补丁与最新代码的兼容性，审阅来源和适用范围，再应用或手动合并；不得覆盖前一步审阅或后台的新修改。保留 key、金额、券／用量记录和历史截至日；不要把单项指南核实写成整卡完整成功，也不要把指南当保险主合同。

用 `node tools/catalog-checks.mjs apply docs/research/manual-results-2026-12-15.json` 写四项 partial，补 CATALOG_LOG 和 ROADMAP；关闭“旧 $50 周期没有正式出处”的具体待办。保留已明确的个人通知、定向报价和非公开历史版本限制，不为追求全绿改成 ok。

运行 prepare-release 和本机完整测试，通过后本地提交、不 push；报告实际结果。不要为验收启动真实自动核查，不改调用额度、日程或进度 JSON，不读私人数据。后续继续负责界面、文案和产品功能。
