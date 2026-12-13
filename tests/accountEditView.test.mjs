// 添加 / 编辑账户（views/accountEdit.js + ui/editPage.js）在假 DOM 里，用真的 state.js（只用内存）和编的演示数据（tests/fixtures/demo.mjs）：
// 新建（焦点给账户名、空着保存报错、APY / 天数读成数）、改账户（回填、关户日期什么时候显示、安全关户算出来的那天）、检查错误、
// 草稿（接着改、放弃、保存后删掉）、离开前问、删除、别的设备改了 / 删了、地址里的账户不在。全是编的数据
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import * as editView from '../src/views/accountEdit.js';
import * as state from '../src/core/state.js';
import { deletedRecord } from '../src/core/store.js';
import { liveAccount } from '../src/core/accounts.js';
import { setLang, t } from '../src/i18n.js';
import { Element, all, find, installDom, fakeStorage } from './helpers/dom.mjs';
import { demoState, DEMO_DAY } from './fixtures/demo.mjs';
import { useDeposits, useSharedChecks } from '../src/core/catalog.js';

// 公开存款产品用编的（真实资料以后会改名单）
useDeposits([]);
after(() => { useDeposits(); useSharedChecks(); });

const settle = async (n = 5) => { for (let i = 0; i < n; i++) await new Promise(r => setTimeout(r, 0)); };
const cls = (el, c) => (el.className || el.attrs.class || '').split(' ').includes(c);
const byCls = (root, c) => find(root, el => cls(el, c));
const allCls = (root, c) => all(root, el => cls(el, c));
const btn = (root, label) => find(root, el => el.tag === 'button' && el.textContent === label);
const fid = (root, f) => root.querySelector(`[data-fid="${f}"]`);
const key = (el, k, extra = {}) => { for (const fn of el.events.keydown || []) fn({ key: k, target: el, preventDefault() {}, ...extra }); };
const type = async (el, text) => { el.focus(); el.value = text; await el.fire('input'); };
const pickDate = async (el, value) => { el.focus(); el.value = value; await el.fire('change'); };
const choose = async (el, value) => { el.value = value; await el.fire('change'); };
const errOf = (el) => { let row = el; while (row && !cls(row, 'f-row')) row = row.parent; const e = row && byCls(row, 'f-err'); return e && !e.hidden ? e.textContent : ''; };
const rowHidden = (el) => { for (let x = el; x; x = x.parent) if (x.hidden) return true; return false; };
/** 一格下面的说明（f-help，显示着的） */
const helps = (el) => { let row = el; while (row && !cls(row, 'f-row')) row = row.parent; return all(row, x => cls(x, 'f-help') && !x.hidden).map(x => x.textContent); };
const S = () => state.getState();
const DRAFT = editView.DRAFT_PREFIX;

test('要求能换行；Promo Code 保存回填；期限二选一，指定日期不再被隐藏的旧期限干扰', async () => {
  const env = setup();
  try {
    const id = 'a_demo_chase_chk';
    let main = env.mount({ id });
    const req = fid(main, 'ed-bonus-req');
    assert.equal(req.tagName, 'TEXTAREA');
    const text = '编的条件第一行，包含一段很长的要求。'.repeat(15) + '\n另须完成编的验证步骤。';
    await type(req, text);
    await type(fid(main, 'ed-bonus-promo'), 'DEMO-HARBOR-17');
    await type(fid(main, 'ed-bonus-n'), 'not a number');
    await choose(fid(main, 'ed-bonus-deadlineMode'), 'date');
    assert.equal(rowHidden(fid(main, 'ed-bonus-n')), true);
    assert.equal(rowHidden(fid(main, 'ed-bonus-by')), false);
    await pickDate(fid(main, 'ed-bonus-by'), '2034-07-23');
    fid(main, 'ed-save').click(); await settle();
    let a = S().data.accounts[id];
    assert.deepEqual([a.bonus.req, a.bonus.promo, a.bonus.by], [text, 'DEMO-HARBOR-17', '2034-07-23']);
    main = env.mount({ id });
    assert.equal(fid(main, 'ed-bonus-promo').value, 'DEMO-HARBOR-17');
    assert.equal(rowHidden(fid(main, 'ed-bonus-by')), false);
    await choose(fid(main, 'ed-bonus-deadlineMode'), 'window');
    await type(fid(main, 'ed-bonus-n'), '90');
    fid(main, 'ed-save').click(); await settle();
    a = S().data.accounts[id];
    assert.deepEqual([a.bonus.by, a.bonus.basis, a.bonus.days], ['', '', 90], '选择开户后期限会取消原来的指定日期');
  } finally { env.done(); }
});

test('改奖励进度时同时同步来的到账状态不能拼成矛盾组合；只改要求则保留另一台的新进度', async () => {
  const env = setup();
  try {
    const id = 'a_demo_chase_chk';
    let main = env.mount({ id });
    await choose(fid(main, 'ed-bonus-stage'), 'qualified');
    state.mutate(s => { Object.assign(s.data.accounts[id].bonus, { met: 'yes', paid: 'yes', got: '2034-06-09' }); });
    await settle();
    fid(main, 'ed-save').click(); await settle();
    let a = S().data.accounts[id];
    assert.deepEqual([a.bonus.met, a.bonus.paid, a.bonus.got], ['yes', 'no', '']);
    main = env.mount({ id });
    await type(fid(main, 'ed-bonus-req'), '另一条编的要求');
    state.mutate(s => { Object.assign(s.data.accounts[id].bonus, { met: 'yes', paid: 'yes', got: '2034-06-09' }); });
    await settle();
    fid(main, 'ed-save').click(); await settle();
    a = S().data.accounts[id];
    assert.deepEqual([a.bonus.req, a.bonus.met, a.bonus.paid, a.bonus.got], ['另一条编的要求', 'yes', 'yes', '2034-06-09']);
  } finally { env.done(); }
});

