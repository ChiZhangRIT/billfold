// 信用卡（core/cards.js）：名字 / 发卡行 / 年费 / 卡种跟着资料库、Chase 5/24、年费日期、开卡奖励、列表的分组排序、卡面、
// 编辑页的检查和保存、「更新已花」「标记为已到账」。资料库换成编的（tests/fixtures/demo.mjs 的 demoCatalog），全是编的数据，日子都是传进去的
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { blankState, normalizeRecord, deletedRecord, canon } from '../src/core/store.js';
import { useCatalog, issuer } from '../src/core/catalog.js';
import {
  CARD_STATUS, liveCards, openCards, liveCard, isOpen, cardName, cardShort, cardIssuer, issuerKeyOf, cardFee, isBusiness, counts524,
  cardFace, faceInk, endingText, status524, summary524, nextFee, subInfo, cardSections, cardTotals,
  blankCard, validateCard, saveCard, setSpent, markSubDone, setSubPaid, clearSub, feeSource, deadlineOf, moneyIn, numIn, remindersError, cleanReminders,
} from '../src/core/cards.js';
import { demoCatalog, demoState, DEMO_DAY } from './fixtures/demo.mjs';

useCatalog(demoCatalog);
after(() => useCatalog());

const DAY = '2026-12-03';
const T0 = 1_800_000_000_000;
let clock = T0;
const now = () => (clock += 1000);
let seq = 0;
/** 编一张卡（整理过的） @param {Record<string, any>} [f] */
const mkCard = (f = {}) => normalizeRecord('cards', { id: 'c_t' + seq++, updatedAt: 1, ...f });
/** 一份只有这些卡的数据 @param {any[]} cards */
function stateOf(cards) {
  const s = blankState();
  for (const c of cards) s.data.cards[c.id] = c;
  return s;
}
const idsOf = (/** @type {any[]} */ cards) => cards.map(c => c.id);

// ---------- 显示：自己写的优先，留空跟着资料库 ----------
test('名字、短名、发卡行：自己写的优先（去掉首尾空格），留空跟着资料库；资料库里没有这张 → \'\'', () => {
  const a = mkCard({ product: 'amex-marriott-brilliant' });
  assert.deepEqual([cardName(a), cardShort(a), cardIssuer(a)], ['Marriott Brilliant Card', 'Marriott Brilliant', issuer('amex').name]);
  const b = mkCard({ product: 'amex-marriott-brilliant', name: '  我的 Aspire ', issuer: ' 美国运通 ' });
  assert.deepEqual([cardName(b), cardShort(b), cardIssuer(b)], ['我的 Aspire', '我的 Aspire', '美国运通']);
  const c = mkCard({ product: 'newer-catalog-card' });                // 新版资料库才有的卡：认不出，不当错
  assert.deepEqual([cardName(c), cardShort(c), cardIssuer(c)], ['', '', '']);
  assert.equal(c.product, 'newer-catalog-card', 'product 原样留着');
  assert.deepEqual([cardName(null), cardIssuer(undefined), issuerKeyOf(null)], ['', '', '']);
});

test('issuerKeyOf：连着资料库用资料库的发卡行；自己写的认得出是哪家就和那家一组（整词比），认不出按 normName', () => {
  assert.equal(issuerKeyOf(mkCard({ product: 'citi-double-cash', issuer: 'Costco / 别的写法' })), 'citi');
  assert.equal(issuerKeyOf(mkCard({ issuer: 'Citi / Citibank' })), 'citi');
  assert.equal(issuerKeyOf(mkCard({ issuer: 'Barclays / JetBlue' })), 'barclays');
  assert.equal(issuerKeyOf(mkCard({ issuer: 'JPMorgan Chase' })), 'chase');
  assert.equal(issuerKeyOf(mkCard({ issuer: 'American Express' })), 'amex');
  assert.equal(issuerKeyOf(mkCard({ issuer: 'ＡＭＥＸ' })), 'amex', '全角');
  assert.equal(issuerKeyOf(mkCard({ issuer: 'Bank of America' })), 'boa');
  assert.equal(issuerKeyOf(mkCard({ issuer: 'Wells Fargo Bank' })), 'wf');
  assert.equal(issuerKeyOf(mkCard({ issuer: 'U.S. Bank' })), 'usbank', '资料库里还没有它的卡：认发卡行的键本身');
  assert.equal(issuerKeyOf(mkCard({ issuer: 'US Bank' })), 'usbank');
  assert.equal(issuerKeyOf(mkCard({ issuer: 'Synchrony Bank' })), 'synchrony');
  assert.equal(issuerKeyOf(mkCard({ issuer: 'Chase / Amazon' })), 'chase', '从左往右第一个对得上的');
  assert.equal(issuerKeyOf(mkCard({ issuer: 'Citizens Bank' })), 'citizens bank', '不是 Citi');
  assert.equal(issuerKeyOf(mkCard({ issuer: ' Alliant  Credit Union ' })), 'alliant credit union');
  assert.equal(issuerKeyOf(mkCard({ issuer: '   ' })), '');
});

test('年费、卡种：自己写的优先（0 也算写了），null 跟着资料库，资料库里没有 → 年费不知道（null）、当个人卡', () => {
  assert.equal(cardFee(mkCard({ product: 'amex-marriott-brilliant' })), 550);
  assert.equal(cardFee(mkCard({ product: 'amex-marriott-brilliant', fee: 0 })), 0, 'AU 卡写了 0');
  assert.equal(cardFee(mkCard({ product: 'amex-marriott-brilliant', fee: 450 })), 450);
  assert.equal(cardFee(mkCard({ name: '商店卡' })), null);
  assert.equal(cardFee(null), null);
  assert.equal(isBusiness(mkCard({ product: 'chase-ink-preferred' })), true);
  assert.equal(isBusiness(mkCard({ product: 'chase-ink-preferred', business: false })), false);
  assert.equal(isBusiness(mkCard({ product: 'amex-delta-platinum', business: true })), true);
  assert.equal(isBusiness(mkCard({ name: '商店卡' })), false);
  assert.equal(counts524(mkCard({ product: 'chase-ink-preferred' })), false);
  assert.equal(counts524(mkCard({ product: 'test-biz-report' })), true, '资料库写着 report524 的商业卡计入');
  assert.equal(counts524(mkCard({ business: true })), false);
  assert.equal(counts524(mkCard({ au: true })), true, 'AU 计入');
});

