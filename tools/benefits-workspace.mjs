// 定时核对在已提交 main 的独立副本里运行；开发中的修改不带给助手，也不挡住研究。
// 只在原目录仍为同一提交、main 且干净时快进；否则保留本地成果，下一次先带入待合并的提交，组合起来的版本全测过才合入。
// 入口自己只用 Node 自带的模块：执行器、排班器、资料都从副本（已提交的 main）里加载——开发目录里写到一半的资料、脚本不会让定时核查在隔离之前就崩溃。
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const WORKSPACES_FILE = 'billfold-benefits-workspaces.json';
/** prepare-release 生成的发布清单：两边各升一版就会冲突，重新生成即可（组合版本照样全测），不是资料冲突 */
const GENERATED = ['release.json', 'sw.js', 'src/version.js'];
/** 执行器自己写的核对结果：助手不许碰（changedOutside 管着），可执行器测过以后一定把它一起提交 */
const EXECUTOR_FILES = ['src/data/checks.js'];
/** 索引里留多少条已经结束的记录（待处理的全留） */
const KEEP_JOBS = 60;
const FINISHED = new Set(['integrated', 'unchanged', 'failed', 'lost', 'carried']);

const read = file => { try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return null; } };
const readPid = file => { try { return fs.readFileSync(file, 'utf8'); } catch { return ''; } };
const git = (cwd, args) => spawnSync('git', args, { cwd, encoding: 'utf8', timeout: 60_000, maxBuffer: 8 * 1024 * 1024, env: { ...process.env, GIT_TERMINAL_PROMPT: '0' } });
const out = r => String(r.stdout || '').trim();
const sha = x => /^[a-f0-9]{40,64}$/.test(String(x || ''));
const alive = pid => { try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; } };
/** 测试、组合验证用的环境：去掉后台的 BILLFOLD_* 设置，和开发者本机跑测试一样（测试不该随后台的数据目录、助手选择变） */
const cleanEnv = env => Object.fromEntries(Object.entries(env).filter(([k]) => !k.startsWith('BILLFOLD_')));

