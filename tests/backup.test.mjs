// 备份和从备份恢复（core/backup.js + state.js 的 mergeIn）、显示时间（core/dates.js）。全是编的数据；时刻都是写死的（不看今天）
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildBackup, readBackup, backupFileName, backupCounts, backupAge, BackupError, BACKUP_STALE_DAYS } from '../src/core/backup.js';
import { blankState, normalizeRecord, stamp, deletedRecord, fileProblem, canon, normalizeState } from '../src/core/store.js';
import { fmtClock, fmtDay, fmtWhen, fmtShort, fmtFull, ymd, endOfDay, dayValue, daysAgo } from '../src/core/dates.js';
import * as state from '../src/core/state.js';

const card = (id, fields = {}) => normalizeRecord('cards', { id, name: id, status: 'active', openDate: '2025-04-21', updatedAt: 1000, ...fields });
const account = (id, fields = {}) => normalizeRecord('accounts', { id, name: id, bank: '测试银行', openDate: '2026-06-01', updatedAt: 1000, ...fields });
const use = (id, fields = {}) => normalizeRecord('usage', { id, card: 'c_travel', benefit: 'resort', date: '2026-12-03', amount: 50, updatedAt: 1000, ...fields });
/** 编的一份：两张卡（一张关了，一张删了）、两个账户（一个删了）、三笔福利（一笔在删掉的卡上、一笔自己删了）、新版才有的集合、一个设置 */
function sample() {
  const s = blankState();
  s.data.cards.c_travel = card('c_travel', { name: '测试旅行卡', notes: '编的笔记' });
  s.data.cards.c_closed = card('c_closed', { status: 'closed', closeDate: '2026-01-15' });
  s.data.cards.c_gone = deletedRecord(card('c_gone'), 2000);
  s.data.accounts.a_check = account('a_check', { kind: 'checking' });
  s.data.accounts.a_gone = deletedRecord(account('a_gone'), 2500);
  s.data.usage.u_1 = use('u_1');
  s.data.usage.u_onGone = use('u_onGone', { card: 'c_gone' });
  s.data.usage.u_removed = deletedRecord(use('u_removed'), 3000);
  s.data.future = { x_1: { id: 'x_1', updatedAt: 5, shape: '新版才有的集合' } };
  s.settings['cpp.mr'] = 1.8; s.settingsAt['cpp.mr'] = 10;
  return s;
}

test('备份：文件名 billfold-backup-YYYYMMDD.json；内容是 { app, v, kind, exportedAt, state }，原样读回来（删掉的、不认识的集合、设置都在）', () => {
  assert.equal(backupFileName(new Date(2026, 0, 5, 23, 59)), 'billfold-backup-20260105.json');
  assert.equal(backupFileName(new Date(2026, 11, 3, 0, 1)), 'billfold-backup-20261203.json', '按本机日期');
  const s = sample();
  const text = buildBackup(s, new Date(Date.UTC(2026, 11, 3, 3)));
  const d = JSON.parse(text);
  assert.deepEqual([d.app, d.v, d.kind, d.exportedAt], ['billfold', 2, 'backup', '2026-12-03T03:00:00.000Z']);
  assert.deepEqual(Object.keys(d.state).sort(), ['app', 'data', 'settings', 'settingsAt', 'v']);
  const b = readBackup(text);
  assert.equal(canon(b.state), canon(normalizeState(s)));
  assert.equal(b.state.data.cards.c_gone.deleted, true);
  assert.equal(b.state.data.cards.c_travel.notes, '编的笔记');
  assert.equal(b.state.data.future.x_1.shape, '新版才有的集合');
  assert.equal(b.state.settings['cpp.mr'], 1.8);
  assert.equal(b.exportedAt, Date.UTC(2026, 11, 3, 3));
  assert.equal(b.kind, 'backup');
});

