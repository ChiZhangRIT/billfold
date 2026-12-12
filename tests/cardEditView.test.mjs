// 添加 / 编辑信用卡（views/cardEdit.js + ui/editPage.js）在假 DOM 里，用真的 state.js（只用内存）和编的资料库（tests/fixtures/demo.mjs 的 demoCatalog）：
// 新建（一打开弹选卡面板：选资料库的卡 / 关掉 = 自己填；?product=）、改卡（回填、占位字跟着资料库、留空存 null）、检查错误和焦点、
// 草稿（随手另存、接着改、放弃、保存后删掉）、离开前问、删除、别的设备改了 / 删了、Esc 和 ⌘S、回车跳下一格。全是编的数据
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as editView from '../src/views/cardEdit.js';
import * as state from '../src/core/state.js';
import { deletedRecord } from '../src/core/store.js';
import { useCatalog } from '../src/core/catalog.js';
import { liveCard } from '../src/core/cards.js';
import { setLang, t } from '../src/i18n.js';
import { Element, all, find, installDom, fakeStorage } from './helpers/dom.mjs';
import { demoState, demoCatalog, DEMO_DAY } from './fixtures/demo.mjs';

const settle = async (n = 5) => { for (let i = 0; i < n; i++) await new Promise(r => setTimeout(r, 0)); };
const cls = (el, c) => (el.className || el.attrs.class || '').split(' ').includes(c);
const byCls = (root, c) => find(root, el => cls(el, c));
const btn = (root, label) => find(root, el => el.tag === 'button' && el.textContent === label);
const fid = (root, f) => root.querySelector(`[data-fid="${f}"]`);
const key = (el, k, extra = {}) => { for (const fn of el.events.keydown || []) fn({ key: k, target: el, preventDefault() {}, ...extra }); };
const type = async (el, text) => { el.focus(); el.value = text; await el.fire('input'); };
const pickDate = async (el, value) => { el.focus(); el.value = value; await el.fire('change'); };
/** 一格的错误（f-row 里显示着的 .f-err） */
const choose = async (el, value) => { el.value = value; await el.fire('change'); };
const errOf = (el) => { let row = el; while (row && !cls(row, 'f-row')) row = row.parent; const e = row && byCls(row, 'f-err'); return e && !e.hidden ? e.textContent : ''; };
/** 这一格所在的那一行藏着没有 */
const rowHidden = (el) => { for (let x = el; x; x = x.parent) if (x.hidden) return true; return false; };
const helps = (el) => { let row = el; while (row && !cls(row, 'f-row')) row = row.parent; return all(row, x => cls(x, 'f-help') && !x.hidden).map(x => x.textContent); };
const S = () => state.getState();
const DRAFT = editView.DRAFT_PREFIX;

/** 假 ctx（照 app.js）：面板记下内容，不开真的 <dialog>；数据变了在微任务里调页面的 onChange */
function setup({ lang = 'zh-Hans', storage = null, seed = true } = {}) {
  const dom = installDom();
  setLang(lang);
  useCatalog(demoCatalog);
  state.load({ storage: null });
  if (seed) state.applyRemote(demoState());
  const env = { ...dom, toasts: [], navs: [], sheets: [], confirms: [], answer: true, handle: null, guard: null, onDiscard: null, storage: storage || fakeStorage() };
  const ctx = env.ctx = {
    t, lang: () => lang, layout: () => 'phone', today: () => DEMO_DAY,
    get state() { return S(); }, get local() { return state.getLocal(); },
    mutate: (fn, o) => state.mutate(fn, o),
    remove(c, id, o) { const prev = S().data[c][id]; if (!prev || prev.deleted) return null; state.mutate(s => { s.data[c][id] = deletedRecord(prev); }, o); env.removed = { c, id, ...o }; return prev; },
    toast: (msg, o = {}) => env.toasts.push({ msg, ...o }),
    confirm: async (o) => { env.confirms.push(o); return env.answer; },
    navigate: (p, o) => env.navs.push(o && o.replace ? 'replace:' + p : p), back: (p) => env.navs.push('back:' + p),
    backLabel: (f) => f,
    guard: (fn, onDiscard) => { env.guard = fn; env.onDiscard = onDiscard; },
    sheet(content, opts = {}) {
      const el = new Element('dialog');
      const api = { el, body: el, opts, open: true, title: opts.title,
        close() { if (!api.open) return; api.open = false; env.sheets = env.sheets.filter(x => x !== api); if (opts.onClose) opts.onClose(); },
        tryClose() { if (!opts.beforeClose || opts.beforeClose() !== false) api.close(); } };
      const node = typeof content === 'function' ? content(api) : content;
      if (node) el.append(node);
      env.sheets.push(api);
      return api;
    },
  };
  const off = state.subscribe(() => queueMicrotask(() => { if (env.handle && env.handle.onChange) env.handle.onChange(); }));
  env.mount = (params) => {
    if (env.handle && env.handle.cleanup) env.handle.cleanup();
    env.main = new Element('section');
    const ret = editView.render(env.main, { name: 'cardEdit', query: {}, ...params }, ctx, { storage: env.storage });
    env.handle = ret && typeof ret === 'object' ? ret : null;
    return env.main;
  };
  env.sheet = () => env.sheets.at(-1);
  /** 选卡面板里点一行（id '' = 自己填） */
  env.pick = async (id) => { const row = find(env.sheet().el, el => cls(el, 'pp-opt') && el.dataset.id === id); await row.click(); await settle(); };
  env.done = () => { const h = env.handle; env.handle = null; if (h && h.cleanup) h.cleanup(); off(); useCatalog(); dom.restore(); };
  return env;
}

