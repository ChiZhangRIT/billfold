// 持有范围的七天排班（tools/benefits-weekly.mjs 用；纯函数，不读写文件、不联网，tests/benefitsSchedule.test.mjs 用编的数据测）。
// 不再按「这一周的一轮」排：每个实体（持有的卡、它们连着的积分计划和发卡行、账户连着的存款产品；共用的只算一个）记着自己最近一次尝试核对是哪天，
// 距上次尝试满 7 天就到期。每天的份额是总数 ÷ 7（进一）。今天做多少：到期、逾期的都要做；再看以后几天——到第 h 天为止要到期的，
// 以后每天只做一份额做不完的，今天先做（快到期的先拿）。这样一开始挤在同一天的会提前摊开，每天的量差不多，每一项正好七天一次、不多花用量；
// 从来没尝试过的（新加的产品、第一次装）不等到最后一天：每天的份额还有空就先做它们。
// Mac 没开、用量到了、预算到了积下来的逾期项目照实记着原因，先做，不悄悄拉长周期。
// 最近一次尝试（lastAttempt：执行器校验过结果、提交了的一次，failed 也算尝试过）和最近一次完整核实成功（lastOk）分开记；
// 批次没跑成（用量上限、超时、仓库不干净……）不算尝试，记在 failure 里，第二天照样排在前面；失败过的单独成批（只把真正出问题的那一项记成连着失败），
// 连着失败两次以上的排在别的项目后面，不挡住别人。
// 预算（每天几次调用、累计多少 tokens）是在开始每一批之前看的软上限：一次调用本身可能超出，不是精确的硬上限。没设调用次数时，默认就是
// 正常每天的份额要几批（总数 ÷ 7 进一，再 ÷ 每批几项进一）：补账、失败重试都从这几次里出，不会自动多调用；不够的照实报告、留着逾期。
// 用量是助手 CLI 自己报告的 tokens（benefits-agent.mjs 的 agentUsage）：不是套餐剩下多少，也不是费用。

export const CYCLE_DAYS = 7;
/** 进度文件的版本：1 是「每周一轮」（旧的），2 是七天排班 */
export const SCHEDULE_VERSION = 2;
/** 保留几天的每日记录、几次唤醒的日子 */
const KEEP_DAYS = 14, KEEP_WAKES = 60;

const pad = (/** @type {number} */ n) => String(n).padStart(2, '0');
/** 本机日历的日子（不用 UTC 代替本地日期） @param {Date} d */
export const dayOf = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
/** @param {unknown} s @returns {s is string} */
export const isDay = s => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s);
const utc = (/** @type {string} */ s) => { const [y, m, d] = s.split('-').map(Number); return Date.UTC(y, m - 1, d); };
/** 往后 n 天（按日历算，不受夏令时影响） @param {string} day @param {number} n */
export const addDays = (day, n) => new Date(utc(day) + n * 86_400_000).toISOString().slice(0, 10);
/** a 比 b 晚几天 @param {string} a @param {string} b */
export const diffDays = (a, b) => Math.round((utc(a) - utc(b)) / 86_400_000);
/** 两个日子里晚的那个（不是日子的不算） @param {unknown} a @param {unknown} b */
const later = (a, b) => (isDay(a) && (!isDay(b) || a > b) ? a : isDay(b) ? b : '');
/** 运行标识（YYYYMMDD-pid-随机）是哪天 @param {unknown} run */
export const runDay = run => { const m = /^(\d{4})(\d{2})(\d{2})-/.exec(String(run || '')); return m ? `${m[1]}-${m[2]}-${m[3]}` : ''; };

/**
 * @typedef {{ at: string, why: string, run?: string, exit?: number, n: number }} Failure  批次没跑成：哪天、为什么、连着几次
 * @typedef {{ firstSeen: string, lastAttempt: string, lastResult: string, lastOk: string, lastRun: string, failure: Failure | null }} Item
 * @typedef {{ calls: number, reported: number, total: number, input: number | null, cachedInput: number | null, output: number | null }} Usage
 * @typedef {{ date: string, done: string[], calls: number, usage: Usage, batches: any[], stopped: string, reason: string }} Day
 */
