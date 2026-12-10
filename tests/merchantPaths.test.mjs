// 商家的几种买法、按卡写明的比较依据（src/data/merchants.js 的 paths，core/merchants.js 的 merchantCards）：全是编的卡、编的商家
// （useCatalog、useMerchants），照 docs/research/merchant-channels-evidence-2026-12-10.md 的回归场景：
// Home Depot 门店用 Apple Pay、网上订店里付都不算网购，买电器不算电子产品店；Apple 门店的 Cash+ 电子产品店（官方点名）和 Apple Card 一起比，没选的不按最高档；
// Apple Music 不把 App Store、iCloud 都算流媒体；网购卡不因为商家名覆盖服务；不确定是哪种买法不当成网上买硬件；Costco.com 先排除 Amex，
// BoA 的网购和会员店不相加、上限合用、用完了降档；一家银行的分类不套给别的卡（只另写一句）；定期核对只连写明了的卡，不把所有网购卡连到所有商家
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { useCatalog } from '../src/core/catalog.js';
import { merchantCards, search, useMerchants } from '../src/core/merchants.js';
import { setPick } from '../src/core/earn.js';
import { normalizeState, normalizeRecord } from '../src/core/store.js';
import { linkedMerchants } from '../tools/catalog-checks.mjs';
import { batchBrief, sourcesOf, neededUrls, urlOwners } from '../tools/benefits-run.mjs';
import { L } from '../src/data/l.js';

const P = (id, network, earn, f = {}) => ({ id, issuer: 'amex', name: `Example ${id} Card`, short: id, network, kind: 'personal', fee: 0, program: 'cash',
  face: ['#222222', '#444444'], earn, benefits: [], perks: [], sources: [], verified: '', asOf: '2026-06', ...f });
