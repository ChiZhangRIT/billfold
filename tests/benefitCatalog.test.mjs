// 公开资料的追踪边界：账户和用量均为编造，不采用截图里的个人日期或金额。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CARDS } from '../src/data/catalog.js';
import { blankState, normalizeCard, normalizeUsage } from '../src/core/store.js';
import { benefitDefs, benefitStatus, setOpt, expiresOf } from '../src/core/benefits.js';

test('Boundless 新申请航空 offer 的首个窗口跨 7 月，不产生第二份额度；次年才进入第二个窗口', () => {
  const state = blankState();
  state.data.cards.c_example = normalizeCard({ product: 'chase-marriott-boundless', status: 'active', openDate: '2026-06-10', updatedAt: 1 }, 'c_example');
  setOpt(state, 'c_example', 'airlineNew', true, 2);
  state.data.usage.u_example = normalizeUsage({ card: 'c_example', benefit: 'airlineNew', date: '2026-06-21', amount: 7, updatedAt: 3 }, 'u_example');
  const card = state.data.cards.c_example, def = benefitDefs(card).find(d => d.key === 'airlineNew');
  const a = benefitStatus(state, card, def, '2026-06-25');
  const b = benefitStatus(state, card, def, '2026-07-02');
  assert.deepEqual(a.win, b.win);
  assert.equal(b.left, 43);
  // 首个窗口到 12-31 为止（7 月不重置）；没用完的那天作废、2027-01-01 起另算一份——福利页、概览照样提醒快到期
  assert.equal(b.win.end, '2026-12-31');
  assert.deepEqual([b.resets, b.ends, expiresOf(b)], ['2027-01-01', '', '2027-01-01']);
  assert.equal(benefitStatus(state, card, def, '2026-12-12').daysLeft, 20);
  const next = benefitStatus(state, card, def, '2027-01-02');
  assert.equal(next.left, 50);
  assert.equal(next.ends, '2027-06-30');
  assert.equal(benefitStatus(state, card, def, '2027-07-01').state, 'ended');
});

test('联名 DoorDash 的月季两档互斥，Instacart 不越过官方点名范围，Amazon 不套联名优惠', () => {
  for (const id of ['chase-marriott-boundless', 'chase-ihg-premier', 'chase-hyatt', 'chase-united-explorer', 'chase-ritz-carlton']) {
    const card = CARDS.find(c => c.id === id);
    const ds = card.benefits.filter(b => b.optGroup === 'doordashActivation');
    assert.deepEqual(ds.map(b => b.period).sort(), ['month', 'quarter']);
    assert.ok(ds.every(b => b.who === 'cohort' && b.until === '2027-12-31'));
  }
  const boundless = CARDS.find(c => c.id === 'chase-marriott-boundless');
  assert.equal(boundless.benefits.find(b => b.key === 'instacart').holder, 'primary');
  const ritz = CARDS.find(c => c.id === 'chase-ritz-carlton');
  assert.ok(!ritz.benefits.some(b => b.key === 'instacart'));
  assert.ok(!CARDS.find(c => c.id === 'chase-amazon-prime').benefits.some(b => b.optGroup === 'doordashActivation'));
});
