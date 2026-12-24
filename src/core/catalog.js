// @ts-check
// 查内置的信用卡资料（src/data/）：一张卡、三种语言的字、发卡行、积分、类别的上级、这张卡的福利（按 key 合起来）、搜索、Notion 卡名认卡、资料核对的统计。
// 页面和别的 core 模块一律经过这里读资料，不直接 import src/data/。测试可以用 useCatalog() 换成编的几张卡（不受真实资料以后改动的影响）。
import { CARDS, ISSUERS, PROGRAMS, CATEGORIES, CATALOG_VERSION, COVERAGE, SHARED_CHECKS, DEPOSITS } from '../data/catalog.js';
import { cardRefs, coverageGaps } from './coverage.js';
import { normName } from './store.js';
import { isObj, own, str } from './util.js';
import { isDay, cmpDay } from './days.js';

export { CATALOG_VERSION, CATEGORIES };

/** @typedef {import('../data/catalog.js').Product} Product */
/** @typedef {import('../data/catalog.js').BenefitDef} BenefitDef */
/** @typedef {import('../data/l.js').Text} Text */
/** @typedef {{ key: string, source: 'catalog' | 'extra', versions: any[] }} Def 一项福利：同一个 key 的几条（改过额度的福利有几条，按 from 排） */

/** @type {readonly Product[]} */
let cards = CARDS;
/** @type {Map<string, Product>} */
let byId = new Map(cards.map(c => [c.id, c]));

/** @type {Readonly<Record<string, any>>} */
let coverage = COVERAGE;
/** 测试用：换成编的核对清单（不传 = 换回真实的） @param {Readonly<Record<string, any>> | null} [map] */
export function useCoverage(map = null) { coverage = map || COVERAGE; }
/** 一个实体的核对清单（'card:<id>' 这种键）；没对照过 → null @param {string} key */
export const coverageOf = key => (typeof key === 'string' ? own(coverage, key) || null : null);
/**
 * 一张资料库的卡和官方清单对照的结果（卡片页最下面、「官方清单里还有」用）：没对照过 → null；
 * 不然 { at 哪天对照的, handled 处理好了几项, missing 还没处理的, orphans 本地有、清单里没对上的, untracked 暂不支持追踪的 }
 * @param {any} prod @param {string} day
 */
export function productCoverage(prod, day) {
  const cov = prod ? coverageOf('card:' + prod.id) : null;
  if (!cov) return null;
  const g = coverageGaps(cov, cardRefs(prod, day));
  return { at: String(cov.at || ''), handled: g.handled, missing: g.missing || [], orphans: g.orphans || [], untracked: g.untracked };
}

/** @type {Readonly<Record<string, any>>} */
let shared = SHARED_CHECKS;
/** 测试用：换成编的共用实体核对记录（不传 = 换回真实的） @param {Readonly<Record<string, any>> | null} [map] */
export function useSharedChecks(map = null) { shared = map || SHARED_CHECKS; }
/**
 * 共用的实体（'program:ur'、'issuer:amex'、'deposit:<id>'）最近的联网核对：{ ok 最近成功的日子, at 最近一次, result, open 待确认 }；没核对过 → null
 * @param {string} key @returns {{ ok: string, at: string, result: string, open: readonly { what: string, why: string }[] } | null}
 */
export const sharedCheck = key => (typeof key === 'string' ? own(shared, key) || null : null);
/**
 * 一份核对记录现在是哪一种（短提示用）：ok 完整核对成功、okThen 成功过但最近一次没核对完、okThenFailed 成功过但最近一次没成功、partial 只核对过一部分、
 * failed 没成功过、never 没核对过。
 * 卡传 { verified, check }（资料库合好的），积分计划、发卡行、存款产品传共用的那一条：各用各的，不混日子
 * @param {string} ok 最近完整成功的日子（'' = 没有） @param {any} ch 最近一次 { at, result }
 * @returns {'ok' | 'okThen' | 'okThenFailed' | 'partial' | 'failed' | 'never'}
 */
