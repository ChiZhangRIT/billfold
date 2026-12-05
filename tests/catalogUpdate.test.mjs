// 资料库更新以后（tests 里用 useCatalog 把编的资料从「更新前」换成「更新后」）：用户的数据一条都不改，算出来的按每一期当时的规则——
// 额度改了（dining $10 → $15：以前几期照旧按 $10、这一期按 $15）、权益结束了（hotel 写了 until：不再列，以前用过的照样能看）、
// 限时活动（summer：要确认这张卡有、过了结束日就没了）、只有某一批开户的才有（airline：要确认）、年费涨价（跟着资料库的卡跟着涨，
// 自己写的年费不变，关掉的卡按关卡那时候的年费）、资料变动写着改了什么、自定义福利和记过的每一笔都还在。全是编的数据
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { blankState, normalizeRecord, normalizeState, canon } from '../src/core/store.js';
import { useCatalog, product, productFee, productChanges, text } from '../src/core/catalog.js';
import { L } from '../src/data/l.js';
import { benefitDefs, benefitStatus, cardStatuses, optStatuses, allStatuses, history, setOpt, usesOf, usedInYear } from '../src/core/benefits.js';
import { cardFee, feeSource } from '../src/core/cards.js';

const P = (benefits, f = {}) => ({
  id: 'x-prem', issuer: 'amex', name: 'Premier Sample Card', short: 'Premier Sample', network: 'amex', kind: 'personal', fee: 395, program: 'mr',
  face: ['#111111', '#333333'], earn: [{ rate: 1, cats: ['other'] }], benefits, perks: [], sources: [], verified: '', asOf: '2026-06', ...f,
});
const BEFORE = [P([
  { key: 'dining', name: L('Dining credit', '餐饮额度', '餐飲額度'), value: 10, period: 'month' },
  { key: 'hotel', name: L('Hotel credit', '酒店额度', '飯店額度'), value: 100, period: 'half' },
])];
const AFTER = [P([
  { key: 'dining', name: L('Dining credit', '餐饮额度', '餐飲額度'), value: 10, period: 'month', until: '2026-06-30' },
  { key: 'dining', name: L('Dining credit', '餐饮额度', '餐飲額度'), value: 15, period: 'month', from: '2026-07-01', src: ['https://example.com/terms'] },
  { key: 'hotel', name: L('Hotel credit', '酒店额度', '飯店額度'), value: 100, period: 'half', until: '2026-06-30' },
  { key: 'summer', name: L('Summer promo credit', '夏季活动额度', '夏季活動額度'), value: 50, period: 'once', from: '2026-06-01', until: '2026-09-30', who: 'promo',
    cond: L('Enroll by Aug 31', '8 月 31 日前登记', '8 月 31 日前登記') },
  { key: 'airline', name: L('Airline credit', '航空额度', '航空額度'), value: 50, period: 'half', who: 'cohort', opened: { from: '2026-01-01' },
    cond: L('Accounts opened from 2026', '2026 年起开户的', '2026 年起開戶的') },
], { fee: 495, fees: [{ fee: 395, until: '2026-06-30' }], changes: [{ date: '2026-07-01', what: L('Annual fee $395 → $495', '年费 $395 → $495', '年費 $395 → $495') }] })];
after(() => useCatalog());

/** 用户的数据：跟着资料库年费的卡（记过几笔、有自定义福利）、自己写了年费的卡、关掉的卡（年费跟着资料库） */
function userState() {
  const s = blankState();
  const card = (id, f) => { s.data.cards[id] = normalizeRecord('cards', { id, updatedAt: 1, product: 'x-prem', openDate: '2025-03-10', sub: { paid: '' }, ...f }); };
  card('c_follow', { ending: '1', extra: [{ key: 'x_bday', name: '生日券', value: 20, period: 'year' }] });
  card('c_mine', { ending: '2', fee: 395 });
  card('c_closed', { ending: '3', status: 'closed', closeDate: '2026-03-01' });
  const use = (id, benefit, date, amount) => { s.data.usage[id] = normalizeRecord('usage', { id, updatedAt: 1, card: 'c_follow', benefit, date, amount }); };
  use('u_1', 'dining', '2026-05-10', 10);
  use('u_2', 'dining', '2026-07-05', 12);
  use('u_3', 'hotel', '2026-03-01', 80);
  use('u_4', 'x_bday', '2026-04-01', 20);
  return s;
}
const status = (s, cardId, key, day) => { const c = s.data.cards[cardId]; return benefitStatus(s, c, benefitDefs(c).find(d => d.key === key), day); };

test('资料库更新前后：用户的数据（记过的每一笔、自己写的年费、自定义福利、复核项）一条都不改', () => {
  useCatalog(BEFORE);
  const s = userState();
  const before = canon(s);
  useCatalog(AFTER);
  assert.equal(canon(normalizeState(JSON.parse(JSON.stringify(s)))), before, '换了资料库，重新读一遍数据也一样（不会补写、不会改年费）');
  assert.deepEqual(usesOf(s, 'c_follow', 'dining').map(u => [u.date, u.amount]), [['2026-07-05', 12], ['2026-05-10', 10]]);
  assert.deepEqual(benefitDefs(s.data.cards.c_follow).map(d => d.key), ['dining', 'hotel', 'summer', 'airline', 'x_bday'], '自定义福利照样在；同一个 key 的几条合成一项');
  assert.equal(s.data.cards.c_mine.fee, 395);
});

