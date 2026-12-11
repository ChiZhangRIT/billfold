// 银行账户列表（views/accounts.js）在假 DOM 里：分组和排序（等待奖励在最上面、正常持有按银行分组、已关户收起来）、
// 每一行的字（尾号 · 类型 · 开户年月、利率只写数、还要等几天的小标签、等奖励多少）、双栏左栏的高亮、一个账户也没有时、⌘N。
// 数据是编的（tests/fixtures/demo.mjs 的 demoState，以 2026-12-03 为今天）；ctx 是假的，只有这一页用得到的几样
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as accountsView from '../src/views/accounts.js';
import { demoState, DEMO_DAY } from './fixtures/demo.mjs';
import { deletedRecord } from '../src/core/store.js';
import { setLang, t } from '../src/i18n.js';
import { Element, all, find, installDom } from './helpers/dom.mjs';

const cls = (el, c) => (el.className || el.attrs.class || '').split(' ').includes(c);
const byCls = (root, c) => find(root, el => cls(el, c));
const allCls = (root, c) => all(root, el => cls(el, c));
const fid = (root, f) => root.querySelector(`[data-fid="${f}"]`);
/** 一行在屏幕上看得见的样子：名字、名字下面的几段、等奖励那一行的截止、右边的字（读屏才念的不算） */
const visible = el => (el.tag === '#text' ? el.textContent : cls(el, 'sr-only') ? '' : el.children.map(visible).join('') + (el._text || ''));
const rowOf = (main, id) => find(main, el => cls(el, 'acct-row') && el.dataset.id === id);
const look = row => ({
  title: byCls(row, 'rec-title').textContent,
  meta: allCls(row, 'acct-meta-in').flatMap(m => m.children.map(s => s.textContent)),
  due: byCls(row, 'acct-due') ? byCls(row, 'acct-due').textContent : null,
  side: byCls(row, 'acct-side') ? byCls(row, 'acct-side').children.map(visible) : [],
});

/** 假 ctx：数据就是一个对象；setLocal 浅合并；navigate、toast 记下来 */
function setup({ state = demoState(), lang = 'zh-Hans', local = {}, platform = 'MacIntel', route = { name: 'accounts' } } = {}) {
  const dom = installDom({ navigator: { platform } });
  setLang(lang);
  const env = { ...dom, state, local: { accountsView: { closed: false }, ...local }, navs: [], handle: null };
  const ctx = env.ctx = {
    t, lang: () => lang, today: () => DEMO_DAY, layout: () => 'phone', route,
    get state() { return env.state; }, get local() { return env.local; },
    setLocal: (p) => Object.assign(env.local, p),
    navigate: (p, o) => { env.navs.push(o && o.replace ? 'replace:' + p : p); return true; },
    toast() {}, back() {}, backLabel: (f) => f,
  };
  env.mount = (params = {}) => {
    if (env.handle) env.handle();
    env.main = new Element('section');
    const ret = accountsView.render(env.main, { name: 'accounts', pane: 'main', selected: null, ...params }, ctx);
    env.handle = typeof ret === 'function' ? ret : null;
    return env.main;
  };
  env.done = () => { if (env.handle) env.handle(); env.handle = null; dom.restore(); setLang('zh-Hans'); };
  return env;
}

test('分组和排序：等待奖励在最上面（有截止的在前），正常持有的按银行分组（组名是银行名，按名字排），已关户收在最下面', () => {
  const env = setup();
  try {
    const main = env.mount();
    assert.ok(cls(main.children[0], 'top-bar'), '第一行是吸顶的栏');
    assert.equal(main.querySelector('h1').textContent, '银行账户');
    assert.equal(byCls(main, 'acct-lead').textContent, '在用 9 个 · 等开户奖励 2 个', '在用的算上等奖励的');
    const heads = allCls(main, 'group-h').map(x => x.textContent);
    assert.deepEqual(heads, ['等待奖励', 'Ally Bank', 'BMO', 'Capital One', 'Chase', 'Citi', 'Fidelity', 'River Bank']);
    const names = allCls(main, 'rec-title').map(x => x.textContent);
    assert.deepEqual(names, ['Total Checking', 'Checking & Savings', 'Online Savings', 'Premier Money Market', '12-Month CD', 'Chase Savings', 'Regular Checking', 'Cash Management', 'Smart Checking'],
      '已关户的收着，不列');
    // 每一组是一个 <ul>，读屏念组名
    const lists = allCls(main, 'acct-list');
    assert.deepEqual(lists.map(l => l.attrs['aria-label']), heads);
    assert.ok(lists.every(l => l.tag === 'ul' && l.children.every(li => li.tag === 'li')));
    // 已关户：收起来的按钮写着几个
    const toggle = fid(main, 'acct-closed');
    assert.equal(toggle.textContent, '已关户（1）');
    assert.equal(toggle.attrs['aria-expanded'], 'false');
    assert.equal(rowOf(main, 'a_demo_wf_chk'), undefined);
  } finally { env.done(); }
});

