// 一个账户（views/account.js）在假 DOM 里：最上面（名字、银行 · 尾号、状态）、资料（开户日期和持有多久、利率和补充说明、安全关户的四种样子、
// 天数不是 180 才写）、开户奖励（金额、要求、达标截止还有几天 / 过了几天、到没到账、「标记为已到账」）、月费、笔记、提醒（做完的划掉）、
// 账户不在了回「银行账户」。数据是编的（tests/fixtures/demo.mjs 的 demoState，以 2026-12-03 为今天）；ctx 是假的
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import * as accountView from '../src/views/account.js';
import { demoState, DEMO_DAY } from './fixtures/demo.mjs';
import { deletedRecord } from '../src/core/store.js';
import { setLang, t } from '../src/i18n.js';
import { Element, all, find, installDom } from './helpers/dom.mjs';
import { useDeposits, useSharedChecks } from '../src/core/catalog.js';
import { L } from '../src/data/l.js';

// 公开存款产品用编的（真实资料以后会加产品、改名单）：别的测试不受影响，专门的测试自己换
useDeposits([]);
after(() => { useDeposits(); useSharedChecks(); });

const cls = (el, c) => (el.className || el.attrs.class || '').split(' ').includes(c);
const byCls = (root, c) => find(root, el => cls(el, c));
const allCls = (root, c) => all(root, el => cls(el, c));
const fid = (root, f) => root.querySelector(`[data-fid="${f}"]`);
const settle = async () => { for (let i = 0; i < 3; i++) await new Promise(r => queueMicrotask(r)); };

test('已达标不再催达标截止或预计到账；能在详情直接改回未达标；Promo Code 单独显示且可复制', async () => {
  const env = setup({ id: 'a_demo_chase_chk' });
  try {
    Object.assign(env.state.data.accounts.a_demo_chase_chk.bonus, { met: 'yes', paid: 'no', by: '2030-01-01', payBy: '2020-01-01', promo: 'DEMO-HARBOR-17' });
    let main = env.mount();
    assert.deepEqual(bonusOf(main).state, ['已达标，待到账', 'wait']);
    assert.equal(main.textContent.includes('2030'), false);
    assert.equal(main.textContent.includes('预计'), false);
    assert.ok(main.textContent.includes('DEMO-HARBOR-17'));
    assert.equal(fid(main, 'acct-promo-copy').textContent, '复制');
    const sel = fid(main, 'acct-bonus-progress');
    sel.value = 'unmet'; await sel.fire('change');
    assert.deepEqual([env.state.data.accounts.a_demo_chase_chk.bonus.met, env.state.data.accounts.a_demo_chase_chk.bonus.paid], ['no', 'no']);
    main = env.mount();
    assert.equal(bonusOf(main).button, '标记为已达标');
  } finally { env.done(); }
});

test('奖励进度是一个分体按钮：左边紫色的做下一步，右边连着的 ▾ 是看不见的原生下拉框（选了直接改）；到账以后只剩「修改状态 ▾」，不是紫色', async () => {
  const env = setup({ id: 'a_demo_chase_chk' });
  try {
    let main = env.mount();
    const split = byCls(secOf(main, 'acct-bonus'), 'split');
    const [left, right] = split.children;
    assert.deepEqual([left.dataset.fid, left.textContent, cls(left, 'primary'), cls(right, 'split-more'), cls(right, 'primary')], ['acct-bonus-done', '标记为已达标', true, true, true]);
    const sel = fid(right, 'acct-bonus-progress');
    assert.deepEqual([sel.tag, sel.attrs['aria-label'], cls(sel, 'split-menu')], ['select', '修改状态', true]);
    assert.deepEqual(sel.children.map(o => [o.attrs.value ?? o.value, o.textContent, !!o.selected]),
      [['unknown', '待确认', true], ['unmet', '未达标', false], ['qualified', '已达标，待到账', false], ['received', '已到账', false], ['none', '无开户奖励', false]], '选单里四个状态和「无开户奖励」，现在的那个选中');
    assert.equal(byCls(main, 'acct-progress-label'), undefined, '没有另外一个「修改状态」下拉框');
    sel.value = 'qualified'; await sel.fire('change');
    assert.deepEqual(env.muts.at(-1), { undoLabel: '已修改奖励进度：Total Checking' });
    main = env.mount();
    assert.equal(fid(main, 'acct-bonus-done').textContent, '标记为已到账', '按钮上的字跟着状态变');
    fid(main, 'acct-bonus-done').click();
    main = env.mount();
    const whole = byCls(secOf(main, 'acct-bonus'), 'split');
    assert.equal(fid(main, 'acct-bonus-done'), null, '到账了：没有下一步');
    const [label, more, sel2] = whole.children;
    assert.deepEqual([cls(whole, 'whole'), cls(label, 'split-main'), cls(more, 'split-more'), cls(label, 'ok-fill'), cls(more, 'ok-fill'), cls(label, 'primary')],
      [true, true, true, true, true, false], '还是分体按钮的样子，换成绿色');
    assert.deepEqual([label.textContent, label.attrs['aria-hidden']], ['已到账', 'true']);
    assert.equal(sel2.dataset.fid, 'acct-bonus-progress', '下拉框盖住整个按钮（不只是 ▾）');
    assert.equal(byCls(main, 'acct-progress-label'), undefined);
    assert.equal(sel2.children.find(o => o.selected).textContent, '已到账');
    sel2.value = 'qualified'; await sel2.fire('change');
    assert.deepEqual([env.state.data.accounts.a_demo_chase_chk.bonus.met, env.state.data.accounts.a_demo_chase_chk.bonus.paid], ['yes', 'no'], '能改回上一步');
  } finally { env.done(); }
});
/** 资料：「标签 → 值」（值是整格的字：日期 + 下面的小字连在一起） */
const factsOf = main => Object.fromEntries(all(secOf(main, 'acct-facts'), x => cls(x, 'fact')).map(f => [f.children[0].textContent, f.children[1].textContent]));
const secOf = (main, id) => main.querySelector('#sec-' + id);
/** 资料里某一格的小标签：[字, 颜色] */
const pillIn = (main, label) => {
  const f = all(secOf(main, 'acct-facts'), x => cls(x, 'fact')).find(x => x.children[0].textContent === label);
  const p = f && byCls(f.children[1], 'pill');
  return p ? [p.textContent, ['ok', 'warn', 'hot', 'done', 'muted'].find(tone => cls(p, 'pill-' + tone))] : null;
};
/** 安全关户日期那一格下面一行：开户满几天、还剩几天 */
/** 关户提醒里的一行（own 自设持有期 / terms 条款 / note 条款原话 / bonus 奖励）：没有 → null */
/** 最下面「资料来源与核对详情」：[标题那一行, 展开以后的每一行]；没有 → null */
const detOf = main => { const d = byCls(main, 'acct-src-details'); return d ? [d.children[0].textContent, ...byCls(d, 'acct-det').children.map(x => x.textContent)] : null; };
const closeLine = (main, what) => { const el = byCls(secOf(main, 'acct-facts'), 'acct-close-' + what); return el ? el.textContent : null; };
/** 开户奖励这一节：金额、要求、状态那一句（[字, 样子]）、按钮 */
const bonusOf = main => {
  const sec = secOf(main, 'acct-bonus');
  if (!sec) return null;
  const st = byCls(sec, 'acct-bonus-state');
  const btn = fid(sec, 'acct-bonus-done');
  return {
    amount: byCls(sec, 'acct-bonus-amt') ? byCls(sec, 'acct-bonus-amt').textContent : null,
    // 要求：[小标题, 自己写的字]——两个元素，标题不和自己写的字拼成一句
    req: byCls(sec, 'req-block') ? [byCls(sec, 'req-h').textContent, byCls(sec, 'req-text').textContent] : null,
    state: [st.textContent, ['wait', 'late', 'done'].find(c => cls(st, c))],
    button: btn ? btn.textContent : null,
  };
};

