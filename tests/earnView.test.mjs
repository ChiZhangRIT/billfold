// 用哪张卡（views/earn.js）在假 DOM 里：推入的页面（返回回概览）、所有类别的按钮（aria-pressed）、打开时先看地址再看上次看的、
// 换类别（存进 earnCat、地址栏跟着换、只重画结果、焦点不丢、读屏念哪张最划算）、排名（并列的名次一样、第一名突出）、倍数和积分、条件和上限、
// 指定渠道、加成、Costco 只列 Visa 卡、没有在用的卡 / 卡都不在资料库里、数据变了只重画结果。
// 资料库换成编的（demoCatalog 再编几条攒点规则）；每点值多少写进设置里固定住，不跟着真实资料的默认值变。全是编的数据
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { blankState, normalizeRecord } from '../src/core/store.js';
import { useCatalog, program, text as pick, CATEGORIES, useSharedChecks } from '../src/core/catalog.js';
import { QUICK_CATS } from '../src/data/catalog.js';
import { useMerchants } from '../src/core/merchants.js';
import { L } from '../src/data/l.js';
import { setLang, t } from '../src/i18n.js';
import * as earn from '../src/views/earn.js';
import { Element, all, find, installDom } from './helpers/dom.mjs';
import { demoCatalog, demoState } from './fixtures/demo.mjs';

// 编的攒点规则（演示数据里在用的几张卡）：Double Cash、Freedom Flex、Ink、World of Hyatt、Aeroplan、Active Cash 是 Visa，Marriott Brilliant、Blue Cash Everyday 是 Amex，Quicksilver 是 Mastercard
const EARN = {
  'amex-marriott-brilliant': [{ rate: 14, cats: ['marriott'] }, { rate: 7, cats: ['dining', 'flights'], note: L('U.S. restaurants', '美国的餐厅', '美國的餐廳') }, { rate: 3, cats: ['other'] }],
  'amex-blue-cash-everyday': [{ rate: 3, cats: ['groceries'] }, { rate: 1, cats: ['other'] }],
  'chase-aeroplan': [
    { rate: 5, cats: ['portal'], portal: true, note: L('Through Chase Travel', '在 Chase Travel 订', '在 Chase Travel 訂') },
    { rate: 3, cats: ['dining'] }, { rate: 2, cats: ['travel'] }, { rate: 1, cats: ['other'] },
  ],
  'chase-freedom-flex': [{ rate: 3, cats: ['dining', 'drugstores'], note: L('Restaurants', '餐厅', '餐廳') }, { rate: 1.5, cats: ['other'] }],
  'chase-ink-preferred': [{ rate: 5, cats: ['office', 'phone'] }, { rate: 2, cats: ['gas', 'dining'] }, { rate: 1, cats: ['other'] }],
  'chase-hyatt': [{ rate: 3, cats: ['groceries', 'gas', 'dining'], cap: L('First $6,000 a year', '每年前 $6,000', '每年前 $6,000') }, { rate: 2, cats: ['other'] }],
  'citi-double-cash': [{ rate: 5, cats: ['costcoGas'] }, { rate: 4, cats: ['gas'] }, { rate: 3, cats: ['dining', 'travel'] }, { rate: 2, cats: ['costco'] }, { rate: 1, cats: ['other'] }],
  'wf-active-cash': [{ rate: 3, cats: ['dining', 'gas', 'travel'] }, { rate: 1, cats: ['other'] }],
  'capone-quicksilver': [{ rate: 2, cats: ['other'] }],
};
useCatalog(demoCatalog.map(p => (EARN[p.id] ? { ...p, earn: EARN[p.id] } : p)));
after(() => { useCatalog(); setLang('zh-Hans'); });

/** 每点值多少固定写进设置（cpp.<积分>）：真实资料的默认值以后改了，这里的排名不跟着变 */
const CPP = { ur: 1.5, aeroplan: 1.5, marriott: 0.45, hyatt: 0.8, wf: 1, mr: 1.6 };
function wallet() {
  const s = demoState();
  for (const [k, v] of Object.entries(CPP)) s.settings['cpp.' + k] = v;
  return s;
}

const cls = (el, c) => (el.className || el.attrs.class || '').split(' ').includes(c);
const byCls = (root, c) => find(root, el => cls(el, c));
const allCls = (root, c) => all(root, el => cls(el, c));
const text = el => (el ? el.textContent : null);

/** 假的 ctx：setLocal、replaceHash、navigate、back 记下来 */
function setup({ state = wallet(), query = {}, local = {}, lang = 'zh-Hans' } = {}) {
  const dom = installDom();
  setLang(lang);
  const env = { ...dom, locals: [], hashes: [], navs: [], backs: [], muts: [], confirms: [], sheets: [] };
  const ctx = env.ctx = {
    t, lang: () => lang, today: () => '2026-12-03', state, local: { earnCat: 'dining', ...local },
    setLocal: (p) => { env.locals.push(p); Object.assign(ctx.local, p); },
    replaceHash: (p) => env.hashes.push(p), navigate: (p) => env.navs.push(p), back: (p) => env.backs.push(p), backLabel: (f) => f,
    mutate: (fn, o) => { env.muts.push(o || {}); return fn(state); },
    confirm: async (o) => { env.confirms.push(o); return env.answer !== false; },
    sheet(content, opts = {}) {
      const el = new Element('dialog');
      const api = { el, opts, open: true, title: opts.title, close() { api.open = false; env.sheets = env.sheets.filter(x => x !== api); } };
      el.append(content);
      if (opts.foot) el.append(...opts.foot);
      env.sheets.push(api);
      return api;
    },
  };
  env.main = new Element('section');
  env.handle = earn.render(env.main, { name: 'earn', query }, ctx);
  env.done = () => dom.restore();
  return env;
}
const chips = main => allCls(main, 'chip');
const pressed = main => chips(main).filter(b => b.attrs['aria-pressed'] === 'true').map(b => b.dataset.cat);
const chip = (main, key) => chips(main).find(b => b.dataset.cat === key);
/** 结果的每一行：[名次, 卡名, 几倍和积分, 条件, 每美元, 是不是第一名] */
const rows = main => allCls(main, 'earn-row').map(li => [text(byCls(li, 'earn-rank')), text(byCls(li, 'rec-title')), text(byCls(li, 'earn-rate')),
  text(byCls(li, 'earn-note')), text(byCls(li, 'earn-cents')), cls(li, 'top')]);
