// 期（core/periods.js）：月、季、半年、年按自然日历（月底、闰年的 2 月、季度和半年的边界），卡年从周年日到下一个周年日的前一天
// （跨年、周年日当天、2 月 29 日开的卡在平年按 2 月 28 日），4 年一次没有固定的期、一次性是整段日子；前一期、哪天重置；
// 每一天都恰好在一期里、一期接一期不重不漏；夏令时那几天日子数不受影响。全是编的日期
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PERIODS, CATALOG_PERIODS, ANCHORED, estimatedReset, anchorOf, windowOf, prevWindow, resetOf } from '../src/core/periods.js';
import { PERIODS as STORE_PERIODS } from '../src/core/store.js';
import { addDays, diffDays } from '../src/core/days.js';

const W = (start, end) => ({ start, end });

test('PERIODS：从 store.js 再导出（整理自己加的福利用的是同一份）', () => {
  assert.equal(PERIODS, STORE_PERIODS);
  assert.deepEqual(PERIODS, ['month', 'quarter', 'half', 'year', 'cardYear', '4y', 'once']);
});

test('周年日：编辑里改过的 anniv → 开卡日期的月日 → ""；坏的 anniv 不算', () => {
  assert.equal(anchorOf({ anniv: '03-15', openDate: '2024-07-14' }), '03-15');
  assert.equal(anchorOf({ anniv: '', openDate: '2024-07-14' }), '07-14');
  assert.equal(anchorOf({ openDate: '2024-02-29' }), '02-29');
  assert.equal(anchorOf({ anniv: '02-29', openDate: '' }), '02-29');
  assert.equal(anchorOf({ anniv: '', openDate: '' }), '');
  assert.equal(anchorOf({ anniv: '', openDate: 'May 17, 2023' }), '', '导入时没认出来的日期');
  assert.equal(anchorOf({ anniv: '02-30', openDate: '2024-07-14' }), '07-14');
  assert.equal(anchorOf({ anniv: '7-14', openDate: '' }), '');
  assert.equal(anchorOf(null), '');
});

test('月：1 日到月底（31、30 天的月，2 月平年 28 天、闰年 29 天，2100 年不是闰年）；12 月在第二年的 1 月 1 日重置', () => {
  assert.deepEqual(windowOf('month', '2026-12-03'), W('2026-12-01', '2026-12-31'));
  assert.deepEqual(windowOf('month', '2026-01-31'), W('2026-01-01', '2026-01-31'));
  assert.deepEqual(windowOf('month', '2026-02-01'), W('2026-02-01', '2026-02-28'));
  assert.deepEqual(windowOf('month', '2028-02-29'), W('2028-02-01', '2028-02-29'));
  assert.deepEqual(windowOf('month', '2100-02-15'), W('2100-02-01', '2100-02-28'));
  assert.deepEqual(windowOf('month', '2026-04-30'), W('2026-04-01', '2026-04-30'));
  assert.equal(resetOf(windowOf('month', '2026-12-03')), '2027-01-01');
  assert.equal(resetOf(windowOf('month', '2026-01-31')), '2026-02-01');
  assert.equal(resetOf(windowOf('month', '2026-02-10')), '2026-03-01');
  assert.equal(resetOf(windowOf('month', '2028-02-29')), '2028-03-01');
});

test('季度：1–3、4–6、7–9、10–12 月，边界那天各在哪一季、哪天重置', () => {
  const q = d => windowOf('quarter', d);
  assert.deepEqual(q('2026-01-01'), W('2026-01-01', '2026-03-31'));
  assert.deepEqual(q('2026-03-31'), W('2026-01-01', '2026-03-31'));
  assert.deepEqual(q('2026-04-01'), W('2026-04-01', '2026-06-30'));
  assert.deepEqual(q('2026-06-30'), W('2026-04-01', '2026-06-30'));
  assert.deepEqual(q('2026-07-01'), W('2026-07-01', '2026-09-30'));
  assert.deepEqual(q('2026-09-30'), W('2026-07-01', '2026-09-30'));
  assert.deepEqual(q('2026-10-01'), W('2026-10-01', '2026-12-31'));
  assert.deepEqual(q('2026-12-31'), W('2026-10-01', '2026-12-31'));
  assert.deepEqual(q('2028-02-29'), W('2028-01-01', '2028-03-31'));
  assert.deepEqual(['2026-03-31', '2026-06-30', '2026-09-30', '2026-12-31'].map(d => resetOf(q(d))), ['2026-04-01', '2026-07-01', '2026-10-01', '2027-01-01']);
});

test('半年：1–6 月、7–12 月；年：自然年', () => {
  assert.deepEqual(windowOf('half', '2026-01-01'), W('2026-01-01', '2026-06-30'));
  assert.deepEqual(windowOf('half', '2026-06-30'), W('2026-01-01', '2026-06-30'));
  assert.deepEqual(windowOf('half', '2026-07-01'), W('2026-07-01', '2026-12-31'));
  assert.deepEqual(windowOf('half', '2026-12-31'), W('2026-07-01', '2026-12-31'));
  assert.equal(resetOf(windowOf('half', '2026-03-15')), '2026-07-01');
  assert.equal(resetOf(windowOf('half', '2026-12-03')), '2027-01-01');
  assert.deepEqual(windowOf('year', '2026-12-03'), W('2026-01-01', '2026-12-31'));
  assert.deepEqual(windowOf('year', '2028-02-29'), W('2028-01-01', '2028-12-31'));
  assert.equal(resetOf(windowOf('year', '2026-01-01')), '2027-01-01');
});

