// 界面文案（src/i18n.js + src/strings/*.js）：三种语言的键和 {占位符} 一致、同一个键只在一个文件里、每个文件只用自己的前缀、
// 繁體（台灣）用台灣用語、源码里写死的键都有。查的是所有文案表（别的模块的也查），全是编的示例变量
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { t, setLang, getLang, guessLang, has, listJoin, LANGS, LANG_LABELS, STRINGS, TABLES } from '../src/i18n.js';

const fields = s => [...s.matchAll(/\{(\w+)\}/g)].map(x => x[1]).sort();
/**
 * 函数文案的示例变量：常用的几个给像样的值，别的键一律给 '3'——别的文案文件的函数用到什么变量，这里不用一个个列出来，
 * 漏了变量也不会因为 undefined 误报（要查的是函数本身能不能算出一句完整的话）
 */
const sample = (extra = {}) => new Proxy({ n: 3, v: 'billfold-v1', cards: 2, accounts: 1, usage: 5, name: '测试卡', time: '2026年12月3日 9:30', ...extra },
  { get: (o, k) => (typeof k === 'string' && !(k in o) ? '3' : o[k]) });
const render = (v, lang, vars = sample()) => (typeof v === 'function' ? v(vars, { lang, num: String }) : String(v));
// 每个文案文件的前缀（docs/MODULES.md「文案文件和前缀」）
const PREFIX = { personalOffers: /^mo\./, entitlements: /^ent\./,
  core: /^(common|nav)\./, settings: /^set\./, recovery: /^recovery\./, sync: /^sync(Err)?\./, data: /^(data|backup|deleted|notion)\./,
  cards: /^(card|s524|sub|offer)\./, accounts: /^acct\./, edit: /^edit\./, benefits: /^(ben|per|vch)\./, overview: /^ov\./, earn: /^(earn|cat|val)\./,
  review: /^(rev|imp|src|paid|chg)\./, goals: /^goal\./,
};

test('每个文案文件：三种语言的键完全一样', () => {
  for (const [name, table] of Object.entries(TABLES)) {
    const keys = Object.keys(table['zh-Hans'] || {}).sort();
    for (const lang of LANGS) assert.deepEqual(Object.keys(table[lang] || {}).sort(), keys, `${name} / ${lang}`);
  }
});

test('同一个键不能出现在两个文案文件里（合并时会互相覆盖）', () => {
  const seen = new Map();
  for (const [name, table] of Object.entries(TABLES)) {
    for (const lang of LANGS) {
      for (const key of Object.keys(table[lang] || {})) {
        const was = seen.get(lang + ' ' + key);
        assert.ok(!was || was === name, `${key}（${lang}）同时在 ${was} 和 ${name}`);
        seen.set(lang + ' ' + key, name);
      }
    }
  }
});

test('动态字段 {x} 三种语言一致；每一条都有字；函数文案能用示例变量算出完整的句子', () => {
  for (const key of Object.keys(STRINGS['zh-Hans'])) {
    const vals = LANGS.map(l => STRINGS[l][key]);
    for (const [i, v] of vals.entries()) assert.ok(typeof v === 'string' ? v.length : typeof v === 'function', `${key}（${LANGS[i]}）是空的`);
    const strs = vals.filter(v => typeof v === 'string');
    for (const s of strs) assert.deepEqual(fields(s), fields(strs[0]), key);
    for (const [i, v] of vals.entries()) {
      if (typeof v !== 'function') continue;
      for (const n of [0, 1, 2, 12]) {
        const out = v(sample({ n, cards: n, accounts: n, usage: n }), { lang: LANGS[i], num: String });
        assert.equal(typeof out, 'string', key);
        assert.ok(out.length && !/\{\w+\}|undefined|NaN|null/.test(out), `${key} → ${out}`);
      }
    }
  }
});

test('每个文案文件只用自己的前缀；用得到的几个键都在', () => {
  assert.deepEqual(Object.keys(TABLES).sort(), Object.keys(PREFIX).sort(), '文案文件和 docs/MODULES.md 列的一样');
  for (const [name, table] of Object.entries(TABLES)) for (const key of Object.keys(table['zh-Hans'] || {})) assert.match(key, PREFIX[name], `${name}: ${key}`);
  for (const key of ['common.appName', 'common.restored', 'nav.settings', 'card.untitled', 'acct.untitled', 'deleted.title', 'deleted.block.gone', 'backup.counts', 'recovery.readable', 'syncErr.unknown', 'set.data']) {
    assert.ok(has(key), key);
  }
});

