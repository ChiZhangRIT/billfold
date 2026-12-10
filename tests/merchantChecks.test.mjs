// 商家进定期核对（tools/catalog-checks.mjs、benefits-weekly.mjs、benefits-run.mjs、benefits-schedule.mjs、benefits-install.mjs 的 status）：
// 全是编的卡、编的商家、编的网址，假的单批执行器（不开助手、不联网）。只排和持有的卡实际有关的商家；和卡共用的官方出处一批里只打开一次、别的批次读到过的不再打开；
// 商家也算进七天的份额，默认调用次数因此变多时 status 照实写；尝试、部分、完整成功分开记；提示词点名 src/data/merchants.js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { entitiesOf, linkedMerchants, resultProblems, applyResults, completeOn } from '../tools/catalog-checks.mjs';
import { entityRefs } from '../src/core/coverage.js';
import { heldPlan, runWeekly, WEEKLY_FILE } from '../tools/benefits-weekly.mjs';
import { kindsOf, needFor } from '../tools/benefits-schedule.mjs';
import { batchBrief, dataFileOf, neededUrls, updateUrlCache, recentReads, recentFailures, urlOwners, entityOf } from '../tools/benefits-run.mjs';
import { scheduleLines } from '../tools/benefits-install.mjs';

const T = (en) => ({ en, 'zh-Hans': en, 'zh-Hant-TW': en });
// 编的：card-wf 有一条商家专属规则（Fake Grocer），card-club 在以 Fake Club 命名的类别有倍数，card-grocer 只在通用的超市类别有倍数（不算有关），
// card-store 是 Fake Shop 的商店卡，card-pick 只是能自己选那一类（没固定写着，不算）
const CARDS = [
  { id: 'card-wf', name: T('Card WF'), issuer: 'bank-a', program: 'pts-a', earn: [{ rate: 5, cats: ['amazon'] }, { rate: 1, cats: ['other'] }], sources: ['https://bank-a.example/card-wf'] },
  { id: 'card-club', name: T('Card Club'), issuer: 'bank-b', program: 'pts-b', earn: [{ rate: 2, cats: ['club'] }], sources: ['https://club.example/card', 'https://club.example/pay'] },
  { id: 'card-club2', name: T('Card Club 2'), issuer: 'bank-b', program: 'pts-b', earn: [{ rate: 3, cats: ['clubGas'] }], sources: [] },
  { id: 'card-grocer', name: T('Card Grocer'), issuer: 'bank-a', program: 'pts-a', earn: [{ rate: 6, cats: ['groceries'] }], sources: [] },
  { id: 'card-store', name: T('Card Store'), issuer: 'bank-c', program: '', store: { merchant: 'shop', inStore: true, online: false }, earn: [], sources: [] },
  { id: 'card-pick', name: T('Card Pick'), issuer: 'bank-a', program: 'pts-a', earn: [{ rate: 5, cats: [], pick: { n: 1, from: ['club'] } }], sources: [] },
];
const MERCHANTS = [
  { key: 'grocer', name: 'Fake Grocer', channels: [{ key: 'store', cat: 'groceries' }, { key: 'app', none: true }],
    rules: [{ product: 'card-wf', channels: ['store'], rate: 5, src: ['https://bank-a.example/card-wf', 'https://bank-a.example/wf-terms'] }],
    pending: [{ on: 'channel:store', text: T('Category page not read') }], sources: ['https://grocer.example/', 'https://bank-a.example/card-wf'] },
  { key: 'club', name: 'Fake Club', channels: [{ key: 'warehouse', cat: 'club', accept: ['visa'] }, { key: 'gas', cat: 'clubGas', accept: ['visa'] }], rules: [], ownCats: ['club', 'clubGas'], sources: ['https://club.example/pay'] },
  { key: 'shop', name: 'Fake Shop', channels: [{ key: 'store', cat: 'electronics' }], rules: [], sources: [] },
  { key: 'nobody', name: 'Unrelated', channels: [{ key: 'store', cat: 'groceries' }], rules: [{ product: 'card-zz', channels: ['store'], rate: 3 }], sources: ['https://nobody.example/'] },
];
const CAT = { cards: CARDS, programs: { 'pts-a': {}, 'pts-b': {} }, issuers: { 'bank-a': {}, 'bank-b': {}, 'bank-c': {} }, deposits: [], merchants: MERCHANTS };
const card = id => CARDS.find(c => c.id === id);

