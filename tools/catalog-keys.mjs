// 内置资料「只能多不能少」的清单：node tools/catalog-keys.mjs
//   把现在资料库（src/data/）所有的卡 id、「卡 id:福利 key」、「卡 id:攒点规则 / 上限的 key」、存款产品的 id 写进 tests/fixtures/catalog-keys.json（排好序），
//   加了卡、福利、规则、存款产品以后跑一次。
//   用户的卡记着卡 id（cards.product），记的每一笔记着福利 key（usage.benefit），每期的类别、上限花了多少记着规则的 key（cards.picks、cards.caps），
//   账户记着存款产品的 id（accounts.product），所以这几样永远不改、不删：tests/catalog.test.mjs 对着这个文件查。
//   这里也只往里加：文件里已有的 id / key 现在的资料库里没了，就不写、列出来、退出码 1——把它们加回去（福利不再有了写 until，不要删那一条）。
//   还没提交过的 id 写错了要改：直接改那个文件。
// 算法的函数导出了，tests/catalog.test.mjs 用编的几张卡测。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { CARDS, DEPOSITS } from '../src/data/catalog.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const KEYS_FILE = path.join(root, 'tests/fixtures/catalog-keys.json');
const ABOUT = '内置资料的卡 id、「卡 id:福利 key」、「卡 id:攒点规则 / 上限的 key」、存款产品的 id：只能多不能少（tests/catalog.test.mjs 查）。加了卡、福利、规则、存款产品以后跑 node tools/catalog-keys.mjs';

/** @typedef {{ cards: string[], benefits: string[], earn: string[], deposits: string[] }} CatalogKeys */

/**
 * 资料库里的卡 id、「卡 id:福利 key」（改过额度的福利有几条、key 一样，只算一个）、存款产品的 id，各自排好序：排序是确定的，重跑一次文件不变、diff 只有新加的几行
 * @param {readonly { id: string, benefits?: readonly { key: string }[] }[]} cards @param {readonly { id: string }[]} [deposits] @returns {CatalogKeys}
 */
export function catalogKeys(cards, deposits = []) {
  const ids = new Set(cards.map(c => c.id));
  const benefits = new Set(cards.flatMap(c => (c.benefits || []).map(b => `${c.id}:${b.key}`)));
  // 攒点规则的 key、共用上限的 key：用户填的每期类别（card.picks）、记的上限花了多少（card.caps）记着它们
  const earn = new Set(cards.flatMap(c => (/** @type {any[]} */ (c.earn || [])).flatMap(r => [r.key, r.limit && r.limit.key].filter(Boolean).map(k => `${c.id}:${k}`))));
  return { cards: [...ids].sort(), benefits: [...benefits].sort(), earn: [...earn].sort(), deposits: [...new Set(deposits.map(d => d.id))].sort() };
}

/**
 * 文件里有、现在的资料库里没有的（不应该有）
 * @param {Partial<CatalogKeys>} old @param {CatalogKeys} cur @returns {string[]}
 */
export function missingKeys(old, cur) {
  const have = new Set([...cur.cards, ...cur.benefits, ...(cur.earn || [])]);
  const deps = new Set(cur.deposits || []);
  return [...[...(old.cards || []), ...(old.benefits || []), ...(old.earn || [])].filter(k => !have.has(k)), ...(old.deposits || []).filter(k => !deps.has(k)).map(k => 'deposit:' + k)];
}

function main() {
  const cur = catalogKeys(CARDS, DEPOSITS);
  /** @type {Partial<CatalogKeys>} */
  let old = {};
  if (fs.existsSync(KEYS_FILE)) old = JSON.parse(fs.readFileSync(KEYS_FILE, 'utf8'));
  const missing = missingKeys(old, cur);
  if (missing.length) {
    console.error(`资料库里少了 ${missing.length} 个已经发布过的 id / key（永远不改、不删；福利不再有了写 until）：\n  ${missing.join('\n  ')}`);
    process.exitCode = 1;
    return;
  }
  const before = new Set([...(old.cards || []), ...(old.benefits || []), ...(old.earn || []), ...(old.deposits || []).map(k => 'deposit:' + k)]);
  const added = [...cur.cards, ...cur.benefits, ...cur.earn, ...cur.deposits.map(k => 'deposit:' + k)].filter(k => !before.has(k));
  fs.mkdirSync(path.dirname(KEYS_FILE), { recursive: true });
  fs.writeFileSync(KEYS_FILE, JSON.stringify({ about: ABOUT, ...cur }, null, 2) + '\n');
  console.log(`写好了 ${path.relative(root, KEYS_FILE)}：${cur.cards.length} 张卡、${cur.benefits.length} 项福利、${cur.earn.length} 个攒点规则的 key、${cur.deposits.length} 个存款产品${added.length ? `（新加了 ${added.length} 个）` : '（没有新的）'}`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
