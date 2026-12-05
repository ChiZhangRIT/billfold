// 最近删除（views/deleted.js）在假 DOM 里：两组（信用卡、银行账户）和顺序（各自新删的在前）、每一行的卡面 / 银行方块（装饰）、名字（卡用列表上的短名）、
// 尾号、删除的时间、跟着卡回来的福利记录；「恢复」（读屏念名字、焦点给下一行、别的设备已经恢复了只说一声）；什么都没删过时淡淡的垃圾桶 + 一句话。
// 全是编的数据（演示数据 + 资料库换成编的几张卡）
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { blankState, deletedRecord, restoredRecord } from '../src/core/store.js';
import { useCatalog } from '../src/core/catalog.js';
import { fmtWhen } from '../src/core/dates.js';
import { setLang, t } from '../src/i18n.js';
import * as deleted from '../src/views/deleted.js';
import { Element, all, installDom } from './helpers/dom.mjs';
import { demoState, demoCatalog } from './fixtures/demo.mjs';

useCatalog(demoCatalog);
after(() => { useCatalog(); setLang('zh-Hans'); });

const text = el => (el ? el.textContent : null);
const cls = (el, c) => (el.className || el.attrs.class || '').split(' ').includes(c);
const T0 = 1793491200000;              // 演示数据的时间（2026-11-01）

/** 演示数据再删掉一张连着资料库、记过福利的卡（没写名字：显示资料库的短名），两个账户（一个没写银行） */
function moreDeleted() {
  const s = demoState();
  s.data.cards.c_demo_brilliant = deletedRecord(s.data.cards.c_demo_brilliant, T0 + 9000);
  s.data.accounts.a_demo_sofi = deletedRecord(s.data.accounts.a_demo_sofi, T0 + 8000);
  s.data.accounts.a_demo_nobank = deletedRecord({ ...s.data.accounts.a_demo_chase_sav, id: 'a_demo_nobank', name: 'Rainy Day Fund', bank: '', ending: '' }, T0 + 9500);
  return s;
}
function setup({ state = moreDeleted(), lang = 'zh-Hans' } = {}) {
  const dom = installDom();
  setLang(lang);
  const env = { dom, state, toasts: [], restored: [] };
  env.ctx = {
    t, lang: () => lang, get state() { return env.state; }, back() {},
    toast: (msg, o = {}) => env.toasts.push({ msg, ...o }),
    restore: (c, id) => { env.restored.push([c, id]); env.state.data[c][id] = restoredRecord(env.state.data[c][id]); },
  };
  env.main = new Element('section');
  deleted.render(env.main, { name: 'deleted' }, env.ctx);
  env.done = () => dom.restore();
  return env;
}
const rowsOf = main => main.querySelectorAll('.del-sec').map(sec => ({
  h: text(sec.querySelector('h2')),
  rows: sec.querySelectorAll('li').map(li => [text(li.querySelector('.del-name')), ...li.querySelectorAll('.del-sub').map(text)]),
}));

