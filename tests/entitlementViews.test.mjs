// 权益目录两页复查补的回归（假 DOM + 真的 state.js，只在内存；资料库换成编的卡，日期固定）：
// 离开卡片页时记一笔 / 券的面板一起关；数据变了搜索框不被换掉（正在打的字、选字不打断）；资格按钮读屏念出是哪一项、哪张卡，fid 不重复；
// 不适用的只给「其实有」、不问登记；限时活动写到哪天；AU 上主卡专属的券写「主卡权益」；关掉的卡上还能用的券在福利页照样列；
// 「记录收到的券」存了以后焦点回到新的那一行；关联已有的、按期的券以后签发日空着
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import * as cardView from '../src/views/card.js';
import * as benefitsView from '../src/views/benefits.js';
import * as state from '../src/core/state.js';
import { useCatalog } from '../src/core/catalog.js';
import { normalizeCard, normalizeVoucher, normalizeUsage } from '../src/core/store.js';
import { openVouchers } from '../src/ui/voucherSheet.js';
import { setLang, t } from '../src/i18n.js';
import { L, classifiedPerk } from '../src/data/l.js';
import { Element, all, find, installDom } from './helpers/dom.mjs';

const DAY = '2026-12-23';
const T0 = 1_790_000_000_000;
const nm = (en, zh = en, tw = zh) => L(en, zh, tw);
const P = {
  id: 't-view', issuer: 'chase', name: 'Example View Card', short: 'View', network: 'visa', kind: 'personal', fee: 95, program: 'cash', face: ['#445566', '#223344'],
  earn: [{ rate: 1, cats: ['other'] }],
  benefits: [
    { key: 'credit', name: nm('Example credit', '示例额度'), value: 50, period: 'year' },
    { key: 'promo', name: nm('Example promo', '示例活动'), value: 10, period: 'month', who: 'promo', until: '2027-06-30', enroll: true, cond: nm('Promo', '活动') },
    { key: 'cohort', name: nm('Cohort credit', '批次额度'), value: 10, period: 'month', who: 'cohort', enroll: true, cond: nm('Cohort', '批次') },
    { key: 'night', name: nm('Anniversary night', '周年房券'), count: 1, voucher: true, period: 'cardYear', afterAnniv: true },
    { key: 'pass', name: nm('Primary pass', '主卡通行证'), count: 1, voucher: true, period: 'year', holder: 'primary' },
  ],
  goals: [{ key: 'spend', name: nm('Spend night', '消费房券'), kind: 'freeNight', period: 'year', steps: [1000], rewards: [nm('A night', '一晚')] }],
  perks: [classifiedPerk('travel', nm('Gold status', '金卡会籍'))],
  sources: [], verified: '', asOf: '2026-12',
};
useCatalog([P]);
after(() => useCatalog());

const card = (s, id, rec) => (s.data.cards[id] = normalizeCard({ createdAt: T0, updatedAt: T0, status: 'active', product: 't-view', openDate: '2024-06-01', ...rec }, id));
function world(s) {
  card(s, 'c_a', { ending: '1001' });
  card(s, 'c_b', { ending: '1002' });
  card(s, 'c_au', { ending: '1003', au: true });
  card(s, 'c_x', { ending: '1004', status: 'closed', closeDate: '2026-11-01' });
  s.data.vouchers.v_x = normalizeVoucher({ id: 'v_x', createdAt: T0, updatedAt: T0, card: 'c_x', benefit: 'night', issued: '2026-06-02', expires: '2027-03-12' }, 'v_x');
  for (const id of ['c_a', 'c_b']) s.data.usage['u_' + id] = normalizeUsage({ id: 'u_' + id, createdAt: T0, updatedAt: T0, card: id, benefit: 'cohort', date: '2025-05-02', amount: 10, note: '' }, 'u_' + id);
}
const cls = (el, c) => (el.className || el.attrs.class || '').split(' ').includes(c);
const byCls = (root, c) => find(root, el => cls(el, c));
const fid = (root, f) => root.querySelector(`[data-fid="${f}"]`);
const fids = (root, re) => all(root, el => re.test(String(el.dataset?.fid || ''))).map(el => el.dataset.fid);
const text = el => (el ? el.textContent : null);
const settle = async (n = 5) => { for (let i = 0; i < n; i++) await new Promise(r => setTimeout(r, 0)); };

