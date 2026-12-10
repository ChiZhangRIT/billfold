// 开卡 / 开户 offer 是自己的历史记录（core/cards.js 的 perkInfo、holdInfo、saveCard 里的几项，accounts.js 的 closeInfo、利率）：
// 附带的权益按自己的开卡 / 开户日期算到期（写了最后一天按它），30 天内结束进概览；条款的持有要求和自己设的持有期限分开算、分开说；
// 这个账户的利率和官网公开的利率分开存；资料库更新（新客 offer、限时活动结束、年费涨了）一条都不改这些。全是编的数据
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { normalizeState, normalizeRecord, normalizePerks, canon, blankState } from '../src/core/store.js';
import { perkInfo, holdInfo, saveCard, validateCard, blankCard } from '../src/core/cards.js';
import { saveAccount, validateAccount, blankAccount, closeInfo } from '../src/core/accounts.js';
import { actionItems } from '../src/core/overview.js';
import { useCatalog } from '../src/core/catalog.js';
import { L } from '../src/data/l.js';

const DAY = '2026-12-03';
after(() => useCatalog());

test('附带的权益：开卡 / 开户 + 几个月 / 几天（那一天也算），写了最后一天按它；不知道开卡日期也没写最后一天的算不出来', () => {
  const b = { perks: normalizePerks([
    { key: 'op_a', name: '首年返现翻倍', months: 12 },
    { key: 'op_b', name: '前 90 天餐饮多给', days: 90, months: 3 },
    { key: 'op_c', name: '写明到哪天', months: 6, until: '2026-12-31' },
    { name: '没写期限' },
  ]) };
  assert.deepEqual(b.perks.map(p => [p.key, p.months, p.days]), [['op_a', 12, null], ['op_b', null, 90], ['op_c', 6, null], ['op_3', null, null]], '天数、月数只留一个（留天数）；没有 key 的按位置补');
  assert.deepEqual(perkInfo(b, '2026-01-15', DAY).map(p => [p.name, p.end, p.kind, p.left]), [
    ['首年返现翻倍', '2027-01-15', 'est', 43], ['前 90 天餐饮多给', '2026-04-15', 'est', -232], ['写明到哪天', '2026-12-31', 'set', 28], ['没写期限', '', '', null]]);
  assert.deepEqual(perkInfo(b, '', DAY).map(p => p.end), ['', '', '2026-12-31', '']);
  assert.deepEqual(perkInfo({}, '2026-01-15', DAY), []);
});

test('条款的持有要求：开卡 / 开户日期 + 几个月 / 几天；只写了原话也算；和自己设的持有期限分开算（closeInfo）', () => {
  assert.deepEqual(holdInfo({ holdMonths: 6, holdNote: ' 6 个月内关户扣回 ' }, '2026-10-02', DAY), { date: '2027-04-02', months: 6, days: null, note: '6 个月内关户扣回', left: 120 });
  assert.deepEqual(holdInfo({ holdDays: 90 }, '', DAY), { date: '', months: null, days: 90, note: '', left: null });
  assert.deepEqual(holdInfo({ holdNote: '编的追回条件' }, '2026-10-02', DAY).date, '');
  assert.equal(holdInfo({}, '2026-10-02', DAY), null);
  const acc = (f) => normalizeRecord('accounts', { id: 'a', openDate: '2026-10-02', ...f });
  const ci = closeInfo(acc({ bonus: { holdMonths: 6, paid: '' } }), DAY);
  assert.deepEqual([ci.own.date, ci.terms && ci.terms.date, ci.until, ci.kind], ['2027-03-31', '2027-04-02', '2027-04-02', 'wait'], '180 天是 2027-03-31，条款是 2027-04-02：两个都留着，提醒按晚的那个');
  const later = closeInfo(acc({ safeDays: 200, bonus: { holdMonths: 6, paid: '' } }), DAY);
  assert.deepEqual([later.own.date, later.until], ['2027-04-20', '2027-04-20'], '自己设的比条款晚：按自己的');
  assert.equal(closeInfo(acc({ bonus: { paid: '' } }), DAY).terms, null);
});

