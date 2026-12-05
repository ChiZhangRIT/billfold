// 以前（这一版以前）的数据里「要求」的兼容：卡以前没有 req，导入的整格原文存在 sub.terms 里（现在不显示）——
// 拿得准的（「奖励 (要求: …)」，括号外面就是现在的奖励）读的时候补进 req，不盖新时间；拿不准的、账户的要求和原文对不上的进「需要复核」问一次；
// 补了、点了「不用了」、编辑页改过「要求」以后不再问；读、存、同步（两台设备一新一旧、一样新）、本机快照都不丢要求和原文。全是编的数据
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalizeState, normalizeRecord, mergeStates, canon, blankState } from '../src/core/store.js';
import { subReqFromTerms, bonusReqFromTerms } from '../src/core/util.js';
import { reviewItems, legacyReqOf, acceptLegacyReq, dismissHint } from '../src/core/review.js';
import { saveCard } from '../src/core/cards.js';
import { saveAccount } from '../src/core/accounts.js';
import * as state from '../src/core/state.js';
import { STATE_KEY, readStoredState } from '../src/core/persistence.js';
import { fakeStorage } from './helpers/dom.mjs';

const DAY = '2026-12-03';
const TERMS = '60k Comet Points (要求: Spend $2,500 in 4 months + add an authorized user)';
/** 以前的版本存的一张卡：开卡奖励里没有 req，整格原文在 terms */
const oldCard = (id, sub = {}, f = {}) => ({ id, updatedAt: 1000, createdAt: 1000, product: '', name: '编的 Lustre 卡', issuer: 'Harbor Bank', status: 'active', openDate: '2025-04-17',
  sub: { offer: '60k Comet Points', terms: TERMS, spend: 2500, months: 4, days: null, basis: '', by: '', spent: null, paid: '', got: '', ...sub }, ...f });
/** 以前的版本存的一个账户：req 是钱数后面的字（「(要求: …)」写成「要求：…」），整格原文在 terms */
const oldAcc = (id, bonus = {}) => ({ id, updatedAt: 1000, createdAt: 1000, name: '编的储蓄', bank: 'Maple Bank', status: 'open', openDate: '2025-02-01',
  bonus: { amount: 250, req: '要求：存入 $10,000 保持 60 天', terms: '$250 (要求: 存入 $10,000 保持 60 天)', months: null, days: 60, basis: '', by: '', payBy: '', payDays: null, paid: '', got: '', ...bonus } });
const stateOf = (cards = [], accounts = []) => normalizeState({ app: 'billfold', v: 2, data: {
  cards: Object.fromEntries(cards.map(c => [c.id, c])), accounts: Object.fromEntries(accounts.map(a => [a.id, a])), usage: {}, vouchers: {} } });
const reqItems = s => reviewItems(s, DAY).filter(r => r.kind === 'req').map(r => [r.col, r.id, r.req]);

test('原文拆要求：只有一个「要求」括号、括号外面就是现在的奖励才算拿得准；别的不猜（几个括号用「 · 」隔开）', () => {
  assert.deepEqual(subReqFromTerms('60k Comet Points', TERMS), { req: 'Spend $2,500 in 4 months + add an authorized user', sure: true });
  assert.deepEqual(subReqFromTerms(' 60k  Comet Points ', '60k Comet Points  (要求：Spend $2,500 in 4 months)'), { req: 'Spend $2,500 in 4 months', sure: true }, '空白不算不一样');
  assert.deepEqual(subReqFromTerms('75k Comet Points', TERMS), { req: '60k Comet Points · Spend $2,500 in 4 months + add an authorized user', sure: false }, '奖励后来改过：不知道原文还算不算');
  assert.deepEqual(subReqFromTerms('60k', '60k (要求: Spend $2.5k in 4 months) (要求: add an AU)'), { req: 'Spend $2.5k in 4 months · add an AU', sure: false });
  assert.deepEqual(subReqFromTerms('60k', 'Spend $2.5k in 120 days, referral link only'), { req: 'Spend $2.5k in 120 days, referral link only', sure: false }, '自己在「条件原文」里写的');
  assert.deepEqual([subReqFromTerms('60k', '60k'), subReqFromTerms('60k', ''), subReqFromTerms('', undefined)], [{ req: '', sure: true }, { req: '', sure: true }, { req: '', sure: true }]);
  assert.deepEqual(bonusReqFromTerms('$250 (要求: 存入 $10,000 保持 60 天)'), { req: '存入 $10,000 保持 60 天', old: '要求：存入 $10,000 保持 60 天' });
  assert.deepEqual(bonusReqFromTerms('$1,000 存入 $50k，90 天内'), { req: '存入 $50k，90 天内', old: '存入 $50k，90 天内' });
});

