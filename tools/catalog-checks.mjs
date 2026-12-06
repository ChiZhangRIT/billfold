// 资料库的联网核对结果：node tools/catalog-checks.mjs <命令>
//   apply 结果.json [--dry-run]   把一次核对的结果写进 src/data/checks.js（每周核对的最后一步；--dry-run 只说会怎么改）
//   status 结果.json              这一次核对整体怎么样：success（每张都核对成功）/ partial（有的成功、有的没成功）/ failed（一张也没成功），退出码 0 / 3 / 4
//   report [--today YYYY-MM-DD]   列出没核对成功过的、最近一次没成功的、有待确认项目的卡
// 结果.json（核对的人 / Claude 写）：{ date: 'YYYY-MM-DD', cards: [{ id, result: 'ok' | 'partial' | 'failed', open: [{ what, why }] }] }
//   result：ok 这张卡的年费、每项福利、攒点、花点都对着官网核对完了；partial 只核对了一部分、或者有的条款不明确；failed 网页打不开、什么也没核对成
//   open（partial、failed 必须有，ok 必须是空的）：没能确认的几项。what 是 'page'（网页）| 'fee' | 'earn' | 'redeem' | 'benefit:<key>' | 'who:<key>'（适用条件）；
//   why 是 'blocked'（打不开 / 被拦）| 'unclear'（条款不明确）| 'partial'（只看到一部分）| 'conflict'（几处说法不一样）
// 写进去的规矩：ok 才把 ok（最近一次成功核对的日子）改成这一天；partial、failed 只记 at / result / open，ok 留原来的——
// 「看到了官网」不等于核对完了，没核对完的不能让 App 写成「已核对」。没在结果里的卡不动。
// 完整成功还要两个方向都对照过：结果写 ok、但这一张的核对清单（src/data/coverage.js）不是这一天写的、有漏项或没确认的、本地有对不上的
// → 只能算 partial（open 记一项 coverage / partial），最近成功的日子不推进（src/core/coverage.js 的 coverageComplete）。
// 算法的函数导出了，tests/catalogChecks.test.mjs 用编的卡测。
import { readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { isDay, cmpDay } from '../src/core/days.js';

const CHECKS_FILE = fileURLToPath(new URL('../src/data/checks.js', import.meta.url));
const RESULTS = ['ok', 'partial', 'failed'];
const WHYS = ['blocked', 'unclear', 'partial', 'conflict'];
const WHAT = /^(?:page|fee|earn|redeem|coverage|(?:benefit|who):[A-Za-z0-9_-]+)$/;

/**
 * @typedef {{ what: string, why: string }} Open
 * @typedef {{ ok: string, at: string, result: 'ok' | 'partial' | 'failed', open: Open[] }} Check
 * @typedef {{ date: string, cards: { id: string, result: string, open?: Open[] }[] }} Results
 */

/**
 * 检查结果文件：有问题 → 一句一句的说明（数组），没问题 → []
 * @param {any} r @param {readonly { id: string, benefits?: readonly { key: string }[] }[]} cards
 */
export function resultProblems(r, cards) {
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
    if (!RESULTS.includes(c.result)) out.push(`${at}：result 要是 ok / partial / failed`);
    const open = Array.isArray(c.open) ? c.open : [];
    if (c.result === 'ok' && open.length) out.push(`${at}：ok 的不能有没确认的项目（有就是 partial）`);
    if ((c.result === 'partial' || c.result === 'failed') && !open.length) out.push(`${at}：${c.result} 要写清楚哪几项没确认（open）`);
    const keys = new Set((byId.get(c.id).benefits || []).map(b => b.key));
    for (const o of open) {
      if (!o || !WHAT.test(String(o.what)) || !WHYS.includes(o.why)) { out.push(`${at}：open 里的 ${JSON.stringify(o)} 看不懂`); continue; }
      const k = String(o.what).split(':')[1];
      if (k && !keys.has(k)) out.push(`${at}：没有福利「${k}」`);
    }
  }
  return out;
}

/**
 * 把一次核对的结果合进原来的：ok → ok、at 都是这一天，open 清空；partial / failed → 只改 at、result、open（ok 不动）。
 * complete(id)：这一张的官方清单逐项对照完了没有（不给 = 不查，旧的用法）；结果写 ok 但没对照完的，当成 partial、open 记 coverage。
 * 没在结果里的卡不动。返回新的一份（不改传进来的）和这一次的小结；downgraded 是因为清单没对照完被降成部分的几张
 * @param {Readonly<Record<string, Check>>} checks @param {Results} r @param {{ complete?: (id: string) => boolean }} [opts]
 * @returns {{ checks: Record<string, Check>, summary: { ok: number, partial: number, failed: number }, status: 'success' | 'partial' | 'failed', downgraded: string[] }}
 */
