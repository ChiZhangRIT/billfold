// @ts-check
// 数据层：state.data 下每个集合都是「id → 记录」——cards 信用卡、accounts 银行账户、usage 福利用掉的每一笔。
// 每条记录有 updatedAt（毫秒）；删除只打 deleted 标记、内容保留（「最近删除」里能恢复，也照样同步）。
// 多台设备合并时逐条比较 updatedAt 取较新的一整条；时间相同内容不同时按 canon() 排序取一份，保证每台设备结果一样。
// 记录都是新建时随机生成的 id，没有 PickNest 那种「两台设备各自建了同一条」，不需要补字段的合并。
// 设置按键合并，各键有自己的修改时间（settingsAt）。不认识的字段、集合原样保留：旧版 App 同步时不会弄丢新版的数据。细节见 docs/DATA_MODEL.md。
import { isObj, str, own, safeKey, subReqFromTerms } from './util.js';
import { toSimplified } from './hanzi.js';

/**
 * @typedef {object} Base 所有记录都有的字段
 * @property {string} id
 * @property {number} createdAt
 * @property {number} updatedAt   改动一律经过 stamp()：比上一版至少新 1 毫秒
 * @property {true} [deleted]     软删除：内容保留，照样同步
 * @property {number} [deletedAt]
 */
/** @typedef {'active' | 'spending' | 'closed'} CardStatus */
/** @typedef {'open' | 'pending' | 'closed'} AccountStatus */
/** @typedef {'checking' | 'savings' | 'cd' | 'mm' | 'brokerage' | 'other'} AccountKind */
/** @typedef {'month' | 'quarter' | 'half' | 'year' | 'cardYear' | '4y' | 'once'} Period */
/**
 * 奖励到账没有：'yes' 到账了，'no' 明确还没到（还在消费、在等入账），'' 没有记录（待确认）。
 * 「正常持卡」「已关卡」这些状态不说明到账没有，没写的一律是 ''，不当成到账
 * @typedef {'yes' | 'no' | ''} Paid
 */
/**
 * 开卡 / 开户 offer 附带的、持续一段时间的权益（首年返现翻倍、前 6 个月某类多给）：name 是什么（自己写的）；
 * months / days 开卡 / 开户后多久以内（二选一），until 写明的最后一天（写了就按它）。按自己的开卡 / 开户日期算，资料库、新客 offer 变了也不改
 * @typedef {{ key: string, name: string, months: number | null, days: number | null, until: string }} OfferPerk
 */
/**
 * @typedef {{ offer: string, req: string, terms?: string, spend: number | null, months: number | null, days: number | null, basis: '' | 'unclear', by: string,
 *   spent: number | null, paid: Paid, got: string, met?: Paid, ref: string, holdMonths: number | null, holdDays: number | null, holdNote: string, perks: OfferPerk[] }} Sub
 * 开卡奖励（申请时那一份 offer，是自己的记录：每周的资料核对不碰它，资料库、新客 offer 变了也不改）：offer 奖励（「90k Bonus Points」）；
 * req 要求（自己写的一句话，像开户奖励的要求那样）；terms 以前导入时存的条件原文（不再显示、不再写，读到了原样留着；以前的卡没有 req 时从它补，见 normalizeSub）；
 * spend 要消费多少；months / days 开卡后几个月 / 几天以内（二选一：90 天和 3 个月不一样，不互相换算）；
 * basis '' = 从开卡日期算，'unclear' = 条件里写的是批准、激活、账单日这些（不知道从哪天算：不估截止日，要自己填 by）；
 * by 明确的截止日（'' = 按开卡日期 + months / days 估算，不存）；spent 已经花了多少；paid / got 到账没有、哪天到的；
 * met 达标没有（编辑页明确选过进度的才有这个键，'' 也算选过「待确认」；以前的记录没有，不推断）；
 * ref 依据（条款的链接、日期、存在哪里，自己写的）；holdMonths / holdDays 条款写的持有要求（开卡后多久以内关卡会追回奖励，二选一），holdNote 条款的原话 / 追回条件；
 * perks offer 附带的、持续一段时间的权益
 */
/**
 * @typedef {{ key: string, name: string, value: number | null, count: number | null, period: Period, note: string, voucher?: true, goalRule?: string }} ExtraBenefit
 * 自己加的福利：value（美元）和 count（张数）二选一
 */
/** @typedef {{ key: string, date: string, text: string, done: boolean }} Reminder 提醒 */
/**
 * @typedef {{ key: string, merchant: string, requirement: string, reward: string, expires: string, from: string, url: string, note: string, received: string,
 *   source: string, limit: number | null, uses: number, enrolled: boolean, waiting: boolean, done: boolean, deleted?: boolean }} MerchantOffer
 * 自己记的商家定向优惠：条件、奖励、到账照原话存，不算成现金；enrolled 是这一项自己的登记，和旧的整项登记标记无关
 */
/**
 * @typedef {{ key: string, rule: string, start: string, cats: string[], active: 'yes' | 'pending' | 'no' }} Pick
 * 每期自己填的类别（资料库攒点规则写着 pick 的：轮换的、自选的）：rule 那条规则的 key；start 这一期的第一天（一直算到改的是选的那天）；
 * cats 这一期是哪几类；active 激活了没有（yes 已激活 / 自选的不用激活；pending 还没激活；no 这一期没激活）
 */
/** @typedef {{ start: string, end?: string, spent: number | null, full: boolean }} CapUse 上限这一期自己记的：start 那一期的第一天（账单年度另有 end：照账单填的最后一天）、spent 花了多少（不知道 → null）、full 用完了 */
/**
 * 消费达标这一期自己记的（core/goals.js）：rule 资料库规则的 key、start 那一期的第一天（open 的是自己填的起点，可以是 ''）、
 * spent 合格消费累计（没记 → null）、got 奖励已到账几次。每一期一条，key 是 gl_ 开头的随机字
 * @typedef {{ key: string, rule: string, start: string, spent: number | null, got: number }} GoalUse
 */
