// @ts-check
// 核对清单（两个方向，规矩见 docs/CATALOG.md「核对清单」）：
//   本地 → 官方：资料里写的每一项（福利、攒点、权益、年费……）在官方清单里找得到、金额条件对得上——没找到的是「孤立的本地项目」（orphan）；
//   官方 → 本地：官方完整清单的每一项都有去处（对上了本地的哪一项 / 只作说明写在哪 / 暂不支持追踪、App 里另外列出来）——还没处理的是漏项（missing）。
// 清单是每周核对时照官网写的（src/data/coverage.js，键是 'card:<id>' 这种实体）；这里只算对照的结果，判断一张卡能不能算「完整核对成功」：
// 清单是这一轮写的、没有漏项、没有没确认的、本地每一项都对上了。测试查这些规则，但测试过了不等于资料真的准确——准不准要看清单是不是照官网写的。
import { isDay } from './days.js';
import { isObj, str } from './util.js';

/**
 * 官方清单里一项属于哪一种（用户要的五种）：credit 定期额度；perUse 按次 / 按预订；spend 消费达标给的；info 会籍、保险或其他说明；
 * unknown 没能确认，或者暂不支持追踪
 * @typedef {'credit' | 'perUse' | 'spend' | 'info' | 'unknown'} ItemKind
 */
/**
 * 这一项怎么处理的：mapped 对上了本地的一项（local 写是哪一项，金额条件核实了）；info 只作说明（local 写在哪：perk:2 这种）；
 * untracked 暂不支持追踪（App 里另外列出来、note 写为什么，不静默漏掉）；missing 官方有、本地还没处理（漏项）；unconfirmed 没能确认（条款不明确、只看到一部分）
 * @typedef {'mapped' | 'info' | 'untracked' | 'missing' | 'unconfirmed'} ItemStatus
 */
/** @typedef {{ name: string, src: string, kind: ItemKind, local: string, status: ItemStatus, note?: any }} CoverageItem */
/** @typedef {{ at: string, items: readonly CoverageItem[] }} Coverage 一个实体的清单：at 是哪天照官网写的 */

export const ITEM_KINDS = /** @type {const} */ (['credit', 'perUse', 'spend', 'info', 'unknown']);
export const ITEM_STATUS = /** @type {const} */ (['mapped', 'info', 'untracked', 'missing', 'unconfirmed']);
/** 处理好了的（有去处）：对上了、只作说明、暂不追踪但会在 App 里列出来 */
const HANDLED = new Set(['mapped', 'info', 'untracked']);
/** 本地项目的写法：卡的 fee、name、bank、benefit:<key>、earn:<key 或序号>、goal:<key>（消费达标）、perk:<序号>；积分计划的 name、expiry、redeem:<序号>、partner:<序号>、promo:<序号>；
 * 发卡行的 name、rule:<序号>；存款产品的 name、bank、apy；商家的 channel:<买法>、rule:<序号> */
const REF = /^(?:fee|name|bank|apy|expiry|(?:benefit|earn|goal|perk|redeem|partner|promo|rule|channel):[A-Za-z0-9_-]+)$/;
/** 实体的键：'card:<资料库的卡 id>'、'program:<积分>'、'issuer:<发卡行>'、'deposit:<存款产品>'、'merchant:<商家>'（核对清单、共用实体的核对结果都用它） */
export const ENTITY = /^(card|program|issuer|deposit|merchant):([A-Za-z0-9_-]+)$/;
const live = (/** @type {any} */ x, /** @type {string} */ day) => !(isDay(x.until) && isDay(day) && x.until < day) && !(isDay(x.from) && isDay(day) && x.from > day);

/**
 * 一张资料库的卡有哪些本地项目要在官方清单里找得到：年费、官方名称、现在的发卡行、每一项福利（day 那天还没结束的：已经结束的只留着历史，不要求官网还有）、
 * 每一条攒点规则、每一条权益。提示（tips）是经验和用法，不算官方项目
 * @param {any} prod @param {string} day @returns {string[]}
 */
export function cardRefs(prod, day) {
  if (!prod) return [];
  const keys = [...new Set((prod.benefits || []).filter((/** @type {any} */ b) => live(b, day)).map((/** @type {any} */ b) => b.key))];
  // 消费达标：还没结束的都算（以后才开始的也要对得上官方公布的那一条）
  const goals = (prod.goals || []).filter((/** @type {any} */ g) => !(isDay(g.until) && isDay(day) && g.until < day)).map((/** @type {any} */ g) => 'goal:' + g.key);
  return ['fee', 'name', 'bank', ...keys.map(k => 'benefit:' + k), ...(prod.earn || []).map((/** @type {any} */ r, i) => 'earn:' + (r.key || i)), ...goals, ...(prod.perks || []).map((/** @type {any} */ _, i) => 'perk:' + i)];
}
/**
 * 积分计划的本地项目：官方名称、过期规则（写了的）、每一种兑换方式、每一个转点伙伴、day 那天还在的限时活动。
 * 提示、「每点值多少」是经验和估算，不算官方项目
 * @param {any} prog @param {string} [day] @returns {string[]}
 */
export const programRefs = (prog, day = '') => (prog ? ['name', ...(prog.expiry ? ['expiry'] : []), ...(prog.redeem || []).map((/** @type {any} */ _, i) => 'redeem:' + i),
  ...(prog.partners || []).map((/** @type {any} */ _, i) => 'partner:' + i),
  ...(prog.promos || []).map((/** @type {any} */ p, i) => (live(p, day) ? 'promo:' + i : '')).filter(Boolean)] : []);