export function checkKind(ok, ch) {
  if (isDay(ok)) return ch && isDay(ch.at) && ch.result !== 'ok' ? (ch.result === 'failed' ? 'okThenFailed' : 'okThen') : 'ok';
  if (!ch || !isDay(ch.at)) return 'never';
  return ch.result === 'partial' ? 'partial' : ch.result === 'ok' ? 'ok' : 'failed';
}
/** 共用实体（'program:ur'、'issuer:amex'、'deposit:<id>'）的那一条核对记录是哪一种 @param {string} entity */
export const sharedKind = entity => { const ch = sharedCheck(entity); return checkKind(ch ? ch.ok : '', ch); };

/**
 * 测试用：换成编的几张卡（不传 = 换回真实资料）。真实资料以后改了福利，测试不跟着坏
 * @param {readonly Product[] | null} [list]
 */
export function useCatalog(list = null) {
  cards = list || CARDS;
  byId = new Map(cards.map(c => [c.id, c]));
  searchIndex = null;
}

/** 资料库里的一张卡；没有 / '' → null @param {unknown} id @returns {Product | null} */
export const product = id => (typeof id === 'string' && id ? byId.get(id) || null : null);
/** 全部（按发卡行、名字排） */
export const allProducts = () => cards;
/** 发卡行；没有 → null @param {unknown} key */
export const issuer = key => (typeof key === 'string' ? own(ISSUERS, key) || null : null);
/** 全部发卡行（键 → 发卡行）：自己填的卡写的发卡行要认成资料库的哪一家时用（core/cards.js 分组） */
export const allIssuers = () => ISSUERS;
/** @typedef {import('../data/deposits.js').Deposit} Deposit */
/** @type {readonly Deposit[]} */
let deposits = DEPOSITS;
/** @type {Map<string, Deposit>} */
let depById = new Map(deposits.map(d => [d.id, d]));
/** 测试用：换成编的几个存款产品（不传 = 换回真实的） @param {readonly Deposit[] | null} [list] */
export function useDeposits(list = null) { deposits = list || DEPOSITS; depById = new Map(deposits.map(d => [d.id, d])); }
/** 公开的存款产品；没有 / '' → null @param {unknown} id @returns {Deposit | null} */
export const deposit = id => (typeof id === 'string' && id ? depById.get(id) || null : null);
/** 全部存款产品（资料库的顺序） */
export const allDeposits = () => deposits;

/**
 * 资料库的卡或存款产品在 day 那天的发卡 / 提供银行：bank 写的 → 按换银行的记录，实际生效（effective ≤ day）的才换；
 * 公告了、预计了但还没生效的放在 pending（页面写「宣布了、还没生效」），生效了的放在 done（留着历史）。没写 bank、也没生效的换银行 → bank 是 ''
 * @param {any} prod @param {string} day
 * @returns {{ bank: string, pending: any[], done: any[] }}
 */
export function productBank(prod, day) {
  let bank = prod && typeof prod.bank === 'string' ? prod.bank : '';
  const list = prod && Array.isArray(prod.transitions) ? prod.transitions : [];
  const done = [], pending = [];
  for (const x of list.slice().sort((a, b) => cmpDay(a.effective || a.announced, b.effective || b.announced))) {
    if (isDay(x.effective) && isDay(day) && cmpDay(x.effective, day) <= 0) { bank = x.to; done.push(x); } else pending.push(x);
  }
  return { bank, pending, done };
}

/** @type {Readonly<Record<string, any>>} */
let programs = PROGRAMS;
/** 测试用：换成编的积分计划（不传 = 换回真实的；页面经过 program() 读的跟着换） @param {Readonly<Record<string, any>> | null} [map] */
export function usePrograms(map = null) { programs = map || PROGRAMS; }
/** 积分；没有 → null @param {unknown} key */
export const program = key => (typeof key === 'string' ? own(programs, key) || null : null);

/**
 * 取一段字：L 对象按语言取（缺了退到 en、简体）；字符串原样；别的 → ''
 * @param {Text | string | null | undefined} l @param {string} [lang]
 */
