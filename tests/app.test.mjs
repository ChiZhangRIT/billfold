// 真实 App（src/app.js）在假 DOM 里冷启动：外壳、路由、概览、改数据后重画、换语言和外观、进一张卡 / 一个账户、不在了回列表、设置的子页面。全是编的数据
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readStoredState, STATE_KEY } from '../src/core/persistence.js';
import { BUILD } from '../src/version.js';
import { Element, all, find, fakeStorage, installDom } from './helpers/dom.mjs';

function shellOf(dom) {
  const shell = new Element('div'); shell.className = 'app';
  for (const id of ['side', 'main']) { const el = new Element('div'); el.id = id; shell.append(el); }
  const tabs = new Element('nav'); tabs.id = 'tabs';
  dom.doc.body.append(shell, tabs);
  return tabs;
}

test('冷启动：首页是概览；底栏是概览、信用卡、账户、福利、设置；改数据自动重画并保存；换页、换语言、换外观、撤销都生效；不在了的卡、账户回列表', async () => {
  const storage = fakeStorage();
  const loc = { hash: '', protocol: 'http:' };
  const media = {};
  const dom = installDom({ localStorage: storage, location: loc, history: { state: {}, replaceState(s, title, hash) { loc.hash = hash; }, back() {} },
    navigator: { languages: ['zh-CN'], locks: { request: async (name, fn) => fn() } },
    matchMedia: q => (media[q] = { matches: false, listeners: [], addEventListener(type, fn) { this.listeners.push(fn); } }),
    setTimeout: () => 0, clearTimeout: () => {}, setInterval: () => 0, getComputedStyle: () => ({ bottom: '24px' }), requestAnimationFrame: () => 0,
    MutationObserver: class { observe() {} disconnect() {} }, CSS: { escape: String } });
  try {
    const tabs = shellOf(dom);
    globalThis.window.__billfoldToday = '2026-12-03';
    await import('../src/app.js?test=start');
    const app = window.__billfold;
    const { ctx } = app;
    const main = dom.doc.querySelector('#main');
    const body = dom.doc.body, root = dom.doc.documentElement;
    const go = async hash => { loc.hash = hash; await window.fire('hashchange'); };
    const settle = async () => { for (let i = 0; i < 4; i++) await new Promise(r => queueMicrotask(r)); };
    const toastText = () => dom.doc.querySelector('#toast').querySelector('.toast-msg').textContent;

    // 外壳和概览
    assert.deepEqual([body.dataset.route, body.dataset.layout, body.dataset.tabs], ['overview', 'phone', '1']);
    assert.deepEqual([root.lang, root.dataset.theme, dom.doc.title], ['zh-Hans', 'light', '钱夹']);
    assert.deepEqual(tabs.children.map(a => [a.attrs.href, a.textContent, a.attrs['aria-current'] || null]),
      [['#/', '概览', 'page'], ['#/cards', '信用卡', null], ['#/accounts', '账户', null], ['#/benefits', '福利', null], ['#/settings', '设置', null]], '底栏五个');
    assert.deepEqual(all(dom.doc.querySelector('#side'), el => el.tag === 'a').map(a => a.attrs.href),
      ['#/', '#/cards', '#/accounts', '#/benefits', '#/earn', '#/settings', '#/settings/sync'], '侧栏多一个「用哪张卡」，设置下面是同步状态');
    assert.equal(dom.doc.querySelector('.side-foot').children[1].textContent, '未开同步');
    assert.equal(storage.m.size, 0, '只是打开看看，不写存储');
    assert.equal(ctx.today(), '2026-12-03', '测试固定的今天');

    // 改数据：存进本机，信用卡页自动重画
    const card = ctx.put('cards', { product: 'amex-hilton-aspire', ending: '1234', openDate: '2026-07-01', status: 'active' });
    assert.match(card.id, /^c_/);
    assert.deepEqual([card.fee, card.business, card.name, card.sub.offer], [null, null, '', '']);
    const disk = readStoredState(storage);
    assert.equal(disk.data.cards[card.id].product, 'amex-hilton-aspire');
    await go('#/cards');
    assert.deepEqual([body.dataset.route, body.dataset.tabs], ['cards', '1']);
    assert.deepEqual(tabs.children.map(a => a.attrs['aria-current'] || null), [null, 'page', null, null, null]);
    const cardRows = () => main.querySelectorAll('.cl-row');
    assert.equal(cardRows().length, 1);
    assert.ok(cardRows()[0].textContent.includes('Hilton Aspire'), '列表写资料库的短名');
    assert.equal(cardRows()[0].attrs.href, '#/c/' + card.id);
    const second = ctx.put('cards', { product: 'chase-freedom-unlimited', ending: '5678', openDate: '2025-02-14' });
    await settle();
    assert.equal(cardRows().length, 2, '新加的卡马上出现');
    // 值没变的修改：什么也不做
    const v = ctx.editVersion;
    assert.equal(ctx.update('cards', second.id, { ending: '5678' }).updatedAt, second.updatedAt);
    assert.equal(ctx.editVersion, v);
    assert.equal(app.state.peekUndo(), null);
    // 存不下的 id：直接报错，不是存了以后悄悄丢掉
    for (const id of ['card 2', '__proto__']) assert.throws(() => ctx.put('cards', { id, product: '' }), /bad-id/);
    assert.equal(Object.getPrototypeOf(ctx.state.data.cards), Object.prototype);

    // 软删除 + 撤销
    assert.equal(ctx.remove('cards', second.id, { undoLabel: '已删除' }).id, second.id);
    await settle();
    assert.equal(ctx.state.data.cards[second.id].deleted, true);
    assert.equal(cardRows().length, 1);
    assert.equal(ctx.remove('cards', second.id), null, '已经删了的不再删');
    assert.equal(ctx.undo(), '已删除');
    await settle();
    assert.equal(cardRows().length, 2);

    // 一张卡：推入的页面（不显示底栏，有返回），「信用卡」还亮着；大标题是全名
    await go('#/c/' + card.id);
    assert.deepEqual([body.dataset.route, body.dataset.tabs], ['card', '0']);
    assert.ok(main.querySelector('.back'));
    assert.equal(main.querySelector('.back').textContent, '信用卡', '返回写的是真的会回到的那一页');
    assert.equal(main.querySelector('.cd-name').textContent, 'Hilton Honors American Express Aspire Card');
    assert.equal(tabs.children[1].attrs['aria-current'], 'page');
    // 地址里的卡不在了：换回信用卡页（不留在历史里），提示一句
    await go('#/c/c_nope');
    await settle();
    assert.deepEqual([loc.hash, body.dataset.route], ['#/cards', 'cards']);
    assert.ok(toastText().length > 0, '提示卡不在了');

    // 账户
    const acct = ctx.put('accounts', { name: '测试储蓄', bank: 'Testbank', ending: '0001', kind: 'savings', openDate: '2026-01-05', apy: 3.5 });
    assert.match(acct.id, /^a_/);
    await go('#/accounts');
    assert.deepEqual([body.dataset.route, body.dataset.tabs], ['accounts', '1']);
    assert.equal(main.querySelectorAll('.acct-row').length, 1);
    assert.ok(main.querySelector('.acct-row').textContent.includes('测试储蓄'));
    await go('#/a/' + acct.id);
    assert.deepEqual([body.dataset.route, body.dataset.tabs], ['account', '0']);
    assert.ok(main.textContent.includes('3.50%'));
    await go('#/a/a_nope');
    await settle();
    assert.deepEqual([loc.hash, body.dataset.route], ['#/accounts', 'accounts']);

    // 福利是顶层页面；用哪张卡是推入的页面
    await go('#/benefits');
    assert.deepEqual([body.dataset.route, body.dataset.tabs], ['benefits', '1']);
    await go('#/earn');
    assert.deepEqual([body.dataset.route, body.dataset.tabs], ['earn', '0']);
    assert.ok(main.querySelector('.back'));
    // 不认识的地址回概览
    await go('#/nope');
    assert.equal(body.dataset.route, 'overview');

    // 设置：版本号；子页面是推入的（不显示底栏，有返回）；设置里还没有的子页面当成设置首页（有底栏）
    await go('#/settings');
    assert.equal(body.dataset.route, 'settings');
    assert.deepEqual(tabs.children.map(a => a.attrs['aria-current'] || null), [null, null, null, null, 'page']);
    assert.ok(main.querySelector('.set-version').textContent.includes(BUILD));
    await go('#/settings/values');
    assert.deepEqual([body.dataset.route, body.dataset.tabs], ['settings', '0']);
    assert.equal(main.querySelector('.nb-title').textContent, '积分估值');
    await go('#/settings/nope');
    assert.deepEqual([body.dataset.route, body.dataset.tabs], ['settings', '1']);
    await go('#/settings');

    // 换外观：马上生效、记在本机设置里；按钮就地更新，不换掉（焦点和读屏的位置不丢）
    const seg = () => main.querySelector('#set-look').querySelector('.seg');
    await find(seg(), el => el.tag === 'button' && el.textContent === '深色').fire('click');
    assert.equal(root.dataset.theme, 'dark');
    assert.equal(JSON.parse(storage.getItem('billfold.local')).theme, 'dark');
    const dark = find(seg(), el => el.tag === 'button' && el.textContent === '深色');
    assert.equal(dark.attrs['aria-pressed'], 'true');
    await find(seg(), el => el.tag === 'button' && el.textContent === '自动').fire('click');
    assert.equal(root.dataset.theme, 'light', '自动 = 跟系统（测试里系统是浅色）');
    assert.ok(seg().contains(dark));

    // 后台数据变化不重建设置控件（下拉框还是同一个、焦点不丢），只改「最近删除」后面的数
    const select = () => main.querySelector('select');
    const language = select();
    language.focus();
    const deletedCount = () => find(main, el => el.tag === 'a' && el.attrs.href === '#/deleted').querySelector('.set-count').textContent;
    assert.equal(deletedCount(), '');
    ctx.remove('cards', second.id);
    await settle();
    assert.equal(select(), language);
    assert.equal(dom.doc.activeElement, language);
    assert.equal(deletedCount(), '1');
    ctx.restore('cards', second.id);
    await settle();
    assert.equal(deletedCount(), '');

    // 换语言（下拉框）：就地重画，页面容器、滚动不丢，焦点回到（新画的）下拉框
    const settingsPane = main.children[0];
    dom.doc.scrollingElement.scrollTop = 180;
    language.value = 'en'; await language.fire('change');
    assert.equal(main.children[0], settingsPane, '换语言不拆掉页面容器');
    assert.equal(dom.doc.scrollingElement.scrollTop, 180, '保留手机滚动位置');
    assert.notEqual(select(), language, '重画过');
    assert.equal(dom.doc.activeElement, select(), '焦点回到语言下拉框');
    assert.equal(select().attrs['aria-label'], 'Language / 语言');
    assert.equal(root.lang, 'en');
    assert.equal(dom.doc.title, 'Billfold');
    assert.deepEqual(tabs.children.map(a => a.textContent), ['Overview', 'Cards', 'Accounts', 'Benefits', 'Settings']);
    assert.equal(dom.doc.querySelector('.side-foot').children[1].textContent, 'Sync off', '侧栏同步状态一起换语言');
    for (const [lang, title, label] of [['zh-Hant-TW', '錢夾', '語言 / Language'], ['zh-Hans', '钱夹', '语言 / Language'], ['en', 'Billfold', 'Language / 语言']]) {
      select().value = lang; await select().fire('change');
      assert.deepEqual([root.lang, dom.doc.title, select().attrs['aria-label']], [lang, title, label]);
      assert.equal(dom.doc.activeElement, select());
    }
    // 设置入口在同一次点按里换页；修饰键点按照浏览器自己的来
    const dataLink = find(main, el => el.tag === 'a' && el.attrs.href === '#/settings/data');
    let prevented = false;
    for (const fn of dataLink.events.click) fn({ metaKey: true, preventDefault() { prevented = true; } });
    assert.deepEqual([prevented, loc.hash], [false, '#/settings']);
    await dataLink.fire('click');
    assert.equal(loc.hash, '#/settings/data');
    assert.ok(main.textContent.includes('Export backup'));
    assert.equal(main.querySelector('.nb-title').textContent, 'Backup & Restore');

    // 宽屏：换布局时重画外壳
    media['(min-width: 720px)'].matches = true;
    for (const fn of media['(min-width: 720px)'].listeners) fn();
    assert.equal(body.dataset.layout, 'side');
    media['(min-width: 720px)'].matches = false;
    for (const fn of media['(min-width: 720px)'].listeners) fn();

    // 别的标签页改了数据：storage 事件 → 重新读入、重画
    await go('#/cards');
    const other = readStoredState(storage);
    other.data.cards.c_other = { id: 'c_other', product: 'citi-costco', ending: '9999', openDate: '2024-08-10', status: 'active', updatedAt: Date.now() + 10, createdAt: Date.now() };
    storage.setItem(STATE_KEY, JSON.stringify(other));
    for (const fn of window.events.storage) fn({ key: STATE_KEY });      // 假 DOM 的 fire 不带 key，直接调监听函数
    await settle();
    assert.equal(cardRows().length, 3);
  } finally { delete globalThis.window?.__billfoldToday; dom.restore(); }
});

