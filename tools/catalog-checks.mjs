// 资料库的联网核对结果：node tools/catalog-checks.mjs <命令>
//   apply 结果.json [--dry-run]   把一次核对的结果写进 src/data/checks.js（每周核对的最后一步；--dry-run 只说会怎么改）
//   status 结果.json              这一次核对整体怎么样：success（每一项都核对成功）/ partial（有的成功、有的没成功）/ failed（一项也没成功），退出码 0 / 3 / 4
//   report [--today YYYY-MM-DD]   列出没核对成功过的、最近一次没成功的、有待确认项目的卡和共用的实体
// 结果.json（核对的人 / Claude 写）：{ date: 'YYYY-MM-DD', cards: [{ id, result: 'ok' | 'partial' | 'failed', open: [{ what, why }] }], shared?: [{ id, result, open }] }
//   cards：资料库的卡（id 是卡的 id）。result：ok 这张卡的年费、官方名称、发卡行、每项福利、攒点都对着官网核对完了；partial 只核对了一部分、或者有的条款不明确；
//   failed 网页打不开、什么也没核对成。open 的 what 是 'page'（网页）| 'fee' | 'name' | 'bank' | 'earn' | 'redeem' | 'coverage' | 'benefit:<key>' | 'who:<key>'（适用条件）| 'goal:<key>'（消费或资格点数目标）
//   shared：好几张卡共用的实体，每一轮只核对一次：积分计划 'program:<键>'（兑换方式、官方比例、转点伙伴、过期规则、限时活动）、
//   发卡行 'issuer:<键>'（公开的申卡规则：哪条是条款、哪条是经验）、存款产品 'deposit:<id>'（官方名称、银行、公开 APY 和条件）、
//   商家 'merchant:<key>'（src/data/merchants.js：商家专属规则的倍数、资格、起止、上限，每种买法收哪几种卡组织、按哪个类别比）。
//   open 的 what 是 'page' | 'name' | 'bank' | 'apy' | 'terms' | 'redeem' | 'partners' | 'expiry' | 'promo' | 'coverage' | 'rule:<序号>' | 'accept' | 'channel:<买法>'
//   两种的 open（partial、failed 必须有，ok 必须是空的）：why 是 'blocked'（打不开 / 被拦）| 'unclear'（条款不明确）| 'partial'（只看到一部分）| 'conflict'（几处说法不一样）
// 写进去的规矩：ok 才把 ok（最近一次成功核对的日子）改成这一天；partial、failed 只记 at / result / open，ok 留原来的——
// 「看到了官网」不等于核对完了，没核对完的不能让 App 写成「已核对」。没在结果里的不动。
// 完整成功还要两个方向都对照过：结果写 ok、但这一项的核对清单（src/data/coverage.js）不是这一天写的、有漏项或没确认的、本地有对不上的
// → 只能算 partial（open 记一项 coverage / partial），最近成功的日子不推进（src/core/coverage.js 的 coverageComplete）。
// 个人的开卡 / 开户奖励不在这里（用户自己的记录，核对不碰）。算法的函数导出了，tests/catalogChecks.test.mjs 用编的资料测。
import { readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { isDay, cmpDay } from '../src/core/days.js';
import { holdsFor, REVIEW_HOLDS } from './benefits-review-holds.mjs';

const CHECKS_FILE = fileURLToPath(new URL('../src/data/checks.js', import.meta.url));
const RESULTS = ['ok', 'partial', 'failed'];
const WHYS = ['blocked', 'unclear', 'partial', 'conflict'];
const WHAT = /^(?:page|fee|name|bank|earn|redeem|coverage|(?:benefit|who|goal):[A-Za-z0-9_-]+)$/;
const SHARED_WHAT = /^(?:page|name|bank|apy|terms|redeem|partners|expiry|promo|coverage|accept|rule:\d+|channel:[A-Za-z0-9_-]+)$/;
const SHARED_ID = /^(?:program|issuer|deposit|merchant):[A-Za-z0-9_-]+$/;

/**
 * @typedef {{ what: string, why: string }} Open
 * @typedef {{ ok: string, at: string, result: 'ok' | 'partial' | 'failed', open: Open[] }} Check
 * @typedef {{ id: string, result: string, open?: Open[] }} Row
 * @typedef {{ date: string, cards: Row[], shared?: Row[] }} Results
 * @typedef {Readonly<Record<string, { rules?: number, channels?: string[] }>>} Entities 共用的实体：键 → 规则有几条（查 rule:<序号>）、商家有哪几种买法（查 channel:<买法>）
 */

/**
 * 资料库里共用的实体（每一轮只核对一次）：积分计划、发卡行、存款产品、商家 → { 'program:ur': {}, 'issuer:amex': { rules: 3 }, 'merchant:costco': { rules: 0, channels: […] }, … }
 * @param {{ programs?: Readonly<Record<string, any>>, issuers?: Readonly<Record<string, any>>, deposits?: readonly any[], merchants?: readonly any[] }} cat
 * @returns {Record<string, { rules?: number, channels?: string[] }>}
 */
export function entitiesOf({ programs = {}, issuers = {}, deposits = [], merchants = [] }) {
  /** @type {Record<string, { rules?: number, channels?: string[] }>} */
  const out = {};
  for (const k of Object.keys(programs)) out['program:' + k] = {};
  for (const [k, v] of Object.entries(issuers)) out['issuer:' + k] = { rules: Array.isArray(v && v.rules) ? v.rules.length : 0 };
  for (const d of deposits) if (d && d.id) out['deposit:' + d.id] = {};
  for (const m of merchants) if (m && m.key) out['merchant:' + m.key] = { rules: Array.isArray(m.rules) ? m.rules.length : 0, channels: (m.channels || []).map((/** @type {any} */ c) => c.key) };
  return out;
}
/** 一张卡连着的共用实体：发卡行、积分计划（资料库里有的） @param {any} card @param {Entities} ent @returns {string[]} */
export const linkedShared = (card, ent) => ['issuer:' + (card && card.issuer), 'program:' + (card && card.program)].filter(k => Object.prototype.hasOwnProperty.call(ent, k));
/**
 * 一张卡连着的商家（只排和持有的产品实际有关的）：商家专属规则写的就是这张卡、某种买法的比较依据（paths）写着这张卡（Customized Cash 在 Home Depot 按家装、网购比）、
 * 这是那一家的商店卡、这张卡在以那一家命名的类别（ownCats：Costco、Apple）有攒点规则。
 * 只在通用类别（超市、网购）上有倍数的不算：那是卡自己的资料，核对卡就核对了；商家受理哪几种卡组织也不算（不然每张卡都连着每一家、每一张网购卡连着每一家网店）
 * @param {any} card @param {readonly any[]} merchants @returns {string[]}
 */
export function linkedMerchants(card, merchants) {
  if (!card) return [];
  const cats = new Set((card.earn || []).flatMap((/** @type {any} */ r) => (Array.isArray(r && r.cats) ? r.cats : [])));
  const inPaths = (/** @type {any} */ m) => (m.channels || []).some((/** @type {any} */ ch) => (ch.paths || []).some((/** @type {any} */ p) => (p.products || []).includes(card.id)));
  return (merchants || []).filter(m => m && m.key && ((m.rules || []).some((/** @type {any} */ r) => r && r.product === card.id) || inPaths(m)
    || (card.store && card.store.merchant === m.key) || (m.ownCats || []).some((/** @type {string} */ k) => cats.has(k)))).map(m => 'merchant:' + m.key);
}

/** @param {any} c @param {string} at @param {string[]} out */
function rowProblems(c, at, out) {
  if (!RESULTS.includes(c.result)) out.push(`${at}：result 要是 ok / partial / failed`);
  const open = Array.isArray(c.open) ? c.open : [];
  if (c.result === 'ok' && open.length) out.push(`${at}：ok 的不能有没确认的项目（有就是 partial）`);
  if ((c.result === 'partial' || c.result === 'failed') && !open.length) out.push(`${at}：${c.result} 要写清楚哪几项没确认（open）`);
  return open;
}

/**
 * 检查结果文件：有问题 → 一句一句的说明（数组），没问题 → []
 * @param {any} r @param {readonly { id: string, benefits?: readonly { key: string }[], goals?: readonly { key: string }[] }[]} cards @param {Entities | null} [entities] 共用的实体（不给 = 结果里不能有 shared）
 */
export function resultProblems(r, cards, entities = null) {
  const out = [];
  if (!r || typeof r !== 'object') return ['结果不是一个对象'];
  if (!isDay(r.date)) out.push(`date 要是 YYYY-MM-DD，不是「${r.date}」`);
  if (!Array.isArray(r.cards)) return [...out, 'cards 要是数组'];
  const byId = new Map(cards.map(c => [c.id, c]));
  const seen = new Set();
  for (const [i, c] of r.cards.entries()) {
    const at = `cards[${i}]（${c && c.id}）`;
    if (!c || !byId.has(c.id)) { out.push(`${at}：资料库里没有这张卡`); continue; }
    if (seen.has(c.id)) out.push(`${at}：重复了`);
    seen.add(c.id);
    const open = rowProblems(c, at, out);
    const keys = new Set((byId.get(c.id).benefits || []).map(b => b.key));
    const goalKeys = new Set((byId.get(c.id).goals || []).map(g => g.key));
    for (const o of open) {
      if (!o || !WHAT.test(String(o.what)) || !WHYS.includes(o.why)) { out.push(`${at}：open 里的 ${JSON.stringify(o)} 看不懂`); continue; }
      const k = String(o.what).split(':')[1];
      if (k && !(String(o.what).startsWith('goal:') ? goalKeys : keys).has(k)) out.push(`${at}：没有${String(o.what).startsWith('goal:') ? '消费达标项目' : '福利'}「${k}」`);
    }
  }
  if (r.shared === undefined) return out;
  if (!Array.isArray(r.shared)) return [...out, 'shared 要是数组'];
  const ent = entities || {};
  const seenShared = new Set();
  for (const [i, c] of r.shared.entries()) {
    const at = `shared[${i}]（${c && c.id}）`;
    if (!c || !SHARED_ID.test(String(c.id)) || !Object.prototype.hasOwnProperty.call(ent, c.id)) { out.push(`${at}：资料库里没有这个积分计划 / 发卡行 / 存款产品 / 商家`); continue; }
    if (seenShared.has(c.id)) out.push(`${at}：重复了`);
    seenShared.add(c.id);
    for (const o of rowProblems(c, at, out)) {
      if (!o || !SHARED_WHAT.test(String(o.what)) || !WHYS.includes(o.why)) { out.push(`${at}：open 里的 ${JSON.stringify(o)} 看不懂`); continue; }
      const m = /^rule:(\d+)$/.exec(String(o.what));
      if (m && !(Number(m[1]) < (ent[c.id].rules || 0))) out.push(`${at}：没有第 ${m[1]} 条规则`);
      // 买法、受理方式只有商家有
      const ch = /^channel:(.+)$/.exec(String(o.what));
      if (ch && !(ent[c.id].channels || []).includes(ch[1])) out.push(`${at}：没有买法「${ch[1]}」`);
      if (o.what === 'accept' && !ent[c.id].channels) out.push(`${at}：accept（受理方式）只有商家有`);
    }
  }
  return out;
}

/**
 * 把一次核对的结果合进原来的：ok → ok、at 都是这一天，open 清空；partial / failed → 只改 at、result、open（ok 不动）。
 * complete(id)：这一项的官方清单逐项对照完了没有（卡传卡的 id，共用的实体传 'program:ur' 这种；不给 = 不查，旧的用法）；
 * 结果写 ok 但没对照完的，当成 partial、open 记 coverage。shared：共用实体原来的核对记录（src/data/checks.js 的 SHARED_CHECKS）。
 * holds：已确认取证边界的具体缺口。暂停不推进 ok、不清空该缺口；failed 仍是 failed，其余政策照常。
 * 没在结果里的不动。返回新的两份（不改传进来的）和这一次的小结；downgraded 是清单或暂停缺口未完成而被降为部分的项目。
 * @param {Readonly<Record<string, Check>>} checks @param {Results} r @param {{ complete?: (id: string) => boolean, shared?: Readonly<Record<string, Check>>, holds?: readonly import('./benefits-review-holds.mjs').ReviewHold[] }} [opts]
 * @returns {{ checks: Record<string, Check>, shared: Record<string, Check>, summary: { ok: number, partial: number, failed: number }, status: 'success' | 'partial' | 'failed', downgraded: string[] }}
 */
export function applyResults(checks, r, { complete, shared = {}, holds = REVIEW_HOLDS } = {}) {
  const summary = { ok: 0, partial: 0, failed: 0 };
  /** @type {string[]} */
  const downgraded = [];
  /** @param {Readonly<Record<string, Check>>} before @param {readonly Row[]} rows */
  const merge = (before, rows) => {
    /** @type {Record<string, Check>} */
    const next = { ...before };
    for (const c0 of rows) {
      // 现有资料核实了、但官方清单没逐项对照完：不能算完整成功
      const held = holdsFor(c0.id, r.date, holds);
      const needsCoverage = c0.result === 'ok' && complete && !complete(c0.id);
      const resultAfterHold = c0.result === 'ok' && (needsCoverage || held.length) ? 'partial' : c0.result;
      const open = [...(c0.open || []), ...(needsCoverage ? [{ what: 'coverage', why: 'partial' }] : []), ...held.map(h => h.open)]
        .filter((o, i, all) => all.findIndex(x => x.what === o.what && x.why === o.why) === i);
      const c = { ...c0, result: resultAfterHold, open };
      if (c.result !== c0.result) downgraded.push(c0.id);
      const prev = next[c.id] || { ok: '', at: '', result: 'failed', open: [] };
      const result = /** @type {Check['result']} */ (c.result);
      summary[result]++;
      next[c.id] = { ok: result === 'ok' ? r.date : prev.ok, at: r.date, result, open: result === 'ok' ? [] : (c.open || []).map(o => ({ what: o.what, why: o.why })) };
    }
    return next;
  };
  const nextCards = merge(checks, r.cards);
  const nextShared = merge(shared, Array.isArray(r.shared) ? r.shared : []);
  const total = summary.ok + summary.partial + summary.failed;
  const status = total && summary.ok === total ? 'success' : summary.ok || summary.partial ? 'partial' : 'failed';
  return { checks: nextCards, shared: nextShared, summary, status, downgraded };
}
/**
 * 资料库现在的样子算出来的「哪几项的官方清单这一天对照完了」（catalog-checks 的命令行、执行器另开的进程都用这一个）：
 * 卡传卡的 id，共用的实体传 'program:ur' 这种
 * @param {readonly any[]} cards @param {Readonly<Record<string, any>>} coverage @param {string} day
 * @param {{ programs?: Readonly<Record<string, any>>, issuers?: Readonly<Record<string, any>>, deposits?: readonly any[], merchants?: readonly any[] }} [more]
 * @returns {Promise<(id: string) => boolean>}
 */
export async function completeOn(cards, coverage, day, more = {}) {
  const { entityRefs, coverageComplete } = await import('../src/core/coverage.js');
  const cat = { cards, ...more };
  return id => {
    const key = SHARED_ID.test(id) ? id : 'card:' + id;
    const refs = entityRefs(key, cat, day);
    return !!refs && coverageComplete(coverage[key], refs, day);
  };
}

/** @param {Readonly<Record<string, Check>>} checks */
const lines = checks => Object.keys(checks).sort().map(id => {
  const c = checks[id];
  const open = c.open.map(o => `{ what: '${o.what}', why: '${o.why}' }`).join(', ');
  return `  '${id}': { ok: '${c.ok}', at: '${c.at}', result: '${c.result}', open: [${open}] },`;
});
/** src/data/checks.js 的内容：按 id 排好，每次写出来的一样 @param {Readonly<Record<string, Check>>} checks @param {Readonly<Record<string, Check>>} [shared] */
export function checksSource(checks, shared = {}) {
  const sharedLines = lines(shared);
  return `// @ts-check
// 资料库最近的联网核对：tools/catalog-checks.mjs apply 写的，不要手改（规矩见 docs/CATALOG.md「定期核对」）。
// ok：最近一次完整核对成功的日子（App 写「资料核对于 …」）；at / result：最近一次核对是哪天、结果（ok 成功、partial 只核对了一部分、failed 没成功）；
// open：最近一次没能确认的几项（App 在卡片页最下面、那一个框下面列出来）。没核对成功的 ok 是 ''：「看到了官网」不等于核对完了
/** @typedef {{ what: string, why: 'blocked' | 'unclear' | 'partial' | 'conflict' }} OpenItem */
/** @typedef {{ ok: string, at: string, result: 'ok' | 'partial' | 'failed', open: readonly OpenItem[] }} Check */

/** 资料库的每张卡（键是卡的 id） @type {Readonly<Record<string, Check>>} */
export const CHECKS = Object.freeze({
${lines(checks).join('\n')}
});

/** 共用的实体（每一轮只核对一次）：积分计划 'program:<键>'、发卡行 'issuer:<键>'、存款产品 'deposit:<id>'、商家 'merchant:<key>'；没有的 = 还没核对过 @type {Readonly<Record<string, Check>>} */
export const SHARED_CHECKS = Object.freeze({
${sharedLines.length ? sharedLines.join('\n') + '\n' : ''}});
`;
}

/**
 * report 的几行：没核对成功过的、最近一次没成功的、有待确认项目的（按最近一次核对的日子，早的在前）
 * @param {Readonly<Record<string, Check>>} checks @param {readonly { id: string }[]} items 卡，或者 { id: 'program:ur' } 这种共用的实体
 */
export function pendingRows(checks, items) {
  return items.map(c => ({ id: c.id, check: checks[c.id] || null }))
    .filter(r => !r.check || !r.check.ok || r.check.result !== 'ok')
    // 没核对过的最先，再按最近一次核对的日子（早的在前）
    .sort((a, b) => (a.check ? 1 : 0) - (b.check ? 1 : 0) || cmpDay(a.check ? a.check.at : '', b.check ? b.check.at : '') || (a.id < b.id ? -1 : 1));
}

async function main(argv) {
  const [cmd, file, ...rest] = argv;
  const { CARDS, COVERAGE, PROGRAMS, ISSUERS, DEPOSITS, MERCHANTS } = await import('../src/data/catalog.js');
  const { CHECKS, SHARED_CHECKS } = await import('../src/data/checks.js');
  const more = { programs: PROGRAMS, issuers: ISSUERS, deposits: DEPOSITS || [], merchants: MERCHANTS || [] };
  const ent = entitiesOf(more);
  if (cmd === 'apply' || cmd === 'status') {
    if (!file) { console.error('要给结果文件：node tools/catalog-checks.mjs ' + cmd + ' 结果.json'); return 2; }
    let r;
    try { r = JSON.parse(readFileSync(file, 'utf8')); } catch (e) { console.error('读不了结果文件：' + e.message); return 2; }
    const problems = resultProblems(r, CARDS, ent);
    if (problems.length) { console.error('结果文件有问题，没有写：\n- ' + problems.join('\n- ')); return 2; }
    const out = applyResults(CHECKS, r, { complete: await completeOn(CARDS, COVERAGE, r.date, more), shared: SHARED_CHECKS });
    console.log(`${r.date}：核对成功 ${out.summary.ok} 项、部分 ${out.summary.partial} 项、没成功 ${out.summary.failed} 项（卡 ${r.cards.length} 张、共用的实体 ${(r.shared || []).length} 个）→ ${out.status}`);
    if (out.downgraded.length) console.log(`官方清单还没逐项对照完（src/data/coverage.js），只算部分成功：${out.downgraded.join('、')}`);
    if (cmd === 'status') return out.status === 'success' ? 0 : out.status === 'partial' ? 3 : 4;
    if (rest.includes('--dry-run')) return 0;
    writeFileSync(CHECKS_FILE, checksSource(out.checks, out.shared));
    console.log('写好了 src/data/checks.js');
    return 0;
  }
  if (cmd === 'report') {
    const show = (/** @type {ReturnType<typeof pendingRows>} */ rows) => {
      for (const r of rows) {
        const c = r.check;
        console.log(`${r.id.padEnd(34)} ${c ? `成功 ${c.ok || '—'} · 最近 ${c.at} ${c.result}` : '还没核对过'}${c && c.open.length ? ' · 待确认：' + c.open.map(o => o.what + '(' + o.why + ')').join(', ') : ''}`);
      }
    };
    const rows = pendingRows(CHECKS, CARDS);
    show(rows);
    console.log(`${rows.length} / ${CARDS.length} 张卡要再核对`);
    const ids = Object.keys(ent).map(id => ({ id }));
    const shared = pendingRows(SHARED_CHECKS, ids);
    show(shared);
    console.log(`${shared.length} / ${ids.length} 个共用的实体（积分计划、发卡行、存款产品、商家）要再核对`);
    return 0;
  }
  console.error('用法：node tools/catalog-checks.mjs apply|status 结果.json [--dry-run] | report');
  return 2;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main(process.argv.slice(2)).then(code => process.exit(code), e => { console.error(e); process.exit(1); });
}
