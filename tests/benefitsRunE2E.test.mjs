// 执行器整个跑一遍（tools/benefits-run.mjs 的 main()，不只是里面的小函数）：把这个仓库现在的文件复制到一个临时的 git 仓库，
// 用假的 Claude（一个 node 小脚本：探测时说网页都读到了，核对时按 FAKE_MODE 写结果）跑真的执行器，看输出、退出码、最近一次的记录、提交：
// dry-run 不打开网页时不说能打开几个；允许列表里一个都没有也照样实际探测；漏卡记成不完整、提交信息写明；运行标识不对不写进去；
// 核对时有人提交了就不算；对着改过以后的资料库查结果；同一天什么都没变不当成提交失败；提示词有没替换的占位符就不开始；
// 试跑（不跑整套测试）的那一次不能拿来装定时任务。不联网、不开真的 Claude、不碰 launchd、不动这个仓库。取不到 git 就跳过
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { lockPath } from '../tools/benefits-run.mjs';
import { CARDS, PROGRAMS, ISSUERS, DEPOSITS, MERCHANTS } from '../src/data/catalog.js';
import { neededUrls, sourcesOf } from '../tools/benefits-run.mjs';
import { entitiesOf } from '../tools/catalog-checks.mjs';
import { CHECKS } from '../src/data/checks.js';
import { COVERAGE as REAL_COVERAGE } from '../src/data/coverage.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const T = fs.mkdtempSync(path.join(os.tmpdir(), 'billfold-e2e-'));
const REPO = path.join(T, 'repo'), LOGS = path.join(T, 'logs'), FAKE = path.join(T, 'fake-claude.mjs');
const GIT_ENV = { GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@example.com', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@example.com' };
let ready = false;
// 资料库有几张卡、几个出处网址（不写死：以后加了卡测试照样对）
// 全部范围要用的出处网址：直接用执行器的 neededUrls 算（卡、共用实体、商家规则和比较依据的出处），不在测试里再抄一份公式——
// 资料以后多了一种出处，这里不会因为漏算而卡住后台核对
const N_CARDS = CARDS.length;
const CAT_ALL = { cards: CARDS, programs: PROGRAMS, issuers: ISSUERS, deposits: DEPOSITS, merchants: MERCHANTS };
const N_URLS = neededUrls(CAT_ALL, { expected: CARDS.map(c => c.id), shared: Object.keys(entitiesOf(CAT_ALL)) }).length;

// 假的 Claude：命令行和真的一样（-p 提示词 …），探测、核对各按提示词里的格式回答；FAKE_MODE 决定这一轮怎么「核对」
const FAKE_SRC = `#!/usr/bin/env node
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
const i = process.argv.indexOf('-p');
const prompt = i >= 0 ? process.argv[i + 1] : process.argv.at(-1);
if (process.env.FAKE_CALL_LOG) fs.appendFileSync(process.env.FAKE_CALL_LOG, prompt.includes('BILLFOLD_PROBE') ? 'probe\\n' : 'formal\\n');
// 精简的提示词（节省模式）：先读这一批的简报——简报要真的在那里
const brief = /先读这一批的简报 \`([^\`]+)\`/.exec(prompt);
if (brief && process.env.FAKE_CALL_LOG) fs.appendFileSync(process.env.FAKE_CALL_LOG, 'brief:' + (fs.existsSync(brief[1]) ? fs.readFileSync(brief[1], 'utf8').split('\\n').filter(l => l.startsWith('## ')).map(l => l.slice(3).split('：')[0]).join(',') : 'missing') + '\\n');
// 要看简报全文的测试：抄一份出来（执行器用完就删）
if (brief && process.env.FAKE_BRIEF_COPY && fs.existsSync(brief[1])) fs.copyFileSync(brief[1], process.env.FAKE_BRIEF_COPY);
// 本机 codex exec 平常的输出：最后报一句 tokens used 和合计
process.on('exit', () => { if (process.argv.includes('exec')) process.stderr.write('tokens used\\n12,345\\n'); });
if (prompt.includes('BILLFOLD_PROBE')) {
  const run = /"run":"([^"]+)"/.exec(prompt)[1];
  const urls = prompt.split('\\n').filter(l => l.startsWith('- https')).map(l => l.slice(2));
  console.log('BILLFOLD_PROBE ' + JSON.stringify({ run, results: urls.map(url => ({ url, ok: true, note: 'fake' })) }));
  process.exit(0);
}
const results = /的结果写进 \`([^\`]+)\`/.exec(prompt)[1];
const run = /运行标识是 ([^）]+)）/.exec(prompt)[1];
const today = /今天是 (\\d{4}-\\d{2}-\\d{2})/.exec(prompt)[1];
// 预期名单：「卡：a、b。共用的实体（…shared 里）：x、y。」（没有的写「（这一轮没有）」）
const line = /一项不多、一项不少）：([^\\n]+)/.exec(prompt)[1];
const list = s => (s.startsWith('（') ? [] : s.split('、'));
const ids = list(/卡：([^。]*)。/.exec(line)[1]);
const sharedIds = list(/shared 里）：([^。]*)。/.exec(line)[1]);
const mode = process.env.FAKE_MODE || 'complete';
if (process.env.FAKE_PROMPT_COPY) fs.writeFileSync(process.env.FAKE_PROMPT_COPY, prompt);
if (mode === 'drop-held-coverage') fs.writeFileSync('src/data/coverage.js', 'export const COVERAGE = {};\\n');
// 要改核对清单的测试：照给的文件整个重写（第一次建完整清单、补历史福利日期……）
if (process.env.FAKE_COVERAGE) fs.copyFileSync(process.env.FAKE_COVERAGE, 'src/data/coverage.js');
if (mode === 'quota') {
  process.stderr.write('trace'.repeat(26000));
  console.error("ERROR: You’ve hit your usage limit. Try again at 7:40 PM.");
  await new Promise(resolve => process.stderr.write('', resolve));
  process.exit(1);
}
let cards = ids.map((id, n) => (n % 2 ? { id, result: 'failed', open: [{ what: 'page', why: 'blocked' }] } : { id, result: 'ok', open: [] }));
const shared = sharedIds.map(id => ({ id, result: 'failed', open: [{ what: 'page', why: 'blocked' }] }));
if (mode === 'missing' || mode === 'apple-missing') cards = cards.slice(1);
if (mode === 'newbenefit') {
  const f = 'src/data/cards-amex.js';
  const s = fs.readFileSync(f, 'utf8');
  const at = s.indexOf('benefits: [', s.indexOf("id: 'amex-green'"));
  fs.writeFileSync(f, s.slice(0, at + 11) + "\\n      { key: 'zzfake', name: 'Fake credit', value: 1, period: 'year' }," + s.slice(at + 11));
  cards = cards.map(c => (c.id === 'amex-green' ? { id: c.id, result: 'partial', open: [{ what: 'benefit:zzfake', why: 'unclear' }] } : c));
}
if (mode === 'newgoal') {
  const f = 'src/data/cards-amex.js';
  let s = fs.readFileSync(f, 'utf8');
  const start = s.indexOf("id: 'amex-green'");
  const end = s.indexOf("id: '", start + 5);
  const existing = s.indexOf('goals: [', start);
  const goal = "{ key: 'zzfakeGoal', name: L('Synthetic goal', '示例目标', '示例目標'), kind: 'status', period: 'year', steps: [1234], rewards: [L('Synthetic tier', '示例会籍', '示例會籍')], src: ['https://example.com/fake-goal'] },";
  if (existing >= 0 && (end < 0 || existing < end)) s = s.slice(0, existing + 8) + goal + s.slice(existing + 8);
  else { const at = s.indexOf('benefits: [', start); s = s.slice(0, at) + 'goals: [' + goal + '], ' + s.slice(at); }
  fs.writeFileSync(f, s);
  cards = cards.map(c => c.id === 'amex-green' ? { id: c.id, result: 'partial', open: [{ what: 'goal:zzfakeGoal', why: 'unclear' }] } : c);
}
const fetched = mode === 'fetched' ? [{ url: 'https://www.americanexpress.com/fake-terms', ok: false, why: '403' }, { url: 'https://www.americanexpress.com/fake-card', ok: true }]
  : mode === 'apple-src' || mode === 'apple-missing' ? [{ url: process.env.FAKE_READ_URL, ok: true }] : undefined;
fs.writeFileSync(results, JSON.stringify({ date: today, run: mode === 'wrongrun' ? 'stale-run' : run, summary: '假的核对', cards, shared, ...(fetched ? { fetched } : {}) }));
if (mode !== 'nochange') {
  const log = 'docs/CATALOG_LOG.md';
  fs.writeFileSync(log, fs.readFileSync(log, 'utf8').replace('# 福利资料核对记录\\n', '# 福利资料核对记录\\n\\n## 试跑 ' + run + '\\n'));
}
if (mode === 'commit') execFileSync('git', ['commit', '-qam', '假的 Claude 自己提交了']);
`;