test('已关户：点开（记在本机设置 accountsView.closed，别的看法照样留着），焦点回到按钮；再打开这一页还是展开的；再点收起', async () => {
  const env = setup({ local: { accountsView: { closed: false, other: 'keep' } } });
  try {
    let main = env.mount();
    await fid(main, 'acct-closed').click();
    assert.deepEqual(env.local.accountsView, { closed: true, other: 'keep' });
    const toggle = fid(main, 'acct-closed');
    assert.equal(toggle.attrs['aria-expanded'], 'true');
    assert.equal(env.doc.activeElement, toggle, '就地重画以后焦点还在这个按钮上');
    assert.equal(main.querySelectorAll('h1').length, 1, '就地重画，不是又画了一份');
    const row = rowOf(main, 'a_demo_wf_chk');
    assert.deepEqual(look(row), { title: 'Everyday Checking', meta: ['Wells Fargo', '…0365', '2024年8月关户'], due: null, side: [] },
      '关了的户：写银行和哪个月关的，右边不写利率、安全关户');
    assert.ok(cls(row, 'dim') && cls(row, 'acct-row-closed'));
    main = env.mount();
    assert.ok(rowOf(main, 'a_demo_wf_chk'), '再打开还是展开的');
    await fid(main, 'acct-closed').click();
    assert.equal(env.local.accountsView.closed, false);
    assert.equal(rowOf(main, 'a_demo_wf_chk'), undefined);
  } finally { env.done(); }
});

test('每一行：尾号 · 类型 · 开户年月；右边利率只写数（读屏念「利率」），没有 APY 写补充说明；还要等的写「⏳ N 天」，到了的不写', () => {
  const env = setup();
  try {
    const main = env.mount();
    assert.deepEqual(look(rowOf(main, 'a_demo_ally_sav')), { title: 'Online Savings', meta: ['…2290', '储蓄账户', '2023年4月开户'], due: null, side: ['3.60%'] },
      '开了几年早就可以关的：不写「可以关」');
    assert.equal(byCls(rowOf(main, 'a_demo_ally_sav'), 'acct-rate').textContent, '账户利率 3.60%');
    // 2026-10-02 开户 + 180 天 = 2027-03-31，还有 118 天
    assert.deepEqual(look(rowOf(main, 'a_demo_chase_sav')).side, ['0.01%', '⏳ 118 天']);
    const wait = byCls(rowOf(main, 'a_demo_chase_sav'), 'acct-wait');
    assert.ok(cls(wait, 'pill-warn'), '琥珀色');
    assert.equal(wait.children[0].attrs['aria-hidden'], 'true', '沙漏只给眼睛看');
    assert.equal(byCls(wait, 'sr-only').textContent, '还有 118 天满已知的持有期');
    // 2026-06-10 开户：2026-12-07 起可以关，还有 4 天；没有 APY、也没写补充说明：右边只有小标签
    assert.deepEqual(look(rowOf(main, 'a_demo_citi_chk')), { title: 'Regular Checking', meta: ['…5108', '支票账户', '2026年6月开户'], due: null, side: ['⏳ 4 天'] });
    // 已经过了安全关户的日子（2026-11-23）：不写
    assert.deepEqual(look(rowOf(main, 'a_demo_bmo_mm')).side, ['4.15%']);
    assert.deepEqual(look(rowOf(main, 'a_demo_cap1_cd')).side, ['4.00%'], '利率至少两位小数');
    const fidelity = rowOf(main, 'a_demo_fidelity');
    assert.deepEqual(look(fidelity).side, ['闲钱自动放进货币基金（收益按基金算）'], '没有 APY：补充说明（CSS 只露开头几个字）');
    assert.ok(byCls(fidelity, 'acct-note'));
    // 银行的小方块是装饰；整行是链接
    assert.equal(byCls(fidelity, 'btile').attrs['aria-hidden'], 'true');
    assert.deepEqual([fidelity.tag, fidelity.attrs.href, cls(fidelity, 'go'), cls(fidelity, 'rec-row'), cls(fidelity, 'group-row')], ['a', '#/a/a_demo_fidelity', true, true, true]);
  } finally { env.done(); }
});

