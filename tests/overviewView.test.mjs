// 概览（views/overview.js）在假 DOM 里：三个数、需要处理（链接、天数、颜色）、快到期的福利（点了调记一笔的面板，这里是假的）、常用类别、
// Chase 5/24、今年回报；只有账户没有卡时、第一次打开（欢迎卡片）、同步标签只在手机上、在浏览器标签页里打开时的提醒；ov.item.* 每一种的写法。
// 资料库换成编的（tests/fixtures/demo.mjs 的 demoCatalog，再给 Marriott Brilliant 编几项福利）；数据是编的演示数据，「今天」是 2026-12-03
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { blankState, normalizeRecord, deletedRecord } from '../src/core/store.js';
import { useCatalog } from '../src/core/catalog.js';
import { L } from '../src/data/l.js';
import { h } from '../src/ui/dom.js';
import { setLang, t } from '../src/i18n.js';
import * as overview from '../src/views/overview.js';
import { tabNoteKind, clipText } from '../src/views/overview.js';
import { Element, all, find, installDom } from './helpers/dom.mjs';
import { demoCatalog, demoState, DEMO_DAY } from './fixtures/demo.mjs';

// Marriott Brilliant 的三项福利（演示数据里记过这几项）：餐饮额度每月、房券按卡年（按张数，值 $400）、Global Entry 4 年一次
const BRILLIANT_BENEFITS = [
  { key: 'dining', name: L('Dining credit', '餐饮额度', '餐飲額度'), value: 25, period: 'month' },
  { key: 'fna', name: L('Free night', '免费房晚', '免費住宿券'), count: 1, period: 'cardYear', worth: 400 },
  { key: 'ge', name: L('Global Entry credit', 'Global Entry 额度', 'Global Entry 額度'), value: 120, period: '4y' },
];
useCatalog(demoCatalog.map(p => (p.id === 'amex-marriott-brilliant' ? { ...p, benefits: BRILLIANT_BENEFITS } : p)));
after(() => { useCatalog(); setLang('zh-Hans'); });

const cls = (el, c) => (el.className || el.attrs.class || '').split(' ').includes(c);
const byCls = (root, c) => find(root, el => cls(el, c));
const allCls = (root, c) => all(root, el => cls(el, c));
const text = el => (el ? el.textContent : null);
/** 一节（sec-<id>） */
const secOf = (main, id) => main.querySelector('#sec-' + id);

/** 假的 ctx：navigate、setLocal 记下来；记一笔的面板是假的（记下打开了哪张卡的哪一项）；layout 能换 */
function setup({ state = demoState(), lang = 'zh-Hans', layout = 'phone', local = {}, deps = {} } = {}) {
  const dom = installDom();
  setLang(lang);
  const env = { ...dom, navs: [], opened: [], locals: [], listeners: {}, lay: layout };
  const ctx = env.ctx = {
    t, lang: () => lang, today: () => DEMO_DAY, layout: () => env.lay, state, local: { tabNoteOff: false, ...local },
    navigate: (p) => env.navs.push(p),
    setLocal: (p) => { env.locals.push(p); Object.assign(ctx.local, p); },
    syncBadge: () => h('a.sync-badge', { href: '#/settings/sync' }, '未开同步'),
    on: (ev, fn) => { (env.listeners[ev] ||= []).push(fn); return () => {}; },
  };
  env.main = new Element('section');
  const openUsage = (c, id, key, opts) => { env.opened.push([c === ctx, id, key]); env.onClose = opts && opts.onClose; return { close() {}, refresh() {} }; };
  overview.render(env.main, { name: 'overview' }, ctx, { openUsage, ...deps });
  env.emit = (ev, arg) => (env.listeners[ev] || []).forEach(fn => fn(arg));
  env.done = () => dom.restore();
  return env;
}
const stats = main => allCls(main, 'ov-stat').map(a => [a.attrs.href, text(byCls(a, 'ov-stat-label')), text(byCls(a, 'ov-stat-num')), allCls(a, 'ov-stat-sub').map(text)]);
/** 待办的每一行：[链接, 名字, 那行字, 右边的天数, 天数的颜色] */
const items = main => allCls(main, 'ov-item').map(a => {
  const d = byCls(a, 'ov-days');
  return [a.attrs.href, text(byCls(a, 'rec-title')), text(byCls(a, 'ov-item-text')), text(d), d ? (cls(d, 'hot') ? 'hot' : cls(d, 'warn') ? 'warn' : '') : null];
});

test('有数据：最上面一行「用哪张卡」、大标题「概览」和同步标签；六节的顺序', () => {
  const env = setup();
  try {
    const bar = env.main.children[0];
    assert.ok(cls(bar, 'top-bar'), '吸顶的栏是第一个');
    const toEarn = find(bar, el => el.tag === 'a');
    assert.deepEqual([toEarn.attrs.href, text(toEarn)], ['#/earn', '用哪张卡']);
    assert.ok(find(toEarn, el => cls(el, 'ic-spark')), '图标是两颗星');
    toEarn.fire('click');
    assert.deepEqual(env.navs, ['/earn']);
    const head = env.main.children[1];
    assert.equal(head.tag, 'header');
    assert.equal(text(head.querySelector('h1')), '概览');
    assert.ok(byCls(head, 'sync-badge'), '手机上大标题旁边是同步标签');
    assert.deepEqual(all(env.main, el => cls(el, 'sec')).map(s => s.id), ['sec-needs', 'sec-soon', 'sec-earn', 'sec-s524', 'sec-returns']);
    assert.deepEqual(all(env.main, el => cls(el, 'sec')).map(s => text(s.querySelector('h2'))), ['需要处理', '快到期的福利', '用哪张卡', 'Chase 5/24', '今年回报']);
    assert.equal(byCls(env.main, 'ov-welcome'), undefined, '有数据就不是欢迎卡片');
  } finally { env.done(); }
});