/** @returns {Usage} */
export const blankUsage = () => ({ calls: 0, reported: 0, total: 0, input: null, cachedInput: null, output: null });
/** @param {string} day @returns {Item} */
const blankItem = day => ({ firstSeen: day, lastAttempt: '', lastResult: '', lastOk: '', lastRun: '', failure: null });
/** @param {string} date @returns {Day} */
const blankDay = date => ({ date, done: [], calls: 0, usage: blankUsage(), batches: [], stopped: '', reason: '' });

/**
 * 读进来的进度 → 七天排班的样子。v2 照用；v1（每周一轮）迁过来：批次的运行标识里有日子，那一批的项目就是那天尝试过的；
 * 从资料库核对记录带进来的（source catalog-check，没有运行标识）不用在这里管——syncItems 会照资料库的核对记录补上。
 * 旧的一轮里还没做的从那一轮开始那天算起（不因为换了排法就往后推）。没有 / 认不出 → 空的
 * @param {any} prev @param {string} engine @param {string} today
 */
export function migrate(prev, engine, today) {
  if (prev && prev.version === SCHEDULE_VERSION && prev.items && typeof prev.items === 'object') {
    return { ...prev, engine, items: { ...prev.items }, days: Array.isArray(prev.days) ? prev.days : [], wakes: Array.isArray(prev.wakes) ? prev.wakes : [] };
  }
  /** @type {Record<string, Item>} */
  const items = {};
  if (prev && prev.version === 1) {
    const since = isDay(prev.week) && prev.week <= today ? prev.week : today;
    for (const id of [...(Array.isArray(prev.attempted) ? prev.attempted : []), ...(Array.isArray(prev.pending) ? prev.pending : [])]) {
      if (typeof id === 'string' && id && !items[id]) items[id] = blankItem(since);
    }
    for (const b of Array.isArray(prev.batches) ? prev.batches : []) {
      const d = runDay(b && b.run);
      if (!d || d > today) continue;
      for (const id of Array.isArray(b.ids) ? b.ids : []) {
        const it = items[id] || (items[id] = blankItem(since));
        if (d >= it.lastAttempt) { it.lastAttempt = d; it.lastRun = String(b.run); it.lastResult = b.status === 'success' ? 'ok' : ''; }
      }
    }
  }
  return { version: SCHEDULE_VERSION, engine, cycleDays: CYCLE_DAYS, items, today: null, days: [], wakes: [], ...(prev && prev.version === 1 ? { migratedFrom: 1 } : {}),
    // 旧进度里最近一次取持有范围的记录照样留着（status 要看）
    ...(prev && prev.heldFetch ? { heldFetch: prev.heldFetch } : {}) };
}

/**
 * 照这一次的持有范围增删项目：新的从今天起排（7 天内要尝试一次），不在范围里的（关了、删了、换了产品）去掉。
 * 资料库的核对记录（recent：手动核对、以前的后台核对写进 checks.js 的 at / ok / result）比进度里记的晚就用它的——尝试过就是尝试过，不管是谁跑的
 * @param {any} s @param {{ ids: string[], recent?: Record<string, any> }} plan @param {string} today
 * @returns {{ added: string[], removed: string[] }}
 */
export function syncItems(s, plan, today) {
  const want = new Set(plan.ids);
  const removed = Object.keys(s.items).filter(id => !want.has(id));
  for (const id of removed) delete s.items[id];
  const added = [];
  for (const id of plan.ids) {
    let it = s.items[id];
    if (!it) { it = s.items[id] = blankItem(today); added.push(id); }
    const rc = plan.recent && plan.recent[id];
    if (rc && isDay(rc.at) && rc.at <= today && rc.at > it.lastAttempt) { it.lastAttempt = rc.at; it.lastResult = String(rc.result || ''); }
    else if (rc && rc.at === it.lastAttempt && !it.lastResult) it.lastResult = String(rc.result || '');
    if (rc && isDay(rc.ok) && rc.ok <= today) it.lastOk = later(it.lastOk, rc.ok);
    // 失败以后又尝试成了（别处跑的也算）：失败的记录作废
    if (it.failure && isDay(it.lastAttempt) && it.lastAttempt >= it.failure.at) it.failure = null;
  }
  return { added, removed };
}

/** 哪天到期：上次尝试 + 7 天；从来没尝试过的，加进来那天起 7 天内（第 7 天是最后一天） @param {Item} it */
export const dueOf = it => (isDay(it.lastAttempt) ? addDays(it.lastAttempt, CYCLE_DAYS) : addDays(it.firstSeen, CYCLE_DAYS - 1));

