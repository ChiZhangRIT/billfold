// 每周资料核对的执行器（tools/benefits-run.mjs）和定时任务的安装（tools/benefits-install.mjs）里判断的那部分：
// 一次只跑一个（锁：活着的不抢、死了的收回）、仓库有没提交的修改就不动、核对时只该改哪些文件；
// 联网分「获准访问」（本机网络设置里的允许列表）和「实际可读」（用正式任务的渠道真的打开：探测的提示词和回答）；
// 这一轮的范围（资料库全部 / --only 的部分范围）、运行标识、提示词的占位符全部替换（用真的模板生成最终文本）；
// 结果和预期名单对（日期、运行标识、重复、范围以外的、漏掉的）、成功 / 部分 / 漏卡 / 失败 / 被拦 / 超时的判定和退出码、记录的那一行、提交信息；
// 只读用户持有的产品的资料库 id（不读日期、尾号、笔记）；只有完整的全部范围核对跑通过才装定时任务，装了要 launchctl print 看得到。
// 全是编的数据，不联网、不开 Claude、不碰 launchd
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  EXIT, parseArgs, planScope, makeRunId, buildPrompt, acquireLock, releaseLock, dirtyFiles, changedOutside, allowedDomains, allowed, networkCheck, readNetworkConfig, allowTextOf,
  probePrompt, parseProbe, heldProducts, newestBackup, checkResults, decide, statusLine, commitMessage, runChild, bumpCatalogVersion,
  promptVars, dryReason, probeSample, probeFailed, CHECK_TOOLS, hostOf, neededUrls, sourcesOf,
} from '../tools/benefits-run.mjs';
import { canInstall, plistFor, parsePrint, install, LABEL, launchStatus, launchErrors, privacyBlocked } from '../tools/benefits-install.mjs';

test('消费目标独有的出处进入排班的网址清单并去重；不丢掉原有公告或共用来源', () => {
  const obj = { sources: ['https://example.com/card'], transitions: [{ src: ['https://example.com/notice'] }],
    goals: [{ src: ['https://example.com/goal', 'https://example.com/card'] }] };
  assert.deepEqual(sourcesOf('card', obj), ['https://example.com/card', 'https://example.com/notice', 'https://example.com/goal']);
});

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'billfold-run-test-'));
const CARDS = [{ id: 'a-card', benefits: [{ key: 'dining' }] }, { id: 'b-card', benefits: [] }, { id: 'c-card', benefits: [] }];
const DAY = '2026-12-04', RUN = '20261204-4242-abc123';

test('锁：拿到了别人再拿不到（那个进程还活着）；进程死了的锁收回来，说的是原来那个 pid；放掉以后又能拿', () => {
  const dir = path.join(tmp(), 'lock');
  assert.deepEqual(acquireLock(dir, 111, () => true), { ok: true, stale: null });
  assert.deepEqual(acquireLock(dir, 222, pid => pid === 111), { ok: false, holder: 111 }, '111 还在跑：第二个不跑（退出码 5）');
  assert.deepEqual(acquireLock(dir, 333, () => false), { ok: true, stale: 111 }, '111 死了（被强行停掉，没放锁）：收回来');
  assert.equal(fs.readFileSync(path.join(dir, 'pid'), 'utf8'), '333');
  releaseLock(dir);
  assert.equal(fs.existsSync(dir), false);
  assert.equal(acquireLock(dir, 444, () => true).ok, true);
  releaseLock(dir);
  assert.equal(EXIT.busy, 5);
});

test('仓库干不干净：git status --porcelain 有一行就不动；核对时只该改资料（不含 checks.js）、核对记录、key 清单和发布清单那几个', () => {
  assert.deepEqual(dirtyFiles(''), []);
  assert.deepEqual(dirtyFiles(' M src/core/earn.js\n?? tools/new.mjs\nR  a.js -> b.js\n'), ['src/core/earn.js', 'tools/new.mjs', 'b.js']);
  assert.equal(EXIT.dirty, 6);
  assert.deepEqual(changedOutside(['src/data/cards-amex.js', 'src/data/catalog.js', 'docs/CATALOG_LOG.md', 'tests/fixtures/catalog-keys.json', 'release.json', 'sw.js', 'src/version.js']), []);
  assert.deepEqual(changedOutside(['src/data/checks.js', 'src/core/earn.js', 'README.md', 'src/data/sub/x.js']), ['src/data/checks.js', 'src/core/earn.js', 'README.md', 'src/data/sub/x.js']);
});

test('参数和范围：默认资料库全部（持有的在前）；--only 是部分范围（照给的顺序），资料库里没有的 id 说出来；认不出的参数说出来；运行标识带日期', () => {
  assert.deepEqual(parseArgs([]), { dry: false, probe: false, economy: false, only: null, errors: [] });
  assert.deepEqual(parseArgs(['--dry-run', '--probe', '--only', 'b-card,a-card', '--only=c-card']), { dry: true, probe: true, economy: false, only: ['b-card', 'a-card', 'c-card'], errors: [] });
  assert.deepEqual(parseArgs(['--only']).errors.length, 1);
  assert.deepEqual(parseArgs(['--force']).errors, ['认不出的参数：--force']);
  const ids = CARDS.map(c => c.id);
  assert.deepEqual(planScope(ids, ['c-card', 'zz-gone'], null), { scope: 'all', expected: ['c-card', 'a-card', 'b-card'], shared: [], unknown: [] });
  assert.deepEqual(planScope(ids, ['c-card'], ['b-card', 'nope']), { scope: 'subset', expected: ['b-card'], shared: [], unknown: ['nope'] });
  // 共用的实体（积分计划、发卡行、存款产品）：每一轮只核对一次；全部范围时持有的卡连着的在前，指定的卡连着的一起核对，也能只指定共用的实体
  const ent = { all: ['program:pp', 'program:qq', 'issuer:ii', 'issuer:jj'], of: (/** @type {string} */ id) => ({ 'a-card': ['issuer:ii', 'program:pp'], 'b-card': ['issuer:ii', 'program:qq'], 'c-card': ['issuer:jj', 'program:qq'] })[id] || [] };
  assert.deepEqual(planScope(ids, ['c-card'], null, ent).shared, ['issuer:jj', 'program:qq', 'program:pp', 'issuer:ii'], '持有的卡连着的在前、不重复');
  assert.deepEqual(planScope(ids, [], ['a-card', 'b-card'], ent), { scope: 'subset', expected: ['a-card', 'b-card'], shared: ['issuer:ii', 'program:pp', 'program:qq'], unknown: [] });
  assert.deepEqual(planScope(ids, [], ['program:qq', 'issuer:zz'], ent), { scope: 'subset', expected: [], shared: ['program:qq'], unknown: ['issuer:zz'] });
  assert.equal(parseArgs(['--economy']).errors.length, 1);
  assert.equal(parseArgs(['--economy', '--only', 'a-card']).economy, true);
  assert.deepEqual(planScope(ids, [], ['a-card'], { ...ent, includeLinked: false }).shared, []);
  assert.deepEqual(planScope(ids, [], ['a-card', 'program:pp'], { ...ent, includeLinked: false }).shared, ['program:pp']);
  assert.equal(makeRunId(DAY, 4242, 'abc123'), RUN);
});

