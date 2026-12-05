// 福利追踪（core/benefits.js）：一张卡的福利（资料库的同一个 key 合成一项 + 自己加的，隐藏的分开）、这一期生效的那条（from / until、
// 额度在期中间改了、按月份的额度）、每种期的这一期（月、季、半年、年、卡年、4 年一次、一次性）、用了多少 / 还剩 / 用完（超出额度照样记）、
// needAnchor / ended / notYet / available / cooldown，福利页的分组、快到期、还剩多少、以前几期、今年回报，记一笔 / 删一笔、隐藏、
// 自己加的福利（加、改、删、检查）。资料库换成编的三张卡（useCatalog），卡、日期、金额全是编的；今天固定是 2026-12-03
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { blankState, normalizeCard, normalizeUsage, normalizeState, mergeStates, canon } from '../src/core/store.js';
import { useCatalog } from '../src/core/catalog.js';
import { diffDays } from '../src/core/days.js';
import { L } from '../src/data/l.js';
import {
  benefitDefs, versionIn, benefitStatus, cardStatuses, allStatuses, byReset, expiring, leftTotal, history, usedInYear, yearReturns, usesOf,
  validateUse, addUse, removeUse, setHidden, validateExtra, addExtra, updateExtra, removeExtra,
} from '../src/core/benefits.js';

const DAY = '2026-12-03';
const T0 = 1_790_000_000_000;
let clock = T0;
const now = () => (clock += 1000);
const W = (start, end) => ({ start, end });
const nm = en => L(en, en, en);

/** 编的资料库：只有测试要用的字段像样 */
const prod = (id, name, fee, benefits) => ({
  id, issuer: 'amex', name, short: name, network: 'amex', kind: 'personal', fee, program: 'mr', face: ['#333333', '#111111'],
  earn: [{ rate: 1, cats: ['other'] }], benefits, perks: [], sources: [], verified: '', asOf: '2026-06',
});
useCatalog([
  prod('test-travel', 'Test Travel Card', 695, [
    { key: 'ride', name: nm('Ride'), value: 15, values: { '12': 35 }, period: 'month' },
    { key: 'air', name: nm('Air'), value: 50, period: 'quarter' },
    { key: 'resort', name: nm('Resort'), value: 200, period: 'half' },
    { key: 'clear', name: nm('Clear'), value: 199, period: 'year', until: '2026-12-31' },
    { key: 'fnr', name: nm('Night'), count: 1, period: 'cardYear', worth: 400 },
    { key: 'ge', name: nm('Global Entry'), value: 120, period: '4y' },
    { key: 'clear', name: nm('Clear'), value: 209, period: 'year', from: '2027-01-01' },
    { key: 'promo', name: nm('Promo'), value: 100, period: 'once', from: '2026-03-01', until: '2027-02-28' },
    { key: 'shop', name: nm('Shop'), value: 50, period: 'quarter', until: '2026-08-15' },
    { key: 'shop', name: nm('Shop'), value: 75, period: 'quarter', from: '2026-08-16' },
    { key: 'gone', name: nm('Gone'), value: 10, period: 'month', until: '2026-06-30' },
    { key: 'soon', name: nm('Soon'), value: 20, period: 'month', from: '2027-01-01' },
    { key: 'pause', name: nm('Pause'), value: 5, period: 'month', until: '2026-03-31' },
    { key: 'pause', name: nm('Pause'), value: 5, period: 'month', from: '2027-02-01' },
  ]),
  prod('test-hotel', 'Test Hotel Card', 95, [{ key: 'night', name: nm('Night'), count: 1, period: 'cardYear' }]),
  prod('test-cash', 'Test Cash Card', 0, [{ key: 'cell', name: nm('Cell'), value: 10, period: 'month' }]),
]);
after(() => useCatalog());

/**
 * 几张编的卡：c_travel（2024-07-14 开、在用、没起名字）、c_hotel（刚开卡消费中、没填开卡日期）、c_cash（关掉了）、
 * c_mine（资料库里没有，两项自己加的福利，年费 0）、c_old（删掉了）
 */
function world() {
  const s = blankState();
  const put = (id, rec) => (s.data.cards[id] = normalizeCard({ createdAt: T0, updatedAt: T0, ...rec }, id));
  put('c_travel', { product: 'test-travel', openDate: '2024-07-14', status: 'active' });
  put('c_hotel', { product: 'test-hotel', name: 'Hotel 卡', openDate: '', status: 'spending' });
  put('c_cash', { product: 'test-cash', openDate: '2025-01-10', closeDate: '2026-06-01', status: 'closed' });
  put('c_mine', {
    product: '', name: '自己的卡', openDate: '2026-01-05', status: 'active', fee: 0,
    extra: [{ key: 'x_park', name: '停车', value: 25, count: null, period: 'month', note: '' }, { key: 'x_wash', name: '洗车券', value: null, count: 2, period: 'year', note: '' }],
  });
  put('c_old', { product: 'test-travel', openDate: '2020-01-01', status: 'active', deleted: true, deletedAt: T0 });
  return s;
}
/** Alt Travel：和 c_travel 同一种卡，2023-12-20 开（卡年 12 月 20 日重置），名字排在前面 */
const addAlt = s => (s.data.cards.c_alt = normalizeCard({ product: 'test-travel', name: 'Alt Travel', openDate: '2023-12-20', status: 'active', createdAt: T0, updatedAt: T0 }, 'c_alt'));
const card = (s, id) => s.data.cards[id];
const def = (s, id, key) => [...benefitDefs(card(s, id)), ...benefitDefs(card(s, id), { hidden: true })].find(d => d.key === key);
const st = (s, id, key, day = DAY) => benefitStatus(s, card(s, id), def(s, id, key), day);
const use = (s, cardId, benefit, date, amount, note = '') => {
  const u = addUse(s, { card: cardId, benefit, date, amount, note }, now());
  assert.ok(u, `${cardId} ${benefit} ${date}`);
  return u;
};
const ids = rows => rows.map(r => r.card.id.slice(2) + ':' + r.status.def.key);

