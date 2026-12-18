// 任务固定保存本次选用的助手及 CLI 路径；更换助手必须重新实跑全部范围，不复用另一助手的安装凭证。
// 安装命令默认持有范围：近期真实单批运行证明 + 仓库外有效备份，不要求先跑全库。
// 每周一建轮，每天 9:23 分批续跑；安装成功只表示加载，不代表所有资料已核实或后台已实跑。
// API 的 scope: all 保留旧严格检查，给兼容测试使用；check/status 不调用模型。
// 要在能写 LaunchAgents 的本机环境安装，加载失败清理 plist；不要在受限会话中绕过系统权限。
// 项目在「文稿」这类受保护的文件夹里时，launchd 启动的是专用启动程序 Billfold Launcher（tools/launcher/）：它用用户选过文件夹的书签取得访问，
// 再启动核对脚本；编译、授权、后台诊断都在这里（launcher / authorize / diagnose），系统的隐私设置由用户自己改，这里不碰。
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

import { selectedEngine, agentBinary, agentName } from './benefits-agent.mjs';
import { readHeldPlan, WEEKLY_FILE, weekOf, readBudget } from './benefits-weekly.mjs';
import { WHY_OVERDUE, dayOf, coverageOf, overdueOf, gapsOf } from './benefits-schedule.mjs';
import { denies } from './background-check.mjs';
import { WORKSPACES_FILE, workspaceLines } from './benefits-workspace.mjs';
import { reviewHoldLines } from './benefits-review-holds.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const LABEL = 'com.billfold.benefits';
const MAX_AGE_DAYS = 40;

/**
 * 能不能装：最近一次（不是 dry-run 的）核对是一次完整的核对——范围是资料库全部（不是 --only 的部分范围）、结果完整（预期名单里每张卡都有结果、
 * 有运行标识）、跑通过（success / partial），而且不太久以前；那一次把任务要用的出处网站一个个打开过、都读得到（hosts、unreadHosts、blockedHosts）；
 * blockedNow：资料库现在要用、但现在不在允许列表里的网站（装的时候再对一次）。不能 → why 说为什么
 * @param {any} last billfold-benefits-last.json 的内容（没有 → null） @param {Date} now @param {{ blockedNow?: string[], engine?: string, requiredHosts?: string[], scope?: string }} [o]
 * @returns {{ ok: boolean, why: string }}
 */
export function canInstall(last, now, { blockedNow = [], engine = '', requiredHosts = [], scope = 'all' } = {}) {
  if (!last || typeof last !== 'object') return { ok: false, why: '还没手动跑过一次核对：先跑 zsh tools/benefits-update.sh' };
  if (engine && (last.engine || 'claude') !== engine) return { ok: false, why: `最近一次使用 ${last.engine || 'claude'}，当前选择 ${engine}：切换助手后要用新助手重新跑通全部范围` };
  if (last.status !== 'success' && last.status !== 'partial') {
    return { ok: false, why: `最近一次核对是 ${last.status}（${last.reason || ''}）：要先手动跑通一次完整的核对（success 或 partial）再装` };
  }
  if (scope === 'held') {
    if (last.testsSkipped) return { ok: false, why: '最近一次是试跑执行器（没跑整套测试）：要先正式跑一次再装' };
    if (!['all', 'subset'].includes(last.scope) || !last.run || !Array.isArray(last.missing) || last.missing.length
      || !(last.expected + (last.shared || 0) > 0) || last.testsSkipped || last.testsPassed === false
      || last.resultsComplete === false || (!last.commit && !last.nothing)) {
      return { ok: false, why: '需要一次名单无遗漏、通过测试并提交（或确认无改动）的真实单批核对；不要求跑全库' };
    }
    const at = Date.parse(last.at);
    if (!Number.isFinite(at) || at > now.getTime() || (now.getTime() - at) / 86400000 > MAX_AGE_DAYS) return { ok: false, why: '真实核对记录已过期或日期无效，先手动核对一小批' };
    return { ok: true, why: '已验证助手能完成真实单批运行；尚未证明所有持有产品或所有网站均已核实' };
  }
  if (last.scope !== 'all') return { ok: false, why: '最近一次只核对了指定的几张（部分范围）：要先跑一次资料库全部的核对再装' };
  if (last.complete !== true || (Array.isArray(last.missing) && last.missing.length) || !last.run) {
    return { ok: false, why: '最近一次的结果不完整（有卡没有结果，或者没有运行标识）：要先跑一次每张卡都有结果的核对再装' };
  }
  if (last.testsSkipped) return { ok: false, why: '最近一次是试跑执行器（没跑整套测试）：要先正式跑一次再装' };
  // 任务要用的网站都实际打开过、都读得到：只读到一两个就装上，每周跑出来的都是「打不开」
  if (!Array.isArray(last.hosts) || !last.hosts.length || !Array.isArray(last.unreadHosts)) {
    return { ok: false, why: '最近一次没有把任务要用的出处网站一个个打开过（旧版执行器的记录）：先用现在的执行器跑一次全部范围的核对' };
  }
  const list = (/** @type {string[]} */ a) => a.slice(0, 8).join('、') + (a.length > 8 ? ` 等 ${a.length} 个` : '');
  if (Array.isArray(last.blockedHosts) && last.blockedHosts.length) return { ok: false, why: `最近一次有出处网站不在允许列表里：${list(last.blockedHosts)}` };
  if (last.unreadHosts.length) return { ok: false, why: `最近一次有出处网站用正式任务的渠道打不开：${list(last.unreadHosts)}` };
  const newlyRequired = requiredHosts.filter(h => !(last.readHosts || []).includes(h));
  if (newlyRequired.length) return { ok: false, why: `当前要用的出处网站尚未由本次助手实际读到：${list(newlyRequired)}` };
  if (blockedNow.length) return { ok: false, why: `资料库现在要用的出处网站有的不在允许列表里：${list(blockedNow)}` };
  const at = Date.parse(last.at);
  if (!Number.isFinite(at) || (now.getTime() - at) / 86400000 > MAX_AGE_DAYS) return { ok: false, why: `最近一次跑通是 ${last.at || '很久以前'}：超过 ${MAX_AGE_DAYS} 天，再手动跑一次` };
  return { ok: true, why: '' };
}
const xml = (/** @type {any} */ x) => String(x).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;').replaceAll("'", '&apos;');
/**
 * 模板里的 __REPO__ 换成仓库的路径（路径里有 XML 特殊字符的不装：plist 会坏）。
 * launcher：专用启动程序的可执行文件——launchd 启动它（run），它再启动核对脚本；不设工作目录（「文稿」里的目录 launchd 进得去，启动器以外的程序读不了）
 * @param {string} template @param {string} repo
 */