test('商家是一种共用实体（merchant:<key>）：只连和这张卡实际有关的——专属规则写的这张卡、它的商店卡、以那一家命名的类别；通用类别、能自选的不算', () => {
  const ent = entitiesOf(CAT);
  assert.deepEqual(ent['merchant:grocer'], { rules: 1, channels: ['store', 'app'] });
  assert.deepEqual(ent['merchant:club'], { rules: 0, channels: ['warehouse', 'gas'] });
  assert.ok(!Object.keys(entitiesOf({ programs: {}, issuers: {}, deposits: [] })).some(k => k.startsWith('merchant:')), '不给商家就没有（旧的用法不变）');
  assert.deepEqual(linkedMerchants(card('card-wf'), MERCHANTS), ['merchant:grocer'], '专属规则写的这张卡；别家规则写的卡不连');
  assert.deepEqual(linkedMerchants(card('card-club'), MERCHANTS), ['merchant:club'], '以这家命名的类别');
  assert.deepEqual(linkedMerchants(card('card-club2'), MERCHANTS), ['merchant:club']);
  assert.deepEqual(linkedMerchants(card('card-grocer'), MERCHANTS), [], '只在通用的超市类别有倍数：不连（不然一家超市连着十几张卡）');
  assert.deepEqual(linkedMerchants(card('card-store'), MERCHANTS), ['merchant:shop'], '商店卡连着自己那一家');
  assert.deepEqual(linkedMerchants(card('card-pick'), MERCHANTS), [], '只是能选那一类：不连');
  assert.deepEqual(linkedMerchants(null, MERCHANTS), []);
});

test('持有范围：只排和持有的卡有关的商家，几张卡连着同一家也只算一项；关了的卡连着的不排；没关系的商家不排', () => {
  const file = { data: { cards: { a: { product: 'card-wf' }, b: { product: 'card-club' }, c: { product: 'card-club2' }, d: { product: 'card-grocer' }, e: { product: 'card-store', status: 'closed' } }, accounts: {} } };
  const h = heldPlan(file, CAT);
  const merchants = h.shared.filter(id => id.startsWith('merchant:'));
  assert.deepEqual(merchants, ['merchant:grocer', 'merchant:club']);
  assert.equal(h.ids.filter(id => id === 'merchant:club').length, 1);
  assert.ok(!h.ids.includes('merchant:shop'), '商店卡关了：那一家不排');
  assert.ok(!h.ids.includes('merchant:nobody'));
  // 没有商家资料的旧调用：照旧
  assert.ok(!heldPlan(file, { ...CAT, merchants: undefined }).ids.some(id => id.startsWith('merchant:')));
});

