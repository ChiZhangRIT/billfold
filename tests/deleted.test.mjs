// 最近删除：core/deleted.js（列哪些、能不能恢复）和页面 views/deleted.js（假 DOM + 真的 state.js，只用内存）。全是编的数据
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as state from '../src/core/state.js';
import { normalizeRecord, deletedRecord, restoredRecord, live } from '../src/core/store.js';
import { useCatalog } from '../src/core/catalog.js';
import { backupCounts } from '../src/core/backup.js';
import { recentlyDeleted, deletedCount, restoreBlock, usageWithCard, DELETED_KINDS } from '../src/core/deleted.js';
import { render } from '../src/views/deleted.js';
import { setLang, t } from '../src/i18n.js';
import { Element, all, find, installDom } from './helpers/dom.mjs';

const S = () => state.getState();
const cls = (el, c) => (el.className || el.attrs.class || '').split(' ').includes(c);
const allCls = (root, c) => all(root, el => cls(el, c));
// 编的一张资料库的卡：只为了「名字空着时用资料库的名字」
const FAKE = { id: 'test-travel', issuer: 'testbank', name: 'Testbank Travel Card', short: 'Travel', network: 'visa', kind: 'personal', fee: 95, program: 'cash',
  face: ['#334455', '#556677'], earn: [], benefits: [], perks: [], sources: [], verified: '', asOf: '2026-06-01' };

/** 编出来的一份：三张卡删了两张（一张名字空着、连着资料库；一张什么都没写），两个账户删了一个；卡上记了几笔福利 */
function seed(base = 1_764_000_000_000) {
  state.load({ storage: null });
  const card = (id, f = {}) => normalizeRecord('cards', { id, name: '', status: 'active', openDate: '2025-04-21', updatedAt: base, ...f });
  const account = (id, f = {}) => normalizeRecord('accounts', { id, name: '', bank: '', openDate: '2026-06-01', updatedAt: base, ...f });
  const use = (id, f = {}) => normalizeRecord('usage', { id, card: 'c_prod', benefit: 'flight', date: '2026-12-03', amount: 50, updatedAt: base, ...f });
  state.mutate(s => {
    s.data.cards.c_keep = card('c_keep', { name: '留着的卡', ending: '0001' });
    s.data.cards.c_prod = card('c_prod', { product: 'test-travel', ending: '1357' });
    s.data.cards.c_blank = card('c_blank', { ending: 'AU-7' });
    s.data.accounts.a_keep = account('a_keep', { name: '留着的账户', bank: '测试银行' });
    s.data.accounts.a_save = account('a_save', { name: '测试储蓄', bank: '测试银行', ending: '2468' });
    s.data.usage.u_1 = use('u_1'); s.data.usage.u_2 = use('u_2', { date: '2026-11-15', amount: 20 });
    s.data.usage.u_removed = deletedRecord(use('u_removed'), base + 500);       // 这一笔是自己删掉的：不跟着卡回来
    s.data.usage.u_keep = use('u_keep', { card: 'c_keep' });
  });
  state.mutate(s => {
    s.data.cards.c_prod = deletedRecord(s.data.cards.c_prod, base + 1000);
    s.data.cards.c_blank = deletedRecord(s.data.cards.c_blank, base + 3000);
    s.data.accounts.a_save = deletedRecord(s.data.accounts.a_save, base + 2000);
  });
}

test('列出来的：删掉的卡、账户，各自新删的在前；数一共几项；卡上记过的福利（没删除的）有几笔会一起回来', () => {
  seed();
  assert.deepEqual(DELETED_KINDS, ['cards', 'accounts']);
  const d = recentlyDeleted(S());
  assert.deepEqual(Object.keys(d), ['cards', 'accounts']);
  assert.deepEqual(d.cards.map(c => c.id), ['c_blank', 'c_prod'], '新删的在前');
  assert.deepEqual(d.accounts.map(a => a.id), ['a_save']);
  assert.equal(deletedCount(S()), 3);
  assert.equal(usageWithCard(S(), 'c_prod'), 2, '自己删掉的那一笔不算');
  assert.equal(usageWithCard(S(), 'c_blank'), 0);
  assert.equal(recentlyDeleted({ data: {} }).cards.length, 0, '没有集合也不出错');
});

