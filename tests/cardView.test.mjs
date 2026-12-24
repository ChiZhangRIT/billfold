// 一张卡（views/card.js；假 DOM + 真的 state.js，只用内存）：最上面的卡面、名字、状态；资料（年费、5/24、持卡多久、卡种）；
// 开卡奖励（进行中 / 到账 / 过了截止，更新已花、标记到账）；福利（这一期还剩多少、哪天重置，点了打开记一笔，管理里隐藏 / 重新追踪，
// 自己加的福利：添加、改、删）；关掉的卡只列以前用过的；资料库里有的卡：权益、怎么攒点、怎么花点、提示、申卡规则、核对日期和出处；
// 资料库里没有的卡；笔记、提醒；卡不在了回「信用卡」。
// 资料库换成编的（demoCatalog 加上几项编的福利、权益、提示、出处），数据是编的演示数据，「今天」是 2026-12-03。
// 积分怎么花、申卡规则来自真实资料（PROGRAMS、ISSUERS 不跟着 useCatalog 换）：只比条数、第一条，不写死它们的内容
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import * as cardView from '../src/views/card.js';
import * as state from '../src/core/state.js';
import { useCatalog, useCoverage, useSharedChecks, usePrograms, program, issuer, text as ltext } from '../src/core/catalog.js';
import { deletedRecord, normalizeRecord } from '../src/core/store.js';
import { setLang, t } from '../src/i18n.js';
import { readFileSync } from 'node:fs';
import { classifiedPerk, coverPerk } from '../src/data/l.js';
import { Element, all, find, installDom } from './helpers/dom.mjs';
import { demoCatalog, demoState, DEMO_DAY } from './fixtures/demo.mjs';
import { CARDS as REAL_CARDS, PROGRAMS as REAL_PROGRAMS } from '../src/data/catalog.js';

const L = (en, zh, tw) => Object.freeze({ en, 'zh-Hans': zh, 'zh-Hant-TW': tw });
/** 编的资料库：demoCatalog 上给 Marriott Brilliant、Delta Platinum 加几项福利、攒点规则、权益、提示、出处（和演示数据记的几笔对得上） */
const catalog = demoCatalog.map(p => {
  if (p.id === 'amex-marriott-brilliant') {
    return { ...p,
      earn: [
        { rate: 3, cats: ['other'] },
        { rate: 7, cats: ['flights', 'dining'], cap: L('Up to $50,000 a year', '每年 $50,000 以内', '每年 $50,000 以內') },
        { rate: 14, cats: ['marriott'], note: L('Marriott hotels', '万豪旗下酒店', '萬豪旗下飯店') },
        { rate: 10, cats: ['portal'], portal: true },
      ],
      benefits: [
        { key: 'dining', name: L('Dining credit', '餐饮额度', '餐飲額度'), value: 25, period: 'month' },
        { key: 'fna', name: L('Free night', '免费房晚', '免費住宿券'), count: 1, period: 'cardYear', worth: 400 },
        { key: 'ge', name: L('Global Entry credit', 'Global Entry 额度', 'Global Entry 額度'), value: 120, period: '4y' },
        { key: 'old', name: L('Old credit', '以前的额度', '以前的額度'), value: 10, period: 'month', until: '2025-12-31' },
      ],
      perks: [classifiedPerk('travel', L('Platinum Elite status', '白金会籍', '白金會籍'))],
      tips: [L('Use points for award nights', '积分用来订房', '點數用來訂房')],
      sources: ['https://www.americanexpress.com/us/credit-cards/card/marriott-bonvoy-brilliant/', 'javascript:alert(1)'],
      verified: '2026-11-20',
    };
  }
  if (p.id === 'amex-delta-platinum') return { ...p, benefits: [{ key: 'dining', name: L('Dining credit', '餐饮额度', '餐飲額度'), value: 10, period: 'month' }] };
  // 4 年一次的、一次性的：Aeroplan（AU 卡用过一次 Global Entry）、Freedom Flex（没用过）
  if (p.id === 'chase-aeroplan') {
    return { ...p, benefits: [
      { key: 'ge', name: L('Global Entry credit', 'Global Entry 额度', 'Global Entry 額度'), value: 120, period: '4y' },
      { key: 'gift', name: L('Welcome gift', '开卡礼', '開卡禮'), value: 100, period: 'once' },
    ] };
  }
  if (p.id === 'chase-freedom-flex') return { ...p, benefits: [{ key: 'ge', name: L('Global Entry credit', 'Global Entry 额度', 'Global Entry 額度'), value: 100, period: '4y' }] };
  // 返现卡：2%（加成以后才另外写每美元值多少）
  if (p.id === 'citi-double-cash') return { ...p, earn: [{ rate: 2, cats: ['other'] }] };
  // 每季度轮换、要激活的 5%（第 4 批）和有上限的 5%
  if (p.id === 'chase-ink-preferred') {
    return { ...p, earn: [
      { key: 'rotating', rate: 5, cats: [], pick: { kind: 'rotating', per: 'quarter', activate: true }, note: L('Rotating categories', '每季度轮换的类别', '每季輪換的類別') },
      { key: 'office5', rate: 5, cats: ['office', 'phone'], limit: { usd: 25000, per: 'year' }, cap: L('First $25,000 a year', '每年前 $25,000', '每年前 $25,000') },
      { rate: 1, cats: ['other'] },
    ] };
  }
  return p;
});
useCatalog(catalog);
after(() => { useCatalog(); useCoverage(); useSharedChecks(); usePrograms(); setLang('zh-Hans'); });

const settle = async (n = 4) => { for (let i = 0; i < n; i++) await new Promise(r => setTimeout(r, 0)); };
const cls = (el, c) => (el.className || el.attrs.class || '').split(' ').includes(c);
const byCls = (root, c) => find(root, el => cls(el, c));
const allCls = (root, c) => all(root, el => cls(el, c));
const fid = (root, f) => root.querySelector(`[data-fid="${f}"]`);
const text = (el) => (el ? el.textContent : null);
const card = (id) => state.getState().data.cards[id];
// 出处会随真实核对补充；界面测试只固定格式，不假设发卡行永远没有出处。
const amexWhere = () => [...new Set((issuer('amex').sources || []).map(u => new URL(u).hostname.replace(/^www\./, '')))].join('、') || '钱夹内置资料';
const type = async (el, value) => { el.focus(); el.value = value; await el.fire('input'); };
/** 漏掉的文案键：t() 找不到时整段字就是键本身（一个文字节点就是「card.xxx」） */
const RAW_KEY = /^(card|s524|sub|ben|per|nav|common|cat|edit|ov|earn|val|rev|imp|src|paid|chg)\.[\w.]+$/;
const rawKeys = (root) => all(root, el => el.tag === '#text').map(el => String(el._text || '').trim()).filter(x => RAW_KEY.test(x));

/** 演示数据，再加上 more(s) 改的 */
const seedDemo = (more = null) => s => {
  const d = demoState();
  Object.assign(s.data.cards, d.data.cards);
  Object.assign(s.data.usage, d.data.usage);
  Object.assign(s.settings, d.settings);
  if (more) more(s);
};

/**
 * 假 ctx（照 app.js）：数据用真的 state.js（只在内存里），改了以后在微任务里调页面的 onChange；面板记下内容和按钮，不开真的 <dialog>；
 * 换页、提示、问的话都记下来；「记一笔」的面板换成假的（记下调用）
 */
function setup({ seed = seedDemo(), lang = 'zh-Hans' } = {}) {
  const dom = installDom({ navigator: { platform: 'MacIntel' } });
  setLang(lang);
  state.load({ storage: null });
  if (seed) state.mutate(seed);
  const env = { ...dom, navs: [], sheets: [], toasts: [], confirms: [], usage: [], answer: true, handle: null };
  env.ctx = {
    t, lang: () => lang, today: () => DEMO_DAY, layout: () => 'phone',
    get state() { return state.getState(); }, get local() { return state.getLocal(); },
    route: { name: 'card' },
    setLocal: (p) => state.setLocal(p),
    mutate: (fn, o) => state.mutate(fn, o),
    toast: (msg, o = {}) => env.toasts.push({ msg, ...o }),
    confirm: async (o) => { env.confirms.push(o); return env.answer; },
    navigate: (p, o) => env.navs.push(o && o.replace ? 'replace:' + p : p),
    back: (p) => env.navs.push('back:' + p),
    backLabel: (f) => f,
    sheet(content, opts = {}) {
      const el = new Element('dialog');
      const api = { el, body: el, opts, open: true, title: opts.title,
        close() { if (!api.open) return; api.open = false; env.sheets = env.sheets.filter(x => x !== api); if (opts.onClose) opts.onClose(); },
        tryClose() { if (!opts.beforeClose || opts.beforeClose() !== false) api.close(); } };
      const node = typeof content === 'function' ? content(api) : content;
      if (node) el.append(node);
      if (opts.foot) el.append(...opts.foot);
      env.sheets.push(api);
      return api;
    },
  };
  const off = state.subscribe(() => queueMicrotask(() => { if (env.handle && env.handle.onChange) env.handle.onChange(); }));
  env.mount = (id) => {
    if (env.handle && env.handle.cleanup) env.handle.cleanup();
    env.main = new Element('section');
    const ret = cardView.render(env.main, { name: 'card', id, pane: 'main', selected: id }, env.ctx, { openUsage: (...a) => env.usage.push(a) });
    env.handle = ret && typeof ret === 'object' ? ret : null;
    return env.main;
  };
  env.sheet = () => env.sheets.at(-1);
  // 收尾时页面先拿掉：最后一次修改排在微任务里的 onChange 不会在假 DOM 拆掉以后才跑
  env.done = () => { env.handle = null; off(); dom.restore(); };
  return env;
}
/** 资料那一组：{ 标签: 值的字 } */
const factsOf = (main) => Object.fromEntries(main.querySelector('dl').children.map(d => [text(d.children[0]), text(d.children[1])]));
const factEl = (main, label) => main.querySelector('dl').children.find(d => text(d.children[0]) === label).children[1];
/** 一节（sec-<id>） */
const secOf = (main, id) => main.querySelector('#sec-' + id);
/** 最下面「资料来源与核对详情」的一部分（0 这张卡、1 积分计划、2 发卡行）每一行的字 */
/** 一节里每一项（li）的字 */
const all_li = (root) => root.querySelectorAll('li').map(text);
const detOf = (main, i) => { const part = allCls(byCls(main, 'cd-foot'), 'cd-det-part')[i]; return part ? part.children.map(text) : null; };
/** 「资料来源与核对详情」标题旁那一句核对状态 */
const statusOf = (main) => text(byCls(byCls(main, 'cd-foot'), 'cd-src-status'));
/** 这一节下面有没有一行小字（以前写来源的地方） */
const footOf = (main, sid) => text(byCls(secOf(main, sid), 'group-foot'));
/** 福利的每一行：[名字, 还剩, 下面那一行] */
const bens = (main) => allCls(main, 'cd-ben').filter(el => el.tag === 'button').map(b => [text(byCls(b, 'cd-ben-name')), text(byCls(b, 'cd-ben-left')), text(byCls(b, 'cd-ben-sub'))]);

test('资料库里有的卡（Marriott Brilliant）：卡面、全名、发卡行 · 尾号、状态；资料（持卡多久、年费和下次大概哪天扣、5/24、卡种；不重复最上面的发卡行、尾号、状态）', () => {
  const env = setup();
  try {
    const main = env.mount('c_demo_brilliant');
    // 顶栏：返回（写回去的那一页）、编辑
    const nav = main.children[0];
    assert.ok(cls(nav, 'navbar') && cls(nav, 'lp-nav'));
    assert.equal(text(byCls(nav, 'back')), '信用卡');
    const edit = fid(nav, 'cd-edit');
    assert.equal(edit.attrs.href, '#/c/c_demo_brilliant/edit');
    assert.equal(text(edit), '编辑');
    // 最上面
    const hero = byCls(main, 'cface');
    assert.ok(cls(hero, 'cface-hero'));
    assert.equal(hero.attrs['aria-hidden'], 'true', '卡面是装饰，读屏不念');
    const h1 = main.querySelector('h1');
    assert.equal(text(h1), 'Marriott Brilliant Card', '大标题用全名（资料库的 name）');
    assert.equal(h1.dataset.fid, 'lp-title');
    assert.equal(text(byCls(main, 'cd-meta')), 'American Express · …1008');
    assert.deepEqual(allCls(byCls(main, 'cd-pills'), 'pill').map(p => [text(p), cls(p, 'pill-ok')]), [['正常持卡', true]]);
    // 资料
    assert.deepEqual(factsOf(main), {
      开卡: '2025年1月9日持卡 1 年 10 个月',
      年费: '$550下次约 2027年1月9日',
      'Chase 5/24': '计入 5/24（2027年1月9日出坑，还剩 1 个月）',
      卡种: '个人卡',
    });
    const s524 = byCls(factEl(main, 'Chase 5/24'), 'pill');
    assert.ok(cls(s524, 'pill-hot') && cls(s524, 'wrap'), '计入 5/24 是红的，长的那句能折行');
    assert.equal(main.querySelector('#sec-facts').tag, 'section');
  } finally { env.done(); }
});

test('开卡奖励到账了：奖励、要求、哪天到账；没有进度条和按钮', () => {
  const env = setup();
  try {
    const sub = secOf(env.mount('c_demo_brilliant'), 'sub');
    assert.equal(text(sub.querySelector('h2')), '开卡奖励');
    assert.equal(text(byCls(sub, 'cd-offer')), '100k Marriott Bonvoy Points');
    assert.equal(text(byCls(sub, 'cd-req')), '开卡 6 个月内消费 $6,000');
    const st = byCls(sub, 'cd-state');
    assert.equal(text(st), '2025年4月2日到账');
    assert.ok(cls(st, 'done'));
    assert.equal(byCls(sub, 'meter'), undefined);
    assert.equal(fid(sub, 'cd-got'), null);
    assert.equal(fid(sub, 'cd-spent'), null);
  } finally { env.done(); }
});

