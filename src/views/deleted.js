// 最近删除（#/deleted，从设置首页「数据」那一组进来）：删掉的信用卡、银行账户两组，各自新删的在前（core/deleted.js 的 recentlyDeleted）。
// 每一行和信用卡、账户列表上的一样认得出来：左边是卡面的小图 / 银行的小方块（ui/cardTile.js，装饰，读屏不念），名字（卡用列表上的短名：
// 自己起的 → 资料库的短名 →「未命名信用卡」，和列表、概览、福利页上的叫法一样；账户：账户名 →「未命名账户」），下面一小行是尾号（账户先写银行）、什么时候删的，
// 卡上记过的福利有几笔会一起回来（它们没有删，只是跟着卡藏起来）再写一行；右边「恢复」（读屏念「恢复「名字」」）。
// 恢复前问一下 core（restoreBlock：别的设备已经恢复了、地址不对时是 'gone'，说一声不恢复；restoreDup：现在已经有一条一样的——
// 多半是删掉以后又导入了一次——先问「恢复以后会有两份」），能恢复就 ctx.restore（弹「已恢复」，同步以后别的设备也跟着恢复）。
// 卡和账户都不多，不分页。没有输入框，数据变了由 app 整页重画；恢复之前焦点先给同一组的下一行（没有就上一行，整组都没了给标题），
// 重画后 app 按 data-fid 放回同一个按钮，键盘、读屏不掉回页首。
import { h, icon, pushFrame } from '../ui/dom.js';
import { t } from '../i18n.js';
import { str } from '../core/util.js';
import { cardShort, endingText } from '../core/cards.js';
import { accountName } from '../core/accounts.js';
import { recentlyDeleted, restoreBlock, restoreDup, usageWithCard, DELETED_KINDS } from '../core/deleted.js';
import { fmtWhen } from '../core/dates.js';
import { cardFaceEl, bankTileEl } from '../ui/cardTile.js';

export function render(main, params, ctx) {
  const lang = ctx.lang();
  const page = pushFrame(main, ctx, t('deleted.title'), { cls: 'deleted' });
  const groups = recentlyDeleted(ctx.state);
  const nameOf = (c, r) => (c === 'cards' ? cardShort(r) || t('card.untitled') : accountName(r) || t('acct.untitled'));
  const fid = (c, r) => `del-${c}-${r.id}`;

  /**
   * 名字下面那一小行：银行（账户；账户名多半是「Total Checking」这种，不写银行认不出）、尾号、什么时候删的，中间用「 · 」隔开。
   * 卡不写发卡行：短名本来就带着牌子（Delta Platinum、Marriott Brilliant），卡面的颜色也认得出；多写一样，手机上这一行就要折成两行
   */
  function sub(c, r) {
    const bits = [c === 'accounts' ? str(r.bank).trim() : '', endingText(r.ending)].filter(Boolean).map(x => h('span', null, x));
    bits.push(h('span.del-at', null, fmtWhen(r.deletedAt || r.updatedAt, lang)));
    return h('span.del-sub.small.muted', null, bits.flatMap((b, i) => (i ? [' · ', b] : [b])));
  }
  /** 卡上记过的福利会跟着卡一起回来：单独一小行（接在尾号、时间后面会从句子中间折开） */
  function uses(c, r) {
    const n = c === 'cards' ? usageWithCard(ctx.state, r.id) : 0;
    return n ? h('span.del-sub.small.muted', null, t('deleted.withUses', { n })) : null;
  }
  function row(c, r, i, arr) {
    const name = nameOf(c, r);
    // 没写银行的账户：小方块用账户名的头一两个字，不是一个问号
    const tile = c === 'cards' ? cardFaceEl(r) : bankTileEl(str(r.bank).trim() || accountName(r));
    return h('li.group-row.del-row', { dataset: { id: r.id } },
      tile,
      h('span.del-text', null, h('span.del-name', null, name), sub(c, r), uses(c, r)),
      h('button.btn.small', { type: 'button', 'aria-label': t('deleted.restoreName', { name }), dataset: { fid: fid(c, r) },
        onclick: () => restore(c, r, name, arr[i + 1] || arr[i - 1] || null) }, t('deleted.restore')));
  }
  async function restore(c, r, name, next) {
    // 同步刚拉下来别的设备恢复了它、页面还没重画：说一声，不再恢复一遍
    const why = restoreBlock(ctx.state, c, r.id);
    if (why) { ctx.toast(t('deleted.block.' + why, { name }), { ms: 8000 }); return; }
    // 现在已经有一条一样的（多半是删掉以后又导入了一次）：先问，恢复了就是两份
    const dup = restoreDup(ctx.state, c, r.id);
    if (dup) {
      const other = [nameOf(c, dup), endingText(dup.ending)].filter(Boolean).join(' ');
      if (!(await ctx.confirm({ title: t('deleted.dupQ', { name }), message: t('deleted.dupMsg', { other }), confirmLabel: t('deleted.dupGo') }))) return;
      if (restoreBlock(ctx.state, c, r.id)) return;
    }
    // 这一行马上就没了：焦点先给同一组的下一行（没有就上一行，整组都没了给标题），重画后放回同一个按钮
    const el = main.querySelector(`[data-fid="${next ? fid(c, next) : 'del-title'}"]`);
    if (el) el.focus({ preventScroll: true });
    ctx.restore(c, r.id);
  }

  const title = main.querySelector('.nb-title');
  if (title) { title.tabIndex = -1; title.dataset.fid = 'del-title'; }
  // 什么都没删过：和 PickNest、Babble 一样一个淡淡的图标 + 一句话，说明放到下面一小行
  if (!DELETED_KINDS.some(c => groups[c].length)) {
    page.append(h('div.empty.del-empty', null, icon('trash'), h('p', null, t('deleted.empty')), h('p.small', null, t('deleted.lead'))));
    return;
  }
  page.append(h('p.del-lead', null, t('deleted.lead')));
  for (const c of DELETED_KINDS) {
    const arr = groups[c];
    if (!arr.length) continue;
    page.append(h('section.set-sec.del-sec', { dataset: { kind: c } },
      h('h2.group-h', null, t('deleted.sec.' + c)),
      h('ul.group.del-list', { 'aria-label': t('deleted.sec.' + c) }, arr.map((r, i) => row(c, r, i, arr)))));
  }
}