test('删掉的卡上的福利记录不跟着删，只是藏起来（备份里不算看得见的）；恢复卡以后原样一起回来', () => {
  seed();
  assert.equal(live(S(), 'usage').length, 3, '福利记录本身没删');
  assert.deepEqual(backupCounts(S()), { cards: 1, accounts: 1, usage: 1 }, '只算没删除的卡上的');
  assert.equal(restoreBlock(S(), 'cards', 'c_prod'), null);
  state.mutate(s => { s.data.cards.c_prod = restoredRecord(s.data.cards.c_prod); });
  assert.deepEqual(backupCounts(S()), { cards: 2, accounts: 1, usage: 3 });
  assert.deepEqual(Object.values(S().data.usage).filter(u => u.card === 'c_prod' && !u.deleted).map(u => u.amount).sort(), [20, 50]);
});

test('能不能恢复：最近删除里的卡、账户都能（同名也行，钱夹的卡和账户可以同名）；没删的、没有的、别的集合 → gone', () => {
  seed();
  state.mutate(s => { s.data.accounts.a_twin = normalizeRecord('accounts', { id: 'a_twin', name: '测试储蓄', bank: '测试银行', ending: '2468', updatedAt: 1 }); });
  assert.equal(restoreBlock(S(), 'accounts', 'a_save'), null, '有一个一模一样的也能恢复');
  assert.equal(restoreBlock(S(), 'cards', 'c_keep'), 'gone', '没删的');
  assert.equal(restoreBlock(S(), 'cards', 'c_nope'), 'gone');
  assert.equal(restoreBlock(S(), 'usage', 'u_removed'), 'gone', '记的一笔福利不在这里恢复（只能当时撤销）');
  assert.equal(restoreBlock(S(), 'toString', 'x'), 'gone');
  assert.equal(restoreBlock(null, 'cards', 'c_prod'), 'gone');
});

// ---------- 页面 ----------
function page({ lang = 'zh-Hans', seedFn = seed } = {}) {
  const dom = installDom();
  setLang(lang);
  useCatalog([FAKE]);
  seedFn();
  const env = { ...dom, toasts: [], navs: [], restores: [] };
  const main = env.main = new Element('section');
  const ctx = env.ctx = {
    t, lang: () => lang, get state() { return S(); }, get local() { return state.getLocal(); },
    toast: (msg, o = {}) => env.toasts.push({ msg, ...o }), back: (p) => env.navs.push('back:' + p),
    restore(c, id) { env.restores.push([c, id]); const r = restoredRecord(S().data[c][id]); state.mutate(s => { s.data[c][id] = r; }); env.toasts.push({ msg: t('common.restored') }); return r; },
  };
  // 和 app.js 一样：页面没有 onChange，数据变了整页重画（焦点按 data-fid 放回）
  const off = state.subscribe(() => queueMicrotask(() => {
    const fid = dom.doc.activeElement && dom.doc.activeElement.dataset ? dom.doc.activeElement.dataset.fid : null;
    main.replaceChildren(); render(main, { name: 'deleted' }, ctx);
    const el = fid && main.querySelector(`[data-fid="${fid}"]`); if (el) el.focus();
  }));
  render(main, { name: 'deleted' }, ctx);
  env.done = () => { off(); useCatalog(); setLang('zh-Hans'); dom.restore(); };
  env.rows = () => allCls(main, 'del-sec').map(sec => [sec.dataset.kind, allCls(sec, 'del-name').map(x => x.textContent)]);
  env.row = name => allCls(main, 'del-row').find(r => find(r, el => cls(el, 'del-name')).textContent === name);
  return env;
}
const settle = () => new Promise(r => setTimeout(r, 0));

