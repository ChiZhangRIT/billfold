// core/state.js：读写本机数据、改数据、撤销、通知、本机设置。真的 persistence（假的 storage，tests/helpers/dom.mjs）。测试只用编出来的数据
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { blankState, normalizeRecord, mergeStates, setSetting, stamp, deletedRecord, live, canon } from '../src/core/store.js';
import * as state from '../src/core/state.js';
import { readStoredState, STATE_KEY } from '../src/core/persistence.js';
import { fakeStorage } from './helpers/dom.mjs';

const card = (id, fields = {}) => normalizeRecord('cards', { id, name: id, status: 'active', openDate: '2025-04-21', ...fields });
const withCard = (s, id, fields) => { s.data.cards[id] = card(id, fields); return s; };

test('load：钱夹没有预置记录，打开就是五个空的集合；没有 localStorage（storage:null）也能用；只是打开看看不写存储', () => {
  state.load({ storage: null });
  assert.deepEqual(Object.keys(state.getState().data), ['cards', 'accounts', 'usage', 'vouchers', 'merchants']);
  assert.deepEqual(Object.values(state.getState().data).map(c => Object.keys(c).length), [0, 0, 0, 0, 0]);
  const st = fakeStorage();
  state.load({ storage: st, locks: null });
  assert.equal(st.m.size, 0, '只是打开看看，不写存储');
  assert.equal(state.storageIssue(), null);
  assert.equal(state.saveOk(), true);
});

test('load：已有的数据（改过的、删掉的、不认识的集合）原样读回来', () => {
  const s = blankState();
  withCard(s, 'c_1', { updatedAt: 5000 });
  s.data.cards.c_1 = stamp({ ...s.data.cards.c_1, name: '改过名字的卡' }, s.data.cards.c_1, 6000);
  s.data.accounts.a_1 = deletedRecord(normalizeRecord('accounts', { id: 'a_1', name: '删掉的账户', updatedAt: 1000 }), 7000);
  s.data.future = { f_1: { id: 'f_1', updatedAt: 3, x: '新版的' } };
  const st = fakeStorage([[STATE_KEY, JSON.stringify(s)]]);
  state.load({ storage: st, locks: null });
  const S = state.getState();
  assert.equal(S.data.cards.c_1.name, '改过名字的卡');
  assert.equal(S.data.accounts.a_1.deleted, true);
  assert.equal(S.data.future.f_1.x, '新版的');
});

test('mutate：保存、计数、补盖修改时间、按集合整理、通知订阅者；没改东西不保存不通知', () => {
  const st = fakeStorage();
  state.load({ storage: st, locks: null });
  const seen = [];
  const off = state.subscribe((s, info) => seen.push(info));
  const v0 = state.editVersion();
  const ret = state.mutate(s => { s.data.cards.c1 = { id: 'c1', name: '测试卡', fee: '95' }; return 'ok'; });
  assert.equal(ret, 'ok');
  assert.equal(state.editVersion(), v0 + 1);
  const saved = readStoredState(st).data.cards.c1;
  assert.equal(saved.name, '测试卡');
  assert.deepEqual([saved.fee, saved.status, saved.business, saved.hidden, saved.sub.paid], [95, 'active', null, [], ''], '新记录按集合补齐字段');
  assert.ok(saved.updatedAt > 1000, '没给修改时间的新记录补上现在的时间');
  assert.equal(saved.createdAt, saved.updatedAt);
  // 直接改字段、忘了盖时间：自动补上
  const before = state.getState().data.cards.c1.updatedAt;
  state.mutate(s => { s.data.cards.c1.status = 'closed'; });
  assert.ok(state.getState().data.cards.c1.updatedAt > before);
  assert.equal(state.getState().data.cards.c1.createdAt, saved.createdAt, '创建时间不变');
  const n = seen.length, v = state.editVersion();
  state.mutate(() => {});
  assert.equal(seen.length, n);
  assert.equal(state.editVersion(), v);
  assert.deepEqual([seen[0].source, seen[0].ids, seen[0].saved], ['local', ['c1'], true]);
  off();
  state.load({ storage: st, locks: null });
  assert.equal(state.getState().data.cards.c1.status, 'closed');
});