const names = main => allCls(main, 'earn-row').map(li => text(byCls(li, 'rec-title')));
const prog = key => pick(program(key).name, 'zh-Hans');

test('推入的页面：返回回概览、标题「用哪张卡」；类别是全部 CATEGORIES 的按钮，选中的 aria-pressed；最下面说估值从哪来（链接到积分估值）', () => {
  const env = setup();
  try {
    const nav = env.main.children[0];
    assert.equal(nav.tag, 'header');
    assert.ok(cls(nav, 'lp-nav') && cls(nav, 'push-nav'), '吸顶的顶栏');
    assert.equal(text(nav.querySelector('h1')), '用哪张卡');
    const back = byCls(nav, 'back');
    assert.equal(text(back), '概览');
    back.fire('click');
    assert.deepEqual(env.backs, ['/']);
    // 常用的几类一排，其余收在「全部类别」里（默认收着：上次看的餐饮是常用的）
    const quick = byCls(env.main, 'earn-quick');
    assert.deepEqual([quick.attrs.role, quick.attrs['aria-label']], ['group', '常用类别']);
    assert.deepEqual(allCls(quick, 'chip').map(b => b.dataset.cat), QUICK_CATS);
    const rest = byCls(env.main, 'earn-more-cats');
    assert.ok(!rest.open && !('open' in rest.attrs), '其余的收着');
    assert.equal(text(rest.children[0]), `全部类别（另外 ${CATEGORIES.length - QUICK_CATS.length} 类）`);
    assert.deepEqual([...allCls(quick, 'chip'), ...allCls(rest, 'chip')].map(b => b.dataset.cat).sort(), CATEGORIES.map(c => c.key).sort(), '一个类别都不少');
    assert.ok(chips(env.main).every(b => b.tag === 'button' && b.attrs.type === 'button' && text(b) === t('cat.' + b.dataset.cat)));
    assert.deepEqual(pressed(env.main), ['dining'], '上次看的（默认餐饮）');
    assert.deepEqual(env.locals, [], '和上次看的一样：不用再存');
    const foot = byCls(env.main, 'earn-foot');
    const link = find(foot, el => el.tag === 'a');
    assert.deepEqual([link.attrs.href, text(link)], ['#/settings/values', '积分估值']);
    link.fire('click');
    assert.deepEqual(env.navs, ['/settings/values']);
  } finally { env.done(); }
});

test('排名：每美元值多少从大到小；一样划算的名次一样（1、1、3），第一名突出；几倍 / 百分之几和哪种积分、条件和上限；点数写「约」，返现不写', () => {
  const env = setup();
  try {
    assert.equal(text(byCls(env.main, 'earn-results').querySelector('h2')), '餐饮');
    assert.deepEqual(rows(env.main), [
      ['1', 'Aeroplan (AU)', '3x ' + prog('aeroplan'), null, '约 4.5¢', true],
      ['1', 'Freedom Flex', '3x ' + prog('ur'), '餐厅', '约 4.5¢', true],
      ['3', 'Marriott Brilliant', '7x ' + prog('marriott'), '美国的餐厅', '约 3.2¢', false],
      ['4', 'Active Cash', '3x ' + prog('wf'), null, '约 3¢', false],
      ['4', 'Double Cash', '3% ' + prog('cash'), null, '3¢', false],
      ['4', 'Ink Business Preferred', '2x ' + prog('ur'), null, '约 3¢', false],
      ['7', 'World of Hyatt', '3x ' + prog('hyatt'), '每年前 $6,000', '约 2.4¢', false],
      ['8', 'Quicksilver', '2% ' + prog('cash'), null, '2¢', false],
      ['9', 'Blue Cash Everyday', '1% ' + prog('cash'), null, '1¢', false],
    ]);
    const first = allCls(env.main, 'earn-row')[0];
    assert.equal(text(byCls(first, 'earn-per')), '每美元');
    assert.equal(byCls(first, 'cface').attrs['aria-hidden'], 'true', '小卡面是装饰');
    // 资料库里没有的商店卡没有攒点资料：不列，下面说一声
    assert.deepEqual(allCls(byCls(env.main, 'earn-results'), 'group-foot').map(text), ['1 张卡没有攒点资料，没参与比较（资料库里没有的卡，可以在卡片页自己添加攒点规则）。']);
  } finally { env.done(); }
});

test('打开时先看地址里的 ?c=（也记成上次看的），再看上次看的，都不认得看餐饮', () => {
  let env = setup({ query: { c: 'gas' } });
  try {
    assert.deepEqual(pressed(env.main), ['gas']);
    assert.deepEqual(env.locals, [{ earnCat: 'gas' }]);
    assert.equal(text(byCls(env.main, 'earn-results').querySelector('h2')), '加油');
    assert.deepEqual(rows(env.main).slice(0, 4).map(r => [r[0], r[1]]), [['1', 'Double Cash'], ['2', 'Active Cash'], ['2', 'Ink Business Preferred'], ['4', 'World of Hyatt']],
      '加油：Double Cash 4%，Active Cash 3x × 1¢ 和 Ink 2x × 1.5¢ 一样，World of Hyatt 3x × 0.8¢');
  } finally { env.done(); }
  env = setup({ local: { earnCat: 'hotels' } });
  try { assert.deepEqual([pressed(env.main), env.locals], [['hotels'], []]); } finally { env.done(); }
  env = setup({ query: { c: 'nope' }, local: { earnCat: 'gone-category' } });
  try { assert.deepEqual([pressed(env.main), env.locals], [['dining'], [{ earnCat: 'dining' }]]); } finally { env.done(); }
});