test('新建：没有草稿时一打开就弹选卡面板；选了资料库的卡 → 那一行写短名和全名，名字 / 发卡行 / 年费的占位字跟着资料库，焦点给尾号；存好换成那张卡的页面', async () => {
  const env = setup();
  try {
    const main = env.mount({ sub: 'new' });
    assert.equal(main.querySelector('h1').textContent, '添加信用卡');
    assert.equal(btn(main, '取消').attrs.class, 'back text', '「取消 · 标题 · 保存」：取消是 .back.text（双栏右栏也显示）');
    assert.ok(btn(main, '保存'));
    assert.equal(env.sheets.length, 1, '一打开先选是哪张卡');
    assert.equal(env.sheet().title, '选择资料库里的卡');
    assert.equal(byCls(main, 'ed-prod-name').textContent, '选择资料库里的卡…', '面板开着时那一行还没选');
    assert.equal(env.guard(), false, '还没改：离开不用问');
    await env.pick('amex-marriott-brilliant');
    assert.equal(env.sheets.length, 0);
    assert.deepEqual([byCls(main, 'ed-prod-name').textContent, byCls(main, 'ed-prod-full').textContent], ['Marriott Brilliant', 'Marriott Brilliant Card']);
    assert.ok(byCls(main, 'cface'), '卡面的小图');
    assert.equal(fid(main, 'ed-name').placeholder, '跟着资料：Marriott Brilliant');
    assert.equal(fid(main, 'ed-issuer').placeholder, '跟着资料：American Express');
    assert.equal(fid(main, 'ed-fee').placeholder, '跟着资料：$550');
    assert.deepEqual(all(fid(main, 'ed-business-null').parent, el => el.tag === 'button').map(b => [b.textContent, b.attrs['aria-pressed']]),
      [['跟资料', 'true'], ['个人卡', 'false'], ['商业卡', 'false']], '选了资料库的卡：卡种多了「跟资料」，默认跟着');
    assert.equal(document.activeElement, fid(main, 'ed-ending'), '选好了接着填尾号');
    assert.equal(env.guard(), true, '选了卡就算改过了');
    await type(fid(main, 'ed-ending'), ' 4242 ');
    await pickDate(fid(main, 'ed-openDate'), '2026-11-20');
    fid(main, 'ed-status-spending').click();
    assert.equal(fid(main, 'ed-status-spending').attrs['aria-pressed'], 'true');
    await type(fid(main, 'ed-sub-offer'), '100k Marriott Bonvoy Points');
    await type(fid(main, 'ed-sub-spend'), '$6,000');
    await type(fid(main, 'ed-sub-n'), '6');
    assert.equal(byCls(fid(main, 'ed-sub-by').parent, 'f-help').textContent, '留空则按开卡日期 + 6 个月计算：2027年5月20日', '截止日期空着：写出算出来的那天');
    // 期限的单位换成天：90 天就是 90 天（不是 3 个月）
    const unit = fid(main, 'ed-sub-unit');
    unit.value = 'days'; await unit.fire('change');
    await type(fid(main, 'ed-sub-n'), '90');
    assert.equal(byCls(fid(main, 'ed-sub-by').parent, 'f-help').textContent, '留空则按开卡日期 + 90 天估算：2027年2月18日');
    unit.value = 'months'; await unit.fire('change');
    await type(fid(main, 'ed-sub-n'), '6');
    // 新写的开卡奖励：进度一开始什么都没选（不按「刚开卡消费中」猜），没选不存
    fid(main, 'ed-save').click();
    await settle();
    assert.equal(errOf(fid(main, 'ed-sub-stage')), '新填的奖励需要选择进度：未达标、已达标、已到账或待确认');
    assert.equal(Object.values(S().data.cards).filter(c => !c.id.startsWith('c_demo_')).length, 0);
    await choose(fid(main, 'ed-sub-stage'), 'unmet');
    fid(main, 'ed-save').click();
    await settle();
    const cards = Object.values(S().data.cards).filter(c => !c.id.startsWith('c_demo_'));
    assert.equal(cards.length, 1);
    const c = cards[0];
    assert.deepEqual([c.sub.met, c.sub.paid], ['no', 'no'], '选的「未达标」');
    assert.deepEqual([c.product, c.name, c.issuer, c.ending, c.status, c.openDate, c.fee, c.business, c.au],
      ['amex-marriott-brilliant', '', '', '4242', 'spending', '2026-11-20', null, null, false], '名字、发卡行、年费、卡种空着：跟着资料库（存 \'\' / null）');
    assert.deepEqual([c.sub.offer, c.sub.spend, c.sub.months, c.sub.by], ['100k Marriott Bonvoy Points', 6000, 6, '']);
    assert.equal(env.navs.at(-1), 'replace:/c/' + c.id, '换成那张卡的页面（替换掉 #/c/new）');
    assert.equal(env.storage.getItem(DRAFT + 'new'), null, '存好了：没有草稿');
  } finally { env.done(); }
});

test('新建：关掉自动弹出的面板 = 自己填；名字空着保存标在名字下面、焦点给它；写好名字、年费 0 存成资料库里没有的卡', async () => {
  const env = setup();
  try {
    const main = env.mount({ sub: 'new' });
    env.sheet().close();
    await settle();
    assert.equal(byCls(main, 'ed-prod-name').textContent, '资料库里没有，自己填');
    assert.equal(byCls(main, 'ed-prod-help').textContent, '名字自己写；福利可以在卡片页上自己加。');
    assert.equal(document.activeElement, fid(main, 'ed-name'), '自己填：焦点给名字');
    assert.equal(fid(main, 'ed-name').placeholder, '卡的名字');
    assert.equal(fid(main, 'ed-fee').placeholder, '比如 95；免年费写 0');
    assert.equal(fid(main, 'ed-business-null'), null, '没有资料库的卡：没有「跟资料」');
    assert.equal(fid(main, 'ed-business-false').attrs['aria-pressed'], 'true', 'null 显示成个人卡');
    fid(main, 'ed-save').click();
    await settle();
    assert.equal(errOf(fid(main, 'ed-name')), '选一张资料库里的卡，或者写上名字');
    assert.equal(fid(main, 'ed-name').attrs['aria-invalid'], 'true');
    assert.equal(document.activeElement, fid(main, 'ed-name'));
    assert.equal(Object.keys(S().data.cards).length, 14, '有错什么也没存');
    await type(fid(main, 'ed-name'), 'Maple Rewards');
    assert.equal(errOf(fid(main, 'ed-name')), '', '改了那一格：错误收起来');
    await type(fid(main, 'ed-issuer'), 'Synchrony');
    await type(fid(main, 'ed-fee'), '0');
    fid(main, 'ed-business-true').click();
    fid(main, 'ed-save').click();
    await settle();
    const c = Object.values(S().data.cards).find(x => x.name === 'Maple Rewards');
    assert.deepEqual([c.product, c.issuer, c.fee, c.business], ['', 'Synchrony', 0, true]);
    assert.equal(env.navs.at(-1), 'replace:/c/' + c.id);
  } finally { env.done(); }
});

test('新建：?product=<id> 直接选好那张、不弹面板，焦点给尾号；认不出的 id 照常弹面板；「资料库里的卡」那一行点了再弹（打勾的是现在选的）', async () => {
  const env = setup();
  try {
    let main = env.mount({ sub: 'new', query: { product: 'amex-delta-platinum' } });
    assert.equal(env.sheets.length, 0);
    assert.equal(byCls(main, 'ed-prod-name').textContent, 'Delta Platinum');
    assert.equal(fid(main, 'ed-fee').placeholder, '跟着资料：$325');
    assert.equal(document.activeElement, fid(main, 'ed-ending'));
    fid(main, 'ed-product').click();
    const sh = env.sheet();
    const checked = all(sh.el, el => cls(el, 'pp-opt') && !!byCls(el, 'pp-check'));
    assert.deepEqual(checked.map(el => el.dataset.id), ['amex-delta-platinum'], '现在选的那张打勾');
    await env.pick('chase-ink-preferred');
    assert.equal(byCls(main, 'ed-prod-name').textContent, 'Ink Business Preferred');
    assert.equal(byCls(fid(main, 'ed-business-null').parent.parent, 'f-help').textContent, '资料库里是商业卡。');
    fid(main, 'ed-product').click();
    env.sheet().close();                                  // 自己点开的面板关掉：什么也不改
    await settle();
    assert.equal(byCls(main, 'ed-prod-name').textContent, 'Ink Business Preferred');
    fid(main, 'ed-product').click();
    await env.pick('');                                   // 换成自己填
    assert.equal(byCls(main, 'ed-prod-name').textContent, '资料库里没有，自己填');
    assert.equal(fid(main, 'ed-business-null'), null);
    await type(fid(main, 'ed-name'), 'Corner Store Card');
    env.handle.flush();
    main = env.mount({ sub: 'new', query: { product: 'no-such-card' } });
    assert.equal(env.sheets.length, 0, '有草稿（上一页没保存的新卡）：接着改，不弹面板');
    assert.equal(fid(main, 'ed-name').value, 'Corner Store Card');
    btn(main, '放弃修改').click();                       // 不要这份草稿了：回到空白的新卡
    assert.equal(env.storage.getItem(DRAFT + 'new'), null);
    env.mount({ sub: 'new', query: { product: 'no-such-card' } });
    assert.equal(env.sheets.length, 1, '认不出的 id：照常弹面板');
  } finally { env.done(); }
});