test('提示词：用真的模板生成最终文本，每一处占位符都换掉（结果文件路径出现几次换几次），没有剩下的；给的值缺了就有剩下的（执行器不开始）', () => {
  const template = fs.readFileSync(new URL('../tools/benefits-update.prompt.md', import.meta.url), 'utf8');
  const names = [...new Set([...template.matchAll(/__[A-Z][A-Z0-9_]*__/g)].map(m => m[0]))].sort();
  assert.deepEqual(names, ['__EXPECTED__', '__HELD__', '__RESULTS__', '__RUN__', '__SCOPE__', '__TODAY__'], '模板用的占位符（加了新的要在执行器里给值）');
  const vars = { RESULTS: '/tmp/billfold-checks-X.json', TODAY: DAY, RUN, SCOPE: '资料库全部的卡', EXPECTED: 'a-card、b-card', HELD: 'a-card' };
  const out = buildPrompt(template, vars);
  assert.deepEqual([out.left, out.unused], [[], []]);
  assert.ok(!/__[A-Z][A-Z0-9_]*__/.test(out.text), '最终文本里一个占位符都没有');
  const times = (/** @type {string} */ s) => out.text.split(s).length - 1;
  assert.equal(times('/tmp/billfold-checks-X.json'), (template.match(/__RESULTS__/g) || []).length, '结果路径每一处都换了（以前只换第一处）');
  assert.ok(times(RUN) >= 3 && out.text.includes('就这些，一项不多、一项不少') && out.text.includes('a-card、b-card'));
  assert.deepEqual(buildPrompt(template, { ...vars, RUN: undefined }).left, ['__RUN__'], '值是 undefined 的当没给：不写成「undefined」');
  const { RUN: _drop, ...noRun } = vars;
  assert.deepEqual(buildPrompt(template, noRun).left, ['__RUN__'], '少给一个：剩下它，不开始');
  assert.deepEqual(buildPrompt('a __X__ b __X__ __Y__', { X: '1' }), { text: 'a 1 b 1 __Y__', left: ['__Y__'], unused: [] });
  // 执行器真的用的那一份值（promptVars）：全部范围 / 部分范围都把模板换干净
  for (const plan of [{ scope: 'all', expected: ['a-card', 'b-card', 'c-card'] }, { scope: 'subset', expected: ['b-card'] }]) {
    const real = buildPrompt(template, promptVars({ plan, held: ['b-card', 'zz-other'], day: DAY, runId: RUN, results: '/tmp/r.json' }));
    assert.deepEqual([real.left, real.unused], [[], []], plan.scope);
    assert.ok(real.text.includes(plan.expected.join('、')) && real.text.includes(plan.scope === 'all' ? '资料库全部的卡、积分计划、发卡行、存款产品和商家' : '只核对指定的 1 张卡（部分范围）'));
    assert.ok(real.text.includes('用户持有的（先核对这些）：b-card'), '持有的只列这一轮范围里的');
  }
  assert.ok(buildPrompt(template, promptVars({ plan: { scope: 'subset', expected: ['a-card'] }, held: ['b-card'], day: DAY, runId: RUN, results: '/tmp/r.json' })).text.includes('（这一轮范围里没有）'));
  const withShared = buildPrompt(template, promptVars({ plan: { scope: 'subset', expected: ['a-card'], shared: ['issuer:ii', 'program:pp'] }, held: [], day: DAY, runId: RUN, results: '/tmp/r.json' })).text;
  assert.ok(withShared.includes('只核对指定的 1 张卡和 2 个共用的实体（部分范围）') && withShared.includes('共用的实体（每个只核对一次，结果写在 shared 里）：issuer:ii、program:pp'), '共用的实体也写进预期名单');
  assert.ok(template.includes('跑 apply、跑发布清单、提交都由执行器做'), '提示词说清楚这一轮 Claude 不提交');
  assert.ok(template.includes('用户持有哪些卡、几张不要写进任何文件'), '真实核对时 Claude 在公开的 CATALOG_LOG 里写了持有几张：提示词明确不写');
  assert.ok(template.includes('资料里写着、你看的页面上没提到的') && template.includes('不足以推翻它') && template.includes('不要删掉、不要改成「有消息说」'),
    '真实核对时 Claude 因为产品页没提，把 Apple 正式宣布的换发卡行写成了传闻：提示词要求去查公告、条款，查不到记成待确认');
  assert.deepEqual(buildPrompt('no placeholders', { X: '1' }).unused, ['X']);
});

