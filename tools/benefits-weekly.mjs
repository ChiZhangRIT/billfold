// 持有范围的后台核对：每天唤醒，按七天排班（tools/benefits-schedule.mjs）挑今天要核对的几项，分批交给单批执行器（benefits-run.mjs --economy --only）。
// 每个实体距上次尝试不超过 7 天；每天的量是总数 ÷ 7（进一），到期、逾期的先做，一开始挤在一起的慢慢摊开。今天排到的做完就停，不多花用量。
// 进度只在仓库外保存（日志目录的 billfold-benefits-weekly.json，只有资料库的 id、日子和结果）。partial 是查过但有缺口，不等于资料全部确认。
// 持有范围用私人同步仓库远端最新的 billfold.json（tools/held-sync.mjs：只 fetch、按提交读文件，不动用户的工作区）；
// 取不到就记下「未取得最新持有范围」、这一次不调用模型，不拿工作区里的旧文件当最新的。取到的数据只提取产品 id。
// 预算（可以不写）：仓库外私人目录里的 benefits-budget.json（或 BILLFOLD_BUDGET 指的文件）：{ batchSize, callsPerDay, tokensPerDay, usageDetail }，
// 每一批开始之前看，到了就停、保存进度；单次调用可能超出，不是精确的硬上限。没有这个文件就用默认的（每天的调用次数 = 正常份额要的批数）；
// 文件在、却读不出来、不是 JSON、字段写得不对：今天一次都不调用模型、明说哪里不对，不悄悄换成默认的（那可能比你写的宽）。callsPerDay: 0 是暂停。
// 预算不够七天覆盖、不够今天排到的（补账、重试）时照实写出来，留着待处理和逾期，不跳过项目、不当成做完了。
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { CARDS, PROGRAMS, ISSUERS, DEPOSITS, MERCHANTS, SHARED_CHECKS } from '../src/data/catalog.js';
import { entitiesOf, linkedShared, linkedMerchants } from './catalog-checks.mjs';
import { newestBackup, acquireLock, releaseLock } from './benefits-run.mjs';
import { latestSync, WHY, FETCH_TIMEOUT_MS } from './held-sync.mjs';
import { selectedEngine } from './benefits-agent.mjs';
import { migrate, syncItems, startDay, planToday, overdueOf, coverageOf, resolveBudget, budgetStop, budgetConflict, addUsage, dayOf, nextBatch, gapsOf, parseBudget, todayPlan, dueOf, kindsOf, needFor } from './benefits-schedule.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const WEEKLY_FILE = 'billfold-benefits-weekly.json';
/** 交给单批执行器的持有范围快照（只有产品 id，仓库外、只有自己能读） */
export const HELD_FILE = 'billfold-held-latest.json';
/** 预算设置的文件名（放在仓库外的私人目录里，和 benefits-network.json 在一起；没有就用默认的） */
export const BUDGET_FILE = 'benefits-budget.json';
const CATALOG = { cards: CARDS, programs: PROGRAMS, issuers: ISSUERS, deposits: DEPOSITS, merchants: MERCHANTS };

/**
 * 仅使用未删除、未关闭记录的产品 id，不把私人字段带到计划里。共用的实体（积分计划、发卡行、存款产品、商家）好几张卡连着也只算一个。
 * 商家只排和持有的卡实际有关的（catalog-checks 的 linkedMerchants：专属规则写的这张卡、它的商店卡、以它命名的类别），没有持有相关的卡就不排
 */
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
  const shared = unique([...ids.flatMap(id => linkedShared(cat.cards.find(c => c.id === id), entities)), ...deposits,
    ...ids.flatMap(id => linkedMerchants(cat.cards.find(c => c.id === id), cat.merchants || []))]);
  return { cards: ids, shared, ids: [...ids, ...shared], unlinked: [...cards, ...accounts].filter(x => !x.product).length };
}

/**
 * 每一项在资料库里最近的核对记录（at 最近一次、ok 最近一次完整成功、result）：手动核对过的也算尝试过。
 * 只认提交了的：src/data/checks.js 有没提交的改动（执行器写了、测试没过没提交的；助手自己改的）就一条都不用，免得把没提交的结果算成尝试过、成功过
 * @param {any} plan @param {boolean} [trusted]
 */
