// 设置 → 积分估值（#/settings/values；README「设置」）：每种积分每点大概值几美分，「用哪张卡」按它排（core/earn.js 的 cppOf / setCpp，存在同步的设置 cpp.<积分>）。
// 推入的页面（ui/dom.js 的 pushFrame）。一种积分一行：名字、默认值（输入框的占位字）、改过的显示改过的数和「恢复默认」。
// 你在用的卡攒的积分放在前面一组（「你的卡在用的」），别的在「其他」；返现不列（每点就是 1¢，core 也不让改）。
// 一个框写完（离开输入框、回车）就存，不用找「保存」（和 PickNest 的饮食目标一样）：留空 = 恢复默认；写错的（读不出来、不大于 0、超过 10）标在那一行下面、不存。
// 自己管更新（返回 onChange）：别的设备同步来的估值只改没在打字的那几行；在用的卡变了（多了一种积分）就把那一行挪到上面那组，同一个输入框挪过去，打了一半的字、焦点都不丢。
// 切到后台时（flush）正在打的那一格先存上。
import { h, pushFrame } from '../ui/dom.js';
import { t } from '../i18n.js';
import { onEnter } from '../ui/form.js';
import { cppDefault, cppOf, setCpp } from '../core/earn.js';
import { openCards } from '../core/cards.js';
import { product, text } from '../core/catalog.js';
import { readNumber, fmtNum } from '../core/money.js';
import { PROGRAMS } from '../data/catalog.js';

/** 每点最多写几美分：再大多半是把美元当成了美分 */
const MAX_CPP = 10;
/** 能改的积分（返现不能改），照资料库的顺序：能转点的银行积分在前，然后是酒店、航空 */
const KEYS = Object.keys(PROGRAMS).filter(k => PROGRAMS[k].unit !== 'cash');

/** 输入框的字 → 每点几美分（两位小数）；空的 → null（恢复默认）；不对 → NaN @param {string} raw */
function readCpp(raw) {
  if (!raw.trim()) return null;
  const n = readNumber(raw, { min: 0, max: MAX_CPP });
  const v = n == null ? NaN : Math.round(n * 100) / 100;
  return v > 0 ? v : NaN;
}

