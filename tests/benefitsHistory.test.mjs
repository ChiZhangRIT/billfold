// 福利的规则时间线和以前每一期（core/benefits.js 第二版第 3 批）：哪天按哪一条（versionOn）、规则在期中间开始 / 结束时这一期跟着在那天开始 / 结束、
// 最后一期没有「下一次重置」（ends）、以后才生效的不提前用、换了周期的以前几期按各自的、往前翻页（historyPage）、改一笔（updateUse：跨月、跨年、
// 闰日，前后两期跟着重新算）、落在哪一期都不算的记录（strayUses）、哪天能记（usableOn）、已经结束的福利（endedStatuses）、产品变更前后的福利。
// 资料库换成编的卡（useCatalog），卡、日期、金额全是编的；日期一律传进去
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { blankState, normalizeCard } from '../src/core/store.js';
import { useCatalog } from '../src/core/catalog.js';
import { L } from '../src/data/l.js';
import {
  benefitDefs, benefitStatus, versionOn, historyPage, history, strayUses, usableOn, updateUse, addUse, removeUse, endedStatuses, cardStatuses,
  allStatuses, expiring, byReset, usedInYear, yearReturns,
} from '../src/core/benefits.js';

const T0 = 1_790_000_000_000;
let clock = T0;
const now = () => (clock += 1000);
const W = (start, end) => ({ start, end });
const nm = en => L(en, en, en);
const prod = (id, fee, benefits) => ({
  id, issuer: 'amex', name: id, short: id, network: 'amex', kind: 'personal', fee, program: 'mr', face: ['#333333', '#111111'],
  earn: [{ rate: 1, cats: ['other'] }], benefits, perks: [], sources: [], verified: '', asOf: '2026-06',
});
const CATALOG = [
  prod('t-line', 250, [
    // 按月改成按季（7 月 1 日起）、额度 7 月 15 日起涨（期中间开始）、年底结束、明年才有的、前一条忘了写 until 的
    { key: 'swap', name: nm('Swap'), value: 10, period: 'month', until: '2026-06-30' },
    { key: 'swap', name: nm('Swap'), value: 30, period: 'quarter', from: '2026-07-01' },
    { key: 'mid', name: nm('Mid'), value: 10, period: 'month', until: '2026-07-14' },
    { key: 'mid', name: nm('Mid'), value: 20, period: 'month', from: '2026-07-15' },
    { key: 'last', name: nm('Last'), value: 100, period: 'half', until: '2026-12-31' },
    { key: 'late', name: nm('Late'), value: 25, period: 'quarter', from: '2027-01-01' },
    { key: 'loose', name: nm('Loose'), value: 5, period: 'month' },
    { key: 'loose', name: nm('Loose'), value: 8, period: 'month', from: '2026-11-01' },
    { key: 'night', name: nm('Night'), count: 1, period: 'cardYear', afterAnniv: true, worth: 300 },
  ]),
  prod('t-leap', 95, [{ key: 'yr', name: nm('Yearly'), value: 50, period: 'cardYear' }]),
  // 产品变更：t-old → t-new（2026-03-01）。shared 两张都有（接着算），oldonly 只有旧的，newonly 只有新的
  prod('t-old', 95, [
    { key: 'shared', name: nm('Shared'), value: 10, period: 'month' },
    { key: 'oldonly', name: nm('Old only'), value: 50, period: 'year' },
  ]),
  prod('t-new', 395, [
    { key: 'shared', name: nm('Shared'), value: 20, period: 'month' },
    { key: 'newonly', name: nm('New only'), value: 100, period: 'quarter' },
  ]),
];
useCatalog(CATALOG);
after(() => useCatalog());

function world() {
  const s = blankState();
  const put = (id, rec) => (s.data.cards[id] = normalizeCard({ createdAt: T0, updatedAt: T0, status: 'active', ...rec }, id));
  put('c_line', { product: 't-line', openDate: '2025-04-10' });
  put('c_leap', { product: 't-leap', openDate: '2024-02-29' });
  put('c_pc', { product: 't-new', openDate: '2024-05-20', changes: [{ key: 'pc_1', date: '2026-03-01', from: 't-old', fromName: 'Old', note: '' }] });
  put('c_bare', { product: 't-line', openDate: '' });
  return s;
}
const card = (s, id) => s.data.cards[id];
const def = (s, id, key) => benefitDefs(card(s, id)).find(d => d.key === key);
const st = (s, id, key, day) => benefitStatus(s, card(s, id), def(s, id, key), day);
const use = (s, cardId, benefit, date, amount) => {
  const u = addUse(s, { card: cardId, benefit, date, amount }, now());
  assert.ok(u, `${cardId} ${benefit} ${date}`);
  return u;
};
const page = (s, id, key, day, n) => historyPage(s, card(s, id), def(s, id, key), day, n);
const strays = (s, id, key, day) => strayUses(s, card(s, id), def(s, id, key), day).map(x => [x.use.date, x.why]);

