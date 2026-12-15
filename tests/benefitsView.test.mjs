// 福利页（views/benefits.js，假 DOM + 真的 state.js，只用内存）：按重置日分组和顺序（组名、随时可用的放最后、在等 4 年的「哪天起可再次使用」）、
// 每一行（福利名、卡 · 多久重置、还剩多少 / 已用完 / 已用过、进度条和读屏的字）、「没用完 / 全部」（存在本机设置）、上面那句还剩多少、
// 空的时候（没有在用的卡、卡都没有要追踪的福利、「没用完」里都用完了）、点一行打开记一笔的面板并跟着变、关掉以后焦点回到那一行、同名的卡加尾号、
// 关掉的 / 删掉的卡和算不出来的福利不列、English / 繁體。资料库换成编的几张卡（useCatalog），卡、日期、金额全是编的；今天固定是 2026-12-03
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import * as view from '../src/views/benefits.js';
import * as state from '../src/core/state.js';
import { useCatalog } from '../src/core/catalog.js';
import { normalizeCard, normalizeUsage } from '../src/core/store.js';
import { addUse } from '../src/core/benefits.js';
import { diffDays } from '../src/core/days.js';
import { setLang, t } from '../src/i18n.js';
import { L } from '../src/data/l.js';
import { Element, all, find, installDom } from './helpers/dom.mjs';

const DAY = '2026-12-03';
const T0 = 1_790_000_000_000;
const nm = (en, zh, tw = zh) => L(en, zh, tw);
const P = (id, short, fee, benefits) => ({
  id, issuer: 'amex', name: short + ' Card', short, network: 'amex', kind: 'personal', fee, program: 'mr', face: ['#445566', '#223344'],
  earn: [{ rate: 1, cats: ['other'] }], benefits, perks: [], sources: [], verified: '', asOf: '2026-06',
});
const TEST_PRODUCTS = [
  P('t-travel', 'Travel', 695, [
    { key: 'ride', name: nm('Ride credit', '打车额度', '叫車額度'), value: 15, values: { '12': 35 }, period: 'month' },
    { key: 'air', name: nm('Flight credit', '机票额度', '機票額度'), value: 50, period: 'quarter' },
    { key: 'resort', name: nm('Resort credit', '度假村额度', '度假村額度'), value: 200, period: 'half' },
    { key: 'clear', name: nm('CLEAR credit', 'CLEAR 额度', 'CLEAR 額度'), value: 209, period: 'year' },
    { key: 'fnr', name: nm('Free night', '免费房晚', '免費住宿券'), count: 1, period: 'cardYear', worth: 400 },
    { key: 'ge', name: nm('Global Entry credit', 'Global Entry 额度', 'Global Entry 額度'), value: 120, period: '4y' },
    { key: 'promo', name: nm('Welcome promo', '新户礼', '新戶禮'), value: 100, period: 'once', until: '2027-06-30' },
    { key: 'gone', name: nm('Old credit', '没了的额度', '沒了的額度'), value: 10, period: 'month', until: '2026-06-30' },
  ]),
  P('t-hotel', 'Hotel', 95, [{ key: 'night', name: nm('Free night', '免费房晚', '免費住宿券'), count: 1, period: 'cardYear' }]),
  P('t-plain', 'Plain', 0, []),
];
useCatalog(TEST_PRODUCTS);
after(() => useCatalog());

const card = (s, id, rec) => (s.data.cards[id] = normalizeCard({ createdAt: T0, updatedAt: T0, status: 'active', ...rec }, id));
const use = (s, id, cardId, benefit, date, amount, note = '') => (s.data.usage[id] = normalizeUsage({ id, createdAt: T0, updatedAt: T0, card: cardId, benefit, date, amount, note }, id));
/**
 * c_travel（2024-07-14 开：机票额度这一期记了 $32.40，度假村用完了，Global Entry 2026-02-20 用过）、c_store（资料库里没有：生日券 $10 每年、免运费券 2 张每季度）；
 * 不列的：c_hotel（没填开卡日期，按卡年的算不出来）、c_closed（关了）、c_gone（删了）、c_plain（资料库里这张卡没有福利）
 */
function world(s) {
  card(s, 'c_travel', { product: 't-travel', ending: '1008', openDate: '2024-07-14' });
  card(s, 'c_store', { name: 'Maple Store Card', issuer: 'Synchrony', ending: '7788', openDate: '2026-06-12', fee: 0, extra: [
    { key: 'x_bday', name: '生日券', value: 10, count: null, period: 'year', note: '' },
    { key: 'x_ship', name: '免运费券', value: null, count: 2, period: 'quarter', note: '' },
  ] });
  card(s, 'c_hotel', { product: 't-hotel', status: 'spending' });
  card(s, 'c_closed', { product: 't-travel', status: 'closed', openDate: '2020-01-05', closeDate: '2024-11-08' });
  card(s, 'c_gone', { product: 't-travel', openDate: '2023-01-01', deleted: true, deletedAt: T0 });
  card(s, 'c_plain', { product: 't-plain', openDate: '2025-02-01' });
  use(s, 'u_air1', 'c_travel', 'air', '2026-10-12', 32.4, '机票改签费');
  use(s, 'u_res', 'c_travel', 'resort', '2026-08-15', 200);
  use(s, 'u_ge', 'c_travel', 'ge', '2026-02-20', 120);
  use(s, 'u_closed', 'c_closed', 'air', '2026-11-01', 10);
}

