// 需要复核（core/review.js）和 v1 → v2 的迁移（store.js 的整理函数）：旧版推断出来的到账、年费、资料库的卡要复核，
// 到账没有不知道的和明确没到的分开，笔记里的建议（已到账、已花、截止日、达标后几天到账、以前换过卡）只当建议，采用 / 忽略；
// 迁移每台设备算得一样、整理两次不变、合并顺序无关（同步不会来回改）。全是编的数据
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { normalizeState, normalizeRecord, mergeStates, canon, blankState } from '../src/core/store.js';
import { useCatalog } from '../src/core/catalog.js';
import { reviewItems, noteHints, resolvePaid, resolveFee, resolveLink, acceptHint, dismissHint, paidGuessed } from '../src/core/review.js';
import { subInfo, cardFee } from '../src/core/cards.js';
import { bonusInfo } from '../src/core/accounts.js';
import { actionItems } from '../src/core/overview.js';

const DAY = '2026-12-03';
const P = (id, issuer, name, short, f = {}) => ({
  id, issuer, name, short, network: 'visa', kind: 'personal', fee: 0, program: 'ur', face: ['#111111', '#333333'],
  earn: [{ rate: 1, cats: ['other'] }], benefits: [], perks: [], sources: [], verified: '', asOf: '2026-06', ...f,
});
useCatalog([
  P('x-lustre', 'amex', 'Lustre Card from American Express', 'Amex Lustre', { fee: 300 }),
  P('x-drift', 'boa', 'Bank of America Drift Rewards Credit Card', 'Drift Rewards', { formerly: ['BankAmeridrift Rewards'] }),
  P('x-bounded', 'chase', 'Starlight Hotels Bounded Credit Card', 'Starlight Bounded', { fee: 95 }),
]);
after(() => useCatalog());

/** v1 的一份数据（奖励里是 done，没有 paid）：v1 的 Notion 导入按状态猜到账、把和资料库一样的年费存成 null、宽松地连资料库的卡 */
function v1State() {
  return {
    app: 'billfold', v: 1,
    data: {
      cards: {
        c_guess: { id: 'c_guess', updatedAt: 10, product: 'x-lustre', ending: '1003', status: 'closed', openDate: '2022-09-14', closeDate: '2024-10-02', fee: 200,
          sub: { offer: '60k MR', spend: 6000, months: 6, done: true, got: '' } },
        c_dated: { id: 'c_dated', updatedAt: 11, product: 'x-lustre', ending: '1004', openDate: '2025-05-14', fee: null,
          sub: { offer: '120k', spend: 5000, months: 6, done: true, got: '2025-08-14' }, notes: '已消费满 $5,000。120k 已于 08/14/2025到账。' },
        c_loose: { id: 'c_loose', updatedAt: 12, product: 'x-drift', name: 'BankAmeridrift Rewards', ending: '2718', status: 'closed', openDate: '2016-02-11', closeDate: '2021-09-30', fee: null },
        c_named: { id: 'c_named', updatedAt: 13, product: 'x-bounded', name: 'Starlight Hotels Bounded', ending: '3141', status: 'spending', openDate: '2026-10-23', fee: null,
          sub: { offer: '200k', spend: 3000, months: 3, done: false }, notes: '需在 2027-01-23 前消费满 $3,000。' },
        c_old: { id: 'c_old', updatedAt: 14, name: 'Old Shop Card', ending: '9', openDate: '2015-07-03', fee: 0,
          notes: 'Originally a store card, converted to this one on 09/2016' },
      },
      accounts: {
        a_guess: { id: 'a_guess', updatedAt: 20, name: 'Everyday Checking', bank: 'River Bank', ending: '1618', openDate: '2026-08-23',
          bonus: { amount: 500, req: '90天内直存 $1,000', done: true, got: '' }, notes: '保持月直存 $500 免月费' },
        a_noted: { id: 'a_noted', updatedAt: 21, name: 'Smartly Savings', bank: 'Some Bank', ending: '4142', status: 'closed', openDate: '2025-01-14', closeDate: '2025-08-27',
          bonus: { amount: 300, req: '存入 $25,000', done: true }, notes: '奖励已经到账，满一年再关' },
        a_wait: { id: 'a_wait', updatedAt: 22, name: 'Smartly Checking', bank: 'Some Bank', ending: '1732', status: 'pending', openDate: '2026-09-10',
          bonus: { amount: 600, req: '90天内直存 $8,000', done: false }, notes: 'Promo Code: X。达标后45天内发钱。' },
      },
      usage: {},
    },
    settings: {}, settingsAt: {},
  };
}