before(() => {
  let files;
  try { files = execFileSync('git', ['ls-files', '-co', '--exclude-standard', '-z'], { cwd: ROOT, encoding: 'utf8' }).split('\0').filter(Boolean); } catch (e) { return; }
  for (const f of files) {
    const to = path.join(REPO, f);
    fs.mkdirSync(path.dirname(to), { recursive: true });
    fs.copyFileSync(path.join(ROOT, f), to);
  }
  fs.writeFileSync(FAKE, FAKE_SRC, { mode: 0o755 });
  fs.writeFileSync(path.join(T, 'allow.csv'), '# e2e\nchase.com\namericanexpress.com\nciti.com\nusbank.com\nbankofamerica.com\n');
  fs.writeFileSync(path.join(T, 'none.csv'), '# 一个都没有\nexample.org\n');
  // 本机网络设置（真的放在仓库外的私人目录里）：允许列表文件，加上沙盒不用列也放行的域名
  const net = (/** @type {string} */ name, /** @type {any} */ cfg) => fs.writeFileSync(path.join(T, name), JSON.stringify(cfg));
  net('net.json', { allowlists: [path.join(T, 'allow.csv')] });
  net('net-none.json', { allowlists: [path.join(T, 'none.csv')] });
  net('net-always.json', { allowlists: [path.join(T, 'none.csv')], alwaysAllowed: ['discover.com'] });
  const g = (/** @type {string[]} */ ...a) => execFileSync('git', a, { cwd: REPO, env: { ...process.env, ...GIT_ENV }, stdio: 'ignore' });
  g('init', '-q', '-b', 'main');
  g('add', '-A');
  g('commit', '-qm', 'base');
  ready = true;
});
after(() => fs.rmSync(T, { recursive: true, force: true }));

/** 跑一次执行器 @param {string[]} args @param {Record<string, string>} [env] */
function runner(args, env = {}) {
  const r = spawnSync(process.execPath, ['tools/benefits-run.mjs', ...args], {
    cwd: REPO, encoding: 'utf8',
    // TMPDIR 也放进临时目录：锁、结果文件都在里面（不和正在跑的真核对抢锁，跑完一起删掉）
    env: { ...process.env, ...GIT_ENV, TMPDIR: T, BILLFOLD_ENGINE: 'claude', CLAUDE_BIN: FAKE, BILLFOLD_NETWORK: path.join(T, 'net.json'), BILLFOLD_LOG_DIR: LOGS, BILLFOLD_DATA: path.join(T, 'nodata'), BILLFOLD_SKIP_TESTS: '1', ...env },
  });
  const last = fs.existsSync(path.join(LOGS, 'billfold-benefits-last.json')) ? JSON.parse(fs.readFileSync(path.join(LOGS, 'billfold-benefits-last.json'), 'utf8')) : null;
  return { code: r.status, out: r.stdout + r.stderr, last };
}
const git = (/** @type {string[]} */ ...a) => execFileSync('git', a, { cwd: REPO, encoding: 'utf8' }).trim();
// 每个测试开始前把临时仓库还原（上一个测试失败留下的改动不连累后面的）
const clean = () => { execFileSync('git', ['reset', '-q', '--hard'], { cwd: REPO }); execFileSync('git', ['clean', '-fdq'], { cwd: REPO }); };
const ONLY3 = ['--only', 'chase-aeroplan,amex-green,citi-custom-cash'];

