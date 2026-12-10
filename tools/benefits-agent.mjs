// 核对助手的命令适配：统一的执行器仍负责锁、校验、测试和提交，助手只读官网、改资料、写结果。
// 默认 Codex；明确选 Claude 才调用它，不做静默回退。只查可执行文件位置，不读取登录凭据或改任何全局配置。
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

/** @typedef {'codex' | 'claude'} Engine */
/** @param {Record<string, string | undefined>} [env] @returns {Engine} */
export function selectedEngine(env = process.env) {
  const engine = env.BILLFOLD_ENGINE || 'codex';
  if (engine !== 'codex' && engine !== 'claude') throw new Error('BILLFOLD_ENGINE 只能是 codex 或 claude');
  return engine;
}
/**
 * launchd 的 PATH 可能很短；也识别 App 自带的 CLI，无需另装软件或改用户 PATH。
 * @param {Engine} engine @param {{ env?: Record<string, string | undefined>, home?: string, exists?: (p: string) => boolean }} [o]
 */
export function agentBinary(engine, { env = process.env, home = os.homedir(), exists = fs.existsSync } = {}) {
  const configured = env[engine === 'codex' ? 'CODEX_BIN' : 'CLAUDE_BIN'];
  const inPath = name => (env.PATH || '').split(path.delimiter).filter(Boolean).map(p => path.join(p, name));
  if (configured) {
    const p = configured.startsWith('~/') ? path.join(home, configured.slice(2)) : configured;
    return (path.isAbsolute(p) ? [p] : inPath(p)).find(exists) || '';
  }
  const candidates = engine === 'codex' ? [...inPath('codex'), path.join(home, '.local/bin/codex'), '/opt/homebrew/bin/codex', '/usr/local/bin/codex',
    '/Applications/Codex.app/Contents/Resources/codex', '/Applications/ChatGPT.app/Contents/Resources/codex-cli/bin/codex',
    path.join(home, 'Applications/ChatGPT.app/Contents/Resources/codex-cli/bin/codex')]
    : [...inPath('claude'), path.join(home, '.local/bin/claude')];
  return [...new Set(candidates)].find(exists) || '';
}
/** @param {Engine} engine */
export const agentName = engine => engine === 'codex' ? 'Codex' : 'Claude';
/** @param {Engine} engine */
export const agentChannel = engine => engine === 'codex' ? 'Codex 实时网页打开（live web search / open）' : 'Claude 的 WebFetch';
/**
 * Codex 用实时搜索/打开工具，不给 shell 直接联网权限，不关闭沙盒。
 * -a never 使无人值守任务在权限不足时直接失败，不能挂着等批准；不会授予额外权限。
 * json：让 Codex 把事件按 JSONL 输出（用量能分输入、缓存输入、输出）；默认不加——平常的输出只有「tokens used」合计，--json 的格式还没在真实 CLI 上验证过。
 * @param {Engine} engine @param {{ prompt: string, root: string, probe: boolean, turns?: number, tools?: string, json?: boolean }} o
 * @returns {string[]}
 */
export function agentArgs(engine, { prompt, root, probe, turns = 400, tools = '', json = false }) {
  if (engine === 'claude') return ['-p', prompt, ...(probe ? [] : ['--permission-mode', 'acceptEdits']), '--max-turns', String(turns), '--allowedTools', probe ? 'WebFetch' : tools];
  return ['--search', '-a', 'never', 'exec', '--sandbox', probe ? 'read-only' : 'workspace-write', '--ephemeral', '--color', 'never', ...(json ? ['--json'] : []), '-C', root, prompt];
}
/** 将同一份核对规则换成所选助手的工具叫法；业务范围、隐私规则、结果格式都不变。 @param {Engine} engine @param {string} prompt */
export function promptFor(engine, prompt) {
  if (engine === 'claude') return prompt;
  return prompt.replaceAll('Claude', 'Codex').replaceAll('WebFetch', '实时网页打开（open）').replaceAll('WebSearch', '实时网页搜索（search）');
}

