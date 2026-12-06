// 银行账户：列表、一个账户的文案（acct.*）。账户的状态、类型、持有期限的说法也给别的页面用（概览、编辑页）。
// 安全关户日期（Notion 里叫 Safe to Close）：开户 + 自己设的天数（默认 180）。叫法照用户定的（2026-12-06：「安全关户日期」），
// 但天数是自己设的、不是银行的保证，那一格下面照样说一句以条款为准；条款写的持有要求另写一行；
// 开户奖励的「待确认」（不知道到账没有）和「还没到账」分开说。繁体照台湾的说法（帳戶、銷戶、定存、入帳）。
// 繁體（台灣）用台灣用語；动态字段 {x} 三种语言一致（tests/i18n.test.mjs 查）。
// 列表的一行窄（手机上中间只有 170px 左右）：行里的说法（acct.row*、acct.opened）尽量短，长的整句留给账户页。
// 中文的日子（2027年3月18日）以汉字结尾，后面直接接字，不加空格（和概览的说法一样）。
const plural = (n, one, many) => (Number(n) === 1 ? one : many);
/** 持有多久：{ y, m } 整年、整月（core/days.js 的 heldFor）；都是 0 说「不到 1 个月」，不写「0 个月」 */
const heldParts = v => [Number(v.y) || 0, Number(v.m) || 0];

