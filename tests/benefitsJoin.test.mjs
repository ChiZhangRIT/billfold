// 同一份额度只是资格、说明、渠道换了（资料库同一个 key 前后两条，额度和周期一样）：同一期还是一份额度，换说明那天不重新给（core/benefits.js 的 joinedSpan）。
// 较早那一批确认过资格的跨过切换日共用本期用量；切换那天才第一次有资格的不倒计以前不适用的用量；真调额、换周期、有空档、产品变更、谁共用变了的照旧分开。
// 资料库换成编的几张卡（useCatalog），卡、日期、金额全是编的；日期都传进去
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { blankState, normalizeCard } from '../src/core/store.js';
import { useCatalog } from '../src/core/catalog.js';
import { L } from '../src/data/l.js';
import { benefitDefs, benefitStatus, cardStatuses, allStatuses, historyPage, strayUses, addUse, updateUse, removeUse } from '../src/core/benefits.js';

const T0 = 1_790_000_000_000;
let clock = T0;
const now = () => (clock += 1000);
const nm = en => L(en, en, en);
const COHORT = { who: 'cohort', opened: { from: '2025-06-23' }, cond: nm('Applications from June 23, 2025 (made up)') };
const prod = (id, benefits) => ({
  id, issuer: 'amex', name: 'Join Test ' + id, short: id, network: 'amex', kind: 'personal', fee: 100, program: 'mr', face: ['#333333', '#111111'],
  earn: [{ rate: 1, cats: ['other'] }], benefits, perks: [], sources: [], verified: '', asOf: '2026-06',
});
useCatalog([
  prod('test-join', [
    // 新申请的一批先有，2025-10-26 起所有人都有：额度、周期一样
    { key: 'dine', name: nm('Dine'), value: 150, period: 'half', from: '2025-06-23', until: '2025-10-25', ...COHORT },
    { key: 'dine', name: nm('Dine'), value: 150, period: 'half', from: '2025-10-26' },
    { key: 'ride', name: nm('Ride'), value: 10, period: 'month', from: '2025-06-23', until: '2025-10-25', ...COHORT },
    { key: 'ride', name: nm('Ride'), value: 10, period: 'month', from: '2025-10-26' },
    { key: 'edit', name: nm('Edit'), value: 500, period: 'year', from: '2025-06-23', until: '2025-10-25', ...COHORT },
    { key: 'edit', name: nm('Edit'), value: 500, period: 'year', from: '2025-10-26' },
    // 所有人都有，只是 2026-10-22 起多了一个渠道（说明换了）
    { key: 'lodge', name: nm('Lodge'), value: 300, period: 'half', holder: 'account', from: '2025-09-18', until: '2026-10-21', note: nm('Two hotel programs') },
    { key: 'lodge', name: nm('Lodge'), value: 300, period: 'half', holder: 'account', from: '2026-10-22', note: nm('Two hotel programs and a rental channel') },
    // 真调额、换周期、中间停了一段、谁共用变了：照旧各算各的
    { key: 'shop', name: nm('Shop'), value: 50, period: 'quarter', until: '2026-08-15' },
    { key: 'shop', name: nm('Shop'), value: 75, period: 'quarter', from: '2026-08-16' },
    { key: 'swap', name: nm('Swap'), value: 100, period: 'quarter', until: '2026-05-15' },
    { key: 'swap', name: nm('Swap'), value: 100, period: 'month', from: '2026-05-16' },
    { key: 'gap', name: nm('Gap'), value: 40, period: 'half', until: '2026-02-28' },
    { key: 'gap', name: nm('Gap'), value: 40, period: 'half', from: '2026-04-01' },
    { key: 'share', name: nm('Share'), value: 60, period: 'half', until: '2026-03-31' },
    { key: 'share', name: nm('Share'), value: 60, period: 'half', holder: 'account', from: '2026-04-01' },
  ]),
  // 产品变更前后两张卡都有同一个 key、同样的额度：换卡那天起是另一张卡的额度
  prod('test-before', [{ key: 'perk', name: nm('Perk'), value: 100, period: 'half' }]),
  prod('test-after', [{ key: 'perk', name: nm('Perk'), value: 100, period: 'half' }]),
]);
after(() => useCatalog());

