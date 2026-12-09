// @ts-check
// 银行账户的规则：可以安全关户的日子（和 Notion 的公式一样：开户 + 180 天，天数能改）、开户奖励、利率怎么写、
// 列表的分组和排序、编辑页的默认值、检查、保存，「标记为已到账」。规则见 docs/DATA_MODEL.md「accounts」「算出来的」。
// 写法和 cards.js 一样：改数据的函数直接改传进来的 state（页面在 ctx.mutate 里调），记录经过 writeRecord；「今天」由调用的地方传进来。
import { ACCOUNT_STATUS, ACCOUNT_KINDS, SAFE_DAYS, live, writeRecord, newId, normName, normalizeAccBonus } from './store.js';
import { own, isObj, str } from './util.js';
import { isDay, dayNum, addDays, diffDays, cmpDay } from './days.js';
import { fmtRate, readNumber } from './money.js';
import { accountRate, depositOf } from './deposits.js';
import { productBank } from './catalog.js';
import { showsOfficial, collator, byId, moneyIn, numIn, dayOk, checkDates, remindersError, cleanReminders, deadlineOf, paidIn, checksAfter, checkOfferExtra, cleanOfferExtra, reqHintsOff, holdInfo } from './cards.js';

export { ACCOUNT_STATUS, ACCOUNT_KINDS };

/** @typedef {import('./store.js').State} State */
/** @typedef {import('./store.js').Account} Account */
/** @typedef {import('./store.js').AccBonus} AccBonus */

// ---------- 取账户 ----------
/** 没删除的账户（数组，无序） @param {State} state @returns {Account[]} */
export const liveAccounts = state => /** @type {Account[]} */ (live(state, 'accounts'));
/** 没删除的一个账户；没有 → null @param {State} state @param {unknown} id @returns {Account | null} */
export function liveAccount(state, id) {
  const accs = state && state.data && isObj(state.data.accounts) ? state.data.accounts : {};
  const a = typeof id === 'string' && id ? own(accs, id) : null;
  return a && !a.deleted ? a : null;
}
/**
 * 名字：自己起的 → ''（页面写「未命名账户」）；设置里选了显示官方名称时，连着公开产品、没关户的写官方名称（自己起的名字在详情页另写一行）
 * @param {Account | null | undefined} acc
 */
export function accountName(acc) {
  const dep = acc && showsOfficial() && acc.status !== 'closed' ? depositOf(acc) : null;
  return dep ? dep.name : str(acc && acc.name).trim();
}
/** 连着的公开产品的官方名称；没连 → '' @param {Account | null | undefined} acc */
export const accountOfficialName = acc => { const d = depositOf(acc); return d ? d.name : ''; };

// ---------- 银行：跟随资料库 / 自己写的 ----------
/** 两个银行写法是不是同一个词（整词、大小写和标点不管） @param {string} a @param {string} b */
const sameWords = (a, b) => { const f = (/** @type {string} */ s) => ' ' + normName(s).replace(/[^\p{L}\p{N}]+/gu, ' ').trim() + ' '; return f(a).includes(f(b)) || f(b).includes(f(a)); };
/**
 * 银行那一格跟不跟资料库（连着公开产品时）：自己选了的照选的；没选过的：没写、或者写的就是那个产品的银行 / 品牌（match 里的字样）→ 跟随，写了别的 → 当成自己的
 * @param {Account | null | undefined} acc
 */
export function bankFollows(acc) {
  const dep = depositOf(acc);
  if (!dep || !acc) return false;
  const mine = str(acc.bank).trim();
  if (acc.bankMode === 'catalog') return true;
  if (acc.bankMode === 'custom') return !mine;
  return !mine || [dep.brand, dep.bank, ...dep.match].some(m => sameWords(mine, m));
}
/** 银行的字（列表、最上面）：跟随资料库 → 产品的品牌；不然自己写的 @param {Account | null | undefined} acc */
export function accountBank(acc) {
  const dep = depositOf(acc);
  return dep && bankFollows(acc) ? dep.brand : str(acc && acc.bank).trim();
}
/**
 * 账户页「银行」那一格：brand（accountBank）；bank 现在提供账户的银行（资料库的；关了的账户按关户那天，只认实际生效的换银行）；
 * recorded 开户时自己记的（跟随资料库、而且和品牌写法不一样才有）；pending 宣布了还没生效的换银行；done 生效了的
 * @param {Account} acc @param {string} day
 */
