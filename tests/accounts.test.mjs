// 银行账户（core/accounts.js）：安全关户（和 Notion 的公式一样）、开户奖励、利率怎么写、列表的分组排序、编辑页的检查和保存、「标记为已到账」。
// 全是编的数据，日子都是传进去的
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { blankState, normalizeRecord, deletedRecord, canon, SAFE_DAYS } from '../src/core/store.js';
import { addDays } from '../src/core/days.js';
import { reqBody } from '../src/core/util.js';
import {
  ACCOUNT_STATUS, ACCOUNT_KINDS, liveAccounts, liveAccount, accountName, safeInfo, bonusInfo, rateText, accountSections, accountTotals,
  blankAccount, validateAccount, saveAccount, markBonusDone, bonusStage, setBonusStage, closeInfo, hasBonus, clearBonus,
} from '../src/core/accounts.js';
import { reviewItems, resolvePaid } from '../src/core/review.js';
import { demoState, DEMO_DAY } from './fixtures/demo.mjs';

const DAY = '2026-12-03';
const T0 = 1_800_000_000_000;
let clock = T0;
const now = () => (clock += 1000);
let seq = 0;
/** 编一个账户（整理过的） @param {Record<string, any>} [f] */
const mkAcc = (f = {}) => normalizeRecord('accounts', { id: 'a_t' + seq++, updatedAt: 1, ...f });
/** @param {any[]} accounts */
function stateOf(accounts) {
  const s = blankState();
  for (const a of accounts) s.data.accounts[a.id] = a;
  return s;
}
const idsOf = (/** @type {any[]} */ arr) => arr.map(a => a.id);

test('开户奖励进度：旧的未到账不猜达标；先达标、后到账，可以直接改回任一步，不影响其他奖励字段', () => {
  const a = mkAcc({ name: '编的 Harbor 账户', status: 'pending', bonus: { amount: 175, paid: 'no', promo: 'DEMO-HARBOR-17', req: '编的要求' } });
  const s = stateOf([a]);
  assert.equal(bonusStage(a), 'unknown');
  let r = setBonusStage(s, a.id, 'qualified', DAY, now());
  assert.deepEqual([r.bonus.met, r.bonus.paid, r.bonus.got, r.status, bonusInfo(r, DAY).state], ['yes', 'no', '', 'pending', 'qualified']);
  r = setBonusStage(s, a.id, 'received', DAY, now());
  assert.deepEqual([r.bonus.met, r.bonus.paid, r.bonus.got, r.status], ['yes', 'yes', DAY, 'open']);
  r = setBonusStage(s, a.id, 'qualified', DAY, now());
  assert.deepEqual([r.bonus.met, r.bonus.paid, r.bonus.got, r.status], ['yes', 'no', '', 'pending']);
  r = setBonusStage(s, a.id, 'unmet', DAY, now());
  assert.deepEqual([bonusStage(r), r.bonus.met, r.bonus.paid, r.bonus.got], ['unmet', 'no', 'no', '']);
  r = setBonusStage(s, a.id, 'unknown', DAY, now());
  assert.deepEqual([bonusStage(r), r.bonus.met, r.bonus.paid, r.bonus.promo, r.bonus.req], ['unknown', '', '', 'DEMO-HARBOR-17', '编的要求']);
  assert.equal(setBonusStage(s, a.id, 'bad', DAY, now()), null);
  const closed = mkAcc({ status: 'closed', bonus: { amount: 175, paid: 'no' } });
  s.data.accounts[closed.id] = closed;
  assert.equal(setBonusStage(s, closed.id, 'qualified', DAY, now()).status, 'closed');
});

test('旧版推断到账的账户只改要求时，不会顺便确认达标；可以明确改成待确认', () => {
  const a = mkAcc({ name: '编的 Harbor', check: ['paid'], bonus: { amount: 175, paid: 'yes', got: '', met: '' } });
  const s = stateOf([a]);
  const saved = saveAccount(s, { ...a, bonus: { ...a.bonus, req: '新的编造条件' } }, now());
  assert.equal(saved.bonus.met, '');
  assert.equal(bonusStage(saved), 'unknown');
  const reset = setBonusStage(s, a.id, 'unknown', DAY, now());
  assert.deepEqual([reset.bonus.paid, reset.bonus.met, reset.check], ['', '', []]);
});

