// 七天排班（tools/benefits-schedule.mjs + benefits-weekly.mjs 的 runWeekly）：全是编的 id、编的日子，假的单批执行器（只写最近一次的记录，不开助手、不联网）。
// 七天覆盖（每一项两次尝试之间不超过 7 天、每天的量差不多）、跨周不重来、旧进度迁移、新增 / 关闭产品、共用实体只算一个、
// 预算中断和续跑、批次失败重试、逾期的原因（没运行、用量上限、预算）、用量记账、打不开的网址只在这一轮里不再打开。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { runWeekly, heldPlan, readBudget, WEEKLY_FILE, BUDGET_FILE } from '../tools/benefits-weekly.mjs';
import { migrate, syncItems, planToday, overdueOf, dueOf, addDays, diffDays, resolveBudget, budgetConflict, startDay, coverageOf, CYCLE_DAYS } from '../tools/benefits-schedule.mjs';
import { updateUrlCache, recentFailures, fetchedOf, batchBrief, dataFileOf } from '../tools/benefits-run.mjs';
import { scheduleLines, launchStatus } from '../tools/benefits-install.mjs';

function temp(t) { const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'billfold-schedule-')); t.after(() => fs.rmSync(dir, { recursive: true, force: true })); return dir; }
/** 本机日历的那一天上午 9:23 @param {string} day */
const at = day => { const [y, m, d] = day.split('-').map(Number); return new Date(y, m - 1, d, 9, 23); };
const ids = n => Array.from({ length: n }, (_, i) => `card-${String(i).padStart(2, '0')}`);
const planOf = (list, recent = {}) => ({ cards: list.filter(x => !x.includes(':')), shared: list.filter(x => x.includes(':')), ids: list, unlinked: 0, recent });
/**
 * 假的单批执行器：每一批写一份「最近一次的记录」（照真的执行器：运行标识、名单、结果完整、测试过了、提交了、每一项的结果、用量）。
 * fail(ids, n) 返回 { code, last } 就照它的（模拟用量上限、没跑成）
 */
function fakeRunner(dir, { usage = null, fail = null, result = () => 'partial' } = {}) {
  const calls = [];
  const runBatch = async list => {
    calls.push(list.slice());
    const run = `20261201-${calls.length}-fake`;
    const f = fail && fail(list, calls.length);
    const last = f && f.last ? { run, ...f.last } : { engine: 'codex', run, status: 'partial', expectedIds: list, resultsComplete: true, testsPassed: true, missing: [], commit: 'c' + calls.length,
      agentCalls: 1, usage, items: Object.fromEntries(list.map(id => [id, { result: result(id), ok: result(id) === 'ok' ? '2026-12-01' : '' }])) };
    fs.writeFileSync(path.join(dir, 'billfold-benefits-last.json'), JSON.stringify(last));
    return f ? f.code : 3;
  };
  return { calls, runBatch };
}
const read = dir => JSON.parse(fs.readFileSync(path.join(dir, WEEKLY_FILE), 'utf8'));

test('七天覆盖：20 项从同一天开始，每天做总数的七分之一（3 项），三周里每一项两次尝试之间都不超过 7 天；跨周（星期一）不重来', async t => {
  const dir = temp(t), list = ids(20);
  const { calls, runBatch } = fakeRunner(dir);
  /** @type {Record<string, string[]>} */
  const tried = Object.fromEntries(list.map(id => [id, []]));
  const perDay = [];
  const start = '2026-12-02';                                 // 星期三：中间跨两个星期一
  for (let d = 0; d < 21; d++) {
    const day = addDays(start, d), before = calls.length;
    const r = await runWeekly({ plan: planOf(list), logDir: dir, engine: 'codex', now: at(day), budget: { batchSize: 2 }, runBatch });
    const done = calls.slice(before).flat();
    for (const id of done) tried[id].push(day);
    perDay.push(done.length);
    assert.equal(r.progress.finished, true, day);
    assert.equal(r.progress.overdue.length, 0, `${day} 没有逾期`);
  }
  assert.ok(perDay.every(n => n <= 3), `每天不超过 3 项：${perDay.join(',')}`);
  assert.ok(perDay.every(n => n >= 2), `每天都在做（不挤在一天）：${perDay.join(',')}`);
  assert.equal(perDay.slice(7, 14).reduce((a, b) => a + b, 0), 20, '第二周正好每一项一次：不提前多做、不多花用量');
  for (const id of list) {
    const days = [start, ...tried[id]];
    assert.ok(diffDays(tried[id][0], start) <= CYCLE_DAYS - 1, `${id} 第一次在 7 天内：${tried[id][0]}`);
    for (let i = 2; i < days.length; i++) assert.ok(diffDays(days[i], days[i - 1]) <= CYCLE_DAYS, `${id} 两次之间不超过 7 天：${days[i - 1]} → ${days[i]}`);
    assert.ok(tried[id].length >= 3, `${id} 三周尝试了三次左右（${tried[id].length}）`);
  }
  // 今天排到的做完了：同一天再唤醒不调用助手
  const n = calls.length;
  await runWeekly({ plan: planOf(list), logDir: dir, engine: 'codex', now: at(addDays(start, 20)), budget: { batchSize: 2 }, runBatch });
  assert.equal(calls.length, n);
});

