// 真实 App（src/app.js）在假 DOM 里的三种布局：手机 / 侧栏 / 双栏（≥1000），换布局时有输入框的页面（编辑页）整个搬过去（打了一半的字、焦点不丢），
// 双栏左栏高亮右边正在看的那一张卡 / 那一个账户，用哪张卡换类别只换地址栏不重画；每个画面最上面一行是吸顶的栏；重画放回焦点不跳。全是编的数据
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Element, all, fakeStorage, installDom } from './helpers/dom.mjs';

function boot(dom) {
  const shell = new Element('div'); shell.className = 'app';
  for (const id of ['side', 'main']) { const el = new Element('div'); el.id = id; shell.append(el); }
  const tabs = new Element('nav'); tabs.id = 'tabs';
  dom.doc.body.append(shell, tabs);
}
/** 假 DOM 没有 <dialog> 的 showModal / close：选卡面板一打开就要用（#/c/new） */
function withDialogs() {
  const proto = Element.prototype;
  proto.showModal = function () { this.open = true; };
  proto.close = function () { if (!this.open) return; this.open = false; this.fire('close'); };
  return () => { delete proto.showModal; delete proto.close; };
}

test('换布局、双栏：编辑页整个搬过去（打了一半的字、焦点不丢），左栏高亮正在看的卡 / 账户；用哪张卡换类别只换地址栏', async () => {
  const storage = fakeStorage();
  const loc = { hash: '#/', protocol: 'http:' };
  const media = {};
  const mq = q => (media[q] ||= { matches: false, listeners: [], addEventListener(type, fn) { this.listeners.push(fn); } });
  const dom = installDom({ localStorage: storage, location: loc, history: { state: {}, replaceState(s, title, hash) { loc.hash = hash; }, back() {} },
    navigator: { languages: ['zh-CN'], locks: { request: async (name, fn) => fn() } },
    matchMedia: mq, setTimeout: () => 0, clearTimeout: () => {}, setInterval: () => 0, getComputedStyle: () => ({ bottom: '24px' }), requestAnimationFrame: () => 0,
    MutationObserver: class { observe() {} disconnect() {} }, CSS: { escape: String } });
  const undialog = withDialogs();
  try {
    boot(dom);
    await import('../src/app.js?test=layout');
    const { ctx, mounted } = window.__billfold;
    const main = dom.doc.querySelector('#main'), body = dom.doc.body;
    const settle = async () => { for (let i = 0; i < 4; i++) await new Promise(r => queueMicrotask(r)); };
    const go = async hash => { loc.hash = hash; await window.fire('hashchange'); await settle(); };
    const resize = (w) => {
      mq('(min-width: 720px)').matches = w >= 720;
      mq('(min-width: 1000px)').matches = w >= 1000;
      for (const m of Object.values(media)) for (const fn of m.listeners) fn();
    };
    const panes = () => main.children.map(el => el.className);
    const selected = () => all(main, el => (el.className || el.attrs.class || '').split(' ').includes('sel')).map(el => el.dataset.id);
    const card = ctx.put('cards', { product: 'amex-hilton-aspire', ending: '1234', openDate: '2026-07-01' });
    const acct = ctx.put('accounts', { name: '测试储蓄', bank: 'Testbank', ending: '0001', openDate: '2026-01-05' });

    // 手机：编辑卡一栏；名字里打了一半的字
    await go('#/c/' + card.id + '/edit');
    assert.deepEqual([body.dataset.layout, main.dataset.panes], ['phone', '1']);
    assert.deepEqual(panes(), ['pane pane-main view view-cardEdit']);
    const input = main.querySelector('[data-fid="ed-name"]');
    assert.ok(input, '名字的输入框');
    input.focus(); input.value = '我的 Aspire';

    // 转成双栏：左栏「信用卡」（这张卡高亮），右栏还是原来那个编辑页（没重画：输入框是同一个，字和焦点都在）
    resize(1180);
    assert.deepEqual([body.dataset.layout, main.dataset.panes], ['two', '2']);
    assert.deepEqual(panes(), ['pane pane-list view view-cards', 'pane pane-detail view view-cardEdit']);
    assert.equal(main.querySelector('[data-fid="ed-name"]'), input);
    assert.equal(input.value, '我的 Aspire');
    assert.equal(dom.doc.activeElement, input);
    assert.deepEqual(selected(), [card.id]);
    assert.equal(mounted.detail.params.pane, 'detail', '页面拿到的 params 原地更新');
    // 侧栏宽度（720–999）：一栏 + 侧栏，同一个页面又搬回来
    resize(800);
    assert.deepEqual([body.dataset.layout, main.dataset.panes], ['side', '1']);
    assert.deepEqual(panes(), ['pane pane-main view view-cardEdit']);
    assert.equal(main.querySelector('[data-fid="ed-name"]'), input);
    assert.equal(input.value, '我的 Aspire');

    // 双栏：「信用卡」本身右栏是图标 + 一句话；一张卡在右栏、左栏高亮它；账户同理；概览、福利、设置一栏
    resize(1180);
    ctx.guard?.(null);
    await go('#/cards');
    if (ctx.guarded()) { await go('#/cards'); }
    assert.deepEqual(panes().map(c => c.split(' ').pop()), ['view-cards', 'view-empty']);
    await go('#/c/' + card.id);
    assert.deepEqual(panes().map(c => c.split(' ').pop()), ['view-cards', 'view-card']);
    assert.deepEqual(selected(), [card.id]);
    await go('#/accounts');
    assert.deepEqual(panes().map(c => c.split(' ').pop()), ['view-accounts', 'view-empty']);
    await go('#/a/' + acct.id);
    assert.deepEqual(panes().map(c => c.split(' ').pop()), ['view-accounts', 'view-account']);
    assert.deepEqual(selected(), [acct.id]);
    for (const hash of ['#/', '#/benefits', '#/settings', '#/earn']) {
      await go(hash);
      assert.equal(main.dataset.panes, '1', hash + ' 一栏');
    }

    // 用哪张卡：点一个类别只换地址栏（不重画、不加历史），页面还是同一个
    await go('#/earn');
    const pane = main.children[0];
    const chip = main.querySelector('[data-fid="earn-cat-hilton"]');
    await chip.fire('click');
    assert.equal(loc.hash, '#/earn?c=hilton');
    assert.equal(main.children[0], pane, '没有重画整页');
    assert.equal(chip.attrs['aria-pressed'], 'true');
    assert.equal(ctx.local.earnCat, 'hilton', '记住上次看的类别');
  } finally { undialog(); dom.restore(); }
});