// ---------- 安全关户 ----------
test('safeInfo：和 Notion 的公式一样——开户 + 180 天起可以安全关户；2026-12-03 时 2026-09-10 开户的是 2027-03-09 起、还差 96 天', () => {
  const a = mkAcc({ openDate: '2026-09-10' });
  assert.deepEqual(safeInfo(a, DAY), { kind: 'wait', date: '2027-03-09', days: 96 });
  assert.deepEqual(safeInfo(a, '2027-03-08'), { kind: 'wait', date: '2027-03-09', days: 1 });
  assert.deepEqual(safeInfo(a, '2027-03-09'), { kind: 'safe', date: '2027-03-09', days: 0 }, '满 180 天那天就能关');
  assert.deepEqual(safeInfo(a, '2027-04-01'), { kind: 'safe', date: '2027-03-09', days: -23 });
  assert.deepEqual(safeInfo(mkAcc({ openDate: '2027-09-14' }), '2027-12-01').date, '2028-03-12', '跨过闰年的 2 月 29 日');
  assert.deepEqual(safeInfo(mkAcc({ openDate: '2026-03-05' }), DAY).date, '2026-09-01', '按日子数，不按月');
});

test('safeInfo：天数能改；已关户是 closed；没填 / 填错开户日期是 unknown', () => {
  assert.deepEqual(safeInfo(mkAcc({ openDate: '2026-09-10', safeDays: 90 }), DAY), { kind: 'wait', date: '2026-12-09', days: 6 });
  assert.deepEqual(safeInfo(mkAcc({ openDate: '2026-09-10', safeDays: 30 }), DAY), { kind: 'safe', date: '2026-10-10', days: -54 });
  assert.equal(mkAcc({ safeDays: 0 }).safeDays, SAFE_DAYS, '整理时修好：范围外的按 180');
  assert.deepEqual(safeInfo(mkAcc({ status: 'closed', openDate: '2026-09-10', closeDate: '2026-11-30' }), DAY), { kind: 'closed', date: '2027-03-09', days: null });
  assert.deepEqual(safeInfo(mkAcc({ status: 'closed' }), DAY), { kind: 'closed', date: '', days: null });
  assert.deepEqual(safeInfo(mkAcc({}), DAY), { kind: 'unknown', date: '', days: null });
  assert.deepEqual(safeInfo(mkAcc({ openDate: '2026-02-30' }), DAY), { kind: 'unknown', date: '', days: null });
  assert.deepEqual(safeInfo({ status: 'open', openDate: '2026-09-10', safeDays: 'x' }, DAY), { kind: 'wait', date: '2027-03-09', days: 96 }, '没整理过的天数按 180');
});