/** @typedef {{ key: string, rate: number | null, cats: string[], note: string }} EarnOwn 没连资料库的卡自己写的攒点规则：rate 倍数（返现是百分之几，不对 → null 不算） */
/**
 * 产品变更（升级 / 降级，同一个账户换了卡种）：date 哪天换的，from 换之前连着资料库的哪张（'' = 资料库里没有），fromName 换之前自己写的名字，note 备注。
 * 开卡日期不变；换之前记的福利照样算在原来那张卡的福利下面（core/benefits.js）
 * @typedef {{ key: string, date: string, from: string, fromName: string, note: string }} ProductChange
 */
/**
 * 从别处导入的原文：from 从哪来（'notion'），file 文件名，line 第几条，row 那一行每一列原来写的字（列名 → 字，一个字都不改）
 * @typedef {{ from: string, file: string, line: number, row: Record<string, string> }} Source
 */
/**
 * @typedef {Base & { product: string, name: string, issuer: string, bankMode: '' | 'catalog' | 'custom', ending: string, status: CardStatus, openDate: string, closeDate: string,
 *   fee: number | null, business: boolean | null, count524: boolean | null, au: boolean, auNote: string, anniv: string, boost: number | null, sub: Sub, notes: string,
 *   hidden: string[], extra: ExtraBenefit[], reminders: Reminder[], changes: ProductChange[], src: Source | null, check: string[], hintsOff: string[],
 *   opt: Record<string, boolean>, benefitSetup?: Record<string, boolean>, merchantOffers?: MerchantOffer[], picks: Pick[], caps: Record<string, CapUse>, goals: GoalUse[], earn: EarnOwn[], program: string }} Card
 * 信用卡。product：内置资料里的卡 id（'' = 资料库里没有）；issuer 自己写的发卡行（申请时记的，跟随资料库时也留着）、bankMode 那一格跟不跟资料库（BANK_MODES）；fee、business 是 null 时跟着资料库（core/cards.js 的 cardFee、isBusiness），
 * 写了数（包括 0）就是自己的，资料库改了也不变；count524 null = 按卡种算，true / false = 自己定的计不计入 5/24；auNote AU 记号后面写的字（「[AU: Mom]」的 Mom）；
 * check 要人复核的几项（旧版推断出来的：'paid' 到账、'fee' 年费跟着资料库、'link' 连着的资料库的卡，见 core/review.js）；hintsOff 笔记里找到的建议点过「忽略」的；
 * opt 只有部分持卡人才有的福利（资料库里 who 不是 all 的）自己确认过的：key → 有 / 没有（没确认的不追踪）；
 * picks 每期自己填的类别；caps 上限这一期自己记的花了多少（键是资料库规则的上限 key）；goals 消费达标每一期自己记的累计和到账（GoalUse）；earn / program 没连资料库的卡自己写的攒点规则、攒的是哪种积分
 */
/**
 * @typedef {{ amount: number | null, req: string, terms?: string, months: number | null, days: number | null, basis: '' | 'unclear', by: string,
 *   payBy: string, payDays: number | null, paid: Paid, got: string, met?: Paid, promo?: string, ref: string, holdMonths: number | null, holdDays: number | null, holdNote: string, perks: OfferPerk[] }} AccBonus
 * 开户奖励（开户时那一份 offer，自己的记录，和开卡奖励一样不跟着新的 offer 改）：amount 多少钱；req 要求（不带「要求：」这几个字，显示时再加）；
 * terms 以前导入时存的条件原文（不再显示、不再写，读到了原样留着）；months / days 开户后几个月 / 几天以内达标（basis 同开卡奖励）；by 明确的达标截止；
 * payBy / payDays 旧数据保留，不再编辑或用于提醒；paid / got 到账没有、哪天到的；met 达标没有（旧记录不推断）；promo 自己填的促销代码；
 * ref、holdMonths / holdDays / holdNote、perks 同开卡奖励（hold 是银行条款写的持有要求，和自己设的 safeDays 分开）
 */
/**
 * @typedef {Base & { name: string, bank: string, ending: string, kind: AccountKind, status: AccountStatus, openDate: string, closeDate: string,
 *   apy: number | null, apyAt: string, rateNote: string, pubApy: number | null, pubApyAt: string, product: string, rateRegion: string, rateFollow: boolean, bankMode: '' | 'catalog' | 'custom',
 *   safeDays: number, bonus: AccBonus,
 *   fee: string, notes: string, reminders: Reminder[], src: Source | null, check: string[], hintsOff: string[] }} Account
 * 银行账户。safeDays：自己设的持有期限（开户满几天再关；默认 180，不是银行的保证；条款写的在 bonus.hold*）；
 * apy 这个账户实际的利率（自己记的，apyAt 哪天确认的）；pubApy / pubApyAt 银行网站上公开的利率、哪天看到的（新开户、促销、某个余额档位的利率，
 * 不一定是这个账户的：只拿来对照，不会改 apy）；product 对应的公开存款产品（src/data/deposits.js 的 id，自己选的，'' = 没选：不凭银行名自动连）；
 * rateFollow 自己选了「跟随官方利率」（只在资料能可靠对应时才算，core/deposits.js；apy 照样留着）
 */
/**
 * @typedef {Base & { card: string, benefit: string, date: string, amount: number, note: string }} Usage
 * 福利用掉的一笔：算在哪一期按 date 算；amount 是美元（按张数的福利是张数）
 */
/**
 * @typedef {Base & { card: string, benefit: string, issued: string, expires: string, used: string, spec: string, note: string, from: string }} Voucher
 * @typedef {Base & { name: string, cat: string, note: string }} MyMerchant  自己记的商家（资料库里没有的：自己定按哪一类比较，core/merchants.js）
 * 一张券（免费房晚、同伴票、休息室通行证）：issued 签发日、expires 券上写的到期日（不按周年日推算）、used 哪天用的（'' = 还没用），
 * 日期没填是 ''、认不出的原样留着（当不知道）；spec 规格和限制（「每晚 15 万点以内」）；from 是从以前按张数记的哪一笔补来的（usage 的 id，不是补的是 ''）
 */