test('换类别：按钮就地换（同一个元素，焦点不丢）、记成上次看的、地址栏跟着换（不重画）、结果重画、读屏念哪张排第一', () => {
  const env = setup();
  try {
    const before = chips(env.main);
    const hotels = chip(env.main, 'hotels');
    hotels.focus();
    hotels.fire('click');
    assert.deepEqual(pressed(env.main), ['hotels']);
    assert.ok(chips(env.main).every((b, i) => b === before[i]), '按钮没有重画');
    assert.equal(env.doc.activeElement, hotels);
    assert.deepEqual(env.locals, [{ earnCat: 'hotels' }]);
    assert.deepEqual(env.hashes, ['/earn?c=hotels']);
    assert.equal(text(byCls(env.main, 'earn-results').querySelector('h2')), '酒店');
    // 酒店：Brilliant 的 14x 只算万豪（子类别），这里用 other；Active Cash、Double Cash、Aeroplan 的旅行一样大
    assert.deepEqual(rows(env.main).slice(0, 3).map(r => [r[0], r[1], r[4]]), [['1', 'Active Cash', '约 3¢'], ['1', 'Aeroplan (AU)', '约 3¢'], ['1', 'Double Cash', '3¢']]);
    const status = find(env.main, el => el.attrs.role === 'status' && cls(el, 'sr-only'));
    assert.ok(cls(status, 'sr-only'));
    assert.equal(text(status), '酒店：排第一的是Active Cash，每美元约 3¢', '不说「最划算」：只按类别比');
    chip(env.main, 'marriott').fire('click');
    assert.deepEqual(rows(env.main).slice(0, 2).map(r => [r[0], r[1], r[2]]), [['1', 'Marriott Brilliant', '14x ' + prog('marriott')], ['2', 'Active Cash', '3x ' + prog('wf')]]);
    assert.deepEqual(env.hashes, ['/earn?c=hotels', '/earn?c=marriott']);
  } finally { env.done(); }
});

test('指定渠道的规则只算「发卡行旅行网站」，旁边写一句；有加成的写上加成（每美元已经算进去了）', () => {
  const s = wallet();
  s.data.cards.c_demo_active.boost = 75;
  const env = setup({ state: s, query: { c: 'portal' } });
  try {
    const r = rows(env.main);
    assert.deepEqual(r[0], ['1', 'Aeroplan (AU)', '5x ' + prog('aeroplan'), '在 Chase Travel 订 · 只在指定渠道', '约 7.5¢', true]);
    chip(env.main, 'dining').fire('click');
    // Active Cash 3x × 1¢ × 1.75
    assert.deepEqual(rows(env.main)[0], ['1', 'Active Cash', '3x ' + prog('wf'), '含 75% 加成', '约 5.3¢', true]);
    assert.ok(!rows(env.main).some(x => x[3] && x[3].includes('只在指定渠道')), '别的类别不用指定渠道的倍数');
  } finally { env.done(); }
});

test('Costco、Costco 加油只列 Visa 卡，下面说为什么；一张 Visa 都没有时说没有', () => {
  let env = setup({ query: { c: 'costco' } });
  try {
    assert.deepEqual(names(env.main), ['Freedom Flex', 'Double Cash', 'World of Hyatt', 'Aeroplan (AU)', 'Ink Business Preferred', 'Active Cash']);
    assert.ok(!names(env.main).includes('Marriott Brilliant') && !names(env.main).includes('Quicksilver'), 'Amex、Mastercard 不列');
    assert.deepEqual(allCls(byCls(env.main, 'earn-results'), 'group-foot').map(text),
      ['美国 Costco 的门店和加油站只收 Visa 信用卡，因此只列出 Visa 卡；Costco.com 也收 Mastercard，可在上方搜索「Costco」并选择网站。', '1 张卡没有攒点资料，没参与比较（资料库里没有的卡，可以在卡片页自己添加攒点规则）。']);
  } finally { env.done(); }
  const amexOnly = blankState();
  amexOnly.data.cards.c_a = normalizeRecord('cards', { id: 'c_a', product: 'amex-marriott-brilliant', updatedAt: 1 });
  env = setup({ state: amexOnly, query: { c: 'costcoGas' } });
  try {
    assert.equal(allCls(env.main, 'earn-row').length, 0);
    assert.equal(text(byCls(env.main, 'earn-empty')), '美国 Costco 的门店和加油站只收 Visa 信用卡，你在用的卡里没有 Visa。');
  } finally { env.done(); }
});

test('没有在用的卡、在用的卡都不在资料库里：一句话（关掉的卡不算在用）', () => {
  const s = blankState();
  s.data.cards.c_old = normalizeRecord('cards', { id: 'c_old', product: 'chase-freedom-flex', status: 'closed', updatedAt: 1 });
  let env = setup({ state: s });
  try {
    assert.equal(allCls(env.main, 'earn-row').length, 0);
    assert.equal(text(byCls(env.main, 'earn-empty')), '还没有在用的信用卡。');
    chip(env.main, 'gas').fire('click');
    assert.equal(text(find(env.main, el => el.attrs.role === 'status' && cls(el, 'sr-only'))), '加油：没有能比较的卡');
  } finally { env.done(); }
  s.data.cards.c_mine = normalizeRecord('cards', { id: 'c_mine', name: 'Hand-made Card', updatedAt: 2 });
  env = setup({ state: s });
  try {
    assert.equal(text(byCls(env.main, 'earn-empty')), '你在用的卡都没有可比较的攒点资料（资料库里没有的卡，可以在卡片页自己添加攒点规则）。');
    assert.equal(allCls(byCls(env.main, 'earn-results'), 'group-foot').length, 0, '没有结果就不再说「没列出来」');
  } finally { env.done(); }
});

test('数据变了（改了估值、关了卡）：只重画结果，类别按钮不动、焦点不丢', () => {
  const env = setup();
  try {
    const before = chips(env.main);
    const dining = chip(env.main, 'dining');
    dining.focus();
    env.ctx.state.settings['cpp.wf'] = 2;                    // Active Cash 3x × 2¢ = 6¢
    env.ctx.state.data.cards.c_demo_flex.status = 'closed';
    env.handle.onChange();
    assert.deepEqual(names(env.main).slice(0, 2), ['Active Cash', 'Aeroplan (AU)']);
    assert.ok(!names(env.main).includes('Freedom Flex'));
    assert.ok(chips(env.main).every((b, i) => b === before[i]));
    assert.equal(env.doc.activeElement, dining);
    assert.deepEqual(pressed(env.main), ['dining']);
  } finally { env.done(); }
});