test('旧编辑草稿的到账选择、指定截止和长要求仍然能接着改、保存', async () => {
  const storage = fakeStorage(), env = setup({ storage });
  try {
    const id = 'a_demo_chase_chk';
    const base = editView.accountWorking(S().data.accounts[id]);
    delete base['bonus.progress']; delete base['bonus.deadlineMode'];
    const w = { ...base, 'bonus.paid': 'yes', 'bonus.got': '2034-05-12', 'bonus.by': '2034-04-30' };
    storage.setItem(DRAFT + id, JSON.stringify({ v: 1, base, w, at: 1 }));
    const main = env.mount({ id });
    assert.equal(rowHidden(fid(main, 'ed-bonus-by')), false);
    assert.equal(rowHidden(fid(main, 'ed-bonus-got')), false);
    fid(main, 'ed-save').click(); await settle();
    const a = S().data.accounts[id];
    assert.deepEqual([a.bonus.paid, a.bonus.got, a.bonus.by, a.bonus.payDays], ['yes', '2034-05-12', '2034-04-30', 60]);
  } finally { env.done(); }
});

/** 假 ctx（照 app.js）；数据变了在微任务里调页面的 onChange */
function setup({ lang = 'zh-Hans', storage = null } = {}) {
  const dom = installDom();
  setLang(lang);
  state.load({ storage: null });
  state.applyRemote(demoState());
  const env = { ...dom, toasts: [], navs: [], confirms: [], answer: true, handle: null, guard: null, onDiscard: null, storage: storage || fakeStorage() };
  const ctx = env.ctx = {
    t, lang: () => lang, layout: () => 'phone', today: () => DEMO_DAY,
    get state() { return S(); }, get local() { return state.getLocal(); },
    mutate: (fn, o) => state.mutate(fn, o),
    remove(c, id, o) { const prev = S().data[c][id]; if (!prev || prev.deleted) return null; state.mutate(s => { s.data[c][id] = deletedRecord(prev); }, o); env.removed = { c, id, ...o }; return prev; },
    toast: (msg, o = {}) => env.toasts.push({ msg, ...o }),
    confirm: async (o) => { env.confirms.push(o); return env.answer; },
    navigate: (p, o) => env.navs.push(o && o.replace ? 'replace:' + p : p), back: (p) => env.navs.push('back:' + p),
    guard: (fn, onDiscard) => { env.guard = fn; env.onDiscard = onDiscard; },
    sheet() { throw new Error('编辑账户不开面板'); },
  };
  const off = state.subscribe(() => queueMicrotask(() => { if (env.handle && env.handle.onChange) env.handle.onChange(); }));
  env.mount = (params) => {
    if (env.handle && env.handle.cleanup) env.handle.cleanup();
    env.main = new Element('section');
    const ret = editView.render(env.main, { name: 'accountEdit', query: {}, ...params }, ctx, { storage: env.storage });
    env.handle = ret && typeof ret === 'object' ? ret : null;
    return env.main;
  };
  env.done = () => { const h = env.handle; env.handle = null; if (h && h.cleanup) h.cleanup(); off(); dom.restore(); };
  return env;
}