/**
 * @typedef {object} State
 * @property {'billfold'} app
 * @property {2} v
 * @property {{ cards: Record<string, Card>, accounts: Record<string, Account>, usage: Record<string, Usage>, vouchers: Record<string, Voucher>, merchants: Record<string, MyMerchant>, [collection: string]: Record<string, any> }} data
 * @property {Record<string, any>} settings     同步的设置（按键合并）
 * @property {Record<string, number>} settingsAt 各设置键的修改时间
 */
/** @typedef {(key: string, vars?: Record<string, any>) => string} Translate */

// merchants（自己记的商家）和 vouchers 一样是后来加的：旧版不认识，读到了原样保留、照样同步，不用升数据版本
export const COLLECTIONS = ['cards', 'accounts', 'usage', 'vouchers', 'merchants'];
/**
 * 数据的版本：本机快照、日志、同步文件、备份都写它。读的时候 1 和 2 都认（v1 的记录在下面的整理函数里逐条换成 v2 的样子）；
 * 比它大的（以后的新版写的）旧版一律不读、不改（fileProblem 的 'newer'）。
 * v2：奖励到账从 done（是 / 否）换成 paid（到了 / 没到 / 待确认），旧版 App 读了会把「待确认」当成「没到」改回去，所以升了版本：
 * 旧版读到 v2 的同步文件就停下来（不合并、不上传），本机快照读不出来时进恢复页，都不会写坏
 */
export const DATA_V = 2;
// 状态、类型认不出的取值按默认值读（下面的整理函数），改过以后会照默认值写回去。
// 以后要加新的取值：用新字段表达，或者同时升 v（旧版会拒绝读、不会改坏），不要直接往这几个字段里塞新值
/** @type {CardStatus[]} */
export const CARD_STATUS = ['active', 'spending', 'closed'];
/** @type {AccountStatus[]} */
export const ACCOUNT_STATUS = ['open', 'pending', 'closed'];
/** @type {AccountKind[]} */
export const ACCOUNT_KINDS = ['checking', 'savings', 'cd', 'mm', 'brokerage', 'other'];
/** 福利多久重置（规则在 core/periods.js；放在这里是因为整理自己加的福利要用，periods.js 再导出它） @type {Period[]} */
export const PERIODS = ['month', 'quarter', 'half', 'year', 'cardYear', '4y', 'once'];
/** 开户多少天以后关户不会被收回奖励：Notion 里的公式是 180 天 */
export const SAFE_DAYS = 180;
export const DEFAULT_SETTINGS = Object.freeze({});
/** 发卡行 / 银行那一格跟不跟资料库：catalog 跟随资料库、custom 用自己写的；'' 没选过（以前的记录：写的就是资料库那一家、或者没写 → 跟随，写了别的 → 当成自己的） */
export const BANK_MODES = Object.freeze(['catalog', 'custom']);

/** @param {any[]} states */
const collectionsOf = (...states) => [...new Set([...COLLECTIONS, ...states.flatMap(s => Object.keys((s && isObj(s.data) && s.data) || {}))])].filter(safeKey);

/** @returns {State} */
export function blankState() {
  return { app: 'billfold', v: DATA_V, data: { cards: {}, accounts: {}, usage: {}, vouchers: {}, merchants: {} }, settings: { ...DEFAULT_SETTINGS }, settingsAt: {} };
}

/** 和键的顺序无关的序列化：判断两份数据是否一样，以及打平时决定取哪一份 @param {any} v @returns {string} */
export function canon(v) {
  if (Array.isArray(v)) return '[' + v.map(canon).join(',') + ']';
  if (v && typeof v === 'object') {
    return '{' + Object.keys(v).filter(k => v[k] !== undefined).sort().map(k => JSON.stringify(k) + ':' + canon(v[k])).join(',') + '}';
  }
  return JSON.stringify(v === undefined ? null : v);
}

// ---------- 整理一条记录：修得好的修好，用户写的文字一个字都不改 ----------
const DANGER = new Set(['__proto__', 'constructor', 'prototype']);
/**
 * 复制自有字段，去掉 __proto__ 之类：JSON.parse 会把 "__proto__" 当成普通的键，再赋值给别的对象就成了改原型
 * @param {Record<string, any>} o
 * @returns {Record<string, any>}
 */
export function copySafe(o) {
  /** @type {Record<string, any>} */
  const out = {};
  for (const k of Object.keys(o)) if (!DANGER.has(k)) out[k] = o[k];
  return out;
}
/** 数字或能读成数字的字符串 → 数字；别的 → null @param {unknown} v @returns {number | null} */
export const numOrNull = v => (typeof v === 'number' && Number.isFinite(v) ? v : typeof v === 'string' && v.trim() && Number.isFinite(Number(v)) ? Number(v) : null);
/** 毫秒时刻：不是非负数就当 0 @param {unknown} v */
const time = v => { const n = numOrNull(v); return n != null && n >= 0 ? n : 0; };
/** 美元数：非负、最多两位小数（再多是假的精确，也免得 0.1 + 0.2 这种零头显示出来）；不是 → null @param {unknown} v */
export const usdOrNull = v => { const n = numOrNull(v); return n != null && n >= 0 ? Math.round(n * 100) / 100 : null; };
/** 非负整数（几个月）；不是 → null @param {unknown} v */
const intOrNull = v => { const n = numOrNull(v); return n != null && n >= 0 ? Math.round(n) : null; };
/** 'MM-DD'（周年日）：月日对得上才收（02-29 收：闰年那天开的卡），不然 '' @param {unknown} v */
function mmdd(v) {
  const m = /^(\d{2})-(\d{2})$/.exec(str(v));
  if (!m) return '';
  const mo = +m[1], d = +m[2];
  return mo >= 1 && mo <= 12 && d >= 1 && d <= [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][mo - 1] ? m[0] : '';
}

/**
 * 所有记录共同的字段。createdAt 只在缺了 / 坏了时补成 updatedAt
 * @param {Record<string, any>} rec
 * @param {string} id
 */