test('英文、繁体：类别、每美元、返现的写法', () => {
  let env = setup({ lang: 'en', query: { c: 'gas' } });
  try {
    assert.equal(text(byCls(env.main, 'earn-results').querySelector('h2')), 'Gas');
    const first = allCls(env.main, 'earn-row')[0];
    assert.deepEqual([text(byCls(first, 'earn-cents')), text(byCls(first, 'earn-per'))], ['4¢', 'per $1']);
    assert.equal(text(allCls(env.main, 'earn-row')[1].querySelector('.earn-cents')), '≈ 3¢');
  } finally { env.done(); }
  env = setup({ lang: 'zh-Hant-TW' });
  try {
    assert.equal(text(chip(env.main, 'hotels')), '飯店');
    assert.equal(text(env.main.children[0].querySelector('h1')), '刷哪張卡');
    assert.equal(text(allCls(env.main, 'earn-row')[0].querySelector('.earn-cents')), '約 4.5¢');
  } finally { env.done(); }
});

test('排名以外的几句（复查补的）：上限写多少、哪种期（账单年度不简写）、几类合计；起止待确认 / 没记花费时说按未超上限计算；记了这一期的起止和花费写还剩多少；资料库那句上限的原话不在排名里重复', () => {
  useCatalog(demoCatalog.map(p => (EARN[p.id] ? { ...p, earn: p.id === 'chase-hyatt'
    ? [{ rate: 6, cats: ['marriott'] }, { key: 'everyday3', rate: 3, cats: ['groceries', 'gas', 'dining'], limit: { usd: 6000, per: 'statementYear' }, cap: L('Up to $6,000, then 2x; the first statement year runs from…', '合计前 $6,000，超过的 2x；首年从……', '合計前 $6,000，超過的 2x；首年從……') }, { rate: 2, cats: ['other'] }]
    : p.id === 'amex-blue-cash-everyday' ? [{ key: 'groc3', rate: 3, cats: ['groceries'], limit: { usd: 6000, per: 'year' }, cap: L('Up to $6,000 a year, then 1%', '每年 $6,000 以内，超过的 1%', '每年 $6,000 以內，超過的 1%') }, { rate: 1, cats: ['other'] }]
    : EARN[p.id] } : p)));
  const s = wallet();
  try {
    let env = setup({ state: s, query: { c: 'groceries' } });
    const boundless = () => allCls(env.main, 'earn-row').find(li => text(byCls(li, 'rec-title')) === 'World of Hyatt');
    try {
      assert.deepEqual(allCls(boundless(), 'earn-more').map(text), ['上限 $6,000（每个账单年度，和别的类别合计），超过后 2x：这一期起止日期待确认，按未超上限计算'], '超过以后按下一条（2x）：从结构化的规则算出来的');
      assert.equal(text(byCls(boundless(), 'earn-note')), '上限 $6,000（每个账单年度，和别的类别合计），超过后 2x：这一期起止日期待确认，按未超上限计算', '原话不重复：只有结构化的那一行');
      const bce = allCls(env.main, 'earn-row').find(li => text(byCls(li, 'rec-title')) === 'Blue Cash Everyday');
      assert.deepEqual(allCls(bce, 'earn-more').map(text), ['上限 $6,000（每个自然年），超过后 1%：这一期消费未记录，按未超上限计算'], '只有一类：不说合计');
    } finally { env.done(); }
    for (const [lang, want] of [['zh-Hant-TW', '上限 $6,000（每個帳單年度，和其他類別合計），超過後 2x：本期起訖日期待確認，按未超過上限計算'],
      ['en', 'Cap $6,000 (per statement year, shared with other categories), then 2x: this period’s dates aren’t confirmed; ranked as if under the cap']]) {
      env = setup({ state: s, query: { c: 'groceries' }, lang });
      try { assert.deepEqual(allCls(boundless(), 'earn-more').map(text), [want], lang); } finally { env.done(); }
    }
    s.data.cards.c_demo_hyatt = { ...s.data.cards.c_demo_hyatt, caps: { everyday3: { start: '2026-10-25', end: '2027-10-24', spent: 1000, full: false } } };
    env = setup({ state: s, query: { c: 'groceries' } });
    try {
      assert.deepEqual(allCls(boundless(), 'earn-more').map(text), ['上限 $6,000（每个账单年度，和别的类别合计），超过后 2x：这一期还剩 $5,000（自己记的）']);
    } finally { env.done(); }
  } finally { useCatalog(demoCatalog.map(p => (EARN[p.id] ? { ...p, earn: EARN[p.id] } : p))); }
});

test('最下面说比较范围：按类别比，商家专属的要搜商家（能查哪几家从商家资料来，不写死），其他商家的专属倍数和限时活动未计入，排第一不保证最划算（不写具体商家的倍数）；三种语言', () => {
  for (const [lang, want] of [['zh-Hans', '按类别比较：商家所属类别以发卡行认定为准。商家专属倍数请在上方搜索商家（目前可查 Fake Whole Foods、Fake Costco）；其他商家的专属倍数和限时活动未计入，排第一不一定最划算。'],
    ['zh-Hant-TW', '依類別比較：商家所屬類別以發卡機構認定為準。商家專屬倍數請在上方搜尋商家（目前可查 Fake Whole Foods、Fake Costco）；其他商家的專屬倍數和限時活動未計入，排第一不一定最划算。'],
    ['en', 'Compared by category: the issuer decides which category a merchant counts as. For merchant-specific rates, search the store above (Fake Whole Foods, Fake Costco so far); other stores’ special rates and limited-time offers aren’t included, so the top card isn’t guaranteed to be the best.']]) {
    useMerchants(FAKE_MERCHANTS);
    const env = setup({ lang });
    try {
      const scope = byCls(env.main, 'earn-scope');
      assert.equal(text(scope), want, lang);
      assert.ok(!/\d+(\.\d+)?(x|%)/.test(text(scope)), '不写倍数');
      const kids = env.main.querySelector('.page').children;
      assert.ok(kids.indexOf(scope) > kids.indexOf(byCls(env.main, 'earn-results')) && kids.indexOf(scope) < kids.indexOf(byCls(env.main, 'earn-foot')), '在结果下面、估值那句上面');
    } finally { env.done(); useMerchants(); }
  }
  // 没有能比较的卡也照样说（范围本身就不完整）
  const s = wallet();
  for (const c of Object.values(s.data.cards)) c.status = 'closed';
  const env = setup({ state: s });
  try { assert.ok(byCls(env.main, 'earn-scope')); } finally { env.done(); }
});

