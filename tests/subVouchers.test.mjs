// 开卡奖励发的券（core/vouchers.js 的 addSubVouchers / linkSubVouchers / unlinkSubVouchers）：用户确认收到以后在卡上建一项一张张记的券
// （key 固定 x_sub、一次性、张数是用户填的），每张券的签发日不知道就空着、到期日照券上写的；重复点、撤销后再点、两台设备各点一次都是同一项；
// 以前自己建过的券能关联过来；开卡奖励的到账状态和这些券互不影响；自己加的券没有估值，不和开卡奖励重复算钱。
// 资料库换成编的卡（useCatalog），卡、日期全是编的；日期一律传进去
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { blankState, normalizeCard, normalizeState, canon, mergeStates } from '../src/core/store.js';
import { useCatalog } from '../src/core/catalog.js';
import { L } from '../src/data/l.js';
import { benefitDefs, allStatuses, usedInYear, updateExtra, addExtra } from '../src/core/benefits.js';
import { clearSub, setSubPaid, saveCard } from '../src/core/cards.js';
import * as state from '../src/core/state.js';
import {
  SUB_KEY, subVoucherExtra, linkableExtras, addSubVouchers, linkSubVouchers, unlinkSubVouchers,
  addVoucher, useVoucher, vouchersOf, voucherPeriod, voucherRows, isVoucherDef,
} from '../src/core/vouchers.js';

const T0 = 1_790_000_000_000;
let clock = T0;
const now = () => (clock += 1000);
const nm = en => L(en, en, en);
useCatalog([{
  id: 't-hotel', issuer: 'amex', name: 't-hotel', short: 'Hotel', network: 'amex', kind: 'personal', fee: 0, program: 'hilton', face: ['#333333', '#111111'],
  earn: [{ rate: 3, cats: ['other'] }], benefits: [{ key: 'fnr', name: nm('Anniversary night'), count: 1, voucher: true, period: 'cardYear', afterAnniv: true, worth: 300 }],
  perks: [], sources: [], verified: '', asOf: '2026-06',
}]);
after(() => useCatalog());

const DAY = '2026-12-03';
/** c_h：开卡奖励只写了一句话（旧数据的样子）；c_m：以前自己建过一张张记的券（一次性 1 张）、还有一项按美元的 */
function world() {
  const s = blankState();
  const put = (id, rec) => (s.data.cards[id] = normalizeCard({ createdAt: T0, updatedAt: T0, status: 'active', ...rec }, id));
  put('c_h', { product: 't-hotel', openDate: '2026-03-10', ending: '1001', sub: { offer: '示例：消费满额送积分和一晚房券' } });
  put('c_m', { product: 't-hotel', openDate: '2026-02-01', ending: '2002', sub: { offer: '示例奖励', paid: 'yes', got: '2026-05-01' }, extra: [
    { key: 'x_mine', name: '开卡房券', value: null, count: 1, period: 'once', note: '', voucher: true },
    { key: 'x_cash', name: '示例额度', value: 20, count: null, period: 'year', note: '' },
  ] });
  s.data.vouchers.v_old = { id: 'v_old', createdAt: T0, updatedAt: T0, card: 'c_m', benefit: 'x_mine', issued: '', expires: '2027-05-01', used: '', spec: '', note: '', from: '' };
  return s;
}
const extras = (s, id) => s.data.cards[id].extra;

test('记开卡奖励的券：建一项一次性、一张张记的（张数照用户填的）；再点是改同一项，不另建；名字、张数不对什么也不改', () => {
  const s = world();
  assert.equal(subVoucherExtra(s.data.cards.c_h), null);
  const x = addSubVouchers(s, 'c_h', { name: ' 免费房晚 ', count: '2' }, now());
  assert.deepEqual(x, { key: SUB_KEY, name: '免费房晚', value: null, count: 2, period: 'once', note: '', voucher: true, source: 'sub' });
  assert.equal(subVoucherExtra(s.data.cards.c_h).key, SUB_KEY);
  assert.ok(isVoucherDef(benefitDefs(s.data.cards.c_h).find(d => d.key === SUB_KEY)), '按券记，用券的面板');
  addSubVouchers(s, 'c_h', { name: '免费房晚', count: 3 }, now());
  assert.deepEqual(extras(s, 'c_h').map(e => [e.key, e.count]), [[SUB_KEY, 3]], '同一项');
  const before = canon(s.data.cards.c_h);
  assert.equal(addSubVouchers(s, 'c_h', { name: '', count: 1 }, now()), null);
  assert.equal(addSubVouchers(s, 'c_h', { name: '房券', count: '0' }, now()), null);
  assert.equal(addSubVouchers(s, 'c_h', { name: '房券', count: '1.5' }, now()), null);
  assert.equal(addSubVouchers(s, 'c_nope', { name: '房券', count: 1 }, now()), null);
  assert.equal(canon(s.data.cards.c_h), before);
  assert.equal(s.data.cards.c_h.sub.offer, '示例：消费满额送积分和一晚房券', '只写了一句话的开卡奖励照旧，不从字里推断张数');
});

