// 券（core/vouchers.js 第二版第 4 批）：一张券一条记录（签发日、券上写的到期日、规格、可用 / 已用 / 过期、用的日子、备注），
// 预计发几张（福利那一期的额度）和实际记了收到几张分开，福利页 / 概览按每一张自己的到期日提醒、好几张分开列，
// 以前按张数记的一笔笔确认才补成券（不编签发日、到期日）。资料库换成编的卡（useCatalog），卡、日期全是编的；日期一律传进去
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { blankState, normalizeCard, normalizeRecord, normalizeState, canon } from '../src/core/store.js';
import { useCatalog } from '../src/core/catalog.js';
import { L } from '../src/data/l.js';
import { addUse, benefitDefs, usedInYear } from '../src/core/benefits.js';
import {
  isVoucherDef, voucherState, voucherDaysLeft, vouchersOf, validateVoucher, addVoucher, updateVoucher, useVoucher, removeVoucher, convertUse,
  voucherPeriod, voucherRows, expiringVouchers,
} from '../src/core/vouchers.js';

const T0 = 1_790_000_000_000;
let clock = T0;
const now = () => (clock += 1000);
const nm = en => L(en, en, en);
const prod = (id, benefits) => ({
  id, issuer: 'amex', name: id, short: id, network: 'amex', kind: 'personal', fee: 550, program: 'hilton', face: ['#333333', '#111111'],
  earn: [{ rate: 3, cats: ['other'] }], benefits, perks: [], sources: [], verified: '', asOf: '2026-06',
});
useCatalog([
  prod('t-hotel', [
    { key: 'fnr', name: nm('Free night'), count: 1, period: 'cardYear', afterAnniv: true, worth: 400, voucher: true },
    { key: 'pass', name: nm('Lounge pass'), count: 2, period: 'year', voucher: true, worth: 50 },
    { key: 'credit', name: nm('Credit'), value: 50, period: 'quarter' },
  ]),
]);
after(() => useCatalog());

function world() {
  const s = blankState();
  const put = (id, rec) => (s.data.cards[id] = normalizeCard({ createdAt: T0, updatedAt: T0, status: 'active', ...rec }, id));
  put('c_a', { product: 't-hotel', openDate: '2024-07-14', ending: '1001' });
  put('c_b', { product: 't-hotel', openDate: '2026-02-01', ending: '2002' });
  put('c_closed', { product: 't-hotel', openDate: '2020-03-03', status: 'closed', closeDate: '2026-05-01' });
  return s;
}
const def = (s, id, key) => benefitDefs(s.data.cards[id]).find(d => d.key === key);
const add = (s, input) => { const v = addVoucher(s, input, now()); assert.ok(v, JSON.stringify(input)); return v; };

test('哪些福利是券：资料库写了 voucher: true 的；按美元的不是', () => {
  const s = world();
  assert.deepEqual(benefitDefs(s.data.cards.c_a).map(d => [d.key, isVoucherDef(d)]), [['fnr', true], ['pass', true], ['credit', false]]);
  assert.equal(isVoucherDef(null), false);
});

test('一张券：可用 → 用掉了 / 过了到期日（到期那天还能用）；还有几天到期（到期那天是 1）；没填到期日的一直算可用、不算天数', () => {
  const v = { id: 'v_1', card: 'c_a', benefit: 'fnr', issued: '2026-07-20', expires: '2027-07-19', used: '', spec: '', note: '' };
  assert.deepEqual([voucherState(v, '2027-07-19'), voucherDaysLeft(v, '2027-07-19')], ['open', 1]);
  assert.deepEqual([voucherState(v, '2027-07-20'), voucherDaysLeft(v, '2027-07-20')], ['expired', null]);
  assert.deepEqual([voucherState({ ...v, used: '2026-09-01' }, '2026-10-01'), voucherDaysLeft({ ...v, used: '2026-09-01' }, '2026-10-01')], ['used', null]);
  assert.deepEqual([voucherState({ ...v, expires: '' }, '2030-01-01'), voucherDaysLeft({ ...v, expires: '' }, '2030-01-01')], ['open', null]);
  assert.equal(voucherDaysLeft(v, '2026-12-03'), 229);
});

