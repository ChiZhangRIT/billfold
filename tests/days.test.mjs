// 日期（core/days.js）：只收真的 'YYYY-MM-DD'（1900–2999）、日子数 ↔ 日期、加几天 / 几个月 / 几年（月底对齐、闰年）、相差几天和整月
// （Notion 的「还剩 19 个月」）、排序、周年日（2 月 29 日在平年是 2 月 28 日）、持有多久、三种语言的写法，
// 夏令时那几天（本机的今天在几个时区都对，日子数不受影响）。算出 1900–2999 以外的一律是 ''。全是编的日期
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  isDay, todayDay, dayNum, fromNum, addDays, addMonths, addYears, diffDays, wholeMonths, cmpDay, minDay, maxDay,
  anniversaryOnOrBefore, anniversaryAfter, monthDayOf, heldFor, fmtDate, fmtMonth,
} from '../src/core/days.js';

test('isDay：只收真的 YYYY-MM-DD；2 月 30 日、13 月、1900 年以前、2999 年以后、多余的字都不收；闰年按 4 / 100 / 400 年', () => {
  for (const ok of ['2026-12-03', '1900-01-01', '2999-12-31', '2028-02-29', '2000-02-29', '2026-04-30']) assert.equal(isDay(ok), true, ok);
  for (const bad of ['2026-02-30', '2027-02-29', '2100-02-29', '1900-02-29', '2026-13-01', '2026-00-10', '2026-04-31', '2026-12-00', '1899-12-31', '3000-01-01',
    '2026-1-5', ' 2026-12-03', '2026-12-03 ', '2026-12-03T00:00', '2026/12/03', '', null, undefined, 20261203, {}]) {
    assert.equal(isDay(bad), false, String(bad));
  }
});

test('日子数：1970-01-01 是第 0 天，来回换不变；不合法 → NaN / ""；超出 1900–2999、大得 Date 表示不了的 → ""（以前会拼出 0NaN-NaN-NaN）', () => {
  assert.deepEqual([dayNum('1970-01-01'), dayNum('1970-01-02'), dayNum('1969-12-31')], [0, 1, -1]);
  assert.deepEqual([fromNum(0), fromNum(-1), fromNum(365)], ['1970-01-01', '1969-12-31', '1971-01-01']);
  for (const d of ['1900-01-01', '2026-12-03', '2028-02-29', '2999-12-31']) assert.equal(fromNum(dayNum(d)), d, d);
  assert.equal(dayNum('2026-12-04') - dayNum('2026-12-03'), 1);
  assert.ok(Number.isNaN(dayNum('2026-02-30')));
  assert.ok(Number.isNaN(dayNum('')));
  assert.ok(Number.isNaN(dayNum(null)));
  assert.equal(fromNum(dayNum('2026-12-03') + 0.4), '2026-12-03', '小数四舍五入');
  for (const bad of [NaN, Infinity, -Infinity, 1e9, -1e6, dayNum('1900-01-01') - 1, dayNum('2999-12-31') + 1]) assert.equal(fromNum(bad), '', String(bad));
});

test('加几天：跨月、跨年、闰年的 2 月；负数是减；不合法 → ""；加出 1900–2999 → ""', () => {
  assert.equal(addDays('2026-12-03', 1), '2026-12-04');
  assert.equal(addDays('2026-12-03', 0), '2026-12-03');
  assert.equal(addDays('2026-12-31', 1), '2027-01-01');
  assert.equal(addDays('2027-01-01', -1), '2026-12-31');
  assert.equal(addDays('2028-02-28', 1), '2028-02-29');
  assert.equal(addDays('2027-02-28', 1), '2027-03-01');
  assert.equal(addDays('2026-03-01', -1), '2026-02-28');
  assert.equal(addDays('2026-12-03', 365), '2027-12-03');
  assert.equal(addDays('2027-12-03', 366), '2028-12-03', '中间有 2028-02-29');
  assert.equal(addDays('2026-02-30', 1), '');
  assert.equal(addDays('', 1), '');
  assert.equal(addDays('2999-12-31', 1), '');
  assert.equal(addDays('1900-01-01', -1), '');
});

test('加几个月：日子超过那个月的天数时对齐到月底（1/31 + 1 个月 = 2/28，闰年 2/29）；跨年、负数、只取整数部分；超出范围 → ""', () => {
  assert.equal(addMonths('2026-01-31', 1), '2026-02-28');
  assert.equal(addMonths('2028-01-31', 1), '2028-02-29');
  assert.equal(addMonths('2026-03-31', 1), '2026-04-30');
  assert.equal(addMonths('2026-03-31', -1), '2026-02-28');
  assert.equal(addMonths('2026-12-03', 1), '2027-01-03');
  assert.equal(addMonths('2026-12-03', 24), '2028-12-03');
  assert.equal(addMonths('2026-12-03', -12), '2025-12-03');
  assert.equal(addMonths('2027-01-15', -1), '2026-12-15');
  assert.equal(addMonths('2026-12-03', 0), '2026-12-03');
  assert.equal(addMonths('2026-12-03', 1.9), '2027-01-03');
  assert.equal(addMonths('2026-12-03', NaN), '');
  assert.equal(addMonths('nope', 1), '');
  assert.equal(addMonths('2999-12-31', 1), '');
  assert.equal(addMonths('1900-01-31', -1), '');
});

