// @ts-check
// 要人复核的（设置 → 数据 → 需要复核，概览里也有一行）：旧版推断出来的、导入以后没法确定的。这里只列出来、给明确的选择，点了才改，不静默批量改。
//   paidGuess  旧版（v1）把奖励当成到账了，但没有到账日期：多半是 v1 的导入按状态猜的（「正常持卡」「已关卡」不说明到账了）——确认到了 / 没到 / 不知道
//   paid       写了奖励、到账没有不知道（过了期限，或者没有期限的老卡）：和「明确还没到账」分开，不进概览的待办，免得满屏误报
//   fee        v1 的导入把和资料库一样的年费存成了「跟着资料库」：固定成自己的数，或者确认跟着资料库
//   link       v1 连上的资料库的卡，按现在的认卡规则（core/catalog.js：一字不差、只对上一张）对不上：保持、改成不关联，或者在编辑里换一张
//   req        以前导入时存的条件原文里有、「要求」里没有的（原文现在不显示了）：拿不准的不自动补，给一次「补进要求 / 去编辑 / 不用了」
//   hint       笔记里写着、但对应的那一项还没记的：已到账（和日期）、已花多少、截止日、达标后几天到账、以前换过卡（产品变更）。采用或忽略
// 笔记里找到的只是建议：笔记是自己写的字，可能写的是打算、别的卡，不能当成记录直接写进去。规则见 docs/DATA_MODEL.md「需要复核」。
import { liveCards, isOpen, subInfo, setSubPaid, feeSource, cardFee, cardName, cardIssuer, collator, byId, deadlineOf } from './cards.js';
import { liveAccounts, accountName, bonusInfo, setBonusPaid } from './accounts.js';
import { namesProduct, product } from './catalog.js';
import { parseDate } from './notion.js';
import { writeRecord, normalizeSub, normalizeAccBonus } from './store.js';
import { isDay } from './days.js';
import { own, str, flat, reqBody, subReqFromTerms, bonusReqFromTerms } from './util.js';

/** @typedef {import('./store.js').State} State */
/** @typedef {import('./store.js').Card} Card */
/** @typedef {import('./store.js').Account} Account */
/**
 * 笔记里找到的一条建议：id 是「哪一项:值」（点了忽略记进 hintsOff）；text 是笔记里那一句（原样，页面上引出来给人看）
 * @typedef {{ id: string, field: 'paid' | 'spent' | 'by' | 'payDays' | 'change', value: any, got?: string, text: string }} Hint
 */
/**
 * @typedef {{ kind: 'paidGuess' | 'paid' | 'fee' | 'link' | 'req' | 'hint', col: 'cards' | 'accounts', id: string, name: string, open: boolean,
 *   hint?: Hint, fee?: number | null, req?: string }} ReviewItem
 * open：卡、账户还在用（概览只数这些；关了的在复核页里另放一组）；fee：资料库现在的年费（fee 那一项）；req：原文里的要求（req 那一项，原样给人看）
 */

// ---------- 以前的条件原文里的要求 ----------
/**
 * 以前导入时存的条件原文（terms，不再显示）里有、「要求」里没有的，要不要问一次（core/util.js 的 subReqFromTerms / bonusReqFromTerms）：
 *   卡：原文拿得准的（「奖励 (要求: …)」）读的时候已经补进 req 了（store.js 的 normalizeSub），不问；拿不准的、req 是空的而原文里有要求的问。
 *       补了以后自己改过「要求」的（不空、和原文不一样）不问：那是自己写的
 *   账户：原文里的要求和现在的 req（连以前导入时「要求：…」的写法）都对不上（自己改过其中一个）
 * 点过「不用了」、在编辑页改过「要求」（hintsOff 里有 'req'）的不再问。→ 原文里的要求；不用问 → ''
 * @param {'cards' | 'accounts'} col @param {Card | Account | null | undefined} rec
 */