// ---------- 一张卡有哪些福利 ----------
test('一张卡的福利：资料库同一个 key 的几条合成一项（按 from 排，位置照第一次出现）+ 自己加的（source extra、一条）；隐藏的分开；资料库里没有的卡', () => {
  const s = world();
  assert.deepEqual(benefitDefs(card(s, 'c_travel')).map(d => d.key), ['ride', 'air', 'resort', 'clear', 'fnr', 'ge', 'promo', 'shop', 'gone', 'soon', 'pause']);
  const clear = def(s, 'c_travel', 'clear');
  assert.deepEqual([clear.source, clear.versions.map(v => v.value)], ['catalog', [199, 209]]);
  assert.deepEqual(benefitDefs(card(s, 'c_mine')).map(d => [d.key, d.source, d.versions.length]), [['x_park', 'extra', 1], ['x_wash', 'extra', 1]]);
  assert.deepEqual(def(s, 'c_mine', 'x_wash').versions[0], { key: 'x_wash', name: '洗车券', value: null, count: 2, period: 'year', note: '' });
  setHidden(s, 'c_travel', 'gone', true, now());
  setHidden(s, 'c_travel', 'ride', true, now());
  assert.deepEqual(benefitDefs(card(s, 'c_travel')).map(d => d.key), ['air', 'resort', 'clear', 'fnr', 'ge', 'promo', 'shop', 'soon', 'pause']);
  assert.deepEqual(benefitDefs(card(s, 'c_travel'), { hidden: true }).map(d => d.key), ['ride', 'gone'], '隐藏的照资料库的顺序');
  const odd = normalizeCard({ product: 'test-cash', extra: [{ key: 'cell', name: '撞了', value: 1, period: 'month' }, { key: 'x_ok', name: '好的', value: 2, period: 'month' }] }, 'c_odd');
  assert.deepEqual(benefitDefs(odd).map(d => [d.key, d.source]), [['cell', 'catalog'], ['x_ok', 'extra']], '自己加的撞了资料库的 key：资料库的算数');
  assert.deepEqual(benefitDefs(normalizeCard({ product: 'test-newer-card' }, 'c_new')), [], '新版资料库才有的卡');
  assert.deepEqual(benefitDefs(null), []);
});

test('这一期生效的那条：和这一期有重叠的里 from 最晚的（期中间改了额度，这一期按新的）；until、from 那天都算；没有重叠 → null', () => {
  const d = { key: 'k', source: 'catalog', versions: [{ key: 'k', value: 1, period: 'quarter', until: '2026-08-15' }, { key: 'k', value: 2, period: 'quarter', from: '2026-08-16' }] };
  assert.equal(versionIn(d, W('2026-04-01', '2026-06-30')).value, 1);
  assert.equal(versionIn(d, W('2026-07-01', '2026-09-30')).value, 2);
  assert.equal(versionIn(d, W('2026-10-01', '2026-12-31')).value, 2);
  assert.equal(versionIn(d, W('2026-08-15', '2026-08-15')).value, 1);
  assert.equal(versionIn(d, W('2026-08-16', '2026-08-16')).value, 2);
  const limited = { key: 'k', source: 'catalog', versions: [{ key: 'k', value: 1, period: 'month', from: '2026-03-01', until: '2026-05-31' }] };
  assert.equal(versionIn(limited, W('2026-02-01', '2026-02-28')), null);
  assert.equal(versionIn(limited, W('2026-05-01', '2026-05-31')).value, 1);
  assert.equal(versionIn(limited, W('2026-06-01', '2026-06-30')), null);
  assert.equal(versionIn(limited, null), null);
  assert.equal(versionIn({ key: 'k', source: 'extra', versions: [] }, W('2026-01-01', '2026-01-31')), null);
});

// ---------- 这一期的样子 ----------
test('按月：用了多少 = 日期落在这个月的那几笔（别的月、别的卡、别的福利、删掉的、日期认不出的不算）；12 月的额度 $35；还剩、新的在前；哪天重置、还有几天（最后一天是 1）', () => {
  const s = world();
  const a = use(s, 'c_travel', 'ride', '2026-12-01', 20, '去机场');
  const b = use(s, 'c_travel', 'ride', '2026-12-03', '$5.50');
  use(s, 'c_travel', 'ride', '2026-11-30', 15);
  use(s, 'c_travel', 'ride', '2027-01-01', 15);
  use(s, 'c_hotel', 'ride', '2026-12-02', 9);
  use(s, 'c_travel', 'air', '2026-12-02', 9);
  removeUse(s, use(s, 'c_travel', 'ride', '2026-12-02', 7).id, now());
  s.data.usage.u_odd = normalizeUsage({ card: 'c_travel', benefit: 'ride', date: 'December 2', amount: 3, updatedAt: T0 }, 'u_odd');
  const x = st(s, 'c_travel', 'ride');
  assert.deepEqual([x.state, x.win, x.resets, x.daysLeft, x.cap, x.unit, x.used, x.left, x.full],
    ['ok', W('2026-12-01', '2026-12-31'), '2027-01-01', 29, 35, 'usd', 25.5, 9.5, false]);
  assert.deepEqual(x.uses.map(u => u.id), [b.id, a.id]);
  assert.deepEqual([x.def.key, x.version.value], ['ride', 15], 'version 是资料库的那一条，额度按月份另算');
  const nov = st(s, 'c_travel', 'ride', '2026-11-15');
  assert.deepEqual([nov.cap, nov.used, nov.left, nov.full, nov.resets, nov.daysLeft], [15, 15, 0, true, '2026-12-01', 16]);
  assert.equal(st(s, 'c_travel', 'ride', '2026-12-31').daysLeft, 1);
  assert.equal(st(s, 'c_travel', 'ride', '2027-01-01').used, 15);
});

