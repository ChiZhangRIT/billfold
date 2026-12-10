// 用哪张卡（views/earn.js）在假 DOM 里：推入的页面（返回回概览）、所有类别的按钮（aria-pressed）、打开时先看地址再看上次看的、
// 换类别（存进 earnCat、地址栏跟着换、只重画结果、焦点不丢、读屏念哪张最划算）、排名（并列的名次一样、第一名突出）、倍数和积分、条件和上限、
// 指定渠道、加成、Costco 只列 Visa 卡、没有在用的卡 / 卡都不在资料库里、数据变了只重画结果。
// 资料库换成编的（demoCatalog 再编几条攒点规则）；每点值多少写进设置里固定住，不跟着真实资料的默认值变。全是编的数据
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { blankState, normalizeRecord } from '../src/core/store.js';
import { useCatalog, program, text as pick, CATEGORIES } from '../src/core/catalog.js';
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
  const env = { ...dom, locals: [], hashes: [], navs: [], backs: [] };
  const ctx = env.ctx = {
    t, lang: () => lang, today: () => '2026-12-03', state, local: { earnCat: 'dining', ...local },
    setLocal: (p) => { env.locals.push(p); Object.assign(ctx.local, p); },
    replaceHash: (p) => env.hashes.push(p), navigate: (p) => env.navs.push(p), back: (p) => env.backs.push(p), backLabel: (f) => f,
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
    const group = byCls(env.main, 'earn-cats');
    assert.deepEqual([group.attrs.role, group.attrs['aria-label']], ['group', '消费类别']);
    assert.deepEqual(chips(env.main).map(b => b.dataset.cat), CATEGORIES.map(c => c.key));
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
    assert.deepEqual(allCls(byCls(env.main, 'earn-results'), 'group-foot').map(text), ['1 张卡没有攒点的资料，没参与比较（资料库里没有的卡可以在卡片页自己写怎么攒点）。']);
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
    const status = find(env.main, el => el.attrs.role === 'status');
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
      ['美国的 Costco 只收 Visa 信用卡，这里只列 Visa 卡。', '1 张卡没有攒点的资料，没参与比较（资料库里没有的卡可以在卡片页自己写怎么攒点）。']);
  } finally { env.done(); }
  const amexOnly = blankState();
  amexOnly.data.cards.c_a = normalizeRecord('cards', { id: 'c_a', product: 'amex-marriott-brilliant', updatedAt: 1 });
  env = setup({ state: amexOnly, query: { c: 'costcoGas' } });
  try {
    assert.equal(allCls(env.main, 'earn-row').length, 0);
    assert.equal(text(byCls(env.main, 'earn-empty')), '美国的 Costco 只收 Visa 信用卡，你在用的卡里没有 Visa。');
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
    assert.equal(text(find(env.main, el => el.attrs.role === 'status')), '加油：没有能比较的卡');
  } finally { env.done(); }
  s.data.cards.c_mine = normalizeRecord('cards', { id: 'c_mine', name: 'Hand-made Card', updatedAt: 2 });
  env = setup({ state: s });
  try {
    assert.equal(text(byCls(env.main, 'earn-empty')), '你在用的卡都没有攒点的资料可比（资料库里没有的卡可以在卡片页自己写怎么攒点）。');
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

test('排名以外的几句（复查补的）：上限写多少、哪种期（账单年度不简写）、几类合计；起止待确认 / 没记花费时说按没超过算；记了这一期的起止和花费写还剩多少；资料库那句上限的原话不在排名里重复', () => {
  useCatalog(demoCatalog.map(p => (EARN[p.id] ? { ...p, earn: p.id === 'chase-hyatt'
    ? [{ rate: 6, cats: ['marriott'] }, { key: 'everyday3', rate: 3, cats: ['groceries', 'gas', 'dining'], limit: { usd: 6000, per: 'statementYear' }, cap: L('Up to $6,000, then 2x; the first statement year runs from…', '合计前 $6,000，超过的 2x；首年从……', '合計前 $6,000，超過的 2x；首年從……') }, { rate: 2, cats: ['other'] }]
    : p.id === 'amex-blue-cash-everyday' ? [{ key: 'groc3', rate: 3, cats: ['groceries'], limit: { usd: 6000, per: 'year' }, cap: L('Up to $6,000 a year, then 1%', '每年 $6,000 以内，超过的 1%', '每年 $6,000 以內，超過的 1%') }, { rate: 1, cats: ['other'] }]
    : EARN[p.id] } : p)));
  const s = wallet();
  try {
    let env = setup({ state: s, query: { c: 'groceries' } });
    const boundless = () => allCls(env.main, 'earn-row').find(li => text(byCls(li, 'rec-title')) === 'World of Hyatt');
    try {
      assert.deepEqual(allCls(boundless(), 'earn-more').map(text), ['上限 $6,000（每个账单年度，和别的类别合计），超过后 2x：这一期起止待确认，按没超过算'], '超过以后按下一条（2x）：从结构化的规则算出来的');
      assert.equal(text(byCls(boundless(), 'earn-note')), '上限 $6,000（每个账单年度，和别的类别合计），超过后 2x：这一期起止待确认，按没超过算', '原话不重复：只有结构化的那一行');
      const bce = allCls(env.main, 'earn-row').find(li => text(byCls(li, 'rec-title')) === 'Blue Cash Everyday');
      assert.deepEqual(allCls(bce, 'earn-more').map(text), ['上限 $6,000（每个自然年），超过后 1%：这一期花了多少没记，按没超过算'], '只有一类：不说合计');
    } finally { env.done(); }
    for (const [lang, want] of [['zh-Hant-TW', '上限 $6,000（每個帳單年度，和其他類別合計），超過後 2x：本期起訖待確認，按沒超過計算'],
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

test('最下面说比较范围：只按消费类别比，上面没单独列出的商家的专属倍数、限时活动没算进来，排第一不保证最划算（不写具体商家的倍数）；三种语言', () => {
  for (const [lang, want] of [['zh-Hans', '只按消费类别比较：商家算哪一类以发卡行认定为准；上面没单独列出的商家的专属倍数、限时活动没算进来，排第一不代表一定最划算。'],
    ['zh-Hant-TW', '只按消費類別比較：商家算哪一類以發卡機構認定為準；上面沒單獨列出的商家的專屬倍數、限時活動沒算進來，排第一不代表一定最划算。'],
    ['en', 'Compared by category only: the issuer decides which category a merchant counts as, and rates for merchants not listed above and limited-time offers aren’t included, so the top card isn’t guaranteed to be the best.']]) {
    const env = setup({ lang });
    try {
      const scope = byCls(env.main, 'earn-scope');
      assert.equal(text(scope), want, lang);
      assert.ok(!/\d+(\.\d+)?(x|%)/.test(text(scope)), '不写倍数');
      const kids = env.main.querySelector('.page').children;
      assert.ok(kids.indexOf(scope) > kids.indexOf(byCls(env.main, 'earn-results')) && kids.indexOf(scope) < kids.indexOf(byCls(env.main, 'earn-foot')), '在结果下面、估值那句上面');
    } finally { env.done(); }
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
      assert.deepEqual(allCls(qs, 'earn-more').map(text), ['上限 $50,000（每个自然年，和别的类别合计）：这一期花了多少没记，按没超过算']);
      assert.ok(!/超过后/.test(text(qs)), '不从说明文字里拆数');
    } finally { env.done(); }
  } finally { useCatalog(demoCatalog.map(p => (EARN[p.id] ? { ...p, earn: EARN[p.id] } : p))); }
});