export function text(l, lang = 'zh-Hans') {
  if (typeof l === 'string') return l;
  if (!isObj(l)) return '';
  const x = /** @type {Record<string, unknown>} */ (l);
  return str(x[lang] || x.en || x['zh-Hans'] || '');
}

/** 其他权益的一条：分了组的（data/l.js 的 statusPerk / coverPerk）取里面的字，只是 L() 的原样 @param {any} p */
export const perkText = p => (isObj(p) && 'kind' in p && 'text' in p ? p.text : p);
/** 这一条在哪一组：status 会籍、protection 保险与保障，没包的都算 service 服务 @param {any} p @returns {'status' | 'protection' | 'service'} */
export const perkKind = p => (isObj(p) && 'text' in p && (p.kind === 'status' || p.kind === 'protection') ? p.kind : 'service');
const PERK_ORDER = /** @type {const} */ (['status', 'protection', 'service']);
/**
 * 其他权益按组（卡片页、福利页同一个分法）：会籍、保险与保障、服务，空的组不列；每一条带原来的序号 i（核对清单、待确认的 perk:<序号> 照旧）
 * @param {any} prod @returns {{ kind: 'status' | 'protection' | 'service', items: { i: number, text: any }[] }[]}
 */
export function perkGroups(prod) {
  const perks = prod && Array.isArray(prod.perks) ? prod.perks : [];
  return PERK_ORDER.map(kind => ({ kind, items: perks.map((p, i) => ({ i, p })).filter(x => perkKind(x.p) === kind).map(x => ({ i: x.i, text: perkText(x.p) })) }))
    .filter(g => g.items.length);
}

const PARENT = new Map(CATEGORIES.map(c => [c.key, c.parent]));
/** 类别和它的上级（不含 other）：hilton → ['hilton', 'hotels', 'travel']；不认识的 → [它自己] @param {string} cat */
export function catChain(cat) {
  const out = [];
  for (let k = cat, n = 0; k && n < 10; k = PARENT.get(k) || null, n++) out.push(k);
  return out;
}

/**
 * 这张卡的福利，按 key 合起来：[{ key, source: 'catalog', versions }]。同一个 key 的几条（额度改过：前一条 until、后一条 from）按 from 排，
 * 没写 from 的排最前；顺序照资料里第一次出现的位置
 * @param {Product | null} prod @returns {Def[]}
 */
export function productBenefitDefs(prod) {
  if (!prod || !Array.isArray(prod.benefits)) return [];
  /** @type {Map<string, any[]>} */
  const groups = new Map();
  for (const b of prod.benefits) {
    if (!b || typeof b.key !== 'string') continue;
    if (!groups.has(b.key)) groups.set(b.key, []);
    /** @type {any[]} */ (groups.get(b.key)).push(b);
  }
  return [...groups].map(([key, versions]) => ({ key, source: /** @type {'catalog'} */ ('catalog'), versions: versions.sort((a, b) => cmpDay(a.from || '1900-01-01', b.from || '1900-01-01')) }));
}

// ---------- 搜索 ----------
/** 搜索、认卡比的字：normName，再去掉标点（Macy's、U.S.）、把 & 读成 and、+ 读成 plus（Cash+ 和 Cash 是两张卡） @param {unknown} s */
const flat = s => normName(s).replace(/&/g, ' and ').replace(/\+/g, ' plus ').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
/** @type {{ p: Product, hay: string, words: string[] }[] | null} */
let searchIndex = null;
function index() {
  if (!searchIndex) {
    searchIndex = cards.map(p => {
      const iss = issuer(p.issuer);
      const nick = isObj(p.nick) ? Object.values(/** @type {Record<string, string>} */ (p.nick)) : [];
      const hay = flat([p.name, p.short, ...(p.aliases || []), ...(p.formerly || []), ...nick, iss ? iss.name : '', iss ? iss.short : ''].join(' '));
      return { p, hay, words: hay.split(' ') };
    });
  }
  return searchIndex;
}
/**
 * 搜资料库：英文名、短名、以前的名字、中文叫法、发卡行；大小写、简繁、全角半角、标点都不管。每个词都要对上；空的 → 全部。
 * 英文按词的开头对（打「us」不会把 business、plus 都找出来，打「sapp」能找到 Sapphire）；中文没有空格分词，在整段里找。
 * 单个字母（U.S. 拆出来的 u、s）只在只打了一个字母时才算
 * @param {unknown} query @returns {Product[]}
 */
