// tools/catalog-checks.mjs：一次联网核对的结果怎么写进 src/data/checks.js——成功的才改「最近成功核对」的日子；
// 只核对了一部分、网页打不开（被拦）的只记这一次没成功、哪几项没确认，原来成功的日子留着；结果文件写错了一条也不写。全是编的卡
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { resultProblems, applyResults, checksSource, pendingRows } from '../tools/catalog-checks.mjs';

const CARDS = [{ id: 'a-card', benefits: [{ key: 'dining' }] }, { id: 'b-card', benefits: [] }, { id: 'c-card', benefits: [] }];
const BEFORE = Object.freeze({ 'a-card': { ok: '2026-11-01', at: '2026-11-01', result: 'ok', open: [] } });

test('消费达标的未确认项按 goal key 检查，与同名福利分开；不存在的目标仍拒绝写入', () => {
  const cards = [{ id: 'test-goals', benefits: [{ key: 'credit' }], goals: [{ key: 'tier' }] }];
  const result = what => ({ date: '2026-12-23', cards: [{ id: 'test-goals', result: 'partial', open: [{ what, why: 'unclear' }] }] });
  assert.deepEqual(resultProblems(result('goal:tier'), cards), []);
  assert.equal(resultProblems(result('goal:credit'), cards).length, 1);
  assert.equal(resultProblems(result('benefit:tier'), cards).length, 1);
  const out = applyResults({}, result('goal:tier'));
  assert.deepEqual(out.checks['test-goals'].open, [{ what: 'goal:tier', why: 'unclear' }]);
});

test('网页打不开（failed / blocked）：只记这一次没成功和原因，最近成功核对的日子不动——不能把没核对的写成已核对', () => {
  const out = applyResults(BEFORE, { date: '2026-12-03', cards: [{ id: 'a-card', result: 'failed', open: [{ what: 'page', why: 'blocked' }] }] });
  assert.deepEqual(out.checks['a-card'], { ok: '2026-11-01', at: '2026-12-03', result: 'failed', open: [{ what: 'page', why: 'blocked' }] });
  assert.deepEqual([out.summary, out.status], [{ ok: 0, partial: 0, failed: 1 }, 'failed']);
  assert.equal(BEFORE['a-card'].at, '2026-11-01', '不改传进来的');
});

test('只核对了一部分（partial）：记下哪几项没确认，ok 不动；完整核对成功（ok）：ok、at 都是这一天，待确认的清空；没在结果里的卡不动', () => {
  const p = applyResults(BEFORE, { date: '2026-12-03', cards: [
    { id: 'a-card', result: 'partial', open: [{ what: 'benefit:dining', why: 'unclear' }, { what: 'fee', why: 'conflict' }] },
    { id: 'b-card', result: 'ok', open: [] },
  ] });
  assert.deepEqual(p.checks['a-card'], { ok: '2026-11-01', at: '2026-12-03', result: 'partial', open: [{ what: 'benefit:dining', why: 'unclear' }, { what: 'fee', why: 'conflict' }] });
  assert.deepEqual(p.checks['b-card'], { ok: '2026-12-03', at: '2026-12-03', result: 'ok', open: [] });
  assert.equal(p.checks['c-card'], undefined);
  assert.equal(p.status, 'partial');
  const all = applyResults(p.checks, { date: '2027-01-02', cards: CARDS.map(c => ({ id: c.id, result: 'ok', open: [] })) });
  assert.equal(all.status, 'success');
  assert.deepEqual(all.checks['a-card'], { ok: '2027-01-02', at: '2027-01-02', result: 'ok', open: [] });
});

test('结果文件写错了（没有的卡、重复、ok 却有待确认、没成功却没写哪几项、看不懂的项目、没有的福利、日期不对）：说清楚，一条都不写', () => {
  const bad = { date: '12/3', cards: [
    { id: 'zzz', result: 'ok' },
    { id: 'a-card', result: 'ok', open: [{ what: 'fee', why: 'unclear' }] },
    { id: 'a-card', result: 'failed' },
    { id: 'b-card', result: 'maybe' },
    { id: 'c-card', result: 'partial', open: [{ what: 'benefit:nope', why: 'unclear' }, { what: 'colour', why: 'x' }] },
  ] };
  const problems = resultProblems(bad, CARDS);
  assert.equal(problems.length, 8, problems.join('\n'));
  assert.deepEqual(resultProblems({ date: '2026-12-03', cards: [{ id: 'a-card', result: 'ok', open: [] }] }, CARDS), []);
  assert.deepEqual(resultProblems(null, CARDS), ['结果不是一个对象']);
});