/** 假 ctx：数据就是一个对象；mutate 直接调、记下撤销的说法；navigate、back、toast 记下来 */
function setup({ id, state = demoState(), lang = 'zh-Hans' } = {}) {
  const dom = installDom();
  setLang(lang);
  const env = { ...dom, state, navs: [], toasts: [], muts: [] };
  const ctx = env.ctx = {
    t, lang: () => lang, today: () => DEMO_DAY, layout: () => 'phone',
    route: { name: 'account', id },
    get state() { return env.state; }, get local() { return {}; },
    mutate: (fn, o) => { env.muts.push(o || {}); return fn(env.state); },
    navigate: (p, o) => { env.navs.push(o && o.replace ? 'replace:' + p : p); return true; },
    back: (p) => env.navs.push('back:' + p), backLabel: (f) => f,
    toast: (msg, o = {}) => env.toasts.push({ msg, ...o }),
    confirm: async (o) => { (env.confirms ||= []).push(o); return env.answer !== false; },
  };
  // 数据变了 app 整页重画（这一页不返回 onChange）：测试里重新挂一遍
  env.mount = () => {
    env.main = new Element('section');
    env.ret = accountView.render(env.main, { name: 'account', id, pane: 'main', selected: id }, ctx);
    return env.main;
  };
  env.done = () => { dom.restore(); setLang('zh-Hans'); };
  return env;
}

test('等待奖励的账户：最上面名字、银行 · 尾号、琥珀色状态；资料、关户提醒（按晚的那个日子写哪天起可安全销户，自设、条款各一行，奖励待到账）；奖励金额、要求、截止还有几天、「标记为已到账」；月费、笔记', () => {
  const env = setup({ id: 'a_demo_chase_chk' });
  try {
    const main = env.mount();
    assert.equal(env.ret.onChange, undefined, '不返回 onChange：数据变了由 app 整页重画');
    assert.ok(cls(main.children[0], 'lp-nav') && main.children[0].tag === 'header', '第一行是吸顶的顶栏');
    const h1 = main.querySelector('h1');
    assert.deepEqual([h1.textContent, h1.attrs.tabindex, h1.dataset.fid], ['Total Checking', '-1', 'lp-title']);
    assert.equal(byCls(main, 'acct-hero-sub').textContent, 'Chase · …7731');
    const status = byCls(byCls(main, 'acct-hero'), 'pill');
    assert.deepEqual([status.textContent, cls(status, 'pill-warn')], ['等待奖励入账', true]);
    assert.equal(byCls(main, 'btile').attrs['aria-hidden'], 'true', '银行的方块是装饰');
    assert.deepEqual(factsOf(main), {
      类型: '支票账户', 开户日期: '2026年10月2日持有 2 个月',
      关户提醒: '2027年4月2日起可安全销户自设持有期 180 天：2027年3月31日满（还有 118 天）条款要求的持有期2027年4月2日满（还有 120 天）条款写的持有要求：开户 6 个月内关户，奖励会被扣回开户奖励待到账',
    }, '银行、尾号、状态最上面写着，资料里不重复；没有关户日期、利率的不画；自设持有期、条款的持有要求各一行，不再有「不代表银行保证」那种免责声明');
    assert.deepEqual(pillIn(main, '关户提醒'), ['2027年4月2日起可安全销户', 'warn'], '提醒按已知日子里晚的那个（条款的）');
    assert.equal(closeLine(main, 'own'), '自设持有期 180 天：2027年3月31日满（还有 118 天）');
    assert.equal(closeLine(main, 'terms'), '条款要求的持有期2027年4月2日满（还有 120 天）');
    assert.equal(closeLine(main, 'bonus'), '开户奖励待到账');
    assert.ok(!main.textContent.includes('可以关户'), '不笼统写「可以关户」');
    assert.equal(byCls(secOf(main, 'acct-bonus'), 'group-h').textContent, '开户奖励');
    assert.deepEqual(bonusOf(main), { amount: '$300', req: ['要求', '开户 90 天内有一笔 $500 以上的直存'], state: ['12月31日前达标（还有 28 天）', 'wait'], button: '标记为已达标' },
      '今年的截止不写年份');
    assert.ok(cls(byCls(secOf(main, 'acct-bonus'), 'acct-bonus-amt'), 'num'), '数字等宽');
    assert.ok(cls(fid(main, 'acct-bonus-done'), 'primary'));
    assert.equal(byCls(secOf(main, 'acct-fee'), 'acct-prose').textContent, '每月 $15；有 $500 直存或者日均余额 $1,500 免');
    assert.equal(byCls(secOf(main, 'acct-notes'), 'acct-prose').textContent, '直存设好了，等奖励。');
    assert.equal(secOf(main, 'acct-reminders'), null, '没有提醒：这一节不画');
    assert.ok(!main.textContent.includes('null'), '空的几节没有写成字「null」');
  } finally { env.done(); }
});

test('标记为已到账：今天到账、等待奖励入账改成正常持有，能撤销；按钮马上就没了，焦点先给状态那一句，重画后同一句接着念「哪天到账」', () => {
  const env = setup({ id: 'a_demo_chase_chk' });
  try {
    let main = env.mount();
    const btn = fid(main, 'acct-bonus-done');
    btn.focus();
    btn.click();
    assert.deepEqual(env.muts, [{ undoLabel: '已修改奖励进度：Total Checking' }]);
    assert.equal(env.doc.activeElement.dataset.fid, 'acct-bonus-state', '焦点在状态那一句（app 重画后按 data-fid 放回去）');
    const a = env.state.data.accounts.a_demo_chase_chk;
    assert.deepEqual([a.bonus.met, a.bonus.paid, a.bonus.got], ['yes', 'no', '']);
    main = env.mount();
    assert.deepEqual(bonusOf(main).state, ['已达标，待到账', 'wait']);
    assert.equal(fid(main, 'acct-bonus-done').textContent, '标记为已到账');
    fid(main, 'acct-bonus-done').click();
    const received = env.state.data.accounts.a_demo_chase_chk;
    assert.deepEqual([received.status, received.bonus.paid, received.bonus.got], ['open', 'yes', DEMO_DAY]);
    main = env.mount();
    assert.deepEqual(bonusOf(main), { amount: '$300', req: ['要求', '开户 90 天内有一笔 $500 以上的直存'], state: ['2026年12月3日到账', 'done'], button: null },
      '到账了：没有按钮，不再数日子');
    assert.equal(fid(main, 'acct-bonus-state').attrs.tabindex, '-1');
    assert.deepEqual([byCls(byCls(main, 'acct-hero'), 'pill').textContent, factsOf(main).状态], ['正常持有', undefined], '状态只在最上面写一次');
  } finally { env.done(); }
  // 鼠标点的（Safari 点按钮不给焦点）：焦点不在这一页里，不去动它
  const env2 = setup({ id: 'a_demo_sofi' });
  try {
    const main = env2.mount();
    fid(main, 'acct-bonus-done').click();
    assert.equal(env2.doc.activeElement, undefined);
    assert.equal(env2.state.data.accounts.a_demo_sofi.bonus.met, 'yes');
    assert.equal(env2.state.data.accounts.a_demo_sofi.bonus.paid, 'no');
  } finally { env2.done(); }
});

