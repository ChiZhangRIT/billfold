// 概览的待办（core/overview.js 的 actionItems）：每一种什么时候列、前后几天的边界、排序（过了的在前）、页面写字用的 vars；
// 演示数据（tests/fixtures/demo.mjs）和 demo-state.json 是不是最新的。资料库换成编的，全是编的数据，日子都是传进去的
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { blankState, normalizeRecord, normalizeState, canon } from '../src/core/store.js';
import { useCatalog } from '../src/core/catalog.js';
import { addDays } from '../src/core/days.js';
import { actionItems, ITEM_KINDS, FEE_WITHIN, SAFE_WITHIN, REMIND_WITHIN, MISSED_WITHIN, PERK_WITHIN } from '../src/core/overview.js';
import { demoCatalog, demoState, demoStateText, DEMO_DAY } from './fixtures/demo.mjs';

useCatalog(demoCatalog);
after(() => useCatalog());

const DAY = '2026-12-03';

test('开户奖励已达标：只提示待到账，不按旧的达标截止或预计到账日催办；已到账后消失', () => {
  const s = stateOf([], [mkAcc({ id: 'a_met', name: '编的 Harbor', status: 'pending', bonus: { amount: 175, met: 'yes', paid: 'no', by: '2020-01-01', payBy: '2020-02-01' } })]);
  const items = actionItems(s, DAY).filter(i => i.id === 'a_met' && i.kind.startsWith('acc'));
  assert.deepEqual(items.map(i => [i.kind, i.date, i.vars.stage]), [['accBonus', '', 'qualified']]);
  s.data.accounts.a_met.bonus.paid = 'yes';
  assert.equal(actionItems(s, DAY).filter(i => i.id === 'a_met' && i.kind.startsWith('acc')).length, 0);
});
let seq = 0;
// v2 的记录（奖励里有 paid）：done: true 是到账了，写了奖励的是明确还没到；不然是 v1 的记录，没有到账日期的「已到账」会被当成推断、进复核
const v2 = (/** @type {any} */ b, /** @type {boolean} */ has) => ({ paid: b && b.done === true ? 'yes' : has ? 'no' : '', ...(b || {}) });
const mkCard = (f = {}) => normalizeRecord('cards', { id: 'c_t' + seq++, updatedAt: 1, ...f, sub: v2(f.sub, !!(f.sub && (f.sub.offer || f.sub.spend != null))) });
const mkAcc = (f = {}) => normalizeRecord('accounts', { id: 'a_t' + seq++, updatedAt: 1, ...f, bonus: v2(f.bonus, !!(f.bonus && (f.bonus.amount != null || f.bonus.req))) });
/** @param {any[]} cards @param {any[]} [accounts] */
function stateOf(cards, accounts = []) {
  const s = blankState();
  for (const c of cards) s.data.cards[c.id] = c;
  for (const a of accounts) s.data.accounts[a.id] = a;
  return s;
}
const kinds = (/** @type {any[]} */ items) => items.map(i => [i.kind, i.id]);
/** 安全关户的日子是 safe 的账户：开户日期倒推 180 天（奖励到账了） @param {string} id @param {string} safe @param {Record<string, any>} [f] */
const safeAcc = (id, safe, f = {}) => mkAcc({ id, name: id, openDate: addDays(safe, -180), bonus: { amount: 100, done: true }, ...f });

test('前后几天的界限', () => {
  assert.deepEqual([FEE_WITHIN, MISSED_WITHIN, SAFE_WITHIN, REMIND_WITHIN], [45, 30, 30, 30]);
  assert.deepEqual(ITEM_KINDS, ['subMissed', 'sub', 'subAsk', 'fee', 'accLate', 'accBonus', 'perk', 'safe', 'reminder', 'review']);
  assert.equal(PERK_WITHIN, 30);
});

