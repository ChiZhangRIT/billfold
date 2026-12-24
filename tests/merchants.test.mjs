// 查商家（core/merchants.js）：全是编的卡、编的商家（useCatalog、useMerchants），不用真实的规则做断言（真实资料只查写法）。
// 按交接文档的场景：Whole Foods 同时比商家专属和「超市」类别、不知道 Prime 会员不当成有；不把 Whole Foods 整体算成「亚马逊」；
// Costco 门店只收 Visa（Mastercard、Amex 不排，不知道卡组织的也不排），网站留着 Mastercard；Apple Pay 不绕过卡组织的限制；
// Apple 自营和别的商家卖 Apple 产品分开；别家的商店卡不出现；商家规则的起止日期、结构化上限、类别规则的激活照样生效；搜索认中英文别名、简繁。
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { useCatalog, CATEGORIES } from '../src/core/catalog.js';
import { merchantCards, search, searchKey, useMerchants, merchantOf, myMerchants, validateMyMerchant, saveMyMerchant, removeMyMerchant } from '../src/core/merchants.js';
import { normalizeState, normalizeRecord, blankState, mergeStates } from '../src/core/store.js';
import { MERCHANTS } from '../src/data/merchants.js';
import { CARDS, SHARED_CHECKS } from '../src/data/catalog.js';
import { linkedMerchants } from '../tools/catalog-checks.mjs';
import { L } from '../src/data/l.js';

const P = (id, network, program, earn, f = {}) => ({ id, issuer: 'amex', name: `Example ${id} Card`, short: id, network, kind: 'personal', fee: 0, program,
  face: ['#222222', '#444444'], earn, benefits: [], perks: [], sources: [], verified: '', asOf: '2026-06', ...f });
const FAKE = [
  P('x-prime', 'visa', 'cash', [{ rate: 5, cats: ['amazon'] }, { rate: 2, cats: ['dining'] }, { rate: 1, cats: ['other'] }]),
  P('x-grocer', 'amex', 'cash', [{ rate: 4, cats: ['groceries'] }, { rate: 1, cats: ['other'] }]),
  P('x-costco', 'visa', 'cash', [{ rate: 5, cats: ['costcoGas'] }, { rate: 4, cats: ['gas'] }, { rate: 2, cats: ['costco'] }, { rate: 1, cats: ['other'] }]),
  P('x-apple', 'mastercard', 'cash', [{ rate: 3, cats: ['apple'] }, { rate: 2, cats: ['other'], pay: 'applePay' }, { rate: 1, cats: ['other'] }]),
  P('x-mc', 'mastercard', 'cash', [{ rate: 3, cats: ['wholesale'] }, { rate: 1.5, cats: ['other'] }]),
  P('x-store', null, '', [], { fee: null, store: { merchant: 'x-shop', inStore: true, online: false } }),
  P('x-rotate', 'visa', 'cash', [{ key: 'rot', rate: 5, cats: [], pick: { kind: 'rotating', per: 'quarter', activate: true } }, { rate: 1, cats: ['other'] }]),
];
const TXT = (s) => L(s, s, s);
const FAKE_M = [
  { key: 'x-wf', name: 'Fake Whole Foods', region: 'US', aliases: ['Whole Foods', 'WFM', '全食', '全食超市'],
    channels: [{ key: 'store', label: TXT('Store'), cat: 'groceries', catSure: false }, { key: 'thirdParty', label: TXT('Third party'), none: true, note: TXT('not compared') }],
    rules: [{ product: 'x-prime', channels: ['store'], rate: 5, need: { prime: true } }, { product: 'x-prime', channels: ['store'], rate: 3, need: { prime: false } }], sources: [], seen: '2026-12-10' },
  { key: 'x-costco', name: 'Fake Costco', region: 'US', aliases: ['Costco', 'Costco.com', '好市多', '开市客'],
    channels: [{ key: 'warehouse', label: TXT('Warehouse'), cat: 'costco', catSure: false, accept: ['visa'] }, { key: 'online', label: TXT('Website'), cat: 'costco', catSure: false, accept: ['visa', 'mastercard'] },
      { key: 'gas', label: TXT('Gas'), cat: 'costcoGas', accept: ['visa'] }], rules: [], sources: [], seen: '2026-12-10' },
  { key: 'x-apple', name: 'Fake Apple', region: 'US', aliases: ['Apple', 'Apple Store', '苹果', '苹果店'],
    channels: [{ key: 'direct', label: TXT('Direct'), cat: 'apple', catSure: false }, { key: 'reseller', label: TXT('Elsewhere'), none: true, note: TXT('not Apple') }], rules: [], sources: [], seen: '2026-12-10' },
  { key: 'x-promo', name: 'Fake Promo Store', region: 'US', aliases: ['Promo'],
    channels: [{ key: 'store', label: TXT('Store'), cat: 'groceries' }],
    rules: [{ product: 'x-mc', channels: ['store'], rate: 9, until: '2026-11-30' }, { product: 'x-mc', channels: ['store'], rate: 6, key: 'promoCap', limit: { usd: 100, per: 'year' }, cap: TXT('First $100 a year') }],
    sources: [], seen: '2026-12-10' },
  { key: 'x-shop', name: 'Fake Shop', region: 'US', aliases: ['Shop'],
    channels: [{ key: 'store', label: TXT('Store'), cat: 'electronics' }, { key: 'online', label: TXT('Online'), cat: 'online' }], rules: [], sources: [], seen: '2026-12-10' },
];
useCatalog(FAKE);
useMerchants(FAKE_M);
after(() => { useCatalog(); useMerchants(); });