test('dry-run：不加 --probe 不打开网页，也不说能打开几个；加了 --probe 用正式任务的渠道实际打开（允许列表里一个都没有也照样试）；都不算一次核对', t => {
  if (!ready) { t.skip('取不到 git'); return; }
  clean();
  const a = runner(['--dry-run']);
  assert.equal(a.code, 0);
  assert.match(a.out, new RegExp(`获准访问：\\d+ / ${N_URLS} 个出处网站的域名在本机的网络允许列表里（只是准去，还没实际打开）`));
  assert.match(a.out, /网页没有实际打开/);
  assert.doesNotMatch(a.out, /实际可读|读到 \d|读到了/, '没打开就不说读得到几个');
  const none = runner(['--dry-run', '--only', 'chase-aeroplan,amex-green'], { BILLFOLD_NETWORK: path.join(T, 'net-none.json') });
  assert.match(none.out, /获准访问：0 \/ \d+/);
  assert.match(none.out, /允许列表里没有这一轮出处网站的域名；网页没有实际打开/);
  assert.doesNotMatch(none.out, /实际可读|网络被拦/, '没打开就不下「被拦」的结论');
  const always = runner(['--dry-run', '--only', 'discover-it-cash'], { BILLFOLD_NETWORK: path.join(T, 'net-always.json') });
  // 共用返现计划补了其他银行的来源后，出处总数会增加；此处只验证 Discover 仍由 alwaysAllowed 放行。
  assert.match(always.out, /获准访问：1 \/ \d+ 个出处网站/, '本机网络设置里不用列也放行的域名照样算获准');
  const unknown = runner(['--dry-run', '--only', 'discover-it-cash'], { BILLFOLD_NETWORK: path.join(T, 'no-such.json') });
  assert.match(unknown.out, /没有本机的网络设置（允许列表）：不知道获准没有/, '没有设置文件：不知道，不说被拦');
  const p = runner(['--dry-run', '--probe', '--only', 'chase-aeroplan,amex-green'], { BILLFOLD_NETWORK: path.join(T, 'net-none.json') });
  assert.equal(p.code, 0);
  const selected = CARDS.filter(c => ['chase-aeroplan', 'amex-green'].includes(c.id));
  const entities = entitiesOf(CAT_ALL);
  const shared = [...new Set(selected.flatMap(c => ['issuer:' + c.issuer, 'program:' + c.program]))].filter(k => k in entities);
  const host = u => new URL(u).hostname.replace(/^www\./, '');
  const hosts = new Set(neededUrls(CAT_ALL, { expected: selected.map(c => c.id), shared }).map(host));
  assert.match(p.out, new RegExp(`实际打开 ${hosts.size} 个出处网页试试（任务要用的每个网站一个；正式任务的渠道：Claude 的 WebFetch）`), '列表里一个都没有也照样实际打开每个出处网站');
  assert.match(p.out, new RegExp(`实际可读：${hosts.size} / ${hosts.size}`));
  const readHosts = new Set([...p.out.matchAll(/读到了 (https:\/\/[^（\s]+)（fake）/g)].map(m => host(m[1])));
  assert.deepEqual([...readHosts].sort(), [...hosts].sort(), '新增合作商家出处也要实际探测，不能只放宽总数断言');
  assert.equal(a.last, null, 'dry-run 不写「最近一次」');
});

test('部分范围漏了一张：不完整（退出码 8），能用的照写，提交信息写明部分范围和不完整；运行标识不对的不写进去、不提交', t => {
  if (!ready) { t.skip('取不到 git'); return; }
  clean();
  const head = git('rev-parse', 'HEAD');
  const m = runner(ONLY3, { FAKE_MODE: 'missing' });
  assert.equal(m.code, 8, m.out);
  assert.deepEqual([m.last.status, m.last.scope, m.last.complete, m.last.missing], ['incomplete', 'subset', false, ['chase-aeroplan']]);
  const msg = git('log', '-1', '--format=%s');
  assert.match(msg, /部分范围：只核对指定的 3 张卡和 \d+ 个共用的实体；不完整：漏了 1 项/);
  assert.notEqual(git('rev-parse', 'HEAD'), head);
  const head2 = git('rev-parse', 'HEAD');
  const w = runner(ONLY3, { FAKE_MODE: 'wrongrun' });
  assert.equal(w.code, 4);
  assert.match(w.last.reason, /结果对不上，没有写进去：run 是「stale-run」/);
  assert.equal(git('rev-parse', 'HEAD'), head2, '没提交');
  clean();
});

