// @ts-check
// 福利追踪（规则见 docs/DATA_MODEL.md「期」）：一张卡要追踪哪些福利（资料库的 + 自己加的，去掉隐藏的）、每一项这一期的额度 / 用了多少 / 还剩多少 / 哪天重置，
// 福利页按重置日分组、概览的「快到期」「还剩多少」「今年回报」，以前每一期（能一直往前翻）、落在哪一期都不算的记录，记一笔 / 改一笔 / 删一笔、隐藏、自己加的福利。
//
// 一项福利是同一个 key 的几条规则（资料库改了额度、换了周期写成两条：前一条 until、后一条 from），每一条有自己的生效区间 [from, until]：
//   - 一期 = 那一条的周期（月、季、半年、年、卡年）里包含那天的那一段，再和它的生效区间取交集：规则在期中间开始 / 结束时，这一期就在那天开始 / 结束；
//     前后紧挨着的两条只是资格、说明、渠道变了（额度、周期、谁共用都一样，同一张卡，这张卡两条都有资格）时连成一段：同一期还是一份额度，换了说明那天不重新给；
//   - 今天这一期只用今天生效的那一条：以后才生效的规则不因为和这个季度重叠就提前用；
//   - 这一条在这一期结束、后面也没有接着的规则时，这一期没有「下一次重置」（resets 是 null，ends 是结束的那天）；
//   - 以前每一期按当时生效的那一条算（换了周期、额度的也是），以前记的每一笔按它的日期落在当时的那一期里。
// 卡做过产品变更（升级 / 降级，card.changes）：换之前那张卡的福利只算到换的前一天，换以后的从换的那天起，以前记的福利照样算在原来那张卡的福利下面。
// 算在哪一期一律按那一笔的日期（usage.date），不按记的时候。改数据的函数直接改传进来的 state（页面在 ctx.mutate 里调），记录经过 store.js 的 writeRecord / deletedRecord。
// 卡名、年费在这里自己取（不 import core/cards.js）：规则和 cards.js 的 cardName / cardFee 一样（name → 资料库的；fee → 资料库的 → null）。
import { writeRecord, deletedRecord, newId, live, PERIODS } from './store.js';
import { isObj, own, str, safeKey } from './util.js';
import { isDay, addDays, addYears, diffDays, cmpDay, maxDay, minDay } from './days.js';
import { readMoney, readNumber } from './money.js';
import { product, productBenefitDefs } from './catalog.js';
import { windowOf, anchorOf, CATALOG_PERIODS, ANCHORED, estimatedReset } from './periods.js';

/** @typedef {import('./store.js').State} State */
/** @typedef {import('./store.js').Card} Card */
/** @typedef {import('./store.js').Usage} Usage */
/** @typedef {import('./store.js').ExtraBenefit} ExtraBenefit */
/** @typedef {import('./store.js').Period} Period */
/** @typedef {import('./catalog.js').Def} Def */
/** @typedef {import('./periods.js').Win} Win */
/**
 * @typedef {{ key: string, name: any, period: Period, value?: number | null, count?: number | null, values?: Readonly<Record<string, number>>,
 *   from?: string, until?: string, prior?: boolean, stub?: boolean, note?: any, enroll?: boolean, worth?: number, who?: string, cond?: any, confirm?: string, src?: readonly string[], afterAnniv?: boolean, receipt?: boolean }} Version
 * stub：资料库写着「以前也有」（prior）的那一段——这张卡是这个产品、又早于最早那一条的日子。旧条款没核实：哪一天都不算生效（不倒填现在的额度、不分期），
 * 只用来认出那几天记的用量是「早于资料库写的条款」、算进那一年的回报、名字照写（产品变更以前就换走了的卡，这一项也还在「已结束的福利」里）
 * 一项福利的一条：资料库的 BenefitDef，或者自己加的福利变成的同样形状（name、note 是用户写的字，原样）
 */
/** @typedef {'ok' | 'needAnchor' | 'ended' | 'notYet' | 'available' | 'cooldown' | 'firstYear' | 'optIn' | 'optOut' | 'perUse'} BenefitState */
/**
 * @typedef {object} Status 一项福利这一期的样子（benefitStatus）
 * @property {Def} def
 * @property {Version | null} version  这一期生效的那条（ended：最后一条；notYet：最早要生效的那条，显示用）
 * @property {Win | null} win  这一期（和生效区间取过交集；一次性：from–until 整段；4 年一次在等的：从那几笔里最早的一天到能再用的前一天；没用过的 4 年一次、没有周年日的卡年 → null）
 * @property {string | null} resets  哪天重置（下一期的第一天：新规则从那天起也算）；一次性、4 年内能用的、这一期结束以后就没有了的 → null
 * @property {string} ends  这一期结束以后这个福利就没有了：最后一天（显示「哪天结束」，不说「下一次重置」）；不是 → ''
 * @property {string} starts  还没生效（notYet）：哪天开始；不是 → ''
 * @property {number | null} daysLeft  还有几天重置或结束（今天算一天：这一期最后一天是 1）；都没有 → null
 * @property {number} cap  这一期的额度：美元或张数
 * @property {'usd' | 'count'} unit
 * @property {number} used  这一期记的加起来（超出额度照样算：发卡行有时多给）
 * @property {number} left  还剩（不小于 0）
 * @property {boolean} full  用完了
 * @property {Usage[]} uses  这一期记的每一笔（新的在前）
 * @property {string} [optKey]  只有部分持卡人才有的：确认记在 card.opt 的哪个键（每期重新确认的是「key@这一期本来的第一天」，见 optKeyFor）
 * @property {BenefitState} state  ok；needAnchor 按卡年但不知道周年日（没填开卡日期）；ended 已经不提供；notYet 还没生效；
 *   4 年一次的 available（4 年内没用过）/ cooldown（用过了，resets 是能再用的那天）；firstYear 续卡以后才发的、现在是开卡那一年；
 *   optIn 只有部分持卡人才有（资料库的 who 不是 all：某一批开户 / 升级的、限时活动、个人定向），还没确认这张卡有没有；optOut 确认过没有；
 *   perUse 按每一笔合格的使用 / 预订算（period 'perUse'）：cap 是每一笔最多多少，uses 是生效期间记过的全部，left 就是 cap（不是一年的额度，没有「还剩」）
 */
/** @typedef {{ card: Card, status: Status }} Row 福利页、概览的一行 */
/** @typedef {{ win: Win, version: Version, cap: number, used: number, unit: 'usd' | 'count', uses: Usage[] }} PastPeriod 以前的一期 */

const FIRST = '1900-01-01', LAST = '2999-12-31';
/** 福利页、概览列的：能用的和在等 4 年的。needAnchor 只在卡片页提示填开卡日期，ended / notYet 哪里都不列（卡片页「已结束」里有入口看以前的） */
const LISTED = new Set(['ok', 'available', 'cooldown']);

// ---------- 卡（这个文件自己用的几个小函数：不 import cards.js） ----------
/** 没删除的卡；没有 → null @param {State} state @param {unknown} id @returns {Card | null} */
function liveCard(state, id) {
  const c = typeof id === 'string' ? own(own(state.data, 'cards'), id) : null;
  return c && !c.deleted ? c : null;
}
/** 在用的卡：正常持卡、刚开卡消费中（关掉的卡不再列在福利页和概览里，卡片页照样看得到以前用过的） @param {State} state @returns {Card[]} */
const openCards = state => /** @type {Card[]} */ (live(state, 'cards')).filter(c => c.status !== 'closed');
/** 卡名：自己起的名字 → 资料库的名字 @param {Card} card */
const nameOf = card => str(card.name).trim() || str(product(card.product)?.name);
/** 年费：自己写的 → 资料库的 → null（不知道） @param {Card} card @returns {number | null} */
function feeOf(card) {
  if (typeof card.fee === 'number') return card.fee;
  const p = product(card.product);
  return p && typeof p.fee === 'number' ? p.fee : null;
}
/** 几张卡排顺序：卡名、开卡日期、id（每台设备一样） @param {Card} a @param {Card} b */
const byCard = (a, b) => nameOf(a).localeCompare(nameOf(b), 'en') || cmpDay(a.openDate, b.openDate) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