test('新建账户：焦点给账户名；名字、银行都空着保存 → 标在账户名下面；APY 写 3.5%、天数空着（按 180）存成数；新写的奖励要选进度（不替人选）；存好换成那个账户的页面', async () => {
  const env = setup();
  try {
    const main = env.mount({ sub: 'new' });
    assert.equal(main.querySelector('h1').textContent, '添加账户');
    assert.equal(btn(main, '取消').attrs.class, 'back text');
    assert.equal(document.activeElement, fid(main, 'ed-name'), '新建：焦点给账户名');
    assert.equal(fid(main, 'ed-del'), null, '新建没有删除');
    assert.equal(fid(main, 'ed-status-open').attrs['aria-pressed'], 'true', '默认正常持有');
    assert.deepEqual(fid(main, 'ed-kind').children.map(o => o.textContent), ['支票账户', '储蓄账户', '定期存款', '货币市场账户', '证券账户', '其他']);
    assert.equal(fid(main, 'ed-kind').children[0].selected, true, '默认支票账户');
    assert.equal(fid(main, 'ed-safeDays').value, '180');
    assert.equal(env.guard(), false);
    fid(main, 'ed-save').click();
    await settle();
    assert.equal(errOf(fid(main, 'ed-name')), '账户名和银行至少写一个');
    assert.equal(document.activeElement, fid(main, 'ed-name'));
    await type(fid(main, 'ed-name'), 'High Yield Savings');
    await type(fid(main, 'ed-bank'), 'Marcus');
    await choose(fid(main, 'ed-kind'), 'savings');
    await type(fid(main, 'ed-apy'), '3.5% APY');
    await type(fid(main, 'ed-safeDays'), '');
    await pickDate(fid(main, 'ed-openDate'), '2026-11-01');
    assert.deepEqual(helps(fid(main, 'ed-safeDays'))[0], '按开户日期算：2027年4月30日满自设持有期。', '天数空着：按 180 天算出来的那天');
    await type(fid(main, 'ed-bonus-amount'), '$100');
    await type(fid(main, 'ed-bonus-req'), '存入 $10,000 保持 90 天');
    fid(main, 'ed-status-pending').click();
    // 新写的奖励：进度一开始什么都没选（不按状态猜），没选就不存
    const first = fid(main, 'ed-bonus-stage').children[0];
    assert.deepEqual([first.textContent, first.selected, first.disabled], ['选择当前进度', true, true]);
    fid(main, 'ed-save').click();
    await settle();
    assert.equal(errOf(fid(main, 'ed-bonus-stage')), '新填的奖励需要选择进度：未达标、已达标、已到账或待确认');
    assert.equal(Object.values(S().data.accounts).find(x => x.name === 'High Yield Savings'), undefined, '没选进度：不存');
    await choose(fid(main, 'ed-bonus-stage'), 'unmet');
    assert.ok(!fid(main, 'ed-bonus-stage').children.some(o => o.textContent === '选择当前进度'), '选过以后「选择当前进度」那一项拿掉');
    fid(main, 'ed-save').click();
    await settle();
    const a = Object.values(S().data.accounts).find(x => x.name === 'High Yield Savings');
    assert.deepEqual([a.bank, a.kind, a.status, a.apy, a.safeDays, a.openDate, a.bonus.amount, a.bonus.req, a.bonus.met, a.bonus.paid],
      ['Marcus', 'savings', 'pending', 3.5, 180, '2026-11-01', 100, '存入 $10,000 保持 90 天', 'no', 'no']);
    assert.equal(env.navs.at(-1), 'replace:/a/' + a.id);
    assert.equal(env.storage.getItem(DRAFT + 'new'), null);
  } finally { env.done(); }
});

test('改账户：字段回填；关户日期只在已关户或者写了时显示；安全关户的说明跟着天数变；等待奖励的到账日期勾了才显示', async () => {
  const env = setup();
  try {
    const id = 'a_demo_chase_chk';
    const main = env.mount({ id });
    assert.equal(main.querySelector('h1').textContent, '编辑账户');
    assert.deepEqual(['ed-name', 'ed-bank', 'ed-ending', 'ed-openDate', 'ed-safeDays', 'ed-bonus-amount', 'ed-bonus-req', 'ed-bonus-n', 'ed-bonus-by', 'ed-fee', 'ed-notes'].map(f => fid(main, f).value),
      ['Total Checking', 'Chase', '7731', '2026-10-02', '180', '300', '开户 90 天内有一笔 $500 以上的直存', '90', '', '每月 $15；有 $500 直存或者日均余额 $1,500 免', '直存设好了，等奖励。']);
    assert.equal(helps(fid(main, 'ed-bonus-n'))[0], '达标截止：2026年12月31日（按开户日期估算）');
    assert.equal(rowHidden(fid(main, 'ed-bonus-by')), true);
    assert.equal(fid(main, 'ed-bonus-payBy'), null);
    assert.equal(fid(main, 'ed-bonus-payDays'), null);
    assert.equal(fid(main, 'ed-bonus-stage').children.find(o => o.selected).value, 'unknown', '旧记录只知未到账，是否达标仍待确认');
    assert.deepEqual(fid(main, 'ed-bonus-unit').children.map(o => [o.attrs.value ?? o.value, !!o.selected]), [['days', true], ['months', false]], '期限的单位：天');
    assert.equal(fid(main, 'ed-status-pending').attrs['aria-pressed'], 'true');
    assert.equal(rowHidden(fid(main, 'ed-closeDate')), true);
    assert.equal(rowHidden(fid(main, 'ed-bonus-got')), true, '还没到账：不显示到账日期');
    assert.equal(helps(fid(main, 'ed-safeDays'))[0], '按开户日期算：2027年3月31日满自设持有期。');
    await type(fid(main, 'ed-safeDays'), '90');
    assert.equal(helps(fid(main, 'ed-safeDays'))[0], '按开户日期算：2026年12月31日满自设持有期。', '改了天数：跟着变');
    await choose(fid(main, 'ed-bonus-stage'), 'received');
    await settle();
    assert.equal(rowHidden(fid(main, 'ed-bonus-got')), false);
    await pickDate(fid(main, 'ed-bonus-got'), '2026-12-02');
    fid(main, 'ed-status-closed').click();
    assert.equal(rowHidden(fid(main, 'ed-closeDate')), false, '已关户：显示关户日期');
    await pickDate(fid(main, 'ed-closeDate'), '2026-12-03');
    fid(main, 'ed-save').click();
    await settle();
    const a = liveAccount(S(), id);
    assert.deepEqual([a.safeDays, a.bonus.paid, a.bonus.got, a.bonus.days, a.bonus.payDays, a.status, a.closeDate], [90, 'yes', '2026-12-02', 90, 60, 'closed', '2026-12-03']);
    assert.equal(a.notes, '直存设好了，等奖励。', '没动的照旧');
    assert.equal(env.navs.at(-1), 'back:/a/' + id, '改的回到上一页');
  } finally { env.done(); }
});

