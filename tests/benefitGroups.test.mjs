// 福利的四大组（卡片页、福利页同一个分法）：额度与优惠、消费达标、房券与其他券、其他权益（会籍、保险与保障默认收起、服务）；
// 消费达标的行和面板（固定门槛、每满多少、每年自动到账的、AU 只列出来）；开卡奖励的券（记录已收到的券、关联、取消关联，到账以后照样在）；
// 关掉的卡照旧只列以前用过的；三种语言。假 DOM + 真的 state.js（只在内存），资料库换成编的卡（useCatalog），卡、日期、金额全是编的
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import * as cardView from '../src/views/card.js';
import * as benefitsView from '../src/views/benefits.js';
import * as state from '../src/core/state.js';
import { useCatalog } from '../src/core/catalog.js';
import { normalizeCard, normalizeUsage } from '../src/core/store.js';
import { setSubPaid } from '../src/core/cards.js';
import { SUB_KEY } from '../src/core/vouchers.js';
import { setLang, t } from '../src/i18n.js';
import { L, statusPerk, coverPerk } from '../src/data/l.js';
import { Element, all, find, installDom } from './helpers/dom.mjs';

const DAY = '2026-12-03';
const T0 = 1_790_000_000_000;
const nm = (en, zh, tw = zh) => L(en, zh, tw);
const BOUND = {
  id: 't-bound', issuer: 'chase', name: 'Example Bound Card', short: 'Bound', network: 'visa', kind: 'personal', fee: 95, program: 'marriott', face: ['#445566', '#223344'],
  earn: [{ rate: 2, cats: ['other'] }],
  benefits: [
    { key: 'credit', name: nm('Example credit', '示例额度', '示例額度'), value: 50, period: 'year' },
    { key: 'fnr', name: nm('Anniversary night', '周年房券', '週年住宿券'), count: 1, voucher: true, period: 'cardYear', afterAnniv: true },
  ],
  goals: [
    { key: 'tier', name: nm('Tier from spending', '消费升级会籍', '消費升級會籍'), kind: 'status', period: 'year', steps: [35000],
      rewards: [nm('Gold tier', '金卡会籍', '金卡會籍')], holder: 'primary', note: nm('Example terms.', '示例条款。', '示例條款。') },
    { key: 'nights', name: nm('Night credits from spending', '消费换定级房晚', '消費換資格晚數'), kind: 'eliteNight', period: 'open', every: 5000,
      reward: nm('1 night credit', '1 个定级房晚', '1 個資格晚數') },
    { key: 'yearly', name: nm('Yearly night credits', '每年定级房晚', '每年資格晚數'), kind: 'eliteNight', period: 'year', deposit: true,
      reward: nm('15 night credits', '15 个定级房晚', '15 個資格晚數') },
  ],
  perks: [
    statusPerk(nm('Silver status', '银卡会籍', '銀卡會籍')),
    coverPerk(nm('Trip delay cover', '行程延误保障', '行程延誤保障')),
    nm('Concierge', '礼宾服务', '禮賓服務'),
    coverPerk(nm('Lost luggage cover', '行李遗失保障', '行李遺失保障')),
  ],
  sources: [], verified: '', asOf: '2026-06',
};
const POINTS = { ...BOUND, id: 't-points', name: 'Example Points Card', benefits: [], perks: [],
  goals: [
    { key: 'lp', name: nm('Loyalty milestone', '资格点数达标', '資格點數達標'), kind: 'points', basis: 'loyaltyPoints', period: 'statusYear', steps: [45000, 85000], rewards: [nm('Bonus', '加赠', '加贈'), nm('Bonus', '加赠', '加贈')] },
    { key: 'stmt', name: nm('Statement milestone', '账单年度奖励', '帳單年度獎勵'), kind: 'credit', period: 'statementYear', steps: [18000], rewards: [nm('Credit', '额度', '額度')] },
  ], check: { at: DAY, result: 'partial', ok: '', open: [{ what: 'goal:lp', why: 'unclear' }] } };