const DAY = '2026-12-01';
const card = (id, prod, f = {}) => normalizeRecord('cards', { id, product: prod, status: 'active', updatedAt: 1, ...f });
function wallet(extra = {}) {
  const cards = { c_prime: card('c_prime', 'x-prime'), c_grocer: card('c_grocer', 'x-grocer'), c_costco: card('c_costco', 'x-costco'), c_apple: card('c_apple', 'x-apple'),
    c_mc: card('c_mc', 'x-mc'), c_store: card('c_store', 'x-store'), c_own: card('c_own', '', { name: 'Hand-made', program: 'cash', earn: [{ key: 'e1', rate: 2, cats: ['other'] }] }), ...extra };
  return normalizeState({ app: 'billfold', v: 2, data: { cards } });
}
const ids = r => r.rows.map(x => [x.card.id, x.rate, x.source]);

test('Whole Foods：商家专属规则和「超市」类别一起比；不知道有没有 Prime 会员按没会员的那一档算（保底），另写「有 Prime 会员可得」；有 / 没有照选的；会影响结果才问', () => {
  const s = wallet();
  const unknown = merchantCards(s, 'x-wf', { day: DAY });
  assert.equal(unknown.channel.key, 'store');
  assert.deepEqual(ids(unknown).slice(0, 2), [['c_grocer', 4, 'category'], ['c_prime', 3, 'merchant']], '超市类别 4% 的卡排第一；Prime 卡按保底的 3%');
  const prime = unknown.rows.find(x => x.card.id === 'c_prime');
  assert.deepEqual(prime.maybe.map(m => [m.why, m.rate]), [['prime', 5]]);
  assert.deepEqual(unknown.asks, ['prime', 'pay'], 'Prime 会员、付款方式都会改变结果');
  assert.deepEqual(ids(merchantCards(s, 'x-wf', { day: DAY, cond: { prime: 'yes' } })).slice(0, 2), [['c_prime', 5, 'merchant'], ['c_grocer', 4, 'category']]);
  assert.equal(merchantCards(s, 'x-wf', { day: DAY, cond: { prime: 'no' } }).rows.find(x => x.card.id === 'c_prime').rate, 3);
  // 没有商家规则：不把 Whole Foods 当成「亚马逊」（x-prime 的 amazon 5% 不算），按超市类别就是基础的 1%
  useMerchants(FAKE_M.map(m => (m.key === 'x-wf' ? { ...m, rules: [] } : m)));
  try {
    const plain = merchantCards(s, 'x-wf', { day: DAY });
    assert.deepEqual(plain.rows.find(x => x.card.id === 'c_prime').rate, 1);
    assert.ok(!plain.asks.includes('prime'), '没有要会员的规则：不问');
  } finally { useMerchants(FAKE_M); }
  // 第三方平台下单：不比较
  const third = merchantCards(s, 'x-wf', { day: DAY, channel: 'thirdParty' });
  assert.deepEqual([third.channel.none, third.rows.length], [true, 0]);
});

