// 卡面和银行的小方块（列表、卡片页、选卡面板、福利、概览共用）：卡面是近似那张卡颜色的渐变（资料库的 face，没有就用发卡行的颜色），
// 不用发卡行的图片和标志；银行的小方块是名字的头一两个字，颜色认得出的发卡行用它的颜色，别的按名字算（每台设备一样）。
// 小的卡面（mini）只是装饰：旁边写着卡名，读屏不念（aria-hidden）；大的（hero）上面的字读屏照样念不到，卡名、尾号另外写在页面上。
import { h } from './dom.js';
import { cardFace, faceInk, cardShort, endingText } from '../core/cards.js';
import { product, issuer } from '../core/catalog.js';
import { hash64, normName } from '../core/store.js';
import { allIssuers } from '../core/catalog.js';

const NETWORK = { visa: 'VISA', mastercard: 'Mastercard', amex: 'AMEX', discover: 'DISCOVER' };

/** CSS 变量（--face-a 这类）不能用 h() 的 style 对象写（Object.assign 写不进自定义属性），单独 setProperty（测试的假 DOM 没有它，直接写） */
function setVar(el, name, value) {
  if (el.style && typeof el.style.setProperty === 'function') el.style.setProperty(name, value);
  else if (el.style) el.style[name] = value;
}

/** 卡面上面一行：左边发卡行、右边卡组织；Amex、Discover 自己发的卡两边是同一个词，只写左边 @param {string} who @param {string} net */
const topLine = (who, net) => [h('span', null, who), h('span', null, net && net.toLowerCase() !== String(who).toLowerCase() ? net : '')];

function face(colors, size, { closed = false, top = null, name = '', ending = '' } = {}) {
  const ink = faceInk(colors);
  const el = h('div.cface.cface-' + size + (ink === 'dark' ? '.ink-dark' : '') + (closed ? '.closed' : ''), { 'aria-hidden': 'true' },
    size === 'hero' ? [h('div.cface-top', null, top), h('div.cface-chip'), h('div', null, h('div.cface-name', null, name), ending ? h('div.cface-end', null, ending) : null)] : h('div.cface-chip'));
  setVar(el, '--face-a', colors[0]);
  setVar(el, '--face-b', colors[1]);
  return el;
}

/**
 * 一张卡的卡面：size 'mini'（列表里的 46px 宽）| 'hero'（卡片页最上面，最宽 340px：发卡行、卡组织、卡名、尾号）
 * @param {any} card @param {{ size?: 'mini' | 'hero' }} [opts]
 */
export function cardFaceEl(card, { size = 'mini' } = {}) {
  const prod = product(card && card.product);
  const iss = prod ? issuer(prod.issuer) : null;
  const top = size === 'hero' ? topLine(iss ? iss.short : (card.issuer || ''), prod ? NETWORK[prod.network] || '' : '') : null;
  return face(cardFace(card), size, { closed: card && card.status === 'closed', top, name: cardShort(card), ending: card && card.ending ? endingText(card.ending) : '' });
}

/**
 * 资料库里一张卡的卡面（选卡面板、还没保存的新卡）
 * @param {any} prod @param {{ size?: 'mini' | 'hero' }} [opts]
 */
export function productFaceEl(prod, { size = 'mini' } = {}) {
  const iss = prod ? issuer(prod.issuer) : null;
  const colors = prod && prod.face ? prod.face : cardFace({ product: '' });
  const top = size === 'hero' ? topLine(iss ? iss.short : '', prod ? NETWORK[prod.network] || '' : '') : null;
  return face(colors, size, { top, name: prod ? prod.short : '' });
}

// 银行小方块的颜色：认不出的发卡行按名字在这几种里挑一个（深一点，白字看得清）
const PALETTE = ['#5b4bb7', '#1f7a8c', '#a0522d', '#2e7d4f', '#8e3b6b', '#3d5a99', '#7a6a1f', '#4b5563'];
/** 常见银行的简写：头一两个字母分不清的（Bank of America → BoA，不是 BA） */
const ABBR = { 'bank of america': 'BoA', 'boa': 'BoA', 'wells fargo': 'WF', 'us bank': 'US', 'u s bank': 'US', 'american express': 'Amex', 'capital one': 'C1', 'sofi': 'SoFi', 'goldman sachs': 'GS', 'apple goldman sachs': 'Apple' };
const compact = (/** @type {string} */ s) => normName(s).replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

/** 银行名 → 小方块上的字：认得的用简写，英文取头两个词的首字母，中文取头一个字 @param {string} bank */
export function bankInitials(bank) {
  const k = compact(bank);
  if (!k) return '?';
  if (ABBR[k]) return ABBR[k];
  for (const [name, abbr] of Object.entries(ABBR)) if (k.startsWith(name + ' ')) return abbr;
  if (/^[\p{Script=Han}]/u.test(k)) return k[0];
  // 用原来的大小写：全大写的缩写（BMO、PNC、USAA）照写；只有一个短词的（Ally、Citi、SoFi）整个写；别的取头两个词的首字母
  const raw = String(bank).normalize('NFKC').replace(/[^\p{L}\p{N}]+/gu, ' ').trim().split(' ').filter(w => !/^(of|the|bank|and|n\.?a)$/i.test(w));
  const words = raw.length ? raw : String(bank).trim().split(/\s+/);
  if (words.length === 1 || words.slice(1).every(w => /^(bank|na|fsb|cu)$/i.test(w))) {
    const w = words[0];
    if (/^[A-Z0-9]{2,5}$/.test(w)) return w;
    return w.length <= 4 ? w[0].toUpperCase() + w.slice(1) : w[0].toUpperCase();
  }
  return (words[0][0] + words[1][0]).toUpperCase();
}
/** 银行名 → 颜色：名字对得上资料库的发卡行就用它的颜色，不然按名字算一个 @param {string} bank */
export function bankColor(bank) {
  const k = compact(bank).replace(/ /g, '');
  if (k) for (const iss of Object.values(allIssuers())) {
    const a = compact(iss.name).replace(/ /g, ''), b = compact(iss.short).replace(/ /g, '');
    if (k === a || k === b || k.startsWith(a) || (b.length > 3 && k.startsWith(b))) return iss.color;
  }
  return PALETTE[parseInt(hash64(k || '?').slice(-4), 36) % PALETTE.length];
}

/**
 * 银行的小方块：size 'sm'（列表 38px）| 'lg'（账户页最上面 56px）。装饰：旁边写着银行名，读屏不念
 * @param {string} bank @param {{ size?: 'sm' | 'lg' }} [opts]
 */
export function bankTileEl(bank, { size = 'sm' } = {}) {
  const el = h('div.btile.btile-' + size, { 'aria-hidden': 'true' }, bankInitials(bank || ''));
  setVar(el, '--tile', bankColor(bank || ''));
  return el;
}