export function searchProducts(query) {
  const all = flat(query).split(' ').filter(Boolean);
  const words = all.length > 1 ? all.filter(w => w.length > 1 || /\p{Script=Han}/u.test(w)) : all;
  if (!words.length) return [...cards];
  const hit = (/** @type {{ hay: string, words: string[] }} */ x, /** @type {string} */ w) => (/\p{Script=Han}/u.test(w) ? x.hay.includes(w) : x.words.some(hw => hw.startsWith(w)));
  return index().filter(x => words.every(w => hit(x, w))).map(x => x.p);
}

// ---------- Notion 的卡名认卡 ----------
// 规则是保守的：认错了比认不出麻烦得多（连到别的卡上，年费、福利、5/24 全跟着错，还看不出来）。
// 只有「卡名去掉发卡行的名字和 Card / Credit / Visa Signature 这些字以后，和资料库一张卡的全名、短名或可靠的别名（aliases）一个词都不差」，
// 而且只对上一张卡，才自动连上。改名前的名字（formerly）、对上好几张的、只是有几个词一样的，都只当候选（导入时给人挑，默认不连）。
// 「Delta SkyMiles Gold Business」不是 Business Gold（多了 delta skymiles），「Discover it Chrome」不是 Discover it Cash Back，
// 「Free Spirit Travel More」也不是 Travel Rewards：词对不齐就不连。
/** 不算数的字：卡组织、等级，「Credit Card」这种（整段先去掉，再拆词：World of Hyatt 里的 world 留着） */
const NOISE_PHRASES = /\b(?:visa\s+(?:signature|infinite)|world\s+elite\s+mastercard|world\s+mastercard|world\s+elite|mastercard|visa|credit\s+card|charge\s+card|card)\b/g;
const NOISE = new Set(['the', 'by', 'from', 'credit', 'rewards', 'reward', 'honors', 'bonvoy', 'and', 'of']);
// 通用的词：好几张卡都有，光凭它们分不出是哪张。一张卡去掉发卡行以后只剩这些词（Amex Gold → gold）时，要看得出是这家发卡行的（Bank 那一列、或者卡名里写着）
const GENERIC = new Set(['gold', 'platinum', 'travel', 'business', 'cash', 'preferred', 'premier', 'premium', 'plus', 'one', 'unlimited',
  'everyday', 'select', 'elite', 'miles', 'points', 'back', 'signature', 'world', 'card', 'bank', 'blue', 'green', 'active', 'custom', 'customized']);
/** 发卡行的几种写法（名字、短名、aka：BoA、BofA、US Bank……），拆成词以后的一段段 @param {any} iss @returns {string[]} */
const issuerForms = iss => (iss ? [iss.name, iss.short, ...(iss.aka || [])].map(bare).filter(Boolean) : []);
/** 去掉一段段完整的词（「u s bank」「bank of america」）：按词的边界，不会把 citizens 里的 citi 去掉 @param {string} s @param {string[]} forms */
function dropForms(s, forms) {
  let out = ' ' + s + ' ';
  for (const f of forms.slice().sort((a, b) => b.length - a.length)) out = out.split(' ' + f + ' ').join(' ');
  return out.trim().replace(/\s+/g, ' ');
}
/** 一段卡名去掉卡组织、「Credit Card」这些整段的字（还没拆词：发卡行的名字里有 of、the，要先按整段去掉发卡行，再去虚词） @param {unknown} s */
const bare = s => flat(s).replace(NOISE_PHRASES, ' ').replace(/\s+/g, ' ').trim();
/** 拆词、去掉虚词 @param {string} s */
const wordsIn = s => s.split(' ').filter(w => w && !NOISE.has(w));
/** 一段卡名 → 认卡用的几个词（发卡行的名字另外去掉，见 keyOf） @param {unknown} s */
const wordsOf = s => wordsIn(bare(s));
/**
 * 一段卡名在某一家发卡行下面的「认卡词」：去掉这家发卡行的名字（只剩发卡行的名字时就用它：「Apple Card」是 apple），排好、去重。
 * 返回 { key（比较用的一串）, words, issuerSaid（卡名里写着这家发卡行）, generic（只剩通用词） }
 * @param {unknown} label @param {any} iss
 */
