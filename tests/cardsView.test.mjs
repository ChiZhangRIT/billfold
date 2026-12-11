// 信用卡列表（views/cards.js；假 DOM + 真的 state.js，只用内存）：按发卡行分组（组名、张数、组里开卡早的在前）、「⋯」换成按开卡时间排、
// 每一行写什么（名字、尾号 · 开卡年月、年费、还差多少、AU、商业卡）、最上面那一句、已关卡折起来、一张卡也没有、双栏左栏的高亮、⌘N。
// 资料库换成编的（tests/fixtures/demo.mjs 的 demoCatalog），数据是编的演示数据，「今天」是 2026-12-03
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import * as cardsView from '../src/views/cards.js';
import * as state from '../src/core/state.js';
import { useCatalog } from '../src/core/catalog.js';
import { setLang, t } from '../src/i18n.js';
import { Element, all, find, installDom } from './helpers/dom.mjs';
import { demoCatalog, demoState, DEMO_DAY } from './fixtures/demo.mjs';

useCatalog(demoCatalog);
after(() => { useCatalog(); setLang('zh-Hans'); });

const settle = async (n = 4) => { for (let i = 0; i < n; i++) await new Promise(r => setTimeout(r, 0)); };
const cls = (el, c) => (el.className || el.attrs.class || '').split(' ').includes(c);
const byCls = (root, c) => find(root, el => cls(el, c));
const allCls = (root, c) => all(root, el => cls(el, c));
const fid = (root, f) => root.querySelector(`[data-fid="${f}"]`);
const text = (el) => (el ? el.textContent : null);
/** 漏掉的文案键：t() 找不到时整段字就是键本身（一个文字节点就是「card.xxx」） */
const rawKeys = (root) => all(root, el => el.tag === '#text').map(el => String(el._text || '').trim()).filter(x => /^(card|s524|sub|nav|common)\.[\w.]+$/.test(x));

/** 演示数据里只留这些卡（别的拿掉）；不传 = 全部 */
function seedDemo(keep = null) {
  const d = demoState();
  return s => {
    for (const [id, c] of Object.entries(d.data.cards)) if (!keep || keep(c)) s.data.cards[id] = c;
    Object.assign(s.data.usage, d.data.usage);
  };
}

/**
 * 假 ctx（照 app.js）：本机设置、数据用真的 state.js（只在内存里）；面板记下内容和按钮，不开真的 <dialog>；
 * 换页记在 navs 里。navigator 编成 Mac 的：⌘N 才认得出（form.js 的 isNewKey）
 */
function setup({ seed = seedDemo(), lang = 'zh-Hans', route = { name: 'cards' } } = {}) {
  const dom = installDom({ navigator: { platform: 'MacIntel' } });
  setLang(lang);
  state.load({ storage: null });
  if (seed) state.mutate(seed);
  const env = { ...dom, navs: [], sheets: [], toasts: [], cleanup: null, route };
  env.ctx = {
    t, lang: () => lang, today: () => DEMO_DAY, layout: () => 'phone',
    get state() { return state.getState(); }, get local() { return state.getLocal(); },
    get route() { return env.route; },
    setLocal: (p) => state.setLocal(p),
    mutate: (fn, o) => state.mutate(fn, o),
    toast: (msg, o = {}) => env.toasts.push({ msg, ...o }),
    navigate: (p, o) => env.navs.push(o && o.replace ? 'replace:' + p : p),
    back: (p) => env.navs.push('back:' + p),
    backLabel: (f) => f,
    sheet(content, opts = {}) {
      const el = new Element('dialog');
      const api = { el, body: el, opts, open: true, title: opts.title,
        close() { if (!api.open) return; api.open = false; env.sheets = env.sheets.filter(x => x !== api); if (opts.onClose) opts.onClose(); },
        tryClose() { if (!opts.beforeClose || opts.beforeClose() !== false) api.close(); } };
      const node = typeof content === 'function' ? content(api) : content;
      if (node) el.append(node);
      if (opts.foot) el.append(...opts.foot);
      env.sheets.push(api);
      return api;
    },
  };
  env.mount = (params = {}) => {
    if (env.cleanup) env.cleanup();
    env.main = new Element('section');
    const ret = cardsView.render(env.main, { name: 'cards', pane: 'main', selected: null, ...params }, env.ctx);
    env.cleanup = typeof ret === 'function' ? ret : ret && ret.cleanup ? ret.cleanup : null;
    return env.main;
  };
  env.done = () => { if (env.cleanup) env.cleanup(); env.cleanup = null; dom.restore(); };
  return env;
}
/** 列出来的每一组：[组名, [卡名…]] */
const groups = (main) => allCls(main, 'cl-sec').map(sec => [text(byCls(sec, 'cl-h')), allCls(sec, 'cl-row').map(r => text(byCls(r, 'rec-title')))]);
/** 一行（按卡的 id 找） */
const rowOf = (main, id) => fid(main, 'card-' + id);
/** 按下一个键（发给 document 上所有 keydown 监听），返回有没有 preventDefault */
function press(key, extra = {}) {
  let prevented = false;
  for (const fn of [...(globalThis.document.events.keydown || [])]) fn({ key, preventDefault() { prevented = true; }, ...extra });
  return prevented;
}