useCatalog([BOUND, POINTS]);
after(() => useCatalog());

const card = (s, id, rec) => (s.data.cards[id] = normalizeCard({ createdAt: T0, updatedAt: T0, status: 'active', ...rec }, id));
/** c_b 主卡（开卡奖励只写了一句话）、c_bau 同一种卡的 AU、c_x 以前自己建过一张张记的券、c_gone 关掉的卡（以前用过额度） */
function world(s) {
  card(s, 'c_b', { product: 't-bound', ending: '1001', openDate: '2024-07-14', sub: { offer: '示例：消费满额送积分和一晚房券' } });
  card(s, 'c_bau', { product: 't-bound', ending: '1002', openDate: '2024-07-14', au: true });
  card(s, 'c_x', { name: 'Example Store Card', issuer: 'Example Bank', ending: '3003', openDate: '2026-02-01', fee: 0, sub: { offer: '示例奖励' },
    extra: [{ key: 'x_mine', name: '开卡房券', value: null, count: 1, period: 'once', note: '', voucher: true }] });
  card(s, 'c_gone', { product: 't-bound', ending: '4004', openDate: '2020-01-05', status: 'closed', closeDate: '2025-11-08' });
  s.data.usage.u_old = normalizeUsage({ id: 'u_old', createdAt: T0, updatedAt: T0, card: 'c_gone', benefit: 'credit', date: '2025-03-01', amount: 30, note: '' }, 'u_old');
}

const cls = (el, c) => (el.className || el.attrs.class || '').split(' ').includes(c);
const byCls = (root, c) => find(root, el => cls(el, c));
const allCls = (root, c) => all(root, el => cls(el, c));
const fid = (root, f) => root.querySelector(`[data-fid="${f}"]`);
const text = el => (el ? el.textContent : null);
const settle = async (n = 5) => { for (let i = 0; i < n; i++) await new Promise(r => setTimeout(r, 0)); };
const RAW_KEY = /^(card|ben|vch|goal|per|common)\.[\w.]+$/;
const rawKeys = root => all(root, el => el.tag === '#text').map(el => String(el._text || '').trim()).filter(x => RAW_KEY.test(x));
const type = async (el, value) => { el.focus(); el.value = value; await el.fire('input'); };