test('每个画面最上面一行是吸顶的栏（照 house-ledger：iOS 26 主屏幕 App 看到贴着最上面的吸顶栏才不画状态栏下面的模糊）：顶层页面是 .top-bar，推入的页面是 .lp-nav，宽屏的侧栏整个吸顶，安全模式、恢复页也有空的一行；顶上的东西一律用 --top-inset', async () => {
  const fs = await import('node:fs');
  const raw = fs.readFileSync(new URL('../styles.css', import.meta.url), 'utf8');
  const css = raw.replace(/\/\*[\s\S]*?\*\//g, '');
  const esc = (x) => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  /** 这个选择器所有规则的内容连在一起（媒体查询里缩进的也算） */
  const rule = (sel) => { const m = [...css.matchAll(new RegExp(`(?:^|\\n)\\s*${esc(sel)}\\s*\\{([^}]*)\\}`, 'g'))]; assert.ok(m.length, sel); return m.map(x => x[1]).join('\n'); };
  assert.match(rule(':root'), /--top-inset: env\(safe-area-inset-top, 0px\);/);
  assert.doesNotMatch(raw, /--top-clear|--safe-top|data-standalone/);
  assert.doesNotMatch(fs.readFileSync(new URL('../src/boot.js', import.meta.url), 'utf8'), /standalone/);
  // env(safe-area-inset-top) 只在 --top-inset 的定义里出现（各页面自己的 css/*.css 也不许直接写）
  assert.equal((css.match(/safe-area-inset-top/g) || []).length, 1);
  for (const f of fs.readdirSync(new URL('../css/', import.meta.url))) {
    assert.doesNotMatch(fs.readFileSync(new URL('../css/' + f, import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, ''), /safe-area-inset-top/, 'css/' + f);
  }
  const bar = rule('.top-bar');
  for (const want of ['position: sticky', 'top: 0', 'z-index: 16', 'padding-top: var(--top-inset)', 'background: var(--bg)']) assert.ok(bar.includes(want), `.top-bar：${want}`);
  assert.doesNotMatch(bar, /max-width|margin|transparent|gradient|opacity/, '铺满这一栏的宽、底色整块不透明');
  assert.ok(rule('.toolbar').includes('min-height: 44px'));
  assert.ok(rule('#side').includes('position: sticky; top: 0'), '#side 吸顶');
  assert.ok(rule('.detail-empty').includes('min-height: calc(100% - 44px - var(--top-inset))'));
  const app = fs.readFileSync(new URL('../src/app.js', import.meta.url), 'utf8');
  assert.match(app, /el\.replaceChildren\(topBar\(\), h\('div\.page'/, 'safeMode 上面一行空的吸顶栏');
  assert.match(app, /m\.el\.append\(topBar\(\), h\('div\.detail-empty'/);
  assert.match(app, /revealOnTab\(document, el => \(el && el\.closest \? el\.closest\('#main > \.pane'\) : null\), pane => scroller\(pane\)\);/);
  assert.match(fs.readFileSync(new URL('../src/ui/recovery.js', import.meta.url), 'utf8'), /main\.replaceChildren\(topBar\(\), h\('div\.page'/);
  assert.doesNotMatch(rule('.recovery-screen'), /padding/);
  assert.ok(rule('.page-head').includes('padding: 0 20px 10px'));
  assert.doesNotMatch(css, /page-head:has/);
  for (const [sel, want] of [
    ['.page-head', 'scroll-margin-top: calc(44px + var(--top-inset))'],
    ['.navbar', 'padding: var(--top-inset) '],
    ['.navbar', 'min-height: calc(48px + var(--top-inset))'],
    ['.lp-nav', 'height: calc(48px + var(--top-inset)); background: var(--bg)'],
    ['.lp-nav', 'position: sticky; top: 0'],
    ['#side', 'padding: calc(18px + var(--top-inset))'],
    ['dialog.sheet, dialog.sheet.wide, dialog.sheet.confirm', 'max-height: min(92dvh, calc(100dvh - var(--top-inset)))'],
  ]) assert.ok(rule(sel).includes(want), `${sel}：${want}`);
  const dom = fs.readFileSync(new URL('../src/ui/dom.js', import.meta.url), 'utf8');
  assert.ok(dom.includes("height: 'var(--top-inset, env(safe-area-inset-top, 0px))'"));
  assert.match(dom, /const TOAST_AVOID = '[^']*\.top-bar[^']*'/);
});

test('三种布局里每个画面的第一个子元素都是吸顶的栏：顶层页面是 div.top-bar > div.toolbar（按钮在里面，大标题在它后面），推入的页面是 header.navbar.lp-nav，双栏右栏还没选时是空的一行', async () => {
  const storage = fakeStorage();
  const loc = { hash: '#/', protocol: 'http:' };
  const media = {};
  const mq = q => (media[q] ||= { matches: false, listeners: [], addEventListener(type, fn) { this.listeners.push(fn); } });
  const dom = installDom({ localStorage: storage, location: loc, history: { state: {}, replaceState(s, title, hash) { loc.hash = hash; }, back() {} },
    navigator: { languages: ['zh-CN'], locks: { request: async (name, fn) => fn() } },
    matchMedia: mq, setTimeout: () => 0, clearTimeout: () => {}, setInterval: () => 0, getComputedStyle: () => ({ bottom: '24px' }), requestAnimationFrame: () => 0,
    MutationObserver: class { observe() {} disconnect() {} }, CSS: { escape: String } });
  const undialog = withDialogs();
  Element.prototype.scrollIntoView = function () {};
  try {
    boot(dom);
    await import('../src/app.js?test=topbar');
    const { ctx } = window.__billfold;
    const main = dom.doc.querySelector('#main');
    const settle = async () => { for (let i = 0; i < 6; i++) await new Promise(r => queueMicrotask(r)); };
    const closeSheets = () => { for (const d of all(dom.doc.body, el => el.tag === 'dialog' && el.open)) d.close(); };
    const go = async hash => { closeSheets(); loc.hash = hash; await window.fire('hashchange'); await settle(); };
    const resize = (w) => {
      mq('(min-width: 720px)').matches = w >= 720;
      mq('(min-width: 1000px)').matches = w >= 1000;
      for (const m of Object.values(media)) for (const fn of m.listeners) fn();
    };
    const cls = (el) => (el && (el.className || el.attrs.class) || '').split(' ');
    const view = (pane) => cls(pane).find(c => c.startsWith('view-')).slice(5);
    // 顶层页面这一行里的按钮（.tb-btn 的字），福利、设置是空的一行
    const BUTTONS = { overview: ['用哪张卡'], cards: ['用哪张卡', '添加信用卡'], accounts: ['添加账户'], benefits: [], settings: [] };
    const seen = new Set();
    const check = (pane, hash, where) => {
      const v = view(pane), first = pane.children[0];
      if (v === 'empty') {
        assert.ok(cls(first).includes('top-bar'), `${where}：右栏空着时第一个也是 .top-bar`);
        assert.equal(first.children[0].children.length, 0, `${where}：空的一行`);
        assert.equal(cls(pane.children[1])[0], 'detail-empty', where);
        seen.add(`${where.split(' ')[0]} empty`);
        return;
      }
      if (v in BUTTONS && !(v === 'settings' && hash !== '#/settings')) {
        assert.ok(cls(first).includes('top-bar'), `${where} ${v}：第一个是 .top-bar`);
        assert.deepEqual(first.children.map(c => cls(c)[0]), ['toolbar'], `${where} ${v}`);
        const btns = first.querySelectorAll('.tb-btn').filter(b => !b.hidden).map(b => b.textContent.trim());
        assert.ok(BUTTONS[v].every(x => btns.some(b => b.includes(x))), `${where} ${v}：${btns}`);
        if (!BUTTONS[v].length) assert.equal(first.querySelectorAll('.tb-btn').length, 0, `${where} ${v}：空的一行`);
        const head = pane.children[1];
        assert.deepEqual([head.tag, cls(head)[0]], ['header', 'page-head'], `${where} ${v}：大标题紧接着`);
        assert.ok(head.querySelector('h1'), `${where} ${v}`);
        assert.equal(head.querySelector('.toolbar'), null, `${where} ${v}：按钮不在 page-head 里`);
        assert.equal(pane.querySelectorAll('.top-bar').length, 1, `${where} ${v}`);
        seen.add(`${where.split(' ')[0]} ${v}`);
      } else {
        assert.deepEqual([first.tag, cls(first).includes('navbar'), cls(first).includes('lp-nav')], ['header', true, true], `${where} ${v}：推入的页面的顶栏在最上面`);
        seen.add(`${where.split(' ')[0]} pushed ${v}`);
      }
    };
    const card = ctx.put('cards', { product: 'chase-freedom-flex', ending: '4321', openDate: '2025-07-19', au: true });
    const acct = ctx.put('accounts', { name: '测试支票', bank: 'Testbank', ending: '0002', openDate: '2024-03-01' });
    const PAGES = ['#/', '#/cards', '#/accounts', '#/benefits', '#/settings', '#/c/' + card.id, '#/c/' + card.id + '/edit', '#/c/new',
      '#/a/' + acct.id, '#/a/' + acct.id + '/edit', '#/a/new', '#/earn', '#/settings/sync', '#/settings/data', '#/settings/values', '#/deleted'];
    for (const w of [390, 800, 1180]) {
      resize(w);
      for (const hash of PAGES) {
        await go(hash);
        assert.ok(main.children.length >= 1, hash);
        for (const p of main.children) check(p, hash, `${w} ${hash}`);
      }
    }
    for (const w of [390, 800, 1180]) {
      for (const v of Object.keys(BUTTONS)) assert.ok(seen.has(`${w} ${v}`), `${w} ${v} 查过`);
      for (const v of ['card', 'cardEdit', 'account', 'accountEdit', 'earn', 'settings', 'deleted']) assert.ok(seen.has(`${w} pushed ${v}`), `${w} 推入的 ${v} 查过`);
    }
    assert.ok(seen.has('1180 empty'), '双栏右栏空着的查过');
    // 换语言就地重画：栏还是第一个
    ctx.setLang('en');
    await go('#/cards');
    assert.ok(cls(main.children[0].children[0]).includes('top-bar'));
    ctx.setLang('zh-Hans');
  } finally { delete Element.prototype.scrollIntoView; undialog(); dom.restore(); }
});

test('重画以后放回焦点（focus({ preventScroll: true })）不把用户滚走的页面拉回去：只有刚按了 Tab 挪过去的焦点才往回滚、露到吸顶的栏下面', async () => {
  const storage = fakeStorage();
  const loc = { hash: '#/cards', protocol: 'http:' };
  const dom = installDom({ localStorage: storage, location: loc, history: { state: {}, replaceState(s, title, hash) { loc.hash = hash; }, back() {} },
    navigator: { languages: ['zh-CN'], locks: { request: async (name, fn) => fn() } },
    matchMedia: () => ({ matches: false, addEventListener() {} }), setTimeout: () => 0, clearTimeout: () => {}, setInterval: () => 0, requestAnimationFrame: () => 0,
    getComputedStyle: el => ({ position: el.classList && el.classList.contains('top-bar') ? 'sticky' : 'static', bottom: '24px' }),
    MutationObserver: class { observe() {} disconnect() {} }, CSS: { escape: String } });
  const proto = Element.prototype, saved = { focus: proto.focus };
  Object.assign(proto, {
    getBoundingClientRect() { return this.classList.contains('top-bar') ? { top: 0, bottom: 44 } : { top: -200, bottom: -156 }; },
    matches(q) { return q === ':focus-visible'; },
    closest(sel) {
      if (sel !== '#main > .pane') return null;
      for (let el = this; el; el = el.parent) if (el.parent && el.parent.id === 'main' && el.classList.contains('pane')) return el;
      return null;
    },
    focus() { saved.focus.call(this); for (const fn of document.events.focusin || []) fn({ target: this }); },
  });
  try {
    boot(dom);
    await import('../src/app.js?test=focus-restore');
    const settle = async () => { for (let i = 0; i < 6; i++) await new Promise(r => queueMicrotask(r)); };
    const { ctx } = window.__billfold;
    const card = ctx.put('cards', { product: 'apple-card', ending: '1111', openDate: '2019-03-12' });
    await settle();
    const main = dom.doc.querySelector('#main'), sc = dom.doc.scrollingElement;
    const fid = (f) => main.querySelector(`[data-fid="${f}"]`);
    const row = fid('card-' + card.id);
    assert.ok(row, '列表里这张卡的一行（带 data-fid，整页重画后焦点放回去）');
    row.focus();
    sc.scrollTop = 546;                                              // 用触控板把这一行滚出去了
    ctx.put('accounts', { name: '编的账户', bank: 'Testbank' });     // 像同步拉下来的：信用卡页整页重画
    await settle();
    const again = fid('card-' + card.id);
    assert.notEqual(again, row, '整页重画过');
    assert.equal(document.activeElement, again, '焦点放回同一行');
    assert.equal(sc.scrollTop, 546, '放回焦点不滚：页面不跳回去');
    // 刚按了 Tab（Shift+Tab 也是 Tab 键）挪过去的：往回滚到栏下面再留 8px
    for (const fn of document.events.keydown) fn({ key: 'Tab', shiftKey: true, target: document.body, preventDefault() {} });
    again.focus();
    assert.equal(sc.scrollTop, 546 - (44 + 200) - 8);
  } finally {
    for (const k of ['getBoundingClientRect', 'matches', 'closest']) delete proto[k];
    proto.focus = saved.focus;
    dom.restore();
  }
});
