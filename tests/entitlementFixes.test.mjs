// 权益目录复查补的回归（编造目录与记录，日期都传进去）：整节的待确认只写一次、不挡登记；登记状态按稳定 key 记；
// 说过不适用的不再挂待办；券按这一期还差几张提醒（收到用掉的、AU 的不等）；关掉的卡上还能用的券照样列；
// 记过的每年自动到账到了下一期照样提醒；在等 4 年的不是待办；开卡奖励不能关联消费达标的券；已关卡的说明每条写一次；同一张卡的标题不重名
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { L, classifiedPerk, coverPerk } from '../src/data/l.js';
import { useCatalog, perkGroups } from '../src/core/catalog.js';
import { blankState, normalizeCard, normalizeVoucher, normalizeUsage } from '../src/core/store.js';
import { cardEntitlements, cardPending, visibleEntitlements, setEntitlementSetup, ensureGoalVouchers, perkLabel } from '../src/core/entitlements.js';
import { setOpt } from '../src/core/benefits.js';
import { setGoal } from '../src/core/goals.js';
import { linkableExtras, linkSubVouchers, addSubVouchers } from '../src/core/vouchers.js';

const nm = s => L(s, s, s);
const DAY = '2026-12-23';
const base = {
  id: 't-fix', issuer: 'example', name: 'Example Fix Card', short: 'Fix', network: 'visa', kind: 'personal', fee: 95, program: 'cash', face: ['#333333', '#111111'], earn: [{ rate: 1, cats: ['other'] }],
  benefits: [
    { key: 'promoA', name: nm('Monthly promo'), value: 10, period: 'month', who: 'cohort', enroll: true, optGroup: 'promo', cond: nm('Cohort A') },
    { key: 'promoB', name: nm('Quarterly promo'), value: 10, period: 'quarter', who: 'cohort', enroll: true, optGroup: 'promo', cond: nm('Cohort B') },
    { key: 'night', name: nm('Anniversary night'), count: 1, voucher: true, period: 'cardYear', afterAnniv: true },
    { key: 'shared', name: nm('Shared pass'), count: 1, voucher: true, period: 'year', holder: 'account' },
    { key: 'ge', name: nm('Global Entry'), value: 120, period: '4y' },
  ],
  goals: [
    { key: 'annual', name: nm('Annual nights'), kind: 'eliteNight', period: 'year', deposit: true, reward: nm('Nights') },
    { key: 'spend', name: nm('Spend night'), kind: 'freeNight', period: 'year', steps: [1000], rewards: [nm('A night')] },
  ],
  perks: [
    classifiedPerk('travel', nm('Gold status')),
    classifiedPerk('travel', nm('Activate complimentary membership'), { key: 'member' }),
    coverPerk(nm('Trip delay cover')),
    classifiedPerk('rewards', nm('Annual nights details'), { sameAs: 'goal:annual' }),
    classifiedPerk('protection', nm('Trip delay cover again'), { sameAs: 'perk:2' }),
    classifiedPerk('travel', nm('Lounge access'), { key: 'lounge', parts: [{ key: 'club', kind: 'travel', name: nm('Club'), enroll: true }, { key: 'pass', kind: 'travel', name: nm('Pass'), enroll: false }] }),
  ],
  pending: [{ on: 'perks', text: nm('Insurance exclusions not read') }],
  sources: [], verified: '', asOf: '2026-12',
};
useCatalog([base]);
after(() => useCatalog());

function world(patch = {}, more = null) {
  const s = blankState();
  s.data.cards.c = normalizeCard({ id: 'c', createdAt: 1, updatedAt: 1, product: 't-fix', status: 'active', openDate: '2024-06-01', ...patch }, 'c');
  if (more) more(s);
  return s;
}
const rows = (s, day = DAY) => cardEntitlements(s, s.data.cards.c, day);
const row = (s, key, day = DAY) => rows(s, day).find(r => r.key === key);

test('整节的待确认只写一次（cardPending），不挂到每一项上，也不挡要登记的项目进进度、登记以后进可用', () => {
  const s = world();
  assert.deepEqual(cardPending(base).map(x => x.en), ['Insurance exclusions not read']);
  for (const r of rows(s)) assert.ok(!r.pending.some(x => x.en === 'Insurance exclusions not read'), r.key);
  assert.equal(row(s, 'perk:1').progress, true, '要登记的照样进进度');
  assert.ok(setEntitlementSetup(s, 'c', 'perk:1', true, DAY, 10));
  assert.equal(row(s, 'perk:1').available, true, '登记以后进可用');
  assert.equal(row(s, 'goal:annual').pending.length, 0, '同一件事合并进来的说明也不带整节的待确认');
});