const FAKE = [
  // 像 BoA Customized Cash：3% 自选一类（每月能改，一直算到改），2% 超市、会员店，两条合用每季度的上限
  P('x-ccr', 'visa', [{ key: 'choice3', rate: 3, cats: [], pick: { kind: 'choice', per: 'month', n: 1, keep: true, from: ['online', 'homeImprovement', 'gas'] }, limit: { key: 'ccrq', usd: 2500, per: 'quarter' } },
    { key: 'grocery2', rate: 2, cats: ['groceries', 'wholesale'], limit: { key: 'ccrq', usd: 2500, per: 'quarter' } }, { rate: 1, cats: ['other'] }], { sources: ['https://hd.example/terms'] }),
  // 要激活的季度轮换（这一期填了电子产品店、还没激活）
  P('x-rot', 'visa', [{ key: 'rot', rate: 5, cats: [], pick: { kind: 'rotating', per: 'quarter', activate: true } }, { rate: 1, cats: ['other'] }]),
  // 像 Cash+：每季度自选两类 5%
  P('x-cashplus', 'visa', [{ key: 'choice5', rate: 5, cats: [], pick: { kind: 'choice', per: 'quarter', n: 2, from: ['electronics', 'streaming', 'department'] }, limit: { usd: 2000, per: 'quarter' } }, { rate: 1, cats: ['other'] }]),
  // 像 Blue Cash Everyday：Amex，网购 3%
  P('x-bce', 'amex', [{ rate: 3, cats: ['online'] }, { rate: 1, cats: ['other'] }]),
  P('x-apple', 'mastercard', [{ rate: 3, cats: ['apple'] }, { rate: 2, cats: ['other'], pay: 'applePay' }, { rate: 1, cats: ['other'] }]),
  // 别的银行的网购卡（Mastercard）、只在家装建材有倍数的卡、电子产品店的卡
  P('x-webmc', 'mastercard', [{ rate: 4, cats: ['online'] }, { rate: 1, cats: ['other'] }]),
  P('x-home', 'visa', [{ rate: 4, cats: ['homeImprovement'] }, { rate: 1, cats: ['other'] }]),
  P('x-elec', 'visa', [{ rate: 5, cats: ['electronics'] }, { rate: 1, cats: ['other'] }]),
];
const T = s => L(s, s, s);
const FAKE_M = [
  { key: 'x-hd', name: 'Fake Home Depot', region: 'US', aliases: ['Home Depot', 'The Home Depot', 'homedepot.com', '家得宝', '家得寶'],
    channels: [
      { key: 'store', label: T('Store'), cat: 'homeImprovement', catSure: false, paths: [{ cat: 'homeImprovement', products: ['x-ccr'], basis: 'named' }] },
      { key: 'online', label: T('Website'), cat: 'homeImprovement', catSure: false,
        paths: [{ cat: 'homeImprovement', products: ['x-ccr'], basis: 'named' }, { cat: 'online', products: ['x-ccr'], basis: 'derived', src: ['https://hd.example/terms'] }] },
      { key: 'special', label: T('Rentals'), none: true, note: T('not compared') }],
    rules: [], sources: [], seen: '2026-12-10' },
  { key: 'x-apple', name: 'Fake Apple', region: 'US', aliases: ['Apple'],
    channels: [
      { key: 'direct', label: T('Not sure'), cat: 'apple', catSure: false, unsure: true },
      { key: 'store', label: T('Apple Store'), cat: 'apple', catSure: false, paths: [{ cat: 'electronics', products: ['x-cashplus', 'x-rot'], basis: 'named' }] },
      { key: 'online', label: T('apple.com'), cat: 'apple', catSure: false, paths: [{ cat: 'online', products: ['x-ccr'], basis: 'derived' }, { cat: 'electronics', products: [] }] },
      { key: 'music', label: T('Apple Music'), cat: 'apple', catSure: false, paths: [{ cat: 'streaming', products: ['x-cashplus'], basis: 'named' }] },
      { key: 'services', label: T('Services'), cat: 'apple', catSure: false },
      { key: 'reseller', label: T('Elsewhere'), none: true, note: T('not Apple') }],
    rules: [], ownCats: ['apple'], sources: [], seen: '2026-12-10' },
  { key: 'x-costco', name: 'Fake Costco', region: 'US', aliases: ['Costco'],
    channels: [{ key: 'online', label: T('Costco.com'), cat: 'costco', catSure: false, accept: ['visa', 'mastercard'], paths: [{ cat: 'online', products: ['x-ccr'], basis: 'derived' }] }],
    rules: [], ownCats: ['costco'], sources: [], seen: '2026-12-10' },
];
useCatalog(FAKE);
useMerchants(FAKE_M);
after(() => { useCatalog(); useMerchants(); });

const DAY = '2026-12-05';
const card = (id, prod, f = {}) => normalizeRecord('cards', { id, product: prod, status: 'active', updatedAt: 1, ...f });
/** 在用的几张卡；ccr / cashplus 这一期选了哪几类（不给 = 没选） */
function wallet({ ccr = null, cashplus = null, caps = null, rot = null } = {}) {
  const s = normalizeState({ app: 'billfold', v: 2, data: { cards: Object.fromEntries(FAKE.map(p => [`c_${p.id.slice(2)}`, card(`c_${p.id.slice(2)}`, p.id, p.id === 'x-ccr' && caps ? { caps } : {})])) } });
  if (ccr) setPick(s, 'c_ccr', 'choice3', { cats: [ccr] }, '2026-12-01', 2);
  if (cashplus) setPick(s, 'c_cashplus', 'choice5', { cats: cashplus }, DAY, 2);
  if (rot) setPick(s, 'c_rot', 'rot', { cats: [rot], active: 'pending' }, DAY, 2);
  return s;
}
const row = (r, id) => r.rows.find(x => x.card.id === id);
const brief = x => x && [x.rate, x.source, x.cat, x.basis, x.maybe.map(m => [m.why, m.rate, m.cat || m.channel || ''])];

test('Home Depot：中英文、简繁都搜得到；没收录的店不编商家（只能选类别）', () => {
  for (const q of ['Home Depot', 'the home depot', 'homedepot.com', '家得宝', '家得寶']) assert.deepEqual(search(q, {}).merchants.map(m => m.key), ['x-hd'], q);
  assert.deepEqual(search("Lowe's", {}).merchants, [], '没收录的：不编');
  assert.deepEqual(search('家装', { homeImprovement: ['家装建材', '居家修繕', 'Home improvement'] }).cats, ['homeImprovement'], '可以直接选类别');
});