const cls = (el, c) => (el.className || el.attrs.class || '').split(' ').includes(c);
const byCls = (root, c) => find(root, el => cls(el, c));
const allCls = (root, c) => all(root, el => cls(el, c));
const fid = (root, f) => root.querySelector(`[data-fid="${f}"]`);
const settle = async (n = 5) => { for (let i = 0; i < n; i++) await new Promise(r => setTimeout(r, 0)); };
const S = () => state.getState();

/** 假 ctx（照 app.js）：数据变了先同步发 'change'，再在微任务里调页面的 onChange；面板记下内容，不开真的 <dialog> */
function setup({ lang = 'zh-Hans', seed = world, local = null } = {}) {
  const dom = installDom();
  setLang(lang);
  state.load({ storage: null });
  if (local) state.setLocal(local);
  state.mutate(s => seed(s));
  const env = { ...dom, toasts: [], navs: [], sheets: [], confirms: [], answer: true, handle: null };
  const bus = new Map();
  const on = (ev, fn) => { if (!bus.has(ev)) bus.set(ev, new Set()); bus.get(ev).add(fn); return () => bus.get(ev).delete(fn); };
  const unsub = state.subscribe((s, info) => {
    if (info.undoLabel) env.toasts.push({ msg: info.undoLabel, undo: true });
    for (const fn of [...(bus.get('change') || [])]) fn(info);
    queueMicrotask(() => { if (env.handle && env.handle.onChange) env.handle.onChange(info); });
  });
  env.ctx = {
    t, lang: () => lang, today: () => DAY, layout: () => 'phone',
    get state() { return S(); }, get local() { return state.getLocal(); },
    setLocal: p => state.setLocal(p),
    mutate: (fn, o) => state.mutate(fn, o),
    toast: (msg, o = {}) => env.toasts.push({ msg, ...o }),
    confirm: async (o) => { env.confirms.push(o); return env.answer; },
    navigate: (p) => env.navs.push(p),
    on, onChange: fn => on('change', fn),
    sheet(content, opts = {}) {
      const el = new Element('dialog');
      const api = { el, body: el, opts, open: true, title: opts.title,
        close() { if (!api.open) return; api.open = false; env.sheets = env.sheets.filter(x => x !== api); if (opts.onClose) opts.onClose(); },
        tryClose() { if (!opts.beforeClose || opts.beforeClose() !== false) api.close(); },
        setTitle(x) { api.title = x; } };
      const node = typeof content === 'function' ? content(api) : content;
      if (node) el.append(node);
      if (opts.foot) el.append(...opts.foot);
      env.sheets.push(api);
      return api;
    },
  };
  env.mount = () => {
    env.main = new Element('section');
    const ret = view.render(env.main, { name: 'benefits', pane: 'main' }, env.ctx);
    env.handle = ret && typeof ret === 'object' ? ret : null;
    return env.main;
  };
  env.sheet = () => env.sheets.at(-1);
  env.done = () => { env.handle = null; unsub(); dom.restore(); setLang('zh-Hans'); };
  return env;
}
/** 页面上的组：[组名, [[福利名, 卡 · 多久重置, 右边的字], …]] */
const groups = (main) => allCls(main, 'ben-sec').map(sec => [byCls(sec, 'group-h').textContent,
  allCls(sec, 'ben-row').map(r => [byCls(r, 'rec-title').textContent, byCls(r, 'rec-sub').textContent, byCls(r, 'rec-val').textContent])]);
const lead = (main) => byCls(main, 'ben-lead')?.textContent ?? null;
const segOn = (main) => allCls(byCls(main, 'ben-seg'), 'on').map(b => b.textContent);

