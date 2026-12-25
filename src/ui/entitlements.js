// 两页共用的福利入口。按性质查看完整目录，按状态筛选可用与待办；一项的原 key 和记录入口不变。
import { h } from './dom.js';
import { t } from '../i18n.js';
import { sec, meter } from './parts.js';
import { field, showErr, discardGuard } from './form.js';
import { cardShort, hasSub, subInfo } from '../core/cards.js';
import { text, product } from '../core/catalog.js';
import { cardEntitlements, cardPending, ENTITLEMENT_CATEGORIES, ENTITLEMENT_MODES, visibleEntitlements, setEntitlementSetup, ensureGoalVouchers } from '../core/entitlements.js';
import { CATALOG_PERIODS, estimatedReset } from '../core/periods.js';
import { setOpt, usesOf } from '../core/benefits.js';
import { openUsage, leftText, ratioText, usageMeter, dayText, amountText, rangeText } from './usageSheet.js';
import { goalText, openGoal } from './goalSheet.js';
import { openMerchantOffer, merchantOfferRow, publicOfferLinks } from './personalOffers.js';
import { offerProgramInfo } from '../core/offerPrograms.js';
import { subVoucherExtra, linkableExtras, linkSubVouchers } from '../core/vouchers.js';
import { subStateText } from './offer.js';

/**
 * 返回的元素带 refresh()：数据变了、卡还是那几张时只重画结果，筛选、搜索框不动（正在打的字、输入法选字不被打断）
 * @param {any} ctx @param {any[]} cards @param {any} options @param {any} [hooks]
 */
