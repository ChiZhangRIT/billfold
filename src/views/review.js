// 需要复核（#/review：概览的待办「N 项要复核」、设置首页「数据」那一组进来）：旧版推断出来的、导入以后没法确定的（core/review.js 的 reviewItems），
// 分几组，每一行给明确的选择，点了才改（10 秒内能撤销），不批量改：
//   到账：旧版按状态当成了到账的（没有到账日期）、写了奖励但到账没有不知道的 → 已到账 / 还没到账 / 不知道（ui/review.js 的 paidActs）
//   年费：导入时被自动改成跟着资料库的 → 固定成现在的数 / 就跟着资料库
//   资料库的卡：旧版连上的和名字对不上 → 保持 / 不关联 / 去编辑里换一张（编辑里会问是改正还是产品变更）
//   奖励的要求：以前导入的条件原文里有、「要求」里没有的（拿不准的才在这里）→ 补进要求 / 去编辑 / 不用了（ui/review.js 的 legacyReqRow）
//   笔记里的建议：已到账、已花、截止日、达标后几天到账、以前换过卡 → 采用 / 编辑笔记 / 忽略（ui/review.js 的 hintRow）
// 在用的卡、账户在前；关掉的收在每组最下面「已关的（N）」里（多半是很多年前的卡，不急）。名字是链接，点了去那张卡 / 那个账户。
// 没有输入框：数据变了由 app 整页重画；按钮带 data-fid，点完以后焦点给同一组的下一行（这一行会没了）。
import { h, icon, pushFrame, linkTo } from '../ui/dom.js';
import { t } from '../i18n.js';
import { reviewItems, resolveFee, resolveLink } from '../core/review.js';
import { own, str } from '../core/util.js';
import { cardShort, endingText, subInfo } from '../core/cards.js';
import { accountName, bonusInfo } from '../core/accounts.js';
import { product } from '../core/catalog.js';
import { fmtUsd } from '../core/money.js';
import { fmtDate } from '../core/days.js';
import { cardFaceEl, bankTileEl } from '../ui/cardTile.js';
import { hintRow, paidActs, legacyReqRow } from '../ui/review.js';

/** 每组「已关的」展开着没有（只在这次打开 App 里） */
const closedOpen = new Set();
const GROUPS = /** @type {const} */ ([['paid', ['paidGuess', 'paid']], ['fee', ['fee']], ['link', ['link']], ['req', ['req']], ['hint', ['hint']]]);

