// core/store.js：整理记录（cards / accounts / usage）、合并、修改时间、软删除、writeRecord、名字、哈希。测试只用编出来的数据（仓库是公开的）
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  blankState, normalizeState, normalizeRecord, normalizeCard, normalizeAccount, normalizeUsage, normalizeExtra, normalizeReminders, normalizeSub, normalizeAccBonus,
  mergeStates, mergeRecord, canon, pick, stamp, stampRecord, deletedRecord, restoredRecord, newId, setSetting, writeRecord, ensureSeeds, fileProblem,
  normName, hash64, live, copySafe, numOrNull, usdOrNull,
  COLLECTIONS, CARD_STATUS, ACCOUNT_STATUS, ACCOUNT_KINDS, PERIODS, SAFE_DAYS, DEFAULT_SETTINGS,
} from '../src/core/store.js';

/** FNV-1a 64 的参考实现（BigInt），用来核对 store.js 里不用 BigInt 的写法 */
const fnvRef = s => {
  let h = 0xcbf29ce484222325n;
  for (const b of new TextEncoder().encode(s)) { h ^= BigInt(b); h = (h * 0x100000001b3n) & 0xffffffffffffffffn; }
  return h.toString(36);
};

// ---------- 整理 ----------
test('blankState：五个集合 cards / accounts / usage / vouchers / merchants（第 4 批加了券，2026-12-11 加了自己记的商家；旧版不认识的集合原样留着），app 标识 billfold；取值的列表和默认值', () => {
  const s = blankState();
  assert.deepEqual([s.app, s.v], ['billfold', 2], 'v2：奖励到账换成了三种（到了 / 没到 / 待确认）');
  assert.deepEqual(Object.keys(s.data), COLLECTIONS);
  assert.deepEqual(COLLECTIONS, ['cards', 'accounts', 'usage', 'vouchers', 'merchants']);
  assert.deepEqual([s.settings, s.settingsAt], [{}, {}]);
  assert.notEqual(blankState().data, blankState().data, '每次是新的一份');
  assert.deepEqual(CARD_STATUS, ['active', 'spending', 'closed']);
  assert.deepEqual(ACCOUNT_STATUS, ['open', 'pending', 'closed']);
  assert.deepEqual(ACCOUNT_KINDS, ['checking', 'savings', 'cd', 'mm', 'brokerage', 'other']);
  assert.deepEqual(PERIODS, ['month', 'quarter', 'half', 'year', 'cardYear', '4y', 'once']);
  assert.equal(SAFE_DAYS, 180);
  assert.ok(Object.isFrozen(DEFAULT_SETTINGS));
});

test('整理一张卡：用户写的文字一个字不改，认不出的状态按 active，数字读成数，年费 / 商业卡 null 是「跟着资料库」，不认识的字段原样保留，可重复整理', () => {
  const s = normalizeState({ data: { cards: { c_1: {
    product: 'future-card-id', name: '  我的 旅行卡 ', issuer: 'Citi / Citibank', ending: '31000 · *0909', status: 'weird', openDate: '2025-04-21', closeDate: 'April 2026',
    fee: '95', business: 'yes', au: 1, anniv: '02-29', boost: '75', notes: '策略\n第二行', futureField: { keep: true }, updatedAt: '7',
  } } } });
  const c = s.data.cards.c_1;
  assert.deepEqual([c.name, c.issuer, c.ending, c.notes], ['  我的 旅行卡 ', 'Citi / Citibank', '31000 · *0909', '策略\n第二行']);
  assert.equal(c.product, 'future-card-id', '新版资料库才有的卡原样留着');
  assert.equal(c.closeDate, 'April 2026', '认不出的日期原样留着（算的时候当不知道）');
  assert.deepEqual([c.status, c.fee, c.business, c.au, c.anniv, c.boost], ['active', 95, null, false, '02-29', 75]);
  assert.deepEqual([c.updatedAt, c.createdAt], [7, 7], 'createdAt 缺了补成 updatedAt');
  assert.deepEqual(c.futureField, { keep: true });
  assert.deepEqual([c.hidden, c.extra, c.reminders, c.changes, c.src, c.hintsOff], [[], [], [], [], null, []]);
  assert.deepEqual([c.count524, c.auNote, c.opt], [null, '', {}]);
  assert.deepEqual(normalizeCard({ opt: { promo: true, x: 'yes', 'bad key': true, cohort: false } }, 'x').opt, { cohort: false, promo: true }, '只收真假');
  assert.deepEqual(c.sub, { offer: '', req: '', spend: null, months: null, days: null, basis: '', by: '', spent: null, paid: '', got: '', ref: '', holdMonths: null, holdDays: null, holdNote: '', perks: [] });
  // v1 的卡（奖励里没有 paid）：连着资料库又写着自己的名字，要用新的认卡规则复核一下
  assert.deepEqual(c.check, ['link']);
  assert.equal(canon(normalizeState(s)), canon(s), '整理两次一样');
  assert.equal(normalizeCard({ business: false }, 'x').business, false);
  assert.equal(normalizeCard({ business: true, au: true }, 'x').au, true);
});

