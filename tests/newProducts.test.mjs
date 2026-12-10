// 新补的两个基础产品（docs/research/merchant-product-evidence-2026-12-10.md 里已确认的部分）：U.S. Bank Smartly Checking、Micro Center Insider。
// 只核对资料写的是研究文档确认过的、缺口照实留着：两档 APY 不当成统一利率、不开跟随、不改账户自己记的；商店卡的卡组织、现行年费没确认就是 null，
// 不凑成 Visa / 0，年费合计、列表、选卡面板、编辑页都不把它当免年费；怎么攒点没确认不进「用哪张卡」；只是可选的产品，不自动连到已有的卡、账户。
// 用的是真的资料库（只查这两个产品）；用户的卡、账户全是编的
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DEPOSITS, CARDS } from '../src/data/catalog.js';
import { SHARED_CHECKS, CHECKS } from '../src/data/checks.js';
import { depositCandidates, followable, accountRate, rateCompare } from '../src/core/deposits.js';
import { product, productMatch } from '../src/core/catalog.js';
import { cardFee, feeSource, cardTotals } from '../src/core/cards.js';
import { bestCards, storeCardCount, earnRows } from '../src/core/earn.js';
import { normalizeState, normalizeRecord } from '../src/core/store.js';
import { CATEGORIES } from '../src/data/categories.js';

const DAY = '2026-12-10';
const state = (cards = {}, accounts = {}) => normalizeState({ app: 'billfold', v: 2, data: { cards, accounts } });
const card = (id, over) => normalizeRecord('cards', { id, name: '', status: 'active', updatedAt: 1, ...over });

test('U.S. Bank Smartly Checking：名称、银行、类型照官方；APY 两档（低于 $25,000 是 0.001%，$25,000 起 0.005%），不当成统一利率、不写生效日；只核实了这几项（部分）', () => {
  const d = DEPOSITS.find(x => x.id === 'usbank-smartly-checking');
  assert.ok(d);
  assert.deepEqual([d.name, d.brand, d.bank, d.kind], ['U.S. Bank Smartly Checking', 'U.S. Bank', 'U.S. Bank National Association', 'checking']);
  assert.deepEqual(d.apy.tiers, [{ value: 0.001, min: 0, max: 25000 }, { value: 0.005, min: 25000 }]);
  assert.deepEqual([d.apy.value, d.apy.uniform, d.apy.seen, d.apy.from], [0.001, false, '2026-12-10', undefined], '低档的数和分档一起给；两份来源的有效日期不一样，不写成生效日');
  assert.match(d.apy.cond.en, /0\.001% below \$25,000, 0\.005% at \$25,000 and above/);
  assert.match(d.note['zh-Hans'], /不是 Smartly Savings，也不是信用卡/);
  assert.deepEqual(SHARED_CHECKS['deposit:usbank-smartly-checking'], { ok: '', at: '2026-12-10', result: 'partial', open: [{ what: 'coverage', why: 'partial' }] }, '限定字段的核实：部分，不是完整成功');
  // 跟随不了（分档）；选了产品、勾了跟随也照旧显示自己记的利率，不改 apy
  const acc = { id: 'a_x', bank: 'U.S. Bank', kind: 'checking', product: 'usbank-smartly-checking', rateFollow: true, apy: 0.25, apyAt: '2026-11-01' };
  assert.deepEqual(followable(acc), { ok: false, why: 'tiers' });
  assert.deepEqual(accountRate(acc), { value: 0.25, at: '2026-11-01', follow: false, blocked: 'tiers' });
  assert.equal(rateCompare(acc).same, false);
  assert.equal(acc.apy, 0.25);
});

