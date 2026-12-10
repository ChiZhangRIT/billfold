// @ts-check
// 「用哪张卡」查商家（src/data/merchants.js）：商家专属的规则和通用类别的规则一起比。
// 一张在用的卡在一家商家、一种买法（门店 / 网站 / 加油站……）：
//   1. 商店卡（资料库的 store）只在它自己那一家出现；
//   2. 这种买法只收某几种卡组织的（Costco 门店只收 Visa）：先看刷不刷得了——卡组织不在里面的不排，不知道卡组织的（没连资料库、资料库没确认）也不排，页面说几张；
//      Apple Pay 不改变卡组织；
//   3. 通用类别：照「用哪张卡」的类别算（earn.js 的 cardRow：每期填的类别、激活、上限照样算），付款方式看 pay：
//      选了 Apple Pay 才算要 Apple Pay 的那条，选了实体卡就不算，不知道的不算、另写「用 Apple Pay 可得」；
//   4. 商家专属的规则（merchants.js 的 rules）：起止日期过了的不算；资格（Prime 会员）选了「有」才算要会员的那条，「没有」算没会员的那一档，
//      不知道的按没会员的那一档算（保底），另写「有 Prime 会员可得」——不知道的资格不当成满足；有结构化上限的照样看这一期用完了没有；
//   5. 两边取每美元值得多的那个，写明是商家专属还是按哪个类别。
// asks：会影响结果的条件（有卡的结果会因为它变）才问。全是纯函数：页面不自己算。
import { MERCHANTS } from '../data/merchants.js';
import { product, CATEGORIES } from './catalog.js';
import { cardRow, centsForCard, unitForCard, capOf, byValue, programOf } from './earn.js';
import { live } from './store.js';
import { isDay } from './days.js';
import { toSimplified } from './hanzi.js';

/** @typedef {import('../data/merchants.js').Merchant} Merchant */
/** @typedef {import('../data/merchants.js').MerchantRule} MerchantRule */
/** @typedef {import('./store.js').State} State */
/** @typedef {import('./store.js').Card} Card */
/** @typedef {{ prime?: 'yes' | 'no' | 'unknown', pay?: 'applePay' | 'card' | 'unknown' }} Conditions */

/** @type {readonly Merchant[]} */
let merchants = MERCHANTS;
/** 测试用：换成编的商家（不传 = 换回真实的） @param {readonly Merchant[] | null} [list] */
export function useMerchants(list = null) { merchants = list || MERCHANTS; }
/** 全部商家 */
export const allMerchants = () => merchants;
/** 按 key 找；没有 → null @param {unknown} key @returns {Merchant | null} */
export const merchantOf = key => merchants.find(m => m.key === key) || null;

// ---------- 搜索 ----------
/** 搜索用的样子：简体、小写、全角半角统一，去掉空格和标点（「Whole Foods」「wholefoods」「全食」都认） @param {unknown} s */
export const searchKey = s => toSimplified(String(s || '')).normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');
/**
 * 搜商家和类别：商家按名字、别名（中英文）认，类别按页面上的名字（三种语言都认）和键认。items 是两种合在一起的顺序：
 * 整个对上的在前，再是开头对上的、中间对上的（打「超市」先出「超市」这个类别，再是别名里带着超市的商家）；一样的商家在前。
 * names：类别的名字（页面给：{ 类别键: [各种语言的名字] }）。空的 → 什么都不列
 * @param {unknown} query @param {Record<string, readonly string[]>} names
 * @returns {{ merchants: Merchant[], cats: string[], items: ({ kind: 'merchant', merchant: Merchant } | { kind: 'cat', cat: string })[] }}
 */
export function search(query, names) {
  const q = searchKey(query);
  if (!q) return { merchants: [], cats: [], items: [] };
  const score = (/** @type {string[]} */ words) => {
    const keys = words.map(searchKey).filter(Boolean);
    return keys.some(k => k === q) ? 3 : keys.some(k => k.startsWith(q)) ? 2 : keys.some(k => k.includes(q)) ? 1 : 0;
  };
  const ms = merchants.map(m => ({ m, s: score([m.name, m.key, ...m.aliases]) })).filter(x => x.s).sort((a, b) => b.s - a.s);
  const cs = CATEGORIES.map(c => ({ k: c.key, s: score([c.key, ...(names[c.key] || [])]) })).filter(x => x.s).sort((a, b) => b.s - a.s);
  const items = [...ms.map(x => ({ s: x.s, o: 0, it: /** @type {const} */ ({ kind: 'merchant', merchant: x.m }) })), ...cs.map(x => ({ s: x.s, o: 1, it: /** @type {any} */ ({ kind: 'cat', cat: x.k }) }))]
    .sort((a, b) => b.s - a.s || a.o - b.o).map(x => x.it);
  return { merchants: ms.map(x => x.m), cats: cs.map(x => x.k), items };
}

// ---------- 比较 ----------
/** 这条商家规则这一天在不在（写了起止的看起止） @param {MerchantRule} r @param {string} day */
const liveOn = (r, day) => !isDay(day) || ((!isDay(r.from) || r.from <= day) && (!isDay(r.until) || day <= r.until));
/** 这条规则在这个资格下算不算：要会员的（need.prime true）只在「有」时算，没会员的那一档（false）只在「没有」时算，不讲资格的都算 @param {MerchantRule} r @param {'yes' | 'no'} prime */
function eligible(r, prime) {
  const need = r.need && typeof r.need.prime === 'boolean' ? r.need.prime : null;
  return need === null || (need ? prime === 'yes' : prime === 'no');
}

