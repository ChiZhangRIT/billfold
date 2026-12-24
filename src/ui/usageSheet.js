// 记一笔的面板（README「记一笔」）：福利页的一行、卡片页的一项福利、概览「快到期的福利」点了打开。openUsage(ctx, cardId, key) → { close, refresh }。
// 上面：哪张卡（小卡面 + 卡名）、大字「已用 $20 / $50」、还剩多少和进度条、这一期从哪天到哪天、哪天重置、还有几天
//   （最后一期写哪天结束、不写下一次重置；4 年一次的：上次哪天用的、哪天起又能用；一次性的：到哪天有效；已经结束的：哪天结束的，不写额度）。
// 表单：金额（默认是还剩的；按张数的是张数，默认 1）、日期（默认今天：算在哪一期按这一天算，选到别的期时下面说一句是哪一期）、备注；
//   底部「记一笔」（core 的 validateUse 有错、那天没有这个福利标在那一格下面）和「全部用完」（金额 = 日期所在那一期还剩的；还剩 0 时不画）。
//   已经结束的福利日期默认是结束的那天（补记最后几期），还没开始的不能记。
//   记完面板不关：上面的数、下面的几笔跟着变，表单回到默认；提示条（能撤销）由 ui/dom.js 挪进开着的面板里。
// 下面：这一期记的每一笔、收着的「以前」（以前每一期各用了多少，点一期展开那一期的每一笔；一次 8 期，「显示更早的」接着往前）、
//   「不在任何一期里的记录」（日期填错了的：写为什么不算）、说明（多久重置、怎么用、要不要先登记）。
//   每一笔点了就地展开改金额、日期、备注（id 不变，同步认得是同一条；改了日期挪到那天的那一期，挪到以前的就展开那一期给人看），✕ 删掉；都能 10 秒内撤销。
//   最下面资料库的福利「不追踪这一项」（关掉面板，提示条能撤销；卡片页「已隐藏」里点开的是「重新追踪这一项」），自己加的「删除这个自定义福利」（先问）。
// 表单只建一次：数据变了（刚记的、撤销、同步来的）只重画上面的数、几笔、以前、说明，打到一半的字不丢；金额框没动过的话换成新的「还剩的」。
// 正在改的那一笔的输入框也只建一次（重画时整个搬到新的那一行里）。卡删掉了、这一项没了就关掉面板说一声。
// 改了还没记 / 没存的，关面板、「不追踪」、改另一笔、收起那一期之前先问「放弃没保存的修改？」（和 PickNest 的面板一样）。
// 列表上用的几个写法（福利名、还剩多少、已用多少、进度条、一期的起止）也从这里导出：福利页、卡片页、概览写得一样。
import { h, icon } from './dom.js';
import { t } from '../i18n.js';
import { field, showErr, onEnter, discardGuard, closeThen, askDiscard } from './form.js';
import { meter } from './parts.js';
import { cardFaceEl } from './cardTile.js';
import { openVouchers } from './voucherSheet.js';
import { liveCard, cardName, cardShort, endingText } from '../core/cards.js';
import { benefitDefs, benefitStatus, isVoucherDef, historyPage, strayUses, usableOn, priorOn, usesOf, validateUse, addUse, updateUse, removeUse, setHidden, removeExtra } from '../core/benefits.js';
import { own, str } from '../core/util.js';
import { anchorOf, ANCHORED, estimatedReset } from '../core/periods.js';
import { text } from '../core/catalog.js';
import { isDay, fmtDate, todayDay } from '../core/days.js';
import { fmtUsd, fmtNum, readMoney } from '../core/money.js';

/** @typedef {import('../core/benefits.js').Status} Status */

/** 「以前」一次列几期（「显示更早的」再列这么多） */
const PAGE = 8;

// ---------- 列表、面板共用的写法 ----------
/** 福利的名字：资料库的按界面语言取，自己加的原样；没有 → 「未命名福利」 @param {any} version @param {string} lang */
export const benefitName = (version, lang) => text(version && version.name, lang).trim() || t('ben.untitled');
/** 一笔、一期的额度写成字：美元 $32.40；按张数的「2 张」 @param {number} n @param {'usd' | 'count'} unit */
export const amountText = (n, unit) => (unit === 'count' ? t('ben.countN', { n: fmtNum(n) }) : fmtUsd(n));
/**
 * 还剩多少（列表右边、面板大字旁边）：剩 $17.60 / 剩 1 张；用完了「已用完」；4 年一次在等的「已用过」（还剩一点也要等到能再用的那天）
 * @param {Status} st
 */
