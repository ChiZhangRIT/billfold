// 福利（#/benefits，README「福利」）：benefitInventory 展示在用卡（含 AU）的完整目录；allStatuses 只供概览式额度汇总，隐藏的不列。
// 分四大组，和卡片页同一个分法：额度与优惠（按期的额度，下面按重置日分小组）、消费达标（开卡奖励、资料库的消费门槛：core/goals.js）、
// 房券与其他券（一张张的券）、其他权益（会籍、保险与保障、服务）。消费达标不是要花掉的额度，不算进上面那句还剩多少。
// 按哪天重置分组（byReset：早的在前，组名「2027年1月1日重置 · 还有 29 天」，今年的日子不写年；一次性的、4 年内没用过的放最后「随时可用」；
// 一组全是在等 4 年的写「哪天起又可以用」，一组全是那一期以后就没有了的写「哪天结束 · 还有几天」）。每一行：小卡面、福利名、右边还剩多少（按张数的写几张；用完了「已用完」，4 年一次在等的「已用过」），
// 下面「卡的短名 · 多久重置」（最后一期的写「哪天结束」）、右边已用多少（$10 / $25），一条进度条（读屏念「Marriott Brilliant 餐饮额度：已用 $10，共 $25」）。点一行打开记一笔的面板（ui/usageSheet.js）。
// 大标题下面一句：这一期还剩多少钱、几项没用完（leftTotal：按张数的只算项数）；再下面「没用完 / 全部」（本机设置 benefitsView.filter，
// 「没用完」只列还有剩的，4 年一次在等的用不了、不算）。没有在用的卡、在用的卡都没有要追踪的福利时一句话 + 「添加信用卡」。
// 自己管更新（返回 onChange）：数据变了就地重画，不整页卸载——记一笔的面板挂在这一页 ctx 上的订阅不会被取消；
// 焦点在带 data-fid 的按钮上时放回去；面板关了焦点回到点开它的那一行（重画过就找同一个 data-fid 的新按钮）。
import { h, icon, topBar, linkTo } from '../ui/dom.js';
import { t } from '../i18n.js';
import { allStatuses, benefitInventory, benefitDefs, byReset, leftTotal, isVoucherDef, setOpt } from '../core/benefits.js';
import { voucherRows, subVoucherExtra } from '../core/vouchers.js';
import { goalRows } from '../core/goals.js';
import { goalText, openGoal } from '../ui/goalSheet.js';
import { openCards, cardShort, endingText, hasSub, subInfo } from '../core/cards.js';
import { product, text } from '../core/catalog.js';
import { fmtUsd } from '../core/money.js';
import { isDay, fmtDate } from '../core/days.js';
import { sec, meter } from '../ui/parts.js';
import { subStateText } from '../ui/offer.js';
import { perkList } from '../ui/perks.js';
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
  /** 面板关了以后焦点回到点开它的那一行（面板开着时这一页可能重画过，按 data-fid 找新的那个） @param {string} fid */
  const backTo = fid => () => setTimeout(() => {
    const a = document.activeElement;
    if (a && a !== document.body && a.isConnected !== false && main.contains(a)) return;
    const el = main.querySelector(`[data-fid="${fid}"]`);
    if (el) el.focus({ preventScroll: true });
  }, 0);
  /** 点一行：打开记一笔的面板 */
  function openRow(cardId, key, fid) { openUsage(ctx, cardId, key, { onClose: backTo(fid) }); }

  /**
   * 组名：哪天重置、还有几天；一组全是在等 4 年的写「哪天起又可以用」；一组全是那天以后就没有了的写「哪天结束」（最后一天）；没有重置日的「随时可用」
   * @param {{ resets: string | null, ends: boolean, rows: Row[] }} g @param {string} today
   */
  function groupTitle(g, today) {
    if (!g.resets) return t('ben.available');
    if (g.ends) return t('ben.endsIn', { date: dayText(g.rows[0].status.ends, lang, today), n: g.rows[0].status.daysLeft });
    const vars = { date: dayText(g.resets, lang, today), n: g.rows[0].status.daysLeft };
    return t(g.rows.every(r => r.status.state === 'cooldown') ? 'ben.cooldownIn' : g.approx ? 'ben.resetsAboutIn' : 'ben.resetsIn', vars);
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
  // 「主卡」不必每一行都写：只有 AU 的行说一句（资格、共用额度以条款为准）
  // AU 上已经确定和主卡共用的（holder: 'account'）明说是同一份：主卡、AU 没有可靠的关联，主卡记的用量不会从这一行扣，不让人当成 AU 另有一份
  const roleEl = (card, v = null) => (card.au ? h('span.ben-role', null, t(v && v.holder === 'account' ? 'ben.roleShared' : 'ben.roleAU')) : null);
  const cardPath = card => '/c/' + card.id;
  /** 选了「有 / 没有」：这一行可能挪到上面（开始追踪）或者被「没用完」筛掉——找不到它就给原来相邻的那一行，再不行给标题 */
  function chooseEligibility(card, key, value, name) {
    // 每期重新确认的键是「key@这一期本来的第一天」，这一行的 data-fid 用的是福利的 key
    const fid = `ben-${card.id}-${key.split('@')[0]}`, near = neighborFid(fid);
    ctx.mutate(s => setOpt(s, card.id, key, value, Date.now()), { undoLabel: t(value ? 'card.optYesDone' : 'card.optNoDone', { name }) });
    redraw(fid, near);
  }
  /** 一行（data-fid）在列表里的下一行、没有就上一行的 data-fid @param {string} fid */
  function neighborFid(fid) {
    const el = main.querySelector(`[data-fid="${fid}"]`);
    const li = el && el.parentNode, list = li && li.parentNode ? [...li.parentNode.children] : [];
    const i = list.indexOf(li);
    /** 里面第一个带 data-fid 的 @param {any} x @returns {string | null} */
    const first = x => (!x ? null : x.dataset && x.dataset.fid ? x.dataset.fid : [...(x.children || [])].map(first).find(Boolean) || null);
    return first(list[i + 1]) || first(list[i - 1]);
  }
  // 「各卡其他权益」展开了哪几张（这次打开页面里记着，重画以后照旧）
  const infoOpen = new Set(), coverOpen = new Set();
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
        roleEl(card, st.version),
        usageMeter(`${cl} ${name}`, st))));
  }

  /** 尚不能当成可用额度的项目也要看得到；资格确认与补日期不伪装成「剩余」。 */
  function statusRow(r, label) {
    const { card, status: st } = r, name = benefitName(st.version, lang), v = st.version || {};
    let detail = t('ben.confirmOnCard');
    if (st.state === 'needAnchor') detail = t('ben.needAnchor');
    else if (st.state === 'firstYear') detail = st.resets ? t('ben.firstYear', { date: dayText(st.resets, lang, ctx.today()) }) : t('ben.notYet');
    else if (st.state === 'notYet') detail = t('ben.startsOn', { date: dayText(st.starts, lang, ctx.today()) });
    else if (st.state === 'optIn') detail = t('ben.eligibilityPending');
    else if (st.state === 'optOut') detail = t('ben.notApplicable');
    else if (st.state === 'perUse') detail = t('ben.perUseCap', { amount: fmtUsd(st.cap) });
    else if (isVoucherDef(st.def)) detail = card.au ? t(v.holder === 'account' ? 'ben.auVoucherShared' : 'ben.auVoucher') : t('vch.leftNone');
    const primaryOnly = card.au && v.holder === 'primary';
    if (primaryOnly) detail = t('ben.primaryOnly');
    const open = () => st.state === 'optIn' || st.state === 'optOut' ? ctx.navigate(cardPath(card)) : openRow(card.id, st.def.key, `ben-${card.id}-${st.def.key}`);
    const body = [cardFaceEl(card, { size: 'mini' }), h('span.rec-main', null,
      h('span.rec-title', null, name), h('span.rec-sub', null, label(card)),
      roleEl(card, isVoucherDef(st.def) ? null : v),
      h('span.ben-detail', null, detail),
      v.cond ? h('span.ben-detail', null, text(v.cond, lang)) : null)];
    const fid = `ben-${card.id}-${st.def.key}`;
    return h('li', null, primaryOnly
      ? h('div.group-row.rec-row.ben-row.ben-info-row', { tabindex: -1, dataset: { fid, card: card.id, key: st.def.key } }, ...body)
      : h('button.group-row.rec-row.ben-row', { type: 'button', dataset: { fid, card: card.id, key: st.def.key }, onclick: open }, ...body),
      // AU 上只属于主卡的：只是说明，不问 AU「我的卡有没有」（资格在主卡上确认）
      !primaryOnly && (st.state === 'optIn' || st.state === 'optOut') ? h('div.ben-opt', null,
        h('button.btn.small', { type: 'button', dataset: { fid: `ben-opt-${card.id}-${st.def.key}` },
          onclick: () => chooseEligibility(card, st.optKey || st.def.key, true, name) }, t('card.optYes')),
        st.state === 'optIn' ? h('button.btn.small.ghost', { type: 'button', dataset: { fid: `ben-optno-${card.id}-${st.def.key}` },
          onclick: () => chooseEligibility(card, st.optKey || st.def.key, false, name) }, t('card.optNo')) : null) : null);
  }

  /** 开卡奖励只取用户自己记的条款，不用目录的当前新客 offer 替换；状态那一句和卡片页同一套（ui/offer.js 的 subStateText） */
  function bonusRow(card, label) {
    const s = subInfo(card, ctx.today());
    const right = subStateText(s, { day: d => fmtDate(d, lang), soon: d => dayText(d, lang, ctx.today()) });
    return h('li', null, h('a.group-row.rec-row.ben-row', { href: '#' + cardPath(card), onclick: linkTo(ctx, cardPath(card)), dataset: { fid: 'ben-bonus-' + card.id } },
      cardFaceEl(card, { size: 'mini' }), h('span.rec-main', null,
        h('span.rec-title', null, t('ben.welcome')), h('span.rec-sub', null, label(card)), roleEl(card),
        h('span.ben-detail', null, s.offer || s.req || t('card.subNoOffer')), h('span.ben-detail', null, right),
        s.spend != null ? meter(s.spent || 0, s.spend, { label: t('card.subMeter', { spent: fmtUsd(s.spent || 0), spend: fmtUsd(s.spend) }) }) : null)));
  }

  /**
   * 消费达标的一行：和卡片页同一套字（ui/goalSheet.js 的 goalText）；能记的点了打开同一个面板。AU（按主卡账户算）、还没开始、缺开卡日期的只是说明
   * @param {any} card @param {import('../core/goals.js').GoalStatus} st @param {(card: any) => string} label
   */
  function goalRow(card, st, label) {
    const x = goalText(st, lang, ctx.today()), cl = label(card), fid = `ben-goal-${card.id}-${st.goal.key}`;
    const body = [cardFaceEl(card, { size: 'mini' }), h('span.rec-main', null,
      h('span.ben-top', null, h('span.rec-title', null, x.name),
        x.right ? h('span.rec-val' + (x.done || (st.goal.deposit && !x.pending) ? '.ben-done' : ''), null, x.right) : null),
      // 按什么期、AU 的说明比「每月」长，单独一行（能折行），不跟卡名挤在一行里被截掉
      h('span.ben-sub', null, h('span.rec-sub', null, cl)),
      h('span.ben-detail', null, x.why || x.per),
      x.bar ? meter(x.bar.used, x.bar.cap, { label: `${cl} ${x.bar.label}` }) : null,
      x.next ? h('span.ben-detail', null, x.next) : null,
      x.got ? h('span.ben-detail' + (x.pending ? '.warn' : ''), null, x.got) : null)];
    const data = { fid, card: card.id, key: st.goal.key };
    return h('li', null, st.state === 'ok'
      ? h('button.group-row.rec-row.ben-row.ben-goal', { type: 'button', dataset: data, onclick: () => openGoal(ctx, card.id, st.goal.key, { onClose: backTo(fid) }) }, ...body)
      : h('div.group-row.rec-row.ben-row.ben-goal.ben-info-row', { tabindex: -1, dataset: data }, ...body));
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
      : t(version && version.period === 'once' ? 'vch.missingOnce' : 'vch.missing', { n: r.missing });
    const right = v && r.daysLeft != null ? t('vch.daysLeft', { n: r.daysLeft }) : v ? t('vch.one') : null;
    return h('li', null, h('button.group-row.rec-row.ben-row.vc-ben' + (v ? '' : '.vc-missing'), { type: 'button', dataset: { fid, card: card.id, key: def.key },
      onclick: () => openRow(card.id, def.key, fid) },
      cardFaceEl(card, { size: 'mini' }),
      h('span.rec-main', null,
        h('span.ben-top', null, h('span.rec-title', null, name, subTag(card, def)), right ? h('span.rec-val' + (r.daysLeft != null && r.daysLeft <= 31 ? '.vc-soon' : ''), null, right) : null),
        h('span.ben-sub', null, h('span.rec-sub', null, `${cl} · ${when}`)), roleEl(card))));
  }

  /** 开卡奖励发的券：名字后面写「开卡奖励」（卡片页同样） */
  const subTag = (card, def) => { const x = subVoucherExtra(card); return x && x.key === def.key ? [' ', h('span.tag.cd-tag', null, t('card.h.sub'))] : null; };
  /** 一大组：组名 h2，里面的小组 h3（卡片页的四节同名） @param {string} key @param {string} title @param {any[]} kids */
  const task = (key, title, kids) => h('section.ben-task', { id: 'ben-t-' + key }, h('h2.ben-task-h', null, title), kids);

  function draw() {
    const today = ctx.today();
    const inventory = benefitInventory(ctx.state, today);
    const cards = openCards(ctx.state);
    const rows = inventory.filter(r => !isVoucherDef(r.status.def) && ['ok', 'available', 'cooldown'].includes(r.status.state)
      && !(r.card.au && r.status.version?.holder === 'primary'));
    const vrows = voucherRows(ctx.state, today);
    const extra = inventory.filter(r => !rows.includes(r) && !vrows.some(v => v.card.id === r.card.id && v.def.key === r.status.def.key));
    const bonuses = cards.filter(hasSub);
    const goals = goalRows(ctx.state, today);
    // 标题带 data-fid：一行没了、相邻的也没了时焦点给它，之后的重画照样放回
    const head = h('header.page-head', null, h('h1.lt', { tabindex: -1, dataset: { fid: 'ben-title' } }, t('nav.benefits')));
    if (!cards.length && !vrows.length) {
      // 什么都没有：没有在用的卡，或者在用的卡都没有要追踪的福利（资料库里没有的卡、福利都隐藏了）
      const none = !openCards(ctx.state).length;
      main.append(topBar(), head, h('div.page.ben', null, h('div.empty.ben-empty', null,
        icon('gift'),
        h('p.ben-empty-t', null, t(none ? 'ben.emptyNoCards' : 'ben.emptyNoBenefits')),
        h('p.small', null, t('ben.emptyHint')),
        h('a.btn.primary.ben-add', { href: '#/c/new', onclick: linkTo(ctx, '/c/new'), dataset: { fid: 'ben-add' } }, icon('plus'), t('ben.addCard')))));
      return;
    }
    // 主卡／AU 没有可靠的账户关联，不能自动把共享额度认成两份；AU 仍完整展示。
    const total = leftTotal(allStatuses(ctx.state, today));
    const nv = vrows.filter(r => r.voucher).length;
    const filter = filterNow();
    // 「没用完」：说过不适用的、还没开始的、这一期的券都收到并用掉了的（这一期照常、不是 AU 的说明）不列；首年还没发、缺日期的说明照样列
    const usedUp = (/** @type {Row} */ r) => isVoucherDef(r.status.def) && !r.card.au && ['ok', 'available', 'cooldown'].includes(r.status.state);
    const extras = filter === 'all' ? extra : extra.filter(r => r.status.state !== 'optOut' && r.status.state !== 'notYet' && !usedUp(r));
    const uncounted = extras.length > 0 || rows.some(r => r.card.au && isLeft(r));
    head.append(h('p.ben-lead', null, total.items
      ? (total.usd > 0 ? t('ben.lead', { amount: fmtUsd(total.usd), n: total.items }) : t('ben.leadCount', { n: total.items })) + (nv ? t('ben.leadVouchers', { n: nv }) : '')
      : uncounted ? t('ben.leadUncounted') + (nv ? t('ben.leadVouchersAlso', { n: nv }) : '')
        : (inventory.length ? t('ben.leadNone') : t('ben.leadNoItems')) + (nv ? t('ben.leadVouchers', { n: nv }) : '')));
    head.append(h('div.seg.ben-seg', { role: 'group', 'aria-label': t('ben.filterLabel') }, FILTERS.map(f =>
      h('button' + (f === filter ? '.on' : ''), { type: 'button', 'aria-pressed': String(f === filter), dataset: { fid: 'ben-f-' + f }, onclick: () => setFilter(f) }, t('ben.filter.' + f)))));
    const shown = filter === 'left' ? rows.filter(isLeft) : rows;
    const label = cardLabels([...inventory, ...vrows, ...goals, ...cards.map(card => ({ card }))]);
    const page = h('div.page.ben');
    if (cards.some(c => c.au)) page.append(h('p.group-foot', null, t('ben.auSummary')));
    // 一、额度与优惠：按重置日分小组；资格没确认的、还没开始的、首年还没发的另列「其他可追踪福利」（写明为什么，不算进可用）
    const credits = [];
    if (!shown.length && rows.length) {
      // 「没用完」里一项也没有：都用完了（上面那句已经说了），用过的在「全部」里
      credits.push(h('div.empty.ben-empty.ben-allused', null,
        h('p.small', null, t('ben.seeAllHint')),
        h('button.btn.small.ben-showall', { type: 'button', dataset: { fid: 'ben-showall' }, onclick: () => setFilter('all') }, t('ben.showAll'))));
    } else {
      for (const g of byReset(shown)) {
        const title = groupTitle(g, today);
        credits.push(sec(title, h('ul.group.ben-list', { 'aria-label': title }, g.rows.map(r => row(r, label, g.ends))), { cls: 'ben-sec', level: 3 }));
      }
    }
    const isV = (/** @type {Row} */ r) => isVoucherDef(r.status.def);
    if (extras.some(r => !isV(r))) credits.push(sec(t('ben.moreBenefits'), h('ul.group.ben-list', null, extras.filter(r => !isV(r)).map(r => statusRow(r, label))), { level: 3 }));
    if (credits.length) page.append(task('credits', t('card.h.ben'), credits));
    // 二、消费达标：开卡奖励（「没用完」不列到账了的；旧版推断的「已到账？」还要确认，照样列）和资料库的消费门槛
    // （「没用完」只列还要做点什么的：没达标、达标了还没到账、每年自动到账的还没记到账；AU、还没开始的在「全部」里）
    const subs = filter === 'all' ? bonuses : bonuses.filter(c => { const s = subInfo(c, today); return s.state !== 'done' || s.check; });
    const gl = goals.filter(({ status: st }) => filter === 'all' || st.state === 'needAnchor' || (st.state === 'ok' && (st.goal.deposit ? st.got < 1 : !st.done || st.pending > 0)));
    if (subs.length || gl.length) {
      page.append(task('goals', t('card.h.goals'), sec(null, h('ul.group.ben-list', { 'aria-label': t('card.h.goals') },
        [...subs.map(c => bonusRow(c, label)), ...gl.map(({ card, status }) => goalRow(card, status, label))]), { cls: 'ben-gsec' })));
    }
    // 三、房券与其他券：一张张按自己的到期日（「没用完」「全部」都列：能用的券就是没用完的），这一期预计会发、还没记收到的也一行；
    // 首年还没发、AU 的说明接在后面
    const vx = extras.filter(isV);
    if (vrows.length || vx.length) {
      page.append(task('vouchers', t('card.h.vch'), sec(null, h('ul.group.ben-list.vc-list', { 'aria-label': t('card.h.vch') },
        [...vrows.map(r => voucherRow(r, label, today)), ...vx.map(r => statusRow(r, label))]), { cls: 'ben-vsec' })));
    }
    // 非额度权益和当前未录入可追踪项目的卡也保留入口，便于区分资料缺项与卡被筛掉。
    {
      // 有消费达标的也算有可追踪的项目（不说「没有可追踪项目」）
      const tracked = (/** @type {any} */ c) => inventory.some(r => r.card.id === c.id) || goals.some(g => g.card.id === c.id);
      const info = cards.filter(c => (filter === 'all' && (product(c.product)?.perks || []).length) || !tracked(c));
      // 没有可追踪项目的：分清是自己把福利都隐藏了（去卡片页恢复），还是资料库本来就没有
      const none = (/** @type {any} */ c) => (benefitDefs(c, { hidden: true }).length ? t('ben.allHidden') : t('ben.noTracked'));
      if (info.length) page.append(task('perks', t('card.h.perks'), info.map(c => h('details.group.ben-info', {
        open: infoOpen.has(c.id) || null, ontoggle: (/** @type {any} */ e) => { if (e.target.open) infoOpen.add(c.id); else infoOpen.delete(c.id); } },
        h('summary', { dataset: { fid: 'ben-info-' + c.id } }, label(c)),
        c.au ? h('p.ben-detail', null, t('ben.roleAU')) : null,
        // 和卡片页同一个分法（ui/perks.js）：会籍、保险与保障（收起）、服务
        h('div.ben-perks', null, perkList(product(c.product), lang, { open: coverOpen.has(c.id), onToggle: v => { if (v) coverOpen.add(c.id); else coverOpen.delete(c.id); }, fid: 'ben-cover-' + c.id })),
        !tracked(c) ? h('p.ben-detail', null, none(c)) : null,
        h('a.btn.small.ghost', { href: '#' + cardPath(c), onclick: linkTo(ctx, cardPath(c)), dataset: { fid: 'ben-info-link-' + c.id } }, t('ben.viewCard'))))));
    }
    main.append(topBar(), head, page);
  }
  /**
   * 就地重画；焦点放回 fid（给了的话），不然放回原来那个按钮（重画以后是新的元素）。滚动位置照原样（和 app.js 的 rerender 一样：
   * 手机上整页滚，宽屏这一栏自己滚）
   * @param {string | null} [fid]
   */
  function redraw(fid = null, fallback = null) {
    const a = document.activeElement, was = a && a.dataset && main.contains(a) ? a.dataset.fid : null;
    const sc = typeof ctx.layout === 'function' && ctx.layout() !== 'phone' ? main : document.scrollingElement;
    const top = sc ? sc.scrollTop : 0;
    main.replaceChildren();
    draw();
    if (sc) sc.scrollTop = top;
    const want = fid || was;
    const el = (want && main.querySelector(`[data-fid="${want}"]`)) || (fallback && main.querySelector(`[data-fid="${fallback}"]`));
    if (el) el.focus({ preventScroll: true });
    // 给了要放的那一个、相邻的也没了（这一组只有它）：给页面标题，不掉到页面最上面
    else if (fid) { const h1 = main.querySelector('[data-fid="ben-title"]'); if (h1) h1.focus({ preventScroll: true }); }
  }

  draw();
  return { onChange() { redraw(); } };
}