export const STRINGS = {
  'zh-Hans': {
    'acct.promo': 'Promo Code', 'acct.copyPromo': '复制', 'acct.promoCopied': '已复制 Promo Code',
    'acct.progress': '奖励进度', 'acct.changeProgress': '修改状态', 'acct.progressChanged': '已修改奖励进度：{name}',
    'acct.stage.unknown': '待确认', 'acct.stage.unmet': '未达标', 'acct.stage.qualified': '已达标，待到账', 'acct.stage.received': '已到账',
    'acct.markQualified': '标记为已达标',
    'acct.deadline.window': '开户后', 'acct.deadline.date': '指定日期', 'acct.deadline.duration': '多久以内达标',
    'acct.deadline.calculated': '达标截止：{date}（按开户日期估算）', 'acct.deadline.help': '填写开户日期和期限后显示截止日；也可以改选「指定日期」。',
    'acct.pick': '在左边选一个账户。', 'acct.untitled': '未命名账户',
    'acct.status.open': '正常持有', 'acct.status.pending': '等待奖励入账', 'acct.status.closed': '已关户',
    'acct.kind.checking': '支票账户', 'acct.kind.savings': '储蓄账户', 'acct.kind.cd': '定期存款', 'acct.kind.mm': '货币市场账户', 'acct.kind.brokerage': '证券账户', 'acct.kind.other': '其他',
    'acct.safe.closed': '已关户', 'acct.safe.safe': '已可以关户（{date}起）', 'acct.safe.wait': '{date}起可以关户', 'acct.safe.unknown': '不知道开户日期',
    'acct.safe.detailWait': '开户满 {days} 天 · 还剩 {n} 天', 'acct.safe.detailSafe': '开户满 {days} 天 · 已满', 'acct.safe.detailUnknown': '开户满 {days} 天（填了开户日期才算得出是哪天）',
    'acct.bonus.pending': '等待入账', 'acct.bonus.by': '{date}前达标（还有 {n} 天）', 'acct.bonus.done': '{date}到账', 'acct.bonus.doneNoDate': '已到账',

    // 列表（#/accounts）
    'acct.add': '添加账户', 'acct.leadOpen': '在用 {n} 个', 'acct.leadPending': '等开户奖励 {n} 个', 'acct.leadNone': '没有在用的账户',
    'acct.secPending': '等待奖励', 'acct.noBank': '没写银行', 'acct.closedN': '已关户（{n}）',
    'acct.opened': '{month}开户', 'acct.closedOn': '{month}关户',
    'acct.rowBonus': '等奖励 {amount}', 'acct.rowBonusNoAmt': '等奖励', 'acct.rowDue': '{date}前达标', 'acct.rowDuePast': '{date}已截止',
    'acct.rowWait': '⏳ {n} 天', 'acct.rowWaitSr': '还有 {n} 天到安全关户日期',
    'acct.empty': '还没有银行账户', 'acct.emptyHint': '记下开了哪些户、哪天达到持有期限、开户奖励到账没有。',
    'acct.addFirst': '添加第一个账户', 'acct.importNotion': '从 Notion 导入',

    // 一个账户（#/a/<id>）
    'acct.gone': '这个账户不在了',
    'acct.secFacts': '资料', 'acct.f.bank': '银行', 'acct.f.ending': '尾号', 'acct.f.kind': '类型', 'acct.f.status': '状态',
    'acct.f.opened': '开户日期', 'acct.f.closed': '关户日期', 'acct.f.rate': '账户利率', 'acct.f.safe': '安全关户日期',
    'acct.held': v => { const [y, m] = heldParts(v); return !y && !m ? '持有不到 1 个月' : '持有 ' + [y ? `${y} 年` : '', m ? `${m} 个月` : ''].filter(Boolean).join(' '); },
    'acct.secBonus': '开户奖励', 'acct.bonus.reqH': '要求', 'acct.bonusLate': '{date}截止，已经过了 {n} 天', 'acct.markBonus': '标记为已到账', 'acct.bonusMarked': '已标记到账：{name}',
    'acct.daysLeft': '还有 {n} 天', 'acct.daysAgo': '过了 {n} 天', 'acct.dueToday': '今天截止', 'acct.today': '今天',
    'acct.secFee': '月费', 'acct.secNotes': '策略与笔记', 'acct.secReminders': '提醒', 'acct.remDone': '（已完成）',

    // 持有期限是自己设的；开户奖励的期限、预计到账、待确认
    'acct.safeNote': '天数是你自己设的（默认 180 天），不代表银行保证；以条款为准。',
    'acct.rateAt': '{date}确认', 'acct.f.pubRate': '官网公开利率', 'acct.pubRateAt': '{date}看到',
    'acct.pubRateNote': '可能是新开户、促销或者某个余额档位的利率，不一定是这个账户的；不会改你记的利率。',
    'acct.f.hold': '条款的持有要求', 'acct.holdEarly': '比条款要求的早 {n} 天', 'acct.holdEarlyNote': '安全关户日期比条款要求的早：到了这一天先别关。',
    'acct.byEstDays': '达标截止按开户日期 + {n} 天估算，以银行为准', 'acct.byEstMonths': '达标截止按开户日期 + {n} 个月估算，以银行为准',
    'acct.byAsk': '达标截止要自己填：条件是从别的日子起算的',
    'acct.paySet': '预计 {date}前到账', 'acct.payEst': '预计约 {date}前到账（达标后 {n} 天内）', 'acct.payDays': '达标后 {n} 天内到账',
    'acct.bonus.doneGuess': '已到账？（旧版推断的，待确认）', 'acct.bonus.unknown': '到账没有不知道（待确认）', 'acct.bonus.late': '预计 {date}前到账，已经过了 {n} 天',
  },
  'zh-Hant-TW': {
    'acct.promo': 'Promo Code', 'acct.copyPromo': '複製', 'acct.promoCopied': '已複製 Promo Code',
    'acct.progress': '獎勵進度', 'acct.changeProgress': '修改狀態', 'acct.progressChanged': '已修改獎勵進度：{name}',
    'acct.stage.unknown': '待確認', 'acct.stage.unmet': '未達標', 'acct.stage.qualified': '已達標，待入帳', 'acct.stage.received': '已入帳',
    'acct.markQualified': '標記為已達標',
    'acct.deadline.window': '開戶後', 'acct.deadline.date': '指定日期', 'acct.deadline.duration': '多久以內達標',
    'acct.deadline.calculated': '達標截止：{date}（依開戶日期估算）', 'acct.deadline.help': '填寫開戶日期和期限後顯示截止日；也可以改選「指定日期」。',
    'acct.pick': '在左邊選一個帳戶。', 'acct.untitled': '未命名帳戶',
    'acct.status.open': '正常持有', 'acct.status.pending': '等待獎勵入帳', 'acct.status.closed': '已銷戶',
    'acct.kind.checking': '支票帳戶', 'acct.kind.savings': '儲蓄帳戶', 'acct.kind.cd': '定存', 'acct.kind.mm': '貨幣市場帳戶', 'acct.kind.brokerage': '證券帳戶', 'acct.kind.other': '其他',
    'acct.safe.closed': '已銷戶', 'acct.safe.safe': '已可以銷戶（{date}起）', 'acct.safe.wait': '{date}起可以銷戶', 'acct.safe.unknown': '不知道開戶日期',
    'acct.safe.detailWait': '開戶滿 {days} 天 · 還剩 {n} 天', 'acct.safe.detailSafe': '開戶滿 {days} 天 · 已滿', 'acct.safe.detailUnknown': '開戶滿 {days} 天（填了開戶日期才算得出是哪天）',
    'acct.bonus.pending': '等待入帳', 'acct.bonus.by': '{date}前達標（還有 {n} 天）', 'acct.bonus.done': '{date}入帳', 'acct.bonus.doneNoDate': '已入帳',

    'acct.add': '新增帳戶', 'acct.leadOpen': '使用中 {n} 個', 'acct.leadPending': '等開戶獎勵 {n} 個', 'acct.leadNone': '沒有使用中的帳戶',
    'acct.secPending': '等待獎勵', 'acct.noBank': '沒寫銀行', 'acct.closedN': '已銷戶（{n}）',
    'acct.opened': '{month}開戶', 'acct.closedOn': '{month}銷戶',
    'acct.rowBonus': '等獎勵 {amount}', 'acct.rowBonusNoAmt': '等獎勵', 'acct.rowDue': '{date}前達標', 'acct.rowDuePast': '{date}已截止',
    'acct.rowWait': '⏳ {n} 天', 'acct.rowWaitSr': '還有 {n} 天到安全銷戶日期',
    'acct.empty': '還沒有銀行帳戶', 'acct.emptyHint': '記下開了哪些帳戶、哪天達到持有期限、開戶獎勵入帳了沒有。',
    'acct.addFirst': '新增第一個帳戶', 'acct.importNotion': '從 Notion 匯入',

    'acct.gone': '這個帳戶不在了',
    'acct.secFacts': '資料', 'acct.f.bank': '銀行', 'acct.f.ending': '帳號末碼', 'acct.f.kind': '類型', 'acct.f.status': '狀態',
    'acct.f.opened': '開戶日期', 'acct.f.closed': '銷戶日期', 'acct.f.rate': '帳戶利率', 'acct.f.safe': '安全銷戶日期',
    'acct.held': v => { const [y, m] = heldParts(v); return !y && !m ? '持有不到 1 個月' : '持有 ' + [y ? `${y} 年` : '', m ? `${m} 個月` : ''].filter(Boolean).join(' '); },
    'acct.secBonus': '開戶獎勵', 'acct.bonus.reqH': '條件', 'acct.bonusLate': '{date}截止，已經過了 {n} 天', 'acct.markBonus': '標記為已入帳', 'acct.bonusMarked': '已標記入帳：{name}',
    'acct.daysLeft': '還有 {n} 天', 'acct.daysAgo': '過了 {n} 天', 'acct.dueToday': '今天截止', 'acct.today': '今天',
    'acct.secFee': '月費', 'acct.secNotes': '策略與筆記', 'acct.secReminders': '提醒', 'acct.remDone': '（已完成）',

    'acct.safeNote': '天數是你自己設定的（預設 180 天），不代表銀行保證；以條款為準。',
    'acct.rateAt': '{date}確認', 'acct.f.pubRate': '官網公告利率', 'acct.pubRateAt': '{date}看到',
    'acct.pubRateNote': '可能是新開戶、促銷或某個餘額級距的利率，不一定是這個帳戶的；不會改你記的利率。',
    'acct.f.hold': '條款的持有要求', 'acct.holdEarly': '比條款要求的早 {n} 天', 'acct.holdEarlyNote': '安全銷戶日期比條款要求的早：到了這一天先別銷戶。',
    'acct.byEstDays': '達標截止依開戶日期 + {n} 天估算，以銀行為準', 'acct.byEstMonths': '達標截止依開戶日期 + {n} 個月估算，以銀行為準',
    'acct.byAsk': '達標截止要自己填：條件是從其他日子起算的',
    'acct.paySet': '預計 {date}前入帳', 'acct.payEst': '預計約 {date}前入帳（達標後 {n} 天內）', 'acct.payDays': '達標後 {n} 天內入帳',
    'acct.bonus.doneGuess': '已入帳？（舊版推斷的，待確認）', 'acct.bonus.unknown': '入帳了沒有不知道（待確認）', 'acct.bonus.late': '預計 {date}前入帳，已經過了 {n} 天',
  },
  en: {
    'acct.promo': 'Promo Code', 'acct.copyPromo': 'Copy', 'acct.promoCopied': 'Promo Code copied',
    'acct.progress': 'Bonus progress', 'acct.changeProgress': 'Change status', 'acct.progressChanged': 'Bonus progress changed: {name}',
    'acct.stage.unknown': 'To confirm', 'acct.stage.unmet': 'Not qualified', 'acct.stage.qualified': 'Qualified, awaiting payment', 'acct.stage.received': 'Received',
    'acct.markQualified': 'Mark as qualified',
    'acct.deadline.window': 'After opening', 'acct.deadline.date': 'Specific date', 'acct.deadline.duration': 'Time to qualify',
    'acct.deadline.calculated': 'Qualify by {date} (estimated from opening)', 'acct.deadline.help': 'Enter the open date and time limit to see the deadline, or choose a specific date.',
    'acct.pick': 'Choose an account on the left.', 'acct.untitled': 'Untitled account',
    'acct.status.open': 'Open', 'acct.status.pending': 'Bonus pending', 'acct.status.closed': 'Closed',
    'acct.kind.checking': 'Checking', 'acct.kind.savings': 'Savings', 'acct.kind.cd': 'CD', 'acct.kind.mm': 'Money market', 'acct.kind.brokerage': 'Brokerage', 'acct.kind.other': 'Other',
    'acct.safe.closed': 'Closed', 'acct.safe.safe': 'OK to close (since {date})', 'acct.safe.wait': 'OK to close from {date}', 'acct.safe.unknown': 'Open date unknown',
    'acct.safe.detailWait': v => `${v.days} days after opening · ${v.n} ${plural(v.n, 'day', 'days')} left`, 'acct.safe.detailSafe': '{days} days after opening · reached',
    'acct.safe.detailUnknown': '{days} days after opening (needs the open date to give a date)',
    'acct.bonus.pending': 'Waiting to post', 'acct.bonus.by': v => `Meet by ${v.date} (${v.n} ${plural(v.n, 'day', 'days')} left)`, 'acct.bonus.done': 'Received {date}', 'acct.bonus.doneNoDate': 'Received',

    'acct.add': 'Add account', 'acct.leadOpen': '{n} open', 'acct.leadPending': v => `${v.n} waiting on ${plural(v.n, 'a bonus', 'bonuses')}`, 'acct.leadNone': 'No open accounts',
    'acct.secPending': 'Waiting on a bonus', 'acct.noBank': 'No bank listed', 'acct.closedN': 'Closed ({n})',
    'acct.opened': 'Opened {month}', 'acct.closedOn': 'Closed {month}',
    'acct.rowBonus': '{amount} pending', 'acct.rowBonusNoAmt': 'Pending', 'acct.rowDue': 'Meet by {date}', 'acct.rowDuePast': 'Was due {date}',
    'acct.rowWait': v => `⏳ ${v.n} ${plural(v.n, 'day', 'days')}`, 'acct.rowWaitSr': v => `${v.n} ${plural(v.n, 'day', 'days')} until the safe-to-close date`,
    'acct.empty': 'No bank accounts yet', 'acct.emptyHint': "Keep track of the accounts you've opened, when each reaches your holding period, and whether the bonus has posted.",
    'acct.addFirst': 'Add your first account', 'acct.importNotion': 'Import from Notion',

    'acct.gone': 'This account no longer exists',
    'acct.secFacts': 'Details', 'acct.f.bank': 'Bank', 'acct.f.ending': 'Ending in', 'acct.f.kind': 'Type', 'acct.f.status': 'Status',
    'acct.f.opened': 'Opened', 'acct.f.closed': 'Closed', 'acct.f.rate': 'Account rate', 'acct.f.safe': 'Safe-to-close date',
    'acct.held': v => {
      const [y, m] = heldParts(v);
      return !y && !m ? 'Held less than a month' : 'Held ' + [y ? `${y} ${plural(y, 'year', 'years')}` : '', m ? `${m} ${plural(m, 'month', 'months')}` : ''].filter(Boolean).join(', ');
    },
    'acct.secBonus': 'Opening bonus', 'acct.bonus.reqH': 'Requirements', 'acct.bonusLate': v => `Was due ${v.date} (${v.n} ${plural(v.n, 'day', 'days')} ago)`, 'acct.markBonus': 'Mark as received', 'acct.bonusMarked': 'Marked as received: {name}',
    'acct.daysLeft': v => `${v.n} ${plural(v.n, 'day', 'days')} left`, 'acct.daysAgo': v => `${v.n} ${plural(v.n, 'day', 'days')} ago`, 'acct.dueToday': 'Due today', 'acct.today': 'Today',
    'acct.secFee': 'Monthly fee', 'acct.secNotes': 'Strategy & notes', 'acct.secReminders': 'Reminders', 'acct.remDone': ' (done)',

    'acct.safeNote': "The number of days is your own (180 by default), not a promise from the bank; the account's terms are what count.",
    'acct.rateAt': 'confirmed {date}', 'acct.f.pubRate': 'Advertised rate', 'acct.pubRateAt': 'seen {date}',
    'acct.pubRateNote': "May be a new-account, promotional or balance-tier rate rather than this account's; it never changes your rate.",
    'acct.f.hold': 'Holding requirement (terms)', 'acct.holdEarly': v => `${v.n} ${plural(v.n, 'day', 'days')} earlier than the terms`,
    'acct.holdEarlyNote': "Your safe-to-close date is earlier than the terms require: don't close it on that date yet.",
    'acct.byEstDays': v => `Deadline estimated as the open date + ${v.n} ${plural(v.n, 'day', 'days')}; the bank's date is what counts`,
    'acct.byEstMonths': v => `Deadline estimated as the open date + ${v.n} ${plural(v.n, 'month', 'months')}; the bank's date is what counts`,
    'acct.byAsk': 'Enter the deadline yourself: the terms count from another date',
    'acct.paySet': 'Expected by {date}', 'acct.payEst': v => `Expected by around ${v.date} (within ${v.n} ${plural(v.n, 'day', 'days')} of qualifying)`,
    'acct.payDays': v => `Posts within ${v.n} ${plural(v.n, 'day', 'days')} of qualifying`,
    'acct.bonus.doneGuess': 'Received? (assumed by the old version, to confirm)', 'acct.bonus.unknown': 'Not known if received (to confirm)',
    'acct.bonus.late': v => `Expected by ${v.date}, ${v.n} ${plural(v.n, 'day', 'days')} ago`,
  },
};