test('三个数：在用几张、年费合计；5/24 现在几张、算上 AU 几张；福利这一期还剩多少、几项没用完。整块是链接', () => {
  const env = setup();
  try {
    assert.deepEqual(stats(env.main), [
      ['#/cards', '在用的卡', '10', ['年费 $645/年']],
      ['#/cards', 'Chase', '5/24', ['算上 AU 6 张']],
      // 餐饮额度这个月剩 $15（免运费券按张数，只算项数）：整数美元
      ['#/benefits', '福利还剩', '$15', ['2 项没用完']],
    ]);
    const [cards, s524, ben] = allCls(env.main, 'ov-stat');
    assert.equal(cards.tag, 'a');
    cards.fire('click');
    ben.fire('click');
    assert.deepEqual(env.navs, ['/cards', '/benefits'], '在点按里马上换页');
    // 5/24 那一块不换页：焦点给下面「Chase 5/24」那一节的标题
    s524.fire('click');
    assert.deepEqual(env.navs, ['/cards', '/benefits']);
    const title = secOf(env.main, 's524').querySelector('h2');
    assert.equal(env.doc.activeElement, title);
    assert.equal(title.tabIndex, -1);
  } finally { env.done(); }
});

test('需要处理：过了的在前，每行是那张卡 / 那个账户的链接；卡用短名；右边还有几天 / 过了几天（过了的琥珀 / 红），没有日子的不写', () => {
  const env = setup();
  try {
    assert.deepEqual(items(env.main), [
      ['#/a/a_demo_bmo_mm', 'Premier Money Market', '自设持有期已满', '过了 10 天', 'warn'],
      ['#/c/c_demo_ink', 'Ink Business Preferred', '已花够，90k points 还没到账（11月24日截止）', '过了 9 天', 'hot'],
      ['#/a/a_demo_ally_sav', 'Online Savings', '看一下利率有没有降', '过了 6 天', 'warn'],
      ['#/a/a_demo_citi_chk', 'Regular Checking', '12月7日满自设持有期', '还有 4 天', ''],
      ['#/c/c_demo_hyatt', 'World of Hyatt', '前 2 个月餐饮多给 2 倍 12月20日结束', '还有 17 天', ''],
      ['#/c/c_demo_brilliant', 'Marriott Brilliant', '年费扣之前打电话问挽留优惠', '还有 25 天', ''],
      ['#/a/a_demo_chase_chk', 'Total Checking', '开户奖励 $300 · 12月31日前达标', '还有 28 天', ''],
      ['#/c/c_demo_brilliant', 'Marriott Brilliant', '年费 $550 · 大约 2027年1月9日扣', '还有 37 天', ''],
      ['#/c/c_demo_hyatt', 'World of Hyatt', '30k Hyatt Points · 还差 $1,150 · 2027年1月20日截止', '还有 48 天', ''],
      ['#/c/c_demo_store', 'Maple & Pine Store Card', '$50 statement credit · 截止日待填（条件不是从开卡日起算）', null, null],
      ['#/a/a_demo_sofi', 'Checking & Savings', '开户奖励 $200 · 等入账', null, null],
      ['#/review', '2 项要复核', '到账待确认、旧版推断的、笔记里的建议……', null, null],
    ]);
    // 左边的图标按种类：开卡奖励过期了、过了预计到账、截止日待填是感叹号，安全关户是盾牌、offer 附带的权益快结束是钟、提醒是铃、开户奖励和年费是钱，要复核的是勾
    assert.deepEqual(allCls(env.main, 'ov-ic').map(el => /ic-(\w+)/.exec(el.children[0].attrs.class)[1]),
      ['shield', 'alert', 'bell', 'shield', 'clock', 'bell', 'coin', 'coin', 'card', 'alert', 'coin', 'check']);
    assert.ok(allCls(env.main, 'ov-ic').every(el => el.children[0].attrs['aria-hidden'] === 'true'), '图标是装饰：那行字说清楚了');
    const rows = allCls(env.main, 'ov-item');
    assert.ok(rows.every(a => a.tag === 'a' && cls(a, 'go') && a.parent.tag === 'li'), '整行是链接，在列表里');
    assert.equal(new Set(rows.map(a => a.dataset.fid)).size, rows.length, '每行的 data-fid 不重复：重画后焦点放得回去');
    rows[1].fire('click');
    rows[4].fire('click');
    rows.at(-1).fire('click');
    assert.deepEqual(env.navs, ['/c/c_demo_ink', '/c/c_demo_hyatt', '/review']);
  } finally { env.done(); }
});

test('需要处理：今天的写「今天」（琥珀）；什么都没有时一句话', () => {
  const s = blankState();
  // 年费今天扣（周年日就是今天）
  s.data.cards.c_t1 = normalizeRecord('cards', { id: 'c_t1', name: 'Today Card', fee: 95, openDate: '2025-12-03', updatedAt: 1 });
  let env = setup({ state: s });
  try {
    assert.deepEqual(items(env.main), [['#/c/c_t1', 'Today Card', '年费 $95 · 大约 12月3日扣', '今天', 'warn']]);
  } finally { env.done(); }
  const quiet = blankState();
  quiet.data.accounts.a_t1 = normalizeRecord('accounts', { id: 'a_t1', name: 'Plain Savings', bank: 'Some Bank', kind: 'savings', openDate: '2020-01-01', updatedAt: 1 });
  env = setup({ state: quiet });
  try {
    assert.equal(allCls(env.main, 'ov-item').length, 0);
    assert.equal(text(byCls(secOf(env.main, 'needs'), 'ov-none')), '现在没有要处理的事。');
  } finally { env.done(); }
});

