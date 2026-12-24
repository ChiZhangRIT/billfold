// 福利总览：与卡片页共用权益目录及记录入口，按可用、进度、完整目录查看。
// 关掉的卡上还能用的券照样列（券有自己的到期日，能不能用看发卡行）；数据变了、卡还是那几张时只重画结果，筛选和搜索框不动。
import { h, topBar, linkTo } from '../ui/dom.js';
import { t } from '../i18n.js';
import { openUsage } from '../ui/usageSheet.js';
import { openGoal } from '../ui/goalSheet.js';
import { openCards, cardShort } from '../core/cards.js';
import { live } from '../core/store.js';
import { vouchersOf, voucherState } from '../core/vouchers.js';
import { entitlementMode, cardEntitlements } from '../core/entitlements.js';
import { entitlementPanel } from '../ui/entitlements.js';

export function render(main, params, ctx) {
  const options = { mode: entitlementMode(ctx.local?.benefitsView?.filter), card: 'all', category: 'all', query: '' };
  let disposed = false, panel = null, shownIds = '';
  // 开着的面板：记下是哪张卡、打开时关没关（关掉的卡上的券也能打开；打开以后卡被删了、被关了就收起来）
  const sheets = new Map();
  const trackSheet = (sh, id) => { if (sh && typeof sh.close === 'function') sheets.set(sh, { id, closed: ctx.state.data.cards[id]?.status === 'closed' }); };
  /** 在用的卡 + 关掉了、还有能用的券的卡（券的那一项还在：自己加的删掉了的券不列，这张卡也不算） */
  const cardsNow = () => {
    const today = ctx.today();
    const closed = /** @type {any[]} */ (live(ctx.state, 'cards')).filter(c => c.status === 'closed' && vouchersOf(ctx.state, c.id, null, today).some(v => voucherState(v, today) === 'open')
      && cardEntitlements(ctx.state, c, today).length > 0);
    return [...openCards(ctx.state), ...closed];
  };
  function openPanel(opener, id, key, fid) {
    let sh; sh = opener(ctx, id, key, { onClose: () => { sheets.delete(sh); setTimeout(() => focus(fid), 0); } });
    trackSheet(sh, id);
  }
  function focus(fid) {
    if (disposed || typeof document === 'undefined') return;
    const el = main.querySelector(`[data-fid="${fid}"]`) || main.querySelector('[data-fid="ent-mode-' + options.mode + '"]');
    if (el) el.focus({ preventScroll: true });
  }
  /** 卡的那几张、名字和状态：变了整页重画（按卡筛选的选项、同名卡加尾号跟着变） @param {any[]} cards */
  const sig = cards => cards.map(c => [c.id, cardShort(c), c.ending, c.status].join(':')).join(' ');
  function draw() {
    const cards = cardsNow();
    shownIds = sig(cards);
    const head = h('header.page-head', null, h('h1.page-title', { tabindex: -1, dataset: { fid: 'ben-title' } }, t('nav.benefits')), h('p.page-sub', null, t('ent.lead')));
    main.replaceChildren(topBar(), head, h('div.page.ben-page', null,
      cards.length ? (panel = entitlementPanel(ctx, cards, options, { focus, trackSheet, sheetClosed: sh => sheets.delete(sh), openBenefit: (id, key, fid) => openPanel(openUsage, id, key, fid), openGoal: (id, key, fid) => openPanel(openGoal, id, key, fid), modeChanged(mode) {
        ctx.setLocal({ benefitsView: { ...(ctx.local?.benefitsView || {}), filter: mode } });
        redraw('ent-mode-' + mode);
      } })) : (panel = null, h('div.empty', null, h('p', null, t('ent.noCards')), h('a.btn.primary', { dataset: { fid: 'ben-add' }, href: '#/c/new', onclick: linkTo(ctx, '/c/new') }, t('ben.addCard'))))));
  }
  function redraw(fid = null) {
    const a = document.activeElement, was = a && main.contains(a) ? a.dataset?.fid : null;
    const sc = typeof ctx.layout === 'function' && ctx.layout() !== 'phone' ? main : document.scrollingElement;
    const top = sc ? sc.scrollTop : 0;
    options.mode = entitlementMode(ctx.local?.benefitsView?.filter);
    draw();
    if (sc) sc.scrollTop = top;
    if (fid || was) focus(fid || was);
  }
  draw();
  return {
    onChange() {
      if (disposed) return;
      for (const [sh, x] of sheets) { const c = ctx.state.data.cards[x.id]; if (!c || c.deleted || (c.status === 'closed' && !x.closed)) { sh.close(); sheets.delete(sh); } }
      // 卡还是那几张：只重画结果（正在搜索框里打字、用输入法选字不被打断）；卡变了才整页重画（卡的筛选要跟着变）
      if (panel && sig(cardsNow()) === shownIds) {
        const a = document.activeElement, was = a && main.contains(a) ? a.dataset?.fid : null;
        panel.refresh();
        // 焦点在结果里的一行上：那一行重画过了，按 data-fid 放回；在搜索框、筛选上的不动
        const now = document.activeElement;
        if (was && !(now && now !== document.body && main.contains(now))) focus(was);
        return;
      }
      redraw();
    },
    cleanup() { disposed = true; for (const sh of sheets.keys()) sh.close(); sheets.clear(); },
  };
}
