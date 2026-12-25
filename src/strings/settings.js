// 设置页：同步、积分估值、外观、数据（备份与恢复、最近删除）的入口和每组下面的一句、关于（同步、数据、最近删除这几页自己的文案在 strings/sync.js、strings/data.js）。
// 语言那一行的标题中英文写在一起（views/settings.js 的 LANG_ROW：繁体界面写「語言」），不在这里。
// 叫法和别的几个 App（PickNest、Babble、房屋账本、书架）一致：「多设备同步」「备份与恢复」「上次备份：n 天前」。
// 积分估值下面一句：没改过说这是什么（set.valuesFoot），改过说改了几种（set.valuesChanged）；关于里一句内置的信用卡资料有几张卡、
// 每张卡最近一次联网核对的结果各有几张（set.catalog.*：完整 / 部分 / 没成功 / 没核对过；一张都没核对过的是 set.catalogNone）。Mac 上怎么核对的操作说明在 README，不放这里。
const plural = (n, one, many) => (Number(n) === 1 ? one : many);
const cardsEn = n => `${n} ${plural(n, 'card', 'cards')}`;

export const STRINGS = {
  'zh-Hans': {
    'set.syncH': '同步', 'set.sync': '多设备同步', 'set.syncRepo': '仓库：{repo}', 'set.syncOffFoot': '用你自己的 GitHub 私有仓库，在 iPhone、iPad、Mac 之间同步。',
    'set.valuesH': '积分估值', 'set.valuesFoot': '每种积分约值多少，「用哪张卡」按此比较。',
    'set.namesH': '名称', 'set.names': '卡和账户显示', 'set.namesMine': '自己起的', 'set.namesOfficial': '官方名称',
    'set.namesFoot': '选官方名称时，连着资料库的信用卡在列表显示简称，详情显示官方全名；账户显示官方名称。自己起的名字在详情页另写一行；关掉的卡和账户照旧写当时记的名字。',
    'set.valuesChanged': '改过 {n} 种积分的估值，其余用默认的。',
    'set.lookH': '外观', 'set.theme': '外观', 'set.theme.auto': '自动', 'set.theme.light': '浅色', 'set.theme.dark': '深色',
    'set.dataH': '数据', 'set.data': '备份与恢复',
    'set.backupLast': '上次备份：{when}', 'set.backupNever': '还没备份过', 'set.backupToday': '今天', 'set.backupAgo': '{n} 天前',
    'set.aboutH': '关于', 'set.aboutLine': '银行账户和信用卡：开户、福利、5/24，一个 App 里记清楚',
    'set.about1': '数据保存在这台设备的浏览器里；开了同步时另存一份到你自己的 GitHub 私有仓库，不经过任何别的服务器。', 'set.version': '版本 {v}',
    'set.catalogNone': '内置资料：{n} 张卡 · 还没联网核对', 'set.catalogLine': '内置资料：{n} 张卡 · 最近一次联网核对：{list}',
    'set.catalog.ok': '{n} 张完整', 'set.catalog.partial': '{n} 张部分完成', 'set.catalog.failed': '{n} 张没成功', 'set.catalog.never': '{n} 张没核对过',
    'set.updateReady': '新版本已经下载好了：关掉钱夹再打开就是新版。',
  },
  'zh-Hant-TW': {
    'set.syncH': '同步', 'set.sync': '多裝置同步', 'set.syncRepo': '儲存庫：{repo}', 'set.syncOffFoot': '用你自己的 GitHub 私人儲存庫，在 iPhone、iPad、Mac 之間同步。',
    'set.valuesH': '點數估值', 'set.valuesFoot': '每種點數約值多少，「刷哪張卡」依此比較。',
    'set.namesH': '名稱', 'set.names': '卡片和帳戶顯示', 'set.namesMine': '自己取的', 'set.namesOfficial': '官方名稱',
    'set.namesFoot': '選官方名稱時，連結資料庫的信用卡在列表顯示簡稱，詳細頁顯示官方全名；帳戶顯示官方名稱。自己取的名稱在詳細頁另寫一行；停卡和銷戶的照舊顯示當時記的名稱。',
    'set.valuesChanged': '改過 {n} 種點數的估值，其餘用預設值。',
    'set.lookH': '外觀', 'set.theme': '外觀', 'set.theme.auto': '自動', 'set.theme.light': '淺色', 'set.theme.dark': '深色',
    'set.dataH': '資料', 'set.data': '備份與還原',
    'set.backupLast': '上次備份：{when}', 'set.backupNever': '還沒備份過', 'set.backupToday': '今天', 'set.backupAgo': '{n} 天前',
    'set.aboutH': '關於', 'set.aboutLine': '銀行帳戶和信用卡：開戶、福利、5/24，一個 App 裡記清楚',
    'set.about1': '資料儲存在這臺裝置的瀏覽器裡；開了同步時另存一份到你自己的 GitHub 私人儲存庫，不經過任何其他伺服器。', 'set.version': '版本 {v}',
    'set.catalogNone': '內建資料：{n} 張卡 · 還沒連網核對', 'set.catalogLine': '內建資料：{n} 張卡 · 最近一次連網核對：{list}',
    'set.catalog.ok': '{n} 張完整', 'set.catalog.partial': '{n} 張部分完成', 'set.catalog.failed': '{n} 張沒成功', 'set.catalog.never': '{n} 張還沒核對過',
    'set.updateReady': '新版本已經下載好了：關掉錢夾再開啟就是新版。',
  },
  en: {
    'set.syncH': 'Sync', 'set.sync': 'Multi-device sync', 'set.syncRepo': 'Repository: {repo}', 'set.syncOffFoot': 'Sync between your iPhone, iPad and Mac through your own private GitHub repository.',
    'set.valuesH': 'Point values', 'set.valuesFoot': 'Roughly what each kind of point is worth, used by “Which card” to compare cards.',
    'set.namesH': 'Names', 'set.names': 'Show cards and accounts by', 'set.namesMine': 'Your names', 'set.namesOfficial': 'Official names',
    'set.namesFoot': 'With official names, linked credit cards use short names in lists and full official names on detail pages; accounts use official names. Your own name appears as an extra line on the detail page. Closed cards and accounts keep their recorded names.',
    'set.valuesChanged': v => `${v.n} ${plural(v.n, 'value', 'values')} changed; the rest use the defaults.`,
    'set.lookH': 'Appearance', 'set.theme': 'Appearance', 'set.theme.auto': 'Auto', 'set.theme.light': 'Light', 'set.theme.dark': 'Dark',
    'set.dataH': 'Data', 'set.data': 'Backup & Restore',
    'set.backupLast': 'Last backup: {when}', 'set.backupNever': 'never', 'set.backupToday': 'today', 'set.backupAgo': v => `${v.n} ${plural(v.n, 'day', 'days')} ago`,
    'set.aboutH': 'About', 'set.aboutLine': 'Bank accounts and credit cards: bonuses, benefits and 5/24 in one app',
    'set.about1': "Your data is stored in this device's browser. With sync on, a copy also goes to your own private GitHub repository, never through any other server.", 'set.version': 'Version {v}',
    'set.catalogNone': v => `Built-in card data: ${cardsEn(v.n)} · not checked online yet`,
    'set.catalogLine': v => `Built-in card data: ${cardsEn(v.n)} · latest online check: ${v.list}`,
    'set.catalog.ok': '{n} complete', 'set.catalog.partial': '{n} partial', 'set.catalog.failed': '{n} unsuccessful', 'set.catalog.never': '{n} not checked yet',
    'set.updateReady': 'A new version has been downloaded. Close Billfold and open it again to use it.',
  },
};