test('按发卡行分组：组名写着几张，发卡行按名字排，组里开卡早的在前；最上面一句在用几张、年费合计、5/24', () => {
  const env = setup();
  try {
    const main = env.mount();
    assert.equal(main.children[0].attrs.class, 'top-bar', '吸顶的栏是第一个');
    assert.equal(text(main.querySelector('h1')), '信用卡');
    assert.equal(text(byCls(main, 'cl-sum')), '在用 10 张 · 年费合计 $645 · 5/24：5 张（含 AU 共 6 张）');
    assert.equal(allCls(main, 'cl-sum-part').length, 3, '三段各自不折行');
    assert.deepEqual(groups(main), [
      ['American Express · 2 张', ['Blue Cash Everyday', 'Marriott Brilliant']],
      ['Capital One · 1 张', ['Quicksilver']],
      ['Chase · 4 张', ['Freedom Flex', 'Aeroplan (AU)', 'Ink Business Preferred', 'World of Hyatt']],
      ['Citi · 1 张', ['Double Cash']],
      ['Synchrony · 1 张', ['Maple & Pine Store Card']],
      ['Wells Fargo · 1 张', ['Active Cash']],
    ]);
    // 每个分组列表读屏念得出是哪一组
    assert.equal(main.querySelector('ul').attrs['aria-label'], 'American Express');
  } finally { env.done(); }
});

test('每一行：卡面小图（读屏不念）、名字、尾号 · 开卡年月；右边年费（免年费淡一点）、开卡奖励还差多少、AU、商业卡；点了去那张卡', async () => {
  const env = setup();
  try {
    const main = env.mount();
    const aspire = rowOf(main, 'c_demo_brilliant');
    assert.equal(aspire.tag, 'a');
    assert.equal(aspire.attrs.href, '#/c/c_demo_brilliant');
    assert.ok(cls(aspire, 'go') && cls(aspire, 'rec-row') && cls(aspire, 'group-row'));
    assert.equal(byCls(aspire, 'cface').attrs['aria-hidden'], 'true');
    assert.equal(text(byCls(aspire, 'rec-sub')), '…1008 · 2025年1月开卡');
    assert.equal(text(byCls(aspire, 'rec-val')), '$550/年');
    assert.equal(byCls(aspire, 'pill'), undefined, '正常持卡、开卡奖励已到账：没有小标签');
    // 刚开卡消费中：还差多少（琥珀色）
    const boundless = rowOf(main, 'c_demo_hyatt');
    assert.equal(text(byCls(boundless, 'rec-val')), '$95/年');
    const subPill = byCls(boundless, 'pill');
    assert.equal(text(subPill), '还差 $1,150');
    assert.ok(cls(subPill, 'pill-warn'));
    // AU：灰的「AU」；年费写的是 0 → 免年费
    const au = rowOf(main, 'c_demo_aeroplan_au');
    assert.equal(text(byCls(au, 'rec-val')), '免年费');
    assert.ok(cls(byCls(au, 'rec-val'), 'cl-free'));
    assert.deepEqual(allCls(au, 'pill').map(p => [text(p), cls(p, 'pill-muted')]), [['AU', true]]);
    // 商业卡：灰的「商业卡」（开卡奖励过了截止的不在列表里提醒：概览里有）
    assert.deepEqual(allCls(rowOf(main, 'c_demo_ink'), 'pill').map(text), ['商业卡']);
    // 没写尾号：只写开卡年月
    assert.equal(text(byCls(rowOf(main, 'c_demo_quicksilver'), 'rec-sub')), '2021年6月开卡');
    // 自己填的卡（资料库里没有）：自己起的名字
    assert.equal(text(byCls(rowOf(main, 'c_demo_store'), 'rec-title')), 'Maple & Pine Store Card');
    // 点了：马上换页（不等 hashchange）
    await aspire.click();
    assert.deepEqual(env.navs, ['/c/c_demo_brilliant']);
  } finally { env.done(); }
});

