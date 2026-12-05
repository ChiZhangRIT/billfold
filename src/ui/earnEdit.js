// 卡片页「怎么攒点」里改东西的三个面板（views/card.js 打开）：
//   openPickSheet：每期自己填的类别（轮换的、自选的）——这一期是哪几类（只能选资料库写着能选的、最多 n 个）、激活了没有（要激活的才有），「清掉」；
//   openCapSheet：上限这一期花了多少（自己看账单记的，App 不会跟着消费算）、「上限用完了」；账单年度这种 App 算不出起止的，还要照账单填这一期的第一天、最后一天；
//   openRuleSheet：没连资料库的卡自己写一条攒点规则（每美元几倍 / 返现百分之几、哪些消费、备注），「删除这条」。
// 改数据一律走 ctx.mutate（提示条能撤销）；改了没存的关面板先问「放弃没保存的修改？」。卡没了、规则没了就不打开（返回 null）。
import { h } from './dom.js';
import { t, listJoin } from '../i18n.js';
import { field, showErr, onEnter, discardGuard } from './form.js';
import { liveCard } from '../core/cards.js';
import { rulesOf, programOf, pickOn, setPick, capOf, setCapUse, validateCapUse, suggestPeriod, validateEarnRule, saveEarnRule, PICK_ACTIVE } from '../core/earn.js';
import { CATEGORIES, program } from '../core/catalog.js';
import { fmtUsd, fmtNum } from '../core/money.js';
import { rangeText } from './usageSheet.js';

/**
 * 一组类别的小按钮（多选；aria-pressed 是选中的）：max 选满了别的按不了（max 是 1 的：点别的就换成别的）。
 * also：发卡行一个选项含好几类的，按钮上写出来（「加油（含电动车充电）」）
 * @param {string[]} keys @param {string[]} start @param {number} max @param {() => void} onChange @param {Readonly<Record<string, readonly string[]>>} [also]
 */
function catChips(keys, start, max, onChange, also = {}) {
  let sel = start.filter(k => keys.includes(k));
  const label = (/** @type {string} */ k) => t('cat.' + k) + (also[k] && also[k].length ? t('earn.alsoTail', { more: listJoin(also[k].map(x => t('cat.' + x))) }) : '');
  const btns = keys.map(k => h('button.chip', { type: 'button', dataset: { fid: 'ec-' + k, cat: k }, onclick: () => {
    if (sel.includes(k)) sel = sel.filter(x => x !== k);
    else if (max === 1) sel = [k];
    else if (sel.length < max) sel = [...sel, k];
    paint();
    onChange();
  } }, label(k)));
  function paint() {
    for (const b of btns) {
      const on = sel.includes(b.dataset.cat);
      b.setAttribute('aria-pressed', String(on));
      // 选满了：别的先按不了（读屏念「不可用」），去掉一个再选
      if (!on && max > 1 && sel.length >= max) b.setAttribute('disabled', ''); else b.removeAttribute('disabled');
    }
  }
  paint();
  const el = h('div.chips.ee-cats', { role: 'group' }, btns);
  return { el, get: () => sel.slice(), first: btns[0] };
}

/**
 * 每期自己填的类别
 * @param {any} ctx @param {string} cardId @param {string} ruleKey @param {{ today: string, onClose?: () => void }} o
 */
export function openPickSheet(ctx, cardId, ruleKey, { today, onClose }) {
  const card = liveCard(ctx.state, cardId);
  const rule = card ? rulesOf(card).find(r => r.key === ruleKey && r.pick) : null;
  if (!card || !rule || !rule.pick) return null;
  const lang = ctx.lang();
  const now = pickOn(card, rule, today);
  const startCats = now.pick ? now.pick.cats : [], startActive = now.pick ? now.pick.active : 'pending';
  const n = rule.pick.n || 3;
  const keys = rule.pick.from ? [...rule.pick.from] : CATEGORIES.map(c => c.key).filter(k => k !== 'other' && k !== 'portal');
  let active = startActive;
  const chips = catChips(keys, startCats, n, () => showErr(catsRow, null), rule.pick.also || {});
  const catsRow = field(t('earn.pickTitle'), chips.el, { help: rule.pick.keep ? t('earn.pickHelpKeep', { n }) : t('earn.pickHelp', { n, range: now.win ? rangeText(now.win, lang, today) : '' }) });
  /** @type {any[]} */
  let segBtns = [];
  const actRow = rule.pick.activate ? field(t('earn.pickActive'), h('div.seg.ee-seg', { role: 'group' }, segBtns = PICK_ACTIVE.map(v => h('button', { type: 'button', dataset: { fid: 'ea-' + v, v },
    onclick: () => { active = v; paintSeg(); } }, t('earn.active.' + v))))) : null;
  function paintSeg() { for (const b of segBtns) { const on = b.dataset.v === active; b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); } }
  paintSeg();
  const same = (/** @type {string[]} */ a, /** @type {string[]} */ b) => a.length === b.length && a.every((x, i) => x === b[i]);
  const dirty = () => !same(chips.get(), startCats) || (!!rule.pick && !!rule.pick.activate && active !== startActive);
  /** @type {any} */
  let sh = null;
  /** @param {string[]} cats */
  function save(cats) {
    sh.close();
    ctx.mutate(s => setPick(s, cardId, ruleKey, { cats, active }, today, Date.now()), { undoLabel: t(cats.length ? 'earn.pickSaved' : 'earn.pickCleared') });
  }
  sh = ctx.sheet(h('div.form.cd-form', null, catsRow, actRow), {
    title: t('earn.pickTitle'), cls: 'cd-sheet',
    foot: [
      now.pick ? h('button.btn.danger', { type: 'button', dataset: { fid: 'ep-clear' }, onclick: () => save([]) }, t('earn.pickClear')) : null,
      h('button.btn', { type: 'button', onclick: () => sh.close() }, t('common.cancel')),
      h('button.btn.primary', { type: 'button', dataset: { fid: 'ep-save' }, onclick: () => save(chips.get()) }, t('common.save')),
    ].filter(Boolean),
    beforeClose: discardGuard(ctx, dirty, () => sh),
    onClose,
  });
  chips.first.focus();
  return sh;
}