test('改卡：字段回填；选了资料库的卡时名字、发卡行、年费的占位字是资料库的；清空年费 = 跟着资料库（存 null），卡种「跟资料」= null', async () => {
  const env = setup();
  try {
    const id = 'c_demo_brilliant';
    const main = env.mount({ id });
    assert.equal(main.querySelector('h1').textContent, '编辑信用卡');
    assert.equal(env.sheets.length, 0, '改卡不弹面板');
    assert.deepEqual(['ed-name', 'ed-issuer', 'ed-ending', 'ed-openDate', 'ed-fee', 'ed-anniv', 'ed-sub-offer', 'ed-sub-req', 'ed-sub-spend', 'ed-sub-n', 'ed-sub-spent', 'ed-sub-got'].map(f => fid(main, f).value),
      ['', '', '1008', '2025-01-09', '', '', '100k Marriott Bonvoy Points', '', '6000', '6', '6000', '2025-04-02']);
    assert.equal(fid(main, 'ed-sub-terms'), null, '没有「条件原文」那一格了');
    assert.equal(fid(main, 'ed-sub-stage').children.find(o => o.selected).textContent, '已到账', '进度：已到账');
    assert.equal(fid(main, 'ed-fee-follow').hidden, true, '年费空着（跟着资料库）：不用「用资料库的年费」');
    assert.equal(fid(main, 'ed-name').placeholder, '跟着资料：Marriott Brilliant');
    assert.equal(fid(main, 'ed-fee').placeholder, '跟着资料：$550');
    assert.equal(fid(main, 'ed-anniv').placeholder, '01-09', '周年日空着：占位字是开卡日期的月日');
    assert.equal(rowHidden(fid(main, 'ed-closeDate')), true, '正常持卡、没写关卡日期：不显示关卡日期');
    assert.ok(btn(main, '删除这张卡'));
    assert.equal(fid(main, 'rem-text-r_demo_retention').value, '年费扣之前打电话问挽留优惠', '提醒');
    // 写一个年费再清空：还是跟着资料库
    await type(fid(main, 'ed-fee'), '600');
    await type(fid(main, 'ed-fee'), '');
    fid(main, 'ed-business-true').click();
    fid(main, 'ed-business-null').click();
    await type(fid(main, 'ed-name'), '我的 Aspire');
    fid(main, 'ed-save').click();
    await settle();
    const c = liveCard(S(), id);
    assert.deepEqual([c.name, c.fee, c.business, c.product], ['我的 Aspire', null, null, 'amex-marriott-brilliant']);
    assert.equal(c.sub.paid, 'yes', '没动的照旧');
    assert.equal(env.navs.at(-1), 'back:/c/' + id, '改的回到上一页（那张卡）');
    // 再改：写了年费、商业卡就存下来；关卡：显示关卡日期
    const main2 = env.mount({ id });
    await type(fid(main2, 'ed-fee'), '$550.00');
    fid(main2, 'ed-status-closed').click();
    assert.equal(rowHidden(fid(main2, 'ed-closeDate')), false, '已关卡：显示关卡日期');
    await pickDate(fid(main2, 'ed-closeDate'), '2026-11-30');
    fid(main2, 'ed-save').click();
    await settle();
    const c2 = liveCard(S(), id);
    assert.deepEqual([c2.fee, c2.status, c2.closeDate], [550, 'closed', '2026-11-30']);
  } finally { env.done(); }
});

test('改卡：没有资料库的卡显示「资料库里没有，自己填」；周年日 1/9 这种写法存成 01-09；新档加成 +10%；AU；开卡奖励写了奖励才露出别的几项', async () => {
  const env = setup();
  try {
    const id = 'c_demo_store';
    // 先把这张卡的开卡奖励清掉（演示数据里它有一个起算日不清楚的奖励）
    const s = structuredClone(S());
    s.data.cards[id] = { ...s.data.cards[id], sub: { paid: '' }, updatedAt: s.data.cards[id].updatedAt + 1000 };
    state.applyRemote(s);
    const main = env.mount({ id });
    assert.equal(byCls(main, 'ed-prod-name').textContent, '资料库里没有，自己填');
    assert.equal(fid(main, 'ed-name').value, 'Maple & Pine Store Card');
    assert.equal(rowHidden(fid(main, 'ed-sub-spend')), true, '没有开卡奖励：只有「奖励」一格');
    await type(fid(main, 'ed-sub-offer'), '$50 credit');
    assert.equal(rowHidden(fid(main, 'ed-sub-spend')), false, '写了奖励：露出要消费多少、几个月内……');
    await type(fid(main, 'ed-sub-offer'), '');
    assert.equal(rowHidden(fid(main, 'ed-sub-spend')), false, '清空奖励时别的格子不跳走');
    assert.equal(rowHidden(fid(main, 'ed-sub-got')), true, '没到账：不显示到账日期');
    assert.equal(fid(main, 'ed-sub-stage').children.find(o => o.selected).textContent, '选择当前进度', '原来没有奖励：进度什么都没选');
    await choose(fid(main, 'ed-sub-stage'), 'received');
    await settle();
    assert.equal(rowHidden(fid(main, 'ed-sub-got')), false, '选了已到账：显示到账日期');
    fid(main, 'ed-auNote');
    assert.equal(rowHidden(fid(main, 'ed-auNote')), true, '不是 AU：不显示 AU 备注');
    await type(fid(main, 'ed-anniv'), '1/9');
    const boost = fid(main, 'ed-boost');
    assert.deepEqual(boost.children.map(o => o.textContent), ['无', '+10%', '+25%', '+50%', '+75%']);
    boost.value = '10';
    await boost.fire('change');
    fid(main, 'ed-au').checked = true;
    await fid(main, 'ed-au').fire('change');
    assert.equal(rowHidden(fid(main, 'ed-auNote')), false, '勾了 AU：露出 AU 备注');
    await type(fid(main, 'ed-auNote'), '挂在家人的卡下');
    fid(main, 'ed-save').click();
    await settle();
    const c = liveCard(S(), id);
    assert.deepEqual([c.anniv, c.boost, c.au, c.auNote, c.sub.paid, c.sub.offer], ['01-09', 10, true, '挂在家人的卡下', 'yes', '']);
    assert.deepEqual(c.extra.map(x => x.key), ['x_demo_bday', 'x_demo_ship'], '自己加的福利留着（编辑页不管）');
  } finally { env.done(); }
});

