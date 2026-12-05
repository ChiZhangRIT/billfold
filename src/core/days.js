// @ts-check
// 本地日期 'YYYY-MM-DD' 的计算和显示：开卡 / 开户日期、福利的期、5/24 出坑、安全关户、年费日期都用它。
// 算日子一律换成「从 1970-01-01 起的第几天」（按 Date.UTC 算）：夏令时那天只有 23 / 25 小时，拿毫秒除 24 小时会差一天。
// 只有 todayDay 看本机时区（今天是哪天）；别的函数和时区无关，Node 里测试结果和手机上一样。
// 显示用的字（2026年12月3日 / Dec 3, 2026）写在这里，不进文案表：界面语言由页面传进来（core 不管界面语言状态）。

const DAY_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const MS = 86400000;
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const pad = (/** @type {number} */ n) => String(n).padStart(2, '0');
/** @param {number} y */
const leap = y => (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
/** @param {number} y @param {number} m 1–12 */
const monthDays = (y, m) => [31, leap(y) ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][m - 1];

/** @param {unknown} s @returns {{ y: number, m: number, d: number } | null} */
function parts(s) {
  const r = DAY_RE.exec(typeof s === 'string' ? s : '');
  if (!r) return null;
  const y = +r[1], m = +r[2], d = +r[3];
  if (y < 1900 || y > 2999 || m < 1 || m > 12 || d < 1 || d > monthDays(y, m)) return null;
  return { y, m, d };
}
/** @param {number} y @param {number} m @param {number} d */
const fmt = (y, m, d) => `${String(y).padStart(4, '0')}-${pad(m)}-${pad(d)}`;
/**
 * 算出来的日子：超出 isDay 认的 1900–2999 就是 ''（和「不合法 → ''」一样）。不然 2999-12-31 加一天是 isDay 不认的 '3000-01-01'，
 * 日子数太大时 Date 成了 Invalid Date，会拼出 '0NaN-NaN-NaN'
 * @param {number} y @param {number} m @param {number} d
 */
const made = (y, m, d) => (y >= 1900 && y <= 2999 ? fmt(y, m, d) : '');

/** 是不是合法的日期（2 月 30 日、年份 1900 以前 / 2999 以后的都不算） @param {unknown} s @returns {s is string} */
export const isDay = s => parts(s) !== null;

/** 本机的今天 @param {Date} [now] */
export const todayDay = (now = new Date()) => fmt(now.getFullYear(), now.getMonth() + 1, now.getDate());

/** 日期 → 从 1970-01-01 起的第几天；不合法 → NaN @param {unknown} s */
export function dayNum(s) {
  const p = parts(s);
  return p ? Date.UTC(p.y, p.m - 1, p.d) / MS : NaN;
}
/** 第几天 → 日期；不是有限的数、超出 1900–2999 → '' @param {number} n */
export function fromNum(n) {
  if (!Number.isFinite(n)) return '';
  const d = new Date(Math.round(n) * MS);
  return made(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate());
}
/** 加几天（负数是减）；不合法 → '' @param {string} s @param {number} n */
export const addDays = (s, n) => (isDay(s) ? fromNum(dayNum(s) + n) : '');
/**
 * 加几个月：日子超过那个月的天数时对齐到月底（1/31 + 1 个月 = 2/28 或 2/29）。5/24 的出坑日、开卡奖励的截止都这样算
 * @param {string} s @param {number} n
 */
export function addMonths(s, n) {
  const p = parts(s);
  if (!p || !Number.isFinite(n)) return '';
  const total = p.y * 12 + (p.m - 1) + Math.trunc(n);
  const y = Math.floor(total / 12), m = (total % 12 + 12) % 12 + 1;
  return made(y, m, Math.min(p.d, monthDays(y, m)));
}
/** 加几年：2 月 29 日在平年是 2 月 28 日 @param {string} s @param {number} n */
export const addYears = (s, n) => addMonths(s, n * 12);
/** b − a 有几天；有一个不合法 → NaN @param {string} a @param {string} b */
export const diffDays = (a, b) => dayNum(b) - dayNum(a);
/**
 * a 到 b 有几个整月（不满一个月的不算；b 早于 a 时是负数，同样按整月往 0 取）。Notion 里「还剩 19 个月」就是这样数的：
 * 2026-12-03 到 2028-07-28 是 19 个月零 25 天 → 19。月底对齐和 addMonths 一样（1/31 到 2/28 算一个月）
 * @param {string} a @param {string} b
 */
export function wholeMonths(a, b) {
  const pa = parts(a), pb = parts(b);
  if (!pa || !pb) return NaN;
  if (dayNum(b) < dayNum(a)) return -wholeMonths(b, a) || 0;     // || 0：不满一个月的是 0，不是 -0
  let n = (pb.y - pa.y) * 12 + (pb.m - pa.m);
  if (n > 0 && dayNum(addMonths(a, n)) > dayNum(b)) n--;
  return n;
}
/** 排序用：不合法的（没填）排在最后 @param {string} a @param {string} b */
export function cmpDay(a, b) {
  const x = dayNum(a), y = dayNum(b);
  if (Number.isNaN(x) || Number.isNaN(y)) return Number.isNaN(x) === Number.isNaN(y) ? 0 : Number.isNaN(x) ? 1 : -1;
  return x - y;
}
/** 两个里早的 / 晚的（不合法的不算） @param {string[]} days */
export const minDay = (...days) => days.filter(isDay).sort(cmpDay)[0] || '';
/** @param {string[]} days */
export const maxDay = (...days) => days.filter(isDay).sort(cmpDay).pop() || '';

/** 某一年的周年日：'02-29' 在平年是 2 月 28 日 @param {string} mmdd @param {number} y */
function annivIn(mmdd, y) {
  const m = /^(\d{2})-(\d{2})$/.exec(mmdd || '');
  if (!m) return '';
  const mo = +m[1], d = +m[2];
  if (mo < 1 || mo > 12 || d < 1 || d > 31) return '';
  return made(y, mo, Math.min(d, monthDays(y, mo)));
}
/** 不晚于 day 的最近一个周年日（卡年开始的那天）；周年日或 day 不合法 → '' @param {string} mmdd @param {string} day */
export function anniversaryOnOrBefore(mmdd, day) {
  const p = parts(day);
  if (!p) return '';
  const thisYear = annivIn(mmdd, p.y);
  if (!thisYear) return '';
  return dayNum(thisYear) <= dayNum(day) ? thisYear : annivIn(mmdd, p.y - 1);
}
/** 晚于 day 的下一个周年日（下一个卡年开始的那天）；不合法 → '' @param {string} mmdd @param {string} day */
export function anniversaryAfter(mmdd, day) {
  const p = parts(day);
  if (!p) return '';
  const thisYear = annivIn(mmdd, p.y);
  if (!thisYear) return '';
  return dayNum(thisYear) > dayNum(day) ? thisYear : annivIn(mmdd, p.y + 1);
}
/** 'MM-DD'（周年日）：取一个日期的月日；不合法 → '' @param {string} s */
export const monthDayOf = s => (isDay(s) ? s.slice(5) : '');

/** from 到 to 过了多久：{ years, months }（整月；to 早于 from 或不合法 → null） @param {string} from @param {string} to */
export function heldFor(from, to) {
  // 按天比：早了不到一个月时整月数是 0，只看整月会当成「持有 0 个月」
  if (!(diffDays(from, to) >= 0)) return null;
  const n = wholeMonths(from, to);
  return { years: Math.floor(n / 12), months: n % 12 };
}

/**
 * 显示一个日期：2026年12月3日 / Dec 3, 2026；year: false → 12月3日 / Dec 3。不合法的原样返回（用户导入的旧写法也看得到）
 * @param {string} s @param {string} [lang] @param {{ year?: boolean }} [opts]
 */
export function fmtDate(s, lang = 'zh-Hans', { year = true } = {}) {
  const p = parts(s);
  if (!p) return typeof s === 'string' ? s : '';
  if (lang === 'en') return year ? `${MON[p.m - 1]} ${p.d}, ${p.y}` : `${MON[p.m - 1]} ${p.d}`;
  return year ? `${p.y}年${p.m}月${p.d}日` : `${p.m}月${p.d}日`;
}
/** 年月：2026年12月 / Dec 2026 @param {string} s @param {string} [lang] */
export function fmtMonth(s, lang = 'zh-Hans') {
  const p = parts(s);
  if (!p) return typeof s === 'string' ? s : '';
  return lang === 'en' ? `${MON[p.m - 1]} ${p.y}` : `${p.y}年${p.m}月`;
}
