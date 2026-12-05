// 设置 → 备份与恢复 →「从 Notion 导入」（views/data.js）在假 DOM 里：一节的说明和按钮（藏起来的多选文件框）、选了两张表以后的确认面板
// （认出了几个、要加几条、跳过几条、连上 / 没连上资料库的卡、认不出的格子和文件）、导入后的数据和撤销提示、已经有的跳过、
// 一个也认不出 / 读不了文件只弹提示、面板开着时数据变了重新算、离开这一页关面板、繁体和英文。
// CSV 全是编的（名字、尾号、日期、银行都是编的），资料库换成编的两张卡；面板是假的（ctx.sheet 记下内容和按钮）
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { blankState, normalizeState, deletedRecord } from '../src/core/store.js';
import { useCatalog } from '../src/core/catalog.js';
import { readNotion, applyImport } from '../src/core/notion.js';
import { setLang, t } from '../src/i18n.js';
import { dataPage } from '../src/views/data.js';
import { Element, all, find, installDom } from './helpers/dom.mjs';

const P = (id, issuer, name, short, f = {}) => ({
  id, issuer, name, short, network: 'visa', kind: 'personal', fee: 0, program: 'cash', face: ['#445566', '#223344'],
  earn: [{ rate: 1, cats: ['other'] }], benefits: [], perks: [], sources: [], verified: '', asOf: '2026-06', ...f,
});
useCatalog([
  P('x-peak', 'amex', 'Comet Orbit American Express Peak Card', 'Comet Peak', { fee: 400 }),
  P('x-harbor', 'chase', 'Chase Harbor Plus Card', 'Harbor Plus', { fee: 95 }),
]);
after(() => { useCatalog(); setLang('zh-Hans'); });

// 账户表：Safe to Close 这种算出来的列不读；第 3 行的状态、日期认不出；第 4 行是空行（不管）；第 5 行有内容没名字（提醒、不导入）
const ACCOUNTS_CSV = [
  'Account Name,Bank,Status,Open Date,Close Date,APY / 利率,Bonus & Requirements,Strategy & Notes,Safe to Close',
  'Sample Saving (...0101),Maple Bank,正常持有,"March 9, 2024",,4.25% APY,—,,🟢 已满 180 天',
  'Everyday Checking (...0202),River Bank,等待奖励入账,2026/10/15,,0.00%,"$250 (要求: 60天内存入$3,000)",,⏳',
  'Odd Account (...0606),Elm Bank,maybe?,someday,,,,,',
  ',,,,,,,,',
  ',Ghost Bank,正常持有,2024-01-01,,,,,',
].join('\r\n');
// 卡表：两张连得上资料库（一张是 AU），两张连不上；第 4 行的状态、年费认不出
const CARDS_CSV = [
  'Card Name,Bank,Status,Open Date,Close Date,Annual Fee ($),Chase 5/24,Bonus & Requirements,Strategy & Notes',
  'Comet Orbit American Express Peak Card (...31000),American Express,正常持卡,"June 3, 2025",,400,🟢,120k Comet Points (要求: Spend $5000 in first 6 months),',
  'Chase Harbor Plus (...1212) [AU],Chase,正常持卡,2025/02/14,,0,🟡,—,AU card for family',
  'Mystery Store Card (...1414),Synchrony,已关卡,3/4/2020,5/6/2021,$39,,,',
  'Zephyr Platinum (...1616),Some Bank,🙃,,,abc,,,',
].join('\n');
const ID_A = '0123456789abcdef0123456789abcdef', ID_C = 'fedcba9876543210fedcba9876543210';
const file = (name, text) => ({ name, text: async () => text });
const ACCOUNTS = file(`Bank Accounts ${ID_A}.csv`, ACCOUNTS_CSV);
const CARDS = file(`Credit Cards ${ID_C}.csv`, CARDS_CSV);
const T0 = 1_800_000_000_000;

const text = el => (el ? el.textContent : null);
const settle = () => new Promise(r => setTimeout(r, 0));
const cls = (el, c) => (el.className || el.attrs.class || '').split(' ').includes(c);

