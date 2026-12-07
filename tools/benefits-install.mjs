// 任务固定保存本次选用的助手及 CLI 路径；更换助手必须重新实跑全部范围，不复用另一助手的安装凭证。
// 每周资料核对的定时任务（launchd）：node tools/benefits-install.mjs [status | check | uninstall]
//   （不带参数）安装：只有最近一次手动跑的核对（node tools/benefits-run.mjs，记录在 ~/Library/Logs/billfold-benefits-last.json）是 success / partial、
//     而且在 40 天以内，才装——网络被拦、没跑通过的不装，不能让人以为已经在自动核对了。还要那一次用正式任务的渠道把任务要用的出处网站一个个打开过、
//     都读得到，而且现在这些网站都在允许列表里（装的时候再对一次资料库现在要用的网站）。装好以后用 launchctl print 确认真的加载了，没加载就说没装成、删掉 plist。
//     要在「终端」里跑：Claude Code 的沙盒不让往 launchd 里装（bootstrap 退出码 5）。
//   status：装没装（LaunchAgents 里有没有那个 plist）、launchd 里加载了没有、最近一次的结果。check：只说装不装得了（不碰 launchd）。
//   uninstall：停掉（launchctl bootout）、删掉 plist。
// 判断的函数导出了，tests/benefitsRun.test.mjs 用编的记录测（不碰 launchd）。
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

import { selectedEngine, agentBinary, agentName } from './benefits-agent.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const LABEL = 'com.billfold.benefits';
const MAX_AGE_DAYS = 40;

/**
 * 能不能装：最近一次（不是 dry-run 的）核对是一次完整的核对——范围是资料库全部（不是 --only 的部分范围）、结果完整（预期名单里每张卡都有结果、
 * 有运行标识）、跑通过（success / partial），而且不太久以前；那一次把任务要用的出处网站一个个打开过、都读得到（hosts、unreadHosts、blockedHosts）；
 * blockedNow：资料库现在要用、但现在不在允许列表里的网站（装的时候再对一次）。不能 → why 说为什么
 * @param {any} last billfold-benefits-last.json 的内容（没有 → null） @param {Date} now @param {{ blockedNow?: string[], engine?: string, requiredHosts?: string[] }} [o]
 * @returns {{ ok: boolean, why: string }}
 */
