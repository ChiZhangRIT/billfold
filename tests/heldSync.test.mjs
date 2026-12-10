// 后台任务取同步仓库远端最新的持有范围（tools/held-sync.mjs、benefits-weekly.mjs 的 weeklyOnce）：
// 远端更新了、工作区没更新也读到最新的；工作区有没提交的修改照样不动；取不到、超时就不调用模型、不拿旧文件顶替；
// 上游分支照仓库的设置（不写死 main）；后台 Git 不等交互式登录。全用临时仓库和编的数据，不联网、不碰真实的私人数据
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { latestSync, gitEnv, SYNC_FILE } from '../tools/held-sync.mjs';
import { weeklyOnce, readHeldPlan, WEEKLY_FILE, HELD_FILE } from '../tools/benefits-weekly.mjs';
import { heldFromSnapshot } from '../tools/benefits-run.mjs';

const GIT_ID = { GIT_AUTHOR_NAME: 'Test', GIT_AUTHOR_EMAIL: 'test@example.invalid', GIT_COMMITTER_NAME: 'Test', GIT_COMMITTER_EMAIL: 'test@example.invalid' };
const cat = { cards: [{ id: 'card-a', issuer: 'bank-a', program: 'points-a' }, { id: 'card-b', issuer: 'bank-a', program: 'points-a' }],
  programs: { 'points-a': {} }, issuers: { 'bank-a': {} }, deposits: [{ id: 'deposit-a' }] };
// 编的同步文件：带上尾号、笔记这类私人字段，检查它们不会跑进快照、进度和记录
const state = (cards, accounts = {}) => ({ app: 'billfold', v: 2, state: { data: { cards, accounts } } });
const SECRET = { ending: 'PRIV-END-SYN', notes: 'SYNTHETIC-PRIVATE-NOTE' };
const V1 = state({ c1: { product: 'card-a', status: 'active', ...SECRET }, c2: { product: '', status: 'active', ...SECRET } }, { a1: { product: '', status: 'open', ...SECRET } });

function git(cwd, ...args) { return execFileSync('git', args, { cwd, encoding: 'utf8', env: { ...process.env, ...GIT_ID, GIT_TERMINAL_PROMPT: '0' } }).trim(); }
/** 临时的远端（裸仓库，默认分支叫 sync，另有一个内容不同的 main）、App 写同步文件用的克隆、用户的工作区克隆 */
function repos(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'billfold-held-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const remote = path.join(root, 'remote.git'), app = path.join(root, 'app'), work = path.join(root, 'work');
  git(root, 'init', '-q', '--bare', '-b', 'sync', remote);
  git(root, 'clone', '-q', remote, app);
  git(app, 'checkout', '-q', '-b', 'sync');
  const write = (data, msg) => { fs.writeFileSync(path.join(app, SYNC_FILE), JSON.stringify(data)); git(app, 'add', SYNC_FILE); git(app, 'commit', '-q', '-m', msg); git(app, 'push', '-q', 'origin', 'sync'); };
  write(V1, 'v1');
  // main 上是另一份（不该读它）：上游是 sync 的话不能写死 main
  git(app, 'checkout', '-q', '-b', 'main');
  fs.writeFileSync(path.join(app, SYNC_FILE), JSON.stringify(state({ x: { product: 'card-b', status: 'active' } })));
  git(app, 'commit', '-q', '-am', 'main'); git(app, 'push', '-q', 'origin', 'main'); git(app, 'checkout', '-q', 'sync');
  git(root, 'clone', '-q', '-b', 'sync', remote, work);
  return { root, remote, app, work, write };
}
const snapshot = dir => ({ head: git(dir, 'rev-parse', 'HEAD'), status: git(dir, 'status', '--porcelain'), file: fs.readFileSync(path.join(dir, SYNC_FILE), 'utf8') });
const logDirOf = t => { const d = fs.mkdtempSync(path.join(os.tmpdir(), 'billfold-held-log-')); t.after(() => fs.rmSync(d, { recursive: true, force: true })); return d; };
const lastResult = (dir, ids, run) => fs.writeFileSync(path.join(dir, 'billfold-benefits-last.json'), JSON.stringify({ engine: 'codex', status: 'partial', expectedIds: ids, resultsComplete: true, testsPassed: true, missing: [], run, commit: 'synthetic' }));