/** 发卡行的本地项目：名字、每一条申卡规则（经验、估算的也要在清单里说清楚是哪一种：官方没写的标 info / untracked） @param {any} iss @returns {string[]} */
export const issuerRefs = iss => (iss ? ['name', ...(iss.rules || []).map((/** @type {any} */ _, i) => 'rule:' + i)] : []);
/** 存款产品的本地项目：官方名称、现在的银行、公开 APY 和条件 @param {any} dep @returns {string[]} */
export const depositRefs = dep => (dep ? ['name', 'bank', 'apy'] : []);
/** 商家的本地项目：每一种买法（收哪几种卡组织、按哪个类别比）、每一条商家专属规则 @param {any} m @returns {string[]} */
export const merchantRefs = m => (m ? [...(m.channels || []).map((/** @type {any} */ c) => 'channel:' + c.key), ...(m.rules || []).map((/** @type {any} */ _, i) => 'rule:' + i)] : []);
/**
 * 一个实体（'card:<id>' 这种键）的本地项目；资料库里没有 → null
 * @param {string} key @param {{ cards?: readonly any[], programs?: Readonly<Record<string, any>>, issuers?: Readonly<Record<string, any>>, deposits?: readonly any[], merchants?: readonly any[] }} cat @param {string} day
 * @returns {string[] | null}
 */
export function entityRefs(key, cat, day) {
  const m = ENTITY.exec(String(key));
  if (!m) return null;
  const [, kind, id] = m;
  const own = (/** @type {any} */ o) => (o && Object.prototype.hasOwnProperty.call(o, id) ? o[id] : null);
  if (kind === 'card') { const p = (cat.cards || []).find(c => c.id === id); return p ? cardRefs(p, day) : null; }
  if (kind === 'program') { const p = own(cat.programs); return p ? programRefs(p, day) : null; }
  if (kind === 'issuer') { const p = own(cat.issuers); return p ? issuerRefs(p) : null; }
  if (kind === 'merchant') { const p = (cat.merchants || []).find(x => x.key === id); return p ? merchantRefs(p) : null; }
  const p = (cat.deposits || []).find(d => d.id === id);
  return p ? depositRefs(p) : null;
}

/**
 * 清单本身写得对不对（资料库的测试、执行器都用）：→ 一句一句的问题，没问题是 []
 * @param {any} cov @param {string[]} refs 这个实体的本地项目
 */
export function coverageProblems(cov, refs) {
  if (!isObj(cov)) return ['不是一个对象'];
  const out = [];
  if (!isDay(cov.at)) out.push(`at 要是 YYYY-MM-DD，不是「${cov.at}」`);
  if (!Array.isArray(cov.items)) return [...out, 'items 要是数组'];
  for (const [i, x] of cov.items.entries()) {
    const at = `items[${i}]`;
    if (!isObj(x)) { out.push(`${at} 不是对象`); continue; }
    if (!str(x.name).trim()) out.push(`${at}：没写官方项目的名字`);
    if (!/^https?:\/\//.test(str(x.src))) out.push(`${at}（${x.name}）：src 要写来源链接`);
    if (!ITEM_KINDS.includes(x.kind)) out.push(`${at}（${x.name}）：kind 要是 ${ITEM_KINDS.join(' / ')}`);
    if (!ITEM_STATUS.includes(x.status)) out.push(`${at}（${x.name}）：status 要是 ${ITEM_STATUS.join(' / ')}`);
    const local = str(x.local);
    if ((x.status === 'mapped' || x.status === 'info') && !local) out.push(`${at}（${x.name}）：${x.status} 要写对应的本地项目（local）`);
    if (local && !REF.test(local)) out.push(`${at}（${x.name}）：local「${local}」看不懂`);
    else if (local && !refs.includes(local)) out.push(`${at}（${x.name}）：本地没有「${local}」`);
    if (x.status === 'untracked' && !x.note) out.push(`${at}（${x.name}）：暂不追踪的要写 note（为什么、App 里怎么说明）`);
  }
  return out;
}

/**
 * 对照的结果：missing 官方清单里还没处理的（漏项、没确认的）；orphans 本地有、清单里没对上的（官方没找到，或者这一轮没查）；
 * untracked 暂不支持追踪的（App 里要列出来）；handled 处理好了的几项。没有清单 → missing、orphans 都是 null（不知道：没对照过）
 * @param {Coverage | null | undefined} cov @param {string[]} refs
 * @returns {{ missing: CoverageItem[] | null, orphans: string[] | null, untracked: CoverageItem[], handled: number }}
 */
export function coverageGaps(cov, refs) {
  if (!isObj(cov) || !Array.isArray(cov.items)) return { missing: null, orphans: null, untracked: [], handled: 0 };
  const items = cov.items.filter(isObj);
  const covered = new Set(items.filter(x => (x.status === 'mapped' || x.status === 'info') && x.local).map(x => x.local));
  return {
    missing: items.filter(x => !HANDLED.has(x.status)),
    orphans: refs.filter(r => !covered.has(r)),
    untracked: items.filter(x => x.status === 'untracked'),
    handled: items.filter(x => HANDLED.has(x.status)).length,
  };
}

/**
 * 能不能算「官方清单已逐项对照」：清单是 day 那天（这一轮）照官网写的、写得对、没有漏项和没确认的、本地每一项都对上了。
 * 核对结果写 ok 的卡这里不过 → 只能算部分成功（tools/catalog-checks.mjs 的 applyResults）
 * @param {Coverage | null | undefined} cov @param {string[]} refs @param {string} day
 */
export function coverageComplete(cov, refs, day) {
  if (!isObj(cov) || cov.at !== day || coverageProblems(cov, refs).length) return false;
  const g = coverageGaps(cov, refs);
  return !!g.missing && !g.missing.length && !!g.orphans && !g.orphans.length;
}