test('自设持有期满了：灰色「自设持有期已满」（不是绿色的「可以关户」），下面写哪天满的；奖励到账了不另说；账户利率写 APY', () => {
  const env = setup({ id: 'a_demo_bmo_mm' });
  try {
    const main = env.mount();
    assert.equal(byCls(byCls(main, 'acct-hero'), 'pill').textContent, '正常持有');
    assert.ok(cls(byCls(byCls(main, 'acct-hero'), 'pill'), 'pill-ok'));
    const f = factsOf(main);
    assert.equal(f.账户利率, '4.15% APY');
    assert.equal(f.类型, '货币市场账户');
    assert.equal(f.开户日期, '2026年5月27日持有 6 个月');
    assert.deepEqual(pillIn(main, '关户提醒'), ['自设持有期已满', 'muted']);
    assert.equal(closeLine(main, 'own'), '自设持有期 180 天：2026年11月23日已满');
    assert.deepEqual([closeLine(main, 'terms'), closeLine(main, 'bonus')], [null, null], '没记条款的持有要求；奖励到账了');
    assert.deepEqual(bonusOf(main), { amount: '$400', req: ['要求', '存入 $25,000 保持 90 天'], state: ['2026年7月30日到账', 'done'], button: null });
    assert.equal(secOf(main, 'acct-fee'), null);
    assert.equal(secOf(main, 'acct-notes'), null);
  } finally { env.done(); }
});

test('还要等几天：琥珀色「2026年12月7日起可安全销户」、下面「自设持有期 180 天：哪天满（还有 4 天）」；天数改过的照改过的算；日子过了不再说哪天起可安全销户', () => {
  const state = demoState();
  let env = setup({ id: 'a_demo_citi_chk', state });
  try {
    const main = env.mount();
    assert.deepEqual(pillIn(main, '关户提醒'), ['2026年12月7日起可安全销户', 'warn']);
    assert.equal(closeLine(main, 'own'), '自设持有期 180 天：2026年12月7日满（还有 4 天）');
    assert.equal(factsOf(main).设定的持有期限, undefined, '天数写在这一格里，不另起一行');
    assert.equal(byCls(secOf(main, 'acct-fee'), 'acct-prose').textContent, '每月 $15；日均余额 $1,500 免');
  } finally { env.done(); }
  state.data.accounts.a_demo_citi_chk.safeDays = 90;
  env = setup({ id: 'a_demo_citi_chk', state });
  try {
    const main = env.mount();
    assert.deepEqual(pillIn(main, '关户提醒'), ['自设持有期已满', 'muted']);
    assert.equal(closeLine(main, 'own'), '自设持有期 90 天：2026年9月8日已满');
    assert.ok(!main.textContent.includes('起可安全销户'));
  } finally { env.done(); }
});

test('已关户：紫色状态，写关户日期，持有多久算到关户那天，关户提醒写「已关户」；奖励到账、笔记照样看得到', () => {
  const env = setup({ id: 'a_demo_wf_chk' });
  try {
    const main = env.mount();
    const st = byCls(byCls(main, 'acct-hero'), 'pill');
    assert.deepEqual([st.textContent, cls(st, 'pill-done')], ['已关户', true]);
    const f = factsOf(main);
    assert.equal(f.开户日期, '2024年1月8日持有 7 个月');
    assert.equal(f.关户日期, '2024年8月15日');
    assert.deepEqual(pillIn(main, '关户提醒'), ['已关户', 'done']);
    assert.equal(closeLine(main, 'own'), null, '关了：不再写天数');
    assert.deepEqual(bonusOf(main).state, ['2024年3月22日到账', 'done']);
    assert.equal(byCls(secOf(main, 'acct-notes'), 'acct-prose').textContent, '奖励到了以后又放了几个月才关。');
  } finally { env.done(); }
});

test('没写开户日期、名字：「未命名账户」，不写开户日期，关户提醒灰色「缺开户日期」、说算不出哪天；有 APY 时补充说明另起一行；只写了要求、过了截止的奖励', () => {
  const state = demoState();
  state.data.accounts.a_t_nodate = { ...state.data.accounts.a_demo_chase_sav, id: 'a_t_nodate', name: '', bank: 'Maple Credit Union', ending: 'xx-12', openDate: '',
    apy: 1.25, rateNote: '前 6 个月是促销利率', safeDays: 365, bonus: { amount: null, req: '用借记卡刷满 10 笔', by: '2026-11-30', done: false, got: '' } };
  const env = setup({ id: 'a_t_nodate', state });
  try {
    const main = env.mount();
    assert.equal(main.querySelector('h1').textContent, '未命名账户');
    assert.equal(byCls(main, 'acct-hero-sub').textContent, 'Maple Credit Union · xx-12', '不是数字开头的尾号原样');
    const f = factsOf(main);
    assert.equal(f.开户日期, undefined);
    assert.equal(f.账户利率, '1.25% APY前 6 个月是促销利率');
    assert.deepEqual(pillIn(main, '关户提醒'), ['缺开户日期', 'muted']);
    assert.equal(closeLine(main, 'own'), '自设持有期 365 天：缺开户日期，算不出哪天');
    assert.equal(closeLine(main, 'bonus'), '开户奖励的进度待确认', '只写了要求、没写金额：有奖励记录、到账没有不知道 → 待确认（不当成没有奖励，也不猜成待到账）');
    assert.deepEqual(bonusOf(main), { amount: null, req: ['要求', '用借记卡刷满 10 笔'], state: ['待确认', 'late'], button: '标记为已达标' },
      '没写金额：没有大字；和关户提醒一样说待确认（不按截止日猜成没达标），照样能标');
  } finally { env.done(); }
});

test('开户奖励：截止就是今天写「今天截止」，没写截止写「等待入账」，明年的写年份；没写金额也没写要求的不画这一节', () => {
  const state = demoState();
  state.data.accounts.a_demo_sofi.bonus.by = DEMO_DAY;
  let env = setup({ id: 'a_demo_sofi', state });
  try {
    assert.deepEqual(bonusOf(env.mount()).state, ['今天截止', 'wait']);
    state.data.accounts.a_demo_sofi.bonus.by = '';
    assert.deepEqual(bonusOf(env.mount()).state, ['等待入账', 'wait']);
    state.data.accounts.a_demo_sofi.bonus.by = '2027-01-19';
    assert.deepEqual(bonusOf(env.mount()).state, ['2027年1月19日前达标（还有 47 天）', 'wait']);
  } finally { env.done(); }
  env = setup({ id: 'a_demo_ally_sav' });
  try {
    assert.equal(secOf(env.mount(), 'acct-bonus'), null);
  } finally { env.done(); }
});