test('福利：每项这一期还剩多少、多久重置 · 哪天重置（今年的不写年份）、进度条（读屏念用了多少）；已经不提供的不列；点一行打开记一笔', async () => {
  const env = setup();
  try {
    const main = env.mount('c_demo_brilliant');
    assert.deepEqual(bens(main), [
      ['餐饮额度', '剩 $15', '每月 · 2027年1月1日重置 · 还有 29 天'],
      ['免费房晚', '已用完', '每个卡年 · 2027年1月9日重置 · 还有 37 天'],
      ['Global Entry 额度', '已用过', '每 4 年一次 · 2030年2月20日起可再次使用'],
    ]);
    const dining = fid(main, 'ben-dining');
    assert.equal(dining.tag, 'button');
    const m = byCls(dining, 'meter');
    assert.equal(m.attrs.role, 'progressbar');
    // 进度条和福利页同一个写法（ui/usageSheet.js 的 usageMeter）：读屏念「名字：已用多少，共多少」；用完了是绿的，字淡一点
    assert.deepEqual([m.attrs['aria-valuenow'], m.attrs['aria-valuemax'], m.attrs['aria-label']],
      ['10', '25', t('ben.meterLabel', { name: '餐饮额度', detail: t('ben.usedSr', { used: '$10', cap: '$25' }) })]);
    assert.equal(byCls(fid(main, 'ben-fna'), 'meter').attrs['aria-label'], t('ben.meterLabel', { name: '免费房晚', detail: t('ben.usedSrCount', { used: '1', cap: '1' }) }), '按张数的写几张');
    assert.ok(cls(byCls(fid(main, 'ben-fna'), 'meter'), 'meter-ok'));
    assert.ok(cls(byCls(fid(main, 'ben-fna'), 'cd-ben-left'), 'done'));
    assert.ok(cls(m, 'meter-accent') && !cls(byCls(dining, 'cd-ben-left'), 'done'));
    await dining.click();
    assert.equal(env.usage.length, 1);
    assert.equal(env.usage[0][0], env.ctx);
    assert.deepEqual(env.usage[0].slice(1, 3), ['c_demo_brilliant', 'dining']);
    // 面板关了：焦点回到这一行（面板开着时页面可能重画过，按 data-fid 找新的）
    globalThis.document.activeElement = null;
    env.usage[0][3].onClose();
    await settle();
    assert.equal(globalThis.document.activeElement, fid(env.main, 'ben-dining'));
    // 今年重置的不写年份（比如 12 月 31 日以前的卡年）
    state.mutate(s => { s.data.cards.c_demo_brilliant = { ...card('c_demo_brilliant'), anniv: '12-20' }; });
    await settle();
    assert.deepEqual([text(byCls(fid(env.main, 'ben-fna'), 'cd-ben-name')),text(byCls(fid(env.main, 'ben-fna'), 'cd-ben-left')),text(byCls(fid(env.main, 'ben-fna'), 'cd-ben-sub'))], ['免费房晚', '已用完', '每个卡年 · 12月20日重置 · 还有 17 天'], '4 月那一笔算在 2025-12-20 起的这个卡年');
    // 最后一行是「添加自定义福利」
    assert.equal(text(fid(env.main, 'cd-add-x')), '添加自定义福利');
  } finally { env.done(); }
});

test('券（自己加的勾了「一张张记」、资料库的 voucher）：右边可用几张，下面多久发一次 · 最早一张哪天到期；没有能用的写这一期还差几张；不画进度条，点了打开券的面板', async () => {
  const env = setup({ seed: seedDemo(s => {
    s.data.cards.c_demo_store = { ...s.data.cards.c_demo_store, extra: s.data.cards.c_demo_store.extra.map(x => (x.key === 'x_demo_ship' ? { ...x, voucher: true } : x)) };
    s.data.vouchers = { v_1: { id: 'v_1', createdAt: 1, updatedAt: 1, card: 'c_demo_store', benefit: 'x_demo_ship', issued: '2026-10-02', expires: '2027-01-20', used: '', spec: '', note: '', from: '' } };
  }) });
  try {
    const main = env.mount('c_demo_store');
    const row = fid(main, 'ben-x_demo_ship');
    // 这一季预计 2 张、记了 1 张：手上的券能用，也照样提醒这一期还有 1 张没记收到（卡片页、福利页一样）
    assert.deepEqual([text(byCls(row, 'cd-ben-left')), text(byCls(row, 'cd-ben-sub')), !!byCls(row, 'meter')], ['可用 1 张', '每季度 · 最早一张 2027年1月20日到期 · 这一期预计还有 1 张未记录收到', false]);
    await row.click();
    assert.deepEqual(env.usage.at(-1).slice(1, 3), ['c_demo_store', 'x_demo_ship']);
    state.mutate(s => { s.data.vouchers.v_1 = { ...s.data.vouchers.v_1, used: '2026-11-01', updatedAt: 2 }; });
    await settle();
    const after = fid(env.main, 'ben-x_demo_ship');
    assert.deepEqual([text(byCls(after, 'cd-ben-left')), text(byCls(after, 'cd-ben-sub'))], ['没有可用的券', '每季度 · 这一期预计还有 1 张未记录收到'], '这一季预计 2 张、记了收到 1 张');
  } finally { env.done(); }
});

test('已经结束的福利：收在「已结束的福利（N）」里，展开写哪天结束（不写还剩多少）；点一项打开面板看以前每一期、改记过的', async () => {
  const env = setup();
  try {
    const main = env.mount('c_demo_brilliant');
    const toggle = fid(main, 'cd-ended');
    assert.deepEqual([text(toggle), toggle.attrs['aria-expanded']], ['已结束的福利（1）', 'false']);
    assert.ok(!byCls(main, 'cd-ended-list'));
    await toggle.click();
    assert.equal(fid(env.main, 'cd-ended').attrs['aria-expanded'], 'true');
    const row = fid(env.main, 'ended-old');
    assert.deepEqual([text(byCls(row, 'cd-ben-name')), text(byCls(row, 'cd-ben-sub')), !!byCls(row, 'meter')], ['以前的额度', '这项福利已于 2025年12月31日结束', false]);
    await row.click();
    assert.deepEqual(env.usage.at(-1).slice(1, 3), ['c_demo_brilliant', 'old']);
  } finally { env.done(); }
});

test('管理：资料库的福利「隐藏」（10 秒内能撤销），焦点给下一行；「已隐藏（N）」展开后「重新追踪」，回到上面的列表里', async () => {
  const env = setup();
  try {
    let main = env.mount('c_demo_brilliant');
    const manage = fid(main, 'cd-manage');
    assert.equal(text(manage), '管理');
    await manage.click();
    main = env.main;
    assert.equal(text(fid(main, 'cd-manage')), '完成');
    assert.equal(globalThis.document.activeElement, fid(main, 'cd-manage'));
    assert.equal(fid(main, 'ben-fna'), null, '管理时不是记一笔的按钮');
    const hide = fid(main, 'hide-fna');
    assert.equal(text(hide), '隐藏');
    assert.equal(hide.attrs['aria-label'], '隐藏「免费房晚」');
    await hide.click();
    assert.deepEqual(card('c_demo_brilliant').hidden, ['fna']);
    assert.equal(state.peekUndo(), t('ben.hidden', { name: '免费房晚' }), '和记一笔面板里「不追踪这一项」的提示一样');
    await settle();
    main = env.main;
    assert.equal(fid(main, 'hide-fna'), null);
    assert.equal(globalThis.document.activeElement, fid(main, 'hide-ge'), '焦点给下一行的「隐藏」');
    const toggle = fid(main, 'cd-hidden');
    assert.equal(text(toggle), '已隐藏（1）');
    assert.equal(toggle.attrs['aria-expanded'], 'false');
    assert.equal(fid(main, 'unhide-fna'), null);
    await toggle.click();
    main = env.main;
    assert.equal(fid(main, 'cd-hidden').attrs['aria-expanded'], 'true');
    const again = fid(main, 'unhide-fna');
    assert.equal(text(again), '重新追踪');
    assert.equal(again.attrs['aria-label'], '重新追踪「免费房晚」');
    assert.equal(text(byCls(byCls(main, 'cd-hidden-list'), 'cd-ben-sub')), '每个卡年 · 2027年1月9日重置 · 还有 37 天');
    await again.click();
    assert.deepEqual(card('c_demo_brilliant').hidden, []);
    assert.equal(state.peekUndo(), t('ben.unhidden', { name: '免费房晚' }));
    await settle();
    main = env.main;
    assert.equal(fid(main, 'cd-hidden'), null, '没有隐藏的了');
    assert.equal(globalThis.document.activeElement, fid(main, 'hide-fna'), '焦点跟着它回到上面的列表');
    // 不管理了：回到记一笔的按钮
    await fid(main, 'cd-manage').click();
    assert.ok(fid(env.main, 'ben-fna'));
    assert.equal(fid(env.main, 'hide-fna'), null);
  } finally { env.done(); }
});

test('添加自定义福利：名字、每期多少美元或几张（分段切换）、多久重置（下面那句跟着变）、备注；有错写在那一格下面；加好以后焦点给新的那一行', async () => {
  const env = setup();
  try {
    const main = env.mount('c_demo_brilliant');
    await fid(main, 'cd-add-x').click();
    const sh = env.sheet();
    assert.equal(sh.title, '添加自定义福利');
    const save = fid(sh.el, 'x-save');
    assert.equal(text(save), '添加');
    const name = fid(sh.el, 'x-name'), amount = fid(sh.el, 'x-amount'), period = fid(sh.el, 'x-period');
    assert.equal(globalThis.document.activeElement, name, '打开就能写名字');
    assert.deepEqual([fid(sh.el, 'x-unit-usd').attrs['aria-pressed'], fid(sh.el, 'x-unit-count').attrs['aria-pressed']], ['true', 'false']);
    assert.equal(period.value, 'year');
    assert.equal(text(byCls(period.parent, 'f-help')), '每年 1 月 1 日重置');
    assert.deepEqual(period.children.map(o => [o.value, text(o)]), [['month', '每月'], ['quarter', '每季度'], ['half', '每半年'], ['year', '每年'], ['cardYear', '每个卡年'], ['4y', '每 4 年一次'], ['once', '一次性']]);
    // 没写名字
    await save.click();
    assert.equal(env.sheets.length, 1, '有错不关');
    const errs = () => allCls(sh.el, 'f-err').filter(e => !e.hidden).map(text);
    assert.deepEqual(errs(), [t('ben.err.name')], 'core 的错误键就是要显示的话');
    assert.equal(name.attrs['aria-invalid'], 'true');
    assert.equal(globalThis.document.activeElement, name);
    await type(name, '餐厅券');
    assert.deepEqual(errs(), [], '改了就收起错误');
    // 美元不对
    await type(amount, '-5');
    await save.click();
    assert.deepEqual(errs(), [t('ben.err.value')]);
    // 换成张数、没填；按张数的才有「一张张记」
    assert.equal(fid(sh.el, 'x-voucher').parent.parent.hidden, true);
    await fid(sh.el, 'x-unit-count').click();
    assert.equal(amount.attrs.inputmode, 'numeric');
    assert.equal(fid(sh.el, 'x-voucher').parent.parent.hidden, false);
    await type(amount, '');
    await save.click();
    assert.deepEqual(errs(), [t('ben.err.count')], '选了张数却没填：说张数');
    // 换回美元，写好；多久重置换成每月（下面那句跟着变）
    await fid(sh.el, 'x-unit-usd').click();
    await type(amount, '$15');
    period.value = 'month';
    await period.fire('change');
    assert.equal(text(byCls(period.parent, 'f-help')), '每月 1 日重置');
    await type(fid(sh.el, 'x-note'), '只限周末');
    await save.click();
    assert.equal(env.sheets.length, 0);
    const x = card('c_demo_brilliant').extra;
    assert.equal(x.length, 1);
    assert.deepEqual({ ...x[0], key: undefined }, { key: undefined, name: '餐厅券', value: 15, count: null, period: 'month', note: '只限周末' });
    await settle();
    const row = fid(env.main, 'ben-' + x[0].key);
    assert.deepEqual([text(byCls(row, 'cd-ben-name')), text(byCls(row, 'cd-ben-left')), text(byCls(row, 'cd-ben-sub'))], ['餐厅券 自定义', '剩 $15', '每月 · 2027年1月1日重置 · 还有 29 天']);
    assert.equal(globalThis.document.activeElement, row, '焦点给刚加的那一行');
  } finally { env.done(); }
});

test('自己加的福利（资料库里没有的卡）：管理里「编辑」（面板里是原来的值）、「删除」（记过的几笔不删，10 秒内能撤销）；关面板前问放弃修改', async () => {
  const env = setup();
  try {
    let main = env.mount('c_demo_store');
    assert.deepEqual(bens(main), [
      ['生日月优惠券 自定义', '已用完', '每年 · 2027年1月1日重置 · 还有 29 天'],
      ['免运费券 自定义', '剩 2 张', '每季度 · 2027年1月1日重置 · 还有 29 天'],
    ]);
    await fid(main, 'cd-manage').click();
    main = env.main;
    const edit = fid(main, 'x-edit-x_demo_ship');
    assert.equal(edit.attrs['aria-label'], '编辑「免运费券」');
    await edit.click();
    const sh = env.sheet();
    assert.equal(sh.title, '编辑自定义福利');
    assert.equal(text(fid(sh.el, 'x-save')), '保存');
    assert.equal(fid(sh.el, 'x-name').value, '免运费券');
    assert.equal(fid(sh.el, 'x-amount').value, '2');
    assert.equal(fid(sh.el, 'x-unit-count').attrs['aria-pressed'], 'true');
    assert.equal(fid(sh.el, 'x-period').value, 'quarter');
    // 没改过：直接关
    sh.tryClose();
    assert.equal(env.sheets.length, 0);
    assert.equal(env.confirms.length, 0);
    // 改了再关：先问；说继续编辑就不关
    await edit.click();
    const sh2 = env.sheet();
    await type(fid(sh2.el, 'x-amount'), '3');
    env.answer = false;
    sh2.tryClose();
    await settle();
    assert.equal(env.confirms.length, 1);
    assert.equal(env.confirms[0].message, '放弃没保存的修改？');
    assert.equal(env.sheets.length, 1, '继续编辑');
    await fid(sh2.el, 'x-save').click();
    assert.equal(env.sheets.length, 0);
    assert.equal(card('c_demo_store').extra.find(e => e.key === 'x_demo_ship').count, 3);
    await settle();
    main = env.main;
    // 删除：先问（和记一笔面板里一样，焦点先给取消）；说不删就不删
    const del = fid(main, 'x-del-x_demo_bday');
    assert.equal(del.attrs['aria-label'], '删除「生日月优惠券」');
    env.answer = false;
    await del.click();
    await settle();
    assert.equal(env.confirms.length, 2);
    assert.deepEqual([env.confirms[1].title, env.confirms[1].danger], [t('ben.removeExtraQ', { name: '生日月优惠券' }), true]);
    assert.equal(card('c_demo_store').extra.length, 2);
    // 删掉：记过的那一笔还在，10 秒内能撤销
    env.answer = true;
    await fid(env.main, 'x-del-x_demo_bday').click();
    await settle();
    assert.deepEqual(card('c_demo_store').extra.map(e => e.key), ['x_demo_ship']);
    assert.equal(state.peekUndo(), t('ben.extraRemoved', { name: '生日月优惠券' }));
    assert.ok(!state.getState().data.usage.u_demo_07.deleted, '记过的一笔不删');
    await settle();
    assert.equal(globalThis.document.activeElement, fid(env.main, 'x-edit-x_demo_ship'), '焦点给剩下的那一行');
  } finally { env.done(); }
});