export function accountBankInfo(acc, day) {
  const dep = depositOf(acc);
  const at = acc.status === 'closed' && isDay(acc.closeDate) ? acc.closeDate : day;
  const b = dep ? productBank(dep, at) : { bank: '', pending: [], done: [] };
  const mine = str(acc.bank).trim(), brand = accountBank(acc);
  const recorded = dep && mine && bankFollows(acc) && normName(mine) !== normName(brand) ? mine : '';
  return { brand, bank: b.bank, recorded, pending: acc.status === 'closed' ? [] : b.pending, done: b.done, at };
}

// ---------- 安全关户日期（开户 + 自己设的天数） ----------
/**
 * @typedef {{ kind: 'closed' | 'safe' | 'wait' | 'unknown', date: string, days: number | null }} SafeInfo
 * kind：closed 已关户；safe 达到了自己设的持有期限（safeDays，默认 180 天：这只是自己定的规矩，银行条款可能写别的天数，页面上照这么说，
 * 不说「银行保证可以关」）；wait 还没到；unknown 没填开户日期。
 * date 哪天起可以安全关户（开户 + safeDays 天；没填开户日期是 ''）；days = date − 今天：wait 是还差几天（> 0），
 * safe 是 0 或负数（过了几天，概览用它判断「到了不到 30 天」）；closed、unknown 是 null
 */
/**
 * 能不能安全关户（和 Notion 的公式一样）：今天 ≥ 开户 + safeDays 天 → safe。2026-12-03 时 2026-09-10 开户的是 2027-03-09 起、还差 96 天
 * @param {Account} acc @param {string} day @returns {SafeInfo}
 */
export function safeInfo(acc, day) {
  const sd = Number.isInteger(acc.safeDays) && acc.safeDays >= 1 ? acc.safeDays : SAFE_DAYS;
  const date = isDay(acc.openDate) ? addDays(acc.openDate, sd) : '';
  if (acc.status === 'closed') return { kind: 'closed', date, days: null };
  if (!date || !isDay(day)) return { kind: 'unknown', date: '', days: null };
  const days = diffDays(day, date);
  return { kind: days <= 0 ? 'safe' : 'wait', date, days };
}

/**
 * 条款写的持有要求和自己设的持有期限比一下（账户页、概览用）：→ { hold: holdInfo 的结果, early: 自己设的日子比条款要求的早几天（不早 / 不知道 → 0） }；
 * 条款没写持有要求 → { hold: null, early: 0 }
 * @param {Account} acc @param {string} day
 */
export function holdVsSafe(acc, day) {
  const hold = holdInfo(normalizeAccBonus(acc && acc.bonus), str(acc && acc.openDate), day);
  const s = safeInfo(acc, day);
  const own = s.date || (isDay(acc && acc.openDate) ? addDays(acc.openDate, Number.isInteger(acc.safeDays) && acc.safeDays >= 1 ? acc.safeDays : SAFE_DAYS) : '');
  const early = hold && hold.date && own && dayNum(own) < dayNum(hold.date) ? diffDays(own, hold.date) : 0;
  return { hold, early };
}

// ---------- 开户奖励 ----------
/**
 * @typedef {{ state: 'none' | 'pending' | 'qualified' | 'done' | 'unknown', amount: number | null, req: string, months: number | null, days: number | null,
 *   by: string, byKind: 'set' | 'est' | 'ask' | '', daysLeft: number | null, payBy: string, payKind: 'set' | 'est' | '', payDays: number | null, payLeft: number | null,
 *   paid: import('./store.js').Paid, got: string, check: boolean }} BonusInfo
 * state：done 已到账；qualified 已达标待到账；pending 在等（尚未确认达标或明确未达标）；
 * unknown 写了奖励、到账没有不知道（「正常持有」不说明到账了：待确认，不当成到账，也不催）；none 没有。
 * by / byKind 达标截止（写明的 → 开户 + 几天 / 几个月，见 cards.js 的 deadlineOf）；daysLeft 今天到达标截止还有几天（过了是负数；没有 → null）；
 * pay* 只为旧数据兼容保留，不再决定状态、显示或提醒；check 到账那一项是旧版推断的、要复核
 */