test('v1 → v2：done 换成 paid——有到账日期的是到了；没日期的「到了」是推断的（check: paid）；没到的、写了奖励的是明确没到；年费空着、连着资料库的进复核（check: fee）', () => {
  const s = normalizeState(v1State());
  assert.equal(s.v, 2);
  const c = s.data.cards;
  assert.deepEqual([c.c_guess.sub.paid, c.c_guess.check, 'done' in c.c_guess.sub], ['yes', ['paid'], false], '没有到账日期的「已到账」：多半是 v1 按状态猜的');
  assert.deepEqual([c.c_dated.sub.paid, c.c_dated.sub.got, c.c_dated.check], ['yes', '2025-08-14', ['fee']], '有到账日期：不算推断；年费空着跟着资料库：复核');
  assert.deepEqual([c.c_named.sub.paid, c.c_named.check], ['no', ['fee', 'link']], '写着自己的名字又连着资料库：用新规则再看一下（名字一字不差的不会列出来）');
  assert.deepEqual(c.c_loose.check, ['fee', 'link']);
  assert.deepEqual(c.c_old.check, [], '没连资料库、年费写了：没有要复核的');
  const a = s.data.accounts;
  assert.deepEqual([a.a_guess.bonus.paid, a.a_guess.check], ['yes', ['paid']]);
  assert.deepEqual([a.a_wait.bonus.paid, a.a_wait.check], ['no', []]);
  // 整理两次不变；每台设备算得一样（不盖新时间）；合并顺序无关
  assert.equal(canon(normalizeState(s)), canon(s));
  assert.equal(canon(normalizeState(v1State())), canon(s));
  assert.deepEqual([c.c_guess.updatedAt, a.a_guess.updatedAt], [10, 20], '迁移不盖新时间：别的设备上同一条照样一样新');
  const other = normalizeState(v1State());
  other.data.cards.c_guess = normalizeRecord('cards', { ...other.data.cards.c_guess, sub: { ...other.data.cards.c_guess.sub, paid: 'yes', got: '2024-04-10' }, check: [], updatedAt: 99 });
  assert.equal(canon(mergeStates(s, other)), canon(mergeStates(other, s)), '合并顺序无关');
  assert.equal(mergeStates(s, other).data.cards.c_guess.sub.got, '2024-04-10', '复核过的（新的）赢');
  assert.equal(canon(mergeStates(mergeStates(s, other), other)), canon(mergeStates(s, other)), '重复合并不变');
  // 一条 v1 的记录和一条已经是 v2 的记录合并：v1 那一条照样先迁移，不会把 v2 的 paid 盖成 done
  const v1rec = v1State().data.cards.c_guess;
  assert.equal(mergeStates(normalizeState({ data: { cards: { c_guess: v1rec } } }), other).data.cards.c_guess.sub.paid, 'yes');
});

test('reviewItems：推断的到账（paidGuess）、到账没有不知道（paid）、年费（fee）、资料库的卡对不上（link）、笔记里的建议（hint）；概览只数在用的一行', () => {
  const s = normalizeState(v1State());
  const items = reviewItems(s, DAY);
  const tag = items.map(i => `${i.kind}:${i.id}${i.hint ? ':' + i.hint.id : ''}`);
  assert.deepEqual(tag, [
    'paidGuess:a_guess', 'paidGuess:c_guess', 'paidGuess:a_noted',
    'fee:c_dated', 'fee:c_named', 'fee:c_loose',
    'link:c_loose',
    'hint:c_dated:spent:5000', 'hint:c_old:change', 'hint:a_wait:payDays:45', 'hint:a_noted:paid:yes',
  ], '每一种里在用的在前、再按名字；名字和资料库一字不差的（Starlight Hotels Bounded）不算连错；笔记里写的截止日和估出来的一样不提；已经记了到账日期的不再提到账');
  assert.ok(items.find(i => i.kind === 'fee' && i.id === 'c_dated').fee === 300, '说出资料库现在的年费');
  // 概览：只一行「N 项要复核」，数在用的
  const review = actionItems(s, DAY).find(i => i.kind === 'review');
  assert.equal(review.vars.n, items.filter(i => i.open).length);
  assert.ok(!actionItems(s, DAY).some(i => i.kind === 'accBonus' && i.id === 'a_guess'), '推断的已到账不进待办');
});