// ---------- 一条规则的生效区间 ----------
/** 每一条是这张卡用过的哪一段产品（productSpans 的 from）：产品变更前后同一个 key 也是两份额度，不连成一期 @type {WeakMap<object, string>} */
const spanOf = new WeakMap();
/** 一条从哪天起、到哪天为止（没写 = 一直） @param {Version} v */
const fromOf = v => (isDay(v.from) ? v.from : FIRST);
/** @param {Version} v */
const untilOf = v => (isDay(v.until) ? v.until : LAST);
/** @param {Def} def @returns {Version[]} */
const versionsOf = def => (def && Array.isArray(def.versions) ? def.versions.filter(isObj) : []);
/** 这一条按哪种期算（认不出的按 year，和整理自己加的福利一样；资料库的还有 perUse） @param {Version} v @returns {Period} */
const periodOf = v => (CATALOG_PERIODS.includes(v.period) ? /** @type {Period} */ (v.period) : 'year');
/**
 * 这一条实际到哪天为止：它的 until，和后面开始的那条的前一天，取早的（资料里前一条忘了写 until 的，新的一开始旧的就不算了——和 versionOn 取 from 最晚的一样）
 * @param {Def} def @param {Version} v
 */
function endOf(def, v) {
  const f = fromOf(v);
  let end = untilOf(v);
  for (const x of versionsOf(def)) if (fromOf(x) > f && fromOf(x) <= end) end = addDays(fromOf(x), -1);
  return end;
}

/**
 * 卡用过的几张资料库的卡和各自的时间段：做过产品变更的，换之前那张卡到换的前一天，换以后的从换的那天起。
 * 没换过 → 一段（现在连着的，一直）。changes 里日期认不出的不算
 * @param {Card} card @returns {{ product: string, from: string, until: string }[]}
 */
function productSpans(card) {
  const ch = (Array.isArray(card.changes) ? card.changes : []).filter(x => isObj(x) && isDay(x.date)).slice().sort((a, b) => cmpDay(a.date, b.date));
  if (!ch.length) return [{ product: str(card.product), from: FIRST, until: LAST }];
  const out = [];
  let from = FIRST;
  for (const x of ch) { out.push({ product: str(x.from), from, until: addDays(x.date, -1) }); from = x.date; }
  out.push({ product: str(card.product), from, until: LAST });
  return out;
}
/**
 * 资料库写着「以前也有」的那一条（prior）在一段时间里（这张卡是这个产品的日子）早于它的那一段 → stub；没有这一段（产品变更以后才换成它）→ null
 * @param {Version} v @param {string} from @param {string} until @returns {Version | null}
 */
function priorStub(v, from, until) {
  if (!v.prior || !isDay(v.from)) return null;
  const u = minDay(until, addDays(v.from, -1));
  if (cmpDay(from, u) > 0) return null;
  const { prior, from: f0, ...rest } = v;
  void prior; void f0;
  return { ...rest, ...(from === FIRST ? {} : { from }), until: u, stub: true };
}
/** 一条规则限在一段时间里（产品变更前后）：和原来的生效区间取交集；没有交集 → null @param {Version} v @param {string} from @param {string} until @returns {Version | null} */
function clampTo(v, from, until) {
  if (from === FIRST && until === LAST) return v;
  const f = maxDay(fromOf(v), from), u = minDay(untilOf(v), until);
  if (cmpDay(f, u) > 0) return null;
  return { ...v, ...(f === FIRST ? {} : { from: f }), ...(u === LAST ? {} : { until: u }) };
}

// ---------- 一张卡有哪些福利 ----------
/** 自己加的福利变成和资料库一样的一条 @param {ExtraBenefit} x @returns {Version} */
const extraVersion = x => ({ key: x.key, name: x.name, value: x.value, count: x.count, period: x.period, note: x.note, ...(x.voucher === true ? { voucher: true } : {}) });
/**
 * 资料库的 + 自己加的，不管隐藏没隐藏。现在连着的那张卡的福利在前（照资料库的顺序），产品变更以前那几张卡才有的接在后面；
 * 同一个 key 在换之前、换之后都有的合成一项（各自限在自己的时间段里）
 * @param {Card} card @returns {Def[]}
 */
function allDefs(card) {
  /** @type {Map<string, Def>} */
  const byKey = new Map();
  for (const span of productSpans(card).reverse()) {
    for (const d of productBenefitDefs(product(span.product))) {
      const vs = d.versions.flatMap(v => [clampTo(v, span.from, span.until), priorStub(v, span.from, span.until)]).filter(Boolean);
      if (!vs.length) continue;
      for (const v of vs) spanOf.set(/** @type {object} */ (v), span.from);
      const cur = byKey.get(d.key);
      if (cur) cur.versions.push(...vs); else byKey.set(d.key, { key: d.key, source: 'catalog', versions: vs });
    }
  }
  const defs = [...byKey.values()];
  for (const d of defs) d.versions.sort((a, b) => cmpDay(fromOf(a), fromOf(b)));
  const seen = new Set(defs.map(d => d.key));
  for (const x of Array.isArray(card.extra) ? card.extra : []) {
    // 自己加的 key 是 x_ 开头的随机字，不会和资料库的撞；真撞了（手改过的数据）资料库的那项算数，一个 key 只有一项
    if (!isObj(x) || !safeKey(x.key) || seen.has(x.key)) continue;
    seen.add(x.key);
    defs.push({ key: x.key, source: 'extra', versions: [extraVersion(x)] });
  }
  return defs;
}
/**
 * 这张卡的福利：资料库的（productBenefitDefs，同一个 key 的几条合成一项）+ 自己加的（card.extra，每个一项、只有一条），
 * 默认去掉隐藏的（card.hidden）；hidden: true 只要隐藏的（「已隐藏（N）」）
 * @param {Card} card @param {{ hidden?: boolean }} [opts] @returns {Def[]}
 */
export function benefitDefs(card, { hidden = false } = {}) {
  if (!card) return [];
  const hid = new Set(Array.isArray(card.hidden) ? card.hidden : []);
  return allDefs(card).filter(d => hid.has(d.key) === hidden);
}

// ---------- 哪天按哪一条、哪一期 ----------
/** day 那天生效的那一条（from ≤ day ≤ 实际的最后一天 endOf；重叠的取 from 最晚的）；那天没有 → null @param {Def} def @param {string} day @returns {Version | null} */
export function versionOn(def, day) {
  /** @type {Version | null} */
  let best = null;
  if (!isDay(day)) return null;
  // 到 endOf 为止：后面开始的那条把这一条截断了，那条结束以后这一条也不会再算（中间停了）
  for (const v of versionsOf(def)) if (!v.stub && fromOf(v) <= day && day <= endOf(def, v) && (!best || fromOf(v) >= fromOf(best))) best = v;
  return best;
}
/**
 * 和一期有重叠的里 from 最晚的那一条（以前的写法：一期里生效过的最新的规则）；没有 → null。
 * 算这一期用 versionOn（那天生效的），这个只给要「这一段时间里有没有这个福利」的地方用
 * @param {Def} def @param {Win | null | undefined} win @returns {Version | null}
 */
