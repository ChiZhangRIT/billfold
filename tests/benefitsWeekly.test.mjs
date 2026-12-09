import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { heldPlan, readHeldPlan, weekOf, nextProgress, acceptedBatch, runWeekly, WEEKLY_FILE } from '../tools/benefits-weekly.mjs';
import { canInstall, install, plistFor } from '../tools/benefits-install.mjs';

const now = new Date(2026, 11, 8, 10);
const cat = { cards: [{ id: 'card-a', issuer: 'bank-a', program: 'points-a' }, { id: 'card-b', issuer: 'bank-a', program: 'points-a' }],
  programs: { 'points-a': {} }, issuers: { 'bank-a': {} }, deposits: [{ id: 'deposit-a' }] };
const file = { data: { cards: { a: { product: 'card-a' }, b: { product: 'card-b' }, old: { product: 'old', status: 'closed' }, deleted: { product: 'bad', deleted: true } },
  accounts: { a: { product: 'deposit-a' }, b: { product: 'deposit-a' }, unknown: {} } } };
const plan = { cards: ['card-a', 'card-b'], shared: ['program:points-a'], ids: ['card-a', 'card-b', 'program:points-a'], unlinked: 0 };
function temp(t) { const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'billfold-weekly-')); t.after(() => fs.rmSync(dir, { recursive: true, force: true })); return dir; }
function result(ids, run = 'synthetic-run') { return { engine: 'codex', status: 'partial', expectedIds: ids, resultsComplete: true, testsPassed: true, missing: [], run, commit: 'synthetic-commit' }; }

test('持有范围：排除关闭及删除记录；卡和账户去重，共用规则只一次，不把其他私人字段带进计划', () => {
  const h = heldPlan({ state: file }, cat);
  assert.deepEqual(h.cards, ['card-a', 'card-b']);
  assert.deepEqual(new Set(h.shared), new Set(['issuer:bank-a', 'program:points-a', 'deposit:deposit-a']));
  assert.equal(h.unlinked, 1);
  assert.throws(() => heldPlan({ data: { cards: { a: { product: 'unknown' } } } }, cat), /无法识别/);
  assert.throws(() => heldPlan({}, cat), /数据结构/);
  assert.equal(JSON.stringify(h).includes('closed'), false);
});

test('没有备份时拒绝持有范围，绝不回退到全库；每轮日期用本地星期一', t => {
  const dir = temp(t);
  assert.throws(() => readHeldPlan(dir, dir), /找不到/);
  assert.equal(weekOf(now), '2026-12-07');
  assert.equal(weekOf(new Date(2026, 11, 13)), '2026-12-07');
  assert.equal(weekOf(new Date(2026, 11, 14)), '2026-12-14');
});

test('断点与范围变动：保留已尝试项目、移除已关闭项目、新产品进入队列；跨周未完成不丢进度', () => {
  const previous = { version: 1, engine: 'codex', week: '2026-11-30', attempted: ['card-a', 'closed-card'], finished: false, batches: [] };
  const p = nextProgress(previous, plan, now, 'codex');
  assert.deepEqual(p.attempted, ['card-a']);
  assert.deepEqual(p.pending, ['card-b', 'program:points-a']);
  assert.equal(p.week, '2026-11-30');
  assert.deepEqual(nextProgress({ ...previous, finished: true }, plan, now, 'codex').attempted, []);
  assert.deepEqual(nextProgress(previous, plan, now, 'claude').attempted, []);
});

test('单批凭证拒绝旧结果、漏项、跳过测试、未提交、错误引擎和范围；failed 有完整结果也只算尝试', () => {
  const ids = ['card-a']; const r = result(ids);
  assert.equal(acceptedBatch(r, 'previous', ids, 'codex'), true);
  for (const bad of [{ ...r, run: 'previous' }, { ...r, missing: ids }, { ...r, testsSkipped: true }, { ...r, commit: '' }, { ...r, testsPassed: false }, { ...r, expectedIds: ['other'] }]) {
    assert.equal(acceptedBatch(bad, 'previous', ids, 'codex'), false);
  }
  assert.equal(acceptedBatch(r, 'previous', ids, 'claude'), false);
  assert.equal(acceptedBatch({ ...r, status: 'failed' }, 'previous', ids, 'codex'), true);
});

test('本周已经手动核对过的不再重复查，但 partial 保持 partial；上周记录和未来日期不复用', () => {
  const p = { ...plan, recent: { 'card-a': { at: '2026-12-07', result: 'partial' }, 'card-b': { at: '2026-12-06', result: 'ok' }, 'program:points-a': { at: '2026-12-09', result: 'ok' } } };
  assert.deepEqual(nextProgress(null, p, now, 'codex').attempted, ['card-a']);
  const all = { ...plan, recent: Object.fromEntries(plan.ids.map(id => [id, { at: '2026-12-08', result: 'partial' }])) };
  assert.equal(nextProgress(null, all, now, 'codex').status, 'partial');
  assert.equal(nextProgress(null, all, now, 'codex').finished, true);
});