test('每张券：签发日不知道就空着也算收到（一次性的只有一期）；到期日各自的；还差几张在券的列表里提醒；用掉一张照常', () => {
  const s = world();
  addSubVouchers(s, 'c_h', { name: '免费房晚', count: 2 }, now());
  const def = benefitDefs(s.data.cards.c_h).find(d => d.key === SUB_KEY);
  let p = voucherPeriod(s, s.data.cards.c_h, def, DAY);
  assert.deepEqual([p.expected, p.received, p.missing], [2, 0, 2]);
  assert.deepEqual(voucherRows(s, DAY).filter(r => r.card.id === 'c_h').map(r => [r.def.key, r.missing]), [[SUB_KEY, 2]]);
  const a = addVoucher(s, { card: 'c_h', benefit: SUB_KEY, issued: '', expires: '2027-04-30' }, now());
  const b = addVoucher(s, { card: 'c_h', benefit: SUB_KEY, issued: '2026-06-02', expires: '2027-06-01' }, now());
  assert.equal(a.issued, '', '不编签发日');
  p = voucherPeriod(s, s.data.cards.c_h, def, DAY);
  assert.deepEqual([p.expected, p.received, p.missing], [2, 2, 0]);
  assert.deepEqual(voucherRows(s, DAY).filter(r => r.card.id === 'c_h').map(r => [r.voucher && r.voucher.id, r.voucher && r.voucher.expires, r.missing]),
    [[a.id, '2027-04-30', 0], [b.id, '2027-06-01', 0]], '两张分开列、按各自的到期日');
  useVoucher(s, a.id, '2026-12-01', now());
  assert.deepEqual(vouchersOf(s, 'c_h', SUB_KEY, DAY).map(v => [v.id, v.used]), [[b.id, ''], [a.id, '2026-12-01']]);
});

test('以前建过的券能关联过来（不另建，券、名字、张数不动）；再记是改那一项；同一张卡只关联一项；取消关联留着券', () => {
  const s = world();
  assert.deepEqual(linkableExtras(s.data.cards.c_m).map(e => e.key), ['x_mine'], '只有一张张记的');
  const x = linkSubVouchers(s, 'c_m', 'x_mine', now());
  assert.equal(x.source, 'sub');
  assert.deepEqual([x.name, x.count], ['开卡房券', 1]);
  assert.equal(subVoucherExtra(s.data.cards.c_m).key, 'x_mine');
  assert.deepEqual(linkableExtras(s.data.cards.c_m), []);
  addSubVouchers(s, 'c_m', { name: '开卡房券', count: 2 }, now());
  assert.deepEqual(extras(s, 'c_m').map(e => [e.key, e.count, e.source || '']), [['x_mine', 2, 'sub'], ['x_cash', null, '']], '改关联的那一项，不建 x_sub');
  assert.equal(linkSubVouchers(s, 'c_m', 'x_cash', now()), null, '按美元的不能关联');
  assert.equal(linkSubVouchers(s, 'c_m', 'x_nope', now()), null);
  // 另建一项再关联它：原来那一项取消关联
  const other = addExtra(s, 'c_m', { name: '另一张券', count: 1, period: 'once', voucher: true }, now());
  linkSubVouchers(s, 'c_m', other.key, now());
  assert.deepEqual(extras(s, 'c_m').filter(e => e.source === 'sub').map(e => e.key), [other.key]);
  assert.ok(unlinkSubVouchers(s, 'c_m', now()));
  assert.equal(subVoucherExtra(s.data.cards.c_m), null);
  assert.equal(unlinkSubVouchers(s, 'c_m', now()), null, '没有关联的');
  assert.deepEqual(vouchersOf(s, 'c_m', 'x_mine', DAY).map(v => v.id), ['v_old'], '券留着');
  // 取消关联过的 x_sub 再记：还是那一项
  addSubVouchers(s, 'c_h', { name: '房券', count: 1 }, now());
  unlinkSubVouchers(s, 'c_h', now());
  addSubVouchers(s, 'c_h', { name: '房券', count: 2 }, now());
  assert.deepEqual(extras(s, 'c_h').map(e => [e.key, e.count, e.source]), [[SUB_KEY, 2, 'sub']]);
});