test('mutate：只有真的改了的记录才盖新时间，其余原样', () => {
  state.load({ storage: fakeStorage(), locks: null });
  state.mutate(s => { withCard(s, 'c_a', { updatedAt: 100 }); s.data.accounts.a_1 = normalizeRecord('accounts', { id: 'a_1', name: '测试账户', updatedAt: 100 }); });
  const before = structuredClone(state.getState());
  state.mutate(s => { s.data.usage.u_1 = { id: 'u_1', card: 'c_a', benefit: 'flight', date: '2026-12-03', amount: 20 }; });
  const after = state.getState();
  for (const c of ['cards', 'accounts']) assert.equal(canon(after.data[c]), canon(before.data[c]), c);
  assert.equal(after.data.usage.u_1.amount, 20);
});

test('mutate：内容没变的写入（同样的值、整理后一样的值、手动盖了新时间）不算修改——不保存、不进撤销、不通知；别的设备的删除不会被它盖掉', () => {
  const st = fakeStorage();
  state.load({ storage: st, locks: null });
  state.mutate(s => { withCard(s, 'c_x', { fee: 95, updatedAt: 1000 }); });
  const seen = [];
  const off = state.subscribe((s, info) => seen.push(info));
  const v = state.editVersion(), size = st.m.size;
  const prev = state.getState().data.cards.c_x;
  state.mutate(s => { s.data.cards.c_x = stamp({ ...s.data.cards.c_x, au: false }, s.data.cards.c_x); }, { undoLabel: '没改' });
  state.mutate(s => { s.data.cards.c_x.fee = '95'; s.data.cards.c_x.updatedAt = 99999; });
  off();
  assert.deepEqual(state.getState().data.cards.c_x, prev);
  assert.equal(state.editVersion(), v);
  assert.equal(state.peekUndo(), null);
  assert.equal(seen.length, 0);
  assert.equal(st.m.size, size, '没写存储');
  // 另一台设备删掉了这张卡：这台上没改东西的写入不能让它在合并后复活
  const other = blankState();
  other.data.cards.c_x = deletedRecord(prev, 2000);
  assert.equal(mergeStates(state.getState(), other).data.cards.c_x.deleted, true);
});

test('mutate：写坏了的记录（null、存不下的 id、存不下的集合名）报错并整个撤回，不留半整理的数据', () => {
  state.load({ storage: fakeStorage(), locks: null });
  state.mutate(s => { withCard(s, 'c1', { name: '测试卡' }); s.data.accounts.a1 = normalizeRecord('accounts', { id: 'a1', name: '测试账户' }); });
  const before = canon(state.getState()), v = state.editVersion();
  const bad = [
    s => { s.data.cards.c1.notes = '同一次里改的别的'; s.data.accounts.a1 = null; },
    s => { s.data.cards.c2 = null; },
    s => { s.data.cards['card 2'] = card('card 2'); },
    s => { s.data['my cards'] = { x: card('x') }; },
  ];
  for (const fn of bad) {
    assert.throws(() => state.mutate(fn), /bad-/);
    assert.equal(canon(state.getState()), before);
  }
  assert.equal(state.editVersion(), v);
  assert.equal(live(state.getState(), 'accounts').length, 1, '撤回后照常能用');
});

test('mutate：硬删除自动变成软删除；撤销删除 = 原样恢复；撤销新建 = 软删除；设置也能撤销', () => {
  state.load({ storage: fakeStorage(), locks: null });
  state.mutate(s => { withCard(s, 'c1', { name: '测试卡', notes: '编的笔记' }); }, { undoLabel: '新建' });
  state.mutate(s => { delete s.data.cards.c1; }, { undoLabel: '删除' });
  const tomb = state.getState().data.cards.c1;
  assert.equal(tomb.deleted, true);
  assert.equal(tomb.notes, '编的笔记');
  assert.equal(state.peekUndo(), '删除');
  assert.equal(state.undo(), '删除');
  const back = state.getState().data.cards.c1;
  assert.equal(back.deleted, undefined);
  assert.ok(back.updatedAt > tomb.updatedAt, '撤销也要盖新时间，同步时才会赢');
  assert.equal(state.undo(), '新建');
  assert.equal(state.getState().data.cards.c1.deleted, true);
  assert.equal(state.undo(), null);
  state.mutate(s => setSetting(s, 'cpp.mr', 2), { undoLabel: '设置' });
  assert.equal(state.getState().settings['cpp.mr'], 2);
  state.undo();
  assert.equal(state.getState().settings['cpp.mr'], undefined);
});

