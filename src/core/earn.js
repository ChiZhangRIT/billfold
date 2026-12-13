// @ts-check
// 用哪张卡：「用哪张卡」页、概览的常用类别、卡片页的「怎么攒点」。一张卡在一个类别几倍、每美元大概值几美分、在用的卡谁最划算。
// 倍数来自内置资料（经过 core/catalog.js），每点值多少来自「设置 → 积分估值」（同步的设置 cpp.<积分>，没改过用资料库的默认）。规则见 docs/DATA_MODEL.md「用哪张卡」。
// 一条规则是哪一种，算法不一样：
//   - 固定类别的（cats）：拿去排名（这个类别、它的上级、other 里倍数最大的）；
//   - 指定渠道才有的（portal：发卡行旅行网站、aa.com 订酒店……）：只在「指定渠道」这一类排名，别的类别只在下面写一句「在那里订：几倍」——直接在酒店官网订 ≠ 在旅行网站订；
//   - 有条件的（cond：每期花得最多的一类、某几个晚上……）：写「满足条件可得」，不排第一也不扔掉；
//   - 每期自己填类别的（pick：轮换的、自选的）：用户在卡片页按期填这一期是哪几类、激活了没有，只在那一期算（下一期要重新填，keep 的一直算到改）；
//     待激活的写「激活后可得」，没激活的不算（按基础倍数，写一句）；
//   - 上限（limit）：每月 / 季 / 年 / 卡年 / 账单年度多少美元以内（几条共用一个上限的同一个 key）。这一期花了多少是用户自己记的，App 不会跟着消费自己算：
//     记了用完了 → 那条不算，按下一条；没记 → 照算，页面写清楚上限和超出以后按多少。账单年度的起止 App 算不出来，用户照账单填；没填的写「起止日期待确认」。
// 没连资料库的卡：用户自己写的攒点规则（card.earn）和积分（card.program）；一条都没写的不参与比较（页面说一声）。
// 改数据的函数直接改传进来的 state（页面在 ctx.mutate 里调），记录经过 store.js 的 writeRecord。
import { product, program, catChain, CATEGORIES } from './catalog.js';
import { setSetting, live, writeRecord, newId } from './store.js';
import { own, isObj, str, safeKey } from './util.js';
import { isDay, diffDays, addDays, addYears } from './days.js';
import { readMoney } from './money.js';
import { windowOf, anchorOf } from './periods.js';

/** @typedef {import('./store.js').State} State */
/** @typedef {import('./store.js').Card} Card */
/** @typedef {import('./store.js').Pick} Pick */
/** @typedef {import('./store.js').EarnOwn} EarnOwn */
/** @typedef {import('../data/catalog.js').Product} Product */
/** @typedef {import('../data/catalog.js').EarnRule} EarnRule */
/** @typedef {import('./periods.js').Win} Win */
/**
 * 一条规则这一期的上限：usd 每期多少以内、per 多久一期、win 这一期、spent 这一期自己记的花了多少（没记 → null）、full 用完了（自己点的，或者记的花到了上限）、
 * left 还剩（没记 → null）；marked 用户自己点了「上限用完了」。key 是记在 card.caps 里的键（几条共用一个上限的一样）。
 * userPeriod：这种期 App 算不出来（账单年度：按账单周期，起止要用户照账单填）；pending：起止日期待确认（没填，或者填的那一期已经过去了），
 * 这时 win 是 null；last 是上一次填的那一期（给面板接着推一个建议）
 * @typedef {{ key: string, usd: number, per: string, win: Win | null, spent: number | null, full: boolean, marked: boolean, left: number | null,
 *   userPeriod: boolean, pending: boolean, last: Win | null }} Cap
 */
/**
 * 每期自己填的那条规则这一期的样子：win 这一期（keep 的是 null：一直算到改）、pick 这一期填的（没填 → null）
 * @typedef {{ win: Win | null, pick: Pick | null }} PickNow
 */
/**
 * 「用哪张卡」的一行
 * @typedef {object} BestRow
 * @property {Card} card
 * @property {EarnRule} rule   用的是哪条攒点规则（页面写它的 note、cap）
 * @property {number} rate     倍数（返现卡是百分之几）
 * @property {'x' | 'pct'} unit 点数写「14x」，返现写「3%」
 * @property {string} program  PROGRAMS 的键
 * @property {number} cpp      每点值几美分（用户改过的或默认的）
 * @property {number} cents    每美元大概值几美分：rate × cpp × (1 + boost/100)
 * @property {Cap | null} cap  这条有上限的话：上限和自己记的花了多少
 * @property {{ rate: number, cents: number } | null} after  上限用完以后这一类按几倍算（结构化规则里排在它后面的那条；算不出 → null，不猜）
 * @property {{ rule: EarnRule, rate: number, cents: number, why: 'cond' | 'activate' }[]} maybe  比 rate 高、但要满足条件（cond）/ 激活以后（activate）才有的
 * @property {{ rule: EarnRule, rate: number, cents: number }[]} channels  比 rate 高、但要在指定渠道订 / 买才有的
 * @property {{ rule: EarnRule, rate: number, why: 'capFull' | 'notActive' }[]} skipped  比 rate 高、这一期用不上的：上限用完了（自己记的）、这一期没激活
 */