test('挤在同一天的（以前一起核对过）：到期之前从快到期的里提前拿，几天里摊开，不全压在到期那天', async t => {
  const dir = temp(t), list = ids(14);
  const recent = Object.fromEntries(list.map(id => [id, { at: '2026-12-01', ok: '', result: 'partial' }]));   // 全在 12 月 1 日核对过：都是 12 月 8 日到期
  const { calls, runBatch } = fakeRunner(dir);
  const perDay = [];
  for (let d = 2; d <= 8; d++) {
    const before = calls.length;
    await runWeekly({ plan: planOf(list, recent), logDir: dir, engine: 'codex', now: at(`2026-12-0${d}`), budget: { batchSize: 2 }, runBatch });
    perDay.push(calls.slice(before).flat().length);
  }
  assert.deepEqual(perDay, [2, 2, 2, 2, 2, 2, 2], '每天 2 项（14 ÷ 7），到期那天不再一下子 14 项');
  assert.equal(read(dir).overdue.length, 0);
});

test('旧进度（每周一轮）迁过来：批次的运行标识里的日子算尝试过；从资料库核对记录带进来的照核对记录的日子；没做的从那一轮开始算，不往后推', () => {
  const prev = { version: 1, engine: 'codex', week: '2026-12-07', attempted: ['card-a', 'card-b', 'card-c'], pending: ['card-d', 'program:p'], finished: false,
    batches: [{ ids: ['card-c'], status: 'partial', source: 'catalog-check' }, { ids: ['card-a', 'card-b'], run: '20261210-111-abc', status: 'partial', commit: 'x' }], heldFetch: { ok: true, at: 'x' } };
  const s = migrate(prev, 'codex', '2026-12-11');
  assert.equal(s.version, 2);
  assert.equal(s.migratedFrom, 1);
  assert.deepEqual([s.items['card-a'].lastAttempt, s.items['card-b'].lastRun], ['2026-12-10', '20261210-111-abc']);
  const plan = planOf(['card-a', 'card-b', 'card-c', 'card-d', 'program:p'], { 'card-c': { at: '2026-12-08', ok: '', result: 'partial' } });
  syncItems(s, plan, '2026-12-11');
  assert.equal(s.items['card-c'].lastAttempt, '2026-12-08', '资料库的核对记录');
  assert.deepEqual([s.items['card-d'].firstSeen, dueOf(s.items['card-d'])], ['2026-12-07', '2026-12-13'], '旧的一轮里没做的：从那一轮开始那天算');
  assert.deepEqual(s.heldFetch, { ok: true, at: 'x' });
  // v2 的照用
  assert.equal(migrate({ ...s }, 'codex', '2026-12-11').items['card-a'].lastAttempt, '2026-12-10');
  assert.deepEqual(Object.keys(migrate(null, 'codex', '2026-12-11').items), []);
});

test('持有范围变了：关了的、删了的去掉；新加的从今天起 7 天内排上；资料库里手动核对过的算尝试过（尝试和完整成功分开记）', () => {
  const s = migrate(null, 'codex', '2026-12-01');
  syncItems(s, planOf(['card-a', 'card-b']), '2026-12-01');
  const ch = syncItems(s, planOf(['card-b', 'card-new'], { 'card-b': { at: '2026-12-03', ok: '2026-11-20', result: 'partial' } }), '2026-12-05');
  assert.deepEqual(ch, { added: ['card-new'], removed: ['card-a'] });
  assert.deepEqual(Object.keys(s.items).sort(), ['card-b', 'card-new']);
  assert.deepEqual([s.items['card-b'].lastAttempt, s.items['card-b'].lastResult, s.items['card-b'].lastOk], ['2026-12-03', 'partial', '2026-11-20'], '最近一次尝试是部分，完整成功是更早的那天');
  assert.equal(dueOf(s.items['card-new']), '2026-12-11');
  // 以后的日子（资料里写错了）不算
  syncItems(s, planOf(['card-b', 'card-new'], { 'card-new': { at: '2027-01-01', ok: '', result: 'ok' } }), '2026-12-05');
  assert.equal(s.items['card-new'].lastAttempt, '');
});

test('共用的实体（两张卡连着同一个积分计划、发卡行）只算一个：排班里一项，七天里只核对一次（不到七项时也不提前重复做）', async t => {
  const cat = { cards: [{ id: 'card-a', issuer: 'bank-a', program: 'points-a' }, { id: 'card-b', issuer: 'bank-a', program: 'points-a' }], programs: { 'points-a': {} }, issuers: { 'bank-a': {} }, deposits: [] };
  const plan = heldPlan({ data: { cards: { a: { product: 'card-a' }, b: { product: 'card-b' } } } }, cat);
  assert.deepEqual(plan.ids, ['card-a', 'card-b', 'issuer:bank-a', 'program:points-a']);
  const dir = temp(t);
  const { calls, runBatch } = fakeRunner(dir);
  for (let d = 1; d <= 7; d++) await runWeekly({ plan: { ...plan, recent: {} }, logDir: dir, engine: 'codex', now: at(`2026-12-0${d}`), budget: { batchSize: 2 }, runBatch });
  const all = calls.flat();
  assert.equal(all.filter(x => x === 'program:points-a').length, 1);
  assert.equal(all.filter(x => x === 'issuer:bank-a').length, 1);
  assert.equal(new Set(all).size, all.length, '七天里每一项一次');
});

