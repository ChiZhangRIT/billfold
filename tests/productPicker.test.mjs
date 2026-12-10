// 选卡面板（ui/productPicker.js）在假 DOM 里，用编的资料库（tests/fixtures/demo.mjs 的 demoCatalog，加了两个编的中文叫法）：
// 按发卡行分组、每行的字、现在选的打勾、「自己填」的位置；搜英文名、中文叫法（简繁都行）、发卡行，没搜到；输入法选字时不筛；
// ↑↓ 挑、回车选；点一行、点「自己填」、关掉面板各自返回什么。全是编的数据
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pickProduct } from '../src/ui/productPicker.js';
import { useCatalog, issuer } from '../src/core/catalog.js';
import { L } from '../src/data/l.js';
import { setLang, t } from '../src/i18n.js';
import { Element, all, find, installDom } from './helpers/dom.mjs';
import { demoCatalog } from './fixtures/demo.mjs';

const cls = (el, c) => (el.className || el.attrs.class || '').split(' ').includes(c);
const byCls = (root, c) => find(root, el => cls(el, c));
const allCls = (root, c) => all(root, el => cls(el, c));
const key = (el, k, extra = {}) => { for (const fn of el.events.keydown || []) fn({ key: k, target: el, preventDefault() {}, ...extra }); };
const fire = (el, ev, extra = {}) => { for (const fn of el.events[ev] || []) fn({ target: el, preventDefault() {}, ...extra }); };
// 编的中文叫法（真实资料里有 nick，这里只是测试用的写法）
const CATALOG = demoCatalog.map(p => p.id === 'chase-aeroplan' ? { ...p, nick: L('Aeroplan', '枫叶', '楓葉') }
  : p.id === 'amex-delta-platinum' ? { ...p, nick: L('Delta Plat', '达美白金', '達美白金') } : p);

function setup(lang = 'zh-Hans') {
  const dom = installDom();
  setLang(lang);
  useCatalog(CATALOG);
  const env = { ...dom, sheets: [] };
  env.ctx = {
    t, lang: () => lang,
    sheet(content, opts = {}) {
      const el = new Element('dialog');
      const api = { el, opts, open: true, title: opts.title,
        close() { if (!api.open) return; api.open = false; env.sheets = env.sheets.filter(x => x !== api); if (opts.onClose) opts.onClose(); } };
      el.append(typeof content === 'function' ? content(api) : content);
      env.sheets.push(api);
      return api;
    },
  };
  env.sheet = () => env.sheets.at(-1);
  env.search = () => byCls(env.sheet().el, 'pp-search');
  env.ids = () => allCls(env.sheet().el, 'pp-opt').map(el => el.dataset.id);
  env.type = (text) => { const i = env.search(); i.value = text; fire(i, 'input'); };
  env.done = () => { useCatalog(); dom.restore(); };
  return env;
}

test('打开：标题、搜索框（焦点在它上面）；「自己填」在最上面，下面按发卡行分组；每行短名、全名、年费；现在选的那张打勾', async () => {
  const env = setup();
  try {
    const p = pickProduct(env.ctx, { current: 'amex-delta-platinum' });
    const sh = env.sheet();
    assert.equal(sh.title, '选择资料库里的卡');
    assert.equal(document.activeElement, env.search(), '一打开就能搜');
    assert.equal(env.search().attrs.placeholder, '搜索：英文名、中文叫法、发卡行');
    assert.equal(env.search().attrs.role, 'combobox');
    assert.deepEqual(env.ids(), ['', ...CATALOG.map(c => c.id)], '「自己填」在最上面，然后是资料库的顺序');
    assert.deepEqual(allCls(sh.el, 'pp-sec-h').map(el => el.textContent), ['amex', 'chase', 'citi', 'wf', 'capone', 'boa'].map(k => issuer(k).name), '组名是发卡行的名字');
    const row = (id) => find(sh.el, el => cls(el, 'pp-opt') && el.dataset.id === id);
    assert.deepEqual(['pp-name', 'pp-full', 'pp-fee'].map(c => byCls(row('amex-delta-platinum'), c).textContent), ['Delta Platinum', 'Delta Platinum Card', '$325']);
    assert.equal(byCls(row('chase-freedom-flex'), 'pp-fee').textContent, '免年费');
    assert.equal(byCls(row(''), 'pp-name').textContent, '资料库里没有，自己填');
    assert.ok(byCls(row('amex-delta-platinum'), 'cface'), '卡面的小图（装饰）');
    assert.equal(byCls(row('amex-delta-platinum'), 'cface').attrs['aria-hidden'], 'true');
    assert.deepEqual(allCls(sh.el, 'pp-check').map(el => [el.parent.dataset.id, el.attrs['aria-label']]), [['amex-delta-platinum', '现在选的']]);
    assert.ok(all(sh.el, el => cls(el, 'pp-opt')).every(el => el.attrs.role === 'option'));
    row('chase-ink-preferred').click();
    assert.equal(await p, 'chase-ink-preferred', '点一行：选它');
    assert.equal(env.sheets.length, 0, '选了就关');
  } finally { env.done(); }
});

