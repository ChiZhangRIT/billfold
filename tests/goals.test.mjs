// 消费达标（core/goals.js）：消费满门槛才给的奖励——不是要花掉的额度。固定门槛（一个、几个）和每满多少给一次；自然年 / 卡年到了下一期从头算，
// 条款没写什么时候重新算的（open）按用户填的起点和累计、不自动清零；按记的消费达标几次和已到账几次分开，退款改小累计不减到账、不动券；
// 每年自动到账的（deposit）默认没到账、记过一次才进福利页；AU 只列出来、不在它上面记、不复制主卡的进度；产品变更从换卡那天起算。
// 资料库换成编的卡（useCatalog），卡、日期、金额全是编的；日期一律传进去
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { blankState, normalizeCard, normalizeState, canon, mergeStates } from '../src/core/store.js';
import { useCatalog } from '../src/core/catalog.js';
import { L } from '../src/data/l.js';
import { goalDefs, goalStatus, cardGoals, goalRows, validateGoal, setGoal } from '../src/core/goals.js';
import { addVoucher, voucherRows, vouchersOf } from '../src/core/vouchers.js';
import { allStatuses } from '../src/core/benefits.js';

const T0 = 1_790_000_000_000;
let clock = T0;
const now = () => (clock += 1000);
const nm = en => L(en, en, en);
const prod = (id, more) => ({
  id, issuer: 'chase', name: id, short: id, network: 'visa', kind: 'personal', fee: 95, program: 'marriott', face: ['#333333', '#111111'],
  earn: [{ rate: 2, cats: ['other'] }], benefits: [], perks: [], sources: [], verified: '', asOf: '2026-06', ...more,
});
useCatalog([
  prod('t-hotel', {
    benefits: [{ key: 'fn', name: nm('Anniversary night'), count: 1, voucher: true, period: 'cardYear', afterAnniv: true }],
    goals: [
      { key: 'tier', name: nm('Tier from spending'), kind: 'status', period: 'year', steps: [10000, 25000], rewards: [nm('Silver tier'), nm('Gold tier')], holder: 'primary' },
      { key: 'nights', name: nm('Night credits from spending'), kind: 'eliteNight', period: 'open', every: 4000, reward: nm('1 night credit') },
      { key: 'yearly', name: nm('Yearly night credits'), kind: 'eliteNight', period: 'year', deposit: true, reward: nm('10 night credits') },
      { key: 'later', name: nm('Later tier'), kind: 'status', period: 'year', steps: [8000], rewards: [nm('Later tier')], from: '2027-01-01' },
      { key: 'cert', name: nm('Certificate from spending'), kind: 'freeNight', period: 'cardYear', steps: [15000], rewards: [nm('A free night')] },
      { key: 'gone', name: nm('Old tier'), kind: 'status', period: 'year', steps: [5000], rewards: [nm('Old')], until: '2025-12-31' },
    ],
  }),
  prod('t-up', { goals: [{ key: 'tier', name: nm('Upgrade tier'), kind: 'status', period: 'year', steps: [20000], rewards: [nm('Platinum tier')] }] }),
  prod('t-plain', {}),
  prod('t-points', { goals: [
    { key: 'lp', name: nm('Qualifying points'), kind: 'points', basis: 'loyaltyPoints', period: 'statusYear', steps: [45000, 85000, 150000], rewards: [nm('Bonus'), nm('Bonus'), nm('Bonus')] },
    { key: 'statement', name: nm('Renewal award'), kind: 'credit', period: 'statementYear', steps: [18000], rewards: [nm('Credit after renewal')] },
  ] }),
]);
after(() => useCatalog());

