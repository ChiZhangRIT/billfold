// 内置的信用卡资料（src/data/）：格式对不对（docs/CATALOG.md）——id、发卡行、积分、类别、三种语言的字、福利的 key 和期、核对日期、出处；
// 卡 id、福利 key 只能多不能少（tests/fixtures/catalog-keys.json，tools/catalog-keys.mjs 生成）；Notion 导入认卡对资料库自己的名字认得对。
// 这里查的是真实的资料（不是编的）：改了资料跑一遍。最后几个测试是两个小工具（tools/catalog-keys.mjs、tools/catalog-report.mjs）的算法，用编的几张卡
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { offerProgramInfo } from '../src/core/offerPrograms.js';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { CARDS, ISSUERS, PROGRAMS, CATEGORIES, QUICK_CATS, CATALOG_VERSION, DEPOSITS, COVERAGE, MERCHANTS } from '../src/data/catalog.js';
import { CATALOG_PERIODS as PERIODS } from '../src/core/periods.js';
import { isDay, cmpDay } from '../src/core/days.js';
import { matchProduct, productMatch } from '../src/core/catalog.js';
import { CHECKS } from '../src/data/checks.js';
import { toTraditional, toSimplified } from '../src/core/hanzi.js';
import { safeKey } from '../src/core/util.js';
import { catalogKeys, missingKeys, lostNames, mergeNames, currentNames } from '../tools/catalog-keys.mjs';
import { cardRefs, programRefs } from '../src/core/coverage.js';
import { reportRows, parseArgs } from '../tools/catalog-report.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CAT_KEYS = new Set(CATEGORIES.map(c => c.key));
const LANGS = ['en', 'zh-Hans', 'zh-Hant-TW'];
const own = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
/** 认得的字段：多出来的多半是拼错了（benefit / verifed），App 读不到也不报错 */
const PRODUCT_FIELDS = ['id', 'issuer', 'name', 'short', 'nick', 'aliases', 'formerly', 'fees', 'changes', 'check', 'network', 'kind', 'report524', 'fee', 'program', 'store', 'face', 'earn', 'benefits', 'goals', 'perks', 'tips', 'timed', 'bank', 'transitions', 'pending', 'sources', 'verified', 'asOf'];
const GOAL_FIELDS = ['key', 'name', 'kind', 'period', 'basis', 'steps', 'rewards', 'every', 'reward', 'deposit', 'holder', 'from', 'until', 'note', 'src'];
const EARN_FIELDS = ['rate', 'cats', 'note', 'cap', 'portal', 'portalFor', 'from', 'until', 'cond', 'key', 'limit', 'pick', 'pay', 'src'];
const BENEFIT_FIELDS = ['key', 'name', 'value', 'count', 'values', 'period', 'from', 'until', 'prior', 'note', 'enroll', 'worth', 'afterAnniv', 'voucher', 'who', 'cond', 'confirm', 'opened', 'src', 'holder', 'optGroup', 'receipt'];
/** values 的键是一期开始的月份：每季度只有 1、4、7、10 月开始，半年只有 1、7 月 */
const START_MONTHS = { month: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12], quarter: [1, 4, 7, 10], half: [1, 7], year: [1] };
const positive = v => typeof v === 'number' && Number.isFinite(v) && v > 0;
const extraFields = (o, allowed) => Object.keys(o).filter(k => !allowed.includes(k));

// 繁体（台湾）的字里不该有简体字：一个字能换成另一个繁体字、本身又不在 Big5 里（台湾的字集）的，就是简体字。
// 「台」「才」「里」这种一对多、两边都在用的，toTraditional 本来就不换；「吃」「布」「划（划算）」「佣（佣金）」这种在 Big5 里，也不算。
// 有几个简体字碰巧在 Big5 里（是很少用的另一个字），台湾的文字里不会这样用，单独列出来
const BIG5 = (() => {
  const dec = new TextDecoder('big5');
  const set = new Set();
  for (let a = 0x81; a <= 0xfe; a++) {
    for (let b = 0x40; b <= 0xfe; b++) {
      if (b > 0x7e && b < 0xa1) continue;
      for (const ch of dec.decode(new Uint8Array([a, b]))) if (ch !== '\uFFFD') set.add(ch);
    }
  }
  return set;
})();
const ALWAYS_SIMPLIFIED = new Set([...'价优儿吨坏宁岭怀忏扑扰极机洁异痒确网茧圣与触离惊肮体']);
const simplifiedIn = s => [...new Set([...s].filter(c => toTraditional(c) !== c && (!BIG5.has(c) || ALWAYS_SIMPLIFIED.has(c))))];
// 简体的字里不该有繁体字；这几个在简体里也是正字（显著、乾坤、狼藉、瞭望）
const HANS_OK = new Set([...'著乾藉瞭']);
const traditionalIn = s => [...new Set([...s].filter(c => toSimplified(c) !== c && !HANS_OK.has(c)))];
// 繁体写成了大陆用词（CLAUDE.md：點數、現金回饋、帳戶……）
const MAINLAND_IN_HANT = /返現|賬|積分|默認|視頻|軟件|網絡/;

/** 一段给人看的字：L() 冻结的三种语言，每种都有字；allowString 时也可以是字符串（专有名词，三种语言一样） */
function checkText(where, v, { allowString = true } = {}) {
  if (typeof v === 'string') {
    assert.ok(allowString, `${where}：要写成 L('English', '简体', '繁體')`);
    assert.ok(v.trim(), `${where}：是空的`);
    assert.ok(!v.includes('\uFFFD'), `${where}：有乱码（U+FFFD）`);
    return;
  }
  assert.ok(v && typeof v === 'object' && !Array.isArray(v), `${where}：不是 L() 也不是字符串`);
  assert.deepEqual(Object.keys(v).sort(), [...LANGS].sort(), `${where}：L() 要正好三种语言`);
  assert.ok(Object.isFrozen(v), `${where}：用 L() 写（冻结的）`);
  for (const lang of LANGS) {
    assert.equal(typeof v[lang], 'string', `${where}（${lang}）`);
    assert.ok(v[lang].trim(), `${where}（${lang}）是空的`);
    assert.ok(!v[lang].includes('\uFFFD'), `${where}（${lang}）有乱码（U+FFFD）：「${v[lang]}」`);
  }
  const en = v.en, hans = v['zh-Hans'], hant = v['zh-Hant-TW'];
  assert.ok(!/\p{Script=Han}/u.test(en), `${where}（en）里有汉字：「${en}」`);
  assert.deepEqual(simplifiedIn(hant), [], `${where}（zh-Hant-TW）里有简体字：「${hant}」`);
  assert.deepEqual(traditionalIn(hans), [], `${where}（zh-Hans）里有繁体字：「${hans}」`);
  const bad = MAINLAND_IN_HANT.exec(hant);
  assert.ok(!bad, `${where}（zh-Hant-TW）用了大陆的说法「${bad && bad[0]}」：「${hant}」（台湾说點數、現金回饋、帳戶……）`);
}

