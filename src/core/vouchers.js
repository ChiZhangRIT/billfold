// @ts-check
// 券（免费房晚、同伴票、休息室单次通行证……）：一张券一条记录（集合 vouchers，规则见 docs/DATA_MODEL.md「券」）。
// 资料库写着 voucher: true 的福利（每个卡年预计发 1 张免费房晚）：「预计发几张」是那一期的额度（benefits.js 的 benefitStatus），
// 「实际收到」是这里的一张张券——签发日、券上写的到期日（不按周年日推算：自己填、能改）、规格和限制、可用 / 已用 / 过期、哪天用的、备注。
// 提醒按每一张自己的到期日；同一项有好几张的分开列。以前按张数记的（usage）不自动变成券：不知道哪天发的、哪天到期，
// 要用户在面板里一笔笔点「补成券」（convertUse），没写的签发日、到期日就空着，不编。
// 改数据的函数直接改传进来的 state（页面在 ctx.mutate 里调），记录经过 store.js 的 writeRecord / deletedRecord。
import { writeRecord, deletedRecord, newId, live } from './store.js';
import { isObj, own, str, safeKey } from './util.js';
import { isDay, cmpDay, diffDays } from './days.js';
import { benefitDefs, benefitStatus, isVoucherDef } from './benefits.js';

/** @typedef {import('./store.js').State} State */
/** @typedef {import('./store.js').Card} Card */
/** @typedef {import('./store.js').Voucher} Voucher */
/** @typedef {import('./catalog.js').Def} Def */
/** @typedef {import('./benefits.js').Status} Status */
/** @typedef {'open' | 'used' | 'expired'} VoucherState */
/**
 * 福利页、概览的一行券：一张还能用的券（voucher），或者这一期预计会发、还没记收到的（missing 张）
 * @typedef {{ card: Card, def: Def, voucher: Voucher | null, missing: number, status: Status | null, daysLeft: number | null }} VoucherRow
 */

export { isVoucherDef };

/**
 * 一张券现在怎么样：记了哪天用的 → used；过了券上写的到期日（到期那天还能用）→ expired；不然 open（可用）。
 * 到期日没填的一直算可用（页面写「没填到期日，不会提醒」）
 * @param {Voucher} v @param {string} day @returns {VoucherState}
 */
export function voucherState(v, day) {
  if (str(v.used)) return 'used';
  if (isDay(v.expires) && isDay(day) && day > v.expires) return 'expired';
  return 'open';
}
/** 还有几天到期（到期那天是 1）；没填到期日、已经用了、过期了 → null @param {Voucher} v @param {string} day */
export const voucherDaysLeft = (v, day) => (voucherState(v, day) === 'open' && isDay(v.expires) ? diffDays(day, v.expires) + 1 : null);

/**
 * 排顺序：能用的在前（到期早的在前，没填到期日的放后面），用过的、过期的在后（近的在前）；同样的按签发日、id（每台设备一样）
 * @param {string} day
 */
const order = day => (/** @type {Voucher} */ a, /** @type {Voucher} */ b) => {
  const sa = voucherState(a, day) === 'open' ? 0 : 1, sb = voucherState(b, day) === 'open' ? 0 : 1;
  if (sa !== sb) return sa - sb;
  if (!sa) return cmpDay(a.expires, b.expires) || cmpDay(a.issued, b.issued) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
  const at = (/** @type {Voucher} */ v) => (isDay(v.used) ? v.used : v.expires);
  return cmpDay(at(b), at(a)) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
};
/**
 * 这张卡这一项的券（没删除的；key 不给就是这张卡所有的券），按 order 排
 * @param {State} state @param {string} cardId @param {string | null} key @param {string} day @returns {Voucher[]}
 */
export function vouchersOf(state, cardId, key, day) {
  return /** @type {Voucher[]} */ (live(state, 'vouchers')).filter(v => v.card === cardId && (key == null || v.benefit === key)).sort(order(day));
}

// ---------- 检查、记一张、改、用掉、删 ----------
/** 日期框：空的算没填（''），填了要是合法的日子 @param {unknown} v */
const dayOrBlank = v => (v == null ? '' : str(v).trim());
/**
 * 检查一张券（收到一张、改一张）：签发日、到期日、用的日子空着可以，填了要是合法的日子；到期日不早于签发日；用的日子不早于签发日。
 * 有问题 → 文案键（vch.err.issued / expires / order / used / usedEarly），没有 → null
 * @param {{ issued?: unknown, expires?: unknown, used?: unknown } | null | undefined} input @returns {string | null}
 */
