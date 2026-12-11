# 钱夹（Billfold）开发约定

银行账户和信用卡的管理 App（自己用）。**先读**：`README.md`（行为规格，从用户角度写）、`docs/DATA_MODEL.md`（数据结构和规则，改合并、算法前必读）、`docs/CATALOG.md`（内置的信用卡资料和怎么更新）、`docs/MODULES.md`（各模块的接口）、`docs/ROADMAP.md`（分步计划和已定的决定）。

## 交流语言

- 和 Chi 交流**一律用简体中文**：进度、完成报告、审查结果、recap、提问都是；子任务、审查流程返回的英文结果也要转成中文再说
- 代码、命令、文件路径、官方产品名称（Apple Card、Costco.com、Customized Cash……）保留原文，不翻译

## 技术约定（和 pick-nest、babble、house-ledger 这几个仓库一致，拿不准的以 PickNest 的代码为准）

- **无构建**：原生 ES modules，没有 `package.json`、没有 npm 依赖、没有打包。部署 = GitHub Pages 发布 `main` 的根目录（`https://chizhangrit.github.io/billfold/`）
- **测试**：`node --test tests/*.test.mjs`（Node 自带，零依赖）。视图测试用假 DOM（`tests/helpers/dom.mjs`），同步用假 GitHub（`tests/helpers/github.mjs`，令牌是编的 `github_pat_test`）。**只用编出来的数据**，不读私人数据、不联网。日期一律传进去（`day` 参数），测试不依赖今天是哪天
- **结构**：`src/core/*` 纯逻辑（不碰 DOM，Node 里能 import、能测）；`src/data/*` 内置的信用卡资料（只是数据）；`src/views/*` 页面；`src/ui/*` 共用界面部件；`src/strings/*.js` 文案（按功能分文件）；`styles.css` 是基础（变量、外壳、通用部件），`css/*.css` 按功能分；`src/app.js` 外壳。业务规则（期和重置、5/24、安全关户、开卡奖励、年费日期、待办、用哪张卡、Notion 导入）必须在 `core/` 里并有测试，页面不自己算
- **页面接口**照 PickNest `src/app.js` 开头的约定：`render(main, params, ctx)` 返回清理函数或 `{ cleanup, onChange, flush, land }`；改数据一律走 `ctx.mutate / put / update / remove`，app 负责保存、同步、重画；有输入框的页面一定返回 `onChange`，不要让 app 重画打断输入。实际的 `ctx` 写在 `src/app.js` 开头
- **DOM**：用 `ui/dom.js` 的 `h()`，只用 `textContent`，不拼 HTML 字符串（卡名、笔记、导入的 CSV 都是用户内容）。`el.append(…)` 会把 `null` 写成字「null」（只有 `h()` 跳过 null）
- **类型**：`src/core/*.js`、`src/data/*.js` 开头加 `// @ts-check`，用 JSDoc 写清参数和记录形状
- **文案**：`t(key, vars)`，三种语言 `zh-Hans`（默认）、`zh-Hant-TW`（台湾用词：儲存、資料、設定、搜尋、點數、現金回饋、飯店、帳戶、停卡、銷戶……，不要写成「繁体字 + 大陆用词」）、`en`；`tests/i18n.test.mjs` 查三种语言的键和 `{占位符}` 一致。用户写的内容永远不经过 `t()`，也不做简繁转换。内置资料里给人看的字用 `L(en, 简, 繁)`（`src/data/l.js`），经 `core/catalog.js` 的 `text(l, lang)` 取
- **注释**用中文，写「为什么」，不写「做了什么」；密度照 PickNest
- **CSP**：`default-src 'self'`；`connect-src 'self' https://api.github.com`（同步）；`img-src 'self' data:`；不加载任何 CDN；`tests/sw.test.mjs` 查。资料出处的链接只是 `<a target="_blank" rel="noopener noreferrer">`，App 自己不去请求别的网站
- **离线**：照 PickNest 的 `sw.js` / `release.json` / `scripts/prepare-release.mjs` / `src/start.js`：整版下载并校验 SHA-256 才安装，不 `skipWaiting`；缓存名前缀 `billfold-`，只清自己前缀的旧缓存；新加的程序文件（js、css）要进 `sw.js` 的 `CORE`（`tests/sw.test.mjs` 查）；版本号在 `src/version.js`，由 `prepare-release` 改，不要手改
- **本机存储**：`billfold.state` + `billfold.pending.*` + `billfold.local` + `billfold.draft.*`，照 PickNest 的 `core/persistence.js`、`core/state.js`
- **同步**：照 PickNest 的 `core/sync.js`（文件 `billfold.json`、同步码前缀 `billfold-sync:`，没有图片）。只收 Fine-grained 令牌，令牌只在 `billfold.local`，不进同步内容、备份、日志、截图
- **布局**照 PickNest 的三种：手机 < 720（底栏：概览 / 信用卡 / 账户 / 福利 / 设置）、侧栏 720–999、双栏 ≥ 1000（信用卡、账户是列表 + 详情；概览、福利、用哪张卡、设置一栏）；换布局时有 `onChange` 的页面整个搬到另一栏（`migrate`）
- **顶上让开**：状态栏 / 刘海一律用 `var(--top-inset)`，不要直接写 `env(safe-area-inset-top)`（`tests/layoutApp.test.mjs` 查）。**每个画面最上面一行都是吸顶的栏**：顶层页面用 `ui/dom.js` 的 `topBar(...按钮)`（一定是 `main` 的第一个子元素、在 `header.page-head` 前面），推入的页面用 `pushFrame` 或 `header.navbar.lp-nav`；双栏右栏空着时、安全模式、恢复页也是一行空的 `topBar()`
- **一整页的编辑**（编辑信用卡、编辑账户）：顶栏「取消 · 标题 · 保存」，改了没保存用 `ctx.guard(isDirty, onDiscard)`；没保存的修改随手存在本机（`billfold.draft.*`），保存、放弃时删掉
- **确认框**：会删东西、放弃修改的给 `danger: true`（焦点先给「取消」）
- **截图检查**：本机沙盒不让开端口，用 `swift tools/snapshot.swift 输出.png [--width 390] [--hash '#/'] [--theme dark] [--lang en] [--state tests/fixtures/demo-state.json] [--js '…']`（file:// 打开，只用编的数据）。用 `--js` 设 `--top-inset: 59px` 模拟刘海
- **图标**：改 `icons/icon.svg` → `swift tools/render-icons.swift` → 把 `index.html` 和两份 manifest 里图标的 `?v=` 加一 → `node scripts/prepare-release.mjs`