test('提醒：和卡片页同一个样子（ui/reminders.js 的 remindersView）——没做完的在前（今天、过了的琥珀色写「今天」「过了几天」），做完的划掉、读屏念「已完成」；字是空的用日期当标题', () => {
  const state = demoState();
  state.data.accounts.a_demo_ally_sav.reminders.push({ key: 'r_t_soon', date: '2026-12-20', text: '', done: false }, { key: 'r_t_today', date: DEMO_DAY, text: '转一笔钱进去', done: false });
  const env = setup({ id: 'a_demo_ally_sav', state });
  try {
    const main = env.mount();
    const rems = allCls(secOf(main, 'acct-reminders'), 'rem-item');
    const look = r => [byCls(r, 'rem-txt').textContent, byCls(r, 'rem-when') ? byCls(r, 'rem-when').textContent : null,
      byCls(r, 'rem-rel') ? byCls(r, 'rem-rel').textContent : null, cls(r, 'done') ? 'done' : cls(r, 'late') ? 'late' : cls(r, 'due') ? 'due' : ''];
    assert.deepEqual(rems.map(look), [
      ['看一下利率有没有降', '11月27日', '过了 6 天', 'late'],
      ['转一笔钱进去', '12月3日', '今天', 'due'],
      ['12月20日', null, '还有 17 天', ''],
      ['改自动转账的日子', '6月1日', null, 'done'],
    ]);
    assert.ok(cls(rems[0], 'due'), '过了的也琥珀色');
    assert.ok(cls(find(rems[3], el => el.textContent === '（已完成）' && el.tag === 'span'), 'sr-only'), '「已完成」只给读屏');
    assert.equal(byCls(secOf(main, 'acct-reminders'), 'group-h').textContent, '提醒');
  } finally { env.done(); }
});

test('顶栏：返回「银行账户」（没有上一页时去 #/accounts）、「编辑」去编辑页', () => {
  const env = setup({ id: 'a_demo_bmo_mm' });
  try {
    const main = env.mount();
    const back = byCls(main, 'back');
    assert.equal(back.textContent, '银行账户');
    back.click();
    const edit = fid(main, 'acct-edit');
    assert.equal(edit.textContent, '编辑');
    edit.click();
    assert.deepEqual(env.navs, ['back:/accounts', '/a/a_demo_bmo_mm/edit']);
  } finally { env.done(); }
});

test('账户不在了（地址错了、删掉了）：回「银行账户」并提示一次；已经离开了就不再走；刚删掉的悄悄回去', async () => {
  const state = demoState();
  // 一分钟以前删的（别的设备上删的、同步过来的）
  state.data.accounts.a_demo_bmo_mm = deletedRecord(state.data.accounts.a_demo_bmo_mm, Date.now() - 60_000);
  for (const id of ['a_nope', 'a_demo_bmo_mm']) {
    const env = setup({ id, state });
    try {
      const main = env.mount();
      assert.equal(main.querySelector('h1'), null);
      assert.ok(cls(main.children[0], 'lp-nav'), '顶栏照样有（返回）');
      assert.equal(fid(main, 'acct-edit'), null, '没有「编辑」');
      await settle();
      assert.deepEqual(env.navs, ['replace:/accounts']);
      assert.deepEqual(env.toasts.map(x => x.msg), ['这个账户不在了']);
      // 连着两次重画都看到不在了：第二次时地址已经换了，不再走、不再提示
      env.ctx.route = { name: 'accounts' };
      env.mount();
      await settle();
      assert.equal(env.navs.length, 1);
      assert.equal(env.toasts.length, 1);
    } finally { env.done(); }
  }
  // 刚在编辑页删掉、退回到这一页（还在 10 秒的撤销时间里）：悄悄回去，不提示（不然把带「撤销」的提示条顶掉）
  const fresh = demoState();
  fresh.data.accounts.a_demo_sofi = deletedRecord(fresh.data.accounts.a_demo_sofi, Date.now() - 2000);
  const env = setup({ id: 'a_demo_sofi', state: fresh });
  try {
    env.mount();
    await settle();
    assert.deepEqual(env.navs, ['replace:/accounts']);
    assert.deepEqual(env.toasts, []);
  } finally { env.done(); }
});

test('English / 繁體：标签、持有期限、奖励的说法跟着界面语言（账户名、要求、笔记原样）', () => {
  let env = setup({ id: 'a_demo_chase_chk', lang: 'en' });
  try {
    const main = env.mount();
    assert.deepEqual(factsOf(main), {
      Type: 'Checking', Opened: 'Oct 2, 2026Held 2 months',
      'Closing reminder': "Safe to close from Apr 2, 2027Your holding period (180 days): ends Mar 31, 2027 (118 days left)The terms' holding period ends Apr 2, 2027 (120 days left)"
        + 'Holding requirement in the terms: 开户 6 个月内关户，奖励会被扣回Opening bonus not received yet',
    }, '条款的原话（自己写的）不翻译');
    assert.deepEqual(bonusOf(main), { amount: '$300', req: ['Requirements', '开户 90 天内有一笔 $500 以上的直存'], state: ['Meet by Dec 31 (28 days left)', 'wait'], button: 'Mark as qualified' });
    assert.equal(byCls(main, 'back').textContent, 'Bank accounts');
  } finally { env.done(); }
  env = setup({ id: 'a_demo_ally_sav', lang: 'zh-Hant-TW' });
  try {
    const main = env.mount();
    const f = factsOf(main);
    assert.equal(f.帳號末碼, undefined, '尾号最上面写着，资料里不重复');
    assert.equal(f.開戶日期, '2023年4月12日持有 3 年 7 個月');
    assert.deepEqual(pillIn(main, '銷戶提醒'), ['自訂持有期已滿', 'muted']);
    assert.equal(closeLine(main, 'own'), '自訂持有期 180 天：2023年10月9日已滿');
    assert.equal(f.帳戶利率, '3.60% APY2026年11月27日確認');
    assert.deepEqual([byCls(main, 'rem-when').textContent, byCls(main, 'rem-rel').textContent], ['11月27日', '過了 6 天']);
  } finally { env.done(); }
});

test('以前导入的账户：要求带着「要求：」也只写一次；以前存的条件原文、Notion 原文都不显示，原文和要求对得上就不问', () => {
  const state = demoState();
  // 以前导入时：req 是钱数后面的字（「(要求: …)」写成「要求：…」），整格原文另存在 terms
  Object.assign(state.data.accounts.a_demo_chase_chk.bonus, { req: '要求：开户 90 天内有一笔 $500 以上的直存', terms: '$300 (要求: 开户 90 天内有一笔 $500 以上的直存)' });
  state.data.accounts.a_demo_chase_chk.src = { from: 'notion', row: { Name: '编的旧整行' } };
  const env = setup({ id: 'a_demo_chase_chk', state });
  try {
    const main = env.mount();
    assert.deepEqual(bonusOf(main).req, ['要求', '开户 90 天内有一笔 $500 以上的直存'], '以前存的「要求：」去掉，小标题单独一行');
    assert.ok(!main.textContent.includes('编的旧整行') && !main.textContent.includes('(要求:'), '旧的原文不显示');
    assert.equal(main.querySelector('#sec-src'), null);
    assert.equal(byCls(main, 'rv-req'), undefined, '原文里的要求就是现在的要求：不问');
  } finally { env.done(); }
});

