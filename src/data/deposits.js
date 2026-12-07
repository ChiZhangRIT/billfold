// @ts-check
// 公开的存款产品（储蓄、支票、货币市场、定存）：银行账户在编辑里选了「对应的公开产品」以后，账户页能对照官方参考 APY（core/deposits.js）。
// 只写公开的产品资料：官方名称、品牌、现在提供账户的银行、类型；不写任何人的账户（尾号、开户日期、余额、笔记都在用户自己的数据里，不进仓库）。
// id 固定，永远不改、不删、不复用（账户记着它，tests/fixtures/catalog-keys.json 只能多不能少）。
// apy 只照官网写（数、哪天看到的、官网写的生效日期、条件、出处），没核对过就是 null——利率常变，不凭记忆写。
// 名单、官方名称、银行按 2026 年 6 月以前的知识整理，都要每周核对（共用的实体 'deposit:<id>'，docs/CATALOG.md「定期核对」）。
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
    id: 'ally-savings', name: 'Online Savings Account', brand: 'Ally', bank: 'Ally Bank', kind: 'savings', match: ['Ally', 'Ally Bank'], apy: null, asOf: '2026-06',
  },
  {
    id: 'amex-savings', name: 'High Yield Savings Account', brand: 'American Express', bank: 'American Express National Bank', kind: 'savings',
    match: ['American Express', 'Amex'], aka: ['Amex Savings', 'Amex HYSA'], apy: null, asOf: '2026-06',
  },
  {
    id: 'apple-savings', name: 'Apple Card Savings', brand: 'Apple', bank: 'Goldman Sachs Bank USA', kind: 'savings',
    match: ['Apple', 'Goldman Sachs', 'Goldman'], aka: ['Apple Savings', 'Savings with Apple Card'], apy: null, asOf: '2026-06',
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
    id: 'capone-360-savings', name: '360 Performance Savings', brand: 'Capital One', bank: 'Capital One, N.A.', kind: 'savings', match: ['Capital One', 'Cap One', 'CapOne'], apy: null, asOf: '2026-06',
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
    id: 'wf-everyday-checking', name: 'Everyday Checking', brand: 'Wells Fargo', bank: 'Wells Fargo Bank, N.A.', kind: 'checking', match: ['Wells Fargo', 'WF'], apy: null, asOf: '2026-06',
  },
  {
    id: 'wf-way2save', name: 'Way2Save Savings', brand: 'Wells Fargo', bank: 'Wells Fargo Bank, N.A.', kind: 'savings', match: ['Wells Fargo', 'WF'], apy: null, asOf: '2026-06',
  },
]);
