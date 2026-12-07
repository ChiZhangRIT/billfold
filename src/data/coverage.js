// @ts-check
// 核对清单：官方完整清单的每一项和本地资料的对应关系（每周核对时照官网写：执行器开的 Claude 改这个文件，人手动核对也改它）。
// 规矩、写法见 docs/CATALOG.md「核对清单」；对照的算法在 src/core/coverage.js。
// 键是实体：'card:<资料库的卡 id>'（以后还有 'program:<积分>'、'issuer:<发卡行>'、'deposit:<存款产品>'）。没写的实体 = 还没对照过官方清单：
// 这张卡最多算「部分核对」，不能算完整成功。每一项：name 官方怎么叫、src 来源链接、kind 哪一种（credit 定期额度 / perUse 按次或按预订 /
// spend 消费达标 / info 会籍、保险、其他说明 / unknown 没能确认或暂不支持追踪）、local 对应的本地项目（benefit:<key>、earn:<序号>、perk:<序号>、fee、name）、
// status（mapped 对上了 / info 只作说明 / untracked 暂不支持追踪、App 里另外列出来 / missing 还没处理 / unconfirmed 没能确认）、note（给人看的一句，L()）。
// 测试查写法和对照的规则；写的对不对要看是不是照官网写的，测试证明不了。
import { L } from './l.js';

/** @typedef {import('../core/coverage.js').Coverage} Coverage */