test('快到期的福利：31 天内重置、还没用完的（还剩多少、卡的短名 · 哪天重置，31 天以内不写年份），点了打开记一笔的面板；组名右边「全部福利」', () => {
  const env = setup();
  try {
    const sec = secOf(env.main, 'soon');
    const rows = allCls(sec, 'ov-ben');
    assert.deepEqual(rows.map(b => [text(byCls(b, 'rec-title')), text(byCls(b, 'rec-sub')), text(byCls(b, 'ov-left'))]), [
      ['免运费券', 'Maple & Pine Store Card · 1月1日重置', '剩 2 张'],
      ['餐饮额度', 'Marriott Brilliant · 1月1日重置', '剩 $15'],
    ]);
    assert.ok(rows.every(b => b.tag === 'button' && b.attrs.type === 'button'), '点了不换页，是按钮');
    assert.ok(rows.every(b => byCls(b, 'cface') && byCls(b, 'cface').attrs['aria-hidden'] === 'true'), '小卡面是装饰');
    rows[0].fire('click');
    rows[1].fire('click');
    assert.deepEqual(env.opened, [[true, 'c_demo_store', 'x_demo_ship'], [true, 'c_demo_brilliant', 'dining']], 'openUsage(ctx, 卡, 福利的 key)');
    // 面板关了：焦点回到这一行；这一行不在了（记完用完了，重画以后没有它）给这一节的标题
    env.onClose();
    assert.equal(env.doc.activeElement, rows[1]);
    rows[1].remove();
    env.onClose();
    assert.equal(env.doc.activeElement, sec.querySelector('h2'));
    assert.equal(sec.querySelector('h2').tabIndex, -1);
    const more = byCls(sec, 'ov-more');
    assert.deepEqual([more.tag, more.attrs.href, text(more)], ['a', '#/benefits', '全部福利']);
    more.fire('click');
    assert.deepEqual(env.navs, ['/benefits']);
    assert.equal(byCls(sec, 'group-foot'), undefined, '不到 6 项：下面不说「还有几项」');
  } finally { env.done(); }
});

test('快到期的券：60 天内到期的一张一行（卡 · 哪天到期，右边 1 张），和快到期的福利按还能用到哪天排在一起；点了打开那一项（券的面板）；三个数里算一项', () => {
  // 这一项要是券（voucher: true）：不是券的福利上的券不列
  useCatalog(demoCatalog.map(p => (p.id === 'amex-marriott-brilliant' ? { ...p, benefits: BRILLIANT_BENEFITS.map(b => (b.key === 'fna' ? { ...b, voucher: true } : b)) } : p)));
  const s = demoState();
  const v = (id, expires, used = '') => normalizeRecord('vouchers', { id, createdAt: 1, updatedAt: 1, card: 'c_demo_brilliant', benefit: 'fna', issued: '2026-01-10', expires, used });
  s.data.vouchers = { v_soon: v('v_soon', '2026-12-20'), v_later: v('v_later', '2027-01-25'), v_far: v('v_far', '2027-03-01'), v_used: v('v_used', '2026-12-10', '2026-11-01') };
  const env = setup({ state: s });
  try {
    const sec = secOf(env.main, 'soon');
    assert.deepEqual(allCls(sec, 'ov-ben').map(b => [b.dataset.fid, text(byCls(b, 'rec-title')), text(byCls(b, 'rec-sub')), text(byCls(b, 'ov-left'))]), [
      ['ov-vch-v_soon', '免费房晚', 'Marriott Brilliant · 12月20日到期', '1 张'],
      ['ov-ben-c_demo_store-x_demo_ship', '免运费券', 'Maple & Pine Store Card · 1月1日重置', '剩 2 张'],
      ['ov-ben-c_demo_brilliant-dining', '餐饮额度', 'Marriott Brilliant · 1月1日重置', '剩 $15'],
      ['ov-vch-v_later', '免费房晚', 'Marriott Brilliant · 1月25日到期', '1 张'],
    ], '88 天以后的、用过的不列');
    allCls(sec, 'ov-vch')[0].fire('click');
    assert.deepEqual(env.opened, [[true, 'c_demo_brilliant', 'fna']]);
    const ben = stats(env.main).find(x => x[0] === '#/benefits');
    assert.equal(ben[3][0], t('ov.statBenItems', { n: 2 + 3 }), '两项没用完的福利 + 三张能用的券');
  } finally {
    env.done();
    useCatalog(demoCatalog.map(p => (p.id === 'amex-marriott-brilliant' ? { ...p, benefits: BRILLIANT_BENEFITS } : p)));
  }
});

test('快到期的福利：最多列 6 项，多的下面说还有几项；一项也没有时一句话', () => {
  const s = demoState();
  const cfu = s.data.cards.c_demo_flex;
  cfu.extra = [1, 2, 3, 4, 5].map(i => ({ key: 'x_m' + i, name: '每月额度 ' + i, value: 10, count: null, period: 'month', note: '' }));
  let env = setup({ state: s });
  try {
    const sec = secOf(env.main, 'soon');
    assert.equal(allCls(sec, 'ov-ben').length, 6);
    assert.equal(text(byCls(sec, 'group-foot')), '还有 1 项快到期，在福利页里看。');
  } finally { env.done(); }
  const none = demoState();
  for (const u of Object.values(none.data.usage)) u.deleted = true;             // 没记过：餐饮额度这期全剩着、Global Entry 没用过……
  none.data.cards.c_demo_brilliant.hidden = ['dining', 'ge'];                      // ……但都隐藏了（房券 1 月 9 日才重置，不算快到期）
  none.data.cards.c_demo_store.extra = [];
  env = setup({ state: none });
  try {
    const sec = secOf(env.main, 'soon');
    assert.equal(allCls(sec, 'ov-ben').length, 0);
    assert.equal(text(byCls(sec, 'ov-none')), '31 天内没有要重置、还没用完的福利。');
    assert.ok(byCls(sec, 'ov-more'), '「全部福利」照样在');
  } finally { env.done(); }
});

test('用哪张卡：常用的八个类别，点了去「用哪张卡」那一类', () => {
  const env = setup();
  try {
    const chips = allCls(secOf(env.main, 'earn'), 'chip');
    assert.deepEqual(chips.map(a => [a.tag, a.attrs.href, text(a)]), [
      ['a', '#/earn?c=dining', '餐饮'], ['a', '#/earn?c=groceries', '超市'], ['a', '#/earn?c=gas', '加油'], ['a', '#/earn?c=travel', '旅行'],
      ['a', '#/earn?c=hotels', '酒店'], ['a', '#/earn?c=flights', '机票'], ['a', '#/earn?c=online', '网购'], ['a', '#/earn?c=other', '其他'],
    ]);
    chips[2].fire('click');
    assert.deepEqual(env.navs, ['/earn?c=gas']);
  } finally { env.done(); }
});

