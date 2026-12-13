// 用哪张卡（core/earn.js）：积分估值（默认、改过的、恢复默认、返现不让改）、一张卡在一个类别用哪条规则（上级类别、other、一样大取具体的）、
// 在用的卡怎么排（每美元几美分、boost、关掉 / 删掉 / 没连资料库的不列、一样大按卡名）、卡片页「怎么攒点」的顺序。
// 资料库换成编的几张卡（useCatalog），真实资料以后改了倍数这里不跟着坏；积分的默认估值从 PROGRAMS 读，要固定的数时在设置里写明
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { normalizeState, deletedRecord } from '../src/core/store.js';
import { useCatalog, product } from '../src/core/catalog.js';
import { PROGRAMS } from '../src/data/catalog.js';
import { cppDefault, cppOf, setCpp, ruleFor, bestCards, earnRows, capShared } from '../src/core/earn.js';

const T0 = 1_800_000_000_000;
/** 编的一张资料库的卡（只填 earn.js 用得到的，别的给个样子） */
const P = (id, program, earn, f = {}) => ({
  id, issuer: 'amex', name: `Example ${id} Card`, short: id, network: 'visa', kind: 'personal', fee: 0, program,
  face: ['#222222', '#444444'], earn, benefits: [], perks: [], sources: [], verified: '', asOf: '2026-06', ...f,
});
const FAKE = [
  P('t-hotel', 'hilton', [
    { rate: 14, cats: ['hilton'] }, { rate: 7, cats: ['flights'] }, { rate: 7, cats: ['dining'] }, { rate: 3, cats: ['other'] },
  ]),
  P('t-travel', 'ur', [
    { rate: 8, cats: ['portal'], portal: true }, { rate: 3, cats: ['travel'] }, { rate: 3, cats: ['dining'] }, { rate: 1, cats: ['other'] },
  ]),
  P('t-cash', 'cash', [{ rate: 3, cats: ['dining', 'groceries'] }, { rate: 2, cats: ['online'] }, { rate: 1.5, cats: ['other'] }]),
  P('t-flat', 'cash', [{ rate: 2, cats: ['other'] }]),
  P('t-mr', 'mr', [{ rate: 2, cats: ['other'] }]),
  // 两条 other：刷实体卡 1%、Apple Pay 2%（规则的顺序故意打乱）
  P('t-two', 'apple', [{ rate: 1, cats: ['other'], note: 'card' }, { rate: 3, cats: ['apple'] }, { rate: 2, cats: ['other'], note: 'pay' }]),
  // 上级类别和 other 一样大：取类别更具体的那条
  P('t-tie', 'ur', [{ rate: 2, cats: ['other'], note: 'base' }, { rate: 2, cats: ['travel'], note: 'travel' }]),
  P('t-empty', 'ur', []),
  P('t-weird', 'no-such-program', [{ rate: 5, cats: ['other'] }]),
  // 有上限的：超过以后按下一条（基础 1%）；只有一条带上限的「其他消费」（后面没有能用的规则）；两条规则共用一个上限
  P('t-cap', 'cash', [{ key: 'g3', rate: 3, cats: ['groceries'], limit: { usd: 6000, per: 'year' } }, { rate: 1, cats: ['other'] }]),
  P('t-capall', 'cash', [{ key: 'all2', rate: 2, cats: ['other'], limit: { usd: 50000, per: 'year' } }]),
  P('t-capkey', 'cash', [{ key: 'c3', rate: 3, cats: ['gas'], limit: { key: 'k', usd: 2500, per: 'quarter' } },
    { key: 'g2', rate: 2, cats: ['gas', 'groceries'], limit: { key: 'k', usd: 2500, per: 'quarter' } }, { rate: 1, cats: ['other'] }]),
];
useCatalog(FAKE);
after(() => useCatalog());