test('超出额度照样记下（发卡行有时多给）：用了的照写，还剩 0、算用完', () => {
  const s = world();
  use(s, 'c_travel', 'air', '2026-10-05', 30);
  use(s, 'c_travel', 'air', '2026-11-19', 30);
  const x = st(s, 'c_travel', 'air');
  assert.deepEqual([x.win, x.cap, x.used, x.left, x.full], [W('2026-10-01', '2026-12-31'), 50, 60, 0, true]);
});

test('季度、半年、年、卡年的这一期和重置日；卡年按开卡日期的月日，编辑里改了周年日跟着变；按张数的福利', () => {
  const s = world();
  const q = st(s, 'c_travel', 'air'), h = st(s, 'c_travel', 'resort'), y = st(s, 'c_travel', 'clear'), c = st(s, 'c_travel', 'fnr');
  assert.deepEqual([q.win, q.resets, q.cap], [W('2026-10-01', '2026-12-31'), '2027-01-01', 50]);
  assert.deepEqual([h.win, h.resets, h.cap], [W('2026-07-01', '2026-12-31'), '2027-01-01', 200]);
  assert.deepEqual([y.win, y.resets, y.cap], [W('2026-01-01', '2026-12-31'), '2027-01-01', 199]);
  assert.deepEqual([c.win, c.resets, c.daysLeft, c.unit, c.cap, c.left], [W('2026-07-14', '2027-07-13'), '2027-07-14', 223, 'count', 1, 1]);
  use(s, 'c_travel', 'fnr', '2026-07-14', 1);
  use(s, 'c_travel', 'fnr', '2026-07-13', 1);
  assert.deepEqual([st(s, 'c_travel', 'fnr').used, st(s, 'c_travel', 'fnr').full], [1, true], '周年日前一天的那张算上一个卡年');
  s.data.cards.c_travel = normalizeCard({ ...card(s, 'c_travel'), anniv: '03-01' });
  const c2 = st(s, 'c_travel', 'fnr');
  assert.deepEqual([c2.win, c2.resets, c2.used], [W('2026-03-01', '2027-02-28'), '2027-03-01', 2]);
});

test('资料库改了额度（同一个 key：前一条 until、后一条 from）：每期用那时生效的那条，以前记的照样算在当时那一期、按当时的额度；期中间改的这一期按新的', () => {
  const s = world();
  use(s, 'c_travel', 'clear', '2026-05-01', 199);
  const y26 = st(s, 'c_travel', 'clear', '2026-12-31');
  assert.deepEqual([y26.cap, y26.used, y26.full, y26.version.value], [199, 199, true, 199]);
  const y27 = st(s, 'c_travel', 'clear', '2027-02-01');
  assert.deepEqual([y27.state, y27.cap, y27.used, y27.left, y27.version.value], ['ok', 209, 0, 209, 209]);
  assert.deepEqual(history(s, card(s, 'c_travel'), def(s, 'c_travel', 'clear'), '2027-02-01'), [
    { win: W('2026-01-01', '2026-12-31'), cap: 199, used: 199, unit: 'usd' },
    { win: W('2025-01-01', '2025-12-31'), cap: 199, used: 0, unit: 'usd' },
    { win: W('2024-01-01', '2024-12-31'), cap: 199, used: 0, unit: 'usd' },
  ], '2024 年 7 月开的卡：2023 年那一期不列');
  assert.equal(st(s, 'c_travel', 'shop', '2026-05-01').cap, 50);
  // 8 月 16 日起 $75：8 月 1 日那天还是 $50 那一条，这一期到 8 月 15 日为止（以后才生效的规则不因为和这个季度重叠就提前用），8 月 16 日起另算一期
  const aug1 = st(s, 'c_travel', 'shop', '2026-08-01'), aug16 = st(s, 'c_travel', 'shop', '2026-08-16');
  assert.deepEqual([aug1.cap, aug1.win, aug1.resets, aug1.ends, aug1.daysLeft], [50, W('2026-07-01', '2026-08-15'), '2026-08-16', '', 15]);
  assert.deepEqual([aug16.cap, aug16.win, aug16.resets], [75, W('2026-08-16', '2026-09-30'), '2026-10-01']);
  assert.equal(st(s, 'c_travel', 'shop', DAY).cap, 75);
  use(s, 'c_travel', 'shop', '2026-08-10', 50);
  use(s, 'c_travel', 'shop', '2026-08-24', 30);
  assert.deepEqual(history(s, card(s, 'c_travel'), def(s, 'c_travel', 'shop'), DAY, 3).map(p => [p.win.start, p.win.end, p.cap, p.used]), [
    ['2026-08-16', '2026-09-30', 75, 30], ['2026-07-01', '2026-08-15', 50, 50], ['2026-04-01', '2026-06-30', 50, 0],
  ], '以前几期按各自的规则：7–9 月拆成两期');
});

