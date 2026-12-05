// @ts-check
// 从 Notion 导入（设置 → 数据 → 从 Notion 导入）：Notion 导出的两张表（Bank Accounts、Credit Cards，「Export → Markdown & CSV」）→ 账户、信用卡。
// 只把 CSV 当文字读，按表头认列（列的顺序、多出来的列都不管）。用户写的字一个都不丢：
//   - 每一行原来的样子整行存在记录的 src 里（列名 → 字，连 Notion 用公式算的 Safe to Close、Chase 5/24 也留着，卡片页、账户页能看「Notion 原文」）；
//   - 奖励的条件拆出消费多少、几个月 / 几天以内以后，原文照样存在 terms 里；拆不开、没认出来的部分在预览里列出来，不悄悄扔掉；
//   - 年费写了多少就存多少（0 也是自己写的），不因为刚好和资料库一样就改成「跟着资料库」；
//   - 奖励到账没有：有到账那一列（Bonus Received）按它，没有的话只有状态写着「刚开卡消费中」「等待奖励入账」的是没到，别的一律「待确认」——
//     「正常持卡」「已关卡」不说明奖励到账了；笔记里写的「已到账」「已消费满」只在页面上当建议（core/review.js），不写进去。
// 认卡用 core/catalog.js 的 productMatch：只有一字不差、只对上一张的才自动连，别的给候选，预览里自己选（也能选「不关联资料库」）。
// 流程：readNotion 读文件 → planImport 一行行看钱夹里有没有（没有 / 已经有 / 最近删除里有 / 可能是同一条）→ 预览里改选择 → applyImport 照选择写进去。
// 规则见 docs/DATA_MODEL.md「Notion 导入」。
import { writeRecord, newId, normName, live, restoredRecord, SAFE_DAYS } from './store.js';
import { productMatch, product, issuer } from './catalog.js';
import { identOf, sameIdent, maybeIdent } from './ident.js';
import { status524 } from './cards.js';
import { safeInfo } from './accounts.js';
import { isDay } from './days.js';
import { str, own, isObj } from './util.js';

/** @typedef {import('./store.js').State} State */
/** @typedef {import('./store.js').Card} Card */
/** @typedef {import('./store.js').Account} Account */
/** 导入的一个账户：Account 去掉 id 和时间（applyImport 再补） @typedef {Omit<Account, 'id' | 'createdAt' | 'updatedAt' | 'deleted' | 'deletedAt'>} AccountInput */
/** 导入的一张卡 @typedef {Omit<Card, 'id' | 'createdAt' | 'updatedAt' | 'deleted' | 'deletedAt'>} CardInput */
/**
 * 一行里要人看一下的（预览里逐条列出来）：field 哪一项，kind 怎么了，value 原来写的字（或者算出来的）
 *   bad       认不出（状态、日期、年费、已花、到账），按默认处理（状态按默认、日期空着……）
 *   raw       奖励的条件拆不开：整段原样存着
 *   rest      奖励拆出了一部分，value 是没认出来的那些字（原文照样存在 terms 里）
 *   basis     条件里写的是从批准、激活、账单日起算：不估截止日，导入后要自己填
 *   dates     条件里有没写年份的日期（12/15、03/31）：不知道是哪一年，要自己填截止
 *   note      利率不是「x% APY」的写法：整段存进利率的补充说明
 *   differs   Notion 用公式算的那一列（Chase 5/24、Safe to Close）和钱夹现在算的不一样：value 是 Notion 里写的
 * name 那一项的 bad 是有内容却没有名字的行（不导入）
 * @typedef {{ field: string, kind: 'bad' | 'raw' | 'rest' | 'basis' | 'dates' | 'note' | 'differs', value: string }} Note
 */
/**
 * 读出来的一行
 * @typedef {object} Item
 * @property {'cards' | 'accounts'} kind
 * @property {any} rec       整理好的记录（还没有 id）
 * @property {string} label  Notion 里的名字（去掉尾号、AU 记号）：预览里写它，认「已经有了」也拿它比（官方名字存进去是空的）
 * @property {string} file
 * @property {number} line   第几条（表头下面第一行是 1）
 * @property {ReturnType<typeof productMatch> | null} match  卡：认卡的结果（账户是 null）
 * @property {boolean} biz   卡：不连资料库时当不当商业卡（Notion 的 5/24 那一列写着商业卡，或者名字里有 Business）
 * @property {Note[]} notes
 */
/** @typedef {{ accounts: Item[], cards: Item[], unknown: string[], skipped: { file: string, line: number, notes: Note[] }[] }} Parsed */

// ---------- CSV ----------
/**
 * CSV → 每一行一个字符串数组（RFC 4180：双引号括起来的格子里可以有逗号、换行，"" 是一个引号）。
 * Notion 的导出开头有 BOM：留着的话第一列的列名前面多一个看不见的字，按列名就找不到了。换行 \r\n、\n、\r 都认；
 * 引号里的换行一律存成 \n（笔记在别的设备上显示得一样）。空行不算一行；引号外面的引号（5" 这种）当普通的字
 * @param {unknown} text @returns {string[][]}
 */
export function parseCsv(text) {
  let s = str(text);
  if (s.charCodeAt(0) === 0xfeff) s = s.slice(1);
  /** @type {string[][]} */
  const rows = [];
  /** @type {string[]} */
  let row = [];
  let field = '', inQ = false, quoted = false;
  const endRow = () => {
    row.push(field);
    if (row.length > 1 || row[0] !== '') rows.push(row);
    row = []; field = ''; quoted = false;
  };
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (inQ) {
      if (c === '"') {
        if (s[i + 1] === '"') { field += '"'; i++; } else inQ = false;
      } else if (c === '\r') {
        field += '\n';
        if (s[i + 1] === '\n') i++;
      } else field += c;
      continue;
    }
    if (c === '"' && field === '' && !quoted) { inQ = true; quoted = true; continue; }
    if (c === ',') { row.push(field); field = ''; quoted = false; continue; }
    if (c === '\n' || c === '\r') {
      if (c === '\r' && s[i + 1] === '\n') i++;
      endRow();
      continue;
    }
    field += c;
  }
  if (field !== '' || quoted || row.length) endRow();
  return rows;
}