/** 假的 ctx：state 是普通的对象（mutate 直接改它）；sheet 记下内容、按钮、关没关 */
function setup({ state = blankState(), lang = 'zh-Hans' } = {}) {
  const dom = installDom();
  setLang(lang);
  const env = { dom, state, toasts: [], sheets: [], mutations: [] };
  env.ctx = {
    t, lang: () => lang, today: () => '2026-12-03', get state() { return env.state; }, local: {}, setLocal() {}, back() {}, recoveryArchive: () => null,
    toast: (msg, o = {}) => env.toasts.push({ msg, ...o }),
    confirm: async () => false,
    mutate: (fn, opts) => { env.mutations.push(opts || {}); return fn(env.state); },
    sheet(content, opts = {}) {
      const s = { el: new Element('dialog'), body: new Element('div'), opts, open: true, foot: opts.foot || [],
        close() { if (!s.open) return; s.open = false; if (opts.onClose) opts.onClose(); }, tryClose() { s.close(); }, setTitle() {} };
      const node = typeof content === 'function' ? content(s) : content;
      if (node) s.body.append(node);
      env.sheets.push(s);
      return s;
    },
  };
  env.main = new Element('section');
  env.handle = dataPage(env.main, { name: 'settings', sub: 'data' }, env.ctx);
  env.picker = find(env.main, el => el.tag === 'input' && el.attrs.accept === '.csv,text/csv');
  env.pick = async (...files) => { env.picker.files = files; await env.picker.fire('change'); await settle(); return env.sheets.at(-1) || null; };
  env.done = () => { if (env.handle && env.handle.cleanup) env.handle.cleanup(); dom.restore(); };
  return env;
}
/**
 * 面板里看得到的东西：第一句、几个数（标签 → 值）、每一组的标题和每一行（名字、下面一小行、要人看的几句、下拉框现在选的）、每一组下面那句
 * @param {any} s
 */
function look(s) {
  const secs = s.body.querySelectorAll('section').filter(x => x.querySelector('h2'));
  const sel = (li, c) => { const el = li.querySelector('.' + c); if (!el) return null; const o = el.querySelectorAll('option').find(x => x.selected); return o ? text(o) : null; };
  return {
    lead: text(s.body.querySelector('#nt-lead')),
    facts: s.body.querySelectorAll('.fact').map(f => [text(f.querySelector('dt')), text(f.querySelector('dd'))]),
    secs: secs.map(x => ({
      h: text(x.querySelector('h2')),
      rows: x.querySelectorAll('.rec-row').map(li => ({
        title: text(li.querySelector('.rec-title')), sub: text(li.querySelector('.rec-sub') || li.querySelector('.small')),
        lines: li.querySelector('.imp-lines') ? li.querySelector('.imp-lines').querySelectorAll('li').map(text) : [], prod: sel(li, 'imp-prod'), act: sel(li, 'imp-act'),
      })),
      foot: text(x.querySelector('.group-foot')),
    })),
  };
}
/** 一行（按名字找） @param {any} v @param {string} title */
const rowOf = (v, title) => v.secs.flatMap(x => x.rows).find(r => r.title === title);
/** 换一行的下拉框（做法 / 连哪张资料库的卡） @param {any} s @param {string} title @param {string} c @param {string} value */
async function choose(s, title, c, value) {
  const li = s.body.querySelectorAll('.rec-row').find(x => text(x.querySelector('.rec-title')) === title);
  const el = li.querySelector('.' + c);
  el.value = value;
  await el.fire('change');
  await settle();
}

