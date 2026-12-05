// 钱和数（core/money.js）：美元的写法（千分位、有零头才写两位小数、先四舍五入到分再看、负数）、普通的数、利率（和 Notion 一样至少两位小数）、
// 攒点倍数 / 返现、每美元几美分，输入框的字读成美元（$、千分位、全角，四舍五入按十进制算）和数（范围、整数、百分号）。全是编的数
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fmtUsd, fmtNum, fmtRate, fmtTimes, fmtCents, readMoney, readNumber } from '../src/core/money.js';

test('美元：千分位；有零头才写两位小数（cents: true 总写，false 四舍五入到整数）；null / 不是数 → ""', () => {
  assert.equal(fmtUsd(1234), '$1,234');
  assert.equal(fmtUsd(0), '$0');
  assert.equal(fmtUsd(12.5), '$12.50');
  assert.equal(fmtUsd(1234567.891), '$1,234,567.89');
  assert.equal(fmtUsd(695, { cents: true }), '$695.00');
  assert.equal(fmtUsd(12.5, { cents: false }), '$13');
  assert.equal(fmtUsd(12.49, { cents: false }), '$12');
  for (const bad of [null, undefined, NaN, Infinity]) assert.equal(fmtUsd(bad), '', String(bad));
});

test('美元：先四舍五入到分再看有没有零头（0.995 是 $1 不是 $1.00）；按十进制四舍五入（12.005 → $12.01）；负数写 −$，四舍五入后是 0 的不写负号', () => {
  assert.equal(fmtUsd(0.995), '$1');
  assert.equal(fmtUsd(1.999), '$2');
  assert.equal(fmtUsd(12.004), '$12');
  assert.equal(fmtUsd(12.005), '$12.01');
  assert.equal(fmtUsd(0.1 + 0.2), '$0.30');
  assert.equal(fmtUsd(-12.5), '−$12.50');
  assert.equal(fmtUsd(-1234), '−$1,234');
  assert.equal(fmtUsd(-0.001), '$0');
  assert.equal(fmtUsd(-0.4, { cents: false }), '$0');
  assert.equal(fmtUsd(-0.5, { cents: false }), '−$1');
  assert.equal(fmtUsd(1e21), '$1,000,000,000,000,000,000,000', '很大的数也写得出来');
});

test('普通的数：最多两位小数、有千分位；每美元几美分最多一位小数', () => {
  assert.equal(fmtNum(1.5), '1.5');
  assert.equal(fmtNum(2), '2');
  assert.equal(fmtNum(1234.567), '1,234.57');
  assert.equal(fmtNum(null), '');
  assert.equal(fmtCents(8.44), '8.4¢');
  assert.equal(fmtCents(3), '3¢');
  assert.equal(fmtCents(NaN), '');
});

test('利率：至少两位小数，多的照写，最多 4 位（3.5 → 3.50%，0.001 → 0.001%，0.0105 → 0.0105%）', () => {
  assert.equal(fmtRate(3.5), '3.50%');
  assert.equal(fmtRate(0.001), '0.001%');
  assert.equal(fmtRate(0.0105), '0.0105%');
  assert.equal(fmtRate(0), '0.00%');
  assert.equal(fmtRate(10), '10.00%');
  assert.equal(fmtRate(4.25), '4.25%');
  assert.equal(fmtRate(3.14159), '3.1416%');
  assert.equal(fmtRate(0.00001), '0.00%');
  assert.equal(fmtRate(null), '');
  assert.equal(fmtRate(NaN), '');
});

test('攒点倍数：14x、1.5x；返现 3%', () => {
  assert.equal(fmtTimes(14), '14x');
  assert.equal(fmtTimes(1.5), '1.5x');
  assert.equal(fmtTimes(3, 'cash'), '3%');
  assert.equal(fmtTimes(1.5, 'cash'), '1.5%');
  assert.equal(fmtTimes(NaN), '');
});

test('读美元：$、千分位、全角都认；四舍五入到分按十进制（1.005 → 1.01）；负数、不是数、空的 → null', () => {
  assert.equal(readMoney('$1,234.5'), 1234.5);
  assert.equal(readMoney('1234'), 1234);
  assert.equal(readMoney(' $ 50 '), 50);
  assert.equal(readMoney('１２３'), 123);
  assert.equal(readMoney('＄１，２３４．５'), 1234.5);
  assert.equal(readMoney('.5'), 0.5);
  assert.equal(readMoney('12.'), 12);
  assert.equal(readMoney('0'), 0);
  assert.equal(readMoney('12.345'), 12.35);
  assert.equal(readMoney('1.005'), 1.01, '1.005 在二进制里是 1.00499…，直接乘 100 再取整会得 1');
  assert.equal(readMoney('0.125'), 0.13);
  assert.equal(readMoney(25), 25);
  for (const bad of ['', '  ', '-5', '$-5', 'abc', '1e3', '12 34', '.', '+5', '1.2.3', null, undefined]) assert.equal(readMoney(bad), null, String(bad));
});

test('读数：范围、整数、百分号、千分位、全角；不合要求 → null', () => {
  assert.equal(readNumber('180', { min: 1, max: 3650, int: true }), 180);
  assert.equal(readNumber('0', { min: 1 }), null);
  assert.equal(readNumber('3651', { max: 3650 }), null);
  assert.equal(readNumber('1.5', { int: true }), null);
  assert.equal(readNumber('3.5%'), 3.5);
  assert.equal(readNumber('1,000'), 1000);
  assert.equal(readNumber('-2'), -2);
  assert.equal(readNumber('１８０'), 180);
  for (const bad of ['', 'abc', '1e3', '--1', null]) assert.equal(readNumber(bad), null, String(bad));
});