/**
 * 卡片页「怎么攒点」的一行：cents 积分不认识时是 null；pick 每期自己填的那条这一期填了什么；cap 上限和这一期自己记的花了多少
 * @typedef {{ rule: EarnRule, rate: number, unit: 'x' | 'pct', cents: number | null, pick: PickNow | null, cap: Cap | null }} EarnRow
 */

/** 设置里存估值的键：cpp.ur、cpp.hilton…… @param {string} key */
const settingKey = key => 'cpp.' + key;
/** @param {unknown} v @returns {v is number} */
const positive = v => typeof v === 'number' && Number.isFinite(v) && v > 0;
const CAT_KEYS = new Set(CATEGORIES.map(c => c.key));
/** 激活状态：yes 已激活（自选的不用激活，也是 yes）、pending 还没激活、no 这一期没激活（过了激活期限） */
export const PICK_ACTIVE = /** @type {const} */ (['yes', 'pending', 'no']);

/** 默认每点值几美分：资料库 PROGRAMS 的 cpp；不认识的积分 → null @param {string} key @returns {number | null} */
export function cppDefault(key) {
  const p = program(key);
  return p ? p.cpp : null;
}

/**
 * 现在每点值几美分：同步的设置 cpp.<积分> 是正数就用它，不然用默认。
 * 返现（unit 'cash'）永远是资料库的 1：返的就是钱，3% 就是每美元 3¢，设置里也不让改
 * @param {State} state @param {string} key @returns {number | null}
 */
export function cppOf(state, key) {
  const p = program(key);
  if (!p) return null;
  if (p.unit === 'cash') return p.cpp;
  const v = own(state && state.settings, settingKey(key));
  return positive(v) ? v : p.cpp;
}

/**
 * 改估值（设置 → 积分估值）：null（或者和默认一样）= 恢复默认，存成 null——资料库以后调了默认值也跟着变，设置页也不显示「改过」。
 * 不是正数的、返现的、不认识的积分不改。返回是否真的变了（变了才盖修改时间，见 store.js 的 setSetting）
 * @param {State} state @param {string} key @param {number | null} value @param {number} [now]
 */
export function setCpp(state, key, value, now = Date.now()) {
  const p = program(key);
  if (!p || p.unit === 'cash') return false;
  if (value != null && !positive(value)) return false;
  return setSetting(state, settingKey(key), value == null || value === p.cpp ? null : value, now);
}

// ---------- 一张卡的规则、积分 ----------
/** 按消费入账日选择有效倍数；缺日期时不假定限期规则有效。 @param {EarnRule} r @param {string} day */
const activeRule = (r, day) => !(r.from || r.until) || (isDay(day) && (!r.from || day >= r.from) && (!r.until || day <= r.until));

/** 自己写的一条（card.earn）变成和资料库一样的形状 @param {EarnOwn} x @returns {EarnRule} */
const ownRule = x => ({ key: x.key, rate: /** @type {number} */ (x.rate), cats: x.cats, ...(x.note ? { note: x.note } : {}) });
/**
 * 这张卡的攒点规则：连着资料库的用资料库的（资料库里没有这张卡 → []）；没连的用自己写的（card.earn，倍数不对的不算）
 * @param {Card | null | undefined} card @returns {readonly EarnRule[]}
 */
export function rulesOf(card) {
  if (!card) return [];
  if (str(card.product)) {
    const p = product(card.product);
    return p && Array.isArray(p.earn) ? p.earn : [];
  }
  return (Array.isArray(card.earn) ? card.earn : []).filter(x => isObj(x) && positive(x.rate) && Array.isArray(x.cats) && x.cats.length).map(ownRule);
}
/** 这张卡攒的是哪种积分（PROGRAMS 的键）：资料库的；没连资料库的是自己选的（card.program）；都没有 → '' @param {Card | null | undefined} card */
export function programOf(card) {
  if (!card) return '';
  if (str(card.product)) { const p = product(card.product); return p ? p.program : ''; }
  return str(card.program);
}
/** 点数写「14x」，返现写「3%」 @param {string} prog @returns {'x' | 'pct'} */
const unitOf = prog => { const p = program(prog); return p && p.unit === 'cash' ? 'pct' : 'x'; };

// ---------- 每期自己填的类别 ----------
/**
 * 每期自己填类别的那条规则这一期是哪一段：pick.per 的那一期（季度、月、年）；选了一直算到改的（keep）不分期 → null
 * @param {EarnRule} rule @param {string} day @returns {Win | null}
 */