function keyOf(label, iss) {
  const b = bare(label);
  const all = wordsIn(b), rest = wordsIn(dropForms(b, issuerForms(iss)));
  const words = [...new Set(rest.length ? rest : all)].sort();
  return { key: words.join(' '), words, issuerSaid: rest.length < all.length, generic: words.every(w => GENERIC.has(w)) };
}
/** Notion 里写的 Bank 是不是这个发卡行（「Citi / Citibank」是 Citi，「Apple / Goldman Sachs」是 Apple，「US Bank」是 U.S. Bank）；没写 → null（不知道） @param {string} bank @param {any} iss */
function sameIssuer(bank, iss) {
  if (!bank.trim()) return null;
  if (!iss) return false;
  // 只认发卡行的名字、短名、aka 整段对上：拿单个词比会把「Citi / American Airlines」认成 American Express
  const b = ' ' + bare(bank) + ' ';
  return issuerForms(iss).some(f => b.includes(' ' + f + ' '));
}

/**
 * @typedef {{ id: string, why: 'formerly' | 'several' | 'similar' }} Candidate
 * 候选：formerly 改名前的名字对上了（同一张卡，但持卡时的权益可能和现在不一样）；several 和好几张卡都一字不差（分不出是哪张）；similar 有几个分得出卡的词一样
 */
/**
 * Notion 的卡名 → 认卡的结果：{ id（自动连上的；'' = 不连）, how（'name' 全名或短名 | 'alias' 可靠的别名 | ''）, cands（候选，最像的在前，最多 4 个） }。
 * issuerText 是 Notion 的 Bank：写了的话发卡行要对得上；卡名里写着 Business 的只认商业卡（资料库里没有这张商业卡时宁可不连）
 * @param {unknown} name @param {unknown} [issuerText] @returns {{ id: string, how: 'name' | 'alias' | '', cands: Candidate[] }}
 */
export function productMatch(name, issuerText = '') {
  const bank = str(issuerText);
  const raw = wordsOf(name);
  /** @type {{ id: string, how: 'name' | 'alias' | '', cands: Candidate[] }} */
  const none = { id: '', how: '', cands: [] };
  if (!raw.length) return none;
  const biz = raw.includes('business');
  /** @type {{ p: Product, how: 'name' | 'alias' }[]} */
  const exact = [];
  /** @type {Map<string, { why: Candidate['why'], score: number }>} */
  const near = new Map();
  for (const p of cards) {
    if (biz && p.kind !== 'business') continue;
    const iss = issuer(p.issuer);
    const same = sameIssuer(bank, iss);
    if (same === false) continue;
    const mine = keyOf(name, iss);
    // 只剩通用词（Gold、Travel）：要看得出是这家发卡行的，不然「Gold Card」谁家都可能
    const sure = !mine.generic || same === true || mine.issuerSaid;
    let how = /** @type {'name' | 'alias' | ''} */ ('');
    for (const [label, kind] of [[p.name, 'name'], [p.short, 'name'], ...(p.aliases || []).map(a => [a, 'alias'])]) {
      if (keyOf(label, iss).key === mine.key) { how = /** @type {'name' | 'alias'} */ (kind); if (kind === 'name') break; }
    }
    if (how && sure) { exact.push({ p, how }); continue; }
    if (how || (p.formerly || []).some(f => keyOf(f, iss).key === mine.key)) { near.set(p.id, { why: how ? 'several' : 'formerly', score: 2 }); continue; }
    // 有几个分得出是哪张卡的词一样（通用词不算）：只当候选，按一样的词占多少排
    const theirs = new Set([p.name, p.short, ...(p.aliases || []), ...(p.formerly || [])].flatMap(l => keyOf(l, iss).words).filter(w => !GENERIC.has(w)));
    const mineD = mine.words.filter(w => !GENERIC.has(w));
    const hit = mineD.filter(w => theirs.has(w)).length;
    if (hit) near.set(p.id, { why: 'similar', score: hit / (new Set([...mineD, ...theirs]).size) });
  }
  if (exact.length === 1) return { id: exact[0].p.id, how: exact[0].how, cands: [] };
  for (const e of exact) near.set(e.p.id, { why: 'several', score: 3 });
  const cands = [...near].sort((a, b) => b[1].score - a[1].score || (a[0] < b[0] ? -1 : 1)).slice(0, 4).map(([id, x]) => ({ id, why: x.why }));
  return { id: '', how: '', cands };
}
/** 只要自动连上的 id（对不上、分不出 → ''） @param {unknown} name @param {unknown} [issuerText] */
export const matchProduct = (name, issuerText = '') => productMatch(name, issuerText).id;
/**
 * 一张卡写的名字是不是就是这张资料库的卡（全名、短名、可靠的别名一字不差）：core/review.js 拿它看旧版连上的对不对
 * @param {unknown} name @param {unknown} issuerText @param {string} id
 */