// ---------- 开户奖励 ----------
test('bonusInfo：到账了 done；状态是等待奖励、或者写了金额没到账 → pending（有截止的算还剩几天）；有记录、到账不知道 → unknown；都没有 → none', () => {
  assert.deepEqual(bonusInfo(mkAcc({ status: 'pending', bonus: { amount: 300, req: '90 天内直存 $500', by: '2026-12-31' } }), DAY),
    { state: 'pending', amount: 300, req: '90 天内直存 $500', months: null, days: null, by: '2026-12-31', byKind: 'set', need: '', daysLeft: 28,
      payBy: '', payKind: '', payDays: null, payLeft: null, paid: 'no', got: '', check: false });
  assert.equal(bonusInfo(mkAcc({ status: 'pending' }), DAY).state, 'pending', '等待奖励入账：没写金额也是在等');
  assert.equal(bonusInfo(mkAcc({ bonus: { amount: 200 } }), DAY).state, 'pending');
  assert.equal(bonusInfo(mkAcc({ bonus: { amount: 0 } }), DAY).state, 'pending', '$0 也是写了');
  assert.equal(bonusInfo(mkAcc({ bonus: { req: '只写了要求' } }), DAY).state, 'unknown', '只写了要求：有奖励记录（和关户提醒一样），到账没有不知道 → 待确认，不是「没有」');
  assert.equal(bonusInfo(mkAcc({}), DAY).state, 'none');
  const done = bonusInfo(mkAcc({ status: 'pending', bonus: { amount: 300, done: true, got: '2026-11-30' } }), DAY);
  assert.deepEqual([done.state, done.paid, done.got, done.check], ['done', 'yes', '2026-11-30', false]);
  // 正常持有、写了金额、到账没有不知道（v2 的 paid ''）：待确认，不是在等
  assert.equal(bonusInfo(mkAcc({ bonus: { amount: 500, paid: '' } }), DAY).state, 'unknown');
  assert.equal(bonusInfo(mkAcc({ status: 'pending', bonus: { amount: 500, paid: '' } }), DAY).state, 'pending', '「等待奖励入账」本身就说明在等');
  // 达标截止和预计到账分开：开户 + 90 天达标，达标后 60 天内到账
  const two = bonusInfo(mkAcc({ status: 'pending', openDate: '2026-09-10', bonus: { amount: 600, days: 90, payDays: 60, paid: 'no' } }), DAY);
  assert.deepEqual([two.by, two.byKind, two.payBy, two.payKind, two.daysLeft, two.payLeft], ['2026-12-09', 'est', '2027-02-07', 'est', 6, 66]);
  assert.equal(bonusInfo(mkAcc({ status: 'pending', openDate: '2026-09-10', bonus: { amount: 600, days: 90, payDays: 60, paid: 'no' } }), '2027-02-17').state, 'pending', '旧的预计到账日不再决定状态');
  assert.deepEqual([bonusInfo(mkAcc({ bonus: { amount: 1, payBy: '2027-01-10', paid: 'no' } }), DAY).payBy, bonusInfo(mkAcc({ bonus: { amount: 1, payBy: '2027-01-10', paid: 'no' } }), DAY).payKind], ['2027-01-10', 'set']);
  assert.equal(bonusInfo(mkAcc({ bonus: { amount: 300, by: '2026-11-01' } }), DAY).daysLeft, -32);
  assert.deepEqual([bonusInfo(mkAcc({ bonus: { amount: 300, by: '下个月' } }), DAY).by, bonusInfo(mkAcc({ bonus: { amount: 300, by: '下个月' } }), DAY).daysLeft], ['', null]);
  assert.equal(bonusInfo(mkAcc({ status: 'closed', bonus: { amount: 300 } }), DAY).state, 'pending', '关了的照规则算（概览只看没关的）');
});

test('rateText：APY 写成「3.50% APY」（至少两位小数）；没有 APY 用补充说明；都没有是空的', () => {
  assert.equal(rateText(mkAcc({ apy: 3.5 })), '3.50% APY');
  assert.equal(rateText(mkAcc({ apy: 0.001 })), '0.001% APY');
  assert.equal(rateText(mkAcc({ apy: 0 })), '0.00% APY');
  assert.equal(rateText(mkAcc({ apy: 4.15, rateNote: '另有说明' })), '4.15% APY');
  assert.equal(rateText(mkAcc({ rateNote: ' 闲钱自动放进货币基金 ' })), '闲钱自动放进货币基金');
  assert.equal(rateText(mkAcc({})), '');
});

test('accountName：自己起的名字（去掉首尾空格），没有是空的（页面写「未命名账户」）；liveAccount / liveAccounts 不算删掉的', () => {
  assert.equal(accountName(mkAcc({ name: ' Total Checking ' })), 'Total Checking');
  assert.deepEqual([accountName(mkAcc({ bank: 'Chase' })), accountName(null)], ['', '']);
  const s = stateOf([mkAcc({ id: 'a_1' }), mkAcc({ id: 'a_2', deleted: true })]);
  assert.deepEqual(idsOf(liveAccounts(s)), ['a_1']);
  assert.deepEqual([liveAccount(s, 'a_1').id, liveAccount(s, 'a_2'), liveAccount(s, 'a_x'), liveAccount(s, 'hasOwnProperty')], ['a_1', null, null, null]);
  assert.deepEqual(ACCOUNT_STATUS, ['open', 'pending', 'closed']);
  assert.deepEqual(ACCOUNT_KINDS, ['checking', 'savings', 'cd', 'mm', 'brokerage', 'other']);
});

