// 版本之间的兼容（docs/DATA_MODEL.md「版本」）：v1（第一版）、早期 v2（第二版第 1–3 批，还没有券、每期的类别、上限、
// 自己写的攒点规则）和现在的版本互相读对方写的数据会怎样。旧版的整理、合并函数是那几版 src/core/store.js 的原样（tests/fixtures/compat/，
// 来历见那里的 README），直接 import 进来跑，不是凭说明猜：v1 读到 v2 的文件就停下（newer，不合并不上传）；早期 v2 读、改、合并现在的数据，
// 新加的集合和字段原样留着、一条不丢；现在的版本读 v1、早期 v2 的数据照规矩补齐。夹具就在仓库里，不读 git 历史、不会跳过。全是编的数据
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalizeState, mergeStates, canon, fileProblem, blankState, DATA_V } from '../src/core/store.js';
import * as v1 from './fixtures/compat/store-v1.js';
import * as v2b1 from './fixtures/compat/store-v2-batch1.js';
import * as v2b2 from './fixtures/compat/store-v2-batch2.js';

// 第二版第 2 批和第 3 批的 store.js 一字不差，所以早期 v2 只有两份
const EARLY_V2 = [['第 1 批', v2b1], ['第 2、3 批', v2b2]];

test('开户奖励达标状态和 Promo Code：旧 v2 读、改、同步以及新版再打开都保留；没有达标字段的旧记录不推断', () => {
  const cur = normalizeState({ v: 2, data: { accounts: {
    a_offer: { id: 'a_offer', updatedAt: 100, name: '编的 Harbor', bonus: { amount: 175, paid: 'no', met: 'yes', promo: 'DEMO-HARBOR-17' } },
    a_old: { id: 'a_old', updatedAt: 100, bonus: { amount: 175, paid: 'no' } },
  } } });
  for (const [, old] of EARLY_V2) {
    const read = old.normalizeState(JSON.parse(JSON.stringify(cur)));
    old.writeRecord(read, 'accounts', { ...read.data.accounts.a_offer, notes: '旧设备写的笔记' }, 200);
    const merged = normalizeState(old.mergeStates(read, cur));
    const b = merged.data.accounts.a_offer.bonus;
    assert.deepEqual([b.met, b.paid, b.promo], ['yes', 'no', 'DEMO-HARBOR-17']);
    assert.equal('met' in merged.data.accounts.a_old.bonus, false);
    assert.equal(canon(normalizeState(merged)), canon(merged), '重新打开不反复修改记录');
  }
});

test('夹具确实是旧版：v1 的数据版本是 1，早期 v2 是 2；都还没有券（vouchers 是后来才有的集合），现在的版本有', () => {
  assert.equal(v1.blankState().v, 1);
  assert.ok(!('DATA_V' in v1), 'v1 还没有 DATA_V');
  for (const [name, old] of EARLY_V2) {
    assert.equal(old.DATA_V, 2, name);
    assert.ok(!('vouchers' in old.blankState().data), name);
  }
  assert.ok(!('vouchers' in v1.blankState().data));
  assert.ok('vouchers' in blankState().data);
  // 第 1 批和第 2 批是不同的两版：第 2 批才整理 opt（部分持卡人的福利自己确认过的），第 1 批当成不认识的字段原样留着
  const opt = v => v.normalizeRecord('cards', { id: 'c', updatedAt: 1, opt: { a: true, b: 'x' } }).opt;
  assert.deepEqual([opt(v2b1), opt(v2b2)], [{ a: true, b: 'x' }, { a: true }]);
});

/** 现在的版本写的数据：一张卡有每期的类别、上限（含账单年度的起止）、自定义福利是券、消费达标的累计、开卡奖励的券；自己写的攒点规则（这张没连资料库）；一张券 */
function currentState() {
  return normalizeState({ app: 'billfold', v: DATA_V, data: {
    cards: {
      c_1: { id: 'c_1', updatedAt: 100, createdAt: 100, product: 'chase-marriott-boundless', status: 'active', openDate: '2025-03-15',
        picks: [{ key: 'pk_1', rule: 'rotating', start: '2026-10-01', cats: ['groceries'], active: 'yes' }],
        caps: { everyday3: { start: '2026-04-08', end: '2027-04-07', spent: 4500, full: false } },
        extra: [{ key: 'x_1', name: '编的房券', count: 1, period: 'cardYear', voucher: true }, { key: 'x_sub', name: '编的开卡房券', count: 2, period: 'once', voucher: true, source: 'sub' }],
        goals: [{ key: 'gl_1', rule: 'eliteNights', start: '2026-03-01', spent: 12000, got: 1 }] },
      c_2: { id: 'c_2', updatedAt: 100, createdAt: 100, product: '', name: '编的商场卡', status: 'active', program: 'cash',
        earn: [{ key: 'er_1', rate: 5, cats: ['online'], note: '编的' }] },
    },
    usage: {},
    vouchers: { v_1: { id: 'v_1', updatedAt: 100, createdAt: 100, card: 'c_1', benefit: 'fnr', issued: '2026-04-10', expires: '2027-04-09', used: '', spec: '编的规格', note: '', from: '' } },
  } });
}
/** 新版才有的那几样（拿来比有没有丢） @param {any} s */
const newBits = s => ({
  vouchers: s.data.vouchers,
  c1: { picks: s.data.cards.c_1.picks, caps: s.data.cards.c_1.caps, voucher: s.data.cards.c_1.extra[0].voucher, sub: s.data.cards.c_1.extra[1], goals: s.data.cards.c_1.goals },
  c2: { earn: s.data.cards.c_2.earn, program: s.data.cards.c_2.program },
});

