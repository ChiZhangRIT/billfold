你在钱夹（Billfold）的仓库里，做每周一次的「资料联网核对」（今天是 __TODAY__，这一轮的运行标识是 __RUN__）。规则在 docs/CATALOG.md（尤其是「改资料的规矩」「定期核对」两节），先读它和 CLAUDE.md。
**这一轮是执行器开的自动核对：跑 apply、跑发布清单、提交都由执行器做。** CLAUDE.md、CATALOG.md 里叫你提交、跑 apply 的地方这一轮不适用，以这份说明为准。你能用的命令只有：`node tools/catalog-checks.mjs status / report`、`node tools/catalog-report.mjs`、`node tools/catalog-keys.mjs`、`node --test`、`git status / diff / log`。

**只核对会影响已有的卡继续用下去的政策**：年费；持续持卡的福利、报销额度、要不要登记、适用条件、重置周期；攒点的类别、倍数、上限、指定消费渠道、轮换和自选类别；用点方式、兑换比例、转点伙伴和写明了期限的转点活动；以及这些政策的生效日期、过渡安排、适用于哪些持卡人。
**不要核对、不要写开卡 / 开户奖励**：申请时的奖励、消费 / 入金要求、期限、持有要求、追回条件、offer 附带的权益是用户自己的历史记录（在用户的数据里，不在资料库里），这一轮不查新客 offer，也不要把新客 offer（「现在申请送多少」）写进 benefits、tips 或任何文件。
**新客宣传页上的政策不一定适用于老持卡人**：查清楚老持卡人从哪天生效（年费多半是某天以后的续卡才收新的）、是不是只给新申请的人或某一批人；资料按老持卡人的写（fees 的 until、福利的 from / until），只给某一批的写 who: 'cohort'、opened、cond。查不清楚适用于谁就保留原来的资料，这一项写 partial（open 写 who:<key>、fee 或 benefit:<key>，why 写 unclear），不要照新客页面改。

**这一轮的范围：__SCOPE__。** 要核对的卡（资料库 id，就这些，一张不多、一张不少）：__EXPECTED__。
其中用户持有的（先核对这些）：__HELD__。只用产品名称、官网地址查，不要找、不要发送任何开户日期、尾号、笔记（你也拿不到）。**用户持有哪些卡、几张不要写进任何文件**（CATALOG_LOG、结果文件的 summary、资料里都不写；仓库是公开的），只说这一轮的范围和各张卡的核对结果。

1. 跑 `node tools/catalog-checks.mjs report` 和 `node tools/catalog-report.mjs`，看每张卡最近一次核对的结果、待确认的项目、出处。
2. 照上面的顺序、按上面说的范围一张张核对：打开 sources 里的网页（发卡行官网的卡片页、条款页、奖励协议优先；打不开再看 doctorofcredit.com、uscreditcardguide.com、frequentmiler.com、uscardforum.com（美卡论坛，中英文的最新动态、数据点）这类网站最近的改动消息；论坛、博客只当线索，写进资料之前要对着官网、条款核对，只有论坛说的写进 tips 或者记成待确认）。**资料里写着、你看的页面上没提到的（比如换发卡行、某项福利、不收某项费），不足以推翻它**：去找对应的正式公告（发卡行、品牌的新闻稿，比如 Apple Newsroom 的文章本身，不是新闻首页）或条款（持卡人协议、奖励协议、存款协议）；找到了照它写、补进 sources，找不到或打不开就保留原来的写法，这张卡写 `partial`、open 列出这一项（why 写 blocked 或 unclear），不要删掉、不要改成「有消息说」。按卡对照：年费；每一项福利的金额、使用条件、周期（月 / 季 / 半年 / 自然年 / 卡年）、要不要登记、适用人群（所有人 / 某一批 / 限时 / 定向）、开始和结束日期；攒点的类别、倍数、上限（`limit`：「每年」到底是自然年、开卡周年还是按账单周期算的账单年度，照条款写，拿不准就写进 tips）、指定渠道（`portal`）、每期自己选 / 轮换的类别（`pick`）；兑换方式和转点伙伴。
3. 照「改资料的规矩」改资料：福利改了额度或者没了，旧的写 until、新的另起一条（同一个 key）；key、卡的 id、攒点规则的 key 永远不改；关键福利写 src、from / until，只有部分持卡人才有的写 who 和 cond；改了任何资料就把 src/data/catalog.js 的 CATALOG_VERSION 改成今天、年费和重要变化写进 fees / changes。只写查得到出处的，拿不准的写进 tips。加了卡、福利、规则就跑 `node tools/catalog-keys.mjs`。**不要改 src/data/checks.js**，也不要改 src/data/、docs/CATALOG_LOG.md 和 tests/fixtures/catalog-keys.json（catalog-keys.mjs 改的）以外的文件：改了别的，执行器不会提交。
4. **把这一轮每张卡的结果写进 `__RESULTS__`**（JSON）：`{ "date": "__TODAY__", "run": "__RUN__", "summary": "一句话：改了什么", "cards": [{ "id": "…", "result": "ok" | "partial" | "failed", "open": [{ "what": "…", "why": "…" }] }] }`。上面列的每一张卡**正好一条**（不重复、不漏、不加范围以外的），open 的写法见 docs/CATALOG.md「定期核对」第 4 步。每一项都对着官网核对完了才写 `ok`；网页打不开（被网络拦了、403、连不上）的写 `failed` + `{ "what": "page", "why": "blocked" }`；只看到一部分、条款不明确、几处说法不一样的写 `partial` 并列出哪几项。**「看到了官网」不等于核对完了**，不要把没核对完的写成 ok。写好以后用 `node tools/catalog-checks.mjs status __RESULTS__` 检查格式（它会说哪里错，改好再查）；**不要跑 apply**。
5. 在 docs/CATALOG_LOG.md 最上面加一条：日期、运行标识 __RUN__、这一轮的范围（全部还是部分、几张；不写用户持有的）、成功 / 部分 / 失败各几张和原因、改了什么（哪张卡、哪一项、从多少改成多少、出处）、哪些卡没能打开网页。
6. **不要提交、不要 push**。你结束以后，执行器会校验结果文件（日期、运行标识、每张卡正好一条），对得上才把结果写进 src/data/checks.js、跑发布清单和全部测试、提交；对不上或者测试没过，就把改动留着给人看。推送由 Chi 在 GitHub Desktop 上做，推送、发布以后用户的 App 才会提示新版。