function setup({ lang = 'zh-Hans', seed = world, local = { benefitsView: { filter: 'all' } } } = {}) {
  const dom = installDom({ navigator: { platform: 'MacIntel' } });
  setLang(lang);
  state.load({ storage: null });
  if (local) state.setLocal(local);
  state.mutate(s => seed(s));
  const env = { ...dom, sheets: [], toasts: [], opened: [], handle: null };
  env.ctx = {
    t, lang: () => lang, today: () => DAY, layout: () => 'phone',
    get state() { return state.getState(); }, get local() { return state.getLocal(); },
    setLocal: p => state.setLocal(p), mutate: (fn, o) => state.mutate(fn, o),
    toast: msg => env.toasts.push(msg), confirm: async () => true,
    navigate: () => {}, back: () => {}, backLabel: f => f, on: () => () => {}, onChange: () => () => {},
    sheet(content, opts = {}) {
      const el = new Element('dialog');
      const api = { el, opts, open: true, title: opts.title,
        close() { if (!api.open) return; api.open = false; env.sheets = env.sheets.filter(x => x !== api); if (opts.onClose) opts.onClose(); },
        tryClose() { if (!opts.beforeClose || opts.beforeClose() !== false) api.close(); }, setTitle(x) { api.title = x; } };
      const node = typeof content === 'function' ? content(api) : content;
      if (node) el.append(node);
      if (opts.foot) el.append(...opts.foot);
      env.sheets.push(api);
      return api;
    },
  };
  const off = state.subscribe(() => queueMicrotask(() => { if (env.handle && env.handle.onChange) env.handle.onChange(); }));
  // 假的记一笔面板：记下打开了哪一项，返回能关的 api（关掉时调 onClose）
  const fakeUsage = (ctx, id, key, opts = {}) => {
    const api = { open: true, close() { if (!api.open) return; api.open = false; opts.onClose && opts.onClose(); } };
    env.opened.push({ id, key, api });
    return api;
  };
  env.card = id => {
    if (env.handle && env.handle.cleanup) env.handle.cleanup();
    env.main = new Element('section');
    env.handle = cardView.render(env.main, { name: 'card', id, pane: 'main', selected: id }, env.ctx, { openUsage: fakeUsage });
    return env.main;
  };
  env.benefits = () => {
    if (env.handle && env.handle.cleanup) env.handle.cleanup();
    env.main = new Element('section');
    env.handle = benefitsView.render(env.main, { name: 'benefits', pane: 'main' }, env.ctx);
    return env.main;
  };
  env.done = () => { if (env.handle && env.handle.cleanup) env.handle.cleanup(); env.handle = null; off(); dom.restore(); setLang('zh-Hans'); };
  return env;
}

test('离开卡片页：从它打开的记一笔 / 券的面板一起关掉，关掉以后不抢焦点', async () => {
  const env = setup();
  try {
    const main = env.card('c_a');
    await fid(main, 'ben-credit').click();
    const opened = env.opened.at(-1);
    assert.deepEqual([opened.id, opened.key, opened.api.open], ['c_a', 'credit', true]);
    env.doc.activeElement = null;
    env.handle.cleanup();
    env.handle = null;
    assert.equal(opened.api.open, false, '离开这一页：面板关了');
    await settle();
    assert.equal(env.doc.activeElement, null, '页面不在了，不把焦点放回去');
  } finally { env.done(); }
});

test('数据变了：搜索框还是原来那一个（正在打的字、输入法选字不被打断），结果照新的数据重画；福利页、卡片页一样', async () => {
  const env = setup();
  try {
    let main = env.benefits();
    let search = fid(main, 'ent-search');
    search.focus(); search.value = '示例'; await search.fire('input');
    state.mutate(s => { s.data.cards.c_a = { ...s.data.cards.c_a, notes: '改一下', updatedAt: T0 + 1 }; });
    await settle();
    assert.equal(fid(env.main, 'ent-search'), search, '福利页：搜索框没被换掉');
    assert.equal(env.doc.activeElement, search);
    assert.ok(fid(env.main, 'ben-c_a-credit'), '结果照样在');
    main = env.card('c_a');
    search = fid(main, 'ent-search');
    search.focus(); search.value = '示例'; await search.fire('input');
    state.mutate(s => { s.data.cards.c_a = { ...s.data.cards.c_a, notes: '再改一下', updatedAt: T0 + 2 }; });
    await settle();
    assert.equal(fid(env.main, 'ent-search'), search, '卡片页：搜索框没被换掉');
    assert.equal(env.doc.activeElement, search);
  } finally { env.done(); }
});