test('检查：签发日、到期日、用的日子空着可以，填了要合法；到期日不早于签发日；用的日子不早于签发日', () => {
  assert.equal(validateVoucher({}), null);
  assert.equal(validateVoucher({ issued: '2026-07-20', expires: '2027-07-19', used: '2026-08-01' }), null);
  assert.equal(validateVoucher({ issued: '7/20' }), 'vch.err.issued');
  assert.equal(validateVoucher({ expires: '2027-02-30' }), 'vch.err.expires');
  assert.equal(validateVoucher({ issued: '2026-07-20', expires: '2026-07-19' }), 'vch.err.order');
  assert.equal(validateVoucher({ used: 'yesterday' }), 'vch.err.used');
  assert.equal(validateVoucher({ issued: '2026-07-20', used: '2026-07-01' }), 'vch.err.usedEarly');
});

test('收到一张、改、用掉、改回没用、删：v_ 开头、字去掉两头空格；id、卡、福利不变；不对的什么也不改；同一项好几张分开，能用的按到期日排在前面', () => {
  const s = world();
  const a = add(s, { card: 'c_a', benefit: 'fnr', issued: '2026-07-20', expires: '2027-07-19', spec: ' 每晚 15 万点以内 ', note: '' });
  const b = add(s, { card: 'c_a', benefit: 'fnr', issued: '2025-07-20', expires: '2027-01-31', note: '延期过' });
  assert.match(a.id, /^v_/);
  assert.deepEqual([a.card, a.benefit, a.spec, a.used, a.from], ['c_a', 'fnr', '每晚 15 万点以内', '', '']);
  assert.deepEqual(vouchersOf(s, 'c_a', 'fnr', '2026-12-03').map(v => v.id), [b.id, a.id], '早到期的在前');
  assert.equal(addVoucher(s, { card: 'c_nope', benefit: 'fnr' }, now()), null);
  assert.equal(addVoucher(s, { card: 'c_a', benefit: 'fnr', expires: 'soon' }, now()), null);
  assert.equal(addVoucher(s, { card: 'c_a', benefit: '__proto__' }, now()), null);
  const used = useVoucher(s, b.id, '2026-12-01', now());
  assert.deepEqual([used.id, used.used, voucherState(used, '2026-12-03')], [b.id, '2026-12-01', 'used']);
  assert.deepEqual(vouchersOf(s, 'c_a', 'fnr', '2026-12-03').map(v => v.id), [a.id, b.id], '用过的放后面');
  assert.equal(updateVoucher(s, b.id, { used: '' }, now()).used, '');
  assert.equal(updateVoucher(s, a.id, { expires: '2026-01-01' }, now()), null, '到期日早于签发日');
  assert.equal(s.data.vouchers[a.id].expires, '2027-07-19');
  const at = s.data.vouchers[a.id].updatedAt;
  assert.equal(updateVoucher(s, a.id, { spec: '每晚 15 万点以内' }, now()).updatedAt, at, '内容没变不盖新时间');
  assert.equal(removeVoucher(s, a.id, now()).id, a.id);
  assert.ok(s.data.vouchers[a.id].deleted);
  assert.equal(removeVoucher(s, a.id, now()), null);
  assert.equal(updateVoucher(s, a.id, { note: 'x' }, now()), null);
});