test('加几年：2/29 + 1 年 = 2/28，+ 4 年还是 2/29（2100 年不是闰年）', () => {
  assert.equal(addYears('2026-12-03', 4), '2030-12-03');
  assert.equal(addYears('2028-02-29', 1), '2029-02-28');
  assert.equal(addYears('2028-02-29', 4), '2032-02-29');
  assert.equal(addYears('2028-02-29', -1), '2027-02-28');
  assert.equal(addYears('2096-02-29', 4), '2100-02-28');
  assert.equal(addYears('2998-06-01', 4), '');
});

test('相差几天：b − a，跨年、闰年；不合法 → NaN', () => {
  assert.equal(diffDays('2026-12-03', '2026-12-31'), 28);
  assert.equal(diffDays('2026-12-03', '2027-01-01'), 29);
  assert.equal(diffDays('2027-01-01', '2026-12-03'), -29);
  assert.equal(diffDays('2026-12-03', '2026-12-03'), 0);
  assert.equal(diffDays('2028-01-01', '2029-01-01'), 366);
  assert.equal(diffDays('2027-01-01', '2028-01-01'), 365);
  assert.ok(Number.isNaN(diffDays('2026-12-03', '')));
});

test('整月：不满一个月不算（2026-12-03 到 2028-07-28 是 19，和 Notion 的公式一样）；月底对齐；b 早于 a 是负数；不合法 → NaN', () => {
  assert.equal(wholeMonths('2026-12-03', '2028-07-28'), 19);
  assert.equal(wholeMonths('2026-12-03', '2028-12-02'), 23);
  assert.equal(wholeMonths('2026-12-03', '2028-12-03'), 24);
  assert.equal(wholeMonths('2026-12-03', '2026-12-31'), 0);
  assert.equal(wholeMonths('2026-12-28', '2027-01-03'), 0, '跨了月但不满一个月');
  assert.equal(wholeMonths('2026-01-31', '2026-02-28'), 1, '1/31 到 2/28 算一个月');
  assert.equal(wholeMonths('2026-01-31', '2026-02-27'), 0);
  assert.equal(wholeMonths('2026-12-03', '2026-12-03'), 0);
  assert.equal(wholeMonths('2028-07-28', '2026-12-03'), -19);
  assert.ok(Object.is(wholeMonths('2026-12-04', '2026-12-03'), 0), '早了不到一个月是 0，不是 -0');
  assert.ok(Number.isNaN(wholeMonths('', '2026-12-03')));
});

test('排序：从早到晚，没填的（不合法的）排最后；早的 / 晚的不算没填的', () => {
  assert.deepEqual(['2027-01-01', '', '2026-12-03', 'April 2023', '2026-02-28'].sort(cmpDay), ['2026-02-28', '2026-12-03', '2027-01-01', '', 'April 2023']);
  assert.equal(cmpDay('', 'x'), 0);
  assert.ok(cmpDay('2026-12-03', '') < 0);
  assert.ok(cmpDay('', '2026-12-03') > 0);
  assert.equal(minDay('2027-01-01', '', '2026-12-03'), '2026-12-03');
  assert.equal(maxDay('2027-01-01', 'x', '2026-12-03'), '2027-01-01');
  assert.equal(minDay(), '');
  assert.equal(maxDay('', 'x'), '');
});