// ---------- 一个格子里的字 ----------
/** 没填的写法：空的、「—」「-」、N/A、无…… @param {string} s */
const isNone = s => !s || /^[\s\-—–−_/\\]+$/.test(s) || /^(n\/?a|none|null|无|無|没有|沒有)$/i.test(s.trim());

const MONTHS = /** @type {Record<string, number>} */ ({
  jan: 1, january: 1, feb: 2, february: 2, mar: 3, march: 3, apr: 4, april: 4, may: 5, jun: 6, june: 6, jul: 7, july: 7,
  aug: 8, august: 8, sep: 9, sept: 9, september: 9, oct: 10, october: 10, nov: 11, november: 11, dec: 12, december: 12,
});
/** @param {number} y @param {number} m @param {number} d */
const ymd = (y, m, d) => { const s = `${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`; return isDay(s) ? s : ''; };

/**
 * Notion 导出的日期 → 'YYYY-MM-DD'；认不出 → ''。Notion 的日期格式能在设置里换，几种都认：
 * May 17, 2023 / Aug 9, 2023 / 2023/05/17 / 2023-05-17 / 5/17/2023（美国的月 / 日；第一个数大于 12 时是日 / 月）/ 2023年5月17日 / 17 May 2023。
 * 带时间的只取日期；日期范围（May 17, 2023 → June 1, 2023）取开始那天
 * @param {unknown} text
 */
export function parseDate(text) {
  const s = str(text).normalize('NFKC').trim().split(/\s*(?:→|->)\s*/)[0];
  if (!s) return '';
  let m;
  if ((m = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?!\d)/.exec(s))) return ymd(+m[1], +m[2], +m[3]);
  if ((m = /^(\d{4})\s*年\s*(\d{1,2})\s*月\s*(\d{1,2})\s*日?/.exec(s))) return ymd(+m[1], +m[2], +m[3]);
  if ((m = /^([a-z]+)\.?\s+(\d{1,2})(?:st|nd|rd|th)?\s*,?\s+(\d{4})(?!\d)/i.exec(s))) {
    const mo = MONTHS[m[1].toLowerCase()];
    return mo ? ymd(+m[3], mo, +m[2]) : '';
  }
  if ((m = /^(\d{1,2})\s+([a-z]+)\.?\s*,?\s+(\d{4})(?!\d)/i.exec(s))) {
    const mo = MONTHS[m[2].toLowerCase()];
    return mo ? ymd(+m[3], mo, +m[1]) : '';
  }
  if ((m = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4}|\d{2})(?!\d)/.exec(s))) {
    const a = +m[1], b = +m[2], y = m[3].length === 2 ? 2000 + +m[3] : +m[3];
    return a > 12 ? ymd(y, b, a) : ymd(y, a, b);
  }
  return '';
}