test('全部：按重置日分组（早的在前），组里按卡名、同一张卡照资料库的顺序（自己加的在后）；在等 4 年的组写「哪天起可再次使用」，到期就没有了的写「哪天结束」', () => {
  const env = setup({ local: { benefitsView: { filter: 'all' } } });
  try {
    const main = env.mount();
    assert.ok(cls(main.children[0], 'top-bar'), '第一个是吸顶的栏');
    assert.equal(byCls(main, 'top-bar').querySelector('button'), null, '这一页的栏是空的');
    assert.equal(main.querySelector('h1').textContent, '福利');
    const n4y = diffDays(DAY, '2030-02-20');
    assert.deepEqual(groups(main), [
      ['2027年1月1日重置 · 还有 29 天', [
        ['生日券', 'Maple Store Card · 每年', '剩 $10'],
        ['免运费券', 'Maple Store Card · 每季度', '剩 2 张'],
        ['打车额度', 'Travel · 每月', '剩 $35'],
        ['机票额度', 'Travel · 每季度', '剩 $17.60'],
        ['度假村额度', 'Travel · 每半年', '已用完'],
        ['CLEAR 额度', 'Travel · 每年', '剩 $209'],
      ]],
      // 有截止日的一次性福利：按截止那天排、组名写哪天结束（不是「随时可用」，也不说「重置」）
      ['2027年6月30日结束 · 还有 210 天', [['新户礼', 'Travel · 一次性', '剩 $100']]],
      ['2027年7月14日重置 · 还有 223 天', [['免费房晚', 'Travel · 每个卡年', '剩 1 张']]],
      [`2030年2月20日起可再次使用 · 还有 ${n4y} 天`, [['Global Entry 额度', 'Travel · 每 4 年一次', '已用过']]],
    ]);
    // 每一行：整行是按钮（带 data-fid），小卡面是装饰，读屏念的已用多少，进度条有名字
    const air = fid(main, 'ben-c_travel-air');
    assert.equal(air.tag, 'button');
    assert.equal(air.attrs.type, 'button');
    assert.equal(byCls(air, 'cface').attrs['aria-hidden'], 'true');
    assert.equal(byCls(air, 'sr-only').textContent, '已用 $32.40，共 $50');
    assert.equal(byCls(air, 'ben-used').textContent, '$32.40 / $50', '看的是短写法');
    assert.equal(byCls(air, 'ben-used').attrs['aria-hidden'], 'true', '读屏念上面那整句');
    assert.equal(byCls(fid(main, 'ben-c_store-x_ship'), 'ben-used').textContent, '0 / 2 张');
    const bar = find(air, x => x.attrs.role === 'progressbar');
    assert.equal(bar.attrs['aria-label'], 'Travel 机票额度：已用 $32.40，共 $50');
    assert.deepEqual([bar.attrs['aria-valuenow'], bar.attrs['aria-valuemax']], ['32.4', '50']);
    assert.ok(cls(byCls(fid(main, 'ben-c_travel-resort'), 'rec-val'), 'ben-done'), '用完了右边的字淡一点');
    assert.ok(cls(find(fid(main, 'ben-c_travel-resort'), x => x.attrs.role === 'progressbar'), 'meter-ok'));
    assert.ok(cls(byCls(fid(main, 'ben-c_travel-ge'), 'rec-val'), 'ben-done'));
    assert.equal(byCls(fid(main, 'ben-c_store-x_ship'), 'sr-only').textContent, '已用 0 张，共 2 张');
    // 每组的列表有名字（读屏）
    assert.equal(byCls(allCls(main, 'ben-sec')[0], 'ben-list').attrs['aria-label'], '2027年1月1日重置 · 还有 29 天');
  } finally { env.done(); }
});

test('上面一句：这一期还剩多少钱、几项没用完（按张数的只算项数，在等 4 年的不算）；只剩按张数的、都用完了换一句', () => {
  let env = setup();
  try {
    assert.equal(lead(env.mount()), '这一期还剩 $371.60，7 项没用完');
  } finally { env.done(); }
  env = setup({ seed: s => {
    card(s, 'c_store', { name: 'Maple Store Card', openDate: '2026-06-12', extra: [{ key: 'x_ship', name: '免运费券', value: null, count: 2, period: 'quarter', note: '' }, { key: 'x_bday', name: '生日券', value: 10, count: null, period: 'year', note: '' }] });
    use(s, 'u1', 'c_store', 'x_bday', '2026-07-03', 10);
  } });
  try {
    assert.equal(lead(env.mount()), '这一期还有 1 项没用完');
    state.mutate(s => addUse(s, { card: 'c_store', benefit: 'x_ship', date: DAY, amount: 2 }, T0 + 5000));
    assert.equal(lead(env.mount()), '这一期的福利都用完了');
  } finally { env.done(); }
});

test('「没用完 / 全部」：默认没用完（只列还有剩的：用完的、在等 4 年的不列），点了存进本机设置、焦点留在点的那一个；再打开照存的来', async () => {
  const env = setup();
  try {
    let main = env.mount();
    const seg = byCls(main, 'ben-seg');
    assert.deepEqual([seg.attrs.role, seg.attrs['aria-label']], ['group', '显示哪些福利']);
    assert.deepEqual(segOn(main), ['没用完']);
    assert.deepEqual(allCls(seg, 'on').map(b => b.attrs['aria-pressed']), ['true']);
    assert.deepEqual(groups(main).map(([g, rows]) => [g, rows.map(r => r[0])]), [
      ['2027年1月1日重置 · 还有 29 天', ['生日券', '免运费券', '打车额度', '机票额度', 'CLEAR 额度']],
      ['2027年6月30日结束 · 还有 210 天', ['新户礼']],
      ['2027年7月14日重置 · 还有 223 天', ['免费房晚']],
    ]);
    await fid(main, 'ben-f-all').click();
    assert.deepEqual(state.getLocal().benefitsView, { filter: 'all' });
    assert.deepEqual(segOn(env.main), ['全部']);
    assert.equal(env.doc.activeElement, fid(env.main, 'ben-f-all'), '重画以后焦点还在「全部」上');
    assert.equal(groups(env.main).flatMap(g => g[1]).length, 9);
    main = env.mount();
    assert.deepEqual(segOn(main), ['全部'], '再打开还是全部');
    await fid(main, 'ben-f-left').click();
    assert.deepEqual(state.getLocal().benefitsView, { filter: 'left' });
    assert.equal(groups(env.main).flatMap(g => g[1]).length, 7);
  } finally { env.done(); }
});