test('以前导入的账户：条件原文里有、「要求」里没有的（自己改过要求）问一次——「去编辑」焦点给要求；「不用了」以后不再问（能撤销）', () => {
  const state = demoState();
  Object.assign(state.data.accounts.a_demo_chase_chk.bonus, { req: '开户 90 天内有一笔 $500 以上的直存', terms: '$300 开户 90 天内有一笔 $500 以上的直存，另外要开一张借记卡' });
  const env = setup({ id: 'a_demo_chase_chk', state });
  try {
    let main = env.mount();
    const row = byCls(main, 'rv-req');
    assert.equal(byCls(row, 'rv-quote').textContent, '开户 90 天内有一笔 $500 以上的直存，另外要开一张借记卡', '原文里的要求原样引出来');
    assert.equal(fid(row, 'rq-a_demo_chase_chk-use'), null, '「要求」不是空的：不给「补进要求」（不盖掉写过的）');
    fid(row, 'rq-a_demo_chase_chk-edit').fire('click', { preventDefault() {} });
    assert.equal(env.navs.at(-1), '/a/a_demo_chase_chk/edit?focus=req');
    fid(row, 'rq-a_demo_chase_chk-skip').click();
    assert.deepEqual(env.muts.at(-1), { undoLabel: '这条不再提' });
    assert.ok(env.state.data.accounts.a_demo_chase_chk.hintsOff.includes('req'));
    main = env.mount();
    assert.equal(byCls(main, 'rv-req'), undefined, '不再问');
    assert.equal(env.state.data.accounts.a_demo_chase_chk.bonus.terms, '$300 开户 90 天内有一笔 $500 以上的直存，另外要开一张借记卡', '原文照样留着');
  } finally { env.done(); }
});

test('对应的公开产品和官方参考 APY：没选的列出按银行名找到的候选（不自动连）；选了的写官方名称和银行、官方参考 APY（哪天看到、官网写的生效日期、出处）另写一行，不改自己记的；跟随官方利率只在能可靠对应时才算', () => {
  useSharedChecks({ 'deposit:x-flat': { ok: '2026-11-16', at: '2026-11-16', result: 'ok', open: [] } });
  const D = (/** @type {any} */ over) => ({ id: 'x-save', name: 'Made-up Savings', brand: 'Demo Bank', bank: 'Demo Bank, N.A.', kind: 'savings', match: ['Demo Bank'], apy: null, asOf: '2026-06', ...over });
  useDeposits([D(), D({ id: 'x-check', name: 'Made-up Checking', kind: 'checking' }),
    D({ id: 'x-flat', name: 'Flat Savings', note: L('A made-up note', '编的一句说明', '編的一句說明'), apy: { value: 3.8, seen: '2026-11-16', from: '2026-11-01', uniform: true, src: 'https://example.com/rates' } }),
    D({ id: 'x-tier', name: 'Tier Savings', apy: { value: 4.2, seen: '2026-11-16', tiers: [{ value: 4.2, max: 10000 }, { value: 3, min: 10000 }], uniform: true, src: 'https://example.com/tiers' } })]);
  const st = demoState();
  const acc = st.data.accounts.a_demo_ally_sav;
  const mount = (/** @type {any} */ over, lang = 'zh-Hans') => {
    Object.assign(acc, { bank: 'Demo Bank', product: '', rateFollow: false }, over);
    const env = setup({ id: 'a_demo_ally_sav', state: st, lang });
    try { return factsOf(env.mount()); } finally { env.done(); }
  };
  try {
    const own = mount({}).账户利率;
    assert.equal(mount({}).公开产品, '还没选可能是：Flat Savings (Demo Bank)、Made-up Savings (Demo Bank)、Tier Savings (Demo Bank)、Made-up Checking (Demo Bank)，在编辑里选', '类型一样的在前，再按名字；不再解释怎么连'); 
    assert.equal(mount({ bank: 'Other Bank' }).公开产品, undefined, '银行名对不上：没有候选就不画');
    const linked = mount({ product: 'x-flat' });
    assert.equal(linked.公开产品, undefined, '选了的不在资料里重复（官方名称最上面写着）');
    assert.equal(linked['官方参考 APY'], '3.80% APY官网写的生效日期：2026年11月1日', '和自己记的不一样：留着对照；哪天看到、出处在详情里，资料库怎么存的说明不写');
    const det = (() => { Object.assign(acc, { product: 'x-flat', rateFollow: false }); const env = setup({ id: 'a_demo_ally_sav', state: st }); try { return detOf(env.mount()); } finally { env.done(); } })();
    assert.deepEqual(det, ['资料来源与核对详情·已联网核对', '公开产品：Flat Savings（Demo Bank）', '编的一句说明', '现在提供账户的银行：Demo Bank, N.A.', '官网利率 3.80% APY：2026年11月16日见于官网', '来源：example.com']);
    assert.equal(linked.账户利率, own, '没选跟随：照旧是自己记的');
    assert.match(mount({ product: 'x-flat', rateFollow: true }).账户利率, /^3\.80% APY跟随官方利率（2026年11月16日见于官网）/, '能跟随：显示官方的、说是跟随');
    assert.equal(acc.apy, 3.6, '跟随不写进自己记的');
    const tier = mount({ product: 'x-tier', rateFollow: true });
    assert.ok(tier.账户利率.startsWith(own.slice(0, 9)) && tier.账户利率.endsWith('跟随不了官方利率：官方利率分档，不知道这个账户在哪一档；显示的是你记的'), tier.账户利率);
    assert.match(tier['官方参考 APY'], /\$0–\$10,000：4\.20%；\$10,000 以上：3\.00%/);
    assert.equal(mount({ product: 'x-save' })['官方参考 APY'], '还没核对', '没核对过：照实说，不写数');
    assert.equal(mount({ product: 'gone-id' }).公开产品, 'gone-id资料库里没有这个产品，更新 App 以后再看');
    assert.match(mount({ product: 'x-flat', rateFollow: true }, 'en')['Account rate'], /^3\.80% APYfollowing the official rate \(seen Nov 16, 2026\)/);
    // 自己没记利率、又跟随不了：不说「显示的是你记的」
    const saved = { apy: acc.apy, apyAt: acc.apyAt, rateNote: acc.rateNote, name: acc.name };
    assert.equal(mount({ product: 'x-tier', rateFollow: true, apy: null, apyAt: '', rateNote: '' }).账户利率, '跟随不了官方利率：官方利率分档，不知道这个账户在哪一档；你也还没记这个账户的利率');
    assert.equal(mount({ product: 'x-tier', rateFollow: true }, 'en')['Account rate'], "Can't follow the official rate: the official rate is tiered and this account's tier is unknown; you haven't recorded this account's rate either");
    Object.assign(acc, saved);
    // 核对过、但官网的数没确认下来：写「待确认」，不说「还没核对」；页底照实写部分核对
    useSharedChecks({ 'deposit:x-flat': { ok: '2026-11-16', at: '2026-11-16', result: 'ok', open: [] }, 'deposit:x-save': { ok: '', at: '2026-12-01', result: 'partial', open: [{ what: 'apy', why: 'unclear' }] } });
    assert.equal(mount({ product: 'x-save' })['官方参考 APY'], '待确认');
    assert.match(mount({ product: 'x-save', rateFollow: true }).账户利率, /跟随不了官方利率：官方利率待确认；显示的是你记的$/);
    // 自己没起名字、又没选显示官方名称：最上面是「未命名账户」，公开产品照样在资料里写一行
    assert.equal(mount({ product: 'x-flat', name: '' }).公开产品, 'Flat Savings');
    Object.assign(acc, saved);
  } finally { useDeposits([]); useSharedChecks(); }
});

