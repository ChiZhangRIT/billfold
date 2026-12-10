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
// 用的是真的资料：以后定期核对会照官网改这两个产品的资料和核对记录，但不能改测试（执行器不提交改了测试的核对；测试没过整套核对就停下）。
// 所以不钉研究那天写进去的具体的数和核对结果，只查写法，和资料现在是什么样子时 App 该怎么做（分档就不能跟随、年费不知道就不当成 0……）
const shapeOk = ch => !ch || (['ok', 'partial', 'failed'].includes(ch.result) && (ch.ok === '' || ch.ok <= ch.at) && (ch.result === 'ok' ? !ch.open.length : ch.open.length > 0));
const state = (cards = {}, accounts = {}) => normalizeState({ app: 'billfold', v: 2, data: { cards, accounts } });
const card = (id, over) => normalizeRecord('cards', { id, name: '', status: 'active', updatedAt: 1, ...over });

test('U.S. Bank Smartly Checking：存款产品、支票账户；按余额分档的 APY 不当成统一利率（不能跟随），低档的数和分档一起给；选了产品也不改账户自己记的利率；核对记录照写法', () => {
  const d = DEPOSITS.find(x => x.id === 'usbank-smartly-checking');
  assert.ok(d);
  assert.deepEqual([d.brand, d.kind], ['U.S. Bank', 'checking']);
  assert.ok(shapeOk(SHARED_CHECKS['deposit:usbank-smartly-checking']));
  const tiers = d.apy && Array.isArray(d.apy.tiers) ? d.apy.tiers : [];
  if (tiers.length) {
    assert.ok(tiers.every((x, i) => typeof x.value === 'number' && (i === 0 || x.min >= tiers[i - 1].min)), '分档按余额从低到高');
    assert.ok(d.apy.uniform !== true && d.apy.value === tiers[0].value, '分档的：不是统一利率，给的数是最低一档');
  }
  // 跟随不了（分档、没核对成功）；选了产品、勾了跟随也照旧显示自己记的利率，不改 apy
  const acc = { id: 'a_x', bank: 'U.S. Bank', kind: 'checking', product: 'usbank-smartly-checking', rateFollow: true, apy: 0.25, apyAt: '2026-11-01' };
  if (tiers.length) {
    assert.deepEqual(followable(acc), { ok: false, why: 'tiers' });
    assert.deepEqual(accountRate(acc), { value: 0.25, at: '2026-11-01', follow: false, blocked: 'tiers' });
    assert.equal(rateCompare(acc).same, false);
  }
  assert.equal(acc.apy, 0.25);
});

test('Smartly Checking 只是候选：写着 U.S. Bank 的支票账户列出它（排在前面），不自动连；已经选了别的产品、选了「不选」的照旧', () => {
  const cands = depositCandidates({ bank: 'US Bank', kind: 'checking', product: '' });
  assert.equal(cands[0].id, 'usbank-smartly-checking');
  assert.deepEqual(depositCandidates({ bank: 'U.S. Bank', kind: 'checking', product: 'wf-everyday-checking' }), [], '已经选了的没有候选');
  const s = state({}, { a_x: normalizeRecord('accounts', { id: 'a_x', name: 'Everyday', bank: 'U.S. Bank', kind: 'checking', updatedAt: 1 }) });
  assert.equal(s.data.accounts.a_x.product, '', '读进来不会自己连上');
});

test('Micro Center Insider：商店卡，只在 Micro Center 用；卡组织、现行年费没确认就是 null（不凑成 Visa / 0），没确认的写在待确认里；核对记录照写法', () => {
  const p = CARDS.find(c => c.id === 'micro-center-insider');
  assert.ok(p);
  assert.equal(p.store && p.store.merchant, 'micro-center');
  assert.ok(p.network === null || ['visa', 'mastercard', 'amex', 'discover'].includes(p.network));
  assert.ok(p.fee === null || (typeof p.fee === 'number' && p.fee >= 0));
  if (p.fee === null) assert.ok(p.pending.some(x => x.on === 'fee'), '年费不知道：待确认里写为什么');
  assert.ok(shapeOk(CHECKS['micro-center-insider']));
});

test('商店卡、年费没确认：「用哪张卡」所有类别都不排它（页面说有几张商店卡）；年费合计不当成 0（另数）；自己写了年费的照自己的', t => {
  // 用的是真的 Micro Center Insider：资料库确认了年费以后就不是「不知道」这种情况了（编的卡在 tests/cards.test.mjs 照样测）
  if (product('micro-center-insider').fee !== null) { t.skip('年费已经确认'); return; }
  const s = state({ c_mc: card('c_mc', { product: 'micro-center-insider' }), c_ac: card('c_ac', { product: 'wf-active-cash' }) });
  for (const c of CATEGORIES) assert.ok(!bestCards(s, c.key, DAY).some(r => r.card.id === 'c_mc'), c.key);
  assert.ok(bestCards(s, 'electronics', DAY).some(r => r.card.id === 'c_ac'), '别的卡照常');
  assert.equal(storeCardCount(s), 1);
  if (!product('micro-center-insider').earn.length) assert.deepEqual(earnRows(s, s.data.cards.c_mc, DAY), [], '怎么攒点没确认：卡片页也不列');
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
