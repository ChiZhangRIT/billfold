// 影响判断的几条规则（core/accounts.js 的 closeInfo、core/deposits.js 的 rateCompare、core/cards.js 的 5/24 / 年费日期 / 截止日缺什么、开卡奖励的进度）：
// 关户提醒分开说自设持有期和条款的持有要求，日子过了不再说「哪天起可安全销户」，没有奖励记录不等于没到账；列表和详情的利率是同一个数；
// 缺日期时说缺什么、不当成 0、不猜日期；新写的奖励要明确选进度，以前的记录不被改分类；保存、同步不制造没意义的修改。全是编的数据，日子都是传进去的
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { blankState, normalizeRecord, normalizeState, mergeStates, canon } from '../src/core/store.js';
import { closeInfo, bonusInfo, saveAccount } from '../src/core/accounts.js';
import { rateCompare, accountRate } from '../src/core/deposits.js';
import { summary524, feeDateGap, nextFee, subInfo, stageOf, stageRequired, subStage, saveCard, setSubPaid, deadlineOf } from '../src/core/cards.js';
import { addDays } from '../src/core/days.js';
import { useDeposits, useSharedChecks } from '../src/core/catalog.js';
import { planImport } from '../src/core/notion.js';

// 利率用编的公开产品（不依赖资料库：每周的核对会改真实产品的利率和核对状态）
const DEP = (/** @type {any} */ over) => ({ id: 'x-save', name: '编的储蓄', brand: '编的银行', bank: '编的银行, N.A.', kind: 'savings', match: ['编的银行'], apy: null, asOf: '2026-06', ...over });
useSharedChecks({ 'deposit:x-flat': { ok: '2026-11-16', at: '2026-11-16', result: 'ok', open: [] } });
useDeposits([DEP(), DEP({ id: 'x-flat', name: '编的固定利率', apy: { value: 3.8, seen: '2026-11-16', from: '2026-11-01', uniform: true, src: 'https://example.com/rates', cond: { en: 'Made-up condition', 'zh-Hans': '编的条件', 'zh-Hant-TW': '編的條件' } } })]);
after(() => { useDeposits(); useSharedChecks(); });

const DAY = '2026-12-03';
let seq = 0;
const mkAcc = (/** @type {any} */ f = {}) => normalizeRecord('accounts', { id: 'a_t' + seq++, updatedAt: 1, name: '编的账户', ...f });
const mkCard = (/** @type {any} */ f = {}) => normalizeRecord('cards', { id: 'c_t' + seq++, updatedAt: 1, name: '编的卡', ...f });
const stateOf = (/** @type {any[]} */ cards = [], /** @type {any[]} */ accounts = []) => {
  const s = blankState();
  for (const c of cards) s.data.cards[c.id] = c;
  for (const a of accounts) s.data.accounts[a.id] = a;
  return s;
};

// ---------- 关户提醒 ----------
test('关户提醒：自设持有期那天就算满（不再说哪天起可安全销户），前一天还在等；条款的日子晚就按条款的；两个日子分开留着', () => {
  const open = addDays(DAY, -180);
  const own = mkAcc({ openDate: open, bonus: { amount: 100, paid: 'yes' } });
  assert.deepEqual([closeInfo(own, DAY).kind, closeInfo(own, DAY).until, closeInfo(own, DAY).own.left], ['met', '', 0], '那天就是今天：满了');
  assert.deepEqual([closeInfo(own, addDays(DAY, -1)).kind, closeInfo(own, addDays(DAY, -1)).until, closeInfo(own, addDays(DAY, -1)).own.left], ['wait', DAY, 1], '前一天：还差 1 天');
  // 条款要求比自设晚：提醒按条款的，两个日子都在
  const terms = mkAcc({ openDate: '2026-06-20', bonus: { amount: 100, paid: 'yes', holdMonths: 6 } });
  const ci = closeInfo(terms, DAY);
  assert.deepEqual([ci.own.date, ci.terms && ci.terms.date, ci.until, ci.last, ci.kind], ['2026-12-17', '2026-12-20', '2026-12-20', '2026-12-20', 'wait']);
  // 条款的日子到了那天、自设的早就满了：满了（「哪天起可安全销户」不会一直挂着）
  assert.deepEqual([closeInfo(terms, '2026-12-20').kind, closeInfo(terms, '2026-12-20').until, closeInfo(terms, '2027-03-01').kind], ['met', '', 'met']);
});