test('页面：一句说明、两组（信用卡、银行账户，新删的在前）；名字空着用资料库的名字、都没有写「未命名」；下面一小行是尾号、银行、会一起回来的福利、删掉的时间', () => {
  const env = page();
  try {
    const { main } = env;
    assert.equal(main.querySelector('.nb-title').textContent, '最近删除', '标题在顶栏中间');
    assert.ok(main.textContent.includes(t('deleted.lead')));
    assert.deepEqual(env.rows(), [['cards', ['未命名信用卡', 'Travel']], ['accounts', ['测试储蓄']]]);
    assert.deepEqual(allCls(main, 'group-h').map(x => x.textContent), ['信用卡', '银行账户']);
    const prod = env.row('Travel');
    assert.ok(prod.textContent.includes('…1357'), '数字开头的尾号前面加「…」');
    assert.ok(prod.textContent.includes('记过的 2 笔福利会一起回来'));
    const blank = env.row('未命名信用卡');
    assert.ok(blank.textContent.includes('AU-7') && !blank.textContent.includes('…AU-7'), '不是数字开头的原样');
    assert.ok(!blank.textContent.includes('福利'), '没记过的不说');
    const acc = env.row('测试储蓄');
    assert.ok(acc.textContent.includes('测试银行 · …2468'), '账户先写银行再写尾号');
    assert.ok(allCls(main, 'del-at').every(el => el.textContent.length > 0), '都写着什么时候删的');
    const restoreBtns = all(main, el => el.tag === 'button' && el.textContent === '恢复');
    assert.equal(restoreBtns.length, 3);
    assert.equal(restoreBtns[1].attrs['aria-label'], '恢复「Travel」', '读屏念名字');
    assert.ok(!main.textContent.includes('null') && !main.textContent.includes('undefined'));
    find(main, el => el.tag === 'button' && el.classList.contains('back')).fire('click');
    assert.deepEqual(env.navs, ['back:/settings'], '从设置首页「数据」那一组进来：返回设置');
  } finally { env.done(); }
});

test('页面：点「恢复」→ ctx.restore、这一行没了、焦点给同一组的下一行；一组恢复完焦点给标题；已经不在最近删除里的（别的设备恢复了）说一声、不再恢复', async () => {
  const env = page();
  try {
    const { main } = env;
    const btnOf = name => find(env.row(name), el => el.tag === 'button');
    await btnOf('未命名信用卡').fire('click');
    await settle();
    assert.deepEqual(env.restores, [['cards', 'c_blank']]);
    assert.deepEqual(env.rows()[0], ['cards', ['Travel']]);
    assert.equal(env.doc.activeElement, btnOf('Travel'), '焦点给下一行');
    assert.equal(env.toasts.at(-1).msg, '已恢复');
    assert.equal(S().data.cards.c_blank.deleted, undefined);
    // 别的设备已经恢复了这个账户（同步拉下来了，页面还没重画）：点了说一声，不再恢复一遍
    const stale = btnOf('测试储蓄');
    S().data.accounts.a_save = restoredRecord(S().data.accounts.a_save);
    await stale.fire('click');
    assert.equal(env.toasts.at(-1).msg, t('deleted.block.gone'));
    assert.equal(env.restores.length, 1);
    // 一组里最后一行：焦点给标题
    await btnOf('Travel').fire('click');
    await settle();
    assert.equal(env.doc.activeElement && env.doc.activeElement.dataset.fid, 'del-title');
    assert.equal(allCls(main, 'del-sec').length, 0);
    assert.ok(main.querySelector('.del-empty'), '都恢复了：空的样子');
  } finally { env.done(); }
});

test('页面：什么都没删 → 淡淡的垃圾桶图标 + 一句「没有删掉的卡和账户」', () => {
  const empty = page({ seedFn: () => { state.load({ storage: null }); } });
  try {
    const box = empty.main.querySelector('.del-empty');
    assert.equal(box.children[0].tag, 'svg', '和 PickNest、Babble 一样：一个淡淡的图标');
    assert.ok(cls(box.children[0], 'ic-trash'));
    assert.equal(box.children[1].textContent, '没有删掉的卡和账户。');
    assert.equal(allCls(empty.main, 'del-sec').length, 0);
  } finally { empty.done(); }
});

test('页面：英文、繁体（台湾用词）', () => {
  const en = page({ lang: 'en' });
  try {
    assert.deepEqual(allCls(en.main, 'group-h').map(x => x.textContent), ['Credit cards', 'Bank accounts']);
    assert.deepEqual(en.rows()[0][1], ['Untitled card', 'Travel']);
    assert.ok(en.row('Travel').textContent.includes('Its 2 logged benefits come back with it'));
    assert.ok(all(en.main, el => el.tag === 'button' && el.textContent === 'Restore').length === 3);
  } finally { en.done(); }
  const tw = page({ lang: 'zh-Hant-TW' });
  try {
    assert.equal(tw.main.querySelector('.nb-title').textContent, '最近刪除');
    assert.deepEqual(allCls(tw.main, 'group-h').map(x => x.textContent), ['信用卡', '銀行帳戶']);
    assert.ok(all(tw.main, el => el.tag === 'button' && el.textContent === '還原').length === 3);
    assert.ok(tw.row('Travel').textContent.includes('記過的 2 筆福利會一起回來'));
  } finally { tw.done(); }
});