test('远端更新了、工作区没 pull：读到远端最新的那一份；按配置的上游（sync，不是 main）；工作区、HEAD、git status 一点不变', t => {
  const r = repos(t);
  r.write(state({ c1: { product: 'card-a', status: 'active', ...SECRET }, c3: { product: 'card-b', status: 'active' } }), 'v2：新关联 card-b');
  const before = snapshot(r.work);
  const got = latestSync({ dir: r.work });
  assert.equal(got.ok, true);
  assert.equal(got.upstream, 'origin/sync');
  assert.deepEqual(Object.values(got.data.state.data.cards).map(c => c.product).sort(), ['card-a', 'card-b'], '远端最新的，不是工作区的 v1、也不是 main 上的');
  assert.deepEqual(snapshot(r.work), before, '不 checkout、不 merge：工作区和本地分支都不动');
  assert.equal(git(r.work, 'rev-parse', 'origin/sync'), git(r.app, 'rev-parse', 'sync'), '只更新远端跟踪分支');
  // 不联网的读法（安装检查用）：只读本机已经取下来的上游
  const offline = latestSync({ dir: r.work, fetch: false });
  assert.equal(offline.sha, got.sha);
});

test('工作区有没提交的修改和没跟踪的文件：照样读远端最新的，修改和文件原样留着（不覆盖、不合并、不清理）', t => {
  const r = repos(t);
  fs.writeFileSync(path.join(r.work, SYNC_FILE), JSON.stringify(state({ mine: { product: 'card-b', status: 'active' } })));
  fs.writeFileSync(path.join(r.work, 'association-review.private.md'), '编的私人报告');
  r.write(state({ c1: { product: 'card-a', status: 'active' } }), 'v2');
  const before = snapshot(r.work);
  const got = latestSync({ dir: r.work });
  assert.deepEqual(Object.values(got.data.state.data.cards).map(c => c.product), ['card-a']);
  assert.deepEqual(snapshot(r.work), before);
  assert.equal(fs.readFileSync(path.join(r.work, 'association-review.private.md'), 'utf8'), '编的私人报告');
});

test('关联新增、关闭：后台这一次的范围跟着远端变（关掉的卡不再排队，新连的存款产品进队列）；交给单批执行器的快照只有产品 id', async t => {
  const r = repos(t), logDir = logDirOf(t);
  const calls = [];
  const runBatch = async (ids, heldFile) => { calls.push({ ids, snap: heldFromSnapshot(heldFile) }); lastResult(logDir, ids, 'run-' + calls.length); return 3; };
  const now = new Date(2026, 11, 8, 10);
  const first = await weeklyOnce({ dataDir: r.work, logDir, engine: 'codex', runBatch, now, cat, budget: { batchSize: 1, callsPerDay: 1 } });
  assert.deepEqual(calls.map(c => c.ids), [['card-a']]);
  assert.equal(first.progress.heldFetch.ok, true);
  // App 那边：card-a 关掉，账户连上 deposit-a
  r.write(state({ c1: { product: 'card-a', status: 'closed', ...SECRET } }, { a1: { product: 'deposit-a', status: 'open', ...SECRET } }), 'v2');
  await weeklyOnce({ dataDir: r.work, logDir, engine: 'codex', runBatch, now, cat, budget: { batchSize: 1, callsPerDay: 2 } });
  assert.deepEqual(calls.slice(1).map(c => c.ids), [['deposit:deposit-a']], '关掉的卡不再核对；新关联的进队列');
  assert.deepEqual(calls[1].snap, { held: [], heldShared: ['deposit:deposit-a'] });
  const files = [WEEKLY_FILE, HELD_FILE].map(f => fs.readFileSync(path.join(logDir, f), 'utf8')).join('\n');
  assert.doesNotMatch(files, /SYNTHETIC|PRIV-END|"notes"|"ending"/, '快照、进度里没有私人字段');
  assert.equal(fs.statSync(path.join(logDir, HELD_FILE)).mode & 0o777, 0o600);
  assert.deepEqual(snapshot(r.work).file, JSON.stringify(V1), '工作区还是旧的：没替用户 pull');
});

test('取远端失败：记下「未取得最新持有范围」，这一次不调用模型、排班不变（旧进度迁过来，尝试过的日子不动），不拿工作区的旧文件顶替', async t => {
  const r = repos(t), logDir = logDirOf(t);
  const previous = { version: 1, engine: 'codex', week: '2026-12-07', attempted: ['card-a'], pending: ['issuer:bank-a'], finished: false, status: 'pending',
    batches: [{ ids: ['card-a'], run: '20261207-1-abc', status: 'partial', commit: 'x' }] };
  fs.writeFileSync(path.join(logDir, WEEKLY_FILE), JSON.stringify(previous));
  git(r.work, 'remote', 'set-url', 'origin', path.join(r.root, 'gone.git'));
  let called = 0;
  const out = await weeklyOnce({ dataDir: r.work, logDir, engine: 'codex', runBatch: async () => { called++; return 0; }, now: new Date(2026, 11, 8, 10), cat });
  assert.equal(called, 0, '不调用模型');
  assert.equal(out.code, 4);
  assert.deepEqual([out.progress.heldFetch.ok, out.progress.heldFetch.why], [false, 'fetch-failed']);
  assert.match(out.progress.reason, /^未取得最新持有范围：/);
  assert.deepEqual(Object.keys(out.progress.items).sort(), ['card-a', 'issuer:bank-a'], '排班里的项目照旧');
  assert.deepEqual([out.progress.items['card-a'].lastAttempt, out.progress.items['issuer:bank-a'].lastAttempt], ['2026-12-07', ''], '尝试过的日子不动，没做的还是没做');
  assert.deepEqual([out.progress.status, out.progress.today.stopped], ['no-held', 'no-held'], '逾期的原因能看出是没取到持有范围');
  assert.match(fs.readFileSync(path.join(logDir, 'billfold-benefits.log'), 'utf8'), /status=no-latest-held exit=4 未取得最新持有范围/);
  assert.doesNotMatch(fs.readFileSync(path.join(logDir, 'billfold-benefits.log'), 'utf8'), /gone\.git|remote\.git/, '记录里不写远端地址');
  assert.equal(fs.existsSync(path.join(logDir, HELD_FILE)), false, '没有快照：单批执行器也不会拿到旧的');
});

