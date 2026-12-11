// 银行账户（#/accounts，README「账户」）：大标题下面一句在用几个、几个在等开户奖励；「等待奖励」的一组在最上面（每行写奖励多少、达标截止 / 等入账），
// 正常持有的按银行分组（组名是银行名），已关户的收在最下面「已关户（N）」里（展开没有记在本机设置 accountsView.closed，下次打开还是那样）。
// 每一行：银行的小方块、名字、尾号 · 类型 · 开户年月，右边是利率（只写数，和账户页同一个算法：跟随官网的写官网的）和
// 还要等几天满已知的持有期（自设、条款里晚的那个）。都满了的不写：开了几年的老账户个个都满了，满屏的标签反而把真正要等的那几个淹没了。
// 分组、排序、关户提醒、奖励的状态都由 core/accounts.js 算，利率由 core/deposits.js 算，这里只管怎么画。
// 宽屏双栏时在左栏（params.pane === 'list'）：右栏正在看 / 编辑的那个账户（params.selected）高亮；那个是已关户的就先把「已关户」展开，不然高亮的那一行看不见。
// 右上角「＋ 添加账户」（#/a/new；⌘N / Ctrl+N 也是，面板开着、正在输入框里打字时不管）；一个账户也没有时中间是「添加第一个账户」和「从 Notion 导入」。
// 没有输入框，数据变了由 app 整页重画（行、「已关户」带 data-fid，重画后焦点放得回去）；「已关户」只改显示，就地重画，不用 app 重建所有页面。
import { h, icon, linkTo, topBar } from '../ui/dom.js';
import { t } from '../i18n.js';
import { accountSections, accountTotals, accountName, closeInfo, bonusInfo, bonusStage, accountBank } from '../core/accounts.js';
import { accountRate } from '../core/deposits.js';
import { endingText } from '../core/cards.js';
import { isDay, diffDays, fmtDate, fmtMonth } from '../core/days.js';
import { fmtRate, fmtUsd } from '../core/money.js';
import { pill, sec } from '../ui/parts.js';
import { bankTileEl } from '../ui/cardTile.js';
import { isNewKey, isTextField } from '../ui/form.js';

const str = v => (typeof v === 'string' ? v.trim() : '');
/** 前后几天以内的日子在行里不写年份 */
const NEAR_DAYS = 180;
/**
 * 行里的日子：今年的、前后半年以内的不写年份（行里窄，12 月看到「1月19日前达标」不会当成今年 1 月）；再远的照写年份
 * @param {string} day @param {string} today @param {string} lang
 */
const shortDate = (day, today, lang) => fmtDate(day, lang, {
  year: !(isDay(day) && isDay(today) && (day.slice(0, 4) === today.slice(0, 4) || Math.abs(diffDays(today, day)) <= NEAR_DAYS)),
});

/**
 * 名字下面那一行小字的几段（「…7745」「储蓄账户」「2026年10月开户」）：窄的时候整段整段地折到下一行，不在一段中间断开；
 * 中间的「·」是 CSS 画的（css/accounts.css 的 .acct-meta），折到下一行的开头时藏起来，不会出现一行以「·」开头
 * @param {string[]} parts
 */
function metaLine(parts) {
  const ps = parts.filter(Boolean);
  return ps.length ? h('span.acct-meta', null, h('span.acct-meta-in', null, ps.map(p => h('span', null, p)))) : null;
}

/** 右边的利率：只写数（3.50%），读屏前面念「利率」；没有 APY 写补充说明的开头几个字（CSS 截断，读屏念全） @param {any} a */
function rateEl(a) {
  const v = accountRate(a).value;
  if (typeof v === 'number' && Number.isFinite(v)) return h('span.rec-val.num.acct-rate', null, h('span.sr-only', null, t('acct.f.rate') + ' '), fmtRate(v));
  const note = str(a.rateNote);
  return note ? h('span.acct-note', null, note) : null;
}
/** 还要等几天满已知的持有期：眼睛看「⏳ 105 天」，读屏念整句（沙漏念出来没意思） @param {number} n */
const waitPill = n => h('span.pill.pill-warn.acct-wait', null, h('span', { 'aria-hidden': 'true' }, t('acct.rowWait', { n })), h('span.sr-only', null, t('acct.rowWaitSr', { n })));
/** 为哪个选中的账户自动展开过「已关户」（同 views/cards.js）：数据一变 app 就整页重画，只在换了选中的已关账户时展开一次，用户收起来就不再打开 */
let autoOpenedFor = null;