test('联网：获准访问（允许列表：注释、空行、大小写、逗号后面的字不管，放行子域名）≠ 实际可读；没有允许列表 → 不知道', () => {
  const list = '# 允许的域名\nexample.org\n\nCHASE.com\nfoo.test,comment\n';
  assert.deepEqual(allowedDomains(list), ['example.org', 'chase.com', 'foo.test']);
  assert.equal(allowed('https://creditcards.chase.com/a', allowedDomains(list)), true);
  assert.equal(allowed('https://notchase.com/', allowedDomains(list)), false, '只放行子域名，不是结尾一样就行');
  assert.equal(allowed('not a url', allowedDomains(list)), false);
  const urls = ['https://www.americanexpress.com/x', 'https://creditcards.chase.com/y'];
  assert.deepEqual(networkCheck(urls, '# nothing\ngithub.io\n'), { known: true, ok: false, open: [], blocked: urls });
  assert.deepEqual(networkCheck(urls, list).open, ['https://creditcards.chase.com/y']);
  assert.deepEqual(networkCheck(urls, null), { known: false, ok: true, open: [], blocked: [] });
});

test('本机网络设置（仓库外的私人文件）：允许列表文件的路径（~/ 和相对路径）、不用列也放行的域名；没有 / 读不出 / 形状不对 → 不知道', () => {
  const dir = tmp(), home = path.join(dir, 'home'), root = path.join(dir, 'repo');
  fs.mkdirSync(home); fs.mkdirSync(root);
  fs.writeFileSync(path.join(home, 'a.csv'), 'chase.com\n');
  fs.writeFileSync(path.join(root, 'b.csv'), '# 仓库这边的\ncitibank.example\n');
  const file = path.join(dir, 'net.json');
  fs.writeFileSync(file, JSON.stringify({ allowlists: ['~/a.csv', 'b.csv', 'missing.csv', 3], alwaysAllowed: ['Discover.com'] }));
  const cfg = readNetworkConfig(file, root, home);
  assert.deepEqual(cfg, { allowlists: [path.join(home, 'a.csv'), path.join(root, 'b.csv'), path.join(root, 'missing.csv')], alwaysAllowed: ['discover.com'] });
  const net = networkCheck(['https://creditcards.chase.com/x', 'https://www.discover.com/y', 'https://www.americanexpress.com/z'], allowTextOf(cfg));
  assert.deepEqual([net.known, net.open.length, net.blocked], [true, 2, ['https://www.americanexpress.com/z']], '列表里的、不用列也放行的都算获准；不存在的列表文件跳过');
  assert.equal(readNetworkConfig(path.join(dir, 'nope.json'), root, home), null, '没有设置文件：不知道');
  fs.writeFileSync(file, 'not json');
  assert.equal(readNetworkConfig(file, root, home), null);
  fs.writeFileSync(file, '[]');
  assert.equal(readNetworkConfig(file, root, home), null, '不是对象');
  assert.equal(allowTextOf({ allowlists: [path.join(root, 'missing.csv')], alwaysAllowed: [] }), null, '一个列表都没有：不知道，不当成「全被拦」');
  assert.equal(allowTextOf(null), null);
});

test('获准访问和实际可读分开：dry-run 不打开网页时只说获准没有；探测没跑成说不知道（允许列表里一个都没有的才记成被拦）；实际打开的从获准的里挑', () => {
  assert.match(dryReason({ known: true, open: [] }), /允许列表里没有.*网页没有实际打开/);
  assert.match(dryReason({ known: true, open: ['https://a.example/'] }), /网页没有实际打开/);
  for (const n of [{ known: true, open: [] }, { known: true, open: ['x'] }, { known: false, open: [] }]) assert.doesNotMatch(dryReason(n), /能打开|读到|可读/);
  assert.deepEqual(probeFailed({ known: true, open: [] }, { code: 71, timedOut: false }).status, 'blocked');
  assert.match(probeFailed({ known: true, open: [] }, { code: 71, timedOut: false }).reason, /允许列表里没有.*联网探测没有结果（Claude 退出码 71）/);
  assert.deepEqual([probeFailed({ known: true, open: ['x'] }, { code: 1, timedOut: false }).status, probeFailed({ known: false, open: [] }, { code: 0, timedOut: true }).status], ['failed', 'timeout']);
  const nested = probeFailed({ known: true, open: ['x'] }, { code: 71, timedOut: false, err: 'sandbox-exec: sandbox_apply: Operation not permitted\n' });
  assert.deepEqual(nested.status, 'failed');
  assert.match(nested.reason, /Claude 退出码 71：Claude 没起来.*Claude Code 正在升级.*过一会儿再跑/, '真机上在 Claude Code 的会话里跑、它正好在升级：说清楚为什么、怎么办，不是「网页读不了」');
  assert.doesNotMatch(probeFailed({ known: true, open: ['x'] }, { code: 1, timedOut: false, err: 'other' }).reason, /终端/);
  const urls = ['https://a.example.com/1', 'https://a.example.com/2', 'https://b.example.com/', 'https://c.example.com/'];
  // 任务要用的每个网站都打开一个（获准的在前，没获准的也试：装定时任务前要知道每个网站读不读得到）
  assert.deepEqual(probeSample({ known: true, open: [urls[2]] }, urls), [urls[2], urls[0], urls[3]]);
  assert.deepEqual(probeSample({ known: true, open: [] }, urls), [urls[0], urls[2], urls[3]], '一个都没获准：照样每个网站一个');
  assert.deepEqual(probeSample({ known: false, open: [] }, urls, 2), [urls[0], urls[2]], '最多 max 个');
  assert.equal(hostOf('https://www.Example.com/x'), 'example.com');
  // 这一轮要用的出处：每张卡、每个共用实体写着的出处，加上换发卡行的公告
  const cat = { cards: [{ id: 'a-card', sources: ['https://a.example.com/1', 'https://a.example.com/2'], transitions: [{ src: ['https://news.example.com/'] }] }, { id: 'b-card', sources: [] }],
    programs: { pp: { sources: ['https://p.example.com/'] } }, issuers: { ii: {} }, deposits: [{ id: 'dd', sources: ['https://d.example.com/'] }] };
  assert.deepEqual(neededUrls(cat, { expected: ['a-card', 'b-card'], shared: ['program:pp', 'issuer:ii', 'deposit:dd'] }),
    ['https://a.example.com/1', 'https://a.example.com/2', 'https://news.example.com/', 'https://p.example.com/', 'https://d.example.com/']);
  assert.equal(allowed('https://www.discover.com/x', []), false, '没有列出来的不放行（不用列也放行的域名写在本机网络设置里）');
});