test('分批续跑和已完成本周零调用；新周再核对，不把 partial 记成成功', async t => {
  const dir = temp(t); const calls = [];
  const runBatch = async ids => { calls.push(ids); fs.writeFileSync(path.join(dir, 'billfold-benefits-last.json'), JSON.stringify(result(ids, 'run-' + calls.length))); return 3; };
  const options = { plan, logDir: dir, engine: 'codex', now, maxBatches: 1, batchSize: 2, runBatch };
  const first = await runWeekly(options);
  assert.equal(first.progress.pending.length, 1);
  const second = await runWeekly(options);
  assert.equal(second.progress.finished, true);
  assert.equal(second.progress.status, 'partial');
  await runWeekly(options);
  assert.equal(calls.length, 2);
  assert.deepEqual(calls.flat(), plan.ids);
  assert.equal(fs.statSync(path.join(dir, WEEKLY_FILE)).mode & 0o777, 0o600);
  await runWeekly({ ...options, now: new Date(2026, 11, 14, 10) });
  assert.equal(calls.length, 3);
});

test('用量上限立即停止剩余批次，保留完成项；下次只补剩余；脏工作区不推进', async t => {
  const dir = temp(t); let calls = 0;
  const options = { plan, logDir: dir, engine: 'codex', now, batchSize: 1, maxBatches: 3, runBatch: async ids => {
    calls++;
    fs.writeFileSync(path.join(dir, 'billfold-benefits-last.json'), JSON.stringify(calls === 2 ? { run: 'quota-run', usageLimited: true } : result(ids, 'run-' + calls)));
    return calls === 2 ? 4 : 3;
  } };
  const stopped = await runWeekly(options);
  assert.equal(calls, 2);
  assert.equal(stopped.progress.status, 'usage-limit');
  assert.deepEqual(stopped.progress.attempted, ['card-a']);
  const dirty = await runWeekly({ ...options, runBatch: async () => 6 });
  assert.equal(dirty.code, 6);
  assert.deepEqual(dirty.progress.attempted, ['card-a']);
  const finished = await runWeekly(options);
  assert.equal(finished.progress.finished, true);
  assert.deepEqual(finished.progress.attempted, plan.ids);
});

test('持有任务允许真实单批结果作为启动证明，不声称网站全可读；漏项、过期、跳过测试不准装', () => {
  const last = { engine: 'codex', at: now.toISOString(), scope: 'subset', expected: 1, shared: 0, complete: false, status: 'partial', missing: [], run: 'synthetic', commit: 'abc', economy: true, unreadHosts: ['blocked.example'] };
  const options = { scope: 'held', engine: 'codex', requiredHosts: ['new.example'] };
  assert.equal(canInstall(last, now, options).ok, true);
  assert.match(canInstall(last, now, options).why, /尚未证明/);
  assert.equal(canInstall(last, now).ok, false);
  for (const bad of [{ ...last, missing: ['missing'] }, { ...last, testsSkipped: true }, { ...last, testsPassed: false }, { ...last, status: 'failed' }, { ...last, engine: 'claude' }, { ...last, at: '2020-01-01' }, { ...last, commit: '' }]) assert.equal(canInstall(bad, now, options).ok, false);
});

test('安装持有任务：固定范围和私人备份位置，每日续跑；只写临时 plist、用假 launchctl 验加载', t => {
  const dir = temp(t);
  const template = fs.readFileSync(new URL('../tools/com.billfold.benefits.plist', import.meta.url), 'utf8');
  const xml = plistFor(template, '/tmp/synthetic-repo', { scope: 'held', bin: '/tmp/codex', dataDir: '/tmp/private & synthetic' });
  assert.match(xml, /BILLFOLD_SCOPE<\/key>\s*<string>held/);
  assert.match(xml, /private &amp; synthetic/);
  assert.doesNotMatch(xml, /Weekday|__[A-Z_]+__/);
  const last = { engine: 'codex', at: now.toISOString(), scope: 'subset', expected: 1, status: 'partial', missing: [], run: 'synthetic', commit: 'abc' };
  const plist = path.join(dir, 'task.plist');
  const r = install({ last, now, template, root: '/tmp/synthetic-repo', plist, domain: 'gui/123', engine: 'codex', bin: '/tmp/codex', scope: 'held', launchctl: (...args) => ({ status: 0, stdout: args[0] === 'print' ? 'state = waiting' : '' }) });
  assert.equal(r.code, 0);
  assert.match(r.msg, /每天 9:23/);
  assert.match(fs.readFileSync(plist, 'utf8'), /<string>held<\/string>/);
});
