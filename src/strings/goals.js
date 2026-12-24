// 消费达标（core/goals.js）：卡片页「消费达标」、福利页「消费达标」那一组、记累计的面板（ui/goalSheet.js）的文案（goal.*）。
// goal.err.* 是 core/goals.js 的 validateGoal 返回的键。钱和日期由页面写好了再传进来（{spent}、{target}、{left} 是 $12,300 这种）。
// 繁體（台灣）用台灣用語（入帳、消費、累計）；动态字段 {x} 三种语言一致（tests/i18n.test.mjs 查）。
const plural = (n, one, many) => (Number(n) === 1 ? one : many);

export const STRINGS = {
  'zh-Hans': {
    'goal.lead': '按你记录的合格消费估算；奖励以实际到账为准。',
    'goal.per.year': '按自然年 · {date}结束', 'goal.per.cardYear': '按卡年 · {date}结束', 'goal.per.month': '按月 · {date}结束',
    'goal.per.open': '按你填的累计估算', 'goal.since': '从 {date}起累计', 'goal.per.deposit': '每年到账，不用消费',
    'goal.noSpent': '未记录消费', 'goal.ratio': '{spent} / {target}', 'goal.total': '累计 {spent}', 'goal.done': '已全部达标',
    'goal.next': '再消费 {left} 可得：{reward}', 'goal.reachedGot': '按记录已达标 {n} 次 · 已到账 {got} 次', 'goal.pending': '{n} 次待到账',
    'goal.depositYes': '本年度已到账', 'goal.depositNo': '本年度未记录到账',
    'goal.holder.primary': '只计主卡持卡人的消费', 'goal.holder.account': '主卡与附属卡的消费合计',
    'goal.au': 'AU 副卡：按主卡账户计算，在主卡上记录', 'goal.starts': '{date}起开始计算',
    'goal.meter': '{name}：已累计 {spent}，下一个门槛 {target}',
    // 面板
    'goal.spentLabel': '合格消费累计', 'goal.spentHelp': '{range}的累计；有退货、退款时改成扣除后的金额。', 'goal.spentOpenHelp': '从起点算起的累计；有退货、退款时改成扣除后的金额。',
    'goal.startLabel': '起点（可不填）', 'goal.startHelp': '条款未写何时重新累计，不会自动清零。',
    'goal.gotLabel': '已到账次数', 'goal.gotHelp': '银行实际发放的次数；按记录已达标 {n} 次。', 'goal.depositLabel': '本年度已到账',
    'goal.saved': '已更新「{name}」', 'goal.gone': '这一项已不在这张卡上',
    'goal.err.spent': '请输入 0 或以上的金额', 'goal.err.got': '请输入 0–999 的整数', 'goal.err.start': '日期格式不正确',
  },
  'zh-Hant-TW': {
    'goal.lead': '依你記錄的合格消費估算；獎勵以實際入帳為準。',
    'goal.per.year': '依曆年 · {date}結束', 'goal.per.cardYear': '依卡年 · {date}結束', 'goal.per.month': '依月 · {date}結束',
    'goal.per.open': '依你填的累計估算', 'goal.since': '從 {date}起累計', 'goal.per.deposit': '每年入帳，不用消費',
    'goal.noSpent': '未記錄消費', 'goal.ratio': '{spent} / {target}', 'goal.total': '累計 {spent}', 'goal.done': '已全部達標',
    'goal.next': '再消費 {left} 可得：{reward}', 'goal.reachedGot': '依記錄已達標 {n} 次 · 已入帳 {got} 次', 'goal.pending': '{n} 次待入帳',
    'goal.depositYes': '本年度已入帳', 'goal.depositNo': '本年度未記錄入帳',
    'goal.holder.primary': '僅計正卡持卡人的消費', 'goal.holder.account': '正卡與附卡的消費合計',
    'goal.au': '附卡：依正卡帳戶計算，在正卡上記錄', 'goal.starts': '{date}起開始計算',
    'goal.meter': '{name}：已累計 {spent}，下一個門檻 {target}',
    'goal.spentLabel': '合格消費累計', 'goal.spentHelp': '{range}的累計；有退貨、退款時改成扣除後的金額。', 'goal.spentOpenHelp': '從起點算起的累計；有退貨、退款時改成扣除後的金額。',
    'goal.startLabel': '起點（可不填）', 'goal.startHelp': '條款未寫何時重新累計，不會自動歸零。',
    'goal.gotLabel': '已入帳次數', 'goal.gotHelp': '銀行實際發放的次數；依記錄已達標 {n} 次。', 'goal.depositLabel': '本年度已入帳',
    'goal.saved': '已更新「{name}」', 'goal.gone': '這一項已不在這張卡上',
    'goal.err.spent': '請輸入 0 或以上的金額', 'goal.err.got': '請輸入 0–999 的整數', 'goal.err.start': '日期格式不正確',
  },
  en: {
    'goal.lead': 'Estimated from the qualifying spending you log; rewards count once they actually arrive.',
    'goal.per.year': 'Calendar year · ends {date}', 'goal.per.cardYear': 'Card year · ends {date}', 'goal.per.month': 'Monthly · ends {date}',
    'goal.per.open': 'Estimated from the total you enter', 'goal.since': 'counting from {date}', 'goal.per.deposit': 'Deposited yearly; no spending needed',
    'goal.noSpent': 'No spending logged', 'goal.ratio': '{spent} / {target}', 'goal.total': '{spent} so far', 'goal.done': 'All reached',
    'goal.next': '{left} more for: {reward}', 'goal.reachedGot': v => `Reached ${v.n} ${plural(v.n, 'time', 'times')} by your log · received ${v.got}`,
    'goal.pending': v => `${v.n} not received yet`,
    'goal.depositYes': 'Received this year', 'goal.depositNo': 'Not recorded this year',
    'goal.holder.primary': 'Primary cardmember’s purchases only', 'goal.holder.account': 'Includes purchases on additional cards',
    'goal.au': 'Authorized user card: counted on the primary account; log it on the primary card', 'goal.starts': 'Starts {date}',
    'goal.meter': '{name}: {spent} so far, next threshold {target}',
    'goal.spentLabel': 'Qualifying spending so far', 'goal.spentHelp': 'Total for {range}; after a return or refund, enter the reduced amount.',
    'goal.spentOpenHelp': 'Total since the start date; after a return or refund, enter the reduced amount.',
    'goal.startLabel': 'Counting from (optional)', 'goal.startHelp': 'The terms don’t say when the total restarts, so it never resets on its own.',
    'goal.gotLabel': 'Times received', 'goal.gotHelp': v => `How many times the reward actually arrived. Reached ${v.n} ${plural(v.n, 'time', 'times')} by your log.`,
    'goal.depositLabel': 'Received this year',
    'goal.saved': 'Updated “{name}”', 'goal.gone': 'This item is no longer on this card',
    'goal.err.spent': 'Enter an amount of 0 or more', 'goal.err.got': 'Enter a whole number from 0 to 999', 'goal.err.start': 'Enter a valid date',
  },
};