test('备份里有几样：没删除的卡（关掉的也算）、没删除的账户、没删除的卡上没删除的福利记录', () => {
  const s = sample();
  assert.deepEqual(backupCounts(s), { cards: 2, accounts: 1, usage: 1 }, '删掉的卡上的那一笔跟着卡藏起来、自己删掉的那一笔都不算');
  assert.deepEqual(readBackup(buildBackup(s)).counts, backupCounts(s));
  assert.deepEqual(backupCounts(blankState()), { cards: 0, accounts: 0, usage: 0 });
  // 卡恢复了：那一笔又算进来
  s.data.cards.c_gone = normalizeRecord('cards', { ...s.data.cards.c_gone, deleted: false, updatedAt: 4000 });
  assert.deepEqual(backupCounts(s), { cards: 3, accounts: 1, usage: 2 });
});

test('备份里没有同步令牌和本机设置：只放 state（令牌在 billfold.local）', () => {
  state.load({ storage: null });
  state.setLocal({ sync: { repo: 'me/billfold-data', token: 'github_pat_synthetic_secret' }, lang: 'en', theme: 'dark', cardsView: { group: 'opened', closed: true } });
  state.mutate(s => { s.data.cards.c_a = card('c_a'); });
  const text = buildBackup(state.getState());
  assert.ok(!text.includes('github_pat_synthetic_secret'));
  assert.ok(!/"theme"|"lang"|"sync"|"cardsView"/.test(text));
});

test('读备份：不是 JSON、不是钱夹的、新版做的、缺了 state 都说清楚；同步仓库里的 billfold.json、出错时下载的原始数据也能读', () => {
  const err = (text, code) => assert.throws(() => readBackup(text), e => e instanceof BackupError && e.code === code, code);
  err('not json', 'notJson');
  err('', 'notJson');
  err(JSON.stringify({ app: 'picknest', v: 1, state: blankState() }), 'notApp');
  err(JSON.stringify({ app: 'babble', v: 1, state: blankState() }), 'notApp');
  err(JSON.stringify([1, 2]), 'notApp');
  err(JSON.stringify({ app: 'billfold', v: 3, state: blankState() }), 'newer');
  err(JSON.stringify({ app: 'billfold', v: 2, state: { app: 'billfold', v: 3, data: {} } }), 'newer');
  // 旧版（v1）做的备份照样能读：里面的记录换成 v2 的样子（v1 的「已到账」没有日期的，进复核）
  const old = readBackup(JSON.stringify({ app: 'billfold', v: 1, kind: 'backup', state: { app: 'billfold', v: 1, data: { cards: { c_1: { id: 'c_1', updatedAt: 1, name: 'Old', sub: { offer: '60k', done: true } } } } } }));
  assert.deepEqual([old.state.v, old.state.data.cards.c_1.sub.paid, old.state.data.cards.c_1.check], [2, 'yes', ['paid']]);
  err(JSON.stringify({ app: 'billfold', v: 1 }), 'bad');
  err(JSON.stringify({ app: 'billfold', v: '1', state: blankState() }), 'bad');
  err(JSON.stringify({ app: 'billfold', v: 1, state: { data: [] } }), 'bad');
  const s = sample();
  const synced = readBackup(JSON.stringify({ app: 'billfold', v: 1, device: 'iPad', savedAt: '2026-12-02T10:00:00.000Z', state: s }));
  assert.equal(synced.state.data.cards.c_travel.name, '测试旅行卡');
  assert.equal(synced.exportedAt, Date.parse('2026-12-02T10:00:00.000Z'));
  assert.equal(synced.kind, 'sync', '同步文件没写 kind');
  const raw = readBackup('\uFEFF' + JSON.stringify({ app: 'billfold', v: 1, kind: 'raw', state: s }));
  assert.equal(raw.kind, 'raw');
  assert.equal(raw.exportedAt, null, '没写时间');
  assert.equal(fileProblem({ app: 'billfold', v: 1, state: {} }), null);
});