test('给正式核对的 Claude 的权限：没有 git commit、apply、随便的 node（只是不鼓励：Write 加 node --test 照样能跑任意代码，真正的保证是执行器事后查 HEAD 和改了哪些文件）', () => {
  const tools = CHECK_TOOLS.split(',');
  assert.ok(!tools.some(t => /git commit|git add|Bash\(node:\*\)/.test(t)), CHECK_TOOLS);
  assert.ok(tools.includes('Bash(node tools/catalog-checks.mjs status:*)') && tools.includes('WebFetch'));
  assert.ok(!tools.some(t => t.includes('catalog-checks.mjs apply')), 'apply 由执行器做');
});

test('实际可读的探测：提示词列出要打开的网址、带运行标识；回答只认最后一行、运行标识对得上、要探测的网址，没回答的算打不开；读不出 → null（不知道）', () => {
  const urls = ['https://a.example.com/x', 'https://b.example.com/y'];
  const pp = probePrompt(urls, RUN);
  assert.ok(urls.every(u => pp.includes('- ' + u)) && pp.includes(RUN) && pp.includes('WebFetch') && pp.includes('BILLFOLD_PROBE'));
  const line = (/** @type {any} */ j) => 'BILLFOLD_PROBE ' + JSON.stringify(j);
  const good = ['我打开了两个网页。', line({ run: RUN, results: [{ url: urls[0], ok: true, note: '200' }, { url: urls[1], ok: false, note: 'blocked' }, { url: 'https://evil.example/', ok: true }] })].join('\n');
  assert.deepEqual(parseProbe(good, urls, RUN), { results: [{ url: urls[0], ok: true, note: '200' }, { url: urls[1], ok: false, note: 'blocked' }], readable: 1 });
  assert.deepEqual(parseProbe(line({ run: RUN, results: [{ url: urls[1], ok: true }] }), urls, RUN), { results: [{ url: urls[0], ok: false, note: '没有回答' }, { url: urls[1], ok: true, note: '' }], readable: 1 });
  assert.equal(parseProbe(line({ run: 'other-run', results: [{ url: urls[0], ok: true }] }), urls, RUN), null, '别的一次的回答');
  assert.equal(parseProbe('BILLFOLD_PROBE {not json', urls, RUN), null);
  assert.equal(parseProbe('没有那一行', urls, RUN), null);
  assert.equal(parseProbe(line({ run: RUN, results: [{ url: urls[0], ok: 'yes' }] }), urls, RUN).readable, 0, 'ok 要是 true 才算读到');
});

test('用户持有的产品：只拿没删除的卡连着的资料库 id（在用的在前、关掉的在后、去重）；最新的 billfold*.json；一个日期、尾号、笔记都不拿', () => {
  const file = { app: 'billfold', state: { data: { cards: {
    a: { product: 'x-gold', status: 'active', openDate: '2020-01-01', ending: '1234', notes: '编的笔记' },
    b: { product: 'x-old', status: 'closed' },
    c: { product: 'x-gold', status: 'spending' },
    d: { product: '', status: 'active' },
    e: { product: 'x-gone', status: 'active', deleted: true },
  } } } };
  const held = heldProducts(file);
  assert.deepEqual(held, ['x-gold', 'x-old']);
  assert.ok(!JSON.stringify(held).includes('1234') && !JSON.stringify(held).includes('2020'));
  assert.deepEqual(heldProducts(file.state), held, '直接是 state 也认');
  assert.deepEqual(heldProducts(null), []);
  const dir = tmp();
  assert.equal(newestBackup(dir), null);
  fs.writeFileSync(path.join(dir, 'billfold-old.json'), '{}');
  fs.writeFileSync(path.join(dir, 'other.json'), '{}');
  const later = path.join(dir, 'billfold-new.json');
  fs.writeFileSync(later, '{}');
  fs.utimesSync(later, new Date(), new Date(Date.now() + 60_000));
  assert.equal(newestBackup(dir), later);
  assert.equal(newestBackup(path.join(dir, 'nope')), null);
});

test('结果和预期名单对：日期、运行标识不对、重复、范围以外的 → 不能用（不写进去）；漏掉的单独列出（能用的照写，但不完整）；完整的什么问题都没有', () => {
  const o = { day: DAY, runId: RUN, expected: ['a-card', 'b-card'], cards: CARDS };
  const row = (/** @type {string} */ id, result = 'ok') => ({ id, result, open: result === 'ok' ? [] : [{ what: 'page', why: 'blocked' }] });
  assert.deepEqual(checkResults({ date: DAY, run: RUN, cards: [row('a-card'), row('b-card', 'failed')] }, o), { problems: [], missing: [], extra: [], dupes: [] });
  const lacking = checkResults({ date: DAY, run: RUN, cards: [row('b-card')] }, o);
  assert.deepEqual([lacking.problems, lacking.missing], [[], ['a-card']], '漏了一张：结果能用，但不完整');
  assert.match(checkResults({ date: '2026-11-01', run: RUN, cards: [row('a-card'), row('b-card')] }, o).problems.join(), /date 是「2026-11-01」/);
  assert.match(checkResults({ date: DAY, run: 'old-run', cards: [row('a-card'), row('b-card')] }, o).problems.join(), /run 是「old-run」/);
  assert.match(checkResults({ date: DAY, cards: [row('a-card'), row('b-card')] }, o).problems.join(), /run 是「undefined」/, '没写运行标识');
  const dup = checkResults({ date: DAY, run: RUN, cards: [row('a-card'), row('a-card'), row('b-card')] }, o);
  assert.deepEqual(dup.dupes, ['a-card']);
  assert.ok(dup.problems.some(p => p.includes('重复')));
  const extra = checkResults({ date: DAY, run: RUN, cards: [row('a-card'), row('b-card'), row('c-card')] }, o);
  assert.deepEqual(extra.extra, ['c-card']);
  assert.ok(extra.problems.some(p => p.includes('范围以外')));
  assert.deepEqual(checkResults([], o).problems, ['结果不是一个对象']);
  // 共用的实体：和卡一样查漏掉的、范围以外的、重复的
  const os = { ...o, shared: ['program:pp', 'issuer:ii'], entities: { 'program:pp': {}, 'program:qq': {}, 'issuer:ii': { rules: 2 } } };
  const srow = (/** @type {string} */ id) => ({ id, result: 'ok', open: [] });
  assert.deepEqual(checkResults({ date: DAY, run: RUN, cards: [row('a-card'), row('b-card')], shared: [srow('program:pp'), srow('issuer:ii')] }, os), { problems: [], missing: [], extra: [], dupes: [] });
  assert.deepEqual(checkResults({ date: DAY, run: RUN, cards: [row('a-card'), row('b-card')], shared: [srow('program:pp')] }, os).missing, ['issuer:ii'], '漏了共用的实体也是不完整');
  assert.deepEqual(checkResults({ date: DAY, run: RUN, cards: [row('a-card'), row('b-card')] }, os).missing, ['program:pp', 'issuer:ii'], '没写 shared');
  const sx = checkResults({ date: DAY, run: RUN, cards: [row('a-card'), row('b-card')], shared: [srow('program:pp'), srow('issuer:ii'), srow('program:qq')] }, os);
  assert.deepEqual(sx.extra, ['program:qq']);
});