test('名字是空的、资料库里也没有：写「未命名信用卡」；刚开卡消费中但没写要花多少：写状态；钱花够了等到账：「已花够」（明确记了已达标的才写「已达标」）', () => {
  const d = demoState();
  const env = setup({ seed: s => {
    s.data.cards.c_x1 = { ...d.data.cards.c_demo_store, id: 'c_x1', name: '', issuer: '', ending: '', openDate: '' };
    s.data.cards.c_x2 = { ...d.data.cards.c_demo_hyatt, id: 'c_x2', sub: { ...d.data.cards.c_demo_hyatt.sub, spend: null, offer: '' } };
    s.data.cards.c_x3 = { ...d.data.cards.c_demo_hyatt, id: 'c_x3', sub: { ...d.data.cards.c_demo_hyatt.sub, spent: 3000 } };
  } });
  try {
    const main = env.mount();
    const x1 = rowOf(main, 'c_x1');
    assert.equal(text(byCls(x1, 'rec-title')), '未命名信用卡');
    assert.equal(byCls(x1, 'rec-sub'), undefined, '没有尾号、没有日期：不画那一行');
    assert.equal(allCls(main, 'cl-h').map(text).at(-1), '没写发卡行 · 1 张', '没写发卡行的一组排在最后');
    assert.deepEqual(allCls(rowOf(main, 'c_x2'), 'pill').map(text), ['刚开卡消费中']);
    assert.deepEqual(allCls(rowOf(main, 'c_x3'), 'pill').map(text), ['已花够']);
  } finally { env.done(); }
});

test('「⋯」：小面板选按开卡时间排（新开的在前，一组、没有组名），记在本机设置；再换回按发卡行分组；焦点回到「⋯」', async () => {
  const env = setup();
  try {
    let main = env.mount();
    const more = fid(main, 'cards-more');
    assert.equal(more.attrs['aria-label'], '显示方式');
    await more.click();
    assert.equal(env.sheets.length, 1);
    const sh = env.sheets[0];
    assert.equal(sh.title, '显示方式');
    const opts = allCls(sh.el, 'cl-opt');
    assert.deepEqual(opts.map(o => [text(o), o.attrs['aria-pressed']]), [['按发卡行分组', 'true'], ['按开卡时间排（新开的在前）', 'false']]);
    assert.equal(globalThis.document.activeElement, opts[0], '焦点先给现在选着的那一项');
    await opts[1].click();
    assert.equal(env.sheets.length, 0, '选了就关');
    assert.deepEqual(env.ctx.local.cardsView, { group: 'opened', closed: false });
    main = env.main;
    assert.equal(allCls(main, 'cl-sec').length, 0, '按开卡时间排：没有组名');
    assert.deepEqual(allCls(main, 'cl-row').map(r => r.dataset.id), [
      'c_demo_hyatt', 'c_demo_ink', 'c_demo_store', 'c_demo_aeroplan_au', 'c_demo_active', 'c_demo_brilliant', 'c_demo_bce', 'c_demo_flex', 'c_demo_double', 'c_demo_quicksilver']);
    assert.equal(globalThis.document.activeElement, fid(main, 'cards-more'), '重画以后焦点回到「⋯」');
    // 再打开一次：现在选着的是按开卡时间
    await fid(main, 'cards-more').click();
    assert.deepEqual(allCls(env.sheets[0].el, 'cl-opt').map(o => o.attrs['aria-pressed']), ['false', 'true']);
    await allCls(env.sheets[0].el, 'cl-opt')[0].click();
    assert.equal(env.ctx.local.cardsView.group, 'issuer');
    assert.equal(allCls(env.main, 'cl-sec').length, 6);
    // 下次打开这一页照记下的来
    env.ctx.setLocal({ cardsView: { group: 'opened', closed: false } });
    assert.equal(allCls(env.mount(), 'cl-sec').length, 0);
  } finally { env.done(); }
});