export function plistFor(template, repo, { engine = 'codex', bin = '', scope = 'all', dataDir = path.resolve(repo, '..', 'billfold-data'), launcher = '' } = {}) {
  if (/[<>&"']/.test(repo)) throw new Error('仓库路径里有 < > & " \' 这些字，plist 写不了');
  if (scope === 'held') template = template.replace('    <key>Weekday</key>\n    <integer>1</integer>\n', '');
  if (launcher) {
    template = template.replace(/<key>ProgramArguments<\/key>\s*<array>[\s\S]*?<\/array>/, `<key>ProgramArguments</key>\n  <array>\n    <string>${xml(launcher)}</string>\n    <string>run</string>\n  </array>`)
      .replace(/\n\s*<key>WorkingDirectory<\/key>\s*<string>__REPO__<\/string>/, '');
  }
  return template.split('__SCOPE__').join(xml(scope)).split('__DATA__').join(xml(dataDir)).split('__REPO__').join(repo).split('__ENGINE__').join(engine).split('__BIN_ENV__').join(engine === 'codex' ? 'CODEX_BIN' : 'CLAUDE_BIN').split('__BIN__').join(xml(bin));
}
/**
 * launchctl print 的输出 → 加载了没有、状态、启动过几次（runs）、最近一次退出码（没退出过是 null）、launchd 把输出写到哪（stderr path）。
 * 只认顶层那几行（一个 tab 开头）：里面嵌套的 state = active 之类不算
 * @param {number} code 退出码 @param {string} out
 * @returns {{ loaded: boolean, state: string, program: string, runs: number | null, lastExit: number | null, errPath: string }}
 */
export function parsePrint(code, out) {
  if (code !== 0) return { loaded: false, state: '', program: '', runs: null, lastExit: null, errPath: '' };
  const top = (/** @type {string} */ key) => ((new RegExp('^\\t' + key + ' = ([^\\n]+)$', 'm').exec(out) || [])[1] || '').trim();
  const runs = /^\d+$/.test(top('runs')) ? Number(top('runs')) : null;
  const exit = top('last exit code');
  return { loaded: true, state: top('state'), program: top('program'), runs, lastExit: /^-?\d+$/.test(exit) ? Number(exit) : null, errPath: top('stderr path') };
}

/**
 * launchd 输出文件里最近一次失败的原因（最多 3 行，家目录写成 ~）：权限、找不到文件或命令这类，status 用；别的输出（核对过程）不摘
 * @param {string} text @param {string} home
 */
export function launchErrors(text, home = os.homedir()) {
  const want = /Operation not permitted|can't open input file|No such file or directory|command not found|Permission denied|找不到 node|status=failed|Billfold Launcher：/;
  const lines = String(text).split('\n').map(l => l.trim()).filter(l => want.test(l)).map(l => l.split(home).join('~'));
  return [...new Set(lines)].slice(-3);
}

/**
 * 业务上的退出码（tools/benefits-run.mjs 的 EXIT）：拿到这些说明脚本真的跑起来了；别的（127 找不到脚本、126 不能执行、2 配置不对、被强行杀掉）算启动失败。
 * 130 / 143 是排班器收到停止信号（Ctrl-C、launchd 停任务）后存好「暂停」的进度再退出的，也算跑起来了
 */
const RAN = new Set([0, 3, 4, 5, 6, 7, 8, 130, 143]);
/**
 * 后台任务现在是哪一种（status 用，不联网、不碰 launchd）：
 *   not-installed 没装；running 正在核对（launchd 说在跑，或者每周任务的锁被活着的进程拿着）；never 尚未触发（launchd 一次都没启动过）；
 *   failed 启动失败（启动过、但退出码不是业务上的，或者跑完了却没写进度）；done 今天排到的都核对完了（旧的进度：本周已完成；gaps：有项目只核对了一部分）；
 *   pending 运行过、今天排到的还没做完（预算、用量到了、批次没跑成、取不到持有范围）。
 * 七天排班（进度 version 2）按今天：进度里今天的日子是今天、排到的都做完了才算 done；旧的（version 1）照「这一周」。
 * 不能光凭进度文件不存在就说没运行过：launchd 自己记着启动次数和退出码
 * @param {{ loaded: boolean, state?: string, runs?: number | null, lastExit?: number | null, weekly?: any, lockAlive?: boolean, week?: string, day?: string }} o
 * @returns {{ kind: 'not-installed' | 'running' | 'never' | 'failed' | 'done' | 'pending', exit?: number | null, noProgress?: boolean, gaps?: boolean, daily?: boolean }}
 */
export function launchStatus({ loaded, state = '', runs = null, lastExit = null, weekly = null, lockAlive = false, week = '', day = '' }) {
  if (!loaded) return { kind: 'not-installed' };
  if (state === 'running' || lockAlive) return { kind: 'running' };
  if (!runs) return { kind: 'never' };
  if (lastExit == null || !RAN.has(lastExit)) return { kind: 'failed', exit: lastExit };
  if (!weekly) return { kind: 'failed', exit: lastExit, noProgress: true };
  if (weekly.version === 2) {
    const today = weekly.today && (!day || weekly.today.date === day);
    // 有缺口看排班里的项目（最近一次不是完整成功、从来没尝试过的），不看今天这几批：今天没有到期的不等于都核实了
    const gaps = weekly.items ? gapsOf(weekly) : Number(weekly.gaps) || 0;
    return today && weekly.finished ? { kind: 'done', exit: lastExit, gaps: gaps > 0, gapCount: gaps, idle: weekly.status === 'idle', daily: true } : { kind: 'pending', exit: lastExit, daily: true };
  }
  if (weekly.finished && (!week || weekly.week === week)) return { kind: 'done', exit: lastExit, gaps: weekly.status === 'partial' };
  return { kind: 'pending', exit: lastExit };
}
/** 一个数加上千分位 @param {number} n */
const big = n => Number(n).toLocaleString('en-US');
/**
 * 七天排班的几行（status 用，只读进度文件和预算文件，不联网）：今天的计划（排了几项、其中补账几项、做了几项、剩几项）、今天的调用额度
 * （每天最多几次、从哪来、用了几次、还剩几次、剩下的大约要几次，不够就照实说）、预算文件有没有问题、七天内的覆盖、逾期的（逾期几天、为什么）、
 * 今天的用量（CLI 报告的 tokens：不是剩余额度、不是费用；分项有才写）、预算和七天覆盖冲突。覆盖、逾期照今天现算
 * @param {any} w 进度文件 @param {string} today @param {{ state: string, file: string, errors: string[] } | null} [budgetNow] 现在的预算文件（readBudget；不给就不写）
 */
export function scheduleLines(w, today, budgetNow = null) {
  const out = [];
  const t = w.today && w.today.date === today ? w.today : null;
  const p = w.plan || {};
  const left = Array.isArray(w.pending) ? w.pending.length : '?';
  out.push(t ? `今天的计划：排了 ${p.picked ?? '?'} 项（正常每天 ${p.quota ?? '?'} 项；其中补账 ${p.catchUp ?? 0} 项，是排的时候已经逾期的），已核对 ${t.done.length} 项，剩 ${left} 项${w.reason ? '；' + w.reason : ''}`
    : `今天的计划：今天还没运行（最近一次 ${w.today ? w.today.date : '—'}${w.reason ? '：' + w.reason : ''}）`);
  if (t) {
    const from = p.paused ? '预算设成暂停（callsPerDay: 0）' : p.callsSet ? '预算文件写的' : `没设预算：按每天正常份额要的批数（每天 ${p.quota ?? '?'} 项、每批 ${p.batchSize ?? '?'} 项）`;
    out.push(`今天的调用额度：每天最多 ${p.callsPerDay ?? '?'} 次（${from}），已用 ${p.callsUsed ?? t.calls} 次，还剩 ${p.callsLeft ?? '?'} 次${p.remaining ? `；剩下的 ${p.remaining} 项大约要 ${p.needCalls} 次` : ''}。补账、失败重试也从这里面出，不会自动多调用`);
    if (p.todayNote) out.push(`  今天不够：${p.todayNote}`);
  }
  if (w.budget && w.budget.state === 'invalid') out.push(`预算文件有问题（${w.budget.file || '?'}）：${(w.budget.errors || []).join('；')}；那一次没有调用模型`);
  if (budgetNow) {
    if (budgetNow.state === 'invalid') out.push(`现在的预算文件有问题（${tildeOf(budgetNow.file)}）：${budgetNow.errors.join('；')}；改好以前每天都不调用模型（不换成默认的）`);
    else if (w.budget && w.budget.state === 'invalid') out.push(`现在的预算文件${budgetNow.state === 'default' ? '不在了：下一次唤醒用默认的' : '检查通过：下一次唤醒按它'}`);
  }
  // 覆盖、逾期照今天现算（存着的是上次运行时的：Mac 几天没开，存着的数看不出逾期）
  const c = w.items ? coverageOf(w, today) : w.coverage;
  if (c) out.push(`七天覆盖：共 ${c.total} 项，7 天内尝试过 ${c.fresh} 项，逾期 ${c.overdue} 项${c.never ? `，从来没尝试过 ${c.never} 项` : ''}；完整核实成功过的 ${c.verified} 项（尝试过不等于核实了）`);
  // 商家：只排和持有的卡有关的；没设调用次数时默认的次数按总数算，因为商家变多了要照实说
  const k = p.kinds;
  if (k && k.merchants) {
    const more = !p.callsSet && !p.paused && typeof p.needNoMerchants === 'number' && typeof p.need === 'number' && p.need > p.needNoMerchants;
    out.push(`  其中卡 ${k.cards} 项、共用实体 ${k.shared} 项、商家 ${k.merchants} 项（只排和持有的卡有关的商家）${more ? `；没设预算时每天的调用次数按总数算，算上商家从 ${p.needNoMerchants} 次变成 ${p.need} 次（不想多调用就在预算文件写 callsPerDay）` : ''}`);
  }
  const od = w.items ? overdueOf(w, today) : Array.isArray(w.overdue) ? w.overdue : [];
  if (od.length) {
    /** @type {Record<string, number>} */
    const by = {};
    for (const x of od) for (const why of x.whys || [x.why]) by[why] = (by[why] || 0) + 1;
    out.push(`  逾期：最久 ${od[0].days} 天；原因：${Object.entries(by).map(([why, n]) => `${/** @type {any} */ (WHY_OVERDUE)[why] || why}（${n} 项）`).join('；')}（照实记着，先补做，不会悄悄拉长周期）`);
  }
  if (t) {
    const u = t.usage || {};
    const parts = [u.input != null ? `输入 ${big(u.input)}` : '', u.cachedInput != null ? `其中缓存输入 ${big(u.cachedInput)}` : '', u.output != null ? `输出 ${big(u.output)}` : ''].filter(Boolean);
    const unreported = (u.calls || 0) - (u.reported || 0);
    out.push(`今天的用量：调用助手 ${t.calls} 次；CLI 报告的 tokens 合计 ${big(u.total || 0)}${parts.length ? `（${parts.join('，')}）` : '（CLI 只报了合计，分不出输入、缓存、输出）'}${unreported > 0 ? `；有 ${unreported} 次没报告用量，合计偏少` : ''}。这是 CLI 报告的用量，不是套餐剩下多少，也不是费用`);
  }
  out.push(`预算：每批 ${p.batchSize ?? '?'} 项；每天最多调用 ${p.callsPerDay ?? '?'} 次${p.paused ? '（暂停）' : p.callsSet ? '' : '（没设，默认）'}${p.tokensPerDay ? `、累计 ${big(p.tokensPerDay)} tokens` : '，用量不设上限'}。每批开始之前看，到了就停、保存进度；单次调用可能超出，不是精确的硬上限`);
  if (p.conflict) out.push(`  预算和七天覆盖冲突：${p.conflict}`);
  out.push(...reviewHoldLines(Object.keys(w.items || {}), today));
  return out;
}
/** 退出码是什么意思（启动失败那几种；77、78、64 是专用启动程序自己的） @param {number | null | undefined} code */
const exitMeaning = code => (code === 127 ? '：找不到要运行的脚本或命令（常见原因：没有读取所在文件夹的权限）'
  : code === 126 ? '：脚本不能执行' : code === 2 ? '：配置不对（比如找不到 node）'
    : code === 77 ? '：启动器没拿到文件夹授权，或者用了授权也读不到项目' : code === 78 ? '：启动器找不到核对脚本或启动不了 zsh' : code === 64 ? '：启动器的参数不对'
      : code != null && code > 128 ? `：被信号 ${code - 128} 终止` : '');
/**
 * 后台状态那一行
 * @param {ReturnType<typeof launchStatus>} ls @param {{ runs?: number | null, lastExit?: number | null }} s
 */
export function statusText(ls, s) {
  const runsText = s.runs != null ? `launchd 启动过 ${s.runs} 次${s.lastExit != null ? `，最近一次退出码 ${s.lastExit}` : ''}` : '';
  return {
    'not-installed': '没装（launchd 里没有这个任务）',
    running: '正在核对',
    // launchd 的启动次数在重新登录、重装后从 0 算：以前跑过的看下面的进度
    never: '尚未触发（这次登录或安装以来 launchd 还没启动过它）',
    failed: `启动失败（${runsText}${ls.noProgress ? '，但没有写下进度' : exitMeaning(ls.exit)}）`,
    done: ls.daily ? `${ls.idle ? '今天没有到期的项目' : '今天排到的已核对完'}（${runsText}）；${ls.gaps ? `持有范围里有 ${ls.gapCount} 项最近一次只核对了一部分、没成功或还没尝试过，看核对结果` : '持有范围里的都完整核对成功了'}`
      : ls.gaps ? `本周已完成，有缺口（${runsText}；有项目只核对了一部分，看核对结果）` : `本周已完成，没有缺口（${runsText}）`,
    pending: ls.daily ? `运行过，今天排到的还没核对完（${runsText}）` : `运行过，本周还没完成（${runsText}）`,
  }[ls.kind];
}
/** launchd 输出里有「Operation not permitted」而且是「文稿」等受保护的文件夹：macOS 隐私保护挡住了 @param {string[]} errors */
export const privacyBlocked = errors => errors.some(l => /Operation not permitted/.test(l)) || errors.some(l => /can't open input file: ~\/(Documents|Desktop|Downloads)\//.test(l));

/**
 * 安装：能装才写 plist、交给 launchd，launchctl print 看得到才算装上。没装成就把刚写的 plist 删掉——留在 LaunchAgents 里，
 * 下次登录 launchd 会自己加载它，嘴上说没装成、实际却装上了（在 Claude Code 的沙盒里跑就是这样：bootstrap 被挡，退出码 5）
 * @param {{ last: any, now: Date, template: string, root: string, plist: string, domain: string, blockedNow?: string[],
 *   launchctl: (...args: string[]) => { status: number | null, stdout?: string, stderr?: string }, engine?: string, bin?: string, requiredHosts?: string[], scope?: string }} o
 * @returns {{ code: number, msg: string }}
 */
export function install({ last, now, template, root, plist, domain, launchctl, blockedNow = [], engine = '', bin = '', requiredHosts = [], scope = 'all', dataDir, launcher = '', launcherCheck = null }) {
  const can = canInstall(last, now, { blockedNow, engine, requiredHosts, scope });
  if (!can.ok) return { code: 1, msg: '没装：' + can.why };
  // 项目在受保护的文件夹里：专用启动程序编好、授权了、后台诊断通过才装，不然每天 9:23 都是启动失败
  if (launcherCheck && !launcherCheck.ok) return { code: 1, msg: '没装：' + launcherCheck.why };
  fs.mkdirSync(path.dirname(plist), { recursive: true });
  fs.writeFileSync(plist, plistFor(template, root, { engine: engine || 'codex', bin, scope, dataDir, launcher }));
  launchctl('bootout', `${domain}/${LABEL}`);
  const b = launchctl('bootstrap', domain, plist);
  const p = launchctl('print', `${domain}/${LABEL}`);
  const s = parsePrint(p.status ?? 1, String(p.stdout || ''));
  if (b.status !== 0 || !s.loaded) {
    fs.rmSync(plist, { force: true });
    return { code: 1, msg: `没装成：launchctl bootstrap 退出码 ${b.status}${b.stderr ? '：' + String(b.stderr).trim() : ''}；launchctl print 看不到它，plist 已经删掉（以前装的也停了）。`
      + '在 Claude Code 里跑会被沙盒挡住，请在「终端」里自己跑 node tools/benefits-install.mjs' };
  }
  return { code: 0, msg: `装好了，launchd 已加载（state = ${s.state || '?'}${launcher ? '，由 Billfold Launcher 启动' : ''}）：${scope === 'held' ? '只核对持有范围，每天 9:23 按七天排班分批核对（每一项距上次尝试不超过 7 天，今天排到的做完就不再调用模型）；不代表已全部核实' : '每周一 9:23 跑一次（Mac 睡着就醒来以后补跑）'}。记录在 ~/Library/Logs/billfold-benefits.log` };
}

// ---------- 专用启动程序（Billfold Launcher） ----------

export const LAUNCHER_ID = 'com.billfold.launcher';
export const LAUNCHER_NAME = 'Billfold Launcher';
const LAUNCHER_EXE = 'billfold-launcher';
export const DIAG_FILE = 'billfold-launcher-diagnose.json';
export const LAUNCHER_LAST = 'billfold-launcher-last.json';
const LAUNCHER_SRC = path.join(ROOT, 'tools', 'launcher', 'BillfoldLauncher.swift');

/**
 * 启动器放在哪：~/Library/Application Support/Billfold Launcher/（不在「文稿」里，launchd 要能直接启动它）；书签也存在这里。
 * 测试用 BILLFOLD_LAUNCHER_HOME 换到临时目录（启动器自己也认这个变量）
 */
export function launcherPaths(home = os.homedir(), dirOverride = process.env.BILLFOLD_LAUNCHER_HOME) {
  const dir = dirOverride || path.join(home, 'Library', 'Application Support', LAUNCHER_NAME);
  const app = path.join(dir, LAUNCHER_NAME + '.app');
  return { dir, app, exe: path.join(app, 'Contents', 'MacOS', LAUNCHER_EXE), info: path.join(app, 'Contents', 'Info.plist'), folders: path.join(dir, 'folders.json') };
}
/** @param {string} text */
export const sourceHash = text => createHash('sha256').update(text).digest('hex').slice(0, 16);
/** 编出来的启动器是哪一份源码（Info.plist 里记着） @param {string} info */
export function appHash(info) {
  try { return (/<key>BillfoldSourceHash<\/key>\s*<string>([0-9a-f]+)<\/string>/.exec(fs.readFileSync(info, 'utf8')) || [])[1] || ''; } catch { return ''; }
}
/**
 * 启动器的 Info.plist：自己的应用标识；LSUIElement 不在程序坞出现；「文稿」权限对话框里写为什么要
 * @param {string} hash
 */
export function launcherInfoPlist(hash) {
  const kv = (/** @type {string} */ k, /** @type {string} */ v) => `  <key>${k}</key>\n  <string>${xml(v)}</string>\n`;
  return '<?xml version="1.0" encoding="UTF-8"?>\n<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">\n<plist version="1.0">\n<dict>\n'
    + kv('CFBundleIdentifier', LAUNCHER_ID) + kv('CFBundleName', LAUNCHER_NAME) + kv('CFBundleDisplayName', LAUNCHER_NAME) + kv('CFBundleExecutable', LAUNCHER_EXE)
    + kv('CFBundlePackageType', 'APPL') + kv('CFBundleShortVersionString', '1.0') + kv('CFBundleVersion', hash) + kv('LSMinimumSystemVersion', '13.0')
    + '  <key>LSUIElement</key>\n  <true/>\n'
    + kv('NSDocumentsFolderUsageDescription', '钱夹的后台核对要读写 billfold 和 billfold-data 两个文件夹。')
    + kv('BillfoldSourceHash', hash) + '</dict>\n</plist>\n';
}
// 没有这个权限，不在沙盒里的程序也存不了「安全范围书签」（系统直接报缺这个 entitlement）；它不给任何文件访问，访问还是要用户选文件夹
export const LAUNCHER_ENTITLEMENTS = '<?xml version="1.0" encoding="UTF-8"?>\n<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">\n'
  + '<plist version="1.0">\n<dict>\n  <key>com.apple.security.files.bookmarks.app-scope</key>\n  <true/>\n</dict>\n</plist>\n';

/** @param {any} r */
const tailOf = r => String((r && (r.stderr || r.error?.message)) || '').trim().split('\n').slice(-3).join(' ').slice(0, 300);
/**
 * 编译、签名启动器（本机 ad-hoc 签名，应用标识 com.billfold.launcher）。源码没变、已经编过就不动：
 * 重新编译会换掉签名，系统给的授权、书签可能就认不出来了，要重新 authorize
 * @param {{ src?: string, paths?: ReturnType<typeof launcherPaths>, force?: boolean, run?: (cmd: string, args: string[]) => any }} [o]
 * @returns {{ code: number, built: boolean, hash: string, msg: string }}
 */
export function buildLauncher({ src = LAUNCHER_SRC, paths = launcherPaths(), force = false, run = (cmd, args) => spawnSync(cmd, args, { encoding: 'utf8' }) } = {}) {
  const hash = sourceHash(fs.readFileSync(src, 'utf8'));
  const cur = appHash(paths.info);
  if (!force && cur === hash && fs.existsSync(paths.exe)) return { code: 0, built: false, hash, msg: '启动器已经是最新的，没有重新编译（原来的授权不受影响）' };
  fs.mkdirSync(paths.dir, { recursive: true });
  // 在目标目录旁边编，最后一步改名换上（同一个磁盘，换的那一下不会只换一半）
  const tmp = fs.mkdtempSync(path.join(paths.dir, '.build-'));
  try {
    const app = path.join(tmp, LAUNCHER_NAME + '.app'), macos = path.join(app, 'Contents', 'MacOS');
    fs.mkdirSync(macos, { recursive: true });
    const c = run('swiftc', ['-O', '-o', path.join(macos, LAUNCHER_EXE), src]);
    if (c.status !== 0) return { code: 1, built: false, hash, msg: `编译失败：${tailOf(c)}（要有 Xcode 命令行工具：xcode-select --install）` };
    fs.writeFileSync(path.join(app, 'Contents', 'Info.plist'), launcherInfoPlist(hash));
    const ent = path.join(tmp, 'entitlements.plist');
    fs.writeFileSync(ent, LAUNCHER_ENTITLEMENTS);
    const sig = run('codesign', ['--force', '--sign', '-', '--identifier', LAUNCHER_ID, '--entitlements', ent, app]);
    if (sig.status !== 0) return { code: 1, built: false, hash, msg: '签名失败：' + tailOf(sig) };
    const ver = run('codesign', ['--verify', '--strict', app]);
    if (ver.status !== 0) return { code: 1, built: false, hash, msg: '签名校验没过：' + tailOf(ver) };
    const old = paths.app + '.old';
    fs.rmSync(old, { recursive: true, force: true });
    if (fs.existsSync(paths.app)) fs.renameSync(paths.app, old);
    fs.renameSync(app, paths.app);
    fs.rmSync(old, { recursive: true, force: true });
    return { code: 0, built: true, hash, msg: cur ? '重新编译了启动器：签名换了，要重新运行 authorize，再跑 diagnose' : '编好了启动器：下一步 node tools/benefits-install.mjs authorize' };
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
}

/** 项目或私人数据在 macOS 隐私保护的文件夹里（文稿、桌面、下载、iCloud 云盘）：launchd 直接启动的程序读不了，要专用启动程序 @param {string[]} dirs @param {string} home */
export function needsLauncher(dirs, home = os.homedir()) {
  const guarded = ['Documents', 'Desktop', 'Downloads', 'Library/Mobile Documents'].map(d => path.join(home, d));
  return dirs.some(d => guarded.some(g => d === g || d.startsWith(g + path.sep)));
}

/**
 * 启动器现在什么样（只读文件，不联网、不启动它）：编了没有、是哪一份源码、授权了哪两个文件夹（只取路径，不取书签）、最近一次诊断和运行
 * @param {{ paths?: ReturnType<typeof launcherPaths>, logDir: string, src?: string }} o
 */
export function launcherState({ paths = launcherPaths(), logDir, src = LAUNCHER_SRC }) {
  const readJ = (/** @type {string} */ f) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return null; } };
  const f = readJ(paths.folders);
  let srcHash = '';
  try { srcHash = sourceHash(fs.readFileSync(src, 'utf8')); } catch { srcHash = ''; }
  return {
    built: fs.existsSync(paths.exe), hash: appHash(paths.info), srcHash, exe: paths.exe, app: paths.app,
    folders: f ? { repo: f.repo?.path || '', data: f.data?.path || '', at: f.at || '', build: f.build || '' } : null,
    diag: readJ(path.join(logDir, DIAG_FILE)), last: readJ(path.join(logDir, LAUNCHER_LAST)),
  };
}

/**
 * 能不能让 launchd 用启动器跑：编好了（是现在的源码）、授权的就是这两个文件夹（给的是现在这一份启动器）、授权以后 launchd 启动的诊断通过了
 * @param {ReturnType<typeof launcherState>} st @param {{ repo: string, data: string }} want
 * @returns {{ ok: boolean, why: string }}
 */
export function launcherReady(st, { repo, data }) {
  if (!st.built) return { ok: false, why: '项目在受保护的文件夹里，要先编译专用启动程序：node tools/benefits-install.mjs launcher' };
  if (st.srcHash && st.hash !== st.srcHash) return { ok: false, why: '启动器的源码改过、还没重新编译：node tools/benefits-install.mjs launcher（重新编译以后要重新 authorize）' };
  if (!st.folders) return { ok: false, why: '还没授权文件夹：node tools/benefits-install.mjs authorize' };
  if (st.folders.repo !== repo || st.folders.data !== data) return { ok: false, why: '授权的文件夹和现在的项目、私人数据不是同一个：重新 authorize' };
  if (st.folders.build !== st.hash) return { ok: false, why: '授权是给以前那一份启动器的：重新 authorize' };
  const d = st.diag;
  if (!d) return { ok: false, why: '还没跑后台诊断：node tools/benefits-install.mjs diagnose' };
  if (d.context !== 'background') return { ok: false, why: '最近一次诊断不是 launchd 启动的：跑 node tools/benefits-install.mjs diagnose' };
  if (d.build !== st.hash || !(Date.parse(d.at) >= Date.parse(st.folders.at))) return { ok: false, why: '最近一次后台诊断早于现在的启动器或授权：再跑一次 diagnose' };
  if (!d.ok) return { ok: false, why: '最近一次后台诊断没通过：' + diagnoseVerdict(d).text };
  return { ok: true, why: '' };
}

const WHO = /** @type {Record<string, string>} */ ({ launcher: '启动器自己', zsh: 'zsh', node: 'Node', git: 'Git', codex: 'Codex', claude: 'Claude' });
const VIA = /** @type {Record<string, string>} */ ({ self: '', launcher: '（启动器直接启动）', node: '（启动器 → Node）', 'zsh-node': '（核对脚本：启动器 → zsh → Node）' });
const WHAT = /** @type {Record<string, string>} */ ({
  folders: '文件夹授权', 'no-bookmark': '不用书签读项目', 'start-access': '用书签', 'repo-dir': '进入项目目录', 'program-files': '读程序文件', 'data-dir': '打开 billfold-data',
  'data-git': '打开 billfold-data 的 Git 信息', found: '找到程序', version: '能运行', 'repo-read': '读项目', 'repo-status': '读项目工作区', 'data-read': '读 billfold-data',
  'data-upstream': '上游分支', 'data-file': '上游里有同步文件', run: '运行诊断',
});
/** @param {any[]} list */
const whoList = list => [...new Set(list.map(c => WHO[c.who] || c.who))].join('、');
/**
 * 诊断的结论（一句话）：通过（靠的是选文件夹，还是启动器本身已有「文稿」/ 完全磁盘访问权限）、书签在后台不起作用、子进程读不到、找不到程序
 * @param {any} r billfold-launcher-diagnose.json 的内容
 * @returns {{ kind: 'none' | 'ok' | 'not-authorized' | 'bookmark-blocked' | 'missing' | 'children-blocked' | 'other', text: string }}
 */
export function diagnoseVerdict(r) {
  if (!r) return { kind: 'none', text: '还没跑过诊断' };
  const c = Array.isArray(r.checks) ? r.checks : [];
  const bad = c.filter(x => x.ok === false && x.what !== 'no-bookmark');
  const pre = c.find(x => x.what === 'no-bookmark');
  if (c.some(x => x.what === 'folders' && x.ok === false)) return { kind: 'not-authorized', text: '文件夹授权用不了：重新运行 node tools/benefits-install.mjs authorize' };
  const unknown = c.filter(x => x.ok === null);
  if (!bad.length) {
    const how = pre?.ok ? '不用书签也读得到，说明 Billfold Launcher 本身已经有「文稿」或完全磁盘访问权限，不只是靠选文件夹'
      : '靠的是选文件夹的授权（只限这两个文件夹），并且传给了它启动的程序';
    return { kind: 'ok', text: `全部读得到；${how}${unknown.length ? `；${whoList(unknown)} 有 ${unknown.length} 项没能试` : ''}` };
  }
  if (bad.some(x => x.who === 'launcher')) return { kind: 'bookmark-blocked', text: '启动器自己用书签也读不到：选文件夹的授权在这里不起作用' };
  const missing = bad.filter(x => x.what === 'found');
  if (missing.length) return { kind: 'missing', text: `找不到 ${whoList(missing)}` };
  const blocked = bad.filter(x => denies(x.note || '') || /超时/.test(x.note || ''));
  if (blocked.length) return { kind: 'children-blocked', text: `启动器自己读得到，但它启动的 ${whoList(blocked)} 读不到：选文件夹的授权没有传给这些子进程` };
  return { kind: 'other', text: `有 ${bad.length} 项没通过：${whoList(bad)}` };
}
/**
 * 诊断的每一项，按「谁（经谁启动）」分行：✓ 读得到、✗ 没通过（带原因）、？没能试
 * @param {any} r @returns {string[]}
 */
export function diagnoseLines(r) {
  if (!r) return [];
  /** @type {Map<string, string[]>} */
  const rows = new Map();
  for (const c of Array.isArray(r.checks) ? r.checks : []) {
    const key = (WHO[c.who] || c.who) + (VIA[c.via] ?? `（${c.via}）`);
    const mark = c.ok === true ? '✓' : c.ok === false ? '✗' : '？';
    // 不用书签那一项读不到是正常的，不打叉
    const item = c.what === 'no-bookmark' ? `${WHAT[c.what]}：${c.ok ? '读得到' : '读不到（正常）'}` : `${WHAT[c.what] || c.what} ${mark}${c.ok !== true && c.note ? `（${c.note}）` : ''}`;
    rows.set(key, [...(rows.get(key) || []), item]);
  }
  return [...rows].map(([k, v]) => `${k}：${v.join('、')}`);
}
/**
 * 只跑诊断的临时 launchd 任务：和每天 9:23 那个一样由 launchd 启动启动器（同样的环境变量），但只跑一次 diagnose，不定时、不常驻
 * @param {{ exe: string, env: Record<string, string>, log: string, label?: string }} o
 */
export function diagnosePlist({ exe, env, log, label = LABEL + '.diagnose' }) {
  const vars = Object.entries(env).map(([k, v]) => `    <key>${xml(k)}</key>\n    <string>${xml(v)}</string>\n`).join('');
  return '<?xml version="1.0" encoding="UTF-8"?>\n<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">\n<plist version="1.0">\n<dict>\n'
    + `  <key>Label</key>\n  <string>${xml(label)}</string>\n  <key>ProgramArguments</key>\n  <array>\n    <string>${xml(exe)}</string>\n    <string>diagnose</string>\n  </array>\n`
    + `  <key>EnvironmentVariables</key>\n  <dict>\n${vars}  </dict>\n  <key>RunAtLoad</key>\n  <true/>\n`
    + `  <key>StandardOutPath</key>\n  <string>${xml(log)}</string>\n  <key>StandardErrorPath</key>\n  <string>${xml(log)}</string>\n</dict>\n</plist>\n`;
}
/**
 * 后台诊断：交给 launchd 跑一次启动器的 diagnose（和正式任务同样的启动方式），等它写出这一次的结果，再把临时任务卸掉、plist 删掉。
 * 不联网、不启动模型、不读私人记录（这些由启动器和 tools/background-check.mjs 保证）
 * @param {{ exe: string, env: Record<string, string>, logDir: string, domain: string, launchctl: (...args: string[]) => { status: number | null, stderr?: string },
 *   now?: () => number, sleep?: (ms: number) => void, timeoutMs?: number, tmpDir?: string }} o
 * @returns {{ code: number, report: any, msg: string }}
 */
export function runDiagnose({ exe, env, logDir, domain, launchctl, now = Date.now, sleep = ms => { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms); }, timeoutMs = 600_000, tmpDir = os.tmpdir() }) {
  const label = LABEL + '.diagnose';
  const dir = fs.mkdtempSync(path.join(tmpDir, 'billfold-diagnose-'));
  const plist = path.join(dir, label + '.plist');
  const file = path.join(logDir, DIAG_FILE);
  const start = now();
  fs.writeFileSync(plist, diagnosePlist({ exe, env, log: path.join(dir, 'launchd.log') }));
  let got = false;
  try {
    launchctl('bootout', `${domain}/${label}`);
    const b = launchctl('bootstrap', domain, plist);
    if (b.status !== 0) return { code: 1, report: null, msg: `交给 launchd 没成功（bootstrap 退出码 ${b.status}${b.stderr ? '：' + String(b.stderr).trim() : ''}）；在 Claude Code 里跑会被沙盒挡住，请在「终端」里跑` };
    while (now() - start < timeoutMs) {
      let r = null;
      try { r = JSON.parse(fs.readFileSync(file, 'utf8')); } catch { r = null; }
      // 秒级时间，多给一秒的余量
      if (r && Date.parse(r.at) >= start - 1000) { got = true; return { code: r.ok ? 0 : 1, report: r, msg: '' }; }
      sleep(1000);
    }
    return { code: 1, report: null, msg: `等了 ${Math.round(timeoutMs / 1000)} 秒没有诊断结果：可能在等系统的权限对话框，或者启动器启动不了（看 ${path.join(dir, 'launchd.log')}）` };
  } finally {
    launchctl('bootout', `${domain}/${label}`);
    // 没等到结果的留着 launchd 的输出（上面的提示里写了在哪），等到了就整个删掉
    fs.rmSync(got ? dir : plist, { recursive: true, force: true });
  }
}

