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


const categorySections = main => all(main, x => /^sec-ent-/.test(x.id || ''));
const switchMode = async (env, mode) => { await fid(env.main, 'ent-mode-' + mode).click(); await settle(); };
test('全部权益按性质分组；周期、冷却、结束时间保留在各行，金额与读屏进度正确', () => {

 const env=setup({local:{benefitsView:{filter:'all'}}});
 try {
  const main=env.mount();assert.ok(cls(main.children[0],'top-bar'));assert.equal(main.children[1].tag,'header');
  assert.equal(main.querySelector('h1').textContent,'福利');
  assert.deepEqual(categorySections(main).map(x=>x.id),['sec-ent-offers']);
  const air=fid(main,'ben-c_travel-air');assert.equal(air.tag,'button');assert.equal(byCls(air,'rec-val').textContent,'剩 $17.60');
  const bar=find(air,x=>x.attrs.role==='progressbar');assert.equal(bar.attrs['aria-label'],'Travel 机票额度：已用 $32.40，共 $50');
  assert.deepEqual([bar.attrs['aria-valuenow'],bar.attrs['aria-valuemax']],['32.4','50']);
  assert.equal(byCls(air,'ben-used').textContent,'$32.40 / $50');assert.equal(byCls(air,'ben-used').attrs['aria-hidden'],'true');
  assert.match(fid(main,'ben-c_travel-ge').textContent,/2030年2月20日起可再次使用/);
  assert.match(fid(main,'ben-c_travel-promo').textContent,/2027年6月30日结束/);
  assert.equal(fid(main,'ben-c_travel-gone'),null);assert.equal(fid(main,'ben-c_closed-air'),null);
  assert.match(fid(main,'ben-c_hotel-night').textContent,/填写开卡日期/);
  assert.ok(cls(find(fid(main,'ben-c_travel-resort'),x=>x.attrs.role==='progressbar'),'meter-ok'));
 } finally {env.done();}

});

test('可用只列可用项目，不把保险、按张数或 AU 合成现金总额', () => {

 const env=setup();try {
  const main=env.mount();assert.equal(byCls(main,'ben-lead'),undefined);
  assert.equal(fid(main,'ben-c_travel-resort'),null);assert.equal(fid(main,'ben-c_travel-ge'),null);
  assert.equal(fid(main,'ben-c_hotel-night'),null);
  assert.equal(byCls(fid(main,'ben-c_store-x_ship'),'rec-val').textContent,'剩 2 张');
  assert.equal(byCls(fid(main,'ben-c_store-x_ship'),'meter').attrs['aria-valuemax'],'2');
  const names=allCls(main,'ben-row').map(x=>x.dataset.fid);
  assert.equal(names.length,7);assert.ok(names.includes('ben-c_travel-air'));
 }finally{env.done();}

});

test('可用、进度、全部权益：切换持久化且焦点留在按钮；旧 left 设置兼容', async () => {

 const env=setup();try {
  let main=env.mount();const seg=byCls(main,'ent-modes');assert.equal(seg.attrs.role,'group');
  assert.deepEqual(seg.children.map(x=>x.textContent),['可用','进度','全部权益']);assert.equal(fid(main,'ent-mode-available').attrs['aria-pressed'],'true');
  await switchMode(env,'all');assert.equal(state.getLocal().benefitsView.filter,'all');assert.equal(env.doc.activeElement,fid(main,'ent-mode-all'));
  assert.ok(fid(main,'ben-c_travel-resort'));assert.ok(fid(main,'ben-c_hotel-night'));
  main=env.mount();assert.equal(fid(main,'ent-mode-all').attrs['aria-pressed'],'true');
  await switchMode(env,'progress');assert.equal(state.getLocal().benefitsView.filter,'progress');assert.ok(fid(main,'ben-c_hotel-night'));assert.equal(fid(main,'ben-c_travel-ride'),null);
  await switchMode(env,'available');assert.equal(state.getLocal().benefitsView.filter,'available');assert.equal(fid(main,'ben-c_travel-ge'),null);
 }finally{env.done();}

});

