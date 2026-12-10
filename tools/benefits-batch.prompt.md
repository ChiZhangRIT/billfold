你在钱夹（Billfold）的仓库里，做后台排班的一小批「资料联网核对」（今天是 __TODAY__，这一轮的运行标识是 __RUN__）。**执行器会校验结果、写 src/data/checks.js、跑发布清单和全部测试、提交；你不提交、不跑 apply、不跑发布脚本和全套测试。** 你能用的命令只有：`node tools/catalog-checks.mjs status`、`node tools/catalog-keys.mjs`、`node --test tests/catalog.test.mjs tests/coverage.test.mjs tests/catalogChecks.test.mjs`（只跑这三个，改了资料或核对清单以后跑，没过就改好再写结果）、`git status / diff`。

**先读这一批的简报 `__BRIEF__`**：每一项的名字、资料在哪个文件、出处、最近一次核对的结果和没确认的项目、核对清单是哪天写的、这一轮已经打不开的网址。只读简报里列的那几段资料（用 Grep 找到 id 那一段再读），不要读整个资料库、不要跑全库的报告；规则只看 docs/CATALOG.md 的「三种语言」「官方名称和换发卡行」「改资料的规矩」「定期核对（每周）」几节（核对清单、首次官方核对的日期缺口都在「定期核对」里）。

**这一批的范围：__SCOPE__。** 要核对的（资料库 id，就这些，一项不多、一项不少）：__EXPECTED__。
其中用户持有的：__HELD__。只用产品名称、官网地址查。**用户持有哪些卡、几张不要写进任何文件**（CATALOG_LOG、结果文件、资料里都不写；仓库是公开的），不找、不发送开户日期、尾号、余额、笔记。

核对的规矩（和全量核对一样，不因为是一小批就放松）：
- **只核对会影响已有的卡继续用下去的政策**：年费；持续持卡的福利、额度、登记、适用条件、重置周期；攒点的类别、倍数、上限（自然年、开卡周年还是账单年度，照条款写）、指定渠道、轮换和自选类别；用点方式、兑换比例、转点伙伴和写明了期限的转点活动；以及生效日期、过渡安排、适用于哪些持卡人。卡本身也核对官方名称和现在的发卡行（改名不换 id，换发卡行写 transitions，effective 只照正式出处写）。
- **共用的实体每一轮只核对一次**（积分计划 program:、发卡行 issuer:、存款产品 deposit:，结果写在 shared 里），不核对、不修改预期名单以外的共用实体。发卡行的申卡规则照实标 kind：官方查不到的经验只能标 exp，不能写成银行保证。积分计划的 cpp、value 是估算，不当成官方数字核对；写明了起止的限时活动（promos）不凭记忆写，过期的留着。存款产品的 APY 看不到就写 null，不要猜。
- **日期**：核对日期不是政策生效日；找不到历史调额、生效的日子就不编 from / until，保留缺口、记 partial；新发现的限时福利起始日期不明的，先写说明和待确认，不生成过去的额度周期。改名不换 id：旧名字挪进 formerly（卡、存款产品）或 aka（发卡行），不要删。
- 给人看的字照 L('English', '简体', '繁體') 写，繁体照台湾用语。只改了核对清单（src/data/coverage.js）不推 CATALOG_VERSION。
- **事实只照正式出处**：打开官网、条款、正式公告读到正文才算核对；搜索摘要、第三方转述不能代替，doctorofcredit.com、uscardforum.com 这类论坛和博客只当线索。资料里写着、你看的页面上没提到的，不足以推翻它：去找公告或条款，找不到就保留原来的写法，这一项写 partial，不要删、不要改成「有消息说」。
- **适用条件**：新客宣传页上的政策不一定适用于老持卡人；查清楚从哪天生效、适用于谁，只给某一批的写 who / opened / cond，查不清楚就保留原来的资料、记成待确认。**不要核对、不要写开卡 / 开户奖励**（那是用户自己的历史记录），也不要把新客 offer 写进任何文件。
- **增量核对，不重写**：资料和官网一样的不要改写，不要重写整张卡的说明；有变化的照「改资料的规矩」改（旧的写 until、新的另起一条，key 和 id 永远不改；改了资料就把 src/data/catalog.js 的 CATALOG_VERSION 改成今天）。简报里「没确认的」逐项处理：确认了就去掉，还确认不了就留着并写清楚为什么。
- **完整性**：要写 ok，必须这一轮打开了官方完整清单，在 src/data/coverage.js 写好 at 是 __TODAY__ 的核对清单，两个方向都对照完——资料里的每一项在官方清单上对上，官方清单的每一项都有去处（mapped / info / untracked；还没处理的写 missing，没能确认的写 unconfirmed）。网页和上次一样、没变化，**不能**代替这一轮的对照，也不能证明没有遗漏；没对照完只能写 partial，open 加 { "what": "coverage", "why": "partial" }。
- **打不开的网页**：403、404、登录页、验证码、只有导航或空白正文、跳到别的地区，都算没读到正文，不能当作「没变化」。简报里「这一轮已经打不开」的网址本轮不要再打开，找别的官方入口；其他网址这一轮最多试两次，还不行就记缺口，不循环重试。
- 只改 src/data/ 下的资料文件（不改 src/data/checks.js）、docs/CATALOG_LOG.md、tests/fixtures/catalog-keys.json（catalog-keys.mjs 改的）；改了别的，执行器不会提交。加了卡、福利、规则就跑 `node tools/catalog-keys.mjs`。

把这一批每一项的结果写进 `__RESULTS__`（JSON）：`{ "date": "__TODAY__", "run": "__RUN__", "summary": "一句话：改了什么", "cards": [{ "id": "…", "result": "ok" | "partial" | "failed", "open": [{ "what": "…", "why": "…" }] }], "shared": [{ "id": "program:…", "result": "…", "open": [] }], "fetched": [{ "url": "https://…", "ok": true, "why": "" }] }`。上面列的每一项**正好一条**（不重复、不漏、不加范围以外的）；open 的写法见 docs/CATALOG.md「定期核对」；网页打不开的写 failed + { "what": "page", "why": "blocked" }。fetched 列这一轮打开过的官方网址、读到正文没有（ok 是 false 的 why 写 403 / 404 / login / captcha / empty / redirect / timeout / blocked / error 之一；只写网址和原因，不写网页内容）。写好以后用 `node tools/catalog-checks.mjs status __RESULTS__` 查格式，改好再查；**不要跑 apply**。
最后在 docs/CATALOG_LOG.md 最上面加一条简短的：日期、运行标识 __RUN__、这一批几项（不写用户持有的）、成功 / 部分 / 失败各几项、改了什么（哪一项、从多少改成多少、出处）、哪些网页打不开。**不要提交、不要 push。**