function setup({ lang = 'zh-Hans', seed = world, local = null } = {}) {
  const dom = installDom({ navigator: { platform: 'MacIntel' } });
  setLang(lang);
  state.load({ storage: null });
  if (local) state.setLocal(local);
  state.mutate(s => seed(s));
  const env = { ...dom, navs: [], sheets: [], toasts: [], confirms: [], usage: [], answer: true, handle: null };
  env.ctx = {
    t, lang: () => lang, today: () => DAY, layout: () => 'phone',
    get state() { return state.getState(); }, get local() { return state.getLocal(); },
    setLocal: p => state.setLocal(p), mutate: (fn, o) => state.mutate(fn, o),
    toast: (msg, o = {}) => env.toasts.push({ msg, ...o }),
    confirm: async o => { env.confirms.push(o); return env.answer; },
    navigate: p => env.navs.push(p), back: p => env.navs.push('back:' + p), backLabel: f => f, on: () => () => {}, onChange: () => () => {},
    sheet(content, opts = {}) {
      const el = new Element('dialog');
      const api = { el, body: el, opts, open: true, title: opts.title,
        close() { if (!api.open) return; api.open = false; env.sheets = env.sheets.filter(x => x !== api); if (opts.onClose) opts.onClose(); },
        tryClose() { if (!opts.beforeClose || opts.beforeClose() !== false) api.close(); }, setTitle(x) { api.title = x; } };
      const node = typeof content === 'function' ? content(api) : content;
      if (node) el.append(node);
      if (opts.foot) el.append(...opts.foot);
      env.sheets.push(api);
      return api;
    },
  };
  const off = state.subscribe((s, info) => {
    if (info && info.undoLabel) env.toasts.push({ msg: info.undoLabel, undo: true });
    queueMicrotask(() => { if (env.handle && env.handle.onChange) env.handle.onChange(); });
  });
  env.card = id => {
    if (env.handle && env.handle.cleanup) env.handle.cleanup();
    env.main = new Element('section');
    const ret = cardView.render(env.main, { name: 'card', id, pane: 'main', selected: id }, env.ctx, { openUsage: (...a) => env.usage.push(a) });
    env.handle = ret && typeof ret === 'object' ? ret : null;
    return env.main;
  };
  env.benefits = () => {
    if (env.handle && env.handle.cleanup) env.handle.cleanup();
    env.main = new Element('section');
    const ret = benefitsView.render(env.main, { name: 'benefits', pane: 'main' }, env.ctx);
    env.handle = ret && typeof ret === 'object' ? ret : null;
    return env.main;
  };
  env.sheet = () => env.sheets.at(-1);
  env.done = () => { env.handle = null; off(); dom.restore(); setLang('zh-Hans'); };
  return env;
}
const secOf = (main, id) => main.querySelector('#sec-' + id);
const secIds = main => allCls(main, 'sec').map(s => String(s.attrs.id || '').replace(/^sec-/, '')).filter(Boolean);
const tasks = main => allCls(main, 'ben-task').map(x => text(byCls(x, 'ben-task-h')));
/** 其他权益：[[组名, [每一条]]]（保险与保障的组名是收起的开关） */
const perkGroupsOf = root => [...allCls(root, 'perk-group'), ...allCls(root, 'perk-fold')]
  .sort((a, b) => all(root, () => true).indexOf(a) - all(root, () => true).indexOf(b))
  .map(g => [text(byCls(g, 'perk-h')), g.querySelectorAll('li').map(text)]);

test('资格点数界面三语：输入和进度不出现美元，拒绝金额，账单年度明确显示估算；核对缺口能显示目标名称', async () => {
  for (const lang of ['zh-Hans', 'zh-Hant-TW', 'en']) {
    const env = setup({ lang, seed: s => card(s, 'c_lp', { product: 't-points', openDate: '2023-07-14' }) });
    try {
      let main = env.card('c_lp');
      const lp = fid(main, 'goal-lp');
      assert.ok(!text(lp).includes('$'));
      assert.match(text(lp), /45,000 LP/);
      assert.match(text(fid(main, 'goal-stmt')), /约|約|estimated/);
      assert.deepEqual(rawKeys(main), [], '核对缺口不显示裸键');
      await lp.click();
      const sh = env.sheet();
      assert.equal(fid(sh.el, 'goal-spent').attrs.placeholder, '0');
      assert.match(text(sh.el), /Loyalty Points/);
      await type(fid(sh.el, 'goal-spent'), '$45000');
      await fid(sh.el, 'goal-save').click();
      assert.ok(sh.open, '美元金额不能作为资格点数保存');
      await type(fid(sh.el, 'goal-spent'), '50,000');
      await fid(sh.el, 'goal-save').click();
      await settle();
      assert.equal(state.getState().data.cards.c_lp.goals[0].spent, 50000);
      assert.ok(!text(fid(env.main, 'goal-lp')).includes('$'));
      main = env.benefits();
      const row = fid(main, 'ben-goal-c_lp-lp');
      assert.ok(row);
      assert.ok(!text(row).includes('$'), '福利页也按点数显示');
      assert.deepEqual(rawKeys(main), []);
    } finally { env.done(); }
  }
});