test('整理一张卡：年费、加成、周年日的范围（负数、乱写的不收）；开卡奖励的数字；隐藏的福利去重排好、坏的键扔掉', () => {
  const c = (f) => normalizeCard({ id: 'c', ...f });
  assert.deepEqual([c({ fee: -5 }).fee, c({ fee: 'x' }).fee, c({ fee: 0 }).fee, c({ fee: 95.456 }).fee], [null, null, 0, 95.46]);
  assert.deepEqual([c({ boost: 0 }).boost, c({ boost: 2000 }).boost, c({ boost: 25.555 }).boost], [null, null, 25.56]);
  assert.deepEqual(['13-01', '02-30', '2-3', '', 12, '04-31', '12-31'].map(a => c({ anniv: a }).anniv), ['', '', '', '', '', '', '12-31']);
  assert.deepEqual(['active', 'spending', 'closed'].map(st => c({ status: st }).status), ['active', 'spending', 'closed']);
  const sub = normalizeSub({ offer: '90k Bonus Points', spend: '6000', months: 6.4, spent: 1234.567, done: 'true', extra: 1 });
  assert.deepEqual(sub, { offer: '90k Bonus Points', req: '', spend: 6000, months: 6, days: null, basis: '', by: '', spent: 1234.57, paid: 'no', got: '', ref: '', holdMonths: null, holdDays: null, holdNote: '', perks: [], extra: 1 },
    'v1 的 done 只认 true（写了奖励、没到账 → no）；不认识的字段留着');
  assert.deepEqual(normalizeSub(null), { offer: '', req: '', spend: null, months: null, days: null, basis: '', by: '', spent: null, paid: '', got: '', ref: '', holdMonths: null, holdDays: null, holdNote: '', perks: [] });
  assert.deepEqual([normalizeSub({ paid: 'maybe' }).paid, normalizeSub({ paid: 'yes', done: false }).paid], ['', 'yes'], 'v2 的 paid 只认三种，有 paid 就不看 done');
  assert.deepEqual([normalizeSub({ paid: '', days: 90, months: 3 }).days, normalizeSub({ paid: '', days: 90, months: 3 }).months], [90, null], '天数、月数只留一个（天数是原话）');
  assert.deepEqual(c({ hidden: ['b', 'a', 'b', '__proto__', 3, 'bad key'] }).hidden, ['a', 'b']);
});

test('自己加的福利、提醒：value 和 count 二选一，period 认不出的按 year；key 缺了、重了按位置补（每台设备算得一样），不认识的字段留着', () => {
  const extra = normalizeExtra([{ name: '编的额度', value: '10.005', count: 2, period: 'month' }, { key: 'x_1', name: '房券', count: '1', period: 'cardYear' },
    { key: 'x_1', name: '重了的', value: -1, period: 'weekly', future: 1 }, null, 'x', { key: '__proto__', count: 0 }]);
  assert.deepEqual(extra.map(x => x.key), ['x_0', 'x_1', 'x_2', 'x_3']);
  assert.deepEqual(extra.map(x => [x.value, x.count, x.period]), [[10.01, null, 'month'], [null, 1, 'cardYear'], [null, null, 'year'], [null, null, 'year']]);
  assert.equal(extra[2].future, 1);
  assert.equal(canon(normalizeExtra(extra)), canon(extra), '整理过的再整理不变');
  assert.equal(canon(normalizeExtra([{ name: 'a' }, { key: 'x_0', name: 'b' }])), canon(normalizeExtra([{ name: 'a' }, { key: 'x_0', name: 'b' }])), '每次一样');
  assert.deepEqual(normalizeExtra([{ name: 'a' }, { key: 'x_0', name: 'b' }]).map(x => x.key), ['x_0_1', 'x_0'], '被占了的位置再加后缀');
  const rem = normalizeReminders([{ date: '2026-12-20', text: '编的提醒', done: 1 }, { key: 'r_9', text: 7 }]);
  assert.deepEqual(rem, [{ date: '2026-12-20', text: '编的提醒', done: false, key: 'r_0' }, { key: 'r_9', text: '7', date: '', done: false }]);
  assert.deepEqual(normalizeReminders('nope'), []);
});