// ---------- 列表 ----------
test('accountSections：等待奖励的在最上面（达标截止早的在前）；正常持有的按银行分组（银行按名字、组里开户早的在前，写法不一样的同一家在一组）；已关户的关得晚的在前', () => {
  const s = stateOf([
    mkAcc({ id: 'a_p1', status: 'pending', bank: 'SoFi', openDate: '2026-11-05' }),                                  // 没写截止：在后
    mkAcc({ id: 'a_p2', status: 'pending', bank: 'Chase', openDate: '2026-10-02', bonus: { amount: 300, by: '2026-12-31' } }),
    mkAcc({ id: 'a_p3', status: 'pending', bank: 'Citi', openDate: '2026-11-01', bonus: { amount: 300, by: '2026-12-15' } }),
    mkAcc({ id: 'a_p4', status: 'pending', bank: 'BMO', openDate: '2026-10-01' }),                                   // 也没写截止，开户比 SoFi 早
    mkAcc({ id: 'a_o1', bank: 'Chase', name: 'Savings', openDate: '2026-10-02' }),
    mkAcc({ id: 'a_o2', bank: ' chase', name: 'Old Checking', openDate: '2015-01-01' }),
    mkAcc({ id: 'a_o3', bank: 'Ally Bank', openDate: '2023-04-12' }),
    mkAcc({ id: 'a_o4', bank: '', name: 'Cash box', openDate: '2020-01-01' }),
    mkAcc({ id: 'a_o5', bank: 'ALLY  bank', openDate: '' }),
    mkAcc({ id: 'a_c1', status: 'closed', bank: 'Wells Fargo', openDate: '2024-01-08', closeDate: '2024-08-15' }),
    mkAcc({ id: 'a_c2', status: 'closed', bank: 'BMO', openDate: '2021-01-08', closeDate: '2025-08-15' }),
    mkAcc({ id: 'a_c3', status: 'closed', bank: 'BMO', openDate: '2022-01-08' }),
    mkAcc({ id: 'a_del', bank: 'Chase', openDate: '2001-01-01', deleted: true }),
  ]);
  const r = accountSections(s);
  assert.deepEqual(idsOf(r.pending), ['a_p3', 'a_p2', 'a_p4', 'a_p1']);
  assert.deepEqual(r.open.map(g => [g.key, g.title, idsOf(g.accounts)]), [
    ['ally bank', 'Ally Bank', ['a_o3', 'a_o5']],
    ['chase', 'chase', ['a_o2', 'a_o1']],                                // 标题用组里第一个上写的
    ['', '', ['a_o4']],
  ]);
  assert.deepEqual(idsOf(r.closed), ['a_c2', 'a_c1', 'a_c3']);
  assert.deepEqual(accountTotals(s), { open: 5, pending: 4, closed: 3 });
  assert.deepEqual(accountSections(blankState()), { pending: [], open: [], closed: [] });
  assert.deepEqual(accountTotals(blankState()), { open: 0, pending: 0, closed: 0 });
});

// ---------- 编辑页 ----------
test('blankAccount：支票账户、正常持有、180 天；已经是整理过的样子；要写账户名或者银行', () => {
  const b = blankAccount();
  assert.deepEqual(b, {
    name: '', bank: '', ending: '', kind: 'checking', status: 'open', openDate: '', closeDate: '', apy: null, apyAt: '', rateNote: '', pubApy: null, pubApyAt: '', product: '', rateRegion: '', rateFollow: false, bankMode: '', safeDays: 180,
    bonus: { amount: null, req: '', months: null, days: null, basis: '', by: '', payBy: '', payDays: null, paid: '', got: '', ref: '', holdMonths: null, holdDays: null, holdNote: '', perks: [] }, fee: '', notes: '', reminders: [],
    src: null, check: [], hintsOff: [],
  });
  assert.equal(canon(normalizeRecord('accounts', { ...b, id: 'a_x', createdAt: 1, updatedAt: 1 })), canon({ ...b, id: 'a_x', createdAt: 1, updatedAt: 1 }));
  assert.deepEqual(validateAccount(b), { name: 'edit.err.accName' });
  assert.deepEqual(validateAccount({ ...b, bank: 'Chase' }), {});
  assert.deepEqual(validateAccount({ ...b, name: 'Checking' }), {});
  assert.notEqual(blankAccount().bonus, blankAccount().bonus);
});