test('已关卡收在最下面「已关卡（N）」：展开没有记在本机设置；关得晚的在前，行是淡的，写哪年哪月关的，右边不写年费', async () => {
  const env = setup();
  try {
    let main = env.mount();
    const toggle = fid(main, 'cards-closed');
    assert.equal(text(toggle), '已关卡（3）');
    assert.equal(toggle.attrs['aria-expanded'], 'false');
    assert.equal(rowOf(main, 'c_demo_deltaplat'), null, '收着时不画');
    await toggle.click();
    main = env.main;
    assert.equal(env.ctx.local.cardsView.closed, true);
    assert.equal(fid(main, 'cards-closed').attrs['aria-expanded'], 'true');
    assert.equal(globalThis.document.activeElement, fid(main, 'cards-closed'), '焦点还在开关上');
    const closed = byCls(main, 'cl-closed');
    assert.deepEqual(allCls(closed, 'cl-row').map(r => r.dataset.id), ['c_demo_deltaplat', 'c_demo_harbor', 'c_demo_northwind']);
    const gold = rowOf(main, 'c_demo_deltaplat');
    assert.ok(cls(gold, 'dim'));
    assert.ok(cls(byCls(gold, 'cface'), 'closed'), '卡面是灰的');
    assert.equal(text(byCls(gold, 'rec-sub')), '…1004 · 2026年3月关卡');
    assert.equal(byCls(gold, 'rec-val'), undefined, '关掉的卡不写年费');
    assert.equal(byCls(closed, 'cl-list').attrs['aria-label'], '已关卡（3）');
    // 再打开这一页：还是展开的；收起来
    main = env.mount();
    assert.ok(rowOf(main, 'c_demo_deltaplat'));
    await fid(main, 'cards-closed').click();
    assert.equal(env.ctx.local.cardsView.closed, false);
    assert.equal(rowOf(env.main, 'c_demo_deltaplat'), null);
  } finally { env.done(); }
});

test('一张卡也没有：一句话 + 「添加第一张卡」+「从 Notion 导入」；只有关掉的卡：说没有在用的', async () => {
  let env = setup({ seed: null });
  try {
    const main = env.mount();
    assert.equal(byCls(main, 'cl-sum'), undefined, '没有卡：不写那一句');
    const empty = byCls(main, 'cl-empty');
    assert.ok(cls(empty, 'empty'));
    assert.equal(text(byCls(empty, 'cl-empty-t')), '还没有信用卡');
    const add = fid(main, 'cards-first');
    assert.equal(add.attrs.href, '#/c/new');
    assert.equal(text(add), '添加第一张卡');
    const imp = fid(main, 'cards-import');
    assert.equal(imp.attrs.href, '#/settings/data');
    assert.equal(text(imp), '从 Notion 导入');
    await add.click();
    await imp.click();
    assert.deepEqual(env.navs, ['/c/new', '/settings/data']);
    assert.equal(fid(main, 'cards-closed'), null);
  } finally { env.done(); }
  env = setup({ seed: seedDemo(c => c.status === 'closed') });
  try {
    const main = env.mount();
    assert.equal(text(byCls(main, 'cl-none')), '没有在用的卡。');
    assert.equal(text(fid(main, 'cards-closed')), '已关卡（3）');
    assert.equal(text(byCls(main, 'cl-sum')), '在用 0 张 · 5/24：1 张', '都关了：年费合计不写；关掉的卡照样算 5/24');
  } finally { env.done(); }
});