test('整理一个账户：类型、状态认不出的按默认；利率最多 4 位小数（0–100）；安全关户的天数 1–3650，默认 180；开户奖励', () => {
  const a = normalizeAccount({ id: 'a_1', name: ' 测试储蓄 ', bank: '测试银行', ending: '2468', kind: 'crypto', status: 'frozen', apy: '3.50', rateNote: '编的利率说明', safeDays: '90.4',
    bonus: { amount: '$325', req: '存 $5,000', by: '2027-01-31', done: true, got: '2026-12-01' }, fee: '月费 $12，余额 $1,500 免', notes: '编的笔记', updatedAt: 5 });
  assert.deepEqual([a.name, a.kind, a.status, a.apy, a.rateNote, a.safeDays, a.fee, a.notes], [' 测试储蓄 ', 'other', 'open', 3.5, '编的利率说明', 90, '月费 $12，余额 $1,500 免', '编的笔记']);
  assert.deepEqual(a.bonus, { amount: null, req: '存 $5,000', months: null, days: null, basis: '', by: '2027-01-31', payBy: '', payDays: null, paid: 'yes', got: '2026-12-01', ref: '', holdMonths: null, holdDays: null, holdNote: '', perks: [] },
    '「$325」不是数：开户奖励的数由导入拆好；v1 的 done + 到账日期 → yes');
  assert.deepEqual([a.src, a.check, a.hintsOff], [null, [], []], '有到账日期的不算推断');
  const n = (f) => normalizeAccount({ id: 'a', ...f });
  assert.deepEqual([n({ apy: 0.0105 }).apy, n({ apy: 0.123456 }).apy, n({ apy: -1 }).apy, n({ apy: 101 }).apy, n({}).apy], [0.0105, 0.1235, null, null, null]);
  assert.deepEqual([n({ safeDays: 0 }).safeDays, n({ safeDays: 4000 }).safeDays, n({ safeDays: 'x' }).safeDays, n({ safeDays: 3650 }).safeDays], [180, 180, 180, 3650]);
  assert.deepEqual(['checking', 'savings', 'cd', 'mm', 'brokerage'].map(k => n({ kind: k }).kind), ['checking', 'savings', 'cd', 'mm', 'brokerage']);
  assert.deepEqual(['pending', 'closed'].map(st => n({ status: st }).status), ['pending', 'closed']);
  assert.deepEqual(normalizeAccBonus(undefined), { amount: null, req: '', months: null, days: null, basis: '', by: '', payBy: '', payDays: null, paid: '', got: '', ref: '', holdMonths: null, holdDays: null, holdNote: '', perks: [] });
  assert.equal(canon(normalizeAccount(a)), canon(a));
});

test('整理福利用掉的一笔：金额不是正数的当 0（不丢，页面能看到、能删），最多两位小数；文字原样', () => {
  const u = normalizeUsage({ id: 'u_1', card: 'c_1', benefit: 'resort', date: '2026-12-03', amount: '50.255', note: ' 编的 ', updatedAt: 9 });
  assert.deepEqual([u.card, u.benefit, u.date, u.amount, u.note], ['c_1', 'resort', '2026-12-03', 50.26, ' 编的 ']);
  assert.deepEqual([-3, 0, 'x', null].map(v => normalizeUsage({ id: 'u', amount: v }).amount), [0, 0, 0, 0]);
  assert.equal(normalizeUsage({ id: 'u', amount: 1 }).date, '');
});

