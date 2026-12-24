// 内置资料「只能多不能少」的清单：node tools/catalog-keys.mjs
//   把现在资料库（src/data/）所有的卡 id、「卡 id:福利 key」、「卡 id:攒点规则 / 上限的 key」、「卡 id:消费达标的 key」、存款产品的 id、「存款产品 id:利率地区 key」写进 tests/fixtures/catalog-keys.json（排好序），
//   加了卡、福利、规则、消费达标、存款产品、利率地区以后跑一次。
//   用户的卡记着卡 id（cards.product），记的每一笔记着福利 key（usage.benefit），每期的类别、上限花了多少记着规则的 key（cards.picks、cards.caps），消费达标的累计记着规则的 key（cards.goals 的 rule），
//   账户记着存款产品的 id（accounts.product）和用户自己选的利率地区（accounts.rateRegion），所以这几样永远不改、不删：tests/catalog.test.mjs 对着这个文件查。
//   names：发布过的官方名称（卡的全名、存款产品的名称、发卡行的名字）也只往里加——改名时旧名字要留在 aliases / formerly / aka 里（Notion 导入、搜索还认它），
//   lostNames 查出现在的资料库里认不出的旧名字，不写、退出码 1。
//   这里也只往里加：文件里已有的 id / key 现在的资料库里没了，就不写、列出来、退出码 1——把它们加回去（福利不再有了写 until，不要删那一条）。
//   还没提交过的 id 写错了要改：直接改那个文件。
// 算法的函数导出了，tests/catalog.test.mjs 用编的几张卡测。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { CARDS, DEPOSITS, ISSUERS } from '../src/data/catalog.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const KEYS_FILE = path.join(root, 'tests/fixtures/catalog-keys.json');
const ABOUT = '内置资料的卡 id、「卡 id:福利 key」、「卡 id:攒点规则 / 上限的 key」、「卡 id:消费达标的 key」、「卡 id:权益说明的 key[:部分]」、存款产品的 id、「存款产品 id:利率地区 key」：只能多不能少（tests/catalog.test.mjs 查）。加了卡、福利、规则、消费达标、权益说明的 key、存款产品、利率地区以后跑 node tools/catalog-keys.mjs';

/** @typedef {{ cards: string[], benefits: string[], earn: string[], goals: string[], perks?: string[], deposits: string[], regions: string[], names?: Record<string, string[]> }} CatalogKeys */

/**
 * 资料库里的卡 id、「卡 id:福利 key」（改过额度的福利有几条、key 一样，只算一个）、存款产品的 id、「存款产品 id:利率地区 key」，各自排好序：排序是确定的，重跑一次文件不变、diff 只有新加的几行
 * @param {readonly { id: string, benefits?: readonly { key: string }[], goals?: readonly { key: string }[] }[]} cards @param {readonly { id: string, regions?: readonly { key: string }[] }[]} [deposits] @returns {CatalogKeys}
 */
export function catalogKeys(cards, deposits = []) {
  const ids = new Set(cards.map(c => c.id));
  const benefits = new Set(cards.flatMap(c => (c.benefits || []).map(b => `${c.id}:${b.key}`)));
  // 攒点规则的 key、共用上限的 key：用户填的每期类别（card.picks）、记的上限花了多少（card.caps）记着它们
  const earn = new Set(cards.flatMap(c => (/** @type {any[]} */ (c.earn || [])).flatMap(r => [r.key, r.limit && r.limit.key].filter(Boolean).map(k => `${c.id}:${k}`))));
  // 消费达标的 key：用户记的每一期累计、到账次数（card.goals 的 rule）记着它
  const goals = new Set(cards.flatMap(c => (c.goals || []).map(g => `${c.id}:${g.key}`)));
  // 权益说明的稳定 key（和拆开的部分）：用户的登记状态（card.benefitSetup 的 perk:<key>[:<部分>]）记着它
  const perks = new Set(cards.flatMap(c => (/** @type {any[]} */ (c.perks || [])).flatMap(p => (p && p.key ? [`${c.id}:${p.key}`, ...(p.parts || []).map((/** @type {any} */ x) => `${c.id}:${p.key}:${x.key}`)] : []))));
  // 利率地区：账户的 rateRegion 记着它，改了名已选的账户就对不上资料了
  const regions = new Set(deposits.flatMap(d => (d.regions || []).map(r => `${d.id}:${r.key}`)));
  return { cards: [...ids].sort(), benefits: [...benefits].sort(), earn: [...earn].sort(), goals: [...goals].sort(), perks: [...perks].sort(), deposits: [...new Set(deposits.map(d => d.id))].sort(), regions: [...regions].sort() };
}

/**
 * 现在的官方名称：卡 'card:<id>' → 全名，存款产品 'deposit:<id>' → 名称，发卡行 'issuer:<键>' → 名字
 * @param {readonly any[]} cards @param {readonly any[]} [deposits] @param {Readonly<Record<string, any>>} [issuers] @returns {Record<string, string[]>}
 */