export function versionIn(def, win) {
  if (!win) return null;
  /** @type {Version | null} */
  let best = null;
  for (const v of versionsOf(def)) {
    if (v.stub || fromOf(v) > win.end || untilOf(v) < win.start) continue;
    if (!best || fromOf(v) >= fromOf(best)) best = v;
  }
  return best;
}
/** day 那天最近的一条：那天生效的 → 那天以前最后开始的 → 第一条（还没生效）→ null（显示用：记错了日子的那一笔按哪种单位写） @param {Def} def @param {string} day */
function nearestVersion(def, day) {
  const vs = versionsOf(def);
  return versionOn(def, day) || vs.filter(v => fromOf(v) <= day).pop() || vs[0] || null;
}

/** 按周期重置的几种：这几种前后两条额度一样时能连成一期（一次性的、按次的、4 年一次的照各自的规矩） */
const JOINABLE = new Set(['month', 'quarter', 'half', 'year', 'cardYear', 'statementYear']);
/** 月份额度（values）一样：键、数都一样 @param {any} a @param {any} b */
const sameValues = (a, b) => {
  const ka = isObj(a) ? Object.keys(a).sort() : [], kb = isObj(b) ? Object.keys(b).sort() : [];
  return ka.length === kb.length && ka.every((k, i) => k === kb[i] && a[k] === b[k]);
};
/** 两条是同一份额度：周期、金额 / 张数、按月份给的、谁共用、是不是券、续卡后才发都一样（真调额、换周期的不是） @param {Version} a @param {Version} b */
const sameAllowance = (a, b) => periodOf(a) === periodOf(b) && a.value === b.value && a.count === b.count && sameValues(a.values, b.values)
  && str(/** @type {any} */ (a).holder) === str(/** @type {any} */ (b).holder) && !!(/** @type {any} */ (a).voucher) === !!(/** @type {any} */ (b).voucher) && !!a.afterAnniv === !!b.afterAnniv;
/** 这张卡有没有这一条的资格：所有人都有的；只有部分持卡人才有的要确认过这张卡有（card.opt[key] === true）；每期重新确认的不连成一期 @param {Card} card @param {Def} def @param {Version} v */
const eligibleFor = (card, def, v) => !partial(v) || (v.confirm !== 'period' && !!card.opt && own(card.opt, def.key) === true);
/**
 * 和 v 连成同一份额度的那几条的整段：往前、往后一条条接（紧挨着、同一份额度、同一段产品、这张卡两条都有资格）。
 * 较早那一批已经有资格的跨过换说明那天还是同一期；那天才第一次有资格的（没确认过前一条）从那天起算，不把以前不适用的用量算进来
 * @param {Card} card @param {Def} def @param {Version} v @returns {{ from: string, end: string }}
 */
function joinedSpan(card, def, v) {
  let from = fromOf(v), end = endOf(def, v);
  if (def.source !== 'catalog' || !JOINABLE.has(periodOf(v))) return { from, end };
  /** @param {Version} a @param {Version} b */
  const joins = (a, b) => sameAllowance(a, b) && spanOf.get(a) === spanOf.get(b) && eligibleFor(card, def, a) && eligibleFor(card, def, b);
  // 最多接 50 条：资料写错了也不会一直找下去
  for (let cur = v, i = 0; from !== FIRST && i < 50; i++) {
    const prev = versionOn(def, addDays(from, -1));
    if (!prev || prev === cur || endOf(def, prev) !== addDays(from, -1) || !joins(prev, cur)) break;
    from = fromOf(prev); cur = prev;
  }
  for (let cur = v, i = 0; end !== LAST && i < 50; i++) {
    const next = versionOn(def, addDays(end, 1));
    if (!next || next === cur || fromOf(next) !== addDays(end, 1) || !joins(cur, next)) break;
    end = endOf(def, next); cur = next;
  }
  return { from, end };
}

/**
 * day 那天按 v 这一条的一期：周期的那一段和 v 的生效区间取交集（规则在期中间开始 / 结束，这一期就在那天开始 / 结束）；
 * 只是资格、说明、渠道换了的前后几条连成一段再取交集（joinedSpan）。一次性的是 from–until 整段；4 年一次的、没有周年日的卡年 → null
 * @param {Card} card @param {Def} def @param {Version} v @param {string} day @returns {Win | null}
 */
function winOf(card, def, v, day) {
  const p = periodOf(v), end = endOf(def, v);
  // 一次性的、按每笔算的：整段生效期间就是「这一期」
  if (p === 'once' || p === 'perUse') return { start: fromOf(v), end };
  if (p === '4y') return null;
  const w = windowOf(p, day, { anchor: anchorOf(card) });
  if (!w) return null;
  const j = joinedSpan(card, def, v);
  return { start: maxDay(w.start, j.from), end: minDay(w.end, j.end) };
}
/**
 * 这一期结束以后：下一天还有规则（这一条的下一期、或者换了的新规则）→ 那天重置；没有了 → 这个福利在这一期的最后一天结束（ends）。
 * 一次性的：后面接着有新规则的，新规则那天起另算一份（那天「重置」：这一份没用完的到这一期最后一天作废，快到期照样提醒）；没有的写结束的那天。
 * 按次的（perUse）没有一份额度可言：后面接着新规则的不写结束
 * @param {Def} def @param {Version} v @param {Win} win @returns {{ resets: string | null, ends: string }}
 */
function afterWin(def, v, win) {
  if (win.end === LAST) return { resets: null, ends: '' };
  const next = addDays(win.end, 1);
  if (periodOf(v) === 'once') return versionOn(def, next) ? { resets: next, ends: '' } : { resets: null, ends: win.end };
  if (periodOf(v) === 'perUse') return { resets: null, ends: versionOn(def, next) ? '' : win.end };
  // 这一期可能连着后面换了说明的几条（joinedSpan）：看下一天还有没有规则，不看 v 自己到哪天
  return versionOn(def, next) ? { resets: next, ends: '' } : { resets: null, ends: win.end };
}

/**
 * 这一期的额度：资料库按月份给了不一样的（values，键是一期开始的月份 '1'–'12'）→ value（美元）→ count（张数）；都没有 → 0
 * @param {Version | null} v @param {string} start 一期开始的那天
 */
function capOf(v, start) {
  if (!v) return 0;
  const byMonth = isObj(v.values) && isDay(start) ? own(v.values, String(+start.slice(5, 7))) : undefined;
  const n = [byMonth, v.value, v.count].find(x => typeof x === 'number' && Number.isFinite(x));
  return n != null && n > 0 ? n : 0;
}
/**
 * 一期的额度，按月份给的（values）看这一期没被生效区间截短以前的第一天：季度中间开始的规则，这一期按那个季度的第一个月取
 * @param {Card} card @param {Version | null} v @param {string} start 这一期（截短以后）的第一天
 */
function capFor(card, v, start) {
  if (!v) return 0;
  const p = periodOf(v);
  const whole = p === 'once' || p === '4y' || p === 'perUse' ? null : windowOf(p, start, { anchor: anchorOf(card) });
  return capOf(v, whole ? whole.start : start);
}
/** 美元还是张数：有 value 是美元；只有 count 是张数 @param {Version | null} v @returns {'usd' | 'count'} */
const unitOf = v => (v && v.value == null && v.count != null ? 'count' : 'usd');