test('资格按钮：读屏念出是哪一项、哪张卡；不适用的只给「其实有」、不问登记；以前的记录按钮每张卡一个 fid；限时活动写到哪天', async () => {
  const env = setup();
  try {
    let main = env.benefits();
    const yes = fid(main, 'ben-opt-c_a-cohort');
    assert.equal(yes.attrs['aria-label'], '我的卡有：批次额度 · View …1001');
    assert.equal(yes.attrs.type, 'button');
    assert.equal(fid(main, 'ben-c_a-cohort-setup'), null, '资格待确认：先不问登记');
    assert.deepEqual(fids(main, /^opt-uses-/).toSorted(), ['opt-uses-c_a-cohort', 'opt-uses-c_b-cohort']);
    assert.match(text(fid(main, 'ben-c_a-promo').parentNode), /到 2027年6月30日/, '限时活动还没确认就写到哪天');
    await fid(main, 'ben-optno-c_a-cohort').click();
    await settle();
    main = env.main;
    const row = fid(main, 'ben-c_a-cohort').parentNode;
    assert.equal(text(fid(main, 'ben-opt-c_a-cohort')), '其实有');
    assert.equal(fid(main, 'ben-optno-c_a-cohort'), null, '不再问一遍「没有」');
    assert.equal(fid(main, 'ben-c_a-cohort-setup'), null, '不适用的不问登记');
    assert.doesNotMatch(text(row), /尚未记录登记状态/);
  } finally { env.done(); }
});

test('AU 上主卡专属的券：写「主卡权益」、不能点；关掉的卡上还能用的券在福利页照样列，写明已关卡，打开的面板不被马上关掉', async () => {
  const env = setup();
  try {
    const main = env.benefits();
    const au = fid(main, 'ben-c_au-pass');
    assert.equal(au.tag, 'div');
    assert.match(text(au), new RegExp(t('ben.primaryOnly')));
    const closed = fid(main, 'ben-c_x-night');
    assert.ok(closed, '关掉的卡上的券照样列');
    assert.match(text(closed), new RegExp(t('ben.closedCard')));
    assert.match(text(closed), /可用 1 张/);
    await closed.click();
    const sh = env.sheets.at(-1);
    assert.ok(sh && sh.open, '打开券的面板');
    state.mutate(s => { s.data.cards.c_a = { ...s.data.cards.c_a, notes: '别处改了', updatedAt: T0 + 3 }; });
    await settle();
    assert.ok(sh.open, '卡打开时就是关的：数据一变不把面板关掉');
    state.mutate(s => { s.data.cards.c_x = { ...s.data.cards.c_x, deleted: true, deletedAt: T0 + 4, updatedAt: T0 + 4 }; });
    await settle();
    assert.equal(sh.open, false, '卡删了：关掉');
  } finally { env.done(); }
});

test('「记录收到的券」：新建一项、存了接着打开券的面板，关掉以后焦点回到新的那一行；关联已有的、按期的券以后签发日空着', async () => {
  const env = setup({ seed: s => { world(s); s.data.cards.c_a = normalizeCard({ ...s.data.cards.c_a, extra: [{ key: 'x_mine', name: '旧券', value: null, count: 1, period: 'year', note: '', voucher: true }] }, 'c_a'); } });
  try {
    const main = env.card('c_a');
    await fid(main, 'goal-spend-voucher').click();
    const sh = env.sheets.at(-1);
    fid(sh.el, 'ent-voucher-link').value = 'x_mine';
    await fid(sh.el, 'ent-voucher-save').click();
    await settle();
    const opened = env.opened.at(-1);
    assert.deepEqual([opened.id, opened.key], ['c_a', 'x_mine']);
    assert.equal(state.getState().data.cards.c_a.extra[0].goalRule, 'spend');
    env.doc.activeElement = null;
    opened.api.close();
    await settle();
    assert.equal(env.doc.activeElement, fid(env.main, 'ben-x_mine'), '焦点给新的那一行（消费达标那一行并进来了）');
    // 真的券面板：关联到消费达标的按期的券，签发日不替用户填今天
    const panel = openVouchers(env.ctx, 'c_a', 'x_mine');
    assert.ok(panel);
    assert.equal(fid(env.sheets.at(-1).el, 'vf-issued').value, '');
  } finally { env.done(); }
});

