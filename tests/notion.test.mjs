// 从 Notion 导入（core/notion.js）：CSV 的拆法、日期、名字拆尾号和 AU（还有 AU 后面写的字）、账户类型、按表头认表、状态的写法、
// 原文整行保留、奖励条件拆出消费 / 期限（天数照天数、月数照月数）、起算日不清楚和没写年份的日期要人看、利率不是 APY 的写法、年费写了多少存多少（0 也是）、
// 到账没有不按状态猜（只有「刚开卡消费中」「等待奖励入账」是没到）、认卡保守（只连一字不差的，别的给候选）、和 Notion 公式算的不一样的提醒，
// 计划：没有 / 已经有了（能补上空着的）/ 最近删除里有（默认恢复）/ 可能是同一条（同款两张、同行开两次户不算重复）/ 选的文件里重复的行；
// 照预览里的选择写进去；导入 → 撤销 → 再导入 → 从最近删除恢复不会变成两份。
// 全是编的数据：名字、尾号、日期、卡都是编的（资料库换成编的几张卡）
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { blankState, normalizeState, canon, deletedRecord, restoredRecord } from '../src/core/store.js';
import { useCatalog } from '../src/core/catalog.js';
import { parseCsv, parseDate, splitName, guessKind, readNotion, planImport, applyImport, actionOf, productOf, foundCounts } from '../src/core/notion.js';
import { restoreDup } from '../src/core/deleted.js';
import { subInfo } from '../src/core/cards.js';
import { bonusInfo } from '../src/core/accounts.js';
import { reviewItems } from '../src/core/review.js';
import { actionItems } from '../src/core/overview.js';

const T0 = 1_800_000_000_000;
const DAY = '2026-12-03';
const P = (id, issuer, name, short, f = {}) => ({
  id, issuer, name, short, network: 'visa', kind: 'personal', fee: 0, program: 'ur', face: ['#111111', '#333333'],
  earn: [{ rate: 1, cats: ['other'] }], benefits: [], perks: [], sources: [], verified: '', asOf: '2026-06', ...f,
});
const FAKE = [
  P('x-peak', 'amex', 'Comet Orbit American Express Peak Card', 'Comet Peak', { fee: 400 }),
  P('x-comet', 'amex', 'Comet Orbit American Express Card', 'Comet Orbit'),
  P('x-comet-biz', 'amex', 'Comet Orbit American Express Business Card', 'Comet Business', { fee: 175, kind: 'business' }),
  P('x-harbor', 'chase', 'Chase Harbor Plus Card', 'Harbor Plus', { fee: 95 }),
  P('x-harbor-max', 'chase', 'Chase Harbor Max', 'Harbor Max', { fee: 650 }),
  P('x-drift', 'boa', 'Bank of America Drift Rewards Credit Card', 'Drift Rewards', { formerly: ['BankAmeridrift Rewards'] }),
];
useCatalog(FAKE);
after(() => useCatalog());

// 账户表：列的顺序打乱了，多了一列 Created time；有多行的笔记、空行、没名字的行；正常持有但写了奖励、没记到账；90 天的条件；非 APY 的返现说明；
// 同一家银行开过两次同名的账户（尾号、日期不一样）
const ACCOUNTS_CSV = [
  'Strategy & Notes,Account Name,Status,Bank,Open Date,Close Date,APY / 利率,Safe to Close,Bonus & Requirements,Created time',
  '"Line one\nLine two, with comma",Sample Saving (...0101),正常持有,Maple Bank,"March 9, 2024",,4.25% APY,🟢 已满 180 天,—,"May 1, 2024 9:00 AM"',
  ',Everyday Checking (... 0202),等待奖励入账,River Bank,2026/10/15,,0.00%,⏳,"$325 ($75推荐 + $250开户礼) (要求: 60天内存入$3,000，有DD)",',
  ',Rewards Debit(...0303),已关户,Cedar CU,1/12/2022,"Aug 2, 2023","1.5% 借记卡返现（每月上限 $800）",,$100,',
  ',Harbor Money Market (...0404),🟡 等待獎勵入帳,Harbor Bank,2026-09-30,,APY 3.9%,,"$1,500 (要求: deposit $50k by 2026-12-31)",',
  ',Plain CD (...0505),Closed,Pine Bank,2021-05-05,,5% APY (12 months),,,',
  ',Odd Account (...0606),maybe?,Elm Bank,someday,,Up to 5% APY,,,',
  ',,,,,,,,,',
  ',,正常持有,Ghost Bank,2024-01-01,,,,,',
  ',Old Savings (...0909),,Oak Bank,,"December 1, 2020",,,,',
  '保持月DD≥$500 免月费,River Checking (...1111),正常持有,River Bank,2026-08-23,,0.00%,⏳ 距安全关户剩 83 天,"$400 (要求: 开户60天内直存合计≥$2,000)",',
  ',River Checking (...2222),正常持有,River Bank,2023-02-01,,0.00%,🟢 已满180天,"$300 (要求: 10/31前存入$20,000，保持到01/31)",',
].join('\r\n') + '\r\n';

// 卡表：Notion 默认的列。多组尾号、AU 和 AU 后面写的字、0 年费、关掉的卡写着当时的年费（和资料库现在的不一样 / 一样）、90 天 / 3 个月、
// 商业卡、资料库里没有的商店卡、改名前的名字、同款卡拿了两张（尾号、日期不一样）
const CARDS_CSV = [
  'Card Name,Bank,Status,Open Date,Close Date,Annual Fee ($),Chase 5/24,Bonus & Requirements,Strategy & Notes',
  'Comet Orbit American Express Peak Card (...31000) (*0909),American Express,正常持卡,"June 3, 2025",,400,🔴 计入 5/24,120k Comet Points (要求: Spend $5000 in first 6 months),"已消费满 $5,000。\n积分是第二个月入账的。"',
  'Chase Harbor Plus (... 1212) [AU: Mom],Chase,正常持卡,2025/02/14,,0,🟡 AU副卡,—,AU card for family',
  'Drift Rewards(...1313),Bank of America,刚开卡消费中,2026-11-01,,$0,,"$700 (typical $500) (要求: Spend $4,000 in first 90 days)",',
  'Mystery Store Card (...1414),Synchrony,已關卡,3/4/2020,5/6/2021,$39,,10% off first purchase,',
  'Comet Orbit American Express Business Card (...1515),Amex,Active,"Jan 2, 2024",,175,🟢 商业卡 (不计入 5/24),100k (要求: Spend $7k in 6 months + add an employee card),',
  'Zephyr Business Platinum (...1616),Some Bank,🙃,,,abc,,,',
  'Chase Harbor Max (...1717),Chase,open,2024-12-12,,650,,"100k UR (要求: 3 个月内消费 $6,000)",',
  'Chase Harbor Plus (...1818),Chase,已关卡,2019-05-06,2020-05-20,95,,,Closed after a year',
  'Chase Harbor Plus (...1919),Chase,已关卡,2018-05-03,2019-06-01,89,,,Old fee',
  'BankAmeridrift Rewards (...2020),Bank of America,已关卡,2016-02-11,2021-09-30,0,,,"Originally a different card, converted to this on 03/2018"',
  'Comet Orbit American Express Card (...2121),American Express,正常持卡,2025-09-12,,0,,70k (要求: Spend $2000 within 90 days of approval),',
].join('\n');

