// @ts-check
// 「用哪张卡」查商家（src/data/merchants.js）：商家专属的规则和通用类别的规则一起比。
// 一张在用的卡在一家商家、一种买法（门店 / 网站 / 加油站……）：
//   1. 商店卡（资料库的 store）只在它自己那一家出现；
//   2. 这种买法只收某几种卡组织的（Costco 门店只收 Visa）：先看刷不刷得了——卡组织不在里面的不排，不知道卡组织的（没连资料库、资料库没确认）也不排，页面说几张；
//      Apple Pay 不改变卡组织；
//   3. 通用类别：照「用哪张卡」的类别算（earn.js 的 cardRow：每期填的类别、激活、上限照样算），付款方式看 pay：
//      选了 Apple Pay 才算要 Apple Pay 的那条，选了实体卡就不算，不知道的不算、另写「用 Apple Pay 可得」；
//      这种买法的类别（cat）每张卡都比；paths 写明了哪几张卡另外按哪个类别比（官方点名 named / 按发卡行条款推导 derived），只对那几张卡算，
//      几条里取每美元值得多的一条、不相加（几类合用一个上限的还是那一个上限，用完了照样降档）。一家银行的分类不套给别的卡：
//      别的卡在那个类别更划算的另写「如果按那一类入账可得」（没确认，不拿去排名）；
//   3b. 不确定是哪种买法的（unsure：Apple 没选是门店、网上还是服务）：只按这种买法的类别算（保守），别的买法更划算的另写「选那种买法可得」；
//   4. 商家专属的规则（merchants.js 的 rules）：起止日期过了的不算；资格（Prime 会员）选了「有」才算要会员的那条，「没有」算没会员的那一档，
//      不知道的按没会员的那一档算（保底），另写「有 Prime 会员可得」——不知道的资格不当成满足；有结构化上限的照样看这一期用完了没有；
//   5. 两边取每美元值得多的那个，写明是商家专属还是按哪个类别。
// asks：会影响结果的条件（有卡的结果会因为它变）才问。全是纯函数：页面不自己算。
import { MERCHANTS } from '../data/merchants.js';
import { product, CATEGORIES } from './catalog.js';
import { cardRow, centsForCard, unitForCard, capOf, byValue, programOf } from './earn.js';
import { live, writeRecord, deletedRecord, newId } from './store.js';
import { isDay } from './days.js';
import { toSimplified } from './hanzi.js';

/** @typedef {import('../data/merchants.js').Merchant} Merchant */
/** @typedef {import('../data/merchants.js').MerchantRule} MerchantRule */
/** @typedef {import('./store.js').State} State */
/** @typedef {import('./store.js').Card} Card */
/** @typedef {import('./store.js').MyMerchant} MyMerchant */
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
 * 搜的字本身就说了是哪种买法（「Apple Music」「Costco.com」，买法的 aliases 对得不比商家差）：商家那一项带上 channel，点了直接看那一种，不用再选一次
 * mine：自己记的商家（myMerchants）：按名字认，排在资料库的商家后面、类别前面（同样对得上时）
 * @param {readonly MyMerchant[]} [mine]
 * exact：有没有整个对上的（商家、自己记的、类别）：没有的话页面在最后给「记下…」（AT&T 只是包含在 Hyatt 里，照样能记）
 * @returns {{ merchants: Merchant[], cats: string[], mine: MyMerchant[], exact: boolean, items: ({ kind: 'merchant', merchant: Merchant, channel: string } | { kind: 'mine', mine: MyMerchant } | { kind: 'cat', cat: string })[] }}
 */