export function entitlementPanel(ctx, cards, options, hooks = {}) {
  const lang = ctx.lang(), single = !!hooks.single;
  let today = ctx.today();
  const root = h('div.entitlements');
  const results = h('div.ent-results');
  const options0 = options;
  // 筛选的那张卡不在这一页的卡里了（关掉的卡上的券用掉了、别的设备删了卡）：回到全部卡片，不卡在一个空结果上
  if (options.card && options.card !== 'all' && !cards.some(c => c.id === options.card)) options.card = 'all';
  const nameOf = c => {
    const name = cardShort(c) || t('card.untitled');
    return cards.filter(x => cardShort(x) === cardShort(c)).length > 1 && c.ending ? `${name} …${c.ending}` : name;
  };
  const benFid = (card, key) => (single ? 'ben-' + key : `ben-${card.id}-${key}`);
  const fid = r => r.type === 'merchantOffer' ? `offer-${r.card.id}-${r.offer.key}` : r.type === 'benefit' ? benFid(r.card, r.def.key)
    : r.type === 'goal' ? (single ? 'goal-' + r.goal.goal.key : `ben-goal-${r.card.id}-${r.goal.goal.key}`) : `ent-${r.card.id}-${r.key}`;
  /** 一行里另外几个按钮读屏念的名字：「我已登记／激活：DashPass 会员」（福利页另加卡名，分得出是哪张卡的） */
  const named = (label, r) => (single ? t('ent.named', { label, name: title(r) }) : t('ent.namedCard', { label, name: title(r), card: nameOf(r.card) }));
  const restore = f => setTimeout(() => { if (typeof document !== 'undefined' && hooks.focus) hooks.focus(f); }, 0);
  const openB = r => (hooks.openBenefit || ((id, key, f) => openUsage(ctx, id, key, { onClose: () => restore(f) })))(r.card.id, r.def.key, fid(r));
  const openG = r => (hooks.openGoal || ((id, key, f) => openGoal(ctx, id, key, { onClose: () => restore(f) })))(r.card.id, (r.goal || r.relatedGoal).goal.key, fid(r));
  const updateSetup = (r, active) => { ctx.mutate(s => setEntitlementSetup(s, r.card.id, r.key, active, today), { undoLabel: t('ent.setupSaved') }); restore(fid(r)); };
  // 先确认资格、再登记：资格待确认、不适用的不问登记
  const setupActions = r => r.setupKey && (r.setupNeeded || r.setup === true) && !['optIn', 'optOut'].includes(r.status?.state) ? h('div.ent-actions', null,
    h('span.small.muted', null, t(r.setup === true ? 'ent.active' : r.setup === false ? 'ent.inactive' : 'ent.setup')),
    h('button.btn.small.ghost', { type: 'button', 'aria-label': named(t(r.setup === true ? 'ent.markInactive' : 'ent.markActive'), r), dataset: { fid: fid(r) + '-setup' }, onclick: () => updateSetup(r, r.setup !== true) },
      t(r.setup === true ? 'ent.markInactive' : 'ent.markActive'))) : null;
  const pending = r => r.pending?.length ? h('p.ent-pending', null, t('card.pending', { why: r.pending.map(x => text(x, lang)).join(' ') })) : null;
  const role = r => r.card.au ? h('span.ben-role' + (single && r.status?.version?.holder === 'account' ? '.cd-ben-shared' : r.primaryOnly ? '.cd-ben-primary' : ''), null, t(r.primaryOnly ? 'ben.primaryOnly' : r.status?.version?.holder === 'account' ? (single ? 'ben.auShared' : 'ben.roleShared') : 'ben.roleAU')) : null;
  const subtitle = r => single ? null : h('span.rec-sub', null, nameOf(r.card));
  const title = r => r.label ? t('ent.item.' + r.label) : text(r.name, lang) || t('ben.untitled');

  function voucherChoice(r) {
    const g = r.goal.goal;
    const name = h('input.f-in', { value: title(r), maxlength: 80, dataset: { fid: 'ent-voucher-name' } });
    const count = h('input.f-in', { value: '1', inputmode: 'numeric', dataset: { fid: 'ent-voucher-count' } });
    const extras = (r.card.extra || []).filter(x => x.voucher && !x.goalRule && x.source !== 'sub');
    const link = h('select.f-in', { dataset: { fid: 'ent-voucher-link' } }, h('option', { value: '' }, t('ent.newVoucher')), extras.map(x => h('option', { value: x.key }, x.name)));
    const nr = field(t('ent.voucherName'), name), cr = field(t('ent.voucherCount'), count);
    let sh, advancing = false;
    const save = () => {
      const n = Number(count.value);
      if (!link.value && (!name.value.trim() || !Number.isInteger(n) || n < 1 || n > 999)) { showErr(!name.value.trim() ? nr : cr, !name.value.trim() ? 'ben.err.name' : 'ben.err.count'); return; }
      let key;
      ctx.mutate(s => { key = ensureGoalVouchers(s, r.card.id, g.key, { name: name.value, count: n, linkKey: link.value }, today); return key; }, { undoLabel: t('ent.voucherSaved') });
      if (!key) { ctx.toast(t('goal.gone')); return; }
      advancing = true; sh.close();
      // 关联以后消费达标那一行并进记券的那一项：面板关了焦点给那一行（原来那一行没有了）
      (hooks.openBenefit || ((id, k, f) => openUsage(ctx, id, k, { onClose: () => restore(f) })))(r.card.id, key, benFid(r.card, key));
    };
    sh = ctx.sheet(h('div.form', null, h('p.small.ent-sheet-lead', null, t('ent.voucherIntro')), nr, cr,
      extras.length ? field(t('ent.linkVoucher'), link) : null), { title: t('ent.recordVoucher'),
      foot: [h('button.btn', { type: 'button', onclick: () => sh.close() }, t('common.cancel')), h('button.btn.primary', { type: 'button', dataset: { fid: 'ent-voucher-save' }, onclick: save }, t('common.save'))],
      onClose: () => { hooks.sheetClosed?.(sh); if (!advancing) restore(fid(r)); },
      beforeClose: discardGuard(ctx, () => name.value !== title(r) || count.value !== '1' || !!link.value, () => sh) });
    hooks.trackSheet?.(sh, r.card.id);
    name.focus();
  }
  function benefitRow(r) {
    if (hooks.manage && hooks.manageBenefit) return hooks.manageBenefit(r);
    const st = r.status, isV = r.category === 'vouchers';
    const closed = r.primaryOnly;
    const right = r.primaryOnly ? '' : r.hidden ? t('ent.hidden') : st.state === 'perUse' ? t('ben.perUseCap', { amount: amountText(st.cap, st.unit) }) : isV ? t(r.vouchers.length ? 'vch.left' : 'vch.leftNone', { n: r.vouchers.length }) : leftText(st);
    const per = CATALOG_PERIODS.includes(st.version?.period) ? t('per.' + st.version.period) : '';
    // 券：最早一张哪天到期，和这一期预计还有几张没记收到（以前一期的券还能用时两句都写）
    const missingText = isV && r.missing > 0 ? t(st.version?.period === 'once' ? 'vch.missingOnce' : 'vch.missing', { n: r.missing }) : '';
    const when0 = isV && r.vouchers[0]?.expires ? [t('vch.cardOpen', { date: dayText(r.vouchers[0].expires, lang, today) }), missingText].filter(Boolean).join(' · ')
      : r.card.au && isV ? ''
        : missingText ? missingText
          : st.state === 'perUse' ? (() => { const mine = st.uses.filter(u => u.date.slice(0, 4) === today.slice(0, 4)); return mine.length ? t('ben.perUseYear', { n: mine.length, amount: amountText(mine.reduce((a, u) => a + u.amount, 0), st.unit) }) : t('ben.perUseNone'); })()
            : st.state === 'needAnchor' ? t('ben.needAnchor') : st.state === 'optIn' ? t('ben.eligibilityPending')
              : st.state === 'optOut' ? t('ben.notApplicable') : st.state === 'firstYear' ? t('ben.firstYear', { date: st.resets ? dayText(st.resets, lang, today) : '' })
                : st.state === 'notYet' ? t('ben.startsOn', { date: dayText(st.starts, lang, today) })
                  : st.state === 'cooldown' ? t('ben.cooldown', { date: dayText(st.resets, lang, today) })
                    : st.state === 'available' ? t('ben.available')
                      : st.resets ? t(estimatedReset(st.version?.period) ? 'ben.resetsAboutIn' : 'ben.resetsIn', { date: dayText(st.resets, lang, today), n: st.daysLeft })
                        : st.ends && st.daysLeft != null ? t('ben.endsIn', { date: dayText(st.ends, lang, today), n: st.daysLeft }) : '';
    const when = [per, when0].filter(Boolean).join(' · ');
    const parts = [h('span.rec-main.cd-ben-main', null, h('span.ben-top.cd-ben-top', null, h('span.rec-title.cd-ben-name', null, title(r), r.def.source === 'extra' ? [' ', h('span.tag', null, t(r.card.extra?.find(x => x.key === r.def.key)?.source === 'sub' ? 'ent.sourceSub' : r.relatedGoal ? 'ent.sourceGoal' : 'card.custom'))] : null),
      !['optIn', 'optOut', 'notYet', 'needAnchor', 'firstYear'].includes(st.state) && !r.setupNeeded ? h('span.rec-val.cd-ben-left' + (st.full || st.state === 'cooldown' ? '.ben-done.done' : ''), null, right) : null),
      subtitle(r), h('span.ben-detail.cd-ben-sub', null, when),
      // AU 上的券：主卡专属的说只有主卡能用（和别的主卡权益一样）；账户共用的说同一批、记在主卡上；没写的说以条款为准
      isV && r.card.au && !r.primaryOnly ? h('span.ben-detail', null, t(st.version?.holder === 'account' ? 'ben.auVoucherShared' : 'ben.auVoucher'), h('span.ben-role', null, t('ben.roleAU'))) : role(r),
      r.closed ? h('span.ben-role', null, t('ben.closedCard')) : null,
      !isV && !r.setupNeeded && !closed && ['ok', 'available', 'cooldown'].includes(st.state) ? h('span', null, h('span.ben-used', { 'aria-hidden': 'true' }, ratioText(st)), usageMeter(single ? title(r) : nameOf(r.card) + ' ' + title(r), st)) : null)];
    const row = h('li.ent-item', null,
      h(closed ? 'div.group-row.ben-row.ben-info-row' : 'button.group-row.ben-row.cd-ben', { type: closed ? null : 'button', dataset: { fid: fid(r) }, onclick: closed ? null : () => openB(r) }, ...parts),
      pending(r), (['optIn', 'optOut'].includes(st.state) || st.version?.optGroup) ? h('p.ent-note', null, t('card.who.' + (st.version?.who || 'cohort')),
        // 限时活动写到哪天（还没确认的时候就要看得到）
        st.version?.who === 'promo' && st.version?.until ? ' · ' + t('card.whoUntil', { date: dayText(st.version.until, lang, today) }) : '',
        st.version?.confirm === 'period' && st.win ? ' · ' + t('card.whoEach', { range: rangeText(st.win, lang, today) }) : '', st.version?.cond ? ' · ' + text(st.version.cond, lang) : '') : null, !r.primaryOnly ? setupActions(r) : null);
    // 资格待确认：「我的卡有」「没有」；说过不适用的只有「其实有」（不再问一遍没有）
    const optBtn = (yes, label, f) => h('button.btn.small', { type: 'button', 'aria-label': named(label, r), dataset: { fid: f }, onclick: () => {
      ctx.mutate(s => setOpt(s, r.card.id, st.optKey || r.def.key, yes), { undoLabel: t(yes ? 'card.optYesDone' : 'card.optNoDone', { name: title(r) }) }); restore(fid(r));
    } }, label);
    if (st.state === 'optIn' && !r.primaryOnly) row.append(h('div.ben-opt', null,
      optBtn(true, t('card.optYes'), single ? `opt-yes-${r.def.key}` : `ben-opt-${r.card.id}-${r.def.key}`),
      optBtn(false, t('card.optNo'), single ? `opt-no-${r.def.key}` : `ben-optno-${r.card.id}-${r.def.key}`)));
    if (st.state === 'optOut' && !r.primaryOnly) row.append(h('div.ben-opt', null,
      optBtn(true, t(r.otherVersion ? 'mo.versionSwitch' : 'card.optUndo'), single ? `opt-back-${r.def.key}` : `ben-opt-${r.card.id}-${r.def.key}`)));
    if (['optIn', 'optOut'].includes(st.state) && usesOf(ctx.state, r.card.id, r.def.key).length) row.append(h('button.link-btn.ent-secondary', { type: 'button', 'aria-label': named(t('card.optPastUses'), r),
      dataset: { fid: single ? 'opt-uses-' + r.def.key : `opt-uses-${r.card.id}-${r.def.key}` }, onclick: () => openB(r) }, t('card.optPastUses')));
    if (st.version?.optGroup) row.append(...[h('p.ent-note', null, t('mo.versionHelp')), r.versionChosen ? h('p.ent-note', null, t('mo.versionChosen')) : r.otherVersion ? h('p.ent-note', null, t('mo.versionOther', {name:text(r.otherVersion,lang)})) : null].filter(Boolean));
    if (isV && r.def.source === 'extra') {
      if (subVoucherExtra(r.card)?.key === r.def.key) row.append(h('p.ent-note', null, t('mo.voucherShared')));
      else if (single && hasSub(r.card) && !subVoucherExtra(r.card) && linkableExtras(r.card).some(x=>x.key===r.def.key)) row.append(h('button.link-btn.ent-secondary', {type:'button','aria-label':named(t('mo.linkWelcome'),r),dataset:{fid:fid(r)+'-welcome'},onclick:()=>{
        ctx.mutate(s=>linkSubVouchers(s,r.card.id,r.def.key),{undoLabel:t('card.subVchLinked',{name:title(r)})});restore(fid(r));
      }},t('mo.linkWelcome')));
    }
    if (r.relatedGoal) { const x = goalText(r.relatedGoal, lang, today); row.append(h('p.ent-note', null, [x.right, x.next, x.got].filter(Boolean).join(' · '))); }
    if (r.relatedGoal) row.append(h('button.link-btn.ent-secondary', { type: 'button', 'aria-label': named(t('ent.progressLink'), r), onclick: () => openG(r) }, t('ent.progressLink')));
    return row;
  }
  function goalRow(r) {
    const st = r.goal, x = goalText(st, lang, today);
    const body = h('span.rec-main.cd-ben-main', null, h('span.ben-top.cd-ben-top', null, h('span.rec-title.cd-ben-name', null, x.name),
      x.right ? h('span.rec-val.cd-ben-left', null, x.right) : null), subtitle(r), h('span.ben-detail.cd-ben-sub', null, x.why || x.per), role(r),
      x.bar ? meter(x.bar.used, x.bar.cap, { label: x.bar.label }) : null,
      x.next ? h('span.ben-detail.cd-goal-line', null, x.next) : null, x.got ? h('span.ben-detail.cd-goal-line' + (x.pending ? '.warn' : ''), null, x.got) : null, x.holder && st.state !== 'au' ? h('span.ben-detail.cd-goal-line.muted', null, x.holder) : null);
    return h('li.ent-item', null, h(st.state === 'ok' ? 'button.group-row.ben-row.ben-goal.cd-goal' : 'div.group-row.ben-row.ben-goal.cd-goal.cd-goal-info', {
      type: st.state === 'ok' ? 'button' : null, dataset: { fid: fid(r) }, onclick: st.state === 'ok' ? () => openG(r) : null }, body), pending(r), r.explanation ? h('p.ent-note', null, text(r.explanation, lang)) : null,
      !r.card.au && ['freeNight', 'credit', 'choice'].includes(st.goal.kind) ? h('button.link-btn.ent-secondary', { type: 'button', 'aria-label': named(t('ent.recordVoucher'), r), dataset: { fid: fid(r) + '-voucher' }, onclick: () => voucherChoice(r) }, t('ent.recordVoucher')) : null,
      st.goal.receiptKey ? h('button.link-btn.ent-secondary', { type: 'button', 'aria-label': named(t('ent.legacy'), r), dataset: { fid: fid(r) + '-legacy' },
        onclick: () => (hooks.openBenefit || ((id, key, f) => openUsage(ctx, id, key, { onClose: () => restore(f) })))(r.card.id, st.goal.receiptKey, fid(r) + '-legacy') }, t('ent.legacy')) : null);
  }
  const offerCards = () => {
    const active = cards.map(c=>ctx.state.data.cards[c.id]).filter(c=>c&&!c.deleted&&c.status!=='closed');
    const selected = active.filter(c=>!options.card||options.card==='all'||options.card===c.id);
    return selected.length ? selected : active;
  };
  const offerOptions = choices => {
    // 来源只是表单建议；只有明确的一张卡才沿用它的优惠计划，多卡仍由用户选择。
    const programs = new Set(choices.length === 1 ? cardEntitlements(ctx.state,choices[0],ctx.today()).map(r=>r.offerProgram).filter(Boolean) : []);
    return {source:programs.size===1?[...programs][0]:'other',trackSheet:hooks.trackSheet,sheetClosed:hooks.sheetClosed,focus:()=>hooks.focus?.('mo-add')};
  };
  let addOfferButton = null;
  function infoRow(r) {
    const program = offerProgramInfo(r.offerProgram);
    return h('li.ent-item', null, h('details.ent-info', { open: options.expanded?.[r.card.id + ':' + r.key] || null, ontoggle: e => { (options.expanded ||= {})[r.card.id + ':' + r.key] = !!e.target.open; } },
      h('summary', { dataset: { fid: fid(r) } }, h('span.rec-title', null, title(r)), subtitle(r),
        r.pending.length ? h('span.tag', null, t('ent.pending')) : null, role(r)),
      text(r.note, lang) !== title(r) ? h('p.ben-detail', null, text(r.note, lang)) : null, r.explanation && text(r.explanation, lang) !== text(r.note, lang) ? h('p.ben-detail', null, text(r.explanation, lang)) : null, pending(r),
      r.offerProgram ? [r.offerProgram==='macysAmex'&&program&&text(r.note,lang)!==text(program.note,lang)?h('p.ben-detail',null,text(program.note,lang)):null,h('p.ben-detail',null,t('mo.programAvailability')), r.card.au&&program?.auNote?h('p.ben-detail',null,text(program.auNote,lang)):null,h('p.ben-detail', null, t('mo.programHelp')), r.legacyProgramSetup && !(r.card.merchantOffers || []).some(x=>!x.deleted&&x.source===r.offerProgram) ? h('p.ben-detail', null,t('mo.legacyProgram')) : null, publicOfferLinks(r.offerProgram)] : setupActions(r)));

  }

  function drawResults() {
    today = ctx.today();
    if (addOfferButton) { const choices=offerCards(); addOfferButton.setAttribute('aria-label',[t('mo.add'),choices.length===1?nameOf(choices[0]):''].filter(Boolean).join(' · ')); }
    // 卡是那几张，内容按现在的数据（refresh 的时候卡可能刚改过）
    const live = cards.map(c => ctx.state.data.cards[c.id]).filter(c => c && !c.deleted);
    let rows = live.flatMap(c => cardEntitlements(ctx.state, c, today));
    rows = visibleEntitlements(rows, options.mode);
    if (hooks.personalOnly) rows = rows.filter(r=>r.type==='merchantOffer');
    if (single) rows = rows.filter(r => !r.hidden);
    if (options.card && options.card !== 'all') rows = rows.filter(r => r.card.id === options.card);
    if (options.category && options.category !== 'all') rows = rows.filter(r => r.category === options.category);
    const q = String(options.query || '').trim().toLocaleLowerCase();
    if (q) rows = rows.filter(r => [title(r), text(r.note, lang), text(r.explanation, lang), nameOf(r.card)].join(' ').toLocaleLowerCase().includes(q));
    results.replaceChildren();
    const renderRow = r => r.type === 'merchantOffer' ? merchantOfferRow(ctx,r,hooks) : r.type === 'benefit' ? benefitRow(r) : r.type === 'goal' ? goalRow(r) : infoRow(r);
    const group = (name, list, key) => {
      if (!list.length) return;
      results.append(sec(name, [key === 'protection' ? h('p.group-foot', null, t('ent.insuranceNote')) : null,
        h('ul.group.ben-list.ent-list.cd-list' + (key === 'offers' ? '.cd-bens' : key === 'vouchers' ? '.cd-vchs' : '.cd-goals'), { 'aria-label': name }, list.map(renderRow))], { id: 'ent-' + key, level: 3 }));
    };
    if (options.mode === 'available') group(t('ent.due'), rows, 'available');
    else if (options.mode === 'progress') {
      // 首年还没发（续卡以后才发）也是还没开始
      const phase = r => r.type === 'merchantOffer' ? (r.offer.waiting ? 'receipt' : 'setup') : ['notYet', 'firstYear'].includes(r.status?.state) || r.goal?.state === 'notYet' ? 'future'
        : r.setupNeeded || ['optIn', 'needAnchor'].includes(r.status?.state) || r.goal?.state === 'needAnchor' ? 'setup'
          // 还没达标的才是消费进度；达标了等到账、到账了还没录入券的是等待到账
          : (r.goal || r.relatedGoal) && !(r.goal || r.relatedGoal).goal.deposit && !(r.goal || r.relatedGoal).done && !((r.goal || r.relatedGoal).pending > 0) && !(r.missing > 0) ? 'earn' : 'receipt';
      for (const key of ['setup', 'earn', 'receipt', 'future']) group(t('ent.phase.' + key), rows.filter(r => phase(r) === key), key);
    } else for (const category of ENTITLEMENT_CATEGORIES) group(t('ent.category.' + category), rows.filter(r => r.category === category), category);
    if (!single && options.mode !== 'available') {
      // 开卡奖励也照现在的数据（只重画结果时卡还是那几张，内容可能刚改过）
      const bonuses = live.filter(c => c.status !== 'closed').filter(hasSub).filter(c => !options.card || options.card === 'all' || options.card === c.id)
        .filter(c => options.mode === 'all' || subInfo(c, today).state !== 'done' || (c.check || []).includes('paid'));
      if (bonuses.length && (!q || t('ben.welcome').toLowerCase().includes(q)) && (!options.category || options.category === 'all' || options.category === 'rewards')) {
        const list = bonuses.map(c => {
          const state = subStateText(subInfo(c, today), { day: d => dayText(d, lang, today), soon: d => dayText(d, lang, today) });
          const body = h('span.rec-main.cd-ben-main', null, h('span.rec-title', null, t('ben.welcome')), h('span.rec-sub', null, nameOf(c)), h('span.ben-detail', null, c.sub?.offer || ''), h('span.ben-detail', null, state));
          return h('li', null, h('a.group-row.ben-row.ent-bonus', { href: '#/c/' + c.id, dataset: { fid: 'ben-bonus-' + c.id }, onclick: e => { e.preventDefault(); ctx.navigate('/c/' + c.id); } }, body));
        });
        results.append(sec(t('card.h.sub'), h('ul.group.ben-list', null, list), { level: 3 }));
      }
    }
    if (!results.children.length) results.append(h('p.ent-empty', null, t(q || options.card && options.card !== 'all' || options.category && options.category !== 'all' ? 'ent.noMatch' : 'ent.empty.' + options.mode)));
    // 卡片页的完整目录：整节的待确认写一次（多半是保险条款没读全），不挂到每一项上
    const whole = !hooks.personalOnly && single && options.mode === 'all' && live[0] ? cardPending(product(live[0].product)) : [];
    if (whole.length) results.append(h('p.ent-pending.ent-card-pending', null, t('card.pending', { why: whole.map(x => text(x, lang)).join(' ') })));
  }
  const modes = h('div.seg.ent-modes', { role: 'group', 'aria-label': t('ben.filterLabel') }, ENTITLEMENT_MODES.map(mode => h('button' + (mode === options.mode ? '.on' : ''), {
    type: 'button', 'aria-pressed': String(mode === options.mode), dataset: { fid: 'ent-mode-' + mode }, onclick: () => { options.mode = mode; if (hooks.modeChanged) hooks.modeChanged(mode); else { root.replaceChildren(); root.append(entitlementPanel(ctx, cards, options0, hooks)); } }
  }, t('ent.mode.' + mode))));
  const blur = () => hooks.filtersBlur?.();
  const category = h('select.f-in', { 'aria-label': t('ent.types'), dataset: { fid: 'ent-category' }, onchange: () => { options.category = category.value; drawResults(); }, onblur: blur },
    h('option', { value: 'all' }, t('ent.types')), ENTITLEMENT_CATEGORIES.map(c => h('option', { value: c }, t('ent.category.' + c))));
  category.value = options.category || 'all';
  const search = h('input.f-in', { type: 'search', value: options.query || '', placeholder: t('ent.search'), 'aria-label': t('ent.search'), dataset: { fid: 'ent-search' }, oninput: () => { options.query = search.value; drawResults(); }, onblur: blur });
  const filters = h('div.ent-filters' + (single ? '.single' : ''), null, category, search);
  if (!single) {
    const card = h('select.f-in', { 'aria-label': t('ent.cards'), dataset: { fid: 'ent-card' }, onchange: () => { options.card = card.value; drawResults(); }, onblur: blur },
      h('option', { value: 'all' }, t('ent.cards')), cards.map(c => h('option', { value: c.id }, nameOf(c))));
    card.value = options.card || 'all'; filters.replaceChildren(card, category, search);
  }
  if (hooks.personalOnly) root.append(results);
  else {
    root.append(modes, filters, results);
    if (cards.some(c=>c.status!=='closed')) root.append(h('div.ent-actions.mo-add', null, addOfferButton = h('button.btn', {type:'button',dataset:{fid:'mo-add'},onclick:()=>{
      const choices = offerCards();
      openMerchantOffer(ctx,choices,offerOptions(choices));
    }},t('mo.add'))));
  }
  drawResults();
  /** @type {any} */ (root).refresh = drawResults;
  return root;
}
