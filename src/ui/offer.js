// 开卡 / 开户 offer 里自己记的几项（卡片页、账户页、两个编辑页共用）：依据（条款的链接、日期、存在哪里）、条款写的持有要求（多久以内关掉会追回奖励）
// 和原话、offer 附带的持续一段时间的权益（首年返现翻倍、前 6 个月某类多给）。这些是申请时那一份 offer 的记录：每周的资料核对、新客 offer 都不碰它，
// 到期按自己的开卡 / 开户日期算（core/cards.js 的 perkInfo、holdInfo）。
//   offerWorking(b, pre) / offerInput(w, pre) / offerSpecial(pre)   记录 ↔ 编辑页工作副本（键是 pre + 'ref' 这种，pre 是 'sub.' / 'bonus.'）
//   offerRows(form, pre, opts)    编辑页里的几行：依据、持有要求（一个数 + 单位，下面写按开卡 / 开户日期算出来的那天）、条款原话、附带的权益（一组可以加、删的行）
//   offerView(b, opts)            详情页里只读的几行（没写的不画）
//   legacyNote(form, key, input, req)  「要求」下面：以前导入的条件原文里还有、「要求」里没有的那几句，「加进要求」
//   subStateText(s, { day, soon })   开卡奖励的状态那一句（卡片页、福利页共用）
// 用户写的字只用 textContent；依据是 http / https 的链接时画成新标签页打开的链接（App 自己不去请求）。
import { h, icon } from './dom.js';
import { t } from '../i18n.js';
import { newId } from '../core/store.js';
import { perkInfo, holdInfo } from '../core/cards.js';
import { readNumber, fmtUsd } from '../core/money.js';
import { isDay, fmtDate } from '../core/days.js';
import { isObj, str, safeKey } from '../core/util.js';

const num = (/** @type {unknown} */ v) => (typeof v === 'number' && Number.isFinite(v) ? String(v) : '');

/**
 * 开卡奖励的状态那一句（core/cards.js 的 subInfo）：到账了写日期（旧版推断的写「已到账？」待确认）；不知道到账没有的待确认；过了截止没到的；
 * 明确记了已达标的只等到账（不再催截止）；花够了的不写「还差 $0」；还在消费的写还差多少、哪天截止。卡片页、福利页共用，两处说法一样
 * @param {any} s subInfo 的结果 @param {{ day: (d: string) => string, soon: (d: string) => string }} f 日期怎么写（完整的日子、近的写「还有几天」那种）
 */
export function subStateText(s, { day, soon }) {
  if (s.state === 'done') return s.check ? t('sub.doneGuess') : s.got ? t('sub.done', { date: day(s.got) }) : t('sub.doneNoDate');
  if (s.state === 'unknown') return s.by ? t('sub.unknownBy', { date: day(s.by) }) : t('sub.unknown');
  if (s.state === 'missed') return t('sub.missed', { date: day(s.by) });
  if (s.qualified) return t('sub.qualified');
  const left = s.left != null && s.left > 0 ? fmtUsd(s.left) : '';
  // 花够了：以前的记录当成等到账；明确选了「未达标」的只说花够了（可能还有别的条件），照样写截止
  if (s.left === 0 && s.explicit) return s.by && s.daysLeft != null && s.daysLeft >= 0 ? t('card.subSpentMetBy', { date: soon(s.by), days: s.daysLeft }) : t('card.subSpentMet');
  if (s.left === 0) return t('card.subMet');
  if (s.byKind === 'ask') return left ? t('card.subLeftNoDate', { left }) : t('card.subOpen');
  if (s.by && s.daysLeft === 0) return left ? t('card.subTodayLeft', { left }) : t('card.subToday');
  if (s.by) return left ? t('sub.active', { left, date: soon(s.by), days: s.daysLeft }) : t('sub.activeNoSpend', { date: soon(s.by), days: s.daysLeft });
  return left ? t('card.subLeftNoDate', { left }) : t('card.subOpen');
}

/**
 * 附带的权益 → 编辑用的行：{ key, name, n, unit, until }（n 是输入框里的字）；不是对象的扔掉，key 坏了、重了的给一个新的
 * @param {unknown} list @returns {{ key: string, name: string, n: string, unit: 'months' | 'days', until: string }[]}
 */
