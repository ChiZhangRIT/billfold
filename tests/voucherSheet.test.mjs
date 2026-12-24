// 券的面板（ui/voucherSheet.js，假 DOM + 真的 state.js，只用内存）：券的福利点开是这个、不是记一笔；上面可用几张、这一期预计发几张 / 记了收到几张；
// 收到一张（签发日默认今天、到期日照券上写的、规格、备注；日期不对标在那一格下面）、好几张分开按到期日、「用掉了」和撤销、就地改一张、删、
// 用过的 / 过期的收着、以前按张数记的「补成券」（用的日期默认是那一笔的，不编签发日、到期日）、关面板前问；福利页和概览的券。
// 资料库换成编的卡（useCatalog），卡、日期全是编的；今天固定是 2026-12-03
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import * as state from '../src/core/state.js';
import { useCatalog } from '../src/core/catalog.js';
import { normalizeCard, normalizeUsage, normalizeVoucher } from '../src/core/store.js';
import { setLang, t } from '../src/i18n.js';
import { L } from '../src/data/l.js';
import { openUsage } from '../src/ui/usageSheet.js';
import * as benefitsView from '../src/views/benefits.js';
import { Element, all, find, installDom } from './helpers/dom.mjs';

const DAY = '2026-12-03';
const T0 = 1_790_000_000_000;
const nm = (en, zh, tw = zh) => L(en, zh, tw);
const P = (id, short, benefits) => ({
  id, issuer: 'amex', name: short + ' Card', short, network: 'amex', kind: 'personal', fee: 550, program: 'hilton', face: ['#445566', '#223344'],
  earn: [{ rate: 3, cats: ['other'] }], benefits, perks: [], sources: [], verified: '', asOf: '2026-06',
});
useCatalog([P('t-hotel', 'Hotel', [
  { key: 'fnr', name: nm('Free night', '免费房晚', '免費住宿券'), count: 1, voucher: true, period: 'cardYear', afterAnniv: true, worth: 400 },
  { key: 'credit', name: nm('Resort credit', '度假村额度', '度假村額度'), value: 200, period: 'half' },
])]);
after(() => useCatalog());

function world(s) {
  const card = (id, rec) => (s.data.cards[id] = normalizeCard({ createdAt: T0, updatedAt: T0, status: 'active', ...rec }, id));
  card('c_h', { product: 't-hotel', ending: '1008', openDate: '2024-07-14' });
  card('c_new', { product: 't-hotel', ending: '2002', openDate: '2026-10-01' });
  s.data.usage.u_old = normalizeUsage({ id: 'u_old', createdAt: T0, updatedAt: T0, card: 'c_h', benefit: 'fnr', date: '2025-09-20', amount: 1, note: '纽约那次' }, 'u_old');
}
const cls = (el, c) => (el.className || el.attrs.class || '').split(' ').includes(c);
const byCls = (root, c) => find(root, el => cls(el, c));
const allCls = (root, c) => all(root, el => cls(el, c));
const fid = (root, f) => root.querySelector(`[data-fid="${f}"]`);
const settle = async (n = 5) => { for (let i = 0; i < n; i++) await new Promise(r => setTimeout(r, 0)); };
const type = async (el, text) => { el.focus(); el.value = text; await el.fire('input'); };
const errOf = (input) => { let p = input.parent; while (p && !cls(p, 'f-row')) p = p.parent; const e = p && byCls(p, 'f-err'); return e && !e.hidden ? e.textContent : null; };
const S = () => state.getState();
const vouchers = () => Object.values(S().data.vouchers || {}).filter(v => !v.deleted);

