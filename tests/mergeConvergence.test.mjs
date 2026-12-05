// 合并规则的整体性质（见 docs/DATA_MODEL.md「合并」）：每个集合都是整条取较新的（store.js 的 pick：updatedAt 大的，一样大按 canon() 排），
// 设置按键合并（各键看自己的 settingsAt）。钱夹的记录都是随机 id，没有 PickNest 那种「各自从头建的同一条」要补字段，所以这里连结合律也查：
// 顺序无关、重复合并不变、分组合并结果一样，以及三台设备经过同一个仓库轮流同步时会收敛、不来回上传、新版才有的东西不丢。
// 随机数据用固定种子（每次跑一样），只用编出来的内容；修改时间故意从很少几个数里挑，「一样新、内容不同」的情况常常碰到。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mergeStates, normalizeState, canon, ensureSeeds } from '../src/core/store.js';

// mulberry32（32 位整数运算）：PickNest 以前用的线性同余在浮点数里乘出来丢了精度，几百组里来来回回是同样的几种数据
function prng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const CARD_IDS = ['c_1', 'c_2', 'c_3'], ACCOUNT_IDS = ['a_1', 'a_2'], USAGE_IDS = ['u_1', 'u_2', 'u_3', 'u_4'], VOUCHER_IDS = ['v_1', 'v_2'], SETTING_KEYS = ['cpp.mr', 'cpp.ur', 'cpp.hilton'];
/** 一台设备上的一份：每个 id 有一半的机会有，有的话是随机的一个版本（修改时间从 1000、2000、3000 里挑：一样新的很多） */
function maker(rnd) {
  const pickOf = a => a[Math.floor(rnd() * a.length)];
  const at = () => pickOf([1000, 2000, 3000]);
  const tomb = (r) => (rnd() < 0.2 ? { ...r, deleted: true, deletedAt: r.updatedAt } : r);
  const card = id => tomb({
    id, product: pickOf(['', 'test-travel']), name: pickOf(['', '测试旅行卡', '改过的名字']), ending: pickOf(['', '1357']), status: pickOf(['active', 'spending', 'closed']),
    openDate: pickOf(['', '2025-04-17']), fee: pickOf([null, 0, 95]), business: pickOf([null, true, false]), au: rnd() < 0.3, anniv: pickOf(['', '04-17']),
    sub: { offer: pickOf(['', '编的 60k 点']), spend: pickOf([null, 4000]), months: pickOf([null, 3]), by: '', spent: pickOf([null, 1200]), done: rnd() < 0.3, got: '' },
    notes: pickOf(['', '编的笔记']), hidden: pickOf([[], ['resort'], ['flight', 'resort']]),
    extra: pickOf([[], [{ key: 'x_1', name: '编的额度', value: 10, count: null, period: 'month', note: '' }]]),
    reminders: pickOf([[], [{ key: 'r_1', date: '2026-12-20', text: '编的提醒', done: rnd() < 0.5 }]]),
    ...(rnd() < 0.1 ? { futureField: { keep: true } } : {}),
    createdAt: 500, updatedAt: at(),
  });
  const account = id => tomb({
    id, name: pickOf(['测试支票', '测试储蓄']), bank: '测试银行', kind: pickOf(['checking', 'savings']), status: pickOf(['open', 'pending', 'closed']),
    apy: pickOf([null, 3.5, 0.01]), safeDays: pickOf([180, 90]), bonus: { amount: pickOf([null, 300]), req: '', by: '', done: rnd() < 0.5, got: '' },
    reminders: [], createdAt: 500, updatedAt: at(),
  });
  const use = id => tomb({ id, card: pickOf(CARD_IDS), benefit: pickOf(['resort', 'flight']), date: pickOf(['2026-11-30', '2026-12-03']), amount: pickOf([20, 50]), note: '', createdAt: 500, updatedAt: at() });
  const voucher = id => tomb({ id, card: pickOf(CARD_IDS), benefit: 'fnr', issued: pickOf(['', '2026-07-20']), expires: pickOf(['', '2027-07-19']), used: pickOf(['', '2026-12-01']),
    spec: pickOf(['', '编的规格']), note: '', from: '', createdAt: 500, updatedAt: at() });
  const some = (list, fn) => Object.fromEntries(list.filter(() => rnd() < 0.5).map(id => [id, fn(id)]));
  return () => {
    const settings = {}, settingsAt = {};
    for (const k of SETTING_KEYS) if (rnd() < 0.5) { settingsAt[k] = at(); if (rnd() < 0.8) settings[k] = pickOf([1, 1.5, 2]); }   // 有的只有时间没有值：恢复了默认
    const data = { cards: some(CARD_IDS, card), accounts: some(ACCOUNT_IDS, account), usage: some(USAGE_IDS, use), vouchers: some(VOUCHER_IDS, voucher) };
    if (rnd() < 0.15) data.offers = { o_1: { id: 'o_1', text: pickOf(['新版才有的', '新版改过的']), updatedAt: at() } };
    return normalizeState({ app: 'billfold', v: 1, data, settings, settingsAt });
  };
}
const merged = (a, b) => ensureSeeds(normalizeState(mergeStates(a, b)));

test('合并：顺序无关、重复合并结果不变、分组合并结果一样（随机数据，常有一样新、内容不同的）', () => {
  const make = maker(prng(7));
  for (let k = 0; k < 600; k++) {
    const a = make(), b = make(), c = make();
    const ab = merged(a, b);
    assert.equal(canon(ab), canon(merged(b, a)), `第 ${k} 组：merge(a,b) ≠ merge(b,a)`);
    assert.equal(canon(merged(ab, a)), canon(ab), `第 ${k} 组：再合并 a 变了`);
    assert.equal(canon(merged(ab, b)), canon(ab), `第 ${k} 组：再合并 b 变了`);
    assert.equal(canon(merged(ab, ab)), canon(ab), `第 ${k} 组：和自己合并变了`);
    assert.equal(canon(merged(ab, c)), canon(merged(a, merged(b, c))), `第 ${k} 组：(a+b)+c ≠ a+(b+c)`);
  }
});