export function pickWindow(rule, day) {
  if (!rule.pick || rule.pick.keep || !isDay(day)) return null;
  return windowOf(rule.pick.per, day);
}
/**
 * 存着的那一次填的，只认现在还能选的类别（资料库改过能选的列表：以前单独的「电动车充电」并进了「加油」这种）：
 * 不在列表里的不算（不再照老意思算 5%），一个都不剩 → 当没填（页面提示重新选）。存着的记录不改
 * @param {EarnRule} rule @param {Pick | null} p @returns {Pick | null}
 */
function usable(rule, p) {
  if (!p) return null;
  const from = rule.pick && rule.pick.from;
  const cats = from ? p.cats.filter(k => from.includes(k)) : p.cats;
  if (!cats.length) return null;
  return cats.length === p.cats.length ? p : { ...p, cats };
}
/**
 * 那一天用的是哪一次填的：一直算到改的（keep）—— 那天以前（含）最后填的那一次；分期的 —— 这一期填的那一次（start 是这一期的第一天，
 * 上一期填的不沿用）。没填 → null
 * @param {Card} card @param {EarnRule} rule @param {string} day @returns {PickNow}
 */
export function pickOn(card, rule, day) {
  const win = pickWindow(rule, day);
  const mine = (Array.isArray(card.picks) ? card.picks : []).filter(p => isObj(p) && p.rule === rule.key && isDay(p.start));
  if (!rule.pick || !isDay(day)) return { win, pick: null };
  if (rule.pick.keep) {
    const before = mine.filter(p => p.start <= day).sort((a, b) => (a.start < b.start ? -1 : a.start > b.start ? 1 : 0));
    // 最后一次是「清掉」（cats 是空的）：从那天起没有选
    return { win: null, pick: usable(rule, before.pop() || null) };
  }
  return { win, pick: usable(rule, (win && mine.find(p => p.start === win.start)) || null) };
}
/**
 * 填的这几类实际算哪些类别：填的本身，加上发卡行那个选项含的别的类别（pick.also：「加油和电动车充电」选加油、电动车充电也算）
 * @param {EarnRule} rule @param {readonly string[]} cats @returns {string[]}
 */
export function pickCovers(rule, cats) {
  const also = rule.pick && rule.pick.also ? rule.pick.also : {};
  return [...new Set(cats.flatMap(k => [k, ...(own(also, k) || [])]))];
}
/**
 * 填这一期（keep 的：从这一天起）的类别和激活状态：cats 只留认得的、能选的（pick.from）、最多 n 个；active 是 PICK_ACTIVE 之一（不用激活的规则一律 yes）。
 * cats 是空的 = 清掉这一期填的。返回存好的卡；卡不在了、规则不对、日子不对 → null，什么也不改
 * @param {State} state @param {unknown} cardId @param {unknown} ruleKey @param {{ cats?: unknown, active?: unknown }} input @param {string} day @param {number} [now]
 * @returns {Card | null}
 */
export function setPick(state, cardId, ruleKey, input, day, now = Date.now()) {
  const card = typeof cardId === 'string' ? own(own(state.data, 'cards'), cardId) : null;
  if (!card || card.deleted || !isDay(day)) return null;
  const rule = rulesOf(card).find(r => r.key === ruleKey && r.pick);
  if (!rule || !rule.pick) return null;
  const x = isObj(input) ? input : {};
  const from = rule.pick.from ? new Set(rule.pick.from) : null;
  const cats = [...new Set(Array.isArray(x.cats) ? x.cats : [])].filter(k => typeof k === 'string' && CAT_KEYS.has(k) && k !== 'other' && (!from || from.has(k)))
    .slice(0, rule.pick.n || 3);
  const active = rule.pick.activate ? (PICK_ACTIVE.includes(/** @type {any} */ (x.active)) ? x.active : 'pending') : 'yes';
  const win = pickWindow(rule, day);
  const start = rule.pick.keep ? day : win ? win.start : '';
  if (!start) return null;
  const list = Array.isArray(card.picks) ? card.picks : [];
  const old = list.find(p => p.rule === rule.key && p.start === start);
  // 一直算到改的（keep）清掉：记一条空的「从今天起没有选」（以前选的那一次照样在：以前那些天还是按它算）；
  // 今天以前根本没选过的，清掉什么也不用记
  const keepClear = !cats.length && rule.pick.keep && !!pickOn(card, rule, day).pick;
  /** @type {Pick[]} */
  let next;
  if (!cats.length && !keepClear) next = list.filter(p => p !== old);
  // 同一期又填了一次：就地换掉（key、位置不变：内容一样时 writeRecord 不盖新时间）
  else if (old) next = list.map(p => (p === old ? { ...p, cats, active } : p));
  else next = [...list, { key: newId('pk_'), rule: /** @type {string} */ (rule.key), start, cats, active }];
  return /** @type {Card} */ (writeRecord(state, 'cards', { ...card, picks: next }, now));
}

