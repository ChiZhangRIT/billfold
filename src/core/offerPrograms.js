// @ts-check
// 公开查看渠道；不读银行账户、不认定个人资格，也不创建登记或优惠记录。
import { MERCHANT_OFFER_PROGRAMS, ISSUER_OFFER_PROGRAMS, WF_DEALS_PRODUCTS } from '../data/offerPrograms.js';

export const OFFER_PROGRAM_IDS = Object.freeze(Object.keys(MERCHANT_OFFER_PROGRAMS));

/** @param {unknown} id */
export const offerProgramInfo = id => typeof id === 'string' && Object.hasOwn(MERCHANT_OFFER_PROGRAMS,id) ? MERCHANT_OFFER_PROGRAMS[id] : null;
/** @param {any} prod @returns {string | null} */
export function offerProgramFor(prod) {
  if (!prod || !['personal','business'].includes(prod.kind)) return null;
  if (prod.id === 'citi-macys-amex') return 'macysAmex';
  if (prod.issuer === 'wf') return prod.kind === 'personal' && WF_DEALS_PRODUCTS.includes(prod.id) ? 'wf' : null;
  // Discover 迁移不能从卡名推断；没有明确读到可用计划时仍可手动记录，不自动套 Capital One。
  return Object.hasOwn(ISSUER_OFFER_PROGRAMS,prod.issuer) ? ISSUER_OFFER_PROGRAMS[prod.issuer] : null;
}
