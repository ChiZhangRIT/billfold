// 核对助手适配：测试用编的路径、网址、记录，不启动真实模型、不联网、不读私人文件。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { selectedEngine, agentBinary, agentArgs, promptFor, usageFailure, agentUsage, agentText } from '../tools/benefits-agent.mjs';
import { probePrompt, probeFailed, runChild } from '../tools/benefits-run.mjs';
import { canInstall, plistFor } from '../tools/benefits-install.mjs';
import fs from 'node:fs';

test('助手明确选择：默认 Codex，Claude 是显式备选；拼错不默默换助手', () => {
  assert.equal(selectedEngine({}), 'codex');
  assert.equal(selectedEngine({ BILLFOLD_ENGINE: 'claude' }), 'claude');
  assert.throws(() => selectedEngine({ BILLFOLD_ENGINE: 'other' }), /只能是/);
});

test('寻找 CLI：支持终端 PATH、App 自带位置和显式路径；显式路径错了不回退到另一份程序', () => {
  const home = '/tmp/made-up-home';
  const found = new Set(['/tmp/bin/codex', '/Applications/ChatGPT.app/Contents/Resources/codex-cli/bin/codex', path.join(home, 'local/codex')]);
  const exists = p => found.has(p);
  assert.equal(agentBinary('codex', { env: { PATH: '/tmp/bin' }, home, exists }), '/tmp/bin/codex');
  assert.equal(agentBinary('codex', { env: { PATH: '' }, home, exists }), '/Applications/ChatGPT.app/Contents/Resources/codex-cli/bin/codex');
  assert.equal(agentBinary('codex', { env: { CODEX_BIN: '~/local/codex' }, home, exists }), path.join(home, 'local/codex'));
  assert.equal(agentBinary('codex', { env: { CODEX_BIN: '/tmp/missing', PATH: '/tmp/bin' }, home, exists }), '');
  assert.equal(agentBinary('claude', { env: { CLAUDE_BIN: '/tmp/bin/claude' }, home, exists: p => p === '/tmp/bin/claude' }), '/tmp/bin/claude');
});

test('Codex 探测只读、正式核对可写工作区、两者都用实时网页且不关闭沙盒；参数保持独立，不经 shell 拼接', () => {
  const o = { prompt: '编的提示词 $(unused) with spaces', root: '/tmp/made up repo', probe: true };
  const probe = agentArgs('codex', o), check = agentArgs('codex', { ...o, probe: false });
  assert.equal(probe[probe.indexOf('--sandbox') + 1], 'read-only');
  assert.equal(check[check.indexOf('--sandbox') + 1], 'workspace-write');
  for (const a of [probe, check]) {
    assert.ok(a.includes('--search') && a.includes('--ephemeral'));
    assert.equal(a[a.indexOf('-a') + 1], 'never');
    assert.equal(a[a.indexOf('-C') + 1], o.root);
    assert.equal(a.at(-1), o.prompt);
    assert.doesNotMatch(a.join(' '), /danger-full-access|bypass|ignore-rules|ignore-user-config|--trust/);
  }
  assert.ok(agentArgs('claude', { ...o, tools: 'Read' }).includes('WebFetch'));
});

test('同一份核对规则按助手使用自己的工具；Codex 不把启动失败说成银行网站被拦', () => {
  const text = 'Claude 用 WebFetch 打开，WebSearch 找出处；用户持有哪些卡、几张不要写进任何文件。';
  assert.equal(promptFor('claude', text), text);
  const codex = promptFor('codex', text);
  assert.match(codex, /Codex 用\s*实时网页打开/);
  assert.match(codex, /用户持有哪些卡、几张不要写进任何文件/);
  assert.doesNotMatch(probePrompt(['https://example.com/card'], 'made-up-run', 'codex'), /WebFetch/);
  const r = probeFailed({ known: true, open: [] }, { code: 1, timedOut: false, err: 'in-process app-server client: Operation not permitted' }, 'codex');
  assert.equal(r.status, 'failed');
  assert.match(r.reason, /进程初始化或本机权限失败/);
  assert.doesNotMatch(r.reason, /允许列表里没有/);
});