test('从备份恢复 = 逐条合并：较新的为准，备份里没有的不删，删除也按时间合并；返回改了几条，没变就是 0', () => {
  state.load({ storage: null });
  const now = Date.now();
  state.mutate(s => {
    s.data.cards.c_local = card('c_local', { name: '只在本机', updatedAt: now });
    s.data.cards.c_both = card('c_both', { name: '本机改得更晚', updatedAt: now + 10 });
    s.data.cards.c_old = card('c_old', { name: '本机旧的', updatedAt: now });
    s.data.accounts.a_keep = account('a_keep', { updatedAt: now });
  });
  const backup = blankState();
  backup.data.cards.c_both = card('c_both', { name: '备份里旧的', updatedAt: now - 1000 });
  backup.data.cards.c_old = card('c_old', { name: '备份里新的', updatedAt: now + 50 });
  backup.data.cards.c_new = card('c_new', { name: '只在备份里', updatedAt: now - 5000 });
  backup.data.accounts.a_keep = deletedRecord(account('a_keep', { updatedAt: now - 10 }), now + 1);
  backup.data.usage.u_bak = use('u_bak', { card: 'c_new', updatedAt: now - 5000 });
  const v = state.editVersion();
  const text = buildBackup(backup);
  const { changed } = state.mergeIn(readBackup(text).state);
  assert.equal(changed, 4, 'c_old、c_new、a_keep、u_bak');
  const cards = state.getState().data.cards;
  assert.deepEqual([cards.c_local.name, cards.c_both.name, cards.c_old.name, cards.c_new.name], ['只在本机', '本机改得更晚', '备份里新的', '只在备份里']);
  assert.equal(state.getState().data.accounts.a_keep.deleted, true, '备份里更晚的删除照样合并');
  assert.equal(state.getState().data.usage.u_bak.amount, 50);
  assert.equal(state.editVersion(), v + 1, '算本机修改：开着同步会传上去');
  assert.equal(state.mergeIn(readBackup(text).state).changed, 0, '再恢复一次：什么都没变');
});

test('显示时间：今天 / 昨天 / 今年 / 更早，三种语言；很短的、完整的；文件名的日期；到期日是那天 23:59', () => {
  const now = new Date(2026, 11, 3, 15, 30).getTime();
  const at = (d, h, m) => new Date(2026, 11, d, h, m).getTime();
  assert.equal(fmtClock(at(3, 9, 5)), '9:05');
  assert.equal(fmtClock(at(3, 14, 5), 'en'), '2:05 PM');
  assert.equal(fmtClock(at(3, 0, 30), 'en'), '12:30 AM');
  assert.equal(fmtWhen(at(3, 14, 5), 'zh-Hans', now), '今天 14:05');
  assert.equal(fmtWhen(at(2, 8, 0), 'zh-Hant-TW', now), '昨天 8:00');
  assert.equal(fmtWhen(at(2, 8, 0), 'en', now), 'Yesterday at 8:00 AM');
  assert.equal(fmtWhen(new Date(2026, 10, 4, 8, 0).getTime(), 'zh-Hans', now), '11月4日 8:00');
  assert.equal(fmtWhen(new Date(2026, 10, 4, 20, 0).getTime(), 'en', now), 'Nov 4 at 8:00 PM');
  assert.equal(fmtWhen(new Date(2025, 0, 31, 9).getTime(), 'zh-Hans', now), '2025年1月31日');
  assert.equal(fmtWhen(new Date(2025, 0, 31, 9).getTime(), 'en', now), 'Jan 31, 2025');
  assert.equal(fmtWhen(new Date(2026, 0, 1, 9).getTime(), 'zh-Hans', new Date(2026, 0, 1, 10).getTime()), '今天 9:00');
  assert.equal(fmtWhen(new Date(2025, 11, 31, 22).getTime(), 'zh-Hans', new Date(2026, 0, 1, 10).getTime()), '昨天 22:00', '跨年的昨天');
  assert.equal(fmtShort(at(3, 14, 5), 'zh-Hans', now), '14:05');
  assert.equal(fmtShort(at(1, 14, 5), 'en', now), 'Dec 1');
  assert.equal(fmtShort(new Date(2025, 4, 3).getTime(), 'zh-Hans', now), '2025年5月3日');
  assert.equal(fmtFull(new Date(2026, 10, 4, 20, 0).getTime(), 'en'), 'Nov 4, 2026, 8:00 PM');
  assert.equal(fmtFull(new Date(2026, 10, 4, 20, 0).getTime(), 'zh-Hant-TW'), '2026年11月4日 20:00');
  assert.equal(fmtDay(at(3, 1, 0)), '2026年12月3日');
  assert.equal(fmtDay(at(3, 1, 0), 'en', { year: false }), 'Dec 3');
  for (const bad of [null, 0, NaN, 'x']) { assert.equal(fmtWhen(bad), ''); assert.equal(fmtDay(bad), ''); assert.equal(fmtFull(bad), ''); }
  assert.equal(ymd(new Date(2026, 8, 7)), '20260907');
  assert.equal(endOfDay('2027-02-01'), new Date(2027, 1, 1, 23, 59).getTime());
  for (const bad of ['', '2027-02-30', '2027/02/01', null]) assert.equal(endOfDay(bad), null, String(bad));
  // 用键盘填日期时年份一位一位进去（0002 → 0020 → 0202 → 2027）：中间那几个也是「合法」的日期，不收
  for (const partial of ['0002-11-26', '0020-11-26', '0202-11-26', '1999-12-31']) assert.equal(endOfDay(partial), null, partial);
  assert.equal(dayValue(endOfDay('2027-02-01')), '2027-02-01', '反过来：<input type=date> 的值、同步码里的到期日');
  assert.equal(dayValue(new Date(2026, 0, 5, 0, 30).getTime()), '2026-01-05');
  for (const none of [null, 0, NaN, 'x']) assert.equal(dayValue(none), '', String(none));
});