test('周年日：不晚于 day 的最近一个 / 晚于 day 的下一个；当天算「不晚于」不算「晚于」；2 月 29 日在平年是 2 月 28 日；不合法 → ""', () => {
  assert.equal(anniversaryOnOrBefore('07-14', '2026-12-03'), '2026-07-14');
  assert.equal(anniversaryOnOrBefore('12-25', '2026-12-03'), '2025-12-25');
  assert.equal(anniversaryOnOrBefore('12-03', '2026-12-03'), '2026-12-03');
  assert.equal(anniversaryAfter('12-03', '2026-12-03'), '2027-12-03');
  assert.equal(anniversaryAfter('07-14', '2026-12-03'), '2027-07-14');
  assert.equal(anniversaryAfter('12-25', '2026-12-03'), '2026-12-25');
  // 闰年那天开的卡
  assert.equal(anniversaryOnOrBefore('02-29', '2027-03-01'), '2027-02-28');
  assert.equal(anniversaryOnOrBefore('02-29', '2027-02-28'), '2027-02-28');
  assert.equal(anniversaryOnOrBefore('02-29', '2027-02-27'), '2026-02-28');
  assert.equal(anniversaryOnOrBefore('02-29', '2028-02-29'), '2028-02-29');
  assert.equal(anniversaryAfter('02-29', '2027-03-01'), '2028-02-29');
  assert.equal(anniversaryAfter('02-29', '2028-02-28'), '2028-02-29');
  assert.equal(anniversaryAfter('02-29', '2028-02-29'), '2029-02-28');
  for (const bad of ['', '7-14', '13-01', '00-10', '07-00', '07-32', 'xx-yy']) assert.equal(anniversaryOnOrBefore(bad, '2026-12-03'), '', bad);
  assert.equal(anniversaryAfter('07-14', 'nope'), '');
  assert.equal(anniversaryAfter('06-01', '2999-12-31'), '', '算出 3000 年');
  assert.equal(anniversaryOnOrBefore('06-01', '1900-01-15'), '', '算出 1899 年');
  assert.equal(monthDayOf('2024-02-29'), '02-29');
  assert.equal(monthDayOf('May 17, 2023'), '');
});

test('持有多久：{ years, months }（整月）；to 早于 from、不合法 → null', () => {
  assert.deepEqual(heldFor('2023-05-17', '2026-12-03'), { years: 3, months: 6 });
  assert.deepEqual(heldFor('2024-12-03', '2026-12-03'), { years: 2, months: 0 });
  assert.deepEqual(heldFor('2026-12-03', '2026-12-31'), { years: 0, months: 0 });
  assert.equal(heldFor('2026-12-04', '2026-12-03'), null);
  assert.equal(heldFor('', '2026-12-03'), null);
});

test('写法：2026年12月3日 / Dec 3, 2026（繁體和简体写法一样）；不带年份；年月；不合法的原样（导入的旧写法也看得到）', () => {
  assert.equal(fmtDate('2026-12-03'), '2026年12月3日');
  assert.equal(fmtDate('2026-12-03', 'zh-Hant-TW'), '2026年12月3日');
  assert.equal(fmtDate('2026-12-03', 'en'), 'Dec 3, 2026');
  assert.equal(fmtDate('2026-12-03', 'zh-Hans', { year: false }), '12月3日');
  assert.equal(fmtDate('2026-12-03', 'en', { year: false }), 'Dec 3');
  assert.equal(fmtDate('2027-01-01', 'en'), 'Jan 1, 2027');
  assert.equal(fmtDate('May 17, 2023', 'en'), 'May 17, 2023');
  assert.equal(fmtDate('', 'en'), '');
  assert.equal(fmtDate(/** @type {any} */ (null)), '');
  assert.equal(fmtMonth('2026-12-03'), '2026年12月');
  assert.equal(fmtMonth('2026-12-03', 'zh-Hant-TW'), '2026年12月');
  assert.equal(fmtMonth('2026-12-03', 'en'), 'Dec 2026');
  assert.equal(fmtMonth('x', 'en'), 'x');
});

test('本机的今天：夏令时换时间那天（23 / 25 小时）在几个时区里 0:30、23:30 都是那一天；加减日子、相差几天和时区无关', () => {
  assert.ok(isDay(todayDay()));
  const was = process.env.TZ;
  try {
    for (const tz of ['America/Los_Angeles', 'America/New_York', 'Europe/London', 'Australia/Sydney', 'Asia/Shanghai', 'UTC']) {
      process.env.TZ = tz;
      // 美国 2026-03-08、2026-11-01 换时间；欧洲 2026-03-29、10-25；澳洲 2026-04-05、10-04
      for (const day of ['2026-03-08', '2026-11-01', '2026-03-29', '2026-10-25', '2026-04-05', '2026-10-04']) {
        const [y, m, d] = day.split('-').map(Number);
        assert.equal(todayDay(new Date(y, m - 1, d, 0, 30)), day, `${tz} ${day} 0:30`);
        assert.equal(todayDay(new Date(y, m - 1, d, 23, 30)), day, `${tz} ${day} 23:30`);
        assert.equal(diffDays(addDays(day, -1), addDays(day, 1)), 2, `${tz} ${day}`);
      }
      assert.equal(diffDays('2026-03-01', '2026-04-01'), 31, tz);
      assert.equal(diffDays('2026-10-01', '2026-11-30'), 60, tz);
      assert.equal(addDays('2026-03-07', 2), '2026-03-09', tz);
      assert.equal(addDays('2026-10-31', 2), '2026-11-02', tz);
      assert.equal(addMonths('2026-03-08', 1), '2026-04-08', tz);
    }
  } finally { if (was === undefined) delete process.env.TZ; else process.env.TZ = was; }
});