test('Home Depot 门店：按「家装建材」和别的卡比（BoA 官方点名的写依据）；用 Apple Pay、网上订店里付都不算网购；买电器也不算电子产品店', () => {
  const s = wallet({ ccr: 'online' });
  const store = merchantCards(s, 'x-hd', { channel: 'store', day: DAY, cond: { pay: 'applePay' } });
  assert.deepEqual(brief(row(store, 'c_home')), [4, 'category', 'homeImprovement', null, []], '只在家装建材有倍数的卡：建议的类别，没有依据');
  assert.deepEqual(brief(row(store, 'c_bce')).slice(0, 2), [1, 'category']);
  assert.ok(!row(store, 'c_bce').maybe.some(m => m.cat === 'online'), '门店（用 Apple Pay 也一样）：网购卡不另写网购');
  assert.deepEqual(brief(row(store, 'c_ccr')).slice(0, 2), [1, 'category'], '选了网购的 Customized Cash：门店不按网购');
  assert.deepEqual(brief(row(store, 'c_elec')), [1, 'category', 'homeImprovement', null, []], '买冰箱：不另写电子产品店');
  assert.deepEqual(brief(row(store, 'c_apple')).slice(0, 1), [2], 'Apple Pay 只改 Apple Card 自己要 Apple Pay 的那条');
  const named = merchantCards(wallet({ ccr: 'homeImprovement' }), 'x-hd', { channel: 'store', day: DAY });
  assert.deepEqual(brief(row(named, 'c_ccr')).slice(0, 4), [3, 'category', 'homeImprovement', 'named'], '选了家装：官方点名的依据');
  const special = merchantCards(s, 'x-hd', { channel: 'special', day: DAY });
  assert.deepEqual([special.channel.none, special.rows.length], [true, 0], '租赁、安装、礼品卡不按普通商品比');
});

test('Home Depot 网站：Customized Cash 选了网购的按 BoA 的定义推导也比网购（取高的一条）；别的银行的网购卡不跟着算，只另写一句', () => {
  const s = wallet({ ccr: 'online' });
  const web = merchantCards(s, 'x-hd', { channel: 'online', day: DAY });
  assert.deepEqual(brief(row(web, 'c_ccr')).slice(0, 4), [3, 'category', 'online', 'derived']);
  assert.deepEqual(brief(row(web, 'c_bce')), [1, 'category', 'homeImprovement', null, [['cat', 3, 'online']]], '另一家银行的网购：不排名，另写「如果按网购入账」');
  assert.deepEqual(brief(row(web, 'c_webmc')).slice(0, 1), [1]);
  assert.equal(web.rows[0].card.id, 'c_home', '排第一的是家装 4% 的卡，不是别家银行网购 4% 的卡');
});