/** 换了一天：昨天的记录收进 days（只留最近 14 天），今天从空的开始；同一天再唤醒接着今天的 @param {any} s @param {string} today */
export function startDay(s, today) {
  if (!s.today || s.today.date !== today) {
    if (s.today && isDay(s.today.date)) s.days = [...(s.days || []).filter((/** @type {Day} */ d) => d.date !== s.today.date), summaryOf(s.today)].slice(-KEEP_DAYS);
    s.today = blankDay(today);
  }
  s.wakes = [...new Set([...(s.wakes || []), today])].sort().slice(-KEEP_WAKES);
  return s.today;
}
/** 一天的记录收起来时留下的：每一批留几项、状态、几次调用、用量（不留 id；按用量算的预算冲突要用最近几天每批的用量） @param {Day} d */
const summaryOf = d => ({ date: d.date, done: d.done.length, calls: d.calls, usage: d.usage, stopped: d.stopped, reason: d.reason,
  batches: d.batches.map(b => ({ n: Array.isArray(b.ids) ? b.ids.length : Number(b.n) || 0, status: b.status, calls: b.calls, usage: b.usage || null })) });

/**
 * 今天做哪几个：到期、逾期的都要做（逾期最久的先做；连着失败两次以上的排在别的到期项目后面）；以后 h 天里（h = 1…6）要到期的，
 * 超出「h 天 × 每天的份额」的部分今天先做（快到期的先拿）——够用就不提前，每一项正好七天一次；从来没尝试过的，今天的份额（减去今天已经做了的）还有空就先做。
 * 今天已经尝试过的不再排
 * @param {any} s @param {string} today
 * @returns {{ total: number, quota: number, doneToday: number, due: number, picked: string[] }}
 */
export function planToday(s, today) {
  const ids = Object.keys(s.items);
  const quota = Math.ceil(ids.length / CYCLE_DAYS);
  const doneToday = ids.filter(id => s.items[id].lastAttempt === today).length;
  const rest = ids.filter(id => s.items[id].lastAttempt !== today).map(id => {
    const it = s.items[id], due = dueOf(it);
    return { id, due, now: due <= today, stuck: !!(it.failure && it.failure.n >= 2) };
  }).sort((a, b) => Number(b.now) - Number(a.now) || Number(a.stuck) - Number(b.stuck) || (a.due < b.due ? -1 : a.due > b.due ? 1 : 0) || (a.id < b.id ? -1 : 1));
  const due = rest.filter(x => x.now).length;
  let count = due;
  for (let h = 1; h < CYCLE_DAYS; h++) {
    const by = addDays(today, h);
    count = Math.max(count, rest.filter(x => x.due <= by).length - h * quota);
  }
  const picked = rest.slice(0, count).map(x => x.id);
  // 今天的份额还有空：先给从来没尝试过的（新加的、第一次装的），不等到它们的最后一天
  const room = quota - doneToday - picked.length;
  if (room > 0) picked.push(...rest.filter(x => !isDay(s.items[x.id].lastAttempt) && !picked.includes(x.id)).slice(0, room).map(x => x.id));
  return { total: ids.length, quota, doneToday, due, picked };
}

/** 逾期的原因，给人看的一句（status、进度文件里都用它） */
export const WHY_OVERDUE = Object.freeze({
  'not-run': '期间后台任务没有运行（Mac 没开、休眠或没登录）',
  'usage-limit': '助手的用量到了上限',
  budget: '到了自己设的每日预算（调用次数或用量）',
  'budget-default': '到了默认的每日调用上限（没设预算：按每天正常份额要的批数）',
  'budget-paused': '预算设成暂停（callsPerDay: 0），没有调用模型',
  'budget-invalid': '预算文件读不出来或写得不对，没有调用模型',
  'no-held': '没取到最新的持有范围',
  timeout: '批次超时',
  paused: '批次没完成（看执行器日志）',
  signal: '收到停止信号（停任务或 Ctrl-C），停在那一批',
  workspace: '独立工作区停在排班之前：待合并成果有冲突、范围不对或和最新 main 组合后没通过测试，须审阅；没有调用模型',
  queue: '排到了但当天没做完',
});
/**
 * 逾期的（到期日早于今天、今天还没尝试）：逾期几天、为什么（whys 列出全部，why 是主要的那个）——这一项自己的批次失败了照失败原因；
 * 到期以后有哪天没唤醒过的是没运行（Mac 没开）；唤醒过却没做的照那天停下的原因（预算、用量、取不到持有范围）。
 * 今天的唤醒只有停下了才算（还在跑、刚开始的不算「做了却没做」）
 * @param {any} s @param {string} today @returns {{ id: string, due: string, days: number, why: string, whys: string[] }[]}
 */
