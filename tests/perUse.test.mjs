// 按每一笔合格预订算的福利（资料库的 period 'perUse'，比如 Aspire 的 Property Credit）：不是一年的额度——没有「这一期」「还剩多少」「哪天重置」，
// 每笔最多多少、生效期间记过的都列出来；福利页、概览的「还剩」「快到期」不算它；以前几期没有；生效期间以外的记录才算「不在任何一期里」。
// 卡片页那一行写「每笔最多 $100」「今年记了几笔」，记一笔的面板默认金额是每笔最多的那个数。全是编的资料
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { useCatalog } from '../src/core/catalog.js';
import { normalizeState } from '../src/core/store.js';
import { benefitDefs, benefitStatus, cardStatuses, allStatuses, leftTotal, historyPage, strayUses, usedInYear } from '../src/core/benefits.js';
import { CATALOG_PERIODS, PERIODS } from '../src/core/periods.js';

const DAY = '2026-12-06';
const P = (benefits) => ({ id: 'x-stay', issuer: 'amex', name: 'Stay Sample Card', short: 'Stay Sample', network: 'amex', kind: 'personal', fee: 550, program: 'hilton',
  face: ['#111111', '#333333'], earn: [{ rate: 1, cats: ['other'] }], benefits, perks: [], sources: [], verified: '', asOf: '2026-06' });
useCatalog([P([
  { key: 'stay', name: 'Stay credit', value: 100, period: 'perUse', note: 'Each qualifying 2+ night stay' },
  { key: 'dining', name: 'Dining credit', value: 25, period: 'month' },
  { key: 'old', name: 'Ended per-booking credit', value: 50, period: 'perUse', until: '2025-12-31' },
])]);
after(() => useCatalog());

const stateWith = (uses) => normalizeState({ data: {
  cards: { c1: { id: 'c1', product: 'x-stay', openDate: '2025-03-10', status: 'active', updatedAt: 1, sub: { paid: '' } } },
  usage: Object.fromEntries(uses.map((u, i) => ['u' + i, { id: 'u' + i, card: 'c1', updatedAt: 1, createdAt: i + 1, ...u }])),
  accounts: {},
} });
const def = (s, key) => benefitDefs(s.data.cards.c1).find(d => d.key === key);

test('perUse 只给资料库：自己加的福利还是那几种周期', () => {
  // 资料库另有 perUse、账单年度（statementYear）两种，自己加的福利都不能选
  assert.deepEqual(CATALOG_PERIODS, [...PERIODS, 'perUse', 'statementYear']);
  assert.ok(!PERIODS.includes('perUse'));
  assert.ok(!PERIODS.includes('statementYear'));
});

test('按每笔算：每笔最多 $100，不会用完、没有重置日；生效期间记过的都在（新的在前）', () => {
  const s = stateWith([
    { benefit: 'stay', date: '2026-03-02', amount: 100 },
    { benefit: 'stay', date: '2026-09-20', amount: 80, note: '编的两晚' },
    { benefit: 'stay', date: '2025-11-01', amount: 100 },
  ]);
  const st = benefitStatus(s, s.data.cards.c1, def(s, 'stay'), DAY);
  assert.deepEqual([st.state, st.cap, st.left, st.full, st.resets, st.ends, st.daysLeft, st.used], ['perUse', 100, 100, false, null, '', null, 280]);
  assert.deepEqual(st.uses.map(u => u.date), ['2026-09-20', '2026-03-02', '2025-11-01']);
  assert.deepEqual(historyPage(s, s.data.cards.c1, def(s, 'stay'), DAY), { rows: [], more: false }, '没有「以前几期」');
  assert.deepEqual(strayUses(s, s.data.cards.c1, def(s, 'stay'), DAY), [], '生效期间的都算');
  assert.equal(usedInYear(s, s.data.cards.c1, 2026), 180, '今年回报照样算用掉的钱');
});

test('卡片页列它；福利页、概览的「还剩」「快到期」不算它（不是一年的额度）', () => {
  const s = stateWith([]);
  assert.deepEqual(cardStatuses(s, s.data.cards.c1, DAY).map(x => [x.def.key, x.state]), [['stay', 'perUse'], ['dining', 'ok']], '结束了的那一项卡片页也不列');
  const rows = allStatuses(s, DAY);
  assert.deepEqual(rows.map(r => r.status.def.key), ['dining']);
  assert.deepEqual(leftTotal(rows), { usd: 25, items: 1 });
});

test('已经结束的按每笔算的福利：ended；当时记的那几笔不算「不在任何一期里」；结束以后的才算', () => {
  const s = stateWith([{ benefit: 'old', date: '2025-06-01', amount: 50 }, { benefit: 'old', date: '2026-02-01', amount: 50 }]);
  const st = benefitStatus(s, s.data.cards.c1, def(s, 'old'), DAY);
  assert.equal(st.state, 'ended');
  assert.deepEqual(strayUses(s, s.data.cards.c1, def(s, 'old'), DAY).map(x => [x.use.date, x.why]), [['2026-02-01', 'off']]);
});