test('卡片页：开卡奖励、额度与优惠、消费达标、房券与其他券、其他权益依次排；券不在额度与优惠里；其他权益分会籍、保险与保障（默认收起，展开后重画照旧）、服务', async () => {
  const env = setup();
  try {
    const main = env.card('c_b');
    const ids = secIds(main);
    const at = id => ids.indexOf(id);
    assert.ok(at('sub') >= 0 && at('sub') < at('ben') && at('ben') < at('goals') && at('goals') < at('vch') && at('vch') < at('perks'), ids.join(','));
    assert.deepEqual(['ben', 'goals', 'vch', 'perks'].map(id => text(secOf(main, id).querySelector('h2'))), ['额度与优惠', '消费达标', '房券与其他券', '其他权益']);
    assert.ok(fid(secOf(main, 'ben'), 'ben-credit') && !fid(secOf(main, 'ben'), 'ben-fnr'));
    assert.ok(fid(secOf(main, 'vch'), 'ben-fnr'), '券在房券与其他券');
    const perks = secOf(main, 'perks');
    assert.deepEqual(perkGroupsOf(perks), [['会籍', ['银卡会籍']], ['保险与保障（2 项）', ['行程延误保障', '行李遗失保障']], ['服务', ['礼宾服务']]]);
    const fold = byCls(perks, 'perk-fold');
    assert.ok(!fold.open && fold.attrs.open == null, '保险与保障默认收起');
    fold.open = true;
    await fold.fire('toggle');
    state.mutate(s => { s.data.cards.c_b = { ...s.data.cards.c_b, notes: '重画一次', updatedAt: T0 + 1 }; });
    await settle();
    assert.ok(byCls(secOf(env.main, 'perks'), 'perk-fold').attrs.open != null, '展开以后重画照旧展开');
    // 管理：两节一起切换，券那一节也能隐藏
    await fid(env.main, 'cd-manage-v').click();
    assert.ok(fid(env.main, 'hide-fnr') && fid(env.main, 'hide-credit'));
    assert.deepEqual(rawKeys(env.main), []);
  } finally { env.done(); }
});

test('保险与保障收起时，里面有待确认的：组名旁边写「有待确认」，展开后那一条旁边写缺什么（按资料库原来的序号）', () => {
  useCatalog([{ ...BOUND, pending: [{ on: 'perk:3', text: nm('the full policy terms', '完整保单条件', '完整保單條件') }] }]);
  const env = setup();
  try {
    const perks = secOf(env.card('c_b'), 'perks');
    assert.deepEqual(perkGroupsOf(perks)[1], ['保险与保障（2 项） 有待确认', ['行程延误保障', '行李遗失保障 待确认：完整保单条件']]);
    assert.ok(byCls(byCls(perks, 'perk-fold'), 'fold-mark'));
  } finally { env.done(); useCatalog([BOUND]); }
});

test('福利页：四大组和卡片页同名同序；消费达标不算进上面那句；其他权益（全部）和卡片页同一个分法', () => {
  const env = setup({ local: { benefitsView: { filter: 'all' } } });
  try {
    const main = env.benefits();
    assert.deepEqual(tasks(main), ['额度与优惠', '消费达标', '房券与其他券', '其他权益']);
    assert.ok(allCls(main, 'ben-task-h').every(h => h.tag === 'h2'));
    assert.ok(allCls(main, 'ben-sec').every(s => byCls(s, 'group-h').tag === 'h3'), '按重置日的小组是 h3');
    assert.equal(text(byCls(main, 'ben-lead')), '这一期还剩 $50，1 项没用完', '只算额度（AU 的不算进去），消费达标不算');
    const info = fid(main, 'ben-info-c_b').parentNode;
    assert.deepEqual(perkGroupsOf(info), [['会籍', ['银卡会籍']], ['保险与保障（2 项）', ['行程延误保障', '行李遗失保障']], ['服务', ['礼宾服务']]]);
    const card = env.card('c_b');
    assert.deepEqual(perkGroupsOf(secOf(card, 'perks')), perkGroupsOf(info), '两页一样');
  } finally { env.done(); }
});