test('读以前的卡：拿得准的补进 req（不盖新时间，再整理一遍不变，原文照样留着）；有 req 这个键的不补（空的也是自己清掉的）；拿不准的不补', () => {
  const s = stateOf([oldCard('c_sure'), oldCard('c_empty', { req: '' }), oldCard('c_mine', { req: '自己写的要求' }), oldCard('c_odd', { terms: 'Spend $2.5k in 120 days, referral link only' })]);
  const c = s.data.cards;
  assert.deepEqual([c.c_sure.sub.req, c.c_sure.sub.terms, c.c_sure.updatedAt], ['Spend $2,500 in 4 months + add an authorized user', TERMS, 1000]);
  assert.deepEqual([c.c_empty.sub.req, c.c_mine.sub.req, c.c_odd.sub.req], ['', '自己写的要求', '']);
  assert.equal(canon(normalizeState(JSON.parse(JSON.stringify(s)))), canon(s), '整理过的再整理不变');
});

test('需要复核的「奖励的要求」：拿得准、已经补上的不问；拿不准的、req 空着而原文有要求的、自己写过但原文拿不准的问；账户的要求和原文对不上才问', () => {
  const s = stateOf(
    [oldCard('c_sure'), oldCard('c_empty', { req: '' }), oldCard('c_mine', { req: '自己写的要求' }), oldCard('c_odd', { terms: 'Spend $2.5k in 120 days, referral link only' }),
      oldCard('c_oddmine', { req: '自己写的要求', terms: 'Spend $2.5k in 120 days, referral link only' }), oldCard('c_none', { terms: '60k Comet Points' })],
    [oldAcc('a_same'), oldAcc('a_new', { req: '存入 $10,000 保持 60 天' }), oldAcc('a_cleared', { req: '' }), oldAcc('a_edited', { req: '存入 $10,000' }),
      oldAcc('a_noterms', { terms: '' })]);
  assert.deepEqual(reqItems(s).sort(), [
    ['accounts', 'a_cleared', '存入 $10,000 保持 60 天'],
    ['accounts', 'a_edited', '存入 $10,000 保持 60 天'],
    ['cards', 'c_empty', 'Spend $2,500 in 4 months + add an authorized user'],
    ['cards', 'c_odd', 'Spend $2.5k in 120 days, referral link only'],
    ['cards', 'c_oddmine', 'Spend $2.5k in 120 days, referral link only'],
  ].sort(), '以前导入时 req 是「要求：…」、原文是「$250 (要求: …)」的对得上：不问');
  assert.equal(legacyReqOf('cards', s.data.cards.c_mine), '', '原文拿得准、自己写过要求：那是自己写的，不问');
});

test('补进要求：只在「要求」空着时补，补了记 hintsOff 不再问；写过的不盖掉；「不用了」也不再问，要求不动', () => {
  const s = stateOf([oldCard('c_empty', { req: '' }), oldCard('c_oddmine', { req: '自己写的要求', terms: 'Spend $2.5k in 120 days, referral link only' })], [oldAcc('a_cleared', { req: '' })]);
  const c = acceptLegacyReq(s, 'cards', 'c_empty', 5000);
  assert.deepEqual([c.sub.req, c.sub.terms, c.hintsOff, c.updatedAt], ['Spend $2,500 in 4 months + add an authorized user', TERMS, ['req'], 5000]);
  assert.equal(acceptLegacyReq(s, 'cards', 'c_empty', 6000), null, '补过了');
  assert.equal(acceptLegacyReq(s, 'cards', 'c_oddmine', 6000), null, '写过的不盖掉（要改去编辑页）');
  assert.equal(s.data.cards.c_oddmine.sub.req, '自己写的要求');
  dismissHint(s, 'cards', 'c_oddmine', 'req', 6000);
  assert.equal(acceptLegacyReq(s, 'accounts', 'a_cleared', 7000).bonus.req, '存入 $10,000 保持 60 天');
  assert.deepEqual(reqItems(s), [], '都处理过了');
  assert.equal(s.data.cards.c_oddmine.sub.req, '自己写的要求');
  assert.equal(acceptLegacyReq(s, 'cards', 'c_gone', 8000), null);
});