test('还没生效 notYet、已经不提供 ended、中间停了一段（以后又有）是 notYet；一张卡的福利不列这几种', () => {
  const s = world();
  assert.equal(st(s, 'c_travel', 'soon').state, 'notYet');
  assert.equal(st(s, 'c_travel', 'soon', '2027-01-05').state, 'ok');
  assert.equal(st(s, 'c_travel', 'gone', '2026-06-30').state, 'ok');
  const g = st(s, 'c_travel', 'gone', '2026-07-01');
  assert.deepEqual([g.state, g.resets, g.daysLeft, g.uses], ['ended', null, null, []]);
  assert.equal(st(s, 'c_travel', 'pause', '2026-03-31').state, 'ok');
  assert.equal(st(s, 'c_travel', 'pause').state, 'notYet');
  assert.equal(st(s, 'c_travel', 'pause', '2027-02-01').state, 'ok');
  assert.equal(st(s, 'c_travel', 'promo', '2026-02-28').state, 'notYet');
  assert.equal(st(s, 'c_travel', 'promo', '2027-03-01').state, 'ended');
  assert.deepEqual(cardStatuses(s, card(s, 'c_travel'), DAY).map(x => x.def.key), ['ride', 'air', 'resort', 'clear', 'fnr', 'ge', 'promo', 'shop']);
});

test('按卡年但不知道周年日（没填开卡日期）：needAnchor（卡片页提示去填），没有这一期、没有以前几期；填了开卡日期就有了', () => {
  const s = world();
  const x = st(s, 'c_hotel', 'night');
  assert.deepEqual([x.state, x.win, x.resets, x.daysLeft, x.cap, x.unit, x.used, x.uses], ['needAnchor', null, null, null, 1, 'count', 0, []]);
  assert.deepEqual(cardStatuses(s, card(s, 'c_hotel'), DAY).map(r => r.state), ['needAnchor']);
  assert.deepEqual(history(s, card(s, 'c_hotel'), def(s, 'c_hotel', 'night'), DAY), []);
  s.data.cards.c_hotel = normalizeCard({ ...card(s, 'c_hotel'), openDate: '2025-09-30' });
  const y = st(s, 'c_hotel', 'night');
  assert.deepEqual([y.state, y.win, y.resets], ['ok', W('2026-09-30', '2027-09-29'), '2027-09-30']);
});

test('4 年一次：没用过 available（没有这一期、不重置）；用过 → cooldown 到上次用的那天 + 4 年，分两次报销的两笔都算；记成以后日子的那笔到了那天才算；2 月 29 日', () => {
  const s = world();
  const t = card(s, 'c_travel'), ge = def(s, 'c_travel', 'ge');
  let x = benefitStatus(s, t, ge, DAY);
  assert.deepEqual([x.state, x.win, x.resets, x.daysLeft, x.cap, x.used, x.left, x.full, x.uses], ['available', null, null, null, 120, 0, 120, false, []]);
  const u1 = use(s, 'c_travel', 'ge', '2025-03-15', 100);
  const u2 = use(s, 'c_travel', 'ge', '2025-04-01', 20);
  x = benefitStatus(s, t, ge, DAY);
  assert.deepEqual([x.state, x.win, x.resets, x.used, x.left, x.full], ['cooldown', W('2025-03-15', '2029-03-31'), '2029-04-01', 120, 0, true]);
  assert.equal(x.daysLeft, diffDays(DAY, '2029-04-01'));
  assert.deepEqual(x.uses.map(u => u.id), [u2.id, u1.id]);
  assert.equal(benefitStatus(s, t, ge, '2029-03-31').state, 'cooldown');
  assert.equal(benefitStatus(s, t, ge, '2029-04-01').state, 'available', '上次用的那天 + 4 年起又能用');
  assert.equal(benefitStatus(s, t, ge, '2025-03-14').state, 'available');
  const mid = benefitStatus(s, t, ge, '2025-03-20');
  assert.deepEqual([mid.state, mid.used, mid.resets], ['cooldown', 100, '2029-03-15'], '4 月 1 日那笔那天还没发生');
  use(s, 'c_travel', 'ge', '2030-01-01', 120);
  assert.equal(benefitStatus(s, t, ge, '2029-06-01').state, 'available');
  assert.equal(benefitStatus(s, t, ge, '2030-01-01').resets, '2034-01-01');
  const before = [{ win: W('2025-03-15', '2029-03-31'), cap: 120, used: 120, unit: 'usd' }];
  assert.deepEqual(history(s, t, ge, '2030-06-01'), before);
  assert.deepEqual(history(s, t, ge, '2029-06-01'), before, '等完了：那一段算以前');
  assert.deepEqual(history(s, t, ge, DAY), [], '还在等的那一段是这一期');
  const s2 = world();
  use(s2, 'c_travel', 'ge', '2024-02-29', 120);
  assert.equal(benefitStatus(s2, card(s2, 'c_travel'), ge, DAY).resets, '2028-02-29');
});

test('一次性：这一期是 from–until 整段（不重置，resets 是 null；有 until 的 ends 是那天、算还有几天）；不在 from–until 之间 → notYet / ended（见上）；结束了以后那一段算以前', () => {
  const s = world();
  const t = card(s, 'c_travel'), promo = def(s, 'c_travel', 'promo');
  use(s, 'c_travel', 'promo', '2026-04-01', 30);
  use(s, 'c_travel', 'promo', '2026-11-01', 20);
  const x = benefitStatus(s, t, promo, DAY);
  assert.deepEqual([x.state, x.win, x.resets, x.ends, x.daysLeft, x.cap, x.used, x.left], ['ok', W('2026-03-01', '2027-02-28'), null, '2027-02-28', 88, 100, 50, 50]);
  assert.deepEqual(history(s, t, promo, DAY), []);
  const after = benefitStatus(s, t, promo, '2027-03-05');
  assert.deepEqual([after.state, after.ends, after.daysLeft, after.uses], ['ended', '2027-02-28', null, []]);
  assert.deepEqual(history(s, t, promo, '2027-03-05'), [{ win: W('2026-03-01', '2027-02-28'), cap: 100, used: 50, unit: 'usd' }], '结束了的照样能看以前用过的');
});