/**
 * 开户奖励的样子。关掉的账户照规则算：概览只看还开着的
 * @param {Account} acc @param {string} day @returns {BonusInfo}
 */
export function bonusInfo(acc, day) {
  const b = normalizeAccBonus(acc && acc.bonus);
  const dl = deadlineOf(b, acc && acc.openDate);
  const payBy = isDay(b.payBy) ? b.payBy : dl.by && b.payDays != null ? addDays(dl.by, b.payDays) : '';
  const payKind = isDay(b.payBy) ? 'set' : payBy ? 'est' : '';
  const has = b.amount != null || b.met === 'no' || (acc && acc.status === 'pending');
  /** @type {BonusInfo['state']} */
  let state;
  if (b.paid === 'yes') state = 'done';
  else if (b.met === 'yes') state = 'qualified';
  else if (!has) state = 'none';
  else if (b.met === 'no' || b.paid === 'no' || acc.status === 'pending') state = 'pending';
  else state = 'unknown';
  return {
    state, amount: b.amount, req: b.req, months: b.months, days: b.days, by: dl.by, byKind: dl.kind,
    daysLeft: dl.by && isDay(day) ? diffDays(day, dl.by) : null, payBy, payKind: /** @type {BonusInfo['payKind']} */ (payKind), payDays: b.payDays,
    payLeft: payBy && isDay(day) ? diffDays(day, payBy) : null, paid: b.paid, got: b.got, check: Array.isArray(acc && acc.check) && acc.check.includes('paid'),
  };
}

export const BONUS_STAGES = /** @type {const} */ (['unknown', 'unmet', 'qualified', 'received']);
/** 旧版只记了没到账，不等于没达标；旧版猜的到账也仍要确认。 @param {Account} acc */
export function bonusStage(acc) {
  const b = normalizeAccBonus(acc.bonus);
  if ((acc.check || []).includes('paid')) return 'unknown';
  return b.paid === 'yes' ? 'received' : b.met === 'yes' ? 'qualified' : b.met === 'no' ? 'unmet' : 'unknown';
}
/** 编辑页和详情页用同一套映射，改回上一步时清掉后一步。 @param {string} stage */
export function bonusProgress(stage) {
  return { met: /** @type {import('./store.js').Paid} */ (stage === 'received' || stage === 'qualified' ? 'yes' : stage === 'unmet' ? 'no' : ''),
    paid: /** @type {import('./store.js').Paid} */ (stage === 'received' ? 'yes' : stage === 'qualified' || stage === 'unmet' ? 'no' : '') };
}

/** 一次保存达标、到账和日期，支持直接更正成任一步；不会更改已关户的账户状态。
 * @param {State} state @param {string} id @param {typeof BONUS_STAGES[number]} stage @param {string} day @param {number} [now] */
export function setBonusStage(state, id, stage, day, now = Date.now()) {
  if (!BONUS_STAGES.includes(stage)) return null;
  const a = liveAccount(state, id);
  if (!a) return null;
  const b = normalizeAccBonus(a.bonus), progress = bonusProgress(stage);
  const got = progress.paid === 'yes' ? b.got || (isDay(day) ? day : '') : '';
  const status = a.status === 'closed' ? 'closed' : stage === 'received' ? (a.status === 'pending' ? 'open' : a.status)
    : stage === 'unmet' || stage === 'qualified' ? 'pending' : a.status;
  return /** @type {Account} */ (writeRecord(state, 'accounts', { ...a, status, bonus: { ...b, ...progress, got }, check: (a.check || []).filter(k => k !== 'paid') }, now));
}

/** 利率：「3.50% APY」（写法照 Notion）；没有 APY 用补充说明原样（「1% Debit 返现……」）；都没有 → '' @param {Account} acc */
export function rateText(acc) {
  // 选了跟随官方利率、而且能跟随：官方参考 APY（core/deposits.js）；不然自己记的
  const r = acc ? accountRate(acc) : null;
  if (r && typeof r.value === 'number' && Number.isFinite(r.value)) return fmtRate(r.value) + ' APY';
  return str(acc && acc.rateNote).trim();
}