test('核对结果：商家的待确认项目写买法（channel:<买法>）、受理方式（accept）、第几条规则；写错的不认；部分、没成功不推进最近成功的日子；官方清单对照完了才算完整成功', async () => {
  const ent = entitiesOf(CAT);
  const row = (id, open, result = 'partial') => ({ date: '2026-12-10', cards: [], shared: [{ id, result, open }] });
  assert.deepEqual(resultProblems(row('merchant:grocer', [{ what: 'channel:store', why: 'blocked' }, { what: 'rule:0', why: 'unclear' }, { what: 'accept', why: 'unclear' }]), CARDS, ent), []);
  assert.deepEqual(resultProblems(row('merchant:grocer', [{ what: 'channel:online', why: 'unclear' }]), CARDS, ent), ['shared[0]（merchant:grocer）：没有买法「online」']);
  assert.deepEqual(resultProblems(row('merchant:club', [{ what: 'rule:0', why: 'unclear' }]), CARDS, ent), ['shared[0]（merchant:club）：没有第 0 条规则']);
  assert.deepEqual(resultProblems(row('program:pts-a', [{ what: 'accept', why: 'unclear' }]), CARDS, ent), ['shared[0]（program:pts-a）：accept（受理方式）只有商家有']);
  assert.deepEqual(resultProblems(row('merchant:zz', [], 'ok'), CARDS, ent), ['shared[0]（merchant:zz）：资料库里没有这个积分计划 / 发卡行 / 存款产品 / 商家']);
  // 商家的本地项目：每种买法、每条专属规则
  assert.deepEqual(entityRefs('merchant:grocer', CAT, '2026-12-10'), ['channel:store', 'channel:app', 'rule:0']);
  assert.equal(entityRefs('merchant:zz', CAT, '2026-12-10'), null);
  const coverage = { 'merchant:club': { at: '2026-12-10', items: [
    { name: 'Warehouse payment', src: 'https://club.example/pay', kind: 'info', local: 'channel:warehouse', status: 'mapped' },
    { name: 'Gas payment', src: 'https://club.example/pay', kind: 'info', local: 'channel:gas', status: 'mapped' }] } };
  const complete = await completeOn(CARDS, coverage, '2026-12-10', CAT);
  assert.deepEqual([complete('merchant:club'), complete('merchant:grocer')], [true, false], '商家用自己的键（不是 card:merchant:…），没有清单的不算对照完');
  const before = { 'merchant:club': { ok: '2026-12-01', at: '2026-12-01', result: 'ok', open: [] } };
  const out = applyResults({}, { date: '2026-12-10', cards: [], shared: [{ id: 'merchant:club', result: 'partial', open: [{ what: 'accept', why: 'unclear' }] }, { id: 'merchant:grocer', result: 'ok', open: [] }] }, { complete, shared: before });
  assert.deepEqual(out.shared['merchant:club'], { ok: '2026-12-01', at: '2026-12-10', result: 'partial', open: [{ what: 'accept', why: 'unclear' }] }, '尝试过（at）和最近完整成功（ok）分开');
  assert.deepEqual(out.shared['merchant:grocer'], { ok: '', at: '2026-12-10', result: 'partial', open: [{ what: 'coverage', why: 'partial' }] }, '写 ok、清单没对照完：降成部分');
  assert.deepEqual(out.downgraded, ['merchant:grocer']);
});