test('自己加的福利和资料库的一样算：按月的美元、按年的张数', () => {
  const s = world();
  use(s, 'c_mine', 'x_park', '2026-12-02', 10);
  use(s, 'c_mine', 'x_wash', '2026-02-01', 1);
  const p = st(s, 'c_mine', 'x_park'), w = st(s, 'c_mine', 'x_wash');
  assert.deepEqual([p.state, p.cap, p.unit, p.used, p.left, p.resets], ['ok', 25, 'usd', 10, 15, '2027-01-01']);
  assert.deepEqual([w.state, w.cap, w.unit, w.used, w.left, w.win], ['ok', 2, 'count', 1, 1, W('2026-01-01', '2026-12-31')]);
});

// ---------- 福利页、概览 ----------
test('福利页、概览：只看在用的卡（正常持卡、刚开卡消费中；关掉的、删掉的不看）、没隐藏的、能用的和在等 4 年的（needAnchor、ended、notYet 不列）；按卡名排', () => {
  const s = world();
  setHidden(s, 'c_travel', 'air', true, now());
  const rows = allStatuses(s, DAY);
  assert.deepEqual(ids(rows), ['travel:ride', 'travel:resort', 'travel:clear', 'travel:fnr', 'travel:ge', 'travel:promo', 'travel:shop', 'mine:x_park', 'mine:x_wash']);
  assert.ok(rows.every(r => r.status.state === 'ok' || r.status.state === 'available'));
  assert.deepEqual(cardStatuses(s, card(s, 'c_cash'), DAY).map(r => r.def.key), ['cell'], '关掉的卡卡片页照样看得到');
  use(s, 'c_travel', 'ge', '2025-01-10', 120);
  assert.equal(allStatuses(s, DAY).find(r => r.status.def.key === 'ge').status.state, 'cooldown');
  s.data.cards.c_hotel = normalizeCard({ ...card(s, 'c_hotel'), openDate: '2026-11-19' });
  assert.deepEqual(ids(allStatuses(s, DAY)).slice(0, 2), ['hotel:night', 'travel:ride'], '刚开卡消费中的也算；「Hotel 卡」排在「Test Travel Card」前面');
});

test('按哪天重置分组：从早到晚，卡年的按各卡的周年日，不重置的（一次性、4 年内能用）放最后；组里按卡名、同一张卡照资料库的顺序', () => {
  const s = world();
  addAlt(s);
  const groups = byReset(allStatuses(s, DAY));
  assert.deepEqual(groups.map(g => [g.resets, ids(g.rows)]), [
    ['2026-12-20', ['alt:fnr']],
    ['2027-01-01', ['alt:ride', 'alt:air', 'alt:resort', 'alt:clear', 'alt:shop', 'travel:ride', 'travel:air', 'travel:resort', 'travel:clear', 'travel:shop', 'mine:x_park', 'mine:x_wash']],
    ['2027-03-01', ['alt:promo', 'travel:promo']],
    ['2027-07-14', ['travel:fnr']],
    [null, ['alt:ge', 'travel:ge']],
  ]);
  assert.deepEqual(groups.map(g => g.ends), [false, false, true, false, false], '一次性的到 2 月 28 日为止：那一组写「哪天结束」');
  assert.deepEqual(byReset([]), []);
});

test('快到期：还有剩、31 天以内重置（今天算一天），按重置日和卡名排；用完的、4 年在等的、不重置的不算；正好 31 天算', () => {
  const s = world();
  addAlt(s);
  use(s, 'c_travel', 'ride', '2026-12-01', 35);
  use(s, 'c_alt', 'ge', '2022-12-20', 100);       // 4 年在等（12 月 20 日能再用）：还「剩」$20 也用不了
  const rows = allStatuses(s, DAY);
  assert.deepEqual(ids(expiring(rows, DAY)), [
    'alt:fnr', 'alt:ride', 'alt:air', 'alt:resort', 'alt:clear', 'alt:shop', 'travel:air', 'travel:resort', 'travel:clear', 'travel:shop', 'mine:x_park', 'mine:x_wash',
  ]);
  assert.deepEqual(ids(expiring(rows, DAY, 20)), ['alt:fnr']);
  const dec1 = allStatuses(s, '2026-12-01');
  assert.ok(ids(expiring(dec1, '2026-12-01')).includes('mine:x_park'), '12 月 1 日到 1 月 1 日重置：还有 31 天');
  assert.ok(!ids(expiring(dec1, '2026-12-01', 30)).includes('mine:x_park'));
});

test('还剩多少：美元加起来、几项没用完（按张数的只算项数）；用完的、4 年在等的不算，4 年内能用的算；没有浮点的零头', () => {
  const R = (state, left, unit = 'usd') => ({ card: null, status: { state, left, unit } });
  assert.deepEqual(leftTotal([R('ok', 10), R('ok', 2.5), R('ok', 0), R('ok', 1, 'count'), R('available', 120), R('cooldown', 20), R('needAnchor', 1, 'count')]), { usd: 132.5, items: 4 });
  assert.deepEqual(leftTotal([]), { usd: 0, items: 0 });
  const s = world();
  use(s, 'c_mine', 'x_park', '2026-12-02', 10.1);
  use(s, 'c_mine', 'x_park', '2026-12-02', 0.2);
  assert.deepEqual(leftTotal(allStatuses(s, DAY).filter(r => r.card.id === 'c_mine')), { usd: 14.7, items: 2 });
});

