// @ts-check
// 消费达标（规则见 docs/DATA_MODEL.md「消费达标」）：消费满门槛才给的奖励——会籍、定级房晚、房券、积分——不是一笔要花掉的额度，
// 和福利的「已用 / 还剩」分开算。不连银行、不读交易：用户自己填这一期的合格消费累计（退货、退款就把累计改小），奖励到没到账也是用户记的。
// 达到门槛不等于银行已经发了：「按记的消费已达标几次」和「已到账几次」分开；预计会发的房券不自动变成收到的券（券在 core/vouchers.js 一张张记）。
// 期：year 自然年、cardYear 持卡年度（按周年日）、month 自然月，到了下一期从头算；open 是条款没写累计从什么时候重新算的（Boundless 每 $5,000 一个定级房晚）：
// 按用户填的起点和累计算，不自动清零、不编结转，页面写明「按你填的累计估算」。
// 个人进度记在卡的 goals 里（每一期一条：rule 规则的 key、start 那一期的第一天 / open 的起点、spent 合格消费累计、got 已到账几次），规则 key 稳定，
// 改说明、换分组都不动这些记录。AU 副卡只列出来、不在它上面记（主卡、AU 没有可靠的账户关联，不自动合并消费、不复制主卡的进度）。
// 改数据的函数直接改传进来的 state（页面在 ctx.mutate 里调），记录经过 store.js 的 writeRecord。
import { writeRecord, newId, live } from './store.js';
import { isObj, str } from './util.js';
import { isDay, maxDay, minDay, cmpDay, anniversaryAfter } from './days.js';
import { product } from './catalog.js';
import { windowOf, anchorOf } from './periods.js';

/** @typedef {import('./store.js').State} State */
/** @typedef {import('./store.js').Card} Card */
/** @typedef {import('./store.js').GoalUse} GoalUse */
/** @typedef {import('../data/catalog.js').Goal} Goal */
/**
 * 一条消费达标这一期的样子
 * @typedef {object} GoalStatus
 * @property {Goal} goal
 * @property {'ok' | 'notYet' | 'au' | 'needAnchor'} state  ok 能记；notYet 还没开始（starts 是哪天）；au 附属卡只列出来；needAnchor 按持卡年度但不知道周年日
 * @property {{ start: string, end: string } | null} win  这一期（open 的 start 是用户填的起点、可以是 ''，end 是 ''）
 * @property {GoalUse | null} rec  这一期记的那一条
 * @property {number | null} spent  这一期记的合格消费累计；没记 → null
 * @property {number} earned  按记的消费达到了几次门槛（deposit：这一期应该到 1 次）
 * @property {number} got  已到账几次（用户记的）
 * @property {number} pending  按记的消费已达标、还没记到账的次数
 * @property {number | null} next  下一个门槛（累计到多少）；全部达成、不用消费的 → null
 * @property {import('../data/l.js').Text | null} nextReward  到下一个门槛给什么
 * @property {boolean} done  固定门槛这一期全部达成了（每满多少给一次的永远不会「完成」）
 * @property {boolean} unknownBasis  条款没写累计从什么时候重新算（open）：数字按用户填的累计估算
 * @property {string} starts  还没开始的哪天开始
 */

const PERIODS = /** @type {const} */ (['year', 'cardYear', 'statementYear', 'month', 'statusYear']);

/**
 * 这张卡 day 那天适用的消费达标规则：现在连着的资料库的卡的；做过产品变更的，从换卡那天起才算（since），换之前那张卡的不列（记录留着）。
 * 已经结束的不列；以后才开始的列出来（notYet）
 * @param {Card} card @param {string} day @returns {{ goal: Goal, since: string }[]}
 */
export function goalDefs(card, day) {
  const prod = card ? product(card.product) : null;
  if (!prod) return [];
  // 旧的周年积分 key 与旧用量保留，新增到账口径引用它；不再把收到积分记成“用掉一次”。
  const receipts = (prod.benefits || []).filter(b => b.receipt).map(b => ({ key: 'receipt_' + b.key, name: b.name, kind: 'points',
    period: b.period, deposit: true, reward: b.name, from: b.from, until: b.until, holder: b.holder, note: b.note, src: b.src || prod.sources,
    receiptKey: b.key, ...(b.afterAnniv && isDay(card.openDate) ? { from: [b.from || '', anniversaryAfter(anchorOf(card), card.openDate)].sort().at(-1) } : {}) }));
  const changes = (Array.isArray(card.changes) ? card.changes : []).filter(x => isObj(x) && isDay(x.date)).map(x => x.date).sort(cmpDay);
  const since = changes.length ? changes[changes.length - 1] : '';
  return [...(prod.goals || []), ...receipts].filter(g => !(isDay(g.until) && isDay(day) && g.until < day)).map(goal => ({ goal, since }));
}

