// 银行账户和公开存款产品（src/core/deposits.js）：候选只按账户写的银行列出来、不自动连；两个利率分开（自己确认的 apy、资料库照官网写的官方参考 APY）；
// 「跟随官方利率」只在资料能可靠对应时才算（定存、促销、分档、有条件、没核对过都跟随不了），跟随是算出来的、不写进 apy。
// 执行器从备份里只读存款产品的 id（先核对它们）。全是编的资料
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { depositOf, followable, accountRate, depositCandidates, referenceApy } from '../src/core/deposits.js';
import { useDeposits, useSharedChecks } from '../src/core/catalog.js';
import { normalizeRecord, normalizeState, mergeStates, blankState } from '../src/core/store.js';
import { rateText } from '../src/core/accounts.js';
import { heldDeposits } from '../tools/benefits-run.mjs';

after(() => { useDeposits(); useSharedChecks(); });
const APY = { value: 3.8, seen: '2026-11-16', uniform: true, src: 'https://example.com/rates' };
const D = (/** @type {any} */ over) => ({ id: 'x-save', name: 'Made-up Savings', brand: 'Demo Bank', bank: 'Demo Bank, N.A.', kind: 'savings', match: ['Demo Bank', 'DB'], apy: null, asOf: '2026-06', ...over });
const LIST = [D(), D({ id: 'x-check', name: 'Made-up Checking', kind: 'checking' }), D({ id: 'x-flat', name: 'Flat Savings', apy: APY }),
  D({ id: 'x-cd', name: 'Made-up CD', kind: 'cd', apy: APY }), D({ id: 'x-promo', apy: { ...APY, promo: true } }),
  D({ id: 'x-tier', apy: { ...APY, tiers: [{ value: 3.8, max: 5000 }, { value: 1, min: 5000 }] } }), D({ id: 'x-cond', apy: { ...APY, uniform: false } }),
  D({ id: 'x-other', name: 'Other Savings', bank: 'Other Bank', match: ['Other Bank'] })];
useDeposits(LIST);
const verified = { ok: APY.seen, at: APY.seen, result: 'ok', open: [] };
const checks = { 'deposit:x-flat': verified };
useSharedChecks(checks);

test('账户存的样子：product（自己选的公开产品，没选是 \'\'）、rateFollow（只有 true 才算选了）；以前的账户没有这两个字段照样读', () => {
  const a = normalizeRecord('accounts', { id: 'a_x', createdAt: 1, updatedAt: 1, name: 'Savings', bank: 'Demo Bank' });
  assert.deepEqual([a.product, a.rateFollow], ['', false]);
  const b = normalizeRecord('accounts', { id: 'a_y', createdAt: 1, updatedAt: 1, product: 'x-flat', rateFollow: 'yes' });
  assert.deepEqual([b.product, b.rateFollow], ['x-flat', false], '不是 true 的不算选了');
});

test('候选：账户的「银行」写着产品的字样（整个词、大小写和全角半角不管）才列出来，类型一样的在前；只是候选，已经选了的没有候选', () => {
  const ids = (/** @type {any} */ acc) => depositCandidates(acc).map(d => d.id);
  assert.deepEqual(ids({ bank: 'demo bank', kind: 'checking', product: '' }).slice(0, 2), ['x-check', 'x-flat'], '类型一样的在前，再按名字');
  assert.equal(ids({ bank: 'Demo Bank', kind: 'savings', product: '' }).length, 7);
  assert.deepEqual(ids({ bank: 'ＤＢ', kind: 'savings', product: '' }).includes('x-save'), true, '全角也认');
  assert.deepEqual(ids({ bank: 'DBX Credit Union', kind: 'savings', product: '' }), [], '不是整个词（DBX）不算');
  assert.deepEqual(ids({ bank: '', kind: 'savings', product: '' }), []);
  assert.deepEqual(ids({ bank: 'Demo Bank', kind: 'savings', product: 'x-save' }), [], '选了就不再给候选');
  assert.equal(depositOf({ product: 'x-flat' }).name, 'Flat Savings');
  assert.equal(depositOf({ product: 'nope' }), null);
  assert.equal(depositOf({ product: '' }), null, '没选：不按银行名自己连');
});

test('能不能跟随官方利率：定存（利率锁定）、促销、分档、有条件、官方利率没核对过、没选产品都不行；只有核对过、所有老账户一样、没有条件的才行', () => {
  const why = (/** @type {any} */ acc) => followable(acc).why;
  assert.deepEqual(['x-flat', 'x-cd', 'x-promo', 'x-tier', 'x-cond', 'x-save', ''].map(p => why({ product: p, kind: 'savings' })), ['', 'cd', 'promo', 'tiers', 'cond', 'none', 'unlinked']);
  assert.equal(why({ product: 'x-flat', kind: 'cd' }), 'cd', '账户自己是定存也不行');
});