test('到账状态和券互不影响：标到账不建券、券用掉不改到账；「无开卡奖励」、编辑页保存、改自定义福利都不删券、不动关联', () => {
  const s = world();
  addSubVouchers(s, 'c_h', { name: '免费房晚', count: 1 }, now());
  const v = addVoucher(s, { card: 'c_h', benefit: SUB_KEY, expires: '2027-04-30' }, now());
  setSubPaid(s, 'c_h', 'yes', DAY, now());
  assert.deepEqual(vouchersOf(s, 'c_h', null, DAY).map(x => [x.id, x.used]), [[v.id, '']], '标到账不建、不用掉券');
  useVoucher(s, v.id, DAY, now());
  assert.equal(s.data.cards.c_h.sub.paid, 'yes');
  assert.equal(s.data.cards.c_h.sub.got, DAY, '券用掉不改到账');
  saveCard(s, { ...s.data.cards.c_h, name: '改个名字' }, now());
  assert.equal(subVoucherExtra(s.data.cards.c_h).key, SUB_KEY, '编辑页保存留着');
  updateExtra(s, 'c_h', SUB_KEY, { name: '改名的房券' }, now());
  assert.equal(subVoucherExtra(s.data.cards.c_h).name, '改名的房券', '改名不丢关联');
  clearSub(s, 'c_h', now());
  assert.equal(s.data.cards.c_h.sub.none, true);
  assert.equal(subVoucherExtra(s.data.cards.c_h).key, SUB_KEY, '清掉开卡奖励不删那一项');
  assert.deepEqual(vouchersOf(s, 'c_h', SUB_KEY, DAY).map(x => [x.id, x.used]), [[v.id, DAY]], '也不删券、不改用没用');
});

test('不重复算钱：开卡奖励的券不进额度合计，没有估值，今年回报不因为它多算', () => {
  const s = world();
  const settings = canon(s.settings);
  addSubVouchers(s, 'c_h', { name: '免费房晚', count: 1 }, now());
  const v = addVoucher(s, { card: 'c_h', benefit: SUB_KEY, expires: '2027-04-30' }, now());
  useVoucher(s, v.id, '2026-11-01', now());
  assert.ok(!allStatuses(s, DAY).some(r => r.status.def.key === SUB_KEY));
  assert.equal(usedInYear(s, s.data.cards.c_h, 2026), 0);
  assert.equal(canon(s.settings), settings, '设置（个人估值）不动');
});

test('撤销以后再记还是同一项（x_sub），撤销前记在它上面的券又对得上', () => {
  state.load({ storage: null });
  try {
    state.mutate(s => { Object.assign(s.data, world().data); });
    state.mutate(s => addSubVouchers(s, 'c_h', { name: '免费房晚', count: 1 }, now()), { undoLabel: '记下' });
    const v = state.mutate(s => addVoucher(s, { card: 'c_h', benefit: SUB_KEY, expires: '2027-04-30' }, now()), { undoLabel: '收到一张' });
    state.undo();
    state.undo();
    assert.equal(subVoucherExtra(state.getState().data.cards.c_h), null, '撤销了');
    state.mutate(s => addSubVouchers(s, 'c_h', { name: '免费房晚', count: 1 }, now()), { undoLabel: '再记' });
    assert.equal(subVoucherExtra(state.getState().data.cards.c_h).key, SUB_KEY);
    assert.equal(state.getState().data.vouchers[v.id].deleted, true, '撤销收到的那张是软删除');
    state.mutate(s => addVoucher(s, { card: 'c_h', benefit: SUB_KEY, expires: '2027-04-30' }, now()));
    assert.equal(vouchersOf(state.getState(), 'c_h', SUB_KEY, DAY).length, 1);
  } finally { state.load({ storage: null }); }
});