export function legacyReqOf(col, rec) {
  if (!rec || (Array.isArray(rec.hintsOff) && rec.hintsOff.includes('req'))) return '';
  if (col === 'cards') {
    const s = normalizeSub(/** @type {Card} */ (rec).sub);
    const lr = subReqFromTerms(s.offer, s.terms);
    const cur = flat(reqBody(s.req));
    if (!lr.req || cur === flat(lr.req)) return '';
    return lr.sure && cur ? '' : lr.req;
  }
  const b = normalizeAccBonus(/** @type {Account} */ (rec).bonus);
  const lr = bonusReqFromTerms(b.terms);
  if (!lr.req) return '';
  const cur = flat(b.req);
  return cur === lr.old || cur === lr.req || flat(reqBody(b.req)) === lr.req ? '' : lr.req;
}

// ---------- 笔记里的建议 ----------
/** 一句一句：换行、句号、分号分开（英文的句号后面要有空格，免得把 $1,500.00 拆开） @param {string} s */
const sentences = s => s.split(/\n|[。；;！!]|\.\s+/).map(x => x.trim()).filter(Boolean);
const DATE_IN = /(\d{4}[-/.]\d{1,2}[-/.]\d{1,2}|\d{1,2}\/\d{1,2}\/\d{4})/;
/** 一句里的第一个有年份的日期 → 'YYYY-MM-DD'；没有 → '' @param {string} s */
const dateIn = s => { const m = DATE_IN.exec(s); return m ? parseDate(m[1]) : ''; };
// 已经到了：中文要有「已」（「达标后 60 天内发钱」是以后的事）；英文的过去式。前面有「没、未、还没、not」的不算
const GOT = /已(?:经|經)?[^。；;\n]{0,24}?(?:到账|到帳|入账|入帳|发放|發放|到手|拿到)|\b(?:received|posted|credited|paid out)\b/i;
const NOT = /未|没|沒|尚未|还没|還沒|not\b|n't\b|pending|等待|待入/i;
const SPENT = /已(?:经|經)?消[费費]满?\s*\$?\s?(\d[\d,]*(?:\.\d+)?)\s*(k)?|\bspent\s+\$?\s?(\d[\d,]*(?:\.\d+)?)\s*(k)?/i;
const BY = /(?:需在|须在|要在|必须在|截止(?:到|至|日期)?[:：]?)\s*(\d{4}[-/.]\d{1,2}[-/.]\d{1,2}|\d{1,2}\/\d{1,2}\/\d{4})\s*(?:前|以前|之前)?|\b(?:by|before|deadline:?)\s+(\d{4}-\d{1,2}-\d{1,2}|\d{1,2}\/\d{1,2}\/\d{4})/i;
const PAY_DAYS = /达标后\s*(\d+)\s*天内?\s*(?:发钱|发放|到账|入账|發放|到帳|入帳|发|給|给)|\bpaid (?:out )?within\s+(\d+)\s+days\b/i;
// 以前换过卡：只认说的是过去的事（「originally」「converted to」「已升级」），「打算升级」「可以升级」是计划，不算
const CHANGED = /\b(?:originally|converted (?:to|from)|product[- ]chang(?:ed|e from)|upgraded (?:to|from|on)|downgraded (?:to|from|on))\b|原来是|原來是|已(?:经|經)?(?:升级|升級|降级|降級|转成|轉成|换成|換成)/i;
/** 钱数（$6,000、6k）→ 数 @param {string | undefined} n @param {string | undefined} k */
const money = (n, k) => (n ? Math.round(Number(n.replace(/,/g, '')) * (k ? 1000 : 1) * 100) / 100 : NaN);