// ---------- 上限 ----------
/** 这条规则的上限记在哪个键下（几条共用一个上限的写同一个 limit.key） @param {EarnRule} rule */
const capKey = rule => (rule.limit && rule.limit.key) || rule.key || '';
/**
 * App 算不出起止、要用户照账单填的期：账单年度（statementYear）。发卡行的奖励协议按账单周期算「一年」时，第一天、最后一天看账单才知道，
 * 不能拿周年日（cardYear）或者自然年（year）代替
 */
const USER_PERIODS = new Set(['statementYear']);
/** 用户填的一期最长几天（一年按账单周期算，多一两周也正常；再长多半是填错了） */
const MAX_PERIOD_DAYS = 400;
/** 记下的那一期（用户填的起止）：两头都是合法的日子、不倒过来 → { start, end }；不然 null @param {any} use @returns {Win | null} */
const userWin = use => (use && isDay(use.start) && isDay(use.end) && use.start <= use.end ? { start: use.start, end: use.end } : null);
/**
 * 这条规则的上限是不是几类合用的（「用哪张卡」写「和别的类别合计」：每类各有一份还是加起来算，会改变能不能拿到这个倍数）：
 * 几条规则共用一个上限（limit.key）、一条规则写了好几类、「其他消费」（所有消费加起来）、每期自己填的能选不止一类（pick.n 没写时最多 3 类，
 * 或者一个选项含好几类）都算；只有一类、有自己上限的不算
 * @param {EarnRule} rule @returns {boolean}
 */
export function capShared(rule) {
  if (!rule || !rule.limit) return false;
  const p = rule.pick;
  return !!rule.limit.key || rule.cats.length > 1 || rule.cats.includes('other') || !!(p && ((p.n || 3) > 1 || (p.also && Object.keys(p.also).length)));
}
/**
 * 这条规则这一期的上限：没有上限 → null。这一期的花费是用户自己记的（card.caps[键]，start 是记的那一期的第一天）：
 * 上一期记的不算这一期（spent 是 null，不知道）。账单年度这种算不出来的期：用户填的起止包括这一天才是这一期，
 * 没填、填的那一期过去了 → pending（起止日期待确认），不知道这一期花了多少
 * @param {Card} card @param {EarnRule} rule @param {string} day @returns {Cap | null}
 */
export function capOf(card, rule, day) {
  if (!rule.limit || !positive(rule.limit.usd)) return null;
  const key = capKey(rule);
  const per = rule.limit.per;
  const use = isObj(card.caps) ? own(card.caps, key) : null;
  const userPeriod = USER_PERIODS.has(per);
  /** @type {Win | null} */
  let win = null;
  if (userPeriod) {
    const w = userWin(use);
    win = w && isDay(day) && w.start <= day && day <= w.end ? w : null;
  } else win = isDay(day) ? windowOf(per, day, { anchor: anchorOf(card) }) : null;
  const cur = use && win && use.start === win.start ? use : null;
  const spent = cur && typeof cur.spent === 'number' ? cur.spent : null;
  const marked = !!cur && cur.full === true;
  const full = marked || (spent != null && spent >= rule.limit.usd);
  return {
    key, usd: rule.limit.usd, per, win, spent, full, marked, left: spent != null ? Math.max(0, Math.round((rule.limit.usd - spent) * 100) / 100) : full ? 0 : null,
    userPeriod, pending: userPeriod && !win, last: userPeriod && !win ? userWin(use) : null,
  };
}
/**
 * 账单年度的起止没填、填的那一期过去了：按上一期一年一年接着推，推到包括今天的那一期（中间空了好几年也推得到），给面板当建议——
 * 只是推的，可能和账单差几天，要用户照账单核对再存。没有上一期 → null
 * @param {Win | null} last @param {string} day @returns {Win | null}
 */
export function suggestPeriod(last, day) {
  if (!last || !isDay(day) || !isDay(last.end)) return null;
  let start = addDays(last.end, 1);
  for (let i = 0; i < 200; i++) {
    const end = addDays(addYears(start, 1), -1);
    if (end >= day) return start <= day ? { start, end } : null;
    start = addDays(end, 1);
  }
  return null;
}
/**
 * 检查记这一期的上限（面板交来的）：花费空着或者是不小于 0 的金额 → 不然 'earn.capErr'；账单年度这种要填起止的：两头都要填（'earn.err.capStart' / 'capEnd'）、
 * 不倒过来（'capOrder'）、不超过 400 天（'capLong'）、包括今天（'capNow'：记的是这一期）。都对 → null
 * @param {EarnRule} rule @param {{ spent?: unknown, start?: unknown, end?: unknown }} input @param {string} day @returns {string | null}
 */
