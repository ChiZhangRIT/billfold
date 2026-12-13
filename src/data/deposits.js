// @ts-check
// 公开的存款产品（储蓄、支票、货币市场、定存）：银行账户在编辑里选了「对应的公开产品」以后，账户页能对照官方参考 APY（core/deposits.js）。
// 只写公开的产品资料：官方名称、品牌、现在提供账户的银行、类型；不写任何人的账户（尾号、开户日期、余额、笔记都在用户自己的数据里，不进仓库）。
// id 固定，永远不改、不删、不复用（账户记着它，tests/fixtures/catalog-keys.json 只能多不能少）。
// apy 只照官网写（数、哪天看到的、官网写的生效日期、条件、出处），没核对过就是 null——利率常变，不凭记忆写。
// 未列出处的名称、银行仍按旧资料整理；核对结果见 checks.js，都要每周核对（共用的实体 'deposit:<id>'，docs/CATALOG.md「定期核对」）。
import { L } from './l.js';

/** @typedef {import('./l.js').Text} Text */
/** @typedef {'checking' | 'savings' | 'mm' | 'cd' | 'brokerage'} DepositKind 和账户的类型一样（core/store.js 的 ACCOUNT_KINDS，没有 other） */
/**
 * @typedef {{ value: number, min?: number, max?: number }} ApyTier 余额档位：min ≤ 余额 < max（美元）是 value%
 * @typedef {{ value: number | null, seen: string, from?: string, cond?: Text, tiers?: readonly ApyTier[], promo?: boolean, uniform: boolean, src: string }} PubApy
 * 官方参考 APY：value 百分数（4.1 是 4.10%）；seen 哪天在官网看到的；from 官网写的生效日期（官网没写就不写，不拿看到的那天代替）；
 * cond 条件（分档、地区、直接存款、会员、新老客户、促销），给人看的一句；tiers 分档；promo 促销利率（只给新客、限时）；
 * uniform：同一个产品的老账户也都是这个利率、没有别的条件（只有这样的才能「跟随官方利率」）
 */
/**
 * @typedef {{ id: string, name: string, brand: string, bank: string, kind: DepositKind, match: readonly string[], aka?: readonly string[], formerly?: readonly string[],
 *   apy: PubApy | null, family?: boolean, regions?: readonly { key: string, label: Text, apy: PubApy }[], note?: Text, transitions?: readonly import('./catalog.js').Transition[], sources?: readonly string[], asOf: string }} Deposit
 * name 官方名称（专有名词，不翻译）；brand 品牌（Apple、Marcus）；bank 现在提供账户的银行（法律上的名字）；
 * match：账户「银行」那一格写着这些字（大小写、全角半角不管，要整个词）就列成候选——只是候选，不自动连：同一家银行有好几个产品，凭银行名会连错；
 * aka 别的叫法（候选里帮人认）；formerly 改名前的官方名称（改名时旧名字挪到这里，不删）；note 给人看的一句；
 * transitions 换银行的记录（和卡的一样：公告、预计、实际生效分开，只认实际生效的）；asOf 按哪个月以前的资料整理
 */