test('哪天按哪一条：from ≤ 那天 ≤ until，重叠的取 from 最晚的；前一条忘了写 until，新的那天起旧的就不算了', () => {
  const s = world();
  const swap = def(s, 'c_line', 'swap'), loose = def(s, 'c_line', 'loose');
  assert.equal(versionOn(swap, '2026-06-30').value, 10);
  assert.equal(versionOn(swap, '2026-07-01').value, 30);
  assert.equal(versionOn(def(s, 'c_line', 'late'), '2026-12-31'), null);
  assert.equal(versionOn(swap, 'nope'), null);
  assert.deepEqual([versionOn(loose, '2026-10-31').value, versionOn(loose, '2026-11-01').value], [5, 8]);
  const oct = st(s, 'c_line', 'loose', '2026-10-15');
  assert.deepEqual([oct.cap, oct.win, oct.resets], [5, W('2026-10-01', '2026-10-31'), '2026-11-01'], '旧的那条到新的前一天为止，接着重置');
});

test('规则在期中间开始：这一期从那天开始（7 月 1–14 日按 $10、15–31 日按 $20 是两期），以前记的按日期落在当时那一期', () => {
  const s = world();
  use(s, 'c_line', 'mid', '2026-07-10', 10);
  use(s, 'c_line', 'mid', '2026-07-20', 5);
  const a = st(s, 'c_line', 'mid', '2026-07-05'), b = st(s, 'c_line', 'mid', '2026-07-20');
  assert.deepEqual([a.cap, a.win, a.resets, a.used, a.left], [10, W('2026-07-01', '2026-07-14'), '2026-07-15', 10, 0]);
  assert.deepEqual([b.cap, b.win, b.resets, b.used, b.left], [20, W('2026-07-15', '2026-07-31'), '2026-08-01', 5, 15]);
  assert.deepEqual(history(s, card(s, 'c_line'), def(s, 'c_line', 'mid'), '2026-08-02', 3).map(p => [p.win.start, p.win.end, p.cap, p.used]),
    [['2026-07-15', '2026-07-31', 20, 5], ['2026-07-01', '2026-07-14', 10, 10], ['2026-06-01', '2026-06-30', 10, 0]]);
});

test('换了周期（按月 → 按季）：这一期按季，以前几期 6 月以前还是一个月一期、额度按当时的', () => {
  const s = world();
  use(s, 'c_line', 'swap', '2026-06-20', 10);
  use(s, 'c_line', 'swap', '2026-08-03', 12);
  const q = st(s, 'c_line', 'swap', '2026-10-05');
  assert.deepEqual([q.cap, q.win, q.used], [30, W('2026-10-01', '2026-12-31'), 0]);
  assert.deepEqual(history(s, card(s, 'c_line'), def(s, 'c_line', 'swap'), '2026-10-05', 3).map(p => [p.win.start, p.win.end, p.cap, p.used]),
    [['2026-07-01', '2026-09-30', 30, 12], ['2026-06-01', '2026-06-30', 10, 10], ['2026-05-01', '2026-05-31', 10, 0]]);
});

test('福利结束：最后一期没有「下一次重置」（resets null，ends 是最后一天，还有几天照算）；快到期照样提醒；过了就是 ended（不列，卡片页「已结束」里能看以前的）', () => {
  const s = world();
  use(s, 'c_line', 'last', '2026-08-01', 40);
  const x = st(s, 'c_line', 'last', '2026-12-03');
  assert.deepEqual([x.state, x.win, x.resets, x.ends, x.daysLeft, x.left], ['ok', W('2026-07-01', '2026-12-31'), null, '2026-12-31', 29, 60]);
  const rows = allStatuses(s, '2026-12-03').filter(r => r.card.id === 'c_line');
  assert.ok(expiring(rows, '2026-12-03').some(r => r.status.def.key === 'last'), '还剩 $60、12 月 31 日以后就没了');
  const g = byReset(rows).find(gr => gr.rows.some(r => r.status.def.key === 'last'));
  assert.equal(g.resets, '2027-01-01', '和 1 月 1 日重置的放一组（同一天以后用不了）');
  const y = st(s, 'c_line', 'last', '2027-01-02');
  assert.deepEqual([y.state, y.ends, y.daysLeft, y.uses.length], ['ended', '2026-12-31', null, 0]);
  assert.ok(!cardStatuses(s, card(s, 'c_line'), '2027-01-02').some(z => z.def.key === 'last'));
  assert.deepEqual(endedStatuses(s, card(s, 'c_line'), '2027-01-02').map(z => z.def.key), ['last'], '已结束的福利列出来（中间换了额度、接着有的不算）');
  assert.deepEqual(page(s, 'c_line', 'last', '2027-01-02', 2).rows.map(p => [p.win.start, p.used]), [['2026-07-01', 40], ['2026-01-01', 0]]);
  assert.equal(page(s, 'c_line', 'last', '2027-01-02', 2).more, true, '2025 年下半年（开卡那一期）还有');
});