test('所有记录共同的字段：删除标记只认真值，删除时间缺了补成修改时间；没删除的不留 deletedAt；创建时间是 0 也照留', () => {
  assert.deepEqual([normalizeCard({ id: 'c', deleted: 1, updatedAt: 50 }).deleted, normalizeCard({ id: 'c', deleted: 1, updatedAt: 50 }).deletedAt], [true, 50]);
  assert.equal(normalizeCard({ id: 'c', deleted: true, deletedAt: 40, updatedAt: 50 }).deletedAt, 40);
  const live1 = normalizeAccount({ id: 'a', deleted: false, deletedAt: 40, updatedAt: 50 });
  assert.equal('deleted' in live1 || 'deletedAt' in live1, false);
  assert.equal(normalizeUsage({ id: 'u', createdAt: 0, updatedAt: 9 }).createdAt, 0);
  assert.deepEqual([normalizeCard({ id: 'c', updatedAt: -5 }).updatedAt, normalizeCard({ id: 'c', updatedAt: 'x' }).updatedAt], [0, 0]);
  assert.equal(normalizeCard({ id: 'wrong' }, 'c_right').id, 'c_right', 'id 以集合里的键为准');
});

test('同步来的坏数据：__proto__ 不污染原型，不是对象的记录丢掉，危险的字段名去掉，不认识的集合保留并合并', () => {
  const evil = JSON.parse('{"data":{"__proto__":{"k":{"id":"k"}},"cards":{"__proto__":{"x":1},"ok":{"name":"测试卡","__proto__":{"polluted":1},"sub":{"__proto__":{"p":1},"offer":"编的"},"extra":[{"__proto__":{"q":1},"name":"x"}]},"bad":"x","n":null,"arr":[1]},"future":{"x":{"v":1,"updatedAt":5}},"junk":3},"settings":{"__proto__":{"polluted":1},"future":true}}');
  const s = normalizeState(evil);
  for (const k of ['k', 'polluted', 'p', 'q']) assert.equal(({})[k], undefined, k);
  assert.deepEqual(Object.keys(s.data.cards), ['ok']);
  assert.ok(!Object.prototype.hasOwnProperty.call(s.data.cards.ok, '__proto__'));
  assert.ok(!Object.prototype.hasOwnProperty.call(s.data.cards.ok.sub, '__proto__'));
  assert.ok(!Object.prototype.hasOwnProperty.call(s.data.cards.ok.extra[0], '__proto__'));
  assert.equal(s.data.cards.ok.sub.offer, '编的');
  assert.equal(s.data.future.x.v, 1);
  assert.equal(s.data.junk, undefined);
  assert.equal(s.settings.future, true, '不认识的设置保留');
  const b = normalizeState({ data: { future: { x: { v: 2, updatedAt: 9 } } } });
  assert.equal(mergeStates(s, b).data.future.x.v, 2);
  assert.ok(!Object.prototype.hasOwnProperty.call(mergeStates(blankState(), s).data.cards, 'constructor'));
  assert.deepEqual(Object.keys(copySafe(JSON.parse('{"a":1,"__proto__":2,"constructor":3,"prototype":4}'))), ['a']);
});

test('集合名是 toString、hasOwnProperty 这种原型上就有的名字：不碰内置函数，集合照样保留、能合并、存得下', () => {
  const evil = JSON.parse('{"data":{"toString":{"call":{"v":1,"updatedAt":5}},"hasOwnProperty":{"x":{"v":2,"updatedAt":5}},"valueOf":{"name":{"v":3,"updatedAt":5}}}}');
  const s = normalizeState(evil);
  const m = mergeStates(s, normalizeState({ data: { hasOwnProperty: { x: { v: 9, updatedAt: 9 } } } }));
  mergeStates(blankState(), m);
  assert.equal(Object.prototype.toString.call([]), '[object Array]', 'Object.prototype.toString.call 还是原来的');
  assert.equal(Object.prototype.hasOwnProperty.x, undefined);
  assert.equal(Object.prototype.valueOf.name, 'valueOf');
  const back = JSON.parse(JSON.stringify(m));
  assert.deepEqual([back.data.toString.call.v, back.data.hasOwnProperty.x.v, back.data.valueOf.name.v], [1, 9, 3]);
});