/** 用量上限是账户状态，不是银行网站失败；只取可读的重试时间，不把原始错误里的链接和本机信息带进摘要。
 * @param {Engine} engine @param {{ err?: string, out?: string }} result
 * @returns {{ reason: string, usageLimited: true, retryHint: string } | null}
 */
export function usageFailure(engine, result) {
  const text = (result.err || '') + '\n' + (result.out || '');
  if (!/you[’']ve hit your usage limit|usage_limit_reached|insufficient_quota/i.test(text)) return null;
  const retryHint = ((/try again (?:at|after) ([^\r\n.]+)/i.exec(text) || [])[1] || '').trim().slice(0, 80);
  return { reason: `${agentName(engine)} 用量已达上限${retryHint ? `；日志提示可在 ${retryHint} 后重试` : '；恢复时间请查看账户 Usage 页面'}；本轮没有完成，请勿立即重复运行全部范围`, usageLimited: true, retryHint };
}

const num = (/** @type {unknown} */ v) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : 0);
/**
 * 助手 CLI 自己报告的用量（一次调用）。只认 CLI 实际会输出的格式，没有就是 null（不估算）：
 * - Codex 平常的输出：最后一行「tokens used」和一个数（本机 codex exec 打的是这样，只有合计，分不出输入、缓存、输出）；
 * - Codex 的 --json（JSONL 事件；usageDetail 打开时才加，还没在真实 CLI 上验证）：turn.completed 的 usage 里分 input_tokens、cached_input_tokens、output_tokens；
 * - Claude 的 --output-format json 才有 usage（执行器没用这个格式，所以一般是 null）。
 * 报告的是 tokens：不是套餐剩下多少，也不是费用
 * @param {Engine} engine @param {{ out?: string, err?: string }} result
 * @returns {{ total: number, input: number | null, cachedInput: number | null, output: number | null, source: string } | null}
 */
export function agentUsage(engine, result) {
  const text = (result.out || '') + '\n' + (result.err || '');
  /** @type {{ input: number, cachedInput: number, output: number } | null} */
  let sum = null;
  for (const line of text.split('\n')) {
    const l = line.trim();
    if (!l.startsWith('{') || !l.includes('usage')) continue;
    let j;
    try { j = JSON.parse(l); } catch { continue; }
    const u = j && (engine === 'codex' ? (j.type === 'turn.completed' ? j.usage : null) : (j.type === 'result' || j.usage ? j.usage : null));
    if (!u || typeof u !== 'object') continue;
    sum = sum || { input: 0, cachedInput: 0, output: 0 };
    sum.input += num(u.input_tokens) + (engine === 'claude' ? num(u.cache_creation_input_tokens) + num(u.cache_read_input_tokens) : 0);
    sum.cachedInput += num(engine === 'codex' ? u.cached_input_tokens : u.cache_read_input_tokens);
    sum.output += num(u.output_tokens);
  }
  // 分项里 input 已经包含缓存的那部分（OpenAI、Anthropic 都这样记）：合计 = 输入 + 输出
  if (sum) return { total: sum.input + sum.output, input: sum.input, cachedInput: sum.cachedInput, output: sum.output, source: engine + '-json' };
  if (engine === 'codex') {
    const m = [...text.matchAll(/tokens used[:\s]*([\d,]+)/gi)].pop();
    if (m) return { total: Number(m[1].replace(/,/g, '')), input: null, cachedInput: null, output: null, source: 'codex-text' };
  }
  return null;
}
/**
 * 助手说的话：Codex 的 --json 输出是一行行事件，回答在 agent_message 里（探测要读最后那一行）；不是事件的输出原样返回
 * @param {string} out
 */
export function agentText(out) {
  const texts = [];
  for (const line of String(out || '').split('\n')) {
    const l = line.trim();
    if (!l.startsWith('{')) continue;
    try {
      const j = JSON.parse(l);
      const item = j && j.item;
      if (j && j.type === 'item.completed' && item && item.type === 'agent_message' && typeof item.text === 'string') texts.push(item.text);
    } catch { /* 不是事件 */ }
  }
  return texts.length ? texts.join('\n') : String(out || '');
}
