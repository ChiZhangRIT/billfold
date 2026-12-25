// @ts-check
// 自己记录的定向优惠：一张卡一份条款，登记、使用与到账分别记录；不连接银行，也不从文字猜金额或资格。
import { writeRecord, newId, normalizeMerchantOffers } from './store.js';
import { isObj, str, safeKey } from './util.js';
import { isDay } from './days.js';
import { OFFER_PROGRAM_IDS } from './offerPrograms.js';

export const OFFER_PROGRAMS = Object.freeze([...OFFER_PROGRAM_IDS, 'other']);
/** @param {any} card */
export const merchantOffersOf = card => normalizeMerchantOffers(card?.merchantOffers).filter(x => !x.deleted);
/** 来源链接只供主动打开，不请求网页；不保存含账号密码或可执行协议的链接。 @param {unknown} value */
export function offerUrl(value) {
  const s = str(value).trim();
  if (!s) return '';
  try { const u = new URL(s); return ['https:', 'http:'].includes(u.protocol) && !u.username && !u.password ? s : null; } catch { return null; }
}
/** @param {unknown} input @returns {{error: string|null, field?: string, clean?: any}} */
export function readMerchantOffer(input) {
  const x = isObj(input) ? input : {};
  const clean = Object.fromEntries(['merchant', 'requirement', 'reward', 'expires', 'from', 'url', 'note', 'received'].map(k => [k, str(x[k]).trim()]));
  for (const [k, max] of /** @type {[string,number][]} */ ([['merchant', 120], ['requirement', 1000], ['reward', 1000], ['note', 2000], ['received', 500]])) {
    if ((['merchant', 'requirement', 'reward'].includes(/** @type {string} */ (k)) && !clean[k]) || clean[k].length > max) return {error: 'mo.err.' + k, field: /** @type {string} */ (k)};
  }
  for (const k of ['from', 'expires']) if (clean[k] && !isDay(clean[k])) return {error: 'mo.err.date', field: k};
  if (clean.from && clean.expires && clean.from > clean.expires) return {error: 'mo.err.range', field: 'expires'};
  const number = v => v == null || typeof v === 'string' && !v.trim() ? null : typeof v === 'number' ? v : /^\d+$/.test(String(v).trim()) ? Number(v) : NaN;
  const limit = number(x.limit), uses = number(x.uses) ?? 0;
  if (limit != null && (!Number.isSafeInteger(limit) || limit < 1 || limit > 9999)) return {error: 'mo.err.limit', field: 'limit'};
  if (!Number.isSafeInteger(uses) || uses < 0 || uses > 9999) return {error: 'mo.err.uses', field: 'uses'};
  if (limit != null && uses > limit) return {error: 'mo.err.usesLimit', field: 'uses'};
  if (clean.url.length > 2000) return {error:'mo.err.url',field:'url'};
  const url = offerUrl(clean.url);
  if (url === null) return {error: 'mo.err.url', field: 'url'};
  return {error: null, clean: {...clean, url, limit, uses, source: str(x.source).trim() || 'other', enrolled: x.enrolled === true, waiting: x.waiting === true && x.done !== true, done: x.done === true}};
}
/** @param {any} state @param {string} cardId @param {unknown} input @param {number} [now] */
export function addMerchantOffer(state, cardId, input, now = Date.now()) {
  const c = state.data.cards[cardId], r = readMerchantOffer(input);
  if (!c || c.deleted || c.status === 'closed' || r.error) return null;
  let key; const list = normalizeMerchantOffers(c.merchantOffers);
  do { key = newId('mo_'); } while (list.some(x => x.key === key));
  writeRecord(state, 'cards', {...c, merchantOffers: [...list, {...r.clean, key}]}, now);
  return key;
}
/** 修改定义或进度只覆盖明确给出的字段；同步、撤销仍经过整卡记录。 @param {any} state @param {string} cardId @param {string} key @param {unknown} patch @param {number} [now] */
export function updateMerchantOffer(state, cardId, key, patch, now = Date.now()) {
  const c = state.data.cards[cardId];
  if (!c || c.deleted || !isObj(patch)) return null;
  const list = normalizeMerchantOffers(c.merchantOffers), i = list.findIndex(x => x.key === key && !x.deleted);
  if (i < 0) return null;
  const next = {...list[i]};
  for (const k of ['merchant', 'requirement', 'reward', 'expires', 'from', 'url', 'note', 'received', 'limit', 'uses', 'source', 'enrolled', 'waiting', 'done']) if (Object.hasOwn(patch, k)) next[k] = patch[k];
  const r = readMerchantOffer(next);
  if (r.error) return null;
  list[i] = {...list[i], ...r.clean};
  writeRecord(state, 'cards', {...c, merchantOffers: list}, now);
  return list[i];
}
/** 删除仅作标记，原条款和使用／到账记录保留；可撤销。 @param {any} state @param {string} cardId @param {string} key @param {number} [now] */
export function removeMerchantOffer(state, cardId, key, now = Date.now()) {
  const c = state.data.cards[cardId];
  if (!c || c.deleted || !safeKey(key)) return null;
  const list = normalizeMerchantOffers(c.merchantOffers), i = list.findIndex(x => x.key === key && !x.deleted);
  if (i < 0) return null;
  list[i] = {...list[i], deleted: true};
  writeRecord(state, 'cards', {...c, merchantOffers: list}, now);
  return list[i];
}
/** 期限与人工记录决定视图；“已使用”不等于返还已到账，过期后仍可等返还。 @param {any} card @param {any} offer @param {string} day */
export function merchantOfferStatus(card, offer, day) {
  const closed = card.status === 'closed';
  const future = isDay(offer.from) && offer.from > day, expired = isDay(offer.expires) && offer.expires < day;
  const exhausted = offer.limit != null && offer.uses >= offer.limit;
  const available = !closed && !offer.deleted && offer.enrolled && !future && !expired && !exhausted && !offer.done;
  const progress = !offer.deleted && !offer.done && (offer.waiting || !closed && !future && !expired && !exhausted && !offer.enrolled);
  return {closed, future, expired, exhausted, available, progress, rank: offer.expires || '9999-12-31'};
}
