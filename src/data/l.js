// @ts-check
// 内置资料里给人看的字：三种语言一段。繁体照台湾的说法写（點數、現金回饋、飯店、額度、年費、停卡……），不是简体逐字转繁体。
// 页面取字一律经过 core/catalog.js 的 text(l, lang)。

/** @typedef {{ readonly en: string, readonly 'zh-Hans': string, readonly 'zh-Hant-TW': string }} Text */

/**
 * L('English', '简体', '繁體') → 冻结的 { en, 'zh-Hans', 'zh-Hant-TW' }
 * @param {string} en @param {string} hans @param {string} hant @returns {Text}
 */
export const L = (en, hans, hant) => Object.freeze({ en, 'zh-Hans': hans, 'zh-Hant-TW': hant });

/** @typedef {{ readonly kind: 'status' | 'protection' | 'offers' | 'vouchers' | 'travel' | 'rewards' | 'service' | 'earning' | 'redemption', readonly text: Text, readonly sameAs?: string, readonly offerProgram?: string, readonly manualOffer?: true, readonly parts?: readonly {key: string, kind: string, name: Text, text?: Text, enroll?: boolean}[] }} KindedPerk 权益说明的显式性质；未包裹的旧扩展兼容为服务 */
/** 其他权益里的会籍：酒店、航空、租车的会籍，送的会员，定级房晚、资格点数 @param {Text} text @returns {KindedPerk} */
export const statusPerk = text => Object.freeze({ kind: 'status', text });
/** 保险与购物保障。@param {Text} text @param {{parts?: readonly {key: string, kind: string, name: Text, text?: Text, enroll?: boolean}[]}} [more] @returns {KindedPerk} */
export const coverPerk = (text, more = {}) => Object.freeze({ kind: 'protection', text, ...more });

/** 权益的性质与取得方式分开；保留原 text 和原序号，核对清单、待确认引用不变。
 * @param {'offers'|'vouchers'|'travel'|'rewards'|'service'|'earning'|'redemption'} kind @param {Text} text
 * @param {{ sameAs?: string, offerProgram?: string, manualOffer?: true, parts?: readonly { key: string, kind: string, name: Text, text?: Text, enroll?: boolean }[] }} [more]
 */
export const classifiedPerk = (kind, text, more = {}) => Object.freeze({ kind, text, ...more });