export function render(main, params, ctx) {
  const lang = ctx.lang(), today = ctx.today();
  const page = pushFrame(main, ctx, t('rev.title'), { cls: 'review', back: '/settings', backLabel: t('nav.settings') });
  const title = main.querySelector('.nb-title');
  if (title) { title.tabIndex = -1; title.dataset.fid = 'rv-title'; }
  const items = reviewItems(ctx.state, today);
  if (!items.length) {
    page.append(h('div.empty.rv-empty', null, icon('check'), h('p', null, t('rev.empty')), h('p.small', null, t('rev.emptyLead'))));
    return undefined;
  }
  const rec = (/** @type {any} */ it) => own(own(ctx.state.data, it.col), it.id);
  const path = (/** @type {any} */ it) => '/' + (it.col === 'cards' ? 'c/' : 'a/') + encodeURIComponent(it.id);
  const label = (/** @type {any} */ it) => it.name || t(it.col === 'cards' ? 'card.untitled' : 'acct.untitled');
  /** 焦点给下一行的同一种按钮（这一行点完就没了）；没有就给标题 @param {string | null} next */
  const focusNext = next => () => {
    const el = main.querySelector(`[data-fid="${next || 'rv-title'}"]`);
    if (el) el.focus({ preventScroll: true });
  };
  /** 一行的头：小卡面 / 银行方块、名字（链接）、尾号 @param {any} it @param {any} [sub] */
  function head(it, sub = null) {
    const r = rec(it);
    return h('div.rv-head', null,
      it.col === 'cards' ? cardFaceEl(r) : bankTileEl(str(r && r.bank).trim() || label(it)),
      h('span.rv-head-text', null,
        h('a.rv-name', { href: '#' + path(it), onclick: linkTo(ctx, path(it)) }, label(it), r && r.ending ? h('span.muted', null, ' ' + endingText(r.ending)) : null),
        sub ? h('span.small.muted', null, sub) : null));
  }
  /** 到账那一行：奖励是什么、为什么要确认，下面三个选择 @param {any} it @param {string | null} next 下一行按钮的 fid */
  function paidRow(it, next) {
    const r = rec(it);
    const info = it.col === 'cards' ? subInfo(r, today) : bonusInfo(r, today);
    const what = it.col === 'cards' ? str(info.offer).trim() : info.amount != null ? fmtUsd(info.amount) : str(info.req);
    const why = it.kind === 'paidGuess' ? t('rev.why.guess') : info.by ? t('rev.why.past', { date: fmtDate(info.by, lang) }) : t('rev.why.noDate');
    return h('li.rv-item', null, head(it, [what, why].filter(Boolean).join(' · ')),
      // 账户「到账没有不知道」时记着的 'no' 只是读入时替旧记录补的（自己说过没到的已经是在等了）：按下的是「不知道」
      paidActs(ctx, { col: it.col, id: it.id, current: it.col === 'accounts' && info.state === 'unknown' ? '' : info.paid, guess: it.kind === 'paidGuess', today: ctx.today, onDone: focusNext(next), prefix: 'rv-' + it.id }));
  }
  function feeRow(it, next) {
    const fee = it.fee;
    const shown = fee > 0 ? fmtUsd(fee) : t('card.feeNone');
    return h('li.rv-item', null, head(it, t('rev.feeQ', { fee: shown })),
      h('div.rv-acts', null,
        h('button.btn.small.primary', { type: 'button', dataset: { fid: 'rv-' + it.id + '-fix' },
          onclick: () => { ctx.mutate(s => resolveFee(s, it.id, fee, Date.now()), { undoLabel: t('rev.feeFixed', { fee: shown }) }); focusNext(next)(); } }, t('rev.feeFix', { fee: shown })),
        h('button.btn.small', { type: 'button', dataset: { fid: 'rv-' + it.id + '-follow' },
          onclick: () => { ctx.mutate(s => resolveFee(s, it.id, null, Date.now()), { undoLabel: t('rev.feeFollowed') }); focusNext(next)(); } }, t('rev.feeFollow'))));
  }
  function linkRow(it, next) {
    const r = rec(it);
    const p = product(r && r.product);
    return h('li.rv-item', null, head(it, t('rev.linkQ', { name: str(r && r.name), product: p ? p.short || p.name : '' })),
      h('div.rv-acts', null,
        h('button.btn.small', { type: 'button', dataset: { fid: 'rv-' + it.id + '-keep' },
          onclick: () => { ctx.mutate(s => resolveLink(s, it.id, 'keep', Date.now()), { undoLabel: t('rev.linkKept') }); focusNext(next)(); } }, t('rev.linkKeep')),
        h('button.btn.small', { type: 'button', dataset: { fid: 'rv-' + it.id + '-drop' },
          onclick: () => { ctx.mutate(s => resolveLink(s, it.id, '', Date.now()), { undoLabel: t('rev.linkDropped') }); focusNext(next)(); } }, t('rev.linkDrop')),
        h('a.btn.small', { href: '#' + path(it) + '/edit', onclick: linkTo(ctx, path(it) + '/edit') }, t('rev.linkOther'))));
  }
  /** 一行的第一个按钮的 fid（点完以后焦点给下一行的它） @param {any} it */
  const firstFid = it => (it.kind === 'fee' ? 'rv-' + it.id + '-fix' : it.kind === 'link' ? 'rv-' + it.id + '-keep' : it.kind === 'req' ? 'rq-' + it.id + '-skip'
    : it.kind === 'hint' ? 'hint-' + it.id + '-' + it.hint.id.replace(/[^\w-]/g, '_') + (it.hint.field === 'change' ? '-edit' : '-use') : 'rv-' + it.id + '-yes');
  /** @param {any} it @param {string | null} next */
  function rowOf(it, next) {
    if (it.kind === 'fee') return feeRow(it, next);
    if (it.kind === 'link') return linkRow(it, next);
    if (it.kind === 'hint') return hintRow(ctx, it, { lang, today: ctx.today, showName: true, onDone: focusNext(next) });
    if (it.kind === 'req') { const r = rec(it); return legacyReqRow(ctx, it, { current: r ? (it.col === 'cards' ? r.sub : r.bonus).req : '', showName: true, onDone: focusNext(next) }); }
    return paidRow(it, next);
  }

  page.append(h('p.rv-lead', null, t('rev.lead')));
  for (const [g, kinds] of GROUPS) {
    const list = items.filter(it => kinds.includes(it.kind));
    if (!list.length) continue;
    const open = list.filter(it => it.open), shut = list.filter(it => !it.open);
    const all = [...open, ...(closedOpen.has(g) ? shut : [])];
    const lis = (/** @type {any[]} */ arr) => arr.map((it) => { const i = all.indexOf(it); const nx = all[i + 1] || all[i - 1]; return rowOf(it, nx ? firstFid(nx) : null); });
    page.append(h('section.set-sec.rv-sec', { dataset: { group: g } },
      h('h2.group-h', null, t('rev.h.' + g, { n: list.length })),
      open.length ? h('ul.rv-list', { 'aria-label': t('rev.h.' + g, { n: list.length }) }, lis(open)) : null,
      shut.length ? h('div.rv-closed', null,
        h('button.sec-toggle', { type: 'button', 'aria-expanded': String(closedOpen.has(g)), dataset: { fid: 'rv-closed-' + g },
          onclick: () => { if (closedOpen.has(g)) closedOpen.delete(g); else closedOpen.add(g); ctx.refresh(); } },
        icon('chev', { cls: 'sec-chev' }), h('span', null, t('rev.closedN', { n: shut.length }))),
        closedOpen.has(g) ? h('ul.rv-list', null, lis(shut)) : null) : null,
      h('p.group-foot', null, t('rev.foot.' + g))));
  }
  return undefined;
}