test('Chase 5/24：一句总的；计入的卡按出坑日排（短名、出坑日、还剩几个月；AU、关掉的标出来），点了进那张卡；哪天起降到 4 张', () => {
  const env = setup();
  try {
    const sec = secOf(env.main, 's524');
    assert.equal(text(byCls(sec, 'ov-524-now')), '现在 5/24（算上 AU 是 6/24）');
    const rows = allCls(sec, 'ov-524-row');
    assert.deepEqual(rows.map(a => [a.attrs.href, text(byCls(a, 'rec-title')), allCls(a, 'pill').map(text), text(byCls(a, 'rec-sub')), text(byCls(a, 'ov-days'))]), [
      ['#/c/c_demo_brilliant', 'Marriott Brilliant', [], '2027年1月9日出坑', '还剩 1 个月'],
      ['#/c/c_demo_active', 'Active Cash', [], '2027年1月15日出坑', '还剩 1 个月'],
      ['#/c/c_demo_deltaplat', 'Delta Platinum', ['已关卡'], '2027年2月17日出坑', '还剩 2 个月'],
      ['#/c/c_demo_aeroplan_au', 'Aeroplan (AU)', ['AU'], '2027年10月6日出坑', '还剩 10 个月'],
      ['#/c/c_demo_store', 'Maple & Pine Store Card', [], '2028年6月12日出坑', '还剩 18 个月'],
      ['#/c/c_demo_hyatt', 'World of Hyatt', [], '2028年10月20日出坑', '还剩 22 个月'],
    ]);
    assert.equal(text(byCls(sec, 'group-foot')), '2027年1月9日起降到 4 张');
    rows[3].fire('click');
    assert.deepEqual(env.navs, ['/c/c_demo_aeroplan_au']);
  } finally { env.done(); }
});

test('Chase 5/24：不到 5 张、没有 AU 时三个数写「不到 5 张」，那一节不写哪天降到 4 张；5 张以上没有 AU 时写哪天起 4 张', () => {
  const few = demoState();
  for (const id of ['c_demo_deltaplat', 'c_demo_store', 'c_demo_aeroplan_au']) few.data.cards[id].deleted = true;
  let env = setup({ state: few });
  try {
    assert.deepEqual(stats(env.main)[1], ['#/cards', 'Chase', '3/24', ['不到 5 张']]);
    const sec = secOf(env.main, 's524');
    assert.equal(text(byCls(sec, 'ov-524-now')), '现在 3/24');
    assert.equal(allCls(sec, 'ov-524-row').length, 3);
    assert.equal(byCls(sec, 'group-foot'), undefined);
  } finally { env.done(); }
  const noAU = demoState();
  noAU.data.cards.c_demo_aeroplan_au.deleted = true;
  env = setup({ state: noAU });
  try {
    assert.deepEqual(stats(env.main)[1], ['#/cards', 'Chase', '5/24', ['2027年1月9日起 4 张']]);
  } finally { env.done(); }
});

test('今年回报：有年费的在用的卡（年费大的在前）：年费、今年用了多少福利、进度条（读屏念全句），用够了写「已回本」', () => {
  const env = setup();
  try {
    const rows = allCls(secOf(env.main, 'returns'), 'ov-ret');
    // Brilliant：餐饮额度 $78.50 + Global Entry $120 + 房券 1 张 × $400
    assert.deepEqual(rows.map(a => [a.attrs.href, text(byCls(a, 'rec-title')), text(byCls(a, 'rec-sub')), allCls(a, 'pill').map(text)]), [
      ['#/c/c_demo_brilliant', 'Marriott Brilliant', '年费 $550 · 今年用了 $598.50 福利', ['已回本']],
      ['#/c/c_demo_hyatt', 'World of Hyatt', '年费 $95 · 今年用了 $0 福利', []],
    ]);
    const meters = rows.map(a => byCls(a, 'meter'));
    assert.deepEqual(meters.map(m => [m.attrs.role, m.attrs['aria-valuenow'], m.attrs['aria-valuemax'], m.attrs['aria-label']]), [
      ['progressbar', '550', '550', 'Marriott Brilliant：今年用了 $598.50 福利，年费 $550'],
      ['progressbar', '0', '95', 'World of Hyatt：今年用了 $0 福利，年费 $95'],
    ]);
    assert.ok(cls(meters[0], 'meter-ok'), '回本了是绿的');
  } finally { env.done(); }
});

test('只有账户、没有卡：三个数是 0，福利、5/24 写一句，没有「今年回报」', () => {
  const s = blankState();
  s.data.accounts.a_t1 = normalizeRecord('accounts', { id: 'a_t1', name: 'Plain Savings', bank: 'Some Bank', kind: 'savings', openDate: '2020-01-01', updatedAt: 1 });
  const env = setup({ state: s });
  try {
    assert.deepEqual(stats(env.main), [
      ['#/cards', '在用的卡', '0', ['没有年费']],
      ['#/cards', 'Chase', '0/24', ['不到 5 张']],
      ['#/benefits', '福利还剩', '$0', ['没有要追踪的福利']],
    ]);
    assert.equal(text(byCls(secOf(env.main, 'soon'), 'ov-none')), '31 天内没有要重置、还没用完的福利。');
    assert.equal(text(byCls(secOf(env.main, 's524'), 'ov-524-now')), '现在 0/24');
    assert.equal(allCls(env.main, 'ov-524-row').length, 0);
    assert.equal(secOf(env.main, 'returns'), null, '没有有年费的卡：这一节不显示');
  } finally { env.done(); }
});

