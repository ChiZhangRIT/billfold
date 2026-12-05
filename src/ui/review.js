// 复核、导入原文共用的几样（卡片页、账户页、复核页都用）：
//   srcSec(src, { open, onToggle })   「Notion 原文」：导入时那一行每一列原来写的字（一个字都不改，换行照样换行），默认收着
//   termsEl(terms, offer)              奖励的「条件原文」（拆出了消费多少、几个月以内以后照样留着，方便核对；和奖励写得一样就不重复）
//   hintRow(ctx, item, opts)           笔记里的一条建议：引出那一句，「采用：已到账（2026年8月14日）」「忽略」
//   paidActs(ctx, opts)                到账没有的三个选择：已到账 / 还没到账 / 不知道（旧版推断的、到账没有不知道的、过了截止的用）
// 改数据都经过 core/review.js（resolvePaid、acceptHint、dismissHint），10 秒内能撤销。用户写的字（笔记、原文）只用 textContent。
import { h, icon } from './dom.js';
import { t } from '../i18n.js';
import { resolvePaid, acceptHint, dismissHint } from '../core/review.js';
import { fmtDate, isDay } from '../core/days.js';
import { fmtUsd } from '../core/money.js';
import { isObj } from '../core/util.js';

/**
 * 导入的原文（Notion 那一行）：标题一行能点开 / 收起（open、onToggle 由页面管：重画时还开着），里面是「列名：原来写的字」，空的列不列
 * @param {any} src @param {{ open?: boolean, onToggle?: () => void, lang?: string }} [opts]
 */
export function srcSec(src, { open = false, onToggle = () => {} } = {}) {
  if (!isObj(src) || !isObj(src.row)) return null;
  const rows = Object.entries(src.row).filter(([, v]) => String(v || '').trim());
  if (!rows.length) return null;
  const title = src.from === 'notion' ? t('src.notionH') : t('src.otherH');
  return h('section.sec.src-sec', { id: 'sec-src' },
    h('button.sec-toggle', { type: 'button', 'aria-expanded': String(open), dataset: { fid: 'src-toggle' }, onclick: () => onToggle() },
      icon('chev', { cls: 'sec-chev' }), h('span', null, title)),
    open ? h('div.src-card', null,
      h('dl.facts.src-facts', null, rows.map(([k, v]) => h('div.fact', null, h('dt', null, k), h('dd.src-v', null, String(v))))),
      h('p.small.muted.src-foot', null, t('src.foot', { file: String(src.file || '').replace(/\s+[0-9a-f]{32}(?=(?:_all)?\.csv$)/i, ''), line: src.line || '?' }))) : null);
}

/** 奖励条件的原文：空的、和奖励那一句一样的不画 @param {unknown} terms @param {unknown} [offer] */
export function termsEl(terms, offer = '') {
  const s = String(terms || '');
  if (!s.trim() || s.trim() === String(offer || '').trim()) return null;
  return h('p.cd-terms', null, h('span.cd-terms-k', null, t('src.terms')), h('span.cd-terms-v', null, s));
}

/** 一条建议采用以后是什么：「已到账（2026年8月14日）」「已花 $6,000」「截止 2027年1月27日」「达标后 45 天内到账」 @param {any} hint @param {string} lang */
function hintWhat(hint, lang) {
  if (hint.field === 'paid') return isDay(hint.got) ? t('rev.hint.paidOn', { date: fmtDate(hint.got, lang) }) : t('rev.hint.paid');
  if (hint.field === 'spent') return t('rev.hint.spent', { amount: fmtUsd(hint.value) });
  if (hint.field === 'by') return t('rev.hint.by', { date: fmtDate(hint.value, lang) });
  if (hint.field === 'payDays') return t('rev.hint.payDays', { n: hint.value });
  return t('rev.hint.change');
}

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
    ? h('a.btn.small', { href: '#/' + (item.col === 'cards' ? 'c/' : 'a/') + encodeURIComponent(item.id) + '/edit', dataset: { fid: fid + '-edit' },
      onclick: (e) => { e.preventDefault(); ctx.navigate('/' + (item.col === 'cards' ? 'c/' : 'a/') + encodeURIComponent(item.id) + '/edit'); } }, t('rev.hint.toEdit'))
    : h('button.btn.small.primary', { type: 'button', dataset: { fid: fid + '-use' },
      onclick: () => { ctx.mutate(s => acceptHint(s, item.col, item.id, hint, today(), Date.now()), { undoLabel: t('rev.hint.used', { what }) }); onDone(fid); } },
      t('rev.hint.use', { what }));
  const skip = h('button.btn.small', { type: 'button', dataset: { fid: fid + '-skip' },
    onclick: () => { ctx.mutate(s => dismissHint(s, item.col, item.id, hint.id, Date.now()), { undoLabel: t('rev.hint.skipped') }); onDone(fid); } }, t('rev.hint.skip'));
  return h('li.rv-item.rv-hint', null,
    showName ? h('p.rv-name', null, item.name || t(item.col === 'cards' ? 'card.untitled' : 'acct.untitled')) : null,
    h('p.rv-label', null, hint.field === 'change' ? t('rev.hint.changeQ') : t('rev.hint.q')),
    h('blockquote.rv-quote', null, hint.text),
    h('div.rv-acts', null, use, skip));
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