/** @type {Readonly<Record<string, Coverage>>} */
// 2026-12-06：通过交互式联网工具手动读取官方页面，不是 Mac 定时执行器的运行结果。
export const COVERAGE = Object.freeze({
  'card:amex-hilton-aspire': { at: '2026-12-06', items: [
      { name: "Card name", src: "https://www.americanexpress.com/us/credit-cards/card/hilton-honors-aspire/", kind: 'info', local: 'name', status: 'mapped' },
      { name: "Annual fee: $550", src: "https://www.americanexpress.com/us/credit-cards/card/hilton-honors-aspire/", kind: 'info', local: 'fee', status: 'mapped' },
      { name: "Issued by American Express National Bank", src: "https://www.americanexpress.com/us/credit-cards/card-application/apply/partner/print/personal-card/hil/hilton-honors-aspire-credit-card/ep-hil-28891?print=false", kind: 'info', local: 'bank', status: 'mapped' },
      { name: "$400 Hilton Resort Credit", src: "https://www.americanexpress.com/us/credit-cards/card-application/apply/partner/print/personal-card/hil/hilton-honors-aspire-credit-card/ep-hil-28891?print=false", kind: 'credit', local: 'benefit:resort', status: 'mapped' },
      { name: "$200 Flight Credit", src: "https://www.americanexpress.com/us/credit-cards/card-application/apply/partner/print/personal-card/hil/hilton-honors-aspire-credit-card/ep-hil-28891?print=false", kind: 'credit', local: 'benefit:flight', status: 'mapped' },
      { name: "$219 CLEAR+ Credit (current terms)", src: "https://www.americanexpress.com/us/credit-cards/card-application/apply/partner/print/personal-card/hil/hilton-honors-aspire-credit-card/ep-hil-28891?print=false", kind: 'credit', local: 'benefit:clear', status: 'mapped' },
      { name: "Annual Free Night Reward (including first membership year)", src: "https://www.americanexpress.com/us/credit-cards/card/hilton-honors-aspire/", kind: 'credit', local: 'benefit:fnr', status: 'mapped' },
      { name: "$100 Property Credit (per eligible booking)", src: "https://www.americanexpress.com/us/credit-cards/card-application/apply/partner/print/personal-card/hil/hilton-honors-aspire-credit-card/ep-hil-28891?print=false", kind: 'perUse', local: 'benefit:property', status: 'mapped' },
      { name: "14X Hilton portfolio purchases", src: "https://www.americanexpress.com/us/credit-cards/card-application/apply/partner/print/personal-card/hil/hilton-honors-aspire-credit-card/ep-hil-28891?print=false", kind: 'info', local: 'earn:0', status: 'mapped' },
      { name: "7X eligible airfare", src: "https://www.americanexpress.com/us/credit-cards/card-application/apply/partner/print/personal-card/hil/hilton-honors-aspire-credit-card/ep-hil-28891?print=false", kind: 'info', local: 'earn:1', status: 'mapped' },
      { name: "7X select direct car rentals", src: "https://www.americanexpress.com/us/credit-cards/card-application/apply/partner/print/personal-card/hil/hilton-honors-aspire-credit-card/ep-hil-28891?print=false", kind: 'info', local: 'earn:2', status: 'mapped' },
      { name: "7X U.S. restaurants", src: "https://www.americanexpress.com/us/credit-cards/card-application/apply/partner/print/personal-card/hil/hilton-honors-aspire-credit-card/ep-hil-28891?print=false", kind: 'info', local: 'earn:3', status: 'mapped' },
      { name: "3X other eligible purchases", src: "https://www.americanexpress.com/us/credit-cards/card-application/apply/partner/print/personal-card/hil/hilton-honors-aspire-credit-card/ep-hil-28891?print=false", kind: 'info', local: 'earn:4', status: 'mapped' },
      { name: "Hilton Honors Diamond Status", src: "https://www.americanexpress.com/us/credit-cards/card/hilton-honors-aspire/", kind: 'info', local: 'perk:0', status: 'info' },
      { name: "Free Night Rewards after $30,000 and $60,000 calendar-year purchases", src: "https://www.americanexpress.com/us/credit-cards/card-application/apply/partner/print/personal-card/hil/hilton-honors-aspire-credit-card/ep-hil-28891?print=false", kind: 'spend', local: 'perk:1', status: 'info' },
      { name: "National Car Rental Emerald Club Executive Status", src: "https://www.americanexpress.com/us/credit-cards/card/hilton-honors-aspire/", kind: 'info', local: 'perk:2', status: 'info' },
      { name: "Cell Phone Protection", src: "https://www.americanexpress.com/us/credit-cards/card/hilton-honors-aspire/", kind: 'info', local: 'perk:3', status: 'info' },
      { name: "No Foreign Transaction Fees", src: "https://www.americanexpress.com/us/credit-cards/card/hilton-honors-aspire/", kind: 'info', local: 'perk:4', status: 'info' },
      { name: "Car Rental Loss and Damage Insurance", src: "https://www.americanexpress.com/us/credit-cards/card/hilton-honors-aspire/", kind: 'info', local: 'perk:5', status: 'info' },
      { name: "Premium Global Assist Hotline", src: "https://www.americanexpress.com/us/credit-cards/card/hilton-honors-aspire/", kind: 'info', local: 'perk:6', status: 'info' },
      { name: "Baggage Insurance Plan", src: "https://www.americanexpress.com/us/credit-cards/card/hilton-honors-aspire/", kind: 'info', local: 'perk:7', status: 'info' },
      { name: "Trip Delay Insurance", src: "https://www.americanexpress.com/us/credit-cards/card/hilton-honors-aspire/", kind: 'info', local: 'perk:8', status: 'info' },
      { name: "Trip Cancellation & Interruption Insurance", src: "https://www.americanexpress.com/us/credit-cards/card/hilton-honors-aspire/", kind: 'info', local: 'perk:9', status: 'info' },
      { name: "Purchase Protection", src: "https://www.americanexpress.com/us/credit-cards/card/hilton-honors-aspire/", kind: 'info', local: 'perk:10', status: 'info' },
      { name: "Extended Warranty", src: "https://www.americanexpress.com/us/credit-cards/card/hilton-honors-aspire/", kind: 'info', local: 'perk:11', status: 'info' },
      { name: "Amex Special Ticket Access (Preferred, Presale, Reserved)", src: "https://www.americanexpress.com/us/credit-cards/card/hilton-honors-aspire/", kind: 'info', local: 'perk:12', status: 'info' },
      { name: "American Express Venue Collection access", src: "https://www.americanexpress.com/us/credit-cards/card/hilton-honors-aspire/", kind: 'info', local: 'perk:13', status: 'info' },
      { name: "Return Protection", src: "https://www.americanexpress.com/us/credit-cards/card/hilton-honors-aspire/", kind: 'info', local: 'perk:14', status: 'info' },
      { name: "Resy access", src: "https://www.americanexpress.com/us/credit-cards/card/hilton-honors-aspire/", kind: 'info', local: 'perk:15', status: 'info' },
      { name: "Venue concessions: 10% up to $250, enrollment, ends 2026-12-31", src: "https://www.americanexpress.com/us/credit-cards/card-application/apply/partner/print/personal-card/hil/hilton-honors-aspire-credit-card/ep-hil-28891?print=false", kind: 'credit', local: 'perk:16', status: 'info' },
      { name: "Send & Split", src: "https://www.americanexpress.com/us/credit-cards/card/hilton-honors-aspire/", kind: 'info', local: '', status: 'untracked', note: L("Account service, not a periodic allowance; use Amex for availability and operation.", "账户服务，不是定期额度，办理及使用以 Amex 为准。", "帳戶服務，不是定期額度，辦理及使用以 Amex 為準。") },
      { name: "Dispute Resolution", src: "https://www.americanexpress.com/us/credit-cards/card/hilton-honors-aspire/", kind: 'info', local: '', status: 'untracked', note: L("Account service, not a periodic allowance; use Amex for availability and operation.", "账户服务，不是定期额度，办理及使用以 Amex 为准。", "帳戶服務，不是定期額度，辦理及使用以 Amex 為準。") },
      { name: "Year-End Summary", src: "https://www.americanexpress.com/us/credit-cards/card/hilton-honors-aspire/", kind: 'info', local: '', status: 'untracked', note: L("Account service, not a periodic allowance; use Amex for availability and operation.", "账户服务，不是定期额度，办理及使用以 Amex 为准。", "帳戶服務，不是定期額度，辦理及使用以 Amex 為準。") },
      { name: "Additional Cards", src: "https://www.americanexpress.com/us/credit-cards/card/hilton-honors-aspire/", kind: 'info', local: '', status: 'untracked', note: L("Account service, not a periodic allowance; use Amex for availability and operation.", "账户服务，不是定期额度，办理及使用以 Amex 为准。", "帳戶服務，不是定期額度，辦理及使用以 Amex 為準。") },
      { name: "Instant Card Number", src: "https://www.americanexpress.com/us/credit-cards/card/hilton-honors-aspire/", kind: 'info', local: '', status: 'untracked', note: L("Account service, not a periodic allowance; use Amex for availability and operation.", "账户服务，不是定期额度，办理及使用以 Amex 为准。", "帳戶服務，不是定期額度，辦理及使用以 Amex 為準。") },
      { name: "Concierge", src: "https://www.americanexpress.com/us/credit-cards/card-application/apply/partner/print/personal-card/hil/hilton-honors-aspire-credit-card/ep-hil-28891?print=false", kind: 'info', local: '', status: 'untracked', note: L("Listed in the benefit terms; provider and booking conditions apply. No fixed credit or spending progress is tracked here.", "福利条款中列有此项目，须符合服务商及预订条件；此处不按固定额度或消费进度追踪。", "福利條款中列有此項目，須符合服務商及訂房條件；此處不依固定額度或消費進度追蹤。") },
      { name: "Destination Family", src: "https://www.americanexpress.com/us/credit-cards/card-application/apply/partner/print/personal-card/hil/hilton-honors-aspire-credit-card/ep-hil-28891?print=false", kind: 'info', local: '', status: 'untracked', note: L("Listed in the benefit terms; provider and booking conditions apply. No fixed credit or spending progress is tracked here.", "福利条款中列有此项目，须符合服务商及预订条件；此处不按固定额度或消费进度追踪。", "福利條款中列有此項目，須符合服務商及訂房條件；此處不依固定額度或消費進度追蹤。") },
      { name: "Drive Off With Savings & Hilton Honors Bonus Points", src: "https://www.americanexpress.com/us/credit-cards/card-application/apply/partner/print/personal-card/hil/hilton-honors-aspire-credit-card/ep-hil-28891?print=false", kind: 'info', local: '', status: 'untracked', note: L("Listed in the benefit terms; provider and booking conditions apply. No fixed credit or spending progress is tracked here.", "福利条款中列有此项目，须符合服务商及预订条件；此处不按固定额度或消费进度追踪。", "福利條款中列有此項目，須符合服務商及訂房條件；此處不依固定額度或消費進度追蹤。") },
      { name: "Historical CLEAR+ $209 to $219 effective date", src: "https://www.americanexpress.com/us/credit-cards/card-application/apply/partner/print/personal-card/hil/hilton-honors-aspire-credit-card/ep-hil-28891?print=false", kind: 'unknown', local: '', status: 'unconfirmed', note: L("Current $219 verified; the official historical change date was not established. Review date is not an effective date.", "当前 $219 已核实；未查明官方历史调额日，不以核对日冒充生效日。", "目前 $219 已核實；未查明官方歷史調額日，不以核對日冒充生效日。") },
      { name: "Full insurance policy guides and exclusions", src: "https://www.americanexpress.com/us/credit-cards/card/hilton-honors-aspire/", kind: 'unknown', local: '', status: 'unconfirmed', note: L("Product-page descriptions verified. Full policy guides, limits and exclusions have not all been reviewed; brief descriptions are not a coverage determination.", "已核实产品页的保险说明，尚未逐份读完保单的限额及除外条件；简介不代表赔付结论。", "已核實產品頁的保險說明，尚未逐份讀完保單的限額及除外條件；簡介不代表理賠結論。") },
      { name: "Venue concessions offer start date", src: "https://www.americanexpress.com/us/credit-cards/card-application/apply/partner/print/personal-card/hil/hilton-honors-aspire-credit-card/ep-hil-28891?print=false", kind: 'unknown', local: '', status: 'unconfirmed', note: L("End date and current offer verified; start date not established. Shown as information without generating past allowance periods.", "已核实当前条件及结束日期，起始日期未确认；只作说明，不生成过去的额度周期。", "已核實目前條件及結束日期，起始日期未確認；只作說明，不產生過去的額度週期。") },
  ] },
  'program:hilton': { at: '2026-12-06', items: [
      { name: "Hilton Honors", src: "https://www.hilton.com/en/hilton-honors/terms/", kind: 'info', local: 'name', status: 'mapped' },
      { name: "24-month inactivity policy", src: "https://www.hilton.com/en/hilton-honors/support-faq/", kind: 'info', local: 'expiry', status: 'mapped' },
      { name: "Standard Room Reward; elite 5th night free on all-points stays", src: "https://www.hilton.com/en/hilton-honors/terms/", kind: 'info', local: 'redeem:0', status: 'mapped' },
      { name: "Points & Money", src: "https://www.hilton.com/en/hilton-honors/support-faq/", kind: 'info', local: 'redeem:1', status: 'mapped' },
      { name: "Amazon: 500 points = $1", src: "https://www.hilton.com/en/hilton-honors/support-faq/", kind: 'info', local: 'redeem:2', status: 'mapped' },
      { name: "Partner-specific airline/rail conversion", src: "https://www.hilton.com/en/hilton-honors/support-faq/", kind: 'info', local: 'redeem:3', status: 'mapped' },
      { name: "Experiences", src: "https://www.hilton.com/en/hilton-honors/points/", kind: 'info', local: 'redeem:4', status: 'mapped' },
      { name: "Lyft rides", src: "https://www.hilton.com/en/hilton-honors/points/", kind: 'info', local: 'redeem:5', status: 'mapped' },
      { name: "Alamo, National, Enterprise rental cars", src: "https://www.hilton.com/en/hilton-honors/points/", kind: 'info', local: 'redeem:6', status: 'mapped' },
      { name: "Pay with Points at digital checkout", src: "https://www.hilton.com/en/hilton-honors/support-faq/", kind: 'info', local: 'redeem:7', status: 'mapped' },
      { name: "Pool Points", src: "https://www.hilton.com/en/hilton-honors/points/", kind: 'info', local: '', status: 'untracked', note: L("Program account operation; no points balance or transaction ledger is maintained by Billfold.", "积分账户的操作，钱夹不维护积分余额或转移流水。", "點數帳戶的操作，錢夾不維護點數餘額或轉移明細。") },
      { name: "Gift Points", src: "https://www.hilton.com/en/hilton-honors/points/", kind: 'info', local: '', status: 'untracked', note: L("Program account operation; no points balance or transaction ledger is maintained by Billfold.", "积分账户的操作，钱夹不维护积分余额或转移流水。", "點數帳戶的操作，錢夾不維護點數餘額或轉移明細。") },
      { name: "Buy Points", src: "https://www.hilton.com/en/hilton-honors/points/", kind: 'info', local: '', status: 'untracked', note: L("Program account operation; no points balance or transaction ledger is maintained by Billfold.", "积分账户的操作，钱夹不维护积分余额或转移流水。", "點數帳戶的操作，錢夾不維護點數餘額或轉移明細。") },
      { name: "Transfer Points", src: "https://www.hilton.com/en/hilton-honors/points/", kind: 'info', local: '', status: 'untracked', note: L("Program account operation; no points balance or transaction ledger is maintained by Billfold.", "积分账户的操作，钱夹不维护积分余额或转移流水。", "點數帳戶的操作，錢夾不維護點數餘額或轉移明細。") },
      { name: "Meetings & Events", src: "https://www.hilton.com/en/hilton-honors/points/", kind: 'info', local: '', status: 'untracked', note: L("Program account operation; no points balance or transaction ledger is maintained by Billfold.", "积分账户的操作，钱夹不维护积分余额或转移流水。", "點數帳戶的操作，錢夾不維護點數餘額或轉移明細。") },
      { name: "Complete partner ratios and current inbound MR transfer quote", src: "https://www.hilton.com/en/hilton-honors/support-faq/", kind: 'unknown', local: '', status: 'unconfirmed', note: L("Overview and exchange rules read; all current partner-specific ratios and temporary transfer promotions have not been checked.", "已读总览及转换规则，尚未逐一核实各伙伴当前比例和临时转点活动。", "已讀總覽及轉換規則，尚未逐一核實各夥伴目前比例和臨時轉點活動。") },
  ] },
  'issuer:amex': { at: '2026-12-06', items: [
      { name: "American Express", src: "https://www.americanexpress.com/us/credit-cards/card/hilton-honors-aspire/", kind: 'info', local: 'name', status: 'mapped' },
      { name: "Offer-specific welcome eligibility", src: "https://www.americanexpress.com/us/credit-cards/card-application/apply/partner/print/personal-card/hil/hilton-honors-aspire-credit-card/ep-hil-28891?print=false", kind: 'info', local: 'rule:0', status: 'info' },
      { name: "Community application timing datapoints", src: "https://www.americanexpress.com/us/credit-cards/card-application/apply/partner/print/personal-card/hil/hilton-honors-aspire-credit-card/ep-hil-28891?print=false", kind: 'unknown', local: 'rule:1', status: 'unconfirmed', note: L("Classified as experience, not issuer terms. No official confirmation of this community rule was found in this review.", "已标为经验，非发卡行条款；本轮没有查到对这条社区经验的官方确认。", "已標為經驗，非發卡銀行條款；本輪沒有查到對這條社群經驗的官方確認。") },
      { name: "Community simultaneous card-count datapoints", src: "https://www.americanexpress.com/us/credit-cards/card-application/apply/partner/print/personal-card/hil/hilton-honors-aspire-credit-card/ep-hil-28891?print=false", kind: 'unknown', local: 'rule:2', status: 'unconfirmed', note: L("Classified as experience, not issuer terms. No official confirmation of this community rule was found in this review.", "已标为经验，非发卡行条款；本轮没有查到对这条社区经验的官方确认。", "已標為經驗，非發卡銀行條款；本輪沒有查到對這條社群經驗的官方確認。") },
  ] },
  'deposit:apple-savings': { at: '2026-12-06', items: [
      { name: "Savings", src: "https://learn.applecard.apple/savings", kind: 'info', local: 'name', status: 'mapped' },
      { name: "Deposit bank", src: "https://learn.applecard.apple/savings", kind: 'info', local: 'bank', status: 'mapped' },
      { name: "Public variable APY and conditions", src: "https://learn.applecard.apple/savings", kind: 'info', local: 'apy', status: 'mapped' },
  ] },
  'deposit:ally-savings': { at: '2026-12-06', items: [
      { name: "Ally Bank Savings Account", src: "https://www.ally.com/bank/online-savings-account/", kind: 'info', local: 'name', status: 'mapped' },
      { name: "Deposit bank", src: "https://www.ally.com/bank/online-savings-account/", kind: 'info', local: 'bank', status: 'mapped' },
      { name: "Public variable APY and conditions", src: "https://www.ally.com/bank/online-savings-account/", kind: 'info', local: 'apy', status: 'mapped' },
  ] },
  'deposit:amex-rewards-checking': { at: '2026-12-06', items: [
      { name: "American Express Rewards Checking", src: "https://www.americanexpress.com/en-us/banking/checking-account/", kind: 'info', local: 'name', status: 'mapped' },
      { name: "Deposit bank", src: "https://www.americanexpress.com/en-us/banking/checking-account/", kind: 'info', local: 'bank', status: 'mapped' },
      { name: "Public variable APY and conditions", src: "https://www.americanexpress.com/en-us/banking/checking-account/", kind: 'info', local: 'apy', status: 'mapped' },
  ] },
  'deposit:amex-savings': { at: '2026-12-06', items: [
      { name: "High Yield Savings Account", src: "https://www.americanexpress.com/en-us/banking/online-savings/high-yield-savings-account/", kind: 'info', local: 'name', status: 'mapped' },
      { name: "Deposit bank", src: "https://www.americanexpress.com/en-us/banking/online-savings/high-yield-savings-account/", kind: 'info', local: 'bank', status: 'mapped' },
      { name: "Public variable APY and conditions", src: "https://www.americanexpress.com/en-us/banking/online-savings/high-yield-savings-account/", kind: 'info', local: 'apy', status: 'unconfirmed' },
  ] },
  'deposit:capone-360-savings': { at: '2026-12-06', items: [
      { name: "360 Performance Savings", src: "https://www.capitalone.com/bank/savings-accounts/online-performance-savings-account/", kind: 'info', local: 'name', status: 'mapped' },
      { name: "Deposit bank", src: "https://www.capitalone.com/bank/savings-accounts/online-performance-savings-account/", kind: 'info', local: 'bank', status: 'unconfirmed' },
      { name: "Public variable APY and conditions", src: "https://www.capitalone.com/bank/savings-accounts/online-performance-savings-account/", kind: 'info', local: 'apy', status: 'unconfirmed' },
  ] },
});