test('安装凭证绑定助手：不能用旧 Claude 成功记录安装 Codex；新加的网站也必须在本次实际读到的名单里', () => {
  const full = { engine: 'codex', at: '2026-12-07T08:00:00Z', status: 'partial', scope: 'all', complete: true, missing: [], run: 'made-up-run', hosts: ['example.com'], blockedHosts: [], readHosts: ['example.com'], unreadHosts: [] };
  const now = new Date('2026-12-07T09:00:00Z');
  assert.equal(canInstall(full, now, { engine: 'codex', requiredHosts: ['example.com'] }).ok, true);
  assert.match(canInstall({ ...full, engine: 'claude' }, now, { engine: 'codex' }).why, /切换助手后/);
  const { engine, ...old } = full;
  assert.equal(canInstall(old, now, { engine: 'codex' }).ok, false);
  assert.equal(canInstall(old, now, { engine: 'claude' }).ok, true);
  assert.match(canInstall(full, now, { engine: 'codex', requiredHosts: ['new.example.com'] }).why, /尚未.*实际读到/);
  const tpl = fs.readFileSync(new URL('../tools/com.billfold.benefits.plist', import.meta.url), 'utf8');
  const plist = plistFor(tpl, '/tmp/made-up-repo', { engine: 'codex', bin: '/tmp/Code & Test/codex' });
  assert.match(plist, /<key>BILLFOLD_ENGINE<\/key>\s*<string>codex<\/string>/);
  assert.match(plist, /<key>CODEX_BIN<\/key>\s*<string>\/tmp\/Code &amp; Test\/codex<\/string>/);
  assert.doesNotMatch(plist, /__ENGINE__|__BIN__|__BIN_ENV__/);
});

test('中断执行器时助手进程组也停止，不留下持续写入文件的后台子进程', async () => {
  const { spawn } = await import('node:child_process');
  const { once } = await import('node:events');
  const os = await import('node:os');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'billfold-cancel-'));
  const mark = path.join(dir, 'heartbeat'), pidFile = path.join(dir, 'pid'), driverFile = path.join(dir, 'driver.mjs');
  const work = `const fs=require('node:fs'); fs.writeFileSync(${JSON.stringify(pidFile)},String(process.pid)); setInterval(()=>fs.appendFileSync(${JSON.stringify(mark)},'x'),20);`;
  fs.writeFileSync(driverFile, `import fs from 'node:fs'; import {runChild} from ${JSON.stringify(new URL('../tools/benefits-run.mjs', import.meta.url).href)}; const log=fs.createWriteStream(${JSON.stringify(path.join(dir, 'log'))}); const r=await runChild(process.execPath,['-e',${JSON.stringify(work)}],30000,log); log.end(); console.log(JSON.stringify({cancelled:r.cancelled,code:r.code}));`);
  const driver = spawn(process.execPath, [driverFile], { stdio: ['ignore', 'pipe', 'pipe'] });
  let output = ''; driver.stdout.on('data', b => output += b.toString());
  const done = once(driver, 'exit');
  const deadline = setTimeout(() => driver.kill('SIGKILL'), 6000);
  try {
    for (let i=0;i<100 && !fs.existsSync(mark);i++) await new Promise(r => setTimeout(r,20));
    assert.ok(fs.existsSync(mark), '助手已开始实际写入');
    driver.kill('SIGINT');
    await done;
    assert.deepEqual(JSON.parse(output.trim()), { cancelled: true, code: 130 });
    const size = fs.statSync(mark).size;
    await new Promise(r => setTimeout(r,100));
    assert.equal(fs.statSync(mark).size,size,'执行器退出后没有残留助手继续写入');
  } finally {
    clearTimeout(deadline);
    driver.kill('SIGKILL');
    if(fs.existsSync(pidFile))try {process.kill(-Number(fs.readFileSync(pidFile,'utf8')),'SIGKILL');}catch{}
    fs.rmSync(dir,{recursive:true,force:true});
  }
});