test('消费达标（卡片页）：固定门槛写累计 / 门槛和下一个门槛给什么；记了累计以后达标 ≠ 到账（琥珀色那一句）；写错了标在框下面、面板不关；10 秒内能撤销', async () => {
  const env = setup();
  try {
    let main = env.card('c_b');
    const row = fid(main, 'goal-tier');
    assert.equal(row.tag, 'button');
    assert.deepEqual([text(byCls(row, 'cd-ben-name')), text(byCls(row, 'cd-ben-left')), text(byCls(row, 'cd-ben-sub'))], ['消费升级会籍', '未记录消费', '按自然年 · 12月31日结束']);
    assert.deepEqual(allCls(row, 'cd-goal-line').map(text), ['再消费 $35,000 可得：金卡会籍', '只计主卡持卡人的消费']);
    assert.equal(text(byCls(secOf(main, 'goals'), 'cd-note')), '按你记录的合格消费或资格点数估算；奖励以实际到账为准。');
    await row.click();
    const sh = env.sheet();
    assert.equal(sh.title, '消费升级会籍');
    assert.match(text(sh.el), /示例条款。/);
    assert.match(text(sh.el), /1月1日 – 12月31日的累计；有退货、退款时改成扣除后的金额。/);
    await type(fid(sh.el, 'goal-spent'), 'abc');
    await fid(sh.el, 'goal-save').click();
    assert.ok(sh.open, '写错了不关');
    assert.match(text(sh.el), /请输入 0 或以上的金额/);
    await type(fid(sh.el, 'goal-spent'), '$36,000');
    await fid(sh.el, 'goal-save').click();
    await settle();
    assert.ok(!sh.open);
    assert.deepEqual(env.toasts.at(-1), { msg: '已更新「消费升级会籍」', undo: true });
    main = env.main;
    const r2 = fid(main, 'goal-tier');
    assert.equal(text(byCls(r2, 'cd-ben-left')), '已全部达标');
    const line = allCls(r2, 'cd-goal-line').find(x => /已达标/.test(text(x)));
    assert.equal(text(line), '按记录已达标 1 次 · 已到账 0 次');
    assert.ok(cls(line, 'warn'), '达标了还没到账：琥珀色');
    await r2.click();
    await type(fid(env.sheet().el, 'goal-got'), '1');
    await fid(env.sheet().el, 'goal-save').click();
    await settle();
    assert.ok(!cls(allCls(fid(env.main, 'goal-tier'), 'cd-goal-line').find(x => /已达标/.test(text(x))), 'warn'));
    state.undo();
    await settle();
    assert.equal(state.getState().data.cards.c_b.goals[0].got, 0, '能撤销');
  } finally { env.done(); }
});

test('消费达标：条款没写什么时候重新累计的（每满 $5,000）有起点，写明按你填的累计估算；每年自动到账的只勾到没到账；AU 只是说明、不能点', async () => {
  const env = setup();
  try {
    let main = env.card('c_b');
    let row = fid(main, 'goal-nights');
    assert.deepEqual([text(byCls(row, 'cd-ben-left')), text(byCls(row, 'cd-ben-sub'))], ['未记录消费', '按你填的累计估算']);
    await row.click();
    let sh = env.sheet();
    assert.match(text(sh.el), /条款未写何时重新累计，不会自动清零。/);
    fid(sh.el, 'goal-start').value = '2026-03-01';
    await type(fid(sh.el, 'goal-spent'), '12000');
    await fid(sh.el, 'goal-save').click();
    await settle();
    row = fid(env.main, 'goal-nights');
    assert.deepEqual([text(byCls(row, 'cd-ben-left')), text(byCls(row, 'cd-ben-sub'))], ['累计 $12,000', '按你填的累计估算 · 从 3月1日起累计']);
    assert.equal(text(allCls(row, 'cd-goal-line')[0]), '再消费 $3,000 可得：1 个定级房晚');
    const bar = byCls(row, 'meter');
    assert.deepEqual([bar.attrs['aria-valuenow'], bar.attrs['aria-valuemax']], ['2000', '5000'], '进度条只画到下一次');
    // 每年自动到账的：默认没到账
    row = fid(env.main, 'goal-yearly');
    assert.deepEqual([text(byCls(row, 'cd-ben-left')), text(byCls(row, 'cd-ben-sub'))], ['本年度未记录到账', '每年到账，不用消费']);
    await row.click();
    sh = env.sheet();
    const box = fid(sh.el, 'goal-got-box');
    assert.equal(!!box.checked, false);
    box.checked = true;
    await fid(sh.el, 'goal-save').click();
    await settle();
    assert.equal(text(byCls(fid(env.main, 'goal-yearly'), 'cd-ben-left')), '本年度已到账');
    assert.deepEqual(state.getState().data.vouchers, {}, '到账不建券');
    // AU：只是说明
    main = env.card('c_bau');
    const au = fid(main, 'goal-tier');
    assert.equal(au.tag, 'div');
    assert.match(text(au), /AU 副卡：按主卡账户计算，在主卡上记录/);
    assert.equal(byCls(au, 'cd-ben-left'), undefined, '不复制主卡的进度');
  } finally { env.done(); }
});

