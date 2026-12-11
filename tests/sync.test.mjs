// 同步（src/core/sync.js）：照 PickNest 的 tests/sync.test.mjs（钱夹没有图片，只有文字数据）。测试只用编出来的数据和假的 GitHub
//（tests/helpers/github.mjs：不联网、没有真的令牌）。日历上的日子一律写死（usage.date、openDate），不看今天是哪天
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mockGitHub, DATA, REPO, enc, dec } from './helpers/github.mjs';
import {
  createSync, SyncError, syncCode, parseSyncCode, cleanRepo, tokenProblem, tokenDaysLeft, tokenWarn, syncPhase, temporary,
  toB64, fromB64, readSyncFile, platformDevice, SYNC_FILE, CODE_PREFIX, APP_ID,
} from '../src/core/sync.js';
import { blankState, normalizeRecord, stamp, deletedRecord, restoredRecord, canon, normalizeState } from '../src/core/store.js';

const CONTENTS = `/repos/${REPO}/contents/${DATA}`;

/** 一台设备：自己的数据、同步设置、修改计数；put / edit / remove 照 state.js 的样子改并标记待同步 */
function device(gh, name, { token = 'github_pat_test', repo = REPO } = {}) {
  const d = { name, state: blankState(), version: 0, cfg: { repo, token }, applied: [], statuses: [], sleeps: [] };
  d.open = () => createSync({
    getState: () => d.state, applyRemote: (m, info) => { d.state = normalizeState(m); d.applied.push(info.device); },
    getConfig: () => d.cfg, saveConfig: () => {}, editVersion: () => d.version, device: name,
    onStatus: s => d.statuses.push(s), fetch: (...a) => gh.fetch(...a), sleep: async ms => { d.sleeps.push(ms); },
  });
  d.sync = d.open();
  const changed = () => { d.version++; if (d.cfg) d.cfg.dirty = true; };
  d.put = (c, rec) => { const prev = d.state.data[c][rec.id]; d.state.data[c][rec.id] = normalizeRecord(c, stamp(rec, prev), rec.id); changed(); return d.state.data[c][rec.id]; };
  d.card = (id, fields = {}) => d.put('cards', { id, name: id, status: 'active', openDate: '2025-04-21', ...fields });
  d.account = (id, fields = {}) => d.put('accounts', { id, name: id, bank: '测试银行', kind: 'checking', openDate: '2026-06-01', ...fields });
  d.use = (id, fields = {}) => d.put('usage', { id, card: 'c_1', benefit: 'resort', date: '2026-12-03', amount: 50, ...fields });
  d.edit = (c, id, patch) => d.put(c, { ...d.state.data[c][id], ...patch });
  d.remove = (c, id) => { d.state.data[c][id] = deletedRecord(d.state.data[c][id]); changed(); return d.state.data[c][id]; };
  d.restore = (c, id) => { d.state.data[c][id] = restoredRecord(d.state.data[c][id]); changed(); return d.state.data[c][id]; };
  d.run = async (opts) => { const r = await d.sync.syncNow(opts); await d.sync.idle(); return r; };
  return d;
}
const ids = (d, c) => Object.keys(d.state.data[c]).sort();

test('同步码：前缀是参数（默认 billfold-sync:），来回一样；可以带着令牌到期日；别的 App、缺东西的不认；仓库名能从网址里认出来', () => {
  assert.equal(CODE_PREFIX, 'billfold-sync:');
  assert.equal(syncCode('me/billfold-data', 'github_pat_ABC_123'), 'billfold-sync:me/billfold-data:github_pat_ABC_123');
  assert.deepEqual(parseSyncCode('  ' + syncCode('me/billfold-data', 'github_pat_ABC_123') + '\n'), { repo: 'me/billfold-data', token: 'github_pat_ABC_123', exp: null });
  // 带着到期日：用同步码连上的设备也知道什么时候该提醒
  assert.equal(syncCode('me/billfold-data', 'github_pat_ABC_123', { exp: '2027-02-01' }), 'billfold-sync:me/billfold-data:github_pat_ABC_123:2027-02-01');
  assert.deepEqual(parseSyncCode(syncCode('me/d', 'github_pat_x', { exp: '2027-02-01' })), { repo: 'me/d', token: 'github_pat_x', exp: '2027-02-01' });
  assert.equal(syncCode('me/d', 'github_pat_x', { exp: 'soon' }), 'billfold-sync:me/d:github_pat_x', '不像日期的不带');
  for (const bad of ['', 'picknest-sync:me/billfold-data:github_pat_x', 'babble-sync:me/data:github_pat_x', 'billfold-sync:nodata:github_pat_x', 'billfold-sync:me/data:',
    'billfold-syncXme/data:t', 'xbillfold-sync:me/data:t', 'billfold-sync:me/data:github_pat_x:soon', 'billfold-sync:me/data:github_pat_x:2027-02-01:x']) {
    assert.equal(parseSyncCode(bad), null, bad);
  }
  // 换一个前缀（别的 App 用同一套代码）：各认各的，前缀里的点不当成正则的「任意字符」
  assert.deepEqual(parseSyncCode(syncCode('a/b', 'tok', { prefix: 'other.app:' }), 'other.app:'), { repo: 'a/b', token: 'tok', exp: null });
  assert.equal(parseSyncCode('otherXapp:a/b:tok', 'other.app:'), null);
  assert.equal(parseSyncCode(syncCode('a/b', 'tok', { prefix: 'other.app:' })), null);
  assert.equal(cleanRepo(' https://github.com/me/billfold-data.git/ '), 'me/billfold-data');
  assert.equal(cleanRepo('me/billfold-data'), 'me/billfold-data');
  for (const bad of ['', 'billfold-data', 'me/data/extra', 'me data/x']) assert.equal(cleanRepo(bad), null, bad);
});

