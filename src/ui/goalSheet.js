// 消费达标：卡片页、福利页的一行用同一套字（goalText），点了打开同一个面板（openGoal）记这一期的合格消费累计、到账几次。
// 累计、到账都是用户记的：退货退款就把累计改小，到账照用户说的，不因为累计改小就减；不用消费、每年自动到账的（deposit）只勾到没到账。
// 条款没写累计从什么时候重新算的（open）多一个起点，写明按用户填的估算、不会自动清零（规则见 core/goals.js）。
import { h } from './dom.js';
import { t } from '../i18n.js';
import { field, showErr, onEnter, discardGuard } from './form.js';
import { rangeText, dayText } from './usageSheet.js';
import { liveCard } from '../core/cards.js';
import { goalDefs, goalStatus, validateGoal, setGoal } from '../core/goals.js';
import { text } from '../core/catalog.js';
import { fmtUsd, readMoney } from '../core/money.js';
import { isDay } from '../core/days.js';

/** @typedef {import('../core/goals.js').GoalStatus} GoalStatus */

/**
 * 一行要写的字：名字、右边（累计 / 门槛、已全部达标、本年度已到账……）、下面一行（按什么期、哪天结束）、下一个门槛、达标和到账、只算谁的消费、进度条
 * @param {GoalStatus} st @param {string} lang @param {string} today
 */
export function goalText(st, lang, today) {
  const g = st.goal, name = text(g.name, lang);
  const points = g.basis === 'loyaltyPoints';
  const usd = (/** @type {number} */ n) => points ? t('goal.lp', { n: n.toLocaleString(lang) }) : fmtUsd(n, { cents: false });
  let right = '', per = '', next = '', got = '', pending = false;
  /** @type {{ used: number, cap: number, label: string } | null} */
  let bar = null;
  if (g.deposit) {
    right = t(st.got > 0 ? 'goal.depositYes' : 'goal.depositNo');
    per = t('goal.per.deposit');
    pending = st.state === 'ok' && st.got < 1;
  } else {
    const spent = st.spent;
    if (st.state === 'ok') {
      right = spent == null ? t(points ? 'goal.noPoints' : 'goal.noSpent') : st.done ? t('goal.done') : Array.isArray(g.steps) ? t('goal.ratio', { spent: usd(spent), target: usd(/** @type {number} */ (st.next)) }) : t('goal.total', { spent: usd(spent) });
      if (st.next != null) {
        const reward = st.nextReward ? text(st.nextReward, lang) : '';
        next = reward ? t(points ? 'goal.nextPoints' : 'goal.next', { left: usd(Math.max(0, st.next - (spent || 0))), reward }) : '';
        // 每满多少给一次的：进度条只画到下一次（这一次已经攒了多少）；固定门槛的画到下一个门槛
        const base = Array.isArray(g.steps) ? 0 : st.earned * /** @type {number} */ (g.every);
        bar = { used: (spent || 0) - base, cap: st.next - base, label: t('goal.meter', { name, spent: usd(spent || 0), target: usd(st.next) }) };
      }
      if (st.earned > 0 || st.got > 0) got = t('goal.reachedGot', { n: st.earned, got: st.got });
      pending = st.pending > 0;
    }
    if (g.period === 'open') per = [t('goal.per.open'), st.win && isDay(st.win.start) ? t('goal.since', { date: dayText(st.win.start, lang, today) }) : ''].filter(Boolean).join(' · ');
    else if (st.win) per = t('goal.per.' + g.period, { date: dayText(st.win.end, lang, today) });
  }
  if (st.state === 'au') { right = ''; next = ''; got = ''; bar = null; }
  const why = st.state === 'au' ? t('goal.au') : st.state === 'notYet' ? t('goal.starts', { date: dayText(st.starts, lang, today) }) : st.state === 'needAnchor' ? t('ben.needAnchor') : '';
  const holder = points ? t('goal.holder.points') : g.holder ? t('goal.holder.' + g.holder) : '';
  return { name, right, per, next, got, pending, why, holder, bar, done: !!st.done };
}

/**
 * 打开记这一期的面板。卡不在了、这一项不在这张卡上或者现在记不了（AU、还没开始、缺开卡日期）→ 说一声，返回 null
 * @param {any} ctx @param {string} cardId @param {string} key @param {{ onClose?: (() => void) | null }} [opts] @returns {any}
 */