test('「从 Notion 导入」一节在「从备份恢复」下面：怎么从 Notion 导出、两列不用导；「选择 CSV 文件…」点的是藏起来的多选文件框', async () => {
  const env = setup();
  try {
    const { main } = env;
    assert.deepEqual(all(main, el => el.tag === 'h2').map(text), ['备份', '从备份恢复', '从 Notion 导入']);
    const sec = all(main, el => el.tag === 'section').find(s => text(s.querySelector('h2')) === '从 Notion 导入');
    assert.ok(text(sec).includes('⋯ → Export → Markdown & CSV'), '说了在 Notion 里怎么导出');
    assert.ok(text(sec).includes('Safe to Close') && text(sec).includes('Chase 5/24'), '说了算出来的两列不用导');
    const btn = find(sec, el => el.tag === 'button');
    assert.equal(text(btn), '选择 CSV 文件…');
    assert.equal(btn.dataset.fid, 'dt-notion', '导入以后焦点能放回它');
    assert.deepEqual([env.picker.hidden, env.picker.attrs.multiple, env.picker.attrs.type], [true, '', 'file'], '藏起来的、能多选的文件框');
    assert.equal(env.picker.parent.parent, sec, '在这一节里');
    await btn.fire('click');
    assert.equal(env.picker.clicks, 1);
    assert.equal(find(main, el => el.tag === 'input' && el.attrs.type === 'file').attrs.accept, '.json,application/json', '第一个文件框还是从备份恢复的');
    assert.ok(!text(main).includes('null'));
  } finally { env.done(); }
});

test('选了两张表：面板里逐条列出——Notion 里的名字、连上资料库的哪张（下拉框能改）、要人看的（认不出的格子、资料库里没有）；上面是要做什么的几个数；焦点在「导入」', async () => {
  const env = setup();
  try {
    const s = await env.pick(ACCOUNTS, CARDS);
    assert.ok(s && s.open);
    assert.equal(s.opts.title, '从 Notion 导入');
    assert.equal(s.opts.wide, true, '宽的面板：一行里有下拉框');
    assert.equal(s.el.attrs['aria-describedby'], 'nt-lead', '读屏打开面板先念第一句');
    const v = look(s);
    assert.equal(v.lead, '认出了 3 个账户、4 张信用卡。');
    assert.deepEqual(v.facts, [['新增', '7'], ['不导入', '0']], '没有已经有的、最近删除里的：只有新增、不导入');
    assert.deepEqual(v.secs.map(x => x.h), ['要加的信用卡（4）', '要加的银行账户（3）', '没有名字的行（1）']);
    assert.deepEqual(rowOf(v, 'Comet Orbit American Express Peak Card'), {
      title: 'Comet Orbit American Express Peak Card', sub: '…31000 · 资料库：Comet Peak', lines: [], prod: 'Comet Peak（认出来的）', act: '导入' });
    assert.deepEqual(rowOf(v, 'Chase Harbor Plus'), { title: 'Chase Harbor Plus', sub: '…1212 · AU 副卡 · 资料库：Harbor Plus', lines: [], prod: 'Harbor Plus（认出来的）', act: '导入' });
    assert.deepEqual(rowOf(v, 'Mystery Store Card'), { title: 'Mystery Store Card', sub: '…1414 · 已关卡', lines: ['资料库里没有：存成自己填的卡'], prod: '不关联资料库', act: '导入' });
    assert.deepEqual(rowOf(v, 'Zephyr Platinum').lines, ['状态「🙃」', '年费「abc」', '资料库里没有：存成自己填的卡']);
    assert.deepEqual(rowOf(v, 'Odd Account').lines, ['开户 / 开卡日期「someday」', '状态「maybe?」']);
    assert.equal(rowOf(v, 'Everyday Checking').sub, '…0202 · River Bank');
    assert.deepEqual(v.secs[2].rows.map(r => [r.title, r.sub]), [['Bank Accounts 第 5 行', '有内容但没有名字，没有导入']]);
    // 卡面的小图、银行的方块是装饰（读屏不念）
    const faces = s.body.querySelectorAll('.cface');
    assert.equal(faces.length, 4);
    assert.ok(faces.every(f => f.attrs['aria-hidden'] === 'true'));
    assert.ok(cls(faces[2], 'closed'), '关了的卡是灰的');
    const [cancel, go] = s.foot;
    assert.deepEqual([text(cancel), text(go), go.hidden], ['取消', '导入', false]);
    assert.equal(env.dom.doc.activeElement, go);
    assert.equal(env.mutations.length, 0, '确认之前什么也不写');
    await cancel.fire('click');
    assert.equal(s.open, false);
    assert.deepEqual([Object.keys(env.state.data.cards).length, Object.keys(env.state.data.accounts).length], [0, 0], '取消了就不导入');
  } finally { env.done(); }
});

