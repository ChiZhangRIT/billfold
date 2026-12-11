// 设置 → 积分估值（views/values.js）在假 DOM 里（真的 state.js，只用内存）：你的卡在用的积分在前、别的在「其他」、返现不列；
// 占位字是默认值、改过的显示改过的数和「恢复默认」；写完（离开输入框、回车）就存，留空 = 默认，写成默认值也算恢复默认；
// 写错的标在那一行下面、不存；「恢复默认」能撤销、焦点给输入框；别的设备同步来的只改没在打字的那几行；在用的卡多了一种积分就把那一行挪上去。
// 资料库换成编的（demoCatalog）；积分的名字、默认值从 PROGRAMS 读（不写死真实资料的数）。全是编的数据
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import * as state from '../src/core/state.js';
import { useCatalog, text as pick } from '../src/core/catalog.js';
import { cppOf, cppDefault, setCpp } from '../src/core/earn.js';
import { fmtNum } from '../src/core/money.js';
import { PROGRAMS } from '../src/data/catalog.js';
import { setLang, t } from '../src/i18n.js';
import { valuesPage } from '../src/views/values.js';
import { Element, all, find, installDom } from './helpers/dom.mjs';
import { demoCatalog, demoState } from './fixtures/demo.mjs';

useCatalog(demoCatalog);
after(() => { useCatalog(); setLang('zh-Hans'); });

const cls = (el, c) => (el.className || el.attrs.class || '').split(' ').includes(c);
const byCls = (root, c) => find(root, el => cls(el, c));
const allCls = (root, c) => all(root, el => cls(el, c));
const text = el => (el ? el.textContent : null);
const settle = async () => { for (let i = 0; i < 5; i++) await new Promise(r => queueMicrotask(r)); };
const S = () => state.getState();
const nameOf = key => pick(PROGRAMS[key].name, 'zh-Hans');
const defOf = key => fmtNum(cppDefault(key)) + '¢';
/** 演示数据在用的卡攒的积分（照资料库积分的顺序：Freedom Flex、Ink：ur；Marriott Brilliant：marriott；World of Hyatt：hyatt；Aeroplan：aeroplan；Active Cash：wf；Blue Cash Everyday、Double Cash、Quicksilver 是返现） */
const MINE = ['ur', 'marriott', 'hyatt', 'aeroplan', 'wf'];
const PT = Object.keys(PROGRAMS).filter(k => PROGRAMS[k].unit !== 'cash');

/** 假 ctx（照 app.js）：数据变了在微任务里调页面的 onChange；带 undoLabel 的修改记下来（真的 App 弹「撤销」） */
function setup({ lang = 'zh-Hans' } = {}) {
  const dom = installDom();
  setLang(lang);
  state.load({ storage: null });
  state.mergeIn(demoState());                    // 演示数据里万豪改过：0.45
  const env = { ...dom, undos: [], backs: [], handle: null };
  const ctx = env.ctx = {
    t, lang: () => lang, get state() { return S(); }, get local() { return state.getLocal(); },
    mutate: (fn, o) => { const r = state.mutate(fn, o); if (o && o.undoLabel) env.undos.push(o.undoLabel); return r; },
    back: (p) => env.backs.push(p), backLabel: (f) => f,
  };
  const off = state.subscribe(() => queueMicrotask(() => { if (env.handle && env.handle.onChange) env.handle.onChange(); }));
  env.main = new Element('section');
  env.handle = valuesPage(env.main, { name: 'settings', sub: 'values' }, ctx);
  env.row = key => env.main.querySelector('#val-' + key).parent.parent;
  env.input = key => env.main.querySelector('#val-' + key);
  env.done = () => { off(); dom.restore(); };
  return env;
}
const lists = main => allCls(main, 'val-list').map(ul => ul.children.map(li => li.querySelector('input').id.slice(4)));
const errOf = row => { const e = byCls(row, 'val-err'); return e.hidden ? null : text(e); };
const type = async (input, value, ev = 'change') => { input.focus(); input.value = value; await input.fire('input'); if (ev) await input.fire(ev); };

test('推入的页面（返回回设置）；你的卡在用的积分在前、别的在「其他」，照资料库的顺序；返现不列', () => {
  const env = setup();
  try {
    const nav = env.main.children[0];
    assert.equal(text(nav.querySelector('h1')), '积分估值');
    byCls(nav, 'back').fire('click');
    assert.deepEqual(env.backs, ['/settings']);
    const secs = allCls(env.main, 'set-sec');
    assert.deepEqual(secs.map(s => [text(s.querySelector('h2')), !!s.hidden]), [['你的卡在用的', false], ['其他', false]]);
    assert.deepEqual(lists(env.main), [MINE, PT.filter(k => !MINE.includes(k))]);
    for (const k of Object.keys(PROGRAMS)) if (PROGRAMS[k].unit === 'cash') assert.equal(env.main.querySelector('#val-' + k), null, k + ' 是返现，不列');
    assert.equal(text(byCls(env.main, 'val-lead')), t('val.lead'));
    assert.equal(text(byCls(env.main, 'val-foot')), t('val.foot'));
  } finally { env.done(); }
});