test('validateAccount：日期、关户早于开户、利率（认 3.50% APY）、安全关户天数、开户奖励的金额和日期、提醒', () => {
  const ok = { ...blankAccount(), name: 'Checking' };
  assert.deepEqual(validateAccount({ ...ok, openDate: '2026-02-30', closeDate: 'x' }), { openDate: 'edit.err.date', closeDate: 'edit.err.date' });
  assert.deepEqual(validateAccount({ ...ok, openDate: '2026-09-10', closeDate: '2026-09-09' }), { closeDate: 'edit.err.accCloseBefore' });
  assert.deepEqual(validateAccount({ ...ok, openDate: '2026-09-10', closeDate: '2026-09-10' }), {});
  for (const apy of ['3.5', '3.50%', '3.50% APY', '3.50 apy', 0, '0.001', 100, '', null]) assert.deepEqual(validateAccount({ ...ok, apy }), {}, String(apy));
  for (const apy of ['abc', 'APY', '-1', 101, '3.5% 年利率']) assert.deepEqual(validateAccount({ ...ok, apy }), { apy: 'edit.err.apy' }, String(apy));
  for (const safeDays of ['0', 3651, '90.5', 'x']) assert.deepEqual(validateAccount({ ...ok, safeDays }), { safeDays: 'edit.err.safeDays' }, String(safeDays));
  for (const safeDays of ['', null, '1', 3650, '180']) assert.deepEqual(validateAccount({ ...ok, safeDays }), {}, String(safeDays));
  assert.deepEqual(validateAccount({ ...ok, bonus: { amount: '-300', by: '2026-13-01', got: 'soon' } }),
    { 'bonus.amount': 'edit.err.money', 'bonus.by': 'edit.err.date', 'bonus.got': 'edit.err.date' });
  assert.deepEqual(validateAccount({ ...ok, bonus: { amount: '$325', by: '2026-12-31', got: '' } }), {});
  assert.deepEqual(validateAccount({ ...ok, reminders: [{ text: '关户', date: '' }] }), { reminders: 'edit.err.remDate' });
  assert.deepEqual(validateAccount(undefined), { name: 'edit.err.accName' });
});

test('saveAccount 新建：id 是 a_ 开头的随机，createdAt = now；数读成数，天数空着是 180；改：createdAt 不变，没变不盖新时间，不认识的字段留着', () => {
  const s = blankState();
  const t1 = now();
  const rec = saveAccount(s, {
    ...blankAccount(), name: ' Total Checking ', bank: ' Chase ', ending: ' 7731 ', status: 'pending', openDate: '2026-10-02', apy: '0.01% APY', safeDays: '',
    bonus: { amount: '$300', req: ' 90 天内直存 $500 ', by: '2026-12-31', done: false, got: '' }, fee: '每月 $15\n有直存免 ', notes: ' 原样 ', kind: 'weird',
    reminders: [{ text: '看奖励到了没', date: '2027-01-15' }],
  }, t1);
  assert.match(rec.id, /^a_[a-z0-9]+$/);
  assert.equal(s.data.accounts[rec.id], rec);
  assert.deepEqual([rec.createdAt, rec.updatedAt], [t1, t1]);
  assert.deepEqual([rec.name, rec.bank, rec.ending, rec.kind, rec.status, rec.apy, rec.safeDays, rec.fee, rec.notes],
    ['Total Checking', 'Chase', '7731', 'other', 'pending', 0.01, 180, '每月 $15\n有直存免 ', ' 原样 ']);
  assert.deepEqual(rec.bonus, { amount: 300, req: '90 天内直存 $500', months: null, days: null, basis: '', by: '2026-12-31', payBy: '', payDays: null, paid: 'no', got: '', ref: '', holdMonths: null, holdDays: null, holdNote: '', perks: [] },
    '旧的写法 done: false 读成「还没到账」');
  assert.match(rec.reminders[0].key, /^r_/);
  // 别处加了不认识的字段；编辑页从打开时的样子改
  const draft = structuredClone(rec);
  s.data.accounts[rec.id] = normalizeRecord('accounts', { ...rec, futureField: 7, bonus: { ...rec.bonus, futureBonus: 'x' }, updatedAt: now() });
  const t2 = now();
  const ed = saveAccount(s, { ...draft, safeDays: '90', apy: 3.5 }, t2);
  assert.deepEqual([ed.id, ed.createdAt, ed.updatedAt, ed.safeDays, ed.apy, ed.futureField, ed.bonus.futureBonus], [rec.id, t1, t2, 90, 3.5, 7, 'x']);
  assert.equal(saveAccount(s, structuredClone(ed), now()), ed, '一样的：不盖新时间');
  assert.equal(saveAccount(s, { ...structuredClone(ed), apy: '3.50%', safeDays: 90, bonus: { ...ed.bonus, amount: '300' } }, now()), ed, '输入框的字和存的数一样');
  assert.equal(s.data.accounts[rec.id].updatedAt, t2);
});