test('sub / subMissed：在用的卡开卡奖励进行中（截止那天也算、没写截止的排最后）；过了截止 30 天以内还没到账；到账的、关了的、删了的不列', () => {
  const s = stateOf([
    mkCard({ id: 'c_soon', name: 'Soon', openDate: '2026-10-20', sub: { offer: '30k Hyatt Points', spend: 3000, months: 3, spent: 1000 } }),
    mkCard({ id: 'c_today', name: 'Today', openDate: '2026-09-03', sub: { offer: 'x', spend: 1000, months: 3, spent: 1000 } }),
    mkCard({ id: 'c_miss1', name: 'Miss1', openDate: '2026-09-02', sub: { offer: 'x', spend: 1000, months: 3 } }),
    mkCard({ id: 'c_miss30', name: 'Miss30', sub: { offer: 'x', spend: 1000, by: '2026-11-03' } }),
    mkCard({ id: 'c_miss31', name: 'Miss31', sub: { offer: 'x', spend: 1000, by: '2026-11-02' } }),
    mkCard({ id: 'c_nodate', name: 'NoDate', status: 'spending', sub: { offer: '80k points' } }),
    mkCard({ id: 'c_done', name: 'Done', sub: { offer: 'x', spend: 1000, by: '2026-12-20', done: true } }),
    mkCard({ id: 'c_closed', name: 'Closed', status: 'closed', sub: { offer: 'x', spend: 1000, by: '2026-12-20' } }),
    mkCard({ id: 'c_del', name: 'Del', deleted: true, sub: { offer: 'x', spend: 1000, by: '2026-12-20' } }),
    mkCard({ id: 'c_nosub', name: 'NoSub', openDate: '2026-11-01' }),
  ]);
  const items = actionItems(s, DAY);
  assert.deepEqual(kinds(items), [['subMissed', 'c_miss30'], ['subMissed', 'c_miss1'], ['sub', 'c_today'], ['sub', 'c_soon'], ['sub', 'c_nodate']]);
  const soon = items.find(i => i.id === 'c_soon');
  assert.deepEqual({ ...soon, vars: undefined }, { kind: 'sub', col: 'cards', id: 'c_soon', date: '2027-01-20', days: 48, vars: undefined });
  assert.deepEqual(soon.vars, { name: 'Soon', offer: '30k Hyatt Points', spend: '$3,000', spent: '$1,000', left: '$2,000', met: false, qualified: false, explicit: false, est: true, need: '', date: '2027年1月20日', days: 48, n: 48 });
  assert.deepEqual([items[2].vars.met, items[2].vars.left, items[2].days, items[2].vars.date], [true, '$0', 0, '12月3日'], '花够了等奖励到账；不是今年的才带年份');
  assert.deepEqual([items[0].days, items[0].vars.n], [-30, 30]);
  const nd = items.at(-1);
  assert.deepEqual([nd.date, nd.days, nd.vars.date, nd.vars.n, nd.vars.left, nd.vars.spend], ['', null, '', null, '', '']);
});

test('fee：在用的卡年费 45 天以内要扣（今天扣也算，刚开卡消费中的也算）；没有年费、关了的不列', () => {
  const s = stateOf([
    mkCard({ id: 'c_f45', name: 'F45', fee: 95, openDate: '2025-01-17' }),
    mkCard({ id: 'c_f46', name: 'F46', fee: 95, openDate: '2025-01-18' }),
    mkCard({ id: 'c_f0', name: 'F0', product: 'amex-marriott-brilliant', openDate: '2024-12-03' }),
    mkCard({ id: 'c_fs', name: 'FS', fee: 250, status: 'spending', openDate: '2025-12-10' }),
    mkCard({ id: 'c_free', name: 'Free', fee: 0, openDate: '2025-12-10' }),
    mkCard({ id: 'c_unknown', name: 'Unknown', openDate: '2025-12-10' }),
    mkCard({ id: 'c_closed', name: 'Closed', fee: 95, status: 'closed', openDate: '2025-12-10' }),
  ]);
  const items = actionItems(s, DAY);
  assert.deepEqual(kinds(items), [['fee', 'c_f0'], ['fee', 'c_fs'], ['fee', 'c_f45']]);
  assert.deepEqual(items.map(i => [i.date, i.days, i.vars.fee]), [['2026-12-03', 0, '$550'], ['2026-12-10', 7, '$250'], ['2027-01-17', 45, '$95']]);
  assert.equal(items[0].vars.name, 'F0');
});