test('normalizeRecord：认识的集合用各自的整理函数；不认识的集合只修 id 和 updatedAt，其余原样', () => {
  assert.equal(normalizeRecord('cards', { name: 'x' }, 'c_1').status, 'active');
  assert.equal(normalizeRecord('accounts', { name: 'x' }, 'a_1').safeDays, 180);
  assert.equal(normalizeRecord('usage', { amount: 3 }, 'u_1').amount, 3);
  assert.deepEqual(normalizeRecord('offers', { title: '商家优惠', updatedAt: '3', x: [1] }, 'o_1'), { title: '商家优惠', updatedAt: 3, x: [1], id: 'o_1' });
  assert.deepEqual(normalizeRecord('toString', { v: 1 }, 'x'), { v: 1, id: 'x', updatedAt: 0 });
});

test('数字：numOrNull 认数和能读成数的字；usdOrNull 非负、两位小数', () => {
  assert.deepEqual([numOrNull(3), numOrNull(' 4.5 '), numOrNull(''), numOrNull('x'), numOrNull(NaN), numOrNull(Infinity), numOrNull(null)], [3, 4.5, null, null, null, null, null]);
  assert.deepEqual([usdOrNull('0.1'), usdOrNull(0.1 + 0.2), usdOrNull(-0.01), usdOrNull(1234.567)], [0.1, 0.3, null, 1234.57]);
});

test('文件的外壳（fileProblem）：不是钱夹的 → notApp；新版写的 → newer；缺东西、版本不对 → bad；能读 → null', () => {
  assert.equal(fileProblem({ app: 'billfold', v: 1, state: { data: {} } }), null);
  assert.equal(fileProblem({ app: 'billfold', v: 1, state: {} }), null);
  for (const d of [null, [], 'x', {}, { app: 'picknest', v: 1, state: {} }]) assert.equal(fileProblem(d), 'notApp', JSON.stringify(d));
  assert.equal(fileProblem({ app: 'billfold', v: 2, state: { v: 2, data: {} } }), null);
  assert.equal(fileProblem({ app: 'billfold', v: 1, state: { v: 2 } }), null, 'v1 的外壳里装着 v2 的 state 也能读');
  assert.equal(fileProblem({ app: 'billfold', v: 3, state: {} }), 'newer');
  assert.equal(fileProblem({ app: 'billfold', v: 2, state: { v: 3 } }), 'newer');
  for (const d of [{ app: 'billfold', v: 1 }, { app: 'billfold', v: '1', state: {} }, { app: 'billfold', v: 1, state: { app: 'other' } }, { app: 'billfold', v: 1, state: { data: [] } }, { app: 'billfold', v: 0, state: {} }]) {
    assert.equal(fileProblem(d), 'bad', JSON.stringify(d));
  }
  assert.equal(fileProblem({ app: 'other', v: 1, state: {} }, 'other'), null, 'App 标识是参数');
});

// ---------- 合并 ----------
test('合并：每条取较新的一份，两边顺序无关；时间相同内容不同每台设备结果一样；合并两次不变', () => {
  const a = blankState(), b = blankState();
  a.data.cards.c1 = normalizeCard({ id: 'c1', name: '旧', updatedAt: 100 });
  b.data.cards.c1 = normalizeCard({ id: 'c1', name: '新', updatedAt: 200 });
  a.data.cards.c2 = normalizeCard({ id: 'c2', name: '只在 a', updatedAt: 50 });
  a.data.accounts.a1 = normalizeAccount({ id: 'a1', name: '甲', updatedAt: 100 });
  b.data.accounts.a1 = normalizeAccount({ id: 'a1', name: '乙', updatedAt: 100 });
  const ab = mergeStates(a, b), ba = mergeStates(b, a);
  assert.equal(canon(ab), canon(ba));
  assert.equal(ab.data.cards.c1.name, '新');
  assert.equal(ab.data.cards.c2.name, '只在 a');
  assert.equal(ab.data.accounts.a1.name, canon(a.data.accounts.a1) > canon(b.data.accounts.a1) ? '甲' : '乙', '一样新：按内容排');
  assert.equal(canon(mergeStates(ab, b)), canon(ab), '再合并一次结果不变');
  assert.equal(canon(mergeStates(ab, ab)), canon(ab));
  assert.equal(pick(null, a.data.cards.c1), a.data.cards.c1);
  assert.equal(pick(a.data.cards.c1, undefined), a.data.cards.c1);
  assert.equal(mergeRecord('cards', a.data.cards.c1, b.data.cards.c1), b.data.cards.c1, '整条取较新的，不按字段拼');
});