test('saveAccount：有错、账户不在了 → null 不改。markBonusDone：到账、记今天，等待奖励的改成正常持有；标过的不动', () => {
  const s = blankState();
  const rec = saveAccount(s, { ...blankAccount(), name: 'Checking', status: 'pending', bonus: { amount: 200 } }, now());
  const before = canon(s);
  assert.equal(saveAccount(s, { ...rec, apy: 'lots' }, now()), null);
  assert.equal(saveAccount(s, { ...blankAccount(), id: 'a_nope', name: 'x' }, now()), null);
  assert.equal(saveAccount(s, 'junk', now()), null);
  assert.equal(canon(s), before);
  const done = markBonusDone(s, rec.id, DAY, now());
  assert.deepEqual([done.bonus.paid, done.bonus.got, done.status, done.bonus.amount], ['yes', DAY, 'open', 200]);
  assert.equal(markBonusDone(s, rec.id, '2027-01-01', now()), done, '标过的不动');
  const closed = saveAccount(s, { ...blankAccount(), name: 'Old', status: 'closed', bonus: { amount: 100 } }, now());
  assert.equal(markBonusDone(s, closed.id, DAY, now()).status, 'closed');
  assert.equal(markBonusDone(s, 'a_nope', DAY, now()), null);
  s.data.accounts[rec.id] = deletedRecord(s.data.accounts[rec.id], now());
  assert.equal(saveAccount(s, { ...done, name: '改名' }, now()), null, '编辑的时候在别的设备上删了');
  assert.equal(markBonusDone(s, rec.id, DAY, now()), null);
});

test('演示数据：三种状态、五种类型都有；等奖励的两个，快到 / 刚到持有期限的各一个，已关户的一个；开户奖励到账待确认、过了预计到账的各一个', () => {
  const s = demoState();
  assert.deepEqual(accountTotals(s), { open: 7, pending: 2, closed: 1 });
  assert.deepEqual([bonusInfo(s.data.accounts.a_demo_river, DEMO_DAY).state, bonusInfo(s.data.accounts.a_demo_chase_sav, DEMO_DAY).state], ['unknown', 'pending']);
  assert.deepEqual(new Set(liveAccounts(s).map(a => a.kind)), new Set(['checking', 'savings', 'cd', 'mm', 'brokerage']));
  const safe = liveAccounts(s).map(a => [a.id, safeInfo(a, DEMO_DAY)]).filter(([, x]) => x.days != null && Math.abs(x.days) <= 30).map(([id, x]) => [id, x.days]);
  assert.deepEqual(safe.sort(), [['a_demo_bmo_mm', -10], ['a_demo_citi_chk', 4]]);
  assert.equal(safeInfo(s.data.accounts.a_demo_bmo_mm, DEMO_DAY).date, addDays('2026-05-27', 180));
});

test('reqBody：去掉开头的「要求：」「Requirements:」（以前导入时存着），别的一个字不改', () => {
  assert.deepEqual(['要求：存入 $500', '要求: 存入 $500', ' 條件：存入 $500 ', 'Requirements: Deposit $500', 'Req. Deposit $500', '存入 $500（要求：有直存）', '', null].map(reqBody),
    ['存入 $500', '存入 $500', '存入 $500', 'Deposit $500', 'Req. Deposit $500', '存入 $500（要求：有直存）', '', '']);
});