test('预算：每天最多几次调用、累计多少 tokens，每批开始之前看（软上限），到了就停、保存进度；预算不够七天覆盖时照实说；下一天接着做', async t => {
  const dir = temp(t), list = ids(21);                        // 每天 3 项、每批 2 项 → 每天要 2 次
  const usage = { calls: 1, reported: 1, total: 800, input: 700, cachedInput: 300, output: 100 };
  const { calls, runBatch } = fakeRunner(dir, { usage });
  const plan = planOf(list);
  let r = await runWeekly({ plan, logDir: dir, engine: 'codex', now: at('2026-12-01'), budget: { batchSize: 2, callsPerDay: 1 }, runBatch });
  assert.equal(calls.length, 1);
  assert.deepEqual([r.code, r.progress.status, r.progress.finished, r.progress.pending.length], [3, 'budget', false, 1]);
  assert.match(r.progress.reason, /到了每天最多 1 次.*剩下的 1 项留到之后（照样排着，会逾期的照实记着），进度已保存/);
  assert.match(r.progress.plan.conflict, /每天至少要调用 2 次，现在每天最多 1 次：会有项目逾期/, '预算和七天覆盖冲突：照实说');
  assert.deepEqual(read(dir).today.done, calls[0], '做完的那一批存着');
  // 同一天再唤醒：预算还是到了，不调用
  r = await runWeekly({ plan, logDir: dir, engine: 'codex', now: at('2026-12-01'), budget: { batchSize: 2, callsPerDay: 1 }, runBatch });
  assert.equal(calls.length, 1);
  // 累计用量上限：800 一批，上限 1000：第二批开始前是 800 < 1000，照样开始（一批可能超出），第三批之前停
  const dir2 = temp(t);
  const f2 = fakeRunner(dir2, { usage });
  r = await runWeekly({ plan: planOf(ids(42)), logDir: dir2, engine: 'codex', now: at('2026-12-01'), budget: { batchSize: 2, callsPerDay: 10, tokensPerDay: 1000 }, runBatch: f2.runBatch });
  assert.equal(f2.calls.length, 2);
  assert.equal(r.progress.status, 'budget');
  assert.match(r.progress.reason, /累计 1600 tokens，到了每天最多 1000（这是开始下一批之前看的，单次调用可能超出）/);
  const day = read(dir2).today;
  assert.deepEqual([day.calls, day.usage.total, day.usage.input, day.usage.cachedInput, day.usage.output, day.usage.reported], [2, 1600, 1400, 600, 200, 2]);
  // 第二天：接着做，昨天的记录收进 days
  r = await runWeekly({ plan: planOf(ids(42)), logDir: dir2, engine: 'codex', now: at('2026-12-02'), budget: { batchSize: 2, callsPerDay: 10, tokensPerDay: 1000 }, runBatch: f2.runBatch });
  assert.equal(f2.calls.length, 4);
  assert.equal(read(dir2).days.at(-1).date, '2026-12-01');
  assert.match(r.progress.plan.conflict, /每项平均约 400 tokens，每天 6 项约要 2400，超过每天最多 1000/, '第二天唤醒：按最近几天每批的用量算出冲突，写进进度');
  assert.ok(Array.isArray(read(dir2).days.at(-1).batches) && read(dir2).days.at(-1).batches.every(b => typeof b.n === 'number' && !('ids' in b)), '收起来的日子每批留几项和用量，不留 id');
  assert.match(budgetConflict(read(dir2), resolveBudget({ batchSize: 2, callsPerDay: 10, tokensPerDay: 1000 }, 42), 42), /超过每天最多 1000/);
  // 没设调用次数：就是正常每天的份额要几批（不乘倍数）：7 项每天 1 项 1 批；21 项每天 3 项 2 批；36 项每天 6 项 3 批；70 项每天 10 项 5 批
  assert.deepEqual([resolveBudget({}, 7).callsPerDay, resolveBudget({}, 21).callsPerDay, resolveBudget({}, 36).callsPerDay, resolveBudget({}, 70).callsPerDay, resolveBudget({}, 0).callsPerDay], [1, 2, 3, 5, 0]);
  assert.deepEqual([resolveBudget({ batchSize: 3 }, 36).callsPerDay, resolveBudget({ callsPerDay: 0 }, 36).paused, resolveBudget({ callsPerDay: 0 }, 36).callsPerDay], [2, true, 0], '写了 0 是暂停，不回退默认值');
});

