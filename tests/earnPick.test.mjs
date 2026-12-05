// 用哪张卡的第二版第 4 批（core/earn.js）：每期自己填的类别（轮换的要激活：已激活 / 待激活 / 没激活；自选的一直算到改，不分期的不沿用上一期）、
// 类别和渠道分开（指定渠道才有的倍数只写一句、不排名）、有条件的倍数写「满足条件可得」、上限（自己记的花了多少：用完了按下一条、没记照算、
// 上一期记的不算这一期、几条共用一个上限）、没连资料库的卡自己写攒点规则和积分（没写的不参与比较）、卡片页「怎么攒点」的每一期。
// 资料库换成编的卡（useCatalog），积分估值在设置里写死；日期一律传进去
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { normalizeState } from '../src/core/store.js';
import { useCatalog } from '../src/core/catalog.js';
import { bestCards, earnRows, pickOn, setPick, capOf, setCapUse, validateCapUse, suggestPeriod, rulesOf, programOf, saveEarnRule, setProgram, validateEarnRule, unrankedCount, ruleFor } from '../src/core/earn.js';
import { CARDS } from '../src/data/catalog.js';
import { product } from '../src/core/catalog.js';

const T0 = 1_800_000_000_000;
let clock = T0;
const now = () => (clock += 1000);
const P = (id, program, earn, f = {}) => ({
  id, issuer: 'chase', name: `Example ${id}`, short: id, network: 'visa', kind: 'personal', fee: 0, program,
  face: ['#222222', '#444444'], earn, benefits: [], perks: [], sources: [], verified: '', asOf: '2026-06', ...f,
});
useCatalog([
  P('t-rot', 'cash', [
    { key: 'rotating', rate: 5, cats: [], pick: { kind: 'rotating', per: 'quarter', activate: true }, limit: { usd: 1500, per: 'quarter' }, cap: 'first $1,500' },
    { rate: 3, cats: ['dining'] }, { rate: 1, cats: ['other'] },
  ]),
  P('t-choice', 'cash', [
    { key: 'choice3', rate: 3, cats: [], pick: { kind: 'choice', per: 'month', n: 1, keep: true, from: ['gas', 'online', 'dining', 'travel'] }, limit: { key: 'pool', usd: 2500, per: 'quarter' }, cap: 'shared $2,500' },
    { key: 'grocery2', rate: 2, cats: ['groceries'], limit: { key: 'pool', usd: 2500, per: 'quarter' }, cap: 'shared $2,500' },
    { rate: 1, cats: ['other'] },
  ]),
  P('t-portal', 'ur', [
    { rate: 8, cats: ['portal'], portal: true, note: 'issuer travel site' },
    { rate: 10, cats: ['hotels', 'carRental'], portal: true, note: 'airline hotel site' },
    { rate: 6, cats: ['dining'], cond: true, note: 'weekend nights' },
    { rate: 3, cats: ['hotels'] }, { rate: 2, cats: ['dining'] }, { rate: 1, cats: ['other'] },
  ]),
  // 账单年度的上限（Boundless 的 3x 那种）：起止 App 算不出来，用户照账单填
  P('t-stmt', 'marriott', [
    { key: 'everyday3', rate: 3, cats: ['groceries', 'gas', 'dining'], limit: { usd: 6000, per: 'statementYear' }, cap: 'statement year' }, { rate: 2, cats: ['other'] },
  ]),
  P('t-biz', 'ur', [
    { key: 'biz3', rate: 3, cats: ['travel', 'phone'], limit: { usd: 150000, per: 'cardYear' }, cap: 'card year' }, { rate: 1, cats: ['other'] },
  ]),
]);
after(() => useCatalog());

const card = (id, prod, f = {}) => ({ id, product: prod, status: 'active', updatedAt: T0, openDate: '2024-05-10', ...f });
function stateWith(cards) {
  const s = normalizeState({ app: 'billfold', v: 2, data: { cards: Object.fromEntries(cards.map(c => [c.id, c])) } });
  s.settings['cpp.ur'] = 2;
  return s;
}
const ruleOf = (s, id, key) => rulesOf(s.data.cards[id]).find(r => r.key === key);
const row = (s, cat, id, day) => bestCards(s, cat, day).find(r => r.card.id === id);