function setup({ lang = 'zh-Hans', seed = world } = {}) {
  const dom = installDom();
  setLang(lang);
  state.load({ storage: null });
  state.mutate(s => seed(s));
  const env = { ...dom, toasts: [], sheets: [], confirms: [], answer: true };
  const bus = new Set();
  const unsub = state.subscribe((s, info) => {
    if (info.undoLabel) env.toasts.push(info.undoLabel);
    for (const fn of [...bus]) fn(info);
  });
  env.ctx = {
    t, lang: () => lang, today: () => DAY, layout: () => 'phone', get state() { return S(); }, get local() { return state.getLocal(); },
    setLocal: (p) => state.setLocal(p),
    mutate: (fn, o) => state.mutate(fn, o), toast: (msg) => env.toasts.push(msg), confirm: async (o) => { env.confirms.push(o); return env.answer; },
    on: (ev, fn) => { bus.add(fn); return () => bus.delete(fn); }, onChange: fn => { bus.add(fn); return () => bus.delete(fn); },
    sheet(content, opts = {}) {
      const el = new Element('dialog');
      const api = { el, opts, open: true, title: opts.title,
        close() { if (!api.open) return; api.open = false; env.sheets = env.sheets.filter(x => x !== api); if (opts.onClose) opts.onClose(); },
        tryClose() { if (!opts.beforeClose || opts.beforeClose() !== false) api.close(); }, setTitle(x) { api.title = x; } };
      el.append(content);
      if (opts.foot) el.append(...opts.foot);
      env.sheets.push(api);
      return api;
    },
  };
  env.sheet = () => env.sheets.at(-1);
  env.done = () => { unsub(); dom.restore(); setLang('zh-Hans'); };
  return env;
}
function view(env) {
  const el = env.sheet().el;
  const rowsIn = box => allCls(box, 'vc-row').filter(r => !cls(r, 'us-editing')).map(r => [byCls(r, 'vc-when').textContent, ...allCls(r, 'us-use-note').map(x => x.textContent)]);
  return {
    el, big: byCls(el, 'us-used').textContent, when: allCls(el, 'us-when').map(x => x.textContent),
    issued: fid(el, 'vf-issued'), expires: fid(el, 'vf-expires'), spec: fid(el, 'vf-spec'), note: fid(el, 'vf-note'), add: fid(el, 'vf-add'),
    open: rowsIn(byCls(el, 'vc-open')), none: byCls(byCls(el, 'vc-open'), 'us-none')?.textContent ?? null,
    past: byCls(el, 'vc-past'), pastRows: rowsIn(byCls(el, 'vc-past')),
    legacy: byCls(el, 'vc-legacy'),
  };
}

test('券的福利点开是券的面板：可用几张、这一期预计发几张 / 记了收到几张、还差几张；表单签发日默认今天、到期日空着；焦点给「记下这张券」', () => {
  const env = setup();
  try {
    assert.ok(openUsage(env.ctx, 'c_h', 'fnr'));
    assert.equal(env.sheet().title, '免费房晚');
    const v = view(env);
    assert.equal(v.big, '没有可用的券');
    assert.deepEqual(v.when, ['这一期（2026年7月14日 – 2027年7月13日）预计发放 1 张，已记录收到 0 张', '还有 1 张未记录收到：收到后请在下方记下']);
    assert.deepEqual([v.issued.value, v.issued.attrs.type, v.expires.value, v.spec.value], [DAY, 'date', '', '']);
    assert.equal(byCls(v.expires.parent, 'f-help').textContent, '不按周年日推算。不确定可以留空（不会提醒）');
    assert.deepEqual(env.sheet().opts.foot.map(b => b.textContent), ['记下这张券']);
    assert.equal(env.doc.activeElement, v.add);
    assert.equal(v.none, '还没有可用的券');
    assert.equal(v.past.hidden, true);
    assert.equal(byCls(v.legacy, 'group-h').textContent, '以前按张数记的（1）');
    // 开卡那一年（续卡后才发）：写第一张什么时候才发
    env.sheet().close();
    openUsage(env.ctx, 'c_new', 'fnr');
    assert.deepEqual(view(env).when, [t('ben.firstYear', { date: '2027年10月1日' })]);
  } finally { env.done(); }
});

test('一次性的券（开卡奖励发的）：上面只写共几张、记了几张（不写「这一期」）；签发日默认空着（不替用户编日子），空着记也算收到；记好以后表单照样空着', async () => {
  const env = setup({ seed: s => {
    world(s);
    s.data.cards.c_h = normalizeCard({ ...s.data.cards.c_h, extra: [{ key: 'x_sub', name: '免费房晚', value: null, count: 2, period: 'once', note: '', voucher: true, source: 'sub' }] }, 'c_h');
  } });
  try {
    assert.ok(openUsage(env.ctx, 'c_h', 'x_sub'));
    let v = view(env);
    assert.deepEqual(v.when, ['共 2 张，已记录收到 0 张', '还有 2 张未记录收到：收到后请在下方记下']);
    assert.equal(v.issued.value, '', '签发日空着');
    v.expires.value = '2027-04-30';
    await v.add.click();
    await settle();
    v = view(env);
    assert.deepEqual(vouchers().map(x => [x.benefit, x.issued, x.expires]), [['x_sub', '', '2027-04-30']]);
    assert.deepEqual(v.when, ['共 2 张，已记录收到 1 张', '还有 1 张未记录收到：收到后请在下方记下']);
    assert.equal(v.issued.value, '', '记好以后还是空着');
  } finally { env.done(); }
});

