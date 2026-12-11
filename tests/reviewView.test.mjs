// 需要复核（views/review.js）在假 DOM 里：没有要复核的一句话；几组（奖励到账、年费、资料库的卡、笔记里的建议），在用的在前、关了的收在「已关的（N）」里；
// 每一行的选择点了才改（经过 core/review.js，带撤销的提示），名字是去那张卡 / 那个账户的链接；繁体、英文。全是编的数据
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { normalizeState, blankState } from '../src/core/store.js';
import { useCatalog } from '../src/core/catalog.js';
import { setLang, t } from '../src/i18n.js';
import * as review from '../src/views/review.js';
import { Element, all, find, installDom } from './helpers/dom.mjs';

const DAY = '2026-12-03';
const P = (id, issuer, name, short, f = {}) => ({
  id, issuer, name, short, network: 'visa', kind: 'personal', fee: 0, program: 'ur', face: ['#111111', '#333333'],
  earn: [{ rate: 1, cats: ['other'] }], benefits: [], perks: [], sources: [], verified: '', asOf: '2026-06', ...f,
});
useCatalog([
  P('x-lustre', 'amex', 'Lustre Card from American Express', 'Amex Lustre', { fee: 300 }),
  P('x-drift', 'boa', 'Bank of America Drift Rewards Credit Card', 'Drift Rewards', { formerly: ['BankAmeridrift Rewards'] }),
]);
after(() => { useCatalog(); setLang('zh-Hans'); });

const text = el => (el ? el.textContent : null);
const cls = (el, c) => (el.className || el.attrs.class || '').split(' ').includes(c);
const fid = (root, f) => root.querySelector(`[data-fid="${f}"]`);

/** v1 的几条：推断的已到账（在用的、关了的）、年费跟着资料库、连错的卡、笔记里写着到账的账户 */
function v1() {
  return normalizeState({ app: 'billfold', v: 1, data: {
    cards: {
      c_open: { id: 'c_open', updatedAt: 1, product: 'x-lustre', ending: '1004', openDate: '2025-07-28', sub: { offer: '60k', spend: 6000, months: 6, done: true } },
      c_shut: { id: 'c_shut', updatedAt: 2, product: 'x-drift', name: 'BankAmeridrift Rewards', ending: '2718', status: 'closed', openDate: '2016-02-11', fee: 0, sub: { offer: '$200', done: true } },
    },
    accounts: {
      a_noted: { id: 'a_noted', updatedAt: 3, name: 'Smart Checking', bank: 'River Bank', ending: '2468', openDate: '2026-08-23', bonus: { amount: 500, paid: '' }, notes: '奖励已入账' },
    },
  } });
}
function setup({ state = v1(), lang = 'zh-Hans' } = {}) {
  const dom = installDom();
  setLang(lang);
  const env = { dom, state, navs: [], muts: [], refreshes: 0 };
  env.ctx = {
    t, lang: () => lang, today: () => DAY, get state() { return env.state; }, back: (p) => env.navs.push('back:' + p), backLabel: f => f,
    navigate: (p) => { env.navs.push(p); return true; },
    mutate: (fn, o) => { env.muts.push(o || {}); return fn(env.state); },
    refresh: () => { env.refreshes++; env.mount(); },
  };
  env.mount = () => { env.main = new Element('section'); review.render(env.main, { name: 'review' }, env.ctx); return env.main; };
  env.mount();
  env.done = () => dom.restore();
  return env;
}
const groups = main => main.querySelectorAll('.rv-sec').map(sec => ({
  h: text(sec.querySelector('h2')),
  names: sec.querySelectorAll('.rv-name').map(text),
  closed: text(sec.querySelector('.sec-toggle')),
}));

test('几组：奖励到账、年费、资料库的卡、笔记里的建议；每组在用的在前，关了的收在「已关的（N）」里，点开才列', () => {
  const env = setup();
  try {
    const { main } = env;
    assert.equal(text(main.querySelector('.nb-title')), '需要复核');
    assert.equal(text(main.querySelector('.rv-lead')), t('rev.lead'));
    assert.deepEqual(groups(main), [
      { h: '奖励到账（3）', names: ['Lustre Card from American Express …1004', 'Smart Checking …2468'], closed: '已关的（1）' },
      { h: '年费（1）', names: ['Lustre Card from American Express …1004'], closed: null },
      { h: '资料库的卡（1）', names: [], closed: '已关的（1）' },
      { h: '笔记里的建议（1）', names: ['Smart Checking'], closed: null },
    ]);
    assert.equal(find(main, el => cls(el, 'rv-quote')).textContent, '奖励已入账', '笔记里那一句原样引出来');
    // 点开「已关的」
    fid(main, 'rv-closed-paid').fire('click');
    assert.equal(env.refreshes, 1);
    assert.deepEqual(groups(env.main)[0].names, ['Lustre Card from American Express …1004', 'Smart Checking …2468', 'BankAmeridrift Rewards …2718']);
    fid(env.main, 'rv-closed-paid').fire('click');            // 收回去（只在这次打开 App 里记着）
  } finally { env.done(); }
});