const card = (id, prod, f = {}) => ({ id, product: prod, status: 'active', updatedAt: T0, ...f });
/** 编的几张卡放进 state；cpp 给了时直接写进同步的设置（固定的估值，不跟着资料库的默认变） */
function stateWith(cards, cpp = {}) {
  const s = normalizeState({ app: 'billfold', v: 1, data: { cards: Object.fromEntries(cards.map(c => [c.id, c])) } });
  for (const [k, v] of Object.entries(cpp)) s.settings['cpp.' + k] = v;
  return s;
}
/** 在用的、消费中的、AU、有 boost 的、关掉的、删掉的、没连资料库的、资料库里没有的卡（全是编的） */
const wallet = (cpp = { ur: 1.5, hilton: 0.5 }) => stateWith([
  card('c_hotel', 't-hotel'),
  card('c_travel', 't-travel', { status: 'spending' }),
  card('c_travel_au', 't-travel', { au: true, ending: '0002' }),
  card('c_cash', 't-cash', { boost: 75 }),
  card('c_flat', 't-flat', { status: 'closed' }),
  deletedRecord(card('c_gone', 't-hotel'), T0),
  card('c_custom', '', { name: 'Hand-made card' }),
  card('c_missing', 'not-in-catalog'),
], cpp);
const ids = rows => rows.map(r => r.card.id);

// ---------- 积分估值 ----------
test('cppDefault：资料库 PROGRAMS 的 cpp；不认识的积分 → null', () => {
  assert.equal(cppDefault('ur'), PROGRAMS.ur.cpp);
  assert.equal(cppDefault('hilton'), PROGRAMS.hilton.cpp);
  assert.equal(cppDefault('cash'), 1);
  assert.equal(cppDefault('no-such-program'), null);
  assert.equal(cppDefault('toString'), null, '原型上的名字不算');
});

test('cppOf：设置里是正数就用它；0、负数、字符串、NaN、null 当没设；返现永远是 1；不认识的积分 → null', () => {
  const s = wallet({});
  assert.equal(cppOf(s, 'ur'), PROGRAMS.ur.cpp);
  s.settings['cpp.ur'] = 2.05;
  assert.equal(cppOf(s, 'ur'), 2.05);
  for (const bad of [0, -1, '1.8', NaN, Infinity, null, { v: 1 }]) {
    s.settings['cpp.ur'] = bad;
    assert.equal(cppOf(s, 'ur'), PROGRAMS.ur.cpp, String(bad));
  }
  s.settings['cpp.cash'] = 0.5;
  assert.equal(cppOf(s, 'cash'), 1, '返现就是钱');
  assert.equal(cppOf(s, 'no-such-program'), null);
});

test('setCpp：改了盖修改时间（同步按键合并）；一样的值不动；null 或者和默认一样 → 存 null（恢复默认）；不是正数、返现、不认识的不改', () => {
  const s = wallet({});
  assert.equal(setCpp(s, 'hilton', 0.62, T0 + 10), true);
  assert.equal(s.settings['cpp.hilton'], 0.62);
  assert.equal(s.settingsAt['cpp.hilton'], T0 + 10);
  assert.equal(cppOf(s, 'hilton'), 0.62);
  assert.equal(setCpp(s, 'hilton', 0.62, T0 + 20), false, '一样的值');
  assert.equal(s.settingsAt['cpp.hilton'], T0 + 10);
  assert.equal(setCpp(s, 'hilton', null, T0 + 30), true);
  assert.equal(s.settings['cpp.hilton'], null, '存 null：同步到别的设备也恢复默认');
  assert.equal(s.settingsAt['cpp.hilton'], T0 + 30);
  assert.equal(cppOf(s, 'hilton'), PROGRAMS.hilton.cpp);
  assert.equal(setCpp(s, 'ur', PROGRAMS.ur.cpp + 0.4, T0 + 40), true);
  assert.equal(setCpp(s, 'ur', PROGRAMS.ur.cpp, T0 + 50), true, '改回默认值');
  assert.equal(s.settings['cpp.ur'], null, '和默认一样当没改：资料库以后调默认值时跟着变');
  assert.equal(setCpp(s, 'ihg', null, T0 + 60), false, '本来就是默认');
  assert.ok(!('cpp.ihg' in s.settingsAt));
  for (const bad of [0, -0.5, NaN, Infinity, '1.2']) assert.equal(setCpp(s, 'ur', /** @type {any} */ (bad), T0 + 70), false, String(bad));
  assert.equal(setCpp(s, 'cash', 0.8, T0 + 80), false, '返现不让改');
  assert.equal(setCpp(s, 'no-such-program', 1, T0 + 90), false);
  assert.ok(!('cpp.cash' in s.settings) && !('cpp.no-such-program' in s.settings));
});

