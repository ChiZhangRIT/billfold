// @ts-check
// 信用卡的规则：名字、发卡行、年费、卡种（自己写的优先，留空跟着资料库）、Chase 5/24、下一次大概哪天扣年费、开卡奖励的进度，
// 列表的分组和排序、卡面的颜色，编辑页的默认值、检查、保存，开卡奖励的「更新已花」「标记为已到账」。规则见 docs/DATA_MODEL.md「cards」「算出来的」。
// 写法照 PickNest 的 core：改数据的函数直接改传进来的 state（页面在 ctx.mutate 里调），记录经过 writeRecord（内容没变的不盖新时间）。
// 「今天」一律由调用的地方传进来（页面用 ctx.today()，测试传固定的日子），这里不看本机的钟。
// 编辑页交来的字怎么读（金额、月数、日期、提醒）放在最后一节，账户的编辑页（accounts.js）也用。
import { CARD_STATUS, live, writeRecord, newId, normName, normalizeSub } from './store.js';
import { own, isObj, str, safeKey, reqBody } from './util.js';
import { isDay, dayNum, addDays, addMonths, diffDays, wholeMonths, cmpDay, anniversaryAfter, monthDayOf, addYears } from './days.js';
import { readMoney, readNumber } from './money.js';
import { product, issuer, allProducts, productFee, productBank } from './catalog.js';

export { CARD_STATUS };

/** @typedef {import('./store.js').State} State */
/** @typedef {import('./store.js').Card} Card */
/** @typedef {import('./store.js').Sub} Sub */
/** @typedef {import('./store.js').Reminder} Reminder */