function base(rec, id) {
  const r = copySafe(rec);
  r.id = id;
  r.updatedAt = time(rec.updatedAt);
  const c = numOrNull(rec.createdAt);
  r.createdAt = c != null && c >= 0 ? c : r.updatedAt;
  if (r.deleted) { r.deleted = true; r.deletedAt = time(rec.deletedAt) || r.updatedAt; }
  else { delete r.deleted; delete r.deletedAt; }
  return r;
}

/**
 * 数组里的小对象（自己加的福利、提醒）：不是对象的扔掉；key 缺了、坏了、重了时按位置补一个（前缀 + 第几个，被占了再加后缀）。
 * 要每台设备算得一样，不能用随机的：不然同一份数据在两台设备上整理出来不一样，同步时来回改。里面不认识的字段原样留着
 * @param {unknown} arr @param {string} prefix @param {(x: Record<string, any>) => Record<string, any>} fix
 */
function keyed(arr, prefix, fix) {
  const src = (Array.isArray(arr) ? arr : []).filter(isObj);
  const seen = new Set();
  const taken = new Set(src.map(x => x.key).filter(k => safeKey(k)));
  return src.map((x, i) => {
    let key = safeKey(x.key) && !seen.has(x.key) ? x.key : null;
    if (!key) {
      key = prefix + i;
      for (let n = 1; seen.has(key) || taken.has(key); n++) key = prefix + i + '_' + n;
    }
    seen.add(key);
    return { ...fix(copySafe(x)), key };
  });
}
/** @param {unknown} v @returns {Reminder[]} */
export const normalizeReminders = v => /** @type {Reminder[]} */ (keyed(v, 'r_', x => ({ ...x, date: str(x.date), text: str(x.text), done: x.done === true })));
/** 产品变更：日期认不出的原样留着（显示时照写），from 是资料库的 id 或 '' @param {unknown} v @returns {ProductChange[]} */
export const normalizeChanges = v => /** @type {ProductChange[]} */ (keyed(v, 'pc_', x => ({ ...x, date: str(x.date), from: str(x.from), fromName: str(x.fromName), note: str(x.note) })));
/** 自己加的福利：value 和 count 二选一（都给了留 value）；period 认不出的按 year @param {unknown} v @returns {ExtraBenefit[]} */
export function normalizeExtra(v) {
  return /** @type {ExtraBenefit[]} */ (keyed(v, 'x_', x => {
    const value = usdOrNull(x.value), count = value == null ? intOrNull(x.count) : null;
    const n = count != null && count > 0 ? count : null;
    // voucher（一张张记的券）只在按张数、是 true 时留着；不是的不写这个字段（旧数据整理出来和原来一样）
    const { voucher, ...rest } = x;
    return { ...rest, name: str(x.name), value, count: n, period: PERIODS.includes(x.period) ? x.period : 'year', note: str(x.note), ...(n != null && voucher === true ? { voucher: true } : {}) };
  }));
}
/** 私人商家优惠：条件与奖励保留原话，不解析成现金额度；未知字段和软删除标记保留。 @param {unknown} v @returns {MerchantOffer[]} */
export const normalizeMerchantOffers = v => /** @type {MerchantOffer[]} */ (keyed(v, 'mo_', x => ({...x,
  merchant: str(x.merchant), requirement: str(x.requirement), reward: str(x.reward), expires: str(x.expires), from: str(x.from),
  url: str(x.url), note: str(x.note), received: str(x.received), source: str(x.source) || 'other',
  limit: typeof x.limit === 'number' && Number.isSafeInteger(x.limit) && x.limit > 0 ? x.limit : null,
  uses: typeof x.uses === 'number' && Number.isSafeInteger(x.uses) && x.uses >= 0 ? x.uses : 0,
  enrolled: x.enrolled === true, waiting: x.waiting === true, done: x.done === true,
})));
/** @param {unknown} v @returns {Paid} */
const paidOf = v => (v === 'yes' || v === 'no' ? v : '');
/** 天数、月数：1 以上的整数；不是 → null @param {unknown} v */
const posInt = v => { const n = intOrNull(v); return n != null && n > 0 ? n : null; };
/** 去重、排好的一串键（hidden、check、hintsOff） @param {unknown} v */
const keyList = v => [...new Set((Array.isArray(v) ? v : []).filter(k => safeKey(k)))].sort();
/** offer 附带的权益：months、days 只留一个（都写了留 days） @param {unknown} v @returns {OfferPerk[]} */
export const normalizePerks = v => /** @type {OfferPerk[]} */ (keyed(v, 'op_', x => {
  const days = posInt(x.days), months = days == null ? posInt(x.months) : null;
  return { ...x, name: str(x.name), months, days, until: str(x.until) };
}));
/**
 * 开卡、开户奖励都有的：依据、条款写的持有要求（months、days 只留一个）、附带的权益
 * @param {Record<string, any>} b
 */
function offerExtra(b) {
  const holdDays = posInt(b.holdDays), holdMonths = holdDays == null ? posInt(b.holdMonths) : null;
  return { ref: str(b.ref), holdMonths, holdDays, holdNote: str(b.holdNote), perks: normalizePerks(b.perks) };
}
/**
 * 开卡奖励。v1 存的是 done（到账了 / 没有）：v1 的 Notion 导入在没有「到账」那一列时按状态猜（正常持卡、已关卡当到账了），
 * 所以 done 是 true 又没有到账日期的多半是猜的——换成 paid 'yes'，另外交给 v1 那一层记进 check（复核）；done 是 false 的、写了奖励的是 'no'。
 * months、days 只留一个（都写了留 days：天数是条款里的原话，月数多半是换算出来的）
 * @param {unknown} v @returns {Sub}
 */