// ---------- 一张卡在一个类别 ----------
test('ruleFor：类别自己的规则；没有就看上级（hilton → hotels → travel），再没有用 other；取最大的', () => {
  const hotel = product('t-hotel'), travel = product('t-travel');
  const r = ruleFor(hotel, 'hilton');
  assert.deepEqual(r && [r.rate, r.rule], [14, hotel.earn[0]], '返回资料里的那条规则本身');
  assert.equal(ruleFor(hotel, 'hotels')?.rate, 3, 'hilton 是 hotels 的下级，不是上级：订别家酒店是 other');
  assert.equal(ruleFor(hotel, 'marriott')?.rate, 3);
  assert.equal(ruleFor(hotel, 'flights')?.rate, 7);
  assert.equal(ruleFor(hotel, 'dining')?.rate, 7);
  assert.equal(ruleFor(hotel, 'groceries')?.rate, 3);
  assert.equal(ruleFor(travel, 'hilton')?.rule, travel.earn[1], 'hilton → hotels → travel 的 3x');
  assert.equal(ruleFor(travel, 'flights')?.rate, 3);
  assert.equal(ruleFor(travel, 'travel')?.rate, 3);
  assert.equal(ruleFor(travel, 'groceries')?.rate, 1);
  assert.equal(ruleFor(product('t-cash'), 'amazon')?.rate, 2, 'amazon → online');
  assert.equal(ruleFor(product('t-cash'), 'no-such-category')?.rate, 1.5, '不认识的类别用 other');
});

test('ruleFor：发卡行旅行网站的倍数写在 portal 类别里，只出现在 portal；other 比具体的大时用 other；一样大取更具体的', () => {
  const travel = product('t-travel');
  assert.equal(ruleFor(travel, 'portal')?.rate, 8);
  assert.equal(ruleFor(travel, 'hotels')?.rate, 3, '酒店不算 Chase Travel 的 8x');
  assert.equal(ruleFor(product('t-hotel'), 'portal')?.rate, 3, '没有 portal 规则的卡用 other');
  assert.equal(ruleFor(product('t-two'), 'dining')?.rule.note, 'pay', '两条 other 取大的');
  assert.equal(ruleFor(product('t-two'), 'apple')?.rate, 3);
  assert.equal(ruleFor(product('t-tie'), 'hotels')?.rule.note, 'travel', '一样大：上级 travel 比 other 具体');
  assert.equal(ruleFor(product('t-tie'), 'dining')?.rule.note, 'base');
});

test('ruleFor：没有资料、没有规则、规则坏了 → null', () => {
  assert.equal(ruleFor(null, 'dining'), null);
  assert.equal(ruleFor(undefined, 'dining'), null);
  assert.equal(ruleFor(product('t-empty'), 'dining'), null);
  assert.equal(ruleFor(/** @type {any} */ ({ earn: [{ rate: 0, cats: ['other'] }, { rate: 2, cats: 'other' }, null] }), 'dining'), null);
});

// ---------- 在用的卡怎么排 ----------
test('bestCards：每美元几美分 = 倍数 × 每点美分 × (1 + boost/100)，从大到小；关掉、删掉、没连资料库、资料库里没有的不列', () => {
  const s = wallet();
  const rows = bestCards(s, 'dining');
  assert.deepEqual(rows.map(r => [r.card.id, r.rate, r.unit, r.program, r.cpp, r.cents]), [
    ['c_cash', 3, 'pct', 'cash', 1, 5.25],           // 3% × 1.75（Preferred Rewards 75%）
    ['c_travel', 3, 'x', 'ur', 1.5, 4.5],            // 消费中的卡也算
    ['c_travel_au', 3, 'x', 'ur', 1.5, 4.5],         // AU 卡也算；一样大按尾号
    ['c_hotel', 7, 'x', 'hilton', 0.5, 3.5],
  ]);
  assert.equal(rows[1].rule, product('t-travel')?.earn[2]);
  assert.equal(rows[1].card, s.data.cards.c_travel, '给的是卡本身');
});