function world() {
  const s = blankState();
  const put = (id, rec) => (s.data.cards[id] = normalizeCard({ createdAt: T0, updatedAt: T0, status: 'active', ...rec }, id));
  // 新申请的一批（开卡在切换日以前、确认过有这几项）
  put('c_new', { product: 'test-join', openDate: '2025-06-23', opt: { dine: true, ride: true, edit: true } });
  // 较早的一批：没确认（也确认不了）新申请那一批的资格，切换那天才第一次有
  put('c_old', { product: 'test-join', openDate: '2024-01-10' });
  put('c_pc', { product: 'test-after', openDate: '2024-02-01', changes: [{ key: 'pc_1', date: '2026-05-10', from: 'test-before', fromName: '', note: '' }] });
  return s;
}
const card = (s, id) => s.data.cards[id];
const def = (s, id, key) => benefitDefs(card(s, id)).find(d => d.key === key);
const st = (s, id, key, day) => benefitStatus(s, card(s, id), def(s, id, key), day);
const use = (s, cardId, benefit, date, amount) => {
  const u = addUse(s, { card: cardId, benefit, date, amount, note: '' }, now());
  assert.ok(u, `${cardId} ${benefit} ${date}`);
  return u;
};
const rows = (s, id, key, day, n = 8) => historyPage(s, card(s, id), def(s, id, key), day, n).rows.map(p => [p.win.start, p.win.end, p.cap, p.used]);
const brief = x => [x.win && x.win.start, x.win && x.win.end, x.cap, x.used, x.left, x.state];

test('新申请那一批跨过资格切换日：同一个半年、同一个月、同一年还是一份额度，切换前记的用量照样算；当前、卡片页、福利页、历史页一致', () => {
  const s = world();
  use(s, 'c_new', 'dine', '2025-10-01', 150);
  use(s, 'c_new', 'ride', '2025-10-05', 10);
  use(s, 'c_new', 'edit', '2025-08-01', 250);
  const day = '2025-10-27';
  assert.deepEqual(brief(st(s, 'c_new', 'dine', day)), ['2025-07-01', '2025-12-31', 150, 150, 0, 'ok'], '10 月 26 日不重新给 $150');
  assert.equal(st(s, 'c_new', 'dine', day).resets, '2026-01-01');
  assert.deepEqual(brief(st(s, 'c_new', 'ride', day)), ['2025-10-01', '2025-10-31', 10, 10, 0, 'ok'], '按月的也一样');
  assert.deepEqual(brief(st(s, 'c_new', 'edit', '2025-11-01')), ['2025-06-23', '2025-12-31', 500, 250, 250, 'ok'], '按年的从这一批开始那天起一份');
  // 卡片页、福利页用的是同一个样子
  const onCard = cardStatuses(s, card(s, 'c_new'), day).find(x => x.def.key === 'dine');
  const onList = allStatuses(s, day).find(r => r.card.id === 'c_new' && r.status.def.key === 'dine');
  assert.deepEqual([brief(onCard), brief(onList.status)], [brief(st(s, 'c_new', 'dine', day)), brief(st(s, 'c_new', 'dine', day))]);
  // 以后再看：历史页只有一期、一份额度，那一笔在里面，不在「不在任何一期里」
  assert.deepEqual(rows(s, 'c_new', 'dine', '2026-03-01'), [['2025-07-01', '2025-12-31', 150, 150], ['2025-06-23', '2025-06-30', 150, 0]]);
  assert.deepEqual(rows(s, 'c_new', 'edit', '2026-03-01'), [['2025-06-23', '2025-12-31', 500, 250]]);
  assert.deepEqual(strayUses(s, card(s, 'c_new'), def(s, 'c_new', 'dine'), '2026-03-01'), []);
});