// ---------- 记过的每一笔 ----------
/** 两位小数以内（加起来的 0.1 + 0.2 这种零头去掉） @param {number} n */
const cents = n => Math.round(n * 100) / 100;
/** 这张卡这一项记过的（没删除的，没排顺序） @param {State} state @param {string} cardId @param {string} key @returns {Usage[]} */
const usesFor = (state, cardId, key) => /** @type {Usage[]} */ (live(state, 'usage')).filter(u => u.card === cardId && u.benefit === key);
/** @param {Usage[]} uses */
const sumOf = uses => cents(uses.reduce((s, u) => s + (Number(u.amount) || 0), 0));
/** 日期落在这一期里的（日期认不出的哪一期都不算） @param {Win} win */
const inWin = win => (/** @type {Usage} */ u) => isDay(u.date) && u.date >= win.start && u.date <= win.end;
/** 新的在前：日期、记的先后、id（每台设备一样）；日期认不出的放最后 @param {Usage} a @param {Usage} b */
function newestFirst(a, b) {
  const da = isDay(a.date), db = isDay(b.date);
  if (da !== db) return da ? -1 : 1;
  return (da ? cmpDay(b.date, a.date) : 0) || (b.createdAt || 0) - (a.createdAt || 0) || (a.id < b.id ? 1 : a.id > b.id ? -1 : 0);
}

/**
 * 4 年一次的：记过的几笔（已经过滤到 day 以前）从最近的一笔往前分段——每段是最近的一笔 last 和它往前 4 年以内的几笔，
 * 能再用的日子是 last + 4 年（DATA_MODEL「期」：上次用的那天 + 4 年）。一张卡分两次报销（$100 + $20）还是一段，两笔都算用掉的。
 * 返回近的在前：[{ win: { start: 这段最早的一笔, end: 能再用的前一天 }, resets, uses（新的在前）}]
 * @param {Usage[]} uses
 * @returns {{ win: Win, resets: string | null, uses: Usage[] }[]}
 */
function cooldowns(uses) {
  const asc = uses.slice().sort((a, b) => cmpDay(a.date, b.date));
  const out = [];
  for (let i = asc.length - 1; i >= 0;) {
    const last = asc[i].date, floor = addYears(last, -4);
    let j = i;
    while (j > 0 && cmpDay(asc[j - 1].date, floor) > 0) j--;
    const resets = addYears(last, 4) || null;
    out.push({ win: { start: asc[j].date, end: resets ? addDays(resets, -1) : LAST }, resets, uses: asc.slice(j, i + 1).sort(newestFirst) });
    i = j - 1;
  }
  return out;
}
/** 这一段 4 年按哪条算：最近那一笔那天生效的；那天没有就是和这段重叠的 @param {Def} def @param {{ win: Win, uses: Usage[] }} c */
const coolVersion = (def, c) => versionOn(def, c.uses[0].date) || versionIn(def, c.win);

/**
 * 拼出一项的样子
 * @param {Card} card @param {Def} def @param {Version | null} v @param {Win | null} win @param {string | null} resets @param {string} day @param {Usage[]} uses @param {BenefitState} state
 * @param {{ ends?: string, starts?: string }} [more]
 * @returns {Status}
 */
function make(card, def, v, win, resets, day, uses, state, { ends = '', starts = '' } = {}) {
  const cap = capFor(card, v, win ? win.start : day), used = sumOf(uses);
  const until = resets || (ends ? addDays(ends, 1) : '');
  return {
    def, version: v, win, resets, ends, starts, daysLeft: until && until > day ? diffDays(day, until) : null,
    cap, unit: unitOf(v), used, left: Math.max(0, cents(cap - used)), full: used >= cap, uses, state,
  };
}

/** 这一条只有部分持卡人才有（资料库的 who 不是 all） @param {Version | null} v */
export const partial = v => !!v && typeof (/** @type {any} */ (v)).who === 'string' && (/** @type {any} */ (v)).who !== 'all';
/** 能用的几种（optIn / optOut 只看这几种：已经结束的、还没开始的照旧） */
const LIVE = new Set(['ok', 'needAnchor', 'available', 'cooldown', 'firstYear', 'perUse']);

/**
 * 确认记在哪个键：一般是福利的 key（确认一次一直算）；资料库写着每期重新确认的（confirm: 'period'：每年订一次合格的住宿才解锁那种）
 * 是「key@这一期本来的第一天」（没被生效日截短的：资料以后更正 from，已经确认的那一期不作废）——这一期确认了不带到下一期，下一期没确认又是要确认的
 * @param {Def} def @param {Version | null} v @param {Win | null} win
 */
export function optKeyFor(def, v, win) {
  if (!v || v.confirm !== 'period' || !win) return def.key;
  const whole = windowOf(periodOf(v), win.start);
  return def.key + '@' + (whole ? whole.start : win.start);
}
/** 这张卡哪一期确认过有（每期重新确认的看任何一期） @param {Card} card @param {string} key */
const confirmedEver = (card, key) => !!card.opt && Object.keys(card.opt).some(k => (k === key || k.startsWith(key + '@')) && card.opt[k] === true);

/**
 * 一项福利这一期的样子。资料库里只有部分持卡人才有的（who 是 cohort / promo / targeted / qualify：某一批开户或升级的、限时活动、个人定向 offer、满足条件才有），
 * 用户确认过这张卡有（card.opt[optKey] === true）才算额度：未确认是 optIn、没有是 optOut；福利页仍展示资格说明，概览不计入。
 * @param {State} state @param {Card} card @param {Def} def @param {string} day
 * @returns {Status}
 */
export function benefitStatus(state, card, def, day) {
  const st = periodStatus(state, card, def, day);
  if (def.source === 'catalog' && partial(st.version) && LIVE.has(st.state)) {
    const optKey = optKeyFor(def, st.version, st.win);
    const o = card.opt && own(card.opt, optKey);
    if (o === true && st.version?.optGroup) {
      const group = st.version.optGroup;
      const conflict = allDefs(card).some(d => d.key !== def.key && card.opt?.[d.key] === true && d.versions.some(v => v.optGroup === group));
      if (conflict) return { ...st, optKey, state: 'optIn' };
    }
    if (o !== true) return { ...st, optKey, state: o === false ? 'optOut' : 'optIn' };
    return { ...st, optKey };
  }
  return st;
}

/** 这一期是开卡的那一个卡年、这一条又是续卡后才发的 @param {Card} card @param {any} v @param {Win} win */
const firstYear = (card, v, win) => !!(v && v.afterAnniv) && isDay(card.openDate) && win.start <= card.openDate;

/**
 * 一项福利这一期的样子（day 是今天，页面传 todayDay()）：只用 day 那天生效的那一条（versionOn）。
 * 那天没有生效的：以后有要开始的 → notYet（starts 是哪天开始）；不然 → ended（ends 是最后一天）。
 * 额度：那一条的 values[一期开始的月份] → value → count；用了多少：日期落在这一期里、没删除的那几笔加起来；还剩 = 额度 − 用了（不小于 0）。
 * 4 年一次的：day 以前（含）4 年内用过 → cooldown（resets = 最近那一笔 + 4 年）；没用过 → available（win、resets 是 null）。记成以后日子的那笔，到了那天才算
 * @param {State} state @param {Card} card @param {Def} def @param {string} day
 * @returns {Status}
 */