/** 这条规则记过的（按 start 排，近的在后） @param {Card} card @param {string} key @returns {GoalUse[]} */
const recsOf = (card, key) => (Array.isArray(card.goals) ? card.goals : []).filter(r => isObj(r) && r.rule === key).sort((a, b) => cmpDay(a.start, b.start));

/**
 * 这一期：自然年 / 自然月 / 持卡年度按 day 算，和规则的起止、换卡那天取交集；open 用记录里的起点（没有就 ''）
 * @param {Card} card @param {Goal} goal @param {string} day @param {string} since @returns {{ start: string, end: string } | null | 'anchor'}
 */
function winOf(card, goal, day, since) {
  if (goal.period === 'open') {
    const last = recsOf(card, goal.key).pop();
    return { start: last ? str(last.start) : '', end: '' };
  }
  if (!PERIODS.includes(/** @type {any} */ (goal.period))) return null;
  // AA 会籍资格年度从 3 月 1 日开始；账单年度只能按用户填的周年日估算，界面明确标为约数。
  const w = windowOf(goal.period === 'statusYear' ? 'cardYear' : goal.period, day, { anchor: goal.period === 'statusYear' ? '03-01' : anchorOf(card) });
  if (!w) return ['cardYear', 'statementYear'].includes(goal.period) ? 'anchor' : null;
  const lo = [w.start, isDay(goal.from) ? goal.from : '', since].filter(isDay).reduce(maxDay);
  const hi = isDay(goal.until) ? minDay(w.end, goal.until) : w.end;
  return { start: lo, end: hi };
}

/**
 * 一条消费达标这一期的样子（卡片页、福利页同一个算法）
 * @param {Card} card @param {Goal} goal @param {string} day @param {string} [since] @returns {GoalStatus}
 */
export function goalStatus(card, goal, day, since = '') {
  /** @type {GoalStatus} */
  const out = { goal, state: 'ok', win: null, rec: null, spent: null, earned: 0, got: 0, pending: 0, next: null, nextReward: null, done: false,
    unknownBasis: goal.period === 'open', starts: '' };
  const start = [isDay(goal.from) ? goal.from : '', since].filter(isDay).reduce((a, b) => (a && cmpDay(a, b) > 0 ? a : b), '');
  if (start && isDay(day) && day < start) return { ...out, state: 'notYet', starts: start };
  if (card.au) return { ...out, state: 'au' };
  const w = winOf(card, goal, day, since);
  if (w === 'anchor') return { ...out, state: 'needAnchor' };
  if (!w) return out;
  out.win = w;
  const recs = recsOf(card, goal.key);
  const rec = goal.period === 'open' ? recs[recs.length - 1] || null : recs.find(r => r.start === w.start) || null;
  out.rec = rec;
  out.spent = rec && typeof rec.spent === 'number' ? rec.spent : null;
  out.got = rec && typeof rec.got === 'number' ? rec.got : 0;
  if (goal.deposit) {
    out.earned = 1;
  } else if (Array.isArray(goal.steps) && goal.steps.length) {
    const s = out.spent || 0;
    out.earned = goal.steps.filter(x => s >= x).length;
    const i = goal.steps.findIndex(x => s < x);
    out.next = i >= 0 ? goal.steps[i] : null;
    out.nextReward = i >= 0 && goal.rewards ? goal.rewards[i] || null : null;
    out.done = i < 0;
  } else if (typeof goal.every === 'number' && goal.every > 0) {
    const s = out.spent || 0;
    out.earned = Math.floor(s / goal.every + 1e-9);
    out.next = (out.earned + 1) * goal.every;
    out.nextReward = goal.reward || null;
  }
  out.pending = Math.max(0, out.earned - out.got);
  return out;
}

