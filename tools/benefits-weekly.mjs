// 持有范围的后台核对：每天唤醒，已完成本周时不启动助手；未完成时接着上次的批次。
// 进度只在仓库外保存。partial 是查过但有缺口，不等于资料全部确认。
// 持有范围用私人同步仓库远端最新的 billfold.json（tools/held-sync.mjs：只 fetch、按提交读文件，不动用户的工作区）；
// 取不到就记下「未取得最新持有范围」、这一次不调用模型，不拿工作区里的旧文件当最新的。取到的数据只提取产品 id。
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { CARDS, PROGRAMS, ISSUERS, DEPOSITS, SHARED_CHECKS } from '../src/data/catalog.js';
import { entitiesOf, linkedShared } from './catalog-checks.mjs';
import { newestBackup, acquireLock, releaseLock } from './benefits-run.mjs';
import { latestSync, WHY, FETCH_TIMEOUT_MS } from './held-sync.mjs';
import { selectedEngine } from './benefits-agent.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const WEEKLY_FILE = 'billfold-benefits-weekly.json';
/** 交给单批执行器的持有范围快照（只有产品 id，仓库外、只有自己能读） */
export const HELD_FILE = 'billfold-held-latest.json';
const CATALOG = { cards: CARDS, programs: PROGRAMS, issuers: ISSUERS, deposits: DEPOSITS };

/** 仅使用未删除、未关闭记录的产品 id，不把私人字段带到计划里。 */
export function heldPlan(file, cat) {
  const st = file?.state || file;
  if (!st?.data || typeof st.data !== 'object') throw new Error('备份没有有效的数据结构，不回退到全库');
  const active = records => Object.values(records || {}).filter(x => x && !x.deleted && x.status !== 'closed');
  const cards = active(st.data.cards), accounts = active(st.data.accounts);
  const unique = xs => [...new Set(xs)];
  const ids = unique(cards.map(x => x.product).filter(x => typeof x === 'string' && x));
  const deposits = unique(accounts.map(x => x.product).filter(x => typeof x === 'string' && x)).map(x => 'deposit:' + x);
  const entities = entitiesOf(cat);
  const unknown = [...ids.filter(id => !cat.cards.some(c => c.id === id)), ...deposits.filter(id => !entities[id])];
  if (unknown.length) throw new Error('备份中有资料库无法识别的产品关联，请先修正关联；不回退到全库');
  const shared = unique([...ids.flatMap(id => linkedShared(cat.cards.find(c => c.id === id), entities)), ...deposits]);
  return { cards: ids, shared, ids: [...ids, ...shared], unlinked: [...cards, ...accounts].filter(x => !x.product).length };
}

/** 每一项最近的核对记录（本周手动查过的不再排队） @param {any} plan */
function withRecent(plan) {
  plan.recent = Object.fromEntries(plan.ids.map(id => [id, id.includes(':') ? SHARED_CHECKS[id] : CARDS.find(c => c.id === id)?.check]));
  return plan;
}
/**
 * 不联网读持有范围（安装检查用）：先读同步仓库本机已经取下来的上游那一份（不 fetch），没有再读目录里最新的 billfold*.json。
 * source 说是哪一份：'upstream-local' / 'backup-file'（都可能不是最新的；后台任务运行前会先取远端最新的）
 */
export function readHeldPlan(root = ROOT, dataDir = process.env.BILLFOLD_DATA || path.join(root, '..', 'billfold-data')) {
  const local = latestSync({ dir: dataDir, fetch: false, timeoutMs: 15_000 });
  if (local.ok) return Object.assign(withRecent(heldPlan(local.data, CATALOG)), { source: 'upstream-local' });
  const backup = newestBackup(dataDir);
  if (!backup) throw new Error('找不到仓库外的 billfold 备份，不能确定持有范围；不会核对整个资料库');
  return Object.assign(withRecent(heldPlan(JSON.parse(fs.readFileSync(backup, 'utf8')), CATALOG)), { source: 'backup-file' });
}