export function normalizeSub(v) {
  const s = isObj(v) ? copySafe(v) : {};
  const legacy = !('paid' in s);
  const offer = str(s.offer), spend = usdOrNull(s.spend);
  const days = posInt(s.days), months = days == null ? intOrNull(s.months) : null;
  const paid = legacy ? (s.done === true ? 'yes' : offer.trim() || spend != null ? 'no' : '') : paidOf(s.paid);
  // 以前的卡（这一版以前）没有 req：原文里能明确拿出来的补上（每台设备算得一样，不盖新时间）；拿不准的留给「需要复核」（core/review.js 的 'req'）。
  // 有 req 这个键的（空的也算：自己清掉的）不再补
  const req = 'req' in s ? str(s.req) : (lr => (lr.sure ? lr.req : ''))(subReqFromTerms(offer, s.terms));
  const out = { ...s, offer, req, spend, months, days, basis: s.basis === 'unclear' ? 'unclear' : '', by: str(s.by), spent: usdOrNull(s.spent), paid, got: str(s.got), ...offerExtra(s) };
  // 和开户奖励一样：没有这个键的旧记录不补，读的时候也不猜达标没有
  if ('met' in s) out.met = paidOf(s.met);
  // 自己说了「无开卡奖励」（core/cards.js 的 clearSub）：只认 true
  if (s.none === true) out.none = true; else delete out.none;
  delete out.done;
  return /** @type {Sub} */ (out);
}
/** 开户奖励（v1 的 done 和开卡奖励一样换成 paid） @param {unknown} v @returns {AccBonus} */
export function normalizeAccBonus(v) {
  const b = isObj(v) ? copySafe(v) : {};
  const legacy = !('paid' in b);
  const amount = usdOrNull(b.amount), req = str(b.req);
  const days = posInt(b.days), months = days == null ? intOrNull(b.months) : null;
  const paid = legacy ? (b.done === true ? 'yes' : amount != null || req.trim() ? 'no' : '') : paidOf(b.paid);
  const out = { ...b, amount, req, months, days, basis: b.basis === 'unclear' ? 'unclear' : '', by: str(b.by),
    payBy: str(b.payBy), payDays: posInt(b.payDays), paid, got: str(b.got), ...offerExtra(b) };
  // 旧记录只知道到账没有，不能据此猜成「未达标」。新字段仍可由旧 v2 原样保留、同步。
  if ('met' in b) out.met = paidOf(b.met);
  if ('promo' in b) out.promo = str(b.promo);
  // 自己说了「无开户奖励」（core/accounts.js 的 clearBonus）：只认 true
  if (b.none === true) out.none = true; else delete out.none;
  delete out.done;
  return /** @type {AccBonus} */ (out);
}
/** 导入的原文：row 里只留字符串（列名 → 字）；不是对象 → null @param {unknown} v @returns {Source | null} */
function normalizeSrc(v) {
  if (!isObj(v)) return null;
  const s = copySafe(v);
  /** @type {Record<string, string>} */
  const row = {};
  if (isObj(s.row)) for (const [k, x] of Object.entries(s.row)) if (!DANGER.has(k)) row[k] = str(x);
  const line = intOrNull(s.line);
  return /** @type {Source} */ ({ ...s, from: str(s.from), file: str(s.file), line: line || 0, row });
}
/**
 * v1 的记录在换成 v2 时要复核的几项（每台设备算得一样，不盖新时间：只看这条记录自己）：
 * 'paid' 到账了却没有到账日期（v1 的导入按状态猜的）；卡还有 'fee' 连着资料库、年费空着（v1 的导入把「和资料库一样」的年费存成了跟着资料库）、
 * 'link' 连着资料库又写着自己的名字（v1 的认卡太宽松：名字里的词对上就连，core/review.js 拿新的认卡规则再看一遍，对得上的不提）
 * @param {Record<string, any>} rec 原来的记录 @param {'card' | 'account'} kind
 */
function legacyChecks(rec, kind) {
  const b = isObj(kind === 'card' ? rec.sub : rec.bonus) ? (kind === 'card' ? rec.sub : rec.bonus) : {};
  const out = [];
  if (b.done === true && !/^\d{4}-\d{2}-\d{2}$/.test(str(b.got))) out.push('paid');
  if (kind === 'card' && str(rec.product) && rec.au !== true && usdOrNull(rec.fee) == null) out.push('fee');
  if (kind === 'card' && str(rec.product) && str(rec.name).trim()) out.push('link');
  return out;
}
/** 只有部分持卡人才有的福利，自己确认过有没有的（福利的 key → true 有 / false 没有）；坏的键、不是真假的值扔掉 @param {unknown} v @returns {Record<string, boolean>} */
function optMap(v) {
  /** @type {Record<string, boolean>} */
  const out = {};
  if (isObj(v)) for (const k of Object.keys(v).sort()) if (safeKey(k) && (v[k] === true || v[k] === false)) out[k] = v[k];
  return out;
}
/** 一串类别键：去重，保持原来的顺序（用户选的顺序），坏的键扔掉 @param {unknown} v @returns {string[]} */
const catList = v => [...new Set((Array.isArray(v) ? v : []).filter(k => typeof k === 'string' && safeKey(k)))];
const PICK_ACTIVE = ['yes', 'pending', 'no'];
/** @param {unknown} v @returns {Pick[]} */
const normalizePicks = v => /** @type {Pick[]} */ (keyed(v, 'pk_', x => ({ ...x, rule: str(x.rule), start: str(x.start), cats: catList(x.cats), active: PICK_ACTIVE.includes(x.active) ? x.active : 'yes' })));
/** 上限这一期花了多少：键排好，坏的键扔掉 @param {unknown} v @returns {Record<string, CapUse>} */
function capMap(v) {
  /** @type {Record<string, CapUse>} */
  const out = {};
  // end 只有账单年度这种用户自己填起止的才有（别的期按 start 认是哪一期）
  if (isObj(v)) for (const k of Object.keys(v).sort()) if (safeKey(k) && isObj(v[k])) out[k] = { ...copySafe(v[k]), start: str(v[k].start), ...('end' in v[k] ? { end: str(v[k].end) } : {}), spent: usdOrNull(v[k].spent), full: v[k].full === true };
  return out;
}
/** 消费达标自己记的：累计不是 0 以上的数 → null，到账次数不是 0 以上的整数 → 0；别的字段原样留着 @param {unknown} v @returns {GoalUse[]} */
const normalizeGoals = v => /** @type {GoalUse[]} */ (keyed(v, 'gl_', x => {
  const got = intOrNull(x.got);
  return { ...x, rule: str(x.rule), start: str(x.start), spent: usdOrNull(x.spent), got: got != null ? got : 0 };
}));
/** 自己写的攒点规则：倍数不是 0–100 的正数 → null（不算，但不丢） @param {unknown} v @returns {EarnOwn[]} */
const normalizeEarnOwn = v => /** @type {EarnOwn[]} */ (keyed(v, 'er_', x => {
  const r = numOrNull(x.rate);
  return { ...x, rate: r != null && r > 0 && r <= 100 ? Math.round(r * 100) / 100 : null, cats: catList(x.cats), note: str(x.note) };
}));
/** 这条是不是 v1 的（奖励里还没有 paid）：只有这时候补复核的几项 @param {Record<string, any>} rec @param {'sub' | 'bonus'} k */
const isLegacy = (rec, k) => !(isObj(rec[k]) && 'paid' in rec[k]);