test('卡年：从不晚于这天的周年日到下一个周年日的前一天；周年日当天是新一期的第一天；跨年；没有 / 不对的周年日 → null', () => {
  const cy = (d, anchor) => windowOf('cardYear', d, { anchor });
  assert.deepEqual(cy('2026-12-03', '07-14'), W('2026-07-14', '2027-07-13'));
  assert.deepEqual(cy('2026-03-01', '07-14'), W('2025-07-14', '2026-07-13'), '还没到今年的周年日：上一个卡年');
  assert.deepEqual(cy('2026-07-14', '07-14'), W('2026-07-14', '2027-07-13'), '周年日当天');
  assert.deepEqual(cy('2026-07-13', '07-14'), W('2025-07-14', '2026-07-13'), '周年日前一天是上一期的最后一天');
  assert.deepEqual(cy('2026-12-31', '01-01'), W('2026-01-01', '2026-12-31'), '1 月 1 日开的卡就是自然年');
  assert.deepEqual(cy('2027-01-05', '12-20'), W('2026-12-20', '2027-12-19'), '跨年');
  assert.equal(resetOf(cy('2026-12-03', '07-14')), '2027-07-14');
  assert.equal(resetOf(cy('2026-12-03', '12-03')), '2027-12-03');
  assert.equal(cy('2026-12-03', ''), null);
  assert.equal(cy('2026-12-03', undefined), null);
  assert.equal(windowOf('cardYear', '2026-12-03'), null);
  for (const bad of ['13-01', '02-30', '04-31', '7-14', 'xx']) assert.equal(cy('2026-12-03', bad), null, bad);
});

test('账单年度（只给资料库）：App 不知道账单日，照卡年按周年日推算、重置日写「约」；没有周年日算不出；自己加的福利不能选', () => {
  for (const d of ['2026-12-03', '2026-07-14', '2026-07-13']) assert.deepEqual(windowOf('statementYear', d, { anchor: '07-14' }), windowOf('cardYear', d, { anchor: '07-14' }), d);
  assert.equal(windowOf('statementYear', '2026-12-03'), null);
  assert.ok(CATALOG_PERIODS.includes('statementYear'));
  assert.ok(!PERIODS.includes('statementYear'), '自己加的福利还是那几种');
  assert.deepEqual(ANCHORED, ['cardYear', 'statementYear']);
  assert.deepEqual(['statementYear', 'cardYear', 'year', ''].map(estimatedReset), [true, false, false, false]);
});

test('卡年：2 月 29 日开的卡，平年从 2 月 28 日开始、闰年从 2 月 29 日开始，一期接一期不重不漏', () => {
  const cy = d => windowOf('cardYear', d, { anchor: '02-29' });
  assert.deepEqual(cy('2026-12-03'), W('2026-02-28', '2027-02-27'));
  assert.deepEqual(cy('2027-02-27'), W('2026-02-28', '2027-02-27'));
  assert.deepEqual(cy('2027-02-28'), W('2027-02-28', '2028-02-28'));
  assert.deepEqual(cy('2028-02-28'), W('2027-02-28', '2028-02-28'));
  assert.deepEqual(cy('2028-02-29'), W('2028-02-29', '2029-02-27'));
  assert.equal(resetOf(cy('2027-06-01')), '2028-02-29');
  assert.equal(resetOf(cy('2028-06-01')), '2029-02-28');
  assert.deepEqual(windowOf('cardYear', '2026-12-03', { anchor: anchorOf({ anniv: '', openDate: '2024-02-29' }) }), W('2026-02-28', '2027-02-27'));
});

test('4 年一次没有固定的期（benefits.js 按上次用的那天算）；一次性是整段日子、不重置；不认识的期、不合法的日子 → null；最早、最晚的那个月也写得出来', () => {
  assert.equal(windowOf('4y', '2026-12-03'), null);
  assert.deepEqual(windowOf('once', '2026-12-03'), W('1900-01-01', '2999-12-31'));
  assert.equal(resetOf(windowOf('once', '2026-12-03')), null);
  assert.equal(windowOf('weekly', '2026-12-03'), null);
  assert.equal(windowOf('month', '2026-02-30'), null);
  assert.equal(windowOf('month', ''), null);
  assert.equal(windowOf('once', 'nope'), null);
  assert.equal(resetOf(null), null);
  assert.equal(resetOf(W('', '')), null);
  assert.deepEqual(windowOf('month', '2999-12-15'), W('2999-12-01', '2999-12-31'));
  assert.deepEqual(windowOf('year', '2999-06-01'), W('2999-01-01', '2999-12-31'));
  assert.equal(resetOf(windowOf('month', '2999-12-15')), null, '第二天不是能用的日子');
  assert.equal(windowOf('cardYear', '2999-12-03', { anchor: '07-14' }), null, '下一个周年日在 3000 年');
  assert.deepEqual(windowOf('month', '1900-01-15'), W('1900-01-01', '1900-01-31'));
});