/** @type {readonly Deposit[]} */
export const DEPOSITS = Object.freeze([
  {
    id: 'ally-cd', name: 'High Yield CD', brand: 'Ally', bank: 'Ally Bank', kind: 'cd', match: ['Ally', 'Ally Bank'], apy: null, asOf: '2026-06',
  },
  {
    id: 'ally-savings', name: 'Ally Bank Savings Account', formerly: ['Online Savings Account'], brand: 'Ally', bank: 'Ally Bank', kind: 'savings', match: ['Ally', 'Ally Bank'],
    apy: { value: 3.2, seen: '2026-12-06', uniform: true, src: 'https://www.ally.com/bank/online-savings-account/',
      cond: L('Variable APY; the same rate applies to all balances.', '浮动 APY，所有余额适用同一利率。', '浮動 APY，所有餘額適用同一利率。') },
    sources: ['https://www.ally.com/bank/online-savings-account/'], asOf: '2026-12',
  },
  {
    id: 'amex-rewards-checking', name: 'American Express Rewards Checking', brand: 'American Express', bank: 'American Express National Bank', kind: 'checking',
    match: ['American Express', 'Amex'], aka: ['Amex Rewards Checking'],
    apy: { value: 1, seen: '2026-12-11', uniform: true, src: 'https://www.americanexpress.com/en-us/banking/checking-account/',
      cond: L('Variable APY for new and existing accounts; no minimum balance to earn interest. Compounded daily, credited monthly; transaction fees may reduce APY. Account-opening eligibility applies.', '新老账户均为浮动 APY；计息无最低余额要求。每日复利、每月入账；交易费用可能降低 APY。开户须符合资格。', '新舊帳戶均為浮動 APY；計息無最低餘額要求。每日複利、每月入帳；交易費用可能降低 APY。開戶須符合資格。') },
    sources: ['https://www.americanexpress.com/en-us/banking/checking-account/', 'https://www.americanexpress.com/content/dam/amex/en-us/banking/online-checking/Checking-Schedule.pdf?extlink=US-Web-null-checkingschedule'], asOf: '2026-12',
  },
  {
    id: 'amex-savings', name: 'High Yield Savings Account', brand: 'American Express', bank: 'American Express National Bank', kind: 'savings',
    match: ['American Express', 'Amex'], aka: ['Amex Savings', 'Amex HYSA'],
    apy: { value: null, seen: '2026-12-06', uniform: false, src: 'https://www.americanexpress.com/en-us/banking/online-savings/high-yield-savings-account/',
      cond: L('The official product page does not list a specific APY.', '官网产品页未列出具体 APY。', '官網產品頁未列出具體 APY。') },
    sources: ['https://www.americanexpress.com/en-us/banking/online-savings/high-yield-savings-account/'], asOf: '2026-12',
  },
  {
    id: 'apple-savings', name: 'Savings', formerly: ['Apple Card Savings'], brand: 'Apple', bank: 'Goldman Sachs Bank USA, Salt Lake City Branch', kind: 'savings',
    match: ['Apple', 'Goldman Sachs', 'Goldman'], aka: ['Apple Savings', 'Savings with Apple Card'],
    apy: { value: 3.5, seen: '2026-12-11', uniform: true, src: 'https://learn.applecard.apple/benefits',
      cond: L('Variable APY; a maximum balance and account eligibility requirements apply.', '浮动 APY；有余额上限和开户资格要求。', '浮動 APY；有餘額上限及開戶資格要求。') },
    sources: ['https://learn.applecard.apple/benefits', 'https://support.apple.com/en-us/102163', 'https://learn.applecard.apple/savings', 'https://learn.applecard.apple/transition'], asOf: '2026-12',
    note: L('In 2026, Apple and Chase announced that Chase will become the issuer of Apple Card; arrangements for Savings are subject to Apple\'s notices.',
      '2026 年 Apple 与 Chase 宣布 Chase 将成为 Apple Card 的发卡行；储蓄账户的安排以 Apple 的通知为准。',
      '2026 年 Apple 與 Chase 宣布 Chase 將成為 Apple Card 的發卡銀行；儲蓄帳戶的安排以 Apple 的通知為準。'),
  },
  {
    id: 'barclays-savings', name: 'Tiered Savings Account', brand: 'Barclays', bank: 'Barclays Bank Delaware', kind: 'savings', match: ['Barclays'], apy: null, asOf: '2026-06',
  },
  {
    id: 'boa-advantage-banking', name: 'Bank of America Advantage Banking', brand: 'Bank of America', bank: 'Bank of America, N.A.', kind: 'checking',
    match: ['Bank of America', 'BoA', 'BofA'], aka: ['Advantage SafeBalance', 'Advantage Plus', 'Advantage Relationship'], apy: null, family: true,
    note: L('SafeBalance and Plus do not earn interest; Relationship earns a variable rate based on location and account terms.', 'SafeBalance 和 Plus 不计息；Relationship 按地区及账户条款适用浮动利率。', 'SafeBalance 與 Plus 不計息；Relationship 依地區及帳戶條款適用浮動利率。'),
    sources: ['https://www.bankofamerica.com/salesservices/deposits/resources/personal-schedule-fees/', 'https://www.bankofamerica.com/deposits/bank-account-interest-rates/'], asOf: '2026-12',
  },
  {
    id: 'boa-advantage-safebalance', name: 'Bank of America Advantage SafeBalance Banking', brand: 'Bank of America', bank: 'Bank of America, N.A.', kind: 'checking',
    match: ['Bank of America', 'BoA', 'BofA'], aka: ['Advantage SafeBalance Banking'],
    apy: { value: 0, seen: '2026-12-12', uniform: true, src: 'https://www.bankofamerica.com/salesservices/deposits/resources/personal-schedule-fees/',
      cond: L('This account does not earn interest.', '此账户不计息。', '此帳戶不計息。') },
    sources: ['https://www.bankofamerica.com/salesservices/deposits/resources/personal-schedule-fees/'], asOf: '2026-12',
  },
  {
    id: 'boa-advantage-plus', name: 'Bank of America Advantage Plus Banking', brand: 'Bank of America', bank: 'Bank of America, N.A.', kind: 'checking',
    match: ['Bank of America', 'BoA', 'BofA'], aka: ['Advantage Plus Banking'],
    apy: { value: 0, seen: '2026-12-12', uniform: true, src: 'https://www.bankofamerica.com/salesservices/deposits/resources/personal-schedule-fees/',
      cond: L('This account does not earn interest.', '此账户不计息。', '此帳戶不計息。') },
    sources: ['https://www.bankofamerica.com/salesservices/deposits/resources/personal-schedule-fees/'], asOf: '2026-12',
  },
  {
    id: 'boa-advantage-relationship', name: 'Bank of America Advantage Relationship Banking', brand: 'Bank of America', bank: 'Bank of America, N.A.', kind: 'checking',
    match: ['Bank of America', 'BoA', 'BofA'], aka: ['Advantage Relationship Banking'], apy: null,
    regions: [{ key: 'ca-bay-area', label: L('California — Bay Area', '加利福尼亚州 — 湾区', '加利福尼亞州 — 灣區'),
      apy: { value: 0.01, seen: '2026-12-12', from: '2026-12-10', uniform: false, src: 'https://media.bac-assets.com/DigitalDeposit_CA_CA_Bay_Area.pdf',
        tiers: [{ min: 0, max: 50000, value: 0.01 }, { min: 50000, max: 100000, value: 0.02 }, { min: 100000, value: 0.02 }],
        cond: L('Variable APY for accounts in the California Bay Area rate region; other regions may differ. Fees may reduce earnings.',
          '适用于加州湾区利率地区账户的浮动 APY，其他地区可能不同。费用可能降低收益。',
          '適用於加州灣區利率地區帳戶的浮動 APY，其他地區可能不同。費用可能降低收益。') } }],
    sources: ['https://www.bankofamerica.com/salesservices/deposits/resources/personal-schedule-fees/', 'https://www.bankofamerica.com/deposits/bank-account-interest-rates/', 'https://media.bac-assets.com/DigitalDeposit_CA_CA_Bay_Area.pdf'], asOf: '2026-12',
  },
  {
    id: 'boa-advantage-savings', name: 'Bank of America Advantage Savings', brand: 'Bank of America', bank: 'Bank of America, N.A.', kind: 'savings',
    match: ['Bank of America', 'BoA', 'BofA'], apy: null,
    regions: [{ key: 'ca-bay-area', label: L('California — Bay Area', '加利福尼亚州 — 湾区', '加利福尼亞州 — 灣區'),
      apy: { value: 0.04, seen: '2026-12-12', from: '2026-12-10', uniform: false, src: 'https://media.bac-assets.com/DigitalDeposit_CA_CA_Bay_Area.pdf',
        cond: L('California Bay Area accounts only. The bank defines nine balance tiers, currently all at 0.04% APY; tiers and variable rates may change. Fees may reduce earnings.',
          '仅限加州湾区地区账户；银行设九个余额档位，目前各档 APY 均为 0.04%，档位及浮动利率可变。费用可能降低收益。',
          '僅限加州灣區地區帳戶；銀行設九個餘額級距，目前各級距 APY 均為 0.04%，級距及浮動利率可變。費用可能降低收益。') } }],
    sources: ['https://www.bankofamerica.com/salesservices/deposits/resources/personal-schedule-fees/', 'https://media.bac-assets.com/DigitalDeposit_CA_CA_Bay_Area.pdf'], asOf: '2026-12',
  },
  {
    id: 'capone-360-checking', name: '360 Checking', brand: 'Capital One', bank: 'Capital One, N.A.', kind: 'checking', match: ['Capital One', 'Cap One', 'CapOne'], apy: null, asOf: '2026-06',
  },
  {
    id: 'capone-360-savings', name: '360 Performance Savings', brand: 'Capital One', bank: 'Capital One, N.A.', kind: 'savings', match: ['Capital One', 'Cap One', 'CapOne'],
    apy: { value: null, seen: '2026-12-06', uniform: false, src: 'https://www.capitalone.com/bank/savings-accounts/online-performance-savings-account/',
      cond: L('The official site does not show a readable APY.', '官网未显示可读取的 APY。', '官網未顯示可讀取的 APY。') },
    sources: ['https://www.capitalone.com/bank/savings-accounts/online-performance-savings-account/'], asOf: '2026-12',
  },
  {
    id: 'chase-savings', name: 'Chase Savings', brand: 'Chase', bank: 'JPMorgan Chase Bank, N.A.', kind: 'savings', match: ['Chase', 'JPMorgan Chase'], apy: null, asOf: '2026-06',
  },
  {
    id: 'chase-total-checking', name: 'Chase Total Checking', brand: 'Chase', bank: 'JPMorgan Chase Bank, N.A.', kind: 'checking', match: ['Chase', 'JPMorgan Chase'], apy: { value: 0, seen: '2026-12-11', uniform: true, src: 'https://www.chase.com/content/dam/chase-ux/documents/personal/checking/how-your-transaction-will-work.pdf',
      cond: L('This account does not earn interest.', '此账户不计息。', '此帳戶不計息。') },
    sources: ['https://www.chase.com/content/dam/chase-ux/documents/personal/checking/how-your-transaction-will-work.pdf'], asOf: '2026-12',
  },
  {
    id: 'cit-platinum-savings', name: 'Platinum Savings', brand: 'CIT Bank', bank: 'CIT Bank, a division of First Citizens Bank', kind: 'savings', match: ['CIT', 'CIT Bank'], apy: null, asOf: '2026-06',
  },
  {
    id: 'marcus-savings', name: 'Online Savings Account', brand: 'Marcus by Goldman Sachs', bank: 'Goldman Sachs Bank USA', kind: 'savings',
    match: ['Marcus', 'Goldman Sachs', 'Goldman'], aka: ['Marcus Savings', 'Marcus HYSA'], apy: null, asOf: '2026-06',
  },
  {
    id: 'sofi-checking-savings', name: 'SoFi Checking and Savings', brand: 'SoFi', bank: 'SoFi Bank, N.A.', kind: 'savings', match: ['SoFi'], aka: ['SoFi Checking', 'SoFi Savings'], apy: { value: 3.3, seen: '2026-12-11', uniform: false, src: 'https://www.sofi.com/legal/banking-rate-sheet/',
      cond: L('Savings: 3.30% APY with eligible direct deposit or $5,000 in qualifying deposits every 31 days; otherwise 0.80%. Checking: 0.50%. Paid Plus members may earn 4.70% on limited savings balances; individual and joint account rules apply. Variable rates; interest credited monthly.',
        '储蓄：每 31 天有合格直接存款或合计 $5,000 合格入金时 APY 为 3.30%，否则 0.80%；支票为 0.50%。付费 Plus 会员部分储蓄余额可获 4.70%，适用个人及联名账户规则。浮动利率，每月计息入账。',
        '儲蓄：每 31 天有合格薪資轉帳或合計 $5,000 合格存入款項時 APY 為 3.30%，否則 0.80%；支票為 0.50%。付費 Plus 會員部分儲蓄餘額可獲 4.70%，適用個人及聯名帳戶規則。浮動利率，每月計息入帳。') },
    sources: ['https://www.sofi.com/legal/banking-rate-sheet/', 'https://www.sofi.com/banking/'], asOf: '2026-12',
  },
  {
    id: 'synchrony-savings', name: 'High Yield Savings', brand: 'Synchrony', bank: 'Synchrony Bank', kind: 'savings', match: ['Synchrony'], apy: null, asOf: '2026-06',
  },
  {
    // 2026-12-10 查阅官方产品页（正文和第 17 条脚注）和利率披露 PDF：只核实了名称、银行、类型和两个余额档位的 APY（docs/research/merchant-product-evidence-2026-12-10.md）。
    // 产品页、PDF 写的「有效日期」不一样（2025-11-24、2026-10-31），数一样：都不是利率第一次变成这个数的日子，不写 from、不编调息记录
    id: 'usbank-smartly-checking', name: 'U.S. Bank Smartly Checking', brand: 'U.S. Bank', bank: 'U.S. Bank National Association', kind: 'checking',
    match: ['U.S. Bank', 'US Bank', 'USBank'], aka: ['Smartly Checking'],
    apy: { value: 0.001, seen: '2026-12-11', uniform: false, tiers: [{ value: 0.001, min: 0, max: 25000 }, { value: 0.005, min: 25000 }],
      src: 'https://www.usbank.com/bank-accounts/checking-accounts/bank-smartly-checking.html',
      cond: L('Variable APY, tiered by balance', '浮动 APY，按余额分档', '浮動 APY，依餘額分級') },
    sources: ['https://www.usbank.com/bank-accounts/checking-accounts/bank-smartly-checking.html', 'https://www.usbank.com/content/dam/usbank/en/documents/pdfs/offers/ntb-checking-offer-terms.pdf'],
    asOf: '2026-12',
  },
  {
    id: 'wf-everyday-checking', name: 'Everyday Checking', brand: 'Wells Fargo', bank: 'Wells Fargo Bank, N.A.', kind: 'checking', match: ['Wells Fargo', 'WF'], apy: { value: 0, seen: '2026-12-11', uniform: true, src: 'https://www.wellsfargo.com/fetch-pdf?formNumber=CNS2013&subProductCode=ANY',
      cond: L('This account does not earn interest.', '此账户不计息。', '此帳戶不計息。') },
    sources: ['https://www.wellsfargo.com/fetch-pdf?formNumber=CNS2013&subProductCode=ANY'], asOf: '2026-12',
  },
  {
    id: 'wf-way2save', name: 'Way2Save Savings', brand: 'Wells Fargo', bank: 'Wells Fargo Bank, N.A.', kind: 'savings', match: ['Wells Fargo', 'WF'], apy: null, asOf: '2026-06',
  },
]);
