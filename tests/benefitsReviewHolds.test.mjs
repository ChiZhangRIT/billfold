import { test } from 'node:test';
import assert from 'node:assert/strict';
import { holdProblems, holdsFor, reviewHoldBrief, reviewHoldLines, heldCoverageProblems, bindingProblems, releasedOn, REVIEW_HOLDS } from '../tools/benefits-review-holds.mjs';
import { applyResults } from '../tools/catalog-checks.mjs';
import { resultProblems, entitiesOf } from '../tools/catalog-checks.mjs';
import { CARDS, PROGRAMS, ISSUERS, DEPOSITS, MERCHANTS, COVERAGE, SHARED_CHECKS, CATALOG_VERSION } from '../src/data/catalog.js';
import { CHECKS } from '../src/data/checks.js';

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
  // 没绑定具体事实的暂停项：自动批次第一次给这个实体建清单时卡在结构测试，批次又不能改 tools/，形成死结
  assert.match(holdProblems([{ ...hold, coverageNames: [] }]).join('；'), /coverageNames 不能为空/);
});

test('暂停细项进入任务简报，其他实体不受影响；普通政策仍查，不再循环搜历史缺口', () => {
  const s = reviewHoldBrief(['example-card', 'example-card'], DAY, [hold]);
  assert.equal(s.split('card:example-card / old-policy').length - 1, 1);
  assert.match(s, /不要为这些缺口搜索/);
  assert.match(s, /其他持续政策仍正常核对/);
  assert.match(s, /恢复条件：有公开文件经审阅后解除/);
  assert.match(s, /核对清单里「Old terms」整条原样保留（不删、不改名、不改状态，备注、出处等字段也不改；重写整份清单时也一样）/);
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
    // 按仓库自己记的这个实体最近一次核对的日子判断（核对记录、核对清单、资料版本取最晚的）：执行器写结果时核对记录就是那一天，
    // 合法解除以后的那一轮补证不会被这里挡住；也不看机器今天是哪天
    const id = isCard ? h.entity.slice(5) : h.entity;
    const asOf = [CHECKS[id]?.at, SHARED_CHECKS[id]?.at, COVERAGE[h.entity]?.at, CATALOG_VERSION].filter(Boolean).sort().pop();
    assert.deepEqual(bindingProblems(COVERAGE, asOf, [h]), [], h.id);
    // 每一项都要绑定，实体也就一定已有清单：没绑定时执行器拦不住自动批次删改相关事实，第一次建清单时还会卡死在这条测试
    assert.ok(h.coverageNames.length > 0, h.id + '：暂停项须绑定核对清单里具体的未确认事实');
  }
});

test('解除暂停：合法解除当天起绑定事实可以照常补证；解除前、以后才解除、解除记录不完整的照样要求保持未确认', () => {
  const item = { name: 'Old terms', status: 'unconfirmed', src: 'https://example.com/terms', local: '' };
  const cov = status => ({ 'card:example-card': { at: DAY, items: [{ ...item, status }] } });
  const rel = { ...hold, released: { at: '2027-01-05', url: 'https://example.com/archive', note: '编造：旧版条款已公开' } };
  // 还没解除：确认了就报
  assert.deepEqual(bindingProblems(cov('unconfirmed'), '2027-01-04', [rel]), []);
  assert.match(bindingProblems(cov('mapped'), '2027-01-04', [rel]).join('；'), /old-policy：暂停配置须绑定实际存在的未确认事实/);
  assert.equal(bindingProblems({}, '2027-01-04', [rel]).length, 1, '绑定的事实不在清单里也报');
  // 解除当天、以后：确认、删掉都行，解除记录留在配置里
  for (const day of ['2027-01-05', '2027-03-01']) {
    assert.ok(releasedOn(rel, day));
    assert.deepEqual(bindingProblems(cov('mapped'), day, [rel]), [], day);
    assert.deepEqual(bindingProblems({}, day, [rel]), [], day);
  }
  assert.deepEqual(holdProblems([rel]), [], '解除记录合法');
  // 以后才解除（还在暂停中）
  const future = { ...hold, released: { at: '2999-01-01', url: 'https://example.com/archive', note: '编造' } };
  assert.equal(bindingProblems(cov('mapped'), DAY, [future]).length, 1);
  // 解除记录不完整：配置本身报错，也不当成解除
  for (const bad of [{ at: '2027-01-05' }, { at: '2027-01-05', url: 'http://example.com/a', note: '说明' }, { at: '2027-01-05', url: 'https://example.com/a', note: ' ' }, { at: '2026-11-30', url: 'https://example.com/a', note: '早于暂停开始' }]) {
    const h = { ...hold, released: bad };
    assert.ok(holdProblems([h]).length, JSON.stringify(bad));
    assert.ok(!releasedOn(h, '2027-03-01'), JSON.stringify(bad));
    assert.equal(bindingProblems(cov('mapped'), '2027-03-01', [h]).length, 1, JSON.stringify(bad));
  }
  // 解除以后执行器也不再保护：同一份清单改了不拦
  const before = cov('unconfirmed'), after = cov('mapped');
  assert.deepEqual(heldCoverageProblems(before, after, ['example-card'], '2027-01-05', [rel]), []);
  assert.equal(heldCoverageProblems(before, after, ['example-card'], '2027-01-04', [rel]).length, 1);
});