test('装好的 App：启动后、切回来时（最多半小时一次）自己检查新版（registration.update()），下载好了在设置 → 关于里说；第一次改数据时请浏览器别清掉本机数据', async () => {
  const storage = fakeStorage();
  const loc = { hash: '#/settings', protocol: 'http:' };
  let updates = 0, persists = 0;
  const reg = { waiting: null, installing: null, events: {}, addEventListener(type, fn) { (this.events[type] ||= []).push(fn); },
    async update() {
      updates++;
      if (updates === 1) return;                                     // 第一次：还没有新版
      const w = { state: 'installing', events: [], addEventListener(type, fn) { this.events.push(fn); } };
      reg.installing = w;
      for (const fn of reg.events.updatefound || []) fn();
      w.state = 'installed'; reg.waiting = w; reg.installing = null;
      for (const fn of w.events) fn();
    } };
  const dom = installDom({ localStorage: storage, location: loc, history: { state: {}, replaceState(s, title, hash) { loc.hash = hash; }, back() {} },
    navigator: { languages: ['zh-CN'], locks: { request: async (name, fn) => fn() },
      serviceWorker: { controller: {}, getRegistration: async () => reg }, storage: { persist: async () => { persists++; return true; } } },
    matchMedia: () => ({ matches: false, addEventListener() {} }),
    setTimeout: () => 0, clearTimeout: () => {}, setInterval: () => 0, getComputedStyle: () => ({ bottom: '24px' }), requestAnimationFrame: () => 0,
    MutationObserver: class { observe() {} disconnect() {} }, CSS: { escape: String } });
  const realNow = Date.now;
  try {
    shellOf(dom);
    dom.doc.visibilityState = 'visible';
    await import('../src/app.js?test=update');
    const { ctx } = window.__billfold;
    const main = dom.doc.querySelector('#main');
    const settle = async () => { for (let i = 0; i < 8; i++) await new Promise(r => queueMicrotask(r)); };   // 假的 setTimeout 不会跑
    await settle();
    assert.equal(updates, 1, '启动后检查一次');
    assert.equal(main.querySelector('.set-update').hidden, true);
    await dom.doc.fire('visibilitychange'); await settle();
    assert.equal(updates, 1, '半小时内切回来不再查');
    Date.now = () => realNow() + 31 * 60 * 1000;
    await dom.doc.fire('visibilitychange'); await settle();
    assert.equal(updates, 2);
    assert.equal(ctx.updateReady(), true);
    assert.equal(main.querySelector('.set-update').hidden, false, '设置 → 关于：新版下载好了');
    assert.equal(persists, 0, '只是打开看看：不要');
    ctx.put('cards', { product: '', name: '编的卡', ending: '1111' });
    ctx.put('accounts', { name: '编的账户', bank: 'Testbank' });
    assert.equal(persists, 1, '第一次改数据时要一次（在点按里），之后不再要');
    await settle();
  } finally { Date.now = realNow; dom.restore(); }
});

