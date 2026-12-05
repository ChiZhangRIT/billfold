// 审查以后补的规则：续卡后才发的福利（afterAnniv）开卡第一年不给、有条件的倍数（cond）不拿去排名、AU 副卡的年费和福利、
// 自己改了周年日时下一次年费不早于开卡满 11 个月。全是编的卡
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { useCatalog } from '../src/core/catalog.js';
import { normalizeState } from '../src/core/store.js';
import { cardStatuses, allStatuses, benefitStatus, benefitDefs, history } from '../src/core/benefits.js';
import { bestCards, ruleFor, earnRows } from '../src/core/earn.js';
import { cardFee, nextFee } from '../src/core/cards.js';

const P = (id, extra) => ({ id, issuer: 'chase', name: id + ' Card', short: id, network: 'visa', kind: 'personal', fee: 95, program: 'cash',
  face: ['#334455', '#556677'], earn: [{ rate: 1, cats: ['other'] }], benefits: [], perks: [], sources: [], verified: '', asOf: '2026-06', ...extra });
const FAKE = [
  P('t-hotel', { benefits: [{ key: 'fnr', name: 'Free night', count: 1, period: 'cardYear', afterAnniv: true }, { key: 'credit', name: 'Credit', value: 50, period: 'cardYear' }] }),
  P('t-top', { earn: [{ cond: true, rate: 5, cats: ['dining', 'groceries'] }, { rate: 1, cats: ['other'] }] }),
  P('t-flat', { earn: [{ rate: 2, cats: ['other'] }] }),
];
useCatalog(FAKE);
after(() => useCatalog());

const stateWith = (cards) => normalizeState({ data: { cards: Object.fromEntries(cards.map(c => [c.id, { updatedAt: 1, createdAt: 1, status: 'active', ...c }])), usage: {}, accounts: {} } });

test('续卡后才发的（afterAnniv）：开卡的那一个卡年里是 firstYear（不算「剩 1 张」、福利页和概览不列），满一年以后照常；以前几期不列开卡那一年', () => {
  const s = stateWith([{ id: 'c1', product: 't-hotel', openDate: '2026-05-12' }]);
  const card = s.data.cards.c1;
  const fnr = benefitDefs(card).find(d => d.key === 'fnr');
  const first = benefitStatus(s, card, fnr, '2026-12-03');
  assert.deepEqual([first.state, first.resets], ['firstYear', '2027-05-12'], '第一张在第一个周年日以后才发');
  assert.ok(cardStatuses(s, card, '2026-12-03').some(x => x.def.key === 'fnr'), '卡片页照样列（写哪天以后才发）');
  assert.ok(!allStatuses(s, '2026-12-03').some(r => r.status.def.key === 'fnr'), '福利页、概览不列');
  assert.ok(allStatuses(s, '2026-12-03').some(r => r.status.def.key === 'credit'), '不是续卡后才发的照常');
  const second = benefitStatus(s, card, fnr, '2027-08-01');
  assert.deepEqual([second.state, second.left], ['ok', 1], '满一年以后：剩 1 张');
  assert.deepEqual(history(s, card, fnr, '2027-08-01'), [], '开卡那一年不算以前的一期');
});

test('有条件的倍数（cond: true）不拿去排「用哪张卡」，卡片页照样列出来', () => {
  const s = stateWith([{ id: 'a', product: 't-top', openDate: '2025-01-01' }, { id: 'b', product: 't-flat', openDate: '2025-01-01' }]);
  assert.equal(ruleFor(FAKE[1], 'dining').rate, 1, '每期只有一类是 5x：按拿得到的 1x 算');
  assert.deepEqual(bestCards(s, 'dining').map(r => r.card.id), ['b', 'a']);
  assert.ok(earnRows(s, s.data.cards.a).some(r => r.rate === 5), '卡片页「怎么攒点」照样有 5x 那一条');
});

test('AU 副卡：年费空着当 0（资料库的年费是主卡的）；福利页、概览不算它的额度；自己填了年费照写', () => {
  const s = stateWith([{ id: 'au', product: 't-hotel', openDate: '2025-07-19', au: true }, { id: 'au2', product: 't-hotel', openDate: '2025-07-19', au: true, fee: 75 }]);
  assert.equal(cardFee(s.data.cards.au), 0);
  assert.equal(nextFee(s.data.cards.au, '2026-12-03'), null, '不扣年费就没有年费日期');
  assert.equal(cardFee(s.data.cards.au2), 75);
  assert.deepEqual(allStatuses(s, '2026-12-03'), [], 'AU 卡的额度是主卡账户的');
  assert.ok(cardStatuses(s, s.data.cards.au, '2026-12-03').length > 0, '卡片页照样能看、能记');
});

test('自己改了周年日、又落在开卡后一年以内：下一次年费不早于开卡满 11 个月（第一年的开卡时就扣过了）', () => {
  const card = { status: 'active', fee: 95, openDate: '2026-10-23', anniv: '12-01' };
  assert.equal(nextFee(card, '2026-11-20'), '2027-12-01');
  assert.equal(nextFee({ status: 'active', fee: 550, openDate: '2026-05-12', anniv: '' }, '2026-12-03'), '2027-05-12');
});
