import { test } from 'node:test';
import assert from 'node:assert/strict';
import { holdProblems, holdsFor, reviewHoldBrief, reviewHoldLines, heldCoverageProblems, REVIEW_HOLDS } from '../tools/benefits-review-holds.mjs';
import { applyResults } from '../tools/catalog-checks.mjs';
import { resultProblems, entitiesOf } from '../tools/catalog-checks.mjs';
import { CARDS, PROGRAMS, ISSUERS, DEPOSITS, MERCHANTS, COVERAGE } from '../src/data/catalog.js';

const DAY = '2026-12-17';
const hold = { id: 'old-policy', entity: 'card:example-card', since: '2026-12-01', topic: '旧条款版本', reason: '未公开', resume: '有公开文件经审阅后解除',
  open: { what: 'coverage', why: 'partial' }, coverageNames: ['Old terms'], sources: ['https://example.com/terms'] };

test('长期暂停不随七天到期；解除要有公开证据，解除前的历史运行仍受保护', () => {
  assert.deepEqual(holdProblems([hold]), []);
  assert.equal(holdsFor('example-card', '2026-11-30', [hold]).length, 0);
  assert.equal(holdsFor('example-card', '2027-12-17', [hold]).length, 1);
  assert.equal(holdsFor('other-card', DAY, [hold]).length, 0);
  const released = { ...hold, released: { at: '2027-01-01', url: 'https://example.com/archive', note: '适用旧版已公开' } };
  assert.deepEqual(holdProblems([released]), []);
  assert.equal(holdsFor('example-card', '2026-12-31', [released]).length, 1);
  assert.equal(holdsFor('example-card', '2027-01-01', [released]).length, 0);
  assert.ok(holdProblems([{ ...hold, released: { at: '2027-01-01' } }]).length);
  assert.ok(holdProblems([hold, hold]).length);
  assert.ok(holdProblems(null).length);
});

test('暂停细项进入任务简报，其他实体不受影响；普通政策仍查，不再循环搜历史缺口', () => {
  const s = reviewHoldBrief(['example-card', 'example-card'], DAY, [hold]);
  assert.equal(s.split('card:example-card / old-policy').length - 1, 1);
  assert.match(s, /不要为这些缺口搜索/);
  assert.match(s, /其他持续政策仍正常核对/);
  assert.match(s, /恢复条件：有公开文件经审阅后解除/);
  assert.equal(reviewHoldBrief(['other-card'], DAY, [hold]), '');
  assert.match(reviewHoldLines(['example-card'], DAY, [hold]).join('\n'), /不算核实成功/);
  assert.deepEqual(reviewHoldLines(['other-card'], DAY, [hold]), []);
});

test('暂停配置只指向公开资料库存在的实体和字段，不会写出不合法的核对记录（只查结构）', () => {
  const entities = entitiesOf({ programs: PROGRAMS, issuers: ISSUERS, deposits: DEPOSITS, merchants: MERCHANTS });
  for (const h of REVIEW_HOLDS) {
    const r = { date: h.since, cards: [], shared: [] };
    const isCard = h.entity.startsWith('card:');
    r[isCard ? 'cards' : 'shared'].push({ id: isCard ? h.entity.slice(5) : h.entity, result: 'partial', open: [h.open] });
    assert.deepEqual(resultProblems(r, CARDS, entities), [], h.id);
    for (const name of h.coverageNames) assert.ok(COVERAGE[h.entity]?.items.some(x => x.name === name && x.status === 'unconfirmed'), h.id + '：暂停配置须绑定实际存在的未确认事实');
    // 实体已有核对清单的，必须绑定至少一项：没绑定时自动批次删掉或确认相关事实，执行器拦不下来
    if (COVERAGE[h.entity]) assert.ok(h.coverageNames.length > 0, h.id + '：实体有核对清单，暂停项须绑定具体的未确认事实');
  }
});

test('即使清单完整、助手写 ok，暂停限制也不能被清空或推进成功日期；其他结果照常', () => {
  const before = { 'example-card': { ok: '2026-11-01', at: '2026-12-01', result: 'partial', open: [] } };
  const r = { date: DAY, cards: [{ id: 'example-card', result: 'ok', open: [] }, { id: 'other-card', result: 'ok', open: [] }] };
  const out = applyResults(before, r, { complete: () => true, holds: [hold] });
  assert.deepEqual(out.summary, { ok: 1, partial: 1, failed: 0 });
  assert.equal(out.checks['example-card'].ok, '2026-11-01');
  assert.deepEqual(out.checks['example-card'].open, [hold.open]);
  assert.equal(out.checks['other-card'].ok, DAY);
  assert.deepEqual(out.downgraded, ['example-card']);
  assert.equal(r.cards[0].result, 'ok', '不修改输入结果');
  const released = { ...hold, released: { at: DAY, url: 'https://example.com/archive', note: '已核实' } };
  assert.equal(applyResults(before, r, { complete: () => true, holds: [released] }).checks['example-card'].result, 'ok');
});

test('失败与其他未解决缺口不被暂停理由覆盖；共用实体同样保留，漏报实体不改', () => {
  const sharedHold = { ...hold, entity: 'merchant:example-store', open: { what: 'accept', why: 'unclear' } };
  const row = { id: 'merchant:example-store', result: 'failed', open: [{ what: 'page', why: 'blocked' }, sharedHold.open] };
  const out = applyResults({}, { date: DAY, cards: [], shared: [row] }, { holds: [sharedHold], shared: { untouched: { ok: '2026-01-01' } } });
  assert.equal(out.shared[row.id].result, 'failed');
  assert.deepEqual(out.shared[row.id].open, row.open, '去重，不丢失败原因');
  assert.equal(out.shared.untouched.ok, '2026-01-01');
});

test('自动批次不能删除、改名或确认暂停清单项；同一实体其他事实仍可更新', () => {
  const item = { name: 'Old terms', status: 'unconfirmed', src: 'https://example.com/terms', local: '' };
  const before = { 'card:example-card': { at: '2026-12-01', items: [item] } };
  const after = { 'card:example-card': { at: DAY, items: [item, { name: 'Current terms', status: 'mapped' }] } };
  assert.deepEqual(heldCoverageProblems(before, after, ['example-card'], DAY, [hold]), []);
  assert.equal(heldCoverageProblems({}, {}, ['example-card'], DAY, [hold]).length, 1, '旧事实已不在起始清单，不能静默忽略配置');
  for (const items of [[], [{ ...item, status: 'mapped' }], [{ ...item, name: 'Renamed terms' }]]) {
    assert.equal(heldCoverageProblems(before, { 'card:example-card': { items } }, ['example-card'], DAY, [hold]).length, 1);
  }
});