test('Apple：门店的 Cash+ 电子产品店（官方点名）和 Apple Card 一起比，没选电子产品店的不按 5% 排；Apple Music 只给 Cash+ 的流媒体，App Store、iCloud 不算；网站的网购只给写明了的卡', () => {
  const picked = wallet({ cashplus: ['electronics', 'streaming'], ccr: 'online' });
  const store = merchantCards(picked, 'x-apple', { channel: 'store', day: DAY });
  assert.deepEqual(store.rows.slice(0, 2).map(x => [x.card.id, x.rate, x.cat, x.basis]), [['c_cashplus', 5, 'electronics', 'named'], ['c_apple', 3, 'apple', null]]);
  assert.deepEqual(brief(row(store, 'c_elec')), [1, 'category', 'apple', null, [['cat', 5, 'electronics']]], '别的电子产品店卡：没确认 Apple Store 算不算，只另写一句');
  const none = merchantCards(wallet({ cashplus: ['department'] }), 'x-apple', { channel: 'store', day: DAY });
  assert.deepEqual([row(none, 'c_cashplus').rate, none.rows[0].card.id], [1, 'c_apple'], '这一季没选电子产品店：按 1%，不排第一');
  const music = merchantCards(picked, 'x-apple', { channel: 'music', day: DAY });
  assert.deepEqual(brief(row(music, 'c_cashplus')).slice(0, 4), [5, 'category', 'streaming', 'named']);
  const services = merchantCards(picked, 'x-apple', { channel: 'services', day: DAY });
  assert.deepEqual(brief(row(services, 'c_cashplus')), [1, 'category', 'apple', null, []], 'App Store、iCloud：不跟着 Apple Music 算流媒体');
  assert.deepEqual(brief(row(services, 'c_bce')), [1, 'category', 'apple', null, []], '网购卡：不因为是 Apple 就覆盖服务');
  const web = merchantCards(picked, 'x-apple', { channel: 'online', day: DAY });
  assert.deepEqual(brief(row(web, 'c_ccr')).slice(0, 4), [3, 'category', 'online', 'derived'], '网站下单付款：Customized Cash 的网购（按条款推导）取高的');
  assert.deepEqual(brief(row(web, 'c_bce')), [1, 'category', 'apple', null, [['cat', 3, 'online']]]);
  assert.deepEqual(brief(row(web, 'c_cashplus')), [1, 'category', 'apple', null, [['cat', 5, 'electronics']]], 'Cash+ 的电子产品店没点名 apple.com：只另写一句');
});

test('Apple 不确定是哪种买法（旧地址 direct）：只按「Apple」类别和基础倍数算，不当成已经确定的网上买硬件；别的买法更划算的另写「选那种买法可得」', () => {
  const s = wallet({ cashplus: ['electronics'], ccr: 'online' });
  const unsure = merchantCards(s, 'x-apple', { channel: 'direct', day: DAY });
  assert.equal(unsure.channel.key, 'direct');
  assert.deepEqual(brief(row(unsure, 'c_ccr')), [1, 'category', 'apple', null, [['channel', 3, 'online']]]);
  assert.deepEqual(brief(row(unsure, 'c_cashplus')), [1, 'category', 'apple', null, [['channel', 5, 'store']]]);
  assert.deepEqual(unsure.rows[0].card.id, 'c_apple', 'Apple Card 的 3% 是直接向 Apple 买都算的');
  assert.deepEqual(merchantCards(s, 'x-apple', { day: DAY }).channel.key, 'direct', '没选：先是「不确定」那一种');
});

test('Costco.com：先排除 Amex；Customized Cash 选了网购的取网购和会员店里高的一条，不相加；两条合用一个上限，用完了降档；没选网购的照会员店；别的银行的网购卡只另写一句', () => {
  const web = merchantCards(wallet({ ccr: 'online' }), 'x-costco', { day: DAY });
  assert.deepEqual(web.refused.map(c => c.id), ['c_bce'], 'Amex 先被排除（不因为它有网购就进来）');
  const ccr = row(web, 'c_ccr');
  assert.deepEqual(brief(ccr).slice(0, 4), [3, 'category', 'online', 'derived'], '3%，不是 2% + 3%');
  assert.equal(ccr.cap && ccr.cap.key, 'ccrq', '上限还是那一个（和会员店合用）');
  assert.deepEqual(brief(row(merchantCards(wallet({ ccr: 'gas' }), 'x-costco', { day: DAY }), 'c_ccr')).slice(0, 4), [2, 'category', 'costco', null], '没选网购：照会员店 2%');
  const full = merchantCards(wallet({ ccr: 'online', caps: { ccrq: { start: '2026-10-01', spent: 2500, full: true } } }), 'x-costco', { day: DAY });
  assert.deepEqual(row(full, 'c_ccr').rate, 1, '这一季上限用完了：两条都降到 1%');
  assert.deepEqual(brief(row(web, 'c_webmc')), [1, 'category', 'costco', null, [['cat', 4, 'online']]], '别的银行的网购卡（Mastercard 收）：不排名，另写一句');
  assert.ok(!row(web, 'c_apple').maybe.some(m => m.why === 'cat'), '没有网购规则的卡不另写');
  assert.deepEqual(row(web, 'c_apple').maybe.map(m => m.why), ['applePay'], '不知道能不能用 Apple Pay：不算 Apple Pay 那条，只另写一句');
});