test('t()：替换变量；缺变量保留原样；不认识的键返回键名；不认识的语言退回简体；英文分单复数', () => {
  setLang('zh-Hans');
  assert.equal(t('backup.counts', { cards: 3, accounts: 2, usage: 15 }), '备份里有 3 张信用卡、2 个银行账户、15 笔福利记录。');
  assert.equal(t('deleted.restoreName'), '恢复「{name}」');
  assert.equal(t('no.such.key'), 'no.such.key');
  assert.equal(setLang('fr'), 'zh-Hans');
  assert.equal(getLang(), 'zh-Hans');
  setLang('en');
  assert.equal(t('backup.counts', { cards: 1, accounts: 1, usage: 1 }), 'The backup has 1 credit card, 1 bank account and 1 benefit entry.');
  assert.equal(t('backup.counts', { cards: 4, accounts: 0, usage: 12 }), 'The backup has 4 credit cards, 0 bank accounts and 12 benefit entries.');
  assert.equal(t('deleted.withUses', { n: 1 }), 'Its 1 logged benefit comes back with it');
  assert.equal(t('common.appName'), 'Billfold');
  setLang('zh-Hans');
  assert.equal(t('common.appName'), '钱夹');
});

test('繁體（台灣）用台灣用語：不能是「繁体字 + 大陆用词」（保存、设置、搜索、数据、积分、返现、酒店、账户……）', () => {
  // 左边是不该出现的写法，右边是台湾的说法（只是写给人看的）
  const MAINLAND = { 保存: '儲存', 設置: '設定', 搜索: '搜尋', 數據: '資料', 默認: '預設', 賬: '帳', 信息: '訊息', 軟件: '軟體', 鏈接: '連結', 網絡: '網路',
    屏幕: '螢幕', 積分: '點數', 返現: '現金回饋', 激活: '開卡 / 啟用', 視頻: '影片', 酒店: '飯店' };
  for (const key of Object.keys(STRINGS['zh-Hant-TW'])) {
    const out = render(STRINGS['zh-Hant-TW'][key], 'zh-Hant-TW');
    for (const [bad, good] of Object.entries(MAINLAND)) assert.ok(!out.includes(bad), `${key}：「${bad}」台湾说「${good}」→ ${out}`);
  }
});

test('台灣用語：设置、同步、数据、最近删除这几页的叫法', () => {
  setLang('zh-Hant-TW');
  const want = { 'nav.settings': '設定', 'common.undo': '復原', 'set.theme.light': '淺色', 'set.valuesH': '點數估值', 'nav.accounts': '銀行帳戶',
    'sync.renew': '更換權杖', 'sync.repo': '儲存庫', 'set.dataH': '資料', 'set.data': '備份與還原', 'deleted.restore': '還原', 'deleted.sec.accounts': '銀行帳戶',
    'backup.download': '匯出備份', 'set.sync': '多裝置同步', 'common.save': '儲存', 'common.keepEditing': '繼續編輯', 'common.exportRaw': '匯出資料（JSON）' };
  for (const [key, value] of Object.entries(want)) assert.equal(t(key), value, key);
  assert.equal(t('backup.counts', { cards: 3, accounts: 2, usage: 15 }), '備份裡有 3 張信用卡、2 個銀行帳戶、15 筆福利紀錄。');
  setLang('zh-Hans');
});

test('语言列表和名称；按系统语言猜第一次打开的语言', () => {
  assert.deepEqual(LANGS, ['zh-Hans', 'zh-Hant-TW', 'en']);
  for (const l of LANGS) assert.ok(LANG_LABELS[l], l);
  assert.equal(guessLang(['zh-TW']), 'zh-Hant-TW');
  assert.equal(guessLang(['zh-Hant-HK']), 'zh-Hant-TW');
  assert.equal(guessLang(['zh-CN', 'en']), 'zh-Hans');
  assert.equal(guessLang(['en-US']), 'zh-Hans');            // 英文系统也先用简体，English 要在设置里选
  assert.equal(guessLang(['en-US', 'zh-Hant-TW']), 'zh-Hant-TW');
  assert.equal(guessLang([]), 'zh-Hans');
});