test('前一期：月底、闰年、跨年、季度、半年、年、卡年（同一个周年日）；一次性、4 年、null、1900 年 1 月没有前一期', () => {
  assert.deepEqual(prevWindow('month', windowOf('month', '2026-03-15')), W('2026-02-01', '2026-02-28'));
  assert.deepEqual(prevWindow('month', windowOf('month', '2028-03-15')), W('2028-02-01', '2028-02-29'));
  assert.deepEqual(prevWindow('month', windowOf('month', '2027-01-10')), W('2026-12-01', '2026-12-31'));
  assert.deepEqual(prevWindow('quarter', windowOf('quarter', '2027-01-10')), W('2026-10-01', '2026-12-31'));
  assert.deepEqual(prevWindow('half', windowOf('half', '2026-12-03')), W('2026-01-01', '2026-06-30'));
  assert.deepEqual(prevWindow('year', windowOf('year', '2026-12-03')), W('2025-01-01', '2025-12-31'));
  assert.deepEqual(prevWindow('cardYear', windowOf('cardYear', '2026-12-03', { anchor: '07-14' }), { anchor: '07-14' }), W('2025-07-14', '2026-07-13'));
  assert.deepEqual(prevWindow('cardYear', W('2028-02-29', '2029-02-27'), { anchor: '02-29' }), W('2027-02-28', '2028-02-28'));
  assert.equal(prevWindow('cardYear', windowOf('cardYear', '2026-12-03', { anchor: '07-14' })), null, '没给周年日');
  assert.equal(prevWindow('once', windowOf('once', '2026-12-03')), null);
  assert.equal(prevWindow('4y', W('2026-01-01', '2029-12-31')), null);
  assert.equal(prevWindow('month', null), null);
  assert.equal(prevWindow('month', W('1900-01-01', '1900-01-31')), null);
});

test('每一天都恰好在一期里，一期接一期不重不漏：下一期从重置那天开始、前一期就是上一期（2023–2030 每一天；卡年试几个周年日）', () => {
  const cases = [['month'], ['quarter'], ['half'], ['year'], ['cardYear', '07-14'], ['cardYear', '02-29'], ['cardYear', '01-01'], ['cardYear', '12-31'], ['cardYear', '03-01']];
  for (const [period, anchor = ''] of cases) {
    const name = `${period} ${anchor}`;
    let win = windowOf(period, '2023-01-01', { anchor });
    assert.ok(win, name);
    for (let day = '2023-01-01'; day <= '2030-12-31'; day = addDays(day, 1)) {
      if (day > win.end) {
        const next = windowOf(period, day, { anchor });
        assert.equal(next.start, resetOf(win), `${name} ${day}`);
        assert.deepEqual(prevWindow(period, next, { anchor }), win, `${name} ${day}`);
        win = next;
      }
      assert.deepEqual(windowOf(period, day, { anchor }), win, `${name} ${day}`);
      assert.ok(win.start <= day && day <= win.end, `${name} ${day}`);
    }
  }
});

test('夏令时：换时间那几天在几个时区里，期的起止、长短、重置的日子都一样（按日子数算，不按 24 小时）', () => {
  const was = process.env.TZ;
  const snap = () => ({
    mar: windowOf('month', '2026-03-08'), nov: windowOf('month', '2026-11-01'), q1: windowOf('quarter', '2026-03-29'),
    cy: windowOf('cardYear', '2026-11-01', { anchor: '03-08' }), reset: resetOf(windowOf('month', '2026-10-25')),
  });
  try {
    process.env.TZ = 'UTC';
    const base = snap();
    assert.deepEqual(base, {
      mar: W('2026-03-01', '2026-03-31'), nov: W('2026-11-01', '2026-11-30'), q1: W('2026-01-01', '2026-03-31'),
      cy: W('2026-03-08', '2027-03-07'), reset: '2026-11-01',
    });
    for (const tz of ['America/Los_Angeles', 'America/New_York', 'Europe/London', 'Australia/Sydney', 'Asia/Shanghai']) {
      process.env.TZ = tz;
      assert.deepEqual(snap(), base, tz);
      // 美国 2026-03-08、2026-11-01 换时间；欧洲 2026-03-29、10-25；澳洲 2026-04-05、10-04
      for (const day of ['2026-03-08', '2026-11-01', '2026-03-29', '2026-10-25', '2026-04-05', '2026-10-04']) {
        const w = windowOf('month', day);
        assert.equal(diffDays(w.start, w.end) + 1, Number(w.end.slice(8)), `${tz} ${day}：这个月有几天`);
        assert.equal(diffDays(day, resetOf(w)), diffDays(day, w.end) + 1, `${tz} ${day}`);
      }
    }
  } finally { if (was === undefined) delete process.env.TZ; else process.env.TZ = was; }
});