/** 一张卡里所有给人看的字：[位置, 值, 能不能是字符串] */
function cardTexts(c) {
  const out = [];
  if (c.nick !== undefined) out.push([`${c.id}.nick`, c.nick, false]);
  c.earn.forEach((r, i) => {
    if (r.note !== undefined) out.push([`${c.id}.earn[${i}].note`, r.note, true]);
    if (r.cap !== undefined) out.push([`${c.id}.earn[${i}].cap`, r.cap, true]);
  });
  c.benefits.forEach((b, i) => {
    out.push([`${c.id}.benefits[${i}].name`, b.name, true]);
    if (b.note !== undefined) out.push([`${c.id}.benefits[${i}].note`, b.note, true]);
    if (b.cond !== undefined) out.push([`${c.id}.benefits[${i}].cond`, b.cond, true]);
  });
  (c.changes || []).forEach((x, i) => out.push([`${c.id}.changes[${i}].what`, x.what, true]));
  (c.goals || []).forEach((g, i) => {
    out.push([`${c.id}.goals[${i}].name`, g.name, false]);
    if (g.reward !== undefined) out.push([`${c.id}.goals[${i}].reward`, g.reward, false]);
    (g.rewards || []).forEach((x, j) => out.push([`${c.id}.goals[${i}].rewards[${j}]`, x, false]));
    if (g.note !== undefined) out.push([`${c.id}.goals[${i}].note`, g.note, false]);
  });
  // 分了组的权益（statusPerk / coverPerk）：组名只能是这两种，里面的字照样查
  c.perks.forEach((p, i) => {
    if (p && typeof p === 'object' && 'kind' in p) {
      const at = `${c.id}.perks[${i}]`;
      assert.ok(['status', 'protection', 'offers', 'vouchers', 'travel', 'rewards', 'service', 'earning', 'redemption'].includes(p.kind) && Object.isFrozen(p), at + '：合法性质且冻结');
      assert.deepEqual(Object.keys(p).filter(k => !['kind', 'text', 'sameAs', 'parts', 'key', 'offerProgram', 'manualOffer'].includes(k)), [], at + '：无未知字段');
      // 稳定 key：登记状态（cards.benefitSetup）按它记，序号变了也认得；一张卡里不重复（catalog-keys.json 的 perks 只能多不能少）
      if (p.key !== undefined) {
        assert.match(p.key, /^[a-zA-Z][A-Za-z0-9]*$/, at + '：key 的写法');
        assert.equal(c.perks.filter(x => x && x.key === p.key).length, 1, at + '：key 在这张卡里不重复');
      }
      const programKeys = {amexOffers:'amex',chaseOffers:'chase',wfDeals:'wf',amexOffersPartner:'macysAmex'};
      if (Object.hasOwn(programKeys,p.key)) assert.equal(p.offerProgram,programKeys[p.key],at+'：整组优惠必须保留逐项入口，不能退回总登记开关');
      if (p.offerProgram) { assert.ok(offerProgramInfo(p.offerProgram)); assert.equal(p.kind,'offers'); assert.ok(p.key); }
      if (p.key === 'venueOffer') assert.equal(p.manualOffer,true,at+'：账户临时优惠不能退回固定卡片权益');
      if (p.manualOffer !== undefined) { assert.equal(p.manualOffer,true); assert.equal(p.kind,'offers'); assert.ok(p.key); assert.equal(p.offerProgram,undefined); }
      if (p.sameAs) {
        assert.match(p.sameAs, /^(goal|benefit|perk):[\w-]+$/, at + '：重复项引用稳定事实');
        const [kind, key] = p.sameAs.split(':');
        assert.ok(kind === 'perk' ? c.perks[Number(key)] && Number(key) !== i : (kind === 'goal' ? c.goals : c.benefits)?.some(x => x.key === key), at + '：重复项引用存在');
      }
      if (p.parts) {
        assert.ok(Array.isArray(p.parts) && p.parts.length > 1, at);
        assert.equal(new Set(p.parts.map(x => x.key)).size, p.parts.length, at + '：子项 key 唯一');
        p.parts.forEach((part, j) => {
          assert.match(part.key, /^[a-zA-Z][\w-]*$/, at);
          assert.ok(['offers', 'vouchers', 'travel', 'rewards', 'protection', 'service'].includes(part.kind), at);
          assert.deepEqual(Object.keys(part).filter(k => !['key', 'kind', 'name', 'text', 'enroll'].includes(k)), [], at);
          out.push([`${at}.parts[${j}].name`, part.name, true]);
          if (part.text) out.push([`${at}.parts[${j}].text`, part.text, true]);
        });
      }
    }
    out.push([`${c.id}.perks[${i}]`, p && typeof p === 'object' && 'kind' in p ? p.text : p, true]);
  });
  (c.tips || []).forEach((p, i) => out.push([`${c.id}.tips[${i}]`, p, true]));
  (c.timed || []).forEach((p, i) => out.push([`${c.id}.timed[${i}].text`, p.text, false]));
  return out;
}

// ---------- 卡 ----------
test('CARDS：至少有一张；id 不重复、只用小写字母数字和连字符；全名不重复；按发卡行、短名排', () => {
  assert.ok(CARDS.length >= 1);
  const ids = CARDS.map(c => c.id);
  assert.equal(new Set(ids).size, ids.length, `id 重复：${ids.filter((id, i) => ids.indexOf(id) !== i).join(', ')}`);
  for (const id of ids) assert.match(id, /^[a-z0-9-]+$/, `id「${id}」`);
  const names = CARDS.map(c => c.name.toLowerCase());
  assert.equal(new Set(names).size, names.length, `全名重复：${names.filter((n, i) => names.indexOf(n) !== i).join(', ')}`);
  const order = c => [ISSUERS[c.issuer].name, c.short];
  for (let i = 1; i < CARDS.length; i++) {
    const [a1, a2] = order(CARDS[i - 1]), [b1, b2] = order(CARDS[i]);
    assert.ok(a1.localeCompare(b1, 'en') < 0 || (a1 === b1 && a2.localeCompare(b2, 'en') <= 0), `${CARDS[i - 1].id} 应该排在 ${CARDS[i].id} 后面`);
  }
});