// 自己加了 Bonus Received、Spent 两列的卡表（列的顺序也不一样）
const CARDS_EXTRA_CSV = [
  'Card Name,Status,Bank,Open Date,Bonus & Requirements,Bonus Received,Spent',
  'Chase Harbor Plus (...2121),刚开卡消费中,Chase,2026-11-20,80k (要求: Spend $4000 in 3 months),No,"$1,250.50"',
  'Chase Harbor Max (...2222),正常持卡,Chase,2024-11-08,100k (要求: Spend $6000 in 3 months),"April 1, 2025",',
  'Drift Rewards (...2323),正常持卡,Bank of America,2024-06-01,$200 (要求: Spend $1000 in 90 days),Yes,',
  'Drift Rewards (...2424),正常持卡,Bank of America,2024-07-01,$200 (要求: Spend $1000 in 90 days),maybe,lots',
  'Chase Harbor Plus (...2525),正常持卡,Chase,2023-03-03,60k (要求: Spend $4000 in 3 months),,',
].join('\n');

const FILES = [{ name: 'Bank Accounts 1a2b.csv', text: ACCOUNTS_CSV }, { name: 'Credit Cards 3c4d.csv', text: CARDS_CSV }];
/** 按尾号找读出来的一行 @param {any[]} items @param {string} e */
const byEnd = (items, e) => items.find(x => x.rec.ending === e);
/** 一行的提醒：[哪一项, 怎么了] @param {any} it */
const notesOf = it => it.notes.map(n => [n.field, n.kind]);

// ---------- CSV ----------
test('parseCsv：引号、引号里的逗号和换行、"" 是一个引号、BOM、\\r\\n；空行不算；最后一行没有换行也算', () => {
  assert.deepEqual(parseCsv('\uFEFFa,b,c\r\n1,"x, y","say ""hi"""\r\n\r\n2,"one\r\ntwo",\n3,,"last"'), [
    ['a', 'b', 'c'], ['1', 'x, y', 'say "hi"'], ['2', 'one\ntwo', ''], ['3', '', 'last'],
  ]);
  assert.deepEqual(parseCsv('a,b\n'), [['a', 'b']], '结尾的换行不多出一行');
  assert.deepEqual(parseCsv('a\rb\r'), [['a'], ['b']], '只有 \\r 的换行');
  assert.deepEqual(parseCsv('"multi\rline",x'), [['multi\nline', 'x']], '引号里的 \\r 也存成 \\n');
  assert.deepEqual(parseCsv('5" screen,"a"b,""'), [['5" screen', 'ab', '']], '引号外面的引号当普通的字');
  assert.deepEqual(parseCsv('"never closed,x\ny'), [['never closed,x\ny']], '没关上的引号：剩下的都算这一格');
  assert.deepEqual(parseCsv(''), []);
  assert.deepEqual(parseCsv(null), []);
  assert.deepEqual(parseCsv('\n\n'), []);
});

// ---------- 一格里的字 ----------
test('parseDate：Notion 的几种日期格式；带时间、日期范围取开始那天；认不出、不存在的日子 → \'\'', () => {
  const table = [
    ['October 7, 2023', '2023-10-07'], ['Oct 7, 2023', '2023-10-07'], ['Sept 7, 2023', '2023-09-07'], ['Oct. 7, 2023', '2023-10-07'],
    ['2023/10/07', '2023-10-07'], ['2023-10-07', '2023-10-07'], ['2023-1-7', '2023-01-07'], ['10/7/2023', '2023-10-07'], ['10/07/2023', '2023-10-07'],
    ['27/10/2023', '2023-10-27'], ['10/7/23', '2023-10-07'], ['2023年10月7日', '2023-10-07'], ['7 October 2023', '2023-10-07'],
    ['October 7, 2023 3:30 PM', '2023-10-07'], ['October 7, 2023 → October 9, 2023', '2023-10-07'], ['2023-10-07T08:00', '2023-10-07'],
    ['  Feb 29, 2024 ', '2024-02-29'],
    ['Feb 29, 2023', ''], ['13/13/2023', ''], ['Smarch 3, 2023', ''], ['Yesterday', ''], ['2023', ''], ['', ''], [null, ''],
  ];
  for (const [text, want] of table) assert.equal(parseDate(text), want, String(text));
});


test('guessKind：按名字猜账户类型（英文、中文、繁体）', () => {
  const table = [
    ['Sample Saving', 'savings'], ['High Yield Savings', 'savings'], ['Maple HYSA', 'savings'], ['Everyday Checking', 'checking'],
    ['Rewards Debit', 'checking'], ['Online Banking', 'checking'], ['Online Banking Savings', 'savings'], ['Harbor Money Market', 'mm'],
    ['Harbor MMA', 'mm'], ['Plain CD', 'cd'], ['12-Month Certificate', 'cd'], ['Brokerage Account', 'brokerage'], ['Invest Plus', 'brokerage'],
    ['支票账户', 'checking'], ['儲蓄帳戶', 'savings'], ['一年定存', 'cd'], ['貨幣市場', 'mm'], ['Cash Account', 'other'], ['', 'other'],
    ['Discord Account', 'other'],
  ];
  for (const [name, want] of table) assert.equal(guessKind(name), want, name);
});


