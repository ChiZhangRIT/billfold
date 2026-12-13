// 复查以后补的类别（真实的资料库）：Cash+、Customized Cash（个人、商业）条款里列的类别以前有几类不在「用哪张卡」的类别里、选不了，
// 现在一个对一个都能选（快餐、百货、电子产品店、服装、体育用品、家具、健身房、电影院、手机话费 / 网费和有线电视、家装、电脑服务、商业咨询）；
// 发卡行一个选项含好几类的（「加油和电动车充电」「网购含有线电视、网费、话费、流媒体」「电视 / 网络 / 流媒体」）选了以后那几类都算；
// 新类别的上级（快餐 → 餐饮、电影院和现场娱乐 → 娱乐、手机话费和网费有线电视 → 话费网费）让别的卡原来的倍数照样算进来；家具店单独一类（家居建材的倍数不算家具店）。卡、日期全是编的
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CARDS, CATEGORIES } from '../src/data/catalog.js';
import { normalizeState } from '../src/core/store.js';
import { bestCards, setPick, pickCovers } from '../src/core/earn.js';
import { catChain } from '../src/core/catalog.js';
import { STRINGS, LANGS } from '../src/i18n.js';

const DAY = '2026-12-04';
const rule = (id, key) => CARDS.find(c => c.id === id).earn.find(r => r.key === key);
const NEW_CATS = ['fastFood', 'movies', 'department', 'electronics', 'clothing', 'sportingGoods', 'homeImprovement', 'furniture', 'gym', 'cellPhone', 'tvInternet', 'computerServices', 'consulting'];

test('新类别：都在 CATEGORIES 里、上级对（别的卡原来的倍数照样算进来），三种语言都有名字', () => {
  const keys = CATEGORIES.map(c => c.key);
  for (const k of NEW_CATS) {
    assert.ok(keys.includes(k), k);
    for (const l of LANGS) assert.ok(STRINGS[l]['cat.' + k], `${l} cat.${k}`);
  }
  assert.deepEqual([catChain('fastFood'), catChain('movies'), catChain('cellPhone'), catChain('tvInternet'), catChain('furniture'), catChain('liveEntertainment')],
    [['fastFood', 'dining'], ['movies', 'entertainment'], ['cellPhone', 'phone'], ['tvInternet', 'phone'], ['furniture'], ['liveEntertainment', 'entertainment']]);
});

test('条款里列的类别都能选：Customized Cash 六类、商业版六类、Cash+ 5% 十二类和 2% 三类；含好几类的选项选了那几类都算', () => {
  const ccr = rule('boa-customized-cash', 'choice3');
  assert.deepEqual(ccr.pick.from, ['gas', 'online', 'dining', 'travel', 'drugstores', 'homeImprovement']);
  assert.deepEqual(pickCovers(ccr, ['gas']), ['gas', 'ev'], '加油和电动车充电是一类');
  assert.deepEqual(pickCovers(ccr, ['online']), ['online', 'phone', 'streaming'], '网购含有线电视、网费、话费、流媒体');
  assert.deepEqual(pickCovers(ccr, ['homeImprovement']), ['homeImprovement', 'furniture'], '家装和家居用品含家具店');
  assert.deepEqual(rule('boa-business-customized-cash', 'choice3').pick.from, ['gas', 'office', 'travel', 'phone', 'computerServices', 'consulting']);
  const c5 = rule('usbank-cash-plus', 'choice5');
  assert.deepEqual(c5.pick.from, ['fastFood', 'utilities', 'streaming', 'cellPhone', 'department', 'electronics', 'transit', 'gym', 'movies', 'sportingGoods', 'furniture', 'clothing']);
  assert.equal(c5.pick.from.length, 12);
  assert.deepEqual(pickCovers(c5, ['streaming']), ['streaming', 'tvInternet'], '电视 / 网络 / 流媒体');
  const c2 = rule('usbank-cash-plus', 'choice2');
  assert.deepEqual([c2.pick.from, pickCovers(c2, ['gas'])], [['gas', 'groceries', 'dining'], ['gas', 'ev']]);
});

test('选了以后「用哪张卡」照条款算：电动车充电跟着加油、网费有线电视跟着网购 / 流媒体、家具跟着家装、电影院不是所有娱乐、手机话费单独一类；快餐照样算别的卡的餐饮倍数', () => {
  const base = { status: 'active', updatedAt: 1, openDate: '2025-01-10' };
  const s = normalizeState({ app: 'billfold', v: 2, data: { cards: {
    c_ccr: { id: 'c_ccr', product: 'boa-customized-cash', ...base },
    c_plus: { id: 'c_plus', product: 'usbank-cash-plus', ...base },
    c_gold: { id: 'c_gold', product: 'amex-gold', ...base },
  } } });
  setPick(s, 'c_ccr', 'choice3', { cats: ['gas'] }, DAY, 2);
  setPick(s, 'c_plus', 'choice5', { cats: ['streaming', 'movies'] }, DAY, 3);
  const rate = (cat, id) => bestCards(s, cat, DAY).find(r => r.card.id === id).rate;
  assert.deepEqual([rate('gas', 'c_ccr'), rate('ev', 'c_ccr')], [3, 3]);
  assert.deepEqual([rate('tvInternet', 'c_plus'), rate('streaming', 'c_plus'), rate('cellPhone', 'c_plus')], [5, 5, 1], '手机话费是另一类');
  assert.deepEqual([rate('movies', 'c_plus'), rate('entertainment', 'c_plus')], [5, 1], '电影院不是所有娱乐');
  setPick(s, 'c_ccr', 'choice3', { cats: ['homeImprovement'] }, '2026-12-05', 4);
  assert.deepEqual([bestCards(s, 'furniture', '2026-12-05').find(r => r.card.id === 'c_ccr').rate, bestCards(s, 'gas', '2026-12-05').find(r => r.card.id === 'c_ccr').rate], [3, 1]);
  setPick(s, 'c_ccr', 'choice3', { cats: ['online'] }, '2026-12-06', 5);
  assert.equal(bestCards(s, 'tvInternet', '2026-12-06').find(r => r.card.id === 'c_ccr').rate, 3, '网购含网费和有线电视（话费网费的下级）');
  assert.equal(rate('fastFood', 'c_gold'), rule('amex-gold', 'dining4').rate, '快餐是餐饮的下级：Gold 的餐饮倍数照样算');
  assert.deepEqual(setPick(s, 'c_plus', 'choice5', { cats: ['entertainment', 'gym'] }, DAY, 6).picks.find(p => p.rule === 'choice5').cats, ['gym'], '不在列表里的（所有娱乐）选不上');
});