export function validateCapUse(rule, input, day) {
  const x = isObj(input) ? input : {};
  const raw = typeof x.spent === 'string' ? x.spent.trim() : x.spent;
  if (!(raw == null || raw === '')) {
    const spent = typeof raw === 'number' ? raw : readMoney(String(raw));
    if (!(typeof spent === 'number' && Number.isFinite(spent) && spent >= 0)) return 'earn.capErr';
  }
  if (!rule.limit || !USER_PERIODS.has(rule.limit.per)) return null;
  const start = str(x.start).trim(), end = str(x.end).trim();
  if (!isDay(start)) return 'earn.err.capStart';
  if (!isDay(end)) return 'earn.err.capEnd';
  if (end < start) return 'earn.err.capOrder';
  if (diffDays(start, end) + 1 > MAX_PERIOD_DAYS) return 'earn.err.capLong';
  if (!(start <= day && day <= end)) return 'earn.err.capNow';
  return null;
}
/**
 * 记这一期的上限花了多少（自己看账单记的）：spent 是美元（输入框的字也行；空的 = 不知道）、full 用完了；账单年度这种算不出来的期还要 start / end（照账单填的起止）。
 * 卡不在了、没有这个上限、检查不过（validateCapUse：写了字却读不出数的不当成「不知道」悄悄清掉）→ null，什么也不改
 * @param {State} state @param {unknown} cardId @param {unknown} key @param {{ spent?: unknown, full?: unknown, start?: unknown, end?: unknown }} input @param {string} day @param {number} [now]
 * @returns {Card | null}
 */
export function setCapUse(state, cardId, key, input, day, now = Date.now()) {
  const card = typeof cardId === 'string' ? own(own(state.data, 'cards'), cardId) : null;
  if (!card || card.deleted || !safeKey(key) || !isDay(day)) return null;
  const rule = rulesOf(card).find(r => r.limit && capKey(r) === key);
  if (!rule || !rule.limit) return null;
  const x = isObj(input) ? input : {};
  if (validateCapUse(rule, x, day)) return null;
  const raw = typeof x.spent === 'string' ? x.spent.trim() : x.spent;
  const spent = raw == null || raw === '' ? null : typeof raw === 'number' ? raw : /** @type {number} */ (readMoney(String(raw)));
  const caps = { ...(isObj(card.caps) ? card.caps : {}) };
  const money = spent == null ? null : Math.round(spent * 100) / 100;
  if (USER_PERIODS.has(rule.limit.per)) {
    // 填了起止就记着（花费不知道也记：下次打开知道这一期是哪几天）
    caps[key] = { start: str(x.start).trim(), end: str(x.end).trim(), spent: money, full: x.full === true };
  } else {
    const win = windowOf(rule.limit.per, day, { anchor: anchorOf(card) });
    if (!win) return null;
    if (spent == null && x.full !== true) delete caps[key];
    else caps[key] = { start: win.start, spent: money, full: x.full === true };
  }
  return /** @type {Card} */ (writeRecord(state, 'cards', { ...card, caps }, now));
}

// ---------- 排名 ----------
/**
 * 一张卡在这个类别：能拿去排名的几条（cands）、要满足条件 / 激活以后才有的（maybe）、要在指定渠道才有的（channels）、这一期用不上的（skipped）
 * @param {Card} card @param {readonly EarnRule[]} rules @param {string} cat @param {string} day
 */