/**
 * 笔记里写着、钱夹里还没记的：
 *   paid     「已于 08/14/2026 到账」「奖励已入账」→ 已到账（有日期的连日期；已经记了到账、日期也一样的不提）；旧版推断的已到账，笔记里写着到了也提（采用 = 复核过了）
 *   spent    「已消费满 $5,000」→ 已花（只有写了要消费多少的开卡奖励；和记的一样不提）
 *   by       「需在 2027-01-27 前消费满 $3,000」→ 截止日（和记的一样不提）
 *   payDays  账户「达标后 45 天内发钱」→ 达标后几天内到账
 *   change   卡「Originally …, converted to … on 06/2015」→ 以前换过卡（没记过产品变更的才提；只是提醒，在编辑里自己记）
 * 点过忽略的（hintsOff 里有这个 id）不再提
 * @param {'cards' | 'accounts'} col @param {Card | Account} rec @returns {Hint[]}
 */
export function noteHints(col, rec) {
  const notes = str(rec && rec.notes);
  if (!notes.trim()) return [];
  const card = col === 'cards';
  const b = card ? normalizeSub(/** @type {Card} */ (rec).sub) : normalizeAccBonus(/** @type {Account} */ (rec).bonus);
  const has = card ? !!(/** @type {any} */ (b).offer.trim() || /** @type {any} */ (b).spend != null) : /** @type {any} */ (b).amount != null || str(/** @type {any} */ (b).req).trim() !== '';
  const off = new Set(Array.isArray(rec.hintsOff) ? rec.hintsOff : []);
  const guessed = Array.isArray(rec.check) && rec.check.includes('paid');
  /** @type {Hint[]} */
  const out = [];
  /** @param {Hint} h */
  const push = h => { if (!off.has(h.id) && !out.some(x => x.id === h.id)) out.push(h); };
  for (const text of sentences(notes)) {
    if (has && GOT.test(text) && !NOT.test(text.slice(0, (GOT.exec(text) || { index: 0 }).index + 4))) {
      const got = dateIn(text);
      const need = b.paid !== 'yes' || guessed || (!!got && b.got !== got);
      if (need) push({ id: 'paid:' + (got || 'yes'), field: 'paid', value: 'yes', got, text });
    }
    let m;
    if (card && /** @type {any} */ (b).spend != null && (m = SPENT.exec(text))) {
      const v = money(m[1] || m[3], m[2] || m[4]);
      if (Number.isFinite(v) && /** @type {any} */ (b).spent !== v) push({ id: 'spent:' + v, field: 'spent', value: v, text });
    }
    if (has && (m = BY.exec(text))) {
      const d = parseDate(m[1] || m[2]);
      // 和按开卡日期估出来的一样就不提（「需在 2027-01-23 前」正是开卡 + 3 个月）
      if (isDay(d) && b.by !== d && deadlineOf(b, str(rec.openDate)).by !== d) push({ id: 'by:' + d, field: 'by', value: d, text });
    }
    if (!card && has && (m = PAY_DAYS.exec(text))) {
      const v = +(m[1] || m[2]);
      if (v > 0 && /** @type {any} */ (b).payDays !== v) push({ id: 'payDays:' + v, field: 'payDays', value: v, text });
    }
    if (card && CHANGED.test(text) && !(/** @type {Card} */ (rec).changes || []).length) push({ id: 'change', field: 'change', value: null, text });
  }
  return out;
}

// ---------- 列出来 ----------
/** @param {Card} c */
const cardLabel = c => cardName(c) || cardIssuer(c);
/** @param {Account} a */
const accLabel = a => accountName(a) || str(a.bank).trim();

/**
 * 要复核的（删掉的卡、账户不列）：先按种类（paidGuess、paid、fee、link、req、hint），同一种里在用的在前、再按名字。
 * day 是今天（到账没有要看过没过期限）
 * @param {State} state @param {string} day @returns {ReviewItem[]}
 */
