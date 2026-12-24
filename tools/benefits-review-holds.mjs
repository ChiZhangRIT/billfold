// @ts-check
// 暂停的是已明确取证边界的事实，不是整张卡；日程、预算和普通政策复核保持独立。
import { readFileSync } from 'node:fs';
import { isDay } from '../src/core/days.js';

/** @typedef {{ id: string, entity: string, since: string, topic: string, reason: string, resume: string, open: { what: string, why: string }, coverageNames: string[], sources: string[], released?: { at: string, url: string, note: string } }} ReviewHold */

/** 配置错误不能被当成「没有暂停项」。@param {any} rows @returns {string[]} */
export function holdProblems(rows) {
  if (!Array.isArray(rows)) return ['暂停清单必须是数组'];
  const seen = new Set();
  return rows.flatMap((h, i) => {
    const bad = [];
    if (!h || typeof h !== 'object') return [`暂停项 ${i} 不是对象`];
    for (const k of ['id', 'entity', 'topic', 'reason', 'resume']) if (typeof h[k] !== 'string' || !h[k].trim()) bad.push(`${i} 缺少 ${k}`);
    if (seen.has(h.id)) bad.push(`${i} id 重复`);
    seen.add(h.id);
    if (!/^(card|program|issuer|deposit|merchant):[a-zA-Z0-9_-]+$/.test(h.entity)) bad.push(`${i} entity 不合法`);
    if (!isDay(h.since)) bad.push(`${i} since 不合法`);
    const what = String(h.open?.what || '');
    const allowedWhat = String(h.entity).startsWith('card:') ? /^(coverage|fee|name|bank|earn|redeem|(?:benefit|who|goal):[A-Za-z0-9_-]+)$/ : /^(coverage|name|bank|apy|terms|redeem|partners|expiry|promo|accept|rule:\d+|channel:[A-Za-z0-9_-]+)$/;
    if (!allowedWhat.test(what) || !['unclear', 'partial', 'conflict'].includes(h.open?.why)) bad.push(`${i} open 不合法`);
    if (!Array.isArray(h.coverageNames) || h.coverageNames.some(x => typeof x !== 'string' || !x.trim())) bad.push(`${i} coverageNames 不合法`);
    // 没绑定的暂停项拦不住自动批次删改相关事实；实体第一次建清单时还会卡在结构测试，而批次又不能改 tools/，只能人工解开
    else if (!h.coverageNames.length) bad.push(`${i} coverageNames 不能为空：先在核对清单里写好对应的未确认事实再登记暂停`);
    if (!Array.isArray(h.sources) || !h.sources.length || h.sources.some(x => typeof x !== 'string' || !x.startsWith('https://'))) bad.push(`${i} sources 不合法`);
    if (h.released && (!isDay(h.released.at) || h.released.at < h.since || !/^https:\/\//.test(h.released.url || '') || typeof h.released.note !== 'string' || !h.released.note.trim())) bad.push(`${i} 解除暂停必须有日期、公开证据网址和说明`);
    return bad;
  });
}

/** @type {ReviewHold[]} */
export const REVIEW_HOLDS = JSON.parse(readFileSync(new URL('./benefits-review-holds.json', import.meta.url), 'utf8'));
const problems = holdProblems(REVIEW_HOLDS);
if (problems.length) throw new Error(problems.join('；'));
// 助手只能改资料，暂停配置在 tools 下，自动批次的改动白名单不允许解除它。
for (const h of REVIEW_HOLDS) { Object.freeze(h.open); Object.freeze(h.coverageNames); Object.freeze(h.sources); if (h.released) Object.freeze(h.released); Object.freeze(h); }
Object.freeze(REVIEW_HOLDS);

/** 合法的解除记录、而且 day 那天已经生效（解除日当天起）：解除日期、公开网址、说明缺一样都不算解除 @param {ReviewHold} h @param {string} day */
export const releasedOn = (h, day) => !!h.released && isDay(h.released.at) && h.released.at >= h.since && h.released.at <= day
  && /^https:\/\//.test(h.released.url || '') && typeof h.released.note === 'string' && !!h.released.note.trim();

/**
 * 暂停配置和核对清单对得上（day 那天）：没解除的（含还没开始、以后才解除的）绑定的每一项都要在清单里、还是 unconfirmed；
 * 合法解除以后不再拦——执行器那天起也不保护这一项，正常补证把它确认、改写都行，解除记录留在配置里备查
 * @param {any} coverage @param {string} day @param {readonly ReviewHold[]} [holds] @returns {string[]}
 */
export function bindingProblems(coverage, day, holds = REVIEW_HOLDS) {
  return holds.flatMap(h => (releasedOn(h, day) ? [] : h.coverageNames.flatMap(name => (coverage?.[h.entity]?.items || []).some((/** @type {any} */ x) => x.name === name && x.status === 'unconfirmed')
    ? [] : [`${h.id}：暂停配置须绑定实际存在的未确认事实（${name}）`])));
}

/** @param {string} entity @param {string} day @param {readonly ReviewHold[]} [holds] */
export function holdsFor(entity, day, holds = REVIEW_HOLDS) {
  const key = entity.includes(':') ? entity : 'card:' + entity;
  return holds.filter(h => h.entity === key && h.since <= day && (!h.released || h.released.at > day));
}

/** 给两种执行模式同一份规则；不靠「七天冷却」表示长期暂停。@param {string[]} ids @param {string} day @param {readonly ReviewHold[]} [holds] */
export function reviewHoldBrief(ids, day, holds = REVIEW_HOLDS) {
  const selected = [...new Set(ids)].flatMap(id => holdsFor(id, day, holds));
  if (!selected.length) return '';
  return ['## 已暂停重复取证的具体缺口',
    '以下仅暂停指定事实。不要为这些缺口搜索、重试旧页、登录或索取私人通知；同一实体的其他持续政策仍正常核对，同一来源可为其他事实正常读取。暂停没有按天自动到期。',
    '保留现有资料限制、未确认清单和 open，不把暂停写成核实成功。若正常核对其他政策时顺带发现新证据，只在 CATALOG_LOG 报告，交人工审阅证据并解除配置后才关闭缺口。',
    ...selected.map(h => `- ${h.entity} / ${h.id}：${h.topic}。原因：${h.reason}。恢复条件：${h.resume}。结果须保留 ${h.open.what}（${h.open.why}）；核对清单里「${h.coverageNames.join('」「')}」整条原样保留（不删、不改名、不改状态，备注、出处等字段也不改；重写整份清单时也一样）。`)].join('\n');
}

/** status 只读配置，不改排班，也不把「暂停」算成功。@param {string[]} ids @param {string} day @param {readonly ReviewHold[]} [holds] */
export function reviewHoldLines(ids, day, holds = REVIEW_HOLDS) {
  const selected = [...new Set(ids)].flatMap(id => holdsFor(id, day, holds));
  return selected.length ? [
    `逐缺口暂停配置：${selected.length} 项（只暂停指定事实，其他政策照常；保留待确认，不算核实成功；后台使用已提交版本）`,
    ...selected.map(h => `  ${h.entity}：${h.topic}；恢复条件：${h.resume}`),
  ] : [];
}

/** 自动批次不得悄悄删除／确认暂停事实；名称变化也须人工审阅。@param {any} before @param {any} after @param {string[]} ids @param {string} day @param {readonly ReviewHold[]} [holds] */
export function heldCoverageProblems(before, after, ids, day, holds = REVIEW_HOLDS) {
  return [...new Set(ids)].flatMap(id => holdsFor(id, day, holds).flatMap(h => h.coverageNames.flatMap(name => {
    const old = (before[h.entity]?.items || []).filter(x => x.name === name);
    if (!old.length) return [`${h.entity} 的暂停事实 ${h.id} 在起始清单中不存在；须人工核对暂停配置`];
    const now = (after[h.entity]?.items || []).filter(x => x.name === name);
    return JSON.stringify(old) === JSON.stringify(now) ? [] : [`${h.entity} 的暂停事实 ${h.id} 被改动；须人工审阅并解除暂停`];
  })));
}