test('复查发现的：只算手机话费的规则（Autograph、Marriott Business）不算到网费和有线电视；健身房、家装、电子产品照别的卡写的算（Hyatt 2x、Custom Cash 和 Business Gold 满足条件可得）；电影院不算 Custom Cash 的现场娱乐', () => {
  const base = { status: 'active', updatedAt: 1, openDate: '2025-01-10' };
  const s = normalizeState({ app: 'billfold', v: 2, data: { cards: Object.fromEntries(['wf-autograph', 'amex-marriott-business', 'chase-ink-cash', 'chase-hyatt', 'citi-custom-cash', 'amex-business-gold']
    .map(id => ['c_' + id, { id: 'c_' + id, product: id, ...base }])) } });
  const at = (cat, id) => bestCards(s, cat, DAY).find(r => r.card.id === 'c_' + id);
  assert.deepEqual([at('tvInternet', 'wf-autograph').rate, at('tvInternet', 'amex-marriott-business').rate], [1, 2], '网费和有线电视：按基础倍数');
  assert.deepEqual([at('cellPhone', 'wf-autograph').rate, at('cellPhone', 'amex-marriott-business').rate], [3, 4]);
  assert.equal(at('tvInternet', 'chase-ink-cash').rate, 5, 'Ink Cash 写的是网费、有线电视、电话费：照算');
  assert.equal(at('gym', 'chase-hyatt').rate, 2);
  assert.deepEqual(at('homeImprovement', 'citi-custom-cash').maybe.map(m => m.rate), [5]);
  assert.deepEqual(at('gym', 'citi-custom-cash').maybe.map(m => m.rate), [5]);
  assert.deepEqual(at('liveEntertainment', 'citi-custom-cash').maybe.map(m => m.rate), [5]);
  assert.deepEqual(at('cruises', 'citi-custom-cash').maybe.map(m => m.rate), [5], '指定旅行写着邮轮：加了邮轮这一类以后照样满足条件可得');
  assert.deepEqual(at('movies', 'citi-custom-cash').maybe, [], '电影院不是现场娱乐');
  assert.deepEqual(at('furniture', 'citi-custom-cash').maybe, [], '家具店不是家居建材店（核实时发现的：家具挂在家装下面时会带上 Custom Cash 的 5%）');
  assert.deepEqual(at('electronics', 'amex-business-gold').maybe.map(m => m.rate), [4]);
});

test('复查发现的：按以前能选的列表存的每期类别（单独的「电动车充电」、所有娱乐）不再照老意思算；一个都不剩当没填', async () => {
  const { pickOn } = await import('../src/core/earn.js');
  const base = { status: 'active', updatedAt: 1, openDate: '2025-01-10' };
  const s = normalizeState({ app: 'billfold', v: 2, data: { cards: {
    c_ccr: { id: 'c_ccr', product: 'boa-customized-cash', ...base, picks: [{ key: 'pk_1', rule: 'choice3', start: '2026-12-03', cats: ['ev'], active: 'yes' }] },
    c_plus: { id: 'c_plus', product: 'usbank-cash-plus', ...base, picks: [{ key: 'pk_2', rule: 'choice5', start: '2026-10-01', cats: ['entertainment', 'gym'], active: 'yes' }] },
  } } });
  assert.equal(pickOn(s.data.cards.c_ccr, rule('boa-customized-cash', 'choice3'), DAY).pick, null, '只剩不能选的：当没填，提示重新选');
  assert.equal(bestCards(s, 'ev', DAY).find(r => r.card.id === 'c_ccr').rate, 1);
  assert.deepEqual(pickOn(s.data.cards.c_plus, rule('usbank-cash-plus', 'choice5'), DAY).pick.cats, ['gym']);
  assert.deepEqual([bestCards(s, 'entertainment', DAY).find(r => r.card.id === 'c_plus').rate, bestCards(s, 'gym', DAY).find(r => r.card.id === 'c_plus').rate], [1, 5]);
  assert.deepEqual(s.data.cards.c_plus.picks[0].cats, ['entertainment', 'gym'], '存着的记录不改');
});