test('收到一张：日期不对标在那一格下面（不记）；记了以后能用的一张张分开、早到期的在前，表单回到默认，提示条能撤销', async () => {
  const env = setup();
  try {
    openUsage(env.ctx, 'c_h', 'fnr');
    let v = view(env);
    await type(v.expires, '2026-11-01');
    await v.add.click();
    assert.equal(errOf(view(env).expires), '到期日不能早于签发日期');
    assert.equal(vouchers().length, 0);
    await type(view(env).expires, '2027-07-19');
    await type(view(env).spec, '  每晚 15 万点以内 ');
    await view(env).add.click();
    assert.deepEqual(env.toasts, ['已记下一张免费房晚']);
    v = view(env);
    assert.deepEqual([v.big, v.issued.value, v.expires.value, v.spec.value], ['可用 1 张', DAY, '', '']);
    assert.equal(v.when[0], '这一期（2026年7月14日 – 2027年7月13日）预计发放 1 张，已记录收到 1 张');
    assert.equal(env.doc.activeElement, v.add);
    await type(v.issued, '2025-07-20');
    await type(v.expires, '2027-01-15');
    await v.add.click();
    v = view(env);
    assert.deepEqual(v.open, [['2027年1月15日到期 · 还有 44 天', '2025年7月20日签发'], ['2027年7月19日到期 · 还有 229 天', '12月3日签发 · 每晚 15 万点以内']]);
    assert.ok(cls(byCls(allCls(v.el, 'vc-row')[0], 'vc-when'), 'soon') === false, '44 天还不算很急');
    state.undo();
    assert.equal(view(env).open.length, 1);
  } finally { env.done(); }
});

test('用掉了：记今天用的，挪到收着的「已使用、已过期」里；过期的也在那里；改一张（就地展开）、删一张，都能撤销', async () => {
  const env = setup({ seed: s => {
    world(s);
    s.data.vouchers = {
      v_a: normalizeVoucher({ id: 'v_a', createdAt: T0, updatedAt: T0, card: 'c_h', benefit: 'fnr', issued: '2026-07-20', expires: '2027-07-19' }),
      v_b: normalizeVoucher({ id: 'v_b', createdAt: T0, updatedAt: T0, card: 'c_h', benefit: 'fnr', issued: '2025-07-20', expires: '2026-07-19' }),
    };
  } });
  try {
    openUsage(env.ctx, 'c_h', 'fnr');
    let v = view(env);
    assert.equal(fid(v.el, 'vu-v_a').attrs['aria-label'], '2027年7月19日到期 免费房晚用掉了');
    assert.deepEqual([v.past.hidden, fid(v.el, 'vc-past').textContent], [false, '已使用、已过期（1）']);
    await fid(v.el, 'vu-v_a').click();
    assert.equal(S().data.vouchers.v_a.used, DAY);
    assert.equal(env.toasts.at(-1), '已记下：12月3日使用了一张免费房晚');
    v = view(env);
    assert.deepEqual([v.big, v.open.length, fid(v.el, 'vc-past').textContent], ['没有可用的券', 0, '已使用、已过期（2）']);
    await fid(v.el, 'vc-past').click();
    assert.deepEqual(view(env).pastRows.map(r => r[0]), ['12月3日使用', '7月19日已过期']);
    state.undo();
    assert.equal(S().data.vouchers.v_a.used, '');
    // 就地改：到期日改成券上真正写的
    await fid(view(env).el, 'vr-v_a').click();
    const exp = fid(view(env).el, 've-expires');
    assert.equal(exp.value, '2027-07-19');
    assert.equal(env.doc.activeElement, fid(view(env).el, 've-issued'));
    await type(exp, '2027-08-31');
    await fid(view(env).el, 've-save').click();
    assert.deepEqual([S().data.vouchers.v_a.id, S().data.vouchers.v_a.expires], ['v_a', '2027-08-31']);
    assert.equal(env.toasts.at(-1), '已修改这张券');
    assert.equal(env.doc.activeElement, fid(view(env).el, 'vr-v_a'));
    await fid(view(env).el, 'vd-v_a').click();
    assert.ok(S().data.vouchers.v_a.deleted);
    assert.equal(env.toasts.at(-1), '已删除一张免费房晚');
  } finally { env.done(); }
});