## 和别的 App 保持一致

Chi 的几个 App（`babble`、`house-ledger`、`virtual-bookshelf`、`pick-nest`、`treasure-hunt` 这几个仓库和这个；本机不一定和这个仓库放在同一个目录）用起来要一样：设置首页的顺序和叫法（语言 → 同步 → 各 App 自己的 → 外观 → 数据 → 关于；「多设备同步」「导出备份」「从备份恢复」「保存」「放弃没保存的修改？」）、推入的页面「返回 · 标题 · 操作」、同步状态标签、关于里的版本号和新版本提示、⌘N 新建、吸顶栏，都照 PickNest。别的 App 只读不改；它们的 `*-data` 私人数据不读。

## 数据规则（细节见 docs/DATA_MODEL.md）

- 删除一律软删除；改动一律经过 `stamp()`；读入的数据一律经过 `normalizeState()`；不认识的字段和集合原样保留
- 合并是整条取较新的（`store.js` 的 `pick`），设置按键合并；`tests/mergeConvergence.test.mjs` 查顺序无关、重复合并不变、收敛
- core 里的操作函数直接改传进来的 state（页面在 `ctx.mutate(s => …)` 里调用），写记录一律用 `store.js` 的 `writeRecord`（整理字段；内容没变不盖新时间）
- 日期是本地的 `'YYYY-MM-DD'`，算日子用 `core/days.js`，「今天」由调用的地方传进来（页面用 `todayDay()`）
- 内置资料的卡 `id`、福利 `key` 永远不改、不删（`tests/fixtures/catalog-keys.json` 只能多不能少）；福利没了写 `until`
- 用户的 `fee`、`business` 是 `null` 时跟着资料库：显示一律经过 `core/cards.js` 的 `cardFee` / `isBusiness` / `cardName` / `cardIssuer`，不要直接读字段

## 隐私

- 这个仓库是公开的：真实的账户、卡号尾号、开户日期、笔记、备份、令牌不进仓库，测试、注释、例子、截图里也不写（演示数据 `tests/fixtures/demo-state.json` 是编的）。`.gitignore` 已排除 `billfold*.json`、`*.private.*`、`/private/`
- 私人数据（Notion 导出的 CSV、生成的导入文件）放在仓库外面的 `../billfold-data/`
- 同步令牌只存在本机（`billfold.local`）

## 提交

- 跑 `node scripts/prepare-release.mjs` 和 `node --test tests/*.test.mjs`，全部通过再提交；README 写成实际的行为、ROADMAP 打勾
- 提交信息用中文，一句话说清做了什么
- **不要 push**，推送由 Chi 在 GitHub Desktop 上做