test('liveCards / openCards / liveCard / isOpen：删掉的不算；在用 = 正常持卡 + 刚开卡消费中', () => {
  const s = stateOf([mkCard({ id: 'c_a' }), mkCard({ id: 'c_s', status: 'spending' }), mkCard({ id: 'c_x', status: 'closed' }), mkCard({ id: 'c_d', deleted: true })]);
  assert.deepEqual(idsOf(liveCards(s)).sort(), ['c_a', 'c_s', 'c_x']);
  assert.deepEqual(idsOf(openCards(s)).sort(), ['c_a', 'c_s']);
  assert.equal(liveCard(s, 'c_x').id, 'c_x');
  assert.deepEqual([liveCard(s, 'c_d'), liveCard(s, 'c_nope'), liveCard(s, ''), liveCard(s, null), liveCard(s, 'toString')], [null, null, null, null, null]);
  assert.deepEqual([isOpen(s.data.cards.c_a), isOpen(s.data.cards.c_x), isOpen(s.data.cards.c_d), isOpen(null)], [true, false, false, false]);
  assert.deepEqual(CARD_STATUS, ['active', 'spending', 'closed']);
});

// ---------- Chase 5/24 ----------
test('5/24：和 Notion 的公式一样——开卡 + 24 个月出坑；计入的写还剩几个整月（不满一个月不算）；今天就是出坑日算已出', () => {
  // 计入和已出两种：2026-12-03 时 2026-05-12 开的卡「还剩 17 个月」，2019-03 开的「2021-03 出坑」
  assert.deepEqual(status524(mkCard({ openDate: '2026-05-12' }), DAY), { kind: 'in', drop: '2028-05-12', months: 17 });
  const old = status524(mkCard({ openDate: '2019-03-12' }), DAY);
  assert.deepEqual(old, { kind: 'out', drop: '2021-03-12', months: null });
  assert.equal(old.drop.slice(0, 7), '2021-03');
  assert.equal(status524(mkCard({ openDate: '2024-12-03' }), DAY).kind, 'out', '出坑日当天');
  assert.deepEqual(status524(mkCard({ openDate: '2024-12-04' }), DAY), { kind: 'in', drop: '2026-12-04', months: 0 }, '还差一天：0 个月');
  assert.equal(status524(mkCard({ openDate: '2026-12-03' }), DAY).months, 24, '今天开的卡');
  // 月底对齐：2/29 开的卡两年后的 2/28 出坑
  assert.equal(status524(mkCard({ openDate: '2024-02-29' }), '2026-02-27').kind, 'in');
  assert.deepEqual(status524(mkCard({ openDate: '2024-02-29' }), '2026-02-28'), { kind: 'out', drop: '2026-02-28', months: null });
});

test('5/24：AU 卡没出坑是 au（也写出坑日、还剩几个月），过了 24 个月是 out；关掉的卡照样算', () => {
  assert.deepEqual(status524(mkCard({ openDate: '2025-10-06', au: true }), DAY), { kind: 'au', drop: '2027-10-06', months: 10 });
  assert.deepEqual(status524(mkCard({ openDate: '2023-01-06', au: true }), DAY), { kind: 'out', drop: '2025-01-06', months: null });
  assert.deepEqual(status524(mkCard({ status: 'closed', openDate: '2025-02-17', closeDate: '2026-03-02' }), DAY), { kind: 'in', drop: '2027-02-17', months: 2 });
});

test('5/24：商业卡不计入（资料库的、自己标的；没填日期也是商业卡），除非 report524；个人卡没填 / 填错开卡日期是 unknown', () => {
  const biz = { kind: 'business', drop: '', months: null };
  assert.deepEqual(status524(mkCard({ product: 'chase-ink-preferred', openDate: '2026-08-24' }), DAY), biz);
  assert.deepEqual(status524(mkCard({ business: true, openDate: '2026-08-24' }), DAY), biz);
  assert.deepEqual(status524(mkCard({ product: 'chase-ink-preferred' }), DAY), biz);
  assert.equal(status524(mkCard({ product: 'chase-ink-preferred', business: false, openDate: '2026-08-24' }), DAY).kind, 'in', '自己改成个人卡');
  assert.equal(status524(mkCard({ product: 'test-biz-report', openDate: '2026-08-24' }), DAY).kind, 'in');
  const unknown = { kind: 'unknown', drop: '', months: null };
  assert.deepEqual(status524(mkCard({}), DAY), unknown);
  assert.deepEqual(status524(mkCard({ openDate: '2026-02-30' }), DAY), unknown);
  assert.deepEqual(status524(mkCard({ openDate: 'April 2023', au: true }), DAY), unknown);
});

test('summary524：计入的张数（不算 AU / 算上 AU）、按出坑日排的清单、哪天起不算 AU 的少于 5 张；删掉的、商业卡、已出的、不知道日期的不算', () => {
  const cards = [
    mkCard({ id: 'c_a', openDate: '2025-01-09' }),
    mkCard({ id: 'c_b', openDate: '2025-01-15' }),
    mkCard({ id: 'c_c', openDate: '2025-02-17', status: 'closed', closeDate: '2026-03-02' }),
    mkCard({ id: 'c_d', openDate: '2026-06-12' }),
    mkCard({ id: 'c_e', openDate: '2026-10-20', status: 'spending' }),
    mkCard({ id: 'c_au', openDate: '2024-12-20', au: true }),           // AU 比谁都早出坑：不影响「少于 5 张」那天
    mkCard({ id: 'c_biz', product: 'chase-ink-preferred', openDate: '2026-08-24' }),
    mkCard({ id: 'c_out', openDate: '2023-05-22' }),
    mkCard({ id: 'c_none' }),
    mkCard({ id: 'c_del', openDate: '2026-11-01', deleted: true }),
  ];
  const s = stateOf(cards);
  const r = summary524(s, DAY);
  assert.deepEqual([r.count, r.countAU, r.unknown], [5, 6, 1], 'c_none 缺开卡日期：另数');
  assert.deepEqual(r.rows.map(x => [x.card.id, x.drop, x.au]), [
    ['c_au', '2026-12-20', true], ['c_a', '2027-01-09', false], ['c_b', '2027-01-15', false],
    ['c_c', '2027-02-17', false], ['c_d', '2028-06-12', false], ['c_e', '2028-10-20', false],
  ]);
  assert.equal(r.under5, '2027-01-09');
  assert.equal(summary524(s, '2027-01-08').count, 5);
  assert.equal(summary524(s, '2027-01-09').count, 4, 'under5 那天起就是 4 张');
  assert.equal(summary524(s, '2027-01-09').under5, null);
  // 6 张：第二张出坑的那天
  const six = stateOf([...cards, mkCard({ id: 'c_f', openDate: '2026-11-30' })]);
  assert.deepEqual([summary524(six, DAY).count, summary524(six, DAY).under5], [6, '2027-01-15']);
  // 同一天出坑的按名字排
  const tie = summary524(stateOf([mkCard({ id: 'c_2', name: 'Beta', openDate: '2026-01-01' }), mkCard({ id: 'c_1', name: 'alpha', openDate: '2026-01-01' })]), DAY);
  assert.deepEqual(tie.rows.map(x => x.card.id), ['c_1', 'c_2']);
  assert.deepEqual(summary524(blankState(), DAY), { count: 0, countAU: 0, rows: [], under5: null, unknown: 0, unknownAU: 0 });
  // 缺开卡日期的：不当成 0，也不认定都计入——另数（AU 也算在里面，商业卡不算）
  const gaps = summary524(stateOf([...cards, mkCard({ id: 'c_x' }), mkCard({ id: 'c_y', au: true }), mkCard({ id: 'c_z', business: true }),
    mkCard({ id: 'c_old', status: 'closed', closeDate: '2019-03-17' }), mkCard({ id: 'c_recent', status: 'closed', closeDate: '2026-02-27' })]), DAY);
  assert.deepEqual([gaps.count, gaps.unknown, gaps.unknownAU], [5, 3, 1], 'AU 另数；关卡超过 24 个月的旧卡开卡不会更晚：已出，不算待确认；关卡不到 24 个月的照样待确认');
});