function periodStatus(state, card, def, day) {
  const mine = usesFor(state, card.id, def.key);
  const v = versionOn(def, day);
  if (!v) {
    const vs = versionsOf(def);
    const later = vs.filter(x => fromOf(x) > day).sort((a, b) => cmpDay(fromOf(a), fromOf(b)))[0];
    if (later) return make(card, def, later, null, null, day, [], 'notYet', { starts: fromOf(later) });
    // 最后一条：实际到得最晚的（endOf：被后面那条截断的按截断的那天）
    const last = vs.slice().sort((a, b) => cmpDay(endOf(def, a), endOf(def, b))).pop() || null;
    const end = last ? endOf(def, last) : LAST;
    return make(card, def, last, null, null, day, [], 'ended', { ends: end !== LAST ? end : '' });
  }
  const period = periodOf(v);
  if (period === '4y') {
    const [cur] = cooldowns(mine.filter(u => isDay(u.date) && u.date <= day && versionOn(def, u.date)));
    if (cur && (!cur.resets || cur.resets > day)) return make(card, def, coolVersion(def, cur) || v, cur.win, cur.resets, day, cur.uses, 'cooldown');
    return make(card, def, v, null, null, day, [], 'available');
  }
  if (period === 'perUse') {
    // 按每一笔合格的使用 / 预订：每笔最多 cap，没有一段时间的额度——「还剩」就是 cap，不会用完、不重置；生效期间记过的都列出来
    const span = /** @type {Win} */ (winOf(card, def, v, day));
    const st = make(card, def, v, span, null, day, mine.filter(inWin(span)).sort(newestFirst), 'perUse', { ends: afterWin(def, v, span).ends });
    return { ...st, left: st.cap, full: false };
  }
  if (ANCHORED.includes(period) && !anchorOf(card)) return make(card, def, v, null, null, day, [], 'needAnchor');
  const win = /** @type {Win} */ (winOf(card, def, v, day));
  // 续卡以后才发的（周年房券、同伴票、周年里程：资料里 afterAnniv: true）：开卡的那一个卡年里没有，第一张在第一个周年日以后才发。
  // 不当成「剩 1 张」：不然开卡第一年福利页、概览一直催着去用一张还没有的券。resets 是第一个周年日（页面写「那天以后才发」）
  if (firstYear(card, v, win)) return make(card, def, v, win, addDays(win.end, 1) || null, day, [], 'firstYear');
  const { resets, ends } = afterWin(def, v, win);
  return make(card, def, v, win, resets, day, mine.filter(inWin(win)).sort(newestFirst), 'ok', { ends });
}

/**
 * 一张卡所有福利的样子（卡片页；关掉的卡也能看）。ended、notYet、optIn、optOut 的不列；hidden: true 只看隐藏的
 * @param {State} state @param {Card} card @param {string} day @param {{ hidden?: boolean }} [opts] @returns {Status[]}
 */
export function cardStatuses(state, card, day, { hidden = false } = {}) {
  return benefitDefs(card, { hidden }).map(def => benefitStatus(state, card, def, day)).filter(s => !['ended', 'notYet', 'optIn', 'optOut'].includes(s.state));
}
/**
 * 已经结束的福利（卡片页「已结束的福利」：看以前每一期、找回记错的那一笔）：在这张卡的时间里有过、现在 ended 的（产品变更以前那张卡的也在这里）。
 * 只有部分持卡人才有、又没确认过有的不列
 * @param {State} state @param {Card} card @param {string} day @returns {Status[]}
 */
export function endedStatuses(state, card, day) {
  const open = isDay(card.openDate) ? card.openDate : FIRST;
  return benefitDefs(card).map(def => benefitStatus(state, card, def, day))
    .filter(s => s.state === 'ended' && versionsOf(s.def).some(v => untilOf(v) >= open) && !(partial(s.version) && !confirmedEver(card, s.def.key)));
}
/**
 * 只有部分持卡人才有、要确认的（卡片页「可能有的福利」）：optIn 还没确认的、optOut 说了没有的。隐藏了的不列
 * @param {State} state @param {Card} card @param {string} day @returns {Status[]}
 */
export function optStatuses(state, card, day) {
  return benefitDefs(card).map(def => benefitStatus(state, card, def, day)).filter(s => s.state === 'optIn' || s.state === 'optOut');
}
/**
 * 确认这张卡有没有这一项（只有部分持卡人才有的）：true 有（开始追踪）、false 没有、null 改回没确认。卡不在了、key 不对 → null
 * @param {State} state @param {unknown} cardId @param {unknown} key @param {boolean | null} value @param {number} [now] @returns {Card | null}
 */
export function setOpt(state, cardId, key, value, now = Date.now()) {
  const card = liveCard(state, cardId);
  if (!card || !safeKey(key)) return null;
  const opt = { ...(isObj(card.opt) ? card.opt : {}) };
  if (value === true || value === false) opt[key] = value; else delete opt[key];
  // 同一份优惠按激活时间分月／季两档，不能同时确认两档、把额度加两遍。
  if (value === true) {
    const defs = allDefs(card), selected = defs.find(d => d.key === key);
    const groups = new Set((selected ? selected.versions : []).map(v => v.optGroup).filter(Boolean));
    if (groups.size) for (const d of defs) if (d.key !== key && d.versions.some(v => groups.has(v.optGroup))) opt[d.key] = false;
  }
  return /** @type {Card} */ (writeRecord(state, 'cards', { ...card, opt }, now));
}

/** 这一项福利是券（资料库的 voucher: true，或者自己加的按张数、勾了「一张张记」的）：一张张记（core/vouchers.js），不按张数记 @param {Def | null | undefined} def */
export const isVoucherDef = def => !!def && Array.isArray(def.versions) && def.versions.some(v => isObj(v) && /** @type {any} */ (v).voucher === true);

/**
 * 福利页、概览用的：在用的卡（正常持卡、刚开卡消费中，没删除；AU 副卡不算）所有没隐藏的福利里能用的（ok、available）和在等 4 年的（cooldown）。
 * 券（isVoucherDef）不在这里：一张张的券有自己的到期日，由 core/vouchers.js 的 voucherRows 列
 * 按卡名排，一张卡里照资料库的顺序（自己加的在后）
 * @param {State} state @param {string} day @returns {Row[]}
 */
export function allStatuses(state, day) {
  /** @type {Row[]} */
  const rows = [];
  for (const card of openCards(state).sort(byCard)) {
    // AU 副卡的额度是主卡账户的（主卡多半是家人的，钱夹里没有）：不算进福利页、概览的「还剩」「快到期」，卡片页照样能看、能记
    if (card.au) continue;
    for (const def of benefitDefs(card)) {
      if (isVoucherDef(def)) continue;
      if (def.versions.some(v => v.receipt)) continue;
      const status = benefitStatus(state, card, def, day);
      if (LISTED.has(status.state)) rows.push({ card, status });
    }
  }
  return rows;
}

/**
 * 福利页的完整目录：AU、按次福利、缺日期、待确认资格都保留，只排除已经结束的项目。
 * 概览仍用 allStatuses 的可计入额度，不能因增加展示把共享账户的 AU 额度再加一份。
 * @param {State} state @param {string} day @returns {Row[]}
 */
export function benefitInventory(state, day) {
  const rows = [];
  for (const card of openCards(state).sort(byCard)) for (const def of benefitDefs(card)) {
    const status = benefitStatus(state, card, def, day);
    if (status.state !== 'ended') rows.push({ card, status });
  }
  return rows;
}

/** 这一期到哪天为止还能用：重置的那天，或者结束的第二天；都没有 → null @param {Status} s */
export const expiresOf = s => s.resets || (s.ends ? addDays(s.ends, 1) : null);

/**
 * 按哪天重置（或者结束）分组、从早到晚（福利页）：[{ resets, ends, approx, rows }]；resets 是那一组的日子（结束的福利是结束的第二天），
 * ends：这一组全是这一期结束以后就没有了的（组名写「哪天结束」）；approx：重置日只是推算的（账单年度，组名写「约」），
 * 和同一天确定重置的分开放。没有日子的（一次性、4 年内能用的）放最后。组里按卡名排
 * @param {Row[]} rows @returns {{ resets: string | null, ends: boolean, approx: boolean, rows: Row[] }[]}
 */