export function reviewItems(state, day) {
  /** @type {ReviewItem[]} */
  const out = [];
  for (const c of liveCards(state)) {
    const base = { col: /** @type {'cards'} */ ('cards'), id: c.id, name: cardLabel(c), open: isOpen(c) };
    const s = subInfo(c, day);
    const check = Array.isArray(c.check) ? c.check : [];
    if (s.check && s.paid === 'yes') out.push({ kind: 'paidGuess', ...base });
    else if (s.state === 'unknown') out.push({ kind: 'paid', ...base });
    if (check.includes('fee') && feeSource(c) === 'catalog') out.push({ kind: 'fee', ...base, fee: cardFee(c) });
    if (check.includes('link') && c.product && str(c.name).trim() && !namesProduct(c.name, c.issuer, c.product)) out.push({ kind: 'link', ...base });
    const req = legacyReqOf('cards', c);
    if (req) out.push({ kind: 'req', ...base, req });
    for (const hint of noteHints('cards', c)) out.push({ kind: 'hint', ...base, hint });
  }
  for (const a of liveAccounts(state)) {
    const base = { col: /** @type {'accounts'} */ ('accounts'), id: a.id, name: accLabel(a), open: a.status !== 'closed' };
    const b = bonusInfo(a, day);
    if (b.check && b.paid === 'yes') out.push({ kind: 'paidGuess', ...base });
    else if (b.state === 'unknown') out.push({ kind: 'paid', ...base });
    const req = legacyReqOf('accounts', a);
    if (req) out.push({ kind: 'req', ...base, req });
    for (const hint of noteHints('accounts', a)) out.push({ kind: 'hint', ...base, hint });
  }
  const order = ['paidGuess', 'paid', 'fee', 'link', 'req', 'hint'];
  return out.sort((x, y) => order.indexOf(x.kind) - order.indexOf(y.kind) || Number(y.open) - Number(x.open)
    || collator.compare(x.name, y.name) || byId(x, y) || str(x.hint && x.hint.id).localeCompare(str(y.hint && y.hint.id)));
}
/** 这一张卡 / 这一个账户要复核的（卡片页、账户页上方的提示用） @param {State} state @param {string} day @param {string} id */
export const reviewFor = (state, day, id) => reviewItems(state, day).filter(r => r.id === id);

// ---------- 复核的几种做法（在 ctx.mutate 里调） ----------
/** 没删除的一条 @param {State} state @param {'cards' | 'accounts'} col @param {string} id */
function liveRec(state, col, id) {
  const r = own(own(state && state.data, col), id);
  return r && !r.deleted ? r : null;
}
/** 去掉一个复核项 @param {any} rec @param {string} k */
const without = (rec, k) => (Array.isArray(rec.check) ? rec.check : []).filter((/** @type {string} */ x) => x !== k);

/** 到账：到了（日期 day）/ 没到 / 不知道。复核项一起去掉 @param {State} state @param {'cards' | 'accounts'} col @param {string} id @param {import('./store.js').Paid} paid @param {string} day @param {number} [now] */
export const resolvePaid = (state, col, id, paid, day, now = Date.now()) => (col === 'cards' ? setSubPaid : setBonusPaid)(state, id, paid, day, now);

/**
 * 年费：fee 是数 → 固定成自己的（以后资料库改了也不变）；null → 确认跟着资料库。复核项 'fee' 去掉。卡不在了 → null
 * @param {State} state @param {string} id @param {number | null} fee @param {number} [now]
 */
export function resolveFee(state, id, fee, now = Date.now()) {
  const c = liveRec(state, 'cards', id);
  if (!c || (fee != null && !(Number.isFinite(fee) && fee >= 0))) return null;
  return writeRecord(state, 'cards', { ...c, fee, check: without(c, 'fee') }, now);
}
/**
 * 连着的资料库的卡：keep → 保持（复核项去掉）；'' → 改成不关联（名字是空的话补上原来显示的名字，不然成了「未命名」）。
 * 换成别的卡走编辑页（那里能选是改正还是产品变更）。卡不在了 → null
 * @param {State} state @param {string} id @param {'keep' | ''} to @param {number} [now]
 */