test('只重画结果时：开卡奖励那几行照现在的数据；关掉的卡上只有已删项目的券时，这张卡不算进福利页', async () => {
  const env = setup({ seed: s => {
    card(s, 'c_a', { ending: '1001', openDate: '2026-11-01', status: 'spending', sub: { offer: '示例奖励', spend: 3000, months: 3, spent: 500 } });
    card(s, 'c_y', { ending: '1005', status: 'closed', closeDate: '2026-11-01', name: 'Closed Store', product: '' });
    s.data.vouchers.v_y = normalizeVoucher({ id: 'v_y', createdAt: T0, updatedAt: T0, card: 'c_y', benefit: 'x_gone', issued: '2026-06-02', expires: '2027-03-12' }, 'v_y');
  } });
  try {
    const main = env.benefits();
    assert.match(text(fid(main, 'ben-bonus-c_a')), /还差 \$2,500/);
    state.mutate(s => { s.data.cards.c_a = normalizeCard({ ...s.data.cards.c_a, sub: { ...s.data.cards.c_a.sub, spent: 2900 }, updatedAt: T0 + 1 }, 'c_a'); });
    await settle();
    assert.match(text(fid(env.main, 'ben-bonus-c_a')), /还差 \$100/, '开卡奖励跟着新的数据');
    assert.deepEqual(fid(env.main, 'ent-card').children.map(o => o.value ?? o.attrs.value), ['all', 'c_a'], '关掉的卡上只有已删项目的券：不进卡的筛选');
  } finally { env.done(); }
});

test('按卡筛选到一张关掉的卡、那张卡的券用掉了：筛选回到全部卡片，不停在空结果上；英文读屏名字用半角冒号；记了「尚未激活」写「未登记／激活」', async () => {
  const env = setup();
  try {
    let main = env.benefits();
    const sel = fid(main, 'ent-card');
    sel.value = 'c_x'; await sel.fire('change');
    assert.ok(fid(env.main, 'ben-c_x-night'));
    state.mutate(s => { s.data.vouchers.v_x = { ...s.data.vouchers.v_x, used: '2026-12-20', updatedAt: T0 + 5 }; });
    await settle();
    main = env.main;
    assert.equal(fid(main, 'ent-card').value, 'all', '那张卡不在了：回到全部卡片');
    assert.ok(fid(main, 'ben-c_a-credit'), '别的卡照样列');
  } finally { env.done(); }
  const en = setup({ lang: 'en' });
  try {
    const main = en.benefits();
    assert.equal(fid(main, 'ben-opt-c_a-cohort').attrs['aria-label'], 'My card has it: Cohort credit · View …1001');
  } finally { en.done(); }
  const zh = setup({ seed: s => { world(s); s.data.cards.c_a = normalizeCard({ ...s.data.cards.c_a, opt: { cohort: true }, benefitSetup: { 'benefit:cohort': false } }, 'c_a'); } });
  try {
    const row = fid(zh.card('c_a'), 'ben-cohort').parentNode;
    assert.match(text(row), /未登记／激活/);
    assert.doesNotMatch(text(row), /尚未记录登记状态/);
  } finally { zh.done(); }
});

test('进度：消费达标关联的券，达标并记了到账、还没录入券的，在「等待到账」，不在「消费进度」', async () => {
  const env = setup({ local: { benefitsView: { filter: 'progress' } }, seed: s => {
    world(s);
    s.data.cards.c_a = normalizeCard({ ...s.data.cards.c_a,
      extra: [{ key: 'x_goal_spend', name: '消费房券', value: null, count: 1, period: 'once', note: '', voucher: true, goalRule: 'spend' }],
      goals: [{ key: 'gl_1', rule: 'spend', start: '2026-01-01', spent: 1200, got: 1 }] }, 'c_a');
  } });
  try {
    const main = env.benefits();
    const row = fid(main, 'ben-c_a-x_goal_spend');
    assert.ok(row, '还在进度里（这一张还没录入）');
    assert.ok(main.querySelector('#sec-ent-receipt').contains(row), '等待到账');
    assert.equal(main.querySelector('#sec-ent-earn')?.contains(row) ?? false, false);
  } finally { env.done(); }
});