test('「导入」：写进数据（新 id；官方名字存成空的；年费写了多少存多少；要求只存括号里那句、不另存 Notion 原文；AU、开户奖励），撤销提示说做了什么，面板关上', async () => {
  const env = setup();
  try {
    const s = await env.pick(ACCOUNTS, CARDS);
    await s.foot[1].fire('click');
    assert.equal(s.open, false);
    assert.deepEqual(env.mutations, [{ undoLabel: '从 Notion 导入：新增 7 条' }]);
    const cards = Object.values(env.state.data.cards), accounts = Object.values(env.state.data.accounts);
    assert.deepEqual([cards.length, accounts.length], [4, 3]);
    assert.ok(cards.every(c => /^c_/.test(c.id)) && accounts.every(a => /^a_/.test(a.id)));
    const by = e => cards.find(c => c.ending === e);
    assert.deepEqual([by('31000').product, by('31000').name, by('31000').fee, by('31000').sub.spend, by('31000').sub.paid], ['x-peak', '', 400, 5000, ''],
      '名字就是资料库的：存空的；年费 400 照写（不改成跟着资料库）；到账没有：待确认');
    assert.deepEqual([by('31000').sub.offer, by('31000').sub.req, by('31000').sub.terms, by('31000').src], ['120k Comet Points', 'Spend $5000 in first 6 months', undefined, null],
      '要求不带「要求：」；导入只做一次，不另存整行、条件原文');
    assert.deepEqual([by('1212').product, by('1212').name, by('1212').au, by('1212').fee], ['x-harbor', '', true, 0]);
    assert.deepEqual([by('1414').product, by('1414').name, by('1414').status, by('1414').fee], ['', 'Mystery Store Card', 'closed', 39]);
    const pending = accounts.find(a => a.ending === '0202');
    assert.deepEqual([pending.name, pending.status, pending.bonus.amount, pending.bonus.days, pending.bonus.paid], ['Everyday Checking', 'pending', 250, 60, 'no']);
    assert.ok(!accounts.some(a => a.bank === 'Ghost Bank'), '没有名字的那一行没导入');
    assert.equal(env.toasts.length, 0, '提示由 app 按 undoLabel 弹（带「撤销」）');
    // 导入自己的那次修改：关上的面板不再重新算
    env.handle.onChange({ source: 'local' });
    assert.equal(look(s).lead, '认出了 3 个账户、4 张信用卡。');
  } finally { env.done(); }
});

test('导入前改选择：卡换连别的资料库的卡、改成不关联，一行选「不导入」；数也跟着变，焦点回到那个下拉框', async () => {
  const env = setup();
  try {
    const s = await env.pick(ACCOUNTS, CARDS);
    await choose(s, 'Chase Harbor Plus', 'imp-prod', '');
    assert.equal(env.dom.doc.activeElement.dataset.fid, s.body.querySelectorAll('.imp-prod')[1].dataset.fid, '重画以后焦点回到同一个下拉框');
    await choose(s, 'Mystery Store Card', 'imp-prod', 'x-peak');
    await choose(s, 'Zephyr Platinum', 'imp-act', 'skip');
    const v = look(s);
    assert.deepEqual([rowOf(v, 'Chase Harbor Plus').prod, rowOf(v, 'Mystery Store Card').prod], ['不关联资料库', 'Comet Peak']);
    assert.deepEqual([rowOf(v, 'Zephyr Platinum').act, rowOf(v, 'Zephyr Platinum').prod], ['不导入', null], '不导入的不用选连哪张');
    assert.deepEqual(v.facts, [['新增', '6'], ['不导入', '1']]);
    await s.foot[1].fire('click');
    const cards = Object.values(env.state.data.cards);
    const by = e => cards.find(c => c.ending === e);
    assert.deepEqual([by('1212').product, by('1212').name], ['', 'Chase Harbor Plus'], '不关联：名字照 Notion 写的');
    assert.deepEqual([by('1414').product, by('1414').name], ['x-peak', 'Mystery Store Card']);
    assert.equal(by('1616'), undefined);
  } finally { env.done(); }
});