test('检查：关户早于开户、APY、天数、奖励金额、日期、提醒没写日期都标在那一格下面，焦点给第一个错的；有错不存', async () => {
  const env = setup();
  try {
    const id = 'a_demo_ally_sav';
    const main = env.mount({ id });
    const before = JSON.stringify(liveAccount(S(), id));
    fid(main, 'ed-status-closed').click();
    await pickDate(fid(main, 'ed-closeDate'), '2023-01-01');
    await type(fid(main, 'ed-safeDays'), '0');
    await type(fid(main, 'ed-apy'), '高');
    await type(fid(main, 'ed-bonus-amount'), '-5');
    await type(fid(main, 'rem-text-r_demo_rate'), '看一下利率有没有降（改）');
    await pickDate(fid(main, 'rem-date-r_demo_rate'), '');
    fid(main, 'ed-save').click();
    await settle();
    assert.equal(errOf(fid(main, 'ed-closeDate')), '不能早于开户日期');
    assert.equal(errOf(fid(main, 'ed-safeDays')), '天数写 1 到 3650 之间的整数');
    assert.equal(errOf(fid(main, 'ed-apy')), '利率写 0 到 100 之间的数，比如 3.5');
    assert.equal(errOf(fid(main, 'ed-bonus-amount')), '金额写数字，比如 6000');
    assert.equal(fid(main, 'rem-date-r_demo_rate').attrs['aria-invalid'], 'true');
    assert.equal(document.activeElement, fid(main, 'ed-closeDate'));
    assert.equal(JSON.stringify(liveAccount(S(), id)), before);
    assert.deepEqual(env.navs, []);
  } finally { env.done(); }
});

test('草稿、离开前问：随手另存，下次打开接着改（能放弃）；改了「取消」先问；保存后删掉', async () => {
  const storage = fakeStorage();
  const env = setup({ storage });
  try {
    const id = 'a_demo_bmo_mm', k = DRAFT + id;
    let main = env.mount({ id });
    await type(fid(main, 'ed-rateNote'), '前 3 个月 4.5%');
    env.handle.flush();
    assert.equal(JSON.parse(storage.getItem(k)).w.rateNote, '前 3 个月 4.5%');
    env.answer = false;
    btn(main, '取消').click();
    await settle();
    assert.deepEqual([env.confirms.at(-1).message, env.confirms.at(-1).danger], ['放弃没保存的修改？', true]);
    assert.deepEqual(env.navs, []);
    env.handle.cleanup(); env.handle = null;
    main = env.mount({ id });
    assert.equal(fid(main, 'ed-rateNote').value, '前 3 个月 4.5%');
    assert.ok(byCls(main, 'ed-draft'));
    assert.equal(env.guard(), true);
    env.answer = true;
    key(main, 's', { ctrlKey: true });
    await settle();
    assert.equal(liveAccount(S(), id).rateNote, '前 3 个月 4.5%');
    assert.equal(storage.getItem(k), null, '存好了：草稿删掉');
    // 新建的草稿：账户名打了一半
    main = env.mount({ sub: 'new' });
    await type(fid(main, 'ed-name'), '还没想好');
    env.handle.cleanup(); env.handle = null;
    main = env.mount({ sub: 'new' });
    assert.equal(fid(main, 'ed-name').value, '还没想好');
    assert.notEqual(document.activeElement, fid(main, 'ed-name'), '接着草稿改：不抢焦点');
    btn(main, '放弃修改').click();
    assert.equal(fid(main, 'ed-name').value, '');
    assert.equal(storage.getItem(DRAFT + 'new'), null);
  } finally { env.done(); }
});

test('删除这个账户：先问（danger）→ 回「银行账户」→ 软删除（能撤销）', async () => {
  const env = setup();
  try {
    const id = 'a_demo_fidelity';
    const main = env.mount({ id });
    fid(main, 'ed-del').click();
    await settle();
    assert.deepEqual([env.confirms.at(-1).title, env.confirms.at(-1).danger, env.confirms.at(-1).confirmLabel], ['删除「Cash Management」？', true, '删除']);
    assert.equal(liveAccount(S(), id), null);
    assert.equal(S().data.accounts[id].deleted, true);
    assert.equal(env.navs.at(-1), 'replace:/accounts');
    assert.deepEqual([env.removed.c, env.removed.undoLabel], ['accounts', '已删除「Cash Management」']);
  } finally { env.done(); }
});

test('别的设备：改了没改过的表单 → 换成新的；删了 → 回「银行账户」；地址里的账户不在 → 回「银行账户」', async () => {
  const env = setup();
  try {
    const id = 'a_demo_cap1_cd';
    env.mount({ id });
    const s = structuredClone(S());
    s.data.accounts[id] = { ...s.data.accounts[id], apy: 4.25, updatedAt: s.data.accounts[id].updatedAt + 1000 };
    state.applyRemote(s);
    await settle();
    assert.equal(fid(env.main, 'ed-apy').value, '4.25');
    state.mutate(x => { x.data.accounts[id] = deletedRecord(x.data.accounts[id]); });
    await settle();
    assert.deepEqual([env.navs.at(-1), env.toasts.at(-1).msg], ['replace:/accounts', '这个账户不在了']);
    env.mount({ id: 'a_nope' });
    await settle();
    assert.deepEqual([env.navs.at(-1), env.toasts.at(-1).msg], ['replace:/accounts', '这个账户不在了']);
  } finally { env.done(); }
});