test('判定：被拦、超时、Claude 出错、没写结果、结果对不上、改了不该改的、测试没过都是没成功；漏了卡 → incomplete（不算成功，退出码 8）；完整的按小结 → 成功 / 部分 / 失败', () => {
  const ok = { claudeExit: 0, results: true, problems: [], missing: [], outside: [], testsOk: true, summary: { ok: 3, partial: 0, failed: 0 } };
  assert.deepEqual(decide({ blocked: '网络被拦' }), { status: 'blocked', reason: '网络被拦', exit: 4 });
  assert.deepEqual([decide({ timedOut: true }).status, decide({ timedOut: true }).exit], ['timeout', 7]);
  assert.deepEqual([decide({ ...ok, claudeExit: 1 }).status, decide({ ...ok, claudeExit: 1 }).exit], ['failed', 4]);
  assert.equal(decide({ ...ok, results: false }).reason, '没有写核对结果');
  assert.match(decide({ ...ok, problems: ['run 不对'] }).reason, /结果对不上，没有写进去：run 不对/);
  assert.match(decide({ ...ok, outside: ['src/core/earn.js'] }).reason, /不该改的文件.*src\/core\/earn\.js/);
  assert.equal(decide({ ...ok, testsOk: false }).status, 'failed');
  const inc = decide({ ...ok, missing: ['a-card', 'b-card'] });
  assert.deepEqual([inc.status, inc.exit], ['incomplete', 8], '漏卡：结果里有的都成功也不算成功');
  assert.match(inc.reason, /漏了 2 项没核对：a-card、b-card/);
  assert.deepEqual([decide(ok).status, decide(ok).exit], ['success', 0]);
  assert.deepEqual([decide({ ...ok, summary: { ok: 1, partial: 1, failed: 1 } }).status, decide({ ...ok, summary: { ok: 1, partial: 1, failed: 1 } }).exit], ['partial', 3]);
  assert.deepEqual([decide({ ...ok, summary: { ok: 0, partial: 0, failed: 3 } }).status, decide({ ...ok, summary: { ok: 0, partial: 0, failed: 3 } }).exit], ['failed', 4]);
  assert.equal(statusLine(new Date('2026-12-04T09:23:00Z'), decide({ blocked: '网络被拦' })), '2026-12-04T09:23:00.000Z status=blocked exit=4 网络被拦');
  assert.match(statusLine(new Date('2026-12-04T09:23:00Z'), decide(ok), { scope: 'all', run: RUN, commit: 'abc1234' }), / scope=all run=20261204-4242-abc123 commit=abc1234$/);
  assert.match(statusLine(new Date('2026-12-04T09:23:00Z'), decide(ok), { agentCalls: 1, usage: { reported: 1, total: 22046, input: null }, run: RUN }), / calls=1 tokens=22046 run=/, '每一批的用量留在日志里');
  assert.match(statusLine(new Date('2026-12-04T09:23:00Z'), decide(ok), { agentCalls: 2, usage: { reported: 2, total: 150, input: 120, cachedInput: 60, output: 30 } }), / calls=2 tokens=150 in=120 cached=60 out=30$/);
  assert.match(statusLine(new Date('2026-12-04T09:23:00Z'), decide(ok), { agentCalls: 1, usage: { reported: 0, total: 0 } }), / calls=1$/, 'CLI 没报告用量：不写 tokens=0');
  assert.equal(commitMessage({ summary: '  Gold 的餐饮额度\n改了 ' }, DAY, RUN, { ok: 2, partial: 1, failed: 0 }), `资料核对 ${DAY}：Gold 的餐饮额度 改了；成功 2、部分 1、没成功 0（运行 ${RUN}）`);
  assert.equal(commitMessage({}, DAY, RUN, { ok: 0, partial: 0, failed: 3 }), `资料核对 ${DAY}：成功 0、部分 0、没成功 3（运行 ${RUN}）`);
  assert.equal(commitMessage({}, DAY, RUN, { ok: 3, partial: 0, failed: 0 }, { scope: 'all', expected: 67, missing: Array(64).fill('x') }), `资料核对 ${DAY}：成功 3、部分 0、没成功 0（不完整：漏了 64 项）（运行 ${RUN}）`, '漏卡的提交信息写明不完整');
  assert.equal(commitMessage({}, DAY, RUN, { ok: 1, partial: 0, failed: 1 }, { scope: 'subset', expected: 2, missing: [] }), `资料核对 ${DAY}：成功 1、部分 0、没成功 1（部分范围：只核对指定的 2 张卡）（运行 ${RUN}）`);
  assert.equal(commitMessage({}, DAY, RUN, { ok: 3, partial: 0, failed: 0 }, { scope: 'subset', expected: 1, shared: 2, missing: [] }), `资料核对 ${DAY}：成功 3、部分 0、没成功 0（部分范围：只核对指定的 1 张卡和 2 个共用的实体）（运行 ${RUN}）`);
  assert.match(decide({ claudeExit: 0, results: true, committed: 'abc1234' }).reason, /有了新的提交（abc1234，不该提交）/);
});