/** 分组标题、名字的排序：大小写、重音不管，数字按大小（「Card 2」在「Card 10」前面）。不跟界面语言走：每台设备排得一样 */
export const collator = new Intl.Collator('en', { sensitivity: 'base', numeric: true });
/** 最后的打平：按 id，每台设备排得一样 @param {{ id: string }} a @param {{ id: string }} b */
export const byId = (a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
const round2 = (/** @type {number} */ n) => Math.round(n * 100) / 100;

// ---------- 取卡 ----------
/** 没删除的卡（数组，无序） @param {State} state @returns {Card[]} */
export const liveCards = state => /** @type {Card[]} */ (live(state, 'cards'));
/** 在用：正常持卡、刚开卡消费中（没删除） @param {Card | null | undefined} card */
export const isOpen = card => !!card && !card.deleted && (card.status === 'active' || card.status === 'spending');
/** 在用的卡（数组，无序） @param {State} state */
export const openCards = state => liveCards(state).filter(isOpen);
/** 没删除的一张卡；没有 → null @param {State} state @param {unknown} id @returns {Card | null} */
export function liveCard(state, id) {
  const cards = state && state.data && isObj(state.data.cards) ? state.data.cards : {};
  const c = typeof id === 'string' && id ? own(cards, id) : null;
  return c && !c.deleted ? c : null;
}

// ---------- 显示：自己写的优先，留空跟着资料库 ----------
/** 名字：自己起的 → 资料库的全名 → ''（页面写「未命名信用卡」） @param {Card | null | undefined} card */
// 设置里选了「显示官方名称」（同步的设置 names = 'official'）：连着资料库的卡、账户显示官方名称，自己起的名字在详情页另写一行。
// app 每次画页面前按设置定（和界面语言一样是全局的：几十处显示名字的地方不用每处传设置）；关掉的卡、关掉的账户照旧显示当时记的名字
let officialNames = false;
/** app 用：按同步的设置定显示哪种名字 @param {unknown} style 'official' 是官方名称，别的是自己起的 */
export function setNameStyle(style) { officialNames = style === 'official'; }
/** 现在是不是显示官方名称（账户那边也用） */
export const showsOfficial = () => officialNames;

/** 名字：自己起的 → 资料库的全名 → ''；选了显示官方名称时连着资料库的卡（没关掉的）写官方全名 @param {Card | null | undefined} card */
export function cardName(card) {
  if (!card) return '';
  const mine = str(card.name).trim();
  const p = product(card.product);
  if (officialNames && p && card.status !== 'closed') return p.name;
  if (mine) return mine;
  return p ? p.name : '';
}
/** 官方名称（资料库的全名）：没连资料库 → '' @param {Card | null | undefined} card */
export const officialName = card => { const p = card ? product(card.product) : null; return p ? p.name : ''; };
/** 短名（列表、卡面上用）：自己起的 → 资料库的短名 → 全名 → '' @param {Card | null | undefined} card */
export function cardShort(card) {
  if (!card) return '';
  const mine = str(card.name).trim();
  const p = product(card.product);
  if (officialNames && p && card.status !== 'closed') return p.short || p.name;
  if (mine) return mine;
  return p ? p.short || p.name : '';
}
/**
 * 发卡行那一格跟不跟资料库：自己选了的照选的（自定义但没写字的照样用资料库的）；没选过的（以前的卡）：没写、或者写的认得出就是资料库那一家
 * （「Goldman Sachs」是 Apple 那一家、「Amex」是 American Express）→ 跟随，写了别的 → 当成自己定的（不盖掉）。没连资料库 → false
 * @param {Card | null | undefined} card
 */
export function issuerFollows(card) {
  const p = card ? product(card.product) : null;
  if (!p || !issuer(p.issuer)) return false;
  const mine = str(card.issuer).trim();
  if (card.bankMode === 'catalog') return true;
  if (card.bankMode === 'custom') return !mine;
  return !mine || matchIssuer(mine) === p.issuer;
}
/**
 * 发卡行的字：跟随资料库 → 资料库发卡行的名字（品牌：Apple、Chase）；不然自己写的（「Barclays / JetBlue」）→ ''。
 * 自己写的字一直留着（申请时记的）：跟随资料库时详情页另写一行（bankInfo 的 recorded）
 * @param {Card | null | undefined} card
 */
export function cardIssuer(card) {
  if (!card) return '';
  const mine = str(card.issuer).trim();
  const p = product(card.product);
  const iss = p ? issuer(p.issuer) : null;
  if (iss && issuerFollows(card)) return iss.name;
  return mine || (iss ? iss.name : '');
}
/**
 * 卡片页「发卡行」那一格：brand 发卡行（品牌，cardIssuer）；bank 发卡银行（资料库写了的才有：关掉的卡按关卡那天，只认实际生效的换发卡行）；
 * recorded 申请时自己记的（跟随资料库、而且和品牌的写法不一样才有：「Goldman Sachs」）；pending 宣布了还没生效的换发卡行；done 生效了的（历史）
 * @param {Card} card @param {string} day 今天
 */
export function bankInfo(card, day) {
  const p = product(card.product);
  const at = card.status === 'closed' && isDay(card.closeDate) ? card.closeDate : day;
  const b = p ? productBank(p, at) : { bank: '', pending: [], done: [] };
  const mine = str(card.issuer).trim(), brand = cardIssuer(card);
  const iss = p ? issuer(p.issuer) : null;
  const same = (/** @type {string} */ s) => flat(s) === flat(mine);
  const recorded = mine && issuerFollows(card) && iss && !same(iss.name) && !same(iss.short) ? mine : '';
  return { brand, bank: b.bank, recorded, pending: card.status === 'closed' ? [] : b.pending, done: b.done, at };
}

/** 比发卡行的写法：normName，再去掉标点（U.S. Bank、Barclays / JetBlue），& 读成 and @param {unknown} s */
const flat = s => normName(s).replace(/&/g, ' and ').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
/**
 * 自己写的发卡行 → 资料库的发卡行键；对不上 → ''。按整词比（去掉空格的连续几个词）：「US Bank」「U.S. Bank」都是 usbank，
 * 「Citi / Citibank」是 citi，但「Citizens Bank」不是 citi（不然资料库里没有的银行会被塞进别家的组里）。
 * 认得的写法：资料库里出现过的发卡行的键、名字、短名、别的写法（aka），和发卡行的键本身
 * @param {string} text
 */
function matchIssuer(text) {
  const words = flat(text).split(' ').filter(Boolean);
  if (!words.length) return '';
  /** @type {Map<string, string>} 去掉空格的写法 → 键 */
  const forms = new Map();
  for (const k of new Set(allProducts().map(p => p.issuer))) {
    const iss = issuer(k);
    // 别的常见写法（aka）也认：Notion 里写「Goldman Sachs」的就是 Apple 那一家（不然它会挡住资料库的发卡行，见 issuerFollows）
    for (const f of [k, iss && iss.name, iss && iss.short, ...((iss && iss.aka) || [])]) {
      const c = f ? flat(f).replace(/ /g, '') : '';
      if (c && !forms.has(c)) forms.set(c, k);
    }
  }
  // 从左往右找第一个对得上的：「Chase / Amazon」是 chase
  for (let i = 0; i < words.length; i++) {
    let run = '';
    for (let j = i; j < words.length; j++) {
      run += words[j];
      const k = forms.get(run) || (issuer(run) ? run : '');
      if (k) return k;
    }
  }
  return '';
}
/**
 * 分组用的发卡行键：连着资料库的 → 资料库的发卡行键（amex、chase……）；自己写的字认得出是哪家 → 那家的键（和资料库的卡分在一组）；
 * 认不出 → normName（大小写、全角半角、简繁不同的写法分在一组）；什么都没写 → ''
 * @param {Card | null | undefined} card
 */
export function issuerKeyOf(card) {
  if (!card) return '';
  const p = product(card.product);
  if (p) return p.issuer;
  const text = str(card.issuer).trim();
  return text ? matchIssuer(text) || normName(text) : '';
}

/**
 * 年费（美元）：自己写的（AU 卡、关掉的卡一般写实际的数）→ 资料库的 → null（不知道）。
 * 关掉的卡跟着资料库时按关卡那天的年费（资料库记着以前的年费 fees）：资料库以后涨价，关掉的卡的年费不跟着变
 * @param {Card | null | undefined} card @returns {number | null}
 */
export function cardFee(card) {
  if (!card) return null;
  if (typeof card.fee === 'number' && Number.isFinite(card.fee)) return card.fee;
  // AU 副卡的年费空着当 0：资料库的年费是主卡的（大多数 AU 卡不收钱，收的话自己填），不然年费合计、「年费要扣」会算上主卡的年费
  if (card.au) return 0;
  return productFee(product(card.product), card.status === 'closed' && isDay(card.closeDate) ? card.closeDate : '');
}
/** 是不是商业卡：自己写的 → 资料库的 kind → 否（资料库里没有的当个人卡） @param {Card | null | undefined} card */
export function isBusiness(card) {
  if (!card) return false;
  if (card.business === true || card.business === false) return card.business;
  const p = product(card.product);
  return !!p && p.kind === 'business';
}
/**
 * 年费是哪来的：'mine' 自己写的（包括 0）；'catalog' 跟着资料库（资料库改了跟着变）；'au' AU 副卡空着当 0；'unknown' 不知道
 * @param {Card | null | undefined} card @returns {'mine' | 'catalog' | 'au' | 'unknown'}
 */
export function feeSource(card) {
  if (!card) return 'unknown';
  if (typeof card.fee === 'number' && Number.isFinite(card.fee)) return 'mine';
  if (card.au) return 'au';
  const p = product(card.product);
  return p && typeof p.fee === 'number' ? 'catalog' : 'unknown';
}
/**
 * 计不计入 5/24：自己定了的（count524）按自己的；不然个人卡、AU 卡计入；商业卡不计入，除非资料库写着 report524（会上个人信用报告的商业卡）
 * @param {Card} card
 */
export function counts524(card) {
  if (card.count524 === true || card.count524 === false) return card.count524;
  if (!isBusiness(card)) return true;
  const p = product(card.product);
  return !!(p && p.report524);
}

// ---------- 卡面 ----------
const GRAY = /** @type {const} */ (['#8e8e93', '#5c5c61']);
/** '#rgb' / '#rrggbb' → [r, g, b]（0–255）；认不出 → null @param {unknown} hex @returns {number[] | null} */
function rgb(hex) {
  const m = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(str(hex).trim());
  if (!m) return null;
  const h = m[1].length === 3 ? [...m[1]].map(c => c + c).join('') : m[1];
  return [0, 2, 4].map(i => parseInt(h.slice(i, i + 2), 16));
}
/** 往黑里混一点：发卡行只有一个颜色，卡面渐变的另一头用它 @param {string} hex */
function shade(hex) {
  const c = rgb(hex);
  return c ? '#' + c.map(v => Math.round(v * 0.65).toString(16).padStart(2, '0')).join('') : GRAY[1];
}
/**
 * 卡面渐变的两个颜色：资料库这张卡的 → 发卡行的颜色（另一头深一点）→ 灰。只是近似色，不用发卡行的图片、标志
 * @param {Card | null | undefined} card @returns {[string, string]}
 */
export function cardFace(card) {
  const p = card ? product(card.product) : null;
  if (p && Array.isArray(p.face) && rgb(p.face[0]) && rgb(p.face[1])) return [p.face[0], p.face[1]];
  const iss = issuer(issuerKeyOf(card));
  if (iss && rgb(iss.color)) return [iss.color, shade(iss.color)];
  return [GRAY[0], GRAY[1]];
}
/** WCAG 的相对亮度（0 黑 – 1 白） @param {number[]} c */
function luminance(c) {
  const f = (/** @type {number} */ v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
  return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2]);
}
/**
 * 卡面上用浅字（'light'）还是深字（'dark'）。字压在整个渐变上，要两头都看得清：白字看最亮的那头、黑字看最暗的那头，
 * 取对比度大的（金卡、Costco 那种浅色卡是深字，深蓝、黑卡是浅字）。颜色认不出 → 'light'
 * @param {readonly string[] | null | undefined} colors @returns {'light' | 'dark'}
 */