test('bestCards：改了估值跟着变；返现不受估值影响', () => {
  const s = wallet();
  setCpp(s, 'hilton', 1, T0 + 1);
  assert.deepEqual(bestCards(s, 'dining').map(r => [r.card.id, r.cents]), [['c_hotel', 7], ['c_cash', 5.25], ['c_travel', 4.5], ['c_travel_au', 4.5]]);
  const hilton = bestCards(s, 'hilton');
  assert.deepEqual(hilton.map(r => [r.card.id, r.cents]), [['c_hotel', 14], ['c_travel', 4.5], ['c_travel_au', 4.5], ['c_cash', 2.625]]);
  s.settings['cpp.cash'] = 3;
  assert.equal(bestCards(s, 'dining').find(r => r.card.id === 'c_cash')?.cents, 5.25);
});

test('bestCards：一样划算按卡名（自己起的名字 → 资料库短名），再按尾号（数字按大小）、id', () => {
  const s = stateWith([
    card('c_b', 't-flat', { name: 'beta' }),
    card('c_a', 't-flat', { name: 'Alpha' }),
    card('c_z2', 't-flat', { ending: '9' }),
    card('c_z1', 't-flat', { ending: '10' }),
    card('c_y', 't-tie'),
  ], { ur: 1 });
  // t-flat 2% × 1¢、t-tie other 2x × 1¢：都是 2¢；没起名字的用短名 t-flat、t-tie
  assert.deepEqual(ids(bestCards(s, 'groceries')), ['c_a', 'c_b', 'c_z2', 'c_z1', 'c_y']);
});

test('bestCards：浮点零头不影响「一样大」（3 × 0.1 和 2 × 0.15 都是 0.3¢，按卡名排）', () => {
  const s = stateWith([card('c_1', 't-travel', { name: 'Zed' }), card('c_2', 't-mr', { name: 'Abe' })], { ur: 0.1, mr: 0.15 });
  assert.deepEqual(bestCards(s, 'dining').map(r => [r.card.id, r.cents]), [['c_2', 0.3], ['c_1', 0.3]]);
});

test('bestCards：积分不认识的卡不列（估不出值）；没有卡 → []', () => {
  assert.deepEqual(bestCards(stateWith([card('c_w', 't-weird'), card('c_e', 't-empty')]), 'dining'), []);
  assert.deepEqual(bestCards(normalizeState({}), 'dining'), []);
});

// ---------- 卡片页「怎么攒点」 ----------
test('earnRows：按倍数从大到小，只写着 other 的放最后（几条 other 也按大小），一样大照资料里的顺序；cents 含 boost', () => {
  const s = wallet();
  const travel = earnRows(s, s.data.cards.c_travel);
  assert.deepEqual(travel.map(r => [r.rate, r.rule.cats.join(), r.unit, r.cents]), [[8, 'portal', 'x', 12], [3, 'travel', 'x', 4.5], [3, 'dining', 'x', 4.5], [1, 'other', 'x', 1.5]]);
  assert.deepEqual(earnRows(s, s.data.cards.c_cash).map(r => [r.rate, r.unit, r.cents]), [[3, 'pct', 5.25], [2, 'pct', 3.5], [1.5, 'pct', 2.625]]);
  const two = stateWith([card('c_t', 't-two')]);
  assert.deepEqual(earnRows(two, two.data.cards.c_t).map(r => [r.rate, r.rule.note || '']), [[3, ''], [2, 'pay'], [1, 'card']]);
});

test('earnRows：没连资料库、资料库里没有、没有规则 → []；积分不认识时 cents 是 null', () => {
  const s = wallet();
  assert.deepEqual(earnRows(s, s.data.cards.c_custom), []);
  assert.deepEqual(earnRows(s, s.data.cards.c_missing), []);
  assert.deepEqual(earnRows(s, /** @type {any} */ (card('c_x', 't-empty'))), []);
  assert.deepEqual(earnRows(s, /** @type {any} */ (null)), []);
  assert.deepEqual(earnRows(s, /** @type {any} */ (card('c_w', 't-weird'))).map(r => [r.rate, r.cents]), [[5, null]]);
});

