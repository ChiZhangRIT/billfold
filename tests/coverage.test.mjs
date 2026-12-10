// 两个方向的核对清单（src/core/coverage.js、tools/catalog-checks.mjs 的降级、卡片页）：
// 本地 → 官方（本地每一项都要在官方清单里对上），官方 → 本地（官方每一项都有去处：对上了 / 只作说明 / 暂不追踪、App 里列出来；没处理的是漏项）；
// 完整成功要两个方向都对照完、清单是这一轮写的，不然核对结果写 ok 也只能算部分成功。这些测试查的是规则，不证明哪一份资料真的准确。全是编的资料
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { cardRefs, programRefs, issuerRefs, entityRefs, coverageProblems, coverageGaps, coverageComplete, ITEM_KINDS } from '../src/core/coverage.js';
import { applyResults, resultProblems, completeOn } from '../tools/catalog-checks.mjs';
import { CARDS, COVERAGE, PROGRAMS, ISSUERS, DEPOSITS, MERCHANTS } from '../src/data/catalog.js';
import { useCoverage, productCoverage } from '../src/core/catalog.js';

after(() => useCoverage());
const DAY = '2026-12-06';
const prod = { id: 'x-cov', fee: 550, benefits: [{ key: 'resort', value: 200, period: 'half' }, { key: 'old', value: 10, period: 'month', until: '2025-12-31' },
  { key: 'clear', value: 199, period: 'year', until: '2026-06-30' }, { key: 'clear', value: 209, period: 'year', from: '2026-07-01' }],
  earn: [{ rate: 14, cats: ['hilton'] }, { rate: 3, cats: ['other'], key: 'base' }], perks: ['Diamond status', 'Cell phone protection'] };
const SRC = 'https://example.com/card';
const item = (name, kind, local, status, note) => ({ name, src: SRC, kind, local, status, ...(note ? { note } : {}) });
const full = { at: DAY, items: [
  item('Annual fee', 'info', 'fee', 'mapped'), item('Card name', 'info', 'name', 'mapped'), item('Issued by', 'info', 'bank', 'mapped'),
  item('Resort credit', 'credit', 'benefit:resort', 'mapped'), item('CLEAR Plus', 'credit', 'benefit:clear', 'mapped'),
  item('14X Hilton', 'info', 'earn:0', 'mapped'), item('3X other', 'info', 'earn:base', 'mapped'),
  item('Diamond status', 'info', 'perk:0', 'info'), item('Cell phone protection', 'info', 'perk:1', 'info'),
  item('Property credit', 'perUse', '', 'untracked', 'per booking, not tracked yet'),
] };

test('本地项目：年费、官方名称、发卡行、还没结束的福利（同一个 key 只算一次，已经结束的不要求官网还有）、每条攒点（有 key 用 key）、每条权益', () => {
  assert.deepEqual(cardRefs(prod, DAY), ['fee', 'name', 'bank', 'benefit:resort', 'benefit:clear', 'earn:0', 'earn:base', 'perk:0', 'perk:1']);
  // 积分计划：名字、写了的过期规则、兑换方式、转点伙伴、今天还在的限时活动；发卡行：名字、每条规则；存款产品：名字、银行、公开 APY
  const prog = { redeem: [{}, {}], partners: ['A 1:1'], expiry: { en: 'x' }, promos: [{ until: '2026-12-31' }, { until: '2026-11-27' }, { from: '2027-01-01', until: '2027-02-10' }] };
  assert.deepEqual(programRefs(prog, DAY), ['name', 'expiry', 'redeem:0', 'redeem:1', 'partner:0', 'promo:0']);
  assert.deepEqual(programRefs({ redeem: [{}] }, DAY), ['name', 'redeem:0'], '没写过期规则：不要求（写了才要对照）');
  assert.deepEqual(issuerRefs({ rules: [{}, {}] }), ['name', 'rule:0', 'rule:1']);
  const cat = { cards: [prod], programs: { pp: prog }, issuers: { ii: { rules: [{}] } }, deposits: [{ id: 'dd' }] };
  assert.deepEqual(['card:x-cov', 'program:pp', 'issuer:ii', 'deposit:dd'].map(k => entityRefs(k, cat, DAY).length), [9, 6, 2, 3]);
  assert.deepEqual(['card:nope', 'program:nope', 'toString', 'program:toString'].map(k => entityRefs(k, cat, DAY)), [null, null, null, null], '资料库里没有的、乱写的键');
  assert.deepEqual(ITEM_KINDS, ['credit', 'perUse', 'spend', 'info', 'unknown'], '定期额度、按次 / 按预订、消费达标、会籍保险说明、没能确认或不支持追踪');
});