export function leftText(st) {
  if (st.state === 'cooldown') return t('ben.used4y');
  if (!(st.left > 0)) return t('ben.full');
  return st.unit === 'count' ? t('ben.leftCount', { n: fmtNum(st.left) }) : t('ben.left', { amount: fmtUsd(st.left) });
}
/** 还有没有能用的：还剩、不是在等 4 年的（列表右边的字是不是淡的） @param {Status} st */
export const hasLeft = st => st.state !== 'cooldown' && st.left > 0;
/** 已用多少（面板的大字、以前几期）：已用 $32.40 / $50、已用 1 / 2 张 @param {{ used: number, cap: number, unit: 'usd' | 'count' }} x */
export const usedOfText = x => (x.unit === 'count' ? t('ben.usedOfCount', { used: fmtNum(x.used), cap: fmtNum(x.cap) }) : t('ben.usedOf', { used: fmtUsd(x.used), cap: fmtUsd(x.cap) }));
/** 列表里的短写法（右边、进度条上面，前面不写「已用」省地方）：$32.40 / $50、0 / 2 张 @param {{ used: number, cap: number, unit: 'usd' | 'count' }} x */
export const ratioText = x => (x.unit === 'count' ? t('ben.ratioCount', { used: fmtNum(x.used), cap: fmtNum(x.cap) }) : t('ben.ratio', { used: fmtUsd(x.used), cap: fmtUsd(x.cap) }));
/** 读屏念的已用多少：已用 $32.40，共 $50 @param {{ used: number, cap: number, unit: 'usd' | 'count' }} x */
export const usedSr = x => (x.unit === 'count' ? t('ben.usedSrCount', { used: fmtNum(x.used), cap: fmtNum(x.cap) }) : t('ben.usedSr', { used: fmtUsd(x.used), cap: fmtUsd(x.cap) }));
/**
 * 进度条：读屏念「Marriott Brilliant 餐饮额度：已用 $10，共 $25」（name 是卡的短名 + 福利名）；用完了是绿的（字照样写着「已用完」）
 * @param {string} name @param {Status} st
 */
export const usageMeter = (name, st) => meter(st.used, st.cap, { label: t('ben.meterLabel', { name, detail: usedSr(st) }), tone: st.full ? 'ok' : 'accent' });
/** 一个日子：今年的不写年（2027年1月1日 / 12月31日） @param {string} d @param {string} lang @param {string} today */
export const dayText = (d, lang, today) => fmtDate(d, lang, { year: !isDay(d) || d.slice(0, 4) !== String(today).slice(0, 4) });
/**
 * 一期的起止：今年的不写年（10月1日 – 12月31日）；同一年的只写一次（2025年7月1日 – 9月30日 / Jul 1 – Sep 30, 2025）；跨年的两头都写
 * @param {{ start: string, end: string }} win @param {string} lang @param {string} today
 */
export function rangeText(win, lang, today) {
  const ys = win.start.slice(0, 4), ye = win.end.slice(0, 4), ty = String(today).slice(0, 4);
  const d = (/** @type {string} */ x, /** @type {boolean} */ year) => fmtDate(x, lang, { year });
  if (ys === ty && ye === ty) return `${d(win.start, false)} – ${d(win.end, false)}`;
  if (ys === ye) return lang === 'en' ? `${d(win.start, false)} – ${d(win.end, true)}` : `${d(win.start, true)} – ${d(win.end, false)}`;
  return `${d(win.start, true)} – ${d(win.end, true)}`;
}

/** 金额框里的字：整数不写小数，有零头写两位（17.6 → 17.60） @param {number} n */
const moneyIn = n => (Number.isInteger(n) ? String(n) : n.toFixed(2));
/** 这一期算得出来（按期的、一次性、4 年一次的）：needAnchor / ended / notYet 不知道是哪一期，不按「还剩的」记 @param {Status} s */
const known = s => s.state === 'ok' || s.state === 'available' || s.state === 'cooldown';
/** 按日历分期的（月、季、半年、年、卡年）这一期：ok、有这一期、不是一次性的（最后一期没有重置日，写哪天结束） @param {Status} s */
const periodic = s => s.state === 'ok' && !!s.win && !!s.version && s.version.period !== 'once';

/**
 * 打开记一笔的面板。opts.onClose：面板关了以后调（打开它的页面把焦点放回那一行）。
 * 卡不在了、这一项福利没了 → 说一声，返回 null
 * @param {any} ctx @param {string} cardId @param {string} key @param {{ onClose?: (() => void) | null }} [opts]
 * @returns {{ close: () => void, refresh: () => void } | null}
 */
