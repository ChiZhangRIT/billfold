// 复核共用的几样（卡片页、账户页、复核页都用）：
//   hintRow(ctx, item, opts)           笔记里的一条建议：引出那一句，「采用：已到账（2026年8月14日）」「编辑笔记」「忽略」
//   legacyReqRow(ctx, item, opts)      以前的条件原文里有、「要求」里没有的：引出那几句，「补进要求」（要求是空的才有）「去编辑」「不用了」
//   paidActs(ctx, opts)                到账没有的三个选择：已到账 / 还没到账 / 不知道（旧版推断的、到账没有不知道的、过了截止的用）
//   editPath(item, focus)              那张卡 / 那个账户的编辑页，打开时焦点给哪一格（notes 策略与笔记、req 要求）
// 改数据都经过 core/review.js（resolvePaid、acceptHint、dismissHint、acceptLegacyReq），10 秒内能撤销。用户写的字（笔记、要求）只用 textContent。
import { h, icon } from './dom.js';
import { t } from '../i18n.js';
import { resolvePaid, acceptHint, dismissHint, acceptLegacyReq } from '../core/review.js';
import { reqBody } from '../core/util.js';
import { fmtDate, isDay } from '../core/days.js';
import { fmtUsd } from '../core/money.js';

/** 一条建议采用以后是什么：「已到账（2026年8月14日）」「已花 $6,000」「截止 2027年1月27日」「达标后 45 天内到账」 @param {any} hint @param {string} lang */
function hintWhat(hint, lang) {
  if (hint.field === 'paid') return isDay(hint.got) ? t('rev.hint.paidOn', { date: fmtDate(hint.got, lang) }) : t('rev.hint.paid');
  if (hint.field === 'spent') return t('rev.hint.spent', { amount: fmtUsd(hint.value) });
  if (hint.field === 'by') return t('rev.hint.by', { date: fmtDate(hint.value, lang) });
  if (hint.field === 'payDays') return t('rev.hint.payDays', { n: hint.value });
  return t('rev.hint.change');
}

/** 编辑页的地址；focus 给了的话打开时焦点给那一格（?focus=notes / req） @param {{ col: string, id: string }} item @param {string} [focus] */
export const editPath = (item, focus = '') => '/' + (item.col === 'cards' ? 'c/' : 'a/') + encodeURIComponent(item.id) + '/edit' + (focus ? '?focus=' + focus : '');
/** 去编辑页的链接按钮 @param {any} ctx @param {any} item @param {string} focus @param {string} fid @param {string} label */
const editBtn = (ctx, item, focus, fid, label) => h('a.btn.small', { href: '#' + editPath(item, focus), dataset: { fid },
  onclick: (/** @type {any} */ e) => { e.preventDefault(); ctx.navigate(editPath(item, focus)); } }, label);

/**
 * 笔记里的一条建议（item 是 core/review.js 的 ReviewItem，kind 'hint'）：上面引出笔记里那一句，下面「采用：…」「忽略」。
 * 「以前换过卡」只是提醒：采用不了，给「去编辑」和「忽略」。onDone(fid) 点完以后（页面放焦点）
 * @param {any} ctx @param {any} item @param {{ lang: string, today: () => string, onDone?: (fid: string) => void, showName?: boolean }} opts
 */
