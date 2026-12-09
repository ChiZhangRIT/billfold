// 设置首页（views/settings.js）在假 DOM 里：组的顺序和叫法（和 PickNest 一样：语言 → 同步 → 积分估值 → 外观 → 数据 → 关于）、
// 积分估值下面那一句（改过几种；没改过、改回默认的、返现的不算）、关于里内置资料的统计（还没核对 / 全都核对过 / 有几张没核对，三种语言）、
// 数据变了只改那几句（不整页重画）、子页面没有的部分不画成字「null」。全是编的数据（资料库换成编的几张卡）
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { blankState, deletedRecord } from '../src/core/store.js';
import { useCatalog } from '../src/core/catalog.js';
import { setLang, t } from '../src/i18n.js';
import * as settings from '../src/views/settings.js';
import { Element, all, find, installDom } from './helpers/dom.mjs';
import { demoState, demoCatalog } from './fixtures/demo.mjs';

useCatalog(demoCatalog);
after(() => { useCatalog(); setLang('zh-Hans'); });

const text = el => (el ? el.textContent : null);
const heads = main => main.querySelectorAll('.set-sec').map(s => text(s.querySelector('h2')));
const secOf = (main, id) => main.querySelector('#set-' + id);
const footOf = (main, id) => text(secOf(main, id).querySelector('.group-foot'));

/** 假的 ctx：state 可以换；sync.status、on 记下订阅（ctx.on('sync')、ctx.on('update')） */
function setup({ state = blankState(), lang = 'zh-Hans', local = { theme: 'auto' }, sync = { on: false } } = {}) {
  const dom = installDom();
  setLang(lang);
  const subs = {};
  const calls = [];
  const ctx = {
    state, local, build: 'billfold-v9', lang: () => lang, t, today: () => '2026-12-03',
    setLang: l => calls.push(['lang', l]), setTheme: th => { calls.push(['theme', th]); local.theme = th; },
    navigate: p => calls.push(['nav', p]), back() {},
    sync: { status: () => sync }, on: (ev, fn) => { subs[ev] = fn; return () => {}; },
    setSetting: (k, v) => { calls.push(['setting', k, v]); if (v === undefined) delete state.settings[k]; else state.settings[k] = v; },
  };
  const main = new Element('section');
  const handle = settings.render(main, { name: 'settings', sub: null }, ctx);
  return { dom, main, handle, ctx, subs, calls, done: () => dom.restore() };
}

test('设置首页：语言（没有组名）→ 同步 → 积分估值 → 名称 → 外观 → 数据 → 关于；最上面是空的吸顶栏、大标题；每一行的链接和叫法', () => {
  const env = setup();
  try {
    const { main } = env;
    assert.equal(main.children[0].attrs.class, 'top-bar', '第一个子元素是吸顶的栏（空的）');
    assert.equal(text(main.querySelector('h1')), '设置');
    assert.deepEqual(heads(main), [null, '同步', '积分估值', '名称', '外观', '数据', '关于']);
    const select = main.querySelectorAll('.set-sec')[0].querySelector('select');
    assert.equal(select.attrs['aria-label'], '语言 / Language');
    assert.equal(select.parent.tag, 'label', '整行是 <label>：点哪里都行');
    assert.deepEqual(select.querySelectorAll('option').map(o => [o.value, !!o.selected]), [['zh-Hans', true], ['zh-Hant-TW', false], ['en', false]]);
    select.value = 'en'; select.fire('change');
    assert.deepEqual(env.calls.at(-1), ['lang', 'en']);
    assert.deepEqual(all(main, el => el.tag === 'a').map(a => [a.attrs.href, text(a.querySelector('.set-label'))]),
      [['#/settings/sync', '多设备同步'], ['#/settings/values', '积分估值'], ['#/settings/data', '备份与恢复'], ['#/deleted', '最近删除'], ['#/review', '需要复核']]);
    // 点一行在这一下里就换页（不等 hashchange）
    find(main, el => el.tag === 'a' && el.attrs.href === '#/settings/values').fire('click');
    assert.deepEqual(env.calls.at(-1), ['nav', '/settings/values']);
    // 外观：分段按钮，就地更新（不换掉按钮）
    const buttons = () => secOf(main, 'look').querySelector('.seg').querySelectorAll('button');
    const dark = buttons()[2];
    dark.fire('click');
    assert.deepEqual(env.calls.at(-1), ['theme', 'dark']);
    assert.deepEqual(buttons().map(b => b.attrs['aria-pressed']), ['false', 'false', 'true']);
    assert.equal(buttons()[2], dark);
    // 同步没开说是什么；数据下面说上次备份（还没备份过：琥珀色）；没有删掉的不写 0
    assert.equal(footOf(main, 'sync'), t('set.syncOffFoot'));
    const backup = secOf(main, 'data').querySelector('.group-foot');
    assert.deepEqual([text(backup), backup.classList.contains('set-warn')], ['上次备份：还没备份过', true]);
    assert.equal(text(main.querySelector('.set-count')), '');
    assert.ok(text(main.querySelector('.set-version')).includes('billfold-v9'));
  } finally { env.done(); }
});