test('定期核对只连写明了的卡：比较依据写着的卡（Customized Cash、Cash+）连着那几家；只有网购倍数的卡不连所有网店；简报里写着卡的比较依据', () => {
  const at = id => linkedMerchants(FAKE.find(p => p.id === id), FAKE_M);
  assert.deepEqual(at('x-ccr'), ['merchant:x-hd', 'merchant:x-apple', 'merchant:x-costco']);
  assert.deepEqual(at('x-cashplus'), ['merchant:x-apple']);
  assert.deepEqual([at('x-bce'), at('x-webmc'), at('x-home'), at('x-elec')], [[], [], [], []], '不把所有网购卡、所有家装卡和所有商家两两连起来');
  const cat = { cards: FAKE, programs: {}, issuers: {}, deposits: [], merchants: FAKE_M };
  const text = batchBrief({ ids: ['x-ccr', 'merchant:x-hd'], cat, checks: {}, shared: {}, coverage: {}, failures: [], files: {}, day: DAY });
  assert.match(text, /商家的比较依据也写着这张卡（src\/data\/merchants\.js 的 paths）：merchant:x-hd 的 channel:store 按 homeImprovement（named）、merchant:x-hd 的 channel:online 按 homeImprovement（named）、merchant:x-hd 的 channel:online 按 online（derived）/);
  assert.match(text, /- 商家规则、比较依据写的卡：x-ccr（倍数、资格、类别要和卡的资料、出处一致；一家银行的分类只写它自己的卡）/);
});

test('取高的一条时，没选上的那几类的说明照样留着：上限用完了的两条都说；要激活还没激活的（和别的类别打平）另写「激活以后可得」，不按 5% 排', () => {
  const full = merchantCards(wallet({ ccr: 'online', caps: { ccrq: { start: '2026-10-01', spent: 2500, full: true } } }), 'x-costco', { day: DAY });
  const ccr = row(full, 'c_ccr');
  assert.equal(ccr.rate, 1);
  assert.deepEqual(ccr.skipped.map(x => [x.why, x.rate]).sort(), [['capFull', 2], ['capFull', 3]], '自己选的 3% 网购也说上限用完了，不是一句话都没有');
  const rot = row(merchantCards(wallet({ rot: 'electronics' }), 'x-apple', { channel: 'store', day: DAY }), 'c_rot');
  assert.deepEqual([rot.rate, rot.maybe.map(m => [m.why, m.rate])], [1, [['activate', 5]]]);
});