test('空的时候：没有在用的卡 / 在用的卡都没有要追踪的福利：一句话 + 「添加信用卡」（去 #/c/new）；没有上面那句和「没用完 / 全部」', async () => {
  let env = setup({ seed: s => { card(s, 'c_closed', { product: 't-travel', status: 'closed', openDate: '2020-01-05' }); } });
  try {
    const main = env.mount();
    assert.ok(cls(main.children[0], 'top-bar'));
    const empty = byCls(main, 'ben-empty');
    assert.equal(byCls(empty, 'ben-empty-t').textContent, '还没有在用的信用卡');
    assert.equal(byCls(empty, 'small').textContent, t('ben.emptyHint'));
    const add = fid(main, 'ben-add');
    assert.deepEqual([add.tag, add.attrs.href, add.textContent], ['a', '#/c/new', '添加信用卡']);
    await add.click();
    assert.deepEqual(env.navs, ['/c/new']);
    assert.equal(lead(main), null);
    assert.ok(!byCls(main, 'ben-seg'));
  } finally { env.done(); }
  env = setup({ seed: s => {
    card(s, 'c_plain', { product: 't-plain', openDate: '2025-02-01' });
    card(s, 'c_hotel', { product: 't-hotel' });
    card(s, 'c_hid', { product: 't-hotel', openDate: '2025-03-01', hidden: ['night'] });
  } });
  try {
    const main = env.mount();
    assert.ok(!byCls(main, 'ben-empty-t'), '缺日期的福利保留，不能宣称没有福利');
    assert.ok(fid(main, 'ben-c_hotel-night'));
    assert.match(fid(main, 'ben-c_hotel-night').textContent, /填写开卡日期/);
    assert.ok(!fid(main, 'ben-c_hid-night'), '用户主动隐藏的仍可在卡片页管理');
  } finally { env.done(); }
});

test('「没用完」里一项也没有：说一句用完的在「全部」里，「看全部」切过去', async () => {
  const env = setup({ seed: s => {
    card(s, 'c_store', { name: 'Maple Store Card', openDate: '2026-06-12', extra: [{ key: 'x_bday', name: '生日券', value: 10, count: null, period: 'year', note: '' }] });
    use(s, 'u1', 'c_store', 'x_bday', '2026-07-03', 10);
  } });
  try {
    const main = env.mount();
    assert.equal(lead(main), '这一期的福利都用完了');
    assert.deepEqual(groups(main), []);
    assert.equal(byCls(byCls(main, 'ben-allused'), 'small').textContent, '已用完的在「全部」里。');
    await fid(main, 'ben-showall').click();
    assert.deepEqual(state.getLocal().benefitsView, { filter: 'all' });
    assert.deepEqual(groups(env.main), [['2027年1月1日重置 · 还有 29 天', [['生日券', 'Maple Store Card · 每年', '已用完']]]]);
    assert.equal(env.doc.activeElement, fid(env.main, 'ben-f-all'));
  } finally { env.done(); }
});

test('点一行打开记一笔的面板；记了以后这一页就地跟着变（onChange，不整页卸载），面板关了焦点回到那一行', async () => {
  const env = setup();
  try {
    const main = env.mount();
    assert.equal(typeof env.handle.onChange, 'function');
    await fid(main, 'ben-c_travel-air').click();
    assert.equal(env.sheets.length, 1);
    assert.equal(env.sheet().title, '机票额度');
    const s = env.sheet();
    await fid(s.el, 'us-all').click();
    await settle();
    assert.equal(env.sheets.length, 1, '记完面板还开着');
    assert.equal(env.main, main, '同一个容器，就地重画');
    assert.equal(fid(main, 'ben-c_travel-air'), null, '用完了：「没用完」里不再列');
    assert.equal(lead(main), '这一期还剩 $354，6 项没用完');
    s.close();
    await settle();
    // 那一行已经不在「没用完」里了：焦点没地方回，不出错；切到全部再开再关
    await fid(main, 'ben-f-all').click();
    await fid(env.main, 'ben-c_travel-ride').click();
    env.sheet().close();
    await settle();
    assert.equal(env.doc.activeElement, fid(env.main, 'ben-c_travel-ride'), '焦点回到点开它的那一行');
  } finally { env.done(); }
});