test('第一次打开（没有卡也没有账户；删掉的不算）：上面这些换成欢迎卡片，三个按钮去添加信用卡、添加账户、从 Notion 导入；已经有数据的从多设备同步、从备份恢复过来', () => {
  const s = blankState();
  s.data.cards.c_gone = deletedRecord(normalizeRecord('cards', { id: 'c_gone', name: 'Gone', updatedAt: 1 }), 5);
  const env = setup({ state: s });
  try {
    const w = byCls(env.main, 'ov-welcome');
    assert.ok(w, '欢迎卡片');
    assert.equal(text(w.querySelector('h2')), '欢迎使用钱夹');
    assert.equal(w.attrs['aria-labelledby'], w.querySelector('h2').id);
    const links = all(w, el => el.tag === 'a');
    assert.deepEqual(links.map(a => [a.attrs.href, text(a)]), [['#/c/new', '添加信用卡'], ['#/a/new', '添加账户'], ['#/settings/data', '从 Notion 导入'],
      ['#/settings/sync', '多设备同步'], ['#/settings/data', '从备份恢复']]);
    assert.ok(cls(links[0], 'primary'), '添加信用卡是主要的那个');
    assert.equal(text(byCls(w, 'ov-welcome-have')), '已经有数据：多设备同步 · 从备份恢复');
    links[0].fire('click');
    links[2].fire('click');
    links[3].fire('click');
    links[4].fire('click');
    assert.deepEqual(env.navs, ['/c/new', '/settings/data', '/settings/sync', '/settings/data']);
    assert.equal(byCls(env.main, 'ov-stats'), undefined);
    assert.equal(all(env.main, el => cls(el, 'sec')).length, 0, '没有别的几节');
    assert.equal(text(env.main.querySelector('h1')), '概览', '大标题、右上角照样在');
    assert.ok(find(env.main.children[0], el => el.tag === 'a' && el.attrs.href === '#/earn'));
  } finally { env.done(); }
});

test('同步标签只在手机上（宽屏侧栏有一个）；换布局时就地重画，焦点还在同一个链接上', () => {
  const env = setup({ layout: 'side' });
  try {
    assert.equal(byCls(env.main, 'sync-badge'), undefined);
    const link = allCls(env.main, 'ov-item')[2];
    link.focus();
    env.lay = 'phone';
    env.emit('layout', 'phone');
    assert.ok(byCls(env.main.children[1], 'sync-badge'), '换到手机：标题旁边出现');
    assert.equal(env.main.children.filter(c => cls(c, 'top-bar')).length, 1, '重画不重复');
    const again = env.doc.activeElement;
    assert.notEqual(again, link, '是新画的那个');
    assert.equal(again.dataset.fid, link.dataset.fid);
    assert.ok(env.main.contains(again));
  } finally { env.done(); }
});

test('在浏览器标签页里打开（iPhone、Mac 的 Safari）：最上面说一句；「知道了」以后这台设备上不再说，焦点给大标题', () => {
  const iphone = { standalone: false, platform: 'iPhone', userAgent: 'Mozilla/5.0 (iPhone) Version/26.0 Mobile Safari/605.1.15', maxTouchPoints: 5 };
  const env = setup({ deps: { nav: iphone, matchMedia: () => ({ matches: false }) } });
  try {
    const note = byCls(env.main, 'tab-note');
    assert.equal(note.attrs.role, 'note');
    assert.equal(text(note.querySelector('p')), t('ov.tabNote'));
    find(note, el => el.tag === 'button').fire('click');
    assert.deepEqual(env.locals, [{ tabNoteOff: true }]);
    assert.equal(byCls(env.main, 'tab-note'), undefined);
    assert.equal(env.doc.activeElement, env.main.querySelector('h1'));
  } finally { env.done(); }
  const off = setup({ local: { tabNoteOff: true }, deps: { nav: iphone, matchMedia: () => ({ matches: false }) } });
  try { assert.equal(byCls(off.main, 'tab-note'), undefined, '点过「知道了」'); } finally { off.done(); }
  const safariUA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 15_0) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Safari/605.1.15';
  assert.equal(tabNoteKind({ platform: 'MacIntel', userAgent: safariUA, maxTouchPoints: 0 }, () => ({ matches: false })), 'mac');
  assert.equal(tabNoteKind({ platform: 'MacIntel', userAgent: safariUA, maxTouchPoints: 0 }, () => ({ matches: true })), null, '程序坞上的 App');
  assert.equal(tabNoteKind({ ...iphone, standalone: true }, () => ({ matches: false })), null, '主屏幕上的 App');
  assert.equal(tabNoteKind({ platform: 'MacIntel', userAgent: 'Mozilla/5.0 (Macintosh) Chrome/140.0 Safari/537.36', maxTouchPoints: 0 }, () => ({ matches: false })), null, 'Mac 上别的浏览器没有「添加到程序坞」');
  assert.equal(tabNoteKind(null, undefined), null);
});

test('英文、繁体：天数和每一行的字跟着语言（日期也是）', () => {
  let env = setup({ lang: 'en' });
  try {
    const rows = items(env.main);
    assert.deepEqual(rows[1], ['#/c/c_demo_ink', 'Ink Business Preferred', 'Spend met, 90k points not posted (due Nov 24)', '9 days ago', 'hot']);
    assert.deepEqual(rows[3].slice(2, 4), ['Your holding period ends Dec 7', 'in 4 days']);
    assert.deepEqual(rows[4].slice(2, 4), ['前 2 个月餐饮多给 2 倍 ends Dec 20', 'in 17 days'], '权益的名字是自己写的，不翻译');
    assert.deepEqual(rows[8].slice(2, 4), ['30k Hyatt Points · $1,150 to go · due Jan 20, 2027', 'in 48 days']);
    assert.deepEqual(rows.at(-1).slice(1, 3), ['2 items to review', 'Bonuses to confirm, guesses from the old version, suggestions from notes…']);
    assert.deepEqual(stats(env.main)[1], ['#/cards', 'Chase', '5/24', ['6 with AU cards']]);
    assert.equal(text(byCls(secOf(env.main, 's524'), 'group-foot')), 'Down to 4/24 on Jan 9, 2027');
  } finally { env.done(); }
  env = setup({ lang: 'zh-Hant-TW' });
  try {
    const rows = items(env.main);
    assert.deepEqual(rows[1].slice(2, 4), ['已達消費門檻，90k points 還沒入帳（11月24日截止）', '過了 9 天']);
    assert.equal(rows[0][2], '自訂持有期已滿');
    assert.equal(text(byCls(secOf(env.main, 's524'), 'ov-524-now')), '目前 5/24（算上附卡是 6/24）');
  } finally { env.done(); }
});