export function overdueOf(s, today) {
  /** @type {Record<string, string>} */
  const stopped = {};
  for (const d of [...(s.days || []), ...(s.today ? [s.today] : [])]) if (d && d.stopped) stopped[d.date] = d.stopped;
  const wakes = new Set((s.wakes || []).filter((/** @type {string} */ d) => d < today || (s.today && s.today.date === today && s.today.stopped && d === today)));
  return Object.entries(s.items).map(([id, /** @type {Item} */ it]) => ({ id, it, due: dueOf(it) }))
    .filter(x => x.due < today && x.it.lastAttempt !== today)
    .map(({ id, it, due }) => {
      const days = diffDays(today, due);
      // 到期那天起到昨天，每一天：唤醒过没有、停下的原因
      const span = Array.from({ length: days }, (_, i) => addDays(due, i));
      const whys = [];
      if (it.failure && it.failure.at >= due) whys.push(it.failure.why);
      if (span.some(d => !wakes.has(d))) whys.push('not-run');
      for (const d of span) if (wakes.has(d) && stopped[d] && !whys.includes(stopped[d])) whys.push(stopped[d]);
      if (s.today && s.today.date === today && s.today.stopped && !whys.includes(s.today.stopped)) whys.push(s.today.stopped);
      if (!whys.length) whys.push('queue');
      return { id, due, days, why: whys[0], whys };
    })
    .sort((a, b) => b.days - a.days || (a.id < b.id ? -1 : 1));
}

/** 预算文件里认得的字段：写错了名字（callPerDay 这种）那一项就不起作用、预算会被悄悄放宽，所以认不出的字段也算写得不对 */
export const BUDGET_KEYS = Object.freeze(['batchSize', 'callsPerDay', 'tokensPerDay', 'usageDetail']);
/**
 * 检查预算文件的内容：要是一个对象，只有认得的字段；batchSize 是 1–20 的整数；callsPerDay 是不小于 0 的整数（0 = 暂停调用模型）；
 * tokensPerDay 是正整数或者 null（不设上限）；usageDetail 是 true / false。有问题 → errors（一条一条说哪里不对），不替人猜、不回退到默认值
 * @param {unknown} raw @returns {{ ok: true, cfg: Record<string, any> } | { ok: false, errors: string[] }}
 */
export function parseBudget(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return { ok: false, errors: ['内容要是一个 JSON 对象（{ … }）'] };
  const r = /** @type {Record<string, unknown>} */ (raw), errors = [];
  const int = (/** @type {unknown} */ v) => typeof v === 'number' && Number.isInteger(v);
  for (const k of Object.keys(r)) if (!BUDGET_KEYS.includes(k)) errors.push(`认不出的字段「${k}」（只认 ${BUDGET_KEYS.join('、')}）`);
  if ('batchSize' in r && !(int(r.batchSize) && /** @type {number} */ (r.batchSize) >= 1 && /** @type {number} */ (r.batchSize) <= 20)) errors.push('batchSize 要是 1 到 20 的整数');
  if ('callsPerDay' in r && !(int(r.callsPerDay) && /** @type {number} */ (r.callsPerDay) >= 0)) errors.push('callsPerDay 要是不小于 0 的整数（0 是暂停调用模型）');
  if ('tokensPerDay' in r && r.tokensPerDay !== null && !(int(r.tokensPerDay) && /** @type {number} */ (r.tokensPerDay) >= 1)) errors.push('tokensPerDay 要是正整数，或者 null（不设上限）；要暂停请写 callsPerDay: 0');
  if ('usageDetail' in r && typeof r.usageDetail !== 'boolean') errors.push('usageDetail 要是 true 或 false');
  return errors.length ? { ok: false, errors } : { ok: true, cfg: { ...r } };
}
/**
 * 预算（检查过的设置；没有预算文件就是 {}）→ 整理好的：每批几项、每天最多几次调用、每天累计最多多少 tokens、要不要让 Codex 输出分项的用量（--json，未在真实 CLI 上验证）。
 * 没写调用次数时：正常每天的份额要几批（不乘倍数；补账、失败重试也从这里面出）。写了 0：暂停（paused），一次都不调用
 * @param {Record<string, any>} cfg @param {number} total 排班里一共几项
 */