// 名字后面的尾号「(...2468)」「(... 1212)」「(…2468)」「(*0909)」「(x1234)」和「[AU]」「[AU: Mom]」：前面可以没有空格（「Travel Rewards(...1313)」）。
// 「*」留着（同一张卡两个号码时 Notion 里这样分），「...」不留（显示时数字开头的前面会加「…」）。
// 前面一定要有这几种记号之一：光秃秃的「(2019)」可能是名字的一部分
const TAIL_END = /\s*[(（]\s*(?:(?:\.{2,}|…|#|x|ending(?:\s+in)?|尾号|尾號)\s*([0-9][0-9A-Za-z-]*)|(\*\s*[0-9][0-9A-Za-z-]*))\s*[)）]\s*$/i;
const TAIL_AU = /\s*[\[［【(（]\s*AU\b([^\]］】)）]*)[\]］】)）]\s*$/i;
/**
 * Notion 的名字 → { name, ending, au, auNote }：「Chase Freedom Flex (... 1234) [AU]」→ name 'Chase Freedom Flex'、ending '1234'、au true；
 * 两个尾号「(...12345) (*6789)」→ '12345 · *6789'；AU 记号后面写的字「[AU: Mom]」「[AU - 给妈妈]」→ auNote（原样，只去掉开头的冒号、横线）。
 * 名字本身原样（只去掉首尾空格）
 * @param {unknown} text
 */
export function splitName(text) {
  let name = str(text).trim(), au = false, auNote = '';
  /** @type {string[]} */
  const ends = [];
  for (let n = 0; n < 10; n++) {
    let m = TAIL_AU.exec(name);
    if (m) {
      au = true;
      const note = m[1].replace(/^[\s:：\-–—]+/, '').trim();
      if (note) auNote = auNote ? note + ' · ' + auNote : note;
      name = name.slice(0, m.index);
      continue;
    }
    m = TAIL_END.exec(name);
    if (!m) break;
    ends.unshift(m[1] || m[2].replace(/\s+/g, ''));
    name = name.slice(0, m.index);
  }
  return { name: name.trim(), ending: ends.join(' · '), au, auNote };
}

/**
 * 按账户名猜类型：Money Market → mm，CD / Certificate → cd，Checking / Debit / Banking → checking，Saving(s) / HYSA → savings，
 * Brokerage / Invest → brokerage；中文的支票、储蓄、定存、货币市场也认（繁体经过 normName 折成简体）。认不出 → other
 * @param {unknown} name @returns {import('./store.js').AccountKind}
 */
export function guessKind(name) {
  const s = normName(name);
  if (/money\s*market|\bmma?\b|货币市场/.test(s)) return 'mm';
  if (/\bcds?\b|certificate|定存|定期/.test(s)) return 'cd';
  if (/checking|\bdebit\b|支票|活期/.test(s)) return 'checking';
  if (/\bsavings?\b|\bsaving\b|\bhysa\b|储蓄/.test(s)) return 'savings';
  // 「Banking」只是弱的线索：「Online Banking Savings」是储蓄
  if (/banking/.test(s)) return 'checking';
  if (/brokerage|invest|证券|券商/.test(s)) return 'brokerage';
  return 'other';
}

// 状态的几种写法（normName 以后比：小写、繁体折成简体；前面加了 emoji 的也认）。按顺序找：先认「关了」，「已关卡」里的「卡」不会被认成持卡
/** @type {[import('./store.js').CardStatus, RegExp][]} */
const CARD_STATUS_WORDS = [
  ['closed', /关|销|停卡|closed|cancel/],
  ['spending', /消费中|刚开|spending|\bnew\b|in progress|working/],
  ['active', /正常|持卡|active|\bopen|\bkeep|good/],
];
// 「已入账」是拿到了：等待只认「等待 / 待入账 / pending」
/** @type {[import('./store.js').AccountStatus, RegExp][]} */
const ACCOUNT_STATUS_WORDS = [
  ['closed', /关|销户|closed/],
  ['pending', /等待|待入|pending|waiting/],
  ['open', /正常|持有|\bopen|active|good|received/],
];
/** @template {string} T @param {string} text @param {[T, RegExp][]} words @returns {T | null} */
function statusOf(text, words) {
  const s = normName(text);
  for (const [key, re] of words) if (re.test(s)) return key;
  return null;
}

/**
 * 利率：「3.50% APY」「APY 3.5%」「0.00%」「3.5」→ apy；APY 后面还有字的，那些字进 rateNote。
 * 不是这种写法的（「5% Promo 利率（限 $2,000/月）」「3.5% APR」「Up to 4% APY」）整段进 rateNote，apy 是 null
 * @param {string} text @returns {{ apy: number | null, rateNote: string }}
 */
function readApy(text) {
  const s = text.trim();
  if (isNone(s)) return { apy: null, rateNote: '' };
  const m = /^(apy\s*[:：]?\s*)?(\d+(?:\.\d+)?|\.\d+)\s*[%％]?\s*(apy\b)?(.*)$/is.exec(s);
  if (m) {
    const [, pre, num, post, tail] = m;
    const rest = tail.replace(/^[\s,，;；]+/, '').trim();
    const n = Number(num);
    // 是利率：写着 APY（前面或后面都行），或者整格只有一个数；「1% Debit 返现」的 1% 不是
    if ((pre || post || !rest) && n >= 0 && n <= 100) return { apy: Math.round(n * 10000) / 10000, rateNote: rest };
  }
  return { apy: null, rateNote: s };
}

/**
 * 美元数（年费、已经花了多少）：「$550」「550」「$1,234.50」→ 数；没填 → null；别的写法 → 开头能读出数就用它，bad 标出来（导入时提醒一下）
 * @param {string} text @returns {{ usd: number | null, bad: boolean }}
 */
function readUsd(text) {
  const s = text.normalize('NFKC').trim();
  if (isNone(s)) return { usd: null, bad: false };
  const m = /^(?:us)?\$?\s*(\d[\d,]*(?:\.\d+)?|\.\d+)/i.exec(s);
  const n = m ? Number(m[1].replace(/,/g, '')) : NaN;
  const usd = Number.isFinite(n) ? Math.round(n * 100) / 100 : null;
  const clean = !!m && /^\s*(?:usd|美元|\/\s*(?:yr|year|年))?\s*$/i.test(s.slice(m[0].length));
  return { usd, bad: !clean };
}

/**
 * 拿到奖励没有（自己加的 Bonus Received 列：勾选框导出成 Yes / No，或者写到账的日期）→ { paid, got }；空的 → 待确认（''）；认不出 → null
 * @param {string} text @returns {{ paid: import('./store.js').Paid, got: string } | null}
 */
function readReceived(text) {
  const s = text.trim();
  if (isNone(s)) return { paid: '', got: '' };
  const d = parseDate(s);
  if (d) return { paid: 'yes', got: d };
  const n = normName(s);
  if (/^(yes|y|true|x|1|✓|✔|✔️|✅|☑|☑️|是|有|到账|已到账|已入账|received|done|got)$/.test(n)) return { paid: 'yes', got: '' };
  if (/^(no|n|false|0|☐|否|未到账|没到账|pending)$/.test(n)) return { paid: 'no', got: '' };
  return null;
}

// ---------- 奖励的条件 ----------
// 「(要求: Spend $6000 in first 6 months)」：Notion 表里开卡奖励、开户奖励的要求都这样写在括号里（里面还能再有一层括号）
const REQ_GROUP = /[(（]\s*(要求|条件|條件|requirements?|reqs?\.?)\s*[:：]\s*((?:[^()（）]|[(（][^()（）]*[)）])*?)\s*[)）]/gi;
/** 最后一个「(要求: …)」：{ start, end, label, body } @param {string} s */
function lastReq(s) {
  /** @type {{ start: number, end: number, label: string, body: string } | null} */
  let found = null;
  for (const m of s.matchAll(REQ_GROUP)) found = { start: /** @type {number} */ (m.index), end: /** @type {number} */ (m.index) + m[0].length, label: m[1], body: m[2] };
  return found;
}
// 要求里除了消费多少、几个月 / 几天以内，别的都是这些虚词的话，就算拆干净了
const REQ_FILLER = /\b(?:spend|spending|spent|make|purchases?|in|within|over|the|first|of|on|after|from|card|account|opening|open|net|total|min(?:imum)?|at least)\b|消费|消費|开卡|開卡|开户|開戶|以内|以內|之内|之內|内|內|前|后|後|至少|满|滿|[\s,.;:：，。；+~\-–—/()（）]+/gi;
/** 两头的虚词（一个词一个词地看） */
const EDGE_FILLER = /^(?:spend|spending|spent|make|purchases?|in|within|over|the|first|of|on|after|from|net|total|min(?:imum)?|at|least|and|[+,;:：，；\-–—/]+|消费|消費|以内|以內|内|內|前|后|後|满|滿)$/i;
// 起算的日子不是开卡 / 开户的那天：批准、激活、首次消费、账单日（Notion 里的 Open Date 不一定是那天，估出来的截止日不可信）
const OTHER_BASIS = /approv|批准|核准|activat|激活|啟用|启用|statement|账单|帳單|first purchase|首次消费|首次消費|首刷|enroll|登记|登記/i;
/** 去掉起算的那几个词用（整个词：approval、activation、statement） */
const BASIS_WORDS = /\bapprov\w*|批准|核准|\bactivat\w*|激活|啟用|启用|\bstatement\w*|账单|帳單|first purchase|首次消费|首次消費|首刷|\benroll\w*|登记|登記/gi;
// 没写年份的日期（12/15、03/31）：不知道是哪年
const NO_YEAR = /(?<![\d/])(\d{1,2})\/(\d{1,2})(?![\d/])/g;

/**
 * 奖励的要求 → { spend, months, days, basis, by, rest, dates }：
 *   spend 消费多少（$6000、$6,000、$6k）；months / days 几个月 / 几天以内（「90 days」就是 90 天，不换成 3 个月：两种算出来的截止日不一样）；
 *   basis 'unclear' = 写的是从批准、激活、账单日起算；by 写明的截止日（「by 2027-01-27」「2027/01/27 前」，有年份的才算）；
 *   rest 除了这几样还剩下的字（没认出来的条件：DD、存款、保持多久……）；dates 没写年份的日期
 * @param {string} body
 */
function readReq(body) {
  const sm = /\$\s?(\d[\d,]*(?:\.\d+)?)\s*(k)?(?![a-z])/i.exec(body) || /(\d[\d,]*(?:\.\d+)?)\s*(k)?\s*(?:usd|美元|美金)/i.exec(body);
  const spend = sm ? Math.round(Number(sm[1].replace(/,/g, '')) * (sm[2] ? 1000 : 1) * 100) / 100 : null;
  let rest = sm ? body.slice(0, sm.index) + ' ' + body.slice(sm.index + sm[0].length) : body;
  // 「2027年1月27日前」：先当日期认出来拿掉，不然下面会把「1月」读成一个月、「27日」读成 27 天
  let by = '';
  const cn = /(\d{4})\s*年\s*(\d{1,2})\s*月\s*(\d{1,2})\s*日?\s*(前|以前|之前)?/.exec(rest);
  if (cn) {
    const d = parseDate(`${cn[1]}-${cn[2]}-${cn[3]}`);
    if (cn[4] || /(?:截止|需在|须在|要在|by|before)\s*$/i.test(rest.slice(0, cn.index))) by = d;
    rest = rest.slice(0, cn.index) + ' ' + rest.slice(cn.index + cn[0].length);
  }
  const mm = /(\d+)\s*(?:months?|mos?\.?(?![a-z])|个月|個月|月)/i.exec(rest);
  const dm = /(\d+)\s*(?:days?|天|日)(?![a-z])/i.exec(rest);
  // 两样都写了的（少见）取先写的那个
  const hit = mm && dm ? (mm.index <= dm.index ? mm : dm) : mm || dm;
  const months = hit && hit === mm ? +mm[1] : null, days = hit && hit === dm ? +dm[1] : null;
  if (hit) rest = rest.slice(0, hit.index) + ' ' + rest.slice(hit.index + hit[0].length);
  // 写明的截止日（要有年份）
  const bm = /(?:by|before|截止(?:到|至)?|需在|须在|要在)\s*(\d{4}[-/.]\d{1,2}[-/.]\d{1,2}|\d{1,2}\/\d{1,2}\/\d{4})|(\d{4}[-/.]\d{1,2}[-/.]\d{1,2}|\d{1,2}\/\d{1,2}\/\d{4})\s*(?:前|以前|之前)/i.exec(rest);
  if (bm && !by) { by = parseDate(bm[1] || bm[2]); rest = rest.slice(0, bm.index) + ' ' + rest.slice(bm.index + bm[0].length); }
  const dates = [...rest.matchAll(NO_YEAR)].map(m => m[0]);
  const basis = /** @type {'' | 'unclear'} */ (OTHER_BASIS.test(body) ? 'unclear' : '');
  // 起算的那个词（of approval）已经有 basis 说了，不再算「没认出来的字」
  rest = rest.replace(BASIS_WORDS, ' ').replace(/\b(?:of|from|after)\s*$/i, ' ');
  // 剩下的有没有意思（除了虚词还有字）用 REQ_FILLER 看；给人看的是原来的字，只去掉两头的虚词（「+ add an employee card」→「add an employee card」）
  const clean = rest.replace(REQ_FILLER, ' ').replace(/\s+/g, ' ').trim() === '';
  const words = rest.split(/\s+/).filter(Boolean);
  while (words.length && EDGE_FILLER.test(words[0])) words.shift();
  while (words.length && EDGE_FILLER.test(words[words.length - 1])) words.pop();
  const left = clean ? '' : words.join(' ');
  return { spend: spend != null && Number.isFinite(spend) ? spend : null, months, days, basis, by, rest: left, dates };
}

/**
 * 卡的「Bonus & Requirements」→ 开卡奖励：「90k Bonus Points (要求: Spend $6000 in first 6 months)」→ offer '90k Bonus Points'、spend 6000、months 6，
 * terms 整格原文。拆不开的（连要花多少都读不出来）offer 是整格原文。notes 里记下拆不开、没认出来的部分
 * @param {string} text @param {Note[]} notes
 */
function readSub(text, notes) {
  const s = text.trim();
  const blank = { offer: '', terms: '', spend: null, months: null, days: null, basis: /** @type {'' | 'unclear'} */ (''), by: '' };
  if (isNone(s)) return blank;
  const g = lastReq(s);
  if (!g) {
    // 没有「(要求: …)」这种括号：分不出哪些是奖励、哪些是条件，整段当奖励（原文也在 terms 里）
    if (/\$\s?\d/.test(s) && /\d+\s*(?:months?|days?|个月|個月|天)/i.test(s)) notes.push({ field: 'bonus', kind: 'raw', value: s });
    return { ...blank, offer: s, terms: s };
  }
  const r = readReq(g.body);
  const outside = (s.slice(0, g.start).trim() + ' ' + s.slice(g.end).trim()).trim();
  if (r.spend == null) notes.push({ field: 'bonus', kind: 'raw', value: g.body });
  else if (r.rest) notes.push({ field: 'bonus', kind: 'rest', value: r.rest });
  if (r.basis && !r.by) notes.push({ field: 'bonus', kind: 'basis', value: g.body });
  if (r.dates.length && !r.by) notes.push({ field: 'bonus', kind: 'dates', value: r.dates.join('、') });
  return { offer: outside || s, terms: s, spend: r.spend, months: r.months, days: r.days, basis: r.basis, by: r.by };
}

/** 「(要求: …)」→「要求：…」（开户奖励的要求原样存，只把括号拆开好读） @param {string} s */
const unwrapReq = s => s.replace(REQ_GROUP, (_, label, body) => `${label}${/[a-z]/i.test(label) ? ': ' : '：'}${body}`);

/**
 * 账户的「Bonus & Requirements」→ 开户奖励：开头的「$325」→ amount，其余的字进 req（「(要求: …)」拆成「要求：…」），整格原文进 terms；
 * 要求里的「90天内」「开户 3 个月内」→ days / months（达标期限，从开户日期算）。开头不是钱数的（「50,000 points …」「两晚免房 Hotel」）amount 是 null
 * @param {string} text @param {Note[]} notes
 */
function readAccBonus(text, notes) {
  const s = text.trim();
  const blank = { amount: null, req: '', terms: '', months: null, days: null, basis: /** @type {'' | 'unclear'} */ (''), by: '' };
  if (isNone(s)) return blank;
  const m = /^(?:us)?\$\s?(\d[\d,]*(?:\.\d+)?)\s*(k)?(?![a-z\d])/i.exec(s);
  const amount = m ? Math.round(Number(m[1].replace(/,/g, '')) * (m[2] ? 1000 : 1) * 100) / 100 : null;
  const rest = m ? s.slice(m[0].length) : s;
  const g = lastReq(rest);
  const r = readReq(g ? g.body : rest);
  if (r.basis && !r.by) notes.push({ field: 'bonus', kind: 'basis', value: g ? g.body : rest.trim() });
  if (r.dates.length && !r.by) notes.push({ field: 'bonus', kind: 'dates', value: r.dates.join('、') });
  return { amount, req: unwrapReq(rest).trim(), terms: s, months: r.months, days: r.days, basis: r.basis, by: r.by };
}

// ---------- Notion 用公式算的两列：和钱夹算的对一下 ----------
/** 「🟢 商业卡 (不计入 5/24)」「🟡 AU副卡」「🔴 计入 5/24」「🟢 已出 5/24」→ 钱夹的 status524 的 kind；认不出 → '' @param {string} text */
function notion524(text) {
  const s = normName(text);
  if (!s) return '';
  if (/商业|business/.test(s)) return 'business';
  if (/\bau\b|au副卡|副卡|authorized/.test(s)) return 'au';
  if (/已出|\bout\b|dropped/.test(s)) return 'out';
  if (/计入|counts?|\bin\b/.test(s)) return 'in';
  return '';
}
/** 「🟢 已满180天」「⏳ 距安全关户剩 105 天」「🟣 已关户」→ safeInfo 的 kind；认不出 → '' @param {string} text */
function notionSafe(text) {
  const s = normName(text);
  if (!s) return '';
  if (/已关|closed/.test(s)) return 'closed';
  if (/距|剩|还有|wait|days? left/.test(s)) return 'wait';
  if (/已满|可安全|safe/.test(s)) return 'safe';
  return '';
}

// ---------- 认表头 ----------
// 表头的几种写法（小写、繁体折成简体、连续空白合成一个以后比）。Notion 的列名是自己起的：除了 docs/DATA_MODEL.md 里那几个，常见的别的叫法也认
// 按顺序找，一列只认第一个对上的键：Bonus Received 要在 Bonus 前面
/** @type {[string, RegExp][]} */
const COLUMNS = [
  ['accountName', /^(account name|账户名|账户名称)$/],
  ['cardName', /^(card name|卡名|卡片名称)$/],
  ['name', /^(name|名称|名字)$/],
  ['bank', /^(bank|issuer|bank\s*\/\s*issuer|银行|发卡行)$/],
  ['status', /^(status|状态)$/],
  ['openDate', /^(open date|opened|opened on|open|date opened|opening date|开户日期|开卡日期)$/],
  ['closeDate', /^(close date|closed|closed on|date closed|closing date|关户日期|关卡日期)$/],
  ['apy', /^(apy|interest rate|rate|利率)\b|\bapy\b|利率/],
  ['annualFee', /^(annual fee|af\b|年费)/],
  ['fee', /^(monthly fee|fees?|月费)\b/],
  ['received', /^(bonus received|received|bonus got|奖励到账|已到账)/],
  ['bonus', /^(bonus|bonus & requirements?|bonus and requirements?|sign-?up bonus|sub|开户奖励|开卡奖励|奖励)/],
  ['spent', /^(spent|spent so far|spend so far|已花|已消费)/],
  ['notes', /^(strategy & notes|strategy and notes|notes?|strategy|策略与笔记|策略和笔记|笔记|备注)$/],
  ['kind', /^(type|account type|kind|类型|账户类型)$/],
  ['safe', /safe to close|安全关户/],
  ['s524', /5\s*\/\s*24/],
];
/** 表头 → { 键: 第几列 }（同一个键有几列时用第一列） @param {string[]} head @returns {Record<string, number>} */
function columnsOf(head) {
  /** @type {Record<string, number>} */
  const cols = {};
  head.forEach((h, i) => {
    const s = normName(h);
    for (const [key, re] of COLUMNS) {
      if (re.test(s)) { if (!(key in cols)) cols[key] = i; break; }
    }
  });
  return cols;
}
/**
 * 是哪张表：有 Card Name 的是卡，有 Account Name 的是账户；只有一列 Name 的看别的列（年费、5/24 → 卡；APY、安全关户 → 账户）
 * @param {Record<string, number>} cols @returns {'cards' | 'accounts' | null}
 */
function tableOf(cols) {
  if ('cardName' in cols) return 'cards';
  if ('accountName' in cols) return 'accounts';
  if ('name' in cols) {
    if ('annualFee' in cols || 's524' in cols) return 'cards';
    if ('apy' in cols || 'safe' in cols) return 'accounts';
  }
  return null;
}

// 资料库里没有的卡，名字里写着 Business 的当商业卡（5/24 不计入）；连上资料库的跟着资料库（normName 以后比：商業 → 商业）
const BUSINESS = /\bbusiness\b|商业|商务/;

/**
 * 读 Notion 导出的 CSV：files = [{ name, text }]（一起选的几个文件）。按表头认是账户表还是卡表，认不出的文件名进 unknown；
 * 每一行变成一个 Item（rec 是要写进去的样子，还没有 id；整行原文在 rec.src.row 里），有内容却没有名字的行进 skipped（不导入）。
 * day 是今天：拿来和 Notion 用公式算的 Chase 5/24、Safe to Close 对一下（不一样的在 notes 里说；不传就不对）
 * @param {{ name?: string, text?: string }[]} files @param {string} [day] @returns {Parsed}
 */
export function readNotion(files, day = '') {
  /** @type {Parsed} */
  const out = { accounts: [], cards: [], unknown: [], skipped: [] };
  for (const f of Array.isArray(files) ? files : []) {
    const file = str(f && f.name);
    const rows = parseCsv(f && f.text);
    const head = rows[0] || [];
    const cols = columnsOf(head);
    const table = tableOf(cols);
    if (!table) { out.unknown.push(file); continue; }
    const nameCol = table === 'cards' ? ('cardName' in cols ? 'cardName' : 'name') : ('accountName' in cols ? 'accountName' : 'name');
    rows.slice(1).forEach((cells, i) => {
      const line = i + 1;
      /** @param {string} key */
      const get = key => (key in cols ? str(cells[cols[key]]).trim() : '');
      /** @type {Note[]} */
      const notes = [];
      /** @param {string} field @param {string} value */
      const bad = (field, value) => notes.push({ field, kind: 'bad', value });
      const raw = get(nameCol);
      const { name, ending, au, auNote } = splitName(raw);
      if (!name && !ending) {
        // Notion 里多点了一下「New」留下的空行：整行都是空的就不管；有别的内容却没有名字的提醒一下
        if (cells.some((c, j) => j !== cols[nameCol] && j !== cols.status && str(c).trim())) out.skipped.push({ file, line, notes: [{ field: 'name', kind: 'bad', value: raw }] });
        return;
      }
      // 整行原样：列名 → 字（列名重了的后面加 #2；空的列名用「第几列」）
      /** @type {Record<string, string>} */
      const row = {};
      head.forEach((hd, j) => {
        let k = str(hd).trim() || '#' + (j + 1);
        for (let n = 2; own(row, k) !== undefined; n++) k = (str(hd).trim() || '#' + (j + 1)) + ' #' + n;
        row[k] = str(cells[j]);
      });
      const src = { from: 'notion', file, line, row };
      /** @param {'openDate' | 'closeDate'} key */
      const date = key => {
        const v = get(key), d = parseDate(v);
        if (!d && !isNone(v)) bad(key, v);
        return d;
      };
      const openDate = date('openDate'), closeDate = date('closeDate');
      const statusText = get('status');
      const notesText = 'notes' in cols ? str(cells[cols.notes]) : '';           // 笔记一个字都不动（开头结尾的空行也留着）
      let received = null;
      if ('received' in cols) {
        received = readReceived(get('received'));
        if (!received) bad('received', get('received'));
      }

      if (table === 'accounts') {
        const st = statusText ? statusOf(statusText, ACCOUNT_STATUS_WORDS) : null;
        if (statusText && !st) bad('status', statusText);
        // 没写状态（或者认不出）但有关户日期的，当已关户
        const status = st || (closeDate ? 'closed' : 'open');
        const { apy, rateNote } = readApy(get('apy'));
        if (apy == null && rateNote) notes.push({ field: 'apy', kind: 'note', value: rateNote });
        const b = readAccBonus(get('bonus'), notes);
        let kind = 'kind' in cols ? guessKind(get('kind')) : 'other';
        if (kind === 'other') kind = guessKind(name);
        // 「等待奖励入账」就是还没到；别的状态不说明到账没有
        const paid = received && received.paid ? received.paid : status === 'pending' && (b.amount != null || b.req) ? 'no' : '';
        const rec = {
          name, bank: get('bank'), ending, kind, status, openDate, closeDate, apy, rateNote, safeDays: SAFE_DAYS,
          bonus: { ...b, payBy: '', payDays: null, paid, got: received ? received.got : '' },
          fee: get('fee'), notes: notesText, reminders: [], src, check: [], hintsOff: [],
        };
        if (day && 'safe' in cols) {
          const n = notionSafe(get('safe')), mine = safeInfo(/** @type {any} */ (rec), day).kind;
          if (n && mine !== 'unknown' && n !== mine) notes.push({ field: 'safe', kind: 'differs', value: get('safe') });
        }
        out.accounts.push({ kind: 'accounts', rec, label: name, file, line, match: null, biz: false, notes });
        return;
      }

      const st = statusText ? statusOf(statusText, CARD_STATUS_WORDS) : null;
      if (statusText && !st) bad('status', statusText);
      const status = st || (closeDate ? 'closed' : 'active');
      const issuer = get('bank');
      const match = productMatch(name, issuer);
      const prod = product(match.id);
      // 年费列叫 Annual Fee；只有一列 Fee 的也当年费。写了多少就存多少（0 也是）：不因为和资料库一样就改成跟着资料库
      const feeKey = 'annualFee' in cols ? 'annualFee' : 'fee';
      const fee = readUsd(get(feeKey));
      if (fee.bad) bad('fee', get(feeKey));
      const sub = readSub(get('bonus'), notes);
      let spent = null;
      if ('spent' in cols) {
        const sp = readUsd(get('spent'));
        if (sp.bad) bad('spent', get('spent'));
        spent = sp.usd;
      }
      const n524 = notion524(get('s524'));
      // 资料库里没有的卡：Notion 的 5/24 那一列写着商业卡、或者名字里写着 Business 的当商业卡
      const biz = n524 === 'business' || BUSINESS.test(normName(name));
      const business = prod ? null : biz ? true : null;
      const paid = received && received.paid ? received.paid : status === 'spending' && (sub.offer || sub.spend != null) ? 'no' : '';
      const rec = {
        product: match.id,
        // 名字就是资料库这张卡的全名或短名：存成空的，列表上显示资料库的短名（Notion 原来的名字在 src 里）
        name: match.how === 'name' ? '' : name,
        issuer, ending, status, openDate, closeDate, fee: fee.usd, business, count524: null,
        au: au || n524 === 'au', auNote, anniv: '', boost: null,
        sub: { ...sub, spent, paid, got: received ? received.got : '' },
        notes: notesText, hidden: [], extra: [], reminders: [], changes: [], src, check: [], hintsOff: [],
      };
      if (day && n524) {
        const mine = status524(/** @type {any} */ (rec), day).kind;
        if (mine !== 'unknown' && n524 !== mine && !(n524 === 'au' && mine === 'out')) notes.push({ field: 's524', kind: 'differs', value: get('s524') });
      }
      out.cards.push({ kind: 'cards', rec, label: name, file, line, match, biz, notes });
    });
  }
  return out;
}

// ---------- 导入的计划 ----------
/**
 * 一行在钱夹里的情况和能怎么做
 * @typedef {'add' | 'skip' | 'restore' | 'fill'} Action add 加成新的；skip 不导入；restore 从最近删除里恢复那一条（顺便补上空着的）；fill 已经有了，补上空着的几项
 * @typedef {{ field: string, from: any, to: any }} Fill 钱夹里那一条空着（或者是 v1 换算错的）、Notion 里有的：补上
 * @typedef {object} PlanRow
 * @property {string} key     这一行在这次导入里的编号（'cards:3'：预览里的选择按它记，数据变了重算也对得上）
 * @property {'cards' | 'accounts'} kind
 * @property {Item} item
 * @property {'new' | 'same' | 'deleted' | 'maybe' | 'dup'} status
 *   new 钱夹里没有；same 已经有了（名字、尾号、日期都一样）；deleted 最近删除里有一样的；maybe 可能是同一条（why 说哪里对不齐）；dup 这次选的文件里重复的行（只导入一次）
 * @property {string} other   对上的那一条的 id（same、deleted、maybe）
 * @property {'ending' | 'twin' | 'date' | ''} why
 * @property {Fill[]} fills   same、deleted 时能补上的
 * @property {Action[]} actions 能选的（dup 没有）
 * @property {Action} action  默认的
 */
/** @typedef {{ rows: PlanRow[] }} ImportPlan */
/** @typedef {Record<string, { action?: Action, product?: string }>} Choices 预览里改过的：行的 key → 选的做法、连哪张资料库的卡（'' = 不关联） */

/** 两份是不是一样（数组、对象按内容比） @param {any} a @param {any} b */
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);
/**
 * 钱夹里已有的这一条，能从 Notion 补上的：原文（src）、条件原文、AU 后面写的字、年费（空着 → 写的数）、v1 把「90 天」换算成的「3 个月」改回天数、
 * 要消费多少、开户奖励的金额。都是钱夹里空着、Notion 里有的，不盖掉钱夹里写过的东西（两边都写了又不一样的不动）
 * @param {'cards' | 'accounts'} kind @param {any} have @param {any} rec @returns {Fill[]}
 */