test('清单的写法：名字、来源链接、哪一种、状态；对上了 / 只作说明的要写本地哪一项（本地得有）；暂不追踪的要写为什么', () => {
  const refs = cardRefs(prod, DAY);
  assert.deepEqual(coverageProblems(full, refs), []);
  const bad = { at: '12/06', items: [
    { name: '', src: SRC, kind: 'credit', local: 'benefit:resort', status: 'mapped' },
    { name: 'No link', src: '', kind: 'credit', local: '', status: 'missing' },
    { name: 'Odd kind', src: SRC, kind: 'perk', local: '', status: 'missing' },
    { name: 'Mapped nowhere', src: SRC, kind: 'credit', local: '', status: 'mapped' },
    { name: 'Wrong local', src: SRC, kind: 'credit', local: 'benefit:nope', status: 'mapped' },
    { name: 'Silent', src: SRC, kind: 'perUse', local: '', status: 'untracked' },
  ] };
  assert.deepEqual(coverageProblems(bad, refs).map(p => p.replace(/[（(].*$/, '').trim()), [
    'at 要是 YYYY-MM-DD，不是「12/06」', 'items[0]：没写官方项目的名字', 'items[1]', 'items[2]', 'items[3]', 'items[4]', 'items[5]']);
});

test('对照结果：官方还没处理的（漏项、没确认的）、本地对不上的、暂不追踪的；没有清单 = 不知道（没对照过）', () => {
  const refs = cardRefs(prod, DAY);
  const g = coverageGaps(full, refs);
  assert.deepEqual([g.missing.length, g.orphans, g.untracked.map(x => x.name), g.handled], [0, [], ['Property credit'], 10]);
  const gap = { at: DAY, items: [...full.items.filter(x => x.local !== 'perk:1'), item('Lounge access', 'info', '', 'missing'), item('Trip delay', 'info', '', 'unconfirmed')] };
  const g2 = coverageGaps(gap, refs);
  assert.deepEqual([g2.missing.map(x => x.name), g2.orphans], [['Lounge access', 'Trip delay'], ['perk:1']]);
  assert.deepEqual(coverageGaps(null, refs), { missing: null, orphans: null, untracked: [], handled: 0 });
});

test('能不能算对照完：这一轮写的、写得对、没有漏项和没确认的、本地每一项都对上了；暂不追踪但会列出来的不挡', () => {
  const refs = cardRefs(prod, DAY);
  assert.equal(coverageComplete(full, refs, DAY), true);
  assert.equal(coverageComplete({ ...full, at: '2026-11-27' }, refs, DAY), false, '上一轮写的清单不算这一轮的对照');
  assert.equal(coverageComplete({ ...full, items: [...full.items, item('Lounge access', 'info', '', 'missing')] }, refs, DAY), false, '有漏项');
  assert.equal(coverageComplete({ ...full, items: full.items.filter(x => x.local !== 'earn:base') }, refs, DAY), false, '本地有一条没对上');
  assert.equal(coverageComplete(null, refs, DAY), false);
});

test('核对结果写 ok、官方清单没对照完：降成部分成功（open 记 coverage），最近成功的日子不推进；对照完的才是 ok', () => {
  const prev = { 'x-cov': { ok: '2026-10-01', at: '2026-10-01', result: 'ok', open: [] }, 'x-two': { ok: '', at: '', result: 'failed', open: [] } };
  const r = { date: DAY, cards: [{ id: 'x-cov', result: 'ok', open: [] }, { id: 'x-two', result: 'ok', open: [] }] };
  const out = applyResults(prev, r, { complete: id => id === 'x-two' });
  assert.deepEqual(out.checks['x-cov'], { ok: '2026-10-01', at: DAY, result: 'partial', open: [{ what: 'coverage', why: 'partial' }] });
  assert.deepEqual(out.checks['x-two'], { ok: DAY, at: DAY, result: 'ok', open: [] });
  assert.deepEqual([out.summary, out.status, out.downgraded], [{ ok: 1, partial: 1, failed: 0 }, 'partial', ['x-cov']]);
  assert.deepEqual(resultProblems({ date: DAY, cards: [{ id: 'x-cov', result: 'partial', open: [{ what: 'coverage', why: 'partial' }] }] }, [prod]), [], '结果里自己写 coverage 也认');
  assert.equal(applyResults(prev, r).status, 'success', '不给 complete（旧的用法）照旧');
});

test('真实的核对清单（src/data/coverage.js）：键对得上资料库的卡、积分、发卡行、存款产品、商家，写法对，本地项目存在（写得对不对要看是不是照官网写的）', () => {
  for (const [key, cov] of Object.entries(COVERAGE)) {
    const [kind, id] = key.split(':');
    const refs = entityRefs(key, { cards: CARDS, programs: PROGRAMS, issuers: ISSUERS, deposits: DEPOSITS, merchants: MERCHANTS }, cov.at);
    assert.ok(refs && refs.length, `${key}：资料库里没有`);
    void kind; void id;
    assert.deepEqual(coverageProblems(cov, refs), [], key);
  }
});

test('卡片页用的对照结果：没对照过 → null；对照过 → 哪天、几项有去处、待处理的、暂不追踪的', () => {
  useCoverage({ 'card:x-cov': full });
  assert.equal(productCoverage({ id: 'x-other', benefits: [] }, DAY), null);
  const c = productCoverage(prod, DAY);
  assert.deepEqual([c.at, c.handled, c.missing, c.orphans, c.untracked.map(x => x.name)], [DAY, 10, [], [], ['Property credit']]);
});

test('共用的实体（积分计划、发卡行）也要两个方向都对照完才算完整成功：清单的键是 program:<键>、issuer:<键>', async () => {
  const progs = { pp: { redeem: [{}], partners: [] } };
  const cov = { 'program:pp': { at: DAY, items: [item('Program', 'info', 'name', 'mapped'), item('Pay with points', 'info', 'redeem:0', 'mapped')] },
    'issuer:ii': { at: DAY, items: [item('Issuer', 'info', 'name', 'mapped')] } };
  const done = await completeOn([prod], { ...cov, 'card:x-cov': full }, DAY, { programs: progs, issuers: { ii: { rules: [{}] } } });
  assert.deepEqual(['x-cov', 'program:pp', 'issuer:ii', 'program:nope'].map(done), [true, true, false, false], '发卡行的第 1 条规则没对上；资料库里没有的不算');
});
