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
 *   apy: PubApy | null, note?: Text, transitions?: readonly import('./catalog.js').Transition[], sources?: readonly string[], asOf: string }} Deposit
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
      cond: L('Variable APY; official page quotes this rate as of November 30, 2026, currently the same across all balance tiers. Future tiers may differ.', '浮动 APY；官网标注截至 2026 年 11 月 30 日的利率，目前所有余额档位相同，将来可能分档。', '浮動 APY；官網標註截至 2026 年 11 月 30 日的利率，目前所有餘額級距相同，將來可能分級。') },
    sources: ['https://www.ally.com/bank/online-savings-account/'], asOf: '2026-12',
  },
  {
    id: 'amex-rewards-checking', name: 'American Express Rewards Checking', brand: 'American Express', bank: 'American Express National Bank', kind: 'checking',
    match: ['American Express', 'Amex'], aka: ['Amex Rewards Checking'],
    apy: { value: 1, seen: '2026-12-06', uniform: true, src: 'https://www.americanexpress.com/en-us/banking/checking-account/',
      cond: L('Variable APY advertised as of December 6, 2026; no minimum balance to earn interest. Account-opening eligibility applies.', '浮动 APY，官网标注截至 2026 年 12 月 6 日；计息无最低余额要求，开户须符合资格。', '浮動 APY，官網標註截至 2026 年 12 月 6 日；計息無最低餘額要求，開戶須符合資格。') },
    sources: ['https://www.americanexpress.com/en-us/banking/checking-account/'], asOf: '2026-12',
  },
  {
    id: 'amex-savings', name: 'High Yield Savings Account', brand: 'American Express', bank: 'American Express National Bank', kind: 'savings',
    match: ['American Express', 'Amex'], aka: ['Amex Savings', 'Amex HYSA'],
    apy: { value: null, seen: '2026-12-06', uniform: false, src: 'https://www.americanexpress.com/en-us/banking/online-savings/high-yield-savings-account/',
      cond: L('The product page was readable but did not expose a numeric APY in the retrieved content. No rate inferred from marketing comparisons.', '已读取官方产品页，但可读内容没有具体 APY；不从宣传倍数反推利率。', '已讀取官方產品頁，但可讀內容沒有具體 APY；不從宣傳倍數反推利率。') },
    sources: ['https://www.americanexpress.com/en-us/banking/online-savings/high-yield-savings-account/'], asOf: '2026-12',
  },
  {
    id: 'apple-savings', name: 'Savings', formerly: ['Apple Card Savings'], brand: 'Apple', bank: 'Goldman Sachs Bank USA, Salt Lake City Branch', kind: 'savings',
    match: ['Apple', 'Goldman Sachs', 'Goldman'], aka: ['Apple Savings', 'Savings with Apple Card'],
    apy: { value: 3.5, seen: '2026-12-06', uniform: true, src: 'https://learn.applecard.apple/savings',
      cond: L('Variable APY, quoted as of September 23, 2026; maximum balance limits and account eligibility apply. This is Savings, not the credit card.', '浮动 APY，官网标注截至 2026 年 9 月 23 日；有余额上限及开户资格要求。这是储蓄账户，不是信用卡。', '浮動 APY，官網標註截至 2026 年 9 月 23 日；有餘額上限及開戶資格要求。這是儲蓄帳戶，不是信用卡。') },
    sources: ['https://learn.applecard.apple/savings', 'https://learn.applecard.apple/transition'], asOf: '2026-12',
    note: L('A savings account for Apple Card holders, separate from Apple Card itself (the credit card). Apple and Chase announced in 2026 that Chase will become the Apple Card issuer; what happens to Savings follows Apple\'s notices.',
      '给 Apple Card 持卡人开的储蓄账户，和 Apple Card（信用卡）是两个产品。2026 年 Apple 和 Chase 宣布 Chase 将成为 Apple Card 的发卡行；储蓄账户怎么安排以 Apple 的通知为准。',
      '給 Apple Card 持卡人開的儲蓄帳戶，和 Apple Card（信用卡）是兩個產品。2026 年 Apple 和 Chase 宣布 Chase 將成為 Apple Card 的發卡銀行；儲蓄帳戶怎麼安排以 Apple 的通知為準。'),
  },
  {
    id: 'barclays-savings', name: 'Tiered Savings Account', brand: 'Barclays', bank: 'Barclays Bank Delaware', kind: 'savings', match: ['Barclays'], apy: null, asOf: '2026-06',
  },
  {
    id: 'boa-advantage-banking', name: 'Bank of America Advantage Banking', brand: 'Bank of America', bank: 'Bank of America, N.A.', kind: 'checking',
    match: ['Bank of America', 'BoA', 'BofA'], aka: ['Advantage SafeBalance', 'Advantage Plus', 'Advantage Relationship'], apy: null, asOf: '2026-06',
  },
  {
    id: 'boa-advantage-savings', name: 'Bank of America Advantage Savings', brand: 'Bank of America', bank: 'Bank of America, N.A.', kind: 'savings',
    match: ['Bank of America', 'BoA', 'BofA'], apy: null, asOf: '2026-06',
  },
  {
    id: 'capone-360-checking', name: '360 Checking', brand: 'Capital One', bank: 'Capital One, N.A.', kind: 'checking', match: ['Capital One', 'Cap One', 'CapOne'], apy: null, asOf: '2026-06',
  },
  {
    id: 'capone-360-savings', name: '360 Performance Savings', brand: 'Capital One', bank: 'Capital One, N.A.', kind: 'savings', match: ['Capital One', 'Cap One', 'CapOne'],
    apy: { value: null, seen: '2026-12-06', uniform: false, src: 'https://www.capitalone.com/bank/savings-accounts/online-performance-savings-account/',
      cond: L('The public page returned NaN for APY in retrieved content. Rate remains unconfirmed; no number copied from memory.', '已打开官网，但可读内容的 APY 为 NaN；具体利率仍待确认，不凭记忆填写。', '已開啟官網，但可讀內容的 APY 為 NaN；具體利率仍待確認，不憑記憶填寫。') },
    sources: ['https://www.capitalone.com/bank/savings-accounts/online-performance-savings-account/'], asOf: '2026-12',
  },
  {
    id: 'chase-savings', name: 'Chase Savings', brand: 'Chase', bank: 'JPMorgan Chase Bank, N.A.', kind: 'savings', match: ['Chase', 'JPMorgan Chase'], apy: null, asOf: '2026-06',
  },
  {
    id: 'chase-total-checking', name: 'Chase Total Checking', brand: 'Chase', bank: 'JPMorgan Chase Bank, N.A.', kind: 'checking', match: ['Chase', 'JPMorgan Chase'], apy: null, asOf: '2026-06',
  },
  {
    id: 'cit-platinum-savings', name: 'Platinum Savings', brand: 'CIT Bank', bank: 'CIT Bank, a division of First Citizens Bank', kind: 'savings', match: ['CIT', 'CIT Bank'], apy: null, asOf: '2026-06',
  },
  {
    id: 'marcus-savings', name: 'Online Savings Account', brand: 'Marcus by Goldman Sachs', bank: 'Goldman Sachs Bank USA', kind: 'savings',
    match: ['Marcus', 'Goldman Sachs', 'Goldman'], aka: ['Marcus Savings', 'Marcus HYSA'], apy: null, asOf: '2026-06',
  },
  {
    id: 'sofi-checking-savings', name: 'SoFi Checking and Savings', brand: 'SoFi', bank: 'SoFi Bank, N.A.', kind: 'savings', match: ['SoFi'], aka: ['SoFi Checking', 'SoFi Savings'], apy: null, asOf: '2026-06',
  },
  {
    id: 'synchrony-savings', name: 'High Yield Savings', brand: 'Synchrony', bank: 'Synchrony Bank', kind: 'savings', match: ['Synchrony'], apy: null, asOf: '2026-06',
  },
  {
    // 2026-12-10 查阅官方产品页（正文和第 17 条脚注）和利率披露 PDF：只核实了名称、银行、类型和两个余额档位的 APY（docs/research/merchant-product-evidence-2026-12-10.md）。
    // 产品页、PDF 写的「有效日期」不一样（2025-11-24、2026-10-31），数一样：都不是利率第一次变成这个数的日子，不写 from、不编调息记录
    id: 'usbank-smartly-checking', name: 'U.S. Bank Smartly Checking', brand: 'U.S. Bank', bank: 'U.S. Bank National Association', kind: 'checking',
    match: ['U.S. Bank', 'US Bank', 'USBank'], aka: ['Smartly Checking'],
    apy: { value: 0.001, seen: '2026-12-10', uniform: false, tiers: [{ value: 0.001, min: 0, max: 25000 }, { value: 0.005, min: 25000 }],
      src: 'https://www.usbank.com/bank-accounts/checking-accounts/bank-smartly-checking.html',
      cond: L('Variable APY by balance: 0.001% below $25,000, 0.005% at $25,000 and above. The product page shows rates effective November 24, 2025 and the disclosure PDF shows October 31, 2026; the rates are the same.',
        '浮动 APY，按余额分档：低于 $25,000 为 0.001%，$25,000 及以上为 0.005%。产品页标注的有效日期是 2025 年 11 月 24 日，利率披露 PDF 标注 2026 年 10 月 31 日，两处的数一样。',
        '浮動 APY，依餘額分級：低於 $25,000 為 0.001%，$25,000 以上為 0.005%。產品頁標註的有效日期是 2025 年 11 月 24 日，利率揭露 PDF 標註 2026 年 10 月 31 日，兩處的數字相同。') },
    note: L('A checking account, not Smartly Savings and not a credit card.', '这是支票账户，不是 Smartly Savings，也不是信用卡。', '這是支票帳戶，不是 Smartly Savings，也不是信用卡。'),
    sources: ['https://www.usbank.com/bank-accounts/checking-accounts/bank-smartly-checking.html', 'https://www.usbank.com/content/dam/usbank/en/documents/pdfs/offers/ntb-checking-offer-terms.pdf'],
    asOf: '2026-12',
  },
  {
    id: 'wf-everyday-checking', name: 'Everyday Checking', brand: 'Wells Fargo', bank: 'Wells Fargo Bank, N.A.', kind: 'checking', match: ['Wells Fargo', 'WF'], apy: null, asOf: '2026-06',
  },
  {
    id: 'wf-way2save', name: 'Way2Save Savings', brand: 'Wells Fargo', bank: 'Wells Fargo Bank, N.A.', kind: 'savings', match: ['Wells Fargo', 'WF'], apy: null, asOf: '2026-06',
  },
]);