function fillsOf(kind, have, rec) {
  /** @type {Fill[]} */
  const out = [];
  /** @param {string} field @param {any} from @param {any} to */
  const add = (field, from, to) => { if (!eq(from, to)) out.push({ field, from, to }); };
  const blank = (/** @type {any} */ v) => v == null || (typeof v === 'string' && !v.trim());
  if (!have.src && rec.src) add('src', null, rec.src);
  const hb = kind === 'cards' ? have.sub : have.bonus, rb = kind === 'cards' ? rec.sub : rec.bonus;
  const pre = kind === 'cards' ? 'sub.' : 'bonus.';
  if (blank(hb.terms) && !blank(rb.terms)) add(pre + 'terms', hb.terms, rb.terms);
  // v1 的导入把「90 days」换算成了 3 个月：天数是条款里的原话，换回来
  if (rb.days != null && hb.days == null && (hb.months == null || hb.months === Math.max(1, Math.round(rb.days / 30)))) {
    add(pre + 'days', hb.days, rb.days);
    if (hb.months != null) add(pre + 'months', hb.months, null);
  } else if (rb.months != null && hb.months == null && hb.days == null) add(pre + 'months', hb.months, rb.months);
  if (blank(hb.by) && !blank(rb.by)) add(pre + 'by', hb.by, rb.by);
  if (hb.basis !== 'unclear' && rb.basis === 'unclear' && blank(hb.by)) add(pre + 'basis', hb.basis, rb.basis);
  if (kind === 'cards') {
    if (hb.spend == null && rb.spend != null) add('sub.spend', hb.spend, rb.spend);
    if (blank(hb.offer) && !blank(rb.offer)) add('sub.offer', hb.offer, rb.offer);
    if (blank(have.auNote) && !blank(rec.auNote)) add('auNote', have.auNote, rec.auNote);
    if (have.fee == null && rec.fee != null) add('fee', have.fee, rec.fee);
  } else if (hb.amount == null && rb.amount != null) add('bonus.amount', hb.amount, rb.amount);
  // 到账：Notion 里写明了（自己加的到账那一列）、钱夹里还是待确认或者推断出来的。推断的和 Notion 写的一样也算（from 写 'guess'）：这就是复核过了
  const guessed = (have.check || []).includes('paid');
  if (rb.paid && (!hb.paid || guessed) && (hb.paid !== rb.paid || guessed)) out.push({ field: pre + 'paid', from: guessed ? 'guess' : hb.paid, to: rb.paid });
  if (rb.got && blank(hb.got)) add(pre + 'got', hb.got, rb.got);
  if (blank(have.notes) && !blank(rec.notes)) add('notes', have.notes, rec.notes);
  return out;
}
/** 把补上的几项写到记录上（'sub.terms' 这种写进奖励里）；补了年费、到账的，check 里对应的复核项一起去掉 @param {any} rec @param {Fill[]} fills */
function withFills(rec, fills) {
  const next = { ...rec, sub: rec.sub ? { ...rec.sub } : rec.sub, bonus: rec.bonus ? { ...rec.bonus } : rec.bonus };
  let check = Array.isArray(rec.check) ? rec.check.slice() : [];
  for (const f of fills) {
    const [a, b] = f.field.split('.');
    if (b) next[a][b] = f.to; else next[a] = f.to;
    if (f.field === 'fee') check = check.filter(k => k !== 'fee');
    if (b === 'paid') check = check.filter(k => k !== 'paid');
  }
  next.check = check;
  return next;
}