export function byReset(rows) {
  /** @type {Map<string, { resets: string | null, approx: boolean, list: Row[] }>} */
  const groups = new Map();
  for (const r of rows) {
    const resets = expiresOf(r.status), approx = !!r.status.resets && estimatedReset(r.status.version && r.status.version.period);
    const k = (resets || '') + (approx ? '~' : '');
    const g = groups.get(k);
    if (g) g.list.push(r); else groups.set(k, { resets, approx, list: [r] });
  }
  return [...groups.values()]
    .sort((a, b) => (a.resets === b.resets ? Number(a.approx) - Number(b.approx) : a.resets === null ? 1 : b.resets === null ? -1 : cmpDay(a.resets, b.resets)))
    // sort 是稳定的：同一张卡的几项还是资料库的顺序
    .map(({ resets, approx, list }) => ({ resets, ends: !!resets && list.every(r => !r.status.resets && !!r.status.ends), approx, rows: list.slice().sort((x, y) => byCard(x.card, y.card)) }));
}

/**
 * 快到期的（概览）：还有剩、within 天以内重置或者结束的（还有几天按 daysLeft 算：今天算一天），按日子、卡名排。
 * 只看 ok 的：4 年一次在等的用不了，没用过的不会过期
 * @param {Row[]} rows @param {string} day @param {number} [within] @returns {Row[]}
 */
export function expiring(rows, day, within = 31) {
  return rows.filter(r => r.status.state === 'ok' && r.status.left > 0 && expiresOf(r.status) && diffDays(day, /** @type {string} */ (expiresOf(r.status))) <= within)
    .sort((a, b) => cmpDay(/** @type {string} */ (expiresOf(a.status)), /** @type {string} */ (expiresOf(b.status))) || byCard(a.card, b.card));
}

/**
 * 还剩多少（概览的三个数之一）：{ usd: 还剩的美元加起来, items: 几项没用完 }。按张数的只算项数、不算钱；4 年一次在等的用不了，不算
 * @param {Row[]} rows @returns {{ usd: number, items: number }}
 */
export function leftTotal(rows) {
  let usd = 0, items = 0;
  for (const { status: s } of rows) {
    if ((s.state !== 'ok' && s.state !== 'available') || !(s.left > 0)) continue;
    items++;
    if (s.unit === 'usd') usd += s.left;
  }
  return { usd: cents(usd), items };
}

/**
 * 以前的每一期（记一笔的面板「以前」、已结束的福利）：近的在前，最多 n 期，more = 更早的还有。从这一期的前一天（没有这一期的从今天）往回走：
 * 每一天按那天生效的那一条算它的一期（和生效区间取交集：换了周期、额度的，各期按各自的规则）；那天没有规则的（中间停了一段）跳到前一条结束的那天。
 * 最早到开卡那一期；没填开卡日期的到记过的最早一笔那一期（不然一直翻到 1900 年）。续卡以后才发的，开卡那一年不列。
 * 每一期带着记的每一笔（新的在前），能展开改、删。4 年一次的：以前用过的每一段 4 年。没有周年日的卡年 → 没有
 * @param {State} state @param {Card} card @param {Def} def @param {string} day @param {number} [n]
 * @returns {{ rows: PastPeriod[], more: boolean }}
 */
export function historyPage(state, card, def, day, n = 8) {
  const all = pastPeriods(state, card, def, day, n + 1);
  return { rows: all.slice(0, n), more: all.length > n };
}
/**
 * 以前的每一期，最多 max 期（Infinity：全部，strayUses 用来看哪几笔落在了某一期里）
 * @param {State} state @param {Card} card @param {Def} def @param {string} day @param {number} max
 * @returns {PastPeriod[]}
 */
function pastPeriods(state, card, def, day, max) {
  const mine = usesFor(state, card.id, def.key);
  /** @type {PastPeriod[]} */
  const out = [];
  const now = periodStatus(state, card, def, day);
  // 按每笔算的没有「以前几期」：记过的都在现在这一段里（已经结束的，记一笔的面板直接列全部）
  if (now.version && periodOf(now.version) === 'perUse') return out;
  if (now.version && periodOf(now.version) === '4y') {
    const all = cooldowns(mine.filter(u => isDay(u.date) && u.date <= day && versionOn(def, u.date)));
    // 还在等的那一段是「这一期」，不算以前；福利已经结束（或者还没再开始）的没有这一期，用过的每一段都是以前
    const past = all.length && now.state === 'cooldown' && (!all[0].resets || all[0].resets > day) ? all.slice(1) : all;
    for (const c of past) {
      if (out.length >= max) break;
      const v = coolVersion(def, c);
      if (v) out.push({ win: c.win, version: v, cap: capFor(card, v, c.win.start), used: sumOf(c.uses), unit: unitOf(v), uses: c.uses });
    }
    return out;
  }
  const floor = isDay(card.openDate) ? card.openDate : mine.map(u => u.date).filter(isDay).sort(cmpDay)[0];
  if (!floor) return out;
  // 从哪天往回找：这一期的前一天；没有这一期（结束了、还没开始）的从今天
  let cursor = now.win && (now.state === 'ok' || now.state === 'firstYear') ? addDays(now.win.start, -1) : day;
  // 最多看 2000 天、期（按月的 160 多年）：资料写错了也不会一直找下去
  for (let i = 0; cursor && cursor >= floor && out.length < max && i < 2000; i++) {
    const v = versionOn(def, cursor);
    if (!v) {
      // 那天没有这个福利：跳到前一条结束的那天（中间停过一段）；更早的也没有就停
      const c = cursor;
      const prev = versionsOf(def).map(x => endOf(def, x)).filter(e => e < c).sort(cmpDay).pop();
      if (!prev) break;
      cursor = prev;
      continue;
    }
    if (periodOf(v) === '4y' || (ANCHORED.includes(periodOf(v)) && !anchorOf(card))) break;
    const win = /** @type {Win} */ (winOf(card, def, v, cursor));
    if (firstYear(card, v, win)) break;          // 开卡的那一个卡年没有续卡后才发的东西，也没有更早的
    const uses = mine.filter(inWin(win)).sort(newestFirst);
    out.push({ win, version: v, cap: capFor(card, v, win.start), used: sumOf(uses), unit: unitOf(v), uses });
    cursor = addDays(win.start, -1);
  }
  return out;
}
/**
 * 以前几期（historyPage 的 rows，旧的写法：[{ win, cap, used, unit }]）
 * @param {State} state @param {Card} card @param {Def} def @param {string} day @param {number} [n]
 * @returns {{ win: Win, cap: number, used: number, unit: 'usd' | 'count' }[]}
 */
export function history(state, card, def, day, n = 8) {
  return historyPage(state, card, def, day, n).rows.map(p => ({ win: p.win, cap: p.cap, used: p.used, unit: p.unit }));
}

/** prior：早于资料库写的最早那一条、那一条写着以前也有（旧条款没核实）——不是日期填错了 @typedef {'date' | 'early' | 'off' | 'prior' | 'later' | 'first' | 'anchor'} StrayWhy */
/**
 * 落在哪一期都不算的记录（日期填错了）：记一笔的面板最下面「不在任何一期里的记录」，能找到、改日期或者删掉。新的在前。
 * why：date 日期认不出；early 早于开卡日期；off 那天这个福利不在生效期间（还没开始、已经结束、产品变更以前 / 以后那张卡没有）；
 * later 记成了这一期以后的日子；first 续卡以后才发的、记在了开卡那一年；anchor 按卡年算、卡没填开卡日期（填了就能算进去）
 * @param {State} state @param {Card} card @param {Def} def @param {string} day 今天
 * @returns {{ use: Usage, why: StrayWhy }[]}
 */