test('银行：选了公开产品、写的银行认得出是那一家 → 跟随资料库（最上面写品牌；资料里只在宣布了换银行时写，银行全名在详情里，开户时记的只在编辑页）；自己选了自定义的写自己的', () => {
  useDeposits([{ id: 'x-save', name: 'Made-up Savings', brand: 'Demo', bank: 'Demo Bank, N.A.', kind: 'savings', match: ['Demo', 'Demo Bank'], apy: null, asOf: '2026-06',
    transitions: [{ to: 'Next Bank, N.A.', announced: '2026-02-03', effective: '', src: ['https://example.com/news'] }] }]);
  const st = demoState();
  const acc = st.data.accounts.a_demo_ally_sav;
  const view = (/** @type {any} */ over) => {
    Object.assign(acc, { bank: 'Demo Bank', product: 'x-save', bankMode: '' }, over);
    const env = setup({ id: 'a_demo_ally_sav', state: st });
    try { const main = env.mount(); return { f: factsOf(main), sub: byCls(main, 'acct-hero-sub').textContent, det: detOf(main) }; } finally { env.done(); }
  };
  try {
    const a = view({});
    assert.equal(a.f.银行, 'Demo2026年2月3日正式宣布将换成 Next Bank, N.A.；还没生效，以正式通知为准', '宣布了换银行：影响怎么用，写在资料里');
    assert.ok(a.det.includes('公开产品：Made-up Savings（Demo）') && a.det.includes('现在提供账户的银行：Demo Bank, N.A.') && !a.det.some(x => x.startsWith('开户时记的')), a.det.join(' / '));
    assert.ok(a.sub.startsWith('Demo · '), '最上面也写品牌');
    assert.ok(view({ bankMode: 'custom' }).sub.startsWith('Demo Bank · '), '自定义：写自己写的');
    assert.equal(acc.bank, 'Demo Bank', '写的字一直留着');
  } finally { useDeposits([]); }
});

test('关户提醒的几种临界（今天是 2026-12-03）：自设已满、条款还没满 → 按条款的写哪天起可安全销户；自设今天满；条款今天满；只记了条款原话；缺开户日期写了条款月数；奖励待确认', () => {
  const state = demoState();
  const base = state.data.accounts.a_demo_bmo_mm;
  const put = (id, over) => { state.data.accounts[id] = { ...base, id, reminders: [], ...over, bonus: { ...base.bonus, ...over.bonus } }; };
  put('a_t_terms', { openDate: '2026-06-05', bonus: { paid: 'yes', holdMonths: 6 } });           // 自设 12月2日已满，条款 12月5日
  put('a_t_own0', { openDate: '2026-06-06', bonus: { paid: 'yes' } });                           // 自设今天满
  put('a_t_terms0', { openDate: '2026-06-03', bonus: { paid: 'yes', holdMonths: 6 } });          // 条款今天满
  put('a_t_note', { openDate: '2026-01-10', bonus: { paid: 'yes', holdNote: '编的：一年内关户扣回' } });
  put('a_t_noopen', { openDate: '', bonus: { paid: 'no', holdMonths: 6 } });
  put('a_t_unk', { openDate: '2026-01-10', bonus: { amount: 200, paid: '', got: '' } });
  const see = id => { const env = setup({ id, state }); try { const m = env.mount(); return [pillIn(m, '关户提醒')[0], closeLine(m, 'own'), closeLine(m, 'terms'), closeLine(m, 'note'), closeLine(m, 'bonus')]; } finally { env.done(); } };
  assert.deepEqual(see('a_t_terms'), ['2026年12月5日起可安全销户', '自设持有期 180 天：2026年12月2日已满', '条款要求的持有期2026年12月5日满（还有 2 天）', null, null], '自设满了、条款还没满：还在等');
  assert.deepEqual(see('a_t_own0').slice(0, 2), ['自设持有期已满', '自设持有期 180 天：今天满']);
  assert.deepEqual(see('a_t_terms0').slice(0, 3), ['已知的持有期都满了', '自设持有期 180 天：2026年11月30日已满', '条款要求的持有期今天满']);
  assert.deepEqual(see('a_t_note').slice(0, 4), ['自设持有期已满', '自设持有期 180 天：2026年7月9日已满', '条款的持有要求没写多久，算不出哪天', '条款写的持有要求：编的：一年内关户扣回'],
    '条款只记了原话：不说「都满了」，缺口照实写');
  assert.deepEqual(see('a_t_noopen').slice(0, 3), ['缺开户日期', '自设持有期 180 天：缺开户日期，算不出哪天', '条款要求持有 6 个月：缺开户日期，算不出哪天']);
  assert.equal(see('a_t_unk')[4], '开户奖励的进度待确认', '写了金额、没记进度：待确认，不说待到账');
});

test('开户奖励缺开户日期、明确选了未达标：说缺开户日期，状态写「未达标」，不说「等待入账」', () => {
  const state = demoState();
  state.data.accounts.a_t_unmet = { ...state.data.accounts.a_demo_bmo_mm, id: 'a_t_unmet', status: 'pending', openDate: '', reminders: [],
    bonus: { ...state.data.accounts.a_demo_bmo_mm.bonus, amount: 300, req: '编的要求', days: 90, months: null, by: '', paid: 'no', met: 'no', got: '' } };
  const env = setup({ id: 'a_t_unmet', state });
  try {
    const main = env.mount();
    assert.equal(byCls(secOf(main, 'acct-bonus'), 'acct-win').textContent, '缺开户日期：填了开户日期才能估达标截止');
    assert.equal(bonusOf(main).state[0], '未达标');
  } finally { env.done(); }
});

test('利率：跟随官网、自己记的不一样 → 另写一句你记的（对照不丢），官方那格不再写数、条件照写；没跟随、一样的 → 写「和官网一样」，不再写一遍数', () => {
  useSharedChecks({ 'deposit:x-flat': { ok: '2026-11-16', at: '2026-11-16', result: 'ok', open: [] } });
  useDeposits([{ id: 'x-flat', name: 'Flat Savings', brand: 'Demo Bank', bank: 'Demo Bank, N.A.', kind: 'savings', match: ['Demo Bank'], asOf: '2026-06',
    apy: { value: 3.8, seen: '2026-11-16', from: '2026-11-01', uniform: true, src: 'https://example.com/rates' } }]);
  const st = demoState();
  const acc = st.data.accounts.a_demo_ally_sav;
  const mount = (/** @type {any} */ over) => { Object.assign(acc, { bank: 'Demo Bank' }, over); const env = setup({ id: 'a_demo_ally_sav', state: st }); try { return factsOf(env.mount()); } finally { env.done(); } };
  try {
    const follow = mount({ product: 'x-flat', rateFollow: true, apy: 3.6, apyAt: '2026-11-27' });
    assert.equal(follow.账户利率, '3.80% APY跟随官方利率（2026年11月16日见于官网）你记的是 3.60% APY（2026年11月27日确认）');
    assert.equal(follow['官方参考 APY'], '官网写的生效日期：2026年11月1日', '跟随：官方那格不再写数，生效日期照留（来源在详情里）');
    const same = mount({ product: 'x-flat', rateFollow: false, apy: 3.8, apyAt: '2026-11-27' });
    assert.equal(same.账户利率, '3.80% APY2026年11月27日确认和官网一样（2026年11月16日见于官网）');
    assert.ok(!same['官方参考 APY'].includes('3.80%'), same['官方参考 APY']);
  } finally { useDeposits([]); useSharedChecks(); }
});