/**
 * 信用卡。日期认不出的（不是 'YYYY-MM-DD'）原样留着：算的时候当不知道，不改用户的数据；product 认不出的（新版资料库才有的卡）也原样留着
 * @param {Record<string, any>} rec @param {string} [id] @returns {Card}
 */
export function normalizeCard(rec, id = rec && rec.id) {
  const r = base(rec, /** @type {string} */ (id));
  const legacy = isLegacy(rec, 'sub');
  r.product = str(r.product);
  r.name = str(r.name);
  r.issuer = str(r.issuer);
  r.bankMode = BANK_MODES.includes(r.bankMode) ? r.bankMode : '';
  r.ending = str(r.ending);
  r.status = CARD_STATUS.includes(r.status) ? r.status : 'active';
  r.openDate = str(r.openDate);
  r.closeDate = str(r.closeDate);
  r.fee = usdOrNull(r.fee);
  r.business = r.business === true ? true : r.business === false ? false : null;
  r.count524 = r.count524 === true ? true : r.count524 === false ? false : null;
  r.au = r.au === true;
  r.auNote = str(r.auNote);
  r.anniv = mmdd(r.anniv);
  const b = numOrNull(r.boost);
  r.boost = b != null && b > 0 && b <= 1000 ? Math.round(b * 100) / 100 : null;
  r.sub = normalizeSub(r.sub);
  r.notes = str(r.notes);
  r.hidden = keyList(r.hidden);
  r.extra = normalizeExtra(r.extra);
  r.reminders = normalizeReminders(r.reminders);
  r.changes = normalizeChanges(r.changes);
  r.src = normalizeSrc(r.src);
  r.check = keyList(legacy ? [...(Array.isArray(r.check) ? r.check : []), ...legacyChecks(rec, 'card')] : r.check);
  r.hintsOff = keyList(r.hintsOff);
  r.opt = optMap(r.opt);
  if ('benefitSetup' in r) r.benefitSetup = optMap(r.benefitSetup);
  if ('merchantOffers' in r) r.merchantOffers = normalizeMerchantOffers(r.merchantOffers);
  r.picks = normalizePicks(r.picks);
  r.caps = capMap(r.caps);
  r.goals = normalizeGoals(r.goals);
  r.earn = normalizeEarnOwn(r.earn);
  r.program = str(r.program);
  return /** @type {Card} */ (r);
}

/** 银行账户 @param {Record<string, any>} rec @param {string} [id] @returns {Account} */
export function normalizeAccount(rec, id = rec && rec.id) {
  const r = base(rec, /** @type {string} */ (id));
  const legacy = isLegacy(rec, 'bonus');
  r.name = str(r.name);
  r.bank = str(r.bank);
  r.ending = str(r.ending);
  r.kind = ACCOUNT_KINDS.includes(r.kind) ? r.kind : 'other';
  r.status = ACCOUNT_STATUS.includes(r.status) ? r.status : 'open';
  r.openDate = str(r.openDate);
  r.closeDate = str(r.closeDate);
  const apy = numOrNull(r.apy);
  r.apy = apy != null && apy >= 0 && apy <= 100 ? Math.round(apy * 10000) / 10000 : null;
  r.apyAt = str(r.apyAt);
  r.rateNote = str(r.rateNote);
  const pub = numOrNull(r.pubApy);
  r.pubApy = pub != null && pub >= 0 && pub <= 100 ? Math.round(pub * 10000) / 10000 : null;
  r.pubApyAt = str(r.pubApyAt);
  r.product = str(r.product);
  r.rateFollow = r.rateFollow === true;
  r.rateRegion = str(r.rateRegion);
  r.bankMode = BANK_MODES.includes(r.bankMode) ? r.bankMode : '';
  const sd = numOrNull(r.safeDays);
  r.safeDays = sd != null && sd >= 1 && sd <= 3650 ? Math.round(sd) : SAFE_DAYS;
  r.bonus = normalizeAccBonus(r.bonus);
  r.fee = str(r.fee);
  r.notes = str(r.notes);
  r.reminders = normalizeReminders(r.reminders);
  r.src = normalizeSrc(r.src);
  r.check = keyList(legacy ? [...(Array.isArray(r.check) ? r.check : []), ...legacyChecks(rec, 'account')] : r.check);
  r.hintsOff = keyList(r.hintsOff);
  return /** @type {Account} */ (r);
}

/** 福利用掉的一笔：amount 不是正数的当 0（这一笔不算钱，但不丢：页面能看到、能删） @param {Record<string, any>} rec @param {string} [id] @returns {Usage} */
export function normalizeUsage(rec, id = rec && rec.id) {
  const r = base(rec, /** @type {string} */ (id));
  r.card = str(r.card);
  r.benefit = str(r.benefit);
  r.date = str(r.date);
  const a = usdOrNull(r.amount);
  r.amount = a != null && a > 0 ? a : 0;
  r.note = str(r.note);
  return /** @type {Usage} */ (r);
}