test('已经有的（名字、尾号、日期一样；连着同一张资料库的卡也算）：「已经有了」一组，只补空着的（要求、年费……）；没什么可补的就「不导入」；都已经有了只剩「关闭」', async () => {
  const state = normalizeState({ v: 2, data: {
    accounts: { a_mine: { id: 'a_mine', name: 'sample  saving', ending: '…0101', openDate: '2024-03-09', updatedAt: T0, bonus: { paid: '' } } },
    cards: { c_mine: { id: 'c_mine', product: 'x-peak', name: '', ending: '31000', openDate: '2025-06-03', updatedAt: T0, sub: { paid: '' } } },
  } });
  const env = setup({ state });
  try {
    const s = await env.pick(ACCOUNTS, CARDS);
    const v = look(s);
    assert.equal(v.lead, '认出了 3 个账户、4 张信用卡。', '认出了几个按 CSV 里的算');
    assert.deepEqual(v.facts, [['新增', '5'], ['补上空着的', '1'], ['不导入', '1']]);
    const same = v.secs.find(x => x.h === '已经有了（2）');
    assert.deepEqual(same.rows.map(r => [r.title, r.lines, r.act]), [
      ['Comet Orbit American Express Peak Card', ['能补上：要求、期限（月数）、要消费多少、奖励、年费'], '补上空着的'],
      ['Sample Saving', ['没有要补的'], null],
    ]);
    assert.equal(same.foot, t('imp.sameFoot'));
    await s.foot[1].fire('click');
    assert.equal(env.mutations[0].undoLabel, '从 Notion 导入：新增 5 条、补上 1 条');
    assert.deepEqual([Object.keys(env.state.data.cards).length, Object.keys(env.state.data.accounts).length], [1 + 3, 1 + 2]);
    const mine = env.state.data.cards.c_mine;
    assert.deepEqual([mine.name, mine.fee, mine.sub.offer, mine.sub.req, mine.src], ['', 400, '120k Comet Points', 'Spend $5000 in first 6 months', null], '补上了空着的；名字照旧');
  } finally { env.done(); }
  // 全都已经有了、也没有要补的：说一句，只有「关闭」，焦点在它上面
  const env2 = setup();
  try {
    applyImport(env2.state, readNotion([{ name: `Bank Accounts ${ID_A}.csv`, text: ACCOUNTS_CSV }, { name: `Credit Cards ${ID_C}.csv`, text: CARDS_CSV }]), {}, T0);
    const s = await env2.pick(ACCOUNTS, CARDS);
    const v = look(s);
    assert.deepEqual(v.facts, [['新增', '0'], ['不导入', '7']]);
    assert.deepEqual(v.secs.map(x => x.h), ['已经有了（7）', '没有名字的行（1）']);
    const [close, go] = s.foot;
    assert.deepEqual([text(close), go.hidden], ['关闭', true]);
    assert.equal(env2.dom.doc.activeElement, close);
  } finally { env2.done(); }
});