test('accBonus：没关的账户开户奖励在等——「等待奖励入账」的一直列（没写截止的排最后）；正常持有写了金额的只在有截止、没过 30 天时列', () => {
  const s = stateOf([], [
    mkAcc({ id: 'a_pend', name: 'Pend', status: 'pending', bonus: { amount: 300, req: '直存 $500', by: '2026-12-31' } }),
    mkAcc({ id: 'a_wait', name: 'Wait', status: 'pending', bonus: { amount: 200 } }),
    mkAcc({ id: 'a_late', name: 'Late', status: 'pending', bonus: { by: '2026-06-01' } }),
    mkAcc({ id: 'a_open_by', name: 'OpenBy', bonus: { amount: 150, by: '2027-01-15' } }),
    mkAcc({ id: 'a_open_30', name: 'Open30', bonus: { amount: 150, by: '2026-11-03' } }),
    mkAcc({ id: 'a_open_31', name: 'Open31', bonus: { amount: 150, by: '2026-11-02' } }),
    mkAcc({ id: 'a_open_old', name: 'OpenOld', bonus: { amount: 150 } }),               // 从 Notion 搬来的老账户：不当成在等
    mkAcc({ id: 'a_done', name: 'Done', status: 'pending', bonus: { amount: 300, done: true } }),
    mkAcc({ id: 'a_closed', name: 'Closed', status: 'closed', bonus: { amount: 300, by: '2026-12-31' } }),
    mkAcc({ id: 'a_del', name: 'Del', status: 'pending', deleted: true, bonus: { amount: 300 } }),
  ]);
  const items = actionItems(s, DAY);
  assert.deepEqual(kinds(items), [['accBonus', 'a_late'], ['accBonus', 'a_open_30'], ['accBonus', 'a_pend'], ['accBonus', 'a_open_by'], ['accBonus', 'a_wait']]);
  assert.deepEqual(items[2].vars, { name: 'Pend', amount: '$300', req: '直存 $500', payBy: '', stage: 'meet', need: '', date: '12月31日', days: 28, n: 28 });
  assert.deepEqual([items[0].vars.stage, items[1].vars.stage, items[4].vars.stage], ['past', 'past', 'wait']);
  assert.deepEqual([items[0].vars.amount, items[0].col], ['', 'accounts'], '没写金额');
  assert.deepEqual([items[4].date, items[4].vars.date, items[4].days], ['', '', null], '等入账');
});

test('safe（关户提醒）：没关、有奖励记录的账户，已知持有期里最晚的那天 30 天以内要到、或者到了不到 30 天；没有奖励的、关了的不列', () => {
  const s = stateOf([], [
    safeAcc('a_s30', addDays(DAY, 30)),
    safeAcc('a_s31', addDays(DAY, 31)),
    safeAcc('a_s0', DAY),
    safeAcc('a_s29ago', addDays(DAY, -29)),
    safeAcc('a_s30ago', addDays(DAY, -30)),
    safeAcc('a_nobonus', addDays(DAY, 5), { bonus: {} }),
    safeAcc('a_closed', addDays(DAY, 5), { status: 'closed' }),
    safeAcc('a_pending', addDays(DAY, 4), { status: 'pending', bonus: { amount: 100, by: '2026-11-15' } }),
    safeAcc('a_90', addDays(DAY, 10), { safeDays: 90, openDate: addDays(DAY, -80) }),
  ]);
  const items = actionItems(s, DAY);
  assert.deepEqual(kinds(items), [['safe', 'a_s29ago'], ['accBonus', 'a_pending'], ['safe', 'a_s0'], ['safe', 'a_pending'], ['safe', 'a_90'], ['safe', 'a_s30']]);
  const s0 = items.find(i => i.id === 'a_s0');
  assert.deepEqual(s0.vars, { name: 'a_s0', which: 'own', terms: false, gap: '', bonus: '', date: '12月3日', days: 0, n: 0 }, '没记条款的持有要求；奖励到账了不另说');
  assert.equal(items.find(i => i.id === 'a_90').date, addDays(DAY, 10), '自己设的天数照改过的算');
  assert.equal(items.find(i => i.id === 'a_pending' && i.kind === 'safe').vars.bonus, 'pending', '等待奖励入账：奖励待到账');
});