test('英文、繁体：标题、状态、类型的说法（繁体照台湾：銷戶、帳戶）', async () => {
  let env = setup({ lang: 'en' });
  try {
    const main = env.mount({ id: 'a_demo_wf_chk' });
    assert.equal(main.querySelector('h1').textContent, 'Edit account');
    assert.deepEqual(['ed-status-open', 'ed-status-pending', 'ed-status-closed'].map(f => fid(main, f).textContent), ['Open', 'Bonus pending', 'Closed']);
    assert.equal(rowHidden(fid(main, 'ed-closeDate')), false, '已关户：显示关户日期');
    assert.equal(fid(main, 'ed-closeDate').value, '2024-08-15');
  } finally { env.done(); }
  env = setup({ lang: 'zh-Hant-TW' });
  try {
    const main = env.mount({ sub: 'new' });
    assert.equal(main.querySelector('h1').textContent, '新增帳戶');
    assert.equal(fid(main, 'ed-status-closed').textContent, '已銷戶');
    assert.equal(btn(main, '儲存').tag, 'button');
  } finally { env.done(); }
});

test('工作副本：accountWorking / accountInput', () => {
  const env = setup();
  try {
    const w = editView.accountWorking(S().data.accounts.a_demo_chase_sav);
    assert.deepEqual([w.apy, w.safeDays, w['bonus.amount'], w['bonus.payBy'], w['bonus.paid'], w.kind], ['0.01', '180', '200', '2026-11-17', 'no', 'savings']);
    const input = editView.accountInput({ ...w, openDate: ' 2026-10-02 ' });
    assert.deepEqual([input.openDate, input.bonus.amount, input.bonus.payBy, input.bonus.paid, input.apy], ['2026-10-02', '200', '2026-11-17', 'no', '0.01']);
    // 期限：一个数 + 单位，天数照天数
    const d = editView.accountInput({ ...w, 'bonus.n': '90', 'bonus.unit': 'days' });
    assert.deepEqual([d.bonus.days, d.bonus.months], ['90', '']);
    const m = editView.accountInput({ ...w, 'bonus.n': '3', 'bonus.unit': 'months' });
    assert.deepEqual([m.bonus.days, m.bonus.months], ['', '3']);
  } finally { env.done(); }
});

test('开户奖励的「要求」：以前导入的带「要求：」只显示后面那句；没有「条件原文」那一格', () => {
  const env = setup();
  try {
    state.mutate(s => { Object.assign(s.data.accounts.a_demo_chase_chk.bonus, { req: '要求: 开户 90 天内有一笔 $500 以上的直存', terms: '$300 (要求: 开户 90 天内有一笔 $500 以上的直存)' }); });
    const main = env.mount({ id: 'a_demo_chase_chk' });
    assert.equal(fid(main, 'ed-bonus-req').value, '开户 90 天内有一笔 $500 以上的直存');
    assert.equal(fid(main, 'ed-bonus-terms'), null);
    assert.ok(!main.textContent.includes('(要求:'));
    assert.equal(byCls(main, 'ed-legacy'), undefined);
  } finally { env.done(); }
});

test('利率：这个账户的 APY 和哪天确认的、官网公开利率和哪天看到的分开填，说明写在下面；存了公开利率不改账户的', async () => {
  const env = setup();
  try {
    const id = 'a_demo_ally_sav';
    const main = env.mount({ id });
    assert.deepEqual(['ed-apy', 'ed-apyAt', 'ed-pubApy', 'ed-pubApyAt'].map(f => fid(main, f).value), ['3.6', '2026-11-27', '3.5', '2026-12-01']);
    assert.deepEqual(allCls(main, 'ed-pair-help').map(p => p.textContent), [
      '这个账户当前的实际利率（以账户或对账单上的为准）。',
      '银行官网当前公布的利率，可能针对新开户、促销或某个余额档位，不一定适用于这个账户。仅供对照，不会改动上面的利率。']);
    await type(fid(main, 'ed-pubApy'), '3.25%');
    await pickDate(fid(main, 'ed-pubApyAt'), '2026-12-03');
    fid(main, 'ed-save').click();
    await settle();
    const a = S().data.accounts[id];
    assert.deepEqual([a.apy, a.apyAt, a.pubApy, a.pubApyAt], [3.6, '2026-11-27', 3.25, '2026-12-03']);
  } finally { env.done(); }
});

test('开户奖励：条款的持有要求（和上面的安全关户天数分开）、依据、附带的权益；?focus=notes 焦点给「策略与笔记」', async () => {
  const env = setup();
  try {
    const id = 'a_demo_chase_chk';
    let main = env.mount({ id, query: { focus: 'notes' } });
    assert.equal(document.activeElement, fid(main, 'ed-notes'));
    assert.deepEqual(['ed-bonus-holdN', 'ed-bonus-holdNote', 'ed-bonus-ref'].map(f => fid(main, f).value), ['6', '开户 6 个月内关户，奖励会被扣回', '开户时的条款（存在自己的文件夹里）']);
    assert.equal(fid(main, 'ed-safeDays').value, '180', '安全关户天数另外一格');
    await type(fid(main, 'ed-bonus-holdN'), '200');
    const unit = fid(main, 'ed-bonus-holdUnit');
    unit.value = 'days';
    await unit.fire('change');
    await fid(main, 'ed-bonus-perk-add').click();
    const row = main.querySelectorAll('.perk-row').at(-1);
    await type(fid(row, 'perk-name-' + row.dataset.key), '编的限期返现');
    await pickDate(fid(row, 'perk-until-' + row.dataset.key), '2027-03-31');
    fid(main, 'ed-save').click();
    await settle();
    const a = S().data.accounts[id];
    assert.deepEqual([a.safeDays, a.bonus.holdMonths, a.bonus.holdDays, a.bonus.perks.map(p => [p.name, p.until])], [180, null, 200, [['编的限期返现', '2027-03-31']]]);
    main = env.mount({ id, query: { focus: 'req' } });
    assert.equal(document.activeElement, fid(main, 'ed-bonus-req'));
  } finally { env.done(); }
});