test('顶栏：右边「用哪张卡」「添加信用卡」是链接（字在 span.tb-label 里，窄屏只留图标，读屏念 aria-label）；左边「⋯」', async () => {
  const env = setup();
  try {
    const main = env.mount();
    const bar = main.children[0];
    const earn = fid(bar, 'cards-earn'), add = fid(bar, 'cards-add');
    assert.deepEqual([earn.tag, earn.attrs.href, earn.attrs['aria-label'], text(byCls(earn, 'tb-label'))], ['a', '#/earn', '用哪张卡', '用哪张卡']);
    assert.deepEqual([add.tag, add.attrs.href, add.attrs['aria-label'], text(byCls(add, 'tb-label'))], ['a', '#/c/new', '添加信用卡', '添加信用卡']);
    assert.ok(find(earn, el => cls(el, 'ic-spark')) && find(add, el => cls(el, 'ic-plus')));
    assert.ok(cls(fid(bar, 'cards-more'), 'icon-btn'), '只有图标的按钮：44px');
    await earn.click();
    await add.click();
    assert.deepEqual(env.navs, ['/earn', '/c/new']);
  } finally { env.done(); }
});

test('双栏左栏：右栏正在看的那张高亮（aria-current）；那张是已关的卡：「已关卡」先展开（收起来以后不再自己打开）', async () => {
  const env = setup();
  try {
    let main = env.mount({ pane: 'list', selected: 'c_demo_brilliant' });
    const sel = allCls(main, 'sel');
    assert.deepEqual(sel.map(r => r.dataset.id), ['c_demo_brilliant']);
    assert.equal(sel[0].attrs['aria-current'], 'page');
    assert.equal(rowOf(main, 'c_demo_bce').attrs['aria-current'], undefined);
    assert.equal(env.ctx.local.cardsView.closed, false, '在用的卡：不动「已关卡」');
    main = env.mount({ pane: 'list', selected: 'c_demo_harbor' });
    assert.equal(env.ctx.local.cardsView.closed, true);
    assert.ok(cls(rowOf(main, 'c_demo_harbor'), 'sel'));
    assert.equal(fid(main, 'cards-closed').attrs['aria-expanded'], 'true');
    // 自己收起来以后：数据变了整页重画（同一张卡还选着）不再自动展开
    await fid(main, 'cards-closed').click();
    main = env.mount({ pane: 'list', selected: 'c_demo_harbor' });
    assert.equal(fid(main, 'cards-closed').attrs['aria-expanded'], 'false');
    // 换了一张已关的卡：再展开一次
    main = env.mount({ pane: 'list', selected: 'c_demo_northwind' });
    assert.equal(fid(main, 'cards-closed').attrs['aria-expanded'], 'true');
    // 一栏（手机、侧栏）时不高亮
    main = env.mount({ pane: 'main', selected: 'c_demo_brilliant' });
    assert.equal(allCls(main, 'sel').length, 0);
  } finally { env.done(); }
});

test('⌘N（Mac）= 添加信用卡；Ctrl+N 在 Mac 上不算；正在打字、已经在添加那一页时不管；页面清理后不再听', () => {
  const env = setup();
  try {
    env.mount();
    assert.equal(press('n', { metaKey: true }), true);
    assert.deepEqual(env.navs, ['/c/new']);
    assert.equal(press('n', { ctrlKey: true }), false, 'Mac 上 Ctrl+N 不是新建');
    assert.equal(press('N', { metaKey: true, shiftKey: true }), false, '⇧⌘N 是别的快捷键');
    const input = new Element('input');
    input.type = 'text';
    input.focus();
    assert.equal(press('n', { metaKey: true }), false, '在输入框里打字：不抢');
    input.blur();
    env.route = { name: 'cardEdit', sub: 'new' };
    assert.equal(press('n', { metaKey: true }), true, '已经在添加信用卡：拦下浏览器的新窗口，但不再开一次');
    assert.deepEqual(env.navs, ['/c/new']);
    env.cleanup();
    env.cleanup = null;
    assert.equal((globalThis.document.events.keydown || new Set()).size, 0, '清理后拿掉监听');
  } finally { env.done(); }
});

