// @ts-check
// 最近删除（#/deleted）：删掉的信用卡、银行账户，各自新删的在前。删除一律是软删除（内容留着，照样同步、进备份），
// 所以这里一直列着、随时能恢复；恢复由页面调 ctx.restore（store.js 的 restoredRecord：修改时间晚于删除，别的设备上旧的删除盖不回来）。
// 删掉的卡上记过的福利（usage、券 vouchers）不跟着删：只是跟着卡藏起来（福利页、概览只看没删除的卡），恢复卡时原样一起回来，以前每一期用了多少照样算对。
// 记的一笔福利自己删掉只能马上撤销，不进这里（DATA_MODEL「所有记录共同的字段」）。
// 钱夹的卡和账户可以同名（同一个银行开两个支票账户、同一张卡开过两次），恢复时没有 PickNest 那种撞名的问题：只有「不在最近删除里了」不能恢复。
// 但「导入 → 撤销 → 再导入一次 → 又从最近删除里恢复」会变成两份一样的：恢复前看看现在有没有一样的（名字、尾号、日期都一样，core/ident.js），
// 有就让页面先问一句（restoreDup），不悄悄多一份，也不拦着（真有两条一样的也可能）。
import { own, isObj } from './util.js';
import { identOf, sameIdent } from './ident.js';

/** @typedef {import('./store.js').State} State */

/** 列出来的几种，也是页面上分组的顺序 */
export const DELETED_KINDS = /** @type {const} */ (['cards', 'accounts']);
/** @typedef {typeof DELETED_KINDS[number]} DeletedKind */

/** @param {State} state @param {string} c @returns {any[]} */
const all = (state, c) => Object.values(isObj(own(state && state.data, c)) ? state.data[c] : {}).filter(isObj);
/** 新删的在前；一样就按 id（每台设备排得一样） @param {any} a @param {any} b */
const newest = (a, b) => (b.deletedAt || b.updatedAt || 0) - (a.deletedAt || a.updatedAt || 0) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

/**
 * 最近删除里的：{ cards, accounts }，各自新删的在前
 * @param {State} state @returns {Record<DeletedKind, any[]>}
 */
export function recentlyDeleted(state) {
  /** @type {Record<DeletedKind, any[]>} */
  const out = { cards: [], accounts: [] };
  for (const c of DELETED_KINDS) out[c] = all(state, c).filter(r => r.deleted).sort(newest);
  return out;
}
/** 一共几项（设置首页「最近删除」后面的数） @param {State} state */
export const deletedCount = state => Object.values(recentlyDeleted(state)).reduce((n, arr) => n + arr.length, 0);

/** 删掉的卡恢复时一起回来的福利记录有几笔（记的每一笔和券；没删除的：自己删掉的那几笔不算，它们只能当时撤销） @param {State} state @param {string} cardId */
export const usageWithCard = (state, cardId) => ['usage', 'vouchers'].reduce((n, col) => n + all(state, col).filter(u => !u.deleted && u.card === cardId).length, 0);

/**
 * 能不能恢复：能 → null；不能 → 原因（文案 deleted.block.<原因>）。只有 'gone'：不在最近删除里了（别的设备已经恢复、地址不对、
 * 不是这里管的集合）。卡和账户可以同名，不查撞名
 * @param {State} state @param {string} collection @param {string} id
 * @returns {'gone' | null}
 */
export function restoreBlock(state, collection, id) {
  if (!(/** @type {readonly string[]} */ (DELETED_KINDS)).includes(collection)) return 'gone';
  const r = own(own(state && state.data, collection), id);
  return isObj(r) && r.deleted ? null : 'gone';
}

/**
 * 恢复这一条会不会多一份：现在没删除的里面有一样的（名字或同一张资料库的卡 + 尾号 + 日期，core/ident.js）→ 那一条；没有 → null
 * @param {State} state @param {string} collection @param {string} id @returns {any | null}
 */
export function restoreDup(state, collection, id) {
  if (collection !== 'cards' && collection !== 'accounts') return null;
  const r = own(own(state && state.data, collection), id);
  if (!isObj(r)) return null;
  const me = identOf(collection, r);
  return all(state, collection).find(x => !x.deleted && x.id !== id && sameIdent(identOf(collection, x), me)) || null;
}
