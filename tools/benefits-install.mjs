// 任务固定保存本次选用的助手及 CLI 路径；更换助手必须重新实跑全部范围，不复用另一助手的安装凭证。
// 安装命令默认持有范围：近期真实单批运行证明 + 仓库外有效备份，不要求先跑全库。
// 每周一建轮，每天 9:23 分批续跑；安装成功只表示加载，不代表所有资料已核实或后台已实跑。
// API 的 scope: all 保留旧严格检查，给兼容测试使用；check/status 不调用模型。
// 要在能写 LaunchAgents 的本机环境安装，加载失败清理 plist；不要在受限会话中绕过系统权限。
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

import { selectedEngine, agentBinary, agentName } from './benefits-agent.mjs';
import { readHeldPlan, WEEKLY_FILE, weekOf } from './benefits-weekly.mjs';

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
/** 模板里的 __REPO__ 换成仓库的路径（路径里有 XML 特殊字符的不装：plist 会坏） @param {string} template @param {string} repo */
export function plistFor(template, repo, { engine = 'codex', bin = '', scope = 'all', dataDir = path.resolve(repo, '..', 'billfold-data') } = {}) {
  if (/[<>&"']/.test(repo)) throw new Error('仓库路径里有 < > & " \' 这些字，plist 写不了');
  const xml = x => String(x).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('\"', '&quot;').replaceAll("'", '&apos;');
  if (scope === 'held') template = template.replace('    <key>Weekday</key>\n    <integer>1</integer>\n', '');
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
  const want = /Operation not permitted|can't open input file|No such file or directory|command not found|Permission denied|找不到 node|status=failed/;
  const lines = String(text).split('\n').map(l => l.trim()).filter(l => want.test(l)).map(l => l.split(home).join('~'));
  return [...new Set(lines)].slice(-3);
}

/** 业务上的退出码（tools/benefits-run.mjs 的 EXIT）：拿到这些说明脚本真的跑起来了；别的（127 找不到脚本、126 不能执行、2 配置不对、被信号杀掉）算启动失败 */
const RAN = new Set([0, 3, 4, 5, 6, 7, 8]);
/**
 * 后台任务现在是哪一种（status 用，不联网、不碰 launchd）：
 *   not-installed 没装；running 正在核对（launchd 说在跑，或者每周任务的锁被活着的进程拿着）；never 尚未触发（launchd 一次都没启动过）；
 *   failed 启动失败（启动过、但退出码不是业务上的，或者跑完了却没写进度）；done 本周已完成；pending 运行过、本周还没完成。
 * 不能光凭进度文件不存在就说没运行过：launchd 自己记着启动次数和退出码
 * @param {{ loaded: boolean, state?: string, runs?: number | null, lastExit?: number | null, weekly?: any, lockAlive?: boolean, week?: string }} o
 * @returns {{ kind: 'not-installed' | 'running' | 'never' | 'failed' | 'done' | 'pending', exit?: number | null, noProgress?: boolean }}
 */
export function launchStatus({ loaded, state = '', runs = null, lastExit = null, weekly = null, lockAlive = false, week = '' }) {
  if (!loaded) return { kind: 'not-installed' };
  if (state === 'running' || lockAlive) return { kind: 'running' };
  if (!runs) return { kind: 'never' };
  if (lastExit == null || !RAN.has(lastExit)) return { kind: 'failed', exit: lastExit };
  if (!weekly) return { kind: 'failed', exit: lastExit, noProgress: true };
  if (weekly.finished && (!week || weekly.week === week)) return { kind: 'done', exit: lastExit };
  return { kind: 'pending', exit: lastExit };
}
/** 退出码是什么意思（启动失败那几种） @param {number | null | undefined} code */
const exitMeaning = code => (code === 127 ? '：找不到要运行的脚本或命令（常见原因：没有读取所在文件夹的权限）'
  : code === 126 ? '：脚本不能执行' : code === 2 ? '：配置不对（比如找不到 node）' : code != null && code > 128 ? `：被信号 ${code - 128} 终止` : '');
/** launchd 输出里有「Operation not permitted」而且是「文稿」等受保护的文件夹：macOS 隐私保护挡住了 @param {string[]} errors */
export const privacyBlocked = errors => errors.some(l => /Operation not permitted/.test(l)) || errors.some(l => /can't open input file: ~\/(Documents|Desktop|Downloads)\//.test(l));

/**
 * 安装：能装才写 plist、交给 launchd，launchctl print 看得到才算装上。没装成就把刚写的 plist 删掉——留在 LaunchAgents 里，
 * 下次登录 launchd 会自己加载它，嘴上说没装成、实际却装上了（在 Claude Code 的沙盒里跑就是这样：bootstrap 被挡，退出码 5）
 * @param {{ last: any, now: Date, template: string, root: string, plist: string, domain: string, blockedNow?: string[],
 *   launchctl: (...args: string[]) => { status: number | null, stdout?: string, stderr?: string }, engine?: string, bin?: string, requiredHosts?: string[], scope?: string }} o
 * @returns {{ code: number, msg: string }}
 */
export function install({ last, now, template, root, plist, domain, launchctl, blockedNow = [], engine = '', bin = '', requiredHosts = [], scope = 'all', dataDir }) {
  const can = canInstall(last, now, { blockedNow, engine, requiredHosts, scope });
  if (!can.ok) return { code: 1, msg: '没装：' + can.why };
  fs.mkdirSync(path.dirname(plist), { recursive: true });
  fs.writeFileSync(plist, plistFor(template, root, { engine: engine || 'codex', bin, scope, dataDir }));
  launchctl('bootout', `${domain}/${LABEL}`);
  const b = launchctl('bootstrap', domain, plist);
  const p = launchctl('print', `${domain}/${LABEL}`);
  const s = parsePrint(p.status ?? 1, String(p.stdout || ''));
  if (b.status !== 0 || !s.loaded) {
    fs.rmSync(plist, { force: true });
    return { code: 1, msg: `没装成：launchctl bootstrap 退出码 ${b.status}${b.stderr ? '：' + String(b.stderr).trim() : ''}；launchctl print 看不到它，plist 已经删掉（以前装的也停了）。`
      + '在 Claude Code 里跑会被沙盒挡住，请在「终端」里自己跑 node tools/benefits-install.mjs' };
  }
  return { code: 0, msg: `装好了，launchd 已加载（state = ${s.state || '?'}）：${scope === 'held' ? '只核对持有范围，每周一建立新一轮，每天 9:23 分批续跑，本周完成后不调用模型；不代表已全部核实' : '每周一 9:23 跑一次（Mac 睡着就醒来以后补跑）'}。记录在 ~/Library/Logs/billfold-benefits.log` };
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
  const cat = { cards: m.CARDS, programs: m.PROGRAMS, issuers: m.ISSUERS, deposits: m.DEPOSITS || [] };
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
    const ls = launchStatus({ ...s, weekly, lockAlive, week: weekOf(new Date()) });
    const runsText = s.runs != null ? `launchd 启动过 ${s.runs} 次${s.lastExit != null ? `，最近一次退出码 ${s.lastExit}` : ''}` : '';
    console.log('后台状态：' + {
      'not-installed': '没装（launchd 里没有这个任务）',
      running: '正在核对',
      // launchd 的启动次数在重新登录、重装后从 0 算：以前跑过的看下面的进度
      never: '尚未触发（这次登录或安装以来 launchd 还没启动过它）',
      failed: `启动失败（${runsText}${ls.noProgress ? '，但没有写下这一周的进度' : exitMeaning(ls.exit)}）`,
      done: `本周已完成（${runsText}；有无缺口看核对结果）`,
      pending: `运行过，本周还没完成（${runsText}）`,
    }[ls.kind]);
    if (ls.kind === 'failed' && errors.length) for (const l of errors) console.log('  ' + l);
    if (ls.kind === 'failed' && privacyBlocked(errors)) console.log('  原因：后台进程没有读取「文稿」文件夹的权限（macOS 隐私保护）；授权步骤见 README「每周自动跑」');
    console.log('计划范围：只核对未关闭、已关联的卡和账户及关联资料（每次运行前从私人同步仓库取远端最新的，不动工作区）；每天 9:23 续跑，本周完成后等待下周');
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
      console.log(`持有范围进度：${w.status}；剩余 ${Array.isArray(w.pending) ? w.pending.length : '?'} 项；${w.finished ? '本轮已结束（有无缺口看核对结果）' : '后续每日唤醒继续'}${w.reason ? '；' + w.reason : ''}`);
    } else console.log('持有范围进度：还没有进度记录（是不是启动过看上面的后台状态）');
    return s.loaded ? 0 : 1;
  }
  if (cmd === 'check') {
    // 只说装不装得了（不碰 launchd）：最近一次的记录，加上资料库现在要用的出处网站在不在允许列表里
    const src = await sourcesNow(engine, scope);
    console.log(`持有范围按${src.source === 'upstream-local' ? '同步仓库本机已取下的远端版本' : '仓库外目录里的备份文件'}（检查不联网；后台任务每次运行前会先取远端最新的）`);
    if (src.unlinked) console.log(`有 ${src.unlinked} 条在用记录尚未关联资料库，不会自动核对它们；请在 App 编辑页关联产品`);
    console.log(`任务要用的出处网站 ${src.hosts.length} 个：${src.hosts.join('、')}`);
    console.log(src.known ? (src.blocked.length ? `不在允许列表里的 ${src.blocked.length} 个：${src.blocked.join('、')}` : '都在允许列表里（还要正式核对时实际打开过才算）') : engine === 'codex' ? 'Codex 不套用 Claude 的允许列表；以 Codex 的实际探测结果为准' : '没有本机的网络设置：不知道哪些在允许列表里');
    const can = bin ? canInstall(last, new Date(), { blockedNow: src.blocked, engine, requiredHosts: src.hosts, scope }) : { ok: false, why: `找不到 ${agentName(engine)} CLI` };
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
  if (cmd !== 'install') { console.error('用法：node tools/benefits-install.mjs [status | check | uninstall]'); return 2; }
  if (!bin) { console.error(`没装：找不到 ${agentName(engine)} CLI`); return 1; }
  const template = fs.readFileSync(path.join(ROOT, 'tools', LABEL + '.plist'), 'utf8');
  const src = await sourcesNow(engine, scope);
  if (src.unlinked) console.log(`有 ${src.unlinked} 条在用记录未关联资料库，暂不自动核对；请在 App 关联产品（后台任务会自己取同步仓库远端最新的）`);
  const r = install({ last, now: new Date(), template, root: ROOT, plist: plistPath(), domain: `gui/${uid()}`, launchctl, blockedNow: src.blocked, engine, bin, requiredHosts: src.hosts, scope, dataDir: process.env.BILLFOLD_DATA || path.resolve(ROOT, '..', 'billfold-data') });
  (r.code ? console.error : console.log)(r.msg);
  return r.code;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main(process.argv.slice(2)).then(code => { process.exitCode = code; }, e => { console.error(e); process.exitCode = 1; });