export function hintRow(ctx, item, { lang, today, onDone = () => {}, showName = false }) {
  const hint = item.hint;
  const fid = 'hint-' + item.id + '-' + hint.id.replace(/[^\w-]/g, '_');
  const what = hintWhat(hint, lang);
  const use = hint.field === 'change'
    ? editBtn(ctx, item, '', fid + '-edit', t('rev.hint.toEdit'))
    : h('button.btn.small.primary', { type: 'button', dataset: { fid: fid + '-use' },
      onclick: () => { ctx.mutate(s => acceptHint(s, item.col, item.id, hint, today(), Date.now()), { undoLabel: t('rev.hint.used', { what }) }); onDone(fid); } },
      t('rev.hint.use', { what }));
  const skip = h('button.btn.small', { type: 'button', dataset: { fid: fid + '-skip' },
    onclick: () => { ctx.mutate(s => dismissHint(s, item.col, item.id, hint.id, Date.now()), { undoLabel: t('rev.hint.skipped') }); onDone(fid); } }, t('rev.hint.skip'));
  return h('li.rv-item.rv-hint', null,
    showName ? h('p.rv-name', null, item.name || t(item.col === 'cards' ? 'card.untitled' : 'acct.untitled')) : null,
    h('p.rv-label', null, hint.field === 'change' ? t('rev.hint.changeQ') : t('rev.hint.q')),
    h('blockquote.rv-quote', null, hint.text),
    // 「编辑笔记」：建议是从笔记里读出来的，笔记写错了、过时了就去改笔记（打开编辑页、焦点在「策略与笔记」）
    h('div.rv-acts', null, use, editBtn(ctx, item, 'notes', fid + '-notes', t('rev.hint.editNotes')), skip));
}

/**
 * 以前导入时存的条件原文里有、「要求」里没有的（item 是 kind 'req' 的 ReviewItem，item.req 是那几句）：一次性的复核。
 * 「补进要求」只在「要求」是空的时候有（写过的不盖掉）；「去编辑」打开编辑页、焦点在「要求」；「不用了」以后不再问
 * @param {any} ctx @param {any} item @param {{ current?: string, onDone?: (fid: string) => void, showName?: boolean }} opts current：现在的「要求」
 */
export function legacyReqRow(ctx, item, { current = '', onDone = () => {}, showName = false }) {
  const fid = 'rq-' + item.id;
  const use = reqBody(current) ? null : h('button.btn.small.primary', { type: 'button', dataset: { fid: fid + '-use' },
    onclick: () => { ctx.mutate(s => acceptLegacyReq(s, item.col, item.id, Date.now()), { undoLabel: t('rev.req.used') }); onDone(fid); } }, t('rev.req.use'));
  const skip = h('button.btn.small', { type: 'button', dataset: { fid: fid + '-skip' },
    onclick: () => { ctx.mutate(s => dismissHint(s, item.col, item.id, 'req', Date.now()), { undoLabel: t('rev.req.skipped') }); onDone(fid); } }, t('rev.req.skip'));
  return h('li.rv-item.rv-req', null,
    showName ? h('p.rv-name', null, item.name || t(item.col === 'cards' ? 'card.untitled' : 'acct.untitled')) : null,
    h('p.rv-label', null, t(reqBody(current) ? 'rev.req.qMore' : 'rev.req.q')),
    h('blockquote.rv-quote', null, item.req),
    h('div.rv-acts', null, use, editBtn(ctx, item, 'req', fid + '-edit', t('rev.req.edit')), skip));
}

/**
 * 到账没有的三个选择（当前的那个标出来）：已到账（不写日期：老的奖励不知道哪天到的，以后在编辑里能补）/ 还没到账 / 不知道。
 * 旧版推断的（guess）第一句说清楚是推断的。点了 onDone(fid)
 * @param {any} ctx @param {{ col: 'cards' | 'accounts', id: string, current: string, guess?: boolean, today: () => string, onDone?: (fid: string) => void, prefix?: string }} o
 */
export function paidActs(ctx, { col, id, current, guess = false, today, onDone = () => {}, prefix = 'paid' }) {
  const opts = /** @type {const} */ ([['yes', 'paid.yes'], ['no', 'paid.no'], ['', 'paid.unknown']]);
  return h('div.rv-paid', null,
    guess ? h('p.small.rv-guess', null, t('paid.guessed')) : null,
    h('div.rv-acts', { role: 'group', 'aria-label': t('paid.q') }, opts.map(([v, key]) => {
      const on = !guess && current === v;
      return h('button.btn.small' + (v === 'yes' ? '.primary' : ''), { type: 'button', 'aria-pressed': String(on), dataset: { fid: prefix + '-' + (v || 'unknown') },
        onclick: () => {
          ctx.mutate(s => resolvePaid(s, col, id, v, '', Date.now()), { undoLabel: t('paid.set.' + (v || 'unknown')) });
          onDone(prefix + '-' + (v || 'unknown'));
        } }, t(key));
    })));
}
