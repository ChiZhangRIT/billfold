// 信用卡（#/cards）：在用的卡（正常持卡、刚开卡消费中）按发卡行分组，组名写着几张；左上角「⋯」能换成按开卡时间排（新开的在前），记在本机设置 cardsView.group。
// 每一行：卡面的小图、名字（cardShort：自己起的 → 资料库的短名；从 Notion 导入、连上资料库的卡名字是空的，写资料库的短名）、尾号 · 哪年哪月开卡，
// 右边是年费（免年费的淡一点）和状态：开卡奖励还差多少（琥珀色）、AU、商业卡。点了进那张卡（#/c/<id>）。
// 已关的卡收在最下面「已关卡（N）」里，展开没有记在 cardsView.closed；关掉的卡卡面是灰的，右边不写年费（已经不扣了）。
// 最上面一句：在用几张 · 年费合计 · 5/24 几张（AU 另算时写「算上 AU 几张」），和概览的数同一个算法（core/cards.js 的 cardTotals）。
// 右上角「用哪张卡」（#/earn）、「添加信用卡」（#/c/new，⌘N / Ctrl+N 也是）；375 宽以下只留图标（字在 aria-label 里，读屏照样念）。
// 宽屏双栏时在左栏（params.pane === 'list'）：右栏正在看的那张（params.selected）高亮；那张是已关的卡就先把「已关卡」展开，不然高亮的那一行看不见。
// 没有输入框：数据变了由 app 整页重画（保留滚动，带 data-fid 的控件放回焦点）；只改显示的（分组、展开）是本机设置，不通知 app，自己就地重画。
import { h, icon, linkTo, topBar } from '../ui/dom.js';
import { t } from '../i18n.js';
import { pill } from '../ui/parts.js';
import { cardFaceEl } from '../ui/cardTile.js';
import { isNewKey, isTextField } from '../ui/form.js';
import { cardSections, cardTotals, cardShort, cardFee, feeSource, isBusiness, endingText, subInfo } from '../core/cards.js';
import { product } from '../core/catalog.js';
import { fmtMonth, isDay } from '../core/days.js';
import { fmtUsd } from '../core/money.js';

const GROUPS = ['issuer', 'opened'];
/** 为哪张选中的卡自动展开过「已关卡」：数据一变 app 就整页重画（又调一次 render），只在换了选中的卡时展开一次，用户收起来就不再打开 */
let autoOpenedFor = null;

