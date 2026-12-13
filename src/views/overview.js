// 概览（#/，首页；README「概览」）：右上角「用哪张卡」；大标题旁边是同步状态（只在手机上：宽屏侧栏「设置」下面已经有一个，照 PickNest 的首页）。
// 从上到下：三个数（在用的卡和年费合计、Chase 5/24、福利这一期还剩多少，整块是链接）→ 需要处理（core/overview.js 的 actionItems，点了进那张卡 / 那个账户）
// → 快到期的福利（31 天内要重置、还没用完的，点了直接记一笔：ui/usageSheet.js 的面板）→ 用哪张卡的常用类别 → Chase 5/24（计入的卡按出坑日排）
// → 今年回报（有年费的卡今年用掉的福利值多少；没有有年费的卡就不显示）。没有卡也没有账户时（第一次打开）上面这些换成一张欢迎卡片。
// 在浏览器标签页里打开时最上面说一句这里的数据和主屏幕上的不是同一份（和 PickNest 一样，点「知道了」以后这台设备上不再说）。
// 算什么都在 core 里，这里只排版。没有输入框：数据变了由 app 整页重画（保留滚动；带 data-fid 的链接、按钮重画后焦点放回去）；
// 只有换布局（手机 ↔ 有侧栏）时自己重画：标题旁边的同步标签要出现 / 去掉。
import { h, icon, topBar, linkTo } from '../ui/dom.js';
import { t } from '../i18n.js';
import { sec, meter, pill } from '../ui/parts.js';
import { cardFaceEl } from '../ui/cardTile.js';
import { openUsage as openUsageSheet, benefitName, leftText } from '../ui/usageSheet.js';
import { liveCards, liveCard, cardShort, cardTotals, status524 } from '../core/cards.js';
import { liveAccounts } from '../core/accounts.js';
import { actionItems } from '../core/overview.js';
import { allStatuses, expiring, expiresOf, leftTotal, yearReturns } from '../core/benefits.js';
import { estimatedReset } from '../core/periods.js';
import { voucherRows } from '../core/vouchers.js';
import { fmtUsd } from '../core/money.js';
import { fmtDate, addDays, cmpDay } from '../core/days.js';
import { QUICK_CATS } from '../data/catalog.js';

/** 快到期的福利列几项（多的去福利页看） */
const EXPIRING_MAX = 6;
/** 快到期：几天以内重置（README：31 天内） */
const EXPIRING_DAYS = 31;
/** 快到期的券：几天以内到期（房券、同伴票要早一点订：60 天） */
const VOUCHER_DAYS = 60;
/**
 * 待办里用户写的奖励、附带的权益最多占多宽（汉字、全角、emoji 算 2，别的算 1）：按窗口实际多宽，不按布局名——
 * 手机布局一直到 719 宽，宽的手机布局（iPad 分屏、拉窄的窗口）一行和侧栏差不多宽。窄的整句三行左右，宽的两行左右；全文在卡片、账户页
 */
const MINE_MAX = { narrow: 40, wide: 96 };
const MINE_WIDE = '(min-width: 500px)';
/** 显示时占两个字宽的（半角片假名、半角谚文不算） */
const WIDE_CH = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}\u3000-\u303f\uff01-\uff60\uffe0-\uffe6\p{Extended_Pictographic}\u{1f1e6}-\u{1f1ff}]/u;
const HALF_CH = /^[\uff61-\uffdc]/;
const SEG = typeof Intl !== 'undefined' && Intl.Segmenter ? new Intl.Segmenter(undefined, { granularity: 'grapheme' }) : null;
/**
 * 用户写的字太长时只留前面一段、末尾加省略号：按字素截（国旗、组合的 emoji、带附加符号的字母不拆开），
 * 英文尽量截在词和词中间（最后一个空格在留下的后四成里才往回退，不然照字截）
 * @param {string} s @param {number} max
 */
