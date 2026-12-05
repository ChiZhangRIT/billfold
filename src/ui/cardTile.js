// 卡面和银行的小方块（列表、卡片页、选卡面板、福利、概览共用）：卡面是近似那张卡颜色的渐变（资料库的 face，没有就用发卡行的颜色），
// 小卡面左上角写发卡行的名字字样；银行的小方块认得出的银行用品牌色 + 名字字样（「CHASE」「AMEX」），别的写名字的头一两个字、颜色按名字算（每台设备一样）。
// 字样是自己排的字，不用官方的标志图形、图片和字体（版权），只求一眼认得出是哪家。
// 小的卡面（mini）只是装饰：旁边写着卡名，读屏不念（aria-hidden）；大的（hero）上面的字读屏照样念不到，卡名、尾号另外写在页面上。
import { h } from './dom.js';
import { cardFace, faceInk, cardShort, endingText } from '../core/cards.js';
import { product, issuer } from '../core/catalog.js';
import { hash64, normName } from '../core/store.js';
import { str } from '../core/util.js';
import { allIssuers } from '../core/catalog.js';

const NETWORK = { visa: 'VISA', mastercard: 'Mastercard', amex: 'AMEX', discover: 'DISCOVER' };

/** CSS 变量（--face-a 这类）不能用 h() 的 style 对象写（Object.assign 写不进自定义属性），单独 setProperty（测试的假 DOM 没有它，直接写） */
function setVar(el, name, value) {
  if (el.style && typeof el.style.setProperty === 'function') el.style.setProperty(name, value);
  else if (el.style) el.style[name] = value;
}

/** 卡面上面一行：左边发卡行、右边卡组织；Amex、Discover 自己发的卡两边是同一个词，只写左边 @param {string} who @param {string} net */
const topLine = (who, net) => [h('span', null, who), h('span', null, net && net.toLowerCase() !== String(who).toLowerCase() ? net : '')];

function face(colors, size, { closed = false, top = null, name = '', ending = '', mark = '' } = {}) {
  const ink = faceInk(colors);
  const el = h('div.cface.cface-' + size + (ink === 'dark' ? '.ink-dark' : '') + (closed ? '.closed' : ''), { 'aria-hidden': 'true' },
    size === 'hero' ? [h('div.cface-top', null, top), h('div.cface-chip'), h('div', null, h('div.cface-name', null, name), ending ? h('div.cface-end', null, ending) : null)]
      : [mark ? h('div.cface-mark', null, mark) : null, h('div.cface-chip')]);
  setVar(el, '--face-a', colors[0]);
  setVar(el, '--face-b', colors[1]);
  // 46px 宽的卡面上留 34px 给字样；放不下的（WELLS FARGO）小一点，像真卡上的小字
  if (mark) setVar(el, '--mark', markPx(mark, 34, 7.5, 5) + 'px');
  return el;
}
/** 小卡面上的发卡行字样：认得出的银行才写（一行） @param {string} who */
const faceMark = who => { const b = bankBrand(who); return b ? b.mark.replace(/\n/g, ' ') : ''; };

/**
 * 一张卡的卡面：size 'mini'（列表里的 46px 宽）| 'hero'（卡片页最上面，最宽 340px：发卡行、卡组织、卡名、尾号）
 * @param {any} card @param {{ size?: 'mini' | 'hero' }} [opts]
 */
export function cardFaceEl(card, { size = 'mini' } = {}) {
  const prod = product(card && card.product);
  const iss = prod ? issuer(prod.issuer) : null;
  const top = size === 'hero' ? topLine(iss ? iss.short : (card.issuer || ''), prod ? NETWORK[prod.network] || '' : '') : null;
  const mark = size === 'mini' ? faceMark(iss ? iss.name : str(card && card.issuer)) : '';
  return face(cardFace(card), size, { closed: card && card.status === 'closed', top, name: cardShort(card), ending: card && card.ending ? endingText(card.ending) : '', mark });
}

/**
 * 资料库里一张卡的卡面（选卡面板、还没保存的新卡）
 * @param {any} prod @param {{ size?: 'mini' | 'hero' }} [opts]
 */
export function productFaceEl(prod, { size = 'mini' } = {}) {
  const iss = prod ? issuer(prod.issuer) : null;
  const colors = prod && prod.face ? prod.face : cardFace({ product: '' });
  const top = size === 'hero' ? topLine(iss ? iss.short : '', prod ? NETWORK[prod.network] || '' : '') : null;
  return face(colors, size, { top, name: prod ? prod.short : '', mark: size === 'mini' && iss ? faceMark(iss.name) : '' });
}

// 银行小方块的颜色：认不出的发卡行按名字在这几种里挑一个（深一点，白字看得清）
const PALETTE = ['#5b4bb7', '#1f7a8c', '#a0522d', '#2e7d4f', '#8e3b6b', '#3d5a99', '#7a6a1f', '#4b5563'];
const compact = (/** @type {string} */ s) => normName(s).replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