test('以前导入的账户：条件原文里有、「要求」里没有的，「要求」下面说一句；「加进要求」加在后面（写过的不盖掉）', async () => {
  const env = setup();
  try {
    state.mutate(s => { Object.assign(s.data.accounts.a_demo_chase_chk.bonus, { req: '开户 90 天内有一笔 $500 以上的直存', terms: '$300 开户 90 天内有一笔 $500 以上的直存，另外开一张编的借记卡' }); });
    const main = env.mount({ id: 'a_demo_chase_chk' });
    assert.equal(byCls(byCls(main, 'ed-legacy'), 'ed-legacy-q').textContent, '开户 90 天内有一笔 $500 以上的直存，另外开一张编的借记卡');
    await fid(main, 'ed-legacy-add').click();
    assert.equal(fid(main, 'ed-bonus-req').value, '开户 90 天内有一笔 $500 以上的直存 · 开户 90 天内有一笔 $500 以上的直存，另外开一张编的借记卡');
    await type(fid(main, 'ed-bonus-req'), '开户 90 天内有一笔 $500 以上的直存，另外开一张编的借记卡');
    fid(main, 'ed-save').click();
    await settle();
    const a = S().data.accounts.a_demo_chase_chk;
    assert.deepEqual([a.bonus.req, a.hintsOff], ['开户 90 天内有一笔 $500 以上的直存，另外开一张编的借记卡', ['req']]);
  } finally { env.done(); }
});

test('对应的公开产品：自己选（按银行名找到的候选排在前面、标「可能是」，不自动连）；「跟随官方利率」只有资料能可靠对应时才能勾，下面说为什么；存了以后自己记的利率不变', async () => {
  useSharedChecks({ 'deposit:x-flat': { ok: '2026-11-16', at: '2026-11-16', result: 'ok', open: [] } });
  const D = (/** @type {any} */ over) => ({ id: 'x-save', name: 'Made-up Savings', brand: 'Demo Bank', bank: 'Demo Bank, N.A.', kind: 'savings', match: ['Demo Bank'], apy: null, asOf: '2026-06', ...over });
  useDeposits([D({ id: 'x-other', name: 'Other Savings', brand: 'Other', bank: 'Other Bank', match: ['Other'] }), D(),
    D({ id: 'x-flat', name: 'Flat Savings', apy: { value: 3.8, seen: '2026-11-16', uniform: true, src: 'https://example.com/rates' } })]);
  const env = setup();
  try {
    const id = 'a_demo_ally_sav';
    state.mutate(s => { s.data.accounts[id].bank = 'Demo Bank'; });
    const main = env.mount({ id });
    const sel = fid(main, 'ed-product');
    assert.deepEqual(sel.children.map(o => [o.attrs.value ?? o.value, o.textContent]), [
      ['', '不选'],
      ['x-flat', 'Flat Savings (Demo Bank) · Demo Bank, N.A.（可能是）'], ['x-save', 'Made-up Savings (Demo Bank) · Demo Bank, N.A.（可能是）'],
      ['x-other', 'Other Savings (Other) · Other Bank']]);
    assert.deepEqual(sel.children.filter(o => o.selected).map(o => o.value), [''], '不自动连：候选只排在前面，选中的是「不选」');
    const box = fid(main, 'ed-rateFollow');
    const help = () => byCls(box.parent.parent, 'ed-live').textContent;
    assert.equal(box.disabled, true);
    assert.equal(help(), '目前无法跟随：没选公开产品。');
    await choose(sel, 'x-save');
    assert.deepEqual([box.disabled, help()], [true, '目前无法跟随：官方利率还没核对。']);
    await choose(sel, 'x-flat');
    assert.deepEqual([box.disabled, help()], [false, '账户页的利率显示为官方参考 APY；上面自己记的利率仍保留，无法跟随时使用。']);
    assert.deepEqual([!!box.checked, fid(main, 'ed-apy').value], [false, '3.6'], '选了能跟随的产品：不自动勾跟随，也不改自己记的利率');
    box.checked = true; await box.fire('change');
    fid(main, 'ed-save').click();
    await settle();
    const a = S().data.accounts[id];
    assert.deepEqual([a.product, a.rateFollow, a.apy], ['x-flat', true, 3.6], '跟随不写进自己记的利率');
    // 重新打开编辑页：选的产品、跟随都还在
    const again = env.mount({ id });
    assert.deepEqual(fid(again, 'ed-product').children.filter(o => o.selected).map(o => o.value), ['x-flat']);
    assert.equal(fid(again, 'ed-rateFollow').checked, true);
  } finally { env.done(); useDeposits([]); useSharedChecks(); }
});

