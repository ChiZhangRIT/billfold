// 资料库每张卡上次联网核对的日期：node tools/catalog-report.mjs [--stale N] [--json] [--today YYYY-MM-DD]
//   每周核对（docs/CATALOG.md 最后一节）先跑它：没核对过的、最久没核对的排在前面，每张写着 asOf（资料大概是哪个月的）和出处（sources）。
//   --stale N：只列 N 天以上没核对的（没核对过的一定列）。「今天」是本机的日期；--today 可以指定（补记录、测试时用）。
//   --json：输出 JSON（给脚本用：{ today, version, total, verified, stale, cards: [...] }）。
// 算法的函数导出了，tests/catalog.test.mjs 用编的几张卡测。
import { pathToFileURL } from 'node:url';
import { CARDS, ISSUERS, CATALOG_VERSION } from '../src/data/catalog.js';
import { todayDay, isDay, diffDays, cmpDay } from '../src/core/days.js';

/**
 * 报告的一行。days：核对过几天了（没核对过 → null）
 * @typedef {{ id: string, name: string, issuer: string, verified: string, days: number | null, asOf: string, sources: string[] }} ReportRow
 */

/**
 * 每张卡一行：没核对过的在前，再按核对日期从早到晚（最该核对的在上面），一样的按 id。
 * stale 给了数时只要 stale 天以上没核对的（没核对过的一定要）
 * @param {readonly any[]} cards @param {string} today @param {{ stale?: number | null }} [opts] @returns {ReportRow[]}
 */
export function reportRows(cards, today, { stale = null } = {}) {
  return cards
    .map(c => {
      const verified = isDay(c.verified) ? c.verified : '';
      const iss = ISSUERS[c.issuer];
      return {
        id: String(c.id), name: String(c.name || ''), issuer: iss ? iss.name : String(c.issuer || ''), verified,
        days: verified && isDay(today) ? diffDays(verified, today) : null, asOf: String(c.asOf || ''), sources: [...(c.sources || [])],
      };
    })
    .filter(r => stale == null || r.days == null || r.days >= stale)
    .sort((a, b) => (a.verified ? 1 : 0) - (b.verified ? 1 : 0) || cmpDay(a.verified, b.verified) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
}

/**
 * 命令行参数 → { stale, json, today, help, error }（error 是看不懂的参数，说一句怎么用）
 * @param {string[]} argv
 */
export function parseArgs(argv) {
  /** @type {{ stale: number | null, json: boolean, today: string, help: boolean, error: string }} */
  const o = { stale: null, json: false, today: '', help: false, error: '' };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--json') o.json = true;
    else if (a === '--help' || a === '-h') o.help = true;
    else if (a === '--stale' || a === '--today') {
      const v = argv[++i];
      if (a === '--stale') {
        const n = Number(v);
        if (v === undefined || !Number.isInteger(n) || n < 0) o.error = `--stale 后面要写天数（比如 --stale 30），不是「${v ?? ''}」`;
        else o.stale = n;
      } else if (!isDay(v)) o.error = `--today 后面要写日期 YYYY-MM-DD，不是「${v ?? ''}」`;
      else o.today = /** @type {string} */ (v);
    } else o.error = `不认识的参数「${a}」`;
  }
  return o;
}

/** 终端里的宽度（汉字、全角标点算两格），对齐用 @param {string} s */
const width = s => [...s].reduce((n, ch) => n + (/[ᄀ-ᅟ⺀-꓏가-힣豈-﫿︰-﹏＀-｠￠-￦]/.test(ch) ? 2 : 1), 0);
/** @param {string} s @param {number} w */
const pad = (s, w) => s + ' '.repeat(Math.max(0, w - width(s)));

/**
 * 给人看的报告：一张卡一行（核对日期 / 未核对、几天前、asOf、id、全名），下面缩进写出处
 * @param {ReportRow[]} rows @param {{ today: string, total: number, verified: number, stale: number | null }} info
 */
export function formatReport(rows, { today, total, verified, stale }) {
  const out = [`资料库 ${total} 张卡：已核对 ${verified} 张，未核对 ${total - verified} 张（资料版本 ${CATALOG_VERSION}，今天 ${today}）`];
  if (stale != null) out.push(`${stale} 天以上没核对的（含从没核对过的）：${rows.length} 张`);
  out.push('');
  for (const r of rows) {
    const when = r.verified ? `${r.verified}（${r.days} 天前）` : '未核对';
    out.push(`${pad(when, 22)}asOf ${pad(r.asOf || '—', 9)}${pad(r.id, 34)}${r.name}`);
    for (const s of r.sources) out.push(`${' '.repeat(22)}${s}`);
    if (!r.sources.length) out.push(`${' '.repeat(22)}（没有出处）`);
  }
  return out.join('\n');
}

function main() {
  const o = parseArgs(process.argv.slice(2));
  if (o.help || o.error) {
    if (o.error) console.error(o.error);
    console.log('用法：node tools/catalog-report.mjs [--stale 天数] [--json] [--today YYYY-MM-DD]');
    if (o.error) process.exitCode = 2;
    return;
  }
  const today = o.today || todayDay();
  const rows = reportRows(CARDS, today, { stale: o.stale });
  const verified = CARDS.filter(c => isDay(c.verified)).length;
  if (o.json) console.log(JSON.stringify({ today, version: CATALOG_VERSION, total: CARDS.length, verified, stale: o.stale, cards: rows }, null, 2));
  else console.log(formatReport(rows, { today, total: CARDS.length, verified, stale: o.stale }));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