export function search(query, names, mine = []) {
  const q = searchKey(query);
  if (!q) return { merchants: [], cats: [], mine: [], exact: false, items: [] };
  const score = (/** @type {string[]} */ words) => {
    const keys = words.map(searchKey).filter(Boolean);
    return keys.some(k => k === q) ? 3 : keys.some(k => k.startsWith(q)) ? 2 : keys.some(k => k.includes(q)) ? 1 : 0;
  };
  const chOf = (/** @type {Merchant} */ m, /** @type {number} */ s) => {
    let best = '', bs = 0;
    for (const ch of m.channels) { const c = ch.aliases ? score([...ch.aliases]) : 0; if (c > bs) { best = ch.key; bs = c; } }
    return bs && bs >= s ? best : '';
  };
  const ms = merchants.map(m => ({ m, s: score([m.name, m.key, ...m.aliases, ...m.channels.flatMap(ch => ch.aliases || [])]) })).filter(x => x.s).sort((a, b) => b.s - a.s)
    .map(x => ({ ...x, ch: chOf(x.m, x.s) }));
  const cs = CATEGORIES.map(c => ({ k: c.key, s: score([c.key, ...(names[c.key] || [])]) })).filter(x => x.s).sort((a, b) => b.s - a.s);
  const my = mine.map(m => ({ m, s: score([m.name]) })).filter(x => x.s).sort((a, b) => b.s - a.s);
  const items = [...ms.map(x => ({ s: x.s, o: 0, it: /** @type {any} */ ({ kind: 'merchant', merchant: x.m, channel: x.ch }) })),
    ...my.map(x => ({ s: x.s, o: 1, it: /** @type {any} */ ({ kind: 'mine', mine: x.m }) })),
    ...cs.map(x => ({ s: x.s, o: 2, it: /** @type {any} */ ({ kind: 'cat', cat: x.k }) }))]
    .sort((a, b) => b.s - a.s || a.o - b.o).map(x => x.it);
  const exact = [...ms, ...my, ...cs].some(x => x.s === 3);
  return { merchants: ms.map(x => x.m), cats: cs.map(x => x.k), mine: my.map(x => x.m), exact, items };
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
 * cat：实际按哪个类别算的（source 是 category 时）；basis：这张卡按这一类比的依据（官方点名 named、按条款推导 derived；只是这种买法的建议类别 → null）
 * @typedef {{ card: Card, rate: number, unit: 'x' | 'pct', cents: number, source: 'merchant' | 'category', rule: any, merchantRule: MerchantRule | null,
 *   cat: string, basis: 'named' | 'derived' | null, catRow: any, cap: any,
 *   maybe: { rate: number, cents: number, why: 'prime' | 'applePay' | 'cond' | 'activate' | 'cat' | 'channel', note?: any, cat?: string, channel?: string }[], channels: any[], skipped: any[], after: any }} MerchantRow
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
  return channelCards(state, m, m.channels.find(x => x.key === channel) || m.channels[0], cond, day, true);
}
/**
 * 一种买法（传的是买法本身，不按 key 再找：资料里两种买法 key 一样也不会绕回「不确定」那一种，无限地算下去）；
 * siblings：「不确定」那一种要不要看别的买法（看别的买法时不再看，只看一层）
 * @param {State} state @param {Merchant} m @param {import('../data/merchants.js').MerchantChannel} ch @param {Conditions} cond @param {string} day @param {boolean} siblings
 */