test('导入 → 撤销 → 再导入：最近删除里有的那几条默认「恢复原来那一条」，不加第二份；也能选加成新的', async () => {
  const env = setup();
  try {
    let s = await env.pick(CARDS);
    await s.foot[1].fire('click');
    const ids = Object.keys(env.state.data.cards).sort();
    // 撤销导入：导入的几张都软删除了，进了最近删除
    for (const id of ids) env.state.data.cards[id] = deletedRecord(env.state.data.cards[id], T0 + 1);
    s = await env.pick(CARDS);
    const v = look(s);
    assert.deepEqual(v.secs.map(x => x.h), ['最近删除里有（4）']);
    assert.ok(v.secs[0].rows.every(r => r.act === '恢复原来那一条'));
    assert.equal(v.secs[0].foot, t('imp.deletedFoot'));
    assert.deepEqual(v.facts, [['从最近删除恢复', '4'], ['新增', '0'], ['不导入', '0']].sort((a, b) => ['新增', '补上空着的', '从最近删除恢复', '不导入'].indexOf(a[0]) - ['新增', '补上空着的', '从最近删除恢复', '不导入'].indexOf(b[0])));
    await choose(s, 'Zephyr Platinum', 'imp-act', 'add');
    await s.foot[1].fire('click');
    assert.equal(env.mutations.at(-1).undoLabel, '从 Notion 导入：新增 1 条、恢复 3 条');
    const live = Object.values(env.state.data.cards).filter(c => !c.deleted);
    assert.equal(live.length, 4, '没有多出一份');
    assert.deepEqual(live.filter(c => ids.includes(c.id)).length, 3, '恢复的是原来那几条（同样的 id）');
  } finally { env.done(); }
});

test('认不出的文件列在面板里；一个也认不出（不是 Notion 的表、没解压）只弹提示、不开面板；读文件出错弹提示', async () => {
  const env = setup();
  try {
    const s = await env.pick(CARDS, file('Tasks 11112222333344445555666677778888.csv', 'Name,Tags\nWater plants,home\n'));
    const v = look(s);
    assert.equal(v.lead, '认出了 0 个账户、4 张信用卡。', '少选了账户表：看得出来');
    assert.deepEqual(v.secs.at(-1), { h: '没认出来的文件（1）', rows: [{ title: 'Tasks.csv', sub: null, lines: [], prod: null, act: null }], foot: t('notion.unknownFoot') }, '文件名去掉了 Notion 加的那串 id');
    s.close();
    assert.equal(await env.pick(file('notes.csv', 'Foo,Bar\n1,2\n'), file('Export.zip', 'PK\u0003\u0004…')), s, '没开新的面板');
    assert.deepEqual(env.toasts.at(-1), { msg: t('notion.none'), ms: 10000 });
    assert.ok(t('notion.none').includes('zip'), '提醒先解压');
    await env.pick(file('x.csv', ''), { name: 'locked.csv', text: async () => { throw new Error('denied'); } });
    assert.deepEqual(env.toasts.at(-1), { msg: '没能读这些文件，请再试一次。', ms: 8000 });
    assert.equal(env.sheets.length, 1);
    assert.equal(env.mutations.length, 0);
    assert.equal(env.picker.value, '', '选过的文件清掉：同一个文件改了再选一次也会触发');
  } finally { env.done(); }
});

test('「….csv」和「…_all.csv」一起选了：重复的行只算一次（不算「已经有了」）、数里写着几行重复', async () => {
  const env = setup();
  try {
    const twice = await env.pick(file(`Credit Cards ${ID_C}.csv`, CARDS_CSV), file(`Credit Cards ${ID_C}_all.csv`, CARDS_CSV));
    const v = look(twice);
    assert.equal(v.lead, '认出了 0 个账户、4 张信用卡。');
    assert.deepEqual(v.facts, [['新增', '4'], ['不导入', '0'], ['选的文件里重复的行', '4']]);
    assert.deepEqual(v.secs.map(x => x.h), ['要加的信用卡（4）']);
    await twice.foot[1].fire('click');
    assert.equal(Object.keys(env.state.data.cards).length, 4);
  } finally { env.done(); }
});