export function faceInk(colors) {
  const ls = (Array.isArray(colors) ? colors : []).map(rgb).filter(c => c !== null).map(c => luminance(/** @type {number[]} */ (c)));
  if (!ls.length) return 'light';
  const white = 1.05 / (Math.max(...ls) + 0.05), black = (Math.min(...ls) + 0.05) / 0.05;
  return black > white ? 'dark' : 'light';
}
/** 尾号显示：数字开头的前面加「…」（1357 → …1357，31000 · *0909 → …31000 · *0909）；别的写法原样 @param {unknown} ending */
export function endingText(ending) {
  const s = str(ending).trim();
  return /^\d/.test(s) ? '…' + s : s;
}

// ---------- Chase 5/24（和 Notion 里的公式一样） ----------
/**
 * @typedef {{ kind: 'business' | 'au' | 'in' | 'out' | 'unknown', drop: string, months: number | null }} Status524
 * kind：business 商业卡（不计入）；au AU 副卡、还没出坑（系统计入，申卡时可以打 Recon 人工剔除）；in 计入、还没出坑；
 * out 已出（AU 卡过了 24 个月也是；没填开卡日期、但关卡已经超过 24 个月的也是：开卡不会晚于关卡，drop 是 ''）；unknown 没填开卡日期。
 * drop 出坑日（开卡 + 24 个月；business、unknown、按关卡日期推出来的 out 是 ''）；
 * months 今天到出坑日的整月数（in、au 才有：不满一个月的不算，2026-12-03 到 2028-07-28 是 19；别的是 null）
 */
/**
 * 一张卡的 5/24。关掉的卡照样算：5/24 数的是 24 个月内新开的户头，不管关没关。今天就是出坑日 → 已出
 * @param {Card} card @param {string} day @returns {Status524}
 */
export function status524(card, day) {
  if (!counts524(card)) return { kind: 'business', drop: '', months: null };
  if (!isDay(day)) return { kind: 'unknown', drop: '', months: null };
  if (!isDay(card.openDate)) {
    return isDay(card.closeDate) && dayNum(addMonths(card.closeDate, 24)) <= dayNum(day) ? { kind: 'out', drop: '', months: null } : { kind: 'unknown', drop: '', months: null };
  }
  const drop = addMonths(card.openDate, 24);
  if (dayNum(day) >= dayNum(drop)) return { kind: 'out', drop, months: null };
  return { kind: card.au ? 'au' : 'in', drop, months: wholeMonths(day, drop) };
}
/**
 * 5/24 一共几张：count 计入、还没出坑的（不算 AU），countAU 算上 AU；rows 这些卡按出坑日排（早的在前）；
 * under5 哪天起不算 AU 的少于 5 张（就是第 count − 4 张出坑的那天；已经少于 5 张 → null）。删掉的卡不算。
 * unknown / unknownAU：该计入 5/24、但缺开卡日期的个人卡 / AU 卡有几张：count 只是已知的，不能把它们当成 0，也不能认定都计入；
 * 有 unknown 时 under5（哪天起少于 5 张）也只是按已知的卡算的，页面上不下结论
 * @param {State} state @param {string} day
 * @returns {{ count: number, countAU: number, rows: { card: Card, drop: string, au: boolean }[], under5: string | null, unknown: number, unknownAU: number }}
 */
export function summary524(state, day) {
  /** @type {{ card: Card, drop: string, au: boolean }[]} */
  const rows = [];
  let unknown = 0, unknownAU = 0;
  for (const card of liveCards(state)) {
    const s = status524(card, day);
    if (s.kind === 'in' || s.kind === 'au') rows.push({ card, drop: s.drop, au: s.kind === 'au' });
    else if (s.kind === 'unknown') { if (card.au) unknownAU++; else unknown++; }
  }
  rows.sort((a, b) => cmpDay(a.drop, b.drop) || collator.compare(cardName(a.card), cardName(b.card)) || byId(a.card, b.card));
  const mine = rows.filter(r => !r.au);
  return { count: mine.length, countAU: rows.length, rows, under5: mine.length >= 5 ? mine[mine.length - 5].drop : null, unknown, unknownAU };
}

// ---------- 年费日期 ----------
/** 卡年从哪天开始：自己写的周年日 → 开卡日期的月日 → ''（和 periods.js 的 anchorOf 一样） @param {Card} card */
const anchor = card => card.anniv || monthDayOf(card.openDate);
/**
 * 下一次大概扣年费的日子（一般是那个月的账单）：在用、年费 > 0 的卡的下一个周年日；不扣（关了、没有年费、不知道周年日）→ null。
 * 今天就是周年日 → 今天（年费就在这几天的账单上，这时候提醒才有用；按「晚于今天的下一个」会在扣的那天跳到明年，概览里就看不到了）。
 * 开卡当天（和开卡日期以前）不算：第一年的年费在第一期账单上已经扣了，下一次是满一年的那天
 * @param {Card} card @param {string} day @returns {string | null}
 */
export function nextFee(card, day) {
  const fee = cardFee(card);
  if (!isOpen(card) || fee == null || !(fee > 0) || !isDay(day)) return null;
  const mmdd = anchor(card);
  if (!mmdd) return null;
  const from = isDay(card.openDate) && dayNum(day) <= dayNum(card.openDate) ? addDays(card.openDate, 1) : day;
  let next = anniversaryAfter(mmdd, addDays(from, -1));
  // 自己改了周年日（anniv）、又落在开卡后一年以内时：第一年的年费开卡时就扣过了（或者第一年免），下一次至少要到开卡满 11 个月以后，
  // 不然刚开的卡几天后就提醒「要扣年费」
  if (next && isDay(card.openDate)) {
    const earliest = addMonths(card.openDate, 11);
    while (next && dayNum(next) < dayNum(earliest)) next = addYears(next, 1);
  }
  return next || null;
}
/**
 * 扣年费的日子算不出来时缺的是什么（卡片页写「待补」用）：在用、有年费的卡既没有开卡日期、也没写卡年从哪天开始 → 'anchor'；
 * 别的（算得出、不扣年费、关了、年费不知道）→ ''
 * @param {Card} card
 */
export function feeDateGap(card) {
  const fee = cardFee(card);
  return isOpen(card) && fee != null && fee > 0 && !anchor(card) ? 'anchor' : '';
}

// ---------- 开卡奖励、开户奖励的期限 ----------
/**
 * 达标截止：写明的（by）→ 开卡 / 开户日期 + 几天（addDays）或几个月（addMonths：月底对齐）→ 不知道。90 天和 3 个月算出来不一样，各算各的。
 * basis 是 'unclear'（条件里写的是从批准、激活、账单日起算）时不估：开卡日期不一定是那天，估错了比不写更糟，要自己填明确的截止日。
 * kind：'set' 写明的；'est' 估算的；'ask' 算不出、要补（need 说缺什么）；'' 没有期限。
 * need（kind 'ask' 时）：'openDate' 缺开卡 / 开户日期（补上就能估）；'date' 起算日不是开卡 / 开户日，要自己填截止日；别的是 ''。
 * late：'ask' 时最晚也该过了的那天（开卡日期 + 期限 + 60 天：批准、激活、首期账单都不会比开卡晚两个月以上），过了它就当期限已经过了
 * （几年前开的卡不会一直「进行中、请填截止日」）；别的是 ''
 * @param {{ by?: string, months?: number | null, days?: number | null, basis?: string }} b @param {string} openDate
 * @returns {{ by: string, kind: 'set' | 'est' | 'ask' | '', late: string, need: 'openDate' | 'date' | '' }}
 */
