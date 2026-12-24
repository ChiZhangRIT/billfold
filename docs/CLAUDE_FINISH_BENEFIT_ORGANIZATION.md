# 本机完成权益分类重整的验收与提交

请直接执行，不等待自动金融核查，也无需重新研究金融条款。用户已授权按方案整理，之后由用户 push。

## 当前成果

基于 f23d182；全部 68 个公开卡产品已接入分类。两页共享可用／进度／全部权益，六种性质；18 段混写说明拆项，原金融字段和三语完整原文保留。详细文件与行为见 `docs/research/benefit-organization-applied-2026-12-23.md`。目前为未提交修改，当前环境 `.git` 只读。

## 执行范围

1. 审阅本轮 diff，重点验证：稳定 key 与原用量／券／个人设置没有迁移；未激活和未知资格不能进可用；主卡／AU 说明和按钮限制；年度积分到账不作使用额度；消费券关联不自动填日期、不标到账、不新建实际券；全目录可查未记录的年度赠送；原 pending、来源和清单引用保留。若发现真实问题，修正并补有意义的回归测试。
2. 用编造数据做 390px 三语与深色验收。至少覆盖 Boundless 主卡／AU、DoorDash 互斥资格及登记状态、年度定级晚数；Hilton 开卡奖励券与消费券关联；Venture X 周年积分及旧记录；Delta MQD／休息室拆项；Southwest 选座与折扣码；保险收起时待确认可见；搜索／按卡／按类型筛选；隐藏／恢复与关闭卡历史；目标／记一笔／券选择面板打开后卡删除或离开页面，不残留可写面板或抢焦点。
   - 可用 `swift tools/snapshot.swift /tmp/billfold-organization.png --width 390 --hash '#/benefits' --lang en --state <编造数据.json> --today 2026-12-23`；截图只留临时目录。不要打开实际持有数据来验收。
3. 运行 `node scripts/prepare-release.mjs`、`node --test tests/*.test.mjs`、`node scripts/prepare-release.mjs --check`、`git diff --check`。两项原生 launcher／书签测试必须在正常本机权限下通过，不能删、跳过或放宽。Codex 的沙盒失败为系统 `sandbox_extension_issue_file … Operation not permitted`，不是通过。
4. 全部通过后将验收结果写入实施记录，关闭 ROADMAP 中本机验收待办，按本轮具体文件清单本地提交。不要夹入新出现的其他工作，保留并发修改。不要 push、不要发布，不等待后台下一次运行。

只做这次分类的审阅、修正、测试与本地提交。不读取私人账户、备份或令牌，不联网重新核金融条款，不运行金融核查、codex exec、benefits-update.sh 或 kickstart，不改预算／日程／进度文件。目录分类不等于金融证据全部核实；原证据限制保留。

## Codex 最终运行记录

- 发布清单：`billfold-v162`，109 个程序文件；`prepare-release --check` 与 `git diff --check` 通过。
- 完整运行 `node --test --test-reporter=tap tests/*.test.mjs`：991 项，989 通过、2 失败、0 跳过。
- 两处失败均在 `tests/launcher.test.mjs` 的 `authorize-paths` 签发测试目录的书签阶段（第 235／265 行），未涉及真实私人目录；当前沙盒无法签发系统安全作用域书签。必须本机复跑，不能当作通过或改掉断言。
- 修改过的页面／核心／目录结构与记录面板专项 120 项通过；随后全套除上述两项均通过。
- `f23d182` 对比：68 产品、146 福利版本、321 段完整三语说明的原金融字段一致；只新增分类、别名、拆项和到账口径元数据。
- 未执行本地提交、push、发布或额外金融核查。