test('以后才开始的福利：notYet（starts 是哪天开始），不提前用、没有以前几期；记在开始以前的那一笔不在任何一期里', () => {
  const s = world();
  const x = st(s, 'c_line', 'late', '2026-12-03');
  assert.deepEqual([x.state, x.starts, x.win, x.resets, x.daysLeft], ['notYet', '2027-01-01', null, null, null]);
  assert.deepEqual(page(s, 'c_line', 'late', '2026-12-03').rows, []);
  use(s, 'c_line', 'late', '2026-12-01', 25);
  assert.deepEqual(strays(s, 'c_line', 'late', '2026-12-03'), [['2026-12-01', 'off']]);
  const jan = st(s, 'c_line', 'late', '2027-01-02');
  assert.deepEqual([jan.state, jan.win, jan.used], ['ok', W('2027-01-01', '2027-03-31'), 0]);
});

test('往前翻页：每次 n 期，more 说更早的还有；翻到开卡那一期为止；没填开卡日期的到记过的最早一笔那一期（不会一直翻到 1900 年）', () => {
  const s = world();
  const p1 = page(s, 'c_line', 'loose', '2026-12-03', 8);
  assert.deepEqual([p1.rows.length, p1.rows[0].win.start, p1.rows[7].win.start, p1.more], [8, '2026-11-01', '2026-04-01', true]);
  const all = page(s, 'c_line', 'loose', '2026-12-03', 100);
  assert.deepEqual([all.rows.length, all.rows.at(-1).win.start, all.more], [20, '2025-04-01', false], '2025 年 4 月开卡：到那个月');
  assert.deepEqual(page(s, 'c_line', 'loose', '2026-12-03', 20).more, false);
  assert.deepEqual(page(s, 'c_bare', 'loose', '2026-12-03').rows, [], '没填开卡日期、也没记过');
  use(s, 'c_bare', 'loose', '2026-09-09', 5);
  assert.deepEqual(page(s, 'c_bare', 'loose', '2026-12-03').rows.map(p => p.win.start), ['2026-11-01', '2026-10-01', '2026-09-01']);
  const row = page(s, 'c_bare', 'loose', '2026-12-03').rows[2];
  assert.deepEqual([row.version.value, row.uses.map(u => u.date)], [5, ['2026-09-09']], '每一期带着那一条和记的每一笔');
});

test('改一笔：id、卡、福利、记的时候不变；改日期跨月、跨年，前后两期的用了 / 还剩、今年回报跟着变；金额日期不对、删掉的 → null；没变不盖新时间', () => {
  const s = world();
  const u = use(s, 'c_line', 'loose', '2026-12-31', 8);
  assert.deepEqual([st(s, 'c_line', 'loose', '2026-12-31').used, usedInYear(s, card(s, 'c_line'), 2026)], [8, 8]);
  const moved = updateUse(s, u.id, { date: '2027-01-01' }, now());
  assert.deepEqual([moved.id, moved.card, moved.benefit, moved.createdAt, moved.amount, moved.date], [u.id, 'c_line', 'loose', u.createdAt, 8, '2027-01-01']);
  assert.deepEqual([st(s, 'c_line', 'loose', '2026-12-31').used, st(s, 'c_line', 'loose', '2026-12-31').left], [0, 8], '12 月那一期还回去了');
  assert.deepEqual([st(s, 'c_line', 'loose', '2027-01-15').used, st(s, 'c_line', 'loose', '2027-01-15').left], [8, 0]);
  assert.deepEqual([usedInYear(s, card(s, 'c_line'), 2026), usedInYear(s, card(s, 'c_line'), 2027)], [0, 8]);
  assert.equal(yearReturns(s, '2027-01-15').find(r => r.card.id === 'c_line').used, 8);
  const at = s.data.usage[u.id].updatedAt;
  assert.equal(updateUse(s, u.id, { date: '2027-01-01', amount: '8.00', note: '' }, now()).updatedAt, at, '内容没变');
  assert.equal(updateUse(s, u.id, { amount: '$6.5', note: '补记' }, now()).amount, 6.5);
  assert.equal(s.data.usage[u.id].note, '补记');
  assert.equal(updateUse(s, u.id, { amount: 0 }, now()), null);
  assert.equal(updateUse(s, u.id, { date: '2027-02-30' }, now()), null);
  assert.equal(s.data.usage[u.id].date, '2027-01-01', '不对的什么也不改');
  removeUse(s, u.id, now());
  assert.equal(updateUse(s, u.id, { amount: 1 }, now()), null);
  assert.equal(updateUse(s, 'u_nope', { amount: 1 }, now()), null);
});