test('ov.item.*：按 met、date 空不空、days 正负写不同的句子（vars 照 core/overview.js 的样子）', () => {
  const dom = installDom();
  try {
    setLang('zh-Hans');
    const sub = { name: 'X', offer: '80k points', spend: '$4,000', spent: '$1,000', left: '$3,000', met: false, date: '1月20日', days: 48, n: 48 };
    assert.equal(t('ov.item.sub', sub), '80k points · 还差 $3,000 · 1月20日截止');
    assert.equal(t('ov.item.sub', { ...sub, met: true, left: '$0' }), '已花够，等 80k points 到账');
    assert.equal(t('ov.item.sub', { ...sub, offer: '', spend: '', left: '', date: '', days: null, n: null }), '开卡奖励', '什么都没写：只说是开卡奖励');
    assert.equal(t('ov.item.subMissed', { ...sub, days: -3, n: 3 }), '80k points · 1月20日截止时还差 $3,000');
    assert.equal(t('ov.item.subMissed', { ...sub, left: '', spend: '', days: -3, n: 3 }), '80k points · 1月20日截止，还没标记到账');
    assert.equal(t('ov.item.subMissed', { ...sub, met: true, days: -3, n: 3 }), '已花够，80k points 还没到账（1月20日截止）');
    assert.equal(t('ov.item.fee', { name: 'X', fee: '$95', date: '1月9日', days: 37, n: 37 }), '年费 $95 · 大约 1月9日扣');
    const acc = { name: 'X', amount: '$300', req: '直存', payBy: '', stage: 'meet', date: '12月31日', days: 28, n: 28 };
    assert.equal(t('ov.item.accBonus', acc), '开户奖励 $300 · 12月31日前达标');
    assert.equal(t('ov.item.accBonus', { ...acc, stage: 'past', days: -2, n: 2 }), '开户奖励 $300 · 12月31日达标截止，还没到账');
    assert.equal(t('ov.item.accBonus', { ...acc, stage: 'pay', date: '2月16日', days: 75, n: 75 }), '开户奖励 $300 · 预计 2月16日前到账', '过了达标截止、在等预计到账');
    assert.equal(t('ov.item.accBonus', { ...acc, amount: '', stage: 'wait', date: '', days: null, n: null }), '开户奖励 · 等入账');
    assert.equal(t('ov.item.accLate', { ...acc, date: '11月20日', days: -13, n: 13 }), '开户奖励 $300 · 预计 11月20日前到账，还没到');
    assert.equal(t('ov.item.subAsk', { ...sub, need: 'date', date: '', days: null, n: null }), '80k points · 截止日待填（条件不是从开卡日起算）');
    assert.equal(t('ov.item.subAsk', { ...sub, need: 'openDate', date: '', days: null, n: null }), '80k points · 缺开卡日期，算不出截止日', '缺的是开卡日期：照实说');
    const close = { name: 'X', which: 'own', terms: false, bonus: '' };
    assert.equal(t('ov.item.safe', { ...close, date: '12月7日', days: 4, n: 4 }), '12月7日满自设持有期');
    assert.equal(t('ov.item.safe', { ...close, which: 'terms', terms: true, date: '12月7日', days: 4, n: 4 }), '条款要求的持有期12月7日满');
    assert.equal(t('ov.item.safe', { ...close, which: 'both', terms: true, date: '12月7日', days: 4, n: 4 }), '12月7日满自设持有期和条款的持有期');
    assert.equal(t('ov.item.safe', { ...close, terms: false, gap: 'noLength', date: '12月3日', days: -2, n: 2 }), '自设持有期已满；条款的持有要求算不出日子', '条款记了但算不出日子：不说「都满了」');
    assert.equal(t('ov.item.safe', { ...close, date: '12月3日', days: 0, n: 0 }), '自设持有期已满', '今天就满：不说「可以关户」');
    assert.equal(t('ov.item.safe', { ...close, terms: true, bonus: 'unknown', date: '12月3日', days: 0, n: 0 }), '已知的持有期都满了；开户奖励进度待确认', '持有期和奖励分开说');
    assert.equal(t('ov.item.safe', { ...close, bonus: 'pending', date: '12月3日', days: 0, n: 0 }), '自设持有期已满；开户奖励待到账');
    assert.ok(!['可以关户', '可以銷戶'].some(x => t('ov.item.safe', { ...close, date: '12月3日', days: -3, n: 3 }).includes(x)));
    assert.equal(t('ov.reviewN', { n: 3 }), '3 项要复核');
    assert.equal(t('ov.item.reminder', { name: 'X', text: '打电话 {name}', date: '12月8日', days: 5, n: 5 }), '打电话 {name}', '提醒原样（里面的大括号不当成占位符）');
    assert.equal(t('ov.item.reminder', { name: 'X', text: '', date: '12月8日', days: 5, n: 5 }), '提醒');
    setLang('en');
    assert.equal(t('ov.item.accBonus', { ...acc, date: 'Dec 31' }), '$300 opening bonus · meet by Dec 31');
    assert.equal(t('ov.item.safe', { name: 'X', which: 'own', terms: false, bonus: '', date: 'Nov 23', days: -10, n: 10 }), 'Your holding period has ended');
    assert.deepEqual([t('ov.reviewN', { n: 1 }), t('ov.reviewN', { n: 2 })], ['1 item to review', '2 items to review']);
    assert.deepEqual([t('ov.inDays', { n: 1 }), t('ov.daysAgo', { n: 1 }), t('ov.s524Months', { n: 0 }), t('ov.s524Months', { n: 1 })], ['in 1 day', '1 day ago', 'Under a month', '1 month left']);
  } finally { setLang('zh-Hans'); dom.restore(); }
});