/**
 * @typedef {{ card: Card, rate: number, unit: 'x' | 'pct', cents: number, source: 'merchant' | 'category', rule: any, merchantRule: MerchantRule | null,
 *   cat: string, catRow: any, cap: any, maybe: { rate: number, cents: number, why: 'prime' | 'applePay' | 'cond' | 'activate', note?: any }[], channels: any[], skipped: any[], after: any }} MerchantRow
 */
/**
 * 一家商家、一种买法：在用的卡怎么排（每美元值得多的在前）。
 * 返回 rows；refused 刷不了的（卡组织不收）；unknownNetwork 不知道卡组织、不确定刷不刷得了的；stores 别家的商店卡有几张（不排）；
 * asks 会影响结果、该问的条件（'prime'、'pay'）；channel 用的是哪种买法（没给或者认不出 → 第一种）
 * @param {State} state @param {string} key @param {{ channel?: string, cond?: Conditions, day?: string }} [o]
 */
export function merchantCards(state, key, { channel = '', cond = {}, day = '' } = {}) {
  const m = merchantOf(key);
  if (!m) return null;
  const ch = m.channels.find(x => x.key === channel) || m.channels[0];
  const out = { merchant: m, channel: ch, rows: /** @type {MerchantRow[]} */ ([]), refused: /** @type {Card[]} */ ([]), unknownNetwork: /** @type {Card[]} */ ([]), stores: 0, asks: /** @type {string[]} */ ([]) };
  if (ch.none || !ch.cat) return out;
  const cat = ch.cat;
  const pay = cond.pay || 'unknown', prime = cond.prime || 'unknown';
  const asks = new Set();
  for (const card of /** @type {Card[]} */ (live(state, 'cards'))) {
    if (card.status === 'closed') continue;
    const prod = product(card.product);
    // 商店卡只在自己那一家（这一家也要看店内 / 网上能不能用）
    if (prod && prod.store) {
      if (prod.store.merchant !== m.key) { out.stores++; continue; }
      if (ch.key === 'online' ? !prod.store.online : !prod.store.inStore) { out.refused.push(card); continue; }
    }
    // 先看刷不刷得了：只收某几种卡组织的，卡组织不在里面的不排；不知道卡组织的不当成能刷（Apple Pay 不改变卡组织）
    if (ch.accept) {
      const net = prod ? prod.network : null;
      if (!net) { out.unknownNetwork.push(card); continue; }
      if (!ch.accept.includes(net)) { out.refused.push(card); continue; }
    }
    // 通用类别：要 Apple Pay 的那条只在选了 Apple Pay 时算
    const noPay = cardRow(state, card, cat, day, { keep: r => !r.pay });
    const yesPay = cardRow(state, card, cat, day);
    const catRow = pay === 'applePay' ? yesPay : noPay;
    // 商家专属的规则（这张卡、这种买法、这一天还在的；上限这一期用完了的不算）：资格是 yes / no 时各取最划算的一条
    const rules = prod ? m.rules.filter(r => r.product === prod.id && r.channels.includes(ch.key) && liveOn(r, day)) : [];
    const bestFor = (/** @type {'yes' | 'no'} */ who) => {
      /** @type {{ rule: MerchantRule, rate: number, cents: number, cap: any } | null} */
      let b = null;
      for (const r of rules) {
        if (!eligible(r, who)) continue;
        const cents = centsForCard(state, card, r.rate);
        if (cents == null) continue;
        const cap = r.limit ? capOf(card, /** @type {any} */ ({ ...r, key: r.key || 'm-' + m.key, cats: [] }), day) : null;
        if (cap && cap.full) continue;
        if (!b || cents > b.cents) b = { rule: r, rate: r.rate, cents, cap };
      }
      return b;
    };
    const yes = bestFor('yes'), no = bestFor('no');
    // 不知道有没有会员：按没会员的那一档算（保底），不当成满足
    const pick = prime === 'yes' ? yes : no;
    const top = (/** @type {any} */ a, /** @type {any} */ b) => Math.max(a ? a.cents : -1, b ? b.cents : -1);
    if (top(yes, catRow) !== top(no, catRow)) asks.add('prime');
    if (yesPay && noPay && top(pick, yesPay) > top(pick, noPay)) asks.add('pay');
    const useMerchant = !!pick && (!catRow || pick.cents >= catRow.cents);
    if (!useMerchant && !catRow) continue;
    const base = useMerchant
      ? { rate: /** @type {any} */ (pick).rate, cents: /** @type {any} */ (pick).cents, source: /** @type {const} */ ('merchant'), rule: null, merchantRule: /** @type {any} */ (pick).rule,
        cap: /** @type {any} */ (pick).cap, after: null, channels: [], skipped: [] }
      : { rate: catRow.rate, cents: catRow.cents, source: /** @type {const} */ ('category'), rule: catRow.rule, merchantRule: null, cap: catRow.cap, after: catRow.after,
        channels: catRow.channels, skipped: catRow.skipped };
    const maybe = [];
    // 会员、付款方式不知道：更划算的那种写一句（不拿去排名）
    if (prime === 'unknown' && yes && yes.cents > base.cents) maybe.push({ rate: yes.rate, cents: yes.cents, why: /** @type {const} */ ('prime'), note: yes.rule.note });
    if (pay === 'unknown' && yesPay && yesPay.cents > base.cents) maybe.push({ rate: yesPay.rate, cents: yesPay.cents, why: /** @type {const} */ ('applePay'), note: yesPay.rule.note });
    if (catRow) for (const x of catRow.maybe) if (x.cents > base.cents) maybe.push(x);
    out.rows.push({ card, unit: unitForCard(card), program: programOf(card), cat, catRow, ...base, maybe: maybe.sort((a, b) => b.cents - a.cents) });
  }
  out.rows.sort(byValue);
  out.asks = ['prime', 'pay'].filter(a => asks.has(a));
  return out;
}