export function resolveBudget(cfg, total) {
  const batchSize = cfg.batchSize || 2;
  const need = needFor(total, batchSize);
  const callsSet = typeof cfg.callsPerDay === 'number';
  const callsPerDay = callsSet ? cfg.callsPerDay : need;
  return { batchSize, callsPerDay, callsSet, paused: callsSet && callsPerDay === 0, tokensPerDay: typeof cfg.tokensPerDay === 'number' ? cfg.tokensPerDay : null, usageDetail: cfg.usageDetail === true, need };
}
/** 七天覆盖 total 项、每批 batchSize 项，正常每天要几批（几次调用） @param {number} total @param {number} batchSize */
export const needFor = (total, batchSize) => (total > 0 ? Math.ceil(Math.ceil(total / CYCLE_DAYS) / batchSize) : 0);
/** 排班里各种项目有几项：卡、共用实体（积分计划、发卡行、存款产品）、商家（status 照实写，商家多了默认调用次数变没变也看它） @param {string[]} ids */
export function kindsOf(ids) {
  const out = { cards: 0, shared: 0, merchants: 0 };
  for (const id of ids) {
    if (id.startsWith('merchant:')) out.merchants++;
    else if (id.includes(':')) out.shared++;
    else out.cards++;
  }
  return out;
}
/**
 * 开始下一批之前：暂停了没有、今天的调用次数、累计用量到了没有（软上限：一批本身可能超出）。why 分清是自己设的预算还是没设时的默认上限；没到 → null
 * @param {Day} day @param {ReturnType<typeof resolveBudget>} b @returns {{ why: 'budget' | 'budget-default' | 'budget-paused', text: string } | null}
 */
export function budgetStop(day, b) {
  if (b.paused) return { why: 'budget-paused', text: '预算设成暂停（callsPerDay: 0），今天不调用模型' };
  if (day.calls >= b.callsPerDay) return { why: b.callsSet ? 'budget' : 'budget-default', text: `今天已经调用 ${day.calls} 次助手，到了每天最多 ${b.callsPerDay} 次${b.callsSet ? '' : '（没设预算：按每天正常份额要的批数）'}` };
  if (b.tokensPerDay && day.usage.total >= b.tokensPerDay) return { why: 'budget', text: `今天助手 CLI 报告的用量累计 ${day.usage.total} tokens，到了每天最多 ${b.tokensPerDay}（这是开始下一批之前看的，单次调用可能超出）` };
  return null;
}
/**
 * 预算和七天覆盖冲突了没有：每天的调用次数不够每天要的批数；或者按最近几天每项平均用了多少，每天的份额超过了每天的用量上限。冲突了照实说（逾期会照实记着），不悄悄少核对
 * @param {any} s @param {ReturnType<typeof resolveBudget>} b @param {number} total
 */
export function budgetConflict(s, b, total) {
  const quota = Math.ceil(total / CYCLE_DAYS);
  const out = [];
  if (b.paused) out.push(`预算设成暂停（callsPerDay: 0）：七天覆盖 ${total} 项每天要调用 ${b.need} 次，暂停期间所有项目都会逾期`);
  else if (b.callsPerDay < b.need) out.push(`七天覆盖 ${total} 项、每批 ${b.batchSize} 项，每天至少要调用 ${b.need} 次，现在每天最多 ${b.callsPerDay} 次：会有项目逾期`);
  const per = perItemTokens(s);
  if (b.tokensPerDay && per && quota * per > b.tokensPerDay) out.push(`按最近每项平均约 ${per} tokens，每天 ${quota} 项约要 ${quota * per}，超过每天最多 ${b.tokensPerDay}：会有项目逾期`);
  return out.join('；');
}
/** 最近几天每项平均用了多少 tokens（只算 CLI 报告了用量的批次）；没有 → 0 @param {any} s */
export function perItemTokens(s) {
  let tokens = 0, items = 0;
  for (const d of [...(s.days || []), ...(s.today ? [s.today] : [])]) {
    for (const bt of Array.isArray(d.batches) ? d.batches : []) {
      const n = bt && (Array.isArray(bt.ids) ? bt.ids.length : Number(bt.n) || 0);
      if (bt && bt.usage && bt.usage.reported && bt.usage.reported === bt.usage.calls && n) { tokens += bt.usage.total; items += n; }
    }
  }
  return items ? Math.round(tokens / items) : 0;
}
/**
 * 一批的用量加进今天的：calls 是这一批调用了几次助手，u 是执行器记下的（CLI 报告了几次、合计、分项；没报告的分项是 null）
 * @param {Usage} into @param {any} u @param {number} calls
 */