export function strayUses(state, card, def, day) {
  const now = periodStatus(state, card, def, day);
  const placed = new Set(now.uses.map(u => u.id));
  for (const p of pastPeriods(state, card, def, day, Infinity)) for (const u of p.uses) placed.add(u.id);
  const open = isDay(card.openDate) ? card.openDate : '';
  // 按每笔算的：生效期间里的每一笔都算（结束了的那几笔也是，不当成「不在任何一期里」）
  const vs = versionsOf(def);
  if (vs.some(x => periodOf(x) === 'perUse')) for (const u of usesFor(state, card.id, def.key)) if (isDay(u.date) && versionOn(def, u.date) && !(open && u.date < open)) placed.add(u.id);
  /** @param {Usage} u @returns {StrayWhy} */
  const why = u => {
    if (!isDay(u.date)) return 'date';
    if (open && u.date < open) return 'early';
    const v = versionOn(def, u.date);
    if (!v) return priorOn(def, u.date) ? 'prior' : 'off';
    if (u.date > day) return 'later';
    return ANCHORED.includes(periodOf(v)) && !anchorOf(card) ? 'anchor' : 'first';
  };
  return usesFor(state, card.id, def.key).filter(u => !placed.has(u.id)).sort(newestFirst).map(use => ({ use, why: why(use) }));
}
/**
 * 这一天早于资料库写的最早那一条、而那一条写着以前也有（prior）：资料库没有那时的条款，记不进哪一期，但这项福利那时是有的
 * @param {Def} def @param {string} day
 */
export function priorOn(def, day) {
  return isDay(day) && versionsOf(def).some(v => v.stub === true && fromOf(v) <= day && day <= untilOf(v));
}
/**
 * 这一天能不能记这一项（记一笔、改一笔之前查）：那天有生效的规则、不早于开卡日期（没填开卡日期的不管）
 * @param {Card} card @param {Def} def @param {string} day
 */
export const usableOn = (card, def, day) => isDay(day) && !!versionOn(def, day) && !(isDay(card.openDate) && day < card.openDate);

/**
 * 一张卡那一年（自然年）用掉的福利值多少美元：美元的加起来，按张数的 × 那条的 worth（没写 worth 的不算钱），那一年用掉的券每张 × worth。
 * 隐藏了的福利以前用过的照样算；自己加的福利删掉了、资料库换了卡（找不到是哪项、不知道是美元还是张数）的不算
 * @param {State} state @param {Card} card @param {number | string} year @returns {number}
 */
export function usedInYear(state, card, year) {
  const y = String(year);
  const defs = new Map(allDefs(card).map(d => [d.key, d]));
  let total = 0;
  for (const u of /** @type {Usage[]} */ (live(state, 'usage'))) {
    if (u.card !== card.id || !isDay(u.date) || u.date.slice(0, 4) !== y) continue;
    const def = defs.get(u.benefit);
    const v = def ? nearestVersion(def, u.date) : null;
    if (!v) continue;
    if (unitOf(v) === 'usd') total += Number(u.amount) || 0;
    else if (typeof v.worth === 'number' && v.worth > 0) total += (Number(u.amount) || 0) * v.worth;
  }
  // 一张张记的券（core/vouchers.js）：那一年用掉的每一张 × worth
  for (const x of /** @type {import('./store.js').Voucher[]} */ (live(state, 'vouchers'))) {
    if (x.card !== card.id || !isDay(x.used) || x.used.slice(0, 4) !== y) continue;
    const def = defs.get(x.benefit);
    const v = def ? nearestVersion(def, x.used) : null;
    if (v && typeof v.worth === 'number' && v.worth > 0) total += v.worth;
  }
  return cents(total);
}

/**
 * 今年回报（概览）：有年费的在用的卡，今年（day 那一年）用掉的福利值多少：[{ card, fee, used }]，按年费从大到小、卡名
 * @param {State} state @param {string} day @returns {{ card: Card, fee: number, used: number }[]}
 */
export function yearReturns(state, day) {
  const year = isDay(day) ? day.slice(0, 4) : '';
  /** @type {{ card: Card, fee: number, used: number }[]} */
  const out = [];
  for (const card of openCards(state)) {
    const fee = feeOf(card);
    if (fee != null && fee > 0) out.push({ card, fee, used: usedInYear(state, card, year) });
  }
  return out.sort((a, b) => b.fee - a.fee || byCard(a.card, b.card));
}

/** 这张卡这一项记过的每一笔（没删除的，新的在前） @param {State} state @param {string} cardId @param {string} key @returns {Usage[]} */
export const usesOf = (state, cardId, key) => usesFor(state, cardId, key).sort(newestFirst);

// ---------- 记一笔、删一笔 ----------
/** 金额：数原样；字经过 money.js 的 readMoney（$1,234.5、全角都认，四舍五入到分）；别的 → null @param {unknown} v */
const moneyOf = v => (typeof v === 'number' ? (Number.isFinite(v) ? v : null) : typeof v === 'string' ? readMoney(v) : null);
/** 最多两位小数（浮点误差以内：0.1 + 0.2 算两位） @param {number} n */
const twoDecimals = n => Math.abs(n * 100 - Math.round(n * 100)) < 1e-6;
/** 张数：正整数；字经过 readNumber @param {unknown} v */
const countOf = v => (typeof v === 'number' ? (Number.isInteger(v) && v > 0 ? v : null) : typeof v === 'string' ? readNumber(v, { min: 1, int: true }) : null);
/** 输入框填了东西（空的、只有空格的算没填） @param {unknown} v */
const filled = v => v != null && !(typeof v === 'string' && !v.trim());

/**
 * 检查记的一笔（记一笔的面板）：金额要大于 0、最多两位小数（按张数的福利是张数，规则一样）→ 不然 'ben.err.amount'；
 * 日期要是合法的日子 → 不然 'ben.err.date'。都对 → null（先查金额：面板上金额在上面）
 * @param {{ amount?: unknown, date?: unknown } | null | undefined} input @returns {string | null}
 */
export function validateUse(input) {
  const x = isObj(input) ? input : {};
  const amount = moneyOf(x.amount);
  if (amount == null || !(amount > 0) || !twoDecimals(amount)) return 'ben.err.amount';
  if (!isDay(x.date)) return 'ben.err.date';
  return null;
}

/**
 * 记一笔：一笔一条记录（两台设备同时记了同一项，同步后两笔都在）。超出额度照样记下（发卡行有时多给）。
 * 返回存好的记录；金额、日期不对（validateUse）、卡不在了、福利的 key 不对 → null，什么也不改
 * @param {State} state @param {{ card?: unknown, benefit?: unknown, date?: unknown, amount?: unknown, note?: unknown }} input @param {number} [now]
 * @returns {Usage | null}
 */
export function addUse(state, input, now = Date.now()) {
  const x = isObj(input) ? input : {};
  const card = liveCard(state, x.card);
  if (validateUse(x) || !card || !safeKey(x.benefit)) return null;
  return /** @type {Usage} */ (writeRecord(state, 'usage', {
    id: newId('u_'), createdAt: now, card: card.id, benefit: x.benefit, date: /** @type {string} */ (x.date),
    amount: cents(/** @type {number} */ (moneyOf(x.amount))), note: str(x.note),
  }, now));
}