test('资料库里没有的卡：攒点、花点换成一句「可在编辑页选择对应的卡」；认得出的发卡行照样写申卡规则；没有这张卡的核对日期和出处，详情里只有发卡行规则那一部分', () => {
  const env = setup();
  try {
    const main = env.mount('c_demo_store');
    assert.equal(text(main.querySelector('h1')), 'Maple & Pine Store Card');
    assert.equal(text(byCls(main, 'cd-meta')), 'Synchrony · …7788');
    const note = byCls(main, 'cd-nocat');
    assert.equal(text(note), '资料库中没有这张卡：可在编辑页选择对应的卡，或自行添加福利。 编辑');
    assert.equal(byCls(note, 'cd-nocat-edit').attrs.href, '#/c/c_demo_store/edit');
    for (const id of ['redeem', 'perks', 'tips']) assert.equal(secOf(main, id), null, id);
    // 怎么攒点：自己写（第 4 批）；还没写的说不参与比较
    const earn = secOf(main, 'earn');
    assert.equal(text(byCls(earn, 'cd-lead')), t('earn.ownLead'));
    assert.equal(text(byCls(earn, 'cd-note')), t('earn.ownNone'));
    assert.equal(fid(earn, 'cd-prog').value, '');
    assert.equal(text(fid(earn, 'er-add')), '添加攒点规则');
    assert.equal(text(secOf(main, 'rules').querySelector('h2')), 'Synchrony 的申卡规则');
    assert.equal(allCls(secOf(main, 'rules'), 'cd-bullets')[0].children.length, issuer('synchrony').rules.length);
    // 没有这张卡的核对日期、出处；详情里只有发卡行规则自己的核对记录
    assert.deepEqual(allCls(byCls(main, 'cd-foot'), 'cd-det-part').map(p => text(p.children[0])), ['发卡行规则：Synchrony']);
    assert.equal(detOf(main, 0)[1], '尚未联网核对；以官网和条款为准。');
    assert.equal(factsOf(main)['年费'], '免年费');
  } finally { env.done(); }
});

test('每期自己填的类别：这一期还没填 → 「填这一期」（只能选资料库写着的、要激活的选激活了没有），存了写这一期是哪几类 · 已激活；上限：没记 → 「记录」，记了写已花、还剩（自己记的）', async () => {
  const env = setup();
  try {
    let main = env.mount('c_demo_ink');
    const earn = () => secOf(env.main, 'earn');
    const dos = () => allCls(earn(), 'cd-earn-do').map(d => text(byCls(d, 'cd-earn-do-t')));
    assert.deepEqual(dos(), ['这一期（10月1日 – 12月31日）还没填', '这一期（1月1日 – 12月31日）消费未记录']);
    assert.ok(cls(allCls(earn(), 'cd-earn-do')[0], 'todo'), '没填的提醒一下');
    const btn = fid(main, 'ep-rotating');
    assert.deepEqual([text(btn), btn.attrs['aria-label']], ['填这一期', '填「每季度轮换的类别」这一期的类别']);
    await btn.click();
    let sh = env.sheet();
    assert.equal(sh.title, '这一期的类别');
    assert.ok(!fid(sh.el, 'ec-other') && !fid(sh.el, 'ec-portal'), '其他、发卡行旅行网站不能填');
    await fid(sh.el, 'ec-groceries').click();
    await fid(sh.el, 'ec-gas').click();
    assert.equal(fid(sh.el, 'ec-groceries').attrs['aria-pressed'], 'true');
    await fid(sh.el, 'ea-yes').click();
    await fid(sh.el, 'ep-save').click();
    await settle();
    const pk = card('c_demo_ink').picks[0];
    assert.deepEqual([pk.rule, pk.start, pk.cats, pk.active], ['rotating', '2026-10-01', ['groceries', 'gas'], 'yes']);
    assert.equal(dos()[0], '这一期（10月1日 – 12月31日）：超市、加油 · 已激活');
    assert.equal(text(fid(env.main, 'ep-rotating')), '改');
    // 上限
    await fid(env.main, 'ecap-office5-office5').click();
    sh = env.sheet();
    assert.equal(sh.title, '这一期的消费');
    assert.equal(text(byCls(sh.el, 'f-help')), '上限 $25,000，每个自然年。App 不会自动统计消费，请对照账单或发卡行 App 填写；不清楚可留空。');
    await type(fid(sh.el, 'ec-spent'), 'lots');
    await fid(sh.el, 'ec-save').click();
    assert.equal(env.sheets.length, 1, '写错了不关');
    await type(fid(sh.el, 'ec-spent'), '$4,000');
    await fid(sh.el, 'ec-save').click();
    await settle();
    assert.equal(dos()[1], '这一期（1月1日 – 12月31日）已花 $4,000，还剩 $21,000（自己记的）');
    assert.deepEqual(card('c_demo_ink').caps.office5, { start: '2026-01-01', spent: 4000, full: false });
    // 记了花费又勾了「上限用完了」：再打开还勾着（审查发现的：以前只在没记花费时才勾上）
    await fid(env.main, 'ecap-office5-office5').click();
    fid(env.sheet().el, 'ec-full').checked = true;
    await fid(env.sheet().el, 'ec-save').click();
    await settle();
    assert.equal(dos()[1], '这一期（1月1日 – 12月31日）的上限用完了（自己记的）');
    await fid(env.main, 'ecap-office5-office5').click();
    assert.deepEqual([fid(env.sheet().el, 'ec-spent').value, fid(env.sheet().el, 'ec-full').checked], ['4000', true]);
  } finally { env.done(); }
});

test('账单年度的上限（Boundless）：没填起止 → 「起止日期待确认」+「填写」；面板里照账单填第一天、最后一天（不对的标在那一格下面），存了写这一期的起止和花费', async () => {
  const env = setup({ seed: seedDemo(s => { s.data.cards.c_demo_hyatt = { ...s.data.cards.c_demo_hyatt, status: 'active' }; }) });
  try {
    useCatalog(catalog.map(p => (p.id === 'chase-hyatt' ? { ...p, earn: [
      { key: 'everyday3', rate: 3, cats: ['groceries', 'gas', 'dining'], limit: { usd: 6000, per: 'statementYear' }, cap: L('Statement year', '账单年度', '帳單年度') },
      { rate: 2, cats: ['other'] },
    ] } : p)));
    env.mount('c_demo_hyatt');
    const earn = () => secOf(env.main, 'earn');
    const doRow = () => byCls(earn(), 'cd-earn-do');
    assert.equal(text(byCls(doRow(), 'cd-earn-do-t')), '每个账单年度的起止日期待确认：请按账单填写这一期');
    assert.ok(cls(doRow(), 'todo'));
    const btn = fid(env.main, 'ecap-everyday3-everyday3');
    assert.equal(text(btn), '填写');
    await btn.click();
    const sh = env.sheet();
    assert.deepEqual([fid(sh.el, 'ec-start').value, fid(sh.el, 'ec-end').value], ['', '']);
    assert.equal(globalThis.document.activeElement, fid(sh.el, 'ec-start'), '焦点先给第一天');
    await type(fid(sh.el, 'ec-start'), '2026-10-25');
    await type(fid(sh.el, 'ec-end'), '2026-11-30');
    await fid(sh.el, 'ec-save').click();
    assert.equal(env.sheets.length, 1);
    assert.ok(allCls(sh.el, 'f-err').some(e => !e.hidden && text(e) === '记录的是这一期，起止日期需包含今天'));
    await type(fid(sh.el, 'ec-end'), '2027-10-24');
    await type(fid(sh.el, 'ec-spent'), '900');
    await fid(sh.el, 'ec-save').click();
    await settle();
    assert.equal(text(byCls(doRow(), 'cd-earn-do-t')), '这一期（2026年10月25日 – 2027年10月24日）已花 $900，还剩 $5,100（自己记的）');
    // 上一期过去一年以上（复查发现的）：建议推到包括今天的那一期，按一下就存得了
    state.mutate(s => { s.data.cards.c_demo_hyatt = { ...s.data.cards.c_demo_hyatt, caps: { everyday3: { start: '2024-10-25', end: '2025-10-24', spent: 6000, full: true } }, updatedAt: 9 }; });
    await settle();
    await fid(env.main, 'ecap-everyday3-everyday3').click();
    const sh2 = env.sheet();
    assert.deepEqual([fid(sh2.el, 'ec-start').value, fid(sh2.el, 'ec-end').value, fid(sh2.el, 'ec-spent').value], ['2026-10-25', '2027-10-24', '']);
    assert.equal(text(byCls(fid(sh2.el, 'ec-start').parent, 'f-help')), '按上一期逐年推算，可能和账单差几天；请对照账单核对后再保存。');
    await fid(sh2.el, 'ec-save').click();
    await settle();
    assert.equal(env.sheets.length, 0, '存得了');
    assert.deepEqual(card('c_demo_hyatt').caps.everyday3, { start: '2026-10-25', end: '2027-10-24', spent: null, full: false });
  } finally { useCatalog(catalog); env.done(); }
});

test('按账单年度重置的福利：那一行写「每个账单年度 · 约…重置」', () => {
  const ex = { ...catalog.find(p => p.id === 'amex-marriott-brilliant'), id: 't-stmt', name: 'Example Statement Card', short: 'Example Statement', benefits: [
    { key: 'stmt', name: L('Example statement-year credit', '示例账单年度额度', '示例帳單年度額度'), value: 100, period: 'statementYear' }] };
  useCatalog([...catalog, ex]);
  const env = setup({ seed: seedDemo(s => { s.data.cards.c_st = { id: 'c_st', product: 't-stmt', status: 'active', updatedAt: 1, createdAt: 1, openDate: '2025-07-14', name: '', issuer: '', ending: '7801' }; }) });
  try {
    const main = env.mount('c_st');
    assert.match(text(fid(main, 'ben-stmt')), /每个账单年度 · 约2027年7月14日重置 · 还有 223 天/);
  } finally { useCatalog(catalog); env.done(); }
});

test('券：AU 卡不另算一批（不写「预计还有几张」）；账户共用的写明用同一批、记在主卡上，没写的照条款确认；主卡照旧预计', () => {
  const ex = { ...catalog.find(p => p.id === 'amex-marriott-brilliant'), id: 't-pass', name: 'Example Pass Card', short: 'Example Pass', benefits: [
    { key: 'pass', name: L('Example lounge passes', '示例通行证', '示例通行證'), count: 2, voucher: true, period: 'cardYear', holder: 'account' },
    { key: 'night', name: L('Example free night', '示例房晚券', '示例住宿券'), count: 1, voucher: true, period: 'cardYear' }] };
  useCatalog([...catalog, ex]);
  const rec = { status: 'active', updatedAt: 1, createdAt: 1, openDate: '2025-07-14', name: '', issuer: '' };
  const env = setup({ seed: seedDemo(s => {
    s.data.cards.c_ps = { id: 'c_ps', product: 't-pass', ...rec, ending: '7901' };
    s.data.cards.c_ps_au = { id: 'c_ps_au', product: 't-pass', ...rec, ending: '7902', au: true };
  }) });
  try {
    let main = env.mount('c_ps_au');
    assert.doesNotMatch(text(fid(main, 'ben-pass')), /预计/);
    assert.match(text(fid(main, 'ben-pass')), /与主卡共用同一批券，券记在主卡上/);
    assert.doesNotMatch(text(fid(main, 'ben-night')), /预计/);
    assert.match(text(fid(main, 'ben-night')), /AU 是否可单独获券、是否与主卡共用，需按条款确认/);
    main = env.mount('c_ps');
    assert.match(text(fid(main, 'ben-pass')), /这一期预计还有 2 张未记录收到/);
    assert.equal(allCls(fid(main, 'ben-pass'), 'cd-ben-au').length, 0, '主卡上不写 AU 的说明');
  } finally { useCatalog(catalog); env.done(); }
});

test('AU 卡上已确定和主卡共用的福利：写明是同一份、主卡的用量不在此扣减；主卡专属的照旧；没写的不加；主卡上不写', () => {
  const ex = { ...catalog.find(p => p.id === 'amex-marriott-brilliant'), id: 't-shared', name: 'Example Shared Card', short: 'Example Shared', benefits: [
    { key: 'acct', name: L('Example shared credit', '示例共用额度', '示例共用額度'), value: 7, period: 'month', holder: 'account' },
    { key: 'pri', name: L('Example primary credit', '示例主卡额度', '示例正卡額度'), value: 10, period: 'month', holder: 'primary' },
    { key: 'plain', name: L('Example credit', '示例额度', '示例額度'), value: 5, period: 'month' }] };
  useCatalog([...catalog, ex]);
  const rec = { status: 'active', updatedAt: 1, createdAt: 1, openDate: '2025-01-10', name: '', issuer: '' };
  const env = setup({ seed: seedDemo(s => {
    s.data.cards.c_sh = { id: 'c_sh', product: 't-shared', ...rec, ending: '7701' };
    s.data.cards.c_sh_au = { id: 'c_sh_au', product: 't-shared', ...rec, ending: '7702', au: true };
  }) });
  try {
    let main = env.mount('c_sh_au');
    const shared = k => allCls(fid(main, 'ben-' + k), 'cd-ben-shared').map(text);
    assert.deepEqual(shared('acct'), ['与主卡共用同一份额度，主卡的用量不在此扣减']);
    assert.deepEqual(shared('plain'), []);
    assert.match(text(fid(main, 'ben-pri')), /主卡权益/);
    main = env.mount('c_sh');
    assert.deepEqual(shared('acct'), [], '主卡上不写');
  } finally { useCatalog(catalog); env.done(); }
});

