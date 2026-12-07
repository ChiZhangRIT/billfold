// 官方名称和自己起的名字、发卡行 / 银行跟随资料库还是用自己写的、换发卡行（core/cards.js、core/accounts.js、core/catalog.js 的 productBank）：
// 两种名字都留着，设置里选显示哪一种（关掉的照旧写当时记的）；自己写的发卡行一直留着（申请时记的），认得出是资料库那一家的跟随资料库，不挡住资料库的更新；
// 换发卡行只认实际生效的日子（公告了、预计的时间到了都不算），关掉的卡按关卡那天。全是编的资料
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { useCatalog, useDeposits, productBank } from '../src/core/catalog.js';
import { cardName, cardShort, cardIssuer, issuerFollows, bankInfo, setNameStyle, officialName } from '../src/core/cards.js';
import { accountName, accountBank, bankFollows, accountBankInfo, accountSections } from '../src/core/accounts.js';
import { L } from '../src/data/l.js';

const DAY = '2026-12-06';
const MOVE = { to: 'Next Bank, N.A.', announced: '2026-01-07', expected: L('About 24 months', '大约 24 个月', '大約 24 個月'), effective: '', src: ['https://example.com/news'] };
const PROD = { id: 'x-card', issuer: 'apple', name: 'Made-up Rewards Visa Signature Card', short: 'Made-up Rewards', fee: 0, benefits: [], earn: [], perks: [], sources: [], verified: '', asOf: '2026-06',
  bank: 'Old Bank USA', transitions: [MOVE] };
useCatalog([PROD]);
useDeposits([{ id: 'x-save', name: 'Made-up Savings Account', brand: 'Demo', bank: 'Demo Bank, N.A.', kind: 'savings', match: ['Demo', 'Demo Bank'], apy: null, asOf: '2026-06',
  transitions: [{ ...MOVE, effective: '2026-06-01' }] }]);
after(() => { useCatalog(); useDeposits(); setNameStyle(''); });
const card = (/** @type {any} */ over) => ({ id: 'c_x', product: 'x-card', name: 'My blue card', issuer: '', bankMode: '', status: 'active', closeDate: '', ...over });

test('名字：默认写自己起的；设置选了官方名称 → 连着资料库、没关掉的写官方名称（短名用资料库的短名）；关掉的、没连资料库的照旧', () => {
  setNameStyle('');
  assert.deepEqual([cardName(card()), cardShort(card()), officialName(card())], ['My blue card', 'My blue card', 'Made-up Rewards Visa Signature Card']);
  setNameStyle('official');
  assert.deepEqual([cardName(card()), cardShort(card())], ['Made-up Rewards Visa Signature Card', 'Made-up Rewards']);
  assert.equal(cardName(card({ status: 'closed' })), 'My blue card', '关掉的卡：当时记的名字');
  assert.equal(cardName(card({ product: '' })), 'My blue card', '没连资料库：只有自己的');
  const acc = { id: 'a_x', name: 'Rainy day fund', bank: 'Demo Bank', product: 'x-save', status: 'open', closeDate: '', bankMode: '' };
  assert.equal(accountName(acc), 'Made-up Savings Account');
  assert.equal(accountName({ ...acc, status: 'closed' }), 'Rainy day fund');
  setNameStyle('');
  assert.equal(accountName(acc), 'Rainy day fund');
});

