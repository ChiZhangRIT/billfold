// 提醒（ui/reminders.js）在假 DOM 里：编辑的一组（改字、日期、做完了、加一条、删一条和撤销、check() 标出没写日期的）、
// 只读的一列（排序、做完的划掉、过了日子的、今年不写年）、fixReminders 整理。全是编的数据
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { remindersField, remindersView, fixReminders } from '../src/ui/reminders.js';
import { setLang, t } from '../src/i18n.js';
import { all, find, installDom } from './helpers/dom.mjs';

const cls = (el, c) => (el.className || el.attrs.class || '').split(' ').includes(c);
const byCls = (root, c) => find(root, el => cls(el, c));
const allCls = (root, c) => all(root, el => cls(el, c));
const fid = (root, f) => root.querySelector(`[data-fid="${f}"]`);
const type = async (el, text) => { el.focus(); el.value = text; await el.fire('input'); };
const LIST = [
  { key: 'r_a', date: '2026-12-28', text: '打电话问挽留', done: false },
  { key: 'r_b', date: '2026-11-01', text: '换自动扣款的卡', done: true, snooze: 3 },
];

function setup(lang = 'zh-Hans') {
  const dom = installDom();
  setLang(lang);
  return { ...dom, done: () => dom.restore() };
}

test('编辑：每条要做的事、日期、做完了、删除；改了就 onChange(新的数组)（不改传进来的）；做完的那条划掉', async () => {
  const env = setup();
  try {
    const got = [];
    const src = structuredClone(LIST);
    const el = remindersField(src, (list) => got.push(list));
    const rows = allCls(el, 'rem-row');
    assert.equal(rows.length, 2);
    assert.deepEqual(rows.map(r => r.dataset.key), ['r_a', 'r_b']);
    assert.deepEqual([fid(el, 'rem-text-r_a').value, fid(el, 'rem-date-r_a').value, !!fid(el, 'rem-done-r_a').checked], ['打电话问挽留', '2026-12-28', false]);   // h() 不写 checked: false（浏览器里默认就是没勾）
    assert.deepEqual([fid(el, 'rem-text-r_a').attrs['aria-label'], fid(el, 'rem-date-r_a').attrs['aria-label'], fid(el, 'rem-done-r_a').attrs['aria-label'], fid(el, 'rem-del-r_a').attrs['aria-label']],
      ['第 1 条提醒：要做的事', '第 1 条提醒：日期', '第 1 条提醒做完了', '删除第 1 条提醒']);
    assert.ok(cls(fid(el, 'rem-text-r_b'), 'done'), '做完的划掉');
    assert.deepEqual(rows[0].children.map(c => c.tag), ['input', 'input', 'label', 'button'], '顺序：要做的事 → 日期 → 做完了 → 删除（读屏、Tab 和看到的一样）');
    await type(fid(el, 'rem-text-r_a'), '打电话问挽留优惠');
    assert.deepEqual(got.at(-1).map(r => r.text), ['打电话问挽留优惠', '换自动扣款的卡']);
    const d = fid(el, 'rem-date-r_a');
    d.value = '2026-12-27';
    await d.fire('change');
    assert.equal(got.at(-1)[0].date, '2026-12-27');
    const n = got.length;
    await d.fire('input');
    assert.equal(got.length, n, '同一个日期 input、change 都来：只报一次');
    const box = fid(el, 'rem-done-r_a');
    box.checked = true;
    await box.fire('change');
    assert.equal(got.at(-1)[0].done, true);
    assert.ok(cls(fid(el, 'rem-text-r_a'), 'done'));
    assert.equal(src[0].text, '打电话问挽留', '传进来的数组不改');
    assert.equal(got.at(-1)[1].snooze, undefined, '不认识的字段不带（保存时 core 按 key 找回来）');
  } finally { env.done(); }
});

test('加一条（key 是 r_ + 随机，焦点给要做的事）、删一条（焦点给顶上来的那条；都删了给「添加提醒」）；写过东西的给 10 秒撤销，放回原来的位置', async () => {
  const env = setup();
  try {
    const got = [], toasts = [];
    const el = remindersField(structuredClone(LIST), (list) => got.push(list), { toast: (msg, o) => toasts.push({ msg, ...o }) });
    fid(el, 'rem-add').click();
    const keys = got.at(-1).map(r => r.key);
    assert.equal(keys.length, 3);
    assert.match(keys[2], /^r_[a-z0-9]+$/);
    assert.equal(document.activeElement, fid(el, 'rem-text-' + keys[2]));
    assert.deepEqual(got.at(-1)[2], { key: keys[2], date: '', text: '', done: false });
    // 删掉空的那条：不用撤销
    fid(el, 'rem-del-' + keys[2]).click();
    assert.equal(toasts.length, 0, '空的一条删掉不用撤销');
    assert.equal(document.activeElement, fid(el, 'rem-del-r_b'), '删的是最后一条：焦点给上一条');
    // 删第一条：给撤销
    fid(el, 'rem-del-r_a').click();
    assert.deepEqual(got.at(-1).map(r => r.key), ['r_b']);
    assert.equal(document.activeElement, fid(el, 'rem-del-r_b'), '焦点给顶上来的那一条');
    assert.deepEqual([toasts[0].msg, toasts[0].ms, toasts[0].action.label], ['已删除一条提醒', 10000, '撤销']);
    toasts[0].action.run();
    assert.deepEqual(got.at(-1).map(r => r.key), ['r_a', 'r_b'], '放回原来的位置');
    toasts[0].action.run();
    assert.equal(got.at(-1).length, 2, '再点一次不会多出一条');
    fid(el, 'rem-del-r_a').click();
    fid(el, 'rem-del-r_b').click();
    assert.equal(byCls(el, 'rem-rows').hidden, true);
    assert.equal(document.activeElement, fid(el, 'rem-add'), '都删了：焦点给「添加提醒」');
  } finally { env.done(); }
});