test('关户提醒：条款的日子比自设的晚，按条款的；两个都过了 30 天不再列；进度待确认照实说，不猜成没到账', () => {
  const open = addDays(DAY, -180);
  const s = stateOf([], [
    // 自设今天满，条款要求 6 个月（还要等几天）：按条款的那天列，写是条款的
    mkAcc({ id: 'a_terms', name: 'T', openDate: '2026-06-20', bonus: { amount: 100, paid: 'no', met: 'yes', holdMonths: 6 } }),
    // 两个日子一样
    mkAcc({ id: 'a_both', name: 'B', openDate: open, safeDays: 180, bonus: { amount: 100, paid: 'yes', holdDays: 180 } }),
    // 自设早就满了、条款也满了 40 天：不列
    mkAcc({ id: 'a_old', name: 'O', openDate: '2025-03-04', bonus: { amount: 100, paid: 'yes', holdMonths: 19 } }),
    // 写了金额、没记进度：待确认，不是没到账
    mkAcc({ id: 'a_unk', name: 'U', openDate: open, bonus: { amount: 100, paid: '' } }),
  ]);
  const items = actionItems(s, DAY).filter(i => i.kind === 'safe');
  assert.deepEqual(items.map(i => i.id), ['a_both', 'a_unk', 'a_terms']);
  const t = items.find(i => i.id === 'a_terms');
  assert.deepEqual([t.date, t.vars.which, t.vars.terms, t.vars.bonus], ['2026-12-20', 'terms', true, 'pending'], '自设 12月17日满、条款 12月20日：按条款的；已达标待到账');
  assert.deepEqual([items[0].vars.which, items[0].vars.bonus], ['both', '']);
  assert.equal(items[1].vars.bonus, 'unknown');
});

test('reminder：卡、账户（关了的也算）上没做完的提醒，30 天以内要到或者已经过了；带着提醒的 key；删掉的卡上的不列', () => {
  const s = stateOf([
    mkCard({ id: 'c_r', name: 'R', status: 'closed', reminders: [
      { key: 'r_30', date: addDays(DAY, 30), text: '30 天后' },
      { key: 'r_31', date: addDays(DAY, 31), text: '31 天后' },
      { key: 'r_old', date: '2025-01-01', text: '很久以前' },
      { key: 'r_done', date: addDays(DAY, 2), text: '做完了', done: true },
      { key: 'r_nodate', date: '', text: '没写日期' },
    ] }),
    mkCard({ id: 'c_del', name: 'Del', deleted: true, reminders: [{ key: 'r_x', date: addDays(DAY, 1), text: 'x' }] }),
  ], [mkAcc({ id: 'a_r', bank: 'Some Bank', reminders: [{ key: 'r_today', date: DAY, text: '今天' }] })]);
  const items = actionItems(s, DAY);
  assert.deepEqual(items.map(i => [i.kind, i.col, i.id, i.key]), [['reminder', 'cards', 'c_r', 'r_old'], ['reminder', 'accounts', 'a_r', 'r_today'], ['reminder', 'cards', 'c_r', 'r_30']]);
  assert.deepEqual(items[0].vars, { name: 'R', text: '很久以前', date: '2025年1月1日', days: -701, n: 701 });
  assert.equal(items[1].vars.name, 'Some Bank', '账户没写名字：用银行');
});

test('排序：按日期（过了的在前），同一天按种类（subMissed、sub、fee、accBonus、safe、reminder），再按名字；没有日子的在最后', () => {
  const d = addDays(DAY, 10);
  const s = stateOf([
    mkCard({ id: 'c_b', name: 'beta', fee: 95, openDate: '2025-12-13', sub: { offer: 'x', spend: 100, by: d }, reminders: [{ key: 'r_1', date: d, text: 'r' }] }),
    mkCard({ id: 'c_a', name: 'Alpha', fee: 95, openDate: '2025-12-13' }),
    mkCard({ id: 'c_n', name: 'NoDate', sub: { offer: 'x' } }),
  ], [
    safeAcc('a_s', d, { name: 'Safe', status: 'pending', bonus: { amount: 1, by: d } }),
    mkAcc({ id: 'a_w', name: 'Wait', status: 'pending' }),
  ]);
  assert.deepEqual(kinds(actionItems(s, DAY)), [
    ['sub', 'c_b'], ['fee', 'c_a'], ['fee', 'c_b'], ['accBonus', 'a_s'], ['safe', 'a_s'], ['reminder', 'c_b'],
    ['sub', 'c_n'], ['accBonus', 'a_w'],
  ]);
  assert.deepEqual(actionItems(blankState(), DAY), []);
  assert.deepEqual(actionItems(s, 'not-a-day'), []);
});

