// @ts-check
// 银行账户的规则：关户提醒（自设持有期：和 Notion 的公式一样，开户 + 180 天，天数能改；条款写的持有要求另算）、开户奖励、利率怎么写、
// 列表的分组和排序、编辑页的默认值、检查、保存，「标记为已到账」。规则见 docs/DATA_MODEL.md「accounts」「算出来的」。
// 写法和 cards.js 一样：改数据的函数直接改传进来的 state（页面在 ctx.mutate 里调），记录经过 writeRecord；「今天」由调用的地方传进来。
import { ACCOUNT_STATUS, ACCOUNT_KINDS, SAFE_DAYS, live, writeRecord, newId, normName, normalizeAccBonus } from './store.js';
import { own, isObj, str } from './util.js';
import { isDay, dayNum, addDays, diffDays, cmpDay } from './days.js';
import { fmtRate, readNumber } from './money.js';
import { accountRate, depositOf } from './deposits.js';
import { productBank } from './catalog.js';
import { showsOfficial, collator, byId, moneyIn, numIn, dayOk, checkDates, remindersError, cleanReminders, deadlineOf, paidIn, checksAfter, checkOfferExtra, cleanOfferExtra, reqHintsOff, holdInfo,
  BONUS_STAGES, bonusProgress, stageOf } from './cards.js';

export { ACCOUNT_STATUS, ACCOUNT_KINDS, BONUS_STAGES, bonusProgress };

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

// ---------- 自设持有期（开户 + 自己设的天数）和关户提醒 ----------
/**
 * @typedef {{ kind: 'closed' | 'safe' | 'wait' | 'unknown', date: string, days: number | null }} SafeInfo
 * kind：closed 已关户；safe 达到了自己设的持有期（safeDays，默认 180 天：这只是自己定的规矩，银行条款可能写别的天数，页面上只说「自设持有期已满」，
 * 不说「可以关户」）；wait 还没到；unknown 没填开户日期。条款的持有要求、奖励到账没有在 closeInfo 里一起看。
 * date 自设持有期满的那天（开户 + safeDays 天；没填开户日期是 ''）；days = date − 今天：wait 是还差几天（> 0），
 * safe 是 0 或负数（过了几天，概览用它判断「到了不到 30 天」）；closed、unknown 是 null
 */
/**
 * 自设持有期满了没有（和 Notion 的公式一样）：今天 ≥ 开户 + safeDays 天 → safe。2026-12-03 时 2026-09-10 开户的是 2027-03-09 满、还差 96 天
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
 * @typedef {{ kind: 'closed' | 'unknown' | 'wait' | 'met', own: { days: number, date: string, left: number | null },
 *   terms: ReturnType<typeof holdInfo>, until: string, last: string, gap: 'noOpen' | 'noLength' | '', bonus: 'pending' | 'unknown' | '' }} CloseInfo
 * 关户提醒（账户页「关户提醒」、列表、概览都用这一个）。自设的持有期和条款写的持有要求分开算、分开说：
 *   own    自己设的：days 天数，date 满的那天（开户 + 天数；缺开户日期是 ''），left 今天到那天还有几天（那天就是 0，过了是负数；不知道 → null）
 *   terms  条款写的（holdInfo：{ date, months, days, note, left }；没记 → null）
 *   until  已知日子里还没到的最晚那天（今天以后；都到了、都不知道 → ''）：提醒「这天以前先别关」用。只是已知的两个日子里晚的那个——
 *          条款可能还有没记下的要求，不说成「这天起可以安全关户」
 *   last   已知日子里最晚的那天（过了的也算；一个也不知道 → ''）：概览按它决定列不列
 *   gap    条款记了持有要求、但日子算不出：'noOpen' 缺开户日期；'noLength' 只记了原话、没写多久；'' 没有缺口。有缺口时不说「已知的持有期都满了」
 *   bonus  开户奖励：'pending' 在追踪、还没到账（未达标、已达标待到账、等待奖励入账）；'unknown' 记了奖励、进度待确认（旧版推断的到账、
 *          只写了要求没写金额的旧记录也算）；'' 没有奖励记录或已经到账（没有记录不等于没到账，不猜）
 *   kind   'closed' 已关户；'unknown' 缺开户日期，一个日子也算不出；'wait' 有还没到的已知日子；'met' 已知的持有期都满了（不等于银行保证可以关）。
 *   自设、条款的日子那天就算满（和条款那一句「已满」一样），所以「哪天前先别关」到那天就不说了
 * @param {Account} acc @param {string} day @returns {CloseInfo}
 */
