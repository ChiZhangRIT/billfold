// 后台诊断里 Node 这一层（Billfold Launcher 的 diagnose 直接启动它，也经 tools/benefits-update.sh --diagnose 由 zsh 启动它）：
// 这个 Node 进程和它启动的 Git、Codex 能不能进项目、读程序文件、读 billfold-data 的 Git 信息。macOS 的隐私授权传不传给子进程不靠猜，一个个试。
// 不读私人记录：billfold.json 只查上游的提交里有没有这个文件（读目录树，不读内容）；不联网（不 fetch）；不启动模型（Codex 只跑 --version 和它沙盒里的 wc）。
// 输出一行 JSON：{ checks: [{ who, via, what, ok, note }] }，ok 是 null 的是没能试（不算读不到）
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { selectedEngine, agentBinary } from './benefits-agent.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
/** 后台核对要读的程序：脚本、提示词直接读；两个入口模块 import 一遍（连带资料库和别的工具模块） */
export const PROGRAM_FILES = ['tools/benefits-update.sh', 'tools/benefits-update.prompt.md'];
export const PROGRAM_MODULES = ['tools/benefits-weekly.mjs', 'tools/benefits-run.mjs'];
const TIMEOUT_MS = 45_000;

/** 权限挡住了（zsh 写小写的 operation not permitted） @param {string} text */
export const denies = text => /operation not permitted|permission denied/i.test(text);

/** 一行错误摘要（家目录写成 ~），不带命令的正常输出 @param {string} text @param {string} home */
export function noteOf(text, home = os.homedir()) {
  const lines = String(text || '').split('\n').map(l => l.trim()).filter(Boolean);
  return (lines.find(denies) || lines[0] || '').split(home).join('~').slice(0, 200);
}

/** Codex 沙盒里的 wc：读到了 / 读不到（权限）/ 没能试（沙盒本身起不来、命令不认识） @param {{ status: number | null, out: string, err: string }} r */
export function sandboxResult(r) {
  if (r.status === 0 && /^\s*\d+/.test(r.out)) return { ok: true, note: '' };
  // sandbox_apply 失败是外面已经套着沙盒（不是这次要试的）
  if (denies(r.err) && !/sandbox_apply/.test(r.err)) return { ok: false, note: r.err };
  return { ok: null, note: '没能试：' + (r.err || `退出码 ${r.status}`) };
}

/** @param {string} cmd @param {string[]} args @param {NodeJS.ProcessEnv} env */
function defaultRun(cmd, args, env) {
  const r = spawnSync(cmd, args, { encoding: 'utf8', cwd: os.homedir(), env, timeout: TIMEOUT_MS, killSignal: 'SIGKILL', stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 4 * 1024 * 1024 });
  const err = r.error ? (/** @type {any} */ (r.error).code === 'ETIMEDOUT' ? '超时（可能在等系统的权限对话框）' : r.error.message) : '';
  return { status: r.status, out: r.stdout || '', err: err || r.stderr || '' };
}
/** PATH 里的第一个 @param {string} name @param {string} [p] */
const which = (name, p = '') => p.split(path.delimiter).filter(Boolean).map(d => path.join(d, name)).find(f => { try { fs.accessSync(f, fs.constants.X_OK); return true; } catch { return false; } }) || '';

/**
 * 一个个试，结果按顺序返回（不抛错）
 * @param {{ root?: string, dataDir: string, via: string, engine?: string, agent?: string, env?: NodeJS.ProcessEnv, home?: string,
 *   run?: (cmd: string, args: string[], env: NodeJS.ProcessEnv) => { status: number | null, out: string, err: string }, importer?: (url: string) => Promise<any> }} o
 */