test('额度变更：同一个 key 两条（前一条 until、后一条 from）——这一期按新的 $15，以前几期照旧按 $10，以前记的照样算在当时那一期', () => {
  useCatalog(AFTER);
  const s = userState();
  const now = status(s, 'c_follow', 'dining', '2026-07-20');
  assert.deepEqual([now.state, now.cap, now.used, now.left], ['ok', 15, 12, 3]);
  const past = history(s, s.data.cards.c_follow, benefitDefs(s.data.cards.c_follow).find(d => d.key === 'dining'), '2026-07-20', 3);
  assert.deepEqual(past.map(p => [p.win.start, p.cap, p.used]), [['2026-06-01', 10, 0], ['2026-05-01', 10, 10], ['2026-04-01', 10, 0]]);
  assert.equal(usedInYear(s, s.data.cards.c_follow, 2026), 10 + 12 + 80 + 20, '今年回报照样算以前用过的（包括已经结束的福利、自定义福利）');
});

test('权益终止（until）：之后不再列（福利页、概览、卡片页都不算），以前用过的照样能看', () => {
  useCatalog(AFTER);
  const s = userState();
  assert.equal(status(s, 'c_follow', 'hotel', '2026-07-20').state, 'ended');
  assert.ok(!cardStatuses(s, s.data.cards.c_follow, '2026-07-20').some(x => x.def.key === 'hotel'));
  assert.ok(!allStatuses(s, '2026-07-20').some(r => r.status.def.key === 'hotel'));
  const past = history(s, s.data.cards.c_follow, benefitDefs(s.data.cards.c_follow).find(d => d.key === 'hotel'), '2026-07-20', 2);
  assert.deepEqual(past.map(p => [p.win.start, p.cap, p.used]), [['2026-01-01', 100, 80], ['2025-07-01', 100, 0]]);
  assert.deepEqual([status(s, 'c_follow', 'hotel', '2026-05-01').state, status(s, 'c_follow', 'hotel', '2026-05-01').used], ['ok', 80], '结束以前那一期照样是 $100、用了 $80');
});

test('限时活动（who: promo）和只有某一批持卡人才有的（who: cohort）：没确认这张卡有就不追踪（不进福利页、概览），确认了才算；说没有的放一边；活动结束了就没了', () => {
  useCatalog(AFTER);
  const s = userState();
  const card = () => s.data.cards.c_follow;
  assert.deepEqual(optStatuses(s, card(), '2026-07-20').map(x => [x.def.key, x.state]), [['summer', 'optIn'], ['airline', 'optIn']]);
  assert.ok(!allStatuses(s, '2026-07-20').some(r => ['summer', 'airline'].includes(r.status.def.key)), '没确认的不催着去用');
  assert.ok(!cardStatuses(s, card(), '2026-07-20').some(x => ['summer', 'airline'].includes(x.def.key)));
  setOpt(s, 'c_follow', 'summer', true, 10);
  setOpt(s, 'c_follow', 'airline', false, 11);
  assert.deepEqual([status(s, 'c_follow', 'summer', '2026-07-20').state, status(s, 'c_follow', 'summer', '2026-07-20').cap], ['ok', 50]);
  assert.equal(status(s, 'c_follow', 'airline', '2026-07-20').state, 'optOut');
  assert.ok(allStatuses(s, '2026-07-20').some(r => r.card.id === 'c_follow' && r.status.def.key === 'summer'));
  assert.equal(status(s, 'c_follow', 'summer', '2026-10-01').state, 'ended', '活动结束了：不再列');
  assert.equal(status(s, 'c_follow', 'summer', '2026-05-15').state, 'notYet');
  assert.equal(text(benefitDefs(card()).find(d => d.key === 'airline').versions[0].cond, 'zh-Hans'), '2026 年起开户的');
  setOpt(s, 'c_follow', 'airline', null, 12);
  assert.equal(status(s, 'c_follow', 'airline', '2026-07-20').state, 'optIn', '改回没确认');
  assert.equal(setOpt(s, 'c_nope', 'airline', true, 13), null);
});

test('年费涨价：跟着资料库的卡跟着涨；自己写的年费不变；关掉的卡跟着资料库时按关卡那天的年费（不跟着今天的涨）；资料变动写着改了什么', () => {
  useCatalog(AFTER);
  const s = userState();
  assert.deepEqual([cardFee(s.data.cards.c_follow), feeSource(s.data.cards.c_follow)], [495, 'catalog']);
  assert.deepEqual([cardFee(s.data.cards.c_mine), feeSource(s.data.cards.c_mine)], [395, 'mine']);
  assert.equal(cardFee(s.data.cards.c_closed), 395, '2026-03-01 关的卡：那时候的年费是 $395');
  assert.deepEqual([productFee(product('x-prem'), '2026-06-30'), productFee(product('x-prem'), '2026-07-01'), productFee(product('x-prem'))], [395, 495, 495]);
  assert.deepEqual(productChanges(product('x-prem')).map(x => [x.date, text(x.what, 'zh-Hans')]), [['2026-07-01', '年费 $395 → $495']]);
});