test('核对时有人提交了：不算（退出码 4），不写核对结果；对着改过以后的资料库查结果（新加的福利写进待确认项目不算错）', t => {
  if (!ready) { t.skip('取不到 git'); return; }
  clean();
  const c = runner(ONLY3, { FAKE_MODE: 'commit' });
  assert.equal(c.code, 4, c.out);
  assert.match(c.last.reason, /有了新的提交.*不该提交/);
  assert.equal(git('log', '-1', '--format=%s'), '假的 Claude 自己提交了', '执行器没在上面再提交');
  execFileSync('git', ['reset', '-q', '--hard', 'HEAD~1'], { cwd: REPO });
  clean();
  const n = runner(['--only', 'amex-green'], { FAKE_MODE: 'newbenefit' });
  assert.equal(n.code, 3, n.out);
  assert.equal(n.last.status, 'partial');
  assert.match(git('show', 'HEAD:src/data/checks.js'), /'amex-green': \{ ok: '[^']*', at: '\d{4}-\d{2}-\d{2}', result: 'partial', open: \[\{ what: 'benefit:zzfake', why: 'unclear' \}\] \}/, '最近成功的日子照原来的（不写死）');
});

test('自动执行器重读新增消费目标的 key：合法的 goal 待确认可以保存并提交（只在临时仓库中运行假助手）', t => {
  if (!ready) { t.skip('取不到 git'); return; }
  clean();
  const r = runner(['--only', 'amex-green'], { FAKE_MODE: 'newgoal' });
  assert.equal(r.code, 3, r.out);
  assert.equal(r.last.status, 'partial');
  assert.match(git('show', 'HEAD:src/data/checks.js'), /what: 'goal:zzfakeGoal', why: 'unclear'/);
  assert.match(git('show', 'HEAD:src/data/cards-amex.js'), /key: 'zzfakeGoal'/);
});

test('同一天又核对了一遍、什么都没变：照实际结果记（不当成提交失败），没有新提交', t => {
  if (!ready) { t.skip('取不到 git'); return; }
  clean();
  const first = runner(['--only', 'chase-aeroplan,amex-green'], { FAKE_MODE: 'nochange' });
  assert.equal(first.code, 3, first.out);
  const head = git('rev-parse', 'HEAD');
  const again = runner(['--only', 'chase-aeroplan,amex-green'], { FAKE_MODE: 'nochange' });
  assert.equal(again.code, 3, again.out);
  assert.deepEqual([again.last.status, again.last.nothing, again.last.commit], ['partial', true, '']);
  assert.equal(git('rev-parse', 'HEAD'), head);
});

test('提示词里有没替换的占位符：不开始（退出码 2，说是哪个）', t => {
  if (!ready) { t.skip('取不到 git'); return; }
  clean();
  const tpl = path.join(T, 'bad-prompt.md');
  fs.writeFileSync(tpl, fs.readFileSync(path.join(REPO, 'tools/benefits-update.prompt.md'), 'utf8') + '\n还有 __NOPE__\n');
  const r = runner(ONLY3, { BILLFOLD_PROMPT_FILE: tpl });
  assert.equal(r.code, 2);
  assert.match(r.last.reason, /提示词里还有没替换的占位符：__NOPE__，没有开始/);
});

test('全部范围、每张卡都有结果：记成完整；但这是试跑（没跑整套测试），不能拿来装定时任务', t => {
  if (!ready) { t.skip('取不到 git'); return; }
  clean();
  const r = runner([]);
  assert.equal(r.code, 3, r.out);
  assert.deepEqual([r.last.scope, r.last.complete, r.last.expected, r.last.missing, r.last.testsSkipped], ['all', true, N_CARDS, [], true]);
  const data = path.join(T, 'installer-data');
  fs.mkdirSync(data, { recursive: true });
  fs.writeFileSync(path.join(data, 'billfold-synthetic.json'), JSON.stringify({ data: { cards: { test: { product: 'amex-green' } } } }));
  const check = spawnSync(process.execPath, ['tools/benefits-install.mjs', 'check'], { cwd: REPO, encoding: 'utf8', env: { ...process.env, BILLFOLD_ENGINE: 'claude', CLAUDE_BIN: FAKE, BILLFOLD_LOG_DIR: LOGS, BILLFOLD_DATA: data } });
  assert.equal(check.status, 1);
  assert.match(check.stdout, /试跑执行器（没跑整套测试）/);
});

test('锁每个仓库一把、在各自的临时目录里（核实时发现的：真核对拿着锁跑全套测试时，这里开的执行器被它挡住、测试全失败、真核对提交不了）', t => {
  if (!ready) { t.skip('取不到 git'); return; }
  clean();
  assert.notEqual(lockPath('/a/billfold', '/tmp'), lockPath('/b/billfold', '/tmp'));
  assert.equal(lockPath('/a/billfold', '/tmp'), lockPath('/a/billfold/', '/tmp'));
  // 模拟一个正在跑的真核对：真仓库的锁、临时仓库的锁（在系统的临时目录里）都被一个活着的进程拿着
  const held = [lockPath(ROOT, os.tmpdir()), lockPath(REPO, os.tmpdir())].filter(d => !fs.existsSync(d));
  for (const d of held) { fs.mkdirSync(d); fs.writeFileSync(path.join(d, 'pid'), String(process.pid)); }
  try {
    const r = runner(['--dry-run']);
    assert.equal(r.code, 0, r.out);
    assert.doesNotMatch(r.out, /已经有一个在跑/);
  } finally { for (const d of held) fs.rmSync(d, { recursive: true, force: true }); }
});


test('Codex 端到端：探测和正式核对都走 Codex 参数、不套用 Claude 允许列表、写入助手身份；仍校验完整性并由执行器提交', t => {
  if (!ready) { t.skip('取不到 git'); return; }
  clean();
  const env = { BILLFOLD_ENGINE: 'codex', CODEX_BIN: FAKE };
  const probe = runner(['--dry-run', '--probe', '--only', 'amex-green'], env);
  assert.equal(probe.code, 0, probe.out);
  assert.match(probe.out, /Codex 实时网页打开/);
  assert.doesNotMatch(probe.out, /获准访问：/);
  const run = runner(['--only', 'amex-green'], env);
  assert.equal(run.code, 3, run.out);
  assert.equal(run.last.engine, 'codex');
  assert.equal(run.last.scope, 'subset');
  assert.equal(run.last.complete, false);
  assert.equal(run.last.pushed, false);
  assert.match(git('log', '-1', '--format=%s'), /部分范围/);
  clean();
});


test('正式 Codex 核对触发额度上限：明确写原因和重试提示、不提交、不生成核对成功记录', t => {
  if (!ready) { t.skip('取不到 git'); return; }
  clean();
  const head = git('rev-parse', 'HEAD');
  const r = runner(['--only', 'amex-green'], { BILLFOLD_ENGINE: 'codex', CODEX_BIN: FAKE, FAKE_MODE: 'quota' });
  assert.equal(r.code, 4, r.out.slice(-1500));
  assert.equal(r.last.usageLimited, true);
  assert.equal(r.last.retryHint, '7:40 PM');
  assert.equal(r.last.agentExit, 1);
  assert.match(r.last.reason, /Codex 用量已达上限/);
  assert.equal(git('rev-parse', 'HEAD'), head);
  assert.equal(git('status', '--porcelain'), '');
  assert.equal(r.last.commit, undefined);
});


test('节省模式：只点名卡时不带共用实体、只启动一次助手；显式 probe 仍探测且明确点名的共用实体仍核对', t => {
  if (!ready) { t.skip('取不到 git'); return; }
  clean();
  const calls = path.join(T, 'economy-calls.txt');
  const env = { BILLFOLD_ENGINE: 'codex', CODEX_BIN: FAKE, FAKE_CALL_LOG: calls };
  const r = runner(['--economy', '--only', 'amex-green'], { ...env, FAKE_MODE: 'fetched' });
  assert.equal(r.code, 3, r.out);
  assert.equal(fs.readFileSync(calls, 'utf8'), 'formal\nbrief:amex-green\n', '精简的提示词，简报里只有这一项');
  assert.equal(fs.readdirSync(T).filter(n => n.startsWith('billfold-brief-')).length, 0, '简报用完就删');
  assert.deepEqual([r.last.agentCalls, r.last.usage.calls, r.last.usage.reported, r.last.usage.total, r.last.usage.input, r.last.usage.source], [1, 1, 1, 12345, null, 'codex-text'], 'CLI 报告的合计；分不出输入、输出就不写');
  assert.deepEqual(r.last.items, { 'amex-green': { result: 'partial', ok: (CHECKS['amex-green'] && CHECKS['amex-green'].ok) || '' } }, '结果写 ok、官方清单没对照完：照降成部分的记，完整成功的日子还是原来的');
  assert.notEqual(r.last.items['amex-green'].ok, r.last.day, '降成部分的不记成今天完整成功');
  const cache = JSON.parse(fs.readFileSync(path.join(LOGS, 'billfold-benefits-urls.json'), 'utf8'));
  assert.deepEqual([cache.urls['https://www.americanexpress.com/fake-terms'].ok, cache.urls['https://www.americanexpress.com/fake-terms'].why, cache.urls['https://www.americanexpress.com/fake-card'].ok], [false, '403', true]);
  assert.equal(fs.statSync(path.join(LOGS, 'billfold-benefits-urls.json')).mode & 0o777, 0o600);
  assert.equal(r.last.shared, 0);
  assert.equal(r.last.scope, 'subset');
  assert.equal(r.last.economy, true);
  assert.equal(r.last.probed, 0);
  assert.deepEqual(r.last.readHosts, []);
  assert.ok(r.last.unreadHosts.length > 0);
  assert.doesNotMatch(r.out, /实际可读：/);
  assert.match(r.out, /省去独立探测/);
  clean();
  fs.writeFileSync(calls, '');
  const explicit = runner(['--economy', '--probe', '--only', 'amex-green,issuer:amex'], env);
  assert.equal(explicit.code, 3, explicit.out);
  assert.equal(explicit.last.shared, 1);
  assert.equal(fs.readFileSync(calls, 'utf8'), 'probe\nformal\nbrief:amex-green,issuer:amex\n', '明确点名的共用实体也在简报里');
  assert.equal(explicit.last.agentCalls, 2, '探测和正式核对各算一次调用');
  clean();
  fs.writeFileSync(calls, '');
  const dry = runner(['--economy', '--dry-run', '--only', 'amex-green'], env);
  assert.equal(dry.code, 0, dry.out);
  assert.equal(fs.readFileSync(calls, 'utf8'), '');
  const invalid = runner(['--economy'], env);
  assert.equal(invalid.code, 2, invalid.out);
  assert.equal(fs.readFileSync(calls, 'utf8'), '');
});


test('商家进节省模式的一批：和卡共用的官方出处在简报里只列一次、最多打开一次；读到正文记下按它核对了哪几项（没成功的、结果里漏掉的不算）；之后的批次同一件事不再打开；商家的结果照实记成没成功，不推进最近成功', t => {
  if (!ready) { t.skip('取不到 git'); return; }
  // Apple Card 和 Apple 这一家写着的同一个官方页面（从现在的资料里找，不写死：以后核对换了网址测试照样对）
  const card = CARDS.find(c => c.id === 'apple-card'), apple = MERCHANTS.find(m => m.key === 'apple');
  const url = card && apple ? sourcesOf('card', card).find(u => sourcesOf('merchant', apple).includes(u)) : '';
  if (!url) { t.skip('现在的资料里 Apple Card 和 Apple 没有共用的出处'); return; }
  const esc = url.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&');
  clean();
  const calls = path.join(T, 'merchant-calls.txt'), copy = path.join(T, 'merchant-brief.md');
  fs.writeFileSync(calls, '');
  const env = { BILLFOLD_ENGINE: 'codex', CODEX_BIN: FAKE, FAKE_CALL_LOG: calls, FAKE_BRIEF_COPY: copy, FAKE_READ_URL: url };
  const r = runner(['--economy', '--only', 'apple-card,merchant:apple'], { ...env, FAKE_MODE: 'apple-src' });
  assert.equal(r.code, 3, r.out);
  assert.deepEqual(r.last.expectedIds, ['apple-card', 'merchant:apple']);
  assert.equal(r.last.agentCalls, 1, '一批只调用一次助手');
  const brief = fs.readFileSync(copy, 'utf8');
  assert.match(brief, /## merchant:apple：Apple\n- 资料：src\/data\/merchants\.js/);
  assert.match(brief, new RegExp(`## 这一批共用的出处（每个最多打开一次，读到的正文给写着它的几项共用）\\n- ${esc}：apple-card、merchant:apple`));
  assert.deepEqual(r.last.items['merchant:apple'], { result: 'failed', ok: '' }, '假助手把共用实体写成没成功：照实记');
  const checks = fs.readFileSync(path.join(REPO, 'src/data/checks.js'), 'utf8');
  assert.match(checks, new RegExp(`'merchant:apple': \\{ ok: '', at: '${r.last.day}', result: 'failed'`), '尝试过了（at），最近成功的日子不推进');
  const cache = JSON.parse(fs.readFileSync(path.join(LOGS, 'billfold-benefits-urls.json'), 'utf8'));
  assert.deepEqual(cache.urls[url].for, ['apple-card'], '提交了：记下按它核对的是卡（没成功的商家不算）');
  // 之后只核对商家的一批：这个网址这一轮别的项目读过，同一件事不再打开
  clean();
  const r2 = runner(['--economy', '--only', 'merchant:apple'], { ...env, FAKE_MODE: 'complete' });
  assert.equal(r2.code, 4, r2.out);
  assert.equal(r2.last.knownReadUrls, 1);
  assert.match(fs.readFileSync(copy, 'utf8'), new RegExp(`这一轮别的项目已经读过（按它核对了那几项自己的资料）：${esc}（\\d{4}-\\d{2}-\\d{2}，apple-card`));
  // 结果里漏了卡（不完整）：漏掉的那张留着的是旧记录，不算按这一页核对过——不记给它
  clean();
  const r3 = runner(['--economy', '--only', 'apple-card,merchant:apple'], { ...env, FAKE_MODE: 'apple-missing' });
  assert.equal(r3.code, 8, r3.out);
  assert.deepEqual(r3.last.missing, ['apple-card']);
  const cache3 = JSON.parse(fs.readFileSync(path.join(LOGS, 'billfold-benefits-urls.json'), 'utf8'));
  assert.equal(cache3.urls[url].for, undefined, '读到了，但这一轮没有按它核对成任何一项');
});

test('持有范围协调器与真实执行器衔接：假助手试跑跳过测试时不得推进周轮，也不触碰系统定时任务', t => {
  if (!ready) { t.skip('取不到 git'); return; }
  clean();
  // 清掉前面假全库核对留下的本周记录，明确测试尚未核对过的项目。
  fs.writeFileSync(path.join(REPO, 'src/data/checks.js'), 'export const CHECKS = {}; export const SHARED_CHECKS = {};\n');
  execFileSync('git', ['add', 'src/data/checks.js'], { cwd: REPO });
  execFileSync('git', ['commit', '-qm', 'synthetic-weekly-base'], { cwd: REPO, env: { ...process.env, ...GIT_ENV } });
  // 持有范围从临时的「私人同步仓库」远端取（编的数据）：协调器先 fetch 上游、按提交读 billfold.json，再把只有产品 id 的快照交给单批执行器
  const remote = path.join(T, 'weekly-remote.git'), data = path.join(T, 'weekly-data'), logs = path.join(T, 'weekly-logs');
  const g = (/** @type {string} */ cwd, /** @type {string[]} */ ...a) => execFileSync('git', a, { cwd, env: { ...process.env, ...GIT_ENV } });
  g(T, 'init', '-q', '--bare', '-b', 'sync', remote);
  g(T, 'clone', '-q', remote, data);
  g(data, 'checkout', '-q', '-b', 'sync');
  fs.writeFileSync(path.join(data, 'billfold.json'), JSON.stringify({ data: { cards: { synthetic: { product: 'amex-green' } } } }));
  g(data, 'add', 'billfold.json'); g(data, 'commit', '-qm', 'synthetic sync'); g(data, 'push', '-q', '-u', 'origin', 'sync');
  const r = spawnSync(process.execPath, ['tools/benefits-weekly.mjs'], { cwd: REPO, encoding: 'utf8', env: { ...process.env, ...GIT_ENV, TMPDIR: T,
    BILLFOLD_ENGINE: 'codex', CODEX_BIN: FAKE, BILLFOLD_DATA: data, BILLFOLD_LOG_DIR: logs, BILLFOLD_SKIP_TESTS: '1' } });
  assert.equal(r.status, 3, r.stdout + r.stderr);
  const progress = JSON.parse(fs.readFileSync(path.join(logs, 'billfold-benefits-weekly.json'), 'utf8'));
  assert.equal(progress.status, 'paused');
  assert.ok(progress.pending.includes('amex-green'));
  assert.ok(!progress.attempted.includes('amex-green'));
  assert.equal(progress.heldFetch.ok, true, '取到了远端最新的持有范围');
  const last = JSON.parse(fs.readFileSync(path.join(logs, 'billfold-benefits-last.json'), 'utf8'));
  assert.equal(last.testsSkipped, true);
  assert.equal(last.resultsComplete, true);
  clean();
});

test('真实执行器在两种模式传入暂停规则、强制保留 open，并拒绝助手删掉暂停事实（仅临时仓库和假助手）', t => {
  if (!ready) { t.skip('取不到 git'); return; }
  clean();
  const original = git('rev-parse', 'HEAD');
  const hold = { id: 'fake-old-terms', entity: 'card:amex-green', since: '2000-01-01', topic: '编造的旧条款缺口', reason: '未公开', resume: '编造的公开文件经审阅',
    open: { what: 'coverage', why: 'partial' }, coverageNames: ['Fake old terms'], sources: ['https://example.com/fake-terms'] };
  const promptCopy = path.join(T, 'held-prompt.txt');
  try {
    fs.writeFileSync(path.join(REPO, 'tools/benefits-review-holds.json'), JSON.stringify([hold]));
    fs.writeFileSync(path.join(REPO, 'src/data/coverage.js'), "export const COVERAGE = { 'card:amex-green': { at: '2000-01-01', items: [{ name: 'Fake old terms', src: 'https://example.com/fake-terms', kind: 'unknown', local: '', status: 'unconfirmed' }] } };\n");
    execFileSync('git', ['add', '-A'], { cwd: REPO });
    execFileSync('git', ['commit', '-qm', '编造的暂停配置'], { cwd: REPO, env: { ...process.env, ...GIT_ENV } });
    for (const economy of [false, true]) {
      clean();
      const briefCopy = path.join(T, 'held-brief.txt');
      const r = runner([...(economy ? ['--economy'] : []), '--only', 'amex-green'], { FAKE_PROMPT_COPY: promptCopy, FAKE_BRIEF_COPY: briefCopy });
      assert.equal(r.code, 3, r.out);
      const task = fs.readFileSync(economy ? briefCopy : promptCopy, 'utf8');
      assert.match(task, /编造的旧条款缺口/);
      assert.match(task, /不要为这些缺口搜索/);
      assert.equal(r.last.reviewHolds[0].id, hold.id);
      assert.match(git('show', 'HEAD:src/data/checks.js'), /'amex-green': .*result: 'partial'.*what: 'coverage', why: 'partial'/);
    }
    clean();
    const head = git('rev-parse', 'HEAD');
    const rejected = runner(['--economy', '--only', 'amex-green'], { FAKE_MODE: 'drop-held-coverage' });
    assert.equal(rejected.code, 4, rejected.out);
    assert.match(rejected.last.reason, /暂停事实 fake-old-terms 被改动/);
    assert.equal(git('rev-parse', 'HEAD'), head, '越过暂停边界的批次没有提交');
  } finally {
    execFileSync('git', ['reset', '-q', '--hard', original], { cwd: REPO });
    clean();
  }
});

// 下面两个测试在临时仓库里保留真实的暂停配置和核对清单，只加编造的部分：真实配置的结构测试照样要过。
// 不钉死真实清单写了什么（以后补证会改），清单整个由测试按真实内容加编造项重新生成
const covSource = (/** @type {any} */ cov) => `export const COVERAGE = ${JSON.stringify(cov)};\n`;
const commitAll = (/** @type {string} */ msg) => { execFileSync('git', ['add', '-A'], { cwd: REPO }); execFileSync('git', ['commit', '-qm', msg], { cwd: REPO, env: { ...process.env, ...GIT_ENV } }); };

test('有暂停项的实体第一次建完整清单：原样保留绑定事实就提交（执行器提交前真的跑结构测试），漏掉就拒绝；没绑定的暂停配置在开始前报错，不白跑一轮（仅临时仓库和假助手）', t => {
  if (!ready) { t.skip('取不到 git'); return; }
  clean();
  const original = git('rev-parse', 'HEAD');
  const holdsFile = path.join(REPO, 'tools/benefits-review-holds.json'), covFile = path.join(REPO, 'src/data/coverage.js');
  const realHolds = fs.readFileSync(holdsFile, 'utf8');
  // Green 以后有了真实清单也照样跑：真实的项目原样留着，只多加编造的
  const realGreen = REAL_COVERAGE['card:amex-green']?.items || [];
  const bound = { name: 'Fake old terms', src: 'https://example.com/fake-terms', kind: 'unknown', local: '', status: 'unconfirmed' };
  const hold = { id: 'fake-first-list', entity: 'card:amex-green', since: '2000-01-01', topic: '编造的历史缺口', reason: '未公开', resume: '编造的公开文件经审阅',
    open: { what: 'coverage', why: 'partial' }, coverageNames: [bound.name], sources: ['https://example.com/fake-terms'] };
  const holdsWith = (/** @type {any} */ h) => JSON.stringify([...JSON.parse(realHolds), h], null, 2) + '\n';
  const covWith = (/** @type {any[]} */ items, at = '2000-01-01') => covSource({ ...REAL_COVERAGE, 'card:amex-green': { at, items: [...realGreen, ...items] } });
  // 助手第一次照官网写的完整清单（编造）：现行的几项加上原样保留的绑定事实；另一份漏掉了绑定事实
  const current = [{ name: 'Fake card name', src: 'https://example.com/green', kind: 'info', local: 'name', status: 'mapped' },
    { name: 'Fake annual fee', src: 'https://example.com/green', kind: 'info', local: 'fee', status: 'mapped' }];
  const full = path.join(T, 'first-full.js'), lost = path.join(T, 'first-lost.js');
  fs.writeFileSync(full, covWith([...current, bound], '2000-01-02'));
  fs.writeFileSync(lost, covWith(current, '2000-01-02'));
  const calls = path.join(T, 'first-calls.txt'), briefCopy = path.join(T, 'first-brief.txt');
  const keepTests = ['benefitsReviewHolds.test.mjs', 'coverage.test.mjs'];
  try {
    // 修好以前的样子：暂停项没绑定、实体还没有清单。现在配置一读进来就报错，不开助手、不提交
    fs.writeFileSync(holdsFile, holdsWith({ ...hold, coverageNames: [] }));
    commitAll('编造：没绑定的暂停项');
    const stuckHead = git('rev-parse', 'HEAD');
    fs.rmSync(calls, { force: true });
    // 这一段在开助手之前就该停下，不跑测试（tests/ 还没裁剪，万一退化也不会在临时仓库里套娃）
    const stuck = runner(['--economy', '--only', 'amex-green'], { FAKE_CALL_LOG: calls, FAKE_COVERAGE: full });
    assert.notEqual(stuck.code, 0, stuck.out);
    assert.match(stuck.out, /coverageNames 不能为空/);
    assert.ok(!fs.existsSync(calls), '配置错误时不开助手');
    assert.equal(git('rev-parse', 'HEAD'), stuckHead);
    // 修好以后：人工先建只有这一项的清单并绑定；临时仓库只留结构和清单测试，执行器提交前真的跑它们（不跑这份测试自己，免得套娃）
    execFileSync('git', ['reset', '-q', '--hard', original], { cwd: REPO });
    fs.writeFileSync(holdsFile, holdsWith(hold));
    fs.writeFileSync(covFile, covWith([bound]));
    for (const f of fs.readdirSync(path.join(REPO, 'tests'))) if (f.endsWith('.test.mjs') && !keepTests.includes(f)) fs.rmSync(path.join(REPO, 'tests', f));
    commitAll('编造：绑定的暂停项和最小清单');
    const head = git('rev-parse', 'HEAD');
    const ok = runner(['--economy', '--only', 'amex-green'], { FAKE_COVERAGE: full, FAKE_BRIEF_COPY: briefCopy, BILLFOLD_SKIP_TESTS: '0' });
    assert.equal(ok.code, 3, ok.out);
    assert.equal(ok.last.testsPassed, true, '结构测试真的跑过并通过');
    assert.match(fs.readFileSync(briefCopy, 'utf8'), /核对清单里「Fake old terms」整条原样保留/);
    assert.notEqual(git('rev-parse', 'HEAD'), head, '第一次建完整清单照常提交');
    const committed = git('show', 'HEAD:src/data/coverage.js');
    assert.ok(committed.includes('Fake card name') && committed.includes(JSON.stringify(bound)) && realGreen.every(x => committed.includes(JSON.stringify(x))));
    assert.match(git('show', 'HEAD:src/data/checks.js'), /'amex-green': .*result: 'partial'.*what: 'coverage', why: 'partial'/);
    // 同一个起点，助手重写清单时漏掉了绑定事实：拒绝、不提交
    execFileSync('git', ['reset', '-q', '--hard', head], { cwd: REPO });
    clean();
    const rejected = runner(['--economy', '--only', 'amex-green'], { FAKE_COVERAGE: lost, BILLFOLD_SKIP_TESTS: '0' });
    assert.equal(rejected.code, 4, rejected.out);
    assert.match(rejected.last.reason, /暂停事实 fake-first-list 被改动/);
    assert.equal(git('rev-parse', 'HEAD'), head);
  } finally {
    execFileSync('git', ['reset', '-q', '--hard', original], { cwd: REPO });
    clean();
  }
});

test('IHG 只暂停个人年费通知：同一清单的历史福利日期照常补证提交，改年费通知那一项仍被拒绝（真实暂停配置，仅临时仓库和假助手）', t => {
  if (!ready) { t.skip('取不到 git'); return; }
  clean();
  const original = git('rev-parse', 'HEAD');
  const holdsFile = path.join(REPO, 'tools/benefits-review-holds.json'), covFile = path.join(REPO, 'src/data/coverage.js');
  const holds = JSON.parse(fs.readFileSync(holdsFile, 'utf8'));
  const ihg = holds.find((/** @type {any} */ h) => h.id === 'ihg-legacy-fee-notice');
  assert.ok(ihg && ihg.coverageNames.length > 0);
  const key = ihg.entity;
  // 真实清单的 IHG 项目原样留着，加一条编造的历史日期项；假助手改它（普通补证）或改绑定的年费通知
  const fake = { name: 'Fake historical benefit transition dates', src: 'https://example.com/ihg', kind: 'unknown', local: '', status: 'unconfirmed' };
  const items = [...REAL_COVERAGE[key].items, fake];
  const covWith = (/** @type {any[]} */ next) => covSource({ ...REAL_COVERAGE, [key]: { at: '2000-01-01', items: next } });
  const history = path.join(T, 'ihg-history.js'), feeNotice = path.join(T, 'ihg-fee.js');
  fs.writeFileSync(history, covWith(items.map(x => (x === fake ? { ...x, kind: 'info', local: 'name', status: 'mapped' } : x))));
  fs.writeFileSync(feeNotice, covWith(items.map(x => (ihg.coverageNames.includes(x.name) ? { ...x, kind: 'info', local: 'fee', status: 'mapped' } : x))));
  try {
    // 暂停的起日改早、去掉解除记录：测试不随真实日期和以后的解除变化
    ihg.since = '2000-01-01';
    delete ihg.released;
    fs.writeFileSync(holdsFile, JSON.stringify(holds, null, 2) + '\n');
    fs.writeFileSync(covFile, covWith(items));
    commitAll('编造：IHG 暂停的起日改早、清单多一条历史日期项');
    const head = git('rev-parse', 'HEAD');
    const ok = runner(['--economy', '--only', 'chase-ihg-premier'], { FAKE_COVERAGE: history });
    assert.equal(ok.code, 3, ok.out);
    assert.notEqual(git('rev-parse', 'HEAD'), head, '历史福利日期的补证没有被暂停挡住');
    assert.ok(git('show', 'HEAD:src/data/coverage.js').includes(JSON.stringify({ ...fake, kind: 'info', local: 'name', status: 'mapped' })));
    assert.match(git('show', 'HEAD:src/data/checks.js'), /'chase-ihg-premier': .*result: 'partial'.*what: 'fee', why: 'unclear'/);
    execFileSync('git', ['reset', '-q', '--hard', head], { cwd: REPO });
    clean();
    const rejected = runner(['--economy', '--only', 'chase-ihg-premier'], { FAKE_COVERAGE: feeNotice });
    assert.equal(rejected.code, 4, rejected.out);
    assert.match(rejected.last.reason, /暂停事实 ihg-legacy-fee-notice 被改动/);
    assert.equal(git('rev-parse', 'HEAD'), head);
  } finally {
    execFileSync('git', ['reset', '-q', '--hard', original], { cwd: REPO });
    clean();
  }
});

test('合法解除暂停以后：助手把原来绑定的事实确认了，执行器提交前跑结构测试照样通过并提交；以后才解除的照样拒绝（仅临时仓库和假助手）', t => {
  if (!ready) { t.skip('取不到 git'); return; }
  clean();
  const original = git('rev-parse', 'HEAD');
  const holdsFile = path.join(REPO, 'tools/benefits-review-holds.json'), covFile = path.join(REPO, 'src/data/coverage.js');
  const realHolds = JSON.parse(fs.readFileSync(holdsFile, 'utf8'));
  const realGreen = REAL_COVERAGE['card:amex-green']?.items || [];
  const bound = { name: 'Fake released terms', src: 'https://example.com/fake-terms', kind: 'unknown', local: '', status: 'unconfirmed' };
  const hold = { id: 'fake-released', entity: 'card:amex-green', since: '2000-01-01', topic: '编造的历史缺口', reason: '未公开', resume: '编造的公开文件经审阅',
    open: { what: 'coverage', why: 'partial' }, coverageNames: [bound.name], sources: ['https://example.com/fake-terms'] };
  const covWith = (/** @type {any} */ item, at = '2000-01-01') => covSource({ ...REAL_COVERAGE, 'card:amex-green': { at, items: [...realGreen, item] } });
  const mapped = path.join(T, 'released-mapped.js');
  fs.writeFileSync(mapped, covWith({ ...bound, kind: 'info', local: 'name', status: 'mapped' }, '2000-01-02'));
  const keepTests = ['benefitsReviewHolds.test.mjs', 'coverage.test.mjs'];
  const setupWith = (/** @type {any} */ released, /** @type {string} */ msg) => {
    execFileSync('git', ['reset', '-q', '--hard', original], { cwd: REPO });
    clean();
    fs.writeFileSync(holdsFile, JSON.stringify([...realHolds, { ...hold, released }], null, 2) + '\n');
    fs.writeFileSync(covFile, covWith(bound));
    for (const f of fs.readdirSync(path.join(REPO, 'tests'))) if (f.endsWith('.test.mjs') && !keepTests.includes(f)) fs.rmSync(path.join(REPO, 'tests', f));
    commitAll(msg);
    return git('rev-parse', 'HEAD');
  };
  try {
    // 2000-06-01 解除（有公开网址和说明）：以后的批次不再受这条暂停约束，确认绑定事实是正常补证
    let head = setupWith({ at: '2000-06-01', url: 'https://example.com/fake-archive', note: '编造：旧版条款已公开，经人工审阅' }, '编造：已解除的暂停');
    const ok = runner(['--economy', '--only', 'amex-green'], { FAKE_COVERAGE: mapped, BILLFOLD_SKIP_TESTS: '0' });
    assert.equal(ok.code, 3, ok.out);
    assert.equal(ok.last.testsPassed, true, '结构测试真的跑过并通过');
    assert.notEqual(git('rev-parse', 'HEAD'), head, '解除后的补证照常提交');
    assert.ok(git('show', 'HEAD:src/data/coverage.js').includes('"name":"Fake released terms","src":"https://example.com/fake-terms","kind":"info","local":"name","status":"mapped"'));
    assert.match(git('show', 'HEAD:tools/benefits-review-holds.json'), /"fake-released"[\s\S]*"released"/, '解除记录留在配置里');
    // 以后才解除：今天还在暂停中，同样的改动被拒绝、不提交
    head = setupWith({ at: '2999-01-01', url: 'https://example.com/fake-archive', note: '编造：以后才解除' }, '编造：以后才解除的暂停');
    const rejected = runner(['--economy', '--only', 'amex-green'], { FAKE_COVERAGE: mapped, BILLFOLD_SKIP_TESTS: '0' });
    assert.equal(rejected.code, 4, rejected.out);
    assert.match(rejected.last.reason, /暂停事实 fake-released 被改动/);
    assert.equal(git('rev-parse', 'HEAD'), head);
  } finally {
    execFileSync('git', ['reset', '-q', '--hard', original], { cwd: REPO });
    clean();
  }
});