export async function backgroundChecks({ root = ROOT, dataDir, via, engine = 'codex', agent = '', env = process.env, home = os.homedir(), run = defaultRun, importer = u => import(u) }) {
  /** @type {{ who: string, via: string, what: string, ok: boolean | null, note: string }[]} */
  const checks = [];
  const add = (/** @type {string} */ who, /** @type {string} */ what, /** @type {boolean | null} */ ok, note = '') => checks.push({ who, via, what, ok, note: noteOf(note, home) });
  const tilde = (/** @type {string} */ p) => p.split(home).join('~');

  // Node 自己：读脚本和提示词，import 两个入口（连带资料库）；billfold-data 只打开目录、打开 .git/HEAD，不读内容
  try {
    for (const f of PROGRAM_FILES) fs.readFileSync(path.join(root, f));
    for (const m of PROGRAM_MODULES) await importer(pathToFileURL(path.join(root, m)).href);
    add('node', 'program-files', true);
  } catch (e) { add('node', 'program-files', false, /** @type {any} */ (e).message); }
  try {
    const d = fs.opendirSync(dataDir);
    try { d.readSync(); } finally { d.closeSync(); }
    add('node', 'data-dir', true);
  } catch (e) { add('node', 'data-dir', false, /** @type {any} */ (e).message); }
  try { fs.closeSync(fs.openSync(path.join(dataDir, '.git', 'HEAD'), 'r')); add('node', 'data-git', true); } catch (e) { add('node', 'data-git', false, /** @type {any} */ (e).message); }

  // Git：和正式核对一样从 PATH 找；只读本机的仓库信息，不 fetch
  const v = run('git', ['--version'], env);
  add('git', 'found', v.status === 0, v.status === 0 ? tilde(which('git', env.PATH)) : v.err);
  if (v.status === 0) {
    const top = run('git', ['-C', root, 'rev-parse', '--show-toplevel'], env);
    add('git', 'repo-read', top.status === 0, top.status === 0 ? '' : top.err);
    const st = run('git', ['-C', root, 'status', '--porcelain', '--untracked-files=no'], env);
    add('git', 'repo-status', st.status === 0, st.status === 0 ? (st.out.trim() ? '有没提交的修改（正式核对会停下）' : '') : st.err);
    const gd = run('git', ['-C', dataDir, 'rev-parse', '--git-dir'], env);
    add('git', 'data-read', gd.status === 0, gd.status === 0 ? '' : gd.err);
    const up = run('git', ['-C', dataDir, 'rev-parse', '--abbrev-ref', '--symbolic-full-name', '@{u}'], env);
    add('git', 'data-upstream', up.status === 0, up.status === 0 ? up.out.trim() : up.err);
    if (up.status === 0) {
      // 读目录树看文件在不在，不读文件内容
      const f = run('git', ['-C', dataDir, 'rev-parse', '--verify', '--quiet', '@{u}:billfold.json'], env);
      add('git', 'data-file', f.status === 0, f.status === 0 ? '' : '本机已取下的上游里没有 billfold.json');
    }
  }

  // 助手：找到、能运行；Codex 再用它自己的沙盒跑 wc 读一个程序文件和 .git/HEAD（它核对时跑的命令就是这样启动的）
  const name = engine === 'claude' ? 'claude' : 'codex';
  add(name, 'found', !!agent, agent ? tilde(agent) : `找不到 ${name}`);
  if (agent) {
    const ver = run(agent, ['--version'], env);
    add(name, 'version', ver.status === 0, ver.status === 0 ? '' : ver.err);
    if (name === 'codex') {
      for (const [what, file] of [['repo-read', path.join(root, 'tools/benefits-update.sh')], ['data-read', path.join(dataDir, '.git', 'HEAD')]]) {
        const s = sandboxResult(run(agent, ['sandbox', '--', '/usr/bin/wc', '-c', file], env));
        add(name, what, s.ok, s.note);
      }
    } else add(name, 'repo-read', null, 'Claude 读文件要启动模型才能试，这里不试');
  }
  return checks;
}

async function main(argv) {
  const via = argv[argv.indexOf('--via') + 1] || 'node';
  const dataDir = process.env.BILLFOLD_DATA || path.join(ROOT, '..', 'billfold-data');
  const engine = selectedEngine();
  const checks = await backgroundChecks({ dataDir, via, engine, agent: agentBinary(engine) });
  console.log(JSON.stringify({ checks }));
  return checks.some(c => c.ok === false) ? 1 : 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main(process.argv.slice(2)).then(code => { process.exitCode = code; }, e => { console.log(JSON.stringify({ checks: [{ who: 'node', via: 'node', what: 'run', ok: false, note: noteOf(e.message) }] })); process.exitCode = 1; });