export function deadlineOf(b, openDate) {
  if (isDay(b.by)) return { by: /** @type {string} */ (b.by), kind: 'set', late: '', need: '' };
  const days = b.days != null && b.days > 0 ? b.days : null, months = days == null && b.months != null && b.months > 0 ? b.months : null;
  if (days == null && months == null) return { by: '', kind: '', late: '', need: '' };
  const est = isDay(openDate) ? (days != null ? addDays(openDate, days) : addMonths(openDate, /** @type {number} */ (months))) : '';
  if (b.basis === 'unclear') return { by: '', kind: 'ask', late: est ? addDays(est, 60) : '', need: 'date' };
  if (!est) return { by: '', kind: 'ask', late: '', need: 'openDate' };
  return { by: est, kind: 'est', late: '', need: '' };
}

/**
 * offer 附带的、持续一段时间的权益（开卡奖励、开户奖励都用）到哪天：写明的 until；不然开卡 / 开户日期 + months / days（和达标截止一样算，那一天也算）。
 * 按自己的开卡 / 开户日期算，新客 offer、资料库变了都不改。→ [{ key, name, months, days, end, kind, left }]：
 * kind 'set' 写明的、'est' 按日期算的、'' 算不出来（没写开卡日期、也没写期限）；left 今天到 end 还有几天（过了是负数；不知道 → null）
 * @param {{ perks?: import('./store.js').OfferPerk[] }} b @param {string} openDate @param {string} day
 */
export function perkInfo(b, openDate, day) {
  return (Array.isArray(b && b.perks) ? b.perks : []).map(p => {
    const n = p.days || p.months;
    const end = isDay(p.until) ? p.until : isDay(openDate) && n ? (p.days ? addDays(openDate, p.days) : addMonths(openDate, /** @type {number} */ (p.months))) : '';
    const kind = /** @type {'set' | 'est' | ''} */ (isDay(p.until) ? 'set' : end ? 'est' : '');
    return { key: p.key, name: str(p.name).trim(), months: p.months, days: p.days, end, kind, left: end && isDay(day) ? diffDays(day, end) : null };
  });
}
/**
 * 条款写的持有要求（开卡 / 开户后多久以内关掉会追回奖励）：开卡 / 开户日期 + holdMonths / holdDays → { date, months, days, note, left }；
 * 什么都没写 → null。和账户自己设的持有期限（safeDays）分开：这是条款的，那是自己的规矩
 * @param {{ holdMonths?: number | null, holdDays?: number | null, holdNote?: string }} b @param {string} openDate @param {string} day
 */
export function holdInfo(b, openDate, day) {
  const days = b && b.holdDays ? b.holdDays : null, months = days == null && b && b.holdMonths ? b.holdMonths : null;
  const note = str(b && b.holdNote).trim();
  if (days == null && months == null && !note) return null;
  const date = isDay(openDate) && (days || months) ? (days ? addDays(openDate, days) : addMonths(openDate, /** @type {number} */ (months))) : '';
  return { date, months, days, note, left: date && isDay(day) ? diffDays(day, date) : null };
}

// ---------- 开卡奖励 ----------
/**
 * @typedef {{ state: 'none' | 'active' | 'done' | 'missed' | 'unknown', offer: string, req: string, spend: number | null, months: number | null, days: number | null,
 *   by: string, byKind: 'set' | 'est' | 'ask' | '', need: 'openDate' | 'date' | '', spent: number | null, left: number | null, pct: number | null, daysLeft: number | null,
 *   paid: import('./store.js').Paid, got: string, check: boolean, qualified: boolean, explicit: boolean }} SubInfo
 * state：none 没有开卡奖励；done 到账了；active 进行中（还没到截止，截止那天也算；明确选了未达标 / 已达标；或者没有截止、明确还没到账）；
 * missed 过了截止、明确还没达标或还没到账（提醒看一下）；unknown 到账没有不知道（过了截止、或者没有期限，又没记进度：待确认，不当成到账，也不当成没到）。
 * qualified：明确记了已达标、等到账（state 是 active，过了截止也不算 missed）。
 * 进度以编辑页明确选的为准（sub 里有 met 这个键），不按卡的状态猜：选了「待确认」的就是待确认（截止日没到也是，不按「还差多少」催）；
 * 以前的记录（没有 met）照旧：「刚开卡消费中」的卡、没有期限的也算进行中。explicit：明确选过进度
 * by / byKind / need 见 deadlineOf；left 还差多少（不小于 0；不知道要花多少 → null；到账了是 0）；
 * pct 已花的百分比（0–100，往下取整：差一点没到不显示成 100；到账了是 100）；daysLeft 今天到截止还有几天（过了是负数；没有截止 → null）；
 * check 到账那一项是旧版推断出来的、要复核
 */
/**
 * 开卡奖励的样子（卡片页、概览、列表里「还差多少」）。offer 和 spend 都没写、也没标到账 → none
 * @param {Card} card @param {string} day @returns {SubInfo}
 */
export function subInfo(card, day) {
  const s = normalizeSub(card && card.sub);
  const dl = deadlineOf(s, card && card.openDate);
  const has = !!s.offer.trim() || s.spend != null;
  const past = isDay(day) && ((!!dl.by && dayNum(day) > dayNum(dl.by)) || (!!dl.late && dayNum(day) > dayNum(dl.late)));
  const explicit = 'met' in s;
  const qualified = has && s.paid !== 'yes' && s.met === 'yes';
  /** @type {SubInfo['state']} */
  let state;
  if (s.paid === 'yes') state = 'done';
  else if (!has) state = 'none';
  else if (qualified) state = 'active';
  else if (past) state = s.paid === 'no' || s.met === 'no' ? 'missed' : 'unknown';
  else if (s.met === 'no' || s.paid === 'no') state = 'active';
  else if (explicit) state = 'unknown';
  // 以前的记录、没记进度、又没有期限：待确认。要自己填截止、又不知道开卡日期（算不出最晚哪天）的也一样：不然一张没写开卡日期的老卡会一直「截止日待填」。
  // 以前的记录照旧看卡是不是「刚开卡消费中」
  else if (!dl.by && (dl.kind !== 'ask' || !dl.late) && !(card && card.status === 'spending')) state = 'unknown';
  else state = 'active';
  const done = state === 'done';
  const spent = s.spent || 0;
  const left = s.spend == null ? null : done ? 0 : Math.max(0, round2(s.spend - spent));
  const pct = s.spend == null ? null : done || !(s.spend > 0) ? 100 : Math.min(100, Math.floor((spent / s.spend) * 100));
  const daysLeft = dl.by && isDay(day) ? diffDays(day, dl.by) : null;
  return { state, offer: s.offer, req: s.req, spend: s.spend, months: s.months, days: s.days, by: dl.by, byKind: dl.kind, need: dl.need, spent: s.spent, left, pct, daysLeft,
    paid: s.paid, got: s.got, check: Array.isArray(card && card.check) && card.check.includes('paid'), qualified, explicit };
}

