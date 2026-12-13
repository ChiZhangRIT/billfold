// @ts-check
// 期：福利多久重置一次，包含某一天的那一期从哪天到哪天，哪天重置（规则见 docs/DATA_MODEL.md「期」）。
// 月、季、半年、年按自然日历；卡年从周年日（anniv，没写用开卡日期的月日）到下一个周年日的前一天。
// 账单年度（statementYear，只给资料库用）：发卡行在周年后的第一张账单之后才重置。App 不知道账单日，照卡年一样按周年日推算，页面写「约」，
// 记一笔的面板说怎么把周年日改成那张账单的次日（改了就对得上）；不新存别的日子
// 4 年一次的（Global Entry / TSA PreCheck）没有固定的期：用过以后 4 年才能再用，要看记过的每一笔，在 core/benefits.js 里按上次用的那天算；
// 一次性的是 isDay 认的整段日子（1900–2999），不重置。
// 一期的两头都包含；日子一律按日子数算（core/days.js），和时区、夏令时无关：夏令时那天只有 23 小时，也不会多一天、少一天。
import { PERIODS } from './store.js';
import { str } from './util.js';
import { isDay, addDays, anniversaryOnOrBefore, anniversaryAfter, monthDayOf } from './days.js';

// PERIODS 定义在 store.js（整理自己加的福利要用），福利的规则都在这里，从这里再导出
export { PERIODS };
/**
 * 资料库的福利还多一种 perUse：按每一笔合格的使用 / 预订算（Aspire 的 Property Credit：每次合格的住宿最多 $100），不是一段时间的额度，
 * 没有「这一期」「还剩多少」「哪天重置」（core/benefits.js 的 perUse 状态）。只给资料库用：自己加的福利还是 PERIODS 那几种
 * （旧版 App 读到认不出的周期会改成每年，自己加的不能用它）
 */
export const CATALOG_PERIODS = Object.freeze([...PERIODS, 'perUse', 'statementYear']);
/** 按周年日推算的期：没有周年日（开卡日期也没写）就算不出这一期 */
export const ANCHORED = Object.freeze(['cardYear', 'statementYear']);
/** 这一期的重置日只是推算的（账单年度：看账单才知道是哪天），页面写「约」 @param {unknown} period */
export const estimatedReset = period => period === 'statementYear';

/** @typedef {import('./store.js').Period} Period */
/** @typedef {{ start: string, end: string }} Win 一期：开始、结束的日期（'YYYY-MM-DD'，两头都包含） */

const FIRST = '1900-01-01', LAST = '2999-12-31';
const pad = (/** @type {number} */ n) => String(n).padStart(2, '0');
/** 某年某月有几天（Date.UTC 的第 0 天是上个月的最后一天；UTC 没有夏令时） @param {number} y @param {number} m 1–12 */
const monthDays = (y, m) => new Date(Date.UTC(y, m, 0)).getUTCDate();
/** y 年 m 月 1 日起的 n 个月（季度、半年、一年都不跨年，结束那天直接写出来，2999 年 12 月也不会算出 3000 年） @param {number} y @param {number} m @param {number} n @returns {Win} */
function months(y, m, n) {
  const last = m + n - 1;
  return { start: `${y}-${pad(m)}-01`, end: `${y}-${pad(last)}-${pad(monthDays(y, last))}` };
}

/**
 * 周年日 'MM-DD' 对不对：月日要对得上（02-29 算对：闰年那天开的卡，平年按 2 月 28 日算）；不对 → ''。
 * 和 store.js 整理 anniv 的规则一样，04-31 这种不收（不悄悄当成 4 月 30 日）
 * @param {unknown} v
 */
function mmdd(v) {
  const m = /^(\d{2})-(\d{2})$/.exec(str(v));
  if (!m) return '';
  const mo = +m[1], d = +m[2];
  return mo >= 1 && mo <= 12 && d >= 1 && d <= monthDays(2000, mo) ? m[0] : '';
}

/**
 * 卡年的周年日 'MM-DD'：card.anniv（编辑里改过的）→ 开卡日期的月日 → ''（不知道：按卡年的福利算不出这一期）
 * @param {{ anniv?: unknown, openDate?: unknown } | null | undefined} card
 */
export function anchorOf(card) {
  if (!card) return '';
  return mmdd(card.anniv) || monthDayOf(str(card.openDate));
}

/**
 * 包含 day 的那一期 { start, end }（两头都包含）。
 * month 自然月；quarter 1–3、4–6、7–9、10–12 月；half 1–6、7–12 月；year 自然年；
 * cardYear 从不晚于 day 的周年日到下一个周年日的前一天（anchor 是 'MM-DD'，02-29 在平年是 2 月 28 日）；
 * once 一整段 1900-01-01 – 2999-12-31。
 * 算不出来 → null：day 不合法、cardYear 没有周年日、4y（没有固定的期，看上次用的那天）、不认识的 period
 * @param {string} period @param {string} day @param {{ anchor?: string }} [opts]
 * @returns {Win | null}
 */
export function windowOf(period, day, { anchor = '' } = {}) {
  if (!isDay(day)) return null;
  const y = +day.slice(0, 4), m = +day.slice(5, 7);
  switch (period) {
    case 'month': return months(y, m, 1);
    case 'quarter': return months(y, m - (m - 1) % 3, 3);
    case 'half': return months(y, m <= 6 ? 1 : 7, 6);
    case 'year': return months(y, 1, 12);
    case 'cardYear':
    case 'statementYear': {
      const a = mmdd(anchor);
      if (!a) return null;
      // 周年日当天是新一期的第一天；下一期从下一个周年日开始，这一期到它的前一天为止
      const start = anniversaryOnOrBefore(a, day), end = addDays(anniversaryAfter(a, day), -1);
      return start && end ? { start, end } : null;
    }
    case 'once': return { start: FIRST, end: LAST };
    default: return null;
  }
}

/**
 * 前一期：包含 win 开始前一天的那一期（卡年要同一个 anchor）。once 没有前一期、4y 没有固定的期、win 是 null → null
 * @param {string} period @param {Win | null | undefined} win @param {{ anchor?: string }} [opts]
 * @returns {Win | null}
 */
export function prevWindow(period, win, { anchor = '' } = {}) {
  if (!win || !isDay(win.start)) return null;
  const before = addDays(win.start, -1);
  return before ? windowOf(period, before, { anchor }) : null;
}

/**
 * 哪天重置：这一期结束的第二天（下一期的第一天）。一次性的（end 是 2999-12-31，第二天不是能用的日子）、win 是 null → null
 * @param {Win | null | undefined} win
 * @returns {string | null}
 */
export function resetOf(win) {
  if (!win || !isDay(win.end)) return null;
  return addDays(win.end, 1) || null;
}