test('比较依据的出处也进定期核对：只写在 paths 里的网址照样列进这一家的出处、这一轮要用的网址、网址缓存的「按它核对了哪几项」和简报，和卡共用的一批里只打开一次', () => {
  const cat = { cards: FAKE, programs: {}, issuers: {}, deposits: [], merchants: FAKE_M };
  const hd = FAKE_M.find(m => m.key === 'x-hd');
  assert.ok(!hd.sources.includes('https://hd.example/terms') && sourcesOf('merchant', hd).includes('https://hd.example/terms'));
  assert.deepEqual(neededUrls(cat, { expected: [], shared: ['merchant:x-hd'] }), ['https://hd.example/terms']);
  assert.deepEqual(urlOwners(cat, ['x-ccr', 'merchant:x-hd']), { 'https://hd.example/terms': ['x-ccr', 'merchant:x-hd'] });
  const text = batchBrief({ ids: ['x-ccr', 'merchant:x-hd'], cat, checks: {}, shared: {}, coverage: {}, failures: [], files: {}, day: DAY });
  assert.match(text, /## merchant:x-hd：Fake Home Depot\n- 资料：\n?.*\n- 出处：https:\/\/hd\.example\/terms\n/);
  assert.match(text, /## 这一批共用的出处（每个最多打开一次，读到的正文给写着它的几项共用）\n- https:\/\/hd\.example\/terms：x-ccr、merchant:x-hd/);
});

test('资料里两种买法 key 一样：不会绕回「不确定」那一种无限地算下去', () => {
  useMerchants([{ key: 'x-dup', name: 'Dup', region: 'US', aliases: [], rules: [], sources: [], seen: DAY,
    channels: [{ key: 'a', label: T('Not sure'), cat: 'apple', unsure: true }, { key: 'a', label: T('Online'), cat: 'online' }] }]);
  try {
    const r = merchantCards(wallet(), 'x-dup', { channel: 'a', day: DAY });
    assert.equal(r.channel.unsure, true);
    assert.ok(r.rows.length > 0);
  } finally { useMerchants(FAKE_M); }
});

test('合并进来的说明只留比排名那一档高的（5% 那一行不写「3% 的上限用完了」）；有上限的「超过以后」照别的类别里不合用这个上限的那一条（和用完了时的排名一样）', () => {
  const extra = [
    P('x-five', 'visa', [{ rate: 5, cats: ['online'] }, { key: 'hi3', rate: 3, cats: ['homeImprovement'], limit: { key: 'hiq', usd: 1000, per: 'quarter' } }, { rate: 1, cats: ['other'] }]),
    P('x-el', 'visa', [{ key: 'el5', rate: 5, cats: ['electronics'], limit: { key: 'elq', usd: 2000, per: 'quarter' } }, { rate: 3, cats: ['online'] }, { rate: 1, cats: ['other'] }]),
  ];
  const shop = { key: 'x-shop2', name: 'Fake Shop', region: 'US', aliases: ['Shop'], rules: [], sources: [], seen: DAY,
    channels: [{ key: 'web', label: T('Website'), cat: 'homeImprovement', paths: [{ cat: 'homeImprovement', products: ['x-five'], basis: 'named' }, { cat: 'online', products: ['x-five', 'x-el'], basis: 'derived' }, { cat: 'electronics', products: ['x-el'], basis: 'named' }] }] };
  useCatalog([...FAKE, ...extra]);
  useMerchants([...FAKE_M, shop]);
  try {
    const s = normalizeState({ app: 'billfold', v: 2, data: { cards: {
      c_five: card('c_five', 'x-five', { caps: { hiq: { start: '2026-10-01', spent: 1000, full: true } } }), c_el: card('c_el', 'x-el') } } });
    const r = merchantCards(s, 'x-shop2', { channel: 'web', day: DAY });
    const five = row(r, 'c_five');
    assert.deepEqual([five.rate, five.cat, five.skipped], [5, 'online', []], '比排名低的「上限用完了」不写');
    const el = row(r, 'c_el');
    assert.deepEqual([el.rate, el.cat, el.after && el.after.rate], [5, 'electronics', 3], '电子产品店的上限用完了以后按网购的 3%（不是 1%）');
  } finally { useCatalog(FAKE); useMerchants(FAKE_M); }
});

test('搜的字就是某一种买法：商家那一项带上这种买法（点了直接看它）；只搜商家名的不带', () => {
  useMerchants([...FAKE_M.filter(m => m.key !== 'x-apple'), { ...FAKE_M.find(m => m.key === 'x-apple'),
    channels: FAKE_M.find(m => m.key === 'x-apple').channels.map(ch => (ch.key === 'music' ? { ...ch, aliases: ['Apple Music'] } : ch.key === 'online' ? { ...ch, aliases: ['apple.com'] } : ch)) }]);
  try {
    const first = q => { const x = search(q, {}).items[0]; return x && [x.merchant.key, x.channel]; };
    assert.deepEqual(first('Apple Music'), ['x-apple', 'music']);
    assert.deepEqual(first('apple.com'), ['x-apple', 'online']);
    assert.deepEqual(first('Apple'), ['x-apple', ''], '只搜商家名：不替人选，先是「不确定」那一种');
  } finally { useMerchants(FAKE_M); }
});