test('等待奖励的一行：写银行和尾号，下面是达标截止（今年的、半年以内的不写年份）/ 等入账，右边「等奖励 $300」；过了截止的写「已截止」', () => {
  const state = demoState();
  const env = setup({ state });
  try {
    let main = env.mount();
    assert.deepEqual(look(rowOf(main, 'a_demo_chase_chk')), { title: 'Total Checking', meta: ['Chase', '…7731'], due: '12月31日前达标', side: ['等奖励 $300'] });
    assert.ok(cls(byCls(rowOf(main, 'a_demo_chase_chk'), 'pill'), 'pill-warn'));
    assert.deepEqual(look(rowOf(main, 'a_demo_sofi')), { title: 'Checking & Savings', meta: ['SoFi', '…6003'], due: '等待入账', side: ['等奖励 $200'] });
    // 截止过了 3 天；明年 1 月的（半年以内）不写年份、更远的写；没写金额的只写「等奖励」；有 APY 的也写利率
    state.data.accounts.a_demo_chase_chk.bonus.by = '2026-11-30';
    Object.assign(state.data.accounts.a_demo_sofi, { apy: 1.2 });
    state.data.accounts.a_demo_sofi.bonus = { ...state.data.accounts.a_demo_sofi.bonus, amount: null, by: '2027-01-19' };
    main = env.mount();
    const late = byCls(rowOf(main, 'a_demo_chase_chk'), 'acct-due');
    assert.deepEqual([late.textContent, cls(late, 'past')], ['11月30日已截止', true]);
    assert.deepEqual(look(rowOf(main, 'a_demo_sofi')), { title: 'Checking & Savings', meta: ['SoFi', '…6003'], due: '1月19日前达标', side: ['1.20%', '等奖励'] });
    assert.equal(allCls(main, 'rec-title')[0].textContent, 'Total Checking', '截止早的在前');
    state.data.accounts.a_demo_sofi.bonus.by = '2027-08-01';
    state.data.accounts.a_demo_chase_chk.bonus.by = '2025-12-01';
    main = env.mount();
    assert.equal(look(rowOf(main, 'a_demo_sofi')).due, '2027年8月1日前达标');
    assert.equal(look(rowOf(main, 'a_demo_chase_chk')).due, '2025年12月1日已截止');
  } finally { env.done(); }
});

test('名字、银行没写：「未命名账户」、组名「没写银行」排在最后；删掉的账户不列', () => {
  const state = demoState();
  state.data.accounts.a_t_blank = { ...state.data.accounts.a_demo_chase_sav, id: 'a_t_blank', name: '', bank: '', ending: '', openDate: '', apy: null };
  state.data.accounts.a_demo_ally_sav = deletedRecord(state.data.accounts.a_demo_ally_sav);
  const env = setup({ state });
  try {
    const main = env.mount();
    const heads = allCls(main, 'group-h').map(x => x.textContent);
    assert.deepEqual(heads, ['等待奖励', 'BMO', 'Capital One', 'Chase', 'Citi', 'Fidelity', 'River Bank', '没写银行']);
    assert.deepEqual(look(rowOf(main, 'a_t_blank')), { title: '未命名账户', meta: ['储蓄账户'], due: null, side: [] }, '没有开户日期：不知道哪天能关，也不写');
    assert.equal(rowOf(main, 'a_demo_ally_sav'), undefined);
    assert.equal(byCls(main, 'acct-lead').textContent, '在用 9 个 · 等开户奖励 2 个');
  } finally { env.done(); }
});