// ---------- 列表 ----------
/** 日期新的在前，没填的在最后 @param {string} a @param {string} b */
function newestFirst(a, b) {
  const x = isDay(a), y = isDay(b);
  if (x !== y) return x ? -1 : 1;
  return x ? dayNum(b) - dayNum(a) : 0;
}
/** @param {Account} a @param {Account} b */
const byName = (a, b) => collator.compare(accountName(a), accountName(b)) || byId(a, b);

/**
 * @typedef {{ key: string, title: string, accounts: Account[] }} AccountSection
 * 一家银行：key 是 normName(bank)（大小写、全角半角、简繁不同的写法分在一组），title 是第一个账户上写的银行；没写银行的 key、title 都是 ''，排在最后
 */
/**
 * 账户列表：pending「等待奖励」的在最上面（达标截止早的在前，没写截止的在后，再按开户早的）；open 正常持有的按银行分组
 * （银行按名字排，组里开户早的在前）；closed 已关户的（关得晚的在前，没写关户日期的按开户日期），收在最下面。删掉的不列
 * @param {State} state @returns {{ pending: Account[], open: AccountSection[], closed: Account[] }}
 */
export function accountSections(state) {
  const all = liveAccounts(state);
  const pending = all.filter(a => a.status === 'pending')
    .sort((a, b) => cmpDay(a.bonus.by, b.bonus.by) || cmpDay(a.openDate, b.openDate) || byName(a, b));
  const closed = all.filter(a => a.status === 'closed')
    .sort((a, b) => newestFirst(a.closeDate, b.closeDate) || newestFirst(a.openDate, b.openDate) || byName(a, b));
  /** @type {Map<string, Account[]>} */
  const groups = new Map();
  for (const a of all.filter(x => x.status === 'open').sort((a, b) => cmpDay(a.openDate, b.openDate) || byName(a, b))) {
    const k = normName(accountBank(a));
    if (!groups.has(k)) groups.set(k, []);
    /** @type {Account[]} */ (groups.get(k)).push(a);
  }
  const open = [...groups].map(([key, accounts]) => ({ key, title: key ? accountBank(accounts[0]) : '', accounts }));
  open.sort((a, b) => (!a.key !== !b.key ? (a.key ? -1 : 1) : collator.compare(a.title, b.title) || (a.key < b.key ? -1 : a.key > b.key ? 1 : 0)));
  return { pending, open, closed };
}

/** 各种状态各有几个（没删除的） @param {State} state @returns {{ open: number, pending: number, closed: number }} */
export function accountTotals(state) {
  const out = { open: 0, pending: 0, closed: 0 };
  for (const a of liveAccounts(state)) out[a.status] = (out[a.status] || 0) + 1;
  return out;
}

// ---------- 新建、改 ----------
/** 新账户的默认值（编辑页「添加账户」的起点）：支票账户、正常持有、安全关户 180 天。没有 id：saveAccount 新建时才给 */
export function blankAccount() {
  return {
    name: '', bank: '', ending: '', kind: /** @type {import('./store.js').AccountKind} */ ('checking'),
    status: /** @type {import('./store.js').AccountStatus} */ ('open'), openDate: '', closeDate: '',
    apy: /** @type {number | null} */ (null), apyAt: '', rateNote: '', pubApy: /** @type {number | null} */ (null), pubApyAt: '', product: '', rateFollow: false, bankMode: /** @type {'' | 'catalog' | 'custom'} */ (''),
    safeDays: SAFE_DAYS,
    bonus: /** @type {AccBonus} */ ({ amount: null, req: '', months: null, days: null, basis: '', by: '', payBy: '', payDays: null, paid: '', got: '',
      ref: '', holdMonths: null, holdDays: null, holdNote: '', perks: [] }),
    fee: '', notes: '', reminders: /** @type {import('./store.js').Reminder[]} */ ([]),
    src: null, check: /** @type {string[]} */ ([]), hintsOff: /** @type {string[]} */ ([]),
  };
}

/** 利率框：认 3.5、'3.50'、'3.50%'、'3.50% APY'；空的 → null；读不出来、不在 0–100 → NaN @param {unknown} v @returns {number | null} */
function apyIn(v) {
  if (typeof v === 'string') {
    const s = v.replace(/\s*apy\s*$/i, '');
    if (!s.trim()) return v.trim() ? NaN : null;
    const n = readNumber(s, { min: 0, max: 100 });
    return n == null ? NaN : n;
  }
  return numIn(v, { min: 0, max: 100 });
}
const SAFE_RANGE = { min: 1, max: 3650, int: true };

