// 记一笔的面板（ui/usageSheet.js，假 DOM + 真的 state.js，只用内存）：上面的卡、这一期、已用多少；记一笔（默认金额、日期、校验）、全部用完、
// 删一笔和撤销、按张数的、4 年一次的（在等的、能用的）、选到别的期、以前几期、说明、不追踪 / 重新追踪、删除自定义福利、关面板前问、
// 数据变了面板跟着变（打的字不丢、卡删了就关、打开它的页面整页重画以后照样跟着变）。资料库换成编的几张卡（useCatalog），卡、日期、金额全是编的；今天固定是 2026-12-03
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import * as state from '../src/core/state.js';
import { useCatalog } from '../src/core/catalog.js';
import { normalizeCard, normalizeUsage } from '../src/core/store.js';
import { addUse, removeExtra } from '../src/core/benefits.js';
import { diffDays } from '../src/core/days.js';
import { setLang, t } from '../src/i18n.js';
import { L } from '../src/data/l.js';
import { openUsage, rangeText, dayText, amountText, leftText } from '../src/ui/usageSheet.js';
import { Element, all, find, installDom } from './helpers/dom.mjs';

const DAY = '2026-12-03';
const T0 = 1_790_000_000_000;
const nm = (en, zh, tw = zh) => L(en, zh, tw);
const P = (id, short, fee, benefits) => ({
  id, issuer: 'amex', name: short + ' Card', short, network: 'amex', kind: 'personal', fee, program: 'mr', face: ['#445566', '#223344'],
  earn: [{ rate: 1, cats: ['other'] }], benefits, perks: [], sources: [], verified: '', asOf: '2026-06',
});
useCatalog([
  P('t-travel', 'Travel', 695, [
    { key: 'ride', name: nm('Ride credit', '打车额度', '叫車額度'), value: 15, values: { '12': 35 }, period: 'month' },
    { key: 'air', name: nm('Flight credit', '机票额度', '機票額度'), value: 50, period: 'quarter', enroll: true, note: nm('Book directly with an airline.', '直接向航空公司买机票。', '直接向航空公司買機票。') },
    { key: 'resort', name: nm('Resort credit', '度假村额度', '度假村額度'), value: 200, period: 'half' },
    { key: 'clear', name: nm('CLEAR credit', 'CLEAR 额度', 'CLEAR 額度'), value: 209, period: 'year' },
    { key: 'fnr', name: nm('Free night', '免费房晚', '免費住宿券'), count: 1, period: 'cardYear', worth: 400 },
    { key: 'ge', name: nm('Global Entry credit', 'Global Entry 额度', 'Global Entry 額度'), value: 120, period: '4y' },
    { key: 'promo', name: nm('Welcome promo', '新户礼', '新戶禮'), value: 100, period: 'once', until: '2027-06-30' },
    { key: 'gone', name: nm('Old credit', '没了的额度', '沒了的額度'), value: 10, period: 'month', until: '2026-06-30' },
  ]),
  P('t-hotel', 'Hotel', 95, [{ key: 'night', name: nm('Free night', '免费房晚', '免費住宿券'), count: 1, period: 'cardYear' },
    { key: 'stay', name: nm('Stay credit', '住宿消费额度', '住宿消費額度'), value: 100, period: 'perUse', note: nm('Each qualifying stay.', '每一笔合格的住宿。', '每一筆合格的住宿。') }]),
  // 资料库只写了 2025-09-18 起的版本、以前也有（prior：旧条款没核实）
  P('t-prior', 'Prior', 895, [{ key: 'hotel', name: nm('Hotel credit', '酒店额度', '飯店額度'), value: 300, period: 'half', from: '2025-09-18', prior: true }]),
  // 按账单年度重置的（周年后的第一张账单之后）
  P('t-stmt', 'Statement', 95, [{ key: 'stay', name: nm('Hotel credit', '酒店额度', '飯店額度'), value: 100, period: 'statementYear' }]),
]);
after(() => useCatalog());

/**
 * 编的卡：c_travel（2024-07-14 开，机票额度这一期记了 $32.40、上一期 $50，度假村用完了，Global Entry 2026-02-20 用过）、
 * c_alt（同一种卡，Global Entry 没用过）、c_store（资料库里没有，两项自己加的：生日券 $10 每年、免运费券 2 张每季度）、c_hotel（没填开卡日期）
 */
function world(s) {
  const card = (id, rec) => (s.data.cards[id] = normalizeCard({ createdAt: T0, updatedAt: T0, status: 'active', ...rec }, id));
  const use = (id, cardId, benefit, date, amount, note = '') => (s.data.usage[id] = normalizeUsage({ id, createdAt: T0, updatedAt: T0, card: cardId, benefit, date, amount, note }, id));
  card('c_travel', { product: 't-travel', ending: '1008', openDate: '2024-07-14' });
  card('c_alt', { product: 't-travel', name: 'Alt Travel', ending: '2002', openDate: '2023-12-20' });
  card('c_store', { name: 'Maple Store Card', issuer: 'Synchrony', ending: '7788', openDate: '2026-06-12', fee: 0, extra: [
    { key: 'x_bday', name: '生日券', value: 10, count: null, period: 'year', note: '生日那个月发一张' },
    { key: 'x_ship', name: '免运费券', value: null, count: 2, period: 'quarter', note: '' },
  ] });
  card('c_hotel', { product: 't-hotel', status: 'spending' });
  use('u_air1', 'c_travel', 'air', '2026-10-12', 32.4, '机票改签费');
  use('u_air0', 'c_travel', 'air', '2026-08-01', 50);
  use('u_res', 'c_travel', 'resort', '2026-08-15', 200);
  use('u_ge', 'c_travel', 'ge', '2026-02-20', 120, '续了 Global Entry');
  use('u_bday', 'c_store', 'x_bday', '2026-07-03', 10);
}

const cls = (el, c) => (el.className || el.attrs.class || '').split(' ').includes(c);
const byCls = (root, c) => find(root, el => cls(el, c));
const allCls = (root, c) => all(root, el => cls(el, c));
const fid = (root, f) => root.querySelector(`[data-fid="${f}"]`);
const settle = async (n = 5) => { for (let i = 0; i < n; i++) await new Promise(r => setTimeout(r, 0)); };
const type = async (el, text) => { el.focus(); el.value = text; await el.fire('input'); };
const errOf = (input) => { let p = input.parent; while (p && !cls(p, 'f-row')) p = p.parent; const e = p && byCls(p, 'f-err'); return e && !e.hidden ? e.textContent : null; };
const labelOf = (input) => { let p = input.parent; while (p && !cls(p, 'f-row')) p = p.parent; return byCls(p, 'f-label').textContent; };
const S = () => state.getState();
const uses = (cardId, key) => Object.values(S().data.usage).filter(u => !u.deleted && u.card === cardId && u.benefit === key);