test('上限以后几倍算不出（后面没有别的规则）：不写数，只写上限', () => {
  useCatalog(demoCatalog.map(p => (EARN[p.id] ? { ...p, earn: p.id === 'capone-quicksilver'
    ? [{ key: 'all2', rate: 2, cats: ['other'], limit: { usd: 50000, per: 'year' }, cap: L('First $50,000 a year, then less', '每年前 $50,000，超过的少一些', '每年前 $50,000，超過的少一些') }]
    : EARN[p.id] } : p)));
  try {
    const env = setup({ query: { c: 'groceries' } });
    try {
      const qs = allCls(env.main, 'earn-row').find(li => text(byCls(li, 'rec-title')) === 'Quicksilver');
      assert.deepEqual(allCls(qs, 'earn-more').map(text), ['上限 $50,000（每个自然年，和别的类别合计）：这一期消费未记录，按未超上限计算']);
      assert.ok(!/超过后/.test(text(qs)), '不从说明文字里拆数');
    } finally { env.done(); }
  } finally { useCatalog(demoCatalog.map(p => (EARN[p.id] ? { ...p, earn: EARN[p.id] } : p))); }
});

// ---------- 查商家（编的商家，规则指向演示数据里的卡） ----------
const MTXT = (en, zh) => L(en, zh, zh);
const FAKE_MERCHANTS = [
  { key: 'x-wf', name: 'Fake Whole Foods', region: 'US', aliases: ['Whole Foods', '全食', '全食超市'],
    channels: [{ key: 'store', label: MTXT('Store', '美国门店'), cat: 'groceries', catSure: false, note: MTXT('As groceries', '按「超市」类别和别的卡比（以发卡行认定为准）') },
      { key: 'thirdParty', label: MTXT('Third party', '第三方平台下单'), none: true, note: MTXT('Not compared', '通过第三方平台下单：这里不比较。') }],
    rules: [{ product: 'chase-hyatt', channels: ['store'], rate: 6, need: { prime: true }, note: MTXT('With membership', '有会员') },
      { product: 'chase-hyatt', channels: ['store'], rate: 3, need: { prime: false }, note: MTXT('Without', '没有会员') }], sources: [], seen: '2026-12-10' },
  { key: 'x-costco', name: 'Fake Costco', region: 'US', aliases: ['Costco', '好市多'],
    channels: [{ key: 'warehouse', label: MTXT('Warehouse', '美国门店'), cat: 'costco', catSure: false, accept: ['visa'] },
      { key: 'online', label: MTXT('Website', 'Costco.com 网站'), cat: 'costco', catSure: false, accept: ['visa', 'mastercard'] }], rules: [], sources: [], seen: '2026-12-10' },
];
const mSetup = (o = {}) => { useMerchants(FAKE_MERCHANTS); return setup(o); };
const typeIn = (env, text) => { const i = byCls(env.main, 'earn-search'); i.value = text; i.fire('input'); return i; };
const sugg = env => allCls(env.main, 'earn-sugg-item').map(li => [text(byCls(li, 'rec-title')), text(byCls(li, 'earn-sugg-tag'))]);

test('搜商家：中文别名也认，建议里写是商家还是类别；点了看这家（地址栏跟着换），会影响结果的条件才问，不确定按保守的算；每一行写是专属规则还是按哪个类别', async () => {
  const env = mSetup();
  try {
    const input = typeIn(env, '全食');
    assert.equal(input.attrs['aria-expanded'], 'true');
    assert.deepEqual(sugg(env), [['Fake Whole Foods', '商家']]);
    allCls(env.main, 'earn-sugg-item')[0].fire('click');
    assert.equal(input.value, '', '选了以后搜索框清空');
    assert.equal(text(byCls(env.main, 'earn-results').querySelector('h2')), 'Fake Whole Foods');
    assert.equal(env.hashes.at(-1), '/earn?m=x-wf&ch=store');
    assert.deepEqual(pressed(env.main), [], '看商家时类别按钮都不选');
    assert.doesNotMatch(text(env.main), /null|undefined/, '空的部分不写成字「null」');
    // 两种买法、Prime 会员要问（有卡的结果会变）；不确定的按没会员的 3x 算，另写一句
    assert.deepEqual(byCls(env.main, 'earn-ch').children.map(text), ['美国门店', '第三方平台下单']);
    const conds = allCls(env.main, 'earn-cond');
    assert.deepEqual(conds.map(c => text(byCls(c, 'earn-cond-h'))), ['Prime 会员']);
    assert.deepEqual(byCls(conds[0], 'earn-cond-seg').children.map(b => [text(b), b.attrs['aria-pressed']]), [['有', 'false'], ['没有', 'false'], ['不确定', 'true']]);
    const hyatt = () => allCls(env.main, 'earn-row').find(li => text(byCls(li, 'rec-title')) === 'World of Hyatt');
    assert.match(text(byCls(hyatt(), 'earn-rate')), /^3x .*Fake Whole Foods 专属$/);
    assert.deepEqual(allCls(hyatt(), 'earn-more').map(text), ['有 Prime 会员可得 6x']);
    const bce = allCls(env.main, 'earn-row').find(li => text(byCls(li, 'rec-title')) === 'Blue Cash Everyday');
    assert.match(text(byCls(bce, 'earn-rate')), /按「超市」类别$/);
    const ink = allCls(env.main, 'earn-row').find(li => text(byCls(li, 'rec-title')) === 'Ink Business Preferred');
    assert.match(text(byCls(ink, 'earn-rate')), /按基础倍数$/, '只拿到基础倍数的照实写');
    assert.ok(allCls(byCls(env.main, 'earn-results'), 'group-foot').map(text).includes('按「超市」类别和别的卡比（以发卡行认定为准）'));
    assert.match(text(byCls(env.main, 'earn-scope')), /比较的是资料库确认过的商家规则和通用类别/);
    // 选「有」：记在这台设备上，按 6x 算
    byCls(conds[0], 'earn-cond-seg').children[0].fire('click');
    assert.deepEqual(env.locals.at(-1), { earnCond: { prime: 'yes', pay: 'unknown' } });
    assert.match(text(byCls(hyatt(), 'earn-rate')), /^6x /);
    assert.equal(text(byCls(allCls(env.main, 'earn-row')[0], 'rec-title')), 'World of Hyatt');
    // 换成第三方平台下单：不比较，说为什么
    find(byCls(env.main, 'earn-ch'), el => el.dataset.fid === 'earn-ch-thirdParty').fire('click');
    assert.equal(env.hashes.at(-1), '/earn?m=x-wf&ch=thirdParty');
    assert.equal(allCls(env.main, 'earn-row').length, 0);
    assert.equal(text(byCls(env.main, 'earn-none')), '通过第三方平台下单：这里不比较。');
  } finally { env.done(); useMerchants(); }
});