// ---------- 锁：和 benefits-run.mjs 的 lockPath / acquireLock 同一个目录、同一套规则（手动单批和定时核查要互相拦住），这里不从开发目录加载执行器 ----------
export const lockPath = (root, tmp) => path.join(tmp, `billfold-benefits-${createHash('sha256').update(path.resolve(root)).digest('hex').slice(0, 12)}.lock`);
function acquireLock(dir, pid) {
  for (let i = 0; i < 2; i++) {
    try {
      fs.mkdirSync(dir);
      fs.writeFileSync(path.join(dir, 'pid'), String(pid));
      return true;
    } catch (e) {
      if (e.code !== 'EEXIST') throw e;
      const holder = Number(readPid(path.join(dir, 'pid'))) || 0;
      if (holder && alive(holder)) return false;
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }
  return false;
}
const releaseLock = dir => fs.rmSync(dir, { recursive: true, force: true });

function save(file, data) {
  const temp = file + '.tmp';
  fs.writeFileSync(temp, JSON.stringify(data, null, 2) + '\n', { mode: 0o600 });
  fs.renameSync(temp, file);
}
function requireGit(cwd, args, message) {
  const r = git(cwd, args);
  if (r.status !== 0) throw Error(message);
  return out(r);
}
function safeWorkspace(dir, parent) {
  try { return fs.realpathSync(dir).startsWith(fs.realpathSync(parent) + path.sep) && !fs.lstatSync(dir).isSymbolicLink(); } catch { return false; }
}
const isAncestor = (cwd, a, b) => sha(a) && sha(b) && git(cwd, ['merge-base', '--is-ancestor', a, b]).status === 0;

/**
 * 范围检查、核对结果的判断用副本里（已提交 main）的执行器和排班器；测试里的假仓库没有这几个文件，才退回这个入口旁边的
 * @param {string} workspace
 */
async function loadHelpers(workspace) {
  /**
   * 副本里的那个文件写着要用的导出才加载它（测试的假仓库里只有占位的入口脚本）。先看源码再 import：
   * 占位脚本顶层就会动手（写文件、提交），import 一下就在这个进程、这个进程的当前目录里执行了
   * @param {string} rel @param {string[]} names
   */
  const pick = async (rel, names) => {
    const file = path.join(workspace, rel);
    let text = '';
    try { text = fs.readFileSync(file, 'utf8'); } catch {}
    const declares = n => new RegExp(`^export\\s+(?:async\\s+)?(?:function|const|let)\\s+${n}\\b`, 'm').test(text);
    if (names.every(declares)) {
      const mod = await import(pathToFileURL(file).href);
      if (names.every(n => typeof mod[n] === 'function')) return mod;
    }
    return import(pathToFileURL(path.join(ROOT, rel)).href);
  };
  const run = await pick('tools/benefits-run.mjs', ['changedOutside', 'dirtyFiles']);
  const weekly = await pick('tools/benefits-weekly.mjs', ['acceptedBatch']);
  const agent = await pick('tools/benefits-agent.mjs', ['selectedEngine']);
  // 提交里允许的：助手能改的（changedOutside 管），加上执行器自己写的核对结果
  const outside = files => run.changedOutside(files).filter(f => !EXECUTOR_FILES.includes(f));
  return { outside, dirtyFiles: run.dirtyFiles, acceptedBatch: weekly.acceptedBatch, selectedEngine: agent.selectedEngine, WEEKLY_FILE: weekly.WEEKLY_FILE || 'billfold-benefits-weekly.json',
    recordBlocked: typeof weekly.recordBlocked === 'function' ? weekly.recordBlocked : null };
}
function approvedChanges(helpers, workspace, base, head) {
  if (!isAncestor(workspace, base, head)) return false;
  const files = git(workspace, ['diff', '--name-only', base, head]);
  return files.status === 0 && !helpers.outside(out(files).split('\n').filter(Boolean)).length;
}

/** 只显示执行及合并状态；不读持有范围或任何个人账户。 */
export function workspaceLines(index, source) {
  const jobs = (Array.isArray(index?.jobs) ? index.jobs : []).filter(j => j.source === source);
  const pending = jobs.filter(j => j.state === 'pending'), lost = jobs.filter(j => j.state === 'lost'), stale = jobs.filter(j => j.state === 'stale');
  if (!jobs.length) return [];
  const last = jobs.at(-1);
  return [
    `后台独立工作区：${last.state === 'running' ? '正在核对' : last.state === 'integrated' ? '已验证的提交已合入开发目录' : last.state === 'unchanged' ? '本次没有新提交' : last.state === 'pending' ? '成果已保留，等待合并或审阅' : '本次未完成'}${last.reason ? `（${last.reason}）` : ''}`,
    ...(pending.length ? [`待处理工作区：${pending.length} 个；尚未全部合入开发目录，不代表 App 已更新；详情见 ${WORKSPACES_FILE}`] : []),
    ...(lost.length ? [`有 ${lost.length} 个待合并副本的目录不在了，那几次的成果没有合入，到期时会重新核查`] : []),
    ...(stale.length ? [`有 ${stale.length} 份成果的起始提交已不在 main 上（main 改写过），不再自动带入，须审阅；详情见 ${WORKSPACES_FILE}`] : []),
  ];
}

/** 原目录移动、换分支或有修改时都不快进；Git 自己再检查冲突，不覆盖本地文件。 */
export function integrateWorkspace({ source, workspace, base, head, outside }) {
  if (!sha(base) || !sha(head)) return { ok: false, reason: '提交标识无效' };
  if (out(git(source, ['branch', '--show-current'])) !== 'main') return { ok: false, reason: '开发目录当前不在 main' };
  if (out(git(source, ['rev-parse', 'HEAD'])) !== base) return { ok: false, reason: '开发目录已有新提交' };
  const status = git(source, ['status', '--porcelain']);
  if (status.status !== 0 || out(status)) return { ok: false, reason: '开发目录有未提交修改；核查成果保留在独立工作区' };
  const files = git(workspace, ['diff', '--name-only', base, head]);
  if (files.status !== 0 || (outside && outside(out(files).split('\n').filter(Boolean)).length)) return { ok: false, reason: '核查提交包含范围外文件，须审阅' };
  if (git(workspace, ['merge-base', '--is-ancestor', base, head]).status !== 0) return { ok: false, reason: '核查提交不是原版本的后续' };
  if (git(source, ['fetch', '--no-tags', '--no-write-fetch-head', workspace, head]).status !== 0) return { ok: false, reason: '无法取回本地核查提交' };
  // fetch 期间有人修改或提交也不继续。快进失败不 reset、不 stash、不改冲突文件。
  const again = git(source, ['status', '--porcelain']);
  if (again.status !== 0 || out(again) || out(git(source, ['rev-parse', 'HEAD'])) !== base) return { ok: false, reason: '取回成果时开发目录发生变化' };
  const merged = git(source, ['merge', '--ff-only', '--no-edit', head]);
  return merged.status === 0 ? { ok: true, reason: '' } : { ok: false, reason: '本地快进未成功，成果保留' };
}

async function executeWeekly(workspace, env) {
  return new Promise(resolve => {
    // 用真实路径启动：日志目录在符号链接下面（macOS 的 /tmp）时，排班器的「直接运行才执行」判断才成立
    const script = fs.realpathSync(path.join(workspace, 'tools/benefits-weekly.mjs'));
    const child = spawn(process.execPath, [script], { cwd: fs.realpathSync(workspace), env, stdio: 'inherit' });
    let signal = '';
    const interrupt = () => { signal = 'SIGINT'; child.kill(signal); };
    const terminate = () => { signal = 'SIGTERM'; child.kill(signal); };
    process.on('SIGINT', interrupt); process.on('SIGTERM', terminate);
    child.on('error', () => {});
    child.on('close', code => {
      process.off('SIGINT', interrupt); process.off('SIGTERM', terminate);
      resolve(signal === 'SIGTERM' ? 143 : signal ? 130 : code ?? 4);
    });
  });
}

// 旧成果与新开发提交合并后（或者上次中断、没验证完的成果），组合版本必须全测；不能借原来两边各自通过来认定组合通过。不调用模型
async function verifyCombined(workspace, env, helpers) {
  const run = args => spawnSync(process.execPath, args, { cwd: workspace, encoding: 'utf8', timeout: 900_000, maxBuffer: 32 * 1024 * 1024, env: cleanEnv(env) });
  const release = run(['scripts/prepare-release.mjs']);
  const tests = release.status === 0 ? run(['--test', ...fs.readdirSync(path.join(workspace, 'tests')).filter(n => n.endsWith('.test.mjs')).map(n => 'tests/' + n)]) : null;
  fs.writeFileSync(path.join(path.dirname(workspace), 'verification.log'), [release.stdout, release.stderr, tests?.stdout, tests?.stderr].filter(Boolean).join('\n'), { mode: 0o600 });
  if (release.status !== 0 || !tests || tests.status !== 0) return false;
  const status = git(workspace, ['status', '--porcelain']);
  if (status.status !== 0 || helpers.outside(helpers.dirtyFiles(status.stdout)).length) return false;
  if (out(status)) {
    if (git(workspace, ['add', '--', ...helpers.dirtyFiles(status.stdout)]).status !== 0) return false;
    if (git(workspace, ['commit', '-qm', '合并核查成果后重新验证发布清单与完整测试']).status !== 0) return false;
  }
  return true;
}

/** 排班器这一天记下的批次：{ run, status, commit } @param {string} logDir @param {string} file */
const batchesOf = (logDir, file) => (read(path.join(logDir, file))?.today?.batches || []).filter(b => b && typeof b === 'object');

/**
 * 上一次留下的待处理记录：副本目录不在了的（已经合入 main 的算合入，没合入的记 lost，不挡住这一次）、上次中断的（以副本里实际的提交为准，没验证过，留给人审阅）、
 * 什么都没做出来的（没有东西可合）、已经人工合入 main 的、main 改写过以后起点不在了的（stale：带入会把去掉的提交写回来）
 */
function settlePrevious(jobs, { source, base, parent }) {
  for (const job of jobs) {
    // 被后来的一份带走的：那一份合入了（自动或人工）就跟着算合入
    if (job.state === 'carried' && isAncestor(source, job.head, base)) { job.state = 'integrated'; job.integratedBy = base; continue; }
    if (!['running', 'pending', 'stale'].includes(job.state)) continue;
    if (!safeWorkspace(job.workspace, parent)) {
      const merged = isAncestor(source, job.head, base) && job.head !== job.base;
      job.state = merged ? 'integrated' : 'lost';
      job.reason = merged ? '已在开发目录的 main 里' : '副本目录不在了，成果没有合入；到期时会重新核查';
      continue;
    }
    if (job.state === 'running') {
      // 上次被强行停掉：索引里的 head 还是开始时的，副本里可能已经有提交；没有验证完，不自动带入
      const head = out(git(job.workspace, ['rev-parse', 'HEAD']));
      if (sha(head)) job.head = head;
      job.state = 'pending'; job.validated = false; job.reason = '上次进程中断，没有验证完；有提交的留给人审阅，不自动带入';
    }
    if (job.head === job.base) { job.state = 'unchanged'; job.reason = job.reason || '没有新提交'; continue; }
    if (isAncestor(source, job.head, base)) { job.state = 'integrated'; job.integratedBy = base; job.reason = '已在开发目录的 main 里'; continue; }
    if (job.state === 'pending' && !isAncestor(source, job.base, base)) {
      job.state = 'stale'; job.reason = '开发目录的 main 改写过，这份成果的起始提交已不在 main 上；不再自动带入，须审阅';
    }
  }
}

/** 清掉已经结束的副本目录（待处理的留着；这一次的留到下一次，失败了能看现场和 verification.log）；索引只留最近的记录和全部待处理 */
function cleanUp(index, { source, parent, current }) {
  for (const job of index.jobs) {
    if (job === current || job.source !== source || !FINISHED.has(job.state) || job.cleaned) continue;
    if (safeWorkspace(job.workspace, parent)) fs.rmSync(path.dirname(job.workspace), { recursive: true, force: true });
    job.cleaned = true;
  }
  const keep = new Set(index.jobs.filter(j => !FINISHED.has(j.state)));
  const finished = index.jobs.filter(j => FINISHED.has(j.state));
  for (const j of finished.slice(-KEEP_JOBS)) keep.add(j);
  index.jobs = index.jobs.filter(j => keep.has(j));
}

const SHORT_SHA = /^[a-f0-9]{7,64}$/;
/**
 * 停在排班器之前（冲突、范围不对、组合版本没通过）：照实记进排班进度，逾期的原因不误报成「后台没运行」。副本里的排班器还没有这个函数时不记；
 * 记不下也照样停下（退出码和索引里都有原因），不为了这一行让整次报错
 */
function recordStop(helpers, logDir, env, reason) {
  if (helpers && typeof helpers.recordBlocked === 'function') {
    try { helpers.recordBlocked({ logDir, engine: helpers.selectedEngine(env), reason }); } catch {}
  }
}

/** execute、verify、load 仅供编造数据的集成测试替换；命令行始终运行副本里的排班器，不提供绕过验证的开关。 */
export async function runWorkspace({ source = ROOT, logDir, env = process.env, execute = executeWeekly, verify = verifyCombined, load = loadHelpers }) {
  source = path.resolve(source); logDir = path.resolve(logDir);
  fs.mkdirSync(logDir, { recursive: true });
  logDir = fs.realpathSync(logDir);
  const realSource = fs.realpathSync(source);
  if (logDir === realSource || logDir.startsWith(realSource + path.sep)) return { code: 2, reason: '后台日志及工作区须放在公开仓库外' };
  const indexFile = path.join(logDir, WORKSPACES_FILE);
  const sourceLock = lockPath(source, os.tmpdir());
  if (!acquireLock(sourceLock, process.pid)) return { code: 5, reason: '已有任务在核对这个仓库' };
  /** @type {any} */
  let index = { version: 1, jobs: [] }, job = null, helpers = null, parent = '';
  const finish = () => { cleanUp(index, { source, parent, current: job }); save(indexFile, index); console.log(workspaceLines(index, source).join('\n')); };
  try {
    if (fs.existsSync(indexFile)) {
      index = read(indexFile);
      if (!index || index.version !== 1 || !Array.isArray(index.jobs)) throw Object.assign(Error('独立工作区索引不可读，保留原文件，不启动助手'), { keepIndex: true });
    }
    const weeklyPid = Number(readPid(path.join(logDir, 'billfold-benefits-weekly.lock', 'pid')));
    if (weeklyPid && alive(weeklyPid)) return { code: 5, reason: '已有排班器在运行，不另开核查' };
    const base = requireGit(source, ['rev-parse', 'refs/heads/main'], '读不到已提交的 main，不启动助手');
    parent = path.join(logDir, 'billfold-benefits-workspaces', createHash('sha256').update(source).digest('hex').slice(0, 12));
    fs.mkdirSync(parent, { recursive: true, mode: 0o700 });
    const mine = index.jobs.filter(j => j.source === source);
    settlePrevious(mine, { source, base, parent });
    const dir = fs.mkdtempSync(path.join(parent, 'run-'));
    const workspace = path.join(dir, 'repo');
    job = { source, workspace, base, head: base, at: new Date().toISOString(), state: 'running', validated: false, reason: '' };
    index.jobs.push(job); save(indexFile, index);
    requireGit(source, ['clone', '--quiet', '--no-local', '--no-hardlinks', '--single-branch', '--branch', 'main', '--no-checkout', '--', source, workspace], '建立独立副本失败，未启动助手');
    requireGit(workspace, ['checkout', '--quiet', '-B', 'main', base], '无法打开 main 的已提交版本');
    for (const key of ['user.name', 'user.email']) {
      const value = out(git(source, ['config', '--get', key]));
      if (value) requireGit(workspace, ['config', key, value], '无法设置本地提交署名');
    }
    helpers = await load(workspace);

    // 带入此前已验证的成果（没验证的、main 改写过的留给人审阅，不带）：只是发布清单（版本号）冲突的重新生成；真正的资料冲突保留两边、不调用模型
    const carried = [];
    for (const previous of mine.filter(j => j !== job && j.state === 'pending' && j.validated === true)) {
      if (!approvedChanges(helpers, previous.workspace, previous.base, previous.head)) throw Object.assign(Error('待合并工作区的提交或文件范围不合法，未启动助手，须审阅'), { blocking: true });
      requireGit(workspace, ['fetch', '--quiet', '--no-tags', previous.workspace, previous.head], '无法读取待合并的本地成果，未启动助手');
      if (isAncestor(workspace, previous.head, out(git(workspace, ['rev-parse', 'HEAD'])))) { carried.push(previous); continue; }
      const merge = git(workspace, ['merge', '--no-edit', previous.head]);
      if (merge.status !== 0) {
        const conflicted = out(git(workspace, ['diff', '--name-only', '--diff-filter=U'])).split('\n').filter(Boolean);
        if (conflicted.length && conflicted.every(f => GENERATED.includes(f))
          && git(workspace, ['checkout', '--ours', '--', ...conflicted]).status === 0
          && git(workspace, ['add', '--', ...conflicted]).status === 0
          && git(workspace, ['commit', '-qm', '带入此前核查成果（发布清单之后重新生成）']).status === 0) { carried.push(previous); continue; }
        git(workspace, ['merge', '--abort']);
        throw Object.assign(Error('此前核查成果与最新 main 有冲突，已保留两边，须审阅后再核查'), { blocking: true });
      }
      carried.push(previous);
    }
    let beforeHead = requireGit(workspace, ['rev-parse', 'HEAD'], '读不到独立副本提交');
    // 不用再测就能认的：main 本身；只带入了一份已验证的成果、快进过来的
    const knownVerified = new Set([base, ...carried.map(j => j.head)]);
    // 带入以后的组合版本（合并提交、重新生成的发布清单）没人测过：启动助手之前先全测（不调用模型）。没通过的不启动助手，照实写须审阅
    if (!knownVerified.has(beforeHead)) {
      if (!(await verify(workspace, env, helpers))) {
        job.state = 'failed'; job.reason = '带入的成果和最新 main 组合以后没通过完整测试，此前的成果照旧待合并，须审阅；没有调用模型';
        recordStop(helpers, logDir, env, job.reason);
        finish();
        return { code: 4, reason: job.reason, job };
      }
      beforeHead = requireGit(workspace, ['rev-parse', 'HEAD'], '读不到组合验证后的提交');
      knownVerified.add(beforeHead);
    }
    const beforeRun = read(path.join(logDir, 'billfold-benefits-last.json'))?.run;
    const beforeBatches = new Set(batchesOf(logDir, helpers.WEEKLY_FILE).map(b => b.run).filter(Boolean));
    console.log('后台在已提交 main 的独立副本中核查；开发目录的未提交修改保持原样。');
    job.ran = true;
    const code = await execute(workspace, { ...env, BILLFOLD_LOG_DIR: logDir,
      BILLFOLD_DATA: path.resolve(source, env.BILLFOLD_DATA || path.join(source, '..', 'billfold-data')),
      ...(env.BILLFOLD_BUDGET ? { BILLFOLD_BUDGET: path.resolve(source, env.BILLFOLD_BUDGET) } : {}),
      ...(env.BILLFOLD_NETWORK ? { BILLFOLD_NETWORK: path.resolve(source, env.BILLFOLD_NETWORK) } : {}) });
    job.code = code;
    job.head = requireGit(workspace, ['rev-parse', 'HEAD'], '读不到独立副本结果');
    const d = git(workspace, ['status', '--porcelain']);
    const clean = d.status === 0 && !out(d);
    const ok = [0, 3].includes(code);
    // 这一次的新提交一个一个都要有着落：整次正常结束、最后一批照规矩通过的那个（last.json）；排班器 today.batches 记着、通过全套测试才提交的那几批
    // （后面一批超时、用量到了、被取消，前面的照样算）。助手自己提交的、排班器没记着的，有一个就整份不算
    const last = read(path.join(logDir, 'billfold-benefits-last.json'));
    const recorded = batchesOf(logDir, helpers.WEEKLY_FILE).filter(b => b.run && !beforeBatches.has(b.run) && b.status !== 'not-done' && SHORT_SHA.test(String(b.commit || ''))).map(b => String(b.commit));
    if (ok && helpers.acceptedBatch(last, beforeRun, last?.expectedIds || [], helpers.selectedEngine(env)) && SHORT_SHA.test(String(last?.commit || ''))) recorded.push(String(last.commit));
    const fresh = job.head === beforeHead ? [] : out(git(workspace, ['rev-list', `${beforeHead}..${job.head}`])).split('\n').filter(Boolean);
    // 被停止信号打断的不合入（停下要快，下一次再说）。副本里留着没提交的（没过测试的那一批）不进提交，快进只取提交；没有新提交的才要求副本干净
    job.validated = code !== 130 && code !== 143 && approvedChanges(helpers, workspace, base, job.head)
      && (fresh.length ? fresh.every(c => recorded.some(r => c.startsWith(r))) : clean && knownVerified.has(job.head));
    if (job.head === base) {
      job.state = ok ? 'unchanged' : 'failed';
      job.reason = code ? `排班器退出码 ${code}` : '';
    } else if (job.head === beforeHead && !job.validated) {
      // 只带入了此前的成果、这一次什么都没做出来（或者被打断）：不另记一份待处理，那几份照旧等着
      job.state = ok ? 'unchanged' : 'failed';
      job.reason = `没有新提交${code ? `（排班器退出码 ${code}）` : ''}；此前的成果照旧待合并`;
    } else {
      job.state = 'pending';
      job.reason = job.validated ? '' : '本次未通过完整验证或有未提交结果，保留现场供审阅';
      if (job.validated) {
        const integrated = integrateWorkspace({ source, workspace, base, head: job.head, outside: helpers.outside });
        job.state = integrated.ok ? 'integrated' : 'pending'; job.reason = integrated.reason;
        // 带入的那几份已经在这一份里（合入了，或者跟着这一份待合并）：不再各算一个待处理
        for (const previous of carried) {
          previous.state = integrated.ok ? 'integrated' : 'carried';
          previous[integrated.ok ? 'integratedBy' : 'carriedBy'] = workspace;
        }
        // 合入了：以前被别的一份带走的（carried）也就跟着进了 main
        const merged = integrated.ok ? out(git(source, ['rev-parse', 'HEAD'])) : '';
        if (merged) for (const j of mine) if (j.state === 'carried' && isAncestor(source, j.head, merged)) { j.state = 'integrated'; j.integratedBy = workspace; }
      }
    }
    finish();
    return { code: job.state === 'pending' && code === 0 ? 3 : code, job };
  } catch (e) {
    // 排班器已经跑过才出的错（读不到副本的结果）：副本里可能有成果，留给人审阅、不清掉；还没跑的记失败
    if (job) { job.state = job.ran ? 'pending' : 'failed'; job.validated = false; job.reason = e.message; }
    if (e.blocking) recordStop(helpers, logDir, env, e.message);
    if (!e.keepIndex && index && Array.isArray(index.jobs)) {
      // 出错的这一次也清掉以前结束了的副本：冲突一直没处理时，副本不会每天多一份
      if (parent) cleanUp(index, { source, parent, current: job });
      save(indexFile, index);
    }
    return { code: 4, reason: e.message, job };
  } finally { releaseLock(sourceLock); }
}

if (process.argv[1] && import.meta.url === pathToFileURL(fs.realpathSync(process.argv[1])).href) {
  runWorkspace({ logDir: process.env.BILLFOLD_LOG_DIR || path.join(os.homedir(), 'Library/Logs') })
    .then(r => { if (r.reason) console.error(r.reason); process.exitCode = r.code; }, e => { console.error(e.message); process.exitCode = 4; });
}