const DAY = '2026-12-03';
function world() {
  const s = blankState();
  const put = (id, rec) => (s.data.cards[id] = normalizeCard({ createdAt: T0, updatedAt: T0, status: 'active', ...rec }, id));
  put('c_h', { product: 't-hotel', openDate: '2024-07-14', ending: '1001' });
  put('c_au', { product: 't-hotel', openDate: '2024-07-14', ending: '1002', au: true });
  put('c_new', { product: 't-hotel', ending: '1003' });
  put('c_closed', { product: 't-hotel', openDate: '2020-03-03', status: 'closed', closeDate: '2026-05-01' });
  put('c_plain', { product: 't-plain', openDate: '2025-01-01' });
  return s;
}
const st = (s, id, key, day = DAY) => cardGoals(s.data.cards[id], day).find(x => x.goal.key === key);
const set = (s, id, key, patch, day = DAY) => setGoal(s, id, key, patch, day, now());

test('资格点数按 3 月会籍年：不按美元、自然年或周年日；闰年最后一天和跨年记录分别保留', () => {
  const s = world();
  s.data.cards.c_points = normalizeCard({ product: 't-points', openDate: '2022-09-17', status: 'active' }, 'c_points');
  assert.ok(set(s, 'c_points', 'lp', { spent: '85,000', got: 1 }, '2028-02-29'));
  let status = st(s, 'c_points', 'lp', '2028-02-29');
  assert.deepEqual(status.win, { start: '2027-03-01', end: '2028-02-29' });
  assert.equal(status.earned, 2);
  assert.equal(status.pending, 1);
  status = st(s, 'c_points', 'lp', '2028-03-01');
  assert.deepEqual(status.win, { start: '2028-03-01', end: '2029-02-28' });
  assert.equal(status.spent, null);
  assert.equal(s.data.cards.c_points.goals[0].spent, 85000, '原年度记录保留，不迁到新期');
  for (const spent of ['$85000', '85000.5', '8,50,00', -1]) assert.equal(set(s, 'c_points', 'lp', { spent }, '2028-03-01'), null, String(spent));
  assert.ok(set(s, 'c_points', 'lp', { spent: 45000 }, '2028-03-01'));
});

test('账单年度只按设置的周年日估算：缺日期不能记；自填账单起点后使用该设置，不影响旧记录', () => {
  const s = world();
  const card = normalizeCard({ product: 't-points', status: 'active' }, 'c_statement');
  s.data.cards.c_statement = card;
  assert.equal(st(s, 'c_statement', 'statement').state, 'needAnchor');
  assert.equal(set(s, 'c_statement', 'statement', { spent: 18000 }), null);
  card.openDate = '2023-05-11';
  card.anniv = '06-04';
  assert.ok(set(s, 'c_statement', 'statement', { spent: 18000 }));
  const status = st(s, 'c_statement', 'statement');
  assert.deepEqual(status.win, { start: '2026-06-04', end: '2027-06-03' });
  assert.equal(status.earned, 1);
  assert.equal(status.got, 0, '消费达标不代表已经续卡或收到奖励');
});

test('适用的规则：资料库这张卡的、没结束的（以后才开始的列出来）；没有规则的卡什么也没有', () => {
  const s = world();
  assert.deepEqual(goalDefs(s.data.cards.c_h, DAY).map(d => d.goal.key), ['tier', 'nights', 'yearly', 'later', 'cert']);
  assert.deepEqual(goalDefs(s.data.cards.c_plain, DAY), []);
  assert.equal(st(s, 'c_h', 'later').state, 'notYet');
  assert.equal(st(s, 'c_h', 'later').starts, '2027-01-01');
  assert.equal(set(s, 'c_h', 'later', { spent: 100 }), null, '还没开始的不能记');
  assert.equal(st(s, 'c_h', 'later', '2027-01-02').state, 'ok');
});