test('每一行：名字（label）、占位字是默认值、改过的显示改过的数和「恢复默认」；读屏念名字和默认值', () => {
  const env = setup();
  try {
    const ur = env.input('ur'), marriott = env.input('marriott');
    assert.deepEqual([ur.value, ur.attrs.placeholder, ur.attrs.inputmode], ['', fmtNum(cppDefault('ur')), 'decimal']);
    assert.equal(ur.attrs['aria-label'], nameOf('ur') + '：每点几美分');
    assert.equal(text(env.row('ur').querySelector('label')), nameOf('ur'));
    assert.equal(env.row('ur').querySelector('label').attrs.for, 'val-ur');
    assert.equal(ur.attrs['aria-describedby'], 'val-ur-sub');
    assert.equal(text(env.main.querySelector('#val-ur-sub')), '默认 ' + defOf('ur'));
    assert.ok(byCls(env.row('ur'), 'val-reset').hidden, '没改过：没有「恢复默认」');
    assert.deepEqual([marriott.value, cls(env.row('marriott'), 'custom')], ['0.45', true]);
    assert.equal(text(env.main.querySelector('#val-marriott-sub')), '已改 · 默认 ' + defOf('marriott'));
    assert.equal(byCls(env.row('marriott'), 'val-reset').hidden, false);
  } finally { env.done(); }
});

test('写完就存（change：离开输入框）；回车 = 离开输入框；读屏说「已保存」；写成默认值、留空都是恢复默认', async () => {
  const env = setup();
  try {
    const ur = env.input('ur');
    await type(ur, ' 1.8 ');
    assert.equal(cppOf(S(), 'ur'), 1.8);
    assert.equal(S().settings['cpp.ur'], 1.8);
    assert.deepEqual([ur.value, cls(env.row('ur'), 'custom'), byCls(env.row('ur'), 'val-reset').hidden], ['1.8', true, false]);
    const status = find(env.main, el => el.attrs.role === 'status');
    assert.ok(cls(status, 'sr-only'));
    assert.equal(text(status), `已保存：${nameOf('ur')}每点 1.8¢`);
    // 回车：离开输入框（浏览器接着发 change）
    ur.focus();
    for (const fn of ur.events.keydown) fn({ key: 'Enter', preventDefault() {} });
    assert.notEqual(env.doc.activeElement, ur);
    // 写成默认值：存成「没改过」（资料库以后调了默认值也跟着变）
    await type(ur, fmtNum(cppDefault('ur')));
    assert.equal(S().settings['cpp.ur'], null);
    assert.deepEqual([ur.value, cls(env.row('ur'), 'custom')], ['', false]);
    assert.equal(text(status), `${nameOf('ur')}已恢复默认（每点 ${defOf('ur')}）`);
    // 留空：恢复默认
    await type(env.input('marriott'), '');
    assert.equal(cppOf(S(), 'marriott'), cppDefault('marriott'));
    assert.deepEqual([env.input('marriott').value, byCls(env.row('marriott'), 'val-reset').hidden], ['', true]);
    // 小数多的：四舍五入到两位
    await type(env.input('mr'), '1.234');
    assert.deepEqual([cppOf(S(), 'mr'), env.input('mr').value], [1.23, '1.23']);
    assert.deepEqual(env.undos, [], '改数不弹「撤销」');
  } finally { env.done(); }
});

test('写错的（读不出来、0、负数、超过 10、四舍五入成 0）：那一行下面说怎么写、标 aria-invalid、不存；再打字错误提示就收起来', async () => {
  const env = setup();
  try {
    const ur = env.input('ur');
    for (const bad of ['abc', '0', '-1', '10.5', '1.2.3', '0.001', '1¢5']) {
      await type(ur, bad);
      assert.equal(errOf(env.row('ur')), t('val.err'), bad);
      assert.equal(ur.attrs['aria-invalid'], 'true', bad);
      assert.equal(S().settings['cpp.ur'], undefined, bad + ' 不存');
      assert.equal(ur.value, bad, '写的字留着，好改');
    }
    await type(ur, '2', null);
    assert.deepEqual([errOf(env.row('ur')), ur.attrs['aria-invalid']], [null, undefined], '打字时收起错误提示');
    await ur.fire('change');
    assert.equal(cppOf(S(), 'ur'), 2);
    await type(ur, '10');
    assert.equal(cppOf(S(), 'ur'), 10, '10 也行');
  } finally { env.done(); }
});

test('「恢复默认」：存成默认、按钮收起、焦点给输入框；能撤销', async () => {
  const env = setup();
  try {
    byCls(env.row('marriott'), 'val-reset').fire('click');
    assert.equal(S().settings['cpp.marriott'], null);
    assert.deepEqual([env.input('marriott').value, cls(env.row('marriott'), 'custom'), byCls(env.row('marriott'), 'val-reset').hidden], ['', false, true]);
    assert.equal(env.doc.activeElement, env.input('marriott'));
    assert.deepEqual(env.undos, [`${nameOf('marriott')}已恢复默认（每点 ${defOf('marriott')}）`]);
    env.input('ur').focus();
    state.undo();
    await settle();
    assert.equal(cppOf(S(), 'marriott'), 0.45);
    assert.deepEqual([env.input('marriott').value, byCls(env.row('marriott'), 'val-reset').hidden], ['0.45', false], '撤销以后就地改回来');
  } finally { env.done(); }
});