test('check()：写了字（或日期）但日期不对的那几条日期框标红，返回第一个；改了那一条就不标；全空的一条不算', async () => {
  const env = setup();
  try {
    const el = remindersField([{ key: 'r_1', date: '', text: '', done: false }, { key: 'r_2', date: '', text: '打电话', done: false },
      { key: 'r_3', date: '2026-02-30', text: '', done: false }, { key: 'r_4', date: '2026-12-01', text: '好的', done: false }], () => {});
    assert.equal(el.check(), fid(el, 'rem-date-r_2'));
    assert.deepEqual(['r_1', 'r_2', 'r_3', 'r_4'].map(k => fid(el, 'rem-date-' + k).attrs['aria-invalid']), [undefined, 'true', 'true', undefined]);
    const d = fid(el, 'rem-date-r_2');
    d.value = '2026-12-24';
    await d.fire('change');
    assert.equal(d.attrs['aria-invalid'], undefined, '写了日期：不标了');
    assert.equal(el.check(), fid(el, 'rem-date-r_3'));
    await type(fid(el, 'rem-text-r_3'), '');
    fid(el, 'rem-date-r_3').value = '';
    await fid(el, 'rem-date-r_3').fire('change');
    assert.equal(el.check(), null, '都改好了：没有要改的');
  } finally { env.done(); }
});

test('fixReminders：不是对象的扔掉，key 坏了、重了的给新的 r_ + 随机，字段整理成字和真假', () => {
  const env = setup();
  try {
    const out = fixReminders([null, 'x', { key: 'r_ok', date: '2026-12-01', text: '一', done: 'yes' }, { key: 'r_ok', text: '二' }, { key: 'bad key!', date: 5 }]);
    assert.equal(out.length, 3);
    assert.deepEqual(out[0], { key: 'r_ok', date: '2026-12-01', text: '一', done: false });
    assert.notEqual(out[1].key, 'r_ok');
    assert.match(out[1].key, /^r_/);
    assert.match(out[2].key, /^r_/);
    assert.deepEqual([out[1].text, out[1].date, out[2].date], ['二', '', '5']);
    assert.deepEqual(fixReminders('nope'), []);
  } finally { env.done(); }
});

test('只读的一列：没做完的按日子排在前、做完的在后（划掉、读屏念「已完成」）；今天的写「今天」、过了日子的写「过了 N 天」，两种都琥珀色（due，过了的另有 late）；今年的日期不写年', () => {
  const env = setup();
  try {
    const view = remindersView([
      { key: 'r_1', date: '2027-02-14', text: 'CD 到期', done: false },
      { key: 'r_2', date: '2026-11-28', text: '看一下利率', done: false },
      { key: 'r_3', date: '2026-06-01', text: '改转账日子', done: true },
      { key: 'r_4', date: '2026-12-03', text: '今天要做的', done: false },
      { key: 'r_5', date: '', text: '', done: false },
    ], { lang: 'zh-Hans', today: '2026-12-03' });
    const items = allCls(view, 'rem-item');
    assert.deepEqual(items.map(i => byCls(i, 'rem-txt').textContent), ['看一下利率', '今天要做的', 'CD 到期', '改转账日子'], '全空的不列');
    assert.deepEqual(items.map(i => byCls(i, 'rem-when').textContent), ['11月28日', '12月3日', '2027年2月14日', '6月1日']);
    assert.deepEqual(items.map(i => (byCls(i, 'rem-rel') || { textContent: '' }).textContent), ['过了 5 天', '今天', '还有 73 天', '']);
    assert.ok(cls(items[0], 'late') && cls(items[0], 'due'));
    assert.ok(!cls(items[1], 'late') && cls(items[1], 'due'), '今天的：不算过期，照样琥珀色');
    assert.ok(!cls(items[2], 'due'));
    assert.ok(cls(items[3], 'done') && !cls(items[3], 'due'));
    assert.equal(byCls(items[3], 'sr-only').textContent, '（已完成）');
    assert.equal(remindersView([], { today: '2026-12-03' }), null, '没有提醒：null');
    setLang('en');
    const en = remindersView([{ key: 'r_1', date: '2026-12-02', text: 'Call', done: false }], { lang: 'en', today: '2026-12-03' });
    assert.deepEqual([byCls(en, 'rem-when').textContent, byCls(en, 'rem-rel').textContent], ['Dec 2', '1 day ago']);
  } finally { env.done(); }
});