test('vars 的日期按传进来的语言写（不是今年的带年份）；钱的写法三种语言一样', () => {
  const s = stateOf([mkCard({ id: 'c_1', name: 'Card', fee: 1250.5, openDate: '2025-01-09', reminders: [{ key: 'r_1', date: addDays(DAY, 5), text: 't' }] })]);
  const en = actionItems(s, DAY, 'en');
  assert.deepEqual(en.map(i => [i.kind, i.vars.date]), [['reminder', 'Dec 8'], ['fee', 'Jan 9, 2027']]);
  assert.equal(en[1].vars.fee, '$1,250.50');
  assert.deepEqual(actionItems(s, DAY, 'zh-Hant-TW').map(i => i.vars.date), ['12月8日', '2027年1月9日']);
  assert.deepEqual(actionItems(s, DAY).map(i => i.vars.date), ['12月8日', '2027年1月9日'], '默认简体');
});

// ---------- 演示数据 ----------
test('演示数据：概览的每一种待办都有，按日期排（没有日子的在后，「N 项要复核」在最后）', () => {
  const items = actionItems(demoState(), DEMO_DAY);
  assert.deepEqual(items.map(i => [i.kind, i.id, i.days]), [
    ['safe', 'a_demo_bmo_mm', -10],
    ['subMissed', 'c_demo_ink', -9],
    ['reminder', 'a_demo_ally_sav', -6],
    ['safe', 'a_demo_citi_chk', 4],
    ['perk', 'c_demo_hyatt', 17],
    ['reminder', 'c_demo_brilliant', 25],
    ['accBonus', 'a_demo_chase_chk', 28],
    ['fee', 'c_demo_brilliant', 37],
    ['sub', 'c_demo_hyatt', 48],
    ['subAsk', 'c_demo_store', null],
    ['accBonus', 'a_demo_sofi', null],
    ['review', '', null],
  ]);
  assert.equal(items.at(-1).vars.n, 2, '要复核的：很早以前的开卡奖励、正常持有的开户奖励，到账没有都不知道');
  assert.deepEqual(new Set(items.map(i => i.kind)), new Set(ITEM_KINDS.filter(k => k !== 'accLate')));
});

test('演示数据：整理过的（再整理一遍不变）；每次生成的一样；id、key 都是固定的编的', () => {
  const s = demoState();
  assert.equal(canon(normalizeState(s)), canon(s));
  assert.equal(demoStateText(), demoStateText());
  assert.ok(Object.keys(s.data.cards).every(id => id.startsWith('c_demo_')));
  assert.ok(Object.keys(s.data.accounts).every(id => id.startsWith('a_demo_')));
  assert.ok(Object.values(s.data.usage).every(u => u.id.startsWith('u_demo_') && s.data.cards[u.card]));
  const brilliant = s.data.cards.c_demo_brilliant;
  assert.deepEqual([...new Set(Object.values(s.data.usage).filter(u => u.card === brilliant.id).map(u => u.benefit))].sort(), ['dining', 'fna', 'ge']);
  assert.ok(s.data.cards.c_demo_deleted.deleted, '最近删除里有一张');
});

test('demo-state.json 是 demo.mjs 生成的最新的（改了 demo.mjs 跑一下 node tests/fixtures/demo.mjs）；截图工具 --state 要的形状', () => {
  const file = JSON.parse(readFileSync(new URL('./fixtures/demo-state.json', import.meta.url), 'utf8'));
  assert.deepEqual(Object.keys(file).sort(), ['app', 'data', 'settings', 'settingsAt', 'v']);
  assert.deepEqual([file.app, file.v], ['billfold', 2]);
  assert.equal(canon(normalizeState(file)), canon(demoState()), '跑一下 node tests/fixtures/demo.mjs');
});