function channelCards(state, m, ch, cond, day, siblings) {
  const out = { merchant: m, channel: ch, rows: /** @type {MerchantRow[]} */ ([]), refused: /** @type {Card[]} */ ([]), unknownNetwork: /** @type {Card[]} */ ([]), stores: 0, asks: /** @type {string[]} */ ([]) };
  if (ch.none || !ch.cat) return out;
  const cat = ch.cat;
  const pay = cond.pay || 'unknown', prime = cond.prime || 'unknown';
  const asks = new Set();
  // 不确定是哪种买法：只按它的类别算（写了 paths 也不用：那是某一种买法才有的依据）
  const paths = ch.unsure ? [] : ch.paths || [];
  // 不确定是哪种买法：别的买法（不是「这里不比较」的）每张卡最划算的那一行，排名不用、另写一句
  /** @type {Map<string, { rate: number, cents: number, channel: string }>} */
  const other = new Map();
  if (ch.unsure && siblings) {
    for (const sib of m.channels.filter(x => x !== ch && !x.none && !x.unsure && x.cat)) {
      const r = channelCards(state, m, sib, cond, day, false);
      for (const row of r ? r.rows : []) {
        const prev = other.get(row.card.id);
        if (!prev || row.cents > prev.cents) other.set(row.card.id, { rate: row.rate, cents: row.cents, channel: sib.key });
      }
    }
  }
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
    // 通用类别：这种买法的类别，加上写明了这张卡的别的类别（paths）；取每美元值得多的一条（一样的先用这种买法的类别）。要 Apple Pay 的那条只在选了 Apple Pay 时算
    const mine = prod ? paths.filter(p => p.products.includes(prod.id)) : [];
    const tries = [{ cat, basis: (mine.find(p => p.cat === cat) || { basis: null }).basis }, ...mine.filter(p => p.cat !== cat).map(p => ({ cat: p.cat, basis: p.basis }))];
    // 排名用最划算的那一行；没选上的那几类的说明（上限用完了、激活以后可得、满足条件可得、指定渠道）照样留着，同一条规则只说一次——
    // 不然上限用完了、两类打平的时候，用户自己选的那一类（Costco.com 的 3% 网购）就一句话都没有了
    const bestAt = (/** @type {any} */ keep) => {
      /** @type {{ row: any, cat: string, basis: any, all: any[] } | null} */
      let b = null;
      const all = [];
      for (const p of tries) {
        const row = cardRow(state, card, p.cat, day, keep ? { keep } : {});
        if (!row) continue;
        all.push(row);
        if (!b || row.cents > b.row.cents) b = { row, cat: p.cat, basis: p.basis || null, all };
      }
      return b;
    };
    /** @param {any[]} rows @param {'maybe' | 'skipped' | 'channels'} k */
    const merged = (rows, k) => {
      const seen = new Set(), out = [];
      for (const r of rows) for (const x of r[k] || []) { const id = x.rule || x; if (!seen.has(id)) { seen.add(id); out.push(x); } }
      return out;
    };
    const noPayX = bestAt((/** @type {any} */ r) => !r.pay), yesPayX = bestAt(null);
    const catX = pay === 'applePay' ? yesPayX : noPayX;
    const noPay = noPayX && noPayX.row, yesPay = yesPayX && yesPayX.row, catRow = catX && catX.row;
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
        channels: merged(/** @type {any} */ (catX).all, 'channels').filter(x => x.cents > catRow.cents),
        skipped: merged(/** @type {any} */ (catX).all, 'skipped').filter(x => x.rate > catRow.rate) };
    // 排名那条有上限：用完了以后按什么排——这一类自己的下一档，或者别的类别里不合用这个上限的那一条，取高的（和用完了时排名用的是同一套）
    if (!useMerchant && catX && catRow.cap) {
      const alt = catX.all.filter(r => r !== catRow && !(r.cap && r.cap.key === catRow.cap.key)).reduce((b, r) => (!b || r.rate > b.rate ? r : b), /** @type {any} */ (null));
      if (alt && (!base.after || alt.rate > base.after.rate)) base.after = { rate: alt.rate, cents: alt.cents };
    }
    const usedCat = !useMerchant && catX ? catX.cat : cat, basis = !useMerchant && catX ? catX.basis : null;
    const maybe = [];
    // 会员、付款方式不知道：更划算的那种写一句（不拿去排名）
    if (prime === 'unknown' && yes && yes.cents > base.cents) maybe.push({ rate: yes.rate, cents: yes.cents, why: /** @type {const} */ ('prime'), note: yes.rule.note });
    if (pay === 'unknown' && yesPay && yesPay.cents > base.cents) maybe.push({ rate: yesPay.rate, cents: yesPay.cents, why: /** @type {const} */ ('applePay'), note: yesPay.rule.note });
    if (catX) for (const x of merged(catX.all, 'maybe')) if (x.cents > base.cents) maybe.push(x);
    // 写着别的类别、但没写这张卡的（这家发卡行没确认）：那一类更划算的只写一句，最多一句
    /** @type {{ rate: number, cents: number, cat: string } | null} */
    let guess = null;
    for (const p of paths) {
      if (p.cat === cat || (prod && p.products.includes(prod.id))) continue;
      const row = cardRow(state, card, p.cat, day, pay === 'applePay' ? {} : { keep: (/** @type {any} */ r) => !r.pay });
      if (row && row.cents > base.cents && (!guess || row.cents > guess.cents)) guess = { rate: row.rate, cents: row.cents, cat: p.cat };
    }
    if (guess) maybe.push({ rate: guess.rate, cents: guess.cents, why: /** @type {const} */ ('cat'), cat: guess.cat });
    const sib = other.get(card.id);
    if (sib && sib.cents > base.cents) maybe.push({ rate: sib.rate, cents: sib.cents, why: /** @type {const} */ ('channel'), channel: sib.channel });
    out.rows.push({ card, unit: unitForCard(card), program: programOf(card), cat: usedCat, basis, catRow, ...base, maybe: maybe.sort((a, b) => b.cents - a.cents) });
  }
  out.rows.sort(byValue);
  out.asks = ['prime', 'pay'].filter(a => asks.has(a));
  return out;
}