test('双栏左栏：右栏正在看的那个账户高亮（aria-current）；点一行在这一下里换页', async () => {
  const env = setup();
  try {
    const main = env.mount({ pane: 'list', selected: 'a_demo_bmo_mm' });
    const sel = allCls(main, 'acct-row').filter(r => cls(r, 'sel'));
    assert.deepEqual(sel.map(r => r.dataset.id), ['a_demo_bmo_mm']);
    assert.equal(sel[0].attrs['aria-current'], 'page');
    assert.equal(rowOf(main, 'a_demo_ally_sav').attrs['aria-current'], undefined);
    await rowOf(main, 'a_demo_citi_chk').click();
    assert.deepEqual(env.navs, ['/a/a_demo_citi_chk']);
    assert.notEqual(env.local.accountsView && env.local.accountsView.closed, true, '选的是在用的账户：「已关户」不跟着展开');
    // 右栏打开的是已关户的：「已关户」先展开（不然高亮的那一行看不见；照信用卡列表），那一行高亮
    const main2 = env.mount({ pane: 'list', selected: 'a_demo_wf_chk' });
    assert.equal(env.local.accountsView.closed, true);
    assert.equal(fid(main2, 'acct-closed').attrs['aria-expanded'], 'true');
    assert.ok(cls(rowOf(main2, 'a_demo_wf_chk'), 'sel'));
    // 自己收起来以后，同一个账户重画不再自动打开
    await fid(main2, 'acct-closed').click();
    const main3 = env.mount({ pane: 'list', selected: 'a_demo_wf_chk' });
    assert.equal(fid(main3, 'acct-closed').attrs['aria-expanded'], 'false');
  } finally { env.done(); }
});

test('右上角「＋ 添加账户」：去 #/a/new；字在 span 里（最窄的手机上只留 ＋），读屏念 aria-label', async () => {
  const env = setup();
  try {
    const main = env.mount();
    const add = fid(main, 'acct-new');
    assert.ok(main.children[0].contains(add), '在吸顶的栏里');
    assert.deepEqual([add.tag, add.attrs.href, add.attrs['aria-label'], byCls(add, 'tb-label').textContent], ['a', '#/a/new', '添加账户', '添加账户']);
    await add.click();
    assert.deepEqual(env.navs, ['/a/new']);
  } finally { env.done(); }
});

test('一个账户也没有：说怎么开始，「添加第一个账户」「从 Notion 导入」；只剩关了的：说没有在用的，已关户照样能点开', async () => {
  const state = demoState();
  state.data.accounts = {};
  let env = setup({ state });
  try {
    const main = env.mount();
    const empty = byCls(main, 'acct-empty');
    assert.ok(cls(empty, 'empty'));
    assert.ok(empty.textContent.includes('还没有银行账户'));
    assert.equal(byCls(main, 'acct-lead'), undefined);
    assert.equal(fid(main, 'acct-closed'), null);
    const first = fid(main, 'acct-first'), imp = fid(main, 'acct-import');
    assert.deepEqual([first.attrs.href, first.textContent, cls(first, 'primary')], ['#/a/new', '添加第一个账户', true]);
    assert.deepEqual([imp.attrs.href, imp.textContent], ['#/settings/data', '从 Notion 导入']);
    await imp.click();
    assert.deepEqual(env.navs, ['/settings/data']);
  } finally { env.done(); }
  const closedOnly = demoState();
  for (const a of Object.values(closedOnly.data.accounts)) a.status = 'closed';
  env = setup({ state: closedOnly });
  try {
    const main = env.mount();
    assert.equal(byCls(main, 'acct-empty'), undefined);
    assert.equal(byCls(main, 'acct-lead').textContent, '没有在用的账户');
    assert.equal(allCls(main, 'acct-row').length, 0);
    assert.equal(fid(main, 'acct-closed').textContent, '已关户（10）');
  } finally { env.done(); }
});

test('⌘N（别的系统 Ctrl+N）= 添加账户；面板开着、正在输入框里打字、已经在「添加账户」上时不管；离开这一页就不再听', () => {
  const env = setup({ platform: 'MacIntel' });
  try {
    env.mount();
    const press = (extra = {}) => { let prevented = false; for (const fn of env.doc.events.keydown || []) fn({ key: 'n', preventDefault() { prevented = true; }, ...extra }); return prevented; };
    assert.equal(press({ ctrlKey: true }), false, 'Mac 上 Ctrl+N 不算');
    assert.equal(press({ metaKey: true, shiftKey: true }), false, '⇧⌘N 是别的快捷键');
    assert.deepEqual(env.navs, []);
    assert.equal(press({ metaKey: true }), true);
    assert.equal(press({ metaKey: true, key: 'N' }), true, '大写 N 也行');
    assert.deepEqual(env.navs, ['/a/new', '/a/new']);
    // 正在输入框里打字：不抢
    const input = new Element('input'); input.type = 'text'; input.focus();
    assert.equal(press({ metaKey: true }), false);
    input.blur();
    // 面板、确认框开着：不管
    const realQS = env.doc.querySelector.bind(env.doc);
    env.doc.querySelector = (q) => (q === 'dialog[open]' ? new Element('dialog') : realQS(q));
    assert.equal(press({ metaKey: true }), false);
    env.doc.querySelector = realQS;
    // 双栏时右栏已经是「添加账户」：吃掉快捷键，但不再换页（不然会问要不要放弃写了一半的）
    env.ctx.route = { name: 'accountEdit', sub: 'new' };
    assert.equal(press({ metaKey: true }), true);
    assert.equal(env.navs.length, 2);
    env.handle(); env.handle = null;
    assert.equal((env.doc.events.keydown || new Set()).size, 0, '离开这一页：不再听');
  } finally { env.done(); }
  const win = setup({ platform: 'Win32' });
  try {
    win.mount();
    const press = (extra) => { for (const fn of win.doc.events.keydown || []) fn({ key: 'n', preventDefault() {}, ...extra }); };
    press({ metaKey: true });
    assert.deepEqual(win.navs, [], '别的系统上 ⊞N 不算');
    press({ ctrlKey: true });
    assert.deepEqual(win.navs, ['/a/new']);
  } finally { win.done(); }
});