// ---------- 年费日期 ----------
test('nextFee：下一个周年日；今天就是周年日算今天，过了一天是明年；开卡当天和开卡以前是满一年那天', () => {
  const c = mkCard({ product: 'amex-marriott-brilliant', openDate: '2025-01-09' });      // 年费跟着资料库：$550
  assert.equal(nextFee(c, DAY), '2027-01-09');
  assert.equal(nextFee(c, '2027-01-08'), '2027-01-09');
  assert.equal(nextFee(c, '2027-01-09'), '2027-01-09', '今天就是周年日');
  assert.equal(nextFee(c, '2027-01-10'), '2028-01-09');
  const fresh = mkCard({ fee: 95, openDate: DAY });
  assert.equal(nextFee(fresh, DAY), '2027-12-03', '今天开的卡：第一年的年费已经在第一期账单上');
  assert.equal(nextFee(fresh, '2026-11-19'), '2027-12-03', '开卡日期写在今天以后');
  assert.equal(nextFee(mkCard({ fee: 95, openDate: '2025-01-09', anniv: '03-01' }), DAY), '2027-03-01', '自己写的周年日');
  assert.equal(nextFee(mkCard({ fee: 95, anniv: '12-03' }), DAY), DAY, '没填开卡日期、写了周年日');
  assert.equal(nextFee(mkCard({ fee: 95, openDate: '2024-02-29' }), DAY), '2027-02-28', '2/29 的周年日在平年是 2/28');
  assert.equal(nextFee(mkCard({ fee: 95, openDate: '2024-02-29' }), '2027-12-03'), '2028-02-29');
  assert.equal(nextFee(mkCard({ product: 'chase-hyatt', status: 'spending', openDate: '2026-10-20' }), DAY), '2027-10-20', '刚开卡消费中的照样扣');
});

test('nextFee：不扣的 → null（年费 0、不知道年费、关了、删了、不知道周年日）', () => {
  assert.equal(nextFee(mkCard({ product: 'amex-marriott-brilliant', fee: 0, openDate: '2025-01-09' }), DAY), null);
  assert.equal(nextFee(mkCard({ product: 'amex-blue-cash-everyday', openDate: '2025-01-09' }), DAY), null);
  assert.equal(nextFee(mkCard({ openDate: '2025-01-09' }), DAY), null);
  assert.equal(nextFee(mkCard({ product: 'amex-delta-platinum', status: 'closed', openDate: '2025-02-17' }), DAY), null);
  assert.equal(nextFee(mkCard({ fee: 95, openDate: '2025-02-17', deleted: true }), DAY), null);
  assert.equal(nextFee(mkCard({ fee: 95 }), DAY), null);
  assert.equal(nextFee(mkCard({ fee: 95, openDate: '2025-02-17' }), 'not-a-day'), null);
});

// ---------- 开卡奖励 ----------
test('subInfo：进行中——截止 = 开卡 + months 个月，还差多少、百分比（往下取整）、还剩几天；截止那天还算进行中，过了是 missed', () => {
  const c = mkCard({ openDate: '2026-10-20', sub: { offer: '30k Hyatt Points', spend: 3000, months: 3, spent: 1850 } });
  assert.deepEqual(subInfo(c, DAY), { state: 'active', offer: '30k Hyatt Points', req: '', spend: 3000, months: 3, days: null, by: '2027-01-20', byKind: 'est', need: '',
    spent: 1850, left: 1150, pct: 61, daysLeft: 48, paid: 'no', got: '', check: false, qualified: false, explicit: false });
  assert.deepEqual([subInfo(c, '2027-01-20').state, subInfo(c, '2027-01-20').daysLeft], ['active', 0]);
  assert.deepEqual([subInfo(c, '2027-01-21').state, subInfo(c, '2027-01-21').daysLeft], ['missed', -1], '明确记着没到账、过了截止：missed');
  // 到账没有不知道（paid ''）、过了截止：待确认（unknown），不说成「还没到账」
  const unknown = mkCard({ openDate: '2026-10-20', sub: { offer: 'x', spend: 3000, months: 3, paid: '' } });
  assert.deepEqual([subInfo(unknown, DAY).state, subInfo(unknown, '2027-01-21').state], ['active', 'unknown']);
  // 90 天和 3 个月：各算各的（开卡 2026-11-01：+90 天是 2027-01-30，+3 个月是 2027-02-01）
  const days = mkCard({ openDate: '2026-11-01', sub: { offer: 'x', spend: 4000, days: 90, paid: 'no' } });
  const months = mkCard({ openDate: '2026-11-01', sub: { offer: 'x', spend: 4000, months: 3, paid: 'no' } });
  assert.deepEqual([subInfo(days, DAY).by, subInfo(days, DAY).days, subInfo(months, DAY).by], ['2027-01-30', 90, '2027-02-01']);
  assert.deepEqual([subInfo(days, '2027-01-31').state, subInfo(months, '2027-01-31').state], ['missed', 'active']);
  // 起算日不清楚（批准、启用、账单日）：不估截止，要自己填（ask）；几年前的这种卡也不会一直「进行中」
  const ask = mkCard({ openDate: '2026-11-01', sub: { offer: 'x', spend: 4000, days: 90, basis: 'unclear', paid: '' } });
  assert.deepEqual([subInfo(ask, DAY).state, subInfo(ask, DAY).by, subInfo(ask, DAY).byKind], ['active', '', 'ask']);
  assert.equal(subInfo(ask, '2027-04-01').state, 'unknown', '开卡 + 90 天 + 60 天都过了：当期限已经过了');
  assert.equal(subInfo(mkCard({ ...ask, sub: { ...ask.sub, by: '2027-02-15' } }), DAY).byKind, 'set', '自己填了截止就用它');
  const byDate = mkCard({ openDate: '2026-10-20', sub: { offer: 'x', spend: 3000, months: 3, by: '2027-02-01' } });
  assert.equal(subInfo(byDate, DAY).by, '2027-02-01', '写了截止日期就用它');
  const monthEnd = mkCard({ openDate: '2026-08-31', sub: { offer: 'x', spend: 1000, months: 6 } });
  assert.equal(subInfo(monthEnd, DAY).by, '2027-02-28', '月底对齐');
});