test('用量上限与网页失败分开：显示原始错误提示的重试时间，不因获准网址为零而误报网络被拦', () => {
  const error = { err: 'ERROR: You’ve hit your usage limit. Visit https://example.com/account or try again at 7:40 PM.\n', out: '' };
  const limit = usageFailure('codex', error);
  assert.equal(limit.usageLimited, true);
  assert.equal(limit.retryHint, '7:40 PM');
  assert.match(limit.reason, /Codex 用量已达上限/);
  assert.doesNotMatch(limit.reason, /https:\/\//);
  const p = probeFailed({ known: true, open: [] }, { ...error, code: 1, timedOut: false }, 'codex');
  assert.equal(p.status, 'failed');
  assert.match(p.reason, /用量已达上限/);
  assert.doesNotMatch(p.reason, /网络被拦/);
  assert.match(usageFailure('claude', { out: "You've hit your usage limit" }).reason, /Claude 用量已达上限/);
  assert.equal(usageFailure('codex', { err: 'HTTP 403 Forbidden' }), null);
  assert.equal(usageFailure('codex', { err: 'Operation not permitted' }), null);
});

test('长 stderr 末尾的额度错误仍能被识别；缓存有界，不只保留日志开头', async () => {
  const { Writable } = await import('node:stream');
  const log = new Writable({ write(_chunk, _encoding, done) { done(); } });
  const code = "process.stderr.write('x'.repeat(130000)); process.stderr.write(\"\\nERROR: You've hit your usage limit. Try again at 7:40 PM.\\n\"); process.exitCode=1;";
  const result = await runChild(process.execPath, ['-e', code], 5000, log);
  log.end();
  assert.equal(result.code, 1);
  assert.ok(result.err.length <= 100000);
  assert.equal(usageFailure('codex', result).retryHint, '7:40 PM');
});

test('用量：只认 CLI 实际会输出的——Codex 平常只报「tokens used」合计（分不出输入、缓存、输出）；--json 的 turn.completed 才分项；没报告就是 null，不估算', () => {
  assert.deepEqual(agentUsage('codex', { out: 'codex\n回答\n', err: 'tokens used\n22,046\n' }), { total: 22046, input: null, cachedInput: null, output: null, source: 'codex-text' });
  assert.deepEqual(agentUsage('codex', { out: 'tokens used: 1,500\nmore\ntokens used: 2,000' }).total, 2000, '同一次只认最后一句');
  const jsonl = ['{"type":"thread.started","thread_id":"x"}', '{"type":"turn.completed","usage":{"input_tokens":1000,"cached_input_tokens":600,"output_tokens":120}}',
    '{"type":"turn.completed","usage":{"input_tokens":500,"cached_input_tokens":0,"output_tokens":30}}'].join('\n');
  assert.deepEqual(agentUsage('codex', { out: jsonl }), { total: 1650, input: 1500, cachedInput: 600, output: 150, source: 'codex-json' }, '输入里已经包含缓存的那部分：合计 = 输入 + 输出');
  assert.equal(agentUsage('codex', { out: '没有用量', err: '' }), null);
  assert.equal(agentUsage('claude', { out: 'tokens used 5' }), null, 'Claude 的纯文本输出没有用量');
  // --json 时探测的回答在 agent_message 里
  const ev = JSON.stringify({ type: 'item.completed', item: { id: 'i', type: 'agent_message', text: 'BILLFOLD_PROBE {"run":"r"}' } });
  assert.equal(agentText(ev + '\n{"type":"turn.completed","usage":{}}'), 'BILLFOLD_PROBE {"run":"r"}');
  assert.equal(agentText('平常的输出\nBILLFOLD_PROBE x'), '平常的输出\nBILLFOLD_PROBE x');
  // --json 默认不加（还没在真实 CLI 上验证）；打开了才加，在 -C 前面
  const plain = agentArgs('codex', { prompt: 'p', root: '/r', probe: false });
  assert.equal(plain.includes('--json'), false);
  const json = agentArgs('codex', { prompt: 'p', root: '/r', probe: false, json: true });
  assert.deepEqual(json.slice(json.indexOf('--json'), json.indexOf('--json') + 3), ['--json', '-C', '/r']);
});