test('合并：卡里的数组（自己加的福利、提醒、隐藏）跟着整条走，不按项拼', () => {
  const a = blankState(), b = blankState();
  a.data.cards.c1 = normalizeCard({ id: 'c1', extra: [{ key: 'x_a', name: 'A 加的' }], reminders: [{ key: 'r_a', text: 'A' }], hidden: ['resort'], updatedAt: 100 });
  b.data.cards.c1 = normalizeCard({ id: 'c1', extra: [{ key: 'x_b', name: 'B 加的' }], hidden: [], updatedAt: 200 });
  const m = mergeStates(a, b).data.cards.c1;
  assert.deepEqual([m.extra.map(x => x.key), m.reminders, m.hidden], [['x_b'], [], []]);
});

test('合并：删除标记比旧的修改新 → 合并后仍是删除，不会复活；恢复比删除新 → 合并后是恢复的', () => {
  const a = blankState(), b = blankState();
  const orig = normalizeCard({ id: 'c1', name: '测试卡', updatedAt: 100 });
  a.data.cards.c1 = orig;
  b.data.cards.c1 = deletedRecord(orig, 150);
  for (const m of [mergeStates(a, b), mergeStates(b, a)]) assert.equal(live(m, 'cards').length, 0);
  const c = blankState(); c.data.cards.c1 = restoredRecord(b.data.cards.c1, 120);
  for (const m of [mergeStates(b, c), mergeStates(c, b)]) assert.equal(live(m, 'cards').length, 1);
});

test('设置按键合并，各键看自己的修改时间；setSetting 盖新时间、值没变不算修改、危险的键不收', () => {
  const a = blankState(), b = blankState();
  a.settings['cpp.mr'] = 2; a.settingsAt['cpp.mr'] = 300;
  b.settings['cpp.mr'] = 1.5; b.settingsAt['cpp.mr'] = 200;
  b.settings['cpp.ur'] = 1.7; b.settingsAt['cpp.ur'] = 250;
  const m = mergeStates(a, b);
  assert.deepEqual([m.settings['cpp.mr'], m.settings['cpp.ur'], m.settingsAt['cpp.mr']], [2, 1.7, 300]);
  assert.equal(canon(mergeStates(b, a)), canon(m));
  const s = blankState();
  s.settingsAt.z = 5000;
  assert.equal(setSetting(s, 'z', true, 1000), true);
  assert.equal(s.settingsAt.z, 5001);
  assert.equal(setSetting(s, 'z', true, 9000), false, '值没变不算修改');
  assert.equal(setSetting(s, 'z', undefined, 9000), true, '删掉（恢复默认）');
  assert.equal('z' in s.settings, false);
  assert.equal(setSetting(s, '__proto__', 1), false);
  // 删掉的设置（恢复默认）也按时间合并：较新的「没有」盖过较旧的值
  const old = blankState(); old.settings.z = true; old.settingsAt.z = 5001;
  assert.equal('z' in mergeStates(s, old).settings, false);
});

// ---------- 修改时间、软删除、写记录 ----------
test('stamp 总比上一版新；stampRecord 一样；newId 带前缀且不重复', () => {
  assert.equal(stamp({ id: 'x' }, { id: 'x', updatedAt: 5000 }, 1000).updatedAt, 5001);
  assert.equal(stamp({ id: 'x' }, null, 1000).updatedAt, 1000);
  let prev = { updatedAt: 0 };
  for (let i = 0; i < 5; i++) { const next = stamp({}, prev, 42); assert.ok(next.updatedAt > prev.updatedAt); prev = next; }   // 同一毫秒连改也递增
  assert.equal(stampRecord('cards', { id: 'c' }, { updatedAt: 9 }, 1).updatedAt, 10);
  for (const p of ['c_', 'a_', 'u_']) assert.match(newId(p), new RegExp('^' + p + '[0-9a-z]{10,}$'));
  assert.notEqual(newId('c_'), newId('c_'));
});