export function addUsage(into, u, calls) {
  into.calls += calls;
  if (!u || typeof u !== 'object') return into;
  into.reported += Number(u.reported) || 0;
  into.total += Number(u.total) || 0;
  for (const k of /** @type {const} */ (['input', 'cachedInput', 'output'])) if (typeof u[k] === 'number') into[k] = (into[k] || 0) + u[k];
  return into;
}

/**
 * 七天内的覆盖：一共几项、7 天内尝试过几项、逾期几项、从来没尝试过几项（status、进度文件里给人看）
 * @param {any} s @param {string} today
 */
export function coverageOf(s, today) {
  const items = Object.values(s.items);
  return {
    total: items.length,
    fresh: items.filter((/** @type {Item} */ it) => isDay(it.lastAttempt) && diffDays(today, it.lastAttempt) < CYCLE_DAYS).length,
    overdue: overdueOf(s, today).length,
    never: items.filter((/** @type {Item} */ it) => !isDay(it.lastAttempt)).length,
    verified: items.filter((/** @type {Item} */ it) => isDay(it.lastOk)).length,
  };
}

/**
 * 下一批：排在最前面的因为自己那一批失败过（超时、结果对不上……；用量上限、仓库不干净这种全局的不算）就让它单独一批——只有真正出问题的那一项
 * 会被记成连着失败；不然从前面连着拿没这样失败过的，最多 size 项
 * @param {string[]} queue @param {Record<string, Item>} items @param {number} size
 */
export function nextBatch(queue, items, size) {
  if (!queue.length) return [];
  const failed = (/** @type {string} */ id) => !!(items[id] && items[id].failure && items[id].failure.n >= 1);
  if (failed(queue[0])) return [queue[0]];
  const out = [];
  for (const id of queue) { if (out.length >= size || failed(id)) break; out.push(id); }
  return out;
}
/** 有缺口的：最近一次尝试的结果不是完整成功（部分、没成功），和从来没尝试过的 @param {any} s */
export const gapsOf = s => Object.values(s.items).filter((/** @type {Item} */ it) => !isDay(it.lastAttempt) || it.lastResult !== 'ok').length;

/**
 * 今天的计划和调用额度（status、进度文件给人看）：排了几项、其中补账几项（排的时候已经逾期的）、大约要几次调用、已经用了几次、还能用几次；
 * 额度不够今天排到的就照实说剩几项留到之后（会逾期），不当成做完了
 * catchUp 要在开始做之前算（做完的到期日就往后挪了）
 * @param {any} s @param {string} today @param {string[]} picked @param {ReturnType<typeof resolveBudget>} b @param {number} catchUp
 */
export function todayPlan(s, today, picked, b, catchUp) {
  const day = s.today && s.today.date === today ? s.today : null;
  const used = day ? day.calls : 0;
  const left = Math.max(0, b.callsPerDay - used);
  const doneIds = new Set(day ? day.done : []);
  const remaining = picked.filter(id => !doneIds.has(id));
  const needCalls = Math.ceil(remaining.length / b.batchSize);
  const short = remaining.length && needCalls > left ? remaining.length - left * b.batchSize : 0;
  return { picked: picked.length, catchUp, remaining: remaining.length, callsUsed: used, callsLeft: left, needCalls,
    note: b.paused ? `预算设成暂停：今天排到的 ${remaining.length} 项都不做，会逾期`
      : short > 0 ? `今天排了 ${picked.length} 项（其中补账 ${catchUp} 项），剩下的 ${remaining.length} 项大约要 ${needCalls} 次调用，今天只剩 ${left} 次：约 ${short} 项留到之后，会逾期，照实记着` : '' };
}