test('Costco：门店只收 Visa（Mastercard、Amex 不排，用 Apple Pay 也不行；不知道卡组织的不当成能刷）；网站留着 Mastercard；加油站另算；Costco 专属的 2% 不扩大到所有会员店', () => {
  const s = wallet();
  const store = merchantCards(s, 'x-costco', { day: DAY, channel: 'warehouse', cond: { pay: 'applePay' } });
  assert.deepEqual(ids(store), [['c_costco', 2, 'category'], ['c_prime', 1, 'category']]);
  assert.deepEqual(store.refused.map(c => c.id).sort(), ['c_apple', 'c_grocer', 'c_mc'], 'Apple Pay 不改变卡组织');
  assert.deepEqual(store.unknownNetwork.map(c => c.id), ['c_own'], '自己写的卡不知道卡组织：不排');
  assert.equal(store.stores, 1, '别家的商店卡不出现');
  const web = merchantCards(s, 'x-costco', { day: DAY, channel: 'online' });
  assert.deepEqual(ids(web).slice(0, 2), [['c_mc', 3, 'category'], ['c_costco', 2, 'category']], '网站收 Mastercard：会员店 3% 的卡排进来');
  assert.deepEqual(web.refused.map(c => c.id), ['c_grocer']);
  const gas = merchantCards(s, 'x-costco', { day: DAY, channel: 'gas' });
  assert.deepEqual(ids(gas)[0], ['c_costco', 5, 'category']);
  // 认不出的买法：用第一种
  assert.equal(merchantCards(s, 'x-costco', { channel: 'nope' }).channel.key, 'warehouse');
});

test('Apple：直接向 Apple 买和在别的商家买 Apple 产品分开；Apple Pay 只在会改变结果时问（选实体卡就不算要 Apple Pay 的那条）', () => {
  const s = wallet();
  const direct = merchantCards(s, 'x-apple', { day: DAY, channel: 'direct' });
  assert.deepEqual(ids(direct)[0], ['c_apple', 3, 'category']);
  assert.ok(!direct.asks.includes('pay'), '直接向 Apple 买是 3%：付款方式不改变结果，不问');
  const elsewhere = merchantCards(s, 'x-apple', { day: DAY, channel: 'reseller' });
  assert.deepEqual([elsewhere.channel.none, elsewhere.rows.length], [true, 0], '别的商家卖 Apple 产品不算 Apple 自营');
  // 在 Whole Foods 用 Apple Card：Apple Pay 2%，实体卡 1%，不知道按 1% 算、另写一句
  const wf = (pay) => merchantCards(s, 'x-wf', { day: DAY, cond: { pay } }).rows.find(x => x.card.id === 'c_apple');
  assert.deepEqual([wf('applePay').rate, wf('card').rate, wf('unknown').rate], [2, 1, 1]);
  assert.deepEqual(wf('unknown').maybe.map(m => [m.why, m.rate]), [['applePay', 2]]);
});