test('最近删除：信用卡、银行账户两组，各自新删的在前；名字（卡用资料库的短名，和列表上一样）、尾号（账户先写银行）、什么时候删的、跟着卡回来的福利记录', () => {
  const env = setup();
  try {
    const { main } = env;
    assert.equal(text(main.querySelector('.nb-title')), '最近删除');
    assert.equal(text(main.querySelector('.del-lead')), t('deleted.lead'));
    const when = ms => fmtWhen(ms, 'zh-Hans');
    assert.deepEqual(rowsOf(main), [
      { h: '信用卡', rows: [
        ['Marriott Brilliant', `…1008 · ${when(T0 + 9000)}`, '记过的 6 笔福利会一起回来'],
        ['Lakeside Cash Card', `…3030 · ${when(T0 + 500)}`],
      ] },
      { h: '银行账户', rows: [
        ['Rainy Day Fund', when(T0 + 9500)],
        ['Checking & Savings', `SoFi · …6003 · ${when(T0 + 8000)}`],
      ] },
    ]);
    // 左边：卡面的小图、银行的小方块，都是装饰（旁边写着名字），读屏不念
    const lis = main.querySelectorAll('li');
    assert.ok(cls(lis[0].children[0], 'cface-mini') && cls(lis[1].children[0], 'cface-mini'));
    assert.ok(cls(lis[1].children[0], 'closed'), '删掉的是一张已关的卡：卡面是灰的');
    assert.ok(cls(lis[2].children[0], 'btile-sm') && cls(lis[3].children[0], 'btile-sm'));
    assert.ok(lis.every(li => li.children[0].attrs['aria-hidden'] === 'true'));
    assert.equal(text(lis[3].children[0]), 'SoFi');
    assert.equal(text(lis[2].children[0]), 'RD', '没写银行：用账户名的头两个字母，不是问号');
    // 每一行一个「恢复」，读屏念出是哪一项
    const buttons = all(main, el => el.tag === 'button' && cls(el, 'small'));
    assert.deepEqual(buttons.map(b => [text(b), b.attrs['aria-label']]), [
      ['恢复', '恢复「Marriott Brilliant」'], ['恢复', '恢复「Lakeside Cash Card」'], ['恢复', '恢复「Rainy Day Fund」'], ['恢复', '恢复「Checking & Savings」'],
    ]);
    assert.ok(!text(main).includes('null') && !text(main).includes('undefined'));
  } finally { env.done(); }
});

test('恢复：交给 ctx.restore；焦点先给同一组的下一行（最后一行给上一行，整组没了给标题）；别的设备已经恢复了只说一声', async () => {
  const env = setup();
  try {
    const { main } = env;
    const btn = name => all(main, el => el.tag === 'button' && el.attrs['aria-label'] === `恢复「${name}」`)[0];
    await btn('Marriott Brilliant').fire('click');
    assert.deepEqual(env.restored, [['cards', 'c_demo_brilliant']]);
    assert.equal(env.dom.doc.activeElement, btn('Lakeside Cash Card'), '焦点给同一组的下一行（重画后 app 按 data-fid 放回）');
    assert.equal(env.dom.doc.activeElement.dataset.fid, 'del-cards-c_demo_deleted');
    await btn('Checking & Savings').fire('click');
    assert.equal(env.dom.doc.activeElement, btn('Rainy Day Fund'), '最后一行：给上一行');
    // 页面还没重画，Marriott Brilliant 已经恢复了（同步拉下来的）：不再恢复一遍，说一声
    await btn('Marriott Brilliant').fire('click');
    assert.equal(env.restored.length, 2);
    assert.deepEqual(env.toasts.at(-1), { msg: t('deleted.block.gone', { name: 'Marriott Brilliant' }), ms: 8000 });
  } finally { env.done(); }
  // 一组只剩一行：恢复以后焦点给标题
  const one = demoState();
  const env2 = setup({ state: one });
  try {
    const title = env2.main.querySelector('.nb-title');
    assert.deepEqual([title.tabIndex, title.dataset.fid], [-1, 'del-title']);
    await all(env2.main, el => el.tag === 'button' && cls(el, 'small'))[0].fire('click');
    assert.deepEqual(env2.restored, [['cards', 'c_demo_deleted']]);
    assert.equal(env2.dom.doc.activeElement, title);
  } finally { env2.done(); }
});

test('什么都没删过：淡淡的垃圾桶 + 一句话，下面一小行说明；没有分组、没有按钮', () => {
  const env = setup({ state: blankState() });
  try {
    const empty = env.main.querySelector('.del-empty');
    assert.ok(empty && cls(empty, 'empty'));
    assert.ok(cls(empty.children[0], 'ic-trash'));
    assert.equal(empty.children[0].attrs['aria-hidden'], 'true');
    assert.deepEqual(empty.querySelectorAll('p').map(text), ['没有删掉的卡和账户。', t('deleted.lead')]);
    assert.equal(env.main.querySelectorAll('.del-sec').length, 0);
    assert.equal(all(env.main, el => el.tag === 'button' && cls(el, 'small')).length, 0);
  } finally { env.done(); }
  // 卡、账户都删过又都恢复了：一样是空的
  const s = moreDeleted();
  for (const c of ['cards', 'accounts']) for (const r of Object.values(s.data[c])) if (r.deleted) s.data[c][r.id] = restoredRecord(r);
  const env2 = setup({ state: s });
  try { assert.ok(env2.main.querySelector('.del-empty')); } finally { env2.done(); }
});