/**
 * @typedef {Record<string, any>} AccountInput
 * 编辑页交来的：blankAccount() 或者一个账户的样子，数字可以是输入框里的字（'3.50%'、'$300'、'180'）。
 * 认的字段：name bank bankMode ending kind status openDate closeDate apy apyAt rateNote pubApy pubApyAt product rateFollow safeDays fee notes reminders check，
 * bonus 里的 amount req months days basis by payBy payDays paid got ref holdMonths holdDays holdNote perks；id 有 = 改那个账户，没有 = 新建
 */
/**
 * 检查编辑页交来的账户：{ 字段: 文案键 }，没问题是 {}：
 *   name 'edit.err.accName'（账户名和银行至少写一个）；openDate / closeDate / bonus.by / bonus.got 'edit.err.date'；
 *   closeDate 'edit.err.accCloseBefore'（关户日期早于开户日期）；apy 'edit.err.apy'（0–100 的数）；
 *   safeDays 'edit.err.safeDays'（1–3650 的整数；空着就是 180）；bonus.amount 'edit.err.money'；reminders 'edit.err.remDate'
 * @param {AccountInput} input @returns {Record<string, string>}
 */
export function validateAccount(input) {
  const f = isObj(input) ? input : {};
  /** @type {Record<string, string>} */
  const err = {};
  if (!str(f.name).trim() && !str(f.bank).trim()) err.name = 'edit.err.accName';
  checkDates(err, f.openDate, f.closeDate, 'edit.err.accCloseBefore');
  if (Number.isNaN(apyIn(f.apy))) err.apy = 'edit.err.apy';
  if (Number.isNaN(apyIn(f.pubApy))) err.pubApy = 'edit.err.apy';
  if (!dayOk(f.apyAt)) err.apyAt = 'edit.err.date';
  if (!dayOk(f.pubApyAt)) err.pubApyAt = 'edit.err.date';
  if (Number.isNaN(numIn(f.safeDays, SAFE_RANGE))) err.safeDays = 'edit.err.safeDays';
  const b = isObj(f.bonus) ? f.bonus : {};
  if (Number.isNaN(moneyIn(b.amount))) err['bonus.amount'] = 'edit.err.money';
  if (Number.isNaN(numIn(b.months, { min: 1, max: 120, int: true }))) err['bonus.months'] = 'edit.err.months';
  if (Number.isNaN(numIn(b.days, { min: 1, max: 3650, int: true }))) err['bonus.days'] = 'edit.err.days';
  if (!dayOk(b.by)) err['bonus.by'] = 'edit.err.date';
  if (!dayOk(b.got)) err['bonus.got'] = 'edit.err.date';
  checkOfferExtra(err, b, 'bonus.');
  const r = remindersError(f.reminders);
  if (r) err.reminders = r;
  return err;
}

