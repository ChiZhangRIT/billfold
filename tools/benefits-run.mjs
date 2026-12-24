// 默认用 Codex CLI 的实时网页工具；BILLFOLD_ENGINE=claude 可显式选旧渠道。命令差异在 benefits-agent.mjs。
// Codex 不套用 Claude 的代理允许列表；两种助手都必须实际打开网页，不能用摘要冒充核对。
// 每周的「资料联网核对」的执行器（tools/benefits-update.sh 调它；launchd 每周跑一次，也可以手动跑）：
//   node tools/benefits-run.mjs [--dry-run] [--probe] [--economy --only id,id,…]
// 一次只跑一个（锁）；仓库有没提交的修改、不在 main 上就不动。
// 联网分两步：先看本机的网络允许列表里有没有出处网站的域名（只说明「获准访问」：本机网络设置里列的允许列表文件，加上沙盒不用列也放行的域名）；再用正式任务同一个渠道
// （无界面的 Claude 的 WebFetch）真的打开几个出处网页（「实际可读」：列表里一个都没有也照样试，列表可能不全）。一个都读不了就记成 blocked、不开始核对。
// --economy 必须配合 --only：不自动附带共用实体；正式核对省去独立探测，显式 --probe 可恢复探测。用精简的提示词（tools/benefits-batch.prompt.md）和这一批的简报
// （batchBrief：只有这几项的名字、资料在哪个文件、出处、最近的核对结果和没确认的项目、核对清单的日子、这一轮已经打不开的网址），不让助手读整个资料库、跑全库的报告。
// 打不开的网址记在日志目录的 billfold-benefits-urls.json（只有网址、原因、日子，不存网页内容）：7 天内（同一轮）不再让助手打开，过了这一轮照样重试，不永久拉黑。
// 每次调用助手记下 CLI 自己报告的用量（agentUsage：Codex 平常只报合计；不是剩余额度、不是费用），写进最近一次的记录（usage、agentCalls），每一项的结果写进 items。
// --dry-run 只做这些检查：不加 --probe 时不打开网页，也不说「能打开几个」。
// 正式核对：这一轮要核对哪些卡（预期名单：默认资料库全部，持有的在前；--only 只核对指定的几张，明确记成「部分范围」）、运行标识、
// 结果文件路径写进提示词（占位符全部替换，有没替换的就不开始）；Claude 只改资料、写结果，不提交（权限里没有 git commit；HEAD 动了就算没成功）。
// 跑完执行器自己校验结果（对着改过以后的资料库：日期、运行标识、重复、多出来的、漏掉的），对得上才写进 src/data/checks.js、跑发布清单和测试、提交（不 push）；
// 结果写 ok 的卡还要两个方向都对照过（src/data/coverage.js 的官方清单这一天写好、没有漏项、本地每一项都对上），不然只算部分成功；
// 漏了卡的记成 incomplete，不算成功，提交信息写明不完整 / 部分范围；什么都没变的照实际结果记、不提交。
// 每一次的结果（成功 / 部分 / 漏卡 / 失败 / 被拦 / 超时 / 跳过，和原因）追加到 ~/Library/Logs/billfold-benefits.log 的一行，最近一次另存一份 JSON：
// 定时任务只有在「范围是全部、结果完整、成功或部分成功」的那一次之后才装（tools/benefits-install.mjs）。
// 环境变量：BILLFOLD_ENGINE（codex 默认 / claude）、CODEX_BIN、CLAUDE_BIN、BILLFOLD_TIMEOUT_MIN（默认 180 分钟）、BILLFOLD_PROBE_MIN（探测，默认 6 分钟）、BILLFOLD_NETWORK（本机网络设置的文件，见 readNetworkConfig）、
// BILLFOLD_DATA（备份在哪）、BILLFOLD_LOG_DIR（记录写到哪）。
// BILLFOLD_PROMPT_FILE（换一份提示词模板）、BILLFOLD_SKIP_TESTS=1（不跑整套测试：只给试跑执行器本身用，这样的一次不能拿来装定时任务）。
// 退出码：0 成功；3 部分成功；4 没成功（含网络被拦、结果对不上、核对时有人提交）；5 已经有一个在跑；6 仓库有没提交的修改 / 不在 main；7 超时；8 漏了卡（结果不完整）；2 用法不对 / 没装好。
// 先核对用户持有的产品：从 ../billfold-data（仓库外面）最新的 billfold*.json 备份里读出卡连着的资料库 id，只把这些 id 告诉 Claude，
// 不读、不传开户日期、尾号、笔记。判定和解析的函数导出了，tests/benefitsRun.test.mjs 用编的数据测（不联网、不开 Claude）。
import { spawn, spawnSync } from 'node:child_process';
import { randomBytes, createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { selectedEngine, agentBinary, agentName, agentChannel, agentArgs, promptFor, usageFailure, agentUsage, agentText } from './benefits-agent.mjs';
import { resultProblems, applyResults, checksSource, entitiesOf, linkedShared, linkedMerchants } from './catalog-checks.mjs';
import { reviewHoldBrief, holdsFor, heldCoverageProblems } from './benefits-review-holds.mjs';
import { addUsage, blankUsage, diffDays, isDay, CYCLE_DAYS } from './benefits-schedule.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const EXIT = Object.freeze({ success: 0, setup: 2, partial: 3, failed: 4, blocked: 4, busy: 5, dirty: 6, timeout: 7, incomplete: 8 });

// ---------- 参数、范围 ----------
/**
 * 命令行参数：--dry-run、--probe、--economy、--only id,id（也认 --only=id,id）。认不出的参数说清楚
 * @param {string[]} argv @returns {{ dry: boolean, probe: boolean, economy: boolean, only: string[] | null, errors: string[] }}
 */
export function parseArgs(argv) {
  const out = { dry: false, probe: false, economy: false, only: /** @type {string[] | null} */ (null), errors: /** @type {string[]} */ ([]) };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--dry-run') out.dry = true;
    else if (a === '--probe') out.probe = true;
    else if (a === '--economy') out.economy = true;
    else if (a === '--only' || a.startsWith('--only=')) {
      const v = a === '--only' ? argv[++i] : a.slice(7);
      const ids = String(v || '').split(',').map(s => s.trim()).filter(Boolean);
      if (!ids.length) out.errors.push('--only 后面要写资料库的卡 id 或共用实体的键（program:ur、issuer:amex、merchant:costco 这种，用逗号隔开）');
      else out.only = [...new Set([...(out.only || []), ...ids])];
    } else out.errors.push(`认不出的参数：${a}`);
  }
  if (out.economy && !out.only) out.errors.push('--economy 必须配合 --only 明确指定范围，不启动全库核对');
  return out;
}
/**
 * 这一轮要核对哪些（预期名单）：卡（expected）和共用的实体（shared：积分计划、发卡行、存款产品、商家，好几张卡共用，每一轮只核对一次）。
 * 不给 only → 资料库全部（scope all），持有的卡在前，共用实体里持有的卡连着的在前；
 * 给了 → 只那几项（scope subset，照给的顺序）：卡的 id 和共用实体的键都认，指定的卡连着的发卡行、积分计划（卡片页上的「怎么花点」「申卡规则」就是它们）和有关的商家（catalog-checks 的 linkedMerchants）也一起核对。
 * includeLinked 为 false 时只核对点名的项目，避免分批时反复核对同一个积分计划；默认行为不变。
 * 资料库里没有的列进 unknown（不开始）
 * @param {string[]} ids 资料库的卡 id（资料库的顺序） @param {string[]} held
 * @param {string[] | null} only @param {{ all: string[], of: (id: string) => string[], heldShared?: string[], includeLinked?: boolean } | null} [ent] 共用的实体：全部、一张卡连着的、持有的（存款产品）
 * @returns {{ scope: 'all' | 'subset', expected: string[], shared: string[], unknown: string[] }}
 */
export function planScope(ids, held, only, ent = null) {
  const all = ent ? ent.all : [];
  const of = (/** @type {string} */ id) => (ent ? ent.of(id) : []);
  const uniq = (/** @type {string[]} */ list) => [...new Set(list)];
  if (only) {
    const expected = only.filter(id => ids.includes(id));
    const shared = uniq([...only.filter(id => all.includes(id)), ...(ent?.includeLinked === false ? [] : expected.flatMap(of))]);
    return { scope: 'subset', expected, shared, unknown: only.filter(id => !ids.includes(id) && !all.includes(id)) };
  }
  const first = held.filter(id => ids.includes(id));
  const sharedFirst = uniq([...((ent && ent.heldShared) || []).filter(id => all.includes(id)), ...first.flatMap(of)]);
  return { scope: 'all', expected: [...first, ...ids.filter(id => !first.includes(id))], shared: uniq([...sharedFirst, ...all]), unknown: [] };
}
/** 运行标识：日期 + pid + 随机字（结果文件里要写回同一个，免得拿到别的一轮、上个月的结果） @param {string} day @param {number} pid @param {string} salt */
export const makeRunId = (day, pid, salt) => `${day.replace(/-/g, '')}-${pid}-${salt}`;

// ---------- 提示词 ----------
/** 提示词里的占位符：__RESULTS__ 这种（两边各两个下划线，中间大写字母、数字、下划线） */
const PLACEHOLDER = /__[A-Z][A-Z0-9_]*__/g;
/**
 * 把提示词模板里的占位符换成这一轮的值：每一处都换（不是只换第一处）。left 是换完以后还剩的占位符（模板里有、vars 里没给的），
 * 有就不能开始；unused 是给了、模板里没用到的
 * @param {string} template @param {Record<string, string>} vars 键是占位符中间的名字（RESULTS、TODAY……）
 * @returns {{ text: string, left: string[], unused: string[] }}
 */
export function buildPrompt(template, vars) {
  const names = new Set([...String(template).matchAll(PLACEHOLDER)].map(m => m[0].slice(2, -2)));
  const text = String(template).replace(PLACEHOLDER, m => {
    const k = m.slice(2, -2);
    // 给了 undefined / null 的当没给（不能把「undefined」写进提示词）
    return Object.prototype.hasOwnProperty.call(vars, k) && vars[k] != null ? String(vars[k]) : m;
  });
  const left = [...new Set([...text.matchAll(PLACEHOLDER)].map(m => m[0]))];
  return { text, left, unused: Object.keys(vars).filter(k => !names.has(k)) };
}