test('轮换的类别：没填 → 不算（按基础倍数）；填了这一季、已激活 → 5% 排名；上一季填的不沿用；待激活 → 「激活后可得」不排名；没激活 → 写一句、按基础', () => {
  const s = stateWith([card('c_r', 't-rot')]);
  assert.deepEqual([row(s, 'groceries', 'c_r', '2026-11-10').rate, row(s, 'groceries', 'c_r', '2026-11-10').maybe], [1, []]);
  assert.ok(setPick(s, 'c_r', 'rotating', { cats: ['groceries', 'amazon'], active: 'yes' }, '2026-11-10', now()));
  const p = pickOn(s.data.cards.c_r, ruleOf(s, 'c_r', 'rotating'), '2026-12-03');
  assert.deepEqual([p.win, p.pick.start, p.pick.cats, p.pick.active], [{ start: '2026-10-01', end: '2026-12-31' }, '2026-10-01', ['groceries', 'amazon'], 'yes']);
  assert.deepEqual([row(s, 'groceries', 'c_r', '2026-12-03').rate, row(s, 'groceries', 'c_r', '2026-12-03').rule.key], [5, 'rotating']);
  assert.equal(row(s, 'amazon', 'c_r', '2026-12-03').rate, 5);
  assert.equal(row(s, 'online', 'c_r', '2026-12-03').rate, 1, '填的是 amazon：网购（上级）不算');
  assert.equal(row(s, 'groceries', 'c_r', '2027-01-02').rate, 1, '下一季要重新填，不沿用');
  assert.equal(row(s, 'groceries', 'c_r', '2026-09-30').rate, 1, '上一季没填');
  setPick(s, 'c_r', 'rotating', { cats: ['groceries'], active: 'pending' }, '2027-01-02', now());
  const pend = row(s, 'groceries', 'c_r', '2027-01-15');
  assert.deepEqual([pend.rate, pend.maybe.map(m => [m.rate, m.why, m.cents])], [1, [[5, 'activate', 5]]]);
  setPick(s, 'c_r', 'rotating', { cats: ['groceries'], active: 'no' }, '2027-02-01', now());
  const no = row(s, 'groceries', 'c_r', '2027-02-01');
  assert.deepEqual([no.rate, no.maybe, no.skipped.map(x => x.why)], [1, [], ['notActive']]);
  assert.equal(s.data.cards.c_r.picks.filter(x => x.start === '2027-01-01').length, 1, '同一季又填了一次：换掉，不多一条');
  setPick(s, 'c_r', 'rotating', { cats: [] }, '2027-02-01', now());
  assert.equal(pickOn(s.data.cards.c_r, ruleOf(s, 'c_r', 'rotating'), '2027-02-01').pick, null, '清掉');
  assert.equal(setPick(s, 'c_r', 'nope', { cats: ['gas'] }, '2027-02-01', now()), null);
  assert.equal(setPick(s, 'c_r', 'rotating', { cats: ['gas'] }, 'soon', now()), null);
  assert.equal(setPick(s, 'c_r', 'rotating', { cats: ['gas'] }, '2027-02-01', now()).picks.at(-1).active, 'pending', '要激活的不写就是待激活');
});

test('自选的类别（keep）：选了一直算到改；改了从那天起按新的；选之前没有；只能选列表里的、最多 n 个；不用激活（一律 yes）；填 travel 酒店也算', () => {
  const s = stateWith([card('c_c', 't-choice')]);
  setPick(s, 'c_c', 'choice3', { cats: ['dining', 'gas', 'groceries'], active: 'no' }, '2026-03-01', now());
  const p = pickOn(s.data.cards.c_c, ruleOf(s, 'c_c', 'choice3'), '2026-12-03');
  assert.deepEqual([p.win, p.pick.start, p.pick.cats, p.pick.active], [null, '2026-03-01', ['dining'], 'yes'], 'groceries 不在列表里；n 是 1');
  assert.equal(row(s, 'dining', 'c_c', '2026-12-03').rate, 3);
  assert.equal(row(s, 'dining', 'c_c', '2026-02-28').rate, 1);
  setPick(s, 'c_c', 'choice3', { cats: ['travel'] }, '2026-11-17', now());
  assert.equal(row(s, 'dining', 'c_c', '2026-11-16').rate, 3);
  assert.equal(row(s, 'dining', 'c_c', '2026-11-17').rate, 1);
  assert.equal(row(s, 'hotels', 'c_c', '2026-12-03').rate, 3, '填了旅行：酒店（下级）也算');
  // 审查发现的：一直算到改的，过几天「清掉」——从那天起没有选，以前那些天照样按以前选的
  assert.ok(setPick(s, 'c_c', 'choice3', { cats: [] }, '2026-12-10', now()));
  assert.equal(pickOn(s.data.cards.c_c, ruleOf(s, 'c_c', 'choice3'), '2026-12-10').pick, null);
  assert.equal(row(s, 'hotels', 'c_c', '2026-12-10').rate, 1);
  assert.equal(row(s, 'hotels', 'c_c', '2026-12-03').rate, 3, '清掉以前那几天不变');
  setPick(s, 'c_c', 'choice3', { cats: ['gas'] }, '2026-12-20', now());
  assert.equal(row(s, 'gas', 'c_c', '2026-12-20').rate, 3, '清掉以后又选');
  const fresh = stateWith([card('c_n', 't-choice')]);
  const before = fresh.data.cards.c_n.updatedAt;
  setPick(fresh, 'c_n', 'choice3', { cats: [] }, '2026-12-10', now());
  assert.deepEqual([fresh.data.cards.c_n.picks, fresh.data.cards.c_n.updatedAt], [[], before], '从来没选过：清掉什么也不记');
});

