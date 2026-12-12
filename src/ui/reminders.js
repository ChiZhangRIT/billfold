// 提醒（卡、账户都有）：编辑页里的一组（remindersField：每一条要做的事、日期、做完了、删掉；下面「添加提醒」），
// 详情页里只读的一列（remindersView：卡片页、账户页共用——没做完的按日子排在前，做完的划掉，今天和过了日子的琥珀色）。
// 存的样子是 [{ key, date, text, done }]（docs/DATA_MODEL.md「Reminder」）：新加的 key 是 r_ + 随机（store.js 的 newId），整理和检查在 core/cards.js
// （cleanReminders、remindersError：写了字没写日期的保存时报错，全空的一行保存时扔掉），这里只管画和改。
// 每一行的顺序（读屏、Tab 的顺序和看到的一样）：要做的事 → 日期 → 做完了 → 删除；窄屏时要做的事一整行，日期、做完了、删除在下面一行。
import { h, icon } from './dom.js';
import { t } from '../i18n.js';
import { newId } from '../core/store.js';
import { isObj, str, safeKey } from '../core/util.js';
import { isDay, fmtDate, diffDays, cmpDay } from '../core/days.js';

/**
 * 提醒的数组整理成编辑、显示用的样子（记录上的、草稿里读出来的）：不是对象的扔掉；key 坏了、重了的给一个新的；
 * 不认识的字段不带（保存时 core 的 cleanReminders 按 key 从原来那一条上找回来）
 * @param {unknown} list @returns {{ key: string, date: string, text: string, done: boolean }[]}
 */
export function fixReminders(list) {
  const seen = new Set();
  return (Array.isArray(list) ? list : []).filter(isObj).map(r => {
    let key = safeKey(r.key) && !seen.has(r.key) ? r.key : '';
    while (!key || seen.has(key)) key = newId('r_');
    seen.add(key);
    return { key, date: str(r.date), text: str(r.text), done: r.done === true };
  });
}

/** 保存时会报错的一条：写了字或者日期，日期又不是合法的日子（和 core/cards.js 的 remindersError 同一个规则） @param {{ date: string, text: string }} r */
const needsDate = r => !!(r.text.trim() || r.date.trim()) && !isDay(r.date.trim());

/**
 * 编辑页里的提醒：返回一个元素（div.rem-field），改了任何一处就 onChange(新的数组)。
 * 元素上另外有：check() 标出写了字没写日期的那几条（日期框 aria-invalid），返回第一个要改的日期框（没有 → null），保存前用；
 * toast 给了（ctx.toast）的话，删掉写过东西的一条时给 10 秒「撤销」，放回原来的位置
 * @param {unknown} list @param {(list: { key: string, date: string, text: string, done: boolean }[]) => void} onChange
 * @param {{ toast?: ((msg: string, opts?: any) => any) | null, labelledBy?: string }} [opts]
 */