export function validateVoucher(input) {
  const x = isObj(input) ? input : {};
  const issued = dayOrBlank(x.issued), expires = dayOrBlank(x.expires), used = dayOrBlank(x.used);
  if (issued && !isDay(issued)) return 'vch.err.issued';
  if (expires && !isDay(expires)) return 'vch.err.expires';
  if (issued && expires && expires < issued) return 'vch.err.order';
  if (used && !isDay(used)) return 'vch.err.used';
  if (issued && used && used < issued) return 'vch.err.usedEarly';
  return null;
}
/** 表单交来的字整理成记录的字段 @param {Record<string, any>} x */
const fields = x => ({ issued: dayOrBlank(x.issued), expires: dayOrBlank(x.expires), used: dayOrBlank(x.used), spec: str(x.spec).trim(), note: str(x.note).trim() });

/**
 * 收到一张券：v_ 开头的新记录。卡不在了、福利的 key 不对、日期不对（validateVoucher）→ null，什么也不改
 * @param {State} state @param {{ card?: unknown, benefit?: unknown, issued?: unknown, expires?: unknown, used?: unknown, spec?: unknown, note?: unknown, from?: unknown }} input
 * @param {number} [now] @returns {Voucher | null}
 */
export function addVoucher(state, input, now = Date.now()) {
  const x = isObj(input) ? input : {};
  const card = typeof x.card === 'string' ? own(own(state.data, 'cards'), x.card) : null;
  if (!card || card.deleted || !safeKey(x.benefit) || validateVoucher(x)) return null;
  return /** @type {Voucher} */ (writeRecord(state, 'vouchers', { id: newId('v_'), createdAt: now, card: card.id, benefit: x.benefit, ...fields(x), from: str(x.from) }, now));
}
/** 没删除的那一张；没有 → null @param {State} state @param {unknown} id @returns {Voucher | null} */
function liveVoucher(state, id) {
  const v = typeof id === 'string' ? own(own(state.data, 'vouchers'), id) : null;
  return v && !v.deleted ? v : null;
}
/**
 * 改一张：签发日、到期日、规格、用的日子（'' = 改回没用）、备注；只改给了的。id、哪张卡、哪一项不变。
 * 没有 / 删了、日期不对 → null，什么也不改；内容没变不盖新时间
 * @param {State} state @param {unknown} id @param {Record<string, unknown>} patch @param {number} [now] @returns {Voucher | null}
 */
export function updateVoucher(state, id, patch, now = Date.now()) {
  const v = liveVoucher(state, id);
  if (!v) return null;
  const p = isObj(patch) ? patch : {};
  const next = { ...v };
  for (const k of ['issued', 'expires', 'used', 'spec', 'note']) if (k in p) next[k] = p[k];
  if (validateVoucher(next)) return null;
  return /** @type {Voucher} */ (writeRecord(state, 'vouchers', { ...v, ...fields(next) }, now));
}
/** 用掉了：记下哪天用的（页面传今天，能改） @param {State} state @param {unknown} id @param {string} day @param {number} [now] */
export const useVoucher = (state, id, day, now = Date.now()) => updateVoucher(state, id, { used: day }, now);
/** 删一张：软删除（页面给 10 秒撤销）。返回删除前的；没有 → null @param {State} state @param {unknown} id @param {number} [now] */
export function removeVoucher(state, id, now = Date.now()) {
  const v = liveVoucher(state, id);
  if (!v) return null;
  state.data.vouchers[v.id] = deletedRecord(v, now);
  return v;
}

/**
 * 以前按张数记的一笔补成券（用户在面板里确认的那一笔）：记了几张就补几张（2 张的通行证是两张券），用的日子默认是那一笔的日子，
 * 签发日、到期日、规格照用户填的（没填就空着，不编）；那一笔软删除，券的 from 记着它（同一笔不会补两次）。
 * 那一笔没有 / 删了、日期不对 → null，什么也不改
 * @param {State} state @param {unknown} usageId @param {{ issued?: unknown, expires?: unknown, used?: unknown, spec?: unknown, note?: unknown }} input @param {number} [now]
 * @returns {Voucher[] | null}
 */