export function openGoal(ctx, cardId, key, { onClose = null } = {}) {
  const lang = ctx.lang(), today = ctx.today();
  const card = liveCard(ctx.state, cardId);
  const def = card ? goalDefs(card, today).find(d => d.goal.key === key) : null;
  const st = card && def ? goalStatus(card, def.goal, today, def.since) : null;
  if (!card || !st || st.state !== 'ok' || !st.win) { ctx.toast(t('goal.gone')); return null; }
  const g = st.goal, name = text(g.name, lang), points = g.basis === 'loyaltyPoints';
  /** @type {Record<string, any>} */
  const rows = {};
  /** @type {Record<string, any>} */
  const start0 = {};
  let box = null;
  if (g.deposit) {
    box = h('input', { type: 'checkbox', checked: st.got > 0, dataset: { fid: 'goal-got-box' } });
    rows.got = h('div.f-row.ed-check-row', null, h('label.ed-check', null, box, h('span', null, t('goal.depositLabel'))));
  } else {
    start0.spent = st.spent != null ? String(st.spent) : '';
    const spent = h('input.cd-spent-in', { type: 'text', inputmode: points ? 'numeric' : 'decimal', value: start0.spent, placeholder: points ? '0' : '$0', autocomplete: 'off', dataset: { fid: 'goal-spent' } });
    const open = g.period === 'open';
    rows.spent = field(t(points ? 'goal.pointsLabel' : 'goal.spentLabel'), spent, { help: points ? t('goal.pointsHelp', { range: rangeText(st.win, lang, today) }) : open ? t('goal.spentOpenHelp') : t('goal.spentHelp', { range: rangeText(st.win, lang, today) }) });
    if (open) {
      start0.start = st.win.start;
      const s = h('input.f-in.us-date', { type: 'date', value: start0.start, min: '1900-01-01', max: '2999-12-31', dataset: { fid: 'goal-start' } });
      rows.start = field(t('goal.startLabel'), s, { help: t('goal.startHelp') });
    }
    start0.got = String(st.got);
    const got = h('input', { type: 'text', inputmode: 'numeric', value: start0.got, autocomplete: 'off', dataset: { fid: 'goal-got' } });
    rows.got = field(t('goal.gotLabel'), got, { help: t('goal.gotHelp', { n: st.earned }) });
    for (const r of Object.values(rows)) {
      r.control.addEventListener('input', () => showErr(r, null));
      if (r.control.type !== 'date') r.control.addEventListener('keydown', onEnter(() => save()));
    }
  }
  const startBox = st.got > 0;
  const input = () => (g.deposit ? { got: box && box.checked ? Math.max(1, st.got) : 0 }
    : { spent: rows.spent.control.value.trim(), got: rows.got.control.value.trim() || '0', ...(rows.start ? { start: rows.start.control.value } : {}) });
  const dirty = () => (g.deposit ? !!(box && box.checked) !== startBox
    : rows.spent.control.value.trim() !== start0.spent || rows.got.control.value.trim() !== start0.got || (!!rows.start && rows.start.control.value !== start0.start));
  /** @type {any} */
  let sh = null;
  function save() {
    const p = input();
    for (const r of Object.values(rows)) if (r.err) showErr(r, null);
    // 金额照别处的写法读（$12,300、12300）；读不出来交给 core 报错
    if (!points && 'spent' in p && p.spent) { const n = readMoney(String(p.spent)); if (n != null) p.spent = n; }
    const err = validateGoal(p, g.basis);
    if (err) {
      const r = err === 'goal.err.spent' || err === 'goal.err.points' ? rows.spent : err === 'goal.err.start' ? rows.start : rows.got;
      showErr(r, err);
      r.control.focus();
      return;
    }
    const ok = ctx.mutate(s => setGoal(s, cardId, key, p, today, Date.now()), { undoLabel: t('goal.saved', { name }) });
    if (!ok) { ctx.toast(t('goal.gone')); }
    sh.close();
  }
  const note = text(g.note, lang).trim();
  sh = ctx.sheet(h('div.form.cd-form.goal-form', null,
    note ? h('p.goal-note', null, note) : null,
    points ? h('p.goal-note', null, t('goal.holder.points')) : g.holder ? h('p.goal-note', null, t('goal.holder.' + g.holder)) : null,
    ...Object.values(rows)), {
    title: name, cls: 'cd-sheet',
    foot: [h('button.btn', { type: 'button', onclick: () => sh.close() }, t('common.cancel')),
      h('button.btn.primary', { type: 'button', dataset: { fid: 'goal-save' }, onclick: save }, t('common.save'))],
    beforeClose: discardGuard(ctx, dirty, () => sh),
    onClose: () => { if (onClose) onClose(); },
  });
  const first = g.deposit ? box : rows.spent.control;
  if (first) first.focus();
  return sh;
}
