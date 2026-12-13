// 添加 / 编辑账户（#/a/new、#/a/<id>/edit）：外壳（顶栏「取消 · 标题 · 保存」、草稿、离开前问、别的设备改了怎么办）在 ui/editPage.js，这里只管表单。
// 从上到下：
//   这个账户：账户名、银行、对应的公开产品（紧跟在银行后面；按银行名、类型找到的候选排在前面、标「可能是」，银行名、类型一改候选跟着变，不自动连）、
//     尾号、类型（支票 / 储蓄 / 定存 / 货币市场 / 证券 / 其他）
//   状态和日期：状态（正常持有 / 等待奖励入账 / 已关户）、开户日期、关户日期（已关户或者填了才显示）、自设持有期（开户满几天再关，默认 180：
//     自己定的规矩，不是银行的保证；条款写的持有要求在开户奖励里另记；有开户日期时下面写着哪天满：core/accounts.js 的 safeInfo）
//   利率：这个账户的 APY（%，0–100）和哪天确认的、补充说明（原样）；官网公开的利率和哪天看到的另记（新客、促销、档位的利率，只拿来对照，不改上面的）。
//     都是自己记的，资料库、每周的资料核对都不会改；对应的公开产品（自己选，按银行名找到的候选排在前面，不自动连）、「跟随官方利率」
//     （只有资料能可靠对应时才能勾：不是定存、不是促销、没有分档和条件、官方利率核对过；core/deposits.js）
//   开户奖励（开户时那一份 offer：新的 offer 不改它）：金额、要求（以前导入的条件原文里还有、「要求」里没有的，下面说一句、能补进来）、
//     Promo Code、达标期限（开户后几天 / 几个月，或指定日期，二选一）；奖励进度（未达标 / 已达标待到账 / 已到账 / 待确认；新写的奖励要自己选一个，旧记录待确认）、
//     依据、条款的持有要求和原话、附带的权益（ui/offer.js）。旧的预计到账字段只保留数据，不再编辑
//   月费和免月费的条件、策略与笔记（原样）、提醒（ui/reminders.js）；已有的账户最下面「删除这个账户」
// 检查、保存是 core/accounts.js 的 validateAccount / saveAccount；新建的存好以后换成那个账户的页面，改的回到上一页。
// 地址带 ?focus=notes / req（复核里的「编辑笔记」「去编辑」）：打开时焦点给「策略与笔记」/「要求」（和编辑信用卡一样）
import { h } from '../ui/dom.js';
import { t } from '../i18n.js';
import { editPage, fixWorking, focusAsked } from '../ui/editPage.js';
import { remindersField, fixReminders } from '../ui/reminders.js';
import { offerWorking, offerInput, offerSpecial, offerRows, legacyNote } from '../ui/offer.js';
import { legacyReqOf } from '../core/review.js';
import { liveAccount, blankAccount, validateAccount, saveAccount, accountName, bankFollows, safeInfo, bonusStage, bonusProgress, BONUS_STAGES, ACCOUNT_STATUS, ACCOUNT_KINDS, hasBonus } from '../core/accounts.js';
import { depositCandidates, followable } from '../core/deposits.js';
import { allDeposits, deposit, text } from '../core/catalog.js';
import { deadlineOf, stageRequired } from '../core/cards.js';
import { readNumber } from '../core/money.js';
import { fmtDate } from '../core/days.js';
import { str, safeKey, reqBody, isObj } from '../core/util.js';

