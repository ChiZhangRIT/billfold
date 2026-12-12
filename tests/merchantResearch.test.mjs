// 研究落地的边界：用编造的持卡记录和奖励，检查实际商家路径不会把明确排除或未知的条件当作满足。
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { useCatalog, catChain } from '../src/core/catalog.js';
import { merchantCards, useMerchants, search, merchantOf, searchKey, allMerchants } from '../src/core/merchants.js';
import { normalizeState } from '../src/core/store.js';

const fake = (id, network, cats) => ({ id, issuer: 'amex', name: id, network, program: 'cash', fee: 0, kind: 'personal',
  earn: [{ rate: 7, cats }, { rate: 1, cats: ['other'] }], benefits: [], perks: [], sources: [] });
const products = [
  fake('amex-blue-cash-everyday', 'amex', ['online', 'groceries']),
  fake('boa-customized-cash', 'visa', ['online', 'homeImprovement']),
  fake('chase-sapphire-preferred', 'visa', ['onlineGrocery']),
  fake('usbank-cash-plus', 'visa', ['groceries', 'department', 'electronics', 'furniture']),
  fake('example-other-online', 'mastercard', ['online']),
  { ...fake('example-store-card', null, ['other']), store: { merchant: 'example-other-store', inStore: true, online: true } },
];
useCatalog(products);
useMerchants();
after(() => { useCatalog(); useMerchants(); });
const state = normalizeState({ app: 'billfold', v: 2, data: { cards: Object.fromEntries(products.map((p, i) => ['c_' + i, { id: 'c_' + i, product: p.id, status: 'active', updatedAt: 1 }])) } });
const compare = (key, channel, pay = 'card') => merchantCards(state, key, { channel, day: '2026-12-11', cond: { pay } });
const at = (r, product) => r.rows.find(x => x.card.product === product);

// 真实的商家资料会被后台核对改写（门店受理确认了、倍数改了），执行器又不能改测试：这里只查不随核对变的规矩，
// 不钉研究那天的结论（Michaels 门店暂不比较、Target 各卡几倍这些在资料和研究文件里）
/** 照这种买法的类别、不看 paths 时这张编的卡能拿几倍（编的卡只有一类 7x，别的 1x；类别的上级照算） */
const plain = (p, cat) => (catChain(cat).some(k => p.earn[0].cats.includes(k)) ? 7 : 1);

test('真实商家资料的比较边界：不比较的买法一行都不排；有依据（官方点名 / 按条款推导）的只给 paths 里写着的卡；没写在 paths 里的卡只按这种买法的类别算，不借别的卡的分类', () => {
  let ranked = 0;
  for (const m of allMerchants()) {
    const key = m.key;
    for (const ch of m.channels) {
      const r = compare(key, ch.key);
      if (ch.none) { assert.equal(r.rows.length, 0, `${key}.${ch.key}：不比较的买法不排名`); continue; }
      for (const p of products.filter(x => !x.store)) {
        const row = at(r, p.id);
        if (!row) continue;
        const listed = (ch.paths || []).filter(x => x.products.includes(p.id));
        ranked++;
        if (row.basis) assert.ok(listed.length, `${key}.${ch.key} ${p.id}：写了依据就要在 paths 里`);
        if (!listed.length && row.source === 'category') assert.equal(row.rate, plain(p, ch.cat), `${key}.${ch.key} ${p.id}：没写在 paths 里，只按 ${ch.cat} 算`);
      }
      assert.ok(!r.rows.some(x => x.card.product === 'example-store-card'), `${key}.${ch.key}：别家的商店卡不排`);
    }
  }
  assert.ok(ranked > 0, '真的比较过');
});

test('搜「商家名.com」直接看网站那种买法（有这个别名的才查）', () => {
  for (const key of ['target', 'michaels']) {
    const m = merchantOf(key);
    if (!m || !m.channels.some(c => (c.aliases || []).some(a => searchKey(a) === searchKey(key + '.com')))) continue;
    const hit = search(key + '.com', {}).items[0];
    assert.equal(hit.channel, m.channels.find(c => (c.aliases || []).some(a => searchKey(a) === searchKey(key + '.com'))).key);
  }
});