/**
 * 上限这一期花了多少
 * @param {any} ctx @param {string} cardId @param {string} key 上限的键（几条共用的 limit.key，不然是规则的 key） @param {{ today: string, onClose?: () => void }} o
 */
export function openCapSheet(ctx, cardId, key, { today, onClose }) {
  const card = liveCard(ctx.state, cardId);
  const rule = card ? rulesOf(card).find(r => r.limit && ((r.limit.key || r.key) === key)) : null;
  const cap = card && rule ? capOf(card, rule, today) : null;
  // 算得出的期（月、季、年、卡年）要有这一期；账单年度这种要用户填起止的，没有这一期（待确认）也能打开：就是来填的
  if (!card || !rule || !rule.limit || !cap || (!cap.win && !cap.userPeriod)) return null;
  const start = cap.spent != null ? String(cap.spent) : '';
  // 勾没勾照存着的（自己点的「用完了」）：记的花费到了上限算出来的用完不算勾了，存的时候也不替它勾
  const startFull = cap.marked;
  const input = h('input.cd-spent-in', { type: 'text', inputmode: 'decimal', value: start, placeholder: '$0', autocomplete: 'off', enterkeyhint: 'done', dataset: { fid: 'ec-spent' } });
  const row = field(t('earn.capSpent'), input, { help: t('earn.capHelp', { usd: fmtUsd(rule.limit.usd, { cents: false }), per: t('earn.per.' + rule.limit.per) }) });
  const box = h('input', { type: 'checkbox', checked: startFull, dataset: { fid: 'ec-full' } });
  const fullRow = h('div.f-row.ed-check-row', null, h('label.ed-check', null, box, h('span', null, t('earn.capFull'))));
  // 账单年度：这一期的第一天、最后一天照账单填。有这一期就是它；上一期过去了按它一年一年接着推到包括今天的那一期当建议（写明是推的，要照账单核对）；从没填过的空着
  /** @type {{ start: any, end: any, rows: Record<string, any>, s0: string, e0: string } | null} */
  let period = null;
  if (cap.userPeriod) {
    const sug = !cap.win ? suggestPeriod(cap.last, today) : null;
    const s0 = cap.win ? cap.win.start : '', e0 = cap.win ? cap.win.end : '';
    const ps = h('input.f-in.us-date', { type: 'date', value: s0 || (sug ? sug.start : ''), min: '1900-01-01', max: '2999-12-31', dataset: { fid: 'ec-start' } });
    const pe = h('input.f-in.us-date', { type: 'date', value: e0 || (sug ? sug.end : ''), min: '1900-01-01', max: '2999-12-31', dataset: { fid: 'ec-end' } });
    const prows = {
      start: field(t('earn.capStart'), ps, { help: sug ? t('earn.capSuggest') : t('earn.capPeriodHelp') }),
      end: field(t('earn.capEnd'), pe),
    };
    for (const [k, el] of [['start', ps], ['end', pe]]) { el.addEventListener('input', () => showErr(prows[k], null)); el.addEventListener('change', () => showErr(prows[k], null)); }
    // 建议的起止也算「改过」：存了才算数，关面板时问一句
    period = { start: ps, end: pe, rows: prows, s0, e0 };
  }
  const dirty = () => input.value.trim() !== start || !!box.checked !== startFull || (!!period && (period.start.value !== period.s0 || period.end.value !== period.e0));
  /** @type {any} */
  let sh = null;
  function save() {
    const v = input.value.trim();
    const inp = { spent: v, full: !!box.checked, ...(period ? { start: period.start.value, end: period.end.value } : {}) };
    // 先在这里查一遍（core 也查）：写错了标在那一格下面，面板不关
    const err = validateCapUse(/** @type {any} */ (rule), inp, today);
    showErr(row, null);
    if (period) { showErr(period.rows.start, null); showErr(period.rows.end, null); }
    if (err) {
      const target = err === 'earn.capErr' || !period ? row : err === 'earn.err.capStart' || err === 'earn.err.capNow' ? period.rows.start : period.rows.end;
      showErr(target, err);
      target.control.focus();
      return;
    }
    const ok = ctx.mutate(s => setCapUse(s, cardId, key, inp, today, Date.now()), { undoLabel: t('earn.capSaved') });
    if (!ok) { showErr(row, 'earn.capErr'); input.focus(); return; }
    sh.close();
  }
  input.addEventListener('keydown', onEnter(save));
  input.addEventListener('input', () => showErr(row, null));
  sh = ctx.sheet(h('div.form.cd-form', null, period ? [period.rows.start, period.rows.end] : null, row, fullRow), {
    title: t('earn.capTitle'), cls: 'cd-sheet',
    foot: [h('button.btn', { type: 'button', onclick: () => sh.close() }, t('common.cancel')), h('button.btn.primary', { type: 'button', dataset: { fid: 'ec-save' }, onclick: save }, t('common.save'))],
    beforeClose: discardGuard(ctx, dirty, () => sh),
    onClose,
  });
  (period && !period.start.value ? period.start : input).focus();
  return sh;
}