test('资料来源与核对详情：展开以后，同一栏重画（app 整页重画用的是同一个容器）还展开着；换了账户、新打开这一页（land）收起来', () => {
  useDeposits([{ id: 'x-flat', name: 'Flat Savings', brand: 'Demo Bank', bank: 'Demo Bank, N.A.', kind: 'savings', match: ['Demo Bank'], asOf: '2026-06',
    apy: { value: 3.8, seen: '2026-11-16', uniform: true, src: 'https://example.com/rates' } }]);
  const st = demoState();
  Object.assign(st.data.accounts.a_demo_ally_sav, { bank: 'Demo Bank', product: 'x-flat' });
  const env = setup({ id: 'a_demo_ally_sav', state: st });
  const isOpen = el => el.open === true || (el.open !== false && 'open' in el.attrs);
  /** 照 app 的重画：同一个容器清空、再画一遍 */
  const redraw = () => { env.main.replaceChildren(); env.ret = accountView.render(env.main, { name: 'account', id: 'a_demo_ally_sav', pane: 'main', selected: 'a_demo_ally_sav' }, env.ctx); };
  const det = () => byCls(env.main, 'acct-src-details');
  try {
    env.mount();
    assert.equal(isOpen(det()), false, '默认收着');
    det().open = true;
    det().fire('toggle');
    redraw();
    assert.equal(isOpen(det()), true, '重画以后还展开着');
    redraw();
    assert.equal(isOpen(det()), true);
    env.ret.land();
    assert.equal(isOpen(det()), false, '新打开这一页：收起来');
    redraw();
    assert.equal(isOpen(det()), false);
    // 同一个容器换成别的账户：不借上一个的
    det().open = true;
    det().fire('toggle');
    Object.assign(st.data.accounts.a_demo_chase_sav, { bank: 'Demo Bank', product: 'x-flat' });
    env.main.replaceChildren();
    accountView.render(env.main, { name: 'account', id: 'a_demo_chase_sav', pane: 'main', selected: 'a_demo_chase_sav' }, env.ctx);
    assert.equal(isOpen(det()), false);
  } finally { env.done(); useDeposits([]); }
});

test('连着 U.S. Bank Smartly Checking（真实资料，两档 APY）：官方参考 APY 写最低到最高、条件和分档合成一句，不当成统一利率；勾了跟随也跟随不了（分档），显示的是自己记的', () => {
  useDeposits(); useSharedChecks();
  const st = demoState();
  Object.assign(st.data.accounts.a_demo_ally_sav, { bank: 'U.S. Bank', kind: 'checking', product: 'usbank-smartly-checking', rateFollow: true });
  const env = setup({ id: 'a_demo_ally_sav', state: st });
  try {
    const f = factsOf(env.mount());
    // 真实资料：只查写法（核对会改数）——分档的写范围，不写成一个数；分档跟在条件后面一句说完
    assert.match(f['官方参考 APY'], /^[\d.]+%–[\d.]+% APY.*：\$[\d,]+–\$[\d,]+：[\d.]+%；\$[\d,]+ 以上：[\d.]+%$/);
    assert.match(f.账户利率, /^3\.60% APY.*跟随不了官方利率：官方利率分档，不知道这个账户在哪一档；显示的是你记的/);
    assert.equal(st.data.accounts.a_demo_ally_sav.apy, 3.6, '自己记的利率不改');
  } finally { env.done(); useDeposits([]); }
});

test('等待奖励入账、没写金额和要求（Notion 只有状态的那种）：照样有开户奖励这一节和分体按钮，能一路标到已到账、改成正常持有', async () => {
  const state = demoState();
  state.data.accounts.a_t_noamt = { ...state.data.accounts.a_demo_chase_chk, id: 'a_t_noamt', name: '编的账户', reminders: [], status: 'pending',
    bonus: { amount: null, req: '', months: null, days: null, basis: '', by: '', payBy: '', payDays: null, paid: '', got: '', ref: '', holdMonths: null, holdDays: null, holdNote: '', perks: [] } };
  const env = setup({ id: 'a_t_noamt', state });
  try {
    let main = env.mount();
    assert.equal(closeLine(main, 'bonus'), '开户奖励待到账');
    assert.deepEqual(bonusOf(main), { amount: null, req: null, state: ['等待入账', 'wait'], button: '标记为已达标' }, '关户提醒说待到账，这里就要有按钮');
    fid(main, 'acct-bonus-done').click();
    main = env.mount();
    assert.deepEqual(bonusOf(main).state, ['已达标，待到账', 'wait']);
    assert.equal(bonusOf(main).button, '标记为已到账');
    fid(main, 'acct-bonus-done').click();
    const a = env.state.data.accounts.a_t_noamt;
    assert.deepEqual([a.status, a.bonus.met, a.bonus.paid, a.bonus.got], ['open', 'yes', 'yes', DEMO_DAY]);
    // 又从下拉框改回「待确认」：自己明确选过进度，这一节还在（不然没写金额的这一节连同刚用的下拉框一起没了）
    main = env.mount();
    const menu = fid(main, 'acct-bonus-progress');
    menu.value = 'unknown';
    menu.fire('change');
    main = env.mount();
    assert.ok(bonusOf(main), '这一节还在');
    assert.equal(bonusOf(main).state[0], '待确认');
  } finally { env.done(); }
});

test('Notion 导入的账户：「Bonus Received」没勾、也没写奖励的，不说开户奖励（关户提醒、这一节都没有）；没勾、只写了要求的，关户提醒说待确认，这一节也说待确认、有按钮和改状态', () => {
  const state = demoState();
  const base = { ...state.data.accounts.a_demo_chase_chk, reminders: [], status: 'open' };
  state.data.accounts.a_t_nb = { ...base, id: 'a_t_nb', name: '编的账户 A', bonus: { amount: null, req: '', months: null, days: null, by: '', payBy: '', payDays: null, paid: 'no', got: '' } };
  state.data.accounts.a_t_rq = { ...base, id: 'a_t_rq', name: '编的账户 B', bonus: { amount: null, req: '开户后存满 $500', months: null, days: null, by: '', payBy: '', payDays: null, paid: 'no', got: '' } };
  let env = setup({ id: 'a_t_nb', state });
  try {
    const main = env.mount();
    assert.equal(closeLine(main, 'bonus'), null, '没有奖励记录：不说');
    assert.equal(bonusOf(main), null);
  } finally { env.done(); }
  env = setup({ id: 'a_t_rq', state });
  try {
    const main = env.mount();
    assert.equal(closeLine(main, 'bonus'), '开户奖励的进度待确认');
    const b = bonusOf(main);
    assert.deepEqual([b.state[0], b.button], ['待确认', '标记为已达标'], '说待确认的地方就有按钮');
    assert.ok(fid(secOf(main, 'acct-bonus'), 'acct-bonus-progress'), '也能直接改状态');
  } finally { env.done(); }
});