test('商店卡只在它自己那一家出现（店内能用、网上不能用的照样分开）', () => {
  const s = wallet();
  for (const m of FAKE_M.filter(x => x.key !== 'x-shop')) for (const ch of m.channels) assert.ok(!merchantCards(s, m.key, { channel: ch.key, day: DAY }).rows.some(x => x.card.id === 'c_store'), `${m.key} ${ch.key}`);
  // 它自己的店：没确认怎么攒点，排不上；网上用不了算刷不了
  const own = merchantCards(s, 'x-shop', { channel: 'store', day: DAY });
  assert.equal(own.stores, 0);
  assert.ok(!own.refused.some(c => c.id === 'c_store'));
  assert.ok(merchantCards(s, 'x-shop', { channel: 'online', day: DAY }).refused.some(c => c.id === 'c_store'));
});

test('商家规则的起止日期、结构化上限照样生效；类别规则的每期类别和激活也照样（待激活的写「激活以后可得」）', () => {
  const s = wallet({ c_rot: card('c_rot', 'x-rotate', { picks: [{ rule: 'rot', start: '2026-10-01', cats: ['groceries'], active: 'pending', updatedAt: 1 }] }) });
  const promo = merchantCards(s, 'x-promo', { day: DAY });
  const mc = promo.rows.find(x => x.card.id === 'c_mc');
  assert.deepEqual([mc.rate, mc.source], [6, 'merchant'], '9% 的那条 11 月 30 日结束了；6% 有上限、这一期还没用完');
  // 上限这一期记成用完了：不算，退回类别规则
  const full = wallet({ c_mc: card('c_mc', 'x-mc', { caps: { promoCap: { start: '2026-01-01', spent: 100, full: true } } }) });
  assert.deepEqual([merchantCards(full, 'x-promo', { day: DAY }).rows.find(x => x.card.id === 'c_mc').rate, merchantCards(full, 'x-promo', { day: DAY }).rows.find(x => x.card.id === 'c_mc').source], [1.5, 'category']);
  // 每期的类别：这一期填了超市但还没激活 → 不排 5%，写「激活以后可得」
  const rot = merchantCards(s, 'x-wf', { day: DAY }).rows.find(x => x.card.id === 'c_rot');
  assert.deepEqual([rot.rate, rot.maybe.map(m => [m.why, m.rate])], [1, [['activate', 5]]]);
});

test('搜索：商家名字和别名（英文、中文、简繁、大小写、空格、标点都不管），开头对上的在前；类别按三种语言的名字认；空的什么都不列', () => {
  const names = { groceries: ['超市', '超市', 'Groceries'], wholesale: ['会员店', '會員店', 'Warehouse clubs'] };
  assert.deepEqual(search('全食', names).merchants.map(m => m.key), ['x-wf']);
  assert.deepEqual(search('  WHOLE   foods ', names).merchants.map(m => m.key), ['x-wf']);
  assert.deepEqual(search('好市多', names).merchants.map(m => m.key), ['x-costco']);
  assert.deepEqual(search('costco.com', names).merchants.map(m => m.key), ['x-costco']);
  assert.deepEqual(search('蘋果', names).merchants.map(m => m.key), ['x-apple'], '繁体也认');
  assert.deepEqual(search('會員店', names).cats, ['wholesale']);
  assert.deepEqual(search('超市', names).cats, ['groceries']);
  assert.deepEqual(search('', names), { merchants: [], cats: [], mine: [], exact: false, items: [] });
  assert.deepEqual(search('超市', names).items.map(x => x.kind === 'cat' ? x.cat : x.merchant.key), ['groceries', 'x-wf'], '整个对上的类别在前，别名里带着的商家在后');
  assert.equal(searchKey('Ｃｏｓｔｃｏ．ｃｏｍ'), 'costcocom', '全角');
});

// 真实资料的测试：后台定期核对会照官网改 src/data/merchants.js、src/data/checks.js（核对卡时也会顺手改写着这张卡的商家专属规则），但不能改测试
// （执行器不提交改了测试的核对；测试没过整套核对就停下）。所以这里只查写法和不该变的规矩，不钉研究那天写进去的具体的数（倍数、收哪几种卡组织、说明的原话、核对结果）
const NETWORKS = new Set(['visa', 'mastercard', 'amex', 'discover']);