/**
 * 没连资料库的卡自己写的一条攒点规则：key 是 null = 加一条
 * @param {any} ctx @param {string} cardId @param {string | null} key @param {{ onClose?: () => void, onAdded?: (key: string) => void }} o
 */
export function openRuleSheet(ctx, cardId, key, { onClose, onAdded } = {}) {
  const card = liveCard(ctx.state, cardId);
  const rec = card && key ? (card.earn || []).find(x => x.key === key) : null;
  if (!card || card.product || (key && !rec)) return null;
  const prog = program(programOf(card));
  const pct = !!prog && prog.unit === 'cash';
  const startRate = rec && rec.rate != null ? fmtNum(rec.rate) : '', startNote = rec ? String(rec.note || '') : '';
  const startCats = rec ? rec.cats.slice() : [];
  const rate = h('input', { type: 'text', inputmode: 'decimal', value: startRate, placeholder: pct ? '3' : '2', autocomplete: 'off', dataset: { fid: 'er-rate' } });
  const rows = {
    rate: field(t(pct ? 'earn.ratePct' : 'earn.rate'), rate, { help: t('earn.rateHelp') }),
    cats: /** @type {any} */ (null),
    note: /** @type {any} */ (null),
  };
  const chips = catChips(CATEGORIES.map(c => c.key), startCats, CATEGORIES.length, () => showErr(rows.cats, null));
  rows.cats = field(t('earn.ruleCats'), chips.el);
  const note = h('input', { type: 'text', value: startNote, maxlength: 200, placeholder: t('earn.ruleNotePh'), autocomplete: 'off', dataset: { fid: 'er-note' } });
  rows.note = field(t('earn.ruleNote'), note);
  rate.addEventListener('input', () => showErr(rows.rate, null));
  for (const el of [rate, note]) el.addEventListener('keydown', onEnter(() => save()));
  const dirty = () => rate.value.trim() !== startRate || note.value.trim() !== startNote || chips.get().join() !== startCats.join();
  /** @type {any} */
  let sh = null;
  function save() {
    const input = { rate: rate.value.trim(), cats: chips.get(), note: note.value };
    const err = validateEarnRule(input);
    showErr(rows.rate, null); showErr(rows.cats, null);
    if (err) {
      const row = err === 'earn.err.cats' ? rows.cats : rows.rate;
      showErr(row, err);
      (err === 'earn.err.cats' ? chips.first : rate).focus();
      return;
    }
    sh.close();
    const saved = ctx.mutate(s => saveEarnRule(s, cardId, key, input, Date.now()), { undoLabel: t(key ? 'earn.ruleSaved' : 'earn.ruleAdded') });
    if (!key && saved && onAdded) onAdded(saved.earn[saved.earn.length - 1].key);
  }
  function remove() {
    sh.close();
    ctx.mutate(s => saveEarnRule(s, cardId, key, null, Date.now()), { undoLabel: t('earn.ruleRemoved') });
  }
  sh = ctx.sheet(h('div.form.cd-form', null, rows.rate, rows.cats, rows.note), {
    title: t(key ? 'earn.ruleTitle' : 'earn.addRule'), cls: 'cd-sheet',
    foot: [
      key ? h('button.btn.danger', { type: 'button', dataset: { fid: 'er-del' }, onclick: remove }, t('earn.ruleRemove')) : null,
      h('button.btn', { type: 'button', onclick: () => sh.close() }, t('common.cancel')),
      h('button.btn.primary', { type: 'button', dataset: { fid: 'er-save' }, onclick: save }, t(key ? 'common.save' : 'card.xAdd')),
    ].filter(Boolean),
    beforeClose: discardGuard(ctx, dirty, () => sh),
    onClose,
  });
  rate.focus();
  return sh;
}