test('检查：日期、关卡早于开卡、年费、月数、周年日、金额、提醒没写日期都标在那一格下面，焦点给页面上第一个错的；有错什么也不存', async () => {
  const env = setup();
  try {
    const id = 'c_demo_hyatt';
    const main = env.mount({ id });
    const before = JSON.stringify(liveCard(S(), id));
    fid(main, 'ed-status-closed').click();
    await pickDate(fid(main, 'ed-closeDate'), '2026-10-01');        // 早于开卡（2026-10-20）
    await type(fid(main, 'ed-fee'), 'abc');
    await type(fid(main, 'ed-anniv'), '13-01');
    await type(fid(main, 'ed-sub-n'), '0');
    await type(fid(main, 'ed-sub-spent'), '-5');
    // 提醒：加一条只写了字
    fid(main, 'rem-add').click();
    const remKey = find(main, el => cls(el, 'rem-row')).dataset.key;
    assert.equal(document.activeElement, fid(main, 'rem-text-' + remKey), '新加的提醒：焦点给要做的事');
    await type(fid(main, 'rem-text-' + remKey), '打电话问升级');
    fid(main, 'ed-save').click();
    await settle();
    assert.equal(errOf(fid(main, 'ed-closeDate')), '不能早于开卡日期');
    assert.equal(errOf(fid(main, 'ed-fee')), '年费写数字，比如 95（免年费写 0）');
    assert.equal(errOf(fid(main, 'ed-anniv')), '写成「月-日」，比如 01-09');
    assert.equal(errOf(fid(main, 'ed-sub-n')), '写 1 到 120 之间的整数');
    assert.equal(errOf(fid(main, 'ed-sub-spent')), '金额写数字，比如 6000');
    assert.equal(byCls(find(main, el => cls(el, 'rem-field')).parent, 'f-err').textContent, '有内容的提醒要选日期');
    assert.equal(fid(main, 'rem-date-' + remKey).attrs['aria-invalid'], 'true', '那一条的日期框标红');
    assert.equal(document.activeElement, fid(main, 'ed-closeDate'), '焦点给第一个错的（关卡日期在年费上面）');
    assert.equal(JSON.stringify(liveCard(S(), id)), before, '有错什么也没存');
    assert.deepEqual(env.navs, []);
    // 改好一格那一格的错就收起来；全改好才存
    await pickDate(fid(main, 'ed-closeDate'), '2026-11-01');
    assert.equal(errOf(fid(main, 'ed-closeDate')), '');
    await type(fid(main, 'ed-fee'), '95');
    await type(fid(main, 'ed-anniv'), '');
    await type(fid(main, 'ed-sub-n'), '3');
    await type(fid(main, 'ed-sub-spent'), '2,000');
    fid(main, 'ed-save').click();
    await settle();
    assert.equal(document.activeElement, fid(main, 'rem-date-' + remKey), '只剩提醒没写日期：焦点给那个日期框');
    await pickDate(fid(main, 'rem-date-' + remKey), '2026-12-20');
    assert.equal(fid(main, 'rem-date-' + remKey).attrs['aria-invalid'], undefined, '写了日期：不再标红');
    fid(main, 'ed-save').click();
    await settle();
    const c = liveCard(S(), id);
    assert.deepEqual([c.status, c.closeDate, c.fee, c.sub.months, c.sub.spent], ['closed', '2026-11-01', 95, 3, 2000]);
    assert.deepEqual(c.reminders.map(r => [r.date, r.text, r.done, /^r_/.test(r.key)]), [['2026-12-20', '打电话问升级', false, true]]);
  } finally { env.done(); }
});

test('草稿：打字 0.4 秒后另存在本机，切到后台（flush）、pagehide 马上存；下次打开接着改（能放弃）；在别处放弃了、保存了就删掉', async () => {
  const storage = fakeStorage();
  const env = setup({ storage });
  const win = window;
  try {
    const id = 'c_demo_flex', k = DRAFT + id;
    let main = env.mount({ id });
    await type(fid(main, 'ed-name'), '日常卡');
    assert.equal(storage.getItem(k), null, '还在 0.4 秒的防抖里');
    await new Promise(r => setTimeout(r, 450));
    assert.equal(JSON.parse(storage.getItem(k)).w.name, '日常卡', '0.4 秒后另存');
    await type(fid(main, 'ed-ending'), '0000');
    env.handle.flush();
    assert.equal(JSON.parse(storage.getItem(k)).w.ending, '0000', '切到后台：马上存');
    await type(fid(main, 'ed-ending'), '1111');
    await window.fire('pagehide');
    assert.equal(JSON.parse(storage.getItem(k)).w.ending, '1111', 'pagehide：马上存');
    // App 被关掉再打开：接着改
    env.handle.cleanup(); env.handle = null;
    main = env.mount({ id });
    assert.deepEqual([fid(main, 'ed-name').value, fid(main, 'ed-ending').value], ['日常卡', '1111']);
    assert.equal(byCls(main, 'ed-draft').textContent, '接着上次没保存的修改放弃修改');
    assert.equal(env.guard(), true);
    btn(main, '放弃修改').click();
    assert.deepEqual([fid(main, 'ed-name').value, fid(main, 'ed-ending').value], ['', '9023'], '回到这张卡现在的样子');
    assert.equal(byCls(main, 'ed-draft'), undefined);
    assert.equal(storage.getItem(k), null);
    assert.equal(env.guard(), false);
    // 在别处换页、点了「放弃」（app 的 ctx.guard）：草稿删掉，下次打开是原样
    await type(fid(main, 'ed-name'), '又改了');
    env.onDiscard();
    env.handle.cleanup(); env.handle = null;
    assert.equal(storage.getItem(k), null);
    main = env.mount({ id });
    assert.equal(fid(main, 'ed-name').value, '');
    // 改回原样：草稿也不留
    await type(fid(main, 'ed-name'), 'x');
    await type(fid(main, 'ed-name'), '');
    env.handle.flush();
    assert.equal(storage.getItem(k), null, '和原来一样：不算修改');
    // 保存：草稿删掉，之后不再存
    await type(fid(main, 'ed-name'), 'Freedom');
    env.handle.flush();
    fid(main, 'ed-save').click();
    await settle();
    assert.equal(liveCard(S(), id).name, 'Freedom');
    assert.equal(storage.getItem(k), null);
    env.handle.flush();
    await window.fire('pagehide');
    assert.equal(storage.getItem(k), null, '存好了：不再另存');
  } finally { env.done(); }
  assert.equal(win.events.pagehide.size, 0, '离开这一页时拿掉 pagehide 的监听');
});

test('草稿：接着改时，草稿以后别的设备改的、草稿里没动的字段用新的；新建卡的草稿也接着改（不弹面板）', async () => {
  const storage = fakeStorage();
  const env = setup({ storage });
  try {
    const id = 'c_demo_active';
    let main = env.mount({ id });
    await type(fid(main, 'ed-name'), '我的 Active Cash');
    env.handle.cleanup(); env.handle = null;
    // 关着的时候别的设备改了尾号
    const s = structuredClone(S());
    s.data.cards[id] = { ...s.data.cards[id], ending: '7777', updatedAt: s.data.cards[id].updatedAt + 5000 };
    state.applyRemote(s);
    main = env.mount({ id });
    assert.deepEqual([fid(main, 'ed-name').value, fid(main, 'ed-ending').value], ['我的 Active Cash', '7777']);
    // 新建的草稿
    const n = env.mount({ sub: 'new' });
    await env.pick('');
    await type(fid(n, 'ed-name'), '还没写完的卡');
    env.handle.cleanup(); env.handle = null;
    const n2 = env.mount({ sub: 'new' });
    assert.equal(env.sheets.length, 0, '有草稿：不弹面板');
    assert.equal(fid(n2, 'ed-name').value, '还没写完的卡');
    assert.equal(byCls(n2, 'ed-prod-name').textContent, '资料库里没有，自己填');
    btn(n2, '放弃修改').click();
    assert.equal(fid(n2, 'ed-name').value, '');
    assert.equal(storage.getItem(DRAFT + 'new'), null);
  } finally { env.done(); }
});