/** 假 ctx（照 app.js）：面板记下内容和底部的按钮，不开真的 <dialog>；数据变了先同步发 'change'，提示条只在真的改了、带 undoLabel 时出 */
function setup({ lang = 'zh-Hans', seed = world } = {}) {
  const dom = installDom();
  setLang(lang);
  state.load({ storage: null });
  state.mutate(s => seed(s));
  const env = { ...dom, toasts: [], sheets: [], confirms: [], answer: true, offs: [], closed: 0 };
  const bus = new Map();
  const on = (ev, fn) => {
    if (!bus.has(ev)) bus.set(ev, new Set());
    bus.get(ev).add(fn);
    const off = () => bus.get(ev).delete(fn);
    env.offs.push(off);
    return off;
  };
  env.listeners = () => (bus.get('change') || new Set()).size;
  const unsub = state.subscribe((s, info) => {
    if (info.undoLabel) env.toasts.push({ msg: info.undoLabel, undo: true });
    for (const fn of [...(bus.get('change') || [])]) fn(info);
  });
  env.ctx = {
    t, lang: () => lang, today: () => DAY, layout: () => 'phone',
    get state() { return S(); }, get local() { return state.getLocal(); },
    mutate: (fn, o) => state.mutate(fn, o),
    toast: (msg, o = {}) => env.toasts.push({ msg, ...o }),
    confirm: async (o) => { env.confirms.push(o); return env.answer; },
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
  env.open = (cardId, key, opts) => openUsage(env.ctx, cardId, key, { onClose: () => env.closed++, ...opts });
  env.sheet = () => env.sheets.at(-1);
  /** 打开面板的页面整页重画（app.js 的 cleanupView）：挂在页面 ctx 上的订阅全部取消 */
  env.cleanupPage = () => { for (const off of env.offs.splice(0)) off(); };
  env.done = () => { unsub(); dom.restore(); setLang('zh-Hans'); };
  return env;
}
/** 面板上看得到的几样 */
function view(env) {
  const el = env.sheet().el;
  const q = c => byCls(el, c);
  return {
    el,
    card: q('us-card-name')?.textContent,
    used: q('us-used')?.textContent, left: q('us-left')?.textContent,
    when: allCls(el, 'us-when').map(x => x.textContent),
    meter: find(el, x => x.attrs.role === 'progressbar') || null,
    amount: fid(el, 'us-amount'), date: fid(el, 'us-date'), note: fid(el, 'us-note'),
    add: fid(el, 'us-add'), all: fid(el, 'us-all'),
    dateIn: q('us-date-in'),
    usesH: byCls(q('us-uses'), 'group-h')?.textContent ?? null, usesHidden: q('us-uses').hidden,
    uses: allCls(el, 'us-use').filter(r => !cls(r, 'us-editing')).map(r => [byCls(r, 'us-use-date').textContent, byCls(r, 'us-use-amt').textContent, byCls(r, 'us-use-note')?.textContent ?? '']),
    none: q('us-none')?.textContent ?? null,
    hist: q('us-hist'), histToggle: fid(el, 'us-hist'),
    histRows: allCls(el, 'us-hist-row').map(r => [byCls(r, 'us-hist-range').textContent, byCls(r, 'us-hist-used').textContent]),
    aboutText: (byCls(el, 'us-about-box') || new Element('div')).children.map(p => p.textContent),
    act: q('us-actions').children[0],
  };
}

test('打开：上面是卡（全名 + 尾号）、已用 $32.40 / $50、还剩、这一期的起止和哪天重置；表单默认是还剩的、今天；焦点给「记一笔」', () => {
  const env = setup();
  try {
    const api = env.open('c_travel', 'air');
    assert.ok(api && typeof api.close === 'function');
    assert.equal(env.sheet().title, '机票额度');
    assert.equal(env.sheet().opts.cls, 'us-sheet');
    const v = view(env);
    assert.equal(v.card, 'Travel Card …1008');
    assert.equal(byCls(v.el, 'cface').attrs['aria-hidden'], 'true', '小卡面只是装饰');
    assert.deepEqual([v.used, v.left], ['已用 $32.40 / $50', '剩 $17.60']);
    assert.deepEqual(v.when, ['这一期：10月1日 – 12月31日', '2027年1月1日重置 · 还有 29 天']);
    assert.equal(v.meter.attrs['aria-label'], 'Travel 机票额度：已用 $32.40，共 $50');
    assert.deepEqual([v.meter.attrs['aria-valuenow'], v.meter.attrs['aria-valuemax']], ['32.4', '50']);
    assert.deepEqual([v.amount.value, v.date.value, v.date.attrs.type, v.note.value], ['17.60', DAY, 'date', '']);
    assert.equal(labelOf(v.amount), '金额');
    assert.ok(byCls(v.el, 'us-cur'), '美元的框前面有个 $');
    assert.equal(byCls(v.date.parent, 'f-help').textContent, '算在这一天所在的那一期');
    assert.equal(v.all.hidden, false);
    assert.deepEqual(env.sheet().opts.foot.map(b => b.textContent), ['全部用完', '记一笔']);
    assert.equal(env.doc.activeElement, v.add);
    assert.equal(v.usesH, '这一期的记录');
    assert.deepEqual(v.uses, [['10月12日', '$32.40', '机票改签费']]);
    assert.equal(fid(v.el, 'us-del-u_air1').attrs['aria-label'], '删除 10月12日 的 $32.40');
    assert.equal(v.act.textContent, '不追踪这一项');
  } finally { env.done(); }
});

test('记一笔：金额、日期不对标在那一格下面（不记）；对了记下来（备注去掉两头空格），提示条能撤销，面板不关、上面的数和下面的几笔跟着变，表单回到默认', async () => {
  const env = setup();
  try {
    env.open('c_travel', 'air');
    let v = view(env);
    await type(v.amount, 'abc');
    await v.add.click();
    assert.equal(errOf(v.amount), '金额要大于 0，最多两位小数');
    assert.equal(v.amount.attrs['aria-invalid'], 'true');
    assert.equal(env.doc.activeElement, v.amount, '焦点给写错的那一格');
    await type(v.amount, '0');
    assert.equal(errOf(v.amount), null, '改了就先收起错误');
    await v.add.click();
    assert.equal(errOf(v.amount), '金额要大于 0，最多两位小数');
    await type(v.amount, '20');
    v.date.value = '';
    await v.date.fire('input');
    await v.add.click();
    assert.equal(errOf(v.amount), null);
    assert.equal(errOf(v.date), '请填写有效的日期');
    assert.equal(uses('c_travel', 'air').length, 2, '写错的没记');
    assert.equal(env.toasts.length, 0);

    v.date.value = DAY;
    await v.date.fire('input');
    v.note.value = '  午饭  ';
    await v.add.click();
    const mine = uses('c_travel', 'air').find(u => u.date === DAY);
    assert.deepEqual([mine.amount, mine.note], [20, '午饭']);
    assert.deepEqual(env.toasts, [{ msg: '机票额度记了 $20', undo: true }]);
    assert.equal(env.sheets.length, 1, '记完面板不关');
    v = view(env);
    assert.deepEqual([v.used, v.left], ['已用 $52.40 / $50', '已用完'], '超出额度照样记');
    assert.ok(cls(byCls(v.el, 'us-left'), 'done'));
    assert.ok(cls(v.meter, 'meter-ok'), '用完了是绿的');
    assert.deepEqual(v.uses, [['12月3日', '$20', '午饭'], ['10月12日', '$32.40', '机票改签费']], '新的在前');
    assert.deepEqual([v.amount.value, v.date.value, v.note.value], ['', DAY, ''], '还剩 0：金额空着');
    assert.equal(v.all.hidden, true, '还剩 0 时没有「全部用完」');
  } finally { env.done(); }
});

test('全部用完：金额是还剩的（12 月这一期的 $35），用完以后「全部用完」没了、焦点给「记一笔」', async () => {
  const env = setup();
  try {
    env.open('c_travel', 'ride');
    let v = view(env);
    assert.deepEqual([v.used, v.amount.value], ['已用 $0 / $35', '35'], '按月份给的额度：12 月是 $35');
    await type(v.amount, '3');
    v.all.focus();
    await v.all.click();
    assert.deepEqual(uses('c_travel', 'ride').map(u => u.amount), [35], '不管框里写的，记还剩的');
    assert.deepEqual(env.toasts, [{ msg: '打车额度记了 $35', undo: true }]);
    v = view(env);
    assert.deepEqual([v.used, v.left], ['已用 $35 / $35', '已用完']);
    assert.equal(v.all.hidden, true);
    assert.equal(env.doc.activeElement, v.add);
  } finally { env.done(); }
});

test('删一笔：✕ 软删除（提示条能撤销），焦点给下一笔 / 「记一笔」；撤销以后面板跟着回来', async () => {
  const env = setup();
  try {
    state.mutate(s => addUse(s, { card: 'c_travel', benefit: 'air', date: '2026-11-02', amount: 5 }, T0 + 5000));
    env.open('c_travel', 'air');
    let v = view(env);
    assert.deepEqual(v.uses.map(r => r[0]), ['11月2日', '10月12日']);
    const first = uses('c_travel', 'air').find(u => u.date === '2026-11-02');
    await fid(v.el, 'us-del-' + first.id).click();
    assert.ok(S().data.usage[first.id].deleted, '软删除');
    assert.deepEqual(env.toasts, [{ msg: '已删除 11月2日 的 $5', undo: true }]);
    v = view(env);
    assert.deepEqual(v.uses.map(r => r[0]), ['10月12日']);
    assert.equal(env.doc.activeElement, fid(v.el, 'us-del-u_air1'), '焦点给下一笔的 ✕');
    await fid(v.el, 'us-del-u_air1').click();
    v = view(env);
    assert.deepEqual([v.used, v.uses.length, v.none], ['已用 $0 / $50', 0, '这一期还没有记录']);
    assert.equal(env.doc.activeElement, v.add, '一笔都没了：焦点给「记一笔」');
    // 撤销（提示条在面板里也按得到）：数据变了，面板自己刷新
    state.undo();
    v = view(env);
    assert.deepEqual(v.uses, [['10月12日', '$32.40', '机票改签费']]);
    assert.equal(v.used, '已用 $32.40 / $50');
  } finally { env.done(); }
});

test('按张数的（自己加的免运费券，每季度 2 张）：框是「张数」、默认 1，写成「已用 1 / 2 张」「剩 1 张」「1 张」；张数不对说张数', async () => {
  const env = setup();
  try {
    env.open('c_store', 'x_ship');
    let v = view(env);
    assert.equal(env.sheet().title, '免运费券');
    assert.equal(v.card, 'Maple Store Card …7788');
    assert.deepEqual([labelOf(v.amount), v.amount.value, v.amount.attrs.inputmode], ['张数', '1', 'numeric']);
    assert.ok(!byCls(v.el, 'us-cur'), '张数前面没有 $');
    assert.deepEqual([v.used, v.left], ['已用 0 / 2 张', '剩 2 张']);
    assert.equal(v.meter.attrs['aria-label'], 'Maple Store Card 免运费券：已用 0 张，共 2 张');
    await type(v.amount, '0');
    await v.add.click();
    assert.equal(errOf(v.amount), '张数要大于 0');
    await type(v.amount, '1');
    await v.add.click();
    assert.deepEqual(uses('c_store', 'x_ship').map(u => u.amount), [1]);
    assert.deepEqual(env.toasts.map(x => x.msg), ['免运费券记了 1 张']);
    v = view(env);
    assert.deepEqual([v.used, v.left, v.amount.value], ['已用 1 / 2 张', '剩 1 张', '1'], '张数还是默认 1');
    assert.deepEqual(v.uses, [['12月3日', '1 张', '']]);
    await v.all.click();
    v = view(env);
    assert.deepEqual([v.used, v.left], ['已用 2 / 2 张', '已用完']);
    // 说明里是自己加的：没有资料库的说明，最下面是「删除这个自定义福利」
    assert.deepEqual(v.aboutText, ['每季度重置（1/1、4/1、7/1、10/1）']);
    assert.equal(v.act.textContent, '删除这个自定义福利');
  } finally { env.done(); }
});

test('4 年一次的：用过的写上次哪天用的、哪天起又能用，「已用过」，没有「全部用完」，表单照样能记；4 年内没用过的「随时可用」、默认 $120', async () => {
  const env = setup();
  try {
    env.open('c_travel', 'ge');
    let v = view(env);
    const n = diffDays(DAY, '2030-02-20');
    assert.deepEqual(v.when, ['上次使用：2月20日', `2030年2月20日起可再次使用 · 还有 ${n} 天`]);
    assert.deepEqual([v.used, v.left], ['已用 $120 / $120', '已用过']);
    assert.deepEqual([v.amount.value, v.all.hidden], ['', true]);
    assert.deepEqual(v.uses, [['2月20日', '$120', '续了 Global Entry']]);
    assert.equal(v.hist.hidden, true, '以前没有别的 4 年');
    assert.deepEqual(v.aboutText, ['用过以后 4 年才能再用']);
    await type(v.amount, '15');
    await v.add.click();
    assert.equal(uses('c_travel', 'ge').length, 2);
    v = view(env);
    assert.equal(v.used, '已用 $135 / $120');
    assert.equal(v.when[0], '上次使用：12月3日');
    env.sheet().close();

    env.open('c_alt', 'ge');
    v = view(env);
    assert.deepEqual(v.when, ['随时可用']);
    assert.deepEqual([v.used, v.left, v.amount.value, v.all.hidden], ['已用 $0 / $120', '剩 $120', '120', false]);
    assert.equal(v.usesHidden, true, '4 年内没用过：不列「这一期的记录」');
  } finally { env.done(); }
});

test('一次性的：写到哪天有效，记过的全部列在「记录」；没有以前几期', () => {
  const env = setup();
  try {
    env.open('c_travel', 'promo');
    const v = view(env);
    assert.deepEqual(v.when, ['2027年6月30日以前有效']);
    assert.deepEqual([v.usesH, v.none], ['记录', '还没有记录']);
    assert.equal(v.hist.hidden, true);
    assert.deepEqual(v.aboutText, ['只有一次']);
  } finally { env.done(); }
});

test('日期选到别的期：说一句算在哪一期，金额框（没动过）换成那一期还剩的，「全部用完」按那一期；记完日期回到今天', async () => {
  const env = setup();
  try {
    env.open('c_travel', 'air');
    let v = view(env);
    assert.equal(v.dateIn.hidden, true);
    v.date.value = '2026-08-24';
    await v.date.fire('change');
    assert.equal(v.dateIn.hidden, false);
    assert.equal(v.dateIn.textContent, '这一笔算在 7月1日 – 9月30日 那一期');
    assert.deepEqual([v.amount.value, v.all.hidden], ['', true], '上一期已经用完了');
    v.date.value = '2026-05-10';
    await v.date.fire('input');
    assert.equal(v.dateIn.textContent, '这一笔算在 4月1日 – 6月30日 那一期');
    assert.deepEqual([v.amount.value, v.all.hidden], ['50', false]);
    await v.all.click();
    assert.deepEqual(uses('c_travel', 'air').filter(u => u.date === '2026-05-10').map(u => u.amount), [50]);
    v = view(env);
    assert.deepEqual([v.date.value, v.dateIn.hidden, v.amount.value], [DAY, true, '17.60'], '回到今天这一期');
    assert.equal(v.used, '已用 $32.40 / $50', '记的是以前那一期：这一期不变');
    // 框动过的不碰
    await type(v.amount, '8');
    v.date.value = '2026-04-02';
    await v.date.fire('input');
    assert.equal(v.amount.value, '8');
  } finally { env.done(); }
});

test('以前几期：收着，点「以前」展开每一期的起止和用了多少 / 额度（近的在前，最多 8 期，开卡以前的不列）', async () => {
  const env = setup();
  try {
    env.open('c_travel', 'air');
    let v = view(env);
    assert.equal(v.hist.hidden, false);
    assert.equal(v.histToggle.attrs['aria-expanded'], 'false');
    assert.deepEqual(v.histRows, []);
    await v.histToggle.click();
    v = view(env);
    assert.equal(v.histToggle.attrs['aria-expanded'], 'true');
    assert.deepEqual(v.histRows.slice(0, 4), [['7月1日 – 9月30日', '已用 $50 / $50'], ['4月1日 – 6月30日', '已用 $0 / $50'], ['1月1日 – 3月31日', '已用 $0 / $50'], ['2025年10月1日 – 12月31日', '已用 $0 / $50']]);
    assert.equal(v.histRows.length, 8);
    assert.deepEqual(v.histRows.at(-1), ['2024年10月1日 – 12月31日', '已用 $0 / $50']);
    assert.ok(cls(byCls(allCls(v.el, 'us-hist-row')[1], 'us-hist-used'), 'zero'), '没用的那几期淡一点');
    // 数据变了（重画）展开的还展开着
    state.mutate(s => addUse(s, { card: 'c_travel', benefit: 'air', date: '2026-04-15', amount: 12 }, T0 + 9000));
    v = view(env);
    assert.deepEqual(v.histRows[1], ['4月1日 – 6月30日', '已用 $12 / $50']);
    await v.histToggle.click();
    assert.deepEqual(view(env).histRows, []);
  } finally { env.done(); }
});

test('说明：多久重置、资料库的说明、要先登记的；卡年的写周年日', () => {
  const env = setup();
  try {
    env.open('c_travel', 'air');
    assert.deepEqual(view(env).aboutText, ['每季度重置（1/1、4/1、7/1、10/1）', '直接向航空公司买机票。', '需先在发卡行网站登记（enroll）']);
    assert.ok(byCls(view(env).el, 'us-enroll'));
    env.sheet().close();
    env.open('c_travel', 'fnr');
    const v = view(env);
    assert.deepEqual(v.aboutText, ['每年开卡周年日重置', '这张卡的周年日是 7月14日（可在编辑中修改）']);
    assert.deepEqual(v.when, ['这一期：2026年7月14日 – 2027年7月13日', '2027年7月14日重置 · 还有 223 天']);
    assert.deepEqual([v.used, v.left], ['已用 0 / 1 张', '剩 1 张']);
  } finally { env.done(); }
});

test('账单年度的：说明写按周年日推算、怎么改成账单的次日；重置日写「约」', () => {
  const env = setup({ seed: s => { world(s); s.data.cards.c_stmt = normalizeCard({ createdAt: T0, updatedAt: T0, status: 'active', product: 't-stmt', ending: '3003', openDate: '2024-07-14' }, 'c_stmt'); } });
  try {
    env.open('c_stmt', 'stay');
    const v = view(env);
    assert.deepEqual(v.aboutText, ['开卡周年后的第一张账单之后重置', '按这张卡的周年日 7月14日 推算；实际在周年后的第一张账单之后才重置，把周年日改成那张账单的次日就对得上（可在编辑中修改）']);
    assert.deepEqual(v.when, ['这一期：2026年7月14日 – 2027年7月13日', '约2027年7月14日重置 · 还有 223 天']);
  } finally { env.done(); }
});

test('不追踪这一项：关掉面板、写进隐藏，提示条能撤销；改了还没记的先问，留下来就不动', async () => {
  const env = setup();
  try {
    env.open('c_travel', 'air');
    let v = view(env);
    await type(v.note, '还没记的备注');
    env.answer = false;
    await v.act.click();
    assert.equal(env.confirms.length, 1);
    assert.equal(env.confirms[0].message, '放弃没保存的修改？');
    assert.equal(env.sheets.length, 1, '继续编辑：面板还开着');
    assert.deepEqual(S().data.cards.c_travel.hidden, []);
    env.answer = true;
    await v.act.click();
    assert.equal(env.sheets.length, 0);
    assert.equal(env.closed, 1, '关了以后告诉打开它的页面');
    assert.deepEqual(S().data.cards.c_travel.hidden, ['air']);
    assert.deepEqual(env.toasts, [{ msg: '不再追踪「机票额度」', undo: true }]);
    state.undo();
    assert.deepEqual(S().data.cards.c_travel.hidden, []);
  } finally { env.done(); }
});

test('隐藏了的（卡片页「已隐藏」里点开的）：照样能看、能记，最下面是「重新追踪这一项」（面板不关）', async () => {
  const env = setup();
  try {
    state.mutate(s => { s.data.cards.c_travel = { ...s.data.cards.c_travel, hidden: ['clear'] }; });
    env.open('c_travel', 'clear');
    let v = view(env);
    assert.equal(env.sheet().title, 'CLEAR 额度');
    assert.equal(v.act.textContent, '重新追踪这一项');
    await v.act.click();
    assert.deepEqual(S().data.cards.c_travel.hidden, []);
    assert.deepEqual(env.toasts, [{ msg: '重新追踪「CLEAR 额度」', undo: true }]);
    v = view(env);
    assert.equal(env.sheets.length, 1);
    assert.equal(v.act.textContent, '不追踪这一项');
    assert.equal(env.doc.activeElement, v.act);
  } finally { env.done(); }
});

test('删除这个自定义福利：先问（焦点先给取消的 danger），取消就不动；确定了关面板、删掉，记过的几笔留着，提示条能撤销', async () => {
  const env = setup();
  try {
    env.open('c_store', 'x_bday');
    const v = view(env);
    assert.deepEqual(v.aboutText, ['每年 1 月 1 日重置', '生日那个月发一张'], '自己写的备注原样');
    env.answer = false;
    await v.act.click();
    assert.deepEqual(env.confirms.map(c => [c.title, c.message, c.confirmLabel, c.danger]),
      [['删除「生日券」？', '这个自定义福利会从卡上移除，已有的记录会保留；10 秒内可以撤销。', '删除', true]]);
    assert.equal(env.sheets.length, 1);
    assert.equal(S().data.cards.c_store.extra.length, 2);
    env.answer = true;
    await v.act.click();
    assert.equal(env.sheets.length, 0);
    assert.deepEqual(S().data.cards.c_store.extra.map(x => x.key), ['x_ship']);
    assert.ok(!S().data.usage.u_bday.deleted, '记过的几笔不删');
    assert.deepEqual(env.toasts, [{ msg: '已删除「生日券」', undo: true }]);
  } finally { env.done(); }
});

test('关面板前问：改了还没记的（金额、日期、备注）问「放弃没保存的修改？」；没改的直接关', async () => {
  const env = setup();
  try {
    env.open('c_travel', 'air');
    env.sheet().tryClose();
    assert.deepEqual([env.sheets.length, env.confirms.length], [0, 0], '没改：直接关');
    env.open('c_travel', 'air');
    await type(view(env).amount, '9');
    env.answer = false;
    env.sheet().tryClose();
    await settle();
    assert.equal(env.sheets.length, 1);
    assert.deepEqual(env.confirms.map(c => [c.message, c.danger]), [['放弃没保存的修改？', true]]);
    env.answer = true;
    env.sheet().tryClose();
    await settle();
    assert.equal(env.sheets.length, 0);
  } finally { env.done(); }
});

test('数据变了面板跟着变：金额框打了一半的字不丢（同一个框），没动过的换成新的还剩的；关了就不再订阅', async () => {
  const env = setup();
  try {
    env.open('c_travel', 'air');
    let v = view(env);
    const box = v.amount;
    await type(box, '5');
    // 别的设备同步来的一笔
    state.mutate(s => addUse(s, { card: 'c_travel', benefit: 'air', date: '2026-12-01', amount: 10 }, T0 + 7000));
    v = view(env);
    assert.equal(v.used, '已用 $42.40 / $50');
    assert.equal(v.uses.length, 2);
    assert.equal(v.amount, box);
    assert.equal(box.value, '5', '打的字不丢');
    env.sheet().close();
    assert.equal(env.listeners(), 0, '关了就取消订阅');

    env.open('c_travel', 'ride');
    assert.equal(view(env).amount.value, '35');
    state.mutate(s => addUse(s, { card: 'c_travel', benefit: 'ride', date: '2026-12-02', amount: 10 }, T0 + 8000));
    assert.equal(view(env).amount.value, '25', '框没动过：换成新的还剩的');
  } finally { env.done(); }
});

test('卡删掉了、自己加的福利没了：面板关掉，说一声', async () => {
  const env = setup();
  try {
    env.open('c_travel', 'air');
    state.mutate(s => { s.data.cards.c_travel = { ...s.data.cards.c_travel, deleted: true, deletedAt: T0 + 1 }; });
    assert.equal(env.sheets.length, 0);
    assert.deepEqual(env.toasts.map(x => x.msg), ['这张卡已删除']);
    env.open('c_store', 'x_ship');
    state.mutate(s => removeExtra(s, 'c_store', 'x_ship', T0 + 9000));
    assert.equal(env.sheets.length, 0);
    assert.deepEqual(env.toasts.map(x => x.msg).slice(1), ['这项福利已不存在']);
    // 打开时就没有了：说一声，不开面板
    assert.equal(env.open('c_nope', 'air'), null);
    assert.equal(env.open('c_store', 'nope'), null);
    assert.equal(env.sheets.length, 0);
    assert.deepEqual(env.toasts.map(x => x.msg).slice(2), ['这张卡已删除', '这项福利已不存在']);
  } finally { env.done(); }
});

test('打开它的页面整页重画（取消了挂在页面 ctx 上的订阅）：面板重新挂上，照样跟着数据变；自己记的也马上刷新', async () => {
  const env = setup();
  try {
    env.open('c_travel', 'air');
    state.mutate(s => addUse(s, { card: 'c_travel', benefit: 'air', date: '2026-12-01', amount: 1 }, T0 + 7000));
    env.cleanupPage();                        // app.js 在微任务里重画没有 onChange 的页面
    assert.equal(env.listeners(), 0);
    await settle();
    assert.equal(env.listeners(), 1, '重画完又挂上了（只有一份）');
    state.mutate(s => addUse(s, { card: 'c_travel', benefit: 'air', date: '2026-12-02', amount: 2 }, T0 + 8000));
    assert.equal(view(env).used, '已用 $35.40 / $50');
    // 订阅被取消、还没来得及重新挂上时自己记了一笔：面板照样刷新
    env.cleanupPage();
    await type(view(env).amount, '3');
    await view(env).add.click();
    assert.equal(view(env).used, '已用 $38.40 / $50');
    await settle();
    assert.equal(env.listeners(), 1);
  } finally { env.done(); }
});

test('算不出是哪一期的（卡年但没填开卡日期、已经不提供的）：说一句为什么，不写已用多少、没有「全部用完」，记过的全部列出来；关掉的卡说一声', async () => {
  const env = setup({ seed: s => {
    world(s);
    s.data.usage.u_n = normalizeUsage({ id: 'u_n', createdAt: T0, updatedAt: T0, card: 'c_hotel', benefit: 'night', date: '2026-05-01', amount: 1 }, 'u_n');
    s.data.cards.c_old = normalizeCard({ createdAt: T0, updatedAt: T0, product: 't-travel', status: 'closed', ending: '9009', openDate: '2021-03-03', closeDate: '2025-02-01' }, 'c_old');
  } });
  try {
    env.open('c_hotel', 'night');
    let v = view(env);
    assert.deepEqual(v.when, ['填写开卡日期后才能按卡年计算']);
    assert.ok(cls(byCls(v.el, 'us-sum'), 'plain'));
    assert.deepEqual([v.used, v.meter, v.amount.value, v.all.hidden], [undefined, null, '1', true]);
    assert.deepEqual([v.usesH, v.uses], ['记录', [['5月1日', '1 张', '']]]);
    assert.equal(v.hist.hidden, true);
    assert.deepEqual(v.aboutText, ['每年开卡周年日重置'], '不知道周年日：不写');
    await v.add.click();
    assert.equal(Object.values(S().data.usage).filter(u => u.card === 'c_hotel').length, 2, '照样能记');
    env.sheet().close();

    // 不再提供的（资料库写了 until）：写哪天结束，不写额度、没有「全部用完」；以前记的在「以前」那一期里（点开能改、能删）
    state.mutate(s => addUse(s, { card: 'c_travel', benefit: 'gone', date: '2026-03-15', amount: 10 }, T0 + 4000));
    env.open('c_travel', 'gone');
    v = view(env);
    assert.deepEqual([v.when, v.used, v.all.hidden, v.amount.value, v.date.value], [['这项福利已于 6月30日结束'], undefined, true, '', '2026-06-30'],
      '日期默认是结束那天（补记最后一期），金额自己填');
    assert.deepEqual([v.usesHidden, v.hist.hidden], [true, false]);
    await v.histToggle.click();
    assert.deepEqual(view(env).histRows.slice(0, 4), [['6月1日 – 6月30日', '已用 $0 / $10'], ['5月1日 – 5月31日', '已用 $0 / $10'], ['4月1日 – 4月30日', '已用 $0 / $10'], ['3月1日 – 3月31日', '已用 $10 / $10']]);
    await fid(view(env).el, 'us-p-2026-03-01').click();
    assert.deepEqual(view(env).uses, [['3月15日', '$10', '']]);
    await type(view(env).amount, '5');
    await type(view(env).date, '2026-07-02');
    await view(env).add.click();
    assert.equal(errOf(view(env).date), '那天这项福利不在生效期间，或者早于开卡日期', '结束以后的日子不能记');
    env.answer = true;
    env.sheet().tryClose();
    await settle();

    env.open('c_old', 'air');
    v = view(env);
    assert.equal(byCls(v.el, 'us-closed').textContent, '这张卡已关卡');
    assert.equal(v.card, 'Travel Card …9009');
  } finally { env.done(); }
});

test('写法：一期的起止（今年的不写年、同一年只写一次、跨年两头都写）、日子、金额、还剩多少', () => {
  setLang('zh-Hans');
  assert.equal(rangeText({ start: '2026-10-01', end: '2026-12-31' }, 'zh-Hans', DAY), '10月1日 – 12月31日');
  assert.equal(rangeText({ start: '2025-07-01', end: '2025-09-30' }, 'zh-Hans', DAY), '2025年7月1日 – 9月30日');
  assert.equal(rangeText({ start: '2025-07-01', end: '2025-09-30' }, 'en', DAY), 'Jul 1 – Sep 30, 2025');
  assert.equal(rangeText({ start: '2026-07-14', end: '2027-07-13' }, 'en', DAY), 'Jul 14, 2026 – Jul 13, 2027');
  assert.equal(dayText('2026-02-20', 'zh-Hans', DAY), '2月20日');
  assert.equal(dayText('2027-01-01', 'en', DAY), 'Jan 1, 2027');
  assert.equal(amountText(17.6, 'usd'), '$17.60');
  assert.equal(amountText(2, 'count'), '2 张');
  assert.equal(leftText({ state: 'ok', left: 0, unit: 'usd' }), '已用完');
  assert.equal(leftText({ state: 'cooldown', left: 30, unit: 'usd' }), '已用过');
  assert.equal(leftText({ state: 'available', left: 1, unit: 'count' }), '剩 1 张');
});

test('English 和繁體：张数、已用多少、提示条、这一期', async () => {
  let env = setup({ lang: 'en' });
  try {
    env.open('c_store', 'x_ship');
    let v = view(env);
    assert.deepEqual([labelOf(v.amount), v.used, v.left], ['How many', '0 of 2 used', '2 left']);
    assert.deepEqual(v.when, ['This period: Oct 1 – Dec 31', 'Resets Jan 1, 2027 · in 29 days']);
    await v.add.click();
    assert.deepEqual(env.toasts.map(x => x.msg), ['Logged 1 use for 免运费券']);
    assert.deepEqual(view(env).uses, [['Dec 3', '1 use', '']]);
  } finally { env.done(); }
  env = setup({ lang: 'zh-Hant-TW' });
  try {
    env.open('c_travel', 'air');
    const v = view(env);
    assert.equal(env.sheet().title, '機票額度');
    assert.deepEqual(v.when, ['本期：10月1日 – 12月31日', '2027年1月1日重置 · 還有 29 天']);
    assert.equal(v.usesH, '本期紀錄');
    assert.deepEqual(env.sheet().opts.foot.map(b => b.textContent), ['全部用完', '記一筆']);
  } finally { env.done(); }
});

// ---------- 改一笔、以前每一期、不在任何一期里的记录（第二版第 3 批） ----------
test('改一笔：点一行就地展开（金额、日期、备注），焦点给金额；金额不对、那天没有这个福利标在那一格下面；存了 id 不变、提示条能撤销', async () => {
  const env = setup();
  try {
    env.open('c_travel', 'air');
    let v = view(env);
    const row = fid(v.el, 'us-row-u_air1');
    assert.deepEqual([row.tag, row.attrs['aria-label']], ['button', '修改 10月12日 的 $32.40']);
    await row.click();
    v = view(env);
    const amount = fid(v.el, 'us-e-amount'), date = fid(v.el, 'us-e-date'), note = fid(v.el, 'us-e-note');
    assert.deepEqual([amount.value, date.value, note.value], ['32.40', '2026-10-12', '机票改签费']);
    assert.equal(env.doc.activeElement, amount);
    assert.equal(fid(v.el, 'us-row-u_air1'), null, '那一行换成了输入框');
    await type(amount, '0');
    await fid(v.el, 'us-e-save').click();
    assert.equal(errOf(fid(view(env).el, 'us-e-amount')), '金额要大于 0，最多两位小数');
    await type(fid(view(env).el, 'us-e-amount'), '30');
    await type(fid(view(env).el, 'us-e-date'), '2024-07-01');
    await fid(view(env).el, 'us-e-save').click();
    assert.equal(errOf(fid(view(env).el, 'us-e-date')), '那天这项福利不在生效期间，或者早于开卡日期', '2024-07-14 才开卡');
    assert.equal(S().data.usage.u_air1.amount, 32.4, '不对的什么也不改');
    await type(fid(view(env).el, 'us-e-date'), '2026-11-30');
    await type(fid(view(env).el, 'us-e-note'), '  改签  ');
    await fid(view(env).el, 'us-e-save').click();
    const u = S().data.usage.u_air1;
    assert.deepEqual([u.id, u.createdAt, u.amount, u.date, u.note], ['u_air1', T0, 30, '2026-11-30', '改签']);
    assert.deepEqual(env.toasts.at(-1), { msg: '已修改 11月30日 的 $30', undo: true });
    v = view(env);
    assert.deepEqual([v.used, v.uses], ['已用 $30 / $50', [['11月30日', '$30', '改签']]]);
    assert.equal(env.doc.activeElement, fid(v.el, 'us-row-u_air1'), '焦点回到那一行');
    state.undo();
    assert.deepEqual(view(env).uses, [['10月12日', '$32.40', '机票改签费']]);
  } finally { env.done(); }
});

test('改一笔的日期到上一期：这一期还回去，「以前」展开那一期看得到它（用了多少跟着变）；提示条说算在哪一期；取消不存', async () => {
  const env = setup();
  try {
    env.open('c_travel', 'air');
    await fid(view(env).el, 'us-row-u_air1').click();
    await type(fid(view(env).el, 'us-e-date'), '2026-09-30');
    await fid(view(env).el, 'us-e-save').click();
    assert.equal(env.toasts.at(-1).msg, '已修改：这一笔算在 7月1日 – 9月30日 那一期');
    let v = view(env);
    assert.deepEqual([v.used, v.left, v.none], ['已用 $0 / $50', '剩 $50', '这一期还没有记录']);
    assert.equal(v.histToggle.attrs['aria-expanded'], 'true');
    assert.deepEqual(v.histRows[0], ['7月1日 – 9月30日', '已用 $82.40 / $50']);
    assert.equal(fid(v.el, 'us-p-2026-07-01').attrs['aria-expanded'], 'true');
    assert.deepEqual(v.uses, [['9月30日', '$32.40', '机票改签费'], ['8月1日', '$50', '']]);
    assert.equal(env.doc.activeElement, fid(v.el, 'us-row-u_air1'));
    // 以前那一期里的也能改：取消就不存，焦点回到那一行
    await fid(v.el, 'us-row-u_air0').click();
    await type(fid(view(env).el, 'us-e-amount'), '45');
    await fid(view(env).el, 'us-e-cancel').click();
    assert.equal(S().data.usage.u_air0.amount, 50);
    assert.equal(env.doc.activeElement, fid(view(env).el, 'us-row-u_air0'));
  } finally { env.done(); }
});

test('正在改的那一笔：关面板、改另一笔、收起那一期之前先问「放弃没保存的修改？」；没改过的直接收', async () => {
  const env = setup();
  try {
    env.open('c_travel', 'air');
    await view(env).histToggle.click();
    await fid(view(env).el, 'us-p-2026-07-01').click();
    await fid(view(env).el, 'us-row-u_air0').click();
    await fid(view(env).el, 'us-p-2026-07-01').click();
    assert.deepEqual([env.confirms.length, fid(view(env).el, 'us-e-amount'), fid(view(env).el, 'us-p-2026-07-01').attrs['aria-expanded']], [0, null, 'false'], '没改过：直接收');
    await fid(view(env).el, 'us-p-2026-07-01').click();
    await fid(view(env).el, 'us-row-u_air0').click();
    await type(fid(view(env).el, 'us-e-amount'), '45');
    env.answer = false;
    await fid(view(env).el, 'us-row-u_air1').click();
    await settle();
    assert.equal(env.confirms.length, 1);
    assert.equal(fid(view(env).el, 'us-e-amount').value, '45', '留下来继续改');
    env.sheet().tryClose();
    await settle();
    assert.deepEqual([env.sheets.length, env.confirms.length], [1, 2]);
    env.answer = true;
    await fid(view(env).el, 'us-row-u_air1').click();
    await settle();
    assert.equal(fid(view(env).el, 'us-e-amount').value, '32.40', '放弃了就改另一笔');
    assert.equal(S().data.usage.u_air0.amount, 50);
  } finally { env.done(); }
});

test('以前每一期：点一期展开那一期的每一笔（能删，焦点给那一期）、没记过的说一句；「显示更早的」一次再列 8 期，焦点给新的第一期，到开卡那一期为止', async () => {
  const env = setup();
  try {
    env.open('c_travel', 'air');
    await view(env).histToggle.click();
    let v = view(env);
    assert.equal(v.histRows.length, 8);
    const more = fid(v.el, 'us-more');
    assert.equal(more.textContent, '显示更早的');
    await more.click();
    v = view(env);
    assert.deepEqual([v.histRows.length, v.histRows.at(-1)[0], fid(v.el, 'us-more')], [9, '2024年7月1日 – 9月30日', null], '2024 年 7 月开卡：7–9 月那一期是最早的');
    assert.deepEqual(byCls(v.el, 'us-hist-body').children.map(c => c.tag), ['ul'], '没有「显示更早的」时不多一个字「null」');
    assert.equal(env.doc.activeElement, fid(v.el, 'us-p-2024-07-01'));
    await fid(v.el, 'us-p-2026-04-01').click();
    assert.equal(byCls(view(env).el, 'us-period-none').textContent, '这一期没有记录');
    await fid(view(env).el, 'us-p-2026-07-01').click();
    await fid(view(env).el, 'us-del-u_air0').click();
    assert.ok(S().data.usage.u_air0.deleted);
    assert.deepEqual(env.toasts.at(-1), { msg: '已删除 8月1日 的 $50', undo: true });
    v = view(env);
    assert.deepEqual(v.histRows[0], ['7月1日 – 9月30日', '已用 $0 / $50']);
    assert.equal(env.doc.activeElement, fid(v.el, 'us-p-2026-07-01'), '那一期一笔都没了：焦点给那一期');
  } finally { env.done(); }
});

test('不在任何一期里的记录：写为什么不算（早于开卡、记成了以后的日子），改个日期就回到那一期；没有就不画', async () => {
  const env = setup({ seed: s => {
    world(s);
    s.data.usage.u_early = normalizeUsage({ id: 'u_early', createdAt: T0, updatedAt: T0, card: 'c_travel', benefit: 'air', date: '2024-01-05', amount: 20 }, 'u_early');
    s.data.usage.u_late = normalizeUsage({ id: 'u_late', createdAt: T0, updatedAt: T0, card: 'c_travel', benefit: 'air', date: '2027-05-01', amount: 10, note: '记错年' }, 'u_late');
  } });
  try {
    env.open('c_travel', 'air');
    let v = view(env);
    const box = byCls(v.el, 'us-strays');
    assert.equal(box.hidden, false);
    assert.equal(byCls(box, 'group-h').textContent, '不在任何一期里的记录');
    assert.deepEqual(allCls(box, 'us-use').map(r => [byCls(r, 'us-use-date').textContent, byCls(r, 'us-use-why').textContent]),
      [['2027年5月1日', '日期晚于这一期'], ['2024年1月5日', '早于开卡日期']]);
    await fid(box, 'us-row-u_late').click();
    // 改着这一笔时展开、收起「以前」：这一笔不在以前几期里，收起来不问、不收它
    await type(fid(view(env).el, 'us-e-note'), '记错年了');
    await view(env).histToggle.click();
    await view(env).histToggle.click();
    assert.deepEqual([env.confirms.length, fid(view(env).el, 'us-e-note').value], [0, '记错年了']);
    await type(fid(view(env).el, 'us-e-note'), '记错年');
    await type(fid(view(env).el, 'us-e-date'), '2026-12-01');
    await fid(view(env).el, 'us-e-save').click();
    v = view(env);
    assert.deepEqual(v.uses.slice(0, 2), [['12月1日', '$10', '记错年'], ['10月12日', '$32.40', '机票改签费']], '回到这一期');
    assert.equal(v.used, '已用 $42.40 / $50');
    assert.deepEqual(allCls(byCls(v.el, 'us-strays'), 'us-use').length, 1);
    await fid(v.el, 'us-del-u_early').click();
    assert.equal(byCls(view(env).el, 'us-strays').hidden, true);
  } finally { env.done(); }
});

test('按每笔合格预订算的（perUse）：上面写每笔最多多少、不是一年的额度，没有「已用 / 还剩」、进度条、「全部用完」；默认金额是每笔最多的；记过的都列着', async () => {
  const env = setup();
  try {
    env.open('c_hotel', 'stay');
    let v = view(env);
    assert.deepEqual([v.used, v.left, v.meter], [undefined, undefined, null]);
    assert.deepEqual(v.when, ['按每笔合格预订记录：每笔最多 $100，不是年度额度，不会「用完」。']);
    assert.deepEqual([v.amount.value, v.all.hidden], ['100', true]);
    assert.deepEqual([v.usesH, v.none], ['记录', '还没有记录']);
    assert.ok(v.aboutText.includes('每笔合格预订单独计算，不是年度额度'));
    await type(v.amount, '85');
    await v.add.click();
    v = view(env);
    assert.deepEqual(v.uses, [['12月3日', '$85', '']]);
    assert.equal(v.amount.value, '100', '记完回到每笔最多的那个数（不是「还剩」）');
    await v.add.click();
    assert.equal(view(env).uses.length, 2, '同一天两笔（两次住宿）照样能记，不会「用完」');
  } finally { env.done(); }
});

test('早于资料库写的条款的记录（那时也有这项福利，旧条款没核实）：写「早于资料库收录的条款」，说照样留着、不用删，不说「日期可能有误」；那以前补记一笔说旧条款没核实', async () => {
  const env = setup({ seed: s => {
    world(s);
    s.data.cards.c_prior = normalizeCard({ createdAt: T0, updatedAt: T0, status: 'active', product: 't-prior', openDate: '2023-03-01' }, 'c_prior');
    s.data.usage.u_old = normalizeUsage({ id: 'u_old', createdAt: T0, updatedAt: T0, card: 'c_prior', benefit: 'hotel', date: '2025-03-10', amount: 200 }, 'u_old');
  } });
  try {
    env.open('c_prior', 'hotel');
    const box = byCls(view(env).el, 'us-strays');
    assert.equal(box.hidden, false);
    assert.deepEqual(allCls(box, 'us-use').map(r => byCls(r, 'us-use-why').textContent), ['早于资料库收录的条款（当时已有这项福利，旧条款未核实）']);
    assert.deepEqual(allCls(box, 'group-foot').map(p => p.textContent), ['早于资料库收录条款的记录照常保留并计入当年回报，无需删除或修改日期。']);
    assert.equal(S().data.usage.u_old.amount, 200, '记录照样在');
  } finally { env.done(); }
});

test('改为到账口径的周年积分：旧用量可查看修正，入口不显示可花余额，也不能再新增一次使用',async()=>{
 const ex=P('t-receipt','Example receipt',0,[{key:'points',name:nm('Anniversary points','周年积分'),count:1,worth:100,period:'cardYear',receipt:true}]);
 useCatalog([ex]);const env=setup({seed:s=>{s.data.cards.c=normalizeCard({id:'c',product:ex.id,status:'active',openDate:'2024-01-01'},'c');s.data.usage.u=normalizeUsage({id:'u',card:'c',benefit:'points',date:'2026-04-01',amount:1},'u');}});
 try{
  env.open('c','points');const sh=env.sheet();assert.equal(byCls(sh.el,'us-form').hidden,true);assert.equal(fid(sh.el,'us-add').hidden,true);assert.equal(fid(sh.el,'us-all').hidden,true);
  assert.equal(byCls(sh.el,'us-left'),undefined);assert.match(sh.el.textContent,/以前的记录/);assert.match(sh.el.textContent,/4月1日/);
  const before=JSON.stringify(state.getState().data.usage);await fid(sh.el,'us-add').click();assert.equal(JSON.stringify(state.getState().data.usage),before);sh.close();
 }finally{env.done();useCatalog();}
});