export function clipText(s, max) {
  const gs = SEG ? [...SEG.segment(s)].map(x => x.segment) : [...s];
  let w = 0, i = 0;
  for (; i < gs.length; i++) {
    w += WIDE_CH.test(gs[i]) && !HALF_CH.test(gs[i]) ? 2 : 1;
    if (w > max) break;
  }
  if (i >= gs.length) return s;
  let keep = gs.slice(0, i).join('');
  const sp = keep.search(/\s\S*$/);
  if (!/\s/.test(gs[i]) && sp >= keep.length * 0.6) keep = keep.slice(0, sp);
  return keep.trimEnd() + '…';
}
/** 待办每一种左边的小图标 */
const KIND_ICON = { sub: 'card', subMissed: 'alert', subAsk: 'alert', fee: 'coin', accBonus: 'coin', accLate: 'alert', perk: 'clock', safe: 'shield', reminder: 'bell', review: 'check' };

/**
 * 首页最上面要不要说「这是在浏览器里打开的」→ 'ios'（iPhone、iPad：分享 → 添加到主屏幕）| 'mac'（Mac 的 Safari：文件 → 添加到程序坞）| null（不说）。
 * 照 PickNest 的 views/lists.js：已经装好的 App（navigator.standalone 是 true，或者 display-mode 是 standalone）不说；
 * 多点触控的「Mac」是 iPad（iPad 默认用桌面版网站）；Mac 上只有 Safari 有「添加到程序坞」，别的浏览器不说
 * @param {any} nav navigator @param {((q: string) => { matches: boolean }) | undefined} mm matchMedia
 */