/** 星期一为每轮起点，按本机日历计算，不用 UTC 日期代替本地日期。 */
export function weekOf(now) {
  const d = new Date(now);
  d.setDate(d.getDate() - (d.getDay() + 6) % 7);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function nextProgress(previous, plan, now, engine) {
  const week = weekOf(now);
  const keep = previous?.version === 1 && previous.engine === engine && (previous.week === week || previous.finished === false);
  const day = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  // 本周手动查过的项目无需再查；保留原来的 partial，不借此升级成官方完整确认。
  const seeded = (!previous || previous.engine === engine) ? plan.ids.filter(id => {
    const check = plan.recent?.[id];
    return check && ['ok', 'partial'].includes(check.result) && check.at >= week && check.at <= day;
  }) : [];
  const attempted = keep && Array.isArray(previous.attempted) ? previous.attempted.filter(id => plan.ids.includes(id)) : seeded;
  const pending = plan.ids.filter(id => !attempted.includes(id));
  return { version: 1, engine, week: keep ? previous.week : week, attempted, pending, finished: pending.length === 0,
    status: keep ? previous.status : (pending.length ? 'pending' : (seeded.every(id => plan.recent[id].result === 'ok') ? 'success' : 'partial')),
    reason: '', unlinked: plan.unlinked, batches: keep && Array.isArray(previous.batches) ? previous.batches : seeded.map(id => ({ ids: [id], status: plan.recent[id].result === 'ok' ? 'success' : 'partial', source: 'catalog-check' })), at: now.toISOString() };
}

// 子执行器必须真的校验完名单、跑完测试，不能用上一轮留下的结果推进进度。
export function acceptedBatch(last, beforeRun, ids, engine) {
  const actual = last?.expectedIds;
  return !!(last && last.engine === engine && last.run && last.run !== beforeRun && last.resultsComplete === true
    && last.testsPassed === true && !last.testsSkipped && Array.isArray(last.missing) && last.missing.length === 0
    && (last.commit || last.nothing)
    && ['success', 'partial', 'failed'].includes(last.status) && Array.isArray(actual)
    && actual.length === ids.length && new Set(actual).size === ids.length && ids.every(id => actual.includes(id)));
}

function readJSON(file) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return null; }
}
function save(file, value) {
  const tmp = file + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(value, null, 2) + '\n', { mode: 0o600 });
  fs.renameSync(tmp, file);
}

/** 每次最多三批、每批两个项目；下一天续跑，完成以前不丢掉旧轮进度。 */
export async function runWeekly({ plan, logDir, engine, now = new Date(), maxBatches = 3, batchSize = 2, runBatch }) {
  fs.mkdirSync(logDir, { recursive: true });
  const file = path.join(logDir, WEEKLY_FILE);
  const progress = nextProgress(readJSON(file), plan, now, engine);
  const lastFile = path.join(logDir, 'billfold-benefits-last.json');
  if (!plan.ids.length) {
    progress.status = 'skipped';
    progress.reason = '备份没有关联到资料库的在用产品，不启动助手';
    save(file, progress);
    return { code: 0, progress };
  }
  for (let n = 0; n < maxBatches && progress.pending.length; n++) {
    const ids = progress.pending.slice(0, batchSize);
    const beforeRun = readJSON(lastFile)?.run;
    const code = await runBatch(ids);
    const last = readJSON(lastFile);
    if (![0, 3, 4].includes(code) || !acceptedBatch(last, beforeRun, ids, engine)) {
      progress.status = last?.run !== beforeRun && last?.usageLimited ? 'usage-limit' : 'paused';
      progress.reason = progress.status === 'usage-limit' ? '用量已达上限，停止本次剩余批次，之后的每日唤醒再尝试' : `批次未完成（退出码 ${code}），保留进度；检查执行器日志`;
      progress.at = new Date().toISOString();
      save(file, progress);
      return { code: code || 4, progress };
    }
    progress.attempted.push(...ids);
    progress.pending.splice(0, ids.length);
    progress.batches.push({ ids, run: last.run, status: last.status, commit: last.commit || '' });
    progress.finished = progress.pending.length === 0;
    progress.status = progress.finished ? (progress.batches.every(b => b.status === 'success') ? 'success' : 'partial') : 'pending';
    progress.at = new Date().toISOString();
    save(file, progress);
  }
  // 本周已经结束时不跑任何模型，也不篡改原有的核对状态。
  if (!fs.existsSync(file) || !progress.pending.length) save(file, progress);
  return { code: progress.finished && progress.status === 'success' ? 0 : 3, progress };
}