test('两台设备各记一次：合并以后只有一项 x_sub，两边各自收到的券都在、都对得上；备份来回一次不变；没有 source 的旧数据照旧', () => {
  const a = world(), b = normalizeState(JSON.parse(JSON.stringify(a)));
  addSubVouchers(a, 'c_h', { name: '免费房晚', count: 1 }, now());
  const va = addVoucher(a, { card: 'c_h', benefit: SUB_KEY, expires: '2027-04-30' }, now());
  addSubVouchers(b, 'c_h', { name: 'Free night', count: 2 }, now());
  const vb = addVoucher(b, { card: 'c_h', benefit: SUB_KEY, expires: '2027-06-30' }, now());
  const ab = mergeStates(a, b), ba = mergeStates(b, a);
  assert.equal(canon(ab), canon(ba), '顺序无关');
  assert.equal(canon(mergeStates(ab, ab)), canon(ab), '重复合并不变');
  assert.deepEqual(ab.data.cards.c_h.extra.map(e => e.key), [SUB_KEY]);
  assert.deepEqual(vouchersOf(ab, 'c_h', SUB_KEY, DAY).map(v => v.id).sort(), [va.id, vb.id].sort());
  assert.equal(canon(normalizeState(JSON.parse(JSON.stringify(ab)))), canon(normalizeState(ab)));
  const old = world();
  assert.equal(subVoucherExtra(old.data.cards.c_m), null, '旧的自己加的券（没有 source）不是开卡奖励的');
  assert.deepEqual(voucherRows(old, DAY).filter(r => r.card.id === 'c_m').map(r => [r.voucher && r.voucher.id, r.missing]), [['v_old', 0]],
    '以前「一次性 + 张数 + 一张张记」的券照旧：签发日空着也算收到');
});

test('新建开卡奖励券不占用别的来源：已算到消费达标的 x_sub 不改、面板里选「新建另一项」不改取消关联过的那一项；另起的键按顺序、两台设备一致', () => {
  const s = world();
  // 取消关联过的 x_sub 后来被关联到消费达标：名字、张数、券都留在消费达标那边
  addSubVouchers(s, 'c_h', { name: '旧房券', count: 1 }, now());
  const v = addVoucher(s, { card: 'c_h', benefit: SUB_KEY, issued: '2026-04-01', expires: '2027-04-01' }, now());
  unlinkSubVouchers(s, 'c_h', now());
  s.data.cards.c_h = normalizeCard({ ...s.data.cards.c_h, extra: s.data.cards.c_h.extra.map(e => (e.key === SUB_KEY ? { ...e, goalRule: 'spend' } : e)) }, 'c_h');
  const vBefore = JSON.stringify(s.data.vouchers[v.id]);
  const x = addSubVouchers(s, 'c_h', { name: '新房券', count: 2 }, now());
  assert.equal(x.key, SUB_KEY + '2');
  assert.deepEqual(extras(s, 'c_h').map(e => [e.key, e.name, e.count, e.source || '', e.goalRule || '']), [[SUB_KEY, '旧房券', 1, '', 'spend'], [SUB_KEY + '2', '新房券', 2, 'sub', '']]);
  assert.equal(JSON.stringify(s.data.vouchers[v.id]), vBefore, '消费达标的券不划过来');
  assert.deepEqual(vouchersOf(s, 'c_h', SUB_KEY + '2', DAY), []);
  // 取消关联过、还能关联的 x_sub：用户选「新建另一项」时另建，不改名、不把它的券算进新项
  const t = world();
  addSubVouchers(t, 'c_h', { name: '旧房券', count: 1 }, now());
  const w = addVoucher(t, { card: 'c_h', benefit: SUB_KEY, issued: '2026-04-01', expires: '2027-04-01' }, now());
  unlinkSubVouchers(t, 'c_h', now());
  assert.deepEqual(linkableExtras(t.data.cards.c_h).map(e => e.key), [SUB_KEY], '旧项列在可关联里');
  const a = mergeStates(t, t), b = mergeStates(t, t);
  const y = addSubVouchers(a, 'c_h', { name: '另一张房券', count: 1 }, now(), { another: true });
  addSubVouchers(b, 'c_h', { name: '另一张房券', count: 1 }, now(), { another: true });
  assert.equal(y.key, SUB_KEY + '2');
  assert.deepEqual(extras(a, 'c_h').map(e => [e.key, e.name, e.source || '']), [[SUB_KEY, '旧房券', ''], [SUB_KEY + '2', '另一张房券', 'sub']]);
  assert.deepEqual(vouchersOf(a, 'c_h', SUB_KEY, DAY).map(z => z.id), [w.id], '旧项的券还在旧项上');
  assert.deepEqual(extras(b, 'c_h').map(e => e.key), extras(a, 'c_h').map(e => e.key), '两台设备另起的是同一个键');
  // 没有旧项时照常是 x_sub
  const u = world();
  assert.equal(addSubVouchers(u, 'c_h', { name: '房券', count: 1 }, now(), { another: true }).key, SUB_KEY);
});