test('什么都没改就保存：账户不盖新时间（以前没记「是否达标」、Promo Code 的不凭空写一个空值进去），另一台设备同时改的不会因此被盖掉；写过的清空照样能存', async () => {
  const env = setup();
  try {
    const id = 'a_demo_ally_sav';
    state.mutate(s => { delete s.data.accounts[id].bonus.met; });
    const before = JSON.parse(JSON.stringify(S().data.accounts[id]));
    const main = env.mount({ id });
    fid(main, 'ed-save').click();
    await settle();
    const after = S().data.accounts[id];
    assert.equal(after.updatedAt, before.updatedAt, '内容没变：不盖新时间');
    assert.deepEqual(['met' in after.bonus, 'promo' in after.bonus], [false, false], '原来没有的不凭空写空值');
  } finally { env.done(); }
  // 写过的 Promo Code 清空了照样存成空的（不是留着旧的）
  const env2 = setup();
  try {
    const id = 'a_demo_ally_sav';
    state.mutate(s => { s.data.accounts[id].bonus.promo = 'SYNTH-OLD'; });
    const main = env2.mount({ id });
    await type(fid(main, 'ed-bonus-promo'), '');
    fid(main, 'ed-save').click();
    await settle();
    assert.equal(S().data.accounts[id].bonus.promo, '');
  } finally { env2.done(); }
});

test('选了能跟随的公开产品、不勾跟随就保存：跟随还是关着，自己记的利率不变', async () => {
  useSharedChecks({ 'deposit:x-flat': { ok: '2026-11-16', at: '2026-11-16', result: 'ok', open: [] } });
  useDeposits([{ id: 'x-flat', name: 'Flat Savings', brand: 'Demo Bank', bank: 'Demo Bank, N.A.', kind: 'savings', match: ['Demo Bank'], asOf: '2026-06',
    apy: { value: 3.8, seen: '2026-11-16', uniform: true, src: 'https://example.com/rates' } }]);
  const env = setup();
  try {
    const id = 'a_demo_ally_sav';
    const main = env.mount({ id });
    await choose(fid(main, 'ed-product'), 'x-flat');
    fid(main, 'ed-save').click();
    await settle();
    const a = S().data.accounts[id];
    assert.deepEqual([a.product, a.rateFollow, a.apy], ['x-flat', false, 3.6]);
  } finally { env.done(); useDeposits([]); useSharedChecks(); }
});

test('开户奖励的进度：已有账户新写金额要选进度；只写要求、没写金额的新账户不要求选；以前只写了要求的记录照原来的进度（不当成新奖励）；选「已到账」不默认今天', async () => {
  const env = setup();
  try {
    // 已有、没有奖励的账户：补上金额不选进度 → 报错、不存
    const id = 'a_demo_fidelity';
    const before = S().data.accounts[id].updatedAt;
    let main = env.mount({ id });
    assert.equal(fid(main, 'ed-bonus-stage').children[0].textContent, '选择当前进度');
    await type(fid(main, 'ed-bonus-amount'), '$150');
    fid(main, 'ed-save').click();
    await settle();
    assert.equal(errOf(fid(main, 'ed-bonus-stage')), '新填的奖励需要选择进度：未达标、已达标、已到账或待确认');
    assert.equal(S().data.accounts[id].updatedAt, before, '没存');
    // 选「已到账」：到账日期那一格露出来，空着（不默认今天），空着也能存
    await choose(fid(main, 'ed-bonus-stage'), 'received');
    assert.deepEqual([rowHidden(fid(main, 'ed-bonus-got')), fid(main, 'ed-bonus-got').value], [false, '']);
    fid(main, 'ed-save').click();
    await settle();
    assert.deepEqual([S().data.accounts[id].bonus.paid, S().data.accounts[id].bonus.got], ['yes', '']);
  } finally { env.done(); }
  const env2 = setup();
  try {
    // 以前只写了要求、记了还没到账（Notion 搬来的积分奖励这种）：照原来的进度，补金额不要求重选
    const id = 'a_demo_fidelity';
    state.mutate(s => { s.data.accounts[id].bonus = { ...s.data.accounts[id].bonus, req: '编的 50,000 points', paid: 'no' }; });
    const main = env2.mount({ id });
    assert.equal(fid(main, 'ed-bonus-stage').children.find(o => o.selected).textContent, '待确认', '只记了还没到账、没记达标没有：待确认，不是「选择当前进度」');
    await type(fid(main, 'ed-bonus-amount'), '$150');
    fid(main, 'ed-save').click();
    await settle();
    assert.equal(S().data.accounts[id].bonus.amount, 150);
  } finally { env2.done(); }
  const env3 = setup();
  try {
    // 新建账户：只写要求、没写金额，不选进度也能存；开户日期框是空的
    const main = env3.mount({ sub: 'new' });
    assert.equal(fid(main, 'ed-openDate').value, '', '开户日期不默认今天');
    await type(fid(main, 'ed-name'), '编的新账户');
    await type(fid(main, 'ed-bonus-req'), '编的要求');
    fid(main, 'ed-save').click();
    await settle();
    assert.ok(Object.values(S().data.accounts).some(x => x.name === '编的新账户'));
  } finally { env3.done(); }
});