test('以前几期：近的在前、最多 n 期，额度按那一期（12 月 $35）；开卡以前的期、福利还没有的期不列，中间停的跳过；卡年', () => {
  const s = world();
  const t = card(s, 'c_travel');
  use(s, 'c_travel', 'ride', '2026-12-10', 30);
  use(s, 'c_travel', 'ride', '2026-11-02', 15);
  const h = history(s, t, def(s, 'c_travel', 'ride'), '2027-01-15');
  assert.equal(h.length, 8);
  assert.deepEqual(h.slice(0, 3), [
    { win: W('2026-12-01', '2026-12-31'), cap: 35, used: 30, unit: 'usd' },
    { win: W('2026-11-01', '2026-11-30'), cap: 15, used: 15, unit: 'usd' },
    { win: W('2026-10-01', '2026-10-31'), cap: 15, used: 0, unit: 'usd' },
  ]);
  assert.equal(h[7].win.start, '2026-05-01');
  const all = history(s, t, def(s, 'c_travel', 'ride'), '2027-01-15', 100);
  assert.equal(all.length, 30, '2024 年 7 月（开卡那个月）到 2026 年 12 月');
  assert.deepEqual(all.at(-1).win, W('2024-07-01', '2024-07-31'));
  assert.deepEqual(history(s, t, def(s, 'c_travel', 'soon'), '2027-03-10').map(x => x.win.start), ['2027-02-01', '2027-01-01'], '2027 年才有的');
  assert.deepEqual(history(s, t, def(s, 'c_travel', 'pause'), '2027-03-10', 4).map(x => x.win.start), ['2027-02-01', '2026-03-01', '2026-02-01', '2026-01-01'], '停了的那几个月跳过');
  assert.deepEqual(history(s, t, def(s, 'c_travel', 'fnr'), DAY), [
    { win: W('2025-07-14', '2026-07-13'), cap: 1, used: 0, unit: 'count' },
    { win: W('2024-07-14', '2025-07-13'), cap: 1, used: 0, unit: 'count' },
  ]);
  assert.deepEqual(history(s, t, def(s, 'c_travel', 'ride'), DAY, 0), []);
});

test('那一年用掉的：美元的加起来（超出额度的照算）、按张数的 × worth（没写不算钱）；别的年、删掉的不算；隐藏了的照算；自己加的删掉了就不算', () => {
  const s = world();
  const t = card(s, 'c_travel');
  use(s, 'c_travel', 'ride', '2026-12-01', 20);
  use(s, 'c_travel', 'ride', '2026-11-30', 15);
  use(s, 'c_travel', 'ride', '2027-01-01', 15);
  use(s, 'c_travel', 'ride', '2025-12-31', 15);
  use(s, 'c_travel', 'air', '2026-10-05', 60);
  use(s, 'c_travel', 'fnr', '2026-08-01', 1);
  removeUse(s, use(s, 'c_travel', 'resort', '2026-08-01', 200).id, now());
  assert.equal(usedInYear(s, t, 2026), 20 + 15 + 60 + 400);
  assert.equal(usedInYear(s, t, '2026'), 495);
  assert.equal(usedInYear(s, t, 2027), 15);
  setHidden(s, 'c_travel', 'ride', true, now());
  assert.equal(usedInYear(s, card(s, 'c_travel'), 2026), 495, '隐藏只是不追踪了，以前用的照算');
  use(s, 'c_travel', 'clear', '2027-03-01', 209);
  assert.equal(usedInYear(s, card(s, 'c_travel'), 2027), 15 + 209);
  use(s, 'c_mine', 'x_park', '2026-03-01', 25);
  use(s, 'c_mine', 'x_wash', '2026-03-01', 1);
  assert.equal(usedInYear(s, card(s, 'c_mine'), 2026), 25, '自己加的按张数：没有 worth');
  removeExtra(s, 'c_mine', 'x_park', now());
  assert.equal(usedInYear(s, card(s, 'c_mine'), 2026), 0);
});

test('今年回报：有年费的在用的卡（年费跟着资料库，自己写了按自己的；0、关掉的、删掉的不列）今年用掉的值多少，按年费从大到小', () => {
  const s = world();
  use(s, 'c_travel', 'air', '2026-02-01', 50);
  use(s, 'c_travel', 'fnr', '2026-08-01', 1);
  use(s, 'c_travel', 'air', '2025-11-01', 50);
  assert.deepEqual(yearReturns(s, DAY).map(x => [x.card.id, x.fee, x.used]), [['c_travel', 695, 450], ['c_hotel', 95, 0]]);
  s.data.cards.c_hotel = normalizeCard({ ...card(s, 'c_hotel'), fee: 0 });
  s.data.cards.c_mine = normalizeCard({ ...card(s, 'c_mine'), fee: 800 });
  assert.deepEqual(yearReturns(s, DAY).map(x => [x.card.id, x.fee]), [['c_mine', 800], ['c_travel', 695]]);
  assert.equal(yearReturns(s, '2025-06-01').find(x => x.card.id === 'c_travel').used, 50);
});

test('记过的每一笔：没删除的、新的在前（同一天按记的先后，日期认不出的放最后）；别的卡、别的福利不算', () => {
  const s = world();
  const a = use(s, 'c_travel', 'ride', '2026-11-01', 5);
  const b = use(s, 'c_travel', 'ride', '2026-12-01', 5);
  const c = use(s, 'c_travel', 'ride', '2026-12-01', 6);
  use(s, 'c_travel', 'air', '2026-12-01', 5);
  use(s, 'c_hotel', 'ride', '2026-12-01', 5);
  removeUse(s, use(s, 'c_travel', 'ride', '2026-12-02', 1).id, now());
  s.data.usage.u_odd = normalizeUsage({ card: 'c_travel', benefit: 'ride', date: 'someday', amount: 3, updatedAt: T0 }, 'u_odd');
  assert.deepEqual(usesOf(s, 'c_travel', 'ride').map(u => u.id), [c.id, b.id, a.id, 'u_odd']);
  assert.deepEqual(usesOf(s, 'c_nope', 'ride'), []);
});