test('subInfo：没记已花、花超了、差一点、没写要花多少、不知道开卡日期、要求是 0', () => {
  const base = { openDate: '2026-10-20' };
  const none = subInfo(mkCard({ ...base, sub: { offer: 'x', spend: 3000, months: 3 } }), DAY);
  assert.deepEqual([none.spent, none.left, none.pct], [null, 3000, 0]);
  const over = subInfo(mkCard({ ...base, sub: { offer: 'x', spend: 3000, months: 3, spent: 3500 } }), DAY);
  assert.deepEqual([over.state, over.left, over.pct], ['active', 0, 100], '花够了还没到账：还是进行中');
  assert.equal(subInfo(mkCard({ ...base, sub: { offer: 'x', spend: 3000, months: 3, spent: 2999.99 } }), DAY).pct, 99);
  const offerOnly = subInfo(mkCard({ ...base, sub: { offer: '80k points' } }), DAY);
  assert.deepEqual([offerOnly.state, offerOnly.by, offerOnly.left, offerOnly.pct, offerOnly.daysLeft], ['active', '', null, null, null]);
  const noOpen = subInfo(mkCard({ sub: { offer: 'x', spend: 1000, months: 3 } }), DAY);
  assert.deepEqual([noOpen.state, noOpen.by, noOpen.daysLeft], ['active', '', null]);
  const spendOnly = subInfo(mkCard({ ...base, sub: { spend: 500, months: 3 } }), DAY);
  assert.equal(spendOnly.state, 'active', '没写奖励、写了要求也算有');
  assert.deepEqual([subInfo(mkCard({ ...base, sub: { offer: 'x', spend: 0, months: 3 } }), DAY).pct], [100]);
});

test('subInfo：到账了是 done（还差 0、100%）；什么都没写是 none；到账了没写奖励也是 done', () => {
  const done = subInfo(mkCard({ openDate: '2026-10-20', sub: { offer: 'x', spend: 3000, months: 3, spent: 2000, done: true, got: '2026-12-01' } }), '2027-03-01');
  assert.deepEqual([done.state, done.left, done.pct, done.got, done.spent], ['done', 0, 100, '2026-12-01', 2000]);
  assert.equal(subInfo(mkCard({ openDate: '2026-10-20' }), DAY).state, 'none');
  assert.equal(subInfo(mkCard({ openDate: '2026-10-20', sub: { offer: '   ' } }), DAY).state, 'none');
  assert.equal(subInfo(mkCard({ sub: { done: true } }), DAY).state, 'done');
});

// ---------- 列表 ----------
/** 列表用的一组卡：几家发卡行、自己写的发卡行、没写发卡行的、没填日期的、关掉的、删掉的 */
function listState() {
  return stateOf([
    mkCard({ id: 'c_1', product: 'chase-freedom-flex', openDate: '2023-05-22' }),
    mkCard({ id: 'c_2', product: 'chase-aeroplan', openDate: '2021-01-10' }),
    mkCard({ id: 'c_3', product: 'chase-hyatt', status: 'spending', openDate: '2026-10-20' }),
    mkCard({ id: 'c_4', product: 'chase-ink-preferred' }),                                        // 没填日期：组里最后
    mkCard({ id: 'c_5', product: 'amex-marriott-brilliant', openDate: '2025-01-09' }),
    mkCard({ id: 'c_6', issuer: 'Citi / Citibank', name: 'Store Card', openDate: '2019-06-01' }),  // 自己写的发卡行认得出：和 Citi 的卡一组
    mkCard({ id: 'c_7', product: 'citi-double-cash', openDate: '2022-05-09' }),
    mkCard({ id: 'c_8', issuer: 'Alliant Credit Union', name: 'Cashback Visa', openDate: '2020-02-02' }),
    mkCard({ id: 'c_9', issuer: 'ALLIANT CREDIT UNION ', name: 'Signature Rewards', openDate: '2018-02-02' }),
    mkCard({ id: 'c_10', name: 'Mystery Card', openDate: '2024-01-01' }),                    // 没写发卡行：最后一组
    mkCard({ id: 'c_x1', product: 'amex-delta-platinum', status: 'closed', openDate: '2025-02-17', closeDate: '2026-03-02' }),
    mkCard({ id: 'c_x2', status: 'closed', name: 'Old', openDate: '2018-03-05', closeDate: '2020-09-30' }),
    mkCard({ id: 'c_x3', status: 'closed', name: 'No close date', openDate: '2019-08-19' }),
    mkCard({ id: 'c_x4', status: 'closed', name: 'Older, no dates' }),
    mkCard({ id: 'c_del', product: 'amex-delta-platinum', openDate: '2020-01-01', deleted: true }),
  ]);
}

test('cardSections 按发卡行：发卡行按名字排（没写发卡行的最后），组里开卡早的在前（没填日期的最后）；已关卡单独一组，关得晚的在前', () => {
  const { open, closed } = cardSections(listState());
  assert.deepEqual(open.map(g => [g.key, g.title, idsOf(g.cards)]), [
    ['alliant credit union', 'ALLIANT CREDIT UNION', ['c_9', 'c_8']],                  // 自己写的：标题用组里第一张上写的
    ['amex', issuer('amex').name, ['c_5']],
    ['chase', issuer('chase').name, ['c_2', 'c_1', 'c_3', 'c_4']],
    ['citi', issuer('citi').name, ['c_6', 'c_7']],
    ['', '', ['c_10']],
  ]);
  assert.deepEqual(idsOf(closed), ['c_x1', 'c_x2', 'c_x3', 'c_x4']);
  assert.deepEqual(cardSections(listState(), { group: 'whatever' }), cardSections(listState()), '认不出的分法按发卡行');
});