export function closeInfo(acc, day) {
  const sd = Number.isInteger(acc.safeDays) && acc.safeDays >= 1 ? acc.safeDays : SAFE_DAYS;
  const ownDate = isDay(acc.openDate) ? addDays(acc.openDate, sd) : '';
  const own = { days: sd, date: ownDate, left: ownDate && isDay(day) ? diffDays(day, ownDate) : null };
  const terms = holdInfo(normalizeAccBonus(acc.bonus), str(acc.openDate), day);
  const last = [own.date, terms ? terms.date : ''].filter(isDay).reduce((a, d) => (!a || dayNum(d) > dayNum(a) ? d : a), '');
  const until = last && isDay(day) && dayNum(last) > dayNum(day) ? last : '';
  const gap = terms && !terms.date ? (terms.months || terms.days ? 'noOpen' : 'noLength') : '';
  const b = bonusInfo(acc, day);
  // 有奖励记录才说奖励：在追踪、没到账 → 待到账；记了、但进度不知道（包括只写了要求的旧记录）→ 待确认
  const bonus = !hasBonus(acc) || (b.state === 'done' && !b.check) ? '' : b.check ? 'unknown' : b.state === 'pending' || b.state === 'qualified' ? 'pending' : 'unknown';
  const kind = acc.status === 'closed' ? 'closed' : !last || !isDay(day) ? 'unknown' : until ? 'wait' : 'met';
  return { kind, own, terms, until, last, gap, bonus };
}

// ---------- 开户奖励 ----------
/**
 * @typedef {{ state: 'none' | 'pending' | 'qualified' | 'done' | 'unknown', amount: number | null, req: string, months: number | null, days: number | null,
 *   by: string, byKind: 'set' | 'est' | 'ask' | '', need: 'openDate' | 'date' | '', daysLeft: number | null, payBy: string, payKind: 'set' | 'est' | '', payDays: number | null, payLeft: number | null,
 *   paid: import('./store.js').Paid, got: string, check: boolean }} BonusInfo
 * state：done 已到账；qualified 已达标待到账；pending 在等（尚未确认达标或明确未达标）；
 * unknown 写了奖励、到账没有不知道（「正常持有」不说明到账了：待确认，不当成到账，也不催）；none 没有。
 * 明确选过进度的（bonus 里有 met 这个键）照选的算：选了「待确认」就是待确认，不因为账户还是「等待奖励入账」就当成在等；以前的记录照旧
 * by / byKind / need 达标截止（写明的 → 开户 + 几天 / 几个月；算不出时缺什么，见 cards.js 的 deadlineOf）；daysLeft 今天到达标截止还有几天（过了是负数；没有 → null）；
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
  // 有没有奖励记录：和关户提醒、概览、编辑页用同一个口径（hasBonus）——账户页这一节、关户提醒那一句不会一边说待确认、一边没有地方确认。
  // 有记录以后是「在等」还是「待确认」照旧：写了金额、明确选了未达标、账户是「等待奖励入账」才算在等；只写了要求（旧版替它记的「没到账」不算数）、
  // 选了待确认的都是待确认——不凭没写的那几栏猜成在等或者到了
  const explicit = 'met' in b;
  const has = hasBonus(acc);
  const tracked = b.amount != null || b.met === 'no' || (acc && acc.status === 'pending') || explicit;
  /** @type {BonusInfo['state']} */
  let state;
  if (b.paid === 'yes') state = 'done';
  else if (b.met === 'yes') state = 'qualified';
  else if (!has) state = 'none';
  else if (tracked && (b.met === 'no' || b.paid === 'no' || (!explicit && acc.status === 'pending'))) state = 'pending';
  else state = 'unknown';
  return {
    state, amount: b.amount, req: b.req, months: b.months, days: b.days, by: dl.by, byKind: dl.kind, need: dl.need,
    daysLeft: dl.by && isDay(day) ? diffDays(day, dl.by) : null, payBy, payKind: /** @type {BonusInfo['payKind']} */ (payKind), payDays: b.payDays,
    payLeft: payBy && isDay(day) ? diffDays(day, payBy) : null, paid: b.paid, got: b.got, check: Array.isArray(acc && acc.check) && acc.check.includes('paid'),
  };
}

/** 旧版只记了没到账，不等于没达标；旧版猜的到账也仍要确认（规则和开卡奖励一样：cards.js 的 stageOf） @param {Account} acc */
export const bonusStage = acc => stageOf(normalizeAccBonus(acc.bonus), acc.check);
/**
 * 有没有开户奖励的记录（账户页这一节、关户提醒、概览、编辑页判断是不是新写的奖励都用它）：金额、要求、Promo Code 写了一样，
 * 自己选过进度（met 这一栏写过：哪怕选的是「待确认」），记了已到账，或者账户是「等待奖励入账」，都算有。
 * 只写了要求、没写金额的（积分、免房这类）也算有记录——到账没有不知道时照实说待确认（有操作入口）。
 * 只有到账记成「没到」、别的什么都没写的（Notion 的 Bonus Received 列没勾、也没写奖励）不算：不知道有没有奖励，不猜成在等，也不挂一条确认不掉的待确认
 * @param {Account | null | undefined} acc
 */
export function hasBonus(acc) {
  const b = normalizeAccBonus(acc && acc.bonus);
  return offerWritten(b) || 'met' in b || b.paid === 'yes' || !!(acc && acc.status === 'pending');
}
/** 开户奖励自己写了金额、要求或 Promo Code（hasBonus 里写下来的那几样） @param {any} bonus */
function offerWritten(bonus) {
  const b = normalizeAccBonus(bonus);
  return b.amount != null || !!b.req.trim() || !!str(b.promo).trim();
}