/**
 * 删一笔：软删除（不进最近删除，页面给 10 秒撤销）。返回删除前的记录；没有 / 已经删了 → null
 * @param {State} state @param {unknown} id @param {number} [now] @returns {Usage | null}
 */
export function removeUse(state, id, now = Date.now()) {
  const col = own(state.data, 'usage');
  const u = typeof id === 'string' && isObj(col) ? own(col, id) : null;
  if (!u || u.deleted) return null;
  col[id] = deletedRecord(u, now);
  return u;
}

/**
 * 改一笔（记一笔的面板里点开那一笔；以前几期、不在任何一期里的记录也能改）：日期、金额、备注；id、哪张卡、哪一项、记的时候不变（同步认的是同一条）。
 * 改了日期就落到那天的那一期：前后两期的用了 / 还剩、快到期、今年回报都跟着重新算（都是按记录现算的）。
 * 返回存好的记录；没有 / 已经删了、金额日期不对（validateUse）→ null，什么也不改。内容没变不盖新时间
 * @param {State} state @param {unknown} id @param {{ date?: unknown, amount?: unknown, note?: unknown }} patch @param {number} [now]
 * @returns {Usage | null}
 */
export function updateUse(state, id, patch, now = Date.now()) {
  const col = own(state.data, 'usage');
  const u = typeof id === 'string' && isObj(col) ? own(col, id) : null;
  const p = isObj(patch) ? patch : {};
  if (!u || u.deleted) return null;
  const next = { date: 'date' in p ? p.date : u.date, amount: 'amount' in p ? p.amount : u.amount };
  if (validateUse(next)) return null;
  return /** @type {Usage} */ (writeRecord(state, 'usage', {
    ...u, date: /** @type {string} */ (next.date), amount: cents(/** @type {number} */ (moneyOf(next.amount))), note: 'note' in p ? str(p.note) : u.note,
  }, now));
}

// ---------- 隐藏、自己加的福利 ----------
/**
 * 隐藏 / 取消隐藏一项（不想追踪的；卡片页下面「已隐藏（N）」能找回来）。返回存好的卡；卡不在了、key 不对 → null。
 * 已经是这样了不盖新时间（writeRecord 比内容）
 * @param {State} state @param {unknown} cardId @param {unknown} key @param {boolean} hidden @param {number} [now] @returns {Card | null}
 */
export function setHidden(state, cardId, key, hidden, now = Date.now()) {
  const card = liveCard(state, cardId);
  if (!card || !safeKey(key)) return null;
  const set = new Set(Array.isArray(card.hidden) ? card.hidden : []);
  if (hidden) set.add(key); else set.delete(key);
  return /** @type {Card} */ (writeRecord(state, 'cards', { ...card, hidden: [...set] }, now));
}

/**
 * 读自己加的福利的表单：名字（去掉两头空格）、额度（美元 value 或张数 count，二选一：value 填了按美元，不然按张数）、多久重置、备注
 * @param {unknown} input
 * @returns {{ error: string, clean?: undefined } | { error: null, clean: { name: string, value: number | null, count: number | null, period: Period, note: string } }}
 */
function readExtra(input) {
  const x = isObj(input) ? input : {};
  const name = str(x.name).trim();
  if (!name) return { error: 'ben.err.name' };
  let value = null, count = null;
  if (filled(x.value)) {
    const v = moneyOf(x.value);
    if (v == null || !(v > 0) || !twoDecimals(v)) return { error: 'ben.err.value' };
    value = cents(v);
  } else if (filled(x.count)) {
    count = countOf(x.count);
    if (count == null) return { error: 'ben.err.count' };
  } else return { error: 'ben.err.value' };
  if (!PERIODS.includes(x.period)) return { error: 'ben.err.period' };
  // 一张张记的券（每张有自己的到期日）只给按张数的
  return { error: null, clean: { name, value, count, period: x.period, note: str(x.note), voucher: count != null && x.voucher === true } };
}

/**
 * 检查自己加的福利（input = { name, value, count, period, note }，value / count 可以是输入框里的字）。
 * 有问题 → 文案键（按表单上从上到下只给第一个）：'ben.err.name' 没写名字；'ben.err.value' 额度没填，或者美元不是大于 0、最多两位小数的数；
 * 'ben.err.count' 张数不是正整数；'ben.err.period' 多久重置不认识。都对 → null
 * @param {unknown} input @returns {string | null}
 */
export const validateExtra = input => readExtra(input).error;

/**
 * 加一项自己加的福利（资料库里没有的）。key 是 x_ + 随机（一张卡里不重复）。返回存好的那一项；input 不对、卡不在了 → null，什么也不改
 * @param {State} state @param {unknown} cardId @param {unknown} input @param {number} [now] @returns {ExtraBenefit | null}
 */
export function addExtra(state, cardId, input, now = Date.now()) {
  const card = liveCard(state, cardId);
  const r = readExtra(input);
  if (!card || !r.clean) return null;
  const taken = new Set(allDefs(card).map(d => d.key));
  let key = newId('x_');
  while (taken.has(key)) key = newId('x_');
  const list = Array.isArray(card.extra) ? card.extra : [];
  const saved = /** @type {Card} */ (writeRecord(state, 'cards', { ...card, extra: [...list, { key, ...r.clean }] }, now));
  return saved.extra.find(e => e.key === key) || null;
}

/**
 * 改一项自己加的福利：patch 只放改了的（name、value、count、period、note）。value / count 给了任何一个就一起换：
 * 只给 count 的是改成按张数（value 变成 null），不然整理时「两个都有留 value」会把新的张数丢掉。别的字段（新版加的）原样留着。
 * 返回改好的那一项；改完不对、卡或这一项不在了 → null，什么也不改
 * @param {State} state @param {unknown} cardId @param {unknown} key @param {unknown} patch @param {number} [now] @returns {ExtraBenefit | null}
 */
export function updateExtra(state, cardId, key, patch, now = Date.now()) {
  const card = liveCard(state, cardId);
  const list = card && Array.isArray(card.extra) ? card.extra : [];
  const i = list.findIndex(e => e.key === key);
  if (!card || i < 0) return null;
  const p = isObj(patch) ? patch : {};
  /** @type {Record<string, any>} */
  const next = { ...list[i] };
  for (const f of ['name', 'period', 'note', 'voucher']) if (own(p, f) !== undefined) next[f] = p[f];
  if (own(p, 'value') !== undefined || own(p, 'count') !== undefined) { next.value = p.value ?? null; next.count = p.count ?? null; }
  const r = readExtra(next);
  if (!r.clean) return null;
  const extra = list.slice();
  extra[i] = { ...list[i], ...r.clean, key: list[i].key };
  const saved = /** @type {Card} */ (writeRecord(state, 'cards', { ...card, extra }, now));
  return saved.extra.find(e => e.key === list[i].key) || null;
}

/**
 * 删一项自己加的福利（连同隐藏列表里的这个 key）。以前记的几笔不删：只是不再列出来，撤销（state.js 把这张卡的 extra 改回去）以后照样算。
 * 返回删掉的那一项；卡或这一项不在了 → null
 * @param {State} state @param {unknown} cardId @param {unknown} key @param {number} [now] @returns {ExtraBenefit | null}
 */
export function removeExtra(state, cardId, key, now = Date.now()) {
  const card = liveCard(state, cardId);
  const list = card && Array.isArray(card.extra) ? card.extra : [];
  const x = list.find(e => e.key === key);
  if (!card || !x) return null;
  writeRecord(state, 'cards', { ...card, extra: list.filter(e => e !== x), hidden: (card.hidden || []).filter(k => k !== key) }, now);
  return x;
}