/** 这张卡所有适用的消费达标（卡片页「消费达标」） @param {Card} card @param {string} day @returns {GoalStatus[]} */
export const cardGoals = (card, day) => goalDefs(card, day).map(({ goal, since }) => goalStatus(card, goal, day, since));

/**
 * 福利页「消费达标」：在用的卡（含 AU，只列出来）每一条；不用消费、每期自动到账的（deposit）要用户记过一次才列，不每年替所有人挂一条待办
 * @param {State} state @param {string} day @returns {{ card: Card, status: GoalStatus }[]}
 */
export function goalRows(state, day) {
  const out = [];
  for (const card of /** @type {Card[]} */ (live(state, 'cards'))) {
    if (card.status === 'closed') continue;
    for (const st of cardGoals(card, day)) {
      if (st.goal.deposit && !recsOf(card, st.goal.key).length) continue;
      out.push({ card, status: st });
    }
  }
  return out;
}

/** 金额：$1,234.5、1234 都认；空的 = 没记（null）；不对 → undefined @param {unknown} v */
function moneyIn(v) {
  if (v == null || (typeof v === 'string' && !v.trim())) return null;
  const n = typeof v === 'number' ? v : Number(String(v).replace(/[$,\s]/g, ''));
  return Number.isFinite(n) && n >= 0 && n < 1e9 ? Math.round(n * 100) / 100 : undefined;
}
/**
 * 检查要记的（页面用）：累计不是 0 以上的数、到账次数不是 0–999 的整数、起点不是日子 → 文案键；没问题 → null
 * @param {{ spent?: unknown, got?: unknown, start?: unknown }} p @param {'loyaltyPoints'} [basis] @returns {string | null}
 */
export function validateGoal(p, basis) {
  if (basis === 'loyaltyPoints' && 'spent' in p && p.spent !== '' && p.spent != null) {
    const raw = String(p.spent).trim();
    const n = Number(raw.replace(/,/g, ''));
    if (!/^(?:\d+|\d{1,3}(?:,\d{3})+)$/.test(raw) || !Number.isSafeInteger(n) || n < 0 || n >= 1e9) return 'goal.err.points';
  }
  if ('spent' in p && moneyIn(p.spent) === undefined) return 'goal.err.spent';
  if ('got' in p) { const n = Number(p.got); if (!Number.isInteger(n) || n < 0 || n > 999) return 'goal.err.got'; }
  if ('start' in p && str(p.start) && !isDay(str(p.start))) return 'goal.err.start';
  return null;
}

/**
 * 记这一期的消费累计、到账次数（再记一次就是改：退款就把累计改小；到账照用户说的，不因为累计改小就减，也不删记过的券）。
 * open 的还能改起点（同一条记录，进度跟着用户说的起点走）。卡不在了、关掉了、是 AU、规则不对、这一期算不出来、值不对 → null，什么也不改
 * @param {State} state @param {unknown} cardId @param {unknown} key @param {{ spent?: unknown, got?: unknown, start?: unknown }} patch @param {string} day @param {number} [now]
 * @returns {Card | null}
 */
export function setGoal(state, cardId, key, patch, day, now = Date.now()) {
  const card = typeof cardId === 'string' ? /** @type {Card | undefined} */ (state.data.cards[cardId]) : undefined;
  if (!card || card.deleted || card.au || card.status === 'closed' || typeof key !== 'string') return null;
  const def = goalDefs(card, day).find(d => d.goal.key === key);
  const p = isObj(patch) ? patch : {};
  if (!def || validateGoal(p, def.goal.basis)) return null;
  const st = goalStatus(card, def.goal, day, def.since);
  if (st.state !== 'ok' || !st.win) return null;
  const list = Array.isArray(card.goals) ? card.goals.slice() : [];
  const i = st.rec ? list.findIndex(r => r.key === /** @type {GoalUse} */ (st.rec).key) : -1;
  const prev = i >= 0 ? list[i] : { key: newId('gl_'), rule: key, start: st.win.start, spent: null, got: 0 };
  const next = { ...prev };
  if ('spent' in p) next.spent = /** @type {number | null} */ (moneyIn(p.spent));
  if ('got' in p) next.got = Number(p.got);
  if (def.goal.period === 'open' && 'start' in p) next.start = str(p.start);
  if (i >= 0) list[i] = next; else list.push(next);
  return /** @type {Card} */ (writeRecord(state, 'cards', { ...card, goals: list }, now));
}