/** 一次保存达标、到账和日期，支持直接更正成任一步；不会更改已关户的账户状态。
 * @param {State} state @param {string} id @param {typeof BONUS_STAGES[number]} stage @param {string} day @param {number} [now] */
export function setBonusStage(state, id, stage, day, now = Date.now()) {
  if (!BONUS_STAGES.includes(stage)) return null;
  const a = liveAccount(state, id);
  if (!a) return null;
  // 选了进度就是在追踪这份奖励：以前说的「无开户奖励」不再算数
  const { none, ...b } = normalizeAccBonus(a.bonus);
  const progress = bonusProgress(stage);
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
/** 新账户的默认值（编辑页「添加账户」的起点）：支票账户、正常持有、自设持有期 180 天。没有 id：saveAccount 新建时才给 */
export function blankAccount() {
  return {
    name: '', bank: '', ending: '', kind: /** @type {import('./store.js').AccountKind} */ ('checking'),
    status: /** @type {import('./store.js').AccountStatus} */ ('open'), openDate: '', closeDate: '',
    apy: /** @type {number | null} */ (null), apyAt: '', rateNote: '', pubApy: /** @type {number | null} */ (null), pubApyAt: '', product: '', rateRegion: '', rateFollow: false, bankMode: /** @type {'' | 'catalog' | 'custom'} */ (''),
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
 * 认的字段：name bank bankMode ending kind status openDate closeDate apy apyAt rateNote pubApy pubApyAt product rateRegion rateFollow safeDays fee notes reminders check，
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
    product: str(f.product).trim(), rateRegion: str(f.rateRegion).trim(), rateFollow: f.rateFollow === true && !!str(f.product).trim(),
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
  const bonus = { ...prev.bonus, ...clean.bonus };
  // 原来写着的金额、要求、Promo Code 这次全清空了，进度又是待确认：就是没有这份奖励了（编辑页没有「没有奖励」这一项）。
  // 留着 met 的话 hasBonus 还算有记录，关户提醒、概览、复核会一直挂着一条确认不掉的待确认
  // 「等待奖励入账」的账户不算：状态本身就说明在等，删了 met 反而从自己选的待确认变成在等入账
  if (offerWritten(prev.bonus) && !offerWritten(bonus) && bonus.met === '' && bonus.paid !== 'yes' && clean.status !== 'pending') delete bonus.met;
  // 说过「无开户奖励」、现在又写了奖励，或者改成等待奖励入账、选了进度（hasBonus 的几样）：照现在的算，不再当成没有
  if (bonus.none && (offerWritten(bonus) || str(bonus.by).trim() || str(bonus.ref).trim() || (Array.isArray(bonus.perks) && bonus.perks.length)
    || clean.status === 'pending' || 'met' in bonus)) delete bonus.none;
  return /** @type {Account} */ (writeRecord(state, 'accounts', { ...prev, ...clean, bonus, check, hintsOff: reqHintsOff(prev, prev.bonus.req, clean.bonus.req) }, now));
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
  // 「还没到账」是自己给的回答：只写了要求、Promo Code 的旧记录本来就带着读入时替它补的 'no'，光写 paid 分不出是谁说的，
  // 复核里点了也去不掉。没选过进度的补一个 met: ''（达标没说，照旧待确认），就算自己确认过、在等入账
  const met = paid === 'yes' ? { met: 'yes' } : paid === 'no' && !('met' in b) ? { met: '' } : {};
  return /** @type {Account} */ (writeRecord(state, 'accounts', { ...a, status, bonus: { ...b, paid, got, ...met }, check: (a.check || []).filter(k => k !== 'paid') }, now));
}
/**
 * 「无开户奖励」：这个账户记的开户奖励整个清空（金额、要求、Promo Code、截止、到账、依据、持有要求、附带的权益，连以前导入的条件原文），记一个 none: true——
 * 自己明确说了没有：以后导入 Notion 不再补上，编辑里又写了奖励就去掉。等待奖励入账的改成正常持有；复核项 'paid' 一起去掉。账户不在了 → null
 * @param {State} state @param {string} id @param {number} [now] @returns {Account | null}
 */
export function clearBonus(state, id, now = Date.now()) {
  const a = liveAccount(state, id);
  if (!a) return null;
  const status = a.status === 'pending' ? 'open' : a.status;
  return /** @type {Account} */ (writeRecord(state, 'accounts', { ...a, status, bonus: normalizeAccBonus({ none: true, req: '', paid: '' }), check: (a.check || []).filter(k => k !== 'paid') }, now));
}
/** 「标记为已到账」（今天）：setBonusPaid 的 'yes' @param {State} state @param {string} id @param {string} day @param {number} [now] */
export const markBonusDone = (state, id, day, now = Date.now()) => setBonusPaid(state, id, 'yes', day, now);
