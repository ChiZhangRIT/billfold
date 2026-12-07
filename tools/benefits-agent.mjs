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
 * @param {Engine} engine @param {{ prompt: string, root: string, probe: boolean, turns?: number, tools?: string }} o
 * @returns {string[]}
 */
export function agentArgs(engine, { prompt, root, probe, turns = 400, tools = '' }) {
  if (engine === 'claude') return ['-p', prompt, ...(probe ? [] : ['--permission-mode', 'acceptEdits']), '--max-turns', String(turns), '--allowedTools', probe ? 'WebFetch' : tools];
  return ['--search', '-a', 'never', 'exec', '--sandbox', probe ? 'read-only' : 'workspace-write', '--ephemeral', '--color', 'never', '-C', root, prompt];
}
/** 将同一份核对规则换成所选助手的工具叫法；业务范围、隐私规则、结果格式都不变。 @param {Engine} engine @param {string} prompt */
export function promptFor(engine, prompt) {
  if (engine === 'claude') return prompt;
  return prompt.replaceAll('Claude', 'Codex').replaceAll('WebFetch', '实时网页打开（open）').replaceAll('WebSearch', '实时网页搜索（search）');
}