/** 编辑页能改的字段，整理成存的样子（已经 validate 过）。一行的字去掉首尾空格；月费、笔记原样 @param {AccountInput} f @param {Account | null} prev */
function cleanAccount(f, prev) {
  const b = isObj(f.bonus) ? f.bonus : {};
  return {
    name: str(f.name).trim(), bank: str(f.bank).trim(), ending: str(f.ending).trim(),
    kind: ACCOUNT_KINDS.includes(f.kind) ? f.kind : 'other', status: ACCOUNT_STATUS.includes(f.status) ? f.status : 'open',
    openDate: str(f.openDate).trim(), closeDate: str(f.closeDate).trim(),
    apy: apyIn(f.apy), apyAt: str(f.apyAt).trim(), rateNote: str(f.rateNote).trim(), pubApy: apyIn(f.pubApy), pubApyAt: str(f.pubApyAt).trim(),
    // 跟随官方利率要连着公开产品；能不能真的跟随由页面按资料库现在的样子算（core/deposits.js），这里只记自己的选择
    product: str(f.product).trim(), rateFollow: f.rateFollow === true && !!str(f.product).trim(),
    // 银行那一格跟不跟资料库：自己写的字留着（开户时记的），不因为跟随就清掉
    bankMode: f.bankMode === 'catalog' || f.bankMode === 'custom' ? f.bankMode : '',
    safeDays: numIn(f.safeDays, SAFE_RANGE) ?? SAFE_DAYS,
    bonus: { amount: moneyIn(b.amount), req: str(b.req).trim(),
      months: numIn(b.days, { min: 1, max: 3650, int: true }) != null ? null : numIn(b.months, { min: 1, max: 120, int: true }),
      days: numIn(b.days, { min: 1, max: 3650, int: true }), basis: b.basis === 'unclear' ? 'unclear' : '',
      by: str(b.by).trim(), payBy: str(b.payBy).trim(), payDays: numIn(b.payDays, { min: 1, max: 3650, int: true }), paid: paidIn(b), got: str(b.got).trim(),
      // 空值只在原来有这一项时才写（清空它）；原来没有的不凭空写一个空值：内容没变的保存不盖新时间，不会盖掉另一台设备同时做的修改
      ...('met' in b && (b.met === 'yes' || b.met === 'no' || (prev && 'met' in prev.bonus)) ? { met: b.met === 'yes' || b.met === 'no' ? b.met : '' } : {}),
      ...('promo' in b && (str(b.promo).trim() || (prev && 'promo' in prev.bonus)) ? { promo: str(b.promo).trim() } : {}),
      ...cleanOfferExtra(b, prev ? prev.bonus.perks : []) },
    fee: str(f.fee), notes: str(f.notes),
    reminders: cleanReminders(f.reminders, prev ? prev.reminders : []),
  };
}

/**
 * 保存编辑页的账户：没有 id 就新建（newId('a_')）；有 id 就改那个（createdAt 不变；内容和原来一样不盖新时间；原来不认识的字段照样留着）。
 * 有错（先用 validateAccount 查）、要改的账户不在了 → 什么也不改，返回 null；不然返回存好的账户
 * @param {State} state @param {AccountInput} input @param {number} [now] @returns {Account | null}
 */
export function saveAccount(state, input, now = Date.now()) {
  if (!isObj(input) || Object.keys(validateAccount(input)).length) return null;
  const id = str(input.id);
  const prev = id ? liveAccount(state, id) : null;
  if (id && !prev) return null;
  const clean = cleanAccount(input, prev);
  if (!prev) return /** @type {Account} */ (writeRecord(state, 'accounts', { id: newId('a_'), createdAt: now, ...clean, check: [], hintsOff: [] }, now));
  const check = checksAfter(input.check, prev.check || [], { paid: clean.bonus.paid !== prev.bonus.paid || clean.bonus.got !== prev.bonus.got });
  return /** @type {Account} */ (writeRecord(state, 'accounts', { ...prev, ...clean, bonus: { ...prev.bonus, ...clean.bonus }, check, hintsOff: reqHintsOff(prev, prev.bonus.req, clean.bonus.req) }, now));
}

/**
 * 记下开户奖励到账没有（和开卡奖励的 setSubPaid 一样）：'yes' 到账了（日期记成 day，原来记过的不改；「等待奖励入账」的账户顺便改成正常持有，
 * 和 Notion 里的用法一样）、'no' 还没到、'' 不知道。复核项 'paid' 一起去掉。账户不在了 → null
 * @param {State} state @param {string} id @param {import('./store.js').Paid} paid @param {string} day @param {number} [now] @returns {Account | null}
 */
export function setBonusPaid(state, id, paid, day, now = Date.now()) {
  const a = liveAccount(state, id);
  if (!a || !['yes', 'no', ''].includes(paid)) return null;
  const b = normalizeAccBonus(a.bonus);
  const got = paid === 'yes' ? b.got || (isDay(day) ? day : '') : '';
  const status = paid === 'yes' && a.status === 'pending' ? 'open' : a.status;
  return /** @type {Account} */ (writeRecord(state, 'accounts', { ...a, status, bonus: { ...b, paid, got, ...(paid === 'yes' ? { met: 'yes' } : {}) }, check: (a.check || []).filter(k => k !== 'paid') }, now));
}
/** 「标记为已到账」（今天）：setBonusPaid 的 'yes' @param {State} state @param {string} id @param {string} day @param {number} [now] */
export const markBonusDone = (state, id, day, now = Date.now()) => setBonusPaid(state, id, 'yes', day, now);