function evaluate(card, rules, cat, day) {
  const want = [...catChain(cat), 'other'];
  const travel = want.includes('travel');
  /** @type {{ rule: EarnRule, rate: number, at: number }[]} */
  const cands = [];
  /** @type {{ rule: EarnRule, rate: number, why: 'cond' | 'activate' }[]} */
  const maybe = [];
  /** @type {{ rule: EarnRule, rate: number }[]} */
  const channels = [];
  /** @type {{ rule: EarnRule, rate: number, why: 'capFull' | 'notActive' }[]} */
  const skipped = [];
  // 发卡行旅行网站上只对某几种旅行的（portalFor：Amex Gold 预付酒店 5x、预付租车 2x）：这几类下面说它，不说写着「其他旅行」的那条
  const narrowed = new Set(rules.filter(r => r && activeRule(r, day) && r.portal && Array.isArray(r.portalFor)).flatMap(r => /** @type {string[]} */ (r.portalFor)));
  for (const rule of rules) {
    if (!rule || !positive(rule.rate) || !Array.isArray(rule.cats) || !activeRule(rule, day)) continue;
    if (rule.pick) {
      const { pick } = pickOn(card, rule, day);
      // 填的类别（或者它的下级：填了 travel，hotels 也算），连同发卡行那个选项含的别的类别（also：选加油、电动车充电也算）。other 不能填
      const covered = pick ? pickCovers(rule, pick.cats) : [];
      const at = pick ? want.findIndex(k => k !== 'other' && covered.includes(k)) : -1;
      if (at < 0) continue;
      if (rule.pick.activate && pick && pick.active === 'pending') maybe.push({ rule, rate: rule.rate, why: 'activate' });
      else if (rule.pick.activate && pick && pick.active === 'no') skipped.push({ rule, rate: rule.rate, why: 'notActive' });
      else cands.push({ rule, rate: rule.rate, at });
      continue;
    }
    if (rule.portal && Array.isArray(rule.portalFor)) {
      // 只对某几种旅行的：「发卡行旅行网站」这一类不知道订的是什么，写「满足条件可得」、不排名（不把整个网站都算成 5x）；
      // 别的类别只在是那几种旅行（酒店、希尔顿……）时写一句「在指定渠道订可得」
      if (cat === 'portal') maybe.push({ rule, rate: rule.rate, why: 'cond' });
      else if (want.some(k => rule.portalFor.includes(k))) channels.push({ rule, rate: rule.rate });
      continue;
    }
    if (rule.portal && cat !== 'portal') {
      // 指定渠道的：和这个类别有关（写着这个类别；或者写的是「发卡行旅行网站」、这一类是旅行）才写一句，不排名；
      // 这一类另有只对它的那条（portalFor）就不写这条泛的（酒店下面不写「其他旅行 2x」）
      if (rule.cats.includes('portal') && want.some(k => narrowed.has(k))) continue;
      if (want.some(k => k !== 'other' && rule.cats.includes(k)) || (travel && rule.cats.includes('portal'))) channels.push({ rule, rate: rule.rate });
      continue;
    }
    // 「指定渠道」这一类只排写着发卡行旅行网站（cats 有 portal）的：aa.com 订酒店这种别的渠道不算发卡行的旅行网站
    const at = want.findIndex(k => rule.cats.includes(k));
    if (at < 0) continue;
    // 有条件的倍数（cond: true）拿不准这笔能不能拿到：不拿去排名，写「满足条件可得」
    if (rule.cond) { if (want[at] !== 'other') maybe.push({ rule, rate: rule.rate, why: 'cond' }); continue; }
    cands.push({ rule, rate: rule.rate, at });
  }
  // 倍数大的在前；一样大取类别更具体的那条（它的条件、上限才是这笔消费的）
  cands.sort((a, b) => b.rate - a.rate || a.at - b.at);
  /** @type {{ rule: EarnRule, rate: number, cap: Cap | null } | null} */
  let best = null;
  let at = -1;
  for (const [i, c] of cands.entries()) {
    const cap = capOf(card, c.rule, day);
    // 自己记了这一期的上限用完了：这条不算，按下一条（多半是基础倍数）
    if (cap && cap.full) { skipped.push({ rule: c.rule, rate: c.rate, why: 'capFull' }); continue; }
    best = { rule: c.rule, rate: c.rate, cap };
    at = i;
    break;
  }
  // 上限用完以后这一类按几倍算：和上限用完了时排名用的是同一条——排在它后面、不和它共用一个上限、自己的上限也没用完的下一条规则。
  // 只从结构化的规则算（资料库那句上限的原话不拆）；后面没有能用的规则（只有一条「其他消费」带上限的那种）→ null，不写数
  /** @type {{ rule: EarnRule, rate: number } | null} */
  let after = null;
  if (best && best.cap) {
    const key = capKey(best.rule);
    for (const c of cands.slice(at + 1)) {
      if (c.rule.limit && capKey(c.rule) === key) continue;
      const cap = capOf(card, c.rule, day);
      if (cap && cap.full) continue;
      after = { rule: c.rule, rate: c.rate };
      break;
    }
  }
  const above = (/** @type {{ rate: number }} */ x) => !best || x.rate > best.rate;
  return { best, after, maybe: maybe.filter(above).sort((a, b) => b.rate - a.rate), channels: channels.filter(above).sort((a, b) => b.rate - a.rate), skipped: skipped.filter(above) };
}

/**
 * 这张卡在这个类别倍数最大的那条固定规则（没有每期自己填的、有条件的、上限的那些考虑）：资料库的卡、cat；没有 → null。
 * 「用哪张卡」用 bestCards（会看每期填的类别、上限）；这个给只看资料本身的地方用
 * @param {Product | null | undefined} prod @param {string} cat @returns {{ rule: EarnRule, rate: number } | null}
 */
export function ruleFor(prod, cat) {
  if (!prod || !Array.isArray(prod.earn)) return null;
  const { best } = evaluate(/** @type {any} */ ({ picks: [], caps: {} }), prod.earn, cat, '');
  return best ? { rule: best.rule, rate: best.rate } : null;
}

/**
 * 每美元值几美分。boost 是 Bank of America Preferred Rewards 这种加成（百分数）。
 * 留 4 位小数：0.1 × 3 这种浮点零头会让本来一样大的两张卡排序时分出先后
 * @param {number} rate @param {number} cpp @param {number | null | undefined} boost
 */
const centsOf = (rate, cpp, boost) => Math.round(rate * cpp * (1 + (positive(boost) ? boost : 0) / 100) * 10000) / 10000;