test('别的设备同步来的估值：只改没在打字的那几行；写错还没改的那一行也不动', async () => {
  const env = setup();
  try {
    const mr = env.input('mr'), ty = env.input('ty');
    await type(mr, '1.3', null);                             // 正在打字
    await type(ty, 'x');                                     // 写错了，还没改
    env.input('ur').focus();
    mr.focus();
    state.mutate(s => { setCpp(s, 'mr', 1.2, Date.now()); setCpp(s, 'ty', 1.1, Date.now()); setCpp(s, 'bilt', 1.8, Date.now()); });
    await settle();
    assert.equal(mr.value, '1.3', '正在打的字不冲掉');
    assert.equal(ty.value, 'x');
    assert.equal(errOf(env.row('ty')), t('val.err'));
    assert.equal(env.input('bilt').value, '1.8');
    assert.ok(cls(env.row('mr'), 'custom'), '「已改」照样更新');
    assert.equal(text(env.main.querySelector('#val-mr-sub')), '已改 · 默认 ' + defOf('mr'));
  } finally { env.done(); }
});

test('在用的卡多了一种积分：那一行挪到「你的卡在用的」（同一个输入框，打了一半的字和焦点都在）；都不在用了只剩一组、不写「其他」', async () => {
  const env = setup();
  try {
    const delta = env.input('delta');
    await type(delta, '1.7', null);
    state.mutate(s => { s.data.cards.c_demo_deltaplat = { ...s.data.cards.c_demo_deltaplat, status: 'active', closeDate: '' }; });   // Delta Platinum 重新在用
    await settle();
    assert.deepEqual(lists(env.main)[0], ['ur', 'marriott', 'hyatt', 'delta', 'aeroplan', 'wf']);
    assert.equal(env.input('delta'), delta);
    assert.equal(delta.value, '1.7');
    assert.equal(env.doc.activeElement, delta);
    state.mutate(s => { for (const c of Object.values(s.data.cards)) if (!c.deleted) s.data.cards[c.id] = { ...c, status: 'closed' }; });
    await settle();
    const secs = allCls(env.main, 'set-sec');
    assert.deepEqual(secs.map(s => !!s.hidden), [true, false]);
    assert.equal(secs[1].querySelector('h2').hidden, true, '只有一组：「其他」两个字不要');
    assert.deepEqual(lists(env.main)[1], PT);
  } finally { env.done(); }
});

test('切到后台（flush）：正在打的那一格先存上；没在打字的不动', async () => {
  const env = setup();
  try {
    env.handle.flush();
    assert.equal(S().settings['cpp.ur'], undefined, '没有在打字的：什么也不存');
    await type(env.input('ur'), '1.9', null);
    env.handle.flush();
    assert.equal(cppOf(S(), 'ur'), 1.9);
    await type(env.input('mr'), 'abc', null);
    env.handle.flush();
    assert.equal(errOf(env.row('mr')), t('val.err'), '写错的照样标出来、不存');
  } finally { env.done(); }
});

test('英文、繁体', () => {
  let env = setup({ lang: 'en' });
  try {
    assert.equal(text(env.main.children[0].querySelector('h1')), 'Point values');
    assert.deepEqual(allCls(env.main, 'set-sec').map(s => text(s.querySelector('h2'))), ['Used by your cards', 'Other programs']);
    assert.equal(text(byCls(env.row('marriott'), 'val-reset')), 'Reset');
    assert.equal(text(env.main.querySelector('#val-marriott-sub')), 'Custom · default ' + defOf('marriott'));
  } finally { env.done(); }
  env = setup({ lang: 'zh-Hant-TW' });
  try {
    assert.equal(text(env.main.children[0].querySelector('h1')), '點數估值');
    assert.equal(text(byCls(env.row('marriott'), 'val-reset')), '恢復預設');
    assert.equal(text(env.row('ur').querySelector('label')), pick(PROGRAMS.ur.name, 'zh-Hant-TW'));
  } finally { env.done(); }
});

test('「恢复默认」按钮带积分名（读屏、按 Tab 时听到的不是一模一样的「恢复默认」）；三种语言', () => {
  for (const [lang, want] of [['zh-Hans', n => n + '恢复默认'], ['zh-Hant-TW', n => n + '恢復預設'], ['en', n => 'Reset ' + n]]) {
    const env = setup({ lang });
    try {
      const labels = allCls(env.main, 'val-reset').map(b => b.attrs['aria-label']);
      assert.ok(labels.length && labels.every(Boolean), lang);
      assert.equal(new Set(labels).size, labels.length, `${lang}：每个按钮说的不一样`);
      assert.equal(byCls(env.row('marriott'), 'val-reset').attrs['aria-label'], want(pick(PROGRAMS.marriott.name, lang)));
    } finally { env.done(); }
  }
});