// ---------- 记一笔、删一笔 ----------
test('检查记的一笔：金额大于 0、最多两位小数（字经过 readMoney）→ 不然 ben.err.amount；日期合法 → 不然 ben.err.date；先查金额', () => {
  assert.equal(validateUse({ amount: 12.5, date: DAY }), null);
  assert.equal(validateUse({ amount: '$1,234.50', date: DAY }), null);
  assert.equal(validateUse({ amount: 0.1 + 0.2, date: DAY }), null, '浮点的零头不算第三位小数');
  for (const amount of [0, -5, '0', '-5', '', 'abc', null, undefined, NaN, Infinity, 12.345, '1e3']) assert.equal(validateUse({ amount, date: DAY }), 'ben.err.amount', String(amount));
  for (const date of ['', '2026-02-30', '2026-12-3', null, 'December 3, 2026']) assert.equal(validateUse({ amount: 5, date }), 'ben.err.date', String(date));
  assert.equal(validateUse({ amount: 0, date: '' }), 'ben.err.amount');
  assert.equal(validateUse(null), 'ben.err.amount');
});

test('记一笔：u_ 开头的新记录（金额的字读成数、四舍五入到分，备注原样）；不对的、卡不在了、key 不对 → null 什么也不改；关掉的卡能补记', () => {
  const s = world();
  const t1 = now();
  const u = addUse(s, { card: 'c_travel', benefit: 'ride', date: DAY, amount: '12.345', note: ' 备注 原样 ' }, t1);
  assert.match(u.id, /^u_/);
  assert.deepEqual([u.card, u.benefit, u.date, u.amount, u.note, u.createdAt, u.updatedAt, u.deleted], ['c_travel', 'ride', DAY, 12.35, ' 备注 原样 ', t1, t1, undefined]);
  assert.equal(s.data.usage[u.id], u);
  const before = canon(s);
  for (const input of [
    { card: 'c_travel', benefit: 'ride', date: DAY, amount: 0 }, { card: 'c_travel', benefit: 'ride', date: 'tomorrow', amount: 5 },
    { card: 'c_nope', benefit: 'ride', date: DAY, amount: 5 }, { card: 'c_old', benefit: 'ride', date: DAY, amount: 5 },
    { card: 'c_travel', benefit: '__proto__', date: DAY, amount: 5 }, { card: 'c_travel', benefit: '', date: DAY, amount: 5 }, null,
  ]) assert.equal(addUse(s, input, now()), null, JSON.stringify(input));
  assert.equal(canon(s), before);
  assert.ok(addUse(s, { card: 'c_cash', benefit: 'cell', date: '2025-06-01', amount: 10 }, now()));
  const twin = [use(s, 'c_travel', 'ride', DAY, 5), use(s, 'c_travel', 'ride', DAY, 5)];
  assert.notEqual(twin[0].id, twin[1].id, '一笔一条：同一天同样的两笔都在');
});

test('删一笔：软删除、返回删除前的；再删、没有的 → null；用了多少跟着变', () => {
  const s = world();
  const u = use(s, 'c_travel', 'ride', DAY, 20);
  assert.equal(st(s, 'c_travel', 'ride').used, 20);
  const r = removeUse(s, u.id, now());
  assert.deepEqual([r.id, r.deleted, r.amount], [u.id, undefined, 20]);
  assert.deepEqual([s.data.usage[u.id].deleted, s.data.usage[u.id].amount], [true, 20], '内容留着');
  assert.ok(s.data.usage[u.id].updatedAt > u.updatedAt);
  assert.equal(removeUse(s, u.id, now()), null);
  assert.equal(removeUse(s, 'u_nope', now()), null);
  assert.equal(removeUse(s, undefined, now()), null);
  assert.equal(st(s, 'c_travel', 'ride').used, 0);
  assert.deepEqual(usesOf(s, 'c_travel', 'ride'), []);
});

// ---------- 隐藏、自己加的福利 ----------
test('隐藏 / 取消隐藏：存进 card.hidden（排好、不重复）；已经是这样了不盖新时间；卡不在了、key 不对 → null', () => {
  const s = world();
  const c1 = setHidden(s, 'c_travel', 'air', true, now());
  assert.deepEqual(c1.hidden, ['air']);
  assert.equal(setHidden(s, 'c_travel', 'air', true, now()).updatedAt, c1.updatedAt);
  setHidden(s, 'c_travel', 'ride', true, now());
  assert.deepEqual(card(s, 'c_travel').hidden, ['air', 'ride']);
  setHidden(s, 'c_travel', 'air', false, now());
  assert.deepEqual(card(s, 'c_travel').hidden, ['ride']);
  assert.equal(setHidden(s, 'c_nope', 'air', true, now()), null);
  assert.equal(setHidden(s, 'c_old', 'air', true, now()), null);
  assert.equal(setHidden(s, 'c_travel', 'has space', true, now()), null);
  assert.deepEqual(cardStatuses(s, card(s, 'c_travel'), DAY, { hidden: true }).map(x => x.def.key), ['ride'], '「已隐藏（N）」');
});