test('v1（第一版）读到现在的同步文件、备份：说是新版写的（newer），不合并、不上传、不改坏', () => {
  const file = { app: 'billfold', v: DATA_V, savedAt: 1, state: currentState() };
  assert.equal(v1.fileProblem(file), 'newer');
  assert.equal(v1.fileProblem({ ...file, v: 1, state: { ...file.state, v: 2 } }), 'newer', '外面写 v1、里面是 v2 也认得出');
});

for (const [name, old] of EARLY_V2) {
  test(`早期 v2（${name}）读、改、合并现在的数据：券、每期的类别、上限（账单年度的起止）、自己写的攒点规则、自定义福利的「一张张记」、消费达标的累计、开卡奖励的券一条不丢`, () => {
    const cur = currentState();
    const file = { app: 'billfold', v: DATA_V, savedAt: 1, state: cur };
    assert.equal(old.fileProblem(file), null, '早期 v2 认得 v2 的文件');
    const read = old.normalizeState(JSON.parse(JSON.stringify(cur)));
    assert.equal(canon(newBits(read)), canon(newBits(cur)), '旧版整理一遍：新版的东西原样留着');
    // 旧版改了这张卡（改名字）：整条写回去，新版的字段跟着留着
    const edited = JSON.parse(JSON.stringify(read));
    old.writeRecord(edited, 'cards', { ...edited.data.cards.c_1, name: '旧版改的名字' }, 200);
    assert.equal(edited.data.cards.c_1.name, '旧版改的名字');
    assert.equal(canon(newBits(edited)), canon(newBits(cur)), '旧版改过的那张卡：每期的类别、上限、券的标记都还在');
    // 两边同步：新版合并旧版改过的、旧版合并新版的，结果一样，新版的东西都在
    const mergedNew = mergeStates(cur, normalizeState(edited));
    const mergedOld = old.mergeStates(read, edited);
    assert.equal(mergedNew.data.cards.c_1.name, '旧版改的名字');
    assert.equal(canon(newBits(mergedNew)), canon(newBits(cur)));
    assert.equal(canon(newBits(normalizeState(mergedOld))), canon(newBits(cur)), '旧版自己合并也不丢');
  });
}

test('现在的版本读 v1 的数据：照规矩换成 v2（到账三种、复查项），读早期 v2 的数据：新加的字段补成空的；再读一遍不变', () => {
  const v1 = normalizeState({ app: 'billfold', v: 1, data: {
    cards: { c_a: { id: 'c_a', updatedAt: 5, product: 'amex-gold', status: 'active', sub: { offer: '编的 60k', done: true, got: '' } } },
    accounts: {}, usage: {},
  } });
  assert.deepEqual([v1.v, v1.data.cards.c_a.sub.paid, v1.data.cards.c_a.check.includes('paid')], [2, 'yes', true]);
  assert.deepEqual([v1.data.cards.c_a.picks, v1.data.cards.c_a.caps, v1.data.cards.c_a.goals, v1.data.cards.c_a.earn, v1.data.cards.c_a.program, v1.data.vouchers], [[], {}, [], [], '', {}]);
  const early = normalizeState({ app: 'billfold', v: 2, data: {
    cards: { c_b: { id: 'c_b', updatedAt: 5, product: 'amex-gold', status: 'active', sub: { offer: '', paid: 'no' }, extra: [{ key: 'x_1', name: '编的', count: 2, period: 'year' }] } },
    accounts: {}, usage: {},
  } });
  assert.deepEqual([early.data.cards.c_b.sub.paid, early.data.cards.c_b.check, 'voucher' in early.data.cards.c_b.extra[0], early.data.vouchers], ['no', [], false, {}], '早期 v2 的数据不再补复查项；不是券的自定义福利不写 voucher');
  for (const s of [v1, early]) assert.equal(canon(normalizeState(JSON.parse(JSON.stringify(s)))), canon(s));
  assert.equal(fileProblem({ app: 'billfold', v: 3, state: { data: {} } }), 'newer', '以后的版本写的（v3）现在的版本也不读');
});