test('几个固定门槛：进度、下一个门槛给什么；达到门槛 ≠ 已到账（待到账的次数分开）；全部达到以后没有下一个', () => {
  const s = world();
  let x = st(s, 'c_h', 'tier');
  assert.deepEqual([x.state, x.spent, x.earned, x.next, x.nextReward.en, x.got, x.pending, x.done, x.unknownBasis], ['ok', null, 0, 10000, 'Silver tier', 0, 0, false, false]);
  assert.deepEqual(x.win, { start: '2026-01-01', end: '2026-12-31' });
  assert.ok(set(s, 'c_h', 'tier', { spent: '$12,300' }));
  x = st(s, 'c_h', 'tier');
  assert.deepEqual([x.spent, x.earned, x.next, x.nextReward.en, x.got, x.pending], [12300, 1, 25000, 'Gold tier', 0, 1], '达到了第一个门槛，还没到账');
  set(s, 'c_h', 'tier', { got: 1 });
  x = st(s, 'c_h', 'tier');
  assert.deepEqual([x.earned, x.got, x.pending], [1, 1, 0]);
  set(s, 'c_h', 'tier', { spent: 25000 });
  x = st(s, 'c_h', 'tier');
  assert.deepEqual([x.earned, x.next, x.nextReward, x.done, x.pending], [2, null, null, true, 1], '两个都达到：没有下一个门槛，第二个还没到账');
  assert.equal(s.data.cards.c_h.goals.length, 1, '同一期再记是改那一条');
});

test('退款：累计改小，按记的消费重新算达标几次；到账次数照用户记的不减，记过的券不删、不标用掉', () => {
  const s = world();
  const v = addVoucher(s, { card: 'c_h', benefit: 'fn', issued: '2026-07-20', expires: '2027-07-19' }, now());
  set(s, 'c_h', 'tier', { spent: 12000, got: 1 });
  set(s, 'c_h', 'tier', { spent: 9500 });
  const x = st(s, 'c_h', 'tier');
  assert.deepEqual([x.spent, x.earned, x.got, x.pending, x.next], [9500, 0, 1, 0, 10000]);
  assert.deepEqual(vouchersOf(s, 'c_h', 'fn', DAY).map(y => [y.id, y.used]), [[v.id, '']]);
  set(s, 'c_h', 'tier', { spent: '' });
  assert.equal(st(s, 'c_h', 'tier').spent, null, '清空 = 没记');
});

test('自然年到了下一期从头算：去年的记录留着，今年是新的一条', () => {
  const s = world();
  set(s, 'c_h', 'tier', { spent: 26000, got: 2 });
  const x = st(s, 'c_h', 'tier', '2027-01-05');
  assert.deepEqual([x.win.start, x.rec, x.spent, x.earned, x.got], ['2027-01-01', null, null, 0, 0]);
  set(s, 'c_h', 'tier', { spent: 3000 }, '2027-01-05');
  assert.deepEqual(s.data.cards.c_h.goals.map(r => [r.start, r.spent, r.got]).sort(), [['2026-01-01', 26000, 2], ['2027-01-01', 3000, 0]]);
  assert.equal(st(s, 'c_h', 'tier').spent, 26000, '回看 2026 年那一期照旧');
});

test('按卡年的：按周年日分期；不知道开卡日期的算不出来（不能记）', () => {
  const s = world();
  assert.deepEqual(st(s, 'c_h', 'cert').win, { start: '2026-07-14', end: '2027-07-13' });
  assert.equal(st(s, 'c_new', 'cert').state, 'needAnchor');
  assert.equal(set(s, 'c_new', 'cert', { spent: 1 }), null);
});

test('条款没写什么时候重新算的（open）：每满 4000 给一次，按用户填的起点和累计，跨年也不清零；起点能改（还是同一条）', () => {
  const s = world();
  let x = st(s, 'c_h', 'nights');
  assert.deepEqual([x.unknownBasis, x.win, x.spent, x.earned, x.next, x.done], [true, { start: '', end: '' }, null, 0, 4000, false]);
  set(s, 'c_h', 'nights', { spent: 9000, start: '2026-03-01' });
  x = st(s, 'c_h', 'nights');
  assert.deepEqual([x.win.start, x.earned, x.next, x.pending, x.nextReward.en], ['2026-03-01', 2, 12000, 2, '1 night credit']);
  const later = st(s, 'c_h', 'nights', '2027-06-01');
  assert.deepEqual([later.spent, later.earned, later.win.start], [9000, 2, '2026-03-01'], '不自动清零、不编结转');
  set(s, 'c_h', 'nights', { start: '2027-01-01', spent: 500, got: 2 }, '2027-06-01');
  assert.equal(s.data.cards.c_h.goals.length, 1, '改起点还是那一条');
  x = st(s, 'c_h', 'nights', '2027-06-01');
  assert.deepEqual([x.win.start, x.spent, x.earned, x.got, x.pending], ['2027-01-01', 500, 0, 2, 0]);
});