test('splitName：尾号「(...1234)」「(... 1234)」「(…1234)」「(*1234)」、两个尾号、[AU]、AU 后面写的字、括号前没空格、全角括号；光秃秃的「(2019)」不是尾号', () => {
  const table = [
    ['Sample Saving (...0101)', { name: 'Sample Saving', ending: '0101', au: false, auNote: '' }],
    ['Comet Peak (...31000) (*0909)', { name: 'Comet Peak', ending: '31000 · *0909', au: false, auNote: '' }],
    ['Harbor Plus (... 1212) [AU]', { name: 'Harbor Plus', ending: '1212', au: true, auNote: '' }],
    ['Harbor Plus (... 1212) [AU: Mom]', { name: 'Harbor Plus', ending: '1212', au: true, auNote: 'Mom' }],
    ['Harbor Plus [AU - 给妈妈] (...1212)', { name: 'Harbor Plus', ending: '1212', au: true, auNote: '给妈妈' }],
    ['Drift Rewards(...1313)', { name: 'Drift Rewards', ending: '1313', au: false, auNote: '' }],
    ['Drift Rewards [AU] (…1414)', { name: 'Drift Rewards', ending: '1414', au: true, auNote: '' }],
    ['Harbor Max (AU)', { name: 'Harbor Max', ending: '', au: true, auNote: '' }],
    ['某某储蓄（...5678）', { name: '某某储蓄', ending: '5678', au: false, auNote: '' }],
    ['Store Card (x9876)', { name: 'Store Card', ending: '9876', au: false, auNote: '' }],
    ['Store Card (* 4321)', { name: 'Store Card', ending: '*4321', au: false, auNote: '' }],
    ['Blue Card (...42424)(*1357)', { name: 'Blue Card', ending: '42424 · *1357', au: false, auNote: '' }],
    ['Classic Card (2019)', { name: 'Classic Card (2019)', ending: '', au: false, auNote: '' }],
    ['Gold (old one)', { name: 'Gold (old one)', ending: '', au: false, auNote: '' }],
    ['  Spaced Name  ', { name: 'Spaced Name', ending: '', au: false, auNote: '' }],
    ['(...1111)', { name: '', ending: '1111', au: false, auNote: '' }],
    ['', { name: '', ending: '', au: false, auNote: '' }],
  ];
  for (const [text, want] of table) assert.deepEqual(splitName(text), want, text);
});

// ---------- 读两张表 ----------
test('readNotion 账户表：只导入一次，不另外存整行原文（src 是 null）；状态、日期、APY、类型、多行笔记；开户奖励拆出金额、期限（天数照天数）、写明的截止；到账没有：只有「等待奖励入账」是没到', () => {
  const r = readNotion([FILES[0]], DAY);
  assert.deepEqual(r.cards, []);
  assert.deepEqual(r.unknown, []);
  assert.deepEqual(r.accounts.map(x => x.rec.ending), ['0101', '0202', '0303', '0404', '0505', '0606', '0909', '1111', '2222']);
  const sample = byEnd(r.accounts, '0101').rec;
  assert.deepEqual([sample.name, sample.bank, sample.kind, sample.status, sample.openDate, sample.apy, sample.notes],
    ['Sample Saving', 'Maple Bank', 'savings', 'open', '2024-03-09', 4.25, 'Line one\nLine two, with comma']);
  assert.equal(sample.src, null, '只导入一次：不另外存整行原文');
  const waiting = byEnd(r.accounts, '0202').rec.bonus;
  assert.deepEqual([waiting.amount, waiting.req, 'terms' in waiting, waiting.days, waiting.months, waiting.paid],
    [325, '($75推荐 + $250开户礼) 60天内存入$3,000，有DD', false, 60, null, 'no'], '「60天内」就是 60 天；要求不带「要求：」这几个字（页面上自己写），不另外存条件原文');
  const debit = byEnd(r.accounts, '0303').rec;
  assert.deepEqual([debit.apy, debit.rateNote, debit.bonus.amount, debit.bonus.paid], [null, '1.5% 借记卡返现（每月上限 $800）', 100, ''], '已关户不说明奖励到账了：待确认');
  assert.deepEqual(notesOf(byEnd(r.accounts, '0303')), [['apy', 'note']], '非 APY 的返现说明：存进补充说明，预览里说一声');
  assert.deepEqual([byEnd(r.accounts, '0404').rec.bonus.by, byEnd(r.accounts, '0404').rec.bonus.paid], ['2026-12-31', 'no'], '写明的截止（有年份）');
  const open = byEnd(r.accounts, '1111').rec;
  assert.deepEqual([open.status, open.bonus.amount, open.bonus.days, open.bonus.paid], ['open', 400, 60, ''], '正常持有、写了奖励：到账待确认，不当成到账');
  assert.deepEqual(notesOf(byEnd(r.accounts, '2222')), [['bonus', 'dates']], '「10/31前」「01/31」没写年份：要自己填截止');
  assert.deepEqual(r.skipped, [{ file: 'Bank Accounts 1a2b.csv', line: 8, notes: [{ field: 'name', kind: 'bad', value: '' }] }], '有内容却没名字的那一行');
  assert.deepEqual(notesOf(byEnd(r.accounts, '0606')), [['openDate', 'bad'], ['status', 'bad'], ['apy', 'note']]);
});

test('readNotion 账户表：Notion 公式算的 Safe to Close 和钱夹算的不一样时说一声（钱夹按开户日期 + 设的持有期限算）', () => {
  const csv = 'Account Name,Open Date,Safe to Close\nA (...1),2026-08-23,🟢 已满180天 (可安全关户)\nB (...2),2026-08-23,⏳ 距安全关户剩 83 天\n';
  const r = readNotion([{ name: 'a.csv', text: csv }], DAY);
  assert.deepEqual(r.accounts.map(notesOf), [[['safe', 'differs']], []]);
  assert.deepEqual(readNotion([{ name: 'a.csv', text: csv }]).accounts.map(notesOf), [[], []], '没给今天就不对');
});