export function withRecent(plan, trusted = true) {
  plan.recent = trusted ? Object.fromEntries(plan.ids.map(id => [id, id.includes(':') ? SHARED_CHECKS[id] : CARDS.find(c => c.id === id)?.check])) : {};
  if (!trusted) plan.recentIgnored = true;
  return plan;
}
/** 仓库里的 src/data/checks.js 和提交了的一样（git 读不了也当成不一样） @param {string} [root] */
export function checksCommitted(root = ROOT) {
  const r = spawnSync('git', ['status', '--porcelain', '--', 'src/data/checks.js'], { cwd: root, encoding: 'utf8' });
  return r.status === 0 && !String(r.stdout).trim();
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

/** 星期一是哪天（本机日历；旧的「每周一轮」用，进度文件里照样写着给旧的读的地方看） */
export function weekOf(now) {
  const d = new Date(now);
  d.setDate(d.getDate() - (d.getDay() + 6) % 7);
  return dayOf(d);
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
/**
 * 预算设置：BILLFOLD_BUDGET 指的文件，没指定就是私人目录里的 benefits-budget.json。
 * state：default（默认位置没有这个文件：用默认的）、file（读到了、检查过了）、invalid（文件在却读不了、不是 JSON、字段不对；
 * 或者 BILLFOLD_BUDGET 指定了、文件却不在）——invalid 时今天不调用模型，errors 说哪里不对
 * @param {string} dataDir @param {NodeJS.ProcessEnv} [env]
 * @returns {{ state: 'default' | 'file' | 'invalid', file: string, cfg: Record<string, any>, errors: string[] }}
 */
export function readBudget(dataDir, env = process.env) {
  const file = env.BILLFOLD_BUDGET || path.join(dataDir, BUDGET_FILE);
  let text;
  try { text = fs.readFileSync(file, 'utf8'); } catch (e) {
    if (e.code === 'ENOENT' && !env.BILLFOLD_BUDGET) return { state: 'default', file, cfg: {}, errors: [] };
    return { state: 'invalid', file, cfg: {}, errors: [e.code === 'ENOENT' ? 'BILLFOLD_BUDGET 指定的文件不存在' : `读不了（${e.code || e.message}）`] };
  }
  let raw;
  try { raw = JSON.parse(text); } catch { return { state: 'invalid', file, cfg: {}, errors: ['不是有效的 JSON'] }; }
  const p = parseBudget(raw);
  return p.ok ? { state: 'file', file, cfg: p.cfg, errors: [] } : { state: 'invalid', file, cfg: {}, errors: p.errors };
}
/** runWeekly 收的预算：readBudget 的结果照用；直接给的设置（测试、手动）先检查，写得不对的一样当成无效 @param {any} budget */
function budgetFrom(budget) {
  if (budget && typeof budget === 'object' && typeof budget.state === 'string' && 'cfg' in budget) return budget;
  const p = parseBudget(budget || {});
  return p.ok ? { state: budget ? 'file' : 'default', file: '', cfg: p.cfg, errors: [] } : { state: 'invalid', file: '', cfg: {}, errors: p.errors };
}
/** 给人看的路径：家目录写成 ~ @param {string} f */
const tilde = f => String(f || '').split(os.homedir()).join('~');

/** 批次的结果 → 这一项的结果（执行器在最近一次记录的 items 里写着每一项的；旧记录没有就照整批的） @param {any} last @param {string} id */
const itemResult = (last, id) => {
  const it = last && last.items && last.items[id];
  if (it && typeof it.result === 'string') return { result: it.result, ok: typeof it.ok === 'string' ? it.ok : '' };
  return { result: last.status === 'success' ? 'ok' : last.status === 'failed' ? 'failed' : 'partial', ok: '' };
};
/** 批次没跑成的原因（逾期的原因也用它） @param {number} code @param {any} last @param {boolean} fresh */
const failureWhy = (code, last, fresh) => (fresh && last?.usageLimited ? 'usage-limit' : code === 7 || (fresh && last?.status === 'timeout') ? 'timeout' : 'paused');
/** 停下整个唤醒的失败（别的批次也做不了）：用量上限、配置不对、已经有一个在跑、仓库不干净、子进程没写记录。超时、结果对不上、漏项、测试没过只和这一批有关 @param {number} code @param {string} why @param {boolean} fresh */
const globalFailure = (code, why, fresh) => why === 'usage-limit' || [2, 5, 6].includes(code) || !fresh;

/**
 * 把排班的样子写成进度文件：给 status、旧的读法看的几项（status、pending、finished、week……）跟着今天的算
 * @param {any} s @param {Date} now @param {{ picked: string[], left: string[], status: string, reason: string, budget: any, conflict: string, unlinked: number, quota: number }} o
 */
function snapshot(s, now, o) {
  const today = dayOf(now);
  const total = Object.keys(s.items).length;
  const tp = todayPlan(s, today, o.picked, o.budget, o.catchUp || 0);
  // 商家也算进七天的份额：没设调用次数时，默认的次数可能因为它们变多——照实记下没有商家时是几次，status 写出来，不悄悄多调用
  const kinds = kindsOf(Object.keys(s.items));
  return {
    ...s,
    week: weekOf(now), at: now.toISOString(),
    status: o.status, reason: o.reason, unlinked: o.unlinked,
    // 今天排到的：做了的、剩下的（status 写「剩余几项」）；finished = 今天排到的都做完了
    attempted: s.today ? s.today.done.slice() : [], pending: o.left.slice(), finished: !o.left.length,
    plan: { quota: o.quota, picked: o.picked.length, catchUp: tp.catchUp, remaining: tp.remaining, needCalls: tp.needCalls, callsUsed: tp.callsUsed, callsLeft: tp.callsLeft,
      batchSize: o.budget.batchSize, callsPerDay: o.budget.callsPerDay, callsSet: o.budget.callsSet, paused: o.budget.paused, need: o.budget.need, tokensPerDay: o.budget.tokensPerDay,
      kinds, needNoMerchants: needFor(total - kinds.merchants, o.budget.batchSize),
      conflict: budgetConflict(s, o.budget, total), todayNote: tp.note },
    // 预算从哪来：默认（没有预算文件）、预算文件、预算文件无效（今天没调用模型）
    budget: { state: o.budgetState.state, file: tilde(o.budgetState.file), errors: o.budgetState.errors },
    // 有缺口的（最近一次不是完整成功、从来没尝试过）：「今天做完了」不等于「都核实了」
    gaps: gapsOf(s),
    coverage: coverageOf(s, today), overdue: overdueOf(s, today),
  };
}

/**
 * 一次唤醒：同步持有范围（增删项目）、挑今天的、分批跑（每批之前看预算），跑完一批记一批（尝试的日子、每一项的结果、用量）。
 * 批次没跑成：这几项记下失败原因（不算尝试过），停下来留到下一次唤醒；用量上限、预算到了也停下来，进度照存
 * @param {{ plan: any, logDir: string, engine: string, now?: Date, budget?: any, runBatch: (ids: string[]) => Promise<number> }} o
 */
/**
 * shouldStop：收到停止信号（launchd 停任务、按了 Ctrl-C）→ 'SIGTERM' / 'SIGINT'。这一批照常收尾（信号已经转给它），之后不再开新的一批；
 * 被停下的那一批不算这几项自己的失败（不排到后面）
 */
export async function runWeekly({ plan, logDir, engine, now = new Date(), budget = {}, runBatch, shouldStop = () => '' }) {
  fs.mkdirSync(logDir, { recursive: true });
  const file = path.join(logDir, WEEKLY_FILE);
  const lastFile = path.join(logDir, 'billfold-benefits-last.json');
  const today = dayOf(now);
  const s = migrate(readJSON(file), engine, today);
  const changes = syncItems(s, plan, today);
  const day = startDay(s, today);
  const bs = budgetFrom(budget);
  const b = resolveBudget(bs.cfg, plan.ids.length);
  const p = planToday(s, today);
  // 补账：排的时候已经逾期的（做完以后到期日就往后挪了，所以在开始之前数）
  const catchUp = p.picked.filter(id => dueOf(s.items[id]) < today).length;
  const base = { picked: p.picked, budget: b, budgetState: bs, catchUp, unlinked: plan.unlinked, quota: p.quota };
  if (plan.recentIgnored) s.recentIgnored = now.toISOString(); else delete s.recentIgnored;
  if (changes.added.length || changes.removed.length) s.lastScopeChange = { at: now.toISOString(), added: changes.added.length, removed: changes.removed.length };
  if (!plan.ids.length) {
    const out = snapshot(s, now, { ...base, left: [], status: 'skipped', reason: '备份没有关联到资料库的在用产品，不启动助手' });
    save(file, out);
    return { code: 0, progress: out };
  }
  // 预算文件写得不对：今天一次都不调用模型（不换成默认的：默认的可能比你写的宽），排到的照样留着、会逾期
  if (bs.state === 'invalid') {
    day.stopped = 'budget-invalid';
    day.reason = `预算文件${bs.file ? ` ${tilde(bs.file)} ` : ''}有问题：${bs.errors.join('；')}。今天不调用模型；改好它（或者删掉它用默认的）以后，下一次唤醒照常做`;
    const out = snapshot(s, now, { ...base, left: p.picked, status: 'budget-invalid', reason: day.reason });
    save(file, out);
    return { code: 4, progress: out };
  }
  let queue = p.picked.slice();
  // 今天已经做完的批次（没跑成的不算）：最后的状态看它们
  const statuses = day.batches.filter((/** @type {any} */ x) => x.status !== 'not-done').map((/** @type {any} */ x) => x.status);
  /** 这一次唤醒里没跑成、留到下一次的 @type {string[]} */
  const failed = [];
  let failsInRow = 0, lastWhy = '', lastCode = 0;
  const stopped = () => {
    const sig = shouldStop();
    if (!sig) return null;
    day.stopped = 'signal'; day.reason = '收到停止信号，停在这一批；剩下的留到之后（照样排着），进度已保存';
    const out = snapshot(s, now, { ...base, left: [...queue, ...failed], status: 'paused', reason: day.reason });
    save(file, out);
    return { code: sig === 'SIGINT' ? 130 : 143, progress: out };
  };
  while (queue.length) {
    const halt = stopped();
    if (halt) return halt;
    const stop = budgetStop(day, b);
    if (stop) {
      day.stopped = stop.why; day.reason = stop.text;
      const out = snapshot(s, now, { ...base, left: [...queue, ...failed], status: stop.why === 'budget-paused' ? 'budget-paused' : 'budget',
        reason: `${stop.text}；剩下的 ${queue.length + failed.length} 项留到之后（照样排着，会逾期的照实记着），进度已保存` });
      save(file, out);
      return { code: 3, progress: out };
    }
    // 失败过的单独一批：只有真正出问题的那一项会被记成连着失败，不连累同批的
    const ids = nextBatch(queue, s.items, b.batchSize);
    const beforeRun = readJSON(lastFile)?.run;
    const code = await runBatch(ids);
    const last = readJSON(lastFile);
    const fresh = !!(last && last.run && last.run !== beforeRun);
    // 这一批调用了几次助手（执行器记着；子进程在调用助手之前就停下的是 0）
    const calls = fresh ? (typeof last.agentCalls === 'number' ? last.agentCalls : 1) : 0;
    addUsage(day.usage, fresh ? last.usage : null, calls);
    day.calls += calls;
    if (![0, 3, 4].includes(code) || !acceptedBatch(last, beforeRun, ids, engine)) {
      const why = failureWhy(code, last, fresh);
      // n 只数和这一批有关的失败（超时、结果对不上……）：用量上限、仓库不干净这种全局的不算这一项的错，不让它被当成「连着失败」排到后面；
      // 被停止信号打断的也不算（是人让它停的）
      const global = !!shouldStop() || globalFailure(code, why, fresh);
      for (const id of ids) {
        const it = s.items[id];
        if (it) it.failure = { at: today, why, run: fresh ? String(last.run) : '', exit: code, n: (it.failure ? it.failure.n : 0) + (global ? 0 : 1), ...(global ? { global: true } : {}) };
      }
      day.batches.push({ ids, run: fresh ? last.run : '', status: 'not-done', exit: code, usage: fresh ? last.usage || null : null, calls });
      queue = queue.filter(id => !ids.includes(id));
      failed.push(...ids);
      failsInRow++; lastWhy = why; lastCode = code;
      const halt = stopped();
      if (halt) return halt;
      // 只和这一批有关的（超时、结果对不上、漏项、测试没过）：接着做下一批，别的到期项目不跟着晚；全局的、或者连着两批都没成就停下
      if (globalFailure(code, why, fresh) || failsInRow >= 2) {
        day.stopped = why;
        day.reason = why === 'usage-limit' ? '用量已达上限，停止本次剩余批次，之后的每日唤醒再尝试'
          : globalFailure(code, why, fresh) ? `批次未完成（退出码 ${code}），停下来保留进度；检查执行器日志` : `连着两批没完成（最近一批退出码 ${code}），停下来保留进度；检查执行器日志`;
        const out = snapshot(s, now, { ...base, left: [...queue, ...failed], status: why === 'usage-limit' ? 'usage-limit' : 'paused', reason: day.reason });
        save(file, out);
        return { code: code || 4, progress: out };
      }
      save(file, snapshot(s, now, { ...base, left: [...queue, ...failed], status: 'pending', reason: '' }));
      continue;
    }
    failsInRow = 0;
    for (const id of ids) {
      const it = s.items[id], r = itemResult(last, id);
      if (!it) continue;
      it.lastAttempt = today; it.lastResult = r.result; it.lastRun = String(last.run); it.failure = null;
      if (r.ok && r.ok > (it.lastOk || '')) it.lastOk = r.ok;
    }
    day.done.push(...ids.filter(id => !day.done.includes(id)));
    day.batches.push({ ids, run: last.run, status: last.status, commit: last.commit || '', usage: last.usage || null, calls });
    statuses.push(last.status);
    queue = queue.slice(ids.length);
    save(file, snapshot(s, now, { ...base, left: [...queue, ...failed], status: 'pending', reason: '' }));
  }
  if (failed.length) {
    // 有一批没跑成、别的都做了：没跑成的留到下一次唤醒（记着原因），不算今天做完
    day.stopped = lastWhy;
    day.reason = `${failed.length} 项的批次没完成（${lastWhy === 'timeout' ? '超时' : '看执行器日志'}），下一次唤醒先重试；别的批次照常做了`;
    const out = snapshot(s, now, { ...base, left: failed, status: 'paused', reason: day.reason });
    save(file, out);
    // 退出码照没跑成的那一批（和以前一样：launchd 记的退出码能看出是哪一种）
    return { code: lastCode || 4, progress: out };
  }
  // 今天排到的都做完了（或者今天本来就没有要做的）：之后的唤醒不调用助手
  day.stopped = ''; day.reason = '';
  const idle = !p.picked.length && !statuses.length;
  const status = idle ? 'idle' : statuses.every(x => x === 'success') ? 'success' : 'partial';
  const out = snapshot(s, now, { ...base, left: [], status, reason: idle ? '今天没有到期的项目' : '' });
  save(file, out);
  return { code: status === 'partial' ? 3 : 0, progress: out };
}

/**
 * 独立工作区在启动排班器之前就停下了（待合并成果有冲突、范围不对、和最新 main 组合后没通过测试）：和没取到持有范围一样记下这次唤醒和原因，
 * 逾期的原因照实写，不当成「后台没运行」。排班不动，不调用模型
 * @param {{ logDir: string, engine: string, reason: string, now?: Date }} o
 */
export function recordBlocked({ logDir, engine, reason, now = new Date() }) {
  fs.mkdirSync(logDir, { recursive: true });
  const file = path.join(logDir, WEEKLY_FILE);
  const s = migrate(readJSON(file), engine, dayOf(now));
  const day = startDay(s, dayOf(now));
  day.stopped = 'workspace'; day.reason = reason;
  save(file, { ...s, week: weekOf(now), at: now.toISOString(), status: 'workspace', reason,
    attempted: day.done.slice(), pending: Array.isArray(s.pending) ? s.pending : [], finished: false, coverage: coverageOf(s, dayOf(now)), overdue: overdueOf(s, dayOf(now)) });
  fs.appendFileSync(path.join(logDir, 'billfold-benefits.log'), `${now.toISOString()} status=workspace-blocked exit=4 ${reason}\n`);
}

/**
 * 一次后台唤醒：先取同步仓库远端最新的持有范围，取到了才接着排班核对；取不到记下原因（排班不动、这一次不调用模型；逾期的原因写「没取到持有范围」）。
 * 取到的数据只提取产品 id；交给单批执行器的快照（HELD_FILE）也只有 id。runBatch(ids, heldFile) 跑一批
 * @param {{ dataDir: string, logDir: string, engine: string, runBatch: (ids: string[], heldFile: string) => Promise<number>, now?: Date, cat?: any,
 *   timeoutMs?: number, gitBin?: string, env?: NodeJS.ProcessEnv, budget?: any, committed?: () => boolean }} o
 */
export async function weeklyOnce({ dataDir, logDir, engine, runBatch, now = new Date(), cat = CATALOG, timeoutMs = FETCH_TIMEOUT_MS, gitBin, env, budget, committed = checksCommitted, shouldStop }) {
  fs.mkdirSync(logDir, { recursive: true });
  const file = path.join(logDir, WEEKLY_FILE);
  const got = latestSync({ dir: dataDir, timeoutMs, gitBin, env });
  if (!got.ok) {
    // 排班原样留着，只记下这一次没取到（逾期的原因看得到）；不读工作区里的旧文件，也不启动助手
    const reason = `未取得最新持有范围：${WHY[got.why] || got.why}；本次不调用模型，进度不变`;
    const s = migrate(readJSON(file), engine, dayOf(now));
    const day = startDay(s, dayOf(now));
    day.stopped = 'no-held'; day.reason = reason;
    const progress = { ...s, week: weekOf(now), at: now.toISOString(), status: 'no-held', reason, heldFetch: { ok: false, why: got.why, at: now.toISOString() },
      attempted: day.done.slice(), pending: Array.isArray(s.pending) ? s.pending : [], finished: false, coverage: coverageOf(s, dayOf(now)), overdue: overdueOf(s, dayOf(now)) };
    save(file, progress);
    fs.appendFileSync(path.join(logDir, 'billfold-benefits.log'), `${now.toISOString()} status=no-latest-held exit=4 ${reason}\n`);
    return { code: 4, progress };
  }
  const plan = withRecent(heldPlan(got.data, cat), committed());
  const heldFile = path.join(logDir, HELD_FILE);
  save(heldFile, { at: now.toISOString(), upstream: got.upstream, commit: got.sha.slice(0, 12), cards: plan.cards, deposits: plan.shared.filter(id => id.startsWith('deposit:')) });
  const r = await runWeekly({ plan, logDir, engine, now, budget: budget || readBudget(dataDir, env), runBatch: ids => runBatch(ids, heldFile), shouldStop });
  r.progress.heldFetch = { ok: true, upstream: got.upstream, commit: got.sha.slice(0, 12), at: now.toISOString() };
  save(file, r.progress);
  return r;
}

/** 单批执行器：节省模式，只核对点名的几项；usageDetail 打开时让 Codex 输出分项的用量（--json，未在真实 CLI 上验证） */
async function child(ids, logDir, heldFile, usageDetail) {
  return new Promise(resolve => {
    const p = spawn(process.execPath, [path.join(ROOT, 'tools/benefits-run.mjs'), '--economy', '--only', ids.join(',')], {
      cwd: ROOT, stdio: 'inherit', env: { ...process.env, BILLFOLD_LOG_DIR: logDir, BILLFOLD_HELD_FILE: heldFile, BILLFOLD_TIMEOUT_MIN: process.env.BILLFOLD_TIMEOUT_MIN || '30',
        ...(usageDetail ? { BILLFOLD_CODEX_JSON: '1' } : {}) },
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
    const budget = readBudget(dataDir);
    // 停止信号：转给正在跑的那一批（child 里），这里记下来，这一批之后不再开新的一批
    let signal = '';
    const onInt = () => { signal = signal || 'SIGINT'; }, onTerm = () => { signal = signal || 'SIGTERM'; };
    process.on('SIGINT', onInt); process.on('SIGTERM', onTerm);
    const r = await weeklyOnce({ dataDir, logDir, engine: selectedEngine(), timeoutMs, budget, shouldStop: () => signal,
      runBatch: (ids, heldFile) => (signal ? Promise.resolve(signal === 'SIGINT' ? 130 : 143) : child(ids, logDir, heldFile, budget.cfg.usageDetail === true)) })
      .finally(() => { process.off('SIGINT', onInt); process.off('SIGTERM', onTerm); });
    const w = r.progress;
    const cov = w.coverage || { total: 0, fresh: 0, overdue: 0 };
    console.log(`持有范围核对：${w.status}；今天剩余 ${(w.pending || []).length} 项；共 ${cov.total} 项，7 天内尝试过 ${cov.fresh} 项，逾期 ${cov.overdue} 项。${w.reason || ''}${w.plan && w.plan.conflict ? ' 预算冲突：' + w.plan.conflict : ''}`);
    return r.code;
  } finally { releaseLock(lockDir); }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main().then(code => { process.exitCode = code; }, e => { console.error(e.message); process.exitCode = 2; });