/**
 * 常见银行的名字字样：mark 是方块上的字（\n 换行，大小写照品牌的写法），bg / fg 是近似的品牌色。
 * names 是整理过的名字（小写，「U.S.」写成 us）：银行名就是它、或者它后面再跟别的词（「Chase Bank」「Bank of America, N.A.」）都算。
 * 顺序有关系：Citizens 在 Citi 前面
 * @typedef {{ names: readonly string[], mark: string, bg: string, fg?: string }} Brand
 * @type {readonly Brand[]}
 */
const BRANDS = [
  { names: ['chase', 'jpmorgan chase', 'jp morgan chase'], mark: 'CHASE', bg: '#117aca' },
  { names: ['american express', 'amex'], mark: 'AMEX', bg: '#016fd0' },
  { names: ['citizens'], mark: 'Citizens', bg: '#008555' },
  { names: ['citi', 'citibank'], mark: 'citi', bg: '#056dae' },
  { names: ['bank of america', 'bofa', 'boa', 'b of a'], mark: 'BofA', bg: '#012169' },
  { names: ['wells fargo', 'wf'], mark: 'WELLS\nFARGO', bg: '#d71e28', fg: '#ffcd41' },
  { names: ['capital one', 'capone', 'cap one', 'c1'], mark: 'Capital\nOne', bg: '#004977' },
  { names: ['discover'], mark: 'DISCOVER', bg: '#ff6000' },
  { names: ['us bank', 'usbank', 'usb', 'us bancorp'], mark: 'us bank', bg: '#0c2074' },
  { names: ['barclays', 'barclaycard'], mark: 'BARCLAYS', bg: '#00aeef' },
  { names: ['synchrony'], mark: 'synchrony', bg: '#34383c', fg: '#fbc600' },
  { names: ['apple'], mark: 'Apple', bg: '#1d1d1f' },
  { names: ['marcus'], mark: 'Marcus', bg: '#1b2a3a' },
  { names: ['goldman sachs'], mark: 'Goldman\nSachs', bg: '#7399c6' },
  { names: ['bilt'], mark: 'BILT', bg: '#000000' },
  { names: ['ally'], mark: 'ally', bg: '#650360' },
  { names: ['sofi'], mark: 'SoFi', bg: '#00a2c7' },
  { names: ['bmo', 'bmo harris'], mark: 'BMO', bg: '#0079c1' },
  { names: ['pnc'], mark: 'PNC', bg: '#ef6a00' },
  { names: ['td', 'td bank'], mark: 'TD', bg: '#008a00' },
  { names: ['hsbc'], mark: 'HSBC', bg: '#db0011' },
  { names: ['fidelity'], mark: 'Fidelity', bg: '#368727' },
  { names: ['charles schwab', 'schwab'], mark: 'schwab', bg: '#00a0df' },
  { names: ['navy federal', 'nfcu'], mark: 'Navy\nFederal', bg: '#003366' },
  { names: ['usaa'], mark: 'USAA', bg: '#12395b' },
  { names: ['truist'], mark: 'Truist', bg: '#2e1a47' },
  { names: ['santander'], mark: 'Santander', bg: '#ec0000' },
  { names: ['chime'], mark: 'chime', bg: '#1ec677' },
];
/** 银行名 → 品牌（认不出 → null）：「U.S. Bank」的点去掉再比 @param {string} bank @returns {Brand | null} */
export function bankBrand(bank) {
  const k = normName(bank).replace(/[.'’]/g, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
  if (!k) return null;
  return BRANDS.find(b => b.names.some(n => k === n || k.startsWith(n + ' '))) || null;
}
// 量不了真的字宽（测试里也没有排版），按字母大致的宽度（em）估最长那一行，缩放到放得下
const em = (/** @type {string} */ ch) => /[iljtfrI1.:' ]/.test(ch) ? .32 : /[MWmw]/.test(ch) ? .86 : /[A-Z0-9]/.test(ch) ? .68 : .56;
/** 字样多大（px）：最长一行放进 width 宽，最大 max、最小 min，取 0.5 的倍数 @param {string} mark @param {number} width @param {number} max @param {number} min */
export function markPx(mark, width, max, min) {
  const w = Math.max(...mark.split('\n').map(l => [...l].reduce((n, ch) => n + em(ch), 0)));
  return Math.max(min, Math.min(max, Math.floor(width / w * 2) / 2));
}

/** 银行名 → 小方块上的字：认得的银行写名字字样，别的英文取头两个词的首字母，中文取头一个字 @param {string} bank */
export function bankInitials(bank) {
  const b = bankBrand(bank);
  if (b) return b.mark;
  const k = compact(bank);
  if (!k) return '?';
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
  const b = bankBrand(bank || '');
  const el = h('div.btile.btile-' + size + (b ? '.bmark' : ''), { 'aria-hidden': 'true' }, bankInitials(bank || ''));
  setVar(el, '--tile', b ? b.bg : bankColor(bank || ''));
  if (b) {
    setVar(el, '--tile-ink', b.fg || '#fff');
    // 方块里留一点边：小的 38px 放 32px 宽的字，大的 56px 放 46px
    setVar(el, '--mark', markPx(b.mark, size === 'lg' ? 46 : 32, size === 'lg' ? 17 : 12, 6.5) + 'px');
  }
  return el;
}