test('到账没有不知道（v2 的 paid \'\'）和明确没到（\'no\'）分开：前者进复核、不进待办；后者过了截止才进待办', () => {
  const s = blankState();
  const card = (id, paid, f = {}) => { s.data.cards[id] = normalizeRecord('cards', { id, updatedAt: 1, name: id, openDate: '2026-01-01', sub: { offer: '80k', spend: 4000, months: 3, paid }, ...f }); };
  card('c_unknown', '');
  card('c_no', 'no', { openDate: '2026-08-24' });
  assert.deepEqual([subInfo(s.data.cards.c_unknown, DAY).state, subInfo(s.data.cards.c_no, DAY).state], ['unknown', 'missed']);
  assert.deepEqual(reviewItems(s, DAY).map(i => [i.kind, i.id]), [['paid', 'c_unknown']]);
  assert.deepEqual(actionItems(s, DAY).map(i => [i.kind, i.id]), [['subMissed', 'c_no'], ['review', '']]);
});

test('复核的做法：到账（三种）、年费（固定 / 跟着资料库）、资料库的卡（保持 / 不关联）；做了就不再列', () => {
  const s = normalizeState(v1State());
  resolvePaid(s, 'cards', 'c_guess', 'yes', '', 100);
  assert.deepEqual([s.data.cards.c_guess.sub.paid, s.data.cards.c_guess.sub.got, paidGuessed(s.data.cards.c_guess)], ['yes', '', false], '确认到了：不知道哪天的不写日期');
  resolvePaid(s, 'accounts', 'a_guess', 'no', DAY, 101);
  assert.deepEqual([s.data.accounts.a_guess.bonus.paid, bonusInfo(s.data.accounts.a_guess, DAY).state], ['no', 'pending'], '其实没到：变成在等');
  resolveFee(s, 'c_dated', 300, 102);
  assert.deepEqual([s.data.cards.c_dated.fee, s.data.cards.c_dated.check], [300, []], '固定成现在的数');
  resolveFee(s, 'c_named', null, 103);
  assert.deepEqual([s.data.cards.c_named.fee, s.data.cards.c_named.check], [null, ['link']], '确认跟着资料库：年费还是 null，复核项去掉');
  resolveLink(s, 'c_loose', '', 104);
  const loose = s.data.cards.c_loose;
  assert.deepEqual([loose.product, loose.name, loose.fee, loose.check], ['', 'BankAmeridrift Rewards', 0, ['fee']], '不关联：名字留着；年费补成原来跟着的那个数（不变成不知道）');
  assert.equal(cardFee(loose), 0);
  resolveLink(s, 'c_named', 'keep', 105);
  assert.deepEqual(s.data.cards.c_named.check, []);
  assert.equal(resolveFee(s, 'c_nope', 1, 106), null);
  assert.equal(resolveFee(s, 'c_dated', -1, 106), null);
  const left = reviewItems(s, DAY).map(i => `${i.kind}:${i.id}`);
  assert.ok(!left.includes('paidGuess:c_guess') && !left.includes('paidGuess:a_guess') && !left.includes('fee:c_dated') && !left.includes('link:c_loose'));
});