test('真实配置：Platinum 已有清单并绑定 CLEAR 调额日，重写整份清单时只要原样保留这一项就不拦（只查结构）', () => {
  const h = REVIEW_HOLDS.find(x => x.id === 'amex-platinum-clear-history');
  assert.deepEqual(h.coverageNames, ['Historical CLEAR+ $209 to $219 effective date']);
  const before = COVERAGE;
  assert.deepEqual(heldCoverageProblems(before, before, ['amex-platinum'], DAY), [], '起始清单里有绑定的事实，执行器开始前的检查通过');
  const bound = before['card:amex-platinum'].items.filter(x => h.coverageNames.includes(x.name));
  const rebuilt = { ...before, 'card:amex-platinum': { at: DAY, items: [{ name: 'Current hotel credit', src: 'https://example.com/plat', kind: 'credit', local: 'benefit:hotel', status: 'mapped' }, ...bound] } };
  assert.deepEqual(heldCoverageProblems(before, rebuilt, ['amex-platinum'], DAY), [], '其他项目可以重写、增删');
  const dropped = { ...before, 'card:amex-platinum': { at: DAY, items: rebuilt['card:amex-platinum'].items.slice(0, 1) } };
  assert.match(heldCoverageProblems(before, dropped, ['amex-platinum'], DAY).join('；'), /amex-platinum-clear-history 被改动/);
});

test('真实配置：IHG 只暂停个人年费通知；同一清单的其他项目（历史福利转换日期等）照常补证，不被拦', () => {
  const h = REVIEW_HOLDS.find(x => x.id === 'ihg-legacy-fee-notice');
  assert.deepEqual(h.coverageNames, ['Existing-account annual fee change: effective date in the issuer notice']);
  // 真实清单的其他项目会被正常补证改掉，这里不钉死它们写什么；另加一条编造的历史日期项一起改
  const key = h.entity;
  const fake = { name: 'Fake historical benefit transition dates', src: 'https://example.com/ihg', kind: 'unknown', local: '', status: 'unconfirmed' };
  const items = [...COVERAGE[key].items, fake];
  const before = { ...COVERAGE, [key]: { at: DAY, items } };
  const bound = x => h.coverageNames.includes(x.name);
  const withItems = next => ({ ...COVERAGE, [key]: { at: DAY, items: next } });
  for (const next of [items.map(x => (bound(x) ? x : { ...x, kind: 'info', local: 'name', status: 'mapped' })), items.filter(bound)]) {
    assert.deepEqual(heldCoverageProblems(before, withItems(next), [key], DAY), [], '确认、改写或删掉没绑定的项目都可以');
  }
  // 年费通知那一项照样受保护
  assert.match(heldCoverageProblems(before, withItems(items.map(x => (bound(x) ? { ...x, status: 'mapped', local: 'fee' } : x))), [key], DAY).join('；'), /ihg-legacy-fee-notice 被改动/);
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
