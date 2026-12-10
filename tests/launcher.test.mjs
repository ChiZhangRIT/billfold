// 专用启动程序 Billfold Launcher（tools/launcher/BillfoldLauncher.swift）和它的安装、诊断（tools/benefits-install.mjs、tools/background-check.mjs）：
// 用书签取得两个文件夹的访问、只启动固定的核对脚本、退出码照它的、launchd 停任务时转发信号；诊断把启动器自己、它直接启动的 zsh / Node / Git / Codex、
// 经核对脚本启动的那一串一个个试，不读私人记录、不联网、不启动模型；安装器要编好、授权、后台诊断通过才用它装。
// 全用临时目录和编的数据；系统的文件夹选择框、「文稿」的隐私保护在这里试不了（要在本机由 launchd 实际跑），这里只试机制
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import {
  plistFor, needsLauncher, launcherInfoPlist, LAUNCHER_ENTITLEMENTS, LAUNCHER_ID, launcherPaths, launcherReady, launcherState, diagnoseVerdict, diagnoseLines,
  diagnosePlist, runDiagnose, statusText, launchStatus, install, buildLauncher, DIAG_FILE, LAUNCHER_LAST, sourceHash, LABEL,
} from '../tools/benefits-install.mjs';
import { backgroundChecks, sandboxResult, noteOf } from '../tools/background-check.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const tpl = fs.readFileSync(path.join(ROOT, 'tools', LABEL + '.plist'), 'utf8');
const GIT_ID = { GIT_AUTHOR_NAME: 'Test', GIT_AUTHOR_EMAIL: 'test@example.invalid', GIT_COMMITTER_NAME: 'Test', GIT_COMMITTER_EMAIL: 'test@example.invalid' };
const git = (cwd, ...args) => execFileSync('git', args, { cwd, encoding: 'utf8', env: { ...process.env, ...GIT_ID } }).trim();
const tmp = (t, name) => { const d = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), name))); t.after(() => fs.rmSync(d, { recursive: true, force: true })); return d; };
const SECRET = 'SYNTHETIC-PRIVATE-NOTE-NOT-READ';

/** 临时的项目仓库（复制 tools、src，提交干净）和私人数据仓库（有上游，同步文件里放编的私人字段，工作区那一份设成谁都读不了） */
function workspace(t) {
  const w = tmp(t, 'billfold-launcher-');
  const repo = path.join(w, 'billfold'), data = path.join(w, 'billfold-data'), remote = path.join(w, 'remote.git');
  fs.mkdirSync(repo);
  for (const d of ['tools', 'src']) fs.cpSync(path.join(ROOT, d), path.join(repo, d), { recursive: true });
  git(w, 'init', '-q', '-b', 'main', repo); git(repo, 'add', '-A'); git(repo, 'commit', '-q', '-m', 'init');
  git(w, 'init', '-q', '--bare', remote);
  git(w, 'init', '-q', '-b', 'main', data);
  fs.writeFileSync(path.join(data, 'billfold.json'), JSON.stringify({ state: { data: { cards: { c1: { product: 'x', notes: SECRET } } } } }));
  git(data, 'add', '-A'); git(data, 'commit', '-q', '-m', 'd'); git(data, 'remote', 'add', 'origin', remote); git(data, 'push', '-q', '-u', 'origin', 'main');
  fs.chmodSync(path.join(data, 'billfold.json'), 0o000);
  // 假的 Codex：只认 --version 和 sandbox -- 命令（照样执行命令），别的（比如 exec 开模型）一律失败；每次调用记下来
  const calls = path.join(w, 'codex-calls.log'), codex = path.join(w, 'codex');
  fs.writeFileSync(codex, `#!/bin/sh\necho "$*" >> "${calls}"\nif [ "$1" = "--version" ]; then echo "codex-cli 0.0.0-test"; exit 0; fi\n`
    + 'if [ "$1" = "sandbox" ]; then shift; [ "$1" = "--" ] && shift; exec "$@"; fi\necho "unexpected: $*" >&2; exit 9\n', { mode: 0o755 });
  return { w, repo, data, codex, calls };
}