test('数据变了（同步来的、撤销）：就地重画，焦点在一行上时放回同一个 data-fid', async () => {
  const env = setup({ local: { benefitsView: { filter: 'all' } } });
  try {
    const main = env.mount();
    fid(main, 'ben-c_travel-clear').focus();
    state.mutate(s => addUse(s, { card: 'c_travel', benefit: 'clear', date: '2026-11-11', amount: 9 }, T0 + 6000));
    await settle();
    assert.equal(byCls(fid(main, 'ben-c_travel-clear'), 'rec-val').textContent, '剩 $200');
    assert.equal(env.doc.activeElement, fid(main, 'ben-c_travel-clear'));
  } finally { env.done(); }
});

test('同名的卡（同一种卡开了两张）：卡名后面加尾号；AU 完整列出并标明身份，但不重复加入账户额度汇总', () => {
  const env = setup({ seed: s => {
    card(s, 'c_a', { product: 't-travel', ending: '1008', openDate: '2024-07-14' });
    card(s, 'c_b', { product: 't-travel', ending: '2002', openDate: '2025-07-14' });
    card(s, 'c_c', { product: 't-hotel', ending: '3003', openDate: '2025-01-01' });
  } });
  try {
    const main = env.mount();
    const subs = allCls(main, 'ben-row').map(r => byCls(r, 'rec-sub').textContent);
    assert.ok(subs.includes('Travel …1008 · 每月'));
    assert.ok(subs.includes('Travel …2002 · 每月'));
    assert.ok(subs.includes('Hotel · 每个卡年'), '只有一张的不加');
    assert.equal(find(fid(main, 'ben-c_b-air'), x => x.attrs.role === 'progressbar').attrs['aria-label'], 'Travel …2002 机票额度：已用 $0，共 $50');
  } finally { env.done(); }
  const au = setup({ seed: s => {
    card(s, 'c_a', { product: 't-travel', ending: '1008', openDate: '2024-07-14' });
    card(s, 'c_b', { product: 't-travel', ending: '2002', openDate: '2025-07-14', au: true });
  } });
  try {
    const main = au.mount();
    const subs = allCls(main, 'ben-row').map(r => byCls(r, 'rec-sub').textContent);
    assert.ok(subs.some(x => x.includes('2002')), 'AU 副卡也列出');
    assert.ok(subs.some(x => x.startsWith('Travel …1008 · ')), '同名主卡和 AU 用尾号区分');
    assert.match(fid(main, 'ben-c_b-ride').textContent, /AU/);
    assert.equal(lead(main), '这一期还剩 $714，7 项没用完', '仅主卡额度汇总，AU 不再额外加一份');
  } finally { au.done(); }
});

test('完整福利页：缺周年日和首年房券、按次福利、待确认优惠及用户自己的开卡奖励都有入口；确认互斥资格后就地更新', async () => {
  const example = P('t-offers', 'Example Offers', 75, [
    { key: 'night', name: nm('Example night', '示例房券'), count: 1, voucher: true, period: 'cardYear', afterAnniv: true },
    { key: 'booking', name: nm('Example booking', '示例预订'), value: 60, period: 'perUse' },
    { key: 'older', name: nm('Earlier activation', '早期激活'), value: 7, period: 'quarter', who: 'cohort', cond: nm('Earlier activation only', '仅限早期激活'), optGroup: 'exampleActivation' },
    { key: 'newer', name: nm('Later activation', '后期激活'), value: 7, period: 'month', who: 'cohort', cond: nm('Later activation only', '仅限后期激活'), optGroup: 'exampleActivation' },
  ]);
  useCatalog([...TEST_PRODUCTS, example]);
  const env = setup({ local: { benefitsView: { filter: 'all' } }, seed: s => {
    card(s, 'c_example', { product: 't-offers', sub: { offer: '示例奖励', spend: 800, spent: 250, months: 4, paid: 'no', met: 'no' } });
    card(s, 'c_first', { product: 't-offers', openDate: '2026-11-01' });
    card(s, 'c_plain', { product: 't-plain' });
  } });
  try {
    const main = env.mount();
    assert.match(fid(main, 'ben-c_example-night').textContent, /填写开卡日期/);
    assert.match(fid(main, 'ben-c_first-night').textContent, /续卡后才发放/);
    assert.match(fid(main, 'ben-c_example-booking').textContent, /每笔最多 \$60/);
    assert.ok(!find(fid(main, 'ben-c_example-booking'), e => e.attrs.role === 'progressbar'), '按次不是年度额度，不能伪造还剩和进度');
    assert.match(fid(main, 'ben-c_example-newer').textContent, /适用资格待确认/);
    assert.match(fid(main, 'ben-bonus-c_example').textContent, /示例奖励/);
    assert.match(fid(main, 'ben-bonus-c_example').textContent, /还差 \$550/);
    assert.match(main.textContent, /当前资料没有可追踪项目/);
    await fid(main, 'ben-opt-c_example-newer').click();
    await settle();
    assert.equal(S().data.cards.c_example.opt.newer, true);
    assert.equal(S().data.cards.c_example.opt.older, false);
    assert.match(fid(main, 'ben-c_example-newer').textContent, /剩 \$7/);
    assert.match(fid(main, 'ben-c_example-older').textContent, /已标记不适用/);
    assert.equal(env.doc.activeElement, fid(main, 'ben-c_example-newer'));
    await fid(main, 'ben-bonus-c_example').click();
    assert.ok(env.navs.includes('/c/c_example'));
  } finally { env.done(); useCatalog(TEST_PRODUCTS); }
});