/**
 * 一行行看钱夹里有没有：没删除的里一样的（名字或同一张资料库的卡 + 尾号 + 日期，core/ident.js）→ same；最近删除里有一样的 → deleted
 * （导入过、撤销了、又导入：默认恢复那一条，不加第二份）；名字对上、尾号或日期对不齐的 → maybe；这次选的文件里重复的（「….csv」和「…_all.csv」都选了）→ dup。
 * 同一张资料库的卡、同名的账户本身不算重复：拿了两张同款的卡、在同一家银行开过两次户都是常有的
 * @param {State} state @param {{ accounts?: Item[], cards?: Item[] }} parsed @returns {ImportPlan}
 */
export function planImport(state, parsed) {
  /** @type {PlanRow[]} */
  const rows = [];
  for (const kind of /** @type {const} */ (['cards', 'accounts'])) {
    const all = Object.values(isObj(own(state && state.data, kind)) ? state.data[kind] : {}).filter(isObj);
    const have = all.filter(r => !r.deleted).map(r => ({ r, id: identOf(kind, r) }));
    const gone = all.filter(r => r.deleted).sort((a, b) => (b.deletedAt || 0) - (a.deletedAt || 0)).map(r => ({ r, id: identOf(kind, r) }));
    /** @type {ReturnType<typeof identOf>[]} */
    const taken = [];
    const list = parsed && Array.isArray(parsed[kind]) ? parsed[kind] : [];
    list.forEach((item, i) => {
      const key = kind + ':' + i;
      const id = identOf(kind, item.rec, item.label);
      /** @type {Omit<PlanRow, 'actions' | 'action'> & { actions?: Action[], action?: Action }} */
      const base = { key, kind, item, status: 'new', other: '', why: '', fills: [] };
      /** @param {Partial<PlanRow>} x @returns {PlanRow} */
      const push = x => { const r = /** @type {PlanRow} */ ({ ...base, ...x }); rows.push(r); return r; };
      // 选的文件里重复的行：默认只导入一次；尾号、日期都没写的两行可能是两张（同款的两张卡、自己的和 AU 的），让人能选加成新的
      if (taken.some(t => sameIdent(t, id))) { push({ status: 'dup', actions: !id.ending && !id.date ? ['skip', 'add'] : [], action: 'skip' }); return; }
      taken.push(id);
      const same = have.find(h => sameIdent(h.id, id));
      if (same) {
        const fills = fillsOf(kind, same.r, item.rec);
        push({ status: 'same', other: same.r.id, fills, actions: fills.length ? ['fill', 'skip'] : ['skip'], action: fills.length ? 'fill' : 'skip' });
        return;
      }
      const old = gone.find(h => sameIdent(h.id, id));
      if (old) { push({ status: 'deleted', other: old.r.id, fills: fillsOf(kind, old.r, item.rec), actions: ['restore', 'add', 'skip'], action: 'restore' }); return; }
      for (const h of have) {
        const why = maybeIdent(h.id, id);
        // 尾号都写了又不一样（同一天开的两张）多半是两条：默认加；一边没写尾号、日期不一样的多半是同一条：默认不导入
        if (why) { push({ status: 'maybe', other: h.r.id, why, actions: ['add', 'skip'], action: why === 'twin' ? 'add' : 'skip' }); return; }
      }
      push({ status: 'new', actions: ['add', 'skip'], action: 'add' });
    });
  }
  return { rows };
}