test('批次失败（用量上限、没跑成）：这几项不算尝试，记下原因，停下来；下一次照样排在前面重试；连着失败两次以上的排在别的到期项目后面', async t => {
  const dir = temp(t), list = ids(7);                         // 每天 1 项
  let failing = true;
  const { calls, runBatch } = fakeRunner(dir, { fail: () => (failing ? { code: 4, last: { usageLimited: true, status: 'failed', agentCalls: 1 } } : null) });
  const plan = planOf(list);
  let r = await runWeekly({ plan, logDir: dir, engine: 'codex', now: at('2026-12-01'), budget: { batchSize: 1 }, runBatch });
  assert.deepEqual([r.code, r.progress.status], [4, 'usage-limit']);
  const first = calls[0][0];
  let s = read(dir);
  assert.deepEqual([s.items[first].lastAttempt, s.items[first].failure.why, s.items[first].failure.n, s.items[first].failure.global], ['', 'usage-limit', 0, true], '用量上限是全局的：不算这一项的错');
  assert.equal(s.today.calls, 1, '没跑成的那次调用也算进今天的次数');
  // 第二天：先重试它
  r = await runWeekly({ plan, logDir: dir, engine: 'codex', now: at('2026-12-02'), budget: { batchSize: 1 }, runBatch });
  assert.equal(calls[1][0], first);
  assert.equal(read(dir).items[first].failure.n, 0, '不会因为用量上限被当成连着失败排到后面');
  // 连着失败两次以上：到期的时候排在别的到期项目后面，不挡住别人
  const stuck = migrate(null, 'codex', '2026-12-01');
  syncItems(stuck, planOf(['card-x', 'card-y']), '2026-12-01');
  stuck.items['card-x'].failure = { at: '2026-12-06', why: 'paused', n: 3 };
  assert.deepEqual(planToday(stuck, '2026-12-08').picked, ['card-y', 'card-x']);
  // 好了以后：做完，失败记录清掉
  failing = false;
  r = await runWeekly({ plan, logDir: dir, engine: 'codex', now: at('2026-12-03'), budget: { batchSize: 1 }, runBatch });
  s = read(dir);
  assert.equal(s.items[first].lastAttempt, '2026-12-03');
  assert.equal(s.items[first].failure, null);
});

test('逾期的原因照实写：期间没运行（Mac 没开）、用量上限、预算到了；不悄悄拉长周期、不显示成已更新', () => {
  const s = migrate(null, 'codex', '2026-12-01');
  syncItems(s, planOf(['card-off', 'card-quota', 'card-budget', 'card-fresh']), '2026-12-01');
  Object.assign(s.items['card-budget'], { lastAttempt: '2026-11-25' });         // 12 月 2 日到期；2、3 日唤醒过，都是预算到了
  Object.assign(s.items['card-quota'], { lastAttempt: '2026-11-26', failure: { at: '2026-12-03', why: 'usage-limit', n: 0, global: true } });   // 12 月 3 日到期，那天用量到了
  Object.assign(s.items['card-off'], { lastAttempt: '2026-11-28' });            // 12 月 5 日到期，4、5 日都没唤醒（Mac 没开）
  Object.assign(s.items['card-fresh'], { lastAttempt: '2026-12-05' });
  s.wakes = ['2026-11-30', '2026-12-02', '2026-12-03'];
  s.days = [{ date: '2026-12-02', stopped: 'budget', batches: [] }, { date: '2026-12-03', stopped: 'budget', batches: [] }];
  assert.deepEqual(overdueOf(s, '2026-12-04').map(x => [x.id, x.days, x.whys]), [['card-budget', 2, ['budget']], ['card-quota', 1, ['usage-limit', 'budget']]], '到期以后每天都唤醒过：照停下的原因');
  const od = overdueOf(s, '2026-12-06');
  assert.deepEqual(od.map(x => [x.id, x.days, x.whys]), [['card-budget', 4, ['not-run', 'budget']], ['card-quota', 3, ['usage-limit', 'not-run', 'budget']], ['card-off', 1, ['not-run']]],
    '后来几天没唤醒的也写出来（不被前面的预算盖掉），这一项自己的失败排在最前');
  assert.deepEqual(coverageOf(s, '2026-12-06'), { total: 4, fresh: 1, overdue: 3, never: 0, verified: 0 });
  // status 那几行：逾期几天、为什么；用量写的是 CLI 报告的，不是剩余额度
  startDay(s, '2026-12-06');
  Object.assign(s.today, { calls: 2, usage: { calls: 2, reported: 1, total: 22046, input: null, cachedInput: null, output: null } });
  const lines = scheduleLines({ ...s, pending: [], reason: '', plan: { quota: 1, picked: 1, batchSize: 2, callsPerDay: 3, tokensPerDay: null }, coverage: coverageOf(s, '2026-12-06'), overdue: od }, '2026-12-06').join('\n');
  assert.match(lines, /逾期：最久 4 天；原因：期间后台任务没有运行（Mac 没开、休眠或没登录）（3 项）；到了自己设的每日预算（调用次数或用量）（2 项）；助手的用量到了上限（1 项）/);
  assert.match(lines, /CLI 报告的 tokens 合计 22,046（CLI 只报了合计，分不出输入、缓存、输出）；有 1 次没报告用量，合计偏少。这是 CLI 报告的用量，不是套餐剩下多少，也不是费用/);
  assert.match(lines, /尝试过不等于核实了/);
  // 后台状态按今天：今天排到的做完了才是 done
  assert.equal(launchStatus({ loaded: true, runs: 2, lastExit: 3, weekly: { version: 2, today: { date: '2026-12-06' }, finished: true, status: 'partial' }, day: '2026-12-06' }).kind, 'done');
  assert.equal(launchStatus({ loaded: true, runs: 2, lastExit: 3, weekly: { version: 2, today: { date: '2026-12-05' }, finished: true }, day: '2026-12-06' }).kind, 'pending', '昨天做完的不算今天');
  // 停止信号：排班器存好「暂停」的进度再以 130 / 143 退出，是跑起来了、还没做完，不是启动失败；被强行杀掉的（137）照旧算启动失败
  for (const lastExit of [130, 143]) assert.equal(launchStatus({ loaded: true, runs: 2, lastExit, weekly: { version: 2, today: { date: '2026-12-06' }, finished: false, status: 'paused' }, day: '2026-12-06' }).kind, 'pending', String(lastExit));
  assert.equal(launchStatus({ loaded: true, runs: 2, lastExit: 137, weekly: { version: 2, today: { date: '2026-12-06' }, finished: false }, day: '2026-12-06' }).kind, 'failed');
});