test('只有 AU 卡也显示福利，不显示「都用完」；主卡专属的额度只作说明，不认作 AU 的独立剩余额度', () => {
  const example = P('t-au-offer', 'Example AU', 75, [{ key: 'credit', name: nm('Example primary credit', '示例主卡额度'), value: 17, period: 'month', holder: 'primary' }]);
  useCatalog([...TEST_PRODUCTS, example]);
  const env = setup({ seed: s => card(s, 'c_au', { product: 't-au-offer', au: true }) });
  try {
    const main = env.mount();
    assert.match(fid(main, 'ben-c_au-credit').textContent, /主卡权益：只有主卡持卡人能用/);
    assert.notEqual(fid(main, 'ben-c_au-credit').tag, 'button', '只是说明：点了不打开记一笔（AU 自己没有这份额度）');
    assert.doesNotMatch(fid(main, 'ben-c_au-credit').textContent, /剩 \$17/);
    assert.doesNotMatch(lead(main), /都用完/);
  } finally { env.done(); useCatalog(TEST_PRODUCTS); }
});

test('English 和繁體：组名、上面那句、「没用完 / 全部」、行里的字', () => {
  let env = setup({ lang: 'en', local: { benefitsView: { filter: 'all' } } });
  try {
    const main = env.mount();
    assert.equal(main.querySelector('h1').textContent, 'Benefits');
    assert.equal(lead(main), '$371.60 left this period across 7 benefits');
    assert.deepEqual(allCls(byCls(main, 'ben-seg'), 'on').map(b => b.textContent), ['All']);
    const g = groups(main);
    assert.equal(g[0][0], 'Resets Jan 1, 2027 · in 29 days');
    assert.deepEqual(g[0][1][1], ['免运费券', 'Maple Store Card · Quarterly', '2 left']);
    assert.deepEqual(g[0][1][3], ['Flight credit', 'Travel · Quarterly', '$17.60 left']);
    assert.deepEqual(g[0][1][4], ['Resort credit', 'Travel · Twice a year', 'Used up']);
    assert.equal(g[1][0], 'Ends Jun 30, 2027 · in 210 days');
    assert.equal(g[3][0].startsWith('Available again Feb 20, 2030 · '), true);
  } finally { env.done(); }
  env = setup({ lang: 'zh-Hant-TW' });
  try {
    const main = env.mount();
    assert.equal(lead(main), '本期還剩 $371.60，7 項沒用完');
    assert.deepEqual(allCls(byCls(main, 'ben-seg'), 'on').map(b => b.textContent), ['還沒用完']);
    assert.deepEqual(groups(main)[0][1][3], ['機票額度', 'Travel · 每季', '剩 $17.60']);
    assert.equal(groups(main)[0][0], '2027年1月1日重置 · 還有 29 天');
  } finally { env.done(); }
});