test('launchd 的任务交给专用启动程序：ProgramArguments 只有启动器和 run、不设工作目录，环境变量照旧；不给启动器就还是 zsh', () => {
  const exe = '/home/tester/Library/Application Support/Billfold Launcher/Billfold Launcher.app/Contents/MacOS/billfold-launcher';
  const out = plistFor(tpl, '/home/tester/Documents/billfold', { scope: 'held', bin: '/opt/codex', launcher: exe });
  assert.match(out, /<key>ProgramArguments<\/key>\s*<array>\s*<string>\/home\/tester\/Library\/Application Support\/Billfold Launcher\/Billfold Launcher\.app\/Contents\/MacOS\/billfold-launcher<\/string>\s*<string>run<\/string>\s*<\/array>/);
  assert.ok(!out.includes('/bin/zsh') && !out.includes('WorkingDirectory') && !out.includes('__'), '不再由 launchd 直接启动 zsh、不进「文稿」里的目录');
  assert.match(out, /<key>BILLFOLD_SCOPE<\/key>\s*<string>held<\/string>/);
  assert.match(out, /<key>CODEX_BIN<\/key>\s*<string>\/opt\/codex<\/string>/);
  assert.ok(!out.includes('<key>Weekday</key>'), '持有范围每天唤醒');
  const old = plistFor(tpl, '/home/tester/Repos/billfold');
  assert.ok(old.includes('<string>/bin/zsh</string>') && old.includes('<key>WorkingDirectory</key>'));
  // 「文稿」「桌面」「下载」、iCloud 云盘里要启动器；别的地方不用
  assert.equal(needsLauncher(['/home/tester/Documents/Repositories/billfold', '/home/tester/Documents/Repositories/billfold-data'], '/home/tester'), true);
  assert.equal(needsLauncher(['/home/tester/Developer/billfold', '/home/tester/Library/Mobile Documents/x'], '/home/tester'), true);
  assert.equal(needsLauncher(['/home/tester/Developer/billfold', '/home/tester/Developer/billfold-data'], '/home/tester'), false);
  assert.equal(needsLauncher(['/home/tester/DocumentsOld/billfold'], '/home/tester'), false);
});