// ---------- 锁：一次只跑一个 ----------
/**
 * 拿锁：建一个目录（mkdir 是原子的），里面写着 pid。已经有了：那个 pid 还活着 → 拿不到；死了（上一次被强行停掉）→ 收回来再拿
 * @param {string} dir @param {number} pid @param {(pid: number) => boolean} alive
 * @returns {{ ok: true, stale: number | null } | { ok: false, holder: number }}
 */
export function acquireLock(dir, pid, alive) {
  /** @type {number | null} */
  let stale = null;
  for (let i = 0; i < 2; i++) {
    try {
      fs.mkdirSync(dir);
      fs.writeFileSync(path.join(dir, 'pid'), String(pid));
      return { ok: true, stale };
    } catch (e) {
      if (/** @type {any} */ (e).code !== 'EEXIST') throw e;
      const holder = holderOf(dir);
      if (holder && alive(holder)) return { ok: false, holder };
      stale = holder;
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }
  return { ok: false, holder: holderOf(dir) || 0 };
}
/** @param {string} dir */
function holderOf(dir) {
  try { return Number(fs.readFileSync(path.join(dir, 'pid'), 'utf8')) || 0; } catch (e) { return 0; }
}
/** @param {string} dir */
export const releaseLock = dir => fs.rmSync(dir, { recursive: true, force: true });
/**
 * 锁放在哪：每个仓库一把（路径的哈希），放在临时目录里。别的仓库、测试里临时复制出来的仓库（它们自己的 TMPDIR）各用各的，
 * 不会和正在跑的核对抢同一把锁——核对自己跑全套测试时，测试里开的执行器也不会被它挡住
 * @param {string} root @param {string} tmp
 */
export const lockPath = (root, tmp) => path.join(tmp, `billfold-benefits-${createHash('sha256').update(path.resolve(root)).digest('hex').slice(0, 12)}.lock`);
/** @param {number} pid */
const isAlive = pid => { try { process.kill(pid, 0); return true; } catch (e) { return /** @type {any} */ (e).code === 'EPERM'; } };

// ---------- 仓库：有没提交的修改就不动 ----------
/** git status --porcelain 的输出 → 改了的文件（空的 = 干净；改名的取新名字） @param {string} text */
export const dirtyFiles = text => String(text).split('\n').map(l => l.slice(3).trim()).filter(Boolean).map(f => (f.includes(' -> ') ? f.split(' -> ')[1] : f));
/**
 * Claude 核对时只该改的文件：资料（src/data/ 下的卡片资料、catalog.js，不含 checks.js：核对结果由执行器写）、核对记录、只多不少的 key 清单，
 * 和发布清单那几个（执行器跑 prepare-release 改的）。改了别的 → 不提交，留给人看
 * @param {string[]} files @returns {string[]} 不该改的
 */
export function changedOutside(files) {
  const ok = (/** @type {string} */ f) => (/^src\/data\/[^/]+\.js$/.test(f) && f !== 'src/data/checks.js')
    || ['docs/CATALOG_LOG.md', 'tests/fixtures/catalog-keys.json', 'release.json', 'sw.js', 'src/version.js'].includes(f);
  return files.filter(f => !ok(f));
}

// ---------- 联网：获准访问（允许列表）和实际可读（真的打开） ----------
/** 允许列表（一行一个域名，# 开头是注释）→ 域名 @param {string} text */
export const allowedDomains = text => String(text).split('\n').map(l => l.trim().toLowerCase()).filter(l => l && !l.startsWith('#')).map(l => l.split(',')[0].trim()).filter(Boolean);
/** 这个网址的主机在不在允许列表里（列表里的域名也放行它的子域名） @param {string} url @param {string[]} domains */
export function allowed(url, domains) {
  let host = '';
  try { host = new URL(url).hostname.toLowerCase(); } catch (e) { return false; }
  return domains.some(d => host === d || host.endsWith('.' + d));
}
/**
 * 本机的网络设置（可选；放在仓库外的私人目录里，不进仓库：每台机器的沙盒不一样）：
 *   { "allowlists": ["允许列表的文件（一行一个域名）", …], "alwaysAllowed": ["沙盒不用列也放行的域名", …] }
 * 路径可以用 ~/ 开头，相对路径从仓库的根目录算。没有这个文件、读不出来、不是对象 → null（不知道获准没有）
 * @param {string} file @param {string} root @param {string} home @returns {{ allowlists: string[], alwaysAllowed: string[] } | null}
 */
export function readNetworkConfig(file, root, home) {
  let cfg;
  try { cfg = JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) { return null; }
  if (!cfg || typeof cfg !== 'object' || Array.isArray(cfg)) return null;
  const strs = (/** @type {unknown} */ v) => (Array.isArray(v) ? v.filter(x => typeof x === 'string' && x.trim()).map(x => x.trim()) : []);
  const abs = (/** @type {string} */ f) => (f.startsWith('~/') ? path.join(home, f.slice(2)) : path.isAbsolute(f) ? f : path.join(root, f));
  return { allowlists: strs(cfg.allowlists).map(abs), alwaysAllowed: strs(cfg.alwaysAllowed).map(d => d.toLowerCase()) };
}
/**
 * 本机网络设置 → networkCheck 要的允许列表文字：存在的那几个允许列表文件，加上不用列也放行的域名。什么都没有 → null（不知道）
 * @param {{ allowlists: string[], alwaysAllowed: string[] } | null} cfg @returns {string | null}
 */
export function allowTextOf(cfg) {
  if (!cfg) return null;
  const texts = cfg.allowlists.filter(f => fs.existsSync(f)).map(f => fs.readFileSync(f, 'utf8'));
  if (!texts.length && !cfg.alwaysAllowed.length) return null;
  return [...texts, cfg.alwaysAllowed.join('\n')].join('\n');
}
/**
 * 获准访问：出处网页的域名在不在本机的网络允许列表里（allowTextOf 合好的文字）。没有本机网络设置 → 不知道。
 * 这只是「准不准去」，不等于网页真的打得开（实际可读要 probe）；列表也可能不全，所以列表里一个都没有也照样去实际打开试试
 * @param {string[]} urls @param {string | null} allowText @returns {{ known: boolean, ok: boolean, open: string[], blocked: string[] }}
 */
export function networkCheck(urls, allowText) {
  if (allowText == null) return { known: false, ok: true, open: [], blocked: [] };
  const domains = allowedDomains(allowText);
  const open = urls.filter(u => allowed(u, domains)), blocked = urls.filter(u => !allowed(u, domains));
  return { known: true, ok: open.length > 0, open, blocked };
}
/** 探测时 Claude 回答的那一行的开头 */
const PROBE_MARK = 'BILLFOLD_PROBE';
/**
 * 探测的提示词：让正式任务同一个渠道（无界面的 Claude，只准用 WebFetch）真的打开这几个网址，最后一行照格式回答。
 * runId 写进去：回答里要原样带回来，免得拿到别的一次的输出
 * @param {string[]} urls @param {string} runId
 */
export function probePrompt(urls, runId, engine = 'claude') {
  return [
    '这是钱夹（Billfold）每周资料核对开始前的联网探测，不要改任何文件。',
    `用 ${agentChannel(engine)} 依次打开下面每一个网址（每个只打开一次），看能不能读到网页正文（不是报错页、不是被拦的提示），不能只看搜索摘要；不要修改文件：`,
    ...urls.map(u => '- ' + u),
    `全部试完以后，只在最后单独输出一行（不要放在代码块里）：${PROBE_MARK} {"run":"${runId}","results":[{"url":"网址","ok":true 或 false,"note":"状态码或者错误，一句话"}]}`,
    'results 里每个网址一条，照上面的顺序；打不开、被拦、只拿到错误页的 ok 写 false。',
  ].join('\n');
}
/**
 * 读探测的回答：找最后一行 BILLFOLD_PROBE {…}，运行标识要对得上，只认要探测的那几个网址（每个最多一条）。
 * 读不出来 → null（探测本身失败，不知道能不能读）
 * @param {string} text @param {string[]} urls @param {string} runId
 * @returns {{ results: { url: string, ok: boolean, note: string }[], readable: number } | null}
 */
export function parseProbe(text, urls, runId) {
  const lines = String(text).split('\n').map(l => l.trim()).filter(l => l.startsWith(PROBE_MARK + ' '));
  if (!lines.length) return null;
  let j;
  try { j = JSON.parse(lines[lines.length - 1].slice(PROBE_MARK.length + 1)); } catch (e) { return null; }
  if (!j || j.run !== runId || !Array.isArray(j.results)) return null;
  /** @type {Map<string, { url: string, ok: boolean, note: string }>} */
  const got = new Map();
  for (const r of j.results) if (r && urls.includes(r.url) && !got.has(r.url)) got.set(r.url, { url: r.url, ok: r.ok === true, note: String(r.note || '') });
  // 没回答的网址算打不开（没有证据说它可读）
  const results = urls.map(u => got.get(u) || { url: u, ok: false, note: '没有回答' });
  return { results, readable: results.filter(r => r.ok).length };
}

/** dry-run 不打开网页时的那一句：只说获准没有，不说能打开几个 @param {{ known: boolean, open: string[] }} net */
export const dryReason = net => (net.known && !net.open.length
  ? '允许列表里没有这一轮出处网站的域名；网页没有实际打开（加 --probe 用正式任务的渠道真的打开试试）'
  : '检查过了；网页没有实际打开（加 --probe 用正式任务的渠道真的打开几个）');
/** 网址的网站（去掉 www.）；认不出的网址整个当一个 @param {string} u */
export const hostOf = u => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch (e) { return u; } };
/**
 * 实际打开哪几个：任务要用的每个网站一个（获准的在前；没获准的也打开试，记下打不开的原因），最多 max 个——
 * 装定时任务前要看到的是「任务要用的网站都打开过」，不是挑几个能打开的
 * @param {{ known: boolean, open: string[] }} net @param {string[]} urls @param {number} [max]
 */