test('关户提醒：缺开户日期 → unknown（条款写了几个月也算不出哪天）；只写了条款原话的照样留着；关了的 → closed', () => {
  const none = closeInfo(mkAcc({ openDate: '', bonus: { amount: 100, paid: 'no', holdMonths: 6, holdNote: '编的追回条件' } }), DAY);
  assert.deepEqual([none.kind, none.own.date, none.terms && none.terms.date, none.terms && none.terms.months, none.terms && none.terms.note, none.until],
    ['unknown', '', '', 6, '编的追回条件', '']);
  const noteOnly = closeInfo(mkAcc({ openDate: addDays(DAY, -200), bonus: { amount: 100, paid: 'yes', holdNote: '编的原话' } }), DAY);
  assert.deepEqual([noteOnly.kind, noteOnly.terms && noteOnly.terms.note, noteOnly.terms && noteOnly.terms.date], ['met', '编的原话', ''], '没写多久：只按自设的算，原话照留');
  assert.equal(closeInfo(mkAcc({ status: 'closed', openDate: addDays(DAY, -10), closeDate: DAY }), DAY).kind, 'closed');
});

test('关户提醒的奖励：在追踪、没到账 → pending；写了金额、没记进度 → unknown（不猜成没到账）；没有奖励记录、到账了 → 什么都不说；旧版推断的到账 → unknown', () => {
  const open = addDays(DAY, -100);
  const b = (/** @type {any} */ bonus, /** @type {any} */ f = {}) => closeInfo(mkAcc({ openDate: open, bonus, ...f }), DAY).bonus;
  assert.equal(b({ amount: 200, paid: 'no', met: 'no' }), 'pending', '未达标');
  assert.equal(b({ amount: 200, paid: 'no', met: 'yes' }), 'pending', '已达标待到账');
  assert.equal(b({ amount: 200 }, { status: 'pending' }), 'pending', '等待奖励入账');
  assert.equal(b({ amount: 200, paid: '' }), 'unknown');
  assert.equal(b({}), '', '没有奖励记录：不等于没到账');
  assert.equal(b({ req: '只写了要求', paid: '' }), 'unknown', '只写了要求、没写金额（积分、免房这类）：有记录、进度不知道 → 待确认');
  assert.equal(b({ req: '编的 50,000 points', paid: 'no', met: 'no' }), 'pending', '没写金额、明确未达标：待到账');
  assert.equal(b({ req: '编的 50,000 points', paid: 'yes', met: 'yes' }), '', '没写金额、到账了：不另说');
  assert.equal(b({ amount: 200, paid: 'yes' }), '');
  assert.equal(b({ amount: 200, paid: 'yes', got: '' }, { check: ['paid'] }), 'unknown');
});

// ---------- 利率 ----------
test('利率：跟随时官网那格不再写数、自己记的另一个数留着对照；没跟随、一样的说一样，不一样的留着对照；条件照写', () => {
  const follow = mkAcc({ product: 'x-flat', rateFollow: true, apy: 3.6, apyAt: '2026-11-27', kind: 'savings' });
  const rc = rateCompare(follow);
  assert.deepEqual([rc.rate.value, rc.rate.follow, rc.showValue, rc.same], [3.8, true, false, false], '跟随：显示官网的，官网那格不重复写数');
  assert.deepEqual(rc.mine, { value: 3.6, at: '2026-11-27' }, '跟随着、自己记的不一样：对照不丢');
  assert.ok(rc.official && rc.official.cond && rc.official.from, '条件、生效日期照样带着');
  assert.equal(rateCompare(mkAcc({ product: 'x-flat', rateFollow: true, apy: 3.8, kind: 'savings' })).mine, null, '跟随着、一样的：不另写');
  const same = rateCompare(mkAcc({ product: 'x-flat', apy: 3.8, kind: 'savings' }));
  assert.deepEqual([same.rate.value, same.rate.follow, same.same, same.showValue, same.mine], [3.8, false, true, false, null]);
  const diff = rateCompare(mkAcc({ product: 'x-flat', apy: 3.6, kind: 'savings' }));
  assert.deepEqual([diff.rate.value, diff.same, diff.showValue, diff.official && diff.official.value], [3.6, false, true, 3.8], '不一样：自己的照旧，官网的留着对照');
  // 选了跟随、但这个产品官网利率还没核对：跟随不了，照旧是自己记的
  const blocked = rateCompare(mkAcc({ product: 'x-save', rateFollow: true, apy: 0.01 }));
  assert.deepEqual([blocked.rate.value, blocked.rate.follow, blocked.rate.blocked, blocked.official], [0.01, false, 'none', null]);
  assert.equal(accountRate(follow).value, rc.rate.value, '列表（accountRate）和详情（rateCompare）同一个数');
});