test('账户显示的利率：默认是自己确认的；选了跟随而且能跟随才显示官方的（日子是官网看到的那天）；跟随不了照旧用自己的、说为什么；跟随不写进 apy', () => {
  const acc = { apy: 3.6, apyAt: '2026-11-27', rateNote: '', kind: 'savings', product: 'x-flat', rateFollow: false };
  assert.deepEqual(accountRate(acc), { value: 3.6, at: '2026-11-27', follow: false, blocked: '' }, '没选跟随：自己的');
  assert.deepEqual(accountRate({ ...acc, rateFollow: true }), { value: 3.8, at: '2026-11-16', follow: true, blocked: '' });
  assert.deepEqual(accountRate({ ...acc, rateFollow: true, product: 'x-tier' }), { value: 3.6, at: '2026-11-27', follow: false, blocked: 'tiers' });
  assert.deepEqual(accountRate({ ...acc, rateFollow: true, product: 'x-save', apy: null }), { value: null, at: '2026-11-27', follow: false, blocked: 'none' });
  assert.equal(rateText({ ...acc, rateFollow: true }), '3.80% APY', '列表、账户页用的一样');
  assert.equal(rateText(acc), '3.60% APY');
  assert.equal(acc.apy, 3.6);
});

test('执行器：备份里只读账户连着的存款产品 id（在用的在前、关了的在后、去重、删了的不算），不拿尾号、开户日期、余额、笔记', () => {
  const file = { state: { data: { accounts: {
    a1: { product: 'x-flat', status: 'closed', ending: '0000', notes: '编的笔记' },
    a2: { product: 'x-save', status: 'open' }, a3: { product: 'x-flat', status: 'open' }, a4: { product: '', status: 'open' },
    a5: { product: 'x-cd', status: 'open', deleted: true },
  } } } };
  assert.deepEqual(heldDeposits(file), ['deposit:x-save', 'deposit:x-flat']);
  assert.deepEqual(heldDeposits(null), []);
});

test('参考利率有数字仍需核对记录：新利率不能借用旧成功日期；失败或部分核对时保留个人利率', () => {
  const acc = { product: 'x-flat', apy: 3.6, apyAt: '2026-11-27', rateFollow: true };
  try {
    for (const check of [null, { ...verified, result: 'failed' }, { ...verified, result: 'partial' },
      { ...verified, ok: '2026-11-15' }, { ...verified, at: '2026-11-17' },
      { ...verified, open: [{ what: 'apy', why: 'unclear' }] }]) {
      useSharedChecks(check ? { 'deposit:x-flat': check } : {});
      assert.equal(followable(acc).ok, false);
      assert.equal(accountRate(acc).value, 3.6);
      assert.equal(accountRate(acc).follow, false);
    }
    useSharedChecks(checks);
    assert.equal(accountRate(acc).value, 3.8);
    for (const apy of [{ ...APY, value: NaN }, { ...APY, value: Infinity }, { ...APY, value: -1 },
      { ...APY, src: '' }, { ...APY, seen: '' }]) assert.equal(followable(acc, D({ id: 'x-flat', apy })).ok, false);
  } finally { useSharedChecks(checks); }
});

test('同步：选了的产品合并后还在——较新的一份（另一台设备后来改了别的字段，不认识的字段原样留着）、较旧的一份（还没有这个字段）都不会把它弄丢', () => {
  const st = blankState();
  st.data.accounts.a_x = { id: 'a_x', createdAt: 1, updatedAt: 100, name: 'Rainy day', bank: 'Demo Bank', product: 'x-flat', rateFollow: true };
  const mine = normalizeState(st);
  const older = normalizeState(blankState());
  older.data.accounts.a_x = { id: 'a_x', createdAt: 1, updatedAt: 50, name: 'Rainy day', bank: 'Demo Bank' };
  const later = JSON.parse(JSON.stringify(mine));
  later.data.accounts.a_x.notes = '另一台设备后来写的（编的）';
  later.data.accounts.a_x.updatedAt = 200;
  for (const m of [mergeStates(mine, older), mergeStates(older, mine), mergeStates(mine, later), mergeStates(later, mine)]) {
    assert.deepEqual([m.data.accounts.a_x.product, m.data.accounts.a_x.rateFollow], ['x-flat', true]);
  }
});


test('地区参考利率必须明确选择；未知地区不借用其他地区，系列不能跟随，个人利率保留', () => {
  const dep = D({ id: 'x-regional', regions: [
    { key: 'region-a', label: {}, apy: { ...APY, value: 0.4, uniform: false } },
    { key: 'region-b', label: {}, apy: { ...APY, value: 0.8, uniform: false } },
  ] });
  for (const rateRegion of ['', 'unknown']) {
    const a = { product: dep.id, rateRegion, apy: 2.7, apyAt: '2026-11-01', rateFollow: true };
    assert.equal(referenceApy(a, dep), null);
    assert.equal(followable(a, dep).why, 'region');
    assert.deepEqual(accountRate(a, dep), { value: 2.7, at: '2026-11-01', follow: false, blocked: 'region' });
  }
  assert.equal(referenceApy({ rateRegion: 'region-b' }, dep).value, 0.8);
  assert.equal(followable({ rateRegion: 'region-a' }, dep).why, 'cond');
  assert.equal(followable({}, D({ family: true })).why, 'family');
  const a = normalizeRecord('accounts', { id: 'a_region_demo', rateRegion: 'region-b' });
  assert.equal(a.rateRegion, 'region-b');
  assert.equal(normalizeRecord('accounts', { id: 'a_region_old' }).rateRegion, '');
});