test('启动器是有自己应用标识的原生程序：Info.plist 写应用标识、不在程序坞出现、「文稿」对话框里说明用途；只要存书签的 entitlement，不要沙盒以外的权限', () => {
  const info = launcherInfoPlist('0123456789abcdef');
  assert.match(info, /<key>CFBundleIdentifier<\/key>\s*<string>com\.billfold\.launcher<\/string>/);
  assert.match(info, /<key>CFBundleExecutable<\/key>\s*<string>billfold-launcher<\/string>/);
  assert.match(info, /<key>LSUIElement<\/key>\s*<true\/>/);
  assert.match(info, /<key>NSDocumentsFolderUsageDescription<\/key>\s*<string>[^<]+<\/string>/);
  assert.match(info, /<key>BillfoldSourceHash<\/key>\s*<string>0123456789abcdef<\/string>/);
  assert.equal(LAUNCHER_ID, 'com.billfold.launcher');
  assert.deepEqual([...LAUNCHER_ENTITLEMENTS.matchAll(/<key>([^<]+)<\/key>/g)].map(m => m[1]), ['com.apple.security.files.bookmarks.app-scope']);
  const p = launcherPaths('/home/tester', '');
  assert.equal(p.exe, '/home/tester/Library/Application Support/Billfold Launcher/Billfold Launcher.app/Contents/MacOS/billfold-launcher');
  assert.equal(p.folders, '/home/tester/Library/Application Support/Billfold Launcher/folders.json');
  // 源码里不联网、只启动固定的脚本（不把命令行参数转给脚本）
  const src = fs.readFileSync(path.join(ROOT, 'tools/launcher/BillfoldLauncher.swift'), 'utf8');
  assert.ok(!/URLSession|NSURLConnection|https?:\/\/(?!www\.apple\.com\/DTDs)/.test(src), '启动器不联网');
  assert.match(src, /spawnChild\("\/bin\/zsh", \["-l", script\]/, 'run 只启动 tools/benefits-update.sh，不带别的参数');
  assert.match(src, /case "run" where args\.count == 1/);
});

test('能不能用启动器装：编好（现在的源码）、授权的就是这两个文件夹（给的是这一份启动器）、授权以后 launchd 启动的诊断通过，缺一样都说清楚', () => {
  const want = { repo: '/home/tester/Documents/billfold', data: '/home/tester/Documents/billfold-data' };
  const ok = { checks: [{ who: 'launcher', via: 'self', what: 'folders', ok: true, note: '' }] };
  const good = { built: true, hash: 'h1', srcHash: 'h1', exe: '/x', app: '/x.app', last: null,
    folders: { ...want, at: '2026-12-09T10:00:00Z', build: 'h1' }, diag: { ...ok, ok: true, context: 'background', build: 'h1', at: '2026-12-09T10:05:00Z' } };
  assert.deepEqual(launcherReady(good, want), { ok: true, why: '' });
  const why = st => launcherReady(st, want).why;
  assert.match(why({ ...good, built: false }), /编译专用启动程序/);
  assert.match(why({ ...good, srcHash: 'h2' }), /源码改过/);
  assert.match(why({ ...good, folders: null }), /还没授权/);
  assert.match(why({ ...good, folders: { ...good.folders, data: '/home/tester/other' } }), /不是同一个/);
  assert.match(why({ ...good, folders: { ...good.folders, build: 'h0' } }), /以前那一份启动器/);
  assert.match(why({ ...good, diag: null }), /还没跑后台诊断/);
  assert.match(why({ ...good, diag: { ...good.diag, context: 'foreground' } }), /不是 launchd 启动的/);
  assert.match(why({ ...good, diag: { ...good.diag, at: '2026-12-09T09:00:00Z' } }), /早于/);
  assert.match(why({ ...good, diag: { ...good.diag, ok: false, checks: [{ who: 'node', via: 'launcher', what: 'program-files', ok: false, note: 'EPERM: operation not permitted' }] } }), /后台诊断没通过：.*Node/);
});

test('诊断的结论：分清靠选文件夹的授权通过、启动器本身已有权限、书签不起作用、授权没传给子进程、找不到程序；不用书签读不到不算失败、没能试的不算读不到', () => {
  const c = (who, via, what, ok, note = '') => ({ who, via, what, ok, note });
  const base = [c('launcher', 'self', 'folders', true), c('zsh', 'launcher', 'no-bookmark', false, 'zsh:1: operation not permitted: ~/Documents/x'), c('launcher', 'self', 'repo-dir', true)];
  const v = checks => diagnoseVerdict({ checks });
  assert.equal(v(base).kind, 'ok');
  assert.match(v(base).text, /靠的是选文件夹的授权/);
  assert.match(v([...base.slice(0, 1), c('zsh', 'launcher', 'no-bookmark', true), base[2]]).text, /本身已经有「文稿」或完全磁盘访问权限/);
  assert.match(v([...base, c('codex', 'launcher', 'repo-read', null, '没能试：x')]).text, /Codex 有 1 项没能试/);
  assert.equal(v([...base, c('launcher', 'self', 'program-files', false, 'Operation not permitted')]).kind, 'bookmark-blocked');
  const kids = v([...base, c('node', 'launcher', 'run', false, 'Error: EPERM: operation not permitted, open'), c('git', 'node', 'repo-read', false, '超时（可能在等系统的权限对话框）')]);
  assert.equal(kids.kind, 'children-blocked');
  assert.match(kids.text, /Node、Git 读不到/);
  assert.equal(v([...base, c('git', 'launcher', 'found', false, 'zsh -l 的 PATH 里找不到 git')]).kind, 'missing');
  assert.equal(v([c('launcher', 'self', 'folders', false, '没有授权')]).kind, 'not-authorized');
  assert.equal(diagnoseVerdict(null).kind, 'none');
  const lines = diagnoseLines({ checks: [...base, c('git', 'node', 'repo-read', false, 'fatal: cannot open'), c('codex', 'zsh-node', 'repo-read', null, '没能试：x')] });
  assert.deepEqual(lines, [
    '启动器自己：文件夹授权 ✓、进入项目目录 ✓',
    'zsh（启动器直接启动）：不用书签读项目：读不到（正常）',
    'Git（启动器 → Node）：读项目 ✗（fatal: cannot open）',
    'Codex（核对脚本：启动器 → zsh → Node）：读项目 ？（没能试：x）',
  ]);
});

test('后台诊断由 launchd 跑一次：临时任务只跑 diagnose、不定时；等到这一次的结果，最后卸掉、删掉 plist；交不给 launchd、等不到结果都照实说', t => {
  const plist = diagnosePlist({ exe: '/x/Billfold Launcher.app/Contents/MacOS/billfold-launcher', env: { BILLFOLD_SCOPE: 'held', CODEX_BIN: '/opt/a&b' }, log: '/tmp/d.log' });
  assert.match(plist, /<string>com\.billfold\.benefits\.diagnose<\/string>/);
  assert.match(plist, /<array>\s*<string>\/x\/Billfold Launcher\.app\/Contents\/MacOS\/billfold-launcher<\/string>\s*<string>diagnose<\/string>\s*<\/array>/);
  assert.match(plist, /<key>RunAtLoad<\/key>\s*<true\/>/);
  assert.ok(!/StartCalendarInterval|KeepAlive/.test(plist));
  assert.match(plist, /<string>\/opt\/a&amp;b<\/string>/);

  const logDir = tmp(t, 'billfold-diag-');
  const calls = [];
  let clock = Date.parse('2026-12-09T10:00:00Z');
  // 假 launchctl：bootstrap 时「启动器」写出诊断结果
  const fake = (result, bootstrap = 0) => (...args) => {
    calls.push(args[0]);
    if (args[0] === 'bootstrap') {
      assert.ok(fs.existsSync(args[2]) && /diagnose/.test(fs.readFileSync(args[2], 'utf8')));
      if (result) fs.writeFileSync(path.join(logDir, DIAG_FILE), JSON.stringify(result));
    }
    return { status: args[0] === 'bootstrap' ? bootstrap : 0, stderr: bootstrap ? 'Bootstrap failed: 5' : '' };
  };
  const o = { exe: '/x', env: {}, logDir, domain: 'gui/501', now: () => clock, sleep: ms => { clock += ms; }, timeoutMs: 5000, tmpDir: logDir };
  const good = { at: '2026-12-09T10:00:00Z', ok: true, context: 'background', checks: [] };
  const r = runDiagnose({ ...o, launchctl: fake(good) });
  assert.equal(r.code, 0);
  assert.equal(r.report.ok, true);
  assert.deepEqual(calls, ['bootout', 'bootstrap', 'bootout'], '先清掉旧的、跑完卸掉');
  assert.deepEqual(fs.readdirSync(logDir).filter(d => d.startsWith('billfold-diagnose-')), [], '等到结果的临时任务目录整个删掉了');
  // 结果文件是以前的：不算这一次
  fs.writeFileSync(path.join(logDir, DIAG_FILE), JSON.stringify({ ...good, at: '2026-12-08T10:00:00Z' }));
  const stale = runDiagnose({ ...o, launchctl: fake(null) });
  assert.equal(stale.report, null);
  assert.match(stale.msg, /没有诊断结果/);
  const kept = fs.readdirSync(logDir).filter(d => d.startsWith('billfold-diagnose-'));
  assert.equal(kept.length, 1, '没等到结果的留着 launchd 的输出');
  assert.deepEqual(fs.readdirSync(path.join(logDir, kept[0])).filter(f => f.endsWith('.plist')), [], '但 plist 删掉了（不会下次登录自己加载）');
  const blocked = runDiagnose({ ...o, launchctl: fake(null, 5) });
  assert.match(blocked.msg, /bootstrap 退出码 5/);
});

test('后台状态：完成的分有没有缺口；启动器自己的退出码（77 没拿到授权）说清楚', () => {
  const s = { runs: 2, lastExit: 3 };
  const week = '2026-12-07';
  assert.equal(statusText(launchStatus({ loaded: true, ...s, weekly: { week, finished: true, status: 'success' }, week }), s), '本周已完成，没有缺口（launchd 启动过 2 次，最近一次退出码 3）');
  assert.match(statusText(launchStatus({ loaded: true, ...s, weekly: { week, finished: true, status: 'partial' }, week }), s), /^本周已完成，有缺口/);
  assert.match(statusText(launchStatus({ loaded: true, runs: 1, lastExit: 77 }), { runs: 1, lastExit: 77 }), /启动失败.*77：启动器没拿到文件夹授权/);
  assert.equal(statusText(launchStatus({ loaded: true, state: 'running', runs: 1, lastExit: 77 }), s), '正在核对');
});

test('安装：要用启动器但它没准备好就不装（不写 plist）；准备好了 plist 由启动器启动', t => {
  const dir = tmp(t, 'billfold-inst-');
  const plist = path.join(dir, 'LaunchAgents', LABEL + '.plist');
  const now = new Date('2026-12-09T10:00:00Z');
  const last = { at: '2026-12-08T10:00:00Z', status: 'partial', scope: 'subset', run: 'r1', missing: [], expected: 1, shared: 0, testsPassed: true, resultsComplete: true, commit: 'abc', engine: 'codex' };
  const launchctl = (...a) => ({ status: 0, stdout: a[0] === 'print' ? `gui/501/${LABEL} = {\n\tstate = not running\n\tprogram = /x\n}` : '' });
  const o = { last, now, template: tpl, root: '/home/tester/Documents/billfold', plist, domain: 'gui/501', launchctl, engine: 'codex', bin: '/opt/codex', scope: 'held', dataDir: '/home/tester/Documents/billfold-data' };
  const no = install({ ...o, launcher: '/l/billfold-launcher', launcherCheck: { ok: false, why: '还没授权文件夹：node tools/benefits-install.mjs authorize' } });
  assert.equal(no.code, 1);
  assert.match(no.msg, /没装：还没授权文件夹/);
  assert.ok(!fs.existsSync(plist));
  const yes = install({ ...o, launcher: '/l/billfold-launcher', launcherCheck: { ok: true, why: '' } });
  assert.equal(yes.code, 0, yes.msg);
  assert.match(yes.msg, /由 Billfold Launcher 启动/);
  const written = fs.readFileSync(plist, 'utf8');
  assert.match(written, /<string>\/l\/billfold-launcher<\/string>\s*<string>run<\/string>/);
  assert.ok(!written.includes('/bin/zsh'));
});

test('Node 这一层的诊断：自己、它启动的 Git、Codex 一个个试；同步文件只查上游里有没有、不读内容；Codex 只跑 --version 和沙盒里的 wc', async t => {
  const { repo, data, codex, calls } = workspace(t);
  const checks = await backgroundChecks({ root: repo, dataDir: data, via: 'node', engine: 'codex', agent: codex });
  assert.deepEqual(checks.filter(c => c.ok !== true), [], JSON.stringify(checks.filter(c => c.ok !== true)));
  assert.deepEqual(checks.map(c => `${c.who}:${c.what}`), ['node:program-files', 'node:data-dir', 'node:data-git', 'git:found', 'git:repo-read', 'git:repo-status', 'git:data-read', 'git:data-upstream', 'git:data-file',
    'codex:found', 'codex:version', 'codex:repo-read', 'codex:data-read']);
  assert.ok(!JSON.stringify(checks).includes(SECRET), '私人记录的内容不进诊断结果');
  assert.deepEqual(fs.readFileSync(calls, 'utf8').trim().split('\n').map(l => l.split(' ')[0]), ['--version', 'sandbox', 'sandbox'], '不调用 exec（不开模型）');
  // 私人数据目录不存在、没有上游：照实写读不到
  const gone = await backgroundChecks({ root: repo, dataDir: path.join(data, 'missing'), via: 'node', engine: 'codex', agent: '' });
  assert.equal(gone.find(c => c.what === 'data-dir').ok, false);
  assert.equal(gone.find(c => c.who === 'git' && c.what === 'data-read').ok, false);
  assert.deepEqual(gone.find(c => c.who === 'codex'), { who: 'codex', via: 'node', what: 'found', ok: false, note: '找不到 codex' });
  // 沙盒里的 wc：读到了 / 读不到 / 没能试（外面已经套着沙盒，或者命令不认识）
  assert.deepEqual(sandboxResult({ status: 0, out: '  123 /x\n', err: '' }), { ok: true, note: '' });
  assert.equal(sandboxResult({ status: 1, out: '', err: 'wc: /x: open: Operation not permitted' }).ok, false);
  assert.equal(sandboxResult({ status: 71, out: '', err: 'sandbox-exec: sandbox_apply: Operation not permitted' }).ok, null);
  assert.equal(sandboxResult({ status: 2, out: '', err: "error: unrecognized subcommand 'sandbox'" }).ok, null);
  assert.equal(noteOf('fatal: x\nzsh:1: operation not permitted: /home/tester/Documents/a', '/home/tester'), 'zsh:1: operation not permitted: ~/Documents/a');
});

const swiftc = spawnSync('swiftc', ['--version'], { encoding: 'utf8' }).status === 0;

test('启动器本身（编译真的程序，临时目录）：没授权不启动脚本（77）；授权后只启动固定的核对脚本、退出码照它的、私人数据目录用书签里的；launchd 停任务时把 SIGTERM 转给脚本', { skip: !swiftc && '没有 swiftc（Xcode 命令行工具），编译不了启动器' }, async t => {
  const home = tmp(t, 'billfold-lhome-'), logDir = tmp(t, 'billfold-llog-');
  const paths = launcherPaths(os.homedir(), home);
  const b = buildLauncher({ paths });
  assert.equal(b.code, 0, b.msg);
  assert.equal(b.built, true);
  assert.equal(buildLauncher({ paths }).built, false, '源码没变不重新编译（重新编译会让授权失效）');
  const sig = spawnSync('codesign', ['-dv', '--entitlements', '-', paths.app], { encoding: 'utf8' });
  assert.match(sig.stderr + sig.stdout, /Identifier=com\.billfold\.launcher/);
  assert.match(sig.stderr + sig.stdout, /com\.apple\.security\.files\.bookmarks\.app-scope/);
  const env = { ...process.env, BILLFOLD_LAUNCHER_HOME: home, BILLFOLD_LOG_DIR: logDir, ZDOTDIR: home };
  const exe = (args, extra = {}) => spawnSync(paths.exe, args, { encoding: 'utf8', env: { ...env, ...extra } });
  assert.equal(exe(['echo', 'hi']).status, 64, '不接受别的命令');
  assert.equal(exe(['run', '--anything']).status, 64);
  const none = exe(['run']);
  assert.equal(none.status, 77);
  assert.match(none.stdout, /没有授权的文件夹/);
  assert.equal(JSON.parse(fs.readFileSync(path.join(logDir, LAUNCHER_LAST), 'utf8')).exit, 77);
  // authorize-paths 只给测试：没有 BILLFOLD_LAUNCHER_HOME 不认
  const w = tmp(t, 'billfold-lws-');
  const repo = path.join(w, 'billfold'), data = path.join(w, 'billfold-data'), out = path.join(w, 'ran.txt');
  fs.mkdirSync(path.join(repo, 'tools'), { recursive: true }); fs.mkdirSync(data);
  assert.equal(spawnSync(paths.exe, ['authorize-paths', '--repo', repo, '--data', data], { encoding: 'utf8', env: { ...process.env, BILLFOLD_LAUNCHER_HOME: '' } }).status !== 0, true);
  assert.equal(exe(['authorize-paths', '--repo', repo, '--data', data]).status, 0);
  const folders = JSON.parse(fs.readFileSync(paths.folders, 'utf8'));
  assert.equal(folders.repo.path, repo);
  assert.equal(folders.build, b.hash, '记下授权给的是哪一份启动器');
  // 假的核对脚本：记下参数、私人数据目录、SIGTERM 是不是默认处理，退出码 3（部分成功）
  fs.writeFileSync(path.join(repo, 'tools/benefits-update.sh'), `print -r -- "args=$# data=$BILLFOLD_DATA scope=$BILLFOLD_SCOPE" > "${out}"\nexit 3\n`);
  const ran = exe(['run'], { BILLFOLD_SCOPE: 'held', BILLFOLD_DATA: '/elsewhere' });
  assert.equal(ran.status, 3, ran.stdout + ran.stderr);
  assert.equal(fs.readFileSync(out, 'utf8').trim(), `args=0 data=${data} scope=held`);
  const last = JSON.parse(fs.readFileSync(path.join(logDir, LAUNCHER_LAST), 'utf8'));
  assert.deepEqual([last.exit, last.phase, last.build], [3, 'done', b.hash]);
  // 停任务：启动器收到 SIGTERM，脚本也收到（不是被忽略），收拾完退出
  fs.writeFileSync(path.join(repo, 'tools/benefits-update.sh'), `trap 'print got-term > "${out}"; exit 143' TERM\nprint started > "${out}"\nwhile true; do sleep 0.1; done\n`);
  const p = spawn(paths.exe, ['run'], { env, stdio: 'ignore' });
  for (let i = 0; i < 100 && !(fs.existsSync(out) && fs.readFileSync(out, 'utf8').includes('started')); i++) await new Promise(r => setTimeout(r, 50));
  p.kill('SIGTERM');
  const code = await new Promise(r => p.on('close', r));
  assert.equal(fs.readFileSync(out, 'utf8').trim(), 'got-term');
  assert.equal(code, 143);
});

test('启动器的诊断（编译真的程序，临时目录、假 Codex）：启动器自己、直接启动的 zsh / Node / Git / Codex、经核对脚本的 zsh → Node → Git、Codex 都试到；不读私人记录、不开模型', { skip: !swiftc && '没有 swiftc（Xcode 命令行工具），编译不了启动器' }, async t => {
  const home = tmp(t, 'billfold-dhome-'), logDir = tmp(t, 'billfold-dlog-');
  const paths = launcherPaths(os.homedir(), home);
  assert.equal(buildLauncher({ paths }).code, 0);
  const { repo, data, codex, calls } = workspace(t);
  const env = { ...process.env, BILLFOLD_LAUNCHER_HOME: home, BILLFOLD_LOG_DIR: logDir, ZDOTDIR: home, NODE_BIN: process.execPath, CODEX_BIN: codex, BILLFOLD_ENGINE: 'codex', BILLFOLD_SCOPE: 'held' };
  // 没授权：诊断照样写结果，说先授权
  assert.equal(spawnSync(paths.exe, ['diagnose'], { encoding: 'utf8', env }).status, 77);
  assert.equal(diagnoseVerdict(JSON.parse(fs.readFileSync(path.join(logDir, DIAG_FILE), 'utf8'))).kind, 'not-authorized');
  assert.equal(spawnSync(paths.exe, ['authorize-paths', '--repo', repo, '--data', data], { env }).status, 0);
  const r = spawnSync(paths.exe, ['diagnose'], { encoding: 'utf8', env, timeout: 120_000 });
  const report = JSON.parse(fs.readFileSync(path.join(logDir, DIAG_FILE), 'utf8'));
  assert.equal(r.status, 0, JSON.stringify(report.checks.filter(c => c.ok !== true)));
  assert.equal(report.ok, true);
  assert.equal(report.context, 'foreground', '不是 launchd 启动的要记下来（装的时候不算数）');
  const seen = new Set(report.checks.map(c => `${c.who}@${c.via}`));
  for (const k of ['launcher@self', 'zsh@launcher', 'node@launcher', 'git@launcher', 'codex@launcher', 'node@node', 'git@node', 'codex@node', 'node@zsh-node', 'git@zsh-node', 'codex@zsh-node']) assert.ok(seen.has(k), k);
  assert.ok(!fs.readFileSync(path.join(logDir, DIAG_FILE), 'utf8').includes(SECRET));
  assert.ok(fs.readFileSync(calls, 'utf8').trim().split('\n').every(l => /^(--version|sandbox -- \/usr\/bin\/wc -c )/.test(l)), '只跑 --version 和沙盒里的 wc');
  // 安装器读到的状态：授权的是这两个文件夹、这一份启动器；前台的诊断不能拿来装
  const st = launcherState({ paths, logDir });
  assert.equal(st.hash, sourceHash(fs.readFileSync(path.join(ROOT, 'tools/launcher/BillfoldLauncher.swift'), 'utf8')));
  assert.deepEqual([st.folders.repo, st.folders.data], [repo, data]);
  assert.match(launcherReady(st, { repo, data }).why, /不是 launchd 启动的/);
});
