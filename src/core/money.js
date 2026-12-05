// @ts-check
// 钱和数的显示、输入框的字读成数：年费、福利额度、用了多少、利率、攒点倍数。
// 美元一律用 en-US 的千分位（$1,234）：这是美国的卡和账户，三种界面语言都这样写（和 Notion 里一样）。

const usd0 = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 });
const usd2 = new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const plain = new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 });

/**
 * 四舍五入到分，按写出来的十进制算（和 Intl 显示的一样）：1.005 在二进制里其实是 1.00499…，Math.round(1.005 * 100) 得 100，
 * 输入框里写 1.005 就成了 $1.00；先拼成 '1.005e2' 再取整是 101。负数按绝对值取（-2.5 → -3，和 Intl 一样往远离 0 的方向）
 * @param {number} n
 */
function round2(n) {
  const a = Math.abs(n);
  // 大到分已经表示不出来的（≥ 10^15）本来就没有零头：原样，乘 100 再除回来反而走样
  if (a >= 1e15) return n;
  const s = String(a);
  // 很小的数 String() 是 5e-7 这种写法，拼不出来：直接乘（反正四舍五入成 0）
  const r = (s.includes('e') ? Math.round(a * 100) : Math.round(Number(s + 'e2'))) / 100;
  return n < 0 && r ? -r : r;
}

/**
 * $1,234、$12.50：有零头才写两位小数（cents: true 总写，false 四舍五入到整数）；null / 不是数 → ''。
 * 先四舍五入到分再看有没有零头：0.995 是 $1（不是 $1.00）；四舍五入以后是 0 的负数不写负号（不会出现 −$0）
 * @param {number | null | undefined} n @param {{ cents?: boolean | 'auto' }} [opts]
 */
export function fmtUsd(n, { cents = 'auto' } = {}) {
  if (n == null || !Number.isFinite(Number(n))) return '';
  const v = Number(n), a = round2(Math.abs(v));
  const two = cents === true || (cents === 'auto' && !Number.isInteger(a));
  const shown = two ? a : Math.round(a);
  return (v < 0 && shown > 0 ? '−$' : '$') + (two ? usd2 : usd0).format(shown);
}

/** 普通的数（张数、倍数里的数）：最多两位小数，有千分位 @param {number | null | undefined} n */
export const fmtNum = n => (n == null || !Number.isFinite(Number(n)) ? '' : plain.format(Number(n)));

/**
 * 利率：至少两位小数，多的照写（最多 4 位）：3.5 → 3.50%，0.001 → 0.001%，0.0105 → 0.0105%，0 → 0.00%（和 Notion 里的写法一样）
 * @param {number | null | undefined} n
 */
export function fmtRate(n) {
  if (n == null || !Number.isFinite(Number(n))) return '';
  const v = Math.round(Number(n) * 10000) / 10000;
  const s = v.toFixed(4).replace(/0+$/, '');
  const [i, f = ''] = s.split('.');
  return `${i}.${f.padEnd(2, '0')}%`;
}

/** 攒点倍数：14x、1.5x；返现（unit 'cash'）是 3%、1.5% @param {number} rate @param {string} [unit] */
export function fmtTimes(rate, unit = 'pt') {
  if (!Number.isFinite(Number(rate))) return '';
  return unit === 'cash' ? `${fmtNum(rate)}%` : `${fmtNum(rate)}x`;
}

/** 每美元值几美分：≈ 8.4¢（最多一位小数） @param {number} cents */
export const fmtCents = cents => (Number.isFinite(cents) ? `${new Intl.NumberFormat('en-US', { maximumFractionDigits: 1 }).format(cents)}¢` : '');

/**
 * 输入框的字 → 美元数：认 $1,234.5、1234、１２３（全角）；负数、不是数、空的 → null；最多两位小数（四舍五入）
 * @param {unknown} text
 */
export function readMoney(text) {
  const s = String(text ?? '').normalize('NFKC').trim().replace(/^\$/, '').replace(/,/g, '').trim();
  if (!s || !/^\d*\.?\d+$|^\d+\.$/.test(s)) return null;
  const n = Number(s);
  return Number.isFinite(n) && n >= 0 ? round2(n) : null;
}

/**
 * 输入框的字 → 数（月数、天数、百分数）：空的、不是数、超出范围 → null；int 时要整数
 * @param {unknown} text @param {{ min?: number, max?: number, int?: boolean }} [opts]
 */
export function readNumber(text, { min = -Infinity, max = Infinity, int = false } = {}) {
  const s = String(text ?? '').normalize('NFKC').trim().replace(/%$/, '').replace(/,/g, '').trim();
  if (!s || !/^-?\d*\.?\d+$/.test(s)) return null;
  const n = Number(s);
  if (!Number.isFinite(n) || n < min || n > max || (int && !Number.isInteger(n))) return null;
  return n;
}