/** 这一行最后怎么做：预览里选的（要在能选的里面）→ 默认的 @param {PlanRow} row @param {Choices} [choices] */
export function actionOf(row, choices) {
  const c = choices && own(choices, row.key);
  return c && c.action && row.actions.includes(c.action) ? c.action : row.action;
}
/** 这一张卡最后连哪张资料库的卡：预览里选的（'' = 不关联）→ 自动认出来的 @param {PlanRow} row @param {Choices} [choices] */
export function productOf(row, choices) {
  const c = choices && own(choices, row.key);
  if (c && typeof c.product === 'string' && (c.product === '' || product(c.product))) return c.product;
  return str(row.item.rec.product);
}

/**
 * 照预览里的选择写进去（在 ctx.mutate 里调）。写之前按现在的数据再算一遍（确认的那一会儿别的设备可能同步来了同样的记录，同一份 plan 点两次也不会加两遍）：
 * add 新 id（卡 c_、账户 a_）；restore 从最近删除里恢复那一条并补上空着的；fill 补上空着的。卡在预览里改了连哪张资料库的卡的，按选的连
 * （改成别的卡时名字留 Notion 原来的：不是那张卡的官方名字了）。
 * 返回 { added, restored, filled, skipped }（各几条）
 * @param {State} state @param {{ accounts?: Item[], cards?: Item[] }} parsed @param {Choices} [choices] @param {number} [now]
 */