test('源码里写死的文案键（t(\'…\')）都有；拼出来的键（t(\'deleted.block.\' + why)）至少有一个', () => {
  const root = fileURLToPath(new URL('../src/', import.meta.url));   // 不用 .pathname：路径里有空格时是 %20
  const files = [];
  (function walk(d) { for (const f of fs.readdirSync(d)) { const p = path.join(d, f); if (fs.statSync(p).isDirectory()) walk(p); else if (p.endsWith('.js') && f !== 'i18n.js') files.push(p); } })(root);   // i18n.js 自己的注释里有 t('key') 示例
  let n = 0;
  for (const f of files) {
    const src = fs.readFileSync(f, 'utf8');
    for (const m of src.matchAll(/\bt\(\s*'([a-zA-Z][\w.]*)'\s*([,)+])/g)) {
      n++;
      if (m[2] === '+') assert.ok(Object.keys(STRINGS['zh-Hans']).some(k => k.startsWith(m[1])), `${path.relative(root, f)}: ${m[1]}…`);
      else assert.ok(has(m[1]), `${path.relative(root, f)}: ${m[1]}`);
    }
  }
  assert.ok(n > 20, `只找到 ${n} 处 t()，正则可能坏了`);
});

test('几个名字连成一串：中文用「、」，英文用逗号', () => {
  assert.equal(listJoin(['Sapphire', 'Gold'], 'en'), 'Sapphire, Gold');
  assert.equal(listJoin(['支票账户', '储蓄账户'], 'zh-Hant-TW'), '支票账户、储蓄账户');
  setLang('en');
  assert.equal(listJoin(['a', 'b']), 'a, b', '不给语言用界面的');
  setLang('zh-Hans');
  assert.equal(listJoin(['a', 'b']), 'a、b');
});

test('同一个东西，详情页和编辑页叫法一样（三种语言）；繁體统一叫「首刷禮」「發卡機構」「尾號」，「發卡銀行」只说法律上的发卡银行（现在的银行、核对项 bank）', () => {
  for (const lang of LANGS) {
    const s = STRINGS[lang];
    assert.equal(s['card.h.sub'], s['edit.sec.sub'], `${lang}：开卡奖励`);
    assert.equal(s['card.f.issuer'], s['edit.issuer'], `${lang}：发卡行`);
    assert.equal(s['acct.secBonus'], s['edit.sec.bonus'], `${lang}：开户奖励`);
  }
  for (const [key, v] of Object.entries(STRINGS['zh-Hant-TW'])) {
    // 函数文案连源码一起看（v.offer || '首刷禮' 这种备用字示例变量算不出来）
    const out = render(v, 'zh-Hant-TW') + (typeof v === 'function' ? v.toString() : '');
    for (const bad of ['開卡獎勵', '末四碼', '發卡行']) assert.ok(!out.includes(bad), `${key}：「${bad}」→ ${out}`);
    if (out.includes('發卡銀行')) assert.ok(['card.bankNow', 'card.bankAtClose', 'card.chk.bank'].includes(key), `${key}：品牌那一级写「發卡機構」（核对项 bank 说的就是法律上的发卡银行）`);
  }
});

test('英文措辞：不把尾号叫 ending、页面名不放在句首当主语、「多久以内关掉可能追回奖励」写成完整的句子', () => {
  for (const [key, v] of Object.entries(STRINGS.en)) {
    const out = render(v, 'en');
    assert.doesNotMatch(out, /\bending\b/i, key);
    assert.doesNotMatch(out, /(^|\. )Which card [a-z]/, key);
    assert.ok(!out.includes('within this long') && !out.includes('may claw'), key);
  }
  setLang('en');
  try {
    assert.equal(t('recovery.stillBroken'), 'Tried reading again, but the problem is still there.');
    // 自设持有期能填 1 天：单复数照写，不出「1 days」
    for (const key of ['acct.close.ownLeft', 'acct.close.ownToday', 'acct.close.ownMet', 'acct.close.ownNoDate']) {
      assert.match(t(key, { days: 1, date: 'Dec 7', n: 3 }), /\(1 day\)/, key);
      assert.match(t(key, { days: 180, date: 'Dec 7', n: 3 }), /\(180 days\)/, key);
    }
    // 两个完整的句子不用逗号连在一起
    for (const key of ['card.bankPending', 'card.bankPendingNoEta']) assert.doesNotMatch(t(key, { date: 'Jan 7, 2026', to: 'Chase', eta: 'about 24 months' }), /yet, /, key);
  } finally { setLang('zh-Hans'); }
});