test('没有在用卡时可添加；缺日期和隐藏项目在全部目录仍可找到', async () => {

 let env=setup({seed:s=>card(s,'c_closed',{product:'t-travel',status:'closed'})});try {
  const main=env.mount();assert.match(main.textContent,/还没有在用的信用卡/);const add=fid(main,'ben-add');assert.equal(add.attrs.href,'#/c/new');await add.click();assert.deepEqual(env.navs,['/c/new']);assert.equal(fid(main,'ent-mode-all'),null);
 }finally{env.done();}
 env=setup({local:{benefitsView:{filter:'all'}},seed:s=>{card(s,'c_hotel',{product:'t-hotel'});card(s,'c_hid',{product:'t-hotel',openDate:'2025-03-01',hidden:['night']});}});
 try{const main=env.mount();assert.match(fid(main,'ben-c_hotel-night').textContent,/填写开卡日期/);assert.match(fid(main,'ben-c_hid-night').textContent,/已隐藏/);}finally{env.done();}

});

test('可用为空只说当前无可用项目，全部目录保留已用完的记录', async () => {

 const env=setup({seed:s=>{card(s,'c_store',{name:'Example',extra:[{key:'x_bday',name:'生日券',value:10,period:'year'}]});use(s,'u1','c_store','x_bday','2026-07-03',10);}});
 try{const main=env.mount();assert.ok(byCls(main,'ent-empty'));assert.equal(fid(main,'ben-c_store-x_bday'),null);await switchMode(env,'all');assert.equal(byCls(fid(main,'ben-c_store-x_bday'),'rec-val').textContent,'已用完');assert.equal(env.doc.activeElement,fid(main,'ent-mode-all'));}finally{env.done();}

});