test('这一批的简报：商家资料在 src/data/merchants.js，出处含专属规则的；卡写着商家专属规则、商家规则写的哪张卡都列出来；一批里共用的出处只打开一次', () => {
  const files = { 'cards-a.js': "  { id: 'card-wf' }", 'merchants.js': "  { key: 'grocer' }" };
  assert.equal(dataFileOf('merchant:grocer', files), 'src/data/merchants.js');
  assert.deepEqual(entityOf(CAT, 'merchant:grocer').obj, MERCHANTS[0]);
  assert.equal(entityOf(CAT, 'weird:x').obj, null, '认不出的种类：没有（不当成存款产品去找）');
  const text = batchBrief({ ids: ['card-wf', 'merchant:grocer'], cat: CAT, checks: {}, shared: { 'merchant:grocer': { at: '2026-12-03', ok: '', result: 'partial', open: [{ what: 'channel:store', why: 'blocked' }] } },
    coverage: {}, failures: [], files, day: '2026-12-10' });
  assert.match(text, /## card-wf：Card WF\n- 资料：src\/data\/cards-a\.js/);
  assert.match(text, /- 商家专属规则也写着这张卡（src\/data\/merchants\.js）：merchant:grocer 的 rule:0（5）——这张卡的倍数、资格、起止改了（或者商家核对时记了对不上），照正式出处这几条和卡一起改成一样的/, '序号照结果文件的写法（从 0 起）');
  assert.match(text, /## merchant:grocer：Fake Grocer\n- 资料：src\/data\/merchants\.js\n- 出处：https:\/\/grocer\.example\/ https:\/\/bank-a\.example\/card-wf https:\/\/bank-a\.example\/wf-terms\n/, '专属规则的出处也算，同一个网址只写一次');
  assert.match(text, /最近一次核对：2026-12-03 partial；最近完整成功 没有/);
  assert.match(text, /没确认的：channel:store（blocked）/);
  assert.match(text, /资料里写着的待确认：channel:store/);
  assert.match(text, /- 商家规则、比较依据写的卡：card-wf（倍数、资格、类别要和卡的资料、出处一致；一家银行的分类只写它自己的卡）/);
  assert.match(text, /## 这一批共用的出处（每个最多打开一次，读到的正文给写着它的几项共用）\n- https:\/\/bank-a\.example\/card-wf：card-wf、merchant:grocer\n$/);
  // 商家核对时记了和这张卡对不上：核对这张卡时照正式出处两处一起改
  const conflict = batchBrief({ ids: ['card-wf'], cat: CAT, checks: {}, shared: { 'merchant:grocer': { at: '2026-12-03', ok: '', result: 'partial', open: [{ what: 'rule:0', why: 'conflict' }] } }, coverage: {}, failures: [], files, day: '2026-12-10' });
  assert.match(conflict, /merchant:grocer 的 rule:0（5；商家核对时记了和这张卡对不上）——这张卡的倍数、资格、起止改了（或者商家核对时记了对不上），照正式出处这几条和卡一起改成一样的/);
  // 没有共用的出处：不写这一节；共用的那个已经说了打不开：不再叫它「只打开一次」（两句话打架）
  assert.doesNotMatch(batchBrief({ ids: ['merchant:club'], cat: CAT, checks: {}, shared: {}, coverage: {}, failures: [], files, day: '2026-12-10' }), /共用的出处/);
  const blocked = batchBrief({ ids: ['card-wf', 'merchant:grocer'], cat: CAT, checks: {}, shared: {}, coverage: {}, failures: [{ url: 'https://bank-a.example/card-wf', why: '403', at: '2026-12-09', fails: 1 }], files, day: '2026-12-10' });
  assert.match(blocked, /这一轮已经打不开（本轮不要再打开，找别的官方入口）：https:\/\/bank-a\.example\/card-wf（403，2026-12-09）/);
  assert.doesNotMatch(blocked, /共用的出处/);
  // 这一轮要用的网址：商家规则的出处也在（打不开的也就进了失败缓存）
  assert.deepEqual(neededUrls(CAT, { expected: [], shared: ['merchant:grocer'] }), ['https://grocer.example/', 'https://bank-a.example/card-wf', 'https://bank-a.example/wf-terms']);
});

test('和卡共用的官方出处：读到正文时记下这一轮按它核对了哪几项（没成功的不算）；7 天内别的批次同一件事对照那几项的资料、不为它再打开；打不开的照旧在失败缓存里', () => {
  const A = 'https://club.example/pay', B = 'https://club.example/card';
  const owners = urlOwners(CAT, ['card-club']);
  assert.deepEqual(owners, { [B]: ['card-club'], [A]: ['card-club'] });
  let cache = updateUrlCache(null, [{ url: A, ok: true, why: '' }, { url: B, ok: false, why: '403' }], '2026-12-03', 'run-1', owners);
  assert.deepEqual(cache.urls[A], { ok: true, lastTry: '2026-12-03', lastOk: '2026-12-03', fails: 0, run: 'run-1', for: ['card-club'] });
  assert.equal(cache.urls[B].for, undefined, '打不开的不记给谁核对过');
  assert.deepEqual(recentReads(cache, [A, B], '2026-12-05'), [{ url: A, at: '2026-12-03', for: ['card-club'] }]);
  assert.deepEqual(recentFailures(cache, [A, B], '2026-12-05').map(f => f.url), [B], '失败缓存照旧');
  assert.deepEqual(recentReads(cache, [A], '2026-12-10'), [], '过了 7 天：下一轮照样打开');
  assert.deepEqual(recentReads(updateUrlCache(null, [{ url: A, ok: true, why: '' }], '2026-12-03', 'run-0'), [A], '2026-12-05'), [], '没记给谁核对过的（旧缓存）不算');
  const reads = recentReads(cache, [A, B], '2026-12-05');
  const text = batchBrief({ ids: ['merchant:club'], cat: CAT, checks: {}, shared: {}, coverage: {}, failures: [], reads, files: {}, day: '2026-12-05' });
  assert.match(text, /- 这一轮别的项目已经读过（按它核对了那几项自己的资料）：https:\/\/club\.example\/pay（2026-12-03，card-club）——那几项资料里写着、而且不在没确认里的同一件事直接对照，不为它再打开；这一项自己的事实、要写 ok 时对照的官方完整清单照常打开/,
    '只在同一件事上不重复打开，不挡住这一项自己的核对');
  // 读过它的那一项还有没确认的：写出来（那几件事不算对照过，不能照抄）
  const partly = batchBrief({ ids: ['merchant:club'], cat: CAT, checks: { 'card-club': { at: '2026-12-03', ok: '', result: 'partial', open: [{ what: 'earn', why: 'unclear' }, { what: 'coverage', why: 'partial' }] } },
    shared: {}, coverage: {}, failures: [], reads, files: {}, day: '2026-12-05' });
  assert.match(partly, /https:\/\/club\.example\/pay（2026-12-03，card-club 没确认的：earn（unclear））/);
  // 读到它的就是这一批里的项目（上一次没成功、这次重试的）：照常打开
  assert.doesNotMatch(batchBrief({ ids: ['card-club', 'merchant:club'], cat: CAT, checks: {}, shared: {}, coverage: {}, failures: [], reads, files: {}, day: '2026-12-05' }), /别的项目已经读过/);
});

/** 本机日历的那一天上午 9:23 @param {string} day */
const at = day => { const [y, m, d] = day.split('-').map(Number); return new Date(y, m - 1, d, 9, 23); };
function temp(t) { const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'billfold-mchecks-')); t.after(() => fs.rmSync(dir, { recursive: true, force: true })); return dir; }
function fakeRunner(dir) {
  const calls = [];
  const runBatch = async list => {
    calls.push(list.slice());
    const run = `20261210-${calls.length}-fake`;
    fs.writeFileSync(path.join(dir, 'billfold-benefits-last.json'), JSON.stringify({ engine: 'codex', run, status: 'partial', expectedIds: list, resultsComplete: true, testsPassed: true, missing: [], commit: 'c' + calls.length,
      agentCalls: 1, items: Object.fromEntries(list.map(id => [id, { result: 'partial', ok: '' }])) }));
    return 3;
  };
  return { calls, runBatch };
}
const planOf = list => ({ cards: list.filter(x => !x.includes(':')), shared: list.filter(x => x.includes(':')), ids: list, unlinked: 0, recent: {} });
const cards = n => Array.from({ length: n }, (_, i) => `card-${String(i).padStart(2, '0')}`);
const M3 = ['merchant:m1', 'merchant:m2', 'merchant:m3'];

test('商家也算进七天的份额：没设预算时默认调用次数按总数算，因为商家变多了 status 照实写（从几次变成几次）；设了 callsPerDay 就照它，不暗中多调用', async t => {
  assert.deepEqual(kindsOf(['card-a', 'program:p', 'deposit:d', ...M3]), { cards: 1, shared: 2, merchants: 3 });
  assert.deepEqual([needFor(40, 2), needFor(43, 2), needFor(39, 2), needFor(0, 2)], [3, 4, 3, 0]);
  // 40 张卡 + 3 家商家：每天 7 项 → 4 批；没有商家是 3 批
  let dir = temp(t);
  let f = fakeRunner(dir);
  let r = await runWeekly({ plan: planOf([...cards(40), ...M3]), logDir: dir, engine: 'codex', now: at('2026-12-10'), runBatch: f.runBatch });
  assert.deepEqual([r.progress.plan.callsPerDay, r.progress.plan.need, r.progress.plan.needNoMerchants], [4, 4, 3]);
  assert.deepEqual(r.progress.plan.kinds, { cards: 40, shared: 0, merchants: 3 });
  assert.ok(f.calls.length <= 4);
  let lines = scheduleLines(JSON.parse(fs.readFileSync(path.join(dir, WEEKLY_FILE), 'utf8')), '2026-12-10').join('\n');
  assert.match(lines, /其中卡 40 项、共用实体 0 项、商家 3 项（只排和持有的卡有关的商家）；没设预算时每天的调用次数按总数算，算上商家从 3 次变成 4 次（不想多调用就在预算文件写 callsPerDay）/);
  // 设了每天 3 次：照它（商家的份额也从这 3 次里出，不够的照实逾期），不写「变成」
  dir = temp(t);
  f = fakeRunner(dir);
  r = await runWeekly({ plan: planOf([...cards(40), ...M3]), logDir: dir, engine: 'codex', now: at('2026-12-10'), budget: { callsPerDay: 3 }, runBatch: f.runBatch });
  assert.equal(f.calls.length, 3);
  lines = scheduleLines(JSON.parse(fs.readFileSync(path.join(dir, WEEKLY_FILE), 'utf8')), '2026-12-10').join('\n');
  assert.match(lines, /商家 3 项（只排和持有的卡有关的商家）\n/);
  assert.doesNotMatch(lines, /变成/);
  // 36 张卡 + 3 家：每天还是 3 次，不写「变成」
  dir = temp(t);
  f = fakeRunner(dir);
  r = await runWeekly({ plan: planOf([...cards(36), ...M3]), logDir: dir, engine: 'codex', now: at('2026-12-10'), runBatch: f.runBatch });
  assert.deepEqual([r.progress.plan.callsPerDay, r.progress.plan.needNoMerchants], [3, 3]);
  assert.doesNotMatch(scheduleLines(JSON.parse(fs.readFileSync(path.join(dir, WEEKLY_FILE), 'utf8')), '2026-12-10').join('\n'), /变成/);
});

test('提示词点名商家和 src/data/merchants.js：卡的倍数改了商家专属规则要一起改；同一个出处只打开一次；docs/CATALOG.md 写着同样的规矩', () => {
  const read = p => fs.readFileSync(new URL(p, import.meta.url), 'utf8');
  const batch = read('../tools/benefits-batch.prompt.md'), full = read('../tools/benefits-update.prompt.md'), doc = read('../docs/CATALOG.md');
  for (const [name, s] of [['精简提示词', batch], ['全量提示词', full], ['CATALOG.md', doc]]) {
    for (const k of ['merchant:', 'src/data/merchants.js', '商家专属规则', '一起改成一样的', 'Apple Pay 不改变卡组织', 'pending', 'paths', 'derived', '一家银行的分类只写它自己的卡']) assert.ok(s.includes(k), `${name}：${k}`);
  }
  assert.ok(batch.includes('同一个出处只打开一次') && batch.includes('这一批共用的出处') && batch.includes('这一轮别的项目已经读过') && batch.includes('这一项自己的事实'));
  // 反过来：核对商家发现和卡的资料对不上，卡不在这一批就两处都先不改、记 conflict
  for (const [name, s] of [['精简提示词', batch], ['全量提示词', full], ['CATALOG.md', doc]]) assert.ok(s.includes('两处都先不改') && s.includes('conflict'), name);
  assert.ok(batch.includes('「商家」') && doc.includes('\n## 商家\n'), '精简提示词让读的那几节里有「商家」');
});