test('闰日：2 月 29 日开的卡，平年的卡年从 2 月 28 日起；记在 2028-02-29 的算 2028 年那一个卡年；改到 2 月 28 日落到上一个卡年', () => {
  const s = world();
  const y27 = st(s, 'c_leap', 'yr', '2027-06-01');
  assert.deepEqual([y27.win, y27.resets], [W('2027-02-28', '2028-02-28'), '2028-02-29']);
  const u = use(s, 'c_leap', 'yr', '2028-02-29', 50);
  const y28 = st(s, 'c_leap', 'yr', '2028-03-01');
  assert.deepEqual([y28.win, y28.used], [W('2028-02-29', '2029-02-27'), 50]);
  updateUse(s, u.id, { date: '2028-02-28' }, now());
  assert.deepEqual([st(s, 'c_leap', 'yr', '2028-03-01').used, history(s, card(s, 'c_leap'), def(s, 'c_leap', 'yr'), '2028-03-01', 1)[0].used], [0, 50]);
  assert.equal(usableOn(card(s, 'c_leap'), def(s, 'c_leap', 'yr'), '2024-02-28'), false, '开卡以前');
  assert.equal(usableOn(card(s, 'c_leap'), def(s, 'c_leap', 'yr'), '2024-02-29'), true);
});

test('落在哪一期都不算的记录：日期认不出、早于开卡、那天没有这个福利、记成了这一期以后、续卡后才发的记在了开卡那一年、卡年没有周年日；改好日期就回到那一期', () => {
  const s = world();
  use(s, 'c_line', 'night', '2025-06-01', 1);                // 开卡那一年（2025-04-10 – 2026-04-09）：续卡后才发的
  use(s, 'c_line', 'night', '2026-05-01', 1);                // 正常
  use(s, 'c_line', 'loose', '2025-01-01', 5);                // 早于开卡
  const later = use(s, 'c_line', 'loose', '2027-03-01', 5);  // 这一期（12 月）以后
  use(s, 'c_line', 'last', '2027-02-01', 5);                 // 那天已经没有了
  s.data.usage.u_bad = { id: 'u_bad', card: 'c_line', benefit: 'loose', date: '3/1', amount: 5, note: '', createdAt: T0, updatedAt: T0 };
  assert.deepEqual(strays(s, 'c_line', 'night', '2026-12-03'), [['2025-06-01', 'first']]);
  assert.deepEqual(strays(s, 'c_line', 'loose', '2026-12-03'), [['2027-03-01', 'later'], ['2025-01-01', 'early'], ['3/1', 'date']]);
  assert.deepEqual(strays(s, 'c_line', 'last', '2026-12-03'), [['2027-02-01', 'off']]);
  updateUse(s, later.id, { date: '2026-12-02' }, now());
  assert.deepEqual(strays(s, 'c_line', 'loose', '2026-12-03').map(x => x[1]), ['early', 'date']);
  assert.equal(st(s, 'c_line', 'loose', '2026-12-03').used, 5);
  use(s, 'c_bare', 'night', '2026-05-01', 1);
  assert.deepEqual(strays(s, 'c_bare', 'night', '2026-12-03'), [['2026-05-01', 'anchor']], '按卡年、没填开卡日期');
  const line = card(s, 'c_line');
  assert.deepEqual(['2027-01-05', '2026-12-31', '2025-04-09', '2025-04-10', 'x'].map(d => usableOn(line, def(s, 'c_line', 'last'), d)), [false, true, false, true, false]);
});