export function valuesPage(main, params, ctx) {
  const lang = ctx.lang();
  const page = pushFrame(main, ctx, t('val.title'), { cls: 'vals' });
  /** 用户改过的（和默认不一样） @param {string} key */
  const custom = key => cppOf(ctx.state, key) !== cppDefault(key);
  const cents = (/** @type {number | null} */ c) => (c == null ? '' : fmtNum(c) + '¢');
  /** 你在用的卡攒的是哪几种积分 */
  const usedNow = () => new Set(openCards(ctx.state).map(c => product(c.product)).filter(Boolean).map(p => p.program));

  /** @type {Map<string, { li: any, input: any, sub: any, reset: any, err: any }>} */
  const rows = new Map();
  for (const key of KEYS) {
    const id = 'val-' + key;
    const name = text(PROGRAMS[key].name, lang);
    const input = h('input.val-in#' + id, { type: 'text', inputmode: 'decimal', autocomplete: 'off', enterkeyhint: 'done', placeholder: fmtNum(cppDefault(key)),
      'aria-label': t('val.inLabel', { name }), 'aria-describedby': id + '-sub', dataset: { fid: id },
      onkeydown: onEnter(() => input.blur()), onchange: () => commit(key), oninput: () => showErr(key, false) });
    const sub = h('span.val-sub#' + id + '-sub');
    const reset = h('button.link-btn.val-reset', { type: 'button', 'aria-label': t('val.resetName', { name }), dataset: { fid: id + '-reset' }, onclick: () => resetOne(key) }, t('val.reset'));
    const err = h('p.f-err.val-err', { role: 'alert', hidden: true });
    const li = h('li.group-row.val-row', null,
      h('div.val-main', null, h('label.val-name', { for: id }, name), h('div.val-meta', null, sub, reset)),
      h('div.val-field', null, input, h('span.val-unit', { 'aria-hidden': 'true' }, '¢')),
      err);
    rows.set(key, { li, input, sub, reset, err });
  }

  const mineH = h('h2.group-h', null, t('val.mine')), otherH = h('h2.group-h', null, t('val.other'));
  const mineList = h('ul.group.val-list'), otherList = h('ul.group.val-list');
  const mineSec = h('section.set-sec', null, mineH, mineList), otherSec = h('section.set-sec', null, otherH, otherList);
  // 读屏：存好了说一声（看得见的反馈是那一行变成「已改」、多了「恢复默认」）
  const status = h('p.sr-only', { role: 'status' });
  page.append(h('p.val-lead', null, t('val.lead')), mineSec, otherSec, status, h('p.group-foot.val-foot', null, t('val.foot')));

  let used = usedNow();
  /** 把每一行放进它该在的那组（在用的卡变了时再调：挪的是同一个元素，挪完焦点放回去） */
  function group() {
    const a = document.activeElement;
    for (const key of KEYS) (used.has(key) ? mineList : otherList).appendChild(rows.get(key).li);
    const mine = KEYS.some(k => used.has(k));
    mineSec.hidden = !mine;
    otherSec.hidden = KEYS.every(k => used.has(k));
    otherH.hidden = !mine;                   // 没有「你的卡在用的」那组时，「其他」两个字是多余的
    if (a && a !== document.activeElement && typeof a.focus === 'function' && main.contains(a)) a.focus({ preventScroll: true });
  }

  /** 一行的样子；force：连正在打字的框也写成存下来的样子（刚存完的那个） @param {string} key @param {boolean} [force] */
  function paintRow(key, force = false) {
    const r = rows.get(key), mine = custom(key);
    r.sub.textContent = t(mine ? 'val.custom' : 'val.default', { c: cents(cppDefault(key)) });
    r.reset.hidden = !mine;
    r.li.classList.toggle('custom', mine);
    // 正在打的字不冲掉；写错了还没改的也留着（不然错误提示还在，字却变回去了）
    if (force || (document.activeElement !== r.input && r.err.hidden)) r.input.value = mine ? fmtNum(cppOf(ctx.state, key)) : '';
  }
  /** @param {string} key @param {boolean} on */
  function showErr(key, on) {
    const r = rows.get(key);
    r.err.textContent = on ? t('val.err') : '';
    r.err.hidden = !on;
    if (on) r.input.setAttribute('aria-invalid', 'true'); else r.input.removeAttribute('aria-invalid');
  }

  /** @param {string} key */
  function commit(key) {
    const r = rows.get(key);
    const v = readCpp(r.input.value);
    if (Number.isNaN(v)) { showErr(key, true); return; }
    showErr(key, false);
    const changed = ctx.mutate(s => setCpp(s, key, v, Date.now()));
    paintRow(key, true);
    if (changed) {
      const name = text(PROGRAMS[key].name, lang);
      status.textContent = custom(key) ? t('val.saved', { name, c: cents(cppOf(ctx.state, key)) }) : t('val.resetDone', { name, c: cents(cppDefault(key)) });
    }
  }
  /** 「恢复默认」：能撤销（改过的数可能是好好算过的）；按钮藏起来了，焦点给这一行的输入框 @param {string} key */
  function resetOne(key) {
    const r = rows.get(key), name = text(PROGRAMS[key].name, lang);
    showErr(key, false);
    ctx.mutate(s => setCpp(s, key, null, Date.now()), { undoLabel: t('val.resetDone', { name, c: cents(cppDefault(key)) }) });
    paintRow(key, true);
    r.input.focus({ preventScroll: true });
  }

  group();
  for (const key of KEYS) paintRow(key);
  return {
    onChange() {
      const next = usedNow();
      if (next.size !== used.size || [...next].some(k => !used.has(k))) { used = next; group(); }
      for (const key of KEYS) paintRow(key);
    },
    // 切到后台之前（app 调）：正在打的那一格还没离开输入框，先存上，不然 App 被系统关掉就丢了
    flush() {
      for (const [key, r] of rows) if (r.input === document.activeElement) commit(key);
    },
  };
}