export function convertUse(state, usageId, input, now = Date.now()) {
  const col = own(state.data, 'usage');
  const u = typeof usageId === 'string' && isObj(col) ? own(col, usageId) : null;
  if (!u || u.deleted) return null;
  const x = { used: u.date, note: u.note, ...(isObj(input) ? input : {}) };
  if (validateVoucher(x) || !own(own(state.data, 'cards'), u.card)) return null;
  const n = Math.max(1, Math.min(20, Math.round(Number(u.amount) || 1)));
  const out = [];
  for (let i = 0; i < n; i++) {
    const v = addVoucher(state, { ...x, card: u.card, benefit: u.benefit, from: u.id }, now);
    if (v) out.push(v);
  }
  col[u.id] = deletedRecord(u, now);
  return out;
}

// ---------- 预计和实际 ----------
/**
 * 这一期预计发几张、实际记了收到几张（面板上面那一行）：expected 是那一期的额度（还没到发的时候——开卡那一年、还没开始、已经结束——是 0），
 * received 是签发日落在这一期里的券（签发日没填的按用的日子）+ 以前按张数记在这一期里的（那些是用掉了的，当然收到过）；两个日子都没填的不算进哪一期
 * @param {State} state @param {Card} card @param {Def} def @param {string} day
 * @returns {{ status: Status, expected: number, received: number, missing: number }}
 */
export function voucherPeriod(state, card, def, day) {
  const status = benefitStatus(state, card, def, day);
  const win = status.state === 'ok' ? status.win : null;
  const expected = win ? status.cap : 0;
  // 签发日没填、用的日子在这一期里的也算这一期收到的（以前按张数记、补成券的就是这样：那一笔原来就算在这一期）
  const at = (/** @type {Voucher} */ v) => (isDay(v.issued) ? v.issued : isDay(v.used) ? v.used : '');
  const issued = win ? vouchersOf(state, card.id, def.key, day).filter(v => { const d = at(v); return d && d >= win.start && d <= win.end; }).length : 0;
  const received = issued + (win ? status.used : 0);
  return { status, expected, received, missing: Math.max(0, expected - received) };
}

/**
 * 福利页、概览用的券：每一张还能用的券一行（同一项有好几张的分开）；在用的卡这一期预计会发、还没记收到的也一行（missing 张，提醒去记）。
 * 能用的券不管卡关没关都列（券有自己的到期日，关卡以后还能不能用看发卡行，自己删），但只列没隐藏、还是券的福利的；预计会发的只看在用的卡、不是 AU 副卡的。
 * 能用的按到期日（没填的放后面），预计会发的放最后
 * @param {State} state @param {string} day @returns {VoucherRow[]}
 */
export function voucherRows(state, day) {
  /** @type {VoucherRow[]} */
  const open = [], missing = [];
  for (const card of /** @type {Card[]} */ (live(state, 'cards'))) {
    // 只列还在追踪的券的福利：隐藏了的不催；福利没了（自己加的删了）、不再一张张记了的券打不开面板，也不列（记录留着，改回来就又有了）
    const defs = benefitDefs(card).filter(isVoucherDef);
    for (const v of vouchersOf(state, card.id, null, day)) {
      if (voucherState(v, day) !== 'open') continue;
      const def = defs.find(d => d.key === v.benefit);
      if (def) open.push({ card, def, voucher: v, missing: 0, status: null, daysLeft: voucherDaysLeft(v, day) });
    }
    if (card.status === 'closed' || card.au) continue;
    for (const def of benefitDefs(card)) {
      if (!isVoucherDef(def)) continue;
      const p = voucherPeriod(state, card, def, day);
      if (p.missing > 0 && p.status.state === 'ok') missing.push({ card, def, voucher: null, missing: p.missing, status: p.status, daysLeft: p.status.daysLeft });
    }
  }
  open.sort((a, b) => cmpDay(/** @type {Voucher} */ (a.voucher).expires, /** @type {Voucher} */ (b.voucher).expires) || order(day)(/** @type {Voucher} */ (a.voucher), /** @type {Voucher} */ (b.voucher)));
  return [...open, ...missing];
}
/**
 * 快到期的券（概览「快到期」、提醒）：能用的、填了到期日、within 天以内到期的（到期那天算 1 天），一张一行，按到期日
 * @param {State} state @param {string} day @param {number} [within] @returns {VoucherRow[]}
 */
export const expiringVouchers = (state, day, within = 60) => voucherRows(state, day).filter(r => r.voucher && r.daysLeft != null && r.daysLeft <= within);