/** 排序用的卡名：自己起的名字 → 资料库的短名（和 core/cards.js 的 cardShort 一样；只为排个顺序，不多依赖一个模块） @param {Card} card */
const nameOf = card => { const p = product(card.product); return card.name || (p ? p.short : ''); };
const collator = new Intl.Collator('en', { numeric: true });
/** 一样划算的按卡名，再按尾号、id（每台设备排得一样） @param {Card} a @param {Card} b */
const byName = (a, b) => collator.compare(nameOf(a), nameOf(b)) || collator.compare(a.ending, b.ending) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

/** 美国的 Costco 店里、加油站只收 Visa 信用卡：这两类只排 Visa 卡（不然 Amex 的加油 3% 会排在刷不了的地方） */
const VISA_ONLY = new Set(['costco', 'costcoGas']);
/** 这个类别是不是只排 Visa 卡（「用哪张卡」页面下面说一句） @param {string} cat */
export const visaOnly = cat => VISA_ONLY.has(cat);

/**
 * 「用哪张卡」：在用的卡（没删除、不是已关卡；AU 卡也算，刷它照样攒点）在这个类别每美元值几美分，从大到小。
 * day 是今天（每期填的类别、上限按这一天的那一期）；不给的话不看每期填的类别、上限当没记。
 * 没有攒点规则的卡（没连资料库、也没自己写；资料库里没有这张卡）、积分不认识的不列；Costco 那两类只排 Visa 卡（没连资料库的不知道是不是 Visa，不排）
 * @param {State} state @param {string} cat CATEGORIES 的键 @param {string} [day] @returns {BestRow[]}
 */
export function bestCards(state, cat, day = '') {
  /** @type {BestRow[]} */
  const rows = [];
  for (const card of /** @type {Card[]} */ (live(state, 'cards'))) {
    if (card.status === 'closed') continue;
    const prod = product(card.product);
    // 商店卡只在自己那一家用：类别比较里不排它（商家查询另外看）
    if (prod && prod.store) continue;
    if (VISA_ONLY.has(cat) && (!prod || prod.network !== 'visa')) continue;
    const row = cardRow(state, card, cat, day);
    if (row) rows.push(row);
  }
  return rows.sort(byValue);
}
/** 排序：每美元值得多的在前，一样的按卡名 @param {BestRow} a @param {BestRow} b */
export const byValue = (a, b) => b.cents - a.cents || byName(a.card, b.card);
/**
 * 一张卡在这个类别的那一行（bestCards 的一行；商家查询也用它）：没有能用的规则、积分不认识 → null。
 * keep(rule)：只用这些规则（商家查询按付款方式去掉要 Apple Pay 的那条）；不给 = 全部
 * @param {State} state @param {Card} card @param {string} cat @param {string} day @param {{ keep?: (rule: EarnRule) => boolean }} [o] @returns {BestRow | null}
 */
export function cardRow(state, card, cat, day, { keep } = {}) {
  const all = rulesOf(card), prog = programOf(card);
  const rules = keep ? all.filter(keep) : all;
  const cpp = prog ? cppOf(state, prog) : null;
  if (!rules.length || cpp == null) return null;
  const { best, after, maybe, channels, skipped } = evaluate(card, rules, cat, day);
  if (!best) return null;
  const c = (/** @type {number} */ rate) => centsOf(rate, cpp, card.boost);
  return {
    card, rule: best.rule, rate: best.rate, unit: unitOf(prog), program: prog, cpp, cents: c(best.rate), cap: best.cap,
    after: after ? { rate: after.rate, cents: c(after.rate) } : null,
    maybe: maybe.map(m => ({ ...m, cents: c(m.rate) })), channels: channels.map(ch => ({ ...ch, cents: c(ch.rate) })), skipped,
  };
}
/** 这张卡每美元值几美分（rate 倍 / 百分之几，按这张卡的积分估值和加成）；积分不认识 → null @param {State} state @param {Card} card @param {number} rate */
export function centsForCard(state, card, rate) {
  const prog = programOf(card);
  const cpp = prog ? cppOf(state, prog) : null;
  return cpp == null ? null : centsOf(rate, cpp, card.boost);
}
/** 这张卡是点数还是返现（「14x」还是「3%」） @param {Card} card */
export const unitForCard = card => unitOf(programOf(card));
/**
 * 在用的卡里不参与「用哪张卡」比较的有几张：没连资料库、自己也没写攒点规则（或者没选积分）的（页面说一声，免得以为漏了）
 * @param {State} state @returns {number}
 */
/** 在用的商店卡（资料库写着只在某一家店用）有几张：「用哪张卡」的类别比较不排它们，页面说一声 @param {State} state */
export const storeCardCount = state => /** @type {Card[]} */ (live(state, 'cards')).filter(c => c.status !== 'closed' && !!(product(c.product) || {}).store).length;
export function unrankedCount(state) {
  return /** @type {Card[]} */ (live(state, 'cards')).filter(c => c.status !== 'closed' && !str(c.product) && (!rulesOf(c).length || !programOf(c) || cppOf(state, programOf(c)) == null)).length;
}