test('readNotion 卡表：认卡（一字不差才连）；尾号、AU 和 AU 备注；年费写了多少存多少（0、和资料库一样的、关掉的卡当时的年费都照存）；「(要求: …)」括号里的整句写进要求；90 天和 3 个月各是各的', () => {
  const r = readNotion([FILES[1]], DAY);
  assert.deepEqual(r.accounts, []);
  const summit = byEnd(r.cards, '31000 · *0909');
  assert.deepEqual([summit.rec.product, summit.rec.name, summit.match.how, summit.rec.fee], ['x-peak', '', 'name', 400], '官方全名：名字存成空的（显示短名），年费照写');
  assert.equal(summit.label, 'Comet Orbit American Express Peak Card', '预览里写 Notion 原来的名字');
  assert.equal(summit.rec.src, null);
  assert.deepEqual(summit.rec.sub, { offer: '120k Comet Points', req: 'Spend $5000 in first 6 months', spend: 5000, months: 6, days: null,
    basis: '', by: '', spent: null, paid: '', got: '' }, '没有到账那一列：待确认（笔记里写的「已到账」只当建议，不写进去）');
  assert.equal(summit.rec.notes, '已消费满 $5,000。\n积分是第二个月入账的。');
  const au = byEnd(r.cards, '1212').rec;
  assert.deepEqual([au.product, au.au, au.auNote, au.fee, au.sub.offer], ['x-harbor', true, 'Mom', 0, ''], 'AU 后面写的字留着；年费 0 是自己写的');
  const roam = byEnd(r.cards, '1313').rec;
  assert.deepEqual([roam.product, roam.status, roam.fee, roam.sub.days, roam.sub.months, roam.sub.paid], ['x-drift', 'spending', 0, 90, null, 'no'],
    '「first 90 days」是 90 天，不换成 3 个月；刚开卡消费中的是明确还没到账');
  assert.equal(subInfo({ ...roam, id: 'x' }, DAY).by, '2027-01-30', '截止 = 开卡 + 90 天（不是 + 3 个月的 2027-02-01）');
  const reserve = byEnd(r.cards, '1717').rec;
  assert.deepEqual([reserve.sub.months, reserve.sub.days], [3, null]);
  assert.equal(subInfo({ ...reserve, id: 'x' }, '2025-01-01').by, '2025-03-12', '截止 = 开卡 + 3 个月');
  const store = byEnd(r.cards, '1414');
  assert.deepEqual([store.rec.product, store.rec.name, store.rec.status, store.rec.fee, store.match.cands], ['', 'Mystery Store Card', 'closed', 39, []], '资料库里没有：自己填的卡');
  const biz = byEnd(r.cards, '1515');
  assert.deepEqual([biz.rec.product, biz.rec.business, biz.rec.sub.offer, biz.rec.sub.req, biz.rec.sub.spend],
    ['x-comet-biz', null, '100k', 'Spend $7k in 6 months + add an employee card', 7000], '要求里还有别的（加员工卡）：整句写进要求，预览里说没认出来的是哪些字');
  assert.equal(biz.notes[0].value, 'add an employee card');
  assert.deepEqual(notesOf(biz), [['bonus', 'rest']]);
  const zephyr = byEnd(r.cards, '1616');
  assert.deepEqual([zephyr.rec.product, zephyr.rec.business], ['', true], '资料库里没有、名字里写着 Business：商业卡');
  assert.deepEqual(notesOf(zephyr), [['status', 'bad'], ['fee', 'bad']]);
  // 关掉的老卡：年费写的是当时的（和资料库现在的一样也照存成自己的，资料库以后改了也不变）
  assert.deepEqual(['1818', '1919'].map(e => [byEnd(r.cards, e).rec.product, byEnd(r.cards, e).rec.fee]), [['x-harbor', 95], ['x-harbor', 89]]);
  const old = byEnd(r.cards, '2020');
  assert.deepEqual([old.rec.product, old.match.cands], ['', [{ id: 'x-drift', why: 'formerly' }]], '改名前的名字：只当候选，不自动连');
  const approval = byEnd(r.cards, '2121');
  assert.deepEqual([approval.rec.sub.days, approval.rec.sub.basis], [90, 'unclear'], '「90 days of approval」：起算日不是开卡日，不估截止');
  assert.deepEqual(notesOf(approval), [['bonus', 'basis']]);
  assert.deepEqual(subInfo({ ...approval.rec, id: 'x' }, DAY).byKind, 'ask');
});

test('readNotion 卡表：Notion 的 5/24 那一列和钱夹算的不一样时说一声；写着商业卡的、没连资料库的卡当商业卡', () => {
  const csv = 'Card Name,Bank,Open Date,Chase 5/24\nMystery Biz (...1),Some Bank,2026-01-01,🟢 商业卡 (不计入 5/24)\nMystery Personal (...2),Some Bank,2026-01-01,🟢 商业卡 (不计入 5/24)\n'
    + 'Comet Orbit American Express Card (...3),Amex,2026-01-01,🟢 商业卡 (不计入 5/24)\n';
  const r = readNotion([{ name: 'c.csv', text: csv }], DAY);
  assert.deepEqual(r.cards.map(c => [c.rec.business, notesOf(c)]), [[true, []], [true, []], [null, [['s524', 'differs']]]],
    '连着资料库的个人卡、Notion 却写着商业卡：说一声（多半是连错了）');
});

test('readNotion 卡表：自己加的 Bonus Received（Yes / No / 到账日期）、Spent 两列；认不出的提醒，到账没有就是待确认', () => {
  const r = readNotion([{ name: 'extra.csv', text: CARDS_EXTRA_CSV }]);
  assert.deepEqual(r.cards.map(c => [c.rec.ending, c.rec.status, c.rec.sub.paid, c.rec.sub.got, c.rec.sub.spent]), [
    ['2121', 'spending', 'no', '', 1250.5],
    ['2222', 'active', 'yes', '2025-04-01', null],
    ['2323', 'active', 'yes', '', null],
    ['2424', 'active', '', '', null],
    ['2525', 'active', '', '', null],
  ]);
  assert.deepEqual(notesOf(byEnd(r.cards, '2424')), [['received', 'bad'], ['spent', 'bad']]);
});