test('上限：没记 → 照算，带着上限（每季度 $1,500、这一期、花了多少不知道）；记了用完 → 按下一条、写一句；上一期记的不算这一期；几条共用一个上限', () => {
  const s = stateWith([card('c_r', 't-rot'), card('c_c', 't-choice')]);
  setPick(s, 'c_r', 'rotating', { cats: ['gas'], active: 'yes' }, '2026-10-05', now());
  let r = row(s, 'gas', 'c_r', '2026-12-03');
  assert.deepEqual([r.rate, r.cap.usd, r.cap.per, r.cap.win.start, r.cap.spent, r.cap.full, r.cap.left], [5, 1500, 'quarter', '2026-10-01', null, false, null]);
  assert.ok(setCapUse(s, 'c_r', 'rotating', { spent: '$800' }, '2026-12-03', now()));
  assert.deepEqual([row(s, 'gas', 'c_r', '2026-12-03').cap.spent, row(s, 'gas', 'c_r', '2026-12-03').cap.left], [800, 700]);
  setCapUse(s, 'c_r', 'rotating', { spent: 1500 }, '2026-12-03', now());
  r = row(s, 'gas', 'c_r', '2026-12-03');
  assert.deepEqual([r.rate, r.cap, r.skipped.map(x => [x.rate, x.why])], [1, null, [[5, 'capFull']]], '用完了：按 1%');
  setCapUse(s, 'c_r', 'rotating', { spent: '', full: true }, '2026-12-03', now());
  assert.equal(row(s, 'gas', 'c_r', '2026-12-03').rate, 1, '没记数、点了用完了');
  setCapUse(s, 'c_r', 'rotating', { spent: 500, full: true }, '2026-12-03', now());
  const both = capOf(s.data.cards.c_r, ruleOf(s, 'c_r', 'rotating'), '2026-12-03');
  assert.deepEqual([both.spent, both.full, both.marked], [500, true, true], '记了花费又点了用完了：两样都留着（面板再打开还勾着）');
  setCapUse(s, 'c_r', 'rotating', { spent: 1600 }, '2026-12-03', now());
  assert.deepEqual([capOf(s.data.cards.c_r, ruleOf(s, 'c_r', 'rotating'), '2026-12-03').full, capOf(s.data.cards.c_r, ruleOf(s, 'c_r', 'rotating'), '2026-12-03').marked], [true, false], '花到了上限算用完，不算点了');
  setPick(s, 'c_r', 'rotating', { cats: ['gas'], active: 'yes' }, '2027-01-05', now());
  assert.deepEqual([row(s, 'gas', 'c_r', '2027-01-05').rate, row(s, 'gas', 'c_r', '2027-01-05').cap.spent], [5, null], '上一季记的不算这一季');
  setCapUse(s, 'c_r', 'rotating', { spent: '' }, '2027-01-05', now());
  assert.equal(s.data.cards.c_r.caps.rotating, undefined, '清掉');
  assert.equal(setCapUse(s, 'c_r', 'rotating', { spent: 'lots' }, '2027-01-05', now()), null);
  assert.equal(setCapUse(s, 'c_r', 'nope', { spent: 1 }, '2027-01-05', now()), null);
  // 共用的上限：记在 pool 下，两条都看它
  setPick(s, 'c_c', 'choice3', { cats: ['online'] }, '2026-01-01', now());
  setCapUse(s, 'c_c', 'pool', { spent: 2500 }, '2026-12-03', now());
  assert.deepEqual([row(s, 'online', 'c_c', '2026-12-03').rate, row(s, 'groceries', 'c_c', '2026-12-03').rate], [1, 1]);
  assert.equal(capOf(s.data.cards.c_c, ruleOf(s, 'c_c', 'grocery2'), '2026-12-03').key, 'pool');
});