test('自选类别的面板（复查补的类别，真实资料）：条款里列的类别都有按钮，一个选项含好几类的按钮上写出来；选满了别的按不了；选了能存', async () => {
  const real = REAL_CARDS.filter(c => ['boa-customized-cash', 'boa-business-customized-cash', 'usbank-cash-plus'].includes(c.id));
  const base = { status: 'active', updatedAt: 1, createdAt: 1, openDate: '2025-01-10', name: '', issuer: '', ending: '' };
  const env = setup({ seed: seedDemo(s => {
    s.data.cards.c_ccr = { id: 'c_ccr', product: 'boa-customized-cash', ...base };
    s.data.cards.c_bcc = { id: 'c_bcc', product: 'boa-business-customized-cash', ...base };
    s.data.cards.c_plus = { id: 'c_plus', product: 'usbank-cash-plus', ...base };
  }) });
  useCatalog([...catalog, ...real]);
  try {
    const chipsOf = sh => allCls(sh.el, 'chip').map(b => [b.dataset.cat, text(b)]);
    env.mount('c_ccr');
    await fid(env.main, 'ep-choice3').click();
    let sh = env.sheet();
    assert.deepEqual(chipsOf(sh), [['gas', '加油（含电动车充电）'], ['online', '网购（含话费网费、流媒体）'], ['dining', '餐饮'], ['travel', '旅行'], ['drugstores', '药店'], ['homeImprovement', '家装建材（含家具店）']]);
    await fid(sh.el, 'ec-homeImprovement').click();
    await fid(sh.el, 'ep-save').click();
    await settle();
    assert.deepEqual(card('c_ccr').picks.map(p => [p.rule, p.cats]), [['choice3', ['homeImprovement']]]);
    env.mount('c_bcc');
    await fid(env.main, 'ep-choice3').click();
    sh = env.sheet();
    assert.deepEqual(chipsOf(sh).map(c => c[0]), ['gas', 'office', 'travel', 'phone', 'computerServices', 'consulting']);
    sh.close();
    env.mount('c_plus');
    await fid(env.main, 'ep-choice5').click();
    sh = env.sheet();
    assert.deepEqual(chipsOf(sh).map(c => c[0]), ['fastFood', 'utilities', 'streaming', 'cellPhone', 'department', 'electronics', 'transit', 'gym', 'movies', 'sportingGoods', 'furniture', 'clothing']);
    assert.equal(text(fid(sh.el, 'ec-streaming')), '流媒体（含网费和有线电视）');
    await fid(sh.el, 'ec-fastFood').click();
    await fid(sh.el, 'ec-movies').click();
    assert.equal(fid(sh.el, 'ec-gym').attrs.disabled, '', '两个选满了');
    await fid(sh.el, 'ep-save').click();
    await settle();
    assert.deepEqual(card('c_plus').picks.map(p => [p.rule, p.cats]), [['choice5', ['fastFood', 'movies']]]);
  } finally { useCatalog(catalog); env.done(); }
});

test('资料库里没有的卡自己写怎么攒点：选攒的积分、添加一条（倍数、哪些消费、备注；不对的标在那一格下面），点一条能改、删', async () => {
  const env = setup();
  try {
    env.mount('c_demo_store');
    const earn = () => secOf(env.main, 'earn');
    const sel = fid(earn(), 'cd-prog');
    sel.value = 'cash';
    await sel.fire('change');
    await settle();
    assert.equal(card('c_demo_store').program, 'cash');
    await fid(earn(), 'er-add').click();
    const sh = env.sheet();
    assert.equal(sh.title, '添加攒点规则');
    await fid(sh.el, 'er-save').click();
    assert.equal(env.sheets.length, 1);
    await type(fid(sh.el, 'er-rate'), '5');
    await fid(sh.el, 'er-save').click();
    assert.ok(allCls(sh.el, 'f-err').some(e => !e.hidden && text(e) === '至少选一类'));
    await fid(sh.el, 'ec-online').click();
    await type(fid(sh.el, 'er-note'), '店里的网站');
    await fid(sh.el, 'er-save').click();
    await settle();
    const r = card('c_demo_store').earn[0];
    assert.deepEqual([r.rate, r.cats, r.note], [5, ['online'], '店里的网站']);
    const row = fid(env.main, 'er-' + r.key);
    assert.deepEqual([text(byCls(row, 'cd-rate')), text(byCls(row, 'cd-earn-cats')), row.attrs['aria-label']], ['5%', '网购', '编辑 5% 网购']);
    assert.equal(globalThis.document.activeElement, row, '加好以后焦点给它');
    await row.click();
    await fid(env.sheet().el, 'er-del').click();
    await settle();
    assert.deepEqual(card('c_demo_store').earn, []);
    state.undo();
    assert.equal(card('c_demo_store').earn.length, 1, '能撤销');
  } finally { env.done(); }
});