test('每年自动到账的（15 个定级房晚那种）：不用消费、默认没到账；福利页只在记过一次以后才列；它不是券，记到账不建券', () => {
  const s = world();
  const x = st(s, 'c_h', 'yearly');
  assert.deepEqual([x.earned, x.got, x.pending, x.next], [1, 0, 1, null], '默认没到账');
  assert.ok(!goalRows(s, DAY).some(r => r.status.goal.key === 'yearly'), '没记过的不替所有人挂待办');
  const before = canon(s.data.vouchers);
  set(s, 'c_h', 'yearly', { got: 1 });
  assert.equal(canon(s.data.vouchers), before, '到账不建券');
  assert.deepEqual(goalRows(s, DAY).filter(r => r.status.goal.key === 'yearly').map(r => [r.card.id, r.status.got]), [['c_h', 1]]);
  assert.deepEqual(goalRows(s, '2027-03-02').filter(r => r.status.goal.key === 'yearly').map(r => [r.card.id, r.status.got, r.status.pending]), [['c_h', 0, 1]], '下一年：记过的卡又是待到账');
  assert.ok(!voucherRows(s, DAY).some(r => r.def.key === 'yearly'), '券的列表里没有它');
});

test('房券的消费门槛：达标只是「预计会给」，不自动变成券；券照旧一张张记', () => {
  const s = world();
  set(s, 'c_h', 'cert', { spent: 16000 });
  const x = st(s, 'c_h', 'cert');
  assert.deepEqual([x.earned, x.got, x.pending], [1, 0, 1]);
  assert.deepEqual(vouchersOf(s, 'c_h', null, DAY), []);
});

test('AU：列出来（福利页能找到）但不能记，不复制主卡的进度；关掉的卡不列、不能记；删掉的卡不能记', () => {
  const s = world();
  set(s, 'c_h', 'tier', { spent: 12000 });
  assert.equal(st(s, 'c_au', 'tier').state, 'au');
  assert.equal(st(s, 'c_au', 'tier').spent, null, '主卡记的不算到 AU 上');
  assert.equal(set(s, 'c_au', 'tier', { spent: 1 }), null);
  assert.deepEqual(s.data.cards.c_au.goals, []);
  const rows = goalRows(s, DAY);
  assert.deepEqual([...new Set(rows.map(r => r.card.id))], ['c_h', 'c_au', 'c_new']);
  assert.deepEqual(rows.filter(r => r.card.id === 'c_au').map(r => r.status.state), ['au', 'au', 'notYet', 'au'], 'AU 每条都只是列出来（还没开始的照样写还没开始）');
  assert.equal(set(s, 'c_closed', 'tier', { spent: 1 }), null);
  s.data.cards.c_h = { ...s.data.cards.c_h, deleted: true, deletedAt: T0 };
  assert.equal(set(s, 'c_h', 'tier', { spent: 1 }), null);
  assert.equal(set(s, 'c_nope', 'tier', { spent: 1 }), null);
  assert.equal(set(world(), 'c_h', 'nope', { spent: 1 }), null, '规则不对');
});