test('cardSections 按开卡时间：一组，新开的在前（没填日期的最后）；已关卡一样；没有在用的卡 → open 是空的', () => {
  const { open, closed } = cardSections(listState(), { group: 'opened' });
  assert.deepEqual(open.map(g => [g.key, g.title]), [['opened', '']]);
  assert.deepEqual(idsOf(open[0].cards), ['c_3', 'c_5', 'c_10', 'c_1', 'c_7', 'c_2', 'c_8', 'c_6', 'c_9', 'c_4']);
  assert.deepEqual(idsOf(closed), ['c_x1', 'c_x2', 'c_x3', 'c_x4']);
  assert.deepEqual(cardSections(blankState(), { group: 'opened' }), { open: [], closed: [] });
  const onlyClosed = stateOf([mkCard({ id: 'c_z', status: 'closed' })]);
  assert.deepEqual(cardSections(onlyClosed), { open: [], closed: [onlyClosed.data.cards.c_z] });
});

test('cardTotals：在用几张、在用的卡年费合计（跟着资料库的照算）、年费不知道的另数（不当成 0）、5/24', () => {
  const s = listState();
  const tot = cardTotals(s, DAY);
  assert.equal(tot.open, 10);
  assert.equal(tot.fees, 95 + 95 + 550, 'CSP、Boundless、Aspire；关掉的 Gold 不算');
  const unknown0 = tot.feeUnknown;
  assert.deepEqual(tot.s524, summary524(s, DAY));
  s.data.cards.c_2 = { ...s.data.cards.c_2, fee: 0 };                   // 改成 AU 那样写 0
  assert.equal(cardTotals(s, DAY).fees, 645);
  assert.deepEqual(cardTotals(blankState(), DAY), { open: 0, fees: 0, feeUnknown: 0, s524: { count: 0, countAU: 0, rows: [], under5: null, unknown: 0, unknownAU: 0 } });
  // 资料库没确认现行年费的卡（fee: null）、自己也没写：不当成 0，另数；自己写了 0 的照 0
  s.data.cards.c_mc = { ...s.data.cards.c_2, id: 'c_mc', product: 'micro-center-insider', fee: null, name: '', au: false, status: 'active' };
  const t2 = cardTotals(s, DAY);
  assert.deepEqual([t2.fees, t2.feeUnknown], [645, unknown0 + 1]);
  s.data.cards.c_mc = { ...s.data.cards.c_mc, fee: 0 };
  assert.deepEqual([cardTotals(s, DAY).fees, cardTotals(s, DAY).feeUnknown], [645, unknown0], '自己写了 0：就是 0');
});