test('离开前问：没改不用问，「取消」直接回去；改了「取消」先问（焦点给继续编辑），继续编辑就留着；Esc = 取消；⌘S / Ctrl+回车 = 保存', async () => {
  const env = setup();
  try {
    const id = 'c_demo_double';
    let main = env.mount({ id });
    btn(main, '取消').click();
    await settle();
    assert.deepEqual([env.confirms.length, env.navs.at(-1)], [0, 'back:/c/' + id]);
    main = env.mount({ id });
    await type(fid(main, 'ed-ending'), '6121');
    env.answer = false;
    btn(main, '取消').click();
    await settle();
    assert.deepEqual([env.confirms.at(-1).message, env.confirms.at(-1).cancelLabel, env.confirms.at(-1).confirmLabel, env.confirms.at(-1).danger],
      ['放弃没保存的修改？', '继续编辑', '放弃', true]);
    assert.equal(env.navs.length, 1, '继续编辑：留着');
    env.answer = true;
    key(main, 'Escape');
    await settle();
    assert.equal(env.navs.at(-1), 'back:/c/' + id, 'Esc：问过、放弃了就回去');
    assert.equal(liveCard(S(), id).ending, '6120', '没存');
    // ⌘S
    main = env.mount({ id });
    await type(fid(main, 'ed-ending'), '6122');
    key(main, 's', { metaKey: true });
    await settle();
    assert.equal(liveCard(S(), id).ending, '6122');
    // 已经处理过的 Esc（别处用掉的）、输入法选字时的回车不管
    main = env.mount({ id });
    const n = env.navs.length;
    key(main, 'Escape', { defaultPrevented: true });
    key(main, 'Enter', { isComposing: true, metaKey: true });
    await settle();
    assert.equal(env.navs.length, n);
  } finally { env.done(); }
});

test('回车（iPhone 键盘上的「下一项」）不保存，跳到下一个能打字的格子；最后一格收起键盘', async () => {
  const env = setup();
  try {
    const main = env.mount({ id: 'c_demo_double' });
    const ending = fid(main, 'ed-ending');
    ending.focus();
    key(main, 'Enter', { target: ending });
    assert.equal(document.activeElement, fid(main, 'ed-sub-offer'), '跳过日期框、分段按钮');
    // 选了资料库的卡：名字、发卡行收在「更多设置」里；收着的时候回车不跳进去，展开以后：名字 → 发卡行 → 年费
    const more = byCls(main, 'ed-more-box');
    assert.ok(more && !more.open && !('open' in more.attrs), '这张卡里面的值和资料库一样：收着');
    more.open = true;
    const name = fid(main, 'ed-name');
    name.focus();
    key(main, 'Enter', { target: name });
    assert.equal(document.activeElement, fid(main, 'ed-issuer'));
    key(main, 'Enter', { target: fid(main, 'ed-issuer') });
    assert.equal(document.activeElement, fid(main, 'ed-fee'), '跳过分段按钮');
    await settle();
    assert.deepEqual(env.navs, [], '回车不保存');
  } finally { env.done(); }
});

test('删除这张卡：先问（danger）→ 离开回「信用卡」（替换这一条历史）→ 软删除，10 秒内能撤销；新建时没有删除', async () => {
  const env = setup();
  try {
    const id = 'c_demo_harbor';
    let main = env.mount({ id });
    await type(fid(main, 'ed-name'), '改了一半');
    env.answer = false;
    fid(main, 'ed-del').click();
    await settle();
    assert.deepEqual([env.confirms.at(-1).title, env.confirms.at(-1).message, env.confirms.at(-1).confirmLabel, env.confirms.at(-1).danger],
      ['删除「Harbor Miles Mastercard」？', '10 秒内能撤销；之后也能在「设置 → 最近删除」里恢复。', '删除', true]);
    assert.ok(liveCard(S(), id), '取消了：还在');
    env.answer = true;
    fid(main, 'ed-del').click();
    await settle();
    assert.equal(liveCard(S(), id), null);
    assert.equal(S().data.cards[id].deleted, true, '软删除（最近删除里能恢复）');
    assert.equal(env.navs.at(-1), 'replace:/cards');
    assert.deepEqual([env.removed.c, env.removed.undoLabel], ['cards', '已删除「Harbor Miles Mastercard」']);
    assert.equal(env.guard, null, '离开前不再问');
    assert.equal(env.storage.getItem(DRAFT + id), null, '改了一半的草稿不留');
    main = env.mount({ sub: 'new' });
    assert.equal(fid(main, 'ed-del'), null);
  } finally { env.done(); }
});

test('别的设备改了这张卡：没改过的表单换成新的样子；正在改的不冲掉，保存时只放这一页改过的字段（别的设备改的留着）', async () => {
  const env = setup();
  try {
    const id = 'c_demo_ink';
    const main = env.mount({ id });
    const remote = (patch) => { const s = structuredClone(S()); s.data.cards[id] = { ...s.data.cards[id], ...patch, updatedAt: s.data.cards[id].updatedAt + 1000 }; state.applyRemote(s); };
    remote({ ending: '6651' });
    await settle();
    assert.equal(fid(env.main, 'ed-ending').value, '6651', '没改过：换成新的');
    await type(fid(env.main, 'ed-name'), 'Ink（我的）');
    remote({ ending: '6652', sub: { ...S().data.cards[id].sub, paid: 'yes', got: '2026-12-01' } });
    await settle();
    assert.equal(fid(env.main, 'ed-name').value, 'Ink（我的）', '改过的：打的字还在');
    assert.equal(fid(env.main, 'ed-ending').value, '6651', '改过的表单不重画');
    fid(env.main, 'ed-save').click();
    await settle();
    const c = liveCard(S(), id);
    assert.deepEqual([c.name, c.ending, c.sub.paid, c.sub.got], ['Ink（我的）', '6652', 'yes', '2026-12-01'], '这一页没动的字段：用别的设备改的');
  } finally { env.done(); }
});

test('别的设备删了这张卡：没改过就回「信用卡」并说一声；改过的保存时问要不要存成新的；地址里的卡不在 → 回「信用卡」', async () => {
  const env = setup();
  try {
    const kill = (id) => state.mutate(s => { s.data.cards[id] = deletedRecord(s.data.cards[id]); });
    env.mount({ id: 'c_demo_quicksilver' });
    kill('c_demo_quicksilver');
    await settle();
    assert.deepEqual([env.navs.at(-1), env.toasts.at(-1).msg], ['replace:/cards', '这张卡不在了']);
    const main = env.mount({ id: 'c_demo_northwind' });
    await type(fid(main, 'ed-name'), 'Northwind（改）');
    kill('c_demo_northwind');
    await settle();
    assert.equal(fid(env.main, 'ed-name').value, 'Northwind（改）', '改过的：留着');
    env.answer = false;
    fid(env.main, 'ed-save').click();
    await settle();
    assert.equal(env.confirms.at(-1).message, '这张卡已在别的设备上删除。把修改存成一张新卡？');
    assert.equal(env.confirms.at(-1).confirmLabel, '存成新的');
    env.answer = true;
    fid(env.main, 'ed-save').click();
    await settle();
    const fresh = Object.values(S().data.cards).find(c => c.name === 'Northwind（改）');
    assert.ok(fresh && fresh.id !== 'c_demo_northwind' && !fresh.deleted);
    assert.deepEqual([fresh.issuer, fresh.ending], ['Northwind Bank', '5521']);
    assert.equal(env.navs.at(-1), 'replace:/c/' + fresh.id);
    env.mount({ id: 'c_nope' });
    await settle();
    assert.deepEqual([env.navs.at(-1), env.toasts.at(-1).msg], ['replace:/cards', '这张卡不在了']);
    assert.equal(env.handle, null, '没画页面');
  } finally { env.done(); }
});