export function applyResults(checks, r, { complete } = {}) {
  /** @type {Record<string, Check>} */
  const next = { ...checks };
  const summary = { ok: 0, partial: 0, failed: 0 };
  /** @type {string[]} */
  const downgraded = [];
  for (const c0 of r.cards) {
    // 现有资料核实了、但官方清单没逐项对照完：不能算完整成功
    const c = c0.result === 'ok' && complete && !complete(c0.id) ? { ...c0, result: 'partial', open: [{ what: 'coverage', why: 'partial' }] } : c0;
    if (c !== c0) downgraded.push(c0.id);
    const prev = next[c.id] || { ok: '', at: '', result: 'failed', open: [] };
    const result = /** @type {Check['result']} */ (c.result);
    summary[result]++;
    next[c.id] = { ok: result === 'ok' ? r.date : prev.ok, at: r.date, result, open: result === 'ok' ? [] : (c.open || []).map(o => ({ what: o.what, why: o.why })) };
  }
  const total = summary.ok + summary.partial + summary.failed;
  const status = total && summary.ok === total ? 'success' : summary.ok || summary.partial ? 'partial' : 'failed';
  return { checks: next, summary, status, downgraded };
}
/**
 * 资料库现在的样子算出来的「哪几张的官方清单这一天对照完了」（catalog-checks 的命令行、执行器另开的进程都用这一个）
 * @param {readonly any[]} cards @param {Readonly<Record<string, any>>} coverage @param {string} day
 * @returns {Promise<(id: string) => boolean>}
 */
export async function completeOn(cards, coverage, day) {
  const { cardRefs, coverageComplete } = await import('../src/core/coverage.js');
  const byId = new Map(cards.map(c => [c.id, c]));
  return id => coverageComplete(coverage['card:' + id], cardRefs(byId.get(id), day), day);
}

/** src/data/checks.js 的内容：按卡 id 排好，每次写出来的一样 @param {Readonly<Record<string, Check>>} checks */
export function checksSource(checks) {
  const lines = Object.keys(checks).sort().map(id => {
    const c = checks[id];
    const open = c.open.map(o => `{ what: '${o.what}', why: '${o.why}' }`).join(', ');
    return `  '${id}': { ok: '${c.ok}', at: '${c.at}', result: '${c.result}', open: [${open}] },`;
  });
  return `// @ts-check
// 资料库每张卡最近的联网核对：tools/catalog-checks.mjs apply 写的，不要手改（规矩见 docs/CATALOG.md「定期核对」）。
// ok：最近一次完整核对成功的日子（App 写「资料核对于 …」）；at / result：最近一次核对是哪天、结果（ok 成功、partial 只核对了一部分、failed 没成功）；
// open：最近一次没能确认的几项（App 在卡片页最下面列出来）。没核对成功的卡 ok 是 ''：「看到了官网」不等于核对完了
/** @typedef {{ what: string, why: 'blocked' | 'unclear' | 'partial' | 'conflict' }} OpenItem */
/** @typedef {{ ok: string, at: string, result: 'ok' | 'partial' | 'failed', open: readonly OpenItem[] }} Check */

/** @type {Readonly<Record<string, Check>>} */
export const CHECKS = Object.freeze({
${lines.join('\n')}
});
`;
}

/**
 * report 的几行：没核对成功过的、最近一次没成功的、有待确认项目的卡（按最近一次核对的日子，早的在前）
 * @param {Readonly<Record<string, Check>>} checks @param {readonly { id: string }[]} cards
 */
export function pendingRows(checks, cards) {
  return cards.map(c => ({ id: c.id, check: checks[c.id] || null }))
    .filter(r => !r.check || !r.check.ok || r.check.result !== 'ok')
    // 没核对过的最先，再按最近一次核对的日子（早的在前）
    .sort((a, b) => (a.check ? 1 : 0) - (b.check ? 1 : 0) || cmpDay(a.check ? a.check.at : '', b.check ? b.check.at : '') || (a.id < b.id ? -1 : 1));
}

async function main(argv) {
  const [cmd, file, ...rest] = argv;
  const { CARDS, COVERAGE } = await import('../src/data/catalog.js');
  const { CHECKS } = await import('../src/data/checks.js');
  if (cmd === 'apply' || cmd === 'status') {
    if (!file) { console.error('要给结果文件：node tools/catalog-checks.mjs ' + cmd + ' 结果.json'); return 2; }
    let r;
    try { r = JSON.parse(readFileSync(file, 'utf8')); } catch (e) { console.error('读不了结果文件：' + e.message); return 2; }
    const problems = resultProblems(r, CARDS);
    if (problems.length) { console.error('结果文件有问题，没有写：\n- ' + problems.join('\n- ')); return 2; }
    const out = applyResults(CHECKS, r, { complete: await completeOn(CARDS, COVERAGE, r.date) });
    console.log(`${r.date}：核对成功 ${out.summary.ok} 张、部分 ${out.summary.partial} 张、没成功 ${out.summary.failed} 张 → ${out.status}`);
    if (out.downgraded.length) console.log(`官方清单还没逐项对照完（src/data/coverage.js），只算部分成功：${out.downgraded.join('、')}`);
    if (cmd === 'status') return out.status === 'success' ? 0 : out.status === 'partial' ? 3 : 4;
    if (rest.includes('--dry-run')) return 0;
    writeFileSync(CHECKS_FILE, checksSource(out.checks));
    console.log('写好了 src/data/checks.js');
    return 0;
  }
  if (cmd === 'report') {
    const rows = pendingRows(CHECKS, CARDS);
    for (const r of rows) {
      const c = r.check;
      console.log(`${r.id.padEnd(34)} ${c ? `成功 ${c.ok || '—'} · 最近 ${c.at} ${c.result}` : '还没核对过'}${c && c.open.length ? ' · 待确认：' + c.open.map(o => o.what + '(' + o.why + ')').join(', ') : ''}`);
    }
    console.log(`${rows.length} / ${CARDS.length} 张要再核对`);
    return 0;
  }
  console.error('用法：node tools/catalog-checks.mjs apply|status 结果.json [--dry-run] | report');
  return 2;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main(process.argv.slice(2)).then(code => process.exit(code), e => { console.error(e); process.exit(1); });
}