test('关户提醒的临界：自设已满、条款还没满 → 还在等（按条款的日子）；条款那天就满；前一天还差 1 天', () => {
  const acc = mkAcc({ openDate: '2026-03-03', bonus: { amount: 100, paid: 'no', met: 'yes', holdMonths: 6 } });
  const a = closeInfo(acc, '2026-08-31');
  assert.deepEqual([a.own.date, a.kind, a.until, a.own.left, a.terms && a.terms.left, a.bonus], ['2026-08-30', 'wait', '2026-09-03', -1, 3, 'pending'], '自设 8月30日满了，条款 9月3日：还在等');
  assert.deepEqual([closeInfo(acc, '2026-09-02').until, closeInfo(acc, '2026-09-02').terms.left], ['2026-09-03', 1], '条款前一天');
  assert.deepEqual([closeInfo(acc, '2026-09-03').kind, closeInfo(acc, '2026-09-03').until, closeInfo(acc, '2026-09-03').terms.left], ['met', '', 0], '条款那天就算满');
  // 条款记了、日子算不出：有缺口，不说都满了
  const noLen = closeInfo(mkAcc({ openDate: addDays(DAY, -200), bonus: { amount: 100, paid: 'yes', holdNote: '编的原话' } }), DAY);
  assert.deepEqual([noLen.kind, noLen.gap], ['met', 'noLength']);
  assert.equal(closeInfo(mkAcc({ openDate: '', bonus: { amount: 100, holdMonths: 6 } }), DAY).gap, 'noOpen');
});

test('开户奖励明确选了「待确认」：不因为账户还是「等待奖励入账」就当成在等；以前的记录照旧', () => {
  const s = stateOf([], [mkAcc({ id: 'a_p', status: 'pending', openDate: '2026-11-01', bonus: { amount: 300, days: 90, paid: 'no', met: 'no' } })]);
  assert.equal(bonusInfo(s.data.accounts.a_p, DAY).state, 'pending');
  s.data.accounts.a_p = { ...s.data.accounts.a_p, bonus: { ...s.data.accounts.a_p.bonus, met: '', paid: '' } };
  assert.equal(bonusInfo(s.data.accounts.a_p, DAY).state, 'unknown', '状态还是等待奖励入账，但明确选了待确认');
  assert.equal(closeInfo(s.data.accounts.a_p, DAY).bonus, 'unknown');
  assert.equal(bonusInfo(mkAcc({ status: 'pending', bonus: { amount: 300, paid: '' } }), DAY).state, 'pending', '以前的记录（没有 met）：等待奖励入账照旧算在等');
});

test('选了公开产品保存：不覆盖自己记的利率，也不自动打开跟随', () => {
  const s = blankState();
  const a = saveAccount(s, { name: '编的储蓄', bank: 'Ally', kind: 'savings', status: 'open', apy: '3.6', apyAt: '2026-11-27', product: 'ally-savings', safeDays: '180', bonus: {} }, 1_800_000_000_000);
  assert.ok(a);
  assert.deepEqual([a.apy, a.apyAt, a.product, a.rateFollow], [3.6, '2026-11-27', 'ally-savings', false]);
  assert.equal(accountRate(a).value, 3.6);
});