test('readNotion：状态的各种写法（简体、繁体、英文、前面有 emoji）；认不出的按默认、有关卡日期的当关了', () => {
  const card = s => readNotion([{ name: 'c.csv', text: `Card Name,Status,Close Date\nX (...1),${s}\n` }]).cards[0].rec.status;
  const account = s => readNotion([{ name: 'a.csv', text: `Account Name,Status,Close Date\nX (...1),${s}\n` }]).accounts[0].rec.status;
  for (const s of ['正常持卡', '🟢 正常持卡', 'Active', 'Open', 'keep']) assert.equal(card(s + ','), 'active', s);
  for (const s of ['刚开卡消费中', '剛開卡消費中', 'Spending', 'New']) assert.equal(card(s + ','), 'spending', s);
  for (const s of ['已关卡', '已關卡', '停卡', 'Closed', '❌ Cancelled']) assert.equal(card(s + ','), 'closed', s);
  for (const s of ['正常持有', 'Open', 'Active']) assert.equal(account(s + ','), 'open', s);
  for (const s of ['等待奖励入账', '等待獎勵入帳', 'Pending', 'Waiting for bonus']) assert.equal(account(s + ','), 'pending', s);
  for (const s of ['已关户', '已關戶', 'Closed']) assert.equal(account(s + ','), 'closed', s);
  assert.equal(card(',2024-01-01'), 'closed', '没写状态、有关卡日期');
  assert.equal(card('???,2024-01-01'), 'closed');
  assert.equal(account(','), 'open');
  assert.equal(account('奖励已入账,'), 'open', '「已入账」是拿到了，不是在等');
});

test('readNotion：按表头认是哪张表；只有一列 Name 的看别的列；认不出的文件名进 unknown；BOM 和 \\r\\n', () => {
  const r = readNotion([
    { name: 'cards-by-name.csv', text: 'Name,Annual Fee,Status\nSomething (...7),95,Open\n' },
    { name: 'accounts-by-name.csv', text: 'Name,APY\nOther Thing (...8),1%\n' },
    { name: 'tasks.csv', text: 'Name,Status\nWater plants,Open\n' },
    { name: 'random.csv', text: 'Foo,Bar\n1,2\n' },
    { name: 'empty.csv', text: '' },
    { name: 'bom.csv', text: '﻿Card Name,Bank\r\nDrift Rewards (...9),Bank of America\r\n' },
  ]);
  assert.deepEqual(r.cards.map(c => [c.label, c.rec.fee, c.rec.status, c.rec.product]), [['Something', 95, 'active', ''], ['Drift Rewards', null, 'active', 'x-drift']]);
  assert.deepEqual(r.accounts.map(a => [a.label, a.rec.apy]), [['Other Thing', 1]]);
  assert.deepEqual(r.unknown, ['tasks.csv', 'random.csv', 'empty.csv']);
  assert.deepEqual(readNotion(null), { accounts: [], cards: [], unknown: [], skipped: [] });
});

test('readNotion：利率、年费、开户奖励的几种写法', () => {
  const apy = t => { const a = readNotion([{ name: 'a.csv', text: `Account Name,APY\nX (...1),"${t}"\n` }]).accounts[0].rec; return [a.apy, a.rateNote]; };
  assert.deepEqual(apy('3.50% APY'), [3.5, '']);
  assert.deepEqual(apy('0.01%'), [0.01, '']);
  assert.deepEqual(apy('4'), [4, '']);
  assert.deepEqual(apy('APY: 4.10%'), [4.1, '']);
  assert.deepEqual(apy('4.00% APY, 5% with direct deposit'), [4, '5% with direct deposit']);
  assert.deepEqual(apy('3.5% APR'), [null, '3.5% APR']);
  assert.deepEqual(apy('150% APY'), [null, '150% APY']);
  assert.deepEqual(apy('—'), [null, '']);
  assert.deepEqual(apy('N/A'), [null, '']);
  const fee = t => readNotion([{ name: 'c.csv', text: `Card Name,Annual Fee ($)\nUnlisted (...1),"${t}"\n` }]).cards[0];
  assert.equal(fee('$1,095.00').rec.fee, 1095);
  assert.equal(fee('95 USD').rec.fee, 95);
  assert.equal(fee('0').rec.fee, 0, '0 是写了的（免年费），不是没写');
  assert.equal(fee('').rec.fee, null);
  assert.equal(fee('-').rec.fee, null);
  const odd = fee('$95 (waived first year)');
  assert.equal(odd.rec.fee, 95, '开头的数照用');
  assert.deepEqual(odd.notes.map(n => [n.field, n.value]), [['fee', '$95 (waived first year)']], '后面的字提醒一下');
  const bonus = t => readNotion([{ name: 'a.csv', text: `Account Name,Bonus & Requirements\nX (...1),"${t}"\n` }]).accounts[0].rec.bonus;
  assert.deepEqual([bonus('$2k (Requirement: keep $20k for 90 days)').amount, bonus('$2k (Requirement: keep $20k for 90 days)').req], [2000, 'keep $20k for 90 days'], '括号和「Requirement:」拆掉，只留要求本身');
  assert.deepEqual([bonus('50,000 points').amount, bonus('50,000 points').req], [null, '50,000 points']);
  assert.deepEqual([bonus('无').amount, bonus('无').req], [null, '']);
});

test('readNotion：开卡奖励——没有「(要求: …)」、读不出消费多少的整段进 offer；天数就是天数；$6k；有年份的「…前」是截止', () => {
  const read = t => readNotion([{ name: 'c.csv', text: `Card Name,Bonus & Requirements\nUnlisted (...1),"${t}"\n` }]).cards[0];
  const pick = t => { const s = read(t).rec.sub; return [s.offer, s.spend, s.months, s.days, s.by]; };
  assert.deepEqual(pick('60k points after $4k in 3 months'), ['60k points after $4k in 3 months', null, null, null, '']);
  assert.deepEqual(notesOf(read('60k points after $4k in 3 months')), [['bonus', 'raw']], '看着像有条件、又拆不开：说一声');
  assert.deepEqual(pick('60k (要求: make 5 purchases)'), ['60k', null, null, null, '']);
  assert.deepEqual(notesOf(read('60k (要求: make 5 purchases)')), [['bonus', 'raw']]);
  assert.deepEqual(pick('60k (要求：Spend $6k within 120 days)'), ['60k', 6000, null, 120, ''], '120 天就是 120 天，不换成 4 个月');
  assert.deepEqual(pick('(要求: Spend $500 in 3 months)'), ['(要求: Spend $500 in 3 months)', 500, 3, null, ''], '只有要求、没写奖励：原文留着，不然 offer 空了就成了「没有开卡奖励」');
  assert.deepEqual(pick('Free night (+ $100) (要求: Spend $3,000 in the first 3 months (incl. AU))'), ['Free night (+ $100)', 3000, 3, null, '']);
  assert.deepEqual(pick('80k (要求: Spend $3,000 by 2027-01-27)'), ['80k', 3000, null, null, '2027-01-27']);
  assert.deepEqual(pick('—'), ['', null, null, null, '']);
  assert.deepEqual([read('60k (要求：Spend $6k within 120 days)').rec.sub.req, 'terms' in read('60k (要求：Spend $6k within 120 days)').rec.sub], ['Spend $6k within 120 days', false],
    '括号里的整句一个字不改地写进要求；不另外存条件原文');
  assert.equal(read('60k points after $4k in 3 months').rec.sub.req, '', '没有「(要求: …)」括号的：要求空着（整段在奖励里）');
});