test('English、繁體：那一句、组名、每一行都跟着语言写（没有漏掉的文案键）', () => {
  let env = setup({ lang: 'en' });
  try {
    const main = env.mount();
    assert.equal(text(main.querySelector('h1')), 'Cards');
    assert.equal(text(byCls(main, 'cl-sum')), '10 open · $645 in annual fees · 5/24: 5 (6 with AU)');
    assert.equal(groups(main)[0][0], 'American Express · 2 cards');
    assert.equal(groups(main)[1][0], 'Capital One · 1 card');
    const aspire = rowOf(main, 'c_demo_brilliant');
    assert.equal(text(byCls(aspire, 'rec-sub')), '…1008 · Opened Jan 2025');
    assert.equal(text(byCls(aspire, 'rec-val')), '$550/yr');
    assert.equal(text(byCls(rowOf(main, 'c_demo_hyatt'), 'pill')), '$1,150 to go');
    assert.equal(text(fid(main, 'cards-closed')), 'Closed (3)');
    assert.deepEqual(rawKeys(main), []);
  } finally { env.done(); }
  env = setup({ lang: 'zh-Hant-TW' });
  try {
    const main = env.mount();
    assert.equal(text(byCls(main, 'cl-sum')), '使用中 10 張 · 年費合計 $645 · 5/24：5 張（含附卡共 6 張）');
    assert.equal(text(byCls(rowOf(main, 'c_demo_aeroplan_au'), 'pill')), '附卡');
    assert.equal(text(byCls(rowOf(main, 'c_demo_ink'), 'pill')), '商務卡');
    assert.equal(text(fid(main, 'cards-closed')), '已停卡（3）');
    assert.deepEqual(rawKeys(main), []);
  } finally { env.done(); }
});

test('5/24 那一句：缺开卡日期的另说「另有 N 张缺开卡日期」；明确记了已达标的写「已达标」，只是花够了的写「已花够」', () => {
  const base = seedDemo();
  const env = setup({ seed: s => {
    base(s);
    s.data.cards.c_t_nodate = { ...s.data.cards.c_demo_hyatt, id: 'c_t_nodate', name: '编的缺日期', product: '', openDate: '', status: 'active', sub: { offer: '', spend: null, paid: '' } };
    s.data.cards.c_t_q = { ...s.data.cards.c_demo_hyatt, id: 'c_t_q', name: '编的已达标', product: '', status: 'active', sub: { offer: '编的 40k', spend: 3000, spent: 1000, months: 3, paid: 'no', met: 'yes' } };
  } });
  try {
    const main = env.mount();
    assert.match(text(byCls(main, 'cl-sum')), /另有 1 张缺开卡日期$/);
    assert.deepEqual(allCls(rowOf(main, 'c_t_q'), 'pill').map(text), ['已达标']);
  } finally { env.done(); }
});

test('商店卡、年费没确认：列表那一行写「年费待确认」和「商店卡」，最上面一句另说几张年费待确认（不算进合计、不当成 0）', async () => {
  const { CARDS } = await import('../src/data/catalog.js');
  const mc = CARDS.find(c => c.id === 'micro-center-insider');
  useCatalog([...demoCatalog, mc]);
  const env = setup({ seed: s => { seedDemo()(s); s.data.cards.c_mc = { ...s.data.cards.c_demo_double, id: 'c_mc', product: 'micro-center-insider', name: '', fee: null, ending: '7001', au: false, status: 'active' }; } });
  try {
    const main = env.mount();
    const row = rowOf(main, 'c_mc');
    assert.equal(text(byCls(row, 'rec-val')), '年费待确认');
    assert.ok(allCls(row, 'pill').map(text).includes('商店卡'));
    assert.equal(text(byCls(main, 'cl-sum')), '在用 11 张 · 年费合计 $645 · 另有 1 张年费待确认 · 5/24：5 张（含 AU 共 6 张）');
  } finally { env.done(); useCatalog(demoCatalog); }
});