// ---------- 自己记的商家（state.data.merchants）----------
// 资料库里没有的商家：自己定按哪一类比较，「用哪张卡」照那一类排。
// 只是自己的判断，不是发卡行的分类：页面上写明是自己记的、以账单为准；资料库里有的那一家不必再记（搜就查得到）

/** 没删的，按名字排 @param {State} state @returns {MyMerchant[]} */
export const myMerchants = state => /** @type {MyMerchant[]} */ (live(state, 'merchants')).sort((a, b) => a.name.localeCompare(b.name));
/** 找一条（删了的不算）→ 没有是 null @param {State} state @param {unknown} id @returns {MyMerchant | null} */
export const myMerchantOf = (state, id) => myMerchants(state).find(m => m.id === id) || null;

/**
 * 检查要存的：名字要写；类别要是资料库认得的；同一个名字（不管大小写、空格、标点、简繁）不记两遍；资料库里有的那一家不必记。
 * → { 字段: 文案键 }（catalog 的另带 name：资料库里那一家的名字）；没错是 {}
 * @param {State} state @param {{ id?: string, name?: unknown, cat?: unknown }} input @returns {{ name?: string, cat?: string, catalog?: string }}
 */
export function validateMyMerchant(state, input) {
  /** @type {{ name?: string, cat?: string, catalog?: string }} */
  const err = {};
  const name = String((input && input.name) || '').trim(), key = searchKey(name);
  // 后来新增到资料库的商家，不应锁死用户之前记下的同名记录；名字不变仍可改类别、备注。
  const cur = input && input.id ? myMerchantOf(state, input.id) : null;
  const renamed = !cur || searchKey(cur.name) !== key;
  if (!key) err.name = 'earn.my.err.name';
  else {
    const hit = merchants.find(m => [m.name, m.key, ...m.aliases].some(x => searchKey(x) === key));
    if (hit && renamed) { err.name = 'earn.my.err.catalog'; err.catalog = hit.name; }
    else {
      // 改的是已有的一条、名字没变：两台设备各记过同名的一条（合并后两条都在）也照样能改备注、类别，不被对方挡住
      if (renamed && myMerchants(state).some(m => m.id !== (input && input.id) && searchKey(m.name) === key)) err.name = 'earn.my.err.dup';
    }
  }
  if (!CATEGORIES.some(c => c.key === (input && input.cat))) err.cat = 'earn.my.err.cat';
  return err;
}
/**
 * 存一条：有 id 的改那条（不在了就按这个 id 新建：在别的设备上删了、这边还在改的，存成一条新的），没有 id 的新建（m_）。
 * 有错 → null，不改；不然返回存好的
 * @param {State} state @param {{ id?: string, name?: unknown, cat?: unknown, note?: unknown }} input @param {number} [now] @returns {MyMerchant | null}
 */
export function saveMyMerchant(state, input, now = Date.now()) {
  if (Object.keys(validateMyMerchant(state, input)).length) return null;
  const id = input.id && /^m_/.test(input.id) ? input.id : newId('m_');
  const prev = myMerchantOf(state, id);
  const rec = { ...(prev || { createdAt: now }), id, name: String(input.name).trim(), cat: String(input.cat), note: String(input.note || '').trim() };
  return /** @type {MyMerchant} */ (writeRecord(state, 'merchants', rec, now));
}
/** 删一条（软删除，照样同步；10 秒内能撤销）。不在了 → null @param {State} state @param {string} id @param {number} [now] */
export function removeMyMerchant(state, id, now = Date.now()) {
  const m = myMerchantOf(state, id);
  if (!m) return null;
  return (state.data.merchants[id] = deletedRecord(m, now));
}