const uid = () => String(process.getuid ? process.getuid() : '');
const plistPath = () => path.join(os.homedir(), 'Library', 'LaunchAgents', LABEL + '.plist');
// BILLFOLD_LOG_DIR：和执行器一样（试跑时记录在别处）
const lastPath = () => path.join(process.env.BILLFOLD_LOG_DIR || path.join(os.homedir(), 'Library', 'Logs'), 'billfold-benefits-last.json');
/** @param {string[]} args */
const launchctl = (...args) => spawnSync('launchctl', args, { encoding: 'utf8' });
function readLast() {
  try { return JSON.parse(fs.readFileSync(lastPath(), 'utf8')); } catch (e) { return null; }
}
/**
 * 资料库现在全部范围要用的出处网站、哪些不在本机的允许列表里（没有本机网络设置 → known false，不知道）
 * @returns {Promise<{ hosts: string[], blocked: string[], known: boolean }>}
 */
async function sourcesNow(engine, scope = 'all') {
  const run = await import('./benefits-run.mjs');
  const cc = await import('./catalog-checks.mjs');
  const m = await import('../src/data/catalog.js');
  const cat = { cards: m.CARDS, programs: m.PROGRAMS, issuers: m.ISSUERS, deposits: m.DEPOSITS || [], merchants: m.MERCHANTS || [] };
  const ent = cc.entitiesOf(cat);
  const plan = scope === 'held' ? (() => { const h = readHeldPlan(ROOT); if (!h.ids.length) throw new Error('备份中没有已关联的在用产品，不能安装持有范围任务'); return { expected: h.cards, shared: h.shared, unlinked: h.unlinked, source: h.source }; })() : run.planScope(m.CARDS.map((/** @type {any} */ c) => c.id), [], null, { all: Object.keys(ent), of: () => [] });
  const urls = run.neededUrls(cat, plan);
  const dataDir = process.env.BILLFOLD_DATA || path.join(ROOT, '..', 'billfold-data');
  const net = run.networkCheck(urls, engine === 'claude' ? run.allowTextOf(run.readNetworkConfig(process.env.BILLFOLD_NETWORK || path.join(dataDir, 'benefits-network.json'), ROOT, os.homedir())) : null);
  return { hosts: [...new Set(urls.map(run.hostOf))].sort(), blocked: [...new Set(net.blocked.map(run.hostOf))].sort(), known: net.known, unlinked: plan.unlinked || 0, source: plan.source || '' };
}
function printStatus() {
  const p = launchctl('print', `gui/${uid()}/${LABEL}`);
  return parsePrint(p.status ?? 1, String(p.stdout || ''));
}
const dataDirNow = () => process.env.BILLFOLD_DATA || path.resolve(ROOT, '..', 'billfold-data');
/** 启动器的几行（status、check 用；只读文件） @param {ReturnType<typeof launcherState>} st */
function launcherLines(st) {
  const out = [];
  out.push(`专用启动程序：${!st.built ? '没编译' : `${tildeOf(st.app)}（${LAUNCHER_ID}，源码 ${st.hash}${st.srcHash && st.hash !== st.srcHash ? '；源码改过，还没重新编译' : ''}）`}`);
  if (st.built) out.push(`文件夹授权：${st.folders ? `${tildeOf(st.folders.repo)}、${tildeOf(st.folders.data)}（${st.folders.at}${st.folders.build !== st.hash ? '；是给以前那一份启动器的，要重新 authorize' : ''}）` : '还没有（node tools/benefits-install.mjs authorize）'}`);
  if (st.diag) {
    const v = diagnoseVerdict(st.diag);
    out.push(`最近一次诊断：${st.diag.at}（${st.diag.context === 'background' ? 'launchd 启动' : '前台'}）${st.diag.ok ? '通过' : '没通过'}：${v.text}`);
    if (!st.diag.ok) for (const l of diagnoseLines(st.diag)) out.push('  ' + l);
    if (nextStep(v.kind)) out.push('  ' + nextStep(v.kind));
  } else if (st.built) out.push('最近一次诊断：还没跑（node tools/benefits-install.mjs diagnose）');
  if (st.last) out.push(`启动器最近一次运行：${st.last.at}，${st.last.phase === 'running' ? '还在跑' : `退出码 ${st.last.exit}`}${st.last.reason ? '：' + st.last.reason : ''}`);
  return out;
}
const tildeOf = (/** @type {string} */ p) => String(p || '').split(os.homedir()).join('~');
/** 选文件夹的授权不够时的下一步（系统设置由用户自己改，这里只说怎么改） @param {string} kind */
const nextStep = kind => (['children-blocked', 'bookmark-blocked'].includes(kind)
  ? '下一步（由你在系统设置里改，改完再跑 diagnose）：隐私与安全性 → 文件与文件夹 → Billfold Launcher → 打开「文稿」；或者完全磁盘访问权限里加 Billfold Launcher（仍是广泛权限：它和它启动的程序能读整个磁盘）。详见 README「每周自动跑」'
  : '');