test('只写了附带的权益（没有奖励记录）：开户奖励这一节照样列出权益，但不写状态、没有进度按钮（关户提醒也不说），不猜成「等待入账」', () => {
  const state = demoState();
  const base = { ...state.data.accounts.a_demo_chase_chk, reminders: [], status: 'open' };
  state.data.accounts.a_t_pk = { ...base, id: 'a_t_pk', name: '编的账户 C', bonus: { amount: null, req: '', months: null, days: null, by: '', payBy: '', payDays: null, paid: '', got: '',
    perks: [{ name: '编的：免 ATM 费', months: 12, days: null }] } };
  const env = setup({ id: 'a_t_pk', state });
  try {
    const main = env.mount();
    const sec = secOf(main, 'acct-bonus');
    assert.ok(sec && sec.textContent.includes('编的：免 ATM 费'), '权益照样列出来');
    assert.ok(!byCls(sec, 'acct-bonus-state'), '不写状态');
    assert.ok(!byCls(sec, 'acct-bonus-acts'), '没有进度按钮');
    assert.ok(!sec.textContent.includes('等待入账'));
    assert.equal(closeLine(main, 'bonus'), null);
  } finally { env.done(); }
});

test('选单里的「无开户奖励」：先问（danger），确认了清空这份开户奖励，这一节留着写「无开户奖励」、能改回去，关户提醒那一句没了，等待奖励入账的改成正常持有，带撤销；不清就放回原来那一步', async () => {
  const state = demoState();
  const base = { ...state.data.accounts.a_demo_chase_chk, reminders: [] };
  state.data.accounts.a_t_nb = { ...base, id: 'a_t_nb', name: '编的账户 D', status: 'pending', bonus: { amount: null, req: '编的：只是导入时那一栏写了字', months: null, days: null, by: '', payBy: '', payDays: null, paid: 'no', got: '', promo: 'MADEUP' } };
  const env = setup({ id: 'a_t_nb', state });
  try {
    let main = env.mount();
    const sel = fid(secOf(main, 'acct-bonus'), 'acct-bonus-progress');
    env.answer = false;
    sel.value = 'none';
    await sel.fire('change');
    assert.equal(env.confirms.length, 1);
    assert.deepEqual([env.confirms[0].danger, env.confirms[0].title], [true, '确认这个账户没有开户奖励？']);
    assert.match(env.confirms[0].message, /状态「等待奖励入账」将改为「正常持有」/);
    assert.equal(sel.value, 'unknown', '不清：选单放回原来那一步');
    assert.equal(env.muts.length, 0);
    env.answer = true;
    sel.value = 'none';
    await sel.fire('change');
    assert.deepEqual(env.muts.at(-1), { undoLabel: '已标记为无开户奖励' });
    const a = env.state.data.accounts.a_t_nb;
    assert.deepEqual([a.status, a.bonus.none, a.bonus.req, a.bonus.promo, a.bonus.paid], ['open', true, '', undefined, '']);
    main = env.mount();
    const sec = secOf(main, 'acct-bonus');
    assert.ok(sec, '这一节留着');
    assert.equal(byCls(sec, 'group-h').textContent, '开户奖励');
    const st = byCls(sec, 'acct-bonus-state');
    assert.deepEqual([st.textContent, cls(st, 'none'), st.dataset.fid], ['无开户奖励', true, 'acct-bonus-state'], '照实写没有，不是待确认');
    assert.ok(!byCls(sec, 'acct-bonus-amt') && !byCls(sec, 'acct-promo') && !byCls(sec, 'req-block'), '清空的奖励不再列');
    assert.equal(fid(sec, 'acct-bonus-done'), null, '没有下一步');
    const whole = byCls(sec, 'split');
    assert.ok(cls(whole, 'whole'), '整块是下拉框');
    const sel2 = fid(whole, 'acct-bonus-progress');
    assert.deepEqual(sel2.children.filter(o => o.selected).map(o => o.attrs.value ?? o.value), ['none'], '选单里选中的是「无开户奖励」');
    assert.equal(closeLine(main, 'bonus'), null, '关户提醒不再说奖励');
    // 再选一次「无开户奖励」：已经是了，不再问、不改
    const n = env.muts.length;
    sel2.value = 'none';
    await sel2.fire('change');
    assert.deepEqual([env.confirms.length, env.muts.length], [2, n]);
    // 改回在追踪的一步：none 去掉，照普通的奖励显示
    sel2.value = 'unmet';
    await sel2.fire('change');
    const back = env.state.data.accounts.a_t_nb;
    assert.ok(!('none' in back.bonus) && back.bonus.met === 'no', '选了进度：在追踪这份奖励');
    main = env.mount();
    assert.equal(byCls(secOf(main, 'acct-bonus'), 'acct-bonus-state').textContent, '未达标');
    assert.ok(fid(main, 'acct-bonus-done'), '又有下一步');
  } finally { env.done(); }
});


test('详情使用所选地区的 APY 和来源；未选择时解释地区缺失，不显示其他地区利率', () => {
  const dep = { id: 'x-region', name: 'Demo Regional Savings', brand: 'Demo Bank', bank: 'Demo Bank, N.A.', kind: 'savings', match: ['Demo Bank'], apy: null, asOf: '2026-11',
    regions: [{ key: 'demo-region', label: L('Demo', '演示', '示範'), apy: { value: 0.4, seen: '2026-11-16', uniform: false, src: 'https://example.com/regional-rates' } }] };
  useDeposits([dep]);
  const env = setup({ id: 'a_demo_ally_sav' });
  try {
    Object.assign(env.state.data.accounts.a_demo_ally_sav, { product: dep.id, rateRegion: '' });
    let main = env.mount();
    assert.match(factsOf(main)['官方参考 APY'], /请选择账户适用的利率地区/);
    assert.doesNotMatch(main.textContent, /0.4%/);
    env.state.data.accounts.a_demo_ally_sav.rateRegion = 'demo-region';
    main = env.mount();
    assert.match(factsOf(main)['官方参考 APY'], /0\.40% APY/);
    assert.ok(all(main, e => e.tag === 'a').some(e => e.attrs.href === 'https://example.com/regional-rates'));
  } finally { env.done(); useDeposits([]); }
});

test('地区选了、资料里这个地区还没有数：写「待确认」，不再叫人去选；没选又没记利率：跟随不了的原因和「你也还没记」不打架', () => {
  const dep = { id: 'x-region-open', name: 'Demo Regional Checking', brand: 'Demo Bank', bank: 'Demo Bank, N.A.', kind: 'checking', match: ['Demo Bank'], apy: null, asOf: '2026-11',
    regions: [{ key: 'demo-region', label: L('Demo', '演示', '示範'), apy: null }] };
  useDeposits([dep]);
  useSharedChecks({ 'deposit:x-region-open': { ok: '', at: '2026-11-16', result: 'partial', open: [{ what: 'apy', why: 'unclear' }] } });
  const env = setup({ id: 'a_demo_ally_sav' });
  try {
    const a = env.state.data.accounts.a_demo_ally_sav;
    Object.assign(a, { product: dep.id, rateRegion: 'demo-region', rateFollow: true });
    let main = env.mount();
    assert.equal(factsOf(main)['官方参考 APY'], '待确认');
    assert.doesNotMatch(main.textContent, /请选择账户适用的利率地区/);
    Object.assign(a, { rateRegion: '', apy: null, apyAt: '' });
    main = env.mount();
    assert.match(factsOf(main)['官方参考 APY'], /请选择账户适用的利率地区/);
    assert.equal(factsOf(main)['账户利率'], '跟随不了官方利率：利率地区未选或没有资料；你也还没记这个账户的利率');
  } finally { env.done(); useDeposits([]); useSharedChecks(); }
});