// ---------- 奖励进度（开卡奖励、开户奖励的编辑页、账户页共用） ----------
export const BONUS_STAGES = /** @type {const} */ (['unknown', 'unmet', 'qualified', 'received']);
/** @typedef {typeof BONUS_STAGES[number]} BonusStage */
/**
 * 记录上的达标、到账 → 进度：旧版推断的到账、没记达标没有的「还没到账」都是待确认（不能据此猜成未达标）
 * @param {{ paid?: string, met?: string }} b @param {string[]} [check] @returns {BonusStage}
 */
export function stageOf(b, check = []) {
  if ((check || []).includes('paid')) return 'unknown';
  return b.paid === 'yes' ? 'received' : b.met === 'yes' ? 'qualified' : b.met === 'no' ? 'unmet' : 'unknown';
}
/** 进度 → 记录上的达标、到账：改回上一步时清掉后一步 @param {string} stage */
export function bonusProgress(stage) {
  return { met: /** @type {import('./store.js').Paid} */ (stage === 'received' || stage === 'qualified' ? 'yes' : stage === 'unmet' ? 'no' : ''),
    paid: /** @type {import('./store.js').Paid} */ (stage === 'received' ? 'yes' : stage === 'qualified' || stage === 'unmet' ? 'no' : '') };
}
/**
 * 新写的奖励要明确选进度：原来没有奖励（had false）、现在写了（has true）、进度还没选（stage 不是四种之一）→ true（编辑页报错，不替人选）。
 * 已经有的奖励（包括以前导入的）照原来的进度，不要求重选
 * @param {{ had: boolean, has: boolean, stage: string }} o
 */
export function stageRequired({ had, has, stage }) {
  return !had && has && !BONUS_STAGES.includes(/** @type {any} */ (stage));
}
/** 一张卡的开卡奖励现在的进度（编辑页用） @param {Card} card @returns {BonusStage} */
export const subStage = card => stageOf(normalizeSub(card && card.sub), card && card.check);
/** 有没有开卡奖励的记录（编辑页判断是不是新写的奖励用）：奖励、要消费多少、要求写了一样，记了达标没有、到账没有，都算有 @param {Card | null | undefined} card */
export const hasSub = card => { const s = normalizeSub(card && card.sub); return !!s.offer.trim() || s.spend != null || !!s.req.trim() || s.met === 'yes' || s.met === 'no' || s.paid !== ''; };

// ---------- 列表 ----------
/** 日期新的在前，没填的在最后 @param {string} a @param {string} b */
function newestFirst(a, b) {
  const x = isDay(a), y = isDay(b);
  if (x !== y) return x ? -1 : 1;
  return x ? dayNum(b) - dayNum(a) : 0;
}
/** 开卡早的在前（没填日期的在最后），再按名字 @param {Card} a @param {Card} b */
const oldestOpened = (a, b) => cmpDay(a.openDate, b.openDate) || collator.compare(cardName(a), cardName(b)) || byId(a, b);
/** 开卡新的在前 @param {Card} a @param {Card} b */
const newestOpened = (a, b) => newestFirst(a.openDate, b.openDate) || collator.compare(cardName(a), cardName(b)) || byId(a, b);
/** 关得晚的在前；没写关卡日期的按开卡日期 @param {Card} a @param {Card} b */
const newestClosed = (a, b) => newestFirst(a.closeDate, b.closeDate) || newestOpened(a, b);

/**
 * @typedef {{ key: string, title: string, cards: Card[] }} CardSection
 * 一组：按发卡行时 key 是 issuerKeyOf、title 是发卡行的名字（资料库的发卡行用资料库的名字，自己写的用第一张卡上写的；没写发卡行的 key、title 都是 ''，排在最后）；
 * 按开卡时间时只有一组（key 'opened'，title ''）
 */
/**
 * 信用卡列表：open 在用的卡分组（group 'issuer'：发卡行按名字排，组里开卡早的在前；'opened'：一组，新开的在前），
 * closed 已关的卡（关得晚的在前），收在最下面。删掉的不列
 * @param {State} state @param {{ group?: 'issuer' | 'opened' | string }} [opts]
 * @returns {{ open: CardSection[], closed: Card[] }}
 */
export function cardSections(state, { group = 'issuer' } = {}) {
  const all = liveCards(state);
  const open = all.filter(isOpen), closed = all.filter(c => !isOpen(c)).sort(newestClosed);
  if (group === 'opened') return { open: open.length ? [{ key: 'opened', title: '', cards: open.sort(newestOpened) }] : [], closed };
  /** @type {Map<string, Card[]>} */
  const groups = new Map();
  for (const c of open.sort(oldestOpened)) {
    const k = issuerKeyOf(c);
    if (!groups.has(k)) groups.set(k, []);
    /** @type {Card[]} */ (groups.get(k)).push(c);
  }
  const sections = [...groups].map(([key, cards]) => {
    const iss = key ? issuer(key) : null;
    return { key, title: key ? (iss ? iss.name : cardIssuer(cards[0]) || key) : '', cards };
  });
  sections.sort((a, b) => (!a.key !== !b.key ? (a.key ? -1 : 1) : collator.compare(a.title, b.title) || (a.key < b.key ? -1 : a.key > b.key ? 1 : 0)));
  return { open: sections, closed };
}

/**
 * 列表最上面那一句、概览的数：open 在用几张，fees 在用的卡里知道年费的合计，feeUnknown 年费不知道的几张（资料库没确认现行年费、自己也没写的：
 * 不当成 0，页面另说一句），s524 见 summary524
 * @param {State} state @param {string} day
 */
export function cardTotals(state, day) {
  const open = openCards(state);
  const fees = open.map(cardFee);
  return { open: open.length, fees: round2(fees.reduce((n, f) => n + (f || 0), 0)), feeUnknown: fees.filter(f => f == null).length, s524: summary524(state, day) };
}

// ---------- 编辑页交来的字（账户的编辑页也用） ----------
/** 空的（null、undefined、全是空格的字） @param {unknown} v */
const blank = v => v == null || (typeof v === 'string' && !v.trim());
/**
 * 金额（字或数）：空的 → null（没写）；不小于 0 的数 → 数（两位小数）；读不出来、负数 → NaN（validate 报错）
 * @param {unknown} v @returns {number | null}
 */
export function moneyIn(v) {
  if (blank(v)) return null;
  const n = typeof v === 'number' ? (Number.isFinite(v) && v >= 0 ? round2(v) : null) : readMoney(v);
  return n == null ? NaN : n;
}
/**
 * 数（月数、天数、百分数；字或数）：空的 → null；读不出来、超出范围、要整数不是整数 → NaN
 * @param {unknown} v @param {{ min?: number, max?: number, int?: boolean }} opts @returns {number | null}
 */