export function currentNames(cards, deposits = [], issuers = {}) {
  /** @type {Record<string, string[]>} */
  const out = {};
  for (const c of cards) out['card:' + c.id] = [c.name];
  for (const d of deposits) out['deposit:' + d.id] = [d.name];
  for (const [k, v] of Object.entries(issuers)) out['issuer:' + k] = [v.name];
  return out;
}
/**
 * 发布过的名字现在认不出了（改名时把旧名字删了）：卡要在 name / short / aliases / formerly 里，存款产品在 name / aka / formerly 里，
 * 发卡行在 name / short / aka 里。实体本身不在了的归 missingKeys 管（这里跳过）
 * @param {Readonly<Record<string, readonly string[]>> | undefined} old @param {readonly any[]} cards @param {readonly any[]} [deposits] @param {Readonly<Record<string, any>>} [issuers]
 * @returns {string[]}
 */
export function lostNames(old, cards, deposits = [], issuers = {}) {
  /** @param {string} key @returns {string[] | null} */
  const known = key => {
    const [kind, id] = key.split(':');
    const p = kind === 'card' ? cards.find(c => c.id === id) : kind === 'deposit' ? deposits.find(d => d.id === id) : kind === 'issuer' ? issuers[id] : null;
    return p ? [p.name, p.short, ...(p.aliases || []), ...(p.formerly || []), ...(p.aka || [])].filter(Boolean) : null;
  };
  const out = [];
  for (const [key, names] of Object.entries(old || {})) {
    const k = known(key);
    if (k) for (const n of names) if (!k.includes(n)) out.push(`${key}「${n}」`);
  }
  return out;
}
/** 名字只往里加：旧的留着，现在的补上（每个实体的名字按发布的先后，没有重复） @param {Readonly<Record<string, readonly string[]>> | undefined} old @param {Record<string, string[]>} cur */
export function mergeNames(old, cur) {
  /** @type {Record<string, string[]>} */
  const out = {};
  for (const key of [...new Set([...Object.keys(old || {}), ...Object.keys(cur)])].sort()) out[key] = [...new Set([...((old && old[key]) || []), ...(cur[key] || [])])];
  return out;
}

/**
 * 文件里有、现在的资料库里没有的（不应该有）
 * @param {Partial<CatalogKeys>} old @param {CatalogKeys} cur @returns {string[]}
 */
export function missingKeys(old, cur) {
  const have = new Set([...cur.cards, ...cur.benefits, ...(cur.earn || [])]);
  const deps = new Set(cur.deposits || []), regions = new Set(cur.regions || []), goals = new Set(cur.goals || []), perks = new Set(cur.perks || []);
  return [...[...(old.cards || []), ...(old.benefits || []), ...(old.earn || [])].filter(k => !have.has(k)), ...(old.goals || []).filter(k => !goals.has(k)).map(k => 'goal:' + k),
    ...(old.perks || []).filter(k => !perks.has(k)).map(k => 'perk:' + k),
    ...(old.deposits || []).filter(k => !deps.has(k)).map(k => 'deposit:' + k), ...(old.regions || []).filter(k => !regions.has(k)).map(k => 'region:' + k)];
}

function main() {
  const cur = catalogKeys(CARDS, DEPOSITS);
  /** @type {Partial<CatalogKeys>} */
  let old = {};
  if (fs.existsSync(KEYS_FILE)) old = JSON.parse(fs.readFileSync(KEYS_FILE, 'utf8'));
  const missing = [...missingKeys(old, cur), ...lostNames(old.names, CARDS, DEPOSITS, ISSUERS).map(n => '名字 ' + n)];
  if (missing.length) {
    console.error(`资料库里少了 ${missing.length} 个已经发布过的 id / key（永远不改、不删；福利不再有了写 until）：\n  ${missing.join('\n  ')}`);
    process.exitCode = 1;
    return;
  }
  const before = new Set([...(old.cards || []), ...(old.benefits || []), ...(old.earn || []), ...(old.goals || []).map(k => 'goal:' + k), ...(old.perks || []).map(k => 'perk:' + k), ...(old.deposits || []).map(k => 'deposit:' + k), ...(old.regions || []).map(k => 'region:' + k)]);
  const added = [...cur.cards, ...cur.benefits, ...cur.earn, ...cur.goals.map(k => 'goal:' + k), ...(cur.perks || []).map(k => 'perk:' + k), ...cur.deposits.map(k => 'deposit:' + k), ...cur.regions.map(k => 'region:' + k)].filter(k => !before.has(k));
  fs.mkdirSync(path.dirname(KEYS_FILE), { recursive: true });
  fs.writeFileSync(KEYS_FILE, JSON.stringify({ about: ABOUT, ...cur, names: mergeNames(old.names, currentNames(CARDS, DEPOSITS, ISSUERS)) }, null, 2) + '\n');
  console.log(`写好了 ${path.relative(root, KEYS_FILE)}：${cur.cards.length} 张卡、${cur.benefits.length} 项福利、${cur.earn.length} 个攒点规则的 key、${cur.goals.length} 个消费达标的 key、${(cur.perks || []).length} 个权益说明的 key、${cur.deposits.length} 个存款产品、${cur.regions.length} 个利率地区${added.length ? `（新加了 ${added.length} 个）` : '（没有新的）'}`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