test('打不开的网址：这一轮（7 天内）不再让助手打开，过了这一轮照样重试（不永久拉黑）；读到了清掉；403、登录页、空正文都算没读到；网址认不出的不记', () => {
  const fetched = fetchedOf({ fetched: [{ url: 'https://a.example/terms', ok: false, why: '403' }, { url: 'https://b.example/', ok: false, why: 'login' },
    { url: 'https://c.example/', ok: false, why: 'weird' }, { url: 'https://d.example/', ok: true }, { url: 'javascript:alert(1)', ok: false }, { url: 'https://e.example/', ok: 'yes' }] });
  assert.deepEqual(fetched.map(f => [f.url, f.ok, f.why]), [['https://a.example/terms', false, '403'], ['https://b.example/', false, 'login'], ['https://c.example/', false, 'error'], ['https://d.example/', true, ''], ['https://e.example/', false, 'error']]);
  let cache = updateUrlCache(null, fetched, '2026-12-01', 'run-1');
  const urls = ['https://a.example/terms', 'https://b.example/', 'https://d.example/', 'https://zz.example/'];
  assert.deepEqual(recentFailures(cache, urls, '2026-12-03').map(f => f.url), ['https://a.example/terms', 'https://b.example/']);
  assert.deepEqual(recentFailures(cache, urls, '2026-12-07').length, 2, '第 6 天还在这一轮里');
  assert.deepEqual(recentFailures(cache, urls, '2026-12-08'), [], '第 7 天：下一轮，照样重试');
  cache = updateUrlCache(cache, [{ url: 'https://a.example/terms', ok: false, why: 'empty' }], '2026-12-08', 'run-2');
  assert.deepEqual([cache.urls['https://a.example/terms'].fails, cache.urls['https://a.example/terms'].why], [2, 'empty']);
  cache = updateUrlCache(cache, [{ url: 'https://a.example/terms', ok: true, why: '' }], '2026-12-09', 'run-3');
  assert.deepEqual(recentFailures(cache, urls, '2026-12-09').map(f => f.url), [], '读到了：清掉（b 已经过了这一轮）');
  assert.equal(updateUrlCache(cache, [], '2027-02-01', 'run-4').urls['https://b.example/'], undefined, '30 天没再试的删掉');
});

