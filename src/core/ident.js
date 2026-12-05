// @ts-check
// 两条记录是不是「同一条」：Notion 导入时看哪些已经有了、「最近删除」里恢复一条之前看现在是不是已经有一样的（导入 → 撤销 → 再导入 → 恢复，不能变成两份）。
// 只凭名字一样、或者连着同一张资料库的卡，都不算同一条：同一家银行开过两次同名的账户、同款的卡拿了两张（自己一张、AU 一张，或者关了又开）都是常有的。
// 名字（或者同一张资料库的卡）+ 尾号 + 开卡 / 开户日期都对上才是同一条；名字对上、尾号或日期对不齐的是「可能是同一条」，让人自己选。
// 规则见 docs/DATA_MODEL.md「Notion 导入」。
import { normName } from './store.js';
import { product } from './catalog.js';
import { str } from './util.js';

/** @typedef {{ name: string, ending: string, date: string, product: string }} Ident */

/** 尾号比较时不管空格、「…」「...」、「·」和大小写：自己在 App 里填的「…1234」和 Notion 的「(...1234)」是同一个 @param {unknown} e */
export const endingKey = e => str(e).normalize('NFKC').toLowerCase().replace(/[\s.…·]/g, '');

/**
 * 比较用的几样：名字、尾号、开卡 / 开户日期、资料库的卡。卡的名字没写时用资料库的全名（在 App 里加的卡、导入时名字就是官方名字的，都没写名字）。
 * name 给了就用它（Notion 原来的名字：导入时官方名字会存成空的）
 * @param {'cards' | 'accounts'} kind @param {any} r @param {string} [name]
 * @returns {Ident}
 */
export function identOf(kind, r, name) {
  const prod = kind === 'cards' ? product(r && r.product) : null;
  return { name: normName(name || str(r && r.name) || (prod ? prod.name : '')), ending: endingKey(r && r.ending), date: str(r && r.openDate), product: prod ? prod.id : '' };
}
/** 名字一样，或者连着同一张资料库的卡 @param {Ident} a @param {Ident} b */
const sameWho = (a, b) => (!!a.name && a.name === b.name) || (!!a.product && a.product === b.product);
/** 同一条：名字（或同一张资料库的卡）、尾号、日期都一样 @param {Ident} a @param {Ident} b */
export const sameIdent = (a, b) => sameWho(a, b) && a.ending === b.ending && a.date === b.date;
/**
 * 可能是同一条（不是 sameIdent 的时候才看）：名字对上了，但
 *   'ending'  日期一样、尾号一边没写（多半是同一条，只是一边没填尾号）
 *   'twin'    日期一样、尾号都写了又不一样（同一天开的两张：自己的和 AU 的，多半是两条）
 *   'date'    尾号一样、日期不一样（多半是同一条，日期改过）
 * 都不是 → null
 * @param {Ident} a @param {Ident} b @returns {'ending' | 'twin' | 'date' | null}
 */
export function maybeIdent(a, b) {
  if (!sameWho(a, b) || sameIdent(a, b)) return null;
  if (a.date === b.date) return a.ending && b.ending ? 'twin' : 'ending';
  if (a.ending && a.ending === b.ending) return 'date';
  return null;
}