test('资料版本日期跟着核对成功的那天走（试跑发现的：没改资料、只核对成功的一轮，核对日期晚于资料版本，测试不过、提交不了）；没成功的、已经不早的不动', () => {
  const src = "// x\nexport const CATALOG_VERSION = '2026-12-03';\nexport const OTHER = 1;\n";
  assert.equal(bumpCatalogVersion(src, DAY, { ok: 1 }), "// x\nexport const CATALOG_VERSION = '2026-12-04';\nexport const OTHER = 1;\n");
  assert.equal(bumpCatalogVersion(src, DAY, { ok: 0 }), src, '一张也没成功：资料没被证实，不推');
  assert.equal(bumpCatalogVersion(src, '2026-12-01', { ok: 3 }), src, '已经不早于这一天');
  const real = fs.readFileSync(new URL('../src/data/catalog.js', import.meta.url), 'utf8');
  assert.match(bumpCatalogVersion(real, '2999-01-01', { ok: 1 }), /export const CATALOG_VERSION = '2999-01-01';/, '真的 catalog.js 的写法认得出');
});

test('安装：没跑过、最近一次被拦 / 没成功 / 超时 / 漏卡、只核对了部分范围、没有运行标识、太久以前、要用的出处网站没一个个打开过或者打不开的不装（说为什么）；完整的全部范围跑通过才装；plist 换上仓库的路径；launchctl print 看得到才算装上', () => {
  const now = new Date('2026-12-04T10:00:00Z');
  const full = { at: '2026-12-04T09:00:00Z', status: 'partial', scope: 'all', complete: true, missing: [], run: RUN, hosts: ['a.example.com', 'b.example.com'], blockedHosts: [], readHosts: ['a.example.com', 'b.example.com'], unreadHosts: [] };
  assert.equal(canInstall(null, now).ok, false);
  assert.match(canInstall({ ...full, status: 'blocked', reason: '网络被拦' }, now).why, /blocked（网络被拦）/);
  assert.equal(canInstall({ ...full, status: 'timeout' }, now).ok, false);
  assert.equal(canInstall({ ...full, status: 'incomplete' }, now).ok, false, '漏卡的不算跑通');
  assert.equal(canInstall({ ...full, status: 'dry-run' }, now).ok, false, '只检查没核对的不算');
  assert.match(canInstall({ ...full, status: 'success', scope: 'subset' }, now).why, /部分范围/, '--only 跑成功了也不算');
  assert.match(canInstall({ ...full, complete: false }, now).why, /不完整/);
  assert.match(canInstall({ ...full, missing: ['a-card'] }, now).why, /不完整/);
  assert.match(canInstall({ ...full, run: undefined }, now).why, /运行标识/);
  assert.match(canInstall({ ...full, testsSkipped: true }, now).why, /试跑/, '没跑整套测试的那一次不算');
  assert.equal(canInstall({ ...full, at: '2026-10-01T09:00:00Z' }, now).ok, false, '超过 40 天');
  // 任务要用的出处网站：要一个个用正式任务的渠道打开过、都读得到；现在也都要在允许列表里
  const { hosts: _h, unreadHosts: _u, ...old } = full;
  assert.match(canInstall(old, now).why, /没有把任务要用的出处网站一个个打开过/, '旧版执行器的记录（只打开一两个）');
  assert.match(canInstall({ ...full, unreadHosts: ['b.example.com'], readHosts: ['a.example.com'] }, now).why, /打不开：b\.example\.com/, '只读到一部分：每周跑出来也是打不开');
  assert.match(canInstall({ ...full, blockedHosts: ['b.example.com'] }, now).why, /不在允许列表里：b\.example\.com/);
  assert.match(canInstall(full, now, { blockedNow: ['c.example.com'] }).why, /资料库现在要用的出处网站有的不在允许列表里：c\.example\.com/, '装的时候再对一次');
  assert.deepEqual(canInstall(full, now), { ok: true, why: '' });
  assert.deepEqual(canInstall({ ...full, status: 'success' }, now), { ok: true, why: '' });
  const tpl = fs.readFileSync(new URL('../tools/com.billfold.benefits.plist', import.meta.url), 'utf8');
  const out = plistFor(tpl, '/home/tester/Repos/billfold');
  assert.ok(!out.includes('__REPO__') && out.includes('<string>/home/tester/Repos/billfold/tools/benefits-update.sh</string>'));
  assert.ok(out.includes(`<string>${LABEL}</string>`));
  assert.throws(() => plistFor(tpl, '/tmp/a&b'));
  assert.deepEqual(parsePrint(113, 'Could not find service'), { loaded: false, state: '', program: '', runs: null, lastExit: null, errPath: '' });
  assert.deepEqual(parsePrint(0, `gui/501/${LABEL} = {\n\tactive count = 0\n\tpath = /x.plist\n\tstate = not running\n\tprogram = /bin/zsh\n}`), { loaded: true, state: 'not running', program: '/bin/zsh', runs: null, lastExit: null, errPath: '' });
});

