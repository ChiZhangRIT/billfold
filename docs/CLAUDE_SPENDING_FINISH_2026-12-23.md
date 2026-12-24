# 2026-12-23：消费目标补证后的本机收尾

用户已授权审阅、修复、全套通过后本地提交；不 push、不发布，不等待下一次自动核查。本轮 Codex 已完成资料和实现，当前修改未提交，起点是 `2b894e6`。不要回滚已有提交或其他人的并行修改。

Codex 最终验证：`billfold-v159`，980 项中 978 通过、2 失败、0 跳过；两项原生书签失败已用全新临时空目录复现，系统明确报 `sandbox_extension_issue_file … Operation not permitted`。执行器相关 37 项针对性测试通过。没有删除测试，也没有把两项失败写成已通过。

## 先读

- `docs/research/spending-followup-2026-12-23.md`
- `docs/research/spending-followup-sources-2026-12-23.json`
- `docs/research/spending-followup-results-2026-12-23.json`
- 工作区 diff；按文件逐项审阅，不将未核实历史边界当成当前确定规则。

## 本轮修改

12 张卡新增 18 条目标，原 8 条保留；`src/core/goals.js` 和 `src/ui/goalSheet.js` 支持 LP／03-01 资格年及明确估算的账单年度；核对结果工具接受真实 `goal:<key>`，执行器从改后的磁盘目录重读目标 key，目标自己的出处也会进入原有网址清单。没有改变预算、重试日程或启动逻辑，没有增加真实模型调用。

重点检查：

1. Citi Executive 的 LP 输入、进度、读屏都无美元符号，不能把消费额或预计奖励当成实际点数；跨 2 月 29 日及 3 月 1 日保留旧记录。
2. Citi Platinum 显示“约／estimated”，完整重置条款仍待确认；续卡／收到和消费达标分开。不要根据搜索索引把这一项改成完整核实。
3. Hyatt 重复 $5,000 不擅自清零；Brilliant 只跟踪一次选择资格，不默认发房券；SQC、LP、定级房晚不当作可兑换券。
4. 旧 Hilton 消费房券／Priority Pass、Aeroplan 月度加赠保留原说明及待确认；页面没提不等于已取消。没有终止原文就不编截止日。
5. `goal:` 待确认的合法／非法 key 校验、执行器重读、来源地址及暂停绑定约束仍然有效；不要只改手动结果工具而漏掉自动执行器。回归测试使用临时仓库、假助手和编造目录，不钉死真实政策。

## 本机验证与提交

1. 只读运行 `node tools/benefits-install.mjs status`，确认可修改／提交的时机。不要启动金融核查、`codex exec`、`benefits-update.sh`、`benefits-run` 或 `kickstart`，不读私人目录或令牌、不改预算或进度文件。
2. 在 390px 下用编造数据查看三语：LP 目标与面板、账单年度估算、Brilliant 自选奖励、Aeroplan SQC、IHG 2027 第四晚尚未开始、主卡与 AU、旧权益待确认。不要使用个人截图日期或持有情况作为测试夹具；临时截图不提交。
3. `node scripts/prepare-release.mjs`，`node --test tests/*.test.mjs`，`node --test tests/launcher.test.mjs`。Codex 环境两项会在 `authorize-paths` 签发书签步骤失败；本机必须通过。不要删除测试、跳过或放宽断言。
4. 若审阅发现实际问题，修好并跑相关回归及最终全套；否则不再改研究结论。把本轮公开文件和发布清单一起本地提交，保留所有旧记录。不 push、不发布。
5. 回报提交号、版本、最终测试数、窄屏结果及仍受证据限制的具体项。个人通知、未公开历史版本无需等成“成功”才能提交。

本机收尾不包含重新联网查金融资料；原文打不开时不扩大域名权限或追加核查调用。该保留的限制已经在研究记录和目录中明确标出。
