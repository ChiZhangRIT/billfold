// @ts-check
// 内置资料里给人看的字：三种语言一段。繁体照台湾的说法写（點數、現金回饋、飯店、額度、年費、停卡……），不是简体逐字转繁体。
// 页面取字一律经过 core/catalog.js 的 text(l, lang)。

/** @typedef {{ readonly en: string, readonly 'zh-Hans': string, readonly 'zh-Hant-TW': string }} Text */

/**
 * L('English', '简体', '繁體') → 冻结的 { en, 'zh-Hans', 'zh-Hant-TW' }
 * @param {string} en @param {string} hans @param {string} hant @returns {Text}
 */
export const L = (en, hans, hant) => Object.freeze({ en, 'zh-Hans': hans, 'zh-Hant-TW': hant });

/** @typedef {{ readonly kind: 'status' | 'protection', readonly text: Text }} KindedPerk 其他权益里分了组的一条；没包的（只是 L()）算服务 */
/** 其他权益里的会籍：酒店、航空、租车的会籍，送的会员，定级房晚、资格点数 @param {Text} text @returns {KindedPerk} */
export const statusPerk = text => Object.freeze({ kind: 'status', text });
/** 其他权益里的保险与保障：理赔类的保险、购物保障、延长保修、盗刷免责 @param {Text} text @returns {KindedPerk} */
export const coverPerk = text => Object.freeze({ kind: 'protection', text });