test('这一批的简报：只有这几项（名字、资料在哪个文件、出处、最近的核对、没确认的、核对清单的日子、这一轮打不开的网址），不带别的项目', () => {
  const cat = { cards: [{ id: 'card-a', name: { en: 'Card A' }, sources: ['https://a.example/card'], pending: [{ on: 'benefit:x' }] }, { id: 'card-b', name: { en: 'Card B' }, sources: ['https://b.example/'] }],
    programs: { pts: { name: { en: 'Points' }, sources: [] } }, issuers: {}, deposits: [] };
  const files = { 'cards-a.js': "  { id: 'card-a', issuer: 'x' }", 'cards-b.js': "  { id: 'card-b' }" };
  assert.equal(dataFileOf('card-a', files), 'src/data/cards-a.js');
  assert.equal(dataFileOf('program:pts', files), 'src/data/programs.js');
  const text = batchBrief({ ids: ['card-a', 'program:pts'], cat, checks: { 'card-a': { at: '2026-12-01', ok: '', result: 'partial', open: [{ what: 'coverage', why: 'partial' }] } },
    shared: {}, coverage: { 'card:card-a': { at: '2026-12-01' } }, failures: [{ url: 'https://a.example/card', why: '403', at: '2026-12-02', fails: 1 }], files, day: '2026-12-05' });
  assert.match(text, /## card-a：Card A\n- 资料：src\/data\/cards-a\.js\n- 出处：https:\/\/a\.example\/card/);
  assert.match(text, /最近一次核对：2026-12-01 partial；最近完整成功 没有/);
  assert.match(text, /没确认的：coverage（partial）/);
  assert.match(text, /资料里写着的待确认：benefit:x/);
  assert.match(text, /核对清单：2026-12-01 写的（这一轮要重新对照才能写 ok）/);
  assert.match(text, /这一轮已经打不开（本轮不要再打开，找别的官方入口）：https:\/\/a\.example\/card（403，2026-12-02）/);
  assert.match(text, /## program:pts：Points\n- 资料：src\/data\/programs\.js\n- 出处：（还没有，核对时找官方出处）/);
  assert.doesNotMatch(text, /card-b|Card B/, '别的项目不进简报');
});

test('一项自己总失败（超时、漏项）：单独成批，不连累同批的；当天接着做别的批次，连着两批没成才停；七天里别的项目照样都尝试到', async t => {
  const dir = temp(t), list = ids(14);
  // card-03 每次都让它那一批漏项（执行器照样提交，退出码 8；结果不完整、不被接受）
  const { calls, runBatch } = fakeRunner(dir, { fail: batch => (batch.includes('card-03') ? { code: 8, last: { engine: 'codex', status: 'incomplete', expectedIds: batch, resultsComplete: false, testsPassed: true, missing: ['card-03'], commit: 'x', agentCalls: 1 } } : null) });
  /** @type {Record<string, string[]>} */
  const tried = Object.fromEntries(list.map(id => [id, []]));
  for (let d = 0; d < 28; d++) {
    const day = addDays('2026-12-01', d), before = calls.length;
    await runWeekly({ plan: planOf(list), logDir: dir, engine: 'codex', now: at(day), budget: { batchSize: 2, callsPerDay: 20 }, runBatch });
    const s = read(dir);
    for (const id of list) if (s.items[id].lastAttempt === day && !tried[id].includes(day)) tried[id].push(day);
    void before;
  }
  const s = read(dir);
  assert.ok(s.items['card-03'].failure.n >= 2, '真正出问题的那一项记成连着失败');
  for (const id of list.filter(x => x !== 'card-03')) {
    assert.ok(tried[id].length >= 3, `${id} 照样尝试到（${tried[id].join(',')}）`);
    const days = ['2026-12-01', ...tried[id]];
    for (let i = 2; i < days.length; i++) assert.ok(diffDays(days[i], days[i - 1]) <= CYCLE_DAYS, `${id} 两次之间不超过 7 天：${days[i - 1]} → ${days[i]}`);
    assert.equal(s.items[id].failure, null, `${id} 没有被记上失败`);
  }
  assert.ok(calls.some(b => b.length === 1 && b[0] === 'card-03'), '失败过的单独成批');
  // 同一次唤醒里：一批没成，接着做下一批；连着两批都没成就停
  const dir2 = temp(t);
  const f2 = fakeRunner(dir2, { fail: (batch, n) => (n <= 2 ? { code: 7, last: { engine: 'codex', status: 'timeout', agentCalls: 1 } } : null) });
  const r = await runWeekly({ plan: planOf(ids(21)), logDir: dir2, engine: 'codex', now: at('2026-12-01'), budget: { batchSize: 1, callsPerDay: 20 }, runBatch: f2.runBatch });
  assert.equal(f2.calls.length, 2, '连着两批超时：停下');
  assert.deepEqual([r.progress.status, r.progress.today.stopped], ['paused', 'timeout']);
  const dir3 = temp(t);
  const f3 = fakeRunner(dir3, { fail: (batch, n) => (n === 1 ? { code: 7, last: { engine: 'codex', status: 'timeout', agentCalls: 1 } } : null) });
  const r3 = await runWeekly({ plan: planOf(ids(21)), logDir: dir3, engine: 'codex', now: at('2026-12-01'), budget: { batchSize: 1, callsPerDay: 20 }, runBatch: f3.runBatch });
  assert.equal(f3.calls.length, 3, '一批超时：接着做今天剩下的 2 项');
  assert.deepEqual([r3.progress.status, r3.progress.pending, r3.code], ['paused', [f3.calls[0][0]], 7], '超时的那一项留到下一次唤醒，其余照常做完；退出码照没跑成的那一批');
});

test('只认提交了的核对记录：checks.js 有没提交的改动（测试没过留下的）就不采信，不把没提交的结果算成尝试过', async t => {
  const { withRecent } = await import('../tools/benefits-weekly.mjs');
  const { CHECKS } = await import('../src/data/checks.js');
  const id = Object.keys(CHECKS)[0];
  assert.ok(withRecent({ ids: [id] }, true).recent[id], '提交了的：用资料库的核对记录');
  const off = withRecent({ ids: [id] }, false);
  assert.deepEqual([off.recent, off.recentIgnored], [{}, true], '有没提交的改动：一条都不用');
  const s = migrate(null, 'codex', '2026-12-05');
  syncItems(s, planOf(['card-x']), '2026-12-05');
  s.items['card-x'].failure = { at: '2026-12-05', why: 'paused', n: 1 };
  // 采信了（提交了的记录）：尝试过；不采信（plan.recent 是空的）：照旧没尝试、失败记录留着
  syncItems(s, planOf(['card-x'], {}), '2026-12-06');
  assert.deepEqual([s.items['card-x'].lastAttempt, s.items['card-x'].failure.why], ['', 'paused']);
});

test('status 的覆盖、逾期照今天现算（Mac 几天没开也看得出来）；没设预算时碰到的是默认上限，分开说；今天没有到期的不说「都核实了」', async t => {
  const dir = temp(t), list = ids(14);
  const { runBatch } = fakeRunner(dir);
  for (let d = 1; d <= 7; d++) await runWeekly({ plan: planOf(list), logDir: dir, engine: 'codex', now: at(`2026-12-0${d}`), budget: { batchSize: 2 }, runBatch });
  // 之后五天 Mac 没开：存着的进度没变，status 照今天算
  const lines = scheduleLines(read(dir), '2026-12-13').join('\n');
  assert.match(lines, /逾期 \d+ 项/);
  assert.match(lines, /期间后台任务没有运行（Mac 没开、休眠或没登录）/);
  assert.match(lines, /今天的计划：今天还没运行（最近一次 2026-12-07）/);
  // 没设预算、积了很多到期的：碰到默认的调用上限
  const dir2 = temp(t);
  const f2 = fakeRunner(dir2);
  const recent = Object.fromEntries(ids(30).map(id => [id, { at: '2026-11-20', ok: '', result: 'partial' }]));
  const r = await runWeekly({ plan: planOf(ids(30), recent), logDir: dir2, engine: 'codex', now: at('2026-12-01'), runBatch: f2.runBatch });
  assert.equal(r.progress.today.stopped, 'budget-default');
  assert.match(r.progress.reason, /没设预算：按每天正常份额要的批数/);
  assert.equal(f2.calls.length, 3, '30 项每天 5 项、每批 2 项 → 默认 3 次；30 项都逾期了也不会自动多调用');
  const od = overdueOf(read(dir2), '2026-12-02');
  assert.ok(od.some(x => x.whys.includes('budget-default')), '逾期的原因写默认上限，不说「自己设的预算」');
  // 今天没有到期的：状态 idle，后台状态不说「都核实了」（最近一次都是 partial）
  const dir3 = temp(t);
  const f3 = fakeRunner(dir3);
  const fresh = Object.fromEntries(ids(3).map(id => [id, { at: '2026-11-30', ok: '', result: 'partial' }]));
  const idle = await runWeekly({ plan: planOf(ids(3), fresh), logDir: dir3, engine: 'codex', now: at('2026-12-01'), runBatch: f3.runBatch });
  assert.deepEqual([idle.progress.status, idle.progress.gaps, f3.calls.length], ['idle', 3, 0]);
  const ls = launchStatus({ loaded: true, runs: 1, lastExit: 0, weekly: read(dir3), day: '2026-12-01' });
  assert.deepEqual([ls.kind, ls.idle, ls.gaps, ls.gapCount], ['done', true, true, 3]);
});

test('默认调用上限 = 正常每天份额要的批数（36 项、每批 2 项 → 每天 3 次）：补账、失败重试都从这 3 次里出，不自动扩大；不够的留着待处理和逾期，status 照实说', async t => {
  const list = ids(36);
  // 36 项都逾期（上次 11 月 20 日）：今天要补做的远超份额
  const recent = Object.fromEntries(list.map(id => [id, { at: '2026-11-20', ok: '', result: 'partial' }]));
  const dir = temp(t);
  let n = 0;
  const { calls, runBatch } = fakeRunner(dir, { fail: () => (++n === 1 ? { code: 7, last: { engine: 'codex', status: 'timeout', agentCalls: 1 } } : null) });
  const r = await runWeekly({ plan: planOf(list, recent), logDir: dir, engine: 'codex', now: at('2026-12-01'), runBatch });
  assert.equal(r.progress.plan.callsPerDay, 3);
  assert.equal(calls.length, 3, '第一批超时、后面单独重试也一样：一天最多 3 次');
  assert.deepEqual([r.progress.status, r.progress.today.stopped, r.progress.finished], ['budget', 'budget-default', false], '没做完：不当成完成');
  assert.equal(r.progress.plan.picked, 36);
  assert.equal(r.progress.plan.catchUp, 36, '补账 36 项（排的时候都已经逾期）');
  assert.equal(r.progress.pending.length, 36 - 4, '做了 2 批（4 项），超时那一批的 2 项也留着');
  assert.deepEqual([r.progress.plan.callsUsed, r.progress.plan.callsLeft], [3, 0]);
  assert.match(r.progress.plan.todayNote, /今天排了 36 项（其中补账 36 项），剩下的 32 项大约要 16 次调用，今天只剩 0 次：约 32 项留到之后，会逾期，照实记着/);
  assert.equal(r.progress.coverage.overdue, 32, '没做的照样是逾期');
  const lines = scheduleLines(read(dir), '2026-12-01').join('\n');
  assert.match(lines, /今天的计划：排了 36 项（正常每天 6 项；其中补账 36 项，是排的时候已经逾期的），已核对 4 项，剩 32 项/);
  assert.match(lines, /今天的调用额度：每天最多 3 次（没设预算：按每天正常份额要的批数（每天 6 项、每批 2 项）），已用 3 次，还剩 0 次；剩下的 32 项大约要 16 次。补账、失败重试也从这里面出，不会自动多调用/);
  assert.match(lines, /今天不够：/);
  assert.match(lines, /逾期：最久 4 天；原因：.*到了默认的每日调用上限（没设预算：按每天正常份额要的批数）/);
  // 第二天：照样每天 3 次，不因为积了补账就多调用
  const before = calls.length;
  const r2 = await runWeekly({ plan: planOf(list, recent), logDir: dir, engine: 'codex', now: at('2026-12-02'), runBatch });
  assert.equal(calls.length - before, 3);
  assert.equal(r2.progress.plan.callsPerDay, 3);
});

test('预算文件：不存在用默认的；在、却读不出来、不是 JSON、字段不对（包括拼错的字段名）：今天一次都不调用模型、明说哪里不对，不悄悄放宽；callsPerDay: 0 是暂停', async t => {
  const data = temp(t);
  const file = path.join(data, BUDGET_FILE);
  assert.deepEqual(readBudget(data, {}), { state: 'default', file, cfg: {}, errors: [] }, '没有预算文件：默认');
  const cases = [
    ['{ "callsPerDay": 3,', /不是有效的 JSON/],
    ['[]', /内容要是一个 JSON 对象/],
    ['{ "callPerDay": 10 }', /认不出的字段「callPerDay」/],
    ['{ "callsPerDay": -1 }', /callsPerDay 要是不小于 0 的整数/],
    ['{ "callsPerDay": "3" }', /callsPerDay 要是不小于 0 的整数/],
    ['{ "callsPerDay": 2.5 }', /callsPerDay 要是不小于 0 的整数/],
    ['{ "batchSize": 0 }', /batchSize 要是 1 到 20 的整数/],
    ['{ "tokensPerDay": 0 }', /tokensPerDay 要是正整数，或者 null/],
    ['{ "usageDetail": "yes" }', /usageDetail 要是 true 或 false/],
  ];
  for (const [text, re] of cases) {
    fs.writeFileSync(file, text);
    const b = readBudget(data, {});
    assert.equal(b.state, 'invalid', text);
    assert.match(b.errors.join('；'), re, text);
  }
  fs.rmSync(file);
  fs.mkdirSync(file);                                         // 同名的是个文件夹：读不了
  assert.deepEqual([readBudget(data, {}).state, /读不了/.test(readBudget(data, {}).errors[0])], ['invalid', true]);
  fs.rmSync(file, { recursive: true });
  assert.deepEqual(readBudget(data, { BILLFOLD_BUDGET: path.join(data, 'no-such.json') }).errors, ['BILLFOLD_BUDGET 指定的文件不存在'], '明确指定了却不在：不当成没有');
  fs.writeFileSync(file, '{ "batchSize": 3, "callsPerDay": 4, "tokensPerDay": null, "usageDetail": false }');
  assert.deepEqual(readBudget(data, {}).cfg, { batchSize: 3, callsPerDay: 4, tokensPerDay: null, usageDetail: false });

  // 无效：一次都不调用，排到的留着，status 说清楚
  fs.writeFileSync(file, '{ "callPerDay": 10 }');
  const dir = temp(t);
  const { calls, runBatch } = fakeRunner(dir);
  const r = await runWeekly({ plan: planOf(ids(14)), logDir: dir, engine: 'codex', now: at('2026-12-01'), budget: readBudget(data, {}), runBatch });
  assert.deepEqual([calls.length, r.code, r.progress.status, r.progress.today.stopped, r.progress.finished], [0, 4, 'budget-invalid', 'budget-invalid', false]);
  assert.equal(r.progress.pending.length, 2, '排到的照样留着');
  assert.match(r.progress.reason, /预算文件 .*benefits-budget\.json 有问题：认不出的字段「callPerDay」.*今天不调用模型/);
  let lines = scheduleLines(read(dir), '2026-12-01', readBudget(data, {})).join('\n');
  assert.match(lines, /预算文件有问题（.*）：认不出的字段「callPerDay」/);
  assert.match(lines, /现在的预算文件有问题.*改好以前每天都不调用模型（不换成默认的）/);
  // 改好了：status 说下一次按它
  fs.writeFileSync(file, '{ "callsPerDay": 1 }');
  lines = scheduleLines(read(dir), '2026-12-01', readBudget(data, {})).join('\n');
  assert.match(lines, /现在的预算文件检查通过：下一次唤醒按它/);
  // 直接给的设置写得不对也一样
  const r2 = await runWeekly({ plan: planOf(ids(14)), logDir: temp(t), engine: 'codex', now: at('2026-12-01'), budget: { callsPerDay: -2 }, runBatch });
  assert.equal(r2.progress.status, 'budget-invalid');
  assert.equal(calls.length, 0);

  // 暂停：callsPerDay: 0，不回退默认值；排到的留着、会逾期，原因写暂停
  fs.writeFileSync(file, '{ "callsPerDay": 0 }');
  const dir3 = temp(t);
  const recent = Object.fromEntries(ids(14).map(id => [id, { at: '2026-11-20', ok: '', result: 'partial' }]));
  const r3 = await runWeekly({ plan: planOf(ids(14), recent), logDir: dir3, engine: 'codex', now: at('2026-12-01'), budget: readBudget(data, {}), runBatch });
  assert.deepEqual([calls.length, r3.progress.status, r3.progress.plan.callsPerDay, r3.progress.plan.paused], [0, 'budget-paused', 0, true]);
  assert.match(r3.progress.plan.conflict, /预算设成暂停（callsPerDay: 0）：七天覆盖 14 项每天要调用 1 次，暂停期间所有项目都会逾期/);
  assert.match(r3.progress.plan.todayNote, /预算设成暂停：今天排到的 14 项都不做，会逾期/);
  assert.ok(overdueOf(read(dir3), '2026-12-02').every(x => x.whys.includes('budget-paused')));
  lines = scheduleLines(read(dir3), '2026-12-01').join('\n');
  assert.match(lines, /今天的调用额度：每天最多 0 次（预算设成暂停（callsPerDay: 0）），已用 0 次，还剩 0 次/);
  assert.match(lines, /预算设成暂停（callsPerDay: 0），没有调用模型（14 项）/);
});