export function render(main, params, ctx) {
  const viewOf = () => (ctx.local && ctx.local.accountsView) || {};
  const sel = a => !!params.selected && params.selected === a.id;
  if (params.pane === 'list' && params.selected && params.selected !== autoOpenedFor && accountSections(ctx.state).closed.some(a => a.id === params.selected)) {
    autoOpenedFor = params.selected;
    if (!viewOf().closed) ctx.setLocal({ accountsView: { ...viewOf(), closed: true } });
  }

  /**
   * 一行。kind：'pending'（等待奖励：不按银行分组，写银行；下面一行是达标截止 / 等入账，右边是奖励多少）| 'open'（按银行分组，不再写银行）|
   * 'closed'（写银行和哪个月关的，右边不写：利率、安全关户对关了的户没意义）
   */
  function row(a, kind, lang, today) {
    const path = '/a/' + encodeURIComponent(a.id);
    const ending = a.ending ? endingText(a.ending) : '';
    const bank = accountBank(a);
    let parts, extra = null;
    const side = [];
    if (kind === 'pending') {
      const b = bonusInfo(a, today);
      parts = [bank, ending];
      const stage = bonusStage(a);
      const due = b.state === 'done' ? '' : b.state === 'qualified' ? t('acct.stage.qualified') : b.state === 'unknown' ? t('acct.stage.unknown')
        : !b.by ? t(stage === 'unmet' ? 'acct.stage.unmet' : 'acct.bonus.pending')
        : t(b.daysLeft != null && b.daysLeft < 0 ? 'acct.rowDuePast' : 'acct.rowDue', { date: shortDate(b.by, today, lang) });
      extra = due ? h('span.acct-due' + (b.state !== 'qualified' && b.daysLeft != null && b.daysLeft < 0 ? '.past' : ''), null, due) : null;
      side.push(rateEl(a), b.state === 'done' ? pill(t('acct.bonus.doneNoDate'), 'ok')
        : pill(b.amount != null ? t('acct.rowBonus', { amount: fmtUsd(b.amount) }) : t('acct.rowBonusNoAmt'), 'warn'));
    } else if (kind === 'closed') {
      parts = [bank, ending, isDay(a.closeDate) ? t('acct.closedOn', { month: fmtMonth(a.closeDate, lang) }) : ''];
    } else {
      parts = [ending, t('acct.kind.' + a.kind), isDay(a.openDate) ? t('acct.opened', { month: fmtMonth(a.openDate, lang) }) : ''];
      const ci = closeInfo(a, today);
      side.push(rateEl(a), ci.kind === 'wait' ? waitPill(diffDays(today, ci.until)) : null);
    }
    const sideKids = side.filter(Boolean);
    return h('li', null, h('a.group-row.rec-row.acct-row.go' + (kind === 'closed' ? '.dim.acct-row-closed' : '') + (sel(a) ? '.sel' : ''),
      { href: '#' + path, onclick: linkTo(ctx, path), dataset: { id: a.id, fid: 'acct-' + a.id }, 'aria-current': sel(a) ? 'page' : null },
      bankTileEl(accountBank(a) || a.bank, { size: 'sm' }),
      h('span.rec-main', null, h('span.rec-title', null, accountName(a) || t('acct.untitled')), metaLine(parts), extra),
      sideKids.length ? h('span.rec-side.acct-side', null, sideKids) : null));
  }

  function draw() {
    const lang = ctx.lang(), today = ctx.today();
    const { pending, open, closed } = accountSections(ctx.state);
    const tot = accountTotals(ctx.state);
    const inUse = tot.open + tot.pending;
    const showClosed = !!viewOf().closed;
    const list = (accs, kind, label) => h('ul.group.acct-list', { 'aria-label': label }, accs.map(a => row(a, kind, lang, today)));
    const lead = inUse ? [t('acct.leadOpen', { n: inUse }), tot.pending ? t('acct.leadPending', { n: tot.pending }) : ''].filter(Boolean).join(' · ')
      : closed.length ? t('acct.leadNone') : '';

    const closedSec = closed.length ? h('section.acct-closed', null,
      h('button.sec-toggle', { type: 'button', 'aria-expanded': String(showClosed), dataset: { fid: 'acct-closed' }, onclick: () => toggleClosed() },
        icon('chev', { cls: 'sec-chev' }), h('span', null, t('acct.closedN', { n: closed.length }))),
      showClosed ? list(closed, 'closed', t('acct.closedN', { n: closed.length })) : null) : null;

    // 一个账户也没有：从这里开始（新建，或者把 Notion 里的两张表搬过来）
    const empty = h('div.empty.acct-empty', null, icon('bank'), h('p', null, h('b', null, t('acct.empty'))), h('p.small', null, t('acct.emptyHint')),
      h('div.acct-empty-acts', null,
        h('a.btn.primary', { href: '#/a/new', onclick: linkTo(ctx, '/a/new'), dataset: { fid: 'acct-first' } }, icon('plus'), t('acct.addFirst')),
        h('a.btn', { href: '#/settings/data', onclick: linkTo(ctx, '/settings/data'), dataset: { fid: 'acct-import' } }, icon('download'), t('acct.importNotion'))));

    main.append(
      // 字放在 span 里：最窄的手机上只留「＋」（css/accounts.css），读屏照样念 aria-label
      topBar(h('span'), h('a.tb-btn.acct-new', { href: '#/a/new', 'aria-label': t('acct.add'), onclick: linkTo(ctx, '/a/new'), dataset: { fid: 'acct-new' } },
        icon('plus'), h('span.tb-label', null, t('acct.add')))),
      h('header.page-head', null, h('h1.lt', null, t('nav.accounts')), lead ? h('p.acct-lead', null, lead) : null),
      h('div.page.accts', null, ...(pending.length || open.length || closed.length ? [
        pending.length ? sec(t('acct.secPending'), list(pending, 'pending', t('acct.secPending')), { cls: 'acct-sec' }) : null,
        // 没写银行的一组排在最后，组名写「没写银行」
        ...open.map(g => sec(g.title || t('acct.noBank'), list(g.accounts, 'open', g.title || t('acct.noBank')), { cls: 'acct-sec' })),
        closedSec,
      ] : [empty]).filter(Boolean)));
  }
  /** 「已关户」展开 / 收起：只改显示（记在本机设置），就地重画，焦点回到这个按钮 */
  function toggleClosed() {
    ctx.setLocal({ accountsView: { ...viewOf(), closed: !viewOf().closed } });
    main.replaceChildren();
    draw();
    const el = main.querySelector('[data-fid="acct-closed"]');
    if (el) el.focus({ preventScroll: true });
  }

  // ⌘N（别的系统 Ctrl+N）= 添加账户：面板、确认框开着，正在输入框里打字时不管。已经在「添加账户」上（双栏时右栏）就不再换页：
  // 换页会先问「放弃没保存的修改？」，按一下快捷键把写了一半的弄丢不应该
  function onKey(e) {
    if (!isNewKey(e) || document.querySelector('dialog[open]') || isTextField(document.activeElement)) return;
    e.preventDefault();
    const r = ctx.route;
    if (r && r.name === 'accountEdit' && r.sub === 'new') return;
    ctx.navigate('/a/new');
  }
  document.addEventListener('keydown', onKey);
  draw();
  return () => document.removeEventListener('keydown', onKey);
}