test('积分估值下面一句：没改过说是什么；改过几种写几种（改回默认的、返现的、不认识的、不是正数的不算）；别的设备改了就地更新', () => {
  const state = blankState();
  const env = setup({ state });
  try {
    const { main, handle } = env;
    const foot = secOf(main, 'values').querySelector('.group-foot');
    assert.equal(text(foot), '每种积分大概值多少，「用哪张卡」按它比较。');
    // 和默认一样（0.5）、返现（不能改）、不认识的积分、0：都不算改过
    Object.assign(state.settings, { 'cpp.hilton': 0.5, 'cpp.cash': 2, 'cpp.nosuch': 3, 'cpp.ur': 0, 'cpp.mr': null });
    handle.onChange({ source: 'remote' });
    assert.equal(text(foot), '每种积分大概值多少，「用哪张卡」按它比较。');
    state.settings['cpp.hilton'] = 0.45;
    state.settings['cpp.ur'] = 2;
    handle.onChange({ source: 'remote' });
    assert.equal(text(foot), '改过 2 种积分的估值，其余用默认的。');
    assert.equal(secOf(main, 'values').querySelector('.group-foot'), foot, '就地改字，元素不换');
  } finally { env.done(); }
  // 演示数据改过希尔顿积分（0.45，默认 0.5）
  for (const [lang, want] of [['zh-Hant-TW', '改過 1 種點數的估值，其餘用預設值。'], ['en', '1 value changed; the rest use the defaults.']]) {
    const e = setup({ state: demoState(), lang });
    try { assert.equal(footOf(e.main, 'values'), want, lang); } finally { e.done(); }
  }
});

test('关于：内置资料有几张卡、还没联网核对 / 最近核对哪天（有几张没核对），三种语言；不放链接', () => {
  const env = setup();
  try {
    const about = secOf(env.main, 'about');
    assert.equal(text(about.querySelector('.set-catalog')), `内置资料：${demoCatalog.length} 张卡 · 还没联网核对`);
    assert.equal(about.querySelectorAll('a').length, 0, '离线 App：不链到别的地方');
    const lines = about.querySelectorAll('p').map(text);
    assert.ok(lines.indexOf(text(about.querySelector('.set-catalog'))) < lines.indexOf(text(about.querySelector('.set-version'))), '在版本号上面');
  } finally { env.done(); }
  // 核对过几张：写最近的那天和还有几张没核对
  useCatalog(demoCatalog.map((p, i) => (i < 3 ? { ...p, verified: ['2026-11-02', '2026-11-20', '2026-10-15'][i] } : p)));
  try {
    const n = demoCatalog.length;
    const want = { 'zh-Hans': `内置资料：${n} 张卡 · 最近核对 2026年11月20日（${n - 3} 张没核对）`, 'zh-Hant-TW': `內建資料：${n} 張卡 · 最近核對 2026年11月20日（${n - 3} 張還沒核對）`,
      en: `Built-in card data: ${n} cards · last checked Nov 20, 2026 (${n - 3} not checked yet)` };
    for (const [lang, line] of Object.entries(want)) {
      const e = setup({ lang });
      try { assert.equal(text(e.main.querySelector('.set-catalog')), line, lang); } finally { e.done(); }
    }
    useCatalog(demoCatalog.map(p => ({ ...p, verified: '2026-12-01' })));
    const e = setup();
    try { assert.equal(text(e.main.querySelector('.set-catalog')), `内置资料：${n} 张卡 · 最近核对 2026年12月1日`, '全都核对过：不说几张没核对'); } finally { e.done(); }
    const en = setup({ lang: 'en' });
    try { assert.equal(text(en.main.querySelector('.set-catalog')), `Built-in card data: ${n} cards · last checked Dec 1, 2026`); } finally { en.done(); }
  } finally { useCatalog(demoCatalog); }
});

test('设置首页：数据变了只改「最近删除」的数和几组下面的那句（不重建、焦点不丢）；同步开着写仓库，停了换回说明', () => {
  const state = demoState();
  const daysBack = (n) => { const d = new Date(); d.setDate(d.getDate() - n); return d.getTime(); };
  const sync = { on: true, repo: 'someone/billfold-data' };
  const env = setup({ state, local: { theme: 'auto', lastBackupAt: daysBack(3) }, sync });
  try {
    const { main, handle, subs } = env;
    const count = main.querySelector('.set-count');
    assert.equal(text(count), '1', '演示数据里删掉了一张卡');
    assert.equal(footOf(main, 'sync'), '仓库：someone/billfold-data');
    const backup = secOf(main, 'data').querySelector('.group-foot');
    assert.deepEqual([text(backup), backup.classList.contains('set-warn')], ['上次备份：3 天前', false]);
    const select = main.querySelector('select');
    select.focus();
    state.data.accounts.a_demo_sofi = deletedRecord(state.data.accounts.a_demo_sofi);
    env.ctx.local.lastBackupAt = daysBack(40);
    handle.onChange({ source: 'remote' });
    assert.equal(text(count), '2');
    assert.deepEqual([text(backup), backup.classList.contains('set-warn')], ['上次备份：40 天前', true]);
    assert.equal(main.querySelector('select'), select, '没有整页重画');
    assert.equal(env.dom.doc.activeElement, select);
    sync.on = false; sync.repo = null;
    subs.sync();
    assert.equal(footOf(main, 'sync'), t('set.syncOffFoot'));
  } finally { env.done(); }
});