test('上次备份是几天前：按日历日数（昨晚 23:50 也是 1 天前），还没备份过、30 天以上要提醒', () => {
  const now = new Date(2026, 11, 3, 9, 30).getTime();
  assert.equal(BACKUP_STALE_DAYS, 30);
  assert.equal(daysAgo(new Date(2026, 11, 3, 0, 5).getTime(), now), 0);
  assert.equal(daysAgo(new Date(2026, 11, 2, 23, 50).getTime(), now), 1);
  assert.equal(daysAgo(new Date(2026, 10, 3, 12, 0).getTime(), now), 30);
  assert.equal(daysAgo(new Date(2026, 11, 4, 8, 0).getTime(), now), 0, '时钟不准、记成了明天：当成今天');
  assert.equal(daysAgo(null, now), null);
  assert.deepEqual(backupAge(null, now), { days: null, stale: true });
  assert.deepEqual(backupAge(0, now), { days: null, stale: true });
  assert.deepEqual(backupAge(new Date(2026, 11, 3, 8, 0).getTime(), now), { days: 0, stale: false });
  assert.deepEqual(backupAge(new Date(2026, 10, 4, 8, 0).getTime(), now), { days: 29, stale: false });
  assert.deepEqual(backupAge(new Date(2026, 10, 3, 8, 0).getTime(), now), { days: 30, stale: true });
});

test('上次备份的天数跨夏令时也按日历日：3 月 8 日那天只有 23 小时', () => {
  const tz = process.env.TZ;
  process.env.TZ = 'America/Los_Angeles';
  try {
    assert.equal(daysAgo(new Date(2026, 2, 7, 23, 30).getTime(), new Date(2026, 2, 9, 0, 10).getTime()), 2);
    assert.equal(daysAgo(new Date(2026, 10, 1, 0, 30).getTime(), new Date(2026, 10, 1, 23, 50).getTime()), 0, '11 月 1 日那天 25 小时，还是同一天');
  } finally { if (tz === undefined) delete process.env.TZ; else process.env.TZ = tz; }
});

test('stamp 之后的记录照样能备份恢复（修改时间、创建时间、软删除的时间都在）', () => {
  const s = blankState();
  s.data.cards.c_1 = card('c_1', { createdAt: 500 });
  s.data.cards.c_1 = stamp({ ...s.data.cards.c_1, name: '改过的名字' }, s.data.cards.c_1, 7000);
  s.data.accounts.a_1 = deletedRecord(account('a_1'), 8000);
  const b = readBackup(buildBackup(s));
  assert.deepEqual([b.state.data.cards.c_1.name, b.state.data.cards.c_1.updatedAt, b.state.data.cards.c_1.createdAt], ['改过的名字', 7000, 500]);
  assert.deepEqual([b.state.data.accounts.a_1.deleted, b.state.data.accounts.a_1.deletedAt], [true, 8000]);
});