test('资料库里有的卡：权益、怎么攒点（倍数、类别、条件、上限、只在指定渠道、每美元约几美分，按设置的估值）、怎么花点、提示、申卡规则（参考资料默认收起）、核对日期和出处；每节下面不再写来源', async () => {
  useSharedChecks({});
  const env = setup();
  try {
    const main = env.mount('c_demo_brilliant');
    assert.equal(text(fid(main, 'ent-c_demo_brilliant-perk:0')), '白金会籍');
    assert.equal(text(secOf(main, 'ent-travel').querySelector('h3')), t('ent.category.travel'));
    // 每节下面不再写来源（三处一样的一句是噪音）；这张卡的核对状态写在最下面「资料来源与核对详情」的标题旁，积分计划、发卡行的在展开以后
    assert.deepEqual(['ben', 'ent-travel', 'earn', 'redeem', 'tips', 'rules'].map(sid => footOf(main, sid)), [null, null, null, null, null, null]);
    assert.equal(statusOf(main), '部分已联网核对', '这张卡核对过，可是展开以后的积分计划、申卡规则没核对：不说「已联网核对」');
    // 参考资料默认收起：组名就是开关；提示展开以后第一句说多是用卡经验
    for (const sid of ['redeem', 'tips', 'rules']) {
      const d = byCls(secOf(main, sid), 'fold-d');
      assert.ok(cls(secOf(main, sid), 'fold') && d && !d.open && d.attrs.open == null, sid + ' 默认收起');
    }
    assert.equal(text(byCls(secOf(main, 'tips'), 'cd-tips-note')), t('card.src.tips'));
    assert.equal(text(byCls(secOf(main, 'redeem'), 'cd-redeem-note')), '每点价值为估算，实际取决于兑换的项目', '每点的价值写着数：展开以后先说一句是估算');
    // 怎么攒点：倍数从大到小，只写着 other 的放最后
    const earn = secOf(main, 'earn');
    const prog = program('marriott');
    assert.equal(text(byCls(earn, 'cd-prog')), ltext(prog.name, 'zh-Hans'));
    const cpp = fid(earn, 'cd-cpp');
    assert.equal(text(cpp), '按每点 0.45¢ 算', '演示数据的设置把万豪改成了 0.45¢');
    assert.equal(cpp.attrs.href, '#/settings/values');
    await cpp.click();
    assert.deepEqual(env.navs, ['/settings/values']);
    const rows = allCls(earn, 'cd-earn-row');
    assert.deepEqual(rows.map(r => text(byCls(r, 'cd-rate'))), ['14x', '10x', '7x', '3x']);
    assert.equal(text(byCls(rows[0], 'cd-earn-cats')), t('cat.marriott'));
    assert.equal(text(byCls(rows[0], 'cd-earn-note')), '万豪旗下酒店');
    assert.equal(text(byCls(rows[0], 'cd-cents')), '每美元约 6.3¢');
    assert.equal(text(byCls(rows[1], 'cd-earn-cats')), t('cat.portal') + ' 只在指定渠道');
    assert.equal(text(byCls(rows[1], 'cd-cents')), '每美元约 4.5¢');
    assert.equal(text(byCls(rows[2], 'cd-earn-cats')), t('cat.flights') + '、' + t('cat.dining'));
    assert.equal(text(byCls(rows[2], 'cd-earn-note')), '每年 $50,000 以内');
    // 怎么花点：真实资料的条数和第一条
    const redeem = secOf(main, 'redeem');
    const ways = allCls(redeem, 'cd-rd');
    assert.equal(ways.length, prog.redeem.length);
    assert.equal(text(byCls(ways[0], 'cd-rd-name')), ltext(prog.redeem[0].name, 'zh-Hans'));
    assert.equal(text(byCls(ways[0], 'cd-rd-val')), ltext(prog.redeem[0].value, 'zh-Hans'));
    assert.equal(text(byCls(secOf(main, 'tips'), 'cd-prose')), '积分用来订房');
    const rules = secOf(main, 'rules');
    assert.equal(text(rules.querySelector('h2')), 'Amex 的申卡规则');
    assert.equal(byCls(rules, 'cd-bullets').children.length, issuer('amex').rules.length);
    // 每条前面标是哪一种（真实资料：只比标签，不写死规则的内容）
    assert.deepEqual(allCls(rules, 'cd-rule-kind').map(text), issuer('amex').rules.map(r => t('card.rule.' + r.kind)));
    assert.equal(text(byCls(rules, 'cd-rule-text')), ltext(issuer('amex').rules[0].text, 'zh-Hans'));
    // 笔记原样、提醒（今年的日期不写年份）
    assert.equal(text(byCls(secOf(main, 'notes'), 'cd-notes')), '每个月的餐饮额度记得用；周年房券别忘了在一年内用掉。');
    const rem = byCls(secOf(main, 'rem'), 'rem-item');
    assert.deepEqual([text(byCls(rem, 'rem-txt')), text(byCls(rem, 'rem-when')), text(byCls(rem, 'rem-rel'))], ['年费扣之前打电话问挽留优惠', '12月28日', '还有 25 天']);
    assert.ok(!cls(rem, 'due'), '还没到');
    // 最下面「资料来源与核对详情」（收起来的）：这张卡、积分计划、发卡行各写各的；出处只认 http / https，显示域名，新标签页打开
    const foot = byCls(main, 'cd-foot');
    assert.equal(text(foot.querySelector('summary')), '资料来源与核对详情·部分已联网核对');
    assert.deepEqual(detOf(main, 0).filter(x => !x.startsWith('发卡银行：')), ['这张卡', '资料核对于 2026年11月20日', '出处：americanexpress.com']);
    assert.deepEqual(detOf(main, 1).slice(0, 2), ['积分计划：' + ltext(program('marriott').name, 'zh-Hans'), '尚未联网核对；以官网和条款为准。']);
    assert.deepEqual(detOf(main, 2).slice(0, 2), ['发卡行规则：Amex', '尚未联网核对；以官网和条款为准。']);
    const links = all(allCls(foot, 'cd-det-part')[0], el => el.tag === 'a');
    assert.equal(links.length, 1, 'javascript: 的不画');
    assert.deepEqual([text(links[0]), links[0].attrs.target, links[0].attrs.rel], ['americanexpress.com', '_blank', 'noopener noreferrer']);
    assert.match(links[0].attrs.href, /^https:\/\/www\.americanexpress\.com\//);
    // 没核对过的卡：写截至哪个月
    const m2 = env.mount('c_demo_hyatt');
    assert.deepEqual(detOf(m2, 0).filter(x => !x.startsWith('发卡银行：')), ['这张卡', '资料截至 2026年6月，尚未联网核对'], '内部的官方清单对照不写在页面上');
    assert.equal(statusOf(m2), '未联网核对，以官网为准', '没核对过：照实说');
    // 资料库里这张卡没有权益说明：目录里不画说明那几行（只有福利本身）
    assert.equal(all(m2, el => /^ent-c_demo_hyatt-perk:/.test(String(el.dataset?.fid || ''))).length, 0, '没有权益说明不画');
    // 积分计划、发卡行规则也核对完整了：才说「已联网核对」；积分计划最近一次没核对完的照样算部分
    const ok = { ok: '2026-11-20', at: '2026-11-20', result: 'ok', open: [] };
    useSharedChecks({ 'program:marriott': ok, 'issuer:amex': ok });
    assert.equal(statusOf(env.mount('c_demo_brilliant')), '已联网核对');
    useSharedChecks({ 'program:marriott': { ...ok, at: '2026-12-01', result: 'partial' }, 'issuer:amex': ok });
    assert.equal(statusOf(env.mount('c_demo_brilliant')), '部分已联网核对');
  } finally { env.done(); useSharedChecks(); }
});

test('开卡奖励进行中（World of Hyatt）：进度条、已花多少、还差多少和截止；「更新已花」（写错了不存、10 秒内能撤销）', async () => {
  const env = setup();
  try {
    let main = env.mount('c_demo_hyatt');
    assert.deepEqual(allCls(byCls(main, 'cd-pills'), 'pill').map(p => [text(p), cls(p, 'pill-warn')]), [['刚开卡消费中', true]]);
    let sub = secOf(main, 'sub');
    assert.equal(text(byCls(sub, 'cd-offer')), '30k Hyatt Points');
    assert.equal(text(byCls(sub, 'cd-req')), '开卡 3 个月内消费 $3,000');
    const m = byCls(sub, 'meter');
    assert.deepEqual([m.attrs['aria-valuenow'], m.attrs['aria-valuemax'], m.attrs['aria-label']], ['1850', '3000', '开卡奖励的消费：已花 $1,850，要求 $3,000']);
    assert.equal(text(byCls(sub, 'cd-spent')), '已花 $1,850 / $3,000');
    assert.equal(text(byCls(sub, 'cd-state')), '还差 $1,150，2027年1月20日截止（还有 48 天）');
    assert.ok(cls(byCls(sub, 'cd-state'), 'active'));
    assert.equal(text(fid(sub, 'cd-spent')), '更新已花');
    assert.equal(text(fid(sub, 'cd-got')), '标记为已到账');
    // 更新已花
    await fid(sub, 'cd-spent').click();
    const sh = env.sheet();
    assert.equal(sh.title, '更新已花');
    const input = fid(sh.el, 'cd-spent-in');
    assert.equal(input.value, '1850');
    assert.equal(input.attrs.inputmode, 'decimal');
    assert.equal(text(byCls(sh.el, 'f-help')), '开卡 3 个月内消费 $3,000');
    assert.equal(globalThis.document.activeElement, input);
    await type(input, '两千');
    await fid(sh.el, 'cd-spent-save').click();
    assert.equal(env.sheets.length, 1, '写错了不关');
    assert.equal(text(byCls(sh.el, 'f-err')), '请填写金额，例如 1850 或 $1,850.50');
    assert.equal(card('c_demo_hyatt').sub.spent, 1850, '没改');
    await type(input, '$2,500');
    assert.equal(byCls(sh.el, 'f-err').hidden, true);
    // 回车也是保存
    for (const fn of input.events.keydown) fn({ key: 'Enter', preventDefault() {} });
    assert.equal(env.sheets.length, 0);
    assert.equal(card('c_demo_hyatt').sub.spent, 2500);
    assert.equal(state.peekUndo(), '已花金额改为 $2,500');
    await settle();
    sub = secOf(env.main, 'sub');
    assert.equal(text(byCls(sub, 'cd-spent')), '已花 $2,500 / $3,000');
    assert.equal(text(byCls(sub, 'cd-state')), '还差 $500，2027年1月20日截止（还有 48 天）');
    // 清空 = 没记
    await fid(sub, 'cd-spent').click();
    await type(fid(env.sheet().el, 'cd-spent-in'), '');
    await fid(env.sheet().el, 'cd-spent-save').click();
    assert.equal(card('c_demo_hyatt').sub.spent, null);
    assert.equal(state.peekUndo(), '已清空已花金额');
    // 钱花够了：「消费已达标，等奖励到账」、进度条变绿
    state.mutate(s => { s.data.cards.c_demo_hyatt = { ...card('c_demo_hyatt'), sub: { ...card('c_demo_hyatt').sub, spent: 3200 } }; });
    await settle();
    sub = secOf(env.main, 'sub');
    assert.equal(text(byCls(sub, 'cd-state')), '消费已达标，等奖励到账');
    assert.ok(cls(byCls(sub, 'meter'), 'meter-ok'));
  } finally { env.done(); }
});

test('「标记为已到账」：今天到账、刚开卡消费中改成正常持卡（10 秒内能撤销）；按钮没了，焦点放在「哪天到账」那一句', async () => {
  const env = setup();
  try {
    const main = env.mount('c_demo_hyatt');
    const got = fid(main, 'cd-got');
    got.focus();
    await got.click();
    const c = card('c_demo_hyatt');
    assert.deepEqual([c.sub.paid, c.sub.got, c.status], ['yes', DEMO_DAY, 'active']);
    assert.equal(state.peekUndo(), '开卡奖励标记为已到账');
    await settle();
    const sub = secOf(env.main, 'sub');
    assert.equal(text(byCls(sub, 'cd-state')), '2026年12月3日到账');
    assert.equal(fid(sub, 'cd-got'), null);
    assert.equal(byCls(sub, 'meter'), undefined);
    assert.equal(globalThis.document.activeElement, fid(env.main, 'cd-sub-state'));
    assert.deepEqual(allCls(byCls(env.main, 'cd-pills'), 'pill').map(text), ['正常持卡'], '状态跟着变');
    // 撤销：回到进行中
    state.undo();
    await settle();
    assert.ok(fid(env.main, 'cd-got'));
  } finally { env.done(); }
});

test('商业卡（Ink）：5/24 不计入（绿）、卡种商业卡；开卡奖励过了截止还没标到账（琥珀色），钱花够了进度条是绿的', () => {
  const env = setup();
  try {
    const main = env.mount('c_demo_ink');
    const f = factsOf(main);
    assert.equal(f['Chase 5/24'], '商业卡（不计入 5/24）');
    assert.ok(cls(byCls(factEl(main, 'Chase 5/24'), 'pill'), 'pill-ok'));
    assert.equal(f['卡种'], '商业卡');
    assert.equal(f['年费'], '免年费', '跟着资料库的写一句');
    const sub = secOf(main, 'sub');
    const st = byCls(sub, 'cd-state');
    assert.equal(text(st), '2026年11月24日截止，还没标记到账');
    assert.ok(cls(st, 'missed'));
    assert.ok(find(st, el => cls(el, 'ic-alert')));
    assert.ok(cls(byCls(sub, 'meter'), 'meter-ok'));
    assert.ok(fid(sub, 'cd-got'), '还能标记到账');
    // 没有福利：说一句，「添加自定义福利」照样在；没有「管理」
    assert.equal(allCls(secOf(main, 'ben'), 'cd-ben').length, 0); assert.ok(fid(main, 'ent-mode-all'), '没有额度仍可查看完整权益');
    assert.ok(fid(main, 'cd-add-x'));
    assert.equal(fid(main, 'cd-manage'), null);
  } finally { env.done(); }
});

test('AU 副卡：5/24 琥珀色（系统计入，可以打 Recon）加上出坑日；卡种 AU 副卡；最上面多一个「AU」；没写开卡奖励就没有那一节', () => {
  const env = setup();
  try {
    const main = env.mount('c_demo_aeroplan_au');
    assert.equal(text(main.querySelector('h1')), 'Aeroplan (AU)', '自己起的名字');
    assert.deepEqual(allCls(byCls(main, 'cd-pills'), 'pill').map(text), ['正常持卡', 'AU']);
    const s = factEl(main, 'Chase 5/24');
    assert.equal(text(byCls(s, 'pill')), 'AU 副卡（系统计入，申卡时可打 Recon 人工剔除）');
    assert.ok(cls(byCls(s, 'pill'), 'pill-warn'));
    assert.equal(text(s.querySelector('small')), '2027年10月6日出坑');
    assert.equal(factsOf(main)['卡种'], 'AU 副卡 · 家人的主卡', 'AU 后面写的字跟在卡种后面');
    assert.equal(factsOf(main)['年费'], '免年费', 'AU 卡写了年费 0');
    assert.equal(secOf(main, 'sub'), null);
  } finally { env.done(); }
});

test('关掉的卡（Delta Platinum）：灰卡面、已关卡、关卡日期、持卡多久算到关卡那天；福利不再追踪，只淡淡地列出以前用过的（点了能改）；不写下次扣年费', async () => {
  const env = setup({ seed: seedDemo(s => {
    s.data.usage.u_t1 = { id: 'u_t1', createdAt: 1, updatedAt: 1, card: 'c_demo_deltaplat', benefit: 'dining', date: '2025-06-03', amount: 10, note: '' };
    s.data.usage.u_t2 = { id: 'u_t2', createdAt: 2, updatedAt: 2, card: 'c_demo_deltaplat', benefit: 'dining', date: '2026-01-15', amount: 7.5, note: '' };
  }) });
  try {
    const main = env.mount('c_demo_deltaplat');
    assert.ok(cls(byCls(main, 'cface'), 'closed'));
    const pills = allCls(byCls(main, 'cd-pills'), 'pill');
    assert.deepEqual(pills.map(p => [text(p), cls(p, 'pill-muted')]), [['已关卡', true]]);
    const f = factsOf(main);
    assert.equal(f['开卡'], '2025年2月17日持卡 1 年');
    assert.equal(f['关卡'], '2026年3月2日');
    assert.equal(f['年费'], '$325', '关掉的卡不再扣：不写下次哪天');
    assert.equal(f['Chase 5/24'], '计入 5/24（2027年2月17日出坑，还剩 2 个月）', '关掉的卡照样算 5/24');
    const ben = secOf(main, 'ben');
    assert.equal(text(byCls(ben, 'cd-note')), '已关卡，福利不再追踪。');
    assert.equal(fid(main, 'cd-manage'), null);
    assert.equal(fid(main, 'cd-add-x'), null);
    assert.equal(bens(main).length, 0);
    assert.deepEqual(allCls(ben, 'cd-past-row').map(r => [text(byCls(r, 'cd-past-name')), text(byCls(r, 'cd-past-when'))]), [
      ['餐饮额度', '2026年1月15日 · $7.50'],
      ['餐饮额度', '2025年6月3日 · $10'],
    ]);
    // 点一笔打开那一项的面板（以前每一期、记错日子的都能改、能删）
    const past = fid(main, 'past-u_t2');
    assert.equal(past.tag, 'button');
    await past.click();
    assert.deepEqual(env.usage.at(-1).slice(1, 3), ['c_demo_deltaplat', 'dining']);
  } finally { env.done(); }
});

test('提醒：和账户页同一个样子——没做完的在前（到了的琥珀色写「今天」「过了 N 天」），做完的划掉放后面（读屏念「已完成」）；没有笔记、提醒就不画那两节', () => {
  const env = setup({ seed: seedDemo(s => {
    s.data.cards.c_demo_flex = { ...s.data.cards.c_demo_flex, reminders: [
      { key: 'r_a', date: '2027-03-01', text: '降级成 Freedom Flex', done: false },
      { key: 'r_b', date: '2026-11-01', text: '问挽留', done: true },
      { key: 'r_c', date: '2026-12-01', text: '换绑 Apple Pay', done: false },
    ] };
  }) });
  try {
    const main = env.mount('c_demo_flex');
    const rows = allCls(secOf(main, 'rem'), 'rem-item');
    assert.deepEqual(rows.map(r => [text(byCls(r, 'rem-when')), text(byCls(r, 'rem-txt')), byCls(r, 'rem-rel') ? text(byCls(r, 'rem-rel')) : null, cls(r, 'due'), cls(r, 'done')]), [
      ['12月1日', '换绑 Apple Pay', '过了 2 天', true, false],
      ['2027年3月1日', '降级成 Freedom Flex', '还有 88 天', false, false],
      ['11月1日', '问挽留', null, false, true],
    ]);
    assert.equal(text(byCls(rows[2], 'sr-only')), '（已完成）', '做完了：读屏念');
    assert.equal(secOf(main, 'rem').querySelector('ul').attrs['aria-label'], '提醒');
    assert.equal(secOf(main, 'notes'), null);
    assert.equal(secOf(env.mount('c_demo_double'), 'rem'), null);
  } finally { env.done(); }
});

test('卡不在了：地址错的、打开着时别的设备删掉了 → 回「信用卡」（换掉这一格历史）并提示', async () => {
  const env = setup();
  try {
    const gone = env.mount('c_nope');
    assert.equal(gone.children.length, 0);
    assert.equal(env.handle, null);
    await settle();
    assert.deepEqual(env.navs, ['replace:/cards']);
    assert.deepEqual(env.toasts.map(x => x.msg), ['这张卡已不存在（可能已在其他设备上删除）。']);
    // 打开着的时候被删掉了
    env.navs.length = 0; env.toasts.length = 0;
    env.mount('c_demo_brilliant');
    // 别的设备一分钟前删的（不是自己刚删、还能撤销的）：提示
    state.mutate(s => { s.data.cards.c_demo_brilliant = deletedRecord(s.data.cards.c_demo_brilliant, Date.now() - 60_000); });
    await settle();
    assert.deepEqual(env.navs, ['replace:/cards']);
    assert.equal(env.toasts.length, 1);
    // 再变一次也只走一次
    state.mutate(s => { s.data.cards.c_demo_flex = { ...s.data.cards.c_demo_flex, notes: '改一下' }; });
    await settle();
    assert.deepEqual(env.navs, ['replace:/cards']);
    // 「更新已花」开着的时候卡被删了：面板一起关掉
    env.navs.length = 0;
    const main = env.mount('c_demo_hyatt');
    await fid(main, 'cd-spent').click();
    assert.equal(env.sheets.length, 1);
    state.mutate(s => { s.data.cards.c_demo_hyatt = deletedRecord(s.data.cards.c_demo_hyatt); });
    await settle();
    assert.equal(env.sheets.length, 0);
    assert.deepEqual(env.navs, ['replace:/cards']);
    // 离开这一页（app 清理页面）时开着的面板也关掉
    const m3 = env.mount('c_demo_store');
    await fid(m3, 'cd-add-x').click();
    assert.equal(env.sheets.length, 1);
    env.handle.cleanup();
    assert.equal(env.sheets.length, 0);
  } finally { env.done(); }
  // 刚在编辑页删掉、按后退回到这一页（还在 10 秒的撤销时间里）：悄悄回去，不提示（不然把带「撤销」的提示条顶掉；账户页一样）
  const env2 = setup({ seed: seedDemo(s => { s.data.cards.c_demo_brilliant = deletedRecord(s.data.cards.c_demo_brilliant, Date.now() - 2000); }) });
  try {
    env2.mount('c_demo_brilliant');
    await settle();
    assert.deepEqual(env2.navs, ['replace:/cards']);
    assert.deepEqual(env2.toasts, []);
  } finally { env2.done(); }
});

test('返回和编辑：返回走 ctx.back（直接打开的回「信用卡」），编辑在点按里就换页', async () => {
  const env = setup();
  try {
    const main = env.mount('c_demo_brilliant');
    await byCls(main, 'back').click();
    await fid(main, 'cd-edit').click();
    assert.deepEqual(env.navs, ['back:/cards', '/c/c_demo_brilliant/edit']);
  } finally { env.done(); }
});

test('English、繁體：每一节都跟着语言写（没有漏掉的文案键）', (tc) => {
  const ok = { ok: '2026-11-20', at: '2026-11-20', result: 'ok', open: [] };
  useSharedChecks({ 'program:marriott': ok, 'issuer:amex': ok });
  tc.after(() => useSharedChecks());
  for (const lang of ['en', 'zh-Hant-TW']) {
    const env = setup({ lang });
    try {
      for (const id of ['c_demo_brilliant', 'c_demo_hyatt', 'c_demo_store', 'c_demo_aeroplan_au', 'c_demo_ink', 'c_demo_deltaplat']) {
        const main = env.mount(id);
        assert.deepEqual(rawKeys(main), [], `${lang} ${id}`);
        assert.doesNotMatch(text(main), /undefined|NaN|null|\{\w+\}/, `${lang} ${id}`);
      }
      const main = env.mount('c_demo_brilliant');
      if (lang === 'en') {
        assert.equal(text(secOf(main, 'facts').querySelector('h2')), 'Details');
        assert.equal(factsOf(main)['Opened'], 'Jan 9, 2025Held 1 year, 10 months');
        assert.equal(factsOf(main)['Annual fee'], '$550next around Jan 9, 2027');
        assert.equal(bens(main)[0][2], 'Monthly · Resets Jan 1, 2027 · in 29 days');
        assert.equal(text(fid(main, 'cd-cpp')), 'Valued at 0.45¢ a point');
        assert.equal(text(byCls(main, 'cd-src')), 'Sources: americanexpress.com', '英文用半角的冒号');
        assert.equal(text(secOf(main, 'ent-travel').querySelector('h3')), 'Memberships & travel perks');
        assert.equal(text(byCls(main, 'cd-foot').querySelector('summary')), 'Sources and check details·Checked online');
      } else {
        assert.equal(factsOf(main)['開卡'], '2025年1月9日持卡 1 年 10 個月');
        assert.equal(text(secOf(main, 'rules').querySelector('h2')), 'Amex 的申請規則');
        assert.deepEqual(detOf(main, 0).slice(0, 2), ['這張卡', '資料核對於 2026年11月20日']);
        assert.equal(text(secOf(main, 'ent-travel').querySelector('h3')), '會員與旅遊禮遇');
      }
    } finally { env.done(); }
  }
});

test('返现卡的加成（Preferred Rewards 这种）：资料写 +50%，攒点那一节说一句已经算上，返现 2% 加成以后每美元约 3¢；没有加成的返现卡不另外写', () => {
  const env = setup({ seed: seedDemo(s => {
    s.data.cards.c_t_boost = { ...s.data.cards.c_demo_double, id: 'c_t_boost', ending: '5000', boost: 50 };
  }) });
  try {
    let main = env.mount('c_t_boost');
    assert.equal(factsOf(main)['加成'], '+50%');
    const earn = secOf(main, 'earn');
    const leads = allCls(earn, 'cd-lead').map(text);
    assert.deepEqual(leads, [ltext(program('cash').name, 'zh-Hans') + ' · 返现按现金计：1% 等于每美元 1¢', '已计入 +50% 的加成']);
    assert.equal(fid(earn, 'cd-cpp'), null, '返现的估值不能改：不放去设置的链接');
    const row = byCls(earn, 'cd-earn-row');
    assert.deepEqual([text(byCls(row, 'cd-rate')), text(byCls(row, 'cd-cents'))], ['2%', '每美元约 3¢']);
    main = env.mount('c_demo_double');
    assert.equal(byCls(secOf(main, 'earn'), 'cd-cents'), undefined, '返现 2% 就是每美元 2¢：不重复写');
    assert.equal(allCls(secOf(main, 'earn'), 'cd-lead').length, 1);
    assert.equal(factsOf(main)['加成'], undefined);
  } finally { env.done(); }
});

test('没填开卡日期：按卡年的福利说要先填开卡日期（不写还剩、不画进度条）；5/24 不知道；年费不写下次哪天，写缺什么（开卡日期或卡年从哪天开始）', () => {
  const env = setup({ seed: seedDemo(s => {
    s.data.cards.c_t_nodate = { ...s.data.cards.c_demo_brilliant, id: 'c_t_nodate', openDate: '', anniv: '', reminders: [], sub: { ...s.data.cards.c_demo_brilliant.sub, offer: '' , spend: null } };
  }) });
  try {
    const main = env.mount('c_t_nodate');
    const f = factsOf(main);
    assert.equal(f['开卡'], undefined);
    assert.equal(f['年费'], '$550扣费日待补：填开卡日期或「卡年从哪天开始」');
    assert.equal(f['Chase 5/24'], '缺开卡日期');
    assert.ok(cls(byCls(factEl(main, 'Chase 5/24'), 'pill'), 'pill-muted'));
    const fna = fid(main, 'ben-fna');
    assert.equal(text(byCls(fna, 'cd-ben-sub')), '每个卡年 · 填写开卡日期后才能按卡年计算');
    assert.equal(byCls(fna, 'cd-ben-left'), undefined);
    assert.equal(byCls(fna, 'meter'), undefined);
    assert.equal(secOf(main, 'sub'), null, '没写开卡奖励');
  } finally { env.done(); }
});

test('4 年一次（Global Entry）：用过的写哪天起又能用（右边「已用过」），没用过的「随时可用」；一次性的只写一次性', () => {
  const env = setup({ seed: seedDemo(s => {
    s.data.usage.u_t_ge = { id: 'u_t_ge', createdAt: 1, updatedAt: 1, card: 'c_demo_aeroplan_au', benefit: 'ge', date: '2025-03-01', amount: 120, note: '' };
  }) });
  try {
    let main = env.mount('c_demo_aeroplan_au');
    assert.deepEqual(bens(main), [
      ['Global Entry 额度', t('ben.used4y'), '每 4 年一次 · 2029年3月1日起可再次使用'],
      ['开卡礼', '剩 $100', '一次性'],
    ]);
    assert.ok(cls(byCls(fid(main, 'ben-ge'), 'cd-ben-left'), 'done'), '在等 4 年的用不了：字淡');
    main = env.mount('c_demo_flex');
    assert.deepEqual(bens(main), [['Global Entry 额度', '剩 $100', '每 4 年一次 · 随时可用']]);
  } finally { env.done(); }
});

test('这两页的源码、文案、样式里没有坏掉的字（U+FFFD：编辑时编码出错留下的）', () => {
  for (const f of ['../src/views/card.js', '../src/views/cards.js', '../src/strings/cards.js', '../css/cards.css']) {
    const src = readFileSync(new URL(f, import.meta.url), 'utf8');
    assert.ok(!src.includes('\uFFFD'), f);
  }
});

test('可能有的福利（只有部分持卡人才有：某一批开户的、限时活动）：先列在「可能有的福利」里，点「我的卡有」才开始追踪（能撤销）；说没有的收起来，能改回；关掉的卡不列', async () => {
  useCatalog(catalog.map(p => (p.id !== 'amex-delta-platinum' ? p : { ...p, benefits: [
    ...p.benefits,
    { key: 'promo', name: L('Holiday promo', '节日活动额度', '節日活動額度'), value: 25, period: 'once', who: 'promo', from: '2026-11-01', until: '2026-12-31',
      cond: L('Enroll first', '要先登记', '要先登記') },
    { key: 'cohort', name: L('Airline credit', '航空额度', '航空額度'), value: 50, period: 'half', who: 'cohort', cond: L('New accounts from 2026', '2026 年起开户的', '2026 年起開戶的') },
  ] })));
  const env = setup({ seed: seedDemo(s => { s.data.cards.c_demo_deltaplat = { ...s.data.cards.c_demo_deltaplat, status: 'active', closeDate: '' }; }) });
  try {
    let main = env.mount('c_demo_deltaplat');
    const maybe = secOf(main, 'ben');
    assert.equal(fid(main, 'ent-mode-all').attrs['aria-pressed'], 'true');
    assert.ok(fid(maybe, 'opt-yes-promo'));assert.ok(fid(maybe, 'opt-yes-cohort'));
    assert.match(text(fid(main, 'ben-promo')), /适用资格待确认/);
    assert.match(text(fid(main, 'ben-promo').parentNode), /要先登记/);
    await fid(main, 'opt-yes-promo').click();await settle();main=env.main;
    assert.equal(state.getState().data.cards.c_demo_deltaplat.opt.promo, true);
    assert.match(text(fid(main, 'ben-promo')), /剩 \$25/);
    await fid(main, 'opt-no-cohort').click();await settle();main=env.main;
    assert.equal(state.getState().data.cards.c_demo_deltaplat.opt.cohort, false);
    assert.match(text(fid(main, 'ben-cohort')), /已标记不适用/);
    assert.ok(fid(main, 'opt-back-cohort'), '全部目录可改回资格');
    await fid(main, 'opt-back-cohort').click();await settle();
    assert.equal(state.getState().data.cards.c_demo_deltaplat.opt.cohort, true);
    // 关掉的卡：不再问资格、不画目录（只列以前用过的）
    state.mutate(s => { s.data.cards.c_demo_deltaplat = { ...s.data.cards.c_demo_deltaplat, status: 'closed' }; });
    await settle();
    for (const f of ['opt-yes-promo', 'opt-no-cohort', 'opt-back-cohort', 'ent-mode-all', 'ben-cohort']) assert.equal(fid(env.main, f), null, f);
  } finally { env.done(); useCatalog(catalog); }
});

test('最下面：最近一次成功核对的日子照旧写；之后那一次没核对成功的说哪几项没确认（网页打不开、条款不明确）；资料变动列出改了什么', () => {
  useCatalog(catalog.map(p => (p.id !== 'amex-marriott-brilliant' ? p : { ...p,
    check: { ok: '2026-11-20', at: '2026-12-01', result: 'partial', open: [{ what: 'benefit:dining', why: 'unclear' }, { what: 'fee', why: 'conflict' }] },
    changes: [{ date: '2026-07-01', what: L('Annual fee $450 → $550', '年费 $450 → $550', '年費 $450 → $550') }] })));
  const env = setup();
  try {
    const main = env.mount('c_demo_brilliant');
    assert.deepEqual(detOf(main, 0).slice(1, 3), ['资料核对于 2026年11月20日', '2026年12月1日核对时有几项未确认 待确认：福利「餐饮额度」（条款不明确）、年费（说法不一致）']);
    assert.deepEqual(all(secOf(main, 'catchanges'), el => cls(el, 'cd-change')).map(text), ['2026年7月1日年费 $450 → $550']);
  } finally { env.done(); }
  useCatalog(catalog.map(p => (p.id !== 'amex-delta-platinum' ? p : { ...p, verified: '', check: { ok: '', at: '2026-12-03', result: 'failed', open: [{ what: 'page', why: 'blocked' }] } })));
  const env2 = setup({ lang: 'en' });
  try {
    assert.deepEqual(detOf(env2.mount('c_demo_deltaplat'), 0).slice(1, 3), ['Details as of Jun 2026, never checked successfully', 'Online check on Dec 3, 2026 did not succeed To confirm: web page (couldn\'t open)'],
      '没成功过：截至几月的资料、还没核对成功过（不说「还没联网核对」），另外说那一次没成功');
  } finally { env2.done(); useCatalog(catalog); }
});

test('开卡奖励写了「要求」：那一行就是自己写的（以前带「要求：」的不重复），没写才按消费、期限拼一句；以前存的条件原文、Notion 原文都不显示', () => {
  const env = setup({ seed: seedDemo(s => {
    Object.assign(s.data.cards.c_demo_brilliant.sub, { req: '要求：开卡 6 个月内消费 $6,000，再加一笔海外消费', terms: '100k Marriott Bonvoy Points (要求: 开卡 6 个月内消费 $6,000)' });
    s.data.cards.c_demo_brilliant.src = { from: 'notion', row: { 'Card Name': '编的旧整行' } };
  }) });
  try {
    const main = env.mount('c_demo_brilliant');
    const sub = secOf(main, 'sub');
    assert.deepEqual([text(byCls(sub, 'req-h')), text(byCls(sub, 'req-text'))], ['要求', '开卡 6 个月内消费 $6,000，再加一笔海外消费'], '小标题单独一行，不和自己写的字拼在一起');
    assert.ok(!main.textContent.includes('编的旧') && !main.textContent.includes('(要求:'), '旧的原文不显示');
    assert.equal(main.querySelector('#sec-src'), null);
    assert.equal(byCls(main, 'rv-req'), undefined, '自己写过「要求」、原文拿得准：不问');
  } finally { env.done(); }
});

test('开卡奖励里自己记的：依据（https 的是新标签页打开的链接）、条款的持有要求和原话、附带的权益（还有几天 / 已结束）；笔记里的建议有「编辑笔记」，焦点给「策略与笔记」', async () => {
  const env = setup({ seed: seedDemo(s => {
    const c = s.data.cards.c_demo_hyatt;
    Object.assign(c.sub, { ref: 'https://example.com/hyatt-terms', holdMonths: 12, holdNote: '编的：一年内关卡会收回奖励',
      perks: [...c.sub.perks, { key: 'op_demo_old', name: '编的已结束', months: null, days: null, until: '2026-11-01' }] });
    c.notes = '编的笔记：已消费满 $3,000';
  }) });
  try {
    const main = env.mount('c_demo_hyatt');
    const sub = secOf(main, 'sub');
    const a = byCls(sub, 'offer-ref-a');
    assert.deepEqual([text(byCls(sub, 'offer-ref').children[0]), a.attrs.href, a.attrs.target, a.attrs.rel], ['依据：', 'https://example.com/hyatt-terms', '_blank', 'noopener noreferrer']);
    assert.equal(text(byCls(sub, 'offer-hold')), '条款要求持有 12 个月：2027年10月20日前关闭可能被追回奖励编的：一年内关卡会收回奖励');
    assert.equal(text(byCls(sub, 'offer-perks-h')), '附带的权益');
    assert.deepEqual(sub.querySelectorAll('.offer-perk').map(li => [text(li.children[0]), text(li.children[1]), cls(li, 'ended')]),
      [['前 2 个月餐饮多给 2 倍', '12月20日结束（还有 17 天）', false], ['编的已结束', '11月1日已结束', true]]);
    const hint = byCls(sub, 'rv-hint');
    assert.equal(text(byCls(hint, 'rv-label')), '笔记里写着：');
    const notes = find(hint, el => el.dataset && /-notes$/.test(el.dataset.fid || ''));
    assert.equal(text(notes), '编辑笔记');
    assert.equal(notes.attrs.href, '#/c/c_demo_hyatt/edit?focus=notes');
    await notes.fire('click');
    assert.equal(env.navs.at(-1), '/c/c_demo_hyatt/edit?focus=notes');
  } finally { env.done(); }
});

test('以前导入的卡、原文里的要求拿不准：开卡奖励里问一次——「补进要求」写进去、不再问（能撤销）', async () => {
  const env = setup({ seed: seedDemo(s => {
    const sub = { ...s.data.cards.c_demo_brilliant.sub, terms: '编的条件：开卡 6 个月内消费 $6,000，还要绑一张编的会员卡' };
    delete sub.req;
    s.data.cards.c_demo_brilliant = normalizeRecord('cards', { ...s.data.cards.c_demo_brilliant, sub });
  }) });
  try {
    let main = env.mount('c_demo_brilliant');
    const row = byCls(secOf(main, 'sub'), 'rv-req');
    assert.equal(text(byCls(row, 'rv-label')), '以前导入的条件原文里写着这些要求，「要求」里还没有：');
    assert.equal(text(byCls(row, 'rv-quote')), '编的条件：开卡 6 个月内消费 $6,000，还要绑一张编的会员卡');
    assert.equal(fid(row, 'rq-c_demo_brilliant-edit').attrs.href, '#/c/c_demo_brilliant/edit?focus=req');
    await fid(row, 'rq-c_demo_brilliant-use').click();
    await settle();
    main = env.main;
    assert.equal(text(byCls(secOf(main, 'sub'), 'req-text')), '编的条件：开卡 6 个月内消费 $6,000，还要绑一张编的会员卡');
    assert.equal(byCls(main, 'rv-req'), undefined, '补过了不再问');
  } finally { env.done(); }
});

test('按每笔合格预订算的福利（perUse）：右边「每笔最多 $100」，下面「按每笔合格预订 · 今年记了几笔」；不画进度条、不写还剩；点了打开记一笔', async () => {
  useCatalog(catalog.map(p => (p.id !== 'amex-marriott-brilliant' ? p : { ...p, benefits: [
    ...p.benefits, { key: 'stay', name: L('Stay credit', '编的住宿消费额度', '編的住宿消費額度'), value: 100, period: 'perUse' },
  ] })));
  const env = setup({ seed: seedDemo(s => {
    s.data.usage.u_stay1 = { id: 'u_stay1', card: 'c_demo_brilliant', benefit: 'stay', date: '2026-10-02', amount: 80, note: '', createdAt: 1, updatedAt: 1 };
    s.data.usage.u_stay0 = { id: 'u_stay0', card: 'c_demo_brilliant', benefit: 'stay', date: '2025-08-05', amount: 100, note: '', createdAt: 1, updatedAt: 1 };
  }) });
  try {
    const main = env.mount('c_demo_brilliant');
    const row = bens(main).find(b => b[0] === '编的住宿消费额度');
    assert.deepEqual(row, ['编的住宿消费额度', '每笔最多 $100', '按每笔合格预订 · 今年记了 1 笔，共 $80'], '去年的那一笔不算进今年');
    const btn = fid(main, 'ben-stay');
    assert.equal(byCls(btn, 'meter'), undefined, '不画进度条：不是一年的额度');
    await btn.click();
    assert.deepEqual(env.usage.at(-1).slice(1, 3), ['c_demo_brilliant', 'stay']);
  } finally { env.done(); useCatalog(catalog); }
});

test('卡片页只给用得上的：内部的官方清单（钱夹不追踪、待补、待核对、对照了几项）不出现；有用的权益照样在「其他权益」里；会影响怎么用的「待确认」写在对应的福利、攒点、权益旁边；核对状态不因此改变', () => {
  const SRC = 'https://www.americanexpress.com/us/credit-cards/card/marriott-bonvoy-brilliant/';
  const it = (name, kind, local, status, note) => ({ name, src: SRC, kind, local, status, ...(note ? { note } : {}) });
  useCoverage({ 'card:amex-marriott-brilliant': { at: '2026-12-01', items: [
    it('Dining credit', 'credit', 'benefit:dining', 'mapped'), it('Platinum Elite', 'info', 'perk:0', 'info'),
    it('Made-up booking credit', 'perUse', '', 'untracked', L('Not a periodic credit', '不是定期额度', '不是定期額度')),
    it('Made-up lounge', 'info', '', 'missing'), it('Made-up delay cover', 'unknown', '', 'unconfirmed'),
  ] } });
  useCatalog(catalog.map(p => (p.id !== 'amex-marriott-brilliant' ? p : { ...p, verified: '',
    perks: [...p.perks, coverPerk(L('Made-up trip delay cover: up to $500 per trip', '编的行程延误险：每程最高 $500', '編的行程延誤險：每程最高 $500'))],
    check: { ok: '', at: '2026-12-01', result: 'partial', open: [{ what: 'benefit:dining', why: 'unclear' }, { what: 'coverage', why: 'partial' }] },
    pending: [
      { on: 'benefit:dining', text: L('which restaurants count', '哪些餐厅算在内', '哪些餐廳算在內') },
      { on: 'earn:1', text: L('the yearly cap period', '上限按哪一年算', '上限按哪一年算') },
      { on: 'perk:1', text: L('the full policy terms', '完整保单条件', '完整保單條件') },
      { on: 'perks', text: L('exclusions for the insurance perks', '保险类权益的除外条款', '保險類權益的除外條款') },
    ] })));
  const env = setup();
  try {
    const main = env.mount('c_demo_brilliant');
    const page = text(main);
    for (const internal of ['官方清单', '官方完整清单', '暂不追踪', '不是定期额度', '待补', '待核对', 'Made-up booking credit', 'Made-up lounge', 'Made-up delay cover']) assert.ok(!page.includes(internal), `不出现：${internal}`);
    assert.equal(byCls(main, 'cd-cov'), undefined);
    // 有用的权益照样在「其他权益」里；待确认写在那一项旁边，整节的写在最后
    assert.match(text(fid(main, 'ent-c_demo_brilliant-perk:0').parentNode), /白金会籍/);
    assert.match(text(fid(main, 'ent-c_demo_brilliant-perk:1').parentNode), /完整保单条件/);
    // 整节的待确认只写一次（完整目录最后），不挂到每一项上：会籍那一项没有「待确认」
    assert.equal(text(byCls(main, 'ent-card-pending')), '待确认：保险类权益的除外条款');
    assert.equal(allCls(main, 'ent-card-pending').length, 1);
    assert.doesNotMatch(text(fid(main, 'ent-c_demo_brilliant-perk:1').parentNode), /保险类权益的除外条款/);
    assert.doesNotMatch(text(fid(main, 'ent-c_demo_brilliant-perk:0').parentNode), /待确认/);
    assert.equal(text(byCls(fid(main, 'ben-dining').parentNode, 'ent-pending')), '待确认：哪些餐厅算在内');
    assert.equal(allCls(secOf(main, 'earn'), 'cd-pending').map(text).join('|'), '待确认：上限按哪一年算');
    // 隐藏内部清单不等于核对成功：短提示、详情照旧是「部分核对」，详情里不列官方清单对照这种内部项目
    assert.equal(statusOf(main), '部分已联网核对');
    assert.deepEqual(detOf(main, 0).slice(1, 3), ['尚未完整核对成功', '2026年12月1日核对时有几项未确认 待确认：福利「餐饮额度」（条款不明确）']);
    assert.deepEqual(rawKeys(main), []);
  } finally { env.done(); }
  for (const [lang, want] of [['en', 'To confirm: which restaurants count'], ['zh-Hant-TW', '待確認：哪些餐廳算在內']]) {
    const e = setup({ lang });
    try { assert.equal(text(byCls(fid(e.mount('c_demo_brilliant'), 'ben-dining').parentNode, 'ent-pending')), want); } finally { e.done(); }
  }
  useCatalog(catalog); useCoverage();
});

test('积分计划、发卡行自己的核对记录（几张卡共用，每周只核对一次）：框下面一句短提示，详情里写哪天、哪几项没确认、各自的出处；积分的过期规则、今天还在的限时活动', () => {
  const real = program('marriott');
  usePrograms({ ...REAL_PROGRAMS, marriott: { ...real, sources: ['https://example.com/made-up-terms'], promos: [
    { name: L('Made-up transfer bonus', '编的转点加成', '編的轉點加碼'), until: '2026-12-31', src: 'https://example.com/a' },
    { name: L('Old bonus', '已经结束的加成', '已經結束的加碼'), until: '2026-11-27', src: 'https://example.com/b' },
    { name: L('Later bonus', '还没开始的加成', '還沒開始的加碼'), from: '2027-01-01', until: '2027-02-10', src: 'https://example.com/c' },
  ] } });
  useSharedChecks({
    'program:marriott': { ok: '2026-12-01', at: '2026-12-01', result: 'ok', open: [] },
    'issuer:amex': { ok: '', at: '2026-12-02', result: 'failed', open: [{ what: 'page', why: 'blocked' }, { what: 'rule:1', why: 'unclear' }] },
  });
  const env = setup();
  try {
    const main = env.mount('c_demo_brilliant');
    assert.deepEqual([footOf(main, 'redeem'), footOf(main, 'rules')], [null, null], '各自的核对记录在详情里，不再写在框下面');
    assert.deepEqual(detOf(main, 1), ['积分计划：' + ltext(real.name, 'zh-Hans'), '2026年12月1日已联网核对。', '出处：example.com']);
    assert.equal(detOf(main, 2)[1], '2026年12月2日联网核对未成功（网页（无法打开）、第 2 条规则（条款不明确）），此前从未成功；以官网和条款为准。', '也不借卡的「截至几月」');
    assert.equal(detOf(main, 0)[1], '资料核对于 2026年11月20日', '卡的日子和积分计划、发卡行的分开');
    const redeem = secOf(main, 'redeem');
    assert.equal(text(byCls(redeem, 'cd-expiry-text')), ltext(real.expiry, 'zh-Hans'), '过期规则单独一段');
    assert.deepEqual(byCls(secOf(main, 'promos'), 'cd-promos').querySelector('ul').children.map(text), ['编的转点加成 到 2026年12月31日'], '过了的、还没开始的不列；有实际期限，单独一节、不跟着「怎么花点」收起来');
    assert.ok(!cls(secOf(main, 'promos'), 'fold'));
  } finally { env.done(); }
  useSharedChecks({ 'program:marriott': { ok: '2026-11-01', at: '2026-12-01', result: 'partial', open: [{ what: 'expiry', why: 'partial' }] } });
  const env2 = setup();
  try {
    const main = env2.mount('c_demo_brilliant');
    assert.equal(detOf(main, 1)[1], '2026年11月1日已联网核对；2026年12月1日的核对有几项未确认：过期规则（内容不完整）。', '成功的日子照旧写，之后没核对完的另外说');
  } finally { env2.done(); }
  const env3 = setup({ lang: 'en' });
  try {
    assert.equal(detOf(env3.mount('c_demo_brilliant'), 1)[1], 'Checked online Nov 1, 2026; the check on Dec 1, 2026 left some items unconfirmed: expiration rules (incomplete).');
  } finally { env3.done(); useSharedChecks(); usePrograms(); }
});

test('名字和发卡行：设置选了官方名称时大字写官方名称、自己起的另写一行（反过来也一样）；资料里发卡行那一格只写宣布了还没生效的换发卡行（预计的时间到了也不算换了），发卡银行全名在详情里（申请时记的只在编辑页）', async () => {
  const { setNameStyle } = await import('../src/core/cards.js');
  useCatalog(catalog.map(p => (p.id !== 'amex-marriott-brilliant' ? p : { ...p, bank: 'Made-up National Bank',
    transitions: [{ to: 'Other Made-up Bank, N.A.', announced: '2026-02-03', expected: L('About a year', '大约一年', '大約一年'), effective: '', src: ['https://example.com/news'] }] })));
  const env = setup({ seed: seedDemo(s => { Object.assign(s.data.cards.c_demo_brilliant, { name: '万豪那张', issuer: 'AmEx Bank' }); }) });
  try {
    const head = () => byCls(env.main, 'cd-head');
    let main = env.mount('c_demo_brilliant');
    assert.deepEqual([text(head().querySelector('h1')), text(byCls(head(), 'cd-alt'))], ['万豪那张', '官方名称：' + catalog.find(p => p.id === 'amex-marriott-brilliant').name]);
    // 自己写的「AmEx Bank」认得出是 Amex（aka）：跟随资料库，写的字留着当申请时记的（编辑页里看得到，详情不再重复写）
    assert.equal(factsOf(main)['发卡行'], 'American Express2026年2月3日正式宣布将换成 Other Made-up Bank, N.A.（预计：大约一年）；尚未生效，以正式通知为准');
    assert.deepEqual(detOf(main, 0).filter(x => x.startsWith('发卡银行') || x.startsWith('申请时记的')), ['发卡银行：Made-up National Bank']);
    setNameStyle('official');
    main = env.mount('c_demo_brilliant');
    assert.deepEqual([text(head().querySelector('h1')), text(byCls(head(), 'cd-alt'))], [catalog.find(p => p.id === 'amex-marriott-brilliant').name, '自己起的名字：万豪那张']);
  } finally { setNameStyle(''); env.done(); useCatalog(catalog); }
  // 关掉的卡：写关卡时的发卡银行，不写以后的换发卡行
  useCatalog(catalog.map(p => (p.id !== 'amex-delta-platinum' ? p : { ...p, bank: 'Made-up National Bank',
    transitions: [{ to: 'Other Made-up Bank, N.A.', announced: '2025-01-02', effective: '2026-11-01', src: ['https://example.com/news'] }] })));
  const env2 = setup();
  try {
    const main2 = env2.mount('c_demo_deltaplat');
    assert.equal(factsOf(main2)['发卡行'], undefined, '关了的卡：以后的换发卡行不写，资料里不用这一格');
    assert.ok(detOf(main2, 0).includes('关卡时的发卡银行：Made-up National Bank'), '2026-03-02 关卡，2026-11-01 才换：详情里写当时的，不写以后的');
  } finally { env2.done(); useCatalog(catalog); }
});

test('核对状态分清：只核对了一部分的卡写「部分已联网核对」，以前完整成功过、最近一次没核对完的写「已联网核对，最近一次有待确认」；积分计划只核对了一部分不说成没成功；详情里各写各的日子', async () => {
  const { useSharedChecks: useShared } = await import('../src/core/catalog.js');
  useCatalog(catalog.map(p => (p.id !== 'amex-marriott-brilliant' ? p : { ...p, verified: '',
    check: { ok: '', at: '2026-12-02', result: 'partial', open: [{ what: 'benefit:dining', why: 'unclear' }, { what: 'coverage', why: 'partial' }] } })));
  useShared({ 'program:marriott': { ok: '', at: '2026-12-02', result: 'partial', open: [{ what: 'partners', why: 'blocked' }] } });
  const env = setup();
  try {
    const main = env.mount('c_demo_brilliant');
    assert.equal(statusOf(main), '部分已联网核对');
    assert.equal(detOf(main, 1)[1], '2026年12月2日已联网核对部分内容，待确认：转点伙伴（无法打开）；以官网和条款为准。');
    assert.deepEqual(detOf(main, 0).slice(1, 3), ['尚未完整核对成功', '2026年12月2日核对时有几项未确认 待确认：福利「餐饮额度」（条款不明确）'], '官方清单对照这种内部项目不列');
  } finally { env.done(); }
  useCatalog(catalog.map(p => (p.id !== 'amex-marriott-brilliant' ? p : { ...p,
    check: { ok: '2026-11-20', at: '2026-12-02', result: 'partial', open: [{ what: 'earn', why: 'conflict' }] } })));
  const env2 = setup();
  try {
    const main = env2.mount('c_demo_brilliant');
    assert.equal(statusOf(main), '已联网核对，最近一次有待确认');
    assert.deepEqual(detOf(main, 0).slice(1, 3), ['资料核对于 2026年11月20日', '2026年12月2日核对时有几项未确认 待确认：攒点倍数（说法不一致）']);
  } finally { env2.done(); useCatalog(catalog); useShared(); }
});

test('资料来源与核对详情：点开以后重画（同步、记一笔）还展开着；最近一次没成功的短提示说没成功（不说「有待确认」）；没成功又没有列出项目的不写空括号', async () => {
  const { useSharedChecks: useShared } = await import('../src/core/catalog.js');
  useShared({ 'issuer:amex': { ok: '2026-11-01', at: '2026-12-05', result: 'failed', open: [] }, 'program:marriott': { ok: '', at: '2026-12-05', result: 'failed', open: [{ what: 'coverage', why: 'partial' }] } });
  const env = setup();
  try {
    const main = env.mount('c_demo_brilliant');
    assert.equal(footOf(main, 'rules'), null, '发卡行规则的核对记录在详情里');
    assert.equal(detOf(main, 2)[1], '2026年11月1日已联网核对；2026年12月5日的核对未成功。');
    assert.equal(detOf(main, 1)[1], '2026年12月5日联网核对未成功，此前从未成功；以官网和条款为准。', '只有内部的清单项目：不列，也不写空括号');
    const det = byCls(main, 'cd-src-details');
    det.open = true; det.attrs.open = '';
    await det.fire('toggle');
    env.handle.onChange();
    await settle();
    const again = byCls(env.main, 'cd-src-details');
    assert.notEqual(again, det, '真的重画了');
    assert.ok(again.attrs.open !== undefined, '重画以后还展开着');
  } finally { env.done(); useShared(); }
});

test('开卡奖励：缺开卡日期时说缺的是开卡日期（链接写「填开卡日期」），不说成起算日不清楚；明确记了已达标的只等到账，不再有「更新已花」', () => {
  const env = setup({ seed: seedDemo(s => {
    s.data.cards.c_t_need = { ...s.data.cards.c_demo_hyatt, id: 'c_t_need', openDate: '', reminders: [], sub: { offer: '编的 30k', spend: 3000, months: 3, paid: 'no' } };
    s.data.cards.c_t_q = { ...s.data.cards.c_demo_hyatt, id: 'c_t_q', reminders: [], sub: { offer: '编的 40k', spend: 3000, months: 1, spent: 1200, paid: 'no', met: 'yes' } };
  }) });
  try {
    let main = env.mount('c_t_need');
    let sub = secOf(main, 'sub');
    assert.equal(text(byCls(sub, 'cd-by')), '缺开卡日期：填写后才能估算截止日。 填开卡日期');
    assert.equal(text(fid(main, 'cd-fill-by')), '填开卡日期');
    main = env.mount('c_t_q');
    sub = secOf(main, 'sub');
    assert.equal(text(byCls(sub, 'cd-state')), '已达标，等奖励到账', '开卡一个月、截止早就过了：已达标的不算错过');
    assert.equal(fid(main, 'cd-spent'), null);
    assert.ok(fid(main, 'cd-got'));
  } finally { env.done(); }
});

test('开卡奖励：明确选了未达标、钱花够了 → 只说花够了、照样写截止（不说等到账）；明确选了待确认、截止没到 → 写待确认，不写「还差」', () => {
  const env = setup({ seed: seedDemo(s => {
    s.data.cards.c_t_unmet = { ...s.data.cards.c_demo_hyatt, id: 'c_t_unmet', openDate: '2026-11-01', reminders: [], sub: { offer: '编的 60k', spend: 3000, spent: 3000, months: 3, paid: 'no', met: 'no' } };
    s.data.cards.c_t_unk = { ...s.data.cards.c_demo_hyatt, id: 'c_t_unk', openDate: '2026-11-01', reminders: [], sub: { offer: '编的 70k', spend: 4000, months: 3, paid: '', met: '' } };
  }) });
  try {
    let sub = secOf(env.mount('c_t_unmet'), 'sub');
    assert.equal(text(byCls(sub, 'cd-state')), '已花够要求的消费，2027年2月1日截止（还有 60 天）');
    sub = secOf(env.mount('c_t_unk'), 'sub');
    assert.equal(text(byCls(sub, 'cd-state')), '2027年2月1日截止；是否到账待确认');
  } finally { env.done(); }
});

test('这张卡写明了期限的提示（timed）：放在不收起的「限时活动」里，过了的不列；不跟着「提示」收起来', () => {
  useCatalog(catalog.map(p => (p.id !== 'amex-marriott-brilliant' ? p : { ...p, timed: [
    { text: L('Made-up 10x through Sep 30, 2027.', '编的：到 2027 年 9 月 30 日都是 10x。', '編的：到 2027 年 9 月 30 日都是 10x。'), until: '2027-09-30' },
    { text: L('Made-up offer that ended.', '编的：已经结束的。', '編的：已經結束的。'), until: '2026-11-30' },
  ] })));
  const env = setup();
  try {
    const main = env.mount('c_demo_brilliant');
    const promos = secOf(main, 'promos');
    assert.ok(promos && !cls(promos, 'fold'), '不收起');
    assert.deepEqual(byCls(promos, 'cd-promos').querySelector('ul').children.map(text), ['编的：到 2027 年 9 月 30 日都是 10x。'], '字里写着日子：不另加「到哪天」；过了的不列');
    assert.ok(!text(secOf(main, 'tips')).includes('10x'), '不在收起的提示里');
  } finally { env.done(); useCatalog(catalog); }
});

test('商店卡、年费和怎么攒点没确认：年费写「待确认」和缺什么（不写免年费）；「怎么攒点」说没确认、不参与比较；店内才能用写在权益里', async () => {
  const mc = REAL_CARDS.find(c => c.id === 'micro-center-insider');
  useCatalog([...catalog, mc]);
  const env = setup({ seed: s => { seedDemo()(s); s.data.cards.c_mc = { ...s.data.cards.c_demo_double, id: 'c_mc', product: 'micro-center-insider', name: '', fee: null, au: false, status: 'active', sub: { ...s.data.cards.c_demo_double.sub, offer: '' } }; } });
  try {
    const main = env.mount('c_mc');
    assert.match(factsOf(main)['年费'], /^待确认（资料库中的现行年费尚未核实）待确认：现行年费；Wells Fargo 公开的持卡人协议（截至 2022 年 10 月）写的是免年费，只能当历史资料$/);
    assert.equal(text(byCls(secOf(main, 'earn'), 'cd-lead')), '资料库尚未确认这张卡的攒点方式，暂不参与「用哪张卡」的比较。');
    assert.match(text(secOf(main, 'ben')), /只能|店内合格消费时用；不接受线上购买/);
    // 整节的待确认（资料里写的，随资料更新）：在完整目录最后各写一次，不按真实资料的措辞写死、也不钉在哪一类里
    const whole = (mc.pending || []).filter(p => p.on === 'perks').map(p => ltext(p.text, 'zh-Hans'));
    for (const w of whole) assert.ok(text(byCls(main, 'ent-card-pending')).includes(w), w);
    assert.equal(secOf(main, 'redeem'), null, '没有积分计划');
    assert.doesNotMatch(text(main), /VISA|Mastercard/i, '卡组织没确认：卡面、资料里都不写');
  } finally { env.done(); useCatalog(catalog); }
});

test('开卡奖励的「无开卡奖励」：先问（danger），确认了清空这份开卡奖励，这一节留着写「无开卡奖励」、能去编辑里重写，刚开卡消费中的改成正常持卡，带撤销；取消什么也不改', async () => {
  const env = setup({ seed: seedDemo(s => { s.data.cards.c_demo_hyatt.status = 'spending'; }) });
  try {
    const main = env.mount('c_demo_hyatt');
    const btn = main.querySelector('[data-fid="cd-no-sub"]');
    assert.ok(btn && btn.textContent === '无开卡奖励');
    env.answer = false;
    await btn.fire('click');
    assert.deepEqual([env.confirms.length, env.confirms[0].danger, env.confirms[0].title], [1, true, '确认这张卡没有开卡奖励？']);
    assert.match(env.confirms[0].message, /状态「刚开卡消费中」将改为「正常持卡」/);
    assert.ok(env.ctx.state.data.cards.c_demo_hyatt.sub.offer, '取消：什么也不改');
    env.answer = true;
    await btn.fire('click');
    await new Promise(r => setTimeout(r, 0));
    const c = env.ctx.state.data.cards.c_demo_hyatt;
    assert.deepEqual([c.status, c.sub.none, c.sub.offer, c.sub.spend, c.sub.perks.length], ['active', true, '', null, 0]);
    assert.equal(env.main.querySelector('[data-fid="cd-no-sub"]'), null);
    const sec = secOf(env.main, 'sub');
    assert.ok(sec, '这一节留着');
    const st = byCls(sec, 'cd-state');
    assert.deepEqual([text(st), cls(st, 'none'), st.dataset.fid], ['无开卡奖励', true, 'cd-sub-state'], '照实写没有，不是待确认');
    assert.ok(!byCls(sec, 'cd-offer') && !byCls(sec, 'req-block') && !byCls(sec, 'cd-spent'), '清空的奖励不再列');
    assert.ok(!sec.querySelector('[data-fid="cd-got"]') && !sec.querySelector('[data-fid="cd-spent"]'), '没有进度按钮');
    const edit = sec.querySelector('[data-fid="cd-sub-edit"]');
    assert.deepEqual([edit.tag, text(edit), edit.attrs.href], ['a', '编辑开卡奖励', '#/c/c_demo_hyatt/edit']);
  } finally { env.done(); }
});

test('旧版推断的「已到账？」（check 里有 paid）也有「无开卡奖励」：那不是真的到账了；真的到账了的没有', () => {
  let env = setup({ seed: seedDemo(s => { Object.assign(s.data.cards.c_demo_hyatt, { check: ['paid'], sub: { ...s.data.cards.c_demo_hyatt.sub, offer: 'No bonus', paid: 'yes', got: '' } }); }) });
  try {
    assert.ok(env.mount('c_demo_hyatt').querySelector('[data-fid="cd-no-sub"]'));
  } finally { env.done(); }
  env = setup({ seed: seedDemo(s => { Object.assign(s.data.cards.c_demo_hyatt, { check: [], sub: { ...s.data.cards.c_demo_hyatt.sub, paid: 'yes', got: '2026-11-20' } }); }) });
  try {
    assert.equal(env.mount('c_demo_hyatt').querySelector('[data-fid="cd-no-sub"]'), null);
  } finally { env.done(); }
});

test('每期重新确认的额度：「可能有的福利」写明确认只算这一期，确认写进「key@这一期第一天」；上一期记过的用量能打开；待确认项用当天那条的名字', async () => {
  const ex = { ...catalog.find(p => p.id === 'amex-marriott-brilliant'), id: 't-unlock', name: 'Example Unlock Card', short: 'Example Unlock', benefits: [
    { key: 'exp', name: L('Example experiences credit', '示例体验额度', '示例體驗額度'), value: 250, period: 'year', from: '2025-01-01', holder: 'account', who: 'qualify', confirm: 'period',
      cond: L('Unlocks each year after a qualifying booking (made up)', '每年订好合格住宿后解锁（编的）', '每年訂好合格住宿後解鎖（編的）') },
    { key: 'lodge', name: L('Old lodge name', '旧名字', '舊名字'), value: 300, period: 'half', until: '2026-10-21' },
    { key: 'lodge', name: L('New lodge name', '新名字', '新名字'), value: 300, period: 'half', from: '2026-10-22' }],
    check: { ok: '', at: '2026-12-01', result: 'partial', open: [{ what: 'benefit:lodge', why: 'unclear' }] } };
  useCatalog([...catalog, ex]);
  const env = setup({ seed: seedDemo(s => {
    s.data.cards.c_un = { id: 'c_un', product: 't-unlock', status: 'active', updatedAt: 1, createdAt: 1, openDate: '2024-03-01', name: '', issuer: '', ending: '7802', opt: { 'exp@2025-01-01': true } };
    s.data.usage.u_un = { id: 'u_un', card: 'c_un', benefit: 'exp', date: '2025-06-01', amount: 100, note: '', createdAt: 1, updatedAt: 1 };
  }) });
  try {
    let main = env.mount('c_un');
    const sec = secOf(main, 'ben');
    assert.match(text(sec), /满足条件才有 · 确认只算这一期（1月1日 – 12月31日） · 每年订好合格住宿后解锁/, '去年确认过，今年又是要确认的');
    // 去年记的那一笔：这一期没确认也能打开看、改、删
    const past = fid(sec, 'opt-uses-exp');
    assert.equal(text(past), '以前的记录');
    await past.fire('click');
    assert.deepEqual(env.usage.at(-1).slice(1, 3), ['c_un', 'exp']);
    await fid(sec, 'opt-yes-exp').fire('click');
    assert.deepEqual(env.ctx.state.data.cards.c_un.opt, { 'exp@2025-01-01': true, 'exp@2026-01-01': true }, '确认只记这一期');
    main = env.mount('c_un');
    assert.ok(fid(main, 'ben-exp'), '这一期确认以后开始追踪');
    // 资料来源与核对详情：改过名的福利写当天生效那条的名字
    assert.match(text(main), /福利「新名字」（条款不明确）/);
    assert.doesNotMatch(text(main), /旧名字/);
  } finally { useCatalog(catalog); env.done(); }
});