/**
 * 一次后台唤醒：先取同步仓库远端最新的持有范围，取到了才接着分批核对；取不到记下原因（进度不动、这一次不调用模型）。
 * 取到的数据只提取产品 id；交给单批执行器的快照（HELD_FILE）也只有 id。runBatch(ids, heldFile) 跑一批
 * @param {{ dataDir: string, logDir: string, engine: string, runBatch: (ids: string[], heldFile: string) => Promise<number>, now?: Date, cat?: any,
 *   timeoutMs?: number, gitBin?: string, env?: NodeJS.ProcessEnv, maxBatches?: number, batchSize?: number }} o
 */
export async function weeklyOnce({ dataDir, logDir, engine, runBatch, now = new Date(), cat = CATALOG, timeoutMs = FETCH_TIMEOUT_MS, gitBin, env, maxBatches, batchSize }) {
  fs.mkdirSync(logDir, { recursive: true });
  const file = path.join(logDir, WEEKLY_FILE);
  const got = latestSync({ dir: dataDir, timeoutMs, gitBin, env });
  if (!got.ok) {
    // 进度原样留着，只记下这一次没取到；不读工作区里的旧文件，也不启动助手
    const reason = `未取得最新持有范围：${WHY[got.why] || got.why}；本次不调用模型，进度不变`;
    const progress = { ...(readJSON(file) || {}), heldFetch: { ok: false, why: got.why, at: now.toISOString() }, reason };
    save(file, progress);
    fs.appendFileSync(path.join(logDir, 'billfold-benefits.log'), `${now.toISOString()} status=no-latest-held exit=4 ${reason}\n`);
    return { code: 4, progress };
  }
  const plan = withRecent(heldPlan(got.data, cat));
  const heldFile = path.join(logDir, HELD_FILE);
  save(heldFile, { at: now.toISOString(), upstream: got.upstream, commit: got.sha.slice(0, 12), cards: plan.cards, deposits: plan.shared.filter(id => id.startsWith('deposit:')) });
  const r = await runWeekly({ plan, logDir, engine, now, runBatch: ids => runBatch(ids, heldFile), ...(maxBatches ? { maxBatches } : {}), ...(batchSize ? { batchSize } : {}) });
  r.progress.heldFetch = { ok: true, upstream: got.upstream, commit: got.sha.slice(0, 12), at: now.toISOString() };
  save(file, r.progress);
  return r;
}

async function child(ids, logDir, heldFile) {
  return new Promise(resolve => {
    const p = spawn(process.execPath, [path.join(ROOT, 'tools/benefits-run.mjs'), '--economy', '--only', ids.join(',')], {
      cwd: ROOT, stdio: 'inherit', env: { ...process.env, BILLFOLD_LOG_DIR: logDir, BILLFOLD_HELD_FILE: heldFile, BILLFOLD_TIMEOUT_MIN: process.env.BILLFOLD_TIMEOUT_MIN || '30' },
    });
    const stop = signal => p.kill(signal);
    const interrupt = () => stop('SIGINT'), terminate = () => stop('SIGTERM');
    process.on('SIGINT', interrupt); process.on('SIGTERM', terminate);
    p.on('error', () => { /* close 统一返回错误，避免重复推进进度。 */ });
    p.on('close', code => {
      process.off('SIGINT', interrupt); process.off('SIGTERM', terminate);
      resolve(code ?? 4);
    });
  });
}

async function main() {
  const logDir = process.env.BILLFOLD_LOG_DIR || path.join(os.homedir(), 'Library/Logs');
  fs.mkdirSync(logDir, { recursive: true });
  const lockDir = path.join(logDir, 'billfold-benefits-weekly.lock');
  const lock = acquireLock(lockDir, process.pid, pid => {
    try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; }
  });
  if (!lock.ok) return 5;
  try {
    const dataDir = process.env.BILLFOLD_DATA || path.join(ROOT, '..', 'billfold-data');
    const timeoutMs = (Number(process.env.BILLFOLD_FETCH_TIMEOUT_SEC) || FETCH_TIMEOUT_MS / 1000) * 1000;
    const r = await weeklyOnce({ dataDir, logDir, engine: selectedEngine(), timeoutMs, runBatch: (ids, heldFile) => child(ids, logDir, heldFile) });
    console.log(`持有范围核对：${r.progress.status}；剩余 ${r.progress.pending.length} 项。${r.progress.reason || ''}`);
    return r.code;
  } finally { releaseLock(lockDir); }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main().then(code => { process.exitCode = code; }, e => { console.error(e.message); process.exitCode = 2; });
