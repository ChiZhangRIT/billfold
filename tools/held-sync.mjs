// 后台核对开始前，从私人同步仓库取远端最新的 billfold.json（App 同步写的那一份）。
// 只 fetch 仓库实际配置的上游分支，再按提交只读取出这一个文件：不 checkout、不 merge、不 reset、不 clean，
// 用户正在用的工作区（包括没提交的修改、没跟踪的文件）一点不动。上游分支照仓库的设置（branch.<当前分支>.remote / merge），不写死 main。
// Git 不等交互式登录（关掉终端提示和 askpass，ssh 用批处理模式），整个过程有总时限；取不到就明说取不到，
// 不拿本机工作区里的旧文件当成最新的。取到的数据只交给调用的地方提取产品关联，这里不写任何文件、不打印 Git 的原始输出（可能带远端地址）。
import { spawnSync } from 'node:child_process';

export const SYNC_FILE = 'billfold.json';
export const FETCH_TIMEOUT_MS = 60_000;

/** 取不到的原因（给记录写的话，不带 Git 的原始输出） */
export const WHY = Object.freeze({
  'not-repo': '私人同步目录不是 Git 仓库',
  'no-upstream': '同步仓库的当前分支没有设置远端上游分支',
  timeout: '取远端超时',
  'fetch-failed': '取远端失败（没联网、没有凭据或远端不可用；后台不会等登录）',
  'missing-file': `远端最新提交里没有 ${SYNC_FILE}`,
  'bad-json': `远端的 ${SYNC_FILE} 读不出来`,
});

/**
 * 后台 Git 的环境：不弹终端提示、不调 askpass（有存好的凭据照样用，没有就直接失败），ssh 批处理模式加连接时限
 * （用户自己设了 ssh 命令的不改，免得用错钥匙）
 * @param {NodeJS.ProcessEnv} base @param {boolean} hasSshCommand 仓库或全局设了 core.sshCommand
 */
export function gitEnv(base = process.env, hasSshCommand = false) {
  const env = { ...base, GIT_TERMINAL_PROMPT: '0', GIT_ASKPASS: '/usr/bin/false', SSH_ASKPASS: '/usr/bin/false', SSH_ASKPASS_REQUIRE: 'never', GCM_INTERACTIVE: 'never' };
  delete env.DISPLAY;
  if (!base.GIT_SSH_COMMAND && !hasSshCommand) env.GIT_SSH_COMMAND = 'ssh -o BatchMode=yes -o ConnectTimeout=20';
  return env;
}

/**
 * 远端最新的 billfold.json：fetch 上游分支（fetch: false 时只读本机已经取下来的那一份，不联网），按提交读出文件、解析。
 * → { ok: true, sha, upstream, data } 或 { ok: false, why }（why 是 WHY 的键）
 * @param {{ dir: string, file?: string, timeoutMs?: number, fetch?: boolean, gitBin?: string, env?: NodeJS.ProcessEnv }} o
 */
export function latestSync({ dir, file = SYNC_FILE, timeoutMs = FETCH_TIMEOUT_MS, fetch = true, gitBin = 'git', env = process.env }) {
  const deadline = Date.now() + timeoutMs;
  let runEnv = gitEnv(env);
  /** @param {string[]} args */
  const git = args => {
    const left = deadline - Date.now();
    if (left <= 0) return { code: null, out: '', timedOut: true };
    const r = spawnSync(gitBin, ['-C', dir, ...args], { env: runEnv, encoding: 'utf8', timeout: left, killSignal: 'SIGKILL', maxBuffer: 64 * 1024 * 1024 });
    const timedOut = (r.error && /** @type {any} */ (r.error).code === 'ETIMEDOUT') || r.signal === 'SIGKILL';
    return { code: r.status, out: String(r.stdout || ''), timedOut };
  };
  const fail = (/** @type {keyof typeof WHY} */ why) => ({ ok: false, why });
  const inside = git(['rev-parse', '--is-inside-work-tree']);
  if (inside.timedOut) return fail('timeout');
  if (inside.code !== 0 || inside.out.trim() !== 'true') return fail('not-repo');
  // 上游照仓库的设置：当前分支的 remote 和 merge（同步仓库可能不叫 main）
  const branch = git(['symbolic-ref', '--quiet', '--short', 'HEAD']);
  if (branch.timedOut) return fail('timeout');
  if (branch.code !== 0 || !branch.out.trim()) return fail('no-upstream');
  const b = branch.out.trim();
  const remote = git(['config', '--get', `branch.${b}.remote`]).out.trim();
  const merge = git(['config', '--get', `branch.${b}.merge`]).out.trim();
  if (!remote || remote === '.' || !merge.startsWith('refs/heads/')) return fail('no-upstream');
  const u = git(['rev-parse', '--symbolic-full-name', '@{u}']);
  if (u.timedOut) return fail('timeout');
  // 还没取过时 @{u} 认不出：照常见的写法放进 refs/remotes/<remote>/<分支>
  const tracking = u.code === 0 && u.out.trim().startsWith('refs/remotes/') ? u.out.trim() : `refs/remotes/${remote}/${merge.slice('refs/heads/'.length)}`;
  if (fetch) {
    runEnv = gitEnv(env, git(['config', '--get', 'core.sshCommand']).code === 0);
    // 只更新这一个远端跟踪分支：不写 FETCH_HEAD、不取标签和子模块、不顺手做 gc / maintenance；网速卡住的 HTTP 也会断开
    const f = git(['-c', 'gc.auto=0', '-c', 'maintenance.auto=false', '-c', 'credential.interactive=never', '-c', 'http.lowSpeedLimit=1000', '-c', 'http.lowSpeedTime=20',
      'fetch', '--quiet', '--no-tags', '--no-recurse-submodules', '--no-write-fetch-head', remote, `+${merge}:${tracking}`]);
    if (f.timedOut) return fail('timeout');
    if (f.code !== 0) return fail('fetch-failed');
  }
  const sha = git(['rev-parse', '--verify', '--quiet', `${tracking}^{commit}`]);
  if (sha.timedOut) return fail('timeout');
  if (sha.code !== 0) return fail(fetch ? 'fetch-failed' : 'no-upstream');
  const blob = git(['cat-file', 'blob', `${sha.out.trim()}:${file}`]);
  if (blob.timedOut) return fail('timeout');
  if (blob.code !== 0) return fail('missing-file');
  try {
    return { ok: true, sha: sha.out.trim(), upstream: tracking.replace(/^refs\/remotes\//, ''), data: JSON.parse(blob.out) };
  } catch (e) { return fail('bad-json'); }
}