test('点了才改：推断的到账「已到账」（不写日期）、年费「固定为 $300」、资料库的卡「不关联资料库」、建议「采用」；都带撤销的说法', () => {
  const env = setup();
  try {
    let main = env.main;
    // 名字是去那张卡 / 那个账户的链接
    const link = find(main, el => cls(el, 'rv-name') && el.tag === 'a');
    assert.equal(link.attrs.href, '#/c/c_open');
    // 推断的已到账：三种选择
    fid(main, 'rv-c_open-yes').fire('click');
    assert.deepEqual(env.muts.at(-1), { undoLabel: '记成已到账' });
    assert.deepEqual([env.state.data.cards.c_open.sub.paid, env.state.data.cards.c_open.sub.got, env.state.data.cards.c_open.check], ['yes', '', ['fee']]);
    main = env.mount();
    fid(main, 'rv-c_open-fix').fire('click');
    assert.deepEqual([env.muts.at(-1), env.state.data.cards.c_open.fee], [{ undoLabel: '年费固定为 $300' }, 300]);
    main = env.mount();
    fid(main, 'rv-closed-link').fire('click');
    main = env.main;
    fid(main, 'rv-c_shut-drop').fire('click');
    assert.deepEqual([env.state.data.cards.c_shut.product, env.state.data.cards.c_shut.name], ['', 'BankAmeridrift Rewards']);
    main = env.mount();
    const use = find(main, el => el.tag === 'button' && /^采用：/.test(text(el)));
    assert.equal(text(use), '采用：已到账');
    use.fire('click');
    assert.equal(env.state.data.accounts.a_noted.bonus.paid, 'yes');
    main = env.mount();
    assert.deepEqual(groups(main).map(g => [g.h, g.closed]), [['奖励到账（1）', '已关的（1）']], '处理过的都不再列；剩下关了的那张卡的推断到账');
  } finally { env.done(); }
});

test('没有要复核的：一句话；繁体、英文的叫法', () => {
  let env = setup({ state: blankState() });
  try {
    assert.equal(text(find(env.main, el => cls(el, 'rv-empty')).querySelector('p')), '没有要复核的');
  } finally { env.done(); }
  env = setup({ lang: 'zh-Hant-TW' });
  try {
    assert.deepEqual(groups(env.main).map(g => g.h), ['獎勵入帳（3）', '年費（1）', '內建資料的卡（1）', '筆記裡的建議（1）']);
    assert.ok(all(env.main, el => el.tag === 'button').some(b => text(b) === '已入帳'));
  } finally { env.done(); }
  env = setup({ lang: 'en' });
  try {
    assert.deepEqual(groups(env.main).map(g => g.h), ['Bonus received? (3)', 'Annual fee (1)', 'Catalog card (1)', 'Suggestions from notes (1)']);
    assert.equal(text(env.main.querySelector('.nb-title')), 'Needs review');
  } finally { env.done(); }
});

test('奖励的要求（以前的条件原文里有、「要求」里没有的）：一组，在资料库的卡和笔记的建议中间；「补进要求」「去编辑」（焦点给要求）「不用了」；笔记的建议有「编辑笔记」', () => {
  const s = v1();
  s.data.cards.c_req = normalizeState({ app: 'billfold', v: 2, data: { cards: { c_req: { id: 'c_req', updatedAt: 5, name: '编的 Harbor 卡', issuer: 'Harbor Bank', ending: '0505', openDate: '2025-01-02',
    sub: { offer: '50k', terms: '编的：开卡 3 个月内消费 $3,000，用编的推荐链接', paid: 'yes', got: '2025-04-01' } } } } }).data.cards.c_req;
  const env = setup({ state: s });
  try {
    let main = env.main;
    assert.deepEqual(groups(main).map(g => g.h), ['奖励到账（3）', '年费（1）', '资料库的卡（1）', '奖励的要求（1）', '笔记里的建议（1）']);
    const sec = main.querySelectorAll('.rv-sec').find(x => x.dataset.group === 'req');
    assert.equal(text(sec.querySelector('.rv-quote')), '编的：开卡 3 个月内消费 $3,000，用编的推荐链接');
    assert.equal(text(sec.querySelector('.group-foot')), t('rev.foot.req'));
    fid(main, 'rq-c_req-edit').fire('click', { preventDefault() {} });
    assert.equal(env.navs.at(-1), '/c/c_req/edit?focus=req');
    const notes = find(main, el => el.dataset && el.dataset.fid === 'hint-a_noted-paid_yes-notes');
    assert.equal(text(notes), '编辑笔记');
    notes.fire('click', { preventDefault() {} });
    assert.equal(env.navs.at(-1), '/a/a_noted/edit?focus=notes');
    fid(main, 'rq-c_req-use').fire('click');
    assert.deepEqual(env.muts.at(-1), { undoLabel: '补进了要求' });
    assert.deepEqual([env.state.data.cards.c_req.sub.req, env.state.data.cards.c_req.hintsOff], ['编的：开卡 3 个月内消费 $3,000，用编的推荐链接', ['req']]);
    main = env.mount();
    assert.ok(!groups(main).some(g => /奖励的要求/.test(g.h)), '补过了不再列');
  } finally { env.done(); }
});

test('账户只写了要求（旧记录读入时补了「没到账」）：到账待确认，按下的是「不知道」不是「还没到账」；点「还没到账」就是在等入账、这一行去掉', () => {
  const state = v1();
  state.data.accounts.a_req = normalizeState({ app: 'billfold', v: 1, data: { accounts: { a_req: { id: 'a_req', updatedAt: 4, name: '编的 Harbor Savings', bank: 'River Bank', openDate: '2026-06-01', bonus: { req: '编的：存满 $500' } } } } }).data.accounts.a_req;
  assert.equal(state.data.accounts.a_req.bonus.paid, 'no', '旧记录读入时补的');
  const env = setup({ state });
  try {
    assert.deepEqual(['yes', 'no', 'unknown'].map(v => fid(env.main, 'rv-a_req-' + v).getAttribute('aria-pressed')), ['false', 'false', 'true']);
    fid(env.main, 'rv-a_req-no').click();
    env.mount();
    assert.equal(fid(env.main, 'rv-a_req-no'), null, '点了就去掉');
    assert.equal(env.state.data.accounts.a_req.bonus.paid, 'no');
  } finally { env.done(); }
});