/** 一张券：几个日期、规格、备注都是字（认不出的日子原样留着） @param {Record<string, any>} rec @param {string} [id] @returns {Voucher} */
export function normalizeVoucher(rec, id = rec && rec.id) {
  const r = base(rec, /** @type {string} */ (id));
  for (const k of ['card', 'benefit', 'issued', 'expires', 'used', 'spec', 'note', 'from']) r[k] = str(r[k]);
  return /** @type {Voucher} */ (r);
}

/**
 * 自己记的商家：名字、按哪一类比较（类别的键；认不认得由 core/merchants.js 看资料库）、备注
 * @param {Record<string, any>} rec @param {string} [id] @returns {MyMerchant}
 */
export function normalizeMyMerchant(rec, id = rec && rec.id) {
  const r = base(rec, /** @type {string} */ (id));
  for (const k of ['name', 'cat', 'note']) r[k] = str(r[k]);
  return /** @type {MyMerchant} */ (r);
}

/** @type {Record<string, (rec: Record<string, any>, id?: string) => any>} */
const NORMALIZERS = { cards: normalizeCard, accounts: normalizeAccount, usage: normalizeUsage, vouchers: normalizeVoucher, merchants: normalizeMyMerchant };

/**
 * 按集合整理一条记录。不认识的集合（新版才有的）只修 id 和 updatedAt，别的原样保留
 * @param {string} collection
 * @param {Record<string, any>} rec
 * @param {string} [id]
 */
export function normalizeRecord(collection, rec, id = rec && rec.id) {
  const fn = own(NORMALIZERS, collection);
  return fn ? fn(rec, id) : { ...copySafe(rec), id, updatedAt: time(rec.updatedAt) };
}

/** 设置补齐默认值；不认识的键原样保留 @param {unknown} src */
function normSettings(src) {
  /** @type {Record<string, any>} */
  const s = { ...DEFAULT_SETTINGS };
  if (isObj(src)) for (const [k, v] of Object.entries(src)) if (safeKey(k)) s[k] = v;
  return s;
}

/**
 * 读入本地、云端或备份里的数据时的整理：丢掉不是对象的记录和危险的键，补齐字段
 * @param {any} s
 * @returns {State}
 */
export function normalizeState(s) {
  const out = blankState();
  if (!isObj(s)) return out;
  const data = isObj(s.data) ? s.data : {};
  for (const c of collectionsOf(s)) {
    const src = own(data, c);
    if (src !== undefined && !isObj(src)) continue;
    // 集合名可能是 toString、hasOwnProperty 这种原型上就有的名字：只认自有的，不然会把记录写到内置函数上
    out.data[c] = own(out.data, c) || {};
    for (const [id, rec] of Object.entries(src || {})) {
      if (!isObj(rec) || !safeKey(id)) continue;
      out.data[c][id] = normalizeRecord(c, rec, id);
    }
  }
  out.settings = normSettings(s.settings);
  if (isObj(s.settingsAt)) for (const [k, t] of Object.entries(s.settingsAt)) if (safeKey(k) && Number(t) > 0) out.settingsAt[k] = Number(t);
  return out;
}

/**
 * 一个数据文件的外壳对不对：{ app, v, state: { data… } }——同步仓库里的 billfold.json、备份、出错时下载的原始数据都是这个形状。
 * 不是这个 App 的（或者根本读不出来）→ 'notApp'；以后的新版 App 写的（v 比 DATA_V 大：这一版读了会改坏）→ 'newer'；
 * 缺了 state、版本号不对 → 'bad'；能读 → null（v1 的也能读：记录由 normalizeState 换成 v2 的样子）
 * @param {any} d @param {string} [app]
 */
export function fileProblem(d, app = 'billfold') {
  if (!isObj(d) || d.app !== app) return 'notApp';
  if (Number(d.v) > DATA_V || (isObj(d.state) && Number(d.state.v) > DATA_V)) return 'newer';
  const okV = (/** @type {unknown} */ v) => v === 1 || v === DATA_V;
  if (!okV(d.v) || !isObj(d.state) || (d.state.app !== undefined && d.state.app !== app) || (d.state.v !== undefined && !okV(d.state.v))) return 'bad';
  if (d.state.data !== undefined && !isObj(d.state.data)) return 'bad';
  return null;
}

/** 同一条记录的两份取哪份：新的；一样新就按内容排，每台设备选的都一样 @param {any} a @param {any} b */
export function pick(a, b) {
  if (!a) return b;
  if (!b) return a;
  if ((b.updatedAt || 0) !== (a.updatedAt || 0)) return (b.updatedAt || 0) > (a.updatedAt || 0) ? b : a;
  return canon(b) > canon(a) ? b : a;
}

/**
 * 同一条记录的两份合并成一份（顺序无关）：整条取较新的。集合名留着当参数：以后某个集合要特别的合并规则时在这里分
 * @param {string} c @param {any} a @param {any} b
 */
// eslint-disable-next-line no-unused-vars
export function mergeRecord(c, a, b) {
  return pick(a, b);
}

/**
 * 两份数据逐条合并（顺序无关：merge(a,b) 和 merge(b,a) 结果一样）
 * @param {any} a
 * @param {any} b
 * @returns {State}
 */
export function mergeStates(a, b) {
  const out = blankState();
  const da = (a && isObj(a.data) && a.data) || {}, db = (b && isObj(b.data) && b.data) || {};
  for (const c of collectionsOf(a, b)) {
    out.data[c] = own(out.data, c) || {};
    const ids = new Set([...Object.keys(own(da, c) || {}), ...Object.keys(own(db, c) || {})]);
    for (const id of ids) if (safeKey(id)) out.data[c][id] = mergeRecord(c, own(own(da, c), id), own(own(db, c), id));
  }
  const sa = (a && a.settings) || {}, sb = (b && b.settings) || {}, ta0 = (a && a.settingsAt) || {}, tb0 = (b && b.settingsAt) || {};
  /** @type {Record<string, any>} */
  const settings = {};
  const keys = new Set([...Object.keys(sa), ...Object.keys(sb), ...Object.keys(ta0), ...Object.keys(tb0)]);
  for (const k of keys) {
    if (!safeKey(k)) continue;
    const ta = own(ta0, k) || 0, tb = own(tb0, k) || 0;
    const from = tb > ta ? sb : ta > tb ? sa : (canon(own(sb, k)) > canon(own(sa, k)) ? sb : sa);
    if (own(from, k) !== undefined) settings[k] = own(from, k);
    if (ta || tb) out.settingsAt[k] = Math.max(ta, tb);
  }
  out.settings = normSettings(settings);
  return out;
}