async function main(argv) {
  const cmd = argv[0] || 'install';
  const scope = 'held';
  const last = readLast();
  const engine = selectedEngine();
  const bin = agentBinary(engine);
  if (cmd === 'status') {
    const s = printStatus();
    const logDir = path.dirname(lastPath());
    let weekly = null;
    try { weekly = JSON.parse(fs.readFileSync(path.join(logDir, WEEKLY_FILE), 'utf8')); } catch { weekly = null; }
    // 每周任务的锁：被活着的进程拿着就是正在核对
    let lockAlive = false;
    try { const pid = Number(fs.readFileSync(path.join(logDir, 'billfold-benefits-weekly.lock', 'pid'), 'utf8')); if (pid) { process.kill(pid, 0); lockAlive = true; } } catch (e) { lockAlive = /** @type {any} */ (e).code === 'EPERM'; }
    let errors = /** @type {string[]} */ ([]);
    try { if (s.errPath) errors = launchErrors(fs.readFileSync(s.errPath, 'utf8').split('\n').slice(-60).join('\n')); } catch { errors = []; }
    const ls = launchStatus({ ...s, weekly, lockAlive, week: weekOf(new Date()), day: dayOf(new Date()) });
    const viaLauncher = path.basename(s.program) === path.basename(launcherPaths().exe);
    console.log('后台状态：' + statusText(ls, s));
    if (ls.kind === 'failed' && errors.length) for (const l of errors) console.log('  ' + l);
    if (ls.kind === 'failed' && privacyBlocked(errors)) console.log(viaLauncher ? '  原因：启动器或它启动的程序读不到「文稿」里的文件夹；跑 node tools/benefits-install.mjs diagnose 看是哪一层（README「每周自动跑」）'
      : '  原因：launchd 直接启动的 /bin/zsh 没有读取「文稿」文件夹的权限（macOS 隐私保护）；改用专用启动程序，步骤见 README「每周自动跑」');
    if (s.loaded) console.log(`启动方式：${viaLauncher ? '专用启动程序 Billfold Launcher' : s.program ? `${s.program}（launchd 直接启动）` : '?'}`);
    const st = launcherState({ logDir });
    if (viaLauncher || st.built || needsLauncher([ROOT, dataDirNow()])) for (const l of launcherLines(st)) console.log(l);
    console.log('计划范围：只核对未关闭、已关联的卡和账户及关联资料（每次运行前从私人同步仓库取远端最新的，不动工作区）；每天 9:23 按七天排班：每一项距上次尝试不超过 7 天，每天大约总数的七分之一，到期和逾期的先做');
    console.log(`当前选择：${agentName(engine)}；最近运行：${last ? last.engine || 'claude（旧记录）' : '无'}`);
    console.log(`plist：${fs.existsSync(plistPath()) ? plistPath() : '没有（没装）'}`);
    console.log(`launchd：${s.loaded ? `已加载（state = ${s.state || '?'}${s.runs != null ? `，启动过 ${s.runs} 次` : ''}${s.lastExit != null ? `，最近退出码 ${s.lastExit}` : ''}）` : '没加载'}`);
    console.log(`最近一次核对：${last ? `${last.at} ${last.status}：${last.reason}${last.commit ? `（本地提交 ${last.commit}；未检查发布状态）` : ''}` : '没有记录'}`);
    if (last) console.log(`  范围：${last.scope === 'all' ? '资料库全部' : last.scope === 'subset' ? '部分范围（--only）' : '—'}；结果${last.complete ? '完整' : (last.scope === 'subset' && last.missing?.length === 0 ? '单批名单无遗漏，不代表全库完成' : '不完整或没跑到这一步')}${Array.isArray(last.missing) && last.missing.length ? `（漏了 ${last.missing.length} 张）` : ''}；运行 ${last.run || '—'}`);
    if (weekly) {
      const w = weekly;
      if (w.unlinked) console.log(`有 ${w.unlinked} 条在用记录未关联资料库，未纳入本轮核对`);
      // 最近一次后台唤醒有没有取到同步仓库远端最新的持有范围（status 只读记录，不联网）
      if (w.heldFetch) console.log(w.heldFetch.ok ? `持有范围：${w.heldFetch.at} 取到远端最新（${w.heldFetch.upstream} ${w.heldFetch.commit}）` : `持有范围：${w.heldFetch.at} 未取得最新持有范围，那一次没有调用模型`);
      if (w.version === 2) for (const l of scheduleLines(w, dayOf(new Date()), readBudget(dataDirNow()))) console.log(l);
      else console.log(`持有范围进度：${w.status}；剩余 ${Array.isArray(w.pending) ? w.pending.length : '?'} 项；${w.finished ? '本轮已结束（有无缺口看核对结果）' : '后续每日唤醒继续'}${w.reason ? '；' + w.reason : ''}`);
    } else console.log('持有范围进度：还没有进度记录（是不是启动过看上面的后台状态）');
    const workspaceFile = path.join(path.dirname(lastPath()), WORKSPACES_FILE);
    if (fs.existsSync(workspaceFile)) {
      try { for (const line of workspaceLines(JSON.parse(fs.readFileSync(workspaceFile, 'utf8')), ROOT)) console.log(line); }
      catch { console.log('后台独立工作区：索引不可读，无法确认成果是否已合入开发目录'); }
    }
    return s.loaded ? 0 : 1;
  }
  if (cmd === 'check') {
    // 只说装不装得了（不碰 launchd）：最近一次的记录，加上资料库现在要用的出处网站在不在允许列表里
    const src = await sourcesNow(engine, scope);
    console.log(`持有范围按${src.source === 'upstream-local' ? '同步仓库本机已取下的远端版本' : '仓库外目录里的备份文件'}（检查不联网；后台任务每次运行前会先取远端最新的）`);
    if (src.unlinked) console.log(`有 ${src.unlinked} 条在用记录尚未关联资料库，不会自动核对它们；请在 App 编辑页关联产品`);
    console.log(`任务要用的出处网站 ${src.hosts.length} 个：${src.hosts.join('、')}`);
    console.log(src.known ? (src.blocked.length ? `不在允许列表里的 ${src.blocked.length} 个：${src.blocked.join('、')}` : '都在允许列表里（还要正式核对时实际打开过才算）') : engine === 'codex' ? 'Codex 不套用 Claude 的允许列表；以 Codex 的实际探测结果为准' : '没有本机的网络设置：不知道哪些在允许列表里');
    let can = bin ? canInstall(last, new Date(), { blockedNow: src.blocked, engine, requiredHosts: src.hosts, scope }) : { ok: false, why: `找不到 ${agentName(engine)} CLI` };
    if (needsLauncher([ROOT, dataDirNow()])) {
      const st = launcherState({ logDir: path.dirname(lastPath()) });
      for (const l of launcherLines(st)) console.log(l);
      const ready = launcherReady(st, { repo: ROOT, data: dataDirNow() });
      if (can.ok && !ready.ok) can = ready;
    }
    console.log(can.ok ? '可以安装持有范围任务：真实单批运行已通过；未读到的网站仍记为缺口，不代表所有资料核实完成' : '不能装：' + can.why);
    return can.ok ? 0 : 1;
  }
  if (cmd === 'uninstall') {
    launchctl('bootout', `gui/${uid()}/${LABEL}`);
    fs.rmSync(plistPath(), { force: true });
    const s = printStatus();
    console.log(s.loaded ? '还在 launchd 里，没卸掉' : '卸掉了');
    return s.loaded ? 1 : 0;
  }
  if (cmd === 'launcher') {
    const r = buildLauncher({ force: argv.includes('--rebuild') });
    (r.code ? console.error : console.log)(r.msg);
    if (!r.code) console.log(`位置：${tildeOf(launcherPaths().app)}（${LAUNCHER_ID}，源码 ${r.hash}）`);
    return r.code;
  }
  if (cmd === 'authorize') {
    // 用 open 启动：这样启动器是自己的应用，不算在「终端」名下；它弹出系统的文件夹选择框
    const p = launcherPaths();
    if (!fs.existsSync(p.exe)) { console.error('还没编译启动器：node tools/benefits-install.mjs launcher'); return 1; }
    const o = spawnSync('open', ['-n', '-W', p.app, '--args', 'authorize', '--repo', ROOT, '--data', dataDirNow()], { encoding: 'utf8' });
    if (o.status !== 0) { console.error(`打不开启动器（open 退出码 ${o.status}${o.stderr ? '：' + o.stderr.trim() : ''}）；请在「终端」里跑`); return 1; }
    const st = launcherState({ logDir: path.dirname(lastPath()) });
    const ok = st.folders && st.folders.repo === ROOT && st.folders.data === dataDirNow() && st.folders.build === st.hash;
    console.log(ok ? `授权了 ${tildeOf(ROOT)}、${tildeOf(dataDirNow())}。下一步：node tools/benefits-install.mjs diagnose（由 launchd 启动、只读，不联网、不启动模型）` : '没有完成授权（看启动器的提示）');
    return ok ? 0 : 1;
  }
  if (cmd === 'diagnose') {
    const p = launcherPaths();
    if (!fs.existsSync(p.exe)) { console.error('还没编译启动器：node tools/benefits-install.mjs launcher'); return 1; }
    const env = /** @type {Record<string, string>} */ ({ BILLFOLD_SCOPE: scope, BILLFOLD_DATA: dataDirNow(), BILLFOLD_ENGINE: engine, [engine === 'codex' ? 'CODEX_BIN' : 'CLAUDE_BIN']: bin });
    for (const k of ['BILLFOLD_LOG_DIR', 'BILLFOLD_LAUNCHER_HOME', 'NODE_BIN']) if (process.env[k]) env[k] = /** @type {string} */ (process.env[k]);
    console.log('交给 launchd 跑一次启动器的诊断（只读：不联网、不启动模型、不读私人记录）……如果弹出「Billfold Launcher 想访问『文稿』」，见 README「每周自动跑」');
    const r = runDiagnose({ exe: p.exe, env, logDir: path.dirname(lastPath()), domain: `gui/${uid()}`, launchctl });
    if (!r.report) { console.error(r.msg); return 1; }
    const v = diagnoseVerdict(r.report);
    console.log(`诊断${r.report.ok ? '通过' : '没通过'}：${v.text}`);
    for (const l of diagnoseLines(r.report)) console.log('  ' + l);
    if (nextStep(v.kind)) console.log(nextStep(v.kind));
    else if (r.report.ok) console.log('可以装了：node tools/benefits-install.mjs（任务改成由启动器启动）');
    return r.code;
  }
  if (cmd !== 'install') { console.error('用法：node tools/benefits-install.mjs [status | check | uninstall | launcher [--rebuild] | authorize | diagnose]'); return 2; }
  if (!bin) { console.error(`没装：找不到 ${agentName(engine)} CLI`); return 1; }
  const template = fs.readFileSync(path.join(ROOT, 'tools', LABEL + '.plist'), 'utf8');
  const src = await sourcesNow(engine, scope);
  if (src.unlinked) console.log(`有 ${src.unlinked} 条在用记录未关联资料库，暂不自动核对；请在 App 关联产品（后台任务会自己取同步仓库远端最新的）`);
  // 项目在受保护的文件夹里、或者已经编了启动器：由启动器启动，要它准备好了才装
  const st = launcherState({ logDir: path.dirname(lastPath()) });
  const useLauncher = needsLauncher([ROOT, dataDirNow()]) || st.built;
  const r = install({ last, now: new Date(), template, root: ROOT, plist: plistPath(), domain: `gui/${uid()}`, launchctl, blockedNow: src.blocked, engine, bin, requiredHosts: src.hosts, scope, dataDir: dataDirNow(),
    launcher: useLauncher ? st.exe : '', launcherCheck: useLauncher ? launcherReady(st, { repo: ROOT, data: dataDirNow() }) : null });
  (r.code ? console.error : console.log)(r.msg);
  return r.code;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main(process.argv.slice(2)).then(code => { process.exitCode = code; }, e => { console.error(e); process.exitCode = 1; });