// ---------- 导入的计划 ----------
/** 已经有的：一个账户写法不一样（大小写、空格、尾号带「…」）、一个删掉了、一个日期不一样；卡里一张没写名字、一张名字不一样但连着同一张资料库的卡、一张尾号没写 */
function existing() {
  const rec = (id, f) => ({ id, updatedAt: T0, ...f });
  return normalizeState({
    v: 2,
    data: {
      accounts: {
        a_same: rec('a_same', { name: 'sample  SAVING', ending: '…0101', openDate: '2024-03-09', bonus: { paid: '' } }),
        a_gone: deletedRecord(rec('a_gone', { name: 'Everyday Checking', ending: '0202', openDate: '2026-10-15', bonus: { paid: '' } }), T0),
        a_other: rec('a_other', { name: 'Rewards Debit', ending: '0303', openDate: '2022-01-13', bonus: { paid: '' } }),
      },
      cards: {
        c_noname: rec('c_noname', { product: 'x-peak', ending: '31000·*0909', openDate: '2025-06-03', sub: { paid: '' } }),
        c_byname: rec('c_byname', { name: 'Chase Harbor Plus', ending: '1212', openDate: '2025-02-14', sub: { paid: '' } }),
        c_renamed: rec('c_renamed', { product: 'x-drift', name: 'My travel card', ending: '1313', openDate: '2026-11-01', sub: { paid: '' } }),
        c_noend: rec('c_noend', { product: 'x-harbor-max', openDate: '2024-12-12', sub: { paid: '' } }),
      },
    },
  });
}
/** 计划里每一行：[尾号, 情况, 默认的做法] @param {any} plan @param {string} kind */
const rowsOf = (plan, kind) => plan.rows.filter(r => r.kind === kind).map(r => [r.item.rec.ending, r.status, r.action]);

test('planImport：一样的（名字或同一张资料库的卡 + 尾号 + 日期，大小写、空格、「…」不管）是 same；最近删除里有的是 deleted（默认恢复）；名字对上、尾号或日期对不齐的是 maybe', () => {
  const plan = planImport(existing(), readNotion(FILES, DAY));
  assert.deepEqual(rowsOf(plan, 'accounts'), [
    ['0101', 'same', 'fill'], ['0202', 'deleted', 'restore'], ['0303', 'maybe', 'skip'], ['0404', 'new', 'add'], ['0505', 'new', 'add'],
    ['0606', 'new', 'add'], ['0909', 'new', 'add'], ['1111', 'new', 'add'], ['2222', 'new', 'add'],
  ], '同一家银行开过两次同名的账户（尾号、日期都不一样）：两条都是新的');
  const acc = k => plan.rows.find(r => r.kind === 'accounts' && r.item.rec.ending === k);
  assert.deepEqual([acc('0303').why, acc('0303').other], ['date', ''].map((x, i) => (i ? acc('0303').other : x)), '尾号一样、日期不一样：多半是同一条（日期改过），默认不导入');
  assert.equal(acc('0303').other, 'a_other');
  // 同一天开的两张同款卡（尾号都写了、不一样）：可能是同一条，但默认加（多半是两张）
  const twin = planImport(existing(), readNotion([{ name: 'c.csv', text: 'Card Name,Open Date\nChase Harbor Plus (...9999),2025-02-14\n' }]));
  assert.deepEqual(twin.rows.map(r => [r.status, r.why, r.action, r.other]), [['maybe', 'twin', 'add', 'c_byname']]);
  assert.deepEqual(acc('0101').fills.map(f => f.field), ['notes'], '已经有了：只补空着的（钱夹里空着的笔记；不补 Notion 原文）');
  assert.deepEqual(rowsOf(plan, 'cards').slice(0, 4), [
    ['31000 · *0909', 'same', 'fill'], ['1212', 'same', 'fill'], ['1313', 'same', 'fill'], ['1414', 'new', 'add'],
  ], '没写名字的、名字不一样但连着同一张资料库的卡：靠资料库的卡 + 尾号 + 日期认出来');
  const card = k => plan.rows.find(r => r.kind === 'cards' && r.item.rec.ending === k);
  assert.deepEqual([card('1717').status, card('1717').why, card('1717').action], ['maybe', 'ending', 'skip'], '日期一样、钱夹里那张没写尾号：多半是同一张');
  assert.deepEqual(['1818', '1919'].map(e => card(e).status), ['new', 'new'], '同款的卡拿过两张（尾号、日期都不一样）：都是新的，不算重复');
  assert.deepEqual(card('1212').fills.map(f => f.field), ['auNote', 'fee', 'notes']);
  assert.deepEqual(foundCounts(plan), { accounts: 9, cards: 11 });
});

test('planImport：同一次导入里重复的（.csv 和 _all.csv 一起选了）只算一次（dup，不导入）；什么都没有 → 空的', () => {
  const parsed = readNotion([...FILES, { name: 'Credit Cards 3c4d_all.csv', text: CARDS_CSV }]);
  const plan = planImport(blankState(), parsed);
  assert.equal(plan.rows.filter(r => r.kind === 'cards' && r.status === 'new').length, 11);
  assert.equal(plan.rows.filter(r => r.kind === 'cards' && r.status === 'dup').length, 11);
  assert.ok(plan.rows.filter(r => r.status === 'dup').every(r => r.actions.length === 0 && r.action === 'skip'));
  assert.deepEqual(foundCounts(plan), { accounts: 9, cards: 11 }, '「认出了几张」不算重复的行');
  assert.deepEqual(planImport(blankState(), {}), { rows: [] });
});