test('搜索：英文名（按词的开头）、中文叫法（简体、繁体）、发卡行；搜的时候「自己填」在结果后面；没搜到说一句，只剩「自己填」', async () => {
  const env = setup();
  try {
    const p = pickProduct(env.ctx, { current: null });
    env.type('aero');
    assert.deepEqual(env.ids(), ['chase-aeroplan', '']);
    env.type('枫叶');
    assert.deepEqual(env.ids(), ['chase-aeroplan', ''], '中文叫法');
    env.type('楓葉');
    assert.deepEqual(env.ids(), ['chase-aeroplan', ''], '繁体也认');
    env.type('白金');
    assert.deepEqual(env.ids(), ['amex-delta-platinum', '']);
    env.type('chase');
    assert.deepEqual(env.ids(), ['chase-aeroplan', 'chase-freedom-flex', 'chase-ink-preferred', 'chase-hyatt', ''], '发卡行');
    assert.deepEqual(allCls(env.sheet().el, 'pp-sec-h').map(el => el.textContent), ['Chase']);
    assert.equal(byCls(env.sheet().el, 'pp-empty').hidden, true);
    env.type('zzz');
    assert.deepEqual(env.ids(), ['']);
    const empty = byCls(env.sheet().el, 'pp-empty');
    assert.deepEqual([empty.hidden, empty.textContent], [false, '没找到「zzz」']);
    env.type('');
    assert.equal(env.ids().length, CATALOG.length + 1, '清空：全部');
    assert.equal(env.ids()[0], '');
    assert.equal(allCls(env.sheet().el, 'pp-check').length, 0, '还没选过：都不打勾');
    env.sheet().close();
    assert.equal(await p, null, '关掉：null');
  } finally { env.done(); }
});

test('输入法还在选字时不筛（拼音字母不先筛一遍），选完字（compositionend）再筛', async () => {
  const env = setup();
  try {
    pickProduct(env.ctx);
    const i = env.search();
    i.value = 'feng';
    fire(i, 'input', { isComposing: true });
    assert.equal(env.ids().length, CATALOG.length + 1, '选字中：不筛');
    i.value = '枫叶';
    fire(i, 'compositionend');
    assert.deepEqual(env.ids(), ['chase-aeroplan', '']);
    env.sheet().close();
  } finally { env.done(); }
});

test('键盘：↓↑ 挑一行（aria-activedescendant，焦点留在搜索框）、回车选挑中的；没挑时回车选第一个搜出来的卡；没搜也没挑时回车不做什么', async () => {
  const env = setup();
  try {
    let p = pickProduct(env.ctx, { current: 'amex-delta-platinum' });
    const i = env.search();
    key(i, 'Enter');
    assert.equal(env.sheets.length, 1, '没搜没挑：回车不做什么');
    key(i, 'ArrowDown');
    key(i, 'ArrowDown');
    const opts = allCls(env.sheet().el, 'pp-opt');
    assert.equal(i.attrs['aria-activedescendant'], opts[1].attrs.id);
    assert.deepEqual([opts[1].attrs['aria-selected'], cls(opts[1], 'on'), opts[0].attrs['aria-selected']], ['true', true, 'false']);
    key(i, 'ArrowUp');
    key(i, 'ArrowUp');
    assert.equal(i.attrs['aria-activedescendant'], undefined, '回到搜索框：没挑');
    key(i, 'ArrowUp');
    assert.equal(i.attrs['aria-activedescendant'], undefined, '不会挑到上面去');
    key(i, 'ArrowDown');
    key(i, 'Enter');
    assert.equal(await p, '', '挑中的是最上面的「自己填」');
    p = pickProduct(env.ctx);
    env.type('marriott');
    key(env.search(), 'Enter');
    assert.equal(await p, 'amex-marriott-brilliant', '没挑：回车选第一个搜出来的');
    p = pickProduct(env.ctx);
    env.type('marriott');
    for (let n = 0; n < 9; n++) key(env.search(), 'ArrowDown');
    key(env.search(), 'Enter');
    assert.equal(await p, '', '↓ 到底停在最后一行（搜的时候是「自己填」）');
    p = pickProduct(env.ctx);
    env.type('zzz');
    key(env.search(), 'Enter');
    assert.equal(env.sheets.length, 1, '没搜到：回车不选「自己填」');
    key(env.search(), 'Enter', { isComposing: true });
    assert.equal(env.sheets.length, 1, '选字的回车不算');
    env.sheet().close();
    assert.equal(await p, null);
  } finally { env.done(); }
});

test('「自己填」：点了返回 \'\'；已经是自己填的（current \'\'）那一行打勾；英文界面', async () => {
  const env = setup('en');
  try {
    const p = pickProduct(env.ctx, { current: '' });
    const sh = env.sheet();
    assert.equal(sh.title, 'Choose a card');
    const own = find(sh.el, el => cls(el, 'pp-opt') && el.dataset.id === '');
    assert.equal(byCls(own, 'pp-name').textContent, 'Not in the catalog: fill it in myself');
    assert.ok(byCls(own, 'pp-check'), '现在是自己填的：打勾');
    assert.equal(byCls(find(sh.el, el => cls(el, 'pp-opt') && el.dataset.id === 'capone-quicksilver'), 'pp-fee').textContent, 'No fee', '面板里用短的写法：长的把卡名挤成省略号');
    own.click();
    assert.equal(await p, '');
  } finally { env.done(); }
});

test('年费没确认的产品（资料库 fee 是 null）：选卡面板写「年费待确认」，不写「免年费」', async () => {
  const { CARDS } = await import('../src/data/catalog.js');
  const mc = CARDS.find(c => c.id === 'micro-center-insider');
  const env = setup();
  try {
    useCatalog([...CATALOG, mc]);
    pickProduct(env.ctx, { current: null });
    const row = find(env.sheet().el, el => cls(el, 'pp-opt') && el.dataset.id === 'micro-center-insider');
    assert.equal(byCls(row, 'pp-fee').textContent, '年费待确认');
  } finally { env.done(); }
});