export function numIn(v, opts) {
  if (blank(v)) return null;
  const n = typeof v === 'number' ? v : readNumber(v, opts);
  if (n == null || !Number.isFinite(n)) return NaN;
  if ((opts.min != null && n < opts.min) || (opts.max != null && n > opts.max) || (opts.int && !Number.isInteger(n))) return NaN;
  return n;
}
/** 日期框：空的或合法的 'YYYY-MM-DD' 都行 @param {unknown} v */
export const dayOk = v => blank(v) || isDay(str(v).trim());
/** 周年日 'MM-DD'：空的，或者月日对得上（02-29 也行：闰年那天开的卡） @param {unknown} v */
const annivOk = v => blank(v) || (/^\d{2}-\d{2}$/.test(str(v).trim()) && isDay('2000-' + str(v).trim()));
/**
 * 开始、结束两个日期（开卡和关卡、开户和关户）：不合法 → 'edit.err.date'；结束早于开始 → closeKey（放在结束那一格）
 * @param {Record<string, string>} err @param {unknown} open @param {unknown} close @param {string} closeKey
 */
export function checkDates(err, open, close, closeKey) {
  if (!dayOk(open)) err.openDate = 'edit.err.date';
  if (!dayOk(close)) err.closeDate = 'edit.err.date';
  else if (!err.openDate && !blank(open) && !blank(close) && dayNum(str(close).trim()) < dayNum(str(open).trim())) err.closeDate = closeKey;
}
/**
 * 提醒：写了字没写日期、日期不对 → 'edit.err.remDate'（概览按日期提醒，没有日期就永远不会出现）；全空的一行保存时扔掉，不算错
 * @param {unknown} list @returns {string | null}
 */
export function remindersError(list) {
  for (const r of Array.isArray(list) ? list : []) {
    if (!isObj(r) || (blank(r.text) && blank(r.date))) continue;
    if (!isDay(str(r.date).trim())) return 'edit.err.remDate';
  }
  return null;
}
/**
 * 开卡 / 开户奖励都有的几项（错误键前面是 'sub.' 或 'bonus.'）：持有要求的月数 / 天数（'edit.err.months' / 'edit.err.days'）；
 * 附带的权益（'perks'）：写了期限没写名字 'edit.err.perkName'，月数、天数不对 'edit.err.perkN'，最后一天不是日期 'edit.err.date'；全空的一行保存时扔掉
 * @param {Record<string, string>} err @param {Record<string, any>} b @param {string} pre
 */
export function checkOfferExtra(err, b, pre) {
  if (Number.isNaN(numIn(b.holdMonths, { min: 1, max: 120, int: true }))) err[pre + 'holdMonths'] = 'edit.err.months';
  if (Number.isNaN(numIn(b.holdDays, { min: 1, max: 3650, int: true }))) err[pre + 'holdDays'] = 'edit.err.days';
  for (const p of Array.isArray(b.perks) ? b.perks : []) {
    if (!isObj(p) || perkBlank(p)) continue;
    if (blank(p.name)) { err[pre + 'perks'] = 'edit.err.perkName'; return; }
    if (Number.isNaN(numIn(p.months, { min: 1, max: 120, int: true })) || Number.isNaN(numIn(p.days, { min: 1, max: 3650, int: true }))) { err[pre + 'perks'] = 'edit.err.perkN'; return; }
    if (!dayOk(p.until)) { err[pre + 'perks'] = 'edit.err.date'; return; }
  }
}
/** @param {Record<string, any>} p */
const perkBlank = p => blank(p.name) && blank(p.months) && blank(p.days) && blank(p.until);
/**
 * 开卡 / 开户奖励都有的几项整理成存的样子（已经 validate 过）：依据、持有要求的原话去掉首尾空格；持有要求、权益的期限只留一个（都写了留天数）；
 * 全空的权益扔掉，key 照留（没有、坏了、重了的给 op_ + 随机），原来那一条上不认识的字段照样留着
 * @param {Record<string, any>} b @param {import('./store.js').OfferPerk[]} [prev]
 */
export function cleanOfferExtra(b, prev = []) {
  const holdDays = numIn(b.holdDays, { min: 1, max: 3650, int: true });
  const old = new Map((Array.isArray(prev) ? prev : []).map(p => [p.key, p]));
  const seen = new Set();
  const perks = [];
  for (const p of Array.isArray(b.perks) ? b.perks : []) {
    if (!isObj(p) || perkBlank(p)) continue;
    let key = safeKey(p.key) && !seen.has(p.key) ? p.key : '';
    if (!key) do key = newId('op_'); while (seen.has(key));
    seen.add(key);
    const days = numIn(p.days, { min: 1, max: 3650, int: true });
    perks.push({ ...(old.get(key) || {}), key, name: str(p.name).trim(), months: days != null ? null : numIn(p.months, { min: 1, max: 120, int: true }), days, until: str(p.until).trim() });
  }
  return { ref: str(b.ref).trim(), holdMonths: holdDays != null ? null : numIn(b.holdMonths, { min: 1, max: 120, int: true }), holdDays, holdNote: str(b.holdNote).trim(), perks };
}
/**
 * 编辑页交来的提醒 → 存的样子：全空的扔掉；key 照留（没有、坏了、重了的给一个新的 r_ + 随机）；
 * 原来那一条上不认识的字段（新版加的）照样留着
 * @param {unknown} list @param {Reminder[]} [prev] @returns {Reminder[]}
 */
export function cleanReminders(list, prev = []) {
  const old = new Map((Array.isArray(prev) ? prev : []).map(r => [r.key, r]));
  const seen = new Set();
  /** @type {Reminder[]} */
  const out = [];
  for (const r of Array.isArray(list) ? list : []) {
    if (!isObj(r)) continue;
    const text = str(r.text).trim(), date = str(r.date).trim();
    if (!text && !date) continue;
    let key = safeKey(r.key) && !seen.has(r.key) ? r.key : '';
    if (!key) do key = newId('r_'); while (seen.has(key));
    seen.add(key);
    out.push({ ...(old.get(key) || {}), key, date, text, done: r.done === true });
  }
  return out;
}

// ---------- 新建、改 ----------
/** @returns {Sub} */
const blankSub = () => ({ offer: '', req: '', spend: null, months: null, days: null, basis: '', by: '', spent: null, paid: '', got: '',
  ref: '', holdMonths: null, holdDays: null, holdNote: '', perks: /** @type {import('./store.js').OfferPerk[]} */ ([]) });
/**
 * 新卡的默认值（编辑页「添加信用卡」的起点）：选了资料库的卡就连上它；年费、卡种留空（null）跟着资料库；状态「正常持卡」。
 * 没有 id：saveCard 新建时才给
 * @param {string} [productId]
 */