test('预计和实际分开：这个卡年预计 1 张、签发日在这一期里的才算收到；开卡那一年（续卡后才发）预计 0；以前按张数记的算收到过', () => {
  const s = world();
  const p0 = voucherPeriod(s, s.data.cards.c_a, def(s, 'c_a', 'fnr'), '2026-12-03');
  assert.deepEqual([p0.expected, p0.received, p0.missing, p0.status.win.start], [1, 0, 1, '2026-07-14']);
  add(s, { card: 'c_a', benefit: 'fnr', issued: '2025-08-01', expires: '2026-08-01' });
  assert.equal(voucherPeriod(s, s.data.cards.c_a, def(s, 'c_a', 'fnr'), '2026-12-03').received, 0, '上个卡年发的不算这一期');
  add(s, { card: 'c_a', benefit: 'fnr', issued: '', expires: '2027-12-31' });
  assert.equal(voucherPeriod(s, s.data.cards.c_a, def(s, 'c_a', 'fnr'), '2026-12-03').received, 0, '没填签发日的不算进哪一期');
  add(s, { card: 'c_a', benefit: 'fnr', issued: '2026-07-20', expires: '2027-07-19' });
  assert.deepEqual(['expected', 'received', 'missing'].map(k => voucherPeriod(s, s.data.cards.c_a, def(s, 'c_a', 'fnr'), '2026-12-03')[k]), [1, 1, 0]);
  const first = voucherPeriod(s, s.data.cards.c_b, def(s, 'c_b', 'fnr'), '2026-12-03');
  assert.deepEqual([first.status.state, first.expected, first.missing], ['firstYear', 0, 0]);
  addUse(s, { card: 'c_b', benefit: 'pass', date: '2026-03-01', amount: 2 }, now());
  assert.deepEqual(['expected', 'received', 'missing'].map(k => voucherPeriod(s, s.data.cards.c_b, def(s, 'c_b', 'pass'), '2026-12-03')[k]), [2, 2, 0]);
});

test('福利页、概览：每一张能用的券一行（好几张分开、按到期日），关掉的卡上的券照样列；在用的卡这一期还没记收到的另一行；快到期按每一张自己的到期日', () => {
  const s = world();
  const late = add(s, { card: 'c_a', benefit: 'fnr', issued: '2026-07-20', expires: '2027-07-19' });
  const soon = add(s, { card: 'c_a', benefit: 'fnr', issued: '2025-07-20', expires: '2027-01-15' });
  const old = add(s, { card: 'c_closed', benefit: 'fnr', issued: '2025-03-03', expires: '2026-12-20' });
  add(s, { card: 'c_a', benefit: 'pass', issued: '2026-01-05', expires: '2026-12-31', used: '2026-06-01' });
  add(s, { card: 'c_a', benefit: 'pass', issued: '2026-01-05', expires: '2026-11-30' });       // 过期了
  const rows = voucherRows(s, '2026-12-03');
  assert.deepEqual(rows.map(r => r.voucher ? r.voucher.id : `${r.card.id}:${r.def.key}:${r.missing}`),
    [old.id, soon.id, late.id, 'c_b:pass:2'], '用过的、过期的不列（c_a 今年的两张通行证都收到了：一张用了、一张过期）；c_b 还差 2 张；c_b 的房晚是开卡那一年');
  assert.deepEqual(rows.slice(0, 3).map(r => r.daysLeft), [18, 44, 229]);
  assert.deepEqual(expiringVouchers(s, '2026-12-03', 60).map(r => r.voucher.id), [old.id, soon.id]);
  assert.deepEqual(expiringVouchers(s, '2026-12-03', 18).map(r => r.voucher.id), [old.id], '到期那天算 1 天：正好 18 天算');
});