test('卡年的上限按周年日分期；没有周年日（没填开卡日期）的算不出这一期：当不知道', () => {
  const s = stateWith([card('c_b', 't-biz'), card('c_x', 't-biz', { openDate: '' })]);
  const c = capOf(s.data.cards.c_b, ruleOf(s, 'c_b', 'biz3'), '2026-12-03');
  assert.deepEqual(c.win, { start: '2026-05-10', end: '2027-05-09' });
  setCapUse(s, 'c_b', 'biz3', { spent: 150000 }, '2026-12-03', now());
  assert.equal(row(s, 'travel', 'c_b', '2026-12-03').rate, 1);
  assert.equal(row(s, 'travel', 'c_b', '2027-05-10').rate, 3, '新的卡年');
  assert.deepEqual([capOf(s.data.cards.c_x, ruleOf(s, 'c_x', 'biz3'), '2026-12-03').win, setCapUse(s, 'c_x', 'biz3', { spent: 5 }, '2026-12-03', now())], [null, null]);
});

test('账单年度的上限（复查发现的：不能当卡年、也不能当自然年）：没填起止 → 起止日期待确认（照算、不知道花了多少）；照账单填了包括今天的起止才有这一期，过去了又待确认、带着上一期；起止不对的不收', () => {
  const s = stateWith([card('c_s', 't-stmt', { openDate: '2025-03-15' })]);
  const rule = ruleOf(s, 'c_s', 'everyday3');
  let c = capOf(s.data.cards.c_s, rule, '2026-12-03');
  assert.deepEqual([c.userPeriod, c.pending, c.win, c.spent, c.last], [true, true, null, null, null], '不按开卡周年日（3 月 15 日）、也不按 1 月 1 日自己推一期');
  let r = row(s, 'dining', 'c_s', '2026-12-03');
  assert.deepEqual([r.rate, r.cap.pending], [3, true], '起止不知道：照算，写「待确认」');
  assert.equal(setCapUse(s, 'c_s', 'everyday3', { spent: 100 }, '2026-12-03', now()), null, '没填起止不收');
  assert.deepEqual(['', '2026-01-01', '2026-02-30'].map(start => validateCapUse(rule, { start, end: '2026-12-31' }, '2026-12-03')), ['earn.err.capStart', null, 'earn.err.capStart']);
  assert.equal(validateCapUse(rule, { start: '2026-04-08', end: '' }, '2026-12-03'), 'earn.err.capEnd');
  assert.equal(validateCapUse(rule, { start: '2026-04-08', end: '2026-04-01' }, '2026-12-03'), 'earn.err.capOrder');
  assert.equal(validateCapUse(rule, { start: '2025-01-01', end: '2026-12-31' }, '2026-12-03'), 'earn.err.capLong');
  assert.equal(validateCapUse(rule, { start: '2025-04-08', end: '2026-04-07' }, '2026-12-03'), 'earn.err.capNow', '记的是这一期');
  assert.equal(validateCapUse(rule, { start: '2026-04-08', end: '2027-04-07', spent: 'lots' }, '2026-12-03'), 'earn.capErr');
  assert.ok(setCapUse(s, 'c_s', 'everyday3', { start: '2026-04-08', end: '2027-04-07', spent: '$4,500' }, '2026-12-03', now()));
  c = capOf(s.data.cards.c_s, rule, '2026-12-03');
  assert.deepEqual([c.pending, c.win, c.spent, c.left], [false, { start: '2026-04-08', end: '2027-04-07' }, 4500, 1500]);
  assert.deepEqual(s.data.cards.c_s.caps.everyday3, { start: '2026-04-08', end: '2027-04-07', spent: 4500, full: false });
  setCapUse(s, 'c_s', 'everyday3', { start: '2026-04-08', end: '2027-04-07', spent: 6000 }, '2026-12-03', now());
  r = row(s, 'dining', 'c_s', '2026-12-03');
  assert.deepEqual([r.rate, r.skipped.map(x => x.why)], [2, ['capFull']], '这个账单年度用完了：按 2x');
  c = capOf(s.data.cards.c_s, rule, '2027-04-08');
  assert.deepEqual([c.pending, c.win, c.spent, c.last], [true, null, null, { start: '2026-04-08', end: '2027-04-07' }], '那一期过去了：下一期的起止待确认');
  assert.equal(row(s, 'dining', 'c_s', '2027-04-08').rate, 3, '新的一期不知道花了多少：照算');
  assert.ok(setCapUse(s, 'c_s', 'everyday3', { start: '2027-04-08', end: '2028-04-06' }, '2027-04-08', now()), '只填起止、花费不知道也记着');
  assert.deepEqual(s.data.cards.c_s.caps.everyday3, { start: '2027-04-08', end: '2028-04-06', spent: null, full: false });
});