test('设置首页的英文、繁体（台湾）叫法', () => {
  const tw = setup({ lang: 'zh-Hant-TW' });
  try {
    assert.equal(text(tw.main.querySelector('h1')), '設定');
    assert.deepEqual(heads(tw.main), [null, '同步', '點數估值', '名稱', '外觀', '資料', '關於']);
    assert.equal(text(tw.main.querySelector('label').querySelector('.set-label')), '語言 / Language');
    assert.deepEqual(all(tw.main, el => el.tag === 'a').map(a => text(a.querySelector('.set-label'))), ['多裝置同步', '點數估值', '備份與還原', '最近刪除', '需要複核']);
  } finally { tw.done(); }
  const en = setup({ lang: 'en' });
  try {
    assert.deepEqual(heads(en.main), [null, 'Sync', 'Point values', 'Names', 'Appearance', 'Data', 'About']);
    assert.equal(text(en.main.querySelector('label').querySelector('.set-label')), 'Language / 语言');
    assert.deepEqual(all(en.main, el => el.tag === 'a').map(a => text(a.querySelector('.set-label'))), ['Multi-device sync', 'Point values', 'Backup & Restore', 'Recently Deleted', 'Needs review']);
  } finally { en.done(); }
});

test('设置的子页面（同步、备份与恢复、积分估值）：没有的部分不画成字「null」', () => {
  const dom = installDom();
  try {
    setLang('zh-Hans');
    const state = blankState();
    // 积分估值那一页是别的模块画的：给全一点的 ctx（改数据、提示、面板都是空的）
    const ctx = { state, local: {}, lang: () => 'zh-Hans', t, back() {}, backLabel: l => l, recoveryArchive: () => null,
      sync: { status: () => ({ on: false }) }, on: () => () => {}, onChange: () => () => {}, today: () => '2026-12-03', layout: () => 'phone',
      mutate: fn => fn(state), setSetting() {}, setLocal() {}, toast() {}, sheet() { return { el: new Element('dialog'), body: new Element('div'), close() {} }; },
      confirm: async () => false, navigate() {}, replaceHash() {}, guard() {} };
    for (const sub of ['sync', 'data', 'values']) {
      const main = new Element('section');
      settings.render(main, { name: 'settings', sub }, ctx);
      assert.ok(main.children.length && !text(main).includes('null'), sub);
    }
  } finally { dom.restore(); }
});

test('关于：持有范围按周分轮、每天续跑、未关联产品明说、开卡开户奖励不跟着改；定时任务装没装这里看不到（不猜），要推送发布才更新；三种语言', () => {
  for (const [lang, keys] of [['zh-Hans', ['每周', '每天', '未关联', 'APY', '看不到', 'node tools/benefits-install.mjs status', 'GitHub Desktop 推送']],
    ['zh-Hant-TW', ['每週', '每天', '未連結', 'APY', '看不到', '終端機', 'GitHub Desktop 推送']], ['en', ['weekly round', 'daily batches', 'Unlinked', 'APYs', "can't see", 'Terminal', 'push in GitHub Desktop']]]) {
    const env = setup({ lang });
    try {
      const about = secOf(env.main, 'about');
      const check = about.querySelector('.set-check');
      const lines = check.querySelectorAll('p').map(text);
      assert.deepEqual(check.querySelectorAll('p').map(p => p.dataset.k), ['set.checkHow', 'set.checkTask', 'set.checkPush'], lang);
      const all = lines.join('\n');
      for (const k of keys) assert.ok(all.includes(k), `${lang}：${k}`);
      assert.ok(!/已安装|已经装好|已裝好|已經裝好|Installed/.test(all), '不说装好了：网页 App 不知道');
      const order = about.querySelectorAll('p').map(text);
      assert.ok(order.indexOf(text(about.querySelector('.set-catalog'))) < order.indexOf(lines[0]), '在资料那一句下面');
    } finally { env.done(); }
  }
});

test('名称：卡和账户显示自己起的名字还是官方名称（同步的设置 names；选回自己起的就删掉这一项），下面说一句关掉的照旧写当时记的', async () => {
  const env = setup();
  try {
    const sec = secOf(env.main, 'names');
    const btns = sec.querySelectorAll('button');
    assert.deepEqual(btns.map(b => [b.textContent, b.attrs['aria-pressed']]), [['自己起的', 'true'], ['官方名称', 'false']]);
    assert.match(footOf(env.main, 'names'), /关掉的卡和账户照旧写当时记的名字/);
    await btns[1].fire('click');
    assert.deepEqual(env.calls.at(-1), ['setting', 'names', 'official']);
    assert.equal(btns[1].attrs['aria-pressed'], 'true', '就地换样子');
    await btns[0].fire('click');
    assert.deepEqual(env.calls.at(-1), ['setting', 'names', undefined]);
  } finally { env.done(); }
});