export function applyImport(state, parsed, choices = {}, now = Date.now()) {
  const plan = planImport(state, parsed);
  const n = { added: 0, restored: 0, filled: 0, skipped: 0 };
  for (const row of plan.rows) {
    const act = actionOf(row, choices);
    const col = row.kind;
    if (act === 'add') {
      let rec = row.item.rec;
      if (col === 'cards') {
        const p = productOf(row, choices);
        // 换了连的卡：名字留 Notion 原来的；不关联时发卡行没写的补上原来那张资料库卡的（不然成了「没写发卡行」）
        if (p !== rec.product) {
          const was = product(rec.product), iss = was ? issuer(was.issuer) : null;
          rec = { ...rec, product: p, name: row.item.label, business: p ? null : row.item.biz ? true : null, issuer: str(rec.issuer).trim() || (!p && iss ? iss.name : str(rec.issuer)) };
        }
      }
      writeRecord(state, col, { ...rec, id: newId(col === 'cards' ? 'c_' : 'a_') }, now);
      n.added++;
    } else if (act === 'restore') {
      const r = own(state.data[col], row.other);
      const back = r ? restoredRecord(r, now) : null;
      if (!back) { n.skipped++; continue; }
      writeRecord(state, col, withFills(back, row.fills), now);
      n.restored++;
    } else if (act === 'fill' && row.fills.length) {
      const r = own(state.data[col], row.other);
      if (!r || r.deleted) { n.skipped++; continue; }
      writeRecord(state, col, withFills(r, row.fills), now);
      n.filled++;
    } else n.skipped++;
  }
  return n;
}

/** 这次导入一共读出了几条（不算重复的行）：{ accounts, cards } @param {ImportPlan} plan */
export const foundCounts = plan => ({
  accounts: plan.rows.filter(r => r.kind === 'accounts' && r.status !== 'dup').length,
  cards: plan.rows.filter(r => r.kind === 'cards' && r.status !== 'dup').length,
});