test('账单年度的建议起止（复查发现的：上一期过去一年以上时，推出来的那一期本身也过去了、存不了）：一年一年推到包括今天的那一期；闰年；没有上一期没有建议', () => {
  const last = { start: '2024-10-25', end: '2025-10-24' };
  assert.deepEqual(suggestPeriod(last, '2026-03-01'), { start: '2025-10-25', end: '2026-10-24' }, '过去不到一年：下一期');
  assert.deepEqual(suggestPeriod(last, '2026-12-03'), { start: '2026-10-25', end: '2027-10-24' }, '空了一整年：推到包括今天的那一期');
  assert.deepEqual(suggestPeriod({ start: '2019-01-05', end: '2020-01-04' }, '2026-12-03'), { start: '2026-01-05', end: '2027-01-04' }, '空了好几年');
  assert.deepEqual(suggestPeriod({ start: '2023-03-01', end: '2024-02-29' }, '2024-06-01'), { start: '2024-03-01', end: '2025-02-28' });
  assert.equal(suggestPeriod(null, '2026-12-03'), null);
  const s = stateWith([card('c_s', 't-stmt')]);
  const rule = ruleOf(s, 'c_s', 'everyday3');
  const sug = suggestPeriod(last, '2026-12-03');
  assert.equal(validateCapUse(rule, sug, '2026-12-03'), null, '推出来的那一期存得了');
});

test('第 4 批那几个提交按卡年记的上限（没有 end）：读成起止待确认，不拿以前记的花费、用完了算这一期', () => {
  const s = stateWith([card('c_s', 't-stmt', { caps: { everyday3: { start: '2026-10-20', spent: 6000, full: true } } })]);
  const c = capOf(s.data.cards.c_s, ruleOf(s, 'c_s', 'everyday3'), '2026-12-03');
  assert.deepEqual([c.pending, c.last, c.spent, c.full, c.marked], [true, null, null, false, false]);
  assert.equal(row(s, 'dining', 'c_s', '2026-12-03').rate, 3, '不当成用完了');
});

test('资料库里的 Boundless：3x 的 $6,000 上限是账单年度（照 Chase 奖励协议，出处写着），不是卡年、不是自然年', () => {
  const b = CARDS.find(c => c.id === 'chase-marriott-boundless').earn.find(r => r.key === 'everyday3');
  assert.deepEqual([b.limit.usd, b.limit.per], [6000, 'statementYear']);
  assert.ok(b.src.includes('https://asset.chase.com/content/dam/card/rulesregulations/en/RPA0513_Web.pdf'));
});

test('类别和渠道分开：直接订酒店按酒店的 3x，在指定渠道订的（10x、旅行网站 8x）只写一句、不排名；「指定渠道」这一类才排它们；有条件的写「满足条件可得」', () => {
  const s = stateWith([card('c_p', 't-portal')]);
  const h = row(s, 'hotels', 'c_p', '2026-12-03');
  assert.deepEqual([h.rate, h.channels.map(c => [c.rate, c.rule.note, c.cents])], [3, [[10, 'airline hotel site', 20], [8, 'issuer travel site', 16]]]);
  assert.deepEqual(row(s, 'flights', 'c_p', '2026-12-03').channels.map(c => c.rate), [8], '机票：只有旅行网站那一条（航空网站那条写的是酒店、租车）');
  assert.equal(row(s, 'dining', 'c_p', '2026-12-03').channels.length, 0);
  assert.equal(row(s, 'portal', 'c_p', '2026-12-03').rate, 8, '「指定渠道」只排发卡行旅行网站那一条：航空网站订酒店的 10x 不算');
  const d = row(s, 'dining', 'c_p', '2026-12-03');
  assert.deepEqual([d.rate, d.maybe.map(m => [m.rate, m.why])], [2, [[6, 'cond']]]);
  assert.equal(ruleFor(product('t-portal'), 'hotels').rate, 3);
});