export function fixPerks(list) {
  const seen = new Set();
  return (Array.isArray(list) ? list : []).filter(isObj).map(p => {
    let key = safeKey(p.key) && !seen.has(p.key) ? p.key : '';
    while (!key || seen.has(key)) key = newId('op_');
    seen.add(key);
    // 草稿里读出来的是行的样子（n、unit），记录上的是 months / days
    const days = typeof p.days === 'number' && p.days > 0;
    const unit = p.unit === 'days' || p.unit === 'months' ? p.unit : days ? 'days' : 'months';
    const n = typeof p.n === 'string' ? p.n : days ? num(p.days) : num(p.months);
    return { key, name: str(p.name), n, unit, until: str(p.until) };
  });
}

/** 记录上的奖励 → 工作副本里的几个键 @param {any} b @param {string} pre */
export function offerWorking(b, pre) {
  const x = b || {};
  const days = typeof x.holdDays === 'number' && x.holdDays > 0;
  return {
    [pre + 'ref']: str(x.ref), [pre + 'holdN']: days ? num(x.holdDays) : num(x.holdMonths), [pre + 'holdUnit']: days ? 'days' : 'months',
    [pre + 'holdNote']: str(x.holdNote), [pre + 'perks']: fixPerks(x.perks),
  };
}
/** 工作副本 → core 的 checkOfferExtra / cleanOfferExtra 收的样子（数还是字） @param {Record<string, any>} w @param {string} pre */
export function offerInput(w, pre) {
  const days = w[pre + 'holdUnit'] === 'days';
  return {
    ref: w[pre + 'ref'], holdMonths: days ? '' : w[pre + 'holdN'], holdDays: days ? w[pre + 'holdN'] : '', holdNote: w[pre + 'holdNote'],
    perks: (Array.isArray(w[pre + 'perks']) ? w[pre + 'perks'] : []).map((/** @type {any} */ p) => ({
      key: p.key, name: p.name, months: p.unit === 'days' ? '' : p.n, days: p.unit === 'days' ? p.n : '', until: str(p.until).trim() })),
  };
}
/** 草稿里读出来的这几个键怎么整理（fixWorking 的 special） @param {string} pre */
export const offerSpecial = pre => ({
  [pre + 'holdUnit']: (/** @type {unknown} */ v) => (v === 'days' ? 'days' : 'months'),
  [pre + 'perks']: (/** @type {unknown} */ v) => fixPerks(v),
});

/**
 * 编辑页里的几行（交给页面放进开卡 / 开户奖励那一组）。kind 'card' | 'account' 只换说明的字（开卡 / 开户）。
 * 持有要求下面写按开卡 / 开户日期算出来的那天（w.openDate 变了跟着变）
 * @param {any} form @param {string} pre @param {{ kind: 'card' | 'account', lang: string }} opts
 */