test('令牌：只收 Fine-grained（github_pat_ 开头；经典的 ghp_ / gho_ / ghu_ / ghs_ / ghr_、以前没前缀的 40 位十六进制不收，别的格式也不收）；到期提醒提前两周；base64 是 UTF-8', () => {
  assert.equal(tokenProblem('github_pat_11ABC_def'), null);
  for (const t of ['ghp_abc', 'gho_abc', 'ghu_abc', 'ghs_abc', 'ghr_abc', ' ghp_abc ', '0123456789abcdef0123456789abcdef01234567', 'A'.repeat(40)]) assert.equal(tokenProblem(t), 'classic', t);
  for (const t of ['abc', 'a'.repeat(39), 'github_pa_x', 'billfold-sync:me/data']) assert.equal(tokenProblem(t), 'notFine', t);
  assert.equal(tokenProblem(''), 'noToken');
  assert.equal(tokenProblem('github_pat_a b'), 'badToken');
  const now = Date.UTC(2026, 11, 3, 12);
  assert.equal(tokenDaysLeft(null, now), null);
  assert.equal(tokenDaysLeft(now + 20 * 864e5, now), 20);
  assert.equal(tokenWarn(now + 20 * 864e5, now), false);
  assert.equal(tokenWarn(now + 13 * 864e5, now), true);
  assert.equal(tokenWarn(now - 864e5, now), true, '过期了也提醒');
  assert.equal(fromB64(toB64('钱夹 ✓ 💳 Mjölk 帳戶')), '钱夹 ✓ 💳 Mjölk 帳戶');
  assert.equal(platformDevice({ userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)', platform: 'iPhone' }), 'iPhone');
  assert.equal(platformDevice({ userAgent: 'Mozilla/5.0 (Macintosh)', platform: 'MacIntel', maxTouchPoints: 5 }), 'iPad');
  assert.equal(platformDevice({ userAgent: 'Mozilla/5.0 (Macintosh)', platform: 'MacIntel', maxTouchPoints: 0 }), 'Mac');
  assert.equal(platformDevice({ userAgent: 'Mozilla/5.0 (X11; Linux)', platform: 'Linux x86_64' }), 'Browser');
});

test('状态：没开 → off；要用户处理的错 → err；暂时的（请求太多、GitHub 自己出错、合并没成）→ wait；令牌两周内到期 → token；有改动 → pending', () => {
  const now = Date.UTC(2026, 11, 3);
  assert.equal(syncPhase(null), 'off');
  assert.equal(syncPhase({ on: true, err: { code: 'auth' } }), 'err');
  assert.equal(syncPhase({ on: true, running: true }), 'running');
  assert.equal(syncPhase({ on: true, offline: true, dirty: true }), 'offline');
  for (const err of [{ code: 'rate', vars: { status: 429 } }, { code: 'http', vars: { status: 502 } }, { code: 'mergeFail' }]) {
    assert.equal(temporary(err), true); assert.equal(syncPhase({ on: true, err }), 'wait', err.code);
  }
  assert.equal(syncPhase({ on: true, err: { code: 'http', vars: { status: 400 } } }), 'err');
  assert.equal(syncPhase({ on: true, tokenExp: now + 3 * 864e5 }, now), 'token');
  assert.equal(syncPhase({ on: true, dirty: true, tokenExp: now + 90 * 864e5 }, now), 'pending');
  assert.equal(syncPhase({ on: true }, now), 'ok');
});

test('第一次同步：云端没有 billfold.json（404）→ 先再确认一次仓库是私有的，再新建 { app, v, device, savedAt, state }；五个集合都在，没有令牌', async () => {
  const gh = mockGitHub(), mac = device(gh, 'Mac');
  mac.card('c_1', { name: '测试旅行卡', ending: '0001' });
  mac.account('a_1', { name: '测试支票账户' });
  mac.use('u_1', { card: 'c_1', amount: 25.5, note: '编的一笔' });
  assert.deepEqual(await mac.run(), { ok: true });
  const j = gh.json();
  assert.deepEqual([j.app, j.v, j.device, typeof j.savedAt], ['billfold', 2, 'Mac', 'string']);
  assert.deepEqual(Object.keys(j.state.data).sort(), ['accounts', 'cards', 'merchants', 'usage', 'vouchers']);
  assert.deepEqual([j.state.data.cards.c_1.name, j.state.data.accounts.a_1.name, j.state.data.usage.u_1.amount], ['测试旅行卡', '测试支票账户', 25.5]);
  assert.equal(mac.cfg.dirty, false); assert.ok(mac.cfg.sha); assert.ok(mac.cfg.at); assert.equal(mac.cfg.err, null);
  assert.deepEqual(gh.log, [`GET /repos/${REPO}`, `GET ${CONTENTS}`, `GET /repos/${REPO}`, `PUT ${CONTENTS}`], '新建文件之前一定再问一次是不是私有的');
  assert.ok(mac.statuses.some(s => s.running) && !mac.sync.status().running);
  assert.deepEqual(Object.keys(mac.sync.status()), ['running'], '没有图片：状态只有在不在跑');
  assert.equal(SYNC_FILE, DATA); assert.equal(APP_ID, 'billfold');
  assert.ok(!JSON.stringify(j).includes('github_pat_test'), '令牌不进同步的数据');
  assert.equal([...gh.files.keys()].join(), DATA, '仓库里只有 billfold.json 一个文件');
});

test('文件名、App 标识是参数：别的名字的文件不碰，别的 App 写的文件不合并（badFile）', async () => {
  const gh = mockGitHub();
  const cfg = { repo: REPO, token: 'github_pat_test' };
  let state = blankState();
  const sync = createSync({ getState: () => state, applyRemote: m => { state = m; }, getConfig: () => cfg, saveConfig() {}, editVersion: () => 0,
    file: 'other.json', app: 'other', fetch: (...a) => gh.fetch(...a), sleep: async () => {} });
  assert.equal((await sync.syncNow()).ok, true);
  assert.ok(gh.files.has('other.json') && !gh.files.has(DATA));
  assert.equal(JSON.parse(dec(gh.files.get('other.json').bytes)).app, 'other');
  gh.putFile('other.json', enc(JSON.stringify({ app: 'billfold', v: 1, state: blankState() })));
  const r = await sync.syncNow();
  assert.deepEqual([r.ok, r.error.code, r.error.vars.file], [false, 'badFile', 'other.json']);
});

test('两台设备合并到一致；没变化时带 ETag 得到 304，不再提交', async () => {
  const gh = mockGitHub(), mac = device(gh, 'Mac'), ipad = device(gh, 'iPad');
  mac.card('c_1');
  await mac.run();
  await ipad.run();
  assert.ok(ipad.state.data.cards.c_1);
  assert.deepEqual(ipad.applied, ['Mac'], 'applyRemote 带着上次写入的设备名');
  ipad.card('c_2'); mac.account('a_3');
  await ipad.run();
  await mac.run();                                    // 带着旧 sha 上传 → 409 → 重新拉取合并再传
  await ipad.run();
  for (const d of [mac, ipad]) { assert.deepEqual(ids(d, 'cards'), ['c_1', 'c_2'], d.name); assert.deepEqual(ids(d, 'accounts'), ['a_3'], d.name); }
  assert.equal(canon(normalizeState(mac.state)), canon(normalizeState(ipad.state)));
  const puts = gh.puts;
  gh.log.length = 0;
  await mac.run(); await ipad.run();
  assert.equal(gh.puts, puts, '没有改动：不再提交');
  assert.equal(gh.log.filter(l => l.endsWith('/contents/' + DATA)).length, 2, '每轮只问一次');
  gh.n304 = 0;
  await mac.run(); await ipad.run();
  assert.equal(gh.n304, 2, '带 ETag 再问：304');
  assert.ok(gh.opts.filter(o => o.path.endsWith(DATA)).every(o => o.cache === 'no-store'), '不走浏览器缓存');
});

test('两台设备同时给同一项福利各记一笔：一笔一条记录，同步以后两笔都在；同一张卡两边都改，较新的那次整条为准', async () => {
  const gh = mockGitHub(), mac = device(gh, 'Mac'), ipad = device(gh, 'iPad');
  mac.card('c_1', { name: '原来的名字' }); await mac.run(); await ipad.run();
  mac.use('u_mac', { card: 'c_1', benefit: 'flight', amount: 30, date: '2026-12-01' });
  ipad.use('u_ipad', { card: 'c_1', benefit: 'flight', amount: 20, date: '2026-12-02' });
  mac.edit('cards', 'c_1', { name: 'Mac 改的' });
  await new Promise(r => setTimeout(r, 3));
  ipad.edit('cards', 'c_1', { name: 'iPad 后改的', notes: '编的笔记' });
  await mac.run(); await ipad.run(); await mac.run();
  for (const d of [mac, ipad]) {
    assert.deepEqual(ids(d, 'usage'), ['u_ipad', 'u_mac'], d.name);
    assert.deepEqual([d.state.data.cards.c_1.name, d.state.data.cards.c_1.notes], ['iPad 后改的', '编的笔记'], d.name);
  }
  assert.equal(Object.values(gh.json().state.data.usage).reduce((n, u) => n + u.amount, 0), 50);
});

test('409 冲突：重新拉取、合并后再传（中间等一小会儿），两边的修改都在', async () => {
  const gh = mockGitHub(), mac = device(gh, 'Mac'), ipad = device(gh, 'iPad');
  mac.card('c_1'); await mac.run(); await ipad.run();
  ipad.card('c_ipad');
  mac.card('c_mac');
  gh.onPut = async () => { await ipad.sync.syncNow(); };      // Mac 上传的那一刻，iPad 抢先提交了
  const r = await mac.sync.syncNow();
  assert.equal(r.ok, true);
  assert.deepEqual(Object.keys(gh.json().state.data.cards).sort(), ['c_1', 'c_ipad', 'c_mac']);
  assert.deepEqual(ids(mac, 'cards'), ['c_1', 'c_ipad', 'c_mac']);
  assert.equal(mac.cfg.dirty, false);
  assert.equal(mac.sleeps.length, 1); assert.ok(mac.sleeps[0] >= 150 && mac.sleeps[0] <= 300, '带一点随机的等待');
});

test('上传返回 422（文件已经有了、没给 sha）：重新拉取再决定，不当成功；一直冲突 4 次以后报 mergeFail（暂时的错误）', async () => {
  const gh = mockGitHub(), mac = device(gh, 'Mac');
  mac.card('c_1');
  gh.faults.push({ method: 'PUT', path: DATA, status: 422 });
  assert.equal((await mac.run()).ok, true);
  assert.equal(gh.writes().length, 2);
  assert.ok(gh.json().state.data.cards.c_1);
  const pc = device(gh, 'PC');
  pc.card('c_pc');
  gh.faults.push({ method: 'PUT', path: DATA, status: 409, times: 99 });
  const r = await pc.run();
  assert.deepEqual([r.ok, r.error.code], [false, 'mergeFail']);
  assert.equal(gh.writes().length, 2 + 4, '最多传 4 次');
  assert.equal(pc.sleeps.length, 3);
  assert.equal(temporary(r.error), true);
  assert.equal(pc.cfg.dirty, true, '还没传上去');
});

test('云端的文件被删了（带着旧 sha 上传 → 404）：重新拉取，确认私有以后新建', async () => {
  const gh = mockGitHub(), mac = device(gh, 'Mac');
  mac.card('c_1'); await mac.run();
  gh.files.delete(DATA);
  mac.card('c_2');
  const r = await mac.run({ pushFirst: true });
  assert.equal(r.ok, true);
  assert.deepEqual(Object.keys(gh.json().state.data.cards).sort(), ['c_1', 'c_2']);
});

test('超过 1 MB 的 billfold.json：object 格式只给 sha，再用 raw 取原文；ETag 只在合并成功以后记', async () => {
  const gh = mockGitHub({ big: 2000 }), mac = device(gh, 'Mac'), ipad = device(gh, 'iPad');
  mac.card('c_1'); await mac.run();
  await ipad.run();
  mac.card('c_big', { name: '长长的笔记', notes: '💳'.repeat(800) }); await mac.run();
  assert.ok(gh.files.get(DATA).bytes.length > 2000);
  // object 格式的 GET 正常，接着取 raw 原文时断网：这一轮没合并，ETag 不能记，下一轮要完整再拉
  gh.faults.push({ method: 'GET', path: DATA, accept: 'application/vnd.github.raw+json', throws: true });
  const r = await ipad.run();
  assert.equal(r.offline, true);
  assert.equal(ipad.state.data.cards.c_big, undefined);
  await ipad.run();
  assert.equal(ipad.state.data.cards.c_big.notes, mac.state.data.cards.c_big.notes, '没被 304 挡住');
  assert.ok(gh.log.filter(l => l === 'GET ' + CONTENTS).length >= 4);
});

test('仓库必须是私有的：公开的不传（visibility 不是 private 就算公开，internal 也不行）；5 分钟内不重复问；checkRepo 的各种错', async () => {
  const gh = mockGitHub(), mac = device(gh, 'Mac');
  assert.equal(await mac.sync.checkRepo(' https://github.com/me/billfold-data ', 'github_pat_test'), REPO);
  await assert.rejects(mac.sync.checkRepo(REPO, 'github_pat_wrong'), e => e instanceof SyncError && e.code === 'auth');
  await assert.rejects(mac.sync.checkRepo('me/nope', 'github_pat_test'), e => e.code === 'notfound');
  await assert.rejects(mac.sync.checkRepo('nope', 'github_pat_test'), e => e.code === 'badRepo');
  await assert.rejects(mac.sync.checkRepo(REPO, 'ghp_classic'), e => e.code === 'classic');
  assert.equal(gh.log.filter(l => l.includes('/repos/nope') || l.includes('ghp')).length, 0);
  gh.private = false;
  await assert.rejects(mac.sync.checkRepo(REPO, 'github_pat_test'), e => e.code === 'public');
  gh.visibility = 'internal'; gh.private = true;
  await assert.rejects(mac.sync.checkRepo(REPO, 'github_pat_test'), e => e.code === 'public');
  gh.visibility = undefined; gh.private = false;
  mac.card('c_1');
  const r = await mac.run();
  assert.deepEqual([r.ok, r.error.code], [false, 'public']);
  assert.equal(gh.puts, 0, '没传');
  assert.equal(gh.log.filter(l => l.includes('/contents/')).length, 0, '连文件都没读');
  gh.private = true;
  gh.log.length = 0;
  await mac.run(); mac.card('c_2'); await mac.run();
  assert.equal(gh.log.filter(l => l === `GET /repos/${REPO}`).length, 2, '第一次一次、新建文件前一次；之后 5 分钟内不再问');
});

test('同步码里是经典令牌（有前缀的、以前没前缀的 40 位）或者不是 Fine-grained 令牌：一个请求都不发（只读的云端恢复也不发），报原因', async () => {
  for (const [token, code] of [['ghp_classic', 'classic'], ['0123456789abcdef0123456789abcdef01234567', 'classic'], ['ghr_refresh', 'classic'], ['some-other-token', 'notFine']]) {
    const gh = mockGitHub(), mac = device(gh, 'Mac', { token });
    mac.card('c_1');
    const r = await mac.run();
    assert.deepEqual([r.ok, r.error.code], [false, code], token);
    await assert.rejects(mac.sync.readRemote(), e => e instanceof SyncError && e.code === code);
    await assert.rejects(mac.sync.checkRepo(REPO, token), e => e.code === code);
    assert.equal(gh.log.length, 0, token);
  }
});

test('401 → auth；断网不算错误，只标离线；403 → perm；请求太多（429 / 403 + 剩余 0）→ rate，带着能再试的时刻', async () => {
  const gh = mockGitHub();
  const a = device(gh, 'Mac', { token: 'github_pat_expired' });
  a.card('c_1');
  let r = await a.run();
  assert.deepEqual([r.ok, r.error.code, a.cfg.err.code], [false, 'auth', 'auth']);
  const b = device(gh, 'iPad');
  gh.faults.push({ throws: true, times: 99 });
  r = await b.run();
  assert.deepEqual([r.ok, r.offline, b.cfg.err, b.cfg.offline], [false, true, null, true]);
  gh.faults.length = 0;
  const c = device(gh, 'PC');
  c.card('c_c');
  gh.faults.push({ method: 'PUT', status: 403, message: 'Resource not accessible by personal access token' });
  r = await c.run();
  assert.equal(r.error.code, 'perm');
  gh.faults.push({ path: `/repos/${REPO}`, status: 403, headers: { 'X-RateLimit-Remaining': '0', 'X-RateLimit-Reset': '1900000000' } });
  r = await c.run();
  assert.deepEqual([r.error.code, r.error.vars.status, r.error.vars.until], ['rate', 403, 1900000000 * 1000]);
  assert.equal(temporary(r.error), true);
  const before = Date.now();
  gh.faults.push({ path: `/repos/${REPO}`, status: 429, headers: { 'Retry-After': '30' } });
  c.sync = c.open();                                  // 重新打开：私有的确认要重新问
  r = await c.run();
  assert.equal(r.error.code, 'rate');
  assert.ok(r.error.vars.until >= before + 30000 && r.error.vars.until <= Date.now() + 30000);
  r = await c.run();
  assert.equal(r.ok, true, '过后照常同步');
  assert.equal(c.cfg.err, null);
  // 403 带着 Retry-After（GitHub 的「次级限流」）也是请求太多，不是权限问题
  const before2 = Date.now();
  gh.faults.push({ path: `/repos/${REPO}`, status: 403, headers: { 'Retry-After': '60' } });
  c.sync = c.open();
  r = await c.run();
  assert.deepEqual([r.error.code, r.error.vars.status], ['rate', 403]);
  assert.ok(r.error.vars.until >= before2 + 60000);
  // GitHub 自己出错（5xx）：暂时的，标签说「稍后重试」
  gh.faults.push({ path: DATA, status: 502 });
  r = await c.run();
  assert.deepEqual([r.error.code, r.error.vars.status, temporary(r.error)], ['http', 502, true]);
});

test('令牌到期的天数按本地日历日算：夏令时开始的前一晚，明天到期还是「还有 1 天」', () => {
  const tz = process.env.TZ;
  process.env.TZ = 'America/Los_Angeles';
  try {
    const now = new Date(2027, 2, 13, 23, 30).getTime();             // 3 月 14 日凌晨开始夏令时，那一天只有 23 小时
    const end = (y, m, d) => new Date(y, m, d, 23, 59, 59, 999).getTime();
    assert.deepEqual([tokenDaysLeft(end(2027, 2, 14), now), tokenDaysLeft(end(2027, 2, 13), now), tokenDaysLeft(end(2027, 2, 12), now)], [1, 0, -1]);
    assert.equal(tokenDaysLeft(end(2027, 10, 8), new Date(2027, 10, 6, 0, 10).getTime()), 2, '夏令时结束（那一天 25 小时）也对');
  } finally { if (tz === undefined) delete process.env.TZ; else process.env.TZ = tz; }
});

test('带着 sha 上传却 404（文件被删了）、重新拉取还是没有：新建之前一定再确认仓库是私有的，变成公开的就不传', async () => {
  const gh = mockGitHub(), mac = device(gh, 'Mac');
  mac.card('c_1'); await mac.run();
  mac.card('c_2');
  // 拉取时文件还在；上传前文件被删、仓库被改成了公开的（5 分钟的确认还没过期）
  gh.onPut = () => { gh.files.delete(DATA); gh.private = false; };
  gh.log.length = 0;
  const r = await mac.run();
  assert.deepEqual([r.ok, r.error && r.error.code], [false, 'public']);
  assert.equal(gh.writes().length, 1, '只有那一次 404，没有新建');
  assert.equal(gh.files.has(DATA), false);
});

test('一台新设备（或存储被清掉的设备）连同步之前先加了卡、记了福利：合并以后两边的都在，各自的随机 id 不会撞在一起', async () => {
  const gh = mockGitHub(), mac = device(gh, 'Mac');
  mac.card('c_mac', { name: '测试旅行卡' }); mac.use('u_mac', { card: 'c_mac' });
  await mac.run();
  const ipad = device(gh, 'iPad');
  const cfg = ipad.cfg; ipad.cfg = null;                              // 还没粘贴同步码
  ipad.card('c_ipad', { name: '测试旅行卡' });                           // 同名的卡也是两条（可以有两张同样的卡）
  ipad.account('a_ipad');
  ipad.cfg = { ...cfg, dirty: true };
  await ipad.run(); await mac.run();
  for (const d of [mac, ipad]) {
    assert.deepEqual(ids(d, 'cards'), ['c_ipad', 'c_mac'], d.name);
    assert.deepEqual([ids(d, 'accounts'), ids(d, 'usage')], [['a_ipad'], ['u_mac']], d.name);
  }
  assert.equal(canon(mac.state), canon(ipad.state), '两边一样');
});

test('上传期间本机又改了：上传完仍算有改动，下一轮再传', async () => {
  const gh = mockGitHub(), mac = device(gh, 'Mac');
  mac.card('c_1');
  gh.onPut = async () => { mac.card('c_during'); };
  assert.equal((await mac.run()).ok, true);
  assert.equal(mac.cfg.dirty, true, '上传的那一份里没有 c_during');
  assert.equal(gh.json().state.data.cards.c_during, undefined);
  await mac.run();
  assert.ok(gh.json().state.data.cards.c_during);
  assert.equal(mac.cfg.dirty, false);
});

test('拉取结果落盘时又接上另一个标签页的记录：仍标记待上传，不能把新记录漏在云端外', async () => {
  const gh = mockGitHub(), mac = device(gh, 'Mac');
  mac.card('c_remote'); await mac.run();
  let current = blankState();
  const cfg = { repo: REPO, token: 'github_pat_test', dirty: false };
  const sync = createSync({
    getState: () => current,
    applyRemote: merged => { current = merged; current.data.cards.c_local = normalizeRecord('cards', { id: 'c_local', name: '另一页刚存的', updatedAt: Date.now() }); },
    getConfig: () => cfg, saveConfig() {}, editVersion: () => 0, device: '测试标签页', fetch: (...a) => gh.fetch(...a), sleep: async () => {},
  });
  assert.equal((await sync.syncNow()).ok, true);
  await sync.idle();
  assert.deepEqual(Object.keys(gh.json().state.data.cards).sort(), ['c_local', 'c_remote']);
  assert.equal(cfg.dirty, false);
});

test('billfold.json 被手动改坏了 / 是别的 App 的：报 badFile，不覆盖云端；新版 App 写的：报 newer，也不覆盖；修好以后照常同步', async () => {
  const gh = mockGitHub(), mac = device(gh, 'Mac');
  mac.card('c_1'); await mac.run();
  for (const [bytes, code] of [['{"app":"billfold","v":1,"state":{"da', 'badFile'], [JSON.stringify({ app: 'picknest', v: 1, state: blankState() }), 'badFile'],
    [JSON.stringify({ app: 'billfold', v: 3, state: { v: 3, data: {} } }), 'newer']]) {
    gh.putFile(DATA, enc(bytes));
    mac.card('c_' + code + gh.puts);
    const puts = gh.puts;
    const r = await mac.run();
    assert.deepEqual([r.ok, r.error.code, r.error.vars.file], [false, code, DATA]);
    assert.equal(gh.puts, puts, '没有覆盖');
    assert.equal(dec(gh.files.get(DATA).bytes), bytes);
    assert.equal(mac.cfg.dirty, true);
  }
  gh.files.delete(DATA);
  assert.equal((await mac.run()).ok, true);
  assert.ok(gh.json().state.data.cards.c_1);
  assert.throws(() => readSyncFile('null'), e => e.code === 'badFile');
  assert.throws(() => readSyncFile(JSON.stringify({ app: 'billfold', v: 2, state: { app: 'billfold', v: 3, data: {} } })), e => e.code === 'newer');
  // 还没更新的设备上传的 v1 文件照样能合并（记录换成 v2 的样子）；更新以后写的是 v2，旧版读到 v2 就停下（它的 DATA_V 是 1）
  assert.equal(readSyncFile(JSON.stringify({ app: 'billfold', v: 1, state: { app: 'billfold', v: 1, data: { cards: { c_9: { id: 'c_9', updatedAt: 1, sub: { done: true, got: '2026-01-01' } } } } } })).state.data.cards.c_9.sub.paid, 'yes');
});

test('删除、恢复经得起来回同步：A 删掉的卡、账户，B 同步以后也是删掉的（内容还在），B 不会把旧的传回去；A 恢复以后 B 也跟着恢复', async () => {
  const gh = mockGitHub(), a = device(gh, 'iPhone');
  a.card('c_1', { name: '要删的卡' }); a.account('a_1'); a.use('u_1', { card: 'c_1' });
  await a.run();
  const b = device(gh, 'Mac');
  await b.run();
  a.remove('cards', 'c_1'); a.remove('accounts', 'a_1');
  await a.run();
  assert.equal((await b.run()).ok, true);
  assert.deepEqual([b.state.data.cards.c_1.deleted, b.state.data.cards.c_1.name, b.state.data.accounts.a_1.deleted], [true, '要删的卡', true]);
  assert.equal(b.state.data.usage.u_1.deleted, undefined, '卡上记的福利没跟着删（跟着卡藏起来，恢复时一起回来）');
  assert.equal(b.cfg.dirty, false, '合并完和云端一样：不用传');
  b.card('c_b'); await b.run(); await a.run();
  for (const d of [a, b]) assert.equal(d.state.data.cards.c_1.deleted, true, d.name);
  a.restore('cards', 'c_1'); await a.run(); await b.run();
  assert.equal(b.state.data.cards.c_1.deleted, undefined, '恢复比删除新：别的设备上的旧删除盖不回来');
  assert.equal(gh.json().state.data.cards.c_1.deleted, undefined);
});

test('不认识的集合、字段、设置原样同步：新版 App 加的东西，旧版同步时不弄丢', async () => {
  const gh = mockGitHub(), a = device(gh, 'iPhone');
  a.card('c_1'); await a.run();
  gh.pushJson(s => {
    s.data.cards.c_1 = { ...s.data.cards.c_1, futureField: { keep: true }, updatedAt: s.data.cards.c_1.updatedAt + 1 };
    s.data.offers = { o_1: { id: 'o_1', updatedAt: 5, text: '新版才有的商家优惠' } };
    s.settings['future.flag'] = 'on'; s.settingsAt['future.flag'] = 10;
  }, { device: '新版的 iPad' });
  await a.run();
  assert.deepEqual(a.state.data.cards.c_1.futureField, { keep: true });
  assert.equal(a.state.data.offers.o_1.text, '新版才有的商家优惠');
  assert.equal(a.state.settings['future.flag'], 'on');
  a.account('a_1'); await a.run();
  const j = gh.json();
  assert.deepEqual([j.state.data.cards.c_1.futureField, j.state.data.offers.o_1.text, j.state.settings['future.flag']], [{ keep: true }, '新版才有的商家优惠', 'on'], '传回去的还在');
});

test('切到后台时（pushFirst）：知道云端版本、有改动就直接上传，不先拉取；云端变过照样合并；keepalive 只给小的请求', async () => {
  const gh = mockGitHub(), mac = device(gh, 'Mac'), ipad = device(gh, 'iPad');
  mac.card('c_1'); await mac.run();
  mac.card('c_2');
  gh.log.length = 0; gh.opts.length = 0;
  assert.equal((await mac.run({ pushFirst: true, keepalive: true })).ok, true);
  assert.deepEqual(gh.log, ['PUT ' + CONTENTS], '一个请求');
  assert.equal(gh.opts[0].keepalive, true);
  // 云端被别的设备改过：409 → 合并 → 再传
  await ipad.run(); ipad.card('c_ipad'); await ipad.run();
  mac.card('c_3');
  assert.equal((await mac.run({ pushFirst: true, keepalive: true })).ok, true);
  assert.deepEqual(Object.keys(gh.json().state.data.cards).sort(), ['c_1', 'c_2', 'c_3', 'c_ipad']);
  // 没改动：照常先拉取；请求体太大（keepalive 有 64 KB 上限）：不带 keepalive
  mac.card('c_big', { notes: 'x'.repeat(70000) });
  gh.opts.length = 0;
  await mac.run({ pushFirst: true, keepalive: true });
  assert.equal(gh.opts.find(o => o.method === 'PUT').keepalive, undefined);
  gh.log.length = 0;
  await mac.run({ pushFirst: true });
  assert.deepEqual(gh.log, ['GET ' + CONTENTS], '没改动：只拉取');
});

test('切到后台的直接上传：上次确认私有超过 5 分钟（半小时内）也不先问仓库，keepalive 的 PUT 马上发出去', async () => {
  const gh = mockGitHub(), mac = device(gh, 'Mac');
  mac.card('c_1'); await mac.run();
  const real = Date.now;
  Date.now = () => real() + 6 * 60 * 1000;
  try {
    mac.card('c_2');
    gh.log.length = 0;
    assert.equal((await mac.run({ pushFirst: true, keepalive: true })).ok, true);
    assert.deepEqual(gh.log, ['PUT ' + CONTENTS]);
    gh.log.length = 0;
    await mac.run();
    assert.equal(gh.log[0], `GET /repos/${REPO}`, '平常的一轮照样 5 分钟问一次');
  } finally { Date.now = real; }
});

test('切到后台时正在跑一轮（刚切回来时的拉取还没回来）：打断它，直接上传不排在后面；被打断的那一轮不算出错、不算离线', async () => {
  const gh = mockGitHub(), mac = device(gh, 'Mac');
  mac.card('c_1'); await mac.run();
  let hang = false;
  const orig = gh.fetch;
  // 像真的 fetch 一样：signal 断了就失败
  gh.fetch = (url, opt = {}) => {
    if (!(hang && (opt.method || 'GET') === 'GET' && url.includes('/contents/'))) return orig(url, opt);
    gh.log.push('GET(慢) contents');
    return new Promise((resolve, reject) => opt.signal.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError'))));
  };
  gh.log.length = 0; hang = true;
  const resume = mac.sync.syncNow();
  await new Promise(r => setTimeout(r, 5));
  mac.card('c_2');
  const hide = mac.sync.syncNow({ pushFirst: true, keepalive: true });
  await new Promise(r => setTimeout(r, 5));
  assert.ok(gh.log.includes('PUT ' + CONTENTS), '页面被挂起之前 PUT 已经发出去了');
  assert.deepEqual(await resume, { ok: false, skipped: true });
  assert.equal((await hide).ok, true);
  assert.deepEqual([mac.cfg.offline, mac.cfg.err, mac.cfg.dirty], [false, null, false]);
  assert.deepEqual(Object.keys(gh.json().state.data.cards).sort(), ['c_1', 'c_2']);
  gh.fetch = orig;
});

test('同步中途停止了（或换了仓库、本机数据出了问题 → getConfig 返回 null）：不再上传', async () => {
  const gh = mockGitHub(), mac = device(gh, 'Mac');
  mac.card('c_1');
  gh.faults.push({ method: 'GET', path: DATA, status: 404, message: 'Not Found' });
  const orig = gh.fetch;
  gh.fetch = async (url, opt) => { const r = await orig(url, opt); if (url.endsWith(DATA) && (opt.method || 'GET') === 'GET') mac.cfg = null; return r; };
  const r = await mac.run();
  assert.equal(r.skipped, true);
  assert.equal(gh.puts, 0);
  gh.fetch = orig;
  mac.cfg = null;
  assert.deepEqual(await mac.run(), { ok: true, skipped: true }, '没开同步：什么也不做');
});

test('一次只跑一轮：同时点了两次，第二轮等第一轮做完', async () => {
  const gh = mockGitHub(), mac = device(gh, 'Mac');
  mac.card('c_1');
  let inFlight = 0, max = 0;
  const orig = gh.fetch;
  gh.fetch = async (...a) => { inFlight++; max = Math.max(max, inFlight); await new Promise(r => setImmediate(r)); try { return await orig(...a); } finally { inFlight--; } };
  const [r1, r2] = await Promise.all([mac.sync.syncNow(), mac.sync.syncNow()]);
  assert.equal(r1.ok && r2.ok, true);
  assert.equal(max, 1);
  assert.equal(gh.puts, 1);
});

test('readRemote（恢复页「从云端恢复」）：只读、要原文；云端没有 → nofile；没开 → off', async () => {
  const gh = mockGitHub({ big: 100 }), mac = device(gh, 'Mac');
  await assert.rejects(mac.sync.readRemote(), e => e.code === 'nofile' && e.vars.file === DATA);
  mac.card('c_1', { name: '云端的测试卡' }); await mac.run();
  gh.log.length = 0;
  const st = await mac.sync.readRemote();
  assert.equal(st.data.cards.c_1.name, '云端的测试卡');
  assert.deepEqual(gh.log, ['GET ' + CONTENTS]);
  assert.equal(gh.opts.at(-1).headers.Accept, 'application/vnd.github.raw+json');
  assert.equal(gh.puts, 1, '只读：没有上传');
  mac.cfg = null;
  await assert.rejects(mac.sync.readRemote(), e => e.code === 'off');
});