test('没连资料库的卡：自己写攒点规则（倍数、类别、备注）和积分；写了的参与比较，没写的不参与（数出来，页面说一声）；连着资料库的不能写', () => {
  const s = stateWith([card('c_own', '', { name: '商场卡' }), card('c_none', '', { name: '没写规则的卡' }), card('c_cat', 't-rot')]);
  assert.equal(unrankedCount(s), 2);
  assert.equal(validateEarnRule({ rate: '5%', cats: ['dining'] }), null);
  assert.equal(validateEarnRule({ rate: '0', cats: ['dining'] }), 'earn.err.rate');
  assert.equal(validateEarnRule({ rate: '1.234', cats: ['dining'] }), 'earn.err.rate');
  assert.equal(validateEarnRule({ rate: 3, cats: ['nope'] }), 'earn.err.cats');
  const saved = saveEarnRule(s, 'c_own', null, { rate: '5%', cats: ['online', 'online', 'nope'], note: ' 店里的网站 ' }, now());
  const k = saved.earn[0].key;
  assert.match(k, /^er_/);
  assert.deepEqual([saved.earn[0].rate, saved.earn[0].cats, saved.earn[0].note], [5, ['online'], '店里的网站']);
  assert.equal(bestCards(s, 'online', '2026-12-03').some(r => r.card.id === 'c_own'), false, '还没选积分');
  setProgram(s, 'c_own', 'cash', now());
  assert.equal(programOf(s.data.cards.c_own), 'cash');
  saveEarnRule(s, 'c_own', null, { rate: 1, cats: ['other'] }, now());
  assert.deepEqual([row(s, 'online', 'c_own', '2026-12-03').rate, row(s, 'online', 'c_own', '2026-12-03').unit, row(s, 'dining', 'c_own', '2026-12-03').rate], [5, 'pct', 1]);
  assert.equal(unrankedCount(s), 1);
  saveEarnRule(s, 'c_own', k, { rate: 4, cats: ['online'] }, now());
  assert.equal(row(s, 'online', 'c_own', '2026-12-03').rate, 4);
  saveEarnRule(s, 'c_own', k, null, now());
  assert.equal(row(s, 'online', 'c_own', '2026-12-03').rate, 1);
  assert.deepEqual(earnRows(s, s.data.cards.c_own, '2026-12-03').map(r => [r.rate, r.unit, r.rule.cats]), [[1, 'pct', ['other']]]);
  assert.equal(saveEarnRule(s, 'c_cat', null, { rate: 2, cats: ['gas'] }, now()), null, '连着资料库的用资料库的');
  assert.equal(setProgram(s, 'c_own', 'no-such', now()), null);
  assert.equal(saveEarnRule(s, 'c_own', 'er_missing', { rate: 2, cats: ['gas'] }, now()), null);
});

test('卡片页「怎么攒点」：每期自己填的那条在最前面（这一期填了什么），带着上限和这一期记的花了多少；其余照旧', () => {
  const s = stateWith([card('c_r', 't-rot')]);
  setPick(s, 'c_r', 'rotating', { cats: ['gas'], active: 'yes' }, '2026-10-05', now());
  setCapUse(s, 'c_r', 'rotating', { spent: 300 }, '2026-12-03', now());
  const rows = earnRows(s, s.data.cards.c_r, '2026-12-03');
  assert.deepEqual(rows.map(r => r.rate), [5, 3, 1]);
  assert.deepEqual([rows[0].pick.win.start, rows[0].pick.pick.cats, rows[0].cap.spent, rows[0].cap.left], ['2026-10-01', ['gas'], 300, 1200]);
  assert.deepEqual([rows[1].pick, rows[1].cap], [null, null]);
  assert.equal(earnRows(s, s.data.cards.c_r).length, 3, '不给日子也能列（没有这一期）');
});