test('登记状态按资料库写的稳定 key 记（perk:<key>[:<部分>]）：说明挪动、删掉一条以后还在原来那一项上；没有 key 的说明不问登记', () => {
  const s = world();
  assert.ok(setEntitlementSetup(s, 'c', 'perk:1', true, DAY, 10));
  assert.ok(setEntitlementSetup(s, 'c', 'perk:5:club', true, DAY, 11));
  assert.deepEqual(s.data.cards.c.benefitSetup, { 'perk:member': true, 'perk:lounge:club': true });
  assert.equal(setEntitlementSetup(s, 'c', 'perk:0', true, DAY, 12), null, '没有 key 的不记');
  // 资料更新：第一条挪进了别处，后面的序号都往前挪一位
  useCatalog([{ ...base, perks: base.perks.slice(1).map(p => (p.sameAs === 'perk:2' ? { ...p, sameAs: 'perk:1' } : p)), pending: [] }]);
  try {
    assert.equal(row(s, 'perk:0').setup, true, 'membership 现在是第 0 条，登记状态跟着它');
    assert.equal(row(s, 'perk:4:club').setup, true);
    assert.equal(row(s, 'perk:1').setup, null, '原来第 1 条的位置上换成了别的，不会冒认');
  } finally { useCatalog([base]); }
});

test('说过不适用的（optOut）：不再问登记、不留在进度里；互斥的另一档确认以后这一档也一样', () => {
  const s = world();
  assert.equal(row(s, 'benefit:promoA').progress, true, '资格待确认在进度里');
  assert.equal(row(s, 'benefit:promoA').setupNeeded, false, '先确认资格，再问登记');
  setOpt(s, 'c', 'promoA', true, 10);
  assert.equal(s.data.cards.c.opt.promoB, false, '互斥的另一档自动改成不适用');
  const b = row(s, 'benefit:promoB');
  assert.deepEqual([b.status.state, b.progress, b.setupNeeded, b.available], ['optOut', false, false, false]);
  const a = row(s, 'benefit:promoA');
  assert.deepEqual([a.progress, a.setupNeeded, a.available], [true, true, false], '确认有了：要登记');
  assert.ok(setEntitlementSetup(s, 'c', 'benefit:promoA', true, DAY, 20));
  assert.deepEqual([row(s, 'benefit:promoA').progress, row(s, 'benefit:promoA').available], [false, true]);
});

test('券：这一期还差几张没记收到才等着到账；收到并用掉的、AU 的不等；以前一期的券还能用也照样提醒这一期的', () => {
  // 2026-06-01 起的这个卡年：还没记
  let s = world();
  assert.deepEqual([row(s, 'benefit:night').missing, row(s, 'benefit:night').progress], [1, true]);
  // 这一期的收到了、用掉了：不再等
  s = world({}, x => { x.data.vouchers.v1 = normalizeVoucher({ id: 'v1', createdAt: 1, updatedAt: 1, card: 'c', benefit: 'night', issued: '2026-06-05', expires: '2027-06-04', used: '2026-09-01' }, 'v1'); });
  assert.deepEqual([row(s, 'benefit:night').missing, row(s, 'benefit:night').progress, row(s, 'benefit:night').available], [0, false, false]);
  // 上一期的还能用、这一期的没记：可用，也照样提醒
  s = world({}, x => { x.data.vouchers.v0 = normalizeVoucher({ id: 'v0', createdAt: 1, updatedAt: 1, card: 'c', benefit: 'night', issued: '2025-06-05', expires: '2027-01-31' }, 'v0'); });
  assert.deepEqual([row(s, 'benefit:night').missing, row(s, 'benefit:night').progress, row(s, 'benefit:night').available], [1, true, true]);
  // AU：券记在主卡上，不挂待办
  s = world({ au: true });
  for (const k of ['benefit:night', 'benefit:shared']) assert.equal(row(s, k).progress, false, k);
});

test('关掉的卡：只列还能用的券（可用），额度、进度、说明、消费达标不列', () => {
  const s = world({ status: 'closed', closeDate: '2026-11-01' }, x => {
    x.data.vouchers.v0 = normalizeVoucher({ id: 'v0', createdAt: 1, updatedAt: 1, card: 'c', benefit: 'night', issued: '2026-06-05', expires: '2027-03-12' }, 'v0');
  });
  assert.deepEqual(rows(s).map(r => [r.key, r.available, r.progress, r.closed]), [['benefit:night', true, false, true]]);
  s.data.vouchers.v0 = { ...s.data.vouchers.v0, used: '2026-12-01' };
  assert.deepEqual(rows(s), [], '用掉了就不列');
});