test('三种语言：英文、繁体的标题、占位字、卡种（繁体照台湾说法）', async () => {
  let env = setup({ lang: 'en' });
  try {
    const main = env.mount({ id: 'c_demo_brilliant' });
    assert.equal(main.querySelector('h1').textContent, 'Edit card');
    assert.equal(fid(main, 'ed-name').placeholder, 'From catalog: Marriott Brilliant');
    assert.deepEqual(['ed-business-null', 'ed-business-false', 'ed-business-true'].map(f => fid(main, f).textContent), ['Catalog', 'Personal', 'Business']);
    assert.equal(btn(main, 'Delete card').tag, 'button');
  } finally { env.done(); }
  env = setup({ lang: 'zh-Hant-TW' });
  try {
    const main = env.mount({ id: 'c_demo_brilliant' });
    assert.equal(main.querySelector('h1').textContent, '編輯信用卡');
    assert.equal(fid(main, 'ed-fee').placeholder, '跟著資料：$550');
    assert.equal(fid(main, 'ed-status-closed').textContent, '已停卡');
    assert.equal(btn(main, '儲存').tag, 'button');
  } finally { env.done(); }
});

test('工作副本：cardWorking / cardInput 来回不变；周年日的几种写法', () => {
  const env = setup();
  try {
    const c = S().data.cards.c_demo_hyatt;
    const w = editView.cardWorking(c);
    assert.deepEqual([w.fee, w.business, w['sub.spend'], w['sub.spent'], w['sub.n'], w['sub.unit'], w.boost], ['95', null, '3000', '1850', '3', 'months', '']);
    // 以前的记录只记了「还没到账」、没记达标没有：进度显示待确认，不改就原样交回（不补 met）
    assert.deepEqual(w['sub.progress'], { stage: 'unknown', paid: 'no', met: '', hadMet: false, changed: false });
    const input = editView.cardInput(w);
    assert.deepEqual([input.sub.spend, input.sub.months, input.sub.days, input.sub.paid, 'met' in input.sub, input.status], ['3000', '3', '', 'no', false, 'spending']);
    const received = { ...w['sub.progress'], stage: 'received', paid: 'yes', met: 'yes', changed: true };
    const d = editView.cardInput({ ...w, 'sub.unit': 'days', 'sub.n': '90', 'sub.basis': true, 'sub.progress': received, 'sub.got': '2026-12-01' });
    assert.deepEqual([d.sub.months, d.sub.days, d.sub.basis, d.sub.got, d.sub.paid, d.sub.met], ['', '90', 'unclear', '2026-12-01', 'yes', 'yes']);
    const qualified = { ...w['sub.progress'], stage: 'qualified', paid: 'no', met: 'yes', changed: true };
    assert.equal(editView.cardInput({ ...w, 'sub.progress': qualified, 'sub.got': '2026-12-01' }).sub.got, '', '没到账：到账日期不存');
    for (const [a, b] of [['1/9', '01-09'], ['1-9', '01-09'], ['0109', '01-09'], ['12.31', '12-31'], ['1月9日', '01-09'], ['', ''], ['abc', 'abc'], ['１/９', '01-09']]) {
      assert.equal(editView.annivText(a), b, a);
    }
  } finally { env.done(); }
});

test('存的日期不是 YYYY-MM-DD（导入的旧写法）：先用文字框，看得到原来写的；保存时标出来，改成日期框能认的写法才存', async () => {
  const env = setup();
  try {
    const id = 'c_demo_active';
    const s = structuredClone(S());
    s.data.cards[id] = { ...s.data.cards[id], openDate: '2025/01/15', reminders: [{ key: 'r_odd', date: '1月5日', text: '旧提醒', done: false }], updatedAt: s.data.cards[id].updatedAt + 1000 };
    state.applyRemote(s);
    const main = env.mount({ id });
    const open = fid(main, 'ed-openDate');
    assert.deepEqual([open.attrs.type, open.value], ['text', '2025/01/15'], '日期框放不进去（会显示成空的）：文字框');
    assert.equal(fid(main, 'rem-date-r_odd').attrs.type, 'text');
    assert.equal(fid(main, 'ed-closeDate').attrs.type, 'date', '空的、合法的照样是日期框');
    fid(main, 'ed-save').click();
    await settle();
    assert.equal(errOf(open), '日期不对');
    assert.equal(document.activeElement, open);
    await type(open, '2025-01-15');
    await pickDate(fid(main, 'rem-date-r_odd'), '2027-01-05');
    fid(main, 'ed-save').click();
    await settle();
    const c = liveCard(S(), id);
    assert.deepEqual([c.openDate, c.reminders[0].date], ['2025-01-15', '2027-01-05']);
  } finally { env.done(); }
});

test('开卡奖励的「要求」：自己写一句话（不用写「要求：」），存进 sub.req；以前导入的带「要求：」的只显示后面那句，以前存的条件原文不显示、保存时原样留着', async () => {
  const legacy = demoState();
  Object.assign(legacy.data.cards.c_demo_brilliant.sub, { req: '要求: 开卡 6 个月内消费 $6,000', terms: '100k Marriott Bonvoy Points (要求: 开卡 6 个月内消费 $6,000)' });
  const env = setup({ seed: false });
  state.applyRemote(legacy);
  try {
    const id = 'c_demo_brilliant';
    const main = env.mount({ id });
    const req = fid(main, 'ed-sub-req');
    assert.deepEqual([req.tag, req.value], ['textarea', '开卡 6 个月内消费 $6,000'], '去掉开头的「要求:」，页面上自己会写');
    assert.ok(!main.textContent.includes('(要求:'), '条件原文不显示');
    assert.equal(byCls(main, 'ed-legacy'), undefined, '原文里的要求就是现在的要求：不问');
    await type(req, '  开卡 6 个月内消费 $6,000，再加一笔海外消费  ');
    fid(main, 'ed-save').click();
    await settle();
    const c = liveCard(S(), id);
    assert.deepEqual([c.sub.req, c.sub.terms], ['开卡 6 个月内消费 $6,000，再加一笔海外消费', '100k Marriott Bonvoy Points (要求: 开卡 6 个月内消费 $6,000)'],
      '要求去掉两头的空格；不认识了的旧字段原样留着');
  } finally { env.done(); }
});

test('以前导入的卡、原文里的要求拿不准：「要求」下面说一句、引出原文里的要求；「加进要求」填进去，保存了就不再问，原文照样留着', async () => {
  const legacy = demoState();
  // 以前的版本存的：开卡奖励里没有 req；条件原文是自己在「条件原文」里写的（没有「(要求: …)」括号）
  const sub = { ...legacy.data.cards.c_demo_brilliant.sub, terms: '编的条件：开卡 6 个月内消费 $6,000，还要绑一张编的会员卡' };
  delete sub.req;
  legacy.data.cards.c_demo_brilliant.sub = sub;
  const env = setup({ seed: false });
  state.applyRemote(legacy);
  try {
    const id = 'c_demo_brilliant';
    const main = env.mount({ id });
    const note = byCls(main, 'ed-legacy');
    assert.ok(note && !note.hidden, '「要求」下面的提示');
    assert.equal(byCls(note, 'ed-legacy-q').textContent, '编的条件：开卡 6 个月内消费 $6,000，还要绑一张编的会员卡');
    assert.equal(fid(main, 'ed-sub-req').value, '', '拿不准的没有自动补');
    await fid(main, 'ed-legacy-add').click();
    assert.equal(fid(main, 'ed-sub-req').value, '编的条件：开卡 6 个月内消费 $6,000，还要绑一张编的会员卡');
    assert.equal(note.hidden, true);
    assert.equal(document.activeElement, fid(main, 'ed-sub-req'));
    fid(main, 'ed-save').click();
    await settle();
    const c = liveCard(S(), id);
    assert.deepEqual([c.sub.req, c.sub.terms, c.hintsOff], ['编的条件：开卡 6 个月内消费 $6,000，还要绑一张编的会员卡', '编的条件：开卡 6 个月内消费 $6,000，还要绑一张编的会员卡', ['req']]);
    assert.equal(byCls(env.mount({ id }), 'ed-legacy'), undefined, '处理过了：不再说');
  } finally { env.done(); }
});

