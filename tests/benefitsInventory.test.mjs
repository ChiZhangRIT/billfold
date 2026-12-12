// 福利目录不等同概览可用额度：使用编造的卡、日期与优惠，验证 AU、待确认、缺日期和按次项目不消失。
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { useCatalog } from '../src/core/catalog.js';
import { blankState, normalizeCard } from '../src/core/store.js';
import { benefitInventory, allStatuses, setOpt, leftTotal } from '../src/core/benefits.js';
import { L } from '../src/data/l.js';

const T = s => L(s, s, s);
const defs = [
  { key: 'monthly', name: T('Monthly example'), value: 17, period: 'month' },
  { key: 'voucher', name: T('Anniversary example'), count: 1, voucher: true, period: 'cardYear', afterAnniv: true },
  { key: 'perUse', name: T('Per booking example'), value: 60, period: 'perUse' },
  { key: 'quarterChoice', name: T('Earlier activation'), value: 7, period: 'quarter', who: 'cohort', optGroup: 'exampleActivation', cond: T('Earlier activation only') },
  { key: 'monthChoice', name: T('Later activation'), value: 7, period: 'month', who: 'cohort', optGroup: 'exampleActivation', cond: T('Later activation only') },
  { key: 'future', name: T('Future example'), value: 9, period: 'month', from: '2027-01-01' },
  { key: 'ended', name: T('Past example'), value: 4, period: 'month', until: '2025-12-31' },
];
useCatalog([{ id: 'example-inventory', name: 'Example Inventory Card', short: 'Example', issuer: 'chase', kind: 'personal', fee: 0, network: 'visa', program: 'cash', benefits: defs, perks: [], earn: [{ rate: 1, cats: ['other'] }], sources: [], check: { result: 'failed' }, verified: '' }]);
after(() => useCatalog());
const DAY = '2026-12-03';
const world = () => {
  const s = blankState();
  for (const [id, fields] of [['c_primary', { openDate: '2024-01-01' }], ['c_au', { au: true }], ['c_first', { openDate: '2026-11-01' }], ['c_closed', { status: 'closed' }]]) {
    s.data.cards[id] = normalizeCard({ product: 'example-inventory', status: 'active', updatedAt: 1, ...fields }, id);
  }
  return s;
};

test('完整福利目录含 AU、缺周年日、首年未发券、按次、待确认和未来项目；不以核对失败隐藏，不把它们自动算作可用额度', () => {
  const s = world(), rows = benefitInventory(s, DAY);
  assert.ok(rows.some(r => r.card.au));
  assert.equal(rows.find(r => r.card.id === 'c_au' && r.status.def.key === 'voucher').status.state, 'needAnchor');
  assert.equal(rows.find(r => r.card.id === 'c_first' && r.status.def.key === 'voucher').status.state, 'firstYear');
  assert.ok(rows.some(r => r.status.state === 'perUse'));
  assert.ok(rows.some(r => r.status.state === 'optIn'));
  assert.ok(rows.some(r => r.status.state === 'notYet'));
  assert.ok(!rows.some(r => r.card.id === 'c_closed' || r.status.state === 'ended'));
  assert.ok(!allStatuses(s, DAY).some(r => r.card.au));
  assert.equal(leftTotal(allStatuses(s, DAY)).usd, 34, '两张主卡各 17；AU、未确认两档、按次都不加入额度');
});

test('月度和季度互斥资格不能叠加；选择一档关闭另一档；旧设备或导入的冲突确认降回待确认', () => {
  const s = world();
  setOpt(s, 'c_primary', 'quarterChoice', true, 2);
  assert.equal(s.data.cards.c_primary.opt.monthChoice, false);
  setOpt(s, 'c_primary', 'monthChoice', true, 3);
  assert.equal(s.data.cards.c_primary.opt.quarterChoice, false);
  let rows = benefitInventory(s, DAY).filter(r => r.card.id === 'c_primary');
  assert.equal(rows.find(r => r.status.def.key === 'monthChoice').status.state, 'ok');
  assert.equal(rows.find(r => r.status.def.key === 'quarterChoice').status.state, 'optOut');
  s.data.cards.c_primary.opt.quarterChoice = true;
  rows = benefitInventory(s, DAY).filter(r => r.card.id === 'c_primary' && ['monthChoice', 'quarterChoice'].includes(r.status.def.key));
  assert.ok(rows.every(r => r.status.state === 'optIn'));
});