test('5/24 缺开卡日期的另说一句：三个数下面、「Chase 5/24」那一节都写「另有 N 张缺开卡日期」，不当成 0', () => {
  const state = demoState();
  state.data.cards.c_t_nodate = normalizeRecord('cards', { id: 'c_t_nodate', name: '编的缺日期的卡', status: 'active', openDate: '', updatedAt: 1 });
  const env = setup({ state });
  try {
    const tile = stats(env.main).find(x => x[1] === 'Chase');
    assert.ok(tile[3].includes('另有 1 张缺开卡日期'), tile[3].join(' / '));
    assert.equal(text(byCls(secOf(env.main, 's524'), 'ov-524-unknown')), '另有 1 张缺开卡日期，没算进上面的数');
  } finally { env.done(); }
});

test('5/24 有缺开卡日期的卡：方块不写「不到 5 张」「哪天起 4 张」的结论；那一节降到 4 张的日子说是只按已知的卡算', () => {
  const state = demoState();
  state.data.cards.c_t_nodate = normalizeRecord('cards', { id: 'c_t_nodate', name: '编的缺日期的卡', status: 'active', openDate: '', updatedAt: 1 });
  const env = setup({ state });
  try {
    const tile = stats(env.main).find(x => x[1] === 'Chase');
    assert.ok(!tile[3].some(x => /不到 5 张|起 4 张/.test(x)), tile[3].join(' / '));
    const foot = text(byCls(secOf(env.main, 's524'), 'group-foot'));
    assert.ok(!foot || foot.startsWith('只按开卡日期已知的卡算'), foot);
  } finally { env.done(); }
});

test('概览的年费：有年费没确认的卡，不说「没有年费」，另说几张待确认', async () => {
  const { CARDS } = await import('../src/data/catalog.js');
  const mc = CARDS.find(c => c.id === 'micro-center-insider');
  useCatalog([...demoCatalog, mc]);
  const s = demoState();
  s.data.cards.c_mc = { ...s.data.cards.c_demo_double, id: 'c_mc', product: 'micro-center-insider', name: '', fee: null, au: false, status: 'active' };
  const env = setup({ state: s });
  try {
    const cards = stats(env.main).find(x => x[0] === '#/cards');
    assert.match(cards[3][0], /^年费 \$\d[\d,]*\/年，另有 1 张待确认$/);
  } finally { env.done(); useCatalog(demoCatalog.map(p => (p.id === 'amex-marriott-brilliant' ? { ...p, benefits: BRILLIANT_BENEFITS } : p))); }
  // 只有年费没确认的卡：说几张待确认
  const only = demoState();
  for (const id of Object.keys(only.data.cards)) delete only.data.cards[id];
  only.data.cards.c_mc = { ...s.data.cards.c_mc };
  useCatalog([...demoCatalog, mc]);
  const env2 = setup({ state: only });
  try { assert.deepEqual(stats(env2.main).find(x => x[0] === '#/cards')[3], ['1 张年费待确认']); } finally { env2.done(); useCatalog(demoCatalog.map(p => (p.id === 'amex-marriott-brilliant' ? { ...p, benefits: BRILLIANT_BENEFITS } : p))); }
});