export function remindersField(list, onChange, { toast = null, labelledBy = '' } = {}) {
  const items = fixReminders(list);
  const bad = new Set();                // 保存时查出来要写日期的（key），改了那一条就去掉
  const ul = h('ul.rem-rows');
  const addBtn = h('button.btn.rem-add', { type: 'button', dataset: { fid: 'rem-add' }, onclick: () => add() }, icon('plus'), t('edit.rem.add'));
  const root = h('div.rem-field', { role: 'group', 'aria-labelledby': labelledBy || null }, ul, addBtn);
  const emit = () => onChange(items.map(r => ({ ...r })));
  const find = (fid) => root.querySelector(`[data-fid="${fid}"]`);

  function draw() {
    ul.hidden = !items.length;
    ul.replaceChildren(...items.map((r, i) => row(r, i + 1)));
  }
  function row(r, n) {
    const text = h('input.rem-text' + (r.done ? '.done' : ''), { type: 'text', value: r.text, placeholder: t('edit.rem.text'), 'aria-label': t('edit.rem.textN', { n }),
      maxlength: 200, autocomplete: 'off', enterkeyhint: 'next', dataset: { fid: 'rem-text-' + r.key },
      oninput: () => { r.text = text.value; unmark(); emit(); } });
    // 日期框：iOS 的日期轮盘有时只发 change、有时也发 input，两个都听（同一个值写两遍没关系）。
    // 存的不是 YYYY-MM-DD（导入的旧写法）时先用文字框：日期框放不进去，会显示成空的
    const onDate = () => { if (r.date === date.value) return; r.date = date.value; unmark(); emit(); };
    const date = h('input.rem-date', { type: r.date.trim() && !isDay(r.date.trim()) ? 'text' : 'date', value: r.date, 'aria-label': t('edit.rem.dateN', { n }), 'aria-invalid': bad.has(r.key) ? 'true' : null,
      dataset: { fid: 'rem-date-' + r.key }, oninput: onDate, onchange: onDate });
    const box = h('input', { type: 'checkbox', checked: r.done, 'aria-label': t('edit.rem.doneN', { n }), dataset: { fid: 'rem-done-' + r.key },
      onchange: () => { r.done = box.checked; text.classList.toggle('done', r.done); emit(); } });
    const del = h('button.icon-btn.rem-del', { type: 'button', 'aria-label': t('edit.rem.del', { n }), dataset: { fid: 'rem-del-' + r.key }, onclick: () => remove(r) }, icon('x'));
    function unmark() { if (bad.delete(r.key)) date.removeAttribute('aria-invalid'); }
    // 「做完了」的字在 label 里（点字也能勾），读屏念的是 aria-label：第几条做完了
    return h('li.rem-row', { dataset: { key: r.key } }, text, date, h('label.rem-done', null, box, h('span', { 'aria-hidden': 'true' }, t('edit.rem.done'))), del);
  }
  function add() {
    const r = { key: newId('r_'), date: '', text: '', done: false };
    items.push(r);
    draw();
    emit();
    const el = find('rem-text-' + r.key);
    if (el) el.focus();
  }
  function remove(r) {
    const i = items.indexOf(r);
    if (i < 0) return;
    items.splice(i, 1);
    bad.delete(r.key);
    draw();
    emit();
    // 焦点给顶上来的那一条的删除（删的是最后一条就给上一条，都没了给「添加提醒」）
    const next = items[Math.min(i, items.length - 1)];
    const el = next ? find('rem-del-' + next.key) : addBtn;
    if (el) el.focus();
    if (toast && (r.text.trim() || r.date.trim())) {
      toast(t('edit.rem.removed'), { ms: 10000, action: { label: t('common.undo'), run: () => {
        if (items.some(x => x.key === r.key) || !root.isConnected) return;
        items.splice(Math.min(i, items.length), 0, r);
        draw();
        emit();
        const back = find('rem-del-' + r.key);
        if (back) back.focus({ preventScroll: true });
      } } });
    }
  }
  /** 标出要写日期的那几条，返回第一个日期框（保存前；没有要改的 → null） */
  root.check = () => {
    bad.clear();
    for (const r of items) if (needsDate(r)) bad.add(r.key);
    for (const r of items) {
      const el = find('rem-date-' + r.key);
      if (!el) continue;
      if (bad.has(r.key)) el.setAttribute('aria-invalid', 'true'); else el.removeAttribute('aria-invalid');
    }
    const first = items.find(r => bad.has(r.key));
    return first ? find('rem-date-' + first.key) : null;
  };
  draw();
  return root;
}

/**
 * 详情页里只读的提醒（ul.group.rem-view；卡片页、账户页都用它）：没做完的按日子排在前面，做完的排在后面、划掉；
 * 今天的写「今天」、过了日子还没做的写「过了 N 天」，两种都琥珀色（due；过了的另有 late），以后的写「还有 N 天」（颜色只是辅助，字本身说清楚）。
 * 今年的日期不写年；字是空的用日期当标题。全是空的 → null（调用的地方 filter(Boolean)）。label：列表的 aria-label（这一节的名字）
 * @param {unknown} list @param {{ lang?: string, today?: string, label?: string }} [opts]
 */
export function remindersView(list, { lang = 'zh-Hans', today = '', label = '' } = {}) {
  const items = fixReminders(list).filter(r => r.text.trim() || r.date.trim())
    .sort((a, b) => Number(a.done) - Number(b.done) || cmpDay(a.date, b.date));
  if (!items.length) return null;
  const year = String(today).slice(0, 4);
  return h('ul.group.rem-view', { 'aria-label': label || null }, items.map(r => {
    const day = r.date.trim();
    const days = isDay(day) && isDay(today) ? diffDays(today, day) : null;
    const late = !r.done && days != null && days < 0, due = !r.done && days != null && days <= 0;
    const when = isDay(day) ? fmtDate(day, lang, { year: day.slice(0, 4) !== year }) : day;
    const rel = r.done || days == null ? '' : late ? t('edit.rem.late', { n: -days }) : days === 0 ? t('edit.rem.today') : t('edit.rem.in', { n: days });
    return h('li.group-row.rem-item' + (r.done ? '.done' : '') + (due ? '.due' : '') + (late ? '.late' : ''), null,
      icon(r.done ? 'check' : 'bell', { cls: 'rem-ic' }),
      h('span.rem-main', null,
        h('span.rem-txt', null, r.text.trim() || when),
        r.text.trim() && when ? h('span.rem-when.num', null, when) : null,
        r.done ? h('span.sr-only', null, t('edit.rem.doneSr')) : null),
      rel ? h('span.rem-rel.num', null, rel) : null);
  }));
}