test('每年自动到账的：记过一次（哪一期都算）以后，到了下一期照样提醒这一期；从没记过的不挂待办', () => {
  const s = world();
  assert.equal(row(s, 'goal:annual').progress, false, '没记过');
  assert.ok(setGoal(s, 'c', 'annual', { got: 1 }, '2025-03-01', 10));
  assert.equal(row(s, 'goal:annual', '2025-06-01').progress, false, '这一期到了');
  assert.equal(row(s, 'goal:annual').progress, true, '下一期还没记到账：提醒');
});

test('隐藏了的要登记的福利：不问登记（完整目录里写已隐藏），恢复追踪以后照常问', () => {
  const s = world({ hidden: ['promoA'], opt: { promoA: true } });
  assert.deepEqual([row(s, 'benefit:promoA').hidden, row(s, 'benefit:promoA').setupNeeded, row(s, 'benefit:promoA').progress], [true, false, false]);
  s.data.cards.c = normalizeCard({ ...s.data.cards.c, hidden: [] }, 'c');
  assert.deepEqual([row(s, 'benefit:promoA').setupNeeded, row(s, 'benefit:promoA').progress], [true, true]);
});

test('用过、在等 4 年的不是待办（完整目录里照样有）', () => {
  const s = world({}, x => { x.data.usage.u = normalizeUsage({ id: 'u', createdAt: 1, updatedAt: 1, card: 'c', benefit: 'ge', date: '2025-02-01', amount: 120, note: '' }, 'u'); });
  const r = row(s, 'benefit:ge');
  assert.deepEqual([r.status.state, r.progress, r.available], ['cooldown', false, false]);
  assert.ok(visibleEntitlements(rows(s), 'all').some(x => x.key === 'benefit:ge'));
});

test('一项券只有一个来源：消费达标关联过的券不能再关联到开卡奖励；开卡奖励的券也不能关联到消费达标', () => {
  const s = world({ extra: [{ key: 'x_old', name: 'Earlier', value: null, count: 1, period: 'year', note: '', voucher: true }] });
  assert.equal(ensureGoalVouchers(s, 'c', 'spend', { name: 'n', count: 1, linkKey: 'x_old' }, DAY, 10), 'x_old');
  assert.deepEqual(linkableExtras(s.data.cards.c).map(x => x.key), [], '关联到消费达标的不再给开卡奖励选');
  assert.equal(linkSubVouchers(s, 'c', 'x_old', 11), null);
  assert.equal(s.data.cards.c.extra[0].source, undefined);
  const t = world({ extra: [] });
  addSubVouchers(t, 'c', { name: 'Welcome night', count: 1 }, 12);
  assert.equal(ensureGoalVouchers(t, 'c', 'spend', { name: 'n', count: 1, linkKey: 'x_sub' }, DAY, 13), null);
});

test('已关卡的说明列表：一条说明写一次（拆开的几部分不重复整句），和别的说明重复的不写，和消费达标是同一件事的照样写', () => {
  const items = perkGroups(base).flatMap(g => g.items.map(x => x.text.en));
  assert.deepEqual(items.toSorted(), ['Activate complimentary membership', 'Annual nights details', 'Gold status', 'Lounge access', 'Trip delay cover'].toSorted());
});

test('短标题照整句的意思：几种保障写在一句里、援助服务顺带提到行李、消费达标送积分（写明没有周年积分）、买积分的折扣都不被单项规则带偏', () => {
  assert.equal(perkLabel('Car rental loss and damage coverage; purchase protection'), 'rentalPurchase');
  assert.equal(perkLabel('Travel accident insurance up to $500,000; lost luggage up to $3,000 per traveler'), 'accidentBaggage');
  assert.equal(perkLabel('Travel and emergency assistance includes emergency ticket replacement and lost luggage assistance'), 'travelAssistance');
  assert.equal(perkLabel('10,000 bonus points after you spend $10,000 in a card year (no automatic anniversary points)'), 'spendPoints');
  assert.equal(perkLabel('Save 30% on purchased hotel points; cannot combine with other point-purchase offers'), 'pointPurchase');
  assert.equal(perkLabel('Chase Offers: targeted merchant discounts require activation'), 'merchantOffers');
});

test('同一张卡上常见的几条不重名：第一件和第二件托运行李、机上消费返还和积分机票折扣、场馆通行和场馆餐饮优惠', () => {
  assert.equal(perkLabel('First checked bag free for you and companions'), 'bags');
  assert.equal(perkLabel('From next year: a second checked bag is also free'), 'secondBag');
  assert.equal(perkLabel('20% back on in-flight purchases'), 'inflight');
  assert.equal(perkLabel('15% off award flights booked with miles (TakeOff 15)'), 'awardDiscount');
  assert.equal(perkLabel('Venue access benefits vary by event; concessions offer requires separate enrollment'), 'venueAccess');
  assert.equal(perkLabel('Venue concessions offer: enroll one card for 10% back'), 'venueOffer');
});