// ---------- 写进去 ----------
test('applyImport：每条一个新 id（a_ / c_），整理过、盖上时间；返回做了什么；同一份再点一次不重复加；写进去的就是整理好的样子', () => {
  const s = blankState();
  const parsed = readNotion(FILES, DAY);
  assert.deepEqual(applyImport(s, parsed, {}, T0 + 5), { added: 20, restored: 0, filled: 0, skipped: 0 });
  const accounts = Object.values(s.data.accounts), cards = Object.values(s.data.cards);
  assert.deepEqual([accounts.length, cards.length], [9, 11]);
  for (const a of accounts) assert.match(a.id, /^a_[a-z0-9]+$/);
  for (const c of cards) assert.match(c.id, /^c_[a-z0-9]+$/);
  assert.ok([...accounts, ...cards].every(r => r.createdAt === T0 + 5 && r.updatedAt === T0 + 5 && !r.deleted && r.src === null), '不另外存 Notion 原文');
  assert.ok([...accounts, ...cards].every(r => r.check.length === 0), '新的导入不推断，没有要复核的推断项');
  const summit = cards.find(c => c.product === 'x-peak');
  assert.deepEqual([summit.fee, summit.name, summit.sub.offer, summit.sub.spend, summit.sub.months, summit.sub.paid], [400, '', '120k Comet Points', 5000, 6, '']);
  assert.equal(canon(normalizeState(JSON.parse(JSON.stringify(s)))), canon(s), '写进去的已经是整理好的样子');
  const again = applyImport(s, parsed, {}, T0 + 9);
  assert.deepEqual([again.added, again.restored], [0, 0], '再点一次：都已经有了');
  assert.equal(Object.keys(s.data.cards).length, 11);
});

test('applyImport：照预览里的选择——不导入、换连的资料库的卡（或者不关联）、可能是同一条的加成新的、补上空着的', () => {
  const s = existing();
  const parsed = readNotion(FILES, DAY);
  const plan = planImport(s, parsed);
  const key = (kind, e) => plan.rows.find(r => r.kind === kind && r.item.rec.ending === e).key;
  const choices = {
    [key('cards', '1414')]: { action: 'skip' },
    [key('cards', '2020')]: { product: 'x-drift' },                       // 改名前的名字：自己选连上
    [key('cards', '1818')]: { product: '' },                              // 不关联资料库
    [key('cards', '1717')]: { action: 'add' },                            // 可能是同一张：加成新的
    [key('accounts', '0202')]: { action: 'add' },                         // 最近删除里有：不恢复，加成新的
  };
  assert.equal(actionOf(plan.rows.find(r => r.key === key('cards', '1414')), choices), 'skip');
  assert.equal(productOf(plan.rows.find(r => r.key === key('cards', '2020')), choices), 'x-drift');
  const n = applyImport(s, parsed, choices, T0 + 5);
  const cards = Object.values(s.data.cards).filter(c => !c.deleted);
  assert.ok(!cards.some(c => c.ending === '1414'), '选了不导入');
  const renamed = cards.find(c => c.ending === '2020');
  assert.deepEqual([renamed.product, renamed.name], ['x-drift', 'BankAmeridrift Rewards'], '自己选连上的：名字留 Notion 原来的（不是这张卡现在的官方名字）');
  const unlinked = cards.find(c => c.ending === '1818');
  assert.deepEqual([unlinked.product, unlinked.name, unlinked.fee], ['', 'Chase Harbor Plus', 95], '不关联：自己填的卡，名字照 Notion');
  assert.equal(cards.filter(c => c.openDate === '2024-12-12').length, 2, '可能是同一张、选了加成新的');
  assert.equal(Object.values(s.data.accounts).filter(a => a.name === 'Everyday Checking' && !a.deleted).length, 1);
  assert.ok(s.data.accounts.a_gone.deleted, '没恢复最近删除里的那一条');
  const filled = s.data.cards.c_byname;
  assert.deepEqual([filled.auNote, filled.fee, filled.src], ['Mom', 0, null], '已经有的：补上空着的（不补 Notion 原文）');
  assert.ok(n.filled >= 3 && n.added >= 1);
});

test('导入 → 撤销 → 再导入 → 从最近删除恢复：不会变成两份；最近删除里有的默认恢复原来那一条，选了加成新的再恢复时会先问', () => {
  const s = blankState();
  const parsed = readNotion([FILES[1]], DAY);
  applyImport(s, parsed, {}, T0 + 1);
  const firstIds = Object.keys(s.data.cards).sort();
  // 撤销导入 = 这些卡都软删除了（state.js 的 undo：撤销「新建」就是删掉），进了最近删除
  for (const id of firstIds) s.data.cards[id] = deletedRecord(s.data.cards[id], T0 + 2);
  const plan = planImport(s, parsed);
  assert.ok(plan.rows.every(r => r.status === 'deleted' && r.action === 'restore'), '再导入：认出最近删除里的那几条，默认恢复');
  const n = applyImport(s, parsed, {}, T0 + 3);
  assert.deepEqual([n.added, n.restored], [0, 11]);
  assert.deepEqual(Object.keys(s.data.cards).sort(), firstIds, '还是原来那几条（同样的 id），没有多出来的');
  assert.ok(Object.values(s.data.cards).every(c => !c.deleted));
  // 有人选了「加成新的」：这时候再去最近删除里恢复旧的那一条，restoreDup 会找出现在那一条，页面先问
  for (const id of firstIds) s.data.cards[id] = deletedRecord(s.data.cards[id], T0 + 4);
  const choices = Object.fromEntries(planImport(s, parsed).rows.map(r => [r.key, { action: 'add' }]));
  applyImport(s, parsed, choices, T0 + 5);
  const old = firstIds[0];
  const dup = restoreDup(s, 'cards', old);
  assert.ok(dup && !dup.deleted && dup.id !== old && dup.ending === s.data.cards[old].ending, '恢复以前先说：已经有一条一样的');
  assert.equal(restoreDup(s, 'cards', 'nope'), null);
  // 没有一样的就不问
  const lone = blankState();
  lone.data.cards.c_x = deletedRecord(normalizeState({ data: { cards: { c_x: { id: 'c_x', name: 'Lonely', ending: '9', updatedAt: 1 } } } }).data.cards.c_x, 2);
  assert.equal(restoreDup(lone, 'cards', 'c_x'), null);
  assert.ok(restoredRecord(lone.data.cards.c_x, 3));
});