test('发卡行：没写、或者写的认得出就是资料库那一家 → 跟随资料库（不挡住更新），自己写的字留着当申请时记的；写了别的 → 自己定的；自己选了的照选的', () => {
  assert.deepEqual([cardIssuer(card()), issuerFollows(card())], ['Apple', true], '没写');
  const gs = card({ issuer: 'Goldman Sachs' });
  assert.deepEqual([cardIssuer(gs), issuerFollows(gs)], ['Apple', true], '认得出是资料库那一家（以前的写法）：跟随');
  assert.equal(gs.issuer, 'Goldman Sachs', '自己写的字不清掉');
  assert.equal(bankInfo(gs, DAY).recorded, 'Goldman Sachs', '申请时记的另写一行');
  assert.equal(bankInfo(card({ issuer: 'Apple' }), DAY).recorded, '', '和品牌一样的不重复写');
  const other = card({ issuer: 'Barclays / JetBlue' });
  assert.deepEqual([cardIssuer(other), issuerFollows(other)], ['Barclays / JetBlue', false], '写了别的：当成自己定的');
  assert.equal(cardIssuer({ ...other, bankMode: 'catalog' }), 'Apple', '自己选了跟随');
  assert.equal(cardIssuer({ ...gs, bankMode: 'custom' }), 'Goldman Sachs', '自己选了自定义');
  assert.equal(cardIssuer({ ...card(), bankMode: 'custom' }), 'Apple', '自定义但没写字：还是资料库的');
  assert.equal(cardIssuer(card({ product: '', issuer: 'Some Bank' })), 'Some Bank');
});

test('换发卡行：只认实际生效的日子——公告了、预计的时间到了都不算换了；生效以后跟着换，关掉的卡按关卡那天（留着当时的）', () => {
  assert.deepEqual(productBank(PROD, DAY), { bank: 'Old Bank USA', pending: [MOVE], done: [] });
  assert.equal(productBank(PROD, '2030-01-01').bank, 'Old Bank USA', '预计的时间早过了也不算：没有实际生效的日子');
  const moved = { ...PROD, transitions: [{ ...MOVE, effective: '2027-07-01' }] };
  assert.deepEqual([productBank(moved, '2027-06-30').bank, productBank(moved, '2027-07-01').bank], ['Old Bank USA', 'Next Bank, N.A.']);
  const b = bankInfo(card(), DAY);
  assert.deepEqual([b.brand, b.bank, b.pending.length, b.done.length], ['Apple', 'Old Bank USA', 1, 0]);
  assert.deepEqual(bankInfo(card({ status: 'closed', closeDate: '2026-03-01' }), DAY).pending, [], '关掉的卡不写以后的换发卡行');
});

test('账户的银行：跟随资料库写产品的品牌、现在提供账户的银行（只认实际生效的换银行，关户的按关户那天）、开户时记的；写了别的银行当成自己的；列表按显示的银行分组', () => {
  const acc = { id: 'a_x', name: 'Rainy day fund', bank: 'Demo Bank', product: 'x-save', status: 'open', closeDate: '', bankMode: '', kind: 'savings', openDate: '2025-03-17' };
  assert.deepEqual([accountBank(acc), bankFollows(acc)], ['Demo', true]);
  const info = accountBankInfo(acc, DAY);
  assert.deepEqual([info.brand, info.bank, info.recorded, info.done.length], ['Demo', 'Next Bank, N.A.', 'Demo Bank', 1], '2026-06-01 生效了');
  assert.equal(accountBankInfo({ ...acc, status: 'closed', closeDate: '2026-05-31' }, DAY).bank, 'Demo Bank, N.A.', '关户那天还没换：写当时的');
  const mine = { ...acc, bank: 'Credit Union of Nowhere' };
  assert.deepEqual([accountBank(mine), bankFollows(mine)], ['Credit Union of Nowhere', false]);
  assert.equal(accountBank({ ...mine, bankMode: 'catalog' }), 'Demo');
  assert.equal(accountBank({ ...acc, product: '' }), 'Demo Bank', '没选产品：自己写的');
  // 「Demo Bank」（跟随资料库，显示 Demo）和自己写的「Demo」是一组
  const st = /** @type {any} */ ({ data: { accounts: { a_1: { ...acc, id: 'a_1' }, a_2: { ...acc, id: 'a_2', bank: 'Demo', product: '' } } } });
  assert.deepEqual(accountSections(st).open.map(x => [x.title, x.accounts.length]), [['Demo', 2]]);
});