test('以前按张数记的补成券：确认了才补，几张补几张，用的日子默认是那一笔的、签发日到期日照填的（不填就空着）；那一笔删掉、券记着从哪来；今年回报不变', () => {
  const s = world();
  const one = addUse(s, { card: 'c_a', benefit: 'fnr', date: '2026-08-10', amount: 1, note: '纽约' }, now());
  const two = addUse(s, { card: 'c_a', benefit: 'pass', date: '2026-05-01', amount: 2 }, now());
  const before = usedInYear(s, s.data.cards.c_a, 2026);
  assert.equal(before, 400 + 2 * 50);
  const [v] = convertUse(s, one.id, { issued: '2026-07-20', expires: '2027-07-19' }, now());
  assert.deepEqual([v.used, v.issued, v.expires, v.note, v.from], ['2026-08-10', '2026-07-20', '2027-07-19', '纽约', one.id]);
  assert.ok(s.data.usage[one.id].deleted);
  const pair = convertUse(s, two.id, {}, now());
  assert.deepEqual(pair.map(x => [x.used, x.issued, x.expires, x.from]), [['2026-05-01', '', '', two.id], ['2026-05-01', '', '', two.id]], '没填的就空着');
  assert.equal(convertUse(s, two.id, {}, now()), null, '同一笔不会补两次');
  assert.equal(convertUse(s, 'u_nope', {}, now()), null);
  const three = addUse(s, { card: 'c_a', benefit: 'fnr', date: '2026-09-01', amount: 1 }, now());
  assert.equal(convertUse(s, three.id, { expires: 'x' }, now()), null);
  assert.equal(s.data.usage[three.id].deleted, undefined, '不对的什么也不改');
  assert.equal(usedInYear(s, s.data.cards.c_a, 2026), before + 400, '补成券以后今年回报照算（用掉的券 × worth）');
});

test('审查发现的：补成券（签发日没填）以后这一期还算收到过，不会又提示「还没记收到」；自己加的券的福利删了、不再一张张记、隐藏了，它的券不再列（记录留着）', async () => {
  const s = world();
  const u = addUse(s, { card: 'c_a', benefit: 'fnr', date: '2026-08-10', amount: 1 }, now());
  assert.deepEqual(['received', 'missing'].map(k => voucherPeriod(s, s.data.cards.c_a, def(s, 'c_a', 'fnr'), '2026-12-03')[k]), [1, 0]);
  convertUse(s, u.id, {}, now());
  assert.deepEqual(['received', 'missing'].map(k => voucherPeriod(s, s.data.cards.c_a, def(s, 'c_a', 'fnr'), '2026-12-03')[k]), [1, 0], '用的日子在这一期里');
  const { addExtra, removeExtra, updateExtra, setHidden } = await import('../src/core/benefits.js');
  const x = addExtra(s, 'c_a', { name: '免运费券', count: 2, period: 'quarter', voucher: true }, now());
  add(s, { card: 'c_a', benefit: x.key, issued: '2026-10-02', expires: '2026-12-31' });
  const keys = () => voucherRows(s, '2026-12-03').filter(r => r.voucher).map(r => r.def.key);
  assert.deepEqual(keys(), [x.key]);
  updateExtra(s, 'c_a', x.key, { voucher: false }, now());
  assert.deepEqual(keys(), [], '不再一张张记了：券的面板打不开，不列');
  updateExtra(s, 'c_a', x.key, { voucher: true }, now());
  setHidden(s, 'c_a', x.key, true, now());
  assert.deepEqual(keys(), [], '隐藏了不催');
  setHidden(s, 'c_a', x.key, false, now());
  removeExtra(s, 'c_a', x.key, now());
  assert.deepEqual(keys(), [], '删了');
  assert.equal(Object.values(s.data.vouchers).filter(v => v.benefit === x.key && !v.deleted).length, 1, '券的记录留着');
});

test('整理和同步：券的字段整理过、再整理一遍不变；旧版不认识的集合原样留着（旧版同步时不丢）', () => {
  const raw = { id: 'v_x', updatedAt: 5, card: 'c_a', benefit: 'fnr', issued: '2026-07-20', expires: 'someday', used: null, spec: 3, note: undefined, extra: 'kept' };
  const r = normalizeRecord('vouchers', raw);
  assert.deepEqual([r.issued, r.expires, r.used, r.spec, r.note, r.from, r.extra, r.createdAt], ['2026-07-20', 'someday', '', '3', '', '', 'kept', 5], '认不出的日子原样留着（当不知道）');
  assert.equal(canon(normalizeRecord('vouchers', r)), canon(r));
  const s = world();
  s.data.vouchers = { v_x: raw };
  const again = normalizeState(JSON.parse(JSON.stringify(s)));
  assert.equal(again.data.vouchers.v_x.extra, 'kept');
});