test('消费达标（福利页）：没用完只列还要做点什么的（AU、没记过的每年自动到账的不列）；全部里 AU 写明按主卡账户；点一行打开同一个面板', async () => {
  const env = setup();
  try {
    let main = env.benefits();
    const keys = () => allCls(byCls(env.main, 'ben-gsec'), 'ben-goal').map(r => `${r.dataset.card}:${r.dataset.key}`);
    assert.deepEqual(keys(), ['c_b:tier', 'c_b:nights']);
    assert.ok(fid(main, 'ben-bonus-c_b'), '开卡奖励也在消费达标里');
    await fid(main, 'ben-goal-c_b-tier').click();
    await type(fid(env.sheet().el, 'goal-spent'), '40000');
    await fid(env.sheet().el, 'goal-save').click();
    await settle();
    assert.deepEqual(keys(), ['c_b:tier', 'c_b:nights'], '达标了还没到账：照样列');
    assert.match(text(fid(env.main, 'ben-goal-c_b-tier')), /按记录已达标 1 次 · 已到账 0 次/);
    await fid(env.main, 'ben-f-all').click();
    assert.deepEqual(keys(), ['c_b:tier', 'c_b:nights', 'c_bau:tier', 'c_bau:nights'], '全部：AU 也列出来；每年自动到账的没记过，不列');
    const au = fid(env.main, 'ben-goal-c_bau-tier');
    assert.equal(au.tag, 'div');
    assert.equal(text(byCls(au, 'rec-sub')), 'Bound …1002');
    assert.equal(text(byCls(au, 'ben-detail')), 'AU 副卡：按主卡账户计算，在主卡上记录', '说明单独一行，不被截掉');
    main = env.benefits();
    assert.deepEqual(rawKeys(main), []);
  } finally { env.done(); }
});