test('Costco（编的）：门店只收 Visa，Amex、Mastercard 的卡不排，下面说几张无法使用、Apple Pay 也不改变卡组织；网站留着 Mastercard；地址带 ?m= 直接打开', () => {
  let env = mSetup({ query: { m: 'x-costco', ch: 'warehouse' } });
  try {
    assert.equal(text(byCls(env.main, 'earn-results').querySelector('h2')), 'Fake Costco');
    const names = allCls(env.main, 'earn-row').map(li => text(byCls(li, 'rec-title')));
    assert.ok(!names.includes('Marriott Brilliant') && !names.includes('Blue Cash Everyday') && !names.includes('Quicksilver'), names.join(','));
    assert.ok(allCls(byCls(env.main, 'earn-results'), 'group-foot').map(text).includes('3 张卡在这里无法使用（只收 Visa 信用卡；Apple Pay 也不改变卡组织），没参与比较。'));
  } finally { env.done(); useMerchants(); }
  env = mSetup({ query: { m: 'x-costco', ch: 'online' } });
  try {
    const names = allCls(env.main, 'earn-row').map(li => text(byCls(li, 'rec-title')));
    assert.ok(names.includes('Quicksilver'), '网站收 Mastercard');
    assert.ok(allCls(byCls(env.main, 'earn-results'), 'group-foot').map(text).includes('2 张卡在这里无法使用（只收 Visa、Mastercard 信用卡；Apple Pay 也不改变卡组织），没参与比较。'));
  } finally { env.done(); useMerchants(); }
});

test('搜类别、回车选第一项、没找到时说目前可查哪几家；选了收起来的类别，「全部类别」展开', () => {
  const env = mSetup();
  try {
    typeIn(env, '超市');
    assert.deepEqual(sugg(env)[0], ['超市', '类别']);
    const input = byCls(env.main, 'earn-search');
    for (const fn of input.events.keydown || []) fn({ key: 'Enter', preventDefault() {} });
    assert.deepEqual(pressed(env.main), ['groceries']);
    assert.equal(env.hashes.at(-1), '/earn?c=groceries');
    typeIn(env, 'zzzz');
    const empty = byCls(env.main, 'earn-sugg-empty');
    assert.equal(text(empty), '没找到「zzzz」。目前可查的商家有 Fake Whole Foods、Fake Costco，其他商家请直接选择下方的类别。', '能查哪几家从商家资料来；没收录的不编，直接选类别');
    assert.ok(empty.attrs.role === 'status' && empty.parentNode !== byCls(env.main, 'earn-sugg'), '提示在列表外面，读屏念出来');
    const add = env.main.querySelector('[data-fid="earn-my-add"]');
    assert.deepEqual([text(add), add.attrs.role], ['记下「zzzz」按哪一类比较', 'option'], '列表里只有选项：「记下…」自己记一家');
    assert.equal(byCls(env.main, 'earn-search').attrs['aria-expanded'], 'true');
    typeIn(env, '万豪');
    allCls(env.main, 'earn-sugg-item')[0].fire('click');
    assert.deepEqual(pressed(env.main), ['marriott']);
    assert.equal(byCls(env.main, 'earn-more-cats').open, true, '收起来的那一类：展开');
  } finally { env.done(); useMerchants(); }
});

test('查商家：核对过程（哪一页没打开、待联网确认的、查阅的日子、出处、这一家自己的核对记录）在最下面默认收起的「资料来源与核对详情」里；页面上只留会影响怎么用的说明；点开以后换买法还开着', () => {
  const merchants = FAKE_MERCHANTS.map(m => (m.key !== 'x-wf' ? m : { ...m, seen: '2026-12-10', sources: ['https://wf.example/terms'],
    rules: m.rules.map((r, i) => (i ? r : { ...r, src: ['https://bank.example/card', 'https://wf.example/terms'] })),
    pending: [{ on: 'channel:store', text: MTXT('Category page not opened', '超市类别页没打开') }] }));
  useMerchants(merchants);
  useSharedChecks({ 'merchant:x-wf': { ok: '', at: '2026-12-10', result: 'partial', open: [{ what: 'channel:store', why: 'blocked' }, { what: 'rule:0', why: 'conflict' }] } });
  const env = setup({ query: { m: 'x-wf', ch: 'store' } });
  try {
    const det = byCls(env.main, 'earn-src');
    assert.equal(det.tagName, 'DETAILS');
    assert.ok(!det.open && !('open' in det.attrs), '默认收起');
    // 在整页最下面：比较范围、估值那两句后面
    assert.deepEqual(all(env.main, el => ['earn-results', 'earn-scope', 'earn-foot', 'earn-src'].some(c => cls(el, c))).map(el => ['earn-results', 'earn-scope', 'earn-foot', 'earn-src'].find(c => cls(el, c))),
      ['earn-results', 'earn-scope', 'earn-foot', 'earn-src']);
    assert.equal(text(det.querySelector('summary')), '资料来源与核对详情·部分已联网核对');
    const body = text(det);
    assert.match(body, /2026年12月10日已联网核对部分内容，待确认：购买方式「美国门店」（无法打开）、规则「World of Hyatt 6x」（说法不一致）；以官网和条款为准。/, '规则写成哪张卡、几倍（页面上没有编号）');
    assert.match(body, /待联网确认「美国门店」：超市类别页没打开/);
    assert.match(body, /2026年12月10日查阅的官方资料。/);
    assert.deepEqual(det.querySelectorAll('a').map(a => [a.attrs.href, a.attrs.target, a.attrs.rel]),
      [['https://wf.example/terms', '_blank', 'noopener noreferrer'], ['https://bank.example/card', '_blank', 'noopener noreferrer']], '出处含专属规则的，同一个网址只列一次');
    // 页面上（详情以外）不写核对过程
    const visible = allCls(byCls(env.main, 'earn-results'), 'group-foot').map(text).join('\n');
    assert.doesNotMatch(visible, /没打开|核对/);
    assert.match(visible, /按「超市」类别和别的卡比/);
    // 点开：换买法、改条件重画以后还开着
    det.open = true;
    det.fire('toggle', { target: det });
    find(byCls(env.main, 'earn-ch'), el => el.dataset.fid === 'earn-ch-thirdParty').fire('click');
    assert.ok(byCls(env.main, 'earn-src') !== det && 'open' in byCls(env.main, 'earn-src').attrs, '重画了，还开着');
    // 换一家商家：收起来（那一家的详情没点开过）；看类别：没有这一块
    typeIn(env, '好市多');
    allCls(env.main, 'earn-sugg-item')[0].fire('click');
    assert.equal(text(byCls(env.main, 'earn-results').querySelector('h2')), 'Fake Costco');
    assert.ok(!('open' in byCls(env.main, 'earn-src').attrs), '换了一家：收着');
    chip(env.main, 'dining').fire('click');
    assert.equal(byCls(env.main, 'earn-src'), undefined);
  } finally { env.done(); useMerchants(); useSharedChecks(); }
  // 没有核对记录的商家：写尚未联网核对
  useMerchants(FAKE_MERCHANTS);
  const e2 = setup({ query: { m: 'x-costco', ch: 'online' } });
  try {
    const det = byCls(e2.main, 'earn-src');
    assert.equal(text(det.querySelector('summary')), '资料来源与核对详情·未联网核对，以官网为准');
    assert.match(text(det), /尚未联网核对；以官网和条款为准。/);
    assert.ok(!text(e2.main).includes('null'));
  } finally { e2.done(); useMerchants(); }
});