export function probeSample(net, urls, max = 40) {
  const pool = net.known ? [...net.open, ...urls.filter(u => !net.open.includes(u))] : urls;
  /** @type {Map<string, string>} */
  const byHost = new Map();
  for (const u of pool) if (!byHost.has(hostOf(u))) byHost.set(hostOf(u), u);
  return [...byHost.values()].slice(0, max);
}
/**
 * 资料库的一项：卡的 id，或者共用实体的键（program:、issuer:、deposit:、merchant:）→ 哪一种、键、资料（没有 → null）
 * @param {{ cards: readonly any[], programs?: any, issuers?: any, deposits?: readonly any[], merchants?: readonly any[] }} cat @param {string} id
 */
export function entityOf(cat, id) {
  const [kind, key] = id.includes(':') ? id.split(':') : ['card', id];
  const own = (/** @type {any} */ o) => (o && Object.prototype.hasOwnProperty.call(o, key) ? o[key] : null);
  const obj = kind === 'card' ? cat.cards.find(c => c.id === key) : kind === 'program' ? own(cat.programs) : kind === 'issuer' ? own(cat.issuers)
    : kind === 'deposit' ? (cat.deposits || []).find(d => d.id === key) : kind === 'merchant' ? (cat.merchants || []).find(m => m.key === key) : null;
  return { kind, key, obj: obj || null };
}
/** 一项的出处：sources、换发卡行的公告；商家还有每条专属规则、每种买法的比较依据（paths）的出处（去重） @param {string} kind @param {any} obj @returns {string[]} */
export const sourcesOf = (kind, obj) => [...new Set([...(obj.sources || []), ...(obj.transitions || []).flatMap((/** @type {any} */ x) => x.src || []),
  ...(kind === 'card' ? (obj.goals || []).flatMap((/** @type {any} */ g) => g.src || []) : []),
  ...(kind === 'merchant' ? [...(obj.rules || []).flatMap((/** @type {any} */ r) => r.src || []),
    ...(obj.channels || []).flatMap((/** @type {any} */ ch) => (ch.paths || []).flatMap((/** @type {any} */ p) => p.src || []))] : [])])];
/**
 * 这一轮要用的出处网址：要核对的每张卡、每个共用实体写着的全部出处，加上换发卡行的公告、商家规则的出处。共用实体还没写出处的没有网址（核对时去找）
 * @param {{ cards: readonly any[], programs: Readonly<Record<string, any>>, issuers: Readonly<Record<string, any>>, deposits: readonly any[], merchants?: readonly any[] }} cat
 * @param {{ expected: string[], shared: string[] }} plan @returns {string[]}
 */
export function neededUrls(cat, plan) {
  return [...new Set([...plan.expected, ...plan.shared].map(id => entityOf(cat, id)).filter(e => e.obj).flatMap(e => sourcesOf(e.kind, e.obj)))];
}
/** 每个出处网址是哪几项写着的（这一批的；网址缓存记「读到正文时给哪几项核对过」用） @param {any} cat @param {string[]} ids @returns {Record<string, string[]>} */
export function urlOwners(cat, ids) {
  /** @type {Record<string, string[]>} */
  const out = {};
  for (const id of ids) {
    const e = entityOf(cat, id);
    if (e.obj) for (const u of sourcesOf(e.kind, e.obj)) (out[u] = out[u] || []).push(id);
  }
  return out;
}
/**
 * 探测本身没跑成（Claude 退出了、超时、回答读不出来）：不知道网页能不能读。允许列表里一个都没有 → 记成被拦（没有获准，实际也没打开成）；
 * 不然记成没成功。都不说「能读几个」
 * @param {{ known: boolean, open: string[] }} net @param {{ code: number, timedOut: boolean, err?: string }} p
 */
export function probeFailed(net, p, engine = 'claude') {
  const limited = usageFailure(engine, p);
  if (limited) return { status: 'failed', reason: limited.reason, exit: EXIT.failed };
  if (engine === 'codex') {
    const hint = /in-process app-server|Operation not permitted|Permission denied/.test(p.err || '') ? '；Codex 进程初始化或本机权限失败，请在普通终端中验证'
      : /not logged in|unauthorized|authentication|login required|401/i.test(p.err || '') ? '；请先在普通终端运行 Codex 登录检查' : '';
    return { status: p.timedOut ? 'timeout' : 'failed', reason: `联网探测没有结果（Codex 退出码 ${p.code}${hint}）：未确认网页可读，没有开始核对`, exit: p.timedOut ? EXIT.timeout : EXIT.failed };
  }
  // Claude 启动时要套自己的沙盒（sandbox-exec），套不上就马上退出：在 Claude Code 的会话里跑执行器、Claude Code 正好在升级的那一阵就是这样，过一会儿再跑就好了
  const nested = /sandbox_apply|sandbox-exec/.test(p.err || '');
  const why = p.timedOut ? '联网探测超时'
    : `联网探测没有结果（Claude 退出码 ${p.code}${nested ? '：Claude 没起来，套不上自己的沙盒（sandbox_apply: Operation not permitted）；Claude Code 正在升级时会这样，过一会儿再跑，还不行就在「终端」里跑' : ''}）`;
  if (net.known && !net.open.length) return { status: 'blocked', reason: `网络被拦：允许列表里没有这一轮出处网站的域名，${why}，没有开始核对`, exit: EXIT.blocked };
  return { status: p.timedOut ? 'timeout' : 'failed', reason: `${why}：不知道网页能不能读，没有开始核对`, exit: p.timedOut ? EXIT.timeout : EXIT.failed };
}
/**
 * 正式核对的提示词里那几个占位符的值（执行器用的就是这一份，测试拿真的模板对它）
 * @param {{ plan: { scope: string, expected: string[] }, held: string[], day: string, runId: string, results: string }} o @returns {Record<string, string>}
 */
export function promptVars({ plan, held, day, runId, results }) {
  const shared = plan.shared || [];
  return {
    RESULTS: results, TODAY: day, RUN: runId,
    SCOPE: plan.scope === 'all' ? '资料库全部的卡、积分计划、发卡行、存款产品和商家'
      : `只核对指定的 ${plan.expected.length} 张卡${shared.length ? `和 ${shared.length} 个共用的实体` : ''}（部分范围）`,
    EXPECTED: `卡：${plan.expected.join('、') || '（这一轮没有）'}。共用的实体（每个只核对一次，结果写在 shared 里）：${shared.join('、') || '（这一轮没有）'}`,
    HELD: held.length ? held.filter(id => plan.expected.includes(id)).join('、') || '（这一轮范围里没有）' : '（没有）',
  };
}
/**
 * 正式核对给 Claude 的工具：读写文件、打开网页（WebFetch）、搜索（WebSearch：找官网条款、公告在哪；搜到的摘要只是线索，要打开正式出处读到条款才算核对）、
 * 那几个检查脚本和测试、看 git。没有 git commit、没有 apply；但 Write 加上 node --test 等于能跑任意代码，
 * 所以这只是不鼓励，真正的保证是执行器跑完以后查 HEAD 动没动、改了哪些文件
 */
export const CHECK_TOOLS = ['Read', 'Edit', 'Write', 'Glob', 'Grep', 'WebFetch', 'WebSearch', 'Bash(node tools/catalog-checks.mjs status:*)', 'Bash(node tools/catalog-checks.mjs report:*)',
  'Bash(node tools/catalog-report.mjs:*)', 'Bash(node tools/catalog-keys.mjs:*)', 'Bash(node --test:*)', 'Bash(git status:*)', 'Bash(git diff:*)', 'Bash(git log:*)'].join(',');

// ---------- 用户持有的产品（先核对它们） ----------
/**
 * 备份 / 导入文件（{ state } 或者 state 本身）里没删除的卡连着的资料库 id：在用的在前，关掉的在后（关掉的卡留着档案，也核对），去重。
 * 只要 id：开户日期、尾号、笔记一个字都不拿
 * @param {any} file @returns {string[]}
 */
export function heldProducts(file) {
  const st = file && file.state ? file.state : file;
  const cards = Object.values((st && st.data && st.data.cards) || {}).filter(c => c && !c.deleted && typeof c.product === 'string' && c.product);
  const open = cards.filter(c => c.status !== 'closed').map(c => c.product), closed = cards.filter(c => c.status === 'closed').map(c => c.product);
  return [...new Set([...open, ...closed])];
}
/**
 * 备份里没删除的账户连着的公开存款产品 → 'deposit:<id>'（在用的在前，关了的在后，去重）：先核对它们。
 * 只拿产品 id：尾号、开户日期、余额、笔记一个字都不拿，也不发去搜索
 * @param {any} file @returns {string[]}
 */
export function heldDeposits(file) {
  const st = file && file.state ? file.state : file;
  const accs = Object.values((st && st.data && st.data.accounts) || {}).filter(a => a && !a.deleted && typeof a.product === 'string' && a.product);
  const open = accs.filter(a => a.status !== 'closed').map(a => a.product), closed = accs.filter(a => a.status === 'closed').map(a => a.product);
  return [...new Set([...open, ...closed])].map(id => 'deposit:' + id);
}
/**
 * 后台每周任务交来的持有范围快照（BILLFOLD_HELD_FILE，benefits-weekly.mjs 取远端最新以后写的，只有产品 id）→ { held, heldShared }；
 * 读不出来 → null（调用的地方不拿备份目录里的旧文件代替）
 * @param {string} file
 */
export function heldFromSnapshot(file) {
  try {
    const j = JSON.parse(fs.readFileSync(file, 'utf8'));
    const ids = (/** @type {any} */ a) => (Array.isArray(a) ? a.filter(x => typeof x === 'string' && x) : null);
    const held = ids(j.cards), heldShared = ids(j.deposits);
    return held && heldShared ? { held, heldShared } : null;
  } catch (e) { return null; }
}
/** ../billfold-data（或 BILLFOLD_DATA）里最新的 billfold*.json；没有 → null @param {string} dir */
export function newestBackup(dir) {
  let names = [];
  try { names = fs.readdirSync(dir).filter(n => /^billfold.*\.json$/.test(n)); } catch (e) { return null; }
  const withTime = names.map(n => ({ n, t: fs.statSync(path.join(dir, n)).mtimeMs })).sort((a, b) => b.t - a.t);
  return withTime.length ? path.join(dir, withTime[0].n) : null;
}