test('合并结果里每一条都是两边中的一整条（不拼字段）；较新的赢，一样新按内容定', () => {
  const make = maker(prng(13));
  for (let k = 0; k < 400; k++) {
    const a = make(), b = make(), m = merged(a, b);
    for (const c of ['cards', 'accounts', 'usage', 'vouchers']) {
      for (const [id, r] of Object.entries(m.data[c])) {
        const x = a.data[c][id], y = b.data[c][id];
        assert.ok([x, y].some(v => v && canon(v) === canon(r)), `第 ${k} 组 ${c}/${id}：不是两边中的哪一条`);
        if (x && y && x.updatedAt !== y.updatedAt) assert.equal(r.updatedAt, Math.max(x.updatedAt, y.updatedAt), `第 ${k} 组 ${c}/${id}：没取较新的`);
      }
    }
  }
});

test('三台设备经过同一个仓库轮流同步：会收敛、上传次数有限，结果和三份直接合并的一样；新版才有的集合不丢', () => {
  const rnd = prng(11), make = maker(rnd);
  for (let k = 0; k < 400; k++) {
    const devs = [make(), make(), make()];
    const want = merged(merged(devs[0], devs[1]), devs[2]);
    const hadOffers = devs.some(d => d.data.offers);
    let remote = null, pushes = 0, quiet = 0, rounds = 0, last = 0;
    // 同步一轮 = 拉取、合并、和云端不一样就上传。随机挑设备，直到三台轮着来都没有变化
    while (quiet < 3 && rounds < 300) {
      rounds++;
      const i = quiet > 0 ? (last + 1) % 3 : Math.floor(rnd() * 3);
      last = i;
      const m = remote ? merged(devs[i], remote) : devs[i];
      devs[i] = m;
      if (!remote || canon(m) !== canon(remote)) { remote = m; pushes++; quiet = 0; } else quiet++;
    }
    assert.ok(rounds < 300, `第 ${k} 组没有收敛`);
    assert.ok(pushes <= 3, `第 ${k} 组上传了 ${pushes} 次`);
    for (const d of devs) assert.equal(canon(d), canon(remote), `第 ${k} 组：设备和云端不一样`);
    assert.equal(canon(remote), canon(want), `第 ${k} 组：轮流同步的结果和直接合并的不一样`);
    if (hadOffers) assert.ok(remote.data.offers && remote.data.offers.o_1, `第 ${k} 组：新版的集合丢了`);
  }
});

test('新版 App 写的字段：旧版的设备同步、整理、再传回去都不弄丢（整条取较新的：只有别的设备之后又改了这一条，才是那一版为准）', () => {
  const newer = normalizeState({ data: { cards: { c_1: { id: 'c_1', name: '测试卡', futureField: { keep: true }, updatedAt: 3000 } } }, settings: { 'future.x': 1 }, settingsAt: { 'future.x': 5 } });
  const older = [1000, 2000].map(t => normalizeState({ data: { cards: { c_1: { id: 'c_1', name: '旧版改的 ' + t, updatedAt: t } } } }));
  let remote = null;
  const devs = [older[0], newer, older[1]];
  for (let r = 0; r < 2; r++) for (let i = 0; i < 3; i++) { devs[i] = remote ? merged(devs[i], remote) : devs[i]; remote = devs[i]; }
  for (const d of devs) assert.deepEqual([d.data.cards.c_1.futureField, d.settings['future.x']], [{ keep: true }, 1]);
  // 之后旧版的设备又改了这一条（照 store.js 的整理：不认识的字段原样留着），新版的字段跟着它的这一版留下来
  const edited = normalizeState({ data: { cards: { c_1: { ...devs[0].data.cards.c_1, notes: '旧版又改的', updatedAt: 4000 } } } });
  assert.deepEqual(merged(edited, remote).data.cards.c_1.futureField, { keep: true });
});

test('删除经得起轮流同步：最新的一次修改是删除的，三台设备最后都是删除的；之后的恢复（更晚）在三台上都生效', () => {
  const base = normalizeState({ data: { cards: { c_1: { id: 'c_1', name: '测试卡', updatedAt: 1000 } } } });
  const del = normalizeState({ data: { cards: { c_1: { id: 'c_1', name: '测试卡', deleted: true, deletedAt: 2000, updatedAt: 2000 } } } });
  const edit = normalizeState({ data: { cards: { c_1: { id: 'c_1', name: '改名（更早）', updatedAt: 1500 } } } });
  let remote = null;
  const devs = [base, del, edit];
  for (let r = 0; r < 3; r++) for (let i = 0; i < 3; i++) { devs[i] = remote ? merged(devs[i], remote) : devs[i]; remote = devs[i]; }
  for (const d of devs) assert.equal(d.data.cards.c_1.deleted, true);
  const back = normalizeState({ data: { cards: { c_1: { id: 'c_1', name: '测试卡', updatedAt: 2001 } } } });
  devs[2] = merged(devs[2], back); remote = devs[2];
  for (let i = 0; i < 3; i++) { devs[i] = merged(devs[i], remote); remote = devs[i]; }
  for (const d of devs) assert.equal(d.data.cards.c_1.deleted, undefined);
});