test('开卡奖励的券：「记录已收到的券」在开卡奖励里（到账以后照样在）；记下以后打开券的面板、写记了几张，券那一节标「开卡奖励」；能取消关联；已建过的券能关联', async () => {
  const env = setup({ seed: s => { world(s); setSubPaid(s, 'c_b', 'yes', '2026-05-01', T0 + 5); } });
  try {
    let main = env.card('c_b');
    const btn = fid(secOf(main, 'sub'), 'cd-sub-vch');
    assert.equal(text(btn), '记录已收到的券', '到账以后照样在');
    await btn.click();
    let sh = env.sheet();
    assert.equal(sh.title, '开卡奖励的券');
    assert.equal(fid(sh.el, 'sv-count').value, '1');
    await fid(sh.el, 'sv-save').click();
    assert.ok(sh.open, '没写名字不关');
    await type(fid(sh.el, 'sv-name'), '免费房晚');
    await fid(sh.el, 'sv-save').click();
    await settle();
    assert.deepEqual(env.usage.at(-1).slice(1, 3), ['c_b', SUB_KEY], '接着打开券的面板逐张记');
    main = env.main;
    assert.equal(text(fid(main, 'cd-sub-vch-line')), '免费房晚 · 已记录 0 张');
    const vrow = fid(secOf(main, 'vch'), 'ben-' + SUB_KEY);
    assert.match(text(vrow), /免费房晚 开卡奖励/);
    assert.match(text(vrow), /还有 1 张未记录收到/, '一次性的不写「这一期」');
    assert.equal(state.getState().data.cards.c_b.sub.paid, 'yes', '到账状态不变');
    // 福利页：券那一组的那一行也标「开卡奖励」
    const ben = env.benefits();
    assert.match(text(fid(ben, `vchm-c_b-${SUB_KEY}`)), /免费房晚 开卡奖励/);
    main = env.card('c_b');
    await fid(main, 'cd-sub-vch-unlink').click();
    await settle();
    assert.ok(fid(env.main, 'cd-sub-vch'), '取消关联以后又是「记录已收到的券」');
    assert.match(text(fid(secOf(env.main, 'vch'), 'ben-' + SUB_KEY)), /自定义/);
    // 已建过的券：面板里直接关联
    main = env.card('c_x');
    await fid(main, 'cd-sub-vch').click();
    sh = env.sheet();
    await fid(sh.el, 'sv-link-x_mine').click();
    await settle();
    assert.equal(text(fid(env.main, 'cd-sub-vch-line')), '开卡房券 · 已记录 0 张');
    assert.equal(state.getState().data.cards.c_x.extra.length, 1, '不另建');
    // 清掉开卡奖励（「无开卡奖励」）：券那一行照样在开卡奖励里（能查看、编辑、取消关联）
    state.mutate(s => { s.data.cards.c_x = { ...s.data.cards.c_x, sub: { ...s.data.cards.c_x.sub, offer: '', none: true }, updatedAt: T0 + 9 }; });
    await settle();
    assert.ok(fid(secOf(env.main, 'sub'), 'cd-sub-vch-unlink'));
    state.mutate(s => { const { none, ...sub } = s.data.cards.c_x.sub; void none; s.data.cards.c_x = { ...s.data.cards.c_x, sub, updatedAt: T0 + 10 }; });
    await settle();
    assert.equal(text(fid(secOf(env.main, 'sub'), 'cd-sub-vch-line')), '开卡房券 · 已记录 0 张', '奖励整个是空的也留着这一节');
  } finally { env.done(); }
});

test('关掉的卡照旧：只列以前用过的（额度与优惠），不列消费达标、券；三种语言没有漏掉的文案键', () => {
  for (const lang of ['zh-Hans', 'zh-Hant-TW', 'en']) {
    const env = setup({ lang });
    try {
      let main = env.card('c_gone');
      assert.ok(byCls(secOf(main, 'ben'), 'cd-past'), lang);
      assert.equal(secOf(main, 'goals'), null);
      assert.equal(secOf(main, 'vch'), null);
      assert.deepEqual(rawKeys(main), [], lang);
      main = env.card('c_b');
      assert.deepEqual(rawKeys(main), [], lang);
      if (lang === 'zh-Hant-TW') assert.deepEqual(['ben', 'goals', 'vch'].map(id => text(secOf(main, id).querySelector('h2'))), ['額度與優惠', '消費達標', '住宿券與其他票券']);
      if (lang === 'en') assert.deepEqual(['ben', 'goals', 'vch'].map(id => text(secOf(main, id).querySelector('h2'))), ['Credits & offers', 'Spending milestones', 'Certificates & vouchers']);
      main = env.benefits();
      assert.deepEqual(rawKeys(main), [], lang);
    } finally { env.done(); }
  }
});