test('「有没有奖励记录」账户页、关户提醒、复核一个口径：没有记录的都不说；待确认的进复核，在那里点「到了 / 没到」就去掉；不凭没写的几栏猜成在等或到了', () => {
  // 编的几种（Notion 导入的样子：Bonus Received 列没勾 = paid 'no'；没写奖励、没有 met）。[bonusInfo, 关户提醒, 进不进复核]
  const cases = [
    ['Notion 只有「没到账」、别的都没写', { status: 'open', bonus: { amount: null, req: '', paid: 'no', got: '' } }, ['none', '', false]],
    ['Notion「没到账」+ 只写了要求', { status: 'open', bonus: { amount: null, req: '开户后存满 $500', paid: 'no', got: '' } }, ['unknown', 'unknown', true]],
    ['已关户、只写了要求', { status: 'closed', closeDate: '2026-11-01', bonus: { amount: null, req: '开户后存满 $500', paid: 'no', got: '' } }, ['unknown', 'unknown', true]],
    ['只写了 Promo Code', { status: 'open', bonus: { amount: null, req: '', promo: 'SPRING', paid: '', got: '' } }, ['unknown', 'unknown', true]],
    ['写了金额、到账没记', { status: 'open', bonus: { amount: 200, req: '', paid: '', got: '' } }, ['unknown', 'unknown', true]],
    ['自己选了待确认（met 写过、是空的）', { status: 'open', bonus: { amount: null, req: '', met: '', paid: '', got: '' } }, ['unknown', 'unknown', true]],
    ['自己选了未达标、没写金额', { status: 'open', bonus: { amount: null, req: '', met: 'no', paid: 'no', got: '' } }, ['pending', 'pending', false]],
    ['选了待确认、说过没到账', { status: 'open', bonus: { amount: null, req: '', met: '', paid: 'no', got: '' } }, ['pending', 'pending', false]],
    ['等待奖励入账、什么都没写', { status: 'pending', bonus: { amount: null, req: '', paid: '', got: '' } }, ['pending', 'pending', false]],
    ['写了金额、没到账', { status: 'open', bonus: { amount: 200, req: '', paid: 'no', got: '' } }, ['pending', 'pending', false]],
    ['只记了已到账', { status: 'open', bonus: { amount: null, req: '', paid: 'yes', got: '2026-11-01' } }, ['done', '', false]],
    ['只写了附带的权益', { status: 'open', bonus: { amount: null, req: '', paid: '', got: '', perks: [{ name: '编的：免 ATM 费', months: 12, days: null }] } }, ['none', '', false]],
  ];
  const listed = (s, id) => reviewItems(s, DAY).some(r => (r.kind === 'paid' || r.kind === 'paidGuess') && r.id === id);
  for (const [name, f, [state, close, review]] of cases) {
    const a = mkAcc({ name, openDate: '2026-06-01', ...f });
    const b = bonusInfo(a, DAY), ci = closeInfo(a, DAY);
    assert.deepEqual([b.state, ci.bonus], [state, close], name);
    assert.equal(hasBonus(a), state !== 'none', `${name}：有没有记录和 bonusInfo 一致`);
    const s = blankState();
    s.data.accounts[a.id] = a;
    assert.equal(listed(s, a.id), review, `${name}：待确认的进「需要复核」`);
    if (!review) continue;
    // 复核里三个选择：「还没到账」→ 在等入账（去掉，关户提醒说待到账）；「已到账」→ 去掉、不再说；「不知道」→ 照旧待确认
    for (const [paid, after, closeAfter, still] of [['no', 'pending', 'pending', false], ['yes', 'done', '', false], ['', 'unknown', 'unknown', true]]) {
      const s2 = structuredClone(s);
      assert.ok(resolvePaid(s2, 'accounts', a.id, paid, DAY, now()), `${name}：点 ${paid || '不知道'}`);
      const a2 = s2.data.accounts[a.id];
      assert.deepEqual([bonusInfo(a2, DAY).state, closeInfo(a2, DAY).bonus, listed(s2, a2.id)], [after, closeAfter, still], `${name}：点 ${paid || '不知道'} 以后`);
    }
  }
  // 旧版推断的到账（只写了要求）：点「还没到账」以后在等入账，不再进复核（不会又变成一条「到账没有不知道」）
  const g = mkAcc({ name: '编的旧版推断', openDate: '2026-06-01', check: ['paid'], bonus: { amount: null, req: '开户后存满 $500', paid: 'yes', got: '' } });
  const sg = blankState();
  sg.data.accounts[g.id] = g;
  assert.ok(listed(sg, g.id));
  resolvePaid(sg, 'accounts', g.id, 'no', DAY, now());
  assert.deepEqual([bonusInfo(sg.data.accounts[g.id], DAY).state, listed(sg, g.id)], ['pending', false]);
});