test('福利页（复查补的）：「没用完」下点「没有」以后焦点给相邻那一行；上面那句按实际列出来的说，「未计入」和券数分成两句；只有 AU 的行写身份；福利都隐藏了的说「已隐藏」；各卡其他权益重画后照旧展开', async () => {
  const cohort = P('t-cohort', 'Cohort', 0, [
    { key: 'older', name: nm('Older benefit', '老批次福利'), value: 20, period: 'month', who: 'cohort', cond: nm('Some cardholders only.', '只有部分持卡人。') },
    { key: 'newer', name: nm('Newer benefit', '新批次福利'), value: 30, period: 'month', who: 'cohort', cond: nm('Some cardholders only.', '只有部分持卡人。') },
  ]);
  const hotel = P('t-hotel2', 'Hotel2', 95, [{ key: 'night', name: nm('Free night', '免费房晚'), count: 1, period: 'cardYear', voucher: true }]);
  useCatalog([...TEST_PRODUCTS, cohort, hotel]);
  const env = setup({ seed: s => {
    card(s, 'c_co', { product: 't-cohort', openDate: '2025-01-01', ending: '1201' });
    card(s, 'c_hid', { product: 't-travel', openDate: '2025-01-01', ending: '1202', hidden: ['ride', 'air', 'resort', 'clear', 'fnr', 'ge', 'promo', 'gone'] });
    card(s, 'c_au2', { product: 't-hotel2', openDate: '2025-01-01', ending: '1203', au: true });
    s.data.vouchers = { v_x: { id: 'v_x', createdAt: T0, updatedAt: T0, card: 'c_au2', benefit: 'night', issued: '2026-11-01', expires: '2027-11-01', used: '', spec: '', note: '', from: '' } };
  } });
  try {
    let main = env.mount();
    // 上面那句：没有可计入的额度，下面列着待确认的 → 「未计入」，券数另起一句（不拼出「。，」）
    assert.match(lead(main), /未计入可用额度。另有 1 张券可用。$/);
    assert.ok(!lead(main).includes('。，'));
    // 只有 AU 的行写身份
    assert.ok(allCls(main, 'ben-role').length > 0 && allCls(main, 'ben-role').every(el => /AU/.test(el.textContent)), '不再每一行写「主卡」');
    // 福利都隐藏了的：说已隐藏，不说资料库没有
    env.ctx.setLocal({ benefitsView: { filter: 'all' } });
    main = env.mount();
    const info = fid(main, 'ben-info-c_hid').parentNode;
    assert.match(info.textContent, /福利都已隐藏/);
    assert.doesNotMatch(info.textContent, /当前资料没有可追踪项目/);
    // 展开以后重画（同步拉到新数据）照旧展开
    info.open = true;
    for (const fn of info.events.toggle || []) fn({ target: info });
    state.mutate(s => { s.data.usage.u_x = normalizeUsage({ id: 'u_x', createdAt: T0, updatedAt: T0, card: 'c_co', benefit: 'older', date: DAY, amount: 1 }, 'u_x'); });
    await settle();
    assert.ok(fid(env.main, 'ben-info-c_hid').parentNode.attrs.open !== undefined || fid(env.main, 'ben-info-c_hid').parentNode.open, '重画后照旧展开');
    // 「没用完」下点「没有」：这一行被筛掉，焦点给相邻那一行
    env.ctx.setLocal({ benefitsView: { filter: 'left' } });
    main = env.mount();
    const no = fid(main, 'ben-optno-c_co-older');
    no.focus();
    no.click();
    await settle();
    assert.equal(fid(env.main, 'ben-c_co-older'), null, '「没用完」里不列不适用的');
    const a = env.doc.activeElement;
    assert.ok(a && env.main.contains(a), '焦点没有掉出页面');
    assert.equal(a.dataset.fid, 'ben-c_co-newer', '给相邻那一行');
  } finally { env.done(); useCatalog(TEST_PRODUCTS); }
});

test('福利页的开卡奖励：状态那一句和卡片页一样（花够了不写「还差 $0」、旧版推断的写「已到账？」、到账了不再写截止）；「没用完」不列到账了的，推断的照样列', () => {
  const env = setup({ seed: s => {
    card(s, 'c_s1', { product: 't-plain', openDate: '2026-11-01', ending: '2301', sub: { offer: '编的奖励一', spend: 800, spent: 800, months: 4, paid: 'no', met: 'no' } });
    card(s, 'c_s2', { product: 't-plain', openDate: '2025-01-01', ending: '2302', check: ['paid'], sub: { offer: '编的奖励二', spend: 1000, months: 3, paid: 'yes', got: '' } });
    card(s, 'c_s3', { product: 't-plain', openDate: '2025-01-01', ending: '2303', sub: { offer: '编的奖励三', spend: 1000, months: 3, paid: 'yes', got: '2025-03-01' } });
  }, local: { benefitsView: { filter: 'all' } } });
  try {
    let main = env.mount();
    const row = id => fid(main, 'ben-bonus-' + id).textContent;
    assert.doesNotMatch(row('c_s1'), /还差 \$0/);
    assert.match(row('c_s1'), /已花够/);
    assert.match(row('c_s2'), /已到账？/, '旧版推断的：待确认');
    assert.match(row('c_s3'), /2025年3月1日到账/);
    assert.doesNotMatch(row('c_s3'), /截止/, '到账了不再写截止');
    env.ctx.setLocal({ benefitsView: { filter: 'left' } });
    main = env.mount();
    assert.ok(fid(main, 'ben-bonus-c_s2') && !fid(main, 'ben-bonus-c_s3'), '「没用完」：推断的照样列，确定到账的不列');
  } finally { env.done(); }
});

test('AU 上账户共用的券：说明写用同一批、记在主卡上；标签照旧（不再另说「用量不在此扣减」）', () => {
  const ex = P('t-au-pass', 'Example Pass', 0, [{ key: 'pass', name: nm('Example lounge passes', '示例通行证'), count: 2, voucher: true, period: 'cardYear', holder: 'account' }]);
  useCatalog([...TEST_PRODUCTS, ex]);
  const env = setup({ seed: s => { card(s, 'c_pp', { product: 't-au-pass', ending: '7911', openDate: '2025-07-14' }); card(s, 'c_pa', { product: 't-au-pass', ending: '7912', openDate: '2025-07-14', au: true }); }, local: { benefitsView: { filter: 'all' } } });
  try {
    const main = env.mount();
    const row = fid(main, 'ben-c_pa-pass');
    assert.match(row.textContent, /与主卡共用同一批券，券记在主卡上/);
    assert.match(row.textContent, /AU · 资格及共享额度以条款为准/);
    assert.doesNotMatch(row.textContent, /用量不在此扣减/);
  } finally { env.done(); useCatalog(TEST_PRODUCTS); }
});