test('Smartly Checking 只是候选：写着 U.S. Bank 的支票账户列出它（排在前面），不自动连；已经选了别的产品、选了「不选」的照旧', () => {
  const cands = depositCandidates({ bank: 'US Bank', kind: 'checking', product: '' });
  assert.equal(cands[0].id, 'usbank-smartly-checking');
  assert.deepEqual(depositCandidates({ bank: 'U.S. Bank', kind: 'checking', product: 'wf-everyday-checking' }), [], '已经选了的没有候选');
  const s = state({}, { a_x: normalizeRecord('accounts', { id: 'a_x', name: 'Everyday', bank: 'U.S. Bank', kind: 'checking', updatedAt: 1 }) });
  assert.equal(s.data.accounts.a_x.product, '', '读进来不会自己连上');
});

test('Micro Center Insider：商店卡，只在 Micro Center 店内用；发卡银行 Wells Fargo；卡组织、现行年费没确认就是 null（不凑成 Visa / 0）；怎么攒点没确认（即刻折扣不当成返现）', () => {
  const p = CARDS.find(c => c.id === 'micro-center-insider');
  assert.ok(p);
  assert.deepEqual([p.name, p.issuer, p.bank, p.network, p.fee, p.program, p.earn.length], ['Micro Center Insider Credit Card', 'wf', 'Wells Fargo Bank, N.A.', null, null, '', 0]);
  assert.deepEqual(p.store, { merchant: 'micro-center', inStore: true, online: false });
  assert.ok(p.pending.some(x => x.on === 'fee' && /截至 2022 年 10 月/.test(x.text['zh-Hans'])), '免年费只是 2022 年协议里的历史资料：写在待确认里');
  assert.ok(p.pending.some(x => /即刻 5% 折扣/.test(x.text['zh-Hans']) && /不当成返现/.test(x.text['zh-Hans'])));
  assert.ok(p.sources.includes('https://www.microcenter.com/site/content/mcinsidercard.aspx'), '打不开的专属产品页也留着，下次核对再试');
  assert.equal(CHECKS['micro-center-insider'].result, 'partial');
  assert.deepEqual(CHECKS['micro-center-insider'].open.map(o => o.what), ['page', 'fee', 'earn', 'coverage']);
});

test('商店卡、年费没确认：「用哪张卡」所有类别都不排它（页面说有几张商店卡）；年费合计不当成 0（另数）；自己写了年费的照自己的', () => {
  const s = state({ c_mc: card('c_mc', { product: 'micro-center-insider' }), c_ac: card('c_ac', { product: 'wf-active-cash' }) });
  for (const c of CATEGORIES) assert.ok(!bestCards(s, c.key, DAY).some(r => r.card.id === 'c_mc'), c.key);
  assert.ok(bestCards(s, 'electronics', DAY).some(r => r.card.id === 'c_ac'), '别的卡照常');
  assert.equal(storeCardCount(s), 1);
  assert.deepEqual(earnRows(s, s.data.cards.c_mc, DAY), []);
  assert.deepEqual([cardFee(s.data.cards.c_mc), feeSource(s.data.cards.c_mc)], [null, 'unknown']);
  const tot = cardTotals(s, DAY);
  assert.deepEqual([tot.fees, tot.feeUnknown], [0, 1], '不知道的不当成 0，另数一张');
  s.data.cards.c_mc = card('c_mc', { product: 'micro-center-insider', fee: 0 });
  assert.deepEqual([cardFee(s.data.cards.c_mc), feeSource(s.data.cards.c_mc), cardTotals(s, DAY).feeUnknown], [0, 'mine', 0], '自己写的 0 和不知道不一样');
});

test('新产品只是可选项：已经连着别的产品的卡不会被改；名字认出来也只是候选（编辑页、导入时自己选）', () => {
  const s = state({ c_old: card('c_old', { product: 'wf-active-cash', name: 'Micro Center Insider' }) });
  assert.equal(s.data.cards.c_old.product, 'wf-active-cash');
  assert.equal(productMatch('Micro Center Insider Credit Card', 'Wells Fargo').id, 'micro-center-insider', '名字认得出来（导入、编辑时当候选）');
  assert.equal(product('micro-center-insider').store.merchant, 'micro-center');
});