export function offerRows(form, pre, { kind, lang }) {
  const w = form.w;
  const refRow = form.field(pre + 'ref', t('edit.offer.ref'), form.text(pre + 'ref', { maxlength: 300, placeholder: t('edit.offer.refPh'), autocapitalize: 'off' }),
    { help: t('edit.offer.refHelp') });
  const nIn = form.text(pre + 'holdN', { inputmode: 'numeric', maxlength: 4, placeholder: t('edit.offer.holdPh'), 'aria-label': t('edit.offer.hold') });
  const unitSel = form.select(pre + 'holdUnit', [['months', t('edit.sub.unitMonths')], ['days', t('edit.sub.unitDays')]], { 'aria-label': t('edit.sub.unit') });
  const holdOn = h('p.f-help.ed-live');
  const holdRow = form.field(pre + 'holdMonths', t('edit.offer.hold'), nIn,
    { wrap: h('div.ed-win', null, nIn, unitSel), extra: holdOn, help: t(kind === 'card' ? 'edit.offer.holdHelpCard' : 'edit.offer.holdHelpAcct') });
  form.register(pre + 'holdDays', holdRow);
  const noteRow = form.field(pre + 'holdNote', t('edit.offer.holdNote'), form.area(pre + 'holdNote', { rows: 2, maxlength: 300, placeholder: t(kind === 'card' ? 'edit.offer.holdNotePhCard' : 'edit.offer.holdNotePh') }));

  // ---------- 附带的权益：每一行 是什么 / 多久以内（数 + 单位）/ 最后一天（写了就按它）/ 删除 ----------
  const perksH = form.sid(pre + 'perks');
  const ul = h('ul.perk-rows');
  const addBtn = h('button.btn.rem-add.perk-add', { type: 'button', dataset: { fid: 'ed-' + pre.replace('.', '-') + 'perk-add' }, onclick: () => add() }, icon('plus'), t('edit.offer.perkAdd'));
  const err = h('p.f-err', { role: 'alert', hidden: true });
  const group = h('div.perk-field', { role: 'group', 'aria-labelledby': perksH }, ul, addBtn);
  const rows = () => /** @type {any[]} */ (w[pre + 'perks']);
  const changed = () => form.touched(pre + 'perks');
  const fidOf = (/** @type {string} */ what, /** @type {string} */ key) => 'perk-' + what + '-' + key;
  function draw() {
    ul.hidden = !rows().length;
    ul.replaceChildren(...rows().map((p, i) => row(p, i + 1)));
  }
  function row(p, n) {
    const name = h('input.f-in.perk-name', { type: 'text', value: p.name, maxlength: 100, autocomplete: 'off', enterkeyhint: 'next', placeholder: t('edit.offer.perkNamePh'),
      'aria-label': t('edit.offer.perkNameN', { n }), dataset: { fid: fidOf('name', p.key) }, oninput: () => { p.name = name.value; changed(); } });
    const nIn2 = h('input.f-in.perk-n', { type: 'text', value: p.n, inputmode: 'numeric', maxlength: 4, autocomplete: 'off', enterkeyhint: 'next', placeholder: '12',
      'aria-label': t('edit.offer.perkNN', { n }), dataset: { fid: fidOf('n', p.key) }, oninput: () => { p.n = nIn2.value; changed(); } });
    const unit = h('select.f-in.perk-unit', { 'aria-label': t('edit.offer.perkUnitN', { n }), dataset: { fid: fidOf('unit', p.key) }, onchange: () => { p.unit = unit.value; changed(); } },
      [['months', t('edit.sub.unitMonths')], ['days', t('edit.sub.unitDays')]].map(([v, label]) => h('option', { value: v, selected: v === p.unit }, label)));
    const onUntil = () => { if (p.until === until.value) return; p.until = until.value; changed(); };
    const until = h('input.f-in.ed-date.perk-until', { type: p.until && !isDay(p.until) ? 'text' : 'date', value: p.until, 'aria-label': t('edit.offer.perkUntilN', { n }),
      dataset: { fid: fidOf('until', p.key) }, oninput: onUntil, onchange: onUntil });
    const del = h('button.icon-btn.rem-del.perk-del', { type: 'button', 'aria-label': t('edit.offer.perkDel', { n }), dataset: { fid: fidOf('del', p.key) }, onclick: () => remove(p) }, icon('x'));
    // 「或到」：期限和最后一天二选一（写了最后一天就按它），看得出那个日期框是做什么的
    return h('li.perk-row', { dataset: { key: p.key } }, name, nIn2, unit, h('span.perk-or', { 'aria-hidden': 'true' }, t('edit.offer.perkOr')), until, del);
  }
  function add() {
    const p = { key: newId('op_'), name: '', n: '', unit: 'months', until: '' };
    w[pre + 'perks'] = [...rows(), p];
    draw();
    changed();
    const el = group.querySelector(`[data-fid="${fidOf('name', p.key)}"]`);
    if (el) el.focus();
  }
  function remove(p) {
    const list = rows(), i = list.indexOf(p);
    if (i < 0) return;
    w[pre + 'perks'] = list.filter(x => x !== p);
    draw();
    changed();
    const next = rows()[Math.min(i, rows().length - 1)];
    const el = next ? group.querySelector(`[data-fid="${fidOf('del', next.key)}"]`) : addBtn;
    if (el) el.focus();
  }
  // 有错（没写名字、期限不对）：错误写在这一组下面，焦点给第一行的「是什么」（错在哪一行看得出来：只有一处会报错）
  form.register(pre + 'perks', { err, control: group, focusEl: () => group.querySelector('input') || addBtn });
  draw();
  const perksBox = h('div.f-row.perk-box', null, h('p.f-label', { id: perksH }, t('edit.offer.perks')), group, err, h('p.f-help', null, t('edit.offer.perksHelp')));

  form.live((/** @type {string | null} */ key) => {
    if (key !== null && key !== 'openDate' && key !== pre + 'holdN' && key !== pre + 'holdUnit') return;
    const days = w[pre + 'holdUnit'] === 'days';
    const n = readNumber(w[pre + 'holdN'], days ? { min: 1, max: 3650, int: true } : { min: 1, max: 120, int: true });
    const hold = n != null ? holdInfo(days ? { holdDays: n } : { holdMonths: n }, str(w.openDate).trim(), '') : null;
    holdOn.textContent = hold && hold.date ? t('edit.offer.holdOn', { date: fmtDate(hold.date, lang) }) : '';
    holdOn.hidden = !holdOn.textContent;
  });
  return [refRow, holdRow, noteRow, perksBox];
}