test('地址带 ?focus=notes / req（复核里的「编辑笔记」「去编辑」）：打开时焦点给「策略与笔记」/「要求」；认不出的不管', async () => {
  const env = setup();
  try {
    let main = env.mount({ id: 'c_demo_brilliant', query: { focus: 'notes' } });
    assert.equal(document.activeElement, fid(main, 'ed-notes'));
    main = env.mount({ id: 'c_demo_brilliant', query: { focus: 'req' } });
    assert.equal(document.activeElement, fid(main, 'ed-sub-req'));
    main = env.mount({ id: 'c_demo_brilliant', query: { focus: 'constructor' } });
    assert.notEqual(document.activeElement, fid(main, 'ed-notes'));
  } finally { env.done(); }
});

test('开卡奖励的依据、条款的持有要求（下面写按开卡日期算的那天）、附带的权益（加、改、删；写了期限没写名字的标在那一组下面、不存）', async () => {
  const env = setup();
  try {
    const id = 'c_demo_hyatt';
    const main = env.mount({ id });
    const rows = () => main.querySelectorAll('.perk-row');
    assert.deepEqual(rows().map(r => [fid(r, 'perk-name-' + r.dataset.key).value, fid(r, 'perk-n-' + r.dataset.key).value, (o => o.attrs.value ?? o.value)(fid(r, 'perk-unit-' + r.dataset.key).children.find(o => o.selected))]),
      [['前 2 个月餐饮多给 2 倍', '2', 'months']], '演示数据里编的那一项');
    await type(fid(main, 'ed-sub-ref'), 'https://example.com/hyatt-terms');
    await type(fid(main, 'ed-sub-holdN'), '12');
    const holdRow = fid(main, 'ed-sub-holdN').parent.parent;
    assert.equal(byCls(holdRow, 'ed-live').textContent, '按开卡 / 开户日期计算：2027年10月20日前关闭，奖励可能被追回。');
    await type(fid(main, 'ed-sub-holdNote'), '编的：一年内关卡会收回奖励');
    await fid(main, 'ed-sub-perk-add').click();
    const added = rows().at(-1);
    assert.equal(document.activeElement, fid(added, 'perk-name-' + added.dataset.key), '新加的一行：焦点给「是什么」');
    await type(fid(added, 'perk-n-' + added.dataset.key), '90');
    fid(main, 'ed-save').click();
    await settle();
    assert.equal(byCls(byCls(main, 'perk-box'), 'f-err').textContent, '请填写附带的权益名称');
    assert.equal(liveCard(S(), id).sub.ref, '', '有错不存');
    await type(fid(added, 'perk-name-' + added.dataset.key), '编的限期权益');
    const unit = fid(added, 'perk-unit-' + added.dataset.key);
    unit.value = 'days';
    await unit.fire('change');
    // 删掉原来那一项：焦点给顶上来的那一行的删除
    const first = rows()[0];
    await fid(first, 'perk-del-' + first.dataset.key).click();
    assert.equal(rows().length, 1);
    assert.equal(document.activeElement, fid(rows()[0], 'perk-del-' + rows()[0].dataset.key));
    fid(main, 'ed-save').click();
    await settle();
    const c = liveCard(S(), id);
    assert.deepEqual([c.sub.ref, c.sub.holdMonths, c.sub.holdDays, c.sub.holdNote], ['https://example.com/hyatt-terms', 12, null, '编的：一年内关卡会收回奖励']);
    assert.deepEqual(c.sub.perks.map(p => [p.name, p.months, p.days, p.until]), [['编的限期权益', null, 90, '']]);
    assert.equal(c.sub.offer, '30k Hyatt Points', '别的没动');
  } finally { env.done(); }
});

test('没写奖励、只有以前的条件原文的卡：「要求」那几格也露出来，?focus=req 焦点给得到', async () => {
  const legacy = demoState();
  const sub = { ...legacy.data.cards.c_demo_double.sub, offer: '', terms: '编的条件 (要求: 消费 $500) (要求: 绑定编的账户)' };
  delete sub.req;
  legacy.data.cards.c_demo_double.sub = sub;
  const env = setup({ seed: false });
  state.applyRemote(legacy);
  try {
    const main = env.mount({ id: 'c_demo_double', query: { focus: 'req' } });
    assert.equal(rowHidden(fid(main, 'ed-sub-req')), false);
    assert.equal(document.activeElement, fid(main, 'ed-sub-req'));
    assert.equal(byCls(byCls(main, 'ed-legacy'), 'ed-legacy-q').textContent, '编的条件 · 消费 $500 · 绑定编的账户');
  } finally { env.done(); }
});

test('发卡行那一格：连着资料库的卡可以选「跟随资料库 / 自定义」；写的字认不出是资料库那一家的默认自定义，改成跟随以后写的字照样留着（申请时记的）', async () => {
  const env = setup();
  try {
    state.mutate(s => { s.data.cards.c_demo_brilliant.issuer = 'Barclays / JetBlue'; });
    const main = env.mount({ id: 'c_demo_brilliant' });
    const segBtn = (/** @type {string} */ v) => fid(main, 'ed-bankMode-' + v);
    const help = () => byCls(segBtn('catalog').parent.parent, 'ed-live').textContent;
    assert.deepEqual([segBtn('catalog').attrs['aria-pressed'], segBtn('custom').attrs['aria-pressed']], ['false', 'true'], '写的是别家：当成自定义');
    assert.equal(help(), '显示你填写的，不随资料库变化。');
    segBtn('catalog').click();
    await settle();
    assert.equal(segBtn('catalog').attrs['aria-pressed'], 'true');
    assert.equal(help(), '显示资料库的「American Express」，换发卡行生效后自动更新；上面填写的保留为申请时的记录。');
    fid(main, 'ed-save').click();
    await settle();
    const c = S().data.cards.c_demo_brilliant;
    assert.deepEqual([c.bankMode, c.issuer], ['catalog', 'Barclays / JetBlue'], '跟随以后写的字不清掉');
  } finally { env.done(); }
});

test('以前的卡（只记了「还没到账」、没有 met）打开就保存：不盖新时间、不写 met；选「已到账」时到账日期空着；新建的开卡日期框空着', async () => {
  const env = setup();
  try {
    const id = 'c_demo_hyatt';
    const before = JSON.parse(JSON.stringify(S().data.cards[id]));
    assert.ok(!('met' in before.sub));
    let main = env.mount({ id });
    assert.equal(fid(main, 'ed-sub-stage').children.find(o => o.selected).textContent, '待确认');
    assert.match(helps(fid(main, 'ed-sub-stage')).join(' '), /以前只记了「还没到账」，没有记是否达标/);
    fid(main, 'ed-save').click();
    await settle();
    assert.equal(S().data.cards[id].updatedAt, before.updatedAt, '内容没变：不盖新时间');
    assert.ok(!('met' in S().data.cards[id].sub), '不凭空写 met');
    main = env.mount({ id });
    await choose(fid(main, 'ed-sub-stage'), 'received');
    assert.deepEqual([rowHidden(fid(main, 'ed-sub-got')), fid(main, 'ed-sub-got').value], [false, ''], '到账日期不默认今天');
  } finally { env.done(); }
  const env2 = setup();
  try {
    const main = env2.mount({ sub: 'new', query: { product: 'amex-marriott-brilliant' } });
    assert.equal(fid(main, 'ed-openDate').value, '', '开卡日期不默认今天');
  } finally { env2.done(); }
});