export const DRAFT_PREFIX = 'billfold.draft.account.';
const num = (/** @type {unknown} */ v) => (typeof v === 'number' && Number.isFinite(v) ? String(v) : '');
/** 草稿里读出来的、有固定取值的字段（fixWorking 用） */
const SPECIAL = {
  status: (/** @type {unknown} */ v) => (ACCOUNT_STATUS.includes(/** @type {any} */ (v)) ? v : 'open'),
  kind: (/** @type {unknown} */ v) => (ACCOUNT_KINDS.includes(/** @type {any} */ (v)) ? v : 'other'),
  reminders: (/** @type {unknown} */ v) => fixReminders(v),
  'bonus.unit': (/** @type {unknown} */ v) => (v === 'months' ? 'months' : 'days'),
  'bonus.deadlineMode': v => v === 'date' ? 'date' : 'window',
  'bonus.progress': v => isObj(v) && (BONUS_STAGES.includes(v.stage) || v.stage === '') ? { stage: v.stage, paid: str(v.paid), met: str(v.met), changed: !!v.changed } : { stage: '', paid: '', met: '', changed: false },
  'bonus.paid': (/** @type {unknown} */ v) => (v === 'yes' || v === 'no' ? v : ''),
  rateFollow: (/** @type {unknown} */ v) => v === true,
  check: (/** @type {unknown} */ v) => (Array.isArray(v) ? v.filter(k => safeKey(k)) : []),
  ...offerSpecial('bonus.'),
};

/** 账户 → 编辑页的工作副本：利率、天数、金额是输入框里的字；开户奖励拆成 'bonus.amount' 这样的键（和 validateAccount 的错误键一样） @param {any} a */
export function accountWorking(a) {
  const b = a.bonus || {};
  return {
    name: str(a.name), bank: str(a.bank), ending: str(a.ending), kind: ACCOUNT_KINDS.includes(a.kind) ? a.kind : 'other',
    status: ACCOUNT_STATUS.includes(a.status) ? a.status : 'open', openDate: str(a.openDate), closeDate: str(a.closeDate),
    apy: num(a.apy), apyAt: str(a.apyAt), rateNote: str(a.rateNote), pubApy: num(a.pubApy), pubApyAt: str(a.pubApyAt), safeDays: num(a.safeDays),
    product: str(a.product), rateRegion: str(a.rateRegion), rateFollow: a.rateFollow === true, bankMode: str(a.bankMode),
    'bonus.amount': num(b.amount), 'bonus.req': reqBody(b.req), 'bonus.promo': str(b.promo),
    // 没有奖励的是 ''：新写奖励时要自己选进度，不替人猜（以前的记录照原来的）
    // 旧版推断的到账（check 里有 'paid'）也是 ''：用「已到账？」那一项占着，选了任何一种才算确认过
    'bonus.progress': { stage: hasBonus(a) && !(Array.isArray(a.check) && a.check.includes('paid')) ? bonusStage(a) : '', paid: str(b.paid), met: str(b.met), changed: false },
    'bonus.deadlineMode': b.by || b.basis === 'unclear' ? 'date' : 'window',
    // 达标期限：一个数 + 单位（银行的条件多半写天数，默认天）
    'bonus.n': typeof b.months === 'number' && b.months > 0 && !(typeof b.days === 'number' && b.days > 0) ? num(b.months) : num(b.days),
    'bonus.unit': typeof b.months === 'number' && b.months > 0 && !(typeof b.days === 'number' && b.days > 0) ? 'months' : 'days',
    'bonus.basis': b.basis === 'unclear', 'bonus.by': str(b.by), 'bonus.payBy': str(b.payBy), 'bonus.payDays': num(b.payDays),
    'bonus.paid': b.paid === 'yes' || b.paid === 'no' ? b.paid : '', 'bonus.got': str(b.got), ...offerWorking(b, 'bonus.'),
    fee: str(a.fee), notes: str(a.notes), reminders: fixReminders(a.reminders),
    check: Array.isArray(a.check) ? a.check.slice() : [],
  };
}
/** 工作副本 → validateAccount / saveAccount 收的样子（数还是字，core 读） @param {Record<string, any>} w */
export function accountInput(w) {
  // 未碰进度时保留旧版的「未到账但是否达标未知」，改过时以一个阶段为准，避免同步回填出矛盾状态。
  const progress = w['bonus.progress'];
  const stage = progress.stage;
  const payout = { paid: progress.paid, met: progress.met };
  const status = progress.changed && w.status !== 'closed' ? stage === 'received' ? 'open' : stage === 'qualified' || stage === 'unmet' ? 'pending' : w.status : w.status;
  const explicit = w['bonus.deadlineMode'] === 'date';
  const months = w['bonus.unit'] === 'months';
  const n = explicit ? readNumber(w['bonus.n'], months ? { min: 1, max: 120, int: true } : { min: 1, max: 3650, int: true }) ?? '' : w['bonus.n'];
  return {
    name: w.name, bank: w.bank, ending: w.ending, kind: w.kind, status,
    openDate: str(w.openDate).trim(), closeDate: str(w.closeDate).trim(), apy: w.apy, apyAt: str(w.apyAt).trim(), rateNote: w.rateNote,
    pubApy: w.pubApy, pubApyAt: str(w.pubApyAt).trim(), product: str(w.product), rateRegion: str(w.rateRegion), rateFollow: w.rateFollow === true, bankMode: w.bankMode, safeDays: w.safeDays,
    bonus: { amount: w['bonus.amount'], req: w['bonus.req'], promo: w['bonus.promo'],
      months: months ? n : '', days: months ? '' : n, basis: explicit ? 'unclear' : '',
      by: explicit ? str(w['bonus.by']).trim() : '', payBy: str(w['bonus.payBy']).trim(), payDays: w['bonus.payDays'],
      ...payout, got: payout.paid === 'yes' ? str(w['bonus.got']).trim() : '', ...offerInput(w, 'bonus.') },
    fee: w.fee, notes: w.notes, reminders: w.reminders, check: w.check,
  };
}

