// 概览的文案（ov.*）：三个数、需要处理（ov.item.<kind>）、快到期的福利、Chase 5/24、今年回报、第一次打开的欢迎卡片、在浏览器标签页里打开时的提醒。
// ov.item.<kind> 写 core/overview.js 的 actionItems 每一种待办的那一行字：vars 里的钱、日期 core 已经写好了（日期是今年的不带年份，没有日子是 ''），
// 按 days 的正负、met（消费已经达标、等奖励入账）、date 空不空写不同的句子。offer、req、text 是用户写的，原样放进句子里。
// 右边的「还有几天 / 今天 / 过了几天」另外写（ov.inDays、ov.today、ov.daysAgo），这一行只说是什么事、哪天。
// 繁體（台灣）用台灣用語（首刷禮、入帳、銷戶、附卡）；动态字段 {x} 三种语言一致（tests/i18n.test.mjs 查）。
const plural = (n, one, many) => (Number(n) === 1 ? one : many);
/** 几段连成一句，空的不要 */
const join = (...parts) => parts.filter(Boolean).join(' · ');

export const STRINGS = {
  'zh-Hans': {
    // 三个数
    'ov.statCards': '在用的卡', 'ov.statFees': '年费 {fee}/年', 'ov.statNoFees': '没有年费', 'ov.statFeesSome': '年费 {fee}/年，另有 {n} 张待确认', 'ov.statFeesUnknown': '{n} 张年费待确认',
    'ov.stat524': 'Chase', 'ov.stat524AU': '算上 AU {n} 张', 'ov.stat524Drop': '{date}起 4 张', 'ov.stat524Under': '不到 5 张', 'ov.stat524Unknown': '另有 {n} 张缺开卡日期',
    'ov.statBen': '福利还剩', 'ov.statBenItems': '{n} 项没用完', 'ov.statBenDone': '这一期都用完了', 'ov.statBenNone': '没有要追踪的福利',
    // 需要处理
    'ov.needH': '需要处理', 'ov.needNone': '现在没有要处理的事。',
    'ov.inDays': '还有 {n} 天', 'ov.today': '今天', 'ov.daysAgo': '过了 {n} 天',
    // qualified：明确记了已达标；met：花够了（以前的记录当成等到账，明确选了未达标的只说花够了、照样写截止）
    'ov.item.sub': v => (v.qualified ? `已达标，等 ${v.offer || '开卡奖励'} 到账` : v.met && !v.explicit ? `已花够，等 ${v.offer || '开卡奖励'} 到账`
      : join(v.offer || '开卡奖励', v.met ? '已花够' : v.left && `还差 ${v.left}`, v.date && `${v.date}截止`)),
    'ov.item.subMissed': v => (v.met ? `已花够，${v.offer ? v.offer + (/[\x00-\x7f]$/.test(v.offer) ? ' ' : '') : '开卡奖励'}还没到账（${v.date}截止）`
      : join(v.offer || '开卡奖励', v.left ? `${v.date}截止时还差 ${v.left}` : `${v.date}截止，还没标记到账`)),
    'ov.item.fee': v => `年费 ${v.fee} · 大约 ${v.date}扣`,
    'ov.item.accBonus': v => join(v.amount ? `开户奖励 ${v.amount}` : '开户奖励', v.stage === 'qualified' ? '已达标，待到账'
      : v.stage === 'unmet' ? (v.need === 'openDate' ? '未达标，缺开户日期算不出截止' : '未达标') : !v.date ? '等入账'
      : v.stage === 'pay' ? `预计 ${v.date}前到账` : v.stage === 'past' ? `${v.date}达标截止，还没到账` : `${v.date}前达标`),
    'ov.item.accLate': v => join(v.amount ? `开户奖励 ${v.amount}` : '开户奖励', `预计 ${v.date}前到账，还没到`),
    'ov.item.subAsk': v => join(v.offer || '开卡奖励', v.need === 'openDate' ? '缺开卡日期，算不出截止日' : '截止日待填（条件不是从开卡日起算）'),
    // 关户提醒：已知持有期里最晚的那天是谁的（自设、条款）；满了只说满了，不说「可以关户」；奖励没到账、进度待确认另说一句
    'ov.item.safe': v => (Number(v.days) > 0 ? (v.which === 'terms' ? `条款要求的持有期${v.date}满` : v.which === 'both' ? `${v.date}满自设持有期和条款的持有期` : `${v.date}满自设持有期`)
      : v.terms && !v.gap ? '已知的持有期都满了' : '自设持有期已满') + (v.gap ? '；条款的持有要求算不出日子' : '')
      + (v.bonus === 'pending' ? '；开户奖励待到账' : v.bonus === 'unknown' ? '；开户奖励进度待确认' : ''),
    'ov.item.perk': v => `${v.perk || '开卡 / 开户附带的权益'} ${v.date}结束`,
    'ov.item.review': '到账待确认、旧版推断的、笔记里的建议……', 'ov.reviewN': '{n} 项要复核',
    'ov.item.reminder': v => v.text || '提醒',
    // 快到期的福利
    'ov.benH': '快到期的福利', 'ov.benAll': '全部福利', 'ov.benNone': '31 天内没有要重置、还没用完的福利。', 'ov.benMore': '还有 {n} 项快到期，在福利页里看。',
    // Chase 5/24
    'ov.s524H': 'Chase 5/24', 'ov.s524Now': '现在 {n}/24', 'ov.s524NowAU': '现在 {n}/24（算上 AU 是 {au}/24）',
    'ov.s524Drop': '{date}出坑', 'ov.s524Months': v => (Number(v.n) > 0 ? `还剩 ${v.n} 个月` : '不到 1 个月'), 'ov.s524AU': 'AU',
    'ov.s524Under5': '{date}起降到 4 张', 'ov.s524Under5Known': '只按开卡日期已知的卡算：{date}起降到 4 张', 'ov.s524Unknown': '另有 {n} 张缺开卡日期，没算进上面的数',
    'ov.s524UnknownAU': '另有 {n} 张缺开卡日期（其中 AU {m} 张），没算进上面的数',
    // 今年回报
    'ov.retH': '今年回报', 'ov.retLine': '年费 {fee} · 今年用了 {used} 福利', 'ov.retMeter': '{name}：今年用了 {used} 福利，年费 {fee}', 'ov.retPaid': '已回本',
    // 第一次打开
    'ov.welcomeH': '欢迎使用钱夹',
    // 「Chase 5/24」中间是不换行的空格：不要折成两行
    'ov.welcome': '把信用卡和银行账户记在这里：年费、Chase\u00a05/24、开卡奖励、每项福利哪天重置、账户的持有期哪天满，打开就能看到。',
    'ov.addCard': '添加信用卡', 'ov.addAccount': '添加账户', 'ov.importNotion': '从 Notion 导入', 'ov.haveData': '已经有数据：',
    // 在浏览器标签页里打开（和 PickNest 一样）
    'ov.tabNote': '这是在浏览器里打开的钱夹，和主屏幕上的钱夹不是同一份数据，浏览器还可能过一阵子清掉它。要一直用的话：分享 → 添加到主屏幕。',
    'ov.tabNoteMac': '这是在 Safari 标签页里打开的钱夹，和程序坞上的钱夹不是同一份数据，Safari 还可能过一阵子清掉它。要一直用的话：文件 → 添加到程序坞。',
    'ov.tabNoteOk': '知道了',
  },
  'zh-Hant-TW': {
    'ov.statCards': '使用中的卡', 'ov.statFees': '年費 {fee}/年', 'ov.statNoFees': '沒有年費', 'ov.statFeesSome': '年費 {fee}/年，另有 {n} 張待確認', 'ov.statFeesUnknown': '{n} 張年費待確認',
    'ov.stat524': 'Chase', 'ov.stat524AU': '算上附卡 {n} 張', 'ov.stat524Drop': '{date}起 4 張', 'ov.stat524Under': '不到 5 張', 'ov.stat524Unknown': '另有 {n} 張缺開卡日期',
    'ov.statBen': '福利還剩', 'ov.statBenItems': '{n} 項沒用完', 'ov.statBenDone': '這一期都用完了', 'ov.statBenNone': '沒有要追蹤的福利',
    'ov.needH': '需要處理', 'ov.needNone': '現在沒有要處理的事。',
    'ov.inDays': '還有 {n} 天', 'ov.today': '今天', 'ov.daysAgo': '過了 {n} 天',
    'ov.item.sub': v => (v.qualified ? `已達標，等 ${v.offer || '首刷禮'} 入帳` : v.met && !v.explicit ? `已達消費門檻，等 ${v.offer || '首刷禮'} 入帳`
      : join(v.offer || '首刷禮', v.met ? '已達消費門檻' : v.left && `還差 ${v.left}`, v.date && `${v.date}截止`)),
    'ov.item.subMissed': v => (v.met ? `已達消費門檻，${v.offer ? v.offer + (/[\x00-\x7f]$/.test(v.offer) ? ' ' : '') : '首刷禮'}還沒入帳（${v.date}截止）`
      : join(v.offer || '首刷禮', v.left ? `${v.date}截止時還差 ${v.left}` : `${v.date}截止，還沒標記入帳`)),
    'ov.item.fee': v => `年費 ${v.fee} · 大約 ${v.date}扣款`,
    'ov.item.accBonus': v => join(v.amount ? `開戶獎勵 ${v.amount}` : '開戶獎勵', v.stage === 'qualified' ? '已達標，待入帳'
      : v.stage === 'unmet' ? (v.need === 'openDate' ? '未達標，缺開戶日期算不出截止' : '未達標') : !v.date ? '等入帳'
      : v.stage === 'pay' ? `預計 ${v.date}前入帳` : v.stage === 'past' ? `${v.date}達標截止，還沒入帳` : `${v.date}前達標`),
    'ov.item.accLate': v => join(v.amount ? `開戶獎勵 ${v.amount}` : '開戶獎勵', `預計 ${v.date}前入帳，還沒入帳`),
    'ov.item.subAsk': v => join(v.offer || '首刷禮', v.need === 'openDate' ? '缺開卡日期，算不出截止日' : '截止日待填（條件不是從開卡日起算）'),
    'ov.item.safe': v => (Number(v.days) > 0 ? (v.which === 'terms' ? `條款要求的持有期${v.date}滿` : v.which === 'both' ? `${v.date}滿自訂持有期和條款的持有期` : `${v.date}滿自訂持有期`)
      : v.terms && !v.gap ? '已知的持有期都滿了' : '自訂持有期已滿') + (v.gap ? '；條款的持有要求算不出日子' : '')
      + (v.bonus === 'pending' ? '；開戶獎勵待入帳' : v.bonus === 'unknown' ? '；開戶獎勵進度待確認' : ''),
    'ov.item.perk': v => `${v.perk || '開卡／開戶附帶的權益'} ${v.date}結束`,
    'ov.item.review': '入帳待確認、舊版推斷的、筆記裡的建議……', 'ov.reviewN': '{n} 項要複核',
    'ov.item.reminder': v => v.text || '提醒',
    'ov.benH': '快到期的福利', 'ov.benAll': '全部福利', 'ov.benNone': '31 天內沒有要重置、還沒用完的福利。', 'ov.benMore': '還有 {n} 項快到期，在福利頁裡看。',
    'ov.s524H': 'Chase 5/24', 'ov.s524Now': '目前 {n}/24', 'ov.s524NowAU': '目前 {n}/24（算上附卡是 {au}/24）',
    'ov.s524Drop': '{date}後不再計入', 'ov.s524Months': v => (Number(v.n) > 0 ? `還有 ${v.n} 個月` : '不到 1 個月'), 'ov.s524AU': '附卡',
    'ov.s524Under5': '{date}起降到 4 張', 'ov.s524Under5Known': '只按開卡日期已知的卡算：{date}起降到 4 張', 'ov.s524Unknown': '另有 {n} 張缺開卡日期，沒算進上面的數字',
    'ov.s524UnknownAU': '另有 {n} 張缺開卡日期（其中附卡 {m} 張），沒算進上面的數字',
    'ov.retH': '今年回報', 'ov.retLine': '年費 {fee} · 今年用了 {used} 福利', 'ov.retMeter': '{name}：今年用了 {used} 福利，年費 {fee}', 'ov.retPaid': '已回本',
    'ov.welcomeH': '歡迎使用錢夾',
    'ov.welcome': '把信用卡和銀行帳戶記在這裡：年費、Chase\u00a05/24、首刷禮、每項福利哪天重置、帳戶的持有期哪天滿，打開就看得到。',
    'ov.addCard': '新增信用卡', 'ov.addAccount': '新增帳戶', 'ov.importNotion': '從 Notion 匯入', 'ov.haveData': '已經有資料：',
    'ov.tabNote': '這是在瀏覽器裡開啟的錢夾，和主畫面上的錢夾不是同一份資料，瀏覽器還可能過一陣子清掉它。要一直使用的話：分享 → 加入主畫面。',
    'ov.tabNoteMac': '這是在 Safari 分頁裡開啟的錢夾，和 Dock 上的錢夾不是同一份資料，Safari 還可能過一陣子清掉它。要一直使用的話：檔案 → 加入 Dock。',
    'ov.tabNoteOk': '知道了',
  },
  en: {
    'ov.statCards': 'Active cards', 'ov.statFees': '{fee}/yr in fees', 'ov.statNoFees': 'No annual fees', 'ov.statFeesSome': v => `${v.fee}/yr in fees; ${v.n} to be confirmed`, 'ov.statFeesUnknown': v => `${v.n} ${Number(v.n) === 1 ? 'fee' : 'fees'} to be confirmed`,
    'ov.stat524': 'Chase', 'ov.stat524AU': '{n} with AU cards', 'ov.stat524Drop': '4/24 on {date}', 'ov.stat524Under': 'Under 5/24', 'ov.stat524Unknown': v => `+${v.n} missing an open date`,
    'ov.statBen': 'Benefits left', 'ov.statBenItems': v => `${v.n} not used up`, 'ov.statBenDone': 'All used this period', 'ov.statBenNone': 'Nothing to track',
    'ov.needH': 'Needs attention', 'ov.needNone': 'Nothing needs attention right now.',
    'ov.inDays': v => `in ${v.n} ${plural(v.n, 'day', 'days')}`, 'ov.today': 'Today', 'ov.daysAgo': v => `${v.n} ${plural(v.n, 'day', 'days')} ago`,
    'ov.item.sub': v => (v.qualified ? `Qualified, waiting for ${v.offer || 'the bonus'}` : v.met && !v.explicit ? `Spend met, waiting for ${v.offer || 'the bonus'}`
      : join(v.offer || 'Welcome bonus', v.met ? 'spend met' : v.left && `${v.left} to go`, v.date && `due ${v.date}`)),
    'ov.item.subMissed': v => (v.met ? `Spend met, ${v.offer || 'bonus'} not posted (due ${v.date})`
      : join(v.offer || 'Welcome bonus', v.left ? `${v.left} short when it was due ${v.date}` : `was due ${v.date}, not marked as received`)),
    'ov.item.fee': v => `${v.fee} annual fee around ${v.date}`,
    'ov.item.accBonus': v => join(v.amount ? `${v.amount} opening bonus` : 'Opening bonus', v.stage === 'qualified' ? 'qualified, awaiting payment'
      : v.stage === 'unmet' ? (v.need === 'openDate' ? 'not qualified yet; open date missing for the deadline' : 'not qualified yet') : !v.date ? 'waiting to post'
      : v.stage === 'pay' ? `expected by ${v.date}` : v.stage === 'past' ? `was due ${v.date}, not received` : `meet by ${v.date}`),
    'ov.item.accLate': v => join(v.amount ? `${v.amount} opening bonus` : 'Opening bonus', `expected by ${v.date}, not posted`),
    'ov.item.subAsk': v => join(v.offer || 'Welcome bonus', v.need === 'openDate' ? 'open date missing, no deadline yet' : "enter the deadline (the terms don't count from the open date)"),
    'ov.item.safe': v => (Number(v.days) > 0 ? (v.which === 'terms' ? `The terms' holding period ends ${v.date}` : v.which === 'both' ? `Your holding period and the terms' holding period end ${v.date}` : `Your holding period ends ${v.date}`)
      : v.terms && !v.gap ? 'All known holding periods have ended' : 'Your holding period has ended') + (v.gap ? "; the terms' holding requirement has no date yet" : '')
      + (v.bonus === 'pending' ? '; opening bonus not received yet' : v.bonus === 'unknown' ? '; opening bonus progress to confirm' : ''),
    'ov.item.perk': v => `${v.perk || 'Offer perk'} ends ${v.date}`,
    'ov.item.review': 'Bonuses to confirm, guesses from the old version, suggestions from notes…', 'ov.reviewN': v => `${v.n} ${plural(v.n, 'item', 'items')} to review`,
    'ov.item.reminder': v => v.text || 'Reminder',
    'ov.benH': 'Expiring soon', 'ov.benAll': 'All benefits', 'ov.benNone': 'No unused benefits reset in the next 31 days.',
    'ov.benMore': v => `${v.n} more ${plural(v.n, 'benefit expires', 'benefits expire')} soon; see Benefits.`,
    'ov.s524H': 'Chase 5/24', 'ov.s524Now': 'Currently {n}/24', 'ov.s524NowAU': 'Currently {n}/24 ({au}/24 counting authorized-user cards)',
    'ov.s524Drop': 'Drops off {date}', 'ov.s524Months': v => (Number(v.n) > 0 ? `${v.n} ${plural(v.n, 'month', 'months')} left` : 'Under a month'), 'ov.s524AU': 'AU',
    'ov.s524Under5': 'Down to 4/24 on {date}', 'ov.s524Under5Known': 'Counting only cards with a known open date: down to 4/24 on {date}',
    'ov.s524Unknown': v => `${v.n} more ${plural(v.n, 'card is', 'cards are')} missing an open date and not counted above`,
    'ov.s524UnknownAU': v => `${v.n} more ${plural(v.n, 'card is', 'cards are')} missing an open date (${v.m} AU) and not counted above`,
    'ov.retH': 'Value this year', 'ov.retLine': '{fee} fee · {used} in benefits used this year', 'ov.retMeter': '{name}: {used} in benefits used this year, {fee} annual fee', 'ov.retPaid': 'Paid off',
    'ov.welcomeH': 'Welcome to Billfold',
    'ov.welcome': 'Keep your credit cards and bank accounts here: annual fees, Chase\u00a05/24, welcome bonuses, when each benefit resets and when an account reaches your holding period, all on one page.',
    'ov.addCard': 'Add a card', 'ov.addAccount': 'Add an account', 'ov.importNotion': 'Import from Notion', 'ov.haveData': 'Already have data?',
    'ov.tabNote': "This Billfold is open in the browser. It doesn't share data with the one on your Home Screen, and the browser may clear it after a while. To keep using it: Share → Add to Home Screen.",
    'ov.tabNoteMac': "This Billfold is open in a Safari tab. It doesn't share data with the one in your Dock, and Safari may clear it after a while. To keep using it: File → Add to Dock.",
    'ov.tabNoteOk': 'Got it',
  },
};