test('产品变更：换之前那张卡的福利算到换的前一天（以后 ended、记的不丢）；两张都有的接着算（换的那天按新的额度）；新卡的从换的那天起', () => {
  const s = world();
  const c = card(s, 'c_pc');
  assert.deepEqual(benefitDefs(c).map(d => d.key), ['shared', 'newonly', 'oldonly'], '现在这张卡的在前，旧卡才有的接在后面');
  use(s, 'c_pc', 'oldonly', '2026-01-15', 50);
  use(s, 'c_pc', 'oldonly', '2026-04-01', 10);
  use(s, 'c_pc', 'shared', '2026-02-10', 10);
  assert.deepEqual([st(s, 'c_pc', 'oldonly', '2026-02-27').state, st(s, 'c_pc', 'oldonly', '2026-02-27').win, st(s, 'c_pc', 'oldonly', '2026-02-27').ends],
    ['ok', W('2026-01-01', '2026-02-28'), '2026-02-28']);
  assert.equal(st(s, 'c_pc', 'oldonly', '2026-12-03').state, 'ended');
  assert.deepEqual(endedStatuses(s, c, '2026-12-03').map(x => x.def.key), ['oldonly']);
  assert.deepEqual(page(s, 'c_pc', 'oldonly', '2026-12-03', 2).rows.map(p => [p.win.start, p.win.end, p.used]), [['2026-01-01', '2026-02-28', 50], ['2025-01-01', '2025-12-31', 0]]);
  assert.deepEqual(strays(s, 'c_pc', 'oldonly', '2026-12-03'), [['2026-04-01', 'off']], '换了以后记的那一笔不在任何一期里（能找到、改掉）');
  const feb = st(s, 'c_pc', 'shared', '2026-02-15'), mar = st(s, 'c_pc', 'shared', '2026-03-15');
  assert.deepEqual([feb.cap, feb.resets, feb.used, mar.cap, mar.win], [10, '2026-03-01', 10, 20, W('2026-03-01', '2026-03-31')]);
  const nw = st(s, 'c_pc', 'newonly', '2026-03-10');
  assert.deepEqual([nw.win, st(s, 'c_pc', 'newonly', '2026-02-10').state, st(s, 'c_pc', 'newonly', '2026-02-10').starts], [W('2026-03-01', '2026-03-31'), 'notYet', '2026-03-01']);
  assert.deepEqual(page(s, 'c_pc', 'newonly', '2026-05-01').rows.map(p => p.win.start), ['2026-03-01'], '新卡的季度从换的那天起');
});

test('审查发现的：4 年一次的福利已经结束，最近用过的那一段算以前（不是「不在任何一期里」）；后一条有 until、前一条没有的，后一条结束以后不会回到前一条；中间开始的规则按月份给额度时看整个季度的第一个月', () => {
  useCatalog([prod('t-edge', 95, [
    { key: 'ge', name: nm('GE'), value: 100, period: '4y', until: '2026-06-30' },
    { key: 'ab', name: nm('AB'), value: 10, period: 'quarter' },
    { key: 'ab', name: nm('AB'), value: 20, period: 'quarter', from: '2024-01-01', until: '2024-12-31' },
    { key: 'mq', name: nm('MQ'), value: 10, period: 'quarter', until: '2026-11-16' },
    { key: 'mq', name: nm('MQ'), value: 30, values: { '10': 40 }, period: 'quarter', from: '2026-11-17' },
  ])]);
  try {
    const s = blankState();
    s.data.cards.c_e = normalizeCard({ createdAt: T0, updatedAt: T0, status: 'active', product: 't-edge', openDate: '2020-01-10' }, 'c_e');
    use(s, 'c_e', 'ge', '2026-03-01', 100);
    assert.equal(st(s, 'c_e', 'ge', '2026-12-03').state, 'ended');
    assert.deepEqual(page(s, 'c_e', 'ge', '2026-12-03').rows.map(p => [p.win.start, p.used]), [['2026-03-01', 100]]);
    assert.deepEqual(strays(s, 'c_e', 'ge', '2026-12-03'), []);
    const ab = def(s, 'c_e', 'ab');
    assert.equal(versionOn(ab, '2023-06-01').value, 10);
    assert.equal(versionOn(ab, '2024-06-01').value, 20);
    assert.equal(versionOn(ab, '2025-06-15'), null, '前一条在 2024 年就被截断了：不会又算回去');
    const x = st(s, 'c_e', 'ab', '2025-06-15');
    assert.deepEqual([x.state, x.ends, x.resets], ['ended', '2024-12-31', null]);
    const mq = st(s, 'c_e', 'mq', '2026-11-20');
    assert.deepEqual([mq.win, mq.cap], [W('2026-11-17', '2026-12-31'), 40], '10–12 月那一季按 10 月的额度');
  } finally { useCatalog(CATALOG); }
});