test('checks.js 的写法每次一样（按 id 排）；report 列出没成功过、最近没成功、有待确认的卡', () => {
  const out = applyResults({}, { date: '2026-12-03', cards: [{ id: 'b-card', result: 'failed', open: [{ what: 'page', why: 'blocked' }] }, { id: 'a-card', result: 'ok', open: [] }] });
  const src = checksSource(out.checks);
  assert.ok(src.indexOf("'a-card'") < src.indexOf("'b-card'"));
  assert.equal(checksSource(out.checks), src);
  assert.match(src, /'b-card': \{ ok: '', at: '2026-12-03', result: 'failed', open: \[\{ what: 'page', why: 'blocked' \}\] \},/);
  assert.deepEqual(pendingRows(out.checks, CARDS).map(r => r.id), ['c-card', 'b-card'], '没核对过的在前');
});

test('共用的实体（积分计划、发卡行、存款产品）：每一轮只核对一次，写在结果的 shared 里；和卡一样，没成功的不推进最近成功的日子，写错了一条也不写', async () => {
  const { entitiesOf, linkedShared } = await import('../tools/catalog-checks.mjs');
  const ent = entitiesOf({ programs: { pp: {}, qq: {} }, issuers: { ii: { rules: [{}, {}] } }, deposits: [{ id: 'dd' }] });
  assert.deepEqual(ent, { 'program:pp': {}, 'program:qq': {}, 'issuer:ii': { rules: 2 }, 'deposit:dd': {} });
  assert.deepEqual(linkedShared({ issuer: 'ii', program: 'pp' }, ent), ['issuer:ii', 'program:pp']);
  assert.deepEqual(linkedShared({ issuer: 'zz', program: 'pp' }, ent), ['program:pp'], '资料库里没有的不算');
  const r = { date: '2026-12-03', cards: [{ id: 'a-card', result: 'ok', open: [] }], shared: [
    { id: 'program:pp', result: 'ok', open: [] },
    { id: 'issuer:ii', result: 'partial', open: [{ what: 'rule:1', why: 'unclear' }] },
    { id: 'deposit:dd', result: 'failed', open: [{ what: 'apy', why: 'blocked' }] },
  ] };
  assert.deepEqual(resultProblems(r, CARDS, ent), []);
  const before = { 'program:pp': { ok: '', at: '2026-11-01', result: 'failed', open: [{ what: 'page', why: 'blocked' }] }, 'deposit:dd': { ok: '2026-10-01', at: '2026-10-01', result: 'ok', open: [] } };
  const out = applyResults(BEFORE, r, { shared: before });
  assert.deepEqual(out.shared['program:pp'], { ok: '2026-12-03', at: '2026-12-03', result: 'ok', open: [] });
  assert.deepEqual(out.shared['issuer:ii'], { ok: '', at: '2026-12-03', result: 'partial', open: [{ what: 'rule:1', why: 'unclear' }] });
  assert.deepEqual(out.shared['deposit:dd'], { ok: '2026-10-01', at: '2026-12-03', result: 'failed', open: [{ what: 'apy', why: 'blocked' }] }, '没成功：最近成功的日子不动');
  assert.deepEqual([out.summary, out.status], [{ ok: 2, partial: 1, failed: 1 }, 'partial'], '卡和共用的实体一起算');
  assert.equal(before['program:pp'].at, '2026-11-01', '不改传进来的');
  // 官方清单没对照完的共用实体也降成部分成功
  const down = applyResults({}, { date: '2026-12-03', cards: [], shared: [{ id: 'program:pp', result: 'ok', open: [] }] }, { complete: () => false });
  assert.deepEqual([down.shared['program:pp'].result, down.downgraded], ['partial', ['program:pp']]);
  const bad = { date: '2026-12-03', cards: [], shared: [
    { id: 'program:zz', result: 'ok', open: [] }, { id: 'a-card', result: 'ok', open: [] },
    { id: 'issuer:ii', result: 'partial', open: [{ what: 'rule:5', why: 'unclear' }, { what: 'benefit:x', why: 'unclear' }] },
    { id: 'program:pp', result: 'ok', open: [] }, { id: 'program:pp', result: 'ok', open: [] },
  ] };
  assert.equal(resultProblems(bad, CARDS, ent).length, 5, resultProblems(bad, CARDS, ent).join('\n'));
  assert.deepEqual(resultProblems({ date: '2026-12-03', cards: [], shared: [{ id: 'program:pp', result: 'ok', open: [] }] }, CARDS), ['shared[0]（program:pp）：资料库里没有这个积分计划 / 发卡行 / 存款产品 / 商家'], '不给共用的实体就不认');
  // checks.js：卡和共用的实体分开两份，每次写出来的一样
  const src = checksSource(out.checks, out.shared);
  assert.match(src, /export const SHARED_CHECKS = Object\.freeze\(\{\n  'deposit:dd': \{ ok: '2026-10-01', at: '2026-12-03', result: 'failed', open: \[\{ what: 'apy', why: 'blocked' \}\] \},\n  'issuer:ii'/);
  assert.match(checksSource({}), /export const SHARED_CHECKS = Object\.freeze\(\{\n\}\);\n$/, '没有共用实体的记录也写出空的一份');
  assert.deepEqual(pendingRows(out.shared, Object.keys(ent).map(id => ({ id }))).map(x => x.id), ['program:qq', 'deposit:dd', 'issuer:ii'], '没核对过的在前');
});