test('产品变更：从换卡那天起按新卡的规则算，同名的 key 也从头算；换之前的记录留着、不再列出来', () => {
  const s = world();
  set(s, 'c_h', 'tier', { spent: 15000, got: 1 }, '2026-05-10');
  set(s, 'c_h', 'nights', { spent: 4000, start: '2026-01-01' }, '2026-05-10');
  s.data.cards.c_h = normalizeCard({ ...s.data.cards.c_h, product: 't-up', changes: [{ key: 'pc_1', date: '2026-06-01', from: 't-hotel', fromName: '', note: '' }] }, 'c_h');
  assert.deepEqual(goalDefs(s.data.cards.c_h, DAY).map(d => [d.goal.key, d.since]), [['tier', '2026-06-01']]);
  const x = st(s, 'c_h', 'tier');
  assert.deepEqual([x.win.start, x.rec, x.spent, x.next], ['2026-06-01', null, null, 20000]);
  assert.equal(s.data.cards.c_h.goals.length, 2, '换之前的记录留着');
  assert.ok(set(s, 'c_h', 'tier', { spent: 2000 }));
  assert.equal(st(s, 'c_h', 'tier').spent, 2000);
});

test('检查要记的：累计是 0 以上的金额（空的 = 没记）、到账次数 0–999 的整数、起点是日子', () => {
  assert.equal(validateGoal({ spent: '$12,300.50', got: '2', start: '2026-03-01' }), null);
  assert.equal(validateGoal({ spent: '', got: 0, start: '' }), null);
  for (const spent of ['-5', 'abc', -1]) assert.equal(validateGoal({ spent }), 'goal.err.spent', String(spent));
  for (const got of ['1.5', '-1', '1000', 'x']) assert.equal(validateGoal({ got }), 'goal.err.got', got);
  assert.equal(validateGoal({ start: '2026-13-01' }), 'goal.err.start');
  const s = world();
  assert.equal(set(s, 'c_h', 'tier', { spent: 'abc' }), null, '不对的什么也不改');
  assert.deepEqual(s.data.cards.c_h.goals, []);
});

test('数据兼容：旧的卡没有 goals → []；不对的数整理掉、不认识的字段留着；整理两次不变；两台设备合并照整条取较新的', () => {
  const old = normalizeCard({ id: 'c_old', createdAt: 1, updatedAt: 1, product: 't-hotel', status: 'active' }, 'c_old');
  assert.deepEqual(old.goals, []);
  const c = normalizeCard({ id: 'c_x', createdAt: 1, updatedAt: 1, product: 't-hotel', status: 'active',
    goals: [{ key: 'gl_a', rule: 'tier', start: '2026-01-01', spent: '1200.555', got: '2', later: { x: 1 } }, { key: 'gl_b', rule: 'nights', start: '', spent: -3, got: 'x' }, 'junk'] }, 'c_x');
  assert.deepEqual(c.goals, [
    { key: 'gl_a', rule: 'tier', start: '2026-01-01', spent: 1200.56, got: 2, later: { x: 1 } },
    { key: 'gl_b', rule: 'nights', start: '', spent: null, got: 0 },
  ]);
  assert.equal(canon(normalizeCard(c, 'c_x')), canon(c), '整理过的再整理不变');
  const a = world(), b = normalizeState(JSON.parse(JSON.stringify(a)));
  set(a, 'c_h', 'tier', { spent: 12000 });
  set(b, 'c_h', 'tier', { spent: 15000 });
  const ab = mergeStates(a, b), ba = mergeStates(b, a);
  assert.equal(canon(ab.data.cards.c_h), canon(ba.data.cards.c_h), '顺序无关');
  assert.equal(ab.data.cards.c_h.goals.length, 1, '整条取较新的，不会两条');
  assert.equal(cardGoals(ab.data.cards.c_h, DAY)[0].spent, 15000);
  assert.equal(canon(normalizeState(JSON.parse(JSON.stringify(ab)))), canon(normalizeState(ab)), '备份 / 同步来回一次不变');
});

test('消费达标不算进福利页、概览的额度合计（不是要花掉的额度）', () => {
  const s = world();
  const before = allStatuses(s, DAY).length;
  set(s, 'c_h', 'tier', { spent: 26000 });
  assert.equal(allStatuses(s, DAY).length, before);
  assert.ok(!allStatuses(s, DAY).some(r => ['tier', 'nights', 'yearly', 'cert'].includes(r.status.def.key)));
});