/** @param {{ storage?: any }} [deps] 测试用：假的 localStorage */
export function render(main, params, ctx, deps = {}) {
  const isNew = params.sub === 'new';
  const id = isNew ? null : params.id;
  const rec = id ? liveAccount(ctx.state, id) : null;
  if (!isNew && !rec) {
    queueMicrotask(() => { ctx.navigate('/accounts', { replace: true }); ctx.toast(t('edit.accountGone')); });
    return undefined;
  }
  const lang = ctx.lang();
  const blank = () => accountWorking(blankAccount());
  const current = () => { if (isNew) return blank(); const a = liveAccount(ctx.state, id); return a ? accountWorking(a) : null; };
  const name = rec ? accountName(rec) || t('acct.untitled') : '';
  const path = (/** @type {string} */ x) => '/a/' + encodeURIComponent(x);

  function build(form) {
    const w = form.w;
    const field = form.field;
    const pair = (...kids) => h('div.ed-pair', null, kids);
    const card = (...kids) => h('div.ed-card', null, kids.filter(Boolean));
    const sec = (title, hid, ...kids) => h('section.ed-sec', null, h('h2.group-h', { id: hid || null }, title), kids.filter(Boolean));

    // ---------- 这个账户 ----------
    const nameRow = field('name', t('edit.accName'), form.text('name', { maxlength: 200, placeholder: t('edit.accNamePh') }));
    const bankRow = field('bank', t('edit.bank'), form.text('bank', { maxlength: 100, placeholder: t('edit.bankPh') }));
    const endingRow = field('ending', t('edit.ending'), form.text('ending', { maxlength: 40, placeholder: t('edit.endingPh'), autocapitalize: 'off', spellcheck: 'false' }));
    const kindRow = field('kind', t('edit.accKind'), form.select('kind', ACCOUNT_KINDS.map(k => [k, t('acct.kind.' + k)])));

    // ---------- 状态和日期 ----------
    const statusRow = field('status', t('edit.status'), form.seg('status', ACCOUNT_STATUS.map(s => [s, t('acct.status.' + s)])));
    const openRow = field('openDate', t('edit.accOpen'), form.date('openDate'));
    const closeRow = field('closeDate', t('edit.accClose'), form.date('closeDate'));
    const safeOn = h('p.f-help.ed-live');
    const safeRow = field('safeDays', t('edit.safeDays'), form.text('safeDays', { inputmode: 'numeric', maxlength: 4, placeholder: '180' }),
      { extra: safeOn, help: t('edit.safeHelp') });

    // ---------- 利率 ----------
    const apyRow = field('apy', t('edit.apy'), form.text('apy', { inputmode: 'decimal', maxlength: 12, placeholder: t('edit.apyPh') }));
    const apyAtRow = field('apyAt', t('edit.apyAt'), form.date('apyAt'));
    const noteRow = field('rateNote', t('edit.rateNote'), form.text('rateNote', { maxlength: 200, placeholder: t('edit.rateNotePh') }));
    // 官网公开的利率：新开户、促销、某个余额档位的，不一定是这个账户的，只拿来对照（不改上面的 APY）
    const pubRow = field('pubApy', t('edit.pubApy'), form.text('pubApy', { inputmode: 'decimal', maxlength: 12, placeholder: t('edit.apyPh') }));
    // 两格并排时说明写在下面一整行（放在一格里太窄）
    const pairHelp = (/** @type {string} */ key) => h('p.f-help.ed-pair-help', null, t(key));
    const pubAtRow = field('pubApyAt', t('edit.pubApyAt'), form.date('pubApyAt'));
    // 对应的公开产品：自己选（按银行名找到的候选排在前面、标「可能是」），不自动连；资料库里没有的旧 id 照样留着一项
    const opt = (/** @type {any} */ d, /** @type {boolean} */ cand) => [d.id, t(cand ? 'edit.productCand' : 'edit.productOpt', { name: d.name + ' (' + d.brand + ')', bank: d.bank })];
    /** 下拉框的几项：不选、按现在写的银行名和类型找到的候选（标「可能是」）、别的；资料库里没有的旧 id 照样留一项 */
    const productChoices = () => {
      const cands = depositCandidates({ bank: w.bank, kind: w.kind, product: '' });
      const rest = allDeposits().filter(d => !cands.includes(d)).slice().sort((a, b) => (a.brand + a.name < b.brand + b.name ? -1 : 1));
      const list = [['', t('edit.productNone')], ...cands.map(d => opt(d, true)), ...rest.map(d => opt(d, false))];
      return list.some(([v]) => v === w.product) ? list : [...list, [w.product, String(w.product)]];
    };
    const productSel = form.select('product', productChoices());
    const productRow = field('product', t('edit.product'), productSel, { help: t('edit.productHelp') });
    const regionSel = form.select('rateRegion', [['', t('edit.rateRegionNone')]]);
    const regionRow = field('rateRegion', t('edit.rateRegion'), regionSel, { help: t('edit.rateRegionHelp') });
    form.live(key => {
      if (key && key !== 'product' && key !== 'rateRegion') return;
      const regions = deposit(str(w.product))?.regions || [];
      regionRow.hidden = !regions.length;
      const choices = [['', t('edit.rateRegionNone')], ...regions.map(r => [r.key, text(r.label, lang)])];
      if (w.rateRegion && !choices.some(([value]) => value === w.rateRegion)) choices.push([w.rateRegion, w.rateRegion]);
      regionSel.replaceChildren(...choices.map(([value, label]) => h('option', { value, selected: value === w.rateRegion }, label)));
    });
    // 银行名、类型一改：候选重排（选中的不动，不自动连）
    form.live((/** @type {string | null} */ key) => {
      if (key !== 'bank' && key !== 'kind') return;
      productSel.replaceChildren(...productChoices().map(([v, label]) => h('option', { value: v, selected: v === w.product }, label)));
    });
    // 跟随官方利率：只有资料能可靠对应时才能勾（以前勾了、现在跟随不了的还能取消），下面说为什么
    const followRow = form.check('rateFollow', t('edit.rateFollow'));
    const followHelp = h('p.f-help.ed-live');
    followRow.append(followHelp);
    // 选了公开产品：银行那一格跟随资料库还是用自己写的（自己写的字留着，当作开户时记的）
    const bankSeg = form.seg('bankMode', [['catalog', t('edit.bankFollow')], ['custom', t('edit.bankCustom')]],
      { shown: () => (bankFollows({ bank: w.bank, product: w.product, bankMode: w.bankMode }) ? 'catalog' : 'custom'), label: t('edit.bankMode') });
    const bankHelp = h('p.f-help.ed-live');
    const bankModeRow = field('', t('edit.bankMode'), bankSeg, { extra: bankHelp });
    form.live(() => {
      const d = deposit(str(w.product));
      bankModeRow.hidden = !d;
      bankSeg.paint();
      bankHelp.textContent = !d ? '' : bankFollows({ bank: w.bank, product: w.product, bankMode: w.bankMode }) ? t('edit.accBankFollowHelp', { v: d.brand }) : t('edit.bankCustomHelp');
    });
    form.live(() => {
      const f = followable({ kind: w.kind, product: w.product, rateRegion: w.rateRegion }, deposit(str(w.product)));
      followRow.control.disabled = !f.ok && !w.rateFollow;
      followHelp.textContent = f.ok ? t('edit.rateFollowHelp') : t('edit.rateFollowNo', { why: t('acct.followWhy.' + f.why) });
    });

    // ---------- 开户奖励 ----------
    const amountRow = field('bonus.amount', t('edit.bonus.amount'), form.text('bonus.amount', { inputmode: 'decimal', maxlength: 20, placeholder: t('edit.bonus.amountPh') }),
      { help: t('edit.bonus.amountHelp') });
    // 没写奖励：这一组只露出金额和要求（积分、免房这类没有金额的奖励写在要求里）；写了一样、原来就有奖励记录、草稿里填过别的几项，露出全部；露出来以后不再收起
    const bonusMore = h('div.ed-more');
    const anyBonus = () => !!str(w['bonus.amount']).trim() || !!str(w['bonus.req']).trim() || !!str(w['bonus.promo']).trim() || !!str(w['bonus.n']).trim() || !!str(w['bonus.by']).trim()
      || !!w['bonus.progress'].stage || !!str(w['bonus.ref']).trim() || !!str(w['bonus.holdN']).trim() || !!str(w['bonus.holdNote']).trim() || w['bonus.perks'].length > 0;
    const reqIn = form.area('bonus.req', { rows: 3, maxlength: 4000, placeholder: t('edit.bonus.reqPh') });
    const reqRow = field('bonus.req', t('edit.bonus.req'), reqIn, { extra: legacyNote(form, 'bonus.req', reqIn, legacyReqOf('accounts', rec)) });
    const promoRow = field('bonus.promo', t('acct.promo'), form.text('bonus.promo', { maxlength: 200, autocapitalize: 'off', spellcheck: 'false' }));
    const modeRow = field('', t('edit.bonus.window'), form.select('bonus.deadlineMode', [['window', t('acct.deadline.window')], ['date', t('acct.deadline.date')]]));
    const nIn = form.text('bonus.n', { inputmode: 'numeric', maxlength: 4, placeholder: t('edit.bonus.nPh'), 'aria-label': t('edit.bonus.window') });
    const unitSel = form.select('bonus.unit', [['days', t('edit.sub.unitDays')], ['months', t('edit.sub.unitMonths')]], { 'aria-label': t('edit.sub.unit') });
    const byHelp = h('p.f-help.ed-live');
    const winRow = field('bonus.days', t('acct.deadline.duration'), nIn, { wrap: h('div.ed-win', null, nIn, unitSel), extra: byHelp });
    form.register('bonus.months', winRow);
    const byRow = field('bonus.by', t('acct.deadline.date'), form.date('bonus.by'));
    const paidHelp = h('p.f-help');
    // 新写的奖励一开始什么都没选（stageChoose 那一项只在没选时有），保存时要求选一个
    const stageChoose = w['bonus.progress'].stage ? null : h('option', { value: '', selected: true, disabled: true }, t(w.check.includes('paid') ? 'edit.stageGuess' : 'edit.stageChoose'));
    const stageIn = h('select.f-in', { dataset: { fid: 'ed-bonus-stage' }, onchange: () => {
      w['bonus.progress'] = { stage: stageIn.value, ...bonusProgress(stageIn.value), changed: true };
      if (stageChoose) stageChoose.remove();
      form.touched('bonus.progress');
    } }, [stageChoose, ...BONUS_STAGES.map(v => h('option', { value: v, selected: v === w['bonus.progress'].stage }, t('acct.stage.' + v)))]);
    const paidRow = field('bonus.progress', t('acct.progress'), stageIn, { extra: paidHelp });
    const gotRow = field('bonus.got', t('edit.receivedOn'), form.date('bonus.got'));

    // ---------- 月费、策略与笔记、提醒 ----------
    const feeH = form.sid('fee'), notesH = form.sid('notes'), remH = form.sid('rem');
    const feeIn = form.area('fee', { rows: 2, placeholder: t('edit.accFeePh'), 'aria-labelledby': feeH });
    const notesIn = form.area('notes', { rows: 4, placeholder: t('edit.accNotesPh'), 'aria-labelledby': notesH });
    const rem = remindersField(w.reminders, (list) => { w.reminders = list; form.touched('reminders'); }, { toast: ctx.toast, labelledBy: remH });
    const remErr = h('p.f-err', { role: 'alert', hidden: true });
    form.register('reminders', { err: remErr, control: rem, mark: () => rem.check(), focusEl: () => rem.check() });

    form.live((key) => {
      const all = key === null;
      // 只在状态变了（和画好时）决定显示不显示：正在清空日期时这一格不能在手指底下消失
      if (all || key === 'status') closeRow.hidden = !(w.status === 'closed' || str(w.closeDate).trim());
      if (all) bonusMore.hidden = !anyBonus() && !(rec && hasBonus(rec)) && (params.query || {}).focus !== 'req'; else if (bonusMore.hidden && anyBonus()) bonusMore.hidden = false;
      if (all || key === 'bonus.progress') {
        gotRow.hidden = w['bonus.progress'].stage !== 'received';
        if (!all) w.check = w.check.filter(k => k !== 'paid');
        paidHelp.textContent = w.check.includes('paid') ? t('edit.paidGuess') : '';
        paidHelp.hidden = !paidHelp.textContent;
      }
      if (all || ['openDate', 'bonus.n', 'bonus.unit', 'bonus.deadlineMode'].includes(key)) {
        const explicit = w['bonus.deadlineMode'] === 'date';
        winRow.hidden = explicit;
        byRow.hidden = !explicit;
        const months = w['bonus.unit'] === 'months';
        const n = readNumber(w['bonus.n'], months ? { min: 1, max: 120, int: true } : { min: 1, max: 3650, int: true });
        const d = n != null ? deadlineOf({ months: months ? n : null, days: months ? null : n }, str(w.openDate).trim()) : { by: '' };
        byHelp.textContent = d.by ? t('acct.deadline.calculated', { date: fmtDate(d.by, lang) }) : t('acct.deadline.help');
      }
      if (all || key === 'openDate' || key === 'safeDays') {
        // 自设持有期哪天满：开户日期 + 天数（空着、写错了按 180 算，和保存时一样），规则在 core/accounts.js 的 safeInfo
        const days = readNumber(w.safeDays, { min: 1, max: 3650, int: true });
        const s = safeInfo({ openDate: str(w.openDate).trim(), safeDays: days != null ? days : 180, status: 'open' }, ctx.today());
        safeOn.textContent = s.date ? t('edit.safeOn', { date: fmtDate(s.date, lang) }) : '';
        safeOn.hidden = !s.date;
      }
    });

    bonusMore.append(promoRow, modeRow, winRow, byRow, paidRow, gotRow, ...offerRows(form, 'bonus.', { kind: 'account', lang }));
    // 不常用的收进「更多设置」：自设持有期的天数、利率补充、官网公开利率、银行那一格跟随还是自定义（以前改过就展开）
    const changed = !!rec && ((Number.isInteger(rec.safeDays) && rec.safeDays !== 180) || !!str(rec.rateNote) || rec.pubApy != null || !!str(rec.pubApyAt) || !!str(rec.bankMode));
    return [
      sec(t('edit.sec.account'), '', card(nameRow, bankRow, productRow, regionRow, pair(endingRow, kindRow))),
      sec(t('edit.sec.status'), '', card(statusRow, pair(openRow, closeRow))),
      sec(t('edit.sec.rate'), '', card(pair(apyRow, apyAtRow), pairHelp('edit.apyHelp'), followRow)),
      sec(t('edit.sec.bonus'), '', card(amountRow, reqRow, bonusMore)),
      sec(t('edit.sec.accFee'), feeH, card(feeIn)),
      sec(t('edit.sec.notes'), notesH, card(notesIn)),
      sec(t('edit.sec.reminders'), remH, card(rem, remErr), h('p.group-foot', null, t('edit.rem.help'))),
      form.more(t('edit.more'), [safeRow, noteRow, pair(pubRow, pubAtRow), pairHelp('edit.pubApyHelp'), bankModeRow], changed, ['safeDays', 'rateNote', 'pubApy', 'pubApyAt', 'bankMode']),
    ];
  }

  return editPage(main, ctx, {
    title: t(isNew ? 'edit.newAccount' : 'edit.editAccount'),
    draftKey: DRAFT_PREFIX + (isNew ? 'new' : id),
    isNew, id, storage: deps.storage,
    backTo: isNew ? '/accounts' : path(/** @type {string} */ (id)),
    current,
    fix: (raw) => {
      const fixed = fixWorking(raw, blank(), SPECIAL);
      if (fixed && isObj(raw)) {
        // 升级前留下的草稿仍可继续改：旧的到账选择和写明的截止日不能因表单简化丢失。
        if (!isObj(raw['bonus.progress'])) fixed['bonus.progress'] = {
          stage: (rec && hasBonus(rec)) || raw['bonus.paid'] ? bonusStage({ bonus: { paid: raw['bonus.paid'] }, check: raw.check }) : '', paid: str(raw['bonus.paid']), met: '', changed: false,
        };
        if (!('bonus.deadlineMode' in raw)) fixed['bonus.deadlineMode'] = raw['bonus.by'] || raw['bonus.basis'] ? 'date' : 'window';
      }
      return fixed;
    },
    build,
    // 新写的开户奖励要选进度（原来有奖励的照原来的，不要求重选）
    validate: (w) => {
      const err = validateAccount(accountInput(w));
      const has = !!str(w['bonus.amount']).trim();
      if (stageRequired({ had: !!rec && hasBonus(rec), has, stage: w['bonus.progress'].stage })) err['bonus.progress'] = 'edit.err.stage';
      return err;
    },
    save: (s, w, target, now) => saveAccount(s, { ...accountInput(w), id: target || '' }, now),
    saved: (saved, { created }) => { if (created) ctx.navigate(path(saved.id), { replace: true }); else ctx.back(path(saved.id)); },
    gone: () => { ctx.navigate('/accounts', { replace: true }); ctx.toast(t('edit.accountGone')); },
    goneQ: t('edit.goneAccountQ'),
    remove: rec ? { label: t('edit.delAccount'), title: t('edit.delQ', { name }), message: t('edit.delMsg'), undoLabel: t('edit.deleted', { name }),
      collection: 'accounts', id, to: '/accounts' } : null,
    // 新建：焦点给账户名（在点按里打开的，iPhone 弹得出键盘）
    start(form) {
      if (!isNew) focusAsked(form, (params.query || {}).focus, { notes: 'ed-notes', req: 'ed-bonus-req' });
      else if (!form.resumed) form.focusFid('ed-name');
    },
  });
}