test('新建账户：常用的在前、「更多设置」收着（收着的值照样存）；银行名一写，公开产品的候选马上排到前面（不自动连）；没写开户奖励时奖励只露出金额和要求', async () => {
  const D = (/** @type {any} */ over) => ({ id: 'x-save', name: 'Made-up Savings', brand: 'Demo Bank', bank: 'Demo Bank, N.A.', kind: 'savings', match: ['Demo Bank'], apy: null, asOf: '2026-06', ...over });
  useDeposits([D({ id: 'x-other', name: 'Other Savings', brand: 'Other', bank: 'Other Bank', match: ['Other'] }), D()]);
  const env = setup();
  const isOpen = el => el.open === true || (el.open !== false && 'open' in el.attrs);
  try {
    const main = env.mount({ sub: 'new' });
    const more = byCls(main, 'ed-more-box');
    assert.equal(isOpen(more), false, '新建：收着');
    assert.ok(find(more, el => el === fid(main, 'ed-safeDays')), '自设持有期的天数在「更多设置」里（默认 180）');
    const sel = fid(main, 'ed-product');
    const opts = () => sel.children.map(o => o.textContent);
    assert.deepEqual(opts(), ['不选', 'Made-up Savings (Demo Bank) · Demo Bank, N.A.', 'Other Savings (Other) · Other Bank'], '还没写银行：没有候选');
    await type(fid(main, 'ed-bank'), 'Demo Bank');
    assert.deepEqual(opts(), ['不选', 'Made-up Savings (Demo Bank) · Demo Bank, N.A.（可能是）', 'Other Savings (Other) · Other Bank'], '一写银行名：候选排到前面');
    assert.deepEqual(sel.children.filter(o => o.selected).map(o => o.value ?? o.attrs.value), [''], '不自动连');
    // 开户奖励：没写时只露出金额和要求，别的几格收着；写了金额就露出来
    assert.deepEqual([rowHidden(fid(main, 'ed-bonus-amount')), rowHidden(fid(main, 'ed-bonus-req')), rowHidden(fid(main, 'ed-bonus-promo')), rowHidden(fid(main, 'ed-bonus-stage'))],
      [false, false, true, true]);
    await type(fid(main, 'ed-bonus-req'), '存入 $5,000 保持 60 天');
    assert.equal(rowHidden(fid(main, 'ed-bonus-promo')), false, '写了要求：别的几格露出来');
    await type(fid(main, 'ed-name'), 'Demo Savings');
    await type(fid(main, 'ed-safeDays'), '200');               // 收着的格子里改的值
    fid(main, 'ed-save').click();
    await settle();
    const a = Object.values(S().data.accounts).find(x => x.name === 'Demo Savings');
    assert.deepEqual([a.bank, a.product, a.safeDays], ['Demo Bank', '', 200]);
  } finally { env.done(); useDeposits([]); }
  // 已有的账户：没有奖励的，奖励只露出金额和要求；以前写过「更多设置」里的值（官网公开利率、利率补充）就展开
  for (const [id, bonusOpen, moreOpen] of [['a_demo_ally_sav', false, true], ['a_demo_chase_chk', true, false], ['a_demo_fidelity', false, true]]) {
    const e = setup();
    try {
      const m = e.mount({ id });
      assert.deepEqual([!rowHidden(fid(m, 'ed-bonus-promo')), isOpen(byCls(m, 'ed-more-box'))], [bonusOpen, moreOpen], id);
    } finally { e.done(); }
  }
});

test('接着草稿改（账户）：草稿里改过「更多设置」里的自设持有期就展开，值是草稿里的', async () => {
  const isOpen = el => el.open === true || (el.open !== false && 'open' in el.attrs);
  const storage = fakeStorage();
  const env = setup({ storage });
  try {
    let main = env.mount({ id: 'a_demo_chase_chk' });
    assert.equal(isOpen(byCls(main, 'ed-more-box')), false);
    await type(fid(main, 'ed-safeDays'), '200');
    env.handle.flush();
    main = env.mount({ id: 'a_demo_chase_chk' });
    assert.deepEqual([isOpen(byCls(main, 'ed-more-box')), fid(main, 'ed-safeDays').value], [true, '200']);
    assert.equal(S().data.accounts.a_demo_chase_chk.safeDays, 180, '没存');
  } finally { env.done(); }
});


test('地区选择随公开产品显示；不自动选地区，保存回填且不改变个人利率', async () => {
  const dep = { id: 'x-region', name: 'Demo Regional Savings', brand: 'Demo Bank', bank: 'Demo Bank, N.A.', kind: 'savings', match: ['Demo Bank'], apy: null, asOf: '2026-11',
    regions: [{ key: 'region-demo', label: { en: 'Demo region', 'zh-Hans': '演示地区', 'zh-Hant-TW': '示範地區' },
      apy: { value: 0.4, seen: '2026-11-16', uniform: false, src: 'https://example.com/rates' } }] };
  useDeposits([dep]);
  const env = setup();
  try {
    const id = 'a_demo_ally_sav';
    let main = env.mount({ id });
    const region = fid(main, 'ed-rateRegion');
    assert.equal(rowHidden(region), true);
    await choose(fid(main, 'ed-product'), dep.id);
    assert.equal(rowHidden(region), false);
    assert.deepEqual(region.children.filter(o => o.selected).map(o => o.value), ['']);
    await choose(region, 'region-demo');
    fid(main, 'ed-save').click(); await settle();
    assert.deepEqual([S().data.accounts[id].product, S().data.accounts[id].rateRegion, S().data.accounts[id].apy], ['x-region', 'region-demo', 3.6]);
    main = env.mount({ id });
    assert.deepEqual(fid(main, 'ed-rateRegion').children.filter(o => o.selected).map(o => o.value), ['region-demo']);
  } finally { env.done(); useDeposits([]); }
});
