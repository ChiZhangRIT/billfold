// @ts-check
// 小工具：不碰 DOM，Node 里也能用（测试、各个 core 模块共用）。

/** @param {unknown} v @returns {v is Record<string, any>} */
export const isObj = v => !!v && typeof v === 'object' && !Array.isArray(v);
/** @param {unknown} v */
export const str = v => (typeof v === 'string' ? v : v == null ? '' : String(v));
/**
 * 奖励的「要求」去掉开头的「要求：」「Requirements:」这几个字：页面上自己写「要求：」；以前从 Notion 导入的存着这几个字，不改数据、显示时去掉
 * @param {unknown} v
 */
export const reqBody = v => str(v).replace(/^\s*(?:要求|条件|條件|requirements?|reqs?\.?)\s*[:：]\s*/i, '').trim();
// 「(要求: 开卡 3 个月内消费 $3,000)」这种：Notion 表里开卡奖励、开户奖励的要求都这样写在括号里（里面还能再有一层括号）。
// 带 g：只给 matchAll、replace 用（test、exec 会记住上一次的位置）
export const REQ_GROUP = /[(（]\s*(要求|条件|條件|requirements?|reqs?\.?)\s*[:：]\s*((?:[^()（）]|[(（][^()（）]*[)）])*?)\s*[)）]/gi;
/** 比较用：连续的空白当一个空格，去掉两头 @param {unknown} v */
export const flat = v => str(v).replace(/\s+/g, ' ').trim();
/**
 * 以前（2026-12-05 以前）的卡没有「要求」：导入时整格原文存在 sub.terms 里（现在不显示了）。从原文里拿要求：
 *   整格是「奖励 (要求: …)」——只有一个「要求」括号、括号外面就是现在的奖励 → { req: 括号里那句, sure: true }（和现在导入的一样，一个字不改）；
 *   原文是空的、和奖励一样（没写要求）→ { req: '', sure: true }；
 *   别的（自己在「条件原文」里写的、有好几个括号、奖励后来改过）不猜 → { req: 去掉开头的奖励、拆掉括号以后的字, sure: false }，给「需要复核」看，不自动写
 * @param {unknown} offer @param {unknown} terms @returns {{ req: string, sure: boolean }}
 */
export function subReqFromTerms(offer, terms) {
  const t = flat(terms), o = flat(offer);
  if (!t || t === o) return { req: '', sure: true };
  const groups = [...t.matchAll(REQ_GROUP)];
  if (groups.length === 1) {
    const g = groups[0], at = /** @type {number} */ (g.index);
    if (flat(t.slice(0, at) + ' ' + t.slice(at + g[0].length)) === o) return { req: g[2].trim(), sure: true };
  }
  const rest = o && t.startsWith(o) ? t.slice(o.length) : t;
  // 几个括号的：每一句之间用「 · 」隔开，不连成一句
  const req = flat(rest.replace(REQ_GROUP, (_, label, body) => ` · ${body} · `)).replace(/(?:\s*·\s*)+/g, ' · ').replace(/^\s*·\s*|\s*·\s*$/g, '');
  return { req, sure: false };
}
/**
 * 以前的账户：导入时 req 是开头的钱数后面那些字（「(要求: …)」写成「要求：…」），整格原文另存在 bonus.terms 里（现在不显示了）。
 * → { req: 原文里的要求（拆掉括号和「要求：」）, old: 以前导入时写进 req 的样子 }：现在的 req 和这两个都对不上，就是原文里还有 req 里没有的（自己改过其中一个）
 * @param {unknown} terms @returns {{ req: string, old: string }}
 */
export function bonusReqFromTerms(terms) {
  const t = flat(terms);
  const m = /^(?:us)?\$\s?(\d[\d,]*(?:\.\d+)?)\s*(k)?(?![a-z\d])/i.exec(t);
  const rest = m ? t.slice(m[0].length) : t;
  return {
    req: flat(rest.replace(REQ_GROUP, (_, label, body) => body)),
    old: flat(rest.replace(REQ_GROUP, (_, label, body) => `${label}${/[a-z]/i.test(label) ? ': ' : '：'}${body}`)),
  };
}
/** 只取自有属性（不顺着原型链找到 toString 之类） @param {any} o @param {string} k */
export const own = (o, k) => (o && Object.prototype.hasOwnProperty.call(o, k) ? o[k] : undefined);

// 记录 id、设置的键：不许用 __proto__ 之类（同步来的文件或备份可能被人改过）
const SAFE_KEY = /^[A-Za-z0-9_.:@-]{1,200}$/;
/** @param {unknown} k @returns {k is string} */
export const safeKey = k => typeof k === 'string' && SAFE_KEY.test(k) && k !== '__proto__' && k !== 'constructor' && k !== 'prototype';

/**
 * 连续调用只执行最后一次：debounce(fn, 3000) → f()；f.cancel()、f.flush()
 * @template {any[]} A
 * @param {(...a: A) => void} fn
 * @param {number} ms
 */
export function debounce(fn, ms) {
  /** @type {ReturnType<typeof setTimeout> | null} */
  let timer = null;
  /** @type {A | null} */
  let args = null;
  const f = (/** @type {A} */ ...a) => { args = a; if (timer) clearTimeout(timer); timer = setTimeout(() => { timer = null; fn(...(/** @type {A} */ (args))); }, ms); };
  f.cancel = () => { if (timer) clearTimeout(timer); timer = null; };
  f.flush = () => { if (timer) { f.cancel(); fn(...(/** @type {A} */ (args))); } };
  f.pending = () => timer !== null;
  return f;
}