test('记使用后可用列表更新，面板继续打开；关闭焦点返回项目或当前模式', async () => {

 const env=setup();try{
  const main=env.mount();await fid(main,'ben-c_travel-air').click();const sh=env.sheet();assert.equal(sh.title,'机票额度');await fid(sh.el,'us-all').click();await settle();assert.equal(env.sheets.length,1);assert.equal(env.main,main);assert.equal(fid(main,'ben-c_travel-air'),null);sh.close();await settle();assert.equal(env.doc.activeElement,fid(main,'ent-mode-available'));
  await switchMode(env,'all');await fid(main,'ben-c_travel-ride').click();env.sheet().close();await settle();assert.equal(env.doc.activeElement,fid(main,'ben-c_travel-ride'));
 }finally{env.done();}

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

test('同名卡含 AU 以尾号区分，身份清楚；没有误把主卡身份写到每行', () => {

 const env=setup({seed:s=>{card(s,'c_a',{product:'t-travel',ending:'1008',openDate:'2024-07-14'});card(s,'c_b',{product:'t-travel',ending:'2002',openDate:'2025-07-14',au:true});}});
 try{const main=env.mount();assert.equal(byCls(fid(main,'ben-c_a-air'),'rec-sub').textContent,'Travel …1008');assert.equal(byCls(fid(main,'ben-c_b-air'),'rec-sub').textContent,'Travel …2002');assert.match(fid(main,'ben-c_b-air').textContent,/AU/);assert.equal(byCls(fid(main,'ben-c_a-air'),'ben-role'),undefined);assert.equal(byCls(main,'ben-lead'),undefined);}finally{env.done();}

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
    assert.ok(fid(main, 'ent-card'), '可按卡筛选完整目录');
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
  const env = setup({ local: { benefitsView: { filter: 'all' } }, seed: s => card(s, 'c_au', { product: 't-au-offer', au: true }) });
  try {
    const main = env.mount();
    assert.match(fid(main, 'ben-c_au-credit').textContent, /主卡权益：只有主卡持卡人能用/);
    assert.notEqual(fid(main, 'ben-c_au-credit').tag, 'button', '只是说明：点了不打开记一笔（AU 自己没有这份额度）');
    assert.doesNotMatch(fid(main, 'ben-c_au-credit').textContent, /剩 \$17/);
    assert.doesNotMatch(main.textContent, /这一期的福利都用完/);
  } finally { env.done(); useCatalog(TEST_PRODUCTS); }
});

test('英文与繁体的模式、分类和重置文本完整，无裸文案键', () => {

 for(const lang of ['en','zh-Hant-TW']){const env=setup({lang,local:{benefitsView:{filter:'all'}}});try{const main=env.mount();assert.equal(main.querySelector('h1').textContent,lang==='en'?'Benefits':'福利');assert.equal(fid(main,'ent-mode-all').textContent,lang==='en'?'All benefits':'全部權益');assert.match(fid(main,'ben-c_travel-air').textContent,lang==='en'?/Resets.*Jan 1, 2027/:/2027年1月1日重置/);assert.ok(!/ent\.(?:mode|category|item)\./.test(main.textContent));assert.equal(byCls(fid(main,'ben-c_travel-resort'),'rec-val').textContent,lang==='en'?'Used up':'已用完');}finally{env.done();}}

});

test('全部能找回隐藏项目；进度资格确认后移出时焦点仍在页内，分类及搜索筛选保留', async () => {

 const ex=P('t-cohort','Cohort',0,[{key:'maybe',name:nm('Cohort credit','限定额度'),value:20,period:'month',who:'cohort',cond:nm('Some only','部分适用')}]);useCatalog([...TEST_PRODUCTS,ex]);
 const env=setup({local:{benefitsView:{filter:'progress'}},seed:s=>{card(s,'c_co',{product:'t-cohort'});card(s,'c_hid',{product:'t-travel',openDate:'2024-01-01',hidden:['ride']});}});
 try{const main=env.mount();const no=fid(main,'ben-optno-c_co-maybe');no.focus();await no.click();await settle();assert.equal(fid(main,'ben-c_co-maybe'),null);assert.equal(env.doc.activeElement,fid(main,'ent-mode-progress'));await switchMode(env,'all');assert.match(fid(main,'ben-c_hid-ride').textContent,/已隐藏/);const search=fid(main,'ent-search');search.value='限定';await search.fire('input');assert.ok(fid(main,'ben-c_co-maybe'));assert.equal(fid(main,'ben-c_hid-clear'),null);state.mutate(s=>s.data.cards.c_co.name='Example');await settle();assert.equal(fid(main,'ent-search').value,'限定');assert.equal(fid(main,'ben-c_hid-clear'),null);}finally{env.done();useCatalog(TEST_PRODUCTS);}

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
    env.ctx.setLocal({ benefitsView: { filter: 'progress' } });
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

test('账单年度与确定周年仍各写约数／确定日期，不按同日合成确定重置', () => {

 const ex=P('t-stmt','Statement',95,[{key:'card',name:nm('Card','卡年额度'),value:50,period:'cardYear'},{key:'stmt',name:nm('Statement','账单年度额度'),value:100,period:'statementYear'}]);useCatalog([...TEST_PRODUCTS,ex]);
 const env=setup({local:{benefitsView:{filter:'all'}},seed:s=>{card(s,'c_st',{product:'t-stmt',openDate:'2025-07-14'});card(s,'c_no',{product:'t-stmt'});}});
 try{const main=env.mount();assert.match(fid(main,'ben-c_st-stmt').textContent,/约2027年7月14日重置/);assert.match(fid(main,'ben-c_st-card').textContent,/2027年7月14日重置/);assert.doesNotMatch(fid(main,'ben-c_st-card').textContent,/约/);assert.match(fid(main,'ben-c_no-stmt').textContent,/填写开卡日期/);assert.equal(byCls(fid(main,'ben-c_no-stmt'),'rec-val'),undefined);}finally{env.done();useCatalog(TEST_PRODUCTS);}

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