export function blankCard(productId = '') {
  return {
    product: str(productId).trim(), name: '', issuer: '', bankMode: /** @type {'' | 'catalog' | 'custom'} */ (''), ending: '', status: /** @type {import('./store.js').CardStatus} */ ('active'),
    openDate: '', closeDate: '', fee: /** @type {number | null} */ (null), business: /** @type {boolean | null} */ (null),
    count524: /** @type {boolean | null} */ (null), au: false, auNote: '', anniv: '',
    boost: /** @type {number | null} */ (null), sub: blankSub(), notes: '', hidden: /** @type {string[]} */ ([]),
    extra: /** @type {import('./store.js').ExtraBenefit[]} */ ([]), reminders: /** @type {Reminder[]} */ ([]),
    changes: /** @type {import('./store.js').ProductChange[]} */ ([]), src: null, check: /** @type {string[]} */ ([]), hintsOff: /** @type {string[]} */ ([]),
    opt: /** @type {Record<string, boolean>} */ ({}),
    picks: /** @type {import('./store.js').Pick[]} */ ([]), caps: /** @type {Record<string, import('./store.js').CapUse>} */ ({}),
    goals: /** @type {import('./store.js').GoalUse[]} */ ([]), earn: /** @type {import('./store.js').EarnOwn[]} */ ([]), program: '',
  };
}

/**
 * @typedef {Record<string, any>} CardInput
 * 编辑页交来的：blankCard() 或者一张卡的样子，数字可以是输入框里的字（'$550'、'6'、''）。
 * 认的字段：product name issuer bankMode ending status openDate closeDate fee business count524 au auNote anniv boost notes reminders check，
 * sub 里的 offer req spend months days basis by spent paid got ref holdMonths holdDays holdNote perks；id 有 = 改那张卡，没有 = 新建。
 * change：改了连着的资料库的卡、而且是产品变更（升级 / 降级，同一个账户）时给 { date, note }：记进 changes，开卡日期不动；
 * 不给（改正连错了的卡）就只换 product。check：页面上确认过、要去掉的复核项以外剩下的（不给就按改了什么去掉：改了到账去掉 'paid'……）
 */
/**
 * 检查编辑页交来的卡：{ 字段: 文案键 }，没问题是 {}。字段名照卡的字段，开卡奖励的是 'sub.spend' 这种：
 *   name 'edit.err.name'（名字和资料库的卡至少要有一个）；openDate / closeDate / sub.by / sub.got 'edit.err.date'（日期不对）；
 *   closeDate 'edit.err.closeBefore'（关卡日期早于开卡日期）；fee 'edit.err.fee'（年费不是不小于 0 的数；留空跟着资料库）；
 *   boost 'edit.err.boost'（加成要在 0–1000 之间）；anniv 'edit.err.anniv'（周年日要是「月-日」）；
 *   sub.spend / sub.spent 'edit.err.money'（金额不是不小于 0 的数）；sub.months 'edit.err.months'（1–120 的整数）；
 *   reminders 'edit.err.remDate'（有一条提醒写了字没写日期）
 * @param {CardInput} input @returns {Record<string, string>}
 */
export function validateCard(input) {
  const f = isObj(input) ? input : {};
  /** @type {Record<string, string>} */
  const err = {};
  if (blank(f.name) && blank(f.product)) err.name = 'edit.err.name';
  checkDates(err, f.openDate, f.closeDate, 'edit.err.closeBefore');
  if (Number.isNaN(moneyIn(f.fee))) err.fee = 'edit.err.fee';
  if (Number.isNaN(numIn(f.boost, { min: 0, max: 1000 }))) err.boost = 'edit.err.boost';
  if (!annivOk(f.anniv)) err.anniv = 'edit.err.anniv';
  const s = isObj(f.sub) ? f.sub : {};
  if (Number.isNaN(moneyIn(s.spend))) err['sub.spend'] = 'edit.err.money';
  if (Number.isNaN(numIn(s.months, { min: 1, max: 120, int: true }))) err['sub.months'] = 'edit.err.months';
  if (Number.isNaN(numIn(s.days, { min: 1, max: 3650, int: true }))) err['sub.days'] = 'edit.err.days';
  if (!dayOk(s.by)) err['sub.by'] = 'edit.err.date';
  const ch = isObj(f.change) ? f.change : null;
  if (ch && !isDay(str(ch.date).trim())) err.change = 'edit.err.changeDate';
  if (Number.isNaN(moneyIn(s.spent))) err['sub.spent'] = 'edit.err.money';
  if (!dayOk(s.got)) err['sub.got'] = 'edit.err.date';
  checkOfferExtra(err, s, 'sub.');
  const r = remindersError(f.reminders);
  if (r) err.reminders = r;
  return err;
}

/** 到账：'yes' / 'no' / ''；旧的写法 done: true / false 也认 @param {Record<string, any>} s @returns {import('./store.js').Paid} */
export const paidIn = s => (s.paid === 'yes' || s.paid === 'no' || s.paid === '' ? s.paid : s.done === true ? 'yes' : s.done === false ? 'no' : '');
/**
 * 复核项：页面给了就用页面的（它知道哪几项确认过了）；不然按改了什么去掉——改了到账去掉 'paid'，改了年费去掉 'fee'，换了资料库的卡去掉 'link'
 * @param {unknown} given @param {string[]} prev @param {Record<string, boolean>} changed
 */
export function checksAfter(given, prev, changed) {
  const base = Array.isArray(given) ? given.filter(k => safeKey(k)) : prev;
  return base.filter(k => !changed[k]);
}
/** 编辑页能改的字段，整理成存的样子（已经 validate 过）。名字这类一行的字去掉首尾空格，笔记原样 @param {CardInput} f @param {Card | null} prev */
function cleanCard(f, prev) {
  const s = isObj(f.sub) ? f.sub : {};
  const boost = numIn(f.boost, { min: 0, max: 1000 });
  const days = numIn(s.days, { min: 1, max: 3650, int: true });
  return {
    product: str(f.product).trim(), name: str(f.name).trim(), issuer: str(f.issuer).trim(), ending: str(f.ending).trim(),
    // 发卡行那一格跟不跟资料库：自己写的字留着（申请时记的），不因为跟随就清掉
    bankMode: f.bankMode === 'catalog' || f.bankMode === 'custom' ? f.bankMode : '',
    status: CARD_STATUS.includes(f.status) ? f.status : 'active',
    openDate: str(f.openDate).trim(), closeDate: str(f.closeDate).trim(),
    fee: moneyIn(f.fee), business: f.business === true ? true : f.business === false ? false : null,
    count524: f.count524 === true ? true : f.count524 === false ? false : null, au: f.au === true, auNote: str(f.auNote).trim(),
    anniv: str(f.anniv).trim(), boost: boost ? boost : null,                // 0 就是没有加成
    sub: { offer: str(s.offer).trim(), req: str(s.req).trim(), spend: moneyIn(s.spend),
      // 几天以内、几个月以内只留一个：页面上是一个数 + 单位
      months: days != null ? null : numIn(s.months, { min: 1, max: 120, int: true }), days, basis: s.basis === 'unclear' ? 'unclear' : '',
      by: str(s.by).trim(), spent: moneyIn(s.spent), paid: paidIn(s), got: str(s.got).trim(),
      // 达标没有：编辑页明确选了进度才交 met（'' 是选了「待确认」）；没交、原来也没有的不凭空写一个空值：内容没变的保存不盖新时间
      ...('met' in s && (s.met === 'yes' || s.met === 'no' || s.met === '') ? { met: s.met } : prev && 'met' in prev.sub ? { met: prev.sub.met === 'yes' || prev.sub.met === 'no' ? prev.sub.met : '' } : {}),
      ...cleanOfferExtra(s, prev ? prev.sub.perks : []) },
    notes: str(f.notes),
    reminders: cleanReminders(f.reminders, prev ? prev.reminders : []),
  };
}