export function canInstall(last, now, { blockedNow = [], engine = '', requiredHosts = [] } = {}) {
  if (!last || typeof last !== 'object') return { ok: false, why: '还没手动跑过一次核对：先跑 zsh tools/benefits-update.sh' };
  if (engine && (last.engine || 'claude') !== engine) return { ok: false, why: `最近一次使用 ${last.engine || 'claude'}，当前选择 ${engine}：切换助手后要用新助手重新跑通全部范围` };
  if (last.status !== 'success' && last.status !== 'partial') {
    return { ok: false, why: `最近一次核对是 ${last.status}（${last.reason || ''}）：要先手动跑通一次完整的核对（success 或 partial）再装` };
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
export function plistFor(template, repo, { engine = 'codex', bin = '' } = {}) {
  if (/[<>&"']/.test(repo)) throw new Error('仓库路径里有 < > & " \' 这些字，plist 写不了');
  const xml = x => String(x).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('\"', '&quot;').replaceAll("'", '&apos;');
  return template.split('__REPO__').join(repo).split('__ENGINE__').join(engine).split('__BIN_ENV__').join(engine === 'codex' ? 'CODEX_BIN' : 'CLAUDE_BIN').split('__BIN__').join(xml(bin));
}
/**
 * launchctl print 的输出 → 加载了没有、状态、下次什么时候（launchd 写了的话）
 * @param {number} code 退出码 @param {string} out
 * @returns {{ loaded: boolean, state: string, program: string }}
 */
export function parsePrint(code, out) {
  if (code !== 0) return { loaded: false, state: '', program: '' };
  const state = (/\bstate = ([^\n]+)/.exec(out) || [])[1] || '';
  const program = (/\bprogram = ([^\n]+)/.exec(out) || [])[1] || '';
  return { loaded: true, state: state.trim(), program: program.trim() };
}

/**
 * 安装：能装才写 plist、交给 launchd，launchctl print 看得到才算装上。没装成就把刚写的 plist 删掉——留在 LaunchAgents 里，
 * 下次登录 launchd 会自己加载它，嘴上说没装成、实际却装上了（在 Claude Code 的沙盒里跑就是这样：bootstrap 被挡，退出码 5）
 * @param {{ last: any, now: Date, template: string, root: string, plist: string, domain: string, blockedNow?: string[],
 *   launchctl: (...args: string[]) => { status: number | null, stdout?: string, stderr?: string }, engine?: string, bin?: string, requiredHosts?: string[] }} o
 * @returns {{ code: number, msg: string }}
 */
export function install({ last, now, template, root, plist, domain, launchctl, blockedNow = [], engine = '', bin = '', requiredHosts = [] }) {
  const can = canInstall(last, now, { blockedNow, engine, requiredHosts });
  if (!can.ok) return { code: 1, msg: '没装：' + can.why };
  fs.mkdirSync(path.dirname(plist), { recursive: true });
  fs.writeFileSync(plist, plistFor(template, root, { engine: engine || 'codex', bin }));
  launchctl('bootout', `${domain}/${LABEL}`);
  const b = launchctl('bootstrap', domain, plist);
  const p = launchctl('print', `${domain}/${LABEL}`);
  const s = parsePrint(p.status ?? 1, String(p.stdout || ''));
  if (b.status !== 0 || !s.loaded) {
    fs.rmSync(plist, { force: true });
    return { code: 1, msg: `没装成：launchctl bootstrap 退出码 ${b.status}${b.stderr ? '：' + String(b.stderr).trim() : ''}；launchctl print 看不到它，plist 已经删掉（以前装的也停了）。`
      + '在 Claude Code 里跑会被沙盒挡住，请在「终端」里自己跑 node tools/benefits-install.mjs' };
  }
  return { code: 0, msg: `装好了，launchd 已加载（state = ${s.state || '?'}）：每周一 9:23 跑一次（Mac 睡着就醒来以后补跑）。记录在 ~/Library/Logs/billfold-benefits.log` };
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
async function sourcesNow(engine) {
  const run = await import('./benefits-run.mjs');
  const cc = await import('./catalog-checks.mjs');
  const m = await import('../src/data/catalog.js');
  const cat = { cards: m.CARDS, programs: m.PROGRAMS, issuers: m.ISSUERS, deposits: m.DEPOSITS || [] };
  const ent = cc.entitiesOf(cat);
  const plan = run.planScope(m.CARDS.map((/** @type {any} */ c) => c.id), [], null, { all: Object.keys(ent), of: () => [] });
  const urls = run.neededUrls(cat, plan);
  const dataDir = process.env.BILLFOLD_DATA || path.join(ROOT, '..', 'billfold-data');
  const net = run.networkCheck(urls, engine === 'claude' ? run.allowTextOf(run.readNetworkConfig(process.env.BILLFOLD_NETWORK || path.join(dataDir, 'benefits-network.json'), ROOT, os.homedir())) : null);
  return { hosts: [...new Set(urls.map(run.hostOf))].sort(), blocked: [...new Set(net.blocked.map(run.hostOf))].sort(), known: net.known };
}
function printStatus() {
  const p = launchctl('print', `gui/${uid()}/${LABEL}`);
  return parsePrint(p.status ?? 1, String(p.stdout || ''));
}

async function main(argv) {
  const cmd = argv[0] || 'install';
  const last = readLast();
  const engine = selectedEngine();
  const bin = agentBinary(engine);
  if (cmd === 'status') {
    const s = printStatus();
    console.log(`当前选择：${agentName(engine)}；最近运行：${last ? last.engine || 'claude（旧记录）' : '无'}`);
    console.log(`plist：${fs.existsSync(plistPath()) ? plistPath() : '没有（没装）'}`);
    console.log(`launchd：${s.loaded ? `已加载（state = ${s.state || '?'}）` : '没加载'}`);
    console.log(`最近一次核对：${last ? `${last.at} ${last.status}：${last.reason}${last.commit ? `（提交 ${last.commit}，还没推送）` : ''}` : '没有记录'}`);
    if (last) console.log(`  范围：${last.scope === 'all' ? '资料库全部' : last.scope === 'subset' ? '部分范围（--only）' : '—'}；结果${last.complete ? '完整' : '不完整或没跑到这一步'}${Array.isArray(last.missing) && last.missing.length ? `（漏了 ${last.missing.length} 张）` : ''}；运行 ${last.run || '—'}`);
    return s.loaded ? 0 : 1;
  }
  if (cmd === 'check') {
    // 只说装不装得了（不碰 launchd）：最近一次的记录，加上资料库现在要用的出处网站在不在允许列表里
    const src = await sourcesNow(engine);
    console.log(`任务要用的出处网站 ${src.hosts.length} 个：${src.hosts.join('、')}`);
    console.log(src.known ? (src.blocked.length ? `不在允许列表里的 ${src.blocked.length} 个：${src.blocked.join('、')}` : '都在允许列表里（还要正式核对时实际打开过才算）') : engine === 'codex' ? 'Codex 不套用 Claude 的允许列表；以 Codex 的实际探测结果为准' : '没有本机的网络设置：不知道哪些在允许列表里');
    const can = bin ? canInstall(last, new Date(), { blockedNow: src.blocked, engine, requiredHosts: src.hosts }) : { ok: false, why: `找不到 ${agentName(engine)} CLI` };
    console.log(can.ok ? '可以装：最近一次是完整的全部范围核对，跑通过了，要用的出处网站都打开过' : '不能装：' + can.why);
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
  const src = await sourcesNow(engine);
  const r = install({ last, now: new Date(), template, root: ROOT, plist: plistPath(), domain: `gui/${uid()}`, launchctl, blockedNow: src.blocked, engine, bin, requiredHosts: src.hosts });
  (r.code ? console.error : console.log)(r.msg);
  return r.code;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main(process.argv.slice(2)).then(code => { process.exitCode = code; }, e => { console.error(e); process.exitCode = 1; });