test('切换那天才第一次有资格的较早一批：从那天起算，不倒计以前不适用的用量；那一段照旧单独列', () => {
  const s = world();
  use(s, 'c_old', 'dine', '2025-10-01', 150);
  const now1 = st(s, 'c_old', 'dine', '2025-10-27');
  assert.deepEqual(brief(now1), ['2025-10-26', '2025-12-31', 150, 0, 150, 'ok']);
  // 切换前那一段只给新申请那一批：这张卡没确认，照旧是要确认的
  assert.equal(st(s, 'c_old', 'dine', '2025-10-01').state, 'optIn');
  assert.deepEqual(rows(s, 'c_old', 'dine', '2025-10-27'), [['2025-07-01', '2025-10-25', 150, 150], ['2025-06-23', '2025-06-30', 150, 0]]);
});

test('所有人都有、只是多了一个渠道：同一个半年一份额度，换说明那天之前的用量照算；说明用当天那一条的', () => {
  const s = world();
  use(s, 'c_old', 'lodge', '2026-08-01', 200);
  const x = st(s, 'c_old', 'lodge', '2026-11-01');
  assert.deepEqual(brief(x), ['2026-07-01', '2026-12-31', 300, 200, 100, 'ok']);
  assert.equal(x.version.note.en, 'Two hotel programs and a rental channel');
  assert.deepEqual(rows(s, 'c_old', 'lodge', '2027-02-01', 2), [['2026-07-01', '2026-12-31', 300, 200], ['2026-01-01', '2026-06-30', 300, 0]]);
});

test('真调额、换周期、中间停了一段、谁共用变了、产品变更：照旧在那天分开，各算各的', () => {
  const s = world();
  use(s, 'c_old', 'shop', '2026-07-10', 50);
  assert.deepEqual(brief(st(s, 'c_old', 'shop', '2026-08-20')), ['2026-08-16', '2026-09-30', 75, 0, 75, 'ok'], '调额那天另算一份（原有规则）');
  assert.deepEqual(rows(s, 'c_old', 'shop', '2026-08-20', 1), [['2026-07-01', '2026-08-15', 50, 50]]);
  assert.deepEqual(brief(st(s, 'c_old', 'swap', '2026-05-20')), ['2026-05-16', '2026-05-31', 100, 0, 100, 'ok'], '换周期');
  assert.deepEqual(brief(st(s, 'c_old', 'gap', '2026-04-02')), ['2026-04-01', '2026-06-30', 40, 0, 40, 'ok'], '中间停了一段');
  use(s, 'c_old', 'share', '2026-02-01', 60);
  assert.deepEqual(brief(st(s, 'c_old', 'share', '2026-04-02')), ['2026-04-01', '2026-06-30', 60, 0, 60, 'ok'], '改成账户共用');
  use(s, 'c_pc', 'perk', '2026-03-01', 100);
  assert.deepEqual(brief(st(s, 'c_pc', 'perk', '2026-05-20')), ['2026-05-10', '2026-06-30', 100, 0, 100, 'ok'], '换了卡：另一张卡的额度');
  assert.deepEqual(rows(s, 'c_pc', 'perk', '2026-05-20', 1), [['2026-01-01', '2026-05-09', 100, 100]]);
});

test('改一笔、删一笔：跟着落到当时那一期，连起来的那一期照样重算', () => {
  const s = world();
  const u = use(s, 'c_new', 'dine', '2025-10-01', 150);
  assert.equal(st(s, 'c_new', 'dine', '2025-11-01').left, 0);
  assert.ok(updateUse(s, u.id, { date: '2025-06-25' }, now()));
  assert.deepEqual(brief(st(s, 'c_new', 'dine', '2025-11-01')), ['2025-07-01', '2025-12-31', 150, 0, 150, 'ok']);
  assert.deepEqual(rows(s, 'c_new', 'dine', '2025-11-01', 1), [['2025-06-23', '2025-06-30', 150, 150]]);
  assert.ok(updateUse(s, u.id, { date: '2025-11-02' }, now()));
  assert.equal(st(s, 'c_new', 'dine', '2025-11-05').used, 150);
  assert.ok(removeUse(s, u.id, now()));
  assert.equal(st(s, 'c_new', 'dine', '2025-11-05').used, 0);
});