test('编辑页把写过的开户奖励（金额、要求、Promo Code）全清空、进度留在待确认：就是没有奖励了，关户提醒、复核不再挂着；选了别的进度、原来就只有进度的照旧', () => {
  const s = blankState();
  const put = a => { s.data.accounts[a.id] = a; return a; };
  const a = put(mkAcc({ name: '编的清空', openDate: '2026-06-01', bonus: { amount: 200, req: '编的要求', met: 'no', paid: 'no', got: '' } }));
  const cleared = saveAccount(s, { ...a, bonus: { ...a.bonus, amount: '', req: '', met: '', paid: '' } }, now());
  assert.ok(cleared && !('met' in cleared.bonus), '没有奖励了：不留 met');
  assert.deepEqual([hasBonus(cleared), bonusInfo(cleared, DAY).state, closeInfo(cleared, DAY).bonus, reviewItems(s, DAY).some(r => r.id === a.id)], [false, 'none', '', false]);
  // 清空了金额、要求，可是明确选了未达标：照选的记（在等）
  const b = put(mkAcc({ name: '编的未达标', openDate: '2026-06-01', bonus: { amount: 200, req: '', met: 'no', paid: 'no', got: '' } }));
  const kept = saveAccount(s, { ...b, bonus: { ...b.bonus, amount: '' } }, now());
  assert.deepEqual([kept && kept.bonus.met, bonusInfo(kept, DAY).state], ['no', 'pending']);
  // 「等待奖励入账」的账户清空奖励、进度留在待确认：照旧待确认（状态本身说明在等，不删 met、不变成在等入账）
  const p = put(mkAcc({ name: '编的等待入账', openDate: '2026-06-01', status: 'pending', bonus: { amount: 150, req: '', met: '', paid: '', got: '' } }));
  const pk = saveAccount(s, { ...p, bonus: { ...p.bonus, amount: '' } }, now());
  assert.deepEqual([pk && 'met' in pk.bonus, bonusInfo(pk, DAY).state, closeInfo(pk, DAY).bonus], [true, 'unknown', 'unknown']);
  // 原来就只有自己选的待确认（没写金额的「等待奖励入账」标过又改回来）：原样保存不动
  const c = put(mkAcc({ name: '编的只有进度', openDate: '2026-06-01', bonus: { amount: null, req: '', met: '', paid: '', got: '' } }));
  const same = saveAccount(s, structuredClone(c), now());
  assert.equal(same, c, '内容没变：不盖新时间');
  assert.ok('met' in same.bonus && hasBonus(same));
});

test('clearBonus（「无开户奖励」）：整个开户奖励清空、记 none，关户提醒、复核都不再说；等待奖励入账的改成正常持有；编辑里又写了奖励就去掉 none', () => {
  const s = blankState();
  const a = mkAcc({ name: '编的账户', status: 'pending', openDate: '2026-06-01', check: ['paid'], bonus: { amount: null, req: '编的要求', promo: 'MADEUP', met: '', paid: 'no', got: '' } });
  s.data.accounts[a.id] = a;
  const out = clearBonus(s, a.id, now());
  assert.deepEqual([out.status, out.bonus.none, out.bonus.req, out.bonus.promo, 'met' in out.bonus, out.bonus.paid, out.check], ['open', true, '', undefined, false, '', []]);
  assert.deepEqual([hasBonus(out), bonusInfo(out, DAY).state, closeInfo(out, DAY).bonus, reviewItems(s, DAY).some(r => r.id === a.id)], [false, 'none', '', false]);
  assert.equal(clearBonus(s, 'a_gone', now()), null);
  const kept = saveAccount(s, { ...out, name: '编的账户（改名）' }, now());
  assert.equal(kept.bonus.none, true);
  const again = saveAccount(s, { ...kept, bonus: { ...kept.bonus, amount: '200', met: 'no', paid: 'no' } }, now());
  assert.ok(again && !('none' in again.bonus) && again.bonus.amount === 200);
});

test('说过「无开户奖励」、后来又在追踪（改成等待奖励入账、选了进度）：none 去掉，再导入 Notion 照样能补', () => {
  const s = blankState();
  const a = mkAcc({ name: '编的账户 E', status: 'open', openDate: '2025-02-06', bonus: { amount: 300, req: '编的要求', paid: 'no', got: '' } });
  s.data.accounts[a.id] = a;
  const cleared = clearBonus(s, a.id, now());
  const pending = saveAccount(s, { ...cleared, status: 'pending' }, now());
  assert.ok(pending && !('none' in pending.bonus), '改成等待奖励入账：在等这份奖励');
  const b = mkAcc({ name: '编的账户 F', status: 'open', openDate: '2025-02-06', bonus: { amount: 300, req: '', paid: 'no', got: '' } });
  s.data.accounts[b.id] = b;
  clearBonus(s, b.id, now());
  const staged = setBonusStage(s, b.id, 'qualified', DAY, now());
  assert.ok(staged && !('none' in staged.bonus) && staged.bonus.met === 'yes', '选了进度：在追踪');
});
