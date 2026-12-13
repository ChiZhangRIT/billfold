// 独立工作区用临时 Git 仓库和假的核查结果验证；不联网、不启动助手、不读私人数据或操作 launchd。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync, spawn } from 'node:child_process';
import { runWorkspace, WORKSPACES_FILE, workspaceLines } from '../tools/benefits-workspace.mjs';
import { runWeekly, WEEKLY_FILE } from '../tools/benefits-weekly.mjs';

const ident = { GIT_AUTHOR_NAME: 'Example', GIT_AUTHOR_EMAIL: 'example@example.com', GIT_COMMITTER_NAME: 'Example', GIT_COMMITTER_EMAIL: 'example@example.com' };
// 后台跑全套测试时带着 BILLFOLD_DATA、BILLFOLD_ENGINE 这些设置：这里一律去掉，测试结果不随调用者的环境变
const cleanEnv = () => Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith('BILLFOLD_')));
const git = (root, ...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8', env: { ...process.env, ...ident } }).trim();
function setup(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'billfold-workspace-test-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const source = path.join(root, 'source'), logDir = path.join(root, 'logs');
  fs.mkdirSync(path.join(source, 'src/data'), { recursive: true });
  fs.mkdirSync(path.join(source, 'tools'));
  fs.mkdirSync(logDir);
  fs.writeFileSync(path.join(source, 'src/data/example.js'), 'export const example = 0;\n');
  fs.writeFileSync(path.join(source, 'tools/benefits-weekly.mjs'), '// synthetic weekly entry\n');
  fs.writeFileSync(path.join(source, 'README.md'), 'Example project\n');
  git(source, 'init', '-q', '-b', 'main');
  git(source, 'config', 'user.name', 'Example'); git(source, 'config', 'user.email', 'example@example.com');
  git(source, 'add', '.'); git(source, 'commit', '-qm', 'synthetic-base');
  return { root, source, logDir, env: cleanEnv(), base: git(source, 'rev-parse', 'HEAD') };
}
let serial = 0;
function verified(workspace, logDir, value, { skip = false, file = 'src/data/example.js' } = {}) {
  fs.writeFileSync(path.join(workspace, file), `export const example = ${value};\n`);
  git(workspace, 'add', file); git(workspace, 'commit', '-qm', 'synthetic-verified-' + ++serial);
  const head = git(workspace, 'rev-parse', 'HEAD');
  fs.writeFileSync(path.join(logDir, 'billfold-benefits-last.json'), JSON.stringify({ run: 'synthetic-' + serial,
    engine: 'codex', status: 'partial', expectedIds: ['example'], testsPassed: !skip, testsSkipped: skip, resultsComplete: true, missing: [], commit: head, agentCalls: 1 }));
  return head;
}
const contents = (root, file = 'src/data/example.js') => fs.readFileSync(path.join(root, file), 'utf8');
// 会动手（写文件、提交）的占位入口先确认自己是后台子进程、当前目录是副本：万一被别的进程 import（当前目录是真实仓库）就先停下，什么都不写
const childOnly = "if(!process.env.BILLFOLD_LOG_DIR||!process.cwd().includes('billfold-benefits-workspaces'))throw Error('synthetic entry ran outside the scheduled child');\n";
const index = logDir => JSON.parse(fs.readFileSync(path.join(logDir, WORKSPACES_FILE), 'utf8'));

test('开发目录有已暂存、未暂存及未跟踪修改仍核查已提交 main，原文件、索引及 HEAD 一字不动', async t => {
  const o = setup(t);
  fs.writeFileSync(path.join(o.source, 'src/data/example.js'), 'staged example\n'); git(o.source, 'add', 'src/data/example.js');
  fs.writeFileSync(path.join(o.source, 'README.md'), 'unfinished development\n');
  fs.writeFileSync(path.join(o.source, 'untracked-example.txt'), 'untracked synthetic content');
  const before = git(o.source, 'status', '--porcelain');
  let calls = 0;
  const r = await runWorkspace({ ...o, env: { ...o.env, EXAMPLE_ENV: 'kept' }, execute: async (w, env) => {
    calls++;
    assert.equal(contents(w), 'export const example = 0;\n');
    assert.equal(fs.existsSync(path.join(w, 'untracked-example.txt')), false);
    assert.equal(env.EXAMPLE_ENV, 'kept');
    assert.equal(env.BILLFOLD_DATA, path.join(o.root, 'billfold-data'));
    verified(w, o.logDir, 1); return 0;
  } });
  assert.equal(calls, 1); assert.equal(r.code, 3);
  assert.equal(r.job.state, 'pending'); assert.equal(r.job.validated, true);
  assert.equal(git(o.source, 'status', '--porcelain'), before);
  assert.equal(git(o.source, 'show', ':src/data/example.js'), 'staged example');
  assert.equal(contents(o.source), 'staged example\n');
  assert.equal(git(o.source, 'rev-parse', 'HEAD'), o.base);
  assert.match(workspaceLines(index(o.logDir), o.source).join('\n'), /待处理工作区：1/);
  assert.equal(fs.statSync(path.join(o.logDir, WORKSPACES_FILE)).mode & 0o777, 0o600);
});

test('原目录仍干净且未移动时，只快进已通过完整验证的本地成果，不 push', async t => {
  const o = setup(t);
  const r = await runWorkspace({ ...o, execute: async w => { verified(w, o.logDir, 1); return 3; } });
  assert.equal(r.job.state, 'integrated'); assert.equal(r.code, 3);
  assert.equal(git(o.source, 'rev-parse', 'HEAD'), r.job.head);
  assert.equal(contents(o.source), 'export const example = 1;\n');
  assert.equal(git(o.source, 'status', '--porcelain'), '');
});

test('核查时开发者又提交：成果保留，不移动新提交或覆盖文件', async t => {
  const o = setup(t); let development;
  const r = await runWorkspace({ ...o, execute: async w => {
    verified(w, o.logDir, 1);
    fs.writeFileSync(path.join(o.source, 'README.md'), 'new development\n');
    git(o.source, 'add', 'README.md'); git(o.source, 'commit', '-qm', 'synthetic-development');
    development = git(o.source, 'rev-parse', 'HEAD'); return 0;
  } });
  assert.equal(r.job.state, 'pending'); assert.match(r.job.reason, /新提交/);
  assert.equal(git(o.source, 'rev-parse', 'HEAD'), development);
  assert.equal(contents(o.source), 'export const example = 0;\n');
});

test('在其他开发分支时仍按已提交 main 核查，分支及工作区不被切换', async t => {
  const o = setup(t); git(o.source, 'checkout', '-qb', 'example-feature');
  fs.writeFileSync(path.join(o.source, 'README.md'), 'feature draft\n');
  const r = await runWorkspace({ ...o, execute: async w => {
    assert.equal(git(w, 'branch', '--show-current'), 'main');
    assert.equal(contents(w, 'README.md'), 'Example project\n');
    verified(w, o.logDir, 1); return 0;
  } });
  assert.equal(r.job.state, 'pending'); assert.match(r.job.reason, /不在 main/);
  assert.equal(git(o.source, 'branch', '--show-current'), 'example-feature');
  assert.equal(contents(o.source, 'README.md'), 'feature draft\n');
});

test('跳过测试、范围外文件、超时或取消产生的提交不会合入开发目录，也不冒充已验证', async t => {
  for (const variant of [{ skip: true, code: 0 }, { file: 'tools/benefits-weekly.mjs', code: 0 }, { code: 7 }, { code: 143 }]) {
    const o = setup(t);
    const r = await runWorkspace({ ...o, execute: async w => { verified(w, o.logDir, 1, variant); return variant.code; } });
    assert.equal(r.job.state, 'pending'); assert.equal(r.job.validated, false);
    assert.equal(git(o.source, 'rev-parse', 'HEAD'), o.base);
  }
});

test('待合并成果在后续唤醒先带入；开发完成后一次合入全部成果，不丢前批、不改开发提交', async t => {
  const o = setup(t);
  fs.writeFileSync(path.join(o.source, 'README.md'), 'development draft\n');
  const first = await runWorkspace({ ...o, execute: async w => { verified(w, o.logDir, 1); return 0; } });
  const second = await runWorkspace({ ...o, execute: async w => {
    assert.equal(contents(w), 'export const example = 1;\n');
    verified(w, o.logDir, 2); return 0;
  } });
  assert.equal(first.job.state, 'pending'); assert.equal(second.job.state, 'pending');
  git(o.source, 'add', 'README.md'); git(o.source, 'commit', '-qm', 'synthetic-developer-finished');
  const development = git(o.source, 'rev-parse', 'HEAD');
  let verifications = 0;
  const third = await runWorkspace({ ...o, verify: async () => { verifications++; return true; }, execute: async w => {
    assert.equal(contents(w), 'export const example = 2;\n');
    assert.equal(contents(w, 'README.md'), 'development draft\n'); return 0;
  } });
  assert.equal(third.job.state, 'integrated');
  assert.equal(verifications, 1, '组合了新开发提交时，即使没有新模型调用也须验证合并后的版本');
  assert.ok(index(o.logDir).jobs.every(j => j.state === 'integrated'));
  assert.equal(git(o.source, 'merge-base', '--is-ancestor', development, 'HEAD'), '');
  assert.equal(contents(o.source), 'export const example = 2;\n');
});

test('待合并数据与开发者的新数据冲突：保留两边，不启动助手、不重查一遍', async t => {
  const o = setup(t);
  fs.writeFileSync(path.join(o.source, 'README.md'), 'draft\n');
  const first = await runWorkspace({ ...o, execute: async w => { verified(w, o.logDir, 1); return 0; } });
  fs.writeFileSync(path.join(o.source, 'src/data/example.js'), 'export const example = 99;\n');
  git(o.source, 'add', '.'); git(o.source, 'commit', '-qm', 'synthetic-conflict');
  const head = git(o.source, 'rev-parse', 'HEAD'); let calls = 0;
  const next = await runWorkspace({ ...o, execute: async () => { calls++; return 0; } });
  assert.equal(next.code, 4); assert.match(next.reason, /有冲突/); assert.equal(calls, 0);
  assert.equal(contents(o.source), 'export const example = 99;\n');
  assert.equal(git(o.source, 'rev-parse', 'HEAD'), head);
  assert.equal(contents(first.job.workspace), 'export const example = 1;\n');
  assert.equal(index(o.logDir).jobs[0].state, 'pending');
  // 一直没人处理：每天照样停下、零调用，可副本不每天多一份（只留待合并的那份和最近一次的现场）；排班进度写着停在哪
  for (let n = 0; n < 3; n++) assert.equal((await runWorkspace({ ...o, execute: async () => { calls++; return 0; } })).code, 4);
  assert.equal(calls, 0);
  const runs = fs.readdirSync(path.dirname(path.dirname(first.job.workspace))).filter(n => n.startsWith('run-'));
  assert.equal(runs.length, 2, runs.join(','));
  assert.ok(fs.existsSync(first.job.workspace), '待合并的那份留着');
  assert.equal(JSON.parse(fs.readFileSync(path.join(o.logDir, WEEKLY_FILE), 'utf8')).today.stopped, 'workspace');
});

test('与新开发提交合并后组合验证失败：不拿两边原来各自通过冒充合并通过', async t => {
  const o = setup(t);
  fs.writeFileSync(path.join(o.source, 'README.md'), 'new interface\n');
  await runWorkspace({ ...o, execute: async w => { verified(w, o.logDir, 1); return 0; } });
  git(o.source, 'add', '.'); git(o.source, 'commit', '-qm', 'synthetic-interface');
  const head = git(o.source, 'rev-parse', 'HEAD'); let checks = 0, calls = 0;
  const r = await runWorkspace({ ...o, execute: async () => { calls++; return 0; }, verify: async () => { checks++; return false; } });
  // 组合版本在启动助手之前先全测：没通过就不调用模型（不白花调用、不把无关的项目记成失败），记 failed（须审阅），此前那一份照旧待合并
  assert.equal(checks, 1); assert.equal(calls, 0, '组合版本没通过：不启动助手');
  assert.equal(r.code, 4, '没完成的不报 0');
  assert.equal(r.job.validated, false); assert.equal(r.job.state, 'failed'); assert.match(r.job.reason, /没通过完整测试/);
  const w = JSON.parse(fs.readFileSync(path.join(o.logDir, WEEKLY_FILE), 'utf8'));
  assert.deepEqual([w.status, w.today.stopped], ['workspace', 'workspace'], '排班进度照实记下停在哪（逾期原因不误报成后台没运行）');
  assert.equal(index(o.logDir).jobs[0].state, 'pending');
  assert.equal(git(o.source, 'rev-parse', 'HEAD'), head);
  assert.equal(contents(o.source), 'export const example = 0;\n');
});

test('此前成果已经人工合入 main：只读识别，不继续显示待合并或重复生成提交', async t => {
  const o = setup(t);
  fs.writeFileSync(path.join(o.source, 'README.md'), 'draft\n');
  const first = await runWorkspace({ ...o, execute: async w => { verified(w, o.logDir, 1); return 0; } });
  fs.writeFileSync(path.join(o.source, 'README.md'), 'Example project\n');
  git(o.source, 'fetch', '-q', first.job.workspace, first.job.head);
  git(o.source, 'merge', '-q', '--ff-only', first.job.head);
  const head = git(o.source, 'rev-parse', 'HEAD');
  const r = await runWorkspace({ ...o, execute: async () => 0 });
  assert.equal(r.job.state, 'unchanged');
  assert.equal(index(o.logDir).jobs[0].state, 'integrated');
  assert.equal(git(o.source, 'rev-parse', 'HEAD'), head);
});

test('索引损坏不覆盖原文件、不启动助手；同一原仓库的并发任务由锁拦住', async t => {
  const o = setup(t); const file = path.join(o.logDir, WORKSPACES_FILE);
  fs.writeFileSync(file, '{broken'); let calls = 0;
  const bad = await runWorkspace({ ...o, execute: async () => { calls++; return 0; } });
  assert.equal(bad.code, 4); assert.equal(calls, 0); assert.equal(fs.readFileSync(file, 'utf8'), '{broken');
  fs.rmSync(file);
  await runWorkspace({ ...o, execute: async () => {
    const nested = await runWorkspace({ ...o, execute: async () => { calls++; return 0; } });
    assert.equal(nested.code, 5); return 0;
  } });
  assert.equal(calls, 0);
});

test('更换独立副本仍共用当天进度和调用预算：已做项目不重查，调用数不清零', async t => {
  const o = setup(t);
  fs.writeFileSync(path.join(o.source, 'README.md'), 'draft\n');
  const plan = { cards: ['example-a', 'example-b'], shared: [], ids: ['example-a', 'example-b'], unlinked: 0 };
  let calls = 0;
  const execute = async (workspace, env) => {
    const r = await runWeekly({ plan, logDir: env.BILLFOLD_LOG_DIR, engine: 'codex', now: new Date(2026, 11, 12, 10),
      budget: { batchSize: 1, callsPerDay: 1 }, runBatch: async ids => {
        const head = verified(workspace, env.BILLFOLD_LOG_DIR, ++calls);
        fs.writeFileSync(path.join(env.BILLFOLD_LOG_DIR, 'billfold-benefits-last.json'), JSON.stringify({ run: 'synthetic-budget-' + serial,
          engine: 'codex', status: 'partial', expectedIds: ids, resultsComplete: true, testsPassed: true, missing: [], commit: head, agentCalls: 1 }));
        return 3;
      } });
    return r.code;
  };
  await runWorkspace({ ...o, execute });
  const first = JSON.parse(fs.readFileSync(path.join(o.logDir, WEEKLY_FILE), 'utf8'));
  await runWorkspace({ ...o, execute });
  const second = JSON.parse(fs.readFileSync(path.join(o.logDir, WEEKLY_FILE), 'utf8'));
  assert.equal(calls, 1);
  assert.equal(first.today.calls, 1); assert.equal(second.today.calls, 1);
  assert.deepEqual(second.today.done, first.today.done);
});

test('默认入口真的启动独立副本的排班进程，读取已提交脚本；开发目录未提交内容不进入子进程', async t => {
  const o = setup(t);
  const script = `import fs from 'node:fs'; import path from 'node:path'; import {execFileSync} from 'node:child_process';
${childOnly}const git=(...args)=>execFileSync('git',args,{encoding:'utf8'}).trim();
fs.writeFileSync('src/data/example.js','export const example = 5;\\n');
git('add','src/data/example.js');git('commit','-qm','synthetic-worker');
fs.writeFileSync(path.join(process.env.BILLFOLD_LOG_DIR,'billfold-benefits-last.json'),JSON.stringify({run:'synthetic-worker-'+process.pid,engine:'codex',status:'partial',expectedIds:['example'],testsPassed:true,resultsComplete:true,missing:[],commit:git('rev-parse','HEAD')}));
process.exitCode=3;`;
  fs.writeFileSync(path.join(o.source, 'tools/benefits-weekly.mjs'), script);
  git(o.source, 'add', '.'); git(o.source, 'commit', '-qm', 'synthetic-worker-entry');
  fs.writeFileSync(path.join(o.source, 'tools/benefits-weekly.mjs'), 'throw Error("uncommitted draft must not execute");');
  const r = await runWorkspace(o);
  assert.equal(r.code, 3); assert.equal(r.job.validated, true); assert.equal(r.job.state, 'pending');
  assert.equal(contents(r.job.workspace), 'export const example = 5;\n');
  assert.equal(contents(o.source), 'export const example = 0;\n');
});

test('默认子进程收到停止信号，不悬挂、不开始其他批次、不把中断写成已完成', async t => {
  const o = setup(t);
  fs.writeFileSync(path.join(o.source, 'tools/benefits-weekly.mjs'), `import fs from 'node:fs';import path from 'node:path';
${childOnly}const logs=process.env.BILLFOLD_LOG_DIR;
process.on('SIGTERM',()=>{fs.writeFileSync(path.join(logs,'synthetic-stopped'),'stopped');process.exit(143);});
fs.writeFileSync(path.join(logs,'synthetic-started'),'started');setInterval(()=>{},1000);`);
  git(o.source, 'add', '.'); git(o.source, 'commit', '-qm', 'synthetic-long-worker');
  const controller = path.join(o.root, 'controller.mjs');
  fs.writeFileSync(controller, `import {runWorkspace} from ${JSON.stringify(new URL('../tools/benefits-workspace.mjs', import.meta.url).href)};const r=await runWorkspace(${JSON.stringify({source:o.source,logDir:o.logDir})});process.exitCode=r.code;`);
  const p = spawn(process.execPath, [controller], { stdio: 'ignore' });
  const closed = new Promise(resolve => p.on('close', resolve));
  t.after(() => { if (p.exitCode == null) p.kill('SIGKILL'); });
  for (let n = 0; n < 200 && !fs.existsSync(path.join(o.logDir, 'synthetic-started')); n++) await new Promise(r => setTimeout(r, 20));
  assert.ok(fs.existsSync(path.join(o.logDir, 'synthetic-started')));
  p.kill('SIGTERM');
  const code = await Promise.race([closed, new Promise(resolve => { const timer = setTimeout(() => resolve('timeout'), 4000); timer.unref(); })]);
  assert.equal(code, 143);
  assert.equal(fs.readFileSync(path.join(o.logDir, 'synthetic-stopped'), 'utf8'), 'stopped');
  assert.equal(index(o.logDir).jobs[0].state, 'failed');
  assert.equal(git(o.source, 'status', '--porcelain'), '');
});

// ---------- 复查补的（2026-12-12）----------
/** 像真实执行器那样提交：资料加上执行器自己写的 checks.js、核对记录 */
function realisticBatch(workspace, logDir, value, run) {
  fs.writeFileSync(path.join(workspace, 'src/data/example.js'), `export const example = ${value};\n`);
  fs.writeFileSync(path.join(workspace, 'src/data/checks.js'), `export const CHECKS = { example: ${value} };\n`);
  git(workspace, 'add', '-A'); git(workspace, 'commit', '-qm', 'synthetic-real-batch-' + run);
  return git(workspace, 'rev-parse', 'HEAD');
}

test('真实批次的提交带着执行器写的 src/data/checks.js：照样算已验证、开发目录干净时合入', async t => {
  const o = setup(t);
  const r = await runWorkspace({ ...o, execute: async w => {
    const head = realisticBatch(w, o.logDir, 1, 'checks');
    fs.writeFileSync(path.join(o.logDir, 'billfold-benefits-last.json'), JSON.stringify({ run: 'synthetic-checks', engine: 'codex', status: 'partial', expectedIds: ['example'],
      testsPassed: true, resultsComplete: true, missing: [], commit: head, agentCalls: 1 }));
    return 3;
  } });
  assert.equal(r.job.validated, true); assert.equal(r.job.state, 'integrated');
  assert.equal(contents(o.source, 'src/data/checks.js'), 'export const CHECKS = { example: 1 };\n');
});

test('同一次唤醒里前一批通过测试已提交、后一批用量到了（退出码 4）：前一批照样算已验证、合入；排班器没记着的提交不算', async t => {
  const o = setup(t);
  const weekly = (head, run) => fs.writeFileSync(path.join(o.logDir, WEEKLY_FILE), JSON.stringify({ today: { batches: [{ ids: ['example'], run, status: 'partial', commit: head }, { ids: ['example-b'], run: '', status: 'not-done', exit: 4 }] } }));
  const r = await runWorkspace({ ...o, execute: async w => { weekly(realisticBatch(w, o.logDir, 1, 'first'), 'synthetic-first'); return 4; } });
  assert.equal(r.job.validated, true); assert.equal(r.job.state, 'integrated');
  assert.equal(contents(o.source), 'export const example = 1;\n');
  // 排班器记着的那一批之后又多了一个提交（不是通过测试的那一批做的）：不算
  const o2 = setup(t);
  const r2 = await runWorkspace({ ...o2, execute: async w => {
    const head = realisticBatch(w, o2.logDir, 1, 'first');
    fs.writeFileSync(path.join(o2.logDir, WEEKLY_FILE), JSON.stringify({ today: { batches: [{ ids: ['example'], run: 'synthetic-only', status: 'partial', commit: head }] } }));
    realisticBatch(w, o2.logDir, 2, 'extra'); return 4;
  } });
  assert.equal(r2.job.validated, false); assert.equal(git(o2.source, 'rev-parse', 'HEAD'), o2.base);
});

test('待合并成果和新开发提交只在发布清单（版本号）上冲突：重新生成后组合全测，通过才合入；资料照两边的', async t => {
  const o = setup(t);
  fs.writeFileSync(path.join(o.source, 'release.json'), '{"version":"v1"}\n');
  git(o.source, 'add', '.'); git(o.source, 'commit', '-qm', 'synthetic-release-base');
  fs.writeFileSync(path.join(o.source, 'README.md'), 'draft\n');
  const first = await runWorkspace({ ...o, execute: async w => {
    // 像真实执行器那样把重新生成的发布清单一起提交：下一次带入时真的在 release.json 上冲突
    fs.writeFileSync(path.join(w, 'release.json'), '{"version":"v2-batch"}\n'); git(w, 'add', 'release.json');
    verified(w, o.logDir, 1); return 0;
  } });
  assert.equal(first.job.state, 'pending'); assert.equal(first.job.validated, true);
  assert.equal(git(first.job.workspace, 'show', 'HEAD:release.json'), '{"version":"v2-batch"}');
  fs.writeFileSync(path.join(o.source, 'release.json'), '{"version":"v2-dev"}\n');
  git(o.source, 'add', '.'); git(o.source, 'commit', '-qm', 'synthetic-developer-release');
  let checks = 0, calls = 0;
  const r = await runWorkspace({ ...o, execute: async () => { calls++; return 0; }, verify: async () => { checks++; return true; } });
  assert.equal(calls, 1, '只是版本号冲突：照常核查');
  assert.equal(checks, 1, '组合版本照样全测');
  assert.equal(r.job.state, 'integrated');
  assert.equal(contents(o.source), 'export const example = 1;\n');
  assert.equal(contents(o.source, 'release.json'), '{"version":"v2-dev"}\n', '发布清单取 main 的，组合验证时重新生成');
});

test('待合并副本的目录被删了：记成丢失，不挡住这一次核查；status 说明那几次的成果没有合入', async t => {
  const o = setup(t);
  fs.writeFileSync(path.join(o.source, 'README.md'), 'draft\n');
  const first = await runWorkspace({ ...o, execute: async w => { verified(w, o.logDir, 1); return 0; } });
  fs.rmSync(path.dirname(first.job.workspace), { recursive: true, force: true });
  let calls = 0;
  const r = await runWorkspace({ ...o, execute: async () => { calls++; return 0; } });
  assert.equal(calls, 1); assert.equal(r.code, 0);
  assert.equal(index(o.logDir).jobs[0].state, 'lost');
  assert.match(workspaceLines(index(o.logDir), o.source).join('\n'), /目录不在了/);
  assert.doesNotMatch(workspaceLines(index(o.logDir), o.source).join('\n'), /待处理工作区/);
});

test('上次中断、什么都没做出来的不一直算待处理；没验证的成果人工合入 main 以后认作已合入；结束了的副本目录清掉，待处理的留着', async t => {
  const o = setup(t);
  fs.writeFileSync(path.join(o.source, 'README.md'), 'draft\n');
  const empty = await runWorkspace({ ...o, execute: async () => 0 });
  const idx = index(o.logDir); idx.jobs[0].state = 'running'; fs.writeFileSync(path.join(o.logDir, WORKSPACES_FILE), JSON.stringify(idx));
  const skipped = await runWorkspace({ ...o, execute: async w => { verified(w, o.logDir, 1, { skip: true }); return 0; } });
  assert.equal(index(o.logDir).jobs[0].state, 'unchanged', '中断了、没有提交：没有东西可合');
  assert.equal(fs.existsSync(path.dirname(empty.job.workspace)), false, '结束了的副本清掉');
  assert.equal(skipped.job.state, 'pending'); assert.equal(skipped.job.validated, false);
  assert.ok(fs.existsSync(skipped.job.workspace), '待处理的留着');
  fs.writeFileSync(path.join(o.source, 'README.md'), 'Example project\n');
  git(o.source, 'fetch', '-q', skipped.job.workspace, skipped.job.head);
  git(o.source, 'merge', '-q', '--ff-only', skipped.job.head);
  await runWorkspace({ ...o, execute: async () => 0 });
  assert.ok(index(o.logDir).jobs.filter(j => j.workspace === skipped.job.workspace).every(j => j.state === 'integrated'));
  assert.doesNotMatch(workspaceLines(index(o.logDir), o.source).join('\n'), /待处理工作区/);
});

test('日志目录在符号链接下面（macOS 的 /tmp）：照样启动副本里的排班器，不会什么都不做却报「没有新提交」', async t => {
  const o = setup(t);
  const script = `import fs from 'node:fs'; import path from 'node:path'; import {execFileSync} from 'node:child_process';
${childOnly}const git=(...args)=>execFileSync('git',args,{encoding:'utf8'}).trim();
fs.writeFileSync('src/data/example.js','export const example = 7;\\n');
git('add','src/data/example.js');git('commit','-qm','synthetic-link-worker');
fs.writeFileSync(path.join(process.env.BILLFOLD_LOG_DIR,'billfold-benefits-last.json'),JSON.stringify({run:'synthetic-link-'+process.pid,engine:'codex',status:'partial',expectedIds:['example'],testsPassed:true,resultsComplete:true,missing:[],commit:git('rev-parse','HEAD')}));
process.exitCode=3;`;
  fs.writeFileSync(path.join(o.source, 'tools/benefits-weekly.mjs'), script);
  git(o.source, 'add', '.'); git(o.source, 'commit', '-qm', 'synthetic-link-entry');
  const link = path.join(o.root, 'logs-link');
  fs.symlinkSync(o.logDir, link);
  const r = await runWorkspace({ ...o, logDir: link });
  assert.equal(r.job.state, 'integrated');
  assert.equal(contents(o.source), 'export const example = 7;\n');
});

test('没验证的待处理成果（排班器没记着的提交、助手自己改的 checks.js）不带入下一次；下一次的成果合入时也不跟着进开发目录，留给人审阅', async t => {
  const o = setup(t);
  fs.writeFileSync(path.join(o.source, 'README.md'), 'draft\n');
  const first = await runWorkspace({ ...o, execute: async w => {
    verified(w, o.logDir, 1);
    fs.writeFileSync(path.join(w, 'src/data/checks.js'), 'export const CHECKS = { example: { result: "ok" } };\n');
    fs.writeFileSync(path.join(w, 'src/data/unrecorded.js'), 'export const unrecorded = 1;\n');
    git(w, 'add', '-A'); git(w, 'commit', '-qm', 'synthetic-unrecorded');
    return 4;
  } });
  assert.equal(first.job.state, 'pending'); assert.equal(first.job.validated, false);
  fs.writeFileSync(path.join(o.source, 'README.md'), 'Example project\n');
  const r = await runWorkspace({ ...o, execute: async w => {
    assert.equal(fs.existsSync(path.join(w, 'src/data/unrecorded.js')), false, '没验证的不带入');
    verified(w, o.logDir, 2); return 0;
  } });
  assert.equal(r.job.state, 'integrated');
  assert.equal(contents(o.source), 'export const example = 2;\n');
  assert.equal(fs.existsSync(path.join(o.source, 'src/data/unrecorded.js')), false);
  assert.equal(fs.existsSync(path.join(o.source, 'src/data/checks.js')), false);
  assert.equal(index(o.logDir).jobs.find(j => j.workspace === first.job.workspace).state, 'pending', '留给人审阅');
  assert.ok(fs.existsSync(first.job.workspace));
});

test('开发者用 reset 去掉 main 上的提交以后：基于旧起点的待合并成果不再带入，去掉的提交不会被写回开发目录', async t => {
  const o = setup(t);
  fs.writeFileSync(path.join(o.source, 'src/data/rejected.js'), 'export const rejected = 1;\n');
  git(o.source, 'add', '.'); git(o.source, 'commit', '-qm', 'synthetic-later-rejected');
  fs.writeFileSync(path.join(o.source, 'README.md'), 'draft\n');
  const first = await runWorkspace({ ...o, execute: async w => { verified(w, o.logDir, 1); return 0; } });
  assert.equal(first.job.validated, true); assert.equal(first.job.state, 'pending');
  git(o.source, 'reset', '-q', '--hard', o.base);
  let calls = 0;
  const r = await runWorkspace({ ...o, execute: async w => { calls++; assert.equal(fs.existsSync(path.join(w, 'src/data/rejected.js')), false); return 0; } });
  assert.equal(calls, 1); assert.equal(r.job.state, 'unchanged');
  assert.equal(fs.existsSync(path.join(o.source, 'src/data/rejected.js')), false);
  assert.equal(git(o.source, 'rev-parse', 'HEAD'), o.base);
  assert.equal(index(o.logDir).jobs[0].state, 'stale');
  assert.ok(fs.existsSync(first.job.workspace), '留着给人审阅');
  assert.match(workspaceLines(index(o.logDir), o.source).join('\n'), /不再自动带入/);
});

test('加载副本里的辅助函数不执行副本的入口脚本：占位入口只在后台子进程里跑过一次，没在调用它的进程里跑', async t => {
  const o = setup(t);
  const marks = path.join(o.root, 'entry-runs');
  fs.writeFileSync(path.join(o.source, 'tools/benefits-weekly.mjs'), `import fs from 'node:fs';\nfs.appendFileSync(${JSON.stringify(marks)}, process.pid + '\\n');\n`);
  git(o.source, 'add', '.'); git(o.source, 'commit', '-qm', 'synthetic-marking-entry');
  const r = await runWorkspace(o);
  const runs = fs.readFileSync(marks, 'utf8').split('\n').filter(Boolean);
  assert.equal(runs.length, 1);
  assert.notEqual(runs[0], String(process.pid));
  assert.equal(r.job.state, 'unchanged');
});

test('入口只用 Node 自带的模块：开发目录里没提交、写到一半的资料或脚本不会让定时核查在建副本之前就加载失败', () => {
  const src = fs.readFileSync(new URL('../tools/benefits-workspace.mjs', import.meta.url), 'utf8');
  const statics = [...src.matchAll(/^import\s[^;]*?from\s+'([^']+)'/gm)].map(m => m[1]);
  assert.ok(statics.length > 0);
  assert.deepEqual(statics.filter(s => !s.startsWith('node:')), []);
});

test('排班器收到停止信号：这一批之后不再开新的一批，被停下的那几项不算自己的失败', async t => {
  const o = setup(t);
  const plan = { cards: ['example-a', 'example-b', 'example-c'], shared: [], ids: ['example-a', 'example-b', 'example-c'], unlinked: 0 };
  let signal = '', batches = 0;
  const r = await runWeekly({ plan, logDir: o.logDir, engine: 'codex', now: new Date(2026, 11, 12, 10), budget: { batchSize: 1, callsPerDay: 5 },
    shouldStop: () => signal, runBatch: async () => { batches++; signal = 'SIGTERM'; return 143; } });
  assert.equal(batches, 1, '不再开第二批');
  assert.equal(r.code, 143);
  const w = JSON.parse(fs.readFileSync(path.join(o.logDir, WEEKLY_FILE), 'utf8'));
  const failures = Object.values(w.items).map(it => it.failure).filter(Boolean);
  assert.ok(failures.length && failures.every(f => f.global === true && f.n === 0), '是人让它停的：不排到后面');
  assert.equal(w.status, 'paused');
});
