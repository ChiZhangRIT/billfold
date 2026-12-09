// 设置页：同步、积分估值、外观、数据（备份与恢复、最近删除）的入口和每组下面的一句、关于（同步、数据、最近删除这几页自己的文案在 strings/sync.js、strings/data.js）。
// 语言那一行的标题中英文写在一起（views/settings.js 的 LANG_ROW：繁体界面写「語言」），不在这里。
// 叫法和别的几个 App（PickNest、Babble、房屋账本、书架）一致：「多设备同步」「备份与恢复」「上次备份：n 天前」。
// 积分估值下面一句：没改过说这是什么（set.valuesFoot），改过说改了几种（set.valuesChanged）；关于里一句内置的信用卡资料有几张卡、
// 最近一次联网核对是哪天（set.catalog*：还没核对过 / 全都核对过 / 有几张还没核对）；资料怎么核对（set.check*：只说确定的事——
// 网页 App 看不到 Mac 上的定时任务装没装、跑没跑，就照实说看不到、怎么查，不猜）。
const plural = (n, one, many) => (Number(n) === 1 ? one : many);
const cardsEn = n => `${n} ${plural(n, 'card', 'cards')}`;

export const STRINGS = {
  'zh-Hans': {
    'set.syncH': '同步', 'set.sync': '多设备同步', 'set.syncRepo': '仓库：{repo}', 'set.syncOffFoot': '用你自己的 GitHub 私有仓库，在 iPhone、iPad、Mac 之间同步。',
    'set.valuesH': '积分估值', 'set.valuesFoot': '每种积分大概值多少，「用哪张卡」按它比较。',
    'set.namesH': '名称', 'set.names': '卡和账户显示', 'set.namesMine': '自己起的', 'set.namesOfficial': '官方名称',
    'set.namesFoot': '选了官方名称：连着资料库的卡、账户写官方名称，自己起的名字在详情页另写一行；关掉的卡和账户照旧写当时记的名字。',
    'set.valuesChanged': '改过 {n} 种积分的估值，其余用默认的。',
    'set.lookH': '外观', 'set.theme': '外观', 'set.theme.auto': '自动', 'set.theme.light': '浅色', 'set.theme.dark': '深色',
    'set.dataH': '数据', 'set.data': '备份与恢复',
    'set.backupLast': '上次备份：{when}', 'set.backupNever': '还没备份过', 'set.backupToday': '今天', 'set.backupAgo': '{n} 天前',
    'set.aboutH': '关于', 'set.aboutLine': '银行账户和信用卡：开户、福利、5/24，一个 App 里记清楚',
    'set.about1': '数据保存在这台设备的浏览器里；开了同步时另存一份到你自己的 GitHub 私有仓库，不经过任何别的服务器。', 'set.version': '版本 {v}',
    'set.catalogNone': '内置资料：{n} 张卡 · 还没联网核对', 'set.catalogAll': '内置资料：{n} 张卡 · 最近核对 {date}',
    'set.catalogSome': '内置资料：{n} 张卡 · 最近核对 {date}（{m} 张没核对）',
    'set.updateReady': '新版本已经下载好了：关掉钱夹再打开就是新版。',
    'set.catalogPending': '；{date}核对时 {m} 张没核对成功',
    'set.checkHow': '内置资料的核对：装好定时任务以后，Mac 按仓库外最新备份中关联的在用卡和账户，每周建立一轮核对，每天分批续跑；本周完成后不再调用助手。核对官网的年费、福利、攒点、用点、官方名称、发行银行和公开 APY；开卡、开户奖励是你自己的历史记录，不跟着改。未关联产品不会自动核对，需在 App 里关联后更新备份。论坛只当线索，有缺口仍会标明。',
    'set.checkTask': '定时任务装没装、上次跑没跑，这个网页 App 看不到：在 Mac 的「终端」里运行 node tools/benefits-install.mjs status 查看。',
    'set.checkPush': '核对完在 Mac 上提交；要在 GitHub Desktop 推送、GitHub Pages 发布以后，这里的资料才会更新（会提示新版本已下载）。',
  },
  'zh-Hant-TW': {
    'set.syncH': '同步', 'set.sync': '多裝置同步', 'set.syncRepo': '儲存庫：{repo}', 'set.syncOffFoot': '用你自己的 GitHub 私人儲存庫，在 iPhone、iPad、Mac 之間同步。',
    'set.valuesH': '點數估值', 'set.valuesFoot': '每種點數大概值多少，「刷哪張卡」按它比較。',
    'set.namesH': '名稱', 'set.names': '卡片和帳戶顯示', 'set.namesMine': '自己取的', 'set.namesOfficial': '官方名稱',
    'set.namesFoot': '選了官方名稱：連結資料庫的卡片、帳戶顯示官方名稱，自己取的名稱在詳細頁另寫一行；停卡和銷戶的照舊顯示當時記的名稱。',
    'set.valuesChanged': '改過 {n} 種點數的估值，其餘用預設值。',
    'set.lookH': '外觀', 'set.theme': '外觀', 'set.theme.auto': '自動', 'set.theme.light': '淺色', 'set.theme.dark': '深色',
    'set.dataH': '資料', 'set.data': '備份與還原',
    'set.backupLast': '上次備份：{when}', 'set.backupNever': '還沒備份過', 'set.backupToday': '今天', 'set.backupAgo': '{n} 天前',
    'set.aboutH': '關於', 'set.aboutLine': '銀行帳戶和信用卡：開戶、福利、5/24，一個 App 裡記清楚',
    'set.about1': '資料儲存在這臺裝置的瀏覽器裡；開了同步時另存一份到你自己的 GitHub 私人儲存庫，不經過任何其他伺服器。', 'set.version': '版本 {v}',
    'set.catalogNone': '內建資料：{n} 張卡 · 還沒連網核對', 'set.catalogAll': '內建資料：{n} 張卡 · 最近核對 {date}',
    'set.catalogSome': '內建資料：{n} 張卡 · 最近核對 {date}（{m} 張還沒核對）',
    'set.updateReady': '新版本已經下載好了：關掉錢夾再開啟就是新版。',
    'set.catalogPending': '；{date}核對時 {m} 張沒核對成功',
    'set.checkHow': '內建資料的核對：裝好排程以後，Mac 依倉庫外最新備份中已連結的使用中卡片和帳戶，每週建立一輪核對，每天分批接續執行；本週完成後不再呼叫助手。核對官網的年費、福利、累積與使用點數、官方名稱、發卡銀行和公開 APY；開卡、開戶獎勵是你自己的歷史紀錄，不會跟著改。未連結產品不會自動核對，須在 App 裡連結後更新備份。論壇只當線索，仍會標示待確認項目。',
    'set.checkTask': '排程裝了沒有、上次有沒有執行，這個網頁 App 看不到：請在 Mac 的「終端機」裡執行 node tools/benefits-install.mjs status 查看。',
    'set.checkPush': '核對完在 Mac 上提交；要在 GitHub Desktop 推送、GitHub Pages 發布以後，這裡的資料才會更新（會提示新版本已下載）。',
  },
  en: {
    'set.syncH': 'Sync', 'set.sync': 'Multi-device sync', 'set.syncRepo': 'Repository: {repo}', 'set.syncOffFoot': 'Sync between your iPhone, iPad and Mac through your own private GitHub repository.',
    'set.valuesH': 'Point values', 'set.valuesFoot': 'Roughly what each kind of point is worth. Which card compares cards with these values.',
    'set.namesH': 'Names', 'set.names': 'Show cards and accounts by', 'set.namesMine': 'Your names', 'set.namesOfficial': 'Official names',
    'set.namesFoot': 'With official names, cards and accounts linked to the catalog show their official names, and your own name appears as an extra line on the detail page; closed cards and accounts keep the names recorded then.',
    'set.valuesChanged': v => `${v.n} ${plural(v.n, 'value', 'values')} changed; the rest use the defaults.`,
    'set.lookH': 'Appearance', 'set.theme': 'Appearance', 'set.theme.auto': 'Auto', 'set.theme.light': 'Light', 'set.theme.dark': 'Dark',
    'set.dataH': 'Data', 'set.data': 'Backup & Restore',
    'set.backupLast': 'Last backup: {when}', 'set.backupNever': 'never', 'set.backupToday': 'today', 'set.backupAgo': v => `${v.n} ${plural(v.n, 'day', 'days')} ago`,
    'set.aboutH': 'About', 'set.aboutLine': 'Bank accounts and credit cards: bonuses, benefits and 5/24 in one app',
    'set.about1': "Your data is stored in this device's browser. With sync on, a copy also goes to your own private GitHub repository, never through any other server.", 'set.version': 'Version {v}',
    'set.catalogNone': v => `Built-in card data: ${cardsEn(v.n)} · not checked online yet`,
    'set.catalogAll': v => `Built-in card data: ${cardsEn(v.n)} · last checked ${v.date}`,
    'set.catalogSome': v => `Built-in card data: ${cardsEn(v.n)} · last checked ${v.date} (${v.m} not checked yet)`,
    'set.updateReady': 'A new version has been downloaded. Close Billfold and open it again to use it.',
    'set.catalogPending': v => `; ${v.m} ${Number(v.m) === 1 ? 'card was' : 'cards were'} not checked successfully on ${v.date}`,
    'set.checkHow': 'Once installed, the Mac checks active cards and accounts linked in the latest backup outside the repository. Each weekly round runs in daily batches, with no agent calls after it finishes. It checks official fees, benefits, earning, redemption, names, issuers and public APYs. Personal sign-up offers stay unchanged. Unlinked records are excluded: link a product in the app and refresh the backup. Forums are leads only; unresolved items remain marked.',
    'set.checkTask': "This web app can't see whether the task is installed or when it last ran: run node tools/benefits-install.mjs status in Terminal on the Mac.",
    'set.checkPush': "Results are committed on the Mac. This data only updates after you push in GitHub Desktop and GitHub Pages publishes (you'll see that a new version was downloaded).",
  },
};