test('检查自己加的福利：没写名字 ben.err.name；额度没填、美元不对 ben.err.value；张数不是正整数 ben.err.count；多久重置不认识 ben.err.period；只给第一个', () => {
  assert.equal(validateExtra({ name: '停车', value: 25, period: 'month' }), null);
  assert.equal(validateExtra({ name: '停车', value: '$25.50', period: 'month' }), null);
  assert.equal(validateExtra({ name: '房券', value: '', count: '2', period: 'cardYear' }), null);
  assert.equal(validateExtra({ name: '房券', value: null, count: 1, period: 'once' }), null);
  assert.equal(validateExtra({ name: '  ', value: 25, period: 'month' }), 'ben.err.name');
  assert.equal(validateExtra({ name: 'x', period: 'month' }), 'ben.err.value');
  assert.equal(validateExtra({ name: 'x', value: '', count: '  ', period: 'month' }), 'ben.err.value');
  for (const value of [0, -1, 'abc', 12.345, '-3']) assert.equal(validateExtra({ name: 'x', value, period: 'month' }), 'ben.err.value', String(value));
  for (const count of [0, 1.5, '1.5', 'abc', -2]) assert.equal(validateExtra({ name: 'x', count, period: 'month' }), 'ben.err.count', String(count));
  for (const period of ['weekly', '', null, undefined]) assert.equal(validateExtra({ name: 'x', value: 5, period }), 'ben.err.period', String(period));
  assert.equal(validateExtra(null), 'ben.err.name');
  assert.equal(validateExtra({ name: '', value: 0, period: 'x' }), 'ben.err.name');
});

test('自己加的福利：加（x_ 开头的 key、名字去掉两头空格、美元或张数）、改（只给 count 是改成按张数）、删（隐藏列表一起去掉，记过的几笔不删）；不对的 → null 什么也不改', () => {
  const s = world();
  const x = addExtra(s, 'c_travel', { name: ' 停车 ', value: '25', period: 'month', note: '机场' }, now());
  assert.match(x.key, /^x_/);
  assert.deepEqual({ ...x, key: 'K' }, { key: 'K', name: '停车', value: 25, count: null, period: 'month', note: '机场' });
  assert.equal(benefitDefs(card(s, 'c_travel')).at(-1).key, x.key, '排在资料库的后面');
  assert.deepEqual([st(s, 'c_travel', x.key).cap, st(s, 'c_travel', x.key).unit], [25, 'usd']);
  const y = addExtra(s, 'c_travel', { name: '洗车券', count: '3', period: 'year' }, now());
  assert.deepEqual([y.value, y.count, st(s, 'c_travel', y.key).unit], [null, 3, 'count']);
  assert.notEqual(x.key, y.key);
  let before = canon(s);
  assert.equal(addExtra(s, 'c_travel', { name: '', value: 5, period: 'month' }, now()), null);
  assert.equal(addExtra(s, 'c_nope', { name: 'x', value: 5, period: 'month' }, now()), null);
  assert.equal(addExtra(s, 'c_old', { name: 'x', value: 5, period: 'month' }, now()), null);
  assert.equal(canon(s), before);

  const x2 = updateExtra(s, 'c_travel', x.key, { count: 2 }, now());
  assert.deepEqual([x2.key, x2.value, x2.count, x2.name, x2.period, x2.note], [x.key, null, 2, '停车', 'month', '机场']);
  const x3 = updateExtra(s, 'c_travel', x.key, { value: '30.5', name: '停车费', period: 'quarter' }, now());
  assert.deepEqual([x3.value, x3.count, x3.name, x3.period, x3.note], [30.5, null, '停车费', 'quarter', '机场']);
  before = canon(s);
  assert.equal(updateExtra(s, 'c_travel', x.key, { name: '' }, now()), null);
  assert.equal(updateExtra(s, 'c_travel', x.key, { period: 'weekly' }, now()), null);
  assert.equal(updateExtra(s, 'c_travel', 'x_nope', { name: 'x' }, now()), null);
  assert.equal(updateExtra(s, 'c_nope', x.key, { name: 'x' }, now()), null);
  assert.equal(canon(s), before);
  // 新版加的字段原样留着
  s.data.cards.c_travel = normalizeCard({ ...card(s, 'c_travel'), extra: card(s, 'c_travel').extra.map(e => (e.key === x.key ? { ...e, future: 1 } : e)) });
  assert.equal(updateExtra(s, 'c_travel', x.key, { note: '' }, now()).future, 1);

  setHidden(s, 'c_travel', y.key, true, now());
  use(s, 'c_travel', y.key, DAY, 1);
  assert.equal(removeExtra(s, 'c_travel', y.key, now()).key, y.key);
  assert.ok(!card(s, 'c_travel').extra.some(e => e.key === y.key));
  assert.ok(!card(s, 'c_travel').hidden.includes(y.key));
  assert.equal(usesOf(s, 'c_travel', y.key).length, 1, '记过的几笔不删');
  assert.equal(removeExtra(s, 'c_travel', y.key, now()), null);
  assert.equal(removeExtra(s, 'c_nope', x.key, now()), null);
});

test('写进去的记录都整理过：再整理一遍不变；两台设备各记了一笔，合并后两笔都算', () => {
  const s = world();
  use(s, 'c_travel', 'ride', DAY, 5);
  addExtra(s, 'c_travel', { name: '停车', value: 25, period: 'month' }, now());
  setHidden(s, 'c_travel', 'air', true, now());
  assert.equal(canon(normalizeState(s)), canon(s));
  const a = structuredClone(s), b = structuredClone(s);
  use(a, 'c_travel', 'ride', DAY, 3);
  use(b, 'c_travel', 'ride', DAY, 4);
  const m = mergeStates(a, b);
  assert.equal(st(m, 'c_travel', 'ride').used, 12);
  assert.equal(canon(mergeStates(b, a)), canon(m));
});