// ---------- 缺日期 ----------
test('缺日期：5/24 已知的照数、缺开卡日期的另数（不当成 0、不认定计入）；年费日期缺依据说缺什么；截止日算不出说缺什么，不猜', () => {
  const s = stateOf([mkCard({ openDate: '2026-01-10' }), mkCard({ openDate: '' }), mkCard({ openDate: '', business: true })]);
  const r = summary524(s, DAY);
  assert.deepEqual([r.count, r.unknown], [1, 1], '商业卡缺日期也不计入 5/24，不算待确认');
  // 年费：有年费、没有开卡日期也没写卡年 → 缺依据；写了卡年就算得出
  const gap = mkCard({ fee: 95 });
  assert.deepEqual([nextFee(gap, DAY), feeDateGap(gap)], [null, 'anchor']);
  assert.equal(feeDateGap(mkCard({ fee: 95, anniv: '03-01' })), '');
  assert.equal(feeDateGap(mkCard({ fee: 0 })), '', '免年费：没什么可补的');
  assert.equal(feeDateGap(mkCard({ fee: 95, status: 'closed' })), '', '关了：不扣');
  // 截止日
  assert.equal(deadlineOf({ months: 3 }, '').need, 'openDate');
  const sub = subInfo(mkCard({ openDate: '', status: 'spending', sub: { offer: '编的 60k', spend: 4000, months: 3, paid: 'no' } }), DAY);
  assert.deepEqual([sub.state, sub.by, sub.byKind, sub.need], ['active', '', 'ask', 'openDate'], '没猜日期，说缺开卡日期');
});

// ---------- 开卡奖励的进度 ----------
test('开卡奖励的进度：明确选的为准，不按卡的状态猜；以前的记录照旧（「刚开卡消费中」照样算进行中）；已达标过了截止不算错过', () => {
  const base = { openDate: '2026-11-01', status: 'active' };
  const noWin = (/** @type {any} */ sub, /** @type {any} */ f = {}) => subInfo(mkCard({ ...base, ...f, sub: { offer: '编的 50k', spend: 3000, ...sub } }), DAY);
  assert.equal(noWin({ paid: 'no', met: 'no' }).state, 'active', '选了未达标：进行中（正常持卡也是）');
  assert.equal(noWin({ paid: '', met: '' }).state, 'unknown', '选了待确认、没有期限：待确认');
  assert.equal(noWin({ paid: '', met: '' }, { status: 'spending' }).state, 'unknown', '选了待确认：不因为「刚开卡消费中」就当成进行中');
  assert.equal(noWin({ paid: '' }, { status: 'spending' }).state, 'active', '以前的记录（没有 met）照旧：消费中算进行中');
  assert.equal(noWin({ paid: '' }).state, 'unknown', '以前的记录：正常持卡、没期限 → 待确认（不改分类）');
  const q = noWin({ paid: 'no', met: 'yes', months: 1 });
  assert.deepEqual([q.state, q.qualified], ['active', true], '已达标：过了截止也只等到账');
  assert.equal(noWin({ paid: 'no', met: 'no', months: 1 }).state, 'missed', '未达标、过了截止：错过了');
  // 明确选了「待确认」：截止日没到、到期当天、过了都是待确认（不按「还差多少」催）；以前的记录照旧
  for (const d of ['2026-12-03', '2027-02-01', '2027-02-02']) assert.equal(subInfo(mkCard({ ...base, sub: { offer: '编的 50k', spend: 3000, months: 3, paid: '', met: '' } }), d).state, 'unknown', d);
  assert.equal(subInfo(mkCard({ ...base, sub: { offer: '编的 50k', spend: 3000, months: 3, paid: '' } }), DAY).state, 'active', '以前的记录、截止没到：照旧进行中');
  // 明确未达标、已花够：照样是进行中、不当成已达标
  const spent = subInfo(mkCard({ ...base, sub: { offer: '编的 50k', spend: 3000, spent: 3000, months: 3, paid: 'no', met: 'no' } }), DAY);
  assert.deepEqual([spent.state, spent.qualified, spent.left, spent.explicit], ['active', false, 0, true]);
  // 进度 ↔ 记录
  assert.deepEqual([stageOf({ paid: 'no' }), stageOf({ paid: 'no', met: 'no' }), stageOf({ paid: 'no', met: 'yes' }), stageOf({ paid: 'yes' }), stageOf({ paid: 'yes' }, ['paid'])],
    ['unknown', 'unmet', 'qualified', 'received', 'unknown'], '只记了没到账：待确认，不猜成未达标');
  assert.equal(subStage(mkCard({ sub: { offer: 'x', paid: 'no', met: 'yes' } })), 'qualified');
  // 新写的奖励要选；已有的不要求重选
  assert.equal(stageRequired({ had: false, has: true, stage: '' }), true);
  assert.equal(stageRequired({ had: false, has: true, stage: 'unknown' }), false, '选了待确认也算选过');
  assert.equal(stageRequired({ had: true, has: true, stage: '' }), false);
  assert.equal(stageRequired({ had: false, has: false, stage: '' }), false);
});