// ---------- 节省模式：这一批的简报、打不开的网址 ----------
/** 打不开的网址记在哪（日志目录里，和最近一次的记录在一起） */
export const URL_CACHE = 'billfold-benefits-urls.json';
/** 助手报告「没读到正文」的原因：认得的这几种，别的记成 error */
export const FETCH_WHY = Object.freeze(['403', '404', 'login', 'captcha', 'empty', 'redirect', 'timeout', 'blocked', 'error']);
/**
 * 结果文件里的 fetched（这一轮打开过的官方网址、读到正文没有）：只认 http(s) 的网址，ok 不是 true 的都算没读到；原因认不出的记 error。
 * 403、登录页、空正文这些都是「没读到」，不会当成「没变化」。最多 300 条，同一个网址只留最后一条
 * @param {any} r @returns {{ url: string, ok: boolean, why: string }[]}
 */
export function fetchedOf(r) {
  const list = r && Array.isArray(r.fetched) ? r.fetched : [];
  /** @type {Map<string, { url: string, ok: boolean, why: string }>} */
  const out = new Map();
  for (const x of list.slice(0, 300)) {
    if (!x || typeof x.url !== 'string' || !/^https?:\/\//.test(x.url) || x.url.length > 2000) continue;
    const ok = x.ok === true;
    out.set(x.url, { url: x.url, ok, why: ok ? '' : FETCH_WHY.includes(String(x.why)) ? String(x.why) : 'error' });
  }
  return [...out.values()];
}
/**
 * 打不开的网址记下来：读到了的清掉失败记录（记最近读到的日子，和这一轮靠它核对了哪几项：owners，没成功的项目不算）；没读到的记原因、日子、连着几次。
 * 30 天没再试过的删掉
 * @param {any} cache @param {{ url: string, ok: boolean, why: string }[]} fetched @param {string} day @param {string} run @param {Record<string, string[]>} [owners]
 */
export function updateUrlCache(cache, fetched, day, run, owners = {}) {
  const urls = { ...((cache && cache.urls) || {}) };
  for (const f of fetched) {
    const prev = urls[f.url];
    const used = Object.prototype.hasOwnProperty.call(owners, f.url) ? owners[f.url] : [];
    urls[f.url] = f.ok ? { ok: true, lastTry: day, lastOk: day, fails: 0, run, ...(used.length ? { for: used.slice() } : {}) }
      : { ok: false, why: f.why, lastTry: day, lastOk: prev && prev.lastOk ? prev.lastOk : '', fails: (prev && !prev.ok ? prev.fails || 0 : 0) + 1, run };
  }
  for (const [u, e] of Object.entries(urls)) if (!isDay(e && e.lastTry) || diffDays(day, e.lastTry) > 30) delete urls[u];
  return { version: 1, urls };
}
/**
 * 这一轮（距上次试不到 7 天）已经打不开的网址：只看给的这几个（这一批要用的出处）。过了 7 天的不算——下一轮照样重试，临时的失败不会永久拉黑
 * @param {any} cache @param {string[]} urls @param {string} day @returns {{ url: string, why: string, at: string, fails: number }[]}
 */
export function recentFailures(cache, urls, day) {
  const all = (cache && cache.urls) || {};
  return urls.map(u => ({ u, e: all[u] })).filter(x => x.e && x.e.ok === false && isDay(x.e.lastTry) && x.e.lastTry <= day && diffDays(day, x.e.lastTry) < CYCLE_DAYS)
    .map(x => ({ url: x.u, why: String(x.e.why || 'error'), at: x.e.lastTry, fails: Number(x.e.fails) || 1 }));
}
/**
 * 这一轮（距读到不到 7 天）已经读到正文、资料已经按它核对过的网址（别的项目核对时读的）：只看给的这几个。和卡共用的官方出处不再为商家（或反过来）重新打开。
 * 没记是给哪几项核对的（旧的缓存）不算
 * @param {any} cache @param {string[]} urls @param {string} day @returns {{ url: string, at: string, for: string[] }[]}
 */
export function recentReads(cache, urls, day) {
  const all = (cache && cache.urls) || {};
  return urls.map(u => ({ u, e: all[u] })).filter(x => x.e && x.e.ok === true && isDay(x.e.lastOk) && x.e.lastOk <= day && diffDays(day, x.e.lastOk) < CYCLE_DAYS
    && Array.isArray(x.e.for) && x.e.for.length).map(x => ({ url: x.u, at: x.e.lastOk, for: x.e.for.map(String) }));
}
/**
 * 资料在哪个文件：src/data/ 下写着「id: '<id>'」的那个（卡、存款产品）；积分计划、发卡行、商家在 programs.js、issuers.js、merchants.js
 * @param {string} id @param {Record<string, string>} files 文件名 → 内容
 */
export function dataFileOf(id, files) {
  const [kind, key] = id.includes(':') ? id.split(':') : ['card', id];
  if (kind === 'program') return 'src/data/programs.js';
  if (kind === 'issuer') return 'src/data/issuers.js';
  if (kind === 'merchant') return 'src/data/merchants.js';
  const pat = new RegExp(`id: ['"]${key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}['"]`);
  const f = Object.keys(files).find(n => pat.test(files[n]));
  return f ? 'src/data/' + f : '';
}
/**
 * 这一批的简报（给助手先读的，只有这几项）：名字、资料在哪个文件、出处、最近一次核对（哪天、结果、最近完整成功、没确认的项目）、资料里写着的待确认、
 * 核对清单哪天写的、这一轮已经打不开的网址、这一轮别的项目已经读到正文的网址（reads：不再打开，对照那几项的资料）；
 * 卡写着商家专属规则的、商家规则写的是哪几张卡（src/data/merchants.js：卡的倍数改了，商家规则不能还是旧的）；这一批几项共用的出处（只打开一次）。
 * 没有用户的任何记录（尾号、日期、笔记），也不说用户持有几张
 * @param {{ ids: string[], cat: { cards: readonly any[], programs: any, issuers: any, deposits: readonly any[], merchants?: readonly any[] }, checks: any, shared: any, coverage: any,
 *   failures: { url: string, why: string, at: string, fails: number }[], reads?: { url: string, at: string, for: string[] }[], files: Record<string, string>, day: string }} o
 */
export function batchBrief({ ids, cat, checks, shared, coverage, failures, reads = [], files, day }) {
  const text = (/** @type {any} */ v) => (v && typeof v === 'object' ? v.en || v['zh-Hans'] || '' : String(v || ''));
  const merchants = cat.merchants || [];
  const out = [`# 这一批的简报（${day}）`, '', '只核对下面这几项；资料只读这里指出的那几段。'];
  /** @type {Map<string, string[]>} 出处 → 这一批写着它的几项 */
  const owners = new Map();
  // 这一批已经说了打不开的网址：不再列进「共用的出处」（免得一句说别打开、一句说打开一次）
  const seenBad = new Set();
  // 读过它的那几项最近一次没确认的（核对清单的对照不算）：那几件事不算对照过，不能照抄
  const openOf = (/** @type {string} */ x) => { const ch = x.includes(':') ? shared[x] : checks[x];
    return ch && ch.result !== 'ok' && Array.isArray(ch.open) ? ch.open.filter((/** @type {any} */ o) => o.what !== 'coverage').map((/** @type {any} */ o) => `${o.what}（${o.why}）`) : []; };
  for (const id of ids) {
    const { kind, key, obj } = entityOf(cat, id);
    if (!obj) { out.push('', `## ${id}`, '资料库里没有这一项'); continue; }
    const ch = kind === 'card' ? checks[key] : shared[id];
    const cov = coverage && coverage[kind === 'card' ? 'card:' + key : id];
    const srcs = sourcesOf(kind, obj);
    for (const u of srcs) owners.set(u, [...(owners.get(u) || []), id]);
    const bad = failures.filter(f => srcs.includes(f.url));
    // 别的项目（不在这一批的）这一轮已经读到正文、按它核对过自己的资料：同一件事对照它们的资料，不为它再打开；这一项自己的事实、要写 ok 的官方完整清单照常打开
    const read = reads.filter(r => srcs.includes(r.url) && r.for.some(x => !ids.includes(x)));
    for (const f of bad) seenBad.add(f.url);
    // 卡 ↔ 商家专属规则：同一件事（Prime Visa 在 Whole Foods 几倍）两处都写着，改一处要对照另一处
    // 规则写成结果文件里的写法（rule:<序号>，从 0 起），助手照抄进 open、核对清单不会错位；商家核对时记了对不上的也写出来（核对这张卡时照正式出处两处一起改）
    const mRules = kind === 'card' ? merchants.flatMap(m => (m.rules || []).map((/** @type {any} */ r, i) => {
      if (r.product !== key) return '';
      const c = (shared['merchant:' + m.key] && shared['merchant:' + m.key].open || []).find((/** @type {any} */ o) => o.what === 'rule:' + i && o.why === 'conflict');
      return `merchant:${m.key} 的 rule:${i}（${r.rate}${c ? '；商家核对时记了和这张卡对不上' : ''}）`;
    }).filter(Boolean)) : [];
    // 某种买法写着这张卡另外按哪一类比（paths）：卡的类别、自选的选项改了，这几处也要对照
    const mPaths = kind === 'card' ? merchants.flatMap(m => (m.channels || []).flatMap((/** @type {any} */ ch) => (ch.paths || [])
      .filter((/** @type {any} */ p) => (p.products || []).includes(key)).map((/** @type {any} */ p) => `merchant:${m.key} 的 channel:${ch.key} 按 ${p.cat}（${p.basis || '?'}）`))) : [];
    const mCards = kind === 'merchant' ? [...new Set([...(obj.rules || []).map((/** @type {any} */ r) => r.product),
      ...(obj.channels || []).flatMap((/** @type {any} */ ch) => (ch.paths || []).flatMap((/** @type {any} */ p) => p.products || []))])] : [];
    out.push('', `## ${id}：${text(obj.name) || key}`,
      `- 资料：${dataFileOf(id, files) || '（找不到）'}`,
      `- 出处：${srcs.length ? srcs.join(' ') : '（还没有，核对时找官方出处）'}`,
      `- 最近一次核对：${ch ? `${ch.at} ${ch.result}；最近完整成功 ${ch.ok || '没有'}` : '还没核对过'}`,
      `- 没确认的：${ch && ch.open && ch.open.length ? ch.open.map((/** @type {any} */ o) => `${o.what}（${o.why}）`).join('、') : '没有'}`,
      `- 资料里写着的待确认：${Array.isArray(obj.pending) && obj.pending.length ? obj.pending.map((/** @type {any} */ p) => p.on).join('、') : '没有'}`,
      `- 核对清单：${cov && cov.at ? `${cov.at} 写的${cov.at === day ? '' : '（这一轮要重新对照才能写 ok）'}` : '还没有（要写 ok 得这一轮照官网写好）'}`,
      `- 这一轮已经打不开（本轮不要再打开，找别的官方入口）：${bad.length ? bad.map(f => `${f.url}（${f.why}，${f.at}）`).join(' ') : '没有'}`);
    if (read.length) out.push(`- 这一轮别的项目已经读过（按它核对了那几项自己的资料）：${read.map(r => `${r.url}（${r.at}，${r.for.map(x => { const o = openOf(x); return o.length ? `${x} 没确认的：${o.join('、')}` : x; }).join('、')}）`).join(' ')}——那几项资料里写着、而且不在没确认里的同一件事直接对照，不为它再打开；这一项自己的事实、要写 ok 时对照的官方完整清单照常打开`);
    if (mRules.length) out.push(`- 商家专属规则也写着这张卡（src/data/merchants.js）：${mRules.join('、')}——这张卡的倍数、资格、起止改了（或者商家核对时记了对不上），照正式出处这几条和卡一起改成一样的`);
    if (mPaths.length) out.push(`- 商家的比较依据也写着这张卡（src/data/merchants.js 的 paths）：${mPaths.join('、')}——这张卡的类别、自选的选项改了，这几处要一起对照`);
    if (mCards.length) out.push(`- 商家规则、比较依据写的卡：${mCards.join('、')}（倍数、资格、类别要和卡的资料、出处一致；一家银行的分类只写它自己的卡）`);
  }
  // 同一个网址这一批里几项都用：只打开一次，读到的正文给这几项共用
  const both = [...owners].filter(([u, xs]) => xs.length > 1 && !seenBad.has(u));
  if (both.length) out.push('', '## 这一批共用的出处（每个最多打开一次，读到的正文给写着它的几项共用）', ...both.map(([u, xs]) => `- ${u}：${xs.join('、')}`));
  const held = reviewHoldBrief(ids, day);
  if (held) out.push('', held);
  return out.join('\n') + '\n';
}

// ---------- 结果：和这一轮的预期名单对 ----------
/**
 * 检查这一轮的结果文件：格式（catalog-checks 的 resultProblems：日期写法、认不认得的卡和共用实体、重复、ok / partial / failed、待确认项目）、
 * 日期是不是这一轮的那天、运行标识对不对、有没有预期名单以外的、有没有漏掉的（卡和共用的实体都查）。
 * problems 是「这份结果不能用」的（不写进 checks.js）；missing 是漏掉的（能用的照样写进去，但这一轮不算完整、不算成功）
 * @param {any} r @param {{ day: string, runId: string, expected: string[], cards: readonly { id: string, benefits?: readonly { key: string }[], goals?: readonly { key: string }[] }[],
 *   shared?: string[], entities?: Readonly<Record<string, { rules?: number }>> | null }} o
 * @returns {{ problems: string[], missing: string[], extra: string[], dupes: string[] }}
 */
export function checkResults(r, { day, runId, expected, cards, shared = [], entities = null }) {
  if (!r || typeof r !== 'object' || Array.isArray(r)) return { problems: ['结果不是一个对象'], missing: [...expected, ...shared], extra: [], dupes: [] };
  const problems = resultProblems(r, cards, entities);
  if (r.date !== day) problems.push(`date 是「${r.date}」，这一轮是 ${day}`);
  if (r.run !== runId) problems.push(`run 是「${r.run}」，这一轮的运行标识是 ${runId}`);
  const idsOf = (/** @type {any} */ list) => (Array.isArray(list) ? list.map((/** @type {any} */ c) => c && c.id).filter((/** @type {any} */ id) => typeof id === 'string') : []);
  const seen = new Set(), dupes = new Set();
  for (const id of [...idsOf(r.cards), ...idsOf(r.shared)]) { if (seen.has(id)) dupes.add(id); seen.add(id); }
  const want = [...expected, ...shared];
  const extra = [...seen].filter(id => !want.includes(id));
  if (extra.length) problems.push(`有这一轮范围以外的：${extra.join('、')}`);
  return { problems, missing: want.filter(id => !seen.has(id)), extra, dupes: [...dupes] };
}

// ---------- 判定 ----------
/**
 * 这一次的结果：先看跑没跑成（被拦、超时、Claude 出错、没写结果、结果对不上），再看有没有改了不该改的、测试过没过，
 * 再看有没有漏卡（漏了的不算成功），最后按核对结果的小结（全部 ok → 成功，有 ok 或 partial → 部分，都没成 → 失败）
 * @param {{ blocked?: string, timedOut?: boolean, claudeExit?: number | null, committed?: string, results?: boolean, problems?: string[], missing?: string[], outside?: string[],
 *   testsOk?: boolean, summary?: { ok: number, partial: number, failed: number } | null }} r
 * @returns {{ status: 'success' | 'partial' | 'incomplete' | 'failed' | 'blocked' | 'timeout', reason: string, exit: number }}
 */
export function decide(r) {
  if (r.blocked) return { status: 'blocked', reason: r.blocked, exit: EXIT.blocked };
  if (r.timedOut) return { status: 'timeout', reason: '超过时限，停下来了', exit: EXIT.timeout };
  if (r.claudeExit) return { status: 'failed', reason: `Claude 退出码 ${r.claudeExit}`, exit: EXIT.failed };
  if (r.committed) return { status: 'failed', reason: `核对的时候有了新的提交（${r.committed}，不该提交）：没有写核对结果，留给人看`, exit: EXIT.failed };
  if (!r.results) return { status: 'failed', reason: '没有写核对结果', exit: EXIT.failed };
  if (r.problems && r.problems.length) return { status: 'failed', reason: `结果对不上，没有写进去：${r.problems.slice(0, 3).join('；')}`, exit: EXIT.failed };
  if (r.outside && r.outside.length) return { status: 'failed', reason: `改了核对不该改的文件，没有提交：${r.outside.join('、')}`, exit: EXIT.failed };
  if (r.testsOk === false) return { status: 'failed', reason: '测试没过，没有提交（改动留着给人看）', exit: EXIT.failed };
  if (r.missing && r.missing.length) return { status: 'incomplete', reason: `漏了 ${r.missing.length} 项没核对：${r.missing.slice(0, 8).join('、')}${r.missing.length > 8 ? ' …' : ''}`, exit: EXIT.incomplete };
  const s = r.summary || { ok: 0, partial: 0, failed: 0 };
  const total = s.ok + s.partial + s.failed;
  if (total && s.ok === total) return { status: 'success', reason: '这一轮的卡和共用的实体都核对成功', exit: EXIT.success };
  if (s.ok || s.partial) return { status: 'partial', reason: `成功 ${s.ok}、部分 ${s.partial}、没成功 ${s.failed}（看 src/data/checks.js 的待确认项目）`, exit: EXIT.partial };
  return { status: 'failed', reason: '一项也没核对成功（网页打不开、条款不明确）', exit: EXIT.failed };
}
/** 记录的一行：时间 状态 退出码 原因 [调用了几次助手] [CLI 报告的用量] [范围] [运行] [提交]（每一批的用量这样长期留在日志里） @param {Date} at @param {{ status: string, reason: string, exit: number }} d @param {{ commit?: string, scope?: string, run?: string }} [more] */
export const statusLine = (at, d, more = {}) => `${at.toISOString()} status=${d.status} exit=${d.exit} ${d.reason}${typeof more.agentCalls === 'number' ? ` calls=${more.agentCalls}` : ''}${more.usage && more.usage.reported ? ` tokens=${more.usage.total}${more.usage.input != null ? ` in=${more.usage.input} cached=${more.usage.cachedInput} out=${more.usage.output}` : ''}` : ''}${more.scope ? ` scope=${more.scope}` : ''}${more.run ? ` run=${more.run}` : ''}${more.commit ? ` commit=${more.commit}` : ''}`;
/**
 * 资料的版本日期（src/data/catalog.js 的 CATALOG_VERSION）跟着核对成功的那天走：有卡核对成功（ok）就说明资料截至这一天是对的，
 * 版本日期不早于它（tests/catalog.test.mjs 查「核对日期不晚于资料版本」：不推的话，没改资料、只核对成功的一轮会因为测试没过而提交不了）。
 * 已经不早于这一天、或者没有成功的卡 → 原样
 * @param {string} source catalog.js 的内容 @param {string} day @param {{ ok: number }} summary @returns {string}
 */
export function bumpCatalogVersion(source, day, summary) {
  if (!summary.ok) return source;
  return source.replace(/export const CATALOG_VERSION = '(\d{4}-\d{2}-\d{2})';/, (m, v) => (v >= day ? m : `export const CATALOG_VERSION = '${day}';`));
}
/**
 * 提交信息：一句话（Claude 在结果里写的 summary，去掉换行、限长），后面带上数字、范围（部分范围的写明只核对了几张）、漏了几张（不完整）和运行标识——
 * Chi 在 GitHub Desktop 里推送前看的就是它，不能读起来像一次完整、干净的核对
 * @param {any} r @param {string} day @param {string} runId @param {{ ok: number, partial: number, failed: number }} s
 * @param {{ scope?: string, expected?: number, shared?: number, missing?: string[] }} [o]
 */
export function commitMessage(r, day, runId, s, o = {}) {
  const said = r && typeof r.summary === 'string' ? r.summary.replace(/\s+/g, ' ').trim().slice(0, 120) : '';
  const tags = [o.scope === 'subset' ? `部分范围：只核对指定的 ${o.expected} 张卡${o.shared ? `和 ${o.shared} 个共用的实体` : ''}` : '',
    o.missing && o.missing.length ? `不完整：漏了 ${o.missing.length} 项` : ''].filter(Boolean);
  return `资料核对 ${day}：${said ? said + '；' : ''}成功 ${s.ok}、部分 ${s.partial}、没成功 ${s.failed}${tags.length ? `（${tags.join('；')}）` : ''}（运行 ${runId}）`;
}
/**
 * 资料库现在的样子（卡的 id 和福利的 key）：另开一个 node 进程读，拿到的是磁盘上最新的（Claude 改过以后的），不是这个进程开头 import 的那份。读不出来 → null
 * @returns {{ id: string, benefits: { key: string }[], goals: { key: string }[] }[] | null}
 */
export function catalogShape() {
  const code = "import('./src/data/catalog.js').then(m => console.log(JSON.stringify(m.CARDS.map(c => ({ id: c.id, benefits: (c.benefits || []).map(b => ({ key: b.key })), goals: (c.goals || []).map(g => ({ key: g.key })) })))))";
  const out = run('node', ['--input-type=module', '-e', code]);
  if (out.status !== 0) return null;
  try { return JSON.parse(out.stdout); } catch (e) { return null; }
}

/**
 * 资料库现在的样子里共用的实体（积分计划、发卡行、存款产品、商家 → 规则有几条、商家有哪几种买法）：另开一个 node 进程读磁盘上最新的（Claude 改过以后的）。读不出来 → null
 * @returns {Record<string, { rules?: number }> | null}
 */
export function sharedShape() {
  const code = "Promise.all([import('./src/data/catalog.js'), import('./tools/catalog-checks.mjs')]).then(([m, cc]) => "
    + 'console.log(JSON.stringify(cc.entitiesOf({ programs: m.PROGRAMS, issuers: m.ISSUERS, deposits: m.DEPOSITS || [], merchants: m.MERCHANTS || [] }))))';
  const out = run('node', ['--input-type=module', '-e', code]);
  if (out.status !== 0) return null;
  try { return JSON.parse(out.stdout); } catch (e) { return null; }
}

/**
 * 资料库现在的样子（Claude 改过以后的）里，哪几项的官方清单这一天逐项对照完了（卡的 id、共用实体的键）：另开一个 node 进程读磁盘上最新的资料和清单。
 * 读不出来 → null（当成都没对照完：只能算部分成功，不会多算成功）
 * @param {string} day @returns {Record<string, boolean> | null}
 */
export function coverageDone(day) {
  const code = `const day = ${JSON.stringify(day)}; Promise.all([import('./src/data/catalog.js'), import('./tools/catalog-checks.mjs')]).then(async ([m, cc]) => { `
    + 'const more = { programs: m.PROGRAMS, issuers: m.ISSUERS, deposits: m.DEPOSITS || [], merchants: m.MERCHANTS || [] }; const f = await cc.completeOn(m.CARDS, m.COVERAGE, day, more); '
    + 'const ids = [...m.CARDS.map(c => c.id), ...Object.keys(cc.entitiesOf(more))]; console.log(JSON.stringify(Object.fromEntries(ids.map(id => [id, f(id)])))); })';
  const out = run('node', ['--input-type=module', '-e', code]);
  if (out.status !== 0) return null;
  try { return JSON.parse(out.stdout); } catch (e) { return null; }
}

/** 不复用助手写入前的模块缓存。读不到时不能宣称暂停事实得到保留。 */
export function coverageSnapshot() {
  const out = run('node', ['--input-type=module', '-e', "import('./src/data/coverage.js').then(m => console.log(JSON.stringify(m.COVERAGE)))"]);
  if (out.status !== 0) return null;
  try { return JSON.parse(out.stdout); } catch (e) { return null; }
}

// ---------- 跑 ----------
/** @param {string} cmd @param {string[]} args */
const run = (cmd, args) => spawnSync(cmd, args, { cwd: ROOT, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
const git = (/** @type {string[]} */ ...args) => run('git', args);

/**
 * 跑一个子进程（Claude），超过 ms 就停掉：它自己一个进程组，停的时候整组一起停（先 TERM，30 秒后 KILL）——只停它自己的话，它开的子进程
 * 还拿着输出的管道，这边要一直等到那些子进程自己结束。输出写进 log，也收一份（探测要读）。返回 { code, timedOut, out }
 * @param {string} bin @param {string[]} args @param {number} ms @param {NodeJS.WritableStream} log
 * @returns {Promise<{ code: number, timedOut: boolean, out: string, err: string }>}
 */
export function runChild(bin, args, ms, log) {
  return new Promise(resolve => {
    const child = spawn(bin, args, { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'], detached: true });
    let timedOut = false, cancelled = false, done = false, exited = false, exitCode = 1, out = '', err = '';
    let killTimer;
    const keep = (/** @type {Buffer} */ b) => { if (out.length < 4_000_000) out += b.toString(); };
    child.stdout.on('data', keep);
    // stderr 也留一点：Claude 根本没起来的原因在这里（比如套不上沙盒）
    // 最后的错误往往在长工具日志之后；保留尾部，否则只剩退出码、丢掉真正的失败原因。
    child.stderr.on('data', (/** @type {Buffer} */ b) => { err = (err + b.toString()).slice(-100_000); });
    child.stdout.pipe(log, { end: false });
    child.stderr.pipe(log, { end: false });
    const group = (/** @type {NodeJS.Signals} */ sig) => { try { process.kill(-(/** @type {number} */ (child.pid)), sig); } catch (e) { /* 已经没了 */ } };
    const closePipes = () => { group('SIGKILL'); child.stdout.destroy(); child.stderr.destroy(); };
    /** @param {number} code */
    const finish = code => { if (done) return; done = true; clearTimeout(timer); clearTimeout(killTimer); process.off('SIGINT', interrupt); process.off('SIGTERM', terminate); resolve({ code, timedOut, out, err, cancelled }); };
    const stop = () => { group('SIGTERM'); if (!killTimer) killTimer = setTimeout(() => group('SIGKILL'), 30_000).unref(); };
    const interrupt = () => { cancelled = true; stop(); };
    const terminate = () => { cancelled = true; stop(); };
    process.on('SIGINT', interrupt); process.on('SIGTERM', terminate);
    const timer = setTimeout(() => {
      timedOut = true;
      stop();
      if (exited) { closePipes(); finish(exitCode); }
    }, ms);
    child.on('error', () => finish(127));
    // 正常退出要等管道读完，末尾的额度错误不能丢；超时／取消仍立即结束，不等残留子进程占着管道。
    child.on('exit', code => {
      exited = true; exitCode = code == null ? 1 : code;
      if (timedOut || cancelled) { closePipes(); finish(cancelled ? 130 : exitCode); }
    });
    child.on('close', () => finish(cancelled ? 130 : exitCode));
  });
}

async function main(argv) {
  const args = parseArgs(argv);
  const dry = args.dry;
  const engine = selectedEngine();
  const who = agentName(engine);
  const decideFor = o => { const d = decide(o); return { ...d, reason: engine === 'codex' ? d.reason.replaceAll('Claude', 'Codex') : d.reason }; };
  // BILLFOLD_LOG_DIR：试跑（假的 Claude、验超时）时把记录写到别处，不混进真正的记录
  const logDir = process.env.BILLFOLD_LOG_DIR || path.join(os.homedir(), 'Library', 'Logs');
  fs.mkdirSync(logDir, { recursive: true });
  const logFile = path.join(logDir, 'billfold-benefits.log');
  const lastFile = path.join(logDir, 'billfold-benefits-last.json');
  const log = fs.createWriteStream(logFile, { flags: 'a' });
  const say = (/** @type {string} */ s) => { log.write(s + '\n'); console.log(s); };
  const started = new Date();
  const day = `${started.getFullYear()}-${String(started.getMonth() + 1).padStart(2, '0')}-${String(started.getDate()).padStart(2, '0')}`;
  const runId = makeRunId(day, process.pid, randomBytes(3).toString('hex'));
  /** @type {Record<string, any>} */
  const facts = { run: runId, engine, agentCalls: 0, usage: blankUsage() };
  // 每调用一次助手：记一次，CLI 报告了用量的加进去（报告的是 tokens，不是剩余额度、不是费用）
  const counted = (/** @type {{ out: string, err: string }} */ res) => { facts.agentCalls++; const u = agentUsage(engine, res); addUsage(facts.usage, u ? { ...u, reported: 1 } : null, 1); if (u) facts.usage.source = u.source; };
  const json = engine === 'codex' && process.env.BILLFOLD_CODEX_JSON === '1';
  /** @param {{ status: string, reason: string, exit: number }} d @param {Record<string, any>} [more] */
  const finish = (d, more = {}) => {
    Object.assign(facts, more);
    say(statusLine(new Date(), d, facts));
    // dry-run 不算一次核对：不改「最近一次」（安装定时任务前看的是它）
    if (!dry) fs.writeFileSync(lastFile, JSON.stringify({ at: new Date().toISOString(), day, ...d, ...facts }, null, 2) + '\n');
    log.end();
    return d.exit;
  };
  say(`==== ${started.toISOString()} 开始资料核对（${ROOT}，运行 ${runId}）${dry ? '（只检查，不核对）' : ''}`);
  if (args.errors.length) return finish({ status: 'failed', reason: args.errors.join('；'), exit: EXIT.setup });

  const lockDir = lockPath(ROOT, os.tmpdir());
  const lock = acquireLock(lockDir, process.pid, isAlive);
  if (!lock.ok) return finish({ status: 'skipped', reason: `已经有一个在跑（pid ${lock.holder}）`, exit: EXIT.busy });
  if (lock.stale) say(`收回了上一次没释放的锁（pid ${lock.stale}）`);
  try {
    const st = git('status', '--porcelain');
    if (st.status !== 0) return finish({ status: 'failed', reason: '读不了 git status', exit: EXIT.setup });
    const dirty = dirtyFiles(st.stdout);
    if (dirty.length) return finish({ status: 'skipped', reason: `仓库有没提交的修改，不动：${dirty.slice(0, 5).join('、')}${dirty.length > 5 ? ' …' : ''}`, exit: EXIT.dirty });
    const branch = git('rev-parse', '--abbrev-ref', 'HEAD').stdout.trim();
    if (branch !== 'main') return finish({ status: 'skipped', reason: `不在 main 上（现在是 ${branch}），不动`, exit: EXIT.dirty });

    const { CARDS, PROGRAMS, ISSUERS, DEPOSITS, MERCHANTS } = await import(pathToFileURL(path.join(ROOT, 'src/data/catalog.js')).href);
    const cat = { cards: CARDS, programs: PROGRAMS, issuers: ISSUERS, deposits: DEPOSITS || [], merchants: MERCHANTS || [] };
    const ids = CARDS.map((/** @type {any} */ c) => c.id);
    const ent0 = entitiesOf(cat);
    const sharedAll = Object.keys(ent0);
    // 点名的卡连着的：发卡行、积分计划，和写着这张卡的商家（商家专属规则不能比卡的资料旧）
    const linked = (/** @type {string} */ id) => { const card = CARDS.find((/** @type {any} */ c) => c.id === id); return [...linkedShared(card, ent0), ...linkedMerchants(card, cat.merchants)]; };
    const dataDir = process.env.BILLFOLD_DATA || path.join(ROOT, '..', 'billfold-data');
    let held = /** @type {string[]} */ ([]), heldShared = /** @type {string[]} */ ([]);
    if (process.env.BILLFOLD_HELD_FILE) {
      // 后台每周任务已经取了远端最新的持有范围：照它的，读不出来就停（不换成备份目录里可能过时的文件）
      const snap = heldFromSnapshot(process.env.BILLFOLD_HELD_FILE);
      if (!snap) return finish({ status: 'failed', reason: '持有范围快照读不出来，没有开始核对', exit: EXIT.setup });
      ({ held, heldShared } = snap);
    } else {
      const backup = newestBackup(dataDir);
      if (backup) {
        try { const f = JSON.parse(fs.readFileSync(backup, 'utf8')); held = heldProducts(f); heldShared = heldDeposits(f); } catch (e) { say('读不了备份：' + /** @type {any} */ (e).message); }
      }
    }
    const plan = planScope(ids, held, args.only, { all: sharedAll, of: linked, heldShared, includeLinked: !args.economy });
    if (plan.unknown.length) return finish({ status: 'failed', reason: `资料库里没有这些：${plan.unknown.join('、')}`, exit: EXIT.setup });
    Object.assign(facts, { scope: plan.scope, expected: plan.expected.length, shared: plan.shared.length, economy: args.economy, expectedIds: [...plan.expected, ...plan.shared] });
    say(plan.scope === 'all'
      ? `范围：资料库全部 ${plan.expected.length} 张卡、${plan.shared.length} 个共用的实体（积分计划、发卡行、存款产品、商家，每个只核对一次）${held.length ? `，先核对持有的 ${held.filter(id => ids.includes(id)).length} 张（从仓库外的备份只读出资料库 id）` : '（没找到用户的备份 ../billfold-data/billfold*.json：按资料库的顺序）'}`
      : `范围：只核对指定的 ${plan.expected.length} 张卡和 ${plan.shared.length} 个共用的实体（部分范围：不算一次完整的核对，不能拿来装定时任务）`);

    // 联网第一步：获准访问（本机网络设置里的允许列表，加上不用列也放行的域名；设置在仓库外的私人目录里）。这只说明准不准去
    // 要实际打开的出处：每张卡、每个共用实体写着的出处、换发卡行的公告（共用实体还没写出处的，只能核对时去找）；每个网站实际打开一个
    const urls = neededUrls(cat, plan);
    const netFile = process.env.BILLFOLD_NETWORK || path.join(dataDir, 'benefits-network.json');
    // Claude 的代理允许列表不代表 Codex 的权限；Codex 用自己的网页工具实测，不读取或修改那份设置。
    const net = networkCheck(urls, engine === 'claude' ? allowTextOf(readNetworkConfig(netFile, ROOT, os.homedir())) : null);
    say(`核对助手：${who}；网页渠道：${agentChannel(engine)}`);
    if (net.known) say(`获准访问：${net.open.length} / ${urls.length} 个出处网站的域名在本机的网络允许列表里（只是准去，还没实际打开）`);
    else say(engine === 'codex' ? 'Codex 使用自己的网页渠道，不套用 Claude 的允许列表；能否读取以实际打开结果为准' : '没有本机的网络设置（允许列表）：不知道获准没有，要实际打开才知道');
    facts.allowed = net.known ? net.open.length : null;
    // 任务要用的网站、不在允许列表里的网站（装定时任务前要看：tools/benefits-install.mjs 的 canInstall）
    facts.hosts = [...new Set(urls.map(hostOf))].sort();
    facts.blockedHosts = net.known ? [...new Set(net.blocked.map(hostOf))].sort() : null;

    const bin = agentBinary(engine);
    if (dry && !args.probe) {
      // 没打开网页：只说获准没有，不说能打开几个
      return finish({ status: 'dry-run', reason: dryReason(net), exit: EXIT.success });
    }
    if (!bin) return finish({ status: 'failed', reason: `找不到 ${who} 可执行文件；请安装 CLI 或设置 ${engine === 'codex' ? 'CODEX_BIN' : 'CLAUDE_BIN'}`, exit: EXIT.setup });

    // 联网第二步：实际可读——用正式任务同一个渠道（无界面的 Claude，只准用 WebFetch）真的打开几个出处网页。
    // 允许列表里一个都没有也照样试（列表可能不全）：读不了才算被拦
    if (!args.economy || args.probe) {
      const sample = probeSample(net, urls);
      if (sample.length < facts.hosts.length) { facts.probeCapped = facts.hosts.length - sample.length; say(`要用的网站有 ${facts.hosts.length} 个，这次只打开前 ${sample.length} 个（还有 ${facts.probeCapped} 个没试）`); }
      say(`实际打开 ${sample.length} 个出处网页试试（任务要用的每个网站一个；正式任务的渠道：${agentChannel(engine)}）`);
      const probeMin = Number(process.env.BILLFOLD_PROBE_MIN) || 6;
      const p = await runChild(bin, agentArgs(engine, { prompt: probePrompt(sample, runId, engine), root: ROOT, probe: true, turns: sample.length * 2 + 4, json }), probeMin * 60_000, log);
      counted(p);
      const probe = p.timedOut || p.code ? null : parseProbe(agentText(p.out), sample, runId);
      if (!probe) return finish(probeFailed(net, p, engine));
      facts.readable = probe.readable;
      facts.probed = sample.length;
      facts.readHosts = [...new Set(probe.results.filter(r => r.ok).map(r => hostOf(r.url)))].sort();
      facts.unreadHosts = [...new Set([...probe.results.filter(r => !r.ok).map(r => hostOf(r.url)), ...facts.hosts.filter((/** @type {string} */ x) => !sample.some(u => hostOf(u) === x))])].sort();
      for (const r of probe.results) say(`  ${r.ok ? '读到了' : '打不开'} ${r.url}${r.note ? `（${r.note}）` : ''}`);
      say(`实际可读：${probe.readable} / ${sample.length}`);
      if (!probe.readable) return finish(decideFor({ blocked: `网络被拦：实际打开的 ${sample.length} 个出处网页一个都读不了，没有开始核对` }));
      if (dry) return finish({ status: 'dry-run', reason: `检查过了：实际打开 ${sample.length} 个出处网页，读到 ${probe.readable} 个`, exit: EXIT.success });
    } else {
      facts.probed = 0;
      facts.readHosts = [];
      facts.unreadHosts = [...facts.hosts];
      say('节省模式：省去独立探测，只启动一次正式核对；网站能否读取由核对结果说明，不预先声称可读');
    }

    // 正式核对
    const results = path.join(os.tmpdir(), `billfold-checks-${runId}.json`);
    fs.rmSync(results, { force: true });
    // 节省模式（后台排班的一批）：精简的提示词 + 这一批的简报；全量核对、换了提示词模板的照旧
    const compact = args.economy && !process.env.BILLFOLD_PROMPT_FILE;
    const template = fs.readFileSync(process.env.BILLFOLD_PROMPT_FILE || path.join(ROOT, compact ? 'tools/benefits-batch.prompt.md' : 'tools/benefits-update.prompt.md'), 'utf8');
    const urlFile = path.join(logDir, URL_CACHE);
    let urlCache = null;
    try { urlCache = JSON.parse(fs.readFileSync(urlFile, 'utf8')); } catch (e) { urlCache = null; }
    const brief = path.join(os.tmpdir(), `billfold-brief-${runId}.md`);
    const reviewIds = [...plan.expected, ...plan.shared];
    const heldBrief = reviewHoldBrief(reviewIds, day);
    const heldBefore = heldBrief ? coverageSnapshot() : {};
    if (!heldBefore) return finish({ status: 'failed', reason: '暂停事实的核对清单读不出来，没有开始', exit: EXIT.setup });
    const heldSetupProblems = heldCoverageProblems(heldBefore, heldBefore, reviewIds, day);
    if (heldSetupProblems.length) return finish({ status: 'failed', reason: heldSetupProblems.join('；'), exit: EXIT.setup });
    facts.reviewHolds = reviewIds.flatMap(id => holdsFor(id, day).map(h => ({ id: h.id, entity: h.entity, topic: h.topic, resume: h.resume })));
    if (compact) {
      const { CHECKS: C0, SHARED_CHECKS: S0 } = await import(pathToFileURL(path.join(ROOT, 'src/data/checks.js')).href);
      const { COVERAGE } = await import(pathToFileURL(path.join(ROOT, 'src/data/coverage.js')).href);
      const files = Object.fromEntries(fs.readdirSync(path.join(ROOT, 'src/data')).filter(n => n.endsWith('.js')).map(n => [n, fs.readFileSync(path.join(ROOT, 'src/data', n), 'utf8')]));
      const failures = recentFailures(urlCache, urls, day);
      const reads = recentReads(urlCache, urls, day);
      facts.knownFailedUrls = failures.length;
      facts.knownReadUrls = reads.length;
      fs.writeFileSync(brief, batchBrief({ ids: [...plan.expected, ...plan.shared], cat, checks: C0, shared: S0 || {}, coverage: COVERAGE || {}, failures, reads, files, day }), { mode: 0o600 });
    }
    const prompt = buildPrompt(promptFor(engine, template), { ...promptVars({ plan, held, day, runId, results }), ...(compact ? { BRIEF: brief } : {}) });
    // 非精简模式也必须有同一份暂停规则，不能从另一入口绕过。
    if (!compact && heldBrief) prompt.text += '\n\n' + heldBrief;
    if (prompt.left.length) { fs.rmSync(brief, { force: true }); return finish({ status: 'failed', reason: `提示词里还有没替换的占位符：${prompt.left.join('、')}，没有开始`, exit: EXIT.setup }); }
    const minutes = Number(process.env.BILLFOLD_TIMEOUT_MIN) || 180;
    say(`开 ${who} 核对（最多 ${minutes} 分钟），结果写到 ${results}`);
    // 权限只给核对要用的（读写文件、打开网页、跑那几个检查脚本和测试、看 git），没有 git commit。但 Edit / Write 能改任何文件，
    // node --test 也能跑自己写的文件（等于能跑任意代码），所以权限挡不住；真正的保证在后面：执行器自己查 HEAD 动没动、改了哪些文件，对得上才写核对结果、提交
    const head0 = git('rev-parse', 'HEAD').stdout.trim();
    const c = await runChild(bin, agentArgs(engine, { json, prompt: (args.economy && !compact ? '节省模式：只核对下面预期名单明确列出的项目，不核对或修改未列出的共用实体；已有来源和待确认项作为导航，但本轮确认仍须实际读到官方正文。同一失败网址最多尝试两次，仍不可读就记录缺口，不循环重试。不自行运行发布脚本或全套测试（执行器统一执行），只运行必要的资料格式检查。\n\n' : '') + prompt.text, root: ROOT, probe: false, tools: CHECK_TOOLS }), minutes * 60_000, log);
    counted(c);
    fs.rmSync(brief, { force: true });
    // 先看 HEAD：Claude 出错退出、超时以前也可能提交过，要说出来（不然下一次在它上面接着提交、没人发现）
    const head1 = git('rev-parse', 'HEAD').stdout.trim();
    if (head1 !== head0) return finish(decideFor({ claudeExit: 0, results: true, committed: head1.slice(0, 7) }), { claudeExit: c.code, timedOut: c.timedOut });
    const limited = !c.timedOut && usageFailure(engine, c);
    if (limited) return finish({ status: 'failed', reason: limited.reason, exit: EXIT.failed }, { usageLimited: true, retryHint: limited.retryHint, agentExit: c.code });
    if (c.timedOut || c.code) return finish(decideFor({ timedOut: c.timedOut, claudeExit: c.code }));
    if (!fs.existsSync(results)) return finish(decideFor({ claudeExit: 0, results: false }));
    let r;
    try { r = JSON.parse(fs.readFileSync(results, 'utf8')); } catch (e) { return finish(decideFor({ claudeExit: 0, results: true, problems: ['结果文件读不出来（不是 JSON）'] })); }
    // 对着 Claude 改过以后的资料库查（它可能加了福利、在待确认项目里写了新的 key）：另开一个进程读，不用开头 import 进来的那份
    const fresh = catalogShape(), freshShared = sharedShape();
    if (!fresh || !freshShared) return finish(decideFor({ claudeExit: 0, results: true, problems: ['资料库读不出来（可能改坏了）'] }));
    const chk = checkResults(r, { day, runId, expected: plan.expected, cards: fresh, shared: plan.shared, entities: freshShared });
    Object.assign(facts, { missing: chk.missing, dupes: chk.dupes, extra: chk.extra });
    if (chk.problems.length) return finish(decideFor({ claudeExit: 0, results: true, problems: chk.problems }));
    if (heldBrief) {
      const heldAfter = coverageSnapshot();
      const problems = heldAfter ? heldCoverageProblems(heldBefore, heldAfter, reviewIds, day) : ['暂停事实的核对清单读不出来'];
      if (problems.length) return finish(decideFor({ claudeExit: 0, results: true, problems }));
    }
    const changed = dirtyFiles(git('status', '--porcelain').stdout);
    const outside = changedOutside(changed);
    if (changed.includes('src/data/checks.js')) outside.push('src/data/checks.js（核对结果由执行器写）');
    if (outside.length) return finish(decideFor({ claudeExit: 0, results: true, outside }));
    // 对得上：写进 checks.js（只写结果里有的卡；漏掉的不动），跑发布清单和测试，过了才提交
    const { CHECKS, SHARED_CHECKS } = await import(pathToFileURL(path.join(ROOT, 'src/data/checks.js')).href + `?run=${runId}`);
    // 两个方向都对照过才算完整成功：官方清单没逐项对照完的（读不出来也一样）降成部分成功
    const done = coverageDone(day);
    const applied = applyResults(CHECKS, r, { complete: id => !!(done && done[id]), shared: SHARED_CHECKS || {} });
    if (applied.downgraded.length) { facts.downgraded = applied.downgraded; say(`官方清单或已暂停的具体缺口仍未完成，只算部分成功：${applied.downgraded.join('、')}`); }
    fs.writeFileSync(path.join(ROOT, 'src/data/checks.js'), checksSource(applied.checks, applied.shared));
    // 每一项这一次的结果（排班记「最近一次尝试」「最近一次完整成功」用；清单没对照完被降成部分的照降了的记）
    facts.items = Object.fromEntries([...plan.expected.map(id => [id, applied.checks[id]]), ...plan.shared.map(id => [id, applied.shared[id]])]
      .filter(([, ch]) => ch).map(([id, ch]) => [id, { result: ch.result, ok: ch.ok || '' }]));
    // 打不开的网址记下来（只有网址、原因、日子）：这一轮不再让助手打开；读到了的清掉。
    // 「靠它核对了哪几项」是说资料已经按它核对过：只算这一轮结果里真有、没失败的项目（漏掉的那几项留着的是旧记录，不算），提交了才记（下面 markOwners）
    const fetched = fetchedOf(r);
    let cacheNow = urlCache;
    if (fetched.length) {
      cacheNow = updateUrlCache(urlCache, fetched, day, runId);
      fs.writeFileSync(urlFile, JSON.stringify(cacheNow, null, 2) + '\n', { mode: 0o600 });
      facts.fetched = { ok: fetched.filter(f => f.ok).length, failed: fetched.filter(f => !f.ok).length };
    }
    const checked = [...r.cards, ...(Array.isArray(r.shared) ? r.shared : [])].filter((/** @type {any} */ x) => x && x.result !== 'failed' && !chk.missing.includes(x.id)).map((/** @type {any} */ x) => String(x.id));
    const markOwners = () => {
      const read = fetched.filter(f => f.ok);
      if (read.length) fs.writeFileSync(urlFile, JSON.stringify(updateUrlCache(cacheNow, read, day, runId, urlOwners(cat, checked)), null, 2) + '\n', { mode: 0o600 });
    };
    // 写进去了：临时的结果文件不用留着（对不上的那些留着给人看）
    fs.rmSync(results, { force: true });
    const catFile = path.join(ROOT, 'src/data/catalog.js');
    const catSrc = fs.readFileSync(catFile, 'utf8'), bumped = bumpCatalogVersion(catSrc, day, applied.summary);
    if (bumped !== catSrc) fs.writeFileSync(catFile, bumped);
    facts.summary = applied.summary;
    const rel = run('node', ['scripts/prepare-release.mjs']);
    // BILLFOLD_SKIP_TESTS：试跑执行器本身时不跑整套测试（记下来，这样的一次不能拿来装定时任务）
    const skipTests = process.env.BILLFOLD_SKIP_TESTS === '1';
    if (skipTests) facts.testsSkipped = true;
    const tests = rel.status !== 0 ? rel : skipTests ? { status: 0 } : run('node', ['--test', ...fs.readdirSync(path.join(ROOT, 'tests')).filter(n => n.endsWith('.test.mjs')).map(n => 'tests/' + n)]);
    if (tests.status !== 0) return finish(decideFor({ claudeExit: 0, results: true, testsOk: false }));
    facts.testsPassed = !skipTests;
    facts.resultsComplete = !chk.missing.length;
    git('add', '-A');
    const complete = plan.scope === 'all' && !chk.missing.length;
    const d = decideFor({ claudeExit: 0, results: true, missing: chk.missing, testsOk: true, summary: applied.summary });
    // 同一天又核对了一遍、什么都没变：没有要提交的，照实际的结果记，不当成提交失败
    if (git('diff', '--cached', '--quiet').status === 0) { markOwners(); return finish(d, { commit: '', nothing: true, pushed: false, complete }); }
    const cm = git('commit', '-m', commitMessage(r, day, runId, applied.summary, { scope: plan.scope, expected: plan.expected.length, shared: plan.shared.length, missing: chk.missing }));
    const commit = cm.status === 0 ? git('rev-parse', '--short', 'HEAD').stdout.trim() : '';
    if (!commit) return finish({ status: 'failed', reason: '提交没成功（改动留着给人看）', exit: EXIT.failed });
    markOwners();
    // 提交了不等于用户用上了：要在 GitHub Desktop 上推送、Pages 发布以后，设备上的 App 才会提示新版
    return finish(d, { commit, pushed: false, complete });
  } finally {
    releaseLock(lockDir);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main(process.argv.slice(2)).then(code => { process.exitCode = code; }, e => { console.error(e); process.exitCode = 1; });
}