test('撤销只改回那次改动的字段——之后同步来的别的字段不会被盖掉', () => {
  state.load({ storage: fakeStorage(), locks: null });
  state.mutate(s => { withCard(s, 'c1', { name: '测试卡' }); });
  state.mutate(s => { s.data.cards.c1.status = 'closed'; s.data.cards.c1.closeDate = '2026-12-03'; }, { undoLabel: '关卡' });
  const cur = state.getState().data.cards.c1;
  const remote = structuredClone(state.getState());
  remote.data.cards.c1 = { ...cur, notes: '另一台设备写的笔记', updatedAt: cur.updatedAt + 5 };
  state.applyRemote(remote);
  assert.equal(state.undo(), '关卡');
  const back = state.getState().data.cards.c1;
  assert.deepEqual([back.status, back.closeDate], ['active', ''], '状态改回去了');
  assert.equal(back.notes, '另一台设备写的笔记', '对方写的笔记还在');
  assert.ok(back.updatedAt > cur.updatedAt + 5);
});

test('fn 抛错时数据不变；同步合并不算本机修改；导入备份算本机修改；开了同步就标记待上传', () => {
  const st = fakeStorage();
  state.load({ storage: st, locks: null });
  state.setLocal({ sync: { repo: 'someone/billfold-data', token: 'synthetic', dirty: false } });
  assert.throws(() => state.mutate(s => { withCard(s, 'x'); throw new Error('boom'); }));
  assert.equal(Object.keys(state.getState().data.cards).length, 0);
  assert.equal(state.getLocal().sync.dirty, false);
  const v = state.editVersion();
  const seen = [];
  const off = state.subscribe((s, info) => seen.push(info));
  const remote = withCard(blankState(), 'r1', { name: '云端的', updatedAt: 5 });
  assert.equal(state.applyRemote(remote, { device: 'iPad' }), true);
  assert.deepEqual([seen.at(-1).source, seen.at(-1).device], ['remote', 'iPad']);
  assert.equal(state.editVersion(), v);
  assert.equal(state.getState().data.cards.r1.name, '云端的');
  assert.equal(state.getLocal().sync.dirty, false);
  const backup = withCard(blankState(), 'b1', { name: '备份里的', updatedAt: 5 });
  withCard(backup, 'r1', { name: '更旧的', updatedAt: 1 });
  assert.deepEqual(state.mergeIn(backup), { changed: 1 });
  assert.equal(seen.at(-1).source, 'merge');
  assert.equal(state.getState().data.cards.r1.name, '云端的', '合并不会用旧的覆盖新的');
  assert.equal(state.editVersion(), v + 1);
  assert.equal(state.getLocal().sync.dirty, true);
  assert.deepEqual(state.mergeIn(backup), { changed: 0 }, '再导入一次什么也不变');
  off();
  assert.equal(JSON.parse(st.m.get(state.LKEY)).sync.token, 'synthetic', '本机设置单独存');
  assert.equal(readStoredState(st).sync, undefined, '令牌不进数据');
});

test('存储空间满时 mutate 照常改内存，info.saved = false；applyRemote 返回有没有存进本机', () => {
  const st = fakeStorage();
  state.load({ storage: st, locks: null });
  const real = st.setItem;
  st.setItem = () => { throw new Error('QuotaExceededError'); };
  let info = null;
  const off = state.subscribe((s, i) => { info = i; });
  state.mutate(s => { withCard(s, 'x'); });
  off();
  assert.equal(info.saved, false);
  assert.equal(state.saveOk(), false);
  assert.equal(live(state.getState(), 'cards').length, 1);
  assert.equal(state.applyRemote(mergeStates(state.getState(), withCard(blankState(), 'r2', { updatedAt: 5 }))), false);   // 同步给的是已经和本机合并过的
  st.setItem = real;
  state.mutate(s => { s.data.cards.r2.notes = '再存一次'; });
  assert.equal(state.saveOk(), true);
  assert.ok(readStoredState(st).data.cards.x, '之前没存下的也一起存了');
});