test('取远端卡住：总时限到了就停（不无限等），算取不到；没有上游、不是仓库也都明说', t => {
  const r = repos(t);
  // 假的 git：fetch 时一直不返回（像在等登录），别的照常交给真的 git
  const fake = path.join(r.root, 'slow-git');
  fs.writeFileSync(fake, '#!/bin/sh\nfor a in "$@"; do [ "$a" = fetch ] && exec sleep 30; done\nexec git "$@"\n', { mode: 0o755 });
  const start = Date.now();
  const got = latestSync({ dir: r.work, gitBin: fake, timeoutMs: 1500 });
  assert.deepEqual(got, { ok: false, why: 'timeout' });
  assert.ok(Date.now() - start < 10_000, '时限到了就停');
  git(r.work, 'checkout', '-q', '-b', 'local-only');
  assert.deepEqual(latestSync({ dir: r.work }), { ok: false, why: 'no-upstream' }, '当前分支没有上游');
  const plain = fs.mkdtempSync(path.join(os.tmpdir(), 'billfold-plain-'));
  t.after(() => fs.rmSync(plain, { recursive: true, force: true }));
  assert.deepEqual(latestSync({ dir: plain }), { ok: false, why: 'not-repo' });
});

test('后台 Git 不等交互式登录：关掉终端提示和 askpass，ssh 批处理模式（自己设了 ssh 命令的不改）；fetch 只更新配置的那一个上游分支、不写 FETCH_HEAD', t => {
  const r = repos(t);
  const record = path.join(r.root, 'fetch-env.txt');
  const fake = path.join(r.root, 'record-git');
  fs.writeFileSync(fake, `#!/bin/sh\nfor a in "$@"; do if [ "$a" = fetch ]; then { echo "PROMPT=$GIT_TERMINAL_PROMPT"; echo "ASKPASS=$GIT_ASKPASS"; echo "SSH=$GIT_SSH_COMMAND"; echo "ARGS=$*"; } > "${record}"; fi; done\nexec git "$@"\n`, { mode: 0o755 });
  assert.equal(latestSync({ dir: r.work, gitBin: fake, env: { ...process.env, GIT_SSH_COMMAND: '' } }).ok, true);
  const seen = fs.readFileSync(record, 'utf8');
  assert.match(seen, /PROMPT=0/);
  assert.match(seen, /ASKPASS=\/usr\/bin\/false/);
  assert.match(seen, /SSH=ssh -o BatchMode=yes/);
  assert.match(seen, /--no-write-fetch-head origin \+refs\/heads\/sync:refs\/remotes\/origin\/sync/);
  assert.equal(gitEnv({ GIT_SSH_COMMAND: 'ssh -i synthetic-key' }).GIT_SSH_COMMAND, 'ssh -i synthetic-key');
  assert.equal(gitEnv({}, true).GIT_SSH_COMMAND, undefined, '仓库设了 core.sshCommand：不覆盖');
});

test('安装检查不联网：读同步仓库本机已取下的上游（不 fetch）；不是仓库时退回目录里的备份文件；单批执行器读不出快照就不用', t => {
  const r = repos(t);
  r.write(state({ c1: { product: 'card-b', status: 'active' } }), 'v2：还没取下来');
  // readHeldPlan 用真的资料库：只看它读的是哪一份（编的 id 不在资料库里会报错，说明读到了远端的那一份）
  assert.throws(() => readHeldPlan(r.root, r.work), /无法识别/, '本机已取下的上游是 v1（card-a 也是编的）');
  assert.equal(git(r.work, 'rev-parse', 'origin/sync'), git(r.work, 'rev-parse', 'HEAD'), '检查没有 fetch');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'billfold-plain-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  assert.throws(() => readHeldPlan(dir, dir), /找不到/);
  assert.equal(heldFromSnapshot(path.join(dir, 'nope.json')), null);
});