export const namesProduct = (name, issuerText, id) => !!id && productMatch(name, issuerText).id === id;

/**
 * 资料核对的统计（设置 → 关于）：{ cards, verified（核对成功过的张数）, unverified, newest, oldest（成功核对的日子的范围）, version,
 * tried（最近一次核对是哪天：成功没成功都算）, pending（最近一次没核对成功、或者有没确认的项目的张数） }
 */
export function catalogStats() {
  const days = cards.map(c => c.verified).filter(isDay).sort(cmpDay);
  const tries = cards.map(c => (c.check ? c.check.at : '')).filter(isDay).sort(cmpDay);
  const pending = cards.filter(c => c.check && c.check.result !== 'ok').length;
  // 每张卡最近一次联网核对的结果：完整 / 部分 / 没成功 / 没核对过（关于里照实数，不拿某一张卡的日子代表全库）
  const last = (/** @type {any} */ c) => (c.check && isDay(c.check.at) ? c.check.result : '');
  const byResult = { ok: cards.filter(c => last(c) === 'ok').length, partial: cards.filter(c => last(c) === 'partial').length,
    failed: cards.filter(c => last(c) && last(c) !== 'ok' && last(c) !== 'partial').length, never: cards.filter(c => !last(c)).length };
  return { cards: cards.length, verified: days.length, unverified: cards.length - days.length, newest: days[days.length - 1] || '', oldest: days[0] || '', version: CATALOG_VERSION,
    tried: tries[tries.length - 1] || '', pending, byResult };
}

/**
 * 资料库这张卡在 day 那天的年费：以前的年费（fees，按 until 排）里第一个 until 不早于 day 的 → 现在的 fee。
 * 关掉的卡、跟着资料库的卡按那时候的算，资料库以后涨了年费也不会改掉以前的
 * @param {Product | null} prod @param {string} [day] @returns {number | null}
 */
export function productFee(prod, day = '') {
  if (!prod) return null;
  if (isDay(day) && Array.isArray(prod.fees)) {
    for (const f of prod.fees.slice().sort((a, b) => cmpDay(a.until, b.until))) if (isDay(f.until) && cmpDay(day, f.until) <= 0) return f.fee;
  }
  return typeof prod.fee === 'number' ? prod.fee : null;
}
/** 资料变动（新的在前）：卡片页「资料变动」 @param {Product | null} prod @returns {{ date: string, what: any }[]} */
export const productChanges = prod => (prod && Array.isArray(prod.changes) ? prod.changes.slice().sort((a, b) => cmpDay(b.date, a.date)) : []);