test('最近删除的繁体（台湾）和英文；没名字、也不在资料库里的卡写「未命名信用卡」', () => {
  const s = moreDeleted();
  s.data.cards.c_blank = deletedRecord({ ...s.data.cards.c_demo_store, id: 'c_blank', name: '', product: '', issuer: '', ending: '' }, T0 + 9900);
  const tw = setup({ state: s, lang: 'zh-Hant-TW' });
  try {
    assert.deepEqual(rowsOf(tw.main).map(g => g.h), ['信用卡', '銀行帳戶']);
    assert.deepEqual(rowsOf(tw.main)[0].rows[0], ['未命名信用卡', fmtWhen(T0 + 9900, 'zh-Hant-TW')]);
    assert.equal(rowsOf(tw.main)[0].rows[1][2], '記過的 6 筆福利會一起回來');
    assert.equal(all(tw.main, el => el.tag === 'button' && cls(el, 'small'))[0].attrs['aria-label'], '還原「未命名信用卡」');
  } finally { tw.done(); }
  const en = setup({ state: s, lang: 'en' });
  try {
    assert.equal(text(en.main.querySelector('.nb-title')), 'Recently Deleted');
    assert.deepEqual(rowsOf(en.main)[0].rows.map(r => r[0]), ['Untitled card', 'Marriott Brilliant', 'Lakeside Cash Card']);
    assert.equal(rowsOf(en.main)[0].rows[1][2], 'Its 6 logged benefits come back with it');
    assert.ok(rowsOf(en.main)[1].rows[1][1].endsWith(fmtWhen(T0 + 8000, 'en')));
  } finally { en.done(); }
  const empty = setup({ state: blankState(), lang: 'en' });
  try { assert.equal(text(empty.main.querySelector('.del-empty').querySelector('p')), 'No deleted cards or accounts.'); } finally { empty.done(); }
});

test('恢复以前看看现在是不是已经有一样的（名字、尾号、日期都一样：多半是删掉以后又导入了一次）：先问，点「仍然恢复」才恢复；没有一样的不问', async () => {
  const s = moreDeleted();
  // 删掉以后又导入了一次：现在有一张一样的 Marriott Brilliant（同一张资料库的卡、尾号、日期）
  s.data.cards.c_again = { ...s.data.cards.c_demo_brilliant, id: 'c_again' };
  delete s.data.cards.c_again.deleted; delete s.data.cards.c_again.deletedAt;
  const env = setup({ state: s });
  const asked = [];
  let answer = false;
  env.ctx.confirm = async (o) => { asked.push(o); return answer; };
  try {
    const btn = id => env.main.querySelectorAll('button').find(b => b.attrs['aria-label'] === t('deleted.restoreName', { name: id }));
    await btn('Marriott Brilliant').fire('click');
    await new Promise(r => setTimeout(r, 0));
    assert.equal(asked.length, 1, '先问');
    assert.deepEqual([asked[0].title, asked[0].confirmLabel], ['恢复「Marriott Brilliant」？', '仍然恢复']);
    assert.ok(asked[0].message.includes('Blue Cash Everyday American Express Aspire Card …1008') || asked[0].message.includes('…1008'), '说出现在那一条是哪张');
    assert.deepEqual(env.restored, [], '没点「仍然恢复」：不恢复');
    answer = true;
    await btn('Marriott Brilliant').fire('click');
    await new Promise(r => setTimeout(r, 0));
    assert.deepEqual(env.restored, [['cards', 'c_demo_brilliant']]);
    // 没有一样的：不问，直接恢复
    await btn('Lakeside Cash Card').fire('click');
    await new Promise(r => setTimeout(r, 0));
    assert.equal(asked.length, 2);
    assert.deepEqual(env.restored.at(-1), ['cards', 'c_demo_deleted']);
  } finally { env.done(); }
});