// ---------- 卡面 ----------
test('cardFace：资料库的颜色 → 发卡行的颜色（另一头深一点）→ 灰；faceInk 按两头的亮度选深浅字；endingText 数字开头的加「…」', () => {
  assert.deepEqual(cardFace(mkCard({ product: 'amex-marriott-brilliant' })), ['#2f3d56', '#151d2c']);
  const chase = issuer('chase').color;
  const f = cardFace(mkCard({ issuer: 'Chase' }));
  assert.equal(f[0], chase);
  assert.match(f[1], /^#[0-9a-f]{6}$/);
  assert.notEqual(f[1], chase);
  assert.deepEqual(cardFace(mkCard({ issuer: 'Northwind Bank' })), ['#8e8e93', '#5c5c61']);
  assert.deepEqual(cardFace(null), ['#8e8e93', '#5c5c61']);
  assert.equal(faceInk(cardFace(mkCard({ product: 'amex-marriott-brilliant' }))), 'light', '深蓝：浅字');
  assert.equal(faceInk(cardFace(mkCard({ product: 'amex-delta-platinum' }))), 'dark', '金色：深字');
  assert.equal(faceInk(cardFace(mkCard({ product: 'capone-quicksilver' }))), 'dark', '白卡：深字');
  assert.equal(faceInk(['#fff', '#eee']), 'dark', '三位的写法');
  assert.equal(faceInk(['#111', '#000000']), 'light');
  assert.equal(faceInk(f), 'light');
  assert.deepEqual([faceInk(['oops']), faceInk(null), faceInk([])], ['light', 'light', 'light']);
  assert.deepEqual(['1357', ' 1234 ', '31000 · *0909', '*0909', 'AU-1', '', null].map(endingText), ['…1357', '…1234', '…31000 · *0909', '*0909', 'AU-1', '', '']);
});

// ---------- 编辑页 ----------
test('blankCard：连上选的资料库卡，年费、卡种 null（跟着资料库），正常持卡；没有 id。有资料库的卡就不用写名字', () => {
  const b = blankCard('amex-delta-platinum');
  assert.deepEqual(b, {
    product: 'amex-delta-platinum', name: '', issuer: '', bankMode: '', ending: '', status: 'active', openDate: '', closeDate: '', fee: null, business: null, count524: null, au: false, auNote: '', anniv: '',
    boost: null, sub: { offer: '', req: '', spend: null, months: null, days: null, basis: '', by: '', spent: null, paid: '', got: '', ref: '', holdMonths: null, holdDays: null, holdNote: '', perks: [] }, notes: '', hidden: [], extra: [], reminders: [],
    changes: [], src: null, check: [], hintsOff: [], opt: {}, picks: [], caps: {}, goals: [], earn: [], program: '',
  });
  assert.equal(canon(normalizeRecord('cards', { ...b, id: 'c_x', createdAt: 1, updatedAt: 1 })), canon({ ...b, id: 'c_x', createdAt: 1, updatedAt: 1 }), '已经是整理过的样子');
  assert.deepEqual(validateCard(b), {});
  assert.deepEqual(validateCard(blankCard()), { name: 'edit.err.name' });
  assert.deepEqual(validateCard({ ...blankCard(), name: '  ' }), { name: 'edit.err.name' });
  assert.deepEqual(validateCard({ ...blankCard(), name: '自己填的卡' }), {});
  assert.notEqual(blankCard().sub, blankCard().sub, '每次一份新的');
});

test('validateCard：日期、关卡早于开卡、年费、加成、周年日、开卡奖励的数、提醒；数可以是输入框里的字', () => {
  const ok = { ...blankCard('amex-delta-platinum') };
  assert.deepEqual(validateCard({ ...ok, openDate: '2026-02-30', closeDate: '2026/03/01' }), { openDate: 'edit.err.date', closeDate: 'edit.err.date' });
  assert.deepEqual(validateCard({ ...ok, openDate: '2026-03-02', closeDate: '2026-03-01' }), { closeDate: 'edit.err.closeBefore' });
  assert.deepEqual(validateCard({ ...ok, openDate: '2026-03-02', closeDate: '2026-03-02' }), {}, '同一天关的可以');
  assert.deepEqual(validateCard({ ...ok, closeDate: '2026-03-02' }), {}, '没填开卡日期不比');
  for (const fee of ['-5', -5, 'abc', '1,2,3x', NaN, Infinity]) assert.deepEqual(validateCard({ ...ok, fee }), { fee: 'edit.err.fee' }, String(fee));
  for (const fee of ['', '  ', null, undefined, 0, '0', '$1,250', 95.5]) assert.deepEqual(validateCard({ ...ok, fee }), {}, String(fee));
  assert.deepEqual(validateCard({ ...ok, boost: '1001' }), { boost: 'edit.err.boost' });
  assert.deepEqual(validateCard({ ...ok, boost: -1 }), { boost: 'edit.err.boost' });
  assert.deepEqual(validateCard({ ...ok, boost: '75%' }), {});
  assert.deepEqual(validateCard({ ...ok, anniv: '13-01' }), { anniv: 'edit.err.anniv' });
  assert.deepEqual(validateCard({ ...ok, anniv: '2-3' }), { anniv: 'edit.err.anniv' });
  assert.deepEqual(validateCard({ ...ok, anniv: '04-31' }), { anniv: 'edit.err.anniv' });
  assert.deepEqual(validateCard({ ...ok, anniv: '02-29' }), {});
  const sub = (s) => ({ ...ok, sub: { ...ok.sub, ...s } });
  assert.deepEqual(validateCard(sub({ spend: 'x', months: '2.5', by: '2026-13-01', spent: -1, got: 'yesterday' })),
    { 'sub.spend': 'edit.err.money', 'sub.months': 'edit.err.months', 'sub.by': 'edit.err.date', 'sub.spent': 'edit.err.money', 'sub.got': 'edit.err.date' });
  assert.deepEqual(validateCard(sub({ months: '0' })), { 'sub.months': 'edit.err.months' });
  assert.deepEqual(validateCard(sub({ months: 121 })), { 'sub.months': 'edit.err.months' });
  assert.deepEqual(validateCard(sub({ spend: '$6,000', months: '6', by: '2027-01-20', spent: '1850.5', got: '' })), {});
  assert.deepEqual(validateCard({ ...ok, reminders: [{ text: '打电话', date: '' }] }), { reminders: 'edit.err.remDate' });
  assert.deepEqual(validateCard({ ...ok, reminders: [{ text: '', date: '2026-02-30' }] }), { reminders: 'edit.err.remDate' });
  assert.deepEqual(validateCard({ ...ok, reminders: [{ text: '', date: '' }, null, { text: 'ok', date: '2026-12-20' }] }), {}, '全空的一行不算错');
  assert.deepEqual(validateCard(null), { name: 'edit.err.name' });
});

test('saveCard 新建：id 是 c_ 开头的随机，createdAt = now；一行的字去掉首尾空格，笔记原样；数读成数；提醒给 key、全空的扔掉', () => {
  const s = blankState();
  const t1 = now();
  const rec = saveCard(s, {
    ...blankCard('amex-marriott-brilliant'), ending: ' 1008 ', openDate: '2025-01-09', fee: '$550', boost: '0', status: 'weird',
    sub: { offer: ' 150k ', req: ' 6 个月内消费满 $6,000，另外加一张附卡 ', spend: '6,000', months: '6', by: '', spent: '', paid: '', got: '' },
    reminders: [{ text: ' 打电话问挽留 ', date: '2026-12-28' }, { text: '', date: '' }], notes: '  原样\n留着  ', id: '',
  }, t1);
  assert.match(rec.id, /^c_[a-z0-9]+$/);
  assert.equal(s.data.cards[rec.id], rec);
  assert.deepEqual([rec.createdAt, rec.updatedAt], [t1, t1]);
  assert.deepEqual([rec.product, rec.ending, rec.fee, rec.boost, rec.status, rec.notes], ['amex-marriott-brilliant', '1008', 550, null, 'active', '  原样\n留着  ']);
  assert.deepEqual(rec.sub, { offer: '150k', req: '6 个月内消费满 $6,000，另外加一张附卡', spend: 6000, months: 6, days: null, basis: '', by: '', spent: null, paid: '', got: '', ref: '', holdMonths: null, holdDays: null, holdNote: '', perks: [] },
    '要求：自己写的一句话，只去掉两头的空格');
  assert.equal(rec.reminders.length, 1);
  assert.match(rec.reminders[0].key, /^r_/);
  assert.deepEqual({ ...rec.reminders[0], key: 'k' }, { key: 'k', date: '2026-12-28', text: '打电话问挽留', done: false });
  assert.deepEqual([rec.hidden, rec.extra], [[], []]);
  const other = saveCard(s, { ...blankCard(), name: '另一张' }, now());
  assert.notEqual(other.id, rec.id);
});

test('saveCard 改：createdAt 不变；内容没变不盖新时间（输入框的字和存的数一样也算没变）；隐藏的福利、自己加的福利、不认识的字段留原来的', () => {
  const s = blankState();
  const t1 = now();
  const rec = saveCard(s, { ...blankCard('amex-marriott-brilliant'), openDate: '2025-01-09', fee: '550', reminders: [{ text: '问挽留', date: '2026-12-28' }] }, t1);
  const draft = structuredClone(rec);                                    // 编辑页打开时的样子
  // 编辑的时候：卡片页上隐藏了一项、加了一个自己的福利；新版 App 加了字段
  s.data.cards[rec.id] = normalizeRecord('cards', { ...rec, hidden: ['flight'], extra: [{ key: 'x_a', name: '自己的', value: 5, period: 'month' }], futureField: { keep: 1 },
    sub: { ...rec.sub, futureSub: 2 }, reminders: [{ ...rec.reminders[0], snooze: 3 }], updatedAt: now() });
  const t2 = now();
  const ed = saveCard(s, { ...draft, name: ' 我的 Aspire ', reminders: [{ ...draft.reminders[0], done: true }, { text: '新的', date: '2027-01-02' }] }, t2);
  assert.equal(ed.id, rec.id);
  assert.equal(ed.createdAt, t1);
  assert.equal(ed.updatedAt, t2);
  assert.equal(ed.name, '我的 Aspire');
  assert.deepEqual(ed.hidden, ['flight']);
  assert.deepEqual(ed.extra.map(x => x.key), ['x_a']);
  assert.deepEqual([ed.futureField, ed.sub.futureSub], [{ keep: 1 }, 2]);
  assert.deepEqual(ed.reminders.map(r => [r.key === rec.reminders[0].key, r.text, r.done, r.snooze]), [[true, '问挽留', true, 3], [false, '新的', false, undefined]]);
  // 再存一次一样的：不盖新时间，返回原来那条
  assert.equal(saveCard(s, structuredClone(ed), now()), ed);
  assert.equal(saveCard(s, { ...structuredClone(ed), fee: '$550.00', boost: '', sub: { ...ed.sub, spend: '' } }, now()), ed);
  assert.equal(s.data.cards[rec.id].updatedAt, t2);
});

test('saveCard：有错、要改的卡不在了（删掉了、根本没有）→ 什么也不改，返回 null', () => {
  const s = blankState();
  const rec = saveCard(s, { ...blankCard('amex-delta-platinum'), openDate: '2025-02-17' }, now());
  const before = canon(s);
  assert.equal(saveCard(s, { ...rec, openDate: '2025-02-30' }, now()), null);
  assert.equal(saveCard(s, { ...rec, product: '', name: '' }, now()), null);
  assert.equal(saveCard(s, { ...blankCard(), id: 'c_nope', name: 'x' }, now()), null);
  assert.equal(saveCard(s, null, now()), null);
  assert.equal(canon(s), before);
  s.data.cards[rec.id] = deletedRecord(rec, now());
  const gone = canon(s);
  assert.equal(saveCard(s, { ...rec, name: '改名' }, now()), null, '编辑的时候在别的设备上删了');
  assert.equal(canon(s), gone);
});

test('setSpent：读输入框的字（空的 = 没记）；数不对、卡不在了 → null 不改。markSubDone：到账、记今天，消费中的改成正常持卡；标过的不动', () => {
  const s = blankState();
  const id = saveCard(s, { ...blankCard('chase-hyatt'), status: 'spending', openDate: '2026-10-20', sub: { offer: 'x', spend: 3000, months: 3 } }, now()).id;
  assert.equal(setSpent(s, id, '1,234.5', now()).sub.spent, 1234.5);
  assert.equal(setSpent(s, id, 2000, now()).sub.spent, 2000);
  const t = s.data.cards[id].updatedAt;
  assert.equal(setSpent(s, id, '-1', now()), null);
  assert.equal(setSpent(s, id, 'abc', now()), null);
  assert.equal(setSpent(s, 'c_nope', 5, now()), null);
  assert.equal(s.data.cards[id].updatedAt, t, '没改');
  assert.equal(setSpent(s, id, 2000, now()).updatedAt, t, '一样的数不盖新时间');
  assert.equal(setSpent(s, id, '', now()).sub.spent, null);
  const done = markSubDone(s, id, DAY, now());
  assert.deepEqual([done.sub.paid, done.sub.got, done.status], ['yes', DAY, 'active']);
  assert.equal(markSubDone(s, id, '2027-01-01', now()), done, '标过的不动（不改原来记的到账日期）');
  // 三种都能记：没到（清掉到账日期）、不知道；旧版推断的复核项一起去掉
  assert.deepEqual([setSubPaid(s, id, 'no', DAY, now()).sub.paid, s.data.cards[id].sub.got], ['no', '']);
  s.data.cards[id] = { ...s.data.cards[id], check: ['paid', 'fee'] };
  const back = setSubPaid(s, id, '', DAY, now());
  assert.deepEqual([back.sub.paid, back.check], ['', ['fee']]);
  assert.deepEqual([setSubPaid(s, id, 'yes', '', now()).sub.got, setSubPaid(s, id, 'maybe', DAY, now())], ['', null], '老的奖励不知道哪天到的：不写日期');
  const closedId = saveCard(s, { ...blankCard('amex-delta-platinum'), status: 'closed' }, now()).id;
  assert.equal(markSubDone(s, closedId, DAY, now()).status, 'closed', '只有消费中的改状态');
  assert.equal(markSubDone(s, 'c_nope', DAY, now()), null);
});

test('编辑页交来的字：moneyIn / numIn 空的是 null、错的是 NaN；remindersError、cleanReminders', () => {
  assert.deepEqual(['', ' ', null, undefined].map(moneyIn), [null, null, null, null]);
  assert.deepEqual(['$1,234.567', 12.346, '0', 0].map(moneyIn), [1234.57, 12.35, 0, 0]);
  assert.ok([-1, '-1', 'x', NaN, Infinity].map(moneyIn).every(Number.isNaN));
  assert.equal(numIn('6', { min: 1, max: 120, int: true }), 6);
  assert.ok(Number.isNaN(numIn('6.5', { min: 1, max: 120, int: true })));
  assert.ok(Number.isNaN(numIn(200, { min: 1, max: 120 })));
  assert.equal(numIn(' ', { min: 1 }), null);
  assert.equal(remindersError('not an array'), null);
  const prev = [{ key: 'r_keep', date: '2026-12-01', text: '旧的', done: false, extra: 'x' }];
  const out = cleanReminders([{ key: 'r_keep', date: ' 2026-12-02 ', text: '改了', done: 1 }, { key: 'r_keep', date: '2026-12-03', text: '重了的 key' }, 'junk'], prev);
  assert.deepEqual(out[0], { key: 'r_keep', date: '2026-12-02', text: '改了', done: false, extra: 'x' });
  assert.notEqual(out[1].key, 'r_keep');
  assert.match(out[1].key, /^r_/);
  assert.equal(out.length, 2);
});

test('演示数据：5/24 是 5 张（算上 AU 6 张），2027-01-09 起降到 4 张；在用 10 张', () => {
  const s = demoState();
  const r = summary524(s, DEMO_DAY);
  assert.deepEqual([r.count, r.countAU, r.under5], [5, 6, '2027-01-09']);
  assert.ok(r.rows.some(x => x.card.status === 'closed'), '关掉的卡照样算');
  assert.equal(cardTotals(s, DEMO_DAY).open, 10);
  assert.deepEqual(new Set(liveCards(s).map(c => status524(c, DEMO_DAY).kind)), new Set(['in', 'au', 'business', 'out']));
});

// ---------- 年费是自己的还是跟着资料库、5/24 自己定、产品变更、复核项 ----------
test('年费：写了数（包括 0）就是自己的，资料库的年费改了也不变；空着跟着资料库；AU 空着当 0；资料库里没有的不知道', () => {
  const mine = mkCard({ product: 'amex-delta-platinum', fee: 0, sub: { paid: '' } });
  const follow = mkCard({ product: 'amex-delta-platinum', fee: null, sub: { paid: '' } });
  assert.deepEqual([feeSource(mine), cardFee(mine), feeSource(follow), cardFee(follow)], ['mine', 0, 'catalog', 325]);
  assert.deepEqual([feeSource(mkCard({ product: 'amex-delta-platinum', au: true, sub: { paid: '' } })), feeSource(mkCard({ name: 'x', sub: { paid: '' } }))], ['au', 'unknown']);
  // 资料库改了年费：自己写的不跟着变（关掉的卡写的是当时付的）
  useCatalog(demoCatalog.map(p => (p.id === 'amex-delta-platinum' ? { ...p, fee: 395 } : p)));
  try {
    assert.deepEqual([cardFee(mine), cardFee(follow), cardFee(mkCard({ product: 'amex-delta-platinum', fee: 250, status: 'closed', sub: { paid: '' } }))], [0, 395, 250]);
  } finally { useCatalog(demoCatalog); }
});

test('5/24：自己定了（count524）就照自己的——不计入的显示成不计入；计入的商业卡（会上个人报告的）也算进总数', () => {
  const biz = mkCard({ product: 'chase-ink-preferred', openDate: '2026-01-01', sub: { paid: '' } });
  assert.equal(status524(biz, DAY).kind, 'business');
  assert.equal(status524({ ...biz, count524: true }, DAY).kind, 'in');
  const personal = mkCard({ product: 'amex-delta-platinum', openDate: '2026-01-01', sub: { paid: '' } });
  assert.equal(status524({ ...personal, count524: false }, DAY).kind, 'business', '自己说不计入');
  assert.equal(summary524(stateOf([{ ...biz, count524: true }, personal]), DAY).count, 2);
});

test('产品变更：改了连着的资料库的卡、说是产品变更——记下哪天、从哪张换过来；开卡日期不动。只是改正（原来连错了）不记', () => {
  const s = blankState();
  const id = saveCard(s, { ...blankCard('chase-hyatt'), openDate: '2024-10-15', ending: '3141' }, now()).id;
  const pc = saveCard(s, { ...s.data.cards[id], product: 'amex-delta-platinum', change: { date: '2026-11-01', note: ' 打电话升级 ' } }, now());
  assert.deepEqual([pc.product, pc.openDate, pc.changes.length], ['amex-delta-platinum', '2024-10-15', 1]);
  assert.deepEqual({ ...pc.changes[0], key: 'k' }, { key: 'k', date: '2026-11-01', from: 'chase-hyatt', fromName: '', note: '打电话升级' });
  const fix = saveCard(s, { ...s.data.cards[id], product: 'chase-aeroplan' }, now());
  assert.deepEqual([fix.product, fix.changes.length], ['chase-aeroplan', 1], '改正：只换卡，不多记一条');
  assert.deepEqual(validateCard({ ...s.data.cards[id], change: { date: 'soon' } }), { change: 'edit.err.changeDate' });
});

test('复核项（check）：编辑页改了到账去掉 paid、改了年费去掉 fee、换了资料库的卡去掉 link；页面给了 check 就照页面的', () => {
  const s = blankState();
  const id = saveCard(s, { ...blankCard('amex-delta-platinum'), openDate: '2022-09-14', sub: { offer: '60k', paid: 'yes' } }, now()).id;
  s.data.cards[id] = { ...s.data.cards[id], check: ['fee', 'link', 'paid'] };
  assert.deepEqual(saveCard(s, { ...s.data.cards[id], notes: '改了笔记' }, now()).check, ['fee', 'link', 'paid'], '没动这几项：留着');
  assert.deepEqual(saveCard(s, { ...s.data.cards[id], sub: { ...s.data.cards[id].sub, paid: 'no' } }, now()).check, ['fee', 'link']);
  assert.deepEqual(saveCard(s, { ...s.data.cards[id], fee: '325' }, now()).check, ['link']);
  assert.deepEqual(saveCard(s, { ...s.data.cards[id], check: [] }, now()).check, [], '页面上点了「就跟着资料库」「没连错」：页面给的为准');
});

test('deadlineOf：写明的 → set；开卡 + 天数 / 月数 → est（月底对齐）；起算日不清楚 → ask（late 是最晚也该过了的那天）；没有期限 → \'\'', () => {
  assert.deepEqual(deadlineOf({ by: '2027-01-27', days: 90 }, '2026-10-23'), { by: '2027-01-27', kind: 'set', late: '', need: '' });
  assert.deepEqual(deadlineOf({ days: 90 }, '2026-10-23'), { by: '2027-01-21', kind: 'est', late: '', need: '' });
  assert.deepEqual(deadlineOf({ months: 3 }, '2026-11-30'), { by: '2027-02-28', kind: 'est', late: '', need: '' });
  assert.deepEqual(deadlineOf({ days: 90, basis: 'unclear' }, '2026-10-23'), { by: '', kind: 'ask', late: '2027-03-22', need: 'date' }, '起算日不是开卡日：要自己填截止日');
  assert.deepEqual(deadlineOf({ months: 3 }, ''), { by: '', kind: 'ask', late: '', need: 'openDate' }, '不知道开卡日期：缺的是开卡日期，不是起算日不清楚');
  assert.deepEqual(deadlineOf({ days: 90, basis: 'unclear' }, ''), { by: '', kind: 'ask', late: '', need: 'date' }, '两样都缺：截止日照样要自己填');
  assert.deepEqual(deadlineOf({}, '2026-10-23'), { by: '', kind: '', late: '', need: '' });
  // 闰日：2024-02-29 开的卡 + 12 个月是 2025-02-28，+ 365 天是 2025-02-28
  assert.deepEqual([deadlineOf({ months: 12 }, '2024-02-29').by, deadlineOf({ days: 365 }, '2024-02-29').by, deadlineOf({ days: 366 }, '2024-02-29').by], ['2025-02-28', '2025-02-28', '2025-03-01']);
});

test('clearSub（「无开卡奖励」）：整个开卡奖励清空、记 none，没有奖励记录（不进待办、复核）；刚开卡消费中的改成正常持卡；编辑里又写了奖励就去掉 none', () => {
  const s = blankState();
  const c = normalizeRecord('cards', { id: 'c_x', updatedAt: 1, name: '编的卡', status: 'spending', openDate: '2026-10-01', check: ['paid'],
    sub: { offer: 'No bonus（导入时那一栏写的字）', spend: 0, req: '编的要求', paid: 'yes', terms: '编的原文 (要求: Spend $1)', perks: [{ name: '编的权益', months: 3 }] } });
  s.data.cards.c_x = c;
  const out = clearSub(s, 'c_x', now());
  assert.ok(out);
  assert.deepEqual([out.status, out.sub.none, out.sub.offer, out.sub.req, out.sub.spend, out.sub.paid, out.sub.perks, out.sub.terms, out.check], ['active', true, '', '', null, '', [], undefined, []]);
  assert.equal(subInfo(out, DAY).state, 'none');
  assert.equal(clearSub(s, 'c_gone', now()), null);
  // 规整：none 只认 true
  assert.equal(normalizeRecord('cards', { id: 'c_y', sub: { none: 'yes' } }).sub.none, undefined);
  // 编辑里没写奖励、改别的：none 留着；写了奖励：去掉
  const kept = saveCard(s, { ...out, name: '编的卡（改名）' }, now());
  assert.equal(kept.sub.none, true);
  const again = saveCard(s, { ...kept, sub: { ...kept.sub, offer: '60k points', met: '' } }, now());
  assert.ok(again && !('none' in again.sub) && again.sub.offer === '60k points');
});