/** 依据：http / https 的链接画成新标签页打开的链接（显示原来写的字），别的照写 @param {string} ref */
function refEl(ref) {
  try {
    const u = new URL(ref);
    if (/^https?:$/.test(u.protocol)) return h('a.offer-ref-a', { href: u.href, target: '_blank', rel: 'noopener noreferrer' }, h('span', null, ref), icon('open', { cls: 'cd-src-ic' }));
  } catch (e) { /* 不是链接：照写 */ }
  return h('span', null, ref);
}

/**
 * 详情页里只读的几行（没写的不画，都没写 → []）：依据、条款的持有要求（hold: false 不画：账户页写在资料里，和自己设的持有期限放在一起）、附带的权益。
 * 今年的日子不写年份
 * @param {any} b 整理过的奖励 @param {{ openDate: string, today: string, lang: string, hold?: boolean }} opts
 */
export function offerView(b, { openDate, today, lang, hold = true }) {
  const soon = (/** @type {string} */ d) => fmtDate(d, lang, { year: d.slice(0, 4) !== today.slice(0, 4) });
  const out = [];
  const ref = str(b && b.ref).trim();
  if (ref) out.push(h('p.cd-req.offer-ref', null, h('span', null, t('offer.ref')), refEl(ref)));
  const hi = hold ? holdInfo(b || {}, openDate, today) : null;
  if (hi) out.push(h('p.cd-req.offer-hold', null, holdText(hi, soon), hi.note ? h('span.offer-note', null, hi.note) : null));
  const perks = perkInfo(b || {}, openDate, today);
  if (perks.length) {
    out.push(h('div.offer-perks', null, h('p.offer-perks-h', null, t('offer.perksH')),
      h('ul.offer-perk-list', null, perks.map(p => {
        const ended = p.left != null && p.left < 0;
        const when = !p.end ? t('offer.perkNoDate') : ended ? t('offer.perkEnded', { date: soon(p.end) })
          : p.left === 0 ? t('offer.perkToday') : t('offer.perkLeft', { date: soon(p.end), n: p.left });
        return h('li.offer-perk' + (ended ? '.ended' : ''), null, h('span.offer-perk-name', null, p.name || t('offer.perkUntitled')), h('span.offer-perk-when.num', null, when));
      }))));
  }
  return out;
}
/**
 * 条款的持有要求那一句：「条款要求持有 12 个月：2027年1月9日以前关掉可能被追回奖励」/「…：2026年3月1日已满」/ 只写了原话的只写原话
 * @param {any} hi holdInfo 的结果 @param {(d: string) => string} soon
 */
export function holdText(hi, soon) {
  if (!hi.months && !hi.days) return '';
  const len = hi.days ? t('offer.holdDays', { n: hi.days }) : t('offer.holdMonths', { n: hi.months });
  if (!hi.date) return len + t('offer.holdNoDate');
  return len + (hi.left != null && hi.left <= 0 ? t('offer.holdDone', { date: soon(hi.date) }) : t('offer.holdBy', { date: soon(hi.date) }));
}

/**
 * 「要求」下面：以前导入的条件原文里还有、「要求」里没有的（core/review.js 的 legacyReqOf），说一句、能「加进要求」（加在后面，保存了才算；
 * 保存时改了「要求」就不再问）。没有 → null
 * @param {any} form @param {string} key @param {any} input 那个输入框 @param {string} req
 */
export function legacyNote(form, key, input, req) {
  if (!req) return null;
  const note = h('div.ed-check-note.ed-legacy', { role: 'note' },
    h('span', null, t('edit.legacyReq')), ' ', h('q.ed-legacy-q', null, req), ' ',
    h('button.link-btn', { type: 'button', dataset: { fid: 'ed-legacy-add' }, onclick: () => {
      const cur = str(form.w[key]).trim();
      form.w[key] = cur ? cur + ' · ' + req : req;
      input.value = form.w[key];
      form.touched(key);
      note.hidden = true;
      input.focus();
    } }, t('edit.legacyReqAdd')));
  return note;
}