test('每张卡：认得的字段；发卡行、积分存在；名字、短名、以前的名字；卡组织、个人 / 商业；年费是不小于 0 的整数；卡面两个颜色', () => {
  for (const c of CARDS) {
    assert.deepEqual(extraFields(c, PRODUCT_FIELDS), [], `${c.id} 有不认识的字段`);
    assert.ok(own(ISSUERS, c.issuer), `${c.id}：发卡行「${c.issuer}」不在 ISSUERS 里`);
    // 怎么攒点没确认的商店卡：earn 是空的，program 写 ''（不进推荐）；别的卡的积分要在 PROGRAMS 里
    assert.ok(own(PROGRAMS, c.program) || (c.program === '' && c.store && !c.earn.length), `${c.id}：积分「${c.program}」不在 PROGRAMS 里`);
    assert.ok(typeof c.name === 'string' && c.name.trim() === c.name && c.name, `${c.id}：name`);
    assert.ok(typeof c.short === 'string' && c.short.trim() === c.short && c.short, `${c.id}：short`);
    if (c.aliases !== undefined) {
      assert.ok(Array.isArray(c.aliases), `${c.id}：aliases 是数组`);
      for (const a of c.aliases) assert.ok(typeof a === 'string' && a.trim(), `${c.id}：aliases 里有空的`);
      assert.equal(new Set(c.aliases).size, c.aliases.length, `${c.id}：aliases 重复`);
      assert.ok(!c.aliases.includes(c.name), `${c.id}：aliases 里不用再写全名`);
    }
    if (c.formerly !== undefined) {
      assert.ok(Array.isArray(c.formerly) && c.formerly.every(a => typeof a === 'string' && a.trim()), `${c.id}：formerly 是不空的字的数组`);
      assert.ok(!c.formerly.some(f => (c.aliases || []).includes(f)), `${c.id}：同一个名字不能既是 aliases 又是 formerly`);
    }
    // 卡组织没确认的写 null（不凑成 Visa / Mastercard：受理限制按它判断）
    assert.ok(['visa', 'mastercard', 'amex', 'discover'].includes(c.network) || c.network === null, `${c.id}：network「${c.network}」`);
    if (c.store !== undefined) {
      assert.deepEqual(extraFields(c.store, ['merchant', 'inStore', 'online']), [], `${c.id}.store`);
      assert.ok(/^[a-z0-9-]+$/.test(c.store.merchant) && typeof c.store.inStore === 'boolean' && typeof c.store.online === 'boolean', `${c.id}.store：merchant、inStore、online`);
    }
    assert.ok(['personal', 'business'].includes(c.kind), `${c.id}：kind「${c.kind}」`);
    if (c.report524 !== undefined) {
      assert.equal(typeof c.report524, 'boolean', `${c.id}：report524`);
      assert.ok(!c.report524 || c.kind === 'business', `${c.id}：个人卡本来就计入 5/24，report524 只给商业卡写`);
    }
    // 现行年费没确认的写 null（不凑成 0），并在 pending 里说缺什么
    assert.ok((Number.isInteger(c.fee) && c.fee >= 0) || (c.fee === null && (c.pending || []).some(p => p.on === 'fee')), `${c.id}：年费 ${c.fee}（不知道的写 null，pending 里写 fee）`);
    assert.ok(Array.isArray(c.face) && c.face.length === 2 && c.face.every(x => /^#[0-9a-f]{6}$/i.test(x)), `${c.id}：face 要两个 #rrggbb`);
    assert.ok(Array.isArray(c.perks), `${c.id}：perks 是数组（没有就写 []）`);
    assert.ok(c.tips === undefined || Array.isArray(c.tips), `${c.id}：tips 是数组`);
    for (const [i, x] of (c.timed || []).entries()) {
      assert.ok(isDay(x.until), `${c.id}.timed[${i}]：要写 until`);
      assert.deepEqual(Object.keys(x).filter(y => !['text', 'until'].includes(y)), [], `${c.id}.timed[${i}] 有不认识的字段`);
    }
  }
});

test('攒点规则：至少一条（怎么攒点没确认的商店卡可以没有）；rate 是正数；类别都认得、一条里不重复；每张卡有 other；portal 是 true / false', () => {
  for (const c of CARDS) {
    assert.ok(Array.isArray(c.earn) && (c.earn.length >= 1 || (c.store && c.program === '')), `${c.id}：earn`);
    if (!c.earn.length) continue;
    c.earn.forEach((r, i) => {
      const at = `${c.id}.earn[${i}]`;
      assert.deepEqual(extraFields(r, EARN_FIELDS), [], `${at} 有不认识的字段`);
      assert.ok(positive(r.rate), `${at}：rate ${r.rate}`);
      // 每期自己填类别的（pick）cats 是空的；别的至少一类
      assert.ok(Array.isArray(r.cats) && (r.pick ? r.cats.length === 0 : r.cats.length >= 1), `${at}：cats`);
      for (const k of r.cats) assert.ok(CAT_KEYS.has(k), `${at}：类别「${k}」不在 CATEGORIES 里`);
      assert.equal(new Set(r.cats).size, r.cats.length, `${at}：cats 重复`);
      if (r.portal !== undefined) assert.equal(typeof r.portal, 'boolean', `${at}：portal`);
      // 发卡行旅行网站上只对某几种旅行的：要写在发卡行旅行网站那一条上，写的是认得的类别
      if (r.portalFor !== undefined) {
        assert.ok(r.portal === true && r.cats.includes('portal'), `${at}：portalFor 只写在 portal 的发卡行旅行网站规则上`);
        assert.ok(Array.isArray(r.portalFor) && r.portalFor.length && r.portalFor.every(k => CAT_KEYS.has(k) && k !== 'portal' && k !== 'other'), `${at}：portalFor`);
      }
      for (const k of ['from', 'until']) if (r[k] !== undefined) assert.ok(isDay(r[k]), `${at}.${k}`);
      if (r.from && r.until) assert.ok(r.from <= r.until, `${at}：日期顺序`);
      if (r.cond !== undefined) assert.equal(r.cond, true, `${at}：cond`);
      if (r.pay !== undefined) assert.equal(r.pay, 'applePay', `${at}：pay 只认 applePay`);
      if (r.key !== undefined) assert.match(r.key, /^[a-z][A-Za-z0-9]*$/, `${at}：key`);
      if (r.limit || r.pick) assert.ok(r.key, `${at}：有 limit / pick 的要写 key（用户的数据记着它）`);
      if (r.limit) {
        assert.deepEqual(extraFields(r.limit, ['usd', 'per', 'key']), [], `${at}.limit`);
        assert.ok(positive(r.limit.usd) && ['month', 'quarter', 'year', 'cardYear', 'statementYear'].includes(r.limit.per), `${at}.limit`);
        assert.ok(r.cap, `${at}：有 limit 的也写 cap（给人看的那句）`);
      }
      if (r.src !== undefined) assert.ok(Array.isArray(r.src) && r.src.every(u => /^https:\/\//.test(u)), `${at}.src`);
      if (r.pick) {
        assert.deepEqual(extraFields(r.pick, ['kind', 'per', 'n', 'from', 'also', 'activate', 'keep']), [], `${at}.pick`);
        for (const [k, list] of Object.entries(r.pick.also || {})) {
          assert.ok(!r.pick.from || r.pick.from.includes(k), `${at}.pick.also「${k}」不是能选的类别`);
          for (const x of list) assert.ok(CAT_KEYS.has(x) && x !== 'other', `${at}.pick.also.${k}「${x}」`);
        }
        assert.ok(['rotating', 'choice'].includes(r.pick.kind) && ['month', 'quarter', 'year'].includes(r.pick.per), `${at}.pick`);
        for (const k of r.pick.from || []) assert.ok(CAT_KEYS.has(k) && k !== 'other', `${at}.pick.from「${k}」`);
        assert.ok(!r.portal && !r.cond, `${at}：pick 的不写 portal、cond`);
      }
    });
    const keys = c.earn.map(r => r.key).filter(Boolean);
    assert.equal(new Set(keys).size, keys.length, `${c.id}：earn 的 key 重复`);
    assert.ok(c.earn.some(r => r.cats.includes('other')), `${c.id}：没有 other（其他消费的基础倍数）`);
  }
});

test('福利：认得的字段；key 的写法；period 合法；value / count 二选一且是正数；values 的月份；worth、enroll；from / until 是合法日期', () => {
  for (const c of CARDS) {
    assert.ok(Array.isArray(c.benefits), `${c.id}：benefits 是数组（没有就写 []）`);
    c.benefits.forEach((b, i) => {
      const at = `${c.id}.benefits[${i}]（${b.key}）`;
      assert.deepEqual(extraFields(b, BENEFIT_FIELDS), [], `${at} 有不认识的字段`);
      // key 进 hidden、usage.benefit（safeKey）；x_ 开头的是自己加的福利
      assert.ok(typeof b.key === 'string' && /^[a-z][a-zA-Z0-9_-]*$/.test(b.key) && safeKey(b.key) && !b.key.startsWith('x_'), `${at}：key「${b.key}」`);
      assert.ok(PERIODS.includes(b.period), `${at}：period「${b.period}」`);
      assert.ok((b.value === undefined) !== (b.count === undefined), `${at}：value（美元）和 count（张数）要正好一个`);
      if (b.value !== undefined) assert.ok(positive(b.value), `${at}：value ${b.value}`);
      if (b.count !== undefined) assert.ok(Number.isInteger(b.count) && b.count > 0, `${at}：count ${b.count}`);
      if (b.values !== undefined) {
        assert.ok(b.value !== undefined, `${at}：values 只给按美元的福利`);
        const months = START_MONTHS[b.period];
        assert.ok(months, `${at}：${b.period} 不能按月份给不同的额度`);
        for (const [k, v] of Object.entries(b.values)) {
          assert.ok(/^(?:[1-9]|1[0-2])$/.test(k) && months.includes(+k), `${at}：values 的键「${k}」不是一期开始的月份`);
          assert.ok(positive(v), `${at}：values[${k}] ${v}`);
        }
      }
      if (b.worth !== undefined) {
        assert.ok(b.count !== undefined, `${at}：worth 只给按张数的福利`);
        assert.ok(positive(b.worth), `${at}：worth ${b.worth}`);
      }
      if (b.enroll !== undefined) assert.equal(typeof b.enroll, 'boolean', `${at}：enroll`);
      if (b.afterAnniv !== undefined) assert.ok(b.afterAnniv === true && b.period === 'cardYear', `${at}：afterAnniv 只给按卡年的福利`);
      if (b.voucher !== undefined) assert.ok(b.voucher === true && typeof b.count === 'number' && b.value === undefined, `${at}：voucher 只给按张数的福利（一张张的券）`);
      for (const k of ['from', 'until']) if (b[k] !== undefined) assert.ok(isDay(b[k]), `${at}：${k}「${b[k]}」`);
      if (b.from && b.until) assert.ok(cmpDay(b.from, b.until) <= 0, `${at}：from 晚于 until`);
      // prior（以前也有、旧条款没核实）只写在同一个 key 最早的那一条上，那一条要有 from
      if (b.prior !== undefined) assert.ok(b.prior === true && isDay(b.from) && !c.benefits.some(x => x.key === b.key && x !== b && (!x.from || cmpDay(x.from, b.from) < 0)), `${at}：prior`);
    });
  }
});

test('福利的 key 一张卡里只在改额度时重复：几条的生效期间接得上、不重叠（前一条写 until、后一条写 from），按美元还是按张数一样', () => {
  for (const c of CARDS) {
    const groups = new Map();
    for (const b of c.benefits) groups.set(b.key, [...(groups.get(b.key) || []), b]);
    for (const [key, list] of groups) {
      if (list.length < 2) continue;
      const at = `${c.id} 的「${key}」`;
      const sorted = [...list].sort((a, b) => cmpDay(a.from || '1900-01-01', b.from || '1900-01-01'));
      for (let i = 1; i < sorted.length; i++) {
        const prev = sorted[i - 1], cur = sorted[i];
        assert.ok(prev.until, `${at}：有几条时，前一条要写 until`);
        assert.ok(cur.from, `${at}：有几条时，后一条要写 from`);
        assert.ok(cmpDay(prev.until, cur.from) < 0, `${at}：${prev.until} 和 ${cur.from} 重叠了`);
      }
      // 记的每一笔是美元还是张数，跟着这个 key 走：中途换单位以前记的就全算错了
      assert.equal(new Set(list.map(b => (b.count !== undefined ? 'count' : 'usd'))).size, 1, `${at}：几条的单位不一样`);
    }
  }
});

test('核对日期和出处：verified 是 \'\' 或合法日期、不晚于 CATALOG_VERSION；asOf 是 YYYY-MM；sources 是 https 网址、不重复，核对过的一定有', () => {
  assert.ok(isDay(CATALOG_VERSION), `CATALOG_VERSION「${CATALOG_VERSION}」`);
  for (const c of CARDS) {
    assert.ok(c.verified === '' || isDay(c.verified), `${c.id}：verified「${c.verified}」`);
    // 核对了一张卡就要把 CATALOG_VERSION 改成那天（docs/CATALOG.md「改资料的规矩」）
    if (c.verified) assert.ok(cmpDay(c.verified, CATALOG_VERSION) <= 0, `${c.id}：verified ${c.verified} 晚于 CATALOG_VERSION ${CATALOG_VERSION}`);
    assert.match(String(c.asOf), /^\d{4}-(0[1-9]|1[0-2])$/, `${c.id}：asOf「${c.asOf}」`);
    assert.ok(c.asOf <= CATALOG_VERSION.slice(0, 7), `${c.id}：asOf ${c.asOf} 晚于资料版本`);
    assert.ok(Array.isArray(c.sources), `${c.id}：sources 是数组`);
    for (const s of c.sources) {
      let u = null;
      try { u = new URL(s); } catch { /* 下面报 */ }
      assert.ok(u && u.protocol === 'https:' && u.hostname.includes('.') && !u.username, `${c.id}：出处「${s}」不是 https 网址`);
    }
    assert.equal(new Set(c.sources).size, c.sources.length, `${c.id}：sources 重复`);
    if (c.verified) assert.ok(c.sources.length >= 1, `${c.id}：核对过的要写出处`);
  }
});

// ---------- 三种语言 ----------
test('给人看的字：L() 三种语言都有字；没有乱码；英文里没有汉字、繁体里没有简体字、简体里没有繁体字；繁体不用大陆的说法', () => {
  for (const c of CARDS) for (const [where, v, allowString] of cardTexts(c)) checkText(where, v, { allowString });
  for (const [k, p] of Object.entries(PROGRAMS)) {
    checkText(`PROGRAMS.${k}.name`, p.name, { allowString: false });
    (p.tips || []).forEach((t, i) => checkText(`PROGRAMS.${k}.tips[${i}]`, t, { allowString: false }));
    if (p.expiry !== undefined) checkText(`PROGRAMS.${k}.expiry`, p.expiry, { allowString: false });
    (p.promos || []).forEach((x, i) => checkText(`PROGRAMS.${k}.promos[${i}].name`, x.name, { allowString: false }));
    p.redeem.forEach((r, i) => {
      checkText(`PROGRAMS.${k}.redeem[${i}].name`, r.name, { allowString: false });
      checkText(`PROGRAMS.${k}.redeem[${i}].note`, r.note, { allowString: false });
      checkText(`PROGRAMS.${k}.redeem[${i}].value`, r.value);
    });
  }
  for (const [k, iss] of Object.entries(ISSUERS)) iss.rules.forEach((r, i) => checkText(`ISSUERS.${k}.rules[${i}].text`, r.text, { allowString: false }));
});

test('检查用的字集：简体字（照抄简体也就查出来了）、大陆用词都认得出来，台湾的正常写法不误报', () => {
  assert.deepEqual(simplifiedIn('每季度最多 $50：直接向航空公司买机票返还额度'), ['买', '机', '还', '额']);
  assert.deepEqual(simplifiedIn('每季最多 $50：直接向航空公司買機票回饋。吃飯、布料、台灣、里程、才、借記卡、幸運、雇用、不划算、佣金、夥伴'), []);
  assert.deepEqual(traditionalIn('希尔顿积分，显著；機票'), ['機']);
  assert.throws(() => checkText('x', Object.freeze({ en: 'Flight credit', 'zh-Hans': '机票额度', 'zh-Hant-TW': '机票额度' })), /简体字/);
  assert.throws(() => checkText('x', Object.freeze({ en: 'Website', 'zh-Hans': '官网', 'zh-Hant-TW': '官网' })), /简体字/, '网在 Big5 里也算简体字');
  assert.throws(() => checkText('x', Object.freeze({ en: 'Cash back', 'zh-Hans': '返现', 'zh-Hant-TW': '返現' })), /大陆的说法/);
  assert.throws(() => checkText('x', Object.freeze({ en: '机票', 'zh-Hans': '机票', 'zh-Hant-TW': '機票' })), /汉字/);
  assert.throws(() => checkText('x', { en: 'a', 'zh-Hans': '甲', 'zh-Hant-TW': '甲' }), /冻结/);
  assert.throws(() => checkText('x', Object.freeze({ en: 'a', 'zh-Hans': '甲' })), /三种语言/);
  assert.throws(() => checkText('x', 'Hilton', { allowString: false }), /L\(/);
  checkText('x', Object.freeze({ en: 'Hotel credit', 'zh-Hans': '酒店额度', 'zh-Hant-TW': '飯店額度' }));
  checkText('x', 'Priority Pass');
});

test('内置资料所有繁体（卡、发卡行、积分、存款、商家、核对记录）和界面一个叫法：开卡奖励写首刷禮、品牌那一级的发卡行写發卡機構、信用卡关掉写停卡，不写開卡獎勵、發卡行、關戶', () => {
  // 只查写法：后台核对改写资料时照样要过（核对记录、存款、商家不经过上面的 checkText，单独走一遍）
  const seen = new Set();
  const bad = [];
  const walk = (v, where) => {
    if (!v || typeof v !== 'object' || seen.has(v)) return;
    seen.add(v);
    const hant = v['zh-Hant-TW'];
    if (typeof hant === 'string') {
      const m = /開卡獎勵|發卡行|關戶/.exec(hant);
      if (m) bad.push(`${where}：「${m[0]}」→ ${hant}`);
      return;
    }
    for (const [k, x] of Object.entries(v)) walk(x, `${where}.${k}`);
  };
  walk({ CARDS, ISSUERS, PROGRAMS, DEPOSITS, COVERAGE, MERCHANTS, CATEGORIES }, 'data');
  assert.ok(seen.size > 1000, '真的走到了资料里');
  assert.deepEqual(bad, []);
});

// ---------- 积分、发卡行、类别 ----------
test('PROGRAMS：unit 是 pt / cash；cpp 是正数（返现永远是 1）；怎么花点每一项有名字、说明、值多少；转点伙伴是字', () => {
  for (const [k, p] of Object.entries(PROGRAMS)) {
    assert.match(k, /^[a-z0-9]+$/, `积分的键「${k}」`);
    assert.ok(['pt', 'cash'].includes(p.unit), `PROGRAMS.${k}.unit`);
    assert.ok(positive(p.cpp) && p.cpp <= 10, `PROGRAMS.${k}.cpp ${p.cpp}`);
    if (p.unit === 'cash') assert.equal(p.cpp, 1, `PROGRAMS.${k}：返现每点就是 1¢`);
    assert.ok(Array.isArray(p.redeem), `PROGRAMS.${k}.redeem 是数组`);
    for (const r of p.redeem) assert.deepEqual(Object.keys(r).filter(x => !['name', 'note', 'value'].includes(x)), [], `PROGRAMS.${k}.redeem 有不认识的字段`);
    if (p.partners !== undefined) {
      assert.ok(Array.isArray(p.partners), `PROGRAMS.${k}.partners 是数组`);
      for (const x of p.partners) assert.ok(typeof x === 'string' && x.trim(), `PROGRAMS.${k}.partners 里有空的`);
    }
    assert.deepEqual(Object.keys(p).filter(x => !['name', 'unit', 'cpp', 'redeem', 'partners', 'expiry', 'promos', 'tips', 'pending', 'sources'].includes(x)), [], `PROGRAMS.${k} 有不认识的字段`);
    // 限时活动：写明了起止和出处的才写（不凭记忆写）；出处、积分计划的出处都是 https
    for (const x of p.promos || []) {
      assert.ok(isDay(x.until) && (x.from === undefined || isDay(x.from)) && /^https:\/\//.test(x.src), `PROGRAMS.${k}.promos：要写 until、src（from 可选）`);
      assert.deepEqual(Object.keys(x).filter(y => !['name', 'from', 'until', 'src'].includes(y)), [], `PROGRAMS.${k}.promos 有不认识的字段`);
    }
    for (const u of p.sources || []) assert.match(u, /^https:\/\//, `PROGRAMS.${k}.sources`);
  }
});

test('ISSUERS：名字、短名、颜色；申卡规则每条标了是哪一种（条款 / 公告 / 经验 / 估算），经验写的不能说成条款', () => {
  for (const [k, iss] of Object.entries(ISSUERS)) {
    assert.match(k, /^[a-z0-9]+$/, `发卡行的键「${k}」`);
    assert.ok(typeof iss.name === 'string' && iss.name.trim(), `ISSUERS.${k}.name`);
    assert.ok(typeof iss.short === 'string' && iss.short.trim(), `ISSUERS.${k}.short`);
    assert.match(iss.color, /^#[0-9a-f]{6}$/i, `ISSUERS.${k}.color`);
    assert.ok(Array.isArray(iss.rules), `ISSUERS.${k}.rules`);
    for (const u of iss.sources || []) assert.match(u, /^https:\/\//, `ISSUERS.${k}.sources`);
    iss.rules.forEach((r, i) => {
      const at = `ISSUERS.${k}.rules[${i}]`;
      assert.ok(['terms', 'notice', 'exp', 'est'].includes(r.kind), `${at}：kind 要是 terms / notice / exp / est`);
      assert.deepEqual(Object.keys(r).filter(x => !['kind', 'text', 'src'].includes(x)), [], `${at} 有不认识的字段`);
      if (r.src !== undefined) assert.match(r.src, /^https:\/\//, `${at}.src`);
      // 字面上说是经验的（「经验上」「by experience」）不能标成条款或公告：那是论坛的数据点，不是发卡行的保证
      if (/经验|By experience|by experience/.test(r.text['zh-Hans'] + r.text.en)) assert.ok(r.kind === 'exp' || r.kind === 'est', `${at}：写着「经验」却标成 ${r.kind}`);
    });
  }
});

test('CATEGORIES：键不重复、上级都在、没有环，other 在而且没有上级；QUICK_CATS 都认得', () => {
  const keys = CATEGORIES.map(c => c.key);
  assert.equal(new Set(keys).size, keys.length, '类别的键重复');
  const parent = new Map(CATEGORIES.map(c => [c.key, c.parent]));
  for (const c of CATEGORIES) {
    assert.match(c.key, /^[a-z][a-zA-Z0-9]*$/, `类别的键「${c.key}」`);
    assert.ok(c.parent === null || parent.has(c.parent), `${c.key} 的上级「${c.parent}」不在`);
    const seen = new Set([c.key]);
    for (let k = parent.get(c.key); k; k = parent.get(k)) {
      assert.ok(!seen.has(k), `${c.key} 的上级绕成了环`);
      seen.add(k);
    }
  }
  assert.equal(parent.get('other'), null);
  for (const k of QUICK_CATS) assert.ok(CAT_KEYS.has(k), `QUICK_CATS 里的「${k}」不在 CATEGORIES 里`);
});

// ---------- 只能多不能少 ----------
test('catalog-keys.json 里的每个卡 id、每个「卡 id:福利 key」现在都还在（永远不改、不删；福利没了写 until）', () => {
  const file = JSON.parse(fs.readFileSync(path.join(root, 'tests/fixtures/catalog-keys.json'), 'utf8'));
  assert.ok(Array.isArray(file.cards) && Array.isArray(file.benefits) && Array.isArray(file.earn), 'catalog-keys.json 要有 cards、benefits、earn 三个数组');
  for (const k of file.earn) assert.match(k, /^[a-z0-9-]+:[A-Za-z0-9]+$/, `earn 里的「${k}」`);
  for (const k of file.cards) assert.doesNotMatch(k, /:/, `cards 里的「${k}」`);
  for (const k of file.benefits) assert.match(k, /^[a-z0-9-]+:[^:]+$/, `benefits 里的「${k}」`);
  assert.ok(Array.isArray(file.goals) && file.goals.length > 0, 'catalog-keys.json 要有 goals（「卡 id:消费达标的 key」，卡的 goals 记着它）');
  assert.ok(Array.isArray(file.perks) && file.perks.length > 0, 'catalog-keys.json 要有 perks（「卡 id:权益说明的 key」，卡的 benefitSetup 记着它）');
  for (const k of file.perks) assert.match(k, /^[a-z0-9-]+:[A-Za-z0-9]+(?::[\w-]+)?$/, `perks 里的「${k}」`);
  for (const k of file.goals) assert.match(k, /^[a-z0-9-]+:[A-Za-z0-9]+$/, `goals 里的「${k}」`);
  assert.ok(Array.isArray(file.deposits), 'catalog-keys.json 要有 deposits（存款产品的 id）');
  assert.ok(Array.isArray(file.regions) && file.regions.length > 0, 'catalog-keys.json 要有 regions（「存款产品 id:利率地区 key」，账户的 rateRegion 记着它）');
  assert.deepEqual(missingKeys(file, catalogKeys(CARDS, DEPOSITS)), [], '资料库里少了已经发布过的卡 id / 福利 key / 存款产品 id / 利率地区 key');
  // 发布过的官方名称改了名也要认得：旧名字留在 aliases / formerly / aka 里
  assert.ok(file.names && Object.keys(file.names).length, 'catalog-keys.json 要有 names');
  assert.deepEqual(lostNames(file.names, CARDS, DEPOSITS, ISSUERS), [], '改名时把发布过的名字删了（要挪到 aliases / formerly / aka）');
  assert.deepEqual(file.names['issuer:apple'], ['Apple / Goldman Sachs', 'Apple'], 'Apple 发卡行的旧名字留着');
});

// ---------- Notion 导入认卡 ----------
test('Notion 认卡：资料库每张卡的全名、短名、可靠的别名，带上发卡行都认成它自己；只有全名（没写发卡行）也认得；改名前的名字只当候选（两张卡的名字太像时这里会报）', () => {
  for (const c of CARDS) {
    const bank = ISSUERS[c.issuer].name;
    for (const label of [c.name, c.short, ...(c.aliases || [])]) {
      assert.equal(matchProduct(label, bank), c.id, `「${label}」（${bank}）认成了「${matchProduct(label, bank) || '没认出来'}」，应该是 ${c.id}`);
    }
    assert.equal(matchProduct(c.name), c.id, `只有全名「${c.name}」（没写发卡行）认成了「${matchProduct(c.name) || '没认出来'}」`);
    for (const f of c.formerly || []) {
      const m = productMatch(f, bank);
      // 改名前的名字和现在的名字只差词的顺序、Card 这些字时，本来就是同一个名字（照样认）；不然只能是候选
      assert.ok(m.id === c.id || (!m.id && m.cands.some(x => x.id === c.id && x.why === 'formerly')), `改名前的「${f}」：${JSON.stringify(m)}`);
    }
  }
});

test('Notion 认卡（真实资料库）：不凭 Gold、Travel、Business、Cash 这些通用词连卡——Delta SkyMiles Gold Business 不是 Business Gold，Discover it Chrome 不是 Cash Back，Free Spirit Travel More 不是 Travel Rewards', () => {
  for (const [name, bank, wrong] of [
    ['Delta SkyMiles Gold Business', 'American Express', 'amex-business-gold'], ['Delta SkyMiles Gold Business American Express Card', '', 'amex-business-gold'],
    ['Discover it Chrome', 'Discover', 'discover-it-cash'], ['Discover it Chrome', '', 'discover-it-cash'],
    ['Free Spirit Travel More', 'Bank of America', 'boa-travel-rewards'], ['Bank of America Free Spirit Travel More World Mastercard', '', 'boa-travel-rewards'],
  ]) {
    const m = productMatch(name, bank);
    assert.notEqual(m.id, wrong, `「${name}」（${bank || '没写发卡行'}）不能认成 ${wrong}`);
    assert.equal(m.id, '', `「${name}」资料库里没有：不连（存成自己填的卡）`);
  }
  // 只有通用词、又没写发卡行：分不出是哪张，只当候选
  assert.deepEqual([productMatch('Gold Card').id, productMatch('Platinum').id, productMatch('Travel Rewards').id], ['', '', '']);
  assert.equal(productMatch('Amex Green').id, 'amex-green', '写了发卡行的就认得');
  assert.equal(productMatch('Green', 'American Express').id, 'amex-green');
  // 改名前的名字（Citi Premier Card → Citi Strata Premier）：同一张卡，但持卡时的权益可能不一样，只当候选
  const old = productMatch('Citi Premier Card', 'Citi');
  assert.deepEqual([old.id, old.cands[0]], ['', { id: 'citi-strata-premier', why: 'formerly' }]);
});

// ---------- 两个小工具（编的卡） ----------
test('tools/catalog-keys.mjs：卡 id、「卡 id:福利 key」、「卡 id:攒点规则 / 共用上限的 key」排好序，同一个 key 的几条只算一个；少了的列出来', () => {
  const cards = [
    { id: 'zz-card', benefits: [{ key: 'b' }, { key: 'a' }, { key: 'a' }], earn: [{ key: 'rot', limit: { usd: 1, per: 'quarter' } }, { key: 'pick', limit: { key: 'pool', usd: 1, per: 'year' } }, { rate: 1 }],
      goals: [{ key: 'tier' }, { key: 'nights' }], perks: [{ kind: 'travel', text: 'x', key: 'lounge', parts: [{ key: 'pp' }, { key: 'club' }] }, { kind: 'service', text: 'y' }] },
    { id: 'aa-card', benefits: [] },
    { id: 'mm-card' },
  ];
  const k = catalogKeys(cards);
  assert.deepEqual(k, { cards: ['aa-card', 'mm-card', 'zz-card'], benefits: ['zz-card:a', 'zz-card:b'], earn: ['zz-card:pick', 'zz-card:pool', 'zz-card:rot'], goals: ['zz-card:nights', 'zz-card:tier'],
    perks: ['zz-card:lounge', 'zz-card:lounge:club', 'zz-card:lounge:pp'], deposits: [], regions: [] });
  // 权益说明的 key（登记状态记着它）也只能多不能少；没有 key 的说明不进清单
  assert.deepEqual(missingKeys({ perks: ['zz-card:lounge', 'zz-card:gone'] }, k), ['perk:zz-card:gone']);
  // 消费达标的 key 也只能多不能少（卡的 goals 记着它）
  assert.deepEqual(missingKeys({ goals: ['zz-card:tier', 'zz-card:gone'] }, k), ['goal:zz-card:gone']);
  // 存款产品的 id 也只能多不能少（账户记着它）
  const kd = catalogKeys(cards, [{ id: 'yy-save' }, { id: 'bb-check' }]);
  assert.deepEqual(kd.deposits, ['bb-check', 'yy-save']);
  assert.deepEqual(missingKeys({ deposits: ['bb-check', 'old-save'] }, kd), ['deposit:old-save']);
  // 利率地区：账户选过的 rateRegion 对着它，改名、删掉都算少了
  const kr = catalogKeys(cards, [{ id: 'yy-save', regions: [{ key: 'north' }, { key: 'east' }] }, { id: 'bb-check' }]);
  assert.deepEqual(kr.regions, ['yy-save:east', 'yy-save:north']);
  assert.deepEqual(missingKeys({ regions: ['yy-save:north', 'yy-save:south'] }, kr), ['region:yy-save:south']);
  assert.deepEqual(missingKeys({ cards: ['aa-card', 'old-card'], benefits: ['zz-card:a', 'zz-card:gone'], earn: ['zz-card:rot', 'zz-card:old'] }, k), ['old-card', 'zz-card:gone', 'zz-card:old']);
  assert.deepEqual(missingKeys({}, k), []);
  assert.deepEqual(missingKeys(k, catalogKeys([...cards, { id: 'new-card', benefits: [{ key: 'x' }] }])), [], '只多不少');
});

test('tools/catalog-report.mjs：没核对过的在前、再按核对日期从早到晚；--stale N 只要 N 天以上没核对的；参数', () => {
  const cards = [
    { id: 'b-new', name: 'B', issuer: 'amex', verified: '2026-11-30', asOf: '2026-11', sources: ['https://example.com/b'] },
    { id: 'c-none', name: 'C', issuer: 'chase', verified: '', asOf: '2026-06', sources: [] },
    { id: 'a-old', name: 'A', issuer: 'nope', verified: '2026-09-01', asOf: '2026-09', sources: [] },
  ];
  const rows = reportRows(cards, '2026-12-03');
  assert.deepEqual(rows.map(r => [r.id, r.verified, r.days]), [['c-none', '', null], ['a-old', '2026-09-01', 93], ['b-new', '2026-11-30', 3]]);
  assert.deepEqual([rows[0].issuer, rows[1].issuer], ['Chase', 'nope'], '发卡行写名字，不认识的写原样');
  assert.deepEqual(reportRows(cards, '2026-12-03', { stale: 30 }).map(r => r.id), ['c-none', 'a-old']);
  assert.deepEqual(reportRows(cards, '2026-12-03', { stale: 3 }).map(r => r.id), ['c-none', 'a-old', 'b-new'], '正好 N 天也算');
  assert.deepEqual(parseArgs(['--stale', '30', '--json']), { stale: 30, json: true, today: '', help: false, error: '' });
  assert.equal(parseArgs(['--today', '2026-12-03']).today, '2026-12-03');
  assert.ok(parseArgs(['--stale', 'x']).error);
  assert.ok(parseArgs(['--stale']).error);
  assert.ok(parseArgs(['--today', '2026-02-30']).error);
  assert.ok(parseArgs(['--what']).error);
});

test('回归：Notion 写的 Bank 要整段对上发卡行的名字、短名、aka——「American Airlines Credit Union」不是 American Express；「US Bank」「BOA」「Citi / Citibank」「Cap One」照样认得', () => {
  assert.equal(productMatch('Green', 'American Airlines Credit Union').id, '');
  assert.equal(productMatch('Green', 'American Express').id, 'amex-green');
  assert.equal(productMatch('US Bank Altitude Go Visa Signature Card', 'US Bank').id, 'usbank-altitude-go');
  assert.equal(productMatch('BOA Premium Rewards Elite', 'BOA').id, 'boa-premium-rewards-elite');
  assert.equal(productMatch('Custom Cash Card', 'Citi / Citibank').id, 'citi-custom-cash');
  assert.equal(productMatch('Venture Rewards', 'Cap One').id, 'capone-venture');
});

test('福利的适用范围和出处：who 是 all / cohort / promo / targeted；不是 all 的写清楚资格条件（cond）；promo 有结束的日子；opened 是合法日期；src 是 https 网址', () => {
  for (const c of CARDS) {
    c.benefits.forEach((b, i) => {
      const at = `${c.id}.benefits[${i}]（${b.key}）`;
      if (b.who !== undefined) assert.ok(['all', 'cohort', 'promo', 'targeted', 'qualify'].includes(b.who), `${at}：who「${b.who}」`);
      // 每期重新确认：只给要确认资格的、按周期重置的（确认记在「key@这一期第一天」）
      if (b.confirm !== undefined) assert.ok(b.confirm === 'period' && b.who && b.who !== 'all' && ['month', 'quarter', 'half', 'year'].includes(b.period), `${at}：confirm「${b.confirm}」`);
      // 每期重新确认的只写一条、不进互斥组：引擎不把它和前后几条连成一期（确认按期记），setOpt 的互斥也按福利的 key 找
      if (b.confirm === 'period') {
        assert.equal(c.benefits.filter(x => x.key === b.key).length, 1, `${at}：每期重新确认的 key 只写一条`);
        assert.equal(b.optGroup, undefined, `${at}：每期重新确认的不放进 optGroup`);
      }
      if (b.who && b.who !== 'all') assert.ok(b.cond !== undefined, `${at}：只有部分持卡人才有的要写资格条件 cond（哪一批、什么活动、要不要登记）`);
      if (b.who === 'promo') assert.ok(isDay(b.until), `${at}：限时活动要写结束的日子 until`);
      if (b.holder !== undefined) assert.ok(['primary', 'account', 'each'].includes(b.holder), `${at}：holder 要说明主卡、共享账户或独立持卡人权益`);
      if (b.optGroup !== undefined) assert.ok(safeKey(b.optGroup) && b.who && b.who !== 'all', `${at}：互斥资格组只能用于需确认适用范围的福利`);
      if (b.opened !== undefined) {
        assert.ok(b.who === 'cohort', `${at}：opened 只给某一批开户的（who: 'cohort'）`);
        for (const k of Object.keys(b.opened)) assert.ok(['from', 'until'].includes(k) && isDay(b.opened[k]), `${at}：opened.${k}`);
      }
      if (b.src !== undefined) {
        assert.ok(Array.isArray(b.src) && b.src.length, `${at}：src 是出处的数组`);
        for (const u of b.src) assert.match(u, /^https:\/\/[^/\s]+\.[^/\s]+/, `${at}：出处「${u}」`);
      }
    });
  }
});

test('以前的年费（fees）、资料变动（changes）：日期合法、从早到晚、不晚于资料版本；以前的年费是不小于 0 的整数', () => {
  for (const c of CARDS) {
    if (c.fees !== undefined) {
      assert.ok(Array.isArray(c.fees), `${c.id}：fees 是数组`);
      c.fees.forEach((f, i) => {
        assert.ok(Number.isInteger(f.fee) && f.fee >= 0 && isDay(f.until), `${c.id}.fees[${i}]`);
        if (i) assert.ok(cmpDay(c.fees[i - 1].until, f.until) < 0, `${c.id}.fees 要按 until 从早到晚`);
      });
    }
    if (c.changes !== undefined) {
      assert.ok(Array.isArray(c.changes), `${c.id}：changes 是数组`);
      for (const x of c.changes) assert.ok(isDay(x.date) && cmpDay(x.date, CATALOG_VERSION) <= 0, `${c.id}：changes 的日子「${x.date}」`);
    }
  }
});

test('核对结果（src/data/checks.js）：每一条都是资料库里有的卡；ok 是 \'\' 或者不晚于 at 的日子；result 认得；没成功的写了哪几项没确认；成功的没有待确认的项目', () => {
  const ids = new Set(CARDS.map(c => c.id));
  for (const [id, ch] of Object.entries(CHECKS)) {
    assert.ok(ids.has(id), `checks.js 里的「${id}」资料库里没有`);
    assert.ok(isDay(ch.at) && (ch.ok === '' || (isDay(ch.ok) && cmpDay(ch.ok, ch.at) <= 0)), `${id}：ok / at`);
    assert.ok(['ok', 'partial', 'failed'].includes(ch.result), `${id}：result`);
    assert.equal(ch.result === 'ok', ch.open.length === 0, `${id}：成功的没有待确认项目，没成功的要写哪几项`);
    if (ch.result === 'ok') assert.equal(ch.ok, ch.at, `${id}：最近一次成功了，ok 就是那天`);
  }
  // 卡片资料里不手写 verified：只从 checks.js 来（「看到了官网」不等于核对完了）
  for (const c of CARDS) assert.equal(c.verified, (CHECKS[c.id] && CHECKS[c.id].ok) || '');
});

test('复查发现的：Apple Card 换发卡行照 Apple 2026-01-07 的正式公告写（自动核对因为产品页没提，把它写成了传闻），Savings「没有费用」照 apple.com 写（因为支持页没写被删了）', () => {
  const NEWS = 'https://www.apple.com/newsroom/2026/01/chase-to-become-new-issuer-of-apple-card/';
  const card = CARDS.find(c => c.id === 'apple-card');
  assert.ok(card.sources.includes(NEWS) && card.sources.includes('https://www.apple.com/apple-card/financial-health/'));
  assert.deepEqual(card.changes.map(x => x.date), ['2026-01-07']);
  const texts = [...card.tips, ...ISSUERS.apple.rules.map(r => r.text), ...PROGRAMS.apple.tips].map(l => [l.en, l['zh-Hans'], l['zh-Hant-TW']]).flat();
  const issuerLines = texts.filter(s => /Chase/.test(s));
  assert.equal(issuerLines.length, 9, '卡、发卡行、积分三处，各三种语言');
  for (const s of issuerLines) {
    assert.doesNotMatch(s, /有消息|Reported|消息說|没提|沒提|say nothing/, s);
    assert.match(s, /2026|正式|officially/, s);
    assert.match(s, /24/, '约 24 个月：' + s);
    assert.match(s, /Goldman Sachs/, '过渡完成以前仍是 Goldman Sachs：' + s);
  }
  const savings = PROGRAMS.apple.redeem.find(r => /Savings/.test(r.name.en)).note;
  assert.match(savings.en, /No fees/);
  assert.match(savings['zh-Hans'], /没有费用/);
  assert.match(savings['zh-Hant-TW'], /沒有費用/);
});

function checkApy(at, a) {
  if (a !== null) {
      // 写了官方利率就要写清楚哪天看到、出处；分档、条件、促销照实写
      assert.ok(a.value === null || (typeof a.value === 'number' && a.value >= 0 && a.value <= 100), `${at}.apy.value`);
      assert.ok(isDay(a.seen) && /^https:\/\//.test(a.src) && typeof a.uniform === 'boolean', `${at}.apy：要写 seen、src、uniform`);
      if (a.from !== undefined) assert.ok(isDay(a.from), `${at}.apy.from`);
      if (a.cond !== undefined) checkText(`${at}.apy.cond`, a.cond, { allowString: false });
    }
}

test('DEPOSITS（公开的存款产品）：id 不重复、写法固定；官方名称、品牌、银行、类型、候选用的字都有；利率只照官网写（数、哪天看到、出处），没核对过是 null；给人看的说明三种语言', () => {
  const ids = DEPOSITS.map(d => d.id);
  assert.equal(new Set(ids).size, ids.length, '存款产品的 id 重复了');
  for (const d of DEPOSITS) {
    const at = `DEPOSITS ${d.id}`;
    assert.match(d.id, /^[a-z0-9]+(?:-[a-z0-9]+)*$/, `${at}：id`);
    assert.deepEqual(Object.keys(d).filter(k => !['id', 'name', 'brand', 'bank', 'kind', 'match', 'aka', 'formerly', 'apy', 'family', 'regions', 'note', 'transitions', 'sources', 'asOf'].includes(k)), [], `${at} 有不认识的字段`);
    if (d.family !== undefined) assert.equal(typeof d.family, 'boolean');
    if (d.regions !== undefined) {
      assert.ok(Array.isArray(d.regions) && d.regions.length);
      assert.equal(new Set(d.regions.map(r => r.key)).size, d.regions.length);
      for (const r of d.regions) { assert.ok(safeKey(r.key)); checkText(at + '.region', r.label, { allowString: false }); checkApy(at + '.region:' + r.key, r.apy); }
    }
    for (const k of ['name', 'brand', 'bank']) assert.ok(typeof d[k] === 'string' && d[k].trim(), `${at}.${k}`);
    assert.ok(['checking', 'savings', 'mm', 'cd', 'brokerage'].includes(d.kind), `${at}.kind`);
    assert.ok(Array.isArray(d.match) && d.match.length && d.match.every(m => typeof m === 'string' && m.trim()), `${at}.match：候选靠它`);
    assert.match(d.asOf, /^\d{4}-\d{2}$/, `${at}.asOf`);
    if (d.note !== undefined) checkText(`${at}.note`, d.note, { allowString: false });
    for (const u of d.sources || []) assert.match(u, /^https:\/\//, `${at}.sources`);
    checkApy(at, d.apy);
  }
});

test('换发卡行 / 换银行（transitions）：公告日期、预计、实际生效分开写；实际生效只照正式出处写（没生效是 \'\'），出处是 https；发卡银行是法律上的名字', () => {
  const all = [...CARDS.map(c => [`CARDS ${c.id}`, c]), ...DEPOSITS.map(d => [`DEPOSITS ${d.id}`, d])];
  for (const [at, p] of all) {
    if (p.bank !== undefined) assert.ok(typeof p.bank === 'string' && p.bank.trim(), `${at}.bank`);
    for (const [i, x] of (p.transitions || []).entries()) {
      const w = `${at}.transitions[${i}]`;
      assert.deepEqual(Object.keys(x).filter(k => !['to', 'announced', 'expected', 'effective', 'src'].includes(k)), [], `${w} 有不认识的字段`);
      assert.ok(typeof x.to === 'string' && x.to.trim() && isDay(x.announced), `${w}：要写 to、announced`);
      assert.ok(x.effective === '' || isDay(x.effective), `${w}.effective：没生效写 ''，生效了写日子（不拿预计的时间代替）`);
      assert.ok(Array.isArray(x.src) && x.src.length && x.src.every(u => /^https:\/\//.test(u)), `${w}.src`);
      if (x.expected !== undefined && typeof x.expected !== 'string') checkText(`${w}.expected`, x.expected, { allowString: false });
    }
  }
  // Apple Card：2026-01-07 正式宣布换成 Chase，还没生效（发卡银行仍是 Goldman Sachs Bank USA）；Apple Card 和 Apple 的储蓄账户是两个产品
  const apple = CARDS.find(c => c.id === 'apple-card');
  assert.deepEqual([apple.bank, apple.transitions.map(x => [x.announced, x.effective])], ['Goldman Sachs Bank USA', [['2026-01-07', '']]]);
  assert.ok(apple.transitions[0].src.includes('https://learn.applecard.apple/transition'));
  const savings = DEPOSITS.find(d => d.id === 'apple-savings');
  assert.ok(savings && savings.kind === 'savings' && savings.id !== apple.id);
});

test('tools/catalog-keys.mjs 的名字：发布过的官方名称只往里加；改名时旧名字不在 aliases / formerly / aka 里就列出来', () => {
  const cards = [{ id: 'zz-card', name: 'New Name Card', short: 'New', formerly: ['Old Name Card'] }, { id: 'yy-card', name: 'Renamed Card', short: 'Renamed' }];
  const deps = [{ id: 'xx-save', name: 'Online Savings', aka: ['Old Savings'] }];
  const issuers = { ii: { name: 'Brand', short: 'Brand', aka: ['Brand / Bank'] } };
  assert.deepEqual(currentNames(cards, deps, issuers), { 'card:zz-card': ['New Name Card'], 'card:yy-card': ['Renamed Card'], 'deposit:xx-save': ['Online Savings'], 'issuer:ii': ['Brand'] });
  const old = { 'card:zz-card': ['Old Name Card'], 'card:yy-card': ['Gone Name Card'], 'deposit:xx-save': ['Old Savings'], 'issuer:ii': ['Brand / Bank'], 'card:deleted': ['Whatever'] };
  assert.deepEqual(lostNames(old, cards, deps, issuers), ['card:yy-card「Gone Name Card」'], '旧名字挪进 formerly / aka 的不算；实体不在了归 missingKeys 管');
  assert.deepEqual(mergeNames(old, currentNames(cards, deps, issuers))['card:zz-card'], ['Old Name Card', 'New Name Card'], '先后顺序留着，不重复');
});

test('卡片页上给人看的字：「待确认」写在对应的项目旁边（pending 对得上这张卡、这个积分计划真有的项目），不写开发上的解释（先没放进追踪、本轮、按已知的写、不生成历史额度……）', () => {
  const DEV = /先没放进|暂时没放进|没放进追踪|先不追踪|本轮|按已知的|不生成历史|先作说明|待联网核对|待連網核對|旧资料|舊資料|核对日志|核对记录|核對紀錄|非政策生效日|官方复核|官方複核|已核实|已核實|not tracked (yet|here)|isn[’']t tracked|this review|to be verified online|audit log|prior catalog|Official review|not verified/;
  // 「待确认」那一句只写政策缺什么，不写这一次核对的过程（这次没打开、没写进来）；正文里「这次没用完的额度」「isn’t included in」是正常说法，只查 pending
  const PENDING_DEV = /这次没(?:打开|核实|核对|找到|写)|這次沒(?:打開|核實|核對|找到|寫)|没写进来|沒寫進來|(?:wasn|weren)[’']t confirmed this time|isn[’']t included(?: here| yet)?[.;,]/;
  const texts = [];
  for (const c of CARDS) {
    for (const x of [...(c.perks || []).map(p => (p && typeof p === 'object' && 'kind' in p ? p.text : p)), ...(c.tips || []), ...(c.timed || []).map(y => y.text)]) texts.push([c.id, x]);
    for (const b of c.benefits || []) for (const x of [b.note, b.cond]) if (x) texts.push([c.id + ':' + b.key, x]);
    for (const r of c.earn || []) for (const x of [r.note, r.cap]) if (x) texts.push([c.id + ':earn', x]);
    // 「资料变动」写卡的政策改了什么，不写资料库自己的核对、更正记录（那在 docs/CATALOG_LOG.md）
    for (const x of c.changes || []) texts.push([c.id + ':change', x.what]);
    const refs = [...cardRefs(c, CATALOG_VERSION), 'perks'];
    for (const [i, p] of (c.pending || []).entries()) {
      assert.ok(refs.includes(p.on), `${c.id}.pending[${i}]：没有「${p.on}」这一项`);
      checkText(`${c.id}.pending[${i}].text`, p.text, { allowString: false });
      for (const lang of ['en', 'zh-Hans', 'zh-Hant-TW']) {
        assert.doesNotMatch(String(p.text[lang]), DEV, `${c.id}.pending[${i}]（${lang}）`);
        assert.doesNotMatch(String(p.text[lang]), PENDING_DEV, `${c.id}.pending[${i}]（${lang}）`);
      }
    }
  }
  for (const [k, p] of Object.entries(PROGRAMS)) {
    for (const x of [...(p.tips || []), ...p.redeem.map(r => r.note)]) texts.push(['program:' + k, x]);
    const refs = [...programRefs(p, CATALOG_VERSION), 'partners'];
    for (const [i, x] of (p.pending || []).entries()) {
      assert.ok(refs.includes(x.on), `PROGRAMS.${k}.pending[${i}]：没有「${x.on}」这一项`);
      checkText(`PROGRAMS.${k}.pending[${i}].text`, x.text, { allowString: false });
      for (const lang of ['en', 'zh-Hans', 'zh-Hant-TW']) assert.doesNotMatch(String(x.text[lang]), PENDING_DEV, `PROGRAMS.${k}.pending[${i}]（${lang}）`);
    }
  }
  for (const [k, iss] of Object.entries(ISSUERS)) for (const r of iss.rules) texts.push(['issuer:' + k, r.text]);
  for (const [where, l] of texts) for (const lang of ['en', 'zh-Hans', 'zh-Hant-TW']) assert.doesNotMatch(String(typeof l === 'string' ? l : l[lang]), DEV, `${where}（${lang}）`);
});

test('消费达标（goals）：字段认得；key 稳定、一张卡里不重复；固定门槛和奖励一一对应、从小到大，每满多少给一次的金额是正数，不用消费的只记到账；期、奖励、谁的消费认得；出处是 https', () => {
  for (const c of CARDS) {
    const keys = new Set();
    for (const [i, g] of (c.goals || []).entries()) {
      const at = `${c.id}.goals[${i}]`;
      assert.deepEqual(Object.keys(g).filter(k => !GOAL_FIELDS.includes(k)), [], `${at}：认不出的字段`);
      assert.ok(/^[A-Za-z0-9_-]+$/.test(g.key) && !keys.has(g.key), `${at}：key「${g.key}」`);
      keys.add(g.key);
      assert.ok(['eliteNight', 'freeNight', 'status', 'points', 'credit', 'choice', 'earn'].includes(g.kind), `${at}：kind`);
      assert.ok(['year', 'cardYear', 'statementYear', 'month', 'open', 'statusYear'].includes(g.period), `${at}：period`);
      if (g.basis !== undefined) assert.equal(g.basis, 'loyaltyPoints', `${at}：basis`);
      if (g.period === 'statusYear') assert.equal(g.basis, 'loyaltyPoints', `${at}：会籍资格年度按积分计`);
      const shapes = [Array.isArray(g.steps), typeof g.every === 'number', g.deposit === true].filter(Boolean).length;
      assert.equal(shapes, 1, `${at}：steps、every、deposit 只能有一种`);
      if (g.steps) {
        assert.ok(g.steps.length && g.steps.every((x, j) => Number.isFinite(x) && x > 0 && (!j || x > g.steps[j - 1])), `${at}：steps 从小到大的正数`);
        assert.equal((g.rewards || []).length, g.steps.length, `${at}：rewards 和 steps 一一对应`);
      } else assert.ok(g.reward !== undefined && g.rewards === undefined, `${at}：每满多少一次、不用消费的写 reward`);
      if (typeof g.every === 'number') assert.ok(g.every > 0, `${at}：every`);
      if (g.deposit) assert.notEqual(g.period, 'open', `${at}：每期自动给的要写是哪一种期`);
      if (g.holder !== undefined) assert.ok(['primary', 'account'].includes(g.holder), `${at}：holder`);
      for (const k of ['from', 'until']) if (g[k] !== undefined) assert.ok(isDay(g[k]), `${at}.${k}`);
      assert.ok(Array.isArray(g.src) && g.src.length && g.src.every(u => /^https:\/\//.test(u)), `${at}：src`);
    }
  }
});