test('编辑页保存：改了「要求」就算复核过了（hintsOff 记 req）；原文、不认识的字段照样留着；没改要求的照旧问', () => {
  const s = stateOf([oldCard('c_odd', { terms: 'Spend $2.5k in 120 days, referral link only', future: 1 }), oldCard('c_other', { terms: 'Spend $2.5k in 120 days, referral link only' })],
    [oldAcc('a_edited', { req: '存入 $10,000' })]);
  const base = (c) => ({ ...c, sub: { ...c.sub } });
  const c = saveCard(s, { ...base(s.data.cards.c_odd), sub: { ...s.data.cards.c_odd.sub, req: 'Spend $2.5k in 120 days · referral link only' } }, 5000);
  assert.deepEqual([c.sub.req, c.sub.terms, c.sub.future, c.hintsOff], ['Spend $2.5k in 120 days · referral link only', 'Spend $2.5k in 120 days, referral link only', 1, ['req']]);
  const same = saveCard(s, { ...base(s.data.cards.c_other), notes: '只改了笔记' }, 5000);
  assert.deepEqual([same.sub.req, same.hintsOff], ['', []]);
  const a = saveAccount(s, { ...s.data.accounts.a_edited, bonus: { ...s.data.accounts.a_edited.bonus, req: '存入 $10,000 保持 60 天，另外开借记卡' } }, 5000);
  assert.deepEqual([a.bonus.req, a.bonus.terms, a.hintsOff], ['存入 $10,000 保持 60 天，另外开借记卡', '$250 (要求: 存入 $10,000 保持 60 天)', ['req']]);
  assert.deepEqual(reqItems(s), [['cards', 'c_other', 'Spend $2.5k in 120 days, referral link only']]);
});

test('同步：两台设备一样新（一台是旧版存的、一台是新版整理过的）合起来一样、要求不丢；旧版后来又改过这张卡（更新、没有 req）也照样补上', () => {
  const raw = { app: 'billfold', v: 2, data: { cards: { c_1: oldCard('c_1') }, accounts: { a_1: oldAcc('a_1', { req: '' }) }, usage: {}, vouchers: {} } };
  const mine = normalizeState(JSON.parse(JSON.stringify(raw)));
  const theirs = JSON.parse(JSON.stringify(raw));
  const ab = mergeStates(mine, normalizeState(theirs)), ba = mergeStates(normalizeState(theirs), mine);
  assert.equal(canon(ab), canon(ba), '顺序无关');
  assert.equal(ab.data.cards.c_1.sub.req, 'Spend $2,500 in 4 months + add an authorized user');
  assert.equal(ab.data.cards.c_1.sub.terms, TERMS);
  // 旧版的设备后来改了名字（更新的一份，开卡奖励里还是没有 req）：合进来以后照样按原文补上
  const later = JSON.parse(JSON.stringify(raw));
  later.data.cards.c_1 = { ...later.data.cards.c_1, name: '旧版上改的名字', updatedAt: 2000 };
  const m = mergeStates(mine, normalizeState(later));
  assert.deepEqual([m.data.cards.c_1.name, m.data.cards.c_1.sub.req], ['旧版上改的名字', 'Spend $2,500 in 4 months + add an authorized user']);
  // 新版补进要求（更新的一份）合给别的设备：别的设备拿到的就是补好的
  acceptLegacyReq(mine, 'accounts', 'a_1', 3000);
  const back = mergeStates(normalizeState(theirs), mine);
  assert.deepEqual([back.data.accounts.a_1.bonus.req, back.data.accounts.a_1.hintsOff], ['存入 $10,000 保持 60 天', ['req']]);
});

test('本机保存：以前存的数据读出来补上的要求，改了别的卡、存下来再读还在（这张卡的修改时间不变）；再打开还在', () => {
  const raw = { app: 'billfold', v: 2, data: { cards: { c_1: oldCard('c_1'), c_2: oldCard('c_2', { terms: '' }, { name: '另一张' }) }, accounts: {}, usage: {}, vouchers: {} },
    settings: {}, settingsAt: {} };
  const st = fakeStorage([[STATE_KEY, JSON.stringify(raw)]]);
  state.load({ storage: st, locks: null });
  assert.equal(state.getState().data.cards.c_1.sub.req, 'Spend $2,500 in 4 months + add an authorized user');
  state.mutate(s => { s.data.cards.c_2 = normalizeRecord('cards', { ...s.data.cards.c_2, name: '另一张（改过）', updatedAt: 9000 }); });
  // 存下来的（快照 + 这次改动的日志）再读出来：补上的要求、原文都在，这张卡的修改时间不变
  const c1 = readStoredState(st).data.cards.c_1;
  assert.deepEqual([c1.sub.req, c1.sub.terms, c1.updatedAt], ['Spend $2,500 in 4 months + add an authorized user', TERMS, 1000]);
  assert.equal(readStoredState(st).data.cards.c_2.name, '另一张（改过）');
  state.load({ storage: st, locks: null });
  assert.equal(state.getState().data.cards.c_1.sub.req, 'Spend $2,500 in 4 months + add an authorized user');
  state.load({ storage: null });
});