test('安装没成（真机上在 Claude Code 的沙盒里 launchctl bootstrap 退出码 5）：刚写的 plist 删掉，不然下次登录 launchd 自己加载它；装上了 plist 留着；不能装的不写 plist', () => {
  const dir = tmp();
  const plist = path.join(dir, 'LaunchAgents', LABEL + '.plist');
  const tpl = fs.readFileSync(new URL('../tools/com.billfold.benefits.plist', import.meta.url), 'utf8');
  const now = new Date('2026-12-04T10:00:00Z');
  const last = { at: '2026-12-04T09:00:00Z', status: 'partial', scope: 'all', complete: true, missing: [], run: RUN, hosts: ['a.example.com'], blockedHosts: [], unreadHosts: [] };
  const calls = [];
  /** @param {{ bootstrap: number, print: number }} codes */
  const fake = codes => (/** @type {string[]} */ ...args) => {
    calls.push(args[0]);
    if (args[0] === 'bootstrap') return { status: codes.bootstrap, stderr: codes.bootstrap ? 'Bootstrap failed: 5: Input/output error' : '' };
    if (args[0] === 'print') return { status: codes.print, stdout: codes.print ? '' : `${args[1]} = {\n\tstate = not running\n}` };
    return { status: 0 };
  };
  const o = { last, now, template: tpl, root: '/home/tester/Repos/billfold', plist, domain: 'gui/501' };
  const bad = install({ ...o, launchctl: fake({ bootstrap: 5, print: 113 }) });
  assert.equal(bad.code, 1);
  assert.match(bad.msg, /退出码 5.*plist 已经删掉.*「终端」/s);
  assert.equal(fs.existsSync(plist), false, '没装成：不留 plist');
  assert.deepEqual(calls, ['bootout', 'bootstrap', 'print']);
  const half = install({ ...o, launchctl: fake({ bootstrap: 0, print: 113 }) });
  assert.deepEqual([half.code, fs.existsSync(plist)], [1, false], 'bootstrap 说成了但 print 看不到：也算没装成');
  const ok = install({ ...o, launchctl: fake({ bootstrap: 0, print: 0 }) });
  assert.deepEqual([ok.code, fs.existsSync(plist)], [0, true]);
  assert.match(ok.msg, /state = not running/);
  fs.rmSync(plist);
  calls.length = 0;
  const no = install({ ...o, last: { ...last, scope: 'subset' }, launchctl: fake({ bootstrap: 0, print: 0 }) });
  assert.deepEqual([no.code, fs.existsSync(plist), calls], [1, false, []], '不能装：不写 plist、不碰 launchd');
});

test('超时：到了时限整个进程组一起停（它开的子进程也停），不等那些子进程自己结束；没超时的照样拿到退出码和输出', async () => {
  const dir = tmp();
  const log = fs.createWriteStream(path.join(dir, 'log'));
  const t0 = Date.now();
  const slow = await runChild('/bin/sh', ['-c', 'sleep 30; echo done'], 300, log);
  assert.equal(slow.timedOut, true);
  assert.ok(Date.now() - t0 < 10_000, `停下来用了 ${Date.now() - t0}ms`);
  const fast = await runChild('/bin/sh', ['-c', 'echo BILLFOLD_PROBE hi; echo sandbox_apply failed >&2; exit 3'], 5000, log);
  assert.deepEqual([fast.code, fast.timedOut, fast.out.trim(), fast.err.trim()], [3, false, 'BILLFOLD_PROBE hi', 'sandbox_apply failed'], 'stderr 另外留着（不混进回答）');
  log.end();
});

test('每周核对的范围（提示词、docs/CATALOG.md、README 都写着）：只核对已有的卡继续用的政策；开卡 / 开户奖励不核对、不写；新客页面要查适用于谁；论坛只当线索；定时任务每周一', () => {
  const read = (p) => fs.readFileSync(new URL(p, import.meta.url), 'utf8');
  const prompt = read('../tools/benefits-update.prompt.md'), doc = read('../docs/CATALOG.md'), readme = read('../README.md');
  for (const [name, s] of [['提示词', prompt], ['CATALOG.md', doc]]) {
    for (const k of ['会影响已有的卡继续用下去的政策', '转点伙伴', '适用于哪些持卡人', '不一定适用于老持卡人', '保留原来的资料', 'uscardforum.com']) assert.ok(s.includes(k), `${name}：${k}`);
    assert.ok(/不要核对、不要写开卡 \/ 开户奖励|不核对、也不能改的：开卡 \/ 开户奖励/.test(s), `${name}：开卡 / 开户奖励不在核对范围里`);
    assert.ok(!s.includes('限时的开卡奖励'), `${name}：不再说「核对限时的开卡奖励」`);
    // 两个方向的核对清单：没对照完不能写成功
    for (const k of ['src/data/coverage.js', '两个方向', 'untracked', 'missing', 'unconfirmed', 'coverage']) assert.ok(s.includes(k), `${name}：${k}`);
    // 共用的实体每一轮只核对一次；经验不能写成保证；搜索摘要不算核对
    for (const k of ['每一轮只核对一次', 'program:', 'issuer:', 'deposit:', 'shared', '不能写成银行保证', '搜索摘要']) assert.ok(s.includes(k), `${name}：${k}`);
  }
  assert.ok(readme.includes('**每周核对的范围**') && readme.includes('**不核对开卡 / 开户奖励**'));
  // 提示词的占位符照样只有那几个（执行器换完才开始）
  assert.deepEqual([...new Set(prompt.match(/__[A-Z]+__/g))].sort(), ['__EXPECTED__', '__HELD__', '__RESULTS__', '__RUN__', '__SCOPE__', '__TODAY__']);
  const plist = read('../tools/com.billfold.benefits.plist');
  assert.match(plist, /<key>Weekday<\/key>\s*<integer>1<\/integer>\s*<key>Hour<\/key>\s*<integer>9<\/integer>\s*<key>Minute<\/key>\s*<integer>23<\/integer>/, '每周一 9:23');
  assert.ok(!/<key>Day<\/key>/.test(plist), '不再是每月几号');
});