test('面板开着时数据变了（别的设备同步来了一样的记录）：按现在的数据重新算；一条也不用做了只剩「关闭」，焦点挪过去', async () => {
  const env = setup();
  try {
    const s = await env.pick(ACCOUNTS, CARDS);
    const go = s.foot[1];
    assert.equal(env.dom.doc.activeElement, go);
    // 账户表已经在别的设备上导入过、同步来了
    applyImport(env.state, readNotion([{ name: `Bank Accounts ${ID_A}.csv`, text: ACCOUNTS_CSV }]), {}, T0);
    env.handle.onChange({ source: 'remote' });
    assert.deepEqual(look(s).facts, [['新增', '4'], ['不导入', '3']]);
    assert.equal(env.dom.doc.activeElement, go, '还有要做的：焦点不动');
    applyImport(env.state, readNotion([{ name: `Credit Cards ${ID_C}.csv`, text: CARDS_CSV }]), {}, T0);
    env.handle.onChange({ source: 'remote' });
    assert.deepEqual(look(s).facts, [['新增', '0'], ['不导入', '7']]);
    assert.deepEqual([go.hidden, text(s.foot[0])], [true, '关闭']);
    assert.equal(env.dom.doc.activeElement, s.foot[0]);
    // 「导入」这时被按到了（按钮藏起来之前就点了）：再查一遍，不重复加
    await go.fire('click');
    assert.equal(env.mutations.length, 0);
    assert.deepEqual(env.toasts.at(-1), { msg: '都已经有了，什么也没加。' });
    assert.deepEqual([Object.keys(env.state.data.cards).length, Object.keys(env.state.data.accounts).length], [4, 3]);
  } finally { env.done(); }
});

test('离开这一页：开着的面板关掉；文件还没读完就离开了不再开面板', async () => {
  const env = setup();
  try {
    const s = await env.pick(ACCOUNTS, CARDS);
    env.handle.cleanup();
    assert.equal(s.open, false);
    env.handle.onChange({ source: 'remote' });           // 关掉以后不再算
  } finally { env.done(); }
  const env2 = setup();
  try {
    let release;
    const slow = { name: 'Credit Cards.csv', text: () => new Promise(r => { release = () => r(CARDS_CSV); }) };
    env2.picker.files = [slow];
    await env2.picker.fire('change');
    env2.handle.cleanup();
    release();
    await settle();
    assert.equal(env2.sheets.length, 0);
  } finally { env2.done(); }
});

test('繁体（台湾）和英文：一节、面板、提示的叫法（匯入、檔案、帳戶、第幾列）', async () => {
  const tw = setup({ lang: 'zh-Hant-TW' });
  try {
    assert.ok(all(tw.main, el => el.tag === 'h2').map(text).includes('從 Notion 匯入'));
    assert.ok(find(tw.main, el => el.tag === 'button' && text(el) === '選擇 CSV 檔案…'));
    const s = await tw.pick(ACCOUNTS, CARDS);
    const v = look(s);
    assert.equal(v.lead, '認出了 3 個帳戶、4 張信用卡。');
    assert.deepEqual(v.facts, [['新增', '7'], ['不匯入', '0']]);
    assert.deepEqual(v.secs.map(x => x.h), ['要新增的信用卡（4）', '要新增的銀行帳戶（3）', '沒有名稱的列（1）']);
    assert.deepEqual(v.secs[2].rows.map(r => [r.title, r.sub]), [['Bank Accounts 第 5 列', '有內容但沒有名稱，沒有匯入']]);
    assert.equal(rowOf(v, 'Mystery Store Card').prod, '不對應內建資料');
    assert.equal(text(s.foot[1]), '匯入');
    await s.foot[1].fire('click');
    assert.equal(tw.mutations[0].undoLabel, '從 Notion 匯入：新增 7 筆');
  } finally { tw.done(); }
  const en = setup({ lang: 'en' });
  try {
    assert.ok(all(en.main, el => el.tag === 'h2').map(text).includes('Import from Notion'));
    const s = await en.pick(ACCOUNTS, CARDS);
    const v = look(s);
    assert.equal(v.lead, 'Found 3 accounts and 4 cards.');
    assert.equal(rowOf(v, 'Chase Harbor Plus').sub, '…1212 · Authorized user · Catalog: Harbor Plus');
    assert.deepEqual(rowOf(v, 'Odd Account').lines, ['Open date “someday”', 'Status “maybe?”']);
    await s.foot[1].fire('click');
    assert.equal(en.mutations[0].undoLabel, 'Imported from Notion: 7 added');
  } finally { en.done(); }
});