export function resolveLink(state, id, to, now = Date.now()) {
  const c = liveRec(state, 'cards', id);
  if (!c) return null;
  if (to === 'keep') return writeRecord(state, 'cards', { ...c, check: without(c, 'link') }, now);
  const p = product(c.product);
  // 名字、发卡行、卡种、年费原来是跟着资料库的：补成那时显示的样子，不然不关联以后成了「未命名」、没写发卡行、不知道年费
  return writeRecord(state, 'cards', { ...c, product: '', name: str(c.name).trim() || (p ? p.name : ''), issuer: str(c.issuer).trim() || cardIssuer(c),
    business: c.business ?? (p ? p.kind === 'business' : null), fee: c.fee ?? (p && !c.au ? cardFee(c) : c.fee), check: without(c, 'link') }, now);
}
/**
 * 采用笔记里的一条建议：paid → 到账了（有日期用那天）；spent → 已花；by → 截止日；payDays → 达标后几天到账。change 只是提醒（在编辑里记产品变更），不在这里采用。
 * 返回存好的记录；不对 → null
 * @param {State} state @param {'cards' | 'accounts'} col @param {string} id @param {Hint} hint @param {string} day @param {number} [now]
 */
export function acceptHint(state, col, id, hint, day, now = Date.now()) {
  const r = liveRec(state, col, id);
  if (!r || !hint) return null;
  if (hint.field === 'paid') {
    const saved = resolvePaid(state, col, id, 'yes', isDay(hint.got) ? /** @type {string} */ (hint.got) : day, now);
    // 已经记了到账、只是日期不一样：用笔记里的日期
    if (saved && isDay(hint.got)) {
      const k = col === 'cards' ? 'sub' : 'bonus';
      const cur = /** @type {any} */ (liveRec(state, col, id));
      if (cur[k].got !== hint.got) return writeRecord(state, col, { ...cur, [k]: { ...cur[k], got: hint.got } }, now);
    }
    return saved;
  }
  const k = col === 'cards' ? 'sub' : 'bonus';
  if (hint.field === 'spent' && col === 'cards') return writeRecord(state, col, { ...r, sub: { ...r.sub, spent: hint.value } }, now);
  if (hint.field === 'by') return writeRecord(state, col, { ...r, [k]: { ...r[k], by: hint.value } }, now);
  if (hint.field === 'payDays' && col === 'accounts') return writeRecord(state, col, { ...r, bonus: { ...r.bonus, payDays: hint.value } }, now);
  return null;
}
/**
 * 以前的条件原文里的要求「补进要求」：只在「要求」还是空的时候补（写过的不盖掉，要改去编辑页），补了就不再问。
 * 不用问了、卡 / 账户不在了、「要求」不是空的 → null
 * @param {State} state @param {'cards' | 'accounts'} col @param {string} id @param {number} [now]
 */
export function acceptLegacyReq(state, col, id, now = Date.now()) {
  const r = liveRec(state, col, id);
  const req = legacyReqOf(col, r);
  const k = col === 'cards' ? 'sub' : 'bonus';
  if (!r || !req || reqBody(r[k] && r[k].req)) return null;
  return writeRecord(state, col, { ...r, [k]: { ...r[k], req }, hintsOff: [...(Array.isArray(r.hintsOff) ? r.hintsOff : []), 'req'] }, now);
}
/** 忽略一条建议（以后不再提） @param {State} state @param {'cards' | 'accounts'} col @param {string} id @param {string} hintId @param {number} [now] */
export function dismissHint(state, col, id, hintId, now = Date.now()) {
  const r = liveRec(state, col, id);
  if (!r) return null;
  return writeRecord(state, col, { ...r, hintsOff: [...(Array.isArray(r.hintsOff) ? r.hintsOff : []), hintId] }, now);
}
/** 一张卡 / 一个账户的到账是不是旧版推断的、还没复核（页面上「已到账？」那一句） @param {Card | Account} rec */
export const paidGuessed = rec => Array.isArray(rec && rec.check) && rec.check.includes('paid');