test('更多设置：新建的卡收着（选了资料库的卡时名字、发卡行、年费、卡种在里面）；自己填的卡这几格在上面；收起、换位置不清空值；保存时里面有错先展开、焦点给那一格；和资料库不一样的才展开', async () => {
  const env = setup();
  const inMore = (main, f) => !!find(byCls(main, 'ed-more-box'), el => el === fid(main, f));
  const isOpen = el => el.open === true || (el.open !== false && 'open' in el.attrs);
  try {
    let main = env.mount({ sub: 'new', query: { product: 'chase-hyatt' } });
    const more = byCls(main, 'ed-more-box');
    assert.equal(isOpen(more), false, '新建：收着');
    assert.equal(more.children[0].textContent, '更多设置');
    assert.deepEqual(['ed-name', 'ed-issuer', 'ed-fee', 'ed-business-null', 'ed-anniv'].map(f => inMore(main, f)), [true, true, true, true, true]);
    assert.equal(inMore(main, 'ed-ending'), false, '尾号常用：在上面');
    await type(fid(main, 'ed-fee'), 'abc');
    fid(main, 'ed-save').click();
    await settle();
    assert.equal(isOpen(more), true, '里面有错：先展开');
    assert.equal(document.activeElement, fid(main, 'ed-fee'));
    assert.notEqual(errOf(fid(main, 'ed-fee')), '');
    await type(fid(main, 'ed-fee'), '120');
    more.open = false;                                     // 收起来：只是不显示
    assert.equal(fid(main, 'ed-fee').value, '120');
    fid(main, 'ed-save').click();
    await settle();
    const saved = Object.values(S().data.cards).find(c => c.product === 'chase-hyatt' && c.fee === 120);
    assert.ok(saved, '收着的值照样存');
    // 自己填的卡：名字、发卡行、年费、卡种没有资料可跟，留在上面；换成资料库的卡时挪进「更多设置」，写着的值不动
    main = env.mount({ sub: 'new' });
    env.sheet().close();
    await settle();
    assert.deepEqual(['ed-name', 'ed-issuer', 'ed-fee', 'ed-business-false'].map(f => inMore(main, f)), [false, false, false, false]);
    await type(fid(main, 'ed-fee'), '49');
    fid(main, 'ed-product').click();
    await env.pick('chase-hyatt');
    assert.deepEqual([inMore(main, 'ed-fee'), fid(main, 'ed-fee').value], [true, '49']);
    assert.equal(isOpen(byCls(main, 'ed-more-box')), false, '换位置不自己展开');
    fid(main, 'ed-product').click();
    await env.pick('');
    assert.deepEqual([inMore(main, 'ed-fee'), fid(main, 'ed-fee').value], [false, '49']);
  } finally { env.done(); }
  // 已有的卡：照资料库写下的年费（导入的）不算改过；和资料库不一样的年费、AU 才展开
  for (const [id, want] of [['c_demo_hyatt', false], ['c_demo_double', false], ['c_demo_brilliant', false], ['c_demo_aeroplan_au', true]]) {
    const e = setup();
    try { assert.equal(isOpen(byCls(e.mount({ id }), 'ed-more-box')), want, id); } finally { e.done(); }
  }
});

test('保存有错：焦点给页面上第一个错的（「更多设置」在最下面，里面的格子建得早也排在后面）；有错的格子收在里面的也展开', async () => {
  const env = setup();
  try {
    const main = env.mount({ sub: 'new', query: { product: 'chase-hyatt' } });
    await type(fid(main, 'ed-sub-offer'), '60k');
    await type(fid(main, 'ed-sub-spend'), 'zzz');
    await type(fid(main, 'ed-fee'), 'abc');
    fid(main, 'ed-save').click();
    await settle();
    assert.equal(document.activeElement, fid(main, 'ed-sub-spend'), '开卡奖励在「更多设置」上面');
    assert.notEqual(errOf(fid(main, 'ed-fee')), '');
    assert.equal(byCls(main, 'ed-more-box').open, true, '年费也错了：展开给人看');
  } finally { env.done(); }
});

test('更多设置：导入时写下的发卡行就是资料库那一家、名字就是这张卡的叫法，不算改过（收着）；写了别家发卡行、自己起的名字才展开', async () => {
  const isOpen = el => el.open === true || (el.open !== false && 'open' in el.attrs);
  for (const [over, want, why] of [[{ issuer: 'Chase' }, false, '同一家'], [{ issuer: 'Barclays' }, true, '别家'], [{ name: 'World of Hyatt' }, false, '资料库的短名'], [{ name: '凯悦那张' }, true, '自己起的']]) {
    const env = setup();
    try {
      state.mutate(s => { Object.assign(s.data.cards.c_demo_hyatt, over); });
      assert.equal(isOpen(byCls(env.mount({ id: 'c_demo_hyatt' }), 'ed-more-box')), want, why);
    } finally { env.done(); }
  }
});

test('接着草稿改：草稿里改过「更多设置」里的格子就展开（值、修改时间都不动）；只改了上面的照样收着', async () => {
  const isOpen = el => el.open === true || (el.open !== false && 'open' in el.attrs);
  const storage = fakeStorage();
  let env = setup({ storage });
  try {
    let main = env.mount({ id: 'c_demo_hyatt' });
    assert.equal(isOpen(byCls(main, 'ed-more-box')), false);
    await type(fid(main, 'ed-anniv'), '03-15');              // 收在「更多设置」里的周年日
    env.handle.flush();
    const before = JSON.stringify(S().data.cards.c_demo_hyatt);
    main = env.mount({ id: 'c_demo_hyatt' });
    assert.ok(byCls(main, 'ed-draft'), '接着上次没保存的修改');
    assert.equal(isOpen(byCls(main, 'ed-more-box')), true, '改过的格子在里面：展开');
    assert.equal(fid(main, 'ed-anniv').value, '03-15', '值是草稿里的');
    assert.equal(JSON.stringify(S().data.cards.c_demo_hyatt), before, '没存、没盖新时间');
    btn(main, '放弃修改').click();
  } finally { env.done(); }
  env = setup({ storage });
  try {
    let main = env.mount({ id: 'c_demo_hyatt' });
    await type(fid(main, 'ed-ending'), '9999');               // 上面的尾号
    env.handle.flush();
    main = env.mount({ id: 'c_demo_hyatt' });
    assert.ok(byCls(main, 'ed-draft'));
    assert.equal(isOpen(byCls(main, 'ed-more-box')), false, '只改了上面的：收着');
  } finally { env.done(); }
});

test('选了年费没确认的产品：年费的占位字不写「跟着资料：免年费」，说资料库未确认、如已知请填写；没有「固定为」的按钮', async () => {
  const { CARDS } = await import('../src/data/catalog.js');
  const mc = CARDS.find(c => c.id === 'micro-center-insider');
  const env = setup();
  try {
    useCatalog([...demoCatalog, mc]);
    const main = env.mount({ sub: 'new', query: { product: 'micro-center-insider' } });
    await settle();
    assert.equal(fid(main, 'ed-fee').placeholder, '资料库未确认年费，如已知请填写');
    assert.ok(helps(fid(main, 'ed-fee')).some(x => /留空表示未知，不当作免年费/.test(x)), helps(fid(main, 'ed-fee')).join(' / '));
    assert.equal(fid(main, 'ed-fee-fix'), null);
  } finally { env.done(); }
});
