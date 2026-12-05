// 福利（#/benefits，README「福利」）：在用的卡要追踪的福利放在一页（core/benefits.js 的 allStatuses：正常持卡、刚开卡消费中的卡，隐藏的不列），
// 按哪天重置分组（byReset：早的在前，组名「2027年1月1日重置 · 还有 29 天」，今年的日子不写年；一次性的、4 年内没用过的放最后「随时可用」；
// 一组全是在等 4 年的写「哪天起又可以用」，一组全是那一期以后就没有了的写「哪天结束 · 还有几天」）。每一行：小卡面、福利名、右边还剩多少（按张数的写几张；用完了「已用完」，4 年一次在等的「已用过」），
// 下面「卡的短名 · 多久重置」（最后一期的写「哪天结束」）、右边已用多少（$10 / $25），一条进度条（读屏念「Marriott Brilliant 餐饮额度：已用 $10，共 $25」）。点一行打开记一笔的面板（ui/usageSheet.js）。
// 大标题下面一句：这一期还剩多少钱、几项没用完（leftTotal：按张数的只算项数）；再下面「没用完 / 全部」（本机设置 benefitsView.filter，
// 「没用完」只列还有剩的，4 年一次在等的用不了、不算）。没有在用的卡、在用的卡都没有要追踪的福利时一句话 + 「添加信用卡」。
// 自己管更新（返回 onChange）：数据变了就地重画，不整页卸载——记一笔的面板挂在这一页 ctx 上的订阅不会被取消；
// 焦点在带 data-fid 的按钮上时放回去；面板关了焦点回到点开它的那一行（重画过就找同一个 data-fid 的新按钮）。
import { h, icon, topBar, linkTo } from '../ui/dom.js';
import { t } from '../i18n.js';
import { allStatuses, byReset, leftTotal } from '../core/benefits.js';
import { voucherRows } from '../core/vouchers.js';
import { openCards, cardShort, endingText } from '../core/cards.js';
import { fmtUsd } from '../core/money.js';
import { isDay } from '../core/days.js';
import { sec } from '../ui/parts.js';
import { cardFaceEl } from '../ui/cardTile.js';
import { openUsage, benefitName, leftText, hasLeft, ratioText, usedSr, usageMeter, dayText } from '../ui/usageSheet.js';

/** @typedef {import('../core/benefits.js').Row} Row */

const FILTERS = /** @type {const} */ (['left', 'all']);
/**
 * 「没用完」：还有剩、现在就能用的。和 leftTotal 数「几项没用完」是同一个规则（ok / 4 年内没用过的、还剩 > 0），
 * 拿它数这一行算不算，规则只在 core 里写一遍
 * @param {Row} r
 */
const isLeft = r => leftTotal([r]).items > 0;