test('applyImport：确认的那一会儿别的设备同步来了同样的记录 → 按现在的数据再算一遍，不重复加', () => {
  const parsed = readNotion(FILES, DAY);
  const later = existing();
  const n = applyImport(later, parsed, {}, T0 + 5);
  assert.equal(Object.values(later.data.cards).filter(c => !c.deleted && c.ending === '1212').length, 1);
  assert.ok(n.restored === 1 && n.filled >= 3);
});

// ---------- 导入以后：到账待确认不进概览的待办，在复核里 ----------
test('正常持有、写了奖励、没记到账：概览只说「N 项要复核」，不一条条列成待办；复核里能选到了 / 没到 / 不知道', () => {
  const s = blankState();
  applyImport(s, readNotion(FILES, DAY), {}, T0 + 1);
  const river = Object.values(s.data.accounts).find(a => a.ending === '1111');
  assert.equal(bonusInfo(river, DAY).state, 'unknown', '待确认：不当成到账，也不当成没到');
  const items = actionItems(s, DAY);
  assert.ok(!items.some(i => i.kind === 'accBonus' && i.id === river.id), '不进开户奖励的待办');
  const review = items.find(i => i.kind === 'review');
  assert.ok(review && review.vars.n >= 1, '只有一行「N 项要复核」');
  assert.ok(reviewItems(s, DAY).some(r => r.kind === 'paid' && r.id === river.id));
  const waiting = Object.values(s.data.accounts).find(a => a.ending === '0202');
  assert.ok(items.some(i => i.kind === 'accBonus' && i.id === waiting.id), '「等待奖励入账」的照样是待办（明确在等）');
});

// ---------- 审查发现的几处（第 1 批之后） ----------
test('回归：条件里的中文完整日期（2027年1月27日前）是截止日，不读成「1 个月」「27 天」；没写「前」的日期只拿掉、不当截止', () => {
  const sub = t => readNotion([{ name: 'c.csv', text: `Card Name,Bonus & Requirements\nUnlisted (...1),"${t}"\n` }]).cards[0].rec.sub;
  const a = sub('80k (要求: 消费$3000, 2027年1月27日前)');
  assert.deepEqual([a.spend, a.months, a.days, a.by], [3000, null, null, '2027-01-27']);
  const b = sub('80k (要求: 3 个月内消费 $3,000，2026年10月23日开户)');
  assert.deepEqual([b.months, b.days, b.by], [3, null, '']);
});

test('回归：选了「不关联资料库」的卡，发卡行补上原来那张资料库卡的（Notion 没写 Bank 时不会变成「没写发卡行」）', () => {
  const s = blankState();
  const parsed = readNotion([{ name: 'c.csv', text: 'Card Name,Open Date\nChase Harbor Max (...7),2024-12-12\n' }]);
  const key = planImport(s, parsed).rows[0].key;
  applyImport(s, parsed, { [key]: { product: '' } }, T0);
  const c = Object.values(s.data.cards)[0];
  assert.deepEqual([c.product, c.name, c.issuer], ['', 'Chase Harbor Max', 'Chase']);
});

test('回归：选的文件里重复的行，尾号、日期都没写的能选「加成新的」（可能是两张）；写了的只算一次', () => {
  const csv = 'Card Name\nChase Harbor Plus\nChase Harbor Plus\nChase Harbor Max (...7)\nChase Harbor Max (...7)\n';
  const plan = planImport(blankState(), readNotion([{ name: 'c.csv', text: csv }]));
  assert.deepEqual(plan.rows.map(r => [r.status, r.actions]), [['new', ['add', 'skip']], ['dup', ['skip', 'add']], ['new', ['add', 'skip']], ['dup', []]]);
});

test('奖励那一栏写着「没有奖励」（No bonus、No SUB、无开卡奖励……）当成没写；钱夹里说过「无开卡 / 开户奖励」的，再导入也不补奖励那几项', () => {
  const sub = v => readNotion([{ name: 'c.csv', text: `Card Name,Bonus & Requirements\nX (...1),${v}\n` }]).cards[0].rec.sub;
  const bonus = v => readNotion([{ name: 'a.csv', text: `Account Name,Bonus & Requirements\nX (...1),${v}\n` }]).accounts[0].rec.bonus;
  for (const v of ['No bonus', 'no SUB', 'No welcome bonus', 'None', 'N/A', '无开卡奖励', '沒有首刷禮', '无奖励']) {
    const x = sub(v);
    assert.deepEqual([x.offer, x.spend, x.req], ['', null, ''], v);
  }
  for (const v of ['No opening bonus', '无开户奖励', '沒有開戶獎勵', 'no bonus.']) {
    const x = bonus(v);
    assert.deepEqual([x.amount, x.req], [null, ''], v);
  }
  assert.equal(sub('60k points').offer, '60k points', '真的写了奖励的照旧');
  assert.equal(sub('"No annual fee, 60k points"').offer, 'No annual fee, 60k points', '只是开头像，不当成没有');
  // 钱夹里同一张卡、同一个账户说过没有奖励：Notion 写着奖励也不补
  const have = normalizeState({ app: 'billfold', v: 2, data: {
    cards: { c_none: { id: 'c_none', updatedAt: 1, name: 'Plain Made-up Card', ending: '4321', openDate: '2025-01-05', status: 'active', sub: { none: true, req: '', paid: '' } } },
    accounts: { a_none: { id: 'a_none', updatedAt: 1, name: 'Plain Made-up Savings', ending: '8765', openDate: '2025-02-06', status: 'open', bonus: { none: true, req: '', paid: '' } } },
  } });
  const plan = planImport(have, readNotion([
    { name: 'c.csv', text: 'Card Name,Open Date,Bonus & Requirements,Bonus Received\nPlain Made-up Card (...4321),2025-01-05,"60k points (要求: Spend $4,000 in 3 months)",No\n' },
    { name: 'a.csv', text: 'Account Name,Open Date,Bonus & Requirements,Bonus Received\nPlain Made-up Savings (...8765),2025-02-06,"$300 (要求: 90天内存入$5,000)",No\n' },
  ], DAY));
  for (const kind of ['cards', 'accounts']) {
    const row = plan.rows.find(r => r.kind === kind);
    assert.equal(row.status, 'same', kind);
    assert.deepEqual(row.fills.filter(f => /^(sub|bonus)\./.test(f.field)), [], `${kind}：奖励那几项一样也不补`);
  }
});