/**
 * 保存编辑页的卡：没有 id 就新建（newId('c_')，createdAt 是 now）；有 id 就改那张（createdAt 不变；内容和原来一样不盖新时间）。
 * 只改编辑页管的字段：隐藏的福利（hidden）、自己加的福利（extra）在卡片页上改（benefits.js），这里留原来的
 * （编辑的时候另一台设备隐藏了一项，保存不会把它冲掉；新卡是空的）。原来的卡上、开卡奖励里不认识的字段照样留着。
 * 有错（先用 validateCard 查）、要改的卡不在了（删掉了）→ 什么也不改，返回 null；不然返回存好的卡
 * @param {State} state @param {CardInput} input @param {number} [now] @returns {Card | null}
 */
export function saveCard(state, input, now = Date.now()) {
  if (!isObj(input) || Object.keys(validateCard(input)).length) return null;
  const id = str(input.id);
  const prev = id ? liveCard(state, id) : null;
  if (id && !prev) return null;
  const clean = cleanCard(input, prev);
  if (!prev) return /** @type {Card} */ (writeRecord(state, 'cards', { id: newId('c_'), createdAt: now, ...clean, hidden: [], extra: [], changes: [], check: [], hintsOff: [] }, now));
  // 产品变更（升级 / 降级）：记下换之前是哪张、哪天换的；开卡日期、以前记的福利都不动（core/benefits.js 按日子分给换之前、之后的卡）
  const ch = isObj(input.change) && clean.product !== prev.product ? input.change : null;
  const changes = ch ? [...(prev.changes || []), { key: newId('pc_'), date: str(ch.date).trim(), from: prev.product, fromName: prev.name, note: str(ch.note).trim() }] : prev.changes;
  const check = checksAfter(input.check, prev.check || [], {
    paid: clean.sub.paid !== prev.sub.paid || clean.sub.got !== prev.sub.got, fee: clean.fee !== prev.fee, link: clean.product !== prev.product,
  });
  const sub = { ...prev.sub, ...clean.sub };
  // 说过「无开卡奖励」、现在又写了奖励或者明确选了进度：照现在的算，不再当成没有
  if (sub.none && (subWritten(sub) || 'met' in sub)) delete sub.none;
  return /** @type {Card} */ (writeRecord(state, 'cards', { ...prev, ...clean, sub, changes, check, hintsOff: reqHintsOff(prev, prev.sub.req, clean.sub.req) }, now));
}
/** 开卡奖励里自己写了东西（奖励、要求、消费、截止、依据、附带的权益） @param {any} s */
const subWritten = s => !!(str(s.offer).trim() || str(s.req).trim() || s.spend != null || str(s.by).trim() || str(s.ref).trim() || (Array.isArray(s.perks) && s.perks.length));
/**
 * 「无开卡奖励」：这张卡记的开卡奖励整个清空（奖励、要求、消费、截止、到账、依据、持有要求、附带的权益，连以前导入的条件原文），记一个 none: true——
 * 自己明确说了没有：以后导入 Notion 不再补上（core/notion.js 的 fillsOf），编辑里又写了奖励就去掉。
 * 刚开卡消费中的改成正常持卡（没有奖励就谈不上在消费）；复核项 'paid' 一起去掉。卡不在了 → null
 * @param {State} state @param {string} id @param {number} [now] @returns {Card | null}
 */
export function clearSub(state, id, now = Date.now()) {
  const c = liveCard(state, id);
  if (!c) return null;
  const status = c.status === 'spending' ? 'active' : c.status;
  return /** @type {Card} */ (writeRecord(state, 'cards', { ...c, status, sub: normalizeSub({ none: true, req: '', paid: '' }), check: (c.check || []).filter(k => k !== 'paid') }, now));
}
/**
 * 编辑页里改了「要求」：以前的条件原文里的要求就算复核过了（core/review.js 的 'req' 不再提）；没改的照旧
 * @param {any} prev @param {unknown} before @param {unknown} after
 */
export function reqHintsOff(prev, before, after) {
  const off = Array.isArray(prev.hintsOff) ? prev.hintsOff : [];
  return reqBody(before) !== reqBody(after) && !off.includes('req') ? [...off, 'req'] : off;
}

/**
 * 开卡奖励的「更新已花」：spent 是字或数（空的 = 没记）。卡不在了、数不对 → null（什么也不改）
 * @param {State} state @param {string} id @param {unknown} spent @param {number} [now] @returns {Card | null}
 */
export function setSpent(state, id, spent, now = Date.now()) {
  const c = liveCard(state, id);
  const v = moneyIn(spent);
  if (!c || Number.isNaN(v)) return null;
  return /** @type {Card} */ (writeRecord(state, 'cards', { ...c, sub: { ...c.sub, spent: v } }, now));
}
/**
 * 记下开卡奖励到账没有：'yes' 到账了（到账日期记成 day，原来记过日期的不改；刚开卡消费中的卡顺便改成正常持卡，Notion 里也是拿到奖励就改状态）、
 * 'no' 还没到、'' 不知道（待确认）。不是 'yes' 时到账日期清掉。旧版推断出来、要复核的那一项（check 里的 'paid'）一起去掉：这就是复核过了。
 * 卡不在了 → null
 * @param {State} state @param {string} id @param {import('./store.js').Paid} paid @param {string} day @param {number} [now] @returns {Card | null}
 */
export function setSubPaid(state, id, paid, day, now = Date.now()) {
  const c = liveCard(state, id);
  if (!c || !['yes', 'no', ''].includes(paid)) return null;
  const sub = normalizeSub(c.sub);
  const got = paid === 'yes' ? sub.got || (isDay(day) ? day : '') : '';
  const status = paid === 'yes' && c.status === 'spending' ? 'active' : c.status;
  return /** @type {Card} */ (writeRecord(state, 'cards', { ...c, status, sub: { ...sub, paid, got, ...(paid === 'yes' ? { met: 'yes' } : {}) }, check: (c.check || []).filter(k => k !== 'paid') }, now));
}
/** 「标记为已到账」（今天到账）：setSubPaid 的 'yes'。已经标过的不改原来记的到账日期 @param {State} state @param {string} id @param {string} day @param {number} [now] */
export const markSubDone = (state, id, day, now = Date.now()) => setSubPaid(state, id, 'yes', day, now);