export function render(main, params, ctx) {
  const lang = ctx.lang();
  /** 本机设置里存的看法；认不出的按「没用完」 */
  const filterNow = () => (ctx.local && ctx.local.benefitsView && ctx.local.benefitsView.filter === 'all' ? 'all' : 'left');

  function setFilter(f) {
    if (f === filterNow()) return;
    ctx.setLocal({ benefitsView: { ...((ctx.local && ctx.local.benefitsView) || {}), filter: f } });
    redraw('ben-f-' + f);
  }
  /** 点一行：打开记一笔的面板；关了以后焦点回到这一行（面板开着时这一页可能重画过，按 data-fid 找新的那个） */
  function openRow(cardId, key, fid) {
    openUsage(ctx, cardId, key, { onClose: () => setTimeout(() => {
      const a = document.activeElement;
      if (a && a !== document.body && a.isConnected !== false && main.contains(a)) return;
      const el = main.querySelector(`[data-fid="${fid}"]`);
      if (el) el.focus({ preventScroll: true });
    }, 0) });
  }

  /**
   * 组名：哪天重置、还有几天；一组全是在等 4 年的写「哪天起又可以用」；一组全是那天以后就没有了的写「哪天结束」（最后一天）；没有重置日的「随时可用」
   * @param {{ resets: string | null, ends: boolean, rows: Row[] }} g @param {string} today
   */
  function groupTitle(g, today) {
    if (!g.resets) return t('ben.available');
    if (g.ends) return t('ben.endsIn', { date: dayText(g.rows[0].status.ends, lang, today), n: g.rows[0].status.daysLeft });
    const vars = { date: dayText(g.resets, lang, today), n: g.rows[0].status.daysLeft };
    return t(g.rows.every(r => r.status.state === 'cooldown') ? 'ben.cooldownIn' : 'ben.resetsIn', vars);
  }
  /**
   * 卡在行里叫什么：短名；同名的卡有好几张（主卡和 AU 卡、同一种卡开了两张）时后面加尾号，分得出是哪张
   * @param {Row[]} rows
   */
  function cardLabels(rows) {
    const byName = new Map();
    for (const { card } of rows) {
      const n = cardShort(card) || t('card.untitled');
      if (!byName.has(n)) byName.set(n, new Set());
      byName.get(n).add(card.id);
    }
    /** @param {any} card */
    return card => {
      const n = cardShort(card) || t('card.untitled');
      return byName.get(n).size > 1 && card.ending ? `${n} ${endingText(card.ending)}` : n;
    };
  }
  /**
   * 一行（整行是按钮）：小卡面；福利名和右边还剩多少一行，下面「卡 · 多久重置」和右边已用多少（$32.40 / $50）一行，再下面进度条。
   * 数都放在右边的字里（不放 .rec-side）：进度条才一样长，不跟着右边的字忽长忽短
   * @param {Row} r @param {(card: any) => string} label @param {boolean} [groupEnds] 这一组的组名已经写了哪天结束
   */
  function row(r, label, groupEnds = false) {
    const { card, status: st } = r;
    const name = benefitName(st.version, lang);
    const cl = label(card);
    const period = st.version && st.version.period ? String(st.version.period) : '';
    // 和别的一起在那天重置、自己却是那天以后就没有了的：行里写哪天结束（组名说的是重置）
    const when = st.ends && !st.resets && !groupEnds ? t('ben.ends', { date: dayText(st.ends, lang, ctx.today()) }) : period ? t('per.' + period) : '';
    const fid = `ben-${card.id}-${st.def.key}`;
    return h('li', null, h('button.group-row.rec-row.ben-row', { type: 'button', dataset: { fid, card: card.id, key: st.def.key }, onclick: () => openRow(card.id, st.def.key, fid) },
      cardFaceEl(card, { size: 'mini' }),
      h('span.rec-main', null,
        h('span.ben-top', null, h('span.rec-title', null, name), h('span.rec-val' + (hasLeft(st) ? '' : '.ben-done'), null, leftText(st))),
        // 已用多少：看的是短写法「$32.40 / $50」（挨着进度条看得懂），读屏念整句「已用 $32.40，共 $50」
        h('span.ben-sub', null, h('span.rec-sub', null, when ? `${cl} · ${when}` : cl),
          h('span.ben-used', { 'aria-hidden': 'true' }, ratioText(st)), h('span.sr-only', null, usedSr(st))),
        usageMeter(`${cl} ${name}`, st))));
  }

  /**
   * 券的一行：能用的一张券（右边还有几天到期，31 天内琥珀色；下面「卡 · 哪天到期」），或者这一期预计会发、还没记收到的（右边淡的「还没收到」）。点了打开券的面板
   * @param {import('../core/vouchers.js').VoucherRow} r @param {(card: any) => string} label @param {string} today
   */
  function voucherRow(r, label, today) {
    const { card, def, voucher: v } = r;
    const version = def.versions[def.versions.length - 1];
    const name = benefitName(version, lang), cl = label(card);
    const fid = v ? 'vch-' + v.id : `vchm-${card.id}-${def.key}`;
    // 下面一行放不下「哪天到期 · 还有几天」（手机上会截断）：还有几天写在右边
    const when = v ? (isDay(v.expires) ? t('vch.expiresOn', { date: dayText(v.expires, lang, today) }) : t('vch.noExpiry'))
      : t('vch.missing', { n: r.missing });
    const right = v && r.daysLeft != null ? t('vch.daysLeft', { n: r.daysLeft }) : v ? t('vch.one') : null;
    return h('li', null, h('button.group-row.rec-row.ben-row.vc-ben' + (v ? '' : '.vc-missing'), { type: 'button', dataset: { fid, card: card.id, key: def.key },
      onclick: () => openRow(card.id, def.key, fid) },
      cardFaceEl(card, { size: 'mini' }),
      h('span.rec-main', null,
        h('span.ben-top', null, h('span.rec-title', null, name), right ? h('span.rec-val' + (r.daysLeft != null && r.daysLeft <= 31 ? '.vc-soon' : ''), null, right) : null),
        h('span.ben-sub', null, h('span.rec-sub', null, `${cl} · ${when}`)))));
  }

  function draw() {
    const today = ctx.today();
    const rows = allStatuses(ctx.state, today);
    const vrows = voucherRows(ctx.state, today);
    const head = h('header.page-head', null, h('h1.lt', null, t('nav.benefits')));
    if (!rows.length && !vrows.length) {
      // 什么都没有：没有在用的卡，或者在用的卡都没有要追踪的福利（资料库里没有的卡、福利都隐藏了）
      const none = !openCards(ctx.state).length;
      main.append(topBar(), head, h('div.page.ben', null, h('div.empty.ben-empty', null,
        icon('gift'),
        h('p.ben-empty-t', null, t(none ? 'ben.emptyNoCards' : 'ben.emptyNoBenefits')),
        h('p.small', null, t('ben.emptyHint')),
        h('a.btn.primary.ben-add', { href: '#/c/new', onclick: linkTo(ctx, '/c/new'), dataset: { fid: 'ben-add' } }, icon('plus'), t('ben.addCard')))));
      return;
    }
    const total = leftTotal(rows);
    const nv = vrows.filter(r => r.voucher).length;
    head.append(h('p.ben-lead', null, (total.items
      ? (total.usd > 0 ? t('ben.lead', { amount: fmtUsd(total.usd), n: total.items }) : t('ben.leadCount', { n: total.items }))
      : t('ben.leadNone')) + (nv ? t('ben.leadVouchers', { n: nv }) : '')));
    const filter = filterNow();
    head.append(h('div.seg.ben-seg', { role: 'group', 'aria-label': t('ben.filterLabel') }, FILTERS.map(f =>
      h('button' + (f === filter ? '.on' : ''), { type: 'button', 'aria-pressed': String(f === filter), dataset: { fid: 'ben-f-' + f }, onclick: () => setFilter(f) }, t('ben.filter.' + f)))));
    const shown = filter === 'left' ? rows.filter(isLeft) : rows;
    const label = cardLabels([...rows, ...vrows]);
    const page = h('div.page.ben');
    // 券在最上面一组（一张张按自己的到期日；「没用完」「全部」都列：能用的券就是没用完的）
    if (vrows.length) {
      const title = t('vch.secH');
      page.append(sec(title, h('ul.group.ben-list.vc-list', { 'aria-label': title }, vrows.map(r => voucherRow(r, label, today))), { cls: 'ben-sec' }));
    }
    if (!shown.length && rows.length) {
      // 「没用完」里一项也没有：都用完了（上面那句已经说了），用过的在「全部」里
      page.append(h('div.empty.ben-empty.ben-allused', null,
        h('p.small', null, t('ben.seeAllHint')),
        h('button.btn.small.ben-showall', { type: 'button', dataset: { fid: 'ben-showall' }, onclick: () => setFilter('all') }, t('ben.showAll'))));
    } else {
      for (const g of byReset(shown)) {
        const title = groupTitle(g, today);
        page.append(sec(title, h('ul.group.ben-list', { 'aria-label': title }, g.rows.map(r => row(r, label, g.ends))), { cls: 'ben-sec' }));
      }
    }
    main.append(topBar(), head, page);
  }
  /**
   * 就地重画；焦点放回 fid（给了的话），不然放回原来那个按钮（重画以后是新的元素）。滚动位置照原样（和 app.js 的 rerender 一样：
   * 手机上整页滚，宽屏这一栏自己滚）
   * @param {string | null} [fid]
   */
  function redraw(fid = null) {
    const a = document.activeElement, was = a && a.dataset && main.contains(a) ? a.dataset.fid : null;
    const sc = typeof ctx.layout === 'function' && ctx.layout() !== 'phone' ? main : document.scrollingElement;
    const top = sc ? sc.scrollTop : 0;
    main.replaceChildren();
    draw();
    if (sc) sc.scrollTop = top;
    const want = fid || was;
    const el = want ? main.querySelector(`[data-fid="${want}"]`) : null;
    if (el) el.focus({ preventScroll: true });
  }

  draw();
  return { onChange() { redraw(); } };
}