test('Chase 5/24 的出坑日：窄屏上折成两行，不截掉日期（英文、繁體比简体长；常见手机宽度下年份被截掉过）', () => {
  const css = fs.readFileSync(new URL('../css/overview.css', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  const rule = sel => { const m = new RegExp(sel.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\s*\\{([^}]*)\\}').exec(css); return m ? m[1] : ''; };
  assert.match(rule('.ov-524-row .rec-sub'), /white-space:\s*normal/);
  assert.doesNotMatch(rule('.ov-524-row .rec-sub'), /line-clamp|ellipsis/);
  // 选择器对得上结构：每一行的出坑那句就在 .rec-sub 里
  const env = setup({ lang: 'en' });
  try {
    const rows = allCls(secOf(env.main, 's524'), 'ov-524-row');
    assert.ok(rows.length && rows.every(a => /^Drops off /.test(text(byCls(a, 'rec-sub')))));
  } finally { env.done(); }
});

test('窄屏上日期不被截掉：待办里用户写的奖励、附带的权益太长只留前面一段（读屏念全文），整句不限两行，截止日期、还差多少完整；快到期的福利截卡名、哪天整段不拆、「·」跟着卡名；三种语言', () => {
  // 编的长文字：奖励在句首（还差多少、截止）、前面有「已花够，等」的、附带的权益（后面是哪天结束）；汉字按两个宽算
  const LONG = '75,000 Ultimate Rewards points plus a $300 travel credit after spending $4,000 in the first 3 months';
  const LONG_INK = '编的超长奖励：九万点数再加上一张每年都能用的免费房券和机场贵宾室通行证两张';
  const LONG_PERK = 'Earn 2x total points on dining purchases for the first two months of card membership (made up)';
  const css = fs.readFileSync(new URL('../css/overview.css', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  const rule = sel => { const m = new RegExp(sel.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\s*\\{([^}]*)\\}').exec(css); return m ? m[1] : ''; };
  assert.match(rule('.ov-item-split'), /line-clamp:\s*none/, '有用户写的字的那一行：整句不限两行');
  assert.doesNotMatch(css, /\.ov-item-mine\s*\{[^}]*nowrap/, '用户写的那段不是整块不折行（宽屏上两行放得下的不截）');
  assert.match(rule('.ov-ben-card'), /ellipsis/);
  assert.match(rule('.ov-ben-when'), /white-space:\s*nowrap/);
  // 看得见的字（读屏用的全文另放在 .sr-only 里）
  const shown = el => (cls(el, 'sr-only') ? '' : (el._text || '') + el.children.map(shown).join(''));
  for (const [lang, due] of [['zh-Hans', '截止'], ['zh-Hant-TW', '截止'], ['en', 'due ']]) {
    const state = demoState();
    state.data.cards.c_demo_hyatt.sub.offer = LONG;
    state.data.cards.c_demo_hyatt.sub.perks[0].name = LONG_PERK;
    state.data.cards.c_demo_ink.sub.offer = LONG_INK;
    state.data.cards.c_demo_brilliant.name = 'My very long personal card nickname for testing';
    const env = setup({ state, lang });
    try {
      const rows = allCls(secOf(env.main, 'needs'), 'ov-item');
      for (const [mine, what] of [[LONG, 'sub'], [LONG_INK, 'met'], [LONG_PERK, 'perk']]) {
        const row = rows.find(a => byCls(a, 'sr-only') && text(byCls(a, 'sr-only')).includes(mine));
        assert.ok(row, `${lang} ${what}：长文字的那一行，读屏念全文`);
        const sub = byCls(row, 'ov-item-text');
        assert.ok(cls(sub, 'ov-item-split'));
        const full = text(byCls(sub, 'sr-only'));
        const short = text(byCls(sub, 'ov-item-mine'));
        assert.ok(short.endsWith('…') && mine.startsWith(short.slice(0, -1)) && short.length < mine.length, `${lang} ${what}：用户写的只留前面一段 → ${short}`);
        assert.equal(shown(sub), full.replace(mine, short), `${lang} ${what}：App 写的前后两段原样都在`);
        assert.ok(find(sub, el => el.getAttribute('aria-hidden') === 'true' && el.contains(byCls(sub, 'ov-item-mine'))), '截短的那份读屏不念');
        const before = shown(sub).slice(0, shown(sub).indexOf(short)), after = shown(sub).slice(shown(sub).indexOf(short) + short.length);
        if (what === 'sub') assert.ok(after.includes(due) && /\d/.test(after), `${lang}：截止日期在后面 → ${after}`);
        if (what === 'met') assert.ok(before.trim() && after.trim(), `${lang}：前面「已花够，等」、后面「到账」都在 → ${before} / ${after}`);
        if (what === 'perk') assert.ok(/\d/.test(after), `${lang}：哪天结束在后面 → ${after}`);
      }
      // 不长的照原样写全，不另放一份
      const store = rows.find(a => text(a).includes('$50 statement credit'));
      assert.ok(store && cls(byCls(store, 'ov-item-text'), 'ov-item-split') && !byCls(store, 'sr-only'), `${lang}：短的不截`);
      const ben = allCls(secOf(env.main, 'soon'), 'ov-ben-sub');
      const dated = ben.filter(s => byCls(s, 'ov-ben-when'));
      assert.ok(dated.length >= 2, `${lang}：快到期的福利有哪天`);
      for (const s of dated) {
        assert.match(text(byCls(s, 'ov-ben-when')), /\d/);
        assert.ok(text(byCls(s, 'ov-ben-card')).endsWith(' ·'), `${lang}：「·」跟着卡名 → ${text(s)}`);
        assert.ok(!s.children.some(c => /^\s*·/.test(c.textContent)), `${lang}：没有以「·」开头的一段`);
      }
      const bce = dated.find(s => text(byCls(s, 'ov-ben-card')).startsWith('My very long'));
      assert.ok(bce, `${lang}：卡名很长的那一行也有哪天`);
    } finally { env.done(); }
    // 窗口宽（不看布局名：宽的手机布局也算）地方多：窄屏截了的中等长度（38 个汉字）写全，太长的照样截
    const wq = { matches: true, addEventListener() {}, removeEventListener() {} };
    const wide = setup({ state, lang, deps: { matchMedia: q => (/min-width: 500px/.test(q) ? wq : { matches: false }) } });
    try {
      const rows = allCls(secOf(wide.main, 'needs'), 'ov-item');
      const ink = rows.find(a => text(a).includes(LONG_INK));
      assert.ok(ink && !byCls(ink, 'sr-only') && text(byCls(ink, 'ov-item-text')).includes(LONG_INK), `${lang}：宽屏写全`);
      assert.ok(rows.some(a => byCls(a, 'sr-only') && text(byCls(a, 'sr-only')).includes(LONG)), `${lang}：宽屏上太长的照样截`);
    } finally { wide.done(); }
  }
});

test('clipText：按字素截（国旗、组合 emoji、带附加符号的字母不拆），汉字、扩展区汉字、emoji 算两个宽，半角片假名算一个；英文尽量截在词中间', () => {
  assert.equal(clipText('短的不截', 40), '短的不截');
  assert.equal(clipText('a'.repeat(40), 40), 'a'.repeat(40), '正好等于上限不截');
  const flag = clipText('a'.repeat(38) + '🇺🇸 bonus', 40);
  assert.ok(flag === 'a'.repeat(38) + '🇺🇸…', `国旗整个留着 → ${flag}`);
  const fam = clipText('a'.repeat(37) + '👨‍👩‍👧 bonus', 40);
  assert.ok(fam.endsWith('👨‍👩‍👧…') || fam === 'a'.repeat(37) + '…', `组合 emoji 不拆 → ${fam}`);
  const acc = clipText('a'.repeat(39) + 'e\u0301xyz', 40);
  assert.equal(acc, 'a'.repeat(39) + 'e\u0301…', '附加符号跟着字母');
  assert.equal(clipText('𠀀'.repeat(30), 40), '𠀀'.repeat(20) + '…', '扩展区汉字算两个宽');
  assert.equal(clipText('😀'.repeat(30), 40), '😀'.repeat(20) + '…', 'emoji 算两个宽');
  assert.equal(clipText('ｱ'.repeat(40), 40), 'ｱ'.repeat(40), '半角片假名算一个宽');
  assert.equal(clipText('汉'.repeat(21), 40), '汉'.repeat(20) + '…');
  assert.equal(clipText('75,000 Ultimate Rewards points after spending $4,000', 40), '75,000 Ultimate Rewards points after…', '截在词中间，不截半个金额');
});