export function openUsage(ctx, cardId, key, { onClose = null } = {}) {
  const lang = ctx.lang();
  const todayOf = () => (typeof ctx.today === 'function' ? ctx.today() : todayDay());
  let today = todayOf();
  /** 现在的卡和这一项（隐藏了的也找：卡片页「已隐藏」里点开的）；卡删了 / 这一项没了 → null */
  const find = () => {
    const card = liveCard(ctx.state, cardId);
    if (!card) return null;
    const shown = benefitDefs(card).find(d => d.key === key);
    const def = shown || benefitDefs(card, { hidden: true }).find(d => d.key === key);
    return def ? { card, def, hidden: !shown } : null;
  };
  const goneKey = () => (liveCard(ctx.state, cardId) ? 'ben.gone' : 'ben.cardGone');
  let cur = find();
  if (!cur) { ctx.toast(t(goneKey())); return null; }
  // 券（免费房晚、同伴票……）一张张记：换成券的面板
  if (isVoucherDef(cur.def)) return openVouchers(ctx, cardId, key, { onClose });
  const receipt = cur.def.versions.some(v => v.receipt);
  let st = benefitStatus(ctx.state, cur.card, cur.def, today);
  let name = benefitName(st.version, lang);
  // 美元还是张数：表单只建一次，按打开时的（同一项福利不会从美元改成张数）
  const unit = st.unit, isCount = unit === 'count';
  /** 日期框的默认：今天；已经结束的福利是结束的那天（补记最后一期） @param {Status} s */
  const baseDay = s => (s.state === 'ended' && isDay(s.ends) && s.ends < today ? s.ends : today);
  /** 日期框选的那天所在那一期的样子（「还剩的」「全部用完」按那一期算）；日期不对按默认的那天 @param {string} day */
  const statusOn = day => benefitStatus(ctx.state, cur.card, cur.def, isDay(day) ? day : baseDay(st));
  /** 金额框的默认：按张数的 1；美元是那一期还剩的（用完了、算不出是哪一期的空着）；已经结束的福利不写（没有能用的额度，补记的自己填） @param {Status} s */
  // 按每笔算的：默认是每笔最多的那个数（不是「还剩」）
  const defaultAmount = s => (st.state === 'ended' ? '' : isCount ? '1' : s.state === 'perUse' && s.cap > 0 ? moneyIn(s.cap) : known(s) && s.left > 0 ? moneyIn(s.left) : '');
  /** 那一笔算在哪一期（改一笔、记一笔以后说一句）：按日历分期的那一期；不是 → null @param {string} day */
  const periodOn = day => { const s = statusOn(day); return periodic(s) ? /** @type {any} */ (s.win) : null; };

  // ---------- 表单（只建一次） ----------
  /** @type {Record<string, any>} */
  const rows = {};
  // 框里放的默认值：框没动过（还是它）时，数据变了、换了日期就换成新的「还剩的」；动过就不碰
  let shownAmount = defaultAmount(statusOn(baseDay(st)));
  let shownDay = baseDay(st);
  const amountIn = h('input.f-in.us-amount', { type: 'text', inputmode: isCount ? 'numeric' : 'decimal', value: shownAmount, maxlength: 20, autocomplete: 'off',
    enterkeyhint: 'done', dataset: { fid: 'us-amount' }, onkeydown: onEnter(() => add(false)), oninput: () => showErr(rows.amount, null) });
  rows.amount = field(t(isCount ? 'ben.count' : 'ben.amount'), amountIn, { wrap: moneyWrap(amountIn) });
  const dateIn = h('input.f-in.us-date', { type: 'date', value: shownDay, min: '1900-01-01', max: '2999-12-31', dataset: { fid: 'us-date' },
    oninput: () => dateChanged(), onchange: () => dateChanged() });
  rows.date = field(t('ben.date'), dateIn, { help: t('ben.dateHelp') });
  // 选到别的期（补记上个季度的）：说一句这一笔算在哪一期，读屏也念
  const dateNote = h('p.f-help.us-date-in', { hidden: true, 'aria-live': 'polite' });
  rows.date.insertBefore(dateNote, rows.date.err);
  const noteIn = h('input.f-in.us-note', { type: 'text', value: '', maxlength: 500, placeholder: t('ben.notePh'), autocomplete: 'off', enterkeyhint: 'done',
    dataset: { fid: 'us-note' }, onkeydown: onEnter(() => add(false)) });
  rows.note = field(t('ben.note'), noteIn);
  const form = h('div.form.us-form', null, rows.amount, rows.date, rows.note);

  const useAllBtn = h('button.btn.us-all', { type: 'button', dataset: { fid: 'us-all' }, onclick: () => add(true) }, t('ben.useAll'));
  const addBtn = h('button.btn.primary.us-add', { type: 'button', dataset: { fid: 'us-add' }, onclick: () => add(false) }, t('ben.add'));
  const formDirty = () => amountIn.value.trim() !== shownAmount || dateIn.value !== shownDay || noteIn.value.trim() !== '';
  const dirty = () => formDirty() || editDirty();
  /** 金额框前面的 $（按张数的没有） @param {any} input */
  function moneyWrap(input) {
    return isCount ? null : h('div.us-money', null, h('span.us-cur', { 'aria-hidden': 'true' }, '$'), input);
  }

  // ---------- 改一笔（一次只改一笔，就地展开在那一行里） ----------
  /** @type {{ id: string, el: any, amount: any, date: any, note: any, rows: Record<string, any>, orig: { amount: string, date: string, note: string } } | null} */
  let editor = null;
  const editDirty = () => !!editor && (editor.amount.value.trim() !== editor.orig.amount || editor.date.value !== editor.orig.date || editor.note.value.trim() !== editor.orig.note);
  /** 展开改这一笔：正在改的另一笔有没保存的修改，先问 @param {any} u */
  async function startEdit(u) {
    if (editor && editor.id === u.id) return;
    if (editDirty() && !(await askDiscard(ctx))) return;
    if (!open) return;
    const orig = { amount: moneyIn(Number(u.amount) || 0), date: isDay(u.date) ? u.date : '', note: str(u.note) };
    /** @type {Record<string, any>} */
    const er = {};
    const amount = h('input.f-in.us-amount', { type: 'text', inputmode: isCount ? 'numeric' : 'decimal', value: orig.amount, maxlength: 20, autocomplete: 'off',
      enterkeyhint: 'done', dataset: { fid: 'us-e-amount' }, onkeydown: onEnter(() => saveEdit()), oninput: () => showErr(er.amount, null) });
    const date = h('input.f-in.us-date', { type: 'date', value: orig.date, min: '1900-01-01', max: '2999-12-31', dataset: { fid: 'us-e-date' },
      oninput: () => showErr(er.date, null), onchange: () => showErr(er.date, null) });
    const note = h('input.f-in.us-note', { type: 'text', value: orig.note, maxlength: 500, placeholder: t('ben.notePh'), autocomplete: 'off', enterkeyhint: 'done',
      dataset: { fid: 'us-e-note' }, onkeydown: onEnter(() => saveEdit()) });
    er.amount = field(t(isCount ? 'ben.count' : 'ben.amount'), amount, { wrap: moneyWrap(amount) });
    er.date = field(t('ben.date'), date);
    er.note = field(t('ben.note'), note);
    const el = h('div.us-edit', null, h('div.form', null, er.amount, er.date, er.note), h('div.us-edit-acts', null,
      h('button.btn.small', { type: 'button', dataset: { fid: 'us-e-cancel' }, onclick: () => stopEdit(true) }, t('common.cancel')),
      h('button.btn.small.primary', { type: 'button', dataset: { fid: 'us-e-save' }, onclick: () => saveEdit() }, t('common.save'))));
    editor = { id: u.id, el, amount, date, note, rows: er, orig };
    drawLists();
    amount.focus({ preventScroll: true });
    if (typeof el.scrollIntoView === 'function') el.scrollIntoView({ block: 'nearest' });
  }
  /** 收起正在改的那一笔；focus：焦点回到那一行 @param {boolean} focus */
  function stopEdit(focus) {
    const id = editor ? editor.id : '';
    editor = null;
    drawLists();
    if (focus && id) focusFid('us-row-' + id);
  }
  function saveEdit() {
    if (!editor || !open) return;
    const ed = editor;
    const u = own(own(ctx.state.data, 'usage'), ed.id);
    if (!u || u.deleted || !find()) { stopEdit(false); refresh(); return; }
    const amount = ed.amount.value, date = ed.date.value;
    showErr(ed.rows.amount, null);
    showErr(ed.rows.date, null);
    let err = validateUse({ amount, date });
    // 日期改了的才查那天有没有这个福利：只改金额、备注的，原来就记错了日子的那一笔也能存
    if (!err && date !== u.date && !usableOn(cur.card, cur.def, date)) err = priorOn(cur.def, date) ? 'ben.err.prior' : 'ben.err.range';
    if (err) {
      const row = err === 'ben.err.amount' ? ed.rows.amount : ed.rows.date;
      showErr(row, err === 'ben.err.amount' && isCount ? 'ben.err.amountCount' : err);
      row.control.focus();
      return;
    }
    if (!editDirty()) { stopEdit(true); return; }
    const n = /** @type {number} */ (readMoney(amount));
    const was = periodOn(u.date), now = periodOn(date);
    const moved = !!now && (!was || was.start !== now.start || was.end !== now.end);
    const label = moved ? t('ben.editedIn', { range: rangeText(now, lang, today) }) : t('ben.edited', { date: dayText(date, lang, today), amount: amountText(n, unit) });
    editor = null;
    const before = seen;
    ctx.mutate(s => updateUse(s, ed.id, { amount, date, note: ed.note.value.trim() }, Date.now()), { undoLabel: label });
    if (seen === before) changed();
    reveal(ed.id);
    focusFid('us-row-' + ed.id) || addBtn.focus({ preventScroll: true });
  }
  /** 改了日期以后那一笔挪到了以前的哪一期：展开「以前」和那一期，看得到它去了哪儿 @param {string} id */
  function reveal(id) {
    if (st.uses.some(u => u.id === id)) return;
    const p = historyPage(ctx.state, cur.card, cur.def, today, histN).rows.find(x => x.uses.some(u => u.id === id));
    if (p) { histOpen = true; openPeriods.add(p.win.start); drawLists(); }
  }

  // ---------- 跟着数据重画的几块 ----------
  const head = h('div.us-head');
  const usesBox = h('section.us-uses');
  let histOpen = false, histN = PAGE;
  /** 以前几期里展开了的（一期的第一天） */
  const openPeriods = new Set();
  const histToggle = h('button.sec-toggle.us-hist-toggle', { type: 'button', 'aria-expanded': 'false', dataset: { fid: 'us-hist' },
    onclick: () => toggleHist() }, icon('chev', { cls: 'sec-chev' }), h('span', null, t('ben.history')));
  const histList = h('div.us-hist-body');
  const histBox = h('section.us-hist', null, histToggle, histList);
  const strayBox = h('section.us-strays');
  const aboutBox = h('section.us-about');
  const actsBox = h('div.sheet-actions.us-actions');
  const body = h('div.us', null, head, form, usesBox, histBox, strayBox, aboutBox, actsBox);

  /** 这一期是什么时候（大字下面一两行） @param {Status} s @returns {string[]} */
  function whenLines(s) {
    if (periodic(s)) {
      const range = t('ben.thisPeriod', { range: rangeText(/** @type {any} */ (s.win), lang, today) });
      // 最后一期（以后就没有这个福利了）：写哪天结束，不写「下一次重置」
      if (s.resets) return [range, t(estimatedReset(s.version && s.version.period) ? 'ben.resetsAboutIn' : 'ben.resetsIn', { date: dayText(s.resets, lang, today), n: s.daysLeft })];
      return [range, s.ends ? t('ben.endsIn', { date: dayText(s.ends, lang, today), n: s.daysLeft }) : ''].filter(Boolean);
    }
    if (s.state === 'perUse') return [t('ben.perUseHead', { amount: amountText(s.cap, s.unit) }), s.ends ? t('ben.validUntil', { date: dayText(s.ends, lang, today) }) : ''].filter(Boolean);
    if (s.state === 'ok') return [s.ends ? t('ben.validUntil', { date: dayText(s.ends, lang, today) }) : t('ben.available')];
    if (s.state === 'available') return [t('ben.available')];
    if (s.state === 'cooldown') {
      const last = s.uses.length ? s.uses[0].date : '';
      return [last ? t('ben.lastUsed', { date: dayText(last, lang, today) }) : '', s.resets ? t('ben.cooldownIn', { date: dayText(s.resets, lang, today), n: s.daysLeft }) : ''].filter(Boolean);
    }
    if (s.state === 'firstYear') return [s.resets ? t('ben.firstYear', { date: dayText(s.resets, lang, today) }) : t('ben.notYet')];
    if (s.state === 'ended') return [s.ends ? t('ben.endedOn', { date: dayText(s.ends, lang, today) }) : t('ben.ended')];
    if (s.state === 'notYet') return [s.starts && s.starts > '1900-01-01' ? t('ben.startsOn', { date: dayText(s.starts, lang, today) }) : t('ben.notYet')];
    return [t('ben.needAnchor')];
  }
  function drawHead() {
    const { card } = cur;
    const cname = cardName(card) || t('card.untitled');
    const end = card.ending ? endingText(card.ending) : '';
    const when = whenLines(st).map(x => h('p.us-when', null, x));
    // 算不出是哪一期的（没填开卡日期的卡年、已经结束的、还没开始的）不写「已用多少」：没有一期可比，结束了的也没有能用的额度
    const sum = receipt ? h('div.us-sum.plain', null, h('p.us-when', null, t('ent.legacy'))) : known(st)
      ? h('div.us-sum', null,
        h('div.us-sum-top', null, h('span.us-used.num', null, usedOfText(st)), h('span.us-left.num' + (hasLeft(st) ? '' : '.done'), null, leftText(st))),
        usageMeter(`${cardShort(card) || cname} ${name}`, st), when)
      : h('div.us-sum.plain', null, when);
    head.replaceChildren(...[
      // 尾号跟在卡名后面一起折行（长的全名折成两行时，尾号不会孤零零地挂在右边）
      h('div.us-card', null, cardFaceEl(card, { size: 'mini' }), h('span.us-card-name', null, cname, end ? [' ', h('span.us-card-end.num', null, end)] : null)),
      sum,
      card.status === 'closed' ? h('p.us-closed', null, t('ben.closedCard')) : null,
    ].filter(Boolean));
  }
  /**
   * 这一期记的每一笔（一次性的：这一段记过的全部；4 年一次在等的：这一段的）；卡年却没填开卡日期的：记过的全部（填了日期才分得出期）。
   * 别的状态（已经结束、还没开始）没有「这一期」，记过的在「以前」和「不在任何一期里」
   */
  function drawUses() {
    const anchorless = st.state === 'needAnchor';
    // 按每笔算的：记过的全部（已经结束的也列：它没有「以前几期」）
    const perUse = !!(st.version && st.version.period === 'perUse');
    if (!(st.state === 'ok' || st.state === 'cooldown' || anchorless || perUse)) { usesBox.hidden = true; usesBox.replaceChildren(); return; }
    const inPeriod = periodic(st) || st.state === 'cooldown';
    const list = anchorless || (perUse && st.state !== 'perUse') ? usesOf(ctx.state, cur.card.id, key) : st.uses;
    usesBox.hidden = false;
    const title = t(inPeriod ? 'ben.usesH' : 'ben.usesAllH');
    usesBox.replaceChildren(h('h3.group-h', null, title), list.length
      ? h('ul.group.us-list', { 'aria-label': title }, list.map((u, i) => useRow(u, list[i + 1] || list[i - 1] || null, 'us-add')))
      : h('p.us-none', null, t(inPeriod ? 'ben.usesNone' : 'ben.usesNoneAll')));
  }
  /**
   * 一笔：点了就地展开改（金额、日期、备注），✕ 删掉（10 秒内能撤销）。why：不在任何一期里的那一笔为什么不算（写在日期下面）
   * @param {any} u @param {any} next 删掉这一笔以后焦点给谁（下一笔，没有就上一笔） @param {string} fallback 一笔都没了焦点给谁 @param {string} [why]
   */
  function useRow(u, next, fallback, why = '') {
    if (editor && editor.id === u.id) return h('li.group-row.us-use.us-editing', { dataset: { id: u.id } }, editor.el);
    const date = isDay(u.date) ? dayText(u.date, lang, today) : str(u.date);
    const amt = amountText(Number(u.amount) || 0, unit);
    return h('li.group-row.us-use', { dataset: { id: u.id } },
      h('button.us-use-btn', { type: 'button', 'aria-label': t('ben.editUse', { date, amount: amt }), dataset: { fid: 'us-row-' + u.id }, onclick: () => startEdit(u) },
        h('span.us-use-main', null, h('span.us-use-date.num', null, date), u.note ? h('span.us-use-note', null, u.note) : null,
          why ? h('span.us-use-why', null, t('ben.stray.' + why)) : null),
        h('span.us-use-amt.num', null, amt)),
      h('button.icon-btn.us-del', { type: 'button', 'aria-label': t('ben.removeUse', { date, amount: amt }), dataset: { fid: 'us-del-' + u.id },
        onclick: () => removeOne(u, date, amt, next ? 'us-del-' + next.id : fallback) }, icon('x')));
  }
  function toggleHist() {
    histOpen = !histOpen;
    // 收起来时正在改的那一笔在里面（列着的以前几期里；这一期的、不在任何一期里的不算）：没改过的直接收；改过的先问
    const id = editor ? editor.id : '';
    if (!histOpen && id && historyPage(ctx.state, cur.card, cur.def, today, histN).rows.some(p => p.uses.some(u => u.id === id))) {
      if (editDirty()) { histOpen = true; askDiscard(ctx).then(ok => { if (ok && open) { editor = null; histOpen = false; drawLists(); focusFid('us-hist'); } }); return; }
      editor = null;
    }
    drawLists();
  }
  /** @param {string} k 一期的第一天 @param {boolean} hasEditor 正在改的那一笔在这一期里 */
  function togglePeriod(k, hasEditor) {
    const close = () => { openPeriods.delete(k); if (hasEditor) editor = null; drawLists(); focusFid('us-p-' + k); };
    if (!openPeriods.has(k)) { openPeriods.add(k); drawLists(); focusFid('us-p-' + k); return; }
    if (hasEditor && editDirty()) { askDiscard(ctx).then(ok => { if (ok && open) close(); }); return; }
    close();
  }
  /**
   * 以前几期：收着，点「以前」展开；每一期一行（起止、用了多少 / 额度），点了展开那一期记的每一笔（能改、能删）；
   * 一次列 PAGE 期，「显示更早的」再往前；一期也没有就不画
   */
  function drawHist() {
    const pg = historyPage(ctx.state, cur.card, cur.def, today, histN);
    histBox.hidden = !pg.rows.length;
    histToggle.setAttribute('aria-expanded', String(histOpen && pg.rows.length > 0));
    if (!histOpen || !pg.rows.length) { histList.replaceChildren(); return; }
    const items = pg.rows.map(p => {
      const k = p.win.start, on = openPeriods.has(k), range = rangeText(p.win, lang, today);
      const hasEditor = !!editor && p.uses.some(u => u.id === /** @type {any} */ (editor).id);
      return h('li.us-period', null,
        h('button.group-row.us-hist-row', { type: 'button', 'aria-expanded': String(on), dataset: { fid: 'us-p-' + k }, onclick: () => togglePeriod(k, hasEditor) },
          icon('chev', { cls: 'sec-chev' }), h('span.us-hist-range', null, range),
          h('span.us-hist-used.num' + (p.used > 0 ? '' : '.zero'), null, usedOfText(p))),
        on ? (p.uses.length
          ? h('ul.us-period-uses', { 'aria-label': t('ben.periodUses', { range }) }, p.uses.map((u, i) => useRow(u, p.uses[i + 1] || p.uses[i - 1] || null, 'us-p-' + k)))
          : h('p.us-none.us-period-none', null, t('ben.periodNone'))) : null);
    });
    const more = pg.more ? h('button.link-btn.us-more', { type: 'button', dataset: { fid: 'us-more' }, onclick: () => {
      const first = pg.rows.length;
      histN += PAGE;
      drawLists();
      // 焦点给新列出来的第一期（按钮没了；读屏接着往下念）
      const rowsNow = historyPage(ctx.state, cur.card, cur.def, today, histN).rows;
      if (rowsNow[first]) focusFid('us-p-' + rowsNow[first].win.start); else histToggle.focus();
    } }, t('ben.more')) : null;
    // replaceChildren 会把 null 写成字「null」：没有「显示更早的」时不传
    histList.replaceChildren(...[h('ul.group.us-hist-list', { 'aria-label': t('ben.history') }, items), more].filter(Boolean));
  }
  /** 不在任何一期里的记录（日期填错了的）：一直展开，每一笔写为什么不算，能改日期、能删；没有就不画 */
  function drawStrays() {
    // 没填开卡日期的卡年：记过的全在上面「记过的」里（不是日期填错了）
    const list = st.state === 'needAnchor' ? [] : strayUses(ctx.state, cur.card, cur.def, today);
    strayBox.hidden = !list.length;
    if (!list.length) { strayBox.replaceChildren(); return; }
    const title = t('ben.strayH');
    // 早于资料库写的条款的（prior）不是日期填错了：不叫人改、删，另说一句照样留着
    const prior = list.some(x => x.why === 'prior'), wrong = list.some(x => x.why !== 'prior');
    strayBox.replaceChildren(...[h('h3.group-h', null, title),
      h('ul.group.us-list', { 'aria-label': title }, list.map((x, i) => useRow(x.use, (list[i + 1] || list[i - 1] || { use: null }).use, 'us-add', x.why))),
      prior ? h('p.group-foot', null, t('ben.strayHelpPrior')) : null,
      wrong ? h('p.group-foot', null, t('ben.strayHelp')) : null].filter(Boolean));
  }
  function drawLists() {
    // 正在改的那一笔没了（删了、同步来的删了）：收起来
    if (editor) {
      const u = own(own(ctx.state.data, 'usage'), editor.id);
      if (!u || u.deleted) editor = null;
    }
    drawUses(); drawHist(); drawStrays();
  }
  /** 说明：多久重置（卡年的写周年日；账单年度的说是按周年日推算的、怎么对上账单）、资料库的说明 / 自己写的备注、要不要先登记 */
  function drawAbout() {
    const v = st.version;
    const period = v && v.period ? String(v.period) : '';
    const anchor = ANCHORED.includes(period) ? anchorOf(cur.card) : '';
    const bits = [
      period ? h('p', null, t('per.' + period + 'Long')) : null,
      anchor ? h('p', null, t(estimatedReset(period) ? 'ben.anchorStatement' : 'ben.anchor', { date: fmtDate('2000-' + anchor, lang, { year: false }) })) : null,
      v && text(v.note, lang).trim() ? h('p.us-note-text', null, text(v.note, lang).trim()) : null,
      v && v.enroll ? h('p.us-enroll', null, icon('alert'), h('span', null, t('ben.enroll'))) : null,
    ].filter(Boolean);
    aboutBox.hidden = !bits.length;
    aboutBox.replaceChildren(...(bits.length ? [h('h3.group-h', null, t('ben.aboutH')), h('div.us-about-box', null, bits)] : []));
  }
  function drawActs() {
    if (cur.def.source === 'extra') {
      actsBox.replaceChildren(h('button.btn.block.danger.us-drop', { type: 'button', dataset: { fid: 'us-drop' }, onclick: () => dropExtra() }, icon('trash'), t('ben.removeExtra')));
    } else if (cur.hidden) {
      actsBox.replaceChildren(h('button.btn.block.us-unhide', { type: 'button', dataset: { fid: 'us-unhide' }, onclick: () => unhide() }, icon('eye'), t('ben.unhide')));
    } else {
      actsBox.replaceChildren(
        h('button.btn.block.us-hide', { type: 'button', dataset: { fid: 'us-hide' }, onclick: closeThen(ctx, dirty, () => api, () => hide()) }, icon('eyeOff'), t('ben.hide')),
        h('p.f-help', null, t('ben.hideHelp')));
    }
  }
  /** 日期框换了：选的是别的期就说一句是哪一期；金额框没动过的话换成那一期还剩的；「全部用完」看那一期还剩没剩 */
  function paintDate() {
    const d = dateIn.value;
    const s = statusOn(d);
    const other = isDay(d) && periodic(s) && periodic(st) && !!s.win && !!st.win && (s.win.start !== st.win.start || s.win.end !== st.win.end);
    dateNote.hidden = !other;
    dateNote.textContent = other ? t('ben.dateIn', { range: rangeText(/** @type {any} */ (s.win), lang, today) }) : '';
    const next = defaultAmount(s);
    if (amountIn.value.trim() === shownAmount) amountIn.value = next;
    shownAmount = next;
    useAllBtn.hidden = receipt || !known(st) || !(known(s) && s.left > 0);
  }
  function dateChanged() {
    showErr(rows.date, null);
    paintDate();
  }
  function draw() {
    name = benefitName(st.version, lang);
    // 还没开始的福利不能记（以后的日子记了也不在任何一期里）；结束了的能补记最后几期
    const can = !receipt && st.state !== 'notYet';
    form.hidden = !can;
    addBtn.hidden = !can;
    // 日期框没动过：跟着换成新的默认（今天过了零点、福利刚结束）
    const day = baseDay(st);
    if (dateIn.value === shownDay) dateIn.value = day;
    shownDay = day;
    drawHead(); drawLists(); drawAbout(); drawActs();
    paintDate();
  }
  /** 焦点给 data-fid 是 fid 的那个（找不到 → false） @param {string} fid */
  function focusFid(fid) {
    const el = body.querySelector(`[data-fid="${fid}"]`);
    if (el) el.focus({ preventScroll: true });
    return !!el;
  }

  // ---------- 改数据 ----------
  /** 记一笔；all：全部用完（金额 = 日期所在那一期还剩的） @param {boolean} all */
  function add(all) {
    if (!open || receipt) return;
    if (!find()) { refresh(); return; }
    const date = dateIn.value;
    const amount = all ? statusOn(date).left : amountIn.value;
    showErr(rows.amount, null);
    showErr(rows.date, null);
    let err = validateUse({ amount, date });
    // 那天没有这个福利（还没开始、已经结束、早于开卡）：不记，免得记成一笔哪一期都不算的
    if (!err && !usableOn(cur.card, cur.def, date)) err = priorOn(cur.def, date) ? 'ben.err.prior' : 'ben.err.range';
    if (err) {
      const row = err === 'ben.err.amount' ? rows.amount : rows.date;
      // 金额和张数共用 core 的 ben.err.amount：按张数的换成说张数的那句
      showErr(row, err === 'ben.err.amount' && isCount ? 'ben.err.amountCount' : err);
      row.control.focus();
      return;
    }
    const n = typeof amount === 'number' ? amount : /** @type {number} */ (readMoney(amount));
    const before = seen;
    const rec = ctx.mutate(s => addUse(s, { card: cardId, benefit: key, date, amount, note: noteIn.value.trim() }, Date.now()),
      { undoLabel: t('ben.added', { name, amount: amountText(n, unit) }) });
    if (!rec) { refresh(); return; }
    // 记好了：表单回到默认（今天、还剩的、没有备注），面板不关，上面的数和下面的几笔已经跟着变了
    if (seen === before) changed();
    dateIn.value = shownDay = baseDay(st);
    noteIn.value = '';
    amountIn.value = shownAmount = defaultAmount(statusOn(shownDay));
    paintDate();
    // 全部用完以后「全部用完」没了：焦点给「记一笔」
    if (useAllBtn.hidden && document.activeElement === useAllBtn) addBtn.focus();
  }
  /** @param {any} u @param {string} date @param {string} amt @param {string} nextFid 删掉以后焦点给谁 */
  function removeOne(u, date, amt, nextFid) {
    const before = seen;
    ctx.mutate(s => removeUse(s, u.id, Date.now()), { undoLabel: t('ben.removed', { date, amount: amt }) });
    if (seen === before) changed();
    // 这一行没了：焦点给下一笔（没有就上一笔）的 ✕，一笔都没了给那一期（这一期的给「记一笔」）
    focusFid(nextFid) || addBtn.focus({ preventScroll: true });
  }
  function hide() {
    ctx.mutate(s => setHidden(s, cardId, key, true, Date.now()), { undoLabel: t('ben.hidden', { name }) });
  }
  function unhide() {
    const before = seen;
    ctx.mutate(s => setHidden(s, cardId, key, false, Date.now()), { undoLabel: t('ben.unhidden', { name }) });
    if (seen === before) changed();
    focusFid('us-hide');
  }
  async function dropExtra() {
    const ok = await ctx.confirm({ title: t('ben.removeExtraQ', { name }), message: t('ben.removeExtraMsg'), confirmLabel: t('common.delete'), danger: true });
    if (!ok || !open) return;
    closeSheet();
    ctx.mutate(s => removeExtra(s, cardId, key, Date.now()), { undoLabel: t('ben.extraRemoved', { name }) });
  }

  // ---------- 面板、跟着数据变 ----------
  let open = true, seen = 0;
  /** @type {(() => void) | null} */
  let off = null;
  /** @type {any} */
  let relisten = 0;
  function listen() {
    if (off) off();
    off = typeof ctx.on === 'function' ? ctx.on('change', () => { seen++; changed(); }) : null;
  }
  function stop() {
    open = false;
    clearTimeout(relisten);
    if (off) off();
    off = null;
  }
  function changed() {
    if (!open) return;
    refresh();
    // 打开面板的页面没有 onChange 的话，数据一变 app 整页重画它（app.js 的 rerender → cleanupView），挂在那个页面的 ctx 上的订阅跟着被取消，
    // 面板却还开着：等页面重画完（排在 app 的微任务后面）再挂一次。先取消旧的，不会挂两份
    clearTimeout(relisten);
    relisten = setTimeout(() => { if (open) listen(); }, 0);
  }
  function refresh() {
    if (!open) return;
    const next = find();
    if (!next) { closeSheet(); ctx.toast(t(goneKey())); return; }
    cur = next;
    today = todayOf();
    st = benefitStatus(ctx.state, cur.card, cur.def, today);
    // 焦点在要重画的那几块里（✕、「不追踪」、正在改的那一笔）：重画完放回同一个 data-fid
    const a = document.activeElement, fid = a && a.dataset && body.contains(a) ? a.dataset.fid : null;
    draw();
    s.setTitle(name);
    if (fid && !body.contains(document.activeElement)) focusFid(fid);
  }
  /** 自己关（记过、不追踪、删了、卡没了）：马上停止跟着数据变，不等 <dialog> 的 close 事件 */
  function closeSheet() {
    if (!open) return;
    stop();
    s.close();
  }
  const api = { close: closeSheet, refresh };

  draw();
  const s = ctx.sheet(body, {
    title: name, cls: 'us-sheet',
    foot: [useAllBtn, addBtn],
    beforeClose: discardGuard(ctx, dirty, () => api),
    onClose: () => { stop(); if (onClose) onClose(); },
  });
  listen();
  // 焦点给「记一笔」：最常见的是按默认的金额直接记；不给金额框，iPhone 一打开就弹键盘、挡住面板
  if (!addBtn.hidden) addBtn.focus(); else histToggle.focus();
  return api;
}