test('软删除保留全部内容；恢复后同一个 id，比删除新；已经删了的不再删、没删的不能「恢复」', () => {
  const original = normalizeCard({ id: 'c1', name: '测试卡', notes: '编的笔记', extra: [{ key: 'x_1', name: '编的额度', value: 5 }], updatedAt: 10 });
  const removed = deletedRecord(original, 20);
  assert.deepEqual([removed.name, removed.notes, removed.extra], [original.name, original.notes, original.extra]);
  assert.deepEqual([removed.deleted, removed.deletedAt, removed.updatedAt], [true, 20, 20]);
  assert.equal(deletedRecord(removed, 30), null, '已经删除的不再删一次');
  const restored = restoredRecord(removed, 15);
  assert.equal(restored.id, 'c1');
  assert.equal(restored.deleted, undefined);
  assert.equal(restored.deletedAt, undefined);
  assert.ok(restored.updatedAt > removed.updatedAt);
  assert.equal(restoredRecord(original), null);
  assert.equal(deletedRecord(null), null);
});

test('writeRecord：整理字段；新建的 createdAt 是现在，改的保留原来的；内容没变不盖新时间（返回原来那条）；坏的 id 报错', () => {
  const s = blankState();
  const c1 = writeRecord(s, 'cards', { id: 'c_1', name: '测试卡', fee: '95' }, 1000);
  assert.deepEqual([c1.fee, c1.status, c1.createdAt, c1.updatedAt], [95, 'active', 1000, 1000]);
  assert.equal(s.data.cards.c_1, c1);
  assert.equal(writeRecord(s, 'cards', { ...c1, fee: 95 }, 2000), c1, '一样的内容：原样返回，不盖新时间');
  assert.equal(writeRecord(s, 'cards', { ...c1, fee: '95.00' }, 2000), c1, '整理后一样的也算没变');
  const c2 = writeRecord(s, 'cards', { ...c1, notes: '改了' }, 500);
  assert.deepEqual([c2.notes, c2.createdAt, c2.updatedAt], ['改了', 1000, 1001], '时钟往回走也比上一版新');
  const u = writeRecord(s, 'usage', { id: 'u_1', card: 'c_1', benefit: 'flight', date: '2026-12-03', amount: 20 }, 3000);
  assert.equal(u.amount, 20);
  const fresh = { app: 'billfold', v: 1, data: {}, settings: {}, settingsAt: {} };
  assert.equal(writeRecord(fresh, 'accounts', { id: 'a_1', name: 'x' }, 1).safeDays, 180, '集合不在就建');
  for (const [c, id] of [['cards', 'bad id'], ['cards', '__proto__'], ['__proto__', 'x'], ['cards', '']]) assert.throws(() => writeRecord(s, c, { id }, 1), /bad-id/);
});

test('ensureSeeds：钱夹没有预置记录，什么也不做，返回同一个 state', () => {
  const s = blankState(), before = canon(s);
  assert.equal(ensureSeeds(s), s);
  assert.equal(canon(s), before);
});

// ---------- 名字、哈希、小工具 ----------
test('normName：全角变半角、去首尾空格、连续空白合成一个、小写、繁体折成简体；只用来比较，不改原文', () => {
  assert.equal(normName('  Ｃｈａｓｅ　銀行  帳戶 '), 'chase 银行 帐户');
  assert.equal(normName('Sapphire\tPreferred'), 'sapphire preferred');
  assert.equal(normName('點數'), normName('点数'));
  assert.equal(normName(null), '');
});

test('hash64 和 BigInt 的参考实现一样（银行小方块的颜色按名字算，每台设备一样）', () => {
  for (const s of ['', 'a', 'Chase', '测试银行', '💳 emoji', 'x'.repeat(300)]) assert.equal(hash64(s), fnvRef(s), s);
  assert.notEqual(hash64('测试银行'), hash64('测试银行 '));
});

test('canon：和键的顺序无关，undefined 的键不算；live：没删除的记录', () => {
  assert.equal(canon({ b: 1, a: [1, { y: 2, x: undefined }] }), canon({ a: [1, { y: 2 }], b: 1 }));
  assert.notEqual(canon({ a: 1 }), canon({ a: '1' }));
  assert.equal(canon(undefined), 'null');
  const s = blankState();
  s.data.cards.c1 = normalizeCard({ id: 'c1' }); s.data.cards.c2 = deletedRecord(normalizeCard({ id: 'c2' }), 5);
  assert.deepEqual(live(s, 'cards').map(c => c.id), ['c1']);
  assert.deepEqual([live(s, 'nope'), live(null, 'cards')], [[], []]);
});