test('按账单年度重置的：组名写「约…重置」，和同一天确定重置的分成两组；没有开卡日期算不出', () => {
  const ex = P('t-stmt', 'Statement', 95, [
    { key: 'card', name: nm('Card-year credit', '卡年额度'), value: 50, period: 'cardYear' },
    { key: 'stmt', name: nm('Statement-year credit', '账单年度额度'), value: 100, period: 'statementYear' }]);
  useCatalog([...TEST_PRODUCTS, ex]);
  const env = setup({ seed: s => { card(s, 'c_st', { product: 't-stmt', ending: '7801', openDate: '2025-07-14' }); card(s, 'c_st0', { product: 't-stmt', ending: '7802' }); }, local: { benefitsView: { filter: 'all' } } });
  try {
    const main = env.mount();
    const titles = groups(main).map(g => g[0]);
    assert.ok(titles.includes('2027年7月14日重置 · 还有 223 天'), titles.join('|'));
    assert.ok(titles.includes('约2027年7月14日重置 · 还有 223 天'), titles.join('|'));
    const of = title => groups(main).find(g => g[0] === title)[1].map(r => r[0]);
    assert.deepEqual(of('约2027年7月14日重置 · 还有 223 天'), ['账单年度额度']);
    assert.match(fid(main, 'ben-c_st0-stmt').textContent, /填写开卡日期后才能按卡年计算/);
  } finally { env.done(); useCatalog(TEST_PRODUCTS); }
});

test('AU 上已确定和主卡共用的（holder: account）：那一行写明是同一份、主卡的用量不在此扣减；没写的照旧写「以条款为准」，主卡那一行不写', () => {
  const ex = P('t-au-shared', 'Example Shared', 0, [
    { key: 'acct', name: nm('Example shared credit', '示例共用额度'), value: 7, period: 'month', holder: 'account' },
    { key: 'cohort', name: nm('Example shared cohort credit', '示例共用限定额度'), value: 50, period: 'year', holder: 'account', who: 'cohort', cond: nm('New terms only.', '仅新版条款。') },
    { key: 'plain', name: nm('Example credit', '示例额度'), value: 5, period: 'month' }]);
  useCatalog([...TEST_PRODUCTS, ex]);
  const env = setup({ seed: s => { card(s, 'c_shp', { product: 't-au-shared', ending: '7701' }); card(s, 'c_sha', { product: 't-au-shared', ending: '7702', au: true }); }, local: { benefitsView: { filter: 'all' } } });
  try {
    const main = env.mount();
    assert.match(fid(main, 'ben-c_sha-acct').textContent, /AU · 与主卡共用同一份额度，主卡的用量不在此扣减/);
    // 待确认资格的那种行（「其他可追踪福利」）：照样写共用，AU 也能确认资格（不是主卡专属）
    assert.match(fid(main, 'ben-c_sha-cohort').textContent, /AU · 与主卡共用同一份额度，主卡的用量不在此扣减/);
    assert.ok(fid(main, 'ben-opt-c_sha-cohort'));
    assert.match(fid(main, 'ben-c_sha-plain').textContent, /AU · 资格及共享额度以条款为准/);
    assert.doesNotMatch(fid(main, 'ben-c_shp-acct').textContent, /共用同一份/);
  } finally { env.done(); useCatalog(TEST_PRODUCTS); }
});

test('AU 上只属于主卡、又要确认资格的（新版 IHG 餐饮券这种）：只是说明，不给「我的卡有 / 没有」；主卡那一行照样能确认', () => {
  const ex = P('t-au-cohort', 'Example Cohort', 0, [{ key: 'credit', name: nm('Example primary cohort credit', '示例主卡限定额度'), value: 25, period: 'quarter', who: 'cohort', holder: 'primary', cond: nm('New terms only.', '仅新版条款。') }]);
  useCatalog([...TEST_PRODUCTS, ex]);
  const env = setup({ seed: s => { card(s, 'c_pri', { product: 't-au-cohort', ending: '7701' }); card(s, 'c_au3', { product: 't-au-cohort', ending: '7702', au: true }); }, local: { benefitsView: { filter: 'all' } } });
  try {
    const main = env.mount();
    assert.match(fid(main, 'ben-c_au3-credit').textContent, /主卡权益：只有主卡持卡人能用/);
    assert.equal(fid(main, 'ben-opt-c_au3-credit'), null, 'AU 不问资格');
    assert.ok(fid(main, 'ben-opt-c_pri-credit'), '主卡照样能确认');
  } finally { env.done(); useCatalog(TEST_PRODUCTS); }
});
