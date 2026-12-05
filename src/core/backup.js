// @ts-check
// 备份（设置 → 备份与恢复）：一个 JSON 文件 billfold-backup-YYYYMMDD.json = { app:'billfold', v:2, kind:'backup', exportedAt, state }（v 是 store.js 的 DATA_V）。
// state 就是整份同步的数据（data 里的 cards、accounts、usage、vouchers，settings、settingsAt）：没有同步令牌，也没有本机设置
// （billfold.local：语言、外观、各页面的看法）。「最近删除」里的卡和账户也在里面（软删除的记录照样是数据）。
// 恢复 = 逐条合并（state.js 的 mergeIn：每条取较新的，备份里没有的不删），页面先确认（说里面有几张卡、几个账户、几笔福利），再说改了几条。
// 读的时候认所有 { app:'billfold', v:1 或 2, state } 形状的文件（store.js 的 fileProblem）：备份、出错时下载的原始数据、
// 恢复页下载的原始数据、同步仓库里的 billfold.json 都能拿来恢复。
import { normalizeState, fileProblem, live, DATA_V } from './store.js';
import { ymd, daysAgo } from './dates.js';
import { isObj, str } from './util.js';

/** @typedef {import('./store.js').State} State */
/** @typedef {{ cards: number, accounts: number, usage: number }} BackupCounts */

/** 读备份出错：code 是 backup.err.<code> 的后半（notJson 读不出来、notApp 不是钱夹的、newer 新版写的、bad 缺东西） */
export class BackupError extends Error {
  /** @param {string} code */
  constructor(code) { super(code); this.code = code; }
}

/** billfold-backup-20261203.json（本机日期；.gitignore 排除了 billfold*.json，放在仓库目录里也不会被提交） @param {Date} [date] */
export const backupFileName = (date = new Date()) => `billfold-backup-${ymd(date)}.json`;

/** 备份文件的内容（字符串）。只放同步的数据：令牌和本机设置在 billfold.local，不在 state 里 @param {State} state @param {Date} [now] */
export function buildBackup(state, now = new Date()) {
  const s = normalizeState(state);
  return JSON.stringify({ app: 'billfold', v: DATA_V, kind: 'backup', exportedAt: now.toISOString(), state: { app: s.app, v: s.v, data: s.data, settings: s.settings, settingsAt: s.settingsAt } }, null, 1);
}

/** 隔多少天没备份就提醒（和 PickNest、Babble 一样：设置里那句「上次备份」变成琥珀色） */
export const BACKUP_STALE_DAYS = 30;
/**
 * 这台设备上次备份是几天前（billfold.local 的 lastBackupAt）→ { days: 0 今天 / n 天前 / null 还没备份过, stale: 要不要提醒 }
 * @param {unknown} lastAt @param {number} [now]
 */
export function backupAge(lastAt, now = Date.now()) {
  const days = Number(lastAt) > 0 ? daysAgo(lastAt, now) : null;
  return { days, stale: days == null || days >= BACKUP_STALE_DAYS };
}

/**
 * 看得见的有几样（确认框里说「备份里有 5 张卡、3 个账户、12 笔福利记录」）：没删除的卡（关掉的卡也算：照样在列表里）、没删除的账户、
 * 没删除的卡上记的福利（记的每一笔和一张张的券都算「福利记录」）——删掉的卡上的那几笔没有删，只是跟着卡藏起来（恢复卡时一起回来），不算看得见的
 * @param {State} state @returns {BackupCounts}
 */
export function backupCounts(state) {
  const cards = live(state, 'cards');
  const shown = new Set(cards.map(c => c.id));
  const onShown = (/** @type {string} */ col) => live(state, col).filter(u => shown.has(u.card)).length;
  return { cards: cards.length, accounts: live(state, 'accounts').length, usage: onShown('usage') + onShown('vouchers') };
}

/**
 * 读一个备份文件（文字）→ { state（整理过的）, exportedAt（毫秒，没写 → null）, kind, counts }。读不出来、不是钱夹的抛 BackupError
 * @param {unknown} text
 * @returns {{ state: State, exportedAt: number | null, kind: string, counts: BackupCounts }}
 */
export function readBackup(text) {
  let d = null;
  try { d = JSON.parse(str(text).replace(/^\uFEFF/, '')); } catch (e) { throw new BackupError('notJson'); }
  const p = fileProblem(d);
  if (p) throw new BackupError(p);
  const state = normalizeState(d.state);
  const at = Date.parse(isObj(d) ? str(d.exportedAt || d.savedAt) : '');
  return { state, exportedAt: Number.isFinite(at) ? at : null, kind: str(d.kind) || 'sync', counts: backupCounts(state) };
}