/**
 * 卡片页「怎么攒点」：这张卡的每一条规则（资料库的；没连资料库的是自己写的），按倍数从大到小，只写着 other 的（基础倍数）放最后，
 * 每期自己填类别的放最前面（这一期要填）；一样大的照资料里的顺序。cents 含这张卡的 boost；积分不认识时是 null（页面只写倍数）。
 * pick：每期填的那条这一期填了什么；cap：上限和这一期自己记的花了多少（day 是今天）
 * @param {State} state @param {Card} card @param {string} [day] @returns {EarnRow[]}
 */
export function earnRows(state, card, day = '') {
  const rules = rulesOf(card);
  if (!rules.length) return [];
  const prog = programOf(card);
  const cpp = prog ? cppOf(state, prog) : null;
  const unit = unitOf(prog);
  const rank = (/** @type {EarnRule} */ r) => (r.pick ? 0 : r.cats.length > 0 && r.cats.every(c => c === 'other') ? 2 : 1);
  return rules
    .filter(r => r && positive(r.rate) && Array.isArray(r.cats) && activeRule(r, day))
    .map((rule, i) => ({ rule, i }))
    .sort((a, b) => rank(a.rule) - rank(b.rule) || b.rule.rate - a.rule.rate || a.i - b.i)
    .map(({ rule }) => ({
      rule, rate: rule.rate, unit, cents: cpp == null ? null : centsOf(rule.rate, cpp, card.boost),
      pick: rule.pick ? pickOn(card, rule, day) : null, cap: capOf(card, rule, day),
    }));
}

// ---------- 没连资料库的卡：自己写的攒点规则 ----------
/** 倍数的字：「5」「5%」「1.5x」；最多两位小数；读不出 → null @param {unknown} v */
function rateOf(v) {
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  const m = /^\s*(\d+(?:\.\d{1,2})?)\s*[x×%]?\s*$/i.exec(str(v));
  return m ? Number(m[1]) : null;
}
/**
 * 检查自己写的一条：倍数（返现是百分之几）大于 0、不超过 100、最多两位小数 → 不然 'earn.err.rate'；至少一个类别 → 不然 'earn.err.cats'。都对 → null
 * @param {{ rate?: unknown, cats?: unknown } | null | undefined} input @returns {string | null}
 */
export function validateEarnRule(input) {
  const x = isObj(input) ? input : {};
  const rate = rateOf(x.rate);
  if (rate == null || !(rate > 0 && rate <= 100) || Math.abs(rate * 100 - Math.round(rate * 100)) > 1e-6) return 'earn.err.rate';
  const cats = Array.isArray(x.cats) ? x.cats.filter(k => CAT_KEYS.has(k)) : [];
  if (!cats.length) return 'earn.err.cats';
  return null;
}
/** @param {Record<string, any>} x */
const cleanRule = x => {
  const rate = /** @type {number} */ (rateOf(x.rate));
  return { rate: Math.round(rate * 100) / 100, cats: [...new Set(x.cats.filter((/** @type {string} */ k) => CAT_KEYS.has(k)))], note: str(x.note).trim() };
};
/**
 * 加 / 改 / 删自己写的一条（没连资料库的卡才有：连着的用资料库的）。key 是 null = 加。返回存好的卡；卡不在了、连着资料库、检查不过、key 不对 → null
 * @param {State} state @param {unknown} cardId @param {string | null} key @param {{ rate?: unknown, cats?: unknown, note?: unknown } | null} input null = 删
 * @param {number} [now] @returns {Card | null}
 */
export function saveEarnRule(state, cardId, key, input, now = Date.now()) {
  const card = typeof cardId === 'string' ? own(own(state.data, 'cards'), cardId) : null;
  if (!card || card.deleted || str(card.product)) return null;
  const list = Array.isArray(card.earn) ? card.earn : [];
  if (key != null && !list.some(x => x.key === key)) return null;
  if (input == null) return key == null ? null : /** @type {Card} */ (writeRecord(state, 'cards', { ...card, earn: list.filter(x => x.key !== key) }, now));
  if (validateEarnRule(input)) return null;
  const rule = cleanRule(/** @type {any} */ (input));
  const earn = key == null ? [...list, { key: newId('er_'), ...rule }] : list.map(x => (x.key === key ? { ...x, ...rule } : x));
  return /** @type {Card} */ (writeRecord(state, 'cards', { ...card, earn }, now));
}
/** 没连资料库的卡攒的是哪种积分（PROGRAMS 的键；'' = 没选）。卡不在了、连着资料库、不认识的积分 → null @param {State} state @param {unknown} cardId @param {string} prog @param {number} [now] */
export function setProgram(state, cardId, prog, now = Date.now()) {
  const card = typeof cardId === 'string' ? own(own(state.data, 'cards'), cardId) : null;
  if (!card || card.deleted || str(card.product) || (prog && !program(prog))) return null;
  return /** @type {Card} */ (writeRecord(state, 'cards', { ...card, program: prog }, now));
}