test('本机设置：默认值齐全（各页面的看法），坏的 JSON 不影响启动，setLocal 浅合并并保存', () => {
  const st = fakeStorage([[state.LKEY, '{bad']]);
  state.load({ storage: st, locks: null });
  const want = { lang: null, theme: 'auto', device: null, sync: null, lastBackupAt: null, cardsView: { group: 'issuer', closed: false }, accountsView: { closed: false },
    benefitsView: { filter: 'left' }, earnCat: 'dining', tabNoteOff: false };
  assert.deepEqual(state.getLocal(), want);
  assert.deepEqual(JSON.parse(JSON.stringify(state.LOCAL_DEFAULTS)), want);
  state.setLocal({ theme: 'dark', cardsView: { group: 'opened', closed: true } });
  assert.deepEqual(JSON.parse(st.getItem(state.LKEY)).cardsView, { group: 'opened', closed: true });
  state.load({ storage: st, locks: null });
  assert.equal(state.getLocal().theme, 'dark');
  assert.deepEqual(state.getLocal().cardsView, { group: 'opened', closed: true });
  assert.equal(state.KEY, 'billfold.state');
  assert.equal(state.LKEY, 'billfold.local');
  assert.equal(state.PENDING_PREFIX, 'billfold.pending.');
});

test('本机设置：看法这几个对象和默认值按键合起来（旧版存的少了键、存坏了的按默认）；不认识的键原样留着；页面改了也碰不到默认值', () => {
  const st = fakeStorage([[state.LKEY, JSON.stringify({ cardsView: { group: 'opened' }, accountsView: 'broken', benefitsView: null, earnCat: 'groceries', futureKey: { keep: 1 } })]]);
  state.load({ storage: st, locks: null });
  const L = state.getLocal();
  assert.deepEqual(L.cardsView, { group: 'opened', closed: false }, '少了的键补默认值');
  assert.deepEqual([L.accountsView, L.benefitsView], [{ closed: false }, { filter: 'left' }], '不是对象的按默认');
  assert.equal(L.earnCat, 'groceries');
  assert.deepEqual(L.futureKey, { keep: 1 }, '新版 App 加的键不弄丢');
  // 冻住的默认值：页面直接改了读出来的对象，也改不到默认值（下一次读出来还是对的）
  L.accountsView.closed = true;
  assert.equal(state.LOCAL_DEFAULTS.accountsView.closed, false);
  assert.ok(Object.isFrozen(state.LOCAL_DEFAULTS) && Object.isFrozen(state.LOCAL_DEFAULTS.cardsView));
  state.load({ storage: fakeStorage(), locks: null });
  assert.deepEqual(state.getLocal().accountsView, { closed: false });
  assert.notEqual(state.getLocal().cardsView, state.LOCAL_DEFAULTS.cardsView, '每次是新的一份');
});

test('本机设置存不下（空间满）也不影响使用；数据没存进本机时不写云端版本号', () => {
  const st = fakeStorage();
  state.load({ storage: st, locks: null });
  state.setLocal({ sync: { repo: 'someone/billfold-data', token: 'synthetic', sha: 'abc', etag: '"e"', dirty: false } });
  assert.equal(JSON.parse(st.getItem(state.LKEY)).sync.sha, 'abc');
  const real = st.setItem;
  st.setItem = (k, v) => { if (k !== state.LKEY) throw new Error('QuotaExceededError'); return real(k, v); };
  state.mutate(s => { withCard(s, 'c_full'); });
  assert.equal(state.saveOk(), false);
  const saved = JSON.parse(st.getItem(state.LKEY)).sync;
  assert.deepEqual([saved.sha, saved.etag, saved.dirty], [null, null, true], '下次启动完整拉取，不会被 304 挡住');
  assert.equal(state.getLocal().sync.sha, 'abc', '内存里的还在（这次打开期间不用整个重拉）');
  st.setItem = () => { throw new Error('QuotaExceededError'); };
  assert.equal(state.saveLocal(), false);
  assert.equal(state.setLocal({ theme: 'dark' }).theme, 'dark', '存不下照样改内存');
});