test('后台状态（status，不联网）：照 launchd 自己记的启动次数和退出码分清没装、尚未触发、启动失败、正在核对、本周已完成、本周没完成；不能光凭进度文件不存在就说没运行过', () => {
  // launchctl print 的样子（编的）：只认顶层的几行，嵌套的 state = active 不算；没退出过的退出码是 null
  const print = (runs, exit) => `gui/501/${LABEL} = {\n\tactive count = 0\n\tpath = /tmp/x.plist\n\tstate = not running\n\tprogram = /bin/zsh\n\tstderr path = /tmp/synthetic.log\n\truns = ${runs}\n\tlast exit code = ${exit}\n\tevent triggers = {\n\t\tstate = active\n\t}\n\tjob state = exited\n}`;
  assert.deepEqual(parsePrint(0, print(1, 127)), { loaded: true, state: 'not running', program: '/bin/zsh', runs: 1, lastExit: 127, errPath: '/tmp/synthetic.log' });
  assert.deepEqual([parsePrint(0, print(0, '(never exited)')).runs, parsePrint(0, print(0, '(never exited)')).lastExit], [0, null]);
  const week = '2026-12-07';
  const done = { version: 1, week, finished: true, status: 'partial', pending: [] };
  assert.equal(launchStatus({ loaded: false }).kind, 'not-installed');
  assert.equal(launchStatus({ loaded: true, runs: 0, lastExit: null }).kind, 'never', '装了、还没到时间');
  assert.deepEqual(launchStatus({ loaded: true, runs: 1, lastExit: 127 }), { kind: 'failed', exit: 127 }, '没有进度文件也知道是启动失败，不是没运行过');
  assert.equal(launchStatus({ loaded: true, runs: 1, lastExit: 127, weekly: done, week }).kind, 'failed', '以前手动跑出来的进度不算这次启动');
  assert.deepEqual(launchStatus({ loaded: true, runs: 2, lastExit: 0 }), { kind: 'failed', exit: 0, noProgress: true }, '退出码正常却没写进度');
  assert.equal(launchStatus({ loaded: true, state: 'running', runs: 3, lastExit: 127 }).kind, 'running');
  assert.equal(launchStatus({ loaded: true, runs: 3, lastExit: 3, lockAlive: true }).kind, 'running', '锁被活着的进程拿着');
  assert.equal(launchStatus({ loaded: true, runs: 3, lastExit: 3, weekly: done, week }).kind, 'done');
  assert.equal(launchStatus({ loaded: true, runs: 3, lastExit: 4, weekly: { ...done, finished: false, pending: ['x'] }, week }).kind, 'pending', '取不到持有范围、用量到了：运行过但没完成');
  assert.equal(launchStatus({ loaded: true, runs: 3, lastExit: 3, weekly: { ...done, week: '2026-11-23' }, week }).kind, 'pending', '上周做完的不算这周');
  // 失败原因只摘权限、找不到文件这几种，家目录写成 ~；「文稿」等受保护文件夹被拒绝时说是隐私保护
  const log = 'shell-init: error retrieving current directory: getcwd: cannot access parent directories: Operation not permitted\nsome normal output\n/bin/zsh: can\'t open input file: /home/tester/Documents/Repositories/billfold/tools/benefits-update.sh\n';
  const errs = launchErrors(log, '/home/tester');
  assert.deepEqual(errs, ['shell-init: error retrieving current directory: getcwd: cannot access parent directories: Operation not permitted', "/bin/zsh: can't open input file: ~/Documents/Repositories/billfold/tools/benefits-update.sh"]);
  assert.equal(privacyBlocked(errs), true);
  assert.equal(privacyBlocked(launchErrors('zsh: command not found: node\n', '/home/tester')), false);
});

test('后台排班的一批用精简的提示词：占位符全换掉（多了简报的路径），事实核验、隐私、适用条件、完整性的规矩一条不少；只读这一批的资料', () => {
  const template = fs.readFileSync(new URL('../tools/benefits-batch.prompt.md', import.meta.url), 'utf8');
  assert.deepEqual([...new Set(template.match(/__[A-Z]+__/g))].sort(), ['__BRIEF__', '__EXPECTED__', '__HELD__', '__RESULTS__', '__RUN__', '__SCOPE__', '__TODAY__']);
  const out = buildPrompt(template, { ...promptVars({ plan: { scope: 'subset', expected: ['a-card'], shared: ['program:pp'] }, held: ['a-card'], day: DAY, runId: RUN, results: '/tmp/r.json' }), BRIEF: '/tmp/brief.md' });
  assert.deepEqual([out.left, out.unused], [[], []]);
  assert.ok(out.text.includes('先读这一批的简报 `/tmp/brief.md`') && out.text.includes('就这些，一项不多、一项不少）：卡：a-card。'));
  for (const k of ['会影响已有的卡继续用下去的政策', '转点伙伴', '适用于哪些持卡人', '不一定适用于老持卡人', '保留原来的资料', 'uscardforum.com', '不要核对、不要写开卡 / 开户奖励',
    'src/data/coverage.js', '两个方向', 'untracked', 'missing', 'unconfirmed', 'coverage', '每一轮只核对一次', 'program:', 'issuer:', 'deposit:', 'shared', '不能写成银行保证', '搜索摘要',
    '用户持有哪些卡、几张不要写进任何文件', '不要提交', '不要跑 apply', '正好一条', '不编 from / until', 'formerly', '预期名单以外的共用实体', '台湾用语', 'tests/coverage.test.mjs', 'CATALOG_VERSION']) assert.ok(template.includes(k), k);
  // 节名都是 CATALOG.md 里真有的
  const doc = fs.readFileSync(new URL('../docs/CATALOG.md', import.meta.url), 'utf8');
  for (const sec of ['三种语言', '官方名称和换发卡行', '改资料的规矩', '定期核对（每周）']) assert.ok(doc.includes('## ' + sec) && template.includes(`「${sec}」`), sec);
  // 增量：不重写没变的说明，没确认的逐项处理；没变化不能代替这一轮的对照；403、登录页、空正文不算「没变化」；打不开的这一轮不再打开
  for (const k of ['不要重写整张卡的说明', '逐项处理', '不能**代替这一轮的对照', '403、404、登录页', '不能当作「没变化」', '本轮不要再打开', '不要读整个资料库']) assert.ok(template.includes(k), k);
});