test('以前按张数记的：「补成券」就地展开（用的日期默认是那一笔的，签发日、到期日空着让人填）；补好了那一笔不在了、券在用过的里；也能删', async () => {
  const env = setup();
  try {
    openUsage(env.ctx, 'c_h', 'fnr');
    let v = view(env);
    const btn = fid(v.legacy, 'vl-u_old');
    assert.deepEqual([btn.textContent, btn.attrs['aria-label']], ['补成券', '把 2025年9月20日 的 1 张 补成券']);
    await btn.click();
    v = view(env);
    assert.deepEqual(['ve-issued', 've-expires', 've-used', 've-note'].map(f => fid(v.el, f).value), ['', '', '2025-09-20', '纽约那次']);
    await type(fid(v.el, 've-issued'), '2025-07-20');
    await fid(v.el, 've-save').click();
    assert.equal(env.toasts.at(-1), '已补成 1 张券');
    assert.ok(S().data.usage.u_old.deleted);
    const [x] = vouchers();
    assert.deepEqual([x.issued, x.expires, x.used, x.note, x.from], ['2025-07-20', '', '2025-09-20', '纽约那次', 'u_old']);
    v = view(env);
    assert.equal(v.legacy.hidden, true);
    assert.equal(fid(v.el, 'vc-past').textContent, '已使用、已过期（1）');
    state.undo();
    assert.equal(view(env).legacy.hidden, false);
    await fid(view(env).el, 'vx-u_old').click();
    assert.ok(S().data.usage.u_old.deleted);
  } finally { env.done(); }
});

test('关面板前问：收到一张填了一半、正在改的一张改了，都先问「放弃没保存的修改？」；没改的直接关', async () => {
  const env = setup();
  try {
    openUsage(env.ctx, 'c_h', 'fnr');
    env.sheet().tryClose();
    assert.deepEqual([env.sheets.length, env.confirms.length], [0, 0]);
    openUsage(env.ctx, 'c_h', 'fnr');
    await type(view(env).spec, '只限周末');
    env.answer = false;
    env.sheet().tryClose();
    await settle();
    assert.deepEqual([env.sheets.length, env.confirms.length], [1, 1]);
    await type(view(env).spec, '');
    await fid(view(env).el, 'vl-u_old').click();
    await type(fid(view(env).el, 've-expires'), '2026-09-01');
    env.sheet().tryClose();
    await settle();
    assert.deepEqual([env.sheets.length, env.confirms.length], [1, 2]);
    env.answer = true;
    env.sheet().tryClose();
    await settle();
    assert.equal(env.sheets.length, 0);
  } finally { env.done(); }
});

test('福利页：券在「房券与其他券」一大组（排在额度与优惠、消费达标后面），一张一行（卡 · 哪天到期，右边还有几天、31 天内的琥珀色）；这一期预计会发、还没记收到的也一行；上面那句加上几张券', async () => {
  const env = setup({ seed: s => {
    world(s);
    s.data.vouchers = { v_a: normalizeVoucher({ id: 'v_a', createdAt: T0, updatedAt: T0, card: 'c_h', benefit: 'fnr', issued: '2025-07-20', expires: '2026-12-20' }) };
  } });
  try {
    const main = new Element('section');
    benefitsView.render(main, { name: 'benefits' }, env.ctx);
    const tasks = allCls(main, 'ben-task');
    assert.deepEqual(tasks.map(x => byCls(x, 'ben-task-h').textContent), ['额度与优惠', '房券与其他券'], '大组的顺序（这里没有消费达标；每张卡都有可追踪项目、筛的是没用完，不列其他权益）');
    const vsec = tasks[1];
    const rows = allCls(vsec, 'vc-ben').map(r => [r.dataset.fid, byCls(r, 'rec-title').textContent, byCls(r, 'rec-sub').textContent, byCls(r, 'rec-val')?.textContent ?? null]);
    assert.deepEqual(rows, [
      ['vch-v_a', '免费房晚', 'Hotel …1008 · 12月20日到期', '还有 18 天'],
      ['vchm-c_h-fnr', '免费房晚', 'Hotel …1008 · 这一期预计还有 1 张未记录收到', null],
    ]);
    assert.ok(cls(byCls(allCls(vsec, 'vc-ben')[0], 'rec-val'), 'vc-soon'), '31 天内到期：琥珀色');
    assert.ok(byCls(main, 'ben-lead').textContent.endsWith('，另有 1 张券可用'));
    assert.ok(!allCls(main, 'ben-sec').some(sec => allCls(sec, 'ben-row').some(r => r.dataset.key === 'fnr')), '券不在按重置日的组里');
    assert.ok(!allCls(tasks[0], 'ben-row').some(r => r.dataset.key === 'fnr'), '也不在额度与优惠里');
    const pending = allCls(vsec, 'ben-row').filter(r => !cls(r, 'vc-ben') && r.dataset.key === 'fnr');
    assert.deepEqual(pending.map(r => r.dataset.card), ['c_new'], '新卡尚未首年发券保留说明，已列出的实际券不重复');
    assert.match(pending[0].textContent, /第一张/);
  } finally { env.done(); }
});