test('English / 繁體：组名、一句话、行里的字跟着界面语言（银行名、账户名原样）', () => {
  let env = setup({ lang: 'en' });
  try {
    const main = env.mount();
    assert.equal(main.querySelector('h1').textContent, 'Bank accounts');
    assert.equal(byCls(main, 'acct-lead').textContent, '9 open · 2 waiting on bonuses');
    assert.equal(allCls(main, 'group-h')[0].textContent, 'Waiting on a bonus');
    assert.deepEqual(look(rowOf(main, 'a_demo_chase_chk')), { title: 'Total Checking', meta: ['Chase', '…7731'], due: 'Meet by Dec 31', side: ['$300 pending'] });
    assert.deepEqual(look(rowOf(main, 'a_demo_chase_sav')), { title: 'Chase Savings', meta: ['…7745', 'Savings', 'Opened Oct 2026'], due: null, side: ['0.01%', '⏳ 118 days'] });
    assert.equal(byCls(rowOf(main, 'a_demo_citi_chk'), 'sr-only').textContent, '4 days until the known holding periods end');
    assert.equal(fid(main, 'acct-closed').textContent, 'Closed (1)');
    assert.equal(fid(main, 'acct-new').attrs['aria-label'], 'Add account');
  } finally { env.done(); }
  env = setup({ lang: 'zh-Hant-TW' });
  try {
    const main = env.mount();
    assert.equal(main.querySelector('h1').textContent, '銀行帳戶');
    assert.equal(byCls(main, 'acct-lead').textContent, '使用中 9 個 · 等開戶獎勵 2 個');
    assert.deepEqual(look(rowOf(main, 'a_demo_sofi')), { title: 'Checking & Savings', meta: ['SoFi', '…6003'], due: '等待入帳', side: ['等獎勵 $200'] });
    assert.deepEqual(look(rowOf(main, 'a_demo_ally_sav')).meta, ['…2290', '儲蓄帳戶', '2023年4月開戶']);
    assert.equal(fid(main, 'acct-closed').textContent, '已銷戶（1）');
  } finally { env.done(); }
});

test('列表的利率和账户页同一个算法：选了跟随、而且能跟随的写官网的数（不再写自己记的另一个数）', () => {
  const state = demoState();
  Object.assign(state.data.accounts.a_demo_ally_sav, { product: 'ally-savings', rateFollow: true });
  const env = setup({ state });
  try {
    const main = env.mount();
    assert.deepEqual(look(rowOf(main, 'a_demo_ally_sav')).side, ['3.20%'], '跟随官网：3.20%（自己记的 3.60% 照样留在记录里）');
    assert.equal(state.data.accounts.a_demo_ally_sav.apy, 3.6);
  } finally { env.done(); }
});

test('列表的「⏳ N 天」数到已知持有期里晚的那个：自设满了、条款还没满的照样写', () => {
  const state = demoState();
  Object.assign(state.data.accounts.a_demo_ally_sav, { openDate: '2026-06-05', bonus: { ...state.data.accounts.a_demo_ally_sav.bonus, holdMonths: 6 } });
  const env = setup({ state });
  try {
    const main = env.mount();
    assert.equal(byCls(rowOf(main, 'a_demo_ally_sav'), 'sr-only') && allCls(rowOf(main, 'a_demo_ally_sav'), 'sr-only').map(x => x.textContent).at(-1), '还有 2 天满已知的持有期');
  } finally { env.done(); }
});