test('查商家：按写明了这张卡的类别比的写依据（官方点名 / 按条款推导）；没写这张卡的那一类只另写一句；不确定是哪种买法的另写「选那种买法可得」；详情里列比较依据', () => {
  const paths = { key: 'x-paths', name: 'Fake Hardware', region: 'US', aliases: ['Hardware'], rules: [], sources: [], seen: '2026-12-10',
    channels: [{ key: 'any', label: MTXT('Not sure', '不确定哪种'), cat: 'homeImprovement', catSure: false, unsure: true },
      { key: 'web', label: MTXT('Website', '网站'), cat: 'homeImprovement', catSure: false,
        paths: [{ cat: 'groceries', products: ['amex-blue-cash-everyday'], basis: 'named' }, { cat: 'dining', products: [] }] }] };
  useMerchants([...FAKE_MERCHANTS, paths]);
  const env = setup({ query: { m: 'x-paths', ch: 'web' } });
  try {
    const li = name => allCls(env.main, 'earn-row').find(x => text(byCls(x, 'rec-title')) === name);
    assert.match(text(byCls(li('Blue Cash Everyday'), 'earn-rate')), /^3% .*按「超市」类别（官方点名）$/);
    assert.deepEqual(allCls(li('Marriott Brilliant'), 'earn-more').map(text), ['如果按「餐饮」入账可得 7x（这张卡没确认）'], '别家没确认的类别：不排名，只写一句');
    assert.match(text(byCls(li('Marriott Brilliant'), 'earn-rate')), /按基础倍数$/);
    assert.match(text(byCls(env.main, 'earn-src')), /比较依据「网站」：Blue Cash Everyday按「超市」比（官方点名）/);
    find(byCls(env.main, 'earn-ch'), el => el.dataset.fid === 'earn-ch-any').fire('click');
    assert.deepEqual(allCls(li('Blue Cash Everyday'), 'earn-more').map(text), ['选「网站」可得 3%'], '不确定是哪种买法：按保守的算，另写别的买法');
    assert.ok(!text(env.main).includes('null'));
  } finally { env.done(); useMerchants(); }
});

test('搜的字就是某一种买法（「Apple Music」）：建议里写上是哪一种，点了直接看它，不用再选一次', () => {
  const apple = { key: 'x-ap', name: 'Fake Apple', region: 'US', aliases: ['Apple'], rules: [], sources: [], seen: '2026-12-10',
    channels: [{ key: 'direct', label: MTXT('Not sure', '不确定哪种'), cat: 'apple', unsure: true }, { key: 'music', label: MTXT('Apple Music', 'Apple Music'), cat: 'apple', aliases: ['Apple Music'] }] };
  useMerchants([...FAKE_MERCHANTS, apple]);
  const env = setup();
  try {
    typeIn(env, 'Apple Music');
    assert.deepEqual(sugg(env)[0], ['Fake Apple · Apple Music', '商家']);
    allCls(env.main, 'earn-sugg-item')[0].fire('click');
    assert.equal(env.hashes.at(-1), '/earn?m=x-ap&ch=music');
    typeIn(env, 'Apple');
    assert.deepEqual(sugg(env)[0], ['Fake Apple', '商家'], '只搜商家名：不替人选买法');
  } finally { env.done(); useMerchants(); }
});