test('编辑页交来的：依据、持有要求、附带的权益存成整理好的样子（全空的权益扔掉，key 照留，原来那一项上不认识的字段留着）；写了期限没写名字、期限不对的报错', () => {
  const s = blankState();
  const input = { ...blankCard(''), name: '编的旅行卡', openDate: '2026-05-10', sub: { offer: '50k', paid: '', ref: ' https://example.com/terms ', holdMonths: '12', holdDays: '', holdNote: ' 一年内关卡收回 ',
    perks: [{ key: 'op_x', name: ' 首年翻倍 ', months: '12', days: '', until: '' }, { name: '', months: '', days: '', until: '' }] } };
  assert.deepEqual(validateCard(input), {});
  const c = saveCard(s, input, 1000);
  assert.deepEqual([c.sub.ref, c.sub.holdMonths, c.sub.holdDays, c.sub.holdNote], ['https://example.com/terms', 12, null, '一年内关卡收回']);
  assert.deepEqual(c.sub.perks, [{ key: 'op_x', name: '首年翻倍', months: 12, days: null, until: '' }]);
  s.data.cards[c.id].sub.perks[0].future = 1;
  const c2 = saveCard(s, { ...c, sub: { ...c.sub, perks: [{ key: 'op_x', name: '首年翻倍', months: '', days: '365', until: '' }] } }, 2000);
  assert.deepEqual(c2.sub.perks, [{ key: 'op_x', name: '首年翻倍', months: null, days: 365, until: '', future: 1 }], '改成天数；新版加的字段留着');
  const bad = (perks, hold = {}) => validateCard({ ...input, sub: { ...input.sub, ...hold, perks } });
  assert.deepEqual(bad([{ name: '', months: '6' }]), { 'sub.perks': 'edit.err.perkName' });
  assert.deepEqual(bad([{ name: '编的', months: '200' }]), { 'sub.perks': 'edit.err.perkN' });
  assert.deepEqual(bad([{ name: '编的', until: '12/31' }]), { 'sub.perks': 'edit.err.date' });
  assert.deepEqual(bad([], { holdMonths: '0' }), { 'sub.holdMonths': 'edit.err.months' });
});

test('账户：这个账户的利率（哪天确认）和官网公开利率分开存，存公开利率不改账户的；开户奖励的依据、持有要求、权益和卡一样', () => {
  const s = blankState();
  const input = { ...blankAccount(), name: '编的储蓄', bank: 'Maple Bank', openDate: '2026-10-02', apy: '3.60%', apyAt: '2026-11-27', pubApy: '3.5 APY', pubApyAt: '2026-12-01',
    bonus: { ...blankAccount().bonus, amount: '300', holdMonths: '6', holdNote: '编的追回条件', ref: '开户时的条款', perks: [{ name: '编的限期返现', days: '90' }] } };
  assert.deepEqual(validateAccount(input), {});
  const a = saveAccount(s, input, 1000);
  assert.deepEqual([a.apy, a.apyAt, a.pubApy, a.pubApyAt], [3.6, '2026-11-27', 3.5, '2026-12-01']);
  assert.deepEqual([a.bonus.holdMonths, a.bonus.holdNote, a.bonus.ref, a.bonus.perks.map(p => [p.name, p.days])], [6, '编的追回条件', '开户时的条款', [['编的限期返现', 90]]]);
  assert.match(a.bonus.perks[0].key, /^op_/);
  const b = saveAccount(s, { ...a, pubApy: '3.25' }, 2000);
  assert.deepEqual([b.apy, b.pubApy], [3.6, 3.25], '公开利率变了：账户的利率不动');
  assert.deepEqual(validateAccount({ ...input, pubApy: '200', apyAt: '昨天' }), { pubApy: 'edit.err.apy', apyAt: 'edit.err.date' });
});