/**
 * 新的或改过的记录：盖上修改时间（比旧的至少新 1 毫秒，同一毫秒改两次也分得出先后）
 * @template {Record<string, any>} T
 * @param {T} rec
 * @param {{ updatedAt?: number } | null | undefined} prev
 * @param {number} [now]
 * @returns {T & { updatedAt: number }}
 */
export function stamp(rec, prev, now = Date.now()) {
  return { ...rec, updatedAt: Math.max(now, ((prev && prev.updatedAt) || 0) + 1) };
}
/**
 * 盖修改时间。state.js 的写入、撤销都走这里（集合名留着：以后某个集合要多记一个时间时在这里加，PickNest 的 items 就是这样）
 * @param {string} collection @param {Record<string, any>} rec @param {any} prev @param {number} [now]
 */
// eslint-disable-next-line no-unused-vars
export function stampRecord(collection, rec, prev, now = Date.now()) {
  return stamp(rec, prev, now);
}

/**
 * core 里的操作函数（都在 ctx.mutate 里调用）写一条记录：整理字段；内容和原来一样就不动（不盖新时间），变了才 stamp。返回存好的记录。
 * 新建时 createdAt 用 now；改的时候保留原来的（{ ...旧的, ...改动 }）
 * @param {State} state @param {string} collection @param {Record<string, any>} rec 整条记录
 * @param {number} [now]
 */
export function writeRecord(state, collection, rec, now = Date.now()) {
  const id = rec.id;
  if (!safeKey(collection) || !safeKey(id)) throw new Error('bad-id');
  if (!isObj(own(state.data, collection))) state.data[collection] = {};
  const col = state.data[collection];
  const prev = own(col, id);
  const next = normalizeRecord(collection, { createdAt: now, ...rec, id, updatedAt: prev ? prev.updatedAt : now }, id);
  if (prev && canon(next) === canon(prev)) return prev;
  return (col[id] = normalizeRecord(collection, stampRecord(collection, next, prev, now), id));
}

/** 软删除：内容保留，照样同步，在「最近删除」里能恢复 @param {any} rec @param {number} [now] */
export function deletedRecord(rec, now = Date.now()) {
  return rec && !rec.deleted ? stamp({ ...rec, deleted: true, deletedAt: now }, rec, now) : null;
}

/** 恢复：去掉删除标记，修改时间晚于删除（别的设备上旧的删除不会再盖过来） @param {any} rec @param {number} [now] */
export function restoredRecord(rec, now = Date.now()) {
  if (!rec || !rec.deleted) return null;
  const { deleted, deletedAt, ...r } = rec;
  return stamp(r, rec, now);
}

/** 生成记录 id：前缀 + 时间 + 随机，几台设备同时新建也不会撞 @param {string} prefix */
export function newId(prefix) {
  const rnd = (globalThis.crypto && crypto.getRandomValues) ? [...crypto.getRandomValues(new Uint8Array(6))].map(b => b.toString(36).padStart(2, '0')).join('') : Math.random().toString(36).slice(2, 12);
  return prefix + Date.now().toString(36) + rnd;
}

/**
 * 改一项设置（直接改 state），修改时间比旧的至少新 1 毫秒。返回是否真的变了
 * @param {State} state @param {string} key @param {any} value @param {number} [now]
 */
export function setSetting(state, key, value, now = Date.now()) {
  if (!safeKey(key) || canon(state.settings[key]) === canon(value)) return false;
  if (value === undefined) delete state.settings[key]; else state.settings[key] = value;
  state.settingsAt[key] = Math.max(now, (state.settingsAt[key] || 0) + 1);
  return true;
}

/**
 * 补预置记录：钱夹没有预置的卡和账户（全是自己的），这里什么也不做。留着这个函数：state.js、sync.js 在加载、合并以后都调它（照 PickNest）
 * @param {State} state
 */
export function ensureSeeds(state) {
  return state;
}

// ---------- 名字 ----------
/**
 * 比较名字用：NFKC（全角字母数字、全角空格变半角）→ 去首尾空格 → 连续空白合成一个 → 小写 → 繁体折成简体。
 * 只用来比较、分组、搜索，不改用户写的名字
 * @param {unknown} s
 */
export function normName(s) {
  return toSimplified(str(s).normalize('NFKC').trim().replace(/\s+/g, ' ').toLowerCase());
}

const B36 = '0123456789abcdefghijklmnopqrstuvwxyz';
/**
 * FNV-1a 64 位（按 UTF-8 字节），结果写成 base36（银行小方块的颜色按名字算，每台设备一样）
 * @param {string} s
 */
export function hash64(s) {
  let hi = 0xcbf29ce4, lo = 0x84222325;
  for (const b of new TextEncoder().encode(str(s))) {
    lo = (lo ^ b) >>> 0;
    const p = lo * 0x1b3;
    hi = (Math.imul(hi, 0x1b3) + Math.floor(p / 0x100000000) + (lo << 8)) >>> 0;
    lo = p >>> 0;
  }
  let parts = [hi >>> 16, hi & 0xffff, lo >>> 16, lo & 0xffff], out = '';
  while (parts.some(x => x)) {
    let rem = 0;
    parts = parts.map(x => { const cur = rem * 0x10000 + x; rem = cur % 36; return Math.floor(cur / 36); });
    out = B36[rem] + out;
  }
  return out || '0';
}

/** 一个集合里没删除的记录（数组，无序） @param {State} state @param {string} collection */
export const live = (state, collection) => Object.values((state && state.data && state.data[collection]) || {}).filter(r => r && !r.deleted);