test('自己记的商家：搜不到时「记下…」，填名字、选类别（没选报错；资料库里有的、记过的不重复记）存下；照那一类排，写明是自己记的、以账单为准；类别下面一排、搜得到；能改、能删（先问）', async () => {
  const env = mSetup();
  const fidOf = f => env.main.querySelector(`[data-fid="${f}"]`);
  const inSheet = f => env.sheets.at(-1).el.querySelector(`[data-fid="${f}"]`);
  const errOf = f => text(inSheet(f).parentNode.querySelector('.f-err'));
  try {
    typeIn(env, 'Made-up Mart');
    fidOf('earn-my-add').fire('click');
    assert.equal(env.sheets.at(-1).title, '记一家商家');
    assert.equal(inSheet('earn-my-name').value, 'Made-up Mart', '名字先填好搜的字');
    inSheet('earn-my-save').fire('click');
    assert.equal(errOf('earn-my-cat'), '请选择类别');
    assert.equal(env.muts.length, 0);
    inSheet('earn-my-name').value = 'fake costco';
    inSheet('earn-my-cat').value = 'groceries';
    inSheet('earn-my-save').fire('click');
    assert.equal(errOf('earn-my-name'), '「Fake Costco」已在资料库里，直接搜索即可');
    inSheet('earn-my-name').value = 'Made-up Mart';
    inSheet('earn-my-note').value = '编的备注';
    inSheet('earn-my-save').fire('click');
    assert.equal(env.sheets.length, 0, '存了关面板');
    assert.deepEqual(env.muts.at(-1), { undoLabel: '已记下「Made-up Mart」' });
    const rec = Object.values(env.ctx.state.data.merchants)[0];
    assert.deepEqual([rec.name, rec.cat, rec.note, /^m_/.test(rec.id)], ['Made-up Mart', 'groceries', '编的备注', true]);
    assert.equal(env.hashes.at(-1), '/earn?my=' + rec.id);
    assert.equal(text(env.main.querySelector('h2')), 'Made-up Mart');
    assert.equal(text(byCls(env.main, 'earn-my-lead')), '自己记的：按「超市」比较。发卡行可能把这家算成别的类别，以账单为准。');
    const mine = names(env.main);
    // 和直接看「超市」一样排
    chip(env.main, 'groceries').fire('click');
    assert.deepEqual(names(env.main), mine);
    // 类别下面一排、搜得到
    const myChip = fidOf('earn-my-' + rec.id);
    assert.equal(text(myChip), 'Made-up Mart');
    typeIn(env, 'made');
    assert.deepEqual(sugg(env)[0], ['Made-up Mart', '自己记的']);
    myChip.fire('click');
    assert.equal(fidOf('earn-my-' + rec.id).attrs['aria-pressed'], 'true');
    // 改：同名不算重复（是它自己）
    fidOf('earn-my-edit').fire('click');
    assert.equal(env.sheets.at(-1).title, '修改商家');
    inSheet('earn-my-cat').value = 'department';
    inSheet('earn-my-save').fire('click');
    assert.equal(env.ctx.state.data.merchants[rec.id].cat, 'department');
    assert.match(text(byCls(env.main, 'earn-my-lead')), /按「百货商店」比较/);
    // 再记一家同名的：不重复记
    typeIn(env, 'zzzz');
    fidOf('earn-my-add').fire('click');
    inSheet('earn-my-name').value = 'made-up  MART';
    inSheet('earn-my-cat').value = 'groceries';
    inSheet('earn-my-save').fire('click');
    assert.equal(errOf('earn-my-name'), '已经记过这家商家');
    env.sheets.at(-1).close();
    // 删：先问，软删除，回到看类别
    fidOf('earn-my-remove').fire('click');
    await new Promise(r => setTimeout(r, 0));
    assert.deepEqual([env.confirms.at(-1).danger, env.confirms.at(-1).title], [true, '删除「Made-up Mart」？']);
    assert.equal(env.ctx.state.data.merchants[rec.id].deleted, true);
    assert.deepEqual(env.muts.at(-1), { undoLabel: '已删除「Made-up Mart」' });
    assert.equal(fidOf('earn-my-' + rec.id), null, '那一排没了');
    assert.notEqual(text(env.main.querySelector('h2')), 'Made-up Mart');
  } finally { env.done(); useMerchants(); }
});

test('自己记的商家：地址里 ?my= 打开就看它；不在了（删了的）回到看类别', () => {
  useMerchants(FAKE_MERCHANTS);
  const state = wallet();
  state.data.merchants = { m_x: { id: 'm_x', updatedAt: 1, name: '编的店', cat: 'gas', note: '' }, m_gone: { id: 'm_gone', updatedAt: 1, name: '删了的店', cat: 'gas', note: '', deleted: true } };
  let env = setup({ state, query: { my: 'm_x' } });
  try {
    assert.equal(text(env.main.querySelector('h2')), '编的店');
    assert.match(text(byCls(env.main, 'earn-my-lead')), /按「加油」比较/);
  } finally { env.done(); }
  env = setup({ state, query: { my: 'm_gone' } });
  try {
    assert.notEqual(text(env.main.querySelector('h2')), '删了的店');
    assert.ok(!env.main.textContent.includes('删了的店'));
  } finally { env.done(); useMerchants(); }
});

test('自己记的商家（复查补的）：撤销新建以后回到看类别、类别按钮照样标出选中的；删了地址栏跟着换；保存后焦点给「编辑」；输入法选字的回车不弹面板；只是包含在类别名里的（AT&T 和 Hyatt）也能记', async () => {
  const env = mSetup({ query: { c: 'groceries' } });
  const fidOf = f => env.main.querySelector(`[data-fid="${f}"]`);
  const inSheet = f => env.sheets.at(-1).el.querySelector(`[data-fid="${f}"]`);
  try {
    // 只是包含在类别名里（att ⊂ hyatt）：照样有「记下…」，在最后
    typeIn(env, 'AT&T');
    const opts = allCls(env.main, 'earn-sugg-item');
    assert.deepEqual([opts[0].dataset.kind, opts.at(-1).dataset.kind], ['cat', 'add']);
    // 整个对上的（类别名）不给「记下…」
    typeIn(env, '超市');
    assert.ok(!fidOf('earn-my-add'));
    // 输入法选字的回车（keyCode 229）不算
    typeIn(env, 'ㄊㄚˋ');
    const input = byCls(env.main, 'earn-search');
    for (const fn of input.events.keydown || []) fn({ key: 'Enter', keyCode: 229, isComposing: false, preventDefault() {} });
    assert.equal(env.sheets.length, 0, '选字回车不弹出「记一家商家」');
    for (const fn of input.events.keydown || []) fn({ key: 'Enter', keyCode: 13, isComposing: false, preventDefault() {} });
    assert.equal(env.sheets.length, 1, '真的回车：搜不到时第一项就是「记下…」');
    inSheet('earn-my-name').value = 'Zzz Mart';
    inSheet('earn-my-cat').value = 'gas';
    inSheet('earn-my-save').fire('click');
    assert.equal(env.doc.activeElement && env.doc.activeElement.dataset.fid, 'earn-my-edit', '保存后焦点给「编辑」');
    const id = Object.keys(env.ctx.state.data.merchants)[0];
    // 撤销新建（app 撤销以后调 onChange）：回到看类别，选中的按钮是那一类
    delete env.ctx.state.data.merchants[id];
    env.handle.onChange();
    assert.deepEqual(pressed(env.main), ['groceries']);
    assert.equal(env.hashes.at(-1), '/earn?c=groceries');
    // 再记一家、删掉：地址栏换回类别
    typeIn(env, 'Yyy Mart');
    fidOf('earn-my-add').fire('click');
    inSheet('earn-my-cat').value = 'gas';
    inSheet('earn-my-save').fire('click');
    fidOf('earn-my-remove').fire('click');
    await new Promise(r => setTimeout(r, 0));
    assert.equal(env.hashes.at(-1), '/earn?c=groceries');
    assert.deepEqual(pressed(env.main), ['groceries']);
  } finally { env.done(); useMerchants(); }
});