test('概览：附带的权益 30 天内结束才列（结束那天也算，过了不列；关掉的卡、关户的账户不列）；条款要求的日子比自己设的晚时，关户提醒按条款的那天、写明是条款的', () => {
  const card = (id, perks, f = {}) => normalizeRecord('cards', { id, name: id, openDate: '2026-06-03', status: 'active', updatedAt: 1, sub: { paid: '', perks }, ...f });
  const s = normalizeState({ data: { cards: {
    c_30: card('c_30', [{ key: 'op_1', name: '编的半年权益', months: 6 }, { key: 'op_2', name: '编的早结束', days: 30 }], { openDate: '2026-07-02' }),
    c_today: card('c_today', [{ key: 'op_1', name: '今天结束', until: DAY }]),
    c_31: card('c_31', [{ key: 'op_1', name: '31 天后', until: '2027-01-03' }]),
    c_closed: card('c_closed', [{ key: 'op_1', name: '关掉的卡', until: '2026-12-10' }], { status: 'closed' }),
  }, accounts: {
    a_hold: { id: 'a_hold', name: 'a_hold', openDate: '2026-06-10', updatedAt: 1, bonus: { amount: 100, paid: 'yes', got: '2026-09-01', holdMonths: 6, perks: [{ key: 'op_1', name: '编的开户权益', until: '2026-12-20' }] } },
  }, usage: {} } });
  const items = actionItems(s, DAY).filter(i => i.kind === 'perk' || i.kind === 'safe');
  // 关户提醒按已知持有期里晚的那个：自设 12月7日、条款 12月10日 → 12月10日，写明是条款的
  assert.deepEqual(items.map(i => [i.kind, i.id, i.days, i.vars.perk || i.vars.which]), [
    ['perk', 'c_today', 0, '今天结束'], ['safe', 'a_hold', 7, 'terms'], ['perk', 'a_hold', 17, '编的开户权益'], ['perk', 'c_30', 30, '编的半年权益']]);
});

test('资料库更新（新客 offer 写进资料库的限时活动结束了、年费涨了）：自己的开卡奖励、依据、持有要求、附带的权益一个字不改，到期照原来的开卡日期算', () => {
  const P = (f) => ({ id: 'x-prem', issuer: 'amex', name: 'Premier Sample Card', short: 'Premier Sample', network: 'amex', kind: 'personal', fee: 395, program: 'mr',
    face: ['#111111', '#333333'], earn: [{ rate: 1, cats: ['other'] }], benefits: [], perks: [], sources: [], verified: '', asOf: '2026-06', ...f });
  useCatalog([P({ benefits: [{ key: 'first', name: L('First-year match', '首年翻倍', '首年加倍'), value: 100, period: 'once', who: 'promo', from: '2025-01-01', until: '2027-12-31', cond: L('New', '新户', '新戶') }] })]);
  const s = normalizeState({ data: { cards: { c_1: { id: 'c_1', product: 'x-prem', openDate: '2026-05-10', updatedAt: 1, status: 'active',
    sub: { offer: '编的 80k', req: '编的要求', spend: 6000, months: 6, paid: 'yes', got: '2026-09-01', ref: '编的依据', holdMonths: 12, holdNote: '编的追回',
      perks: [{ key: 'op_1', name: '首年翻倍（自己记的）', months: 12 }] } } }, accounts: {}, usage: {} } });
  const before = canon(s);
  // 新客 offer 换了：限时活动提前结束、年费涨价
  useCatalog([P({ fee: 495, fees: [{ fee: 395, until: '2026-12-31' }], benefits: [{ key: 'first', name: L('First-year match', '首年翻倍', '首年加倍'), value: 100, period: 'once', who: 'promo', from: '2025-01-01', until: '2026-06-30', cond: L('New', '新户', '新戶') }] })]);
  const again = normalizeState(JSON.parse(JSON.stringify(s)));
  assert.equal(canon(again), before, '重新读一遍也一样：资料库不碰开卡奖励');
  assert.deepEqual(perkInfo(again.data.cards.c_1.sub, '2026-05-10', DAY).map(p => [p.end, p.left]), [['2027-05-10', 158]], '按自己的开卡日期算，不跟着资料库的活动提前结束');
  assert.deepEqual(holdInfo(again.data.cards.c_1.sub, '2026-05-10', DAY).date, '2027-05-10');
});