test('笔记里的建议：只认说的是已经发生的（「已于…到账」「已入账」「converted to」）；采用写进去、忽略以后不再提；打算做的、没到账的不算', () => {
  const card = notes => normalizeRecord('cards', { id: 'c', updatedAt: 1, openDate: '2026-05-12', sub: { offer: '120k', spend: 5000, months: 6, paid: '' }, notes });
  assert.deepEqual(noteHints('cards', card('已消费满 $5,000。120k pts 已于 08/14/2026到账。')).map(h => [h.id, h.field, h.value, h.got || '']),
    [['spent:5000', 'spent', 5000, ''], ['paid:2026-08-14', 'paid', 'yes', '2026-08-14']]);
  assert.deepEqual(noteHints('cards', card('奖励还没到账，等下个月')).map(h => h.id), [], '没到账的不算');
  assert.deepEqual(noteHints('cards', card('明年 3 月前打算升级到高档卡，可以多拿一张免房券。')).map(h => h.id), [], '打算升级（计划）不是产品变更');
  assert.deepEqual(noteHints('cards', card('Product changed from a travel card to a no-fee card in 2015; originally opened 2011')).map(h => h.id), ['change']);
  assert.deepEqual(noteHints('cards', card('need to spend $3,000 by 2027-03-01')).map(h => h.id), ['by:2027-03-01'], '写明的截止（和估出来的不一样）');
  assert.deepEqual(noteHints('cards', card('需在 2026-11-12 前消费满')).map(h => h.id), [], '和开卡 + 6 个月估出来的一样：不提');
  assert.deepEqual(noteHints('cards', card('')).length, 0);
  const acc = normalizeRecord('accounts', { id: 'a', updatedAt: 1, status: 'pending', bonus: { amount: 600, paid: 'no' }, notes: '达标后45天内发钱。' });
  assert.deepEqual(noteHints('accounts', acc).map(h => [h.id, h.value]), [['payDays:45', 45]]);
  // 采用、忽略
  const s = blankState();
  s.data.cards.c = card('已消费满 $5,000。120k pts 已于 08/14/2026到账。');
  const [spent, paid] = noteHints('cards', s.data.cards.c);
  acceptHint(s, 'cards', 'c', spent, DAY, 10);
  acceptHint(s, 'cards', 'c', paid, DAY, 11);
  assert.deepEqual([s.data.cards.c.sub.spent, s.data.cards.c.sub.paid, s.data.cards.c.sub.got], [5000, 'yes', '2026-08-14'], '用笔记里的日期，不是今天');
  assert.deepEqual(noteHints('cards', s.data.cards.c), [], '采用了：笔记和记的一样，不再提');
  s.data.accounts.a = acc;
  dismissHint(s, 'accounts', 'a', 'payDays:45', 12);
  assert.deepEqual([noteHints('accounts', s.data.accounts.a), s.data.accounts.a.hintsOff], [[], ['payDays:45']], '忽略的记下来，以后不再提（同步到别的设备也不提）');
  assert.equal(acceptHint(s, 'cards', 'nope', spent, DAY, 13), null);
});

test('回归：取消关联资料库（复核里的「不关联资料库」）：发卡行、名字补成原来显示的，不变成「没写发卡行」「未命名」', () => {
  const s = normalizeState({ v: 2, data: { cards: { c: { id: 'c', updatedAt: 1, product: 'x-bounded', name: '', issuer: '', ending: '1', sub: { paid: '' }, check: ['link'] } } } });
  resolveLink(s, 'c', '', 2);
  const c = s.data.cards.c;
  assert.deepEqual([c.product, c.name, c.issuer, c.fee], ['', 'Starlight Hotels Bounded Credit Card', 'Chase', 95]);
});

test('回归：没写开卡日期、条件有期限的老卡（不是消费中）：到账没有不知道就是待确认，不一直「截止日待填」；消费中的照样要填截止日', () => {
  const card = status => normalizeRecord('cards', { id: 'c_' + status, updatedAt: 1, name: 'x', status, sub: { offer: '60k', spend: 4000, months: 3, paid: '' } });
  assert.deepEqual([subInfo(card('active'), DAY).state, subInfo(card('active'), DAY).byKind], ['unknown', 'ask']);
  assert.deepEqual([subInfo(card('spending'), DAY).state, subInfo(card('spending'), DAY).byKind], ['active', 'ask']);
});