test('capShared：上限是不是几类合用的（「用哪张卡」写「和别的类别合计」）', () => {
  const lim = { usd: 1500, per: 'quarter' };
  const cases = [
    [{ key: 'a', rate: 3, cats: ['groceries'], limit: lim }, false, '只有一类'],
    [{ key: 'a', rate: 3, cats: ['groceries'] }, false, '没有上限'],
    [{ key: 'a', rate: 3, cats: ['groceries'], limit: { ...lim, key: 'shared' } }, true, '几条规则共用（limit.key）'],
    [{ key: 'a', rate: 3, cats: ['groceries', 'gas'], limit: lim }, true, '一条写了好几类'],
    [{ key: 'a', rate: 2, cats: ['other'], limit: lim }, true, '其他消费：所有消费加起来'],
    [{ key: 'a', rate: 5, cats: [], limit: lim, pick: { per: 'quarter', n: 2 } }, true, '每期自己选两类'],
    [{ key: 'a', rate: 5, cats: [], limit: lim, pick: { per: 'quarter' } }, true, '轮换的（n 没写，最多 3 类）'],
    [{ key: 'a', rate: 5, cats: [], limit: lim, pick: { per: 'quarter', n: 1 } }, false, '只选一类'],
    [{ key: 'a', rate: 5, cats: [], limit: lim, pick: { per: 'quarter', n: 1, also: { gas: ['ev'] } } }, true, '一个选项含好几类'],
  ];
  for (const [rule, want, why] of cases) assert.equal(capShared(/** @type {any} */ (rule)), want, why);
});

test('bestCards 的 after：上限用完以后这一类按几倍算，只从结构化的规则算（排在后面、不共用这个上限、自己没用完的下一条）；算不出 → null', () => {
  const day = '2026-12-10';
  const s = stateWith([card('c_cap', 't-cap'), card('c_all', 't-capall'), card('c_key', 't-capkey')]);
  const row = (cat, id) => bestCards(s, cat, day).find(r => r.card.id === id);
  assert.deepEqual([row('groceries', 'c_cap').rate, row('groceries', 'c_cap').after], [3, { rate: 1, cents: 1 }], '超过以后按基础的 1%');
  assert.deepEqual([row('groceries', 'c_all').rate, row('groceries', 'c_all').after], [2, null], '后面没有别的规则：不写数');
  assert.deepEqual([row('gas', 'c_key').rate, row('gas', 'c_key').after], [3, { rate: 1, cents: 1 }], '共用一个上限的 2x 也用完了：跳过它');
  assert.equal(row('dining', 'c_cap').after, null, '没有上限的那条：不算');
  // 这一期的上限记成用完了：已经按下一条排，那一条没有上限，也就没有「超过以后」
  s.data.cards.c_cap.caps = { g3: { start: '2026-01-01', spent: 6000, full: false } };
  assert.deepEqual([row('groceries', 'c_cap').rate, row('groceries', 'c_cap').cap, row('groceries', 'c_cap').after], [1, null, null]);
});


test('有起止日的倍数按日期切换；缺日期不用限期倍数，详情与排名一致', () => {
  useCatalog([P('t-dated', 'cash', [
    { rate: 5, cats: ['travel'], until: '2026-12-31' },
    { rate: 4, cats: ['flights'], from: '2027-01-01' },
    { rate: 1, cats: ['other'] },
  ])]);
  try {
    const s = stateWith([card('c_dated', 't-dated')]), c = s.data.cards.c_dated;
    assert.equal(bestCards(s, 'flights', '2026-12-31')[0].rate, 5);
    assert.equal(bestCards(s, 'flights', '2027-01-01')[0].rate, 4);
    assert.equal(bestCards(s, 'hotels', '2027-01-01')[0].rate, 1);
    assert.equal(bestCards(s, 'hotels')[0].rate, 1);
    assert.deepEqual(earnRows(s, c, '2027-01-01').map(r => r.rate), [4, 1]);
    assert.deepEqual(earnRows(s, c).map(r => r.rate), [1]);
  } finally { useCatalog(FAKE); }
});