export function render(main, params, ctx) {
  const lang = ctx.lang();
  const today = ctx.today();
  const view = () => {
    const v = { group: 'issuer', closed: false, ...(ctx.local.cardsView || {}) };
    return { group: GROUPS.includes(v.group) ? v.group : 'issuer', closed: v.closed === true };
  };
  const setView = (patch) => ctx.setLocal({ cardsView: { ...ctx.local.cardsView, ...patch } });
  const href = (c) => '#/c/' + encodeURIComponent(c.id);
  const isSel = (c) => params.pane === 'list' && !!params.selected && params.selected === c.id;

  // 右栏打开的是一张已关的卡（从概览、最近删除点进去）：「已关卡」先展开（记下来：之后照常能收起）
  if (params.pane === 'list' && params.selected && params.selected !== autoOpenedFor && cardSections(ctx.state).closed.some(c => c.id === params.selected)) {
    autoOpenedFor = params.selected;
    if (!view().closed) setView({ closed: true });
  }

  /** 名字下面那一行：尾号 · 哪年哪月开卡；关掉的卡写哪年哪月关的（还没写关卡日期的照写开卡） */
  function subLine(c) {
    const closed = c.status === 'closed';
    const when = closed && isDay(c.closeDate) ? t('card.closedMonth', { month: fmtMonth(c.closeDate, lang) })
      : isDay(c.openDate) ? t('card.openedMonth', { month: fmtMonth(c.openDate, lang) }) : '';
    return [endingText(c.ending), when].filter(Boolean).join(' · ');
  }
  /** 右边：年费（关掉的卡不写）+ 状态的小标签。颜色只是辅助，字本身说清楚（「还差 $1,150」「AU」「商业卡」） */
  function side(c) {
    const closed = c.status === 'closed';
    const tags = [];
    if (!closed) {
      const s = subInfo(c, today);
      // 开卡奖励在进行中：还差多少（钱已经花够、等到账的写「已达标」）；没写要花多少的「刚开卡消费中」照写状态
      if (s.state === 'active' && (s.qualified || s.left != null)) tags.push(pill(s.qualified ? t('card.subQualifiedPill') : s.left > 0 ? t('card.subLeftPill', { left: fmtUsd(s.left) }) : t('card.subMetPill'), 'warn'));
      else if (c.status === 'spending') tags.push(pill(t('card.status.spending'), 'warn'));
    }
    if (c.au) tags.push(pill(t('card.auTag'), 'muted'));
    if ((product(c.product) || {}).store) tags.push(pill(t('card.storeTag'), 'muted'));
    if (isBusiness(c)) tags.push(pill(t('card.kind.business'), 'muted'));
    const fee = closed ? null : cardFee(c);
    // 资料库没确认现行年费（自己也没写）：写「年费待确认」，不当成免年费
    const val = fee == null ? (!closed && feeSource(c) === 'unknown' && product(c.product) ? h('span.rec-val.cl-free', null, t('card.feePendingShort')) : null) : fee > 0
      ? h('span.rec-val', null, fmtUsd(fee), h('span.cl-per', null, t('card.perYear')))
      : h('span.rec-val.cl-free', null, t('card.feeNoneShort'));     // 列表里写短的（英文的 No annual fee 会把卡名挤掉）
    if (!val && !tags.length) return null;
    return h('span.rec-side', null, val, tags.length ? h('span.cl-tags', null, tags) : null);
  }
  function row(c) {
    const sel = isSel(c), sub = subLine(c);
    return h('li', null, h('a.group-row.rec-row.go.cl-row' + (c.status === 'closed' ? '.dim' : '') + (sel ? '.sel' : ''), {
      href: href(c), onclick: linkTo(ctx, href(c).slice(1)), 'aria-current': sel ? 'page' : null, dataset: { id: c.id, fid: 'card-' + c.id },
    },
    cardFaceEl(c),
    h('span.rec-main', null, h('span.rec-title', null, cardShort(c) || t('card.untitled')), sub ? h('span.rec-sub', null, sub) : null),
    side(c)));
  }
  const list = (cards, label) => h('ul.group.cl-list', { 'aria-label': label }, cards.map(row));

  // ---------- 「⋯」：显示方式（按发卡行分组 / 按开卡时间排） ----------
  function openView() {
    const cur = view().group;
    const sh = ctx.sheet(api => {
      const opt = (g, label) => h('button.group-row.cl-opt', {
        type: 'button', 'aria-pressed': String(g === cur), dataset: { fid: 'cards-g-' + g },
        onclick: () => { api.close(); if (g !== cur) { setView({ group: g }); redraw('cards-more'); } },
      }, h('span.cl-opt-t', null, label), g === cur ? icon('check', { cls: 'cl-opt-ic' }) : null);
      return h('div.group.cl-menu', { role: 'group', 'aria-label': t('card.view') }, opt('issuer', t('card.groupIssuer')), opt('opened', t('card.groupOpened')));
    }, { title: t('card.view'), cls: 'cl-sheet' });
    // 焦点先给现在选着的那一项（不是右上角的 ✕）：读屏一打开就听到现在是哪种
    const on = sh && sh.el && sh.el.querySelector('[aria-pressed="true"]');
    if (on) on.focus();
  }

  function draw() {
    const v = view();
    const { open, closed } = cardSections(ctx.state, { group: v.group });
    const any = open.length + closed.length > 0;
    const bar = topBar(
      h('button.icon-btn.cl-more', { type: 'button', 'aria-label': t('card.view'), title: t('card.view'), 'aria-haspopup': 'dialog', dataset: { fid: 'cards-more' }, onclick: openView }, icon('more')),
      h('span.cl-acts', null,
        // 字放在 span 里：窄的手机（375 以下）只留图标（css/cards.css），读屏照样念 aria-label
        h('a.tb-btn.cl-earn', { href: '#/earn', 'aria-label': t('nav.earn'), onclick: linkTo(ctx, '/earn'), dataset: { fid: 'cards-earn' } }, icon('spark'), h('span.tb-label', null, t('nav.earn'))),
        h('a.tb-btn.cl-add', { href: '#/c/new', 'aria-label': t('card.add'), onclick: linkTo(ctx, '/c/new'), dataset: { fid: 'cards-add' } }, icon('plus'), h('span.tb-label', null, t('card.add')))));
    // 那一句的几段各自不折行：窄屏上只在「 · 」那里换行，不会把「（算上 AU 6 张）」拆成两半
    const head = h('header.page-head', null, h('h1.lt', null, t('nav.cards')),
      any ? h('p.cl-sum', null, summary().map((x, i) => [i ? ' · ' : null, h('span.cl-sum-part', null, x)])) : null);

    if (!any) {
      // 一张卡也没有：说一句怎么开始；Notion 里有现成的表就去导入
      main.append(bar, head, h('div.page', null, h('div.empty.cl-empty', null,
        icon('card', { cls: 'cl-empty-ic' }),
        h('p.cl-empty-t', null, t('card.none')),
        h('p.small.cl-empty-hint', null, t('card.noneHint')),
        h('a.btn.primary.cl-empty-add', { href: '#/c/new', onclick: linkTo(ctx, '/c/new'), dataset: { fid: 'cards-first' } }, icon('plus'), t('card.addFirst')),
        h('a.cl-import', { href: '#/settings/data', onclick: linkTo(ctx, '/settings/data'), dataset: { fid: 'cards-import' } }, t('card.importNotion')))));
      return;
    }
    const groups = open.map(g => {
      // 按开卡时间排只有一组：不要组名（顺序看每一行的开卡年月就知道）
      if (v.group === 'opened') return list(g.cards, t('nav.cards'));
      const title = g.title || t('card.noIssuer');
      return h('section.cl-sec', { dataset: { key: g.key } },
        h('h2.group-h.cl-h', null, h('span.cl-h-name', null, title), h('span.cl-h-n', null, ' · ' + t('card.nCards', { n: g.cards.length }))),
        list(g.cards, title));
    });
    const closedSec = closed.length ? h('section.cl-closed', null,
      h('button.sec-toggle', { type: 'button', 'aria-expanded': String(v.closed), dataset: { fid: 'cards-closed' },
        onclick: () => { setView({ closed: !view().closed }); redraw('cards-closed'); } },
      icon('chev', { cls: 'sec-chev' }), h('span', null, t('card.closedN', { n: closed.length }))),
      v.closed ? list(closed, t('card.closedN', { n: closed.length })) : null) : null;
    main.append(bar, head, h('div.page.cl-page' + (v.group === 'opened' ? '.flat' : ''), null,
      open.length ? groups : h('p.cl-none', null, t('card.noneOpen')),
      closedSec));
  }
  /** 最上面那一句：在用几张 · 年费合计（都免年费就不写）· 5/24 几张（有 AU 计入时写算上 AU 几张） */
  function summary() {
    const tot = cardTotals(ctx.state, today);
    const s = tot.s524;
    return [
      t('card.sumOpen', { n: tot.open }),
      tot.fees > 0 ? t('card.sumFees', { fee: fmtUsd(tot.fees) }) : null,
      // 年费不知道的没算进合计：说出来，不当成 0
      tot.feeUnknown ? t('card.sumFeesUnknown', { n: tot.feeUnknown }) : null,
      s.countAU > s.count ? t('card.sum524AU', { n: s.count, m: s.countAU }) : t('card.sum524', { n: s.count }),
      // 缺开卡日期的没算进去：说出来，不当成 0
      s.unknown + s.unknownAU ? t('card.sum524Unknown', { n: s.unknown + s.unknownAU }) : null,
    ].filter(Boolean);
  }
  /** 只改显示的开关（分组、展开）：就地重画，焦点回到刚点的那个控件（重画以后是新的按钮） */
  function redraw(fid) {
    main.replaceChildren();
    draw();
    const el = fid ? main.querySelector(`[data-fid="${fid}"]`) : null;
    if (el) el.focus({ preventScroll: true });
  }

  // ⌘N（别的系统 Ctrl+N）= 添加信用卡（双栏时右栏开着一张卡也是）。面板开着、正在输入框里打字时不管；已经在添加的那一页上不再开一次
  function onKey(e) {
    if (!isNewKey(e) || document.querySelector('dialog[open]') || isTextField(document.activeElement)) return;
    e.preventDefault();
    const r = ctx.route;
    if (r && r.name === 'cardEdit' && r.sub === 'new') return;
    ctx.navigate('/c/new');
  }
  document.addEventListener('keydown', onKey);

  draw();
  return () => document.removeEventListener('keydown', onKey);
}
