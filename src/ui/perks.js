// 其他权益：卡片页、福利页同一个画法。分组在 core/catalog.js 的 perkGroups（会籍、保险与保障、服务）；
// 保险条款多、平时用不上，默认收起，组名就是开关；只有服务一组的不写小标题（一眼看完的几句不必分）
import { h } from './dom.js';
import { t } from '../i18n.js';
import { perkGroups, text } from '../core/catalog.js';

/**
 * @param {any} prod @param {string} lang
 * @param {{ extra?: ((i: number) => any) | null, open?: boolean, onToggle?: ((open: boolean) => void) | null, fid?: string }} [opts]
 *   extra 每一条后面加的（卡片页的待确认，按资料库里原来的序号）；open 保险那一组展开着；fid 保险那一组开关的 data-fid
 * @returns {any[]}
 */
export function perkList(prod, lang, { extra = null, open = false, onToggle = null, fid = 'perk-cover' } = {}) {
  const groups = perkGroups(prod);
  const solo = groups.length === 1 && groups[0].kind === 'service';
  const list = (/** @type {{ i: number, text: any }[]} */ items) => h('ul.cd-bullets.perk-list', null, items.map(({ i, text: x }) => {
    const p = extra ? extra(i) : null;
    return h('li', null, text(x, lang), p ? [' ', p] : null);
  }));
  // 收起的保险里有待确认的：组名旁边说一句（和参考资料收起时一样），不让缺口跟着藏起来
  const pending = (/** @type {{ i: number }[]} */ items) => !!extra && items.some(({ i }) => !!extra(i));
  return groups.map(g => (g.kind === 'protection'
    ? h('details.perk-fold', { open: open || null, ontoggle: (/** @type {any} */ e) => { if (onToggle) onToggle(!!e.target.open); } },
      h('summary.perk-h', { dataset: { fid } }, t('card.perk.protectionN', { n: g.items.length }), pending(g.items) ? [' ', h('span.fold-mark', null, t('card.foldPending'))] : null), list(g.items))
    : h('div.perk-group', null, solo ? null : h('h3.perk-h', null, t('ent.category.' + g.kind)), list(g.items))));
}