export function tabNoteKind(nav, mm) {
  if (!nav) return null;
  let installed = nav.standalone === true;
  try { installed = installed || !!(mm && mm('(display-mode: standalone)').matches); } catch (e) { /* 不支持就只看 standalone */ }
  if (installed) return null;
  const ua = String(nav.userAgent || ''), mac = /Mac/.test(String(nav.platform || '')), touchMac = mac && Number(nav.maxTouchPoints) > 1;
  if (nav.standalone === false && (!mac || touchMac)) return 'ios';
  if (!mac || touchMac || !/Version\/[\d.]+.*Safari\//.test(ua) || /Chrome|Chromium|CriOS|Edg|Firefox|FxiOS|OPR/.test(ua)) return null;
  return 'mac';
}

/**
 * @param {HTMLElement} main @param {any} params @param {any} ctx
 * @param {{ openUsage?: typeof openUsageSheet, nav?: any, matchMedia?: any }} [deps]
 *   测试用：假的「记一笔」面板、假的 navigator / matchMedia（在不在浏览器标签页里）
 */
/** 5/24 缺开卡日期、该计入的有几张（个人卡和 AU 一起；core/cards.js 的 summary524） @param {any} s */
const unknown524 = s => (s.unknown || 0) + (s.unknownAU || 0);

export function render(main, params, ctx, deps = {}) {
  const openUsage = deps.openUsage || openUsageSheet;
  // 窗口宽窄跨过 MINE_WIDE 时重画（待办里用户写的字留多长跟着变）；换布局由 ctx.on('layout') 管
  const mm = deps.matchMedia || globalThis.matchMedia;
  let wideQ = null;
  try { wideQ = mm ? mm(MINE_WIDE) : null; } catch (e) { wideQ = null; }
  const isWide = () => !!(wideQ && wideQ.matches);
  const go = (/** @type {string} */ path) => ({ href: '#' + path, onclick: linkTo(ctx, path) });
  const cardPath = (/** @type {string} */ id) => '/c/' + encodeURIComponent(id);

  function draw() {
    const day = ctx.today(), lang = ctx.lang(), state = ctx.state;
    const bar = topBar(h('span'), h('a.tb-btn', go('/earn'), icon('spark'), h('span', null, t('nav.earn'))));
    const head = h('header.page-head', null, h('div.lt-row', null, h('h1.lt', null, t('nav.overview')),
      ctx.syncBadge && (!ctx.layout || ctx.layout() === 'phone') ? ctx.syncBadge() : null));
    const fresh = !liveCards(state).length && !liveAccounts(state).length;
    main.append(bar, head, h('div.page.ov', null, tabNote(), fresh ? welcome() : sections(state, day, lang)));
  }

  /**
   * @typedef {{ state: any, day: string, lang: string, tot: ReturnType<typeof cardTotals>, rows: any[], vouchers: any[], dateOf: (d: string) => string }} Shared
   * 几节共用的：卡的合计（三个数、5/24）、所有在用的卡的福利（三个数、快到期）在这里算一次
   */
  /** 有卡或者有账户时的几节 @param {any} state @param {string} day @param {string} lang */
  function sections(state, day, lang) {
    /** @type {Shared} */
    const v = {
      state, day, lang, tot: cardTotals(state, day), rows: allStatuses(state, day), vouchers: voucherRows(state, day),
      // 日历上的一天：今年的不写年份（和待办里的一样）
      dateOf: (d) => fmtDate(d, lang, { year: d.slice(0, 4) !== day.slice(0, 4) }),
    };
    return [stats(v), needs(v), soon(v), quickCats(), s524(v), returns(v)];
  }

  // ---------- 第一次打开 ----------
  function welcome() {
    return h('section.card.ov-welcome', { 'aria-labelledby': 'ov-welcome-h' },
      h('img', { src: 'icons/icon-180.png', alt: '', width: 64, height: 64, onerror: (/** @type {any} */ e) => e.target.remove() }),
      h('h2#ov-welcome-h', null, t('ov.welcomeH')),
      h('p', null, t('ov.welcome')),
      h('div.ov-welcome-btns', null,
        h('a.btn.primary', go('/c/new'), icon('card'), t('ov.addCard')),
        h('a.btn', go('/a/new'), icon('bank'), t('ov.addAccount')),
        h('a.btn', go('/settings/data'), icon('download'), t('ov.importNotion'))),
      // 换了新设备、以前用过的：从别的设备同步过来，或者从备份恢复（同步可以以后再设）
      h('p.ov-welcome-have', null, h('span.ov-welcome-q', null, t('ov.haveData')),
        h('a.link-btn', { ...go('/settings/sync'), dataset: { fid: 'ov-welcome-sync' } }, t('set.sync')), h('span', { 'aria-hidden': 'true' }, ' · '),
        h('a.link-btn', { ...go('/settings/data'), dataset: { fid: 'ov-welcome-restore' } }, t('data.restoreH'))));
  }

  // ---------- 三个数 ----------
  /** @param {Shared} v */
  function stats({ tot, rows, vouchers, dateOf }) {
    const s = tot.s524, left = leftTotal(rows);
    // 能用的券也算「没用完」的一项（券不算钱：不知道值多少）
    const items = left.items + vouchers.filter(r => r.voucher).length;
    const tile = (/** @type {any} */ attrs, /** @type {string} */ label, /** @type {any} */ num, /** @type {(string | null)[]} */ subs) => h('a.ov-stat', attrs,
      h('span.ov-stat-label', null, label), h('span.ov-stat-num.num', null, num), subs.filter(Boolean).map(x => h('span.ov-stat-sub', null, x)));
    // 5/24 那一块不换页：滚到下面「Chase 5/24」那一节（详细的在那里），焦点给那一节的标题。按着 ⌘ 点的照浏览器的来（新标签页里是信用卡页）
    const to524 = (/** @type {any} */ e) => {
      if (e && (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button)) return;
      if (e && e.preventDefault) e.preventDefault();
      const target = main.querySelector('#sec-s524');
      if (target && typeof target.scrollIntoView === 'function') target.scrollIntoView({ block: 'start' });
      focusTitle('s524');
    };
    return h('div.ov-stats', null,
      // 年费不知道的没算进去：有就说，不说「没有年费」
      tile(go('/cards'), t('ov.statCards'), String(tot.open), [tot.fees > 0 ? t(tot.feeUnknown ? 'ov.statFeesSome' : 'ov.statFees', { fee: fmtUsd(tot.fees, { cents: false }), n: tot.feeUnknown })
        : tot.feeUnknown ? t('ov.statFeesUnknown', { n: tot.feeUnknown }) : t('ov.statNoFees')]),
      // 下面一行：算上 AU 是几张（和不算的不一样时）；不然哪天起降到 4 张 / 不到 5 张（哪天降到 4 张在下面那一节也写着）
      // 缺开卡日期的另说一句：数的只是已知的，不能当成它们不计入——这时也不下「不到 5 张」「哪天起 4 张」的结论
      tile({ href: '#/cards', onclick: to524 }, t('ov.stat524'), [String(s.count), h('span.ov-stat-of', null, '/24')], [
        s.countAU > s.count ? t('ov.stat524AU', { n: s.countAU }) : unknown524(s) ? null : s.under5 ? t('ov.stat524Drop', { date: dateOf(s.under5) }) : t('ov.stat524Under'),
        unknown524(s) ? t('ov.stat524Unknown', { n: unknown524(s) }) : null]),
      tile(go('/benefits'), t('ov.statBen'), fmtUsd(left.usd, { cents: false }), [
        !rows.length && !vouchers.length ? t('ov.statBenNone') : items ? t('ov.statBenItems', { n: items }) : t('ov.statBenDone')]));
  }

  // ---------- 需要处理 ----------
  /** 右边的天数和颜色：过了的琥珀（安全关户、提醒：到了该做了）/ 红（开卡奖励、开户奖励过了截止：钱可能拿不到），今天的琥珀 @param {any} it */
  function daysTag(it) {
    if (it.days == null) return null;
    if (it.days === 0) return h('span.ov-days.warn', null, t('ov.today'));
    if (it.days > 0) return h('span.ov-days.num', null, t('ov.inDays', { n: it.days }));
    return h('span.ov-days.num.' + (it.kind === 'safe' || it.kind === 'reminder' ? 'warn' : 'hot'), null, t('ov.daysAgo', { n: -it.days }));
  }
  /** @param {Shared} v */
  function needs({ state, day, lang }) {
    const items = actionItems(state, day, lang);
    const row = (/** @type {any} */ it) => {
      // 要复核的那一行去复核页（标题是「N 项要复核」，下面一句说是什么）
      const path = it.col === 'review' ? '/review' : (it.col === 'cards' ? '/c/' : '/a/') + encodeURIComponent(it.id);
      // 卡在列表里用短名（「Marriott Brilliant」，不是资料库的全名）；vars.name 是全名 → 发卡行
      const card = it.col === 'cards' ? liveCard(state, it.id) : null;
      const name = it.col === 'review' ? t('ov.reviewN', { n: it.vars.n })
        : (card && cardShort(card)) || it.vars.name || t(it.col === 'cards' ? 'card.untitled' : 'acct.untitled');
      return h('li', null, h('a.group-row.rec-row.go.ov-item', { ...go(path), dataset: { fid: ['ov', it.kind, it.id, it.key].filter(Boolean).join('-') } },
        h('span.ov-ic.ov-ic-' + it.kind, null, icon(KIND_ICON[it.kind] || 'info')),
        h('span.rec-main', null,
          h('span.rec-title', null, name),
          itemText(it)),
        daysTag(it)));
    };
    /**
     * 那一行字：有用户写的奖励、附带的权益（可能很长）时整句照常折行、不限两行，用户写的太长就只留前面一段（clipText），
     * 后面 App 写的截止日期、还差多少照样完整；截了的话读屏念的是全文。没有用户写的字（年费、关户提醒、提醒自己那一行）照旧最多两行
     * @param {any} it
     */
    function itemText(it) {
      const full = t('ov.item.' + it.kind, it.vars);
      const mine = ['offer', 'perk'].map(k => (it.vars && typeof it.vars[k] === 'string' ? it.vars[k] : '')).find(Boolean);
      const at = mine ? full.indexOf(mine) : -1;
      if (at < 0) return h('span.rec-sub.ov-item-text', null, full);
      const short = clipText(mine, isWide() ? MINE_MAX.wide : MINE_MAX.narrow);
      if (short === mine) return h('span.rec-sub.ov-item-text.ov-item-split', null, full);
      return h('span.rec-sub.ov-item-text.ov-item-split', null,
        h('span', { 'aria-hidden': 'true' }, full.slice(0, at), h('span.ov-item-mine', null, short), full.slice(at + mine.length)),
        h('span.sr-only', null, full));
    }
    return sec(t('ov.needH'), items.length ? h('ul.group.ov-list', null, items.map(row)) : h('p.card.ov-none', null, t('ov.needNone')), { id: 'needs' });
  }

  // ---------- 快到期的福利 ----------
  /** @param {Shared} v */
  function soon({ day, lang, rows: all, vouchers }) {
    // 快到期的福利（31 天内重置或结束）和券（60 天内到期，一张一行），按还能用到哪天排在一起
    const lastDay = (/** @type {any} */ r) => (r.voucher ? r.voucher.expires : addDays(/** @type {string} */ (expiresOf(r.status)), -1));
    const rows = [...expiring(all, day, EXPIRING_DAYS), ...vouchers.filter(r => r.voucher && r.daysLeft != null && r.daysLeft <= VOUCHER_DAYS)]
      .sort((a, b) => cmpDay(lastDay(a), lastDay(b)));
    // 都在 60 天以内：日子不用写年份（12 月里看到的「1月1日」就是下个月 1 日）
    const dateOf = (/** @type {string} */ d) => fmtDate(d, lang, { year: false });
    /**
     * 下面一行「卡 · 哪天重置 / 到期」：窄屏上卡名截断，哪天整段不拆、不截（放不下就换一行）。
     * 「·」跟着卡名（卡名截断时一起省略），换到下一行的不会以「·」开头 @param {any} card @param {string} when
     */
    const benSub = (card, when) => h('span.rec-sub.ov-ben-sub', null, h('span.ov-ben-card', null, (cardShort(card) || t('card.untitled')) + (when ? ' ·' : '')),
      when ? [' ', h('span.ov-ben-when', null, when)] : null);
    const voucherRow = (/** @type {any} */ { card, def, voucher: v }) => {
      const fid = 'ov-vch-' + v.id, back = () => focusBack(fid, 'soon');
      return h('li', null, h('button.group-row.rec-row.ov-ben.ov-vch', { type: 'button', dataset: { fid }, onclick: () => openUsage(ctx, card.id, def.key, { onClose: back }) },
        cardFaceEl(card, { size: 'mini' }),
        h('span.rec-main', null,
          h('span.rec-title', null, benefitName(def.versions[def.versions.length - 1], lang)),
          benSub(card, t('vch.expiresOn', { date: dateOf(v.expires) }))),
        h('span.rec-val.ov-left', null, t('vch.one'))));
    };
    const row = (/** @type {any} */ r) => {
      if (r.voucher) return voucherRow(r);
      const { card, status: s } = r;
      const key = s.def.key, fid = 'ov-ben-' + card.id + '-' + key;
      // 面板关了焦点回到这一行（记完数据变了，这一页已经重画过：按 data-fid 找新的那一行；用完了不在这里了就给这一节的标题）
      const back = () => focusBack(fid, 'soon');
      return h('li', null, h('button.group-row.rec-row.ov-ben', { type: 'button', dataset: { fid }, onclick: () => openUsage(ctx, card.id, key, { onClose: back }) },
        cardFaceEl(card, { size: 'mini' }),
        h('span.rec-main', null,
          h('span.rec-title', null, benefitName(s.version, lang)),
          benSub(card, s.resets ? t(estimatedReset(s.version && s.version.period) ? 'ben.resetsAbout' : 'ben.resets', { date: dateOf(s.resets) }) : s.ends ? t('ben.ends', { date: dateOf(s.ends) }) : '')),
        h('span.rec-val.ov-left', null, leftText(s))));
    };
    return sec(t('ov.benH'), rows.length ? h('ul.group.ov-list.ov-faces', null, rows.slice(0, EXPIRING_MAX).map(row)) : h('p.card.ov-none', null, t('ov.benNone')), {
      id: 'soon',
      action: h('a.link-btn.ov-more', go('/benefits'), h('span', null, t('ov.benAll')), icon('chev')),
      foot: rows.length > EXPIRING_MAX ? t('ov.benMore', { n: rows.length - EXPIRING_MAX }) : null,
    });
  }

  // ---------- 用哪张卡：常用的几个类别 ----------
  function quickCats() {
    return sec(t('nav.earn'), h('div.chips.ov-cats', null, QUICK_CATS.map(k => h('a.chip', go('/earn?c=' + k), t('cat.' + k)))), { id: 'earn' });
  }

  // ---------- Chase 5/24 ----------
  /** @param {Shared} v */
  function s524({ day, tot, dateOf }) {
    const s = tot.s524;
    const now = h('li.group-row.ov-524-now', null, s.countAU > s.count ? t('ov.s524NowAU', { n: s.count, au: s.countAU }) : t('ov.s524Now', { n: s.count }));
    const row = ({ card, drop, au }) => {
      const st = status524(card, day);
      return h('li', null, h('a.group-row.rec-row.go.ov-524-row', { ...go(cardPath(card.id)), dataset: { fid: 'ov-524-' + card.id } },
        cardFaceEl(card, { size: 'mini' }),
        h('span.rec-main', null,
          // 关掉的卡照样算（5/24 数的是 24 个月内新开的户头）：标出来，免得以为算错了
          h('span.ov-524-name', null, h('span.rec-title', null, cardShort(card) || t('card.untitled')),
            au ? pill(t('ov.s524AU'), 'warn') : null, card.status === 'closed' ? pill(t('card.status.closed'), 'muted') : null),
          h('span.rec-sub', null, t('ov.s524Drop', { date: dateOf(drop) }))),
        st.months == null ? null : h('span.ov-days.num', null, t('ov.s524Months', { n: st.months }))));
    };
    const n = unknown524(s);
    const unknown = n ? h('li.group-row.ov-524-unknown', null, s.unknownAU ? t('ov.s524UnknownAU', { n, m: s.unknownAU }) : t('ov.s524Unknown', { n })) : null;
    return sec(t('ov.s524H'), h('ul.group.ov-list.ov-faces.ov-524', null, now, unknown, s.rows.map(row)), {
      // 有缺开卡日期的卡：哪天降到 4 张只是按已知的卡算的，照实说
      id: 's524', foot: s.under5 ? t(n ? 'ov.s524Under5Known' : 'ov.s524Under5', { date: dateOf(s.under5) }) : null,
    });
  }

  // ---------- 今年回报 ----------
  /** @param {Shared} v */
  function returns({ state, day }) {
    const list = yearReturns(state, day);
    if (!list.length) return null;
    const row = ({ card, fee, used }) => {
      const name = cardShort(card) || t('card.untitled'), paid = used >= fee;
      const vars = { name, fee: fmtUsd(fee), used: fmtUsd(used) };
      return h('li', null, h('a.group-row.rec-row.go.ov-ret', { ...go(cardPath(card.id)), dataset: { fid: 'ov-ret-' + card.id } },
        cardFaceEl(card, { size: 'mini' }),
        h('span.rec-main', null,
          h('span.rec-title', null, name),
          h('span.rec-sub', null, t('ov.retLine', vars)),
          meter(used, fee, { label: t('ov.retMeter', vars), tone: paid ? 'ok' : 'accent' })),
        paid ? pill(t('ov.retPaid'), 'ok') : null));
    };
    return sec(t('ov.retH'), h('ul.group.ov-list.ov-faces', null, list.map(row)), { id: 'returns' });
  }

  // ---------- 在浏览器标签页里打开（照 PickNest 的首页） ----------
  function tabNote() {
    const kind = tabNoteKind(deps.nav || globalThis.navigator, deps.matchMedia || globalThis.matchMedia);
    if (!kind || ctx.local.tabNoteOff) return null;
    return h('div.card.tab-note', { role: 'note' }, h('p.small', null, t(kind === 'mac' ? 'ov.tabNoteMac' : 'ov.tabNote')),
      h('button.btn.small', { type: 'button', onclick: () => {
        ctx.setLocal({ tabNoteOff: true });
        redraw();
        const title = main.querySelector('h1');
        if (title) { title.tabIndex = -1; title.focus({ preventScroll: true }); }
      } }, t('ov.tabNoteOk')));
  }

  /** 焦点给 sec-<id> 那一节的标题（读屏从那里接着往下念） @param {string} secId */
  function focusTitle(secId) {
    const box = main.querySelector('#sec-' + secId);
    const title = box && box.querySelector('h2');
    if (title) { title.tabIndex = -1; title.focus({ preventScroll: true }); }
  }
  /** 焦点放回 data-fid 是 fid 的那一个；没有了（那一行不在了）给那一节的标题 @param {string} fid @param {string} secId */
  function focusBack(fid, secId) {
    const el = main.querySelector(`[data-fid="${fid}"]`);
    if (el) el.focus({ preventScroll: true }); else focusTitle(secId);
  }

  /** 就地重画（换布局、关掉标签页的提醒）：焦点在带 data-fid 的控件上的，放回新画的同一个 */
  function redraw() {
    const a = document.activeElement, fid = a && a.dataset ? a.dataset.fid : null;
    main.replaceChildren();
    draw();
    const el = fid ? main.querySelector(`[data-fid="${fid}"]`) : null;
    if (el) el.focus({ preventScroll: true });
  }
  if (ctx.on) ctx.on('layout', () => redraw());
  const onWidth = () => redraw();
  if (wideQ && wideQ.addEventListener) wideQ.addEventListener('change', onWidth);
  draw();
  return () => { if (wideQ && wideQ.removeEventListener) wideQ.removeEventListener('change', onWidth); };
}