test('保存、同步不制造没意义的修改：以前的卡（没有 met）原样保存不盖新时间、不补空值；整理两遍一样；合并顺序无关；标记到账连达标一起记', () => {
  const s = stateOf([mkCard({ id: 'c_old', updatedAt: 5, openDate: '2025-01-09', sub: { offer: '编的 80k', spend: 4000, months: 3, paid: 'no' } })]);
  const c0 = s.data.cards.c_old;
  const input = { ...c0, id: 'c_old', sub: { ...c0.sub } };
  delete input.sub.met;
  const saved = saveCard(s, input, 1_800_000_000_000);
  assert.equal(saved.updatedAt, 5, '内容没变：不盖新时间');
  assert.ok(!('met' in s.data.cards.c_old.sub), '不凭空写一个 met');
  // 选了待确认（met ''）：写一次，再存同样的不再改
  const chose = saveCard(s, { ...input, sub: { ...input.sub, paid: '', met: '' } }, 1_800_000_001_000);
  assert.deepEqual([chose.sub.met, chose.sub.paid, chose.updatedAt], ['', '', 1_800_000_001_000]);
  assert.equal(saveCard(s, { ...input, sub: { ...input.sub, paid: '', met: '' } }, 1_800_000_002_000).updatedAt, 1_800_000_001_000);
  // 整理两遍一样（met 留着；没有的不补）
  const st = normalizeState(structuredClone(s));
  assert.deepEqual(canon(normalizeState(structuredClone(st))), canon(st));
  assert.equal(normalizeRecord('cards', { id: 'c_x', sub: { offer: 'x', paid: 'no' } }).sub.met, undefined);
  // 两台设备：一台选了进度、一台没动，合并结果和顺序无关
  const other = structuredClone(stateOf([mkCard({ id: 'c_old', updatedAt: 5, openDate: '2025-01-09', sub: { offer: '编的 80k', spend: 4000, months: 3, paid: 'no' } })]));
  assert.deepEqual(canon(mergeStates(s, other)), canon(mergeStates(other, s)));
  assert.equal(mergeStates(s, other).data.cards.c_old.sub.met, '', '整条取较新的');
  // 「标记为已到账」：到账就是达标了
  const got = setSubPaid(s, 'c_old', 'yes', DAY, 1_800_000_003_000);
  assert.deepEqual([got.sub.paid, got.sub.met, got.sub.got], ['yes', 'yes', DAY]);
});

test('开户奖励选了待确认：照实是待确认；新记录不凭空写空的 met；Notion 再导入不拿按状态推断的到账改掉明确选过的进度', () => {
  const s = blankState();
  const a = saveAccount(s, { name: '编的', bank: '编的银行', status: 'open', safeDays: '180', bonus: { amount: '300', paid: '', met: '' } }, 1_800_000_000_000);
  assert.equal(bonusInfo(a, DAY).state, 'unknown', '选了待确认：照实是待确认');
  assert.ok(!('met' in a.bonus), '待确认的 met 是空的：新记录不写空值（和以前一样）');
  // 卡：明确选了「待确认」（met ''），Notion 里状态是「刚开卡消费中」推断出还没到账：不补
  const st = stateOf([mkCard({ id: 'c_n', name: 'Made Up Card', issuer: 'Made Up Bank', openDate: '2026-11-01', status: 'spending', ending: '1234',
    sub: { offer: '60k', spend: 4000, months: 3, paid: '', met: '' } })]);
  const parsed = { cards: [{ key: 'r1', kind: 'cards', rec: normalizeRecord('cards', { id: 'tmp', name: 'Made Up Card', issuer: 'Made Up Bank', openDate: '2026-11-01', status: 'spending', ending: '1234',
    sub: { offer: '60k', spend: 4000, months: 3, paid: 'no' } }), warn: [] }] };
  const fillsFor = (/** @type {any} */ state) => planImport(state, parsed).rows[0].fills || [];
  assert.ok(!fillsFor(st).some(f => f.field === 'sub.paid'), '明确选过进度：不补');
  delete st.data.cards.c_n.sub.met;
  assert.deepEqual(fillsFor(st).filter(f => f.field === 'sub.paid'), [{ field: 'sub.paid', from: '', to: 'no' }], '以前的记录照旧补（不改以前的导入规则）');
});