test('真实的商家资料：写法对、规则指向资料库里有的卡和这一家的买法；key 只能多不能少；Whole Foods 不归到「亚马逊」；分 Prime 会员的两档都写着；Apple 自营和别的商家卖 Apple 产品分开；收哪几种卡组织只写认得的', () => {
  useMerchants();
  try {
    for (const key of ['whole-foods', 'costco', 'apple', 'home-depot', 'target', 'michaels', 'safeway']) assert.ok(MERCHANTS.some(m => m.key === key), key);
    const cats = new Set(CATEGORIES.map(c => c.key));
    for (const m of MERCHANTS) {
      assert.ok(m.aliases.length && m.sources.every(u => /^https:\/\//.test(u)) && /^\d{4}-\d{2}-\d{2}$/.test(m.seen), m.key);
      for (const ch of m.channels) {
        assert.ok(ch.none || cats.has(ch.cat), `${m.key}.${ch.key}`);
        assert.ok(!ch.accept || (ch.accept.length && ch.accept.every(n => NETWORKS.has(n))), `${m.key}.${ch.key} accept`);
      }
      for (const r of m.rules) assert.ok(CARDS.some(c => c.id === r.product) && r.channels.every(k => m.channels.some(ch => ch.key === k)) && r.rate > 0, `${m.key} ${r.product}`);
      // 分 Prime 会员的：有和没有两档都写着（不知道的时候按没有的那一档，不能没有那一档）
      for (const r of m.rules.filter(r => r.need && typeof r.need.prime === 'boolean')) assert.ok(m.rules.some(x => x.product === r.product && x.need && x.need.prime === !r.need.prime), `${m.key} ${r.product} prime`);
    }
    // 买法的 key 和商家的 key 一样只能多不能少（地址 ?ch=、核对记录的 channel:<买法> 记着它：Apple 旧的 direct 也还认），一家里不重复
    for (const [key, chs] of [['whole-foods', ['store', 'thirdParty']], ['costco', ['warehouse', 'online', 'gas']],
      ['apple', ['direct', 'store', 'online', 'music', 'services', 'reseller']], ['home-depot', ['store', 'online', 'special']],
      ['target', ['store', 'online', 'special']], ['michaels', ['store', 'online', 'special']],
      ['safeway', ['store', 'online', 'fuel', 'thirdParty', 'special']]]) {
      for (const k of chs) assert.ok(merchantOf(key).channels.some(ch => ch.key === k), `${key}.${k}`);
    }
    for (const m of MERCHANTS) assert.equal(new Set(m.channels.map(ch => ch.key)).size, m.channels.length, `${m.key}：买法的 key 不重复`);
    // 比较依据（paths）：类别认得、写的卡资料库里有、写了卡就要写依据（官方点名 / 按条款推导）、出处是 https；不确定是哪种的买法最多一种，而且要能比
    for (const m of MERCHANTS) {
      for (const ch of m.channels) {
        for (const p of ch.paths || []) {
          assert.ok(cats.has(p.cat) && Array.isArray(p.products) && p.products.every(id => CARDS.some(c => c.id === id)), `${m.key}.${ch.key} → ${p.cat}`);
          assert.ok(!p.products.length || ['named', 'derived'].includes(p.basis), `${m.key}.${ch.key} → ${p.cat}：依据`);
          assert.ok((p.src || []).every(u => /^https:\/\//.test(u)), `${m.key}.${ch.key} → ${p.cat}：出处`);
        }
      }
      assert.ok(m.channels.filter(ch => ch.unsure).length <= 1 && m.channels.every(ch => !ch.unsure || (!ch.none && ch.cat)), `${m.key} unsure`);
    }
    assert.ok(merchantOf('whole-foods').channels.every(ch => ch.cat !== 'amazon'), 'Whole Foods 不整体归到「亚马逊」');
    assert.ok(merchantOf('apple').channels.some(ch => ch.none), '在别的商家买 Apple 产品：这里不比较');
  } finally { useMerchants(FAKE_M); }
});

test('真实的商家资料进定期核对：以商家命名的类别（ownCats）是这一家买法的类别；待联网确认的写在 pending（买法、规则对得上，三种语言），说明里不写核对过程；和持有的卡只靠专属规则、商店卡、以它命名的类别连（通用类别不连）；核对记录的写法', () => {
  const cats = new Set(CATEGORIES.map(c => c.key));
  for (const m of MERCHANTS) {
    for (const k of m.ownCats || []) assert.ok(cats.has(k) && m.channels.some(ch => ch.cat === k), `${m.key} ownCats ${k}`);
    for (const p of m.pending || []) {
      const [kind, k] = String(p.on).split(':');
      assert.ok(kind === 'channel' ? m.channels.some(ch => ch.key === k) : kind === 'rule' ? Number(k) < m.rules.length : p.on === 'accept', `${m.key} pending ${p.on}`);
      assert.ok(p.text && p.text.en && p.text['zh-Hans'] && p.text['zh-Hant-TW'], `${m.key} pending ${p.on}：三种语言`);
    }
    // 说明（页面上直接显示的）只写会影响怎么用的：哪一页没打开这种核对过程在 pending 里
    const notes = [m.note, ...m.channels.map(ch => ch.note), ...m.rules.map(r => r.note)].filter(Boolean).flatMap(n => [n.en, n['zh-Hans'], n['zh-Hant-TW']]);
    for (const n of notes) assert.doesNotMatch(n, /没打开|沒打開|could not be opened|was not opened/, `${m.key}：${n}`);
  }
  for (const m of MERCHANTS) {
    for (const c of CARDS.filter(c => linkedMerchants(c, MERCHANTS).includes('merchant:' + m.key))) {
      const own = (c.earn || []).some(r => (r.cats || []).some(k => (m.ownCats || []).includes(k)));
      const inPaths = m.channels.some(ch => (ch.paths || []).some(p => p.products.includes(c.id)));
      assert.ok(m.rules.some(r => r.product === c.id) || inPaths || (c.store && c.store.merchant === m.key) || own, `${c.id} → ${m.key}`);
    }
    // 规则写着的卡一定连着这一家（核对这张卡时商家专属规则不会被落下）
    for (const r of m.rules) assert.ok(linkedMerchants(CARDS.find(c => c.id === r.product), MERCHANTS).includes('merchant:' + m.key), `${r.product} → ${m.key}`);
  }
  // 核对记录：键是资料库里有的商家；结果认得；最近成功的日子不晚于最近一次（尝试过和完整成功分开记）
  for (const [id, ch] of Object.entries(SHARED_CHECKS).filter(([id]) => id.startsWith('merchant:'))) {
    assert.ok(MERCHANTS.some(m => 'merchant:' + m.key === id), id);
    assert.ok(['ok', 'partial', 'failed'].includes(ch.result) && (ch.ok === '' || (/^\d{4}-\d{2}-\d{2}$/.test(ch.ok) && ch.ok <= ch.at)), id);
    assert.ok(ch.result === 'ok' ? !ch.open.length : ch.open.length > 0, `${id}：没成功的要写哪几项没确认`);
  }
});

test('资料库后来收录同名商家：之前自己记下的记录仍可改备注、类别，不删除或改名；新建或改名碰到资料库里的商家仍拦住', () => {
  useMerchants();
  try {
    const s = blankState(), at = 1_800_000_000_000;
    const hit = MERCHANTS[0];
    // 模拟旧版还没收录时保存、后来同步或升级读进来的记录。
    s.data.merchants = { m_old: { id: 'm_old', name: hit.name, cat: 'gas', note: '旧备注', createdAt: at, updatedAt: at } };
    const edit = { id: 'm_old', name: hit.name.toUpperCase(), cat: 'other', note: '新备注' };
    assert.deepEqual(validateMyMerchant(s, edit), {});
    const saved = saveMyMerchant(s, edit, at + 1);
    assert.equal(saved.id, 'm_old');
    assert.equal(saved.createdAt, at);
    assert.equal(saved.note, '新备注');
    assert.equal(saved.cat, 'other');
    assert.ok(!saved.deleted);
    assert.equal(validateMyMerchant(s, { name: hit.name, cat: 'other' }).name, 'earn.my.err.catalog');
    const other = saveMyMerchant(s, { name: 'Example Unlisted Store', cat: 'gas' }, at + 2);
    assert.equal(validateMyMerchant(s, { ...other, name: hit.name }).name, 'earn.my.err.catalog');
  } finally { useMerchants(FAKE_M); }
});

test('自己记的商家：名字要写、类别要认得、资料库里有的不必记、同名不记两遍；两台设备各记了同名的一条，合并后两条都在，各自照样能改备注和类别（只是改名撞上才报）；软删除；search 带上自己记的', () => {
  useMerchants();
  const at = 1_800_000_000_000;
  const A = blankState(), B = blankState();
  assert.deepEqual(validateMyMerchant(A, { name: '  ', cat: 'gas' }), { name: 'earn.my.err.name' });
  assert.deepEqual(validateMyMerchant(A, { name: 'Zzz Mart', cat: 'nope' }), { cat: 'earn.my.err.cat' });
  const hit = MERCHANTS[0];
  assert.deepEqual(validateMyMerchant(A, { name: hit.name.toUpperCase(), cat: 'gas' }), { name: 'earn.my.err.catalog', catalog: hit.name }, '资料库里有的那一家');
  const a = saveMyMerchant(A, { name: 'Zzz Mart', cat: 'gas', note: ' 编的 ' }, at);
  assert.deepEqual([/^m_/.test(a.id), a.name, a.cat, a.note, a.createdAt], [true, 'Zzz Mart', 'gas', '编的', at]);
  assert.deepEqual(validateMyMerchant(A, { name: 'zzz  mart', cat: 'gas' }), { name: 'earn.my.err.dup' });
  const b = saveMyMerchant(B, { name: 'zzz mart', cat: 'groceries' }, at + 1);
  const M2 = mergeStates(A, B);
  assert.equal(myMerchants(M2).length, 2, '合并不去重：两条都在');
  assert.deepEqual(validateMyMerchant(M2, { ...a, note: '新备注' }), {}, '名字没变：照样能改');
  assert.ok(saveMyMerchant(M2, { ...b, cat: 'department' }, at + 2));
  assert.deepEqual(validateMyMerchant(M2, { ...a, name: 'ZZZ-Mart' }), {}, '改的写法和原来是同一个名字');
  assert.deepEqual(validateMyMerchant(M2, { id: a.id, name: 'Other Mart', cat: 'gas' }), {});
  const r = removeMyMerchant(M2, a.id, at + 3);
  assert.ok(r && r.deleted && M2.data.merchants[a.id].deleted);
  assert.deepEqual(myMerchants(M2).map(x => x.id), [b.id]);
  assert.equal(removeMyMerchant(M2, a.id, at + 4), null, '删过的不再删');
  const names = Object.fromEntries(CATEGORIES.map(c => [c.key, [c.key]]));
  const found = search('zzz', names, myMerchants(M2));
  assert.deepEqual([found.mine.map(x => x.id), found.items[0].kind, found.exact], [[b.id], 'mine', false]);
  assert.equal(search('zzz mart', names, myMerchants(M2)).exact, true);
  // 读回来、再整理一遍不变
  assert.equal(JSON.stringify(normalizeState(JSON.parse(JSON.stringify(M2))).data.merchants), JSON.stringify(M2.data.merchants));
});