test('冷启动时浏览器已经在装新版（updatefound 在 App 载入前就过去了）：装好以后照样在设置 → 关于里说', async () => {
  const storage = fakeStorage();
  const loc = { hash: '#/settings', protocol: 'http:' };
  const w = { state: 'installing', events: [], addEventListener(type, fn) { this.events.push(fn); } };
  const reg = { waiting: null, installing: w, events: {}, addEventListener(type, fn) { (this.events[type] ||= []).push(fn); },
    async update() {} };
  const dom = installDom({ localStorage: storage, location: loc, history: { state: {}, replaceState(s, title, hash) { loc.hash = hash; }, back() {} },
    navigator: { languages: ['zh-CN'], locks: { request: async (name, fn) => fn() },
      serviceWorker: { controller: {}, getRegistration: async () => reg }, storage: { persist: async () => true } },
    matchMedia: () => ({ matches: false, addEventListener() {} }),
    setTimeout: () => 0, clearTimeout: () => {}, setInterval: () => 0, getComputedStyle: () => ({ bottom: '24px' }), requestAnimationFrame: () => 0,
    MutationObserver: class { observe() {} disconnect() {} }, CSS: { escape: String } });
  try {
    shellOf(dom);
    dom.doc.visibilityState = 'visible';
    await import('../src/app.js?test=update-cold');
    const { ctx } = window.__billfold;
    const main = dom.doc.querySelector('#main');
    const settle = async () => { for (let i = 0; i < 8; i++) await new Promise(r => queueMicrotask(r)); };
    await settle();
    assert.equal(ctx.updateReady(), false, '还在装：先不说');
    w.state = 'installed'; reg.waiting = w; reg.installing = null;
    for (const fn of w.events) fn();
    assert.equal(ctx.updateReady(), true, '装好了：说');
    assert.equal(main.querySelector('.set-update').hidden, false);
  } finally { dom.restore(); }
});
